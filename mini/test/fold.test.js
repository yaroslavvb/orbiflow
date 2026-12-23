// math.js, motions.js, copies.js and fold.js. The three spaces, their motions, and the
// way into the cell.
import test from 'node:test';
import assert from 'node:assert/strict';
import { fold, homeOf } from '../fold.js';
import {
  I3,
  ORIGIN,
  TAU,
  TIP,
  apply,
  compose,
  det,
  dot,
  flip,
  horo,
  mul,
  rotation,
  spaces,
} from '../math.js';
import { describeIso } from '../motions.js';
import { surface } from '../surface.js';
import { assign } from '../time-color.js';
import { close } from './kit.js';

test('a step along a horocycle keeps its ideal point, and the opposite step undoes it', () => {
  for (const t of [-3, -0.25, 0, 0.25, 3]) {
    close(apply(horo(t), TIP), TIP);
    close(mul(horo(t), horo(-t)), I3, t, 1e-12);
  }
});

test('a motion is known by what it leaves in place', () => {
  const { S, E, H } = spaces;
  const level = S.reflect(ORIGIN);
  for (const [G, matrix, type, order, size] of [
    [S, S.rotate(S.polar(1, 2), (2 * TAU) / 5), 'turn', 5],
    [S, mul(rotation(TAU / 3), level), 'roto', 6],
    [S, mul(rotation(TAU / 4), level), 'roto', 4],
    [S, S.mirror(S.polar(1, 0), S.polar(1, 2)), 'mirror', 2],
    [E, E.rotate([3, 1, 1], -TAU / 6), 'turn', 6],
    [E, E.slide(1.5, 2), 'slide', undefined, 1.5],
    [E, compose(E.slide(2, 1), E.slide(0.7), flip(1, -1), E.slide(-2, 1)), 'glide', undefined],
    [E, E.reflect([0.6, 0.8, 2]), 'mirror', 2],
    [H, H.rotate(H.polar(2, 1), TAU / 7), 'turn', 7],
    [H, compose(H.slide(2, 1), H.slide(1.2), H.slide(-2, 1)), 'slide', undefined, 1.2],
    [H, mul(H.slide(0.9), flip(1, -1)), 'glide', undefined, 0.9],
    [H, horo(0.4), 'limit'],
    [H, H.mirror(H.polar(1, 0), H.polar(1, 2)), 'mirror', 2],
  ]) {
    const what = describeIso(G, matrix);
    assert.deepEqual([what.type, what.order], [type, order]);
    if (size) close(what.length, size, type);
    // The center stays, or turns over with a rotoreflection. So does the axis.
    if (what.center) close(apply(matrix, what.center).map(Math.abs), what.center.map(Math.abs), type);
  }
  // Halfway between two opposite points of a sphere is a quarter turn from both.
  const [p, q] = [S.polar(0.7, 1), S.polar(0.7 + Math.PI, 1)];
  close([S.dist(p, S.mix(p, q, 0.5)), S.dist(q, S.mix(p, q, 0.5))], [TAU / 4, TAU / 4]);
});

test('a point comes home from all round a corner of the highest order', () => {
  const scene = surface('*2.3.99');
  const { G, places, walls } = scene;
  const { frame } = places.find((p) => p.order === 99);
  for (let i = 0; i < 720; i++) {
    const p = apply(homeOf(scene, mul(frame, G.slide(0.1, (i * TAU) / 720))), G.origin);
    assert.ok(Math.max(...walls.map((w) => dot(w.normal, p))) < 1e-6, i / 2 + '°');
  }
});

test('the camera crosses a wall as the shader does, with its shift, its delay and both signs', () => {
  for (const [sig, token] of [
    ['*642', 'c2.0.0.1_t2.0.0.1'],
    ['*532', 'c2.1.1.1_t12.6.6.6'],
    ['o', 'c3.1.2_t4.r2.2'],
    ['**', 't6.0.0.1'],
  ]) {
    const scene = surface(sig);
    const { G, center, world } = scene;
    const tc = assign(scene, token);
    const { inward, shifts, walls } = scene.uniforms(tc);
    const copy = [0.17, -0.23, -1, 1];
    for (const [i, M] of inward.entries()) {
      const neighbor = mul(G.inverse(M), world);
      assert.ok(dot(walls.slice(3 * i, 3 * i + 3), apply(neighbor, G.origin)) > 0, sig);
      const [shift, delay, way, hand] = shifts.slice(4 * i, 4 * i + 4);
      // A wall that is a generator does what the assignment says of it.
      const [letter, ...rest] = scene.group.wallWords[i];
      const [inks, time, reverse] = [tc.col, tc.time, tc.rev].map((column) => column[letter - 1]);
      const action = [inks / tc.n, ((reverse ? 1 : -1) * time) / tc.m, reverse ? -1 : 1];
      if (letter > 0 && !rest.length) close([shift, delay, way], action, sig);
      assert.equal(hand, Math.sign(det(M)), sig);
      const home = fold(scene, tc, { matrix: neighbor, copy });
      close(apply(home.matrix, G.origin), center, sig);
      const [ink, clock, sign, side] = copy;
      close(home.copy, [(ink + shift) % 1, (clock * way + delay) % 1, sign * way, side * hand], sig);
    }
  }
});
