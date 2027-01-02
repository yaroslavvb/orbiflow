// page-loop.js — the page's loop: is there work for this frame, its stages in their order, and what is told after it.
// The parts are made here, each handed what it reads; what a frame leaves to the next is in `last` and in fstate.
//
//   input.step      10   the hand, a slide, Play and the figure's phase take their step; how the camera went in it, and
//                        how fast (camera-accumulator.js, page-motion.js, page-lod.js)
//   pane.sync       20   the companion pane is told of a move (page-pane.js)
//   surface.render  30   the Surface (page-draw3.js)
//   fluid.step      40   the painted fluid (page-fluid-step.js)
//   pattern.render  50   the Pattern (page-draw2.js), or what stands over the fluid (page-bare-fluid.js, or draw2 again); under the scissors first the picture that the shape has for itself (torus-print.js, paintsApart)
//   pattern.lit     52   the generator that is lit, over the Pattern just drawn (tc-over.js), or what stands upright under a hand that turns it (turn-sign.js)
//   surface.torus   55   the donut, painted with the Pattern just drawn (torus-print.js)

import { loop, request } from './loop.js';
import { begunWith } from './ahead.js';
import { euclidSubtype } from './euclid-chart.js';
import { createTorusPrint } from './torus-print.js';
import { lastExposed } from './pane-report.js';
import { isMotif } from './motifs.js';
import { usesScrollLayout } from './print-kinds.js';
import { jetStyleToken } from './jet-style.js';
import { tcUid } from './tc-store.js';
import { createFrameState, gate as frameGate, afterStep as frameAfterStep, drawn as frameDrawn, keep as frameKeep } from './frame-state.js';
import { ask, planFluidSkip } from './plan-pattern.js';
import { createCameraAccumulator } from './camera-accumulator.js';
import { createPageMotion } from './page-motion.js';
import { createPageLod, untilRest, NAME_REST } from './page-lod.js';
import { createPagePlayExposure } from './page-play-exposure.js';
import { createPageTiler } from './page-tiler.js';
import { createPageDraw3 } from './page-draw3.js';
import { createPageFluidStep } from './page-fluid-step.js';
import { createPageBareFluid } from './page-bare-fluid.js';
import { createPageAnswers } from './page-answers.js';
import { createPageDraw2 } from './page-draw2.js';
import { createPageShot } from './page-shot.js';
import { createPageEdgeBand } from './page-edge-band.js';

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
    isDrawingComing,
    isModel,
    getActiveTouchPtrs,
    ensureGeoFresh,
    ensureLayoutFresh,
    viewOf,
    activeChart,
    activeEuclidChart,
    isDark,
    shown2,
    isPaneSeen,
    shown3,
    fluidy,
    marksOn,
    cutNo,
    flushSlide,
    standInPane,
    stepHand,
    stepGlide,
    stepPlay,
    panePush,
    touch,
    landed,
    drawLit,
    getTimes,
    onPaint,
    scrollReach,
    scrollsWorn,
    inkPlaces,
    unfolds,
    busy,
    page,
  } = deps;

  // (the frame's state: one record for the loop's life, its fields and where each came from in src/frame-state.js)
  const fstate = createFrameState();
  const { setDraw3First, stepPhase, renderSurface } = createPageDraw3({
    page, stage, still, RGB, spans, ensureLayoutFresh, viewOf, cutNo, getDrawing, isDrawingComing, isModel, shown3, touch, landed, pageFidelity, inkPlaces, closedShape: () => torusPrint.closed(),
  });
  const camAcc = createCameraAccumulator();
  const { stepFluid } = createPageFluidStep({
    page, disc, fluid, playCtrl, camAcc, fstate, fluidy, shown2, getActiveTouchPtrs, pageFidelity,
  });
  const { meter, governor, afterFrameFidelity } = pageFidelity;
  const { wv } = sceneCtrl;

  const { lodGov, scheduleRestRedraw, finishRestTimer, resetLodGov, noteMotion, noteOwnFrame, noteStill } = createPageLod({
    page, fluid, disc, playCtrl, governor, fluidy, activeChart, camAcc,
  });
  // (was the picture exposed that lies under the pane on a canvas of its own: the Commas' pane's, or a fluid's. What the pane lays over it goes by that: pane-shutter.js)
  disc.underShut = () => (paneBridge.on ? !!pane?.state().glInfo?.blurActive : fstate.fluidShutNow);
  const { tendTiler } = createPageTiler({ page, activeChart, sceneCtrl });
  const { snapshotCamera, sphereMoved, buildFrameMotion, zoomFrameMotion, planeMotion } = createPageMotion({
    page, activeEuclidChart, getSphereChart, motionPacer, disc, camAcc,
  });
  const { probeEdgeBand } = createPageEdgeBand({ page, stage2, disc, shown2, pageFidelity, fstate });
  let movesAtFrameEnd = -1;

  // What the last picture was: exposed to its motion, the sharp one moved (planReproject), and in which theme.
  const last = { blurred: false, reproj: false, dark: isDark() };
  // What the Pattern is drawn for, where the Surface wears it. apart: outside of a frame, for a picture that the Surface alone has (drawApart, below;
  // 'plain': with no names). alone: and that picture is all that is drawn in this frame. px: how wide its painters' px is there (torus-print.js, penOf). inStrands: a weave has one colour to a strand there (weave-strands.js);  inBoth: and is
  // wanted in the Pattern's as well, for Unfold is open and goes over from the one to the other.
  // names: and what of the names of the ends, where it reads the very canvas that these stand on (torus-print.js, names): 'last', they are laid when it has had all else that is there (beforeNames), or 'none'; '': as ever.
  const coat = { apart: '', alone: false, px: null, inStrands: false, inBoth: false, names: '', beforeNames: (canvas) => torusPrint.beforeNames(canvas) };
  // What the Jets and the Fluid show, in a word: their settings, how often their ink was begun anew, and in how many frames they have run. With the same word it is the same picture, however often the page draws it (torus-print.js, another).
  // The Waves' word is their equation with its two numbers, how many steps its field has taken, and the frames that they ran in. They have it once that field stands: as it forms every picture is another one.
  // None where the figure is not to be read off pictures from nearer by (subject). The Ripples' rings are so many px wide in every picture, whatever that shows, and would all be half as wide at a stroke. And a finer window of the ink
  // lies over one copy of the pattern alone, with streams of a shape of its own: read off other copies as well the print of o∞, stopped after eight seconds, had saw-toothed tears across it, and a tenth of it another color.
  let ran = 0;
  const flowWord = () => (fluid.isWaves?.() ? '' : fluid.isFields?.() ? fieldWord() : fluid.getFidelityMetrics?.()?.childActive ? '' : [fluid.getJetsLook?.(), jetStyleToken(fluid.getJetStyle?.()), tcUid(), fluid.gl?.getInkEpoch?.(), ran].join('|'));
  function fieldWord() {
    const { equation, size, shape } = fluid.getFieldLook(), gl = fluid.getOwnGL();
    return !gl || gl.isForming() ? '' : ['fields', equation, size, shape, tcUid(), gl.stats().steps, ran].join('|');
  }
  const { keepPlayExposure, easePlayExposure } = createPagePlayExposure({ page, still, shown2, disc, playCtrl, activeChart, fstate, last });
  let animatedScrollFallback = false;
  // (the generator that is lit over the pattern: the motion its shutter goes by, and whether it stands exposed in the last picture)
  let litMotion = null, litNow = false;
  let frameDrawCount = 0;
  let blurredDrawCount = 0;
  let slideSettleFrames = 0;

  // (the donut, painted: its print has a chart of its own)
  const torusPrint = createTorusPrint({ stage, stage2, disc, page, isDark, paneDraws: () => paneBridge.on, fluidAlone: () => isFluidBare(), isAwaited: () => !!fluid.isAwaited?.(), onCellChange: () => { fluid.invalidateSize(); fluid.markDirty(); page.pane.dirty2 = true; request(); }, onPaint, onLines: () => { page.pane.dirty2 = true; request(); }, busy, drawApart: (plain) => drawApart(plain), ownChart: activeChart, marked: marksOn, flows: () => fluidy() && fstate.fluidRunning, inks: () => (fluidy() ? flowWord() : ''), scrollReach, scrollsWorn, layPattern: (g, box, k) => lay(g, box, k), layOver: (g, box, k) => layOver(g, box, k), flowPiece: () => fluid.getDomain?.() ?? null, level: () => governor.tier, isPaneSeen, strands: sceneCtrl.strandsWorn, unfolds });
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
    fstate, lodGov, last, coat, wv, answers, finishRestTimer, scheduleRestRedraw, tendTiler, chartOnDisc, turnOnDisc, tellDisc, invalidateBareFluidRimKey,
  });
  const { shot, lay, layOver } = createPageShot(deps, { fstate, last, lodGov, resetLodGov, isFluidBare, draw2, draw2BareFluid });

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

  loop.configure({
    beforeFrame(t) {
      fstate.drewSurface3 = false;
      fstate.notifiedSurface3 = false;
      fstate.hasConsumedInputSeq = false;
      meter.noteFrameLag(begunWith(t) - t, t);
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
      const blurNow = !isPrintRuled() && lastExposed(paneBridge.on, pane, disc);
      frameDrawCount++;
      if (blurNow) blurredDrawCount++;
      const edgesNow = areEdgesShut();
      last.blurred = blurNow || fstate.fluidShutNow || litNow || edgesNow;
      keepPlayExposure(t, blurNow);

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
      probeEdgeBand(t, activeDraw, blurNow);
      // (does the loop ask for another frame: src/frame-state.js, keep; the frame's end info copies the answer)
      keepIn.t = t; keepIn.blurNow = blurNow || litNow || edgesNow; keepIn.lastFrameReproj = last.reproj; keepIn.fluidActiveNow = fluidActiveNow; keepIn.fidRes = fidRes;
      frameKeep(keepIn, keepAsk, fstate.end);
      _endInfo.keepGoing = fstate.end.keepGoing;
      _endInfo.flags = page.pane.flagsSnap;
      _endInfo.knobs = page.pane.knobsSnap;
      meter.fillEndSkipInfo(_endInfo);
      return _endInfo;
    },
  });

  // Stage 'input.step': the hand, a slide and Play take their step, the camera with them, and the frame's motion is known.
  function stepInput(ctx) {
    if (!page.view.m) return;
    const t = ctx.t, p = ctx.pace, dtMs = ctx.dtMs;
    const slInput = pageFidelity.getSkipLog?.();
    fstate.consumedInputSeq = slInput && typeof slInput.getInputSeq === 'function' ? slInput.getInputSeq() : 0;
    fstate.hasConsumedInputSeq = true;
    standInPane();                                      // (before anything of this picture is told by where its camera stands)
    const phases = page.figure.phases;
    fstate.hadSlide = !!page.hand.pendingSlide;
    fstate.hadPhase = phases.length > 0;
    fstate.preScene = flushSlide(true);
    if (phases.length) stepPhase(t, phases);
    const cam0 = snapshotCamera();
    // (no hand and no Play has moved the picture since the last frame: where the view stands now is where it rests)
    if (page.view.moves === movesAtFrameEnd) camAcc.atRest(cam0);
    const hadPan = camAcc.beginFrame(cam0);
    fstate.moved0 = page.view.moves;
    page.hand.inTick = true;
    const swiping = stepHand(t, dtMs), gliding = stepGlide(t, dtMs), playing = stepPlay(t, dtMs);
    page.hand.inTick = false;

    const m = page.view.m;
    const fr = camAcc.frame;
    fstate.zoomLogDelta = fr.zoomLogDelta;
    // (or a hand took the whole picture along, place-hand.js: a zoom that made nothing larger, and moved the chart's middle)
    fstate.zoomChanged = fr.zoomLogDelta !== 0 || fr.zoomDx !== 0 || fr.zoomDy !== 0;
    if (fstate.zoomChanged) disc.shutter = motionPacer.getConfig().shutter;
    const didMove = hadPan || page.view.moves !== fstate.moved0 || Math.hypot(fr.E[2], fr.E[3]) > 1e-9 || sphereMoved(m);
    // (beside a zoom that has no exposure a slide has one only while the zoom is slow: the two are one motion, and half of it is a smear in
    // the wrong place. Until Thu 24 Dec 2026 that held for every chart, and a quick pinch aside of the middle smeared what the fingers held)
    const motion = didMove && (!fstate.zoomChanged || Math.abs(fstate.zoomLogDelta) < 0.05 || disc.exposesZoom()) ? buildFrameMotion(p) : null;
    // (what the open tile of Unfold wears stands while a hand slides it: there is nothing to draw coarser)
    if (didMove && p.stepSec > 1e-6 && !torusPrint.steady) noteMotion(t, p, m, motion);
    else if (!fstate.animating) noteStill(t);

    fstate.didMove = didMove;
    fstate.motion = motion;
    // (the pattern's painters hear of a zoom from the pane, disc.js; what lies over them hears of it here)
    litMotion = motion || (fstate.zoomChanged ? zoomFrameMotion(p) : null);
    // (does the picture keep moving, and is this frame the rest that sharpens it: src/frame-state.js, afterStep)
    stepIn.phases = phases; stepIn.gliding = gliding; stepIn.swiping = swiping; stepIn.playing = playing;
    stepIn.didMove = didMove; stepIn.lastFrameBlurred = last.blurred; stepIn.lastFrameReproj = last.reproj;
    frameAfterStep(stepIn, stepAsk, fstate.step);
    if (fstate.restSnap) resetLodGov();
    easePlayExposure(t, m, stepIn);
  }

  let paneDrawn = false;                                 // (the Commas' pane, in this frame)
  function syncPane(ctx) {
    paneDrawn = false;
    if (!page.view.m || fluid.isAwaited?.()) return;
    if (paneBridge.on && shown2() && (fstate.didMove || fstate.zoomChanged || fstate.restSnap)) {
      const motion = fstate.zoomChanged ? disc.zoomStep(fstate.motion) : fstate.motion;
      paneDrawn = panePush(fstate.didMove || !!motion, motion, ctx.t);
      fstate.drewPattern2 = true;
    } else if (paneBridge.on && shown2() && paneBridge.isAside()) {
      paneBridge.pane.draw();
      paneDrawn = fstate.drewPattern2 = true;
    }
  }

  // What stands over the fluid: its rim alone where nothing is laid over it, else the marks, drawn when they are due: once more as the picture comes to rest, for
  // all of it went through the shutter while that moved (pane-shutter.js; until Sat 26 Dec 2026 the marks alone did, and with the marks off the last picture stood).
  function renderOverFluid() {
    if (isFluidBare()) {
      page.pane.dirty2 = false;
      if (shown2() && (fluid.getOverlayDirty() || fstate.zoomChanged || fstate.restSnap)) {
        fluid.setOverlayDirty(false);
        if (!isBareFluidRimCurrent()) { draw2BareFluid(); fstate.drewPattern2 = true; }
        else getTimes().paint = 0;
      } else if (fstate.didMove || fstate.hadSlide) {
        page.pane.scStale = true;
      }
    } else if (shown2() && (fluid.getOverlayDirty() || fstate.didMove || fstate.zoomChanged ||
        fstate.restSnap || fstate.hadSlide || disc.fading() || !fluid.hasDomain())) {
      drawOverFluid();
    } else {
      page.pane.dirty2 = false;
    }
  }

  function drawOverFluid() {
    const nowT = performance.now();
    // (may draw2 be left out of this frame: plan-pattern.js, planFluidSkip, which asks each of these when it comes to it)
    const { canSkipFluidDraw2 } = ask(planFluidSkip({ inLodStill: isInLodStill(), now: nowT, restAfter: NAME_REST, hadSlide: fstate.hadSlide, didMove: fstate.didMove, zoomChanged: fstate.zoomChanged }), answers);
    page.pane.dirty2 = false;
    fluid.setOverlayDirty(false);
    if (canSkipFluidDraw2) {
      page.pane.scStale = true;
      scheduleRestRedraw(untilRest(performance.now(), page.view.movedAt), true);
    } else {
      draw2(page.view.moves === fstate.moved0 ? fstate.preScene : null, fstate.motion, true);
      fstate.drewPattern2 = true;
    }
  }

  /**
   * The Surface wears the print as a rule, and no small pane has the pattern in sight beside it (torus-print.js): the pattern is not drawn. Its
   * last picture stays as it is, a blurred one where the Surface came up over a flick, and waits for no rest: until Thu 24 Dec 2026 the page
   * asked for one with every frame, for as long as the Surface was up. (Until Wed 30 Dec 2026 it was drawn all the same where the scissors were on
   * and there was no room for their pane: at a phone's size nearly half of the script of a picture under a slider in the Quotient. But once in a pull
   * it is drawn: that picture says whether the slider moved anything that was in sight, page-cuts.js, hint)
   */
  const isPrintRuled = () => torusPrint.ruled && !isPaneSeen() && !page.hand.probe;
  const isDue = () => (page.pane.dirty2 || fstate.restSnap) && shown2();
  /** The names are to be put up afresh, at once, as on a page that opens. */
  function withoutNames() { page.pane.tagsSeeded = false; disc.resetNames(); }
  /**
   * The Pattern comes in sight again, by its tab or in a window that has grown: its names stand in the first picture of it, each where it belongs. (Until Wed 30 Dec 2026 those that a slider had carried far off meanwhile were missing until the
   * page had come to rest: all four of 2222 and of 5555 after a long pull)
   */
  let wasSeen = true;
  function nameWhatComes() {
    const isSeen = isPaneSeen();
    if (isSeen && !wasSeen && page.layout.decomposing) withoutNames();
    wasSeen = isSeen;
  }
  /** As the view goes in this frame. */
  function drawPattern() {
    draw2(page.view.moves === fstate.moved0 ? fstate.preScene : null, fstate.motion);
    fstate.drewPattern2 = true;
  }
  function renderPattern() {
    if (!page.view.m) return;
    if (isPrintRuled()) { page.pane.dirty2 = last.reproj = false; page.pane.scStale = true; return; }
    // (another print stands here until the fluid that was put on has a picture: fluid-loop.js, arrive)
    if (fluid.isAwaited?.()) { page.pane.scStale = true; return; }
    if (fluidy() && fluid.hasDomain() && fluid.isActive()) {
      renderOverFluid();
    } else if (isDue()) {
      page.pane.dirty2 = false;
      drawPattern();
    } else if (fstate.animating && shown2() && page.view.m?.kind !== 'B' && usesScrollLayout(page.print.kind) && !isMotif(page.print.kind)) {
      // Animated scroll-layout prints yield their own tick while paneAnimating() is true.
      // When a gesture hits a wall (zoom limit, cusp fence, frieze lockY) so dirty2 stays false,
      // sync them through draw2 on this frame so their animation never pauses (n-1212-195919).
      draw2(null, null);
      fstate.drewPattern2 = true;
      animatedScrollFallback = true;
    }
  }

  /** All that draws the Pattern draws it so: the picture that a painted figure wears is seen from a place of its own, and stands still there whatever the view does (torus-print.js, through). */
  const asSeen = (draw) => { coat.px = torusPrint.px(); coat.inStrands = torusPrint.inStrands(); coat.inBoth = torusPrint.inBoth(); coat.names = torusPrint.names(); return torusPrint.through(draw, standing); };
  function standing(draw) {
    const { motion, didMove, zoomChanged, preScene } = fstate;
    fstate.motion = fstate.preScene = null; fstate.didMove = fstate.zoomChanged = false;
    try { return camAcc.stood(draw); } finally { Object.assign(fstate, { motion, didMove, zoomChanged, preScene }); }
  }

  /**
   * The Pattern once more, as the stage is laid for it now, and outside of any frame: a picture that the Surface alone wears (plain: with no
   * names), or what the stage showed before that. false: there is none to be had.
   */
  function drawApart(plain) {
    if (!page.view.m || fluid.isAwaited?.() || coat.apart) return false;
    let drawn = true;
    const once = () => { if (fluidy() && fluid.hasDomain() && fluid.isActive()) drawn = fluid.drawAgain(); else draw2(null, null); };
    coat.apart = plain ? 'plain' : 'again';
    try { asSeen(plain ? () => disc.apart(once) : once); } finally { coat.apart = ''; }
    return drawn;
  }

  /**
   * The Pattern's turn of the frame. Where the shape that the scissors cut has a picture of its own to come, the print is put on it here (torus-print.js, paint): its picture first, and then the pane's, once, as in any frame; or that alone
   * where nobody sees the pane. (Not while a guest stands there, whose sheet is drawn once for the print and the eye together: surface.torus)
   */
  let isPainted = false;
  function takePatternsTurn() {
    nameWhatComes();
    isPainted = !!page.view.m && isDue() && !page.figure.guestFrame && torusPrint.paintsApart();
    if (!isPainted) { asSeen(renderPattern); return; }
    page.pane.dirty2 = false;                              // (and what asks for another picture from here on has it in the next frame)
    let isOwed = true;
    const pane = () => { if (isOwed) { isOwed = false; asSeen(drawPattern); } };
    coat.alone = !isPaneSeen();
    if (coat.alone) withoutNames();                        // (one that was half faded in as the Pattern went from sight would ask for picture after picture)
    try { torusPrint.paint(true, pane); } finally { coat.alone = false; }
    if (isPaneSeen()) pane();
    fstate.drewPattern2 = true;
  }

  const paintingTorus = () => page.print.torusMode === 'paint';
  loop.registerStage('input.step', stepInput, { order: 10, perfSpan: false });
  loop.registerStage('pane.sync', syncPane, { order: 20, perfSpan: false });
  // At the end of Unfold the stage lies over the Pattern with the edges of the tiles, and those go through a shutter with it: by the way that the Pattern goes in this frame, and sharp in the one that its picture is
  // sharp again in. (Until then the last exposed one of both stays, under a hand that holds still: frame-state.js, afterStep)
  const isOverPattern = () => page.print.torusMode === 'tiled', areEdgesShut = () => isOverPattern() && torusPrint.lined && !!stage.edges?.()?.exposed;
  loop.registerStage('surface.render', (ctx) => {
    if (paintingTorus()) return;
    torusPrint.follow(litMotion && isOverPattern() ? { by: planeMotion(), placed: fstate.zoomChanged, zoomLog: fstate.zoomLogDelta } : null, fstate.restSnap);
    renderSurface(ctx);
  }, { order: 30, perfSpan: false });
  loop.registerStage('fluid.step', (ctx) => {
    if (fstate.fluidRunning) ran++;
    asSeen(() => stepFluid(ctx));
  }, { order: 40, perfSpan: false });
  loop.registerStage('pattern.render', takePatternsTurn, { order: 50, perfSpan: false });
  // The pattern stands while a fluid that was put on is awaited (renderPattern), and what is lit over it stands too. When a
  // motion is over it is drawn sharp with the pattern and not before: a hand that holds still for a moment has the last
  // exposed picture of both (frame-state.js, afterStep).
  loop.registerStage('pattern.lit', (ctx) => {
    const sharp = fstate.restSnap || fstate.drewPattern2 || fstate.fluidRunning;
    litNow = !!page.view.m && shown2() && !fluid.isAwaited?.() && !!drawLit(ctx.t, litMotion, sharp);
  }, { order: 52, perfSpan: false });
  // The donut needs the just-painted layers before WebGL discards them.
  // A camera-only turn can reuse the tile already uploaded.
  function paintSurface(ctx) {
    // (the Commas' pane draws when the view has moved, or its own place has: where neither has, it draws here. On a phone neither has as the Surface comes from the Pattern, and the figure stood black until Fri 25 Dec 2026)
    if (fstate.drewPattern2 && paneBridge.on && !paneDrawn) paneBridge.pane.draw();
    if (!isPainted) torusPrint.paint(fstate.drewPattern2);
    renderSurface(ctx);
  }
  loop.registerStage('surface.torus', (ctx) => {
    if (!page.view.m || !paintingTorus()) return;
    // (Unfold's sheet wears the print too, and is seen through the stage's eye: it is drawn once for what the two of them do)
    if (!page.figure.guestOnce) paintSurface(ctx);
    else if (page.figure.guestOnce(paintSurface, ctx)) fstate.drewSurface3 = true;
  }, { order: 55, perfSpan: false });

  return {
    torusPrint, camAcc, asSeen, isPrintRuled,
    beforePan: () => camAcc.beforePan(snapshotCamera()),
    protoStats,
    lodGov, noteOwnFrame,
    fstate,
    isFluidBare,
    isBareFluidRimCurrent,
    fluidHasStructuralOverlay,
    draw2: (...how) => { if (!fluid.isAwaited?.()) asSeen(() => draw2(...how)); }, draw2In: draw2,
    shot: (...how) => asSeen(() => shot(...how)), lay: (...how) => asSeen(() => lay(...how)),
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
