// vsync.js — frame-sync & skip monitor: tracks frame clock, draw-ahead handover,
// presentation Element Timing (`shown`), screen helper events, and GPU overruns/queue pressure.
//
// Two counts are made here from the same witnesses. The SKIPS, and the frames a second that go with them, are the
// account's (skip-account.js, where it says what a skip is): what the line at the top shows and the telemetry reports.
// The RUNS are the count there was until Sat 12 Dec 2026: late frames within four frames of each other made one. They
// are still what the governor lowers the level of detail by (governor.js), so nothing is drawn otherwise than before.

import { createSkipAccount, wholeRate } from './skip-account.js';
import { createPresentationWindow } from './presentation-window.js';
import { begunLate, createRhythm } from './rhythm.js';
import { RESCUE_INPUT_TYPES } from './ahead.js';

const BREAK_MS = 1000;
const FREEZE_MAX_MS = 10000;
const SHOWN_GAP_SCAN = 32;
const MERGE_FRAMES = 4;
const RECENT_MS = 1500;
const GRACE_FRAMES = 3;
const LATE_SHARE = 0.32;
const CLOCK_KEEP = 60;
const CLOCK_SHARE = 0.15;
const CLOCK_FIRST = 16;
const CLOCK_REST_MS = 100;
const CLOCK_RATES = [24, 25, 30, 48, 50, 60, 72, 75, 90, 100, 120, 144, 165, 180, 200, 240];
const CLOCK_HIGH_HZ = 126;
const CLOCK_HIGH_MIN_MS = 1000 / CLOCK_HIGH_HZ;
const CLOCK_FAST_UP_MIN_MS = 6.5;
const CLOCK_FAST_UP_MAX_MS = 10.5;
const CLOCK_FAST_UP_STREAK = 5;
const CLOCK_FAST_UP_HOLD_TICKS = 10;
const SHOWN_LATE_MS = 5;
const IDLE_KEEP = 3.5;
const TRUST_REACH = 40;
const SCREEN_LAG = 2.5;
const SCREEN_REACH = 1.6;
const REST_MS = 45;              // no loop of the page waited for a frame for this long: it was at rest, and nothing was due
const SLOW_SCREENS = [48, 50];   // Hz: the screens under 60; any other beat under it is the page's own slowness
export const STEADY_SLOW_SHARE = 0.45;

/** Whether the current navigator is an iPhone/iPad (capped at 120 Hz). */
export function defaultMaxClockHz(nav = typeof navigator !== 'undefined' ? navigator : null) {
  if (!nav) return Infinity;
  const ua = String(nav.userAgent || '');
  if (/iPad|iPhone|iPod/.test(ua)) return 120;
  if (/Macintosh/.test(ua) && (nav.maxTouchPoints || 0) > 1) return 120;
  return Infinity;
}

/**
 * Can this browser's clock say that the screen is one of 48 or 50 Hz? No phone or iPad has such a screen. And in WebKit a
 * frame's time is when the browser began with it, so a page that its GPU holds back to 20 ms a picture beats as evenly as
 * a screen of 50 Hz: "It's like showing at 50-45 frames per second on my Chrome iPad" (Sat 12 Dec 2026, 08:30) is a slow
 * page. Chrome and Firefox on a computer give the screen's own time.
 */
export function defaultSlowScreens(nav = typeof navigator !== 'undefined' ? navigator : null) {
  return !nav || !(defaultMaxClockHz(nav) < Infinity || /Android/i.test(String(nav.userAgent || '')) || /Apple/.test(String(nav.vendor || '')));
}

const PRIMARY_CAUSES = Object.freeze([
  'shown-lost', 'shown-held', 'screen', 'gpu', 'work-overrun', 'handover', 'clock',
  'drag-cadence', 'wheel-cadence', 'zoom-cadence', 'play-cadence', 'coast-cadence', 'unknown',
]);
const emptyCauseCounts = () => ({
  'shown-lost': 0, 'shown-held': 0, screen: 0, gpu: 0, 'work-overrun': 0, handover: 0, clock: 0,
  'drag-cadence': 0, 'wheel-cadence': 0, 'zoom-cadence': 0, 'play-cadence': 0, 'coast-cadence': 0, unknown: 0,
});

export function classifySyncCause(e) {
  if (!e || typeof e !== 'object') return 'unknown';
  const kinds = Array.isArray(e.kinds) ? e.kinds : null;
  const rawCause = String(e.cause || e.why || e.kind || '').trim();
  const motion = /^((?:wheel|zoom|play|coast)-cadence)\b/.exec(rawCause);
  if (kinds && kinds.length) {
    if (kinds.includes('lost')) return 'shown-lost';
    if (kinds.includes('held')) return 'shown-held';
    if (kinds.includes('gpu')) return 'gpu';
    if (e.waitOnly) return 'clock';
    if (kinds.includes('work') || kinds.includes('work-overrun')) return 'work-overrun';
    if (kinds.includes('clock')) return 'clock';
    if (kinds.includes('handover')) return 'handover';
    if (kinds.includes('late')) {
      const workMs = Number(e.workMs), budgetMs = Number(e.budgetMs ?? e.want);
      if ((Number.isFinite(workMs) && workMs > 0 && (!(Number.isFinite(budgetMs) && budgetMs > 0) || workMs > budgetMs)) || /frame work took/i.test(rawCause)) return 'work-overrun';
      if ((Number(e.handedMs) > 0) || (Number(e.handoverMs) > 0) || /handed over/i.test(rawCause)) return 'handover';
      if (e._fromClock || (Number(e.clockMs) > 0 && !kinds.includes('cadence')) || /frame clock|\bclock\b/i.test(rawCause)) return 'clock';
      if (kinds.includes('cadence') || kinds.includes('drag-cadence')) return motion?.[1] || 'drag-cadence';
      if (kinds.includes('screen')) return 'screen';
      return 'unknown';
    }
    if (kinds.includes('cadence') || kinds.includes('drag-cadence')) return motion?.[1] || 'drag-cadence';
    if (kinds.includes('screen')) return 'screen';
  }
  if (motion) return motion[1];
  const low = rawCause.toLowerCase();
  if (low === 'gpu' || /^gpu\b/.test(low)) return 'gpu';
  if (low === 'work' || low === 'work-overrun' || low.includes('frame work took')) return 'work-overrun';
  if (low === 'cadence' || low === 'drag-cadence' || low.startsWith('drag-cadence') || low.includes('below 60 hz cadence')) return 'drag-cadence';
  if (low === 'shown-held' || low === 'held' || low.includes('picture came') || low.includes('shown late')) return 'shown-held';
  if (low === 'shown-lost' || low === 'lost' || low.includes('never reached') || low.includes('never shown')) return 'shown-lost';
  if (low === 'screen' || low.includes('old picture stayed') || low.includes('left out on its way')) return 'screen';
  if (low === 'clock' || low.includes('frame clock')) return 'clock';
  if (low === 'handover' || low.includes('handed over')) return 'handover';
  if (Number(e.gpuMs) > 0 || Number(e.gpuQueueMs) > 0) return 'gpu';
  const workMs = Number(e.workMs), budgetMs = Number(e.budgetMs ?? e.want);
  if (Number.isFinite(workMs) && workMs > 0 && (!(Number.isFinite(budgetMs) && budgetMs > 0) || workMs > budgetMs)) return 'work-overrun';
  if (Number(e.handedMs) > 0 || Number(e.handoverMs) > 0) return 'handover';
  if (Number(e.clockMs) > 0) return 'clock';
  return 'unknown';
}

/** Monitor frames drawn on rAF: handover lateness, presentation timing, clock beat, screen helper, GPU overruns. */
export function createSyncMonitor({ ring = 512, log = 256, trust: trust0 = false, absSlowShare = 0, maxClockHz, targetHz: targetHz0 = 0, slowScreens = defaultSlowScreens(), onColdStartHitch = null, onFreezeStall = null, onShownGap = null, onLateStart = null, isFrameClockActive = null, late } = {}) {
  const tRaf = new Float64Array(ring), tPres = new Float64Array(ring), work = new Float64Array(ring), beat = new Float64Array(ring), due = new Float64Array(ring);
  const presentation = createPresentationWindow({ tRaf, tPres, due, breakMs: BREAK_MS });
  const handMs = new Float32Array(ring).fill(-1);
  const rafLag = new Float32Array(ring).fill(-1);
  const drawTimes = new Array(ring);
  const linked = new Uint8Array(ring), judged = new Uint8Array(ring), heavy = new Uint8Array(ring), pos = new Uint8Array(ring);
  const onsetSeen = new Uint8Array(ring), begunLateSeen = new Uint8Array(ring), hitchSeen = new Uint8Array(ring);
  const usualBuf = new Float64Array(90), usualSort = new Float64Array(90), latBuf = new Float64Array(64), latSort = new Float64Array(64);
  const active = new Set();
  const capHz = maxClockHz > 0 ? maxClockHz : defaultMaxClockHz();
  let targetHz = Number.isFinite(targetHz0) && targetHz0 > 0 ? targetHz0 : 0;
  let floorMs = targetHz > 0 ? 1000 / targetHz : 0;
  let serial = -1, lastT = 0, inStreak = false, hz = 60, div = 1;
  let clockT = 0, clockPrev = 0, streakFrom = 0;
  let generation = 0, eventSeq = 0, lostRefreshes = 0, hitches = 0;
  let n = 0, shown = 0, runs = 0, slow = 0, clockSkips = 0, lastSlowAt = -Infinity, worstWork = 0;
  let onsetSkips = 0, onsetWorstMs = 0, webkitBegunLate = 0, freezeStalls = 0, freezeMaxMs = 0;
  let inTime = 0, gpuShown = 0, resetSerial = -1;
  let causeCounts = emptyCauseCounts();
  let genHasHandover = false, genHandoverMaxMs = 0, genHasWork = false, genWorkMaxMs = 0;
  let totalDraws = 0, lastStream = '';
  const streamDraws = Object.create(null);
  const windowCheckpoints = new Map();
  // the account, and what of it is written down: the log's entries of lost time too small for a run, the entry of the
  // newest loss, the lost time of the page that waits for the browser's word, and where the account's stretch began
  const acc = createSkipAccount({ ring }), wait = new Float64Array(ring);
  let small = [], newest = null, nth = 0, lostAt = -Infinity, onlyScreen = 0, waited = -1, stretchFrom = 0, unasked = false;
  let met60 = false, slowHz = 0, knownHz = 0, handT = 0;      // (knownHz: the clock's rate where it is one that screens have)
  let beatA = 0, beatB = 0, stillBeat = 0, pacedBeat = 0;
  // (the refresh that the frame of time `t` is for. The account goes by it, and the clock's rate: a frame that WebKit began
  // late and that the next one follows in its time has lost nothing, and the two are no sign of a faster clock. `late`: the
  // kind of browser, rhythm.js; a test says which)
  const byBeginning = typeof late === 'boolean' ? late : begunLate(), placeOf = createRhythm({ late: byBeginning }), refreshOf = (t) => placeOf(t, 1000 / hz);
  const defaultTimer = { overrunRun: 0 };
  let gpuRun = 0, gpuRunStart = 0, gpuQueueStreak = 0, lastGpuSkipFrame = -1e9;
  let dragLastDrawT = 0, dragLastMoveT = 0, dragLastDrawAt = 0, dragLastMoveAt = 0, dragActiveFrames = 0, dragZeroMoveDraws = 0, lastCadenceSkipFrame = -1e9;
  let usualN = 0, usualHead = 0, usual = 0, latN = 0, latHead = 0;
  let events = [], beside = [], besideN = 0, slowFrames = [];
  let coldStartHitches = 0, coldStartEvents = [];
  let lastShown = -1e9, lastHanded = -1e9, answerN = 0, answerHead = 0, answerWorst = 0;
  let trust = !!trust0;
  const tickGaps = new Float64Array(CLOCK_KEEP), tickSort = new Float64Array(CLOCK_KEEP), tickPairSort = new Float64Array(CLOCK_KEEP);
  const tickCont = new Uint8Array(CLOCK_KEEP);
  let tickLast = 0, tickN = 0, tickHead = 0, tickSince = 0, tickHz = 0, tickBroken = true;
  let fastUpStreak = 0, fastUpSum = 0, fastUpHold = 0;
  const answerBuf = new Float64Array(64), answerSort = new Float64Array(64);
  const COARSE_WIN = 12, COARSE_MIN = 6;
  const coarseFlags = new Uint8Array(COARSE_WIN);
  let coarseHead = 0, coarseN = 0, coarseSum = 0, coarseTimerMs = 0;
  const isIntMs = (x) => Math.abs(x - Math.round(x)) < 1e-4;
  const recordCoarseSample = (isInt) => {
    const q = isInt ? 1 : 0;
    if (coarseN === COARSE_WIN) coarseSum -= coarseFlags[coarseHead];
    else coarseN++;
    coarseFlags[coarseHead] = q;
    coarseSum += q;
    coarseHead = (coarseHead + 1) % COARSE_WIN;
    coarseTimerMs = coarseN >= COARSE_MIN && coarseSum === coarseN ? 1.0 : 0;
  };
  const presCoarseFlags = new Uint8Array(COARSE_WIN);
  let presCoarseHead = 0, presCoarseN = 0, presCoarseSum = 0, coarsePresMs = 0, lastPresSampleT = 0;
  const isFourMs = (x) => Math.abs(x - 4 * Math.round(x / 4)) < 1e-4;
  const recordPresCoarseSample = (t) => {
    const is4 = isFourMs(t) || (lastPresSampleT > 0 && isFourMs(t - lastPresSampleT));
    lastPresSampleT = t;
    const q = is4 ? 1 : 0;
    if (presCoarseN === COARSE_WIN) presCoarseSum -= presCoarseFlags[presCoarseHead];
    else presCoarseN++;
    presCoarseFlags[presCoarseHead] = q;
    presCoarseSum += q;
    presCoarseHead = (presCoarseHead + 1) % COARSE_WIN;
    coarsePresMs = presCoarseN >= COARSE_MIN && presCoarseSum === presCoarseN ? 2.0 : 0;
  };
  const notes = new Map();

  function recordColdStartHitch(info) {
    const last = coldStartEvents.length > 0 ? coldStartEvents[coldStartEvents.length - 1] : null;
    if (last && last.frame === info.frame) {
      if (info.workMs > (last.workMs || 0)) last.workMs = info.workMs;
      if (info.clockMs > (last.clockMs || 0)) last.clockMs = info.clockMs;
      if (info.handedMs > (last.handedMs || 0)) last.handedMs = info.handedMs;
      if (info.cause && !last.cause) last.cause = info.cause;
      if (typeof onColdStartHitch === 'function') {
        try { onColdStartHitch({ ...last, updated: true }); } catch { /* ignore */ }
      }
      return last;
    }
    const entry = {
      at: info.at, frame: info.frame, pos: info.pos, kind: info.kind,
      ...(info.workMs > 0 ? { workMs: info.workMs } : {}),
      ...(info.clockMs > 0 ? { clockMs: info.clockMs } : {}),
      ...(info.handedMs > 0 ? { handedMs: info.handedMs } : {}),
      ...(info.cause ? { cause: info.cause } : {}),
    };
    coldStartHitches++;
    coldStartEvents.push(entry);
    if (coldStartEvents.length > log) coldStartEvents.shift();
    if (typeof onColdStartHitch === 'function') {
      try { onColdStartHitch({ ...entry }); } catch { /* ignore */ }
    }
    return entry;
  }

  const has = (s) => s >= 0 && s <= serial && s > serial - ring;
  const timesComing = () => serial - lastShown <= TRUST_REACH || serial - streakFrom <= TRUST_REACH;
  const trusted = () => trust && timesComing();
  const reaches = (e, s) => s >= e.anchor - MERGE_FRAMES && s <= e.anchor + MERGE_FRAMES;
  const find = (list, s) => { for (let i = list.length - 1; i >= 0; i--) if (reaches(list[i], s)) return list[i]; return null; };
  const blank = (s) => ({
    id: 0, at: tRaf[s % ring], anchor: s, first: s, last: s, kinds: [], refreshes: 0, cause: '', note: '', whys: [],
    handedMs: 0, shownMs: 0, clockMs: 0, beatMs: 0, workMs: 0, budgetMs: 0, gpuMs: 0, gpuQueueMs: 0, handMs: -1,
    shown: false, open: false, n: 0, lost: 0, own: 0, nth: 0, clockTiming: null,
    _fromClock: false, _isRun: false, _isSmall: false, _inTime: 0, _clockCounted: 0, _gpuShown: 0,
    _primaryCause: null, _countedN: 0, _countedRefreshes: 0,
  });
  const ofPage = (e) => e.kinds.includes('late') || e.kinds.includes('work') || e.kinds.includes('gpu') || e.kinds.includes('cadence');
  const computeRunInTime = (e) => (e._isRun && !ofPage(e)) ? 1 : 0;
  const computeGpuShown = (e) => (e._isRun && !e.kinds.includes('gpu') && !e.kinds.includes('work') && (e.kinds.includes('held') || e.kinds.includes('lost') || e.shown) && (!e.kinds.includes('late') || (has(e.anchor) && work[e.anchor % ring] < 4.5))) ? 1 : 0;
  const computeClockCounted = (e) => {
    if (!e._isRun || trusted()) return 0;
    if (!e.kinds.some((k) => k !== 'cadence')) return 0;
    if (e.handedMs > 0 || e.workMs > 0 || e.kinds.includes('work')) return 0;
    return (e._fromClock || (e.clockMs > 0 && !e.kinds.includes('cadence'))) ? 1 : 0;
  };

  function registerWindowCheckpoint(cpSerial = serial, cpEventSeq = eventSeq) {
    const key = `${generation}:${cpSerial}:${cpEventSeq}`;
    if (!windowCheckpoints.has(key)) {
      windowCheckpoints.set(key, {
        generation, startSerial: cpSerial, startEventId: cpEventSeq,
        frames: 0, skips: 0, hitches: 0, lostRefreshes: 0, slowFrames: 0, causeCounts: emptyCauseCounts(), straddle: new Map(),
        hasHandover: false, handoverMaxMs: 0, hasWork: false, workMaxMs: 0,
        onsetSkips: 0, onsetWorstMs: 0, webkitBegunLate: 0, freezeStalls: 0, freezeMaxMs: 0,
      });
      if (windowCheckpoints.size > 24) windowCheckpoints.delete(windowCheckpoints.keys().next().value);
    }
    return windowCheckpoints.get(key);
  }

  function recordOnsetSkip(s, excessMs) {
    if (!has(s)) return;
    const i = s % ring, ms = Number.isFinite(excessMs) && excessMs > 0 ? excessMs : 0;
    const isNew = !onsetSeen[i];
    if (isNew) { onsetSeen[i] = 1; onsetSkips += 1; }
    if (ms > onsetWorstMs) onsetWorstMs = ms;
    for (const cp of windowCheckpoints.values()) {
      if (cp.generation === generation && s >= cp.startSerial) {
        if (isNew) cp.onsetSkips += 1;
        if (ms > cp.onsetWorstMs) cp.onsetWorstMs = ms;
      }
    }
  }

  // A hitch belongs to a draw serial. A late start, a partial loss and a
  // delayed display report can all refer to that same draw. Count it when
  // the first evidence arrives, even if the draw predates the checkpoint.
  function recordHitch(s) {
    const i = s % ring;
    if (hitchSeen[i]) return;
    hitchSeen[i] = 1;
    hitches += 1;
    for (const cp of windowCheckpoints.values()) {
      if (cp.generation === generation) cp.hitches += 1;
    }
  }

  function recordWebkitBegunLate(s, at, startDelay, handedMs, limit) {
    if (!has(s)) return;
    const i = s % ring;
    if (begunLateSeen[i]) return;
    begunLateSeen[i] = 1;
    webkitBegunLate += 1;
    recordHitch(s);
    for (const cp of windowCheckpoints.values()) {
      if (cp.generation === generation && s >= cp.startSerial) cp.webkitBegunLate += 1;
    }
    // A late start can be followed by an on-time picture. Report the
    // evidence independently, even when the skip account stays unchanged.
    onLateStart?.(at, startDelay, handedMs, limit);
  }

  function recordFreezeStall(at, dtMs, kind = 'freeze-stall') {
    if (!(dtMs > BREAK_MS) || dtMs > FREEZE_MAX_MS) return;
    freezeStalls += 1;
    if (dtMs > freezeMaxMs) freezeMaxMs = dtMs;
    for (const cp of windowCheckpoints.values()) {
      if (cp.generation === generation) {
        cp.freezeStalls += 1;
        if (dtMs > cp.freezeMaxMs) cp.freezeMaxMs = dtMs;
      }
    }
    if (typeof onFreezeStall === 'function') {
      try { onFreezeStall({ at, frame: serial, dt: dtMs, kind, stream: lastStream }); } catch { /* ignore */ }
    }
  }

  function reconcileEventAccounting(e) {
    if (!e || (!e._isRun && !e._isSmall)) return;
    if (e._isRun) {
      const nextInTime = computeRunInTime(e);
      if (nextInTime !== e._inTime) { inTime += nextInTime - e._inTime; e._inTime = nextInTime; }
      const nextGpuShown = computeGpuShown(e);
      if (nextGpuShown !== e._gpuShown) { gpuShown += nextGpuShown - e._gpuShown; e._gpuShown = nextGpuShown; }
      const nextClock = computeClockCounted(e);
      if (nextClock !== e._clockCounted) { clockSkips += nextClock - e._clockCounted; e._clockCounted = nextClock; }
    }
    const nextN = Math.max(0, Math.round(e.n || 0));
    const nextOwn = (nextN > 0 && !ofPage(e)) ? nextN : 0;
    if (nextOwn !== e.own) {
      onlyScreen += nextOwn - e.own;
      e.own = nextOwn;
    }
    const nextCause = classifySyncCause(e);
    const prevN = e._countedN || 0;
    const prevCause = e._primaryCause;
    if (nextN !== prevN || (nextN > 0 && nextCause !== prevCause)) {
      if (prevN > 0 && prevCause !== null) causeCounts[prevCause] -= prevN;
      if (nextN > 0) causeCounts[nextCause] = (causeCounts[nextCause] || 0) + nextN;
      const dN = nextN - prevN;
      for (const cp of windowCheckpoints.values()) {
        if (cp.generation !== generation) continue;
        if (e.id > cp.startEventId) {
          if (prevN > 0 && prevCause !== null) cp.causeCounts[prevCause] -= prevN;
          if (nextN > 0) cp.causeCounts[nextCause] = (cp.causeCounts[nextCause] || 0) + nextN;
          cp.skips += dN;
        } else if (e.id > 0) {
          const prevStr = cp.straddle.get(e.id);
          const prevStrN = prevStr ? prevStr.n : 0;
          const nextStrN = Math.max(0, prevStrN + dN);
          if (prevStrN > 0 && prevStr.cause !== null) cp.causeCounts[prevStr.cause] -= prevStrN;
          if (nextStrN > 0) {
            cp.causeCounts[nextCause] = (cp.causeCounts[nextCause] || 0) + nextStrN;
            cp.straddle.set(e.id, { n: nextStrN, cause: nextCause });
          } else if (prevStr) {
            cp.straddle.delete(e.id);
          }
          if (nextStrN !== prevStrN) cp.skips += (nextStrN - prevStrN);
        }
      }
      e._countedN = nextN;
      e._primaryCause = nextN > 0 ? nextCause : null;
    }
    const nextRef = e.lost > 0 ? Math.max(0, Number(e.refreshes) || 0) : 0;
    const dRef = nextRef - e._countedRefreshes;
    if (dRef !== 0) {
      lostRefreshes += dRef;
      for (const cp of windowCheckpoints.values()) {
        if (cp.generation === generation && e.id > cp.startEventId) cp.lostRefreshes += dRef;
      }
      e._countedRefreshes = nextRef;
    }
  }

  function describe(e) {
    if (!e.kinds.some((k) => k !== 'screen')) { e.cause = e.whys.join('; '); return; }
    if (!e.kinds.some((k) => k !== 'cadence')) {
      const base = e.whys.length ? e.whys.join('; ') : (e.clockMs > 0 ? `pointer drag missed a 60 Hz refresh (${e.clockMs.toFixed(1)} ms)` : 'drag-cadence');
      e.cause = e.note ? `${base}: ${e.note}` : base;
      return;
    }
    const parts = [];
    if (e.shown && e.shownMs > 0) parts.push(`${Math.round(e.shownMs)} ms late`);
    if (e.handedMs > 0) parts.push(`handed over ${e.handedMs.toFixed(1)} ms after the frame's time`);
    else if (e._fromClock && e.clockMs > 0) parts.push(`the frame clock came ${e.clockMs.toFixed(1)} ms after the ${e.clockTiming?.drawGapMs > e.clockMs ? 'last idle beat' : 'frame before'}, where ${e.beatMs.toFixed(1)} is the beat${beatDescription(e.clockTiming)}`);
    else if (e.shown && !e.kinds.includes('late') && !e.kinds.includes('work')) parts.push(e.handMs >= 0 ? `the page handed it over in time, ${e.handMs.toFixed(1)} ms after the frame's time` : 'the page was in time');
    if (e.drawTimes) {
      const { before, draw, after } = e.drawTimes;
      parts.unshift(`before draw ${before.toFixed(1)} ms, draw ${draw.toFixed(1)} ms, after draw ${after.toFixed(1)} ms (budget ${e.budgetMs.toFixed(1)} ms)`);
      if (e.maxDrawMs > draw) parts.unshift(`longest draw ${e.maxDrawMs.toFixed(1)} ms`);
      if (e.unsplit) parts.unshift('another frame lacks draw timing');
    } else if (e.workMs > 0) parts.push(`frame work took ${e.workMs.toFixed(1)} ms${e.budgetMs > 0 ? ` (budget ${e.budgetMs.toFixed(1)} ms)` : ''}`);
    if (e.gpuMs > 0) parts.push(`GPU ${e.gpuMs.toFixed(1)} ms`);
    else if (e.gpuQueueMs > 0) parts.push(`GPU queue ${e.gpuQueueMs.toFixed(0)} ms`);
    const head = parts.join(', ');
    e.cause = head && e.note ? `${head}: ${e.note}` : head || e.note || e.whys.join('; ');
  }

  function absorbInfo(e, info) {
    if (!info) return;
    // Keep the split from the longest handover, never the maxima of
    // two different frames. A later, unsplit reading clears the split.
    if (info.handedMs > e.handedMs) {
      e.handedMs = info.handedMs;
      e.rafLagMs = info.rafLagMs;
    }
    if (info.shownMs > e.shownMs) e.shownMs = info.shownMs;
    if (info.clockMs > e.clockMs) {
      e.clockMs = info.clockMs; e.beatMs = info.beatMs;
      // One run may span several intervals. Keep the observations of the largest gap together.
      e.clockTiming = info.clockTiming || null;
    }
    if (info.fromClock || info._fromClock) e._fromClock = true;
    // The longest elapsed frame and the longest handover may be different
    // draws. Never subtract rafLagMs from workMs. A real or unsplit overrun
    // anywhere in this run vetoes the wait-only diagnosis.
    if (info.workMs > 0) {
      e.waitOnly = (!e.workMs || e.waitOnly) && !!info.waitOnly;
      e.maxDrawMs = Math.max(e.maxDrawMs || 0, info.maxDrawMs || info.drawTimes?.draw || 0);
      if (info.unsplit || !info.drawTimes) e.unsplit = true;
      if (info.workMs > e.workMs) {
        e.workMs = info.workMs;
        e.drawTimes = info.drawTimes;
        if (info.budgetMs > 0) e.budgetMs = info.budgetMs;
      }
    }
    if (info.gpuMs > e.gpuMs) e.gpuMs = info.gpuMs;
    if (info.gpuQueueMs > e.gpuQueueMs) e.gpuQueueMs = info.gpuQueueMs;
    if (info.handMs >= 0 && e.handMs < 0) e.handMs = info.handMs;
    if (info.why && !e.whys.includes(info.why)) e.whys.push(info.why);
  }

  function add(e, kind, s, slots, info, counting) {
    if (!e.kinds.includes(kind)) e.kinds.push(kind);
    if (counting) e.refreshes += slots;
    if (s < e.first) e.first = s;
    if (s > e.last) e.last = s;
    absorbInfo(e, info);
    if (kind !== 'screen' && !e.note) e.note = causeNear(e.first, e.last);
    if (counting && (kind === 'held' || kind === 'lost')) e.shown = true;
    describe(e);
    if (e._isRun || e._isSmall) reconcileEventAccounting(e);
  }

  function merge(e, b) {
    for (const k of b.kinds) if (!e.kinds.includes(k)) e.kinds.push(k);
    if (b.first < e.first) e.first = b.first;
    if (b.last > e.last) e.last = b.last;
    absorbInfo(e, b);
    for (const w of b.whys) if (!e.whys.includes(w)) e.whys.push(w);
    if (!e.note) e.note = b.note || causeNear(e.first, e.last);
    describe(e);
    if (e._isRun || e._isSmall) reconcileEventAccounting(e);
  }

  function commitNewRun(e) {
    e._isRun = true;
    events.push(e);
    if (events.length > log) events.shift();
    runs++;
    reconcileEventAccounting(e);
  }

  function slip(kind, s, slots, info = null) {
    const counting = kind === 'screen' || kind === 'gpu' || kind === 'cadence' || ((kind === 'late' || kind === 'work') ? !trusted() : trust);
    let e = find(events, s);
    if (e) {
      // A held and a lost notification can describe the same scanout.
      // Keep both explanations without charging its refresh twice.
      if (kind === 'screen' && e.kinds.includes(kind) && s === e.anchor) slots = Math.max(0, slots - e.refreshes);
      add(e, kind, s, slots, info, counting);
      return false;
    }
    if (!counting) {
      let b = find(beside, s);
      if (!b) {
        b = blank(s);
        b.open = trust && (kind === 'late' || kind === 'work');
        beside.push(b); besideN++;
        if (beside.length > log) beside.shift();
      }
      add(b, kind, s, slots, info, false);
      return false;
    }
    e = blank(s);
    add(e, kind, s, slots, info, true);
    for (let k = beside.length - 1; k >= 0; k--) if (reaches(e, beside[k].anchor)) { merge(e, beside[k]); beside.splice(k, 1); besideN--; }
    commitNewRun(e);
    return true;
  }

  /** The skips of an entry are in time (the page did its part) until a witness against the page joins it. */
  function tally(e) {
    reconcileEventAccounting(e);
  }

  /**
   * Time lost at picture `s` by the word of one witness: into the account (skip-account.js), and down in the log, with
   * the run it belongs to or as an entry of its own. `timed`: the witness says how long the old picture stood; the
   * others say only that one was late, or that there was too much to do (the GPU's work, the script's), and are taken at
   * their word unless it has been timed.
   */
  function lose(kind, s, ms, info = null, timed = true, force = false) {
    if (!(ms > 0) || !has(s) || !linked[s % ring] || pos[s % ring] <= GRACE_FRAMES || s - stretchFrom <= GRACE_FRAMES) return false;
    if (!force && (kind === 'late' || kind === 'work') && trusted()) { if (timed) wait[s % ring] += ms; return false; }      // (the browser's own times are the count)
    const was = acc.places(), begun = timed ? acc.take(s, ms) : acc.told(s, ms, kind === 'gpu' || kind === 'late' || kind === 'work'), more = acc.places() - was;
    if (!(more > 0)) return false;
    recordHitch(s);
    let e = find(events, s);
    if (!e) {
      e = find(small, s);
      if (!e) {
        e = blank(s);
        e.id = ++eventSeq;
        e.nth = ++nth;
        e._isSmall = true;
        small.push(e);
        if (small.length > log) small.shift();
      }
      add(e, kind, s, Math.max(1, Math.round(ms / beat[s % ring])), info, true);
    } else {
      if (e.id === 0) { e.id = ++eventSeq; e.nth = ++nth; }
      if (kind && (!e.kinds.includes(kind) || info)) add(e, kind, s, 0, info, false);
    }
    e.n += begun; e.lost += more;
    reconcileEventAccounting(e);
    const over = Math.max(tRaf[s % ring], acc.till(s));
    if (over >= lostAt) { lostAt = over; newest = e; }
    return true;
  }

  /** What the page lost while the browser's times were the count, for the pictures whose times never came. */
  function bookWaiting(fromSerial = null, toSerial = null) {
    const hasRange = Number.isInteger(fromSerial) && Number.isInteger(toSerial);
    const lo = hasRange
      ? Math.max(fromSerial, waited + 1, serial - ring + 1)
      : Math.max(waited, lastShown, serial - ring) + 1;
    const hi = hasRange ? Math.min(toSerial, serial) : serial;
    for (let s = lo; s <= hi; s++) {
      const i = s % ring, ms = wait[i];
      wait[i] = 0;
      if (s > waited) waited = s;
      if (ms > 0) {
        if (heavy[i]) {
          const beatBudget = Math.max(floorMs, beat[i] * div);
          lose('work', s, ms, workInfo(i, beatBudget), false, true);
        } else {
          lose('late', s, ms, handMs[i] > LATE_SHARE * acc.place() ? { handedMs: handMs[i], rafLagMs: rafLag[i] } : { clockMs: tRaf[i] - tRaf[(s - 1 + ring) % ring], beatMs: Math.max(floorMs, beat[i]), fromClock: true }, true, true);
        }
      }
    }
  }

  /** The account from nothing: a reset, or a screen whose beat turns out to be another than the one it was kept by. */
  function reopen() {
    acc.reset(); wait.fill(0); small = []; newest = null; lostAt = -Infinity; onlyScreen = 0;
    // Reclassifying the screen clock retracts losses but preserves late starts.
    hitches = webkitBegunLate;
    hitchSeen.set(begunLateSeen);
    causeCounts = emptyCauseCounts(); lostRefreshes = 0;
    for (const e of events) {
      e.n = 0; e.lost = 0; e.own = 0;
      e._countedN = 0; e._primaryCause = null; e._countedRefreshes = 0;
    }
    for (const cp of windowCheckpoints.values()) {
      cp.skips = 0; cp.hitches = cp.webkitBegunLate; cp.lostRefreshes = 0; cp.causeCounts = emptyCauseCounts();
      if (cp.straddle) cp.straddle.clear();
    }
  }

  function settle() {
    if (!trust) return;
    const coming = timesComing();
    for (let k = beside.length - 1; k >= 0; k--) {
      const b = beside[k];
      if (!b.open) continue;
      if (coming) { if (lastShown >= b.last + MERGE_FRAMES + 2) b.open = false; continue; }
      beside.splice(k, 1); besideN--;
      b.open = false;
      const e = find(events, b.anchor);
      if (e) {
        merge(e, b); continue;
      }
      commitNewRun(b);
    }
    if (!coming) bookWaiting();
  }

  function causeNear(s0, s1) {
    for (let s = s1; s >= s0 - 2; s--) if (has(s) && heavy[s % ring]) return notes.get(s) || `a frame of ${work[s % ring].toFixed(1)} ms`;
    return '';
  }

  function judge(b) {
    if (!has(b)) return;
    const ib = b % ring;
    if (judged[ib] || !(tPres[ib] > 0) || !linked[ib]) return;
    let a = b - 1, want = due[ib];
    for (; a >= b - 3 && has(a) && !(tPres[a % ring] > 0); a--) {
      if (!linked[a % ring]) return;
      want += due[a % ring];
    }
    let shownGap = false;
    if (a < b - 3) {
      // Three or more linked frames went without an Element Timing report: scan farther back in the same streak
      // so Pixel/Android Chrome cannot silently drop multi-frame freezes or Element Timing stalls.
      shownGap = true;
      for (; a >= b - SHOWN_GAP_SCAN && has(a) && !(tPres[a % ring] > 0); a--) {
        if (!linked[a % ring]) break;
        want += due[a % ring];
      }
      if (!has(a) || !(tPres[a % ring] > 0)) {
        if (pos[ib] > GRACE_FRAMES) {
          if (typeof onShownGap === 'function') {
            try { onShownGap({ at: tRaf[ib], frame: b, missedFrames: b - a - 1, dP: null, over: null }); } catch { /* ignore */ }
          }
          if (trust) bookWaiting(a + 1, b - 1);
        }
        return;
      }
    } else if (!has(a) || !(tPres[a % ring] > 0)) {
      return;
    }
    judged[ib] = 1;
    shown++;
    const dP = tPres[ib] - tPres[a % ring], over = dP - want;
    if (shownGap && pos[ib] > GRACE_FRAMES && typeof onShownGap === 'function') {
      try { onShownGap({ at: tRaf[ib], frame: b, missedFrames: b - a - 1, dP, over }); } catch { /* ignore */ }
    }
    if (pos[ib] <= GRACE_FRAMES) {
      if (dP <= BREAK_MS) {
        if (dP <= 1 && !(floorMs > 0 && (tRaf[ib] - tRaf[a % ring]) < 0.75 * floorMs)) recordOnsetSkip(a, want);
        else if (over > SHOWN_LATE_MS + coarsePresMs) recordOnsetSkip(b, over);
      } else if (!unasked && dP <= FREEZE_MAX_MS) {
        recordFreezeStall(tRaf[ib], dP, 'shown-freeze');
      }
      return;
    }
    if (dP > BREAK_MS) {
      if (!unasked && dP <= FREEZE_MAX_MS) recordFreezeStall(tRaf[ib], dP, 'shown-freeze');
      if (shownGap && trust) bookWaiting(a + 1, b - 1);
      return;
    }
    if (trust && b - stretchFrom > GRACE_FRAMES) acc.stand(dP <= 1 ? 0 : Math.max(0, acc.place() + over));
    if (dP <= 1) {
      if (floorMs > 0 && (tRaf[ib] - tRaf[a % ring]) < 0.75 * floorMs) return;
      const info = { handMs: handMs[a % ring] };
      slip('lost', a, 1, info);
      if (trust) lose('lost', a, acc.place(), info, false);
    } else if (over > SHOWN_LATE_MS + coarsePresMs) {
      const info = { shownMs: over, handMs: handMs[ib] };
      slip('held', b, Math.max(1, Math.round(over / Math.max(beat[ib], floorMs))), info);
      if (trust) lose('held', b, Math.max(1, Math.round(over / acc.step())) * acc.step() - acc.lostAt(b), info);
    } else if (shownGap && trust) {
      // Multi-frame presentation gap with pending page-side losses in between: settle waiting losses.
      bookWaiting(a + 1, b - 1);
    }
  }

  function frame(stream, t, displayHz = 60, everyNth = 1, direct = false) {
    if (!(t > 0)) return serial;
    active.add(stream);
    const streamName = typeof stream === 'string' && stream ? stream : 'pattern';
    streamDraws[streamName] = (streamDraws[streamName] || 0) + 1;
    totalDraws += 1;
    lastStream = streamName;
    if (t === lastT) return serial;
    // The 90-frame grace for an intermittent handover clock ends as
    // soon as the scheduler explicitly switches to direct drawing.
    if (direct) lastHanded = -1e9;
    recordCoarseSample(isIntMs(t));
    const T = 1000 / (displayHz > 0 ? displayHz : 60), d = Math.max(1, Math.round(everyNth || 1));
    const effBeat = Math.max(floorMs, d * T);
    const seen = Math.max(lastT, clockT < t ? clockT : clockPrev), still = seen - lastT;
    const samePace = hz === displayHz && div === d;
    const dt = t - lastT, follows = inStreak && lastT > 0 && dt > 0 && dt <= BREAK_MS && still <= IDLE_KEEP * effBeat;
    const freezeGap = (!follows && !unasked && inStreak && lastT > 0 && dt > BREAK_MS && dt <= FREEZE_MAX_MS && (t - seen) > BREAK_MS) ? (t - seen) : 0;
    const before = serial >= 0 ? pos[serial % ring] : 0;
    serial++;
    const i = serial % ring;
    pos[i] = follows ? Math.min(255, before + 1) : 0;
    if (!follows) {
      streakFrom = serial;
      gpuRun++;
      gpuRunStart = t;
    }
    const eligible = trust && !unasked && pos[i] > GRACE_FRAMES && serial - stretchFrom > GRACE_FRAMES;
    presentation.draw(serial, eligible, floorMs > 0 && dt < 0.75 * floorMs);
    drawTimes[i] = null;
    tRaf[i] = t; tPres[i] = 0; work[i] = 0; beat[i] = T; linked[i] = follows ? 1 : 0; judged[i] = 0; heavy[i] = 0; handMs[i] = -1;
    onsetSeen[i] = 0; begunLateSeen[i] = 0; hitchSeen[i] = 0;
    due[i] = follows ? still + Math.max(floorMs, Math.min(d * T, t - seen)) : 0;
    notes.delete(serial - ring);
    hz = displayHz > 0 ? displayHz : 60; div = d;
    wait[i] = 0;
    paceAccount(T, d);
    const fresh = !follows || unasked, refresh = fresh ? t : refreshOf(t), lostMs = fresh ? 0 : acc.frame(serial, refresh);
    unasked = false;
    if (fresh) { acc.start(serial, refreshOf(t)); stretchFrom = serial; }
    if (freezeGap > 0) recordFreezeStall(t, freezeGap, 'freeze-stall');
    if (follows) {
      n++;
      for (const cp of windowCheckpoints.values()) {
        if (cp.generation === generation && serial > cp.startSerial) cp.frames += 1;
      }
      const clockGap = t - seen;
      const clockLimit = Math.max(1.4 * floorMs, (d + (d > 1 ? 0.55 : 0.4)) * T) + coarseTimerMs;
      if (pos[i] > GRACE_FRAMES) {
        // Direct rAF has no later handover callback. A late WebKit start
        // is observable on its own, even if it recovers before a skip.
        if (direct && byBeginning && !fresh) {
          const limit = LATE_SHARE * effBeat + coarseTimerMs;
          // At 120 Hz a 60 fps draw arriving one refresh late can land
          // exactly on another refresh. Compare with its scheduled draw
          // too, only after an intentionally paced beat at the same rate.
          const pacedDelay = samePace && d > 1 && pacedBeat > lastT && pacedBeat < t &&
            dt <= effBeat + T + coarseTimerMs ? dt - effBeat : 0;
          const delay = Math.max(t - refresh, pacedDelay);
          if (delay > limit) recordWebkitBegunLate(serial, t, delay, 0, limit);
        }
        const info = { clockMs: clockGap, beatMs: effBeat, fromClock: true };
        if (clockGap >= clockLimit || lostMs > 0) {
          const b = beatA < t ? beatA : beatB, prevWork = work[(serial - 1) % ring];
          const timing = info.clockTiming = { at: t, drawGapMs: dt, beatMs: effBeat, every: d };
          if (prevWork > 0) timing.prevWorkMs = prevWork;
          if (byBeginning) timing.startLagMs = Math.max(0, t - refresh);
          if (b > lastT && b < t) {
            timing.betweenMs = b - lastT;
            timing.callback = b === pacedBeat ? 'paced' : b === stillBeat ? 'still' : 'undrawn';
          } else if (beatA === t) timing.callback = 'none';
        }
        if (clockGap >= clockLimit) slip('late', serial, Math.max(1, Math.round(clockGap / Math.max(T, floorMs)) - (floorMs > d * T ? 1 : d)), info);
        lose('late', serial, lostMs, info);
        if (!trust && pos[i] > GRACE_FRAMES + 1 && serial - stretchFrom > GRACE_FRAMES + 1) acc.stand(acc.stoodMs(serial - 1));
      } else {
        if (clockGap >= clockLimit) recordOnsetSkip(serial, clockGap - effBeat);
        if (clockGap >= 45) recordColdStartHitch({ at: t, frame: serial, pos: pos[i], kind: 'clock', clockMs: clockGap });
      }
    }
    inStreak = true;
    lastT = t;
    settle();
    return serial;
  }

  /**
   * The refresh and the pace as the account takes them: the pacer's word (every `d`th refresh of `T` ms). Where the clock
   * itself beats at another of the known rates, the clock's: a pacer can take a jittering 120 Hz for 140 for a while. And
   * on a screen slower than 60 Hz the screen's.
   */
  function paceAccount(T, d) {
    if (slowHz > 0 && !met60) { acc.pace(1000 / slowHz, 1, floorMs, coarseTimerMs); return; }
    if (floorMs > 0 && knownHz >= 60 && Math.abs(1000 / knownHz - T) > 0.02 * T) {
      const own = 1000 / knownHz, every = Math.max(1, Math.round(d * T / own));
      if (every * own >= floorMs - 0.1) { T = own; d = every; }
    }
    acc.pace(T, d, floorMs, coarseTimerMs);
  }

  function idle(t) {
    if (!(t > 0) || !inStreak) return;
    if (t > clockT) { clockPrev = clockT; clockT = t; }
    acc.still(refreshOf(t)); stillBeat = t;
  }

  // Deliberately waiting with work pending is different from idle(). It changes no deadline.
  function paced(t) { pacedBeat = t; }

  function beatDescription(timing) {
    if (!timing?.betweenMs) return '';
    const what = timing.callback === 'paced' ? 'deferred by the pacer' : timing.callback === 'still' ? 'found nothing moved' : 'not drawn';
    return `, a beat ${timing.betweenMs.toFixed(1)} ms in ${what}`;
  }

  const snapClockHz = (estRaw, hasFastBeats = false) => {
    const est = estRaw > capHz ? capHz : estRaw;
    let near = CLOCK_RATES[0];
    for (const r of CLOCK_RATES) {
      if (r > capHz) break;
      if (Math.abs(r - est) < Math.abs(near - est)) near = r;
    }
    const tol = hasFastBeats && (near === 60 || near === 120) ? 0.06 : 0.05;
    const got = Math.abs(near - est) <= tol * near ? near : Math.round(est);
    return got > capHz ? capHz : got;
  };

  /** The frame clock's beat of time `t`. `restedMs`: how long no loop of the page had waited for a frame when this one was asked for (ahead.js). */
  function clock(t, restedMs = 0) {
    if (!(t > 0)) return false;
    if (t !== beatA) { beatB = beatA; beatA = t; }
    if (restedMs > REST_MS) unasked = true;      // (the Unfold rests 0.9 s between two tiles: until Sat 12 Dec 2026 a skip of 55 refreshes each time)
    const at = refreshOf(t), dt = at - tickLast;
    if (!(tickLast > 0) || dt < 0 || dt > CLOCK_REST_MS) {
      tickLast = at; tickBroken = true;
      fastUpStreak = 0; fastUpSum = 0; fastUpHold = 0;
      return false;
    }
    if (dt < 3.6) return false;
    tickLast = at;
    tickGaps[tickHead] = dt;
    tickCont[tickHead] = tickBroken ? 0 : 1;
    tickBroken = false;
    tickHead = (tickHead + 1) % CLOCK_KEEP;
    if (tickN < CLOCK_KEEP) tickN++;
    tickSince++;
    if (dt >= CLOCK_FAST_UP_MIN_MS && dt <= CLOCK_FAST_UP_MAX_MS) {
      fastUpStreak++; fastUpSum += dt;
    } else {
      fastUpStreak = 0; fastUpSum = 0;
    }
    if (fastUpHold > 0) fastUpHold--;
    if (tickN >= CLOCK_FIRST && tickHz > 0 && tickHz < 100 && fastUpStreak >= CLOCK_FAST_UP_STREAK) {
      const gotFast = snapClockHz(Math.min(120, 1000 / (fastUpSum / fastUpStreak)));
      if (gotFast > tickHz) {
        tickHz = gotFast; tickSince = 0; fastUpHold = CLOCK_FAST_UP_HOLD_TICKS;
        knownHz = CLOCK_RATES.includes(gotFast) ? gotFast : 0;
        return true;
      }
    }
    if (tickN < CLOCK_FIRST || tickSince < 4) return false;
    tickSince = 0;
    const s = tickSort.subarray(0, tickN);
    s.set(tickGaps.subarray(0, tickN));
    s.sort();
    const recenter = (seed, loMul = 0.65, hiMul = 1.45) => {
      let c = seed;
      for (let pass = 0; pass < 3; pass++) {
        const lo = loMul * c, hi = hiMul * c;
        let sum = 0, k = 0;
        for (let i = 0; i < tickN && s[i] <= hi; i++) if (s[i] >= lo) { sum += s[i]; k++; }
        if (k > 0) c = sum / k;
      }
      return c;
    };
    let c = recenter(s[Math.max(3, Math.floor(CLOCK_SHARE * (tickN - 1)))]);
    let est = 1000 / c;
    if (est > CLOCK_HIGH_HZ) {
      let tightN = 0, pairN = 0, fastPairs = 0;
      const loT = 0.85 * c, hiT = 1.15 * c, hiP = 1.2 * c;
      for (let i = 0; i < tickN && s[i] <= hiT; i++) if (s[i] >= loT) tightN++;
      const start = tickN < CLOCK_KEEP ? 0 : tickHead;
      for (let i = 1; i < tickN; i++) {
        const idx = (start + i) % CLOCK_KEEP;
        if (!tickCont[idx]) continue;
        const g0 = tickGaps[(start + i - 1) % CLOCK_KEEP], g1 = tickGaps[idx];
        tickPairSort[pairN++] = 0.5 * (g0 + g1);
        if (g0 <= hiP && g1 <= hiP) fastPairs++;
      }
      const recenterPairs = () => {
        if (pairN < 4) return false;
        const ps = tickPairSort.subarray(0, pairN);
        ps.sort();
        const pSeed = ps[Math.max(2, Math.floor(0.25 * (pairN - 1)))];
        let pSum = 0, pK = 0;
        for (let i = 0; i < pairN && ps[i] <= 1.25 * pSeed; i++) if (ps[i] >= 0.75 * pSeed) { pSum += ps[i]; pK++; }
        if (pK > 0) { c = pSum / pK; return true; }
        return false;
      };
      if (tightN < Math.max(12, Math.ceil(0.5 * tickN))) {
        let firstSlow = 0;
        while (firstSlow < tickN && s[firstSlow] < CLOCK_HIGH_MIN_MS) firstSlow++;
        if (firstSlow < tickN) c = recenter(s[firstSlow + Math.floor(CLOCK_SHARE * (tickN - 1 - firstSlow))], 0.55, 1.45);
        else recenterPairs();
        est = 1000 / c;
      } else if (fastPairs < Math.max(6, Math.floor(0.25 * tickN)) && recenterPairs()) {
        est = 1000 / c;
      }
    }
    let fast120N = 0, fast120Sum = 0, slow60N = 0;
    for (let i = 0; i < tickN; i++) {
      const g = s[i];
      if (g >= 7.0 && g <= 9.4) { fast120N++; fast120Sum += g; }
      else if (g >= 14.5 && g <= 19.0) slow60N++;
    }
    const hasFastBeats = fast120N >= 4;
    if (est > 75 && est < 120 && fast120N >= Math.max(4, Math.ceil(CLOCK_SHARE * tickN))
      && (slow60N >= 2 || (est > 100 && fast120N >= Math.ceil(0.35 * tickN)))) {
      c = recenter(fast120Sum / fast120N, 0.80, 1.20);
      est = 1000 / c;
    }
    const got = snapClockHz(est, hasFastBeats);
    if (got < tickHz && fastUpHold > 0) return false;
    // (a screen of 48 or 50 Hz draws all that it can show: its refresh is a picture's time. Told from a page that is slow
    // by the steadiness of its beat, only while no beat of 58 Hz or more was ever seen, and only where the browser's
    // time of a frame is the screen's: defaultSlowScreens)
    if (got >= 58) met60 = true;
    else if (slowScreens && SLOW_SCREENS.includes(got) && s[Math.floor(0.75 * (tickN - 1))] - s[Math.floor(0.25 * (tickN - 1))] <= 1) { if (!met60 && !slowHz) reopen(); slowHz = got; }
    else slowHz = 0;
    if (got === tickHz) return false;
    tickHz = got;
    knownHz = CLOCK_RATES.includes(got) ? got : 0;
    return true;
  }

  function resetDragState() {
    dragLastDrawT = 0; dragLastMoveT = 0; dragLastDrawAt = 0; dragLastMoveAt = 0; dragActiveFrames = 0; dragZeroMoveDraws = 0;
  }

  function rest(stream) {
    if (stream === undefined || stream === null) active.clear();
    else active.delete(stream);
    if (active.size === 0) {
      inStreak = false; lastT = 0; clockT = 0; clockPrev = 0; gpuQueueStreak = 0;
      resetDragState();
    }
  }

  function presented(s, t, onAccepted) {
    if (!Number.isSafeInteger(s) || !has(s) || s <= resetSerial || !Number.isFinite(t) || t <= 0) return false;
    const i = s % ring;
    if (t < tRaf[i] || tPres[i] > 0) return false;
    // Delivery order is arbitrary. Compare the nearest reported frames in
    // draw order, stopping at a rest. Equal times can be a real lost frame.
    // Rejecting a reversal leaves the slot free for a valid late report.
    for (let a = s - 1; has(a) && linked[(a + 1) % ring]; a--) {
      const prev = tPres[a % ring];
      if (prev > t) return false;
      if (prev) break;
    }
    for (let b = s + 1; b <= lastShown && linked[b % ring]; b++) {
      const next = tPres[b % ring];
      if (!next) continue;
      if (next < t) return false;
      break;
    }
    onAccepted?.(s, t);
    recordPresCoarseSample(t);
    presentation.presented(s, SHOWN_LATE_MS + coarsePresMs);
    const was = acc.places();
    tPres[i] = t;
    if (s > lastShown) lastShown = s;
    const lat = t - tRaf[i];
    if (lat > 0 && lat < 500) { latBuf[latHead] = lat; latHead = (latHead + 1) % latBuf.length; if (latN < latBuf.length) latN++; }
    judge(s);
    for (let k = 1; k <= 3; k++) judge(s + k);
    settle();
    return acc.places() !== was;
  }

  function handed(t, lateMs, rafLagMs) {
    if (!(lateMs >= 0) || serial < 0 || !inStreak) return false;
    const i = serial % ring, T = 1000 / hz, drawBeat = T * div, effDrawBeat = Math.max(floorMs, drawBeat);
    if (!(t > tRaf[i])) return false;
    // (the picture goes over in the first beat after it was drawn; a later one has nothing of it to hand over. More than a
    // second late is no lateness but a break, as it is for the clock: a computer that slept, a page that was stopped)
    const refT = refreshOf(t);
    const first = handMs[i] < 0 || t === handT, ms = first && t - tRaf[i] <= BREAK_MS && lateMs <= BREAK_MS ? acc.handed(serial, refT, lateMs) : 0;
    if (first) handT = t;
    const limit = LATE_SHARE * effDrawBeat + coarseTimerMs;
    if (byBeginning && first && pos[i] > GRACE_FRAMES && t - tRaf[i] <= BREAK_MS && lateMs <= BREAK_MS) {
      const begunLateMs = t - refT;
      if (begunLateMs > 0.25 && (begunLateMs + lateMs) > limit) recordWebkitBegunLate(serial, t, begunLateMs, lateMs, limit);
    }
    const told = () => lose('late', serial, ms, { handedMs: lateMs, rafLagMs });
    if (t - tRaf[i] > 1.6 * effDrawBeat) return told();
    if ((div > 1 || floorMs > T) && handMs[i] >= 0 && lateMs <= 0.5 * effDrawBeat) return told();
    answerBuf[answerHead] = lateMs; answerHead = (answerHead + 1) % answerBuf.length; if (answerN < answerBuf.length) answerN++;
    if (lateMs > answerWorst) answerWorst = lateMs;
    if (!genHasHandover || lateMs > genHandoverMaxMs) { genHasHandover = true; genHandoverMaxMs = lateMs; }
    for (const cp of windowCheckpoints.values()) {
      if (cp.generation === generation && serial > cp.startSerial) {
        if (!cp.hasHandover || lateMs > cp.handoverMaxMs) { cp.hasHandover = true; cp.handoverMaxMs = lateMs; }
      }
    }
    handMs[i] = lateMs;
    rafLag[i] = Number.isFinite(rafLagMs) && rafLagMs >= 0 && rafLagMs <= lateMs ? rafLagMs : -1;
    lastHanded = serial;
    recordCoarseSample(isIntMs(t) && isIntMs(lateMs));
    if (pos[i] <= GRACE_FRAMES) {
      if (lateMs > limit) recordOnsetSkip(serial, lateMs);
      if (lateMs >= 25) recordColdStartHitch({ at: t, frame: serial, pos: pos[i], kind: 'handed', handedMs: lateMs });
      return false;
    }
    if (lateMs <= limit) return told();
    slip('late', serial, Math.max(1, Math.round(lateMs / Math.max(T, floorMs))), { handedMs: lateMs, rafLagMs });
    return told();
  }

  function commitGpuSkip(val, info) {
    if (serial - lastGpuSkipFrame <= 1) return false;
    const eExisting = find(events, serial);
    lastGpuSkipFrame = serial;
    // A timer or fence does not measure presentation. Report only the
    // refreshes in the estimate booked here, not the entire age of the queue.
    const loss = acc.over(val);
    if (eExisting) add(eExisting, 'gpu', serial, 0, info, true);
    else slip('gpu', serial, Math.max(1, Math.round(loss / beat[serial % ring])), info);
    return lose('gpu', serial, loss, info, false);
  }

  function annotateTrustedGpu(info) {
    const eExisting = find(events, serial);
    if (eExisting) { absorbInfo(eExisting, info); describe(eExisting); return; }
    const bExisting = find(beside, serial);
    if (bExisting) { absorbInfo(bExisting, info); describe(bExisting); }
  }

  // WebGL finishes queries asynchronously. A late result from before
  // rest belongs to the old motion. Two modest overruns count only when
  // the same timer reports both in this run, even if it samples sparsely.
  function noteGpuOverrun(t, gpuMs, budgetMs = 1000 / 60, timer = defaultTimer, issuedAt) {
    if (!(gpuMs > 0) || !(budgetMs > 0) || serial < 0 || !inStreak) return false;
    budgetMs = Math.max(floorMs, budgetMs);
    if (Number.isFinite(issuedAt) && issuedAt < gpuRunStart) return false;
    if (pos[serial % ring] <= GRACE_FRAMES || gpuMs <= budgetMs * 1.05) { timer.overrunRun = 0; return false; }
    if (trusted()) {
      annotateTrustedGpu({ gpuMs, why: `GPU took ${gpuMs.toFixed(1)} ms (budget ${budgetMs.toFixed(1)} ms)` });
      return false;
    }
    const sustained = timer.overrunRun === gpuRun;
    timer.overrunRun = gpuRun;
    if (gpuMs <= budgetMs * 1.35 && !sustained) return false;
    return commitGpuSkip(gpuMs, { gpuMs, why: `GPU took ${gpuMs.toFixed(1)} ms (budget ${budgetMs.toFixed(1)} ms)` });
  }

  function noteGpuQueue(t, inFlight, oldestAgeMs, budgetMs = 1000 / 60, pending = null) {
    if (!(inFlight >= 0) || !(oldestAgeMs >= 0) || !(budgetMs > 0) || serial < 0 || !inStreak) return false;
    budgetMs = Math.max(floorMs, budgetMs);
    if (pos[serial % ring] <= GRACE_FRAMES || inFlight < 1 || oldestAgeMs <= budgetMs * 1.15) { gpuQueueStreak = 0; return false; }
    if (trusted()) {
      annotateTrustedGpu({ gpuQueueMs: oldestAgeMs, why: `GPU queue backed up (${inFlight} frame${inFlight === 1 ? '' : 's'}, ${oldestAgeMs.toFixed(0)} ms)` });
      return false;
    }
    gpuQueueStreak += 1;
    const singleSevere = oldestAgeMs >= budgetMs * 1.35 || (inFlight >= 2 && oldestAgeMs >= budgetMs * 1.25);
    if (!singleSevere && gpuQueueStreak < 2) return false;
    // An early poll can be on time. Consume the wait only when it
    // qualifies, even if a nearby measured loss already covered it.
    if (pending?.counted) return false;
    if (pending) pending.counted = true;
    return commitGpuSkip(oldestAgeMs, { gpuQueueMs: oldestAgeMs, why: `GPU queue backed up (${inFlight} frame${inFlight === 1 ? '' : 's'}, ${oldestAgeMs.toFixed(0)} ms)` });
  }

  function commitCadenceSkip(s, at, slots, info, span = info.clockMs || info.gapMs || 0) {      // (`span`: the same time by the refreshes)
    if (s < 0 || s === lastCadenceSkipFrame) return false;
    lastCadenceSkipFrame = s;
    const lastEv = events.length > 0 ? events[events.length - 1] : null, owed = () => lose('cadence', s, acc.beyond(span) - acc.lostSince(refreshOf(at) - span + 0.01), info);
    if (lastEv && lastEv.last >= s - 1) {
      add(lastEv, 'cadence', s, 0, info, true);
      return owed();
    }
    const e = blank(s);
    if (at > 0) e.at = at;
    add(e, 'cadence', s, Math.max(1, slots), info, true);
    for (let k = beside.length - 1; k >= 0; k--) if (beside[k].anchor >= s - 1 && beside[k].anchor <= s + 1) { merge(e, beside[k]); beside.splice(k, 1); besideN--; }
    commitNewRun(e);
    return owed();
  }

  function noteDragFrame(t, { holding = false, moving = false, drew = true, stepPx = null, jerk = false, stall = null } = {}) {
    const PAUSE_MS = 180;
    if (!holding || !(t > 0)) {
      resetDragState();
      // A camera can stay put on timely frames, even while the fluid moves.
      // Only a measured freeze followed by catch-up qualifies, never a pop alone.
      if (!stall || !drew || !moving || !inStreak || serial < 0 ||
          tRaf[serial % ring] !== t || pos[serial % ring] <= GRACE_FRAMES) return false;
      const ms = stall.gapMs, period = Math.max(floorMs, 1000 * div / hz);
      if (!(ms >= 1.55 * period && ms <= PAUSE_MS)) return false;
      return commitCadenceSkip(serial, t, Math.max(1, Math.round(ms / period) - 1),
        { gapMs: ms, why: `${stall.mode}-cadence (${ms.toFixed(1)} ms between camera steps)` });
    }
    const stepOk = stepPx === null || (Number.isFinite(stepPx) && stepPx >= 0.75) || jerk;
    const movedNow = Boolean(moving && stepOk);
    if (!drew) {
      acc.still(refreshOf(t)); stillBeat = t;      // (the hand had not moved on: nothing was due, unless the step after it says that it had)
      if (dragLastMoveT > 0 && t - dragLastMoveT > PAUSE_MS) resetDragState();
      return false;
    }
    if (!movedNow) {
      if (dragLastMoveT > 0 && t - dragLastMoveT > PAUSE_MS) {
        resetDragState();
        dragLastDrawT = t; dragLastDrawAt = refreshOf(t);
      } else {
        dragLastDrawT = t; dragLastDrawAt = refreshOf(t);
        if (dragLastMoveT > 0) dragZeroMoveDraws += 1;
      }
      return false;
    }
    const prevDrawT = dragLastDrawT, prevMoveT = dragLastMoveT, prevActive = dragActiveFrames, zeroDraws = dragZeroMoveDraws, spanDraw = refreshOf(t) - dragLastDrawAt, spanMove = refreshOf(t) - dragLastMoveAt;
    dragLastDrawT = dragLastMoveT = t;
    dragLastDrawAt = dragLastMoveAt = refreshOf(t);
    dragZeroMoveDraws = 0;
    if (!(prevMoveT > 0) || t - prevMoveT > PAUSE_MS) {
      dragActiveFrames = 1;
      return false;
    }
    dragActiveFrames = prevActive + 1;
    if (serial < 0 || !inStreak || pos[serial % ring] <= GRACE_FRAMES || prevActive < 1) return false;
    const T = 1000 / (hz > 0 ? hz : 60);
    const effBeat = Math.max(floorMs > 0 ? floorMs : 1000 / 60, Math.max(1, div) * T);
    const minGap = Math.max(26, 1.55 * effBeat);
    const dtDraw = prevDrawT > 0 ? t - prevDrawT : 0;
    const dtMove = t - prevMoveT;
    if (dtDraw >= minGap && dtDraw <= PAUSE_MS) {
      const missed = Math.max(1, Math.round(dtDraw / effBeat) - 1);
      return commitCadenceSkip(serial, t, missed, {
        clockMs: dtDraw, beatMs: effBeat, why: `drag-cadence (${dtDraw.toFixed(1)} ms between drawn frames)`,
      }, spanDraw);
    }
    const catchUpStall = (jerk || (zeroDraws >= 1 && zeroDraws <= 3 && Number.isFinite(stepPx) && stepPx >= 6)) && dtMove >= minGap && dtMove <= PAUSE_MS;
    if (catchUpStall) {
      const missed = Math.max(1, Math.round(dtMove / effBeat) - 1);
      return commitCadenceSkip(serial, t, missed, {
        clockMs: dtMove, beatMs: effBeat, why: `drag-cadence (${dtMove.toFixed(1)} ms between drag steps)`,
      }, spanMove);
    }
    return false;
  }

  // The WebKit strip carries the serial itself, unlike the two external
  // display counters. Charge each missing submitted frame once. A repeated
  // marker and its subsequent jump describe the same missing picture.
  function missedSerial(s) {
    if (!Number.isInteger(s) || !has(s) || s <= resetSerial || s <= stretchFrom + GRACE_FRAMES || trusted()) return false;
    const i = s % ring;
    if (!linked[i] || pos[i] <= GRACE_FRAMES) return false;
    const ms = acc.place() - acc.lostAt(s);
    if (ms < 0.01) return false;
    const info = { why: 'the compositor passed over a submitted frame number' };
    slip('screen', s, 1, info);
    return lose('screen', s, ms, info);
  }

  function screen(t, refreshes = 1, how = 'held', displayHz = 0) {
    if (!(t > 0) || serial < 0) return false;
    // After a display change the pacer can still be running on the old
    // clock. Use the witness display's beat, or the beat at the frame.
    const known = displayHz > 0 ? 1000 / displayHz : 0;
    let best = -1, bd = Infinity, bestBeat = 0;
    for (let s = serial; s >= 0 && s > serial - ring; s--) {
      const T = known || beat[s % ring];
      const d = Math.abs(tRaf[s % ring] - (t - SCREEN_LAG * T));
      if (d < bd) { bd = d; best = s; bestBeat = T; }
    }
    if (best <= resetSerial || bd > SCREEN_REACH * bestBeat) return false;
    const i = best % ring;
    if (!linked[i] || pos[i] <= GRACE_FRAMES) return false;
    const k = Math.max(1, Math.round(refreshes) || 1);
    const info = { why: how === 'lost' ? 'a frame was left out on its way to the screen' : `its old picture stayed for ${k === 1 ? 'a refresh' : `${k} refreshes`}` };
    slip('screen', best, k, info);
    lose('screen', best, k * bestBeat, info, false);
    return true;
  }

  function workInfo(i, budgetMs) {
    const times = drawTimes[i], workMs = work[i];
    // Count elapsed time as before. Only change attribution when waiting
    // outside a short draw alone consumed an entire frame.
    const waitOnly = !!times && times.draw < budgetMs && times.before + times.after >= budgetMs;
    return { workMs, budgetMs, drawTimes: times, waitOnly,
      why: `frame ${times ? 'elapsed' : 'work took'} ${workMs.toFixed(1)} ms (budget ${budgetMs.toFixed(1)} ms)` };
  }

  function ended(s, tEnd, note = null, drawT, start, end) {
    if (!has(s)) return false;
    const i = s % ring, w = tEnd - tRaf[i];
    if (!(w >= 0)) return false;
    if (w > BREAK_MS) {
      if (unasked || w > FREEZE_MAX_MS) return false;
      work[i] = w; heavy[i] = 1;
      if (w > worstWork) worstWork = w;
      if (!genHasWork || w > genWorkMaxMs) { genHasWork = true; genWorkMaxMs = w; }
      slow++; lastSlowAt = tRaf[i];
      for (const cp of windowCheckpoints.values()) {
        if (cp.generation === generation && s > cp.startSerial) {
          if (!cp.hasWork || w > cp.workMaxMs) { cp.hasWork = true; cp.workMaxMs = w; }
          cp.slowFrames += 1;
        }
      }
      const what = note ? String(note() || '') : '';
      if (what) notes.set(s, what);
      slowFrames.push({ at: tRaf[i], frame: s, ms: w, usualMs: usual, what });
      if (slowFrames.length > log) slowFrames.shift();
      recordFreezeStall(tRaf[i], w, 'work-freeze');
      return true;
    }
    work[i] = w;
    if (w > worstWork) worstWork = w;
    if (!genHasWork || w > genWorkMaxMs) { genHasWork = true; genWorkMaxMs = w; }
    for (const cp of windowCheckpoints.values()) {
      if (cp.generation === generation && s > cp.startSerial) {
        if (!cp.hasWork || w > cp.workMaxMs) { cp.hasWork = true; cp.workMaxMs = w; }
      }
    }
    let isSlow = false;
    const beatBudget = Math.max(floorMs, beat[i] * div);
    // A delayed end marker can arrive after the next draw. Reject its
    // newer timestamps instead of joining two frames. No hot-path object.
    if (w > beatBudget && drawT === tRaf[i] && drawT <= start && start <= end && end <= tEnd) {
      drawTimes[i] = { before: start - drawT, draw: end - start, after: tEnd - end };
    }
    if (pos[i] <= GRACE_FRAMES && w > Math.max(beatBudget * 1.05, beatBudget + coarseTimerMs)) {
      recordOnsetSkip(s, w - beatBudget);
    }
    if ((pos[i] <= GRACE_FRAMES || usualN < 20) && w >= 35) {
      recordColdStartHitch({ at: tRaf[i], frame: s, pos: pos[i], kind: 'work', workMs: w, cause: note ? String(note() || '') : '' });
    }
    const spike = usualN >= 20 && w > Math.max(1.8 * usual, usual + 2, 0.3 * beatBudget);
    const crawl = absSlowShare > 0 && pos[i] > GRACE_FRAMES && w > absSlowShare * beatBudget;
    if (spike || crawl) {
      isSlow = true; heavy[i] = 1; slow++; lastSlowAt = tRaf[i];
      for (const cp of windowCheckpoints.values()) {
        if (cp.generation === generation && s > cp.startSerial) cp.slowFrames += 1;
      }
      const what = note ? String(note() || '') : '';
      if (what) notes.set(s, what);
      slowFrames.push({ at: tRaf[i], frame: s, ms: w, usualMs: usual, what });
      if (slowFrames.length > log) slowFrames.shift();
      for (const e of events) if (!e.note && s >= e.first - 2 && s <= e.last) { e.note = what || `a frame of ${w.toFixed(1)} ms`; describe(e); }
    }
    if (pos[i] > GRACE_FRAMES && w > Math.max(beatBudget * 1.05, beatBudget + coarseTimerMs)) {
      heavy[i] = 1;
      const what = notes.get(s) || (note ? String(note() || '') : '');
      if (what && !notes.has(s)) notes.set(s, what);
      const info = workInfo(i, beatBudget);
      if (!trusted()) {
        slip('work', s, Math.max(1, Math.floor(w / beatBudget)), info);
        // (the next frame says whether this picture came late, by its handover or by when it began: a drawing of 20 ms goes over
        // 4 ms after its refresh, and is in time. The work is asked where no handover is told, and in WebKit at 120 Hz or under
        // frame-clock relay: a frame that waited there for the drawing begins when it is done and says so of itself, and not of
        // the picture it takes over)
        const frameClockRelay = typeof isFrameClockActive === 'function'
          ? !!isFrameClockActive()
          : (typeof window !== 'undefined' && window?.__ssFrameClock?.mode === 'relay' && !!window.__ssFrameClock?.running);
        if (serial - lastHanded > 90 || (byBeginning && (div > 1 || frameClockRelay))) lose('work', s, acc.over(w), info, false);
      } else {
        // When Element Timing is trusted, keep the work witness in `beside` and queue fallback loss in `wait[]` so
        // if Element Timing stops arriving or skips 4+ frames (shown-gap), severe frame work overruns are still counted.
        slip('work', s, Math.max(1, Math.floor(w / beatBudget)), info);
        const overMs = acc.over(w);
        if (overMs > wait[i]) wait[i] = overMs;
      }
    }
    usualBuf[usualHead] = w; usualHead = (usualHead + 1) % usualBuf.length; if (usualN < usualBuf.length) usualN++;
    usualSort.set(usualBuf);
    usual = usualSort.subarray(0, usualN).sort()[usualN >> 1];
    return isSlow;
  }

  function reset() {
    generation += 1; eventSeq = 0; lostRefreshes = 0;
    presentation.reset(serial);
    n = 0; shown = 0; runs = 0; slow = 0; clockSkips = 0; lastSlowAt = -Infinity; worstWork = 0;
    onsetSkips = 0; onsetWorstMs = 0; webkitBegunLate = 0; freezeStalls = 0; freezeMaxMs = 0;
    events = []; beside = []; besideN = 0; slowFrames = []; notes.clear(); heavy.fill(0);
    onsetSeen.fill(0); begunLateSeen.fill(0);
    coldStartHitches = 0; coldStartEvents = [];
    inTime = 0; gpuShown = 0; resetSerial = serial;
    causeCounts = emptyCauseCounts();
    genHasHandover = false; genHandoverMaxMs = 0; genHasWork = false; genWorkMaxMs = 0;
    windowCheckpoints.clear();
    reopen();
    gpuRun++; gpuRunStart = lastT; gpuQueueStreak = 0; lastGpuSkipFrame = -1e9;
    resetDragState(); lastCadenceSkipFrame = -1e9;
    latN = 0; latHead = 0; answerN = 0; answerHead = 0; answerWorst = 0;
    lastShown = -1e9; lastHanded = -1e9;
    streakFrom = Math.max(0, serial);
  }

  /** The page went out of sight, or came back: what was not drawn meanwhile nobody missed. The account begins a new stretch. */
  function away() { unasked = true; }

  function setTrust(v) { if (!!v !== trust) streakFrom = Math.max(0, serial); trust = !!v; }
  function setTargetHz(hzNext) {
    targetHz = Number.isFinite(hzNext) && hzNext > 0 ? hzNext : 0;
    floorMs = targetHz > 0 ? 1000 / targetHz : 0;
  }

  function trace(since = -1) {
    const out = [];
    for (let s = Math.max(0, serial - ring + 1, since + 1); s <= serial; s++) { const i = s % ring; out.push([s, tRaf[i], linked[i] ? due[i] : 0, tPres[i], handMs[i]]); }
    return out;
  }
  const medianOf = (buf, sortBuf, len) => { sortBuf.set(buf); return sortBuf.subarray(0, len).sort()[len >> 1]; };
  const told = (e) => {
    const o = {
      ...(e.id > 0 ? { id: e.id } : {}),
      at: e.at, first: e.first, last: e.last, kinds: e.kinds.slice(), refreshes: e.refreshes,
      n: e.n, lost: Math.round(100 * e.lost) / 100, cause: e.cause,
      ...(e._primaryCause ? { primaryCause: e._primaryCause } : {}),
    };
    // (each by its name: the telemetry reads the whole log at every skip, and a loop over the names took twice as long)
    if (e.handedMs > 0) o.handedMs = e.handedMs;
    if (Number.isFinite(e.rafLagMs) && e.rafLagMs >= 0 && e.rafLagMs <= e.handedMs) o.rafLagMs = e.rafLagMs;
    if (e.shownMs > 0) o.shownMs = e.shownMs;
    if (e.clockMs > 0) o.clockMs = e.clockMs;
    if (e.clockTiming) o.clockTiming = { ...e.clockTiming };
    // The account needs the original 'work' witness for de-duplication.
    // Report a clock delay in its place so log readers agree with the meter.
    if (e.waitOnly) o.kinds = o.kinds.map(k => k === 'work' ? 'clock' : k);
    if (e.workMs > 0) o.workMs = e.workMs;
    if (e.budgetMs > 0) o.budgetMs = e.budgetMs;
    if (e.gpuMs > 0) o.gpuMs = e.gpuMs;
    if (e.gpuQueueMs > 0) o.gpuQueueMs = e.gpuQueueMs;
    return o;
  };
  const compactCauses = (counts) => {
    const out = { clock: counts.clock || 0 };
    for (const k of PRIMARY_CAUSES) {
      if ((counts[k] || 0) > 0) out[k] = counts[k];
    }
    return out;
  };

  // A moving frame needs the current rates. Sorting latency samples and copying histories can wait for a report.
  const drawHz = () => hz / div;
  const lastEvent = () => newest ? told(newest) : null;
  /** The log of the account: the runs in which time was lost, and the losses too small to be one, in their order. */
  function entries() {
    const list = events.filter((e) => e.lost > 0);
    return small.length ? list.concat(small).sort((a, b) => a.nth - b.nth).slice(-log) : list;
  }
  /**
   * The frames a second for the line: 60 less the skips of the last second of motion. At rest the last motion's number
   * would go on saying that frames are missing when nothing moves (his 53 of Fri 11 Dec 2026, 22:04): once the newest
   * skip is no longer news (as long as the dot is red for it), none is missing.
   */
  const known = () => (trusted() ? lastShown : serial);      // (the browser's word of a picture comes 70 ms after it)
  const fpsLine = (now = 0) => (serial < 0 ? 0 : wholeRate(now - lostAt > RECENT_MS ? acc.full() : acc.fps(known())));
  /** The counts by runs, as they were before the account: what the governor goes by. */
  const runStats = () => ({
    frames: n, shown, skips: runs, hitches, clockSkips, inTimeSkips: trust ? inTime : 0, gpuShownSkips: trust ? gpuShown : 0,
    by: trusted() ? 'shown' : serial - lastHanded <= 90 ? 'handover' : 'clock',
  });
  const cursor = () => ({
    generation, serial, eventSeq, frames: n, skips: acc.skips(), hitches, slow, lostRefreshes, onsetSkips, webkitBegunLate,
    totalDraws, lastStream, lastHanded, lastShown,
    handoverWorst: answerWorst,
    streamDraws: { ...streamDraws },
  });
  const drawSerial = (stream = null) => (stream ? (streamDraws[stream] || 0) : totalDraws);

  function stats() {
    const latencyMs = latN > 0 ? medianOf(latBuf, latSort, latN) : 0;
    const byShown = trusted(), coming = shown > 0 && serial - lastShown <= 90;
    for (const e of events) tally(e);
    for (const e of small) tally(e);
    return {
      generation, serial, eventSeq, lostRefreshes,
      frames: n, shown, skips: acc.skips(), hitches, slow, lastSkipAt: lostAt, lastSlowAt,
      fpsLine: fpsLine(), fpsFull: acc.full(), fpsFrames: acc.drawnIn(known()), lostPictures: acc.places(), stood: acc.stood(), skipRule: 2, skipRuns: runs,
      screenSkips: trust ? 0 : onlyScreen, lastSkipScreen: !!newest && newest.kinds.includes('screen') && !ofPage(newest),
      clockSkips, causes: { clock: clockSkips }, causeCounts: { ...causeCounts },
      displayHz: hz, every: div, drawHz: drawHz(), targetHz, clockHz: tickHz,
      by: byShown ? 'shown' : serial - lastHanded <= 90 ? 'handover' : 'clock',
      handoverMs: answerN ? { usual: medianOf(answerBuf, answerSort, answerN), worst: answerWorst } : null,
      lateAfterMs: LATE_SHARE * Math.max(floorMs, (1000 * div) / hz) + coarseTimerMs,
      coarseTimerMs, coarsePresMs, coldStartHitches, coldStartEvents: coldStartEvents.map((e) => ({ ...e })),
      shownLateMs: SHOWN_LATE_MS, trust,
      inTimeSkips: trust ? onlyScreen : 0,
      gpuShownSkips: trust ? gpuShown : 0,
      pageLate: trust ? { frames: besideN, events: beside.map(told) } : null,
      browser: coming ? { frames: shown, counted: trust, reports: trust ? 0 : besideN, latencyMs, events: trust ? [] : beside.map(told) } : null,
      usualMs: usual, worstMs: worstWork, latencyMs,
      onsetSkips, onsetWorstMs, webkitBegunLate, measuresLateStarts: byBeginning, freezeStalls, freezeMaxMs,
      events: entries().map(told), slowFrames: slowFrames.map((f) => ({ ...f })),
    };
  }

  function windowMax(since = -1, opts = null) {
    const isObj = since && typeof since === 'object';
    const rawSerial = isObj ? since.serial : since;
    const sinceSerial = (Number.isFinite(rawSerial) || rawSerial === Infinity) ? rawSerial : -1;
    const sinceEventId = isObj && Number.isFinite(since.eventSeq) ? since.eventSeq : (opts && Number.isFinite(opts.eventSeq) ? opts.eventSeq : null);
    const sinceGen = isObj && Number.isFinite(since.generation) ? since.generation : (opts && Number.isFinite(opts.generation) ? opts.generation : null);
    const genReset = sinceGen !== null && sinceGen !== generation;
    const effectiveSerial = genReset ? -1 : sinceSerial;
    const effectiveEventId = genReset ? 0 : sinceEventId;
    const peek = Boolean((isObj && since.peek) || (opts && typeof opts === 'object' && opts.peek));

    if (effectiveSerial === Infinity) {
      if (!peek) registerWindowCheckpoint(serial, eventSeq);
      return {
        generation, serial, eventSeq, frames: 0, skips: 0, hitches: 0, lostRefreshes: 0, slowFrames: 0,
        causeCounts: emptyCauseCounts(), causes: {},
        handoverMaxMs: null, workMaxMs: null, hasHandover: false, hasWork: false,
        onsetSkips: 0, onsetWorstMs: 0, webkitBegunLate: 0, freezeStalls: 0, freezeMaxMs: 0,
        lostDetail: false, resetDetected: genReset,
      };
    }

    if (effectiveSerial < 0) {
      if (!peek) registerWindowCheckpoint(serial, eventSeq);
      const hasFrames = n > 0 || serial >= 0;
      return {
        generation, serial, eventSeq, frames: n, skips: acc.skips(), hitches, lostRefreshes, slowFrames: slow,
        causeCounts: { ...causeCounts }, causes: compactCauses(causeCounts),
        handoverMaxMs: genHasHandover ? genHandoverMaxMs : (hasFrames ? 0 : null),
        workMaxMs: genHasWork ? genWorkMaxMs : (hasFrames ? 0 : null),
        hasHandover: genHasHandover, hasWork: genHasWork,
        onsetSkips, onsetWorstMs, webkitBegunLate, freezeStalls, freezeMaxMs,
        lostDetail: (serial + 1) > ring || eventSeq > log,
        resetDetected: genReset,
      };
    }

    let cp = null;
    if (effectiveEventId !== null) {
      cp = windowCheckpoints.get(`${generation}:${effectiveSerial}:${effectiveEventId}`) || null;
    } else {
      for (const candidate of windowCheckpoints.values()) {
        if (candidate.generation === generation && candidate.startSerial === effectiveSerial) { cp = candidate; break; }
      }
    }

    if (cp) {
      const out = {
        generation, serial, eventSeq,
        frames: cp.frames, skips: cp.skips, hitches: cp.hitches, lostRefreshes: cp.lostRefreshes, slowFrames: cp.slowFrames,
        causeCounts: { ...cp.causeCounts }, causes: compactCauses(cp.causeCounts),
        handoverMaxMs: cp.hasHandover ? cp.handoverMaxMs : null,
        workMaxMs: cp.hasWork ? cp.workMaxMs : null,
        hasHandover: cp.hasHandover, hasWork: cp.hasWork,
        onsetSkips: cp.onsetSkips, onsetWorstMs: cp.onsetWorstMs, webkitBegunLate: cp.webkitBegunLate,
        freezeStalls: cp.freezeStalls, freezeMaxMs: cp.freezeMaxMs,
        lostDetail: (serial - cp.startSerial) > ring || (eventSeq - cp.startEventId) > log,
        resetDetected: genReset,
      };
      if (!peek) registerWindowCheckpoint(serial, eventSeq);
      return out;
    }

    let handoverMaxMs = 0, workMaxMs = 0, frames = 0, hasHandover = false, hasWork = false, localSlow = 0;
    let localOnset = 0, localBegunLate = 0, localHitches = 0;
    const start = Math.max(0, serial - ring + 1, effectiveSerial + 1);
    for (let s = start; s <= serial; s++) {
      if (!has(s)) continue;
      frames++;
      const i = s % ring;
      if (handMs[i] >= 0) { hasHandover = true; if (handMs[i] > handoverMaxMs) handoverMaxMs = handMs[i]; }
      if (work[i] > 0) { hasWork = true; if (work[i] > workMaxMs) workMaxMs = work[i]; }
      if (heavy[i]) localSlow += 1;
      if (onsetSeen[i]) localOnset += 1;
      if (begunLateSeen[i]) localBegunLate += 1;
      if (hitchSeen[i]) localHitches += 1;
    }
    const localCauses = emptyCauseCounts();
    let localSkips = 0, localLostRef = 0;
    for (const e of entries()) {
      if (effectiveEventId !== null ? e.id > effectiveEventId : e.anchor > effectiveSerial) {
        const w = Math.max(0, Math.round(e.n || 0));
        localSkips += w;
        localLostRef += Math.max(0, Number(e.refreshes) || 0);
        if (w > 0) {
          const pc = e._primaryCause || classifySyncCause(e);
          localCauses[pc] = (localCauses[pc] || 0) + w;
        }
      }
    }
    if (!peek) registerWindowCheckpoint(serial, eventSeq);
    return {
      generation, serial, eventSeq, frames, skips: localSkips, hitches: localHitches, lostRefreshes: localLostRef, slowFrames: localSlow,
      causeCounts: localCauses, causes: compactCauses(localCauses),
      handoverMaxMs: hasHandover ? handoverMaxMs : null,
      workMaxMs: hasWork ? workMaxMs : null,
      hasHandover, hasWork,
      onsetSkips: localOnset, onsetWorstMs: localOnset > 0 ? onsetWorstMs : 0, webkitBegunLate: localBegunLate,
      freezeStalls: 0, freezeMaxMs: 0,
      lostDetail: (serial - effectiveSerial) > ring,
      resetDetected: genReset,
    };
  }

  return {
    frame, idle, paced, clock, clockHz: () => tickHz, drawHz, drawSerial, cursor, lastEvent, rest, presented, handed, away,
    noteGpuOverrun, noteGpuQueue, noteDragFrame, screen, missedSerial, ended, reset, setTrust, setTargetHz, trace, windowMax,
    stats, runStats, fpsLine, skips: acc.skips, hitches: () => hitches, lostAt: () => lostAt, frames: () => n, generation: () => generation,
    getPresentation: (startMs = 0) => presentation.read(serial, startMs),
    resetPresentation: () => presentation.reset(serial),
  };
}

const plural = (k, word) => `${k} ${word}${k === 1 ? '' : 's'}`;
const hzText = (x) => (Math.abs(x - Math.round(x)) < 0.05 ? String(Math.round(x)) : x.toFixed(1));

export function syncMark(st, now = 0) {
  const rate = `${hzText(st.drawHz || 60)} Hz`, ring = !!(st.screen && st.screen.state === 'watching');
  if (!st.frames && !st.skips) return { dot: 'faint', solid: false, ring, rate: 'sync', rateTone: 'faint', skips: '', skipTone: 'faint', screens: '', slow: '' };
  const recent = st.skips > 0 && now - st.lastSkipAt < RECENT_MS, hot = recent ? (st.lastSkipScreen ? 'screen' : 'bad') : 'warn';
  return {
    dot: st.skips > 0 ? hot : st.frames < 20 ? 'faint'
      : st.measuresLateStarts && pageTimingOnly(st) ? (st.webkitBegunLate ? 'warn' : 'muted') : 'ok',
    solid: st.by === 'handover' || st.by === 'shown', ring,
    rate, rateTone: st.frames < 20 && !st.skips ? 'faint' : 'ink',
    skips: st.skips > 0 ? plural(st.skips, 'skip') : '', skipTone: hot,
    screens: st.screenSkips > 0 ? `${st.screenSkips} the screen's` : '',
    slow: '',
  };
}

const KIND = { late: 'the page was late for the frame', work: 'frame work exceeded the frame budget', held: 'the browser says shown late', lost: 'the browser says never shown', screen: 'the screen did not show a frame handed over in time', gpu: 'the GPU missed the frame budget', cadence: 'motion paused and caught up' };
const KIND_SHOWN = { ...KIND, held: 'the picture came late to the screen', lost: 'a picture never reached the screen' };

function screenSentence(sc) {
  if (sc?.strip) return 'This WebKit test window is checking the frame numbers seen by the Mac compositor. Gaps in the reader are excluded.';
  if (sc && sc.asked) {
    const name = sc.display?.name || '';
    if (sc.state === 'watching') return `The screen is watched too (sync=screen): a helper on this Mac counts the frames that this display${name ? ` (${name})` : ''} did not show, with nothing recorded. It sees two small squares of its own, not this page.`;
    if (sc.state === 'blind') return `The screen's own count was asked for (sync=screen): the helper answers, and ${name ? `its squares on ${name} are not being shown (the screen locked or asleep, or the squares covered)` : 'it watches no display that this window is on'}, so a frame handed over in time and not shown is not counted now.`;
    return 'The screen\'s own count was asked for (sync=screen) and no helper answers on this computer (on a Mac: node tools/frame-truth/present-live.mjs), so a frame handed over in time and not shown is not counted.';
  }
  return 'A frame that was handed over in time and still not shown cannot be seen from a page (on a Mac a helper can count those: sync=screen).';
}

// Browser presentation and an active display helper supply evidence beyond
// handover. A requested, disconnected or covered helper supplies none.
// Trust starts with a grace period to let a browser respond. Only an
// actual presentation report lifts the qualification on the visible count.
const hasPresentation = st => st.by === 'shown' && st.shown > 0;
export function pageTimingOnly(st) {
  return !hasPresentation(st) && st.screen?.state !== 'watching';
}

export function syncTitle(st, { ahead = true } = {}) {
  const out = [], byShown = hasPresentation(st), kind = byShown ? KIND_SHOWN : KIND;
  const rate = `${hzText(st.drawHz || 60)} Hz` + (st.every > 1 ? ` (every ${st.every === 2 ? 'second' : st.every === 3 ? 'third' : st.every + 'th'} refresh of a ${hzText(st.displayHz)} Hz screen)` : '');
  if (pageTimingOnly(st)) {
    out.push('The asterisk marks a rate estimated from page timing. This display can miss a frame after the page hands it over.');
    if (st.measuresLateStarts) out.push('The display count is unknown. Even with zero skips and zero late starts, playback can look jerky.');
    const gpu = st.causeCounts?.gpu;
    if (gpu > 0) out.push(`The count includes ${plural(gpu, 'skip')} estimated from GPU timing. Timing alone cannot confirm what reached the display.`);
    if (st.screenSkips > 0) out.push('Earlier screen misses are still included.');
  }
  if (Number.isFinite(st.hitches)) {
    out.push(`${st.hitches} ${st.hitches === 1 ? 'hitch' : 'hitches'}${st.skips ? '' : ', 0 skips'}. Hitches count affected frames once, even when a late start and a skip overlap. A long delay can cost several skipped pictures.`);
  }
  if (st.measuresLateStarts || st.webkitBegunLate > 0) {
    out.push(`${plural(st.webkitBegunLate || 0, 'late WebKit start')} detected. The measured delay includes handover time when available. A late start alone cannot confirm a missed picture.`);
  }
  if (!st.frames && !st.skips) out.push(`Sync: nothing has moved yet. Drawn at ${rate}.`);
  else if (!st.skips) out.push(`Sync: ${plural(st.frames, 'frame')} at ${rate}, none skipped${pageTimingOnly(st) ? ' by the page’s count' : ''}.`);
  else {
    const last = st.events[st.events.length - 1];
    const how = last ? `${last.kinds.map((k) => kind[k] || k).join(', ')}${last.cause ? `; ${last.cause}` : ''}` : '';
    out.push(`Sync: ${plural(st.skips, 'skip')} in ${plural(st.frames, 'frame')} at ${rate}${how ? ` (the last: ${how})` : ''}.`);
    if (st.screenSkips > 0) out.push(`${st.screenSkips === st.skips ? (st.skips === 1 ? 'It is' : 'All are') : `${st.screenSkips} of them ${st.screenSkips === 1 ? 'is' : 'are'}`} the screen's own: the page's picture was handed over in time, and the display kept its old one or left it out.`);
  }
  if (st.slow) {
    const f = st.slowFrames[st.slowFrames.length - 1];
    out.push(`${plural(st.slow, 'long drawing')}${f ? ` (the last ${f.ms.toFixed(1)} ms where ${f.usualMs.toFixed(1)} is usual${f.what ? `: ${f.what}` : ''})` : ''}.`);
  }
  out.push(`One skip is one picture left out, and the rate is ${Math.round(st.fpsFull || 60)} less those of the last second.`);
  if (byShown) {
    out.push(`This browser says when each picture reached the screen, and here that is the count: a skip is a picture that came more than ${st.shownLateMs || SHOWN_LATE_MS} ms later than its frame allows, or one that never reached the screen.`);
    if (st.inTimeSkips > 0) out.push(`${st.inTimeSkips === st.skips ? (st.skips === 1 ? 'Its picture was' : 'The pictures of all of them were') : `The pictures of ${st.inTimeSkips} of them were`} handed over by the page in time, and late on the way to the screen.`);
    const more = st.pageLate ? st.pageLate.frames : 0;
    if (more > 0) out.push(`The page was late for ${more} more frame${more === 1 ? '' : 's'} whose picture${more === 1 ? '' : 's'} still came in time: not counted.`);
    return out.join(' ');
  }
  if (ahead) out.push(`Each frame is drawn ahead and its handover timed: a skip is a picture handed to the browser more than ${(st.lateAfterMs || LATE_SHARE * 1000 / 60).toFixed(1)} ms after the frame's time, too late for that refresh, or a frame that came late.`);
  else out.push('Frames are drawn inside the browser animation callback (sync=direct). The page can detect timing gaps. Some pictures can still be lost after drawing, and a page cannot count those.');
  out.push(screenSentence(st.screen));
  if (st.browser) out.push(`The browser's own times for the frames (sync=probe) call ${st.browser.reports} more late or lost; they are not counted.`);
  return out.join(' ');
}

export function screenRateNote(hz, { paceHz = 0, every = 1, phone = false } = {}) {
  const h = hz > 0 ? hz : 60, p = paceHz > 0 ? paceHz : h, d = Math.max(1, Math.round(every || 1));
  const nth = d === 2 ? 'second' : d === 3 ? 'third' : `${d}th`;
  let s = `The screen: ${hzText(h)} Hz, by the beat of the browser's frame clock`;
  if (p !== h) s += `; the page paces itself by ${hzText(p)} Hz just now.`;
  else s += d > 1 ? `; the page draws every ${nth} refresh, ${hzText(h / d)} frames a second.` : '.';
  if (phone) s += ' On a phone the browser may run that clock slower than the panel refreshes (Chrome on a Pixel 9: 60 Hz under Play, 120 Hz under a finger), and a page cannot see the panel itself.';
  return s;
}

function syncMode(search, hash) {
  const m = /(?:^|[?&#])m?sync=([a-z0-9]+)/i.exec(`${search || ''}&${String(hash || '').replace(/^#/, '')}`);
  return m ? m[1].toLowerCase() : '';
}

// Mac Safari can coalesce successive frames drawn in tasks after rAF.
// Leave explicit pacing overrides and desktop-mode iPads alone.
export function autoDirectPlay(nav, search = '', hash = '') {
  return begunLate(nav) && /Macintosh/.test(nav?.userAgent || '') &&
    /Version\/.*Safari\//.test(nav.userAgent) && !(nav.maxTouchPoints > 1) && !syncMode(search, hash);
}

export function parseSyncConfig(search = '', hash = '') {
  const v = syncMode(search, hash);
  return { ahead: !(v === 'direct' || v === 'off' || v === '0'), probe: v === 'probe' || v === 'shown', shown: v === 'shown', noprobe: v === 'noprobe', screen: v === 'screen' ? true : v === 'noscreen' ? false : null };
}

export function createPresentationProbe(shown, { doc = typeof document !== 'undefined' ? document : null, prefix = 'fnsync' } = {}) {
  const PO = typeof PerformanceObserver === 'function' ? PerformanceObserver : null;
  if (!doc || !PO || !(PO.supportedEntryTypes || []).includes('element')) return null;
  let host = null, on = false, k = 0, color = 'rgb(127,127,127)';
  const pool = [];
  function ensure() {
    if (host || !doc.body) return !!host;
    host = doc.createElement('div');
    host.setAttribute('aria-hidden', 'true');
    host.className = 'sync-probe';
    host.style.cssText = 'position:fixed;left:0;top:0;width:8px;height:8px;overflow:hidden;contain:strict;pointer-events:none;z-index:2147483000';
    for (let i = 0; i < 8; i++) {
      const el = doc.createElement('span');
      el.textContent = '.';
      el.style.cssText = `position:absolute;left:0;top:0;font:6px/6px ui-monospace,Menlo,monospace;color:${color}`;
      pool.push(el);
    }
    doc.body.appendChild(host);
    return true;
  }
  try {
    new PO((list) => {
      for (const e of list.getEntries()) {
        const id = e.identifier;
        if (!id || !id.startsWith(prefix)) continue;
        const t = e.presentationTime || e.renderTime || 0;
        if (t > 0) shown(parseInt(id.slice(prefix.length), 10), t);
      }
    }).observe({ type: 'element', buffered: false });
  } catch { return null; }
  return {
    get on() { return on; },
    set(v) { on = !!v; if (!on && host) { host.remove(); host = null; pool.length = 0; } },
    tint(r, g, b) { color = `rgb(${r},${g},${b > 127 ? b - 1 : b + 1})`; for (const el of pool) el.style.color = color; },
    mark(n) {
      if (!on || !ensure()) return;
      const el = pool[k++ & 7];
      el.remove();
      el.setAttribute('elementtiming', prefix + n);
      host.appendChild(el);
    },
  };
}

/** Clock for the END of a frame's work via user-blocking postTask (or MessageChannel) + input rescue. */
export function createFrameEndClock(ended) {
  const usePostTask = typeof scheduler === 'object' && scheduler !== null && typeof scheduler.postTask === 'function';
  if (!usePostTask && typeof MessageChannel !== 'function') return { arm() {}, after(fn) { setTimeout(fn, 0); }, close() {} };
  const ch = usePostTask ? null : new MessageChannel(), later = [];
  let armed = false, cur = -1, closed = false;
  const run = () => {
    if (closed || !armed) return;
    const t = performance.now(), s = cur;
    armed = false; cur = -1;
    if (s >= 0) ended(s, t);
    while (later.length) { const fn = later.shift(); try { fn(); } catch (err) { console.error(err); } }
  };
  if (ch) {
    ch.port1.onmessage = run;
    if (typeof ch.port1.unref === 'function') ch.port1.unref();
    if (typeof ch.port2.unref === 'function') ch.port2.unref();
  }
  const onInput = (ev) => { if (ev && ev.isTrusted && armed) run(); };
  const hasWin = typeof window === 'object' && window && typeof window.addEventListener === 'function';
  if (hasWin) {
    const opts = { capture: true, passive: true };
    for (const type of RESCUE_INPUT_TYPES) window.addEventListener(type, onInput, opts);
  }
  const post = () => {
    if (armed || closed) return;
    armed = true;
    if (usePostTask) scheduler.postTask(run, { priority: 'user-blocking' }).catch((err) => console.error(err));
    else ch.port2.postMessage(0);
  };
  return {
    arm(n) { cur = n; post(); },
    after(fn) { later.push(fn); post(); },
    close() {
      closed = true;
      if (hasWin && typeof window.removeEventListener === 'function') {
        const opts = { capture: true, passive: true };
        for (const type of RESCUE_INPUT_TYPES) window.removeEventListener(type, onInput, opts);
      }
      if (ch) { ch.port1.close(); ch.port2.close(); }
    },
  };
}
