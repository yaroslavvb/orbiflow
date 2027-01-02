import test from 'node:test';
import assert from 'node:assert/strict';

import { createLatencyMeter } from '../src/latency.js';
import { createSyncMonitor, syncTitle } from '../src/vsync.js';
import { createSkipLogger, SKIP_LOG_OUTBOX_KEY, SKIP_LOG_DEVICE_ID_KEY } from '../src/skip-log.js';
import { collectDeviceInfo } from '../src/skip-log-format.js';
import { createGpuFenceTracker } from '../src/gpu-monitor.js';
import { createClocksView } from '../src/clocks-view.js';
import { createPageMeter } from '../src/page-meter.js';
import { createPageFidelity } from '../src/page-fidelity.js';
import { withPage } from './support/page-of.js';

const T60 = 1000 / 60;

// The two clock readings retained in Safari #13628. The original has
// no presentation feedback, so model recovery on the next refresh.
test('Safari Play on Voronoi keeps a 26/27 ms clock burst separate from the skip charge', () => {
  for (const late of [true, false]) {
    const mon = createSyncMonitor({ late });
    let t = 1000, before;
    for (let i = 0; i < 60; i++) {
      t = i === 36 ? t + 26 : i === 48 ? t + 27 : Math.round(1000 + i * T60);
      if (i > 0) mon.handed(t, 1);
      mon.frame('pattern', t, 60, 1);
      if (i === 30) before = mon.windowMax(-1);
    }
    const after = mon.windowMax(before);
    assert.equal(after.webkitBegunLate, late ? 2 : 0);
    assert.equal(mon.stats().webkitBegunLate, after.webkitBegunLate);
    assert.equal(mon.windowMax(after).webkitBegunLate, 0);
    if (late) assert.match(syncTitle(mon.stats()), /2 late WebKit starts/);
    else assert.doesNotMatch(syncTitle(mon.stats()), /late WebKit/);
  }
});

for (const end of ['switch', 'wake', 'periodic', 'manual']) {
  test('short WebKit late starts stay with the original episode on ' + end, async () => {
    const mon = createSyncMonitor({ late: true });
    let t = 1000, sig = '*532';
    const sent = [];
    const logger = createSkipLogger({
      storage: makeMemoryStorage(), now: () => 100000 + t, perfNow: () => t,
      attachLifecycle: end === 'periodic', maxEpisodeMs: 20, smoothPeriodicMs: 60000,
      visitDwellMs: 0, flushDelayMs: 0, idleFlushDelayMs: 0,
      search: '?skiplog=https://collector.test/log', send: (_, body) => sent.push(JSON.parse(body)),
      getSync: mon.stats, getSyncCursor: mon.cursor, getSyncWindowMax: mon.windowMax,
      getView: () => ({ sig, kind: 'S', print: 'chain', chart: 'globe', playing: end === 'periodic' }),
    });
    try {
      logger.onViewChange('init');
      for (let i = 0; i < 8; i++) {
        t = 1000 + i * T60 + (i === 6 ? 6 : 0);
        if (i) mon.handed(t, 1);
        mon.frame('pattern', t, 60, 1);
      }
      assert.equal(mon.stats().webkitBegunLate, 1);
      if (end === 'switch') { sig = '532'; logger.onViewChange('orbifold'); }
      else if (end === 'periodic') await new Promise(resolve => setTimeout(resolve, 50));
      else {
        if (end === 'wake') { t += 62000; logger.recordEvent('idle-wake'); }
        logger.flush('manual');
      }
      assert.deepEqual(sent.map(ep => [ep.sig, ep.frames, ep.skips, ep.diagnostics.webkitBegunLate]),
        [['*532', 7, 0, 1]]); // Eight clock ticks enclose seven intervals.
      assert.equal(sent[0].diagnostics.hitches, 0, 'its picture was there in time');
      const following = logger.flush('marker').diagnostics;
      assert.equal(following.webkitBegunLate, 0);
      assert.equal(following.hitches, 0);
    } finally { logger.close(); }
  });
}

// *432 Clocks, episodes 14943 and 14950. The stream clock has an
// interval even when the browser has supplied no presentation evidence.
function drawGapHost({ hz = 120, div = 2, periodic = false } = {}) {
  const latency = createLatencyMeter();
  const sent = [], sync = { frames: 0, clockHz: hz, every: div, skips: 0, events: [] };
  let t = 1000, sig = '*432';
  const logger = createSkipLogger({
    storage: makeMemoryStorage(), now: () => 100000 + t, perfNow: () => t,
    attachLifecycle: periodic, visitDwellMs: 0, flushDelayMs: 0, idleFlushDelayMs: 0,
    maxEpisodeMs: 20, smoothPeriodicMs: 60000,
    search: '?skiplog=https://collector.test/log', send: (_, body) => sent.push(JSON.parse(body)),
    getSync: () => sync, getPacer: () => ({ hz, div, drawHz: hz / div }),
    getLatency: () => latency.stats(), getEpisodeLatency: opts => latency.episodeStats(opts),
    getView: () => ({ sig, kind: 'S', print: 'clocks', chart: 'globe', playing: periodic }),
  });
  logger.onViewChange('init');
  return {
    sent, logger, latency,
    advance(ms) { t += ms; },
    frame(dt, stream = 'pattern') { t += dt; sync.frames++; latency.frame(stream, t, { hz, div }); },
    switchView() { sig = '532'; logger.onViewChange('orbifold'); },
  };
}

test('a short draw gap stays on its own view even with a zero skip count, across streams and pacers', () => {
  for (const [hz, div, dt] of [[120, 2, 50.4], [120, 2, 42], [60, 1, 42], [120, 1, 22], [60, 2, 78]]) {
    for (const stream of ['pattern', 'surface', 'pane']) {
      const { logger, sent, frame, switchView } = drawGapHost({ hz, div });
      try {
        frame(10, stream); frame(dt, stream);
        switchView();
        assert.equal(sent.length, 1);
        const [ep] = sent;
        assert.equal(ep.sig, '*432');
        assert.equal(ep.skips, 0);
        assert.equal(ep.intervalWorstMs, dt);
        assert.equal(ep.diagnostics.verySlowFrames, 1);
        const gap = ep.anomalies.find(a => a.kind === 'draw-gap');
        assert.equal(gap.durationMs, dt);
        assert.equal(gap.tRelMs, Math.round(10 + dt));
        assert.equal(gap.source, stream);
        assert.equal(gap.thresh, Math.round(200000 * div / hz) / 100);
        frame(220, stream);
        const next = logger.flush('marker');
        assert.equal(next.intervalWorstMs, null, 'a single draw cannot inherit the old interval');
        assert.equal(next.diagnostics.verySlowFrames, 0);
        assert.ok(!next.anomalies.some(a => a.kind === 'draw-gap'));
      } finally { logger.close(); }
    }
  }
});

test('dropping a quiet short view clears the interval baseline without treating a paced frame as late', () => {
  const { logger, sent, frame, switchView } = drawGapHost({ hz: 60, div: 2 });
  try {
    frame(10); frame(42);
    switchView();
    assert.equal(sent.length, 0);
    frame(200); frame(34);
    const report = logger.flush('marker');
    assert.equal(report.intervalWorstMs, 34);
    assert.equal(report.diagnostics.verySlowFrames, 0);
  } finally { logger.close(); }
});

test('one draw-gap observation retains the longest interval in a short visit, even before periodic reporting', () => {
  const { logger, frame } = drawGapHost();
  try {
    frame(10); frame(42); frame(50.4); frame(42);
    const report = logger.flush('manual');
    assert.equal(report.diagnostics.verySlowFrames, 3);
    assert.deepEqual(report.anomalies.filter(a => a.kind === 'draw-gap').map(a => a.durationMs), [50.4]);
    frame(16);
    assert.equal(logger.flush('manual'), null);
  } finally { logger.close(); }
});

test('a long idle wake preserves a short visit with a raw draw gap and no charged skip', () => {
  const { logger, frame, advance } = drawGapHost();
  try {
    frame(10); frame(42);
    advance(62_000);
    logger.recordEvent('idle-wake');
    const report = logger.flush('manual');
    assert.deepEqual([report.frames, report.skips, report.intervalWorstMs], [2, 0, 42]);
    assert.equal(report.anomalies.find(a => a.kind === 'draw-gap')?.durationMs, 42);
  } finally { logger.close(); }
});

test('a 42 ms gap during Play does not wait for a smooth periodic heartbeat', async () => {
  const { logger, sent, frame } = drawGapHost({ periodic: true });
  try {
    frame(10); frame(42);
    await new Promise(resolve => setTimeout(resolve, 45));
    assert.deepEqual(sent.map(e => [e.reason, e.intervalWorstMs, e.skips]), [['periodic', 42, 0]]);
  } finally { logger.close(); }
});

test('the line explains long draw intervals separately from skips, including an interval spanning a pace change', () => {
  const btn = { addEventListener() {}, setAttribute(key, text) { this[key] = text; } };
  const meter = createPageMeter({ host: 'localhost', fpsBtn: btn, rootEl: { classList: { toggle() {} } },
    getMotionPacer: () => null, getGovernor: () => null, getSkipLog: () => null, getTimes: () => null });
  try {
    const l = meter.latencyMeter;
    l.frame('pattern', 1000, { hz: 120, div: 2 });
    l.frame('pattern', 1042, { hz: 120, div: 2 });
    l.frame('pattern', 1084, { hz: 60, div: 2 });
    meter.syncLatencyMeta();
    assert.match(btn.title, /1 draw gap longer than two target intervals in the last 2 intervals/);
    assert.equal(btn.title, btn['aria-label']);
    assert.equal(meter.syncMon.skips(), 0);
    for (let i = 1; i <= 300; i++) l.frame('pattern', 1084 + i * T60, { hz: 60, div: 1 });
    meter.syncLatencyMeta();
    assert.doesNotMatch(btn.title, /draw gap/);
    assert.equal(l.episodeStats().verySlowFrames, 1);
  } finally { meter.fidelity.dispose(); }
});

function makeMemoryStorage() {
  const map = new Map();
  return {
    getItem(k) { return map.has(k) ? map.get(k) : null; },
    setItem(k, v) { map.set(k, String(v)); },
    removeItem(k) { map.delete(k); },
    clear() { map.clear(); },
    _map: map,
  };
}

function makeFakeElement(rect = { left: 0, top: 0, width: 400, height: 600 }) {
  const listeners = new Map();
  return {
    clientWidth: rect.width,
    clientHeight: rect.height,
    getBoundingClientRect: () => ({ ...rect }),
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    removeEventListener(type, fn) {
      const list = listeners.get(type);
      if (!list) return;
      const i = list.indexOf(fn);
      if (i >= 0) list.splice(i, 1);
    },
    dispatch(type, ev = {}) {
      for (const fn of (listeners.get(type) || []).slice()) fn(ev);
    },
  };
}

test('mr-01: WebKit webkitBegunLate canary counts begun-late frames without mutating steady skips, and 60 Hz frame-clock relay catches work overruns', () => {
  // 1. WebKit (late: true) clean 60 Hz stream -> 0 webkitBegunLate, 0 skips
  const wkClean = createSyncMonitor({ late: true });
  let t = 1000;
  for (let i = 0; i < 20; i++, t += T60) {
    if (i > 0) wkClean.handed(t, 0.8);
    wkClean.frame('pattern', t, 60, 1);
  }
  assert.equal(wkClean.stats().skips, 0);
  assert.equal(wkClean.stats().webkitBegunLate, 0);

  // 2. WebKit begun 6.0 ms late past its refresh + 1.0 ms handover (> 5.33 ms): steady skips stays 0, webkitBegunLate increments
  const wkLate = createSyncMonitor({ late: true });
  t = 1000;
  for (let i = 0; i < 15; i++, t += T60) {
    if (i > 0) wkLate.handed(t, 0.8);
    wkLate.frame('pattern', t, 60, 1);
  }
  const ep1Base = wkLate.windowMax(-1);
  assert.equal(ep1Base.webkitBegunLate, 0);
  // Frame starts 6.0 ms past its refresh (1000 + 15*T60 + 6.0), hands over 1.0 ms later (lateMs=1.0 <= 5.33)
  const tLate = t + 6.0;
  wkLate.handed(tLate, 1.0);
  wkLate.frame('pattern', tLate, 60, 1);
  // Next frame back on the real refresh
  t += T60;
  wkLate.handed(t, 0.8);
  wkLate.frame('pattern', t, 60, 1);
  assert.equal(wkLate.stats().skips, 0, 'steady skips rule stays intact');
  assert.equal(wkLate.stats().webkitBegunLate, 1, 'mr-01 webkitBegunLate surfaces late-start WebKit handover');
  const ep2Win = wkLate.windowMax({ generation: ep1Base.generation, serial: ep1Base.serial, eventSeq: ep1Base.eventSeq });
  assert.equal(ep2Win.webkitBegunLate, 1);
  // Next clean window reports 0 webkitBegunLate (strictly episode-scoped)
  t += T60;
  wkLate.handed(t, 0.8);
  wkLate.frame('pattern', t, 60, 1);
  const ep3Win = wkLate.windowMax({ generation: ep2Win.generation, serial: ep2Win.serial, eventSeq: ep2Win.eventSeq });
  assert.equal(ep3Win.webkitBegunLate, 0);

  // 3. Chrome (late: false) never increments webkitBegunLate
  const chromeMon = createSyncMonitor({ late: false });
  t = 1000;
  for (let i = 0; i < 15; i++, t += T60) {
    if (i > 0) chromeMon.handed(t, 0.8);
    chromeMon.frame('pattern', t, 60, 1);
  }
  chromeMon.handed(t + 6.0, 1.0);
  chromeMon.frame('pattern', t + 6.0, 60, 1);
  assert.equal(chromeMon.stats().webkitBegunLate, 0);

  // 4. WebKit 60 Hz (div === 1) with frame-clock CSS relay active catches work overruns in ended()
  const wkRelay = createSyncMonitor({ late: true, isFrameClockActive: () => true });
  t = 1000;
  for (let i = 0; i < 10; i++, t += T60) {
    if (i > 0) wkRelay.handed(t, 0.6);
    const sn = wkRelay.frame('pattern', t, 60, 1);
    wkRelay.ended(sn, t + (i === 7 ? 24.0 : 2.0));
  }
  assert.ok(wkRelay.stats().skips >= 1, '60 Hz div=1 frame-clock relay must catch 24 ms work overrun');
});

test('mr-07: onsetSkips and onsetWorstMs record late onset frames during GRACE_FRAMES without mutating steady skips', () => {
  const mon = createSyncMonitor();
  let t = 1000;
  // Frame 0 (pos 0): onset
  const s0 = mon.frame('pattern', t, 60, 1);
  mon.ended(s0, t + 4.0);
  // Frame 1 (pos 1 <= GRACE_FRAMES=3): 48 ms clock gap + 28 ms work overrun
  t += 48.0;
  const s1 = mon.frame('pattern', t, 60, 1);
  mon.ended(s1, t + 28.0);
  // Frame 2 (pos 2 <= GRACE_FRAMES=3): drawn cleanly, then handed over 12 ms late on frame 3
  t += T60;
  const s2 = mon.frame('pattern', t, 60, 1);
  mon.ended(s2, t + 2.0);
  t += T60;
  mon.handed(t, 12.0);
  const s3 = mon.frame('pattern', t, 60, 1);
  mon.ended(s3, t + 2.0);

  const st = mon.stats();
  assert.equal(st.skips, 0, 'steady skips remain 0 inside GRACE_FRAMES');
  assert.equal(st.onsetSkips, 2, 'both onset frames (pos 1 & pos 2) counted once each');
  assert.ok(st.onsetWorstMs >= 30, `onsetWorstMs captures ~31.3 ms clock excess (got ${st.onsetWorstMs})`);

  // Flow through skip-log into diagnostics.onsetSkips / onsetWorstMs and verify clean next window
  const logger = createSkipLogger({
    storage: makeMemoryStorage(),
    now: () => 20_000,
    perfNow: () => 1200,
    flushDelayMs: 0,
    idleFlushDelayMs: 0,
    attachLifecycle: false,
    getSync: () => mon.stats(),
    getSyncWindowMax: (since, opts) => mon.windowMax(since, opts),
    getView: () => ({ sig: '3333', kind: 'H', print: 'voronoi', chart: 'disc', zoom: 1, tier: 0, playing: true, url: '#k=3333' }),
  });
  const ep1 = logger.flush('manual');
  assert.ok(ep1, 'onsetSkips episode flushes even with < 10 frames');
  assert.equal(ep1.skips, 0);
  assert.equal(ep1.diagnostics.onsetSkips, 2);
  assert.ok(ep1.diagnostics.onsetWorstMs >= 30);

  // Subsequent clean steady frames -> 0 onsetSkips
  for (let i = 0; i < 15; i++) {
    t += T60;
    mon.handed(t, 0.5);
    const sn = mon.frame('pattern', t, 60, 1);
    mon.ended(sn, t + 2.0);
  }
  const ep2 = logger.flush('manual');
  assert.ok(ep2);
  assert.equal(ep2.diagnostics.onsetSkips, 0);
  assert.equal(ep2.diagnostics.onsetWorstMs, 0);
  logger.close();
});

test('episode-scoped min1sFps/quantiles survive 300f ring eviction, and f=0 episodes emit null/0 with zero bleed (r12)', () => {
  const lat = createLatencyMeter({ capacity: 300 });
  const mon = createSyncMonitor();
  let t = 1000;
  let clock = 500_000;

  const logger = createSkipLogger({
    storage: makeMemoryStorage(),
    now: () => clock,
    perfNow: () => t,
    flushDelayMs: 0,
    idleFlushDelayMs: 0,
    attachLifecycle: false,
    getSync: () => mon.stats(),
    getSyncWindowMax: (since, opts) => mon.windowMax(since, opts),
    getLatency: () => lat.stats(),
    getEpisodeLatency: (opts) => lat.episodeStats(opts),
    getView: () => ({ sig: '22222', kind: 'H', print: 'jets', chart: 'disc', zoom: 1, tier: 0, playing: true, url: '#k=22222' }),
  });
  logger.onViewChange('init');

  const step = (dtMs) => {
    t += dtMs;
    clock += dtMs;
    mon.clock(t);
    mon.handed(t, 0.6);
    const sn = mon.frame('pattern', t, 60, 1);
    mon.ended(sn, t + 2.0);
    lat.frame('pattern', t, { hz: 60, div: 1 });
  };

  // 120 smooth frames (2s at 60 fps)
  for (let i = 0; i < 120; i++) step(T60);
  // 30 slow frames (1.5s burst at 20 fps, dt = 50 ms > 2.0x target)
  for (let i = 0; i < 30; i++) step(50);
  // 450 smooth frames (7.5s recovery at 60 fps) -> completely evicts the 50 ms burst from 300f rolling UI ring!
  for (let i = 0; i < 450; i++) step(T60);

  // Confirm rolling UI ring evicted the slow burst
  assert.ok(lat.stats().worstMs < 20, '300f rolling UI ring evicted the earlier 50 ms burst');
  assert.ok(lat.stats().recentFps > 59, 'rolling recentFps looks like 60');

  const ep1 = logger.flush('manual');
  assert.ok(ep1);
  assert.ok(ep1.frames >= 590);
  assert.ok(ep1.fps > 48 && ep1.fps < 56, `episode fps must reflect whole episode (~54.5), not trailing 60 (got ${ep1.fps})`);
  assert.ok(ep1.diagnostics.min1sFps >= 19.5 && ep1.diagnostics.min1sFps <= 20.5, `min1sFps must capture 20 fps mid-episode burst (got ${ep1.diagnostics.min1sFps})`);
  assert.equal(ep1.intervalWorstMs, 50, 'episode worstMs survives 300f rolling eviction');
  assert.equal(ep1.diagnostics.verySlowFrames, 30, 'all 30 50ms frames (>2x 16.67ms) counted in verySlowFrames');

  // Immediately flush a 0-frame episode (e.g. visit/marker after rest): ZERO bleed!
  clock += 500;
  const ep0 = logger.recordMarker('idle-check');
  assert.ok(ep0);
  assert.equal(ep0.frames, 0);
  assert.equal(ep0.fps, null, 'f=0 episode must emit fps=null');
  assert.equal(ep0.fpsMotion, null, 'f=0 episode must emit fpsMotion=null');
  assert.equal(ep0.intervalP50Ms, null);
  assert.equal(ep0.intervalP95Ms, null);
  assert.equal(ep0.intervalP99Ms, null);
  assert.equal(ep0.intervalWorstMs, null);
  assert.equal(ep0.diagnostics.min1sFps, null);
  assert.equal(ep0.slowFrames, 0);
  assert.equal(ep0.ghostMax, null, 'f=0 episode must never bleed prior ghostMax');
  logger.close();
});

test('skipBreakdown: unknown bucket for unmeasured late skips, zero inflation from cadence anomalies, and exact sum === skips across ring wraps', () => {
  let clock = 50_000;
  let syncState = {
    frames: 120,
    skips: 10,
    clockHz: 60,
    by: 'shown',
    events: [
      // Unmeasured GPU (gpuMs undefined) + low jsMs + held -> MUST go to unknown (QUEUE.md #24), NOT gpuBackpressure!
      { id: 1, first: 20, last: 20, at: 100, kinds: ['held'], shownMs: 12, jsMs: 2, n: 2, lost: 2, refreshes: 2 },
      // Measured GPU + low jsMs + held -> gpuBackpressure
      { id: 2, first: 40, last: 40, at: 200, kinds: ['held'], shownMs: 12, jsMs: 2, gpuMs: 15.2, n: 1, lost: 1, refreshes: 1 },
      // Mid-range jsMs = 6ms (neither >=8 nor <4) -> unknown
      { id: 3, first: 60, last: 60, at: 300, kinds: ['late'], handedMs: 8.5, jsMs: 6.0, n: 2, lost: 2, refreshes: 2 },
      // This hold has a measured GPU time but only the closing snapshot has a JS time.
      { id: 4, first: 80, last: 80, at: 400, kinds: ['held'], shownMs: 12, gpuMs: 15.2, n: 1, lost: 1, refreshes: 1 },
      // Remaining 4 skips wrapped out of the ring.
    ],
  };
  const logger = createSkipLogger({
    storage: makeMemoryStorage(),
    now: () => clock,
    perfNow: () => 500,
    flushDelayMs: 0,
    idleFlushDelayMs: 0,
    attachLifecycle: false,
    getSync: () => syncState,
    getFramePhase: () => ({ phase: 'drag', jsMs: 2.0, stage: 'disc.draw', resChanged: false }),
    getFidelity: () => ({
      pops: 0, grade: 'sharp',
      anomalies: [{ seq: 1, t: 150, kind: 'drag-cadence-jerk', severity: 'medium' }],
    }),
    getView: () => ({ sig: '3333', kind: 'H', print: 'voronoi', chart: 'disc', zoom: 1, tier: 0, playing: false, url: '#k=3333' }),
  });

  const ep = logger.flush('manual');
  assert.ok(ep);
  const sb = ep.diagnostics.skipBreakdown;
  assert.equal(sb.gpuBackpressure, 1, 'only the hold with measured GPU and low frame JS goes to gpuBackpressure');
  assert.equal(ep.skipEvents[3].jsMs, undefined, 'do not infer low JS on the old frame from the closing snapshot');
  assert.equal(sb.inputCadence, 0, 'cadence-jerk anomaly must not inflate skipBreakdown');
  assert.equal(sb.unknown, 9, '2 unmeasured-GPU + 2 mid-JS + 1 unmeasured JS + 4 ring-wrapped = 9 unknown');
  assert.equal(Object.values(sb).reduce((a, b) => a + b, 0), ep.skips, 'sum(skipBreakdown) === skips');
  logger.close();
});

test('hz vs pacerDiv coherence prevents hz=60/pacerDiv=2 desync on Pixel LTPO & iPad ProMotion', () => {
  // Case 1: Pixel 9 LTPO idle/Play at 60 Hz (every=1) with stale pacer.div=2 -> clamps pacerDiv to 1
  const logger1 = createSkipLogger({
    storage: makeMemoryStorage(),
    now: () => 10_000,
    flushDelayMs: 0,
    attachLifecycle: false,
    getSync: () => ({ frames: 120, skips: 0, clockHz: 60, displayHz: 60, every: 1, drawHz: 60 }),
    getPacer: () => ({ div: 2, hz: 60, drawHz: 60 }),
    getView: () => ({ sig: '22222', kind: 'H', print: 'jets', chart: 'disc', zoom: 1, tier: 0, playing: true, url: '#k=22222' }),
  });
  const ep1 = logger1.flush('manual');
  assert.equal(ep1.hz, 60);
  assert.equal(ep1.pacerDiv, 1);
  assert.equal(ep1.diagnostics.pacerDiv, 1);
  logger1.close();

  // Case 2: Pixel 9 LTPO touch boost (displayHz=120, every=2, pacer.div=2) while clockHz lags at 60 -> promotes hz to 120
  const logger2 = createSkipLogger({
    storage: makeMemoryStorage(),
    now: () => 10_000,
    flushDelayMs: 0,
    attachLifecycle: false,
    getSync: () => ({ frames: 120, skips: 0, clockHz: 60, displayHz: 120, every: 2, drawHz: 60 }),
    getPacer: () => ({ div: 2, hz: 120, drawHz: 60 }),
    getView: () => ({ sig: '22222', kind: 'H', print: 'jets', chart: 'disc', zoom: 1, tier: 0, playing: false, url: '#k=22222' }),
  });
  const ep2 = logger2.flush('manual');
  assert.equal(ep2.hz, 120);
  assert.equal(ep2.pacerDiv, 2);
  assert.equal(ep2.drawHz, 60);
  logger2.close();
});

test('sleep-spanning episodeStartTs resets on visibility wake, idle-wake, and >60s idle before first frame', () => {
  const prevDoc = globalThis.document;
  const docListeners = new Map();
  const fakeDoc = {
    visibilityState: 'visible',
    addEventListener(type, fn) {
      if (!docListeners.has(type)) docListeners.set(type, []);
      docListeners.get(type).push(fn);
    },
    removeEventListener(type, fn) {
      const list = docListeners.get(type);
      if (list) { const i = list.indexOf(fn); if (i >= 0) list.splice(i, 1); }
    },
    dispatch(type) { for (const fn of (docListeners.get(type) || []).slice()) fn(); },
  };
  globalThis.document = fakeDoc;

  try {
    let clock = 1_000_000;
    let perf = 1000;
    const syncState = { frames: 0, skips: 0, clockHz: 60 };
    const logger = createSkipLogger({
      storage: makeMemoryStorage(),
      sessionStorage: makeMemoryStorage(),
      now: () => clock,
      perfNow: () => perf,
      flushDelayMs: 0,
      idleFlushDelayMs: 0,
      visitDwellMs: 0,
      getSync: () => syncState,
      getView: () => ({ sig: '3333', kind: 'H', print: 'voronoi', chart: 'disc', zoom: 1, tier: 0, playing: false, url: '#k=3333' }),
    });
    logger.onViewChange('init');

    // 1. Tab hides and sleeps for 14.75 hours (53,100,000 ms), then returns visible and draws 60 frames over 1s
    fakeDoc.visibilityState = 'hidden';
    fakeDoc.dispatch('visibilitychange');
    clock += 53_100_000;
    perf += 53_100_000;
    fakeDoc.visibilityState = 'visible';
    fakeDoc.dispatch('visibilitychange');
    clock += 1000;
    perf += 1000;
    syncState.frames += 60;
    const epWake = logger.flush('manual');
    assert.ok(epWake);
    assert.ok(epWake.durationMs <= 2000, `visibility wake must reset sleep-spanning episodeStartTs (got ${epWake.durationMs} ms)`);

    // 2. Idle sleep for 47 minutes, then idle-wake -> resets episodeStartTs
    clock += 47 * 60 * 1000;
    perf += 47 * 60 * 1000;
    logger.recordEvent('idle-wake', { reason: 'pointer' });
    clock += 500;
    perf += 500;
    syncState.frames += 30;
    const epIdleWake = logger.flush('manual');
    assert.ok(epIdleWake);
    assert.ok(epIdleWake.durationMs <= 1000, `idle-wake must reset episodeStartTs (got ${epIdleWake.durationMs} ms)`);

    // 3. No visibility/idle event, just >60s idle (2 hours) before first active frame
    clock += 2 * 60 * 60 * 1000;
    perf += 2 * 60 * 60 * 1000;
    logger.noteFrameRendered({ pane: 'pattern', drawPerfT: perf });
    clock += 800;
    perf += 800;
    syncState.frames += 45;
    const epFrameWake = logger.flush('manual');
    assert.ok(epFrameWake);
    assert.ok(epFrameWake.durationMs <= 1500, `first frame after >60s idle must reset episodeStartTs (got ${epFrameWake.durationMs} ms)`);

    logger.close();
  } finally {
    if (prevDoc === undefined) delete globalThis.document;
    else globalThis.document = prevDoc;
  }
});

test('transport resilience: bounded 32 KB localStorage outbox drains on next boot and online event; transient failures never permanently trip circuit', async () => {
  const storage = makeMemoryStorage();
  const prevWin = globalThis.window;
  const winListeners = new Map();
  globalThis.window = {
    addEventListener(type, fn) {
      if (!winListeners.has(type)) winListeners.set(type, []);
      winListeners.get(type).push(fn);
    },
    removeEventListener(type, fn) {
      const list = winListeners.get(type);
      if (list) { const i = list.indexOf(fn); if (i >= 0) list.splice(i, 1); }
    },
    dispatch(type) { for (const fn of (winListeners.get(type) || []).slice()) fn(); },
  };

  try {
    let clock = 100_000;
    let syncState = { frames: 60, skips: 1, clockHz: 60, events: [] };
    let failNetwork = true;
    const received = [];

    // Session 1: network is offline -> episodes persist into orbiflow.skipLog.outbox.v1 (<= 32 KB)
    const logger1 = createSkipLogger({
      storage,
      now: () => clock,
      random: () => 0.5,
      search: '?skiplog=https://fn-telemetry.test/api/ingest',
      batchDelayMs: 0,
      backoffBaseMs: 15_000,
      backoffMaxMs: 300_000,
      visitDwellMs: 0,
      getSync: () => syncState,
      getView: () => ({ sig: '3333', kind: 'H', print: 'voronoi', chart: 'disc', zoom: 1, tier: 0, playing: true, url: '#k=3333' }),
      fetch: async (_url, opts) => {
        if (failNetwork) throw new Error('offline');
        received.push(JSON.parse(opts.body));
        return { ok: true, status: 200, headers: new Map() };
      },
      sendBeacon: () => false, // simulate beacon failing offline
    });

    for (let i = 1; i <= 5; i++) {
      clock += 1000;
      syncState = { ...syncState, frames: i * 60, skips: i };
      logger1.flush('burst');
      await new Promise((r) => setTimeout(r, 5));
    }
    assert.equal(logger1.getTransportState().circuitOpen, false, 'offline errors must never permanently open circuit');
    const rawOutbox = storage.getItem(SKIP_LOG_OUTBOX_KEY);
    assert.ok(rawOutbox, 'outbox key orbiflow.skipLog.outbox.v1 populated on failure');
    assert.ok(rawOutbox.length <= 32768, `outbox strictly capped at <= 32 KB (got ${rawOutbox.length})`);
    assert.equal(JSON.parse(rawOutbox).length, 5);

    // Online event resets backoff and drains immediately once network returns!
    failNetwork = false;
    globalThis.window.dispatch('online');
    await new Promise((r) => setTimeout(r, 40));
    const drainedOnOnline = received.reduce((acc, b) => acc + (Array.isArray(b.episodes) ? b.episodes.length : 1), 0);
    assert.equal(drainedOnOnline, 5, 'online event immediately drains all 5 queued episodes');
    assert.equal(storage.getItem(SKIP_LOG_OUTBOX_KEY), null, 'outbox cleared after successful drain');
    logger1.close();

    // Session 2: offline again -> close tab -> Session 3 boots and drains outbox automatically!
    failNetwork = true;
    const logger2 = createSkipLogger({
      storage,
      now: () => clock,
      search: '?skiplog=https://fn-telemetry.test/api/ingest',
      batchDelayMs: 0,
      attachLifecycle: false,
      getSync: () => ({ frames: 120, skips: 2, clockHz: 60 }),
      getView: () => ({ sig: '532', kind: 'S', print: 'clocks', chart: 'globe', zoom: 1, tier: 0, playing: true, url: '#k=532' }),
      fetch: async () => { throw new Error('offline'); },
      sendBeacon: () => false,
    });
    logger2.flush('burst');
    await new Promise((r) => setTimeout(r, 10));
    logger2.close();
    assert.ok(storage.getItem(SKIP_LOG_OUTBOX_KEY), 'outbox survives tab close when beacon fails');

    const bootReceived = [];
    const logger3 = createSkipLogger({
      storage,
      now: () => clock + 5000,
      search: '?skiplog=https://fn-telemetry.test/api/ingest',
      batchDelayMs: 0,
      attachLifecycle: false,
      getSync: () => ({ frames: 0, skips: 0, clockHz: 60 }),
      getView: () => ({ sig: '532', kind: 'S', print: 'clocks', chart: 'globe', zoom: 1, tier: 0, playing: false, url: '#k=532' }),
      fetch: async (_url, opts) => {
        bootReceived.push(JSON.parse(opts.body));
        return { ok: true, status: 200, headers: new Map() };
      },
    });
    await new Promise((r) => setTimeout(r, 50));
    assert.equal(bootReceived.length, 1, 'next boot automatically drains localStorage outbox');
    assert.equal(bootReceived[0].sig, '532');
    assert.equal(storage.getItem(SKIP_LOG_OUTBOX_KEY), null);
    logger3.close();
  } finally {
    if (prevWin === undefined) delete globalThis.window;
    else globalThis.window = prevWin;
  }
});

test('multi-canvas gesture capture (#p2, #zipc, #unfc), short slow-burst (<10f) flush, and inputToHandoffMs/inputToShownMs wiring', () => {
  let clock = 50_000;
  let perf = 1000;
  const syncState = { frames: 0, skips: 0, clockHz: 60 };
  const logger = createSkipLogger({
    storage: makeMemoryStorage(),
    now: () => clock,
    perfNow: () => perf,
    flushDelayMs: 0,
    idleFlushDelayMs: 0,
    attachLifecycle: false,
    getSync: () => syncState,
    getView: () => ({ sig: '3333', kind: 'H', print: 'commas', chart: 'disc', zoom: 1, tier: 0, playing: false, url: '#k=3333' }),
  });

  const c2 = makeFakeElement({ left: 0, top: 0, width: 400, height: 600 });
  const p2 = makeFakeElement({ left: 0, top: 0, width: 400, height: 600 });
  const c3 = makeFakeElement({ left: 400, top: 0, width: 400, height: 600 });
  const zipc = makeFakeElement({ left: 400, top: 0, width: 400, height: 600 });
  const unfc = makeFakeElement({ left: 400, top: 0, width: 400, height: 600 });

  logger.attachGestureCapture({ patternEl: c2, patternEls: [c2, p2], surfaceEl: c3, surfaceEls: [c3, zipc, unfc] });

  // Drag on Commas #p2 canvas
  const dragStartPerf = perf;
  p2.dispatch('pointerdown', { pointerId: 1, pointerType: 'touch', clientX: 100, clientY: 200 });
  // Stale Element Timing presentation from a frame drawn BEFORE pointerdown must be ignored
  logger.noteFrameShown({ shownPerfT: dragStartPerf + 5, frameDrawnPerfT: dragStartPerf - 65 });
  clock += 12; perf += 12;
  p2.dispatch('pointermove', { pointerId: 1, pointerType: 'touch', clientX: 180, clientY: 220 });
  syncState.frames += 1;
  const drawPerf = perf;
  logger.noteFrameRendered({ pane: 'pattern', drawPerfT: drawPerf });
  clock += 4; perf += 4;
  logger.noteFrameHanded({ handoffPerfT: perf, frameDrawnPerfT: drawPerf });
  clock += 30; perf += 30;
  logger.noteFrameShown({ shownPerfT: perf, frameDrawnPerfT: drawPerf });
  clock += 20; perf += 20;
  p2.dispatch('pointerup', { pointerId: 1, pointerType: 'touch', clientX: 200, clientY: 230 });

  // Drag on Unfold #unfc and Zip #zipc canvases
  unfc.dispatch('pointerdown', { pointerId: 2, pointerType: 'touch', clientX: 450, clientY: 200 });
  clock += 30; perf += 30;
  unfc.dispatch('pointermove', { pointerId: 2, pointerType: 'touch', clientX: 540, clientY: 240 });
  unfc.dispatch('pointerup', { pointerId: 2, pointerType: 'touch', clientX: 550, clientY: 250 });

  zipc.dispatch('pointerdown', { pointerId: 3, pointerType: 'touch', clientX: 460, clientY: 200 });
  clock += 30; perf += 30;
  zipc.dispatch('pointermove', { pointerId: 3, pointerType: 'touch', clientX: 520, clientY: 210 });
  zipc.dispatch('pointerup', { pointerId: 3, pointerType: 'touch', clientX: 530, clientY: 220 });

  const ep = logger.flush('manual');
  assert.ok(ep);
  assert.equal(ep.swipes.length, 3, 'all 3 sibling canvases (#p2, #unfc, #zipc) must capture swipes');
  assert.equal(ep.swipes[0].target, 'pattern');
  assert.equal(ep.swipes[0].inputToHandoffMs, 16);
  assert.equal(ep.swipes[0].inputToShownMs, 46);
  assert.equal(ep.diagnostics.inputToHandoffMs, 16);
  assert.equal(ep.diagnostics.inputToShownMs, 46);
  assert.equal(ep.swipes[1].target, 'surface');
  assert.equal(ep.swipes[2].target, 'surface');

  // Episode 2 (non-first interaction): diagnostics.inputToHandoffMs/inputToShownMs still populated from episode swipes
  clock += 500; perf += 500;
  p2.dispatch('pointerdown', { pointerId: 4, pointerType: 'touch', clientX: 120, clientY: 200 });
  clock += 14; perf += 14;
  p2.dispatch('pointermove', { pointerId: 4, pointerType: 'touch', clientX: 200, clientY: 220 });
  syncState.frames += 1;
  const drawPerf2 = perf;
  logger.noteFrameRendered({ pane: 'pattern', drawPerfT: drawPerf2 });
  clock += 6; perf += 6;
  logger.noteFrameHanded({ handoffPerfT: perf, frameDrawnPerfT: drawPerf2 });
  clock += 25; perf += 25;
  logger.noteFrameShown({ shownPerfT: perf, frameDrawnPerfT: drawPerf2 });
  clock += 15; perf += 15;
  p2.dispatch('pointerup', { pointerId: 4, pointerType: 'touch', clientX: 220, clientY: 230 });
  const ep2 = logger.flush('manual');
  assert.ok(ep2);
  assert.equal(ep2.diagnostics.inputToHandoffMs, 20, 'episode 2+ must still report diagnostics.inputToHandoffMs');
  assert.equal(ep2.diagnostics.inputToShownMs, 45, 'episode 2+ must still report diagnostics.inputToShownMs');

  // Short slow-burst (<10 frames, 0 skips, no actions) still flushes when viewSwitchMs >= 150 or frameWorkMaxMs >= 60
  clock += 500;
  syncState.frames += 3;
  logger.recordViewSwitchMs(220);
  const epShort = logger.flush('idle');
  assert.ok(epShort, '<10f episode with viewSwitchMs >= 150 must not be dropped');
  assert.equal(epShort.frames, 3);
  logger.close();
});

test('Pixel Element Timing safety net (shown-gap a < b - 3) and >1000ms visible-tab freeze capture', () => {
  const freezes = [];
  const gaps = [];
  const mon = createSyncMonitor({
    trust: true,
    onFreezeStall: (ev) => freezes.push(ev),
    onShownGap: (ev) => gaps.push(ev),
  });
  let t = 1000;
  // Warm past GRACE_FRAMES with normal Element Timing presentation
  for (let i = 0; i < 8; i++, t += T60) {
    const s = mon.frame('surface', t, 60, 1);
    mon.ended(s, t + 2.0);
    mon.presented(s, t + 70);
  }
  // 5 consecutive frames with severe 120 ms Unfold work and NO Element Timing report (missing presentations)
  for (let i = 0; i < 5; i++, t += 130) {
    const s = mon.frame('surface', t, 60, 1);
    mon.ended(s, t + 120);
  }
  // Next frame presents after the 5-frame gap -> shown-gap fires AND skips > 0!
  t += T60;
  const sAfter = mon.frame('surface', t, 60, 1);
  mon.ended(sAfter, t + 2.0);
  mon.presented(sAfter, t + 70);
  assert.ok(gaps.length >= 1, '4+ missing presentations must trigger onShownGap');
  assert.ok(mon.stats().skips >= 1, 'severe work overrun across missing presentations must book skips instead of reporting 0');

  // Visible-tab active freeze (2200 ms > BREAK_MS=1000, <= 10000 ms)
  t += 2200;
  const sFreeze = mon.frame('surface', t, 60, 1);
  assert.ok(freezes.some((f) => f.dt >= 2100 && f.kind === 'freeze-stall'), '2200 ms rAF freeze captured via onFreezeStall');
  // Single synchronous 1800 ms frame work stall in ended()
  mon.ended(sFreeze, t + 1800);
  assert.ok(freezes.some((f) => f.dt >= 1790 && f.kind === 'work-freeze'), '1800 ms work freeze captured via onFreezeStall');
  assert.ok(mon.stats().freezeStalls >= 2);
  assert.ok(mon.stats().freezeMaxMs >= 2100);
});

test('mr-06 Clocks idle animation loop invokes onFrame/onIdle and mr-02 GPU fence tracker reports queue depth with null gpuMs when timerSupported=false', () => {
  // 1. mr-06: clocks-view idle animation calls onFrame(t) and onIdle()
  const framed = [];
  let idleCalls = 0;
  const queuedRafs = [];
  const fakeCanvas = {
    hidden: true, width: 400, height: 400,
    getContext: () => ({
      setTransform() {}, clearRect() {}, save() {}, restore() {}, beginPath() {}, closePath() {},
      moveTo() {}, lineTo() {}, arc() {}, fill() {}, stroke() {}, rect() {}, clip() {},
    }),
  };
  const cv = createClocksView({
    canvas: fakeCanvas,
    isShown: () => true,
    pictureDue: () => true,
    paneAnimating: () => false,
    requestFrame: (fn) => { queuedRafs.push(fn); return queuedRafs.length; },
    cancelFrame: () => {},
    onFrame: (t) => framed.push(t),
    onIdle: () => { idleCalls += 1; },
    getModel: () => null,
    getBase: () => null,
    getPlan: () => null,
    getDisc: () => null,
  });
  cv.setOn(true, false);
  assert.equal(queuedRafs.length, 1);
  queuedRafs.shift()(1016.67);
  assert.deepEqual(framed, [1016.67], 'Clocks idle tick must feed onFrame(t)');
  cv.setOn(false, false);
  assert.equal(idleCalls, 1, 'stopping Clocks idle animation must invoke onIdle()');

  // 2. mr-02: GPU fence tracker populates gpuQueueMsMax / gpuInFlightMax while keeping gpuMsP50/P95/Max null when timerSupported=false
  let tNow = 1000;
  let signaled = false;
  const fakeGl = {
    SYNC_GPU_COMMANDS_COMPLETE: 0x9117,
    ALREADY_SIGNALED: 0x911a,
    CONDITION_SATISFIED: 0x911c,
    TIMEOUT_EXPIRED: 0x911b,
    WAIT_FAILED: 0x911d,
    fenceSync: () => ({ id: ++tNow }),
    flush: () => {},
    deleteSync: () => {},
    clientWaitSync: () => (signaled ? 0x911a : 0x911b),
  };
  const fence = createGpuFenceTracker(fakeGl, { now: () => tNow });
  fence.push(1000);
  tNow = 1042;
  const polled = fence.poll(1042);
  assert.equal(polled.inFlight, 1);
  assert.equal(polled.queueMs, 42);
  const fst = fence.stats();

  const logger = createSkipLogger({
    storage: makeMemoryStorage(),
    now: () => 50_000,
    flushDelayMs: 0,
    attachLifecycle: false,
    getSync: () => ({ frames: 60, skips: 0, clockHz: 60 }),
    getGpuMetrics: () => ({
      source: 'clocks-ball-gl',
      gpuGeneration: fst.generation,
      gpuFrameSeq: 1,
      gpuMs: null, gpuMsP95: null, gpuMsMax: null,
      gpuInFlight: fst.inFlight,
      gpuQueueMs: fst.queueMs,
      gpuQueueMsMax: fst.queueMsMax,
      gpuFenceSeq: fst.fenceSeq,
      gpuFencePollSeq: fst.pollSeq,
      gpuFenceGen: fst.generation,
      timerSupported: false,
      renderW: 1032, renderH: 1376,
    }),
    getView: () => ({ sig: '*2222', kind: 'E', print: 'clocks', chart: 'riemann', zoom: 1, tier: 0, playing: true, url: '#k=*2222' }),
  });
  const ep = logger.flush('manual');
  assert.ok(ep?.gpuMetrics);
  assert.equal(ep.gpuMetrics.source, 'clocks-ball-gl');
  assert.equal(ep.gpuMetrics.timerSupported, false);
  assert.equal(ep.gpuMetrics.gpuMsP50, null);
  assert.equal(ep.gpuMetrics.gpuMsP95, null);
  assert.equal(ep.gpuMetrics.gpuMsMax, null);
  assert.equal(ep.gpuMetrics.gpuQueueMsMax, 42);
  assert.equal(ep.gpuMetrics.gpuInFlightMax, 1);
  signaled = true;
  fence.poll(1060);
  assert.equal(fence.stats().inFlight, 0);
  logger.close();
});

test('device identity hardening: sessionStorage/window.name fallback, async uaHints refresh, iPad M1/M4 viewport hint, and Android Pixel GPU fallback', async () => {
  // 1. iPad M4 (1376) vs M1 (1366) viewport hint preserving ^iPad prefix
  const prevWin = globalThis.window;
  const prevScr = globalThis.screen;
  try {
    globalThis.window = { innerWidth: 1376, innerHeight: 1032, devicePixelRatio: 2, name: '' };
    globalThis.screen = { width: 1376, height: 1032 };
    const m4 = collectDeviceInfo({
      navigator: { userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15', maxTouchPoints: 5 },
      getGpuRenderer: () => 'Apple GPU',
    });
    assert.equal(m4.model, 'iPad (M4)', `expected iPad (M4) model hint, got ${m4.model}`);

    globalThis.window = { innerWidth: 1024, innerHeight: 1366, devicePixelRatio: 2, name: '' };
    globalThis.screen = { width: 1024, height: 1366 };
    const m1 = collectDeviceInfo({
      navigator: { userAgent: 'Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) AppleWebKit/605.1.15 CriOS/131.0 Safari/604.1', maxTouchPoints: 5 },
      getGpuRenderer: () => 'Apple GPU',
    });
    assert.equal(m1.model, 'iPad (M1)', `expected iPad (M1) model hint, got ${m1.model}`);

    // Stranger 9.7" (1024x768) and 11" (1194x834) iPads must stay plain 'iPad' (not misclassified as M1/M4)
    globalThis.window = { innerWidth: 1024, innerHeight: 768, devicePixelRatio: 2, name: '' };
    globalThis.screen = { width: 1024, height: 768 };
    const old97 = collectDeviceInfo({
      navigator: { userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15', maxTouchPoints: 5 },
      getGpuRenderer: () => 'Apple GPU',
    });
    assert.equal(old97.model, 'iPad', '9.7" 1024x768 iPad must not be mislabeled as M1');

    globalThis.window = { innerWidth: 1194, innerHeight: 834, devicePixelRatio: 2, name: '' };
    globalThis.screen = { width: 1194, height: 834 };
    const pro11 = collectDeviceInfo({
      navigator: { userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15', maxTouchPoints: 5 },
      getGpuRenderer: () => 'Apple GPU',
    });
    assert.equal(pro11.model, 'iPad', '11" 1194x834 iPad must stay plain iPad');

    // 2. Android reduced UA in Spacesheep iframe keeps empty model & ^Android autoName prefix so GPU matchers work
    globalThis.window = { innerWidth: 412, innerHeight: 915, devicePixelRatio: 3, name: '' };
    globalThis.screen = { width: 412, height: 915 };
    const p9 = collectDeviceInfo({
      navigator: { userAgent: 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile Safari/537.36' },
      getGpuRenderer: () => 'ANGLE (ARM, Mali-G715, OpenGL ES 3.2)',
    });
    assert.equal(p9.model, '');
    assert.match(p9.autoName, /^Android\b.*Mali-G715/);
    const p10 = collectDeviceInfo({
      navigator: { userAgent: 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile Safari/537.36' },
      getGpuRenderer: () => 'ANGLE (Imagination Technologies, PowerVR D-Series DXT-48-1536, OpenGL ES 3.2)',
    });
    assert.equal(p10.model, '');
    assert.match(p10.autoName, /^Android\b.*PowerVR/);

    // 3. When localStorage throws, deviceId persists via sessionStorage; when both throw, persists via window.name
    const throwingStorage = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); } };
    const sess = makeMemoryStorage();
    const lSess = createSkipLogger({ storage: throwingStorage, sessionStorage: sess, attachLifecycle: false, getSync: () => ({ frames: 0, skips: 0 }) });
    const id1 = lSess.getDeviceId();
    assert.equal(sess.getItem(SKIP_LOG_DEVICE_ID_KEY), id1);
    lSess.close();
    const lSess2 = createSkipLogger({ storage: throwingStorage, sessionStorage: sess, attachLifecycle: false, getSync: () => ({ frames: 0, skips: 0 }) });
    assert.equal(lSess2.getDeviceId(), id1, 'reuses sessionStorage deviceId across iframe reload');
    lSess2.close();

    globalThis.window.name = '';
    const lWin = createSkipLogger({ storage: throwingStorage, sessionStorage: throwingStorage, attachLifecycle: false, getSync: () => ({ frames: 0, skips: 0 }) });
    const idWin = lWin.getDeviceId();
    assert.ok(globalThis.window.name.includes(idWin), 'persists deviceId in window.name when both storages throw');
    lWin.close();
    const lWin2 = createSkipLogger({ storage: throwingStorage, sessionStorage: throwingStorage, attachLifecycle: false, getSync: () => ({ frames: 0, skips: 0 }) });
    assert.equal(lWin2.getDeviceId(), idWin, 'reuses window.name deviceId across same-tab reload');
    lWin2.close();

    // 4. Async userAgentData.getHighEntropyValues refreshes cachedDevice
    let resolveHints;
    const hintsPromise = new Promise((r) => { resolveHints = r; });
    const lHints = createSkipLogger({
      storage: makeMemoryStorage(),
      attachLifecycle: false,
      navigator: {
        userAgent: 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile Safari/537.36',
        userAgentData: { getHighEntropyValues: () => hintsPromise },
      },
      getSync: () => ({ frames: 30, skips: 0, clockHz: 60 }),
      getView: () => ({ sig: '3333', kind: 'H', print: 'voronoi', chart: 'disc', zoom: 1, tier: 0, playing: false, url: '#k=3333' }),
    });
    const before = lHints.flush('manual');
    assert.equal(before.device.model, '');
    resolveHints({ model: 'Pixel 10 Pro XL', platform: 'Android', platformVersion: '16.0.0' });
    await new Promise((r) => setTimeout(r, 15));
    const after = lHints.recordMarker('post-hints');
    assert.equal(after.device.model, 'Pixel 10 Pro XL', 'resolved high-entropy hints must refresh cachedDevice');
    lHints.close();
  } finally {
    if (prevWin === undefined) delete globalThis.window;
    else globalThis.window = prevWin;
    if (prevScr === undefined) delete globalThis.screen;
    else globalThis.screen = prevScr;
  }
});

test('mr-12: endStreak schedules gl-error check at rest and records gl-error anomaly', async () => {
  let errCalls = 0;
  const fakeGl = {
    NO_ERROR: 0,
    isContextLost: () => false,
    getError: () => { errCalls += 1; return 0x0502; }, // INVALID_OPERATION
  };
  const meter = createPageMeter({
    rootEl: { classList: { toggle() {} } },
    fpsBtn: null, fpsHideBtn: null, fpsCanvas: null,
    isDark: () => true,
    getModel: () => null,
    getPrint: () => ({ kind: 'jets' }),
    getDisc: () => ({}),
    getFluid: () => ({ getGlContext: () => ({ gl: fakeGl }) }),
    getChainGl: () => null,
    getStage: () => null,
    getMotionPacer: () => null,
    getGovernor: () => null,
    getSkipLog: () => null,
    getTimes: () => null,
    getC2El: () => null, getC3El: () => null,
    getFrameDrawCount: () => 0,
    isInTick: () => false, isShown2: () => true, isShown3: () => false,
    isSurfaceGuestActive: () => false,
    fluidy: () => true, activeChart: () => 'disc',
    fitMain: () => {},
    onEndPatternStreak: () => {},
    isMoving: () => false,
  });

  meter.endStreak('pattern');
  await new Promise((r) => setTimeout(r, 60));
  assert.ok(errCalls >= 1, 'endStreak at rest must run gl.getError() check (mr-12)');
  const anoms = meter.fidelity.get().anomalies;
  assert.ok(anoms.some((a) => a.kind === 'gl-error' && a.code === 0x0502), 'gl-error anomaly recorded at rest');
});

test('verifier #25 regressions: ancestor stopPropagation capture, zero-frame gpuQueue non-bleed, 5x300ms Unfold shown-gap, <10f hidden sleep reset, split-pane gl3 metrics + Surface-only gl-error, and Retry-After backoff retryNow', async () => {
  // 1. Ancestor capture stopPropagation() on stage2 (#p2) and #zipview (#zipc) must not block gesture capture, and non-stopped events must not double-count
  const prevWin = globalThis.window;
  const prevDoc = globalThis.document;
  try {
    const winListeners = new Map();
    const fakeWin = {
      innerWidth: 1024, innerHeight: 768, devicePixelRatio: 2, name: '',
      addEventListener(type, fn, opts) {
        const cap = opts === true || Boolean(opts && opts.capture);
        if (!winListeners.has(type)) winListeners.set(type, []);
        winListeners.get(type).push({ fn, cap });
      },
      removeEventListener(type, fn, opts) {
        const cap = opts === true || Boolean(opts && opts.capture);
        const arr = winListeners.get(type);
        if (!arr) return;
        const idx = arr.findIndex((e) => e.fn === fn && e.cap === cap);
        if (idx >= 0) arr.splice(idx, 1);
      },
      dispatchWithCapture(type, target, evInit, { ancestorStops = false } = {}) {
        const ev = { type, target, ...evInit };
        for (const l of (winListeners.get(type) || []).slice()) if (l.cap) l.fn(ev);
        if (!ancestorStops) target.dispatch(type, ev);
      },
    };
    globalThis.window = fakeWin;
    let clock = 100_000, perf = 1000;
    const logger = createSkipLogger({
      storage: makeMemoryStorage(),
      now: () => clock, perfNow: () => perf,
      flushDelayMs: 0, idleFlushDelayMs: 0, attachLifecycle: false,
      getSync: () => ({ frames: 30, skips: 0, clockHz: 60 }),
      getView: () => ({ sig: '3333', kind: 'H', print: 'commas', chart: 'disc', zoom: 1, tier: 0, playing: false, url: '#k=3333' }),
    });
    const c2 = makeFakeElement({ left: 0, top: 0, width: 400, height: 600 });
    const p2 = makeFakeElement({ left: 0, top: 0, width: 400, height: 600 });
    const c3 = makeFakeElement({ left: 400, top: 0, width: 400, height: 600 });
    const zipc = makeFakeElement({ left: 400, top: 0, width: 400, height: 600 });
    logger.attachGestureCapture({ patternEl: c2, patternEls: [p2], surfaceEl: c3, surfaceEls: [zipc] });

    // #p2 drag killed by stage2 ancestor capture stopPropagation() -> STILL captured via window capture!
    fakeWin.dispatchWithCapture('pointerdown', p2, { pointerId: 11, pointerType: 'touch', clientX: 80, clientY: 200 }, { ancestorStops: true });
    clock += 20; perf += 20;
    fakeWin.dispatchWithCapture('pointermove', p2, { pointerId: 11, pointerType: 'touch', clientX: 180, clientY: 220 }, { ancestorStops: true });
    clock += 20; perf += 20;
    fakeWin.dispatchWithCapture('pointerup', p2, { pointerId: 11, pointerType: 'touch', clientX: 200, clientY: 225 }, { ancestorStops: true });

    // #c2 drag NOT stopped by ancestor -> captured ONCE (no double-count!)
    fakeWin.dispatchWithCapture('pointerdown', c2, { pointerId: 12, pointerType: 'touch', clientX: 90, clientY: 200 }, { ancestorStops: false });
    clock += 20; perf += 20;
    fakeWin.dispatchWithCapture('pointermove', c2, { pointerId: 12, pointerType: 'touch', clientX: 190, clientY: 220 }, { ancestorStops: false });
    clock += 20; perf += 20;
    fakeWin.dispatchWithCapture('pointerup', c2, { pointerId: 12, pointerType: 'touch', clientX: 210, clientY: 225 }, { ancestorStops: false });

    // #zipc wheel killed by #zipview ancestor capture stopPropagation() -> STILL captured via window capture!
    fakeWin.dispatchWithCapture('wheel', zipc, { deltaX: 0, deltaY: 120, clientX: 500, clientY: 300 }, { ancestorStops: true });
    clock += 300; perf += 300;
    const ep = logger.flush('manual');
    assert.equal(ep.swipes.length, 2, 'must capture stopped #p2 swipe once + unstopped #c2 swipe once (no double-count)');
    assert.ok(ep.actions.includes('wheel'), '#zipc wheel stopped by ancestor must still be recorded');
    logger.close();

    // 2. Stale gpuQueueMsMax / gpuInFlightMax must NOT bleed into a frames === 0 episode when sequence counters did not advance
    let syncFrames = 60;
    const gmState = {
      source: 'clocks-ball-gl', timerSupported: false,
      gpuGeneration: 1, gpuFenceGen: 1, gpuFrameSeq: 60, gpuFenceSeq: 12, gpuFencePollSeq: 12,
      gpuQueueMs: 55, gpuQueueMsMax: 55, gpuInFlight: 1,
      renderW: 1024, renderH: 1024,
    };
    const gLog = createSkipLogger({
      storage: makeMemoryStorage(),
      now: () => clock, perfNow: () => perf,
      flushDelayMs: 0, idleFlushDelayMs: 0, attachLifecycle: false,
      getSync: () => ({ frames: syncFrames, skips: 0, clockHz: 60 }),
      getGpuMetrics: () => ({ ...gmState }),
      getView: () => ({ sig: '*2222', kind: 'E', print: 'clocks', chart: 'riemann', zoom: 1, tier: 0, playing: false, url: '#k=*2222' }),
    });
    const epActive = gLog.flush('manual');
    assert.equal(epActive.gpuMetrics.gpuQueueMsMax, 55);
    assert.equal(epActive.gpuMetrics.gpuInFlightMax, 1);
    clock += 500;
    const epIdle0 = gLog.recordMarker('idle-check');
    assert.equal(epIdle0.frames, 0);
    assert.equal(epIdle0.gpuMetrics?.gpuQueueMsMax ?? null, null, 'f=0 episode must not bleed stale gpuQueueMsMax=55');
    assert.equal(epIdle0.gpuMetrics?.gpuInFlightMax ?? 0, 0, 'f=0 episode must not bleed stale gpuInFlightMax=1');
    gLog.close();

    // 3. Exact Unfold #14885/#15082 pattern: 5 consecutive 300 ms frames (310 ms spacing, dP = 1566 ms > BREAK_MS) with missing Element Timing
    const gaps = [];
    const mon = createSyncMonitor({ trust: true, onShownGap: (ev) => gaps.push(ev) });
    let t = 1000;
    for (let i = 0; i < 8; i++, t += T60) {
      const s = mon.frame('surface', t, 60, 1);
      mon.ended(s, t + 2.0);
      mon.presented(s, t + 70);
    }
    for (let i = 0; i < 5; i++, t += 310) {
      const s = mon.frame('surface', t, 60, 1);
      mon.ended(s, t + 300);
    }
    t += T60;
    const sClean = mon.frame('surface', t, 60, 1);
    mon.ended(sClean, t + 2.0);
    mon.presented(sClean, t + 70);
    assert.ok(gaps.length >= 1, '5 missing presentations must trigger onShownGap');
    assert.ok(mon.stats().skips >= 1, '5x 300ms frames with dP > BREAK_MS must book skips >= 1 instead of 0');
    assert.ok((mon.stats().causeCounts['work-overrun'] || 0) >= 1, 'booked shown-gap skips from heavy work must attribute to work-overrun');

    // 4. <10 stray quiet settle frames before 14h visibilitychange:hidden must NOT produce a 14h durationMs on wake
    const docListeners = new Map();
    const fakeDoc = {
      visibilityState: 'visible',
      addEventListener(type, fn) { if (!docListeners.has(type)) docListeners.set(type, []); docListeners.get(type).push(fn); },
      removeEventListener(type, fn) { const a = docListeners.get(type); if (a) { const i = a.indexOf(fn); if (i >= 0) a.splice(i, 1); } },
      emit(type) { for (const fn of (docListeners.get(type) || []).slice()) fn(); },
    };
    globalThis.document = fakeDoc;
    let sleepClock = 1_700_000_000_000;
    const sleepSync = { frames: 0, skips: 0, clockHz: 60 };
    const sleepLog = createSkipLogger({
      storage: makeMemoryStorage(),
      sessionStorage: makeMemoryStorage(),
      now: () => sleepClock, perfNow: () => sleepClock - 1_700_000_000_000,
      flushDelayMs: 0, idleFlushDelayMs: 0, visitDwellMs: 0, attachLifecycle: true,
      getSync: () => sleepSync,
      getSyncCursor: () => ({ frames: sleepSync.frames, skips: sleepSync.skips, serial: sleepSync.frames - 1, generation: 1 }),
      getView: () => ({ sig: '3333', kind: 'H', print: 'voronoi', chart: 'disc', zoom: 1, tier: 0, playing: false, url: '#k=3333' }),
    });
    // 4 quiet settle frames (< 10) before tab goes hidden
    sleepSync.frames = 4;
    sleepClock += 80;
    fakeDoc.visibilityState = 'hidden';
    fakeDoc.emit('visibilitychange');
    // 14 hours hidden
    sleepClock += 14 * 3600 * 1000;
    fakeDoc.visibilityState = 'visible';
    fakeDoc.emit('visibilitychange');
    // Active 2-second burst after wake
    sleepClock += 2000;
    sleepSync.frames += 120;
    const epAfterSleep = sleepLog.flush('manual');
    assert.ok(epAfterSleep);
    assert.ok(epAfterSleep.durationMs <= 3000, `expected <=3000ms after 14h hidden with 4 stray pre-hide frames, got ${epAfterSleep.durationMs}`);
    sleepLog.close();

    // 5a. Split layout (isShown2 && isShown3) with 2D pattern falls back to stage.getGpuMetrics(), AND Surface-only (!isShown2 && isShown3) runs glErrorCheckTask on stage.gl
    const fakeStageGm = { source: 'gl3', timerSupported: false, gpuMs: null, gpuQueueMs: 12, gpuQueueMsMax: 12, gpuInFlight: 1, gpuFenceSeq: 2, gpuFencePollSeq: 2, renderW: 600, renderH: 600 };
    const pfSplit = createPageFidelity(withPage({
      rootEl: { classList: { contains: () => false, add() {}, remove() {}, toggle() {} } },
      fpsBtn: null, fpsHideBtn: null, fpsCanvas: null,
      c2El: { width: 800, height: 600, addEventListener() {}, removeEventListener() {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: 400, height: 300 }) },
      c3El: { width: 600, height: 600, addEventListener() {}, removeEventListener() {}, getBoundingClientRect: () => ({ left: 400, top: 0, width: 300, height: 300 }) },
      isDark: () => false,
      getModel: () => ({ kind: 'E' }), getPrint: () => ({ kind: 'voronoi' }),
      getDisc: () => ({ renderPath: () => '2d', getGpuMetrics: () => null, rect: () => ({ left: 0, top: 0, width: 400, height: 300 }) }),
      getFluid: () => ({ hasDomain: () => false, isActive: () => false, isPainting: () => false, isRunning: () => false }),
      getChainGl: () => null, getMotionPacer: () => null,
      getStage: () => ({ ok: true, getGpuMetrics: () => fakeStageGm, rect: () => ({ left: 400, top: 0, width: 300, height: 300 }) }),
      getPaneBridge: () => ({ on: false, getGl: () => null }), getPane: () => null,
      getPlayCtrl: () => ({ getPlay: () => null, playSummary: () => null }),
      getFluidInitStats: () => null, getFstate: () => ({}), getLodGov: () => ({}),
      getFrameDrawCount: () => 5, getTimes: () => null, isInTick: () => false,
      isShown2: () => true, isShown3: () => true,
      getOverlayState: () => ({}), getUnfoldView: () => null, getZipView: () => null, getClocksView: () => null,
      fluidy: () => false, activeChart: () => 'plane', getSurfaceStats: () => null,
      getPendingSlide: () => false, getGlide: () => false, fitMain: () => {},
      onEndPatternStreak: () => {}, isMoving: () => false,
    }));
    assert.equal(pfSplit.activeGpuMetrics()?.source, 'gl3', 'split layout with 2D pattern must fall back to stage.getGpuMetrics()');

    let surfErrCalls = 0;
    const surfGl = { NO_ERROR: 0, isContextLost: () => false, getError: () => { surfErrCalls += 1; return 0x0505; } };
    const surfMeter = createPageMeter({
      rootEl: { classList: { toggle() {} } },
      fpsBtn: null, fpsHideBtn: null, fpsCanvas: null,
      isDark: () => true, getModel: () => null, getPrint: () => ({ kind: 'voronoi' }),
      getDisc: () => ({}), getFluid: () => null, getChainGl: () => null,
      getStage: () => ({ gl: surfGl }),
      getMotionPacer: () => null, getGovernor: () => null, getSkipLog: () => null,
      getTimes: () => null, getC2El: () => null, getC3El: () => null,
      getFrameDrawCount: () => 0, isInTick: () => false,
      isShown2: () => false, isShown3: () => true,
      isSurfaceGuestActive: () => false, fluidy: () => false, activeChart: () => 'disc',
      fitMain: () => {}, onEndPatternStreak: () => {}, isMoving: () => false,
    });
    surfMeter.endStreak('surface');
    await new Promise((r) => setTimeout(r, 60));
    assert.ok(surfErrCalls >= 1, 'Surface-only phone tab (!isShown2 && isShown3) must still run glErrorCheckTask on stage.gl');
    assert.ok(surfMeter.fidelity.get().anomalies.some((a) => a.kind === 'gl-error' && a.code === 0x0505 && a.source === 'gl3'));

    // 5b. Backoff deferral (e.g. 200 + Retry-After) sets hasPendingRetry=true so getOutboxCount() > 0 and retryNow() drains it
    let fetchCalls = 0;
    let bClock = 500_000;
    const bLog = createSkipLogger({
      storage: makeMemoryStorage(),
      now: () => bClock,
      defaultEndpoint: 'https://fn-telemetry.mathornament.workers.dev/api/ingest',
      hostname: 'yaroslavvb.github.io', protocol: 'https:',
      flushDelayMs: 0, idleFlushDelayMs: 0, batchDelayMs: 0, attachLifecycle: false,
      fetch: async () => {
        fetchCalls += 1;
        return fetchCalls === 1
          ? { ok: true, status: 200, headers: new Map([['Retry-After', '30']]) }
          : { ok: true, status: 200, headers: new Map() };
      },
      getSync: () => ({ frames: fetchCalls * 30 + 30, skips: 0, clockHz: 60 }),
      getView: () => ({ sig: '3333', kind: 'H', print: 'voronoi', chart: 'disc', zoom: 1, tier: 0, playing: false, url: '#k=3333' }),
    });
    bLog.flush('manual');
    await new Promise((r) => setTimeout(r, 15));
    assert.equal(fetchCalls, 1);
    // Second episode arrives during Retry-After backoff -> queued as pending retry
    bClock += 1000;
    bLog.recordMarker('during-retry-after');
    assert.equal(bLog.getTransportState().queuedCount, 1);
    assert.ok(bLog.getTransportState().outboxCount >= 1, 'episode queued during Retry-After must set hasPendingRetry (outboxCount >= 1)');
    // Backoff expires -> noteActivity / retryNow drains it!
    bClock += 35_000;
    bLog.recordAction('drag');
    await new Promise((r) => setTimeout(r, 25));
    assert.equal(fetchCalls, 2, 'activity after Retry-After expiry must drain deferred episode via retryNow()');
    bLog.close();
  } finally {
    if (prevWin === undefined) delete globalThis.window;
    else globalThis.window = prevWin;
    if (prevDoc === undefined) delete globalThis.document;
    else globalThis.document = prevDoc;
  }
});
