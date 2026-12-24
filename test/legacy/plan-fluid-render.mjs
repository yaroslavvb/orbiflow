// plan-fluid-render.mjs — the old lines of src/plan-fluid-render.js's levers, as they stand in src/fluid-gl-render.js
// at df5c945 (BASE).
//
// Each block between `//<<<` and `//>>>` was cut from git by `node tools/lib/plan-proof.mjs cut <file>:<lines>` and is
// never edited: test/plan-fluid-render.test.js sets it against git's lines byte for byte. Around a block stands only
// what makes it a function of the names its lines left free: one parameter, destructured; a `let` for a name the lines
// assign; the return. The test's `free` fills the parameter from a cell as the engine did: `ctx` and `frame` are
// records of the fields the lines read, and where a line's decision is a part of a call (a window made, a uniform
// set), the call is a stand-in that hands back what the part gave.
//
// Loaded by node's test runner as a file of test/: it does nothing when loaded.

/** The cheap glow (isFastBloom): the frame's class, the engine's phone flag. */
export function bloomFast({ ctx, frame, childActive }) {
  //<<< src/fluid-gl-render.js:438-439
  return (ctx.isPhone && (frame.tierR >= 1 || frame.mAlphaR > 0.25))
    || (frame.gpuClassNow === 'tablet_high' && (childActive || frame.shut || frame.mAlphaR > 0.20 || (frame.mAlphaR > 0.35 && frame.wPx * frame.hPx > 2.0e6)));
  //>>>
}

/** A cold fine window put off (shouldDeferColdChild): the engine's two flags and its frame count. */
export function childColdDefer({ ready, zooming, activeMovingTouch, activePlayOrPaint, shut, isPhone, isTouch, renderCount }) {
  //<<< src/fluid-gl-render.js:500
  return !ready && (zooming || activeMovingTouch || (!activePlayOrPaint && (shut || ((isPhone || isTouch) && (renderCount < 6 || (isPhone && (renderCount & 1) === 1))))));
  //>>>
}

/** A put-off window compiled in the background (startParallelBgChild): whether the if's body runs. */
export function childBackgroundCompile({ existing, ctx }) {
  let start = false;
  //<<< src/fluid-gl-render.js:504
  if (!existing && ctx.hasParallelCompile && !(ctx.isPhone || ctx.isTouch)) {
  //>>>
    start = true;
  }
  return start;
}

/** The idle frames a window is warmed on (warmIdleChild): whether the if's body runs. */
export function childIdleWarmCadence({ renderCount, hasParallelCompile, zooming, allowShut, activeMovingTouch, isPhone }) {
  let warm = false;
  //<<< src/fluid-gl-render.js:548
  if (renderCount >= (hasParallelCompile ? 1 : 6) && !zooming && allowShut && !activeMovingTouch && (!isPhone || (renderCount & 1) === 0)) {
  //>>>
    warm = true;
  }
  return warm;
}

/** The sphere's low level (renderSphericalBranch): a knob and a flag, asked by name. */
export function sphereLowTier({ ctx, flag, useBilinear }) {
  //<<< src/fluid-gl-render.js:747
  const lowTierS = ctx.readKnob('fluid.stepRate') === 2 || (flag('perf.governor') !== true && useBilinear === 1);
  //>>>
  return lowTierS;
}

/** The sphere's fine window: the figure it is told and whether it is wanted (renderSphericalBranch). */
export function sphereChildEnter({ chart, zoom, parentGridS, lowTierS, sphereFlagOn, SPHERE_CHILD_PPT_THRESHOLD }) {
  //<<< src/fluid-gl-render.js:766-769
  const enterPptS = (chart === 'peirce' && zoom < 1.35)
    ? Math.min(parentGridS.worstPpt, parentGridS.centerPpt * 1.35)
    : parentGridS.worstPpt;
  const wantSphereEnter = !lowTierS && sphereFlagOn && (zoom >= 1.48 || enterPptS > Math.max(SPHERE_CHILD_PPT_THRESHOLD, 1.85));
  //>>>
  return { enterPptS, wantSphereEnter };
}

/**
 * The sphere's own warm-up while idle (renderSphericalBranch): whether the if's body runs. The cell's sphere has a
 * warmStep, as every sphere of the engine does: the line's last term is the engine's, and the lever ends before it.
 */
export function warmAfterFrames({ zooming, shut, activePlayOrPaint, activeMovingTouch, renderCount, ctx, isPhone, isTouch, sg }) {
  let warm = false;
  //<<< src/fluid-gl-render.js:798
  if (!zooming && (!shut || activePlayOrPaint) && !activeMovingTouch && renderCount >= (ctx.hasParallelCompile ? 1 : (isPhone || isTouch ? 6 : 2)) && typeof sg.warmStep === 'function') {
  //>>>
    warm = true;
  }
  return warm;
}

/**
 * The sphere's parent under its fine window, on a tablet (renderSphericalBranch). The cell's window is there where
 * s.sphereZoomGL says so, and its isActive() answers s.sphereZoomActive.
 */
export function sphereParentUnderChild({ isPhone, isTouch, frame, sphereChildOn, sphereZoomGL, sphereBlendEff, tierR, shutFilter }) {
  //<<< src/fluid-gl-render.js:809-812
  const tabletSphereCovered = !isPhone && (frame.gpuClassNow === 'tablet_high' || isTouch)
    && sphereChildOn && sphereZoomGL && sphereZoomGL.isActive() && sphereBlendEff > 0.25;
  const sphereParentTier = tabletSphereCovered ? Math.max(tierR, 1) : tierR;
  const sphereParentFilter = (tabletSphereCovered && sphereBlendEff > 0.85) ? 1 : shutFilter;
  //>>>
  return { sphereParentTier, sphereParentFilter };
}

/** The flat picture's low level (renderEuclideanBranch). */
export function flatLowTier({ ctx, flag, useBilinear }) {
  //<<< src/fluid-gl-render.js:933
  const lowTierE = ctx.readKnob('fluid.stepRate') === 2 || (flag('perf.governor') !== true && useBilinear === 1);
  //>>>
  return lowTierE;
}

/** The flat fine window: may it open, may it stay, is it wanted (renderEuclideanBranch). Two runs, two blocks. */
export function euclidChildEnter({ euclidChartId, CHILD_PPT_THRESHOLD, ringOffscreen, zoom, currentDomain, wantSpan, eMax, parentGridE, lowTierE }) {
  //<<< src/fluid-gl-render.js:970-972
  const enterChildPptE = euclidChartId === 2 ? 1.25 : CHILD_PPT_THRESHOLD;
  const canChildE = !ringOffscreen && (euclidChartId !== 0 || zoom > 1.25 || (!currentDomain.rosette ? wantSpan < eMax * 0.92 : parentGridE.worstPpt > enterChildPptE));
  const canStayChildE = !ringOffscreen && (euclidChartId !== 0 || zoom > 1.08 || (!currentDomain.rosette ? wantSpan < eMax * 1.12 : parentGridE.worstPpt > 1.35));
  //>>>
  //<<< src/fluid-gl-render.js:975
  const wantChildE = !lowTierE && canChildE && (zoom > 1.25 || parentGridE.worstPpt > enterChildPptE);
  //>>>
  return { canChildE, canStayChildE, wantChildE };
}

/**
 * The flat flow shutter's budget (renderEuclideanBranch): the two lines before the blur plan's call, and two options
 * of that call, which stand here in a record of their own, as they stood in the call's.
 */
export function flatFlowBudget({ isTouch, currentDomain, flowXE, isPhone, frame, ctx, lowTierE }) {
  //<<< src/fluid-gl-render.js:1168-1169
      const rosetteTouchSpin = !!(isTouch && currentDomain.rosette && Math.abs(flowXE.k || 0) > 1e-4);
      const lowBlurE = isPhone || frame.tapCap <= 4 || frame.tierR >= 1 || ctx.readKnob('fluid.displayFilter') === 'bilinear' || lowTierE;
  //>>>
  const opts = {
  //<<< src/fluid-gl-render.js:1184
        kTaps: lowBlurE ? 8 : 12,
  //>>>
  //<<< src/fluid-gl-render.js:1188
        isTouch: isPhone || isTouch,
  //>>>
  };
  return { rosetteTouchSpin, kTaps: opts.kTaps, isTouch: opts.isTouch };
}

/** The flat flow shutter's taps, after the blur plan (renderEuclideanBranch). */
export function flatFlowTaps({ tentTravelE, frame, rosetteTouchSpin, FLOW_MAX_TAPS, isPhone, planE, currentDomain, flowTravelE }) {
  //<<< src/fluid-gl-render.js:1194-1210
      // Scale phone/touch 2-pass taps with step travel: ~11-15 texture reads yield 30-56 moments cleanly spaced.
      const phoneMax1 = tentTravelE > 65 ? 7 : (tentTravelE > 32 ? 6 : (tentTravelE > 12 ? 5 : 4));
      const phoneMax2 = phoneMax1 + 1;
      const touchMax1 = tentTravelE > 40 ? 7 : 6;
      const touchMax2 = touchMax1 + 1;
      const touchCap = frame.fastTouchShut && !rosetteTouchSpin;
      const n1 = Math.min(FLOW_MAX_TAPS, isPhone
        ? Math.max(2, Math.min(phoneMax1, planE.taps1))
        : (rosetteTouchSpin
            ? Math.max(4, Math.min(10, planE.taps1))
            : (touchCap ? Math.max(2, Math.min(touchMax1, planE.taps1)) : planE.taps1)));
      const n2 = Math.min(FLOW_MAX_TAPS, isPhone
        ? Math.max(2, Math.min(phoneMax2, planE.taps2))
        : (rosetteTouchSpin
            ? Math.max(5, Math.min(11, planE.taps2))
            : (touchCap ? Math.max(2, Math.min(touchMax2, planE.taps2)) : planE.taps2)));
      const useJitE = !!(currentDomain.rosette && flowTravelE > n1 * n2 * 0.9);
  //>>>
  // (not of BASE: the soft end's word of Sun 13 Dec 2026, 7084da9 of claude/phone-notes, as the engine wrote it then
  //  beside these lines: `softFlowPlan(…, isPhone || touchCap || rosetteTouchSpin)`)
  const few = isPhone || touchCap || rosetteTouchSpin;
  return { n1, n2, useJitE, few };
}

/** The projected charts' one-pass shutter: its taps and jitter (renderEuclideanBranch). */
export function chartShutterTaps({ isPhone, isTouch, frame, ctx, lowTierE, warm, nTaps, chartTravelPx, stepPx }) {
  //<<< src/fluid-gl-render.js:1314-1317
        const lowBlurC = isPhone || frame.tapCap <= 4 || frame.tierR >= 1 || ctx.readKnob('fluid.displayFilter') === 'bilinear' || lowTierE;
        const cCap = isPhone ? 28 : (lowBlurC ? 48 : 72);
        const cTaps = warm ? 2 : Math.max(nTaps, Math.min(cCap, Math.ceil(chartTravelPx / 1.35)));
        const cNoJit = (chartTravelPx / cTaps) <= 1.8;
  //>>>
  // (not of BASE: a touch screen's count, Mon 14 Dec 2026, in its own words here: on a phone and a tablet, from half
  //  a step of soft end on, the moments are as many as the frame's own way asks, `stepPx`, and they stand over the
  //  whole exposure, `chartTravelPx`)
  if (!warm && (isPhone || isTouch) && chartTravelPx >= 1.5 * stepPx) {
    const few = Math.max(nTaps, Math.min(cCap, Math.ceil(stepPx / 1.35)));
    return { cTaps: few, cNoJit: (chartTravelPx / few) <= 1.8 };
  }
  return { cTaps, cNoJit };
}

/** The height of the half-plane window's centre (syncHyperbolicChild). */
export function uhpCentre({ isPhone, isTouch, zoom, vBot, vTop }) {
  //<<< src/fluid-gl-render.js:1395-1396
    const deskUhp1x = !isPhone && !isTouch && zoom <= 1.25;
    const vCenter = Math.max(1.0, Math.sqrt(vBot * vTop), (deskUhp1x ? 1.0 : (!isPhone && zoom <= 1.25 ? 0.76 : 0.72)) * vTop);
  //>>>
  return vCenter;
}

/** Two more points at mid height for the half-plane's window (syncHyperbolicChild). */
export function uhpProbes({ isPhone, zoom }) {
  //<<< src/fluid-gl-render.js:1399
    const extraMid = !isPhone && zoom <= 1.25;
  //>>>
  return extraMid;
}

/**
 * The hyperbolic window's two thresholds (syncHyperbolicChild). Two runs: between them stood the two counts the cell
 * hands in as cuspCount and wallCountH.
 */
export function hypChildEnterPpt({ chart, frame, isTouch, isPhone, cuspCount, zoom, wallCountH, DYE_RES, tierR }) {
  //<<< src/fluid-gl-render.js:1448-1449
  const isUhpH = chart === 'uhp';
  const isDyeOnlyH = !!(frame.args && frame.args.dyeOnly);
  //>>>
  //<<< src/fluid-gl-render.js:1452-1462
  const highCuspTabletUhp = isTouch && !isPhone && isUhpH && cuspCount >= 1 && zoom <= 1.1;
  const deferDyeOnlyDiscH = isDyeOnlyH && chart !== 'uhp' && zoom <= 1.25;
  const highWall1xH = wallCountH >= 12 && !isUhpH && !isDyeOnlyH && zoom <= 1.38 && DYE_RES >= 1024;
  const phoneKleinTier2 = isPhone && tierR >= 2 && chart === 'klein' && zoom <= 1.25;
  // On a native desktop disc a 512² parent can already be soft at 1.65 px/texel
  // (3333 in a wide laptop frame). Keep the extra headroom on costlier paths.
  const refineDisc = chart === 'disc' && !isDyeOnlyH && DYE_RES === 512 && wallCountH < 12
    && frame.gpuClassNow === 'desktop_high' && tierR === 0;
  const enterPptH = phoneKleinTier2 ? 4.0 : deferDyeOnlyDiscH ? 3.5 : highWall1xH ? 4.50
    : highCuspTabletUhp ? 1.95 : isPhone ? (zoom <= 1.2 ? 2.75 : 2.50) : isTouch ? 2.05 : refineDisc ? 1.65 : 2.15;
  const stayPptH = phoneKleinTier2 ? 3.5 : (deferDyeOnlyDiscH ? 3.0 : (highWall1xH ? 3.60 : (highCuspTabletUhp ? 1.65 : (enterPptH - 0.30))));
  //>>>
  return { isUhpH, highCuspTabletUhp, enterPptH, stayPptH };
}

/** Whether the hyperbolic window is wanted and kept, and the thresholds it is told (syncHyperbolicChild). */
export function hypChildEnter({ hypWasActive, shut, activePlayOrPaintH, zoom, highCuspTabletUhp, CHILD_PPT_THRESHOLD, isUhpH, enterPptH, stayPptH, lowTierH, hypFlagOn, parentGridH }) {
  //<<< src/fluid-gl-render.js:1463-1469
  const deferSwipeEnterH = !hypWasActive && shut && !activePlayOrPaintH && zoom <= 1.25;
  const hypCuspMinPpt = highCuspTabletUhp ? 1.95 : CHILD_PPT_THRESHOLD;
  const hypCuspStayPpt = highCuspTabletUhp ? 1.65 : 1.22;
  const syncEnterPptH = isUhpH ? Math.min(enterPptH, hypCuspMinPpt) : enterPptH;
  const syncExitPptH = isUhpH ? Math.min(stayPptH, hypCuspStayPpt) : stayPptH;
  const wantHypEnter = !lowTierH && hypFlagOn && !deferSwipeEnterH && (zoom > 1.38 || (isUhpH && parentGridH.worstPpt > hypCuspMinPpt) || parentGridH.worstPpt > enterPptH);
  const wantHypStay = !lowTierH && hypFlagOn && (zoom > 1.18 || (isUhpH && parentGridH.worstPpt > hypCuspStayPpt) || parentGridH.worstPpt > stayPptH);
  //>>>
  return { syncEnterPptH, syncExitPptH, wantHypEnter, wantHypStay };
}

/** The hyperbolic flow shutter's short passes, and the stretch its travel is measured over (renderHyperbolicShutterComposite). */
export function flowShortPasses({ isPhone, ctx, frame, G, stepOpen, shutOpen }) {
  //<<< src/fluid-gl-render.js:1645-1649
  // On touch the two short passes can run out of samples. Measure the exposed step itself:
  // half the chord of a double turn understates its travel, even going to zero at a half turn.
  const tabletUhpFlow = !isPhone && (ctx.isTouch || frame.gpuClassNow === 'tablet_high') && G.chartId === 1;
  const shortPasses = isPhone || frame.fastTouchShut || tabletUhpFlow;
  const travelTime = shortPasses ? stepOpen : shutOpen;
  //>>>
  return { tabletUhpFlow, shortPasses, travelTime };
}

/** The hyperbolic flow shutter's smaller budget (renderHyperbolicShutterComposite). */
export function hypFlowLowBlur({ isPhone, tapCap, tierR, ctx, G, wPx, hPx }) {
  //<<< src/fluid-gl-render.js:1659
  const lowBlur = isPhone || tapCap <= 4 || tierR >= 1 || ctx.gpuHot || (ctx.isTouch && !isPhone && G.chartId === 1 && wPx * hPx > 2.2e6) || ctx.readKnob('fluid.displayFilter') === 'bilinear' || ctx.readKnob('fluid.stepRate') === 2;
  //>>>
  return lowBlur;
}

/** The hyperbolic flow shutter's passes and taps (renderHyperbolicShutterComposite). */
export function flowPasses({ ctx, frame, tabletUhpFlow, lowBlur, tentTravel, FLOW_MAX_TAPS, shortPasses }) {
  //<<< src/fluid-gl-render.js:1695-1716
    let minPass1;
    let maxPass1;
    let n1Raw;
    if (ctx.isPhone) {
      minPass1 = 2; maxPass1 = 3;
      n1Raw = 1.5 + 1.0 * Math.sqrt(Math.max(0, tentTravel));
    } else if (frame.fastTouchShut) {
      minPass1 = 3; maxPass1 = 5;
      n1Raw = 1.5 + 1.05 * Math.sqrt(Math.max(0, tentTravel));
    } else if (tabletUhpFlow) {
      minPass1 = 3; maxPass1 = lowBlur ? 6 : 8;
      n1Raw = 1.5 + 1.05 * Math.sqrt(Math.max(0, tentTravel));
    } else {
      minPass1 = 5; maxPass1 = lowBlur ? 13 : 20;
      n1Raw = 4 + (lowBlur ? 1.18 : 2.10) * Math.sqrt(Math.max(0, tentTravel));
    }
    const n1 = Math.min(FLOW_MAX_TAPS - 1, Math.max(minPass1, Math.min(maxPass1, Math.round(n1Raw))));
    const n2 = Math.min(FLOW_MAX_TAPS, n1 + 1);
    // If the samples would be over a CSS pixel apart, split each interval again, to a bounded
    // cost. A 175 px iPad spin now gets 6 * 5 * 6 = 180 moments for 17 reads instead of 30 for 11.
    const n0 = shortPasses ? Math.max(1, Math.min(10, Math.ceil(tentTravel / (n1 * n2)))) : 1;
    const passes = n0 > 1 ? 3 : 2;
  //>>>
  return { n0, n1, n2, passes };
}

/** The hyperbolic picture's low level (renderHyperbolicBranch). */
export function hypLowTier({ ctx, flag, useBilinear }) {
  //<<< src/fluid-gl-render.js:1782
  const lowTierH = ctx.readKnob('fluid.stepRate') === 2 || (flag('perf.governor') !== true && useBilinear === 1);
  //>>>
  return lowTierH;
}
