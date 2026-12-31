// governor.js — adaptive reduced-quality tier governor for low-tier mobile GPUs and sustained GPU drops: which level of
// quality the page draws at, 0 (`full`) to 3, how much softer its picture is beside that, and when they change. The device it
// goes by is governor-device.js, the last three seconds of the skip meter are governor-window.js, when a late card's picture
// gets softer and sharper again is governor-softer.js, and what is decided by device and by level is its plan,
// src/plan-governor.js, and for a card that stays late src/plan-late.js. Zero per-frame allocations in `sample()` (500 ms
// throttled sampling, preallocated 6-bucket ring).

import { defineFlag, flag, onFlagsChange } from './flags.js';
import { readLocationPart } from './perf.js';
import { setKnob, setKnobs, knobDefs } from './knobs.js';
import { createGovernorDevice } from './governor-device.js';
import { createSkipWindow } from './governor-window.js';
import { createSofter } from './governor-softer.js';
import {
  levelLevers, reasons, baseIters, learnedTier, releaseReason, skipEvidence, windowTrigger, stepDownRate, tierCeiling, motionCeiling,
  anticipatedTier,
} from './plan-governor.js';
import { arrears, hasRoom, lateness, softerAt, SOFTER } from './plan-late.js';
import { nowMs } from './browser.js';

// (the detection, the classification and the preset keep the names this module gave them)
export { detectGovernorDevice, readGlRenderer, classifyGpu } from './device-profile.js';
export { tierPreset } from './plan-governor.js';

defineFlag('perf.governor', true, {
  desc: 'Adaptive reduced-quality tier governor for low-tier mobile GPUs and sustained GPU drops',
});

export const GOVERNOR_CONSTANTS = Object.freeze({
  SAMPLE_INTERVAL_MS: 500,
  WINDOW_BUCKETS: 6,
  GRACE_MS: 1000,
  TRANSITION_SUPPRESS_MS: 1500,
  STALE_GAP_MS: 3000,
  MIN_WINDOW_FRAMES: 60,
  MIN_WINDOW_GPU_SKIPS: 4,
  WARMUP_MIN_FRAMES: 20,
  WARMUP_MIN_GPU_SKIPS: 3,
  STEP_DOWN_SHOWN_RATE: 0.06,
  STEP_DOWN_HANDOVER_RATE: 0.15,
  STEP_DOWN_IGPU_RATE: 0.06,
  STEP_DOWN_CLOCK_RATE: 0.06,
  EXTREME_GPU_SKIP_RATE: 0.18,
  STEP_UP_MAX_RATE: 0.008,
  STEP_UP_CALM_FRAMES: 900,
  COOLDOWN_DROP1_MS: 20000,
  COOLDOWN_DROP2_MS: 60000,
  LATCH_DROPS: 2,
  REST_RECOVER_MS: 4000,
  THRASH_GUARD_WINDOW_MS: 6500,
  LATE_WAIT_MS: 20000,
  TRIAL_LOOKS: 8,
  TRIAL_LEFT: 0.75,
  // (a softer picture, governor-softer.js: what is left of the card's lateness after a step, so that the next needs two late times
  // more. In looks, half a second each, how long all is on time before it is a step sharper: at first, at the most, and after a
  // rest of RESTED_MS. And within SHARPER_STOOD_MS such a step has not been too much)
  STEP_LEFT: 0.6,
  SHARPER_LOOKS: 40,
  SHARPER_MOST: 600,
  SHARPER_RESTED: 4,
  SHARPER_STOOD_MS: 20000,
  RESTED_MS: 120000,
});

// (what a lever of the plan that reads nothing but the device is handed)
const NO_FACTS = Object.freeze({});

/** The level a word asks for, { mode, tier }, `auto` among them; null where it says none. */
function levelOf(word) {
  const s = String(word).trim().toLowerCase();
  if (s === 'auto') return { mode: 'auto', tier: null };
  return /^[0-3]$/.test(s) ? { mode: 'manual', tier: Number(s) } : null;
}

/** Parse `?tier=auto|0|1|2|3` from `search` and `hash` (hash overrides search, matching flags.js/knobs.js). */
export function parseTierConfig(search = readLocationPart('search'), hash = readLocationPart('hash')) {
  let out = { mode: 'auto', tier: null, explicit: false };
  for (const [raw, prefix] of [[search, /^\?/], [hash, /^#/]]) {
    for (const v of new URLSearchParams(String(raw || '').replace(prefix, '')).getAll('tier')) {
      const asked = levelOf(v);
      if (asked) out = { ...asked, explicit: true };
    }
  }
  return out;
}

/** What sets the knobs of a level (levelLevers) on this device: with `opts.knobs`, or the page's own knobs. */
function createTierKnobs(opts, device) {
  const api = {
    setKnob: typeof opts.knobs?.setKnob === 'function' ? opts.knobs.setKnob : setKnob,
    setKnobs: typeof opts.knobs?.setKnobs === 'function' ? opts.knobs.setKnobs : setKnobs,
    knobDefs: typeof opts.knobs?.knobDefs === 'function' ? opts.knobs.knobDefs : knobDefs,
  };
  const defsNow = () => { try { return api.knobDefs(); } catch { return null; } };

  // The base of the pressure solver's turns: the caller's, else the knob's own, else the plan's.
  function basePressureIters() {
    if (Number.isFinite(opts.baseIters) && opts.baseIters > 0) return opts.baseIters;
    const def = defsNow()?.['fluid.pressureIters']?.def;
    return Number.isFinite(def) ? def : baseIters(device.view, NO_FACTS);
  }

  return function setKnobsOf(tier, softer) {
    const preset = levelLevers(device.view, { tier, baseIters: basePressureIters() });
    const defs = defsNow(), isThere = (name) => !defs || Object.prototype.hasOwnProperty.call(defs, name);
    if (isThere('fluid.softer')) preset['fluid.softer'] = softer;
    if (!isThere('fluid.cuspCadence')) delete preset['fluid.cuspCadence'];
    try {
      api.setKnobs(preset);
    } catch {
      for (const [name, val] of Object.entries(preset)) {
        try { api.setKnob(name, val); } catch { /* ignore unknown knob */ }
      }
    }
  };
}

/** Create the adaptive reduced-quality tier governor instance. */
export function createGovernor(opts = {}) {
  const C = GOVERNOR_CONSTANTS;
  const nowFn = typeof opts.now === 'function' ? opts.now : nowMs;
  const timeOf = (t) => (Number.isFinite(t) ? t : nowFn());
  const onTierChange = typeof opts.onTierChange === 'function' ? opts.onTierChange : null;
  const onSofterChange = typeof opts.onSofterChange === 'function' ? opts.onSofterChange : null;
  const device = createGovernorDevice(opts);
  const setKnobsOf = createTierKnobs(opts, device);
  const win = createSkipWindow(C), { look } = win;

  // The level, how it came to be, and what the governor's own steps down have cost: two of them latch it.
  let tier = 0, mode = 'auto', reason = 'init', transitions = 0;
  let dropCount = 0, latched = false, cooldownUntil = 0;
  // No look before these: a second after a switch, and a while across a zoom's or a chart's transition.
  let graceUntil = -Infinity, suppressUntil = -Infinity;
  // The view in motion (`curWorkloadKey`), the levels that hard ones were left at, and the motions that flipped the level.
  const hardWorkloads = new Map();
  let curWorkloadKey = '', lastMotionAt = -Infinity, suppressLearnedUntil = -Infinity;
  let motionFlipWindowStart = -Infinity, motionFlipCount = 0;
  let anticipatedDuringMotion = false, motionOnlyDrop = false;
  // When the governor moved the level of its own accord, lately: two such moves are enough (THRASH_GUARD_WINDOW_MS).
  const recentAutoTransitions = [];
  // A card that stays late is given what lies past its class (stepPast): how far behind it is, by the looks at the meter (at 1 it is
  // given it); how often it was, and until when it keeps it; and where the card does not tell its time, the trial of it: the looks to
  // go, what was lost for every picture drawn before, and from when on it is given again what a trial has taken back.
  let behind = 0, timesLate = 0, lateUntil = -Infinity, trialLooks = 0, trialLost = 0, againFrom = -Infinity;
  // Any other card gives up its picture's fineness first, a step at a time, and has it back (governor-softer.js). `shown`: the step
  // that the knobs were set to last; `lookedAt`: the look before.
  // `elsewhere`: how far behind the card is with another pane's pictures, while the pattern is not in sight.
  const ladder = createSofter(C);
  let shown = 0, lookedAt = -Infinity, elsewhere = 0;

  /** The level stands where it is: somebody holds it, the card's class locks it, or the governor is off. */
  const isHeld = () => mode === 'manual' || mode === 'locked' || flag('perf.governor') !== true;

  function pruneAutoTransitions(ts) {
    const cutoff = ts - C.THRASH_GUARD_WINDOW_MS;
    while (recentAutoTransitions.length > 0 && recentAutoTransitions[0] < cutoff) recentAutoTransitions.shift();
    return recentAutoTransitions.length;
  }

  // ---- the level

  /** What the page is told of it. */
  function snapshot() {
    maybeProbeGl();
    const { gpuInfo } = device;
    return {
      tier, mode, gpuClass: gpuInfo.gpuClass, renderer: device.renderer, reason,
      floorTier: gpuInfo.floorTier, maxTier: gpuInfo.maxTier, recentGpuSkipPct: win.skipPct,
      transitions, latched, learnedMotionTier: learnedHere(), motionAnticipated: anticipatedDuringMotion,
      touchActive: device.touchActive, isTouch: device.isTouch(), softer: softerHere(), size: SOFTER[softerHere()].size,
    };
  }
  /** The step that the picture is softer by at this level. */
  function softerHere() { return softerAt(device.view, tier, ladder.steps); }
  function setLevelKnobs() { shown = softerHere(); setKnobsOf(tier, shown); }

  // The level is another one: its knobs are set, and the page is told.
  function showTier() {
    setLevelKnobs();
    onTierChange?.(snapshot());
    return true;
  }

  /** The next picture is as soft as the ladder has it now, and the page is told where that is another size or another ink. */
  function showSofter(why) {
    const was = shown;
    if (softerHere() === was) return;
    setLevelKnobs();
    onSofterChange?.(SOFTER[shown], SOFTER[was], why);
  }

  // The governor's own move of the level, by what it saw or learned: counted, timed, and with a window begun again.
  function moveTo(next, why, ts) {
    tier = next; reason = why; transitions++;
    pruneAutoTransitions(ts);
    recentAutoTransitions.push(ts);
    win.reset();
    behind = 0;
    return showTier();
  }

  // The level the device starts at (`autoReason`: why it is asked for again).
  function startTier(autoReason = null) {
    if (flag('perf.governor') !== true) {
      tier = 0; mode = 'locked'; reason = 'flag-disabled';
      return;
    }
    const { gpuInfo } = device;
    tier = gpuInfo.startTier;
    mode = gpuInfo.locked ? 'locked' : 'auto';
    reason = reasons(device.view, { autoReason }).reason;
  }

  // The level somebody asked for, or let go (`prevTier`: the one before), and a whole picture: its knobs are set in any case.
  function settleTier(prevTier) {
    const was = shown;
    ladder.reset();
    setLevelKnobs();
    if (tier !== prevTier) {
      transitions++;
      onTierChange?.(snapshot());
    } else if (was) onSofterChange?.(SOFTER[shown], SOFTER[was], reason);
  }

  // Asks a context for the card's name, until one answers. If nothing has moved the level yet, it starts where the class does.
  function maybeProbeGl() {
    if (!device.probe() || !device.take(device.classify()) || mode === 'manual' || transitions !== 0) return;
    const prevTier = tier;
    startTier();
    if (tier !== prevTier) showTier();
  }

  function setTier(next) {
    maybeProbeGl();
    const asked = typeof next === 'number' || typeof next === 'string' ? levelOf(next) : null;
    if (!asked) return snapshot();

    const prevTier = tier;
    win.reset({ resetPct: true });
    forgetLateness();
    motionOnlyDrop = false;
    if (asked.mode === 'manual') {
      ({ tier, mode } = asked);
      reason = 'manual';
    } else {
      dropCount = 0; latched = false; cooldownUntil = 0; suppressUntil = -Infinity;
      hardWorkloads.clear(); suppressLearnedUntil = -Infinity;
      motionFlipWindowStart = -Infinity; motionFlipCount = 0; anticipatedDuringMotion = false;
      recentAutoTransitions.length = 0;
      startTier(releaseReason(device.view, NO_FACTS));
    }
    settleTier(prevTier);
    return snapshot();
  }

  // ---- a look at the meter

  // (what was late before does not count as much as what is late now; the half that a card which needed level 3 is given for a new print
  // stays: resetForSwitch, which the page calls just before this)
  function resetWindow(t) {
    win.reset({ resetPct: true, unsync: true });
    behind = Math.min(behind, 0.5);
    ladder.eased();
    graceUntil = Math.max(graceUntil, timeOf(t) + C.GRACE_MS);
  }

  /** Suppress motion/skip downgrades for `ms` (default 1500 ms) across zoom/orbifold/chart transitions. */
  function suppressMotionAdaptation(ms = C.TRANSITION_SUPPRESS_MS, t) {
    suppressUntil = Math.max(suppressUntil, timeOf(t) + (Number.isFinite(ms) && ms > 0 ? ms : 0));
    win.reset({ resetPct: true, unsync: true });
  }

  /**
   * One look at the skip meter, at most every half second. Gives whether it moved the level. A level that the class locks is looked
   * at too, where something lies past the class. `isFluid`: the print is a flow; `inSight`: the pattern shows it, and the pictures
   * looked at are its.
   */
  function sample(t, syncMon, { isFluid = true, inSight = true } = {}) {
    maybeProbeGl();
    const isWatched = mode === 'locked' && device.past !== '' && flag('perf.governor') === true;
    if ((isHeld() && !isWatched) || !syncMon) return false;
    const ts = timeOf(t);
    if (ts < graceUntil || ts < suppressUntil || win.isEarly(ts)) return false;
    const st = typeof syncMon.stats === 'function' ? syncMon.stats() : syncMon;
    if (!st || !win.read(st, ts)) return false;

    skipEvidence(device.view, look, look);
    win.add();
    look.gpuInfo = device.gpuInfo;
    look.isFluid = isFluid;
    if (device.past === 'softer') return sampleSoft(ts, inSight);
    // (never by more than it takes to act: what was late while a trial had to wait is not held against a card that has caught up since)
    behind = Math.min(1, Math.max(0, behind + arrears(device.view, look)));
    const isLate = behind >= 1, isSmall = device.past === 'least';
    // (a small card gets level 2 for its lateness too, where the runs of late frames do not say it: late frames side by side are one
    // run, which can keep a tablet under the rate that opens level 2 to it, and at a few pictures a second the window never fills.
    // A print that is no fluid goes no lower than the class has for such prints)
    const why = reasonToStepDown() || (isLate && isSmall && tier < (isFluid ? 2 : device.gpuInfo.nonFluidMaxTier) ? 'card-late' : '');
    if (trialLooks > 0) return judgeTrial(ts);
    // (level 3 has nothing for a print that is no fluid under a finger: plan-late.js, paneShare)
    const hasMore = device.past === 'small' || (isSmall && tier === 2 && (isFluid || !device.isTouch()));
    if (isLate && hasMore && ts >= againFrom) return stepPast(ts);
    return why ? stepDown(why, ts) : stepUpIfCalm(ts);
  }

  /**
   * The look on a card whose picture gets softer before its level is touched. The level goes by the runs of late frames as before,
   * but it waits while it is the card that is late, for the picture to have been tried; and where the browser says that the card
   * was in time with every picture (WebKit, by its fences) it stays: it has nothing for a script or a clock that is late. With the
   * Surface alone in sight there is no picture to be made softer, and the level is all that a late card is given, as before.
   */
  function sampleSoft(ts, inSight) {
    if (ts - lookedAt >= C.RESTED_MS) rested();
    lookedAt = ts;
    const { extremeMaxTier, nonFluidMaxTier } = device.gpuInfo;
    const canSoften = inSight && softerAt(device.view, tier, 1) > 0 && ladder.steps < device.softest;
    const canLower = inSight && !isHeld() && tier < (look.isFluid ? extremeMaxTier : nonFluidMaxTier);
    const late = lateness(device.view, look, ladder.steps);
    elsewhere = inSight ? 0 : Math.min(1, Math.max(0, elsewhere + late));
    const word = ladder.look(ts, { late: inSight ? late : null, lost: look.winLost, drawn: look.winFrames, canSoften, canLower });
    if (word) return climb(word, ts);
    const why = isHeld() ? '' : reasonToStepDown();
    const wasInTime = look.dCardSeen > 0 && look.dCardSeen >= look.dFrames / 2 && !ladder.isLate() && elsewhere === 0;
    if (why && !wasInTime && !ladder.isTrying(canSoften)) return stepDown(why, ts);
    return !ladder.levels && stepUpIfCalm(ts);
  }

  /** The ladder's word, done. */
  function climb(word, ts) {
    if (word === 'settling') { win.reset(); return false; }
    if (word === 'lower' || word === 'higher') return moveTo(tier + (word === 'lower' ? 1 : -1), ladder.why, ts);
    win.reset();
    reason = ladder.why;
    showSofter(reason);
    return false;
  }
  /** Nobody has drawn for some minutes: what was too much then may do now, and a level that was latched is let go. */
  function rested() {
    ladder.rested();
    dropCount = 0; latched = false; cooldownUntil = 0;
  }
  /** Another view is up: its picture is whole, where nobody can see it change. */
  function newView() {
    if (device.past !== 'softer') return;
    ladder.newView();
    if (softerHere() === shown) return;
    reason = 'switch-reset';
    showSofter(reason);
  }

  // Why the window's late frames step the level down: '' where they do not. (The share of them is told by the snapshot.)
  function reasonToStepDown() {
    const canTrigger = windowTrigger(device.view, look);
    look.gpuSkipRate = canTrigger && look.winDenom > 0 ? look.winGpuSkips / look.winDenom : 0;
    const clockSkipRate = look.allowClock && look.winDenom > 0 ? look.winClockSkips / look.winDenom : 0;
    win.skipPct = Math.round(Math.max(look.gpuSkipRate, clockSkipRate) * 10000) / 100;

    // (an early warmup tripwire: at 20-59 frames three late ones are enough)
    if (!canTrigger || look.winFrames < C.WARMUP_MIN_FRAMES || tier >= tierCeiling(device.view, look)) return '';
    const minSkips = look.winFrames < C.MIN_WINDOW_FRAMES ? C.WARMUP_MIN_GPU_SKIPS : C.MIN_WINDOW_GPU_SKIPS;
    const byGpu = look.winGpuSkips >= minSkips && look.gpuSkipRate >= stepDownRate(device.view, look);
    const byClock = look.allowClock && look.winClockSkips >= minSkips && clockSkipRate >= C.STEP_DOWN_CLOCK_RATE;
    if (!byGpu && !byClock) return '';
    if (tier + 1 > device.gpuInfo.maxTier) return 'gpu-skips-extreme';
    return look.byShown ? 'gpu-skips' : (byGpu ? 'handover-skips' : 'clock-skips');
  }

  function stepDown(why, ts) {
    motionOnlyDrop = false;
    dropCount = why === 'gpu-skips-extreme' ? Math.max(dropCount + 1, C.LATCH_DROPS) : dropCount + 1;
    if (dropCount >= C.LATCH_DROPS) latched = true;
    cooldownUntil = ts + (dropCount >= C.LATCH_DROPS ? C.COOLDOWN_DROP2_MS : C.COOLDOWN_DROP1_MS);
    learnTier(tier + 1);
    return moveTo(tier + 1, why, ts);
  }

  // What lies past the class of a card that stays late: level 3, or for a desk that its card's name had locked at level 0 the class
  // of an integrated card, and level 3 after those if it is still late. Each time it is so, it stays so for twice as long at least: the
  // level may not go up and down.
  function stepPast(ts) {
    lateUntil = ts + C.LATE_WAIT_MS * 2 ** timesLate++;
    trialLooks = look.cardMs > 0 ? 0 : C.TRIAL_LOOKS;
    trialLost = look.winLost / Math.max(1, look.winFrames);
    return device.past === 'small' ? applyClass(device.showSmall(true), 'card-late').changedState : moveTo(3, 'card-late', ts);
  }
  /** And back: from level 3 to the last one of the class, or to the lock that the name of the desk's card gives. */
  function stepBack(why, ts) {
    trialLooks = 0;
    return tier === 3 ? moveTo(2, why, ts) : applyClass(device.showSmall(false), why).changedState;
  }
  // Late pictures alone do not say that the card is late: the clock may be held (a battery saver's 30 Hz), or the machine busy. With .38
  // of the pixels a card is late far less often, and what is no less late after four seconds gets its picture back, for the rest of the
  // time that it would have gone without.
  function judgeTrial(ts) {
    if (--trialLooks > 0 || look.winLost <= C.TRIAL_LEFT * trialLost * look.winFrames) return false;
    againFrom = lateUntil;
    return stepBack('card-not-late', ts);
  }
  function forgetLateness() {
    behind = 0; timesLate = 0; lateUntil = againFrom = -Infinity; trialLooks = 0;
  }

  // The slow step up: after 900 frames of calm motion, unless two drops latched the level or it flips to and fro. What was given past
  // the class (level 3; the levels of an integrated card, at the first of them) goes by the card's room for more.
  function stepUpIfCalm(ts) {
    const { floorTier } = device.gpuInfo;
    const isPast = tier === 3 || (device.small && tier === floorTier);
    const calm = isPast ? hasRoom(tier, look) : tier > floorTier && look.gpuSkipRate < C.STEP_UP_MAX_RATE;
    win.calmFrames = calm ? win.calmFrames + look.dFrames : 0;
    if (!calm || win.calmFrames < C.STEP_UP_CALM_FRAMES) return false;
    if (isPast) return ts >= lateUntil && stepBack('calm-recovery', ts);
    if (latched || ts < cooldownUntil || pruneAutoTransitions(ts) >= 2) return false;
    suppressLearnedUntil = Math.max(suppressLearnedUntil, ts + 8000);
    if (tier - 1 <= floorTier) hardWorkloads.delete(curWorkloadKey);
    return moveTo(tier - 1, 'calm-recovery', ts);
  }

  // ---- motion and rest

  // The level the view in motion was left at when it was hard: 0 where nothing was learned of it.
  const learnedHere = () => hardWorkloads.get(curWorkloadKey) || 0;
  function learnTier(at) {
    if (!curWorkloadKey) return;
    const next = learnedTier(device.view, { tier: at, gpuInfo: device.gpuInfo });
    if (next > learnedHere()) hardWorkloads.set(curWorkloadKey, next);
  }

  // The level's flips by motion and rest are counted over half a minute.
  function noteFlipWindow(ts) {
    if (motionFlipWindowStart > -Infinity && ts - motionFlipWindowStart <= 30000) return;
    motionFlipWindowStart = ts;
    motionFlipCount = 0;
  }

  // (what the levers of a motion are handed, and what the last one gives: a record kept here and filled at each motion)
  const motion = { ctx: null, gpuInfo: null, hardHint: false, maxTierNow: 0, learned: 0, predicted: 0, wantTier: 0 };

  /**
   * Inform the governor of active motion: a hard one is given the level learned of its view, or predicted for it, ahead of any
   * late frame (on a phone, a touch device or an integrated card: src/plan-governor.js, anticipatedTier).
   */
  function noteMotion(t, ctx = {}) {
    maybeProbeGl();
    const ts = timeOf(t);
    lastMotionAt = ts;
    if (typeof ctx?.workloadKey === 'string' && ctx.workloadKey !== curWorkloadKey) {
      curWorkloadKey = ctx.workloadKey;
      motionFlipWindowStart = ts;
      motionFlipCount = 0;
      suppressLearnedUntil = -Infinity;
    }
    if (isHeld() || ts < suppressUntil) return false;

    motion.hardHint = !!ctx?.hardMotion;
    if (ts < suppressLearnedUntil && !motion.hardHint) return false;
    noteFlipWindow(ts);

    motion.ctx = ctx;
    motion.gpuInfo = device.gpuInfo;
    motion.maxTierNow = motionCeiling(device.view, motion);
    motion.learned = learnedHere();
    const { learned, predicted, wantTier } = anticipatedTier(device.view, motion, motion);
    if (!(wantTier > tier)) return false;
    if (tier === device.gpuInfo.floorTier && dropCount === 0) motionOnlyDrop = true;
    anticipatedDuringMotion = true;
    motionFlipCount++;
    return moveTo(wantTier, learned >= predicted && learned > 0 ? 'motion-learned' : 'motion-anticipate', ts);
  }

  /**
   * How long from `t` it is until a rest brings the level back, ms: REST_RECOVER_MS after the motion (4 s, or 12 s after repeated
   * flips), and after late frames the level's own wait as well. Infinity where no rest does: it stands where it should, somebody
   * holds it, two drops latched it; or it was late frames that lowered it, and the print goes on by itself (`runs`): its card has
   * no rest then, and calm pictures bring the level back (stepUpIfCalm), or the card's time (governor-softer.js).
   */
  function restDueIn(t, { runs = false } = {}) {
    if (isHeld() || latched || tier <= device.gpuInfo.floorTier || ladder.levels > 0 || (runs && !motionOnlyDrop)) return Infinity;
    const ts = timeOf(t), rest = motionFlipCount >= 2 ? Math.max(C.REST_RECOVER_MS, 12000) : C.REST_RECOVER_MS;
    let due = Math.max(ts, lastMotionAt + rest);
    if (!motionOnlyDrop) due = Math.max(due, cooldownUntil);
    if (pruneAutoTransitions(ts) >= 2) due = Math.max(due, recentAutoTransitions.at(-2) + C.THRASH_GUARD_WINDOW_MS + 1);
    return due - ts;
  }

  /**
   * The picture rests: the level goes back to where the class starts, once that is due (restDueIn; or at once: `force`). The view is
   * not learned as a hard one by that. What was learned of it stands from its late frames (stepDown), and a level that a quick
   * motion was given ahead of any is given again when the motion is as quick, not to every later one.
   */
  function noteRest(t, { force = false, runs = false } = {}) {
    maybeProbeGl();
    if (isHeld() || tier <= device.gpuInfo.floorTier) return false;
    const ts = timeOf(t);
    if (!force && restDueIn(ts, { runs }) > 0) return false;
    ladder.levels = 0;
    anticipatedDuringMotion = false;
    motionOnlyDrop = false;
    noteFlipWindow(ts);
    motionFlipCount++;
    return moveTo(device.gpuInfo.floorTier, 'rest-recovery', ts);
  }

  /**
   * Clear transient 2-drop latch/cooldown and return to floorTier when switching prints or orbifolds. A card that needed level 3
   * is given the last level of its class for the new view, and shows in half the time whether that is too much again.
   */
  function resetForSwitch() {
    const wasLeast = tier === 3 && mode !== 'manual', next = wasLeast ? device.gpuInfo.maxTier : device.gpuInfo.floorTier;
    dropCount = 0; latched = false; cooldownUntil = 0;
    anticipatedDuringMotion = false; motionOnlyDrop = false;
    recentAutoTransitions.length = 0;
    win.reset({ resetPct: true });
    // (a desk that is just being tried among the integrated cards goes back to its lock: nothing is known of it yet)
    const isTrial = trialLooks > 0 && device.small && tier !== 3;
    forgetLateness();
    if (isTrial) return applyClass(device.showSmall(false), 'switch-reset').changedState;
    if (wasLeast) behind = 0.5;
    newView();
    if ((isHeld() && !wasLeast) || tier <= next) return false;
    tier = next;
    transitions++;
    reason = 'switch-reset';
    return showTier();
  }

  // ---- another class of device

  // The device goes by this profile now, and the level starts where its class does (`why`: the reason to tell).
  function applyClass(info, why) {
    const prevTier = tier, prevMode = mode;
    const changedClass = device.take(info);
    if (!changedClass || mode === 'manual' || flag('perf.governor') !== true) return { changedClass, changedState: false };
    startTier(why);
    // (a finger on an iPad that had said it takes none makes it another class: what its card was late with it is late with still)
    if (device.past === 'softer') ladder.levels = 0; else ladder.reset();
    anticipatedDuringMotion = false;
    motionOnlyDrop = false;
    recentAutoTransitions.length = 0;
    win.reset();
    behind = 0;
    if (tier !== prevTier) {
      transitions++;
      setLevelKnobs();
    } else showSofter(why);
    const changedState = tier !== prevTier || mode !== prevMode;
    if (changedState) onTierChange?.(snapshot());
    return { changedClass, changedState };
  }

  /** Re-classify GPU once WebGL initializes (or renderer changes) and update auto tier/knobs. */
  function reclassify(nextRenderer, patch = null) {
    if (!device.nameCard(nextRenderer, patch)) return false;
    const info = device.classify();
    return applyClass(info, info.gpuClass !== device.gpuInfo.gpuClass ? 'reclassify' : null).changedClass;
  }

  /** Inform the governor when physical touch drag/pinch is active (`true`) or ended (`false`). */
  function noteTouchActive(active) {
    if (!device.touch(!!active)) return false;
    maybeProbeGl();
    return applyClass(device.classify(), active ? 'touch-active' : null).changedState;
  }

  // ---- as it is made: the level of the address, or the one its class starts at

  const asked = parseTierConfig(
    opts.search !== undefined ? opts.search : readLocationPart('search'),
    opts.hash !== undefined ? opts.hash : readLocationPart('hash'),
  );
  if (asked.mode === 'manual') {
    ({ tier, mode } = asked);
    reason = 'url-tier';
  } else {
    startTier();
  }
  if (tier !== 0 || asked.explicit) setLevelKnobs();

  const unsubFlags = onFlagsChange((changed) => {
    if (!changed || !Object.prototype.hasOwnProperty.call(changed, 'perf.governor') || mode === 'manual') return;
    const prevTier = tier;
    win.reset({ resetPct: true });
    motionOnlyDrop = false;
    startTier();
    settleTier(prevTier);
  });

  return {
    snapshot, reclassify, setTier, sample, noteMotion, noteRest, restDueIn, noteTouchActive,
    resetWindow, resetForSwitch, newView, suppressMotionAdaptation, dispose: () => unsubFlags(),
    get tier() { return tier; },
    get mode() { return mode; },
    /** The device that it goes by now, as the plans are handed it (device-profile.js, deviceView). */
    get dev() { return device.view; },
  };
}
