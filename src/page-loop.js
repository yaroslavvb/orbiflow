// page-loop.js — Coordinated frame loop stages, camera accumulators, LOD/DRS governor, and 2D/3D draw orchestration.

import { loop, request, later } from './loop.js';
import { isRadialChart } from './radial-chart.js';
import { perf } from './perf.js';
import { flag } from './flags.js';
import { encode, cutsOf, badDiagram, sigText } from './model.js';
import { scene, ribOf, protoStats as sceneStats } from './pattern.js';
import { rippleStep } from './prints.js';
import { weave } from './weave.js';
import { fixedEuclidFigures, commasSphere, CORNER_SIZE, usesRimsFor } from './commas.js';
import { pose, capOf, retarget, mix } from './figure.js';
import { wrapPeirceDelta, isSphereDiscChart } from './sphere-chart.js';
import { euclidSubtype } from './euclid-chart.js';
import { straightRim } from './chart.js';
import { I3 } from './hyp.js';
import { keyOf, areaOfState } from './tree.js';
import { genLog, genIsZero, psuMaxTravel, buildPlaneLattice, eI, eMul, eLog, eIsId } from './vendor/motion/motion-60hz.js';
import { psuI, psuMul, psuInv } from './vendor/psu.js';
import { rampedMotion } from './chain-gl-geom.js';
import { modelOf } from './flat.js';
import { createTorusPrint } from './torus-print.js';
import { modelOfEuclid } from './euclidean.js';
import { sceneSphere } from './sphere.js';
import { sphereDeltaOmega } from './sphere-gl.js';
import { markUnits, isRingOrder } from './marks.js';
import { isMotif, usesScrollLayout } from './motifs.js';
import { geoWorker, serializeModel } from './geo-worker-client.js';
import { rimsMapToCollar } from './page-scene.js';
import { createEdgeBandProbe, leadingEdgeOfMotion } from './edge-color-band.js';
import { planeSublatticeVectors } from './plane-sublattice.js';
import { createFrameState, gate as frameGate, afterStep as frameAfterStep, drawn as frameDrawn, keep as frameKeep } from './frame-state.js';
import { ask, planCanvas, planBase, planCollar, planSphere, planSphereRest, planSphereWarm, planPhase, planPainter, planReproject, planLines, planScene, planTiler, planDraw, planFallback, planRedraw, planAnchor, planLoad, planWarm, planWarmDue, planPlayWarm, planFluidSkip } from './plan-pattern.js';

export const DRS_REST_MS = 120;
export const DRS_DWELL_MS = 260;
const NAME_REST = 180;
const NOOP_GPU = () => {};
const EMPTY_SEL = { cones: new Set(), cuts: new Set() };
const EMPTY_COMMAS = { polys: [], frames: [], size: [], usesRims: [] };
const ID = [1, 0, 0, 0, 1, 0, 0, 0, 1];
const TILER_SYNC_COSH = Math.cosh(0.12);

// Scroll layouts already keep two passes for thin edges. Forcing one on the
// hyperbolic pane still runs both, but freezes the exposure at 3 × 4 moments
// even across hundreds of pixels. Let its planner use the measured travel.
export function limitBusyMotion(motion, print) {
  if (motion.kind !== 'H' || !usesScrollLayout(print)) motion.passes = 1;
  motion.taps = 8;
}

/**
 * Unified per-frame and per-fidelity-window camera-delta accumulator.
 * Keeps `inTick` frame deltas and continuous fidelity deltas in sync from a single mutation point.
 */
export function createCameraAccumulator() {
  const mkSlot = () => ({
    H: psuI(),
    E: eI(),
    prevSphereView: null,
    prevPeircePan: null,
    prevRiemannView: null,
    slideDelta: 0,
    zoomLogDelta: 0, zoomDx: 0, zoomDy: 0,
  });
  const frame = mkSlot();
  const fid = mkSlot();
  let pendingSlideDelta = 0, pendingPan = false;

  const resetSlot = (slot, snap = null) => {
    slot.H = psuI();
    slot.E = eI();
    slot.prevSphereView = snap && snap.sphereView ? snap.sphereView.slice() : null;
    slot.prevPeircePan = snap && snap.peircePan ? [snap.peircePan[0], snap.peircePan[1]] : null;
    slot.prevRiemannView = snap && snap.riemannView ? snap.riemannView.slice() : null;
    slot.slideDelta = 0;
    slot.zoomLogDelta = 0;
    slot.zoomDx = slot.zoomDy = 0;
  };

  return {
    frame,
    fid,
    // A pointer lift finishes a drag or pinch between draws. Save the
    // pose once, before any part of the final pan, zoom or turn.
    beforePan(snap) {
      if (!pendingPan) resetSlot(frame, snap);
      pendingPan = true;
    },
    addH(gS, inTick) {
      if (inTick || pendingPan) frame.H = psuMul(gS, frame.H);
      fid.H = psuMul(gS, fid.H);
    },
    addE(mat, inTick) {
      if (inTick || pendingPan) frame.E = eMul(mat, frame.E);
      fid.E = eMul(mat, fid.E);
    },
    addZoom(logDelta, dx = 0, dy = 0) {
      // The meter measures zoom independently from the displayed radii.
      frame.zoomLogDelta += logDelta;
      frame.zoomDx += dx;
      frame.zoomDy += dy;
    },
    addSlide(sd) {
      pendingSlideDelta += sd;
      fid.slideDelta += sd;
    },
    beginFrame(snap) {
      const started = pendingPan;
      if (!started) resetSlot(frame, snap);
      pendingPan = false;
      frame.slideDelta = pendingSlideDelta;
      pendingSlideDelta = 0;
      return started;
    },
    resetFidelity(snap = null) {
      resetSlot(fid, snap);
    },
    // A view that something set while nothing moved the picture (an address opened, another surface, a chart's own
    // first view) is not travel: the meter's last view follows it. Left where it was, the whole jump was charged to
    // the first frame of the next motion, as one ghost of hundreds of pixels (tools/draw-sweep.mjs found it on the
    // sphere, whose travel is measured between two views; a plane's is summed from its pans and never had it).
    atRest(snap) {
      if (pendingPan) return;
      fid.prevSphereView = snap && snap.sphereView ? snap.sphereView.slice() : null;
      fid.prevPeircePan = snap && snap.peircePan ? [snap.peircePan[0], snap.peircePan[1]] : null;
      fid.prevRiemannView = snap && snap.riemannView ? snap.riemannView.slice() : null;
    },
    resetAll() {
      resetSlot(frame, null);
      resetSlot(fid, null);
      pendingPan = false;
      pendingSlideDelta = 0;
    },
  };
}

export function createPageLoop(deps) {
  const {
    stage2,
    motionPacer,
    stage,
    disc,
    fluid,
    paneBridge,
    pane,
    playCtrl,
    sceneCtrl,
    pageFidelity,
    RGB,
    still,
    spans,
    finishChainGl,
    getPrint,
    clearProbe,
    getSphereChart,
    getPatZoom,
    getDrawing,
    getActiveTouchPtrs,
    getOmitGen,
    ensureGeoFresh,
    ensureLayoutFresh,
    ensureCommas,
    figureTheta,
    viewOf,
    activeChart,
    activeEuclidChart,
    isFrieze,
    isRosette,
    isDark,
    shown2,
    shown3,
    fluidy,
    strandy,
    woven,
    figured,
    styleOf,
    marksOn,
    cutNo,
    carvedSide,
    hint,
    movedInSight,
    flushSlide,
    stepGlide,
    stepPlay,
    paneBuild,
    panePush,
    touch,
    getTimes,
    isFeat,
    page,
  } = deps;

  // What the pattern's plan and the frame's stages ask of the page's state, each when they come to it (plan-pattern.js,
  // ask; frame-state.js): made once, so that a frame makes none.
  const getModel = () => page.view.m, getMovedAt = () => page.view.movedAt;
  const getActive = () => page.choice.active, getPv = () => page.choice.pv, isDecomposing = () => page.layout.decomposing;
  const getProbe = () => page.hand.probe, getGlide = () => page.hand.glide, getPendingSlide = () => page.hand.pendingSlide, getSlideUntil = () => page.hand.slideUntil;
  const getPhases = () => page.figure.phases;
  const getCollarFor = () => page.pane.collarFor, getCollarFast = () => page.pane.collarFast, getTagsSeeded = () => page.pane.tagsSeeded;
  const getDirty2 = () => page.pane.dirty2, getDirty3 = () => page.pane.dirty3;

  const { spanCollars, spanScene, spanWeave, spanDiscDraw, spanGl3Pose } = spans;
  const spanGl3Draw = spans.spanGl3Draw || perf.registerStage('gl3.draw');
  const spanWavesRender = spans.spanWavesRender || perf.registerStage('waves.render');
  const { meter, governor, afterFrameFidelity } = pageFidelity;
  const { wv, weaveOf, chainOf, buildSceneForCurrent } = sceneCtrl;

  const camAcc = createCameraAccumulator();
  const edgeBandProbe = createEdgeBandProbe();
  let movesAtFrameEnd = -1;

  let bareFluidRimKey = '';
  let lastFrameReproj = false;
  let lastFrameBlurred = false;
  let animatedScrollFallback = false;
  // A paused view stays fixed. For Voronoi, shorten the last actual
  // exposure over a few draws instead of sharpening every line at once.
  let playExposure = null;
  let frameDrawCount = 0;
  let blurredDrawCount = 0;
  let slideSettleFrames = 0;
  let inLodStill = false;
  let restTimer = 0;
  let govRestTimer = 0;
  let lastDrawnDark = isDark();
  let sphereCanonCache = null;
  let sphereViewSceneCache = null;
  let markUnitsFor = '';
  let markUnitsCached = null;
  let draw3First = true;

  const workerCollarCache = { key: '', fast: false, collar: null };
  let geoWorkerSeq = 0;
  geoWorker.setOnResult((res) => {
    const m = page.view.m;
    if (!res || !res.ok || !res.rims || !m || m.kind !== 'H') return;
    const print = getPrint();
    const curKey = (fluidy() && !fluid.hasDomain() ? 'chain' : print.kind) + '|' + encode(m);
    if (res.key !== curKey) return;
    const converted = rimsMapToCollar(res.rims, page.view.feats);
    workerCollarCache.key = res.key;
    workerCollarCache.fast = !!res.fast;
    workerCollarCache.collar = converted;
    if (page.pane.collarFor === curKey && page.pane.collarFast && !res.fast) {
      page.pane.collar = converted;
      page.pane.collarFor = curKey;
      page.pane.collarFast = false;
      fstate.fastCollar = false;
      if (shown2()) { page.pane.dirty2 = true; request(); }
    }
  });

  const protoStats = {
    name: 'incremental+motion-lod',
    minScale: 1,
    avgScale: 1,
    avgCones: 0,
    blurPasses: 0,
    _scaleSum: 0,
    _coneSum: 0,
    _frames: 0,
    get culledTrailing() { return sceneStats.culledTrailing || 0; },
    set culledTrailing(v) { sceneStats.culledTrailing = v; },
    get frames() { return sceneStats.frames; },
    get reusedTiles() { return sceneStats.reusedTiles; },
    get addedTiles() { return sceneStats.addedTiles; },
    get evictedTiles() { return sceneStats.evictedTiles; },
    get fullRebuilds() { return sceneStats.fullRebuilds; },
    get aheadSwaps() { return sceneStats.aheadSwaps; },
    get lastRebuildWhy() { return sceneStats.lastRebuildWhy; },
    get reuseRatio() { return sceneStats.reuseRatio; },
    reset() {
      this.minScale = 1;
      this.avgScale = 1;
      this.avgCones = 0;
      this.blurPasses = 0;
      this._scaleSum = 0;
      this._coneSum = 0;
      this._frames = 0;
      sceneStats.culledTrailing = 0;
      sceneStats.reset();
    },
  };

  const lodGov = {
    jsEma: 0,
    velEma: 0,
    ux: 1,
    uy: 0,
    hasDir: false,
    drsTier: 0,
    lod: 0,
    lastMotionAt: 0,
    lastTierChangeAt: 0,
    justRestored: false,
    timer: 0,
  };

  // (the frame's state: one record for the loop's life, its fields and where each came from in src/frame-state.js)
  const fstate = createFrameState();
  // (what each of its stages reads and asks, made once with the loop: a frame fills the values and allocates nothing)
  const gateIn = { t: 0, lastFrameBlurred: false, lastFrameReproj: false, lodGov };
  const gateAsk = { fluid, getPhases, getGlide, playCtrl, disc, getPendingSlide, fluidy, getDirty2, getDirty3, shown2, shown3, stage };
  const stepIn = { fstate, phases: null, gliding: false, swiping: false, playing: false, didMove: false, lastFrameBlurred: false, lastFrameReproj: false, lodGov };
  const stepAsk = { disc, performance, getMovedAt };
  const drawnIn = { fstate, animatedScrollFallback: false, lodGov };
  const drawnAsk = { fluid, shown2 };
  const keepIn = { fstate, t: 0, blurNow: false, lastFrameReproj: false, fluidActiveNow: false, fidRes: null };
  const keepAsk = { shown3, stage };

  const _endInfo = {
    keepGoing: false,
    flags: null,
    knobs: null,
    skip: false,
    lateKind: '',
    cause: '',
  };

  const tilerSync = { model: null, epoch: 0, r: 4.2, cam: null };
  function noteTilerSceneBuilt(rVal) {
    const m = page.view.m;
    tilerSync.model = m || null;
    tilerSync.epoch = m && m.geo ? (m.geo.camEpoch || 0) : 0;
    tilerSync.cam = m && m.geo && m.geo.cam ? m.geo.cam.slice() : null;
    if (Number.isFinite(rVal) && rVal > 0) tilerSync.r = rVal;
  }
  function tilerNeedsSync() {
    const m = page.view.m;
    if (!m || m !== tilerSync.model || m.kind !== 'H' || m.st.elementary || !m.geo || !m._tiler) return false;
    if ((m.geo.camEpoch || 0) !== tilerSync.epoch) return true;                   // (Centre too, which lets the camera go: the list is made again at rest, before the next motion wants it)
    if (!m.geo.cam) return false;
    const p = tilerSync.cam, c = m.geo.cam;
    if (!p) return true;
    return (p[8] * c[8] - p[6] * c[6] - p[7] * c[7]) > TILER_SYNC_COSH;
  }
  function scheduleTilerEpochSyncIfNeeded(chartNow) {
    if (straightRim(chartNow) || !tilerNeedsSync()) return;
    later('tiler.epochSync', () => {
      const m = page.view.m;
      if (straightRim(activeChart()) || !tilerNeedsSync()) return;
      m._tiler.update(m.geo, tilerSync.r || Math.min(4.2, sceneCtrl.sceneRadius()), null, null, {
        needM: true,
        defer: (fn) => later('scene.ahead', fn, 1.4),
      });
      tilerSync.epoch = m.geo.camEpoch || 0;
      tilerSync.cam = m.geo.cam ? m.geo.cam.slice() : null;
    }, 2.0);
  }

  function scheduleRestRedraw(delayMs, overlay = false) {
    clearTimeout(restTimer);
    restTimer = setTimeout(() => {
      restTimer = 0;
      page.pane.dirty2 = true;
      if (overlay) fluid.setOverlayDirty(true);
      request();
    }, delayMs);
  }
  function makeEmptyScene(kind) {
    return { kind, cones: [], lines: [], segs: [], glides: [], ideal: [], funnels: [], rims: [], rungs: [] };
  }
  function recordConesTiming(scNow, tStart) {
    const times = getTimes();
    times.scene = tStart === null ? 0 : performance.now() - tStart;
    times.cones = scNow.cones.length;
    perf.setCount('cones', scNow.cones.length);
  }
  function finishRestTimer(restNow, tNow, fluidOn) {
    clearTimeout(restTimer); restTimer = 0;
    if (disc.fading()) { page.pane.dirty2 = true; if (fluidOn) fluid.setOverlayDirty(true); request(); }
    else if (!restNow) scheduleRestRedraw(Math.max(16, NAME_REST - (tNow - page.view.movedAt)) + 8, fluidOn);
  }

  function scheduleGovRest() {
    clearTimeout(govRestTimer);
    govRestTimer = setTimeout(() => {
      govRestTimer = 0;
      if (!page.view.m || page.figure.phases.length > 0 || !!page.hand.glide || !!playCtrl.getPlay() || disc.moving() || disc.holding()) return;
      governor.noteRest(performance.now());
    }, 680);
  }

  function resetLodGov({ redraw = false } = {}) {
    const needRedraw = lodGov.drsTier > 0 || lodGov.lod > 0;
    if (needRedraw || lodGov.velEma > 0 || lodGov.jsEma > 0) {
      lodGov.drsTier = 0;
      lodGov.lod = 0;
      lodGov.velEma = 0;
      lodGov.jsEma = 0;
      lodGov.lastTierChangeAt = performance.now();
      if (needRedraw) lodGov.justRestored = true;
      if (needRedraw && redraw) {
        page.pane.dirty2 = true;
        request();
      }
    }
    clearTimeout(lodGov.timer);
    lodGov.timer = 0;
    return needRedraw;
  }

  function stepLodDrsTier(t, lockDesktopDrs, holding, skipVelDrop = false) {
    const cur = lodGov.drsTier;
    let want = 0;
    if (lodGov.jsEma > 13.5 || (!lockDesktopDrs && !skipVelDrop && lodGov.velEma >= 0.65)) want = 2;
    else if (lodGov.jsEma > 10.5 || (!lockDesktopDrs && !skipVelDrop && lodGov.velEma >= 0.25)) want = 1;
    if (want === cur) return cur;
    if (want > cur) {
      if (cur === 0 || t - lodGov.lastTierChangeAt >= DRS_DWELL_MS) {
        lodGov.drsTier = want;
        lodGov.lastTierChangeAt = t;
      }
      return lodGov.drsTier;
    }
    // Keep tier held while pointer is down so touch-drag beat aliasing never thrashes down/up mid-drag.
    if (holding) return cur;
    if (t - lodGov.lastTierChangeAt < DRS_DWELL_MS) return cur;
    if (cur === 2) {
      const dropFrom2 = lodGov.jsEma < 11.5 && (lockDesktopDrs || skipVelDrop || lodGov.velEma < 0.42);
      if (!dropFrom2) return cur;
      lodGov.drsTier = want === 0 && lodGov.jsEma < 8.5 && (lockDesktopDrs || skipVelDrop || lodGov.velEma < 0.14) ? 0 : 1;
      lodGov.lastTierChangeAt = t;
      return lodGov.drsTier;
    }
    if (lodGov.jsEma < 8.5 && (lockDesktopDrs || skipVelDrop || lodGov.velEma < 0.14)) {
      lodGov.drsTier = 0;
      lodGov.lastTierChangeAt = t;
    }
    return lodGov.drsTier;
  }

  function scheduleDrsSnap() {
    clearTimeout(lodGov.timer);
    lodGov.timer = setTimeout(() => {
      lodGov.timer = 0;
      resetLodGov({ redraw: true });
    }, DRS_REST_MS);
  }

  function fluidHasStructuralOverlay() {
    const m = page.view.m;
    if (!m || m.kind === 'B') return true;
    if (m.kind === 'H') {
      if (m.st.elementary || (m.st.F || 0) > 0 || (m.st.halfFunnels || 0) > 0) return true;
      if (cutsOf(m).some((c) => c.arc !== undefined)) return true;
      return false;
    }
    // On flat surfaces the band tint, mirror lines and glides all belong to the
    // marks layer. With it hidden there is no camera-dependent overlay to rebuild.
    if (m.kind === 'E') return marksOn() && !!(m.euclid && m.st && (m.st.frieze || m.st.rosette));
    return false;
  }

  function modelHasDrawableMarks(m, feats) {
    if (!m || m.kind !== 'H') return true;
    if (m.st && (m.st.mirrorDouble || (m.st.corners && m.st.corners.length > 0))) return true;
    if (cutsOf(m).some((c) => c.o !== undefined || c.mir !== undefined || c.cross !== undefined || c.arc !== undefined || c.crown !== undefined || c.halfFunnel !== undefined)) return true;
    return feats.some((f) => f && f.kind !== 'port');
  }

  function isFluidBare() {
    const m = page.view.m;
    return !!(
      fluidy() &&
      fluid &&
      fluid.hasDomain() &&
      fluid.isActive() &&
      m &&
      m.kind !== 'B' &&
      (!marksOn() || !modelHasDrawableMarks(m, page.view.feats)) &&
      !page.layout.decomposing &&
      page.choice.sel.length === 0 &&
      page.choice.active === null &&
      !page.choice.pv &&
      !page.hand.probe &&
      !disc.fading() &&
      !fluidHasStructuralOverlay()
    );
  }

  function bareFluidRimKeyFor() {
    const m = page.view.m;
    const box = disc.rect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const chartNow = torusPrint?.chart() || activeChart();
    const patZoom = getPatZoom();
    const noRim = !m || m.kind === 'B'
      || (m.kind === 'E' && chartNow !== 'proj' && chartNow !== 'riemann')
      || (m.kind === 'S' && !isSphereDiscChart(chartNow));
    const cx = typeof disc.cx === 'function' ? disc.cx() : box.width * 0.5;
    const cy = typeof disc.cy === 'function' ? disc.cy() : box.height * 0.5;
    const deepNow = typeof disc.deep === 'function' ? disc.deep() : null;
    let zoomKey = deepNow ? `d${deepNow.mode}_${deepNow.logZ.toFixed(4)}_${deepNow.h0Px.toFixed(1)}_${deepNow.nx.toFixed(4)}_${deepNow.ny.toFixed(4)}` : patZoom.toFixed(4);
    let posKey = '';
    if (noRim) {
      zoomKey = 'norim';
    } else if (!deepNow && ((m.kind === 'H' && (chartNow === 'disc' || chartNow === 'klein' || isRadialChart(chartNow))) || (m.kind === 'S' && isSphereDiscChart(chartNow)))) {
      const rpx = typeof disc.Rpx === 'function' ? disc.Rpx() : 0;
      const cornerR = Math.hypot(Math.max(cx, box.width - cx), Math.max(cy, box.height - cy)) + 2;
      if (rpx > cornerR) zoomKey = 'offscreen';
      else posKey = `|${cx.toFixed(1)}|${cy.toFixed(1)}`;
    } else if (m.kind === 'E' && (chartNow === 'proj' || chartNow === 'riemann')) {
      posKey = `|${cx.toFixed(1)}|${cy.toFixed(1)}`;
    }
    return `${m.kind}|${chartNow}|${page.view.uhpAngle}|${zoomKey}${posKey}|${isDark() ? 1 : 0}|${marksOn() ? 1 : 0}|${Math.round(box.width)}|${Math.round(box.height)}|${dpr}`;
  }

  function snapshotCamera() {
    const m = page.view.m;
    const ec = m && m.kind === 'E' ? activeEuclidChart() : '';
    return {
      sphereView: m && m.kind === 'S' && m.st && m.st.view ? m.st.view : null,
      peircePan: m && m.kind === 'S' && getSphereChart() === 'peirce' && m.st && m.st.peircePan ? m.st.peircePan : null,
      riemannView: m && m.kind === 'E' && ec === 'riemann' ? page.view.riemannView : null,
    };
  }

  function draw2BareFluid() {
    ensureGeoFresh();
    const m = page.view.m;
    const times = getTimes();
    const chartKind = page.view.chartKind;
    const sphereChart = getSphereChart();
    const uhpAngle = page.view.uhpAngle;
    const riemannView = page.view.riemannView;
    const patZoom = getPatZoom();
    const feats = page.view.feats;
    disc.kind = m.kind;
    const subE = m.kind === 'E' ? (euclidSubtype(m) || 'wallpaper') : null;
    if (subE && disc.setEuclidSubtype) disc.setEuclidSubtype(subE);
    disc.setChart(torusPrint?.chart() || activeChart(), torusPrint?.chart() ? 0 : uhpAngle);
    lastDrawnDark = isDark();
    if (m.kind === 'S') disc.setPeircePan(m.st.peircePan);
    if (m.kind === 'E') {
      if (disc.setRiemannView) disc.setRiemannView(riemannView);
    }
    const rimKey = bareFluidRimKeyFor();
    times.collars = 0;
    times.scene = 0;
    times.weave = 0;
    page.pane.scStale = true;
    if (bareFluidRimKey === rimKey) {
      times.paint = 0;
      return;
    }
    const t2 = performance.now();
    const emptySc = makeEmptyScene(m.kind);
    perf.startSpan(spanDiscDraw);
    try {
      if (m.kind === 'S') {
        disc.draw({
          kind: 'S', sphereChart, peircePan: m.st.peircePan, scene: emptySc, sphereView: m.st.view, sphereCommas: null, sphereWeave: null,
          woven: false, collar: [], colors: feats.map((x) => x.color),
          orders: feats.map(() => 0), sel: EMPTY_SEL,
          names: feats.map(() => null), dark: isDark(), fluid: true, marks: marksOn(), zoom: patZoom,
        });
      } else {
        disc.draw({
          kind: m.kind, chart: torusPrint?.chart() || activeChart(), uhpAngle: torusPrint?.chart() ? 0 : uhpAngle,
          euclidSubtype: subE, riemannView, cellScale: disc.cellScale,
          scene: emptySc, weave: null, woven: false,
          collar: [], levelGap: 0, commas: EMPTY_COMMAS,
          colors: [], orders: [], markUnit: null, sel: EMPTY_SEL,
          mark: null, preview: null, names: [], rest: true, dark: isDark(), over: false,
          cutInk: page.pane.cutInkCached, motion: null, lod: 0, drsTier: 0, fluid: true,
          fluidOverlaySkip: false, marks: marksOn(), zoom: patZoom,
        });
      }
    } finally {
      perf.endSpan(spanDiscDraw, finishChainGl);
    }
    bareFluidRimKey = rimKey;
    times.paint = performance.now() - t2;
  }

  // A scene list can contain rear-facing or culled marks. Only a fresh
  // painter can say whether this frame issued mark draw commands.
  function onGeneratorDraw(drawn, exposed = false, line = null) {
    fstate.generatorDraw = drawn ? (exposed ? 'exposed' : 'sharp') : 'empty';
    fstate.generatorLine = drawn ? line : null;
  }

  function draw2(preRaw = null, motion = null, allowOnlyLines = false) {
    // A frame of the pattern. What it is drawn by, from what scene, with what over it, and what is warmed after it, is
    // the plan's to say (plan-pattern.js): draw2 gathers what the page knows, asks, and carries the answer out. It
    // builds and it draws; it holds no condition that chooses.
    bareFluidRimKey = '';
    page.pane.scStale = false;
    ensureGeoFresh();
    const m = page.view.m;
    const feats = page.view.feats;
    const featAt = page.view.featAt;
    const print = getPrint();
    const sel = page.choice.sel;
    const active = page.choice.active;
    const pv = page.choice.pv;
    const probe = page.hand.probe;
    const moves = page.view.moves;
    const movedAt = page.view.movedAt;
    const slideUntil = page.hand.slideUntil;
    const pendingSlide = page.hand.pendingSlide;
    const glide = page.hand.glide;
    const chartKind = page.view.chartKind;
    const sphereChart = getSphereChart();
    const uhpAngle = page.view.uhpAngle;
    const riemannView = page.view.riemannView;
    const patZoom = getPatZoom();
    const decomposing = page.layout.decomposing;
    const times = getTimes();

    // What the plan asks of the pane and of Play on its way: each when the plan comes to it, and only then.
    const moving = () => disc.moving(), holding = () => disc.holding(), play = () => playCtrl.getPlay();
    const fading = () => disc.fading(), canReproject = () => disc.canReprojectGL && disc.canReprojectGL();

    const scrollLayout = usesScrollLayout(print.kind), fluidyPrint = fluidy();
    const fluidOn = ask(planCanvas({ fluidy: fluidyPrint, scrollLayout }), { fluidDomain: () => fluid.hasDomain() }).fluidOn;
    const encKey = encode(m), t0 = performance.now();
    const figuredPrint = figured(print.kind);
    const base = planBase({ kind: m.kind, print: print.kind, fluidy: fluidyPrint, strandy: strandy(), figured: figuredPrint, fluidOn, inLodStill, now: t0, slideUntil });
    const { wantCollar, outlineStrands, fastCollar, sliding } = base;
    const key = base.collarOf + '|' + encKey;
    fstate.fastCollar = Boolean(fastCollar);
    fstate.inLodStill = Boolean(inLodStill);
    if (base.world === 'bad') {
      disc.kind = 'B';
      const badSc = { kind: 'B', cones: [], lines: [] };
      page.pane.sc = badSc;
      perf.startSpan(spanDiscDraw);
      try {
        disc.draw({ kind: 'B', bad: badDiagram(m.st), scene: badSc, collar: [], colors: feats.map((x) => x.color), names: [], dark: isDark(), zoom: patZoom });
      } finally {
        perf.endSpan(spanDiscDraw, finishChainGl);
      }
      return;
    }
    const collarPlan = ask(planCollar(base, { key, worker: workerCollarCache, sliderWorker: flag('slider.worker') }), { collarFor: getCollarFor, collarFast: getCollarFast });
    const builtCollars = collarPlan.builtCollars;
    if (builtCollars) {
      perf.startSpan(spanCollars);
      try {
        if (collarPlan.source === 'worker') {
          page.pane.collar = workerCollarCache.collar;
          page.pane.collarFor = key;
          page.pane.collarFast = false;
          times.collars = performance.now() - t0;
        } else {
          page.pane.collar = chainOf({ ...(fastCollar ? { fast: true, slider: true } : null), ...(outlineStrands ? { outlines: true } : null) });
          page.pane.collarFor = key;
          page.pane.collarFast = fastCollar;
          times.collars = performance.now() - t0;
          if (collarPlan.refine) {
            const starts = {};
            for (const x of feats) starts[x.key] = print.theta[x.i] || 0;
            geoWorker.warmUp();
            geoWorker.submit({ key, m: serializeModel(m), starts, wantRims: true, wantDomain: false, seq: ++geoWorkerSeq });
          }
        }
      } finally {
        perf.endSpan(spanCollars, NOOP_GPU);
      }
    } else times.collars = 0;
    if (!wantCollar) { page.pane.collarFast = false; fstate.fastCollar = false; }
    const collar = page.pane.collar;
    disc.kind = m.kind;
    const subE = m.kind === 'E' ? (euclidSubtype(m) || 'wallpaper') : null;
    if (subE && disc.setEuclidSubtype) disc.setEuclidSubtype(subE);
    disc.setChart(torusPrint?.chart() || activeChart(), torusPrint?.chart() ? 0 : uhpAngle);
    lastDrawnDark = isDark();
    if (m.kind === 'E') {
      if (disc.setRiemannView) disc.setRiemannView(riemannView);
    }
    if (base.world === 'sphere') {
      disc.setPeircePan(m.st.peircePan);
      const sKey = m.st.key || encode(m);
      if (!sphereCanonCache || sphereCanonCache.key !== sKey) {
        sphereCanonCache = {
          key: sKey,
          canonScene: sceneSphere({ ...m.st, view: I3.slice() }),
          commas: null,
          weave: null,
        };
      }
      const marksS = marksOn();
      const spherePlan = ask(planSphere(base, { marks: marksS, decomposing, motion, glide, sphereGL: flag('sphere.gl'), print: print.kind, figured: figuredPrint, woven: woven() }), { chainGL: () => disc.chainGL(), moving, play });
      const skipViewScene = spherePlan.skipViewScene;
      const t1 = performance.now();
      let sc = page.pane.sc;
      if (skipViewScene) {
        page.pane.scStale = true;
        times.scene = 0;
      } else {
        const vS = m.st.view;
        const cv = sphereViewSceneCache && sphereViewSceneCache.view;
        const hitViewSc = !!(sphereViewSceneCache && sphereViewSceneCache.key === sKey && vS && cv && vS.every((v, i) => v === cv[i]));
        if (hitViewSc) {
          sc = sphereViewSceneCache.sc;
          page.pane.sc = sc;
          recordConesTiming(sc, null);
        } else {
          perf.startSpan(spanScene);
          try {
            sc = scene(m, 2);
            page.pane.sc = sc;
            sphereViewSceneCache = { key: sKey, view: vS ? vS.slice() : null, sc };
            recordConesTiming(sc, t1);
          } finally {
            perf.endSpan(spanScene, NOOP_GPU);
          }
        }
      }
      const t2 = performance.now();
      const cones = new Set(sel.filter(isFeat).map((e) => featAt.get(keyOf(e)).i));
      let sphereCommas = null;
      if (spherePlan.commas) {
        if (!sphereCanonCache.commas || sphereCanonCache.commasStyle !== styleOf()) { sphereCanonCache.commas = commasSphere(m.st, styleOf()); sphereCanonCache.commasStyle = styleOf(); }
        sphereCommas = sphereCanonCache.commas;
      }
      let sphereWeave = null;
      if (spherePlan.weave) {
        if (!sphereCanonCache.weave) {
          perf.startSpan(spanWeave);
          try {
            sphereCanonCache.weave = weave(m);
          } finally {
            perf.endSpan(spanWeave, NOOP_GPU);
          }
        }
        sphereWeave = sphereCanonCache.weave;
      }
      if (sphereWeave) {
        wv.W = sphereWeave; wv.at = encKey; times.bands = (sphereWeave.bands || []).length;
        perf.setCount('bands', times.bands);
        if (spherePlan.kagome) {
          const byCol = new Map();
          for (const b of sphereWeave.bands || []) {
            let g = byCol.get(b.color);
            if (!g) byCol.set(b.color, (g = { color: b.color, classes: [] }));
            g.classes.push({ key: 'S:' + b.index, k: b.index, len: 2 * Math.PI, drawn: 1, fade: 1 });
          }
          wv.picked = [...byCol.values()];
          const cols = wv.picked.map((g) => g.color);
          wv.pile = cols.map((c, i) => ({ color: c, over: cols.filter((_, j) => j !== i && (cols.length === 3 ? (i + 1) % 3 === j : j > i)) }));
        } else {
          wv.picked = null; wv.pile = null;
        }
      } else {
        wv.W = null; wv.picked = null; wv.pile = null;
      }
      const restS = ask(planSphereRest({ glide, pendingSlide, restAfter: NAME_REST }), { moving, holding, play, sinceMoved: () => performance.now() - movedAt }).rest;
      const omitGenS = marksS && typeof getOmitGen === 'function' ? getOmitGen() : null;
      const sphereDrawOpts = {
        kind: 'S', sphereChart, peircePan: m.st.peircePan, scene: skipViewScene ? null : sc, sphereCanonScene: sphereCanonCache.canonScene,
        sphereView: m.st.view, sphereCommas, sphereWeave,
        woven: spherePlan.kagome,
        collar: wantCollar ? collar : [],
        ribbon: ribOf(m),
        colors: feats.map((x) => x.color),
        orders: feats.map((x) => ((x.kind === 'cone' || x.kind === 'corner') && Number.isFinite(x.order) ? x.order : 0)),
        sel: { cones, cuts: new Set() },
        names: feats.map((x) => (!spherePlan.named ? null : x.name)),
        dark: isDark(), motion, rest: restS,
        fluid: fluidOn, marks: marksOn(), zoom: patZoom,
        ...(omitGenS ? { omitGen: omitGenS } : null),
        onGeneratorDraw: (fluidyPrint || scrollLayout) && marksOn() ? onGeneratorDraw : null,
      };
      perf.startSpan(spanDiscDraw);
      try {
        disc.draw(sphereDrawOpts);
      } finally {
        perf.endSpan(spanDiscDraw, finishChainGl);
      }
      if (base.nonFluidDraw) fstate.drewNonFluid2 = true;
      const tEndS = performance.now();
      finishRestTimer(restS, tEndS, fluidOn);
      if (planSphereWarm(base, { marks: marksS, canWarmMarks: !!disc.warmSphereMarks }, restS).marks) {
        const box2S = disc.rect();
        const dprS = Math.min(2, (typeof window !== 'undefined' && window.devicePixelRatio) || 1);
        // (the zoom by halves: the marks of a zoomed globe are cut anew at each, sphere-gl.js)
        const omitKeyS = omitGenS && omitGenS.omit ? '|' + omitGenS.omit.key : '';
        const warmKeyS = `${encKey}|${print.kind}|${sphereChart}|${isDark() ? 1 : 0}|${marksOn() ? 1 : 0}${omitKeyS}|${Math.round(box2S.width)}|${Math.round(box2S.height)}|${dprS}|${Math.round(patZoom * 2)}`;
        if (draw2.warmedKey !== warmKeyS) {
          draw2.warmedKey = warmKeyS;
          setTimeout(() => {
            if (ask(planWarmDue(), { model: getModel, sameKey: () => draw2.warmedKey === warmKeyS, moving, glide: getGlide, play }).due) {
              try { if (disc.prepareGLTargets) disc.prepareGLTargets(); } catch { /* ignore */ }
              try { if (disc.warmSphereMarks) disc.warmSphereMarks(sphereDrawOpts); } catch { /* ignore */ }
            }
          }, 16);
        }
      }
      if (ask(planPlayWarm({ rest: restS, kind: m.kind }), { warmLine: () => playCtrl.hasWarmLine() }).warm) deps.schedulePlayWarm(380);
      times.paint = tEndS - t2;
      return;
    }

    const t1 = performance.now();
    let raw, frames, euclidCommas = null, onlyLinesUsed = false, sceneR = 0;
    const nF = feats.length;
    const isMD = m.kind === 'H' && !!m.st.mirrorDouble;
    const extraCorners = m.kind === 'H' && !isMD ? m.st.corners || [] : [];
    const crownOf = (k) => feats.find((x) => x.kind === 'crown' && x.corners.includes(k));
    const phase = ask(planPhase({ motion, glide, pendingSlide, zoomChanged: fstate.zoomChanged, sinceMoved: t1 - movedAt, restAfter: NAME_REST }), { moving, holding, play });
    const { movingOverlay, rest } = phase;
    const box2 = disc.rect();
    const dpr2 = Math.min(2, window.devicePixelRatio || 1);
    const chartNow = torusPrint?.chart() || activeChart();
    const marksAnchor = marksOn();
    const omitGen = marksAnchor && typeof getOmitGen === 'function' ? getOmitGen() : null;
    const omitKey = omitGen && omitGen.omit ? '|' + omitGen.omit.key : '';
    const anchorKey = `${encKey}|${print.kind}|${chartNow}|${isDark() ? 1 : 0}|${marksAnchor ? 1 : 0}${omitKey}|${Math.round(box2.width)}|${Math.round(box2.height)}|${dpr2}`;
    // What the view is, in plain values: every stage of the two planes reads it (plan-pattern.js, planPainter).
    const view = {
      kind: m.kind, st: m.st, euclid: m.euclid, encKey,
      chart: chartNow, chartKind, euclidChart: activeEuclidChart(), frieze: isFrieze(m), rosette: isRosette(m), zoom: patZoom,
      print: print.kind, figured: figuredPrint, woven: woven(), motif: isMotif(print.kind), scrollLayout, fluidOn,
      marks: marksOn(), decomposing, pane: paneBridge.on,
      selected: sel.length, active, preview: pv, probe,
      motion, pendingSlide, zoomChanged: fstate.zoomChanged, sliding, inLodStill, preRaw, allowOnlyLines,
      hasFolding: !!disc.canUseDomainGL, domainGL: flag('domain.gl'), commasGlRest: flag('commas.glRest'),
    };
    // (what the folding painter is asked about: made when the plan first asks it, and not before)
    let domProbeOpts = null;
    const painter = ask(planPainter(view, phase), {
      folding: () => disc.canUseDomainGL(domProbeOpts = {
        kind: m.kind,
        chart: chartNow,
        model: m,
        domain: fluid.domain ? fluid.domain() : null,
        marks: marksOn(),
        fluid: fluidOn,
        over: paneBridge.on,
        sel: { cones: new Set(), cuts: new Set() },
        preview: null,
        names: null,
        collar: wantCollar ? collar : [],
        ...(m.kind === 'E' ? { riemannView, cellScale: disc.cellScale, euclidSubtype: 'wallpaper' } : null),
      }),
      crisp: () => disc.isDomainGLCrisp && disc.isDomainGLCrisp(domProbeOpts),
      ringOrders: () => feats.some((x) => (x.kind === 'cone' || x.kind === 'corner') && isRingOrder(x.order)),
      coarse: () => disc.isDomainGLCoarse && disc.isDomainGLCoarse(domProbeOpts),
      cellArea: () => areaOfState(m.st),
    });
    const sharpAnchor = page.pane.sharpAnchor;
    const reprojectPlan = ask(planReproject(view, phase, painter, { anchor: sharpAnchor, anchorKey, geo: m.geo, moves, builtCollars, jsEma: lodGov.jsEma }), {
      fading,
      canReproject,
      travelPx: () => {
        const d = typeof disc.deep === 'function' ? disc.deep() : null;
        return psuMaxTravel(motion.X, motion.open) * (d ? (d.mode === 2 ? d.scalePx : d.vRefPx) : disc.Rpx());
      },
      mobile: () => pageFidelity.isMobileFidelityDevice(),
    });
    if (reprojectPlan.reproject) {
      const reprojPsu = psuInv(sharpAnchor.accH);
      let ok = false;
      perf.startSpan(spanDiscDraw);
      try {
        ok = disc.reprojectGL({
          chart: chartKind,
          uhpAngle,
          dark: isDark(),
          // (a pinch that also drags has its own drag, as the drawn frames on either side of this one have)
          motion,
          zoom: patZoom,
          reprojPsu,
        });
      } finally {
        perf.endSpan(spanDiscDraw, finishChainGl);
      }
      if (ok) {
        sharpAnchor.reused++;
        page.pane.scStale = true;
        lastFrameReproj = true;
        times.scene = 0;
        times.weave = 0;
        times.paint = performance.now() - t1;
        perf.addCount('reprojFrames', 1);
        const liR = disc.lodInfo ? disc.lodInfo() : { blurPasses: 0, drsScale: 1, patScale: 1 };
        protoStats.blurPasses += liR.blurPasses || 0;
        if (liR.blurPasses) perf.addCount('blurPasses', liR.blurPasses);
        if (base.nonFluidDraw) fstate.drewNonFluid2 = true;
        scheduleRestRedraw(Math.max(16, NAME_REST - (performance.now() - movedAt)) + 8, false);
        return;
      }
    }
    lastFrameReproj = false;
    const linesPlan = ask(planLines(view, phase), { fading, tagsSeeded: getTagsSeeded });
    const useOnlyLines = linesPlan.useOnlyLines;
    const cones = new Set(sel.filter(isFeat).map((e) => featAt.get(keyOf(e)).i)), cuts = new Set(sel.filter((e) => !isFeat(e)).map((e) => e.c));
    for (const c of cuts) for (const f of carvedSide(c)) cones.add(f);
    for (const x of feats) if (x.kind === 'crown' && cones.has(x.i)) for (const k of x.corners) cones.add(nF + k);
    const scenePlan = ask(planScene(view, phase, painter, linesPlan, { cones: cones.size, cuts: cuts.size, markUnitsFor, markUnits: markUnitsCached }), {
      fading,
      structuralOverlay: fluidHasStructuralOverlay,
      tagsSeeded: getTagsSeeded,
      canCarryNames: () => disc.canCarryNames(),
    });
    const { marksAlone } = scenePlan;
    if (scenePlan.scene === 'none') {
      const emptySc = makeEmptyScene(m.kind);
      page.pane.sc = emptySc;
      raw = emptySc;
      frames = [];
      euclidCommas = scenePlan.fixedFigures ? fixedEuclidFigures(m.st, styleOf()) : null;
      onlyLinesUsed = false;
      sceneR = 0;
      page.pane.scStale = true;
      times.scene = 0;
      times.cones = 0;
      if (planTiler(scenePlan, phase, onlyLinesUsed) === 'sync') scheduleTilerEpochSyncIfNeeded(chartNow);
    } else {
      perf.startSpan(spanScene);
      try {
        const built = buildSceneForCurrent(preRaw, sliding, movingOverlay, useOnlyLines, marksAlone);
        raw = built.raw;
        frames = built.frames;
        euclidCommas = built.euclidCommas;
        onlyLinesUsed = !!built.onlyLines;
        sceneR = built.rBase || 0;
        const tiler = planTiler(scenePlan, phase, onlyLinesUsed);
        if (tiler === 'sync') scheduleTilerEpochSyncIfNeeded(chartNow);
        else if (tiler === 'note') noteTilerSceneBuilt(built.rBase);
        recordConesTiming(page.pane.sc, t1);
      } finally {
        perf.endSpan(spanScene, NOOP_GPU);
      }
    }
    let scNow = page.pane.sc;
    if (probe) { const pr = probe; clearProbe(); if (shown2()) hint(pr.id, movedInSight(pr.before, scNow.cones)); }
    const t2 = performance.now();
    const drawPlan = planDraw(base, view, phase, painter, scenePlan, {
      onlyLinesUsed, fixedFigures: !!euclidCommas, cones: cones.size, markUnitsFor, markUnits: markUnitsCached, lod: lodGov.lod, drsTier: lodGov.drsTier,
    });
    const { weaving, bare, needMarkUnits, captureSharp } = drawPlan;
    let commasArg;
    if (drawPlan.commas === 'none') {
      commasArg = EMPTY_COMMAS;
    } else if (drawPlan.commas === 'fixed') {
      commasArg = {
        polys: bare ? euclidCommas.polys.map(() => null) : euclidCommas.polys,
        frames: euclidCommas.frames,
        size: euclidCommas.size,
        usesRims: euclidCommas.usesRims,
        under: drawPlan.fixedUnder ? euclidCommas.under : null,
      };
    } else {
      if (!bare) ensureCommas();
      const polysSrc = bare ? null : print.polys;
      const polys = (polysSrc ? polysSrc : feats.map(() => null)).map((pp, i) => (feats[i] && feats[i].kind === 'crown' ? null : pp)).concat(bare ? extraCorners.map(() => null) : print.corner);
      commasArg = {
        polys,
        frames: frames.concat(extraCorners.map(() => ID)),
        size: print.size.concat(extraCorners.map((_, k) => print.cornerSize[k] ?? CORNER_SIZE)),
        usesRims: usesRimsFor(m).concat(extraCorners.map(() => false)),
        under: bare || !print.under ? null : print.under.map((pp, i) => (feats[i] && feats[i].kind === 'crown' ? null : pp)).concat(print.cornerUnder || extraCorners.map(() => null)),
      };
    }
    let wovenGroups = null;
    if (weaving) {
      const t3 = performance.now(), lit = new Set([...cuts].map(String));
      if (active !== null) lit.add(String(active));
      perf.startSpan(spanWeave);
      try {
        wovenGroups = weaveOf(raw, lit);
        times.weave = performance.now() - t3;
        perf.setCount('bands', times.bands);
      } finally {
        perf.endSpan(spanWeave, NOOP_GPU);
      }
    } else times.weave = 0;
    const marked = active !== null ? new Set(carvedSide(active)) : null, mark = drawPlan.markChosen ? new Set([...cones, ...(marked || [])]) : marked;
    if (drawPlan.makeMarkUnits) {
      markUnitsCached = markUnits(scNow.cones, nF + extraCorners.length, m.kind === 'H');
      markUnitsFor = encKey;
    }
    const thetaNow = figureTheta();
    const fluidDomainNow = fluid.domain ? fluid.domain() : null;
    const drawOptsBase = {
      kind: m.kind, chart: chartNow, uhpAngle: torusPrint?.chart() ? 0 : uhpAngle, scene: scNow, weave: wovenGroups, woven: drawPlan.kagome,
      ...(m.kind === 'E' ? { euclidSubtype: subE || 'wallpaper', riemannView, cellScale: disc.cellScale } : null),
      collar: wantCollar ? collar : [],
      levelGap: drawPlan.ripples ? rippleStep(m) : 0,
      commas: commasArg,
      colors: feats.map((x) => x.color).concat(extraCorners.map((_, k) => (crownOf(k) || { color: '#555' }).color)),
      orders: feats.map((x) => ((x.kind === 'cone' || x.kind === 'corner') && Number.isFinite(x.order) ? x.order : 0)).concat(extraCorners.map((p) => (Number.isFinite(p) ? p : 0))),
      markUnit: needMarkUnits && markUnitsFor === encKey ? markUnitsCached : null, sel: { cones, cuts }, mark,
      preview: drawPlan.preview ? pv : null,
      names: feats.map((x) => (!drawPlan.named || x.kind === 'crown' ? null : x.name)).concat(extraCorners.map(() => null)),
      carryNames: drawPlan.carryNames,
      rest: drawPlan.rest, dark: isDark(), over: paneBridge.on, cutInk: page.pane.cutInkCached,
      motion: drawPlan.keepTent ? { ...motion, keepTent: true } : motion,
      lod: drawPlan.lod,
      drsTier: drawPlan.drsTier, fluid: fluidOn, fluidOverlaySkip: false, marks: marksOn(), zoom: patZoom, sceneR,
      ...(omitGen ? { omitGen } : null),
      onGeneratorDraw: fluidyPrint && marksOn() ? onGeneratorDraw : null,
      // Only a moving print whose own camera shutter ran needs a second,
      // transparent pass for the marks on top.
      exposeGenerators: fluidyPrint && marksOn() && fstate.fluidShutNow,
      captureSharp,
      model: m, theta: thetaNow, domain: fluidDomainNow, print: print.kind, st: m.st,
      useDomainGL: drawPlan.useDomainGL,
    };
    perf.startSpan(spanDiscDraw);
    try {
      disc.draw(drawOptsBase);
      let seedTags = drawPlan.seedTags;
      if (ask(planFallback(scenePlan), { glDrew: () => disc.chainGL() }).redraw) {
        const built = buildSceneForCurrent(preRaw, sliding, movingOverlay, useOnlyLines);
        raw = built.raw;
        frames = built.frames;
        euclidCommas = built.euclidCommas;
        onlyLinesUsed = !!built.onlyLines;
        sceneR = built.rBase || 0;
        const redraw = planRedraw(view, drawPlan, { onlyLinesUsed, markUnitsFor, markUnits: markUnitsCached });
        if (redraw.tiler === 'note') noteTilerSceneBuilt(built.rBase);
        scNow = page.pane.sc;
        recordConesTiming(scNow, t1);
        if (redraw.makeMarkUnits) {
          markUnitsCached = markUnits(scNow.cones, nF + extraCorners.length, m.kind === 'H');
          markUnitsFor = encKey;
        }
        disc.draw({ ...drawOptsBase, scene: scNow, markUnit: redraw.needMarkUnits ? markUnitsCached : null, sceneR, useDomainGL: redraw.useDomainGL });
        seedTags = redraw.seedTags;
      }
      if (seedTags) page.pane.tagsSeeded = true;
      const anchorPlan = ask(planAnchor(view, box2), { canReproject, rpx: () => disc.Rpx() });
      if (anchorPlan.keep) {
        page.pane.sharpAnchor = {
          key: anchorKey,
          geo: m.geo,
          moves,
          accH: psuI(),
          zoom: patZoom,
          Rpx: anchorPlan.rpx,
          fullDisc: anchorPlan.fullDisc,
          reused: 0,
        };
      } else {
        page.pane.sharpAnchor = null;
      }
    } finally {
      perf.endSpan(spanDiscDraw, finishChainGl);
    }
    times.paint = performance.now() - t2;
    const jsFrame = times.scene + times.paint + times.weave + times.collars;
    if (ask(planLoad({ motion, glide, builtCollars, collarsMs: times.collars }), { moving, play }).feedJsEma) {
      lodGov.jsEma = 0.25 * jsFrame + 0.75 * lodGov.jsEma;
    }
    const li = disc.lodInfo ? disc.lodInfo() : { blurPasses: 0, drsScale: 1, patScale: 1 };
    const actualScale = Math.min(li.drsScale || 1, li.patScale || 1);
    protoStats.blurPasses += li.blurPasses || 0;
    if (li.blurPasses) perf.addCount('blurPasses', li.blurPasses);
    if (actualScale < protoStats.minScale) protoStats.minScale = actualScale;
    protoStats._scaleSum += actualScale;
    protoStats._coneSum += scNow.cones.length;
    protoStats._frames++;
    protoStats.avgScale = protoStats._scaleSum / protoStats._frames;
    protoStats.avgCones = protoStats._coneSum / protoStats._frames;
    if (base.nonFluidDraw) fstate.drewNonFluid2 = true;
    finishRestTimer(rest, performance.now(), fluidOn);
    const warmPlan = planWarm(phase, painter, scenePlan, { canPrepare: !!disc.prepareGLTargets });
    if (warmPlan.warm) {
      const warmKey = anchorKey;
      if (draw2.warmedKey !== warmKey) {
        draw2.warmedKey = warmKey;
        const warmOpts = warmPlan.folding ? { ...drawOptsBase, motion: null, useDomainGL: true } : null;
        setTimeout(() => {
          if (ask(planWarmDue(), { model: getModel, sameKey: () => draw2.warmedKey === warmKey, moving, glide: getGlide, play }).due) {
            try { if (disc.prepareGLTargets) disc.prepareGLTargets(); } catch { /* ignore */ }
            try { if (warmOpts && disc.warmDomainGL) disc.warmDomainGL(warmOpts); } catch { /* ignore */ }
            try { if (warmPlan.marksAhead) buildSceneForCurrent(null, false, true, false, 'ahead'); } catch { /* ignore */ }
          }
        }, 16);
      }
    }
    if (ask(planPlayWarm({ rest, kind: m.kind }), { warmLine: () => playCtrl.hasWarmLine() }).warm) deps.schedulePlayWarm(380);
  }

  function draw3(now, pace = null) {
    ensureLayoutFresh();
    perf.startSpan(spanGl3Pose);
    try {
      // (guest: the figure as Unfold has it come together, where it was cut: unfold-gather.js)
      const guest = page.figure.guestFigure, view = guest ? guest.view : viewOf(), now3 = guest ? guest.layout : page.figure.now3, P = pose(now3, view), sel = guest ? [] : page.choice.sel, selected = new Set(sel.map(keyOf));
      const active = page.choice.active;
      if (active !== null) selected.add('c' + active);
      let loopCap = null;
      if (sel.length === 2) {
        const eyeAt = stage.eye ? stage.eye() : null;
        page.figure.eyeAt = eyeAt;
        const ka = keyOf(sel[0]), kb = keyOf(sel[1]), cap = capOf(now3, view, ka, kb, eyeAt), p = cap && P.byId[cap.piece];
        if (p) {
          const a = p.ends.find((e) => e.key === ka).dir, b = p.ends.find((e) => e.key === kb).dir;
          const cr = (u, v) => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
          let n = cr(a, b);
          if (Math.hypot(n[0], n[1], n[2]) < 0.06) n = cr(a, cap.u);
          const nl = Math.hypot(n[0], n[1], n[2]) || 1;
          loopCap = { piece: p.id, a, b, n: [n[0] / nl, n[1] / nl, n[2] / nl], total: Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]))), cap: cap.still ? [cap.u[0], cap.u[1], cap.u[2], cap.alpha] : null };
        }
      }
      const F = page.view.feats, FA = page.view.featAt, decomposing = page.layout.decomposing;
      stage.setCuff(decomposing, still || !page.figure.cuffSet); page.figure.cuffSet = true;
      stage.setPose(P, { color: (f) => RGB[f % RGB.length], name: (f) => (decomposing && F[f] ? F[f].name : ''), order: (f) => (F[f] ? F[f].order : 0), port: (key) => { const x = FA.get(key); return x ? { name: decomposing ? x.name : '', color: RGB[x.i % RGB.length], order: x.order } : null; }, twisting: page.hand.twisting, selected, loop: loopCap, cutNo: (id) => (decomposing ? cutNo(id) : ''), cutSide: (c) => (now3.cuts[c] ? now3.cuts[c].a : -1), guest: !!page.figure.guestFrame }, { defer: true });
      // (other: another drawing of the whole surface is in front, in place of the figure: page-surface-views.js)
      const guestFrame = page.figure.guestFrame, other = getDrawing ? getDrawing() : null;
      if (other && other.pose) { stage.setPose(other.pose, null, { defer: true }); stage.frame(other.pose.centre, other.pose.radius, draw3First || other.anew, { defer: true }); }
      else if (guestFrame) stage.frame(guestFrame.c, guestFrame.r, true, { defer: true, cut: true });
      else stage.frame(P.centre, P.radius, draw3First || !!(other && other.anew), { defer: true });
      draw3First = false;
    } finally {
      perf.endSpan(spanGl3Pose, NOOP_GPU);
    }
    perf.startSpan(spanGl3Draw);
    try {
      stage.render(now, pace);
    } finally {
      perf.endSpan(spanGl3Draw, NOOP_GPU);
    }
  }

  function shot() {
    const preScene = flushSlide(false);
    ensureGeoFresh();
    if (paneBridge.stale) { paneBridge.stale = false; paneBuild(false, true); }
    const box = stage2.getBoundingClientRect(), k = Math.min(2, window.devicePixelRatio || 1), o = document.createElement('canvas');
    o.width = Math.max(2, Math.round(box.width * k)); o.height = Math.max(2, Math.round(box.height * k));
    const g = o.getContext('2d', { willReadFrequently: true });
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, o.width, o.height);
    if (paneBridge.on) { try { pane.draw(); } catch { /* as it stands */ } }
    if (!isFluidBare() && disc.namesPending()) { disc.settleNames(); page.pane.dirty2 = true; }
    if (resetLodGov()) page.pane.dirty2 = true;
    fluid.stepForShot(box, k);
    if (page.pane.dirty2 || preScene || lastFrameBlurred || lastFrameReproj || lastDrawnDark !== isDark() || (fluidy() && fluid.getOverlayDirty())) {
      page.pane.dirty2 = false; fluid.setOverlayDirty(false);
      if (isFluidBare()) draw2BareFluid(); else draw2(preScene, null);
      if (!isFluidBare() && !fluidy()) pageFidelity.sampleNonFluidFidelity();
      lastFrameBlurred = false;
      lastFrameReproj = false;
    } else if (!paneBridge.on && !fluidy()) { disc.redrawGL(); }
    lodGov.justRestored = false;
    fstate.drewNonFluid2 = false;
    const canvases = [...stage2.querySelectorAll('canvas')]
      .filter((c) => !(getComputedStyle(c).visibility === 'hidden' || getComputedStyle(c).display === 'none' || !c.width || !c.height))
      .map((c, idx) => ({ c, idx, z: Number(getComputedStyle(c).zIndex) || 0 }))
      .sort((a, b) => (a.z - b.z) || (a.idx - b.idx));
    for (const { c } of canvases) {
      const r = c.getBoundingClientRect();
      try { g.drawImage(c, (r.left - box.left) * k, (r.top - box.top) * k, r.width * k, r.height * k); } catch { /* a canvas that cannot be read */ }
    }
    return { w: o.width, data: g.getImageData(0, 0, o.width, o.height).data };
  }

  function buildFrameMotion(p) {
    if (!p || !(p.openSec > 0) || !(p.stepSec > 1e-6)) return null;
    const cfg = motionPacer.getConfig();
    if (cfg.shutter <= 0) return null;
    const m = page.view.m;
    const fr = camAcc.frame;
    if (m.kind === 'S') {
      const omega = fr.prevSphereView && m.st && m.st.view ? sphereDeltaOmega(fr.prevSphereView, m.st.view, p.stepSec) : null;
      let peirceVel = null;
      if (getSphereChart() === 'peirce' && fr.prevPeircePan && m.st && m.st.peircePan) {
        const dx = wrapPeirceDelta(m.st.peircePan[0] - fr.prevPeircePan[0]);
        const dy = wrapPeirceDelta(m.st.peircePan[1] - fr.prevPeircePan[1]);
        if (Math.hypot(dx, dy) > 1e-7) peirceVel = [dx / p.stepSec, dy / p.stepSec];
      }
      if (!omega && !peirceVel) return null;
      return { kind: 'S', omega, peirceVel, open: p.openSec, step: p.stepSec, shutter: cfg.shutter, frameT: p.frameT, gate: cfg.gate, taps: p.taps, tent: true };
    }
    if (m.kind === 'H') {
      if (Math.abs(fr.H[1]) + Math.abs(fr.H[2]) + Math.abs(fr.H[3]) < 1e-12) return null;
      const X = genLog(fr.H, p.stepSec);
      if (genIsZero(X)) return null;
      return { kind: 'H', X, open: p.openSec, step: p.stepSec, shutter: cfg.shutter, frameT: p.frameT, gate: cfg.gate, taps: p.taps, tent: true };
    }
    if (m.kind === 'E') {
      // (on Riemann's sphere Play's slide and the hand turn the sphere's view and leave the plane where it was: that
      // turn is the frame's motion there, e-chart-motion.js; until Mon 14 Dec 2026 such a frame had none, n-1214-204840)
      const omega = activeEuclidChart() === 'riemann' && fr.prevRiemannView ? sphereDeltaOmega(fr.prevRiemannView, page.view.riemannView, p.stepSec) : null;
      const still = eIsId(fr.E) || (Math.abs(fr.E[1]) < 1e-9 && Math.hypot(fr.E[2], fr.E[3]) < 1e-9);
      if (still && !omega) return null;
      const fm = m.euclid ? modelOfEuclid(m.st) : modelOf(m.st);
      if (!fm || (!fm.v1 && !fm.rosette)) return null;
      const X = still ? { k: 0, br: 0, bi: 0 } : eLog(fr.E, p.stepSec);
      if (activeEuclidChart() === 'ring') {
        const Ge = disc.euclidGeom ? disc.euclidGeom() : null;
        const rk = Ge && Ge.ringKappa > 0 ? Ge.ringKappa : 0;
        if (!(rk > 0) || !(Math.abs(X.br) > 1e-9)) return null;
        return { kind: 'E', X: { k: -0.5 * X.br / rk, br: 0, bi: 0 }, open: p.openSec, step: p.stepSec, shutter: cfg.shutter, frameT: p.frameT, gate: cfg.gate, taps: p.taps, lattice: null, tent: true };
      }
      const V = m.st.view, scE = disc.scaleE;
      const [lv1, lv2] = planeSublatticeVectors(m, fm, getPrint()?.kind);
      const v1 = lv1 ? [scE * (V[0] * lv1[0] + V[1] * lv1[1]), scE * (V[3] * lv1[0] + V[4] * lv1[1])] : null;
      const v2 = (lv1 && lv2) ? [scE * (V[0] * lv2[0] + V[1] * lv2[1]), scE * (V[3] * lv2[0] + V[4] * lv2[1])] : null;
      const lattice = (fm.rosette || !v1) ? null : buildPlaneLattice(v1, v2);
      return { kind: 'E', X, omega, open: p.openSec, step: p.stepSec, shutter: cfg.shutter, frameT: p.frameT, gate: cfg.gate, taps: p.taps, lattice, tent: true };
    }
    return null;
  }

  loop.configure({
    beforeFrame(t) {
      fstate.drewSurface3 = false;
      fstate.notifiedSurface3 = false;
      fstate.hasConsumedInputSeq = false;
      meter.noteFrameLag(performance.now() - t, t);
      // (is there work for this frame, and of what kind: src/frame-state.js, gate)
      gateIn.t = t; gateIn.lastFrameBlurred = lastFrameBlurred; gateIn.lastFrameReproj = lastFrameReproj;
      frameGate(gateIn, gateAsk, fstate.gate);
      meter.syncPlayPacing(fstate.gate, playCtrl);
      const { fluidRunning, patAnim, st3, surfWant, isAutonomous, hasRealWork } = fstate.gate;
      const p = motionPacer.step(t, { policy: isAutonomous ? 'step' : 'catch' });
      const lastActiveAt = pageFidelity.getLastActiveAt();
      if (!p.draw) {
        if (hasRealWork) pageFidelity.syncMon.paced(t);
        const patGrace = lastActiveAt > 0 && t - lastActiveAt < 45;
        if (hasRealWork || patGrace || (surfWant && st3.grace)) {
          return { run: false, keepGoing: true };
        }
        if (surfWant) stage.tick(t, p);
        if (lastActiveAt > 0) pageFidelity.endStreak('pattern');
        return { run: false, keepGoing: false, resetCadence: true };
      }
      if (!hasRealWork) {
        let keep = false;
        if (lastActiveAt > 0 && pageFidelity.getIdleTicks() < 2 && t - lastActiveAt < 45) {
          pageFidelity.notePatternIdleTick(t);
          keep = true;
        } else if (lastActiveAt > 0) {
          pageFidelity.endStreak('pattern');
        }
        if (surfWant && stage.tick(t, p)) keep = true;
        return { run: false, keepGoing: keep, resetCadence: !keep };
      }
      const times = getTimes();
      times.collars = 0;
      times.scene = 0;
      times.paint = 0;
      times.weave = 0;
      fstate.drewNonFluid2 = false;
      fstate.drewPattern2 = false;
      fstate.drewSurface3 = false;
      fstate.notifiedSurface3 = false;
      fstate.consumedInputSeq = 0;
      fstate.hasConsumedInputSeq = false;
      fstate.fluidRunning = fluidRunning;
      fstate.animating = patAnim;
      animatedScrollFallback = false;
      return { run: true, pace: p, keepGoing: false, resetCadence: true };
    },
    afterFrame(ctx) {
      const t = ctx.t;
      const blurNow = paneBridge.on && pane && pane.state().glInfo
        ? !!pane.state().glInfo.blurActive
        : !!(disc.blurInfo && disc.blurInfo().blurActive);
      frameDrawCount++;
      if (blurNow) blurredDrawCount++;
      lastFrameBlurred = blurNow || fstate.fluidShutNow;
      if (!blurNow) playExposure = null;
      else if (!still && shown2() && playCtrl.getPlay()?.kind === 'go' && getPrint().kind === 'chain' && fstate.motion) {
        playExposure = { model: page.view.m, chart: activeChart(), motion: fstate.motion, t };
      }

      // (is the fluid still running, and was this a frame drawn for motion: src/frame-state.js, drawn)
      drawnIn.animatedScrollFallback = animatedScrollFallback;
      frameDrawn(drawnIn, drawnAsk, fstate.end);
      const { fluidActiveNow, activeDraw } = fstate.end;
      const fidRes = afterFrameFidelity(ctx, {
        blurNow,
        activeDraw,
        camAcc,
        cameraSnap: snapshotCamera(),
      });

      movesAtFrameEnd = page.view.moves;
      const motNow = fstate.motion;
      if (shown2() && activeDraw && blurNow && motNow && motNow.kind === 'E' && motNow.X && motNow.lattice && motNow.lattice.mode > 0 && !(disc.euclidGeom?.()?.chartId > 0) && disc.renderPath?.() === '2d-blur' && pageFidelity.fidelity && edgeBandProbe.ready(t)) {
        const scNow = disc.scaleE || 0;
        const vxCss = (motNow.X.br || 0) * scNow, vyCss = (motNow.X.bi || 0) * scNow;
        const travelCssPx = Math.max(Math.abs(vxCss), Math.abs(vyCss)) * (motNow.open || 0);
        if (travelCssPx >= 2.5) {
          const glCanvas = stage2 && stage2.querySelector ? stage2.querySelector('.chain-gl') : null;
          if (glCanvas && glCanvas.width >= 32 && glCanvas.height >= 32 && glCanvas.style.visibility !== 'hidden') {
            const boxW = disc.rect?.()?.width || glCanvas.clientWidth || glCanvas.width;
            const dprNow = boxW > 0 ? glCanvas.width / boxW : 1;
            const mSnap = page.view.m, printKindSnap = getPrint()?.kind || '';
            const edge = leadingEdgeOfMotion(vxCss, vyCss);
            const bandCssPx = Math.max(4, Math.min(10, Math.round(travelCssPx)));
            edgeBandProbe.sample(t, glCanvas, {
              edge,
              dpr: dprNow,
              bandCssPx,
              valid: () => shown2() && page.view.m === mSnap && (getPrint()?.kind || '') === printKindSnap,
              done: (hit) => {
                pageFidelity.fidelity.recordAnomaly('edge-color-band', {
                  edge: hit.edge,
                  flipCssPx: hit.flipCssPx,
                  excessCssPx: hit.excessCssPx,
                  flipShare: hit.flipShare,
                  travelCssPx: +travelCssPx.toFixed(1),
                  source: printKindSnap,
                  cooldownMs: 2000,
                });
              },
            });
          }
        }
      }
      // (does the loop ask for another frame: src/frame-state.js, keep; the frame's end info copies the answer)
      keepIn.t = t; keepIn.blurNow = blurNow; keepIn.lastFrameReproj = lastFrameReproj; keepIn.fluidActiveNow = fluidActiveNow; keepIn.fidRes = fidRes;
      frameKeep(keepIn, keepAsk, fstate.end);
      _endInfo.keepGoing = fstate.end.keepGoing;
      _endInfo.flags = page.pane.flagsSnap;
      _endInfo.knobs = page.pane.knobsSnap;
      meter.fillEndSkipInfo(_endInfo);
      return _endInfo;
    },
  });

  loop.registerStage('input.step', (ctx) => {
    if (!page.view.m) return;
    const t = ctx.t, p = ctx.pace, dtMs = ctx.dtMs;
    const slInput = pageFidelity.getSkipLog?.();
    fstate.consumedInputSeq = slInput && typeof slInput.getInputSeq === 'function' ? slInput.getInputSeq() : 0;
    fstate.hasConsumedInputSeq = true;
    const phases = page.figure.phases;
    fstate.hadSlide = !!page.hand.pendingSlide;
    fstate.hadPhase = phases.length > 0;
    fstate.preScene = flushSlide(true);
    if (phases.length) {
      const ph = phases[0];
      let phaseAt = page.figure.phaseAt;
      if (!phaseAt) { phaseAt = t; page.figure.phaseAt = t; }
      const u = still || ph.seconds <= 0 ? 1 : Math.min(1, (t - phaseAt) / (1000 * ph.seconds)), e = u * u * (3 - 2 * u);
      page.figure.now3 = mix(ph.from, ph.to, e);
      if (u >= 1) {
        phases.shift();
        page.figure.phaseAt = 0;
        if (!phases.length) {
          page.figure.layoutStale = false;
          const nextL = retarget(ph.to, viewOf());
          page.figure.L = nextL;
          page.figure.now3 = nextL;
          touch();
        }
      }
      page.pane.dirty3 = true;
    }
    const cam0 = snapshotCamera();
    // (no hand and no Play has moved the picture since the last frame: where the view stands now is where it rests)
    if (page.view.moves === movesAtFrameEnd) camAcc.atRest(cam0);
    const hadPan = camAcc.beginFrame(cam0);
    fstate.moved0 = page.view.moves;
    page.hand.inTick = true;
    const swiping = disc.step(t, dtMs), gliding = stepGlide(t, dtMs), playing = stepPlay(t, dtMs);
    page.hand.inTick = false;

    const m = page.view.m;
    const fr = camAcc.frame;
    fstate.zoomLogDelta = fr.zoomLogDelta;
    fstate.zoomChanged = fr.zoomLogDelta !== 0;
    const sphereMoved = !!(
      (fr.prevSphereView && m.kind === 'S' && m.st && m.st.view && (
        Math.abs(m.st.view[0] - fr.prevSphereView[0]) +
        Math.abs(m.st.view[1] - fr.prevSphereView[1]) +
        Math.abs(m.st.view[2] - fr.prevSphereView[2]) +
        Math.abs(m.st.view[4] - fr.prevSphereView[4]) +
        Math.abs(m.st.view[8] - fr.prevSphereView[8]) > 1e-8
      )) ||
      (fr.prevPeircePan && m.kind === 'S' && m.st && m.st.peircePan && (
        Math.abs(m.st.peircePan[0] - fr.prevPeircePan[0]) + Math.abs(m.st.peircePan[1] - fr.prevPeircePan[1]) > 1e-8
      ))
    );
    const didMove = hadPan || page.view.moves !== fstate.moved0 || Math.hypot(fr.E[2], fr.E[3]) > 1e-9 || sphereMoved;
    const motion = didMove && (!fstate.zoomChanged || Math.abs(fstate.zoomLogDelta) < 0.05) ? buildFrameMotion(p) : null;
    if (didMove && p.stepSec > 1e-6) {
      let vNorm = 0;
      if (m.kind === 'S' && motion && motion.omega) {
        const vPx = motion.omega.radPerSec * disc.Rpx();
        vNorm = Math.min(1.5, vPx / 1200);
      } else if (m.kind === 'H') {
        const Xv = motion ? motion.X : genLog(fr.H, p.stepSec);
        const vMag = Math.hypot(Xv.br, Xv.bi);
        const vHyp = 2 * vMag;
        const vPx = vMag * disc.Rpx();
        vNorm = Math.min(1.5, Math.max(vHyp / 10, vPx / 1200));
        if (vMag > 0.12) {
          const uNewX = -Xv.br / vMag, uNewY = -Xv.bi / vMag;
          if (!lodGov.hasDir || (uNewX * lodGov.ux + uNewY * lodGov.uy) < 0.3) {
            lodGov.ux = uNewX; lodGov.uy = uNewY; lodGov.hasDir = true;
          } else {
            const bx = 0.7 * uNewX + 0.3 * lodGov.ux, by = 0.7 * uNewY + 0.3 * lodGov.uy;
            const bl = Math.hypot(bx, by) || 1;
            lodGov.ux = bx / bl; lodGov.uy = by / bl;
          }
        }
      } else if (m.kind === 'E') {
        const vE = Math.hypot(fr.E[2], fr.E[3]) / p.stepSec;
        const vPx = vE * disc.scaleE;
        vNorm = Math.min(1.5, Math.max(vE / 4, vPx / 1200));
      }
      lodGov.velEma = vNorm > lodGov.velEma ? (0.7 * vNorm + 0.3 * lodGov.velEma) : (0.35 * vNorm + 0.65 * lodGov.velEma);
      lodGov.lastMotionAt = t;
      lodGov.justRestored = false;
      const govSnap = governor ? governor.snapshot() : meter.getQualityNow();
      const lockDesktopDrs = !!(govSnap && govSnap.tier === 0 && (govSnap.gpuClass === 'desktop_high' || govSnap.mode === 'manual'));
      const lockDrs = lockDesktopDrs || !!(govSnap && govSnap.tier === 0 && govSnap.gpuClass === 'tablet_high');
      const skipVelDrop = !!(disc.renderPath && disc.renderPath() === 'domain-gl');
      stepLodDrsTier(t, lockDrs, !!disc.holding(), skipVelDrop);
      const jsLod = lodGov.jsEma > 10.5 ? Math.min(1, (lodGov.jsEma - 10.5) / 5.0) : 0;
      lodGov.lod = Math.max(0, Math.min(1, Math.max(lodGov.velEma, jsLod)));
      if (motion && lodGov.jsEma > (lockDrs ? 15.0 : 13.5)) {
        limitBusyMotion(motion, getPrint().kind);
      }
      const chartKind = page.view.chartKind;
      const workloadKey = `${sigText(m)}|${activeChart()}|${getPrint().kind}`;
      const hardMotion = (
        (m.kind === 'H' && straightRim(chartKind) && (lodGov.velEma >= 0.20 || (m.st && (m.st.B || 0) > 0 && lodGov.velEma >= 0.14)))
        || (m.kind === 'H' && fluidy() && chartKind !== 'disc' && lodGov.velEma >= 0.28)
      );
      governor.noteMotion(t, { workloadKey, hardMotion, isFluid: fluidy() });
      scheduleGovRest();
      scheduleDrsSnap();
    } else if (!fstate.animating && (lodGov.drsTier > 0 || lodGov.lod > 0 || lodGov.jsEma > 0) && t - lodGov.lastMotionAt >= DRS_REST_MS) {
      resetLodGov();
    }

    fstate.didMove = didMove;
    fstate.motion = motion;
    // (does the picture keep moving, and is this frame the rest that sharpens it: src/frame-state.js, afterStep)
    stepIn.phases = phases; stepIn.gliding = gliding; stepIn.swiping = swiping; stepIn.playing = playing;
    stepIn.didMove = didMove; stepIn.lastFrameBlurred = lastFrameBlurred; stepIn.lastFrameReproj = lastFrameReproj;
    frameAfterStep(stepIn, stepAsk, fstate.step);
    if (fstate.restSnap) resetLodGov();
    if (playExposure && !playing) {
      const age = (t - playExposure.t) / 100;
      if (age > 0 && age < 1 && fstate.restSnap && lastFrameBlurred && !swiping && !gliding &&
          !disc.hasHand() && !fstate.hadSlide && !fstate.hadPhase && shown2() && getPrint().kind === 'chain' &&
          playExposure.model === m && playExposure.chart === activeChart()) {
        fstate.motion = rampedMotion(playExposure.motion, (1 - age) ** 2 * (1 + 2 * age));
      } else playExposure = null;
    }
  }, { order: 10, perfSpan: false });

  loop.registerStage('pane.sync', (ctx) => {
    if (!page.view.m) return;
    if (paneBridge.on && shown2() && (fstate.didMove || fstate.zoomChanged || fstate.restSnap)) {
      panePush(fstate.didMove || !!fstate.motion, fstate.motion, ctx.t);
      fstate.drewPattern2 = true;
    }
  }, { order: 20, perfSpan: false });

  const torusPrint = createTorusPrint({ stage, stage2, disc, getModel, getPrint, isDark, onCellChange: () => { page.pane.dirty2 = true; request(); } });
  const paintingTorus = () => getPrint()?.torusMode === 'paint';
  function renderSurface(ctx) {
    if (!page.view.m || !shown3()) return;
    // (under Unfold's opaque sheet the figure is not worked out anew, and waits, stale, until it is seen again; the
    // stage has its turn all the same, for the eye: a hand on the sheet turns the stage's camera)
    const veiled3 = !!page.figure.guestOpaque3;
    if (page.pane.dirty3 && !veiled3) { page.pane.dirty3 = false; draw3(ctx.t, ctx.pace); fstate.drewSurface3 = true; }
    else if (stage.loopState(ctx.t).wantTick) {
      perf.startSpan(spanGl3Draw);
      try {
        stage.tick(ctx.t, ctx.pace);
        fstate.drewSurface3 = true;
      } finally {
        perf.endSpan(spanGl3Draw, NOOP_GPU);
      }
    }
    if (!pageFidelity.getLastGlRendererSeen()) pageFidelity.syncLateGlDevice();
  }
  loop.registerStage('surface.render', (ctx) => {
    if (!paintingTorus()) renderSurface(ctx);
  }, { order: 30, perfSpan: false });

  loop.registerStage('fluid.step', (ctx) => {
    if (!page.view.m) return;
    fstate.fluidShutNow = false;
    fstate.generatorDraw = null;
    fstate.generatorLine = null;
    if (fluidy() && fluid.hasDomain() && fluid.isActive() && shown2()) {
      const glide = page.hand.glide;
      const lastGestureTouch = page.hand.lastGestureTouch, activeTouchPtrs = getActiveTouchPtrs();
      const playingNow = !!(playCtrl.getPlay() && playCtrl.getPlay().kind === 'go');
      const paintingNow = !!(fluidy() && fluid.isPainting && fluid.isPainting());
      const movingTouchNow = !!(lastGestureTouch && !playingNow && !paintingNow && (activeTouchPtrs.size > 0 || disc.moving() || glide));
      const swipingNow = !!(disc.moving() && !playingNow && !paintingNow && !glide);
      const stepOpts = {
        deltaH: camAcc.frame.H,
        deltaE: camAcc.frame.E,
        ...(fstate.zoomChanged && { zoomLogDelta: fstate.zoomLogDelta, zoomDx: camAcc.frame.zoomDx, zoomDy: camAcc.frame.zoomDy }),
        prevView: camAcc.frame.prevSphereView,
        prevPeircePan: camAcc.frame.prevPeircePan,
        movingTouch: movingTouchNow,
        swiping: swipingNow,
        holding: !!disc.holding(),
        playing: playingNow,
        painting: paintingNow,
      };
      if (fluid.isWaves && fluid.isWaves()) {
        perf.startSpan(spanWavesRender);
        try {
          fluid.stepAndRender(ctx.dtSec, ctx.pace, stepOpts);
        } finally {
          perf.endSpan(spanWavesRender, NOOP_GPU);
        }
      } else {
        fluid.stepAndRender(ctx.dtSec, ctx.pace, stepOpts);
      }
      fstate.drewPattern2 = true;
      fstate.fluidShutNow = fluid.wasShut();
      if (!pageFidelity.getLastGlRendererSeen()) pageFidelity.syncLateGlDevice();
    } else if (fluid.isOverlayActive?.() && shown2()) {
      const glide = page.hand.glide;
      const lastGestureTouch = page.hand.lastGestureTouch, activeTouchPtrs = getActiveTouchPtrs();
      const playingNow = !!(playCtrl.getPlay() && playCtrl.getPlay().kind === 'go');
      const paintingNow = !!(fluid.isPainting && fluid.isPainting());
      const movingTouchNow = !!(lastGestureTouch && !playingNow && !paintingNow && (activeTouchPtrs.size > 0 || disc.moving() || glide));
      const swipingNow = !!(disc.moving() && !playingNow && !paintingNow && !glide);
      fluid.stepAndRender(ctx.dtSec, ctx.pace, {
        deltaH: camAcc.frame.H,
        deltaE: camAcc.frame.E,
        ...(fstate.zoomChanged && { zoomLogDelta: fstate.zoomLogDelta, zoomDx: camAcc.frame.zoomDx, zoomDy: camAcc.frame.zoomDy }),
        prevView: camAcc.frame.prevSphereView,
        prevPeircePan: camAcc.frame.prevPeircePan,
        movingTouch: movingTouchNow,
        swiping: swipingNow,
        holding: !!disc.holding(),
        playing: playingNow,
        painting: paintingNow,
      });
      fstate.drewPattern2 = true;
      fstate.fluidShutNow = fluid.wasShut();
      if (!pageFidelity.getLastGlRendererSeen()) pageFidelity.syncLateGlDevice();
    }
  }, { order: 40, perfSpan: false });

  loop.registerStage('pattern.render', () => {
    if (!page.view.m) return;
    if (fluidy() && fluid.hasDomain() && fluid.isActive()) {
      if (isFluidBare()) {
        page.pane.dirty2 = false;
        if (shown2() && (fluid.getOverlayDirty() || fstate.zoomChanged)) {
          fluid.setOverlayDirty(false);
          if (bareFluidRimKey !== bareFluidRimKeyFor()) { draw2BareFluid(); fstate.drewPattern2 = true; }
          else getTimes().paint = 0;
        } else if (fstate.didMove || fstate.hadSlide) {
          page.pane.scStale = true;
        }
      } else if (shown2() && (fluid.getOverlayDirty() || fstate.didMove || fstate.zoomChanged ||
          (fstate.restSnap && marksOn()) || fstate.hadSlide || disc.fading() || !fluid.hasDomain())) {
        const nowT = performance.now();
        // (may draw2 be left out of this frame: plan-pattern.js, planFluidSkip, which asks each of these when it comes to it)
        const { canSkipFluidDraw2 } = ask(planFluidSkip({ inLodStill, now: nowT, restAfter: NAME_REST, hadSlide: fstate.hadSlide, didMove: fstate.didMove, zoomChanged: fstate.zoomChanged }), {
          moving: () => disc.moving(),
          glide: getGlide,
          play: () => playCtrl.getPlay(),
          pendingSlide: getPendingSlide,
          movedAt: getMovedAt,
          structuralOverlay: fluidHasStructuralOverlay,
          marks: marksOn,
          selected: () => page.choice.sel.length,
          active: getActive,
          preview: getPv,
          probe: getProbe,
          fading: () => disc.fading(),
          decomposing: isDecomposing,
          tagsSeeded: getTagsSeeded,
          slideUntil: getSlideUntil,
        });
        page.pane.dirty2 = false;
        fluid.setOverlayDirty(false);
        if (canSkipFluidDraw2) {
          page.pane.scStale = true;
          scheduleRestRedraw(Math.max(16, NAME_REST - (performance.now() - page.view.movedAt)) + 8, true);
        } else {
          draw2(page.view.moves === fstate.moved0 ? fstate.preScene : null, fstate.motion, true);
          fstate.drewPattern2 = true;
        }
      } else {
        page.pane.dirty2 = false;
      }
    } else if ((page.pane.dirty2 || fstate.restSnap) && shown2()) {
      page.pane.dirty2 = false;
      draw2(page.view.moves === fstate.moved0 ? fstate.preScene : null, fstate.motion);
      fstate.drewPattern2 = true;
    } else if (fstate.animating && shown2() && page.view.m?.kind !== 'B' && usesScrollLayout(getPrint()?.kind) && !isMotif(getPrint()?.kind)) {
      // Animated scroll-layout prints yield their own tick while paneAnimating() is true.
      // When a gesture hits a wall (zoom limit, cusp fence, frieze lockY) so dirty2 stays false,
      // sync them through draw2 on this frame so their animation never pauses (n-1212-195919).
      draw2(null, null);
      fstate.drewPattern2 = true;
      animatedScrollFallback = true;
    }
  }, { order: 50, perfSpan: false });
  // The donut needs the just-painted layers before WebGL discards them.
  // A camera-only turn can reuse the tile already uploaded.
  loop.registerStage('surface.torus', (ctx) => {
    if (!page.view.m || !paintingTorus()) return;
    if (fstate.drewPattern2) torusPrint.paint();
    renderSurface(ctx);
  }, { order: 55, perfSpan: false });

  return {
    torusPrint, camAcc,
    beforePan: () => camAcc.beforePan(snapshotCamera()),
    protoStats,
    lodGov,
    fstate,
    isFluidBare,
    isBareFluidRimCurrent: () => bareFluidRimKey === bareFluidRimKeyFor(),
    fluidHasStructuralOverlay,
    draw2,
    shot,
    invalidateBareFluidRimKey: () => { bareFluidRimKey = ''; },
    invalidateMarkUnits: () => { markUnitsFor = ''; markUnitsCached = null; },
    invalidateSphereCaches: () => { sphereCanonCache = null; sphereViewSceneCache = null; },
    setDraw3First: (v) => { draw3First = !!v; },
    getSlideSettleFrames: () => slideSettleFrames,
    setSlideSettleFrames: (n) => { slideSettleFrames = n; },
    decSlideSettleFrames: () => { if (slideSettleFrames > 0) slideSettleFrames -= 1; },
    getFrameDrawCount: () => frameDrawCount,
    getBlurredDrawCount: () => blurredDrawCount,
    getLastFrameBlurred: () => lastFrameBlurred,
    isInLodStill: () => inLodStill,
    setInLodStill: (v) => { inLodStill = !!v; fstate.inLodStill = inLodStill; },
    resetRestOnCentre: () => { camAcc.resetAll(); slideSettleFrames = 0; },
  };
}
