// Play on a flat surface goes on without end, and every 32 units of its way the view is moved back, so that no copy of the pattern is ever far off (play-laps.js). Under "Time + Color" that was
// by slides of the bare pattern until Fri 25 Dec 2026, and the whole picture changed its colours there: on 442 with every other lap late or of another colour at each of them. Found as the copies of an open
// tile were counted (test/tc-view.test.js). Where a lap comes back only after more than forty of them it went by one lap all the same, until a second reader of that found it the same day.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeModel } from '../src/model.js';
import { createPlayLaps } from '../src/play-laps.js';
import { modelOfEuclid } from '../src/euclid-model.js';
import { modelOf } from '../src/flat.js';
import { baseFluidDomain, tcPlanOn, tcSigOf } from '../src/fluid-domain.js';
import { tcLocate } from '../src/tc-kernel.js';
import { tcClear, tcParse, tcSet } from '../src/tc-store.js';
import { apply3, invIso, valKey } from '../src/tc-group.js';

const PLACES = [[0.1, 0.1], [0.5, -0.3], [-0.4, 0.6], [0.8, 0.7], [-0.7, -0.6], [1.3, 0.2], [0.3, -1.4]];

test('far out along its way the view is brought near again by a slide that leaves every place its colour and its time', () => {
  let far = 0;
  for (const [sig, law] of [['442', 'c2.1.0'], ['442', 'c4.1.1'], ['*442', 'c2.1.0.0'], ['632', 'c3.1.2'], ['o', 'c3.1.0'], ['o', 'c2.0.1_t2.1.0'], ['2222', 'c2.1.0.0'], ['333', 'c3.1.0'], ['22*', 't2.1.0.0'], ['xx', 'c2.1.0'], ['*2222', 'c2.1.0.0.0'], ['∞∞', 'c3.1'],
    // (and laws whose slides come back only after 42, 56 and 60 of them)
    ['o', 'c7.1.1_t8.1.1'], ['o', 'c7.1.1_t6.1.1'], ['∞∞', 'c7.1_t8.1'], ['∞∞', 'c5.1_t12.1']]) {
    const m = makeModel(sig), lat = m.euclid ? modelOfEuclid(m.st) : modelOf(m.st);
    tcClear(); tcSet({ ...tcParse(law), sig: tcSigOf(m) });
    const plan = tcPlanOn(m, baseFluidDomain(m));
    assert.ok(plan, `${sig} takes ${law}`);
    const { tc } = plan, seen = () => { const I = invIso('E', m.st.view); return PLACES.map(([x, y]) => valKey(tc.vals[tcLocate(tc, apply3(I, [x, y, 1])).vi])); };
    // (the picture is the same up to a slide that costs nothing: the places stand where they stood, on copies of the same value)
    const { lapView } = createPlayLaps({ deps: { page: { view: { m }, print: { kind: 'clocks' } }, isFrieze: () => !!m.st.frieze } });
    for (const [v, closed] of [[lat.v1, true], [lat.v2, true], [lat.v1, false], [[0.6, 0.8], false]]) {
      if (!v || (m.st.frieze && !closed)) continue;
      const len = Math.hypot(...v), t = [v[0] / len, v[1] / len], q = { kind: 'go', t, len: closed ? len : 0, laps: 0, done: 0 }, home = m.st.view.slice();
      let hops = 0;
      for (let k = 0; k < 900; k++) {
        m.st.view[2] += 0.23 * t[0]; m.st.view[5] += 0.23 * t[1]; q.done += 0.23;
        const was = [m.st.view[2], m.st.view[5]], before = seen();
        lapView(q, m);
        if (Math.hypot(m.st.view[2] - was[0], m.st.view[5] - was[1]) < 1) continue;
        hops++;
        assert.deepEqual(seen(), before, `${sig} under ${law}, ${closed ? 'along a closed line' : 'any other way'}: hop ${hops}, from ${was.map((x) => x.toFixed(1))}`);
      }
      assert.ok(hops > 1 && Math.hypot(m.st.view[2], m.st.view[5]) < 160, `${sig} under ${law}: ${hops} hops`);
      far += hops; m.st.view = home;
    }
  }
  assert.ok(far > 60, `${far} times brought near again`);
  tcClear();
});

test('and so are the Pebbles of the torus, which have four colours by the row and the column of a copy', () => {
  for (const v of [[1, 0], [0.6, 0.8]]) {
    const m = makeModel('o'), { v1, v2 } = modelOfEuclid(m.st), area = v1[0] * v2[1] - v1[1] * v2[0], { lapView } = createPlayLaps({ deps: { page: { view: { m }, print: { kind: 'pebbles' } }, isFrieze: () => false } });
    const len = Math.hypot(...v1), closed = v[1] === 0, t = closed ? [v1[0] / len, v1[1] / len] : v;
    let hops = 0;
    for (let k = 0; k < 900; k++) {
      m.st.view[2] += 0.23 * t[0]; m.st.view[5] += 0.23 * t[1];
      const was = [m.st.view[2], m.st.view[5]];
      lapView({ kind: 'go', t, len: closed ? len : 0, laps: 0, done: 0 }, m);
      const x = m.st.view[2] - was[0], y = m.st.view[5] - was[1];
      if (Math.hypot(x, y) < 1) continue;
      hops++;
      for (const n of [(x * v2[1] - y * v2[0]) / area, (v1[0] * y - v1[1] * x) / area]) assert.ok(Math.abs(n / 2 - Math.round(n / 2)) < 1e-6, `hop ${hops}: ${n.toFixed(3)} rows or columns`);
    }
    assert.ok(hops > 1);
  }
});
