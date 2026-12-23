// The motions of flow.js: against the matrices and the spinors of mini, and against themselves.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { minus, mul, rotation, spaces } from '../../mini/math.js';
import { after, carry, exp, goes, joined, log, matrixOf, move, past, speedAt, still, undo, wayOf } from '../flow.js';
import { motion, steady, wheel } from '../motion.js';
import { surface } from '../../mini/surface.js';
import { assign } from '../../mini/time-color.js';

const kinds = [['E', 0], ['H', -1]];
// The same numbers at every run.
let seed = 7;
const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
const generator = () => [random(), random(), random()];
const close = (a, b, error = 1e-9) => assert.ok(Math.max(...minus(a, b).map(Math.abs)) < error, `${a} is not ${b}`);

test('two motions one after the other are their product, as matrices and as spinors', () => {
  for (const [kind, k] of kinds)
    for (let i = 0; i < 100; i++) {
      const [m, n] = [exp(k, generator()), exp(k, generator())];
      const both = after(k, m, n);
      close(mul(matrixOf(k, m), matrixOf(k, n)), matrixOf(k, both));
      close(matrixOf(k, spaces[kind].spinor(matrixOf(k, m))), matrixOf(k, m));
      const w = [0.4 * random(), 0.4 * random()];
      close(move(k, m, move(k, n, w)), move(k, both, w));
      close(move(k, undo(m), move(k, m, w)), w);
    }
});

test('a generator gives back the motion it came from, and half of it twice is all of it', () => {
  for (const [, k] of kinds)
    for (let i = 0; i < 100; i++) {
      const X = generator();
      const [m, half] = [exp(k, X), exp(k, X, 0.5)];
      const w = [0.3, -0.5];
      close(move(k, exp(k, log(k, m)), w), move(k, m, w));
      close(move(k, half, move(k, half, w)), move(k, m, w));
    }
  close(log(0, still), [0, 0, 0]);
});

test('the dot of a slide goes the way and as fast as it is told, and that of a wheel too', () => {
  for (const [, k] of kinds) {
    const look = { rim: 300, unit: 420 };
    for (const angle of [0, 60, 143]) {
      const X = steady({ kind: 'slide', speed: 6, angle }, look);
      const [x, y] = move(k, exp(k, X), [0, 0]);
      close([(Math.atan2(y, x) * 180) / Math.PI, 0], [angle, 0]);
      close([Math.hypot(...speedAt(k, X, [0, 0])) * look.unit, 0], [6, 0]);
    }
    const top = [0, (wheel * look.rim) / look.unit];
    const clockwise = steady({ kind: 'spin', speed: 6, angle: 0 }, look);
    close(speedAt(k, clockwise, top).map((x) => x * look.unit), [6, 0]);
    const back = steady({ kind: 'spin', speed: 6, angle: 180 }, look);
    close(speedAt(k, back, top).map((x) => x * look.unit), [-6, 0]);
  }
});

test('a side takes up every motion since its last picture, and the eye of mini goes along', () => {
  for (const sig of ['*632', '*642']) {
    const scene = surface(sig);
    const tc = assign(scene, '');
    const k = scene.G.curvature;
    const go = motion(2);
    go.stand(scene, tc, scene.opening);
    const X = [0, 0.004, 0.002];
    const got = [];
    for (let i = 1; i <= 6; i++) {
      go.go(exp(k, X));
      got[0] = go.take(0);
      if (i % 2 === 0) got[1] = go.take(1);
    }
    close(got[0].now, X);
    close(got[1].now, X.map((x) => 2 * x));
    close(got[1].before, X.map((x) => 2 * x));
  }
});

test('a camera that has gone on shows the pattern where the motion took it', () => {
  // Without walls in between: a short way from the opening of a large cell.
  const scene = surface('o');
  const tc = assign(scene, '');
  const go = motion(1);
  go.stand(scene, tc, scene.opening);
  const was = go.pose().matrix;
  const way = exp(0, [0.01, 0.02, -0.01]);
  go.go(way);
  close(mul(go.pose().matrix, matrixOf(0, way)), was);
  close(matrixOf(0, [Math.cos(0.2), Math.sin(0.2), 0, 0]), rotation(0.4));
});

test('a flow past an eye that does not move is the motion itself', () => {
  for (const k of [0, -1])
    for (const X of [[0.3, 0, 0], [0, 0.4, 0.2], [0.2, 0.3, -0.1], [0.5, 0, 0.01]]) // prettier-ignore
      for (const t of [-0.5, 0.3, 1, 2])
        for (const w of [[0, 0], [0.3, -0.2], [-0.6, 0.5]]) // prettier-ignore
          close(goes(wayOf(past(k, X), t), w), move(k, exp(k, X, t), w), 1e-7);
});

test('two ways joined are one after the other', () => {
  const [one, two] = [wayOf(past(-1, [0.2, 0.3, -0.1], [0.05, 0.1]), 0.7), wayOf(past(-1, [0, 0.1, 0.4]), -0.4)];
  close(goes(joined(one, two), [0.3, -0.2]), goes(one, goes(two, [0.3, -0.2])));
});

test('past an eye that rides on it a turn is a turn about that eye, and a slide is still', () => {
  const X = [0.2, 0, 0];
  const eye = [0.3, 0.1];
  const flow = past(0, X, speedAt(0, X, eye));
  close(goes(wayOf(flow, 1.7), eye), eye);
  // On the plane w' = eye + rotation(2 · 0.2 t)(w − eye).
  const [c, s] = [Math.cos(0.4), Math.sin(0.4)];
  const [x, y] = [0.5 - eye[0], -0.4 - eye[1]];
  close(goes(wayOf(flow), [0.5, -0.4]), [eye[0] + c * x - s * y, eye[1] + s * x + c * y], 1e-9);
  const slide = [0, 0.4, 0.1];
  close(goes(wayOf(past(0, slide, speedAt(0, slide, eye)), 2), [0.2, 0.9]), [0.2, 0.9]);
});

test('the speed at a point is what a short step makes of it', () => {
  for (const k of [0, -1]) {
    const X = [0.3, 0.2, -0.4];
    const w = [0.3, 0.5];
    const [x, y] = move(k, exp(k, X, 1e-6), w);
    close(speedAt(k, X, w), [(x - w[0]) / 1e-6, (y - w[1]) / 1e-6], 1e-5);
  }
});

test('a carry goes from one point to the other, on the disc along a straight line', () => {
  for (const k of [0, -1]) {
    const [p, q] = [[0.4, -0.3], [-0.2, 0.6]]; // prettier-ignore
    const way = carry(k, p, q);
    close(move(k, way, p), q);
    const half = exp(k, log(k, way), 0.5); // and its half comes to the middle
    const middle = move(k, half, p);
    close(move(k, carry(k, p, middle), p), middle);
  }
});
