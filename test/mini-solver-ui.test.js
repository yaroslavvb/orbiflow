import test from 'node:test';
import assert from 'node:assert/strict';
import { catalog } from '../mini/catalog.js';
import { dot, near } from '../mini/math.js';
import marks from '../mini/render/marks.js';
import { surface } from '../mini/surface.js';
import { inBasis, solve } from '../mini/time-color.js';
import { apply, colorAt, compose, kernel, rebase } from '../mini/fold.js';
import { decode, encode, update } from '../mini/viewer/state.js';
import { valDir, valMul, valTime } from '../src/tc-group.js';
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
  const standard = solve(scene, inBasis(tc, scene.generators, 0));
  assert.deepEqual(standard.walls, tc.walls);
  const state = update({},decode('#k=*2223&tc='+token),[{id:'jets'}]);
  const switched = update(state,{tc:standard.token});
  assert.equal(switched.tc.shifts,state.tc.shifts,'changing names preserves camera and dye');
  assert.equal(switched.tc.set,0);
  assert.notEqual(update(switched,{tc:''}).tc.shifts,state.tc.shifts);
  const reduced = inBasis(standard, scene.group.sets[1].gens, 1);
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

test('a wall has the number of its generator on the picture, and so has a copy of it', () => {
  const signs = sig => marks.setup(surface(sig)).numbers;
  // In 4*2 the turn takes one mirror to the other. In 632 the half turn is a product.
  assert.deepEqual(signs('4*2').toSorted(),[1,1,2,2]);
  assert.deepEqual(new Set(signs('632')),new Set([1,2,-1]));
  // One motion of 2222 is a product of three turns, and two walls are slides.
  assert.deepEqual(signs('2222').toSorted(),[-1,0,0,1,2,3]);
  for (const sig of catalog) {
    const scene = surface(sig), { numbers, centers } = marks.setup(scene);
    scene.walls.forEach(({ what, normal, outward },i) => {
      const [x,y,z,order] = centers.slice(4*i,4*i+4), generator = scene.generators[numbers[i]-1];
      if (generator) assert.deepEqual([generator.what.type,generator.what.order],[what.type,what.order],sig);
      assert.equal(order>0,what.type==='turn',sig);
      if (!order) return assert.ok(what.type!=='mirror' || numbers[i],sig);
      // The turn has its mark on its wall, at the point that it keeps.
      const point = [x,y,z];
      assert.ok(Math.abs(dot(normal,point))<1e-5 && near(apply(outward,point),point),sig);
    });
  }
});
