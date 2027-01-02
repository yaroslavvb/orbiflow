// skip-account.js — one account behind two numbers of the top line: the frames a second and the skips.
//
// His notes: "if there's no skips at 60 frames per second, it should show at 60 frames per second" (Thu 3 Dec 2026,
// 22:23); "If it's 59 frames per second, then every [second] I expect a skip" (Fri 11 Dec 2026, 21:52); "It's showing
// 53 frames per second, but nothing is skipping, so I think the telemetry is wrong" (22:04 that night). Until then the
// rate was the frame clock's over the last 60 intervals, and a skip was a run of late frames, each 23.3 ms or longer
// and within four frames of the next: pictures that stood 25 ms one after another made one skip in five, the 22 to 23 ms
// of his iPad's made none, and a picture handed over late made a skip that the rate knew nothing of.
//
// WHAT A SKIP IS, in refreshes of the screen. While something moves the page owes the screen a new picture at every
// refresh of a 60 Hz screen and at every second refresh of a 120 Hz one (in the native rate, at every refresh). A
// refresh at which a picture was due and the old one stayed is a LOST refresh. One picture's time of lost refreshes is
// one SKIP: one refresh at 60 Hz, two at 120 Hz. A skip that has begun is a skip: one lost refresh of 120 Hz (a picture
// that stood for three, 25 ms) counts as one, and the next one lost within a second fills it up. The rate is what is
// left: 60 less what was lost in the last second. So 59 is one skip in that second, 53 is seven, and 60 is none.
// (A screen that cannot show sixty a second is owed what the pacer can give it: a picture at every second refresh of 90
// and 100 Hz, at each one of 48 and 50, and at each of the thirty that a browser gives a page on a phone that saves its
// battery. The rate there is 45, 50, 48 or 30 less what was lost. clock-rate.js says how such a screen is known.)
//
// What is not lost: a frame drawn early at 120 Hz that keeps to the 16.7 ms of the 60 Hz grid ("It's fine to not report
// skipping, which would not be reported if I actually ran at 60 Hz", Wed 9 Dec 2026, 10:13); a refresh at which nothing
// had moved; a rest; and the jitter of the clock (in WebKit a frame's time is when the browser began with it, some
// milliseconds after the refresh). The first frames of a motion are in neither number (vsync.js, GRACE_FRAMES).
//
// This file is the arithmetic. vsync.js has the witnesses (the frame clock, the handover, the browser's own times, the
// GPU, the hand) and says which of them counts.

import { SIXTIETH } from './meter-words.js';

const WINDOW_MS = 1000;
const LATE_SHARE = 0.32;             // a picture may come this share of its time late and still be in time (the handover's share too)
const FOLLOW = 0.3;                  // how fast the grid follows the clock's phase
const RATE_SLACK = 0.01;             // a screen's own rate is within a hundredth of the rate the page has for it (59.94 for 60)
const SHORTEST_MS = 13;              // the pacer draws no two pictures closer than this, so a picture's time is no shorter
const NEAR = 4;                      // frames: a witness that cannot time a loss speaks of the one timed this near to it
const STEADY = 30;                   // pictures, half a second: a load that goes on has had losses of its own timed this near
const EPS = 1e-3;

export function createSkipAccount({ ring = 512 } = {}) {
  const at = new Float64Array(ring), lost = new Float64Array(ring);   // of each picture: its time, and the pictures' times lost before it
  const gap = new Float64Array(ring), late = new Float64Array(ring);  // how long after the one before it came, on the grid; how late it was handed over
  const till = new Float64Array(ring);                                // when what was lost there was over: its time, or the end of a late handover
  let T = SIXTIETH, place = SIXTIETH, q = SIXTIETH / 2, slack = LATE_SHARE * SIXTIETH, coarse = 0, inStep = true;
  let last = -1, gridT = 0, drift = 0, stillT = 0, nextT = 0, nextLate = 0;
  let skips = 0, places = 0, room = 0, openedAt = -Infinity, toldLeft = 0, toldTo = -1, timedAt = -Infinity, loadAt = -Infinity;
  const stood = new Float64Array(5);                                  // pictures by the refreshes they stood: 0 (never on the screen), 1, 2, 3, 4 and more
  let movedMs = 0;
  const has = (s) => s >= 0 && s <= last && s > last - ring;

  /**
   * The screen and the pacer: `T1` the refresh in ms, `div` every how-manyth of them is drawn, `floorMs` the sixtieth of
   * a second of the page's own rate (0: native), `coarseMs` how coarse the clock itself is.
   * A 60 Hz clock is cut in halves: a phone's browser runs at 60 on a panel of 120 Hz, and an iPad's too, where a picture
   * can be late by 8.3 ms. (Where the clock is the screen's own, the halves never come.)
   */
  function pace(T1, div, floorMs = 0, coarseMs = 0) {
    T = T1 > 0 ? T1 : SIXTIETH;
    const drawn = Math.max(1, div || 1) * T;
    place = floorMs > 0 && (drawn < SHORTEST_MS || drawn > floorMs) ? Math.max(floorMs, Math.min(T, drawn)) : drawn;
    q = T > 15 ? T / 2 : T;
    coarse = coarseMs;
    slack = Math.min(Math.max(LATE_SHARE * place, 0.5 * q), 2 * LATE_SHARE * q) + coarseMs;
    inStep = Math.abs(place / q - Math.round(place / q)) < 0.01;
  }

  /** The steps of the screen's grid from its last point to `t`. A picture that comes a little early is in its own step still. */
  function stepsTo(t) {
    const dt = t - gridT;
    if (inStep && dt < place && place - dt <= slack) return Math.round(place / q);
    return Math.max(0, Math.floor((dt - slack) / q) + 1);
  }

  /**
   * On to `t`; says how many steps that was. The grid follows the clock's phase by a share, so a clock that jitters
   * loses nothing; and what the grid gives way is kept in `drift`, so that pictures which each come a little late
   * (18.9 ms, one after another, on an iPad whose GPU is full) are lost time all the same.
   */
  function advance(t) {
    const dt = t - gridT;
    let n = stepsTo(t);
    const give = FOLLOW * (dt - n * q), leak = RATE_SLACK * Math.max(0, dt);
    gridT += n * q + give;
    drift = Math.max(-slack, drift + give);
    drift -= Math.max(-leak, Math.min(leak, drift));
    if (drift > slack) { drift -= q; n++; }
    return n;
  }

  /** The screen's refresh is another than was thought: the grid begins again at the picture drawn last. */
  function regrid() { if (last >= 0) gridT = at[last % ring]; drift = 0; }

  /** A picture that begins a stretch of motion: nothing was due before it. */
  function start(s, t) {
    const i = s % ring;
    last = s;
    at[i] = till[i] = t; lost[i] = gap[i] = late[i] = 0;
    gridT = t; drift = 0; stillT = 0; nextT = 0; nextLate = 0; toldLeft = 0;
  }

  /**
   * A refresh at which nothing had moved: the next picture is due one picture's time after it. Kept back until a later
   * one comes, for where two of the page's loops run, one may be still in the very refresh in which the other draws.
   */
  function still(t) {
    if (!(t > stillT) || last < 0) return;
    if (stillT > at[last % ring]) advance(stillT);
    stillT = t;
  }

  /** A picture: how many ms longer than its time the one before it stood, by the clock. */
  function frame(s, t) {
    const i = s % ring, b = last % ring;
    let owed = place;
    if (last >= 0) {
      if (nextLate > 0 && nextT !== t) late[b] = Math.max(late[b], nextLate);      // (handed over late at a refresh in which none was drawn)
      if (stillT > at[b] && stillT < t) advance(stillT); else owed += late[b];
    }
    last = s;
    at[i] = till[i] = t; lost[i] = 0;
    gap[i] = advance(t) * q;
    late[i] = nextT === t ? nextLate : 0;
    stillT = 0; nextT = 0; nextLate = 0;
    return Math.max(0, gap[i] - owed);
  }

  /**
   * The picture drawn last was handed over `lateMs` after the time `t` of the frame that took it: how many ms longer the
   * one before it stands for that. At 120 Hz that frame lies between two pictures; at 60 Hz it is the next picture's own.
   * (Chrome tells a page that was held up for long in this way too: the frame that waited keeps the time it was asked at,
   * so what was lost ends `lateMs` after that time, and the second it is taken from is the one after it.)
   * `limit`: how late it may come and be in time, where the browser has another than Chrome's share of a picture's time (vsync.js, inTimeMs).
   */
  function handed(s, t, lateMs, limit = LATE_SHARE * place + coarse) {
    const over = lateMs - limit;
    if (s !== last || !(over > 0) || stillT > at[s % ring]) return 0;
    const i = s % ring, x = Math.ceil(over / T - EPS) * T;
    till[i] = Math.max(till[i], t + lateMs);
    if (stepsTo(t) * q < place - EPS) {
      const owed = place + (has(s - 1) ? late[(s - 1) % ring] : 0), was = Math.max(0, gap[i] + late[i] - owed);
      late[i] = Math.max(late[i], x);
      return Math.max(0, gap[i] + late[i] - owed) - was;
    }
    const ahead = stepsTo(t) * q - place - late[i], had = nextT === t ? nextLate : 0;
    nextT = t; nextLate = Math.max(had, x);
    return Math.max(0, ahead + nextLate) - Math.max(0, ahead + had);
  }

  /** `ms` of lost time, timed at picture `s`: kept, and counted as skips. Says how many skips that began. */
  function take(s, ms) {
    if (!(ms > EPS) || !has(s)) return 0;
    timedAt = Math.max(timedAt, s);
    return book(s, ms);
  }
  function book(s, ms) {
    let k = ms / place, begun = 0;
    if (toldLeft > 0 && s <= toldTo) { const same = Math.min(toldLeft, k); toldLeft -= same; k -= same; }
    if (!(k > EPS)) return 0;
    lost[s % ring] += k; places += k;
    const t = till[s % ring];
    if (t - openedAt > WINDOW_MS) room = 0;
    while (k > EPS) {
      if (!(room > EPS)) { skips++; begun++; room = 1; openedAt = t; }
      const part = Math.min(room, k);
      room -= part; k -= part;
    }
    return begun;
  }

  /**
   * A witness that says a picture was late and cannot say at which refresh (the GPU over its time, the frame's own work
   * over it, a helper that watches the screen): `ms` of lost time, unless it has been timed near that picture, or is timed
   * there yet. `load`: it speaks of how much there was to do, the GPU's work or the script's. Where that is a little too
   * much in every picture (18 ms, where 16.7 are there) the browser holds its frames back, and the clock times what is
   * lost: one picture in twelve. The word itself comes with each of them, and adds nothing to what is timed. (A load that
   * goes on: the word came for one of the pictures just before too. One long drawing in every thirty is each time a loss.)
   */
  function told(s, ms, load = false) {
    if (!has(s) || !(ms > 0)) return 0;
    if (load) {
      const goesOn = s - loadAt <= NEAR;
      loadAt = s;
      if (goesOn && s - timedAt <= STEADY) return 0;
    }
    let near = 0;
    for (let b = s - NEAR; b <= s + NEAR; b++) if (has(b)) near += lost[b % ring];
    const k = ms / place - near;
    if (!(k > EPS)) return 0;
    toldLeft = 0;
    const begun = book(s, k * place);
    toldLeft = k; toldTo = s + NEAR;
    return begun;
  }

  /** Lost time of a picture that took `ms` to make, where a picture has `place`: whole refreshes, one at the least and no more than its own. */
  const over = (ms) => Math.min(place, Math.max(1, Math.ceil((ms - place) / T - EPS)) * T);
  /** The time between two pictures in whole steps of the grid, less a picture's own. */
  const beyond = (ms) => Math.max(0, (Math.floor((ms - slack) / q) + 1) * q - place);

  /** The pictures' times lost since `t`. (A late handover ends after the time of the next picture, or of the one after that.) */
  function lostSince(t) {
    let k = 0;
    for (let s = last, older = 0; has(s) && older < 4; s--) {
      if (till[s % ring] > t) k += lost[s % ring];
      if (!(at[s % ring] > t)) older++;
    }
    return k;
  }
  /** Frames a second in the second of motion that ends with picture `s`: what the page would draw in it, less what was lost. */
  const fps = (s = last) => (last < 0 ? 0 : Math.max(0, WINDOW_MS / place - lostSince(till[(has(s) ? s : last) % ring] - WINDOW_MS)));
  /** How many pictures that second had. */
  function drawnIn(s = last) {
    let k = 0;
    for (let b = has(s) ? s : last; has(b) && at[b % ring] > at[s % ring] - WINDOW_MS; b--) k++;
    return k;
  }

  /** A picture stood for `ms`: one more in the table of how long they stand, in steps of the grid. */
  function stand(ms) { stood[Math.max(0, Math.min(4, Math.round(ms / q)))]++; movedMs += ms; }

  function reset() {
    skips = 0; places = 0; room = 0; openedAt = -Infinity; toldLeft = 0; toldTo = -1; timedAt = loadAt = -Infinity; movedMs = 0;
    lost.fill(0); stood.fill(0);
  }

  return {
    pace, regrid, start, still, frame, handed, take, told, over, beyond, fps, stand, reset,
    /** How long the picture before `s` stood, by the clock and the handovers. */
    stoodMs: (s) => (has(s) ? Math.max(0, gap[s % ring] + late[s % ring] - (has(s - 1) ? late[(s - 1) % ring] : 0)) : 0),
    lostAt: (s) => (has(s) ? lost[s % ring] * place : 0),
    lostSince: (t) => lostSince(t) * place,
    till: (s) => (has(s) ? till[s % ring] : 0),
    skips: () => skips, places: () => places, place: () => place, full: () => Math.round(100 * WINDOW_MS / place) / 100, step: () => q, drawnIn,
    stood: () => ({ hz: Math.round(1000 / q), by: Array.from(stood), ms: movedMs }),
  };
}

/** The rate as the line writes it, a whole number and never one too many: 59.5 is 59, for a skip has been counted. */
export const wholeRate = (fps) => (fps >= 10 ? Math.floor(fps + 0.02) : fps);

/** Classify a skip/frame-sync witness into its canonical cause (shared by vsync.js and skip-log-format.js). */
export function normalizeCause(ev, _by = '', { waitOnlyClock = false } = {}) {
  if (!ev || typeof ev !== 'object') return 'unknown';
  const kinds = Array.isArray(ev.kinds) ? ev.kinds : null;
  const rawCause = String(ev.cause || ev.why || ev.kind || '').trim();
  const motion = /^((?:wheel|zoom|play|coast)-cadence)\b/.exec(rawCause);
  if (kinds?.length) {
    if (kinds.includes('lost')) return 'shown-lost';
    if (kinds.includes('held')) return 'shown-held';
    if (kinds.includes('gpu')) return 'gpu';
    if (waitOnlyClock && ev.waitOnly) return 'clock';
    if (kinds.includes('work') || kinds.includes('work-overrun')) return 'work-overrun';
    if (kinds.includes('clock')) return 'clock';
    if (kinds.includes('handover')) return 'handover';
    if (kinds.includes('late')) {
      const workMs = Number(ev.workMs), budgetMs = Number(ev.budgetMs ?? ev.want);
      if ((Number.isFinite(workMs) && workMs > 0 && (!(Number.isFinite(budgetMs) && budgetMs > 0) || workMs > budgetMs)) || /frame work took/i.test(rawCause)) return 'work-overrun';
      if ((Number(ev.handedMs) > 0) || (Number(ev.handoverMs) > 0) || /handed over/i.test(rawCause)) return 'handover';
      if (ev._fromClock || (Number(ev.clockMs) > 0 && !kinds.includes('cadence')) || /frame clock|\bclock\b/i.test(rawCause)) return 'clock';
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
  if (Number(ev.gpuMs) > 0 || Number(ev.gpuQueueMs) > 0) return 'gpu';
  const workMs = Number(ev.workMs), budgetMs = Number(ev.budgetMs ?? ev.want);
  if (Number.isFinite(workMs) && workMs > 0 && (!(Number.isFinite(budgetMs) && budgetMs > 0) || workMs > budgetMs)) return 'work-overrun';
  if (Number(ev.handedMs) > 0 || Number(ev.handoverMs) > 0) return 'handover';
  if (Number(ev.clockMs) > 0) return 'clock';
  return 'unknown';
}
