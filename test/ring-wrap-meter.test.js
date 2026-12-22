import test from 'node:test';
import assert from 'node:assert/strict';
import { pick } from '../tools/lib/devices.mjs';
import { decode } from '../src/model.js';
import { buildFluidDomain, tcSigOf } from '../src/fluid-domain.js';
import { tcClear, tcParse, tcSet } from '../src/tc-store.js';
import { EUCLID_FRIEZES } from '../src/euclid-rosette.js';
import { euclidChartGeom, unprojectEuclid } from '../src/euclid-chart.js';
import { createRingWrapMeter } from '../src/ring-wrap-meter.js';
import { ringWrapConflict, ringWrapJump } from '../src/ring-wrap.js';

const saved = 'k=i*&chart=ring&print=jets&tc=c3.0.1_t5.0.1&v=1.6264367_0_0&z=1.077';
const mirrors = 'k=*22i&chart=ring&print=jets&tc=p3.021.102.012_t2.0.0.1&v=0.2508167_0_0&z=1.037';
const empty = { v: 1, copies: 8, period: 1, colors: 1, moved: 0, steps: 1, shift: 0,
  probes: 0, rows: 0, jumps: 0, hits: 0 };

function example(hash = saved, { width, height } = pick('laptop')[0].viewport) {
  const params = new URLSearchParams(hash);
  tcClear();
  try {
    const m = decode(hash);
    if (params.has('tc')) tcSet({ ...tcParse(params.get('tc')), sig: tcSigOf(m) });
    const domain = buildFluidDomain(m);
    if (params.has('tc')) assert.ok(domain.tc, hash);
    const geom = euclidChartGeom(params.get('chart'), width, height,
      { subtype: 'frieze', zoom: Number(params.get('z')) || 1 });
    return { t: 0, domain, geom, width, height, view: m.st.view, inspect: true };
  } finally { tcClear(); }
}

// Four pre-bloom RGB samples per row, with the alpha validity bit from TC_INK_FS.
function ink(count = 32, jump = i => i < 8) {
  const bytes = new Uint8Array(512);
  for (let i = 0; i < count; i++) for (let j = 0; j < 4; j++) {
    const right = j >= 2 && jump(i);
    bytes.set(right ? [0, 0, 120, 255] : [120, 0, 0, 255], 16 * i + j * 4);
  }
  return bytes;
}

test('all seven friezes, both hosts and every device profile sample the same radius on both sides', () => {
  for (const sig of EUCLID_FRIEZES) for (const device of pick('all')) {
    const input = example('k=' + sig + '&chart=ring&print=fluid', device.viewport);
    const { geom, width, height, domain, view } = input;
    const meter = createRingWrapMeter();
    const { tcPoints } = meter.frame(input);
    assert.deepEqual(meter.snapshot(), empty);
    assert.equal(tcPoints.length, 256);
    let previous = -Infinity;
    for (let i = 0; i < 256; i += 8) {
      let first;
      for (let j = 0; j < 8; j += 2) {
        const x = tcPoints[i + j] * width, y = (1 - tcPoints[i + j + 1]) * height;
        assert.ok(x > 0 && x < width && y > geom.cy && y < height);
        const [along, across] = unprojectEuclid(geom, x, y).z;
        assert.ok(j < 4 ? along < -7 : along > 7);
        assert.ok(Math.abs(across - view[5]) < domain.stripHalf);
        if (j === 0) first = across;
        assert.ok(Math.abs(first - across) < 1e-5);
      }
      assert.ok(first > previous);
      previous = first;
    }
  }
});

test('saved i* lap uses the base translation and reports actual color and time action separately from pixels', () => {
  const meter = createRingWrapMeter(), input = example();
  assert.equal(meter.frame({ ...input, inspect: false }), null);
  const start = meter.snapshot();
  assert.deepEqual(start, { ...empty, period: 15, colors: 3, moved: 3, steps: 5, shift: 3 });
  assert.equal(ringWrapConflict(start), true);
  assert.equal(ringWrapJump(start), false);
  const a = meter.frame(input);
  a.receive(ink());
  a.receive(ink());
  assert.equal(meter.snapshot().probes, 1);
  assert.equal(ringWrapJump(meter.snapshot()), false);
  assert.equal(meter.frame({ ...input, t: 499 }), null);
  meter.frame({ ...input, t: 500 }).receive(ink());
  assert.deepEqual(meter.snapshot(), { ...start, probes: 2, rows: 64, jumps: 16, hits: 2 });
  assert.equal(ringWrapJump(meter.snapshot()), true);
  assert.equal(start.rows, 0);
});

test('mirror actions outside the slide do not change its order, and a closing lap can still have pixel evidence', () => {
  const meter = createRingWrapMeter();
  meter.frame(example(mirrors));
  assert.deepEqual(meter.snapshot(), { ...empty, period: 3, colors: 3, moved: 3, steps: 2 });
  const input = example('k=i*&chart=ring&print=jets&tc=c2.0.1');
  for (const t of [0, 500]) meter.frame({ ...input, t }).receive(ink());
  assert.equal(meter.snapshot().period, 2);
  assert.equal(ringWrapConflict(meter.snapshot()), false);
  assert.equal(ringWrapJump(meter.snapshot()), true);
});

test('reject blank, invalid, smooth and scattered changes and require a run of four among eight usable rows', () => {
  const meter = createRingWrapMeter(), input = example();
  let t = 0;
  const read = bytes => meter.frame({ ...input, t: t += 500 }).receive(bytes);
  const blank = new Uint8Array(512);
  for (let i = 3; i < blank.length; i += 4) blank[i] = 255;
  read(blank);
  const gradient = ink();
  for (let i = 0; i < 128; i++) gradient.set([60 * (i % 4), 0, 0, 255], i * 4);
  read(gradient);
  read(ink(32, i => i % 2 === 0));
  read(ink(7));
  const gap = ink(10, i => i < 7);
  gap[3 * 16 + 7] = 0;
  read(gap);
  assert.deepEqual(meter.snapshot(), { ...empty, period: 15, colors: 3, moved: 3, steps: 5, shift: 3,
    probes: 5, rows: 80, jumps: 29, hits: 0 });
  read(ink(8, i => i < 4));
  assert.equal(meter.snapshot().hits, 1);
});

test('a hidden Pattern or offscreen seam retains the outgoing report but cannot accept a late probe', () => {
  const input = example(), offscreen = { ...input, view: input.view.slice() };
  offscreen.view[5] = 10;
  for (const hidden of [null, offscreen]) {
    const meter = createRingWrapMeter();
    meter.frame(input).receive(ink());
    const pending = meter.frame({ ...input, t: 500 });
    const before = meter.snapshot();
    assert.equal(meter.frame(hidden), null);
    pending.receive(ink());
    assert.deepEqual(meter.snapshot(), before);
    meter.reset();
    assert.equal(meter.frame(hidden), null);
    assert.equal(meter.snapshot(), null);
  }
});

test('new domains and episode resets isolate asynchronous data even if the same view is reopened', () => {
  const meter = createRingWrapMeter(), input = example();
  const old = meter.frame(input);
  meter.frame(example('k=ii&chart=ring&print=fluid'));
  old.receive(ink());
  assert.deepEqual(meter.snapshot(), empty);
  const late = meter.frame(input);
  meter.reset();
  meter.frame(input);
  late.receive(ink());
  assert.equal(meter.snapshot().probes, 0);
});

test('a stationary camera needs no new projection until the probe is due', () => {
  const meter = createRingWrapMeter(), input = example();
  let calls = 0;
  const lazy = { ...input, geom: () => { calls++; return input.geom; } };
  meter.frame(lazy);
  for (let t = 10; t < 500; t += 10) meter.frame({ ...lazy, t });
  assert.equal(calls, 1);
  meter.frame({ ...lazy, t: 500 });
  assert.equal(calls, 2);
  meter.frame({ ...lazy, t: 510, width: input.width - 1 });
  assert.equal(calls, 3);
  meter.frame({ ...lazy, t: 520, view: [1, 0, 0, 0, 1, 0.1, 0, 0, 1] });
  assert.equal(calls, 4);
  meter.frame({ ...lazy, t: 530, zoom: 1.5, view: [1, 0, 0, 0, 1, 0.1, 0, 0, 1] });
  assert.equal(calls, 5);
  const clipped = { ...lazy, view: [1, 0, 0, 0, 1, 10, 0, 0, 1] };
  for (let t = 1000; t < 1500; t += 10) assert.equal(meter.frame({ ...clipped, t }), null);
  assert.equal(calls, 6);
  assert.ok(meter.frame({ ...lazy, t: 1499 }));
});

test('only visible upright ring friezes can contribute evidence', () => {
  const input = example();
  for (const change of [
    { view: [0, -1, 0, 1, 0, 0, 0, 0, 1] },
    { width: 0 }, { domain: null }, { geom: null }, { geom: { ...input.geom, chartId: 0 } },
    { domain: { ...input.domain, frieze: false } }, { domain: { ...input.domain, tc: {} } },
  ]) {
    const meter = createRingWrapMeter();
    assert.equal(meter.frame({ ...input, ...change }), null);
    assert.equal(meter.snapshot(), null);
  }
});
