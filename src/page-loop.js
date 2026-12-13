// page-loop.js — Coordinated frame loop stages, camera accumulators, LOD/DRS governor, and 2D/3D draw orchestration.

import { loop, request, later } from './loop.js';
import { perf } from './perf.js';
import { flag } from './flags.js';
import { encode, cutsOf, badDiagram, sigText } from './model.js';
import { scene, ribOf, protoStats as sceneStats } from './pattern.js';
import { rippleStep } from './prints.js';
import { weave } from './weave.js';
import { fixedEuclidFigures, commasSphere, CORNER_SIZE, usesRimsFor } from './commas.js';
import { pose, capOf, retarget, mix } from './figure.js';
import { PEIRCE_TILE, PEIRCE_PERIOD, isSphereDiscChart } from './sphere-chart.js';
import { euclidSubtype } from './euclid-chart.js';
import { I3, apply } from './hyp.js';
import { keyOf, areaOfState } from './tree.js';
import { genLog, genIsZero, psuMaxTravel, buildPlaneLattice, eI, eMul, eLog, eIsId } from './vendor/motion/motion-60hz.js';
import { psuI, psuMul, psuInv } from './vendor/psu.js';
import { rampedMotion } from './chain-gl-geom.js';
import { modelOf } from './flat.js';
import { modelOfEuclid } from './euclidean.js';
import { sceneSphere } from './sphere.js';
import { sphereDeltaOmega } from './sphere-gl.js';
import { markUnits, isRingOrder } from './marks.js';
import { isMotif, usesScrollLayout } from './motifs.js';
import { geoWorker, serializeModel } from './geo-worker-client.js';
import { rimsMapToCollar } from './page-scene.js';

export const DRS_REST_MS = 120;
export const DRS_DWELL_MS = 260;
const NAME_REST = 180;
const NOOP_GPU = () => {};
const EMPTY_SEL = { cones: new Set(), cuts: new Set() };
const EMPTY_COMMAS = { polys: [], frames: [], size: [], usesRims: [] };
const ID = [1, 0, 0, 0, 1, 0, 0, 0, 1];
const TILER_SYNC_COSH = Math.cosh(0.12);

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
    prevLpPanY: 0,
    slideDelta: 0,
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
    slot.prevLpPanY = snap ? (snap.lpPanY || 0) : 0;
    slot.slideDelta = 0;
  };

  return {
    frame,
    fid,
    // A mouse lift finishes the drag immediately, between two draws. Start the next exposure here, before the
    // camera changes, so the first coast frame also covers that last piece of the drag.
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
    getModel,
    getFeats,
    getFeatAt,
    getPrint,
    getSel,
    getActive,
    getPv,
    getProbe,
    clearProbe,
    getMoves,
    getMovedAt,
    getMainTab,
    getChartKind,
    getSphereChart,
    getUhpAngle,
    getRiemannView,
    getLpPanY,
    getPatZoom,
    getSlideUntil,
    getPendingSlide,
    getGlide,
    getPhases,
    getPhaseAt,
    setPhaseAt,
    getNow3,
    setNow3,
    setLayout,
    setLayoutStale,
    getSharpAnchor,
    setSharpAnchor,
    getCollar,
    setCollar,
    getCollarFor,
    setCollarFor,
    getCollarFast,
    setCollarFast,
    getSc,
    setSc,
    getScStale,
    setScStale,
    getTagsSeeded,
    setTagsSeeded,
    getDirty2,
    setDirty2,
    getDirty3,
    setDirty3,
    getTwisting,
    getEyeAt,
    setEyeAt,
    getGuestFrame,
    getGuestFigure,
    getCuffSet,
    setCuffSet,
    getCutInkCached,
    getActiveTouchPtrs,
    getLastGestureTouch,
    getFlagsSnap,
    getKnobsSnap,
    ensureGeoFresh,
    ensureLayoutFresh,
    ensureCommas,
    layCorners,
    figureTheta,
    viewOf,
    activeChart,
    activeEuclidChart,
    isFrieze,
    isRosette,
    isDark,
    shown2,
    shown3,
    isDecomposing,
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
    settleAll,
    refreshPreview,
    touch,
    setInTick,
    getTimes,
    isFeat,
  } = deps;

  const { spanCollars, spanScene, spanWeave, spanDiscDraw, spanGl3Pose } = spans;
  const spanGl3Draw = spans.spanGl3Draw || perf.registerStage('gl3.draw');
  const spanWavesRender = spans.spanWavesRender || perf.registerStage('waves.render');
  const { meter, governor, afterFrameFidelity } = pageFidelity;
  const { wv, weaveOf, chainOf, buildSceneForCurrent } = sceneCtrl;

  const camAcc = createCameraAccumulator();

  let bareFluidRimKey = '';
  let lastFrameReproj = false;
  let lastFrameBlurred = false;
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
    const m = getModel();
    if (!res || !res.ok || !res.rims || !m || m.kind !== 'H') return;
    const print = getPrint();
    const curKey = (fluidy() && !fluid.hasDomain() ? 'chain' : print.kind) + '|' + encode(m);
    if (res.key !== curKey) return;
    const converted = rimsMapToCollar(res.rims, getFeats());
    workerCollarCache.key = res.key;
    workerCollarCache.fast = !!res.fast;
    workerCollarCache.collar = converted;
    if (getCollarFor() === curKey && getCollarFast() && !res.fast) {
      setCollar(converted);
      setCollarFor(curKey);
      setCollarFast(false);
      fstate.fastCollar = false;
      if (shown2()) { setDirty2(true); request(); }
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

  const fstate = {
    hadSlide: false,
    hadPhase: false,
    fluidRunning: false,
    fluidShutNow: false,
    animating: false,
    preScene: null,
    moved0: 0,
    didMove: false,
    zoomChanged: false,
    zoomLogDelta: 0,
    motion: null,
    keepMoving: false,
    restSnap: false,
    drewNonFluid2: false,
    drewSurface3: false,
    fastCollar: false,
    inLodStill: false,
  };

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
    const m = getModel();
    tilerSync.model = m || null;
    tilerSync.epoch = m && m.geo ? (m.geo.camEpoch || 0) : 0;
    tilerSync.cam = m && m.geo && m.geo.cam ? m.geo.cam.slice() : null;
    if (Number.isFinite(rVal) && rVal > 0) tilerSync.r = rVal;
  }
  function tilerNeedsSync() {
    const m = getModel();
    if (!m || m !== tilerSync.model || m.kind !== 'H' || m.st.elementary || !m.geo || !m._tiler) return false;
    if ((m.geo.camEpoch || 0) !== tilerSync.epoch) return true;                   // (Centre too, which lets the camera go: the list is made again at rest, before the next motion wants it)
    if (!m.geo.cam) return false;
    const p = tilerSync.cam, c = m.geo.cam;
    if (!p) return true;
    return (p[8] * c[8] - p[6] * c[6] - p[7] * c[7]) > TILER_SYNC_COSH;
  }
  function scheduleTilerEpochSyncIfNeeded(chartNow) {
    if (chartNow === 'uhp' || !tilerNeedsSync()) return;
    later('tiler.epochSync', () => {
      const m = getModel();
      if (activeChart() === 'uhp' || !tilerNeedsSync()) return;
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
      setDirty2(true);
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
    if (disc.fading()) { setDirty2(true); if (fluidOn) fluid.setOverlayDirty(true); request(); }
    else if (!restNow) scheduleRestRedraw(Math.max(16, NAME_REST - (tNow - getMovedAt())) + 8, fluidOn);
  }

  function scheduleGovRest() {
    clearTimeout(govRestTimer);
    govRestTimer = setTimeout(() => {
      govRestTimer = 0;
      if (!getModel() || getPhases().length > 0 || !!getGlide() || !!playCtrl.getPlay() || disc.moving() || disc.holding()) return;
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
        setDirty2(true);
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
    const m = getModel();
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
    if (cutsOf(m).some((c) => c.mir !== undefined || c.cross !== undefined || c.arc !== undefined || c.crown !== undefined || c.halfFunnel !== undefined)) return true;
    return feats.some((f) => f && f.kind !== 'port');
  }

  function isFluidBare() {
    const m = getModel();
    return !!(
      fluidy() &&
      fluid &&
      fluid.hasDomain() &&
      fluid.isActive() &&
      m &&
      m.kind !== 'B' &&
      (!marksOn() || !modelHasDrawableMarks(m, getFeats())) &&
      !isDecomposing() &&
      getSel().length === 0 &&
      getActive() === null &&
      !getPv() &&
      !getProbe() &&
      !disc.fading() &&
      !fluidHasStructuralOverlay()
    );
  }

  function bareFluidRimKeyFor() {
    const m = getModel();
    const box = disc.rect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const chartNow = activeChart();
    const patZoom = getPatZoom();
    const noRim = !m || m.kind === 'B'
      || (m.kind === 'E' && chartNow !== 'proj' && chartNow !== 'riemann')
      || (m.kind === 'S' && !isSphereDiscChart(chartNow));
    let zoomKey = patZoom.toFixed(4);
    if (noRim) {
      zoomKey = 'norim';
    } else if ((m.kind === 'H' && (chartNow === 'disc' || chartNow === 'klein')) || (m.kind === 'S' && isSphereDiscChart(chartNow))) {
      const rpx = typeof disc.Rpx === 'function' ? disc.Rpx() : 0;
      const cornerR = Math.hypot(box.width * 0.5, box.height * 0.5) + 2;
      if (rpx > cornerR) zoomKey = 'offscreen';
    }
    return `${m.kind}|${chartNow}|${getUhpAngle()}|${zoomKey}|${isDark() ? 1 : 0}|${marksOn() ? 1 : 0}|${Math.round(box.width)}|${Math.round(box.height)}|${dpr}`;
  }

  function snapshotCamera() {
    const m = getModel();
    const ec = m && m.kind === 'E' ? activeEuclidChart() : '';
    return {
      sphereView: m && m.kind === 'S' && m.st && m.st.view ? m.st.view : null,
      peircePan: m && m.kind === 'S' && getSphereChart() === 'peirce' && m.st && m.st.peircePan ? m.st.peircePan : null,
      riemannView: m && m.kind === 'E' && ec === 'riemann' ? getRiemannView() : null,
      lpPanY: m && m.kind === 'E' && ec === 'logpolar' ? getLpPanY() : 0,
    };
  }

  function draw2BareFluid() {
    ensureGeoFresh();
    const m = getModel();
    const times = getTimes();
    const chartKind = getChartKind();
    const sphereChart = getSphereChart();
    const uhpAngle = getUhpAngle();
    const riemannView = getRiemannView();
    const lpPanY = getLpPanY();
    const patZoom = getPatZoom();
    const feats = getFeats();
    disc.kind = m.kind;
    const subE = m.kind === 'E' ? (euclidSubtype(m) || 'wallpaper') : null;
    if (subE && disc.setEuclidSubtype) disc.setEuclidSubtype(subE);
    disc.setChart(activeChart(), uhpAngle);
    lastDrawnDark = isDark();
    if (m.kind === 'S') disc.setPeircePan(m.st.peircePan);
    if (m.kind === 'E') {
      if (disc.setRiemannView) disc.setRiemannView(riemannView);
      if (disc.setLpPanY) disc.setLpPanY(lpPanY);
    }
    const rimKey = bareFluidRimKeyFor();
    times.collars = 0;
    times.scene = 0;
    times.weave = 0;
    setScStale(true);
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
          kind: m.kind, chart: activeChart(), uhpAngle,
          euclidSubtype: subE, riemannView, lpPanY, cellScale: disc.cellScale,
          scene: emptySc, weave: null, woven: false,
          collar: [], levelGap: 0, commas: EMPTY_COMMAS,
          colors: [], orders: [], markUnit: null, sel: EMPTY_SEL,
          mark: null, preview: null, names: [], rest: true, dark: isDark(), over: false,
          cutInk: getCutInkCached(), motion: null, lod: 0, drsTier: 0, fluid: true,
          fluidOverlaySkip: false, marks: marksOn(), zoom: patZoom,
        });
      }
    } finally {
      perf.endSpan(spanDiscDraw, finishChainGl);
    }
    bareFluidRimKey = rimKey;
    times.paint = performance.now() - t2;
  }

  function draw2(preRaw = null, motion = null, allowOnlyLines = false) {
    bareFluidRimKey = '';
    setScStale(false);
    ensureGeoFresh();
    const m = getModel();
    const feats = getFeats();
    const featAt = getFeatAt();
    const print = getPrint();
    const sel = getSel();
    const active = getActive();
    const pv = getPv();
    const probe = getProbe();
    const moves = getMoves();
    const movedAt = getMovedAt();
    const slideUntil = getSlideUntil();
    const pendingSlide = getPendingSlide();
    const glide = getGlide();
    const chartKind = getChartKind();
    const sphereChart = getSphereChart();
    const uhpAngle = getUhpAngle();
    const riemannView = getRiemannView();
    const lpPanY = getLpPanY();
    const patZoom = getPatZoom();
    const decomposing = isDecomposing();
    const times = getTimes();

    // Clocks and Scrolls share a canvas under the marks, as the fluid prints do.
    const scrollLayout = usesScrollLayout(print.kind);
    const fluidOn = (fluidy() && fluid.hasDomain()) || scrollLayout;
    const effectiveStrands = strandy() || (fluidy() && !fluidOn);
    const outlineStrands = !effectiveStrands && figured(print.kind) && !fluidOn && m.kind !== 'B';
    const wantCollar = effectiveStrands || outlineStrands;
    const encKey = encode(m), key = (fluidy() && !fluidOn ? 'chain' : outlineStrands ? 'outlines' : print.kind) + '|' + encKey, t0 = performance.now();
    const sliding = !inLodStill && t0 < slideUntil;
    // Only hyperbolic Voronoi uses the shorter neighbour search. Other
    // prints have no worker refinement, so keep the ordinary outlines.
    const fastCollar = effectiveStrands && sliding && m.kind === 'H' && (fluidy() || print.kind === 'chain');
    fstate.fastCollar = Boolean(fastCollar);
    fstate.inLodStill = Boolean(inLodStill);
    if (m.kind === 'B') {
      disc.kind = 'B';
      const badSc = { kind: 'B', cones: [], lines: [] };
      setSc(badSc);
      perf.startSpan(spanDiscDraw);
      try {
        disc.draw({ kind: 'B', bad: badDiagram(m.st), scene: badSc, collar: [], colors: feats.map((x) => x.color), names: [], dark: isDark(), zoom: patZoom });
      } finally {
        perf.endSpan(spanDiscDraw, finishChainGl);
      }
      return;
    }
    const builtCollars = wantCollar && (key !== getCollarFor() || getCollarFast() !== fastCollar);
    if (builtCollars) {
      perf.startSpan(spanCollars);
      try {
        if (!fastCollar && workerCollarCache.key === key && !workerCollarCache.fast && workerCollarCache.collar) {
          setCollar(workerCollarCache.collar);
          setCollarFor(key);
          setCollarFast(false);
          times.collars = performance.now() - t0;
        } else {
          setCollar(chainOf({ ...(fastCollar ? { fast: true, slider: true } : null), ...(outlineStrands ? { outlines: true } : null) }));
          setCollarFor(key);
          setCollarFast(fastCollar);
          times.collars = performance.now() - t0;
          if (fastCollar && flag('slider.worker')) {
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
    if (!wantCollar) { setCollarFast(false); fstate.fastCollar = false; }
    const collar = getCollar();
    disc.kind = m.kind;
    const subE = m.kind === 'E' ? (euclidSubtype(m) || 'wallpaper') : null;
    if (subE && disc.setEuclidSubtype) disc.setEuclidSubtype(subE);
    disc.setChart(activeChart(), uhpAngle);
    lastDrawnDark = isDark();
    if (m.kind === 'E') {
      if (disc.setRiemannView) disc.setRiemannView(riemannView);
      if (disc.setLpPanY) disc.setLpPanY(lpPanY);
    }
    if (m.kind === 'S') {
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
      const useSphereGL = !fluidOn && disc.chainGL() && flag('sphere.gl');
      const skipViewScene = (useSphereGL || (fluidOn && !marksOn() && !decomposing)) && !!(motion || disc.moving() || glide || playCtrl.getPlay());
      const t1 = performance.now();
      let sc = getSc();
      if (skipViewScene) {
        setScStale(true);
        times.scene = 0;
      } else {
        const vS = m.st.view;
        const cv = sphereViewSceneCache && sphereViewSceneCache.view;
        const hitViewSc = !!(sphereViewSceneCache && sphereViewSceneCache.key === sKey && vS && cv && vS.every((v, i) => v === cv[i]));
        if (hitViewSc) {
          sc = sphereViewSceneCache.sc;
          setSc(sc);
          recordConesTiming(sc, null);
        } else {
          perf.startSpan(spanScene);
          try {
            sc = scene(m, 2);
            setSc(sc);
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
      if (figured(print.kind) && !fluidOn) {
        if (!sphereCanonCache.commas || sphereCanonCache.commasStyle !== styleOf()) { sphereCanonCache.commas = commasSphere(m.st, styleOf()); sphereCanonCache.commasStyle = styleOf(); }
        sphereCommas = sphereCanonCache.commas;
      }
      let sphereWeave = null;
      if (woven() && !fluidOn) {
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
        if (print.kind === 'kagome') {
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
      const restS = !disc.moving() && !disc.holding() && !glide && !playCtrl.getPlay() && !pendingSlide && performance.now() - movedAt >= NAME_REST;
      const sphereDrawOpts = {
        kind: 'S', sphereChart, peircePan: m.st.peircePan, scene: skipViewScene ? null : sc, sphereCanonScene: sphereCanonCache.canonScene,
        sphereView: m.st.view, sphereCommas, sphereWeave,
        woven: print.kind === 'kagome',
        collar: wantCollar ? collar : [],
        ribbon: ribOf(m),
        colors: feats.map((x) => x.color),
        orders: feats.map((x) => ((x.kind === 'cone' || x.kind === 'corner') && Number.isFinite(x.order) ? x.order : 0)),
        sel: { cones, cuts: new Set() },
        names: feats.map((x) => (!decomposing ? null : x.name)),
        dark: isDark(), motion, rest: restS,
        fluid: fluidOn, marks: marksOn(), zoom: patZoom,
      };
      perf.startSpan(spanDiscDraw);
      try {
        disc.draw(sphereDrawOpts);
      } finally {
        perf.endSpan(spanDiscDraw, finishChainGl);
      }
      if (!fluidOn && !inLodStill) fstate.drewNonFluid2 = true;
      const tEndS = performance.now();
      finishRestTimer(restS, tEndS, fluidOn);
      if (restS && !fluidOn && marksOn() && disc.warmSphereMarks) {
        const box2S = disc.rect();
        const dprS = Math.min(2, (typeof window !== 'undefined' && window.devicePixelRatio) || 1);
        // (the zoom by halves: the marks of a zoomed globe are cut anew at each, sphere-gl.js)
        const warmKeyS = `${encKey}|${print.kind}|${sphereChart}|${isDark() ? 1 : 0}|${marksOn() ? 1 : 0}|${Math.round(box2S.width)}|${Math.round(box2S.height)}|${dprS}|${Math.round(patZoom * 2)}`;
        if (draw2.warmedKey !== warmKeyS) {
          draw2.warmedKey = warmKeyS;
          setTimeout(() => {
            if (getModel() && draw2.warmedKey === warmKeyS && !disc.moving() && !getGlide() && !playCtrl.getPlay()) {
              try { if (disc.prepareGLTargets) disc.prepareGLTargets(); } catch { /* ignore */ }
              try { if (disc.warmSphereMarks) disc.warmSphereMarks(sphereDrawOpts); } catch { /* ignore */ }
            }
          }, 16);
        }
      }
      if (restS && !playCtrl.hasWarmLine()) deps.schedulePlayWarm(380);
      times.paint = tEndS - t2;
      return;
    }

    const t1 = performance.now();
    let raw, frames, euclidCommas = null, onlyLinesUsed = false, sceneR = 0;
    const nF = feats.length;
    const isMD = m.kind === 'H' && !!m.st.mirrorDouble;
    const extraCorners = m.kind === 'H' && !isMD ? m.st.corners || [] : [];
    const crownOf = (k) => feats.find((x) => x.kind === 'crown' && x.corners.includes(k));
    const movingOverlay = !!(motion || disc.moving() || disc.holding() || glide || playCtrl.getPlay() || fstate.zoomChanged);
    const rest = !disc.moving() && !disc.holding() && !glide && !playCtrl.getPlay() && !pendingSlide && t1 - movedAt >= NAME_REST;
    const box2 = disc.rect();
    const dpr2 = Math.min(2, window.devicePixelRatio || 1);
    const chartNow = activeChart();
    const anchorKey = `${encKey}|${print.kind}|${chartNow}|${isDark() ? 1 : 0}|${marksOn() ? 1 : 0}|${Math.round(box2.width)}|${Math.round(box2.height)}|${dpr2}`;
    const isWallpaper = m.kind === 'E' && !isFrieze(m) && !isRosette(m);
    const domProbeOpts = (
      flag('domain.gl') &&
      disc.canUseDomainGL &&
      !inLodStill &&
      !fluidOn &&
      !paneBridge.on &&
      !woven() &&
      !probe &&
      !sliding &&
      !pendingSlide &&
      (m.kind === 'H' || (isWallpaper && !(activeEuclidChart() === 'plane' && patZoom < 0.6)))
    ) ? {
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
      ...(m.kind === 'E' ? { riemannView, lpPanY, cellScale: disc.cellScale, euclidSubtype: 'wallpaper' } : null),
    } : null;
    const domainGLSupported = !!(domProbeOpts && disc.canUseDomainGL(domProbeOpts));
    const isDomainGLCrisp = !!(domainGLSupported && disc.isDomainGLCrisp && disc.isDomainGLCrisp(domProbeOpts));
    // (the number in the ring of an order of 10 or more, and the ticks across the waist of a surface with two ends:
    // the pane lays them over the picture at rest, and the folding painter has neither in its picture of one cell. So
    // the pane needs the list of their places, at every rest)
    const ringsAtRest = !!(rest && marksOn() && feats.some((x) => (x.kind === 'cone' || x.kind === 'corner') && isRingOrder(x.order)));
    const ticksAtRest = !!(rest && m.kind === 'H' && m.st && m.st.elementary && marksOn() && print.kind === 'chain');
    const allowFiguredRest = !(rest && figured(print.kind) && !flag('commas.glRest'));
    // (a colour symmetry, color-sym.js: the folding painter is the one that knows which triangle shows which
    // permutation of the inks. So it paints the pattern at every zoom and at rest too: where its picture of the
    // ground is stretched it is a little soft, and still in the right colours. Until Wed 9 Dec 2026 the other
    // painter took over there, and the colouring went out as the zoom came in.)
    const symPainted = !!(m.kind === 'H' && m.st && m.st.colorSym);
    // (the half-plane moves by the folding painter, whose bands come out as wide there as in the still picture,
    // domain-gl.js, bakeField. A funnel's tint and the line at its edge are in no such field: they swelled as a hand came
    // down. Where Voronoi has one, the painter of the still picture draws the moving one too: there are few copies to draw.)
    const onePainter = m.kind === 'H' && chartNow === 'uhp' && !symPainted && print.kind === 'chain' && !!m.st && ((m.st.F || 0) > 0 || (m.st.halfFunnels || 0) > 0);
    const zoomStretchedDom = !isDomainGLCrisp && !symPainted && ((m.kind === 'H' && chartNow !== 'uhp') || (m.kind === 'E' && activeEuclidChart() === 'plane'));
    // ONE PAINTER FOR THE PICTURE AT REST AND IN MOTION: the two do not draw one thickness (a band is held to 11 px on
    // the screen by the one, and in the cell's own picture by the other), so wherever one took over from the other the
    // bands, the marks and the outlines changed. Until Sat 12 Dec 2026 the folding one drew every motion and the other
    // one the rest: with the scissors on (since Thu 10 Dec: 4 to 28 % of the picture changed as a hand came down and
    // again when it let go, and the chosen features lost their yellow line meanwhile), and with them off where an
    // order is 10 or more (5 to 10 %) and on the surfaces with two ends (1 %). Now the folding one draws both wherever
    // it is sharp enough for rest.
    // Except with the scissors on where there is a cut, seen or not yet: a slider makes a new surface at every step, too
    // fast for an atlas of its cell, so the other painter draws a slider's way, and with it the rest before and after
    // and every drag. It costs no more there (the copies are walked at each frame for their names), but for the prints
    // with figures on the few smallest mirror surfaces (*2223, 2*23 and their like), where it draws so many that the
    // folding one keeps them, in the charts where that one draws the rest too.
    // And except where the cell is so large that its picture is coarse at the cell's ends (domain-gl.js, farTexels): the
    // other painter draws such a surface always. It has few copies in the picture.
    const cellTooLarge = !!(domainGLSupported && m.kind === 'H' && !symPainted && disc.isDomainGLCoarse && disc.isDomainGLCoarse(domProbeOpts));
    const manyFigures = () => { const area = figured(print.kind) && chartNow !== 'uhp' ? areaOfState(m.st) : 0; return area > 0 && area < 1; };
    const strandsOnly = cellTooLarge || (decomposing && (m.kind === 'E'
      ? isWallpaper && activeEuclidChart() === 'plane'
      : m.kind === 'H' && !symPainted && !!m.st.cuts && Object.keys(m.st.cuts).length > 0 && !manyFigures()));
    // The Voronoi of the hyperbolic plane and of the flat one goes by one rule under Play, in its last exposure and at
    // rest (n-1208-141348: "3333's Voronoi animation pops when paused"). On the half-plane too the folding painter draws
    // it at rest and in motion where no mark is shown, with the bands as wide as the other painter has them (domain-gl.js,
    // bakeField). With the marks shown it draws the motion, the marks over it (marksOverUhp), and the other one the rest:
    // that one takes four times as long for a frame of a drag there.
    const steadyVoronoi = print.kind === 'chain' && (m.kind === 'H' || chartNow === 'plane');
    const useDomainGLNow = domainGLSupported && !strandsOnly && !onePainter && (symPainted || (steadyVoronoi
      ? isDomainGLCrisp || (chartNow === 'uhp' && (!marksOn() || !rest || movingOverlay))
      : (!rest && !zoomStretchedDom)
      || (movingOverlay && !zoomStretchedDom)
      || (allowFiguredRest && isDomainGLCrisp)
      || (m.kind === 'E' && activeEuclidChart() !== 'plane')
    ));
    const sharpAnchor = getSharpAnchor();
    if (
      !useDomainGLNow &&
      m.kind === 'H' &&
      (chartKind === 'disc' || chartKind === 'klein') &&
      !fluidOn &&
      !paneBridge.on &&
      !decomposing &&
      !sel.length &&
      active === null &&
      !pv &&
      !probe &&
      !rest &&
      !sliding &&
      !pendingSlide &&
      !inLodStill &&
      !disc.fading() &&
      !builtCollars &&
      sharpAnchor &&
      sharpAnchor.key === anchorKey &&
      sharpAnchor.geo === m.geo &&
      sharpAnchor.moves === moves &&
      sharpAnchor.fullDisc &&
      disc.canReprojectGL && disc.canReprojectGL()
    ) {
      const acc = sharpAnchor.accH;
      const dCum = 2 * Math.asinh(Math.hypot(acc[2], acc[3]));
      const zRatio = patZoom / Math.max(1e-6, sharpAnchor.zoom);
      const travelPx = motion && motion.open > 0 ? psuMaxTravel(motion.X, motion.open) * disc.Rpx() : 0;
      const isRotGen = !!(motion && motion.X && Math.abs(motion.X.k || 0) > 1e-4 && Math.hypot(motion.X.br || 0, motion.X.bi || 0) <= 0.25 * Math.abs(motion.X.k || 0));
      const pureRot = isRotGen && dCum <= 0.08 && Math.abs(zRatio - 1) < 1e-4 && travelPx >= 0.75;
      const slowOrTouchReproj = (lodGov && lodGov.jsEma > 4.5) || pageFidelity.isMobileFidelityDevice();
      const fastDragAlt = slowOrTouchReproj && !!motion && travelPx >= 1.5 && patZoom <= 1.05 && Math.abs(zRatio - 1) < 1e-4 && dCum <= 0.35 && sharpAnchor.reused < 2;
      const zoomAlt = fstate.zoomChanged && patZoom <= 1.15 && zRatio >= 0.85 && zRatio <= 1.18 && dCum <= 0.22 && sharpAnchor.reused < 1;
      if (pureRot || fastDragAlt || zoomAlt) {
        const reprojPsu = psuInv(acc);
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
          setScStale(true);
          lastFrameReproj = true;
          times.scene = 0;
          times.weave = 0;
          times.paint = performance.now() - t1;
          perf.addCount('reprojFrames', 1);
          const liR = disc.lodInfo ? disc.lodInfo() : { blurPasses: 0, drsScale: 1, patScale: 1 };
          protoStats.blurPasses += liR.blurPasses || 0;
          if (liR.blurPasses) perf.addCount('blurPasses', liR.blurPasses);
          if (!fluidOn && !inLodStill) fstate.drewNonFluid2 = true;
          scheduleRestRedraw(Math.max(16, NAME_REST - (performance.now() - movedAt)) + 8, false);
          return;
        }
      }
    }
    lastFrameReproj = false;
    const useOnlyLines = !!(
      allowOnlyLines &&
      !inLodStill &&
      fluidOn &&
      !marksOn() &&
      !sel.length &&
      active === null &&
      !pv &&
      !probe &&
      !disc.fading() &&
      !rest &&
      (!decomposing || getTagsSeeded())
    );
    const cones = new Set(sel.filter(isFeat).map((e) => featAt.get(keyOf(e)).i)), cuts = new Set(sel.filter((e) => !isFeat(e)).map((e) => e.c));
    for (const c of cuts) for (const f of carvedSide(c)) cones.add(f);
    for (const x of feats) if (x.kind === 'crown' && cones.has(x.i)) for (const k of x.corners) cones.add(nF + k);
    const needMarkUnitsNow = marksOn() || cones.size > 0 || active !== null;
    // (the half-plane's marks are never in the folding painter's picture: they are drawn over it, from a scene of the
    // marks alone. Until Sat 12 Dec 2026 it moved without one, and the marks went as a hand came down and came back when
    // it let go.)
    const marksOverUhp = marksOn() && m.kind === 'H' && chartNow === 'uhp';
    const needSceneForMore = !!(decomposing || cones.size > 0 || cuts.size > 0 || active !== null || (sel.length === 2 && pv) || disc.fading() || ringsAtRest || ticksAtRest);
    const needOverlayScene = marksOverUhp || needSceneForMore;
    const marksAlone = useDomainGLNow && marksOverUhp && !needSceneForMore && !preRaw && !rest;
    const skippedSceneForDomain = useDomainGLNow && !needOverlayScene && (!rest || !needMarkUnitsNow || (encKey === markUnitsFor && !!markUnitsCached));
    // Clocks walks its own tiles. An unmarked view needs no second walk
    // while its only labels are settled points already moved by disc.carry.
    // Rebuild at rest to pick new labels, and before any hit test.
    const simpleMovingScrolls = scrollLayout && movingOverlay && !rest &&
      !inLodStill && !paneBridge.on && !preRaw && !sliding && !pendingSlide &&
      !needMarkUnitsNow && !sel.length && !pv && !probe && !disc.fading() && !fluidHasStructuralOverlay();
    const carryNames = simpleMovingScrolls && decomposing && m.kind === 'H' && !!motion &&
      !fstate.zoomChanged && getTagsSeeded() && disc.canCarryNames();
    if (skippedSceneForDomain || (simpleMovingScrolls && (!decomposing || carryNames))) {
      const emptySc = makeEmptyScene(m.kind);
      setSc(emptySc);
      raw = emptySc;
      frames = [];
      euclidCommas = (m.kind === 'E' && m.euclid && figured(print.kind)) ? fixedEuclidFigures(m.st, styleOf()) : null;
      onlyLinesUsed = false;
      sceneR = 0;
      setScStale(true);
      times.scene = 0;
      times.cones = 0;
      if (rest) scheduleTilerEpochSyncIfNeeded(chartNow);
    } else {
      perf.startSpan(spanScene);
      try {
        const built = buildSceneForCurrent(preRaw, sliding, movingOverlay, useOnlyLines, marksAlone);
        raw = built.raw;
        frames = built.frames;
        euclidCommas = built.euclidCommas;
        onlyLinesUsed = !!built.onlyLines;
        sceneR = built.rBase || 0;
        if (onlyLinesUsed) scheduleTilerEpochSyncIfNeeded(chartNow);
        else if (!marksAlone) noteTilerSceneBuilt(built.rBase);
        recordConesTiming(getSc(), t1);
      } finally {
        perf.endSpan(spanScene, NOOP_GPU);
      }
    }
    let scNow = getSc();
    if (probe) { const pr = probe; clearProbe(); if (shown2()) hint(pr.id, movedInSight(pr.before, scNow.cones)); }
    const t2 = performance.now();
    const weaving = woven(), bare = effectiveStrands || weaving || fluidOn;
    let commasArg;
    if (onlyLinesUsed) {
      commasArg = EMPTY_COMMAS;
    } else if (euclidCommas) {
      commasArg = {
        polys: bare ? euclidCommas.polys.map(() => null) : euclidCommas.polys,
        frames: euclidCommas.frames,
        size: euclidCommas.size,
        usesRims: euclidCommas.usesRims,
        under: bare || !isMotif(print.kind) ? null : euclidCommas.under,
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
    const marked = active !== null ? new Set(carvedSide(active)) : null, mark = weaving && cones.size ? new Set([...cones, ...(marked || [])]) : marked;
    const needMarkUnits = !onlyLinesUsed && (marksOn() || cones.size > 0 || active !== null);
    if (needMarkUnits && !skippedSceneForDomain && (encKey !== markUnitsFor || !markUnitsCached)) {
      markUnitsCached = markUnits(scNow.cones, nF + extraCorners.length, m.kind === 'H');
      markUnitsFor = encKey;
    }
    const thetaNow = figureTheta();
    const fluidDomainNow = fluid.domain ? fluid.domain() : null;
    const captureSharp = !!(
      fstate.zoomChanged &&
      m.kind === 'H' &&
      (chartKind === 'disc' || chartKind === 'klein') &&
      !fluidOn &&
      !paneBridge.on &&
      !decomposing &&
      !sel.length &&
      active === null &&
      !pv &&
      patZoom <= 1.05
    );
    // The pane takes the Clocks at full resolution throughout the shutter (disc.js).
    // Keep the marks in that same detail tier. In particular, a change of speed
    // should not resample their curves or switch the labels to a coarser layout.
    const fullOverlay = scrollLayout;
    const drawOptsBase = {
      kind: m.kind, chart: chartNow, uhpAngle, scene: scNow, weave: wovenGroups, woven: print.kind === 'kagome',
      ...(m.kind === 'E' ? { euclidSubtype: subE || 'wallpaper', riemannView, lpPanY, cellScale: disc.cellScale } : null),
      collar: wantCollar ? collar : [],
      levelGap: print.kind === 'ripples' ? rippleStep(m) : 0,
      commas: commasArg,
      colors: feats.map((x) => x.color).concat(extraCorners.map((_, k) => (crownOf(k) || { color: '#555' }).color)),
      orders: feats.map((x) => ((x.kind === 'cone' || x.kind === 'corner') && Number.isFinite(x.order) ? x.order : 0)).concat(extraCorners.map((p) => (Number.isFinite(p) ? p : 0))),
      markUnit: needMarkUnits && markUnitsFor === encKey ? markUnitsCached : null, sel: { cones, cuts }, mark,
      preview: sel.length === 2 ? pv : null,
      names: feats.map((x) => (!decomposing || x.kind === 'crown' ? null : x.name)).concat(extraCorners.map(() => null)),
      carryNames,
      rest, dark: isDark(), over: paneBridge.on, cutInk: getCutInkCached(),
      motion: fullOverlay && motion ? { ...motion, keepTent: true } : motion,
      lod: fullOverlay ? 0 : onlyLinesUsed ? Math.max(lodGov.lod, 0.3) : lodGov.lod,
      drsTier: fullOverlay ? 0 : lodGov.drsTier, fluid: fluidOn, fluidOverlaySkip: false, marks: marksOn(), zoom: patZoom, sceneR,
      captureSharp,
      model: m, theta: thetaNow, domain: fluidDomainNow, print: print.kind, st: m.st,
      useDomainGL: useDomainGLNow,
    };
    perf.startSpan(spanDiscDraw);
    try {
      disc.draw(drawOptsBase);
      if (skippedSceneForDomain && !disc.chainGL()) {
        const built = buildSceneForCurrent(preRaw, sliding, movingOverlay, useOnlyLines);
        raw = built.raw;
        frames = built.frames;
        euclidCommas = built.euclidCommas;
        onlyLinesUsed = !!built.onlyLines;
        sceneR = built.rBase || 0;
        if (!onlyLinesUsed) noteTilerSceneBuilt(built.rBase);
        scNow = getSc();
        recordConesTiming(scNow, t1);
        if (needMarkUnits && (encKey !== markUnitsFor || !markUnitsCached)) {
          markUnitsCached = markUnits(scNow.cones, nF + extraCorners.length, m.kind === 'H');
          markUnitsFor = encKey;
        }
        disc.draw({ ...drawOptsBase, scene: scNow, markUnit: needMarkUnits ? markUnitsCached : null, sceneR, useDomainGL: false });
      }
      if (!onlyLinesUsed && decomposing) setTagsSeeded(true);
      if (
        m.kind === 'H' &&
        (chartKind === 'disc' || chartKind === 'klein') &&
        !fluidOn &&
        !paneBridge.on &&
        !decomposing &&
        !sel.length &&
        active === null &&
        !pv &&
        disc.canReprojectGL && disc.canReprojectGL()
      ) {
        const rpxNow = disc.Rpx();
        setSharpAnchor({
          key: anchorKey,
          geo: m.geo,
          moves,
          accH: psuI(),
          zoom: patZoom,
          Rpx: rpxNow,
          fullDisc: 2 * rpxNow <= Math.min(box2.width, box2.height) - 4,
          reused: 0,
        });
      } else {
        setSharpAnchor(null);
      }
    } finally {
      perf.endSpan(spanDiscDraw, finishChainGl);
    }
    times.paint = performance.now() - t2;
    const jsFrame = times.scene + times.paint + times.weave + times.collars;
    if ((!!motion || disc.moving() || !!glide || !!playCtrl.getPlay()) && !builtCollars && times.collars === 0) {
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
    if (!fluidOn && !inLodStill) fstate.drewNonFluid2 = true;
    finishRestTimer(rest, performance.now(), fluidOn);
    if (rest && (domainGLSupported || disc.prepareGLTargets)) {
      const warmKey = anchorKey;
      if (draw2.warmedKey !== warmKey) {
        draw2.warmedKey = warmKey;
        const warmOpts = domainGLSupported && !useDomainGLNow && !strandsOnly ? { ...drawOptsBase, motion: null, useDomainGL: true } : null;
        setTimeout(() => {
          if (getModel() && draw2.warmedKey === warmKey && !disc.moving() && !getGlide() && !playCtrl.getPlay()) {
            try { if (disc.prepareGLTargets) disc.prepareGLTargets(); } catch { /* ignore */ }
            try { if (warmOpts && disc.warmDomainGL) disc.warmDomainGL(warmOpts); } catch { /* ignore */ }
            try { if (warmOpts && marksOverUhp && !onePainter) buildSceneForCurrent(null, false, true, false, 'ahead'); } catch { /* ignore */ }
          }
        }, 16);
      }
    }
    if (rest && m && m.kind !== 'B' && !playCtrl.hasWarmLine()) deps.schedulePlayWarm(380);
  }

  function draw3(now, pace = null) {
    ensureLayoutFresh();
    perf.startSpan(spanGl3Pose);
    try {
      // (guest: the figure as Unfold has it come together, where it was cut: unfold-gather.js)
      const guest = getGuestFigure(), view = guest ? guest.view : viewOf(), now3 = guest ? guest.layout : getNow3(), P = pose(now3, view), sel = guest ? [] : getSel(), selected = new Set(sel.map(keyOf));
      const active = getActive();
      if (active !== null) selected.add('c' + active);
      let loopCap = null;
      if (sel.length === 2) {
        const eyeAt = stage.eye ? stage.eye() : null;
        setEyeAt(eyeAt);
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
      const F = getFeats(), FA = getFeatAt(), decomposing = isDecomposing();
      stage.setCuff(decomposing, still || !getCuffSet()); setCuffSet(true);
      stage.setPose(P, { color: (f) => RGB[f % RGB.length], name: (f) => (decomposing && F[f] ? F[f].name : ''), order: (f) => (F[f] ? F[f].order : 0), port: (key) => { const x = FA.get(key); return x ? { name: decomposing ? x.name : '', color: RGB[x.i % RGB.length], order: x.order } : null; }, twisting: getTwisting(), selected, loop: loopCap, cutNo: (id) => (decomposing ? cutNo(id) : ''), cutSide: (c) => (now3.cuts[c] ? now3.cuts[c].a : -1), guest: !!getGuestFrame() }, { defer: true });
      const guestFrame = getGuestFrame();
      if (guestFrame) stage.frame(guestFrame.c, guestFrame.r, true, { defer: true, cut: true });
      else stage.frame(P.centre, P.radius, draw3First, { defer: true });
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
    if (!isFluidBare() && disc.namesPending()) { disc.settleNames(); setDirty2(true); }
    if (resetLodGov()) setDirty2(true);
    fluid.stepForShot(box, k);
    if (getDirty2() || preScene || lastFrameBlurred || lastFrameReproj || lastDrawnDark !== isDark() || (fluidy() && fluid.getOverlayDirty())) {
      setDirty2(false); fluid.setOverlayDirty(false);
      if (isFluidBare()) draw2BareFluid(); else draw2(preScene, null);
      if (!isFluidBare() && !fluidy()) pageFidelity.sampleNonFluidFidelity();
      lastFrameBlurred = false;
      lastFrameReproj = false;
    } else if (!paneBridge.on && !fluidy()) { disc.redrawGL(); }
    lodGov.justRestored = false;
    fstate.drewNonFluid2 = false;
    for (const c of stage2.querySelectorAll('canvas')) {
      if (getComputedStyle(c).visibility === 'hidden' || getComputedStyle(c).display === 'none' || !c.width || !c.height) continue;
      const r = c.getBoundingClientRect();
      try { g.drawImage(c, (r.left - box.left) * k, (r.top - box.top) * k, r.width * k, r.height * k); } catch { /* a canvas that cannot be read */ }
    }
    return { w: o.width, data: g.getImageData(0, 0, o.width, o.height).data };
  }

  function buildFrameMotion(p) {
    if (!p || !(p.openSec > 0) || !(p.stepSec > 1e-6)) return null;
    const cfg = motionPacer.getConfig();
    if (cfg.shutter <= 0) return null;
    const m = getModel();
    const fr = camAcc.frame;
    if (m.kind === 'S') {
      const omega = fr.prevSphereView && m.st && m.st.view ? sphereDeltaOmega(fr.prevSphereView, m.st.view, p.stepSec) : null;
      let peirceVel = null;
      if (getSphereChart() === 'peirce' && fr.prevPeircePan && m.st && m.st.peircePan) {
        let dx = m.st.peircePan[0] - fr.prevPeircePan[0];
        let dy = m.st.peircePan[1] - fr.prevPeircePan[1];
        if (dx > PEIRCE_TILE) dx -= PEIRCE_PERIOD;
        else if (dx < -PEIRCE_TILE) dx += PEIRCE_PERIOD;
        if (dy > PEIRCE_TILE) dy -= PEIRCE_PERIOD;
        else if (dy < -PEIRCE_TILE) dy += PEIRCE_PERIOD;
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
      if (eIsId(fr.E) || (Math.abs(fr.E[1]) < 1e-9 && Math.hypot(fr.E[2], fr.E[3]) < 1e-9)) return null;
      const fm = m.euclid ? modelOfEuclid(m.st) : modelOf(m.st);
      if (!fm || (!fm.v1 && !fm.rosette)) return null;
      const X = eLog(fr.E, p.stepSec);
      if (activeEuclidChart() === 'ring') {
        const Ge = disc.euclidGeom ? disc.euclidGeom() : null;
        const rk = Ge && Ge.ringKappa > 0 ? Ge.ringKappa : 0;
        if (!(rk > 0) || !(Math.abs(X.br) > 1e-9)) return null;
        return { kind: 'E', X: { k: -0.5 * X.br / rk, br: 0, bi: 0 }, open: p.openSec, step: p.stepSec, shutter: cfg.shutter, frameT: p.frameT, gate: cfg.gate, taps: p.taps, lattice: null, tent: true };
      }
      const V = m.st.view, scE = disc.scaleE;
      const v1 = fm.v1 ? [scE * (V[0] * fm.v1[0] + V[1] * fm.v1[1]), scE * (V[3] * fm.v1[0] + V[4] * fm.v1[1])] : null;
      const v2 = (fm.v1 && fm.v2) ? [scE * (V[0] * fm.v2[0] + V[1] * fm.v2[1]), scE * (V[3] * fm.v2[0] + V[4] * fm.v2[1])] : null;
      const lattice = (fm.rosette || !v1) ? null : buildPlaneLattice(v1, v2);
      return { kind: 'E', X, open: p.openSec, step: p.stepSec, shutter: cfg.shutter, frameT: p.frameT, gate: cfg.gate, taps: p.taps, lattice, tent: true };
    }
    return null;
  }

  loop.configure({
    beforeFrame(t) {
      fstate.drewSurface3 = false;
      meter.noteFrameLag(performance.now() - t, t);
      const fluidRunning = fluid.isRunning();
      const patAnim = getPhases().length > 0 || !!getGlide() || !!playCtrl.getPlay() || disc.moving() || disc.holding() || !!getPendingSlide() || fluidRunning;
      const fluidDirty = fluidy() && fluid.getNeedsRender();
      const dirty2 = getDirty2(), dirty3 = getDirty3();
      const patDirty = ((dirty2 || fluidDirty || lodGov.justRestored) && shown2()) || (dirty3 && shown3());
      const needRestSnap = !patAnim && (lastFrameBlurred || lastFrameReproj);
      // (under Unfold's opaque sheet the stage still has its turns: its eye is the sheet's. It draws nothing there: gl3.js, S.veil)
      const st3 = shown3() ? stage.loopState(t) : null;
      const surfActive = !!(st3 && st3.wantTick && (st3.dirty || st3.animating || st3.smeared));
      const surfWant = !!(st3 && st3.wantTick);
      const isAutonomous = !getPendingSlide() && (!!getGlide() || !!playCtrl.getPlay() || disc.isAutonomous() || (surfActive && st3.autonomous)) && !disc.hasHand();
      const hasRealWork = patAnim || patDirty || needRestSnap || surfActive;
      const p = motionPacer.step(t, { policy: isAutonomous ? 'step' : 'catch' });
      const lastActiveAt = pageFidelity.getLastActiveAt();
      if (!p.draw) {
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
      fstate.drewSurface3 = false;
      fstate.fluidRunning = fluidRunning;
      fstate.animating = patAnim;
      return { run: true, pace: p, keepGoing: false, resetCadence: true };
    },
    afterFrame(ctx) {
      const t = ctx.t;
      const blurNow = paneBridge.on && pane && pane.state().glInfo
        ? !!pane.state().glInfo.blurActive
        : !!(disc.blurInfo && disc.blurInfo().blurActive);
      frameDrawCount++;
      const skipLog = pageFidelity.getSkipLog();
      if (skipLog && typeof skipLog.noteFrameRendered === 'function') skipLog.noteFrameRendered();
      if (blurNow) blurredDrawCount++;
      lastFrameBlurred = blurNow || fstate.fluidShutNow;
      if (!blurNow) playExposure = null;
      else if (!still && shown2() && playCtrl.getPlay()?.kind === 'go' && getPrint().kind === 'chain' && fstate.motion) {
        playExposure = { model: getModel(), chart: activeChart(), motion: fstate.motion, t };
      }

      const fluidActiveNow = fluid.isRunning();
      const activeDraw = fstate.didMove || fstate.zoomChanged || (shown2() && (fstate.hadSlide || fstate.hadPhase)) || (shown2() && (fstate.restSnap || lodGov.justRestored)) || fstate.fluidRunning;
      const fidRes = afterFrameFidelity(ctx, {
        blurNow,
        activeDraw,
        camAcc,
        cameraSnap: snapshotCamera(),
      });

      const surfKeep = shown3() && stage.loopState(t).wantTick;
      _endInfo.keepGoing = fstate.keepMoving || blurNow || lastFrameReproj || fstate.fluidShutNow || fluidActiveNow || (fidRes.lastActiveAt > 0 && fidRes.idleTicks < 2 && t - fidRes.lastActiveAt < 45) || surfKeep;
      _endInfo.flags = getFlagsSnap();
      _endInfo.knobs = getKnobsSnap();
      meter.fillEndSkipInfo(_endInfo);
      return _endInfo;
    },
  });

  loop.registerStage('input.step', (ctx) => {
    const t = ctx.t, p = ctx.pace, dtMs = ctx.dtMs;
    const phases = getPhases();
    fstate.hadSlide = !!getPendingSlide();
    fstate.hadPhase = phases.length > 0;
    fstate.preScene = flushSlide(true);
    if (phases.length) {
      const ph = phases[0];
      let phaseAt = getPhaseAt();
      if (!phaseAt) { phaseAt = t; setPhaseAt(t); }
      const u = still || ph.seconds <= 0 ? 1 : Math.min(1, (t - phaseAt) / (1000 * ph.seconds)), e = u * u * (3 - 2 * u);
      setNow3(mix(ph.from, ph.to, e));
      if (u >= 1) {
        phases.shift();
        setPhaseAt(0);
        if (!phases.length) {
          setLayoutStale(false);
          const nextL = retarget(ph.to, viewOf());
          setLayout(nextL);
          setNow3(nextL);
          touch();
        }
      }
      setDirty3(true);
    }
    const hadPan = camAcc.beginFrame(snapshotCamera());
    fstate.moved0 = getMoves();
    fstate.zoomChanged = false;
    fstate.zoomLogDelta = 0;
    setInTick(true);
    const swiping = disc.step(t, dtMs), gliding = stepGlide(t, dtMs), playing = stepPlay(t, dtMs);
    setInTick(false);

    const m = getModel();
    const fr = camAcc.frame;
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
    const didMove = hadPan || getMoves() !== fstate.moved0 || Math.hypot(fr.E[2], fr.E[3]) > 1e-9 || sphereMoved;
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
        motion.passes = 1;
        motion.taps = 8;
      }
      const chartKind = getChartKind();
      const workloadKey = `${sigText(m)}|${activeChart()}|${getPrint().kind}`;
      const hardMotion = (
        (m.kind === 'H' && chartKind === 'uhp' && (lodGov.velEma >= 0.20 || (m.st && (m.st.B || 0) > 0 && lodGov.velEma >= 0.14)))
        || (m.kind === 'H' && fluidy() && (chartKind === 'uhp' || chartKind === 'klein') && lodGov.velEma >= 0.28)
      );
      governor.noteMotion(t, { workloadKey, hardMotion, isFluid: fluidy() });
      scheduleGovRest();
      scheduleDrsSnap();
    } else if (!fstate.animating && (lodGov.drsTier > 0 || lodGov.lod > 0 || lodGov.jsEma > 0) && t - lodGov.lastMotionAt >= DRS_REST_MS) {
      resetLodGov();
    }

    fstate.didMove = didMove;
    fstate.motion = motion;
    fstate.keepMoving = phases.length > 0 || gliding || swiping || playing;
    const heldGrace = disc.holding() && (performance.now() - getMovedAt() < 48);
    fstate.restSnap = !didMove && !fstate.zoomChanged && !heldGrace && (lastFrameBlurred || lastFrameReproj || lodGov.justRestored);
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
    if (paneBridge.on && shown2() && (fstate.didMove || fstate.zoomChanged || fstate.restSnap)) {
      panePush(fstate.didMove || !!fstate.motion, fstate.motion, ctx.t);
    }
  }, { order: 20, perfSpan: false });

  loop.registerStage('surface.render', (ctx) => {
    if (!shown3()) return;
    // (under Unfold's opaque sheet the figure is not worked out anew, and waits, stale, until it is seen again; the
    // stage has its turn all the same, for the eye: a hand on the sheet turns the stage's camera)
    const veiled3 = !!(deps.isGuestOpaque3 && deps.isGuestOpaque3());
    if (getDirty3() && !veiled3) { setDirty3(false); draw3(ctx.t, ctx.pace); }
    else if (stage.loopState(ctx.t).wantTick) {
      perf.startSpan(spanGl3Draw);
      try {
        stage.tick(ctx.t, ctx.pace);
      } finally {
        perf.endSpan(spanGl3Draw, NOOP_GPU);
      }
    }
    if (!pageFidelity.getLastGlRendererSeen()) pageFidelity.syncLateGlDevice();
  }, { order: 30, perfSpan: false });

  loop.registerStage('fluid.step', (ctx) => {
    fstate.fluidShutNow = false;
    if (fluidy() && fluid.hasDomain() && fluid.isActive() && shown2()) {
      const glide = getGlide();
      const lastGestureTouch = getLastGestureTouch(), activeTouchPtrs = getActiveTouchPtrs();
      const playingNow = !!(playCtrl.getPlay() && playCtrl.getPlay().kind === 'go');
      const paintingNow = !!(fluidy() && fluid.isPainting && fluid.isPainting());
      const movingTouchNow = !!(lastGestureTouch && !playingNow && !paintingNow && (activeTouchPtrs.size > 0 || disc.moving() || glide));
      const swipingNow = !!(disc.moving() && !playingNow && !paintingNow && !glide);
      const stepOpts = {
        deltaH: camAcc.frame.H,
        deltaE: camAcc.frame.E,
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
      fstate.fluidShutNow = fluid.wasShut();
      if (!pageFidelity.getLastGlRendererSeen()) pageFidelity.syncLateGlDevice();
    }
  }, { order: 40, perfSpan: false });

  loop.registerStage('pattern.render', () => {
    if (fluidy() && fluid.hasDomain() && fluid.isActive()) {
      if (isFluidBare()) {
        setDirty2(false);
        if (shown2() && (fluid.getOverlayDirty() || fstate.zoomChanged)) {
          fluid.setOverlayDirty(false);
          if (bareFluidRimKey !== bareFluidRimKeyFor()) draw2BareFluid();
          else getTimes().paint = 0;
        } else if (fstate.didMove || fstate.hadSlide) {
          setScStale(true);
        }
      } else if (shown2() && (fluid.getOverlayDirty() || fstate.didMove || fstate.zoomChanged || fstate.hadSlide || disc.fading() || !fluid.hasDomain())) {
        const nowT = performance.now();
        const restNow = !disc.moving() && !getGlide() && !playCtrl.getPlay() && !getPendingSlide() && nowT - getMovedAt() >= NAME_REST;
        const canSkipFluidDraw2 = !!(
          !inLodStill &&
          !fluidHasStructuralOverlay() &&
          !marksOn() &&
          !getSel().length &&
          getActive() === null &&
          !getPv() &&
          !getProbe() &&
          !disc.fading() &&
          (!isDecomposing() || getTagsSeeded()) &&
          (fstate.hadSlide || nowT < getSlideUntil()) &&
          !fstate.didMove &&
          !fstate.zoomChanged &&
          !restNow
        );
        setDirty2(false);
        fluid.setOverlayDirty(false);
        if (canSkipFluidDraw2) {
          setScStale(true);
          scheduleRestRedraw(Math.max(16, NAME_REST - (performance.now() - getMovedAt())) + 8, true);
        } else {
          draw2(getMoves() === fstate.moved0 ? fstate.preScene : null, fstate.motion, true);
        }
      } else {
        setDirty2(false);
      }
    } else if ((getDirty2() || fstate.restSnap) && shown2()) {
      setDirty2(false);
      draw2(getMoves() === fstate.moved0 ? fstate.preScene : null, fstate.motion);
    }
  }, { order: 50, perfSpan: false });

  return {
    camAcc,
    beforePan: () => camAcc.beforePan(snapshotCamera()),
    protoStats,
    lodGov,
    fstate,
    stepLodDrsTier,
    resetLodGov,
    scheduleDrsSnap,
    scheduleGovRest,
    buildFrameMotion,
    isFluidBare,
    isBareFluidRimCurrent: () => bareFluidRimKey === bareFluidRimKeyFor(),
    fluidHasStructuralOverlay,
    bareFluidRimKeyFor,
    draw2BareFluid,
    draw2,
    draw3,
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
    noteZoomStep: (logDelta) => { fstate.zoomChanged = true; fstate.zoomLogDelta += logDelta; },
    resetRestOnCentre: () => { camAcc.resetAll(); slideSettleFrames = 0; },
  };
}
