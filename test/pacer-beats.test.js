// pacer-beats.test.js — which of the browser's frames the page draws in, on the clock of every screen and engine.
//
// His notes: "I'm seeing a lot of skips when I'm scrolling" (Fri 11 Dec 2026, 10:23); "It's jerky. It's like showing at 50-45
// frames per second on my Chrome iPad" (Sat 12 Dec 2026, 08:30). Part of those pictures the page had let go by itself: WebKit
// gives a frame the moment it began, and where that was 3.7 ms or more after the screen's refresh the next frame, which was
// on time, came "too soon" after it and was refused.
//
// The class: every pacing of frames by their times. Swept here over the screens (48 to 240 Hz), the engines (Chrome's times,
// WebKit's, a clock in steps of 1 and of 4 ms), Android's bursts from 60 to 120 Hz under a finger, with and without work in
// the frame, at sixty a second and in the native rate. What must stand: sixty pictures a second and never 120 unless the
// rate is native, on the first beat too; no swinging between one refresh a picture and two; 48, 50, 72, 75, 90, 100, 144, 165
// and 240 Hz as they were; and the page's count of skips says what was lost. tools/pacer-beats.mjs prints the table.

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { CLOCKS, capOf, dice, drive, knowing, losing, oneIn, pictureTime, some, steady, upTo } from '../tools/lib/beats.mjs';
import { createMotionPacer, pictureEvery } from '../src/vendor/motion/motion-60hz.js';
import { attachFastStepUpPacer } from '../src/loop.js';
import { createSyncMonitor } from '../src/vsync.js';
import { begunLate, createRhythm } from '../src/rhythm.js';

const T = 1000 / 60, H = 1000 / 120;
const pacerFor = (o = {}) => attachFastStepUpPacer(createMotionPacer({ rate: o.native ? 'native' : '60hz', late: !!o.webkit }), { maxClockHz: capOf(o) });
const meterFor = (o = {}) => createSyncMonitor({ targetHz: o.native ? 0 : 60, maxClockHz: o.webkit ? 120 : 240, late: !!o.webkit });
const run = (o) => { const mon = meterFor(o), r = drive(pacerFor(o), { ...o, mon }); return { ...r, says: mon.stats() }; };
const best = (o) => drive(knowing(), { ...o, told: true });
/** How many refreshes of its screen a picture stands for, and stood for until now: drawn at the first that comes 13 ms after the one before. */
const STANDS = { 48: 1, 50: 1, 59.94: 1, 60: 1, 72: 1, 75: 1, 90: 2, 100: 2, 120: 2, 144: 2, 165: 3, 180: 3, 200: 3, 240: 4 };

test('on every clock of the table the pacer loses no picture that one that knows the refreshes would keep, and the page says what was lost', () => {
  for (const [engine, name, o] of CLOCKS) {
    const r = run(o), k = best(o), title = `${engine}, ${name}`, burst = engine === 'Android', to90 = /90 Hz under/.test(name);
    assert.ok(r.lost <= k.lost + 0.6, `${title}: ${r.lost.toFixed(1)} pictures lost, ${k.lost.toFixed(1)} by one that knows (stood ${r.by})`);
    assert.ok(r.fps >= k.fps - 1, `${title}: ${r.fps.toFixed(1)} a second, ${k.fps.toFixed(1)} by one that knows`);
    assert.equal(r.swings, burst && !to90 ? 23 : 0, `${title}: it swung between one refresh a picture and two`);      // (up and down again, once for each of 12 bursts)
    // what a picture moves by is the time since the one before (a burst to 90 Hz is over before the pacer has heard of it)
    if (!to90) assert.ok(r.steps <= (burst ? 12 : 0), `${title}: ${r.steps} pictures moved by another time than had gone by`);
    if (!to90) assert.ok(Math.abs(r.says.lostPictures - r.lost) <= (burst ? 4.5 : 1.1), `${title}: ${r.lost.toFixed(1)} lost, the page says ${r.says.lostPictures.toFixed(1)}`);
    // and no two pictures at 120: in Chrome, whose times are the refreshes', never nearer than 13 ms by the clock itself
    if (!o.webkit) assert.ok(r.nearest >= 13, `${title}: two pictures ${r.nearest.toFixed(1)} ms apart`);
  }
});

test('each screen draws as it did: every picture stands for the same number of refreshes, whoever gives the times', () => {
  for (const [hzTxt, n] of Object.entries(STANDS)) {
    const hz = Number(hzTxt), clock = steady(hz);
    assert.equal(pictureEvery(hz), n, `${hz} Hz`);
    for (const [name, o] of Object.entries({ Chrome: { clock }, 'WebKit, on time': { clock, webkit: true, round: 0.02, late: upTo(0.3) }, 'a clock in steps of 0.1 ms': { clock, round: 0.1 } })) {
      const cap = o.webkit && hz > 120 ? Infinity : capOf(o), mon = meterFor(o);      // (Safari on a computer has screens over 120)
      const r = drive(attachFastStepUpPacer(createMotionPacer({ rate: '60hz', late: !!o.webkit }), { maxClockHz: cap }), { ...o, mon });
      const other = r.by.filter((x, i) => i !== Math.min(5, n)).reduce((a, b) => a + b, 0);
      assert.equal(other, 0, `${hz} Hz, ${name}: every picture stands for ${n} refresh${n > 1 ? 'es' : ''}: ${r.by}`);
      assert.equal(r.swings, 0);
      // (until Sat 12 Dec 2026 a picture on a screen of 90, 165, 180, 200 or 240 Hz moved on by one refresh's time though it stood for two, three or four: Play went at a half to a quarter of its pace)
      if (hz > 58) assert.ok(Math.abs(r.speed - 1) < 0.01, `${hz} Hz, ${name}: motion goes at ${r.speed.toFixed(3)} of the time`);
      // (a screen of 90, 100 or 165 Hz shows 45, 50 or 55 of the sixty, and the page says so: what it lacks of sixty are skips)
      assert.ok(Math.abs(mon.stats().lostPictures - r.lost) <= 2 + 0.1 * r.lost && Math.abs(r.lost / 20 + r.fps - 1000 / pictureTime(hz)) < 0.6, `${hz} Hz, ${name}: ${r.fps.toFixed(1)} a second, ${r.lost.toFixed(1)} short, the page says ${mon.stats().lostPictures.toFixed(1)}`);
    }
  }
});

test('whatever holds a frame up in WebKit: rates, lateness, work and lost refreshes, against one that knows', () => {
  const LATE = { 'on time': upTo(0.3), '0 to 3': upTo(3), '0 to 6': upTo(6), 'one in 7 by 7': oneIn(7, 7), 'one in 10 by 1 to 7.4': some(0.1, 1, 7.4) };
  const WORK = { none: () => 0, '4 to 8 ms': (rnd) => 4 + 4 * rnd(), '9 to 13 ms': (rnd) => 9 + 4 * rnd(), 'one in 20 of 22 ms': (rnd, i) => (i % 20 === 19 ? 22 : 3) };
  const sums = {};
  let rows = 0;
  for (const hz of [60, 75, 90, 100, 120]) for (const [ln, late] of Object.entries(LATE)) for (const [wn, work] of Object.entries(WORK)) for (const lose of [0, 40]) {
    const o = { clock: lose ? losing(steady(hz), lose) : steady(hz), webkit: true, round: 0.02, late, work, seed: 11 };
    const r = run(o), k = best(o), title = `${hz} Hz, begun ${ln} ms late, work ${wn}${lose ? `, one refresh in ${lose} lost` : ''}`;
    const sum = (sums[hz] ||= { lost: 0, could: 0 });
    rows++; sum.lost += r.lost; sum.could += k.lost;
    assert.equal(r.swings, 0, title);
    assert.ok(r.fps < 60.5 || hz === 75, `${title}: ${r.fps.toFixed(1)} a second`);
    if (hz === 60) {
      assert.equal(r.lost.toFixed(1), k.lost.toFixed(1), `${title}: the same as one that knows (stood ${r.by})`);
      assert.ok(Math.abs(r.says.lostPictures - r.lost) <= 1, `${title}: ${r.lost.toFixed(1)} lost, the page says ${r.says.lostPictures.toFixed(1)}`);
    }
    // (a refresh of 8.3 ms that begins up to 7.4 ms late with 9 to 13 ms of work before it is now and then taken for the
    // next one. And what the page cannot say there: that a picture went over a refresh late, for the frame between was late)
    const hard = /9 to 13/.test(title) && hz === 120;
    assert.ok(r.lost <= k.lost + (hard ? 0.055 : 0.012) * r.pictures, `${title}: ${r.lost.toFixed(1)} lost, ${k.lost.toFixed(1)} by one that knows (stood ${r.by})`);
  }
  assert.equal(rows, 200);
  for (const [hz, { lost, could }] of Object.entries(sums)) assert.ok(lost <= (hz === '120' ? 1.2 : 1.02) * could, `${hz} Hz, over 40 rows: ${lost.toFixed(0)} pictures lost, ${could.toFixed(0)} by one that knows`);
});

// His laptop's own screen in Safari, Sun 13 Dec 2026: 120 Hz, times in whole milliseconds (8, 9, 8), and no limit of 120 Hz as
// an iPad has. The first beats come while the page loads, some of them late, and in one load of twelve they read as 144 Hz;
// the page then went by its own wrong grid for good, and drew pictures 17, 17 and 8 ms apart: 68 a second, uneven.
test('a screen is known for what it is whatever its first beats looked like: from a busy load on, in every step of the clock', () => {
  let loads = 0;
  for (const hz of [60, 120, 144]) for (const round of [0, 0.02, 1]) for (const [busy, calm] of [[0.5, 0.5], [6, 0.6], ...(round === 1 && hz === 120 ? [[6, 2]] : [])]) for (let seed = 1; seed <= 150; seed++) {
    const rnd = dice(seed * 7919), P = 1000 / hz, at = (x) => (round ? Math.round(x / round) * round : x), p = attachFastStepUpPacer(createMotionPacer({ rate: '60hz', late: true }), { maxClockHz: Infinity });
    let r = 1000 + P * rnd(), last = 0, odd = 0;
    for (let k = 0; k < 14; k++) { r += P * (rnd() < 0.2 ? 2 : 1); p.observeTs(at(r + busy * rnd() ** 3)); }      // (the page's probe of its first frames)
    p.resetCadence(); r += 600;
    for (let k = 0; k < 240; k++) {
      r += P;
      if (!p.step(at(r + (rnd() < 0.05 ? calm + 3 * rnd() : calm * rnd()))).draw) continue;
      if (last && k > 120 && Math.round((r - last) / P) !== pictureEvery(hz)) odd++;
      last = r;
    }
    const title = `${hz} Hz, times of ${round} ms, load ${seed}`;
    assert.equal(p.hz(), hz, title);
    assert.equal(odd, 0, `${title}: pictures that stood another time than ${pictureEvery(hz)} refreshes, after the first second`);
    loads++;
  }
  assert.equal(loads, 2850);
});

test('a finger on an Android phone: 60 to 120 Hz and back, never two pictures at 120, whatever the change does to the rhythm', () => {
  let bursts = 0;
  for (let seed = 1; seed <= 60; seed++) {
    const rnd = dice(seed * 7919), clock = [];
    for (let b = 0; b < 10; b++) {
      const off = () => (rnd() < 0.5 ? 6 * rnd() - 3 : 0);
      clock.push([60, 20 + Math.floor(50 * rnd()), { shift: off() }], [120, 4 + Math.floor(90 * rnd()), { shift: off(), lose: Math.floor(2.4 * rnd()) }]);
      bursts++;
    }
    for (const round of [0, 0.1]) {
      const r = run({ clock, round }), k = best({ clock });
      assert.ok(r.nearest >= 13 - round, `seed ${seed}: two pictures ${r.nearest.toFixed(2)} ms apart`);
      // (a change that comes 3 ms sooner or later, or with a beat or two missing, may cost what a pacer of the times alone cannot know)
      assert.ok(r.lost <= k.lost + 10, `seed ${seed}: ${r.lost.toFixed(1)} lost, ${k.lost.toFixed(1)} by one that knows`);
    }
  }
  assert.equal(bursts, 600);
});

test('in the native rate every refresh is drawn, late or not', () => {
  for (const hz of [60, 72, 90, 120, 144, 165, 240]) {
    const r = run({ clock: steady(hz), native: true });
    assert.deepEqual([r.by[1] > 0, r.by.reduce((a, b) => a + b, 0) - r.by[1], r.says.skips], [true, 0, 0], `${hz} Hz: ${r.by}`);
    assert.ok(Math.abs(r.speed - 1) < 0.01);
  }
  for (const hz of [60, 120]) for (const late of [upTo(0.5), upTo(5), oneIn(31, 6)]) {
    const r = run({ clock: steady(hz), native: true, webkit: true, round: 0.02, late });
    assert.ok(r.lost <= 3 && r.fps > hz - 0.2, `WebKit, ${hz} Hz: ${r.lost.toFixed(1)} lost, ${r.fps.toFixed(1)} a second (stood ${r.by})`);
  }
});

test('a beat has one answer, whoever asks and however often, and it is the page\'s', () => {
  const alone = pacerFor(), shared = pacerFor();
  for (const p of [alone, shared]) { for (let k = 0; k < 40; k++) p.observeTs(1000 + k * H); p.resetCadence(); }
  let t = 2000, drawn = 0;
  for (let k = 0; k < 600; k++, t += H) {
    const want = alone.step(t, { policy: 'catch' });
    const a = shared.step(t, { policy: 'step' }), b = shared.step(t, { policy: 'catch' }), c = shared.step(t);
    assert.deepEqual([a.draw, b.draw, c.draw], [want.draw, want.draw, want.draw], `beat ${k}`);
    assert.equal(shared.wasDeferred(), !want.draw);
    if (want.draw) { drawn++; assert.equal(b.stepSec, want.stepSec); assert.equal(a.stepSec, a.frameT); }
    // one of those who ask comes to rest after each of its pictures, as the page's own loop does under Unfold's
    if (k % 2) shared.resetCadence();
  }
  assert.equal(drawn, 300);
  assert.deepEqual([shared.hz(), shared.div()], [120, 2], 'and the clock is known for what it is');
});

test('the distance holds through a rest, and after one the first picture is drawn at once', () => {
  for (const webkit of [false, true]) {
    const p = pacerFor({ webkit });
    for (let k = 0; k < 40; k++) p.observeTs(1000 + k * H);
    p.resetCadence();
    assert.equal(p.step(2000).draw, true);
    p.resetCadence();
    assert.equal(p.step(2000 + H).draw, false, 'a repaint asked for a beat after a picture waits for the next one');
    p.resetCadence();
    assert.equal(p.step(2000 + 2 * H).draw, true);
    p.resetCadence();
    for (const rest of [40, 260, 5000]) { const at = 10000 * rest; p.step(at - rest); p.resetCadence(); const r = p.step(at); assert.deepEqual([r.draw, r.fresh], [true, true], `after ${rest} ms`); p.resetCadence(); }
  }
});

test('the pacer\'s look at the first beats, after a load or a return to the tab, holds no picture up', () => {
  // (until Sat 12 Dec 2026 a beat that probeDisplayHz had seen was no beat to step(): of the first fourteen one was drawn, and
  // Play, or a hand, stood still for 0.2 s)
  const had = globalThis.requestAnimationFrame;
  let asked = [];
  globalThis.requestAnimationFrame = (cb) => asked.push(cb);
  try {
    for (const [hz, pictures] of [[60, 14], [120, 7]]) {
      const pacer = pacerFor();
      pacer.probeDisplayHz(14);
      let drawn = 0;
      for (let k = 1; k <= 14; k++) {
        const t = 1000 + (k * 1000) / hz, due = asked;
        asked = [];
        for (const f of due) f(t);
        if (pacer.step(t, { policy: 'step' }).draw) drawn++;
      }
      assert.equal(drawn, pictures, `${hz} Hz`);
    }
  } finally { globalThis.requestAnimationFrame = had; }
});

test('while the rate is learnt anew motion goes by the time that has gone by, and not by the rate that was', () => {
  // (tools/perf/motion-naturalness.mjs sets a page on 240 Hz, native, beside the same page on 60: what Play has done and what the
  // clock says must go together in both from the first beat. Until Sat 12 Dec 2026 the pacer held Play while it learnt)
  for (const [native, hz, every] of [[true, 240, 1], [true, 120, 1], [false, 144, 2], [false, 120, 2], [false, 60, 1]]) {
    const pacer = pacerFor(), T0 = 1000 + 40 * T;
    for (let k = 0; k <= 40; k++) pacer.step(1000 + k * T, { policy: 'step' });
    if (native) pacer.setConfig({ rate: 'native' });
    pacer.resetDisplayRate();
    assert.equal(pacer.step(T0).draw, false, 'and the beat of the last picture has no second one');
    let moved = 0, at = 0;
    for (let k = 1; k <= 48; k++) {
      const p = pacer.step(T0 + (k * 1000) / hz, { policy: k % 2 && native ? 'catch' : 'step' });
      if (p.draw) { moved += p.stepSec * 1000; at = (k * 1000) / hz; }
      if (p.draw) assert.ok(Math.abs(moved - at) < 0.3 * T, `${native ? 'native, ' : ''}${hz} Hz, beat ${k}: moved ${moved.toFixed(1)} ms in ${at.toFixed(1)}`);
    }
    assert.equal(pacer.div(), every);
    assert.ok(Math.abs(moved - at) < 3, `${native ? 'native, ' : ''}${hz} Hz: ${moved.toFixed(1)} ms of motion in ${at.toFixed(1)}`);
  }
});

test('what motion takes as a picture\'s step, and how the pacer learns the clock', () => {
  // (what its tests held before the page moved here: a late turn of Play goes on by one picture's time, a hand's motion catches up)
  for (const webkit of [false, true]) {
    const p = pacerFor({ webkit });
    let t = 1000;
    for (let i = 0; i < 40; i++) { p.step(t, { policy: 'step' }); t += H; }
    const at = (more, policy) => { t += more * H; let r = p.step(t, { policy }); while (!r.draw) { t += H; r = p.step(t, { policy }); } return r; };
    const late = at(5, 'step');
    assert.ok(Math.abs(late.stepSec - 1 / 60) < 1e-6 && Math.abs(late.openSec - 2 / 60) < 1e-6);
    const hand = at(6, 'catch');
    assert.ok(hand.stepSec > 2.5 / 60 && hand.openSec >= hand.stepSec - 1e-9 && hand.gap >= 6 && !hand.fresh);
    const anew = at(30, 'catch');
    assert.ok(anew.fresh && Math.abs(anew.stepSec - 1 / 60) < 1e-6, 'a quarter of a second without a frame is a motion begun anew');
  }
  // Safari's clock in whole ms is 8, 8, 9 at 120 Hz; frames of 13 to 15 ms on it are no other screen
  const s = attachFastStepUpPacer(createMotionPacer({ late: true }), { maxClockHz: 120 });
  let t = 1000;
  for (let i = 0; i < 40; i++) { s.step(t); t += [8, 8, 9][i % 3]; }
  assert.deepEqual([s.hz(), s.div()], [120, 2]);
  for (let i = 0; i < 60; i++) { s.step(t); t += 13 + (i % 3); }
  assert.deepEqual([s.hz(), s.div()], [120, 2]);
  // and unsteady beats round 90 Hz are no screen of 90
  const q = createMotionPacer({});
  t = 1000;
  for (let i = 0; i < 200; i++) { q.step(t); t += 1000 / 90 + (i % 3 === 0 ? 2.4 : -1.2); }
  assert.equal(q.hz(), 60);
});

test('the rhythm: a late beat is its refresh\'s, one between two is taken as it comes, and in Chrome the time given is the refresh\'s', () => {
  const place = createRhythm({ late: true }), near = (a, b, what) => assert.ok(Math.abs(a - b) < 0.5, `${what}: ${a.toFixed(2)}, wanted ${b.toFixed(2)}`);
  let r = 1000;
  for (let i = 0; i < 20; i++, r += T) near(place(r + (i % 4 === 1 ? 6 : 0), T), r, `beat ${i}`);
  assert.equal(place(r + 3, T), place(r + 3, T), 'asked twice of one beat it says one thing');
  near(place(r + 3, T), r, 'a late one'); r += T;
  near(place(r + 2 * T + 5, T), r + 2 * T, 'two refreshes lost and late on top of it'); r += 3 * T;
  // the clock goes to 120 Hz: the beats between two refreshes of 60 are taken as they come, at once
  for (let i = 0; i < 8; i++) assert.equal(place(r + i * H, T), r + i * H);
  r += 8 * H;
  // a clock that has moved for good is followed: 5 ms later each beat is late at first, and on time within a second or two
  let last = 0;
  for (let i = 0; i < 90; i++, r += T) last = place(r + 5, T) - r;
  assert.ok(last > 4.5, `${last.toFixed(2)} of 5 ms followed`);
  assert.equal(place(r + 400, T), r + 400, 'after a rest it begins anew');
  // beats that keep a time of their own, a screen of 50 Hz taken for one of 60: taken as they come, from the fifth on
  const slow = createRhythm({ late: true });
  for (let i = 0; i < 40; i++) { const t = 1000 + 20 * i; if (i > 4) assert.equal(slow(t, T), t, `beat ${i} at 50 Hz`); else slow(t, T); }
  const given = createRhythm({ late: false });
  for (const t of [1000, 1016.7, 1038, 1050, 1063.9, 1072]) assert.equal(given(t, T), t);
  assert.deepEqual([begunLate({ vendor: 'Apple Computer, Inc.' }), begunLate({ vendor: 'Google Inc.' }), begunLate({ vendor: '' }), begunLate(null)], [true, false, false, false]);
});

test('whoever asks the browser for frames is known: it draws in the pacer\'s frames, or it draws no picture', () => {
  // Until Sat 12 Dec 2026 Unfold, Zip it up, the stage under it, the Clocks at rest and a generator over the pattern each had a
  // rule of their own for when to draw, or none, and drew in other frames than the page. A new file that asks for frames fails
  // here until it has its place: it asks pictureDue(t) (src/loop.js), or the list says why it need not.
  const ASKS = ['clocks-view.js', 'tc-over.js', 'unfoldview.js', 'zipview.js'];
  const NEED_NOT = {
    'ahead.js': 'gives the frames out', 'gl3.js': 'the figure, a stage of the page\'s own loop',
    'famous.js': 'moves boards that are drawn', 'slide.js': 'moves pictures that are drawn', 'guesthelp.js': 'fades a line of words',
    'vendor/folding/timeline.js': 'the frames that unfoldview.js gives it', 'vendor/zipper/render3d.js': 'setTurn: the stage is told whose turn it is',
    'vendor/zipper/stage.js': 'glides that the page plays itself (zipview.js, animatePhase)',
    'vendor/motion/motion-60hz.js': 'the pacer looks at the first frames', 'vendor/motion/pattern-ext.js': 'the commas\' pane, drawn by the page\'s loop (externalPacer)',
  };
  const src = new URL('../src/', import.meta.url), code = (f) => fs.readFileSync(new URL(f, src), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '$1');
  const files = fs.readdirSync(src, { recursive: true }).map(String).filter((f) => f.endsWith('.js') && !/-data\.js$/.test(f));
  const asking = files.filter((f) => /\b(?:requestAnimationFrame|requestFrame|requestBeat)\s*\(/.test(code(f)));
  assert.deepEqual(asking.filter((f) => !ASKS.includes(f) && !NEED_NOT[f]), [], 'these ask for frames and have no place in the list');
  assert.deepEqual(ASKS.filter((f) => !/\bpictureDue\(/.test(code(f))), [], 'these draw by a rule of their own');
  assert.ok(ASKS.filter((f) => /unfold|zip/.test(f)).every((f) => /\.setTurn\(pictureDue\)/.test(code(f))), 'the stage under Unfold and Zip it up is told whose turn it is');
  // (a distance in ms between two frames, as each of them had one: `t - last < 13.0`)
  assert.deepEqual(asking.filter((f) => /\bt - \w+ <=? ?1[0-9](?:\.\d+)?\b/.test(code(f))), [], 'and none counts the ms itself');
});
