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

test('the first pictures of a motion are not asked back from a 2D canvas: the card is looked at when it has the picture, and is told how the motion began', async (t) => {
  // (his note of Sat 12 Dec 2026, 19:52, from Safari on the laptop: WebKit waits for such a copy, 12 to 14 ms as every Play
  // began. What stands there in its first frames is the still picture, a pixel further, and the meter has seen that)
  const { createPageMeter } = await import('../src/page-meter.js');
  t.mock.method(globalThis, 'setTimeout', () => 0);
  const told = { renderPathChanged: false, blurChanged: true, drsChanged: false, lodChanged: true, causeHint: 'drs-snap' }, F = 1000 / 60;
  const metered = (card) => {
    const m = { reads: 0, kicked: [] };
    m.meter = createPageMeter({
      rootEl: { classList: { toggle() {}, add() {} } }, getFrameDrawCount: () => 0,
      getModel: () => ({ kind: 'S' }), getPrint: () => ({ kind: 'clocks' }), getFluid: () => null,
      getDisc: () => ({ isGlActive: card, kickGlProbe: (meta) => m.kicked.push(meta), hasGlProbePending: () => false }),
      isShown2: () => true, isInTick: () => false, activeChart: () => 'globe', fluidy: () => false, getC2El: () => { m.reads++; return null; },
    });
    m.frame = (f, o) => { m.meter.maybeScheduleNonFluidProbe({ source: 'clocks', moving: true, t: 1000 + f * F, ...o }); m.meter.runNonFluidProbe(); return [m.reads, m.kicked.length]; };
    return m;
  };
  let f = 0; const m = metered(() => f >= 4);                     // (the card has the fifth picture of a Play)
  for (; f < 4; f++) assert.deepEqual(m.frame(f, f === 1 ? { motionOnset: true, ...told } : {}), [0, 0], `picture ${f + 1}: the still one is not copied again`);
  assert.deepEqual(m.frame(4), [0, 1], 'the fifth is looked at on the card');
  assert.deepEqual([m.kicked[0].motionOnset, m.kicked[0].blurChanged, m.kicked[0].lodChanged, m.kicked[0].drsChanged, m.kicked[0].causeHint], [true, true, true, false, 'drs-snap']);
  m.frame(5, { force: true });
  assert.deepEqual([m.kicked.length, m.kicked[1].motionOnset, m.kicked[1].causeHint], [2, false, ''], 'and only that look is told');
  // (Play pressed while the picture still goes on from a hand: the card had it last, and has it again in a moment)
  let g = 0; const mid = metered(() => g < 3 || g > 8);
  for (; g < 12; g++) mid.frame(g, { drsChanged: g > 2 && g < 9 });
  assert.equal(mid.reads, 0, 'nor between two pictures of the card');
  // a page with no card looks the way it draws, a quarter of a second later, and then as often as ever; at rest, and where it is asked to, at once
  const bare = metered(() => false), reads = [];
  for (let i = 0; i < 18; i++) reads.push(bare.frame(i, i ? {} : { motionOnset: true })[0]);
  assert.equal(reads.indexOf(1), 15, 'the sixteenth picture, a quarter of a second on');
  assert.deepEqual(metered(() => false).frame(0, { moving: false, force: true }), [1, 0]);
  assert.deepEqual(metered(() => false).frame(0, { force: true }), [1, 0]);
});

test('in WebKit, which waits for a 2D canvas, the meter looks at one twice a second while it moves; elsewhere, and at the card, eleven times', async (t) => {
  // (a slow Play of the Clocks or the Scrolls is drawn on a 2D canvas, under a pixel and a half a frame)
  const { createPageMeter } = await import('../src/page-meter.js');
  t.mock.method(globalThis, 'setTimeout', () => 0);
  const old = Object.getOwnPropertyDescriptor(globalThis, 'navigator'); t.after(() => Object.defineProperty(globalThis, 'navigator', old));
  let now = 5000; t.mock.method(performance, 'now', () => now);
  const px = new Uint8ClampedArray(4096).fill(120), cv = { width: 640, height: 480, parentElement: null };
  const g = { clearRect() {}, fillRect() {}, drawImage() {}, getImageData: () => { reads++; return { data: px }; } };
  globalThis.document = { createElement: () => ({ getContext: () => g }) }; t.after(() => { delete globalThis.document; });
  let reads = 0;
  const looks = (vendor, card) => {
    Object.defineProperty(globalThis, 'navigator', { value: { vendor, userAgent: '' }, configurable: true });
    let kicks = 0, told = false; reads = 0;
    const meter = createPageMeter({
      rootEl: { classList: { toggle() {}, add() {} } }, getFrameDrawCount: () => 0, getModel: () => ({ kind: 'S' }), getPrint: () => ({ kind: 'scrolls' }), getFluid: () => null,
      getDisc: () => ({ isGlActive: () => card, kickGlProbe: () => { kicks++; told = true; }, pollGlProbe: () => { const r = told ? { buf: px, w: 32, h: 32 } : null; told = false; return r; }, hasGlProbePending: () => false }),
      isShown2: () => true, isInTick: () => false, activeChart: () => 'globe', fluidy: () => false, getC2El: () => cv,
    });
    for (let f = 0; f < 180; f++) { now += 1000 / 60; meter.maybeScheduleNonFluidProbe({ source: 'scrolls', moving: true, renderPath: card ? 'card' : '2d', t: now }); meter.runNonFluidProbe(); }
    return card ? kicks : reads;
  };
  const inWebkit = looks('Apple Computer, Inc.', false), inChrome = looks('Google Inc.', false), onCard = looks('Apple Computer, Inc.', true);
  assert.ok(inWebkit >= 4 && inWebkit <= 7, `${inWebkit} looks in three seconds`);
  assert.ok(inChrome >= 24, `${inChrome} looks in three seconds`);
  assert.ok(onCard >= 24, `${onCard} looks in three seconds`);
});
