// fluid-gl-compile.js — the engine's programs: which there are, when the card makes each, and how they are begun and warmed ahead of
// their first use, so that no frame waits for one.

import { flag } from './flags.js';
import * as fluidPlan from './plan-fluid.js';
import { createGpuFenceTracker } from './gpu-monitor.js';
import { QUAD_VS, stageProgramSpec, stageProgramSpecs, finalizeStagedProgram, cleanupStagedPrograms, compileProgramBatch } from './gl-utils.js';
import {
  BAKE_FOLD_LUT_FS, REMAP_FS, SPLAT_VEL_FS, SPLAT_DYE_FS, BATCH_SPLAT_VEL_FS, BATCH_SPLAT_DYE_FS,
  SYNC_VEL_FS, SYNC_DYE_FS, CURL_FS, VORTICITY_FS, DIVERGENCE_FS, CLEAR_PRESSURE_FS,
  PRESSURE_FS, GRAD_SUB_FS, ADVECT_VEL_FS, ADVECT_DYE_FS, MACCORMACK_DYE_FS, SEEP_DYE_FS,
} from './fluid-shaders-sim.js';
import {
  DISPLAY_VS, DISPLAY_H_FS, DISPLAY_H_FAST_FS, FLOW_FLUID_H_FS, BAKE_DISPLAY_UV_FS, DISPLAY_CACHED_H_FS, DISPLAY_E_FS,
} from './fluid-shaders-display.js';
import { FLOW_PLANE_FAST_FS } from './chain-gl-shaders.js';
import { HOLD_PROGRAMS } from './fluid-hold-shaders.js';
import { TURN_PROGRAMS } from './fluid-turn-shaders.js';
import { turnFor } from './tc-turn.js';
import { INK_H_VS, INK_H_FS, INK_E_VS, INK_E_FS, createFluidInk, bindInkBlock, inkTilesOn } from './fluid-gl-ink.js';
import { WARM_DRAWN, warmProgramPso, warmInitial2DPso } from './fluid-gl-warm.js';
import { shaderCompile } from './shader-compile.js';

const under = (head, specs) => Object.fromEntries(Object.entries(specs).map(([name, spec]) => [`${head}.${name}`, spec]));

/** Every program by its name: the sources of its two shaders, and the blocks it reads (gl-utils.js, stageProgramSpec). */
const SPECS = {
  bakeFoldP: [QUAD_VS, BAKE_FOLD_LUT_FS, { wall: true }],
  remapP: [QUAD_VS, REMAP_FS, { wall: true }],
  batchSplatVelP: [QUAD_VS, BATCH_SPLAT_VEL_FS, { splat: true }],
  batchSplatDyeP: [QUAD_VS, BATCH_SPLAT_DYE_FS, { splat: true }],
  inkHP: [INK_H_VS, INK_H_FS, { wall: true, label: 'fluid-gl ink H' }],
  inkEP: [INK_E_VS, INK_E_FS, { label: 'fluid-gl ink E' }],
  splatVelP: [QUAD_VS, SPLAT_VEL_FS],
  splatDyeP: [QUAD_VS, SPLAT_DYE_FS],
  syncVelP: [QUAD_VS, SYNC_VEL_FS],
  syncDyeP: [QUAD_VS, SYNC_DYE_FS],
  curlP: [QUAD_VS, CURL_FS],
  vorticityP: [QUAD_VS, VORTICITY_FS],
  divP: [QUAD_VS, DIVERGENCE_FS],
  clearP: [QUAD_VS, CLEAR_PRESSURE_FS],
  pressureP: [QUAD_VS, PRESSURE_FS],
  gradSubP: [QUAD_VS, GRAD_SUB_FS],
  advectVelP: [QUAD_VS, ADVECT_VEL_FS],
  advectDyeP: [QUAD_VS, ADVECT_DYE_FS],
  macCormackDyeP: [QUAD_VS, MACCORMACK_DYE_FS],
  seepDyeP: [QUAD_VS, SEEP_DYE_FS],
  displayHP: [DISPLAY_VS, DISPLAY_H_FS, { wall: true }],
  displayHFastP: [DISPLAY_VS, DISPLAY_H_FAST_FS, { wall: true }],
  flowFluidHP: [DISPLAY_VS, FLOW_FLUID_H_FS],
  bakeDisplayUvP: [DISPLAY_VS, BAKE_DISPLAY_UV_FS, { wall: true }],
  displayCachedHP: [DISPLAY_VS, DISPLAY_CACHED_H_FS],
  displayEP: [DISPLAY_VS, DISPLAY_E_FS],
  flowPlaneFastP: [DISPLAY_VS, FLOW_PLANE_FAST_FS],
  ...under('hold', HOLD_PROGRAMS),
  ...under('turn', TURN_PROGRAMS),
};

const isInk = (key) => key === 'inkHP' || key === 'inkEP';

/**
 * The programs of a first flat or hyperbolic picture, in the order they are begun, each with the kind of piece it is
 * for: '' is both, and 'later' is both too, but only once that picture has been drawn.
 */
const coreList = () => [
  ['bakeFoldP', ''], ['remapP', 'later'], ['batchSplatVelP', ''],
  ...(inkTilesOn() ? [['inkHP', 'H'], ['inkEP', 'E']] : [['batchSplatDyeP', '']]),
  ['syncVelP', ''], ['curlP', ''], ['vorticityP', ''], ['divP', ''], ['pressureP', ''], ['gradSubP', ''],
  ['advectVelP', ''], ['advectDyeP', ''], ['macCormackDyeP', ''],
  ['displayHFastP', 'H'], ['flowFluidHP', 'H'], ['bakeDisplayUvP', 'H'], ['displayCachedHP', 'H'], ['displayEP', 'E'],
];

const canHold = (d) => !!d && (d.kind === 'E' ? !d.frieze && !d.rosette : d.kind === 'H');      // (a piece with cusps takes an offset too since Sat 12 Dec 2026)
const canHoldH = (d) => canHold(d) && d.kind === 'H';
const hasTurn = (d) => !!turnFor(d);

export function installPrograms(ctx) {
  const { programs } = ctx, { isTouch } = ctx.detected;
  // (`when`: a program that only some pieces use is made at idle on those; on the others when it is first asked for)
  // Leave the unbatched, unfused and legacy shutter programs to their explicit
  // callers when their runtime flags (`fluid.batchSplat`, `fluid.fusePasses`,
  // `fluid.fastShutter`) are enabled (`cw-13`). syncDye still warms because a
  // domain change can preserve the ink.
  const warmFallbackSplat = () => !isTouch && !flag('fluid.batchSplat');
  const warmFallbackFuse = () => !isTouch && !flag('fluid.fusePasses');
  const warmFallbackShutter = () => !isTouch && !flag('fluid.fastShutter');
  /** The programs that are made at idle, one after another, or by whoever asks first. */
  const LAZY_WARM_LIST = [
    { key: 'splatVelP', when: warmFallbackSplat }, { key: 'splatDyeP', when: warmFallbackSplat },
    { key: 'syncDyeP' },
    { key: 'clearP', when: warmFallbackFuse }, { key: 'seepDyeP', when: warmFallbackFuse },
    { key: 'displayHP', when: warmFallbackShutter },
    { key: 'flowFluidHP' }, { key: 'remapP' },
    { key: 'hold.flat', when: canHold }, { key: 'hold.table', when: canHoldH }, { key: 'hold.plane', when: canHoldH },
    { key: 'turn.mask', when: hasTurn }, { key: 'turn.shot', when: hasTurn }, { key: 'turn.vel', when: hasTurn },
    { key: 'turn.layer', when: hasTurn }, { key: 'turn.show', when: hasTurn },
  ];
  const notNow = (entry) => !!entry.when && !entry.when(ctx.currentDomain);

  // What the card has begun and nobody has taken yet: { key, st } of the list above; { key, st, kind } of a first
  // picture's (`st` null: not begun; `kind`: '' for either kind of piece); and the flat shutter's.
  const lazyPending = [], corePending = [], lazyBegun = new Set();
  let flowPlanePending = null;
  // (with asyncCompile: the batch of the first flat or hyperbolic piece, whether it failed, the batch of the other kind,
  // by the kind, and the wait for the first draws)
  let compiling2DJob = null, compile2DFailed = false, psoWarmJob = null;
  const compilingCoreJobs = new Map();

  const gone = () => ctx.lost || !ctx.gl || !ctx.ready;
  const stage = (key) => stageProgramSpec(ctx.gl, SPECS[key]);
  const compileBatch = (specs) => compileProgramBatch(ctx.gl, specs);
  const compile = (key) => compileBatch([SPECS[key]])[0];
  const linked = (st) => ctx.gl.getProgramParameter(st.prog, ctx.parallelExt.COMPLETION_STATUS_KHR);
  const put = (key, p) => { programs[key] = isInk(key) ? bindInkBlock(ctx.gl, p) : p; };

  /** Take a program the card has begun; one that does not link is null, or thrown. */
  function takeStaged(st, key, throwOnErr = false) {
    try {
      const p = finalizeStagedProgram(ctx.gl, st);
      put(key, p);
      return p;
    } catch (err) {
      cleanupStagedPrograms(ctx.gl, [st]);
      if (throwOnErr) throw err;
      return null;
    }
  }

  // ---- the programs made at idle

  /** A program of the list, by its key, made now if it is not there. */
  function ensureLazy(key) {
    if (programs[key]) return programs[key];
    const at = lazyPending.findIndex((it) => it.key === key);
    if (at >= 0) return takeStaged(lazyPending.splice(at, 1)[0].st, key, true);
    return (programs[key] = compile(key));
  }

  /** The same, but null while the card is still making it, so that no frame waits for one. */
  function waitedProgram(key) {
    if (programs[key] || !ctx.hasParallelCompile) return ensureLazy(key);
    const at = lazyPending.findIndex((it) => it.key === key);
    if (at < 0) { lazyPending.push({ key, st: stage(key) }); return null; }
    if (!linked(lazyPending[at].st)) return null;
    return takeStaged(lazyPending.splice(at, 1)[0].st, key, true);
  }

  /** One step of making them, for an idle moment. */
  function warmLazyProgramsStep() {
    if (!ctx.gl || !ctx.ready || ctx.lost) return;
    if (ctx.hasParallelCompile) {
      // (one is begun in a step, and not all of them at once: where the surface had just been changed under Play, a frame
      //  had ten to begin. One that failed is not begun again)
      const next = LAZY_WARM_LIST.find((entry) => !lazyBegun.has(entry.key) && !programs[entry.key] && !notNow(entry) && !lazyPending.some((it) => it.key === entry.key) && !corePending.some((it) => it.key === entry.key));
      if (next) { lazyBegun.add(next.key); lazyPending.push({ key: next.key, st: stage(next.key) }); return; }
      if (lazyPending.length === 0) return;
      const item = lazyPending[0];
      if (!linked(item.st)) return;
      lazyPending.shift();
      takeStaged(item.st, item.key);
      return;
    }
    const next = LAZY_WARM_LIST.find((entry) => !programs[entry.key] && !notNow(entry));
    if (next) {
      try {
        programs[next.key] = compile(next.key);
      } catch {
        // ignore on minimal mocks
      }
      return;
    }
    if (inkTilesOn() && !ctx.inkFailed && !(programs.inkHP && programs.inkEP)) { ensureInkP(programs.inkHP ? 'E' : 'H'); return; }
    if (!programs.flowPlaneFastP && ctx.currentDomain && ctx.currentDomain.kind === 'E') {
      if (ensureFlowPlaneFastP()) warmProgramPso(ctx, 'flowPlaneFastP');
    }
  }

  // ---- the programs of a first picture that were put off

  /** Take one that was put off, begun or not; null where it was not. */
  function finalizeCoreKey(key) {
    const at = corePending.findIndex((it) => it.key === key);
    if (at < 0) return null;
    return takeStaged(corePending.splice(at, 1)[0].st || stage(key), key, true);
  }

  /** Have the card start on what was put off: all of it, or only what a piece of that kind is drawn with. */
  function stageCorePending(kind = null) {
    let n = 0;
    for (const it of corePending) if (!it.st && (!kind || it.kind === kind)) { it.st = stage(it.key); n++; }
    return n;
  }

  /**
   * The same, one program a frame, for a picture that moves from its first frame on: under Play no frame is at rest, and
   * a change of surface found the other geometry's programs not begun, and waited for five of them in its own frame.
   */
  function stageOnePending() {
    if (gone() || !ctx.hasParallelCompile) return false;
    const it = corePending.find((x) => !x.st);
    if (it) it.st = stage(it.key);
    return !!it;
  }

  function warmCorePendingStep({ skipPso = false } = {}) {
    if (gone() || !ctx.hasParallelCompile) return false;
    // Resting Jets still draws every frame. Give the current plane's
    // shutter priority, and spread the other geometry over idle frames
    // just as during Play. A switch still requests its own set at once.
    let linkedKey = null;
    if (flowPlanePending && linked(flowPlanePending) && takeFlowPlane()) linkedKey = 'flowPlaneFastP';
    if (!linkedKey && stageOnePending()) return true;
    if (!linkedKey) {
      for (let i = corePending.length - 1; i >= 0; i--) {
        const item = corePending[i];
        if (!linked(item.st)) continue;
        corePending.splice(i, 1);
        if (takeStaged(item.st, item.key)) linkedKey = item.key;
        break;
      }
    }
    if (ctx.bloomPass) ctx.bloomPass.pollReady();
    if (ctx.shockPass) ctx.shockPass.pollReady();
    if (!skipPso && WARM_DRAWN.includes(linkedKey)) warmProgramPso(ctx, linkedKey);
    return !!linkedKey;
  }

  // ---- those with a way of their own

  // The ink of a step (fluid-gl-ink.js): a program for the hyperbolic plane and one for the plane. A card that will
  // not have them keeps the passes over the whole picture, whose program is then made when it is first asked for.
  function ensureInkP(kind) {
    const key = kind === 'E' ? 'inkEP' : 'inkHP';
    if (ctx.inkFailed) return null;
    if (programs[key]) return programs[key];
    try {
      if (!finalizeCoreKey(key)) put(key, compile(key));
      return programs[key];
    } catch {
      ctx.inkFailed = true;
      return null;
    }
  }

  function ensureFlowFluidHP() {
    if (!programs.flowFluidHP) {
      try {
        programs.flowFluidHP = finalizeCoreKey('flowFluidHP') || ensureLazy('flowFluidHP');
      } catch {
        programs.flowFluidHP = null;
      }
    }
    return programs.flowFluidHP;
  }

  function stageFlowPlaneFastP() {
    if (programs.flowPlaneFastP || flowPlanePending || !ctx.gl || ctx.lost || !ctx.hasParallelCompile) return;
    try {
      flowPlanePending = stage('flowPlaneFastP');
    } catch {
      flowPlanePending = null;
    }
  }
  function takeFlowPlane() {
    const st = flowPlanePending;
    flowPlanePending = null;
    return takeStaged(st, 'flowPlaneFastP');
  }
  function ensureFlowPlaneFastP() {
    if (programs.flowPlaneFastP) return programs.flowPlaneFastP;
    if (!ctx.gl || ctx.lost) return null;
    if (flowPlanePending) return ctx.hasParallelCompile && !linked(flowPlanePending) ? null : takeFlowPlane();
    if (ctx.hasParallelCompile) {
      stageFlowPlaneFastP();
      return null;
    }
    try {
      programs.flowPlaneFastP = compile('flowPlaneFastP');
    } catch {
      programs.flowPlaneFastP = null;
    }
    return programs.flowPlaneFastP;
  }

  // ---- the first flat or hyperbolic piece

  /** The programs of a first picture, split: those that a piece of that kind waits for, and those that are put off. */
  function coreFor(kindHint) {
    const off = kindHint === 'E' ? 'H' : 'E', now = [], later = [];
    for (const [key, of] of coreList()) (of === 'later' || of === off ? later : now).push({ key, st: null, kind: of === 'later' ? '' : of });
    return { now, later };
  }

  // (src/plan-fluid.js, `lowExtras` and `lowSparks`: the flag is read before the classes, as reading it does nothing)
  const lowIn = () => ({ devGl: ctx.devGl, perfGovernor: flag('perf.governor') });
  function beginBloom() {
    const skipLowExtras = fluidPlan.lowExtras(ctx.dev, lowIn());
    if (flag('fluid.bloom') && !skipLowExtras) ctx.ensureBloomPass();
  }

  /** The programs of a first picture, made now. */
  function make2DPrograms(kindHint) {
    if (!ctx.hasParallelCompile) {
      const core = coreList().filter(([key]) => !isInk(key)), compiled = compileBatch(core.map(([key]) => SPECS[key]));
      for (let i = 0; i < compiled.length; i++) put(core[i][0], compiled[i]);
      if (inkTilesOn()) ensureInkP(kindHint);
      return;
    }
    // (the first picture waits for its own programs alone: the other geometry's, and the one that carries the ink
    // over when a shape is changed, are begun when it has been drawn)
    const { now, later } = coreFor(kindHint), staged = stageProgramSpecs(ctx.gl, now.map((it) => SPECS[it.key]));
    try {
      for (let i = 0; i < staged.length; i++) {
        const { key } = now[i];
        if (!isInk(key)) put(key, finalizeStagedProgram(ctx.gl, staged[i]));
        else if (!takeStaged(staged[i], key)) ctx.inkFailed = true;
      }
    } catch (err) {
      cleanupStagedPrograms(ctx.gl, staged);
      throw err;
    }
    corePending.push(...later);
    if (kindHint === 'E') stageFlowPlaneFastP();
    beginBloom();
  }

  /** The grids, and the first use of what draws a piece of that kind. */
  function finish2D(skipSparks, kindHint) {
    ctx.makeGrids();
    if (!skipSparks) ctx.sparks.initFbos(ctx.DYE_RES, ctx.dyeFmt);
    // A ResizeObserver can invalidate the overlay while shaders link.
    // Refresh the size before any warm draws. If layout is still pending,
    // use the smallest pooled targets with the real attachment formats.
    ctx.seedCanvasDimsFromOverlay();
    if (kindHint === 'H' && (ctx.lastCanvasW < 64 || ctx.lastCanvasH < 64)) ctx.ensureShutFbos(64, 64);
    warmInitial2DPso(ctx, kindHint);
    ctx.resources2DReady = true;
  }

  // Lazily compile active 2D (H/E) shaders in ONE parallel batch and allocate 2D FBOs only when entering H or E.
  // Opening a spherical orbifold in Fluid/Jets skips all 29 H/E shaders & 13 2D FBOs completely!
  function ensure2DResources(kindHint = ctx.currentDomain ? ctx.currentDomain.kind : 'H') {
    if (ctx.resources2DReady) return true;
    if (gone()) return false;
    if (ctx.asyncCompile) { begin2DAsync(kindHint); return false; }
    make2DPrograms(kindHint);
    const skipSparks = fluidPlan.lowSparks(ctx.dev, lowIn());
    if (!skipSparks) ctx.sparks.initPrograms(ctx.rgba32fNearestCap, compileBatch);
    finish2D(skipSparks, kindHint);
    return true;
  }

  // ---- the same in the background (asyncCompile): the page goes on, and is told when the picture can be drawn

  const beginBatch = (kind, specs, told) => shaderCompile.compileBatchAsync(ctx.gl, specs, {
    label: kind === 'E' ? 'Compiling flat fluid shaders' : 'Compiling fluid shaders',
    priority: 3,
    allowItemError: true,
    isCancelled: gone,
    ...told,
  });

  /** What a batch gave, each under its key. Without its ink's program a step lays its ink by the passes (ensureInkP). */
  function takeCompiled(items, compiled, errors) {
    for (let i = 0; i < items.length; i++) {
      const { key } = items[i];
      let taken = false;
      if (compiled[i] && !errors[i]) {
        try { put(key, compiled[i]); taken = true; } catch { /* as one that was not made */ }
      }
      if (!taken && isInk(key)) ctx.inkFailed = true;
    }
  }

  function begin2DAsync(kindHint) {
    if (compiling2DJob || compile2DFailed) return;
    const { now, later } = coreFor(kindHint);
    const skipSparks = fluidPlan.lowSparks(ctx.dev, lowIn());
    const sparkSpecs = (!skipSparks && ctx.rgba32fNearestCap) ? ctx.sparks.getProgramSpecs() : [];
    compiling2DJob = beginBatch(kindHint, [...now.map((it) => SPECS[it.key]), ...sparkSpecs], {
      onDone(compiled, errors) {
        compiling2DJob = null;
        if (gone()) return;
        if (now.some((it, i) => !isInk(it.key) && (!compiled[i] || errors[i]))) { compile2DFailed = true; return; }
        takeCompiled(now, compiled, errors);
        corePending.push(...later);
        if (kindHint === 'E' && ctx.hasParallelCompile) stageFlowPlaneFastP();
        beginBloom();
        if (sparkSpecs.length > 0) ctx.sparks.applyCompiledPrograms(compiled.slice(now.length));
        finish2D(skipSparks, kindHint);
        ctx.setPendingDomain();
        if (kindHint === 'H' && ctx.currentDomain?.kind === 'H' && waitForWarmDraws()) return;
        if (ctx.onShadersReady) ctx.onShadersReady();
      },
      onError() { compiling2DJob = null; compile2DFailed = true; },
      onCancel() { compiling2DJob = null; },
    });
  }

  /** The programs of the kind of piece that did not come first: whether they are there; they are begun if not. */
  function ensureKindProgramsAsync(kind) {
    if (!ctx.asyncCompile) return true;
    if (gone() || !ctx.resources2DReady) return false;
    if (kind !== 'H' && kind !== 'E') return true;
    if (compilingCoreJobs.has(kind)) return false;
    const needed = corePending.filter((it) => it.kind === kind);
    if (needed.length === 0) return true;
    for (const it of needed) corePending.splice(corePending.indexOf(it), 1);
    const ended = () => { compilingCoreJobs.delete(kind); };
    compilingCoreJobs.set(kind, beginBatch(kind, needed.map((it) => (it.st ? { st: it.st } : SPECS[it.key])), {
      onDone(compiled, errors) {
        ended();
        if (gone()) return;
        takeCompiled(needed, compiled, errors);
        if (kind === 'E' && ctx.hasParallelCompile) stageFlowPlaneFastP();
        warmProgramPso(ctx, kind);
        ctx.setPendingDomain();
        if (ctx.onShadersReady) ctx.onShadersReady();
      },
      onError: ended,
      onCancel: ended,
    }));
    return false;
  }

  // Let the driver finish the first-use pipelines before the next GL
  // query can synchronously wait on them. Poll without holding the UI.
  function waitForWarmDraws() {
    const fence = createGpuFenceTracker(ctx.gl, { maxInFlight: 2 });
    if (!fence.push()) return false;
    const task = shaderCompile.beginTask('Preparing fluid shaders');
    let timer;
    const poll = () => {
      if (fence.poll().inFlight) { timer = setTimeout(poll, 12); return; }
      psoWarmJob = null;
      task.finish();
      if (ctx.onShadersReady) ctx.onShadersReady();
    };
    psoWarmJob = { cancel() { clearTimeout(timer); fence.reset(); task.cancel(); } };
    timer = setTimeout(poll, 0);
    return true;
  }

  // ---- how it stands, and letting go

  const unready = (solver) => solver && typeof solver.isReady === 'function' && !solver.isReady();
  const isCompilingNow = () => Boolean(compiling2DJob || psoWarmJob || compilingCoreJobs.size > 0 || unready(ctx.sphereGL) || unready(ctx.cuspGL));
  const isKindShadersReady = (kind = ctx.currentDomain ? ctx.currentDomain.kind : null) => {
    if (!ctx.ready || ctx.lost) return false;
    if (!ctx.asyncCompile) return true;
    if (!kind) return !compiling2DJob;
    if (kind === 'S') return Boolean(ctx.sphereGL && !unready(ctx.sphereGL));
    if (!ctx.resources2DReady || (kind === 'H' && psoWarmJob)) return false;
    if (kind === 'H') return Boolean(programs.displayHFastP && programs.bakeDisplayUvP && programs.displayCachedHP && programs.flowFluidHP);
    if (kind === 'E') return Boolean(programs.displayEP);
    return true;
  };

  /** Leave what the card has begun and nobody has taken. */
  function clearPendingPrograms() {
    if (compiling2DJob) { compiling2DJob.cancel(); compiling2DJob = null; }
    if (psoWarmJob) { psoWarmJob.cancel(); psoWarmJob = null; }
    for (const job of compilingCoreJobs.values()) job.cancel();
    compilingCoreJobs.clear();
    for (const list of [lazyPending, corePending]) {
      cleanupStagedPrograms(ctx.gl, list.map((it) => it.st));
      list.length = 0;
    }
    if (flowPlanePending) {
      cleanupStagedPrograms(ctx.gl, [flowPlanePending]);
      flowPlanePending = null;
    }
    lazyBegun.clear();
  }

  /** Another card's context: none of the programs is made yet. */
  function forgetPrograms() {
    for (const key of Object.keys(SPECS)) programs[key] = null;
    ctx.inkGL = null;
    ctx.inkFailed = false;
    compile2DFailed = false;
  }

  Object.assign(ctx, {
    ensureRemapP: () => programs.remapP || finalizeCoreKey('remapP') || ensureLazy('remapP'),
    ensureSplatVelP: () => ensureLazy('splatVelP'),
    ensureSplatDyeP: () => ensureLazy('splatDyeP'),
    ensureSyncDyeP: () => ensureLazy('syncDyeP'),
    ensureClearP: () => ensureLazy('clearP'),
    ensureSeepDyeP: () => ensureLazy('seepDyeP'),
    ensureDisplayHP: () => ensureLazy('displayHP'),
    /** A program of the hand (fluid-hold-gl.js); and of the film run backwards (fluid-turn-gl.js), whose table on a hyperbolic piece is the hand's. */
    holdProgram: (name) => waitedProgram('hold.' + name),
    turnProgram: (name) => waitedProgram(name === 'table' ? 'hold.table' : 'turn.' + name),
    ensureInkP, ensureFlowFluidHP, ensureFlowPlaneFastP, stageFlowPlaneFastP, ensure2DResources, ensureKindProgramsAsync,
    stageCorePending, stageOnePending, warmCorePendingStep, warmLazyProgramsStep,
    isCompilingNow, isKindShadersReady, isWarmingDraws: () => !!psoWarmJob, clearPendingPrograms, forgetPrograms,
  });
  // (how the step and the display ask for a program: by its name on the record. One that was put off is taken when it is
  // asked for, and `peek…` tells whether it is there without that)
  const takenOrPutOff = (key) => programs[key] || finalizeCoreKey(key);
  Object.defineProperties(ctx, Object.getOwnPropertyDescriptors({
    get bakeFoldP() { return programs.bakeFoldP; }, get batchSplatVelP() { return programs.batchSplatVelP; },
    get batchSplatDyeP() { return programs.batchSplatDyeP || (programs.batchSplatDyeP = compile('batchSplatDyeP')); },
    get syncVelP() { return programs.syncVelP; }, get curlP() { return programs.curlP; }, get vorticityP() { return programs.vorticityP; },
    get divP() { return programs.divP; }, get pressureP() { return programs.pressureP; }, get gradSubP() { return programs.gradSubP; },
    get advectVelP() { return programs.advectVelP; }, get advectDyeP() { return programs.advectDyeP; }, get macCormackDyeP() { return programs.macCormackDyeP; },
    get displayHFastP() { return takenOrPutOff('displayHFastP'); },
    get bakeDisplayUvP() { return takenOrPutOff('bakeDisplayUvP'); },
    get displayCachedHP() { return takenOrPutOff('displayCachedHP'); },
    get displayEP() { return takenOrPutOff('displayEP'); },
    get flowFluidHP() { return takenOrPutOff('flowFluidHP'); },
    get flowPlaneFastP() { return programs.flowPlaneFastP; },
    get peekBakeDisplayUvP() { return programs.bakeDisplayUvP; },
    get peekDisplayCachedHP() { return programs.displayCachedHP; },
    get peekFlowFluidHP() { return programs.flowFluidHP; },
    get ink() { return ctx.inkGL || (ctx.inkGL = createFluidInk(ctx.gl)); },
  }));
}
