// card-pace.test.js — the top line tells of a card that is through with its pictures unevenly (src/card-pace.js, and how
// src/vsync.js counts by it and src/page-meter.js looks).
//
// His case (Sat 19 Dec 2026, 20:08, Chrome on the iPad, *842 in the Quotient under his finger): "it's quite slow, but it's
// still showing up as 60 fps, which is obviously false." The episode of it has 264 frames, each handed over in time, 246 of
// 248 pictures drawn 16.7 ms after the one before on a clock of 120 Hz, a fence still out when the next picture was begun
// (12 ms old), and one skip. Of the pictures one in three was drawn anew, 7.7 million corners of it, and two were the last moved.
//
// The browser and the card are played here: a clock of beats, a script that draws in the beat it is let, a card that takes its
// pictures one after another, and a screen that shows at each of its refreshes the last picture that is through.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createSyncMonitor } from '../src/vsync.js';
import { createCardPace } from '../src/card-pace.js';
import { createPageMeter } from '../src/page-meter.js';
import { createGpuFenceTracker, fenceMetrics, createGpuFrameMonitor } from '../src/gpu-monitor.js';
import { createGpuReport } from '../src/gpu-report.js';
import { loop } from '../src/loop.js';

const PAINTER = 'chain-gl';
/**
 * `seconds` of motion on a clock of `hz`, sixty pictures a second. The i-th picture takes script(i) ms of the main thread and
 * card(i) ms of the card. `hold`: the browser holds a frame back until the card is through with all but the last picture,
 * as WebKit does. `looks`: the page looks at the fences, and `watches` the card while pictures are being lost. `begun`: so late WebKit
 * begins the b-th beat, ms. Says what the line reads, and what the screen left out.
 */
function play({ hz = 120, seconds = 4, script = () => 4, card, hold = true, looks = true, trust = false, late = true, begun = () => 0, watches = true } = {}) {
  const T = 1000 / hz, every = Math.round(hz / 60), m = createSyncMonitor({ targetHz: 60, late, trust, maxClockHz: 120 });
  const pics = [], beats = Math.round(seconds * hz);
  let free = 0, busy = 0, told = 0, timers = [];
  const done = (now) => { let k = 0; while (k < pics.length && pics[k].through <= now) k++; return k; };
  // (the page's two kinds of looks: those that count, and those that only watch the card while pictures are being lost)
  const soon = (now, what) => { timers.push([now + 2.3, what]); timers.sort((a, b) => a[0] - b[0]); };
  const look = (now) => { if (looks && m.cardWaits()) { m.cardThrough(PAINTER, done(now), now); if (m.cardWaits() > 1) soon(now, look); } };
  const watch = (now) => { if (m.cardWatched(PAINTER, done(now), now)) soon(now, watch); };
  const upTo = (now) => { while (timers.length && timers[0][0] < now) { const [when, what] = timers.shift(), at = Math.max(when, busy); if (at < now) what(at); } };
  for (let b = 0; b < beats; b++) {
    // (tried in this Mac's WebKit, 22 Dec 2026: on his iPad too a fence was still out when the next picture was begun)
    const grid = 1000 + b * T, held = hold && pics.length > 1 ? pics[pics.length - 2].through : 0, t = Math.max(grid + begun(b), held);
    if (t >= grid + T) continue;                                               // (a beat that never came: the frame before it took its place)
    upTo(t);
    look(t + 0.2);
    m.clock(t);
    if (pics.length) m.handed(t, 0.6, 0.2);
    if (trust) for (; told < done(t); told++) m.presented(pics[told].s, 1000 + Math.ceil((pics[told].through - 1000) / T) * T);
    if (b % every) continue;
    const s = m.frame('pattern', t, hz, every), i = pics.length, sent = t + 0.6 + script(i), through = Math.max(free, sent) + card(i);
    free = through; busy = sent;
    pics.push({ s, beat: b, sent, through });
    if (looks) { m.cardGiven(PAINTER, pics.length, sent); if (watches && t - m.lostAt() < 4000 && !timers.some(([, what]) => what === watch)) soon(sent, watch); }
    m.ended(s, sent);
  }
  // the screen: at every refresh the last picture that is through. Nobody knows at which moment between two frames it takes
  // it, so it is asked at every one: the least and the most that it left out, and the middle of all
  const from = pics[Math.min(10, pics.length - 1)].through, screens = Array.from({ length: 12 }, (_, k) => {
    let shown = -1, stood = 0, lost = 0;
    for (let at = 1000 + (k * T) / 12; at < pics[pics.length - 1].through; at += T) {
      const now = done(at) - 1;
      if (now !== shown) { if (at > from) lost += Math.max(0, stood - every); shown = now; stood = 1; } else stood++;
    }
    return lost / every;
  }), screen = screens.reduce((x, y) => x + y, 0) / screens.length;
  const st = m.stats();
  return { m, fps: m.fpsLine(), skips: st.skips, lost: st.lostPictures, screen, screens, hitches: st.hitches, runs: st.skipRuns, by: st.causeCounts, last: m.lastEvent(), pictures: pics.length };
}
/** One picture drawn anew and two that are the last one moved, by turns (plan-pattern.js). */
const threes = (heavy, light) => (i) => (i % 3 === 0 ? heavy : light);

test('his case: one picture in three takes the card longer, every frame is on time, and the line says fewer than sixty', () => {
  for (const [heavy, light] of [[13, 4], [16, 5], [19, 3], [22, 5], [26, 4]]) {
    const now = play({ card: threes(heavy, light) }), before = play({ card: threes(heavy, light), looks: false }), name = `${heavy} and ${light} ms`;
    // as it was: sixty, and nothing skipped
    assert.equal(before.fps, 60, name);
    assert.equal(before.skips, 0, name);
    assert.ok(now.screen > 35, `${name}: the screen left out ${now.screen} pictures in four seconds`);
    assert.ok(now.fps <= 52 && now.fps >= 40, `${name}: the line reads ${now.fps}`);
    // never more than the screen can have lost, and half of what it lost at the least
    assert.ok(now.lost <= Math.max(...now.screens) + 2 && now.lost >= 0.5 * now.screen, `${name}: ${now.lost} counted, ${now.screen} lost`);
    assert.ok(now.hitches >= 60 && now.by.gpu >= 0.9 * now.skips, `${name}: ${now.hitches} hitches, ${JSON.stringify(now.by)}`);
    assert.match(now.last.cause, /^the GPU was through with it \d+ ms after its frame, and with the one before \d+ ms after/);
    // (the levels of quality go by the runs: they are what they were)
    assert.equal(now.runs, before.runs);
  }
  // (two loads that differ by less than three quarters of a refresh: the screen may lose one and may not, and nothing is said)
  assert.equal(play({ card: threes(9, 4) }).skips, 0);
});

test('a card that takes as long with every picture only delays them: sixty, and no skip', () => {
  for (const hz of [60, 120]) for (const ms of [2, 6, 9, 12, 14, 16]) {
    const got = play({ hz, card: () => ms });
    assert.equal(got.fps, 60, `${ms} ms at ${hz} Hz: ${got.fps}`);
    assert.equal(got.lost, 0, `${ms} ms at ${hz} Hz: ${got.lost} lost`);
  }
});

test('a card and a script that waver by a few ms lose nothing, wherever the end of their work lies between two refreshes', () => {
  let v = 9;
  const roll = (span) => () => { v = (v * 1103515245 + 12345) % 2147483648; return span * (v / 2147483648 - 0.5); };
  for (const hz of [60, 120]) for (let ms = 3; ms <= 12.5; ms += 0.5) {
    const a = roll(1.6), b = roll(1.6), got = play({ hz, card: () => ms + a(), script: () => 3 + b() });
    assert.equal(got.lost, 0, `${ms} ms at ${hz} Hz: ${got.lost} lost`);
  }
});

test('one slow picture among even ones is one lost time, and a card that is ever fuller is told of as it falls behind', () => {
  const once = play({ card: (i) => (i === 120 ? 30 : 5) });
  assert.ok(once.lost >= 1 && once.lost <= 2, `${once.lost}`);
  // (each picture a little longer than the one before: no two of them differ by much, and by the end they are two refreshes later)
  const grows = play({ card: (i) => 3 + Math.max(0, Math.min(1, (i - 60) / 120)) * 12 });
  assert.ok(grows.lost >= 0.5 && grows.lost <= grows.screen + 1, `${grows.lost} counted, ${grows.screen} lost`);
});

test('a page that the browser holds back is counted by its clock, and not once more by its card', () => {
  for (const [heavy, light] of [[45, 4], [60, 4], [38, 12]]) {
    const got = play({ card: threes(heavy, light) });
    assert.ok(got.lost <= got.screen * 1.15 + 2, `${heavy} and ${light} ms: ${got.lost} counted, ${got.screen} lost on the screen`);
    assert.ok(got.lost >= 0.5 * got.screen, `${heavy} and ${light} ms: ${got.lost} counted, ${got.screen} lost on the screen`);
  }
  // a card too slow for sixty with every picture: the frames come as it is done with them, and the lag stays
  for (const ms of [18, 20, 24, 30]) {
    const full = play({ card: () => ms });
    assert.ok(Math.abs(full.lost - full.screen) <= 1 + 0.15 * full.screen, `${ms} ms: ${full.lost} counted, ${full.screen} lost on the screen`);
  }
});

test('Chrome holds a page back for a card that is behind, and its clock tells: the fences are WebKit\'s to ask', () => {
  const got = play({ card: threes(22, 5), late: false });
  assert.deepEqual([got.fps, got.skips, got.m.cardWaits()], [60, 0, 0]);
});

test('where the browser says when a picture was shown, that is the count, and the card is not looked at', () => {
  const got = play({ card: threes(22, 5), trust: true });
  assert.equal(got.m.cardWaits(), 0);
  assert.ok(got.skips > 20 && !got.by.gpu, `${got.skips} skips, ${JSON.stringify(got.by)}`);
});

test('the pace by itself: a lag that is known only between two looks counts for what it grew by at the least', () => {
  const p = createCardPace(), rule = { step: 8.33, lostAt: () => 0 }, at = (s) => 1000 + 16.67 * s;
  const give = (s, sent, source = 'a', seq = s + 1) => p.given(source, seq, s, at(s), at(s) + sent), seen = (s, after, source = 'a') => p.through(source, s + 1, at(s) + after, rule);
  assert.equal(p.waits(), 0);
  give(0, 4); assert.equal(p.waits(), 1);
  assert.deepEqual(seen(0, 8.5), []); assert.equal(p.waits(), 0);
  // open at the first look, through at the next one: it may have grown by a refresh, and by nothing. Nothing is counted, and the looks come closer
  give(1, 4); p.through('a', 1, at(1) + 8.5, rule);
  assert.deepEqual(seen(1, 16.9), []);
  give(2, 4); assert.equal(p.waits(), 2);
  assert.deepEqual(seen(2, 8.5), []);
  // open for so long that it must have grown
  give(3, 4); p.through('a', 3, at(3) + 20, rule);
  const [lost] = seen(3, 25);
  assert.equal(lost.s, 3); assert.ok(Math.abs(lost.ms - 8.33) < 0.01, `${lost.ms}`);
  assert.deepEqual([Math.round(lost.lag), Math.round(lost.before)], [25, 9]);
  // a picture of another painter's, a rest, and a painter that begins again know nothing of the one before
  give(4, 40, 'b', 1); assert.deepEqual(p.through('b', 1, at(4) + 60, rule), []);
  give(9, 40, 'b', 2); assert.deepEqual(p.through('b', 2, at(9) + 90, rule), []);
  give(10, 40, 'b', 1); assert.deepEqual(p.through('b', 1, at(10) + 190, rule), []);
  // the last picture of a motion was not looked at any more: what the next look says, two seconds on, is no lag
  give(20, 4, 'c', 1); p.through('c', 1, at(20) + 8, rule); give(21, 4, 'c', 2);
  assert.deepEqual(p.through('c', 2, at(21) + 2000, rule), []);
  give(142, 4, 'c', 3); assert.deepEqual(p.through('c', 3, at(142) + 8, rule), []);
  // a frame that drew nothing new gives nothing
  give(143, 4, 'c', 3); assert.equal(p.waits(), 0);
});

test('a card that is watched while pictures are being lost: what is counted is what would be without it, and of a late card more is known', () => {
  // (page-meter.js, watchCard; and WebKit begins every beat 0 to 5 ms late and each ninth by 7)
  const begun = (b) => (b % 9 === 8 ? 7 : (b * 2.7) % 5);
  for (const hz of [60, 120]) for (const card of [(i) => (i % 150 === 60 ? 45 : 3), () => 20, threes(hz === 60 ? 40 : 22, 5)]) {
    const [is, was] = [true, false].map((watches) => play({ hz, seconds: 6, script: () => 2, card, begun, watches })), [now, then] = [is, was].map((r) => r.m.runStats().cardLate);
    assert.deepEqual([is.lost, is.hitches, is.runs], [was.lost, was.hitches, was.runs], `${card} at ${hz} Hz`);
    assert.ok(is.lost >= 2 && now >= then, `${card} at ${hz} Hz: ${now} times, ${then} without`);
  }
});

test('a picture that the card is through with before it is due has cost nothing, however much longer it took than the one before', () => {
  // (it goes over in the frame after its own and is shown at the refresh after that: 33 ms at 60 Hz, which is an iPad's clock in Low Power Mode, and 16.7 at 120. Until Fri 1 Jan 2027 it was the growth alone that counted, by halves of a picture at 60 Hz, and a
  // picture that the page had begun 5 ms later than the one before, for a hand-over of 7 ms, was one)
  const of = (o) => { const { m } = play({ seconds: 6, watches: false, ...o }); return [m.stats().lostPictures, m.runStats().cardLate]; };
  for (const [hz, heavy] of [[60, 25], [60, 13], [120, 9]]) for (const every of [3, 7, 40]) assert.deepEqual(of({ hz, script: () => 2, card: (i) => (i % every === 1 ? heavy : 3) }), [0, 0], `one in ${every} of ${heavy} ms at ${hz} Hz`);
  for (const [hz, heavy, one] of [[60, 40, 1], [120, 20, 0.5]]) { const [lost, times] = of({ hz, watches: true, script: () => 2, card: (i) => (i % 20 === 1 ? heavy : 3) }); assert.ok(lost >= 8 * one && lost <= 18 * one && times >= 8, `one in 20 of ${heavy} ms at ${hz} Hz: ${lost} lost, late ${times} times`); }
  // and a page that now and then begins a picture later, with a quick card
  for (const hz of [60, 120]) assert.deepEqual(of({ hz, script: (i) => (i % 12 === 5 ? 9 : 2), card: () => 3 }), [0, 0], `begun 7 ms later at ${hz} Hz`);
});

test('how often the card was late, for a governor: each time once, however much it cost, and never a script\'s, a stop\'s or WebKit\'s own', () => {
  // (src/vsync.js, noteLateCard. What the governor makes of it: src/plan-late.js, lateness, and test/late-card.test.js)
  const said = (what) => play({ seconds: 6, ...what }).m.runStats(), times = (what) => said(what).cardLate;
  for (const hz of [60, 120]) {
    for (const ms of [2, 9, 13]) assert.equal(times({ hz, card: () => ms }), 0, `${ms} ms at ${hz} Hz`);
    for (const ms of [40, 60, 90]) assert.equal(times({ hz, card: (i) => (i % 100 === 60 ? ms : 5) }), 3, `three pictures of ${ms} ms at ${hz} Hz`);
    for (const ms of [40, 100, 400]) assert.equal(times({ hz, card: () => 5, script: (i) => (i % 100 === 60 ? ms : 4) }), 0, `a script of ${ms} ms at ${hz} Hz`);
  }
  // one that is too slow with every picture has a time in every five or six
  const slow = play({ seconds: 10, card: () => 20 }), { cardLate, cardSeen, frames } = slow.m.runStats();
  assert.ok(Math.abs(cardLate - slow.pictures / 6) < slow.pictures / 20, `${cardLate} times in ${slow.pictures} pictures`);
  // (and with nearly every picture it is known how soon it was through, which is what a level needs to know: governor.js, sampleSoft)
  assert.ok(cardSeen > 0.95 * frames, `${cardSeen} of ${frames}`);
  slow.m.reset();
  assert.equal(slow.m.runStats().cardLate, 0);
  // where the browser says when a picture was shown nobody asks the card, and Chrome says nothing of `cardSeen`
  assert.equal(times({ card: threes(22, 5), trust: true }), 0);
  const chrome = said({ card: () => 9, late: false });
  assert.deepEqual([chrome.cardLate, 'cardSeen' in chrome, chrome.atWork], [0, false, 0]);
});

test('the pace by itself: a lag that is only known better has paid for nothing, and owes nothing', () => {
  // (the looks at the first picture lie 26 ms apart, and those at the second within them, near their later end. That is no fall of the lag: the third, a refresh later than the second, costs one refresh, and not one and two thirds)
  const p = createCardPace(), step = 1000 / 60, rule = { step, due: 2 * step - 2, lostAt: () => 0 }, told = [];
  [[8, 34], [32, 33.5], [48.5, 50]].forEach(([atWork, through], s) => {
    const place = 1000 + s * step;
    p.given('a', s + 1, s, place, place + 5);
    p.through('a', s, place + atWork, rule);
    told.push(...p.through('a', s + 1, place + through, rule));
  });
  assert.deepEqual(told.map(({ s, ms }) => [s, +ms.toFixed(2)]), [[2, 16.67]]);
});

test('the pace by itself: what was seen of a card with a picture, and whether a longer lag was the card\'s or only begun late', () => {
  const p = createCardPace(), rule = { step: 8.33, lostAt: () => 0 };
  p.given('a', 1, 0, 1000, 1004);
  assert.equal(p.lagOf(0), 0, 'nobody has looked');
  p.through('a', 0, 1008.5, rule);
  assert.equal(p.lagOf(0), 8.5);
  p.through('a', 1, 1025, rule);
  assert.deepEqual([p.lagOf(0), p.lagOf(1), p.known()], [8.5, 0, 1]);
  // a look that only watches says how long the card is at work, and is no part of the count
  p.given('a', 2, 1, 1016.7, 1020);
  assert.deepEqual([p.watched('a', 1, 1030), p.watched('another', 1, 1031)], [true, false]);
  assert.ok(Math.abs(p.lagOf(1) - 13.3) < 1e-6, `${p.lagOf(1)}`);
  assert.equal(p.watched('a', 2, 1032), false);
  p.through('a', 2, 1033, rule);
  assert.ok(Math.abs(p.lagOf(1) - 13.3) < 1e-6 && p.waits() === 0, `${p.lagOf(1)}`);
  /** Sixty pictures of 5 ms, and one that is begun or takes `late` ms longer: what is told of it. */
  const toldOf = ({ begun = 0, takes = 0 }) => {
    const q = createCardPace(), told = [];
    for (let s = 0; s < 60; s++) {
      const place = 1000 + 16.67 * s, odd = s === 50, sent = place + 4 + (odd ? begun : 0), done = sent + 5 + (odd ? takes : 0);
      q.given('a', s + 1, s, place, sent);
      for (let at = place + 8.33; at < place + 16.6; at += 2) told.push(...q.through('a', at >= done ? s + 1 : s, at, rule));
      told.push(...q.through('a', done <= place + 16.67 ? s + 1 : s, place + 16.67, rule));
    }
    return told.map((x) => [x.s, x.isCards]);
  };
  assert.deepEqual(toldOf({}), []);
  assert.deepEqual(toldOf({ takes: 8 }), [[50, true]]);
  assert.deepEqual(toldOf({ begun: 8 }), [[50, false]]);
});

test('in Chrome the card is late where it was at work with the picture before as a late one was begun', () => {
  /** `seconds` of pictures 16.7 ms apart, one in `n` a refresh late, and the card at work with the one before at every beginning (`isBusy`) or at none. */
  const run = (isBusy, n) => {
    const m = createSyncMonitor({ targetHz: 60, late: false, trust: false });
    for (let i = 0, t = 1000; i < 300; i++) {
      t += 16.667 * (i % n === n - 1 ? 2 : 1);
      m.clock(t); if (i) m.handed(t, 0.6, 0.2);
      const s = m.frame('pattern', t, 60, 1);
      if (isBusy) m.cardBehind();
      m.ended(s, t + 4);
    }
    return m.runStats();
  };
  const busy = run(true, 10), idle = run(false, 10);
  assert.ok(busy.cardLate >= 27 && busy.cardLate <= 30 && busy.atWork > 290, JSON.stringify(busy));
  assert.deepEqual([idle.cardLate, idle.atWork], [0, 0]);
  assert.deepEqual([run(true, 1000).cardLate, run(true, 1000).lost], [0, 0], 'a card that is at work all the time and in time with each is not late');
});

// ---- the page's own wiring: a painter with fences and no timer

/** A context whose card is through with a fence at the time the test gives it. */
function fencesOf(clock) {
  const gl = {
    SYNC_GPU_COMMANDS_COMPLETE: 1, WAIT_FAILED: 2, ALREADY_SIGNALED: 3, TIMEOUT_EXPIRED: 4, asked: 0, takes: 5, free: 0,
    fenceSync() { gl.free = Math.max(gl.free, clock.now) + gl.takes; return { at: gl.free }; }, deleteSync() {},
    clientWaitSync(s) { gl.asked++; return s.at <= clock.now ? gl.ALREADY_SIGNALED : gl.TIMEOUT_EXPIRED; },
  };
  return gl;
}

/**
 * The page's own meter in WebKit, on a clock of 120 Hz, with a painter that has fences and no timer. run(pictures, takes, begun): so many
 * more, the i-th of which takes the card takes(i) ms; the b-th beat is begun begun(b) ms late.
 */
function pageInWebKit(t, painter) {
  const clock = { now: 1000 }, gl = fencesOf(clock);
  let onClock = null, timers = [], n = 0;
  t.mock.method(performance, 'now', () => clock.now);
  t.mock.method(loop, 'later', () => {});
  t.mock.method(loop, 'configure', (o) => { onClock = o.onClockEvent; });
  t.mock.method(globalThis, 'setTimeout', (fn, ms) => timers.push({ fn, at: clock.now + ms }));
  Object.defineProperty(globalThis.navigator, 'vendor', { value: 'Apple Computer, Inc.', configurable: true });
  t.after(() => { delete globalThis.navigator.vendor; });
  const meter = createPageMeter({ rootEl: { classList: { toggle() {}, add() {} } }, getPrint: () => ({ kind: 'quotient' }), getMotionPacer: () => null, getFrameDrawCount: () => 0, getSkipLog: () => null });
  meter.syncMon.setTargetHz(60);
  const mon = painter === 'its own fences' ? null : createGpuFrameMonitor(gl, { now: () => clock.now, installGlHooks: false }), fence = mon ? null : createGpuFenceTracker(gl, { now: () => clock.now });
  // (what was asked for between two beats comes when it is due, what is asked for meanwhile too)
  const upTo = (at) => {
    for (let q; (q = timers.filter((x) => x.at < at).sort((x, y) => x.at - y.at)[0]);) { timers = timers.filter((x) => x !== q); clock.now = Math.max(clock.now, q.at); q.fn(); }
  };
  const run = (pictures, takes, begun = () => 0) => {
    for (let i = 0; i < pictures; i++) for (let b = 0; b < 2; b++) {
      const beat = 1000 + (2 * n + b) * (1000 / 120) + begun(2 * n + b);
      upTo(beat);
      clock.now = beat + 0.2;
      onClock(beat, 0);
      if (n) meter.syncMon.handed(beat, 0.5);
      if (b) { n++; continue; }
      gl.takes = takes(n);
      if (mon) mon.beginFrame(true); else fence.poll();
      meter.recordFrame('pattern', beat, { hz: 120, div: 2 });
      clock.now = beat + 2;
      meter.noteGpuMetrics(mon ? mon.endFrame(true) : (fence.push(), fenceMetrics('clocks', fence, n + 1)), beat);
    }
  };
  return { sync: meter.syncMon, gl, run, told: () => (mon ? mon.getMetrics() : fenceMetrics('clocks', fence, 1)) };
}
for (const painter of ['its own fences', 'the frame monitor']) {
  test(`the page looks at its painter's fences in every frame, and between them only while that says too little: ${painter}`, (t) => {
    const { sync, gl, run, told } = pageInWebKit(t, painter);
    run(90, () => 5);
    assert.equal(sync.skips(), 0, 'an even card');
    const asked = gl.asked;
    run(60, () => 5);
    assert.ok(gl.asked - asked <= 60 * 3, `${gl.asked - asked} questions in 60 pictures`);
    run(90, threes(24, 4));
    assert.ok(sync.skips() >= 6, `${sync.skips()} skips`);
    assert.ok(sync.stats().causeCounts.gpu >= 6);
    assert.ok(sync.fpsLine() <= 54, `${sync.fpsLine()}`);
    // a report copies the painter's numbers, and not the way to its fences
    assert.equal(typeof told()._lookAtFences, 'function');
    assert.ok(!Object.keys(told()).includes('_lookAtFences') && !JSON.stringify(told()).includes('_look'));
  });
}
test('a frame that WebKit began late is no lost refresh, though the card was through with it so much later', (t) => {
  // (his iPad\'s clock as tools/check/motion/a-frame-that-webkit-began-late….mjs plays it: every beat begun 0 to 5 ms late and each ninth by 7,
  // and a card that is quick. For some hours of Mon 28 Dec 2026 the page looked at every picture as closely as at a late one, and the line read
  // 58 with two skips, where every picture had stood a sixtieth of a second)
  const { sync, gl, run } = pageInWebKit(t, 'its own fences');
  run(300, () => 1, (b) => (b % 9 === 8 ? 7 : (b * 2.7) % 5));
  assert.deepEqual([sync.skips(), sync.fpsLine()], [0, 60], JSON.stringify(sync.lastEvent()));
  assert.ok(gl.asked <= 300 * 2.2, `${gl.asked} questions in 300 pictures`);
});
test('while pictures are being lost the card is watched from the moment that it has one, and no more after four seconds without a loss', (t) => {
  const { sync, gl, run } = pageInWebKit(t, 'its own fences'), questionsIn = (pictures, takes) => { const was = gl.asked; run(pictures, takes); return (gl.asked - was) / pictures; };
  assert.ok(questionsIn(120, () => 7) <= 2.2);
  run(12, (i) => (i % 6 ? 7 : 30));
  assert.ok(sync.skips() >= 1, `${sync.skips()}`);
  assert.ok(questionsIn(60, () => 7) >= 3.5, 'every 2 ms while it is at work');
  run(300, () => 7);
  assert.ok(questionsIn(60, () => 7) <= 2.2);
});

test('a look between two frames leaves what the frame\'s own question told as it was', () => {
  const clock = { now: 0 }, gl = fencesOf(clock), f = createGpuFenceTracker(gl, { now: () => clock.now });
  assert.equal(f.look(), 0);
  gl.takes = 10;
  f.push(); clock.now = 4; f.push();
  assert.deepEqual(f.poll(), { inFlight: 2, queueMs: 4 });
  const was = f.stats();
  clock.now = 12;
  assert.equal(f.look(), 1);
  assert.deepEqual(f.stats(), was);
  clock.now = 30;
  assert.equal(f.look(), 2);
  assert.deepEqual(f.poll(), { inFlight: 0, queueMs: 0 });
  // (a context without fences has no picture to wait for)
  assert.equal(createGpuFenceTracker({}).look(), 0);
});

test('the numbers of the painter in sight come with the way to its fences, the Waves\' and the Ripples\' too', () => {
  const clock = { now: 0 }, f = createGpuFenceTracker(fencesOf(clock), { now: () => clock.now }), yes = () => true;
  const pane = { c2El: { width: 1376, height: 894 }, c3El: null, guests: { canvas: () => ({}), view: () => null }, getStage: () => null, getFrameDrawCount: () => 1, isShown3: () => false, isShown2: () => true };
  for (const label of ['fields-gl', 'waves-gl']) {
    const own = () => fenceMetrics(label, f, 1), renderer = { canvas: { className: label }, stats: () => ({ w: 1376, h: 894, frames: 3, fboPasses: 3, shutTaps: 40 }) };
    const flowOf = (getOwnMetrics) => createGpuReport({ ...pane, fluidy: yes, getDisc: () => ({}), getClocksView: () => null, getFluid: () => ({ hasDomain: yes, isActive: yes, standsIn: yes, getOwnGL: () => renderer, getOwnMetrics, getGpuMetrics: assert.fail }) })();
    const flow = flowOf(own), flat = createGpuReport({ ...pane, fluidy: () => false, getFluid: () => null, getClocksView: () => null, getDisc: () => ({ getGpuMetrics: own }) })();
    for (const m of [flow, flat]) { assert.equal(m.source, label); assert.equal(typeof m._lookAtFences, 'function', JSON.stringify(m)); }
    assert.equal(flow.renderW, 1376);
    // (a renderer whose context is away counts nothing, and says what it had. The engine that rests under it is never asked)
    const told = flowOf(() => null);
    assert.deepEqual([told.source, told.renderW, told.renderH, told.drawCalls, told.fboPasses, told.shutTaps, told.timerSupported], [label, 1376, 894, 1, 3, 40, false]);
  }
});
