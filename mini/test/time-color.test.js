// time-color.js and its folder. What the generators do to the inks and the clock.
import test from 'node:test';
import assert from 'node:assert/strict';
import { catalog } from '../catalog.js';
import { mod, range, total } from '../math.js';
import { surface } from '../surface.js';
import { parseSignature } from '../surface/signature.js';
import { assign, editors, openSizes } from '../time-color.js';
import { canShift, fill, nearest, openOffsets, redivide, rowsOf } from '../time-color/offsets.js';
import { ballOf } from './kit.js';

// Compute the number of free shifts directly from Conway notation, independently of
// the polygon, side pairings and elimination order. Mod p, a cone contributes one
// variable exactly if p divides its order. Mirrors contribute one translation per
// boundary. The global relation sums those, the cone shifts and twice every crosscap
// shift. At p=2 there is also one flip per chain of mirrors linked by odd corners.
function dimension({ orders, mirrors, handles, cross, funnels }, p) {
  const count = (list) => list.filter((n) => n === Infinity || n % p === 0).length;
  const free = count(orders) + funnels + mirrors.length;
  const relation = free || (cross && p !== 2) ? 1 : 0;
  const chains = mirrors.map((m) => Math.max(1, count(m)));
  return 2 * handles + cross + free - relation + (p === 2 ? total(chains) : 0);
}

test('all catalog presentations have the shift counts predicted by the signature', () => {
  for (const sig of catalog) {
    const signature = parseSignature(ballOf(sig));
    const scene = surface(sig);
    const rows = rowsOf(scene);
    for (const p of [2, 3, 5, 7]) {
      const pins = Array(scene.generators.length).fill(null);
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

test('an assignment keeps the relations, or is refused', () => {
  const scene = surface('*642');
  const tc = assign(scene, 'c2.0.0.1_t2.0.0.1');
  assert.equal(tc.token, 'c2.0.0.1_t2.0.0.1');
  assert.deepEqual(tc.shifts[scene.generators[2].wall], [1 / 2, -1 / 2, 1, -1]);
  for (const sig of ['*237', '*532']) {
    const scene = surface(sig);
    const token = 'c2.1.1.1_t12.6.6.6';
    assert.equal(assign(scene, token).token, token);
    for (const token of ['c2.1.0.0', 't2.1.0.0']) assert.throws(() => assign(scene, token), /No solution/);
  }
});

test('opposite walls undo shifts, and a reversal of time changes the relation', () => {
  const strip = assign(surface('**'), 't6.0.0.1');
  const ticks = strip.shifts.map(([, delay]) => mod(Math.round(-6 * delay), 6));
  assert.deepEqual(ticks.sort(), [0, 0, 1, 5]);
  const torus = surface('o');
  for (const token of ['c3.1.2_t4.r2.2', 'c3.0.0_t4.0.0']) assert.equal(assign(torus, token).token, token);
  for (const token of ['t4.r2.1', 't8.r3.1']) assert.throws(() => assign(torus, token), /No solution/);
});

test('what a link or a patch cannot say is refused, with a reason', () => {
  const torus = surface('o');
  for (const [request, reason] of [
    ['t2.1', /different generator list/],
    ['c2.0.3', /Invalid color at generator 2/],
    ['p3.021.102', /full Orbiflow/],
    ['g1_c2.1', /full Orbiflow/],
    ['c2.0.x', /Invalid Time \+ Color link/],
    [{ n: 9 }, /1–8 colors/],
    [{ m: 2, time: [0, 2] }, /Invalid time/],
  ])
    assert.throws(() => assign(torus, request), reason);
  assert.throws(() => assign(surface('1'), { n: 2 }), /no motion/);
});

test('the key of Time + Color has something to offer wherever it shows', () => {
  const bare = catalog.filter((sig) => !openSizes(surface(sig)).length);
  assert.deepEqual(bare, ['532', '1', '.', '237']);
});

test('any size of the palette is taken, and shifts that do not fit it go', () => {
  for (const [sig, token, sizes] of [
    ['*642', 'c2.0.0.1', { 3: 'c3.0.0.0', 4: 'c4.0.0.2' }],
    ['o', 'c4.3.1', { 2: 'c2.1.1', 3: 'c3.0.1', 8: 'c8.6.2' }],
  ]) {
    const scene = surface(sig);
    const editor = editors.color({ a: assign(scene, token), scene, size: 2, tell() {} });
    for (const [n, after] of Object.entries(sizes))
      assert.equal(assign(scene, editor.resize(+n)).token, after);
  }
});

test('each entry that the sheet offers can be pressed, stays as it was pressed and has a solution', () => {
  let pressed = 0;
  for (const sig of catalog) {
    const scene = surface(sig);
    for (const [half, size, entry] of [
      ['color', 'n', 'col'],
      ['time', 'm', 'time'],
    ])
      for (const start of openSizes(scene)
        .filter((size) => half === 'time' || size <= 8)
        .slice(0, 2)) {
        let tc = assign(scene);
        // The editor as the sheet makes it for every press.
        const editor = () =>
          editors[half]({ a: tc, scene, size: tc[size] > 1 ? tc[size] : start, tell() {} });
        const press = (edit) => (pressed++, (tc = assign(scene, edit(editor()))));
        assert.equal(press((e) => e.resize(start))[size], start, sig);
        for (const i of range(scene.generators.length)) {
          for (const value of editor().entries(i)) {
            press((e) => e.put(value, i));
            assert.equal(tc[entry][i], value, `${sig} ${entry} ${i} ${value}`);
          }
          if (!editor().turns?.(i)) continue;
          const before = tc.rev[i];
          press((e) => e.turn(null, i));
          assert.equal(tc.rev[i], 1 - before, sig);
        }
        assert.equal(press((e) => e.clear())[size], 1, sig);
      }
  }
  assert.ok(pressed > 3000, pressed + ' presses');
});
