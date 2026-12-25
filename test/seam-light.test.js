// How the seams of a surface with one side are lit (src/seam-light.js): his note of Wed 23 Dec 2026, 12:50, "weird triangular teeth artifacts around the seam" of ∗×.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeModel, parseSignature } from '../src/model.js';
import { computeSeamNormals } from '../src/double-mesh.js';
import { oneSided, sidesOf } from '../src/seam-light.js';
import { wornShape } from '../src/skin-sheet.js';
import { shapeOf } from './_open-helpers.js';

const modelOf = (name) => makeModel(parseSignature(name));
/** A sheet of squares, each in two triangles: `at(i, j)` says where a point stands. */
function sheetOf(N, M, at, pos = [], tri = []) {
  const from = pos.length / 3;
  for (let j = 0; j < M; j++) for (let i = 0; i < N; i++) pos.push(...at(i, j));
  for (let j = 0; j + 1 < M; j++) for (let i = 0; i + 1 < N; i++) { const a = from + j * N + i; tri.push(a, a + 1, a + N, a + 1, a + N + 1, a + N); }
  return { pos, tri };
}
/** Each point's normal against the sum of its own triangles' (1: along it), the way that most of them have. (A normal is as long as there is of its point left to see: open-shape.js) */
function litBy({ pos, norm, tri }) {
  const own = new Float64Array(pos.length), size = Math.max(...pos.map(Math.abs));
  for (let t = 0; t < tri.length; t += 3) {
    const [a, b, c] = [3 * tri[t], 3 * tri[t + 1], 3 * tri[t + 2]], [x, y, z] = [0, 1, 2].map((k) => pos[b + k] - pos[a + k]), [u, v, w] = [0, 1, 2].map((k) => pos[c + k] - pos[a + k]), n = [y * w - z * v, z * u - x * w, x * v - y * u];
    for (const i of [a, b, c]) for (let k = 0; k < 3; k++) own[i + k] += n[k];
  }
  const by = Array.from({ length: pos.length / 3 }, (_, i) => { const at = 3 * i, l = Math.hypot(own[at], own[at + 1], own[at + 2]) * Math.hypot(norm[at], norm[at + 1], norm[at + 2]); return l > 1e-9 * size * size ? (own[at] * norm[at] + own[at + 1] * norm[at + 1] + own[at + 2] * norm[at + 2]) / l : 1; }), way = Math.sign(by.reduce((s, v) => s + Math.sign(v), 0)) || 1;
  return by.map((v) => v * way);
}

test('a band that comes back to its beginning with its other side out is lit as one there, each end on its own side', () => {
  const N = 41, at = (i, j) => { const a = (2 * Math.PI * (i % (N - 1))) / (N - 1), turned = i === N - 1, s = ((turned ? 4 - j : j) - 2) / 4; return [(1 + s * Math.cos(a / 2)) * Math.cos(a), (1 + s * Math.cos(a / 2)) * Math.sin(a), s * Math.sin(a / 2)]; };
  const { pos, tri } = sheetOf(N, 5, at), { seams, signs } = sidesOf(pos, tri), norm = new Float32Array(pos.length);
  assert.equal(seams.length, 5);
  assert.deepEqual(signs, Array(5).fill([1, -1]));
  computeSeamNormals({ pos, tri, norm }, seams, signs);
  assert.ok(Math.min(...litBy({ pos, norm, tri })) > 0.98);
  computeSeamNormals({ pos, tri, norm }, seams);
  assert.ok(Math.min(...litBy({ pos, norm, tri })) < 0.5, 'and added up the two ends undo each other');
});

test('where two sheets go through each other along a cut each of the four sides belongs to the one across, and is lit by it alone', () => {
  const lean = 0.7, { pos, tri } = sheetOf(5, 4, (i, j) => [i - 4, j, 0]);
  sheetOf(5, 4, (i, j) => [i, j, 0], pos, tri);
  sheetOf(5, 4, (i, j) => [(i - 4) * Math.cos(lean), j, (i - 4) * Math.sin(lean)], pos, tri);
  sheetOf(5, 4, (i, j) => [i * Math.cos(lean), j, i * Math.sin(lean)], pos, tri);
  const { seams, signs } = sidesOf(pos, tri), norm = new Float32Array(pos.length);
  assert.equal(seams.length, 8);
  assert.ok(seams.every((group, k) => group.length === 2 && signs[k].every((s) => s === 1)));
  computeSeamNormals({ pos, tri, norm }, seams, signs);
  assert.ok(Math.min(...litBy({ pos, norm, tri })) > 0.999);
});

test('a surface has one side alone where it has a cross-cap, whatever its geometry', () => {
  for (const name of ['x', '3x', '*x', 'xx', '22x', 'ix', 'xxx', '2*x', 'oxx']) assert.ok(oneSided(modelOf(name)), name);
  for (const name of ['532', '3*2', 'o', '**', '4*2', '22i', 'oo', '*642', 'o*642', 'of']) assert.ok(!oneSided(modelOf(name)), name);
});

test('on every surface with a cross-cap the closed figure has no row of teeth along a seam, nor the sheet that opens from it', () => {
  // (at the very tip of a cross-cap its two halves fold back on each other: a few points there have no way out to be lit by)
  for (const name of ['*x', 'ix', 'xx', '22x', 'x', '3x', 'xxx', '2*x', 'o*x']) {
    const model = modelOf(name);
    for (const [what, mesh] of [['closed', wornShape(model).mesh.at(1)], ['as it opens', shapeOf(model).mesh.at(1)], ['a little open', shapeOf(model).mesh.at(0.98)]]) {
      const by = litBy(mesh), wrong = by.filter((v) => v < 0.5).length;
      assert.ok(wrong <= 20, `${name}, ${what}: ${wrong} of ${by.length} points are lit against their own triangles`);
    }
  }
});
