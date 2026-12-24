// prints/jets/pressure.js and far.js. A few sums over the texels near by do what nine sweeps
// would, and one over places on a coarse sheet does what they leave.
import test from 'node:test';
import assert from 'node:assert/strict';
import { TAU, range, total } from '../math.js';
import { circle } from '../prints/jets/far.js';
import { pressureOf } from '../prints/jets/pressure.js';

const n = 32; // texels of a page that repeats, as wide as a torus
const [x, y] = [1.1, 0.92];
const [a, b] = [x * x, y * y].map((s) => s / (2 * (x * x + y * y)));
const field = (f) => range(n * n).map((k) => f(k % n, Math.floor(k / n)));
const at = (f, i, j) => f[((j + n) % n) * n + ((i + n) % n)];
const across = (f) => field((i, j) => (x / 2) * (at(f, i + 1, j) - at(f, i - 1, j)));
const up = (f) => field((i, j) => (y / 2) * (at(f, i, j + 1) - at(f, i, j - 1)));
const size = (f) => Math.hypot(...f);

// Do what a function of the GLSL says: every line adds a matrix times the three numbers of a texel.
function run(glsl, state) {
  const lines = glsl
    .match(/all \+= .*/g)
    .map((line) => line.match(/-?\d+(\.\d+)?(?=[,)]|\.\*d)/g).map(Number));
  assert.ok(lines.every((m) => m.length === 11));
  return range(3).map((row) =>
    field((i, j) => {
      let all = 0;
      for (const m of lines)
        for (const [k, f] of state.entries()) all += m[3 * k + row] * at(f, i + m[9], j + m[10]);
      return all;
    }),
  );
}

test('the passes solve for as much of the pressure as nine sweeps, whatever the wave', () => {
  for (const [k, l] of [
    [1, 0],
    [0, 2],
    [2, 1],
    [3, 3],
  ]) {
    const [u, v, old] = [0.3, 1.1, 2].map((shift) =>
      field((i, j) => Math.cos((TAU * (k * i + l * j)) / n + shift)),
    );
    const [c, d] = [across(u), up(v)];
    let p = old.map((q) => 0.8 * q);
    for (let left = 9; left > 0; left--) {
      const q = p;
      p = field(
        (i, j) =>
          a * (at(q, i + 1, j) + at(q, i - 1, j)) +
          b * (at(q, i, j + 1) + at(q, i, j - 1)) -
          (at(c, i, j) + at(d, i, j)) / (2 * (x * x + y * y)),
      );
    }
    let now = [null, null, old];
    for (const pass of pressureOf([x, y]).split('\n}\n')) now = run(pass, [u, v, now[2]]);
    const apart = (f, g) => size(f.map((s, m) => s - g[m])) / (size(old) + size(g));
    const errors = [now[2], now[0], now[1]].map((f, m) => apart(f, [p, across(p), up(p)][m]));
    assert.ok(Math.max(...errors) < (k < 3 ? 0.05 : 0.12), `${k}, ${l}: ${errors}`);
  }
});

test('no wave gets more than twice its share of the far pressure, and the long ones get some', () => {
  // A look between four texels, as a list of ways with their weights.
  const look = (x, y, w) =>
    [0, 1].flatMap((i) =>
      [0, 1].map((j) => {
        const [a, b] = [Math.floor(x) + i, Math.floor(y) + j];
        return [a, b, w * (1 - Math.abs(x - a)) * (1 - Math.abs(y - b))];
      }),
    );
  // Near the rim of the disc the circle reaches fewer texels.
  for (const reach of range(circle.reach).map((i) => i + 1)) {
    const places = range(circle.rings * circle.spokes).flatMap((i) => {
      const ring = Math.floor(i / circle.spokes) + 0.5;
      const r = ring / circle.rings;
      const angle = (TAU / circle.spokes) * ((i % circle.spokes) + 0.5 * ring);
      const weight = (Math.log(r) * r * reach ** 2) / (circle.rings * circle.spokes);
      return look(reach * r * Math.cos(angle), reach * r * Math.sin(angle), weight);
    });
    // What a round takes away of a wave with so many turns in 48 texels.
    const share = (k, l) => {
      const [u, v] = [k, l].map((n) => (TAU * n) / 48);
      const far = -total(places.map(([i, j, w]) => w * Math.cos(u * i + v * j)));
      const side = (a, b) => (2 - 2 * Math.cos(a)) * (0.75 + 0.25 * Math.cos(b));
      return far * (side(u, v) + side(v, u));
    };
    const shares = range(25 * 25 - 1).map((i) => share((i + 1) % 25, Math.floor((i + 1) / 25)));
    assert.ok(Math.min(...shares) > -0.1 && Math.max(...shares) < 1.5, `${reach}: ${Math.max(...shares)}`);
    if (reach === circle.reach) assert.ok(share(1, 0) > 0.1);
  }
});
