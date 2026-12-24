// skip-account.test.js — the frames a second and the skips are one account (src/skip-account.js, src/vsync.js).
//
// His notes: "The, clock set to 2x is showing at 59 frames per second, but I'm not seeing any skips, so maybe the
// instrumentation is wrong. If it's 59 frames per second, then every [second] I expect a skip" (Fri 11 Dec 2026, 21:52);
// "It's showing 53 frames per second, but nothing is skipping, so I think the telemetry is wrong" (22:04); "It's jerky.
// It's like showing at 50-45 frames per second on my Chrome iPad" (Sat 12 Dec 2026, 08:30).
//
// The class: two numbers of one line that speak of the same frames. Swept here over the screens (48 to 240 Hz, a 120 Hz
// panel under a clock of 60), the rates (60 and native), the witnesses (the frame clock, the handover, the browser's own
// times on a phone, the GPU, the frame's work, the hand), and the times in which nothing is due (nothing moved, a rest,
// a hidden tab, the first frames). The other half is as old as the meter: "it's counting a lot of skips, but I just
// don't see them" (Tue 8 Dec 2026, 13:27), so a clock that jitters and loses nothing must count nothing.

import test from 'node:test';
import assert from 'node:assert/strict';
import { createSkipAccount, wholeRate } from '../src/skip-account.js';
import { createSyncMonitor, defaultSlowScreens } from '../src/vsync.js';
import { createMotionPacer } from '../src/vendor/motion/motion-60hz.js';
import { attachFastStepUpPacer } from '../src/loop.js';

const T = 1000 / 60, H = 1000 / 120;
const times = (n, f) => Array.from({ length: n }, (_, i) => f(i));
function dice(seed) {
  let s = seed >>> 0;
  const rnd = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
  return { rnd, gauss: () => Math.sqrt(-2 * Math.log(rnd() || 1e-9)) * Math.cos(2 * Math.PI * rnd()) };
}

/**
 * Pictures on the refreshes of a screen: `stood` how many steps of 1/120 s each stands, `begun(i)` how many ms after its
 * refresh the browser began with the frame of the i-th (in WebKit that is the frame's time). The intervals a page sees.
 */
function onScreen(stood, begun = () => 0) {
  let was = begun(0);
  return stood.map((n, i) => { const b = begun(i + 1), gap = n * H + b - was; was = b; return gap; });
}

/**
 * The page's meter on the beats of a frame clock, in the page's own order: the beat, the handover of the picture drawn
 * before it, the next picture. `draw`: the pacer draws in this beat; `still`: the loop found that nothing had moved.
 * `seconds` gets, for each second of motion, the rate on the line and the skips counted in it.
 */
function meter({ hz = 60, every = 1, native = false, trust = false, maxClockHz = 240, slowScreens = true } = {}) {
  const mon = createSyncMonitor({ targetHz: native ? 0 : 60, trust, maxClockHz, slowScreens }), seconds = [];
  let from = 0, was = 0, serial = -1, last = 0;
  return {
    mon, seconds,
    beat(t, { late = 0.4, draw = true, still = false, restedMs = 0 } = {}) {
      mon.clock(t, restedMs);
      mon.handed(t, late);
      if (still) mon.idle(t); else if (draw) serial = mon.frame('pattern', t, hz, every);
      if (!from) from = t;
      if (t - from >= 999.9) { seconds.push([mon.fpsLine(t), mon.skips() - was]); was = mon.skips(); from = t; }
      last = t;
      return serial;
    },
    /** Pictures at these intervals (ms), one after the other. */
    play(gaps, opts = {}) {
      let t = last || 1000;
      if (!last) this.beat(t, opts);
      for (const g of gaps) {
        // (at 60 on 120 Hz the clock beats between two pictures too, and the pacer draws nothing in it)
        if (every > 1) for (let k = 1; k < Math.round(g / H); k++) this.beat(t + k * H, { ...opts, draw: false });
        this.beat((t += g), opts);
      }
      return t;
    },
  };
}
/** Each second's rate and skips make the full rate, give or take the part of a picture that one of them has and the other not yet. */
function agree(seconds, full = 60, slack = 1) {
  assert.ok(seconds.length >= 3, `${seconds.length} seconds`);
  const off = seconds.filter(([fps, k]) => Math.abs(fps + k - full) > slack);
  assert.deepEqual(off, [], `rate and skips of each second make ${full}: ${seconds.map((s) => s.join('+')).join(' ')}`);
}
const mean = (list) => list.reduce((a, b) => a + b, 0) / list.length;
const round = (x) => Math.round(100 * x) / 100;

test('59 a second is one skip a second, 53 is seven, and 60 is none: on a 60 Hz screen, and at 60 on a screen of 120 Hz', () => {
  for (const [hz, every] of [[60, 1], [120, 2]]) for (const k of [0, 1, 2, 3, 5, 7, 10, 15, 20, 30]) {
    const m = meter({ hz, every });
    // (k pictures of the second's sixty left out, spread over it: the one before each stands for two)
    for (let s = 0; s < 8; s++) { const left = new Set(times(k, (j) => Math.floor(((j + 0.5) * 60) / k))); let gap = 0; for (let i = 0; i < 60; i++) { gap += T; if (!left.has(i)) { m.play([gap]); gap = 0; } } if (gap) m.play([gap]); }
    const seen = m.seconds.slice(1);
    for (const [fps, skips] of seen) {
      assert.ok(Math.abs(fps - (60 - k)) <= 1 && Math.abs(skips - k) <= 1, `${hz}/${every}, ${k} a second left out: ${fps} fps, ${skips} skips`);
    }
    agree(seen);
    const st = m.mon.stats();
    assert.equal(st.skips, Math.round(st.lostPictures), 'whole pictures: as many skips as pictures lost');
    if (k === 0) assert.deepEqual([st.skips, st.fpsLine, st.events.length], [0, 60, 0]);
  }
});

test('a picture that stands for three refreshes of a 120 Hz screen is seen, lowers the rate and is counted', () => {
  // [pictures of 25 ms, of how many], the rate and the skips of a second
  for (const [each, of, fps, skips] of [[1, 60, 59, 1], [1, 10, 57, 3], [1, 2, 48, 12], [1, 1, 40, 20]]) {
    for (const [hz, every] of [[120, 2], [60, 1]]) {      // (a phone's browser, and an iPad's, may say 60 on a panel of 120 Hz)
      const m = meter({ hz, every });
      m.play(times(700, (i) => (i % of < each ? 3 * H : T)));
      const seen = m.seconds.slice(1);
      agree(seen);
      assert.ok(Math.abs(mean(seen.map((s) => s[0])) - fps) <= 0.7, `one in ${of}: ${seen.map((s) => s.join('+')).join(' ')}, wanted ${fps}`);
      assert.ok(Math.abs(mean(seen.map((s) => s[1])) - skips) <= 0.7, `one in ${of}: ${seen.map((s) => s.join('+')).join(' ')}, wanted ${skips} skips`);
      const { by } = m.mon.stats().stood, judged = by.reduce((a, b) => a + b, 0);
      assert.ok(Math.abs(by[3] - judged / of) <= 2, `and the table has them: ${by}`);
    }
  }
  // one alone: half a picture's time, which is a skip that has begun; the next one within the second fills it up
  const m = meter({ hz: 120, every: 2 });
  const now = () => [m.mon.skips(), round(m.mon.stats().lostPictures), m.mon.fpsLine()];
  m.play([...times(60, () => T), 25, ...times(20, () => T)]);
  assert.deepEqual(now(), [1, 0.5, 59]);
  m.play([25, ...times(10, () => T)]);
  assert.deepEqual(now(), [1, 1, 59]);
  m.play([...times(80, () => T), 25]);
  assert.deepEqual(now(), [2, 1.5, 59], 'and one a second later is one of its own');
});

test('his iPad of Sat 12 Dec 2026, 08:30: every sixth picture stands 25 ms and its clock says 22.7, where the meter until then counted none', () => {
  // (the picture before it was begun 2.3 ms after its refresh. 23.3 ms was the limit)
  const m = meter({ hz: 120, every: 2, maxClockHz: 120 });
  const gaps = onScreen(times(720, (i) => (i % 6 === 3 ? 3 : 2)), (i) => (i % 6 === 3 ? 2.3 : 0));
  assert.equal(round(Math.max(...gaps)), 22.7);
  m.play(gaps);
  agree(m.seconds.slice(1));
  assert.ok(m.seconds.slice(1).every(([fps, k]) => fps >= 54 && fps <= 56 && k >= 4 && k <= 6), m.seconds.map((s) => s.join('+')).join(' '));
  assert.equal(m.mon.runStats().skips, 0, 'a run of late frames, the older count, has none');
  assert.equal(m.mon.stats().skipRuns, 0);
});

test('the account finds the pictures that the screen left out and no other, however late the browser begins with its frames', () => {
  for (const [hz, every] of [[120, 2], [60, 1]]) for (const part of [0, 0.02, 0.1, 0.3]) {
    for (const [name, begun] of Object.entries({
      'on the beat': () => () => 0,
      'up to 2 ms after it': (d) => () => 2 * d.rnd(),
      'up to 4 ms after it': (d) => () => 4 * d.rnd(),
      'mostly half a ms after it, now and then 5': (d) => () => Math.min(5, -0.5 * Math.log(d.rnd() || 1e-9)),
    })) {
      // (a screen of 60 Hz has no half steps)
      const d = dice(17), stood = times(3000, (i) => (i > 10 && d.rnd() < part ? (hz === 60 ? 4 : 3) : 2));
      const m = meter({ hz, every });
      m.play(onScreen(stood, begun(d)));
      const truth = stood.reduce((a, n) => a + (n - 2) / 2, 0), st = m.mon.stats();
      assert.ok(Math.abs(st.lostPictures - truth) <= 1 + 0.01 * truth, `${hz} Hz, ${100 * part} %, ${name}: ${st.lostPictures} pictures lost, ${truth} in truth`);
      agree(m.seconds.slice(1));
    }
  }
});

/*
 * His episodes, from what the telemetry kept of them: the frames, the time they took, the late ones it listed (ms, by
 * the clock), and the skips it counted. The listed ones do not fill the time: the other late frames were under the old
 * limit of 23.3 ms, or within four frames of a listed one, and are given here as 22.7 ms, where the report has the 95th
 * of a hundred (22.7 and 23.4).
 */
const HIS = [
  { id: 13067, frames: 105, ms: 2003, counted: 2, late: [158.48] },
  { id: 13068, frames: 842, ms: 14731, counted: 17, late: [30.96, 41.92, 27.04, 28.92, 28.68, 27.44, 45.98, 30.4, 30.58, 30.2, 26.58, 24.76] },
  { id: 13069, frames: 956, ms: 17214, counted: 21, late: [26.1, 23.78, 30.08, 24.74, 24.08, 25.02, 27.94, 23.68, 24.42, 24.46, 24.86, 23.84] },
  { id: 13070, frames: 531, ms: 9089, counted: 1, late: [23.7] },
];

test('the episodes of his iPad of Sat 12 Dec 2026, 08:27 to 08:30: what the rate says is missing, the skips say too', () => {
  for (const ep of HIS) {
    const missing = ep.ms / T - ep.frames, stood = times(ep.frames, () => 2), begun = new Map();
    let left = Math.round(2 * missing);      // (steps of 1/120 s that the late pictures stood too long)
    const late = [];
    for (const g of ep.late) { const n = Math.round(g / H); late.push([n, g - n * H]); left -= n - 2; }
    for (; left > 0; left--) late.push([3, 22.7 - 3 * H]);
    const apart = (ep.frames - 14) / late.length;
    late.forEach(([n, off], k) => { const i = 10 + Math.floor(k * apart); stood[i] = n; begun.set(i + (off > 0 ? 1 : 0), Math.abs(off)); });
    const m = meter({ hz: 120, every: 2, maxClockHz: 120 });
    m.play(onScreen(stood, (i) => begun.get(i) || 0));
    const st = m.mon.stats();
    assert.ok(Math.abs(st.lostPictures - missing) <= 1.5, `${ep.id}: ${st.lostPictures} pictures lost, ${missing.toFixed(1)} missing from the rate`);
    assert.ok(Math.abs(st.skips - missing) <= 3, `${ep.id}: ${st.skips} skips, ${missing.toFixed(1)} missing`);
    assert.ok(st.skips > 2 * ep.counted, `${ep.id}: ${st.skips} skips where ${ep.counted} were counted`);
    if (m.seconds.length > 3) agree(m.seconds.slice(1));
  }
});

test('his Clocks of Fri 11 Dec 2026, 21:52, and his Scrolls of 22:04', () => {
  // 477 frames with four late ones, the first three within 2 s: 59 on the line in those seconds, and a skip for each
  const clocks = meter();
  clocks.play([...times(60, () => T), 29.52, ...times(47, () => T), 24.38, ...times(60, () => T), 27.7, ...times(90, () => T), 26.34, ...times(214, () => T)]);
  agree(clocks.seconds);
  assert.deepEqual([...new Set(clocks.seconds.map((s) => s.join('+')))].sort(), ['59+1', '60+0']);
  // 98 frames, a drag, a turn and a zoom: the line stood at 53 with seven counted, and ten pictures had been left out
  const scrolls = meter(), gaps = times(97, () => T);
  [[20, 85.58], [38, 31.92], [52, 31.98], [58, 36.18], [66, 33.46], [74, 33.22], [88, 33.08]].forEach(([i, g]) => { gaps[i] = g; });
  const t = scrolls.play(gaps);
  const st = scrolls.mon.stats();
  assert.equal(st.skips, 10);
  agree([...scrolls.seconds, scrolls.seconds.at(-1), scrolls.seconds.at(-1)]);
  assert.ok(st.fpsLine >= 53 && st.fpsLine <= 56, `${st.fpsLine} at the end of the motion`);
  // "It's showing 53 frames per second, but nothing is skipping": at rest the line had kept the last motion's number. Once
  // the last skip is no longer news, none is missing, and the line says so
  assert.equal(scrolls.mon.fpsLine(t + 300), st.fpsLine);
  assert.equal(scrolls.mon.fpsLine(t + 2000), 60);
  scrolls.mon.rest('pattern');
  assert.equal(scrolls.mon.fpsLine(t + 60_000), 60);
});

test('a clock that jitters and loses nothing counts nothing, and the line reads the full rate', () => {
  const quiet = (name, m, full = 60, most = 0) => {
    const st = m.mon.stats();
    assert.ok(st.skips <= most, `${name}: ${st.skips} skips of ${st.frames} frames`);
    if (!most) assert.deepEqual([...new Set(m.seconds.map((s) => s.join('+')))], [`${full}+0`], name);
  };
  for (const [hz, every] of [[60, 1], [120, 2]]) {
    for (const sd of [0.1, 0.3, 1]) {      // either way of the beat (a clock read a little early or late)
      const d = dice(7), m = meter({ hz, every });
      let was = 0;
      m.play(times(3000, () => { const n = Math.max(-2.5, Math.min(2.5, sd * d.gauss())), g = T + n - was; was = n; return g; }));
      quiet(`${hz}/${every}, a clock off by ${sd} ms`, m);
    }
    for (const most of [1, 2, 3, 4]) {     // WebKit: a frame's time is when the browser began with it, up to so much after the refresh
      const d = dice(11), m = meter({ hz, every });
      let was = 0;
      m.play(times(3000, () => { const n = most * d.rnd(), g = T + n - was; was = n; return g; }));
      quiet(`${hz}/${every}, frames begun up to ${most} ms late`, m);
    }
  }
  for (const own of [59.94, 60.1]) { const m = meter(); m.play(times(3000, () => 1000 / own)); quiet(`a screen of ${own} Hz`, m); }
  // whole milliseconds (Firefox, and a browser that guards its clock): 16, 17, 17
  for (const [hz, every] of [[60, 1], [120, 2]]) { const m = meter({ hz, every }); m.play(times(3000, (i) => Math.round((i + 1) * T) - Math.round(i * T))); quiet(`${hz}/${every}, a clock of whole milliseconds`, m); }
  // forced to 120 Hz for a few beats under a finger, 8.3 ms and 16.7 by turns: the 60 Hz budget is met (Wed 9 Dec 2026, 10:13)
  const burst = meter({ hz: 120, every: 1 });
  burst.play(times(1200, (i) => (i % 90 < 8 ? H : T)));
  quiet('a burst at 120', burst);
});

test('a frame a little late for a time, one after the other, loses pictures though none of them is late by itself', () => {
  // 18.9 ms a picture: 52.9 a second. No limit for one frame sees it, and his eye does
  const m = meter({ hz: 120, every: 2 });
  m.play(times(900, () => 18.9));
  agree(m.seconds.slice(1));
  assert.ok(m.seconds.slice(1).every(([fps]) => fps >= 51 && fps <= 54), m.seconds.map((s) => s.join('+')).join(' '));
});

test('a page held back to a steady 46 to 50 pictures a second from its first frame on is slow, and no screen of 48 or 50 Hz', () => {
  // "It's like showing at 50-45 frames per second on my Chrome iPad" (Sat 12 Dec 2026, 08:30). A link opens on a heavy view
  // with no calm stretch before it, and in WebKit, where a frame's time is when the browser began with it, the beat of a
  // page that its GPU holds back is as even as a screen's: the line said "50 fps, 0 skips" of it
  const ios = 'AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/159.0 Mobile/15E148 Safari/604.1';
  for (const [name, nav, can] of [
    ['the iPad, Chrome', { userAgent: `Mozilla/5.0 (iPad; CPU OS 26_2 like Mac OS X) ${ios}`, vendor: 'Apple Computer, Inc.' }, false],
    ['the iPad that asks for the desktop page', { userAgent: `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) ${ios}`, vendor: 'Apple Computer, Inc.', maxTouchPoints: 5 }, false],
    ['the laptop, Safari', { userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Safari/605.1.15', vendor: 'Apple Computer, Inc.' }, false],
    ['the phone', { userAgent: 'Mozilla/5.0 (Linux; Android 17; Pixel 9 Pro XL) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Mobile Safari/537.36', vendor: 'Google Inc.' }, false],
    ['the laptop, Chrome', { userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36', vendor: 'Google Inc.' }, true],
  ]) assert.equal(defaultSlowScreens(nav), can, name);
  for (const [hz, every] of [[60, 1], [120, 2]]) for (const ms of [19.9, 20, 20.3, 20.8, 21, 21.5, 22]) {
    const d = dice(5), m = meter({ hz, every, maxClockHz: 120, slowScreens: false });
    let t = 1000;
    for (let i = 0; i < 500; i++) m.beat((t += ms + 0.5 * (d.rnd() - 0.5)), { late: 1.3 });      // (the browser asks for no frame but the ones it can take)
    const seen = m.seconds.slice(1);
    agree(seen);
    assert.ok(Math.abs(mean(seen.map((s) => s[0])) - 1000 / ms) <= 1, `${hz}/${every}, a picture every ${ms} ms: ${seen.map((s) => s.join('+')).join(' ')}`);
    assert.equal(m.mon.stats().fpsFull, 60);
  }
});

test('every screen, by the page\'s own pacer: what it draws of a second and what it left out are told together', () => {
  for (const rate of ['60hz', 'native']) for (const hz of [48, 50, 60, 72, 75, 90, 100, 120, 144, 165, 240]) {
    const pacer = attachFastStepUpPacer(createMotionPacer({ rate }), { maxClockHz: 240 });
    const m = meter({ native: rate === 'native' }), own = 1000 / hz;
    for (let k = 0; k < 40; k++) pacer.observeTs(1000 + k * own);
    pacer.resetCadence();
    let drawn = 0;
    const secs = 8;
    for (let k = 0; k < secs * hz; k++) {
      const t = 2000 + k * own, r = pacer.step(t);
      m.beat(t, { draw: false });      // (the beat and its handover; the picture, if one is drawn in it, below)
      if (r.draw) { const s = pacer.snapshot(); drawn++; m.mon.frame('pattern', t, s.hz, s.div); }
    }
    const st = m.mon.stats(), seen = m.seconds.slice(2);
    agree(seen, st.fpsFull);
    assert.ok(Math.abs(mean(seen.map((s) => s[0])) - drawn / secs) <= 1, `${hz} Hz ${rate}: ${drawn / secs} drawn a second, the line reads ${seen.map((s) => s.join('+')).join(' ')}`);
  }
});

test('in the native rate a refresh of the screen is a picture\'s time', () => {
  const m = meter({ hz: 120, every: 1, native: true });
  m.play(times(1200, (i) => (i % 120 === 60 ? 2 * H : H)));
  assert.deepEqual([...new Set(m.seconds.slice(1).map((s) => s.join('+')))], ['119+1']);
  assert.equal(m.mon.stats().fpsFull, 120);
});

test('a picture handed over late is a picture short, though the frame clock was on time', () => {
  // at 60 Hz the old picture stays for the whole refresh, whatever the lateness: every thirtieth one 9 ms late
  let m = meter(), t = 1000;
  for (let i = 0; i < 600; i++, t += T) m.beat(t, { late: i % 30 === 29 ? 9 : 0.4 });
  agree(m.seconds.slice(1));
  assert.deepEqual([...new Set(m.seconds.slice(1).map((s) => s.join('+')))], ['58+2']);
  // at 60 on 120 Hz a picture 7 ms late misses one of its two refreshes
  m = meter({ hz: 120, every: 2 }); t = 1000;
  for (let i = 0; i < 1200; i++, t += H) m.beat(t, { late: i % 60 === 7 ? 7 : 0.4, draw: i % 2 === 0 });      // (the beat after the picture's own takes it)
  agree(m.seconds.slice(1));
  assert.ok(m.mon.skips() >= 9, `${m.mon.skips()} skips of 20 half pictures`);
  // late by less than a third of a picture's time is in time for both
  m = meter(); t = 1000;
  for (let i = 0; i < 600; i++, t += T) m.beat(t, { late: 5 });
  assert.equal(m.mon.skips(), 0);
});

test('a page that was held up for long is short of those pictures for the second after it, as Chrome tells it and as WebKit does', () => {
  // Chrome had asked for a frame when the page was held up: that frame keeps the time it was asked at, and is late by all
  // of it. WebKit's next frame has the time at which it begins. Ninety frames, then 150 ms with nothing new
  for (const chrome of [true, false]) {
    const m = meter();
    let t = 1000;
    for (let i = 0; i < 90; i++, t += T) m.beat(t);
    const held = 9 * T;
    if (chrome) { m.beat(t, { late: held }); t += held + T; } else t += held;
    m.beat(t);
    const lost = 60 - m.mon.fpsLine(t), from = t;
    assert.ok(lost >= 8 && lost <= 10 && m.mon.skips() === lost, `${lost} short, ${m.mon.skips()} skips`);
    while (t < from + 940) { m.beat((t += T)); assert.equal(m.mon.fpsLine(t), 60 - lost, `${Math.round(t - from)} ms after it`); }
    while (t < from + 1100) m.beat((t += T));
    assert.equal(m.mon.fpsLine(t), 60);
    assert.equal(m.mon.skips(), lost);
  }
  // a computer that slept for an hour had no hour of pictures to show
  const m = meter();
  let t = 1000;
  for (let i = 0; i < 90; i++, t += T) m.beat(t);
  m.beat(t, { late: 3.6e6 });
  for (let i = 0; i < 90; i++) m.beat((t += T) + 3.6e6);
  assert.deepEqual([m.mon.skips(), m.mon.fpsLine()], [0, 60]);
});

test('on a phone the browser\'s own times are the count: half a picture late, one never shown, and the page\'s lateness when no time comes', () => {
  // Chrome on Android gives them in steps of 4 ms, some 60 ms after the frame
  const shownAt = (t, off = 0) => Math.round((t + 58 + off) / 4) * 4;
  const go = (n, f) => {
    const m = meter({ hz: 60, every: 1, trust: true }), later = [];
    let t = 1000;
    for (let i = 0; i < n; i++, t += T) {
      const s = m.beat(t);
      later.push([s, f(i, t)]);
      if (later.length > 4) { const [a, at] = later.shift(); if (at) m.mon.presented(a, at); }
    }
    return m;
  };
  let m = go(600, (i, t) => shownAt(t));
  assert.equal(m.mon.stats().by, 'shown');
  assert.deepEqual([m.mon.skips(), m.mon.stats().lostPictures], [0, 0], 'times in steps of 4 ms lose nothing');
  m = go(600, (i, t) => shownAt(t, i % 60 === 30 ? T : 0));      // one a second stays for two refreshes, the next comes with it
  agree(m.seconds.slice(1));
  assert.ok(Math.abs(mean(m.seconds.slice(1).map((s) => s[1])) - 1) <= 0.35, m.seconds.map((s) => s.join('+')).join(' '));
  m = go(900, (i, t) => shownAt(t, i % 20 < 10 ? H : 0));         // half a picture late, for a while and back: three of them a second
  agree(m.seconds.slice(1));
  assert.ok(m.mon.stats().lostPictures > 10, `${m.mon.stats().lostPictures} pictures lost`);
  // the page 9 ms late with each thirtieth, and the pictures in time on the screen all the same: nothing is counted
  const own = (hand) => {
    const p = meter({ hz: 60, every: 1, trust: true }), later = [];
    let t = 1000;
    for (let i = 0; i < 600; i++, t += T) { const s = p.beat(t, { late: i % 30 === 29 ? 9 : 0.4 }); later.push([s, shownAt(t)]); if (hand && later.length > 4) p.mon.presented(...later.shift()); }
    return p;
  };
  assert.equal(own(true).mon.skips(), 0);
  // and where the browser never says a word of them, the page's own lateness is the count
  const dumb = own(false);
  assert.equal(dumb.mon.stats().by, 'handover');
  assert.ok(dumb.mon.skips() >= 16, `${dumb.mon.skips()} skips of 20 late handovers`);
});

test('nothing is due while nothing moves, after a rest, in a hidden tab or in the first frames of a motion', () => {
  // a slow motion: the loop finds something new at every third beat only
  let m = meter(), t = 1000;
  for (let i = 0; i < 900; i++, t += T) m.beat(t, { still: i % 3 !== 0 });
  assert.equal(m.mon.skips(), 0);
  assert.ok(m.mon.stats().frames > 290);
  // a frame lost while the hand stood: one refresh after the last beat that had nothing, and it counts
  m = meter(); t = 1000;
  for (let i = 0; i < 200; i++, t += i === 150 ? 2 * T : T) m.beat(t, { still: i % 10 === 5 });
  assert.equal(m.mon.skips(), 1);
  // the Unfold rests 0.9 s between two tiles and asks for no frame meanwhile (episodes 12935 and 12939 of his iPad had a
  // skip of 55 refreshes for each such rest). A page that is stuck for as long waits for its frame all the while
  for (const [rested, skips] of [[900, 0], [0, 54]]) {
    m = meter(); t = 1000;
    for (let i = 0; i < 100; i++, t += T) m.beat(t);
    t += 900;
    m.beat(t, { restedMs: rested });
    for (let i = 0; i < 100; i++) m.beat((t += T));
    assert.equal(m.mon.skips(), skips, `after 0.9 s, ${rested ? 'at rest' : 'stuck'}`);
    assert.equal(m.mon.fpsLine(t + 2000), 60);
  }
  // the tab out of sight for half a second and back
  m = meter(); t = m.play(times(100, () => T));
  m.mon.away();
  m.play([520, ...times(60, () => T)]);
  assert.equal(m.mon.skips(), 0);
  // a pause of more than a second is the end of a motion; the first frames of the next are in neither number
  m = meter(); t = m.play(times(100, () => T));
  m.play([1400, 3 * T, 2 * T, ...times(60, () => T)]);
  assert.equal(m.mon.skips(), 0);
  assert.equal(m.mon.fpsLine(), 60);
});

test('one lateness told by several witnesses is lost once', () => {
  const late = (say) => {
    const m = meter();
    let t = 1000;
    for (let i = 0; i < 60; i++, t += T) m.beat(t);
    t += T;                                     // one refresh lost: 33.3 ms
    const s = m.beat(t);
    say(m.mon, s, t);
    for (let i = 0; i < 60; i++) m.beat((t += T));
    return m.mon.stats();
  };
  const alone = late(() => {});
  assert.deepEqual([alone.skips, alone.lostPictures], [1, 1]);
  for (const [name, say] of Object.entries({
    'the GPU': (mon, s, t) => mon.noteGpuOverrun(t, 31, T),
    'its queue': (mon, s, t) => mon.noteGpuQueue(t, 2, 34, T),
    'the frame\'s work': (mon, s, t) => mon.ended(s, t + 30),
    'the hand': (mon, s, t) => { mon.noteDragFrame(t - 2 * T, { holding: true, moving: true, stepPx: 9 }); mon.noteDragFrame(t, { holding: true, moving: true, stepPx: 18 }); },
    'a helper that watches the screen': (mon, s, t) => mon.screen(t + 2.5 * T, 1),
  })) { const st = late(say); assert.deepEqual([st.skips, st.lostPictures], [1, 1], `the clock, and ${name}`); }
  // a witness alone is taken at its word, for one picture at the most
  const m = meter();
  let t = m.play(times(60, () => T));
  assert.ok(m.mon.noteGpuOverrun(t, 48, T));
  assert.deepEqual([m.mon.skips(), m.mon.stats().lostPictures], [1, 1]);
});

/**
 * Chrome on a screen of 60 Hz, where each picture takes some time that the next one has to wait for: `script(i)` ms of the
 * page's own, drawn ahead, or `gpu(i)` ms of the GPU's, whose last two pictures the browser waits for. A frame that cannot
 * begin when it is due keeps its time and is handed over late, and one that waits for longer than a refresh takes the place
 * of the next. Gives the seconds (rate and skips) and how many pictures came in each, which is what the screen showed.
 */
function loaded({ script = () => 3, gpu = () => 0, secs = 10 }) {
  const m = meter(), came = [], done = [];
  let tick = 60, free = 0, gpuFree = 0, n = 0;
  for (let i = 0; tick < 60 + secs * 60; i++) {
    const t = tick * T, begun = Math.max(t, free, done.length > 1 ? done[done.length - 2] : 0);
    const s = m.beat(t, { late: begun + 0.6 - t });
    free = begun + 0.6 + script(i);
    m.mon.ended(s, free);
    if (gpu(i) > 0) { if (i > 1) m.mon.noteGpuOverrun(t, gpu(i - 2), T); gpuFree = Math.max(gpuFree, free) + gpu(i); done.push(gpuFree); }
    tick = begun >= t + T ? Math.floor(begun / T + 1e-6) + 1 : tick + 1;
    n++;
    if (m.seconds.length > came.length) { came.push(n); n = 0; }
  }
  return { mon: m.mon, seconds: m.seconds.slice(1), came: came.slice(1) };
}

test('a load a little over a picture\'s time, the script\'s or the GPU\'s: the line reads the rate at which the pictures come', () => {
  // 18 ms in every picture where 16.7 are there loses one in twelve. Each of them says that it was too much, and the rate
  // read 48 of 57 for it: what the clock and the handovers have timed is the whole of it
  for (const [what, o] of [['script', (ms) => ({ script: () => ms })], ['GPU', (ms) => ({ gpu: () => ms })]]) for (const ms of [12, 15, 17, 17.6, 18, 19, 20, 22, 25, 30]) {
    const { seconds, came } = loaded(o(ms)), said = `${ms} ms of ${what} a picture: ${seconds.map((s) => s.join('+')).join(' ')}, ${came.join(' ')} came`;
    agree(seconds, 60, 2);
    // (the line writes whole numbers and never one too many, so it is half a picture low in the mean)
    assert.ok(Math.abs(mean(seconds.map((s) => s[0])) + 0.5 - mean(came)) <= 1, said);
  }
  // one long drawing in thirty: 20 ms of it are handed over 5 ms late, which is in time for its refresh, and 35 ms are not
  for (const [ms, lost] of [[18, 0], [20, 0], [35, 2]]) {
    const { seconds } = loaded({ script: (i) => (i % 30 === 17 ? ms : 3) });
    agree(seconds);
    assert.ok(Math.abs(mean(seconds.map((s) => s[1])) - lost) <= 0.35, `${ms} ms twice a second: ${seconds.map((s) => s.join('+')).join(' ')}`);
  }
  // drawn inside the browser's call (sync=direct) there is no handover to say so, and the work's own word is the count
  const m = createSyncMonitor({ targetHz: 60 });
  for (let i = 0, t = 1000; i < 60; i++, t += T) { m.clock(t); m.ended(m.frame('pattern', t, 60, 1), t + (i === 40 ? 21 : 3)); }
  assert.equal(m.skips(), 1);
});

test('the governor is told the pictures lost beside the runs of late frames, but for those that the page\'s own script cost', () => {
  // (his ask of Wed 23 Dec 2026 about the pictures lost: src/plan-late.js. Late frames side by side are one run, five of them at the most:
  // a card that is late in every frame has a run in every five, whether half of its pictures are lost or four of five)
  for (const of of [2, 3, 5]) {
    const m = meter();
    m.play(times(20, () => T));
    m.play(times(120, () => of * T));
    const { skips, lost } = m.mon.runStats();
    assert.equal(lost, m.mon.skips(), `one picture drawn of ${of}`);
    assert.ok(lost >= 118 * (of - 1) && skips <= 25, `one picture drawn of ${of}: ${lost} lost, in ${skips} runs`);
  }
  // the script's 21 ms leave a picture out, and no smaller picture mends that
  const m = createSyncMonitor({ targetHz: 60 });
  for (let i = 0, t = 1000; i < 60; i++, t += T) { m.clock(t); m.ended(m.frame('pattern', t, 60, 1), t + (i === 40 ? 21 : 3)); }
  assert.deepEqual([m.skips(), m.runStats().lost], [1, 0]);
});

test('whatever comes, the two numbers agree second by second, and no count goes back', () => {
  for (const [hz, every, native] of [[60, 1, false], [120, 2, false], [120, 1, true], [90, 1, true], [60, 1, true]]) for (const seed of [3, 5, 8, 13]) {
    const d = dice(seed), m = meter({ hz, every, native }), beat = 1000 / hz, full = native ? hz : 60;
    let t = 1000, k = 0, skips = 0, lost = 0;
    for (let i = 0; i < 12 * hz; i++) {
      t += beat * (d.rnd() < 0.03 ? 1 + Math.floor(3 * d.rnd()) : 1);
      m.beat(t + 1.5 * d.rnd(), { draw: k++ % every === 0, late: d.rnd() < 0.02 ? 12 * d.rnd() : 0.5 });
      const st = m.mon.skips();
      assert.ok(st >= skips, 'the count never goes back');
      skips = st;
    }
    const st = m.mon.stats();
    lost = st.lostPictures;
    assert.ok(st.skips >= lost - 1e-6, `${st.skips} skips for ${lost} pictures lost`);
    agree(m.seconds.slice(1), full, 1 + 0.04 * full);
    assert.ok(Math.abs(mean(m.seconds.slice(1).map(([f, s]) => f + s)) - full) <= 0.012 * full + 0.5, `${hz}/${every}: ${m.seconds.map((s) => s.join('+')).join(' ')}`);
  }
});

test('the account by itself: a step of the grid, a share of slack, and a rate that is never one too many', () => {
  const acc = createSkipAccount();
  acc.pace(T, 1, T);
  assert.deepEqual([acc.place(), acc.step(), acc.full()], [T, T / 2, 60]);
  acc.pace(H, 2, T);
  assert.deepEqual([acc.place(), acc.step(), acc.full()], [T, H, 60]);
  acc.pace(H, 1, 0);
  assert.deepEqual([acc.place(), acc.step(), acc.full()], [H, H, 120]);
  acc.pace(1000 / 144, 2, T);             // (72 a second is what a 144 Hz screen can show of 60 and more)
  assert.equal(acc.full(), 72);
  assert.deepEqual([60, 59.99, 59.5, 59.01, 58.98, 12.4].map(wholeRate), [60, 60, 59, 59, 59, 12]);
  assert.equal(wholeRate(7.25), 7.25);
});
