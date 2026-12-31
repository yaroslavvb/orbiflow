// fluid-gl-figures.js — what the engine says of itself: its figures (stats), the card's times, and the marks of the page's meter.

import { flag } from './flags.js';
import { createGpuFrameMonitor } from './gpu-monitor.js';

/** The grids' sizes and the solver's turns, as they stand or as they would open: the sphere's are its own engine's. */
function gridsOf(ctx) {
  const { sphereGL } = ctx;
  if (!ctx.currentDomain || ctx.currentDomain.kind !== 'S') return { simRes: ctx.SIM_RES, dyeRes: ctx.DYE_RES, pressureIters: ctx.PRESSURE_ITERS };
  return {
    simRes: sphereGL ? sphereGL.simFaceRes : ctx.SPHERE_SIM_FACE_RES,
    dyeRes: 2 * (sphereGL ? sphereGL.dyeFaceRes : ctx.SPHERE_DYE_FACE_RES),
    pressureIters: sphereGL ? sphereGL.pressureIters : (ctx.detected.isPhone ? 12 : 14),
  };
}

export function installFigures(ctx) {
  const dims = { w: 0, h: 0 };
  const meta = {
    simRes: 0,
    dyeRes: 0,
    childActive: false,
    childRes: 0,
    cuspCount: 0,
    bloomLevels: 0,
    shutTaps: 0,
  };
  ctx.gpuMonitor = createGpuFrameMonitor(null, {
    source: 'fluid-gl',
    ringSize: 6,
    historySize: 32,
    strictDrawCounts: true,
    getDims: () => {
      dims.w = ctx.lastCanvasW;
      dims.h = ctx.lastCanvasH;
      return dims;
    },
    getMeta: () => {
      const { currentDomain, lastShut, lastFlowTaps, lastFidelityMetrics: fm, sphereGL } = ctx;
      const kind = currentDomain ? currentDomain.kind : 'H';
      const child = kind === 'S' ? ctx.sphereZoomGL : (kind === 'H' ? ctx.hypZoomGL : ctx.zoomGL);
      const childOn = !!(child && typeof child.isActive === 'function' && child.isActive());
      meta.simRes = kind === 'S' ? (sphereGL ? sphereGL.simFaceRes : ctx.SPHERE_SIM_FACE_RES) : ctx.SIM_RES;
      meta.dyeRes = kind === 'S' ? 2 * (sphereGL ? sphereGL.dyeFaceRes : ctx.SPHERE_DYE_FACE_RES) : ctx.DYE_RES;
      meta.childActive = fm ? !!fm.childActive : childOn;
      meta.childRes = childOn && Number.isFinite(child.dyeRes) ? child.dyeRes : 0;
      meta.cuspCount = ctx.cuspGL ? ctx.cuspGL.count() : 0;
      meta.bloomLevels = fm ? (fm.bloomLevels || 0) : 0;
      meta.shutTaps = lastFlowTaps ? (lastFlowTaps.total || 0) : (lastShut ? (lastShut.taps || 0) : 0);
      return meta;
    },
  });

  // Borrowed for the current event only. Neither touch capture nor the ghost
  // meter needs an engine snapshot, a spark count or a GPU queue sample.
  const motionStats = {
    get swipeSurrogateActive() { return ctx.lastSwipeSurrogateActive; },
    get swipeSurrogateFrames() { return ctx.swipeSurrogateFrames; },
    get flowTaps() { return ctx.lastFlowTaps; },
    get shut() { return ctx.lastShut; },
  };

  function makeStats(extra = null) {
    const { currentDomain, sphereGL, zoomGL, hypZoomGL, sphereZoomGL, cuspGL } = ctx;
    const isSphere = !!(currentDomain && currentDomain.kind === 'S');
    const box = currentDomain && currentDomain.kind === 'H' ? ctx.domainBox(currentDomain) : null;
    const readyNow = ctx.ready && !ctx.lost && (!ctx.asyncCompile || ctx.isKindShadersReady());
    const hypOn = !!(hypZoomGL && hypZoomGL.isActive()), zoomOn = !!(zoomGL && zoomGL.isActive());
    return {
      ready: readyNow, active: ctx.active, lost: ctx.lost, compiling: ctx.isCompilingNow(), owed: ctx.owedNow?.() ?? 0,
      awake: !!(readyNow && ctx.isAwake()),
      mode: currentDomain ? currentDomain.kind : null,
      ...gridsOf(ctx),
      maxFoldSteps: ctx.MAX_FOLD_STEPS,
      ...(isSphere ? {
        sphereSolver: 'cubemap',
        sphereSimFaceRes: sphereGL ? sphereGL.simFaceRes : ctx.SPHERE_SIM_FACE_RES,
        sphereDyeFaceRes: sphereGL ? sphereGL.dyeFaceRes : ctx.SPHERE_DYE_FACE_RES,
        sphereMrtWidth: sphereGL && typeof sphereGL.mrtWidth === 'function' ? sphereGL.mrtWidth() : 0,
      } : {}),
      domCenter: box ? [box.cx, box.cy] : null,
      domHalf: box ? [box.hx, box.hy] : null,
      drsScale: ctx.drsScale, isPhone: ctx.detected.isPhone, gpuClass: ctx.dev.gpuClass, multiscale: ctx.multiscale,
      dyeOnly: ctx.dyeOnly,
      hypZoomActive: hypOn,
      // (the hyperbolic window as it stands: its grids, its half-extent in its own frame, and how often its ink was laid anew)
      hypZoomWin: hypOn && typeof hypZoomGL.winInfo === 'function'
        ? { ...hypZoomGL.winInfo(), halfR: hypZoomGL.halfR(), reprojections: hypZoomGL.dyeReprojections() }
        : null,
      sphereZoomActive: !!(sphereZoomGL && sphereZoomGL.isActive()),
      bloomActive: !!flag('fluid.bloom'),
      shockActive: !!ctx.shockActive,
      shockStrength: +(ctx.shockStrength || 0).toFixed(3),
      isMobile: ctx.detected.isTouch, emaFrameMs: ctx.emaFrameMs,
      stepCount: ctx.stepCount,
      queueLen: ctx.splatQueue.length,
      // (how many of the pieces that a slider made came by their ink tile by tile, and how many pictures showed one while the fluid was on another: fluid-slide-gl.js)
      // (`slidesAwaited`: the card has yet to make what a slider is shown with, and till then a piece goes over by one stiff motion)
      slid: ctx.slidPieces || 0, slidPictures: ctx.slidPictures || 0, slidesAwaited: !!ctx.slidesAwaited?.(),
      format: isSphere && sphereGL ? sphereGL.format : ctx.simFormatName,
      frames: ctx.renderCount, shutFrames: ctx.shutCount,
      shut: ctx.lastShut ? { ...ctx.lastShut } : null,
      shutScale: ctx.curShutScale,
      cuspCadence: ctx.lastCuspCadence,
      movingTouch: ctx.activeMovingTouch, gpuHot: ctx.gpuHot,
      swipeSurrogateActive: ctx.lastSwipeSurrogateActive,
      swipeSurrogateFrames: ctx.swipeSurrogateFrames,
      flowTaps: ctx.lastFlowTaps ? { ...ctx.lastFlowTaps } : null,
      // (how the last ink was laid: tiles, or the passes over the whole picture; and what was in it)
      ink: { tiles: !!ctx.inkLaid, failed: ctx.inkFailed, ...(ctx.inkGL ? ctx.inkGL.stats() : null) },
      cuspCount: cuspGL ? cuspGL.count() : 0,
      zoomActive: zoomOn,
      zoomSpan: zoomOn ? zoomGL.rect().span : 0,
      ...(extra || null),
    };
  }

  const syncPx = new Uint8Array(4);
  const syncPxF = new Float32Array(4);
  /** Wait for the card: read one pixel of what was drawn last. */
  function finishFluidGl() {
    const { gl } = ctx;
    if (!gl || !ctx.ready || ctx.lost) return;
    try {
      if (gl.isContextLost && gl.isContextLost()) return;
      if (typeof gl.finish === 'function') gl.finish();
      if (typeof gl.readPixels !== 'function') return;
      const prevFb = typeof gl.getParameter === 'function' ? gl.getParameter(gl.FRAMEBUFFER_BINDING) : null;
      const targetFb = ctx.lastWrittenFbo;
      if (prevFb !== targetFb) gl.bindFramebuffer(gl.FRAMEBUFFER, targetFb);
      if (targetFb && ctx.lastWrittenIsFloat) gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.FLOAT, syncPxF);
      else gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, syncPx);
      if (prevFb !== targetFb) gl.bindFramebuffer(gl.FRAMEBUFFER, prevFb);
    } catch { /* context lost */ }
  }

  /** The page's meter (or none): the engine's stages in it, and the same for every engine made here. */
  function bindPerf(p) {
    const perf = ctx.perfHooks = p || null;
    const stage = (name) => (perf && typeof perf.registerStage === 'function' ? perf.registerStage(name) : -1);
    ctx.spanSplat = stage('fluid.splat');
    ctx.spanPressure = stage('fluid.pressure');
    ctx.spanAdvect = stage('fluid.advect');
    ctx.spanRender = stage('fluid.render');
    if (perf && ctx.ready && !ctx.lost && ctx.gl && typeof perf.registerGl === 'function') perf.registerGl('fluid', ctx.gl);
    for (const s of [ctx.sphereGL, ctx.cuspGL, ctx.zoomGL, ctx.hypZoomGL, ctx.sphereZoomGL, ctx.bloomPass, ctx.shockPass]) {
      if (s && typeof s.setPerf === 'function') s.setPerf(perf);
    }
  }

  Object.assign(ctx, { getMotionStats: () => motionStats, makeStats, finishFluidGl, bindPerf });
}
