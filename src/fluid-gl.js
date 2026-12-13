// fluid-gl.js — WebGL2 symmetric Navier–Stokes fluid simulator & chart-aware renderer
// for hyperbolic orbifolds (Dirichlet fold LUTs + wall UBO) and flat 2222 (p2 torus),
// supporting Poincaré disc, upper half-plane, and Klein disc charts.

import { chartGeom } from './chart.js';
import { euclidChartGeom } from './euclid-chart.js';
import { defineFlag, flag } from './flags.js';
import { knob, knobDefs } from './knobs.js';
import { classifyGpu, readGlRenderer } from './governor.js';
import {
  createSphereFluidGL,
  SPHERE_SIM_RES_DESKTOP,
  SPHERE_SIM_RES_PHONE,
  SPHERE_DYE_RES_DESKTOP,
  SPHERE_DYE_RES_PHONE,
} from './fluid-sphere-gl.js';
import { createFluidCuspGL } from './fluid-cusp-gl.js';
import { createVeil } from './fluid-veil.js';
import { createFluidZoomGL } from './fluid-zoom-gl.js';
import { createFluidHypZoomGL } from './fluid-hyp-zoom-gl.js';
import { createFluidSphereZoomGL } from './fluid-sphere-zoom-gl.js';
import { createFluidBloomPass } from './fluid-bloom-gl.js';
import { createGpuFrameMonitor } from './gpu-monitor.js';
import { setPassStateGl } from './fluid-shaders-common.js';
import {
  QUAD_VS,
  probeFormat as probeFormatGl,
  createFbo as createFboGl,
  createDoubleFbo as createDoubleFboGl,
  deleteFbo as deleteFboGl,
  deleteDoubleFbo as deleteDoubleFboGl,
  stageProgramSpec as stageProgramSpecGl,
  finalizeStagedProgram as finalizeStagedProgramGl,
  cleanupStagedPrograms as cleanupStagedProgramsGl,
  compileProgramBatch as compileProgramBatchGl,
  compileProgram as compileProgramGl,
} from './gl-utils.js';
import { unimodularLatticeRemap, tcLatticeRemap } from './fluid-domain.js';
import {
  MAX_FLUID_WALLS, MAX_SPLAT_COPIES, MAX_BATCH_COPIES, MAX_BATCH_JETS,
  BAKE_FOLD_LUT_FS, REMAP_FS, SPLAT_VEL_FS, SPLAT_DYE_FS, BATCH_SPLAT_VEL_FS, BATCH_SPLAT_DYE_FS,
  SYNC_VEL_FS, SYNC_DYE_FS, CURL_FS, VORTICITY_FS, DIVERGENCE_FS, CLEAR_PRESSURE_FS,
  PRESSURE_FS, GRAD_SUB_FS, ADVECT_VEL_FS, ADVECT_DYE_FS, MACCORMACK_DYE_FS, SEEP_DYE_FS,
} from './fluid-shaders-sim.js';
import {
  DISPLAY_VS, DISPLAY_H_FS, DISPLAY_H_FAST_FS, FLOW_FLUID_H_FS, BAKE_DISPLAY_UV_FS, DISPLAY_CACHED_H_FS, DISPLAY_E_FS,
  FLUID_SHADERS, SPARK_SHADERS,
} from './fluid-shaders-display.js';
import { FLOW_PLANE_FAST_FS, FLOW_MAX_TAPS } from './chain-gl-shaders.js';
import {
  SPARK_N, SPECK_N, SPARK_EMITTERS, SPARK_LOOK, SPECK_LOOK, ROSETTE_INK_OUT,
  sparkLifePart, speckLifePart, createSparkSystem,
} from './fluid-sparks-gl.js';
import {
  wantAdaptiveSimRes as wantAdaptiveSimResCfg,
  wantAdaptiveDyeRes as wantAdaptiveDyeResCfg,
  resolveViscosityTuning,
} from './fluid-quality.js';
import { detectDevice, resolveMaxRenderArea, toColMajor3, DEFAULT_E_SYMS, buildFallbackBurst, POWERVR_D_RE } from './fluid-gl-programs.js';
import { createCuspState, readCuspCadence as readCuspCadenceRaw } from './fluid-gl-cusps.js';
import { createHoldGL, HOLD_PROGRAMS, HOLD_RATE as HOLD_RATE_DEFAULT, HOLD_RATE_S } from './fluid-hold-gl.js';
import {
  renderSphericalBranch, renderEuclideanBranch, renderHyperbolicBranch, finishTwoDRender, shutterStepOf,
} from './fluid-gl-render.js';
import { INK_H_VS, INK_H_FS, INK_E_VS, INK_E_FS, createFluidInk, bindInkBlock, inkTilesOn } from './fluid-gl-ink.js';
import {
  uploadWalls, bakeFold, runRemap, runRemapE, runSyncVel, runSyncDye, warmInitial2DPso, warmProgramPso, stepFluidFrame,
} from './fluid-gl-step.js';

export {
  MAX_FLUID_WALLS, MAX_SPLAT_COPIES, MAX_BATCH_COPIES, MAX_BATCH_JETS, FLUID_SHADERS, SPARK_SHADERS,
  SPARK_N, SPECK_N, SPARK_EMITTERS, SPARK_LOOK, SPECK_LOOK, sparkLifePart, speckLifePart,
};

defineFlag('fluid.batchSplat', true, { desc: 'Batch multi-jet velocity and dye splats into 1 vel + 1 dye pass with fused symmetry sync' });
defineFlag('fluid.fusePasses', true, { desc: 'Fuse clearP and fold-LUT symmetry sync passes into simulation shaders' });
defineFlag('fluid.fastShutter', true, { desc: 'Zero-array dual-point differential hyperbolic shutter with convexity fast path, incremental marching, bilinear shutter sampling, and adaptive tap scaling' });
defineFlag('fluid.motionSurrogate', true, { desc: 'Decouple 60 Hz presentation from full PDE cost during fast motion and restore C2 smoothly at rest' });
defineFlag('fluid.swipeSurrogate', true, { desc: 'Use half-cadence 2D PDE stepping and hold cusp/zoom child PDEs steady during fast swipes while presenting 60 Hz motion-blurred frames' });

const INK_SPECS = {
  inkHP: [INK_H_VS, INK_H_FS, { wall: true, label: 'fluid-gl ink H' }],
  inkEP: [INK_E_VS, INK_E_FS, { label: 'fluid-gl ink E' }],
};

export function createFluidGL(overlayCanvas, opts = {}) {
  const { isPhone, isTouch } = detectDevice();
  const isMobile = isTouch;
  const BASE_SIM_RES = isPhone ? 128 : 160;
  let SIM_RES = BASE_SIM_RES;
  const DYE_RES_FLAT = isPhone ? 256 : 512;
  let DYE_RES = DYE_RES_FLAT;
  const SPHERE_SIM_FACE_RES = isPhone ? SPHERE_SIM_RES_PHONE : SPHERE_SIM_RES_DESKTOP;
  const SPHERE_DYE_FACE_RES = isPhone ? SPHERE_DYE_RES_PHONE : SPHERE_DYE_RES_DESKTOP;
  const PRESSURE_ITERS = isPhone ? 10 : 14;
  const MAX_FOLD_STEPS = isPhone ? 28 : 40;

  let perfHooks = opts && opts.perf ? opts.perf : null;
  let onGlChange = opts && typeof opts.onGl === 'function' ? opts.onGl : null;
  let knobsGetter = opts && typeof opts.getKnob === 'function' ? opts.getKnob : null;
  let spanSplat = -1;
  let spanPressure = -1;
  let spanAdvect = -1;
  let spanRender = -1;

  let currentDomain = null;
  let pendingDomain = null;
  let sphereGL = null;
  let cuspGL = null;
  let zoomGL = null;
  let hypZoomGL = null;
  let sphereZoomGL = null;
  let bloomPass = null;
  let gl = null;
  let ready = false;
  let active = false;
  let lost = false;
  let simFormatName = 'none';
  let shutTurn = 0, renderCount = 0, shutCount = 0; // (the shutter: fluid-gl's render, `before`)
  const pendingTransitions = [];
  const prevRenderInfo = {
    W: 0, H: 0, wPx: 0, hPx: 0,
    dyeRes: 0, simRes: 0, tier: -1,
    displayFilter: '', bloomLevels: 0, drsScale: 1,
    childActive: false, childBlend: 0, domainSeq: -1,
  };
  function resetPrevRenderInfo() {
    Object.assign(prevRenderInfo, {
      W: 0, H: 0, wPx: 0, hPx: 0, dyeRes: 0, simRes: 0, tier: -1,
      displayFilter: '', bloomLevels: 0, drsScale: 1, childActive: false, childBlend: 0, domainSeq: -1,
    });
  }
  const ctx = {
    isPhone,
    isTouch,
    BASE_SIM_RES,
    PRESSURE_ITERS,
    MAX_FOLD_STEPS,
    SPHERE_SIM_FACE_RES,
    SPHERE_DYE_FACE_RES,
    prevRenderInfo,
    pendingTransitions,
    cuspState: createCuspState(),
    splatQueue: [],
    pendingParentSphereSplats: [],
    wallBuf: new Float32Array(MAX_FLUID_WALLS * 4 * 4),
    splatUboBuf: new Float32Array((MAX_BATCH_COPIES * 2 + MAX_BATCH_JETS * 2) * 4),
    splatQBuf: new Float32Array(MAX_SPLAT_COPIES * 3),
    splatVBuf: new Float32Array(MAX_SPLAT_COPIES * 2),
    mat3Scratch: new Float32Array(9),
    flowTapsBuf: new Float32Array(FLOW_MAX_TAPS * 4),
    lastStepDt: 1 / 60,
    dyeOnly: false,
    inradiusCosh: 1.0,
    stepCount: 0,
    lastCuspCadence: 'auto',
    lastSwipeSurrogateActive: false,
    swipeSurrogateFrames: 0,
    surrogate2DTick: 0,
    surrogate2DAccumDt: 0,
    fastTouchDragActive: false,
    skippedSphereChildDt: 0,
    skippedHypChildDt: 0,
    lastWrittenFbo: null,
    lastWrittenIsFloat: false,
    lastSceneTex: null,
    lastFidelityMetrics: null,
    lastViewE: null,
    lastViewH: null,
    lastViewS: null,
    lastFlowTaps: null,
  };
  const { cuspState, splatQueue, pendingParentSphereSplats, wallBuf, splatUboBuf, splatQBuf, splatVBuf, mat3Scratch, flowTapsBuf } = ctx;
  let simTime = 0;
  let awakeUntilSim = 0;
  let energy = 0;
  // (what the Fluid print runs on; the Jets print sets its own with setTuning)
  const TUNING = { velFade: 0.985, dyeFade: 0.9975, curl: 28.0, viscosity: 0.5, seep: 0, seepCap: 0.7, seepReach: 2, multiscale: true };
  let velFade = TUNING.velFade, dyeFade = TUNING.dyeFade, curlStrength = TUNING.curl, viscosity = TUNING.viscosity;
  // (whether a window that follows a zoom makes eddies of its own; opens at one scale per fluid-quality.js)
  let multiscale = TUNING.multiscale;
  let seepRate = TUNING.seep, seepCap = TUNING.seepCap, seepReach = TUNING.seepReach;
  let drsScale = 1.0;
  let gpuClass = opts && opts.gpuClass ? opts.gpuClass : (isTouch ? 'mobile_mid' : 'desktop_high');
  let lastRenderTier = 0;
  let emaFrameMs = 16.67;
  let paintShinePts = [];

  function domainBox(domain) {
    if (!domain) return { cx: 0, cy: 0, hx: 0.96, hy: 0.96 };
    const r = domain.rBox || 0.96;
    const dc = domain.domCenter;
    const dh = domain.domHalf;
    return { cx: dc ? dc[0] : 0, cy: dc ? dc[1] : 0, hx: dh ? dh[0] : r, hy: dh ? dh[1] : r };
  }

  let curShutScale = 1.0, leastShutScale = 1.0; // (the moving picture's size, and the least it may have: render)
  let activeMovingTouch = false;
  let gpuHot = false;
  let gpuHotCoolFrames = 0;

  let lastCanvasW = 0;
  let lastCanvasH = 0;
  let lastShut = null;
  const gpuDimsScratch = { w: 0, h: 0 };
  const gpuMetaScratch = {
    simRes: 0,
    dyeRes: 0,
    childActive: false,
    childRes: 0,
    cuspCount: 0,
    bloomLevels: 0,
    shutTaps: 0,
  };
  const gpuMonitor = createGpuFrameMonitor(null, {
    source: 'fluid-gl',
    ringSize: 6,
    historySize: 32,
    strictDrawCounts: true,
    getDims: () => {
      gpuDimsScratch.w = lastCanvasW;
      gpuDimsScratch.h = lastCanvasH;
      return gpuDimsScratch;
    },
    getMeta: () => {
      const isSphere = !!(currentDomain && currentDomain.kind === 'S');
      const childKind = currentDomain ? currentDomain.kind : 'H';
      const childObj = childKind === 'S' ? sphereZoomGL : (childKind === 'H' ? hypZoomGL : zoomGL);
      const childOn = !!(childObj && typeof childObj.isActive === 'function' && childObj.isActive());
      const fm = ctx.lastFidelityMetrics;
      gpuMetaScratch.simRes = isSphere ? (sphereGL ? sphereGL.simFaceRes : SPHERE_SIM_FACE_RES) : SIM_RES;
      gpuMetaScratch.dyeRes = isSphere ? 2 * (sphereGL ? sphereGL.dyeFaceRes : SPHERE_DYE_FACE_RES) : DYE_RES;
      gpuMetaScratch.childActive = fm ? !!fm.childActive : childOn;
      gpuMetaScratch.childRes = childOn && Number.isFinite(childObj.dyeRes) ? childObj.dyeRes : 0;
      gpuMetaScratch.cuspCount = cuspGL ? cuspGL.count() : 0;
      gpuMetaScratch.bloomLevels = fm ? (fm.bloomLevels || 0) : 0;
      gpuMetaScratch.shutTaps = ctx.lastFlowTaps ? (ctx.lastFlowTaps.total || 0) : (lastShut ? (lastShut.taps || 0) : 0);
      return gpuMetaScratch;
    },
  });

  let inkGL = null, inkFailed = false;
  const makeStats = (extra = null) => {
    const isSphere = !!(currentDomain && currentDomain.kind === 'S');
    const box = currentDomain && currentDomain.kind === 'H' ? domainBox(currentDomain) : null;
    return {
      ready, active, lost,
      awake: !!(ready && !lost && (splatQueue.length > 0 || (simTime < awakeUntilSim && energy > 0.015))),
      mode: currentDomain ? currentDomain.kind : null,
      simRes: isSphere ? (sphereGL ? sphereGL.simFaceRes : SPHERE_SIM_FACE_RES) : SIM_RES,
      dyeRes: isSphere ? 2 * (sphereGL ? sphereGL.dyeFaceRes : SPHERE_DYE_FACE_RES) : DYE_RES,
      pressureIters: isSphere ? (sphereGL ? sphereGL.pressureIters : (isPhone ? 12 : 14)) : PRESSURE_ITERS,
      maxFoldSteps: MAX_FOLD_STEPS,
      ...(isSphere ? {
        sphereSolver: 'cubemap',
        sphereSimFaceRes: sphereGL ? sphereGL.simFaceRes : SPHERE_SIM_FACE_RES,
        sphereDyeFaceRes: sphereGL ? sphereGL.dyeFaceRes : SPHERE_DYE_FACE_RES,
        sphereMrtWidth: sphereGL && typeof sphereGL.mrtWidth === 'function' ? sphereGL.mrtWidth() : 0,
      } : {}),
      domCenter: box ? [box.cx, box.cy] : null,
      domHalf: box ? [box.hx, box.hy] : null,
      drsScale, isPhone, gpuClass, multiscale,
      dyeOnly: ctx.dyeOnly,
      hypZoomActive: !!(hypZoomGL && hypZoomGL.isActive()),
      sphereZoomActive: !!(sphereZoomGL && sphereZoomGL.isActive()),
      bloomActive: !!flag('fluid.bloom'),
      isMobile, emaFrameMs,
      stepCount: ctx.stepCount,
      queueLen: splatQueue.length,
      format: currentDomain && currentDomain.kind === 'S' && sphereGL ? sphereGL.format : simFormatName,
      frames: renderCount, shutFrames: shutCount,
      shut: lastShut ? { ...lastShut } : null,
      shutScale: curShutScale,
      cuspCadence: ctx.lastCuspCadence,
      movingTouch: activeMovingTouch, gpuHot,
      swipeSurrogateActive: ctx.lastSwipeSurrogateActive,
      swipeSurrogateFrames: ctx.swipeSurrogateFrames,
      flowTaps: ctx.lastFlowTaps ? { ...ctx.lastFlowTaps } : null,
      // (how the last ink was laid: tiles, or the passes over the whole picture; and what was in it)
      ink: { tiles: !!ctx.inkLaid, failed: inkFailed, ...(inkGL ? inkGL.stats() : null) },
      cuspCount: cuspGL ? cuspGL.count() : 0,
      zoomActive: !!(zoomGL && zoomGL.isActive()),
      zoomSpan: zoomGL && zoomGL.isActive() ? zoomGL.rect().span : 0,
      ...(extra || null),
    };
  };

  if (typeof document === 'undefined' || !overlayCanvas) {
    return {
      canvas: null,
      get gl() { return null; },
      isReady: () => false,
      isActive: () => false,
      setVisible: () => {},
      setDomain: (domain) => { currentDomain = domain || null; },
      setTuning: () => ({ velFade, dyeFade, curl: curlStrength, viscosity, seep: seepRate, seepCap, seepReach, multiscale, dyeOnly: ctx.dyeOnly }),
      setSparkLook: () => ({ ...SPARK_LOOK }),
      setSpecks: () => ({ ...SPECK_LOOK, tint: [...SPECK_LOOK.tint] }),
      readSpecks: () => [],
      setPerf: () => {},
      setKnobGetter: () => {},
      finishGl: () => {},
      queueSplat: () => {},
      burst: () => {},
      clear: () => {},
      step: () => false,
      setHoldClock: () => {},
      setHold: () => 0,
      holdStats: () => ({ on: false, rate: 0, kept: 0, slots: 0, pulls: 0, weights: [0, 0, 0], ready: false }),
      render: () => false,
      redraw: () => false,
      isAwake: () => false,
      invalidateSize: () => {},
      getGpuMetrics: () => gpuMonitor.snapshot(false),
      resetGpuMonitor: () => {},
      stats: () => makeStats(),
    };
  }

  const glCanvas = document.createElement('canvas');
  glCanvas.className = 'fluid-gl';
  glCanvas.setAttribute('aria-hidden', 'true');
  glCanvas.setAttribute('data-ss-comments', 'off');
  glCanvas.style.visibility = 'hidden';
  if (overlayCanvas.parentElement) {
    overlayCanvas.parentElement.insertBefore(glCanvas, overlayCanvas);
  }

  let initTried = false;
  let activeWant = false;
  let velFmtNow = null, scalarFmtNow = null, dyeFmtNow = null, lutFmtNow = null;
  let curVpW = 0, curVpH = 0, lastStepPerfNow = 0, slowStreak = 0, fastStreak = 0;
  let currentWrapS = 0, currentWrapT = 0;
  let emptyVao = null, wallUbo = null, splatUbo = null;

  let bakeFoldP, remapP, splatVelP, splatDyeP, batchSplatVelP, batchSplatDyeP, syncVelP, syncDyeP;
  let inkHP = null, inkEP = null;
  let curlP, vorticityP, divP, clearP, pressureP, gradSubP, advectVelP, advectDyeP, macCormackDyeP, seepDyeP;
  let displayHP, displayHFastP, bakeDisplayUvP, displayCachedHP, displayEP, flowFluidHP = null, flowPlaneFastP = null;
  let velFbo, dyeFbo, dyeTmpFbo, pressureFbo, divFbo, curlFbo, foldSimFbo, foldDyeFbo;
  let shutSharpFbo = null, shutTmpFbo = null, shutTmpSrgb = false;
  const sparks = createSparkSystem({
    getGl: () => gl,
    isLost: () => lost,
    isReady: () => ready,
    getDomain: () => currentDomain,
    getDomBox: () => ({ domCx, domCy, domHx, domHy }),
    getSimTime: () => simTime,
    getDyeRes: () => DYE_RES,
    getPerfHooks: () => perfHooks,
    getVelRead: () => velFbo.read,
    getDyeRead: () => dyeFbo.read,
    attachFoldDye: (unit) => foldDyeFbo.attach(unit),
    attachFoldSim: (unit) => foldSimFbo.attach(unit),
    setDomainModeUniforms: (u, skip) => setDomainModeUniforms(u, skip),
    blit: (targetFbo, w, h) => blit(targetFbo, w, h),
    setViewportCache: (w, h) => { curVpW = w; curVpH = h; },
    createFbo: (...a) => createFbo(...a),
    createDoubleFbo: (...a) => createDoubleFbo(...a),
    ensureRemapP: () => ensureRemapP(),
    domainBox: (d) => domainBox(d),
    getMaxFoldSteps: () => MAX_FOLD_STEPS,
    toColMajor3: (M, out) => toColMajor3(M, out),
  });
  const shownDye = () => sparks.shownDye(dyeFbo.read);
  let lastRenderArgs = null;
  let lastRenderChart = 'disc';
  let lastRenderZoom = 1;
  const symMBuf = new Float32Array(12 * 4);
  const symTBuf = new Float32Array(12 * 2);
  const symABuf = new Float32Array(12 * 4);
  const uvCache = {
    key: new Float64Array(22),
    streak: 0,
    valid: false,
    bakedDomainSeq: -1,
    fbo: null,
  };
  const shutFboPool = new Map();
  const uvCachePool = new Map();
  const simGridPool = new Map();
  const dyeGridPool = new Map();
  let displayUvFmt = null;
  let displayUvCuspFmt = null;
  let simIsFloat = false;
  let domCx = 0, domCy = 0, domHx = 0.96, domHy = 0.96;
  let domainSeq = 0, rendersSinceDomain = 0;
  let resources2DReady = false, rgba32fNearestCap = false, srgbFboCap = false;
  let glGpuClass = 'desktop_high', glMaxTextureSize = 0;
  let glRenderer = (opts && typeof opts.renderer === 'string') ? opts.renderer : '';
  const isPowerVrD = (r = glRenderer) => POWERVR_D_RE.test(r || '');
  let parallelExt = null, hasParallelCompile = false;
  let lazyPending = [], corePending = [], lazyFlowPlanePending = null;
  const lazyBegun = new Set();
  Object.assign(ctx, { uvCache, sparks, gpuMonitor });

  const stageProgramSpec = (spec) => stageProgramSpecGl(gl, spec);
  const finalizeStagedProgram = (st) => finalizeStagedProgramGl(gl, st);
  const cleanupStagedPrograms = (staged) => cleanupStagedProgramsGl(gl, staged);
  const compileProgramBatch = (specs) => compileProgramBatchGl(gl, specs);
  const compileProgram = (vsSrc, fsSrc, uboOpts = false) => compileProgramGl(gl, vsSrc, fsSrc, uboOpts);
  // ("Time + Color": the hand that draws the flow towards the film that has the assignment's law, fluid-hold-gl.js.
  // Made when a piece of surface first asks for it: a flat or a hyperbolic one whose assignment costs time or moves
  // colours.)
  let holdGL = null, holdRate = null, holdClock = 0;
  const veil = createVeil();
  const holdOf = (d) => {
    const h = d && d.tc && d.tc.hold && d.tc.hold.list && d.tc.hold.list.length ? d.tc.hold : null;
    if (!h) return null;
    if (d.kind === 'E') return !d.frieze && !d.rosette && !h.kind ? h : null;
    if (d.kind === 'H') return h.kind === 'H' && Array.isArray(d.walls) && d.walls.length ? h : null;
    return null;
  };
  function holdStep(dt) {
    const h = holdOf(currentDomain);
    if (!h) { if (holdGL) holdGL.step(ctx, dt, null); return false; }
    if (!holdGL) { holdGL = createHoldGL({ gl, program: holdProgram, createFbo }); holdGL.setRate(holdRate); }
    holdGL.setClock(holdClock);
    return holdGL.step(ctx, dt, h, currentDomain);
  }

  const holdProgs = { flat: null, table: null, plane: null };
  const canHold = (d) => !!d && (d.kind === 'E' ? !d.frieze && !d.rosette : d.kind === 'H');      // (a piece with cusps takes an offset too since Sat 12 Dec 2026)
  const holdEntry = (key, when) => ({
    key: 'hold.' + key, spec: HOLD_PROGRAMS[key], when, get: () => holdProgs[key], assign: (p) => { holdProgs[key] = p; },
  });

  // (`when`: a program that only some pieces use is made at idle on those; on the others when it is first asked for)
  const LAZY_WARM_LIST = [
    { key: 'splatVelP', spec: [QUAD_VS, SPLAT_VEL_FS, false], get: () => splatVelP, assign: (p) => { splatVelP = p; } },
    { key: 'splatDyeP', spec: [QUAD_VS, SPLAT_DYE_FS, false], get: () => splatDyeP, assign: (p) => { splatDyeP = p; } },
    { key: 'syncDyeP', spec: [QUAD_VS, SYNC_DYE_FS, false], get: () => syncDyeP, assign: (p) => { syncDyeP = p; } },
    { key: 'clearP', spec: [QUAD_VS, CLEAR_PRESSURE_FS, false], get: () => clearP, assign: (p) => { clearP = p; } },
    { key: 'seepDyeP', spec: [QUAD_VS, SEEP_DYE_FS, false], get: () => seepDyeP, assign: (p) => { seepDyeP = p; } },
    { key: 'displayHP', spec: [DISPLAY_VS, DISPLAY_H_FS, { wall: true }], get: () => displayHP, assign: (p) => { displayHP = p; } },
    { key: 'flowFluidHP', spec: [DISPLAY_VS, FLOW_FLUID_H_FS, false], get: () => flowFluidHP, assign: (p) => { flowFluidHP = p; } },
    { key: 'remapP', spec: [QUAD_VS, REMAP_FS, { wall: true }], get: () => remapP, assign: (p) => { remapP = p; } },
    holdEntry('flat', canHold),
    holdEntry('table', (d) => canHold(d) && d.kind === 'H'),
    holdEntry('plane', (d) => canHold(d) && d.kind === 'H'),
  ];
  const notNow = (entry) => !!entry.when && !entry.when(currentDomain);

  function takeStagedItem(st, assign, throwOnErr = false) {
    try {
      const p = finalizeStagedProgram(st);
      assign(p);
      return p;
    } catch (err) {
      cleanupStagedPrograms([st]);
      if (throwOnErr) throw err;
      return null;
    }
  }

  /** A program of the hand: null while the card is still making it, so that no frame waits for one (fluid-hold-gl.js). */
  function holdProgram(name) {
    const idx = LAZY_WARM_LIST.findIndex((e) => e.key === 'hold.' + name), entry = LAZY_WARM_LIST[idx];
    if (entry.get() || !hasParallelCompile) return ensureLazyProgram(idx);
    const at = lazyPending.findIndex((it) => it.entry === entry);
    if (at < 0) { lazyPending.push({ entry, st: stageProgramSpec(entry.spec) }); return null; }
    if (!gl.getProgramParameter(lazyPending[at].st.prog, parallelExt.COMPLETION_STATUS_KHR)) return null;
    return takeStagedItem(lazyPending.splice(at, 1)[0].st, entry.assign, true);
  }

  function ensureLazyProgram(idx) {
    const entry = LAZY_WARM_LIST[idx];
    const cur = entry.get();
    if (cur) return cur;
    const pIdx = lazyPending.findIndex((item) => item.entry === entry);
    if (pIdx >= 0) return takeStagedItem(lazyPending.splice(pIdx, 1)[0].st, entry.assign, true);
    const p = compileProgram(entry.spec[0], entry.spec[1], entry.spec[2]);
    entry.assign(p);
    return p;
  }

  // The ink of a step (fluid-gl-ink.js): a program for the hyperbolic plane and one for the plane. A card that will
  // not have them keeps the passes over the whole picture, whose program is then made when it is first asked for.
  function ensureInkP(kind) {
    const flat = kind === 'E';
    if (inkFailed) return null;
    if (flat ? inkEP : inkHP) return flat ? inkEP : inkHP;
    const key = flat ? 'inkEP' : 'inkHP', spec = INK_SPECS[key];
    try {
      if (!finalizeCoreKey(key)) {
        const p = bindInkBlock(gl, compileProgram(spec[0], spec[1], spec[2]));
        if (flat) inkEP = p; else inkHP = p;
      }
      return flat ? inkEP : inkHP;
    } catch {
      inkFailed = true;
      return null;
    }
  }
  const ensureInkGL = () => (inkGL || (inkGL = createFluidInk(gl)));
  function ensureBatchSplatDyeP() {
    if (!batchSplatDyeP) batchSplatDyeP = compileProgram(QUAD_VS, BATCH_SPLAT_DYE_FS, { splat: true });
    return batchSplatDyeP;
  }

  function finalizeCoreKey(key) {
    const idx = corePending.findIndex((it) => it.key === key);
    if (idx < 0) return null;
    const item = corePending.splice(idx, 1)[0];
    return takeStagedItem(item.st || stageProgramSpec(item.spec), item.assign, true);
  }

  /** Have the card start on what was put off: all of it, or only what a piece of that kind is drawn with. */
  function stageCorePending(kind = null) {
    let n = 0;
    for (const it of corePending) if (!it.st && (!kind || it.kind === kind)) { it.st = stageProgramSpec(it.spec); n++; }
    return n;
  }

  /**
   * The same, one program a frame, for a picture that moves from its first frame on: under Play no frame is at rest, and
   * a change of surface found the other geometry's programs not begun, and waited for five of them in its own frame.
   */
  function stageOnePending() {
    if (!gl || !ready || lost || !hasParallelCompile) return false;
    const it = corePending.find((x) => !x.st);
    if (it) it.st = stageProgramSpec(it.spec);
    return !!it;
  }

  function warmCorePendingStep() {
    if (!gl || !ready || lost || !hasParallelCompile) return false;
    if (stageCorePending()) return true;
    let linkedKey = null;
    for (let i = corePending.length - 1; i >= 0; i--) {
      const item = corePending[i];
      if (!gl.getProgramParameter(item.st.prog, parallelExt.COMPLETION_STATUS_KHR)) continue;
      corePending.splice(i, 1);
      if (takeStagedItem(item.st, item.assign)) linkedKey = item.key;
      break;
    }
    if (!linkedKey && lazyFlowPlanePending && gl.getProgramParameter(lazyFlowPlanePending.prog, parallelExt.COMPLETION_STATUS_KHR)) {
      const st = lazyFlowPlanePending;
      lazyFlowPlanePending = null;
      if (takeStagedItem(st, (p) => { flowPlaneFastP = p; })) linkedKey = 'flowPlaneFastP';
    }
    if (bloomPass && typeof bloomPass.pollReady === 'function') {
      bloomPass.pollReady();
    }
    if (linkedKey === 'remapP' || linkedKey === 'displayHFastP' || linkedKey === 'flowFluidHP' || linkedKey === 'displayEP' || linkedKey === 'flowPlaneFastP') {
      warmProgramPso(ctx, linkedKey);
    }
    return !!linkedKey;
  }

  function warmLazyProgramsStep() {
    if (!gl || !ready || lost) return;
    if (hasParallelCompile) {
      // (one is begun in a step, and not all of them at once: where the surface had just been changed under Play, a frame
      //  had ten to begin. One that failed is not begun again)
      const next = LAZY_WARM_LIST.find((entry) => !lazyBegun.has(entry) && !entry.get() && !notNow(entry) && !lazyPending.some((it) => it.entry === entry) && !corePending.some((it) => it.key === entry.key));
      if (next) { lazyBegun.add(next); lazyPending.push({ entry: next, st: stageProgramSpec(next.spec) }); return; }
      if (lazyPending.length === 0) return;
      const item = lazyPending[0];
      if (!gl.getProgramParameter(item.st.prog, parallelExt.COMPLETION_STATUS_KHR)) return;
      lazyPending.shift();
      takeStagedItem(item.st, item.entry.assign);
      return;
    }
    for (let i = 0; i < LAZY_WARM_LIST.length; i++) {
      const entry = LAZY_WARM_LIST[i];
      if (!entry.get() && !notNow(entry)) {
        try {
          entry.assign(compileProgram(entry.spec[0], entry.spec[1], entry.spec[2]));
        } catch {
          // ignore on minimal mocks
        }
        return;
      }
    }
    if (inkTilesOn() && !inkFailed && !(inkHP && inkEP)) { ensureInkP(inkHP ? 'E' : 'H'); return; }
    if (!flowPlaneFastP && currentDomain && currentDomain.kind === 'E') {
      if (ensureFlowPlaneFastP()) warmProgramPso(ctx, 'flowPlaneFastP');
    }
  }

  // Lazy getters for legacy / non-fused / rare fallback shader programs (warmed asynchronously at idle)
  const ensureRemapP = () => (remapP || finalizeCoreKey('remapP') || ensureLazyProgram(7));
  const ensureSplatVelP = () => ensureLazyProgram(0);
  const ensureSplatDyeP = () => ensureLazyProgram(1);
  const ensureSyncDyeP = () => ensureLazyProgram(2);
  const ensureClearP = () => ensureLazyProgram(3);
  const ensureSeepDyeP = () => ensureLazyProgram(4);
  const ensureDisplayHP = () => ensureLazyProgram(5);
  function ensureFlowFluidHP() {
    if (!flowFluidHP) {
      try {
        flowFluidHP = finalizeCoreKey('flowFluidHP') || ensureLazyProgram(6);
      } catch {
        flowFluidHP = null;
      }
    }
    return flowFluidHP;
  }
  function stageFlowPlaneFastP() {
    if (!flowPlaneFastP && !lazyFlowPlanePending && gl && !lost && hasParallelCompile) {
      try {
        lazyFlowPlanePending = stageProgramSpec([DISPLAY_VS, FLOW_PLANE_FAST_FS, false]);
      } catch {
        lazyFlowPlanePending = null;
      }
    }
  }
  function ensureFlowPlaneFastP() {
    if (flowPlaneFastP) return flowPlaneFastP;
    if (!gl || lost) return null;
    if (lazyFlowPlanePending) {
      if (hasParallelCompile && !gl.getProgramParameter(lazyFlowPlanePending.prog, parallelExt.COMPLETION_STATUS_KHR)) {
        return null;
      }
      const st = lazyFlowPlanePending;
      lazyFlowPlanePending = null;
      return takeStagedItem(st, (p) => { flowPlaneFastP = p; });
    }
    if (hasParallelCompile) {
      stageFlowPlaneFastP();
      return null;
    }
    try {
      flowPlaneFastP = compileProgram(DISPLAY_VS, FLOW_PLANE_FAST_FS, false);
    } catch {
      flowPlaneFastP = null;
    }
    return flowPlaneFastP;
  }
  function ensureShutFbos(wPx, hPx) {
    if (shutSharpFbo && shutTmpFbo && shutSharpFbo.w === wPx && shutSharpFbo.h === hPx) return true;
    const useSrgb = !!srgbFboCap;
    const key = `${wPx}x${hPx}x${useSrgb ? 1 : 0}`;
    const hit = shutFboPool.get(key);
    if (hit) {
      shutFboPool.delete(key);
      shutFboPool.set(key, hit);
      shutSharpFbo = hit.sharp;
      shutTmpFbo = hit.tmp;
      shutTmpSrgb = hit.srgb;
      return true;
    }
    const shutFmt = useSrgb ? gl.SRGB8_ALPHA8 : gl.RGBA8;
    const sharp = createFbo(wPx, hPx, shutFmt, gl.RGBA, gl.UNSIGNED_BYTE, gl.LINEAR);
    const tmp = createFbo(wPx, hPx, shutFmt, gl.RGBA, gl.UNSIGNED_BYTE, gl.LINEAR);
    if (!sharp || !tmp) {
      if (sharp) deleteFboGl(gl, sharp);
      if (tmp) deleteFboGl(gl, tmp);
      return false;
    }
    const entry = { sharp, tmp, srgb: useSrgb };
    shutFboPool.set(key, entry);
    if (shutFboPool.size > 3) {
      for (const [oldKey, oldEntry] of shutFboPool) {
        if (oldKey === key) continue;
        shutFboPool.delete(oldKey);
        deleteFboGl(gl, oldEntry.sharp);
        deleteFboGl(gl, oldEntry.tmp);
        if (shutFboPool.size <= 3) break;
      }
    }
    shutSharpFbo = sharp;
    shutTmpFbo = tmp;
    shutTmpSrgb = useSrgb;
    return true;
  }

  function acquireUvCacheFbo(wPx, hPx, activeUvFmt, needCuspUv) {
    const key = `${wPx}x${hPx}x${needCuspUv ? 1 : 0}`;
    if (uvCache.fbo && uvCache.fbo.w === wPx && uvCache.fbo.h === hPx && !!uvCache.fbo.isCusp === !!needCuspUv) {
      return uvCache.fbo;
    }
    const hit = uvCachePool.get(key);
    if (hit) {
      uvCachePool.delete(key);
      uvCachePool.set(key, hit);
      uvCache.fbo = hit;
      return hit;
    }
    const fbo = createFbo(wPx, hPx, activeUvFmt.internal, activeUvFmt.format, activeUvFmt.type, gl.NEAREST);
    if (!fbo) return null;
    fbo.isCusp = !!needCuspUv;
    uvCachePool.set(key, fbo);
    if (uvCachePool.size > 2) {
      for (const [oldKey, oldFbo] of uvCachePool) {
        if (oldKey === key) continue;
        uvCachePool.delete(oldKey);
        deleteFboGl(gl, oldFbo);
        if (uvCachePool.size <= 2) break;
      }
    }
    uvCache.fbo = fbo;
    return fbo;
  }

  const probeFormat = (internalFormat, format, type, filter) =>
    probeFormatGl(gl, internalFormat, format, type, filter);

  function createFbo(w, h, internalFormat, format, type, filter, wrap = gl.CLAMP_TO_EDGE) {
    const f = createFboGl(gl, w, h, internalFormat, format, type, filter, wrap);
    curVpW = w;
    curVpH = h;
    return f;
  }

  function createDoubleFbo(w, h, internalFormat, format, type, filter, wrap = gl.CLAMP_TO_EDGE) {
    const f = createDoubleFboGl(gl, w, h, internalFormat, format, type, filter, wrap);
    curVpW = w;
    curVpH = h;
    return f;
  }

  function resetWrapAndVp(ws, wt) {
    currentWrapS = currentWrapT = -1;
    setSimWrap(ws, wt);
    curVpW = 0; curVpH = 0;
  }

  function blitRemapResized(isVel, res, oldRead, dstFbo) {
    setPassState();
    gl.useProgram(remapP.prog);
    if (remapP.u.uMode != null) gl.uniform1i(remapP.u.uMode, 1);
    if (remapP.u.uEuclidU != null) gl.uniform4f(remapP.u.uEuclidU, 1, 0, 0, 1);
    gl.uniform1i(remapP.u.uIsVel, isVel ? 1 : 0);
    gl.uniform1i(remapP.u.uRes, res);
    gl.uniform1i(remapP.u.uSrc, oldRead.attach(0));
    blit(dstFbo, res, res);
  }

  function prepareGridPoolSwap(pool, oldRes, nextRes, curBundle, mainFbo, preserve) {
    if (preserve) ensureRemapP();
    const canKeep = !!(preserve && mainFbo && remapP && currentDomain && (currentDomain.kind === 'H' || currentDomain.kind === 'E'));
    const oldRead = canKeep ? mainFbo.read : null;
    if (curBundle) {
      pool.delete(oldRes);
      pool.set(oldRes, curBundle);
    }
    ctx.lastWrittenFbo = null;
    ctx.lastWrittenIsFloat = false;
    const hit = pool.get(nextRes) || null;
    if (hit) pool.delete(nextRes);
    return { canKeep, oldRead, hit };
  }

  function evictGridPool(pool, deleteEntry) {
    while (pool.size > 2) {
      const oldestKey = pool.keys().next().value;
      const oldEntry = pool.get(oldestKey);
      pool.delete(oldestKey);
      if (oldEntry) deleteEntry(oldEntry);
    }
  }

  function setDyeGrid(res, preserve = false) {
    if (!gl || !ready || lost || res === DYE_RES) return false;
    if (!resources2DReady) { DYE_RES = res; return true; }
    const bundle = (dyeFbo && dyeTmpFbo && foldDyeFbo) ? { dyeFbo, dyeTmpFbo, foldDyeFbo } : null;
    const { canKeep, oldRead, hit } = prepareGridPoolSwap(dyeGridPool, DYE_RES, res, bundle, dyeFbo, preserve);
    uvCache.valid = false;
    DYE_RES = res;
    if (hit) {
      ({ dyeFbo, dyeTmpFbo, foldDyeFbo } = hit);
    } else {
      dyeFbo = createDoubleFbo(DYE_RES, DYE_RES, dyeFmtNow.internal, dyeFmtNow.format, dyeFmtNow.type, dyeFmtNow.filter);
      dyeTmpFbo = createFbo(DYE_RES, DYE_RES, dyeFmtNow.internal, dyeFmtNow.format, dyeFmtNow.type, dyeFmtNow.filter);
      foldDyeFbo = createFbo(DYE_RES, DYE_RES, lutFmtNow.internal, lutFmtNow.format, lutFmtNow.type, gl.NEAREST);
    }
    const oldSparkInk = sparks.resizeGridFbos(canKeep, DYE_RES, dyeFmtNow);
    resetWrapAndVp(currentWrapS, currentWrapT);
    if (canKeep && oldRead) {
      blitRemapResized(false, DYE_RES, oldRead, dyeFbo.read.fbo);
      sparks.remapOldInk(oldSparkInk, remapP, DYE_RES);
      bakeFold(ctx, currentDomain, { sim: false, dye: true });
    } else if (!hit) {
      clearFboList([dyeFbo.read, dyeFbo.write, dyeTmpFbo]);
    }
    evictGridPool(dyeGridPool, (e) => {
      deleteFboGl(gl, e.dyeFbo.read); deleteFboGl(gl, e.dyeFbo.write);
      deleteFboGl(gl, e.dyeTmpFbo); deleteFboGl(gl, e.foldDyeFbo);
    });
    return true;
  }

  function setSimGrid(res, preserve = false) {
    if (!gl || !ready || lost || res === SIM_RES) return false;
    if (!resources2DReady) { SIM_RES = res; return true; }
    const bundle = (velFbo && pressureFbo && divFbo && curlFbo && foldSimFbo)
      ? { velFbo, pressureFbo, divFbo, curlFbo, foldSimFbo }
      : null;
    const { canKeep, oldRead, hit } = prepareGridPoolSwap(simGridPool, SIM_RES, res, bundle, velFbo, preserve);
    SIM_RES = res;
    if (hit) {
      ({ velFbo, pressureFbo, divFbo, curlFbo, foldSimFbo } = hit);
    } else {
      velFbo = createDoubleFbo(SIM_RES, SIM_RES, velFmtNow.internal, velFmtNow.format, velFmtNow.type, velFmtNow.filter);
      pressureFbo = createDoubleFbo(SIM_RES, SIM_RES, scalarFmtNow.internal, scalarFmtNow.format, scalarFmtNow.type, scalarFmtNow.filter);
      divFbo = createFbo(SIM_RES, SIM_RES, scalarFmtNow.internal, scalarFmtNow.format, scalarFmtNow.type, gl.NEAREST);
      curlFbo = createFbo(SIM_RES, SIM_RES, scalarFmtNow.internal, scalarFmtNow.format, scalarFmtNow.type, scalarFmtNow.filter);
      foldSimFbo = createFbo(SIM_RES, SIM_RES, lutFmtNow.internal, lutFmtNow.format, lutFmtNow.type, gl.NEAREST);
    }
    resetWrapAndVp(currentWrapS, currentWrapT);
    if (canKeep && oldRead) {
      blitRemapResized(true, SIM_RES, oldRead, velFbo.read.fbo);
      clearFboList([pressureFbo.read, pressureFbo.write]);
      bakeFold(ctx, currentDomain, { sim: true, dye: false });
    } else if (!hit) {
      clearFboList([velFbo.read, velFbo.write, pressureFbo.read, pressureFbo.write, divFbo, curlFbo]);
    }
    evictGridPool(simGridPool, (e) => {
      deleteFboGl(gl, e.velFbo.read); deleteFboGl(gl, e.velFbo.write);
      deleteFboGl(gl, e.pressureFbo.read); deleteFboGl(gl, e.pressureFbo.write);
      deleteFboGl(gl, e.divFbo); deleteFboGl(gl, e.curlFbo); deleteFboGl(gl, e.foldSimFbo);
    });
    return true;
  }

  const isWideEuclidPlane = (domain) => {
    const eMax = domain.e1 && domain.e2
      ? Math.max(Math.hypot(domain.e1[0], domain.e1[1]), Math.hypot(domain.e2[0], domain.e2[1]))
      : 0;
    return eMax >= 2.5 || Math.min(lastCanvasW, lastCanvasH) >= 900;
  };

  function seedCanvasDimsFromOverlay() {
    if (lastCanvasW > 2 && lastCanvasH > 2) return;
    if (!overlayCanvas) return;
    const ow = Number(overlayCanvas.width) || 0;
    const oh = Number(overlayCanvas.height) || 0;
    if (ow > 2 && oh > 2) {
      lastCanvasW = ow;
      lastCanvasH = oh;
      return;
    }
    const dprGuess = (typeof window !== 'undefined' && Number(window.devicePixelRatio) > 0)
      ? Math.min(2, Number(window.devicePixelRatio))
      : 1;
    const cw = Math.round((Number(overlayCanvas.clientWidth) || 0) * dprGuess);
    const ch = Math.round((Number(overlayCanvas.clientHeight) || 0) * dprGuess);
    if (cw > 2 && ch > 2) {
      lastCanvasW = cw;
      lastCanvasH = ch;
    }
  }

  const adaptiveGridDisplayFilter = (stepRate) =>
    (flag('perf.governor') === true && stepRate !== 2 && gpuClass !== 'mobile_low' && glGpuClass !== 'mobile_low')
      ? 'catmull'
      : readKnob('fluid.displayFilter');

  // The grids are the same at the full tier and at the one a drag takes ("I don't want to have these sharp transitions
  // between qualities while I'm looking at the picture", 7 Dec 2026, 14:31; "when the quality setting drops … this
  // should be fixed", 11 Dec, 17:57). That tier gives way in work that is not seen (the solver's turns, the second
  // half of the ink's advection); a grid of another size is seen twice, when the hand lifts and when the picture has
  // rested, and it was made anew each time, with the flow's past that an assignment with a cost reads.
  const fullGrids = (tier) => tier <= (gpuClass === 'desktop_high' ? 0 : 1);

  const wantAdaptiveSimRes = (domain, chart = 'disc') => {
    const stepRate = readKnob('fluid.stepRate');
    const displayFilter = adaptiveGridDisplayFilter(stepRate);
    const baseSim = wantAdaptiveSimResCfg(domain, chart, { baseSimRes: BASE_SIM_RES, isPhone, domHx, domHy, displayFilter, stepRate });
    if (!domain || displayFilter === 'bilinear' || stepRate === 2 || isPhone || !fullGrids(lastRenderTier)) return baseSim;
    if (domain.kind === 'H' && domain.colorSym) {
      if (!isTouch && gpuClass === 'desktop_high') return Math.max(256, baseSim);
      if (gpuClass === 'tablet_high') return Math.max(192, baseSim);
    }
    if (domain.kind === 'E' && !domain.frieze && !domain.rosette && chart === 'plane') {
      if (!isTouch && gpuClass === 'desktop_high') {
        return Math.max(isWideEuclidPlane(domain) ? 448 : 256, baseSim);
      }
      if (gpuClass === 'tablet_high' && isWideEuclidPlane(domain)) {
        return Math.max(224, baseSim);
      }
    }
    return baseSim;
  };

  const wantAdaptiveDyeRes = (domain, chart = 'disc', zoom = 1, tier = lastRenderTier, dyeOnlyNow = ctx.dyeOnly) => {
    const stepRate = readKnob('fluid.stepRate');
    const displayFilter = adaptiveGridDisplayFilter(stepRate);
    const base = wantAdaptiveDyeResCfg(domain, chart, zoom, {
      dyeResFlat: DYE_RES_FLAT, currentDyeRes: DYE_RES, isPhone, domHx, domHy, displayFilter, stepRate, dyeOnly: dyeOnlyNow,
    });
    if (!domain || displayFilter === 'bilinear' || stepRate === 2) return base;
    // (a rosette's one cell is 6.4 units wide, and the picture shows 3.2 of them from the point to its nearer side: 1024
    // texels were 1.5 device px to a texel in the laptop's picture of before, and 2.1 over the whole of its window since
    // his notes of Fri 11 Dec 2026, 16:38 and 18:24, where the top line says "blurry")
    if (
      domain.rosette && !isPhone && !isTouch && gpuClass === 'desktop_high' && tier === 0
      && Math.min(lastCanvasW, lastCanvasH) >= 1800
    ) return Math.max(1536, base);
    if (
      domain.kind === 'H' && domain.colorSym
      && !isPhone && (gpuClass === 'desktop_high' || gpuClass === 'tablet_high')
      && fullGrids(tier)
    ) return Math.max(1024, base);
    if (
      ((domain.kind === 'H' && ((chart === 'uhp' && lastCanvasW >= 1200 && lastCanvasH >= 1000) || (chart === 'disc' && ((dyeOnlyNow && Math.min(lastCanvasW, lastCanvasH) >= 1000) || (lastCanvasW >= 2500 && lastCanvasH >= 1900)))))
        || (domain.kind === 'E' && domain.frieze && chart === 'ring' && lastCanvasW >= 1200 && lastCanvasH >= 1000))
      && !isPhone && !isTouch && gpuClass === 'desktop_high' && tier === 0
    ) return Math.max(1024, base);
    if (
      domain.kind === 'H' && chart === 'disc' && !isPhone && isTouch && tier <= 1
      && Math.min(lastCanvasW, lastCanvasH) >= 950 && Math.max(domHx, domHy) >= 0.55
    ) return Math.max(1024, base);
    if (domain.kind === 'H' && chart === 'klein' && isPhone && fullGrids(tier)) return Math.max(512, base);
    if (
      domain.kind === 'E' && !domain.frieze && !domain.rosette && chart === 'plane'
      && !isPhone && (gpuClass === 'desktop_high' || gpuClass === 'tablet_high')
      && tier <= 1 && isWideEuclidPlane(domain)
    ) return Math.max(1024, base);
    if (isPowerVrD() && !dyeOnlyNow) {
      return Math.min(base, domain.kind === 'E' ? (domain.rosette ? 512 : 256) : 384);
    }
    return base;
  };

  function setSimWrap(wrapS, wrapT = wrapS) {
    if (!gl || !ready || (currentWrapS === wrapS && currentWrapT === wrapT)) return;
    currentWrapS = wrapS;
    currentWrapT = wrapT;
    const list = [velFbo.read, velFbo.write, dyeFbo.read, dyeFbo.write, dyeTmpFbo, pressureFbo.read, pressureFbo.write, divFbo, curlFbo];
    sparks.wrapTextures(list);
    for (let i = 0; i < list.length; i++) {
      gl.bindTexture(gl.TEXTURE_2D, list[i].tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrapS);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrapT);
    }
    gl.bindTexture(gl.TEXTURE_2D, null);
  }

  function clearFboList(list) {
    gl.disable(gl.SCISSOR_TEST);
    gl.disable(gl.BLEND);
    gl.clearColor(0, 0, 0, 0);
    for (let i = 0; i < list.length; i++) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, list[i].fbo);
      gl.viewport(0, 0, list[i].w, list[i].h);
      curVpW = list[i].w;
      curVpH = list[i].h;
      gl.clear(gl.COLOR_BUFFER_BIT);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  function clearAllFbos() {
    if (!gl || !ready || !resources2DReady) return;
    clearFboList([velFbo.read, velFbo.write, dyeFbo.read, dyeFbo.write, dyeTmpFbo, pressureFbo.read, pressureFbo.write, divFbo, curlFbo]);
  }

  function resetTransientGlState({ clearResources = false } = {}) {
    if (clearResources) {
      bakeFoldP = remapP = splatVelP = splatDyeP = batchSplatVelP = batchSplatDyeP = syncVelP = syncDyeP = null;
      curlP = vorticityP = divP = clearP = pressureP = gradSubP = advectVelP = advectDyeP = macCormackDyeP = seepDyeP = null;
      displayHP = displayHFastP = bakeDisplayUvP = displayCachedHP = displayEP = flowFluidHP = flowPlaneFastP = null;
      velFbo = dyeFbo = dyeTmpFbo = pressureFbo = divFbo = curlFbo = foldSimFbo = foldDyeFbo = null;
      inkHP = inkEP = inkGL = null;
      inkFailed = false;
      if (holdGL) holdGL.lost();
      veil.lost();
      holdProgs.flat = holdProgs.table = holdProgs.plane = null;
      curShutScale = leastShutScale = 1.0;
      activeMovingTouch = false;
      gpuHotCoolFrames = 0;
      ctx.lastCuspCadence = 'auto';
      ctx.lastFlowTaps = null;
    }
    sphereGL = cuspGL = zoomGL = hypZoomGL = sphereZoomGL = null;
    if (bloomPass) { try { bloomPass.dispose(); } catch { /* ignore */ } bloomPass = null; }
    clearLastViews();
    clearPendingPrograms();
    ctx.lastSceneTex = null;
    shutSharpFbo = shutTmpFbo = null;
    shutTmpSrgb = false;
    shutFboPool.clear();
    uvCachePool.clear();
    simGridPool.clear();
    dyeGridPool.clear();
    uvCache.fbo = null;
    uvCache.valid = false;
    uvCache.streak = 0;
    uvCache.bakedDomainSeq = -1;
    ctx.lastWrittenFbo = null;
    ctx.lastWrittenIsFloat = false;
    gpuHot = false;
  }
  function clearPendingPrograms() {
    if (lazyPending.length) {
      cleanupStagedPrograms(lazyPending.map((it) => it.st));
      lazyPending.length = 0;
    }
    if (corePending.length) {
      cleanupStagedPrograms(corePending.map((it) => it.st));
      corePending.length = 0;
    }
    if (lazyFlowPlanePending) {
      cleanupStagedPrograms([lazyFlowPlanePending]);
      lazyFlowPlanePending = null;
    }
    lazyBegun.clear();
  }

  function initResources() {
    gl = glCanvas.getContext('webgl2', {
      alpha: true,
      antialias: false,
      depth: false,
      stencil: false,
      premultipliedAlpha: true,
      powerPreference: 'high-performance',
    });
    if (!gl) return false;
    const maxTextureSize = typeof gl.getParameter === 'function' && gl.MAX_TEXTURE_SIZE !== undefined
      ? (Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)) || 0)
      : 0;
    glMaxTextureSize = maxTextureSize;
    const rendererNow = readGlRenderer(gl) || '';
    if (rendererNow) glRenderer = rendererNow;
    if (!(opts && opts.gpuClass)) {
      gpuClass = classifyGpu(rendererNow, { isPhone, isTouch, maxTextureSize }).gpuClass;
    }

    gl.getExtension('EXT_color_buffer_float');
    gl.getExtension('EXT_color_buffer_half_float');
    gl.getExtension('OES_texture_float_linear');
    parallelExt = typeof gl.getExtension === 'function' ? gl.getExtension('KHR_parallel_shader_compile') : null;
    hasParallelCompile = !!(parallelExt && typeof parallelExt.COMPLETION_STATUS_KHR === 'number');
    glGpuClass = classifyGpu(rendererNow, { isPhone, isTouch, maxTextureSize }).gpuClass;
    gpuMonitor.reinit(gl);

    const rgba16f = probeFormat(gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, gl.LINEAR);
    const rg16f = rgba16f && probeFormat(gl.RG16F, gl.RG, gl.HALF_FLOAT, gl.LINEAR);
    const r16f = rgba16f && probeFormat(gl.R16F, gl.RED, gl.HALF_FLOAT, gl.LINEAR);
    const rgba32fNearest = probeFormat(gl.RGBA32F, gl.RGBA, gl.FLOAT, gl.NEAREST);
    const rg32fNearest = gl.RG32F ? probeFormat(gl.RG32F, gl.RG, gl.FLOAT, gl.NEAREST) : false;
    const rgba16fNearest = rgba16f || probeFormat(gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, gl.NEAREST);
    srgbFboCap = probeFormat(gl.SRGB8_ALPHA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.LINEAR);
    clearPendingPrograms();

    const fmt = (internal, format, type, filter) => ({ internal, format, type, filter });
    const dyeFmt = rgba16f
      ? fmt(gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, gl.LINEAR)
      : fmt(gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.LINEAR);
    const velFmt = rg16f ? fmt(gl.RG16F, gl.RG, gl.HALF_FLOAT, gl.LINEAR) : dyeFmt;
    const scalarFmt = r16f ? fmt(gl.R16F, gl.RED, gl.HALF_FLOAT, gl.LINEAR) : velFmt;
    const lutFmt = rgba32fNearest
      ? fmt(gl.RGBA32F, gl.RGBA, gl.FLOAT, gl.NEAREST)
      : rgba16fNearest
        ? fmt(gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, gl.NEAREST)
        : fmt(gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.NEAREST);
    displayUvFmt = rg32fNearest
      ? fmt(gl.RG32F, gl.RG, gl.FLOAT, gl.NEAREST)
      : (rgba32fNearest ? fmt(gl.RGBA32F, gl.RGBA, gl.FLOAT, gl.NEAREST) : null);
    displayUvCuspFmt = rgba32fNearest ? fmt(gl.RGBA32F, gl.RGBA, gl.FLOAT, gl.NEAREST) : null;
    simIsFloat = rgba16f;

    simFormatName = rgba16f ? (rg16f && r16f ? 'R16F/RG16F/RGBA16F' : 'RGBA16F') : 'RGBA8';
    rgba32fNearestCap = rgba32fNearest;
    velFmtNow = velFmt; scalarFmtNow = scalarFmt; dyeFmtNow = dyeFmt; lutFmtNow = lutFmt;
    resources2DReady = false;
    sparks.resetOnInit();
    clearPendingPrograms();
    resetTransientGlState({ clearResources: true });

    emptyVao = gl.createVertexArray();
    wallUbo = gl.createBuffer();
    gl.bindBuffer(gl.UNIFORM_BUFFER, wallUbo);
    gl.bufferData(gl.UNIFORM_BUFFER, wallBuf.byteLength, gl.DYNAMIC_DRAW);
    gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, wallUbo);
    splatUbo = gl.createBuffer();
    gl.bindBuffer(gl.UNIFORM_BUFFER, splatUbo);
    gl.bufferData(gl.UNIFORM_BUFFER, splatUboBuf.byteLength, gl.DYNAMIC_DRAW);
    gl.bindBufferBase(gl.UNIFORM_BUFFER, 1, splatUbo);
    gl.bindBuffer(gl.UNIFORM_BUFFER, null);
    resetPrevRenderInfo();

    currentWrapS = gl.CLAMP_TO_EDGE;
    currentWrapT = gl.CLAMP_TO_EDGE;
    curVpW = 0;
    curVpH = 0;
    ready = true;
    if (perfHooks && typeof perfHooks.registerGl === 'function') perfHooks.registerGl('fluid', gl);
    if (onGlChange) onGlChange(gl);
    return true;
  }

  // Lazily compile active 2D (H/E) shaders in ONE parallel batch and allocate 2D FBOs only when entering H or E.
  // Opening a spherical orbifold in Fluid/Jets skips all 29 H/E shaders & 13 2D FBOs completely!
  function ensure2DResources(kindHint = currentDomain ? currentDomain.kind : 'H') {
    if (resources2DReady) return true;
    if (!gl || !ready || lost) return false;
    const velFmt = velFmtNow, scalarFmt = scalarFmtNow, dyeFmt = dyeFmtNow, lutFmt = lutFmtNow;
    const coreTable = [
      ['bakeFoldP', (p) => { bakeFoldP = p; }, [QUAD_VS, BAKE_FOLD_LUT_FS, { wall: true }], 0],
      ['remapP', (p) => { remapP = p; }, [QUAD_VS, REMAP_FS, { wall: true }], 1],
      ['batchSplatVelP', (p) => { batchSplatVelP = p; }, [QUAD_VS, BATCH_SPLAT_VEL_FS, { splat: true }], 0],
      ...(inkTilesOn()
        ? [
          ['inkHP', (p) => { inkHP = bindInkBlock(gl, p); }, INK_SPECS.inkHP, 2],
          ['inkEP', (p) => { inkEP = bindInkBlock(gl, p); }, INK_SPECS.inkEP, 3],
        ]
        : [['batchSplatDyeP', (p) => { batchSplatDyeP = p; }, [QUAD_VS, BATCH_SPLAT_DYE_FS, { splat: true }], 0]]),
      ['syncVelP', (p) => { syncVelP = p; }, [QUAD_VS, SYNC_VEL_FS], 0],
      ['curlP', (p) => { curlP = p; }, [QUAD_VS, CURL_FS], 0],
      ['vorticityP', (p) => { vorticityP = p; }, [QUAD_VS, VORTICITY_FS], 0],
      ['divP', (p) => { divP = p; }, [QUAD_VS, DIVERGENCE_FS], 0],
      ['pressureP', (p) => { pressureP = p; }, [QUAD_VS, PRESSURE_FS], 0],
      ['gradSubP', (p) => { gradSubP = p; }, [QUAD_VS, GRAD_SUB_FS], 0],
      ['advectVelP', (p) => { advectVelP = p; }, [QUAD_VS, ADVECT_VEL_FS], 0],
      ['advectDyeP', (p) => { advectDyeP = p; }, [QUAD_VS, ADVECT_DYE_FS], 0],
      ['macCormackDyeP', (p) => { macCormackDyeP = p; }, [QUAD_VS, MACCORMACK_DYE_FS], 0],
      ['displayHFastP', (p) => { displayHFastP = p; }, [DISPLAY_VS, DISPLAY_H_FAST_FS, { wall: true }], 2],
      ['flowFluidHP', (p) => { flowFluidHP = p; }, [DISPLAY_VS, FLOW_FLUID_H_FS], 2],
      ['bakeDisplayUvP', (p) => { bakeDisplayUvP = p; }, [DISPLAY_VS, BAKE_DISPLAY_UV_FS, { wall: true }], 2],
      ['displayCachedHP', (p) => { displayCachedHP = p; }, [DISPLAY_VS, DISPLAY_CACHED_H_FS], 2],
      ['displayEP', (p) => { displayEP = p; }, [DISPLAY_VS, DISPLAY_E_FS], 3],
    ];
    if (hasParallelCompile) {
      // (the first picture waits for its own programs alone: the other geometry's, and the one that carries the ink
      // over when a shape is changed, are begun when it has been drawn)
      const isE = kindHint === 'E', later = (grp) => grp === 1 || (isE ? grp === 2 : grp === 3);
      const now = coreTable.filter((e) => !later(e[3])), staged = now.map((e) => stageProgramSpec(e[2]));
      try {
        for (let i = 0; i < staged.length; i++) {
          if (!INK_SPECS[now[i][0]]) now[i][1](finalizeStagedProgram(staged[i]));
          else if (!takeStagedItem(staged[i], now[i][1])) inkFailed = true;
        }
      } catch (err) {
        cleanupStagedPrograms(staged);
        throw err;
      }
      for (const [key, assign, spec, grp] of coreTable) {
        if (later(grp)) corePending.push({ key, spec, assign, st: null, kind: grp === 2 ? 'H' : grp === 3 ? 'E' : '' });
      }
      if (isE) stageFlowPlaneFastP();
      const skipLowExtras = (gpuClass === 'mobile_low' || glGpuClass === 'mobile_low') && flag('perf.governor') === true;
      if (flag('fluid.bloom') && !skipLowExtras) ensureBloomPass();
    } else {
      const core = coreTable.filter((e) => !INK_SPECS[e[0]]), compiled = compileProgramBatch(core.map((e) => e[2]));
      for (let i = 0; i < compiled.length; i++) core[i][1](compiled[i]);
      if (inkTilesOn()) ensureInkP(kindHint);
    }

    const skipSparks = (gpuClass === 'mobile_low' || glGpuClass === 'mobile_low') && flag('perf.governor') === true;
    if (!skipSparks) {
      sparks.initPrograms(rgba32fNearestCap, compileProgramBatch);
    }

    velFbo = createDoubleFbo(SIM_RES, SIM_RES, velFmt.internal, velFmt.format, velFmt.type, velFmt.filter);
    dyeFbo = createDoubleFbo(DYE_RES, DYE_RES, dyeFmt.internal, dyeFmt.format, dyeFmt.type, dyeFmt.filter);
    dyeTmpFbo = createFbo(DYE_RES, DYE_RES, dyeFmt.internal, dyeFmt.format, dyeFmt.type, dyeFmt.filter);
    pressureFbo = createDoubleFbo(SIM_RES, SIM_RES, scalarFmt.internal, scalarFmt.format, scalarFmt.type, scalarFmt.filter);
    divFbo = createFbo(SIM_RES, SIM_RES, scalarFmt.internal, scalarFmt.format, scalarFmt.type, gl.NEAREST);
    curlFbo = createFbo(SIM_RES, SIM_RES, scalarFmt.internal, scalarFmt.format, scalarFmt.type, scalarFmt.filter);
    foldSimFbo = createFbo(SIM_RES, SIM_RES, lutFmt.internal, lutFmt.format, lutFmt.type, gl.NEAREST);
    foldDyeFbo = createFbo(DYE_RES, DYE_RES, lutFmt.internal, lutFmt.format, lutFmt.type, gl.NEAREST);
    if (!skipSparks) {
      sparks.initFbos(DYE_RES, dyeFmt);
    }
    warmInitial2DPso(ctx, kindHint);
    resources2DReady = true;
    return true;
  }

  const syncPx = new Uint8Array(4);
  const syncPxF = new Float32Array(4);
  function finishFluidGl() {
    if (!gl || !ready || lost) return;
    try {
      if (!gl.isContextLost || !gl.isContextLost()) {
        if (typeof gl.finish === 'function') gl.finish();
        if (typeof gl.readPixels === 'function') {
          const prevFb = typeof gl.getParameter === 'function' ? gl.getParameter(gl.FRAMEBUFFER_BINDING) : null;
          const targetFb = ctx.lastWrittenFbo;
          if (prevFb !== targetFb) gl.bindFramebuffer(gl.FRAMEBUFFER, targetFb);
          if (targetFb && ctx.lastWrittenIsFloat) {
            gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.FLOAT, syncPxF);
          } else {
            gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, syncPx);
          }
          if (prevFb !== targetFb) gl.bindFramebuffer(gl.FRAMEBUFFER, prevFb);
        }
      }
    } catch { /* context lost */ }
  }

  function bindPerf(p) {
    perfHooks = p || null;
    if (perfHooks) {
      spanSplat = typeof perfHooks.registerStage === 'function' ? perfHooks.registerStage('fluid.splat') : -1;
      spanPressure = typeof perfHooks.registerStage === 'function' ? perfHooks.registerStage('fluid.pressure') : -1;
      spanAdvect = typeof perfHooks.registerStage === 'function' ? perfHooks.registerStage('fluid.advect') : -1;
      spanRender = typeof perfHooks.registerStage === 'function' ? perfHooks.registerStage('fluid.render') : -1;
      if (ready && !lost && gl && typeof perfHooks.registerGl === 'function') {
        perfHooks.registerGl('fluid', gl);
      }
    } else {
      spanSplat = spanPressure = spanAdvect = spanRender = -1;
    }
    for (const s of [sphereGL, cuspGL, zoomGL, hypZoomGL, sphereZoomGL, bloomPass]) {
      if (s && typeof s.setPerf === 'function') s.setPerf(perfHooks);
    }
  }
  if (perfHooks) bindPerf(perfHooks);

  function initChildSolver(factory, childDyeRes, staggered, extraOpts = null) {
    try {
      const z = factory(gl, {
        isPhone, dyeRes: childDyeRes, velFmt: velFmtNow, dyeFmt: dyeFmtNow, scalarFmt: scalarFmtNow,
        emptyVao, staggered, perf: perfHooks,
        ...(extraOpts || null),
      });
      if (z && typeof z.setTuning === 'function') z.setTuning({ velFade, dyeFade, curl: curlStrength, viscosity, multiscale });
      curVpW = 0; curVpH = 0;
      return z;
    } catch {
      return null;
    }
  }

  function ensureChildZoom(existing, assign, factory, desktopRes, staggered, extraOpts = null) {
    if (existing || !gl || !ready || lost) return existing;
    const childDyeRes = (glGpuClass === 'desktop_high' && !isPhone && !isTouch) ? desktopRes : undefined;
    const z = initChildSolver(factory, childDyeRes, staggered, extraOpts);
    assign(z);
    return z;
  }

  function ensureHypZoomGL({ staggered = false } = {}) {
    const wantDeskHypRes = (glMaxTextureSize >= 256 && glMaxTextureSize < 2560) ? glMaxTextureSize : 2560;
    const tabletHigh = !isPhone && (glGpuClass === 'tablet_high' || isTouch);
    return ensureChildZoom(
      hypZoomGL,
      (z) => { hypZoomGL = z; },
      createFluidHypZoomGL,
      wantDeskHypRes,
      staggered,
      tabletHigh ? { tabletHigh: true, gpuClass: glGpuClass, simRes: 144 } : { gpuClass: glGpuClass },
    );
  }

  function ensureSphereZoomGL({ staggered = false } = {}) {
    if (sphereZoomGL || !gl || !ready || lost) return sphereZoomGL;
    const tabletHigh = !isPhone && (glGpuClass === 'tablet_high' || isTouch);
    const childDyeRes = (glGpuClass === 'desktop_high' && !isPhone && !isTouch)
      ? 1280
      : (tabletHigh ? 768 : undefined);
    const z = initChildSolver(createFluidSphereZoomGL, childDyeRes, staggered, tabletHigh ? { simRes: 128 } : null);
    sphereZoomGL = z;
    return z;
  }

  function ensureBloomPass() {
    if (bloomPass || !gl || !ready || lost) return bloomPass;
    try {
      bloomPass = createFluidBloomPass(gl, emptyVao, { isPhone, isTouch, perf: perfHooks });
    } catch {
      bloomPass = null;
    }
    return bloomPass;
  }

  // (The window of finer ink is a square as wide as the picture. Since the picture has the whole of a wide window, his
  // notes of Fri 11 Dec 2026, 16:38 and 18:24, that is 1705 CSS px on the laptop, where it was 798: with the 1280 texels
  // of before, the ink zoomed in four times was half as fine, and on a frieze twice as coarse.)
  function ensureZoomGL({ staggered = false } = {}) {
    return ensureChildZoom(zoomGL, (z) => { zoomGL = z; }, createFluidZoomGL, 2048, staggered);
  }

  function ensureSphereGL() {
    if (!sphereGL && gl && ready && !lost) {
      sphereGL = createSphereFluidGL(gl, { isPhone, isTouch, gpuClass: glGpuClass, emptyVao, perf: perfHooks });
    }
    return sphereGL;
  }

  function ensureCuspGL() {
    if (cuspGL || !gl || !ready || lost) return cuspGL;
    try {
      cuspGL = createFluidCuspGL(gl, {
        isPhone,
        gpuClass: glGpuClass,
        velFmt: velFmtNow,
        dyeFmt: dyeFmtNow,
        scalarFmt: scalarFmtNow,
        lutFmt: lutFmtNow,
        emptyVao,
        maxFoldSteps: MAX_FOLD_STEPS,
        perf: perfHooks,
      });
      cuspGL.setTuning({ velFade, dyeFade, curl: curlStrength, viscosity, seep: seepRate, seepCap, seepReach });
      curVpW = 0;
      curVpH = 0;
    } catch {
      cuspGL = null;
    }
    return cuspGL;
  }

  function ensureGL() {
    if (ready && !lost) return true;
    if (initTried && !lost) return false;
    initTried = true;
    try {
      return initResources();
    } catch {
      ready = false;
      return false;
    }
  }

  glCanvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    lost = true;
    ready = false;
    resources2DReady = false;
    active = false;
    remapP = splatVelP = splatDyeP = syncDyeP = clearP = seepDyeP = displayHP = flowFluidHP = null;
    resetTransientGlState();
    cuspState.visValid = false;
    cuspState.warmupFrames = 0;
    gpuHotCoolFrames = 0;
    gpuMonitor.onContextLost();
    resetPrevRenderInfo();
    sparks.onContextLost();
    glCanvas.style.visibility = 'hidden';
    if (perfHooks && typeof perfHooks.unregisterGl === 'function') perfHooks.unregisterGl('fluid');
    if (onGlChange) onGlChange(null);
  });
  glCanvas.addEventListener('webglcontextrestored', () => {
    lost = false;
    initTried = false;
    if (activeWant && ensureGL()) {
      active = true;
      glCanvas.style.visibility = '';
      if (currentDomain) {
        const d = currentDomain;
        currentDomain = null;
        api.setDomain(d, { preserve: false });
      }
      if (lastRenderArgs) api.render(lastRenderArgs);
    }
  });

  function updateMovingTouchState(optsObj = null) {
    if (optsObj && (optsObj.playing || optsObj.painting)) {
      activeMovingTouch = false;
    } else if (optsObj && 'movingTouch' in optsObj) {
      activeMovingTouch = !!(isTouch && optsObj.movingTouch);
    }
    return activeMovingTouch;
  }

  function updateGpuHot() {
    if ((glGpuClass !== 'desktop_high' && glGpuClass !== 'tablet_high') || isPhone) {
      gpuHot = false;
      gpuHotCoolFrames = 0;
      return gpuHot;
    }
    const gm = gpuMonitor.snapshot(false);
    const ms = gm ? (gm.gpuMs || 0) : 0;
    const qMs = gm ? (gm.gpuQueueMs || 0) : 0;
    if (ms > 13.0 || qMs > 14.5) {
      gpuHot = true;
      gpuHotCoolFrames = 0;
    } else if (gpuHot && ms > 0 && ms < 10.5 && qMs < 10.0) {
      gpuHotCoolFrames++;
      if (gpuHotCoolFrames >= 30) {
        gpuHot = false;
        gpuHotCoolFrames = 0;
      }
    }
    return gpuHot;
  }

  function readCuspCadence(optsObj = null) {
    return readCuspCadenceRaw(optsObj, readKnob, isTouch, isPhone, activeMovingTouch, cuspGL ? cuspGL.count() : 0, gpuHot);
  }

  function setPassState() { setPassStateGl(gl, emptyVao); }

  function blit(targetFbo, w, h) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, targetFbo);
    if (curVpW !== w || curVpH !== h) {
      gl.viewport(0, 0, w, h);
      curVpW = w;
      curVpH = h;
    }
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    ctx.lastWrittenFbo = targetFbo;
    ctx.lastWrittenIsFloat = targetFbo !== null && simIsFloat;
    if (perfHooks && typeof perfHooks.addCount === 'function') perfHooks.addCount('fboPasses', 1);
  }

  function modeOfDomain(domain) {
    return domain && domain.kind === 'E' ? 1 : 0;
  }

  function syncDomainCache(domain) {
    ({ cx: domCx, cy: domCy, hx: domHx, hy: domHy } = domainBox(domain));
  }

  function setDomainModeUniforms(u, skipSymUpload = false) {
    const mode = modeOfDomain(currentDomain);
    const isE = mode === 1;
    if (u.uMode != null) gl.uniform1i(u.uMode, mode);
    if (u.uDomCenter != null) gl.uniform2f(u.uDomCenter, domCx, domCy);
    if (u.uDomHalf != null) gl.uniform2f(u.uDomHalf, domHx, domHy);
    if (u.uHasFunnel != null) {
      const flares = mode === 0 && currentDomain && currentDomain.hasFunnel, veiled = flares && veil.on();
      gl.uniform1i(u.uHasFunnel, veiled ? 2 : flares ? 1 : 0);
      // (units 0 to 3 are the pass's own)
      if (u.uVeil != null) gl.uniform1i(u.uVeil, veiled ? veil.attach(gl, 4) : 0);
    }
    if (u.uMsCascade != null) gl.uniform1f(u.uMsCascade, multiscale ? 1.0 : 0.0);
    if (u.uColorSym != null) {
      const basis = mode === 0 && currentDomain && currentDomain.colorSym ? currentDomain.colorSym.basis : null;
      gl.uniform1i(u.uColorSym, basis ? 1 : 0);
      if (basis && u.uInk != null) gl.uniformMatrix3fv(u.uInk, false, basis.M);
      if (basis && u.uInkInv != null) gl.uniformMatrix3fv(u.uInkInv, false, basis.Minv);
    }
    if (u.uRosette != null) {
      const ro = isE && currentDomain.rosette ? currentDomain.rosette : null;
      gl.uniform3f(u.uRosette, ro ? 0.5 * ro.rim : 0, ro ? 0.5 * ro.fade : 0, ro ? ROSETTE_INK_OUT : 0);
    }
    if (isE) {
      if (u.uE1 != null) gl.uniform2f(u.uE1, currentDomain.e1[0], currentDomain.e1[1]);
      if (u.uE2 != null) gl.uniform2f(u.uE2, currentDomain.e2[0], currentDomain.e2[1]);
      if (u.uInv != null) gl.uniform4f(u.uInv, currentDomain.inv[0], currentDomain.inv[1], currentDomain.inv[2], currentDomain.inv[3]);
      if (u.uGinv != null) gl.uniform3f(u.uGinv, currentDomain.Ginv[0], currentDomain.Ginv[1], currentDomain.Ginv[2]);
      if (u.uFrieze != null) gl.uniform1i(u.uFrieze, currentDomain.frieze ? 1 : 0);
      if (u.uStripHalf != null) gl.uniform1f(u.uStripHalf, currentDomain.stripHalf || 0);
      const syms = Array.isArray(currentDomain.syms) && currentDomain.syms.length > 0 ? currentDomain.syms : DEFAULT_E_SYMS;
      const symCount = Math.min(12, syms.length);
      if (u.uSymCount != null) gl.uniform1i(u.uSymCount, symCount);
      if (!skipSymUpload && (u.uSymM != null || u.uSymT != null || u.uSymA != null)) {
        symMBuf.fill(0); symTBuf.fill(0); symABuf.fill(0);
        for (let k = 0; k < symCount; k++) {
          const s = syms[k], o4 = k * 4, o2 = k * 2;
          symMBuf[o4] = s.M[0]; symMBuf[o4 + 1] = s.M[1]; symMBuf[o4 + 2] = s.M[2]; symMBuf[o4 + 3] = s.M[3];
          symTBuf[o2] = s.t[0]; symTBuf[o2 + 1] = s.t[1];
          symABuf[o4] = s.A[0]; symABuf[o4 + 1] = s.A[1]; symABuf[o4 + 2] = s.A[2]; symABuf[o4 + 3] = s.A[3];
        }
        if (u.uSymM != null) gl.uniform4fv(u.uSymM, symMBuf);
        if (u.uSymT != null) gl.uniform2fv(u.uSymT, symTBuf);
        if (u.uSymA != null) gl.uniform4fv(u.uSymA, symABuf);
      }
    }
  }



  function wake(durationSec = 18) {
    energy = 1.0;
    awakeUntilSim = Math.max(awakeUntilSim, simTime + durationSec);
  }

  const readKnob = (name) => (knobsGetter ? knobsGetter(name) : knob(name));

  function updateDrs(stepOpts = null) {
    if (typeof performance === 'undefined') return;
    const now = performance.now();
    const kRate = stepOpts && Number.isFinite(stepOpts.stepRate)
      ? stepOpts.stepRate
      : readKnob('fluid.stepRate');
    const stepRate = Number.isFinite(kRate) && kRate > 1 ? kRate : 1;
    const governorOn = flag('perf.governor') === true;
    if (stepRate > 1 || governorOn) {
      slowStreak = 0;
      fastStreak = 0;
      if (governorOn) drsScale = 1.0;
      lastStepPerfNow = now;
      return;
    }
    if (lastStepPerfNow > 0) {
      const dtMs = now - lastStepPerfNow;
      if (dtMs > 3 && dtMs < 150) {
        emaFrameMs = 0.88 * emaFrameMs + 0.12 * dtMs;
        if (isMobile) {
          if (dtMs > 18.5) {
            slowStreak++;
            fastStreak = 0;
            if (slowStreak >= 8 && drsScale > 0.63) {
              drsScale = drsScale > 0.8 ? 0.75 : 0.62;
              slowStreak = 0;
            }
          } else {
            slowStreak = 0;
            if (emaFrameMs < 17.5 && drsScale < 1.0) {
              fastStreak++;
              if (fastStreak >= 30) {
                drsScale = drsScale < 0.7 ? 0.75 : 1.0;
                fastStreak = 0;
              }
            } else {
              fastStreak = 0;
            }
          }
        }
      }
    }
    lastStepPerfNow = now;
  }

  // Persistent zero-allocation render context & scratch bags passed to fluid-gl-render.js helpers.
  const renderFrame = {
    args: null, W: 0, H: 0, wPx: 0, hPx: 0, cx: 0, cy: 0, Rpx: 0, curDpr: 1, scaleE: 1,
    chart: 'disc', uhpAngle: 0, zoom: 1, G: null, Ge: null, euclidChartId: 0, subtypeE: null,
    picToDom: null, dark: false, before: null, useBilinear: 0, tierR: 0, activeDrs: 1,
    zooming: false, resized2D: false, kindNow: 'H', useFastShutter: true, tapCap: 8,
    shut: false, nTaps: 0, shutOpen: 0, shutStep: 0, turnVal: 0, mAlphaR: 0, fastTouchShut: false, shutFilter: 0,
    bloomLevels: 3, cuspCadenceR: 'auto', baseShutScale: 1.0,
  };
  const renderOut = {
    fidelityPpt: 1.0,
    fidelityCenterPpt: 1.0,
    fidelityWorstPpt: 1.0,
    fidelityChildActive: false,
    fidelityChildSpan: 0,
    bloomActive: false,
    bloomPassRef: null,
  };
  Object.defineProperties(ctx, Object.getOwnPropertyDescriptors({
    get gl() { return gl; }, get emptyVao() { return emptyVao; },
    get wallUbo() { return wallUbo; }, get splatUbo() { return splatUbo; },
    get ready() { return ready; }, get lost() { return lost; }, get active() { return active; },
    get perfHooks() { return perfHooks; },
    get spanSplat() { return spanSplat; }, get spanPressure() { return spanPressure; },
    get spanAdvect() { return spanAdvect; }, get spanRender() { return spanRender; },
    get hasParallelCompile() { return hasParallelCompile; }, get glGpuClass() { return glGpuClass; },
    get currentDomain() { return currentDomain; }, get domainSeq() { return domainSeq; },
    get renderCount() { return renderCount; }, get rendersSinceDomain() { return rendersSinceDomain; },
    get activeMovingTouch() { return activeMovingTouch; }, get gpuHot() { return gpuHot; },
    get curShutScale() { return curShutScale; }, set curShutScale(v) { curShutScale = v; }, get lastRenderChart() { return lastRenderChart; },
    get lastCanvasW() { return lastCanvasW; }, get lastCanvasH() { return lastCanvasH; },
    get lastShut() { return lastShut; },
    get simTime() { return simTime; }, set simTime(v) { simTime = v; },
    get SIM_RES() { return SIM_RES; }, get DYE_RES() { return DYE_RES; },
    get velFade() { return velFade; }, get dyeFade() { return dyeFade; },
    get curlStrength() { return curlStrength; }, get viscosity() { return viscosity; },
    get seepRate() { return seepRate; }, get seepCap() { return seepCap; },
    get seepReach() { return seepReach; }, get multiscale() { return multiscale; },
    get paintShine() { return paintShinePts; },
    get domCx() { return domCx; }, get domCy() { return domCy; },
    get domHx() { return domHx; }, get domHy() { return domHy; },
    get simIsFloat() { return simIsFloat; },
    get velFbo() { return velFbo; }, get dyeFbo() { return dyeFbo; }, get dyeTmpFbo() { return dyeTmpFbo; },
    get velFmt() { return velFmtNow; }, get lutFmt() { return lutFmtNow; }, holdStep,
    get holdClock() { return holdClock; }, get holdRate() { return holdRate === null ? undefined : holdRate; },
    get pressureFbo() { return pressureFbo; }, get divFbo() { return divFbo; }, get curlFbo() { return curlFbo; },
    get foldSimFbo() { return foldSimFbo; }, get foldDyeFbo() { return foldDyeFbo; },
    get shutSharpFbo() { return shutSharpFbo; }, get shutTmpFbo() { return shutTmpFbo; }, get shutTmpSrgb() { return shutTmpSrgb; },
    get displayUvFmt() { return displayUvFmt; }, get displayUvCuspFmt() { return displayUvCuspFmt; },
    get sphereGL() { return sphereGL; }, get cuspGL() { return cuspGL; }, veil,
    get zoomGL() { return zoomGL; }, get hypZoomGL() { return hypZoomGL; }, get sphereZoomGL() { return sphereZoomGL; },
    get remapP() { return remapP; }, get bakeFoldP() { return bakeFoldP; },
    get batchSplatVelP() { return batchSplatVelP; }, get batchSplatDyeP() { return ensureBatchSplatDyeP(); },
    get ink() { return ensureInkGL(); }, ensureInkP,
    get syncVelP() { return syncVelP; }, get curlP() { return curlP; }, get vorticityP() { return vorticityP; },
    get divP() { return divP; }, get pressureP() { return pressureP; }, get gradSubP() { return gradSubP; },
    get advectVelP() { return advectVelP; }, get advectDyeP() { return advectDyeP; }, get macCormackDyeP() { return macCormackDyeP; },
    get displayHFastP() { return displayHFastP || finalizeCoreKey('displayHFastP'); },
    get bakeDisplayUvP() { return bakeDisplayUvP || finalizeCoreKey('bakeDisplayUvP'); },
    get displayCachedHP() { return displayCachedHP || finalizeCoreKey('displayCachedHP'); },
    get displayEP() { return displayEP || finalizeCoreKey('displayEP'); },
    get flowFluidHP() { return flowFluidHP || finalizeCoreKey('flowFluidHP'); },
    get flowPlaneFastP() { return flowPlaneFastP; },
    get peekRemapP() { return remapP; },
    get peekDisplayHFastP() { return displayHFastP; },
    get peekFlowFluidHP() { return flowFluidHP; },
    get peekDisplayEP() { return displayEP; },
    get peekBloomSceneFbo() { return bloomPass && typeof bloomPass.sceneFbo === 'function' ? bloomPass.sceneFbo() : null; },
    setVp(w, h) { curVpW = w; curVpH = h; },
    syncViewport(w, h) { if (curVpW !== w || curVpH !== h) { gl.viewport(0, 0, w, h); curVpW = w; curVpH = h; } },
    setLastWritten(fbo, isFloat) { ctx.lastWrittenFbo = fbo; ctx.lastWrittenIsFloat = isFloat; },
    setPassState, blit, finishFluidGl, readKnob, readCuspCadence, updateMovingTouchState,
    updateGpuHot, updateDrs, wake,
    decayEnergy(dt) { energy *= Math.pow(0.995, dt * 60.0); if (energy < 0.01) energy = 0; },
    modeOfDomain, domainBox, shownDye, setDomainModeUniforms, createFbo, acquireUvCacheFbo,
    ensure2DResources, ensureSphereGL, ensureSphereZoomGL, ensureZoomGL, ensureHypZoomGL, ensureBloomPass,
    ensureRemapP, ensureSplatVelP, ensureSplatDyeP, ensureSyncDyeP, ensureClearP, ensureSeepDyeP,
    ensureDisplayHP, ensureFlowFluidHP, ensureFlowPlaneFastP, ensureShutFbos, warmCorePendingStep, stageOnePending, warmLazyProgramsStep,
  }));

  function resetSplatQueues() {
    splatQueue.length = 0;
    pendingParentSphereSplats.length = 0;
    ctx.skippedSphereChildDt = 0;
  }
  function invalidateZoomsExcept(keep = null) {
    if (keep !== zoomGL && zoomGL) zoomGL.invalidate();
    if (keep !== hypZoomGL && hypZoomGL) hypZoomGL.invalidate();
    if (keep !== sphereZoomGL && sphereZoomGL) sphereZoomGL.invalidate();
  }
  function clearLastViews() {
    ctx.lastViewH = null;
    ctx.lastViewS = null;
    ctx.lastViewE = null;
  }

  const api = {
    canvas: glCanvas,
    get gl() { return ready && !lost ? gl : null; },
    isReady: () => ready && !lost,
    isActive: () => active && ready && !lost,
    setPerf: bindPerf,
    setKnobGetter(fn) { knobsGetter = typeof fn === 'function' ? fn : null; },
    setPaintShine(pts) { paintShinePts = Array.isArray(pts) ? pts : []; },
    finishGl: finishFluidGl,

    setVisible(on) {
      activeWant = !!on;
      if (!activeWant) {
        active = false;
        lastStepPerfNow = 0;
        glCanvas.style.visibility = 'hidden';
        return;
      }
      if (!ensureGL()) return;
      active = true;
      slowStreak = 0;
      fastStreak = 0;
      lastStepPerfNow = 0;
      glCanvas.style.visibility = '';
      if (pendingDomain) {
        const { domain, opts } = pendingDomain;
        pendingDomain = null;
        api.setDomain(domain, opts);
      }
    },

    // (burst: false opens on a clean ground, with no starter ink: the Jets print brings its own)
    setDomain(domain, { preserve = false, remapM = null, burst = true, chart: domainChart } = {}) {
      if (!domain) return;
      if (domainChart) lastRenderChart = domainChart;
      if (!ready || lost) {
        pendingDomain = { domain, opts: { preserve, remapM, burst, chart: domainChart } };
        currentDomain = domain;
        syncDomainCache(domain);
        return;
      }
      const oldDomain = currentDomain;
      const canPreserveH = !!(preserve && oldDomain && oldDomain.kind === 'H' && domain.kind === 'H');
      const canPreserveE = !!(preserve && oldDomain && oldDomain.kind === 'E' && domain.kind === 'E');
      const canPreserveS = !!(preserve && oldDomain && oldDomain.kind === 'S' && domain.kind === 'S' && oldDomain.key === domain.key);
      if (domain.kind !== 'S') {
        seedCanvasDimsFromOverlay();
        const nextBox = domainBox(domain);
        const prevCx = domCx, prevCy = domCy, prevHx = domHx, prevHy = domHy;
        domCx = nextBox.cx; domCy = nextBox.cy; domHx = nextBox.hx; domHy = nextBox.hy;
        const wantSimRes = wantAdaptiveSimRes(domain, lastRenderChart);
        const wantDyeRes = wantAdaptiveDyeRes(domain, lastRenderChart, lastRenderZoom);
        if (!resources2DReady) {
          SIM_RES = wantSimRes;
          DYE_RES = wantDyeRes;
        }
        domCx = prevCx; domCy = prevCy; domHx = prevHx; domHy = prevHy;
        if (!ensure2DResources(domain.kind)) return;
        if (corePending.length) stageCorePending(domain.kind);
        if (domain.kind === 'E' && hasParallelCompile) stageFlowPlaneFastP();
        setSimGrid(wantSimRes, canPreserveH || canPreserveE);
        setDyeGrid(wantDyeRes, canPreserveH || canPreserveE);
      }
      // (a slider keeps the specks where they are on the surface; the sparks it keeps on a flat one only)
      const keepsRow = canPreserveE && !!oldDomain.frieze === !!domain.frieze;
      if (!keepsRow) sparks.kill(canPreserveH);
      domainSeq++;
      rendersSinceDomain = 0;
      if (!canPreserveH && !canPreserveE && !canPreserveS) {
        resetPrevRenderInfo();
        gpuHot = false;
        gpuHotCoolFrames = 0;
      }
      uvCache.valid = false;
      uvCache.streak = 0;
      if (!canPreserveH) {
        cuspState.visValid = false;
        cuspState.warmupFrames = 0;
        cuspState.tick = 0;
      }
      setPassState();

      clearLastViews();
      const finalize2D = (pres) => {
        if (pres) {
          runSyncVel(ctx);
          runSyncDye(ctx);
        } else {
          resetSplatQueues();
          clearAllFbos();
          if (burst) api.burst();
        }
      };
      if (domain.kind !== 'H' && cuspGL) cuspGL.setDomain(null);
      veil.set(gl, domain);
      invalidateZoomsExcept(domain.kind === 'H' ? (canPreserveH ? hypZoomGL : null) : (domain.kind === 'S' ? (canPreserveS ? sphereZoomGL : null) : (canPreserveE ? zoomGL : null)));
      if (domain.kind === 'H') {
        if (canPreserveH) runRemap(ctx, oldDomain, domain, remapM);
        currentDomain = domain;
        syncDomainCache(domain);
        setSimWrap(gl.CLAMP_TO_EDGE, gl.CLAMP_TO_EDGE);
        uploadWalls(ctx, domain.walls);
        bakeFold(ctx, domain);
        finalize2D(canPreserveH);
        if (canPreserveH) sparks.remapH(oldDomain, domain, remapM, mat3Scratch);
        const hasCusps = Array.isArray(domain.cusps) && domain.cusps.length > 0;
        if (hasCusps) {
          const cg = ensureCuspGL();
          if (cg) { cg.setDomain(domain, { preserve: canPreserveH, remapM, box: domainBox(domain) }); curVpW = curVpH = 0; }
        } else if (cuspGL) {
          cuspGL.setDomain(null);
        }
      } else if (domain.kind === 'S') {
        currentDomain = domain;
        syncDomainCache(domain);
        const sg = ensureSphereGL();
        const lowTier = readKnob('fluid.stepRate') === 2 || readKnob('fluid.displayFilter') === 'bilinear';
        if (sg) sg.setDomain(domain, { preserve: canPreserveS, lowTier });
        curVpW = curVpH = 0;
        if (!canPreserveS) { resetSplatQueues(); if (burst) api.burst(); }
      } else {
        currentDomain = domain;
        syncDomainCache(domain);
        setSimWrap(gl.REPEAT, domain.frieze ? gl.CLAMP_TO_EDGE : gl.REPEAT);
        bakeFold(ctx, domain);
        // (another torus of the same surface, under "Time + Color": the fields are laid over it as they lie on the
        // surface, not stretched to fit it)
        const remapTc = canPreserveE ? tcLatticeRemap(oldDomain, domain) : null;
        if (remapTc) runRemapE(ctx, remapTc);
        else if (canPreserveE && !domain.frieze && !oldDomain.frieze) {
          const remapE = unimodularLatticeRemap(oldDomain, domain);
          if (remapE) runRemapE(ctx, remapE);
        }
        finalize2D(canPreserveE);
      }
    },

    /** Velocity/dye fade, curl, viscosity, and seep tuning (`setTuning()` restores defaults). */
    setTuning(t = null) {
      const num = (x, d, lo, hi) => (Number.isFinite(x) ? Math.max(lo, Math.min(hi, x)) : d);
      velFade = num(t && t.velFade, TUNING.velFade, 0.9, 1);
      dyeFade = num(t && t.dyeFade, TUNING.dyeFade, 0.9, 1);
      curlStrength = num(t && t.curl, TUNING.curl, 0, 60);
      viscosity = (t && Number.isFinite(t.viscosity)) ? num(t.viscosity, TUNING.viscosity, 0, 1) : (t == null ? TUNING.viscosity : viscosity);
      seepRate = num(t && t.seep, TUNING.seep, 0, 1);
      seepCap = num(t && t.seepCap, TUNING.seepCap, 0, 1);
      seepReach = Math.round(num(t && t.seepReach, TUNING.seepReach, 1, 8));
      multiscale = (t && typeof t.multiscale === 'boolean') ? t.multiscale : (t == null ? TUNING.multiscale : multiscale);
      ctx.dyeOnly = (t && typeof t.dyeOnly === 'boolean') ? t.dyeOnly : (t == null ? false : ctx.dyeOnly);
      const out = { velFade, dyeFade, curl: curlStrength, viscosity, seep: seepRate, seepCap, seepReach, multiscale, dyeOnly: ctx.dyeOnly };
      for (const s of [cuspGL, zoomGL, hypZoomGL, sphereZoomGL]) {
        if (s && typeof s.setTuning === 'function') s.setTuning(out);
      }
      return out;
    },

    setSparkLook: (o = null) => sparks.setSparkLook(o),
    setSpecks: (o = null) => sparks.setSpecks(o),
    readSpecks: () => sparks.readSpecks(),

    queueSplat(packet) {
      if (!packet) return;
      // Timed brush splats arrive first. Do not silently evict them when the
      // same step also lays all 36 jets and 48 wells. At most 50 returning
      // splats (6000 per six-second period, 50 ms step) plus the hand.
      if (splatQueue.length >= 64 && (splatQueue.length >= 160 ||
          !splatQueue[0].isBrush || !(currentDomain?.tc?.m > 1))) splatQueue.shift();
      splatQueue.push(packet);
      wake(18);
    },

    burst(splats = null) {
      const explicit = Array.isArray(splats) && splats.length > 0;
      if (explicit) {
        for (let i = splatQueue.length - 1; i >= 0; i--) {
          if (splatQueue[i]._fallback) splatQueue.splice(i, 1);
        }
      }
      const list = explicit ? splats : buildFallbackBurst(currentDomain);
      for (let i = 0; i < list.length; i++) {
        api.queueSplat(explicit ? list[i] : { ...list[i], _fallback: true });
      }
      wake(18);
    },

    clear() {
      resetSplatQueues();
      energy = 0;
      awakeUntilSim = simTime;
      if (currentDomain && currentDomain.kind === 'S') {
        if (sphereGL) sphereGL.clear();
        if (sphereZoomGL) sphereZoomGL.invalidate();
      } else {
        clearAllFbos();
        sparks.kill();
        if (cuspGL) { cuspGL.clear(); cuspState.warmupFrames = 0; }
        if (zoomGL) zoomGL.invalidate();
        if (hypZoomGL) hypZoomGL.invalidate();
      }
      curVpW = 0;
      curVpH = 0;
    },

    step: (dtSec = 1 / 60, stepOpts = null) => stepFluidFrame(ctx, dtSec, stepOpts),

    /** "Time + Color", the hand on the flow (fluid-hold-gl.js): the jets' clock, which the period is counted on. */
    setHoldClock(t) { if (Number.isFinite(t)) holdClock = t; },
    /** How strongly the hand pulls (a second⁻¹; 0: not at all; null: as it opens). Gives the strength. */
    setHold(k) { holdRate = k === null || k === undefined ? null : Math.max(0, Math.min(4, Number(k) || 0)); return holdGL ? holdGL.setRate(holdRate) : (holdRate === null ? HOLD_RATE_DEFAULT : holdRate); },
    /** What the hand is doing: { on, rate, kept, slots, pulls, weights } (on: the piece of surface asks for it). */
    holdStats() {
      if (currentDomain && currentDomain.kind === 'S') {
        // (the sphere's fluid is its own engine, and so is its hand)
        const h = currentDomain.tc && currentDomain.tc.hold, on = !!(h && h.kind === 'S' && h.list && h.list.length);
        const st = sphereGL && typeof sphereGL.holdStats === 'function' ? sphereGL.holdStats() : null;
        return st ? { on, ...st } : { on, rate: holdRate === null ? HOLD_RATE_S : holdRate, kept: 0, slots: 0, pulls: 0, weights: [0, 0, 0], ready: false };
      }
      const on = !!holdOf(currentDomain);
      return holdGL ? { on, ...holdGL.stats() } : { on, rate: holdRate === null ? HOLD_RATE_DEFAULT : holdRate, kept: 0, slots: 0, pulls: 0, weights: [0, 0, 0], ready: false };
    },

    render(args) {
      if (!ready || lost || !active || !currentDomain || !args) return false;
      // (a frame drawn again, after a resize or a context that came back, is drawn sharp: its shutter is not kept)
      lastRenderArgs = args.before ? { ...args, before: null, open: 0, taps: 0, exposed: 0 } : args;
      const { W, H, dpr = 1, chart = 'disc', uhpAngle = 0, picToDom = null, dark = false, before = null, open = 0, taps = 0, exposed = 0 } = args;
      if (!(W > 0) || !(H > 0)) return false;

      if (perfHooks) perfHooks.startSpan(spanRender);
      gpuMonitor.beginGpuFrameCounters();
      try {
        const rawFilterKnob = knobsGetter ? knobsGetter('fluid.displayFilter') : undefined;
        const filterDef = knobDefs()['fluid.displayFilter'];
        const filterForced = Boolean(args.displayFilter || (filterDef && filterDef.isForced));
        const tierR = Number.isFinite(args.tier) ? Math.max(0, Math.round(args.tier)) : 0;
        lastRenderTier = tierR;
        const gpuClassNow = args.gpuClass || gpuClass;
        const keepSharpStatic = flag('perf.governor') === true && gpuClassNow !== 'mobile_low' && !filterForced;
        const kFilter = args.displayFilter || (keepSharpStatic ? 'catmull' : rawFilterKnob);
        const useBilinear = kFilter === 'bilinear' ? 1 : 0;
        const kDrs = Number.isFinite(args.drsScale)
          ? args.drsScale
          : (knobsGetter ? knobsGetter('fluid.drsScaleOverride') : undefined);
        const activeDrs = Number.isFinite(kDrs) && kDrs > 0 ? kDrs : drsScale;
        const rendererArg = args.renderer || glRenderer;
        const maxArea = resolveMaxRenderArea(gpuClassNow, tierR, { renderer: rendererArg });

        const rawArea = W * H * dpr * dpr;
        const areaScale = rawArea > maxArea ? Math.sqrt(maxArea / rawArea) : 1.0;
        const effDpr = dpr * areaScale * activeDrs;
        const wPx = Math.max(2, Math.round(W * effDpr));
        const hPx = Math.max(2, Math.round(H * effDpr));
        if (glCanvas.width !== wPx || glCanvas.height !== hPx || lastCanvasW !== wPx || lastCanvasH !== hPx) {
          glCanvas.width = wPx;
          glCanvas.height = hPx;
          lastCanvasW = wPx;
          lastCanvasH = hPx;
        }

        const zoom = Number.isFinite(args.zoom) && args.zoom > 0 ? args.zoom : 1;
        lastRenderChart = chart;
        lastRenderZoom = zoom;
        const G = chartGeom(chart, W, H, uhpAngle, zoom);
        const cx = args.cx ?? G.cx;
        const cy = args.cy ?? G.cy;
        const Rpx = args.Rpx ?? G.Rpx;
        const scaleE = args.scaleE ?? (G.Rpx / 2.35);
        const curDpr = wPx / W;
        const subtypeE = currentDomain.kind === 'E'
          ? (args.subtype || (currentDomain.rosette ? 'rosette' : currentDomain.frieze ? 'frieze' : 'wallpaper'))
          : null;
        const Ge = currentDomain.kind === 'E'
          ? euclidChartGeom(chart, W, H, {
              subtype: subtypeE,
              zoom,
              scaleE,
              cellScale: args.cellScale || 1,
              riemannView: args.riemannView,
              lpPanY: args.lpPanY || 0,
            })
          : null;
        if (Ge) {
          if (args.cx !== undefined) Ge.cx = args.cx;
          if (args.cy !== undefined) Ge.cy = args.cy;
          if (args.Rpx !== undefined) Ge.Rpx = args.Rpx;
        }
        const euclidChartId = Ge ? Ge.chartId : 0;

        const zooming = !!args.zooming;
        const dyeOnlyR = typeof args.dyeOnly === 'boolean' ? args.dyeOnly : ctx.dyeOnly;
        if (typeof args.dyeOnly === 'boolean') ctx.dyeOnly = args.dyeOnly;
        updateMovingTouchState(args);
        const surrogateOnR = flag('fluid.motionSurrogate') !== false;
        const playOrPaintR = !!(args.playing || args.painting);
        const mAlphaR = surrogateOnR && !playOrPaintR && Number.isFinite(args.motionAlpha) ? Math.max(0, Math.min(1, args.motionAlpha)) : 0;
        const fastTouchShut = !playOrPaintR && !isPhone && isTouch && (activeMovingTouch || mAlphaR >= 0.40);
        const deferGridResizeMotion = zooming || (rendersSinceDomain > 0 && (activeMovingTouch || mAlphaR > 0.15));
        let resized2D = false;
        if (currentDomain.kind !== 'S' && !ensure2DResources(currentDomain.kind)) return false;
        setPassState();
        if (currentDomain.kind !== 'S' && !deferGridResizeMotion) {
          const prevSim = SIM_RES;
          const prevDye = DYE_RES;
          const wantSimRes = wantAdaptiveSimRes(currentDomain, chart);
          let wantDyeRes = wantAdaptiveDyeRes(currentDomain, chart, zoom, tierR, dyeOnlyR);
          const childActiveNow = !!(
            (currentDomain.kind === 'H' && hypZoomGL && hypZoomGL.isActive() && hypZoomGL.blendWeight() > 0.15)
            || (currentDomain.kind === 'E' && zoomGL && zoomGL.isActive() && zoomGL.blendWeight() > 0.15)
          );
          if (childActiveNow && chart !== 'klein' && !(tierR >= 1 && wantDyeRes < DYE_RES)) {
            wantDyeRes = DYE_RES;
          }
          let resized = false;
          if (wantSimRes !== SIM_RES) { setSimGrid(wantSimRes, true); resized = true; }
          if (wantDyeRes !== DYE_RES) {
            setDyeGrid(wantDyeRes, true);
            resized = true;
            pendingTransitions.push({ kind: 'dye-res', fromRes: prevDye, toRes: DYE_RES, tier: tierR, abrupt: false });
          }
          if (resized) { resized2D = true; setPassState(); }
          if (wantSimRes !== prevSim && wantDyeRes === prevDye) {
            pendingTransitions.push({ kind: 'dye-res', fromRes: prevSim, toRes: SIM_RES, simOnly: true, tier: tierR, abrupt: false });
          }
        }

        // The shutter: `before` is what picToDom was a frame ago (in this frame's copy of the domain), `open` how long
        // the shutter stands open, in steps of that way (two under the default), `taps` how many exposures are taken,
        // and `exposed` the part of the way back to `before` the frame is exposed over: the step itself, or less (the
        // loop says it, fluid-loop.js fluidShutter). A caller that names no `exposed` has it read from `open`.
        const kindNow = currentDomain.kind;
        const useFastShutter = !!flag('fluid.fastShutter');
        const kShutterTaps = knobsGetter ? knobsGetter('fluid.shutterTaps') : undefined;
        const rawTapCap = Number.isFinite(kShutterTaps) ? Math.max(0, Math.min(8, Math.round(kShutterTaps))) : 8;
        const tapCap = Math.min(rawTapCap, isPhone ? 4 : (fastTouchShut ? 6 : 8));
        const shut = !!(tapCap >= 2 && before && open > 0 && taps > 1 && picToDom
          && ((kindNow === 'E' && picToDom.Vi && (before.Vi || before.riemannView || Number.isFinite(before.lpPanY)))
            || (kindNow === 'S' && before.view && picToDom.view)
            || (kindNow === 'H' && before.M && picToDom.M)));
        let nTaps = shut ? Math.max(2, Math.min(tapCap, Math.round(taps))) : 0;
        const shutOpen = shut ? Math.min(3, open) : 0;
        const shutStep = shut ? (exposed > 0 ? Math.min(1, exposed) : shutterStepOf(shutOpen)) : 0;
        if (shut && kindNow === 'S' && tapCap >= 8) {
          const V = picToDom.view, B = before.view;
          const tr = V[0] * B[0] + V[1] * B[1] + V[2] * B[2] + V[3] * B[3] + V[4] * B[4] + V[5] * B[5] + V[6] * B[6] + V[7] * B[7] + V[8] * B[8];
          const ang = Math.acos(Math.max(-1, Math.min(1, 0.5 * (tr - 1))));
          const travelPx = ang * Rpx * shutOpen;
          const sMaxTaps = (wPx * hPx > 1.8e6 || zoom >= 2) ? 8 : 10;
          if (travelPx > 12) nTaps = Math.max(nTaps, Math.min(sMaxTaps, Math.ceil(travelPx * 0.45)));
        }
        const turnVal = shut ? (shutTurn = (shutTurn + 1) % 64) : 0;
        renderCount++;
        rendersSinceDomain++;
        if (shut) shutCount++;
        lastShut = shut ? { taps: nTaps, open: shutOpen } : null;
        ctx.lastFlowTaps = null;
        const tierBilinearShut = tierR >= 1 && (activeMovingTouch || mAlphaR >= 0.35 || nTaps >= 6 || shutOpen > 1.35);
        const deskBilinearShut = nTaps >= 6 && (wPx * hPx > 1.35e6 || kindNow === 'S') && (mAlphaR >= 0.25 || kindNow === 'S');
        const tabletUhpShut = !!(shut && useFastShutter && currentDomain.kind === 'H' && chart === 'uhp' && !isPhone && (isTouch || gpuClassNow === 'tablet_high') && wPx * hPx > 1.2e6);
        const wideDeskUhpShut = !!(shut && useFastShutter && currentDomain.kind === 'H' && chart === 'uhp' && wPx * hPx > 3.2e6);
        const wideTabletUhpShut = !!(shut && currentDomain.kind === 'H' && chart === 'uhp' && !isPhone && (isTouch || gpuClassNow === 'tablet_high') && wPx * hPx > 2.2e6);
        const shutFilter = (useBilinear || wideTabletUhpShut || tabletUhpShut || wideDeskUhpShut || (shut && useFastShutter && (tierBilinearShut || deskBilinearShut || (isPhone && (activeMovingTouch || mAlphaR >= 0.40))))) ? 1 : 0;
        const tabletHeavyR = (gpuClassNow === 'tablet_high' || (!isPhone && isTouch))
          && ((cuspGL && cuspGL.count() > 0 && ctx.lastCuspCadence !== 'off')
            || currentDomain.kind === 'S'
            || tierR >= 1);
        const deskHeavyR = gpuClassNow === 'desktop_high'
          && (wPx * hPx > 1.85e6
            || (currentDomain.frieze && wPx * hPx > 1.2e6)
            || currentDomain.kind === 'S'
            || (cuspGL && cuspGL.count() > 0 && ctx.lastCuspCadence !== 'off')
            || tierR >= 1);
        const powerVrDR = isPowerVrD(rendererArg);
        // (the light about a jet is a part of its look: 6 Mpx left the laptop's whole window, 7.4 since his notes of
        // Fri 11 Dec 2026, 16:38 and 18:24, without it, and with the scissors on it came back)
        let bloomLevels = ((tierR >= 2 && gpuClassNow === 'mobile_low') || wPx * hPx > (gpuClassNow === 'desktop_high' ? 12.0e6 : 6.0e6))
          ? 0
          : (powerVrDR
            ? 1
            : ((isPhone || gpuClassNow === 'mobile_low' || gpuClassNow === 'mobile_mid' || gpuClassNow === 'desktop_igpu' || tabletHeavyR || deskHeavyR)
              ? 2
              : (gpuClassNow === 'desktop_high' && !deskHeavyR ? 3 : 2)));
        const cuspCadenceR = readCuspCadence(args);
        ctx.lastCuspCadence = cuspCadenceR;
        const baseShutScale = 1.0;
        // A moving picture on the hyperbolic plane is drawn at a part of its size, as small as the device needs it, and
        // only under a smear that hides what is left out: the drawing finds the smear and says how large (movingScale,
        // fluid-quality.js), so that the picture is whole again before its shutter closes. ("When it stops scrolling …
        // the thickness jumps", 8 Dec 2026, 12:40.) A tablet of the strongest class gives up some in the wide half-plane
        // alone. Under a hand that lifts while the picture goes on, the part grows back a little at a time.
        const hyp = currentDomain.kind === 'H';
        let least = 1.0;
        if (!shut || !hyp) leastShutScale = 1.0;
        else {
          if (wideTabletUhpShut) least = 0.68;
          else if (activeMovingTouch) {
            if (isPhone) least = mAlphaR <= 0.15 ? 1.0 : Math.max(0.67, 1.0 - 0.33 * Math.min(1, (mAlphaR - 0.15) / 0.55));
            else if (tierR >= 1 && gpuClassNow !== 'tablet_high') least = 0.75;
          } else if (wPx * hPx > 1.35e6 && mAlphaR > 0.20) least = Math.max(0.78, 1.0 - 0.22 * Math.min(1, (mAlphaR - 0.20) / 0.35));
          const back = least - leastShutScale;
          leastShutScale = back <= 0.02 ? least : leastShutScale + 0.35 * back;
        }
        curShutScale = baseShutScale;

        renderFrame.args = args;
        renderFrame.W = W;
        renderFrame.H = H;
        renderFrame.wPx = wPx;
        renderFrame.hPx = hPx;
        renderFrame.cx = cx;
        renderFrame.cy = cy;
        renderFrame.Rpx = Rpx;
        renderFrame.curDpr = curDpr;
        renderFrame.scaleE = scaleE;
        renderFrame.chart = chart;
        renderFrame.uhpAngle = uhpAngle;
        renderFrame.zoom = zoom;
        renderFrame.G = G;
        renderFrame.Ge = Ge;
        renderFrame.euclidChartId = euclidChartId;
        renderFrame.subtypeE = subtypeE;
        renderFrame.picToDom = picToDom;
        renderFrame.dark = dark;
        renderFrame.before = before;
        renderFrame.useBilinear = useBilinear;
        renderFrame.tierR = tierR;
        renderFrame.gpuClassNow = gpuClassNow;
        renderFrame.activeDrs = activeDrs;
        renderFrame.zooming = zooming;
        renderFrame.playing = !!args.playing;
        renderFrame.painting = !!args.painting;
        renderFrame.movingTouch = !!(isTouch && args.movingTouch);
        renderFrame.resized2D = resized2D; renderFrame.kindNow = kindNow;
        renderFrame.useFastShutter = useFastShutter; renderFrame.tapCap = tapCap;
        renderFrame.shut = shut; renderFrame.nTaps = nTaps; renderFrame.shutOpen = shutOpen; renderFrame.shutStep = shutStep;
        renderFrame.turnVal = turnVal; renderFrame.mAlphaR = mAlphaR; renderFrame.fastTouchShut = fastTouchShut;
        renderFrame.shutFilter = shutFilter; renderFrame.bloomLevels = bloomLevels;
        renderFrame.cuspCadenceR = cuspCadenceR; renderFrame.baseShutScale = baseShutScale; renderFrame.leastShutScale = leastShutScale;
        if (kindNow === 'S') return renderSphericalBranch(ctx, renderFrame);

        renderOut.fidelityPpt = renderOut.fidelityCenterPpt = renderOut.fidelityWorstPpt = 1.0;
        renderOut.fidelityChildActive = false; renderOut.fidelityChildSpan = 0;
        renderOut.bloomActive = false; renderOut.bloomPassRef = null;
        if (kindNow === 'E') renderEuclideanBranch(ctx, renderFrame, renderOut);
        else renderHyperbolicBranch(ctx, renderFrame, renderOut);
        return finishTwoDRender(ctx, renderFrame, renderOut);
      } finally {
        gpuMonitor.snapshot(true);
        updateGpuHot();
        if (perfHooks) perfHooks.endSpan(spanRender, finishFluidGl);
      }
    },

    redraw() {
      if (active && ready && !lost && lastRenderArgs) {
        return api.render(lastRenderArgs);
      }
      return false;
    },

    isAwake: () => splatQueue.length > 0 || (simTime < awakeUntilSim && energy > 0.015),

    invalidateSize() {
      lastCanvasW = 0;
      lastCanvasH = 0;
    },

    getFidelityMetrics: () => ctx.lastFidelityMetrics,
    getGpuMetrics: () => gpuMonitor.snapshot(false),
    resetGpuMonitor() { gpuMonitor.fence.reset(); },
    getSceneTex: () => ctx.lastSceneTex,
    getGlContext: () => (ready && !lost && gl ? { gl, emptyVao } : null),
    consumeTransitions: () => (pendingTransitions.length ? pendingTransitions.splice(0, pendingTransitions.length) : []),
    stats: () => makeStats(sparks.getStats(currentDomain)),
  };

  return api;
}
