import test from 'node:test';
import assert from 'node:assert/strict';
import { createStrokeRound, strokePeriod, ROUND_MOST, ECHO_MOST } from '../src/stroke-round.js';
import { JET_LOOKS } from '../src/jets.js';

// The governor can step the simulation every second draw. With 2400 returning
// splats, an unconditional twelve per step loses ground every six-second period.
test('a full period of strokes keeps time at normal, reduced and irregular solver rates', () => {
  for (const count of [ROUND_MOST, ECHO_MOST]) for (const steps of [[1], [2], [3], [1, 2, 3]]) {
    const q = createStrokeRound();
    const period = 6, frames = 60 * period;
    // A single held stroke and its copies. The hand may exceed the ordinary limit.
    for (let i = 0; i < count / 2; i++) {
      const at = i / (count / 2) * period;
      q.add([{ i }], [{ s: { i }, wait: period / 2 }], at, period, 1);
    }
    let tick = 0, late = 0;
    for (let i = 0; tick < 8 * frames; i++) {
      const dt = steps[i % steps.length] / 60;
      tick += steps[i % steps.length];
      q.feed(tick / 60, () => {}, dt);
      late = Math.max(late, tick / 60 - q.stats().next);
    }
    assert.ok(late < 1 / 60, `${count} splats at steps ${steps} fell ${late.toFixed(3)} s behind`);
    assert.equal(q.stats().going, count);
    assert.equal(q.stats().lost, 0);
  }
});

test('only a circulating stroke extends the half-life of fading ink', () => {
  const q = createStrokeRound(), base = JET_LOOKS.glow.dyeFade;
  for (const tc of [null, { m: 1, period: 6 }, { m: 2, period: 6 }, { m: 3, period: 4.5 }]) {
    const period = strokePeriod(tc);
    assert.equal(q.dyeFade(base), base);
    q.add([{}], tc ? [{ s: {}, wait: period / 2 }] : [], 0, period, 1);
    assert.equal(q.dyeFade(JET_LOOKS.fill.dyeFade), 1);
    if (period) {
      assert.ok(Math.abs(q.dyeFade(base) ** (60 * period) - 0.5) < 1e-12);
      assert.equal(q.dyeFade(0.999), 0.999);
    } else assert.equal(q.dyeFade(base), base);
    q.clear();
    assert.equal(q.dyeFade(base), base);
  }
});

test('strokes crossing a period boundary return on the same solver ticks', () => {
  const period = 6;
  for (const hz of [30, 60, 120]) {
    const q = createStrokeRound(), hits = [];
    let clock = period - 1 / hz;
    for (let tick = 0; tick <= 2 * period * hz + 1; tick++) {
      if (tick < 2) q.add([{ tick }], [], clock, period, 1);
      q.feed(clock, s => hits.push(tick - s.tick), 1 / hz);
      clock += 1 / hz;
    }
    assert.deepEqual(hits, [6, 6, 12, 12].map(s => s * hz));
  }
});
