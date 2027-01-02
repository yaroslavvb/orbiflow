// webkit-way.test.js — what the page's meter counts in WebKit, beside a screen that knows: the way of a picture from the page to the glass, as WebKit's own source has it.
//
// "56 fps · 823 hitches": the line at the top of his iPad on the last evening of 2026, in the Waves, in Low Power Mode, with nobody touching it. Of 377 losses that were kept one by one 345 had been handed over before the next refresh, and every
// frame after them had begun on time. His ask of the next day: "look at telemetry and fix so that things are faster, reduce skips".
//
// The way. WebKit's browser process asks the page for a frame at a refresh of the screen. What the page then hands over is shown at the next refresh, if it has come by then. If not, the process lets that refresh go by, and asks for the next frame as
// soon as it comes (RemoteLayerTreeDrawingAreaProxy: canSendDisplayDidRefresh, and CommitDelayState::Delayed). So a hand-over has all of a refresh, a slow one holds up the frame behind it, and a frame that begins on a refresh says that the one before was in
// time. And it goes on its way once the card is through with the canvas: the page's process waits for that, off its main thread, before it sends the frame (RemoteLayerBackingStore, DelegatedContentsFenceFlusher; a trial of 22 Dec 2026 had it so too: src/card-pace.js).
// On a Mac one rule is another: after four late frames the next is asked for while one is still on its way (canSendDisplayDidRefresh, AllowMultipleCommitLayerTreePending). That is not played here.
//
// The class: hand-overs that are slow now and then, always, or by more than a refresh; a card that is slow with one picture, with one of three, with each, evenly and unevenly; something else of the page's that has the thread as a frame is due; a
// drawing longer than a refresh; at 60 Hz (an iPad that saves power) and at 120.

import test from 'node:test';
import assert from 'node:assert/strict';
import { createSyncMonitor } from '../src/vsync.js';
import { formatSkipEventsBatch } from '../src/skip-log-format.js';
import { dice } from '../tools/lib/beats.mjs';

const mostly = (usual, spread, part, lo, hi) => (rnd) => (rnd() < part ? lo + (hi - lo) * rnd() : usual + spread * rnd());

/**
 * `seconds` of a print that goes on by itself on a clock of `hz`, sixty pictures a second. In each frame the page's part of the hand-over takes `hand` ms; the page draws the next picture right after it, `script` ms, and the card takes `card` ms for that, one
 * after another. `other`: how long something else has the thread as the k-th frame is due. -> what the screen lost, in pictures, and what the page says, and to what it lays it.
 */
function play({ hz, seconds = 20, hand = () => 3, script = () => 2, card = () => 5, other = () => 0, seed = 3 }) {
  const P = 1000 / hz, every = Math.round(hz / 60), rnd = dice(seed), m = createSyncMonitor({ targetHz: 60, late: true, maxClockHz: 120, slowScreens: false }), pics = [];
  let arrived = 0, free = 0, cardFree = 0, going = null, through = 0, timers = [], last = 0, from = 0, to = 0;
  const told = new Map(), hear = () => { for (const e of m.stats().events) told.set(e.id, e); };
  const done = (now) => { while (through < pics.length && pics[through].through <= now) through++; return through; }, soon = (at, what) => { if (!timers.some((x) => x[1] === what)) timers.push([at + 2.3, what]); };
  // (the page's looks at its fences: page-meter.js, lookAtCard and watchCard)
  const look = (now) => { if (!m.cardWaits()) return; m.cardThrough('print', done(now), now); if (m.cardWaits() > 1) soon(now, look); }, watch = (now) => { if (m.cardWatched('print', done(now), now)) soon(now, watch); };
  const looksUntil = (until) => { for (let next; (next = timers.sort((a, b) => a[0] - b[0])[0]) && next[0] < until;) { timers.shift(); const at = Math.max(next[0], free); if (at < until) next[1](at); } };
  for (let k = 0; k < seconds * hz;) {
    const ready = Math.max(1000 + k * P, arrived), t = Math.round((Math.max(ready, free) + other(rnd) + 0.1) * 50) / 50, h = hand(rnd);
    looksUntil(t);
    look(t + 0.1);
    m.clock(t);
    // (what of the draw before ran on past the time at which this frame was due, and how late it was in all: loop.js)
    if (last && t - last - P >= 1.5) m.overlap(t, Math.max(0, Math.min(to, t) - Math.max(from, last + P)), 0, t + h - last - P);
    last = t;
    if (pics.length) m.handed(t, h, 0.1);
    free = t + h;
    arrived = going ? Math.max(free, going.through) : free;
    if (going) { going.seen = Math.floor((arrived - 1000) / P) + 1; going = null; }
    if (!pics.length || k - pics[pics.length - 1].k >= every) {
      const s = m.frame('pattern', t, hz, every), sent = free + script(rnd);
      cardFree = Math.max(cardFree, sent) + card(rnd, pics.length);
      from = free; free = to = sent; going = { k, through: cardFree }; pics.push(going);
      m.cardGiven('print', pics.length, sent);
      if (t - m.lostAt() < 4000) soon(sent, watch);
      m.ended(s, sent, null, t, from, sent);
      if (pics.length % 60 === 0) hear();
    }
    k = Math.max(k + 1, Math.floor((arrived - 1000) / P));
  }
  let lost = 0;
  const shown = pics.filter((p) => p.seen).slice(8);
  for (let i = 1; i < shown.length; i++) lost += Math.max(0, shown[i].seen - shown[i - 1].seen - every) / every;
  hear();
  const { lostPictures, hitches, fpsLine } = m.stats(), by = formatSkipEventsBatch([...told.values()], [], '', 0, 0, () => {}).skipBreakdown;
  return { lost, says: lostPictures, hitches, fps: fpsLine, cardLate: m.runStats().cardLate, by };
}
const oneIn = (n, heavy, light = 4) => (rnd, i) => (i % n === 7 % n ? heavy : light);

test('a hand-over that comes before the next refresh has lost nothing: his iPad in Low Power Mode, at rest', () => {
  for (const hand of [mostly(2.5, 1, 0.04, 5, 9), mostly(5, 2, 0), mostly(3, 0.5, 0.04, 9, 15)]) {
    const r = play({ hz: 60, hand });
    assert.deepEqual([r.lost, r.says, r.hitches, r.fps, r.cardLate], [0, 0, 0, 60, 0]);
  }
  assert.deepEqual(Object.values(play({ hz: 120, hand: mostly(5, 2, 0) })).slice(0, 5), [0, 0, 0, 60, 0]);
});

test('what the screen lost is what the page says, whatever held it up', () => {
  const ROWS = {
    'one hand-over in 25 takes 5 to 9 ms': [{ hand: mostly(2.5, 1, 0.04, 5, 9) }, 1, 1.5], 'one in 25 takes 18 to 24': [{ hand: mostly(3, 0.5, 0.04, 18, 24) }, 6, 24], 'the page draws for 20 ms now and then': [{ script: mostly(2, 0, 0.04, 20, 20) }, 1, 12],
    'something else has the thread for 3 to 8 ms in one frame of 20': [{ other: mostly(0, 0, 0.05, 3, 8) }, 1, 10],
    'one picture in 20 is slow on the card': [{ card: (hz) => oneIn(20, hz === 60 ? 40 : 22) }, 3, 3], 'one in three is': [{ card: (hz) => oneIn(3, hz === 60 ? 40 : 22) }, 45, 25],
    'one in 20 takes it longer and is in time': [{ card: (hz) => oneIn(20, hz === 60 ? 22 : 9) }, 0, 0], 'each takes it 14 ms, and 7 at 120 Hz': [{ card: (hz) => () => (hz === 60 ? 14 : 7) }, 0, 0],
    'each takes it 20 ms': [{ card: () => () => 20 }, 12, 12], 'each takes it 15 to 24': [{ card: () => mostly(15, 9, 0) }, 12, 12],
  };
  // (how far the page may be off at 60 Hz and at 120, in pictures of 1,200. At 120 it cannot tell whether a frame that began late lost the picture before it, or only waited for the thread)
  for (const [name, [o, at60, at120]] of Object.entries(ROWS)) for (const [hz, most] of [[60, at60], [120, at120]]) {
    const r = play({ hz, ...o, ...(o.card ? { card: o.card(hz) } : {}) });
    assert.ok(Math.abs(r.says - r.lost) <= most, `${hz} Hz, ${name}: the screen lost ${r.lost.toFixed(1)}, the page says ${r.says.toFixed(1)}`);
    if (!r.lost && most < 1) assert.deepEqual([r.hitches, r.cardLate], [0, 0], `${hz} Hz, ${name}: nothing was lost, and the picture is not made softer for it`);
  }
});

test('and it is laid to what held it up: the page\'s own drawing, the card, or nobody that the page knows', () => {
  // (until Fri 1 Jan 2027 a frame that had waited for the card was nobody's, which is how most of what a slow card costs comes here; and what the card was late with for a drawing of 45 ms was the card's)
  for (const [name, o, want] of [
    ['the page draws for 30 ms now and then', { script: mostly(2, 0, 0.04, 30, 30) }, 'cpuJs'], ['for 45', { script: mostly(2, 0, 0.04, 45, 45) }, 'cpuJs'], ['for 20 each time', { script: () => 20 }, 'cpuJs'],
    ['something else has the thread for 20 to 30 ms in one frame of 20', { other: mostly(0, 0, 0.05, 20, 30) }, 'unknown'],
    ['one picture in 20 is slow on the card', { card: (hz) => oneIn(20, hz === 60 ? 40 : 22) }, 'gpuBackpressure'], ['one in three is', { card: (hz) => oneIn(3, hz === 60 ? 40 : 22) }, 'gpuBackpressure'], ['each takes it 20 ms', { card: () => () => 20 }, 'gpuBackpressure'],
  ]) for (const hz of [60, 120]) {
    const { by } = play({ hz, ...o, ...(o.card ? { card: o.card(hz) } : {}) }), all = Object.values(by).reduce((sum, n) => sum + n, 0);
    assert.ok(all > 30 && by[want] >= 0.95 * all, `${hz} Hz, ${name}: ${JSON.stringify(by)}`);
  }
});

test('beside a slow card the page\'s script is called what held a picture only where it held it for longer than the card did', () => {
  // (each picture takes the card 20 ms, or 4, beside a script of 2 to 12 ms and of 22. Until Sat 2 Jan 2027 every loss was the script's from 8 ms of it on, held or not: 563 of 567 beside one of 8.5 ms at 120 Hz, where that script loses nothing with a card of 4 ms)
  for (const hz of [60, 120]) for (const ms of [2, 5, 7, 8.5, 10, 12, 22]) {
    const [slow, fast] = [20, 4].map((card) => { const { by, says } = play({ hz, script: () => ms, card: () => card }); return { by, all: Object.values(by).reduce((sum, n) => sum + n, 0), says }; });
    if (ms <= 12) assert.ok(slow.all > 150 && slow.by.gpuBackpressure >= 0.99 * slow.all, `${hz} Hz, ${ms} ms of script beside a card of 20: ${JSON.stringify(slow.by)}`);
    if (fast.says > 0) assert.ok(fast.by.cpuJs >= 0.99 * fast.all, `${hz} Hz, ${ms} ms beside a card of 4: ${JSON.stringify(fast.by)}`);
    assert.equal(fast.says > 0, hz === 120 ? ms >= 10 : ms >= 22, `${hz} Hz, ${ms} ms beside a card of 4: ${fast.says} lost`);
  }
  // (and where the hand-over tells of it, and not the clock: the card is through just before the next refresh, and the frame that waited for that has too little time left)
  for (const [hz, ms, n, card] of [[120, 5, 20, 16], [60, 10, 2, 24]]) {
    const { by } = play({ hz, script: () => ms, card: oneIn(n, card) }), all = Object.values(by).reduce((sum, k) => sum + k, 0);
    assert.ok(all > 15 && by.gpuBackpressure >= 0.99 * all, `${hz} Hz, ${ms} ms of script, one picture in ${n} takes the card ${card}: ${JSON.stringify(by)}`);
  }
});

test('a card that is over its time with some of its pictures is told of each time, however near the others come to theirs, and so is the governor', () => {
  // (found by a reader of the change of that day: the growth of a lag that counts had gone from 6.25 ms to 12.5 at 60 Hz. The card is given each picture so long after its frame as the hand-over and the script take, and the looks between two frames see
  // nothing of it meanwhile. Each of these rows loses a third, a seventh or a twelfth of its pictures, and the page said 0, 0, 86, 0 and 0. Where the heavy picture is through 1 to 3 ms before its refresh it said 362 to 368 of 1,200: the next frame sees that
  // one through, at its own refresh, and by that look it was 33.4 ms late)
  const light = (n, usual, heavy) => (rnd, i) => (i % n ? usual : heavy), at = (ms) => ({ hand: () => ms / 2, script: () => ms / 2 });
  for (const [name, o, most] of [['9, 9 and 30 ms', { script: () => 4, card: light(3, 9, 30) }, 45], ['8, 8 and 26 ms, given at 10', { ...at(10), card: light(3, 8, 26) }, 6], ['8, 8 and 30 ms, given at 10', { ...at(10), card: light(3, 8, 30) }, 20],
    ['9, 9 and 31 ms, given at 4', { ...at(4), card: light(3, 9, 31) }, 45],
    ['11 ms, one in seven 28, given at 9', { ...at(9), card: light(7, 11, 28) }, 6], ['13 ms, one in twelve 30, given at 9', { ...at(9), card: light(12, 13, 30) }, 6]]) {
    const r = play({ hz: 60, ...o });
    assert.ok(r.lost > 90 && Math.abs(r.says - r.lost) <= most, `${name}: the screen lost ${r.lost}, the page says ${r.says}`);
    assert.ok(r.cardLate >= 0.45 * r.lost, `${name}: late ${r.cardLate} times for the governor, with ${r.lost} lost`);
  }
  // and where the heavy one is through before its refresh nothing is, by a growth as large
  for (const [name, o] of [...[22, 24, 26, 27, 28].map((ms) => [`9, 9 and ${ms} ms, given at 4`, { ...at(4), card: light(3, 9, ms) }]), ['9, 9 and 24 ms', { script: () => 4, card: light(3, 9, 24) }], ['8, 8 and 20 ms, given at 10', { ...at(10), card: light(3, 8, 20) }], ['11 ms, one in seven 21, given at 9', { ...at(9), card: light(7, 11, 21) }]]) {
    const r = play({ hz: 60, ...o });
    assert.deepEqual([r.lost, r.says, r.hitches, r.cardLate], [0, 0, 0, 0], name);
  }
});
