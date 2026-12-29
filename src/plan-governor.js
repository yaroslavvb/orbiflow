// plan-governor.js — the governor's decisions by device and by level, moved word for word out of src/governor.js.
//
// His word, Sun 13 Dec 2026, 12:06: "The 706 places to decide how to draw frame is too much. It needs to be
// centralized" (request p-2aaa7589-1213-1046-r7, lane Q). Each lever below is a run of the governor's old lines at
// df5c945, as a pure function of the device and of plain facts; the governor calls it where the lines stood and keeps
// every effect, its windows, its latches and the rule for when a level switches. What each lever reads, and the grid
// it is proven on against its old lines: LEVERS, and test/plan-governor.test.js. The steps: the head of
// tools/lib/plan-proof.mjs.
//
// THE DEVICE A LEVER IS HANDED. The governor holds its device as two flags and the class of its card: the phone flag,
// the touch flag (with a touch that lasts: effectiveIsTouch()), and gpuInfo, the profile classifyGpu gave (the class's
// name, where its levels start, its floor and its ceilings, whether it is locked). Its view (src/device-profile.js
// deviceView) is made of the flags as it holds them and of the profile's class, and made again wherever one of them
// is set. How the old text's names of the device are bound here:
//   gpuInfo.gpuClass     `const { gpuClass } = dev`, beside the flags the lever reads, where the lines read the class
//                        alone of gpuInfo: the class under the one name every plan module gives it. The profile's
//                        levels come as s.gpuInfo, in the levers that read them, and no lever reads both
//   effectiveIsTouch()   `effectiveIsTouch = dev.isTouch`: the view is made of that call's answer, so the call's
//                        parentheses go (the one change a line may see: the page's step 3)
// The old names stand in test/legacy/plan-governor.mjs. Since the move, the levers' wave 3 has made the text simpler
// only where no value of any lever moved (node tools/plan-space.mjs --diff <commit>): the class's one name, above;
// tierPreset's knobs written once each, by the level; a row for the base of the solver's turns (BASE_ITERS); and a
// row for the reason of a release, by class (RELEASE_REASONS).

export const BASE = 'df5c945';

/**
 * A row: a value that the device alone decides, made once. It is a list of pairs, [group, value]; the row's value is
 * the value of the first group that holds, and its last group is 'any', which always holds. The governor's groups:
 * the phone, by its flag, and a class, by its name (rowOf, below, reads them).
 *
 * BASE_ITERS: the base of the pressure solver's turns where nothing else gives one, fewer on a phone. The lever
 * baseIters and tierPreset's own fallback ask it: the governor wrote this rule in both places.
 * RELEASE_REASONS: the reason a release of a held level gives, by class (the lever releaseReason).
 */
const BASE_ITERS = Object.freeze([Object.freeze(['phone', 10]), Object.freeze(['any', 14])]);
const RELEASE_REASONS = Object.freeze([
  Object.freeze(['mobile_mid', 'auto-reset']),
  Object.freeze(['desktop_igpu', 'auto-reset']),
  Object.freeze(['any', null]),
]);

/**
 * The value a row gives a device, by its phone flag and its class (tierPreset holds the flag alone, and no view: it
 * hands no class, and its row names none). It makes nothing at a call, and it reads no bound of the row: past the
 * row's end `row[i]` is undefined, and reading its group throws.
 */
function rowOf(row, isPhone, gpuClass) {
  for (let i = 0; ; i++) {
    const group = row[i][0];
    if (group === 'any' || (group === 'phone' ? isPhone : group === gpuClass)) return row[i][1];
  }
}

/** Return the hardware-validated knob preset for Tier 0 (`full`), Tier 1 (`balanced`), Tier 2 (`smooth`), or Tier 3 (`least`). */
export function tierPreset(tier, { baseIters = 14, isPhone = false } = {}) {
  const iters0 = Number.isFinite(baseIters) && baseIters > 0 ? baseIters : rowOf(BASE_ITERS, isPhone);
  // Each knob by the level, in one record made at each call, its fields in the order the governor walks them: levels 1
  // to 3 (`low`) part from level 0 (`full`, and any other value), levels 2 and 3 (`t2`) from level 1 where they differ,
  // and level 3 (`least`) from level 2 in the size of the fluid's picture. Two knobs are the same at every level.
  const least = tier === 3, t2 = tier === 2 || least, low = tier === 1 || t2;
  return {
    'fluid.pressureIters': low ? (t2 ? 5 : 6) : iters0,
    'fluid.dyeAdvect': low ? 'semilag' : 'maccormack',
    'fluid.shutterTaps': low ? 4 : 8,
    'fluid.stepRate': 1,
    // (.38 of the pixels, whatever the pane: levels 1 and 2 draw a picture of one size and cost a small card the same.
    // Who is ever given this level: plan-late.js)
    'fluid.drsScale': least ? 0.62 : 1,
    'fluid.displayFilter': t2 ? 'bilinear' : 'catmull',
    'fluid.cuspCadence': low ? (t2 ? 'zoom' : 'half') : 'auto',
    // (fewer taps, in two passes as at tier 0: 8 and 9 of them lay 72 moments at equal distances over the step, 6
    // and 7 lay 42. One pass laid 8 or 6: that many copies of the picture, in the middle of the scroll that the
    // quality dropped in. His note of Fri 11 Dec 2026, 17:57: "When the quality setting drops, and the meter flags
    // ghosting, well, this should be fixed")
    'chain.blurPasses': 2,
    'chain.blurTaps': low ? (t2 ? 6 : 8) : 12,
    'gl3.meshLod': low ? 'coarse' : 'full',
  };
}

/**
 * The knobs a level sets: tierPreset (above, moved whole, with its parameters: src/governor.js gives it out still),
 * asked as the governor asked it when it set a level, with the level, the base of the pressure solver's turns, and
 * the device's phone flag.
 */
export function levelLevers(dev, s) {
  const { isPhone } = dev;
  const { tier, baseIters } = s;
  return tierPreset(tier, { baseIters, isPhone });
}

const INITIAL_AUTO_REASONS = {
  desktop_high: 'gpu-desktop-high',
  desktop_igpu: 'gpu-desktop-igpu',
  mobile_low: 'gpu-mobile-low',
};

/**
 * The reason a state resolved from the class's profile carries (the telemetry's word for why the level is what it is):
 * the one its caller gives, else the class's own (the table above, moved whole), else 'init'. The old line was a field
 * of the record the governor's resolveAutoState returned: the lever returns the record of that one field.
 */
export function reasons(dev, s) {
  const { gpuClass } = dev;
  const { autoReason } = s;
  return {
      reason: autoReason || INITIAL_AUTO_REASONS[gpuClass] || 'init',
  };
}

/**
 * The base of the pressure solver's turns where neither the governor's caller nor the knob's definition gives one:
 * fewer on a phone (the row BASE_ITERS, which tierPreset's fallback reads too). It is the last line of the governor's
 * resolveBaseIters, after those two; it reads nothing of s.
 */
export function baseIters(dev, s) {
  const { isPhone } = dev;
  return rowOf(BASE_ITERS, isPhone);
}

/**
 * How deep the memory of a hard view goes: the level the governor stands at when it records the view, but never past
 * level 1, nor past the class's ceiling. (The governor keeps the deeper of this and what it held for the view, and
 * starts the view's next motion there.)
 */
export function learnedTier(dev, s) {
  const { tier, gpuInfo } = s;
    const nextLearned = Math.min(tier, Math.min(1, gpuInfo.maxTier));
  return nextLearned;
}

/**
 * The reason a release of a held level gives (setTier('auto'): the address's or the debug bar's level let go), by class:
 * 'auto-reset' for two classes, none for the others, which then take the reason of the state they start in (the lever
 * reasons): the row RELEASE_REASONS. It reads nothing of s.
 */
export function releaseReason(dev, s) {
  const { isPhone, gpuClass } = dev;
  return rowOf(RELEASE_REASONS, isPhone, gpuClass);
}

/**
 * Which of a sample's skips count, and as what, before they go into the window: by the meter that reports them (the
 * screen's word, 'shown'; the handover; the page's own clock), the touch of the moment and the class. `out` gets every
 * name the old lines set, and the governor reads each where it read the name.
 */
export function skipEvidence(dev, s, out) {
  const { gpuClass } = dev, effectiveIsTouch = dev.isTouch;
  const { curBy, dShown, dFrames, dClockSkips, dGpuShownSkips, dSkips } = s;
    const byShown = curBy === 'shown';
    const byHandover = curBy === 'handover';
    const touchNow = effectiveIsTouch;
    const isDesktopIgpu = gpuClass === 'desktop_igpu';
    const allowClock = !byShown && (touchNow || isDesktopIgpu);
    const bucketDenom = byShown ? Math.max(dShown, dFrames) : dFrames;
    const bucketClockSkips = allowClock ? dClockSkips : 0;
    const bucketGpuSkips = byShown
      ? dGpuShownSkips
      : ((touchNow || isDesktopIgpu) ? (byHandover ? Math.max(dSkips, dClockSkips) : dClockSkips) : 0);
  out.byShown = byShown;
  out.byHandover = byHandover;
  out.touchNow = touchNow;
  out.isDesktopIgpu = isDesktopIgpu;
  out.allowClock = allowClock;
  out.bucketDenom = bucketDenom;
  out.bucketClockSkips = bucketClockSkips;
  out.bucketGpuSkips = bucketGpuSkips;
  return out;
}

/**
 * Whether the window's skips may step the level down at all, and count in its rate: always by the screen's word;
 * else on a touch device or an integrated card, by the handover, or by the clock once the window holds a late frame
 * of it. It reads what skipEvidence said of the sample, and the window's late frames of the clock.
 */
export function windowTrigger(dev, s) {
  const { byShown, touchNow, isDesktopIgpu, byHandover, winClockSkips } = s;
    const canTrigger = byShown || ((touchNow || isDesktopIgpu) && (byHandover || winClockSkips > 0));
  return canTrigger;
}

/**
 * The share of a window's frames that, late, steps the level down: by the meter that reports and the class. The
 * numbers are the governor's constants (GOVERNOR_CONSTANTS in src/governor.js, which stay its own): they come in as
 * s.C, under the old name.
 */
export function stepDownRate(dev, s) {
  const { byShown, C, isDesktopIgpu } = s;
    const stepDownThresh = byShown ? C.STEP_DOWN_SHOWN_RATE : (isDesktopIgpu ? C.STEP_DOWN_IGPU_RATE : C.STEP_DOWN_HANDOVER_RATE);
  return stepDownThresh;
}

/**
 * The lowest level the class may reach now: its extreme ceiling where the window's late frames reach the extreme
 * rate, else its ordinary one; and a print that is no fluid goes no lower than the class's ceiling for such prints.
 * The profile's levels come as s.gpuInfo, the governor's constants as s.C.
 */
export function tierCeiling(dev, s) {
  const { gpuSkipRate, C, gpuInfo, isFluid } = s;
    const baseMaxTier = gpuSkipRate >= C.EXTREME_GPU_SKIP_RATE ? gpuInfo.extremeMaxTier : gpuInfo.maxTier;
    const effMaxTier = !isFluid && Number.isFinite(gpuInfo.nonFluidMaxTier) ? Math.min(baseMaxTier, gpuInfo.nonFluidMaxTier) : baseMaxTier;
  return effMaxTier;
}

/**
 * The lowest level a level taken ahead of motion may reach: the class's ordinary ceiling, and for a print that is no
 * fluid no lower than the class's ceiling for such prints. The record the page hands with the motion comes as s.ctx
 * (null where it is null), the profile's levels as s.gpuInfo.
 */
export function motionCeiling(dev, s) {
  const { ctx, gpuInfo } = s;
    const maxTierNow = (ctx?.isFluid === false && Number.isFinite(gpuInfo.nonFluidMaxTier))
      ? Math.min(gpuInfo.maxTier, gpuInfo.nonFluidMaxTier) : gpuInfo.maxTier;
  return maxTierNow;
}

/**
 * The level a hard motion is given before any skip, and the level the governor wants ahead of the motion: a motion
 * the page calls hard is given level 1 (or the hint's) under the ceiling, on a phone, a touch device or an integrated
 * card; and what the governor learned of the view, where that is deeper. `out` gets both names.
 *
 * Not on an iPad since Mon 28 Dec 2026. Its level 1 takes little off its card there: of the pixels of a drag an eighth to
 * a fifth (tools/perf/budget.mjs, a tablet), and by the times of the passes in the Jets of ∗642 10.1 ms for 10.9 in the
 * half-plane and 10.2 for 10.1 on the band. What it does have is half the moments to an exposure, and he had it for long: fourteen of his episodes one morning went by at
 * it after one quick drag of the Scrolls (docs/reports/fixes-that-wait/quality-controllers.md, qc-2). A card of its kind
 * that is late gets a softer picture (src/plan-late.js).
 */
export function anticipatedTier(dev, s, out) {
  const { isPhone, gpuClass } = dev, effectiveIsTouch = dev.isTouch;
  const { hardHint, maxTierNow, ctx, learned } = s;
    const predicted = (hardHint && gpuClass !== 'tablet_high' && (isPhone || effectiveIsTouch || gpuClass === 'desktop_igpu'))
      ? Math.min(maxTierNow, Math.max(1, ctx.hardTier || 1)) : 0;
    const wantTier = Math.min(maxTierNow, Math.max(learned, predicted));
  out.predicted = predicted;
  out.wantTier = wantTier;
  return out;
}

export const LEVERS = Object.freeze({
  levelLevers: {
    from: 'src/governor.js:137-168',
    dev: 'dev',
    when: 'event',
    reads: ['tier', 'baseIters'],
    edges: {
      tier: [0, 1, 2, 3],
      baseIters: [undefined, null, NaN, Infinity, '14', -1, 0, 1, 10, 14],
    },
    odd: 'the phone\'s fallback of the base (10 on a phone, 14 elsewhere) is not reached from the page: the governor hands the base it resolved, which there is its caller\'s or the knob\'s, a positive number; the same fallback is written a second time where the base is resolved (src/governor.js:216 at df5c945, the lever baseIters; in this module the two read one row since the levers\' wave 3, BASE_ITERS). Two knobs are the same at every level: fluid.stepRate 1 and chain.blurPasses 2 (and until level 3, of Wed 23 Dec 2026, fluid.drsScale 1). The default isPhone = false of the head is never taken here: a view\'s phone flag is a boolean. Level 2\'s fluid.displayFilter \'bilinear\' is put back to \'catmull\' for the sizes of the grids by the fluid, unless its class is mobile_low (src/fluid-gl.js 846-849 at df5c945, lane A\'s gridDisplayFilter)',
  },
  reasons: {
    from: 'src/governor.js:171-175,331',
    dev: 'dev',
    when: 'event',
    reads: ['autoReason'],
    edges: { autoReason: [null, undefined, '', 'auto-reset', 'reclassify', 'touch-active'] },
    odd: 'tablet_high and mobile_mid have no reason of their own: they start with \'init\', as a class no rule knows does, where the other three classes are named',
  },
  baseIters: {
    from: 'src/governor.js:216',
    dev: 'dev',
    when: 'event',
    reads: [],
    edges: {},
    odd: 'one rule written in three places: here, in tierPreset\'s head (line 137 at df5c945, the lever levelLevers), and in the fluid\'s own start, whose knob\'s definition is what this governor reads first on the page (src/fluid-loop.js). Here and in tierPreset it is one row since the levers\' wave 3, BASE_ITERS',
  },
  learnedTier: {
    from: 'src/governor.js:295',
    dev: 'none',
    when: 'event',
    reads: ['tier', 'gpuInfo', 'gpuInfo.maxTier'],
    edges: {
      tier: [0, 1, 2, 3],
      gpuInfo: [{ maxTier: 0 }, { maxTier: 1 }, { maxTier: 2 }],
    },
    odd: '',
  },
  releaseReason: {
    from: 'src/governor.js:386',
    dev: 'dev',
    when: 'event',
    reads: [],
    edges: {},
    odd: 'tablet_high is a class that is not locked too, and gets no \'auto-reset\': its release says \'init\' (the lever reasons)',
  },
  skipEvidence: {
    from: 'src/governor.js:459-468',
    dev: 'dev',
    when: 'frame',
    reads: ['curBy', 'dShown', 'dFrames', 'dClockSkips', 'dGpuShownSkips', 'dSkips'],
    edges: {
      curBy: ['shown', 'handover', 'clock', ''],
      dShown: [0, 29, 31],
      dFrames: [0, 30],
      dClockSkips: [0, 2, 5],
      dGpuShownSkips: [0, 3],
      dSkips: [1, 4],
    },
    odd: 'on a desk that is no integrated card, no skip counts but those the screen reports: by the handover or by the clock its bucket\'s skips are 0, so the window never steps it down (a touch that lasts makes it a touch device here, and then they count)',
  },
  windowTrigger: {
    from: 'src/governor.js:486',
    dev: 'none',
    when: 'frame',
    reads: ['byShown', 'touchNow', 'isDesktopIgpu', 'byHandover', 'winClockSkips'],
    edges: {
      byShown: [false, true],
      touchNow: [false, true],
      isDesktopIgpu: [false, true],
      byHandover: [false, true],
      winClockSkips: [-1, 0, 1],
    },
    odd: '',
  },
  stepDownRate: {
    from: 'src/governor.js:491',
    dev: 'none',
    when: 'frame',
    reads: ['byShown', 'C', 'C.STEP_DOWN_SHOWN_RATE', 'C.STEP_DOWN_IGPU_RATE', 'C.STEP_DOWN_HANDOVER_RATE', 'isDesktopIgpu'],
    edges: {
      byShown: [false, true],
      // (the governor's own constants, and three that tell the arms apart)
      C: [
        { STEP_DOWN_SHOWN_RATE: 0.06, STEP_DOWN_HANDOVER_RATE: 0.15, STEP_DOWN_IGPU_RATE: 0.06 },
        { STEP_DOWN_SHOWN_RATE: 0.01, STEP_DOWN_HANDOVER_RATE: 0.02, STEP_DOWN_IGPU_RATE: 0.03 },
      ],
      isDesktopIgpu: [false, true],
    },
    odd: 'with the governor\'s constants two of the three arms give one number: STEP_DOWN_SHOWN_RATE and STEP_DOWN_IGPU_RATE are both 0.06 (and so is STEP_DOWN_CLOCK_RATE, read where the clock triggers): only the handover\'s 0.15 differs',
  },
  tierCeiling: {
    from: 'src/governor.js:492-493',
    dev: 'none',
    when: 'frame',
    reads: ['gpuSkipRate', 'C', 'C.EXTREME_GPU_SKIP_RATE', 'gpuInfo', 'gpuInfo.extremeMaxTier', 'gpuInfo.maxTier', 'gpuInfo.nonFluidMaxTier', 'isFluid'],
    edges: {
      gpuSkipRate: [0, 0.17, 0.18, 0.19, 0.5],
      C: [{ EXTREME_GPU_SKIP_RATE: 0.18 }],
      // (the profiles classifyGpu gives, a ceiling for other prints that is no number, and one above the ordinary)
      gpuInfo: [
        { maxTier: 0, extremeMaxTier: 0, nonFluidMaxTier: 0 },
        { maxTier: 1, extremeMaxTier: 2, nonFluidMaxTier: 1 },
        { maxTier: 2, extremeMaxTier: 2, nonFluidMaxTier: 1 },
        { maxTier: 2, extremeMaxTier: 2, nonFluidMaxTier: 2 },
        { maxTier: 1, extremeMaxTier: 2, nonFluidMaxTier: undefined },
        { maxTier: 1, extremeMaxTier: 2, nonFluidMaxTier: 3 },
      ],
      isFluid: [true, false],
    },
    odd: 'the same ceiling by print is written again for a level taken ahead of motion (the lever motionCeiling) with another test, `ctx?.isFluid === false` where this line has `!isFluid`, and without the extreme ceiling. It is a decision by print in the governor\'s words: its caller hands isFluid as the page\'s fluidy() (the Fluid, the Jets, the Ripples)',
  },
  motionCeiling: {
    from: 'src/governor.js:575-576',
    dev: 'none',
    when: 'frame',
    reads: ['ctx', 'ctx.isFluid', 'gpuInfo', 'gpuInfo.nonFluidMaxTier', 'gpuInfo.maxTier'],
    edges: {
      ctx: [null, {}, { isFluid: true }, { isFluid: false }, { isFluid: 0 }],
      gpuInfo: [
        { maxTier: 0, nonFluidMaxTier: 0 },
        { maxTier: 1, nonFluidMaxTier: 1 },
        { maxTier: 2, nonFluidMaxTier: 1 },
        { maxTier: 2, nonFluidMaxTier: 2 },
        { maxTier: 1, nonFluidMaxTier: undefined },
        { maxTier: 1, nonFluidMaxTier: 3 },
      ],
    },
    odd: 'the window\'s ceiling (the lever tierCeiling) written again with another test: it never takes the extreme ceiling, and it asks `ctx?.isFluid === false` where that asks `!isFluid`, so a motion whose record says nothing of the print is taken for a fluid here. And on the page it decides nothing: the level wanted ahead of motion is at most 1 (no caller hands a hint, and the memory of a view stops at 1: the levers anticipatedTier and learnedTier), and where it is asked the governor is not locked, so its class is one whose two ceilings are 1 or more',
  },
  anticipatedTier: {
    from: 'src/governor.js:578-580',
    dev: 'dev',
    when: 'frame',
    reads: ['hardHint', 'maxTierNow', 'ctx', 'ctx.hardTier', 'learned'],
    edges: {
      hardHint: [false, true],
      maxTierNow: [0, 1, 2],
      // (the page never hands a hint of its own: {} is its case; null as the old text allows a null record, which
      // then throws where the hint is read, in both)
      ctx: [{}, { hardTier: 0 }, { hardTier: 1 }, { hardTier: 2 }, { hardTier: 3 }, { hardTier: -1 }, { hardTier: NaN }, null],
      learned: [0, 1, 2],
    },
    odd: '`isPhone ||` adds nothing: a phone is a touch device in every view (the governor makes a phone\'s touch true). The hint\'s fallback `|| 1` stands under Math.max(1, …), so a missing hint and a hint of 0 give 1 either way; and no caller hands a hint (the page\'s noteMotion gives workloadKey, hardMotion, isFluid): a hard motion is always given level 1 under the ceiling',
  },
});
