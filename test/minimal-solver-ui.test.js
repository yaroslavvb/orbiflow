import test from 'node:test';
import assert from 'node:assert/strict';
import { surface } from '../minimal/surface.js';
import { inBasis, solve } from '../minimal/symmetry.js';
import { apply, colorAt, compose, kernel, rebase } from '../minimal/geometry.js';
import { decode, encode, update } from '../minimal/view.js';
import { valDir, valMul, valTime } from '../src/tc-group.js';
import { tcGens } from '../src/tc-kernel.js';
import { tcImages } from '../src/tc-store.js';

test('a permutation fixing ink zero survives the URL, wall assignment and GPU packing on all three geometries', () => {
  for (const sig of ['*532', '*442', '*237']) {
    const scene = surface(sig), token = 'p3.021.021.021_t4.r1.r1.r1';
    const solved = solve(scene, token);
    assert.equal(solved.token, token);
    assert.equal(solved.generic, true);
    assert.deepEqual(solved.rev, [1, 1, 1]);
    assert.ok(solved.walls.some(w => w.perm[1] === 2));
    solved.walls.forEach((w, i) => {
      assert.deepEqual([0, 1, 2].map(c => colorAt(solved.shifts[i][0], c)), w.perm);
    });
    assert.deepEqual(solve(scene, solved.token).walls, solved.walls);
  }
});

test('noncommuting mirrors keep their order across a rebase, a saved camera and the next boundary', () => {
  for (const [sig, token] of [
    ['*33', 'p8.02134567.10234567_t3.r1.r2'],
    ['**', 'p3.021.102.012_t6.0.0.1'],
    ['*iii', 'p3.021.102.012_t3.r1.r2.0'],
  ]) {
    const scene = kernel(surface(sig)), tc = solve(scene, token);
    const { G, center, world, generators } = scene;
    const images = tcImages(tc, generators.length);
    const home = { zoom: 1, pan: [0, 0], copy: [0, 0, 1, 1] };
    const chart = { S: 'globe', E: 'plane', H: 'disc' }[scene.kind];
    const check = ({ copy: [code, offset, sign] }, expected) => {
      assert.deepEqual(expected.p.map((_, i) => colorAt(Math.fround(code), i)), expected.p, sig);
      assert.equal(sign, valDir(expected), sig);
      const delta = offset - valTime(expected, tc.m, 0);
      assert.ok(Math.abs(delta - Math.round(delta)) < 1e-8, sig);
    };
    for (const [i, j] of [[0, 1], [1, 0]]) {
      const A = generators[i].matrix, B = generators[j].matrix;
      const product = valMul(images[i], images[j], tc.m);
      assert.notDeepEqual(product.p, valMul(images[j], images[i], tc.m).p);
      check(rebase(scene, tc, { ...home, matrix: compose(A, B, world) }), product);

      // Stop in A, reload, then cross B. Exactly on the mirror the camera
      // stays in A. Just beyond it the palette is A(B(ink)), once only.
      const first = rebase(scene, tc, { ...home, matrix: compose(A, world) });
      const saved = decode(encode({ scene, tc, print: 'jets', chart }, first)).pose;
      check(saved, images[i]);
      for (const t of [.49, .5, .51]) {
        const point = G.mix(center, apply(B, center), t);
        const next = rebase(scene, tc, { ...saved, matrix: G.translate(G.origin, point) });
        check(next, t > .5 ? product : images[i]);
        assert.deepEqual(rebase(scene, tc, next).copy, next.copy, sig);
      }
    }
  }
});

test('changing the basis preserves every color, time offset and reversal', () => {
  const scene = surface('*2223'), token = 'g1_p4.1032.0213.2310_t2.1.1.0';
  const tc = solve(scene, token);
  assert.equal(tc.token, token);
  const standard = solve(scene, inBasis(tc, tcGens(scene.base), 0));
  assert.deepEqual(standard.walls, tc.walls);
  const state = update({},decode('#k=*2223&tc='+token),[{id:'jets'}]);
  const switched = update(state,{tc:standard.token});
  assert.equal(switched.tc.shifts,state.tc.shifts,'changing names preserves camera and dye');
  assert.equal(switched.tc.set,0);
  assert.notEqual(update(switched,{tc:''}).tc.shifts,state.tc.shifts);
  const reduced = inBasis(standard, tcGens(scene.base, 1), 1);
  assert.equal(solve(scene, reduced).token, token);
});

test('a missing, conflicting or impossible permutation never falls back to shifts', () => {
  const scene = surface('o'), swap = [0, 2, 1];
  for (const perms of [[], [swap], [swap, null], [swap, [0, 0, 1]], [swap, [1, 0, 2]], [swap, Array(3)]]) {
    assert.throws(() => solve(scene, { n: 3, generic: true, perms }), /permutation|No solution/);
  }
  assert.throws(() => solve(scene, { n: 3, generic: true, perms: [swap, swap], col: [1, 0] }), /either/);
  assert.equal(solve(scene, { n: 3, generic: true, perms: [swap, swap] }).token, 'p3.021.021');
});
