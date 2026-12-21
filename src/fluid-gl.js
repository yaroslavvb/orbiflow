// fluid-gl.js — WebGL2 symmetric Navier–Stokes fluid simulator & chart-aware renderer
// for hyperbolic orbifolds (Dirichlet fold LUTs + wall UBO) and flat 2222 (p2 torus),
// supporting Poincaré disc, upper half-plane, and Klein disc charts.

import { chartGeom } from './chart.js';
import { euclidChartGeom, ringPeriodOf } from './euclid-chart.js';
import { isSphereDiscChart } from './sphere-chart.js';
import { radialTravelPx, zoomPivotHolds } from './exposure.js';
import { defineFlag, flag } from './flags.js';
import { knob, knobDefs } from './knobs.js';
import { classifyGpu, readGlRenderer } from './governor.js';
import { deviceView, withClass } from './device-profile.js';
// (the engine's decisions by device and level: each a lever of the plan, handed a view of the device and what the old
// lines read)
import * as fluidPlan from './plan-fluid.js';
import { jetVelocityRes } from './jet-velocity-grid.js';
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
import { createFluidShockPass } from './fluid-shock-gl.js';
import { createGpuFrameMonitor, createGpuFenceTracker } from './gpu-monitor.js';
import { setPassStateGl } from './fluid-shaders-common.js';
import {
  QUAD_VS,
  probeFormat as probeFormatGl,
  createFbo as createFboGl,
  createDoubleFbo as createDoubleFboGl,
  deleteFbo as deleteFboGl,
  stageProgramSpec as stageProgramSpecGl,
  finalizeStagedProgram as finalizeStagedProgramGl,
  cleanupStagedPrograms as cleanupStagedProgramsGl,
  compileProgramBatch as compileProgramBatchGl,
  compileProgram as compileProgramGl,
  createLruPool,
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
import { detectDevice, toColMajor3, DEFAULT_E_SYMS, buildFallbackBurst, POWERVR_D_RE } from './fluid-gl-programs.js';
import { createCuspState, readCuspCadence as readCuspCadenceRaw } from './fluid-gl-cusps.js';
import { createHoldGL, HOLD_PROGRAMS, HOLD_RATE as HOLD_RATE_DEFAULT, HOLD_RATE_S } from './fluid-hold-gl.js';
import { createTurnGL, TURN_PROGRAMS } from './fluid-turn-gl.js';
import { turnFor } from './tc-turn.js';
import {
  renderSphericalBranch, renderEuclideanBranch, renderHyperbolicBranch, finishTwoDRender, shutterStepOf,
} from './fluid-gl-render.js';
import { INK_H_VS, INK_H_FS, INK_E_VS, INK_E_FS, createFluidInk, bindInkBlock, inkTilesOn } from './fluid-gl-ink.js';
import {
  uploadWalls, bakeFold, runRemap, runRemapE, runSyncVel, runSyncDye, warmInitial2DPso, warmProgramPso, stepFluidFrame,
} from './fluid-gl-step.js';
import { shaderCompile } from './shader-compile.js';
import './fluid-flags.js';   // last of the modules: the page's flags keep their order (src/fluid-flags.js says why)

export {
  MAX_FLUID_WALLS, MAX_SPLAT_COPIES, MAX_BATCH_COPIES, MAX_BATCH_JETS, FLUID_SHADERS, SPARK_SHADERS,
  SPARK_N, SPECK_N, SPARK_EMITTERS, SPARK_LOOK, SPECK_LOOK, sparkLifePart, speckLifePart,
};

defineFlag('fluid.fastShutter', true, { desc: 'Zero-array dual-point differential hyperbolic shutter with convexity fast path, incremental marching, bilinear shutter sampling, and adaptive tap scaling' });
defineFlag('fluid.motionSurrogate', true, { desc: 'Decouple 60 Hz presentation from full PDE cost during fast motion and restore C2 smoothly at rest' });
defineFlag('fluid.swipeSurrogate', true, { desc: 'Use half-cadence 2D PDE stepping and hold cusp/zoom child PDEs steady during fast swipes while presenting 60 Hz motion-blurred frames' });

const INK_SPECS = {
  inkHP: [INK_H_VS, INK_H_FS, { wall: true, label: 'fluid-gl ink H' }],
  inkEP: [INK_E_VS, INK_E_FS, { label: 'fluid-gl ink E' }],
};

export function createFluidGL(overlayCanvas, opts = {}) {
  const detected = detectDevice();
  const { isPhone, isTouch } = detected;
  // (the device as the view of the detector's two flags alone: what the levers of this head are handed, for the engine
  // holds no class until a line further down sets one. It is the very object of those two flags.)
  const devHead = deviceView(detected);
  const isMobile = isTouch;
  // (the sizes at the making: src/plan-fluid.js, `base`)
  const { BASE_SIM_RES, DYE_RES_FLAT, SPHERE_SIM_FACE_RES, SPHERE_DYE_FACE_RES, PRESSURE_ITERS, MAX_FOLD_STEPS } = fluidPlan.base(devHead, {
    SPHERE_SIM_RES_PHONE, SPHERE_SIM_RES_DESKTOP, SPHERE_DYE_RES_PHONE, SPHERE_DYE_RES_DESKTOP,
  }, {});
  let SIM_RES = BASE_SIM_RES;
  let DYE_RES = DYE_RES_FLAT;

  let perfHooks = opts && opts.perf ? opts.perf : null;
  let onGlChange = opts && typeof opts.onGl === 'function' ? opts.onGl : null;
  let knobsGetter = opts && typeof opts.getKnob === 'function' ? opts.getKnob : null;
  const asyncCompile = !!(opts && opts.asyncCompile);
  const onShadersReady = opts && typeof opts.onReady === 'function' ? opts.onReady : null;
  let compiling2DJob = null;
  let compile2DFailed = false;
  const compilingCoreJobs = new Map();
  let psoWarmJob = null;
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
  let shockPass = null;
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
    flowLightBuf: new Float32Array(FLOW_MAX_TAPS),
    // How far the picture went over the step of the frame drawn last, CSS px, and when that was drawn: the soft end of
    // the next frame's exposure reaches no further back than that (exposure.js). 0 for a frame drawn sharp.
    stepNowPx: 0,
    stepZoomDelta: 0,
    stepZoomPivotX: 0,
    stepZoomPivotY: 0,
    stepNowAt: -Infinity,
    lastHypFlow: { at: -1, domain: -1, chart: -1, angle: 0, X: null, radial: 0 },
    lastPlaneFlow: { at: -1, domain: -1, chart: -1, x: 0, y: 0, spin: 0 },
    lastStepDt: 1 / 60,
    jetGrid: null, jetRadius: 0,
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
    skippedFlatChildDt: 0,
    lastWrittenFbo: null,
    lastWrittenIsFloat: false,
    lastSceneTex: null,
    shockActive: false,
    shockStrength: 0,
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
  // Keep the engine's class and its device view together, both at startup and after GL initialization.
  let devView = null;
  const viewedAs = (name) => { devView = deviceView(devHead, name); return name; };
  let gpuClass = viewedAs(fluidPlan.classBeforeGl(devHead, { opts }));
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
  // Borrowed for the current event only. Neither touch capture nor the ghost
  // meter needs an engine snapshot, a spark count or a GPU queue sample.
  const motionStats = {
    get swipeSurrogateActive() { return ctx.lastSwipeSurrogateActive; },
    get swipeSurrogateFrames() { return ctx.swipeSurrogateFrames; },
    get flowTaps() { return ctx.lastFlowTaps; },
    get shut() { return lastShut; },
  };
  const getMotionStats = () => motionStats;
  const isCompilingNow = () => Boolean(
    compiling2DJob || psoWarmJob
    || compilingCoreJobs.size > 0
    || (sphereGL && typeof sphereGL.isReady === 'function' && !sphereGL.isReady())
    || (cuspGL && typeof cuspGL.isReady === 'function' && !cuspGL.isReady())
  );
  const isKindShadersReady = (kind = currentDomain ? currentDomain.kind : null) => {
    if (!ready || lost) return false;
    if (!asyncCompile) return true;
    if (!kind) return !compiling2DJob;
    if (kind === 'S') return Boolean(sphereGL && (typeof sphereGL.isReady !== 'function' || sphereGL.isReady()));
    if (!resources2DReady || (kind === 'H' && psoWarmJob)) return false;
    if (kind === 'H') return Boolean(displayHFastP && bakeDisplayUvP && displayCachedHP && flowFluidHP);
    if (kind === 'E') return Boolean(displayEP);
    return true;
  };
  const makeStats = (extra = null) => {
    const isSphere = !!(currentDomain && currentDomain.kind === 'S');
    const box = currentDomain && currentDomain.kind === 'H' ? domainBox(currentDomain) : null;
    const readyNow = ready && !lost && (!asyncCompile || isKindShadersReady());
    return {
      ready: readyNow, active, lost, compiling: isCompilingNow(),
      awake: !!(readyNow && (splatQueue.length > 0 || (simTime < awakeUntilSim && energy > 0.015))),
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
      // (the hyperbolic window as it stands: its grids, its half-extent in its own frame, and how often its ink was laid anew)
      hypZoomWin: hypZoomGL && hypZoomGL.isActive() && typeof hypZoomGL.winInfo === 'function'
        ? { ...hypZoomGL.winInfo(), halfR: hypZoomGL.halfR(), reprojections: hypZoomGL.dyeReprojections() }
        : null,
      sphereZoomActive: !!(sphereZoomGL && sphereZoomGL.isActive()),
      bloomActive: !!flag('fluid.bloom'),
      shockActive: !!ctx.shockActive,
      shockStrength: +(ctx.shockStrength || 0).toFixed(3),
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
      isShadersReady: () => false,
      isCompiling: () => false,
      isActive: () => false,
      setVisible: () => {},
      setDomain: (domain) => { currentDomain = domain || null; },
      setTuning: () => ({ velFade, dyeFade, curl: curlStrength, viscosity, seep: seepRate, seepCap, seepReach, multiscale, dyeOnly: ctx.dyeOnly }),
      setSparkLook: () => ({ ...SPARK_LOOK }),
      setSpecks: () => ({ ...SPECK_LOOK, tint: [...SPECK_LOOK.tint] }),
      readSpecks: () => [],
      setPerf: () => {},
      finishGl: () => {},
      queueSplat: () => {},
      burst: () => {},
      clear: () => {},
      step: () => false,
      setHoldClock: () => {},
      setHold: () => 0,
      holdStats: () => ({ on: false, rate: 0, kept: 0, slots: 0, pulls: 0, weights: [0, 0, 0], ready: false }),
      setTurn: () => {},
      turnStats: () => ({ on: false, ready: false, covered: 0, need: 0, kept: 0, slots: 0, gain: 0, flip: 0, bytes: 0, problem: '', stuck: false, want: false, can: false, touch: false }),
      render: () => false,
      redraw: () => false,
      isAwake: () => false,
      invalidateSize: () => {},
      getGpuMetrics: () => gpuMonitor.snapshot(false),
      resetGpuMonitor: () => {},
      getMotionStats,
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
    key: new Float64Array(29),
    uhpPeriod: 0,
    streak: 0,
    valid: false,
    bakedDomainSeq: -1,
    fbo: null,
  };
  // (the targets of the shutter and of the cached uv, and the grids the fluid had last: each kept by its key, the
  //  oldest freed past its cap)
  const shutFboPool = createLruPool(3, (e) => { deleteFboGl(gl, e.sharp); deleteFboGl(gl, e.tmp); });
  const uvCachePool = createLruPool(2, (fbo) => deleteFboGl(gl, fbo));
  const simGridPool = createLruPool(2, (e) => {
    deleteFboGl(gl, e.velFbo.read); deleteFboGl(gl, e.velFbo.write);
    deleteFboGl(gl, e.pressureFbo.read); deleteFboGl(gl, e.pressureFbo.write);
    deleteFboGl(gl, e.divFbo); deleteFboGl(gl, e.curlFbo); deleteFboGl(gl, e.foldSimFbo);
  });
  const dyeGridPool = createLruPool(2, (e) => {
    deleteFboGl(gl, e.dyeFbo.read); deleteFboGl(gl, e.dyeFbo.write);
    deleteFboGl(gl, e.dyeTmpFbo); deleteFboGl(gl, e.foldDyeFbo);
  });
  let displayUvFmt = null;
  let displayUvCuspFmt = null;
  let simIsFloat = false;
  let domCx = 0, domCy = 0, domHx = 0.96, domHy = 0.96;
  let domainSeq = 0, rendersSinceDomain = 0;
  let resources2DReady = false, fbosClean2D = false, rgba32fNearestCap = false, srgbFboCap = false;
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
  let dyeEpoch = 0;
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

  // ("Time + Color" with a time reversal: the film run backwards in the copies whose value turns time round,
  // fluid-turn-gl.js. Made when the loop asks for it on a piece of surface that has such copies (the Jets do, setTurn),
  // and let go with its pictures when that is no longer so.)
  let turnGL = null, turnOn = false, turnClock = 0, turnGain = 0, turnFlip = 0, turnNozzle = 0, turnPicture = null;
  function turnNow() {
    const t = turnOn ? turnFor(currentDomain) : null;
    if (!t) { if (turnGL) { turnGL.dispose(); turnGL = null; } turnPicture = null; return null; }
    if (!turnGL) turnGL = createTurnGL({ gl, program: turnProgram, createFbo });
    turnGL.setClock(turnClock); turnGL.setGain(turnGain); turnGL.setFlip(turnFlip); turnGL.setNozzle(turnNozzle);
    return t;
  }
  const turnFlow = () => { const t = turnNow(); return t ? turnGL.flow(ctx, t, currentDomain) : false; };
  // (a step is another fluid: the picture with the film in it is made again before the next frame is drawn)
  const turnInk = () => { turnPicture = null; const t = turnNow(); return t ? turnGL.ink(ctx, t, currentDomain) : false; };
  // The film is a picture of its own, never laid into the fluid's ink (fluid-turn-gl.js). Before a frame of a flat or
  // a hyperbolic piece is drawn, turnShow makes the picture of the piece that is shown: the fluid's own ink and the
  // film's, each over the other by the mark. displayDye gives it to what draws the piece; turnLayer gives a zoom
  // window the film's layer and the mark, by which it shows its own fine ink the same way. A frame that did not ask
  // shows the fluid's own.
  const turnShow = () => {
    turnPicture = null;
    const t = turnGain > 0 ? turnNow() : null;
    if (t) turnPicture = turnGL.show(ctx, t, currentDomain, shownDye());
    return turnPicture;
  };
  const displayDye = () => turnPicture || shownDye();
  const turnLayer = () => (turnPicture && turnGL ? turnGL.layer() : null);
  // (a film may come to be shown on this piece: a zoom window begins the program that weighs its ink with it)
  const turnWanted = () => turnOn && !!turnFor(currentDomain);
  const turnProgs = { mask: null, shot: null, vel: null, layer: null, show: null };
  const turnEntry = (key) => ({
    key: 'turn.' + key, spec: TURN_PROGRAMS[key], when: (d) => !!turnFor(d), get: () => turnProgs[key], assign: (p) => { turnProgs[key] = p; },
  });

  const holdProgs = { flat: null, table: null, plane: null };
  const canHold = (d) => !!d && (d.kind === 'E' ? !d.frieze && !d.rosette : d.kind === 'H');      // (a piece with cusps takes an offset too since Sat 12 Dec 2026)
  const holdEntry = (key, when) => ({
    key: 'hold.' + key, spec: HOLD_PROGRAMS[key], when, get: () => holdProgs[key], assign: (p) => { holdProgs[key] = p; },
  });

  // (`when`: a program that only some pieces use is made at idle on those; on the others when it is first asked for)
  // Leave the unbatched, unfused and legacy shutter programs to their explicit
  // callers when their runtime flags (`fluid.batchSplat`, `fluid.fusePasses`,
  // `fluid.fastShutter`) are enabled (`cw-13`). syncDye still warms because a
  // domain change can preserve the ink.
  const warmFallbackSplat = () => !isTouch && !flag('fluid.batchSplat');
  const warmFallbackFuse = () => !isTouch && !flag('fluid.fusePasses');
  const warmFallbackShutter = () => !isTouch && !flag('fluid.fastShutter');
  const LAZY_WARM_LIST = [
    { key: 'splatVelP', when: warmFallbackSplat, spec: [QUAD_VS, SPLAT_VEL_FS, false], get: () => splatVelP, assign: (p) => { splatVelP = p; } },
    { key: 'splatDyeP', when: warmFallbackSplat, spec: [QUAD_VS, SPLAT_DYE_FS, false], get: () => splatDyeP, assign: (p) => { splatDyeP = p; } },
    { key: 'syncDyeP', spec: [QUAD_VS, SYNC_DYE_FS, false], get: () => syncDyeP, assign: (p) => { syncDyeP = p; } },
    { key: 'clearP', when: warmFallbackFuse, spec: [QUAD_VS, CLEAR_PRESSURE_FS, false], get: () => clearP, assign: (p) => { clearP = p; } },
    { key: 'seepDyeP', when: warmFallbackFuse, spec: [QUAD_VS, SEEP_DYE_FS, false], get: () => seepDyeP, assign: (p) => { seepDyeP = p; } },
    { key: 'displayHP', when: warmFallbackShutter, spec: [DISPLAY_VS, DISPLAY_H_FS, { wall: true }], get: () => displayHP, assign: (p) => { displayHP = p; } },
    { key: 'flowFluidHP', spec: [DISPLAY_VS, FLOW_FLUID_H_FS, false], get: () => flowFluidHP, assign: (p) => { flowFluidHP = p; } },
    { key: 'remapP', spec: [QUAD_VS, REMAP_FS, { wall: true }], get: () => remapP, assign: (p) => { remapP = p; } },
    holdEntry('flat', canHold),
    holdEntry('table', (d) => canHold(d) && d.kind === 'H'),
    holdEntry('plane', (d) => canHold(d) && d.kind === 'H'),
    turnEntry('mask'), turnEntry('shot'), turnEntry('vel'), turnEntry('layer'), turnEntry('show'),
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

  /** A program of the list above, by its key: null while the card is still making it, so that no frame waits for one. */
  function waitedProgram(key) {
    const idx = LAZY_WARM_LIST.findIndex((e) => e.key === key), entry = LAZY_WARM_LIST[idx];
    if (entry.get() || !hasParallelCompile) return ensureLazyProgram(idx);
    const at = lazyPending.findIndex((it) => it.entry === entry);
    if (at < 0) { lazyPending.push({ entry, st: stageProgramSpec(entry.spec) }); return null; }
    if (!gl.getProgramParameter(lazyPending[at].st.prog, parallelExt.COMPLETION_STATUS_KHR)) return null;
    return takeStagedItem(lazyPending.splice(at, 1)[0].st, entry.assign, true);
  }
  /** A program of the hand (fluid-hold-gl.js). */
  const holdProgram = (name) => waitedProgram('hold.' + name);
  /** A program of the film run backwards (fluid-turn-gl.js); the table of a hyperbolic piece is the hand's. */
  const turnProgram = (name) => waitedProgram(name === 'table' ? 'hold.table' : 'turn.' + name);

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

  function warmCorePendingStep({ skipPso = false } = {}) {
    if (!gl || !ready || lost || !hasParallelCompile) return false;
    // Resting Jets still draws every frame. Give the current plane's
    // shutter priority, and spread the other geometry over idle frames
    // just as during Play. A switch still requests its own set at once.
    let linkedKey = null;
    if (lazyFlowPlanePending && gl.getProgramParameter(lazyFlowPlanePending.prog, parallelExt.COMPLETION_STATUS_KHR)) {
      const st = lazyFlowPlanePending;
      lazyFlowPlanePending = null;
      if (takeStagedItem(st, (p) => { flowPlaneFastP = p; })) linkedKey = 'flowPlaneFastP';
    }
    if (!linkedKey && stageOnePending()) return true;
    if (!linkedKey) {
      for (let i = corePending.length - 1; i >= 0; i--) {
        const item = corePending[i];
        if (!gl.getProgramParameter(item.st.prog, parallelExt.COMPLETION_STATUS_KHR)) continue;
        corePending.splice(i, 1);
        if (takeStagedItem(item.st, item.assign)) linkedKey = item.key;
        break;
      }
    }
    if (bloomPass && typeof bloomPass.pollReady === 'function') {
      bloomPass.pollReady();
    }
    if (shockPass && typeof shockPass.pollReady === 'function') {
      shockPass.pollReady();
    }
    if (!skipPso && (linkedKey === 'remapP' || linkedKey === 'displayHFastP' || linkedKey === 'flowFluidHP' || linkedKey === 'displayEP' || linkedKey === 'flowPlaneFastP')) {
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
    shutFboPool.set(key, { sharp, tmp, srgb: useSrgb });
    shutFboPool.trim(key);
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
      uvCache.fbo = hit;
      return hit;
    }
    const fbo = createFbo(wPx, hPx, activeUvFmt.internal, activeUvFmt.format, activeUvFmt.type, gl.NEAREST);
    if (!fbo) return null;
    fbo.isCusp = !!needCuspUv;
    uvCachePool.set(key, fbo);
    uvCachePool.trim(key);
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
    if (curBundle) pool.set(oldRes, curBundle);
    ctx.lastWrittenFbo = null;
    ctx.lastWrittenIsFloat = false;
    const hit = pool.take(nextRes) || null;
    return { canKeep, oldRead, hit };
  }

  function setDyeGrid(res, preserve = false) {
    if (!gl || !ready || lost || res === DYE_RES) return false;
    if (!resources2DReady) { DYE_RES = res; return true; }
    const bundle = (dyeFbo && dyeTmpFbo && foldDyeFbo) ? { dyeFbo, dyeTmpFbo, foldDyeFbo } : null;
    const { canKeep, oldRead, hit } = prepareGridPoolSwap(dyeGridPool, DYE_RES, res, bundle, dyeFbo, preserve);
    uvCache.valid = false;
    DYE_RES = res;
    fbosClean2D = false;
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
      dyeEpoch++;
      clearFboList([dyeFbo.read, dyeFbo.write, dyeTmpFbo]);
    }
    dyeGridPool.trim();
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
    fbosClean2D = false;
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
    simGridPool.trim();
    return true;
  }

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

  // (src/plan-fluid.js, `gridDisplayFilter`: handed the flag's and the knob's values, and the view of the GL context's
  // class beside the engine's; the knob is read at every call, as reading it does nothing; the record is kept)
  const filterS = { perfGovernor: undefined, stepRate: undefined, displayFilterKnob: undefined, devGl: null };
  const adaptiveGridDisplayFilter = (stepRate) => {
    filterS.perfGovernor = flag('perf.governor'); filterS.stepRate = stepRate;
    filterS.displayFilterKnob = readKnob('fluid.displayFilter'); filterS.devGl = ctx.devGl;
    return fluidPlan.gridDisplayFilter(devView, filterS);
  };

  // (the flow grid the engine wants: src/plan-fluid.js, `simRes`, handed the knob's step rate and the filter as read
  // here, and what its rules read of the engine; the record is kept)
  const simS = {
    domain: null, chart: 'disc', BASE_SIM_RES, domHx: 0, domHy: 0, displayFilter: undefined, stepRate: undefined,
    tier: 0, lastCanvasW: 0, lastCanvasH: 0,
  };
  const wantAdaptiveSimRes = (domain, chart = 'disc') => {
    const stepRate = readKnob('fluid.stepRate');
    const displayFilter = adaptiveGridDisplayFilter(stepRate);
    simS.domain = domain; simS.chart = chart; simS.domHx = domHx; simS.domHy = domHy;
    simS.displayFilter = displayFilter; simS.stepRate = stepRate; simS.tier = lastRenderTier;
    simS.lastCanvasW = lastCanvasW; simS.lastCanvasH = lastCanvasH;
    const base = fluidPlan.simRes(devView, simS);
    const tcCover = domain && domain.kind === 'H' && domain.tc && domain.tc.N >= 2
      && (!Array.isArray(domain.walls) || domain.walls.length < 12)
      && displayFilter !== 'bilinear' && stepRate !== 2 && !devView.isPhone && lastRenderTier <= 1;
    const tcMaxH = tcCover && domain.domHalf ? Math.max(domain.domHalf[0], domain.domHalf[1]) : (tcCover ? Math.max(domHx, domHy) : 0);
    const simTarget = tcCover && tcMaxH >= 0.44 ? Math.max(base, 224) : base;
    const res = jetVelocityRes(devView, simS, ctx.jetGrid, simTarget);
    ctx.jetRadius = res > simTarget ? ctx.jetGrid.radius : 0;
    return res;
  };

  // (the ink grid the engine wants: src/plan-fluid.js, `dyeRes`, handed the knob's step rate and the filter as read
  // here, the arrow's parameters, what its rules read of the engine, and the GL renderer's test, read at every call
  // as reading it does nothing; the record is kept)
  const dyeS = {
    domain: null, chart: 'disc', zoom: 1, tier: 0, dyeOnlyNow: false, DYE_RES_FLAT, DYE_RES: 0, domHx: 0, domHy: 0,
    displayFilter: undefined, stepRate: undefined, lastCanvasW: 0, lastCanvasH: 0, powerVrD: false,
  };
  const wantAdaptiveDyeRes = (domain, chart = 'disc', zoom = 1, tier = lastRenderTier, dyeOnlyNow = ctx.dyeOnly) => {
    const stepRate = readKnob('fluid.stepRate');
    const displayFilter = adaptiveGridDisplayFilter(stepRate);
    dyeS.domain = domain; dyeS.chart = chart; dyeS.zoom = zoom; dyeS.tier = tier; dyeS.dyeOnlyNow = dyeOnlyNow;
    dyeS.DYE_RES = DYE_RES; dyeS.domHx = domHx; dyeS.domHy = domHy; dyeS.displayFilter = displayFilter; dyeS.stepRate = stepRate;
    dyeS.lastCanvasW = lastCanvasW; dyeS.lastCanvasH = lastCanvasH; dyeS.powerVrD = isPowerVrD();
    const res = fluidPlan.dyeRes(devView, dyeS);
    if (domain && domain.kind === 'H' && !dyeOnlyNow && displayFilter !== 'bilinear' && stepRate !== 2) {
      if (chart === 'uhp' && devView.isPhone && tier <= 1) return Math.max(512, res);
      if (chart === 'uhp' && !devView.isPhone && devView.isTouch && tier <= 1 && Math.min(lastCanvasW, lastCanvasH) >= 950 && Math.max(domHx, domHy) >= 0.55) {
        return Math.max(1024, res);
      }
      const tcMaxH = domain.tc && domain.tc.N >= 2 && (!Array.isArray(domain.walls) || domain.walls.length < 12)
        ? (domain.domHalf ? Math.max(domain.domHalf[0], domain.domHalf[1]) : Math.max(domHx, domHy))
        : 0;
      if (tcMaxH >= 0.55 && !devView.isPhone && tier <= 1) return Math.max(1024, res);
    }
    return res;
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
    dyeEpoch++;
    if (!gl || !ready || !resources2DReady || fbosClean2D) return;
    clearFboList([velFbo.read, velFbo.write, dyeFbo.read, dyeFbo.write, dyeTmpFbo, pressureFbo.read, pressureFbo.write, divFbo, curlFbo]);
    fbosClean2D = true;
  }

  function resetTransientGlState({ clearResources = false } = {}) {
    if (clearResources) {
      fbosClean2D = false;
      bakeFoldP = remapP = splatVelP = splatDyeP = batchSplatVelP = batchSplatDyeP = syncVelP = syncDyeP = null;
      curlP = vorticityP = divP = clearP = pressureP = gradSubP = advectVelP = advectDyeP = macCormackDyeP = seepDyeP = null;
      displayHP = displayHFastP = bakeDisplayUvP = displayCachedHP = displayEP = flowFluidHP = flowPlaneFastP = null;
      velFbo = dyeFbo = dyeTmpFbo = pressureFbo = divFbo = curlFbo = foldSimFbo = foldDyeFbo = null;
      inkHP = inkEP = inkGL = null;
      inkFailed = false;
      if (holdGL) holdGL.lost();
      if (turnGL) turnGL.lost();
      turnPicture = null;
      veil.lost();
      holdProgs.flat = holdProgs.table = holdProgs.plane = null;
      turnProgs.mask = turnProgs.shot = turnProgs.vel = turnProgs.layer = turnProgs.show = null;
      curShutScale = leastShutScale = 1.0;
      activeMovingTouch = false;
      gpuHotCoolFrames = 0;
      ctx.lastCuspCadence = 'auto';
      ctx.lastFlowTaps = null;
    }
    sphereGL = cuspGL = zoomGL = hypZoomGL = sphereZoomGL = null;
    if (bloomPass) { try { bloomPass.dispose(); } catch { /* ignore */ } bloomPass = null; }
    if (shockPass) { try { shockPass.dispose(); } catch { /* ignore */ } shockPass = null; }
    ctx.shockActive = false;
    ctx.shockStrength = 0;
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
  // Let the driver finish the first-use pipelines before the next GL
  // query can synchronously wait on them. Poll without holding the UI.
  function waitForWarmDraws() {
    const fence = createGpuFenceTracker(gl, { maxInFlight: 2 });
    if (!fence.push()) return false;
    const task = shaderCompile.beginTask('Preparing fluid shaders');
    let timer;
    const poll = () => {
      if (fence.poll().inFlight) { timer = setTimeout(poll, 12); return; }
      psoWarmJob = null;
      task.finish();
      if (onShadersReady) onShadersReady();
    };
    psoWarmJob = { cancel() { clearTimeout(timer); fence.reset(); task.cancel(); } };
    timer = setTimeout(poll, 0);
    return true;
  }
  function cancelAsyncCompileJobs() {
    if (compiling2DJob) { compiling2DJob.cancel(); compiling2DJob = null; }
    if (psoWarmJob) { psoWarmJob.cancel(); psoWarmJob = null; }
    for (const job of compilingCoreJobs.values()) job.cancel();
    compilingCoreJobs.clear();
  }
  function clearPendingPrograms() {
    cancelAsyncCompileJobs();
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
      gpuClass = viewedAs(classifyGpu(rendererNow, { isPhone, isTouch, maxTextureSize }).gpuClass);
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
    compile2DFailed = false;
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

  function ensureKindProgramsAsync(kind) {
    if (!asyncCompile) return true;
    if (!gl || !ready || lost || !resources2DReady) return false;
    if (kind !== 'H' && kind !== 'E') return true;
    if (compilingCoreJobs.has(kind)) return false;
    const needed = [];
    for (let i = corePending.length - 1; i >= 0; i--) {
      if (corePending[i].kind === kind) {
        needed.push(corePending.splice(i, 1)[0]);
      }
    }
    if (needed.length === 0) return true;
    needed.reverse();
    const specs = needed.map((it) => (it.st ? { st: it.st } : it.spec));
    const job = shaderCompile.compileBatchAsync(gl, specs, {
      label: kind === 'E' ? 'Compiling flat fluid shaders' : 'Compiling fluid shaders',
      priority: 3,
      allowItemError: true,
      isCancelled: () => lost || !gl || !ready,
      onDone(compiled, errors) {
        compilingCoreJobs.delete(kind);
        if (lost || !gl || !ready) return;
        for (let i = 0; i < needed.length; i++) {
          const entry = needed[i];
          if (compiled[i] && !errors[i]) {
            try {
              entry.assign(compiled[i]);
            } catch {
              if (INK_SPECS[entry.key]) inkFailed = true;
            }
          } else if (INK_SPECS[entry.key]) {
            inkFailed = true;
          }
        }
        if (kind === 'E' && hasParallelCompile) stageFlowPlaneFastP();
        warmProgramPso(ctx, kind);
        if (pendingDomain) {
          const pd = pendingDomain;
          pendingDomain = null;
          api.setDomain(pd.domain, pd.opts);
        }
        if (onShadersReady) onShadersReady();
      },
      onError() {
        compilingCoreJobs.delete(kind);
      },
      onCancel() {
        compilingCoreJobs.delete(kind);
      },
    });
    compilingCoreJobs.set(kind, job);
    return false;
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
    const finish2DFbosAndWarm = (skipSparks, hint) => {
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
      // A ResizeObserver can invalidate the overlay while shaders link.
      // Refresh the size before any warm draws. If layout is still pending,
      // use the smallest pooled targets with the real attachment formats.
      seedCanvasDimsFromOverlay();
      if (hint === 'H' && (lastCanvasW < 64 || lastCanvasH < 64)) ensureShutFbos(64, 64);
      warmInitial2DPso(ctx, hint);
      resources2DReady = true;
    };

    if (asyncCompile) {
      if (compiling2DJob || compile2DFailed) return false;
      const isE = kindHint === 'E', later = (grp) => grp === 1 || (isE ? grp === 2 : grp === 3);
      const nowEntries = coreTable.filter((e) => !later(e[3]));
      const laterEntries = coreTable.filter((e) => later(e[3]));
      const skipSparks = fluidPlan.lowSparks(devView, { devGl: ctx.devGl, perfGovernor: flag('perf.governor') });
      const sparkSpecs = (!skipSparks && rgba32fNearestCap) ? sparks.getProgramSpecs() : [];
      const allSpecs = [...nowEntries.map((e) => e[2]), ...sparkSpecs];
      compiling2DJob = shaderCompile.compileBatchAsync(gl, allSpecs, {
        label: isE ? 'Compiling flat fluid shaders' : 'Compiling fluid shaders',
        priority: 3,
        allowItemError: true,
        isCancelled: () => lost || !gl || !ready,
        onDone(compiled, errors) {
          compiling2DJob = null;
          if (lost || !gl || !ready) return;
          for (let i = 0; i < nowEntries.length; i++) {
            const [key] = nowEntries[i];
            if (!INK_SPECS[key] && (!compiled[i] || errors[i])) {
              compile2DFailed = true;
              return;
            }
          }
          for (let i = 0; i < nowEntries.length; i++) {
            const [key, assign] = nowEntries[i];
            if (compiled[i] && !errors[i]) {
              try {
                assign(compiled[i]);
              } catch {
                if (INK_SPECS[key]) inkFailed = true;
              }
            } else if (INK_SPECS[key]) {
              inkFailed = true;
            }
          }
          for (const [key, assign, spec, grp] of laterEntries) {
            corePending.push({ key, spec, assign, st: null, kind: grp === 2 ? 'H' : grp === 3 ? 'E' : '' });
          }
          if (isE && hasParallelCompile) stageFlowPlaneFastP();
          const skipLowExtras = fluidPlan.lowExtras(devView, { devGl: ctx.devGl, perfGovernor: flag('perf.governor') });
          if (flag('fluid.bloom') && !skipLowExtras) ensureBloomPass();
          if (sparkSpecs.length > 0) {
            sparks.applyCompiledPrograms(compiled.slice(nowEntries.length));
          }
          finish2DFbosAndWarm(skipSparks, kindHint);
          if (pendingDomain) {
            const pd = pendingDomain;
            pendingDomain = null;
            api.setDomain(pd.domain, pd.opts);
          }
          if (kindHint === 'H' && currentDomain?.kind === 'H' && waitForWarmDraws()) return;
          if (onShadersReady) onShadersReady();
        },
        onError() {
          compiling2DJob = null;
          compile2DFailed = true;
        },
        onCancel() {
          compiling2DJob = null;
        },
      });
      return false;
    }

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
      // (src/plan-fluid.js, `lowExtras`: the flag is read before the classes, as reading it does nothing)
      const skipLowExtras = fluidPlan.lowExtras(devView, { devGl: ctx.devGl, perfGovernor: flag('perf.governor') });
      if (flag('fluid.bloom') && !skipLowExtras) ensureBloomPass();
    } else {
      const core = coreTable.filter((e) => !INK_SPECS[e[0]]), compiled = compileProgramBatch(core.map((e) => e[2]));
      for (let i = 0; i < compiled.length; i++) core[i][1](compiled[i]);
      if (inkTilesOn()) ensureInkP(kindHint);
    }

    // (src/plan-fluid.js, `lowSparks`: the flag is read before the classes, as reading it does nothing)
    const skipSparks = fluidPlan.lowSparks(devView, { devGl: ctx.devGl, perfGovernor: flag('perf.governor') });
    if (!skipSparks) {
      sparks.initPrograms(rgba32fNearestCap, compileProgramBatch);
    }

    finish2DFbosAndWarm(skipSparks, kindHint);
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
    for (const s of [sphereGL, cuspGL, zoomGL, hypZoomGL, sphereZoomGL, bloomPass, shockPass]) {
      if (s && typeof s.setPerf === 'function') s.setPerf(perfHooks);
    }
  }
  if (perfHooks) bindPerf(perfHooks);

  // (a zoom window is handed its view of the device, `dev`, as the one it made of the phone's flag and the class it was
  // given: devHead where it was given no class, the GL context's view where it was given that class. None of its levers
  // reads the touch flag, which its own view held false and these hold as the detector says)
  function initChildSolver(factory, childDyeRes, staggered, extraOpts, dev) {
    try {
      const z = factory(gl, {
        dev, dyeRes: childDyeRes, velFmt: velFmtNow, dyeFmt: dyeFmtNow, scalarFmt: scalarFmtNow,
        emptyVao, staggered, perf: perfHooks,
        ...(extraOpts || null),
      });
      if (z && typeof z.setTuning === 'function') z.setTuning({ velFade, dyeFade, curl: curlStrength, viscosity, seep: seepRate, seepCap, multiscale });
      curVpW = 0; curVpH = 0;
      return z;
    } catch {
      return null;
    }
  }

  function ensureChildZoom(existing, assign, factory, desktopRes, staggered, extraOpts, dev) {
    if (existing || !gl || !ready || lost) return existing;
    // (src/plan-fluid.js, `zoomChildDyeRes`, of the GL context's class)
    const childDyeRes = fluidPlan.zoomChildDyeRes(ctx.devGl, { desktopRes });
    const z = initChildSolver(factory, childDyeRes, staggered, extraOpts, dev);
    assign(z);
    return z;
  }

  function ensureHypZoomGL({ staggered = false } = {}) {
    // (its size and the options its engine is made with: src/plan-fluid.js, `hypZoomChild`, of the GL context's class)
    const hypChild = fluidPlan.hypZoomChild(ctx.devGl, { glMaxTextureSize }, {});
    const wantDeskHypRes = hypChild.wantDeskHypRes;
    const phoneUhp = !!(ctx.devGl.isPhone && lastRenderChart === 'uhp');
    const phoneUhpRes = phoneUhp
      ? Math.min(isPowerVrD() ? 1536 : 1792, glMaxTextureSize >= 256 ? glMaxTextureSize : 1792)
      : 0;
    const wantRes = phoneUhpRes || fluidPlan.zoomChildDyeRes(ctx.devGl, { desktopRes: wantDeskHypRes });
    if (hypZoomGL && ctx.devGl.isPhone && (hypZoomGL.dyeRes > 768) !== phoneUhp) {
      hypZoomGL.dispose();
      hypZoomGL = null;
      ctx.lastViewH = null;
    }
    if (hypZoomGL || !gl || !ready || lost) return hypZoomGL;
    hypZoomGL = initChildSolver(createFluidHypZoomGL, wantRes, staggered, hypChild.extraOpts, ctx.devGl);
    return hypZoomGL;
  }

  function ensureSphereZoomGL({ staggered = false } = {}) {
    if (sphereZoomGL || !gl || !ready || lost) return sphereZoomGL;
    // (src/plan-fluid.js, `sphereZoomChild`, of the GL context's class)
    const { tabletHigh, childDyeRes } = fluidPlan.sphereZoomChild(ctx.devGl, {}, {});
    const z = initChildSolver(createFluidSphereZoomGL, childDyeRes, staggered, tabletHigh ? { simRes: 128 } : null, devHead);
    sphereZoomGL = z;
    return z;
  }

  function ensureBloomPass() {
    if (bloomPass || !gl || !ready || lost) return bloomPass;
    try {
      // (its view of the device: devHead, the very view of the two flags it was given)
      bloomPass = createFluidBloomPass(gl, emptyVao, { dev: devHead, perf: perfHooks });
    } catch {
      bloomPass = null;
    }
    return bloomPass;
  }

  function ensureShockPass() {
    if (shockPass || !gl || !ready || lost) return shockPass;
    try {
      shockPass = createFluidShockPass(gl, emptyVao, { dev: devHead, isFloat: simIsFloat, perf: perfHooks });
    } catch {
      shockPass = null;
    }
    return shockPass;
  }

  // (The window of finer ink is a square as wide as the picture. Since the picture has the whole of a wide window, his
  // notes of Fri 11 Dec 2026, 16:38 and 18:24, that is 1705 CSS px on the laptop, where it was 798: with the 1280 texels
  // of before, the ink zoomed in four times was half as fine, and on a frieze twice as coarse.)
  function ensureZoomGL({ staggered = false } = {}) {
    const wantDeskZoomRes = (glMaxTextureSize >= 256 && glMaxTextureSize < 3584) ? glMaxTextureSize : 3584;
    return ensureChildZoom(zoomGL, (z) => { zoomGL = z; }, createFluidZoomGL, wantDeskZoomRes, staggered, null, devHead);
  }

  function ensureSphereGL() {
    if (!sphereGL && gl && ready && !lost) {
      sphereGL = createSphereFluidGL(gl, {
        isPhone,
        isTouch,
        gpuClass: glGpuClass,
        emptyVao,
        perf: perfHooks,
        asyncCompile,
        onReady: () => {
          curVpW = 0;
          curVpH = 0;
          if (onShadersReady) onShadersReady();
        },
      });
    }
    return sphereGL;
  }

  function ensureCuspGL() {
    if (cuspGL || !gl || !ready || lost) return cuspGL;
    try {
      // (its view of the device: the GL context's, the class it was given; it reads the phone's flag and the class)
      cuspGL = createFluidCuspGL(gl, {
        dev: ctx.devGl,
        velFmt: velFmtNow,
        dyeFmt: dyeFmtNow,
        scalarFmt: scalarFmtNow,
        lutFmt: lutFmtNow,
        emptyVao,
        maxFoldSteps: MAX_FOLD_STEPS,
        perf: perfHooks,
        asyncCompile,
        onReady: () => {
          curVpW = 0;
          curVpH = 0;
          uvCache.valid = false;
          cuspState.visValid = false;
          if (onShadersReady) onShadersReady();
        },
      });
      cuspGL.setTuning({ velFade, dyeFade, curl: curlStrength, viscosity });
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
    dyeEpoch++;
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
        api.setDomain(d, { preserve: false, jetGrid: ctx.jetGrid });
      }
      if (lastRenderArgs) api.render(lastRenderArgs);
    }
  });

  // (whether a finger is moving the picture: src/plan-fluid.js, `movingTouchNext`, a rule with memory; the engine stores
  // its answer here as before, and the record it is handed is kept)
  const touchS = { optsObj: null, activeMovingTouch: false };
  function updateMovingTouchState(optsObj = null) {
    touchS.optsObj = optsObj; touchS.activeMovingTouch = activeMovingTouch;
    activeMovingTouch = fluidPlan.movingTouchNext(devView, touchS);
    touchS.optsObj = null;
    return activeMovingTouch;
  }

  // (whether the card's heat is watched: src/plan-fluid.js, `gpuHotWatched`, of the GL context's class; it reads nothing
  // of the record it is handed)
  const noFacts = Object.freeze({});
  const hotS = { ms: 0, qMs: 0, gpuHot: false, gpuHotCoolFrames: 0 }, hotOut = { gpuHot: false, gpuHotCoolFrames: 0 };
  function updateGpuHot() {
    if (!fluidPlan.gpuHotWatched(ctx.devGl, noFacts)) {
      gpuHot = false;
      gpuHotCoolFrames = 0;
      return gpuHot;
    }
    const gm = gpuMonitor.snapshot(false);
    const ms = gm ? (gm.gpuMs || 0) : 0;
    const qMs = gm ? (gm.gpuQueueMs || 0) : 0;
    // (the latch: src/plan-fluid.js, `gpuHotNext`, handed its last state and the two times; the engine stores the new
    // state here, as the old lines did; the two records are kept)
    hotS.ms = ms; hotS.qMs = qMs; hotS.gpuHot = gpuHot; hotS.gpuHotCoolFrames = gpuHotCoolFrames;
    fluidPlan.gpuHotNext(devView, hotS, hotOut);
    gpuHot = hotOut.gpuHot;
    gpuHotCoolFrames = hotOut.gpuHotCoolFrames;
    return gpuHot;
  }

  // (the cusps' cadence is handed devHead, the very view of the two flags it was given; the flags' own places are null)
  function readCuspCadence(optsObj = null) {
    return readCuspCadenceRaw(optsObj, readKnob, null, null, activeMovingTouch, cuspGL ? cuspGL.count() : 0, gpuHot, devHead);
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
    if (targetFbo !== null && targetFbo !== (foldSimFbo && foldSimFbo.fbo) && targetFbo !== (foldDyeFbo && foldDyeFbo.fbo)) {
      fbosClean2D = false;
    }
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

  const drsS = { dtMs: 0, emaFrameMs: 0, slowStreak: 0, fastStreak: 0, drsScale: 1 };
  const drsOut = { emaFrameMs: 0, slowStreak: 0, fastStreak: 0, drsScale: 1 };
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
      // (the machine of the engine's own scale: src/plan-fluid.js, `drsNext`, of the touch flag; the engine stores its
      // four fields here, as the old lines did inside it, and the two records are kept)
      drsS.dtMs = dtMs; drsS.emaFrameMs = emaFrameMs; drsS.slowStreak = slowStreak; drsS.fastStreak = fastStreak; drsS.drsScale = drsScale;
      fluidPlan.drsNext(devView, drsS, drsOut);
      emaFrameMs = drsOut.emaFrameMs; slowStreak = drsOut.slowStreak; fastStreak = drsOut.fastStreak; drsScale = drsOut.drsScale;
    }
    lastStepPerfNow = now;
  }

  // Persistent zero-allocation render context & scratch bags passed to fluid-gl-render.js helpers.
  const renderFrame = {
    uhpPeriod: null, foldDomain: -1, foldDue: 0, directDue: 0,
    args: null, W: 0, H: 0, wPx: 0, hPx: 0, cx: 0, cy: 0, Rpx: 0, curDpr: 1, scaleE: 1,
    chart: 'disc', uhpAngle: 0, zoom: 1, G: null, Ge: null, euclidChartId: 0, subtypeE: null,
    picToDom: null, dark: false, before: null, useBilinear: 0, tierR: 0, activeDrs: 1,
    zooming: false, resized2D: false, kindNow: 'H', useFastShutter: true, tapCap: 8,
    shut: false, nTaps: 0, shutOpen: 0, shutStep: 0, shutFrames: 0, stepBeforePx: 0, turnVal: 0, mAlphaR: 0, fastTouchShut: false, shutFilter: 0,
    bloomLevels: 3, cuspCadenceR: 'auto', baseShutScale: 1.0,
  };
  // (what the render's levers of src/plan-fluid.js read, filled before each call with what the old lines read at that
  // moment: kept, so that a frame makes nothing)
  const renderS = {
    perfGovernor: undefined, filterForced: false, args: null, rawFilterKnob: undefined, tier: 0, renderer: '',
    playOrPaintR: false, activeMovingTouch: false, mAlphaR: 0,
    childActiveNow: false, chart: 'disc', tierR: 0, wantDyeRes: 0, DYE_RES: 0,
    rawTapCap: 8, fastTouchShut: false, shut: false, kindNow: 'H', tapCap: 8,
    wPx: 0, hPx: 0, zoom: 1, travelPx: 0, nTaps: 0,
    shutOpen: 0, useFastShutter: true, currentDomain: null, useBilinear: 0,
    cuspGL: false, cuspCount: 0, lastCuspCadence: 'auto', powerVrDR: false, tabletHeavyR: false, deskHeavyR: false,
    wideTabletUhpShut: false, leastShutScale: 1.0,
  };
  const shutOut = { wideTabletUhpShut: false, shutFilter: 0 };
  const heavyOut = { tabletHeavyR: false, deskHeavyR: false };
  const renderOut = {
    uhpFold: null,
    fidelityPpt: 1.0,
    fidelityRegionPpt: null,
    fidelityCenterPpt: 1.0,
    fidelityWorstPpt: 1.0,
    fidelityChildActive: false,
    fidelityChildSpan: 0,
    bloomActive: false,
    bloomPassRef: null,
    shockActive: false,
    shockPassRef: null,
    shockPlan: null,
    shockVelFn: null,
  };
  Object.defineProperties(ctx, Object.getOwnPropertyDescriptors({
    get gl() { return gl; }, get emptyVao() { return emptyVao; },
    get wallUbo() { return wallUbo; }, get splatUbo() { return splatUbo; },
    get ready() { return ready; }, get lost() { return lost; }, get active() { return active; },
    get perfHooks() { return perfHooks; },
    get spanSplat() { return spanSplat; }, get spanPressure() { return spanPressure; },
    get spanAdvect() { return spanAdvect; },
    get hasParallelCompile() { return hasParallelCompile; },
    // A caller can override the engine's class (dev) or one frame's class (renderFrame.devNow).
    // The GL context (devGl) and sphere solver always share the class read from the card.
    // deviceView caches all three views by the same detector flags and their respective classes.
    get dev() { return devView; }, get devGl() { return deviceView(devHead, glGpuClass); },
    get currentDomain() { return currentDomain; }, get domainSeq() { return domainSeq; },
    get renderCount() { return renderCount; }, get rendersSinceDomain() { return rendersSinceDomain; },
    get isPowerVrD() { return isPowerVrD(); },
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
    get velFmt() { return velFmtNow; }, get lutFmt() { return lutFmtNow; }, get dyeFmt() { return dyeFmtNow; }, holdStep, turnFlow, turnInk, turnShow, turnLayer, turnWanted, displayDye,
    get holdClock() { return holdClock; }, get holdRate() { return holdRate === null ? undefined : holdRate; },
    get pressureFbo() { return pressureFbo; }, get divFbo() { return divFbo; }, get curlFbo() { return curlFbo; },
    get foldSimFbo() { return foldSimFbo; }, get foldDyeFbo() { return foldDyeFbo; },
    get shutSharpFbo() { return shutSharpFbo; }, get shutTmpFbo() { return shutTmpFbo; }, get shutTmpSrgb() { return shutTmpSrgb; },
    get displayUvFmt() { return displayUvFmt; }, get displayUvCuspFmt() { return displayUvCuspFmt; },
    get cuspGL() { return cuspGL; }, veil,
    get zoomGL() { return zoomGL; }, get hypZoomGL() { return hypZoomGL; }, get sphereZoomGL() { return sphereZoomGL; },
    get bakeFoldP() { return bakeFoldP; },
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
    get peekBakeDisplayUvP() { return bakeDisplayUvP; },
    get peekDisplayCachedHP() { return displayCachedHP; },
    get peekFlowFluidHP() { return flowFluidHP; },
    get peekDisplayEP() { return displayEP; },
    get peekBloomSceneFbo() { return bloomPass && typeof bloomPass.sceneFbo === 'function' ? bloomPass.sceneFbo() : null; },
    mark2DFbosDirty() { fbosClean2D = false; },
    stageCorePending,
    setVp(w, h) { curVpW = w; curVpH = h; },
    syncViewport(w, h) { if (curVpW !== w || curVpH !== h) { gl.viewport(0, 0, w, h); curVpW = w; curVpH = h; } },
    setLastWritten(fbo, isFloat) { ctx.lastWrittenFbo = fbo; ctx.lastWrittenIsFloat = isFloat; },
    setPassState, blit, finishFluidGl, readKnob, readCuspCadence, updateMovingTouchState,
    updateGpuHot, updateDrs, wake,
    decayEnergy(dt) { energy *= Math.pow(0.995, dt * 60.0); if (energy < 0.01) energy = 0; },
    modeOfDomain, domainBox, shownDye, setDomainModeUniforms, createFbo, acquireUvCacheFbo,
    ensure2DResources, ensureSphereGL, ensureSphereZoomGL, ensureZoomGL, ensureHypZoomGL, ensureBloomPass, ensureShockPass,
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
    isShadersReady: () => isKindShadersReady(),
    isCompiling: () => isCompilingNow(),
    isActive: () => active && ready && !lost,
    setPerf: bindPerf,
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
    setDomain(domain, { preserve = false, remapM = null, burst = true, chart: domainChart, jetGrid = null } = {}) {
      if (!domain) return;
      // A sphere or an already compiled geometry can be accepted while a
      // previous batch is still linking. Only the newest request may replay.
      pendingDomain = null;
      ctx.jetGrid = jetGrid;
      ctx.jetRadius = 0;
      if (domainChart) lastRenderChart = domainChart;
      if (!ready || lost) {
        pendingDomain = { domain, opts: { preserve, remapM, burst, chart: domainChart, jetGrid } };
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
        if (!ensure2DResources(domain.kind) || (asyncCompile && !ensureKindProgramsAsync(domain.kind))) {
          pendingDomain = { domain, opts: { preserve: resources2DReady ? preserve : false, remapM, burst, chart: domainChart, jetGrid } };
          currentDomain = domain;
          syncDomainCache(domain);
          return;
        }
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
        // (src/plan-fluid.js, `sphereLowTier`: both knobs read and handed in, as reading a knob does nothing)
        const lowTier = fluidPlan.sphereLowTier(devView, { stepRateKnob: readKnob('fluid.stepRate'), displayFilterKnob: readKnob('fluid.displayFilter') });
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
      // A deferred swipe step can share the queue with the next one. Reserve
      // both complete source sets, including wells and up to 50 timed brush
      // returns per step plus the hand. The GPU consumes them in small batches.
      if (splatQueue.length >= 64) {
        const tc = currentDomain?.tc;
        const packets = Math.max(currentDomain?.jetPacketsPerStep || 0, tc?.jetPacketsPerStep || 0);
        const limit = packets ? 2 * (packets + 64)
          : splatQueue[0].isBrush && tc?.m > 1 ? 160 : 64;
        if (splatQueue.length >= limit) splatQueue.shift();
      }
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

    step: (dtSec = 1 / 60, stepOpts = null) => (asyncCompile && !isKindShadersReady() ? false : stepFluidFrame(ctx, dtSec, stepOpts)),

    /** "Time + Color", the hand on the flow (fluid-hold-gl.js): the jets' clock, which the period is counted on. */
    setHoldClock(t) { if (Number.isFinite(t)) holdClock = t; },
    /** How strongly the hand pulls (a second⁻¹; 0: not at all; null: as it opens). Gives the strength. */
    setHold(k) { holdRate = k === null || k === undefined ? null : Math.max(0, Math.min(4, Number(k) || 0)); return holdGL ? holdGL.setRate(holdRate) : (holdRate === null ? HOLD_RATE_DEFAULT : holdRate); },
    /**
     * "Time + Color" with a time reversal, the film run backwards (fluid-turn-gl.js): whether the film is kept at all
     * (`on`: it is not until it is asked for, and its pictures are let go when it is asked for no longer), the jets'
     * clock at the end of the step that follows, how much of the film is shown (0: the fluid's own everywhere, while
     * the film is kept), whether the other half of the copies is the one shown backwards, and the nozzles' radius,
     * by which the zone at the seam is sized (tc-turn.js, TURN_ZONE). Only what is given is changed.
     */
    setTurn({ on, clock, gain, flip, band, nozzle } = {}) {
      if (on !== undefined) {
        turnOn = !!on;
        if (!turnOn && turnGL) { turnGL.dispose(); turnGL = null; turnPicture = null; }
      }
      if (Number.isFinite(clock)) turnClock = clock;
      if (Number.isFinite(gain)) turnGain = Math.max(0, Math.min(1, gain));
      if (flip !== undefined) turnFlip = flip ? 1 : 0;
      if (Number.isFinite(nozzle) && nozzle >= 0) turnNozzle = nozzle;
      if (band && turnGL) turnGL.setBand(band);
    },
    /**
     * What the film is doing: { on (the piece asks for it and the engine can), ready (a period of it is kept), covered,
     * need, kept, slots, gain, flip, bytes, problem, touch }. `touch`: the film is sized for a device under a finger
     * (fluid-turn-gl.js, turnInkRes); the loop gives its solve that device's pace by the same word, and asks no
     * device of its own.
     */
    turnStats() {
      const want = turnOn && !!(currentDomain && currentDomain.tc && currentDomain.tc.turns), can = turnOn && !!turnFor(currentDomain);
      const touch = !!(ctx.dev && ctx.dev.isTouch);
      const none = { on: false, ready: false, covered: 0, need: 0, kept: 0, slots: 0, gain: turnGain, flip: turnFlip, bytes: 0, problem: '', stuck: false };
      return turnGL && can ? { ...turnGL.stats(), want, can, touch } : { ...none, want, can, touch };
    },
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
      if (psoWarmJob && currentDomain.kind === 'H') return false;
      // (a frame drawn again, after a resize or a context that came back, is drawn sharp: its shutter is not kept)
      lastRenderArgs = args.before ? { ...args, before: null, open: 0, taps: 0, exposed: 0, shutter: 0 } : args;
      const { W, H, dpr = 1, chart = 'disc', uhpAngle = 0, picToDom = null, dark = false, before = null, open = 0, taps = 0, exposed = 0, shutter = 0 } = args;
      if (!(W > 0) || !(H > 0)) return false;

      if (perfHooks) perfHooks.startSpan(spanRender);
      gpuMonitor.beginGpuFrameCounters();
      try {
        const rawFilterKnob = knobsGetter ? knobsGetter('fluid.displayFilter') : undefined;
        const filterDef = knobDefs()['fluid.displayFilter'];
        const filterForced = Boolean(args.displayFilter || (filterDef && filterDef.isForced));
        const tierR = Number.isFinite(args.tier) ? Math.max(0, Math.round(args.tier)) : 0;
        lastRenderTier = tierR;
        // (the frame's own view, under the frame's class (the render's own where it names one, else the engine's): what
        // the render's levers are handed. It is the very object the frame's record gets further down, with its class,
        // made here because the record holds the last render's until then)
        const devNow = withClass(devView, args.gpuClass);
        // (the display filter at rest: src/plan-fluid.js, `keepSharp`; the flag read first, as before)
        renderS.perfGovernor = flag('perf.governor'); renderS.filterForced = filterForced;
        renderS.args = args; renderS.rawFilterKnob = rawFilterKnob;
        const useBilinear = fluidPlan.keepSharp(devNow, renderS);
        const kDrs = Number.isFinite(args.drsScale)
          ? args.drsScale
          : (knobsGetter ? knobsGetter('fluid.drsScaleOverride') : undefined);
        const activeDrs = Number.isFinite(kDrs) && kDrs > 0 ? kDrs : drsScale;
        const rendererArg = args.renderer || glRenderer;
        // (the picture's budget: src/plan-fluid.js, `maxRenderArea`, beside the function this line called)
        renderS.tier = tierR; renderS.renderer = rendererArg;
        const maxArea = fluidPlan.maxRenderArea(devNow, renderS);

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
        const G = chartGeom(chart, W, H, uhpAngle, zoom, args.fitW || W, 0, 0, currentDomain.kind === 'H' ? args.deep || null : null);
        if (args.cx !== undefined) G.cx = args.cx;
        if (args.cy !== undefined) G.cy = args.cy;
        if (args.Rpx !== undefined) G.Rpx = args.Rpx;
        const cx = G.cx;
        const cy = G.cy;
        const Rpx = G.Rpx;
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
              ringPeriod: ringPeriodOf(currentDomain),
              fitW: args.fitW || W,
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
        // (a tablet in fast motion: src/plan-fluid.js, `fastTouchShut`, of the engine's first view and the motion)
        renderS.playOrPaintR = playOrPaintR; renderS.activeMovingTouch = activeMovingTouch; renderS.mAlphaR = mAlphaR;
        const fastTouchShut = fluidPlan.fastTouchShut(devView, renderS);
        const deferGridResizeMotion = zooming || (rendersSinceDomain > 0 && (activeMovingTouch || mAlphaR > 0.15));
        let resized2D = false;
        if (currentDomain.kind !== 'S' && (!ensure2DResources(currentDomain.kind) || (asyncCompile && !ensureKindProgramsAsync(currentDomain.kind)))) return false;
        setPassState();
        if (currentDomain.kind !== 'S' && !args.paused && !deferGridResizeMotion) {
          const prevSim = SIM_RES;
          const prevDye = DYE_RES;
          const wantSimRes = wantAdaptiveSimRes(currentDomain, chart);
          let wantDyeRes = wantAdaptiveDyeRes(currentDomain, chart, zoom, tierR, dyeOnlyR);
          const childActiveNow = !!(
            (currentDomain.kind === 'H' && hypZoomGL && hypZoomGL.isActive() && hypZoomGL.blendWeight() > 0.15)
            || (currentDomain.kind === 'E' && zoomGL && zoomGL.isActive() && zoomGL.blendWeight() > 0.15)
          );
          // (the ink grid while a zoom window is shown: src/plan-fluid.js, `dyeResUnderChild`)
          renderS.childActiveNow = childActiveNow; renderS.chart = chart; renderS.tierR = tierR;
          renderS.wantDyeRes = wantDyeRes; renderS.DYE_RES = DYE_RES;
          if (!(currentDomain.kind === 'H' && (chart === 'uhp' || currentDomain.tc?.N >= 2) && wantDyeRes > DYE_RES)) {
            wantDyeRes = fluidPlan.dyeResUnderChild(devView, renderS);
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
        // `shutter` is the motion setting in frames, by which a fast frame's exposure gets its soft end (exposure.js,
        // softEndOf in fluid-gl-render.js): a caller that names none gets the even step.
        const kindNow = currentDomain.kind;
        const useFastShutter = !!flag('fluid.fastShutter');
        const kShutterTaps = knobsGetter ? knobsGetter('fluid.shutterTaps') : undefined;
        const rawTapCap = Number.isFinite(kShutterTaps) ? Math.max(0, Math.min(8, Math.round(kShutterTaps))) : 8;
        // (the most exposures: src/plan-fluid.js, `shutterTapCap`)
        renderS.rawTapCap = rawTapCap; renderS.fastTouchShut = fastTouchShut;
        const tapCap = fluidPlan.shutterTapCap(devView, renderS);
        const shut = !!(tapCap >= 2 && before && open > 0 && taps > 1 && picToDom
          && ((kindNow === 'E' && picToDom.Vi && (before.Vi || before.riemannView))
            || (kindNow === 'S' && before.view && picToDom.view)
            || (kindNow === 'H' && before.M && picToDom.M)));
        let nTaps = shut ? Math.max(2, Math.min(tapCap, Math.round(taps))) : 0;
        const shutOpen = shut ? Math.min(3, open) : 0;
        const shutStep = shut ? (exposed > 0 ? Math.min(1, exposed) : shutterStepOf(shutOpen)) : 0;
        // (whether a sphere's turn may add exposures: src/plan-fluid.js, `sphereTapsOn`; the turn is measured behind it)
        renderS.shut = shut; renderS.kindNow = kindNow; renderS.tapCap = tapCap;
        if (fluidPlan.sphereTapsOn(devView, renderS)) {
          const V = picToDom.view, B = before.view;
          const tr = V[0] * B[0] + V[1] * B[1] + V[2] * B[2] + V[3] * B[3] + V[4] * B[4] + V[5] * B[5] + V[6] * B[6] + V[7] * B[7] + V[8] * B[8];
          const ang = Math.acos(Math.max(-1, Math.min(1, 0.5 * (tr - 1))));
          let travelPx = ang * Rpx * shutOpen;
          if (before.zoomLogDelta) {
            travelPx += radialTravelPx(before.zoomLogDelta, isSphereDiscChart(chart) ? Rpx : Infinity, cx, cy, W, H) * shutOpen;
          }
          // (the exposures the turn adds: src/plan-fluid.js, `sphereTaps`)
          renderS.wPx = wPx; renderS.hPx = hPx; renderS.zoom = zoom; renderS.travelPx = travelPx; renderS.nTaps = nTaps;
          nTaps = fluidPlan.sphereTaps(devView, renderS);
        }
        // (the step of the frame drawn before: none after rest, which is a frame drawn sharp, or no frame for as long as
        //  the pane's own shutter takes for rest, chain-gl.js stepBefore)
        const drawnAt = typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now();
        renderFrame.stepBeforePx = drawnAt - ctx.stepNowAt <= 6.5 * 1000 / 60 ? ctx.stepNowPx : 0;
        // The soft end looks back along this step. A pinch reversal, pivot jump, or a
        // transition between zoom and pan cannot extend into the old path. A pivot that
        // two fingers carry along a little each frame can (exposure.js, zoomPivotHolds).
        const stepZoom = shut ? before.zoomLogDelta || 0 : 0;
        const stepPivotX = stepZoom ? cx - (before.zoomOffsetX || 0) : 0;
        const stepPivotY = stepZoom ? cy - (before.zoomOffsetY || 0) : 0;
        if ((stepZoom || ctx.stepZoomDelta)
            && (stepZoom * ctx.stepZoomDelta <= 0
              || !zoomPivotHolds(stepPivotX - ctx.stepZoomPivotX, stepPivotY - ctx.stepZoomPivotY, stepZoom))) {
          renderFrame.stepBeforePx = 0;
        }
        ctx.stepZoomDelta = stepZoom;
        ctx.stepZoomPivotX = stepPivotX;
        ctx.stepZoomPivotY = stepPivotY;
        renderFrame.shutFrames = shut && shutter > 0 ? shutter : 0;
        ctx.stepNowPx = 0;
        ctx.stepNowAt = drawnAt;
        const turnVal = shut ? (shutTurn = (shutTurn + 1) % 64) : 0;
        renderCount++;
        rendersSinceDomain++;
        if (shut) shutCount++;
        lastShut = shut ? { taps: nTaps, open: shutOpen } : null;
        ctx.lastFlowTaps = null;
        // (the filter under the shutter: src/plan-fluid.js, `shutterFilter`, of the frame's view; two values)
        renderS.tierR = tierR; renderS.activeMovingTouch = activeMovingTouch; renderS.mAlphaR = mAlphaR; renderS.nTaps = nTaps;
        renderS.shutOpen = shutOpen; renderS.wPx = wPx; renderS.hPx = hPx; renderS.kindNow = kindNow; renderS.shut = shut;
        renderS.useFastShutter = useFastShutter; renderS.currentDomain = currentDomain; renderS.chart = chart; renderS.useBilinear = useBilinear;
        fluidPlan.shutterFilter(devNow, renderS, shutOut);
        const wideTabletUhpShut = shutOut.wideTabletUhpShut;
        const shutFilter = shutOut.shutFilter;
        // (the heavy frames: src/plan-fluid.js, `bloomHeavy`, of the frame's view; two values. The cusps' count is read
        // at every call, as reading it does nothing)
        renderS.cuspGL = !!cuspGL; renderS.cuspCount = cuspGL ? cuspGL.count() : 0; renderS.lastCuspCadence = ctx.lastCuspCadence;
        renderS.currentDomain = currentDomain; renderS.tierR = tierR; renderS.wPx = wPx; renderS.hPx = hPx;
        fluidPlan.bloomHeavy(devNow, renderS, heavyOut);
        const tabletHeavyR = heavyOut.tabletHeavyR;
        const deskHeavyR = heavyOut.deskHeavyR;
        const powerVrDR = isPowerVrD(rendererArg);
        // (the bloom's levels, and why it keeps its light: src/plan-fluid.js, `bloomLevels`, of the frame's view)
        renderS.tierR = tierR; renderS.wPx = wPx; renderS.hPx = hPx; renderS.powerVrDR = powerVrDR;
        renderS.tabletHeavyR = tabletHeavyR; renderS.deskHeavyR = deskHeavyR;
        let bloomLevels = args.overlay ? 0 : fluidPlan.bloomLevels(devNow, renderS);
        const cuspCadenceR = readCuspCadence(args);
        ctx.lastCuspCadence = cuspCadenceR;
        const baseShutScale = 1.0;
        // (the least size of a moving picture of the hyperbolic plane, and why: src/plan-fluid.js, `movingLeastNext`, a
        // rule with memory of the frame's view; the engine stores its answer here, as before)
        renderS.currentDomain = currentDomain; renderS.shut = shut; renderS.wideTabletUhpShut = wideTabletUhpShut;
        renderS.activeMovingTouch = activeMovingTouch; renderS.mAlphaR = mAlphaR; renderS.tierR = tierR;
        renderS.wPx = wPx; renderS.hPx = hPx; renderS.leastShutScale = leastShutScale;
        leastShutScale = fluidPlan.movingLeastNext(devNow, renderS);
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
        renderFrame.devNow = devNow;
        renderFrame.activeDrs = activeDrs;
        renderFrame.zooming = zooming;
        renderFrame.playing = !!args.playing;
        renderFrame.painting = !!args.painting;
        renderS.args = args;
        renderFrame.movingTouch = fluidPlan.frameMovingTouch(devView, renderS);
        renderFrame.resized2D = resized2D; renderFrame.kindNow = kindNow;
        renderFrame.useFastShutter = useFastShutter; renderFrame.tapCap = tapCap;
        renderFrame.shut = shut; renderFrame.nTaps = nTaps; renderFrame.shutOpen = shutOpen; renderFrame.shutStep = shutStep;
        renderFrame.turnVal = turnVal; renderFrame.mAlphaR = mAlphaR; renderFrame.fastTouchShut = fastTouchShut;
        renderFrame.shutFilter = shutFilter; renderFrame.bloomLevels = bloomLevels;
        renderFrame.overlay = !!args.overlay;
        renderFrame.cuspCadenceR = cuspCadenceR; renderFrame.baseShutScale = baseShutScale; renderFrame.leastShutScale = leastShutScale;
        if (kindNow !== 'H' || G?.chartId !== 1) renderFrame.foldDomain = -1;
        if (kindNow === 'S') return renderSphericalBranch(ctx, renderFrame);

        renderOut.fidelityPpt = renderOut.fidelityCenterPpt = renderOut.fidelityWorstPpt = 1.0;
        renderOut.fidelityRegionPpt = null;
        renderOut.uhpFold = null;
        renderOut.fidelityChildActive = false; renderOut.fidelityChildSpan = 0;
        renderOut.bloomActive = false; renderOut.bloomPassRef = null;
        renderOut.shockActive = false; renderOut.shockPassRef = null;
        renderOut.shockPlan = null; renderOut.shockVelFn = null;
        if (!args.paused && currentDomain.kind === 'H' && hypZoomGL && ctx.devGl.isPhone && (hypZoomGL.dyeRes > 768) !== (chart === 'uhp')) {
          ensureHypZoomGL();
        }
        if (kindNow === 'E') renderEuclideanBranch(ctx, renderFrame, renderOut);
        else renderHyperbolicBranch(ctx, renderFrame, renderOut);
        const drawn = finishTwoDRender(ctx, renderFrame, renderOut);
        if (drawn) {
          ctx.lastFidelityMetrics.regionPpt = renderOut.fidelityRegionPpt;
          if (renderOut.uhpFold) ctx.lastFidelityMetrics.uhpFold = renderOut.uhpFold;
        }
        return drawn;
      } finally {
        gpuMonitor.snapshot(true);
        if (!(args && args.seeding)) updateGpuHot();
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
    // The main solver grid before camera motion, child blending and bloom.
    getTcDye: () => ready && !lost && dyeFbo?.read?.tex && currentDomain?.tc?.hold && currentDomain.kind !== 'S'
      ? { tex: dyeFbo.read.tex, domain: currentDomain, clock: holdClock, epoch: dyeEpoch } : null,
    getGlContext: () => (ready && !lost && gl ? { gl, emptyVao } : null),
    consumeTransitions: () => (pendingTransitions.length ? pendingTransitions.splice(0, pendingTransitions.length) : []),
    // Read only after a successful render. A requested shutter can fail
    // the tap budget or geometry checks. Avoid copying stats on every draw.
    wasShut: () => !!lastShut,
    getMotionStats,
    stats: () => makeStats(sparks.getStats(currentDomain)),
  };

  return api;
}
