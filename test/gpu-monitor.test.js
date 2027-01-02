import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createGpuFenceTracker,
  createGpuFrameMonitor,
  createChainGpuTimer,
} from '../src/gpu-monitor.js';

function makeMockGl({ hasTimer = true } = {}) {
  let nextSyncId = 1;
  let nextQueryId = 1;
  let flushCalls = 0;
  let deletedSyncs = 0;
  const activeSyncs = new Set();
  const signaledSyncs = new Set();
  const queryAvail = new Map();
  const queryResult = new Map();
  let activeQuery = null;

  const ext = hasTimer ? {
    TIME_ELAPSED_EXT: 0x88BF,
    GPU_DISJOINT_EXT: 0x8FBB,
  } : null;

  const gl = {
    SYNC_GPU_COMMANDS_COMPLETE: 0x9117,
    ALREADY_SIGNALED: 0x911A,
    TIMEOUT_EXPIRED: 0x911B,
    CONDITION_SATISFIED: 0x911C,
    WAIT_FAILED: 0x911D,
    QUERY_RESULT_AVAILABLE: 0x8867,
    QUERY_RESULT: 0x8866,
    fenceSync(cond, flags) {
      assert.equal(cond, 0x9117);
      assert.equal(flags, 0);
      const id = { id: nextSyncId++ };
      activeSyncs.add(id);
      return id;
    },
    flush() {
      flushCalls += 1;
    },
    clientWaitSync(sync, flags, timeout) {
      assert.equal(flags, 0);
      assert.equal(timeout, 0);
      if (!activeSyncs.has(sync)) return gl.WAIT_FAILED;
      return signaledSyncs.has(sync) ? gl.ALREADY_SIGNALED : gl.TIMEOUT_EXPIRED;
    },
    deleteSync(sync) {
      if (activeSyncs.delete(sync)) deletedSyncs += 1;
      signaledSyncs.delete(sync);
    },
    getExtension(name) {
      return name === 'EXT_disjoint_timer_query_webgl2' ? ext : null;
    },
    getParameter(p) {
      if (ext && p === ext.GPU_DISJOINT_EXT) return 0;
      return 0;
    },
    createQuery() {
      return { qid: nextQueryId++ };
    },
    beginQuery(target, q) {
      assert.equal(target, ext.TIME_ELAPSED_EXT);
      activeQuery = q;
    },
    endQuery(target) {
      assert.equal(target, ext.TIME_ELAPSED_EXT);
      if (activeQuery) {
        queryAvail.set(activeQuery, false);
        activeQuery = null;
      }
    },
    getQueryParameter(q, pname) {
      if (pname === gl.QUERY_RESULT_AVAILABLE) return !!queryAvail.get(q);
      if (pname === gl.QUERY_RESULT) return queryResult.get(q) ?? 0;
      return 0;
    },
    // Test helpers:
    _signalAll() {
      for (const s of activeSyncs) signaledSyncs.add(s);
    },
    _signalOldest(k = 1) {
      let left = k;
      for (const s of activeSyncs) {
        if (left-- <= 0) break;
        signaledSyncs.add(s);
      }
    },
    _completeAllQueries(ns) {
      for (const q of queryAvail.keys()) {
        queryAvail.set(q, true);
        queryResult.set(q, ns);
      }
    },
    _counts: () => ({
      flushCalls,
      deletedSyncs,
      activeSyncs: activeSyncs.size,
    }),
  };
  return gl;
}

test('a fence that the card has passed tells the page\'s line how far that is, and one that it has not that it is at work; one that nobody came to says nothing', () => {
  let clock = 1000, given = 0;
  const told = [], looks = new Set(), gl = makeMockGl(), line = { end: () => given, cameTo: (n) => told.push(n), isFenced: (look) => looks.add(look) };
  const tracker = createGpuFenceTracker(gl, { staleMs: 500, now: () => clock, line }), isAtWork = () => [...looks].some((look) => look());
  given = 7; tracker.push(); given = 12; tracker.push();
  assert.deepEqual([looks.size, isAtWork(), told], [1, true, []], 'asked of one tracker once');
  gl._signalAll(); assert.deepEqual([isAtWork(), told], [false, [7, 12]], 'whoever asks between two pictures finds it out, and not the next picture alone');
  given = 20; tracker.push(); clock += 501;
  assert.deepEqual([isAtWork(), told], [false, [7, 12]], 'an old one is given up, and the card may be anywhere');
  tracker.push(); tracker.onContextLost(); assert.equal(isAtWork(), false, 'nor does the page wait for a context that was taken away');
  // (in WebKit the page stands for each look at one: the line is told what the painter finds of its own accord, and has none to look at)
  const other = makeMockGl(), its = createGpuFenceTracker(other, { now: () => clock, line, mayLook: false }); looks.clear(); told.length = 0;
  given = 30; its.push(); other._signalAll(); assert.deepEqual([looks.size, told], [0, []]); its.poll(clock); assert.deepEqual(told, [30]);
});

// (each such look is a question to the process that draws, and the page stands until that has come to it: 4 ms each on a tab's first press. rhythm.js, begunLate)
test('by itself a tracker has its fences looked at between two pictures in Chrome, and never in WebKit', () => {
  const was = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  try {
    for (const [vendor, asked] of [['Google Inc.', 1], ['Apple Computer, Inc.', 0]]) {
      Object.defineProperty(globalThis, 'navigator', { value: { vendor }, configurable: true });
      const looks = new Set(), line = { end: () => 1, cameTo: () => {}, isFenced: (look) => looks.add(look) }, tracker = createGpuFenceTracker(makeMockGl(), { line });
      tracker.push(); assert.equal(looks.size, asked, vendor);
    }
  } finally { if (was) Object.defineProperty(globalThis, 'navigator', was); else delete globalThis.navigator; }
});

test('createGpuFenceTracker: tracks inFlight & age non-blockingly, flushes once per push, evicts overflow & stale fences', () => {
  let clock = 1000;
  const gl = makeMockGl();
  const tracker = createGpuFenceTracker(gl, { maxInFlight: 3, staleMs: 500, now: () => clock });

  // Frame 1: nothing in flight, push 1 fence
  let st = tracker.poll(clock);
  assert.deepEqual(st, { inFlight: 0, queueMs: 0 });
  assert.equal(tracker.push(clock), true);
  assert.equal(gl._counts().flushCalls, 1);

  // Signal before Frame 2: clean retirement
  gl._signalAll();
  clock += 16.7;
  st = tracker.poll(clock);
  assert.deepEqual(st, { inFlight: 0, queueMs: 0 });
  assert.equal(gl._counts().activeSyncs, 0);
  assert.equal(gl._counts().deletedSyncs, 1);

  // Back-pressure: 3 unsignaled frames queued -> overflow evicts oldest without leak
  assert.equal(tracker.push(clock), true);
  clock += 16.7;
  st = tracker.poll(clock);
  assert.equal(st.inFlight, 1);
  assert.ok(Math.abs(st.queueMs - 16.7) < 1e-6);

  assert.equal(tracker.push(clock), true);
  clock += 16.7;
  st = tracker.poll(clock);
  assert.equal(st.inFlight, 2);
  assert.ok(Math.abs(st.queueMs - 33.4) < 1e-6);

  assert.equal(tracker.push(clock), true);
  clock += 16.7;
  st = tracker.poll(clock);
  assert.equal(st.inFlight, 3);
  assert.equal(tracker.stats().oldestFenceSeq, 2);
  assert.equal(tracker.push(clock), true); // evicts oldest
  assert.equal(gl._counts().activeSyncs, 3);
  assert.equal(tracker.stats().oldestFenceSeq, 2, 'the published age still belongs to the pre-push head');
  tracker.poll(clock);
  assert.equal(tracker.stats().oldestFenceSeq, 3);

  // Stale gap > 500 ms prunes old fences cleanly
  clock += 600;
  st = tracker.poll(clock);
  assert.equal(tracker.stats().oldestFenceSeq, 0);
  assert.deepEqual(st, { inFlight: 0, queueMs: 0 });
  assert.equal(gl._counts().activeSyncs, 0);

  // Context loss clears without calling deleteSync on dead context
  assert.equal(tracker.push(clock), true);
  const delBefore = gl._counts().deletedSyncs;
  tracker.onContextLost();
  assert.equal(gl._counts().deletedSyncs, delBefore);
  assert.deepEqual(tracker.poll(clock + 16), { inFlight: 0, queueMs: 0 });
});

test('createGpuFrameMonitor: coalesces nested beginFrame/endFrame and reports timer + fence queue metrics', () => {
  let clock = 2000;
  const gl = makeMockGl({ hasTimer: true });
  const mon = createGpuFrameMonitor(gl, { source: 'chain-gl', now: () => clock });

  // Nested call (e.g. domain-gl -> chain-gl) pushes only 1 fence and runs 1 timer query
  mon.beginFrame(1600, 1200, clock);
  mon.beginFrame(1600, 1200, clock);
  mon.endFrame(true, clock);
  assert.equal(gl._counts().activeSyncs, 0, 'inner endFrame must not push early');
  mon.endFrame(true, clock);
  assert.equal(gl._counts().activeSyncs, 1, 'outer endFrame pushes single fence');
  assert.equal(gl._counts().flushCalls, 1);

  // Simulate GPU query completing (3.5 ms) while fence stays unsignaled across 2 frames
  gl._completeAllQueries(3_500_000);
  clock += 16.7;
  mon.beginFrame(1600, 1200, clock);
  mon.endFrame(true, clock);
  let m = mon.getMetrics();
  assert.equal(m.source, 'chain-gl');
  assert.equal(m.gpuMs, 3.5);
  assert.equal(m.gpuSampleSeq, 1);
  assert.equal(m.gpuInFlight, 1);
  assert.ok(Math.abs(m.gpuQueueMs - 16.7) < 0.05);
  assert.equal(m.gpuFenceSeq, 2);
  assert.equal(m.gpuOldestFenceSeq, 1);
  assert.equal(m.renderW, 1600);
  assert.equal(m.renderH, 1200);
  assert.equal(m.simRes, 0);

  // Non-drawing frame (drew = false) must NOT push a new fence
  gl._signalAll();
  clock += 16.7;
  mon.beginFrame(1600, 1200, clock);
  mon.endFrame(false, clock);
  m = mon.getMetrics();
  assert.equal(m.gpuInFlight, 0);
  assert.equal(m.gpuFenceSeq, 2);
  assert.equal(m.gpuOldestFenceSeq, 0);
  assert.equal(m.fboPasses, 0);
});

test('createChainGpuTimer: integrates fence queue tracker with EXT_disjoint_timer_query_webgl2, FBO/draw hooks, and context loss', () => {
  let clock = 3000;
  const gl = makeMockGl({ hasTimer: true });
  gl.FRAMEBUFFER = 0x8D40;
  gl.DRAW_FRAMEBUFFER = 0x8CA9;
  gl.bindFramebuffer = () => {};
  gl.drawArrays = () => {};
  let dims = { w: 1596, h: 1326 };
  const timer = createChainGpuTimer(gl, {
    everyNthMoving: 2,
    getDims: () => dims,
    getMeta: () => ({ dyeRes: 0, shutTaps: 12 }),
    now: () => clock,
  });

  // Outer frame with FBO bind + draw call pushes 1 fence and flushes once
  timer.beginFrame(true);
  gl.bindFramebuffer(gl.FRAMEBUFFER, { id: 'fbo1' });
  gl.drawArrays(4, 0, 6);
  const m1 = timer.endFrame();
  assert.equal(gl._counts().activeSyncs, 1);
  assert.equal(gl._counts().flushCalls, 1);
  assert.equal(m1.source, 'chain-gl');
  assert.equal(m1.fboPasses, 1);
  assert.equal(m1.drawCalls, 1);
  assert.equal(m1.gpuFenceSeq, 1);
  assert.equal(m1.gpuInFlight, 0);

  // Nested frame next tick while fence remains unsignaled reports queue depth + age
  gl._completeAllQueries(2_250_000);
  clock += 33.4;
  timer.beginFrame(false);
  timer.beginFrame(true);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.drawArrays(4, 0, 6);
  const inner = timer.endFrame();
  assert.equal(gl._counts().activeSyncs, 1, 'inner endFrame does not push duplicate fence');
  assert.equal(inner.gpuFenceSeq, 1);
  const m2 = timer.endFrame();
  assert.equal(gl._counts().activeSyncs, 2);
  assert.equal(m2.gpuFenceSeq, 2);
  assert.equal(m2.gpuInFlight, 1);
  assert.ok(Math.abs(m2.gpuQueueMs - 33.4) < 0.05);
  assert.ok(m2.gpuQueueMsMax >= 33.3);
  assert.equal(m2.gpuMs, 2.25);

  // Context loss + resetTimer clears queue without calling deleteSync on dead context
  const delBefore = gl._counts().deletedSyncs;
  timer.onContextLost();
  assert.equal(gl._counts().deletedSyncs, delBefore);
  timer.resetTimer();
  const mReset = timer.getMetrics();
  assert.equal(mReset.gpuInFlight, 0);
  assert.equal(mReset.gpuFenceSeq, 0);
});

test('unified gpu-monitor: GL counter hooks track drawArrays/drawElements/instanced/bindFramebuffer/compiles/FBO allocs and restore on dispose', () => {
  let clock = 4000;
  const gl = makeMockGl({ hasTimer: true });
  gl.FRAMEBUFFER = 0x8D40;
  gl.DRAW_FRAMEBUFFER = 0x8CA9;
  gl.READ_FRAMEBUFFER = 0x8CA8;
  const origDrawArrays = () => {};
  const origDrawElements = () => {};
  const origDrawArraysInstanced = () => {};
  const origDrawElementsInstanced = () => {};
  const origBindFramebuffer = () => {};
  const origLinkProgram = () => {};
  const origCreateFramebuffer = () => ({ id: 'fbo' });
  gl.drawArrays = origDrawArrays;
  gl.drawElements = origDrawElements;
  gl.drawArraysInstanced = origDrawArraysInstanced;
  gl.drawElementsInstanced = origDrawElementsInstanced;
  gl.bindFramebuffer = origBindFramebuffer;
  gl.linkProgram = origLinkProgram;
  gl.createFramebuffer = origCreateFramebuffer;

  const mon = createGpuFrameMonitor(gl, {
    source: 'chain-gl',
    strictDrawCounts: true,
    now: () => clock,
  });

  // Compiles & FBO allocs outside/inside frames increment per-frame & total counts
  gl.linkProgram({});
  gl.createFramebuffer();
  mon.beginFrame(true, clock);
  gl.linkProgram({});
  gl.createFramebuffer();
  gl.createFramebuffer();
  // Draws to FBO via DRAW_FRAMEBUFFER count as fboPasses; READ_FRAMEBUFFER does not clobber draw target
  gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, { id: 'fboA' });
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
  gl.drawArrays(4, 0, 3);
  gl.drawElements(4, 6, 0x1403, 0);
  gl.drawArraysInstanced(4, 0, 4, 10);
  gl.drawElementsInstanced(4, 6, 0x1403, 0, 5);
  // Draws to default framebuffer (null) count as drawCalls only
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.drawArrays(4, 0, 3);
  const m1 = mon.endFrame(true, clock);

  assert.equal(m1.drawCalls, 5);
  assert.equal(m1.fboPasses, 4);
  assert.equal(m1.compiledThisFrame, 1);
  assert.equal(m1.fboAllocThisFrame, 2);
  assert.equal(m1.totalCompiles, 2);
  assert.equal(m1.totalFboAllocs, 3);

  // Next frame resets per-frame counters while preserving totals
  clock += 16.7;
  mon.beginFrame(false, clock);
  gl.drawArrays(4, 0, 3);
  const m2 = mon.endFrame(true, clock);
  assert.equal(m2.drawCalls, 1);
  assert.equal(m2.fboPasses, 0);
  assert.equal(m2.compiledThisFrame, 0);
  assert.equal(m2.fboAllocThisFrame, 0);
  assert.equal(m2.totalCompiles, 2);
  assert.equal(m2.totalFboAllocs, 3);

  // dispose() restores original GL methods cleanly
  mon.dispose();
  assert.equal(gl.drawArrays, origDrawArrays);
  assert.equal(gl.drawElements, origDrawElements);
  assert.equal(gl.drawArraysInstanced, origDrawArraysInstanced);
  assert.equal(gl.drawElementsInstanced, origDrawElementsInstanced);
  assert.equal(gl.bindFramebuffer, origBindFramebuffer);
  assert.equal(gl.linkProgram, origLinkProgram);
  assert.equal(gl.createFramebuffer, origCreateFramebuffer);

  // Fallback compileShader hook works when mock GL omits linkProgram
  const glMinimal = makeMockGl({ hasTimer: false });
  glMinimal.compileShader = () => {};
  const monMinimal = createGpuFrameMonitor(glMinimal, { source: 'chain-gl', now: () => clock });
  monMinimal.beginFrame(false, clock);
  glMinimal.compileShader({});
  const mm = monMinimal.endFrame(true, clock);
  assert.equal(mm.compiledThisFrame, 1);
  assert.equal(mm.totalCompiles, 1);
  monMinimal.dispose();
});

test('createChainGpuTimer (gpu-monitor.js): everyNthMoving cadence, 2-slot ring, snapshot/metrics, reinit, and disjoint handling', () => {
  let clock = 5000;
  let disjoint = false;
  let dims = { w: 1200, h: 900 };
  const queries = [];
  const begun = [];
  const ext = { TIME_ELAPSED_EXT: 0x88BF, GPU_DISJOINT_EXT: 0x8FBB };
  const gl = makeMockGl({ hasTimer: true });
  gl.FRAMEBUFFER = 0x8D40;
  gl.DRAW_FRAMEBUFFER = 0x8CA9;
  gl.bindFramebuffer = () => {};
  gl.drawArrays = () => {};
  gl.linkProgram = () => {};
  gl.createFramebuffer = () => ({});
  gl.getExtension = (name) => (name === 'EXT_disjoint_timer_query_webgl2' ? ext : null);
  gl.getParameter = (p) => (p === ext.GPU_DISJOINT_EXT ? disjoint : 0);
  gl.createQuery = () => {
    const q = { id: queries.length + 1, ready: false, ns: 0 };
    queries.push(q);
    return q;
  };
  gl.beginQuery = (_t, q) => { begun.push(q); };
  gl.endQuery = () => {};
  gl.getQueryParameter = (q, p) => (p === gl.QUERY_RESULT_AVAILABLE ? q.ready : q.ns);

  const timer = createChainGpuTimer(gl, {
    everyNthMoving: 4,
    ringSize: 2,
    historySize: 16,
    getDims: () => dims,
    getMeta: () => ({ dyeRes: 512, shutTaps: 8 }),
    now: () => clock,
  });
  assert.equal(timer.hasTimerExt(), true);
  assert.equal(queries.length, 2, 'ringSize=2 allocates 2 timer queries');

  // Idle frames never issue timer queries
  assert.equal(timer.beginFrame(false), false);
  gl.drawArrays(4, 0, 3);
  timer.endFrame();
  assert.equal(begun.length, 0);

  // Moving cadence 1-in-4: moving frames 0, 1, 2, 3 -> query starts on moving frame 0 (tick % 4 === 0), skipped on 1,2,3, next on 4
  assert.equal(timer.beginFrame(true), true);
  timer.endFrame();
  assert.equal(begun.length, 1);

  for (let i = 0; i < 3; i++) {
    clock += 16.7;
    assert.equal(timer.beginFrame(true), false, `moving frame ${i + 1} skipped by everyNthMoving=4`);
    timer.endFrame();
  }
  assert.equal(begun.length, 1);

  clock += 16.7;
  assert.equal(timer.beginFrame(true), true, '4th moving frame after first issues next query');
  timer.endFrame();
  assert.equal(begun.length, 2);

  // Complete first query and verify snapshot() & metrics getter
  begun[0].ready = true;
  begun[0].ns = 5_250_000;
  assert.equal(timer.poll(), true);
  const snap = timer.snapshot();
  assert.strictEqual(snap, timer.metrics);
  assert.equal(snap.source, 'chain-gl');
  assert.equal(snap.gpuMs, 5.25);
  assert.equal(snap.gpuSampleSeq, 1);
  assert.equal(snap.renderW, 1200);
  assert.equal(snap.renderH, 900);
  assert.equal(snap.dyeRes, 512);
  assert.equal(snap.shutTaps, 8);

  // Disjoint discards in-flight query cleanly
  disjoint = true;
  begun[1].ready = true;
  begun[1].ns = 500_000_000;
  assert.equal(timer.poll(), false);
  assert.equal(timer.getMetrics().gpuSampleSeq, 1);
  assert.equal(timer.getMetrics().gpuMsMax, 5.25);

  // Reinit onto a fresh WebGL context resets timer & moves hooks
  disjoint = false;
  const gl2 = makeMockGl({ hasTimer: false });
  gl2.drawArrays = () => {};
  timer.reinit(gl2);
  assert.equal(timer.hasTimerExt(), false);
  timer.beginFrame(true);
  gl2.drawArrays(4, 0, 3);
  const mReinit = timer.endFrame();
  assert.equal(mReinit.drawCalls, 1);
  assert.equal(mReinit.gpuSampleSeq, 0);
  timer.dispose();
});

test('timer ring wrap keeps every result in the episode and the newest draw on screen', () => {
  for (const separate of [true, false]) {
    const gl = makeMockGl(), queries = [];
    gl.beginQuery = (_, q) => { q.ready = false; queries.push(q); };
    gl.endQuery = () => {};
    gl.getQueryParameter = (q, p) => p === gl.QUERY_RESULT_AVAILABLE ? q.ready : q.ms * 1e6;
    const mon = createGpuFrameMonitor(gl, { source: 'fluid-gl', ringSize: 2, everyNthMoving: 1 });
    function issue(at, ms) {
      assert.equal(mon.beginFrame(true, at), true);
      queries.at(-1).ms = ms;
      mon.endFrame(true, at + 1);
    }
    issue(10, 4);
    queries[0].ready = true;
    issue(27, 35);
    issue(44, 2);
    queries[2].ready = true;
    queries[1].ready = !separate;
    mon.poll(62);
    queries[1].ready = true;
    mon.poll(78);
    const snap = mon.snapshot();
    assert.equal(snap.gpuSampleSeq, 3);
    assert.equal(snap.gpuSampleFrame, 3);
    assert.equal(snap.gpuSampleIssuedAt, 44);
    assert.equal(snap.gpuMs, 2);
    assert.equal(snap.gpuMsMax, 35);
    assert.deepEqual(snap._readSamplesSince(0).sort((a,b) => a.sourceFrame - b.sourceFrame)
      .map(s => [s.sourceFrame, s.ms]), [[1, 4], [2, 35], [3, 2]]);
    mon.dispose();
  }
});

test('createGpuFrameMonitor fluid-gl mode: beginGpuFrameCounters + split step/render snapshot + metadata + fence', () => {
  let clock = 6000;
  const gl = makeMockGl({ hasTimer: true });
  gl.FRAMEBUFFER = 0x8D40;
  gl.DRAW_FRAMEBUFFER = 0x8CA9;
  gl.bindFramebuffer = () => {};
  gl.drawArrays = () => {};
  gl.drawElements = () => {};
  gl.linkProgram = () => {};
  gl.createFramebuffer = () => ({});

  const mon = createGpuFrameMonitor(gl, {
    source: 'fluid-gl',
    ringSize: 6,
    historySize: 32,
    now: () => clock,
  });

  // step() starts counters & timer query, snapshots intermediate state without pushing fence
  assert.equal(mon.beginGpuFrameCounters(clock), true);
  gl.bindFramebuffer(gl.FRAMEBUFFER, { id: 'vel' });
  gl.drawArrays(4, 0, 3);
  gl.drawArrays(4, 0, 3);
  const stepSnap = mon.snapshot(false, {
    renderW: 1600,
    renderH: 1200,
    simRes: 160,
    dyeRes: 512,
    childActive: true,
    childRes: 1024,
    cuspCount: 2,
  }, clock);
  assert.equal(stepSnap.source, 'fluid-gl');
  assert.equal(stepSnap.fboPasses, 2);
  assert.equal(stepSnap.drawCalls, 2);
  assert.equal(stepSnap.gpuFenceSeq, 0, 'step snapshot must not push fence');
  assert.equal(gl._counts().activeSyncs, 0);

  // render() in same frame calls beginGpuFrameCounters() as a no-op and accumulates draws
  assert.equal(mon.beginGpuFrameCounters(clock), false);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.drawElements(4, 6, 0x1403, 0);
  const renderSnap = mon.snapshot(true, {
    renderW: 1600,
    renderH: 1200,
    simRes: 160,
    dyeRes: 512,
    childActive: true,
    childRes: 1024,
    cuspCount: 2,
    bloomLevels: 4,
    shutTaps: 16,
  }, clock);
  assert.strictEqual(renderSnap, stepSnap, 'snapshot must reuse pre-allocated scratch object');
  assert.equal(renderSnap.fboPasses, 2);
  assert.equal(renderSnap.drawCalls, 3);
  assert.equal(renderSnap.simRes, 160);
  assert.equal(renderSnap.dyeRes, 512);
  assert.equal(renderSnap.childActive, true);
  assert.equal(renderSnap.childRes, 1024);
  assert.equal(renderSnap.cuspCount, 2);
  assert.equal(renderSnap.bloomLevels, 4);
  assert.equal(renderSnap.shutTaps, 16);
  assert.equal(renderSnap.gpuFenceSeq, 1);
  assert.equal(gl._counts().activeSyncs, 1);

  // Next frame sees completed query + in-flight fence age
  gl._completeAllQueries(6_400_000);
  clock += 16.7;
  assert.equal(mon.beginGpuFrameCounters(clock), true);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.drawArrays(4, 0, 3);
  const snap2 = mon.snapshot(true, { renderW: 1600, renderH: 1200, simRes: 160, dyeRes: 512 }, clock);
  assert.equal(snap2.gpuMs, 6.4);
  assert.equal(snap2.gpuSampleSeq, 1);
  assert.equal(snap2.gpuInFlight, 1);
  assert.ok(Math.abs(snap2.gpuQueueMs - 16.7) < 0.05);
  assert.equal(snap2.drawCalls, 1);
  assert.equal(snap2.fboPasses, 0);
  mon.dispose();
});

test('over-wall GPU readings use actual query calls, independent of supplied frame times', () => {
  let clock = 100;
  const gl = makeMockGl();
  const mon = createGpuFrameMonitor(gl, { now: () => clock, everyNthMoving: 1 });
  const get = gl.getQueryParameter;
  gl.getQueryParameter = (q, param) => {
    if (param === gl.QUERY_RESULT) clock += 2;
    return get(q, param);
  };
  for (const [ms, over] of [[30, true], [17, false], [16, false], [18, true]]) {
    mon.beginFrame(true, clock - 20);
    mon.endFrame(true, clock);
    gl._completeAllQueries(ms * 1e6);
    clock += 14;
    mon.poll(clock);
    const gm = mon.snapshot();
    assert.equal(gm.gpuMs, ms);
    assert.equal(gm.gpuSampleOverWall, over);
    const [s] = gm._readSamplesSince(gm.gpuSampleSeq - 1);
    assert.equal(s.overWall, over);
    assert.equal(s.queryId, gm.gpuSampleQueryId);
  }
  mon.reset();
  assert.equal(mon.snapshot().gpuSampleOverWall, false);
  mon.dispose();
});
