// plan-fluid-step.mjs — the old lines of src/plan-fluid-step.js's levers, as they stood in src/fluid-gl-step.js at
// df5c945 (lane B of the levers' wave).
//
// Each block between `//<<<` and `//>>>` was cut from git by `node tools/lib/plan-proof.mjs cut <file>:<lines>` and is
// never edited: test/plan-fluid-step.test.js sets it against git's lines byte for byte. Around a block stands only what
// makes it a function of the names its lines left free: one parameter, destructured; a `let` for a name the lines
// assign; the return. Loading this file does nothing.

/** The sphere's step under a covering zoom window: its cadence, its pressure turns, its time step, its advection. */
export function sphereStep({ isPhone, gpuClassS, isTouch, childCoveredS, sphereChildDeep, ctx, forceStep, kItersS, dt, stepOpts, kAdvS }) {
  //<<< src/fluid-gl-step.js:593
  const tabletTouchS = !isPhone && (gpuClassS === 'tablet_high' || isTouch);
  //>>>
  //<<< src/fluid-gl-step.js:614-623
  const tabletSphereCadence = tabletTouchS && childCoveredS;
  const parentStepPeriod = tabletSphereCadence
    ? ((sphereChildDeep || ctx.gpuHot) ? 6 : 4)
    : (sphereChildDeep ? 4 : (childCoveredS ? 2 : 1));
  const runParentSphereStep = !childCoveredS || (ctx.stepCount % parentStepPeriod) === 0 || forceStep;
  const parentSphereIters = (sphereChildDeep || tabletSphereCadence)
    ? Math.min(Number.isFinite(kItersS) ? kItersS : 10, 4)
    : (childCoveredS ? Math.min(Number.isFinite(kItersS) ? kItersS : 10, 6) : kItersS);
  const parentSphereDt = childCoveredS ? Math.min(1 / 15, dt * parentStepPeriod) : dt;
  const parentAdvS = (tabletSphereCadence || (childCoveredS && ctx.gpuHot)) && !(stepOpts && stepOpts.dyeAdvect) ? 'semilag' : kAdvS;
  //>>>
  return { tabletTouchS, tabletSphereCadence, runParentSphereStep, parentSphereIters, parentSphereDt, parentAdvS };
}

/** The sphere's pressure turns from the knob, where the call names none and the knob holds a number. */
export function sphereKnobIters({ isPhone, kd, rawK, ctx, kItersS, sg }) {
  //<<< src/fluid-gl-step.js:599-601
      // On phone, fluid.pressureIters defaults to H/E baseIters (10); keep Sphere's native 12 at Tier 0 unless overridden.
      const unchangedPhoneDef = isPhone && kd && !kd.isForced && rawK === kd.def && rawK === ctx.PRESSURE_ITERS;
      if (!unchangedPhoneDef) kItersS = (sg.simFaceRes >= 160 && (!kd || !kd.isForced)) ? Math.min(rawK, 10) : rawK;
  //>>>
  return kItersS;
}

/** The advection the sphere's dye takes as a rule. The old lines ask the knob: `ctx.readKnob` is the cell's. */
export function sphereAdvect({ stepOpts, kdAdvS, sg, ctx }) {
  //<<< src/fluid-gl-step.js:605-608
  const advUnforcedS = !(stepOpts && stepOpts.dyeAdvect) && (!kdAdvS || !kdAdvS.isForced);
  const kAdvS = stepOpts && stepOpts.dyeAdvect
    ? stepOpts.dyeAdvect
    : ((advUnforcedS && (sg.dyeFaceRes || 512) >= 768) ? 'semilag' : ctx.readKnob('fluid.dyeAdvect'));
  //>>>
  return kAdvS;
}

/** Whether the sphere's zoom window sits out the frame in which the whole grid steps. */
export function sphereChildStagger({ sphereChildDeep, runParentSphereStep, ctx, forceStep, playOrPaint, sphereMustStep }) {
  //<<< src/fluid-gl-step.js:693
    const staggerSkipChild = sphereChildDeep && runParentSphereStep && ctx.stepCount > 0 && !forceStep && !(playOrPaint && !ctx.gpuHot) && !sphereMustStep;
  //>>>
  return staggerSkipChild;
}

/** The sphere's zoom window, in a frame it steps: its pressure turns and its advection. */
export function sphereChild({ kItersS, tierNow, tabletTouchS, ctx, mAlpha, gpuClassS, isTouch, sphereZoomGL, kAdvS }) {
  //<<< src/fluid-gl-step.js:699-707
      const childItersS = Math.min(
        Number.isFinite(kItersS) ? kItersS : 10,
        tierNow >= 2
          ? 4
          : (tabletTouchS
              ? ((ctx.lastShut || mAlpha > 0.25 || ctx.gpuHot) ? 4 : 5)
              : (gpuClassS === 'desktop_igpu' || gpuClassS === 'mobile_mid' || gpuClassS === 'mobile_low' || tierNow >= 1 ? 6 : 8)),
      );
      const childAdvectS = (isTouch || tabletTouchS || tierNow >= 1 || sphereZoomGL.dyeRes >= 1024) ? 'semilag' : kAdvS;
  //>>>
  return { childItersS, childAdvectS };
}

/**
 * The gates of motion in the 2D step, and the latch of a fast drag. `ctx` is a record that holds the latch's last
 * answer (the cell's), and `flag` answers as the engine's flags do; the new latch is what `ctx` holds after the lines.
 */
export function motionGatesNext({ playOrPaint, isPhone, stepOpts, gpuClassNow, tierNow, gpuHot, isZooming, ctx, flag, surrogateOn, mAlpha }) {
  //<<< src/fluid-gl-step.js:745
  const isTouchOrPhone = !playOrPaint && (isPhone || !!(stepOpts && stepOpts.movingTouch));
  //>>>
  //<<< src/fluid-gl-step.js:748-766
  const disableTier0Surrogate = gpuClassNow === 'desktop_high' && tierNow === 0 && !isTouchOrPhone && !gpuHot;
  // Keep continuous 60 Hz drag advection on desktop_high and tablet_high (iPad) Tier 0; only engage
  // half-cadence 2D swipe surrogate on constrained mobile/iGPU devices or throttled tiers (Tier >= 1).
  const allowHalfCadence2D = isPhone || gpuClassNow === 'mobile_mid' || gpuClassNow === 'mobile_low' || gpuClassNow === 'desktop_igpu' || tierNow >= 1;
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
  const swipeSurrogateOn = flag('fluid.swipeSurrogate') !== false && surrogateOn && !isZooming && !playOrPaint && allowHalfCadence2D;
  const swipeSurrogateActive = swipeSurrogateOn && !disableTier0Surrogate && fastTouchDrag
    && (mAlpha > 0.42 || (swipeFast && mAlpha > 0.18) || (gpuHot && mAlpha > 0.22));
  //>>>
  return { disableTier0Surrogate, swipeSurrogateActive, fastTouchDragActive: ctx.fastTouchDragActive };
}

/** The turns of a zoom window that steps while its parent is held: an argument line, as the one item of a list. */
export function heldChildIters({ gpuClassNow, tierNow }) {
  const iters = [
  //<<< src/fluid-gl-step.js:780
        (gpuClassNow === 'desktop_igpu' || gpuClassNow === 'mobile_mid' || gpuClassNow === 'mobile_low') && tierNow >= 1 ? (tierNow >= 2 ? 6 : 8) : undefined,
  //>>>
  ][0];
  return iters;
}

/**
 * The 2D step's whole grid: its pressure turns, its zoom window's, and the two advections. Between the blocks the
 * engine reads the knob table (801-802) and the cusps, the walls and the windows (811-814): here those are the cell's.
 */
export function parentStep({
  stepOpts, ctx, playOrPaint, surrogateOn, disableTier0Surrogate, mAlpha, swipeSurrogateActive, kdIters2D, kdAdv2D, isPhone,
  tierNow, gpuClassNow, currentDomain, isTouch, cuspCount, gpuHot, activeZoomChild, wallCount2D,
}) {
  //<<< src/fluid-gl-step.js:792-800
  const kIters = stepOpts && Number.isFinite(stepOpts.pressureIters)
    ? stepOpts.pressureIters
    : ctx.readKnob('fluid.pressureIters');
  let pressureIters = Number.isFinite(kIters) && kIters >= 1 ? Math.round(kIters) : ctx.PRESSURE_ITERS;
  const highMotion = !playOrPaint && surrogateOn && !disableTier0Surrogate && mAlpha > 0.35;
  const holdChildPde = !playOrPaint && swipeSurrogateActive && mAlpha > 0.35;
  if (highMotion && !(stepOpts && Number.isFinite(stepOpts.pressureIters))) {
    pressureIters = Math.min(pressureIters, 5);
  }
  //>>>
  //<<< src/fluid-gl-step.js:803-810
  const unforcedIters2D = !(stepOpts && Number.isFinite(stepOpts.pressureIters)) && (!kdIters2D || !kdIters2D.isForced);
  const unforcedAdv2D = !(stepOpts && stepOpts.dyeAdvect) && (!kdAdv2D || !kdAdv2D.isForced);
  const capIters = (n) => { if (unforcedIters2D) pressureIters = Math.min(pressureIters, n); };
  if (isPhone) capIters(tierNow >= 2 ? (gpuClassNow === 'mobile_low' ? 3 : 4) : (tierNow >= 1 ? 5 : 8));
  if ((gpuClassNow === 'desktop_igpu' || gpuClassNow === 'mobile_mid' || gpuClassNow === 'mobile_low')
    && tierNow >= 1 && !(stepOpts && Number.isFinite(stepOpts.pressureIters))) {
    pressureIters = Math.min(pressureIters, tierNow >= 2 ? (gpuClassNow === 'mobile_low' ? 3 : 4) : (isPhone ? 5 : 6));
  }
  //>>>
  //<<< src/fluid-gl-step.js:815-849
  const tabletWideUhpShut = !!(gpuClassNow === 'tablet_high' && !isPhone && currentDomain.kind === 'H' && ctx.lastRenderChart === 'uhp' && !!ctx.lastShut && (ctx.lastCanvasW * ctx.lastCanvasH) > 1.8e6);
  const tabletTouch = gpuClassNow === 'tablet_high' || (!isPhone && isTouch);
  if (gpuClassNow === 'tablet_high') {
    capIters(8);
    if (ctx.lastShut || mAlpha > 0.25 || (currentDomain.kind === 'E' && currentDomain.rosette)) capIters(6);
  }
  if (gpuClassNow === 'desktop_high' && cuspCount >= 2 && (ctx.SIM_RES >= 224 || ctx.DYE_RES >= 1024)) capIters(10);
  if (gpuClassNow === 'desktop_high' && currentDomain.kind === 'E' && currentDomain.frieze) capIters(10);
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
      : ((gpuClassNow === 'desktop_igpu' || gpuClassNow === 'mobile_mid' || gpuClassNow === 'mobile_low' || tierNow >= 1) ? 6 : 8),
  );
  if (isPhone && currentDomain.kind === 'E' && currentDomain.rosette && ctx.SIM_RES > ctx.BASE_SIM_RES
    && !(stepOpts && Number.isFinite(stepOpts.pressureIters)) && ctx.readKnob('fluid.stepRate') !== 2 && !highMotion) {
    pressureIters = Math.max(pressureIters, 16);
  }
  const activeMotion1024 = ctx.DYE_RES >= 1024 && (!!ctx.lastShut || mAlpha > 0.05 || highMotion);
  if (activeMotion1024) capIters(tabletTouch ? 6 : 10);
  const forceParentSemilag = highMotion
    || (activeZoomChild && (ctx.DYE_RES >= 512 || isPhone || tabletTouch) && !(stepOpts && stepOpts.dyeAdvect))
    || (unforcedAdv2D && (activeMotion1024 || tabletWideUhpShut || gpuHot || (isPhone && ctx.DYE_RES >= 256 && !!ctx.lastShut)));
  const kAdv = (stepOpts && stepOpts.dyeAdvect) || (forceParentSemilag ? 'semilag' : ctx.readKnob('fluid.dyeAdvect'));
  const dyeAdvect = kAdv === 'semilag' ? 'semilag' : 'maccormack';
  const forceChildSemilag = highMotion || (unforcedAdv2D && (isPhone || tabletTouch) && (!!ctx.lastShut || mAlpha > 0.25));
  const childBaseAdvect = (stepOpts && stepOpts.dyeAdvect) || (forceChildSemilag ? 'semilag' : ctx.readKnob('fluid.dyeAdvect'));
  const childDyeAdvect = childBaseAdvect === 'semilag' ? 'semilag' : 'maccormack';
  //>>>
  return { kIters, pressureIters, highMotion, holdChildPde, tabletTouch, childIters2D, dyeAdvect, childDyeAdvect };
}

/**
 * Whether the splats of this step throw sparks. The line opens the block whose body throws them: the line after it
 * here closes it, and says that the body ran. `sparks.isOk()` is the cell's.
 */
export function sparksOn({ tierNow, sparks }) {
  let on = false;
  //<<< src/fluid-gl-step.js:884
    if (tierNow < 2 && sparks.isOk()) {
  //>>>
      on = true;
    }
  return on;
}

/** The cusps' windows, in a step where they step: their pressure turns and their advection. */
export function cuspStep({ kIters, isPhone, anyCuspZoomed, isTouch, cuspCount, stepOpts, cuspDeferUnderHyp, dyeOnly, highMotion, tierNow, dyeAdvect }) {
  //<<< src/fluid-gl-step.js:1065-1071
      const baseCuspIters = Number.isFinite(kIters) ? kIters : (isPhone ? 6 : 10);
      const cuspIters = anyCuspZoomed ? baseCuspIters : Math.min(baseCuspIters, isTouch ? 4 : 8);
      let multiCuspIters = (cuspCount >= 2 && !anyCuspZoomed && !(stepOpts && Number.isFinite(stepOpts.pressureIters)))
        ? Math.min(cuspIters, isTouch ? 4 : 6)
        : cuspIters;
      if (cuspDeferUnderHyp) multiCuspIters = Math.min(multiCuspIters, 2);
      const cuspAdvect = dyeOnly ? 'semilag' : ((anyCuspZoomed || (!highMotion && !isTouch && tierNow === 0)) ? dyeAdvect : 'semilag');
  //>>>
  return { multiCuspIters, cuspAdvect };
}

/** Whether the hyperbolic zoom window sits out this step. */
export function hypChildHalfCadence({ gpuHot, playOrPaint, mAlpha, ctx, hypMustStep, swipeSurrogateActive }) {
  //<<< src/fluid-gl-step.js:1102-1104
      const hypHotMotion = gpuHot && !playOrPaint && (mAlpha > 0.15 || !!ctx.lastShut);
      const hypSkipHotStep = (hypHotMotion && !hypMustStep && (ctx.stepCount & 1) === 1)
        || (swipeSurrogateActive && !playOrPaint);
  //>>>
  return hypSkipHotStep;
}

/** The hyperbolic zoom window's pressure turns, in a frame it steps; and whether the surface has 12 walls or more. */
export function hypChildIters({ wallCount2D, gpuHot, isPhone, tabletTouch, cuspCount, ctx, childIters2D }) {
  //<<< src/fluid-gl-step.js:1110-1113
        const highWallH = wallCount2D >= 12;
        const hypIters = (gpuHot || highWallH || ((isPhone || tabletTouch) && (cuspCount >= 1 || ctx.lastRenderChart === 'klein')))
          ? Math.min(childIters2D, 3)
          : Math.min(childIters2D, cuspCount >= 1 ? 4 : 5);
  //>>>
  return { highWallH, hypIters };
}

/** The hyperbolic zoom window's advection: an argument line of its step, as the one item of a list. */
export function hypChildAdvect({ dyeOnly, highMotion, highWallH, tierNow, isTouch, ctx, mAlpha, hypZoomGL, childDyeAdvect }) {
  const advect = [
  //<<< src/fluid-gl-step.js:1116
          (dyeOnly || highMotion || highWallH || tierNow >= 1 || (isTouch && (ctx.multiscale || !!ctx.lastShut || mAlpha > 0.10)) || (ctx.multiscale && hypZoomGL.dyeRes >= 1536)) ? 'semilag' : childDyeAdvect,
  //>>>
  ][0];
  return advect;
}

/** The flat zoom window's advection: an argument line of its step, as the one item of a list. */
export function flatChildAdvect({ dyeOnly, highMotion, isTouch, tierNow, childDyeAdvect }) {
  const advect = [
  //<<< src/fluid-gl-step.js:1134
          (dyeOnly || highMotion || isTouch || tierNow >= 1) ? 'semilag' : childDyeAdvect,
  //>>>
  ][0];
  return advect;
}
