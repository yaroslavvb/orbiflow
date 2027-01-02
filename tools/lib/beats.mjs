// beats.mjs — the frames a browser asks a page for, with the times each engine gives them, and what the page's own pacer
// makes of them: how many pictures a second, and how long each stood on the screen.
//
// Why: his iPad, Sat 12 Dec 2026, 08:30: "It's jerky. It's like showing at 50-45 frames per second on my Chrome iPad". Part
// of what was missing there the page had let go by itself, with no work late: the pacer (src/vendor/motion/motion-60hz.js,
// src/loop.js) refused a frame that was on time because WebKit had begun the one before it late. No headless browser shows
// that, for Chrome gives a frame its refresh's time. So here is the screen, the engine and the page's main thread, in
// numbers, and the real pacer runs on them. tools/pacer-beats.mjs prints the table, test/pacer-beats.test.js holds it.

import { pictureEvery } from '../../src/vendor/motion/motion-60hz.js';

const SIXTIETH = 1000 / 60;
// Chrome shows a picture a refresh later when it is handed over more than this after the time of the frame that takes it
// (measured beside a recording of the screen on Thu 3 Dec 2026, and the meter's own limit: src/skip-account.js,
// LATE_SHARE). In WebKit a frame's time is when it began, and what comes in before the next refresh is shown at it: its own
// source has no other limit (src/vsync.js, inTimeMs), and by recordings of his iPad's screen there is none (mini/timing.js).
const CHROME_DEADLINE = 0.32 * SIXTIETH;
const LEAST_COMMIT = 0.6;      // ms: what the handing over takes at the least

/** The same numbers each time: a small random generator, 0 to 1. */
export function dice(seed) {
  let s = seed >>> 0;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
}

/**
 * The refreshes of a screen: `clock` is a list of runs [hz, how many, { shift, lose, rest, finger }]. shift: the run begins so
 * many ms off the rhythm of the one before; lose: its first so many refreshes pass with no frame asked for; rest: so many
 * refreshes go by before it with nothing moving, and it begins a motion of its own; finger: the page hears of one that comes
 * down before the first frame of the run ('down'), of one that lifts before its last ('up'), or of both (true).
 */
export function refreshes(clock, t = 2000) {
  const out = [];
  for (const [hz, n, { shift = 0, lose = 0, rest = 0, finger = false } = {}] of clock) {
    const P = 1000 / hz, heard = [finger && finger !== 'up' ? lose : null, finger && finger !== 'down' ? n - 1 : null];
    t += shift;
    for (let k = -rest; k < n; k++) { t += P; out.push({ r: t, hz, P, lost: k < lose, begins: rest > 0 && k === lose, finger: heard.includes(k) }); }
  }
  return out;
}

/** Runs of `clock` with one refresh in `n` lost by the browser. */
export const losing = (clock, n) => clock.flatMap(([hz, beats, o]) => Array.from({ length: Math.ceil(beats / n) }, (_, i) => [hz, Math.min(n, beats - i * n), i ? { lose: 1 } : o]));

/**
 * The page on that screen.
 *   webkit   a frame's time is the moment the browser began with it (and the next one waits until this one's layers have
 *            come in); else it is the time of its refresh, however late it was begun
 *   late     (rnd, k, i) -> ms after its refresh that the browser begins with the k-th frame, the i-th of its motion
 *   round    the step of the clock the page reads, ms
 *   work     (rnd, i) -> ms the main thread takes for the i-th picture
 *   loose    the drawings are longer than a refresh: each frame begins when the last picture is done, on no refresh, and
 *            motion is held to the frames' own times
 *   commit   ms from a frame's beginning until the browser has what was drawn: a number, or (rnd, i) -> ms
 *   mon      a monitor (src/vsync.js) to be told what the page tells it
 *   told     the pacer is told of each frame which refresh it is of: knowing() wants it
 * A picture is drawn right after its frame and handed over in the next one (src/ahead.js), `commit` ms after that began. (Until Fri 1 Jan 2027
 * that took .6 ms in every row: his iPad in Low Power Mode takes 2.5 to 3.5, and 5 to 9 in one picture of twenty-five, and nobody had asked the meter about those.)
 */
export function drive(pacer, { clock, webkit = false, late = () => 0, round = 0, work = () => 0, loose = false, commit = LEAST_COMMIT, seed = 7, policy = 'catch', mon = null, told = false, native = false }) {
  const rnd = dice(seed), all = refreshes(clock), at = (x) => (round > 0 ? Math.round(x / round) * round : x);
  if (!told) {
    // (the page's probe of its first frames)
    for (let k = 0; k < 40; k++) pacer.observeTs(at(1000 + k * all[0].P));
    pacer.resetCadence();
  }
  const pics = [];
  let free = 0, go = 0, swings = 0, every = 0, drawn = null, first = false;
  for (let k = 0, beat = 0, i = 0; k < all.length;) {
    if (all[k].lost) { k++; continue; }
    if (all[k].begins) { i = 0; first = true; drawn = null; if (!told) pacer.resetCadence(); if (mon) mon.rest(); }
    const ready = Math.max(all[k].r, webkit ? go : 0), begin = Math.max(ready + late(rnd, beat++, i++), free);
    // (the refresh it is asked for at, and the one it begins in. A frame that had to wait: in WebKit the refreshes before its
    // go-ahead are gone, in Chrome those before it began)
    const upTo = (i, ms) => { while (i + 1 < all.length && all[i + 1].r <= ms + 1e-6) i++; return i; };
    const asked = webkit ? upTo(k, ready) : k, seat = upTo(k, begin), next = (webkit ? asked : seat) + 1;
    const t = at(webkit ? begin : all[k].r), handed = begin + (typeof commit === 'function' ? commit(rnd, i) : commit), P = all[seat].P;
    if (drawn) {
      // (when the picture is seen that this frame takes over: from the refresh its own frame was for, and later by the
      // refreshes that went by while this one waited for the page, and in WebKit by those while it was handed over for longer than that takes)
      drawn.seen = drawn.r + (webkit ? all[seat].r - all[asked].r + all[upTo(seat, handed)].r - all[upTo(seat, begin + LEAST_COMMIT)].r : Math.max(0, Math.ceil((handed - t - CHROME_DEADLINE) / P - 1e-9)) * P);
      pics.push(drawn);
      drawn = null;
    }
    k = next;
    if (mon) { mon.clock(t, 0); mon.handed(t, handed - t); }
    if (all[seat].finger && !told) pacer.fingerTurned?.();
    const p = told ? pacer.step(all[seat].r) : pacer.step(t, { policy });
    if (!told) { const d = pacer.div(); if (every && d !== every) swings++; every = d; }
    go = handed + 0.2;
    free = handed + 0.1;
    if (p.draw) {
      drawn = { t, seat, r: all[seat].r, hz: all[seat].hz, P, step: p.stepSec * 1000, first, on: loose ? t : all[seat].r };
      first = false;
      free += work(rnd, pics.length);
      if (mon) { const s = pacer.snapshot(); mon.ended(mon.frame('pattern', t, s.hz, s.div), free); }
    }
  }
  return judge(pics, { swings, native, unit: Math.min(...all.map((b) => b.P)) });
}

/** The time a picture has on a screen of `hz` (src/vsync.js, bestMs): the refreshes that the pacer takes for one, on a screen of 90, 100 or 165 Hz more than a sixtieth of a second. */
export const pictureTime = (hz, native = false) => (native ? 1 : pictureEvery(hz)) * (1000 / hz);

/**
 * What stood on the screen. fps: pictures a second; by: how many stood for 0 (never seen), 1, 2, 3, 4, 5 and more of its
 * (fastest) refreshes; lost: pictures' times in which the old one stayed though a new one was due; steps: pictures that
 * moved on by another time than had gone by since the one before; nearest: the least time between two pictures by the page's clock;
 * soon: how many came under 13 ms after the one before;
 * swings: how often the pacer changed how many refreshes it takes for a picture's. The rests between two motions are in none
 * of them, the first pictures of a motion are, and only the very first six of all are left out.
 */
function judge(pics, { swings, native, unit }, skip = 6) {
  const by = [0, 0, 0, 0, 0, 0];
  let nearest = Infinity, soon = 0, steps = 0, lost = 0, moved = 0, n = 0, time = 0, went = 0;
  for (let i = skip + 1; i < pics.length; i++) {
    const a = pics[i - 1], b = pics[i], stood = b.seen - a.seen, own = pictureTime(b.hz, native);
    if (b.first) continue;
    by[Math.max(0, Math.min(5, Math.round(stood / unit)))]++;
    if (stood > 1.01 * own) lost += (stood - own) / own;
    nearest = Math.min(nearest, b.t - a.t);
    if (b.t - a.t < 13) soon++;
    if (Math.abs(b.step - (b.on - a.on)) > 0.4 * b.P) steps++;
    moved += b.step; time += stood; went += b.on - a.on;
    n++;
  }
  return { pictures: n - by[0], fps: (1000 * (n - by[0])) / time, by, lost, steps, speed: moved / went, nearest, soon, swings };
}

/** A pacer that is told of every frame which refresh it began in: the first a picture's time after the last picture's. What none can do better. */
export function knowing() {
  let last = 0;
  return { step(r) { const draw = r - last >= 13, stepSec = last ? (r - last) / 1000 : 1 / 60; if (draw) last = r; return { draw, stepSec }; } };
}

// ---- the clocks -------------------------------------------------------------------------------------------------------
const SECS = 20;
export const steady = (hz) => [[hz, Math.round(SECS * hz)]];
/** One frame in `n` begins `ms` late (n odd: at 60 on 120 Hz it falls on drawn beats and empty ones by turns). */
export const oneIn = (n, ms) => (rnd, k) => (k % n === n - 1 ? ms : 0);
export const upTo = (ms) => (rnd) => ms * rnd();
/** A part of the frames late by `lo` to `hi` ms, the rest within half a millisecond. */
export const some = (part, lo, hi) => (rnd) => (rnd() < part ? lo + (hi - lo) * rnd() : 0.5 * rnd());
/** Most of them `a` to `b` ms, and a `part` of them `lo` to `hi`. */
const most = (a, b, part = 0, lo = 0, hi = 0) => (rnd) => (rnd() < part ? lo + (hi - lo) * rnd() : a + (b - a) * rnd());
const laterAndLater = (by, top) => (rnd, k) => (k % Math.ceil(top / by)) * by;
const tenIn = (n, ms) => (rnd, k) => (k % n >= n - 10 ? ms : 0);
const longOne = (n, ms) => (rnd, i) => (i % n === n - 1 ? ms : 4);
const bursts = (f) => Array.from({ length: 12 }, (_, i) => f(i)).flat();
/** Forty motions of half a second, each after a rest of 0.6 to 1.1 s. */
const motions = (hz) => Array.from({ length: 40 }, (_, i) => [hz, hz / 2, { rest: Math.round(hz * (0.6 + 0.0125 * i)) }]);
const webkit = (hz, o) => ({ clock: steady(hz), webkit: true, round: 0.02, late: upTo(0.5), ...o });
/** Twelve bursts in a browser whose clock a finger turns. */
const android = (name, f, o) => ['Android', name, { android: true, clock: bursts(f), ...o }];

/** Every clock of the table: [group, name, what drive() is given]. */
export const CLOCKS = [
  ...[48, 50, 59.94, 60, 72, 75, 90, 100, 120, 144, 165, 180, 200, 240].map((hz) => ['Chrome', `${hz} Hz`, { clock: steady(hz) }]),
  ...[60, 120].flatMap((hz) => [
    ['Chrome', `${hz} Hz, each drawing 13 ms`, { clock: steady(hz), work: () => 13 }],
    ['Chrome', `${hz} Hz, one drawing in 30 of 20 ms`, { clock: steady(hz), work: longOne(30, 20) }],
    ['Chrome', `${hz} Hz, one drawing in 30 of 26 ms`, { clock: steady(hz), work: longOne(30, 26) }],
    ['Chrome', `${hz} Hz, one refresh in 50 lost`, { clock: losing(steady(hz), 50) }],
    ['Chrome', `${hz} Hz, its clock in steps of 4 ms`, { clock: steady(hz), round: 4 }],
    ['Chrome', `${hz} Hz, its clock in whole ms`, { clock: steady(hz), round: 1 }],
  ]),
  ...[60, 120].flatMap((hz) => [
    ['WebKit', `${hz} Hz, begun on time`, webkit(hz, {})],
    ['WebKit', `${hz} Hz, one in 31 begun 3.5 ms late`, webkit(hz, { late: oneIn(31, 3.5) })],
    ['WebKit', `${hz} Hz, one in 31 begun 4 ms late`, webkit(hz, { late: oneIn(31, 4) })],
    ['WebKit', `${hz} Hz, one in 31 begun 7 ms late`, webkit(hz, { late: oneIn(31, 7) })],
    ['WebKit', `${hz} Hz, one in 20 begun 2 to 7 ms late`, webkit(hz, { late: some(0.05, 2, 7) })],
    ['WebKit', `${hz} Hz, 0 to 2 ms late`, webkit(hz, { late: upTo(2) })],
    ['WebKit', `${hz} Hz, 0 to 5 ms late`, webkit(hz, { late: upTo(5) })],
    ['WebKit', `${hz} Hz, each 0.7 ms later, up to 6.3`, webkit(hz, { late: laterAndLater(0.7, 7) })],
    ['WebKit', `${hz} Hz, ten on end in 40 begun 5 ms late`, webkit(hz, { late: tenIn(40, 5) })],
    ['WebKit', `${hz} Hz, 0 to 4 ms late, its clock in whole ms`, webkit(hz, { late: upTo(4), round: 1 })],
    ['WebKit', `${hz} Hz, each drawing 10 ms`, webkit(hz, { work: () => 10 })],
    ['WebKit', `${hz} Hz, each drawing 13 ms`, webkit(hz, { work: () => 13 })],
    ['WebKit', `${hz} Hz, drawings of 4 to 14 ms`, webkit(hz, { work: (rnd) => 4 + 10 * rnd() })],
    ['WebKit', `${hz} Hz, one drawing in 30 of 20 ms`, webkit(hz, { work: longOne(30, 20) })],
    ['WebKit', `${hz} Hz, one drawing in 30 of ${hz === 60 ? 35 : 30} ms`, webkit(hz, { work: longOne(30, hz === 60 ? 35 : 30) })],
    ['WebKit', `${hz} Hz, handed over in 2.5 to 3.5 ms and one in 25 in 5 to 9 (his iPad in Low Power Mode)`, webkit(hz, { commit: most(2.5, 3.5, 0.04, 5, 9) })],
    ['WebKit', `${hz} Hz, handed over in 5 to 7 ms`, webkit(hz, { commit: most(5, 7) })],
    ['WebKit', `${hz} Hz, 0 to 5 ms late and one refresh in 50 lost`, webkit(hz, { clock: losing(steady(hz), 50), late: upTo(5) })],
    ['WebKit', `${hz} Hz, 40 motions, the first frame of each 3 to 7 ms late`, webkit(hz, { clock: motions(hz), late: (rnd, k, i) => (i ? 0.5 * rnd() : 3 + 4 * rnd()) })],
    ['WebKit', `${hz} Hz, 40 motions, their first three 0 to 6 ms late`, webkit(hz, { clock: motions(hz), late: (rnd, k, i) => (i > 2 ? 0.5 : 6) * rnd() })],
  ]),
  // (his scroll of Sat 12 Dec 2026, 08:30, on the record: 842 pictures in 14.7 s and 956 in 17.2, the middle one 16.7 ms after the one before,
  // one in twenty 22.7 to 23.4 ms and more, one in a hundred 23.7 to 26.6, one in fifty over 23.3. The old rule makes of this clock 57.4 a
  // second: 16.8, 21.9 and 24.5 ms, and one in fifty over 23.3)
  ['WebKit', '120 Hz, one in 4 begun 2 to 6 ms late, the others 0 to 1 (his iPad, 08:30)', webkit(120, { late: (rnd) => (rnd() < 0.25 ? 2 + 4 * rnd() : rnd()) })],
  ['WebKit', '60 Hz, each drawing 18 ms', webkit(60, { work: () => 18, loose: true })],
  ['WebKit', '60 Hz, drawings of 16 to 21 ms (his Clocks under a finger)', webkit(60, { work: (rnd) => 16 + 5 * rnd(), loose: true })],
  android('60 to 120 Hz under a finger, and back', (i) => [[60, 40], [120, 48 + (i % 2), { finger: true }]]),
  android('the same, the first fast beat lost', () => [[60, 40], [120, 48, { lose: 1, finger: true }]]),
  android('the same, the second fast beat lost', () => [[60, 40], [120, 1, { finger: 'down' }], [120, 48, { lose: 1, finger: 'up' }]]),
  android('the same, the rhythm 3 ms sooner at each change', () => [[60, 40, { shift: -3 }], [120, 49, { shift: -3, finger: true }]]),
  android('the same, 3 ms later at each change', () => [[60, 40, { shift: 3 }], [120, 48, { shift: 3, finger: true }]]),
  android('the same, its clock in steps of 4 ms', (i) => [[60, 40], [120, 48 + (i % 2), { finger: true }]], { round: 4 }),
  android('the same, and the page is told of no finger', (i) => [[60, 40], [120, 48 + (i % 2)]]),
  android('60 to 90 Hz under a finger, and back', () => [[60, 40], [90, 45, { finger: true }]]),
  android('90 Hz all the time, and a finger', () => [[90, 75, { finger: true }]]),
  // (a frame at once with the finger that comes down, and one with the finger that lifts. tools/lib/phone-clock.mjs has the page's whole loop under both)
  android('60 Hz, and a key pressed', () => [[60, 40], [120, 1, { finger: 'down' }], [60, 5], [120, 1, { finger: 'down' }]]),
];

/** The clock's highest rate that a page is told of: an iPad never beats faster than 120 (src/vsync.js, defaultMaxClockHz). */
export const capOf = (o) => (o.webkit ? 120 : Infinity);
