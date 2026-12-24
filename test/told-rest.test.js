// told-rest.test.js: a page at rest owes nobody a picture. A rest that ahead.js tells of, or a loop that stops, ends the
// motion in every number the meter has; and what comes late right after it is late still.
//
// Episode 39294, his phone with Zip it up open, Wed 23 Dec 2026: a flick of the patch had run out by itself, nobody was told,
// and the 700 ms until his next touch were a cold start, a draw gap, the worst picture of the episode and an onset of 683 ms.
//
// The class: the rests between two motions. Swept here: how long (46 ms to a second), the screens of 60 and 120 Hz, drawn
// ahead and inside the call, with the browser's own times and without, and who stops: a loop that draws, one that looks on, a spin
// that ran out, a spin that a finger caught, a hand that let go.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createSyncMonitor } from '../src/vsync.js';
import { createPatchHand } from '../src/zipview-hand.js';
import { onClock, onHandover, setFramesAhead } from '../src/ahead.js';
import { monitorOnBeats, pageOnBeats, steady } from './support/page-on-beats.js';

const T = 1000 / 60;
/** Every number of the monitor that a gap could stand in. */
const counted = (mon) => { const st = mon.stats(); return { skips: st.skips, hitches: st.hitches, runs: mon.runStats().skips, onsets: st.onsetSkips, onsetWorst: st.onsetWorstMs, cold: st.coldStartHitches, freezes: st.freezeStalls }; };
const NONE = { skips: 0, hitches: 0, runs: 0, onsets: 0, onsetWorst: 0, cold: 0, freezes: 0 };

test('a rest that was told is a gap in no number, however long it was, and the motion after it begins anew', () => {
  for (const [hz, div] of [[60, 1], [120, 2]]) for (const direct of [false, true]) for (const trust of [false, true]) for (const slept of [46, 60, 100, 300, 700, 950]) for (const before of [1, 2, 3, 40]) {
    const what = `${slept} ms after ${before} pictures, ${hz} Hz, ${direct ? 'inside the call' : 'ahead'}, ${trust ? 'with' : 'without'} the browser's times`;
    const mon = createSyncMonitor({ targetHz: 60, trust, late: false }), page = monitorOnBeats(mon, { hz, div, direct });
    const beats = (n) => Array.from({ length: n * div }, (_, i) => ({ ms: 1000 / hz, draw: i % div === 0 }));
    page.play([...beats(before), { ms: slept + 3, rested: slept }, ...beats(60).slice(1)]);
    if (trust) for (const [s, at] of mon.trace()) mon.presented(s, at + 30 + (s >= before ? 12 : 0));       // (the first picture after it took 12 ms more to reach the screen, and so did all after)
    assert.deepEqual(counted(mon), NONE, what);
    assert.equal(mon.trace()[before][2], 0, `${what}: nothing was due`);
  }
});

test('a rest that was told in the page: not in the line, the episode, its worst picture or its log', (t) => {
  const page = pageOnBeats(t).play([...steady(60), { ms: 700, rested: 692 }, ...steady(60), { ms: 95, rested: 88 }, ...steady(60)]), ep = page.sent('idle');
  for (const [what, is] of [['skips', 0], ['hitches', 0], ['lostPictures', 0], ['skipRuns', 0], ['onsetSkips', 0], ['slowFrames', 0], ['verySlowFrames', 0], ['stallCount', 0]]) assert.equal(ep[what], is, what);
  assert.ok(ep.intervalWorstMs < 17, `the worst picture took ${ep.intervalWorstMs} ms`);
  assert.deepEqual((ep.anomalies || []).map((a) => a.kind), []);
});

test('what is late after a rest is late: the second picture as an onset, the fifth as a loss', (t) => {
  const page = pageOnBeats(t).play([...steady(60), { ms: 700, rested: 692 }, 6 * T, ...steady(60), { ms: 300, rested: 290 }, ...steady(3), 6 * T, ...steady(60)]), ep = page.sent('idle');
  assert.deepEqual([ep.onsetSkips, Math.round(ep.onsetWorstMs), ep.skips], [1, 83, 5]);
  assert.ok(Math.abs(ep.intervalWorstMs - 6 * T) < 0.1);
});

test('a picture that a hand draws at its own event ends the rest: the one after it follows it', (t) => {
  // (the scrubber of the Unfold draws in the event, and asks for a beat after that: the rest is told with that beat, when the
  // picture after the rest stands already)
  const page = pageOnBeats(t).play([...steady(40).map((ms) => ({ ms, stream: 'surface' })), { ms: T, rest: true, draw: false }]);
  page.byHand(2000).play([{ ms: 2120, rested: 1998, stream: 'surface' }, ...steady(40).map((ms) => ({ ms, stream: 'surface' }))]);
  const ep = page.sent('idle');
  assert.equal(ep.onsetSkips, 1, 'the page was stuck for 120 ms after it');
  assert.ok(ep.onsetWorstMs > 100 && ep.intervalWorstMs > 119, `${ep.onsetWorstMs} and ${ep.intervalWorstMs} ms`);
});

/** Zip it up with a hand on it: its patch, the page's scheduler and the monitor, on a frame clock that the test turns. */
function patch(t, { ahead = true } = {}) {
  let now = 5000, asked = [], tasks = [], nextId = 1, serial = -1;
  const stubs = {
    requestAnimationFrame: (cb) => { const id = nextId++; asked.push({ id, cb }); return id; },
    cancelAnimationFrame: (id) => { asked = asked.filter((a) => a.id !== id); },
    scheduler: { postTask(fn) { tasks.push(fn); return Promise.resolve(); } },
  };
  for (const [name, value] of Object.entries(stubs)) {
    const was = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { configurable: true, value });
    t.after(() => (was ? Object.defineProperty(globalThis, name, was) : delete globalThis[name]));
  }
  t.mock.method(performance, 'now', () => now);
  const mon = createSyncMonitor({ targetHz: 60, late: false }), rests = [];
  onClock((at, rested) => { if (rested > 45) rests.push(Math.round(rested)); mon.clock(at, rested); });
  onHandover((at, late, lag) => mon.handed(at, late, lag));
  setFramesAhead(ahead);
  t.after(() => { onClock(null); onHandover(null); setFramesAhead(true); });
  const heard = {}, listener = (where) => ({ addEventListener(type, fn) { (heard[`${where} ${type}`] ||= []).push(fn); } });
  const canvas = { ...listener('canvas'), parentElement: listener('stage') };
  let view = { q: [0, 0, 0, 1], zoom: 1 }, idle = 0, drawn = 0;
  const R = { getView: () => view, setView(v) { view = { ...view, ...v }; }, render() {}, reducedMotion: false };
  const hand = createPatchHand({ canvas, root: listener('root') }, { stageNow: () => ({ R }), isOpen: () => true, isBusy: () => false }, {
    onFrame(at) { drawn++; serial = mon.frame('surface', at, 60, 1, !ahead); mon.ended(serial, now + 1); },
    onStill: (at) => mon.idle(at),
    onIdle() { idle++; mon.rest('surface'); },
  });
  hand.listen();
  let x = 0;
  const event = (type) => { const ev = { type, pointerId: 1, pointerType: 'touch', target: canvas, clientX: x, clientY: 0, timeStamp: now }; for (const where of ['canvas', 'stage']) for (const fn of heard[`${where} ${type}`] || []) fn(ev); };
  const beat = (ms = T) => {
    now += ms;
    const at = now, list = asked;
    asked = [];
    for (const a of list) a.cb(at);
    now += 0.4;
    for (const task of tasks.splice(0)) task();
    now = at;
  };
  return {
    mon, hand, beat, rests, told: () => ({ idle, drawn }), asksForFrames: () => asked.length > 0,
    rest(ms) { now += ms; },
    /** A finger down, moved `px` in each of `n` frames, and up. */
    drag(n, px) {
      event('pointerdown');
      for (let i = 0; i < n; i++) { now += 4; x += px; event('pointermove'); beat(T - 4); }
      now += 2; event('pointerup'); now -= 2;
    },
  };
}

test('Zip it up: a flick that runs out by itself is a motion that ends, and the rest until the next touch is a gap in no number', (t) => {
  for (const ahead of [true, false]) {
    const p = patch(t, { ahead });
    p.drag(12, 6);
    assert.ok(p.hand.spinning(), 'the patch spins on');
    const from = p.told();
    for (let i = 0; i < 400 && p.hand.spinning(); i++) p.beat();
    assert.ok(p.told().drawn - from.drawn > 40, `${p.told().drawn - from.drawn} pictures of its own`);
    assert.equal(p.told().idle - from.idle, 1, 'the page is told that no more will come, once');
    assert.ok(!p.asksForFrames());
    assert.deepEqual(p.rests, [], 'and no rest is told between the drag and the flick, both drawn');
    p.rest(700);
    p.drag(12, 6);
    for (let i = 0; i < 400 && p.hand.spinning(); i++) p.beat();
    assert.deepEqual(counted(p.mon), NONE, ahead ? 'ahead' : 'inside the call');
  }
});

test('Zip it up: a spin that a finger catches, and a drag that ends without a flick, are told as before, once each', (t) => {
  const p = patch(t);
  p.drag(12, 6);
  for (let i = 0; i < 20; i++) p.beat();
  assert.ok(p.hand.spinning());
  const from = p.told().idle;
  p.drag(6, 0);                                              // (caught, and held still)
  assert.ok(!p.hand.spinning());
  assert.equal(p.told().idle - from, 1);
  for (let i = 0; i < 60; i++) p.beat();
  assert.ok(!p.asksForFrames(), 'the loop that looks on stops');
  assert.equal(p.told().idle - from, 1);
  assert.deepEqual(counted(p.mon), NONE);
});

test('Zip it up: a picture that comes late in the first of a flick is counted: the drag before it was no rest', (t) => {
  // (the loop that looks on during a drag did not count as one that waits: the flick came after a "rest" as long as the drag)
  const p = patch(t);
  p.drag(40, 6);
  p.beat(); p.beat(3 * T);
  for (let i = 0; i < 30; i++) p.beat();
  assert.equal(p.mon.skips(), 2);
});
