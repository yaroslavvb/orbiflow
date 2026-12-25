// The two colours of a shape under Plain (src/open-faces.js, src/open-shape.js, sideOf): teal wherever one looks at it while it is shut, whichever way its triangles lie round and however its sheet comes back to itself.
// (Thu 24 Dec 2026: with the scissors on the plate ∗2223 stood there in sand, and turned teal as the play began; and most of the band ∞× turned from teal to sand before anything had moved.)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeModel, parseSignature } from '../src/model.js';
import { createBodyFigure } from '../src/body-figure.js';
import { giveFigure } from '../src/printed-shapes.js';
import { standing } from '../src/gl3-printed.js';
import { axesOf, viewOf } from '../src/turn.js';
import { HOME_EYE } from '../src/round-plate.js';
import { whole } from '../src/in-steps.js';
import { facesOf } from '../src/open-faces.js';
import { openedOf, opening } from './_open-helpers.js';

const model = (name) => makeModel(parseSignature(name)), NOW = function* () {};
/** Of the places that the eye E sees of a mesh, its axes in the stage's world being A, how many say yes: word(triangle, does it show its front, the shares of its three corners). */
function seen({ pos, tri }, A, E, word, N = 48) {
  const n = pos.length / 3, q = new Float64Array(3 * n), deep = new Float64Array(N * N).fill(-Infinity), says = new Float64Array(N * N);
  for (let i = 0; i < n; i++) { const w = [0, 1, 2].map((j) => A.r[j] * pos[3 * i] + A.u[j] * pos[3 * i + 1] + A.e[j] * pos[3 * i + 2]); ['r', 'u', 'e'].forEach((k, j) => { q[3 * i + j] = E[k][0] * w[0] + E[k][1] * w[1] + E[k][2] * w[2]; }); }
  let far = 0; for (let i = 0; i < 3 * n; i++) if (i % 3 < 2) far = Math.max(far, Math.abs(q[i]));
  const at = (i) => [((q[3 * i] / far + 1) * N) / 2, ((q[3 * i + 1] / far + 1) * N) / 2, q[3 * i + 2]];
  for (let t = 0; t < tri.length; t += 3) {
    const [a, b, c] = [at(tri[t]), at(tri[t + 1]), at(tri[t + 2])], D = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    if (Math.abs(D) < 1e-12) continue;
    for (let y = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1]))); y <= Math.min(N - 1, Math.max(a[1], b[1], c[1])); y++) for (let x = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0]))); x <= Math.min(N - 1, Math.max(a[0], b[0], c[0])); x++) {
      const u = x + 0.5, w = y + 0.5, l = ((b[0] - u) * (c[1] - w) - (b[1] - w) * (c[0] - u)) / D, k = ((c[0] - u) * (a[1] - w) - (c[1] - w) * (a[0] - u)) / D, m = 1 - l - k;
      if (l < 0 || k < 0 || m < 0) continue;
      const z = l * a[2] + k * b[2] + m * c[2];
      if (z > deep[y * N + x]) { deep[y * N + x] = z; says[y * N + x] = word(t, D > 0, [l, k, m]); }
    }
  }
  let all = 0, yes = 0;
  deep.forEach((z, i) => { if (z > -Infinity) { all++; yes += says[i]; } });
  return yes / all;
}
const home = axesOf(viewOf(HOME_EYE.az, HOME_EYE.el));

test('the shape that the scissors cut shows its outside to the eye, a plate of mirrors as a ball does', () => {
  // (a ball with its mouths open shows a little of its inside)
  for (const [name, least] of [['*2223', 0.99], ['*22222', 0.99], ['*iiii', 0.99], ['2*ii', 0.99], ['*642', 0.99], ['4*3', 0.99], ['*|*|*', 0.99], ['3333', 0.99], ['oo', 0.99], ['xxx', 0.99], ['222f', 0.85], ['*2*', 0.8]]) {
    const m = model(name), figure = createBodyFigure(m);
    giveFigure(m, figure);
    const s = figure.record(m), teal = seen(s.mesh.at(1), standing(s), home, (t, front) => +(front === (s.side === 1)));
    assert.ok(teal > least, `${name}: ${teal.toFixed(3)} of what is seen is teal`);
  }
});

test('and it stays so as it begins to open: the outer faces of a surface with one side are told by looking at it', () => {
  const eyes = [[0, 0], [1.3, 0.4], [2.6, -0.3], [4, 0.2], [5.2, -0.5]].map(([a, e]) => axesOf(viewOf(a, e))), I = { r: [1, 0, 0], u: [0, 1, 0], e: [0, 0, 1] };
  for (const name of ['x', 'xx', 'xxx', 'ix', '*x', '23x', 'ox', '22*x']) {
    const { o } = opening(name), { faces, closed: pos, tri } = o;
    assert.equal(faces.length, pos.length);
    const teal = eyes.map((E) => seen({ pos, tri }, I, E, (t, front, l) => l.reduce((s, v, k) => s + v * faces[3 * tri[t + k] + (front ? 0 : 1)], 0)));
    assert.ok(Math.min(...teal) > 0.9, `${name}: ${teal.map((v) => v.toFixed(2))} of what is seen from five sides is teal`);
  }
  // (the band is outside on both its faces, and its tile shows the one that the closed band does: of a ball it shows the inside)
  assert.equal(opening('ix').o.outward, true);
  for (const name of ['x', 'xx', 'xxx']) assert.equal(opening(name).o.outward, false, name);
  // (a surface with two sides has them by its sheet, and nobody looks)
  assert.equal(openedOf('3333').o.faces, null);
});

test('of a closed shape one face of each triangle is seen from outside, and of a flat one both', () => {
  const { closed, tri } = opening('3333').o, { faces, front } = whole(facesOf(closed, tri, NOW));
  let one = 0;
  for (let i = 0; i < faces.length; i += 3) if (faces[i] < 0.1 && faces[i + 1] > 0.9) one++;
  assert.ok(one > 0.95 * (faces.length / 3) && !front, `${one} of ${faces.length / 3}`);
  const X = [], T = [], N = 30;
  for (let i = 0; i <= N; i++) for (let j = 0; j <= N; j++) { X.push(i / N - 0.5, j / N - 0.5, 0); if (i < N && j < N) { const a = i * (N + 1) + j; T.push(a, a + N + 1, a + 1, a + 1, a + N + 1, a + N + 2); } }
  const flat = whole(facesOf(Float64Array.from(X), T, NOW));
  assert.ok(flat.front && flat.faces.every((v, i) => (i % 3 === 2 ? v === 0 : v === 1)));
});
