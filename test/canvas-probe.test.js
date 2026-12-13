import test from 'node:test';
import assert from 'node:assert/strict';
import { createProbeReader } from '../src/canvas-probe.js';
import { createFidelityTracker } from '../src/fidelity.js';

function setup(t) {
  const oldCanvas = globalThis.OffscreenCanvas, oldWorker = globalThis.Worker;
  t.after(() => {
    if (oldCanvas) globalThis.OffscreenCanvas = oldCanvas; else delete globalThis.OffscreenCanvas;
    if (oldWorker) globalThis.Worker = oldWorker; else delete globalThis.Worker;
  });
  const state = { failed: 0, stopped: 0, closed: 0, sent: [] };
  globalThis.OffscreenCanvas = class {
    constructor(w, h) { assert.deepEqual([w, h], [32, 32]); }
    getContext() { return { drawImage(image) { state.restored = image; } }; }
    transferToImageBitmap() { return { close: () => state.closed++ }; }
  };
  globalThis.Worker = class {
    constructor() { state.worker = this; }
    postMessage(image, transfers) {
      assert.deepEqual(transfers, [image]);
      state.sent.push(image);
      if (state.blocked) throw new Error('transfer unavailable');
    }
    terminate() { state.stopped++; }
  };
  state.reader = createProbeReader(() => state.failed++);
  return state;
}

test('the reader pairs each transferred frame with its own metadata, in order', (t) => {
  const s = setup(t), seen = [];
  for (const view of ['clocks', 'waves', 'scrolls']) {
    assert.ok(s.reader.read(bytes => seen.push([view, bytes[0]])));
  }
  assert.equal(s.sent.length, 3);
  assert.equal(seen.length, 0);
  for (const x of [10, 11, 12]) s.worker.onmessage({ data: new Uint8ClampedArray([x]) });
  assert.deepEqual(seen, [['clocks', 10], ['waves', 11], ['scrolls', 12]]);
});

test('an unavailable or blocked worker falls back to the original frame', (t) => {
  const s = setup(t);
  s.blocked = true;
  assert.equal(s.reader.read(assert.fail), false);
  assert.equal(s.restored, s.sent[0]);
  assert.equal(s.closed, 1);
  assert.equal(s.stopped, 1);
  globalThis.Worker = class { constructor() { throw new Error('blocked'); } };
  assert.equal(createProbeReader(assert.fail), null);
  delete globalThis.Worker;
  assert.equal(createProbeReader(assert.fail), null);
});

test('a failed reader requests a fresh sample and cannot deliver its stale pixels', (t) => {
  const s = setup(t);
  assert.ok(s.reader.read(assert.fail));
  s.worker.onerror();
  s.worker.onmessage({ data: new Uint8ClampedArray(4096) });
  assert.equal(s.failed, 1);
  assert.equal(s.stopped, 1);
  assert.equal(s.reader.read(assert.fail), false);
});

test('a stalled reader bounds outstanding images and falls back to a local read', (t) => {
  const s = setup(t);
  for (let i = 0; i < 4; i++) assert.ok(s.reader.read(assert.fail));
  assert.equal(s.reader.read(assert.fail), false);
  assert.equal(s.sent.length, 4);
  assert.equal(s.stopped, 1);
});

test('meter resets and switches invalidate outstanding canvas samples', () => {
  const f = createFidelityTracker();
  for (const reset of [f.reset, f.resetMetrics, f.suppress]) {
    const before = f.canvasGeneration();
    reset();
    assert.notEqual(f.canvasGeneration(), before);
  }
});

test('a parked measurement cannot mix new pixels with a previous view or reset', async (t) => {
  const { createPageMeter } = await import('../src/page-meter.js');
  let source = 'clocks', reads = 0;
  t.mock.method(globalThis, 'setTimeout', () => 0);
  const meter = createPageMeter({
    rootEl: { classList: { toggle() {}, add() {} } }, getFrameDrawCount: () => 0,
    getModel: () => ({ kind: 'H' }), getDisc: () => ({ isGlActive: () => false }),
    getPrint: () => ({ kind: source }), getFluid: () => null,
    isShown2: () => true, isInTick: () => false, activeChart: () => 'uhp', fluidy: () => false,
    getC2El: () => { reads++; return null; },
  });
  for (const change of [meter.markViewSwitch, meter.fidelity.reset, meter.fidelity.suppress, () => { source = 'pebbles'; }]) {
    meter.maybeScheduleNonFluidProbe({ force: true, source });
    change();
    meter.runNonFluidProbe();
    assert.equal(reads, 0);
  }
  meter.maybeScheduleNonFluidProbe({ force: true, source });
  meter.runNonFluidProbe();
  assert.equal(reads, 1);
});

test('the first picture of a motion is not asked back from a 2D canvas: the next is looked at, and is told that the motion began', async (t) => {
  // (his note of Sat 12 Dec 2026, 19:52, from Safari on the laptop: WebKit waits for such a copy, 12 to 14 ms in the first
  // frame of every Play. What stands there then is the still picture, which the meter has seen)
  const { createPageMeter } = await import('../src/page-meter.js');
  t.mock.method(globalThis, 'setTimeout', () => 0);
  const told = { renderPathChanged: false, blurChanged: true, drsChanged: false, lodChanged: true, causeHint: 'drs-snap' };
  for (const byCard of [true, false]) {
    let onCard = false, reads = 0; const kicked = [];
    const meter = createPageMeter({
      rootEl: { classList: { toggle() {}, add() {} } }, getFrameDrawCount: () => 0,
      getModel: () => ({ kind: 'S' }), getPrint: () => ({ kind: 'clocks' }), getFluid: () => null,
      getDisc: () => ({ isGlActive: () => onCard, kickGlProbe: (m) => kicked.push(m), hasGlProbePending: () => false }),
      isShown2: () => true, isInTick: () => false, activeChart: () => 'globe', fluidy: () => false,
      getC2El: () => { reads++; return null; },
    });
    meter.maybeScheduleNonFluidProbe({ source: 'clocks', moving: true, motionOnset: true, ...told });
    meter.runNonFluidProbe();
    assert.deepEqual([reads, kicked.length], [0, 0], 'the still picture is not copied again as the motion begins');
    onCard = byCard;
    meter.maybeScheduleNonFluidProbe({ source: 'clocks', moving: true });
    meter.runNonFluidProbe();
    if (byCard) {
      assert.deepEqual([reads, kicked.length], [0, 1], 'the next picture is looked at on the card');
      assert.deepEqual([kicked[0].motionOnset, kicked[0].blurChanged, kicked[0].lodChanged, kicked[0].drsChanged, kicked[0].causeHint], [true, true, true, false, 'drs-snap']);
      meter.maybeScheduleNonFluidProbe({ source: 'clocks', moving: true, force: true });
      assert.deepEqual([kicked.length, kicked[1].motionOnset, kicked[1].causeHint], [2, false, ''], 'and only that one is told');
    } else assert.equal(reads, 1, 'a page with no card looks at it the way it is drawn');
  }
  // (a look that is asked for is taken, whatever moves)
  let reads = 0;
  const meter = createPageMeter({
    rootEl: { classList: { toggle() {}, add() {} } }, getFrameDrawCount: () => 0, getModel: () => ({ kind: 'S' }), getPrint: () => ({ kind: 'clocks' }), getFluid: () => null,
    getDisc: () => ({ isGlActive: () => false }), isShown2: () => true, isInTick: () => false, activeChart: () => 'globe', fluidy: () => false, getC2El: () => { reads++; return null; },
  });
  meter.maybeScheduleNonFluidProbe({ source: 'clocks', moving: true, motionOnset: true, force: true });
  meter.runNonFluidProbe();
  assert.equal(reads, 1);
});
