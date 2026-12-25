// plan-fluid-step.js — what the fluid's step pays for, by the device, the level and the frame: how often a grid steps,
// how many pressure turns it makes, which advection carries its dye. Each function is a run of decision lines of
// src/fluid-gl-step.js as it stood at BASE, moved word for word (lane B of the levers' wave; the head of
// tools/lib/plan-proof.mjs is how, test/plan-fluid-step.test.js the proof). The engine fills `s`, calls, and carries
// the answer out where the lines were; it keeps every effect, in its order.
//
// The view each lever is handed (the page's step 3, `dev`): 'devNow' is the step's own, the class the old lines called
// gpuClassS and gpuClassNow (the engine makes it once a step, of its GL context's view and the class a call names);
// 'dev' is the engine's view, for a run that reads the two flags alone; 'none' reads no view. Whatever the old lines
// called the class, a lever binds it under one name, beside the flags it reads: `const { isPhone, isTouch, gpuClass } =
// dev;`; where a row decides, the lever hands the view itself to rowOf (test/legacy/plan-fluid-step.mjs keeps the old
// names).
//
// How a line stays the old text: where it read a field of the engine's record (`ctx.gpuHot`), the preamble binds that
// name to `s`, and the field is a plain fact of `s` under its own name. The one change a line may see is the page's:
// a call that reads (a knob, a flag, a child's question) has a name of `s` in its place. Since then the levers' wave 3
// has made the text simpler only where no value of any lever moved (node tools/plan-space.mjs --diff <commit>): the
// class's one name, above, and one row of the three weaker classes (WEAKER_CLASS, below).

export const BASE = 'df5c945';

/**
 * A row: a value that the view's class alone decides, made once. It is a list of pairs, [group, value]; the row's value
 * is the value of the first group that holds, and its last group is 'any', which always holds. The step's groups are
 * classes, each by its name (rowOf, below, reads them).
 *
 * WEAKER_CLASS: whether the class is one of the three weaker ones, desktop_igpu, mobile_mid and mobile_low.
 * heldChildIters, sphereChild and motionGatesNext ask it, each with its own rule of the level and of the frame around
 * it. parentStep names the same three twice and keeps its own words (the levers' wave 3a leaves parentStep as it is).
 */
const WEAKER_CLASS = Object.freeze([
  Object.freeze(['desktop_igpu', true]),
  Object.freeze(['mobile_mid', true]),
  Object.freeze(['mobile_low', true]),
  Object.freeze(['any', false]),
]);

/**
 * The value a row gives the view `dev`. A frame asks it, so it makes nothing; and it reads no bound of the row: past
 * the row's end `row[i]` is undefined, and reading its group throws.
 */
function rowOf(dev, row) {
  for (let i = 0; ; i++) {
    const group = row[i][0];
    if (group === 'any' || group === dev.gpuClass) return row[i][1];
  }
}

/** Two frames of the ball's fluid are one step of it, for a film, up to this long each, in seconds: a step carries a twelfth of a second at most (fluid-sphere-step.js). */
export const FILMED_FRAME_MOST = 1 / 24;

/**
 * The sphere's step under a zoom window that covers it: every how many frames its whole grid steps, with how many
 * pressure turns, over what time and with which advection. A tablet or a touch laptop (tabletTouchS, which the
 * window's step reads too) pays less there.
 * (Not of BASE: `filmed`, a film of the whole ball is kept, "Time + Color" with a time reversal. A film of a starved fluid is dim and
 * slow beside the window's own ink, so nothing is left out of it: the grid sits out one short frame at most, and then steps with
 * home's pressure turns over that frame's time, `waitedS`, and its own.)
 */
export function sphereStep(dev, s, out) {
  const { isPhone, isTouch, gpuClass } = dev;
  const { childCoveredS, sphereChildDeep, forceStep, kItersS, dt, stepOpts, kAdvS, filmed, waitedS } = s, ctx = s;
  const tabletTouchS = !isPhone && (gpuClass === 'tablet_high' || isTouch);
  const tabletSphereCadence = tabletTouchS && childCoveredS;
  const parentStepPeriod = tabletSphereCadence
    ? ((sphereChildDeep || ctx.gpuHot) ? 6 : 4)
    : (sphereChildDeep ? 4 : (childCoveredS ? 2 : 1));
  const runParentSphereStep = !childCoveredS || (filmed ? waitedS > 0 || dt > FILMED_FRAME_MOST : (ctx.stepCount % parentStepPeriod) === 0) || forceStep;
  const parentSphereIters = filmed ? kItersS : (sphereChildDeep || tabletSphereCadence)
    ? Math.min(Number.isFinite(kItersS) ? kItersS : 10, 4)
    : (childCoveredS ? Math.min(Number.isFinite(kItersS) ? kItersS : 10, 6) : kItersS);
  const parentSphereDt = filmed ? dt + waitedS : childCoveredS ? Math.min(1 / 15, dt * parentStepPeriod) : dt;
  const parentAdvS = (tabletSphereCadence || (childCoveredS && ctx.gpuHot)) && !(stepOpts && stepOpts.dyeAdvect) ? 'semilag' : kAdvS;
  out.tabletTouchS = tabletTouchS;
  out.tabletSphereCadence = tabletSphereCadence;
  out.runParentSphereStep = runParentSphereStep;
  out.parentSphereIters = parentSphereIters;
  out.parentSphereDt = parentSphereDt;
  out.parentAdvS = parentAdvS;
  return out;
}

/**
 * The sphere's pressure turns as the knob gives them, where the call names none and the knob holds a number (the
 * engine asks only then): a phone keeps the sphere's own count while the knob is untouched at the flat surfaces'
 * default, and a face of 160 or more takes at most 10 unless the knob is forced. `kItersS` is the count so far (none
 * yet), which stays where the lines assign nothing.
 */
export function sphereKnobIters(dev, s) {
  const { isPhone } = dev;
  const { kd, rawK } = s, ctx = s, sg = s;
  let { kItersS } = s;
      // On phone, fluid.pressureIters defaults to H/E baseIters (10); keep Sphere's native 12 at Tier 0 unless overridden.
      const unchangedPhoneDef = isPhone && kd && !kd.isForced && rawK === kd.def && rawK === ctx.PRESSURE_ITERS;
      if (!unchangedPhoneDef) kItersS = (sg.simFaceRes >= 160 && (!kd || !kd.isForced)) ? Math.min(rawK, 10) : rawK;
  return kItersS;
}

/**
 * The advection the sphere's dye takes as a rule: the call's where it names one; the cheaper one where a face of the
 * dye grid is 768 or more and neither the call nor a forced knob says otherwise; else the knob's.
 */
export function sphereAdvect(dev, s) {
  const { stepOpts, kdAdvS, dyeAdvectKnob } = s, sg = s;
  const advUnforcedS = !(stepOpts && stepOpts.dyeAdvect) && (!kdAdvS || !kdAdvS.isForced);
  const kAdvS = stepOpts && stepOpts.dyeAdvect
    ? stepOpts.dyeAdvect
    : ((advUnforcedS && (sg.dyeFaceRes || 512) >= 768) ? 'semilag' : dyeAdvectKnob);
  return kAdvS;
}

/** How many splats the sphere keeps for its whole grid's next step, in a frame that does not step it. */
export function sphereHeldSplatCap(dev, s) {
  const { tabletSphereCadence } = s;
    const capPending = tabletSphereCadence ? 8 : 16;
  return capPending;
}

/**
 * Whether the sphere's zoom window sits out the frame in which the whole grid steps: deep inside the window, and never
 * while playing or painting (even when the card is hot).
 */
export function sphereChildStagger(dev, s) {
  const { sphereChildDeep, runParentSphereStep, forceStep, playOrPaint, sphereMustStep } = s, ctx = s;
    const staggerSkipChild = sphereChildDeep && runParentSphereStep && ctx.stepCount > 0 && !forceStep && !playOrPaint && !sphereMustStep;
  return staggerSkipChild;
}

/**
 * The sphere's zoom window, in a frame it steps: its pressure turns (4 at the lowest level; a tablet's 5, or 4 in
 * motion or when hot; 6 on a weaker card or at level 1; else 8) and its advection (the cheaper one on any touch
 * device, below full quality, or on a window of 1024).
 */
export function sphereChild(dev, s, out) {
  const { isTouch } = dev;
  const { kItersS, tierNow, tabletTouchS, mAlpha, kAdvS } = s, ctx = s, sphereZoomGL = s;
      const childItersS = Math.min(
        Number.isFinite(kItersS) ? kItersS : 10,
        tierNow >= 2
          ? 4
          : (tabletTouchS
              ? ((ctx.lastShut || mAlpha > 0.25 || ctx.gpuHot) ? 4 : 5)
              : (rowOf(dev, WEAKER_CLASS) || tierNow >= 1 ? 6 : 8)),
      );
      const childAdvectS = (isTouch || tabletTouchS || tierNow >= 1 || sphereZoomGL.dyeRes >= 1024) ? 'semilag' : kAdvS;
  out.childItersS = childItersS;
  out.childAdvectS = childAdvectS;
  return out;
}

/**
 * The gates of motion in the 2D step: whether a fast desk at full quality keeps its whole step in motion
 * (disableTier0Surrogate), and whether this frame is in the half-cadence regime of a fast swipe (swipeSurrogateActive);
 * with the latch of a fast drag (on at 5.5 px a frame, off at 3.8), a rule with memory. The old lines keep the latch on
 * the engine's record, `ctx`: here that record is `out`, which holds the last answer (s.fastTouchDragActive) before the
 * lines run and the new one after, and the engine stores it where it was.
 */
export function motionGatesNext(dev, s, out) {
  const { isPhone, gpuClass } = dev;
  const { playOrPaint, stepOpts, isZooming, gpuHot, tierNow, fluidSwipeSurrogate, surrogateOn, mAlpha } = s;
  const ctx = out;
  ctx.fastTouchDragActive = s.fastTouchDragActive;
  const isTouchOrPhone = !playOrPaint && (isPhone || !!(stepOpts && stepOpts.movingTouch));
  const disableTier0Surrogate = gpuClass === 'desktop_high' && tierNow === 0 && !isTouchOrPhone && !gpuHot;
  // Keep continuous 60 Hz drag advection on desktop_high and tablet_high (iPad) Tier 0; only engage
  // half-cadence 2D swipe surrogate on constrained mobile/iGPU devices or throttled tiers (Tier >= 1).
  const allowHalfCadence2D = isPhone || rowOf(dev, WEAKER_CLASS) || tierNow >= 1;
  const swipeFast = !isZooming && !playOrPaint && !!(stepOpts && stepOpts.swipeFast);
  const hasPx60 = !!(stepOpts && Number.isFinite(stepOpts.px60));
  const px60 = hasPx60 ? stepOpts.px60 : 0;
  const movingTouchNow = !!(stepOpts && stepOpts.movingTouch);
  if (!(movingTouchNow || swipeFast)) {
    ctx.fastTouchDragActive = false;
  } else if (!hasPx60 || px60 >= 5.5) {
    ctx.fastTouchDragActive = true;
  } else if (px60 <= 3.8) {
    ctx.fastTouchDragActive = false;
  }
  const fastTouchDrag = !hasPx60 || ctx.fastTouchDragActive;
  const swipeSurrogateOn = fluidSwipeSurrogate !== false && surrogateOn && !isZooming && !playOrPaint && allowHalfCadence2D;
  const swipeSurrogateActive = swipeSurrogateOn && !disableTier0Surrogate && fastTouchDrag
    && (mAlpha > 0.42 || (swipeFast && mAlpha > 0.18) || (gpuHot && mAlpha > 0.22));
  out.disableTier0Surrogate = disableTier0Surrogate;
  out.swipeSurrogateActive = swipeSurrogateActive;
  return out;
}

/**
 * An argument line of a call (a line that holds one argument and its comma) as a value: the line stands in the plan
 * whole, as the argument of this, which gives it back. A call, not a list, so that a frame allocates nothing.
 */
const argument = (value) => value;

/**
 * The pressure turns of a zoom window that steps in a frame whose whole grid the half-cadence regime holds: 8 at
 * level 1 and 6 at level 2 on the three weaker classes, and else none (the window's own).
 */
export function heldChildIters(dev, s) {
  const { tierNow } = s;
  return argument(
        rowOf(dev, WEAKER_CLASS) && tierNow >= 1 ? (tierNow >= 2 ? 6 : 8) : undefined,
  );
}

/**
 * The 2D step's whole grid: its pressure turns (the call's count or the knob's, then caps by Math.min, by the
 * device, the level, the surface, the chart, the grid's size, the motion and the heat, and last a raise to 16 for a
 * phone's flat rosette), the zoom window's turns (childIters2D), and the advection of the grid's dye and of its
 * window's. A cap that the call or a forced knob overrides goes through capIters; the others do not.
 */
export function parentStep(dev, s, out) {
  const { isPhone, isTouch, gpuClass } = dev;
  const {
    stepOpts, pressureItersKnob, playOrPaint, surrogateOn, disableTier0Surrogate, mAlpha, swipeSurrogateActive, kdIters2D,
    kdAdv2D, tierNow, currentDomain, cuspCount, gpuHot, activeZoomChild, wallCount2D, stepRateKnob, dyeAdvectKnob,
  } = s, ctx = s;
  const kIters = stepOpts && Number.isFinite(stepOpts.pressureIters)
    ? stepOpts.pressureIters
    : pressureItersKnob;
  let pressureIters = Number.isFinite(kIters) && kIters >= 1 ? Math.round(kIters) : ctx.PRESSURE_ITERS;
  const highMotion = !playOrPaint && surrogateOn && !disableTier0Surrogate && mAlpha > 0.35;
  const holdChildPde = !playOrPaint && swipeSurrogateActive && mAlpha > 0.35;
  if (highMotion && !(stepOpts && Number.isFinite(stepOpts.pressureIters))) {
    pressureIters = Math.min(pressureIters, 5);
  }
  const unforcedIters2D = !(stepOpts && Number.isFinite(stepOpts.pressureIters)) && (!kdIters2D || !kdIters2D.isForced);
  const unforcedAdv2D = !(stepOpts && stepOpts.dyeAdvect) && (!kdAdv2D || !kdAdv2D.isForced);
  const capIters = (n) => { if (unforcedIters2D) pressureIters = Math.min(pressureIters, n); };
  if (isPhone) capIters(tierNow >= 2 ? (gpuClass === 'mobile_low' ? 3 : 4) : (tierNow >= 1 ? 5 : 8));
  if ((gpuClass === 'desktop_igpu' || gpuClass === 'mobile_mid' || gpuClass === 'mobile_low')
    && tierNow >= 1 && !(stepOpts && Number.isFinite(stepOpts.pressureIters))) {
    pressureIters = Math.min(pressureIters, tierNow >= 2 ? (gpuClass === 'mobile_low' ? 3 : 4) : (isPhone ? 5 : 6));
  }
  const tabletWideUhpShut = !!(gpuClass === 'tablet_high' && !isPhone && currentDomain.kind === 'H' && ctx.lastRenderChart === 'uhp' && !!ctx.lastShut && (ctx.lastCanvasW * ctx.lastCanvasH) > 1.8e6);
  const tabletTouch = gpuClass === 'tablet_high' || (!isPhone && isTouch);
  if (gpuClass === 'tablet_high') {
    capIters(8);
    if (ctx.lastShut || mAlpha > 0.25 || (currentDomain.kind === 'E' && currentDomain.rosette)) capIters(6);
  }
  if (gpuClass === 'desktop_high' && cuspCount >= 2 && (ctx.SIM_RES >= 224 || ctx.DYE_RES >= 1024)) capIters(10);
  if (gpuClass === 'desktop_high' && currentDomain.kind === 'E' && currentDomain.frieze) capIters(10);
  if (tabletWideUhpShut) capIters(6);
  if (gpuHot) capIters(6);
  if (isPhone && ctx.DYE_RES >= 384 && !!ctx.lastShut) capIters(6);
  if (activeZoomChild && !(stepOpts && Number.isFinite(stepOpts.pressureIters))) {
    const heavyHypChild = cuspCount >= 1 || ctx.lastRenderChart === 'klein' || wallCount2D >= 12;
    pressureIters = Math.min(pressureIters, (isPhone || tabletTouch) ? (heavyHypChild ? 3 : 4) : ((heavyHypChild || ctx.SIM_RES >= 224) ? 6 : 8));
  }
  const childIters2D = Math.min(
    Number.isFinite(kIters) ? kIters : 10,
    (isPhone || tabletTouch || tierNow >= 2)
      ? 4
      : ((gpuClass === 'desktop_igpu' || gpuClass === 'mobile_mid' || gpuClass === 'mobile_low' || tierNow >= 1) ? 6 : 8),
  );
  if (isPhone && currentDomain.kind === 'E' && currentDomain.rosette && ctx.SIM_RES > ctx.BASE_SIM_RES
    && !(stepOpts && Number.isFinite(stepOpts.pressureIters)) && stepRateKnob !== 2 && !highMotion) {
    pressureIters = Math.max(pressureIters, 16);
  }
  const activeMotion1024 = ctx.DYE_RES >= 1024 && (!!ctx.lastShut || mAlpha > 0.05 || highMotion);
  if (activeMotion1024) capIters(tabletTouch ? 6 : 10);
  const forceParentSemilag = highMotion
    || (activeZoomChild && (ctx.DYE_RES >= 512 || isPhone || tabletTouch) && !(stepOpts && stepOpts.dyeAdvect))
    || (unforcedAdv2D && (activeMotion1024 || tabletWideUhpShut || gpuHot || (isPhone && ctx.DYE_RES >= 256 && !!ctx.lastShut)));
  const kAdv = (stepOpts && stepOpts.dyeAdvect) || (forceParentSemilag ? 'semilag' : dyeAdvectKnob);
  const dyeAdvect = kAdv === 'semilag' ? 'semilag' : 'maccormack';
  const forceChildSemilag = highMotion || (unforcedAdv2D && (isPhone || tabletTouch) && (!!ctx.lastShut || mAlpha > 0.25));
  const childBaseAdvect = (stepOpts && stepOpts.dyeAdvect) || (forceChildSemilag ? 'semilag' : dyeAdvectKnob);
  const childDyeAdvect = childBaseAdvect === 'semilag' ? 'semilag' : 'maccormack';
  out.kIters = kIters;
  out.pressureIters = pressureIters;
  out.highMotion = highMotion;
  out.holdChildPde = holdChildPde;
  out.tabletTouch = tabletTouch;
  out.childIters2D = childIters2D;
  out.dyeAdvect = dyeAdvect;
  out.childDyeAdvect = childDyeAdvect;
  return out;
}

/**
 * Whether the splats of this step throw sparks: below level 2, while the sparks' engine is whole. The old line opens
 * the block whose body throws them; here the body says that it runs, and the engine runs it.
 */
export function sparksOn(dev, s) {
  const { tierNow, sparksOk } = s;
  let on = false;
    if (tierNow < 2 && sparksOk) {
      on = true;
    }
  return on;
}

/**
 * The cusps' windows, in a step where they step: their pressure turns (the knob's count, or 6 on a phone and 10
 * elsewhere where it gives none; cut to 4 on touch and 8 elsewhere while none is zoomed into, to 6 or 4 with two or
 * more of them, and to 2 under the hyperbolic zoom window) and their advection (the grid's where one is zoomed into,
 * or on a desk at full quality at rest; else the cheaper one).
 */
export function cuspStep(dev, s, out) {
  const { isPhone, isTouch } = dev;
  const { kIters, anyCuspZoomed, cuspCount, stepOpts, cuspDeferUnderHyp, dyeOnly, highMotion, tierNow, dyeAdvect } = s;
      const baseCuspIters = Number.isFinite(kIters) ? kIters : (isPhone ? 6 : 10);
      const cuspIters = anyCuspZoomed ? baseCuspIters : Math.min(baseCuspIters, isTouch ? 4 : 8);
      let multiCuspIters = (cuspCount >= 2 && !anyCuspZoomed && !(stepOpts && Number.isFinite(stepOpts.pressureIters)))
        ? Math.min(cuspIters, isTouch ? 4 : 6)
        : cuspIters;
      if (cuspDeferUnderHyp) multiCuspIters = Math.min(multiCuspIters, 2);
      const cuspAdvect = dyeOnly ? 'semilag' : ((anyCuspZoomed || (!highMotion && !isTouch && tierNow === 0)) ? dyeAdvect : 'semilag');
  out.multiCuspIters = multiCuspIters;
  out.cuspAdvect = cuspAdvect;
  return out;
}

/**
 * Whether the hyperbolic zoom window sits out this step: never for thermal throttling or swipe surrogates so the
 * visible zoomed child holds display cadence while the parent grid stays throttled.
 */
export function hypChildHalfCadence(dev, s) {
  return false;
}

/**
 * The hyperbolic zoom window's pressure turns, in a frame it steps: 3 when hot, with 12 walls or more, or on touch
 * with cusps or in the Klein chart; else 4 with cusps and 5 without; never more than the zoom windows' own
 * (childIters2D). And whether the surface has 12 walls or more (highWallH), which the window's advection asks too.
 */
export function hypChildIters(dev, s, out) {
  const { isPhone } = dev;
  const { wallCount2D, gpuHot, tabletTouch, cuspCount, childIters2D } = s, ctx = s;
        const highWallH = wallCount2D >= 12;
        const hypIters = (gpuHot || highWallH || ((isPhone || tabletTouch) && (cuspCount >= 1 || ctx.lastRenderChart === 'klein')))
          ? Math.min(childIters2D, 3)
          : Math.min(childIters2D, cuspCount >= 1 ? 4 : 5);
  out.highWallH = highWallH;
  out.hypIters = hypIters;
  return out;
}

/**
 * The hyperbolic zoom window's advection, in a frame it steps: the cheaper one with the dye alone, in fast motion,
 * with 12 walls or more, below full quality, on touch (always while the window makes eddies of its own, else with the
 * shutter open or in motion), or on a window of 1536 with eddies of its own; else the zoom windows' own
 * (childDyeAdvect). The line is one argument of the window's step.
 */
export function hypChildAdvect(dev, s) {
  const { isTouch } = dev;
  const { dyeOnly, highMotion, highWallH, tierNow, mAlpha, childDyeAdvect } = s, ctx = s, hypZoomGL = s;
  return argument(
          (dyeOnly || highMotion || highWallH || tierNow >= 1 || (isTouch && (ctx.multiscale || !!ctx.lastShut || mAlpha > 0.10)) || (ctx.multiscale && hypZoomGL.dyeRes >= 1536)) ? 'semilag' : childDyeAdvect,
  );
}

/**
 * The flat zoom window's advection, in a frame it steps: the cheaper one with the dye alone, in fast motion, on any
 * touch device or below full quality; else the zoom windows' own (childDyeAdvect). The line is one argument of the
 * window's step.
 */
export function flatChildAdvect(dev, s) {
  const { isTouch } = dev;
  const { dyeOnly, highMotion, tierNow, childDyeAdvect } = s;
  return argument(
          (dyeOnly || highMotion || isTouch || tierNow >= 1) ? 'semilag' : childDyeAdvect,
  );
}

export const LEVERS = Object.freeze({
  sphereStep: {
    from: 'src/fluid-gl-step.js:593,614-623',
    dev: 'devNow',
    when: 'frame',
    reads: ['childCoveredS', 'sphereChildDeep', 'forceStep', 'kItersS', 'dt', 'stepOpts', 'stepOpts.dyeAdvect', 'kAdvS', 'gpuHot', 'stepCount', 'filmed', 'waitedS'],
    edges: {
      childCoveredS: [false, true],
      sphereChildDeep: [false, true],
      forceStep: [false, true],
      kItersS: [undefined, 3, 4, 5, 6, 7, 14],
      dt: [1 / 240, 1 / 60, 1 / 20],
      stepOpts: [null, {}, { dyeAdvect: 'semilag' }],
      kAdvS: ['maccormack', 'semilag', undefined],
      gpuHot: [false, true],
      stepCount: [0, 1, 2, 3, 4, 5, 6, 7],
      filmed: [false], waitedS: [0],       // (not of BASE: the cells with a film have a test of their own, test/plan-fluid-step.test.js)
    },
    odd: 'the period 1 (617) is chosen only where the window does not cover the sphere, and there neither the test of 618 nor the time step of 622 reads it; and the 10 that stands for a pressure count the knob did not give (620, 621) is under a cap of 4 or 6 wherever it stands: neither decides anything. The reader: a phone is no tabletTouchS, so under a covering window it steps the whole grid every 2nd frame with 6 turns where an iPad steps it every 4th with 4 (in the 2D step the phone is the weaker device)',
  },
  sphereKnobIters: {
    from: 'src/fluid-gl-step.js:599-601',
    dev: 'dev',
    when: 'frame',
    reads: ['kd', 'kd.isForced', 'kd.def', 'rawK', 'kItersS', 'PRESSURE_ITERS', 'simFaceRes'],
    edges: {
      kd: [undefined, { isForced: false, def: 10 }, { isForced: true, def: 10 }, { isForced: false, def: 14 }, { isForced: true, def: 14 }],
      rawK: [4, 9, 10, 11, 14],
      kItersS: [undefined],
      PRESSURE_ITERS: [10, 14],
      simFaceRes: [159, 160, 161],
    },
    odd: 'the reader: a way round one knob that two geometries share with different defaults, by asking the knob table every step; the comment says the sphere keeps "its native 12", which is the sphere engine\'s count and not a number of these lines',
  },
  sphereAdvect: {
    from: 'src/fluid-gl-step.js:605-608',
    dev: 'none',
    when: 'frame',
    reads: ['stepOpts', 'stepOpts.dyeAdvect', 'kdAdvS', 'kdAdvS.isForced', 'dyeFaceRes', 'dyeAdvectKnob'],
    edges: {
      stepOpts: [null, {}, { dyeAdvect: 'semilag' }, { dyeAdvect: 'maccormack' }],
      kdAdvS: [undefined, { isForced: false }, { isForced: true }],
      dyeFaceRes: [undefined, 0, 767, 768, 769],
      dyeAdvectKnob: ['maccormack', 'semilag', undefined],
    },
    odd: 'the 512 that stands for a face the sphere does not say (608) is under 768, as 511 and 513 are, and so is a face of 0: a sphere with no dye size is never the cheaper advection by its size, so neither the 512 nor `||` against `??` decides anything. The reader: by the grid\'s size, which the device class chose upstream; a device decision at one remove',
  },
  sphereHeldSplatCap: {
    from: 'src/fluid-gl-step.js:667',
    dev: 'none',
    when: 'frame',
    reads: ['tabletSphereCadence'],
    edges: { tabletSphereCadence: [false, true] },
    odd: '',
  },
  sphereChildStagger: {
    from: 'src/fluid-gl-step.js:693',
    dev: 'none',
    when: 'frame',
    reads: ['sphereChildDeep', 'runParentSphereStep', 'forceStep', 'playOrPaint', 'sphereMustStep', 'stepCount'],
    edges: {
      sphereChildDeep: [false, true],
      runParentSphereStep: [false, true],
      forceStep: [false, true],
      playOrPaint: [false, true],
      sphereMustStep: [false, true],
      stepCount: [0, 1, 2],
    },
    odd: 'Play and Paint keep the zoomed sphere child stepping even when gpuHot is true (n-1211-203052)',
  },
  sphereChild: {
    from: 'src/fluid-gl-step.js:699-707',
    dev: 'devNow',
    when: 'frame',
    reads: ['kItersS', 'tierNow', 'tabletTouchS', 'mAlpha', 'kAdvS', 'lastShut', 'gpuHot', 'dyeRes'],
    edges: {
      kItersS: [undefined, 3, 5, 7, 14],
      tierNow: [0, 1, 2, 3],
      tabletTouchS: [false, true],
      mAlpha: [0, 0.24, 0.25, 0.26, 1],
      kAdvS: ['maccormack', 'semilag', undefined],
      lastShut: [null, false, { taps: 4, open: 1 }],
      gpuHot: [false, true],
      dyeRes: [undefined, 1023, 1024, 1025],
    },
    odd: 'the 10 that stands for a pressure count the knob did not give (700) is under a cap of 8 at most: it decides nothing. The reader: a phone (mobile_mid) gets 6 turns here, more than a tablet\'s 5 or 4; tabletTouchS adds nothing to isTouch in 707 on the devices the detector makes (a step\'s own class can make a desk tablet_high); and 707 overrides an advection that the knob or the call forced',
  },
  motionGatesNext: {
    from: 'src/fluid-gl-step.js:745,748-766',
    dev: 'devNow',
    when: 'frame',
    reads: ['playOrPaint', 'stepOpts', 'stepOpts.movingTouch', 'stepOpts.swipeFast', 'stepOpts.px60', 'isZooming', 'gpuHot', 'tierNow', 'fluidSwipeSurrogate', 'surrogateOn', 'mAlpha', 'fastTouchDragActive'],
    edges: {
      playOrPaint: [false, true],
      // (none, and every record of the three fields the lines read: no finger or a moving one, no swipe or a fast
      // one, and no px60 or one on each side of the latch's two numbers)
      stepOpts: [null, ...[false, true].flatMap((movingTouch) => [false, true].flatMap((swipeFast) =>
        [undefined, 3.7, 3.8, 3.9, 4.5, 5.4, 5.5, 5.6].map((px60) => ({ movingTouch, swipeFast, px60 }))))],
      isZooming: [false, true],
      gpuHot: [false, true],
      tierNow: [0, 1, 2, 3],
      fluidSwipeSurrogate: [true, false],
      surrogateOn: [false, true],
      mAlpha: [0, 0.17, 0.18, 0.19, 0.21, 0.22, 0.23, 0.41, 0.42, 0.43, 1],
      fastTouchDragActive: [false, true],
    },
    odd: 'the 0 that px60 takes without one (754) is never read: where hasPx60 is false the latch\'s test is true by !hasPx60 first. The reader: isTouchOrPhone is misnamed (isTouch is not in it: a phone, or a finger moving, while nothing plays or paints); !disableTier0Surrogate cannot change swipeSurrogateActive (allowHalfCadence2D already shuts out a cool desktop_high at level 0, and playing or painting shuts the regime); the gpuHot arm of 766 is reached only on tablet_high at level 1 or a level set by hand (gpuHot is never true on the classes allowHalfCadence2D lets in at level 0); and the governor locks desktop_high at level 0, so tierNow === 0 in 748 speaks only under a level set by hand',
  },
  heldChildIters: {
    from: 'src/fluid-gl-step.js:780',
    dev: 'devNow',
    when: 'frame',
    reads: ['tierNow'],
    edges: { tierNow: [0, 1, 2, 3] },
    odd: 'the reader: it contradicts the zoom window\'s turns of a whole step (830-835, parentStep\'s childIters2D), where the same classes and levels get 6 and 4, and a phone or a tablet 4; here they get 8 and 6, or the window\'s own. The governor never puts desktop_igpu below level 1, so its test of the level speaks only under a level set by hand or with the governor off',
  },
  parentStep: {
    from: 'src/fluid-gl-step.js:792-800,803-810,815-849',
    dev: 'devNow',
    when: 'frame',
    reads: [
      'stepOpts', 'stepOpts.pressureIters', 'stepOpts.dyeAdvect', 'pressureItersKnob', 'PRESSURE_ITERS', 'playOrPaint', 'surrogateOn',
      'disableTier0Surrogate', 'mAlpha', 'swipeSurrogateActive', 'kdIters2D', 'kdIters2D.isForced', 'kdAdv2D', 'kdAdv2D.isForced',
      'tierNow', 'currentDomain', 'currentDomain.kind', 'currentDomain.rosette', 'currentDomain.frieze', 'lastRenderChart',
      'lastShut', 'lastCanvasW', 'lastCanvasH', 'cuspCount', 'SIM_RES', 'DYE_RES', 'gpuHot', 'activeZoomChild', 'wallCount2D',
      'BASE_SIM_RES', 'stepRateKnob', 'dyeAdvectKnob',
    ],
    edges: {
      stepOpts: [null, {}, { pressureIters: 3 }, { pressureIters: 12 }, { dyeAdvect: 'semilag' }, { dyeAdvect: 'maccormack' }, { dyeAdvect: '' }, { pressureIters: 3, dyeAdvect: 'semilag' }],
      pressureItersKnob: [undefined, 0.5, 1, 1.5, 4, 6, 10, 14],
      PRESSURE_ITERS: [10, 14],
      playOrPaint: [false, true],
      surrogateOn: [false, true],
      disableTier0Surrogate: [false, true],
      mAlpha: [0, 0.04, 0.05, 0.06, 0.24, 0.25, 0.26, 0.34, 0.35, 0.36, 1],
      swipeSurrogateActive: [false, true],
      kdIters2D: [undefined, { isForced: false }, { isForced: true }],
      kdAdv2D: [undefined, { isForced: false }, { isForced: true }],
      tierNow: [0, 1, 2, 3],
      currentDomain: [{ kind: 'H' }, { kind: 'H', rosette: true, frieze: true }, { kind: 'E' }, { kind: 'E', rosette: true }, { kind: 'E', frieze: true }],
      lastRenderChart: ['uhp', 'klein', 'disc'],
      lastShut: [null, false, { taps: 4, open: 1 }],
      lastCanvasW: [1799, 1800, 1801],
      lastCanvasH: [1000],
      cuspCount: [0, 1, 2],
      SIM_RES: [128, 160, 223, 224, 225],
      DYE_RES: [255, 256, 257, 383, 384, 385, 511, 512, 513, 1023, 1024, 1025],
      gpuHot: [false, true],
      activeZoomChild: [false, true],
      wallCount2D: [0, 11, 12, 13],
      BASE_SIM_RES: [128, 160],
      stepRateKnob: [1, 2],
      dyeAdvectKnob: ['maccormack', 'semilag', undefined],
    },
    odd: 'the 10 that stands for a pressure count the call and the knob did not give (831) is under a cap of 8 at most; capIters(6) of 823 adds nothing under 6: 819 has capped a tablet_high at 6 whenever the shutter is open, which tabletWideUhpShut asks too; and 806\'s 3 for a mobile_low phone at level 2 decides nothing: wherever capIters lets it through, the call names no count, and 809 caps that phone at 3 itself. The reader: 836-839 raises a phone\'s flat rosette to 16 turns after the caps above had cut the phone to 8, 6, 5 or 4 (at level 1 the governor asked 6), more than its default of 10, the one place the step raises a count; 807-810 repeat 806 for a phone number for number and override a forced knob, which capIters does not; !isPhone in 815 says nothing on the devices the classifier makes (no phone is tablet_high); 815 is one pinned case (an iPad, the half-plane, the shutter open, over 1.8 million pixels); the iPad\'s caps of 817-820 go by tablet_high alone, not by tabletTouch; (isPhone || tabletTouch) is isTouch on those devices; childIters2D\'s 6 and 8 reach the flat window only (the hyperbolic one is cut to 5 or less); three meanings of "he fixed this value" in one run: the call and a forced knob (capIters, 844, 847), the call alone (798, 808, 826, 837, 843), neither (highMotion at 842)',
  },
  sparksOn: {
    from: 'src/fluid-gl-step.js:884',
    dev: 'none',
    when: 'frame',
    reads: ['tierNow', 'sparksOk'],
    edges: { tierNow: [0, 1, 2, 3], sparksOk: [false, true] },
    odd: 'the reader: the same choice by the level is made again further down the step (1060-1061, where the sparks are stepped or let go on the lines that choose, so they stay in the engine), in fluid-loop.js (740, 830), and in fluid-gl.js by mobile_low (1144)',
  },
  cuspStep: {
    from: 'src/fluid-gl-step.js:1065-1071',
    dev: 'dev',
    when: 'frame',
    reads: ['kIters', 'anyCuspZoomed', 'cuspCount', 'stepOpts', 'stepOpts.pressureIters', 'cuspDeferUnderHyp', 'dyeOnly', 'highMotion', 'tierNow', 'dyeAdvect'],
    edges: {
      kIters: [undefined, 1, 3, 5, 7, 9, 14],
      anyCuspZoomed: [false, true],
      cuspCount: [1, 2, 3],
      stepOpts: [null, {}, { pressureIters: 5 }],
      cuspDeferUnderHyp: [false, true],
      dyeOnly: [false, true],
      highMotion: [false, true],
      tierNow: [0, 1, 2, 3],
      dyeAdvect: ['maccormack', 'semilag'],
    },
    odd: 'the touch arm of 1068 can only lower a count under 4, never raise one past it: 1066 has cut a touch device to 4 where no cusp is zoomed into, which 1067 asks too. The reader: the fallback (isPhone ? 6 : 10) is dead once the loop has defined the knob (fluid-loop.js 320); and the windows take the raw knob, not the grid\'s capped count, so a zoomed cusp runs 14 or 10 turns on a device whose grid was cut to 4',
  },
  hypChildHalfCadence: {
    from: 'src/fluid-gl-step.js:1102-1104',
    dev: 'none',
    when: 'frame',
    reads: [],
    edges: {},
    odd: 'visible zoomed hyperbolic child always steps at display cadence without hot/swipe half-cadence skips (n-1211-203052)',
  },
  hypChildIters: {
    from: 'src/fluid-gl-step.js:1110-1113',
    dev: 'dev',
    when: 'frame',
    reads: ['wallCount2D', 'gpuHot', 'tabletTouch', 'cuspCount', 'lastRenderChart', 'childIters2D'],
    edges: {
      wallCount2D: [0, 11, 12, 13],
      gpuHot: [false, true],
      tabletTouch: [false, true],
      cuspCount: [0, 1, 2],
      lastRenderChart: ['klein', 'uhp', 'disc'],
      childIters2D: [1, 2, 3, 4, 5, 6, 8],
    },
    odd: 'the reader: the test of 1111 says heavyHypChild of 827 again in other words; (isPhone || tabletTouch) is isTouch on the devices the detector makes; and childIters2D\'s 6 and 8 never reach this window, which is cut to 5 or less here',
  },
  hypChildAdvect: {
    from: 'src/fluid-gl-step.js:1116',
    dev: 'dev',
    when: 'frame',
    reads: ['dyeOnly', 'highMotion', 'highWallH', 'tierNow', 'mAlpha', 'childDyeAdvect', 'multiscale', 'lastShut', 'dyeRes'],
    edges: {
      dyeOnly: [false, true],
      highMotion: [false, true],
      highWallH: [false, true],
      tierNow: [0, 1, 2, 3],
      mAlpha: [0, 0.09, 0.10, 0.11, 1],
      childDyeAdvect: ['maccormack', 'semilag'],
      multiscale: [false, true],
      lastShut: [null, false, { taps: 4, open: 1 }],
      dyeRes: [1535, 1536, 1537],
    },
    odd: 'the reader: it overrides an advection that the knob or the call forced, which 847 took care to honour; multiscale is on by default, so on touch the answer is the cheaper one whatever else holds',
  },
  flatChildAdvect: {
    from: 'src/fluid-gl-step.js:1134',
    dev: 'dev',
    when: 'frame',
    reads: ['dyeOnly', 'highMotion', 'tierNow', 'childDyeAdvect'],
    edges: {
      dyeOnly: [false, true],
      highMotion: [false, true],
      tierNow: [0, 1, 2, 3],
      childDyeAdvect: ['maccormack', 'semilag'],
    },
    odd: 'the reader: it overrides a forced advection too; and on any touch device it gives the cheaper one whatever else holds, so the device arm of forceChildSemilag (847) decides nothing for this window',
  },
});
