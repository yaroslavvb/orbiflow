// time-color.js and its folder. What the generators do to the inks and the clock.
import test from 'node:test';
import assert from 'node:assert/strict';
import { catalog } from '../catalog.js';
import { mod, range, total } from '../math.js';
import { surface } from '../surface.js';
import { parseSignature } from '../surface/signature.js';
import { assign, editors, inBasis, openSizes } from '../time-color.js';
import { canShift, fill, nearest, openOffsets, redivide, rowsOf } from '../time-color/offsets.js';
import { update } from '../viewer/state.js';
import { load } from './kit.js';

// Compute the number of free shifts directly from Conway notation, independently of
// the polygon, side pairings and elimination order. Mod p, a cone contributes one
// variable exactly if p divides its order. Mirrors contribute one translation per
// boundary. The global relation sums those, the cone shifts and twice every crosscap
// shift. At p=2 there is also one flip per chain of mirrors linked by odd corners.
function dimension({ orders, segments, mirrors, handles, cross, funnels, halfFunnels }, p) {
  const count = (list) => list.filter((n) => n === Infinity || n % p === 0).length;
  const free = count(orders) + funnels + mirrors;
  const relation = free || (cross && p !== 2) ? 1 : 0;
  const chains = segments.map((m) => (halfFunnels ? 1 + count(m) : Math.max(1, count(m))));
  return 2 * handles + cross + free - relation + (p === 2 ? total(chains) : 0);
}

test('all catalog presentations have the shift counts predicted by the signature', () => {
  for (const sig of catalog) {
    const signature = parseSignature(sig);
    for (const basis of surface(sig).group.sets) {
      const rows = rowsOf(basis);
      for (const p of [2, 3, 5, 7]) {
        const pins = Array(basis.gens.length).fill(null);
        // Fix coordinates in turn. A remaining linear functional over a field has
        // either a single value (zero) or all p values.
        let rank = 0;
        for (let i = 0; i < pins.length; i++) {
          pins[i] = 1;
          if (fill(rows, pins, p)) rank++;
          pins[i] = 0;
        }
        assert.equal(rank, dimension(signature, p), sig + ' mod ' + p);
      }
    }
  }
});

test('signed modular equations honor pins, including noninvertible coefficients', () => {
  for (const m of [4, 6, 8, 9, 10, 12]) {
    const rows = [
      [2, 4, -3],
      [2, -2, 0],
    ];
    const solves = (v) => rows.every((r) => r.reduce((s, a, i) => s + a * v[i], 0) % m === 0);
    const all = range(m ** 3)
      .map((k) => [k % m, Math.floor(k / m) % m, Math.floor(k / m / m)])
      .filter(solves);
    for (const pin of range(m)) {
      const solved = fill(rows, [pin, null, null], m);
      const possible = all.some(([x]) => x === pin);
      assert.equal(!!solved, possible);
      if (solved) assert.ok(solves(solved) && solved[0] === pin);
    }
    // The chips of the sheet read the same equations.
    assert.equal(canShift(rows, 3, m), all.length > 1);
    for (const i of range(3)) {
      const open = openOffsets(rows, 3, m, i);
      const values = range(m).filter((v) => all.some((x) => x[i] === v));
      assert.deepEqual(open, values);
      for (const v of open) {
        const near = nearest(rows, all.at(-1), m, i, v);
        assert.ok(near[i] === v && solves(near));
      }
    }
    assert.deepEqual(nearest(rows, all.at(-1), m, 0, all.at(-1)[0]), all.at(-1), 'nothing had to move');
  }
  // What was set on purpose stays before what is still zero.
  assert.deepEqual(nearest([[1, 1, 1]], [0, 0, 3], 4, 0, 2), [2, 3, 3]);
  assert.deepEqual([redivide([1, 0], 2, 6), redivide([1, 0], 4, 6)], [[3, 0], null]);
});

test('an assignment fills only free entries and checks every fixed one', () => {
  const scene = surface('*642');
  const tc = assign(scene, 'c2.0.0.1_t2.0.0.1');
  assert.equal(tc.token, 'c2.0.0.1_t2.0.0.1');
  assert.deepEqual(tc.shifts[scene.generators[2].wall], [1 / 2, -1 / 2, 1, -1]);
  for (const sig of ['*237', '*532']) {
    const scene = surface(sig);
    const free = { n: 2, col: [1, null, null], m: 12, time: [6, null, null] };
    assert.equal(assign(scene, free).token, 'c2.1.1.1_t12.6.6.6');
    assert.throws(() => assign(scene, { n: 2, col: [1, null, 0] }), /No solution/);
    assert.throws(() => assign(scene, 't2.1.0.0'), /No solution/);
  }
});

test('opposite walls undo shifts, and a reversal of time changes the relation', () => {
  const strip = assign(surface('**'), 't6.0.0.1');
  const ticks = strip.shifts.map(([, delay]) => mod(Math.round(-6 * delay), 6));
  assert.deepEqual(ticks.sort(), [0, 0, 1, 5]);
  const torus = surface('o');
  for (const token of ['c3.1.2_t4.r2.2', 'c3.0.0_t4.0.0']) assert.equal(assign(torus, token).token, token);
  assert.deepEqual(assign(torus, { m: 8, rev: [1, 0], time: [3, null] }).time, [3, 0]);
  for (const token of ['t4.r2.1', 't8.r3.1']) assert.throws(() => assign(torus, token), /No solution/);
});

test('what a link or a patch cannot say is refused, with a reason', () => {
  const torus = surface('o');
  for (const [request, reason] of [
    ['t2.1', /different generator list/],
    ['c2.0.3', /Invalid colour at generator 2/],
    ['p3.021.102', /full Orbiflow viewer/],
    ['c2.0.x', /Invalid Time \+ Color link/],
    [{ n: 9 }, /1–8 colours/],
    [{ n: 2, col: '11' }, /one per generator/],
    [{ n: 2, col: Array(2) }, /Invalid colour/],
    [{ m: 2, time: [0, 2] }, /Invalid time/],
    [{ rev: [1, 0] }, /at least two time divisions/],
    [{ n: 2, set: 7 }, /generator set is unavailable/],
    [[], /Invalid Time \+ Color assignment/],
  ])
    assert.throws(() => assign(torus, request), reason);
  assert.throws(() => assign(surface('1'), { n: 2 }), /unavailable/);
});

test('an assignment reads the same in every generating set', () => {
  for (const [sig, token] of [
    ['*632', 'g1_c2.1.0_t2.1.0'],
    ['*632', 'g1_c4.2.0_t6.r3.1'],
    ['*2223', 'g1_c2.0.1.1_t2.1.1.0'],
    ['*532', 'g1_t2.r1.0'],
  ]) {
    const scene = surface(sig);
    const small = assign(scene, token);
    assert.equal(small.token, token);
    const standard = assign(scene, inBasis(small, scene.generators, 0));
    assert.deepEqual(standard.shifts, small.shifts, sig);
    assert.equal(assign(scene, inBasis(standard, scene.group.sets[1].gens, 1)).token, token);
  }
  // The camera and the fluid start again with a new list of shifts, and only then.
  const state = load('#k=*2223&tc=g1_c2.0.1.1_t2.1.1.0');
  const standard = assign(state.scene, inBasis(state.tc, state.scene.generators, 0));
  const switched = update(state, { tc: standard.token });
  assert.equal(switched.tc.shifts, state.tc.shifts);
  assert.equal(switched.tc.set, 0);
  assert.notEqual(update(switched, { tc: '' }).tc.shifts, state.tc.shifts);
});

test('the key of Time + Color has something to offer wherever it shows', () => {
  const bare = catalog.filter((sig) => !openSizes(surface(sig).group.basis).length);
  assert.deepEqual(bare, ['532', '1', '237']);
});

test('each entry that the sheet offers can be pressed, stays as it was pressed and has a solution', () => {
  let pressed = 0;
  for (const sig of catalog) {
    const scene = surface(sig);
    for (const [set, basis] of scene.group.sets.entries()) {
      const generators = basis.gens.keys().toArray();
      for (const [half, size, entry] of [
        ['color', 'n', 'col'],
        ['time', 'm', 'time'],
      ])
        for (const start of openSizes(basis)
          .filter((size) => half === 'time' || size <= 8)
          .slice(0, 2)) {
          let tc = assign(scene);
          // The assignment and its editor as the sheet makes them for every press.
          const read = () => inBasis(tc, basis.gens, set);
          const editor = (a = read()) =>
            editors[half]({ a, basis, size: a[size] > 1 ? a[size] : start, tell() {} });
          const press = (edit) => (pressed++, (tc = assign(scene, edit(editor()))));
          assert.equal(press((e) => e.resize(start))[size], start, sig);
          for (const i of generators) {
            for (const value of editor().entries(i)) {
              press((e) => e.put(i, value));
              assert.equal(read()[entry][i], value, `${sig} ${entry} ${i} ${value}`);
            }
            if (!editor().turns?.(i)) continue;
            const before = read().rev[i];
            press((e) => e.turn(i));
            assert.equal(read().rev[i], 1 - before, sig);
          }
          assert.equal(press((e) => e.clear())[size], 1, sig);
        }
    }
  }
  assert.ok(pressed > 5000, pressed + ' presses');
});
