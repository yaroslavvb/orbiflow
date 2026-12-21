import test from 'node:test';
import assert from 'node:assert/strict';

import { createSyncMonitor, classifySyncCause } from '../src/vsync.js';
import { createFidelityTracker } from '../src/fidelity.js';
import { createGpuFrameMonitor } from '../src/gpu-monitor.js';
import { createSkipLogger } from '../src/skip-log.js';
import {
  METRIC_VERSION,
  INTERACTION_ACTIONS,
  normalizeCause,
  formatSkipEventsBatch,
  createSlowNotesCollector,
  compactReportForStorage,
} from '../src/skip-log-format.js';
import { withPage } from './support/page-of.js';

function makeMemoryStorage() {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => { m.set(k, String(v)); },
    removeItem: (k) => { m.delete(k); },
  };
}

function makeTarget(w = 400, h = 400) {
  const ls = new Map();
  return {
    clientWidth: w,
    clientHeight: h,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: w, height: h }),
    addEventListener: (k, fn) => { ls.set(k, fn); },
    removeEventListener: (k) => { ls.delete(k); },
    fire: (k, ev) => { const fn = ls.get(k); if (fn) fn(ev); },
  };
}

function makeSolidGrid(w, h, r, g, b) {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = r; data[i + 1] = g; data[i + 2] = b; data[i + 3] = 255;
  }
  return data;
}

function makeCheckerGrid(w, h) {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const v = ((x >> 2) ^ (y >> 2)) & 1 ? 230 : 25;
      const o = (y * w + x) * 4;
      data[o] = v; data[o + 1] = v; data[o + 2] = 255 - v; data[o + 3] = 255;
    }
  }
  return data;
}

function makeMockGpuGl({ timerSupported = true } = {}) {
  let signaled = true;
  let syncSeq = 0;
  let querySeq = 0;
  let disjoint = false;
  const queryState = new Map();
  const activeQueue = [];
  const timerExt = timerSupported ? {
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
    getExtension: (name) => (name === 'EXT_disjoint_timer_query_webgl2' ? timerExt : null),
    getParameter: (p) => {
      if (timerExt && p === timerExt.GPU_DISJOINT_EXT) { const was = disjoint; disjoint = false; return was; }
      return 0;
    },
    fenceSync: () => ({ id: ++syncSeq }),
    clientWaitSync: () => (signaled ? gl.ALREADY_SIGNALED : gl.TIMEOUT_EXPIRED),
    deleteSync: () => {},
    flush: () => {},
    createQuery: () => {
      const q = { id: ++querySeq };
      queryState.set(q, { avail: false, ns: 0 });
      return q;
    },
    deleteQuery: (q) => { queryState.delete(q); },
    beginQuery: (_t, q) => { queryState.set(q, { avail: false, ns: 0 }); activeQueue.push(q); },
    endQuery: () => {},
    getQueryParameter: (q, pname) => {
      const st = queryState.get(q);
      if (!st) return 0;
      return pname === gl.QUERY_RESULT_AVAILABLE ? st.avail : st.ns;
    },
  };

  return {
    gl,
    setSignaled: (v) => { signaled = !!v; },
    setDisjoint: (v) => { disjoint = !!v; },
    completeAllQueries: (ms) => {
      while (activeQueue.length) {
        const q = activeQueue.shift();
        const st = queryState.get(q);
        if (st) { st.avail = true; st.ns = Math.round(ms * 1e6); }
      }
    },
    completeOldestPending: (ms) => {
      while (activeQueue.length) {
        const q = activeQueue.shift();
        const st = queryState.get(q);
        if (st && !st.avail) { st.avail = true; st.ns = Math.round(ms * 1e6); return true; }
      }
      return false;
    },
  };
}

// ============================================================================
// E1 · Episode counters & GPU windows
// ============================================================================

test('E1 Probe 6 & empty windows: ghost/handover peaks report once and never leak into empty flushes', () => {
  let clock = 100_000;
  const fid = createFidelityTracker({ nowFn: () => clock });
  const sync = createSyncMonitor({ targetHz: 60 });
  const sent = [];

  const log = createSkipLogger({
    storage: makeMemoryStorage(),
    now: () => clock,
    perfNow: () => clock,
    search: '?skiplog=https://collector.test/ingest',
    flushDelayMs: 0,
    idleFlushDelayMs: 0,
    batchDelayMs: 0,
    attachLifecycle: false,
    getSync: () => sync.stats(),
    getSyncCursor: () => sync.cursor(),
    getSyncWindowMax: (s) => sync.windowMax(s),
    getFidelity: () => fid.get(),
    getGhostWindowMax: (s) => fid.ghostWindowMax(s),
    getView: () => ({ sig: '24∞', kind: 'H', print: 'chain', chart: 'disc', zoom: 1, tier: 0, playing: false, url: '#k=24i' }),
    send: (_ep, b) => sent.push(JSON.parse(b)),
  });
  log.onViewChange('init');

  for (let i = 0; i < 16; i++) {
    clock += 16.67;
    sync.frame('pattern', clock);
    sync.handed(clock + 1.5, 1.5);
    fid.sampleGhosting({ stepPx: 14, dtMs: 16.67, drawHz: 60, edgeContrast: 0.9, blurActive: false, t: clock });
  }
  const epBurst = log.flush('burst');
  clock += 1000;
  const epHidden = log.flush('hidden');
  clock += 10;
  const epPagehide = log.flush('pagehide');
  const epEmptyForced = log.flush('marker');

  assert.ok(epBurst);
  assert.equal(epBurst.frames, 15);
  assert.equal(epBurst.ghostFrames, 15);
  assert.equal(epBurst.ghostMax, 1.115);
  assert.equal(epBurst.handoverMaxMs, 1.5);

  assert.equal(epHidden, null, '0-frame hidden flush after burst must emit nothing');
  assert.equal(epPagehide, null, '0-frame pagehide flush after burst must emit nothing');

  assert.ok(epEmptyForced);
  assert.equal(epEmptyForced.frames, 0);
  assert.equal(epEmptyForced.ghostFrames, 0);
  assert.equal(epEmptyForced.ghostMax, null, 'empty window must report null ghostMax, never lifetime 1.115');
  assert.equal(epEmptyForced.ghostGrade, 'none');
  assert.equal(epEmptyForced.handoverMaxMs, null, 'empty window must report null handoverMaxMs');
  assert.equal(epEmptyForced.frameWorkMaxMs, null, 'empty window must report null frameWorkMaxMs');
  assert.equal(epEmptyForced.diagnostics.lifetimeGhostMax, 1.115, 'lifetime peak stays in separate diagnostic field only');

  const totalGhostsAcrossSent = sent.reduce((acc, e) => acc + (e.ghostFrames || 0), 0);
  assert.equal(totalGhostsAcrossSent, 15, '15 ghosts counted once across burst + hidden + pagehide + empty marker');
  log.close();
});

test('E1 window-scoped peaks: high -> calm -> medium -> empty and idempotent repeated snapshots', () => {
  let clock = 120_000;
  const fid = createFidelityTracker({ nowFn: () => clock });
  const sync = createSyncMonitor({ targetHz: 60 });

  const log = createSkipLogger({
    storage: makeMemoryStorage(),
    now: () => clock,
    perfNow: () => clock,
    flushDelayMs: 0,
    idleFlushDelayMs: 0,
    batchDelayMs: 0,
    attachLifecycle: false,
    getSync: () => sync.stats(),
    getSyncCursor: () => sync.cursor(),
    getSyncWindowMax: (s) => sync.windowMax(s),
    getFidelity: () => fid.get(),
    getGhostWindowMax: (s) => fid.ghostWindowMax(s),
    getView: () => ({ sig: '24∞', kind: 'H', print: 'chain', chart: 'disc', zoom: 1, tier: 0, playing: false, url: '#k=24i' }),
  });
  log.onViewChange('init');

  // Window 1: high burst (1.115 peak, 18 ms handover) + repeated snapshots mid-window must not double-add
  for (let i = 0; i < 16; i++) {
    clock += 16.67;
    const s = sync.frame('pattern', clock);
    sync.handed(clock + (i === 10 ? 18 : 1), i === 10 ? 18 : 1);
    sync.ended(s, clock + (i === 10 ? 12 : 2));
    fid.sampleGhosting({ stepPx: 14, dtMs: 16.67, drawHz: 60, edgeContrast: 0.9, blurActive: false, t: clock });
    log.tick();
    log.recordAction('drag');
  }
  const epHigh = log.flush('manual');
  assert.equal(epHigh.ghostFrames, 15);
  assert.equal(epHigh.ghostMax, 1.115);
  assert.equal(epHigh.handoverMaxMs, 18);
  assert.equal(epHigh.frameWorkMaxMs, 12);

  // Window 2: 30 calm steps at 1 px, 2 ms handover
  for (let i = 0; i < 30; i++) {
    clock += 16.67;
    const s = sync.frame('pattern', clock);
    sync.handed(clock + 2, 2);
    sync.ended(s, clock + 3);
    fid.sampleGhosting({ stepPx: 1, dtMs: 16.67, drawHz: 60, edgeContrast: 0.9, blurActive: false, t: clock });
  }
  const epLow = log.flush('manual');
  assert.equal(epLow.ghostFrames, 0);
  assert.equal(epLow.ghostMax, 0);
  assert.equal(epLow.handoverMaxMs, 2);
  assert.equal(epLow.frameWorkMaxMs, 3);

  // Window 3: 20 medium steps at 5 px (~0.502 peak), 4 ms handover
  for (let i = 0; i < 20; i++) {
    clock += 16.67;
    const s = sync.frame('pattern', clock);
    sync.handed(clock + 4, 4);
    sync.ended(s, clock + 5);
    fid.sampleGhosting({ stepPx: 5, dtMs: 16.67, drawHz: 60, edgeContrast: 0.9, blurActive: false, t: clock });
  }
  const epMed = log.flush('manual');
  assert.equal(epMed.ghostFrames, 19);
  assert.ok(epMed.ghostMax >= 0.45 && epMed.ghostMax < 0.60, `expected ~0.502, got ${epMed.ghostMax}`);
  assert.equal(epMed.handoverMaxMs, 4);
  assert.equal(epMed.frameWorkMaxMs, 5);

  // Window 4: empty forced flush -> null peaks
  const epEmpty = log.flush('marker');
  assert.equal(epEmpty.ghostMax, null);
  assert.equal(epEmpty.ghostFrames, 0);
  assert.equal(epEmpty.handoverMaxMs, null);
  assert.equal(epEmpty.frameWorkMaxMs, null);
  log.close();
});

test('E1 >1,024-slot ring wrap: preserves exact peak & count inside one long episode, marks lostDetail, and expires at boundary', () => {
  let clock = 140_000;
  const fid = createFidelityTracker({ nowFn: () => clock });
  const sync = createSyncMonitor({ targetHz: 60 });

  const log = createSkipLogger({
    storage: makeMemoryStorage(),
    now: () => clock,
    perfNow: () => clock,
    flushDelayMs: 0,
    idleFlushDelayMs: 0,
    batchDelayMs: 0,
    attachLifecycle: false,
    getSync: () => sync.stats(),
    getSyncCursor: () => sync.cursor(),
    getSyncWindowMax: (s) => sync.windowMax(s),
    getFidelity: () => fid.get(),
    getGhostWindowMax: (s) => fid.ghostWindowMax(s),
    getView: () => ({ sig: '24∞', kind: 'H', print: 'chain', chart: 'disc', zoom: 1, tier: 0, playing: true, url: '#k=24i' }),
  });
  log.onViewChange('init');

  // Establish initial checkpoint with 10 calm frames
  for (let i = 0; i < 10; i++) {
    clock += 16.67; sync.frame('pattern', clock);
    fid.sampleGhosting({ stepPx: 0, dtMs: 16.67, drawHz: 60, edgeContrast: 0.9, blurActive: false, t: clock });
  }
  log.flush('manual');

  // Long episode: 4 severe ghost frames followed by 1,200 calm frames (>1,024 ring slots!)
  for (let i = 0; i < 4; i++) {
    clock += 16.67; sync.frame('pattern', clock);
    fid.sampleGhosting({ stepPx: 24, dtMs: 16.67, drawHz: 60, edgeContrast: 0.9, blurActive: true,
      unblurredMarks: true, generatorDraw: 'sharp', blurSteps: 0.6, blurTaps: 12, blurPasses: 2, tentTravel: 14.4, t: clock });
  }
  for (let i = 0; i < 1200; i++) {
    clock += 16.67; sync.frame('pattern', clock);
    fid.sampleGhosting({ stepPx: 0, dtMs: 16.67, drawHz: 60, edgeContrast: 0.9, blurActive: false, t: clock });
  }
  const epLong = log.flush('periodic');
  assert.ok(epLong);
  assert.equal(epLong.ghostFrames, 4, 'all 4 unblurred 24px jumps must be conserved across >1,024-slot wrap');
  assert.ok(epLong.ghostMax >= 0.70, `peak must survive >1,024-slot wrap; got ${epLong.ghostMax}`);
  assert.equal(epLong.ghostSamples, 1204);
  assert.deepEqual([epLong.ghostMovingFrames, epLong.ghostShutterFrames], [4, 4]);
  const compact = compactReportForStorage(epLong);
  for (const saved of [epLong, compact]) {
    const alert = saved.anomalies.find(a => a.kind === 'generator-ghosting');
    assert.deepEqual([alert.stepPx, alert.blurSteps, alert.blurTaps, alert.blurPasses, alert.tentTravel], [24, 0.6, 12, 2, 14.4]);
  }
  assert.deepEqual(epLong.generatorMarks, { samples: 4, drawn: 4, empty: 0, sharp: 4, exposed: 0, ghostFrames: 4 });
  assert.deepEqual(epLong.fidelity.generatorMarks, epLong.generatorMarks);
  assert.equal(epLong.ghostLostDetail, true, 'ring wrap must mark lostDetail separately');

  // Next episode: peak expires cleanly at episode boundary
  for (let i = 0; i < 20; i++) {
    clock += 16.67; sync.frame('pattern', clock);
    fid.sampleGhosting({ stepPx: 0, dtMs: 16.67, drawHz: 60, edgeContrast: 0.9, blurActive: false, t: clock });
  }
  const epClean = log.flush('manual');
  assert.equal(epClean.ghostFrames, 0);
  assert.equal(epClean.ghostMax, 0);
  assert.equal(epClean.ghostSamples, 20);
  assert.deepEqual([epClean.ghostMovingFrames, epClean.ghostShutterFrames, epClean.shutterCoveredPct], [0, 0, null]);
  assert.equal(epClean.generatorMarks, undefined);
  assert.equal(epClean.ghostLostDetail, undefined);

  const epZero = log.flush('marker');
  assert.equal(epZero.ghostFrames, 0);
  assert.equal(epZero.ghostMax, null);
  assert.equal(epZero.ghostSamples, 0);
  assert.equal(epZero.generatorMarks, undefined);
  for (let i = 0; i < 228; i++) {
    clock += 16.67; sync.frame('pattern', clock);
    fid.sampleGhosting({ stepPx: 3, dtMs: 16.67, blurActive: i !== 0, blurTaps: 12, t: clock });
  }
  const mixed = log.flush('manual');
  assert.deepEqual([mixed.fidelity.ghostMovingFrames, mixed.fidelity.ghostShutterFrames, mixed.shutterCoveredPct], [228, 227, 99.56]);
  log.close();
});

test('E1 hidden counter resets between reads: generation bump avoids negative deltas, undercounts, and stale peaks', () => {
  let clock = 160_000;
  const fid = createFidelityTracker({ nowFn: () => clock });
  const sync = createSyncMonitor({ targetHz: 60 });

  const log = createSkipLogger({
    storage: makeMemoryStorage(),
    now: () => clock,
    perfNow: () => clock,
    flushDelayMs: 0,
    idleFlushDelayMs: 0,
    batchDelayMs: 0,
    attachLifecycle: false,
    getSync: () => sync.stats(),
    getSyncCursor: () => sync.cursor(),
    getSyncWindowMax: (s) => sync.windowMax(s),
    getFidelity: () => fid.get(),
    getGhostWindowMax: (s) => fid.ghostWindowMax(s),
    getView: () => ({ sig: '24∞', kind: 'H', print: 'chain', chart: 'disc', zoom: 1, tier: 0, playing: false, url: '#k=24i' }),
  });
  log.onViewChange('init');

  for (let i = 0; i < 12; i++) {
    clock += 16.67; sync.frame('pattern', clock); sync.handed(clock + 1, 1);
    fid.sampleGhosting({ stepPx: 14, dtMs: 16.67, drawHz: 60, edgeContrast: 0.9, blurActive: false, t: clock });
  }
  fid.injectPop(0.5, { kind: 'visual-jump' });
  const ep1 = log.flush('manual');
  assert.equal(ep1.frames, 11);
  assert.equal(ep1.pops, 1);
  assert.equal(ep1.ghostFrames, 11);

  // Hidden reset WITHOUT calling log.onSyncReset(), then produce MORE frames/pops/ghosts than before!
  sync.reset();
  fid.reset();
  for (let i = 0; i < 25; i++) {
    clock += 16.67; sync.frame('pattern', clock); sync.handed(clock + 1, 1);
    fid.sampleGhosting({ stepPx: 5, dtMs: 16.67, drawHz: 60, edgeContrast: 0.9, blurActive: false, t: clock });
  }
  fid.injectPop(0.4, { kind: 'visual-jump' });
  clock += 500;
  fid.injectPop(0.4, { kind: 'visual-jump' });
  clock += 500;
  fid.injectPop(0.4, { kind: 'visual-jump' });

  const ep2 = log.flush('manual');
  assert.equal(ep2.frames, sync.stats().frames, 'hidden sync.reset() must report full new generation frames (25, not 25 - 11 = 14)');
  assert.equal(ep2.frames, 25);
  assert.equal(ep2.pops, 3, 'hidden fid.reset() must report full new generation pops (3, not 3 - 1 = 2)');
  assert.equal(ep2.ghostFrames, 24, 'hidden ghost reset must report full new generation ghostFrames');
  assert.ok(ep2.ghostMax < 0.60, `hidden reset must not inherit old 1.115 peak (got ${ep2.ghostMax})`);
  log.close();
});

test('E1 blankProbes vs blankFrames (2, 0, 1) vs displayed frames', () => {
  let clock = 180_000;
  const fid = createFidelityTracker({ nowFn: () => clock });
  const sync = createSyncMonitor({ targetHz: 60 });
  const blankGrid = makeSolidGrid(32, 32, 255, 255, 255);
  const richGrid = makeCheckerGrid(32, 32);

  const log = createSkipLogger({
    storage: makeMemoryStorage(),
    now: () => clock,
    perfNow: () => clock,
    flushDelayMs: 0,
    idleFlushDelayMs: 0,
    batchDelayMs: 0,
    attachLifecycle: false,
    getSync: () => sync.stats(),
    getSyncCursor: () => sync.cursor(),
    getSyncWindowMax: (s) => sync.windowMax(s),
    getFidelity: () => fid.get(),
    getGhostWindowMax: (s) => fid.ghostWindowMax(s),
    getView: () => ({ sig: '24∞', kind: 'H', print: 'chain', chart: 'disc', zoom: 1, tier: 0, playing: false, url: '#k=24i' }),
  });
  log.onViewChange('init');

  // Ep 1: 11 frames (10 intervals), 2 rich probes + 2 blank probes -> blankFrames=2, blankProbes=4
  for (let i = 0; i < 11; i++) { clock += 16.67; sync.frame('pattern', clock); }
  fid.sampleCanvasPixels(richGrid, 32, 32, { t: clock, source: 'chain' });
  fid.sampleCanvasPixels(richGrid, 32, 32, { t: clock + 20, source: 'chain' });
  fid.sampleCanvasPixels(blankGrid, 32, 32, { t: clock + 40, source: 'chain' });
  fid.sampleCanvasPixels(blankGrid, 32, 32, { t: clock + 60, source: 'chain' });
  const ep1 = log.flush('manual');
  assert.equal(ep1.frames, 10);
  assert.equal(ep1.blankFrames, 2);
  assert.equal(ep1.blankProbes, 4);

  // Ep 2: 10 frames, 3 rich probes + 0 blank probes -> blankFrames=0, blankProbes=3
  for (let i = 0; i < 10; i++) { clock += 16.67; sync.frame('pattern', clock); }
  for (let k = 0; k < 3; k++) fid.sampleCanvasPixels(richGrid, 32, 32, { t: clock + k * 20, source: 'chain' });
  const ep2 = log.flush('manual');
  assert.equal(ep2.frames, 10);
  assert.equal(ep2.blankFrames, 0);
  assert.equal(ep2.blankProbes, 3);

  // Ep 3: 10 frames, 1 rich probe + 1 blank probe -> blankFrames=1, blankProbes=2
  for (let i = 0; i < 10; i++) { clock += 16.67; sync.frame('pattern', clock); }
  fid.sampleCanvasPixels(richGrid, 32, 32, { t: clock, source: 'chain' });
  fid.sampleCanvasPixels(blankGrid, 32, 32, { t: clock + 20, source: 'chain' });
  const ep3 = log.flush('manual');
  assert.equal(ep3.frames, 10);
  assert.equal(ep3.blankFrames, 1);
  assert.equal(ep3.blankProbes, 2);
  log.close();
});

test('E1 GPU windows: 50ms/40ms queue spikes do not leak into 1ms/0ms windows; delayed queries, repeated polls, unsupported, disjoint, timeout, context loss, view switch', () => {
  let clock = 200_000;
  const mock = makeMockGpuGl({ timerSupported: true });
  let view = { sig: '24∞', kind: 'H', print: 'fluid', chart: 'disc', zoom: 1, tier: 0, playing: true, url: '#k=24i' };
  const mon = createGpuFrameMonitor(mock.gl, { source: 'fluid-gl', now: () => clock, maxQueryWaitFrames: 4, maxQueryWaitMs: 200 });
  const sync = createSyncMonitor({ targetHz: 60 });

  const log = createSkipLogger({
    storage: makeMemoryStorage(),
    now: () => clock,
    perfNow: () => clock,
    flushDelayMs: 0,
    idleFlushDelayMs: 0,
    batchDelayMs: 0,
    attachLifecycle: false,
    getSync: () => sync.stats(),
    getSyncCursor: () => sync.cursor(),
    getSyncWindowMax: (s) => sync.windowMax(s),
    getGpuMetrics: () => mon.getMetrics(),
    getView: () => view,
  });
  log.onViewChange('init');

  // Episode 1: 50 ms fence stall
  mock.setSignaled(false);
  mon.beginFrame(); mon.endFrame(); sync.frame('pattern', clock); log.noteFrameRendered(mon.getMetrics(), { pane: 'pattern' });
  clock += 50;
  mon.beginFrame(); mon.endFrame(); sync.frame('pattern', clock); log.noteFrameRendered(mon.getMetrics(), { pane: 'pattern' });
  mock.setSignaled(true);
  for (let i = 0; i < 10; i++) { clock += 16.67; sync.frame('pattern', clock); mon.beginFrame(); mon.endFrame(); log.noteFrameRendered(mon.getMetrics(), { pane: 'pattern' }); }
  const ep50 = log.flush('manual');
  assert.equal(ep50.gpuMetrics.gpuQueueMsMax, 50);

  // Episode 2: 40 ms fence stall
  mock.setSignaled(false);
  mon.beginFrame(); mon.endFrame(); sync.frame('pattern', clock); log.noteFrameRendered(mon.getMetrics(), { pane: 'pattern' });
  clock += 40;
  mon.beginFrame(); mon.endFrame(); sync.frame('pattern', clock); log.noteFrameRendered(mon.getMetrics(), { pane: 'pattern' });
  mock.setSignaled(true);
  for (let i = 0; i < 10; i++) { clock += 16.67; sync.frame('pattern', clock); mon.beginFrame(); mon.endFrame(); log.noteFrameRendered(mon.getMetrics(), { pane: 'pattern' }); }
  const ep40 = log.flush('manual');
  assert.equal(ep40.gpuMetrics.gpuQueueMsMax, 40);
  assert.equal(ep40.gpuMetrics.lifetimeGpuQueueMsMax, 50);

  // Next 3 episodes: 1 ms, 0 ms, 0 ms — MUST NOT inherit 50 ms or 40 ms!
  for (const expectedQ of [1, 0, 0]) {
    for (let i = 0; i < 10; i++) {
      if (expectedQ > 0 && i === 0) {
        mock.setSignaled(false);
        mon.beginFrame(); mon.endFrame(); sync.frame('pattern', clock); log.noteFrameRendered(mon.getMetrics(), { pane: 'pattern' });
        clock += expectedQ;
        mon.beginFrame(); mon.endFrame(); sync.frame('pattern', clock); log.noteFrameRendered(mon.getMetrics(), { pane: 'pattern' });
        mock.setSignaled(true);
      } else {
        clock += 16.67; sync.frame('pattern', clock);
        mock.setSignaled(true);
        mon.beginFrame(); mon.endFrame();
        log.noteFrameRendered(mon.getMetrics(), { pane: 'pattern' });
      }
    }
    const epClean = log.flush('manual');
    assert.equal(epClean.gpuMetrics.gpuQueueMsMax, expectedQ, `expected window queue peak ${expectedQ}, got ${epClean.gpuMetrics.gpuQueueMsMax}`);
    assert.equal(epClean.gpuMetrics.lifetimeGpuQueueMsMax, 50);
  }

  // Delayed timer query across episode boundary + repeated polls deduplication
  mon.reset();
  clock += 16.67; sync.frame('pattern', clock);
  mon.beginFrame(true); mon.endFrame(); // issues query in Ep A (not available yet!)
  log.noteFrameRendered(mon.getMetrics(), { pane: 'pattern' });
  const epPending = log.flush('marker');
  assert.equal(epPending.gpuMetrics.gpuMsMax, null, 'unsettled timer query must not fabricate 0 or old peak');
  assert.equal(epPending.gpuMetrics.gpuTimerSamples, 0);

  // Now Ep B starts; old 35 ms query from Ep A settles alongside a fresh 2 ms query from Ep B!
  assert.equal(mock.completeOldestPending(35), true); // Ep A's delayed query!
  clock += 16.67; sync.frame('pattern', clock);
  mon.beginFrame(true); mon.endFrame(); // polls Ep A's 35ms query, issues Ep B's query
  const mAfter1 = mon.getMetrics();
  log.noteFrameRendered(mAfter1, { pane: 'pattern' });
  assert.equal(mock.completeOldestPending(2), true); // Ep B's own 2 ms query!
  clock += 16.67; sync.frame('pattern', clock);
  mon.beginFrame(true); mon.endFrame();
  // Repeated polls of the same metrics must NOT duplicate Ep B's 2 ms sample!
  log.noteFrameRendered(mon.getMetrics(), { pane: 'pattern' });
  log.sampleGpuMetrics(mon.getMetrics());
  log.sampleGpuMetrics(mon.getMetrics());
  const epB = log.flush('marker');
  assert.equal(epB.gpuMetrics.gpuMsMax, 2, 'Ep B must attribute only its own 2 ms sample, not Ep A delayed 35 ms');
  assert.equal(epB.gpuMetrics.gpuTimerSamples, 1, 'repeated polls must not double-count samples');
  assert.equal(epB.gpuMetrics.gpuLateResults, 1, 'delayed query from Ep A must be counted as gpuLateResults');

  // Disjoint GPU query handling
  mock.setDisjoint(true);
  clock += 16.67; sync.frame('pattern', clock);
  mon.beginFrame(true); mon.endFrame();
  mock.setDisjoint(false);
  log.noteFrameRendered(mon.getMetrics(), { pane: 'pattern' });
  const epDisj = log.flush('marker');
  assert.equal(epDisj.gpuMetrics.gpuDisjointCount, 1);
  assert.ok(epDisj.gpuMetrics.gpuMissingResults >= 1);
  assert.equal(epDisj.gpuMetrics.gpuMsMax, null);

  // Bounded query wait timeout -> timedOutResultCount + missingResultCount
  for (let i = 0; i < 6; i++) {
    clock += 60; sync.frame('pattern', clock);
    mon.beginFrame(true); mon.endFrame();
    log.noteFrameRendered(mon.getMetrics(), { pane: 'pattern' });
  }
  const epTimeout = log.flush('marker');
  assert.ok(epTimeout.gpuMetrics.gpuTimedOutResults >= 1, 'unsettled query past bounded wait must time out');
  assert.ok(epTimeout.gpuMetrics.gpuMissingResults >= 1);

  // Context loss + reinit -> generation bump, fresh window without stale leak
  mon.onContextLost();
  const mock2 = makeMockGpuGl({ timerSupported: false });
  mon.reinit(mock2.gl);
  clock += 16.67; sync.frame('pattern', clock);
  mon.beginFrame(true); mon.endFrame();
  log.noteFrameRendered(mon.getMetrics(), { pane: 'pattern' });
  const epUnsupported = log.flush('marker');
  assert.equal(epUnsupported.gpuMetrics.timerSupported, false);
  assert.equal(epUnsupported.gpuMetrics.gpuMsP50, null);
  assert.equal(epUnsupported.gpuMetrics.gpuMsP95, null);
  assert.equal(epUnsupported.gpuMetrics.gpuMsMax, null);
  assert.equal(epUnsupported.gpuMetrics.gpuTimerSamples, 0);

  // View switch does not leak prior view's delayed GPU timer into new view
  const mock3 = makeMockGpuGl({ timerSupported: true });
  mon.reinit(mock3.gl);
  clock += 16.67; sync.frame('pattern', clock);
  mon.beginFrame(true); mon.endFrame(); // issued under view A
  log.noteFrameRendered(mon.getMetrics(), { pane: 'pattern' });
  view = { ...view, sig: '3333', url: '#k=3333' };
  log.onViewChange('orbifold');
  assert.equal(mock3.completeOldestPending(44), true); // view A's delayed query arrives after view switch!
  clock += 16.67; sync.frame('pattern', clock);
  mon.beginFrame(true); mon.endFrame();
  log.noteFrameRendered(mon.getMetrics(), { pane: 'pattern' });
  const epNewView = log.flush('marker');
  assert.equal(epNewView.gpuMetrics.gpuMsMax, null, 'view A delayed 44 ms query must not bleed into view B');
  assert.equal(epNewView.gpuMetrics.gpuLateResults, 1);
  log.close();
});

test('E1 immutable sealed episodes & transport retry/failure/duplicate/adjacent conservation', () => {
  let clock = 240_000;
  const fid = createFidelityTracker({ nowFn: () => clock });
  const sync = createSyncMonitor({ targetHz: 60 });
  const delivered = [];
  let failOnce = true;

  const log = createSkipLogger({
    storage: makeMemoryStorage(),
    now: () => clock,
    perfNow: () => clock,
    search: '?skiplog=https://collector.test/ingest',
    flushDelayMs: 0,
    idleFlushDelayMs: 0,
    batchDelayMs: 0,
    attachLifecycle: false,
    getSync: () => sync.stats(),
    getSyncCursor: () => sync.cursor(),
    getSyncWindowMax: (s) => sync.windowMax(s),
    getFidelity: () => fid.get(),
    getGhostWindowMax: (s) => fid.ghostWindowMax(s),
    getView: () => ({ sig: '24∞', kind: 'H', print: 'chain', chart: 'disc', zoom: 1, tier: 0, playing: false, url: '#k=24i' }),
    send: (_ep, body) => {
      if (failOnce) { failOnce = false; throw new Error('simulated transport failure'); }
      delivered.push({ body, parsed: JSON.parse(body) });
    },
  });
  log.onViewChange('init');

  for (let i = 0; i < 16; i++) {
    clock += 16.67; sync.frame('pattern', clock); sync.handed(clock + 1, 1);
    fid.sampleGhosting({ stepPx: 14, dtMs: 16.67, drawHz: 60, edgeContrast: 0.9, blurActive: false, t: clock });
  }
  const ep1 = log.flush('burst');
  assert.ok(ep1);
  assert.equal(Object.isFrozen(ep1), true, 'sealed episode must be immutable');
  assert.equal(ep1.metricVersion, METRIC_VERSION);
  assert.equal(ep1.telemetryVersion, METRIC_VERSION);
  assert.equal(ep1.blankFramesMode, 'window-delta');
  assert.equal(ep1.diagnostics.blankFramesMode, 'window-delta');
  assert.ok(typeof ep1.episodeId === 'string' && ep1.episodeId.length > 0);
  assert.equal(ep1.sealId, ep1.episodeId);
  assert.equal(ep1.resetGeneration, 0);
  assert.deepEqual(ep1.causeCounts, ep1.causes);
  assert.ok(ep1.cursorRange?.sync && ep1.cursorRange?.ghost && ep1.cursorRange?.fidelity);
  assert.equal(delivered.length, 0, 'first transport send failed');

  // Adjacent flush immediately after failed transport must NOT re-emit Ep 1's samples!
  assert.equal(log.flush('hidden'), null);

  // Retry Ep 1 twice (retry + duplicate ingest) -> identical episodeId and byte-identical JSON
  assert.equal(log.retryEpisode(ep1.episodeId), true);
  assert.equal(log.retryEpisode(ep1), true);
  assert.equal(delivered.length, 2);
  assert.equal(delivered[0].parsed.episodeId, ep1.episodeId);
  assert.equal(delivered[1].parsed.episodeId, ep1.episodeId);
  assert.equal(delivered[0].body, delivered[1].body, 'retry must send byte-identical sealed payload');

  // Subsequent Episode 2 with 10 new frames -> exact conservation across unique episodeIds
  for (let i = 0; i < 10; i++) {
    clock += 16.67; sync.frame('pattern', clock); sync.handed(clock + 1, 1);
    fid.sampleGhosting({ stepPx: 14, dtMs: 16.67, drawHz: 60, edgeContrast: 0.9, blurActive: false, t: clock });
  }
  const ep2 = log.flush('manual');
  assert.ok(ep2);
  assert.notEqual(ep2.episodeId, ep1.episodeId);

  const uniqueById = new Map();
  for (const d of delivered) uniqueById.set(d.parsed.episodeId, d.parsed);
  const uniqueFrames = [...uniqueById.values()].reduce((s, e) => s + e.frames, 0);
  const uniqueGhosts = [...uniqueById.values()].reduce((s, e) => s + e.ghostFrames, 0);
  assert.equal(uniqueFrames, sync.stats().frames, 'exact frame conservation across unique sealed episodes');
  assert.equal(uniqueGhosts, fid.get().ghost.ghostFrames, 'exact ghost conservation across unique sealed episodes');
  log.close();
});

// ============================================================================
// E2 · Skip causes & conservation
// ============================================================================

test('E2 Probe 7 & exhaustive signal-permutation sweep: zero negative buckets and exact cause conservation for trust=false and trust=true', () => {
  // Exact Probe 7
  for (const trust of [false, true]) {
    const m = createSyncMonitor({ targetHz: 60, trust });
    let t = 1000;
    for (let i = 0; i < 20; i++) {
      t += 16.67; m.frame('pattern', t); m.handed(t + 1, 1);
      if (trust) m.presented(t, t + 16.67);
    }
    t += 16.67; m.frame('pattern', t); m.noteDragFrame(t, { holding: true, moving: true, drew: true, stepPx: 10 });
    t += 36; m.frame('pattern', t); m.noteDragFrame(t, { holding: true, moving: true, drew: true, stepPx: 10, jerk: true });
    m.handed(t + 7, 7);
    const s = m.stats();
    assert.ok(s.skips >= 1);
    assert.ok(s.screenSkips >= 0, `trust=${trust} screenSkips must never go negative (got ${s.screenSkips})`);
    assert.ok(s.inTimeSkips >= 0, `trust=${trust} inTimeSkips must never go negative (got ${s.inTimeSkips})`);
    const cSum = Object.values(s.causeCounts).reduce((a, b) => a + b, 0);
    assert.equal(cSum, s.skips, `trust=${trust} sum(causeCounts) === skips`);
  }

  // Sweep ordered pairs of overlapping signals on the SAME frame across both trust modes
  const signals = ['cadence', 'handover', 'work', 'gpu', 'screen', 'held', 'lost'];
  for (const trust of [false, true]) {
    for (const firstSig of signals) {
      for (const secondSig of signals) {
        if (firstSig === secondSig) continue;
        const m = createSyncMonitor({ targetHz: 60, trust });
        let t = 1000;
        let lastSerial = 0;
        for (let i = 0; i < 22; i++) {
          t += 16.67;
          lastSerial = m.frame('pattern', t);
          m.handed(t + 1, 1);
          m.ended(lastSerial, t + 2);
          if (trust) m.presented(t, t + 16.67);
        }
        // Seed drag cadence baseline
        t += 16.67;
        lastSerial = m.frame('pattern', t);
        m.handed(t + 1, 1);
        m.ended(lastSerial, t + 2);
        if (trust) m.presented(t, t + 16.67);
        m.noteDragFrame(t, { holding: true, moving: true, drew: true, stepPx: 10 });

        // Target frame where both signals fire
        t += (firstSig === 'cadence' || secondSig === 'cadence') ? 36 : 16.67;
        const targetSerial = m.frame('pattern', t);
        const fire = (sig) => {
          if (sig === 'cadence') m.noteDragFrame(t, { holding: true, moving: true, drew: true, stepPx: 10, jerk: true });
          else if (sig === 'handover') m.handed(t + 12, 12);
          else if (sig === 'work') m.ended(targetSerial, t + 24, () => 'fluid.render');
          else if (sig === 'gpu') m.noteGpuOverrun(t, 28, 16.67);
          else if (sig === 'screen') m.screen(t + 25, 1, 'held');
          else if (sig === 'held') m.presented(t, t + 50);
          else if (sig === 'lost') m.presented(t, 0);
        };
        fire(firstSig);
        const afterFirst = m.stats();
        fire(secondSig);
        const s = m.stats();

        assert.ok(s.screenSkips >= 0, `trust=${trust} ${firstSig}->${secondSig}: screenSkips=${s.screenSkips}`);
        assert.ok(s.inTimeSkips >= 0, `trust=${trust} ${firstSig}->${secondSig}: inTimeSkips=${s.inTimeSkips}`);
        assert.ok(s.gpuShownSkips >= 0, `trust=${trust} ${firstSig}->${secondSig}: gpuShownSkips=${s.gpuShownSkips}`);
        const cSum = Object.values(s.causeCounts).reduce((a, b) => a + b, 0);
        assert.equal(cSum, s.skips, `trust=${trust} ${firstSig}->${secondSig}: sum(causeCounts)=${cSum} !== skips=${s.skips}`);
        if (afterFirst.skipRuns > 0) {
          assert.equal(s.skipRuns, afterFirst.skipRuns, `trust=${trust} ${firstSig}->${secondSig}: second signal on same frame must revise same run without double-counting`);
        }
        if (afterFirst.skips > 0 && !(firstSig === 'cadence' && secondSig === 'handover')) {
          assert.equal(s.skips, afterFirst.skips, `trust=${trust} ${firstSig}->${secondSig}: second signal on same frame must revise without double-counting`);
        }
      }
    }
  }
});

test('E2 separates observer (by) from primary cause: work-overrun vs handover vs unknown, missing fields stay null', () => {
  const m = createSyncMonitor({ targetHz: 60, trust: false });
  let t = 1000;
  for (let i = 0; i < 20; i++) {
    t += 16.67;
    const s = m.frame('pattern', t);
    m.handed(t + 1, 1);
    m.ended(s, t + 2);
  }
  t += 16.67;
  const sOver = m.frame('pattern', t);
  m.ended(sOver, t + 22, () => 'fluid.render');
  // Next beat misses a refresh because of the 22 ms work overrun, while handover itself stays fast (1 ms) -> by='handover' MUST still classify as 'work-overrun'!
  t += 33.34;
  const sNext = m.frame('pattern', t);
  m.handed(t + 1, 1);
  m.ended(sNext, t + 2);

  const st = m.stats();
  assert.equal(st.by, 'handover');
  assert.equal(st.skips, 1);
  assert.equal(st.causeCounts['work-overrun'], 1);
  assert.equal(st.causeCounts.handover, 0);
  const ev = st.events[0];
  assert.ok(ev.kinds.includes('work'));
  assert.equal(ev.primaryCause, 'work-overrun');
  assert.equal(ev.workMs, 22);
  assert.ok(ev.budgetMs > 16);
  assert.equal(ev.handedMs, undefined, 'unmeasured handedMs must not be fabricated as 0');
  assert.equal(normalizeCause(ev, 'handover'), 'work-overrun');

  // Direct/WebKit mode (no handover): work overrun counts immediately as work-overrun
  const mDirect = createSyncMonitor({ targetHz: 60, trust: false });
  let td = 2000;
  for (let i = 0; i < 20; i++) { td += 16.67; mDirect.clock(td); const sd = mDirect.frame('pattern', td, 60, 1); mDirect.ended(sd, td + 2); }
  td += 16.67; mDirect.clock(td); const sdOver = mDirect.frame('pattern', td, 60, 1); mDirect.ended(sdOver, td + 22, () => 'fluid.render');
  const stD = mDirect.stats();
  assert.equal(stD.by, 'clock');
  assert.equal(stD.skips, 1);
  assert.equal(stD.causeCounts['work-overrun'], 1);
  assert.equal(stD.events[0].primaryCause, 'work-overrun');

  // Ambiguous generic late with zero measured evidence MUST be 'unknown', NEVER 'handover' from by!
  assert.equal(normalizeCause({ kinds: ['late'], cause: '' }, 'handover'), 'unknown');
  assert.equal(normalizeCause({ kinds: ['late'], handedMs: 0, clockMs: 0 }, 'handover'), 'unknown');
  assert.equal(classifySyncCause({ kinds: ['late'], handedMs: 0, clockMs: 0 }), 'unknown');

  const { addSlowNote } = createSlowNotesCollector();
  const batch = formatSkipEventsBatch(
    [{ id: 7, at: 1000, kinds: ['work'], workMs: 22, budgetMs: 16.67, refreshes: 1, cause: 'frame work took 22.0 ms' }],
    [],
    'handover',
    0,
    0,
    addSlowNote,
  );
  assert.equal(batch.causes['work-overrun'], 1);
  assert.equal(batch.skipBreakdown.cpuJs, 1);
  assert.equal(batch.skipEvents[0].id, 7);
  assert.equal(batch.skipEvents[0].primaryCause, 'work-overrun');
  assert.equal(batch.skipEvents[0].handedMs, null);
  assert.equal(batch.skipEvents[0].shownMs, null);
  assert.equal(batch.skipEvents[0].clockMs, null);
  assert.equal(batch.skipEvents[0].workMs, 22);
});

test('clock gaps distinguish pending work, stillness and missing callbacks across refresh rates', () => {
  for (const [hz, div] of [[60, 1], [120, 2]]) for (const late of [false, true]) {
    for (const callback of ['paced', 'still', 'undrawn', 'none']) {
      const m = createSyncMonitor({ targetHz: 60, trust: false, late });
      const step = 1000 / hz, beat = step * div;
      const draw = t => { m.clock(t); m.ended(m.frame('pattern', t, hz, div), t + 2); };
      let t = 1000;
      draw(t);
      for (let j = 0; j < 40; j++) {
        if (div === 2) { m.clock(t + step); m.paced(t + step); }
        draw(t += beat);
      }
      assert.equal(m.skips(), 0);
      if (callback !== 'none') m.clock(t + step);
      if (callback === 'paced') m.paced(t + step);
      if (callback === 'still') m.idle(t + step);
      const gap = 2 * beat + (callback === 'still' ? step : 0);
      draw(t + gap);
      const events = m.stats().events;
      const { skipEvents: [row], skipBreakdown } = formatSkipEventsBatch(events, [], 'clock', 0, 1000, () => {});
      const c = row.clockTiming;
      assert.equal(c.callback, callback);
      assert.equal(c.every, div);
      assert.equal(c.tRelMs, Math.round(t + gap - 1000));
      assert.equal(c.prevWorkMs, 2);
      assert.equal(c.beatMs, 16.67);
      assert.equal(c.drawGapMs, +gap.toFixed(2));
      assert.equal(c.betweenMs, callback === 'none' ? undefined : +step.toFixed(2));
      assert.equal(c.startLagMs !== undefined, late);
      assert.equal(row.clockMs, 33.33);
      assert.equal(skipBreakdown.unknown, m.skips());
      events[0].clockTiming.callback = 'overwritten';
      assert.equal(m.lastEvent().clockTiming.callback, callback);
    }
  }
});

test('merged skips retain the longest interval with its own timestamp and last callback', () => {
  const m = createSyncMonitor({ targetHz: 60, trust: false, late: false });
  function draw(t) { m.clock(t); m.frame('surface', t, 120, 2); }
  for (let i = 0; i <= 30; i++) draw(1000 + i * 1000 / 60);
  draw(1525);
  m.clock(1533); m.paced(1533);
  draw(1575);
  const { skipEvents } = formatSkipEventsBatch(m.stats().events, [], 'clock', 0, 1000, () => {});
  assert.equal(skipEvents.length, 1);
  assert.equal(skipEvents[0].tRelMs, 525);
  assert.deepEqual(skipEvents[0].clockTiming, {
    tRelMs: 575, beatMs: 16.67, drawGapMs: 50, every: 2, callback: 'paced', betweenMs: 8,
  });
});

test('a callback gap alone never diagnoses a CPU or GPU bottleneck', () => {
  const events = [{ jsMs: 2, gpuMs: 0.1 }, { jsMs: 10 }, { cause: 'frame clock; adjacent frame' },
    { kinds: ['late', 'gpu'] }, { kinds: ['work', 'late'] }].map((o, i) =>
    ({ at: 100 + i * 80, first: 10 * i + 1, kinds: ['late'], clockMs: 25, ...o }));
  const { skipBreakdown: b, causes } = formatSkipEventsBatch(events,
    [{ frame: 23, ms: 11 }], 'clock', 0, 0, () => {});
  assert.deepEqual([causes.clock, b.unknown, b.gpuBackpressure, b.cpuJs], [3, 3, 1, 1]);
});

test('E2 exact cause conservation across ring wraps (0, 1, 24, 25, 256, 257, 512, 513, 1024), delayed flushes, view switches, and resets', () => {
  for (const targetCount of [0, 1, 24, 25, 256, 257, 512, 513, 1024]) {
    const m = createSyncMonitor({ targetHz: 60, trust: false });
    let t = 1000;
    for (let i = 0; i < 20; i++) {
      t += 16.67;
      const s = m.frame('pattern', t);
      m.handed(t + 1, 1);
      m.ended(s, t + 2);
    }
    for (let i = 0; i < targetCount; i++) {
      t += 16.67;
      const s = m.frame('pattern', t);
      const mode = i % 3;
      if (mode === 0) m.handed(t + 12, 12);
      else if (mode === 1) m.ended(s, t + 22, () => 'heavy.step');
      else m.noteGpuOverrun(t, 28, 16.67);
      // 5 clean frames between events so each is a distinct skip event (after a 22 ms work overrun in handover mode, the next beat misses one refresh)
      for (let k = 0; k < 5; k++) {
        t += (mode === 1 && k === 0) ? 33.34 : 16.67;
        const sc = m.frame('pattern', t);
        m.handed(t + 1, 1);
        m.ended(sc, t + 2);
      }
    }
    const log = createSkipLogger({
      storage: makeMemoryStorage(),
      now: () => t,
      perfNow: () => t,
      flushDelayMs: 0,
      idleFlushDelayMs: 0,
      batchDelayMs: 0,
      attachLifecycle: false,
      getSync: () => m.stats(),
      getSyncCursor: () => m.cursor(),
      getSyncWindowMax: (s) => m.windowMax(s),
      getView: () => ({ sig: '24∞', kind: 'H', print: 'chain', chart: 'disc', zoom: 1, tier: 0, playing: false, url: '#k=24i' }),
    });
    const ep = log.flush('marker');
    assert.equal(ep.skips, targetCount, `targetCount=${targetCount}: skips mismatch`);
    assert.equal(ep.skipRule, 2, 'skip-account skipRule must be preserved alongside metricVersion=2');
    assert.equal(ep.metricVersion, 2);
    assert.equal(ep.sealId, ep.episodeId);
    assert.ok(ep.stood && Array.isArray(ep.stood.by));
    const causeSum = Object.values(ep.causes).reduce((a, b) => a + b, 0);
    assert.equal(causeSum, targetCount, `targetCount=${targetCount}: sum(causes)=${causeSum} !== skips=${targetCount}`);
    assert.ok(ep.lostRefreshes >= targetCount);
    assert.ok(ep.skipEvents.length <= 12, 'retained examples stay bounded');
    for (let j = 1; j < ep.skipEvents.length; j++) {
      assert.ok(ep.skipEvents[j].id > ep.skipEvents[j - 1].id, 'retained example IDs are strictly monotonic');
    }
    log.close();
  }

  // Multi-flush + view switch + hidden reset conservation (600 + 300 = 900)
  const m = createSyncMonitor({ targetHz: 60, trust: false });
  let t = 1000;
  let view = { sig: '24∞', kind: 'H', print: 'chain', chart: 'disc', zoom: 1, tier: 0, playing: false, url: '#k=24i' };
  const warmup = () => {
    for (let i = 0; i < 20; i++) {
      t += 16.67; const s = m.frame('pattern', t); m.handed(t + 1, 1); m.ended(s, t + 2);
    }
  };
  const emitSkips = (count) => {
    for (let i = 0; i < count; i++) {
      t += 16.67; const s = m.frame('pattern', t);
      const isWork = !(i & 1);
      if (isWork) m.ended(s, t + 23); else m.handed(t + 12, 12);
      for (let k = 0; k < 5; k++) { t += (isWork && k === 0) ? 33.34 : 16.67; const sc = m.frame('pattern', t); m.handed(t + 1, 1); m.ended(sc, t + 2); }
    }
  };
  const log = createSkipLogger({
    storage: makeMemoryStorage(), now: () => t, perfNow: () => t,
    flushDelayMs: 0, idleFlushDelayMs: 0, batchDelayMs: 0, attachLifecycle: false,
    getSync: () => m.stats(), getSyncCursor: () => m.cursor(), getSyncWindowMax: (s) => m.windowMax(s),
    getView: () => view,
  });
  log.onViewChange('init');
  warmup();
  emitSkips(300);
  const eA = log.flush('manual');
  emitSkips(300);
  view = { ...view, sig: '3333', url: '#k=3333' };
  log.onViewChange('orbifold');
  const eB = log.list()[1];
  // Hidden reset mid-session, then 300 more skips
  m.reset();
  warmup();
  emitSkips(300);
  const eC = log.flush('manual');

  for (const ep of [eA, eB, eC]) {
    assert.equal(ep.skips, 300);
    assert.equal(Object.values(ep.causes).reduce((a, b) => a + b, 0), 300);
  }
  assert.equal(eA.skips + eB.skips + eC.skips, 900);
  log.close();
});

// ============================================================================
// E3 · First draw, per-pane draw serial, distinct stages, hot path
// ============================================================================

test('E3 exact 10 ms sweep across {pattern, surface} × {mouse, touch, pen} × both callback orders', () => {
  for (const pane of ['pattern', 'surface']) {
    for (const order of ['render-before-sync', 'sync-before-render']) {
      for (const ptr of ['mouse', 'touch', 'pen']) {
        let clock = 1000;
        const sync = createSyncMonitor({ targetHz: 60 });
        const patEl = makeTarget(), surfEl = makeTarget();
        const log = createSkipLogger({
          storage: makeMemoryStorage(), now: () => clock, perfNow: () => clock,
          flushDelayMs: 0, idleFlushDelayMs: 0, batchDelayMs: 0, attachLifecycle: false,
          getSync: () => sync.stats(), getSyncCursor: () => sync.cursor(), getSyncWindowMax: (s) => sync.windowMax(s),
          getView: () => ({ sig: '24∞', kind: 'H', print: 'chain', chart: 'disc', zoom: 1, tier: 0, playing: false, url: '#k=24i' }),
        });
        log.attachGestureCapture({ patternEl: patEl, surfaceEl: surfEl });
        log.onViewChange('init');

        const el = pane === 'pattern' ? patEl : surfEl;
        el.fire('pointerdown', { pointerId: 1, pointerType: ptr, clientX: 100, clientY: 100 });
        clock = 1002;
        el.fire('pointermove', { pointerId: 1, pointerType: ptr, clientX: 160, clientY: 100 });
        for (const dt of [10, 26.67, 43.33]) {
          clock = 1000 + dt;
          if (order === 'render-before-sync') {
            log.noteFrameRendered({ pane, consumedInputSeq: log.getInputSeq() });
            sync.frame(pane, clock);
          } else {
            sync.frame(pane, clock);
            log.noteFrameRendered({ pane, consumedInputSeq: log.getInputSeq() });
          }
        }
        clock = 1050;
        el.fire('pointermove', { pointerId: 1, pointerType: ptr, clientX: 180, clientY: 100 });
        clock = 1055;
        el.fire('pointerup', { pointerId: 1, pointerType: ptr, clientX: 180, clientY: 100 });
        const ep = log.flush('manual');
        assert.equal(ep.diagnostics.firstInteractionMs, 10, `${pane}/${order}/${ptr} firstInteractionMs`);
        assert.equal(ep.diagnostics.firstInteractionToDrawMs, 10, `${pane}/${order}/${ptr} firstInteractionToDrawMs`);
        assert.equal(ep.swipes[0].firstFrameMs, 10, `${pane}/${order}/${ptr} swipe.firstFrameMs`);
        assert.equal(ep.swipes[0].inputToDrawMs, 10, `${pane}/${order}/${ptr} swipe.inputToDrawMs`);
        assert.equal(ep.swipes[0].op, pane === 'surface' ? 'surface-drag' : 'drag');
        log.close();
      }
    }
  }

  for (const act of ['drag', 'pan', 'surface-drag', 'surface-turn', 'paint', 'wheel', 'zoom', 'pinch', 'zoom-pinch', 'play']) {
    assert.equal(INTERACTION_ACTIONS.has(act), true, `shared action vocabulary must include ${act}`);
  }
});

test('E3 per-pane isolation, consumedInputSeq boundary, distinct draw/handoff/shown stages, release-before-draw, no handover substitution, exact 0', () => {
  // 1. Unrelated pane draw & stale consumedInputSeq do NOT close target pane latency; distinct draw/handoff/shown
  {
    let clock = 2000;
    const sync = createSyncMonitor({ targetHz: 60 });
    const patEl = makeTarget(), surfEl = makeTarget();
    const log = createSkipLogger({
      storage: makeMemoryStorage(), now: () => clock, perfNow: () => clock,
      flushDelayMs: 0, idleFlushDelayMs: 0, batchDelayMs: 0, attachLifecycle: false,
      getSync: () => sync.stats(), getSyncCursor: () => sync.cursor(), getSyncWindowMax: (s) => sync.windowMax(s),
      getView: () => ({ sig: '24∞', kind: 'H', print: 'chain', chart: 'disc', zoom: 1, tier: 0, playing: false, url: '#k=24i' }),
    });
    log.attachGestureCapture({ patternEl: patEl, surfaceEl: surfEl });
    log.onViewChange('init');

    const seqBeforeInput = log.getInputSeq(); // 0
    surfEl.fire('pointerdown', { pointerId: 1, pointerType: 'touch', clientX: 100, clientY: 100 });
    const seqAfterInput = log.getInputSeq(); // 1
    assert.ok(seqAfterInput > seqBeforeInput);
    clock = 2002;
    surfEl.fire('pointermove', { pointerId: 1, pointerType: 'touch', clientX: 170, clientY: 100 });

    // Unrelated pane draws at +4 ms -> must NOT close surface latency
    clock = 2004;
    log.noteFrameRendered({ pane: 'pattern', consumedInputSeq: seqAfterInput });
    // In-flight surface frame that started BEFORE input (consumedInputSeq: 0) at +7 ms -> must NOT close surface latency
    clock = 2007;
    log.noteFrameRendered({ pane: 'surface', consumedInputSeq: seqBeforeInput });
    // Release BEFORE target draw at +9 ms
    clock = 2009;
    surfEl.fire('pointerup', { pointerId: 1, pointerType: 'touch', clientX: 170, clientY: 100 });
    // First surface draw that includes input at +14 ms, handoff at +17 ms, shown at +28 ms
    clock = 2014;
    log.noteFrameRendered({ pane: 'surface', consumedInputSeq: seqAfterInput });
    clock = 2017;
    log.noteFrameHanded({ pane: 'surface', consumedInputSeq: seqAfterInput });
    clock = 2028;
    log.noteFrameShown({ pane: 'surface', consumedInputSeq: seqAfterInput });

    const ep = log.flush('manual');
    assert.equal(ep.diagnostics.firstInteractionMs, 14);
    assert.equal(ep.diagnostics.firstInteractionToDrawMs, 14);
    assert.equal(ep.diagnostics.firstInteractionToHandoffMs, 17);
    assert.equal(ep.diagnostics.firstInteractionToShownMs, 28);
    assert.deepEqual(ep.diagnostics.firstDraw, { inputToDrawMs: 14, inputToHandoffMs: 17, inputToShownMs: 28 });
    assert.equal(ep.swipes[0].firstFrameMs, 14);
    assert.equal(ep.swipes[0].inputToDrawMs, 14);
    assert.equal(ep.swipes[0].inputToHandoffMs, 17);
    assert.equal(ep.swipes[0].inputToShownMs, 28);
    log.close();
  }

  // 2. Missing draw before flush NEVER substitutes handoverMs and NEVER fabricates 0
  {
    let clock = 3000;
    const syncState = { frames: 20, skips: 1, fps: 60, clockHz: 60, by: 'handover', handoverMs: { usual: 4.5, worst: 12.8 }, events: [], slowFrames: [] };
    const patEl = makeTarget();
    const log = createSkipLogger({
      storage: makeMemoryStorage(), now: () => clock, perfNow: () => clock,
      flushDelayMs: 0, idleFlushDelayMs: 0, batchDelayMs: 0, attachLifecycle: false,
      getSync: () => syncState,
      getView: () => ({ sig: '24∞', kind: 'H', print: 'chain', chart: 'disc', zoom: 1, tier: 0, playing: false, url: '#k=24i' }),
    });
    log.attachGestureCapture({ patternEl: patEl });
    log.onViewChange('init');
    // Register one prior draw so draw-serial mode is active (cold start already completed)
    log.noteFrameRendered({ pane: 'pattern' });
    patEl.fire('pointerdown', { pointerId: 1, pointerType: 'mouse', clientX: 100, clientY: 100 });
    clock = 3005;
    patEl.fire('pointermove', { pointerId: 1, pointerType: 'mouse', clientX: 180, clientY: 100 });
    clock = 3010;
    patEl.fire('pointerup', { pointerId: 1, pointerType: 'mouse', clientX: 180, clientY: 100 });
    // Flush WITHOUT any draw after pointerdown!
    const ep = log.flush('manual');
    assert.equal(ep.diagnostics.firstInteractionMs, null, 'missing first draw must be null, never 0 or handoverMs');
    assert.equal(ep.diagnostics.firstInteractionMissingReason, 'no-draw-before-flush');
    assert.equal(ep.swipes[0].firstFrameMs, null, 'swipe missing draw must be null, never substituted with 12.8');
    assert.equal(ep.swipes[0].firstDrawMissingReason, 'no-draw-before-flush');
    log.close();
  }

  // 3. Coarse-clock genuine 0 ms ONLY when endPerfT === startPerfT
  {
    let clock = 4000;
    const sync = createSyncMonitor({ targetHz: 60 });
    const patEl = makeTarget();
    const log = createSkipLogger({
      storage: makeMemoryStorage(), now: () => clock, perfNow: () => clock,
      flushDelayMs: 0, idleFlushDelayMs: 0, batchDelayMs: 0, attachLifecycle: false,
      getSync: () => sync.stats(), getSyncCursor: () => sync.cursor(),
      getView: () => ({ sig: '24∞', kind: 'H', print: 'chain', chart: 'disc', zoom: 1, tier: 0, playing: false, url: '#k=24i' }),
    });
    log.attachGestureCapture({ patternEl: patEl });
    log.onViewChange('init');
    patEl.fire('pointerdown', { pointerId: 1, pointerType: 'mouse', clientX: 100, clientY: 100 });
    patEl.fire('pointermove', { pointerId: 1, pointerType: 'mouse', clientX: 160, clientY: 100 });
    log.noteFrameRendered({ pane: 'pattern', drawPerfT: 4000 });
    patEl.fire('pointerup', { pointerId: 1, pointerType: 'mouse', clientX: 160, clientY: 100 });
    const ep = log.flush('marker');
    assert.equal(ep.diagnostics.firstInteractionMs, 0);
    assert.equal(ep.swipes[0].firstFrameMs, 0);
    log.close();
  }
});

test('E3 pointercancel, background return, coalesced wheel first/last event latency, and 120-wheel/60-draw getSync() hot-path reduction', () => {
  // 1. Pointer cancellation before draw
  {
    let clock = 5000;
    const sync = createSyncMonitor({ targetHz: 60 });
    const patEl = makeTarget();
    const log = createSkipLogger({
      storage: makeMemoryStorage(), now: () => clock, perfNow: () => clock,
      flushDelayMs: 0, idleFlushDelayMs: 0, batchDelayMs: 0, attachLifecycle: false,
      getSync: () => sync.stats(), getSyncCursor: () => sync.cursor(),
      getView: () => ({ sig: '24∞', kind: 'H', print: 'chain', chart: 'disc', zoom: 1, tier: 0, playing: false, url: '#k=24i' }),
    });
    log.attachGestureCapture({ patternEl: patEl });
    log.onViewChange('init');
    patEl.fire('pointerdown', { pointerId: 1, pointerType: 'touch', clientX: 100, clientY: 100 });
    clock = 5004;
    patEl.fire('pointermove', { pointerId: 1, pointerType: 'touch', clientX: 170, clientY: 100 });
    clock = 5008;
    patEl.fire('pointercancel', { type: 'pointercancel', pointerId: 1, pointerType: 'touch', clientX: 170, clientY: 100 });
    // Later draw must NOT close the cancelled gesture
    clock = 5025;
    log.noteFrameRendered({ pane: 'pattern' });
    const ep = log.flush('marker');
    assert.equal(ep.diagnostics.firstInteractionMs, null);
    assert.equal(ep.diagnostics.firstInteractionMissingReason, 'pointer-cancelled');
    assert.equal(ep.swipes[0].cancelled, true);
    assert.equal(ep.swipes[0].firstFrameMs, null);
    assert.equal(ep.swipes[0].firstDrawMissingReason, 'pointer-cancelled');
    log.close();
  }

  // 2. Background hide before draw + visible tab-return draw latency
  {
    let clock = 6000;
    const docListeners = new Map();
    const prevDoc = globalThis.document;
    globalThis.document = {
      visibilityState: 'visible',
      addEventListener: (k, fn) => docListeners.set(k, fn),
      removeEventListener: (k) => docListeners.delete(k),
    };
    try {
      const sync = createSyncMonitor({ targetHz: 60 });
      const patEl = makeTarget();
      const sStore = makeMemoryStorage();
      const log = createSkipLogger({
        storage: makeMemoryStorage(), sessionStorage: sStore,
        now: () => clock, perfNow: () => clock,
        flushDelayMs: 0, idleFlushDelayMs: 0, batchDelayMs: 0, visitDwellMs: 0,
        getSync: () => sync.stats(), getSyncCursor: () => sync.cursor(),
        getView: () => ({ sig: '24∞', kind: 'H', print: 'chain', chart: 'disc', zoom: 1, tier: 0, playing: false, url: '#k=24i' }),
      });
      log.attachGestureCapture({ patternEl: patEl });
      log.onViewChange('init');

      patEl.fire('pointerdown', { pointerId: 1, pointerType: 'touch', clientX: 100, clientY: 100 });
      clock = 6005;
      patEl.fire('pointermove', { pointerId: 1, pointerType: 'touch', clientX: 160, clientY: 100 });
      clock = 6010;
      patEl.fire('pointerup', { pointerId: 1, pointerType: 'touch', clientX: 160, clientY: 100 });
      // Tab hides before draw!
      clock = 6015;
      globalThis.document.visibilityState = 'hidden';
      docListeners.get('visibilitychange')?.();
      const epHidden = log.list()[0];
      assert.ok(epHidden);
      assert.equal(epHidden.diagnostics.firstInteractionMs, null);
      assert.equal(epHidden.diagnostics.firstInteractionMissingReason, 'backgrounded-before-draw');
      assert.equal(epHidden.swipes[0].firstFrameMs, null);
      assert.equal(epHidden.swipes[0].firstDrawMissingReason, 'backgrounded-before-draw');

      // Tab returns 2 seconds later, first draw completes 18 ms after visible
      clock += 2000;
      globalThis.document.visibilityState = 'visible';
      docListeners.get('visibilitychange')?.();
      clock += 18;
      log.noteFrameRendered({ pane: 'pattern' });
      const epReturn = log.flush('marker');
      assert.equal(epReturn.diagnostics.tabReturnMs, 18);
      log.close();
    } finally {
      globalThis.document = prevDoc;
    }
  }

  // 3. Coalesced wheel batch preserves BOTH first-event and last-event latencies
  {
    let clock = 7000;
    const sync = createSyncMonitor({ targetHz: 60 });
    const patEl = makeTarget();
    const log = createSkipLogger({
      storage: makeMemoryStorage(), now: () => clock, perfNow: () => clock,
      flushDelayMs: 0, idleFlushDelayMs: 0, batchDelayMs: 0, attachLifecycle: false,
      getSync: () => sync.stats(), getSyncCursor: () => sync.cursor(),
      getView: () => ({ sig: '24∞', kind: 'H', print: 'chain', chart: 'disc', zoom: 1, tier: 0, playing: false, url: '#k=24i' }),
    });
    log.attachGestureCapture({ patternEl: patEl });
    log.onViewChange('init');

    // Two coalesced wheel events before Draw 1 (+0 ms, +4 ms), Draw 1 at +10 ms,
    // third wheel event at +20 ms, Draw 2 at +29 ms.
    patEl.fire('wheel', { deltaX: 0, deltaY: 15, deltaMode: 0, clientX: 200, clientY: 200 });
    clock = 7004;
    patEl.fire('wheel', { deltaX: 0, deltaY: 15, deltaMode: 0, clientX: 200, clientY: 200 });
    clock = 7010;
    log.noteFrameRendered({ pane: 'pattern', consumedInputSeq: log.getInputSeq() });
    clock = 7020;
    patEl.fire('wheel', { deltaX: 0, deltaY: 15, deltaMode: 0, clientX: 200, clientY: 200 });
    clock = 7029;
    log.noteFrameRendered({ pane: 'pattern', consumedInputSeq: log.getInputSeq() });

    const ep = log.flush('marker');
    const ws = ep.trace.find((s) => s.op === 'wheel');
    assert.ok(ws);
    assert.equal(ws.firstFrameMs, 10);
    assert.equal(ws.firstEventDrawMs, 10);
    assert.equal(ws.firstDrawLastEventMs, 6);
    assert.equal(ws.lastEventDrawMs, 9);
    assert.equal(ep.diagnostics.firstInteractionMs, 10);
    log.close();
  }

  // 4. Maintenance check: 120 wheel events + 60 draws drops getSync() from 302 to <= 2 (with cursor) / <= 6 (without cursor)
  for (const withCursor of [true, false]) {
    let clock = 8000;
    let getSyncCalls = 0;
    const sync = createSyncMonitor({ targetHz: 60 });
    const patEl = makeTarget();
    const log = createSkipLogger({
      storage: makeMemoryStorage(), now: () => clock, perfNow: () => clock,
      flushDelayMs: 0, idleFlushDelayMs: 0, batchDelayMs: 0, attachLifecycle: false,
      getSync: () => { getSyncCalls += 1; return sync.stats(); },
      ...(withCursor ? { getSyncCursor: () => sync.cursor() } : {}),
      getSyncWindowMax: (s) => sync.windowMax(s),
      getView: () => ({ sig: '24∞', kind: 'H', print: 'chain', chart: 'disc', zoom: 1, tier: 0, playing: false, url: '#k=24i' }),
    });
    log.attachGestureCapture({ patternEl: patEl });
    log.onViewChange('init');
    for (let i = 0; i < 120; i++) {
      clock += 8;
      patEl.fire('wheel', { deltaX: 0, deltaY: 12, deltaMode: 0, clientX: 200, clientY: 200 });
      if (i % 2 === 1) {
        sync.frame('pattern', clock);
        log.noteFrameRendered({ pane: 'pattern', consumedInputSeq: log.getInputSeq() });
      }
    }
    log.flush('manual');
    if (withCursor) {
      assert.ok(getSyncCalls <= 2, `with getSyncCursor expected <= 2 full getSync() calls, got ${getSyncCalls}`);
    } else {
      assert.ok(getSyncCalls <= 6, `without getSyncCursor expected <= 6 full getSync() calls (was 302), got ${getSyncCalls}`);
    }
    log.close();
  }
});

test('E3 page-fidelity + page-loop wiring: Surface Draw 1 closes surface latency without closing pattern latency, and page-loop captures consumedInputSeq', async () => {
  const fs = await import('node:fs');
  const { createPageFidelity } = await import('../src/page-fidelity.js');

  const patEl = makeTarget(400, 400);
  const surfEl = makeTarget(400, 400);
  surfEl.parentElement = { dataset: {}, querySelector: () => null };
  const fstate = {
    didMove: false, zoomChanged: false, hadSlide: false, hadPhase: false, restSnap: false,
    drewNonFluid2: false, drewPattern2: false, drewSurface3: false, notifiedSurface3: false,
    consumedInputSeq: 0, hasConsumedInputSeq: false,
  };
  let shown2 = true, shown3 = true;

  const pf = createPageFidelity(withPage({
    rootEl: { classList: { contains: () => false, add: () => {}, remove: () => {} } },
    fpsBtn: null, fpsHideBtn: null, fpsCanvas: null,
    c2El: patEl, c3El: surfEl, isDark: () => false,
    getModel: () => ({ kind: 'H', p: 2, q: 4, r: Infinity }),
    getPrint: () => ({ kind: 'chain' }),
    getDisc: () => ({
      rect: () => ({ left: 0, top: 0, width: 400, height: 400 }),
      moving: () => false, holding: () => false, renderPath: () => '2d',
      wheelKind: () => '', lodInfo: () => ({ drsScale: 1, patScale: 1 }),
    }),
    getFluid: () => ({
      hasDomain: () => false, isActive: () => false, isPainting: () => false,
      stats: () => null, painted: () => null, getMode: () => '', getJetsLook: () => '',
    }),
    getChainGl: () => null, getMotionPacer: () => ({ snapshot: () => ({ div: 1, drawHz: 60 }) }),
    getStage: () => ({ ok: true, camera: () => ({ q: [0, 0, 0, 1], zoom: 1, margin: 1.02 }), rect: () => ({ left: 0, top: 0, width: 400, height: 400 }), loopState: () => ({ wantTick: false }), meshStats: () => null }),
    getPaneBridge: () => ({ on: false, getGl: () => null }), getPane: () => null,
    getPlayCtrl: () => ({ getPlay: () => null, playSummary: () => null }),
    getFluidInitStats: () => null, getFstate: () => fstate,
    getLodGov: () => ({ drsTier: 0, justRestored: false }),
    getGlide: () => null, getPendingSlide: () => null, getSlideUntil: () => 0,
    getSlideSettleFrames: () => 0, decSlideSettleFrames: () => {},
    getFrameDrawCount: () => 1, getLastFrameBlurred: () => false, getLastWheelAt: () => -1e9,
    isInTick: () => false, isShown2: () => shown2, isShown3: () => shown3,
    fluidy: () => false, activeChart: () => 'disc', isRosette: () => false,
    getPatZoom: () => 1, getUhpAngle: () => 0, getRiemannView: () => null,
    getTimes: () => ({ scene: 0, paint: 0, weave: 0, collars: 0 }),
    fitMain: () => {}, request: () => {},
  }));

  const { skipLog, idleSleepCtrl } = pf.initTelemetry({
    app: 'orbiflow', search: '?skiplog=off', hash: '',
    perf: { summary: () => ({ stages: {} }), ring: () => [] },
    loop: { setPaused: () => {} }, cardsEl: null,
    getCatalogOpenSnap: () => null,
    getUiFlags: () => ({ mainTab: 'pattern', marksOn: false, full: false, visc: 0, multiscale: false }),
    onSleep: () => {}, onWake: () => {},
  });

  // Start a Pattern drag; a Surface draw MUST NOT close Pattern first-draw latency!
  patEl.fire('pointerdown', { pointerId: 1, pointerType: 'mouse', clientX: 100, clientY: 100 });
  patEl.fire('pointermove', { pointerId: 1, pointerType: 'mouse', clientX: 170, clientY: 100 });
  const seqAfterDown = skipLog.getInputSeq();
  assert.ok(seqAfterDown >= 1);
  fstate.consumedInputSeq = seqAfterDown;
  fstate.hasConsumedInputSeq = true;
  pf.recordFrame('surface', performance.now(), { hz: 60, div: 1 });
  assert.equal(skipLog.getPaneDrawSerial('surface'), 1);
  assert.equal(skipLog.getPaneDrawSerial('pattern'), 0);
  patEl.fire('pointerup', { pointerId: 1, pointerType: 'mouse', clientX: 170, clientY: 100 });
  const epNoPatDraw = skipLog.flush('marker');
  assert.equal(epNoPatDraw.swipes[0].firstFrameMs, null, 'Surface draw must not close Pattern swipe latency');
  assert.equal(epNoPatDraw.swipes[0].firstDrawMissingReason, 'no-draw-before-flush');

  // Now start a Surface drag; Surface Draw 1 closes Surface latency immediately!
  surfEl.fire('pointerdown', { pointerId: 2, pointerType: 'touch', clientX: 100, clientY: 100 });
  surfEl.fire('pointermove', { pointerId: 2, pointerType: 'touch', clientX: 170, clientY: 100 });
  fstate.consumedInputSeq = skipLog.getInputSeq();
  fstate.hasConsumedInputSeq = true;
  pf.recordFrame('surface', performance.now(), { hz: 60, div: 1 });
  surfEl.fire('pointerup', { pointerId: 2, pointerType: 'touch', clientX: 170, clientY: 100 });
  const epSurf = skipLog.flush('marker');
  assert.equal(epSurf.swipes[0].op, 'surface-drag');
  assert.equal(typeof epSurf.swipes[0].firstFrameMs, 'number', 'Surface Draw 1 must close Surface swipe latency');
  assert.ok(epSurf.swipes[0].firstFrameMs >= 0);

  // Verify page-loop.js render boundary passes consumedInputSeq and does not call premature unqualified noteFrameRendered()
  const pageLoopSrc = fs.readFileSync(new URL('../src/page-loop.js', import.meta.url), 'utf8');
  assert.ok(pageLoopSrc.includes('fstate.consumedInputSeq'), 'page-loop.js must track consumedInputSeq');
  assert.ok(pageLoopSrc.includes('fstate.drewPattern2 = true'), 'page-loop.js must flag pattern draws');
  assert.ok(pageLoopSrc.includes('fstate.drewSurface3 = true'), 'page-loop.js must flag surface draws');
  assert.equal(pageLoopSrc.includes('skipLog.noteFrameRendered()'), false, 'page-loop.js must not call premature unqualified noteFrameRendered()');

  idleSleepCtrl.destroy?.();
  skipLog.close();
});

