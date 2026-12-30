// The box of balls in the tutorial: they fly straight and collide, by one law for both colours, and the start does the rest.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { T } from '../stage/model.js';
import { run } from '../tutorial/bounce.js';
import { build, start } from '../lab/bounce-search.mjs';
import { NUDGE, START, solveParticles } from '../tutorial/particles.js';

const film = solveParticles(), { n, r, half, paths, knocks, entropy, slices: S } = film, N = 2 * n;
const near = (a, b, by, what) => assert.ok(Math.abs(a - b) <= by, `${what}: ${a} and ${b}`);
/** How ball i flies on the stretch k of its way. */
const speed = (i, k) => { const [a, x, y] = paths[i][k], [b, u, v] = paths[i][k + 1]; return [(u - x) / (b - a), (v - y) / (b - a)]; };
/** Which stretch ends at the moment t. */
const before = (i, t) => paths[i].findIndex((p) => p[0] === t) - 1;

test('no two balls ever overlap and none is in a wall: at every moment, for between two turns the nearest they come is worked out', () => {
  const moments = [...new Set(paths.flat().map(([t]) => t))].sort((a, b) => a - b);
  for (let k = 1; k < moments.length; k++) {
    const p = film.at(moments[k - 1]), q = film.at(moments[k]);
    p.forEach((v, i) => assert.ok(Math.abs(v) <= half[i & 1] - r + 1e-12));
    for (let i = 0; i < N; i++) for (let j = 0; j < i; j++) {
      const x = p[2 * i] - p[2 * j], y = p[2 * i + 1] - p[2 * j + 1], u = q[2 * i] - q[2 * j] - x, v = q[2 * i + 1] - q[2 * j + 1] - y, f = Math.min(1, Math.max(0, -(x * u + y * v) / (u * u + v * v || 1)));
      assert.ok(Math.hypot(x + f * u, y + f * v) >= 2 * r - 1e-12, `${i} and ${j} after ${moments[k - 1]}`);
    }
  }
});

test('a ball turns only where it touches a wall or another ball', () => {
  let walls = 0, balls = 0;
  paths.forEach((path, i) => path.slice(1, -1).forEach(([t, x, y]) => {
    const all = film.at(t), wall = Math.min(half[0] - r - Math.abs(x), half[1] - r - Math.abs(y)) < 1e-12;
    const touches = Array.from({ length: N }, (_, j) => j).filter((j) => j !== i && Math.abs(Math.hypot(x - all[2 * j], y - all[2 * j + 1]) - 2 * r) < 1e-12);
    assert.ok(wall || touches.length === 1, `ball ${i} at ${t}`);
    if (touches.length) balls++; else walls++;
  }));
  assert.equal(balls, 2 * knocks.length); assert.ok(walls > 20);
});

test('each knock is that of two equal hard balls: what both carry is kept, no energy is lost, and the push is along the line between them', () => {
  for (const [t, , , i, j] of knocks) {
    const a = speed(i, before(i, t)), b = speed(j, before(j, t)), c = speed(i, before(i, t) + 1), d = speed(j, before(j, t) + 1), at = film.at(t), nx = at[2 * i] - at[2 * j], ny = at[2 * i + 1] - at[2 * j + 1];
    for (const k of [0, 1]) near(a[k] + b[k], c[k] + d[k], 1e-9, 'momentum');
    near(Math.hypot(...a) ** 2 + Math.hypot(...b) ** 2, Math.hypot(...c) ** 2 + Math.hypot(...d) ** 2, 1e-9, 'energy');
    near((c[0] - a[0]) * ny, (c[1] - a[1]) * nx, 1e-9, 'the way of the push');
    assert.ok((c[0] - a[0]) * nx + (c[1] - a[1]) * ny > 0, 'they push, and do not pull');
  }
});

test('the red balls begin as ▶ on the left, the blue ones end as ◀ on the right, and neither is in a triangle at its other end', () => {
  const a = film.at(0), b = film.at(T), rows = (p, o) => { const count = {}; for (let i = o; i < o + 2 * n; i += 2) { const x = p[i].toFixed(6); count[x] = (count[x] ?? 0) + 1; } return Object.entries(count).sort((p, q) => q[1] - p[1]); };
  const red = rows(a, 0), blue = rows(b, 2 * n);
  assert.deepEqual(red.map(([, k]) => k), [4, 3, 2, 1]); assert.deepEqual(blue.map(([, k]) => k), [4, 3, 2, 1]);
  assert.ok(+red[0][0] < +red[3][0] && +red[3][0] < 0 && +blue[3][0] > 0 && +blue[3][0] < +blue[0][0]);
  assert.equal(rows(a, 2 * n).length, n); assert.equal(rows(b, 0).length, n);
  for (let k = 0; k < 2 * n; k++) near(b[2 * n + k], -a[k], 1e-6 * r, 'a blue ball in its place');
});

test('the entropy of red rises and that of blue falls', () => {
  for (const [kind, first, last] of [[0, 0, S], [1, S, 0]]) {
    const e = entropy[kind], way = Math.sign(last - first); let most = 0;
    assert.ok(e[last] - e[first] > 0.3, `${e[first]} to ${e[last]}`);
    for (let s = first; s !== last + way; s += way) { most = Math.max(most, e[s]); assert.ok(e[s] > most - 0.08, `slice ${s}: ${e[s]} after ${most}`); }
  }
});

test('run back from its end by the same law, it comes to its start', () => {
  const there = run({ x: START.x, v: START.v, r, half, T }), back = run({ x: there.x, v: there.v.map((a) => -a), r, half, T });
  back.x.forEach((a, k) => near(a, START.x[k], 1e-6 * r, 'a ball at its start'));
  assert.equal(back.hits.length, there.hits.length);
});

test('turned half round, played backward and with the colours changed over it is the same film', () => {
  for (let s = 0; s <= S; s++) { const p = film.at((s * T) / S), q = film.at(((S - s) * T) / S); p.forEach((a, k) => near(a, -q[(k + 2 * n) % (4 * n)], 1e-6 * r, `slice ${s}`)); }
});

test('with the nudge red scatters as before, and every blue ball misses its place by more than its radius', () => {
  const other = solveParticles({ nudged: true }), p = film.at(T), q = other.at(T);
  near(other.at(0)[2 * NUDGE[0]] - START.x[2 * NUDGE[0]], r / 50, 1e-15, 'the nudge');
  for (let i = 2 * n; i < 4 * n; i += 2) assert.ok(Math.hypot(p[i] - q[i], p[i + 1] - q[i + 1]) > r, `ball ${i / 2}`);
  assert.ok(other.entropy[0][S] > 0.85 && other.entropy[1][S] > entropy[1][S] + 0.15, `${other.entropy[0][S]} ${other.entropy[1][S]}`);
});

test('it is the same film in every browser, for its law uses nothing that one may round otherwise; and that law knows no colours', () => {
  const law = readFileSync(new URL('../tutorial/bounce.js', import.meta.url), 'utf8').replace(/\/\*[^]*?\*\/|\/\/.*/g, '');
  assert.match(law, /Math\.sqrt/); assert.doesNotMatch(law, /Math\.(?!sqrt|min|max|abs)|\*\*|red|blue|colour|kind/);
});

test('the text says how many knocks there are', () => {
  const text = readFileSync(new URL('../tutorial/index.src.html', import.meta.url), 'utf8').replace(/\s+/g, ' ');
  assert.ok(text.includes(`${knocks.length} knocks between balls, ${knocks.filter(([, , , i, j]) => i < n !== j < n).length} of them of red and blue`));
});

test('the search finds a start for few balls: run by the law alone, blue comes from all over to its triangle, and the colours meet', () => {
  const { film, got } = build({ n: 3, r: 0.05, T, speed: 0.33, seed: 1, until: Date.now() + 20000 }); assert.equal(got, 3);
  const s = start(film), end = run({ x: s.x, v: s.v, r: s.r, half, T });
  for (let k = 0; k < 6; k++) near(end.x[6 + k], -s.x[k], 1e-6, 'a blue ball in its place');
  assert.ok(end.hits.some(([, i, j]) => j >= 0 && i < 3 !== j < 3));
});
