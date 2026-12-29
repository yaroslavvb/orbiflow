// math.js, motions.js, copies.js and fold.js. The three spaces, their motions, and the
// way into the cell.
import test from 'node:test';
import assert from 'node:assert/strict';
import { fold, homeOf, unshifted } from '../fold.js';
import {
  I3,
  ORIGIN,
  TAU,
  TIP,
  apply,
  compose,
  dot,
  flip,
  horo,
  minus,
  mul,
  placeOf,
  rotation,
  spaces,
  sum,
  times,
} from '../math.js';
import { describeIso } from '../motions.js';
import { surface } from '../surface.js';
import { assign } from '../time-color.js';
import { functionsOf } from './glsl.js';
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

test('the four numbers of a motion move a point as its matrix does', () => {
  const product = ([a, b], [c, d]) => [a * c - b * d, a * d + b * c];
  const bar = ([a, b]) => [a, -b];
  const disc = ([x, y, z]) => [x / (1 + z), y / (1 + z)];
  for (const G of Object.values(spaces)) {
    const p = G.polar(0.8, 1);
    const turnedOver = mul(G.slide(0.9, 1), flip(1, -1));
    // Half a turn round a place on the equator takes the pole of a sphere to the far one.
    const beyond = G.kind === 'S' ? [2, 3, 3.1].map((r) => G.rotate(G.polar(TAU / 4, 1), r)) : [];
    const across = G.kind === 'S' ? [G.slide(TAU / 2, 1), G.rotate([0, 1, 0], TAU / 2)] : [];
    for (const M of [I3, G.slide(1.3, 2), G.rotate(G.polar(1, 2), 4), turnedOver, ...beyond, ...across]) {
      const m = G.spinor(M);
      const [a, b] = [m.slice(0, 2), m.slice(2)];
      const w = G.hand(M) < 0 ? bar(disc(p)) : disc(p);
      const above = sum(product(a, w), b);
      const below = minus(bar(a), times(G.curvature, product(bar(b), w)));
      close(product(disc(apply(M, p)), below), above, G.kind);
      close(dot([...a, 0], [...a, 0]) + G.curvature * dot([...b, 0], [...b, 0]), 1, G.kind);
    }
  }
});

test('a point comes home from all round a corner of the highest order', () => {
  const scene = surface('*2.3.99');
  const { G, places, walls } = scene;
  const { frame } = places.find((p) => p.order === 99);
  for (let i = 0; i < 720; i++) {
    const p = placeOf(homeOf(scene, mul(frame, G.slide(0.1, (i * TAU) / 720))));
    assert.ok(Math.max(...walls.map((w) => dot(w.normal, p))) < 1e-6, i / 2 + '°');
  }
});

// So the full app, which has every link on the first copy, opens the inks and the clock that are here.
test('a view told from a tile of the first copy comes home with the copy that it has', () => {
  for (const [sig, token] of [
    ['*642', 'c2.0.0.1_t2.0.0.r1'],
    ['o', 'c5.3.1_t3.0.1'],
    ['*532', 't2.1.1.1'],
    ['3333', 'c3.1.1.1'],
    ['ii', 't3.1'],
  ]) {
    const scene = surface(sig);
    const { G, figure, radius, opening } = scene;
    const tc = assign(scene, token);
    let pose = fold(scene, tc, { matrix: opening });
    for (let i = 0; i < 12; i++) {
      pose = fold(scene, tc, { ...pose, matrix: mul(pose.matrix, G.slide(0.9 * radius, figure ? 0 : i)) });
      const home = fold(scene, tc, { matrix: unshifted(scene, tc, pose) });
      close(home.matrix, pose.matrix, `${sig} ${i}`, 1e-6);
      const [ink, delay, ...signs] = minus(home.copy, pose.copy);
      close([ink - Math.round(ink), delay - Math.round(delay), ...signs], [0, 0, 0, 0], `${sig} ${i}`, 1e-6);
    }
  }
});

test('a shader folds a frame as the camera does, with the shift, the delay and both signs of its copy', () => {
  for (const [sig, token] of [
    ['*642', 'c2.0.0.1_t2.0.0.1'],
    ['*532', 'c2.1.1.1_t12.6.6.6'],
    ['o', 'c3.1.2_t4.r2.2'],
    ['**', 't6.0.0.1'],
    ['22x', 't2.r0.0'],
  ]) {
    const scene = surface(sig);
    const { G, world } = scene;
    const tc = assign(scene, token);
    const shader = functionsOf(scene.glsl, scene.uniforms(tc));
    const start = [0.17, -0.23, -1, 1];
    for (let i = 0; i < 60; i++) {
      const matrix = mul(world, G.slide(0.07 * i, 2.4 * i));
      const [frame, copy] = [{ v: G.spinor(matrix) }, { v: start }];
      close(shader.placeOf(frame.v), placeOf(matrix), sig);
      shader.fold(frame, copy);
      const home = fold(scene, tc, { matrix, copy: start });
      close(shader.placeOf(frame.v), placeOf(home.matrix), sig, 1e-6);
      const off = copy.v.map((x, k) =>
        k < 2 ? x - home.copy[k] - Math.round(x - home.copy[k]) : x - home.copy[k],
      );
      close(off, [0, 0, 0, 0], sig);
    }
    // A wall that is a generator does what the assignment says of it.
    for (const [i, [letter, ...rest]] of scene.walls.map((w) => w.word).entries()) {
      if (rest.length || letter < 0) continue;
      const [inks, time, reverse] = [tc.col, tc.time, tc.rev].map((column) => column[letter - 1]);
      const action = [inks / tc.n, ((reverse ? 1 : -1) * time) / tc.m, reverse ? -1 : 1];
      close(tc.shifts[i].slice(0, 3), action, sig);
    }
  }
});
