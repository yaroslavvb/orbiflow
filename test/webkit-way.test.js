// webkit-way.test.js — what the page's meter counts in WebKit, beside a screen that knows: the way of a picture from the page to the glass, as WebKit's own source has it.
//
// "56 fps · 823 hitches": the line at the top of his iPad on the last evening of 2026, in the Waves, in Low Power Mode, with nobody touching it. Of 377 losses that were kept one by one 345 had been handed over before the next refresh, and every
// frame after them had begun on time. His ask of the next day: "look at telemetry and fix so that things are faster, reduce skips".
//
// The way. WebKit's browser process asks the page for a frame at a refresh of the screen. What the page then hands over is shown at the next refresh, if it has come by then. If not, the process lets that refresh go by, and asks for the next frame as
// soon as it comes (RemoteLayerTreeDrawingAreaProxy: canSendDisplayDidRefresh, and CommitDelayState::Delayed). So a hand-over has all of a refresh, a slow one holds up the frame behind it, and a frame that begins on a refresh says that the one before was in
// time. What is not in that source, and taken here from a trial of 22 Dec 2026 (src/card-pace.js): that it waits for the card to be through with a canvas before it takes it over.
//
// The class: hand-overs that are slow now and then, always, or by more than a refresh; a card that is slow with one picture, with one of three, with each, evenly and unevenly; something else of the page's that has the thread as a frame is due; a
// drawing longer than a refresh; at 60 Hz (an iPad that saves power) and at 120.

import test from 'node:test';
import assert from 'node:assert/strict';
import { createSyncMonitor } from '../src/vsync.js';
import { dice } from '../tools/lib/beats.mjs';

const mostly = (usual, spread, part, lo, hi) => (rnd) => (rnd() < part ? lo + (hi - lo) * rnd() : usual + spread * rnd());

/**
 * `seconds` of a print that goes on by itself on a clock of `hz`, sixty pictures a second. In each frame the page's part of the hand-over takes `hand` ms; the page draws the next picture right after it, `script` ms, and the card takes `card` ms for that, one
 * after another. `other`: how long something else has the thread as the k-th frame is due. -> what the screen lost, in pictures, and what the page says.
 */
function play({ hz, seconds = 20, hand = () => 3, script = () => 2, card = () => 5, other = () => 0, seed = 3 }) {
  const P = 1000 / hz, every = Math.round(hz / 60), rnd = dice(seed), m = createSyncMonitor({ targetHz: 60, late: true, maxClockHz: 120, slowScreens: false }), pics = [];
  let arrived = 0, free = 0, cardFree = 0, going = null, through = 0, timers = [];
  const done = (now) => { while (through < pics.length && pics[through].through <= now) through++; return through; }, soon = (at, what) => { if (!timers.some((x) => x[1] === what)) timers.push([at + 2.3, what]); };
  // (the page's looks at its fences: page-meter.js, lookAtCard and watchCard)
  const look = (now) => { if (!m.cardWaits()) return; m.cardThrough('print', done(now), now); if (m.cardWaits() > 1) soon(now, look); }, watch = (now) => { if (m.cardWatched('print', done(now), now)) soon(now, watch); };
  const looksUntil = (until) => { for (let next; (next = timers.sort((a, b) => a[0] - b[0])[0]) && next[0] < until;) { timers.shift(); const at = Math.max(next[0], free); if (at < until) next[1](at); } };
  for (let k = 0; k < seconds * hz;) {
    const ready = Math.max(1000 + k * P, arrived), t = Math.round((Math.max(ready, free) + other(rnd) + 0.1) * 50) / 50, h = hand(rnd);
    looksUntil(t);
    look(t + 0.1);
    m.clock(t);
    if (pics.length) m.handed(t, h, 0.1);
    free = t + h;
    arrived = going ? Math.max(free, going.through) : free;
    if (going) { going.seen = Math.floor((arrived - 1000) / P) + 1; going = null; }
    if (!pics.length || k - pics[pics.length - 1].k >= every) {
      const s = m.frame('pattern', t, hz, every), sent = free + script(rnd);
      cardFree = Math.max(cardFree, sent) + card(rnd, pics.length);
      free = sent; going = { k, through: cardFree }; pics.push(going);
      m.cardGiven('print', pics.length, sent);
      if (t - m.lostAt() < 4000) soon(sent, watch);
      m.ended(s, sent);
    }
    k = Math.max(k + 1, Math.floor((arrived - 1000) / P));
  }
  let lost = 0;
  const shown = pics.filter((p) => p.seen).slice(8);
  for (let i = 1; i < shown.length; i++) lost += Math.max(0, shown[i].seen - shown[i - 1].seen - every) / every;
  const { lostPictures, hitches, fpsLine } = m.stats();
  return { lost, says: lostPictures, hitches, fps: fpsLine, cardLate: m.runStats().cardLate };
}
const oneIn = (n, heavy, light = 4) => (rnd, i) => (i % n === 7 % n ? heavy : light);

test('a hand-over that comes before the next refresh has lost nothing: his iPad in Low Power Mode, at rest', () => {
  for (const hand of [mostly(2.5, 1, 0.04, 5, 9), mostly(5, 2, 0), mostly(3, 0.5, 0.04, 9, 15)]) {
    const r = play({ hz: 60, hand });
    assert.deepEqual([r.lost, r.says, r.hitches, r.fps, r.cardLate], [0, 0, 0, 60, 0]);
  }
  assert.deepEqual(Object.values(play({ hz: 120, hand: mostly(5, 2, 0) })), [0, 0, 0, 60, 0]);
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
