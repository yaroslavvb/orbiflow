// page-fidelity.js — Meter, governor, fidelity tracking, skip-log telemetry, and idle-sleep controller for page.js.

import { createGovernor, readGlRenderer } from './governor.js';
import { isRadialChart } from './radial-chart.js';
import { getKnobs } from './knobs.js';
import { createPageMeter, isLocalDevHost, QUALITY_TRANSITION_KINDS } from './page-meter.js';
import { CADENCE_BURST_LEN, computeCameraFidelityMotion, discMaskFor, transportChartPoints, extractBackbufferSurveyHits, measureBackbufferStarPatches } from './fidelity.js';
import { createTorusMeter } from './fidelity-torus.js';
import { watchViewportFidelity } from './viewport-fidelity.js';
import { createSkipLogger, DEFAULT_TELEMETRY_ENDPOINT } from './skip-log.js';
import { createIdleSleepController, parseIdleSleepMs } from './idle-sleep.js';
import { mountBuildWatch, STILL_MS } from './build-watch.js';
import { parseSyncConfig } from './vsync.js';
import { later } from './loop.js';
import { sigText } from './model.js';
import { euclidSubtype } from './euclid-chart.js';
import { isSphereDiscChart } from './sphere-chart.js';
import { hasUnblurredPatternMarks, printEdges, resolveEffectiveGhostHz } from './ghost-model.js';
import { usesScrollLayout } from './motifs.js';
import { createPanDrift } from './pan-drift.js';
import { createReleaseTurnMeter } from './release-turn-meter.js';
import { createRingWrapMeter } from './ring-wrap-meter.js';
import { createRiemannPoleMeter } from './riemann-pole-meter.js';
import { createUnfoldSeamMeter } from './unfold-seam-meter.js';
import { createJetMotion } from './jet-motion.js';
import { createTcDiscrepancy } from './tc-discrepancy.js';

const shownIn = (host, sel) => { const el = host.querySelector(sel); return !!(el && !el.hidden); };

/**
 * Which overlay 3D guest view owns `#stage3`: 'unf' (Unfold, `#unfc`), 'zip' (Zip, `#zipc`) or null. Each is told by
 * its UI flag, its view's isOpen(), the root's class, the host's data-guest, or its element shown in the host; Unfold's
 * signs are asked first.
 */
function openSurfaceGuest({ rootEl = null, c3El = null, uiFlags = null, unfView = null, zipView = null } = {}) {
  const host = c3El?.parentElement || null;
  // On the printed donut Unfold owns only the transport. The Surface
  // still draws the mesh and measures the exposure with its own shutter.
  if (unfView?.onTorus?.()) return null;
  const guestAttr = host?.dataset?.guest || '';
  if (uiFlags?.unfoldOpen
    || (unfView && typeof unfView.isOpen === 'function' && unfView.isOpen())
    || rootEl?.classList?.contains('unf-open')
    || guestAttr === 'unf'
    || (host?.querySelector && shownIn(host, '#unfview'))) return 'unf';
  if (uiFlags?.zipOpen
    || (zipView && typeof zipView.isOpen === 'function' && zipView.isOpen())
    || rootEl?.classList?.contains('zip-open')
    || guestAttr === 'zip'
    || (host?.querySelector && shownIn(host, '#zipview'))) return 'zip';
  return null;
}

/**
 * True when an overlay 3D guest view (Unfold `#unfc` or Zip `#zipc`) owns `#stage3`, or `#c3` is covered: a guest is
 * opaque over it (`isGuestOpaque3`) or the stage's veil is on (its `veiled`), with no guest named.
 * Prevents probing the cleared/veiled `#c3` WebGL backbuffer and emitting false `content-vanished` anomalies.
 */
export function isSurfaceGuestActive(opts = {}) {
  if (openSurfaceGuest(opts)) return true;
  const { stage = null, isGuestOpaque3 = null } = opts;
  if (typeof isGuestOpaque3 === 'function' && isGuestOpaque3()) return true;
  return !!(stage && typeof stage.veiled === 'function' && stage.veiled()?.on);
}

/** The canvas the Surface's pane shows: the open guest's (`#unfc` or `#zipc`), else `#c3`; and which guest it is. */
export function resolveActiveSurfaceCanvas(opts = {}) {
  const guest = openSurfaceGuest(opts);
  const c3El = opts.c3El || null, host = c3El?.parentElement || null;
  if (guest === 'unf') return { canvas: (host?.querySelector && host.querySelector('#unfc, #unf')) || null, guest };
  if (guest === 'zip') return { canvas: (host?.querySelector && host.querySelector('#zipc')) || null, guest };
  return { canvas: c3El, guest: null };
}

/**
 * Compute CSS-pixel step & zoom delta between two 3D camera orientations (`q`, `zoom`, viewport `w x h`).
 * Uniform across all 3D panes: Surface (`#c3`), Unfold (`#unfc`), and Zip (`#zipc`).
 */
export function compute3dGhostStep(prev, cur) {
  if (!prev || !cur || !Array.isArray(prev.q) || !Array.isArray(cur.q) || prev.q.length < 4 || cur.q.length < 4) {
    return { stepPx: 0, zoomPx: 0, dAngle: 0 };
  }
  const dot = Math.min(1, Math.abs(
    prev.q[0] * cur.q[0] + prev.q[1] * cur.q[1] + prev.q[2] * cur.q[2] + prev.q[3] * cur.q[3],
  ));
  const dAngle = 2 * Math.acos(dot);
  const w = Math.max(1, Number(cur.w) || 0), h = Math.max(1, Number(cur.h) || 0);
  const zoom = Math.max(0.25, Number(cur.zoom) || 1), prevZoom = Math.max(0.25, Number(prev.zoom) || 1);
  const margin = Math.max(0.5, Number(cur.margin) || 1.02);
  const visRadiusPx = 0.5 * Math.min(w, h) * (zoom / margin);
  const rotPx = dAngle * visRadiusPx;
  const zoomPx = Math.abs(Math.log(zoom / prevZoom)) * visRadiusPx;
  return { stepPx: Math.max(rotPx, zoomPx), zoomPx, dAngle };
}

/**
 * What a guest 3D pane (Unfold `#unfc`, Zip `#zipc`) says of the exposure of the frame it drew.
 *
 * His words, Fri 11 Dec 2026, 20:31: "I'm looking at the [folding] view of 532, and when I spin, I see
 * significant ghosting, but it's not showing up in the telemetry." The spin has been counted since that
 * night; this is the other half: the count may stop only when the pixels really were exposed. The word is
 * the renderer's own (`blurInfo()` of `vendor/zipper/render3d.js`): the frame on the canvas is the mean of
 * `moments` whole pictures, evenly spaced along the real step from the view before, `gap` CSS px apart at
 * the fastest visible point. A view that says nothing (no `blurInfo`, a frame drawn sharp, the page's
 * shutter off, fewer than two moments) is not exposed, and its turn is counted as it was.
 */
export function guestExposure(view) {
  let info = null;
  try { info = view && typeof view.blurInfo === 'function' ? view.blurInfo() : null; } catch { info = null; }
  const moments = Number(info?.moments), gap = Number(info?.gap);
  if (!info || !info.blurActive || !(moments >= 2) || !(gap > 0)) {
    return { blurActive: false, blurTaps: 0, blurMoments: 0, blurGap: 0, blurCapped: false, blurSteps: 0 };
  }
  // (`steps`: the exposure's length in steps of the view, when the renderer says it; an even step is 1)
  return { blurActive: true, blurTaps: moments, blurMoments: moments, blurGap: gap, blurCapped: !!info.capped, blurSteps: Number(info.steps) > 0 ? Number(info.steps) : 1 };
}

/**
 * The Surface averages a row of camera pictures with equal weights. Its renderer reports how many
 * samples contributed across the entire exposure, including any gather along the motion hull.
 * A guest pane's renderer gives the distance between its moments, so the taps
 * are the meter's step over that distance and the model's gap is the renderer's own: close moments
 * (1 CSS px) cover the step, and a cap that left them further apart is counted as the comb it leaves.
 * Its moments are whole pictures, evenly spaced and never jittered along the step: the model's
 * two-pass case.
 */
export function ghostExposureFields(snap, stepPx) {
  const surface = snap?.paneKey === 'gl3';
  const box = surface && snap.blurSamples !== undefined && snap.blurSteps !== undefined;
  // A single picture without a motion hull is sharp. Reject invalid lengths and densities
  // outside the telemetry contract before dividing, even if the renderer flagged a smear.
  if (!snap?.blurActive || (box && (!Number.isSafeInteger(snap.blurSamples) || snap.blurSamples < 2 ||
      !Number.isFinite(snap.blurSteps) || snap.blurSteps < snap.blurSamples / 1e7 || snap.blurSteps > 3))) {
    return { blurActive: false, blurTaps: 0, blurPasses: 0, blurJitter: false, blurSteps: 0 };
  }
  if (box) {
    // One step can be longer or shorter than the shutter, especially after a missed frame or a capped turn.
    const blurTaps = snap.blurSamples / snap.blurSteps;
    return { blurActive: true, blurTaps, blurPasses: 1, blurJitter: false, blurSteps: snap.blurSteps, blurBox: true };
  }
  const blurSteps = !surface && snap.blurSteps > 0 ? snap.blurSteps : 1;
  if (snap.blurGap > 0) {
    const step = Number.isFinite(stepPx) && stepPx > 0 ? stepPx : 0;
    return { blurActive: true, blurTaps: Math.max(2, step / snap.blurGap), blurPasses: 2, blurJitter: false, blurSteps };
  }
  return { blurActive: true, blurTaps: Number(snap.blurTaps) || 0, blurPasses: 1, blurJitter: false, blurSteps };
}

export function createPageFidelity(deps) {
  const {
    rootEl, fpsBtn, fpsHideBtn, fpsCanvas, c2El, c3El, p2El = null, zipcEl = null, unfcEl = null, isDark,
    getDisc, getFluid, getChainGl, getClocksView = null, getMotionPacer, getStage, getPaneBridge, getPane,
    getPlayCtrl, getFluidInitStats, getFstate, getLodGov,
    getSlideSettleFrames, decSlideSettleFrames, getFrameDrawCount, getLastFrameBlurred,
    isShown2, isShown3, fluidy, activeChart, isRosette,
    getTimes, fitMain, request, onTierInvalidate,
    page,
  } = deps;
  // (a drag paints: the Fluid, the Jets and the Clocks with their pencil on, and Draw with any tool but the hand: draw-ui.js)
  const fluidMotion = (fluid) => fluid?.gl?.getMotionStats?.() ?? fluid?.stats?.();
  const paintMode = () => !!(((fluidy() || getFluid()?.hasOverlay?.()) && getFluid()?.isPainting?.()) || deps.isDrawPainting?.());

  let skipLog = null, idleSleepCtrl = null, lastActiveAt = 0, idleTicks = 0;
  let fidelityLastZoom = 1, lastGlRendererSeen = '', lastIdleFidelitySampleAt = 0, lastFidZoomAt = -1e9;
  let skippedIdleFidelity = false, lastResKey = '', frameResChanged = false, prevGovTier = -1;
  let cadenceBurstPos = -1, lastCadenceBurstAt = -1e9, hasSceneBaseline = false;
  let pausedDyeWrites = null;
  let prevNonFluidDrs = 1.0, prevNonFluidPpt = 1.0, prevNonFluidPrint = '', prevNonFluidPath = '';
  let prevLodReduced = null, prevFastCollar = null, prevInLodStill = null, prevNonFluidSliding = null, prevNonFluidZooming = false;
  let lastNonFluidTransitionKind = '';
  let prevProbeRenderPath = '', prevDomainAtlasPpt = 1, prevProbeMoving = false, prevProbeBlur = false, prevProbeDrs = 1.0;
  let mobileFidBatchSeq = 0, lastActiveDragMoveAt = -1e9, getUiFlagsFn = null;
  let prev3dView = null, prevFidGrade = 'sharp';
  let prevCanvasDimsKey = '', lastWavesProbeFrame = -1, lastWavesProbeAt = -1e9;
  let wavesProbeCtx = null;

  const isClocksBallActive = (printKind) => printKind === 'clocks' && getClocksView?.()?.getGpuMetrics?.()?.source === 'clocks-ball-gl';
  const activeRenderPath = (disc, printKind) => (isClocksBallActive(printKind) ? 'clocks-ball-gl' : (disc?.renderPath?.() || ''));

  const isPageHiddenNow = () => (typeof document !== 'undefined' && !!document.hidden) || !!idleSleepCtrl?.isSleeping();

  const isMobileFidelityDevice = () => {
    const fi = getFluidInitStats();
    if (fi && (fi.isMobile || fi.isPhone)) return true;
    const govSnap = governor ? governor.snapshot() : null;
    if (govSnap && (govSnap.isTouch || govSnap.isPhone || govSnap.gpuClass === 'tablet_high' || govSnap.gpuClass === 'mobile_mid' || govSnap.gpuClass === 'mobile_low')) {
      return true;
    }
    const nav = typeof navigator !== 'undefined' ? navigator : null;
    const ua = nav ? (nav.userAgent || '') : '';
    if (/Android|iPhone|iPad|iPod/i.test(ua)) return true;
    if (/Macintosh/i.test(ua) && (nav?.maxTouchPoints || 0) > 1) return true;
    return false;
  };

  function resolveCurrentGl(glHint = null) {
    if (glHint) return glHint;
    const fluid = getFluid(), chainGl = getChainGl(), paneBridge = getPaneBridge(), stage = getStage();
    const fCtx = fluid?.getGlContext?.();
    return fCtx?.gl || fluid?.gl?.gl || chainGl || paneBridge?.getGl() || (stage?.ok && c3El?.getContext ? c3El.getContext('webgl2') : null);
  }

  const isFidelitySteadyIdleNow = () => {
    const playCtrl = getPlayCtrl(), fluid = getFluid(), disc = getDisc(), fstate = getFstate();
    return !(playCtrl?.getPlay()?.kind === 'go')
      && !(fluid && paintMode())
      && !fstate.didMove && !fstate.zoomChanged && !fstate.hadSlide && !fstate.hadPhase && !fstate.restSnap
      && !disc?.moving() && !disc?.holding() && !page.hand.glide && !page.hand.pendingSlide;
  };

  function syncLateGlDevice(glHint = null) {
    if (lastGlRendererSeen) return;
    const gl = resolveCurrentGl(glHint);
    if (!gl) return;
    const renderer = readGlRenderer(gl);
    if (!renderer) return;
    lastGlRendererSeen = renderer;
    if (governor) {
      if (typeof governor.reclassify === 'function') { governor.reclassify(gl); governor.reclassify(renderer); }
      try { meter.setQualityNow(governor.snapshot()); } catch { /* ignore */ }
      page.pane.knobsSnap = getKnobs();
    }
    if (skipLog) skipLog.refreshDevice();
  }

  const surfaceGuestActiveNow = () => isSurfaceGuestActive({
    rootEl,
    c3El,
    uiFlags: getUiFlagsFn ? getUiFlagsFn() : null,
    stage: getStage(),
    isGuestOpaque3: () => page.figure.guestOpaque3,
    unfView: typeof deps.getUnfView === 'function' ? deps.getUnfView() : null,
    zipView: typeof deps.getZipView === 'function' ? deps.getZipView() : null,
  });

  const activeSurfaceCanvasNow = () => resolveActiveSurfaceCanvas({
    rootEl,
    c3El,
    uiFlags: getUiFlagsFn ? getUiFlagsFn() : null,
    unfView: typeof deps.getUnfView === 'function' ? deps.getUnfView() : null,
    zipView: typeof deps.getZipView === 'function' ? deps.getZipView() : null,
  });

  const isMovingNow = () => {
    const disc = getDisc(), playCtrl = getPlayCtrl();
    return !!(disc.moving() || disc.holding() || page.hand.glide || playCtrl.getPlay() || page.hand.pendingSlide);
  };

  const meter = createPageMeter({
    rootEl, fpsBtn, fpsHideBtn, fpsCanvas, isDark,
    getModel: () => page.view.m, getPrint: () => page.print, getDisc, getFluid, getChainGl, getStage, getMotionPacer,
    getGovernor: () => governor, getSkipLog: () => skipLog, getTimes,
    getC2El: () => c2El, getC3El: () => c3El, getFrameDrawCount,
    isInTick: () => page.hand.inTick, isShown2, isShown3, isSurfaceGuestActive: surfaceGuestActiveNow, fluidy, activeChart, fitMain,
    onEndPatternStreak: () => { lastActiveAt = 0; idleTicks = 0; },
    onGlReady: (gl) => syncLateGlDevice(gl),
    getIsMobile: () => isMobileFidelityDevice(),
    isFidelitySteadyIdle: () => isFidelitySteadyIdleNow(),
    isMoving: isMovingNow,
    requestSurfaceRedraw: () => {
      if (isShown3() && !surfaceGuestActiveNow()) { deps.markDirty3?.(); getStage()?.request?.(); request('probe'); }
    },
  });

  const {
    latencyMeter, syncMon, fidelity, screenLink,
    markViewSwitch, checkViewSwitch, maybeScheduleNonFluidProbe, maybeScheduleSurfaceProbe,
    triggerImmediateProbe, scheduleGlErrorCheck, noteGpuMetrics, ensureFidelityGlAttached,
    scheduleFidelityReadback, schedulePaintLatency, sizeLatencyCanvas, meterFace, paintLatency,
    recordFrame: meterRecordFrame, endStreak: meterEndStreak, setTopline, syncStats, setScreenWatch, initScreenWatch, paintAfterProbe,
  } = meter;
  const panDrift = createPanDrift({ emit: (kind, evidence) => fidelity.recordAnomaly(kind, evidence) });
  const releaseTurn = createReleaseTurnMeter();
  const ringWrap = createRingWrapMeter();
  const pausedStarState = { epoch: 0, nextId: 1, discoverSeq: 0, discTiles: 0, trackCount: 0, candBank: [], stars: [], pending: null, chartKey: '', fidGen: -1 };
  function resetPausedStarProbe() {
    pausedStarState.epoch++;
    pausedStarState.discoverSeq = 0;
    pausedStarState.discTiles = 0;
    pausedStarState.trackCount = 0;
    pausedStarState.candBank.length = 0;
    pausedStarState.stars.length = 0;
    pausedStarState.pending = null;
  }
  const riemannPole = createRiemannPoleMeter();
  const unfoldSeams = createUnfoldSeamMeter();
  function inspectUnfoldSeams(frame) {
    if (!isShown3() || isPageHiddenNow()) return;
    if (replayMotion) replayMotion.seams.frame(frame);
    else if (skipLog && !skipLog.isPaused()) unfoldSeams.frame(frame);
  }
  const jetMotion = createJetMotion({ tc: createTcDiscrepancy({ onReading: meter.setTcDiscrepancy }),
    emit: (kind, evidence) => fidelity.recordAnomaly(kind, { ...evidence, cooldownMs: 0 }) });
  // Replays pause uploads. Keep measuring locally without mixing replay
  // observations into either the live anomaly stream or the next run.
  let replayMotion = null, viewportWatch = null;
  function beginMotionReplay() {
    if (!skipLog?.isPaused()) return null;
    // A steady layout can predate the replay's meter reset. Ask for fresh
    // evidence within this run, outside the draw loop.
    viewportWatch?.beginReplay();
    jetMotion.tc.interrupt();
    jetMotion.reset();
    const alerts = [];
    const pan = createPanDrift({ emit: () => true });
    const jets = createJetMotion({ tc: createTcDiscrepancy(), emit: kind => alerts.push(kind) });
    const ring = createRingWrapMeter();
    const seams = createUnfoldSeamMeter();
    const pole = createRiemannPoleMeter();
    replayMotion = { pan, jets, ring, seams, pole };
    function detach() {
      if (replayMotion?.jets === jets) replayMotion = null;
    }
    return {
      detach,
      snapshot() {
        const infinity = pole.snapshot();
        const drift = pan.snapshot(), motion = jets.snapshot(), wrap = ring.snapshot(), outlines = seams.snapshot();
        return {
          ...(drift && { panDrift: drift }),
          ...(wrap && { ringWrap: wrap }),
          ...(infinity && { riemannPole: infinity }),
          ...(outlines && { unfoldSeams: outlines }),
          ...(motion && { jetMotion: motion }),
          ...(motion?.picturePairs > 0 && { sceneAlerts: alerts.slice() }),
        };
      },
      close() {
        detach();
        jets.reset(); // Ignore readbacks still pending after settling.
        ring.reset();
        pole.reset();
        seams.reset();
      },
    };
  }

  // A sharp raster can still contain a visibly faceted handle. Test the
  // last settled mesh off the drawing path, including a still first view.
  // The renderer declines stale, moving, cut or veiled meshes.
  let handleTimer = null, handleSample = null;
  function checkHandles() {
    handleTimer = null;
    if (!isShown3() || isPageHiddenNow() || surfaceGuestActiveNow()) return;
    const stage = getStage();
    // Highlight joins are measurable in cut views where the outer handle
    // silhouette is deliberately unavailable.
    const bands = stage?.cutBandInfo?.();
    if (bands) {
      skipLog?.noteVisiblePanes();
      fidelity.observeCutBands({ ...bands, selection: deps.getCutSelection?.(stage.deco?.selected) ?? null });
    }
    const sample = stage?.handleStats?.();
    if (!sample) return;
    handleSample = { stage, model: page.view.m, sample };
    if (sample.handleErrorPx >= 2) {
      fidelity.recordAnomaly('surface-faceting', { source: 'surface', ...sample, cooldownMs: 2000 });
    }
  }

  function resolveActive3dSnap() {
    if (typeof isShown3 === 'function' && !isShown3()) return null;
    const stage = getStage();
    const surf = activeSurfaceCanvasNow();
    const dpr = Math.min(2, typeof window !== 'undefined' ? (window.devicePixelRatio || 1) : 1);
    const rectFallback = stage?.rect?.();
    // The step is in CSS px: a canvas's own box first. Its buffer over the device's ratio is short of
    // that wherever the renderer caps its pixels (a 921 px pane drawn 1588 wide read as 794).
    const dimsOf = (el) => ({
      w: el?.clientWidth > 0 ? el.clientWidth : el?.width > 0 ? el.width / dpr : (rectFallback?.width > 0 ? rectFallback.width : 340),
      h: el?.clientHeight > 0 ? el.clientHeight : el?.height > 0 ? el.height / dpr : (rectFallback?.height > 0 ? rectFallback.height : 320),
    });
    if (surf.guest === 'zip') {
      const zipView = typeof deps.getZipView === 'function' ? deps.getZipView() : null;
      const zSt = zipView?.state?.() || null;
      if (!zSt || !zSt.open || !Array.isArray(zSt.q)) return null;
      const { w, h } = dimsOf(surf.canvas);
      return { paneKey: 'zip', q: zSt.q.slice(), zoom: Number(zSt.zoom) || 1, margin: 1.02, w, h, ...guestExposure(zipView) };
    }
    if (surf.guest === 'unf') {
      const { w, h } = dimsOf(surf.canvas);
      const veiled = !!stage?.veiled?.()?.on;
      const leadAttr = c3El?.parentElement?.querySelector?.('#unfview')?.dataset?.lead || '';
      const cam = (veiled || (leadAttr && leadAttr !== 'none')) ? stage?.camera?.() : null;
      // Whichever eye leads, the picture in the pane is the Unfold renderer's, and so is the exposure.
      const unfView = typeof deps.getUnfView === 'function' ? deps.getUnfView() : null;
      if (cam && Array.isArray(cam.q)) {
        return { paneKey: 'unf', q: cam.q.slice(), zoom: Number(cam.zoom) || 1, margin: cam.margin || 1.02, w, h, ...guestExposure(unfView) };
      }
      const uSt = unfView?.state?.() || null;
      const uView = uSt?.view;
      if (!uSt || !uSt.open || !uView || !Array.isArray(uView.q)) return null;
      return { paneKey: 'unf', q: uView.q.slice(), zoom: Number(uView.zoom) || 1, margin: 1.02, w, h, ...guestExposure(unfView) };
    }
    const cam = stage?.camera?.();
    if (!cam || !Array.isArray(cam.q)) return null;
    const w = rectFallback?.width > 0 ? rectFallback.width : dimsOf(c3El).w;
    const h = rectFallback?.height > 0 ? rectFallback.height : dimsOf(c3El).h;
    const b3 = stage?.blurInfo?.();
    // A saved eye can turn behind flat printed tiles. Drop both ends of
    // that camera interval, including the first frame on the way back.
    if (b3?.screenFixed) return null;
    return {
      paneKey: 'gl3', q: cam.q.slice(), zoom: Number(cam.zoom) || 1, margin: cam.margin || 1.02,
      w, h, blurActive: !!b3?.blurActive, blurTaps: Number(b3?.taps) || 0,
      blurSteps: b3?.steps, blurSamples: b3?.samples,
      // gl3 reports a single sample per camera pose when it couldn't
      // gather the requested intermediate samples along the motion hull.
      missingGather: b3?.taps > 1 && b3.moments >= 2 && b3.samples === b3.moments,
    };
  }

  function sampleSurface3dGhosting(t, pace = null) {
    const snap = resolveActive3dSnap();
    if (!snap) { prev3dView = null; return null; }
    const nowT = Number.isFinite(t) ? t : (typeof performance !== 'undefined' ? performance.now() : Date.now());
    if (!prev3dView || prev3dView.paneKey !== snap.paneKey || nowT <= prev3dView.t + 0.5 || nowT - prev3dView.t > 180) {
      prev3dView = { ...snap, t: nowT };
      return null;
    }
    const dtMs = pace && Number.isFinite(pace.stepSec) && pace.stepSec > 0
      ? pace.stepSec * 1000
      : Math.max(4, Math.min(250, nowT - prev3dView.t));
    const { stepPx, zoomPx } = compute3dGhostStep(prev3dView, snap);
    prev3dView = { ...snap, t: nowT };
    if (!(stepPx > 0.1)) return null;
    const fi = getFluidInitStats();
    const ghostRes = fidelity.sampleGhosting({
      stepPx, zoomPx, t: nowT, dtMs,
      drawHz: syncMon.drawHz() || 60,
      screenHz: syncMon.clockHz() || 60,
      dpr: typeof window !== 'undefined' ? (window.devicePixelRatio || 1) : 1,
      isPhone: !!fi?.isPhone,
      unblurredMarks: false,
      ...ghostExposureFields(snap, stepPx),
      missingGather: snap.missingGather,
      spanPx: Math.min(snap.w > 0 ? snap.w : 800, snap.h > 0 ? snap.h : 600),
      edges: printEdges(page.print.kind),
    });
    if (ghostRes?.counted) {
      meter.markMetaDirty();
      schedulePaintLatency(ghostRes.ghostFrames === 1);
      skipLog?.recordGhosting?.();
    }
    return ghostRes;
  }

  function installRafGate(win) {
    if (!win || typeof win.requestAnimationFrame !== 'function' || typeof win.cancelAnimationFrame !== 'function') {
      return { pause() {}, resume() {}, close() {} };
    }
    const baseRaf = win.requestAnimationFrame.bind(win);
    const baseCaf = win.cancelAnimationFrame.bind(win);
    let paused = false;
    let nextProxyId = 1;
    const entries = new Map();

    const fire = (proxyId, t) => {
      const entry = entries.get(proxyId);
      if (!entry) return;
      entry.nativeId = 0;
      if (paused) return;
      entries.delete(proxyId);
      entry.cb(t);
    };

    const gatedRaf = (cb) => {
      if (typeof cb !== 'function') return baseRaf(cb);
      const proxyId = nextProxyId++;
      const entry = { cb, nativeId: 0 };
      entries.set(proxyId, entry);
      if (!paused) {
        entry.nativeId = baseRaf((t) => fire(proxyId, t));
      }
      return proxyId;
    };

    const gatedCaf = (proxyId) => {
      const entry = entries.get(proxyId);
      if (!entry) {
        if (proxyId) baseCaf(proxyId);
        return;
      }
      entries.delete(proxyId);
      if (entry.nativeId) {
        baseCaf(entry.nativeId);
        entry.nativeId = 0;
      }
    };

    win.requestAnimationFrame = gatedRaf;
    win.cancelAnimationFrame = gatedCaf;

    return {
      pause() {
        if (paused) return;
        paused = true;
        for (const entry of entries.values()) {
          if (entry.nativeId) {
            baseCaf(entry.nativeId);
            entry.nativeId = 0;
          }
        }
      },
      resume() {
        if (!paused) return;
        paused = false;
        for (const [proxyId, entry] of entries.entries()) {
          if (!entry.nativeId) {
            entry.nativeId = baseRaf((t) => fire(proxyId, t));
          }
        }
      },
      close() {
        paused = false;
        for (const [proxyId, entry] of entries.entries()) {
          if (entry.nativeId) baseCaf(entry.nativeId);
          entries.delete(proxyId);
        }
        if (win.requestAnimationFrame === gatedRaf) win.requestAnimationFrame = baseRaf;
        if (win.cancelAnimationFrame === gatedCaf) win.cancelAnimationFrame = baseCaf;
      },
    };
  }

  function recordFrame(stream, t, pace = null) {
    if (idleSleepCtrl?.isSleeping()) return;
    meterRecordFrame(stream, t, pace);
    if (stream === 'surface') {
      sampleSurface3dGhosting(t, pace);
      const fstate = typeof getFstate === 'function' ? getFstate() : null;
      if (fstate) fstate.notifiedSurface3 = true;
      skipLog?.noteFrameRendered?.(null, {
        pane: 'surface',
        ...(fstate?.hasConsumedInputSeq ? { consumedInputSeq: fstate.consumedInputSeq } : {}),
      });
    }
  }

  function endStreak(stream) {
    if (!stream || stream === 'surface') prev3dView = null;
    meterEndStreak(stream);
  }

  const initStats = getFluidInitStats();
  const governor = createGovernor({
    getGl: () => resolveCurrentGl(),
    isPhone: initStats?.isPhone ? true : undefined,
    isTouch: initStats?.isMobile ? true : undefined,
    baseIters: initStats && Number.isFinite(initStats.pressureIters) ? initStats.pressureIters : undefined,
    onTierChange: (snap) => {
      const prevTier = prevGovTier;
      meter.setQualityNow(snap || meter.getQualityNow());
      if (snap && Number.isFinite(snap.tier)) prevGovTier = snap.tier;
      if (prevTier >= 0 && snap && snap.tier !== prevTier) {
        fidelity.noteTransition('tier-change', { fromTier: prevTier, toTier: snap.tier, reason: snap.reason, mode: snap.mode, abrupt: false });
        skipLog?.recordTierChange?.({
          kind: 'tier', fromTier: prevTier, toTier: snap.tier, reason: snap.reason,
          mode: snap.mode, gpuClass: snap.gpuClass, recentGpuSkipPct: snap.recentGpuSkipPct,
        });
      }
      meter.markMetaDirty();
      paintLatency(true);
      page.pane.knobsSnap = getKnobs();
      if (page.view.m && onTierInvalidate) onTierInvalidate();
    },
  });
  page.pane.knobsSnap = getKnobs();
  meter.setQualityNow(governor.snapshot());
  // (it goes by the runs of late frames, the count its limits were set by; the line's skips are the pictures left out: vsync.js)
  const skipRuns = { stats: () => syncMon.runStats() };
  prevGovTier = Number.isFinite(meter.getQualityNow()?.tier) ? meter.getQualityNow().tier : 0;

  function holdTier(next) {
    const snap = governor.setTier(next);
    try { meter.setQualityNow(governor.snapshot()); } catch { /* as it was */ }
    meter.markMetaDirty();
    paintLatency(true);
    return snap;
  }

  function readWavesGl(fluid) {
    const wGl = fluid?.apiSlice?.()?.waves?.()?.gl || null;
    if (!wGl) return { wGl: null, wStats: null, wBlur: null };
    const wStats = typeof wGl.stats === 'function' ? wGl.stats() : wGl;
    const wBlur = typeof wGl.blurInfo === 'function' ? wGl.blurInfo() : wStats;
    return { wGl, wStats, wBlur };
  }

  function activeGpuMetrics() {
    const fluid = getFluid(), disc = getDisc();
    // A hidden pattern may still own a live simulation. Its last GPU counts
    // tell us nothing about a turn in the surface-only tab.
    const pattern = isShown2();
    if (pattern && fluidy() && fluid?.hasDomain?.() && fluid?.isActive?.()) {
      if (fluid.isWaves?.()) {
        const { wGl, wStats } = readWavesGl(fluid);
        const wGm = wGl && typeof wGl.getGpuMetrics === 'function' ? wGl.getGpuMetrics() : null;
        if (wGm) {
          return {
            ...wGm,
            renderW: wGm.renderW || wGl?.w || c2El?.width || 0,
            renderH: wGm.renderH || wGl?.h || c2El?.height || 0,
          };
        }
        return {
          source: 'waves-gl', gpuMs: null,
          fboPasses: Number.isFinite(wStats?.fboPasses) ? wStats.fboPasses : 0,
          drawCalls: (wGl?.frames > 0 || getFrameDrawCount() > 0) ? 1 : 0,
          totalCompiles: Number.isFinite(wStats?.totalCompiles) ? wStats.totalCompiles : 0,
          totalFboAllocs: Number.isFinite(wStats?.totalFboAllocs) ? wStats.totalFboAllocs : 0,
          compiles: Number.isFinite(wStats?.compiles) ? wStats.compiles : 0,
          fboAllocs: Number.isFinite(wStats?.fboAllocs) ? wStats.fboAllocs : 0,
          timerSupported: false,
          renderW: wGl?.w || c2El?.width || 0, renderH: wGl?.h || c2El?.height || 0,
          ...(Number.isFinite(wStats?.shutTaps) ? { shutTaps: wStats.shutTaps } : {}),
        };
      }
      const fGm = fluid.getGpuMetrics?.() || null;
      if (fGm) return fGm;
    }
    if (pattern) {
      const clocksGm = typeof getClocksView === 'function' ? (getClocksView()?.getGpuMetrics?.() || null) : null;
      if (clocksGm) return clocksGm;
      const dGm = disc?.getGpuMetrics?.() || null;
      if (dGm) return dGm;
    }
    if (isShown3()) {
      const surf = activeSurfaceCanvasNow();
      const surfEl = surf.canvas || c3El;
      const guest = surf.guest === 'unf' ? deps.getUnfView?.() : surf.guest === 'zip' ? deps.getZipView?.() : null;
      // Printed Unfold lives on the ordinary stage, even with the guest controls up.
      const stageGm = !surf.guest || guest?.onTorus?.() ? getStage()?.getGpuMetrics?.() : null;
      if (stageGm) return stageGm;
      if (!pattern) {
        const metrics = guest?.getGpuMetrics?.();
        if (metrics) return metrics;
        return {
          source: surf.guest ? `gl3-${surf.guest}` : 'gl3', gpuMs: null, fboPasses: 0, drawCalls: getFrameDrawCount() > 0 ? 1 : 0,
          totalCompiles: 0, totalFboAllocs: 0, compiles: 0, fboAllocs: 0,
          timerSupported: false,
          renderW: surfEl?.width || 0, renderH: surfEl?.height || 0,
        };
      }
    }
    if (pattern && (c2El?.width > 0 || getFrameDrawCount() > 0)) {
      return {
        source: disc?.renderPath?.() || '2d', gpuMs: null, fboPasses: 0, drawCalls: getFrameDrawCount() > 0 ? 1 : 0,
        totalCompiles: 0, totalFboAllocs: 0, compiles: 0, fboAllocs: 0,
        timerSupported: false,
        renderW: c2El?.width || 0, renderH: c2El?.height || 0,
      };
    }
    return null;
  }

  function captureWavesProbe(fluid, opts) {
    if (isPageHiddenNow() || !isShown2() || typeof document === 'undefined') return;
    if (!c2El || c2El.width < 32 || c2El.height < 32) return;
    const { wGl } = readWavesGl(fluid);
    const framesNow = Number(wGl?.frames) || 0;
    if (!(framesNow > 0) || framesNow === lastWavesProbeFrame) return;
    const nowMs = Number.isFinite(opts.t) ? opts.t : (typeof performance !== 'undefined' ? performance.now() : Date.now());
    const minGap = opts.moving ? 180 : 480;
    if (nowMs - lastWavesProbeAt < minGap) return;
    const wavesEl = c2El.parentElement?.querySelector?.('canvas.waves-gl') || null;
    if (!wavesEl || wavesEl.width < 32 || wavesEl.height < 32) return;
    const kind = page.print.kind || '', here = meter.inTurn();
    const take = (pixels) => here(() => {
      if (isPageHiddenNow() || !isShown2() || (page.print.kind || '') !== kind) return;
      const popsBefore = fidelity.pops(), gradeBefore = fidelity.grade();
      fidelity.sampleCanvasPixels(pixels, 32, 32, { ...opts, flipY: false });
      if (fidelity.pops() !== popsBefore || fidelity.grade() !== gradeBefore) {
        meter.markMetaDirty();
        schedulePaintLatency(true);
      }
      if (fidelity.pops() > popsBefore) skipLog?.onPopsChanged?.();
    });
    // Look at waves-gl in this very frame: the compositor's swap clears its preserveDrawingBuffer:false backbuffer.
    // (with no ground under it: where a piece of the picture is missing the meter finds black, and on the dark page's ground it would not)
    const marks = (g) => { if (c2El.width >= 32 && c2El.height >= 32) g.drawImage(c2El, 0, 0, 32, 32); };
    const paint = (g) => { g.clearRect(0, 0, 32, 32); g.drawImage(wavesEl, 0, 0, 32, 32); marks(g); };
    let asked = false;
    try {
      asked = meter.looker.lookAt(wavesEl, null, take, (g) => { g.clearRect(0, 0, 32, 32); marks(g); }) || meter.looker.look(paint, take);
      if (!asked) {
        if (!wavesProbeCtx) {
          const c = document.createElement('canvas');
          c.width = 32; c.height = 32;
          wavesProbeCtx = c.getContext('2d', { willReadFrequently: true });
          if (wavesProbeCtx) { wavesProbeCtx.imageSmoothingEnabled = true; wavesProbeCtx.imageSmoothingQuality = 'high'; }
        }
        if (!wavesProbeCtx) return here(() => {});
        paint(wavesProbeCtx);
      }
    } catch { return here(() => {}); }
    lastWavesProbeFrame = framesNow;
    lastWavesProbeAt = nowMs;
    if (!asked) later('fidelity.wavesProbe', () => { try { take(wavesProbeCtx.getImageData(0, 0, 32, 32).data); } catch { /* ignore */ } }, 1.5);
  }

  function sampleWavesFidelity(exposurePx = 0) {
    const fluid = getFluid(), print = page.print;
    const wGl = fluid?.apiSlice?.()?.waves?.()?.gl || null;
    const wScale = Number.isFinite(wGl?.scale) && wGl.scale > 0
      ? Math.max(0.25, Math.min(1, wGl.scale))
      : ((wGl?.w > 0 && c2El?.width > 0) ? Math.max(0.25, Math.min(1, wGl.w / c2El.width)) : 1);
    const wPpt = Number.isFinite(wGl?.ppt) && wGl.ppt > 0 ? wGl.ppt : (1 / wScale);
    const gradeBefore = fidelity.grade();
    fidelity.sampleMetrics({
      ppt: wPpt, simPpt: wPpt, drsScale: wScale, source: print ? print.kind : 'waves',
      canvasW: wGl?.w || c2El?.width || 0, canvasH: wGl?.h || c2El?.height || 0,
    }, exposurePx);
    if (fidelity.grade() !== gradeBefore) { meter.markMetaDirty(); schedulePaintLatency(true); }
    return { ppt: wPpt, simPpt: wPpt, drsScale: wScale };
  }

  function sampleNonFluidFidelity({ slidingNow = false, exposurePx = 0, t } = {}) {
    const disc = getDisc(), m = page.view.m, print = page.print, fstate = getFstate(), lodGov = getLodGov();
    const ls = disc?.lodState ? disc.lodState() : null;
    const li = disc?.lodInfo ? disc.lodInfo() : { drsScale: 1, patScale: 1 };
    const sc = Number.isFinite(ls?.scale) && ls.scale > 0
      ? Math.max(0.25, ls.scale)
      : Math.max(0.25, Math.min(li.drsScale || 1, li.patScale || 1));
    const pKind = print ? print.kind : 'chain', pathNow = isClocksBallActive(pKind) ? 'clocks-ball-gl' : (ls?.renderPath || disc?.renderPath?.() || '');
    const bInfo = disc?.blurInfo?.() || null;
    const faceSize = bInfo?.sphereFaceSize;
    const faceSz = Number.isFinite(faceSize) ? faceSize : 0;
    const dpr = Math.min(2, typeof window !== 'undefined' ? (window.devicePixelRatio || 1) : 1);
    const rpx = disc?.Rpx?.() || 0;
    let ppt = Number.isFinite(ls?.ppt) && ls.ppt > 0
      ? ls.ppt
      : (Number.isFinite(li?.ppt) && li.ppt > 0 ? li.ppt : (1 / sc));
    if (!ls && !(Number.isFinite(li?.ppt) && li.ppt > 0)) {
      if (pathNow === 'domain-gl' && Number.isFinite(bInfo?.atlasPpt) && bInfo.atlasPpt > 0) {
        ppt = Math.max(ppt, 1 / bInfo.atlasPpt);
      }
      if (m?.kind === 'S' && pathNow === 'sphere-gl' && faceSz > 0 && rpx > 0) {
        ppt = Math.max(ppt, (2 * rpx * dpr) / faceSz);
      }
    }
    const simPpt = Number.isFinite(ls?.simPpt) && ls.simPpt > 0 ? ls.simPpt : ppt;
    const gradeBefore = fidelity.grade();
    fidelity.sampleMetrics({
      ppt, simPpt, drsScale: sc, source: pKind,
      canvasW: c2El?.width || 0, canvasH: c2El?.height || 0, dyeRes: faceSz,
    }, exposurePx);
    if (fidelity.grade() !== gradeBefore) { meter.markMetaDirty(); schedulePaintLatency(true); }

    const fastCollarNow = Boolean(ls?.coarseCollar || fstate?.fastCollar);
    const inLodStillNow = Boolean(fstate?.inLodStill);
    const reducedNow = ls
      ? Boolean(ls.reduced || fastCollarNow || inLodStillNow)
      : Boolean(fastCollarNow || inLodStillNow || sc < 0.97 || ppt > 1.12 || pathNow === 'reproj');
    const lodSourceNow = ls?.source || (fastCollarNow ? 'coarse-collar' : inLodStillNow ? 'lod-still' : pathNow === 'reproj' ? 'reproj' : sc < 0.97 ? 'drs' : 'full');

    lastNonFluidTransitionKind = '';
    if (pKind !== prevNonFluidPrint) {
      prevNonFluidPrint = pKind; prevNonFluidDrs = sc; prevNonFluidPpt = ppt; prevNonFluidPath = pathNow;
      prevLodReduced = reducedNow; prevFastCollar = fastCollarNow; prevInLodStill = inLodStillNow; prevNonFluidSliding = slidingNow;
    } else {
      if (pathNow && prevNonFluidPath && pathNow !== prevNonFluidPath) {
        fidelity.noteTransition('render-path-switch', { t, fromPath: prevNonFluidPath, toPath: pathNow });
        lastNonFluidTransitionKind = 'render-path-switch';
      }
      prevNonFluidPath = pathNow;
      const reducedChanged = prevLodReduced !== null && reducedNow !== prevLodReduced;
      const collarChanged = prevFastCollar !== null && fastCollarNow !== prevFastCollar;
      const lodStillChanged = prevInLodStill !== null && inLodStillNow !== prevInLodStill;
      const slidingChanged = prevNonFluidSliding !== null && slidingNow !== prevNonFluidSliding && (collarChanged || reducedChanged);
      if (sc !== prevNonFluidDrs) frameResChanged = true;
      const drsSnapJump = Math.abs(sc - prevNonFluidDrs) >= 0.15;
      const scaleOrPptJump = Math.abs(sc - prevNonFluidDrs) >= 0.08
        || (prevNonFluidPpt > 0 && Math.abs(ppt - prevNonFluidPpt) / Math.max(1, prevNonFluidPpt) >= 0.14);

      if (drsSnapJump) {
        const fromDrs = +prevNonFluidDrs.toFixed(2), toDrs = +sc.toFixed(2);
        const lastFrameBlurred = getLastFrameBlurred();
        const duringMotion = !!(fstate.didMove || fstate.keepMoving || fstate.animating || fstate.restSnap || lastFrameBlurred);
        fidelity.noteTransition('drs-snap', { t, fromScale: fromDrs, toScale: toDrs, abrupt: false, duringMotion });
        skipLog?.recordTierChange?.({ kind: 'drs-snap', fromDrs, toDrs, reason: (fstate.restSnap || lodGov.justRestored) ? 'rest-snap' : 'lod-drs' });
        lastNonFluidTransitionKind = 'drs-snap';
      } else if (reducedChanged || collarChanged || lodStillChanged || slidingChanged || scaleOrPptJump) {
        const trKind = (reducedChanged || collarChanged || lodStillChanged || slidingChanged) ? 'lod-switch' : 'quality-switch';
        const fromDrs = +prevNonFluidDrs.toFixed(2), toDrs = +sc.toFixed(2);
        const duringMotion = !!(fstate.didMove || fstate.keepMoving || fstate.animating || slidingNow);
        fidelity.noteTransition(trKind, {
          t, fromReduced: prevLodReduced, toReduced: reducedNow, fromScale: fromDrs, toScale: toDrs,
          fromPpt: +prevNonFluidPpt.toFixed(2), toPpt: +ppt.toFixed(2), lodSource: lodSourceNow, renderPath: pathNow, duringMotion,
        });
        skipLog?.recordTierChange?.({ kind: trKind, fromDrs, toDrs, reason: lodSourceNow });
        lastNonFluidTransitionKind = trKind;
      }
      prevLodReduced = reducedNow;
      prevFastCollar = fastCollarNow;
      prevInLodStill = inLodStillNow;
      prevNonFluidSliding = slidingNow;
    }
    prevNonFluidDrs = sc;
    prevNonFluidPpt = ppt;
    return { ppt, simPpt, drsScale: sc, transitionKind: lastNonFluidTransitionKind };
  }

  const torusMeter = createTorusMeter();
  function sampleSurfaceFidelity(stage, m, print, fluid) {
    const canvasW = c3El?.width || 0, canvasH = c3El?.height || 0;
    const printedFluid = (print?.kind === 'jets' || print?.kind === 'fluid') && print.torusMode === 'paint' && m?.kind === 'E' && m.st?.key === 'o';
    const tile = printedFluid && !surfaceGuestActiveNow() && stage?.torusSampling?.();
    const detail = tile && torusMeter(tile, canvasW, canvasH);
    const fm = detail && fluid?.hasDomain?.() && fluid.isActive?.() && fluid.getFidelityMetrics?.();
    // The hidden Pattern canvas supplies the solver's grid sizes. The
    // visible Surface supplies the display size and texel magnification.
    fidelity.sampleMetrics({
      source: 'surface', canvasW, canvasH, drsScale: 1,
      ...(detail || { ppt: 1, simPpt: 1 }),
      ...(fm?.source === 'fluid-e' && { simRes: fm.simRes, dyeRes: fm.dyeRes, displayFilter: fm.displayFilter, bloomLevels: fm.bloomLevels }),
    });
  }

  function afterFrameFidelity(ctx, { blurNow, activeDraw, camAcc, cameraSnap }) {
    if (idleSleepCtrl?.isSleeping()) return { isFluidNow: false, lastActiveAt, idleTicks };
    const t = ctx.t, m = page.view.m, print = page.print, disc = getDisc(), fluid = getFluid();
    const stage = getStage(), paneBridge = getPaneBridge(), pane = getPane(), playCtrl = getPlayCtrl();
    const fstate = getFstate(), lodGov = getLodGov(), glide = page.hand.glide, pendingSlide = page.hand.pendingSlide;
    const patZoom = page.view.patZoom, shown2Now = isShown2(), shown3Now = isShown3(), fluidInitStats = getFluidInitStats();

    const holdingNow = !!disc.holding();
    if (holdingNow && fstate.didMove) lastActiveDragMoveAt = t;
    else if (!holdingNow) lastActiveDragMoveAt = -1e9;
    const midActiveDrag = holdingNow && lastActiveDragMoveAt > 0 && (t - lastActiveDragMoveAt) < 140;

    if (activeDraw) { recordFrame('pattern', t, ctx.pace); lastActiveAt = t; idleTicks = 0; }
    else if (lastActiveAt > 0 && idleTicks < 2 && t - lastActiveAt < 45) {
      idleTicks++;
      if (!midActiveDrag) syncMon.idle(t);
    }
    else if (lastActiveAt > 0 && !midActiveDrag) endStreak('pattern');

    governor.sample(t, skipRuns, { isFluid: fluidy() });

    const isFluidNow = !!(fluidy() && fluid.hasDomain() && fluid.isActive() && shown2Now);
    // The generator overlay sits above the fluid readback and can switch
    // painter after the camera stops, even with the simulation paused.
    if (activeDraw || !shown2Now) fidelity.observeGeneratorLine(t,
      shown2Now ? fstate.generatorLine : null, fstate.generatorDraw, m, print?.kind, activeChart());
    const box = (isFluidNow || activeDraw) ? disc.rect() : null;
    const fidSnap = camAcc.fid;
    const slidingNow = !!(fstate.hadSlide || fstate.hadPhase || fidSnap.slideDelta > 0 || performance.now() < page.hand.slideUntil || getSlideSettleFrames() > 0);
    if (skipLog && !skipLog.isPaused() && shown2Now && activeDraw && fstate.didMove &&
        !fstate.zoomChanged && !slidingNow && !glide && !playCtrl.getPlay()) {
      releaseTurn.frame(t, disc.panPhase?.(), m, disc, activeChart(), box, fidSnap);
    } else {
      releaseTurn.idle(t);
    }
    let camMotion = null, exposurePx = 0;
    if (isFluidNow || activeDraw) {
      camMotion = computeCameraFidelityMotion({
        kind: m ? m.kind : 'H', chart: activeChart(),
        W: box?.width > 0 ? box.width : 800, H: box?.height > 0 ? box.height : 600,
        Rpx: disc.Rpx?.() || 0, fitW: disc.fitW?.(), scaleE: disc.scaleE, zoom: patZoom || 1, prevZoom: fidelityLastZoom || 1,
        deep: m?.kind === 'H' ? (disc.deep?.() || null) : null,
        dtSec: ctx.dtSec || 1 / 60, uhpAngle: page.view.uhpAngle, frameAccH: fidSnap.H, frameAccE: fidSnap.E,
        sphereView: m?.kind === 'S' ? m.st?.view : null, prevSphereView: fidSnap.prevSphereView,
        peircePan: m?.kind === 'S' ? m.st?.peircePan : null, prevPeircePan: fidSnap.prevPeircePan,
        riemannView: page.view.riemannView, prevRiemannView: fidSnap.prevRiemannView,
        ringY: m?.st?.view?.[5] || 0,
        euclidSubtype: m ? (euclidSubtype(m) || 'wallpaper') : 'wallpaper', cellScale: disc.cellScale,
        hadSlide: slidingNow, slideDelta: fidSnap.slideDelta,
      });
      const jump = disc.takeLabelJump?.(camMotion.speedPx);
      if (jump && shown2Now && activeDraw && !slidingNow) fidelity.noteLabelJump({ ...jump, t });
      const ghostStepPx = Math.max(camMotion.flowPx, camMotion.zoomPx);
      if ((fstate.didMove || fstate.zoomChanged) && (ghostStepPx > 0.1 || fstate.zoomChanged)) {
        const isWavesFrame = !!(isFluidNow && fluid.isWaves?.());
        const { wStats, wBlur } = isWavesFrame ? readWavesGl(fluid) : { wStats: null, wBlur: null };
        const bInfo = (paneBridge.on && pane?.state().glInfo) ? pane.state().glInfo : (wBlur || disc.blurInfo?.());
        const flStats = (!isWavesFrame && fstate.fluidShutNow) ? fluidMotion(fluid) : null;
        // Only the renderer of this picture can vouch for its shutter.
        // The disc overlay can still report a previous non-fluid exposure.
        const flow = flStats?.flowTaps;
        const fluidTaps = isWavesFrame ? (wBlur?.effectiveTaps ?? wBlur?.blurTaps ?? wStats?.shutTaps ?? 0)
          : (flow?.effective ?? flow?.n2 ?? flStats?.shut?.taps ?? 0);
        const fluidPasses = isWavesFrame ? (wBlur?.blurPasses || 0)
          : (flow?.passes || (flow ? 2 : fluidTaps ? 1 : 0));
        const fluidJitter = isWavesFrame ? !!wBlur?.blurJitter : (flow ? !!flow.jitter : fluidTaps > 0);
        const blurActiveNow = isFluidNow
          ? (isWavesFrame ? !!(wBlur?.blurActive || wStats?.blurActive) : fluidTaps > 0) : !!blurNow;
        // Use travel in the displayed frame only if its shutter actually
        // ran. Never reuse the previous moving frame's ghost measurement.
        if (shown2Now && m?.kind === 'S' && activeChart() === 'globe' && blurActiveNow) exposurePx = ghostStepPx;
        const uiSnap = getUiFlagsFn ? getUiFlagsFn() : null;
        const mShown = disc.marksShown?.() || null;
        const marksVisibleNow = mShown
          ? (!mShown.off && ((mShown.cones || 0) + (mShown.lines || 0) + (mShown.segs || 0) + (mShown.glides || 0) + (mShown.ideal || 0) > 0))
          : Boolean(uiSnap?.marksOn);
        const pathForGhost = activeRenderPath(disc, print?.kind);
        // Submitted geometry can be culled or come from a cached frame.
        // On fluid prints use the current overlay painter's report.
        // Enabled marks alone don't establish that any sharp ink was drawn.
        const scrollSphere = m?.kind === 'S' && usesScrollLayout(print?.kind);
        let generatorDraw = (isFluidNow || scrollSphere) && (uiSnap?.marksOn ?? (mShown?.off === false))
          ? (fstate.generatorDraw || 'unknown') : null;
        if (scrollSphere && generatorDraw === 'sharp' && blurNow && bInfo?.marksInTex) generatorDraw = 'exposed';
        // The fluid probe sees the scene before the generator overlay. A
        // collapsed target can cover it with ink even with a perfect shutter.
        // Allow ordinary resolution changes. Flag only a stretch beyond 4×
        // in CSS pixels, and only for ink submitted on this frame.
        if (generatorDraw === 'exposed' && bInfo?.drewOverlay && bInfo.blurActive
            && bInfo.pxPerCss > 0 && bInfo.pxPerCss < 0.25) {
          fidelity.recordAnomaly('generator-undersampling', {
            t, source: print?.kind, severity: 'high', pxPerCss: bInfo.pxPerCss,
          });
        }
        // The generators' marks (cones, mirrors, axes) that ride sharp over a smeared picture are ghosts he sees (his
        // note of Wed 9 Dec 2026, 11:11), and the frame is graded as if it had no shutter. The names of the corners ride
        // sharp too, to be read, and are a few letters: they say nothing of the picture. Until Sun 13 Dec one name in
        // sight had all of it graded so: the Pebbles of *237 with Decompose on read 0.90 on every moving frame ("it
        // looks super smooth. even though the ghosting thing is going up, it's actually looking very nice", 10:11).
        const estimatedSharp = hasUnblurredPatternMarks({
          isFluid: isFluidNow,
          blurActive: blurNow,
          renderPath: pathForGhost,
          marksShown: mShown,
          marksVisible: marksVisibleNow,
          namesVisible: false,
          blurInfo: bInfo,
        });
        const unblurredGenNow = generatorDraw ? generatorDraw === 'sharp' : Boolean(estimatedSharp);
        const dtMsNow = (ctx.dtSec || 1 / 60) * 1000;
        const ghostRes = fidelity.sampleGhosting({
          stepPx: ghostStepPx, zoomPx: camMotion.zoomPx, t, dtMs: dtMsNow,
          drawHz: resolveEffectiveGhostHz(syncMon.drawHz() || 60, dtMsNow), screenHz: syncMon.clockHz() || 60,
          dpr: typeof window !== 'undefined' ? (window.devicePixelRatio || 1) : 1,
          isPhone: !!fluidInitStats?.isPhone, blurActive: blurActiveNow,
          generatorDraw,
          unblurredMarks: unblurredGenNow,
          ...(unblurredGenNow ? { ghostSource: 'generators' } : {}),
          blurTaps: isFluidNow ? fluidTaps : (bInfo?.effectiveTaps ?? bInfo?.blurTaps ?? 0),
          blurPasses: isFluidNow ? fluidPasses : (bInfo?.blurPasses || 0),
          blurJitter: isFluidNow ? fluidJitter : !!bInfo?.blurJitter,
          tentTravel: flow?.tentTravel, prevTravel: flow?.prevTravel,
          // the exposure's length in steps, as the shutter that drew the frame says it (1: even over the step; 2: a
          // tent of two; ghost-model.js), and the picture's shorter side: what the eye has to follow a point across
          blurSteps: isFluidNow ? (wBlur?.blurSteps ?? flow?.coveredSteps ?? flow?.steps ?? 1) : (bInfo?.blurSteps ?? 1),
          spanPx: Math.min(box?.width > 0 ? box.width : 800, box?.height > 0 ? box.height : 600),
          edges: printEdges(print?.kind),
        });
        if (ghostRes?.counted) {
          meter.markMetaDirty();
          schedulePaintLatency(ghostRes.ghostFrames === 1);
          skipLog?.recordGhosting?.();
        }
      }
    }

    checkViewSwitch();
    const chartNow = activeChart();
    const isHyperbolicDisc = Boolean(m?.kind === 'H' && chartNow === 'disc');
    const isUhPlane = Boolean(m?.kind === 'H' && chartNow === 'uhp');
    let discMask = camMotion ? camMotion.discMask : null;
    if (!discMask && shown2Now) {
      const probeBox = box || disc.rect(), effRpx = disc.Rpx?.() || 0;
      const isCircular = !!m && !(m.kind === 'H' && disc.deep?.()) && ((m.kind === 'H' && (chartNow === 'disc' || chartNow === 'klein' || isRadialChart(chartNow)))
        || (m.kind === 'S' && isSphereDiscChart(chartNow)) || (m.kind === 'E' && (chartNow === 'riemann' || chartNow === 'proj')));
      discMask = (isCircular && effRpx > 0)
        ? discMaskFor(effRpx, probeBox?.width > 0 ? probeBox.width : 800, probeBox?.height > 0 ? probeBox.height : 600,
          (m.kind === 'S' || chartNow === 'riemann') ? 0.5 : 1.0, disc.fitW?.())
        : null;
    }

    const zoomActiveGlobal = !!(fstate.zoomChanged || (camMotion && Math.abs((camMotion.zoomRatio || 1) - 1) > 1e-3));
    const nonFluidZoomSettled = !isFluidNow && prevNonFluidZooming && !zoomActiveGlobal;
    prevNonFluidZooming = !isFluidNow && zoomActiveGlobal;
    if (zoomActiveGlobal) lastFidZoomAt = t;
    const fidZoomingNow = !!(zoomActiveGlobal || (t - lastFidZoomAt) < 160);
    const turnPx = camMotion?.turnPx || 0;
    const stepPxCombined = camMotion ? Math.max(Number(camMotion.flowPx) || 0, Number(camMotion.zoomPx) || 0, Math.abs(turnPx)) : 0;
    if (shown2Now && (fstate.didMove || fstate.zoomChanged)) {
      // Play can turn a rosette under a fixed Riemann sphere. The view's
      // rotation alone then has zero travel, but the Euclidean step turned.
      skipLog?.noteCameraFrame(stepPxCombined, fidSnap.E?.[1]);
    }
    const wheelKindNow = getDisc()?.wheelKind?.() || '';
    const wheelActiveNow = (t - page.hand.lastWheelAt) < 220;
    let dragCadRes = null;
    if (typeof fidelity.sampleDragCadence === 'function') {
      const popsBefore = fidelity.pops();
      dragCadRes = fidelity.sampleDragCadence({
        drew: !!(activeDraw && shown2Now),
        holding: holdingNow, moving: !!(fstate.didMove || zoomActiveGlobal),
        wheeling: wheelActiveNow, wheelKind: wheelKindNow,
        playing: playCtrl.getPlay()?.kind === 'go', coasting: !!(disc.moving() && !holdingNow),
        sliding: slidingNow, zooming: zoomActiveGlobal,
        stepPx: stepPxCombined, turnPx,
        dxPx: (camMotion?.shiftUv?.[0] || 0) * (box?.width || 0),
        dyPx: (camMotion?.shiftUv?.[1] || 0) * (box?.height || 0),
        dtMs: (ctx.dtSec || 1 / 60) * 1000, t,
      });
      if (fidelity.pops() > popsBefore) { meter.markMetaDirty(); schedulePaintLatency(true); skipLog?.onPopsChanged(); }
    }
    if (typeof meter.noteDragCadenceFrame === 'function') {
      meter.noteDragCadenceFrame(t, {
        holding: holdingNow,
        moving: !!(fstate.didMove || zoomActiveGlobal),
        drew: !!activeDraw,
        stepPx: camMotion ? stepPxCombined : null,
        jerk: !!dragCadRes?.jerk,
        stall: dragCadRes?.stall,
      });
    }

    const canvasDimsKey = `${c2El ? c2El.width : 0}x${c2El ? c2El.height : 0}|${c3El ? c3El.width : 0}x${c3El ? c3El.height : 0}`;
    const canvasChanged = prevCanvasDimsKey !== '' && canvasDimsKey !== prevCanvasDimsKey;
    // A drag can resize the render target on contact. Only pixel histories
    // go stale. Ink and camera travel are measured in CSS pixels.
    if (canvasChanged) fidelity.suppress(350, { keepGeneratorLine: true, keepGhostMotion: true });
    prevCanvasDimsKey = canvasDimsKey;
    const gpuMFrame = activeGpuMetrics();
    if (activeDraw) meter.onStripSubmission?.(gpuMFrame);
    // Switching to a preallocated buffer can resize the picture with no
    // allocation. Losing an optional measurement does not establish either.
    const resKeyNow = gpuMFrame?.renderW > 0 && gpuMFrame.renderH > 0
      ? `${gpuMFrame.renderW}x${gpuMFrame.renderH}|${gpuMFrame.simRes}|${gpuMFrame.dyeRes}|${gpuMFrame.childRes}` : '';
    const dimensionsChanged = canvasChanged || (lastResKey !== '' && resKeyNow !== '' && resKeyNow !== lastResKey);
    frameResChanged = dimensionsChanged;
    lastResKey = resKeyNow;

    // A running dye solver supplies the scene in both Jets and Fluid.
    // Waves shares the loop but has no advected dye.
    const isWavesNow = isFluidNow && !!fluid.isWaves?.();
    // The flow meter stops on pause. A moving camera can still erase the
    // frozen picture by repeatedly filtering its fine dye into a new grid.
    const fm = isFluidNow && !isWavesNow ? fluid.getFidelityMetrics() : null;
    const stepClock = isFluidNow && !isWavesNow ? fluid.getStepClock?.() : null;
    if (!isFluidNow || isWavesNow || !activeDraw || dimensionsChanged || canvasChanged) {
      cadenceBurstPos = -1;
      if (!isFluidNow || isWavesNow || dimensionsChanged || canvasChanged) hasSceneBaseline = false;
    }
    const held = fm?.childActive && playCtrl.isPrintPaused?.() && !paintMode() && (fstate.didMove || fstate.zoomChanged);
    if (held && pausedDyeWrites !== null && fm.dyeReprojections > pausedDyeWrites) {
      fidelity.recordAnomaly('paused-dye-reprojection', { source: print?.kind, cooldownMs: 2000 });
    }
    pausedDyeWrites = held ? fm.dyeReprojections ?? null : null;
    const jets = replayMotion?.jets || (skipLog && !skipLog.isPaused() ? jetMotion : null);
    const trackJets = jets && isFluidNow && !isWavesNow && fstate.fluidRunning && !playCtrl.isPrintPaused?.();
    if (jets && shown2Now && m?.kind === 'E' && disc.euclidChart === 'riemann' &&
        print?.kind !== 'draw' && (fstate.drewPattern2 || fstate.drewNonFluid2) && !isPageHiddenNow()) {
      (replayMotion?.pole || riemannPole).frame({ t, geom: disc.euclidGeom, canvas: c2El,
        fluid: isFluidNow, waves: isWavesNow, looker: meter.looker,
        limited: (print?.kind === 'weave' || print?.kind === 'kagome') && disc.renderPath?.() === '2d' });
    }
    const ring = replayMotion?.ring || ringWrap;
    const watchJoin = jets && isFluidNow && !isWavesNow && m?.kind === 'E' &&
      disc.euclidChart === 'ring' && !isPageHiddenNow();
    if (!watchJoin) ring.frame(null);
    if (!trackJets) jets?.interrupt();
    if (!(isFluidNow && !isWavesNow && playCtrl.isPrintPaused?.() && !paintMode())) resetPausedStarProbe();
    const tcDye = trackJets && fluid.isJetsOn?.() && fluid.getTcDye?.();
    if (!tcDye) (jets || jetMotion).tc.interrupt();
    if (isFluidNow) {
      if (!isWavesNow) ensureFidelityGlAttached(fluid);
      if (gpuMFrame) noteGpuMetrics(gpuMFrame, t);
      if (fm) fidelity.sampleMetrics(fm, exposurePx);
      else if (isWavesNow) sampleWavesFidelity(exposurePx);
      else sampleNonFluidFidelity({ slidingNow, exposurePx, t });
      let hadQualityTransition = false;
      for (const tr of fluid.consumeTransitions()) {
        if (!slidingNow || tr.abrupt || tr.kind !== 'init') fidelity.noteTransition(tr.kind, tr);
        if (QUALITY_TRANSITION_KINDS.has(tr.kind) && !(tr.kind === 'child-init' && tr.initial)) {
          hadQualityTransition = true;
          if (tr.fromPx && tr.toPx && tr.fromPx !== tr.toPx) frameResChanged = true;
          skipLog?.recordTierChange?.(tr);
        }
      }
      // A render without bloom can leave the previous scene texture
      // attached. Sampling that again would invent a frozen picture.
      const sceneTex = !isWavesNow && fm?.bloomLevels > 0 ? fluid.getSceneTex() : null;
      const steady = trackJets && sceneTex && fm?.wPx > 0 && fm?.hPx > 0 && camMotion &&
        !fstate.didMove && !fstate.hadPhase && !slidingNow && !fidZoomingNow && !fstate.restSnap &&
        // A scratch FBO can be allocated every few frames with identical scene dimensions.
        !fstate.fluidShutNow && !blurNow && !dimensionsChanged && !hadQualityTransition &&
        !holdingNow && !glide && !disc.moving() && !wheelActiveNow && stepPxCombined < 0.01;
      if (trackJets) {
        const fixed = steady && !paintMode();
        const solver = m.kind === 'S' ? 'sphere' : m.kind === 'H' ? 'hyperbolic' : 'flat';
        const sample = jets.frame(t, solver, fixed, box?.width, box?.height,
          !!fm?.childActive && fm.childBlend > 0, stepClock);
        if (sample && fidelity.sampleDye(sceneTex, fm.wPx, fm.hPx, sample)) scheduleFidelityReadback();
        const moving = !!(fstate.didMove || slidingNow || fidZoomingNow || disc.moving() || wheelActiveNow || stepPxCombined >= 0.01);
        const ground = shown2Now && isHyperbolicDisc && discMask?.[2] === 1 &&
          Math.max(discMask[0], discMask[1]) >= 0.36 && !dimensionsChanged && !hadQualityTransition &&
          fluid.isJetsOn?.() && fluid.getJetsLook?.() === 'glow' && isDark() && !paintMode() &&
          (moving ? 'moving' : fixed ? 'still' : null);
        const picture = jets.picture(t, fixed, sceneTex && fm.wPx, sceneTex && fm.hPx, patZoom >= 1.25, ground);
        if (picture && fidelity.sampleDye(sceneTex, fm.wPx, fm.hPx, picture)) scheduleFidelityReadback(picture.index === 8);
        if (tcDye && fm?.wPx > 0 && fm?.hPx > 0) {
          const ink = jets.tc.request(t, tcDye, moving);
          if (ink) {
            fidelity.sampleDye(tcDye.tex, fm.wPx, fm.hPx, ink);
            // Mobile idle polls are one second apart. Both shared slots
            // can be full by the next look. Allow one deferred, nonblocking
            // poll per scheduled look even when the queue refused this one.
            scheduleFidelityReadback(true);
          }
        }
      }
      if (watchJoin) {
        // Time + Color and the seam share the two sparse readback slots.
        // Never wait for a slot or sample an old bloom texture.
        // Fluid starts in Draw mode. Only an actual brush stroke
        // contaminates the comparison across the join.
        const inspect = !!(steady && fstate.drewPattern2 && !fluid.hasActiveBrush?.());
        const request = ring.frame({ t, domain: fluid.getDomain?.(), geom: disc.euclidGeom,
          view: m.st?.view, width: box?.width, height: box?.height, zoom: patZoom, inspect });
        if (inspect && request && fidelity.sampleDye(sceneTex, fm.wPx, fm.hPx, request)) {
          scheduleFidelityReadback(true);
        }
      }
      if (!isWavesNow && activeDraw && fm?.wPx > 0 && fm?.hPx > 0 && camMotion) {
        const curW = box?.width > 0 ? box.width : fm.wPx, curH = box?.height > 0 ? box.height : fm.hPx;
        const pausedNow = Boolean(playCtrl.isPrintPaused?.() && !paintMode());
        const pausedProbeOk = pausedNow && !hadQualityTransition && !dimensionsChanged && !fluid.hasActiveBrush?.() && !isPageHiddenNow();
        if (!pausedProbeOk) {
          if (pausedStarState.stars.length || pausedStarState.pending) resetPausedStarProbe();
        } else {
          const chartKey = `${m?.kind || 'H'}:${chartNow}:${curW}x${curH}:${fm.wPx}x${fm.hPx}`;
          const fidGen = fidelity.canvasGeneration?.() ?? 0;
          if (chartKey !== pausedStarState.chartKey || fidGen !== pausedStarState.fidGen) {
            resetPausedStarProbe();
            pausedStarState.chartKey = chartKey;
            pausedStarState.fidGen = fidGen;
          }
          const transportArgs = {
            kind: m ? m.kind : 'H', chart: chartNow, W: curW, H: curH, fitW: disc.fitW?.(),
            scaleE: disc.scaleE, zoom: patZoom || 1, prevZoom: fidelityLastZoom || 1,
            uhpAngle: page.view.uhpAngle, frameAccH: fidSnap.H, frameAccE: fidSnap.E,
            sphereView: m?.kind === 'S' ? m.st?.view : null, prevSphereView: fidSnap.prevSphereView,
            peircePan: m?.kind === 'S' ? m.st?.peircePan : null, prevPeircePan: fidSnap.prevPeircePan,
            riemannView: page.view.riemannView, prevRiemannView: fidSnap.prevRiemannView,
            euclidSubtype: m ? (euclidSubtype(m) || 'wallpaper') : 'wallpaper', cellScale: disc.cellScale,
          };
          const hasDisc = Boolean(discMask && discMask[0] > 0 && discMask[1] > 0);
          const inSafeRim = (u, v) => {
            if (!hasDisc) return true;
            const q = Math.hypot((u - (discMask[3] ?? 0.5)) / discMask[0], (v - 0.5) / discMask[1]);
            return q <= (chartNow === 'globe' ? 0.85 : 0.955);
          };
          if (pausedStarState.stars.length) {
            const movedStars = transportChartPoints({ ...transportArgs, points: pausedStarState.stars });
            const nextStars = [];
            for (let i = 0; i < pausedStarState.stars.length; i++) {
              const ms = movedStars[i], prevS = pausedStarState.stars[i];
              if (ms && inSafeRim(ms.u, ms.v)) {
                nextStars.push({
                  id: prevS.id, u: ms.u, v: ms.v,
                  borderStreak: prevS.borderStreak || 0,
                  shiftEpoch: prevS.shiftEpoch || 0,
                });
              }
            }
            pausedStarState.stars = nextStars;
          }
          if (pausedStarState.candBank.length) {
            const movedBank = transportChartPoints({ ...transportArgs, points: pausedStarState.candBank });
            const nextBank = [];
            for (let i = 0; i < pausedStarState.candBank.length; i++) {
              const mb = movedBank[i];
              if (mb && inSafeRim(mb.u, mb.v)) nextBank.push({ u: mb.u, v: mb.v });
            }
            pausedStarState.candBank = nextBank;
          }
          if (pausedStarState.pending?.pts?.length) {
            const movedPend = transportChartPoints({ ...transportArgs, points: pausedStarState.pending.pts });
            for (let i = 0; i < pausedStarState.pending.pts.length; i++) {
              const mp = movedPend[i];
              if (mp && inSafeRim(mp.u, mp.v)) {
                pausedStarState.pending.pts[i].u = mp.u;
                pausedStarState.pending.pts[i].v = mp.v;
              } else {
                pausedStarState.pending.pts[i] = null;
              }
            }
          }
          const starMoving = Boolean(
            fstate.didMove || fstate.zoomChanged || slidingNow || fidZoomingNow
            || disc.moving() || wheelActiveNow || stepPxCombined >= 0.05
          );
          if (!pausedStarState.pending && pausedStarState.stars.length < 2) {
            const pts = [];
            const boxes = [];
            const wPx = fm.wPx, hPx = fm.hPx;
            const texU = 1 / wPx, texV = 1 / hPx;
            const seq = pausedStarState.discoverSeq++;
            if (hasDisc) {
              const rx = discMask[0], ry = discMask[1], cxFrac = discMask[3] ?? 0.5;
              const qRing = transportArgs.kind === 'H' ? [0.892, 0.908, 0.922, 0.935] : [0.896];
              for (let k = 0; k < 512 && boxes.length < 128; k++) {
                const ang = (k + 0.37 * seq) * (2 * Math.PI / 512);
                const qTarget = chartNow === 'globe' ? 0.72 : qRing[(k + seq) % qRing.length];
                const u0 = cxFrac + Math.cos(ang) * qTarget * rx, v0 = 0.5 + Math.sin(ang) * qTarget * ry;
                const sx = Math.round(u0 * wPx - 0.5), sy = Math.round(v0 * hPx - 0.5);
                const u = (sx + 0.5) * texU, v = (sy + 0.5) * texV;
                if (sx >= 4 && sx <= wPx - 5 && sy >= 4 && sy <= hPx - 5 && inSafeRim(u, v)) {
                  const slot = boxes.length;
                  pts.push({ u, v });
                  boxes.push({ sx, sy, dx: slot & 31, dy: slot >> 5, w: 1, h: 1 });
                }
              }
            } else {
              const vBands = [0.08, 0.14, 0.86, 0.92];
              for (let i = 0; i < 128; i++) {
                const u0 = 0.06 + (((i + 0.31 * seq) % 32) / 31) * 0.88;
                const v0 = vBands[i & 3];
                const sx = Math.round(u0 * wPx - 0.5), sy = Math.round(v0 * hPx - 0.5);
                const u = (sx + 0.5) * texU, v = (sy + 0.5) * texV;
                if (sx >= 4 && sx <= wPx - 5 && sy >= 4 && sy <= hPx - 5) {
                  const slot = boxes.length;
                  pts.push({ u, v });
                  boxes.push({ sx, sy, dx: slot & 31, dy: slot >> 5, w: 1, h: 1 });
                }
              }
            }
            const epoch = pausedStarState.epoch;
            const pend = { kind: 'discover', pts };
            const sent = boxes.length > 0 && fidelity.sampleBackbuffer(wPx, hPx, {
              boxes,
              flush: true,
              receive(bytes) {
                if (pausedStarState.pending === pend) pausedStarState.pending = null;
                if (epoch !== pausedStarState.epoch || bytes?.length !== 512) return;
                const hits = extractBackbufferSurveyHits(bytes, pend.pts, { maxOut: 16, minLuma: 0.28, maxLuma: 0.74, minDistUv: 0.025 });
                for (const pk of hits) {
                  if (pausedStarState.candBank.every((s) => Math.hypot(s.u - pk.u, s.v - pk.v) >= 0.025)) {
                    pausedStarState.candBank.push({ u: pk.u, v: pk.v });
                    if (pausedStarState.candBank.length >= 16) break;
                  }
                }
                pausedStarState.discTiles++;
                if (pausedStarState.candBank.length >= 6 || (pausedStarState.discTiles >= 3 && pausedStarState.candBank.length >= 2)) {
                  pausedStarState.trackCount = 0;
                  const take = pausedStarState.candBank.splice(0, 8);
                  pausedStarState.stars = take.map((c) => ({
                    id: pausedStarState.nextId++, u: c.u, v: c.v, borderStreak: 0, shiftEpoch: 0,
                  }));
                  pausedStarState.discTiles = 0;
                }
              },
            });
            if (sent) { pausedStarState.pending = pend; scheduleFidelityReadback(true); }
          } else if (!pausedStarState.pending && pausedStarState.stars.length >= 2 && starMoving) {
            const wPx = fm.wPx, hPx = fm.hPx;
            const texU = 1 / wPx, texV = 1 / hPx;
            const trackStars = pausedStarState.stars.slice(0, 8);
            const boxes = [];
            const snapPts = [];
            for (let s = 0; s < trackStars.length; s++) {
              const stUv = trackStars[s];
              const sx0 = Math.max(0, Math.min(wPx - 4, Math.round(stUv.u * wPx - 2.0)));
              const sy0 = Math.max(0, Math.min(hPx - 4, Math.round(stUv.v * hPx - 2.0)));
              boxes.push({ sx: sx0, sy: sy0, dx: s * 4, dy: 0, w: 4, h: 4 });
              snapPts.push({ id: stUv.id, u: stUv.u, v: stUv.v, sx0, sy0, shiftEpoch: stUv.shiftEpoch || 0 });
            }
            const epoch = pausedStarState.epoch, sampleT = t, speedPx = stepPxCombined;
            const zooming = fidZoomingNow, src = fm?.source || print?.kind || 'fluid-h';
            const sent = fidelity.sampleBackbuffer(wPx, hPx, {
              boxes,
              flush: true,
              receive(bytes) {
                if (epoch !== pausedStarState.epoch || bytes?.length !== 512) return;
                const meas = measureBackbufferStarPatches(bytes, snapPts.length, 32, 4);
                const obs = [];
                for (let i = 0; i < snapPts.length; i++) {
                  const mStar = meas[i];
                  const peakL = mStar?.peakLuma || 0;
                  const contrast = mStar?.contrast || 0;
                  const saturated = peakL >= 0.785;
                  const interior = Boolean(mStar?.valid) && Math.abs(mStar.dxGrid) <= 0.6 && Math.abs(mStar.dyGrid) <= 0.6;
                  const live = pausedStarState.stars.find((x) => x.id === snapPts[i].id);
                  const epochOk = Boolean(live && snapPts[i].shiftEpoch === (live.shiftEpoch || 0));
                  const flatBg = Boolean(mStar?.valid && contrast < 0.025);
                  if (epochOk && !saturated && !flatBg && mStar?.valid && peakL >= 0.14) {
                    const du = (snapPts[i].sx0 + mStar.dxGrid + 2.0) * texU - snapPts[i].u;
                    const dv = (snapPts[i].sy0 + mStar.dyGrid + 2.0) * texV - snapPts[i].v;
                    const gain = interior ? 0.20 : 0.75;
                    if (!interior || Math.hypot(du * wPx, dv * hPx) > 0.45) {
                      const nu = live.u + gain * du;
                      const nv = live.v + gain * dv;
                      if (nu >= 0.005 && nu <= 0.995 && nv >= 0.005 && nv <= 0.995) {
                        live.u = nu; live.v = nv;
                        if (!interior) live.shiftEpoch = (live.shiftEpoch || 0) + 1;
                      }
                    }
                    live.borderStreak = interior ? 0 : (live.borderStreak || 0) + 1;
                  } else if (live && flatBg) {
                    live.borderStreak = (live.borderStreak || 0) + 2;
                  }
                  const drop = saturated || (live && live.borderStreak >= 6);
                  if (drop && live) {
                    const idx = pausedStarState.stars.indexOf(live);
                    if (idx >= 0) pausedStarState.stars.splice(idx, 1);
                  }
                  obs.push({
                    id: snapPts[i].id,
                    valid: Boolean(epochOk && mStar?.valid && interior && !saturated && contrast >= 0.04 && peakL >= 0.24 && peakL <= 0.78),
                    peakLuma: peakL,
                  });
                }
                while (pausedStarState.stars.length < 8 && pausedStarState.candBank.length) {
                  const c = pausedStarState.candBank.shift();
                  if (c && pausedStarState.stars.every((s) => Math.hypot(s.u - c.u, s.v - c.v) >= 0.020)) {
                    pausedStarState.stars.push({ id: pausedStarState.nextId++, u: c.u, v: c.v, borderStreak: 0, shiftEpoch: 0 });
                  }
                }
                const pop = fidelity.observePausedStarSamples(obs, {
                  t: sampleT, source: src, moving: starMoving, zooming, speedPx, paused: true,
                });
                pausedStarState.trackCount++;
                if (pausedStarState.trackCount >= 36) {
                  pausedStarState.stars.length = 0;
                  pausedStarState.trackCount = 0;
                }
                if (pop) {
                  meter.markMetaDirty();
                  schedulePaintLatency(true);
                  skipLog?.onPopsChanged?.();
                }
              },
            });
            if (sent) scheduleFidelityReadback(true);
          } else if (pausedStarState.pending && starMoving) {
            scheduleFidelityReadback(true);
          }
        }
      }
      const pausedNowFluid = Boolean(playCtrl.isPrintPaused?.() && !paintMode());
      if (isFluidNow && !isWavesNow && activeDraw && !pausedNowFluid && fstate.fluidRunning && stepClock) {
        const movingCad = Boolean(
          fstate.didMove || slidingNow || fidZoomingNow || disc.moving() || wheelActiveNow
          || fstate.zoomChanged || (camMotion && (Math.abs(camMotion.zoomRatio - 1) > 1e-3 || camMotion.speedPx >= 0.15))
        );
        fidelity.samplePictureCadence({
          t,
          dtMs: (ctx.dtSec || 1 / 60) * 1000,
          steps: stepClock.steps,
          childSteps: stepClock.childSteps,
          childActive: Boolean(fm?.childActive),
          childBlend: Number.isFinite(fm?.childBlend) ? fm.childBlend : 0,
          moving: movingCad,
          zooming: fidZoomingNow,
          speedPx: camMotion ? camMotion.speedPx : 0,
          paused: false,
          running: true,
          source: fm?.source || print?.kind || '',
        });
      }
      if (sceneTex && fm?.wPx > 0 && fm?.hPx > 0 && camMotion) {
        const curW = box?.width > 0 ? box.width : fm.wPx, curH = box?.height > 0 ? box.height : fm.hPx;
        const zoomRatio = camMotion.zoomRatio;
        const pausedNow = pausedNowFluid;
        const velFallbackPx = lodGov ? lodGov.velEma * 400 * (ctx.dtSec || 1 / 60) : 0;
        const activeFidCapture = Boolean(
          playCtrl.getPlay()?.kind === 'go' || paintMode() || fstate.didMove || fstate.zoomChanged
          || Math.abs(zoomRatio - 1) > 1e-3 || slidingNow || hadQualityTransition || fstate.restSnap
          || disc.moving() || disc.holding() || glide
        );
        const mobileFid = isMobileFidelityDevice();
        const cadenceEligible = activeDraw && !pausedNow && fstate.fluidRunning && !hadQualityTransition && !dimensionsChanged;
        if (cadenceEligible && lastCadenceBurstAt < -1e8) lastCadenceBurstAt = t;
        if (!cadenceEligible) cadenceBurstPos = -1;
        const cadenceInProgress = cadenceEligible && cadenceBurstPos >= 0 && cadenceBurstPos < CADENCE_BURST_LEN;
        const cadenceWantsStart = cadenceEligible && cadenceBurstPos < 0 && (t - lastCadenceBurstAt >= 1000);
        if (!mobileFid || activeFidCapture || cadenceInProgress || cadenceWantsStart || (t - lastIdleFidelitySampleAt >= 1200)) {
          lastIdleFidelitySampleAt = t;
          const skipCompare = (skippedIdleFidelity || !hasSceneBaseline) && !hadQualityTransition;
          skippedIdleFidelity = false;
          hasSceneBaseline = true;
          let cadenceSlot;
          if (cadenceInProgress && !skipCompare) {
            cadenceSlot = cadenceBurstPos++;
            if (cadenceBurstPos >= CADENCE_BURST_LEN) {
              cadenceBurstPos = -1;
              lastCadenceBurstAt = t;
            }
          } else if (cadenceWantsStart) {
            if (!skipCompare) {
              cadenceSlot = 0;
              cadenceBurstPos = 1;
              lastCadenceBurstAt = t;
            } else {
              cadenceBurstPos = 0;
              lastCadenceBurstAt = t;
            }
          }
          const cadenceDone = cadenceSlot === CADENCE_BURST_LEN - 1;
          const hasValidSpatial = fidelity.hasValidSpatial();
          const kickIdx = typeof fidelity.pboKicks === 'function' ? fidelity.pboKicks() : (++mobileFidBatchSeq);
          fidelity.sampleFrame(sceneTex, fm.wPx, fm.hPx, {
            shiftUv: camMotion.shiftUv, rotRad: camMotion.rotRad, aspect: curW / Math.max(1, curH),
            discMask: camMotion.discMask, isHyperbolicDisc, isUhPlane,
            speedPx: Math.max(camMotion.speedPx, fstate.fluidRunning ? Math.max(4, velFallbackPx) : 0),
            flowPx: camMotion.flowPx, zoomRatio, warpZoom: camMotion.warpZoom,
            moving: !!(fstate.didMove || slidingNow || fstate.fluidRunning || Math.abs(zoomRatio - 1) > 1e-3 || camMotion.flowPx > 0.25),
            paused: pausedNow,
            zooming: fidZoomingNow, sliding: slidingNow, shuttering: !!(fstate.fluidShutNow || blurNow),
            dtMs: (ctx.dtSec || 1 / 60) * 1000, deferReadback: true,
            deferKick: !!(mobileFid && !activeFidCapture && !hadQualityTransition),
            flushPbo: hadQualityTransition || !(mobileFid && activeFidCapture),
            flushReadback: hadQualityTransition,
            skipStats: Boolean(!pausedNow && mobileFid && activeFidCapture && !hadQualityTransition && hasValidSpatial && ((kickIdx % 3) !== 0)),
            maxBatchFrames: hadQualityTransition ? 1 : (pausedNow ? (mobileFid ? 6 : 4) : (mobileFid ? (activeFidCapture ? 24 : 16) : 8)), skipCompare,
            ...(cadenceSlot !== undefined ? {
              cadenceSlot,
              cadenceFlush: cadenceDone && !(mobileFid && activeFidCapture),
              childActive: Boolean(fm.childActive),
              childBlend: Number.isFinite(fm.childBlend) ? fm.childBlend : 0,
              steps: stepClock ? stepClock.steps : undefined,
              childSteps: stepClock ? stepClock.childSteps : undefined,
              source: fm.source || print?.kind || '',
            } : {}),
          });
          if (fidelity.hasPendingReadback()) scheduleFidelityReadback(hadQualityTransition || cadenceDone);
        } else skippedIdleFidelity = true;
      } else {
        cadenceBurstPos = -1;
        if (!sceneTex) hasSceneBaseline = false;
      }
      if (!sceneTex && isWavesNow) {
        const { wStats: wStatsProbe, wBlur: wBlurProbe } = readWavesGl(fluid);
        captureWavesProbe(fluid, {
          source: print ? print.kind : 'waves', renderPath: 'waves-gl',
          moving: !!(fstate.didMove || fstate.zoomChanged || slidingNow || fstate.fluidRunning),
          blurActive: !!(fstate.fluidShutNow || blurNow || wBlurProbe?.blurActive || wStatsProbe?.blurActive), drsScale: fidelity.drsScale() || 1,
          ppt: fidelity.ppt() || 1, discMask, isHyperbolicDisc, isUhPlane,
          isCircularOrRosette: Boolean(m && ((m.kind === 'H' && (chartNow === 'disc' || chartNow === 'klein' || isRadialChart(chartNow))) || (m.kind === 'S' && isSphereDiscChart(chartNow)) || (m.kind === 'E' && (chartNow === 'riemann' || chartNow === 'proj' || isRosette(m))))),
          stepPx: camMotion ? Math.max(camMotion.flowPx || 0, camMotion.zoomPx || 0) : 0,
          zooming: fidZoomingNow, sliding: slidingNow, t,
        });
      }
      if (getSlideSettleFrames() > 0 && !pendingSlide) decSlideSettleFrames();
      schedulePaintLatency(false);
    } else if (shown2Now && (activeDraw || fstate.drewNonFluid2)) {
      if (gpuMFrame) noteGpuMetrics(gpuMFrame, t);
      sampleNonFluidFidelity({ slidingNow, exposurePx, t });
      schedulePaintLatency(false);
    } else if (shown3Now && !shown2Now && (activeDraw || fstate.drewSurface3 || fidelity.ppt() === null)) {
      if (gpuMFrame) noteGpuMetrics(gpuMFrame, t);
      sampleSurfaceFidelity(stage, m, print, fluid);
      schedulePaintLatency(false);
    }
    lodGov.justRestored = false;
    const drewNonFluid2ThisFrame = !!fstate.drewNonFluid2; fstate.drewNonFluid2 = false;
    // The offscreen flat tile is an input to a single visible Surface frame.
    const drewPattern2ThisFrame = shown2Now && !!(fstate.drewPattern2 || drewNonFluid2ThisFrame || isFluidNow || activeDraw); fstate.drewPattern2 = false;
    const drewSurface3ThisFrame = !!fstate.drewSurface3; fstate.drewSurface3 = false;
    const notifiedSurface3ThisFrame = !!fstate.notifiedSurface3; fstate.notifiedSurface3 = false;
    const seqMeta = fstate.hasConsumedInputSeq ? { consumedInputSeq: fstate.consumedInputSeq } : {};
    if (drewPattern2ThisFrame) {
      skipLog?.noteFrameRendered?.(gpuMFrame, { pane: 'pattern', ...seqMeta });
    }
    if (drewSurface3ThisFrame) {
      if (notifiedSurface3ThisFrame) {
        if (gpuMFrame && !drewPattern2ThisFrame) skipLog?.sampleGpuMetrics?.(gpuMFrame);
      } else {
        skipLog?.noteFrameRendered?.(!drewPattern2ThisFrame ? gpuMFrame : null, { pane: 'surface', ...seqMeta });
      }
    } else if (!drewPattern2ThisFrame && gpuMFrame && shown3Now && !shown2Now && activeDraw) {
      skipLog?.noteFrameRendered?.(gpuMFrame, { pane: 'surface', ...seqMeta });
    }

    // A decomposed view can show both panes. Measure the Surface after its own draw.
    if (shown3Now && drewSurface3ThisFrame) {
      handleSample = null;
      if (surfaceGuestActiveNow() || isPageHiddenNow()) {
        if (!shown2Now) meter.clearSurfaceProbe?.();
      } else if (c3El && c3El.width >= 32 && c3El.height >= 32) {
        const st3Now = stage?.loopState?.(t);
        if (!st3Now?.animating && (stage?.handleStats || stage?.cutBandInfo) && handleTimer === null) {
          handleTimer = setTimeout(checkHandles, 100);
        }
        fidelity.observeSurfaceAlias(stage, t, isDark(), () =>
          stage === getStage() && m === page.view.m && isShown3() && !surfaceGuestActiveNow() && !isPageHiddenNow());
        if (!shown2Now) maybeScheduleSurfaceProbe({ moving: !!st3Now?.animating, drawn: true, t });
      }
    }

    if (!isFluidNow && shown2Now) {
      if (activeDraw || drewNonFluid2ThisFrame) {
        const cStats = disc.commaStats?.();
        if (cStats && Number.isFinite(cStats.maxSpanFrac) && cStats.maxSpanFrac > 0.85) {
          fidelity.recordAnomaly('comma-screen-fill', { maxSpanFrac: +cStats.maxSpanFrac.toFixed(3), severity: 'high', source: print ? print.kind : '' });
        }
        const renderPathNow = activeRenderPath(disc, print?.kind) || '2d', bInfoNow = disc.blurInfo?.();
        if (renderPathNow === 'domain-gl') {
          if (Number.isFinite(bInfoNow?.atlasPpt) && bInfoNow.atlasPpt > 0) prevDomainAtlasPpt = bInfoNow.atlasPpt;
        } else if (prevProbeRenderPath === 'domain-gl' && (renderPathNow === 'chain-gl' || renderPathNow === '2d')) {
          if (prevDomainAtlasPpt > 0 && prevDomainAtlasPpt < 0.72) {
            fidelity.recordAnomaly('zoom-quality-pop', {
              fromPath: 'domain-gl', toPath: renderPathNow, atlasPpt: +prevDomainAtlasPpt.toFixed(3),
              severity: prevDomainAtlasPpt < 0.5 ? 'high' : 'medium', source: print ? print.kind : '',
            });
          }
          prevDomainAtlasPpt = 1;
        }
        const renderPathChanged = prevProbeRenderPath !== '' && renderPathNow !== prevProbeRenderPath;
        prevProbeRenderPath = renderPathNow;
        const movingNow = !!(fstate.didMove || fstate.zoomChanged || fstate.hadSlide || fstate.hadPhase);
        const motionOnset = movingNow && !prevProbeMoving; prevProbeMoving = movingNow;
        const blurChanged = blurNow !== prevProbeBlur; prevProbeBlur = blurNow;
        const liProbe = disc.lodInfo ? disc.lodInfo() : { drsScale: 1, patScale: 1 };
        const lsProbe = disc.lodState ? disc.lodState() : null;
        const drsNow = Number.isFinite(lsProbe?.scale) && lsProbe.scale > 0
          ? Math.max(0.25, lsProbe.scale)
          : Math.max(0.25, Math.min(liProbe.drsScale || 1, liProbe.patScale || 1));
        const drsChanged = Math.abs(drsNow - prevProbeDrs) >= 0.05; prevProbeDrs = drsNow;
        const lodChangedNow = Boolean(lastNonFluidTransitionKind) || drsChanged || renderPathChanged;
        const probeHint = lastNonFluidTransitionKind || (nonFluidZoomSettled ? 'quality-switch' : '');
        lastNonFluidTransitionKind = '';
        if (!isPageHiddenNow() && c2El && c2El.width >= 32 && c2El.height >= 32) {
          maybeScheduleNonFluidProbe({
            source: print ? print.kind : '', renderPath: renderPathNow, renderPathChanged, motionOnset,
            moving: movingNow, restSnap: !!fstate.restSnap, blurChanged, drsChanged,
            lodChanged: lodChangedNow, zoomSettled: nonFluidZoomSettled, causeHint: probeHint,
            blurActive: blurNow, drsScale: drsNow, ppt: fidelity.ppt() || (1 / drsNow),
            discMask, isHyperbolicDisc, isUhPlane,
            isCircularOrRosette: Boolean(m && ((m.kind === 'H' && (chartNow === 'disc' || chartNow === 'klein' || isRadialChart(chartNow))) || (m.kind === 'S' && isSphereDiscChart(chartNow)) || (m.kind === 'E' && (chartNow === 'riemann' || chartNow === 'proj' || isRosette(m))))),
            stepPx: camMotion ? Math.max(camMotion.flowPx || 0, camMotion.zoomPx || 0) : 0,
            zooming: fidZoomingNow, sliding: slidingNow,
            lateFrame: Boolean((ctx.handoverMs || 0) >= 4 || (ctx.dtSec || 0) > 0.025), t,
          });
        }
      }
      disc.clearGlFrameDrawn?.();
    }

    if (isFluidNow || activeDraw) {
      camAcc.resetFidelity(cameraSnap);
      fidelityLastZoom = patZoom || 1;
      scheduleGlErrorCheck(performance.now());
    }
    const fidGradeNow = fidelity.grade();
    if (fidGradeNow !== prevFidGrade) {
      prevFidGrade = fidGradeNow;
      skipLog?.noteGrade?.(fidGradeNow, fidelity.ppt());
    }
    return { isFluidNow, lastActiveAt, idleTicks };
  }

  function initTelemetry(tDeps) {
    const { app, search, hash, perf, loop, cardsEl, newBuildBtn, beforeLeave, handAt, getCatalogOpenSnap, getUiFlags, onSleep, onWake } = tDeps;
    getUiFlagsFn = typeof getUiFlags === 'function' ? getUiFlags : null;
    if (fidelity.ppt() === null) {
      if (isShown3() && !isShown2()) {
        sampleSurfaceFidelity(getStage(), page.view.m, page.print, getFluid());
      } else if (fluidy()) {
        const fl0 = getFluid();
        const fm0 = fl0 && !(fl0.isWaves && fl0.isWaves()) ? fl0.getFidelityMetrics?.() : null;
        if (fm0) fidelity.sampleMetrics(fm0);
        else if (fl0?.isWaves?.()) sampleWavesFidelity();
        else fidelity.sampleMetrics({ ppt: 1, simPpt: 1, drsScale: 1, source: page.print.kind || 'fluid', canvasW: c2El?.width || 0, canvasH: c2El?.height || 0 });
      } else {
        sampleNonFluidFidelity();
      }
    }
    skipLog = createSkipLogger({
      panDrift, jetMotion, releaseTurn, ringWrap, unfoldSeams, riemannPole,
      getVisiblePanes: () => viewportWatch?.visiblePanes?.(isShown2(), isShown3()) ?? 'unknown',
      app, defaultEndpoint: DEFAULT_TELEMETRY_ENDPOINT, search, hash,
      getSync: () => syncStats(), getSyncCursor: () => syncMon.cursor(),
      getSyncWindowMax: (since, opts) => syncMon.windowMax(since, opts),
      getPresentation: syncMon.getPresentation, resetPresentation: syncMon.resetPresentation,
      getLatency: () => latencyMeter.stats(),
      getEpisodeLatency(opts) {
        if (!replayMotion) return latencyMeter.episodeStats(opts);
        // The paused logger can still flush locally. The trace owns the
        // counters until it ends, even across normal episode boundaries.
        if (opts?.reset && opts.endView) latencyMeter.breakStreak();
        return null;
      },
      getPerfStages: () => perf.summary(180).stages,
      getFidelity: () => fidelity.get({ episode: true }),
      readFidelityGrade: fidelity.readFidelityGrade,
      resetImageWindow: fidelity.resetImageWindow,
      resetFidelityWindow() { fidelity.resetReportWindow(); viewportWatch?.check(); },
      getGhostWindowMax: (since, opts) => fidelity.ghostWindowMax(since, opts),
      getGovernor: () => governor?.snapshot() || null, getMarkFace: () => meterFace().text,
      getSkipMeter: meter.getSkipMeter, resetSkipMeterWindow: meter.resetSkipMeterWindow,
      getPacer: () => getMotionPacer()?.snapshot() || null, getFluidStats: () => getFluid()?.stats?.() || null,
      getFluidMotion: () => fluidMotion(getFluid()),
      getZoom: () => page.view.patZoom, getWheelKind: () => getDisc()?.wheelKind?.() || '',
      getPlaySummary: () => getPlayCtrl()?.playSummary?.() || null, getPaintState: () => getFluid()?.painted?.() || null,
      getUiState: () => {
        const d = getDisc(), r2 = d?.rect?.(), catSnap = getCatalogOpenSnap(), ui = getUiFlags(), fl = getFluid();
        return {
          mainTab: ui.mainTab, theme: isDark() ? 'dark' : 'light', framed: !!ui.framedElsewhere,
          marksOn: ui.marksOn, full: !!ui.full, visc: ui.visc, multiscale: ui.multiscale,
          fluidMode: fluidy() ? (fl.getMode() || '') : '', toplineOn: !meter.isToplineOff(),
          ...meter.toplineReading(),
          cssPx: r2?.width > 0 ? `${Math.round(r2.width)}x${Math.round(r2.height)}` : '',
          catalogOpen: !!catSnap, catalogCat: catSnap?.cat || '',
          printMenuOpen: !!ui.printMenuOpen, printTuning: !!ui.printTuning, viewsNoteOpen: !!ui.viewsNoteOpen,
          infoOpen: !!ui.infoOpen, zipOpen: !!ui.zipOpen, unfoldOpen: !!ui.unfoldOpen,
          focused: typeof document !== 'undefined' && typeof document.hasFocus === 'function' ? !!document.hasFocus() : undefined,
          hidden: typeof document !== 'undefined' ? !!document.hidden : undefined,
          idleSleep: !!idleSleepCtrl?.isSleeping(),
        };
      },
      getBuildId: () => (typeof window !== 'undefined' && window.__ORBIFLOW_BUILD__ ? String(window.__ORBIFLOW_BUILD__) : ''),
      getBuildTs: () => (typeof window !== 'undefined' && window.__ORBIFLOW_BUILD_TS__ ? String(window.__ORBIFLOW_BUILD_TS__) : (typeof globalThis !== 'undefined' && globalThis.__ORBIFLOW_BUILD_TS__ ? String(globalThis.__ORBIFLOW_BUILD_TS__) : '')),
      getBuildMark: () => (typeof window !== 'undefined' && window.__ORBIFLOW_BUILD_MARK__ ? String(window.__ORBIFLOW_BUILD_MARK__) : ''),
      getAddressHash: () => { const last = page.layout.addrLast; return last ? '#' + last : (typeof location !== 'undefined' ? (location.hash || '') : ''); },
      getView: () => {
        const m = page.view.m, print = page.print, fl = getFluid(), pc = getPlayCtrl(), ui = getUiFlags();
        return {
          sig: m ? sigText(m) : '', kind: m ? m.kind : '', print: print.surfacePrint || print.kind, chart: m ? activeChart() : '',
          mode: ui.unfoldOpen ? 'unfold' : ui.zipOpen ? 'zip' : ui.full ? 'full' : (fluidy() && !print.surfacePrint ? fl.getMode() : ui.mainTab),
          jetsLook: print.kind === 'jets' ? (fl.getJetsLook() || '') : '', zoom: page.view.patZoom,
          tier: governor ? governor.tier : 0, toy: !!ui.toy, decomposing: !!ui.decomposing,
          surfaceView: ui.surfaceView,
          playing: pc.getPlay()?.kind === 'go', url: typeof location !== 'undefined' ? (location.hash || '') : '',
        };
      },
      getDeviceClass: () => governor?.snapshot()?.gpuClass || '',
      getGpuMetrics: () => activeGpuMetrics(),
      getSurfaceStats: () => {
        if (!isShown3() || surfaceGuestActiveNow()) return null;
        const stage = getStage(), stats = stage?.meshStats?.();
        return handleSample && handleSample.stage === stage && handleSample.model === page.view.m
          ? { ...stats, ...handleSample.sample } : stats || null;
      },
      onTabReturn: (info) => {
        if (!info) return;
        const print = page.print;
        fidelity.suppress(450);
        fidelity.recordAnomaly(info.kind || (info.reload ? 'tab-return-reload' : 'tab-return'), {
          tabReturnMs: Number.isFinite(info.hiddenMs) ? Math.round(info.hiddenMs) : 0,
          severity: info.reload ? 'high' : 'low', source: print ? print.kind : '',
        });
        if (isShown3() && !surfaceGuestActiveNow()) { deps.markDirty3?.(); getStage()?.request?.(); request('tab-return'); }
        else if (isShown2()) {
          request('tab-return');
          if (!fluidy() && !(getDisc()?.isGlActive?.())) triggerImmediateProbe();
        }
      },
      onNoopClick: (detail) => {
        const print = page.print;
        fidelity.recordAnomaly('noop-click', {
          control: detail?.control || detail?.id || '',
          reason: detail?.reason || detail?.note || '',
          sig: detail?.sig || '',
          severity: 'low',
          source: print ? print.kind : '',
        });
      },
      getFramePhase: () => {
        const rec = perf?.ring?.(1)[0], times = getTimes();
        const fl = getFluid(), pc = getPlayCtrl(), d = getDisc(), st = getStage(), fstate = getFstate();
        let stageName = '', topMs = 0;
        if (rec?.stages) for (const [k, v] of Object.entries(rec.stages)) if (v > topMs) { topMs = v; stageName = k; }
        const jsMs = Number.isFinite(rec?.scriptTotalMs) ? +rec.scriptTotalMs.toFixed(2) : +((times.scene + times.paint + times.weave + times.collars) || 0).toFixed(2);
        const phase = paintMode() ? 'paint' : (pc.getPlay()?.kind === 'go') ? 'play'
          : (page.hand.glide || pc.getPlay()) ? 'glide' : fstate.zoomChanged ? 'zoom' : d.holding() ? 'drag'
          : d.moving() ? 'swipe' : (page.hand.pendingSlide || fstate.hadSlide) ? 'slide'
          : (page.figure.phases.length > 0 || (isShown3() && st.loopState(performance.now()).wantTick)) ? 'surface'
          : (fluidy() && fl.isRunning?.()) ? 'fluid' : 'rest';
        return { phase, jsMs, stage: stageName, resChanged: frameResChanged };
      },
      getGpuRenderer: () => governor?.snapshot()?.renderer || '',
    });
    const hostWin = rootEl?.ownerDocument?.defaultView || (typeof window !== 'undefined' ? window : null);
    const rafGate = installRafGate(hostWin);
    let buildWatch = null;
    const explicitIdleMs = parseIdleSleepMs(search, hash, null);
    const idleTimeoutMs = explicitIdleMs !== null ? explicitIdleMs : (parseSyncConfig(search, hash).screen === true ? 0 : undefined);
    const rawIdleCtrl = createIdleSleepController({
      ...(idleTimeoutMs !== undefined ? { timeoutMs: idleTimeoutMs } : {}),
      onSleep: ({ afterMs }) => {
        loop.setPaused(true);
        rafGate.pause();
        if (handleTimer !== null) { clearTimeout(handleTimer); handleTimer = null; }
        meter.clearFidelityReadbackTimer?.();
        meter.clearSurfaceProbe?.();
        jetMotion?.interrupt?.();
        jetMotion?.tc?.interrupt?.();
        ringWrap?.frame?.(null);
        endStreak();
        syncMon.away();
        screenLink.pause();
        buildWatch?.rest();
        if (skipLog) {
          skipLog.recordEvent('idle-sleep', { ms: Math.round(afterMs) });
          skipLog.flush('idle-sleep');
          skipLog.setIdleSleeping(true);
        }
        onSleep?.();
      },
      onWake: ({ reason }) => {
        endStreak();
        syncMon.away();
        fidelity.suppress(450);
        governor.resetWindow();
        getDisc()?.resetGpuMonitor?.();
        getFluid()?.resetGpuMonitor?.();
        getStage()?.resetGpuMonitor?.();
        jetMotion?.interrupt?.();
        jetMotion?.tc?.interrupt?.();
        ringWrap?.frame?.(null);
        screenLink.resume();
        if (skipLog) {
          skipLog.setIdleSleeping(false);
          skipLog.recordEvent('idle-wake', { reason });
        }
        rafGate.resume();
        loop.setPaused(false);
        onWake?.();
        buildWatch?.back();
      },
    });
    const closeIdleSleep = () => {
      rawIdleCtrl.close();
      rafGate.close();
    };
    idleSleepCtrl = { ...rawIdleCtrl, close: closeIdleSleep, destroy: closeIdleSleep };

    const extraPatternEls = [p2El].filter((e) => e && e !== c2El);
    const extraSurfaceEls = [zipcEl, unfcEl].filter((e) => e && e !== c3El);
    skipLog.attachGestureCapture({
      patternEl: c2El, ...(extraPatternEls.length ? { patternEls: extraPatternEls } : {}), getPatternRect: () => getDisc().rect(),
      surfaceEl: c3El, ...(extraSurfaceEls.length ? { surfaceEls: extraSurfaceEls } : {}), getSurfaceRect: getStage()?.ok ? () => getStage().rect() : null,
      cardsEl, isPainting: () => paintMode(),
    });
    // A clipped pane can stay still for the rest of the visit. Observe layout
    // independently of the draw loop. The meter's onPop/onAnomaly hooks also
    // wake the logger for an episode without any further rendered frames.
    viewportWatch = watchViewportFidelity({ rootEl, report: info => fidelity.noteViewportFault(info),
      onFit: pane => { skipLog.noteVisiblePanes(); fidelity.noteViewportFit(pane); } });
    skipLog.onViewChange('init');
    rootEl?.ownerDocument?.defaultView?.addEventListener('pagehide', event => {
      if (!event.persisted) viewportWatch.destroy();
    });
    syncLateGlDevice();

    // Nothing moves: for a second no hand has been on the page and no pane has drawn a picture. The Jets and the Waves
    // flow by themselves and never come to rest, so there it is that nothing but the flow moves: no coast, no slide, no
    // Play, and no shape that turns, unfolds or zips up (Unfold and Zip it up draw only as they move).
    const still = () => {
      const now = performance.now();
      if (isMovingNow() || page.figure.phases.length > 0 || now - handAt() <= STILL_MS) return false;
      if (now - meter.lastFrameAt() > STILL_MS) return true;
      if (!fluidy() || !getFluid().isRunning()) return false;
      return surfaceGuestActiveNow() ? now - meter.lastFrameAt('surface') > STILL_MS : !(isShown3() && getStage().loopState(now).animating);
    };
    buildWatch = mountBuildWatch({ btn: newBuildBtn, isLocal: isLocalDevHost, beforeLeave, still, asleep: () => idleSleepCtrl.isSleeping() });
    return { skipLog, idleSleepCtrl };
  }

  return {
    meter, governor, holdTier, syncLateGlDevice, activeGpuMetrics, sampleNonFluidFidelity, afterFrameFidelity, initTelemetry,
    getSkipLog: () => skipLog, getIdleSleepCtrl: () => idleSleepCtrl, beginMotionReplay,
    getPanDrift: () => replayMotion?.pan || (skipLog && !skipLog.isPaused() ? panDrift : null),
    getLastActiveAt: () => lastActiveAt, getIdleTicks: () => idleTicks,
    clearPatternStreak: () => { lastActiveAt = 0; idleTicks = 0; },
    notePatternIdleTick: (t) => { idleTicks++; syncMon.idle(t); },
    resetFidelityZoom: (z = 1) => { fidelityLastZoom = z; },
    getFrameResChanged: () => frameResChanged, getLastGlRendererSeen: () => lastGlRendererSeen, isMobileFidelityDevice,
    latencyMeter, syncMon, fidelity, screenLink, markViewSwitch, sizeLatencyCanvas, meterFace, paintLatency,
    recordFrame, inspectUnfoldSeams, endStreak, setTopline, syncStats, setScreenWatch, initScreenWatch, paintAfterProbe,
  };
}
