// The line that Unfold goes along (src/vendor/folding/journey.js) on a surface whose pattern has far to go, once the copies of its tile are all out, before it stands as the page has it (`more`:
// so many seconds longer; longerBy, src/open-unfold.js). The copies come as fast as on any other, and the picture then takes its time.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ALL_OUT, journeyLayout, journeyOf, journeyStops, nextTarget, segmentSeconds, stateOf, stopOf } from '../src/vendor/folding/journey.js';

/** [the seconds of the fold (none: a kaleidoscope, whose tile is the surface), those of the copies, those more] */
const WAYS = [[4, 6, 0], [4, 6, 0.4], [3.2, 7.5, 2.7], [0, 5, 1.5], [0, 5, 0], [4, 6, 30]];

test('each place on the line is one state, and each state one place: there and back, without a jump or a turn', () => {
  for (const way of WAYS) {
    const lay = journeyLayout(...way), N = 997;
    let was = null;
    for (let i = 0; i <= N; i++) {
      const j = i / N, { t, tile } = stateOf(lay, j);
      assert.ok(Math.abs(journeyOf(lay, t, tile) - j) < 1e-12, `${way}: ${j} comes back as ${journeyOf(lay, t, tile)}`);
      assert.ok(t === 0 || tile === 0, `${way}: a tile that is not flat has copies at ${j}`);
      // (a kaleidoscope's line begins at its flat tile)
      if (was) assert.ok(t <= was.t && tile >= was.tile && was.t - t < 0.01 && tile - was.tile < (lay.out ? 1 / lay.out : 1) * 0.004, `${way}: from ${JSON.stringify(was)} to ${JSON.stringify({ t, tile })}`);
      was = { t, tile };
    }
    assert.deepEqual([stateOf(lay, 0), stateOf(lay, 1)], [{ t: lay.a ? 1 : 0, tile: 0 }, { t: 0, tile: 1 }]);
    for (const tile of [0, 0.3, ALL_OUT, 0.9, 1]) assert.ok(Math.abs(stateOf(lay, journeyOf(lay, 0, tile)).tile - tile) < 1e-12, `${way}: ${tile} of the copies`);
  }
});

test('the copies come as fast as with no longer way, and what is longer comes after them', () => {
  for (const [fold, tile, more] of WAYS) {
    const lay = journeyLayout(fold, tile, more), out = journeyOf(lay, 0, ALL_OUT), near = (a, b, say) => assert.ok(Math.abs(a - b) < 1e-9, `${[fold, tile, more]}: ${say}: ${a}, not ${b}`);
    near(segmentSeconds(lay, 0, lay.a), fold, 'the fold');
    near(segmentSeconds(lay, lay.a, out), ALL_OUT * tile, 'until the copies are all out');
    near(segmentSeconds(lay, out, 1), (1 - ALL_OUT) * tile + more, 'from there to the pattern');
    near(lay.seconds, fold + tile + more, 'the whole');
    near(segmentSeconds(lay, 1, lay.a, 2), (tile + more) / 2, 'and back, twice as fast');
    assert.equal('out' in lay, more > 0);
  }
});

test('its three stops stay where they are, and the next one is found from any place', () => {
  for (const way of WAYS) {
    const lay = journeyLayout(...way), { a } = lay;
    assert.deepEqual(journeyStops(lay).map((s) => s.t), a ? [0, a, 1] : [0, 1]);
    assert.deepEqual([0, a, 1].map((j) => stopOf(lay, j)), [a ? 'surface' : 'tile', 'tile', 'pattern']);
    assert.deepEqual([0, a / 2, a, (1 + a) / 2, 1].map((j) => nextTarget(lay, j)), [a || 1, a || 1, 1, 1, 1]);
  }
});
