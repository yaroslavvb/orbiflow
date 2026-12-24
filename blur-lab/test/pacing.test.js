import test from 'node:test';
import assert from 'node:assert/strict';
import { pacing } from '../pacing.js';

/** Beats of a screen of so many Hz one after another. Gives the seconds that it has counted of them, beat by beat. */
function count(pacer, hz, n, clock) {
  return Array.from({ length: n }, () => {
    const { refresh, hz: named } = pacer.step((clock.now += 1000 / hz));
    clock.counted += (refresh - clock.last) / named;
    clock.last = refresh;
    return { off: clock.counted - (clock.now - 1000) / 1000, refresh, named };
  });
}
const begin = () => ({ now: 1000, last: 0, counted: 0 });

test('a screen that is not quite at its rate loses and gains no refresh', () => {
  for (const [hz, name] of [[59.94, 60], [60.05, 60], [119.88, 120], [120.2, 120]]) {
    const [pacer, clock] = [pacing({ late: false }), begin()];
    count(pacer, hz, 120, clock);
    const from = clock.last;
    const all = count(pacer, hz, 6000, clock);
    assert.equal(all.at(-1).named, name);
    assert.equal(clock.last - from, 6000, hz + ' Hz');
  }
});

test('a refresh that was lost is counted', () => {
  const [pacer, clock] = [pacing({ late: false }), begin()];
  count(pacer, 60, 60, clock);
  const from = clock.last;
  count(pacer, 30, 1, clock);
  count(pacer, 60, 5, clock);
  assert.equal(clock.last - from, 7);
});

test('a phone that gets faster under a finger, and slower again, keeps its time', () => {
  for (const fast of [119.6, 119.9, 120, 120.1, 120.4]) {
    const [pacer, clock] = [pacing({ late: false }), begin()];
    count(pacer, 60, 90, clock);
    const { off } = count(pacer, 60, 1, clock)[0];
    const all = [...count(pacer, fast, 60, clock), ...count(pacer, 60, 120, clock)];
    const most = Math.max(...all.map((it) => Math.abs(it.off - off)));
    assert.ok(most < 0.6 / 60, `${fast} Hz: ${(1000 * most).toFixed(1)} ms off`);
    assert.equal(all[59].named, 120);
    assert.equal(all.at(-1).named, 60);
  }
});
