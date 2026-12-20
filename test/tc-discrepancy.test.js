import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createTcDiscrepancy } from '../src/tc-discrepancy.js';
import { createJetMotion } from '../src/jet-motion.js';
import { tcRecolour } from '../src/jets.js';

const grey = x => [x, x, x];
function row(...cells) {
  const bytes = new Uint8Array(512);
  for (const [i, rgb] of cells.entries()) if (rgb) bytes.set([...rgb, 255], i * 4);
  return bytes;
}

function sample(lags = [0, 3], perm = [0]) {
  const readings = [], domain = { tc: { hold: {} } };
  const probes = () => ({ uv: new Float32Array(256), count: 1, slots: lags.map(lag => ({ lag, perm })) });
  const tc = createTcDiscrepancy({ probes, onReading: v => readings.push(v) });
  const ask = (t, clock, moving = false, epoch = 1) => tc.request(t, { clock, domain, epoch }, moving);
  return { tc, readings, domain, ask };
}

test('camera movement does not change the three-second delay, and misses are counted in both directions', () => {
  const { tc, readings, ask } = sample();
  ask(0, 0).receive(row(grey(10), grey(20), grey(50)));
  assert.equal(tc.snapshot(), null);
  assert.equal(ask(80, 0.08), null);
  assert.deepEqual(readings.at(-1), { warming: true });
  ask(250, 0.25).receive(row(grey(10), grey(20), grey(100)));
  ask(6000, 3.125, true).receive(row(grey(75), grey(75), grey(35)));
  assert.equal(readings.at(-1).error, 0);
  ask(6250, 3.25).receive(row(grey(0), grey(60), grey(12)));
  assert.deepEqual(tc.snapshot(), { samples: 2, pairs: 4, error: 40, peak: 80, moving: 2, moveError: 0,
    stillError: 80, delayed: 2, delayError: 50, maxLag: 3 });
});

test('compare the forward colour and distinguish changed ink from a blank or invalid grid', () => {
  const perm = [1, 2, 3, 0], { tc, ask } = sample([0], perm);
  const src = [35, 95, 210], dst = tcRecolour(4, src.map(v => v / 255), perm).map(x => Math.round(x * 255));
  ask(0, 0).receive(row(grey(0), grey(0)));
  ask(250, 0.25).receive(row(src, null));
  assert.equal(tc.snapshot(), null);
  ask(500, 0.5).receive(row(dst, src));
  assert.ok(tc.snapshot().error < 0.5);
  ask(750, 0.75).receive(row(src, src));
  assert.ok(tc.snapshot().peak > 25);
  assert.equal(tc.snapshot().pairs, 2);
  assert.equal(tc.snapshot().delayed, 0);
  assert.equal(tc.snapshot().delayError, undefined);
});

test('skip holes, repeated clocks and stale results after a clear, reassignment, interrupt or rewind', () => {
  const { tc, ask, domain } = sample([0.5]);
  const ink = row(grey(12), grey(12));
  ask(0, 0).receive(ink);
  ask(1000, 1).receive(ink);
  assert.equal(ask(1250, 1), null);
  const p = ask(1500, 1.5);
  ask(1750, 1.75, false, 2).receive(ink);
  p.receive(ink);
  domain.tc.hold = {};
  ask(2250, 2.25, false, 2).receive(ink);
  ask(2500, 0, false, 2).receive(ink);
  const q = ask(3000, 0.5, false, 2);
  tc.interrupt();
  q.receive(ink);
  assert.equal(tc.snapshot(), null);
});

test('flush resets the aggregate while retaining only local comparison history across episodes', () => {
  const { tc, ask } = sample([0.5]);
  const jets = createJetMotion({ tc });
  const ink = row(grey(35), grey(37));
  const pending = ask(0, 0);
  jets.reset();
  pending.receive(ink);
  assert.equal(jets.snapshot(), null);
  jets.frame(500, 'hyperbolic', true, 320, 480, false);
  ask(500, 0.5).receive(ink);
  const m = jets.snapshot();
  assert.equal(m.tcInk.error, 2);
  assert.ok(!JSON.stringify(m).includes('bytes'));
  jets.reset();
  assert.equal(tc.snapshot(), null);
});

test('a discrepancy in the fourth generator alone is measured, after its delay', () => {
  const slots = [0, 0, 0, 3].map(lag => ({ lag, perm: [0] }));
  const tc = createTcDiscrepancy({ probes: () => ({ slots, count: 2 }) });
  const domain = { tc: { hold: {} } };
  const frame = x => row(...[10, 10, 10, 10, 10, x].map(grey));
  tc.request(0, { domain, clock: 0 }).receive(frame(90));
  assert.equal(tc.snapshot(), null);
  tc.request(3000, { domain, clock: 3 }).receive(frame(10));
  const got = tc.snapshot();
  assert.equal(got.pairs, 4);
  assert.equal(got.delayed, 1);
  assert.equal(got.delayError, 80);
  assert.equal(got.maxLag, 3);
});
