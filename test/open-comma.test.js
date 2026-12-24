// open-comma.test.js — the motif of a surface that wears no print, on its open tile (src/open-comma.js): where it lies, and that it lies inside.

import test from 'node:test';
import assert from 'node:assert/strict';
import { COMMA_GLSL, HEAD, HELD, SWEEP, commaIn, commaSought, roomAt } from '../src/open-comma.js';
import { makeModel, parseSignature } from '../src/model.js';
import { placesOf } from '../src/skin-sheet.js';
import { makeOpen, openOf } from '../src/open-unfold.js';
import { whole } from '../src/in-steps.js';

const near = (a, b, e, says) => assert.ok(Math.abs(a - b) <= e, `${says}: ${a}, and not ${b}`);
/** Points all round the comma, in its own frame: its head, and both sides of its tail as commaAt has them. */
const OUTLINE = [
  ...Array.from({ length: 40 }, (_, i) => [1 + HEAD * Math.cos((i * Math.PI) / 20), 0.9 * HEAD * Math.sin((i * Math.PI) / 20)]),
  ...Array.from({ length: 41 }, (_, i) => i / 40).flatMap((u) => [-1, 1].map((side) => { const r = 1 - 0.08 * u + side * HEAD * (1 - u) ** 1.25; return [r * Math.cos(SWEEP * u), r * Math.sin(SWEEP * u)]; })),
];

test('the circle that it is laid out by holds all of the comma, and not much more', () => {
  const far = OUTLINE.map(([x, y]) => Math.hypot(x - HELD[0], y - HELD[1]));
  assert.ok(Math.max(...far) <= HELD[2] + 0.005, `the comma goes ${Math.max(...far)} out of a circle of ${HELD[2]}`);
  assert.ok(Math.max(...far) > 0.95 * HELD[2], 'the circle is larger than it need be');
  // (the card draws the same one)
  for (const word of [`vec2(${HELD[0]}, ${HELD[1]})`, `- ${HEAD};`, `${HEAD}*pow(1. - u, 1.25)`, `/${SWEEP.toFixed(1)}`]) assert.ok(COMMA_GLSL.includes(word), word);
});

test('how much room there is, and on which side of the outline', () => {
  const square = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  near(roomAt(square, [0, 0]), 1, 1e-12, 'in the middle'); near(roomAt(square, [0.75, 0.2]), 0.25, 1e-12, 'by a side'); near(roomAt(square, [2, 0]), -1, 1e-12, 'outside');
});

test('it lies in the middle of the largest circle that the tile has room for', () => {
  const middle = (ring, spots) => { const [x, y, k] = commaIn(ring, spots); return [x, y, HELD[2] / k]; };
  const square = [[-1, -1], [1, -1], [1, 1], [-1, 1]], [x, y, r] = middle(square, [[0.6, 0.5], [-0.7, 0.1]]);
  near(x, 0, 0.02, 'square, x'); near(y, 0, 0.02, 'square, y'); assert.ok(r > 0.6 && r < 1, `square, radius ${r}`);
  // (3, 4, 5: a circle of 1 about (1, 1))
  const [u, v] = middle([[0, 0], [4, 0], [0, 3]], [[2, 0.5]]);
  near(u, 1, 0.03, 'triangle, x'); near(v, 1, 0.03, 'triangle, y');
  // an L has its middle outside, and its comma inside
  const ell = [[0, 0], [3, 0], [3, 1], [1, 1], [1, 3], [0, 3]], [a, b] = middle(ell, [[2.5, 0.5], [0.4, 2.5], [1.9, 1.9]]);
  assert.ok(roomAt(ell, [a, b]) > 0.4, 'inside the L');
  assert.equal(commaIn(square, [[3, 3]]), null, 'no place inside: no comma');
  // (in steps, as an opening is made: a rest for every place that is asked, and the same comma)
  const spots = Array.from({ length: 200 }, (_, i) => [3 * ((i * 0.618) % 1), 3 * ((i * 0.414) % 1)]), steps = commaSought(ell, spots, 0, function* () { yield; });
  let n = 0, got; for (;;) { const s = steps.next(); if (s.done) { got = s.value; break; } n++; }
  assert.ok(n > spots.length, `${n} steps`); assert.deepEqual(got, commaIn(ell, spots));
});

test('on the open tile of a surface of every kind it lies on the sheet, all of it', () => {
  for (const name of ['532', 'x', '3*2', '*532', '632', '22x', '4*2', '*442', '237', '*642', '4*3', '*23i']) {
    const model = makeModel(parseSignature(name));
    whole(placesOf(model)); whole(makeOpen(model, 1));
    const { comma, uv, tri } = openOf(model, 1);
    assert.ok(comma, `${name} has room for one`);
    const [x, y, k] = comma, at = OUTLINE.map(([p, q]) => [x + (p - HELD[0]) / k, y + (q - HELD[1]) / k]);
    const on = ([p, q]) => { for (let i = 0; i < tri.length; i += 3) { const [a, b, c] = [0, 1, 2].map((j) => 2 * tri[i + j]), side = (m, n) => (uv[n] - uv[m]) * (q - uv[m + 1]) - (uv[n + 1] - uv[m + 1]) * (p - uv[m]), s = [side(a, b), side(b, c), side(c, a)]; if (s.every((v) => v >= -1e-12) || s.every((v) => v <= 1e-12)) return true; } return false; };
    assert.ok(at.every(on), `${name}: ${at.filter((p) => !on(p)).length} of ${at.length} points of it are off the sheet`);
  }
});
