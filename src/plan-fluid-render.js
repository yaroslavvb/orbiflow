// plan-fluid-render.js — the plan of the fluid's render passes (src/fluid-gl-render.js): which device and which level
// gets a cheap glow, a fine window, how many moments its shutters take, and where the half-plane's window stands.
//
// Until Sun 13 Dec 2026 each of these was a run of lines inside the engine, among its GL calls. His words that day:
// "The 706 places to decide how to draw frame is too much. It needs to be centralized, and the contexting needs to be
// reduced significantly." Each run is here word for word as it stood at BASE (the lines its `from` names), under the
// names the engine had for what it read; the engine gathers those into `s`, calls the lever where the lines stood,
// and carries the answer out. The move changed nothing the page draws: test/plan-fluid-render.test.js sets every
// lever against its old lines (test/legacy/plan-fluid-render.mjs, cut from git) on every device row by its edges.
// How a lane moves a run, step by step: the head of tools/lib/plan-proof.mjs.
//
// Pure: this file imports nothing and touches no GL, clock, flag or knob. What the old lines asked of a knob or a
// flag (`ctx.readKnob('fluid.displayFilter')`, `flag('perf.governor')`) comes in as a name of `s`
// (displayFilterKnob, perfGovernor), and so do the constants other files own (FLOW_MAX_TAPS, CHILD_PPT_THRESHOLD).
//
// `dev` is the view of the device the old lines read: `frame.devNow` where they read the frame's class
// (`frame.gpuClassNow`), `ctx.dev` where they read the engine's two flags alone. Several rules are written more than
// once in the engine (the low level three times); each copy is a lever of its own here, so that nothing is merged by
// the move: wave 3 merges them, with `node tools/plan-space.mjs --diff` as the proof.

export const BASE = 'df5c945';

/** Whether the glow is composed the cheap way this frame (isFastBloom). */
export function bloomFast(dev, s) {
  const { isPhone } = dev, gpuClassNow = dev.gpuClass;
  const { tierR, mAlphaR, childActive, shut, wPx, hPx } = s;
  return (isPhone && (tierR >= 1 || mAlphaR > 0.25))
    || (gpuClassNow === 'tablet_high' && (childActive || shut || mAlphaR > 0.20 || (mAlphaR > 0.35 && wPx * hPx > 2.0e6)));
}

/**
 * Whether a fine window whose programs are not built yet is put off this frame (shouldDeferColdChild): on touch for
 * the first six frames, on a phone on every odd frame as well. `ready` is what the engine found of the window first.
 */
export function childColdDefer(dev, s) {
  const { isPhone, isTouch } = dev;
  const { ready, zooming, activeMovingTouch, activePlayOrPaint, shut, renderCount } = s;
  return !ready && (zooming || activeMovingTouch || (!activePlayOrPaint && (shut || ((isPhone || isTouch) && (renderCount < 6 || (isPhone && (renderCount & 1) === 1))))));
}

/**
 * Whether a put-off fine window starts compiling in the background (startParallelBgChild): a desktop with parallel
 * compile only. `existing`: whether the window is made already (the old line asks no more of it).
 */
export function childBackgroundCompile(dev, s) {
  const { isPhone, isTouch } = dev;
  const { existing, hasParallelCompile } = s;
  return !existing && hasParallelCompile && !(isPhone || isTouch);
}

/**
 * Whether a fine window made now has its programs built a few at a time (ensureAndWarmChild): the option `staggered`
 * of the window's making. The rest of the old line, `const z = existing || ensureFn({ staggered: … })`, makes the
 * window and stays in the engine, which asks this only where it makes one, as the old line did.
 */
export function childStaggeredBuild(dev, s) {
  const { isPhone, isTouch } = dev;
  const { hasParallelCompile } = s;
  return isPhone || isTouch || hasParallelCompile;
}

/**
 * How an unfinished fine window is advanced (ensureAndWarmChild): by asking the driver whether it is done (true:
 * `z.pollReady()`), or by building one step on the main thread (false: `z.warmStep(1)`). The condition of the old line;
 * the call it guards stays in the engine.
 */
export function childWarmPoll(dev, s) {
  const { isPhone, isTouch } = dev;
  const { hasParallelCompile } = s;
  return hasParallelCompile && !isPhone && !isTouch;
}

/**
 * On which idle frames a fine window is warmed ahead of need (warmIdleChild): from the first frame with parallel
 * compile, else from the sixth; a phone on even frames only. The condition of the old line's `if`.
 */
export function childIdleWarmCadence(dev, s) {
  const { isPhone } = dev;
  const { renderCount, hasParallelCompile, zooming, allowShut, activeMovingTouch } = s;
  return renderCount >= (hasParallelCompile ? 1 : 6) && !zooming && allowShut && !activeMovingTouch && (!isPhone || (renderCount & 1) === 0);
}

/**
 * How a window warmed while idle is advanced (warmIdleChild): by asking the driver (true) or by building one step
 * (false). The rule of childWarmPoll, written again with the flags destructured.
 */
export function idleWarmPoll(dev, s) {
  const { isPhone, isTouch } = dev;
  const { hasParallelCompile } = s;
  return hasParallelCompile && !isPhone && !isTouch;
}

/**
 * Whether a window made while idle has its programs built a few at a time: the default of stepChildLifecycle's
 * `idleStagger`, which the sphere and the hyperbolic plane take (the flat branch gives true). The rule of
 * childStaggeredBuild, written again; the engine asks it only where a caller gives no idleStagger, as the default was.
 */
export function idleStaggeredBuild(dev, s) {
  const { isPhone, isTouch } = dev;
  const { hasParallelCompile } = s;
  return isPhone || isTouch || hasParallelCompile;
}

/**
 * Whether the sphere's frame is drawn at the low level: no fine window (renderSphericalBranch). The old line asked
 * `ctx.readKnob('fluid.stepRate')` and `flag('perf.governor')`: here stepRateKnob and perfGovernor.
 */
export function sphereLowTier(dev, s) {
  const { stepRateKnob, perfGovernor, useBilinear } = s;
  const lowTierS = stepRateKnob === 2 || (perfGovernor !== true && useBilinear === 1);
  return lowTierS;
}

/**
 * Whether the sphere gets a fine window (renderSphericalBranch), and the sharpness figure the window is told: on
 * Peirce near 1x the worst point is capped by the centre, so the chart's corners do not open it. `parentGridS` is the
 * parent's grid (computeViewportPptGrid); SPHERE_CHILD_PPT_THRESHOLD is fluid-quality.js's.
 */
export function sphereChildEnter(dev, s, out) {
  const { chart, zoom, parentGridS, lowTierS, sphereFlagOn, SPHERE_CHILD_PPT_THRESHOLD } = s;
  const enterPptS = ((chart === 'peirce' || chart === 'lee' || chart === 'mercator') && zoom < 1.35)
    ? Math.min(parentGridS.worstPpt, parentGridS.centerPpt * 1.35)
    : parentGridS.worstPpt;
  const wantSphereEnter = !lowTierS && sphereFlagOn && (zoom >= 1.48 || enterPptS > Math.max(SPHERE_CHILD_PPT_THRESHOLD, 1.85));
  out.enterPptS = enterPptS;
  out.wantSphereEnter = wantSphereEnter;
  return out;
}

/**
 * Whether the sphere's own programs are warmed this idle frame (renderSphericalBranch): from the first frame with
 * parallel compile, else after six frames on touch and two on a desk. The old line's last term, whether the sphere
 * has `warmStep` at all, asks the engine's object: it stays in the engine, after this, where it was asked.
 */
export function warmAfterFrames(dev, s) {
  const { isPhone, isTouch } = dev;
  const { zooming, shut, activePlayOrPaint, activeMovingTouch, renderCount, hasParallelCompile } = s;
  return !zooming && (!shut || activePlayOrPaint) && !activeMovingTouch && renderCount >= (hasParallelCompile ? 1 : (isPhone || isTouch ? 6 : 2));
}

/**
 * On a tablet, the level and the filter of the sphere's parent picture while its fine window covers it
 * (renderSphericalBranch): level 1 at least past a blend of 0.25, the bilinear filter past 0.85. The old line asked
 * the window itself (`sphereZoomGL && sphereZoomGL.isActive()`): here `sphereZoomGL`, whether there is one, and
 * sphereZoomActive, what isActive() answered.
 */
export function sphereParentUnderChild(dev, s, out) {
  const { isPhone, isTouch } = dev, gpuClassNow = dev.gpuClass;
  const { sphereChildOn, sphereZoomGL, sphereZoomActive, sphereBlendEff, tierR, shutFilter } = s;
  const tabletSphereCovered = !isPhone && (gpuClassNow === 'tablet_high' || isTouch)
    && sphereChildOn && sphereZoomGL && sphereZoomActive && sphereBlendEff > 0.25;
  const sphereParentTier = tabletSphereCovered ? Math.max(tierR, 1) : tierR;
  const sphereParentFilter = (tabletSphereCovered && sphereBlendEff > 0.85) ? 1 : shutFilter;
  out.sphereParentTier = sphereParentTier;
  out.sphereParentFilter = sphereParentFilter;
  return out;
}

/** Whether the flat picture's frame is drawn at the low level (renderEuclideanBranch): sphereLowTier's rule, again. */
export function flatLowTier(dev, s) {
  const { stepRateKnob, perfGovernor, useBilinear } = s;
  const lowTierE = stepRateKnob === 2 || (perfGovernor !== true && useBilinear === 1);
  return lowTierE;
}

/**
 * Whether a flat fine window may open, may stay, and is wanted (renderEuclideanBranch): always allowed on a projected
 * chart, on the plane only when zoomed or when it would be narrower than the pattern's cell; it opens sooner on the
 * Riemann sphere (1.25). Two runs of the old text, with two lines between them that ask the window itself (whether it
 * is active) and stay in the engine, after this. CHILD_PPT_THRESHOLD is fluid-quality.js's.
 */
export function euclidChildEnter(dev, s, out) {
  const { euclidChartId, CHILD_PPT_THRESHOLD, ringOffscreen, zoom, currentDomain, wantSpan, eMax, parentGridE, lowTierE } = s;
  const enterChildPptE = euclidChartId === 2 ? 1.25 : CHILD_PPT_THRESHOLD;
  const canChildE = !ringOffscreen && (euclidChartId !== 0 || zoom > 1.25 || (!currentDomain.rosette ? wantSpan < eMax * 0.92 : parentGridE.worstPpt > enterChildPptE));
  const canStayChildE = !ringOffscreen && (euclidChartId !== 0 || zoom > 1.08 || (!currentDomain.rosette ? wantSpan < eMax * 1.12 : parentGridE.worstPpt > 1.35));
  const wantChildE = !lowTierE && canChildE && (zoom > 1.25 || parentGridE.worstPpt > enterChildPptE);
  out.canChildE = canChildE;
  out.canStayChildE = canStayChildE;
  out.wantChildE = wantChildE;
  return out;
}

/**
 * The budget of the flat two-pass flow shutter, as the blur plan is handed it (renderEuclideanBranch): whether a
 * rosette is turned by touch (it keeps more taps than other touch motion), the taps of the smaller or larger budget,
 * and whether the device counts as touch. Three runs of the old text: the two lines before the plan's call
 * (resolveBlurPlan, chain-gl-geom.js, which stays in the engine), and two of the options of that call, `kTaps: …` and
 * `isTouch: …`, whose values are written to out under the same names.
 */
export function flatFlowBudget(dev, s, out) {
  const { isPhone, isTouch } = dev;
  const { currentDomain, flowXE, tapCap, tierR, displayFilterKnob, lowTierE } = s;
      const rosetteTouchSpin = !!(isTouch && currentDomain.rosette && Math.abs(flowXE.k || 0) > 1e-4);
      const lowBlurE = isPhone || tapCap <= 4 || tierR >= 1 || displayFilterKnob === 'bilinear' || lowTierE;
  out.rosetteTouchSpin = rosetteTouchSpin;
        out.kTaps = lowBlurE ? 8 : 12;
        out.isTouch = isPhone || isTouch;
  return out;
}

/**
 * The taps of each pass of the flat flow shutter (renderEuclideanBranch), by device and by how far the picture
 * travels, from the blur plan's (`planE`, what resolveBlurPlan gave); and whether a rosette's moments are jittered.
 * FLOW_MAX_TAPS is chain-gl-shaders.js's. `few`: whether a fast frame's soft end takes the fewer moments (softFlowPlan).
 */
export function flatFlowTaps(dev, s, out) {
  const { isPhone } = dev;
  const { tentTravelE, fastTouchShut, rosetteTouchSpin, FLOW_MAX_TAPS, planE, currentDomain, flowTravelE } = s;
      // Scale phone/touch 2-pass taps with step travel: ~11-15 texture reads yield 30-56 moments cleanly spaced.
      const phoneMax1 = tentTravelE > 65 ? 7 : (tentTravelE > 32 ? 6 : (tentTravelE > 12 ? 5 : 4));
      const phoneMax2 = phoneMax1 + 1;
      const touchMax1 = tentTravelE > 40 ? 7 : 6;
      const touchMax2 = touchMax1 + 1;
      const touchCap = fastTouchShut && !rosetteTouchSpin;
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
  // (not of BASE: the soft end of a fast frame, Sun 13 Dec 2026, takes the fewer moments of softFlowPlan, fluid-quality.js,
  //  wherever the taps above were capped, on a phone, under a finger, or in a rosette's turn by touch)
  const few = isPhone || touchCap || rosetteTouchSpin;
  out.n1 = n1;
  out.n2 = n2;
  out.useJitE = useJitE;
  out.few = few;
  return out;
}

/**
 * The moments of the projected charts' one-pass shutter (renderEuclideanBranch): its cap by device and level (a phone
 * 28, a low budget 48, else 72), the taps by the way they are spread over (two to warm the program), and whether they
 * stand close enough to go without jitter. `chartTravelPx` is that way: since Sun 13 Dec 2026 the engine hands the
 * whole exposure's, the frame's travel and its soft end (cReachPx), where it handed the frame's travel alone.
 * `stepPx` is the frame's travel alone. On a phone and a tablet, once the soft end is half a step or more, the moments
 * are counted by it, as many as before the soft end, and stand over the whole exposure, up to twice as far apart
 * (Mon 14 Dec 2026). Each moment of these charts is folded into the piece at every pixel of the picture: his iPad
 * drew the Jets of ∗× on Riemann's sphere at 50 pictures a second, and counted by the whole exposure a frame at 36 px
 * had 54 moments where it had had 27. By the page's model of the eye (fidelity-math.js), swept every half pixel of
 * pace at his phone's size and his iPads', the wider gaps add 0.07 at most once the soft end is half a step, and up
 * to 0.25 under that: 0.39 at 13 px a frame on the smaller iPad, where a ghost is counted from 0.40. So a shorter end
 * keeps the whole exposure's count.
 */
export function chartShutterTaps(dev, s, out) {
  const { isPhone, isTouch } = dev;
  const { tapCap, tierR, displayFilterKnob, lowTierE, warm, nTaps, chartTravelPx, stepPx } = s;
        const lowBlurC = isPhone || tapCap <= 4 || tierR >= 1 || displayFilterKnob === 'bilinear' || lowTierE;
        const cCap = isPhone ? 28 : (lowBlurC ? 48 : 72);
        let cTaps = warm ? 2 : Math.max(nTaps, Math.min(cCap, Math.ceil(chartTravelPx / 1.35)));
  // (not of BASE: a touch screen's count)
  if (!warm && (isPhone || isTouch) && chartTravelPx >= 1.5 * stepPx) cTaps = Math.max(nTaps, Math.min(cCap, Math.ceil(stepPx / 1.35)));
        const cNoJit = (chartTravelPx / cTaps) <= 1.8;
  out.cTaps = cTaps;
  out.cNoJit = cNoJit;
  return out;
}

/**
 * How high in the half-plane its fine window is centred (syncHyperbolicChild), as the height of the window's centre:
 * at the top on a desktop at 1x, lower on a tablet, lowest on a phone or when zoomed. `vBot` and `vTop` are the heights
 * of the picture's bottom and top, measured just before.
 */
export function uhpCentre(dev, s) {
  const { isPhone, isTouch } = dev;
  const { zoom, vBot, vTop } = s;
    const deskUhp1x = !isPhone && !isTouch && zoom <= 1.25;
    const vCenter = Math.max(1.0, Math.sqrt(vBot * vTop), (deskUhp1x ? 1.0 : (!isPhone && zoom <= 1.25 ? 0.76 : 0.72)) * vTop);
  return vCenter;
}

/** Whether two more points at mid height are measured to size the half-plane's fine window (syncHyperbolicChild). */
export function uhpProbes(dev, s) {
  const { isPhone } = dev;
  const { zoom } = s;
    const extraMid = !isPhone && zoom <= 1.25;
  return extraMid;
}

/**
 * The sharpness at which the hyperbolic fine window opens (enterPptH) and the one at which it closes (stayPptH), by
 * device, level, chart, zoom and the surface (its walls, its cusps, the grid's size) (syncHyperbolicChild); and the two
 * facts the rule after it reads (isUhpH, highCuspTabletUhp). Two runs of the old text: the two counts between them
 * (`cuspCount`, which asks the cusps' GL object, and `wallCountH`) stay in the engine and come in through s. `args` is
 * render's args.
 */
export function hypChildEnterPpt(dev, s, out) {
  const { isPhone, isTouch } = dev, gpuClassNow = dev.gpuClass;
  const { chart, args, cuspCount, zoom, wallCountH, DYE_RES, tierR } = s;
  const isUhpH = chart === 'uhp';
  const isDyeOnlyH = !!(args && args.dyeOnly);
  const highCuspTabletUhp = isTouch && !isPhone && isUhpH && cuspCount >= 1 && zoom <= 1.1;
  const deferDyeOnlyDiscH = isDyeOnlyH && chart !== 'uhp' && zoom <= 1.25;
  // A large color cover can leave the disc center coarse even at 1×.
  // Use the ordinary entry threshold on fast desktops and concentrate
  // the capped 1280² fine grid on the middle of the disc.
  const highWall = wallCountH >= 12 && !isDyeOnlyH && DYE_RES >= 1024;
  const centerDetail = highWall && chart === 'disc' && gpuClassNow === 'desktop_high' && tierR === 0;
  const highWall1xH = highWall && !isUhpH && !centerDetail && zoom <= 1.38;
  const phoneKleinTier2 = isPhone && tierR >= 2 && chart === 'klein' && zoom <= 1.25;
  // On a native desktop disc the parent can already be soft at 1.65 px/texel
  // (3333 in a wide laptop frame at 512², ∗488 and the pieces as wide as the disc at 1024²).
  // (not of BASE: the page calls a picture soft from 1.65, fidelity.js SHARP_MAX, and the window opened at 2.15 unless
  //  the parent was 512² and the piece had under twelve walls: between the two a resting disc stayed soft for good, 18
  //  of the catalogue's 88 hyperbolic surfaces in the laptop's window, Sat 19 Dec 2026. Now by the chart, the class and
  //  the level alone. Keep the extra headroom on costlier paths.)
  const refineDisc = chart === 'disc' && !isDyeOnlyH
    && gpuClassNow === 'desktop_high' && tierR === 0;
  const enterPptH = phoneKleinTier2 ? 4.0 : deferDyeOnlyDiscH ? 3.5 : highWall1xH ? 4.50
    : highCuspTabletUhp ? 1.95 : isPhone ? (zoom <= 1.2 ? 2.75 : 2.50) : isTouch ? 2.05 : refineDisc ? 1.65 : 2.15;
  const stayPptH = phoneKleinTier2 ? 3.5 : (deferDyeOnlyDiscH ? 3.0 : (highWall1xH ? 3.60 : (highCuspTabletUhp ? 1.65 : (enterPptH - 0.30))));
  out.isUhpH = isUhpH;
  out.highCuspTabletUhp = highCuspTabletUhp;
  out.centerDetail = centerDetail;
  out.enterPptH = enterPptH;
  out.stayPptH = stayPptH;
  return out;
}

/**
 * Whether the hyperbolic picture gets a fine window, and keeps it (syncHyperbolicChild); and the two thresholds the
 * window itself is told: the half-plane's lower pair where its cusps ask for it. The lines straight after
 * hypChildEnterPpt's: one run of the old text, cut in two here so that each half is tried on its whole grid (the
 * page's step for a run whose edges would pass two million cells). CHILD_PPT_THRESHOLD is fluid-quality.js's.
 */
export function hypChildEnter(dev, s, out) {
  const { hypWasActive, shut, activePlayOrPaintH, zoom, highCuspTabletUhp, CHILD_PPT_THRESHOLD, isUhpH, enterPptH, stayPptH, lowTierH, hypFlagOn, parentGridH } = s;
  const deferSwipeEnterH = !hypWasActive && shut && !activePlayOrPaintH && zoom <= 1.25;
  const hypCuspMinPpt = highCuspTabletUhp ? 1.95 : CHILD_PPT_THRESHOLD;
  const hypCuspStayPpt = highCuspTabletUhp ? 1.65 : 1.22;
  const syncEnterPptH = isUhpH ? Math.min(enterPptH, hypCuspMinPpt) : enterPptH;
  const syncExitPptH = isUhpH ? Math.min(stayPptH, hypCuspStayPpt) : stayPptH;
  const wantHypEnter = !lowTierH && hypFlagOn && !deferSwipeEnterH && (zoom > 1.38 || (isUhpH && parentGridH.worstPpt > hypCuspMinPpt) || parentGridH.worstPpt > enterPptH);
  const wantHypStay = !lowTierH && hypFlagOn && (zoom > 1.18 || (isUhpH && parentGridH.worstPpt > hypCuspStayPpt) || parentGridH.worstPpt > stayPptH);
  out.syncEnterPptH = syncEnterPptH;
  out.syncExitPptH = syncExitPptH;
  out.wantHypEnter = wantHypEnter;
  out.wantHypStay = wantHypStay;
  return out;
}

/**
 * Which devices run the hyperbolic flow shutter in short passes. The
 * distance of the exposed step is independent of this device budget.
 */
export function flowShortPasses(dev, s, out) {
  const { isPhone, isTouch } = dev, gpuClassNow = dev.gpuClass;
  const { G, fastTouchShut } = s;
  const tabletUhpFlow = !isPhone && (isTouch || gpuClassNow === 'tablet_high') && G.chartId === 1;
  const shortPasses = isPhone || fastTouchShut || tabletUhpFlow;
  out.tabletUhpFlow = tabletUhpFlow;
  out.shortPasses = shortPasses;
  return out;
}

/**
 * Whether the hyperbolic flow shutter takes the smaller budget of taps (renderHyperbolicShutterComposite): a phone, a
 * small tap cap, a level of 1 or more, a hot card, a tablet's large half-plane, the bilinear filter or the half rate.
 * The old line asked `ctx.gpuHot` and two knobs: here gpuHot, displayFilterKnob and stepRateKnob.
 */
export function hypFlowLowBlur(dev, s) {
  const { isPhone, isTouch } = dev;
  const { tapCap, tierR, gpuHot, G, wPx, hPx, displayFilterKnob, stepRateKnob } = s;
  const lowBlur = isPhone || tapCap <= 4 || tierR >= 1 || gpuHot || (isTouch && !isPhone && G.chartId === 1 && wPx * hPx > 2.2e6) || displayFilterKnob === 'bilinear' || stepRateKnob === 2;
  return lowBlur;
}

/**
 * The passes of the hyperbolic flow shutter and their taps (renderHyperbolicShutterComposite): the first pass's taps
 * by device and by the step's travel (`tentTravel`), the second one more, and a third pass where short passes would
 * leave moments over a pixel apart. FLOW_MAX_TAPS is chain-gl-shaders.js's.
 */
export function flowPasses(dev, s, out) {
  const { isPhone } = dev;
  const { fastTouchShut, tabletUhpFlow, lowBlur, tentTravel, FLOW_MAX_TAPS, shortPasses } = s;
    let minPass1;
    let maxPass1;
    let n1Raw;
    if (isPhone) {
      minPass1 = 2; maxPass1 = 3;
      n1Raw = 1.5 + 1.0 * Math.sqrt(Math.max(0, tentTravel));
    } else if (fastTouchShut) {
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
  out.n0 = n0;
  out.n1 = n1;
  out.n2 = n2;
  out.passes = passes;
  return out;
}

/** Whether the hyperbolic picture's frame is drawn at the low level (renderHyperbolicBranch): sphereLowTier's rule, again. */
export function hypLowTier(dev, s) {
  const { stepRateKnob, perfGovernor, useBilinear } = s;
  const lowTierH = stepRateKnob === 2 || (perfGovernor !== true && useBilinear === 1);
  return lowTierH;
}

export const LEVERS = Object.freeze({
  bloomFast: {
    from: 'src/fluid-gl-render.js:438-439',
    dev: 'devNow',
    when: 'frame',
    reads: ['tierR', 'mAlphaR', 'childActive', 'shut', 'wPx', 'hPx'],
    edges: {
      tierR: [0, 1, 2, 3],
      mAlphaR: [0, 0.19, 0.195, 0.20, 0.21, 0.24, 0.25, 0.26, 0.34, 0.35, 0.36, 1],
      childActive: [false, true],
      shut: [false, true],
      wPx: [1900, 1950, 2000, 2050, 2100],
      hPx: [1000],
    },
    odd: 'the last clause, mAlphaR > 0.35 && wPx * hPx > 2.0e6, is never what decides: where mAlphaR > 0.35 holds, mAlphaR > 0.20 before it has already held. And the tablet here is the class tablet_high alone; elsewhere in the file a tablet is told by touch too (sphereParentUnderChild, flowShortPasses)',
  },
  childColdDefer: {
    from: 'src/fluid-gl-render.js:500',
    dev: 'dev',
    when: 'frame',
    reads: ['ready', 'zooming', 'activeMovingTouch', 'activePlayOrPaint', 'shut', 'renderCount'],
    edges: {
      ready: [false, true],
      zooming: [false, true],
      activeMovingTouch: [false, true],
      activePlayOrPaint: [false, true],
      shut: [false, true],
      renderCount: [0, 1, 4, 5, 6, 7, 8, 9],
    },
    odd: '',
  },
  childBackgroundCompile: {
    from: 'src/fluid-gl-render.js:504',
    dev: 'dev',
    when: 'frame',
    reads: ['existing', 'hasParallelCompile'],
    edges: { existing: [false, true], hasParallelCompile: [false, true] },
    odd: '',
  },
  childStaggeredBuild: {
    from: 'src/fluid-gl-render.js:511',
    dev: 'dev',
    when: 'frame',
    reads: ['hasParallelCompile'],
    edges: { hasParallelCompile: [false, true] },
    odd: 'the same rule is written again as the default of stepChildLifecycle\'s idleStagger (idleStaggeredBuild); the flat branch gives that default true whatever the device',
  },
  childWarmPoll: {
    from: 'src/fluid-gl-render.js:513',
    dev: 'dev',
    when: 'frame',
    reads: ['hasParallelCompile'],
    edges: { hasParallelCompile: [false, true] },
    odd: 'the same rule is written again in warmIdleChild (idleWarmPoll), with the flags destructured',
  },
  childIdleWarmCadence: {
    from: 'src/fluid-gl-render.js:548',
    dev: 'dev',
    when: 'frame',
    reads: ['renderCount', 'hasParallelCompile', 'zooming', 'allowShut', 'activeMovingTouch'],
    edges: {
      renderCount: [0, 1, 2, 4, 5, 6, 7, 8],
      hasParallelCompile: [false, true],
      zooming: [false, true],
      allowShut: [false, true],
      activeMovingTouch: [false, true],
    },
    odd: '',
  },
  idleWarmPoll: {
    from: 'src/fluid-gl-render.js:551',
    dev: 'dev',
    when: 'frame',
    reads: ['hasParallelCompile'],
    edges: { hasParallelCompile: [false, true] },
    odd: 'childWarmPoll\'s rule, written again',
  },
  idleStaggeredBuild: {
    from: 'src/fluid-gl-render.js:557',
    dev: 'dev',
    when: 'frame',
    reads: ['hasParallelCompile'],
    edges: { hasParallelCompile: [false, true] },
    odd: 'childStaggeredBuild\'s rule, written again as a default; the flat branch passes true in its place whatever the device (BASE 981)',
  },
  sphereLowTier: {
    from: 'src/fluid-gl-render.js:747',
    dev: 'none',
    when: 'frame',
    reads: ['stepRateKnob', 'perfGovernor', 'useBilinear'],
    edges: { stepRateKnob: [1, 2, 3, undefined], perfGovernor: [true, false, undefined], useBilinear: [0, 1, 2] },
    odd: 'the low level is written three times in the file (here, flatLowTier, hypLowTier), and read a fourth way in fluid-gl.js (stepRate 2 or the bilinear filter knob); hypFlowLowBlur asks stepRate === 2 alone',
  },
  sphereChildEnter: {
    from: 'src/fluid-gl-render.js:766-769',
    dev: 'none',
    when: 'frame',
    reads: ['chart', 'zoom', 'parentGridS', 'parentGridS.worstPpt', 'parentGridS.centerPpt', 'lowTierS', 'sphereFlagOn', 'SPHERE_CHILD_PPT_THRESHOLD'],
    edges: {
      chart: ['peirce', 'globe'],
      zoom: [1.34, 1.35, 1.36, 1.47, 1.48, 1.49],
      parentGridS: [1.84, 1.85, 1.86, 3].flatMap((worstPpt) => [1, 1.37, 1.375, 3].map((centerPpt) => ({ worstPpt, centerPpt }))),
      lowTierS: [false, true],
      sphereFlagOn: [false, true],
      SPHERE_CHILD_PPT_THRESHOLD: [1.6, 1.9],
    },
    odd: 'SPHERE_CHILD_PPT_THRESHOLD is 1.60 (fluid-quality.js), so Math.max(it, 1.85) is always 1.85: the constant decides nothing here. The line after this run (BASE 772) hands stepChildLifecycle wantSphereEnter || (sphereFlagOn && !lowTierS && sphereWasActive): left in the engine, see the report',
  },
  warmAfterFrames: {
    from: 'src/fluid-gl-render.js:798',
    dev: 'dev',
    when: 'frame',
    reads: ['zooming', 'shut', 'activePlayOrPaint', 'activeMovingTouch', 'renderCount', 'hasParallelCompile'],
    edges: {
      zooming: [false, true],
      shut: [false, true],
      activePlayOrPaint: [false, true],
      activeMovingTouch: [false, true],
      renderCount: [0, 1, 2, 3, 5, 6, 7],
      hasParallelCompile: [false, true],
    },
    odd: 'the waits of the file differ for no reason it gives: 6 frames for a fine window without parallel compile on any device (childIdleWarmCadence), 6 here on touch and 2 on a desk, 6 for splats (BASE 521), 6 for lazy programs (1857), 2 for the tent (874), 3 for staging (1865)',
  },
  sphereParentUnderChild: {
    from: 'src/fluid-gl-render.js:809-812',
    dev: 'devNow',
    when: 'frame',
    reads: ['sphereChildOn', 'sphereZoomGL', 'sphereZoomActive', 'sphereBlendEff', 'tierR', 'shutFilter'],
    edges: {
      sphereChildOn: [false, true],
      sphereZoomGL: [false, true],
      sphereZoomActive: [false, true],
      sphereBlendEff: [0, 0.24, 0.25, 0.26, 0.84, 0.85, 0.86, 1],
      tierR: [0, 1, 2, 3],
      shutFilter: [0, 1, 2],
    },
    odd: 'a tablet here is either the class tablet_high or touch (bloomFast asks the class alone, hypChildEnterPpt touch alone). The window is asked whether it is there and active although sphereBlendEff, computed just before from the same two questions, is 0 where it is not',
  },
  flatLowTier: {
    from: 'src/fluid-gl-render.js:933',
    dev: 'none',
    when: 'frame',
    reads: ['stepRateKnob', 'perfGovernor', 'useBilinear'],
    edges: { stepRateKnob: [1, 2, 3, undefined], perfGovernor: [true, false, undefined], useBilinear: [0, 1, 2] },
    odd: 'sphereLowTier\'s rule, written again',
  },
  euclidChildEnter: {
    from: 'src/fluid-gl-render.js:970-972,975',
    dev: 'none',
    when: 'frame',
    reads: ['euclidChartId', 'CHILD_PPT_THRESHOLD', 'ringOffscreen', 'zoom', 'currentDomain', 'currentDomain.rosette', 'wantSpan', 'eMax', 'parentGridE', 'parentGridE.worstPpt', 'lowTierE'],
    edges: {
      euclidChartId: [0, 2, 3],
      CHILD_PPT_THRESHOLD: [1.45],
      ringOffscreen: [false, true],
      zoom: [1.07, 1.08, 1.09, 1.24, 1.25, 1.26],
      currentDomain: [{ rosette: null }, { rosette: { n: 6 } }],
      wantSpan: [0.91, 0.92, 0.93, 1.11, 1.12, 1.13],
      eMax: [1],
      parentGridE: [1.24, 1.25, 1.26, 1.34, 1.35, 1.36, 1.44, 1.45, 1.46].map((worstPpt) => ({ worstPpt })),
      lowTierE: [false, true],
    },
    odd: 'the line after this run (BASE 979) hands stepChildLifecycle wantChildE || (!lowTierE && zoomWasActive && canStayChildE): left in the engine, see the report',
  },
  flatFlowBudget: {
    from: 'src/fluid-gl-render.js:1168-1169,1184,1188',
    dev: 'dev',
    when: 'frame',
    reads: ['currentDomain', 'currentDomain.rosette', 'flowXE', 'flowXE.k', 'tapCap', 'tierR', 'displayFilterKnob', 'lowTierE'],
    edges: {
      currentDomain: [{ rosette: null }, { rosette: { n: 6 } }],
      flowXE: [{ k: 0 }, { k: 1e-4 }, { k: 2e-4 }, { k: -2e-4 }],
      tapCap: [3, 4, 5],
      tierR: [0, 1, 2],
      displayFilterKnob: ['bilinear', 'catmull', undefined],
      lowTierE: [false, true],
    },
    odd: '"isPhone ||" adds nothing on the page: tapCap is at most 4 on a phone already (fluid-gl.js, shutterTapCap). gpuHot is not asked here, though the hyperbolic twin of this budget (hypFlowLowBlur) asks it, and that one leaves out the low level',
  },
  flatFlowTaps: {
    from: 'src/fluid-gl-render.js:1194-1210',
    dev: 'dev',
    when: 'frame',
    reads: ['tentTravelE', 'fastTouchShut', 'rosetteTouchSpin', 'FLOW_MAX_TAPS', 'planE', 'planE.taps1', 'planE.taps2', 'currentDomain', 'currentDomain.rosette', 'flowTravelE'],
    edges: {
      tentTravelE: [11, 12, 13, 31, 32, 33, 39, 40, 41, 64, 65, 66],
      fastTouchShut: [false, true],
      rosetteTouchSpin: [false, true],
      FLOW_MAX_TAPS: [44],
      planE: [[1, 1], [2, 2], [3, 3], [4, 4], [5, 5], [6, 6], [7, 7], [8, 8], [9, 9], [10, 10], [11, 11], [44, 12], [45, 44], [3, 45]].map(([taps1, taps2]) => ({ taps1, taps2 })),
      currentDomain: [{ rosette: null }, { rosette: { n: 6 } }],
      flowTravelE: [0, 3.5, 3.6, 3.8, 1000],
    },
    odd: '',
  },
  chartShutterTaps: {
    from: 'src/fluid-gl-render.js:1314-1317',
    dev: 'dev',
    when: 'frame',
    reads: ['tapCap', 'tierR', 'displayFilterKnob', 'lowTierE', 'warm', 'nTaps', 'chartTravelPx', 'stepPx'],
    edges: {
      tapCap: [3, 4, 5],
      tierR: [0, 1, 2],
      displayFilterKnob: ['bilinear', 'catmull'],
      lowTierE: [false, true],
      warm: [false, true],
      nTaps: [1, 80],
      chartTravelPx: [0, 3.5, 3.6, 3.7, 13.45, 13.5, 13.6, 200],
      stepPx: [0, 1.8, 2.39, 2.4, 2.41, 3.6, 6.8, 9, 9.06, 9.07, 37.8, 64.8, 97.2, 100, 133.3, 133.4, 250],
    },
    odd: 'its low budget is the flat two-pass shutter\'s rule (flatFlowBudget\'s lowBlurE) written again, "isPhone ||" with it, which the cap\'s own first arm makes moot here',
  },
  uhpCentre: {
    from: 'src/fluid-gl-render.js:1395-1396',
    dev: 'dev',
    when: 'frame',
    reads: ['zoom', 'vBot', 'vTop'],
    edges: { zoom: [1.24, 1.25, 1.26], vBot: [0.04, 9], vTop: [1, 10] },
    odd: 'a tablet here is any touch device that is no phone, by its flags alone',
  },
  uhpProbes: {
    from: 'src/fluid-gl-render.js:1399',
    dev: 'dev',
    when: 'frame',
    reads: ['zoom'],
    edges: { zoom: [1.24, 1.25, 1.26] },
    odd: '',
  },
  hypChildEnterPpt: {
    from: 'src/fluid-gl-render.js:1448-1449,1452-1462',
    dev: 'devNow',
    when: 'frame',
    reads: ['chart', 'args', 'args.dyeOnly', 'cuspCount', 'zoom', 'wallCountH', 'DYE_RES', 'tierR'],
    edges: {
      chart: ['disc', 'uhp', 'klein', 'band'],
      args: [null, { dyeOnly: false }, { dyeOnly: true }],
      cuspCount: [0, 1, 2],
      zoom: [1.09, 1.1, 1.11, 1.19, 1.2, 1.21, 1.24, 1.25, 1.26, 1.37, 1.38, 1.39],
      wallCountH: [11, 12, 13],
      DYE_RES: [511, 512, 513, 1023, 1024, 1025],
      tierR: [0, 1, 2, 3],
    },
    odd: 'in the chain of enterPptH isTouch is asked before refineDisc, so a desktop_high machine with a touch screen gets 2.05 and never 1.65. A tablet here is touch without a phone, by its flags alone. The ink-only mode is read from render\'s args here (ctx.dyeOnly everywhere else in the file) and is false at every caller in src/, so deferDyeOnlyDiscH never holds on the page. The half-plane is asked twice in two spellings: isUhpH, and chart !== \'uhp\' beside it',
  },
  hypChildEnter: {
    from: 'src/fluid-gl-render.js:1463-1469',
    dev: 'none',
    when: 'frame',
    reads: ['hypWasActive', 'shut', 'activePlayOrPaintH', 'zoom', 'highCuspTabletUhp', 'CHILD_PPT_THRESHOLD', 'isUhpH', 'enterPptH', 'stayPptH', 'lowTierH', 'hypFlagOn', 'parentGridH', 'parentGridH.worstPpt'],
    edges: {
      hypWasActive: [false, true],
      shut: [false, true],
      activePlayOrPaintH: [false, true],
      zoom: [1.17, 1.18, 1.19, 1.24, 1.25, 1.26, 1.37, 1.38, 1.39],
      highCuspTabletUhp: [false, true],
      CHILD_PPT_THRESHOLD: [1.45],
      isUhpH: [false, true],
      enterPptH: [1.65, 2.15, 4.5],
      stayPptH: [1.0, 1.35, 1.85, 3.6],
      lowTierH: [false, true],
      hypFlagOn: [false, true],
      parentGridH: [0.99, 1, 1.01, 1.21, 1.22, 1.23, 1.34, 1.35, 1.36, 1.44, 1.45, 1.46, 1.64, 1.65, 1.66, 1.84, 1.85, 1.86, 1.94, 1.95, 1.96, 2.14, 2.15, 2.16, 3.59, 3.6, 3.61, 4.49, 4.5, 4.51].map((worstPpt) => ({ worstPpt })),
    },
    odd: 'the line after this run (BASE 1473) hands stepChildLifecycle wantHypEnter || (hypFlagOn && !lowTierH && hypWasActive && wantHypStay): left in the engine, see the report',
  },
  flowShortPasses: {
    from: 'src/fluid-gl-render.js:1645-1649',
    dev: 'devNow',
    when: 'frame',
    reads: ['G', 'G.chartId', 'fastTouchShut'],
    edges: {
      G: [{ chartId: 0 }, { chartId: 1 }, { chartId: 2 }],
      fastTouchShut: [false, true],
    },
    odd: 'a tablet here is touch or the class tablet_high (bloomFast: the class alone; hypChildEnterPpt: touch alone). The half-plane is G.chartId === 1 here and chart === \'uhp\' in hypChildEnterPpt, two spellings of one question in one file',
  },
  hypFlowLowBlur: {
    from: 'src/fluid-gl-render.js:1659',
    dev: 'dev',
    when: 'frame',
    reads: ['tapCap', 'tierR', 'gpuHot', 'G', 'G.chartId', 'wPx', 'hPx', 'displayFilterKnob', 'stepRateKnob'],
    edges: {
      tapCap: [3, 4, 5],
      tierR: [0, 1, 2],
      gpuHot: [false, true],
      G: [{ chartId: 0 }, { chartId: 1 }, { chartId: 2 }],
      wPx: [2100, 2150, 2200, 2250, 2300],
      hPx: [1000],
      displayFilterKnob: ['bilinear', 'catmull'],
      stepRateKnob: [1, 2, 3],
    },
    odd: 'not the flat shutter\'s rule (flatFlowBudget): this one adds the hot card and the tablet\'s large half-plane, and of the low level asks the half rate alone, leaving out "governor off and bilinear". The phone flag adds nothing on the page: tapCap is at most 4 on a phone (fluid-gl.js, shutterTapCap)',
  },
  flowPasses: {
    from: 'src/fluid-gl-render.js:1695-1716',
    dev: 'dev',
    when: 'frame',
    reads: ['fastTouchShut', 'tabletUhpFlow', 'lowBlur', 'tentTravel', 'FLOW_MAX_TAPS', 'shortPasses'],
    edges: {
      fastTouchShut: [false, true],
      tabletUhpFlow: [false, true],
      lowBlur: [false, true],
      // (each number a rounding edge of one arm's n1Raw stands at, found by search: 0.506, 1.5895, 1.6165, 3.275,
      //  3.5605, 3.629; the rest spread over the arms' ranges, with -1 for the guard Math.max(0, …))
      tentTravel: [-1, 0, 0.25, 0.506, 0.9025, 1, 1.1025, 1.5895, 1.6165, 2.25, 3.275, 3.5605, 3.629, 4, 6.25, 9, 16, 25, 36, 49, 64, 100, 115, 144, 175, 200, 400, 900, 1600, 2500, 5000],
      FLOW_MAX_TAPS: [44, 6, 21],
      shortPasses: [false, true],
    },
    odd: 'a phone\'s floor of 2 taps never decides: its n1Raw is 1.5 at least, which Math.round makes 2. FLOW_MAX_TAPS - 1 (43) and FLOW_MAX_TAPS (44) never bind on the page: n1 is at most 20 (the edges try 6 and 21 to hold the text)',
  },
  hypLowTier: {
    from: 'src/fluid-gl-render.js:1782',
    dev: 'none',
    when: 'frame',
    reads: ['stepRateKnob', 'perfGovernor', 'useBilinear'],
    edges: { stepRateKnob: [1, 2, 3, undefined], perfGovernor: [true, false, undefined], useBilinear: [0, 1, 2] },
    odd: 'sphereLowTier\'s rule, written again',
  },
});
