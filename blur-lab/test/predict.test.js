import assert from 'node:assert/strict';
import test from 'node:test';
import { least, lineOf, predict, rateOf, settle } from '../predict.js';
import { preset, start } from '../settings.js';
import { along } from '../shutter.js';

const look = { k: 0, size: [1381, 1082], rim: 469, unit: 540, lens: [690, 500, 270], dpr: 2 };
const state = (more) => ({ ...structuredClone(start), b: preset('least', 60), ...more });
const run = (work) => {
  for (;;) {
    const { done, value } = work.next();
    if (done) return value;
  }
};

test('a side draws as often as it asks, as far as the screen can', () => {
  const at = (rate, hz) => rateOf({ rate }, hz);
  assert.deepEqual([at(120, 120), at(120, 60), at(60, 120), at(30, 120), at(60, 144), at(120, 144)], [120, 60, 60, 30, 72, 144]);
});

test('the step is that of the dot, on a slide and on a wheel', () => {
  for (const kind of ['slide', 'spin']) {
    const { step, rate } = settle(state({ kind, speed: 1200 }), 'b', 60, look);
    assert.equal(rate, 60);
    assert.ok(Math.abs(step - 20) < 1e-6, step);
  }
});

test('just enough blur keeps the ghosts under the line, and a bit less does not', () => {
  for (const kind of ['slide', 'spin']) {
    const it = state({ kind, dot: kind === 'spin' ? 'stays' : 'moves' });
    const curve = run(least(it, 'b', 60));
    for (const speed of [360, 1440, 2880]) {
      const step = speed / 60;
      const blur = along(curve, step);
      const still = (blur) => predict({ ...it, speed, b: { ...it.b, blur } }, 'b', 60, look).still;
      assert.ok(still(blur) <= it.most * 1.01, `${kind} ${speed}: ${still(blur)}`);
      assert.ok(blur >= 2 || still(blur - 0.1) > it.most, `${kind} ${speed}: ${blur} is more than enough`);
    }
  }
});

test('what a pair of eyes let pass comes out of the blurs they chose', () => {
  const it = state({ dot: 'stays', most: 5 });
  const curve = run(least(it, 'b', 60));
  const line = lineOf(curve.slice(2, 6), it, 'b', 60);
  assert.ok(Math.abs(line - 5) < 0.4, line);
});
