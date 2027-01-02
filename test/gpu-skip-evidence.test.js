import assert from 'node:assert/strict';
import test from 'node:test';
import { createPageMeter } from '../src/page-meter.js';
import { loop } from '../src/loop.js';
import { formatSkipEventsBatch } from '../src/skip-log-format.js';
import { createGpuFrameMonitor } from '../src/gpu-monitor.js';
import { createSyncMonitor } from '../src/vsync.js';

// Delayed callbacks, delayed end markers and genuine slow drawings with
// identical total elapsed time. Handover is from the NEXT beat in all cases.
for (const hz of [60, 120]) {
  test(`surface skips at ${hz} Hz require same-frame evidence to clear the draw`, () => {
    // (the next beat is called as the picture's time is over, 28.4 ms after its own: until Sat 2 Jan 2027 the picture took 29.6 ms in each row, and that beat came up to 16 ms later for no reason)
    const due = 1000 / hz, took = due + 28.4;
    for (const [offset, start, end, wait] of [
      [0, took - 2, took - 1, true], [0, 1, 2, true], [0, due - 2, due - 1, true], [0, 1, took - 1, false],
      [1, took - 2, took - 1, false], [0, 28, 27, false], [0, took - 1, took + 2, false], [0, 10, took - 5, false],
    ]) {
      const m = createSyncMonitor({ targetHz: 60 });
      let t = 0;
      const frame = (dt = 1000 / 60) => m.frame('surface', t += dt, hz, hz / 60);
      for (let i = 0; i < 24; i++) {
        const s = frame();
        m.ended(s, t + 2);
        m.handed(t + 1000 / hz, 1, 0.4);
      }
      const s = frame();
      m.ended(s, t + took, null, t + offset, t + start, t + end);
      // (as the loop tells it: how long the draw was at work after that beat was due, and how late the beat was in all)
      m.overlap(t + due, Math.max(0, Math.min(end, took) - Math.max(start, due)), 0, 28.6);
      m.handed(t + due, 28.6, 28.4);
      const { events, skips, causeCounts } = m.stats();
      const e = events[0];
      assert.deepEqual([skips, events.length, e.refreshes, e.n], [2, 1, 4, 2]);
      assert.equal(e.workMs.toFixed(1), took.toFixed(1));
      const cause = wait ? 'clock' : 'work-overrun';
      assert.equal(e.primaryCause, cause);
      assert.equal(causeCounts[cause], 2);
      const batch = formatSkipEventsBatch([{ ...e, jsMs: 0.5, gpuMs: 3.09 }], [], 'shown', 0, 0, () => {}, {});
      assert.equal(batch.skipEvents[0].primaryCause, cause);
      assert.equal(batch.skipBreakdown.cpuJs, wait ? 0 : 2);
      assert.equal(batch.skipBreakdown.unknown, wait ? 2 : 0);
      if (!wait) continue;
      assert.match(batch.skipEvents[0].cause, /before draw .*draw 1.0 ms, after draw/);
      // Merging a shorter elapsed frame with genuinely expensive drawing
      // must restore the work witness without discarding the longest delay.
      const next = frame(1000 / 30);
      m.ended(next, t + 22, null, t, t, t + 21);
      m.handed(t + 1000 / hz, 20, 18);
      const merged = m.stats().events[0];
      assert.equal(merged.primaryCause, 'work-overrun');
      assert.match(merged.cause, /longest draw 21.0 ms/);
      assert.equal(merged.workMs.toFixed(1), took.toFixed(1));
    }
  });
}

// A query and a fence have independent lifetimes on each painter. The
// monitor's own cooldown can hide duplicates, so count what reaches it.
function pageMeter() {
  return createPageMeter({
    rootEl: { classList: { toggle() {}, add() {} } },
    getPrint: () => ({ kind: 'jets' }), getMotionPacer: () => null,
    getFrameDrawCount: () => 0, getSkipLog: () => null,
  });
}

function readings(t) {
  const meter = pageMeter(), timers = [], queues = [];
  t.mock.method(meter.syncMon, 'noteGpuOverrun', (now, ms) => { timers.push(ms); return false; });
  t.mock.method(meter.syncMon, 'noteGpuQueue', (now, n, ms) => { queues.push(ms); return false; });
  const send = (source, fields = {}) => meter.noteGpuMetrics({
    source, gpuMs: 28, gpuInFlight: 2, gpuQueueMs: 35, gpuGeneration: 1, gpuSampleSeq: 3,
    gpuFenceGen: 1, gpuFenceSeq: 5, ...fields,
  }, 1000);
  return { timers, queues, send };
}

test('a GPU wait adds one skip across a round trip and a fresh wait still counts', t => {
  t.mock.method(loop, 'later', () => {});
  t.mock.method(globalThis, 'setTimeout', () => 0);
  const m = pageMeter(), sync = m.syncMon;
  let now = 1000;
  function draw(n) {
    for (let i = 0; i < n; i++) {
      now += 1000 / 60;
      sync.clock(now);
      sync.handed(now, 0.4);
      sync.frame('pattern', now, 60, 1);
    }
  }
  const wait = { source: 'gl3', gpuInFlight: 2, gpuQueueMs: 43, gpuFenceGen: 1, gpuFenceSeq: 22 };
  draw(60);
  assert.equal(sync.skips(), 0);
  m.noteGpuMetrics(wait, now);
  assert.equal(sync.skips(), 1);
  draw(5);
  m.noteGpuMetrics({ source: 'chain-gl', gpuSampleSeq: 1, gpuMs: 4 }, now);
  draw(5);
  m.noteGpuMetrics(wait, now);
  assert.equal(sync.skips(), 1, 'the old wait is still the last one known');
  draw(5);
  m.noteGpuMetrics({ ...wait, gpuFenceSeq: 23, gpuQueueMs: 45 }, now);
  assert.equal(sync.skips(), 2);
  assert.deepEqual(sync.stats().events.map(e => e.gpuQueueMs), [43, 45]);
});

test('one pending wait across ten more submissions is one estimate, even beyond the merge window', t => {
  t.mock.method(loop, 'later', () => {});
  t.mock.method(globalThis, 'setTimeout', () => 0);
  for (const hz of [60, 120]) {
    let now = 1000, issued = 0, retired = 0;
    const gl = {
      SYNC_GPU_COMMANDS_COMPLETE: 1, WAIT_FAILED: 2, ALREADY_SIGNALED: 3, TIMEOUT_EXPIRED: 4,
      fenceSync: () => ++issued, deleteSync() {},
      clientWaitSync: id => id <= retired ? gl.ALREADY_SIGNALED : gl.TIMEOUT_EXPIRED,
    };
    const gpu = createGpuFrameMonitor(gl, { now: () => now, installGlHooks: false });
    const m = pageMeter(), sync = m.syncMon;
    function tick(clear = false, gap = 1) {
      now += gap * 1000 / 60;
      sync.clock(now);
      sync.handed(now, 0.4);
      sync.frame('pattern', now, hz, hz / 60);
      if (clear) retired = issued;
      gpu.beginFrame(true);
      m.noteGpuMetrics(gpu.endFrame(true), now);
    }
    for (let i = 0; i < 60; i++) tick(true);
    tick();
    assert.equal(sync.skips(), 0, 'the first poll is within budget');
    for (let i = 1; i < 10; i++) tick();
    assert.equal(sync.skips(), 1);
    const first = sync.stats();
    assert.deepEqual(first.events.map(e => [e.n, e.lost]), [[1, 1]]);
    assert.equal(first.lostRefreshes, hz / 60);
    assert.ok(gpu.getMetrics().gpuQueueMsMax >= 166, 'peak age survives');
    for (let i = 0; i < 8; i++) tick(true);
    tick(); tick();
    assert.equal(sync.skips(), 2, 'the next independent wait counts');
    for (let i = 0; i < 8; i++) tick(true);
    tick(false, 5);
    assert.ok(sync.skips() >= 6, 'a measured four-picture hold still counts in full');
    const held = sync.skips();
    for (let i = 0; i < 8; i++) tick();
    assert.equal(sync.skips(), held, 'the same wait cannot charge the measured hold again');
    gpu.dispose();
  }
});

test('oldest fence numbers are local to the painter and generation', t => {
  t.mock.method(loop, 'later', () => {});
  t.mock.method(globalThis, 'setTimeout', () => 0);
  const m = pageMeter(), sync = m.syncMon;
  let now = 1000;
  function sample(source, gpuFenceGen, gpuFenceSeq) {
    for (let j = 0; j < 12; j++) {
      now += 1000 / 60;
      sync.clock(now); sync.handed(now, 0.4); sync.frame('pattern', now);
    }
    m.noteGpuMetrics({ source, gpuFenceGen, gpuFenceSeq, gpuOldestFenceSeq: 1, gpuInFlight: 2, gpuQueueMs: 43 }, now);
  }
  sample('chain-gl', 1, 2);
  sample('gl3', 1, 2);
  sample('chain-gl', 1, 3);
  assert.equal(sync.skips(), 2);
  sample('chain-gl', 2, 2);
  assert.equal(sync.skips(), 3);
});

test('returning to a painter cannot charge the same timer or fence again', t => {
  const { timers, queues, send } = readings(t);
  send('chain-gl');
  send('gl3', { timerSupported: false, gpuMs: null, gpuSampleSeq: undefined, gpuQueueMs: 6 });
  send('chain-gl');
  send('chain-gl', { gpuSampleSeq: 4, gpuMs: 30 });
  send('chain-gl', { gpuSampleSeq: 4, gpuFenceSeq: 6, gpuQueueMs: 38 });
  assert.deepEqual(timers, [28, 30]);
  assert.deepEqual(queues, [35, 6, 38]);
});

test('each generation can reuse a sequence number without resetting its neighbour', t => {
  const { timers, queues, send } = readings(t);
  send('fluid-gl');
  send('fluid-gl', { gpuGeneration: 2, gpuMs: 32 });
  send('fluid-gl', { gpuGeneration: 2, gpuFenceGen: 2, gpuQueueMs: 40 });
  assert.deepEqual(timers, [28, 32]);
  assert.deepEqual(queues, [35, 40]);
});

test('a fallback cannot reset a cursor, a newly created painter can', t => {
  const { timers, queues, send } = readings(t);
  send('chain-gl', { gpuFrameSeq: 120 });
  send('chain-gl', { gpuGeneration: undefined, gpuFenceGen: undefined, gpuSampleSeq: undefined, gpuFenceSeq: undefined });
  send('chain-gl', { gpuFrameSeq: 121 });
  send('chain-gl', { gpuFrameSeq: 5, gpuMs: 4, gpuQueueMs: 5 });
  assert.deepEqual(timers, [28, 4]);
  assert.deepEqual(queues, [35, 5]);
});

test('foreign and unavailable timer results leave valid queue readings intact', t => {
  const { timers, queues, send } = readings(t);
  send('chain-gl', { gpuSampleSource: 'fluid-gl' });
  send('chain-gl', { gpuSampleSeq: 4, timerSupported: false });
  send('chain-gl', { gpuSampleSeq: 5, gpuSampleSource: 'chain-gl', gpuMs: 3 });
  assert.deepEqual(timers, [3]);
  assert.deepEqual(queues, [35]);
});

test('a stale sample cannot rewind a generation, but a legacy monitor can restart', t => {
  const { timers, queues, send } = readings(t);
  send('chain-gl');
  send('chain-gl', { gpuSampleSeq: 1, gpuFenceSeq: 2 });
  send('chain-gl');
  const legacy = { gpuGeneration: undefined, gpuFenceGen: undefined };
  send('legacy', legacy);
  send('legacy', { ...legacy, gpuSampleSeq: 1, gpuFenceSeq: 2, gpuMs: 2, gpuQueueMs: 3 });
  assert.deepEqual(timers, [28, 28, 2]);
  assert.deepEqual(queues, [35, 35, 3]);
});

test('late GPU measurements stay with the run, painter and context that submitted them', t => {
  t.mock.method(loop, 'later', () => {});
  t.mock.method(globalThis, 'setTimeout', () => 0);
  for (const hz of [60, 120]) {
    const m = pageMeter(), sync = m.syncMon;
    let now = 1000;
    function draw(n) {
      for (let i = 0; i < n; i++) {
        now += 1000 / 60;
        sync.clock(now); sync.handed(now, 0.4); sync.frame('pattern', now, hz, hz / 60);
      }
    }
    const send = (source, seq, extra = {}) => m.noteGpuMetrics({
      source, gpuSampleSeq: seq, gpuSampleFrame: seq, gpuMs: 19, gpuGeneration: 1,
      gpuSampleIssuedAt: now - 34, ...extra,
    }, now);
    draw(12);
    const issued = now;
    sync.rest();
    draw(12);
    send('fluid-gl', 1, { gpuSampleIssuedAt: issued, gpuMs: 36 });
    assert.equal(sync.skips(), 0, 'the prior run finished late');
    send('fluid-gl', 2);
    draw(4);
    send('chain-gl', 1);
    assert.equal(sync.skips(), 0, 'two different painters');
    draw(4);
    send('chain-gl', 1, { gpuGeneration: 2 });
    assert.equal(sync.skips(), 0, 'recreated painter');
    draw(4);
    send('chain-gl', 2, { gpuGeneration: 2 });
    assert.equal(sync.skips(), 1, 'a sparse timer still sees two successive overruns');
    draw(5);
    send('chain-gl', 3, { gpuGeneration: 2, gpuSampleFrame: 2, gpuMs: 35 });
    assert.equal(sync.skips(), 1, 'a fresh sequence cannot charge the same draw again');
    send('chain-gl', 4, { gpuGeneration: 2, gpuSampleIssuedAt: issued, gpuMs: 38,
      gpuInFlight: 2, gpuQueueMs: 40, gpuFenceSeq: 2, gpuOldestFenceSeq: 1 });
    assert.equal(sync.skips(), 2, 'an old timer and a genuine current fence wait');
    assert.equal(sync.lastEvent().gpuQueueMs, 40);
  }
});

function batch(events, contexts, fallbackGpu) {
  const skipContextMap = new Map(contexts.map((c, i) => ['id:' + (i + 1), c]));
  return formatSkipEventsBatch(events.map((ev, i) => ({ id: i + 1, at: 100 + 40 * i,
    kinds: ['gpu'], ...ev })), [], 'handover', 0, 0, () => {}, { skipContextMap, fallbackGpu });
}

test('the event timer wins, queue age is separate, a later sample cannot explain an old delay', () => {
  const { skipEvents: [timer, queue, frame, later], skipBreakdown } = batch([
    { gpuMs: 26.789, gpuQueueMs: 32.461 },
    { gpuQueueMs: 41.301 },
    {},
    { kinds: ['held'], shownMs: 21, jsMs: 2 },
  ], [{ gpuMs: 4 }, { gpuMs: null }, { gpuMs: 5 }], { gpuMs: 6 });
  assert.equal(timer.gpuMs, 26.79);
  assert.equal(timer.gpuMsSource, 'event');
  assert.equal(timer.gpuQueueMs, 32.46);
  assert.equal(queue.gpuQueueMs, 41.3);
  assert.equal(queue.gpuMs, undefined);
  assert.equal(queue.gpuMsSource, undefined);
  assert.equal(frame.gpuMs, 5);
  assert.equal(frame.gpuMsSource, 'frame');
  assert.equal(later.gpuMs, 6);
  assert.equal(later.gpuMsSource, 'snapshot');
  assert.equal(skipBreakdown.unknown, 1);
});

test('a resize, later work and episode totals cannot identify what stalled a frame', () => {
  const closing = { compilesInEpisode: 3, fboAllocsInEpisode: 2, fallbackTier: 2,
    fallbackPhase: { phase: 'play', stage: 'simulation', jsMs: 30, resChanged: true },
    fallbackGpu: { compiledThisFrame: true, fboAllocThisFrame: true, fboPasses: 18 } };
  const rows = [{}, { resChanged: true }, { fboAlloc: true }, { compiled: true }, { jsMs: 18 }];
  const { skipBreakdown: b, skipEvents: events } = formatSkipEventsBatch(
    rows.map((e, i) => ({ ...e, at: i * 100, kinds: ['held'], shownMs: 24 })),
    [], 'shown', 0, 0, () => {}, closing);
  assert.deepEqual([b.unknown, b.fboAlloc, b.shaderCompile, b.cpuJs], [2, 1, 1, 1]);
  for (const key of ['tier', 'phase', 'jsMs', 'stage', 'resChanged', 'compiled', 'fboAlloc', 'fboPasses'])
    assert.equal(events[0][key], undefined, key);
  assert.equal(events[1].resChanged, true);
  assert.equal(events[2].fboAlloc, true);
});

test('unsupported and unstarted GPU timers remain missing while measured zero survives', () => {
  for (const sample of [{ gpuMs: null }, { gpuMs: 0, gpuSampleSeq: 0 }, { gpuMs: 0, timerSupported: false },
    { gpuMs: 30, gpuSampleOverWall: true },
    { gpuMs: 8, source: 'gl3', gpuSampleSource: 'chain-gl' }]) {
    const [ev] = batch([{ gpuQueueMs: 40 }], [], sample).skipEvents;
    assert.equal(ev.gpuMs, undefined);
    assert.equal(ev.gpuMsSource, undefined);
  }
  assert.equal(batch([{}], [], { gpuSampleSeq: 1, gpuMs: 0 }).skipEvents[0].gpuMs, 0);
});

test('timers longer than wall time never cost a skip and skipped query IDs break a run', t => {
  t.mock.method(loop, 'later', () => {});
  t.mock.method(globalThis, 'setTimeout', () => 0);
  const m = pageMeter(), sync = m.syncMon;
  let now = 0;
  function send(id, extra = {}) {
    for (let i = 0; i < 12; i++) {
      now += 1000 / 60;
      sync.clock(now); sync.handed(now, 0.4); sync.frame('pattern', now, 60, 1);
    }
    m.noteGpuMetrics({ source: 'fluid-gl', gpuSampleSeq: id, gpuSampleQueryId: id,
      gpuSampleFrame: 2 * id, gpuMs: 19, ...extra }, now);
  }
  send(1);
  send(3); // The middle result was not observed by the live meter.
  assert.equal(sync.skips(), 0);
  send(4, { gpuSampleOverWall: true, gpuMs: 30 });
  send(5);
  assert.equal(sync.skips(), 0);
  send(6);
  assert.equal(sync.skips(), 1, 'two consecutive valid readings on a sparse timer');
  send(7, { gpuSampleOverWall: true, gpuMs: 30, gpuInFlight: 2,
    gpuQueueMs: 40, gpuFenceSeq: 2, gpuOldestFenceSeq: 1 });
  assert.equal(sync.skips(), 2);
  assert.equal(sync.lastEvent().gpuQueueMs, 40);
});

test('a short CPU frame and an impossible GPU duration cannot identify the cause of a hold', () => {
  const hold = { kinds: ['held'], shownMs: 21, jsMs: 2 };
  const impossible = { gpuMs: 30, gpuSampleOverWall: true };
  const { skipEvents, skipBreakdown } = batch([hold, { ...hold, ...impossible }, hold],
    [impossible, {}, { gpuMs: 27, gpuSampleOverWall: false }]);
  assert.equal(skipBreakdown.unknown, 2);
  assert.equal(skipBreakdown.gpuBackpressure, 1);
  assert.deepEqual(skipEvents.map(e => e.gpuMs), [undefined, undefined, 27]);
});
