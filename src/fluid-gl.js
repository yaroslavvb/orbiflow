// fluid-gl.js — WebGL2 symmetric Navier–Stokes fluid simulator & chart-aware renderer
// for hyperbolic orbifolds (Dirichlet fold LUTs + wall UBO) and flat 2222 (p2 torus),
// supporting Poincaré disc, upper half-plane, and Klein disc charts.
//
// This file is the engine's face: createFluidGL makes its record (fluid-gl-record.js, `ctx`), has each of its parts put what it
// does on it, and gives what the print's loop calls (fluid-loop.js). The parts:
//   fluid-gl-context.js    the GL context, and what the card can keep
//   fluid-gl-compile.js    the programs, and their first draws (fluid-gl-warm.js)
//   fluid-gl-grids.js      the pictures of the fluid
//   fluid-gl-domain.js     the piece of surface (its walls and its copies on the grids: fluid-gl-fold.js; under a slider: fluid-slide-gl.js)
//   fluid-gl-children.js   the sphere's engine, the cusps', the zoom windows, the bloom, the shock filter
//   fluid-gl-film.js       "Time + Color": the hand on the flow, and the film run backwards
//   fluid-gl-step.js       a step (fluid-gl-splats.js, fluid-gl-sphere-step.js, fluid-gl-child-step.js)
//   fluid-gl-frame.js      a frame, which fluid-gl-render.js draws
//   fluid-gl-pace.js, fluid-gl-figures.js   how hard it may work, and what it says of itself

import { defineFlag } from './flags.js';
import { knob } from './knobs.js';
import { deviceView } from './device-profile.js';
import { TUNING, createFluidRecord } from './fluid-gl-record.js';
import { installChildren } from './fluid-gl-children.js';   // (before the other parts, as fluid-flags.js is last: the page's flags keep their order)
import { createVeil } from './fluid-veil.js';
import { MAX_FLUID_WALLS, MAX_SPLAT_COPIES, MAX_BATCH_COPIES, MAX_BATCH_JETS } from './fluid-shaders-sim.js';
import { FLUID_SHADERS, SPARK_SHADERS } from './fluid-shaders-display.js';
import {
  SPARK_N, SPECK_N, SPARK_EMITTERS, SPARK_LOOK, SPECK_LOOK, sparkLifePart, speckLifePart, createSparkSystem,
} from './fluid-sparks-gl.js';
import { toColMajor3, buildFallbackBurst, POWERVR_D_RE } from './fluid-gl-programs.js';
import { installContext } from './fluid-gl-context.js';
import { installPrograms } from './fluid-gl-compile.js';
import { installGrids } from './fluid-gl-grids.js';
import { installDomain } from './fluid-gl-domain.js';
import { filmStub, installFilm } from './fluid-gl-film.js';
import { installFar } from './fluid-gl-far.js';
import { installSlide } from './fluid-slide-gl.js';
import { stepFluidFrame } from './fluid-gl-step.js';
import { installCanvas } from './fluid-gl-canvas.js';
import { installFrame } from './fluid-gl-frame.js';
import { installPace } from './fluid-gl-pace.js';
import { installFigures } from './fluid-gl-figures.js';
import './fluid-flags.js';   // last of the modules: the page's flags keep their order (src/fluid-flags.js says why)

export {
  MAX_FLUID_WALLS, MAX_SPLAT_COPIES, MAX_BATCH_COPIES, MAX_BATCH_JETS, FLUID_SHADERS, SPARK_SHADERS,
  SPARK_N, SPECK_N, SPARK_EMITTERS, SPARK_LOOK, SPECK_LOOK, sparkLifePart, speckLifePart,
};

defineFlag('fluid.fastShutter', true, { desc: 'Zero-array dual-point differential hyperbolic shutter with convexity fast path, incremental marching, bilinear shutter sampling, and adaptive tap scaling' });
defineFlag('fluid.onePassShutter', true, { desc: 'A short way is exposed in one pass over the sharp picture, with a moment to each three quarters of a pixel, and not in two of the whole window' });
defineFlag('fluid.roundsTogether', true, { desc: 'Two rounds of the pressure to a pass, but on a slanted lattice' });
defineFlag('fluid.motionSurrogate', true, { desc: 'Decouple 60 Hz presentation from full PDE cost during fast motion and restore C2 smoothly at rest' });
defineFlag('fluid.swipeSurrogate', true, { desc: 'Use half-cadence 2D PDE stepping (on a phone and a weak card at level 2 alone) and hold cusp/zoom child PDEs steady during fast swipes while presenting 60 Hz motion-blurred frames' });

/** What the fluid runs on now, as setTuning says it. */
const tuningOf = (ctx) => ({
  velFade: ctx.velFade, dyeFade: ctx.dyeFade, curl: ctx.curlStrength, viscosity: ctx.viscosity,
  seep: ctx.seepRate, seepCap: ctx.seepCap, seepReach: ctx.seepReach, multiscale: ctx.multiscale, dyeOnly: ctx.dyeOnly, far: ctx.farOn,
});

/** The engine where there is no page, or no canvas to stand over: it answers, and draws nothing. */
const stubOf = (ctx) => ({
  canvas: null,
  get gl() { return null; },
  isReady: () => false,
  isShadersReady: () => false,
  isCompiling: () => false,
  isActive: () => false,
  setVisible: () => {},
  setDomain: (domain) => { ctx.currentDomain = domain || null; },
  setTuning: () => tuningOf(ctx),
  setSparkLook: () => ({ ...SPARK_LOOK }),
  setSpecks: () => ({ ...SPECK_LOOK, tint: [...SPECK_LOOK.tint] }),
  readSpecks: () => [],
  setPerf: () => {},
  finishGl: () => {},
  queueSplat: () => {},
  burst: () => {},
  clear: () => {},
  step: () => false,
  ...filmStub(),
  render: () => false,
  fitAhead: () => {},
  redraw: () => false,
  isAwake: () => false,
  invalidateSize: () => {},
  getGpuMetrics: () => ctx.gpuMonitor.snapshot(false),
  resetGpuMonitor: () => {},
  getMotionStats: ctx.getMotionStats,
  stats: () => ctx.makeStats(),
});

/** The engine's canvas, put away until it is shown, under the page's own. */
function makeCanvas(overlayCanvas) {
  const canvas = document.createElement('canvas');
  canvas.className = 'fluid-gl';
  canvas.setAttribute('aria-hidden', 'true');
  canvas.setAttribute('data-ss-comments', 'off');
  canvas.style.visibility = 'hidden';
  if (overlayCanvas.parentElement) {
    overlayCanvas.parentElement.insertBefore(canvas, overlayCanvas);
  }
  return canvas;
}

/** The sparks and the specks (fluid-sparks-gl.js), which ask the engine for what they need when they need it. */
const sparksOf = (ctx) => createSparkSystem({
  getGl: () => ctx.gl,
  isLost: () => ctx.lost,
  isReady: () => ctx.ready,
  getDomain: () => ctx.currentDomain,
  getDomBox: () => ({ domCx: ctx.domCx, domCy: ctx.domCy, domHx: ctx.domHx, domHy: ctx.domHy }),
  getSimTime: () => ctx.simTime,
  getDyeRes: () => ctx.texSide(ctx.DYE_RES),
  getDyeRows: () => ctx.usedRows(ctx.DYE_RES),
  getAcross: () => ctx.across,
  getPerfHooks: () => ctx.perfHooks,
  getVelRead: () => ctx.carrier(),
  getDyeRead: () => ctx.dyeFbo.read,
  isUnseen: () => ctx.unseen,
  attachFoldDye: (unit) => ctx.foldDyeFbo.attach(unit),
  attachFoldSim: (unit) => ctx.foldSimFbo.attach(unit),
  setDomainModeUniforms: ctx.setDomainModeUniforms,
  blit: ctx.blit,
  setViewportCache: ctx.setVp,
  ensureRemapP: ctx.ensureRemapP,
  domainBox: ctx.domainBox,
  getMaxFoldSteps: () => ctx.MAX_FOLD_STEPS,
  toColMajor3,
});

/** A splat for the next step. */
function queueSplat(ctx, packet) {
  if (!packet) return;
  const { splatQueue, currentDomain } = ctx;
  // A deferred swipe step can share the queue with the next one. Reserve
  // both complete source sets, including wells and up to 50 timed brush
  // returns per step plus the hand. The GPU consumes them in small batches.
  if (splatQueue.length >= 64) {
    const tc = currentDomain?.tc;
    const packets = Math.max(currentDomain?.jetPacketsPerStep || 0, tc?.jetPacketsPerStep || 0);
    const limit = packets ? 2 * (packets + 64)
      : splatQueue[0].isBrush && (tc?.m > 1 || tc?.step) ? 160 : 64;
    if (splatQueue.length >= limit) splatQueue.shift();
  }
  splatQueue.push(packet);
  if (packet.isBrush) ctx.brushQueued++;
  ctx.wake(18);
}

/** The splats given, in the place of the starter ones that wait; or the starter ones of the piece. */
function burst(ctx, splats = null) {
  const { splatQueue } = ctx, explicit = Array.isArray(splats) && splats.length > 0;
  if (explicit) {
    for (let i = splatQueue.length - 1; i >= 0; i--) {
      if (splatQueue[i]._fallback) splatQueue.splice(i, 1);
    }
  }
  const list = explicit ? splats : buildFallbackBurst(ctx.currentDomain);
  for (let i = 0; i < list.length; i++) {
    queueSplat(ctx, explicit ? list[i] : { ...list[i], _fallback: true });
  }
  ctx.wake(18);
}

/** Velocity/dye fade, curl, viscosity, and seep tuning (`setTuning()` restores defaults). */
function setTuning(ctx, t = null) {
  const num = (x, d, lo, hi) => (Number.isFinite(x) ? Math.max(lo, Math.min(hi, x)) : d);
  // (these three, and only these, stay as they are where a tuning is given that does not name them)
  const kept = (now, d) => (t == null ? d : now);
  const bool = (x, now, d) => (typeof x === 'boolean' ? x : kept(now, d));
  ctx.velFade = num(t?.velFade, TUNING.velFade, 0.9, 1);
  ctx.dyeFade = num(t?.dyeFade, TUNING.dyeFade, 0.9, 1);
  ctx.curlStrength = num(t?.curl, TUNING.curl, 0, 60);
  ctx.viscosity = num(t?.viscosity, kept(ctx.viscosity, TUNING.viscosity), 0, 1);
  ctx.seepRate = num(t?.seep, TUNING.seep, 0, 1);
  ctx.seepCap = num(t?.seepCap, TUNING.seepCap, 0, 1);
  ctx.seepReach = Math.round(num(t?.seepReach, TUNING.seepReach, 1, 8));
  const was = ctx.multiscale;
  ctx.multiscale = bool(t?.multiscale, ctx.multiscale, TUNING.multiscale);
  if (ctx.multiscale !== was && ctx.dropZooms) { ctx.dropZooms(); ctx.dropScaled(); }
  ctx.dyeOnly = bool(t?.dyeOnly, ctx.dyeOnly, false);
  ctx.farOn = bool(t?.far, false, false);
  const out = tuningOf(ctx);
  for (const s of [ctx.cuspGL, ctx.zoomGL, ctx.hypZoomGL, ctx.sphereZoomGL]) {
    if (s && typeof s.setTuning === 'function') s.setTuning(out);
  }
  return out;
}

/** A clean ground, and a fluid that stands still. */
function clear(ctx) {
  ctx.resetSplatQueues();
  ctx.forgetOldInk();
  ctx.energy = 0;
  ctx.awakeUntilSim = ctx.simTime;
  if (ctx.currentDomain && ctx.currentDomain.kind === 'S') {
    if (ctx.sphereGL) ctx.sphereGL.clear();
    if (ctx.sphereZoomGL) ctx.sphereZoomGL.invalidate();
  } else {
    ctx.clearAllFbos();
    ctx.sparks.kill();
    if (ctx.cuspGL) { ctx.cuspGL.clear(); ctx.cuspState.warmupFrames = 0; }
    if (ctx.zoomGL) ctx.zoomGL.invalidate();
    if (ctx.hypZoomGL) ctx.hypZoomGL.invalidate();
  }
  ctx.setVp(0, 0);
}

export function createFluidGL(overlayCanvas, opts = {}) {
  const ctx = createFluidRecord(overlayCanvas, opts);
  ctx.readKnob = (name) => (ctx.knobsGetter ? ctx.knobsGetter(name) : knob(name));
  installFigures(ctx);
  installPace(ctx);
  installPrograms(ctx);
  installDomain(ctx);
  if (typeof document === 'undefined' || !overlayCanvas) return stubOf(ctx);

  ctx.canvas = makeCanvas(overlayCanvas);
  ctx.veil = createVeil();
  Object.defineProperties(ctx, Object.getOwnPropertyDescriptors({
    // A caller can override the engine's class (dev) or one frame's class (frame.devNow).
    // The GL context (devGl) and sphere solver always share the class read from the card.
    // deviceView caches all three views by the same detector flags and their respective classes.
    devGl: deviceView(ctx.devHead, 'desktop_high'),
    get isPowerVrD() { return POWERVR_D_RE.test(ctx.glRenderer || ''); },
    get peekBloomSceneFbo() { return ctx.bloomPass ? ctx.bloomPass.sceneFbo() : null; },
  }));
  installGrids(ctx);
  installChildren(ctx);
  installFar(ctx);
  installSlide(ctx);
  const film = installFilm(ctx);
  installCanvas(ctx);
  installFrame(ctx);
  installContext(ctx);
  ctx.sparks = sparksOf(ctx);
  ctx.shownDye = () => ctx.sparks.shownDye(ctx.dyeFbo.read);
  ctx.burst = (splats = null) => burst(ctx, splats);
  if (ctx.perfHooks) ctx.bindPerf(ctx.perfHooks);
  // (onMoved: the page's meter draws on this card too, and says when it has had the viewport)
  const { sparks } = ctx, onCard = () => ctx.ready && !ctx.lost, onMoved = () => ctx.setVp(0, 0);

  return {
    canvas: ctx.canvas,
    get gl() { return onCard() ? ctx.gl : null; },
    isReady: onCard,
    isShadersReady: (kind) => ctx.isKindShadersReady(kind),
    isCompiling: ctx.isCompilingNow,
    /** Whether the pressure is to have its far part here and the card is still making the programs; each is asked for by this. */
    isFarAwaited: () => ctx.farOn && ctx.farAwaited(),
    isActive: () => ctx.active && onCard(),
    isComing: ctx.isComing,
    setPerf: ctx.bindPerf,
    setPaintShine(pts) { ctx.paintShine = Array.isArray(pts) ? pts : []; },
    finishGl: ctx.finishFluidGl,

    setVisible: ctx.setVisible,
    setDomain: ctx.setDomain,
    setTuning: (t = null) => setTuning(ctx, t),

    setSparkLook: (o = null) => sparks.setSparkLook(o),
    setSpecks: (o = null) => sparks.setSpecks(o),
    readSpecks: () => sparks.readSpecks(),

    queueSplat: (packet) => queueSplat(ctx, packet),
    /** How many splats of the pencil's a step has laid: the strokes, a tap's splash, and what comes of them later under "Time + Color". */
    inkLaid: () => ctx.brushQueued - ctx.splatQueue.filter((s) => s.isBrush).length,
    /** How many cells a side the flow of the piece that is up is to have in its chart, also while its programs are still being made. */
    flowGrid: () => (ctx.currentDomain ? ctx.wantAdaptiveSimRes(ctx.currentDomain, ctx.lastRenderChart) : 0),
    burst: ctx.burst,
    clear: () => clear(ctx),

    step: (dtSec = 1 / 60, stepOpts = null) => (ctx.asyncCompile && !ctx.isKindShadersReady() ? false : stepFluidFrame(ctx, dtSec, stepOpts)),

    ...film,

    render: ctx.render,
    /** Its canvas gets the size of the frame that render() is to draw, `args` by those that go into it (W, H, dpr, tier): before the card is given the step. */
    fitAhead: ctx.fitAhead,
    redraw: () => (ctx.active && onCard() && ctx.lastRenderArgs ? ctx.render(ctx.lastRenderArgs) : false),

    isAwake: ctx.isAwake,
    canDress: ctx.canDress,
    slidesAwaited: ctx.slidesAwaited, isWindowOwed: ctx.isWindowOwed,
    /** Has a piece that is to lie about another place to wait for the programs that carry it there? */
    carryAwaited: ctx.carryAwaited,

    invalidateSize() {
      ctx.lastCanvasW = 0;
      ctx.lastCanvasH = 0;
    },

    getFidelityMetrics: () => ctx.lastFidelityMetrics,
    getGpuMetrics: () => ctx.gpuMonitor.snapshot(false),
    resetGpuMonitor() { ctx.gpuMonitor.fence.reset(); },
    getSceneTex: () => ctx.lastSceneTex,
    // The main solver grid before camera motion, child blending and bloom. (Where a film is all that is seen of the ink, the one of its two that lies where the fluid's own does, which rests then)
    getTcDye: () => onCard() && ctx.dyeFbo?.read?.tex && ctx.currentDomain?.tc?.hold && ctx.currentDomain.kind !== 'S'
      ? { tex: ((ctx.isInkOld() && ctx.turnLayers()?.blown) || ctx.dyeFbo.read).tex, domain: ctx.currentDomain, clock: ctx.holdClock, epoch: ctx.dyeEpoch } : null,
    /** How often the ink was begun anew: a card that took its context away gives it back empty. */
    getInkEpoch: () => ctx.dyeEpoch,
    getGlContext: () => (onCard() && ctx.gl ? { gl: ctx.gl, emptyVao: ctx.emptyVao, onMoved } : null),
    consumeTransitions: () => ctx.pendingTransitions.splice(0, ctx.pendingTransitions.length),
    // Read only after a successful render. A requested shutter can fail
    // the tap budget or geometry checks. Avoid copying stats on every draw.
    wasShut: () => !!ctx.lastShut,
    getMotionStats: ctx.getMotionStats,
    stats: () => ctx.makeStats(sparks.getStats(ctx.currentDomain)),
  };
}
