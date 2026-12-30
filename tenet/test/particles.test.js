// The box of balls in the tutorial: they fly straight and collide, by one law for both colours, and the start does the rest. All of it for each of the films that the figure has.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { T } from '../stage/model.js';
import { judge } from '../lab/judge.mjs';
import { BALLS } from '../tutorial/balls.js';
import { big, num, read, run, write } from '../tutorial/bounce.js';
import { HALF, NUDGE, solveParticles, triangle } from '../tutorial/particles.js';

const near = (a, b, by, what) => assert.ok(Math.abs(a - b) <= by, `${what}: ${a} and ${b}`);
const digits = (s) => s.trim().split(/\s+/).map(read);

for (const balls of BALLS) {
  const { n, r, home } = balls, N = 2 * n, film = solveParticles(balls), { paths, knocks, entropy, slices: S } = film, start = { x: [...triangle(n, r, home).map(big), ...digits(balls.blue)], v: digits(balls.speeds) }, all = (what, f) => test(`${N} balls: ${what}`, f);
  /** How ball i flies on the stretch k of its way. */
  const speed = (i, k) => { const [a, x, y] = paths[i][k], [b, u, v] = paths[i][k + 1]; return [(u - x) / (b - a), (v - y) / (b - a)]; };
  /** Which stretch ends at the moment t. */
  const before = (i, t) => paths[i].findIndex((p) => p[0] === t) - 1;

  all('no two of them ever overlap and none is in a wall: at every moment, for between two turns the nearest they come is worked out', () => {
    const moments = [...new Set(paths.flat().map(([t]) => t))].sort((a, b) => a - b); let p = film.at(0).slice();
    for (let k = 1; k < moments.length; k++) {
      const q = film.at(moments[k]); let least = Infinity, who = '';
      q.forEach((v, i) => assert.ok(Math.abs(v) <= HALF[i & 1] - r + 1e-12));
      for (let i = 0; i < 2 * N; i += 2) for (let j = 0; j < i; j += 2) {
        const x = p[i] - p[j], y = p[i + 1] - p[j + 1], u = q[i] - q[j] - x, v = q[i + 1] - q[j + 1] - y, w = u * u + v * v, f = w ? Math.min(1, Math.max(0, -(x * u + y * v) / w)) : 0, a = x + f * u, b = y + f * v, c = a * a + b * b;
        if (c < least) { least = c; who = `${i / 2} and ${j / 2} after ${moments[k - 1]}`; }
      }
      assert.ok(Math.sqrt(least) >= 2 * r - 1e-11, who); p = q.slice();
    }
  });

  all('one turns only where it touches a wall or another ball', () => {
    const met = new Map(); for (const [t, , , i, j] of knocks) for (const [a, b] of [[i, j], [j, i]]) met.set(`${a} ${t}`, b);
    let walls = 0;
    paths.forEach((path, i) => path.slice(1, -1).forEach(([t, x, y]) => {
      const j = met.get(`${i} ${t}`);
      if (j === undefined) { walls++; near(Math.min(HALF[0] - r - Math.abs(x), HALF[1] - r - Math.abs(y)), 0, 1e-12, `ball ${i} at a wall`); }
      else { const [, u, v] = paths[j].find((p) => p[0] === t); near(Math.hypot(x - u, y - v), 2 * r, 1e-12, `balls ${i} and ${j}`); met.delete(`${i} ${t}`); }
    }));
    assert.equal(met.size, 0); assert.ok(walls > 20);
  });

  all('each knock is that of two equal hard balls: what both carry is kept, no energy is lost, and the push is along the line between them', () => {
    for (const [t, , , i, j] of knocks) {
      const p = before(i, t), q = before(j, t), short = Math.min(...[[i, p], [i, p + 1], [j, q], [j, q + 1]].map(([k, s]) => paths[k][s + 1][0] - paths[k][s][0])), by = 1e-9 + 1e-14 / short; // on a stretch that lasts next to no time the speed is not seen well
      const a = speed(i, p), b = speed(j, q), c = speed(i, p + 1), d = speed(j, q + 1), [, x, y] = paths[i][p + 1], [, u, v] = paths[j][q + 1], nx = (x - u) / (2 * r), ny = (y - v) / (2 * r);
      for (const k of [0, 1]) near(a[k] + b[k], c[k] + d[k], by, 'momentum');
      near(Math.hypot(...a) ** 2 + Math.hypot(...b) ** 2, Math.hypot(...c) ** 2 + Math.hypot(...d) ** 2, by, 'energy');
      near((c[0] - a[0]) * ny, (c[1] - a[1]) * nx, by, 'the way of the push');
      assert.ok((c[0] - a[0]) * nx + (c[1] - a[1]) * ny > 0, 'they push, and do not pull');
    }
  });

  all('red begins as ▶ on the left, blue ends as ◀ on the right, and neither is in a triangle at its other end', () => {
    const a = film.at(0), b = film.at(T), to = triangle(n, r, home), rows = (p, o) => { const count = {}; for (let i = o; i < o + 2 * n; i += 2) { const x = p[i].toFixed(6); count[x] = (count[x] ?? 0) + 1; } return Object.entries(count).sort((p, q) => q[1] - p[1]); };
    for (let k = 0; k < 2 * n; k++) { near(a[k], to[k], 1e-15, 'a red ball at its start'); near(b[2 * n + k], k & 1 ? to[k] : -to[k], 1e-6 * r, 'a blue ball at its end'); }
    const red = rows(a, 0), blue = rows(b, 2 * n), high = red.length;
    assert.equal((high * (high + 1)) / 2, n); assert.deepEqual(red.map(([, k]) => k), Array.from({ length: high }, (_, k) => high - k)); assert.deepEqual(blue.map(([, k]) => k), red.map(([, k]) => k));
    assert.ok(+red[0][0] < +red.at(-1)[0] && +red.at(-1)[0] < 0 && +blue.at(-1)[0] > 0 && +blue.at(-1)[0] < +blue[0][0]);
    assert.equal(rows(a, 2 * n).length, n); assert.equal(rows(b, 0).length, n);
  });

  all('the entropy of red rises and that of blue falls', () => {
    for (const [kind, first, last] of [[0, 0, S], [1, S, 0]]) {
      const e = entropy[kind], way = Math.sign(last - first); let most = 0;
      assert.ok(e[last] - e[first] > 0.3, `${e[first]} to ${e[last]}`);
      for (let s = first; s !== last + way; s += way) { most = Math.max(most, e[s]); assert.ok(e[s] > most - 0.12, `slice ${s}: ${e[s]} after ${most}`); }
    }
  });

  all('run back from its end by the same law, the film comes to its start', () => {
    const there = run({ ...start, r, half: HALF, T }), back = run({ x: there.x, v: there.v.map((a) => -a), r, half: HALF, T });
    back.x.forEach((a, k) => near(num(a - start.x[k]), 0, 1e-9 * r, 'a ball at its start'));
    assert.equal(back.hits.length, there.hits.length); assert.equal(there.hits.filter(([, , j]) => j >= 0).length, knocks.length);
  });

  all('with the nudge red scatters as before, and every blue ball misses its place by more than its radius', () => {
    const other = solveParticles(balls, { nudged: true }), p = film.at(T), q = other.at(T);
    near(other.at(0)[2 * balls.nudge] - film.at(0)[2 * balls.nudge], NUDGE * r, 1e-15, 'the nudge');
    for (let i = 2 * n; i < 4 * n; i += 2) assert.ok(Math.hypot(p[i] - q[i], p[i + 1] - q[i + 1]) > r, `ball ${i / 2}`);
    assert.ok(other.entropy[0][S] > 0.85 && other.entropy[1][S] > entropy[1][S] + 0.15, `${other.entropy[0][S]} ${other.entropy[1][S]}`);
  });
}

test('the colours meet: how often they do, counted by the law alone, is what the figure says', () => {
  const counts = BALLS.map((balls) => { const { n, r, home } = balls, { hits } = run({ x: [...triangle(n, r, home).map(big), ...digits(balls.blue)], v: digits(balls.speeds), r, half: HALF, T }), film = solveParticles(balls); let all = 0, mixed = 0; for (const [, i, j] of hits) if (j >= 0) { all++; if ((i < n) !== (j < n)) mixed++; } assert.deepEqual([film.knocks.length, film.mixed.length], [all, mixed]); return [all, mixed]; });
  assert.deepEqual(counts, [[52, 22], [723, 58], [2224, 32]], 'as REQUESTS.md has them');
});

test('it is the same film in every browser, for it is worked out in whole numbers of 38 digits, as the text says; and the law knows no colours', () => {
  const law = readFileSync(new URL('../tutorial/bounce.js', import.meta.url), 'utf8').replace(/\/\*[^]*?\*\/|\/\/.*/g, '');
  assert.match(law, /const F = 128n/); assert.equal(Math.floor(128 * Math.log10(2)), 38); assert.match(readFileSync(new URL('../tutorial/index.src.html', import.meta.url), 'utf8'), /\b38 digits\b/);
  assert.doesNotMatch(law, /Math\.(?!sqrt|max|floor)|red|blue|colour|kind/);
});

test('a number and its digits: as they are written they are read, to the last one', () => {
  for (const s of ['0.123456789012345678901234567890', '-0.000000000000000000000000000007', '-12.500000000000000000000000000000']) assert.equal(write(read(s), 30), s);
  for (const x of [0, 1, -0.575, 1 / 3, 1e-9, -6]) assert.equal(num(big(x)), x);
});

/** What grow.cpp writes of a film, made here from one of the page's. */
const listed = (balls) => {
  const { n, r, home } = balls, x = [...triangle(n, r, home).map(big), ...digits(balls.blue)], all = [...x, ...digits(balls.speeds)], start = all.map(num), rest = all.map((z, k) => num(z - big(start[k]))), hits = run({ x, v: digits(balls.speeds), r, half: HALF, T }).hits.filter(([, , j]) => j >= 0);
  return { n, r, T, home, start, rest, t: hits.map(([t]) => t), ball: hits.flatMap(([, i, j]) => [i, j]) };
};
test('the judge says yes to a film, and no when one speed is another in its 16th digit or its list has two knocks changed over', () => {
  const film = listed(BALLS[1]), yes = judge(film); assert.ok(yes.good, JSON.stringify([yes.same, yes.miss]));
  const other = { ...film, rest: film.rest.map((z, k) => (k === 4 * film.n ? z + 1e-16 : z)) }; assert.equal(judge(other).good, false);
  const ball = film.ball.slice(); [ball[0], ball[2]] = [ball[2], ball[0]]; assert.equal(judge({ ...film, ball }).good, false);
});

const compiler = ['c++', 'clang++', 'g++'].find((c) => spawnSync(c, ['--version']).status === 0);
test('the search finds a film for few balls, and the judge agrees', { skip: !compiler && 'no C++ compiler here' }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'grow-')), to = (f) => join(dir, f);
  try {
    execFileSync(compiler, ['-std=c++17', '-O1', '-o', to('grow'), fileURLToPath(new URL('../lab/grow.cpp', import.meta.url))], { stdio: 'pipe' });
    execFileSync(to('grow'), ['--n', '6', '--seed', '1', '--secs', '20', '--more', '1', '--out', to('film.json')], { stdio: 'pipe' });
    const film = JSON.parse(readFileSync(to('film.json'))), said = judge(film); assert.ok(said.good && said.knocks >= 12 && said.redBlue > 0, JSON.stringify([said.same, said.miss, said.knocks, said.redBlue]));
  } finally { rmSync(dir, { recursive: true }); }
});
