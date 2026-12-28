// Verify the sampling positions against the forward generators on the
// surface, independently of the solver's inverse maps.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeModel } from '../src/model.js';
import { buildFluidDomain, foldPoint, tcSigOf } from '../src/fluid-domain.js';
import { apply, fromDisc, toDisc } from '../src/hyp.js';
import { tcLocate } from '../src/tc-kernel.js';
import { tcClear, tcInfo, tcParse, tcSet } from '../src/tc-store.js';
import { makeTcProbes } from '../src/tc-probes.js';

function domainFor(sig, text) {
  const model = makeModel(sig);
  tcSet({ ...tcParse(text), sig: tcSigOf(model) });
  try {
    const d = buildFluidDomain(model);
    assert.ok(d?.tc?.hold, sig + ' ' + tcInfo().problem);
    return d;
  } finally {
    tcClear();
  }
}

function checkLayout(probes, slots) {
  const { uv, count } = probes;
  assert.ok(uv instanceof Float32Array);
  assert.equal(uv.length, 256);
  assert.equal(count, 32);
  assert.equal(probes.period, 6);
  assert.deepEqual(probes.slots, slots);
  for (let j = 0; j < count; j++) {
    const row = uv.subarray(8 * j, 8 * j + 8), used = 2 + 2 * slots.length;
    assert.ok(row.subarray(0, used).every(x => x > 0 && x < 1));
    assert.ok(row.subarray(used).every(x => x === 0));
  }
}

test('where the walls carry the colours nothing is measured, for the ink is kept there as the piece has it at home', () => {
  const boxOf = ({ domCenter: [cx, cy], domHalf: [hx, hy] }) => ({ cx, cy, hx, hy });
  const walls = domainFor('oo', 'c2.1.0.0.0_t2.0.0.1.0'), copies = domainFor('oo', 't2.0.0.1.0');
  assert.ok(walls.times && walls.times.N === 2 && walls.colorSym && !copies.times);
  assert.equal(makeTcProbes(walls, boxOf(walls)), null);
  assert.ok(makeTcProbes(copies, boxOf(copies)).count > 0, 'and with the times alone it is');
});

test('444 disc uses fixed solver coordinates and the forward colour at the correct delay', () => {
  const d = domainFor('444', 'c4.1.2_t2.0.1'), tc = d.tc;
  const [cx, cy] = d.domCenter, [hx, hy] = d.domHalf, box = { cx, cy, hx, hy };
  const probes = makeTcProbes(d, box);
  checkLayout(probes, [{ lag: 0, perm: [1, 2, 3, 0] }, { lag: 3, perm: [2, 3, 0, 1] }]);
  assert.equal(tc.N, 8);
  // A camera move can change the tracked copy without moving the solver.
  const moved = { ...d, tc: { ...tc, track: { vi: 1, T: tc.reps[1] } } };
  assert.deepEqual(makeTcProbes(moved, box), probes);
  const at = i => fromDisc(cx + hx * (2 * probes.uv[i] - 1), cy + hy * (2 * probes.uv[i + 1] - 1));
  const value = q => tc.vals[tcLocate(tc, q).vi];
  for (let j = 0; j < probes.count; j++) {
    const x = at(8 * j), current = value(x);
    assert.equal(foldPoint(d, x).steps, 0);
    for (const [i, slot] of probes.slots.entries()) {
      const y = at(8 * j + 2 * (i + 1)), earlier = value(y);
      assert.equal(foldPoint(d, y).steps, 0);
      const carried = toDisc(foldPoint(d, apply(tc.gens[i].M, y)).q), ref = toDisc(x);
      assert.ok(Math.hypot(carried[0] - ref[0], carried[1] - ref[1]) < 1e-5);
      assert.deepEqual(earlier.p.map(c => slot.perm[c]), current.p);
      assert.equal((earlier.t + slot.lag / tc.hold.part) % tc.m, current.t);
    }
  }
});

test('flat turns, slides and mirrors wrap through the solver lattice, including unequal delays', () => {
  const id = [0], swap = [1, 0], same = [0, 1];
  for (const [sig, text, slots] of [
    ['o', 't2.1.0', [{ lag: 3, perm: id }]],
    ['333', 't3.1.2', [{ lag: 2, perm: id }, { lag: 4, perm: id }]],
    ['*632', 'c2.0.1.0_t2.1.0.1', [{ lag: 3, perm: same }, { lag: 0, perm: swap }, { lag: 3, perm: same }]],
    // (strips, whose fluid is held to their law since Sun 27 Dec 2026: ∞∞ as he had it the day before, a glide, and two turns)
    ['ii', 'c2.1_t2.1', [{ lag: 3, perm: swap }]], ['ix', 't3.1', [{ lag: 2, perm: id }]], ['22i', 'c2.1.0_t2.0.1', [{ lag: 0, perm: swap }, { lag: 3, perm: same }]],
    // (and rosettes, by turns that are no shuffle of a grid)
    ['4.', 't4.1', [{ lag: 1.5, perm: id }]], ['6.', 't3.1', [{ lag: 2, perm: id }]], ['*5.', 'c2.1.1_t2.1.1', [{ lag: 3, perm: swap }, { lag: 3, perm: swap }]],
  ]) {
    const d = domainFor(sig, text), probes = makeTcProbes(d);
    checkLayout(probes, slots);
    const { uv } = probes, wrap = x => x - Math.round(x);
    for (let j = 0; j < probes.count; j++) {
      for (let i = 0; i < slots.length; i++) {
        // (the middle line of a strip stands at a half of its height)
        const mid = d.frieze ? 0.5 : 0, k = 8 * j + 2 * (i + 1), u = uv[k], v = uv[k + 1] - mid;
        const y = [u * d.e1[0] + v * d.e2[0], u * d.e1[1] + v * d.e2[1], 1];
        const [x0, x1] = apply(d.tc.gens[i].M, y);
        const along = x0 * d.inv[0] + x1 * d.inv[1] - uv[8 * j], across = x0 * d.inv[2] + x1 * d.inv[3] + mid - uv[8 * j + 1];
        assert.ok(Math.abs(d.rosette ? along : wrap(along)) < 1e-6, `${sig} ${text}: a rosette goes round neither way`);
        assert.ok(Math.abs(d.frieze || d.rosette ? across : wrap(across)) < 1e-6, `${sig} ${text}: nor a strip across itself`);
      }
    }
    assert.notEqual(probes.slots[0].perm, d.tc.hold.list[0].p);
  }
});

test('unsupported domains and off-grid samples leave the measurement unavailable', () => {
  assert.equal(makeTcProbes(null), null);
  assert.equal(makeTcProbes({ kind: 'E' }), null);
  const d = domainFor('2223', 't2.0.0.1');
  const box = { cx: 2, cy: 0, hx: 0.1, hy: 0.2 };
  assert.equal(makeTcProbes({ ...d, kind: 'S' }, box), null);
  assert.equal(makeTcProbes(d, box), null);
  assert.equal(makeTcProbes(d, { ...box, cx: NaN }), null);
  assert.equal(makeTcProbes(d, { ...box, cx: 0, hy: 0 }), null);
});

test('the fourth mirror carries the only delay and has sampled rows of its own', () => {
  const d = domainFor('*2222', 'c2.1.1.1.0_t2.0.0.0.1');
  const { uv, count, slots } = makeTcProbes(d);
  assert.equal(uv.length, 256);
  assert.equal(count, 32);
  assert.deepEqual(slots.map(s => s.lag), [0, 0, 0, 3]);
  for (let i = 0; i < count; i++) {
    const r = i * 8, { M, t } = d.tc.hold.list[i % 2 ? 3 : 0];
    for (let j = 0; j < 2; j++) {
      const diff = M[2*j] * uv[r] + M[2*j+1] * uv[r+1] + t[j] - uv[r+2+j];
      assert.ok(Math.abs(diff - Math.round(diff)) < 1e-6);
    }
    if (i % 2) assert.deepEqual([...uv.slice(r + 4, r + 8)], [0, 0, 0, 0]);
  }
});
