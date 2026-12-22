// page-fidelity.js — Meter, governor, fidelity tracking, skip-log telemetry, and idle-sleep controller for page.js.

import { createGovernor, readGlRenderer } from './governor.js';
import { isRadialChart } from './radial-chart.js';
import { getKnobs } from './knobs.js';
import { createPageMeter, isLocalDevHost, QUALITY_TRANSITION_KINDS } from './page-meter.js';
import { computeCameraFidelityMotion, discMaskFor } from './fidelity.js';
import { watchViewportFidelity } from './viewport-fidelity.js';
import { createSkipLogger, DEFAULT_TELEMETRY_ENDPOINT } from './skip-log.js';
import { createIdleSleepController, parseIdleSleepMs } from './idle-sleep.js';
import { installRafGate } from './raf-gate.js';
import { mountBuildWatch, STILL_MS } from './build-watch.js';
import { parseSyncConfig } from './vsync.js';
import { sigText } from './model.js';
import { euclidSubtype } from './euclid-chart.js';
import { isSphereDiscChart } from './sphere-chart.js';
import { printEdges } from './ghost-model.js';
import { createSurfaceGuests } from './surface-guest.js';
import { compute3dGhostStep, guestExposure, ghostExposureFields } from './surface-ghost.js';
import { createSceneMeters } from './scene-meters.js';
import { createPausedStars } from './paused-stars.js';
import { createWavesProbe } from './waves-probe.js';
import { createGpuReport } from './gpu-report.js';
import { createPatternQuality } from './pattern-quality.js';
import { createSurfaceQuality } from './surface-quality.js';
import { createSceneSample } from './scene-sample.js';
import { createPatternGhost } from './pattern-ghost.js';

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

  // What initTelemetry makes; null until then.
  let skipLog = null, idleSleepCtrl = null, getUiFlagsFn = null, viewportWatch = null;
  const getSkipLog = () => skipLog;
  // The pattern's streak: its last frame that moved, and the still ones since.
  let lastActiveAt = 0, idleTicks = 0;
  let frameResChanged = false;
  const noteResChanged = () => { frameResChanged = true; };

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

  let lastGlRendererSeen = '';
  function syncLateGlDevice(glHint = null) {
    if (lastGlRendererSeen) return;
    const gl = resolveCurrentGl(glHint);
    if (!gl) return;
    const renderer = readGlRenderer(gl);
    if (!renderer) return;
    lastGlRendererSeen = renderer;
    if (governor) {
      governor.reclassify(gl); governor.reclassify(renderer);
      try { setQualityNow(governor.snapshot()); } catch { /* ignore */ }
      page.pane.knobsSnap = getKnobs();
    }
    if (skipLog) skipLog.refreshDevice();
  }

  const getUiFlags = () => (getUiFlagsFn ? getUiFlagsFn() : null);
  const guests = createSurfaceGuests({ rootEl, c3El, page, getStage, getUiFlags, getUnfView: deps.getUnfView, getZipView: deps.getZipView });

  const isMovingNow = () => {
    const disc = getDisc(), playCtrl = getPlayCtrl();
    return !!(disc.moving() || disc.holding() || page.hand.glide || playCtrl.getPlay() || page.hand.pendingSlide);
  };

  const meter = createPageMeter({
    rootEl, fpsBtn, fpsHideBtn, fpsCanvas, isDark,
    getModel: () => page.view.m, getPrint: () => page.print, getDisc, getFluid, getChainGl, getStage, getMotionPacer,
    getGovernor: () => governor, getSkipLog, getTimes,
    getC2El: () => c2El, getC3El: () => c3El, getFrameDrawCount,
    isInTick: () => page.hand.inTick, isShown2, isShown3, isSurfaceGuestActive: guests.active, fluidy, activeChart, fitMain,
    onEndPatternStreak: () => { lastActiveAt = 0; idleTicks = 0; },
    onGlReady: (gl) => syncLateGlDevice(gl),
    getIsMobile: () => isMobileFidelityDevice(),
    isFidelitySteadyIdle: () => isFidelitySteadyIdleNow(),
    isMoving: isMovingNow,
    requestSurfaceRedraw: () => {
      if (isShown3() && !guests.active()) { deps.markDirty3?.(); getStage()?.request?.(); request('probe'); }
    },
  });

  const {
    latencyMeter, syncMon, fidelity, screenLink, looker, inTurn,
    markViewSwitch, checkViewSwitch, maybeScheduleNonFluidProbe, maybeScheduleSurfaceProbe, clearSurfaceProbe,
    triggerImmediateProbe, scheduleGlErrorCheck, noteGpuMetrics, ensureFidelityGlAttached,
    scheduleFidelityReadback, clearFidelityReadbackTimer, schedulePaintLatency, sizeLatencyCanvas, meterFace, paintLatency,
    markMetaDirty, setQualityNow, getQualityNow, noteDragCadenceFrame, setTcDiscrepancy,
    recordFrame: meterRecordFrame, endStreak: meterEndStreak, setTopline, syncStats, setScreenWatch, initScreenWatch, paintAfterProbe,
  } = meter;
  // What a look at the picture found is told where it shows: the meter's line is painted again, and the episode hears of it.
  const tell = {
    pop() { markMetaDirty(); schedulePaintLatency(true); skipLog?.onPopsChanged(); },
    /** (of what fidelity.sampleGhosting found of a step) */
    ghost(found) {
      if (!found?.counted) return;
      markMetaDirty();
      schedulePaintLatency(found.ghostFrames === 1);
      skipLog?.recordGhosting();
    },
  };
  const {
    panDrift, releaseTurn, ringWrap, riemannPole, unfoldSeams, inspectUnfoldSeams, jetMotion, beginMotionReplay, isReplaying,
    getPanDrift, aimSceneMeters, sampleJets, sampleJoin,
  } = createSceneMeters({
    meter, isShown3, c2El, isDark, paintMode, getSkipLog, getViewportWatch: () => viewportWatch, isPageHiddenNow,
  });
  const pausedStars = createPausedStars({ meter, tell, isPageHiddenNow });

  function resolveActive3dSnap() {
    if (typeof isShown3 === 'function' && !isShown3()) return null;
    const stage = getStage();
    const surf = guests.canvas();
    const dpr = Math.min(2, typeof window !== 'undefined' ? (window.devicePixelRatio || 1) : 1);
    const rectFallback = stage?.rect?.();
    // The step is in CSS px: a canvas's own box first. Its buffer over the device's ratio is short of
    // that wherever the renderer caps its pixels (a 921 px pane drawn 1588 wide read as 794).
    const dimsOf = (el) => ({
      w: el?.clientWidth > 0 ? el.clientWidth : el?.width > 0 ? el.width / dpr : (rectFallback?.width > 0 ? rectFallback.width : 340),
      h: el?.clientHeight > 0 ? el.clientHeight : el?.height > 0 ? el.height / dpr : (rectFallback?.height > 0 ? rectFallback.height : 320),
    });
    if (surf.guest === 'zip') {
      const zipView = guests.view('zip');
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
      const unfView = guests.view('unf');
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

  let prev3dView = null;
  const forget3dView = () => { prev3dView = null; };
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
    tell.ghost(ghostRes);
    return ghostRes;
  }

  function recordFrame(stream, t, pace = null) {
    if (idleSleepCtrl?.isSleeping()) return;
    meterRecordFrame(stream, t, pace);
    if (stream === 'surface') {
      sampleSurface3dGhosting(t, pace);
      const fstate = typeof getFstate === 'function' ? getFstate() : null;
      if (fstate) fstate.notifiedSurface3 = true;
      skipLog?.noteFrameRendered(null, {
        pane: 'surface',
        ...(fstate?.hasConsumedInputSeq ? { consumedInputSeq: fstate.consumedInputSeq } : {}),
      });
    }
  }

  function endStreak(stream) {
    if (!stream || stream === 'surface') forget3dView();
    meterEndStreak(stream);
  }

  const initStats = getFluidInitStats();
  let prevGovTier = -1;
  const governor = createGovernor({
    getGl: () => resolveCurrentGl(),
    isPhone: initStats?.isPhone ? true : undefined,
    isTouch: initStats?.isMobile ? true : undefined,
    baseIters: initStats && Number.isFinite(initStats.pressureIters) ? initStats.pressureIters : undefined,
    onTierChange: (snap) => {
      const prevTier = prevGovTier;
      setQualityNow(snap || getQualityNow());
      if (snap && Number.isFinite(snap.tier)) prevGovTier = snap.tier;
      if (prevTier >= 0 && snap && snap.tier !== prevTier) {
        fidelity.noteTransition('tier-change', { fromTier: prevTier, toTier: snap.tier, reason: snap.reason, mode: snap.mode, abrupt: false });
        skipLog?.recordTierChange({
          kind: 'tier', fromTier: prevTier, toTier: snap.tier, reason: snap.reason,
          mode: snap.mode, gpuClass: snap.gpuClass, recentGpuSkipPct: snap.recentGpuSkipPct,
        });
      }
      markMetaDirty();
      paintLatency(true);
      page.pane.knobsSnap = getKnobs();
      if (page.view.m && onTierInvalidate) onTierInvalidate();
    },
  });
  page.pane.knobsSnap = getKnobs();
  setQualityNow(governor.snapshot());
  // (it goes by the runs of late frames, the count its limits were set by; the line's skips are the pictures left out: vsync.js)
  const skipRuns = { stats: () => syncMon.runStats() };
  prevGovTier = Number.isFinite(getQualityNow()?.tier) ? getQualityNow().tier : 0;

  function holdTier(next) {
    const snap = governor.setTier(next);
    try { setQualityNow(governor.snapshot()); } catch { /* as it was */ }
    markMetaDirty();
    paintLatency(true);
    return snap;
  }
  const { readWavesGl, sampleWavesFidelity, probeWaves } = createWavesProbe({
    page, meter, isShown2, c2El, getFluid, isRosette, getSkipLog, isPageHiddenNow,
  });
  const { activeGpuMetrics } = createGpuReport({
    getFluid, getDisc, isShown2, fluidy, c2El, getFrameDrawCount, getClocksView, isShown3, c3El, getStage, guests, readWavesGl,
  });
  const { sampleNonFluidFidelity, probePattern } = createPatternQuality({
    page, meter, getDisc, getFstate, getLodGov, c2El, getLastFrameBlurred, isRosette, getSkipLog, noteResChanged,
    isClocksBallActive, activeRenderPath, isPageHiddenNow,
  });
  const { restHandles, getSurfaceStats, sampleSurfaceFidelity, probeSurface } = createSurfaceQuality({
    deps, page, meter, isShown3, getStage, c3El, isDark, getSkipLog, isPageHiddenNow, guests,
  });
  const { sampleCadence, restScene, sampleScene } = createSceneSample({ meter, paintMode, isMobileFidelityDevice });
  const { sampleGhost } = createPatternGhost({
    meter, tell, getPaneBridge, getPane, getFluidInitStats, activeChart, fluidMotion, activeRenderPath, getUiFlags, readWavesGl,
  });

  /**
   * What one frame is, for the steps of afterFrameFidelity and the parts they ask: made once a frame. Its first facts are read
   * here; the others stand as they do until the step they are listed under has found them.
   */
  const frameOf = (ctx, blurNow, activeDraw, fidSnap) => ({
    ctx, t: ctx.t, dtMs: (ctx.dtSec || 1 / 60) * 1000, blurNow, activeDraw, fidSnap,
    m: page.view.m, print: page.print, disc: getDisc(), fluid: getFluid(), stage: getStage(), playCtrl: getPlayCtrl(),
    fstate: getFstate(), lodGov: getLodGov(), glide: page.hand.glide, pendingSlide: page.hand.pendingSlide,
    patZoom: page.view.patZoom, shown2Now: isShown2(), shown3Now: isShown3(),
    // noteStreak: a hand holds the picture
    holdingNow: false,
    // readPicture: a flow draws it, its box on the page, and the generators slide or a cut turns
    isFluidNow: false, box: null, slidingNow: false,
    // measureCamera: the view before and now, how far that took the picture (fidelity-math.js; null: not measured), and the step in px, its zoom or its flow
    cameraStep: null, camMotion: null, stepPx: 0,
    // sampleGhost: how much of that way its shutter was open for
    exposurePx: 0,
    // readChart: the chart, whether its picture ends at a circle, and the disc that it ends at (null: none)
    chartNow: '', isHyperbolicDisc: false, isUhPlane: false, isRound: false, discMask: null,
    // measureTravel: a zoom in this frame, one just over, one within 160 ms; the turn and the whole way in px; the wheel
    zoomActiveGlobal: false, nonFluidZoomSettled: false, fidZoomingNow: false, turnPx: 0, stepPxCombined: 0, wheelActiveNow: false,
    // watchSize: the renderer's own count of the frame, and whether the picture has another size
    gpuMFrame: null, dimensionsChanged: false,
    // readScene: what flows (the Waves, or the dye of the Jets and the Fluid; fm and stepClock are the dye solver's), whether it is
    // paused and no brush can change it
    isWavesNow: false, dyeNow: false, fm: null, stepClock: null, printPaused: false, pausedNow: false,
    // aimSceneMeters: the Jets' meter (a replay's own, or the page's), and which of the scene's meters look at this frame
    jets: null, trackJets: false, watchJoin: false, tcDye: null,
    // sampleFlow: a quality switch in this frame, the scene's picture (null: none to read), and one that nothing moves
    hadQualityTransition: false, sceneTex: null, steady: false,
    // noteDrawn: which panes drew
    drewNonFluid2ThisFrame: false, drewSurface3ThisFrame: false,
  });

  let lastActiveDragMoveAt = -1e9;
  /** The pattern's streak of moving frames goes on with a drawn one, and ends a little after the last; a hand that has just moved and still holds the picture keeps it. */
  function noteStreak(f) {
    const { ctx, t, activeDraw, disc, fstate } = f;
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
    f.holdingNow = holdingNow;
  }

  /** What draws the pattern and where, whether its generators slide; the line of the generators over it, and a turn that a hand let go. */
  function readPicture(f) {
    const { t, m, print, disc, fluid, playCtrl, fstate, glide, fidSnap, activeDraw, shown2Now } = f;
    const isFluidNow = !!(fluidy() && fluid.hasDomain() && fluid.isActive() && shown2Now);
    // The generator overlay sits above the fluid readback and can switch
    // painter after the camera stops, even with the simulation paused.
    if (activeDraw || !shown2Now) fidelity.observeGeneratorLine(t,
      shown2Now ? fstate.generatorLine : null, fstate.generatorDraw, m, print?.kind, activeChart());
    const box = (isFluidNow || activeDraw) ? disc.rect() : null;
    const slidingNow = !!(fstate.hadSlide || fstate.hadPhase || fidSnap.slideDelta > 0 || performance.now() < page.hand.slideUntil || getSlideSettleFrames() > 0);
    if (skipLog && !skipLog.isPaused() && shown2Now && activeDraw && fstate.didMove &&
        !fstate.zoomChanged && !slidingNow && !glide && !playCtrl.getPlay()) {
      releaseTurn.frame(t, disc.panPhase?.(), m, disc, activeChart(), box, fidSnap);
    } else {
      releaseTurn.idle(t);
    }
    f.isFluidNow = isFluidNow; f.box = box; f.slidingNow = slidingNow;
  }

  let fidelityLastZoom = 1;
  /** How far the picture went since the last frame that was measured. A jump of the labels on the way is the page's fault, and told. */
  function measureCamera(f) {
    const { ctx, t, m, disc, box, fidSnap, patZoom, activeDraw, isFluidNow, shown2Now, slidingNow } = f;
    if (!isFluidNow && !activeDraw) return;
    const cameraStep = {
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
    };
    const camMotion = computeCameraFidelityMotion(cameraStep);
    const jump = disc.takeLabelJump?.(camMotion.speedPx);
    if (jump && shown2Now && activeDraw && !slidingNow) fidelity.noteLabelJump({ ...jump, t });
    f.cameraStep = cameraStep; f.camMotion = camMotion; f.stepPx = Math.max(camMotion.flowPx, camMotion.zoomPx);
  }

  /** The chart the picture is in, and the disc it ends at: the camera's own, or a resting picture's worked out here. */
  function readChart(f) {
    const { m, disc, box, camMotion, shown2Now } = f;
    const chartNow = activeChart();
    const isHyperbolicDisc = Boolean(m?.kind === 'H' && chartNow === 'disc');
    const isUhPlane = Boolean(m?.kind === 'H' && chartNow === 'uhp');
    const isRound = Boolean(m && ((m.kind === 'H' && (chartNow === 'disc' || chartNow === 'klein' || isRadialChart(chartNow)))
      || (m.kind === 'S' && isSphereDiscChart(chartNow)) || (m.kind === 'E' && (chartNow === 'riemann' || chartNow === 'proj'))));
    let discMask = camMotion ? camMotion.discMask : null;
    if (!discMask && shown2Now) {
      const probeBox = box || disc.rect(), effRpx = disc.Rpx?.() || 0;
      // (a deep view of the hyperbolic plane has no rim)
      discMask = (!(m?.kind === 'H' && disc.deep?.()) && isRound && effRpx > 0)
        ? discMaskFor(effRpx, probeBox?.width > 0 ? probeBox.width : 800, probeBox?.height > 0 ? probeBox.height : 600,
          (m.kind === 'S' || chartNow === 'riemann') ? 0.5 : 1.0, disc.fitW?.())
        : null;
    }
    f.chartNow = chartNow; f.isHyperbolicDisc = isHyperbolicDisc; f.isUhPlane = isUhPlane; f.isRound = isRound; f.discMask = discMask;
  }

  let lastFidZoomAt = -1e9, prevNonFluidZooming = false;
  /** What of the frame's motion was a zoom, and all of it as one step in px. */
  function measureTravel(f) {
    const { t, fstate, camMotion, stepPx, fidSnap, isFluidNow, shown2Now } = f;
    const zoomActiveGlobal = !!(fstate.zoomChanged || (camMotion && Math.abs((camMotion.zoomRatio || 1) - 1) > 1e-3));
    const nonFluidZoomSettled = !isFluidNow && prevNonFluidZooming && !zoomActiveGlobal;
    prevNonFluidZooming = !isFluidNow && zoomActiveGlobal;
    if (zoomActiveGlobal) lastFidZoomAt = t;
    const fidZoomingNow = !!(zoomActiveGlobal || (t - lastFidZoomAt) < 160);
    const turnPx = camMotion?.turnPx || 0;
    const stepPxCombined = Math.max(stepPx, Math.abs(turnPx));
    if (shown2Now && (fstate.didMove || fstate.zoomChanged)) {
      // Play can turn a rosette under a fixed Riemann sphere. The view's
      // rotation alone then has zero travel, but the Euclidean step turned.
      skipLog?.noteCameraFrame(stepPxCombined, fidSnap.E?.[1]);
    }
    f.zoomActiveGlobal = zoomActiveGlobal; f.nonFluidZoomSettled = nonFluidZoomSettled; f.fidZoomingNow = fidZoomingNow;
    f.turnPx = turnPx; f.stepPxCombined = stepPxCombined; f.wheelActiveNow = (t - page.hand.lastWheelAt) < 220;
  }

  /** The rhythm of a drag, a wheel or a coast: a frame whose step jerks or stalls between its neighbours. */
  function sampleDrag(f) {
    const { t, dtMs, disc, playCtrl, fstate, box, camMotion, activeDraw, shown2Now, holdingNow, slidingNow, zoomActiveGlobal, turnPx, stepPxCombined, wheelActiveNow } = f;
    const wheelKindNow = getDisc()?.wheelKind?.() || '';
    const popsBefore = fidelity.pops();
    const dragCadRes = fidelity.sampleDragCadence({
      drew: !!(activeDraw && shown2Now),
      holding: holdingNow, moving: !!(fstate.didMove || zoomActiveGlobal),
      wheeling: wheelActiveNow, wheelKind: wheelKindNow,
      playing: playCtrl.getPlay()?.kind === 'go', coasting: !!(disc.moving() && !holdingNow),
      sliding: slidingNow, zooming: zoomActiveGlobal,
      stepPx: stepPxCombined, turnPx,
      dxPx: (camMotion?.shiftUv?.[0] || 0) * (box?.width || 0),
      dyPx: (camMotion?.shiftUv?.[1] || 0) * (box?.height || 0),
      dtMs, t,
    });
    if (fidelity.pops() > popsBefore) tell.pop();
    noteDragCadenceFrame(t, {
      holding: holdingNow,
      moving: !!(fstate.didMove || zoomActiveGlobal),
      drew: !!activeDraw,
      stepPx: camMotion ? stepPxCombined : null,
      jerk: !!dragCadRes?.jerk,
      stall: dragCadRes?.stall,
    });
  }

  let prevCanvasDimsKey = '', lastResKey = '';
  /** The size of the canvases and of the renderer's own buffers: another one than the last frame's ends what is compared pixel by pixel. */
  function watchSize(f) {
    const { activeDraw } = f;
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
    f.gpuMFrame = gpuMFrame; f.dimensionsChanged = dimensionsChanged;
  }

  /** What flows in the picture, and whether it stands still for a pause. */
  function readScene(f) {
    const { fluid, playCtrl, isFluidNow } = f;
    // A running dye solver supplies the scene in both Jets and Fluid.
    // Waves shares the loop but has no advected dye.
    const isWavesNow = isFluidNow && !!fluid.isWaves?.(), dyeNow = isFluidNow && !isWavesNow;
    const fm = dyeNow ? fluid.getFidelityMetrics() : null;
    const stepClock = dyeNow ? fluid.getStepClock?.() : null;
    const printPaused = dyeNow && !!playCtrl.isPrintPaused?.(), pausedNow = printPaused && !paintMode();
    f.isWavesNow = isWavesNow; f.dyeNow = dyeNow; f.fm = fm; f.stepClock = stepClock; f.printPaused = printPaused; f.pausedNow = pausedNow;
  }

  /** The switches of quality that the flow made since the last frame, each told to the tracker and to the episode. */
  function noteFlowSwitches(f) {
    const { fluid, slidingNow } = f;
    let hadQualityTransition = false;
    for (const tr of fluid.consumeTransitions()) {
      if (!slidingNow || tr.abrupt || tr.kind !== 'init') fidelity.noteTransition(tr.kind, tr);
      if (QUALITY_TRANSITION_KINDS.has(tr.kind) && !(tr.kind === 'child-init' && tr.initial)) {
        hadQualityTransition = true;
        if (tr.fromPx && tr.toPx && tr.fromPx !== tr.toPx) noteResChanged();
        skipLog?.recordTierChange(tr);
      }
    }
    f.hadQualityTransition = hadQualityTransition;
  }

  /** The scene's own picture, for the meters that read it, and whether nothing but the flow moves it. */
  function findScene(f) {
    const { fluid, disc, fstate, glide, blurNow, camMotion, holdingNow, slidingNow, fidZoomingNow, stepPxCombined, wheelActiveNow, dimensionsChanged, isWavesNow, fm, trackJets, hadQualityTransition } = f;
    // A render without bloom can leave the previous scene texture
    // attached. Sampling that again would invent a frozen picture.
    const sceneTex = !isWavesNow && fm?.bloomLevels > 0 ? fluid.getSceneTex() : null;
    const steady = trackJets && sceneTex && fm?.wPx > 0 && fm?.hPx > 0 && camMotion &&
      !fstate.didMove && !fstate.hadPhase && !slidingNow && !fidZoomingNow && !fstate.restSnap &&
      // A scratch FBO can be allocated every few frames with identical scene dimensions.
      !fstate.fluidShutNow && !blurNow && !dimensionsChanged && !hadQualityTransition &&
      !holdingNow && !glide && !disc.moving() && !wheelActiveNow && stepPxCombined < 0.01;
    f.sceneTex = sceneTex; f.steady = steady;
  }

  /** Everything that is measured of a flow's picture in one frame. */
  function sampleFlow(f) {
    const { t, fluid, pendingSlide, exposurePx, slidingNow, gpuMFrame, isWavesNow, fm } = f;
    if (!isWavesNow) ensureFidelityGlAttached(fluid);
    if (gpuMFrame) noteGpuMetrics(gpuMFrame, t);
    if (fm) fidelity.sampleMetrics(fm, exposurePx);
    else if (isWavesNow) sampleWavesFidelity(exposurePx);
    else sampleNonFluidFidelity({ slidingNow, exposurePx, t });
    noteFlowSwitches(f);
    findScene(f);
    sampleJets(f);
    sampleJoin(f);
    pausedStars.frame(f);
    sampleCadence(f);
    sampleScene(f);
    probeWaves(f);
    if (getSlideSettleFrames() > 0 && !pendingSlide) decSlideSettleFrames();
  }

  /** What is measured of the picture, by what drew it: a flow, another painter of the pattern, or the Surface by itself. */
  function samplePicture(f) {
    const { t, m, print, stage, fluid, fstate, activeDraw, shown2Now, shown3Now, gpuMFrame } = f;
    if (f.isFluidNow) {
      sampleFlow(f);
    } else if (shown2Now && (activeDraw || fstate.drewNonFluid2)) {
      if (gpuMFrame) noteGpuMetrics(gpuMFrame, t);
      sampleNonFluidFidelity(f);
    } else if (shown3Now && !shown2Now && (activeDraw || fstate.drewSurface3 || fidelity.ppt() === null)) {
      if (gpuMFrame) noteGpuMetrics(gpuMFrame, t);
      sampleSurfaceFidelity(stage, m, print, fluid);
    } else return;
    schedulePaintLatency(false);
  }

  /** Which panes drew a picture, told to the episode with what the renderer counted; the loop's marks of it are taken down. */
  function noteDrawn(f) {
    const { fstate, gpuMFrame, isFluidNow, activeDraw, shown2Now, shown3Now } = f;
    const drewNonFluid2ThisFrame = !!fstate.drewNonFluid2; fstate.drewNonFluid2 = false;
    // The offscreen flat tile is an input to a single visible Surface frame.
    const drewPattern2ThisFrame = shown2Now && !!(fstate.drewPattern2 || drewNonFluid2ThisFrame || isFluidNow || activeDraw); fstate.drewPattern2 = false;
    const drewSurface3ThisFrame = !!fstate.drewSurface3; fstate.drewSurface3 = false;
    const notifiedSurface3ThisFrame = !!fstate.notifiedSurface3; fstate.notifiedSurface3 = false;
    const seqMeta = fstate.hasConsumedInputSeq ? { consumedInputSeq: fstate.consumedInputSeq } : {};
    if (drewPattern2ThisFrame) {
      skipLog?.noteFrameRendered(gpuMFrame, { pane: 'pattern', ...seqMeta });
    }
    if (drewSurface3ThisFrame) {
      if (notifiedSurface3ThisFrame) {
        if (gpuMFrame && !drewPattern2ThisFrame) skipLog?.sampleGpuMetrics(gpuMFrame);
      } else {
        skipLog?.noteFrameRendered(!drewPattern2ThisFrame ? gpuMFrame : null, { pane: 'surface', ...seqMeta });
      }
    } else if (!drewPattern2ThisFrame && gpuMFrame && shown3Now && !shown2Now && activeDraw) {
      skipLog?.noteFrameRendered(gpuMFrame, { pane: 'surface', ...seqMeta });
    }
    f.drewNonFluid2ThisFrame = drewNonFluid2ThisFrame; f.drewSurface3ThisFrame = drewSurface3ThisFrame;
  }

  let prevFidGrade = 'sharp';
  /** The frame's books: the camera is measured from here on, and a grade that changed is told to the episode. */
  function closeFrame(f, camAcc, cameraSnap) {
    const { patZoom, isFluidNow, activeDraw } = f;
    if (isFluidNow || activeDraw) {
      camAcc.resetFidelity(cameraSnap);
      fidelityLastZoom = patZoom || 1;
      scheduleGlErrorCheck(performance.now());
    }
    const fidGradeNow = fidelity.grade();
    if (fidGradeNow !== prevFidGrade) {
      prevFidGrade = fidGradeNow;
      skipLog?.noteGrade(fidGradeNow, fidelity.ppt());
    }
  }

  /** After each frame of the loop: what was drawn is measured, one step after another. */
  function afterFrameFidelity(ctx, { blurNow, activeDraw, camAcc, cameraSnap }) {
    if (idleSleepCtrl?.isSleeping()) return { isFluidNow: false, lastActiveAt, idleTicks };
    const f = frameOf(ctx, blurNow, activeDraw, camAcc.fid);
    noteStreak(f);
    governor.sample(f.t, skipRuns, { isFluid: fluidy() });
    readPicture(f);
    measureCamera(f);
    sampleGhost(f);
    checkViewSwitch();
    readChart(f);
    measureTravel(f);
    sampleDrag(f);
    watchSize(f);
    readScene(f);
    restScene(f);
    if (!f.pausedNow) pausedStars.reset();
    aimSceneMeters(f);
    samplePicture(f);
    f.lodGov.justRestored = false;
    noteDrawn(f);
    probeSurface(f);
    probePattern(f);
    closeFrame(f, camAcc, cameraSnap);
    return { isFluidNow: f.isFluidNow, lastActiveAt, idleTicks };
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
        if (!isReplaying()) return latencyMeter.episodeStats(opts);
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
      getSurfaceStats,
      onTabReturn: (info) => {
        if (!info) return;
        const print = page.print;
        fidelity.suppress(450);
        fidelity.recordAnomaly(info.kind || (info.reload ? 'tab-return-reload' : 'tab-return'), {
          tabReturnMs: Number.isFinite(info.hiddenMs) ? Math.round(info.hiddenMs) : 0,
          severity: info.reload ? 'high' : 'low', source: print ? print.kind : '',
        });
        if (isShown3() && !guests.active()) { deps.markDirty3?.(); getStage()?.request?.(); request('tab-return'); }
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
        restHandles();
        clearFidelityReadbackTimer();
        clearSurfaceProbe();
        jetMotion.interrupt();
        jetMotion.tc.interrupt();
        ringWrap.frame(null);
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
        jetMotion.interrupt();
        jetMotion.tc.interrupt();
        ringWrap.frame(null);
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
      return guests.active() ? now - meter.lastFrameAt('surface') > STILL_MS : !(isShown3() && getStage().loopState(now).animating);
    };
    buildWatch = mountBuildWatch({ btn: newBuildBtn, isLocal: isLocalDevHost, beforeLeave, still, asleep: () => idleSleepCtrl.isSleeping() });
    return { skipLog, idleSleepCtrl };
  }

  return {
    meter, governor, holdTier, syncLateGlDevice, activeGpuMetrics, sampleNonFluidFidelity, afterFrameFidelity, initTelemetry,
    getSkipLog, getIdleSleepCtrl: () => idleSleepCtrl, beginMotionReplay,
    getPanDrift,
    getLastActiveAt: () => lastActiveAt, getIdleTicks: () => idleTicks,
    clearPatternStreak: () => { lastActiveAt = 0; idleTicks = 0; },
    notePatternIdleTick: (t) => { idleTicks++; syncMon.idle(t); },
    resetFidelityZoom: (z = 1) => { fidelityLastZoom = z; },
    getFrameResChanged: () => frameResChanged, getLastGlRendererSeen: () => lastGlRendererSeen, isMobileFidelityDevice,
    latencyMeter, syncMon, fidelity, screenLink, markViewSwitch, sizeLatencyCanvas, meterFace, paintLatency,
    recordFrame, inspectUnfoldSeams, endStreak, setTopline, syncStats, setScreenWatch, initScreenWatch, paintAfterProbe,
  };
}
