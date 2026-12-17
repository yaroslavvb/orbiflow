import test from 'node:test';
import assert from 'node:assert/strict';
import { displayCadence } from '../tools/lib/display-cadence.mjs';
import { displayCase, submissionCounts } from '../tools/display-check.mjs';
import { createSyncMonitor } from '../src/vsync.js';

test('the three paused Play replays retain their reported directions and viewport sizes', () => {
  const orbit = displayCase(['--jets-orbit']);
  assert.deepEqual(orbit, { width: 1554, height: 994,
    hash: 'k=%2A642&p=k0-k1-k2&c=&print=jets&marks=1&v=0_-1.9966316666_0.563319113_-0.4453469767&dir=orbit.6&play=1&paused=1' });
  const mirror = displayCase([]), pebbles = displayCase(['--pebbles']);
  assert.deepEqual([mirror.width, mirror.height, pebbles.width, pebbles.height], [1349, 898, 1457, 1033]);
  assert.match(mirror.hash, /print=jets.*dir=mirror\.1&play=1&paused=1/);
  assert.match(pebbles.hash, /print=pebbles.*rate=4&dir=orbit\.6&play=1&paused=1/);
  assert.equal(displayCase(['--jets-orbit', 'k=3333']).hash, 'k=3333');
});

test('a fresh generator overlay cannot hide a repeated Jets frame, or vice versa', () => {
  const { mark, submitted, stats } = submissionCounts();
  const gpu = { source: 'fluid-gl', gpuGeneration: 1, gpuFrameSeq: 7, drawCalls: 3 };
  const marks = { source: 'chain-gl', gpuFrameSeq: 1, drawCalls: 1 };
  mark(1, 0.2); submitted(gpu, marks);
  marks.gpuFrameSeq++;
  mark(2, 0.3); submitted(gpu, marks);
  submitted(gpu, marks); // same marked serial
  gpu.gpuFrameSeq++;
  gpu.drawCalls = 0;
  mark(3, 0.3); submitted(gpu, marks);
  assert.deepEqual(stats, { samples: 3, repeatedPose: 1, glFrames: 3, repeatedGpuFrame: 1, emptyDraw: 1,
    fluidFrames: 3, overlayFrames: 3, repeatedOverlayFrame: 1, emptyOverlayDraw: 0 });
});

test('missing metrics, a gap, a new monitor or a new print break the repeat comparison', () => {
  const { mark, submitted, stats } = submissionCounts();
  const gpu = { source: 'fluid-gl', gpuFrameSeq: 12, gpuGeneration: 1 };
  mark(1); submitted(gpu);
  mark(2); submitted(null);
  mark(3); submitted(gpu);
  mark(4); submitted({ gpuFrameSeq: 0, drawCalls: 0 });
  mark(5); submitted(gpu);
  mark(7); submitted(gpu);
  mark(8); submitted({ ...gpu, gpuGeneration: 2 });
  mark(9); submitted({ ...gpu, gpuGeneration: 2, source: 'chain-gl' });
  assert.deepEqual([stats.glFrames, stats.fluidFrames, stats.overlayFrames], [6, 5, 0]);
  assert.equal(stats.repeatedGpuFrame, 0);
  assert.equal(stats.emptyDraw, 0);
});

function trace(hz, codes) {
  const reader = displayCadence();
  reader.read({ t: 'ready', beatMs: 1000 / hz });
  const missing = codes.flatMap((code, i) => {
    if (code === null) return []; // no sample at this refresh
    const ms = (i + 1) * 1000 / hz;
    return reader.read({ t: typeof code === 'number' ? 'frame' : code, code, ms });
  });
  return { missing, gaps: reader.counts.gaps, reader };
}

test('a held image and the subsequent jump give one lost serial, including at wrap', () => {
  assert.deepEqual(trace(60, [10, 11, 'idle', 13, 14, 14, 16]).missing, [12, 15]);
  assert.deepEqual(trace(60, [65534, 65534, 1, 2]).missing, [65535, 0]);
  assert.deepEqual(trace(120, [1, 1, 2, 'idle', 3, 3, 4, 4]).missing, []);
});

test('recorder holes, bad stamps and serial resets break the evidence chain', () => {
  const result = trace(60, [1, null, 3, 'gap', 6, 42, 1, 2, 4]);
  assert.equal(result.gaps, 4);
  assert.deepEqual(result.missing, [3]);
  assert.deepEqual(trace(0, [1, 3, 5]).missing, []);
});

test('a display check needs advancing pairs even with plenty of readable stamps', () => {
  const codes = Array.from({ length: 40 }, (_, i) => i);
  const before = { serial: 0, skips: 0 }, after = { serial: 39, skips: 0 };
  for (const rows of [codes.flatMap(code => [code, null]), codes.map(() => 1)]) {
    const { reader } = trace(120, rows);
    assert.equal(reader.counts.frames, 40);
    assert.equal(reader.counts.advances, 0);
    assert.throws(() => reader.verify(before, after), /Inconclusive/);
  }
  for (const { reader } of [trace(60, codes), trace(120, codes.flatMap(code => [code, 'idle']))]) {
    assert.equal(reader.counts.advances, 39);
    assert.equal(reader.verify(before, after), 0);
  }
});

test('the meter must cover distinct in-window misses even when it accepts no new charges', () => {
  const { reader, missing } = trace(60, [65531, 65533, 65535, 1, 65535, 1, ...Array.from({ length: 32 }, (_, i) => i + 2)]);
  assert.deepEqual(missing, [65532, 65534, 0, 0]);
  const before = { serial: 65534, skips: 5, generation: 2 };
  const after = { serial: 65536 + 33, skips: 5, generation: 2 };
  assert.throws(() => reader.verify(before, after), /Missing display evidence/);
  // A skip already charged by the clock covers the same missing frame.
  assert.equal(reader.verify(before, { ...after, skips: 6 }), 1);
  assert.throws(() => reader.verify(before, { ...after, generation: 3 }), /Inconclusive/);
  assert.throws(() => reader.verify(before, { ...after, serial: before.serial + 65536 }), /Inconclusive/);
});

for (const hz of [60, 120]) for (const pane of ['pattern', 'surface']) {
  test(hz + ' Hz ' + pane + ' — the display reader and clock share one skip account', () => {
    const mon = createSyncMonitor({ late: true });
    mon.setTargetHz(60);
    let t = 1000;
    const tick = (beats = 1) => mon.frame(pane, t += beats * 1000 / 60, hz, hz / 60);
    for (let i = 0; i < 60; i++) tick();
    const s = mon.stats().serial;
    assert.equal(mon.missedSerial(s + 1), false);
    assert.equal(mon.missedSerial(s - 3), true);
    assert.equal(mon.missedSerial(s - 3), false);
    assert.equal(mon.missedSerial(s - 2), true);
    assert.equal(mon.skips(), 2);
    assert.equal(mon.stats().screenSkips, 2);
    tick(2);
    const charged = mon.stats().events.find(e => e.kinds.includes('late'));
    assert.ok(charged);
    assert.equal(mon.missedSerial(charged.anchor), false);
    assert.equal(mon.skips(), 3);
    mon.reset();
    assert.equal(mon.missedSerial(s - 1), false);
    assert.equal(mon.skips(), 0);
  });
}
