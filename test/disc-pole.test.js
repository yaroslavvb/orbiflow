// disc-pole.test.js — the two round pictures of the hyperbolic plane that a surface unfolds into (src/disc-pole.js): Poincaré's and Klein's as one picture with a number.

import test from 'node:test';
import assert from 'node:assert/strict';
import { POLE_GLSL, poincareOf, poleOf, seenAt, seenFar } from '../src/disc-pole.js';
import { PLANES } from '../src/three-planes.js';

const near = (a, b, e, says) => assert.ok(Math.abs(a - b) <= e, `${says}: ${a}, and not ${b}`);
const placeAt = (d, a) => [Math.sinh(d) * Math.cos(a), Math.sinh(d) * Math.sin(a), Math.cosh(d)];
const FAR = [0, 0.01, 0.4, 1, 2.3, 4.8], ROUND = [0, 1.1, 2.7, 4, 5.9], POLES = [0, 0.2, 0.5, 0.85, 1];

test('with 1 a place stands as in Poincaré’s disc, and with 0 as in Klein’s, where a line is straight', () => {
  assert.equal(poleOf('klein'), 0);
  for (const chart of ['disc', 'uhp', 'band', 'log', 'equi', 'plane', 'globe', '']) assert.equal(poleOf(chart), 1, chart);
  for (const d of FAR) for (const a of ROUND) {
    const p = placeAt(d, a), [x, y] = seenAt(p, 1), [u, v] = PLANES[1].flat(p), [k, l] = seenAt(p, 0);
    near(x, u, 1e-12, 'Poincaré x'); near(y, v, 1e-12, 'Poincaré y'); near(k, p[0] / p[2], 1e-12, 'Klein x'); near(l, p[1] / p[2], 1e-12, 'Klein y');
  }
  // three places of one line of the plane: the middle of two far ones lies on the chord between them
  const a = placeAt(1.7, 0.3), b = placeAt(2.1, 2.2), c = a.map((v, i) => v + b[i]), n = Math.sqrt(c[2] * c[2] - c[0] * c[0] - c[1] * c[1]), m = c.map((v) => v / n);
  const [A, B, M] = [a, b, m].map((p) => seenAt(p, 0));
  near((B[0] - A[0]) * (M[1] - A[1]) - (B[1] - A[1]) * (M[0] - A[0]), 0, 1e-12, 'off the chord');
});

test('how far out a place stands goes by its way from the middle, whichever disc it is', () => {
  for (const w of POLES) for (const d of FAR) {
    const [x, y] = seenAt(placeAt(d, 1.3), w);
    near(Math.hypot(x, y), seenFar(d, w), 1e-12, `pole ${w}, ${d} away`);
    assert.ok(seenFar(d, w) < 1 || d === 0, 'inside the rim');
  }
  near(seenFar(2, 1), Math.tanh(1), 1e-12, 'Poincaré'); near(seenFar(2, 0), Math.tanh(2), 1e-12, 'Klein');
});

test('and back: the place of Poincaré’s disc that stands there', () => {
  for (const w of POLES) for (const d of FAR) for (const a of ROUND) {
    const p = placeAt(d, a), [x, y] = seenAt(p, w), [u, v] = PLANES[1].flat(p), back = poincareOf(x, y, w);
    near(back[0], u, 2e-9, `pole ${w}, ${d} away, x`); near(back[1], v, 2e-9, `pole ${w}, ${d} away, y`);
  }
  // (with 1 nothing is done to it, and beyond the rim nothing breaks)
  assert.deepEqual(poincareOf(0.3, -0.2, 1), [0.3, -0.2]);
  for (const w of POLES) assert.ok(poincareOf(1.02, 0.4, w).every(Number.isFinite), `beyond the rim, pole ${w}`);
});

test('the card is told the same: with 1 a place is given back as it came, and else by the formula of poincareOf', () => {
  assert.match(POLE_GLSL, /if \(pole == 1\.\) return p;/);
  assert.match(POLE_GLSL, /return p\*\(pole \+ d\)\/\(d\*\(1\. \+ d\) \+ s\*pole\*\(1\. - pole\)\);/);
  assert.match(POLE_GLSL, /return q\.xy\/\(q\.z \+ pole\*len\);/);
});
