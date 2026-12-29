// pacer-beats.test.js — which of the browser's frames the page draws in, on the clock of every screen and engine.
//
// His notes: "I'm seeing a lot of skips when I'm scrolling" (Fri 11 Dec 2026, 10:23); "It's jerky. It's like showing at 50-45
// frames per second on my Chrome iPad" (Sat 12 Dec 2026, 08:30). Part of those pictures the page had let go by itself: WebKit
// gives a frame the moment it began, and where that was 3.7 ms or more after the screen's refresh the next frame, which was
// on time, came "too soon" after it and was refused.
//
// The class: every pacing of frames by their times. Swept here over the screens (48 to 240 Hz), the engines (Chrome's times,
// WebKit's, a clock in steps of 1 and of 4 ms), Android's bursts from 60 to 120 Hz under a finger, with and without work in
// the frame, with drawings longer than a refresh, in motions with rests between them, at sixty a second and in the native rate. What must stand: sixty pictures a second and never 120 unless the
// rate is native, on the first beat too, but for the one beat that a finger brings on Android (test/finger-clock.test.js); no
// swinging between one refresh a picture and two; 48, 50, 72, 75, 90, 100, 144, 165
// and 240 Hz as they were; and the page's count of skips says what was lost. tools/pacer-beats.mjs prints the table.

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { CLOCKS, capOf, dice, drive, knowing, losing, oneIn, pictureTime, refreshes, some, steady, upTo } from '../tools/lib/beats.mjs';
import { createMotionPacer, pictureEvery } from '../src/vendor/motion/motion-60hz.js';
import { attachFastStepUpPacer } from '../src/loop.js';
import { createSyncMonitor } from '../src/vsync.js';
import { begunLate, createRhythm } from '../src/rhythm.js';

const T = 1000 / 60, H = 1000 / 120;
const pacerFor = (o = {}) => attachFastStepUpPacer(createMotionPacer({ rate: o.native ? 'native' : '60hz', late: !!o.webkit, byFinger: !!o.android }), { maxClockHz: capOf(o) });
const meterFor = (o = {}) => createSyncMonitor({ targetHz: o.native ? 0 : 60, maxClockHz: o.webkit ? 120 : 240, late: !!o.webkit });
const run = (o) => { const mon = meterFor(o), r = drive(pacerFor(o), { ...o, mon }); return { ...r, says: mon.stats() }; };
const best = (o) => drive(knowing(), { ...o, told: true });
/** How many refreshes of its screen a picture stands for, and stood for until now: drawn at the first that comes 13 ms after the one before. */
const STANDS = { 48: 1, 50: 1, 59.94: 1, 60: 1, 72: 1, 75: 1, 90: 2, 100: 2, 120: 2, 144: 2, 165: 3, 180: 3, 200: 3, 240: 4 };

test('on every clock of the table the pacer loses no picture that one that knows the refreshes would keep, and the page says what was lost', () => {
  for (const [engine, name, o] of CLOCKS) {
    const r = run(o), k = best(o), title = `${engine}, ${name}`, burst = engine === 'Android' && !/pressed|all the time/.test(name), to90 = /90 Hz under/.test(name);
    assert.ok(r.lost <= k.lost + 0.6, `${title}: ${r.lost.toFixed(1)} pictures lost, ${k.lost.toFixed(1)} by one that knows (stood ${r.by})`);
    assert.ok(r.fps >= k.fps - 1, `${title}: ${r.fps.toFixed(1)} a second, ${k.fps.toFixed(1)} by one that knows`);
    assert.equal(r.swings, burst && !to90 ? 23 : 0, `${title}: it swung between one refresh a picture and two`);      // (up and down again, once for each of 12 bursts)
    // what a picture moves by is the time since the one before (a burst to 90 Hz is over before the pacer has heard of it). The
    // beats of a page whose drawings are longer than a refresh are on none, and there it is their own times that count: no
    // picture leaps by two pictures' time when it came 17 to 22 ms after the last (until this was held one in nine did)
    if (!to90) assert.ok(r.steps <= (burst ? 12 : 0), `${title}: ${r.steps} pictures moved by another time than had gone by`);
    // (of beats that come a little late every time the account forgives a hundredth of the rate, RATE_SLACK in src/skip-account.js:
    // 12 pictures in these 20 s)
    if (!to90) assert.ok(Math.abs(r.says.lostPictures - r.lost) <= (burst ? 4.5 : o.loose ? 12 : 1.1), `${title}: ${r.lost.toFixed(1)} lost, the page says ${r.says.lostPictures.toFixed(1)}`);
    // and no two pictures at 120: in Chrome, whose times are the refreshes', never nearer than 13 ms by the clock itself. (But for
    // one beat after each word of a finger, where that turns the clock: with it no picture is lost as the clock changes)
    const words = refreshes(o.clock).filter((b) => b.finger).length;
    if (!o.webkit && !words) assert.ok(r.nearest >= 13, `${title}: two pictures ${r.nearest.toFixed(1)} ms apart`);
    if (words) assert.ok(r.soon <= (/all the time/.test(title) ? 0 : words) && r.lost <= (/3 ms later/.test(title) ? 0.5 * k.lost : 0), `${title}: ${r.soon} pictures too soon, ${words} words of a finger; ${r.lost.toFixed(1)} lost`);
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
      // (a screen of 90, 100 or 165 Hz shows 45, 50 or 55 pictures a second at best, and an even stream of them has lost none. Until
      // Wed 23 Dec 2026 what it lacks of sixty were skips, for ever. In WebKit they are yet, until a motion ends and the clock is heard
      // with nothing drawn for it: a card that is full gives beats as steady there. test/screen-pace.test.js)
      const short = o.webkit && hz > 58 && pictureTime(hz) > 17.5 ? 20 * (60 - r.fps) : r.lost;
      assert.equal(r.lost, 0, `${hz} Hz, ${name}`);
      assert.ok(Math.abs(mon.stats().lostPictures - short) <= 2 + 0.1 * short && Math.abs(r.fps - 1000 / pictureTime(hz)) < 0.6, `${hz} Hz, ${name}: ${r.fps.toFixed(1)} a second, the page says ${mon.stats().lostPictures.toFixed(1)} lost`);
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
    assert.ok(r.lost <= k.lost + (hard ? 0.033 : 0.008) * r.pictures, `${title}: ${r.lost.toFixed(1)} lost, ${k.lost.toFixed(1)} by one that knows (stood ${r.by})`);
  }
  assert.equal(rows, 200);
  for (const [hz, { lost, could }] of Object.entries(sums)) assert.ok(lost <= (hz === '120' ? 1.15 : 1.02) * could, `${hz} Hz, over 40 rows: ${lost.toFixed(0)} pictures lost, ${could.toFixed(0)} by one that knows`);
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
  let bursts = 0, lost = 0, told = 0;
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
      // where the page hears of the finger, one beat after it comes and one as it goes may be sooner (motion-60hz.js, A FINGER'S BEAT)
      const heard = run({ android: true, clock: clock.map(([hz, n, o]) => [hz, n, { ...o, finger: hz === 120 }]), round });
      assert.ok(heard.soon <= 20 && heard.lost <= r.lost + 0.6, `seed ${seed}: ${heard.soon} pictures too soon after 20 words of a finger, ${heard.lost.toFixed(1)} lost where ${r.lost.toFixed(1)} were`);
      lost += r.lost; told += heard.lost;
    }
  }
  assert.equal(bursts, 600);
  assert.ok(told < 0.45 * lost, `${told.toFixed(0)} pictures lost in all with the word of the finger, ${lost.toFixed(0)} without`);
});

test('a WebKit clock that goes from 60 to 120 Hz and back in mid motion: nearly nothing lost beyond what one that knows loses, and no run of pictures at 120', () => {
  // (a rhythm that gave way to late beats by a twentieth, as it did at first, took beats that were on time for the refresh
  // before their own when the clock came back to 60: 1220 pictures lost where now it is 130, of 26500)
  for (const [name, late, most] of [['on time', () => 0, 0], ['0 to 2 ms late', upTo(2), 3], ['0 to 5 ms late', upTo(5), 160], ['one in ten by 2 to 7', some(0.1, 2, 7), 45]]) {
    let lost = 0, near = 0, could = 0, drawn = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const rnd = dice(seed * 7919), p = pacerFor({ webkit: true }), gone = (from, to) => Math.max(0, (to - from - 2) / 2);
      for (let k = 0; k < 40; k++) p.observeTs(1000 + k * T);
      p.resetCadence();
      for (let h = 400, last = 0, knows = 0, runs = 0; runs < 12; runs++) {      // (h: the refreshes of 120 Hz)
        for (let i = 20 + Math.floor(60 * rnd()); i > 0; i--) {
          h += runs % 2 ? 1 : 2;
          const due = p.step(h * H + late(rnd)).draw;
          if (!knows || h - knows >= 2) { if (knows) could += gone(knows, h); knows = h; }
          if (due) { if (last) { lost += gone(last, h); if (h - last < 2) near++; } last = h; drawn++; }
        }
      }
    }
    assert.ok(lost - could <= most, `${name}: ${lost} lost, ${could} by one that knows, of ${drawn}`);
    assert.ok(near <= 45, `${name}: ${near} pictures one refresh of 120 Hz after the last, in 360 changes`);
  }
});

// Mon 28 Dec 2026, his 2222 on a warm iPad (test/late-card.test.js): its card needed 19.5 ms for a picture, then, with a softer one, 13.6. WebKit
// begins a frame when the card is through, so the beats came 13.6 ms apart, and each was a picture's turn: 73 a second, and no moment to spare.
test('a card without a moment to spare gives no more than sixty pictures a second, and a faster screen loses one picture to the question', () => {
  /** A clock of 120 Hz in WebKit whose beat waits until the card is through with all but the last picture: `ms(second)` for each. The pictures a second in the last three of `seconds`, and the longest time from one to the next then. */
  const full = (ms, seconds = 9) => {
    const p = attachFastStepUpPacer(createMotionPacer({ rate: '60hz', late: true }), { maxClockHz: 120 }), T = 1000 / 120, drawn = [];
    for (let k = 0; k < 40; k++) p.observeTs(1000 + k * T);
    let grid = 2000, through = 0, before = 0;
    while (grid < 2000 + 1000 * seconds) {
      grid += T;
      const t = Math.max(grid, before);
      if (t >= grid + T || !p.step(t).draw) continue;
      drawn.push(t); before = through; through = Math.max(through, t + 4) + ms((t - 2000) / 1000);
    }
    const last = drawn.filter((t) => t > 2000 + 1000 * (seconds - 3));
    return { rate: last.length / 3, longest: Math.max(...last.slice(1).map((t, i) => t - last[i])) };
  };
  // (at 17 ms the beats read as those of a screen of 60 Hz, and after them 13.6 as a screen of 75: three steps of a softer picture, and the fourth)
  for (const then of [13.4, 13.6, 14.5, 15.5]) {
    const { rate, longest } = full((s) => (s < 3 ? 19.5 : s < 6 ? 17 : then), 12);
    assert.ok(rate > 59 && rate < 60.7 && longest < 17.5, `19.5 ms, 17 and then ${then}: ${rate.toFixed(1)} a second, ${longest.toFixed(1)} ms at the most`);
  }
  // (one that is slower than sixty has every beat that it can give)
  assert.ok(Math.abs(full(() => 19.5).rate - 1000 / 19.5) < 0.6);
  // a window of Safari that goes from a screen of 120 Hz to one of 75: every refresh of it is drawn, but for the one that is let go to see
  const p = attachFastStepUpPacer(createMotionPacer({ rate: '60hz', late: true }), { maxClockHz: Infinity });
  for (let k = 0; k < 60; k++) p.step(1000 + (k * 1000) / 120);
  let left = 0;
  for (let k = 0; k < 900; k++) if (!p.step(1600 + (k * 1000) / 75).draw) left++;
  assert.ok(left <= 3, `${left} of 900 refreshes left out`);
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
  // a clock that has moved for good is followed: 5 ms later each beat is late at first, and on time within two seconds
  let last = 0;
  for (let i = 0; i < 120; i++, r += T) last = place(r + 5, T) - r;
  assert.ok(last > 4.5, `${last.toFixed(2)} of 5 ms followed`);
  assert.equal(place(r + 400, T), r + 400, 'after a rest it begins anew');
  // beats that keep a time of their own, a screen of 50 Hz taken for one of 60: taken as they come, from the fifth on
  const slow = createRhythm({ late: true });
  for (let i = 0; i < 40; i++) { const t = 1000 + 20 * i; if (i > 4) assert.equal(slow(t, T), t, `beat ${i} at 50 Hz`); else slow(t, T); }
  const given = createRhythm({ late: false });
  for (const t of [1000, 1016.7, 1038, 1050, 1063.9, 1072]) { assert.equal(given(t, T), t); assert.equal(given.gone, t); }
  assert.deepEqual([begunLate({ vendor: 'Apple Computer, Inc.' }), begunLate({ vendor: 'Google Inc.' }), begunLate({ vendor: '' }), begunLate(null)], [true, false, false, false]);
});

test('how far the rhythm has gone on: whole refreshes, a first beat that was late taken back, and a page that is full by its own times', () => {
  const goes = (P, beats) => { const place = createRhythm({ late: true }), out = []; let was = 0; for (const t of beats) { place(t, P); out.push(Math.round(10 * (place.gone - was)) / 10); was = place.gone; } return out.slice(1); };
  // the first beat of a motion 5 ms late, the second on time, 11.7 ms after it: a refresh has gone by; so on a clock of 120 Hz
  assert.deepEqual(goes(T, [1005, 1000 + T, 1000 + 2 * T]), [16.7, 16.7]);
  assert.deepEqual(goes(H, [1005, 1000 + H, 1000 + 2 * H]), [8.3, 8.3]);
  // and the third, where the second was later than the first
  assert.deepEqual(goes(T, [1005, 1007 + T, 1000 + 2 * T]).map(Math.round), [17, 17]);
  // half a refresh after the first is no beat of 60 Hz, and nor is one that comes sooner in the middle of a motion: the clock runs faster
  assert.deepEqual(goes(T, [1000, 1000 + H, 1000 + 2 * H]), [8.3, 8.3]);
  const on = Array.from({ length: 12 }, (_, i) => 1000 + i * T), end = on[11];
  assert.deepEqual(goes(T, [...on, end + H + 1.5, end + 2 * H + 0.5]).slice(-2), [9.8, 7.3]);
  // drawings longer than a refresh: every beat 18.9 ms after the last, 0.8 more or less. The places catch up by two refreshes at once, and motion does not
  const place = createRhythm({ late: true });
  let t = 1000, at = place(t, T), gone = place.gone, twice = 0, most = 0;
  for (let i = 0; i < 100; i++) { t += 18.9 + (i % 2 ? 0.8 : -0.8); const next = place(t, T); if (next - at > 1.5 * T) twice++; most = Math.max(most, place.gone - gone); at = next; gone = place.gone; }
  assert.ok(twice >= 10 && most < 20, `${twice} places two refreshes on, motion by ${most.toFixed(1)} ms at most`);
  // two refreshes that are gone are two, if the beat itself came so late
  assert.deepEqual(goes(T, [...on, end + 2 * T, end + 3 * T]).slice(-2), [33.3, 16.7]);
});

test('whoever asks the browser for frames is known: it draws in the pacer\'s frames, or it draws no picture', () => {
  // Until Sat 12 Dec 2026 Unfold, Zip it up, the stage under it, the Clocks at rest and a generator over the pattern each had a
  // rule of their own for when to draw, or none, and drew in other frames than the page. A new file that asks for frames fails
  // here until it has its place: it asks pictureDue(t) (src/loop.js), or the list says why it need not.
  // (draw-view.js: the Draw print, Sun 13 Dec 2026. Its wheels turn and its balls fly while the pattern stands)
  // (and a generator over the pattern, tc-over.js, asks for none since 24 Dec 2026: the page's loop draws it with the picture under it)
  const ASKS = ['clocks-view.js', 'draw-view.js', 'unfoldview.js', 'zipview-hand.js', 'zipview.js'];
  const NEED_NOT = {
    'page-ui-input.js': 'coalesces cursor hit tests on pointer hover without drawing a picture',
    'surface-alias.js': 'polls an existing GPU readback without drawing or advancing the camera',
    'edge-color-band.js': 'polls a GPU fence for the edge and interior strips of a frame the page already drew',
    'unfold-probe.js': 'polls a GPU fence for seam samples from an already drawn Unfold frame',
    'ahead.js': 'gives the frames out', 'gl3.js': 'the figure, a stage of the page\'s own loop',
    'famous.js': 'moves boards that are drawn', 'slide.js': 'moves pictures that are drawn', 'guesthelp.js': 'fades a line of words, and makes a guest of the Surface a piece a frame before it draws',
    'path-pop.js': 'updates the Play dialog dial SVG dots and orbit arrow while open without drawing the pattern',
    'vendor/folding/timeline.js': 'the frames that unfoldview.js gives it', 'vendor/zipper/render3d.js': 'setTurn: the stage is told whose turn it is',
    'vendor/zipper/stage.js': 'glides that the page plays itself (zipview.js, animatePhase)',
    'canvas-probe.js': 'reads 32 px of a picture some frames after it was drawn, for the meter',
    'page-meter.js': 'hears the browser\'s clock for ten frames with nothing drawn in them, when a motion with a slow beat has ended',
    'page-boot.js': 'waits for the first frame after the page has slept, to go on making the Surface ready',
    'famous-warm.js': 'waits for that frame too, to go on with the catalog\'s sheets', 'tc-ui.js': 'and the card of Time + Color, to make itself ready',
    'print-canvas.js': 'hands the page\'s frames to the loops of clocks-view.js and draw-view.js, which ask pictureDue',
    'vendor/motion/motion-60hz.js': 'the pacer looks at the first frames', 'vendor/motion/pattern-ext.js': 'the commas\' pane, drawn by the page\'s loop (externalPacer)',
  };
  const src = new URL('../src/', import.meta.url), code = (f) => fs.readFileSync(new URL(f, src), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '$1');
  const files = fs.readdirSync(src, { recursive: true }).map(String).filter((f) => f.endsWith('.js') && !/-data\.js$/.test(f));
  const asking = files.filter((f) => /\b(?:requestAnimationFrame|requestFrame|requestBeat)\s*\(/.test(code(f)));
  assert.deepEqual(asking.filter((f) => !ASKS.includes(f) && !NEED_NOT[f]), [], 'these ask for frames and have no place in the list');
  assert.deepEqual(Array.from(code('page-ui-input.js').matchAll(/\b(?:requestAnimationFrame|requestFrame|requestBeat)\s*\(([^)]*)\)/g), m => m[1]),
    ['runHit', 'run3'], 'only the two hover hit tests may schedule their own callbacks');
  assert.doesNotMatch(code('unfold-probe.js'), /\b(?:drawArrays\w*|drawElements\w*|drawImage|blitFramebuffer|clear)\s*\(/);
  assert.doesNotMatch(code('surface-alias.js'), /\b(?:drawArrays\w*|drawElements\w*|drawImage|blitFramebuffer|clear)\s*\(/,
    'the Surface probe may read a completed image but must never render its own frame');
  assert.deepEqual(ASKS.filter((f) => !/\bpictureDue\(/.test(code(f))), [], 'these draw by a rule of their own');
  assert.ok(ASKS.filter((f) => /^(unfold|zip)view\.js$/.test(f)).every((f) => /\.setTurn\(pictureDue\)/.test(code(f))), 'the stage under Unfold and Zip it up is told whose turn it is');
  // (a distance in ms between two frames, as each of them had one: `t - last < 13.0`)
  assert.deepEqual(asking.filter((f) => /\bt - \w+ <=? ?1[0-9](?:\.\d+)?\b/.test(code(f))), [], 'and none counts the ms itself');
});
