// The box of discs in the tutorial: one law for both kinds, and only the end at which each is tidy tells them apart.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { T } from '../stage/model.js';
import { solveParticles } from '../tutorial/particles.js';

const film = solveParticles(), { n, r, slices: S, x, alone, entropy } = film, N = 2 * n, M = 2 * N;
/** The nearest two centres of a picture, in radii. */
function nearest(p, shift = 0) {
  let least = Infinity;
  for (let i = 0; i < M; i += 2) for (let j = i + 2; j < M; j += 2) least = Math.min(least, Math.hypot(p[shift + i] - p[shift + j], p[shift + i + 1] - p[shift + j + 1]));
  return least / r;
}
const steps = Array.from({ length: S + 1 }, (_, s) => s);
/** The triangle of a kind at a slice: its columns from the flat side to the point, each as [x, how many]. */
function columns(kind, s) {
  const count = new Map();
  for (let i = M * s + kind * N, e = i + N; i < e; i += 2) { const k = x[i].toFixed(6); count.set(k, (count.get(k) ?? 0) + 1); }
  return [...count].map(([k, many]) => [+k, many]).sort((a, b) => b[1] - a[1]);
}

test('no two discs ever overlap, whatever their colour, and none leaves the box: also in the pictures between two slices', () => {
  const p = new Float64Array(M), parts = 9;
  for (let k = 0; k <= parts * S; k++) {
    film.at((k * T) / (parts * S), p);
    assert.ok(nearest(p) >= 2, `at ${k / parts} slices: ${nearest(p)}`);
    p.forEach((v, i) => assert.ok(Math.abs(v) <= film.half[i & 1] - r, `at ${k / parts} slices: ${v}`));
  }
});

test('the forward ones begin as ▶ on the left, the backward ones end as ◀ on the right', () => {
  const right = columns(0, 0), left = columns(1, S), rows = Array.from({ length: 12 }, (_, i) => 12 - i);
  assert.deepEqual(right.map(([, many]) => many), rows); assert.deepEqual(left.map(([, many]) => many), rows);
  assert.ok(right.every(([a], i) => a < 0 && (!i || a > right[i - 1][0]))); assert.ok(left.every(([a], i) => a > 0 && (!i || a < left[i - 1][0])));
  assert.ok(columns(0, S).length > 70 && columns(1, 0).length > 70, 'neither is in rows at its other end');
});

test('the entropy of the forward ones rises and that of the backward ones falls', () => {
  for (const [kind, first, last] of [[0, 0, S], [1, S, 0]]) {
    const e = entropy[kind], way = Math.sign(last - first);
    assert.ok(e[last] - e[first] > 0.3, `${e[first]} to ${e[last]}`);
    let most = 0;
    for (let s = first; s !== last + way; s += way) { most = Math.max(most, e[s]); assert.ok(e[s] > most - 0.03, `slice ${s}: ${e[s]} after ${most}`); }
  }
});

test('the winds alone would run the discs through each other, and both kinds bend as much to let the others by', () => {
  assert.ok(steps.filter((s) => nearest(alone, M * s) < 1).length > S / 2);
  const aside = [0, 1].map((kind) => Math.sqrt(steps.reduce((sum, s) => { for (let i = M * s + kind * N, e = i + N; i < e; i++) sum += (x[i] - alone[i]) ** 2; return sum; }, 0) / n / (S + 1)) / r);
  assert.ok(aside[0] > 0.5 && aside[1] > 0.5 && Math.abs(aside[0] - aside[1]) < 0.25, aside.join(' '));
});

test('with the winds of the two kinds changed over, the film is nearly the same one seen in a mirror and played backward', () => {
  const other = solveParticles({ seeds: [110, 10] });
  for (let s = 0; s <= S; s++) for (let i = 0; i < M; i++) { // its winds are so to the last digit
    assert.equal(other.alone[M * (S - s) + ((i + N) % M)], (i & 1 ? 1 : -1) * alone[M * s + i]);
  }
  let sum = 0;
  for (let s = 0; s <= S; s++) for (let i = 0; i < M; i++) sum += (other.x[M * (S - s) + ((i + N) % M)] - (i & 1 ? 1 : -1) * x[M * s + i]) ** 2;
  const far = Math.sqrt(sum / (2 * n) / (S + 1)) / r;
  assert.ok(far < 0.5, `${far} radii`); // not to the last digit, for the pairs are parted one after another
});

test('it is the same film every time, and in every browser: it is made with nothing that one may round otherwise', () => {
  assert.deepEqual(solveParticles().x, x);
  const solver = readFileSync(new URL('../tutorial/particles.js', import.meta.url), 'utf8').split('const entropy =')[0].replace(/\/\*[^]*?\*\/|\/\/.*/g, '');
  assert.match(solver, /Math\.imul/); assert.doesNotMatch(solver, /Math\.(?!sqrt|min|max|abs|sign|imul)|\*\*/);
});
