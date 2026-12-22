// page-loop.js — Coordinated frame loop stages, camera accumulators, LOD/DRS governor, and 2D/3D draw orchestration.

import { loop, request } from './loop.js';
import { perf } from './perf.js';
import { sigText } from './model.js';
import { retarget, mix } from './figure.js';
import { euclidSubtype } from './euclid-chart.js';
import { straightRim } from './chart.js';
import { genLog } from './vendor/motion/motion-60hz.js';
import { rampedMotion } from './chain-gl-geom.js';
import { createTorusPrint } from './torus-print.js';
import { isMotif, usesScrollLayout } from './motifs.js';
import { createEdgeBandProbe, leadingEdgeOfMotion } from './edge-color-band.js';
import { createFrameState, gate as frameGate, afterStep as frameAfterStep, drawn as frameDrawn, keep as frameKeep } from './frame-state.js';
import { ask, planFluidSkip } from './plan-pattern.js';
import { createCameraAccumulator } from './camera-accumulator.js';
import { createPageMotion } from './page-motion.js';
import { createPageLod, limitBusyMotion, NAME_REST, DRS_REST_MS } from './page-lod.js';
import { createPageTiler } from './page-tiler.js';
import { createPageDraw3 } from './page-draw3.js';
import { createPageBareFluid } from './page-bare-fluid.js';
import { createPageAnswers } from './page-answers.js';
import { createPageDraw2 } from './page-draw2.js';

const NOOP_GPU = () => {};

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
    getSphereChart,
    getPatZoom,
    getDrawing,
    getActiveTouchPtrs,
    ensureGeoFresh,
    ensureLayoutFresh,
    viewOf,
    activeChart,
    activeEuclidChart,
    isDark,
    shown2,
    shown3,
    fluidy,
    marksOn,
    cutNo,
    flushSlide,
    stepGlide,
    stepPlay,
    paneBuild,
    panePush,
    touch,
    getTimes,
    page,
  } = deps;

  // (the frame's state: one record for the loop's life, its fields and where each came from in src/frame-state.js)
  const fstate = createFrameState();
  const { setDraw3First, renderSurface } = createPageDraw3({
    page, stage, still, RGB, spans, ensureLayoutFresh, viewOf, cutNo, getDrawing, shown3, pageFidelity, fstate,
  });
  const spanWavesRender = perf.registerStage('waves.render');
  const { meter, governor, afterFrameFidelity } = pageFidelity;
  const { wv } = sceneCtrl;

  const camAcc = createCameraAccumulator();
  const { lodGov, scheduleRestRedraw, finishRestTimer, scheduleGovRest, resetLodGov, stepLodDrsTier, scheduleDrsSnap } = createPageLod({
    page, fluid, disc, playCtrl, governor,
  });
  const { noteTilerSceneBuilt, scheduleTilerEpochSyncIfNeeded } = createPageTiler({ page, activeChart, sceneCtrl });
  const { snapshotCamera, buildFrameMotion } = createPageMotion({
    page, activeEuclidChart, getSphereChart, motionPacer, disc, camAcc,
  });
  const edgeBandProbe = createEdgeBandProbe();
  let movesAtFrameEnd = -1;

  // What the last picture was: exposed to its motion, the sharp one moved (planReproject), and in which theme.
  const last = { blurred: false, reproj: false, dark: isDark() };
  let animatedScrollFallback = false;
  // A paused view stays fixed. For Voronoi, shorten the last actual
  // exposure over a few draws instead of sharpening every line at once.
  let playExposure = null;
  let frameDrawCount = 0;
  let blurredDrawCount = 0;
  let slideSettleFrames = 0;

  // (the donut, painted: its print has a chart of its own)
  const torusPrint = createTorusPrint({ stage, stage2, disc, page, isDark, onCellChange: () => { page.pane.dirty2 = true; request(); } });
  const chartOnDisc = () => torusPrint.chart() || activeChart();
  const turnOnDisc = (uhpAngle) => (torusPrint.chart() ? 0 : uhpAngle);
  /** The pane is told what it is about to draw: the surface's kind, the chart and its turn, and what the view is by. */
  function tellDisc(m, uhpAngle, riemannView) {
    disc.kind = m.kind;
    const subE = m.kind === 'E' ? (euclidSubtype(m) || 'wallpaper') : null;
    if (subE && disc.setEuclidSubtype) disc.setEuclidSubtype(subE);
    disc.setChart(chartOnDisc(), turnOnDisc(uhpAngle));
    last.dark = isDark();
    if (m.kind === 'E') {
      if (disc.setRiemannView) disc.setRiemannView(riemannView);
    }
    if (m.kind === 'S') disc.setPeircePan(m.st.peircePan);
    return subE;
  }
  const { fluidHasStructuralOverlay, isFluidBare, isBareFluidRimCurrent, invalidateBareFluidRimKey, draw2BareFluid } = createPageBareFluid({
    page, marksOn, fluidy, fluid, disc, getPatZoom, isDark, ensureGeoFresh, getTimes, getSphereChart, finishChainGl, spanDiscDraw: spans.spanDiscDraw,
    chartOnDisc, turnOnDisc, tellDisc,
  });
  const answers = createPageAnswers({ page, disc, fluid, playCtrl, pageFidelity, marksOn, fluidHasStructuralOverlay });
  const { protoStats, invalidateMarkUnits, invalidateSphereCaches, isInLodStill, setInLodStill, draw2 } = createPageDraw2(deps, {
    fstate, lodGov, last, wv, answers, finishRestTimer, scheduleRestRedraw, scheduleTilerEpochSyncIfNeeded, noteTilerSceneBuilt,
    chartOnDisc, turnOnDisc, tellDisc, invalidateBareFluidRimKey,
  });

  // (what each of its stages reads and asks, made once with the loop: a frame fills the values and allocates nothing)
  const getPhases = () => page.figure.phases, getMovedAt = () => page.view.movedAt;
  const getGlide = () => page.hand.glide, getPendingSlide = () => page.hand.pendingSlide;
  const getDirty2 = () => page.pane.dirty2, getDirty3 = () => page.pane.dirty3;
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
    if (page.pane.dirty2 || preScene || last.blurred || last.reproj || last.dark !== isDark() || (fluidy() && fluid.getOverlayDirty())) {
      page.pane.dirty2 = false; fluid.setOverlayDirty(false);
      if (isFluidBare()) draw2BareFluid(); else draw2(preScene, null);
      if (!isFluidBare() && !fluidy()) pageFidelity.sampleNonFluidFidelity();
      last.blurred = false;
      last.reproj = false;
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

  loop.configure({
    beforeFrame(t) {
      fstate.drewSurface3 = false;
      fstate.notifiedSurface3 = false;
      fstate.hasConsumedInputSeq = false;
      meter.noteFrameLag(performance.now() - t, t);
      // (is there work for this frame, and of what kind: src/frame-state.js, gate)
      gateIn.t = t; gateIn.lastFrameBlurred = last.blurred; gateIn.lastFrameReproj = last.reproj;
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
      last.blurred = blurNow || fstate.fluidShutNow;
      if (!blurNow) playExposure = null;
      else if (!still && shown2() && playCtrl.getPlay()?.kind === 'go' && page.print.kind === 'chain' && fstate.motion) {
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
            const mSnap = page.view.m, printKindSnap = page.print.kind || '';
            const edge = leadingEdgeOfMotion(vxCss, vyCss);
            const bandCssPx = Math.max(4, Math.min(10, Math.round(travelCssPx)));
            edgeBandProbe.sample(t, glCanvas, {
              edge,
              dpr: dprNow,
              bandCssPx,
              valid: () => shown2() && page.view.m === mSnap && (page.print.kind || '') === printKindSnap,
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
      keepIn.t = t; keepIn.blurNow = blurNow; keepIn.lastFrameReproj = last.reproj; keepIn.fluidActiveNow = fluidActiveNow; keepIn.fidRes = fidRes;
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
        limitBusyMotion(motion, page.print.kind);
      }
      const chartKind = page.view.chartKind;
      const workloadKey = `${sigText(m)}|${activeChart()}|${page.print.kind}`;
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
    stepIn.didMove = didMove; stepIn.lastFrameBlurred = last.blurred; stepIn.lastFrameReproj = last.reproj;
    frameAfterStep(stepIn, stepAsk, fstate.step);
    if (fstate.restSnap) resetLodGov();
    if (playExposure && !playing) {
      const age = (t - playExposure.t) / 100;
      if (age > 0 && age < 1 && fstate.restSnap && last.blurred && !swiping && !gliding &&
          !disc.hasHand() && !fstate.hadSlide && !fstate.hadPhase && shown2() && page.print.kind === 'chain' &&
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

  const paintingTorus = () => page.print.torusMode === 'paint';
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
          if (!isBareFluidRimCurrent()) { draw2BareFluid(); fstate.drewPattern2 = true; }
          else getTimes().paint = 0;
        } else if (fstate.didMove || fstate.hadSlide) {
          page.pane.scStale = true;
        }
      } else if (shown2() && (fluid.getOverlayDirty() || fstate.didMove || fstate.zoomChanged ||
          (fstate.restSnap && marksOn()) || fstate.hadSlide || disc.fading() || !fluid.hasDomain())) {
        const nowT = performance.now();
        // (may draw2 be left out of this frame: plan-pattern.js, planFluidSkip, which asks each of these when it comes to it)
        const { canSkipFluidDraw2 } = ask(planFluidSkip({ inLodStill: isInLodStill(), now: nowT, restAfter: NAME_REST, hadSlide: fstate.hadSlide, didMove: fstate.didMove, zoomChanged: fstate.zoomChanged }), answers);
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
    } else if (fstate.animating && shown2() && page.view.m?.kind !== 'B' && usesScrollLayout(page.print.kind) && !isMotif(page.print.kind)) {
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
    isBareFluidRimCurrent,
    fluidHasStructuralOverlay,
    draw2,
    shot,
    invalidateBareFluidRimKey,
    invalidateMarkUnits,
    invalidateSphereCaches,
    setDraw3First,
    getSlideSettleFrames: () => slideSettleFrames,
    setSlideSettleFrames: (n) => { slideSettleFrames = n; },
    decSlideSettleFrames: () => { if (slideSettleFrames > 0) slideSettleFrames -= 1; },
    getFrameDrawCount: () => frameDrawCount,
    getBlurredDrawCount: () => blurredDrawCount,
    getLastFrameBlurred: () => last.blurred,
    isInLodStill,
    setInLodStill,
    resetRestOnCentre: () => { camAcc.resetAll(); slideSettleFrames = 0; },
  };
}
