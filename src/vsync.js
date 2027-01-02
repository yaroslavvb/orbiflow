// vsync.js — frame-sync & skip monitor: tracks frame clock, draw-ahead handover,
// presentation Element Timing (`shown`), screen helper events, and GPU overruns/queue pressure.
//
// Two counts are made here from the same witnesses. The SKIPS, and the frames a second that go with them, are the
// account's (skip-account.js, where it says what a skip is): what the line at the top shows and the telemetry reports.
// The RUNS are the count there was until Sat 12 Dec 2026: late frames within four frames of each other made one. They
// are still what the governor moves between the levels of a card's class by (governor.js). Whether a card is behind even
// at the last of them it judges by the pictures lost, and whether a picture is to have fewer pixels by the times that the
// card was late with one (runStats, plan-late.js).

import { createSkipAccount, wholeRate, normalizeCause } from './skip-account.js';
import { SIXTIETH, PRIMARY_CAUSES, emptyCauseCounts } from './meter-words.js';
import { createPresentationWindow } from './presentation-window.js';
import { createClockRate } from './clock-rate.js';
import { begunLate, createRhythm } from './rhythm.js';
import { RESCUE_INPUT_TYPES } from './ahead.js';
import { createCardPace } from './card-pace.js';
import { AROUND, createLatePictures, overlapWords } from './late-picture.js';
import { pictureEvery } from './vendor/motion/motion-60hz.js';
import { COMPOSITOR_BUSY, percentOf } from '../collector/src/load-context.js';

const BREAK_MS = 1000;
const FREEZE_MAX_MS = 10000;
const SHOWN_GAP_SCAN = 32;
const MERGE_FRAMES = 4;
const RECENT_MS = 1500;
const GRACE_FRAMES = 3;
const LATE_SHARE = 0.32;
const SHOWN_LATE_MS = 5;
const IDLE_KEEP = 3.5;
const TRUST_REACH = 40;
const SCREEN_LAG = 2.5;
const SCREEN_REACH = 1.6;
export const REST_MS = 45;       // no loop of the page waited for a frame for this long: it was at rest, and nothing was due
export const STEADY_SLOW_SHARE = 0.45;
const THROUGH_MS = 0.75 * SIXTIETH;      // a script that ends so soon after its frame was in time for sixty pictures a second
const BUSY_MS = 0.5 * SIXTIETH;          // a callback that comes so long after its frame's time has waited for other work of the page's
const COMPOSED_MS = 2;           // so long before its refresh the card has to be through with a picture: a guess, for nobody here can see when WebKit's screen takes it (card-pace.js)
const SLOWER = 1.05;             // of a sixtieth of a second: a screen that cannot do sixty a second gives a picture longer than this (56 Hz: 17.9 ms, 165: 18.2)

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

export const classifySyncCause = (e) => normalizeCause(e, '', { waitOnlyClock: true });

/** Whether the last dozen answers were all yes, once there are six: so a timer with coarse steps is known. */
const COARSE_WIN = 12, COARSE_MIN = 6;
function allOfLast() {
  const flags = new Uint8Array(COARSE_WIN);
  let head = 0, n = 0, sum = 0;
  return (yes) => {
    const q = yes ? 1 : 0;
    if (n === COARSE_WIN) sum -= flags[head];
    else n++;
    flags[head] = q;
    sum += q;
    head = (head + 1) % COARSE_WIN;
    return n >= COARSE_MIN && sum === n;
  };
}

/** The last `size` times, and the middle one of them. */
function lastTimes(size) {
  const buf = new Float64Array(size), sorted = new Float64Array(size);
  let n = 0, head = 0;
  return {
    count: () => n,
    push(ms) { buf[head] = ms; head = (head + 1) % size; if (n < size) n++; },
    median() { sorted.set(buf); return sorted.subarray(0, n).sort()[n >> 1]; },
    clear() { n = 0; head = 0; },
  };
}

/** Tell a listener, where there is one. What it throws is its own. */
const tell = (fn, info) => { if (typeof fn === 'function') { try { fn(info); } catch { /* ignore */ } } };

/** An entry of the monitor's log: what the witnesses said of the draws about `s`, and the words that tell it. (`own`: the skips of it that are the screen's own; `under`: what the Mac's compositor had of a core as they came. `over` and the seven after it: what its late pictures say of themselves, late-picture.js; `isCards` and `hasWaited`, in WebKit: whether its fences say that it was the card's, and whether a frame had waited for it.) */
const newEntry = (s, at) => ({
  id: 0, at, anchor: s, first: s, last: s, kinds: [], refreshes: 0, cause: '', note: '', whys: [],
  handedMs: 0, shownMs: 0, clockMs: 0, beatMs: 0, workMs: 0, budgetMs: 0, gpuMs: 0, gpuQueueMs: 0, handMs: -1,
  shown: false, open: false, n: 0, lost: 0, own: 0, under: null, nth: 0, clockTiming: null,
  over: null, ownMs: -1, late: 0, isHeld: false, usualQueueMs: 0, compiled: false, fboAlloc: false, isCards: null, hasWaited: false, isAsked: false,
  _fromClock: false, _isRun: false, _isSmall: false, _inTime: 0, _clockCounted: 0, _gpuShown: 0,
  _primaryCause: null, _countedN: 0, _countedRefreshes: 0,
});
const ofPage = (e) => e.kinds.includes('late') || e.kinds.includes('work') || e.kinds.includes('gpu') || e.kinds.includes('cadence');

function absorbInfo(e, info) {
  if (!info) return;
  // Keep the split from the longest handover, never the maxima of
  // two different frames. A later, unsplit reading clears the split.
  if (info.handedMs > e.handedMs) {
    e.handedMs = info.handedMs;
    e.rafLagMs = info.rafLagMs;
    e.over = info.over;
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
  if (typeof info.isCards === 'boolean') e.isCards = e.isCards === true || info.isCards;
  if (info.hasWaited) e.hasWaited = true;
  if (info.gpuQueueMs > e.gpuQueueMs) e.gpuQueueMs = info.gpuQueueMs;
  if (info.handMs >= 0 && e.handMs < 0) e.handMs = info.handMs;
  if (info.why && !e.whys.includes(info.why)) e.whys.push(info.why);
}

function beatDescription(timing) {
  if (!timing?.betweenMs) return '';
  const what = timing.callback === 'paced' ? 'deferred by the pacer' : timing.callback === 'still' ? 'found nothing moved' : 'not drawn';
  return `, a beat ${timing.betweenMs.toFixed(1)} ms in ${what}`;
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
  if (e.handedMs > 0) parts.push(`handed over ${e.handedMs.toFixed(1)} ms after the frame's time${e.over ? `, ${overlapWords(e.over)}` : ''}`);
  else if (e._fromClock && e.clockMs > 0) parts.push(`the frame clock came ${e.clockMs.toFixed(1)} ms after the ${e.clockTiming?.drawGapMs > e.clockMs ? 'last idle beat' : 'frame before'}, where ${e.beatMs.toFixed(1)} is the beat${beatDescription(e.clockTiming)}${e.clockTiming?.over ? `, ${overlapWords(e.clockTiming.over)}` : ''}`);
  else if (e.shown && !e.kinds.includes('late') && !e.kinds.includes('work')) parts.push(e.handMs >= 0 ? `the page handed it over in time, ${e.handMs.toFixed(1)} ms after the frame's time` : 'the page was in time');
  if (e.drawTimes) {
    const { before, draw, after } = e.drawTimes;
    parts.unshift(`before draw ${before.toFixed(1)} ms, draw ${draw.toFixed(1)} ms, after draw ${after.toFixed(1)} ms (budget ${e.budgetMs.toFixed(1)} ms)`);
    if (e.maxDrawMs > draw) parts.unshift(`longest draw ${e.maxDrawMs.toFixed(1)} ms`);
    if (e.unsplit) parts.unshift('another frame lacks draw timing');
  } else if (e.workMs > 0) parts.push(`frame work took ${e.workMs.toFixed(1)} ms${e.budgetMs > 0 ? ` (budget ${e.budgetMs.toFixed(1)} ms)` : ''}`);
  if (e.gpuMs > 0) parts.push(`GPU ${e.gpuMs.toFixed(1)} ms`);
  else if (e.gpuQueueMs > 0) parts.push(`GPU queue ${e.gpuQueueMs.toFixed(0)} ms${e.usualQueueMs > 0 ? ` (${e.usualQueueMs.toFixed(0)} is usual)` : ''}`);
  const head = parts.join(', ');
  e.cause = head && e.note ? `${head}: ${e.note}` : head || e.note || e.whys.join('; ');
}

/** An entry as the reports give it. */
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
  if (e.gpuQueueMs > 0) { o.gpuQueueMs = e.gpuQueueMs; o.usualQueueMs = e.usualQueueMs; }
  if (e.ownMs >= 0) o.ownMs = e.ownMs;
  if (e.isHeld) o.isHeld = true;
  if (e.isCards === false) o.isCards = false;
  if (e.hasWaited) o.hasWaited = true;
  if (e.compiled) o.compiled = true;
  if (e.fboAlloc) o.fboAlloc = true;
  return o;
};

const compactCauses = (counts) => {
  const out = { clock: counts.clock || 0 };
  for (const k of PRIMARY_CAUSES) {
    if ((counts[k] || 0) > 0) out[k] = counts[k];
  }
  return out;
};

/** So many skips of one cause are now so many of another. */
function recount(counts, was, wasN, now, nowN) {
  if (wasN > 0 && was !== null) counts[was] -= wasN;
  if (nowN > 0) counts[now] = (counts[now] || 0) + nowN;
}

/** Monitor frames drawn on rAF: handover lateness, presentation timing, clock beat, screen helper, GPU overruns. */
export function createSyncMonitor({ ring = 512, log = 256, trust: trust0 = false, absSlowShare = 0, maxClockHz, targetHz: targetHz0 = 0, slowScreens = defaultSlowScreens(), onColdStartHitch = null, onFreezeStall = null, onShownGap = null, onLateStart = null, isFrameClockActive = null, late } = {}) {
  const tRaf = new Float64Array(ring), tPres = new Float64Array(ring), work = new Float64Array(ring), beat = new Float64Array(ring), due = new Float64Array(ring);
  const presentation = createPresentationWindow({ tRaf, tPres, due, breakMs: BREAK_MS });
  const handMs = new Float32Array(ring).fill(-1);
  const rafLag = new Float32Array(ring).fill(-1);
  const linked = new Uint8Array(ring), judged = new Uint8Array(ring), heavy = new Uint8Array(ring), pos = new Uint8Array(ring);
  const onsetSeen = new Uint8Array(ring), begunLateSeen = new Uint8Array(ring), hitchSeen = new Uint8Array(ring), atWork = new Uint8Array(ring);
  const usualWork = lastTimes(90), latencies = lastTimes(64), answers = lastTimes(64);
  const active = new Set();
  const byBeginning = typeof late === 'boolean' ? late : begunLate();
  const clockRate = createClockRate({ capHz: maxClockHz > 0 ? maxClockHz : defaultMaxClockHz(), ownTime: !byBeginning, slowScreens, onScreen });
  let targetHz = 0, floorMs = 0, emptyBeats = 0, spare = true, through = false, given = -1;      // (`given`: the last picture whose card can be asked)
  setTargetHz(targetHz0);
  let serial = -1, lastT = 0, inStreak = false, hz = 60, div = 1;
  let clockT = 0, clockPrev = 0, streakFrom = 0;
  let generation = 0, account = 0, eventSeq = 0, lostRefreshes = 0, hitches = 0;
  let n = 0, shown = 0, runs = 0, slow = 0, clockSkips = 0, lastSlowAt = -Infinity, worstWork = 0;
  let onsetSkips = 0, onsetWorstMs = 0, webkitBegunLate = 0, freezeStalls = 0, freezeMaxMs = 0;
  let onsetPictures = 0, freezePictures = 0, toldTo = 0;      // (what is in no count of skips, summed: the pictures' times lost among a motion's first, and in stops of over a second)
  let missedPictures = 0, owedFrom = 0, owedTo = 0, owedWas = 0, owedIn = '';      // (and the pictures that nobody asked for of a print that goes on by itself: owes)
  let inTime = 0, gpuShown = 0, resetSerial = -1;
  // (how often the card was late, noteLateCard, and the picture that it was late with last; and how many pictures were begun while it
  // was at work with the one before: cardBehind)
  let cardLate = 0, cardLateAt = -Infinity, atWorkN = 0;
  let causeCounts = emptyCauseCounts();
  let genHasHandover = false, genHandoverMaxMs = 0, genHasWork = false, genWorkMaxMs = 0;
  let totalDraws = 0, lastStream = '';
  const streamDraws = Object.create(null), streamAt = Object.create(null);      // (of each pane: how many pictures it had, and when the last)
  const windowCheckpoints = new Map();      // (each of this generation: a reset empties it)
  // whose the screen's own are, where a word of the Mac has come after them (macHad): how many, how many of these while its own compositor
  // was busy, and what that had of a core over them, summed
  let mac = { told: 0, busy: 0, sum: 0 };
  // the account, and what of it is written down: the log's entries of lost time too small for a run, the entry of the
  // newest loss, and the lost time of the page that waits for the browser's word
  const acc = createSkipAccount({ ring }), wait = new Float64Array(ring), place = new Float64Array(ring), card = createCardPace();
  let small = [], newest = null, nth = 0, lostAt = -Infinity, onlyScreen = 0, waited = -1, unasked = false, goneT = 0;
  let handT = 0, beatA = 0, beatB = 0, beatFor = 0, beatWas = 0, beatRest = 0, stillBeat = 0, pacedBeat = 0;      // (the refresh that the newest beat is for, and the one before it was for; and how long no loop of the page had waited for it)
  // (of each picture, what else the account was told of it: the last beat before it at which nothing had moved, and the one that handed it over, and how late; and the first beat after it, which took it over)
  const stillAt = new Float64Array(ring), handAt = new Float64Array(ring), handOver = new Float64Array(ring), takenAt = new Float64Array(ring);
  // (the refresh that the frame of time `t` is for. The account goes by it, and the clock's rate: a frame that WebKit began
  // late and that the next one follows in its time has lost nothing, and the two are no sign of a faster clock. `late`: the
  // kind of browser, rhythm.js; a test says which. The account's goes by the screen's own refresh once that is known; the
  // one of the clock's rate never does, or a wrong word about the screen would prove itself)
  const beatOf = createRhythm({ late: byBeginning });
  let placeOf = createRhythm({ late: byBeginning });
  const refreshOf = (t) => placeOf(t, 1000 / (slowScreen() || hz));
  /**
   * How long after the time of the frame that takes it a picture may be handed over and still be in time, ms. Chrome's is a share of a picture's time (LATE_SHARE), measured beside a recording of the screen on a Mac.
   * WebKit has none but the next refresh, told from the one that the frame was for: what its browser process has by then is shown at it, and only where nothing has come by then does it let the next frame wait
   * (RemoteLayerTreeDrawingAreaProxy, read on Fri 1 Jan 2027; by recordings of his iPad's own screen Orbiflow Mini has had it so since Thu 24 Dec 2026: mini/timing.js, tolerance). Until then this had Chrome's for both. In Low Power
   * Mode his iPad takes 5.4 to 15 ms over one picture in thirty: each was called lost, in the Waves on the last evening of 2026, "56 fps · 823 hitches", with nearly every picture there and 16.7 ms after the last.
   */
  const inTimeMs = (drawBeat = 0) => (byBeginning ? 1000 / (slowScreen() || hz) : LATE_SHARE * drawBeat) + coarseTimerMs;
  const defaultTimer = { overrunRun: 0 };
  let gpuRun = 0, gpuRunStart = 0, gpuQueueStreak = 0, lastGpuSkipFrame = -1e9;
  let dragLastDrawT = 0, dragLastMoveT = 0, dragLastDrawAt = 0, dragLastMoveAt = 0, dragActiveFrames = 0, dragZeroMoveDraws = 0, lastCadenceSkipFrame = -1e9;
  let usual = 0;
  let events = [], beside = [], besideN = 0, slowFrames = [];
  let coldStartHitches = 0, coldStartEvents = [];
  let lastShown = -1e9, lastHanded = -1e9, answerWorst = 0;
  let trust = !!trust0;
  const allWhole = allOfLast(), allFours = allOfLast();
  let coarseTimerMs = 0, coarsePresMs = 0, lastPresSampleT = 0;
  const isIntMs = (x) => Math.abs(x - Math.round(x)) < 1e-4;
  const recordCoarseSample = (isInt) => { coarseTimerMs = allWhole(isInt) ? 1.0 : 0; };
  const isFourMs = (x) => Math.abs(x - 4 * Math.round(x / 4)) < 1e-4;
  const recordPresCoarseSample = (t) => {
    const is4 = isFourMs(t) || (lastPresSampleT > 0 && isFourMs(t - lastPresSampleT));
    lastPresSampleT = t;
    coarsePresMs = allFours(is4) ? 2.0 : 0;
  };
  const notes = new Map();
  const keep = (list, x) => { list.push(x); if (list.length > log) list.shift(); };

  function recordColdStartHitch(info) {
    const last = coldStartEvents.length > 0 ? coldStartEvents[coldStartEvents.length - 1] : null;
    if (last && last.frame === info.frame) {
      if (info.workMs > (last.workMs || 0)) last.workMs = info.workMs;
      if (info.clockMs > (last.clockMs || 0)) last.clockMs = info.clockMs;
      if (info.handedMs > (last.handedMs || 0)) last.handedMs = info.handedMs;
      if (info.cause && !last.cause) last.cause = info.cause;
      tell(onColdStartHitch, { ...last, updated: true });
      return;
    }
    const entry = {
      at: info.at, frame: info.frame, pos: info.pos, kind: info.kind,
      ...(info.workMs > 0 ? { workMs: info.workMs } : {}),
      ...(info.clockMs > 0 ? { clockMs: info.clockMs } : {}),
      ...(info.handedMs > 0 ? { handedMs: info.handedMs } : {}),
      ...(info.cause ? { cause: info.cause } : {}),
    };
    coldStartHitches++;
    keep(coldStartEvents, entry);
    tell(onColdStartHitch, { ...entry });
  }

  const has = (s) => s >= 0 && s <= serial && s > serial - ring;
  const pictures = createLatePictures({ ring, tRaf, work, takenAt, has });
  const timesComing = () => serial - lastShown <= TRUST_REACH || serial - streakFrom <= TRUST_REACH;
  const trusted = () => trust && timesComing();
  const reaches = (e, s) => s >= e.anchor - MERGE_FRAMES && s <= e.anchor + MERGE_FRAMES;
  const find = (list, s) => { for (let i = list.length - 1; i >= 0; i--) if (reaches(list[i], s)) return list[i]; return null; };
  const blank = (s) => newEntry(s, tRaf[s % ring]);
  const computeRunInTime = (e) => (e._isRun && !ofPage(e)) ? 1 : 0;
  const computeGpuShown = (e) => (e._isRun && !e.kinds.includes('gpu') && !e.kinds.includes('work') && (e.kinds.includes('held') || e.kinds.includes('lost') || e.shown) && (!e.kinds.includes('late') || (has(e.anchor) && work[e.anchor % ring] < 4.5))) ? 1 : 0;
  const computeClockCounted = (e) => {
    if (!e._isRun || trusted()) return 0;
    if (!e.kinds.some((k) => k !== 'cadence')) return 0;
    if (e.handedMs > 0 || e.workMs > 0 || e.kinds.includes('work')) return 0;
    return (e._fromClock || (e.clockMs > 0 && !e.kinds.includes('cadence'))) ? 1 : 0;
  };

  /** What is counted from a draw and an entry of the log on, begun at nothing. */
  const windowFrom = (startSerial, startEventId) => ({
    startSerial, startEventId,
    frames: 0, skips: 0, hitches: 0, lostRefreshes: 0, slowFrames: 0, causeCounts: emptyCauseCounts(), straddle: new Map(),
    hasHandover: false, handoverMaxMs: 0, hasWork: false, workMaxMs: 0,
    onsetSkips: 0, onsetWorstMs: 0, webkitBegunLate: 0, freezeStalls: 0, freezeMaxMs: 0,
  });

  function registerWindowCheckpoint() {
    const key = `${serial}:${eventSeq}`;
    if (windowCheckpoints.has(key)) return;
    windowCheckpoints.set(key, windowFrom(serial, eventSeq));
    if (windowCheckpoints.size > 24) windowCheckpoints.delete(windowCheckpoints.keys().next().value);
  }

  /** The pictures' times from `from` to `to` that no witness has told of: the script, the handover and the clock each tell of the same stop. */
  function untold(from, to) {
    const ms = Math.max(0, to - Math.max(from, toldTo));
    toldTo = Math.max(toldTo, to);
    return ms / acc.place();
  }

  /** One of a motion's first pictures came `excessMs` late, at the time `at`. */
  function recordOnsetSkip(s, excessMs, at) {
    if (!has(s)) return;
    const i = s % ring, ms = Number.isFinite(excessMs) && excessMs > 0 ? excessMs : 0;
    onsetPictures += untold(at - ms, at);
    const isNew = !onsetSeen[i];
    if (isNew) { onsetSeen[i] = 1; onsetSkips += 1; }
    if (ms > onsetWorstMs) onsetWorstMs = ms;
    for (const cp of windowCheckpoints.values()) {
      if (s >= cp.startSerial) {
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
    for (const cp of windowCheckpoints.values()) cp.hitches += 1;
  }

  function recordWebkitBegunLate(s, at, startDelay, handedMs, limit) {
    if (!has(s)) return;
    const i = s % ring;
    if (begunLateSeen[i]) return;
    begunLateSeen[i] = 1;
    webkitBegunLate += 1;
    for (const cp of windowCheckpoints.values()) {
      if (s >= cp.startSerial) cp.webkitBegunLate += 1;
    }
    // A late start can be followed by an on-time picture. Report the
    // evidence independently, even when the skip account stays unchanged.
    // (It is no hitch by itself: one is a picture that missed its refresh,
    // and then the account has it. From 19 Dec 2026 to 1 Jan 2027 it was
    // one, and his iPad counted hundreds with every picture there in time.)
    onLateStart?.(at, startDelay, handedMs, limit);
  }

  function recordFreezeStall(at, dtMs, kind = 'freeze-stall', from = at - dtMs) {
    if (!(dtMs > BREAK_MS) || dtMs > FREEZE_MAX_MS) return;
    freezePictures += untold(from + acc.place(), from + dtMs);
    freezeStalls += 1;
    if (dtMs > freezeMaxMs) freezeMaxMs = dtMs;
    for (const cp of windowCheckpoints.values()) {
      cp.freezeStalls += 1;
      if (dtMs > cp.freezeMaxMs) cp.freezeMaxMs = dtMs;
    }
    tell(onFreezeStall, { at, frame: serial, dt: dtMs, kind, stream: lastStream });
  }

  /** The skips of an entry are in time (the page did its part) until a witness against the page joins it. */
  function reconcileEventAccounting(e) {
    if (!e._isRun && !e._isSmall) return;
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
      if (e.under !== null) layToMac(e.under, nextOwn - e.own);
      e.own = nextOwn;
    }
    const nextCause = classifySyncCause(e);
    const prevN = e._countedN || 0;
    const prevCause = e._primaryCause;
    if (nextN !== prevN || (nextN > 0 && nextCause !== prevCause)) {
      recount(causeCounts, prevCause, prevN, nextCause, nextN);
      const dN = nextN - prevN;
      for (const cp of windowCheckpoints.values()) {
        if (e.id > cp.startEventId) {
          recount(cp.causeCounts, prevCause, prevN, nextCause, nextN);
          cp.skips += dN;
        } else if (e.id > 0) {
          const prevStr = cp.straddle.get(e.id);
          const prevStrN = prevStr ? prevStr.n : 0;
          const nextStrN = Math.max(0, prevStrN + dN);
          recount(cp.causeCounts, prevStr ? prevStr.cause : null, prevStrN, nextCause, nextStrN);
          if (nextStrN > 0) cp.straddle.set(e.id, { n: nextStrN, cause: nextCause });
          else if (prevStr) cp.straddle.delete(e.id);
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
        if (e.id > cp.startEventId) cp.lostRefreshes += dRef;
      }
      e._countedRefreshes = nextRef;
    }
  }

  function add(e, kind, s, slots, info, counting) {
    e.isAsked = false;
    if (!e.kinds.includes(kind)) e.kinds.push(kind);
    if (counting) e.refreshes += slots;
    if (s < e.first) e.first = s;
    if (s > e.last) e.last = s;
    absorbInfo(e, info);
    if (kind !== 'screen' && !e.note) e.note = causeNear(e.first, e.last);
    if (counting && (kind === 'held' || kind === 'lost')) e.shown = true;
    describe(e);
    reconcileEventAccounting(e);
  }

  function merge(e, b) {
    e.isAsked = false;
    for (const k of b.kinds) if (!e.kinds.includes(k)) e.kinds.push(k);
    if (b.first < e.first) e.first = b.first;
    if (b.last > e.last) e.last = b.last;
    absorbInfo(e, b);
    for (const w of b.whys) if (!e.whys.includes(w)) e.whys.push(w);
    if (!e.note) e.note = b.note || causeNear(e.first, e.last);
    describe(e);
    reconcileEventAccounting(e);
  }

  /** The witnesses written beside the log that stand within `reach` frames of an entry are part of it. */
  function takeIn(e, reach) {
    for (let k = beside.length - 1; k >= 0; k--) {
      const at = beside[k].anchor;
      if (at >= e.anchor - reach && at <= e.anchor + reach) { merge(e, beside[k]); beside.splice(k, 1); besideN--; }
    }
  }

  function commitNewRun(e) {
    e._isRun = true;
    keep(events, e);
    runs++;
    reconcileEventAccounting(e);
  }

  /** The witnesses of the page itself. Where the browser's own times come, those are the count. */
  const byPage = (kind) => kind === 'late' || kind === 'work';

  function slip(kind, s, slots, info = null) {
    const counting = kind === 'screen' || kind === 'gpu' || kind === 'cadence' || (byPage(kind) ? !trusted() : trust);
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
        b.open = trust && byPage(kind);
        keep(beside, b); besideN++;
      }
      add(b, kind, s, slots, info, false);
      return false;
    }
    e = blank(s);
    add(e, kind, s, slots, info, true);
    takeIn(e, MERGE_FRAMES);
    commitNewRun(e);
    return true;
  }

  /**
   * Time lost at picture `s` by the word of one witness: into the account (skip-account.js), and down in the log, with
   * the run it belongs to or as an entry of its own. `timed`: the witness says how long the old picture stood; the
   * others say only that one was late, or that there was too much to do (the GPU's work, the script's), and are taken at
   * their word unless it has been timed.
   */
  function lose(kind, s, ms, info = null, timed = true, force = false) {
    if (!(ms > 0) || !has(s) || !linked[s % ring] || pos[s % ring] <= GRACE_FRAMES) return false;
    if (!force && byPage(kind) && trusted()) { if (timed) wait[s % ring] += ms; return false; }      // (the browser's own times are the count)
    noteLateCard(kind, s, info);
    return book(kind, s, ms, info, timed);
  }
  /**
   * Time was lost at picture `s`: was it the card's doing? It is by its own word; where this picture, or the next one, was begun
   * while it was still at work with the one before (cardBehind); and in WebKit where the frame waited for it (waitedForCard). It is
   * not where the page's script had just left it no time. What comes within four pictures is one time, however much was lost in it:
   * a stop of 0.4 s counts for no more than a picture that was one refresh late.
   */
  function noteLateCard(kind, s, info) {
    if (!(s - cardLateAt > MERGE_FRAMES)) return;
    const byItself = kind === 'gpu' && info?.isCards !== false;
    const waited = byBeginning ? kind === 'late' && info?.fromClock && info.hasWaited : atWork[s % ring] || (has(s + 1) && atWork[(s + 1) % ring]);
    if (!byItself && !waited) return;
    for (let k = s; k > s - 3; k--) if (has(k) && work[k % ring] > THROUGH_MS) return;
    cardLate++; cardLateAt = s;
  }
  /**
   * In WebKit a frame begins when the card is through. So it was the card that held the frame of time `t` up if it was at work with
   * picture `s`, the one before, until about then, and for a refresh at the least. Where it had long been idle, WebKit was late by itself
   * (rhythm.js: one frame in twenty of a scroll on his iPad), or the page was held.
   */
  function waitedForCard(s, t) {
    const step = acc.step();
    return byBeginning && card.lagOf(s) >= Math.max(0.9 * step, t - place[s % ring] - 0.75 * step);
  }
  /**
   * The picture drawn last was begun while the card was still at work with the one before it, a painter's fence says
   * (page-meter.js). Not in WebKit, which begins a frame when the card is through (card-pace.js has it there). It is no fault by
   * itself: a card may take all of a picture's time and be in time with each.
   */
  function cardBehind() {
    if (byBeginning || serial < 0 || !inStreak || atWork[serial % ring]) return;
    atWork[serial % ring] = 1; atWorkN++;
    if (linked[serial % ring] && pos[serial % ring] > GRACE_FRAMES && acc.lostAt(serial) > 0) noteLateCard('late', serial, null);
  }
  function book(kind, s, ms, info, timed) {
    const was = acc.places(), begun = timed ? acc.take(s, ms) : acc.told(s, ms, kind === 'gpu' || byPage(kind)), more = acc.places() - was;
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
        keep(small, e);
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
          lose('late', s, ms, handMs[i] > LATE_SHARE * acc.place() ? { handedMs: handMs[i], rafLagMs: rafLag[i], over: pictures.overlapOf(handAt[i]) } : { clockMs: tRaf[i] - tRaf[(s - 1 + ring) % ring], beatMs: Math.max(floorMs, beat[i]), fromClock: true }, true, true);
        }
      }
    }
  }

  /** The account from nothing: a reset, or a screen whose beat turns out to be another than the one it was kept by. */
  function reopen() {
    account++;
    acc.reset(); wait.fill(0); small = []; newest = null; lostAt = -Infinity; onlyScreen = 0;
    mac = { told: 0, busy: 0, sum: 0 };
    // Reclassifying the screen clock retracts losses, and the hitches with them. The late starts have a count of their own.
    hitches = 0;
    hitchSeen.fill(0);
    causeCounts = emptyCauseCounts(); lostRefreshes = 0;
    for (const e of events) {
      e.n = 0; e.lost = 0; e.own = 0;
      e._countedN = 0; e._primaryCause = null; e._countedRefreshes = 0;
    }
    for (const cp of windowCheckpoints.values()) {
      cp.skips = 0; cp.hitches = 0; cp.lostRefreshes = 0; cp.causeCounts = emptyCauseCounts();
      cp.straddle.clear();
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
          tell(onShownGap, { at: tRaf[ib], frame: b, missedFrames: b - a - 1, dP: null, over: null });
          if (trust) bookWaiting(a + 1, b - 1);
        }
        return;
      }
    } else if (!has(a) || !(tPres[a % ring] > 0)) {
      return;
    }
    // (drawn before the page went out of sight, and shown when it came back: how long the one before it was looked at nobody can say. His phone had
    // a freeze of some seconds at every return to the tab, 53 of the 55 that its browser told of from 12 to 23 Dec 2026. Then it was taken to have stood until
    // the page went; but Chrome on Android gives no frame for 60 to 250 ms before it says so, and slows the page down: 20 of 38 returns still began with a loss)
    if (tRaf[ib] <= goneT && tPres[ib] > goneT) return;
    const dP = tPres[ib] - tPres[a % ring], over = dP - want;
    judged[ib] = 1;
    shown++;
    if (shownGap && pos[ib] > GRACE_FRAMES) tell(onShownGap, { at: tRaf[ib], frame: b, missedFrames: b - a - 1, dP, over });
    if (pos[ib] <= GRACE_FRAMES) {
      if (dP <= BREAK_MS) {
        if (dP <= 1 && !(floorMs > 0 && (tRaf[ib] - tRaf[a % ring]) < 0.75 * floorMs)) recordOnsetSkip(a, want, tRaf[a % ring] + want);
        else if (over > SHOWN_LATE_MS + coarsePresMs) recordOnsetSkip(b, over, tRaf[a % ring] + dP);
      } else if (!unasked && dP <= FREEZE_MAX_MS) {
        recordFreezeStall(tRaf[ib], dP, 'shown-freeze', tRaf[a % ring]);
      }
      return;
    }
    if (dP > BREAK_MS) {
      if (!unasked && dP <= FREEZE_MAX_MS) recordFreezeStall(tRaf[ib], dP, 'shown-freeze', tRaf[a % ring]);
      if (shownGap && trust) bookWaiting(a + 1, b - 1);
      return;
    }
    if (trust) acc.stand(dP <= 1 ? 0 : Math.max(0, acc.place() + over));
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
    if (owedFrom > 0 && streamName === owedIn) settleOwed(refreshOf(t));
    streamAt[streamName] = t;
    if (t === lastT) return serial;
    // The 90-frame grace for an intermittent handover clock ends as
    // soon as the scheduler explicitly switches to direct drawing.
    if (direct) lastHanded = -1e9;
    recordCoarseSample(isIntMs(t));
    const T = 1000 / (displayHz > 0 ? displayHz : 60), d = Math.max(1, Math.round(everyNth || 1));
    const effBeat = Math.max(floorMs, d * T);
    const seen = Math.max(lastT, clockT < t ? clockT : clockPrev), still = seen - lastT;
    const samePace = hz === displayHz && div === d;
    // (a rest that was told, and a page that was out of sight, end a motion as rest() does: the picture after them follows
    // none. The runs, the onsets and the browser's own times took such a rest for a gap until Wed 23 Dec 2026)
    const dt = t - lastT, follows = inStreak && !unasked && lastT > 0 && dt > 0 && dt <= BREAK_MS && still <= IDLE_KEEP * effBeat;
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
    const eligible = trust && pos[i] > GRACE_FRAMES;
    presentation.draw(serial, eligible, floorMs > 0 && dt < 0.75 * floorMs);
    tRaf[i] = t; tPres[i] = 0; work[i] = 0; beat[i] = T; linked[i] = follows ? 1 : 0; judged[i] = 0; heavy[i] = 0; handMs[i] = -1;
    onsetSeen[i] = 0; begunLateSeen[i] = 0; hitchSeen[i] = 0; atWork[i] = 0;
    due[i] = follows ? still + Math.max(floorMs, Math.min(d * T, t - seen)) : 0;
    stillAt[i] = stillBeat > lastT ? stillBeat : 0; handOver[i] = takenAt[i] = 0;
    notes.delete(serial - ring);
    hz = displayHz > 0 ? displayHz : 60; div = d;
    wait[i] = 0;
    paceAccount(T, d);
    const refresh = follows ? refreshOf(t) : t, lostMs = follows ? acc.frame(serial, refresh) : 0;
    unasked = false;
    if (!follows) acc.start(serial, refreshOf(t));
    place[i] = refresh;
    if (freezeGap > 0) recordFreezeStall(t, freezeGap, 'freeze-stall');
    if (follows) {
      n++;
      for (const cp of windowCheckpoints.values()) {
        if (serial > cp.startSerial) cp.frames += 1;
      }
      const clockGap = t - seen;
      const clockLimit = Math.max(1.4 * floorMs, (d + (d > 1 ? 0.55 : 0.4)) * T) + coarseTimerMs;
      if (pos[i] > GRACE_FRAMES) {
        // Direct rAF has no later handover callback. A late WebKit start
        // is observable on its own, even if it recovers before a skip.
        if (direct && byBeginning) {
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
          const over = pictures.heldBy(serial);
          if (over) timing.over = over;
          info.hasWaited = lostMs > 0 && waitedForCard(serial - 1, t);
        }
        if (clockGap >= clockLimit) slip('late', serial, Math.max(1, Math.round(clockGap / Math.max(T, floorMs)) - (floorMs > d * T ? 1 : d)), info);
        lose('late', serial, lostMs, info);
        if (!trust && pos[i] > GRACE_FRAMES + 1) acc.stand(acc.stoodMs(serial - 1));
      } else {
        if (clockGap >= clockLimit) recordOnsetSkip(serial, clockGap - effBeat, t);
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
   * itself beats at another of the known rates, and the screen has not told the pacer's, the clock's: a pacer can take a
   * jittering 120 Hz for 140 for a while. And on a screen that cannot show sixty a second the screen's.
   */
  function paceAccount(T, d) {
    const slowHz = slowScreen(), knownHz = clockRate.knownHz(), other = (hz) => Math.abs(1000 / hz - T) > 0.02 * T;
    if (slowHz) { acc.pace(1000 / slowHz, pictureEvery(slowHz), floorMs, coarseTimerMs); return; }
    if (floorMs > 0 && knownHz >= 60 && other(knownHz) && other(clockRate.screenHz())) {
      const own = 1000 / knownHz, every = Math.max(1, Math.round(d * T / own));
      if (every * own >= floorMs - 0.1) { T = own; d = every; }
    }
    acc.pace(T, d, floorMs, coarseTimerMs);
  }

  /** Nothing had moved at the beat of time `t`. `goes`: the pane in which something goes on by itself all the same ('' or none: in none). */
  function idle(t, goes) {
    if (!(t > 0) || !inStreak) return;
    if (t > clockT) { clockPrev = clockT; clockT = t; }
    acc.still(refreshOf(t)); stillBeat = t;
    if (goes) owes(goes, refreshOf(t));
  }

  /**
   * What goes on by itself, a flow, the Swirls or what he drew, has a picture in every sixtieth of a second. Here the painter of its pane had nothing to draw at the refresh `to`, or ended its motion (`to` none), while it
   * went on: nobody had asked for that picture. No witness calls such a one late, and to the account it is a rest: until Thu 31 Dec 2026 the Swirls had 30 pictures a second on the Surface on every screen of 120 Hz and on his
   * phone, for four days, and the line at the top said 60 and no skips. They are counted as the next picture of that pane comes, in a number of their own and in no count of skips.
   * The first of them is the picture of that beat, and the last the one of the last such beat before the next picture's own; or, after a motion's end, the one of the last beat, and as many more as no loop of the page waited for. For a browser that
   * gives no frame for a while has been asked, and what one of the page's loops says in the beat after it, in which another has the picture, is no rest of the print.
   * And there is no other pace than the pacer's: a card that is late gets fewer pixels, and never fewer pictures (plan-late.js).
   */
  function owes(stream, to = Infinity) {
    owedWas = owedTo; owedTo = to;
    if (owedFrom > 0 || !(streamAt[stream] > 0)) return;
    let s = serial;                                    // (since the last picture that this pane had, if it has had any)
    while (has(s) && tRaf[s % ring] > streamAt[stream]) s--;
    owedFrom = has(s) ? Math.max(place[s % ring] + acc.place(), beatFor) : 0; owedIn = stream;
  }
  function settleOwed(at) {
    const T = acc.place(), to = owedTo === Infinity ? beatWas + beatRest : owedTo === at ? owedWas : owedTo;
    if (at - owedFrom <= FREEZE_MAX_MS) missedPictures += Math.max(0, Math.floor((Math.min(to, at - T) - owedFrom) / T + 1.25));      // (whole ones: a quarter of one is the clock's jitter)
    owedFrom = owedTo = 0;
  }

  // Deliberately waiting with work pending is different from idle(). It changes no deadline.
  function paced(t) { pacedBeat = t; }

  /**
   * The frame clock's beat of time `t`. `restedMs`: how long no loop of the page had waited for a frame when this one was asked
   * for (ahead.js); `waitedMs`: how long after its time the page was called.
   */
  function clock(t, restedMs = 0, waitedMs = 0) {
    if (!(t > 0)) return false;
    if (t !== beatA) {
      const i = serial % ring, drew = serial >= 0 && tRaf[i] >= beatA, waits = card.waits();
      emptyBeats = restedMs > 1 || waitedMs > BUSY_MS || waits || drew ? 0 : emptyBeats + 1;      // (since the picture drawn last, and with the thread and the card free)
      spare = !waits && (!drew || (work[i] > 0 && 3 * work[i] < t - beatA));
      through = drew && !waits && given === serial && work[i] > 0 && work[i] <= THROUGH_MS;
      beatB = beatA; beatA = t; beatWas = beatFor; beatRest = restedMs;
    }
    if (restedMs > REST_MS) unasked = true;      // (the Unfold rests 0.9 s between two tiles: until Sat 12 Dec 2026 a skip of 55 refreshes each time)
    beatFor = refreshOf(t);
    return clockRate.tick(beatOf(t, 1000 / hz), emptyBeats, spare, through);
  }

  function resetDragState() {
    dragLastDrawT = 0; dragLastMoveT = 0; dragLastDrawAt = 0; dragLastMoveAt = 0; dragActiveFrames = 0; dragZeroMoveDraws = 0;
  }

  /** The motion of `stream` has ended, or every one. `goes`: though something goes on by itself there. */
  function rest(stream, goes = false) {
    if (stream === undefined || stream === null) { active.clear(); owedFrom = 0; }
    else active.delete(stream);
    if (goes) owes(stream);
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
    if (lat > 0 && lat < 500) latencies.push(lat);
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
    const first = handMs[i] < 0 || t === handT, near = first && t - tRaf[i] <= BREAK_MS && lateMs <= BREAK_MS;
    // (from the refresh that the frame was for: in WebKit the frame's own time is later by as much as it was begun late)
    const limit = inTimeMs(effDrawBeat), since = byBeginning ? Math.max(0, t - refT) + lateMs : lateMs;
    // (one that is over it only because WebKit began the frame late, with the card at work on that very picture: how late it is the card says, cardThrough, and it is not counted twice. Where the card is then through before the refresh after all nobody says it: at 120 Hz, behind a script that is too long by a ms or two, seven pictures in a hundred. Counted here as well a full page had two to three times what it lost)
    const isCards = byBeginning && lateMs <= limit && card.has(serial), counts = near && !isCards;
    const ms = counts ? acc.handed(serial, refT, since, byBeginning ? limit : undefined) : 0;      // (Chrome's limit is the account's own)
    if (counts && since > handOver[i]) { handAt[i] = t; handOver[i] = since; }
    if (first) handT = t;
    if (!takenAt[i]) takenAt[i] = t;
    if (byBeginning && near && pos[i] > GRACE_FRAMES) {
      const begunLateMs = t - refT, telling = LATE_SHARE * effDrawBeat + coarseTimerMs;      // (from the same lateness on as ever, so that builds can be set side by side)
      if (begunLateMs > 0.25 && since > telling) recordWebkitBegunLate(serial, t, begunLateMs, lateMs, telling);
    }
    const info = () => ({ handedMs: lateMs, rafLagMs, over: pictures.overlapOf(t), hasWaited: waitedForCard(serial, t) }), told = () => ms > 0 && lose('late', serial, ms, info());
    if (t - tRaf[i] > 1.6 * effDrawBeat) return told();
    if ((div > 1 || floorMs > T) && handMs[i] >= 0 && lateMs <= 0.5 * effDrawBeat) return told();
    answers.push(lateMs);
    if (lateMs > answerWorst) answerWorst = lateMs;
    if (!genHasHandover || lateMs > genHandoverMaxMs) { genHasHandover = true; genHandoverMaxMs = lateMs; }
    for (const cp of windowCheckpoints.values()) {
      if (serial > cp.startSerial && (!cp.hasHandover || lateMs > cp.handoverMaxMs)) { cp.hasHandover = true; cp.handoverMaxMs = lateMs; }
    }
    handMs[i] = lateMs;
    rafLag[i] = Number.isFinite(rafLagMs) && rafLagMs >= 0 && rafLagMs <= lateMs ? rafLagMs : -1;
    lastHanded = serial;
    recordCoarseSample(isIntMs(t) && isIntMs(lateMs));
    if (pos[i] <= GRACE_FRAMES) {
      if (since > limit) recordOnsetSkip(serial, lateMs, t + lateMs);
      if (lateMs >= 25) recordColdStartHitch({ at: t, frame: serial, pos: pos[i], kind: 'handed', handedMs: lateMs });
      return false;
    }
    if (since <= limit) return told();
    slip('late', serial, Math.max(1, Math.round(lateMs / Math.max(T, floorMs))), info());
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

  const gpuOver = (gpuMs, budgetMs) => ({ gpuMs, why: `GPU took ${gpuMs.toFixed(1)} ms (budget ${budgetMs.toFixed(1)} ms)` });
  const gpuBehind = (inFlight, ageMs) => ({ gpuQueueMs: ageMs, why: `GPU queue backed up (${plural(inFlight, 'frame')}, ${ageMs.toFixed(0)} ms)` });

  // WebGL finishes queries asynchronously. A late result from before
  // rest belongs to the old motion. Two modest overruns count only when
  // the same timer reports both in this run, even if it samples sparsely.
  function noteGpuOverrun(t, gpuMs, budgetMs = SIXTIETH, timer = defaultTimer, issuedAt) {
    if (!(gpuMs > 0) || !(budgetMs > 0) || serial < 0 || !inStreak) return false;
    budgetMs = Math.max(floorMs, budgetMs);
    if (Number.isFinite(issuedAt) && issuedAt < gpuRunStart) return false;
    if (pos[serial % ring] <= GRACE_FRAMES || gpuMs <= budgetMs * 1.05) { timer.overrunRun = 0; return false; }
    if (trusted()) {
      annotateTrustedGpu(gpuOver(gpuMs, budgetMs));
      return false;
    }
    const sustained = timer.overrunRun === gpuRun;
    timer.overrunRun = gpuRun;
    if (gpuMs <= budgetMs * 1.35 && !sustained) return false;
    return commitGpuSkip(gpuMs, gpuOver(gpuMs, budgetMs));
  }

  function noteGpuQueue(t, inFlight, oldestAgeMs, budgetMs = SIXTIETH, pending = null) {
    if (!(inFlight >= 0) || !(oldestAgeMs >= 0) || !(budgetMs > 0) || serial < 0 || !inStreak) return false;
    budgetMs = Math.max(floorMs, budgetMs);
    if (pos[serial % ring] <= GRACE_FRAMES || inFlight < 1 || oldestAgeMs <= budgetMs * 1.15) { gpuQueueStreak = 0; return false; }
    pictures.line(serial % ring, oldestAgeMs);
    if (trusted()) return false;      // (a loss that the browser tells of asks for it: askPictures)
    gpuQueueStreak += 1;
    const singleSevere = oldestAgeMs >= budgetMs * 1.35 || (inFlight >= 2 && oldestAgeMs >= budgetMs * 1.25);
    if (!singleSevere && gpuQueueStreak < 2) return false;
    // An early poll can be on time. Consume the wait only when it
    // qualifies, even if a nearby measured loss already covered it.
    if (pending?.counted) return false;
    if (pending) pending.counted = true;
    return commitGpuSkip(oldestAgeMs, gpuBehind(inFlight, oldestAgeMs));
  }

  // How soon the card is through with each picture, where a painter has fences and nothing better (card-pace.js). In WebKit
  // alone: it was tried there, and Chrome holds its own frames back for a card that is behind, so its clock tells. It is
  // the account's alone too, and no run of late frames; an Apple card's levels go by those alone, and the size of its
  // picture by how often it was late (noteLateCard; plan-late.js, lateness).
  /** The picture drawn last has gone to the card as the `seq`th of the painter `source`. */
  function cardGiven(source, seq, now) {
    if (!byBeginning || serial < 0 || !inStreak || trusted()) card.reset();
    else { card.given(source, seq, serial, place[serial % ring], now, acc.lostAt(serial)); given = serial; }
  }
  /** By `now` the card was through with that painter's pictures up to the `seq`th. True where time was lost by it. */
  function cardThrough(source, seq, now) {
    let lost = false;
    // (by the refreshes of the page's own clock: in Low Power Mode an iPad's screen has no others. A picture is due at the second of them after its own, and a little of that is the screen's, which has to lay it out)
    const step = 1000 / (slowScreen() || hz);
    for (const { s, ms, lag, before, isCards } of card.through(source, seq, now, { step, due: 2 * step - COMPOSED_MS, lostAt: acc.lostAt })) {
      if (lose('gpu', s, ms, { isCards, why: `the GPU was through with it ${lag.toFixed(0)} ms after its frame, and with the one before ${before.toFixed(0)} ms after` })) lost = true;
    }
    return lost;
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
    takeIn(e, 1);
    commitNewRun(e);
    return owed();
  }

  const dragSkip = (t, gapMs, beatMs, span, between) => commitCadenceSkip(serial, t, Math.max(1, Math.round(gapMs / beatMs) - 1),
    { clockMs: gapMs, beatMs, why: `drag-cadence (${gapMs.toFixed(1)} ms between ${between})` }, span);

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
    const movedNow = Boolean(moving && stepOk), paused = dragLastMoveT > 0 && t - dragLastMoveT > PAUSE_MS;
    if (!drew) {
      acc.still(refreshOf(t)); stillBeat = t;      // (the hand had not moved on: nothing was due, unless the step after it says that it had)
      if (paused) resetDragState();
      return false;
    }
    if (!movedNow) {
      if (paused) resetDragState();
      else if (dragLastMoveT > 0) dragZeroMoveDraws += 1;
      dragLastDrawT = t; dragLastDrawAt = refreshOf(t);
      return false;
    }
    const prevDrawT = dragLastDrawT, prevMoveT = dragLastMoveT, prevActive = dragActiveFrames, zeroDraws = dragZeroMoveDraws, spanDraw = refreshOf(t) - dragLastDrawAt, spanMove = refreshOf(t) - dragLastMoveAt;
    dragLastDrawT = dragLastMoveT = t;
    dragLastDrawAt = dragLastMoveAt = refreshOf(t);
    dragZeroMoveDraws = 0;
    if (!(prevMoveT > 0) || paused) {
      dragActiveFrames = 1;
      return false;
    }
    dragActiveFrames = prevActive + 1;
    if (serial < 0 || !inStreak || pos[serial % ring] <= GRACE_FRAMES || prevActive < 1) return false;
    const T = 1000 / (hz > 0 ? hz : 60);
    const effBeat = Math.max(floorMs > 0 ? floorMs : SIXTIETH, Math.max(1, div) * T);
    const minGap = Math.max(26, 1.55 * effBeat);
    const dtDraw = prevDrawT > 0 ? t - prevDrawT : 0;
    const dtMove = t - prevMoveT;
    if (dtDraw >= minGap && dtDraw <= PAUSE_MS) return dragSkip(t, dtDraw, effBeat, spanDraw, 'drawn frames');
    const catchUpStall = (jerk || (zeroDraws >= 1 && zeroDraws <= 3 && Number.isFinite(stepPx) && stepPx >= 6)) && dtMove >= minGap && dtMove <= PAUSE_MS;
    return catchUpStall && dragSkip(t, dtMove, effBeat, spanMove, 'drag steps');
  }

  // The WebKit strip carries the serial itself, unlike the two external
  // display counters. Charge each missing submitted frame once. A repeated
  // marker and its subsequent jump describe the same missing picture.
  function missedSerial(s) {
    if (!Number.isInteger(s) || !has(s) || s <= resetSerial || trusted()) return false;
    const i = s % ring;
    if (!linked[i] || pos[i] <= GRACE_FRAMES) return false;
    const ms = acc.place() - acc.lostAt(s);
    if (ms < 0.01) return false;
    const info = { why: 'the compositor passed over a submitted frame number' };
    slip('screen', s, 1, info);
    return lose('screen', s, ms, info);
  }

  /** The picture that was due at the refresh `t` of a screen of `displayHz`, and the beat it was drawn at: { s, T }, or null where nothing was due. */
  function dueAt(t, displayHz) {
    if (!(t > 0) || serial < 0) return null;
    // After a display change the pacer can still be running on the old
    // clock. Use the witness display's beat, or the beat at the frame.
    const known = displayHz > 0 ? 1000 / displayHz : 0;
    let best = -1, bd = Infinity, bestBeat = 0;
    for (let s = serial; s >= 0 && s > serial - ring; s--) {
      const T = known || beat[s % ring];
      const d = Math.abs(tRaf[s % ring] - (t - SCREEN_LAG * T));
      if (d < bd) { bd = d; best = s; bestBeat = T; }
    }
    if (best <= resetSerial || bd > SCREEN_REACH * bestBeat) return null;
    const i = best % ring;
    return linked[i] && pos[i] > GRACE_FRAMES ? { s: best, T: bestBeat } : null;
  }

  // What the helper has said of each picture, ms: so much of what is lost there has been matched with its word.
  const matched = new Map();
  /**
   * The page's own picture stood on the screen for `refreshes` longer than it was due, from the refresh `t` on: somebody has looked at it
   * (tools/frame-truth, picture-watch.swift). It is the whole truth of that moment, so what the page has counted of the same
   * delay is a part of it. And it is timed: two in a row are two, where the squares' word is one of a run.
   */
  function pictureStood(t, refreshes = 1, displayHz = 0) {
    let counted = false, last = -1;
    for (let k = 0; k < Math.max(1, Math.round(refreshes) || 1); k++) {
      const due = t + k * (displayHz > 0 ? 1000 / displayHz : 1000 / hz), at = dueAt(due, displayHz);
      if (!at) continue;                      // (at rest nothing was due)
      // (one picture is not missed twice. Where a refresh lies halfway between two of them the next one is meant)
      const s = at.s > last ? at.s : last + 1;
      if (!has(s) || !linked[s % ring] || Math.abs(tRaf[s % ring] - (due - SCREEN_LAG * at.T)) > SCREEN_REACH * at.T) continue;
      last = s;
      if (stoodAt(s, at.T)) counted = true;
    }
    return counted;
  }
  function stoodAt(s, T) {
    let ms = T;
    const match = (b, x) => { matched.set(b, (matched.get(b) || 0) + x); ms -= x; };
    for (let b = s - MERGE_FRAMES; b <= s + MERGE_FRAMES && ms > 0.01; b++) {
      const x = has(b) ? Math.min(ms, acc.lostAt(b) - (matched.get(b) || 0)) : 0;
      if (x > 0.01) match(b, x);
    }
    for (const b of matched.keys()) { if (has(b)) break; matched.delete(b); }
    if (!(ms > 0.01)) return false;
    const info = { why: 'its old picture was seen to stay on the screen' };
    slip('screen', s, 1, info);
    const counted = lose('screen', s, ms, info);
    if (counted) match(s, ms);
    return counted;
  }

  function screen(t, refreshes = 1, how = 'held', displayHz = 0) {
    const at = dueAt(t, displayHz);
    if (!at) return false;
    const { s: best, T: bestBeat } = at, k = Math.max(1, Math.round(refreshes) || 1);
    const info = { why: how === 'lost' ? 'a frame was left out on its way to the screen' : `its old picture stayed for ${k === 1 ? 'a refresh' : `${k} refreshes`}` };
    slip('screen', best, k, info);
    lose('screen', best, k * bestBeat, info, false);
    return true;
  }

  /** So many more of the screen's own were lost while the Mac's compositor had `share` of a core. */
  function layToMac(share, more) {
    mac.told += more;
    if (share >= COMPOSITOR_BUSY) { mac.busy += more; mac.sum += more * share; }
  }
  /**
   * The Mac's own compositor had `share` of a core since the word before (a helper on that Mac says so every two seconds: screen.js), so what
   * the screen has left out since then was left out under that. `sure`: not where that word is too long ago, for then nobody can say.
   */
  function macHad(share, sure = true) {
    for (const e of events) if (e.under === null) { e.under = sure ? share : 0; layToMac(e.under, e.own); }
  }

  function workInfo(i, budgetMs) {
    const workMs = work[i], times = workMs > budgetMs ? pictures.splitOf(i) : null;
    // Count elapsed time as before. Only change attribution when waiting
    // outside a short draw alone consumed an entire frame.
    const waitOnly = !!times && times.draw < budgetMs && times.before + times.after >= budgetMs;
    return { workMs, budgetMs, drawTimes: times, waitOnly,
      why: `frame ${times ? 'elapsed' : 'work took'} ${workMs.toFixed(1)} ms (budget ${budgetMs.toFixed(1)} ms)` };
  }

  /** Draw `s`, of slot `i`, took `w` ms: the longest work so far, of the whole count and of each checkpoint's. */
  function noteWork(s, i, w) {
    work[i] = w;
    if (w > worstWork) worstWork = w;
    if (!genHasWork || w > genWorkMaxMs) { genHasWork = true; genWorkMaxMs = w; }
    for (const cp of windowCheckpoints.values()) {
      if (s > cp.startSerial && (!cp.hasWork || w > cp.workMaxMs)) { cp.hasWork = true; cp.workMaxMs = w; }
    }
  }

  const noteText = (note) => (note ? String(note() || '') : '');

  /** The same draw was a slow one. What it was busy with is asked now, and given back. */
  function noteSlowFrame(s, i, w, note) {
    heavy[i] = 1; slow++; lastSlowAt = tRaf[i];
    for (const cp of windowCheckpoints.values()) if (s > cp.startSerial) cp.slowFrames += 1;
    const what = noteText(note);
    if (what) notes.set(s, what);
    keep(slowFrames, { at: tRaf[i], frame: s, ms: w, usualMs: usual, what });
    return what;
  }

  function ended(s, tEnd, note = null, drawT, start, end) {
    if (!has(s)) return false;
    const i = s % ring, w = tEnd - tRaf[i];
    if (!(w >= 0)) return false;
    if (w > BREAK_MS) {
      if (unasked || w > FREEZE_MAX_MS) return false;
      noteWork(s, i, w);
      noteSlowFrame(s, i, w, note);
      recordFreezeStall(tRaf[i], w, 'work-freeze', tRaf[i]);
      return true;
    }
    noteWork(s, i, w);
    const beatBudget = Math.max(floorMs, beat[i] * div), overBudget = w > Math.max(beatBudget * 1.05, beatBudget + coarseTimerMs);
    pictures.drew(i, drawT, start, end);
    if (pos[i] <= GRACE_FRAMES && overBudget) recordOnsetSkip(s, w - beatBudget, tEnd);
    const settled = usualWork.count() >= 20;
    if ((pos[i] <= GRACE_FRAMES || !settled) && w >= 35) {
      recordColdStartHitch({ at: tRaf[i], frame: s, pos: pos[i], kind: 'work', workMs: w, cause: noteText(note) });
    }
    const spike = settled && w > Math.max(1.8 * usual, usual + 2, 0.3 * beatBudget);
    const crawl = absSlowShare > 0 && pos[i] > GRACE_FRAMES && w > absSlowShare * beatBudget;
    const isSlow = spike || crawl;
    if (isSlow) {
      const what = noteSlowFrame(s, i, w, note);
      for (const e of events) if (!e.note && s >= e.first - 2 && s <= e.last) { e.note = what || `a frame of ${w.toFixed(1)} ms`; describe(e); }
    }
    if (pos[i] > GRACE_FRAMES && overBudget) {
      heavy[i] = 1;
      const what = notes.get(s) || noteText(note);
      if (what && !notes.has(s)) notes.set(s, what);
      const info = workInfo(i, beatBudget);
      slip('work', s, Math.max(1, Math.floor(w / beatBudget)), info);
      if (!trusted()) {
        // (the next frame says whether this picture came late, by its handover or by when it began: a drawing of 20 ms goes over
        // 4 ms after its refresh, and is in time. The work is asked where no handover is told, and in WebKit at 120 Hz or under
        // frame-clock relay: a frame that waited there for the drawing begins when it is done and says so of itself, and not of
        // the picture it takes over)
        const frameClockRelay = typeof isFrameClockActive === 'function'
          ? !!isFrameClockActive()
          : (typeof window !== 'undefined' && window?.__ssFrameClock?.mode === 'relay' && !!window.__ssFrameClock?.running);
        const isDirect = serial - lastHanded > 90;
        if (isDirect && info.drawTimes) { takenAt[i] = tRaf[i]; pictures.overlap(tRaf[i], info.drawTimes.draw, 0, w); }      // (drawn in the browser's own frame it goes over as that ends: late by all that it took)
        if (isDirect || (byBeginning && (div > 1 || frameClockRelay))) lose('work', s, acc.over(w), info, false);
      } else {
        // When Element Timing is trusted, keep the work witness in `beside` and queue fallback loss in `wait[]` so
        // if Element Timing stops arriving or skips 4+ frames (shown-gap), severe frame work overruns are still counted.
        const overMs = acc.over(w);
        if (overMs > wait[i]) wait[i] = overMs;
      }
    }
    usualWork.push(w);
    usual = usualWork.median();
    return isSlow;
  }

  function reset() {
    generation += 1; eventSeq = 0; lostRefreshes = 0;
    presentation.reset(serial);
    n = 0; shown = 0; runs = 0; slow = 0; clockSkips = 0; lastSlowAt = -Infinity; worstWork = 0;
    onsetSkips = 0; onsetWorstMs = 0; webkitBegunLate = 0; freezeStalls = 0; freezeMaxMs = 0;
    onsetPictures = 0; freezePictures = 0; missedPictures = 0; owedFrom = 0;
    events = []; beside = []; besideN = 0; slowFrames = []; notes.clear(); heavy.fill(0);
    onsetSeen.fill(0); begunLateSeen.fill(0);
    coldStartHitches = 0; coldStartEvents = [];
    inTime = 0; gpuShown = 0; resetSerial = serial; cardLate = atWorkN = 0; atWork.fill(0);
    causeCounts = emptyCauseCounts();
    genHasHandover = false; genHandoverMaxMs = 0; genHasWork = false; genWorkMaxMs = 0;
    windowCheckpoints.clear();
    reopen();
    matched.clear();
    gpuRun++; gpuRunStart = lastT; gpuQueueStreak = 0; lastGpuSkipFrame = -1e9;
    resetDragState(); lastCadenceSkipFrame = -1e9;
    latencies.clear(); answers.clear(); answerWorst = 0;
    lastShown = -1e9; lastHanded = -1e9;
    streakFrom = Math.max(0, serial);
    card.reset();
  }

  /** The page went out of sight, or came back: what was not drawn meanwhile nobody missed. The account begins a new stretch. */
  function away(now = performance.now()) { unasked = true; owedFrom = 0; if (tRaf[serial % ring] > goneT) goneT = now; }      // (`goneT`: when it went)

  function setTrust(v) { if (!!v !== trust) streakFrom = Math.max(0, serial); trust = !!v; }
  function setTargetHz(hzNext) {
    targetHz = Number.isFinite(hzNext) && hzNext > 0 ? hzNext : 0;
    setFloor();
  }
  /** The time that a picture has on a screen of `screenHz`, as the pacer draws there: 20 ms at 100 Hz, every second refresh. */
  function bestMs(screenHz) { return screenHz > 0 ? pictureEvery(screenHz) * (1000 / screenHz) : 0; }
  /** And that a picture of this page has at the least: a sixtieth of a second, or what its screen can do. */
  function setFloor() {
    const sixtieth = targetHz > 0 ? 1000 / targetHz : 0, best = bestMs(clockRate.screenHz());
    floorMs = sixtieth > 0 && best > SLOWER * sixtieth ? best : sixtieth;
  }
  /** The screen's own rate where it cannot show what the page would draw, sixty a second (the pacer knows no rate under 60 there), else 0. */
  function slowScreen() {
    const own = clockRate.screenHz();
    return own > 0 && (own < 58 || (targetHz > 0 && floorMs > 1000 / targetHz)) ? own : 0;
  }
  /**
   * The beats have told the screen's rate, or another than before. Where the clock had been the same all along (`first`)
   * the losses until then were counted by the wrong one: the account is told of the pictures that the ring still has once
   * more, and where the browser's own times are the count they are held against the right one. (What the card or the
   * script said of its own time was held against a sixtieth of a second, and goes.)
   */
  function onScreen(first) {
    const was = floorMs, shownMs = new Map(), from = Math.max(0, serial - ring + 1);
    setFloor();
    if (floorMs === was && !(clockRate.screenHz() < 58)) return;
    if (first && trust) for (let s = from; s <= serial; s++) if (judged[s % ring]) shownMs.set(s, Math.min(due[s % ring], Math.max(was, beat[s % ring] * div)) + acc.lostAt(s));
    paceAccount(1000 / hz, div);
    if (!first) { acc.regrid(); return; }
    reopen();
    placeOf = createRhythm({ late: byBeginning });
    const cameLate = (s, ms) => book('late', s, ms, { clockMs: tRaf[s % ring] - tRaf[(s - 1) % ring], beatMs: acc.place(), fromClock: true }, true);
    for (let s = from; s <= serial; s++) {
      const i = s % ring, counts = pos[i] > GRACE_FRAMES && s > resetSerial;
      let ms = 0;
      if (s === from || !linked[i]) acc.start(s, refreshOf(tRaf[i]));
      else {
        if (stillAt[i] > 0) acc.still(refreshOf(stillAt[i]));
        ms = acc.frame(s, refreshOf(tRaf[i]));
      }
      if (handOver[i] > 0) ms += acc.handed(s, refreshOf(handAt[i]), handOver[i], byBeginning ? inTimeMs() : undefined);
      if (counts && shownMs.has(s)) {
        const stoodMs = Math.max(acc.place(), shownMs.get(s));
        cameLate(s, Math.round((stoodMs - acc.place()) / acc.step()) * acc.step());
        acc.stand(stoodMs);
      } else if (counts) {
        if (trusted() && s > waited) wait[i] += ms; else cameLate(s, ms);
        if (!trust && pos[i] > GRACE_FRAMES + 1) acc.stand(acc.stoodMs(s - 1));
      }
    }
    if (stillBeat > lastT) acc.still(refreshOf(stillBeat));
  }
  /** Nothing moves, the beat under the pictures was too slow for sixty a second, and it is not sure that the screen has no other: a few beats with nothing drawn for them would tell. */
  const doubtsClock = () => !inStreak && !clockRate.sure() && bestMs(clockRate.hz()) > SLOWER * SIXTIETH;

  function trace(since = -1) {
    const out = [];
    for (let s = Math.max(0, serial - ring + 1, since + 1); s <= serial; s++) { const i = s % ring; out.push([s, tRaf[i], linked[i] ? due[i] : 0, tPres[i], handMs[i]]); }
    return out;
  }
  // A moving frame needs the current rates. Sorting latency samples and copying histories can wait for a report.
  const drawHz = () => hz / div;
  const lastEvent = () => newest ? told(askPictures(newest)) : null;
  /** What the late pictures of an entry say of themselves (late-picture.js), of each number the most. Asked again until those around them are drawn too. */
  function askPictures(e) {
    if (e.isAsked) return e;
    const inTime = trust ? inTimeMs(Math.max(floorMs, (1000 * div) / hz)) : 0;
    for (let s = e.first; s <= e.last; s++) if (acc.lostAt(s) > 0) {
      const said = pictures.ask(s, inTime);
      if (said.ownMs > e.ownMs) e.ownMs = said.ownMs;
      if (said.late > e.late) { e.late = said.late; e.isHeld = said.isHeld; }
      if (said.lineMs >= e.gpuQueueMs) { e.gpuQueueMs = said.lineMs; e.usualQueueMs = said.usualMs; }
      e.compiled ||= said.compiled; e.fboAlloc ||= said.fboAlloc;
    }
    e.isAsked = serial > e.last + AROUND;
    describe(e);
    return e;
  }
  /** The log of the account: the runs in which time was lost, and the losses too small to be one, in their order. */
  function entries() {
    const list = events.filter((e) => e.lost > 0);
    return (small.length ? list.concat(small).sort((a, b) => a.nth - b.nth).slice(-log) : list).map(askPictures);
  }
  /**
   * The frames a second for the line: 60 less the skips of the last second of motion. At rest the last motion's number
   * would go on saying that frames are missing when nothing moves (his 53 of Fri 11 Dec 2026, 22:04): once the newest
   * skip is no longer news (as long as the dot is red for it), none is missing.
   */
  const known = () => (trusted() ? lastShown : serial);      // (the browser's word of a picture comes 70 ms after it)
  const witness = () => (trusted() ? 'shown' : serial - lastHanded <= 90 ? 'handover' : 'clock');
  const fpsLine = (now = 0) => (serial < 0 ? 0 : wholeRate(now - lostAt > RECENT_MS ? acc.full() : acc.fps(known())));
  /**
   * The counts by runs, as they were before the account: what the governor's levels go by. And of the account the pictures lost but for
   * those the page's own script cost: late frames side by side are one run, however many pictures each of them costs (plan-late.js, arrears).
   * `cardLate`: how often the card itself was late (noteLateCard). `atWork`: how many pictures were begun while it was at work with
   * the one before (cardBehind; not in WebKit, where nobody can say). `cardSeen`: with how many it is known how soon it was through
   * (in WebKit alone, card-pace.js).
   */
  const runStats = () => ({
    frames: n, shown, skips: runs, hitches, clockSkips, inTimeSkips: trust ? inTime : 0, gpuShownSkips: trust ? gpuShown : 0,
    lost: acc.skips() - causeCounts['work-overrun'], by: witness(), cardLate, ...(byBeginning ? { cardSeen: card.known() } : { atWork: atWorkN }),
  });
  const cursor = () => ({
    generation, serial, eventSeq, frames: n, skips: acc.skips(), hitches, slow, lostRefreshes, onsetSkips, webkitBegunLate,
    totalDraws, lastStream, lastHanded, lastShown,
    handoverWorst: answerWorst,
    streamDraws: { ...streamDraws },
  });
  const drawSerial = (stream = null) => (stream ? (streamDraws[stream] || 0) : totalDraws);

  function stats() {
    const latencyMs = latencies.count() > 0 ? latencies.median() : 0, coming = shown > 0 && serial - lastShown <= 90;
    for (const e of events) reconcileEventAccounting(e);
    for (const e of small) reconcileEventAccounting(e);
    return {
      generation, account, serial, eventSeq, lostRefreshes,
      frames: n, shown, skips: acc.skips(), hitches, slow, lastSkipAt: lostAt, lastSlowAt,
      fpsLine: fpsLine(), fpsFull: acc.full(), fpsFrames: acc.drawnIn(known()), lostPictures: acc.places(), stood: acc.stood(), skipRule: 2, skipRuns: runs,
      screenSkips: trust ? 0 : onlyScreen, lastSkipScreen: !!newest && newest.kinds.includes('screen') && !ofPage(newest),
      ...(mac.told > 0 ? { mac: { told: mac.told, busy: mac.busy, compositor: mac.busy > 0 ? mac.sum / mac.busy : null } } : {}),
      clockSkips, causes: { clock: clockSkips }, causeCounts: { ...causeCounts },
      displayHz: hz, every: div, drawHz: drawHz(), targetHz, clockHz: clockRate.hz(),
      by: witness(),
      handoverMs: answers.count() ? { usual: answers.median(), worst: answerWorst } : null,
      lateAfterMs: inTimeMs(Math.max(floorMs, (1000 * div) / hz)),
      coarseTimerMs, coarsePresMs, coldStartHitches, coldStartEvents: coldStartEvents.map((e) => ({ ...e })),
      shownLateMs: SHOWN_LATE_MS, trust,
      inTimeSkips: trust ? onlyScreen : 0,
      gpuShownSkips: trust ? gpuShown : 0,
      pageLate: trust ? { frames: besideN, events: beside.map(told) } : null,
      browser: coming ? { frames: shown, counted: trust, reports: trust ? 0 : besideN, latencyMs, events: trust ? [] : beside.map(told) } : null,
      usualMs: usual, worstMs: worstWork, latencyMs,
      onsetSkips, onsetWorstMs, webkitBegunLate, measuresLateStarts: byBeginning, freezeStalls, freezeMaxMs, onsetPictures, freezePictures, missedPictures,
      events: entries().map(told), slowFrames: slowFrames.map((f) => ({ ...f })),
    };
  }

  const windowReport = (w, lostDetail, resetDetected) => ({
    generation, serial, eventSeq,
    frames: w.frames, skips: w.skips, hitches: w.hitches, lostRefreshes: w.lostRefreshes, slowFrames: w.slowFrames,
    causeCounts: { ...w.causeCounts }, causes: compactCauses(w.causeCounts),
    handoverMaxMs: w.hasHandover ? w.handoverMaxMs : null,
    workMaxMs: w.hasWork ? w.workMaxMs : null,
    hasHandover: w.hasHandover, hasWork: w.hasWork,
    onsetSkips: w.onsetSkips, onsetWorstMs: w.onsetWorstMs, webkitBegunLate: w.webkitBegunLate,
    freezeStalls: w.freezeStalls, freezeMaxMs: w.freezeMaxMs,
    lostDetail, resetDetected,
  });

  function checkpointAt(startSerial, startEventId) {
    if (startEventId !== null) return windowCheckpoints.get(`${startSerial}:${startEventId}`) || null;
    for (const cp of windowCheckpoints.values()) if (cp.startSerial === startSerial) return cp;
    return null;
  }

  /** The same count from the frames still in the ring and the entries still in the log, where no checkpoint was made. */
  function countRing(startSerial, startEventId) {
    const w = windowFrom(startSerial, startEventId);
    for (let s = Math.max(0, serial - ring + 1, startSerial + 1); s <= serial; s++) {
      const i = s % ring;
      w.frames++;
      if (handMs[i] >= 0) { w.hasHandover = true; if (handMs[i] > w.handoverMaxMs) w.handoverMaxMs = handMs[i]; }
      if (work[i] > 0) { w.hasWork = true; if (work[i] > w.workMaxMs) w.workMaxMs = work[i]; }
      if (heavy[i]) w.slowFrames += 1;
      if (onsetSeen[i]) w.onsetSkips += 1;
      if (begunLateSeen[i]) w.webkitBegunLate += 1;
      if (hitchSeen[i]) w.hitches += 1;
    }
    if (w.onsetSkips > 0) w.onsetWorstMs = onsetWorstMs;
    for (const e of entries()) {
      if (startEventId !== null ? e.id > startEventId : e.anchor > startSerial) {
        const k = Math.max(0, Math.round(e.n || 0));
        w.skips += k;
        w.lostRefreshes += Math.max(0, Number(e.refreshes) || 0);
        if (k > 0) {
          const pc = e._primaryCause || classifySyncCause(e);
          w.causeCounts[pc] = (w.causeCounts[pc] || 0) + k;
        }
      }
    }
    return w;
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

    const cp = checkpointAt(effectiveSerial, effectiveEventId);
    if (!peek) registerWindowCheckpoint();

    if (effectiveSerial === Infinity) return { ...windowReport(windowFrom(serial, eventSeq), false, genReset), causes: {} };

    if (effectiveSerial < 0) {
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

    if (cp) return windowReport(cp, (serial - cp.startSerial) > ring || (eventSeq - cp.startEventId) > log, genReset);
    return windowReport(countRing(effectiveSerial, effectiveEventId), (serial - effectiveSerial) > ring, genReset);
  }

  return {
    frame, idle, paced, clock, clockHz: clockRate.hz, drawHz, drawSerial, cursor, lastEvent, rest, presented, handed, away,
    doubtsClock, overlap: pictures.overlap, overlapOf: pictures.overlapOf, made: pictures.made, noteGpuOverrun, noteGpuQueue, cardGiven, cardThrough, cardWatched: card.watched, cardBehind, cardWaits: card.waits, noteDragFrame, screen, pictureStood, macHad, missedSerial, ended, reset, setTrust, setTargetHz, trace, windowMax,
    stats, runStats, fpsLine, skips: acc.skips, hitches: () => hitches, lostAt: () => lostAt, frames: () => n, generation: () => generation,
    getPresentation: (startMs = 0) => presentation.read(serial, startMs),
    resetPresentation: () => presentation.reset(serial),
  };
}

const plural = (k, word) => `${k} ${word}${k === 1 ? '' : 's'}`;
const hzText = (x) => (Math.abs(x - Math.round(x)) < 0.05 ? String(Math.round(x)) : x.toFixed(1));
const nthText = (d) => (d === 2 ? 'second' : d === 3 ? 'third' : `${d}th`);

/** The pictures a second of the page: the pacer's word, or what a screen that it does not know can show. */
const drawnHz = (st) => Math.min(st.drawHz || 60, st.fpsFull || Infinity);

export function syncMark(st, now = 0) {
  const rate = `${hzText(drawnHz(st))} Hz`, ring = !!(st.screen && st.screen.state === 'watching');
  if (!st.frames && !st.skips) return { dot: 'faint', solid: false, ring, rate: 'sync', rateTone: 'faint', skips: '', skipTone: 'faint', screens: '', slow: '' };
  const recent = st.skips > 0 && now - st.lastSkipAt < RECENT_MS, hot = recent ? (st.lastSkipScreen ? 'screen' : 'bad') : 'warn';
  return {
    dot: st.skips > 0 ? hot : st.frames < 20 ? 'faint'
      : st.measuresLateStarts && pageTimingOnly(st) ? 'muted' : 'ok',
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
    if (sc.state === 'watching' && sc.picture) return `The screen is watched too: a helper on this Mac looks at the middle of this picture${name ? ` on ${name}` : ''} and counts each refresh at which it should have changed and stood still.`;
    if (sc.state === 'watching') return `The screen is watched too (sync=screen): a helper on this Mac counts the frames that this display${name ? ` (${name})` : ''} did not show, with nothing recorded. It sees two small squares of its own, not this page, and a browser can lose pictures that they keep (started with --picture it looks at this page).`;
    if (sc.state === 'blind') return `The screen's own count was asked for (sync=screen): the helper answers, and ${name ? `its squares on ${name} are not being shown (the screen locked or asleep, or the squares covered)` : 'it watches no display that this window is on'}, so a frame handed over in time and not shown is not counted now.`;
    return 'The screen\'s own count was asked for (sync=screen) and no helper answers on this computer (on a Mac: node tools/frame-truth/present-live.mjs), so a frame handed over in time and not shown is not counted.';
  }
  return 'A frame that was handed over in time and still not shown cannot be seen from a page (on a Mac a helper can count those: sync=screen).';
}

/** Behind "the screen's own": that the Mac itself was busy as it left them out, or how many of them it did, where a helper told of that (macHad). */
function underBusyMac({ mac }) {
  if (!(mac?.busy > 0)) return '';
  return `, ${mac.busy < mac.told ? `${mac.busy} of them ` : ''}while this Mac was busy (its compositor had ${percentOf(mac.compositor)} % of a core)`;
}

// Browser presentation and an active display helper supply evidence beyond
// handover. A requested, disconnected or covered helper supplies none.
// Trust starts with a grace period to let a browser respond. Only an
// actual presentation report lifts the qualification on the visible count.
const hasPresentation = st => st.by === 'shown' && st.shown > 0;
export function pageTimingOnly(st) {
  return !hasPresentation(st) && !(st.screen?.state === 'watching' && st.screen.picture);
}

export function syncTitle(st, { ahead = true } = {}) {
  const out = [], byShown = hasPresentation(st), kind = byShown ? KIND_SHOWN : KIND;
  const rate = `${hzText(drawnHz(st))} Hz` + (st.every > 1 ? ` (every ${nthText(st.every)} refresh of a ${hzText(st.displayHz)} Hz screen)` : '');
  if (pageTimingOnly(st)) {
    out.push('The asterisk marks a rate estimated from page timing. This display can miss a frame after the page hands it over.');
    if (st.measuresLateStarts) out.push('The display count is unknown. Even with zero skips and zero late starts, playback can look jerky.');
    const gpu = st.causeCounts?.gpu;
    if (gpu > 0) out.push(`The count includes ${plural(gpu, 'skip')} estimated from GPU timing. Timing alone cannot confirm what reached the display.`);
    if (st.screenSkips > 0) out.push('Earlier screen misses are still included.');
  }
  if (Number.isFinite(st.hitches)) {
    out.push(`${st.hitches} ${st.hitches === 1 ? 'hitch' : 'hitches'}${st.skips ? '' : ', 0 skips'}. Hitches count affected frames once. A long delay can cost several skipped pictures.`);
  }
  if (st.measuresLateStarts || st.webkitBegunLate > 0) {
    out.push(`${plural(st.webkitBegunLate || 0, 'late WebKit start')} beside them, in no count: a frame that began late can still have its picture on the screen in time.`);
  }
  if (!st.frames && !st.skips) out.push(`Sync: nothing has moved yet. Drawn at ${rate}.`);
  else if (!st.skips) out.push(`Sync: ${plural(st.frames, 'frame')} at ${rate}, none skipped${pageTimingOnly(st) ? ' by the page’s count' : ''}.`);
  else {
    const last = st.events[st.events.length - 1];
    const how = last ? `${last.kinds.map((k) => kind[k] || k).join(', ')}${last.cause ? `; ${last.cause}` : ''}` : '';
    out.push(`Sync: ${plural(st.skips, 'skip')} in ${plural(st.frames, 'frame')} at ${rate}${how ? ` (the last: ${how})` : ''}.`);
    if (st.screenSkips > 0) out.push(`${st.screenSkips === st.skips ? (st.skips === 1 ? 'It is' : 'All are') : `${st.screenSkips} of them ${st.screenSkips === 1 ? 'is' : 'are'}`} the screen's own: the page's picture was handed over in time, and the display kept its old one or left it out${underBusyMac(st)}.`);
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
  let s = `The screen: ${hzText(h)} Hz, by the beat of the browser's frame clock`;
  if (p !== h) s += `; the page paces itself by ${hzText(p)} Hz just now.`;
  else s += d > 1 ? `; the page draws every ${nthText(d)} refresh, ${hzText(h / d)} frames a second.` : '.';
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
  let host = null, on = false, k = 0;
  const pool = [];
  function ensure() {
    if (host || !doc.body) return !!host;
    host = doc.createElement('div');
    host.setAttribute('aria-hidden', 'true');
    host.className = 'sync-probe';
    // (turned away from the screen, so never drawn, and no tile is painted for it. The browser still tells when the mark's frame was
    // shown, because the picture changes in that frame: for one in which nothing changes it gives the moment it found that out)
    host.style.cssText = 'position:fixed;left:0;top:0;width:8px;height:8px;overflow:hidden;contain:strict;pointer-events:none;z-index:2147483000;transform:rotateY(180deg);backface-visibility:hidden';
    for (let i = 0; i < 8; i++) {
      const el = doc.createElement('span');
      el.textContent = '.';
      // (one over the other in the flow: a positioned mark is a layer of its own, and with each new one the browser lists the whole page's layers again)
      el.style.cssText = 'display:block;height:6px;margin-bottom:-6px;font:6px/6px ui-monospace,Menlo,monospace';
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
  const hasWin = typeof window === 'object' && window && typeof window.addEventListener === 'function', opts = { capture: true, passive: true };
  if (hasWin) {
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
        for (const type of RESCUE_INPUT_TYPES) window.removeEventListener(type, onInput, opts);
      }
      if (ch) { ch.port1.close(); ch.port2.close(); }
    },
  };
}
