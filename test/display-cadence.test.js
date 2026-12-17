import test from 'node:test';
import assert from 'node:assert/strict';
import { displayCadence } from '../tools/lib/display-cadence.mjs';
import { createSyncMonitor } from '../src/vsync.js';

function trace(hz, codes) {
  const reader = displayCadence();
  reader.read({ t: 'ready', beatMs: 1000 / hz });
  const missing = codes.flatMap((code, i) => {
    if (code === null) return []; // no sample at this refresh
    const ms = (i + 1) * 1000 / hz;
    return reader.read({ t: typeof code === 'number' ? 'frame' : code, code, ms });
  });
  return { missing, gaps: reader.counts.gaps };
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
