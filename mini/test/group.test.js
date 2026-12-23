import test from 'node:test';
import assert from 'node:assert/strict';
import { catalog } from '../catalog.js';
import { parseSignature } from '../surface/signature.js';
import { surface } from '../surface.js';
import { I3, matDiff, mul } from '../math.js';
import { inBasis, solve } from '../time-color.js';
import { fill, rowsOf } from '../time-color/offsets.js';
import { repair } from '../time-color/permutations.js';

// Compute the number of free shifts directly from Conway notation,
// independently of the polygon, side pairings and elimination order.
// Mod p, a cone contributes one variable exactly if p divides its order.
// Mirrors contribute one translation per boundary. The global relation
// sums those, the cone shifts and twice every crosscap shift. At p=2
// there is also one flip per chain of mirrors linked by odd corners.
function dimension({ orders, handles, cross, funnels, mirrors, halfFunnelLayout }, p) {
  const count = (list) => list.filter((n) => n === Infinity || n % p === 0).length;
  const free = count(orders) + funnels + mirrors.length;
  const relation = free || (cross && p !== 2) ? 1 : 0;
  const reflections = halfFunnelLayout.length
    ? halfFunnelLayout.reduce((r, m) => r + 1 + count(m), 0)
    : mirrors.reduce((r, m) => r + Math.max(1, count(m)), 0);
  return 2 * handles + cross + free - relation + (p === 2 ? reflections : 0);
}

test('all catalog presentations have the shift counts predicted by the signature', () => {
  for (const sig of catalog) {
    const signature = parseSignature(sig);
    for (const basis of surface(sig).group.sets) {
      const rows = rowsOf(basis);
      for (const p of [2, 3, 5, 7]) {
        const pins = Array(basis.gens.length).fill(null);
        // Fix coordinates in turn. A remaining linear functional over
        // a field has either a single value (zero) or all p values.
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

test('wall words recover the actual outward maps in the whole catalog', () => {
  for (const sig of catalog) {
    const { G, group, walls, generators } = surface(sig);
    for (const [i, wall] of walls.entries()) {
      const matrix = group.wallWords[i].reduce((m, letter) => {
        const { matrix } = generators[Math.abs(letter) - 1];
        return mul(m, letter < 0 ? G.inverse(matrix) : matrix);
      }, I3);
      const scale = Math.max(...matrix.map(Math.abs));
      assert.ok(matDiff(matrix, wall.outward) < 1e-5 * scale, sig + ' wall ' + i);
    }
  }
});

test('signed modular equations honor pins, including noninvertible coefficients', () => {
  for (const m of [4, 6, 8, 9, 10, 12]) {
    const rows = [
      [2, 4, -3],
      [2, -2, 0],
    ];
    for (let pin = 0; pin < m; pin++) {
      const ok = (v) => v[0] === pin && rows.every((r) => r.reduce((s, a, i) => s + a * v[i], 0) % m === 0);
      let exists = false;
      for (let x = 0; x < m; x++) for (let y = 0; y < m; y++) if (ok([pin, x, y])) exists = true;
      const solved = fill(rows, [pin, null, null], m);
      assert.equal(!!solved, exists);
      if (solved) assert.ok(ok(solved));
    }
  }
  const torus = surface('o');
  assert.deepEqual(solve(torus, { m: 8, rev: [1, 0], time: [3, null] }).time, [3, 0]);
  assert.throws(() => solve(torus, 't8.r3.1'), /No solution/);
});

test('saved reduced assignments preserve the order of noncommuting colors and the clock', () => {
  for (const [sig, token] of [
    ['*632', 'g1_p6.103254.120453_t2.1.0'],
    ['*2223', 'g1_p4.1032.0213.2310_t2.1.1.0'],
    ['*532', 'g1_t2.r1.0'],
  ]) {
    const s = surface(sig),
      small = solve(s, token);
    const standard = solve(s, inBasis(small, s.generators, 0));
    assert.deepEqual(small.walls, standard.walls, sig);
    assert.equal(solve(s, inBasis(standard, s.group.sets[1].gens, 1)).token, token);
  }
});

test('permutation edits preserve the selected chip when another mirror must follow', () => {
  const s = surface('*237'),
    swap = [0, 2, 1];
  const pins = s.generators.map(() => [0, 1, 2]);
  const { perms, moved } = repair(s.group.basis, pins, 0, swap);
  assert.ok(moved);
  assert.deepEqual(perms[0], swap);
  assert.doesNotThrow(() => solve(s, { n: 3, generic: true, perms }));
});
