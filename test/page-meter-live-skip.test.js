// n-1214-125927. Read the canvas, not sync.get().mark.face, which reports the
// current account even when the last paint still shows an older count.
import test from 'node:test';
import assert from 'node:assert/strict';
import { visit, throughCollector } from './support/visual-report.js';
import { loop } from '../src/loop.js';
import { createPageMeter } from '../src/page-meter.js';
import { createSkipMeterAudit } from '../src/skip-meter-audit.js';

function play(t, hz, stream, deps = null) {
  const pace = { hz, div: hz / 60 }, pacer = { hz: () => hz, div: () => pace.div };
  let now = 1000, at = now, tick, handover, finish, keepGoing = true, notices = 0, isPicture = true;
  const after = [], paints = [], receipts = [];
  t.mock.method(performance, 'now', () => now);
  t.mock.method(globalThis, 'setTimeout', () => 0); // no later fade can rescue the mark
  loop.configure({
    pacer, now: () => now,
    requestFrame(cb) { tick = cb; return 1; }, cancelFrame() {},
    onClock() {}, onHandover(cb) { handover = cb; },
    beforeFrame: () => ({ run: isPicture, keepGoing, pace }),
    createFrameEndClock: ended => ({
      arm(n) { finish = () => ended(n, now); },
      after(fn) { after.push(fn); },
      close() {},
    }),
  });
  const ink = {
    setTransform() {}, beginPath() {}, arc() {}, stroke() {}, fill() {},
    measureText: s => ({ width: s.length * 6 }),
    clearRect() { paints.push(''); },
    fillText(s) { paints[paints.length - 1] += s; },
  };
  const meter = createPageMeter({
    host: 'localhost', fpsCanvas: { getContext: () => ink, get clientWidth() { return deps ? 412 : assert.fail('layout read'); } }, ...deps,
    getMotionPacer: () => pacer, isDark: () => false, getTimes: () => null,
    getSkipLog: () => ({ onSkipsChanged() { notices++; }, onSkipMeterSubmitted() { receipts.push(now); } }),
  });
  meter.syncMon.setTargetHz(60);
  const unregister = loop.registerStage('meter', ({ t }) => meter.recordFrame(stream, t, pace));
  t.after(() => { unregister(); loop.close(); meter.fidelity.dispose(); });
  loop.request('play');
  function frame({ beats = 1, late = 0, last = false } = {}) {
    keepGoing = !last;
    if (late) {
      const due = at + 1000 / hz;
      now = due + late;
      handover(due, late);
    }
    at += beats * (1000 / 60);
    now = Math.max(now, at);
    tick(at);
    now += 1;
    finish();
    while (after.length) after.shift()();
  }
  /** The beat without a picture between two, on a screen of 120 Hz. */
  function between() {
    isPicture = false; now = Math.max(now, at + 1000 / 120);
    tick(at + 1000 / 120);
    while (after.length) after.shift()();
    isPicture = true;
  }
  /** The same of pictures that another loop than the page's draws, which tells the meter of each (page-copies.js, ownFrame; the guests' onFrame). */
  const told = {
    at: () => at,
    picture(t) { now = at = t; meter.recordFrame(stream, t, pace); now += 1; },
    handed(t, late) { now = Math.max(now, t + late); handover(t, late); },
    end() { finish?.(); finish = null; while (after.length) after.shift()(); },
  };
  function expectOneMore(opts) {
    meter.paintLatency(true); // routine refresh moments before the skip
    const n = meter.syncMon.skips(), hits = meter.syncMon.hitches(), sent = notices, before = paints.length;
    frame(opts);
    assert.equal(meter.syncMon.skips(), n + 1);
    assert.equal(notices, sent + 1);
    assert.equal(loop.isActive(), !opts.last);
    assert.match(paints.at(-1), new RegExp(' · ' + (hits + 1) + ' hitch(?:es)? '));
    assert.equal(paints.length, before + 1, 'one update by the end of the measured frame');
    const m = meter.getSkipMeter();
    assert.equal(m.mode, 'on');
    assert.equal(m.canvas, n + 1);
    assert.equal(m.account, m.canvas);
    assert.ok(m.writes > 0 && m.maxWaitMs >= 0);
    assert.equal(m.pendingMs, undefined);
  }
  return { meter, frame, between, told, expectOneMore, paints, receipts };
}

test('Safari Play tells of late starts beside the line, and not as hitches on it, and clears them on reset', t => {
  const prior = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { vendor: 'Apple Computer, Inc.' } });
  t.after(() => {
    if (prior) Object.defineProperty(globalThis, 'navigator', prior);
    else delete globalThis.navigator;
  });
  const { meter, paints } = play(t, 60, 'pattern');
  // (two frames that were begun 9 and 10 ms late, each handed over a ms later: with 6 ms and more to the next refresh)
  let at = 1000;
  for (let i = 0; i < 60; i++) {
    at = i === 36 ? at + 26 : i === 48 ? at + 27 : Math.round(1000 + i * 1000 / 60);
    if (i) meter.syncMon.handed(at, 1);
    meter.recordFrame('pattern', at, { hz: 60, div: 1 });
  }
  meter.paintLatency(true);
  const ink = paints.at(-1).replace(/\s*·\s*/g, ' · ');
  assert.match(ink, /fps\* · 0 hitches · 0 pops$/);
  assert.equal(meter.toplineReading().paintedLine, ink);
  assert.equal(meter.syncApi().get().mark.face, ink);
  assert.equal(meter.toplineReading().lateStarts, 2);
  assert.equal(meter.toplineReading().hitches, 0);
  assert.equal(meter.toplineReading().paintedHitches, 0);
  assert.equal(meter.getSkipMeter().canvas, 0);
  assert.equal(meter.toplineReading().pageTimingOnly, true);
  assert.equal(meter.syncApi().get().mark.dot, 'muted');
  const events = meter.fidelity.get().anomalies.filter(a => a.kind === 'webkit-late-start');
  assert.equal(events.length, 1, 'sample one timestamp in a 250 ms burst');
  assert.ok(events[0].score > events[0].thresh);
  assert.equal(events[0].handedMs, 1);
  meter.resetReproMetrics();
  meter.paintLatency(true);
  assert.equal(meter.toplineReading().lateStarts, 0);
  // #370.2. Paused Pebbles at 4× had a perfect page clock but no evidence
  // of which frames the compositor used. A green dot would imply certainty.
  for (let i = 1; i <= 60; i++) {
    const at = Math.round(3000 + i * 1000 / 60);
    if (i > 1) meter.syncMon.handed(at, 1);
    meter.recordFrame('pattern', at, { hz: 60, div: 1 });
  }
  meter.paintLatency(true);
  assert.match(paints.at(-1), /fps\* · 0 hitches · 0 pops$/);
  assert.equal(meter.toplineReading().lateStarts, 0);
  assert.equal(meter.syncApi().get().mark.dot, 'muted');
});

for (const pane of ['pattern', 'surface']) test(`120 Hz · ${pane}: the line is painted with a picture, and never in the beat between two`, t => {
  // (each loss changes the count, the rate and the color, and all of them back again: on his laptop each of those was a frame of its own, and cost the next picture a refresh)
  const { meter, frame, between, paints } = play(t, 120, pane);
  let inBetween = 0;
  for (let i = 0; i < 600; i++) {
    frame(i % 12 === 7 ? { late: 12 } : {});
    // (what comes of a timer, and so at any moment: the mark that goes from red to amber, the reading of Time + Color)
    if (i % 60 === 20) meter.schedulePaintLatency(true);
    const before = paints.length;
    between();
    inBetween += paints.length - before;
    if (i % 60 === 50) meter.schedulePaintLatency(true);
  }
  assert.ok(meter.syncMon.hitches() >= 40, `${meter.syncMon.hitches()} hitches`);
  assert.ok(paints.length >= 30 && paints.length <= 65, `the line was painted ${paints.length} times in ten seconds: four times a second, and twenty times for a timer`);
  assert.equal(inBetween, 0);
  assert.equal(meter.getSkipMeter().canvas, meter.syncMon.skips(), 'and what it says is the count');
});

test('a line that is put away takes no time of a picture, and brought back it has the count', t => {
  // (every visitor's is put away who has not asked for it. Until the reading of Fri 1 Jan 2027 it was worked out and painted four times a second all the same, .5 ms each on the mini, and by then in a picture's own time)
  const { meter, frame, between, paints } = play(t, 120, 'pattern', { rootEl: { classList: { toggle() {}, contains: () => false }, dataset: {} }, fitMain() {} });
  frame(); between(); meter.setTopline(false, false);
  const before = paints.length;
  for (let i = 0; i < 300; i++) { frame(i % 12 === 7 ? { late: 12 } : {}); if (i % 60 === 20) meter.schedulePaintLatency(true); between(); }
  assert.ok(meter.syncMon.hitches() >= 20); assert.equal(paints.length, before);
  meter.setTopline(true, false);
  assert.match(paints.at(-1), new RegExp(` · ${meter.syncMon.hitches()} hitches · `));
  const back = paints.length, had = meter.syncMon.hitches();
  for (let i = 0; i < 80; i++) { frame(i < 60 && i % 12 === 7 ? { late: 12 } : {}); between(); }
  assert.ok(paints.length > back && meter.syncMon.hitches() > had); assert.match(paints.at(-1), new RegExp(` · ${meter.syncMon.hitches()} hitches · `), 'and it goes on');
});

for (const pane of ['pattern', 'surface']) test(`120 Hz · ${pane} drawn by a loop of its own, while the page's rests: the line is painted with its pictures too`, t => {
  // (the Swirls and Draw at rest, Zip it up. Until the reading of Fri 1 Jan 2027 a loss that was told of in the beat between had the line painted there: 6 times of 17 in the Swirls, 9 of 15 in Zip it up under a hand)
  const { meter, frame, paints, told } = play(t, 120, pane), BEAT = 1000 / 120;
  frame({ last: true });
  assert.equal(loop.isActive(), false);
  let inBetween = 0, at = told.at();
  const seen = (what) => { const before = paints.length; what(); inBetween += paints.length - before; };
  for (let i = 0; i < 600; i++) {
    at += 2 * BEAT; told.picture(at);
    // (the frame after a picture is the one that takes it, and says how late that was. The end of the picture's task is heard of before it, or after it where the drawing took long)
    if (i % 2) told.end();
    seen(() => told.handed(at + BEAT, i % 12 === 7 ? 12 : 1));
    if (!(i % 2)) seen(told.end);
    if (i % 60 === 20) seen(() => meter.schedulePaintLatency(true));
    seen(told.end);
  }
  assert.ok(meter.syncMon.hitches() >= 40, `${meter.syncMon.hitches()} hitches`);
  assert.ok(paints.length >= 30, `the line was painted ${paints.length} times in ten seconds`);
  assert.equal(inBetween, 0);
  assert.equal(meter.getSkipMeter().canvas, meter.syncMon.skips(), 'and what it says is the count');
});

for (const hz of [60, 120]) {
  for (const pane of ['pattern', 'surface']) test(`${hz} Hz · ${pane} notifies once when the bar catches up after a seal`, t => {
    const { frame, meter, receipts } = play(t, hz, pane);
    for (let i = 0; i < 20; i++) frame();
    for (let i = 0; i < 10 && meter.getSkipMeter().pendingMs == null; i++) frame({ beats: 2 });
    const before = meter.getSkipMeter();
    assert.ok(before.pendingMs != null && before.canvas < before.account);
    meter.resetSkipMeterWindow({ keepPending: true });
    meter.paintLatency(true, performance.now(), { hitchText: '99 hitches' });
    assert.equal(receipts.length, 0);
    assert.equal(meter.getSkipMeter().pendingFromEarlier, true);
    frame({ last: true });
    meter.paintLatency(true);
    const after = meter.getSkipMeter();
    assert.equal(after.canvas, after.account);
    assert.ok(after.carriedWaitMs >= before.pendingMs);
    assert.equal(receipts.length, 1);
  });

  test(`${hz} Hz · a second, smaller gap updates the line even after a routine paint`, t => {
    const { frame, expectOneMore } = play(t, hz, 'pattern');
    for (let i = 0; i < 20; i++) frame();
    frame({ beats: 3 }); // a new worst always forces the mark, masking the stale count
    for (let i = 0; i < 20; i++) frame();
    expectOneMore({ beats: 2 });
  });

  test(`${hz} Hz · the first late handover after reset appears on the final frame`, t => {
    const { meter, frame, expectOneMore } = play(t, hz, 'surface');
    for (let i = 0; i < 20; i++) frame();
    meter.resetReproMetrics();
    for (let i = 0; i < 6; i++) frame();
    expectOneMore({ late: 7, last: true });
  });

  test(`${hz} Hz · repeated losses share refreshes, including the last count at rest`, t => {
    const { frame, meter, paints } = play(t, hz, 'pattern');
    for (let i = 0; i < 20; i++) frame();
    const before = paints.length;
    for (let i = 0; i < 21; i++) frame({ beats: 2 });
    assert.equal(meter.syncMon.skips(), 21);
    assert.ok(paints.length - before <= 6, 'no per-skip painting');
    frame({ beats: 2, last: true });
    assert.equal(meter.syncMon.skips(), 22);
    assert.match(paints.at(-1), / · 22 hitches /);
    const m = meter.getSkipMeter();
    assert.equal(m.canvas, 22);
    assert.ok(m.writes > 0 && m.writes < 22);
    assert.ok(m.maxWaitMs >= 90 && m.maxWaitMs < 250);
    meter.paintLatency(true, performance.now(), { hitchText: '91 hitches' });
    assert.deepEqual(meter.getSkipMeter(), m, 'a synthetic preview is not a counter observation');
    meter.resetSkipMeterWindow();
    assert.deepEqual(meter.getSkipMeter(), { mode: 'on', account: 22, canvas: 22, writes: 0 });
    meter.resetReproMetrics();
    assert.deepEqual(meter.getSkipMeter(), { mode: 'on', account: 0, canvas: 0, writes: 0 });
  });
}

test('measure from the oldest pending loss and keep hidden or reset writes out of the new window', () => {
  let state = 'on';
  const a = createSkipMeterAudit(() => state);
  a.submitted(5, 100);
  a.changed(5, 6, 110);
  a.changed(6, 7, 140);
  assert.deepEqual(a.snapshot(7, 201), { mode: 'on', account: 7, canvas: 5, writes: 0, pendingMs: 91 });
  a.submitted(7, 250);
  a.submitted(7, 750);
  assert.deepEqual(a.snapshot(7, 751), { mode: 'on', account: 7, canvas: 7, writes: 1, maxWaitMs: 140 });
  a.changed(7, 8, 755);
  a.cancelPending();
  a.submitted(8, 790);
  assert.deepEqual(a.snapshot(8, 795), { mode: 'on', account: 8, canvas: 8, writes: 1, maxWaitMs: 140 });
  a.changed(8, 0, 800);
  assert.deepEqual(a.snapshot(0, 810), { mode: 'on', account: 0, writes: 0 });
  for (const hidden of ['off', 'hidden', 'fullscreen', 'unavailable']) {
    a.changed(0, 1, 1000);
    state = hidden;
    assert.deepEqual(a.snapshot(1, 1010), { mode: hidden, account: 1, writes: 0 });
    a.changed(1, 2, 1040);
    state = 'on';
    a.submitted(2, 6000);
    assert.deepEqual(a.snapshot(2, 6010), { mode: 'on', account: 2, canvas: 2, writes: 0 });
    a.reset();
  }
  a.changed(0, 1, 7000);
  a.resetWindow();
  a.submitted(1, 7010);
  assert.equal(a.snapshot(1, 7020).writes, 0);
});

test('a visible counter submission keeps the oldest wait across continuous report windows only', () => {
  for (const mode of ['on', 'off', 'hidden', 'fullscreen', 'unavailable']) {
    let state = 'on';
    const a = createSkipMeterAudit(() => state);
    a.submitted(4, 0);
    a.changed(4, 5, 100);
    const sealed = a.snapshot(5, 150);
    state = mode;
    a.resetWindow({ keepPending: true });
    state = 'on';
    if (mode === 'on') {
      assert.deepEqual(a.snapshot(5, 160), { account: 5, canvas: 4, mode, writes: 0,
        pendingMs: 60, pendingFromEarlier: true });
      a.changed(5, 6, 170);
      a.resetWindow({ keepPending: true });
      assert.equal(a.submitted(6, 250), true);
      a.submitted(6, 260);
      a.changed(6, 7, 270);
      a.submitted(7, 280);
      assert.deepEqual(a.snapshot(7, 290), { account: 7, canvas: 7, mode, writes: 1, maxWaitMs: 10, carriedWaitMs: 150 });
      a.resetWindow({ keepPending: true });
      assert.deepEqual(a.snapshot(7, 310), { account: 7, canvas: 7, mode, writes: 0 });
    } else {
      a.submitted(5, 250);
      assert.deepEqual(a.snapshot(5, 270), { account: 5, canvas: 5, mode: 'on', writes: 0 });
    }
    assert.deepEqual(sealed, { mode: 'on', account: 5, canvas: 4, writes: 0, pendingMs: 50 });
  }
});

test('a real meter paint survives episode capture and both database projections', t => {
  const { meter, frame, paints } = play(t, 120, 'pattern');
  meter.setQualityNow({ tier: 0, mode: 'auto' });
  for (let i = 0; i < 30; i++) frame();
  meter.paintLatency(true);
  const ink = paints.at(-1).trim();
  const { logger, tick } = visit({}, {
    getSync: () => meter.syncMon.stats(),
    getSyncWindowMax: (since, opts) => meter.syncMon.windowMax(since, opts),
    getMarkFace: () => meter.meterFace().text,
    getUiState: () => ({ ...meter.toplineReading(), toplineOn: true }),
  });
  t.after(() => logger.close());
  tick(500);
  logger.recordEvent('zoom', { from: 1, to: 1.5 });
  const episode = logger.flush('manual');
  for (const compact of [true, false]) {
    const row = throughCollector(episode, compact);
    assert.equal(row.markFace, ink);
    assert.equal(row.ui.paintedLine, ink);
    assert.equal(row.ui.hitches, 0);
    assert.equal(row.ui.paintedHitches, 0);
    assert.equal(row.hitches, 0);
    assert.equal(row.ui.screenHz, 120);
    assert.equal(row.ui.quality, 'high');
    assert.equal(row.ui.sharpnessGrade, 'sharp');
    assert.equal(row.ui.ghostFrames, 0);
  }
  for (const beats of [3, 1]) {
    frame({ beats });
    meter.paintLatency(true);
    tick(500);
    logger.recordEvent('zoom', { from: 1, to: 1.5 });
    const next = logger.flush('manual');
    for (const compact of [true, false]) {
      const row = throughCollector(next, compact);
      assert.equal(row.ui.hitches, 1, 'total since reset');
      assert.equal(row.ui.paintedHitches, 1);
      assert.equal(row.hitches, beats === 3 ? 1 : 0, 'one delayed frame in the first window only');
      assert.equal(row.skips, beats - 1, 'raw missed pictures are still additive');
    }
  }
});

test('only automatic playback of paused Jets draws directly and a manual setting takes precedence', t => {
  const prior = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: {
    vendor: 'Apple Computer, Inc.', userAgent: 'Macintosh Version/26.6 Safari/605.1.15',
  } });
  let kind = 'jets', playing = true, paused = true, shown = true;
  const meter = createPageMeter({ getPrint: () => ({ kind }), isShown2: () => shown, getMotionPacer: () => null });
  const api = meter.syncApi();
  t.after(() => {
    api.set({ ahead: true });
    meter.fidelity.dispose();
    if (prior) Object.defineProperty(globalThis, 'navigator', prior);
    else delete globalThis.navigator;
  });
  const ctrl = { getPlay: () => playing ? { kind: 'go' } : null, isPrintPaused: () => paused };
  const ahead = (isAutonomous = true, fluidRunning = false) => {
    meter.syncPlayPacing({ isAutonomous, fluidRunning }, ctrl);
    return api.get().ahead;
  };
  assert.equal(ahead(), false);
  assert.equal(ahead(false), true);
  assert.equal(ahead(true, true), true);
  kind = 'pebbles'; assert.equal(ahead(), true);
  kind = 'jets'; paused = false; assert.equal(ahead(), true);
  paused = true; shown = false; assert.equal(ahead(), true);
  shown = true; playing = false; assert.equal(ahead(), true);
  playing = true; assert.equal(ahead(), false);
  api.set({ ahead: true });
  assert.equal(ahead(), true);
});
