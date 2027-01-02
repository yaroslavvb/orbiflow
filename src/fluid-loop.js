// fluid-loop.js — the page's loop of the Fluid, the Jets, the Waves and the Ripples: their engines, what each of a frame's parts does and
// in what order, and what the page may ask of them. Its parts are files of their own:
//
//   fluid-loop-state.js    what they know together             fluid-paint.js        the pencil
//   fluid-loop-domain.js   the piece of surface, a slider      fluid-shutter.js      how a frame is exposed
//   fluid-settings.js      what the print is set to            fluid-ui.js           the bar and the canvas's words
//   fluid-feed.js          what streams in before a step       fluid-turn-solve.js   the solve of a time reversal
//   fluid-step.js          one step of the engine              fluid-told.js         what the tests and the console are told
//
// Registers granular `perf.js` spans (`fluid.domain`, `jets.feed`, `fluid.splat`, `fluid.pressure`,
// `fluid.advect`, `fluid.render`) + `fboPasses` counter and policy-free `knobs.js` hooks whose
// defaults preserve exact existing rendering and simulation behavior.

import { tcAddressText, picToDomMatrix } from './fluid-domain.js';
import { rasterBox, torusRaster } from './torus-raster.js';
import { euclidSubtype } from './euclid-chart.js';
import { createFluidGL, SPARK_EMITTERS } from './fluid-gl.js';
import { createStrokeRound, BRUSH_SLOTS } from './stroke-round.js';
import { setJetLook } from './jets.js';
import { turnFor } from './tc-turn.js';
import { createWavesGL } from './waves-gl.js';
import { createFieldsGL } from './fields-gl.js';
import { perf as defaultPerf, readRealNow } from './perf.js';
import { defineFlag, flag } from './flags.js';
import { defineKnob, knob, knobDefs, onKnobsChange } from './knobs.js';
import { request as defaultRequest, soon as defaultSoon, cancelLater as defaultCancelLater } from './loop.js';
import { deviceView } from './device-profile.js';
import { motionTarget, motionAlphaNext, enterBurst } from './plan-fluid-loop.js';
import { SOFTER } from './plan-late.js';
import { createLoopState } from './fluid-loop-state.js';
import { createFluidSettings } from './fluid-settings.js';
import { createTurnSolve } from './fluid-turn-solve.js';
import { filmKey } from './film-key.js';
import { needsOf } from './fields.js';
import { wireFilms } from './film-wire.js';
import { createFluidShutter } from './fluid-shutter.js';
import { createFluidUi } from './fluid-ui.js';
import { createLoopDomain } from './fluid-loop-domain.js';
import { createFluidPaint } from './fluid-paint.js';
import { createFluidFeed } from './fluid-feed.js';
import { createFluidStep } from './fluid-step.js';
import { createFluidTold } from './fluid-told.js';
import { coatGain, density } from './browser.js';
import { restedFor } from './ahead.js';
import { engineDraws } from './print-kinds.js';

export { speckCount } from './fluid-feed.js';
export { JETS_PEN, JETS_PEN_LOOK, JETS_PEN_LEAST_PX } from './fluid-paint.js';

defineFlag('fluid.deferSliderDomain', true, { desc: 'Pace fluid domain and jets rebuilds during continuous slider drag, snapping immediately at rest' });
defineFlag('fluid.sliderDomainSlack', true, { desc: 'Run deferred slider domain, jets, and fold-LUT rebuilds in 2 post-frame slack slices via loop.later() after handover' });
defineFlag('fluid.coalescePaint', true, { desc: 'Coalesce high-rate pointermove paint events to one strokeSplats call per pointer per frame' });
defineFlag('pen.ink', 1, { type: 'number', min: 0.3, max: 1, desc: 'The Jets\' pencil: how wide its ink is laid, as a part of the reach of its push (1: as wide, the pencil as it is)' });

const ZOOM_SETTLE_MS = 160;
/** How long the page has stood still, ms, before the card is given what a picture that nobody sees will need: a hand is back within that between two strokes. */
const STILL_MS = 500;

/**
 * Create the Fluid & Jets controller.
 *
 * `deps`:
 *   canvas, stage2, fluidBarEl, fluidBtns
 *   getModel(), getPrintKind(), getChartKind(), getUhpAngle(), isDark(), isShown2(), isDecomposing()
 *   isToBeWorn()?     is the Surface about to wear the print, and the figure for it still to come (page-print.js, takeUp)?
 *   getWornInk(atBest)?   how many cells a side the closed figure that wears the picture asks of the piece's ink (plan-surface.js, coatInk), on this level of the quality or on the highest; 0: as many as the Pattern has. getWornWithin()?: how far across and up from the picture's middle it reads that, in the disc about it
 *   isOneOfSeveral()?  is the picture one of the several that the figure wears of a flow that is stopped (torus-print.js, paintFine)?
 *   getFlowPlace()?   the place that the fluid's piece is to lie about for that figure (fluid-domain.js, pieceAbout), or null; isFinerThere(piece): has the piece that lies there the finer ink for it? (torus-print.js)
 *   getProgramme()?   what the Jets' engine is fed while getPrintKind() says `jets`: `jets` (where there is none),
 *                     or a print that has the Jets' place on the page and a renderer of its own, while the engine rests:
 *                     `fields`, the Waves (fields.js, fields-gl.js), or `waves`, the Ripples (waves.js, waves-gl.js)
 *   getDisc(), hitAt(p, unit), choose(item), promote(item)
 *   onSetPrint(kind), onPaneOff(), onArrive()?, request(reason?), perf?
 */
export function createFluidLoop(deps) {
  const perf = deps.perf || defaultPerf;
  const reqFrame = deps.request || defaultRequest;
  // (as the page falls asleep it draws on until its picture has come to rest, page-sleep.js: the print stands then as one that is stopped, and here nothing takes a step, a solve neither)
  const isAsleep = deps.isAsleep || (() => false), isPrintPaused = () => !!deps.isPrintPaused?.() || isAsleep();
  const loop = createLoopState();
  loop.jetsLook = setJetLook('glow');

  // ---- what stands, asked afresh each time

  /** What a hand does on the print that is up: `draw` or `pan`. */
  const inkMode = () => {
    const k = deps.getPrintKind();
    return k === 'jets' ? loop.jetsMode : k === 'clocks' ? loop.clocksMode : loop.fluidMode;
  };
  // (the Waves and the Ripples have renderers of their own, and no pencil)
  const programme = () => (typeof deps.getProgramme === 'function' ? deps.getProgramme() : 'jets');
  const isWaves = () => programme() === 'waves', isFields = () => programme() === 'fields';
  /** The renderer of its own of the print that is up, or null: then the engine draws. */
  const ownGL = () => (isWaves() ? wavesGL : isFields() ? fieldsGL : null);
  const standsIn = () => isWaves() || isFields();
  const pencilHere = () => !standsIn();
  const styledJets = () => deps.getPrintKind() === 'jets' && !standsIn();
  const isFluidPrint = () => engineDraws(deps.getPrintKind());
  const isClocksOverlay = () => deps.getPrintKind() === 'clocks' && !standsIn();
  const usesFluidLayer = () => isFluidPrint() || isClocksOverlay();
  const overlayEngaged = () => isClocksOverlay() && (loop.clocksMode === 'draw' || loop.hasOverlayInk);
  const isJetsOn = () => {
    const { fluidDomain, jetSet } = loop;
    return deps.getPrintKind() === 'jets' && !!fluidDomain && !!jetSet && (jetSet.jets.length > 0 || (jetSet.wells && jetSet.wells.length > 0) || (!!jetSet.rays && jetSet.rays.length > 0) || !!jetSet.fields || (!!jetSet.waves && jetSet.sites.length > 0));
  };
  /** The piece's copies run backwards for a part, and the engine can show them so (fluid-turn-gl.js). */
  const turnWanted = () => deps.getPrintKind() === 'jets' && !standsIn() && !!turnFor(loop.fluidDomain);
  /** The level of the quality. */
  const tierNow = () => deps.getTier?.() ?? 0;

  // ---- the engines

  // Register perf stages upfront so column-major Float64Arrays are preallocated once
  const spans = { domain: perf.registerStage('fluid.domain'), slack: perf.registerStage('fluid.domain.slack'), feed: perf.registerStage('jets.feed') };

  // Policy-free drsScale override cache (zero per-frame allocations)
  let drsOverride = null;
  const refreshDrsOverride = () => {
    const d = knobDefs()['fluid.drsScale'];
    drsOverride = d && (d.isForced || d.value !== d.def) ? d.value : null;
  };

  const getKnobForGl = (name) => {
    if (name === 'fluid.drsScaleOverride') return drsOverride;
    return knob(name);
  };

  const handleShadersReady = () => {
    loop.fluidNeedsRender = true;
    loop.fluidOverlayDirty = true;
    reqFrame('shaders-ready');
  };
  const fluidGL = createFluidGL(deps.canvas, {
    perf,
    getKnob: getKnobForGl,
    asyncCompile: !!deps.asyncCompile,
    onReady: handleShadersReady,
    // (a context that was taken away comes back without the ink. A print that runs grows it again, and solves again what it had solved; one that is stopped is
    //  made anew, as where its piece changes)
    onGl(gl) {
      if (!gl || !isJetsOn() || standsIn()) return;
      solve.arm(true);
      if (isPrintPaused()) loop.needsSeed = true;
    },
    holdOff: () => !deps.isShown2() && restedFor() < STILL_MS,
    pictureNow() { const r = deps.getDisc?.()?.rect?.(); return r?.width > 0 && r.height > 0 ? { W: r.width, H: r.height, dpr: density(), tier: tierNow() } : null; },
    isKept: () => !!aside,
    handNear: deps.handNear,
    askPicture() { loop.fluidNeedsRender = true; reqFrame('fluid-canvas'); },
  });
  const ownOpts = { asyncCompile: !!deps.asyncCompile, onReady: handleShadersReady };
  const wavesGL = createWavesGL(deps.canvas, ownOpts), fieldsGL = createFieldsGL(deps.canvas, ownOpts);
  /** Whether what draws this print is up: the fluid's engine, or its own renderer. */
  const engineLive = () => (ownGL() ?? fluidGL).isActive();
  /** One of them is shown, or none. (While the first picture is awaited the one before stands: arrive.) */
  const showEngine = (on) => {
    const up = on ? ownGL() ?? fluidGL : null;
    for (const gl of [wavesGL, fieldsGL, fluidGL]) if (gl === up || !loop.awaited) gl.setVisible(gl === up);
  };

  // Register policy-free Fluid quality knobs (defaulting to exact current device values)
  const glInitStats = fluidGL.stats();
  // (what the levers of src/plan-fluid-loop.js are handed of the device: the view of the engine's own phone flag as its
  // stats hold it, with no touch and no class; that file's head says why)
  const devLoop = deviceView(glInitStats);
  defineKnob('fluid.pressureIters', [14, 10, 8, 6, 5, 4], glInitStats.pressureIters);
  defineKnob('fluid.dyeAdvect', ['maccormack', 'semilag'], 'maccormack');
  defineKnob('fluid.displayFilter', ['catmull', 'bilinear'], 'catmull');
  defineKnob('fluid.shutterTaps', [8, 6, 4, 2, 0], 8);
  defineKnob('fluid.stepRate', [1, 2], 1);
  defineKnob('fluid.drsScale', [1, 0.85, 0.75, 0.62, 0.5], 1);
  defineKnob('fluid.softer', SOFTER.map((_, step) => step), 0);      // (how many steps softer the picture is: plan-late.js. `q=fluid.softer:4` in the address holds one)
  refreshDrsOverride();
  onKnobsChange((changed) => {
    if ('fluid.drsScale' in changed) refreshDrsOverride();
  });

  // ---- the parts

  const host = {
    perf, spans, reqFrame, isPrintPaused,
    // (at 120 Hz with late pictures there is no time over, and the ink of a surface under a slider would keep the old one's walls: loop.js, soon)
    scheduleLater: typeof deps.later === 'function' ? deps.later : (typeof window !== 'undefined' ? (key, fn, budgetMs) => defaultSoon(key, fn, 50, budgetMs) : null),
    unscheduleLater: typeof deps.cancelLater === 'function' ? deps.cancelLater : (typeof window !== 'undefined' ? defaultCancelLater : null),
  };
  const ask = { inkMode, isWaves, isFields, standsIn, pencilHere, styledJets, isFluidPrint, isClocksOverlay, usesFluidLayer, overlayEngaged, isJetsOn, turnWanted, engineLive };
  const strokeRound = createStrokeRound({ slot0: Math.max(0, SPARK_EMITTERS - BRUSH_SLOTS) });
  const ui = createFluidUi({ deps, loop, ask });
  const settings = createFluidSettings({ deps, loop, ask, strokeRound, fluidGL, devLoop, reqFrame, showEngine, syncUI: ui.sync });
  const solve = createTurnSolve({ deps, loop, turnWanted, fluidGL });
  const shutter = createFluidShutter({ deps, loop, standsIn, devLoop });
  const domain = createLoopDomain({ deps, host, loop, ask, settings, solve, strokeRound, fluidGL, devLoop, showEngine, ui });
  const ensureFluidDomain = domain.ensure;
  const paint = createFluidPaint({ deps, loop, ask, settings, strokeRound, fluidGL, devLoop, reqFrame, ensureFluidDomain });
  const feed = createFluidFeed({ deps, loop, ask, strokeRound, fluidGL, devLoop, perf, span: spans.feed });
  const told = createFluidTold({ deps, loop, ask, wavesGL, fieldsGL, reqFrame, isPrintPaused });
  /** What the flow of a time reversal goes by, the grid it is found on too: the word that its film is kept under is told from it. */
  const filmUp = () => ({ domain: loop.fluidDomain, set: loop.jetSet, engine: settings.numbersFor('jets', loop.fluidDomain), speed: styledJets() ? loop.styleOverrides.speed : undefined, grid: fluidGL.flowGrid?.() });
  wireFilms(solve, filmUp);
  const step = createFluidStep({ loop, ask, settings, solve, feed, fluidGL, reqFrame, isPrintPaused, ensureFluidDomain, sideAt: told.turnSideAt });

  /** Ink over the Clocks: laid, or being laid. */
  const isInked = () => loop.hasOverlayInk || paint.isDown();
  const isOverlayActive = () => isClocksOverlay() && !!loop.fluidDomain && fluidGL.isActive() && isInked();
  const isPainting = () => usesFluidLayer() && !standsIn() && !!loop.fluidDomain && inkMode() === 'draw';

  function setFluidMode(mode) {
    if (mode !== 'draw' && mode !== 'pan') return;
    if (!pencilHere() && mode === 'draw') return;                           // (water takes no ink, and the Geodesics have no pencil)
    if (mode === inkMode()) { ui.sync(); return; }
    const k = deps.getPrintKind();
    if (k === 'jets') loop.jetsMode = mode;
    else if (k === 'clocks') loop.clocksMode = mode;
    else loop.fluidMode = mode;
    const disc = deps.getDisc ? deps.getDisc() : null;
    if (mode === 'draw') {
      if (disc) disc.stop();
      if (k === 'clocks') {
        const dom = ensureFluidDomain(false);
        if (dom && !fluidGL.isActive()) settings.activateClocksGL(dom, false, null);
      }
    } else {
      paint.drop();
      if (k === 'clocks' && !loop.hasOverlayInk) showEngine(false);
    }
    ui.sync();
    reqFrame('fluid-mode');
  }

  for (const b of deps.fluidBtns || []) b.addEventListener('click', () => setFluidMode(b.dataset.fluidToggle !== undefined ? (inkMode() === 'draw' ? 'pan' : 'draw') : b.dataset.fluidMode));

  function fluidBurst(count = 4) {
    const m = deps.getModel();
    if (!m) return;
    if (deps.getPrintKind() !== 'fluid' && deps.onSetPrint) deps.onSetPrint('fluid');
    ensureFluidDomain(true);
    feed.seedBurst(count);
    reqFrame('fluid-burst');
  }

  // ---- a frame

  let lastRenderedShut = false;
  let stepTick = 0, accumDt = 0;

  function buildRenderOpts(W, H, dpr, picToDom, zoomVal, m, disc, extra = null) {
    return {
      W, H, dpr, chart: deps.getChartKind(), uhpAngle: deps.getUhpAngle(), zoom: zoomVal,
      fitW: disc && typeof disc.fitW === 'function' ? disc.fitW() : undefined,
      cx: disc && typeof disc.cx === 'function' ? disc.cx() : undefined,
      cy: disc && typeof disc.cy === 'function' ? disc.cy() : undefined,
      Rpx: disc && typeof disc.Rpx === 'function' ? disc.Rpx() : undefined,
      scaleE: disc ? disc.scaleE : undefined,
      picToDom, dark: deps.isDark(), jets: styledJets(), kind: m.kind, paused: isPrintPaused(),
      riemannView: deps.getRiemannView ? deps.getRiemannView() : null,
      cellScale: deps.getCellScale ? deps.getCellScale() : 1,
      subtype: euclidSubtype(m),
      deep: m.kind === 'H' && disc && typeof disc.deep === 'function' ? disc.deep() : null,
      worn: deps.getWornInk?.() ?? 0, wornAtBest: deps.getWornInk?.(true) ?? 0, wornWithin: deps.getWornWithin?.(), isOneOfSeveral: !!deps.isOneOfSeveral?.(), finer: coatGain(),
      ...(extra || {}),
    };
  }

  /** What such a renderer is handed for one frame of the picture as it stands (W, H: the picture's size). */
  function ownFrame(W, H, dpr, shut = null, pic = null) {
    const m = deps.getModel(), disc = deps.getDisc();
    return { W, H, dpr, size: SOFTER[knob('fluid.softer')].size, dark: deps.isDark(), set: loop.jetSet, clock: loop.jetClock, domain: loop.fluidDomain, picToDom: pic || picToDomMatrix(m, loop.fluidDomain), view: disc.paintView(), tier: typeof deps.getTier === 'function' ? deps.getTier() : 0, dev: deps.getDev?.() ?? null, shut };
  }

  // The Waves and the Ripples: the clock goes on by the frame's own step, and the frame is worked out whole.
  function renderOwn(gl, stepSec, pace, frameMotion) {
    if (!loop.jetSet || !(loop.jetSet.waves || loop.jetSet.fields)) return false;
    const m = deps.getModel(), disc = deps.getDisc(), r = disc.rect();
    const pic = picToDomMatrix(m, loop.fluidDomain);
    const shut = shutter.expose(pic, pace, r.width, r.height, frameMotion);
    lastRenderedShut = !!shut;
    if (!gl.isProgramReady || gl.isProgramReady(loop.fluidDomain.kind)) {
      if (!isPrintPaused()) feed.run(stepSec);
    }
    // (their picture is as large as the Jets' is at the level: the knob is 1 but at the lowest. And as soft)
    const drawn = gl.render({ ...ownFrame(r.width, r.height, density() * knob('fluid.drsScale'), shut, pic), goesOn: true, runs: !isPrintPaused() && !loop.wavesHeld, sec: stepSec });
    if (!drawn) {
      if (loop.awaited && gl.stats().failed) arrive();                  // (as below)
      loop.fluidNeedsRender = true;
      return false;
    }
    if (loop.awaited) arrive();
    loop.fluidNeedsRender = !!gl.isForming?.();
    loop.stepFrame++;
    return true;
  }

  let lastSeenZoom = null, lastZoomAt = -1e9, zoomSettleTimer = 0;
  // Whether the picture is being zoomed: it is until its zoom has stood ZOOM_SETTLE_MS, and is then drawn once more.
  function noteZoom(curZoom) {
    const now = readRealNow();
    if (lastSeenZoom !== null && Math.abs(curZoom - lastSeenZoom) > 1e-4) {
      lastZoomAt = now;
      clearTimeout(zoomSettleTimer);
      zoomSettleTimer = setTimeout(() => {
        zoomSettleTimer = 0;
        loop.fluidNeedsRender = true;
        reqFrame('zoom-settle');
      }, ZOOM_SETTLE_MS + 8);
    }
    lastSeenZoom = curZoom;
    return (now - lastZoomAt) < ZOOM_SETTLE_MS;
  }

  const motionIn = { lastFramePx: 0, stepSec: 0, prevZoom: null, curZoom: 1, movingTouch: false }, motionOut = { px60: 0, targetAlpha: 0 };
  const envIn = { targetAlpha: 0, stepSec: 0, motionSurrogate: true, motionEnv: 0, motionPeak: 0, motionRestMs: 0 }, envOut = { motionEnv: 0, motionPeak: 0, motionRestMs: 0, motionAlpha: 0 };
  // How fast the picture moves, for the plan: the way of this frame at 60 a second (motionOut.px60), and an envelope of it
  // that falls off as the picture comes to rest (envOut).
  function measureMotion(stepSec, prevZoom, curZoom, movingTouch) {
    motionIn.lastFramePx = shutter.framePx(); motionIn.stepSec = stepSec; motionIn.prevZoom = prevZoom; motionIn.curZoom = curZoom; motionIn.movingTouch = movingTouch;
    motionTarget(devLoop, motionIn, motionOut);
    envIn.targetAlpha = motionOut.targetAlpha; envIn.stepSec = stepSec; envIn.motionSurrogate = flag('fluid.motionSurrogate');
    envIn.motionEnv = envOut.motionEnv; envIn.motionPeak = envOut.motionPeak; envIn.motionRestMs = envOut.motionRestMs;
    motionAlphaNext(devLoop, envIn, envOut);
  }

  // The engine's step for this frame: every frame's, or, at half the rate, every other frame's with the time of both.
  function stepFluid(stepSec, stepOpts) {
    if (isAsleep()) return;
    if (!stepOpts.forceStep || isPrintPaused()) {
      accumDt = 0; stepTick = 0;
      step.run(stepSec, stepOpts);
    } else {
      accumDt += stepSec;
      const runStep = (stepTick & 1) === 0;
      stepTick++;
      if (runStep) { const dt = accumDt; accumDt = 0; step.run(dt, stepOpts); }
    }
  }

  /** What a picture shows in the place of the fluid's own piece while a slider moves (fluid-loop-slide.js): a word of its frame, or none. */
  function slideShown() { const slide = domain.slideNow(); return slide ? { slide } : null; }

  /** The engine's canvas gets the size of the picture that comes. First of all, for that is a question to the card (fluid-gl-canvas.js); and not while the picture waits for its programs, and the one of before stands. */
  function fitCanvas() {
    if (standsIn() || (fluidGL.isShadersReady && !fluidGL.isShadersReady())) return;
    const disc = deps.getDisc(), { width: W, height: H } = disc.rect(), dpr = density(), isStrip = loop.fluidDomain.kind === 'E' && !!disc.scaleE && !!deps.getTorusCell?.();
    fluidGL.fitAhead({ ...(isStrip ? rasterBox({ W, dpr }) : { W, H }), dpr, tier: tierNow() });
  }

  // The Fluid, the Jets, and the ink over the Clocks (`clocksOver`): what the pencil laid since the last frame, the exposure,
  // how fast the picture moves, the engine's step by all of that, and the picture.
  function renderFluid(stepSec, pace, frameMotion, clocksOver) {
    if (fluidGL.isShadersReady && !fluidGL.isShadersReady()) {
      if (!fluidGL.isCompiling() && !fluidGL.isComing?.() && loop.awaited) arrive();   // (the card would not have them: there will be no picture)
      loop.fluidNeedsRender = true;
      return false;
    }
    const m = deps.getModel();
    const disc = deps.getDisc();
    const pic = picToDomMatrix(m, loop.fluidDomain);
    fitCanvas();
    paint.pickStep(false);
    paint.stepHeldPaint(pic);
    paint.flushPaintMoves();

    const r2 = disc.rect();
    const dpr2 = density();
    const prevZoom = lastSeenZoom;
    const curZoom = disc && Number.isFinite(disc.zoom) ? disc.zoom : 1;
    const zooming = noteZoom(curZoom);
    const shut = shutter.expose(pic, pace, r2.width, r2.height, frameMotion);

    const playing = !!(frameMotion && frameMotion.playing);
    const painting = !!(frameMotion && frameMotion.painting) || paint.isMoving();
    const movingTouch = !playing && !painting && !!(frameMotion && frameMotion.movingTouch);
    measureMotion(stepSec, prevZoom, curZoom, movingTouch);
    const { px60 } = motionOut, { motionAlpha } = envOut;
    const tier = tierNow();
    // (two fingers that have only paused are not through with their zoom: the Jets' window of finer ink waits for its end)
    const pinched = !!(frameMotion && frameMotion.pinched);
    const swipeFast = !zooming && !playing && !painting && !!(frameMotion && (frameMotion.movingTouch || frameMotion.swiping));

    const sliderActive = domain.sliderActive();
    solve.setDue(pace);
    // (the solve of a time reversal begins once its piece has stood a while: not at every step of a slider. A print
    // that is stopped keeps its picture, and solves when it is made anew or runs again.)
    if (!isAsleep() && solve.ripe(!sliderActive && !isPrintPaused())) solve.begin();
    // Reset before the outer cadence gate. A held draw is a measured
    // zero. A paused seed, a shot or a failed step is not a reading.
    stepFluid(stepSec, {
      stepClock: step.startClock(),
      movingTouch,
      playing,
      painting,
      motionAlpha,
      swipeFast,
      zooming,
      sliderActive,
      px60,
      tier,
      forceStep: knob('fluid.stepRate') === 2,
      dyeOnly: false,
    });

    paint.syncPaintShine(readRealNow());
    const frame = buildRenderOpts(r2.width, r2.height, dpr2, pic, curZoom, m, disc, {
      zooming, movingTouch, pinched, playing, painting, motionAlpha, tier, dyeOnly: false, overlay: clocksOver, seeding: loop.seedRemaining > 0 || solve.left() > 0, ...(shut || {}), ...slideShown(),
    });
    const rendered = fluidGL.render(torusRaster(frame, deps.getTorusCell?.()));
    if (loop.awaited && rendered !== false) arrive();
    lastRenderedShut = !!shut && rendered !== false && (fluidGL.wasShut?.() ?? !!fluidGL.stats?.().shut);
    paint.pickStep(true, r2.width, r2.height);
    loop.fluidNeedsRender = (rendered === false) || loop.seedRemaining > 0 || solve.left() > 0;
    loop.stepFrame++;
    return true;
  }

  /** Advance one frame of Fluid/Jets simulation & render to the WebGL2 fluid canvas. */
  function stepAndRender(stepSec, pace = null, frameMotion = null) {
    step.noClock();
    lastRenderedShut = false;
    const clocksOver = isClocksOverlay();
    if ((!isFluidPrint() && !(clocksOver && isInked())) || !loop.fluidDomain || !engineLive()) return false;
    if (!deps.isShown2()) return false;
    domain.countSlack();
    // (before a piece of this surface goes over to lie about another place, too, as on the way back to the Pattern. The picture of another surface may have to wait)
    if (domain.isOfNow()) fitCanvas();
    // (what a pencil draws lies on the piece of now, and so does what another view shows)
    ensureFluidDomain(true, null, (paint.isDown() && domain.isRebuilding()) || domain.isOtherView() ? { force: true } : null);
    if (!loop.fluidDomain) return false;
    const own = ownGL();
    return own ? renderOwn(own, stepSec, pace, frameMotion) : renderFluid(stepSec, pace, frameMotion, clocksOver);
  }

  /** Step & redraw for `shot()` snapshot capture. */
  function stepForShot(box, dpr, whole = true) {
    step.noClock();
    const clocksOver = isClocksOverlay();
    if ((!isFluidPrint() && !(clocksOver && loop.hasOverlayInk)) || !engineLive()) return;
    ensureFluidDomain(true, null, { force: true });
    if (standsIn()) {
      // (a snapshot reads the canvas in the turn it was drawn in: the moment as it stands, drawn again. Of the Waves once they have formed, for nobody can wait for them)
      if (loop.fluidDomain && loop.jetSet && (loop.jetSet.waves || loop.jetSet.fields)) ownGL().render({ ...ownFrame(box.width, box.height, dpr), whole });
      loop.fluidNeedsRender = false;
      return;
    }
    paint.flushPaintMoves();
    if ((loop.fluidNeedsRender || loop.needsSeed || loop.seedRemaining > 0 || solve.left() > 0 || solve.isDue()) && loop.fluidDomain) {
      const m = deps.getModel();
      const disc = deps.getDisc ? deps.getDisc() : null;
      step.run(1 / 60, { dyeOnly: false, syncSeed: true });
      paint.syncPaintShine(readRealNow());
      fluidGL.render(buildRenderOpts(box.width, box.height, dpr, picToDomMatrix(m, loop.fluidDomain), disc && Number.isFinite(disc.zoom) ? disc.zoom : 1, m, disc, { dyeOnly: false, overlay: clocksOver, seeding: false, isShot: true }));
      loop.fluidNeedsRender = false;
    }
    fluidGL.redraw();
  }

  /** The picture as it stands, once more, for where the view and the pane stand now: the print takes no step (page-loop.js, drawApart). false: there is none. */
  function drawAgain() {
    if (!isFluidPrint() || !engineLive() || !loop.fluidDomain || loop.fluidNeedsRender || loop.seedRemaining > 0) return false;
    const m = deps.getModel(), disc = deps.getDisc(), r = disc.rect(), dpr = density();
    if (standsIn()) return !!ownGL().render(ownFrame(r.width, r.height, dpr));
    return fluidGL.render(torusRaster(buildRenderOpts(r.width, r.height, dpr, picToDomMatrix(m, loop.fluidDomain), Number.isFinite(disc.zoom) ? disc.zoom : 1, m, disc, { dyeOnly: false, overlay: false, seeding: false, ...slideShown() }), deps.getTorusCell?.())) !== false;
  }

  // ---- a print comes and goes

  /**
   * Whether what the pattern shows is to stand for now: the print that comes has programs to be made yet, for some 0.3 to 3 s on a card
   * that never saw them, and an empty picture in its place would be a flash. (As the page opens there is nothing yet; and behind a
   * Surface that does not wear the print, nor is about to, nobody sees it, who would find the old one there as he turns to the pattern.)
   */
  function oldStands() {
    if (!(deps.isShown2() || deps.isToBeWorn?.()) || deps.stage2?.dataset.print === undefined) return false;
    const kind = deps.getModel()?.kind;
    const own = ownGL();
    // (by the equation that comes: a part of what is made ahead of the press may be there, or all of another one's)
    return !(own ? own.isProgramReady(kind, isFields() ? needsOf(settings.getFieldLook().equation) : undefined) : fluidGL.isShadersReady(kind));
  }

  /** The print that came has its first picture, or will have none: what stood before it goes, in this same frame. */
  function arrive(on = true) {
    loop.awaited = false;
    if (deps.onPaneOff) deps.onPaneOff();
    showEngine(on);
    ui.sync();
    deps.onArrive?.();
  }

  /** What a frame leaves to the next one is over: the time of its step, its exposure, the zoom that it had. */
  function forgetFrame() {
    step.noClock();
    shutter.forget();
    lastRenderedShut = false;
    clearTimeout(zoomSettleTimer);
    zoomSettleTimer = 0;
    lastSeenZoom = null;
    lastZoomAt = -1e9;
  }
  function resetFluidState(afresh) {
    forgetFrame();
    aside = null;
    loop.hasOverlayInk = false;
    paint.drop();
    if (fluidGL.isActive()) fluidGL.clear();
    domain.forget(afresh);
    settings.dropSet();
    loop.wavesHeld = false;
    loop.needsSeed = loop.brushPending = false;
    loop.seedRemaining = 0;
    solve.forget();
    if (afresh) {
      loop.jetClock = 0;
      strokeRound.clear();
      stepTick = 0;
      accumDt = 0;
    }
  }

  function resetOnLoad(wells = null) {
    settings.askWells(wells);
    resetFluidState(true);
    loop.fluidOverlayDirty = true;
    loop.fluidNeedsRender = true;
  }

  const enterIn = { dom: null, kind: '' };
  let timeKept = null;
  function enterFluidMode(kind, resetState = false, time = timeKept) {
    timeKept = null;
    if (kind === 'clocks') {
      loop.clocksMode = 'pan';
      if (resetState) resetFluidState(true);
      else loop.hasOverlayInk = false;
      ensureFluidDomain(false);
      showEngine(false);
      ui.sync();
      return;
    }
    loop.awaited = oldStands();
    if (deps.onPaneOff) deps.onPaneOff();
    const disc = resetState && kind === 'fluid' && deps.getDisc ? deps.getDisc() : null;
    if (disc) disc.stop();
    loop.fluidMode = 'draw';
    loop.jetsMode = 'pan';
    if (resetState) resetFluidState(true);
    const dom = ensureFluidDomain(false);
    if (isPrintPaused() && loop.jetSet?.waves) loop.jetSet.t = (time ?? 0.75) % loop.jetSet.loop;
    if (isPrintPaused() && loop.jetSet?.fields) loop.jetClock = time ?? 0;
    showEngine(!!dom);
    if (loop.awaited && !(dom && (engineLive() || fluidGL.isComing?.()))) arrive(!!dom);
    enterIn.dom = dom; enterIn.kind = kind;
    if (enterBurst(devLoop, enterIn)) feed.seedBurst(4);
    ui.sync();
  }

  function applyOnLoad(time) {
    loop.awaited = false;
    if (usesFluidLayer()) enterFluidMode(deps.getPrintKind(), false, time);
    else { timeKept = time; showEngine(false); ui.sync(); }
  }

  // The fluid of the print that was up is put away. Gives whether there was one.
  function leaveFluid(wasFluid) {
    if (!(wasFluid || loop.fluidDomain || engineLive())) return false;
    showEngine(false);
    resetFluidState(false);
    return true;
  }

  /**
   * A print that makes way for a while alone, as Unfold opens in the Quotient (page-print.js, forUnfold), keeps its ink out of sight, and goes on with it once it is up again. Begun anew the Jets take ten seconds to fill the
   * surface, and some more to solve a reversal of time, and what the pencil has painted would be gone for good.
   * aside: { print, runs, epoch }: which one it is, as this loop is told of it, what ran in its seat (programmeOf), and how often its ink had been begun by then (a card that took the context away since has none of it).
   */
  let aside = null;
  const inkEpoch = () => fluidGL.getInkEpoch?.() ?? 0;
  const hasWaited = (kind) => !!aside && aside.print === kind && aside.runs === programme() && aside.epoch === inkEpoch() && !!loop.fluidDomain;
  function makeWay(print) {
    aside = { print, runs: loop.jetSet?.fields ? 'fields' : loop.jetSet?.waves ? 'waves' : 'jets', epoch: inkEpoch() };
    paint.drop();
    solve.rest(true);
    showEngine(false);
    loop.fluidOverlayDirty = true;
    ui.sync();
  }
  function goOn() {
    aside = null;
    solve.rest(false);
    forgetFrame();
    if (isFluidPrint()) deps.onPaneOff?.();
    showEngine(!!ensureFluidDomain(true));
    settings.applyEngineTuning('goes-on');                                  // (the page may have gone from dark to light meanwhile)
    loop.fluidOverlayDirty = loop.fluidNeedsRender = true;
    ui.sync();
  }

  /** Another print is up (`wasFluid`: after a fluid one; `waits`: the one that goes, where it makes way for a while alone). Gives whether it is a fluid itself. */
  function applyOnPrintChange(kind, wasFluid, waits = '') {
    const isFluid = engineDraws(kind);
    loop.awaited = false;
    if (hasWaited(kind)) { goOn(); return isFluid; }
    if (waits && loop.fluidDomain && (wasFluid || loop.hasOverlayInk)) { makeWay(waits); return false; }
    if (isFluid || kind === 'clocks') {
      if (!isFluid) leaveFluid(wasFluid);
      enterFluidMode(kind, true);
      loop.fluidOverlayDirty = true;
      loop.fluidNeedsRender = true;
      return isFluid;
    }
    if (leaveFluid(wasFluid)) loop.fluidOverlayDirty = true;
    ui.sync();
    return false;
  }

  // ---- what the page may ask

  function fluidState() {
    const g = fluidGL.stats();
    return {
      ...g,
      shutter: { ...shutter.log }, apart: shutter.log.apart, shutCount: shutter.log.shut, wasShut: lastRenderedShut,
      shutScale: g.shutScale, cuspCadence: g.cuspCadence, movingTouch: g.movingTouch,
      swipeSurrogateActive: !!g.swipeSurrogateActive, motionAlpha: envOut.motionEnv, flowTaps: g.flowTaps,
      viscosity: loop.jetsViscosity, multiscale: loop.jetsMultiscale,
    };
  }
  /**
   * What the pencil's strokes are doing under "Time + Color" (stroke-round.js, stats; `next` in seconds from now).
   * `at`: the time a stroke laid now is laid at, for its copies that run backwards (fluid-paint.js, echoNow); `clock`: the
   * Jets' clock, which what waits is due by.
   */
  const strokeEchoStats = () => {
    const st = strokeRound.stats();
    return { ...st, next: st.next === null ? null : st.next - loop.jetClock,
      cycle: strokeRound.cycle, dyeFade: settings.jetFade(), at: paint.echoNow(), clock: loop.jetClock };
  };
  const engineStats = () => {
    const st = fluidGL.stats();
    const fm = typeof fluidGL.getFidelityMetrics === 'function' ? fluidGL.getFidelityMetrics() : null;
    const gm = typeof fluidGL.getGpuMetrics === 'function' ? fluidGL.getGpuMetrics() : null;
    const m = deps.getModel?.();
    const tc = m ? (tcAddressText(m) || '') : '';
    const rawPpt = Number(fm?.ppt ?? st.pxPerTexel ?? fm?.worstPpt);
    const pxPerTexel = Number.isFinite(rawPpt) && rawPpt > 0 ? +rawPpt.toFixed(2) : null;
    return {
      ...st,
      // (the print's picture is still to come, or that of a field that forms, where the pattern is in sight: asked last, for the meters read this before the page has a layout)
      awaited: (loop.awaited || !!ownGL()?.isForming?.() || (fluidGL.isActive() && (fluidGL.isCompiling() || !fluidGL.isShadersReady()))) && deps.isShown2(),
      tier: Number.isFinite(gm?.tier) ? gm.tier : null,
      pxPerTexel,
      tc,
      viscosity: loop.jetsViscosity,
      ...domain.stats(), echoes: strokeEchoStats(),
    };
  };
  const glCall = (name, fb = null) => (typeof fluidGL[name] === 'function' ? fluidGL[name]() : fb);
  const readShutLog = () => ({ ...shutter.log });

  return {
    gl: fluidGL, isOverlayActive, hasOverlay: () => isOverlayActive(), isActive: () => engineLive(), isWaves, isFields,
    /** The Waves' programs, made ahead of a press while another print is up. -> whether some are still on their way (pixel-print.js, prepare). The page asks first whether it has room for their drawing context. */
    prepareFields: (kind) => !isFields() && fieldsGL.prepare(kind, needsOf(settings.getFieldLook().equation)),
    /** Whether the print that is up is worked out at every pixel by a renderer of its own, with no ink of the engine's; and that renderer. */
    standsIn, getOwnGL: ownGL,
    isRunning: () => (isFluidPrint() || isOverlayActive()) && deps.isShown2() && engineLive() &&
      (standsIn() ? (!loop.fluidDomain || ownGL().isProgramReady(loop.fluidDomain.kind)) : (!fluidGL.isShadersReady || fluidGL.isShadersReady())) &&
      ((!isPrintPaused() && (isJetsOn() || fluidGL.isAwake() || (isClocksOverlay() && strokeRound.stats().waiting > 0))) || loop.needsSeed || loop.seedRemaining > 0 || solve.left() > 0 || solve.isDue() || loop.brushPending ||
       paint.isDown() || domain.isRebuilding() || (standsIn() ? !!ownGL().isForming?.() : domain.isComing() || !!fluidGL.slidesAwaited?.() || !!fluidGL.isWindowOwed?.()) ||
       // (and until the light of a stroke is out, half a second after the hand. Until Fri 25 Dec 2026 a print that was stopped rested before that, and what it showed last had the light in it for good. The Ripples have no pencil, and the
       // ink over the Clocks gives off none)
       (isFluidPrint() && !standsIn() && paint.isShining())),
    /** What stood before a print that has just been put on is still the picture: nobody draws over it. */
    isAwaited: () => loop.awaited,
    isJetsOn, isPainting, hasDomain: () => !!loop.fluidDomain, getDomain: () => loop.fluidDomain, getDomainKey: () => loop.fluidDomainKey,
    hasActiveBrush: paint.isDown, inkLaid: () => glCall('inkLaid', 0),
    setHold: (k) => fluidGL.setHold(k), holdStats: () => fluidGL.holdStats(),
    getMode: () => inkMode(), setMode: setFluidMode,
    getJetsLook: settings.getJetsLook, setJetsLook: settings.setJetsLook, getViscosity: settings.getViscosity, setViscosity: settings.setViscosity, getNozzle: settings.getNozzle, setNozzle(v) { const was = loop.jetsNozzle, now = settings.setNozzle(v); if (now !== was) step.growOn(); return now; }, getMultiscale: settings.getMultiscale, setMultiscale: settings.setMultiscale,
    getJetStyle: settings.getJetStyle, setJetStyle: settings.setJetStyle,
    onThemeChange: () => { if (styledJets() && loop.fluidDomain) settings.applyEngineTuning('theme'); },
    getJetWells: settings.getJetWells, setJetWells: settings.setJetWells, loopProblem: settings.loopProblem, wellOverride: settings.wellOverride,
    getWaveInks: settings.getWaveInks, setWaveInks: settings.setWaveInks, getFieldLook: settings.getFieldLook, setFieldLook: settings.setFieldLook, wasShut: () => lastRenderedShut,
    getOverlayDirty: () => loop.fluidOverlayDirty, setOverlayDirty: (v) => { loop.fluidOverlayDirty = !!v; },
    getNeedsRender: () => loop.fluidNeedsRender, setNeedsRender: (v) => { loop.fluidNeedsRender = !!v; },
    markDirty() { loop.fluidOverlayDirty = true; loop.fluidNeedsRender = true; },
    invalidateSize: () => fluidGL.invalidateSize(), captureOldPicToDom: domain.captureOldPicToDom, ensureDomain: ensureFluidDomain,
    /** A slider has moved, and the fluid goes over to the piece of that shape now, if it has not yet: a cut or a join is to follow, whose ink goes over by one motion, from the picture as it is shown. (The Waves and the Ripples have none.) */
    takeShape: () => { if (!standsIn() && domain.isRebuilding()) ensureFluidDomain(true, null, { force: true }); },
    feedJets: feed.run, stepAndRender, stepForShot, drawAgain, burst: fluidBurst,
    resetOnLoad, applyOnLoad, applyOnPrintChange, syncUI: ui.sync, onPaintStart: paint.onPaintStart, onPaintMove: paint.onPaintMove, onPaintEnd: paint.onPaintEnd,
    stats: engineStats, state: fluidState,
    getFidelityMetrics: () => glCall('getFidelityMetrics'),
    getStepClock: step.clock,
    getGpuMetrics: () => glCall('getGpuMetrics'), getOwnMetrics: () => ownGL()?.getGpuMetrics?.() ?? null,
    resetGpuMonitor: () => glCall('resetGpuMonitor', undefined),
    getSceneTex: () => glCall('getSceneTex'),
    getTcDye: () => glCall('getTcDye'),
    getGlContext: () => glCall('getGlContext'),
    consumeTransitions: () => glCall('consumeTransitions', []),
    jetsState: told.jetsState, jetsTune: settings.jetsTune, jetsStep: step.jetsStep, jetsTurn: step.jetsTurn, turnSolveProgress: solve.progress,
    /** The flow of a time reversal's period, once it is solved, and one that is known for the solve that is to come; `onFilm(fn)` hears where each is asked for (fluid-turn-solve.js; what a film is: fluid-turn-film.js). */
    readFilm: solve.readFilm, giveFilm: solve.giveFilm, onFilm: solve.onFilm,
    fluidShutter: readShutLog, painted: paint.state,
    getWaveTime: () => (loop.jetSet?.waves ? loop.jetSet.t : loop.jetSet?.fields ? loop.jetClock % loop.jetSet.period : null),
    // (what the jets, or the Ripples' pebbles, are laid as just now, and the clock that they go by: page-tact.js)
    getJetSet: () => loop.jetSet, getJetClock: () => loop.jetClock,
    apiSlice: () => ({
      setFluidMode, fluid: engineStats, fluidBurst, jets: told.jetsState, jetsTune: settings.jetsTune, jetsStep: step.jetsStep, jetsTurn: step.jetsTurn,
      jetsFilm: { read: solve.readFilm, give: solve.giveFilm, key: () => filmKey(filmUp()) },
      waves: told.wavesState, fields: told.fieldsState, specks: feed.specksState, fluidShutter: readShutLog, painted: paint.state,
    }),
  };
}
