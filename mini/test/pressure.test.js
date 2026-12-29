// prints/jets/pressure.js and far.js, and the thickness of the fluid in flow.js. A few sums over the
// texels near by do what nine sweeps would, and one over places on a coarse sheet does what they leave.
import test from 'node:test';
import assert from 'node:assert/strict';
import { TAU, clamp, mix, range, times, total } from '../math.js';
import { circle, farGLSL } from '../prints/jets/far.js';
import { flowGLSL } from '../prints/jets/flow.js';
import { pressureOf } from '../prints/jets/pressure.js';
import { functionsOf } from './glsl.js';
import { close } from './kit.js';

const n = 32; // texels of a page that repeats, as wide as a torus
const span = [0.92, 1.1];
const [x, y] = span.map((width) => total(span) / 2 / width);
const [a, b] = [x * x, y * y].map((s) => s / (2 * (x * x + y * y)));
const field = (f) => range(n * n).map((k) => f(k % n, Math.floor(k / n)));
const at = (f, i, j) => f[((j + n) % n) * n + ((i + n) % n)];
const across = (f) => field((i, j) => (x / 2) * (at(f, i + 1, j) - at(f, i - 1, j)));
const up = (f) => field((i, j) => (y / 2) * (at(f, i, j + 1) - at(f, i, j - 1)));
const size = (f) => Math.hypot(...f);

// A look between four texels.
function between(f, [x, y]) {
  const [i, j] = [Math.floor(x), Math.floor(y)];
  const row = (j) => mix(f(i, j), f(i + 1, j), x - i);
  return mix(row(j), row(j + 1), y - j);
}
// What a pass makes of a sheet, given by its three numbers.
const { glsl, uniforms } = pressureOf(span);
const read = (sheet, [i, j]) => [...sheet.map((f) => at(f, i, j)), 0];
function run(name, sheet) {
  const pass = functionsOf(glsl, { ...uniforms, velocity: sheet, dx: [1, 0], dy: [0, 1], read })[name];
  const all = range(n * n).map((k) => pass([k % n, Math.floor(k / n)]));
  return [0, 1, 2].map((i) => all.map((v) => v[i]));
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
    let p = old;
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
    for (const pass of ['early', 'late']) now = run(pass, [u, v, now[2]]);
    const apart = (f, g) => size(f.map((s, m) => s - g[m])) / (size(old) + size(g));
    const errors = [now[2], now[0], now[1]].map((f, m) => apart(f, [p, across(p), up(p)][m]));
    assert.ok(Math.max(...errors) < (k < 3 ? 0.06 : 0.13), `${k}, ${l}: ${errors}`);
  }
});

test('the old pressure fades within some seconds, so that rounding cannot pile up in it', () => {
  const none = field(() => 0);
  for (const mode of [() => 1, (i, j) => (-1) ** (i + j)]) {
    let old = field(mode);
    for (const pass of ['early', 'late']) old = run(pass, [none, none, old])[2];
    const left = size(old) / size(field(mode)); // after a 120th of a second
    assert.ok(left > 0.998 && left < 0.9995, `${left}`);
  }
});

test('no wave gets more than its share of the far pressure, and the long ones get some', () => {
  // A round on a flat page, in texels: the pressure that a divergence makes, the push of that and what divergence
  // the push has. The page has a unit to so many texels, the most that the circle can reach there.
  for (const reach of range(circle.reach).map((i) => i + 1)) {
    const same = (p) => p;
    let sheet; // that is read
    const page = {
      ...{ TAU, curvature: 0, dx: [1, 0], dy: [0, 1], here: [0, 0, 1, 1], surplus: 0, far: 0 },
      ...{ scale: () => 1, texel: () => [1 / reach, 1 / reach], clockAt: () => [0, 1], act: same },
      ...{ stand: same, lift: same, fold: same, project: same, address: same },
      ...{ spotOf: (p) => times(1 / reach, p), toPage: (z) => times(reach, z) },
      after: ([x, y], _, [, , u, v]) => [x + 2 * u, y + 2 * v],
      read: (_, p) => [between(sheet, p)],
      flux: (p) => [0, 1].map((k) => between((x, y) => fall([x, y])[k], p)),
    };
    const { surplusOf, farOf, fall } = functionsOf(farGLSL, page);
    // What a round takes away of a wave with so many turns in 48 texels.
    function share(k, l) {
      const wave = (x, y) => Math.cos((TAU * (k * x + l * y)) / 48);
      sheet = wave;
      const [far] = farOf([0, 0]);
      sheet = (x, y) => far * wave(x, y);
      return -surplusOf([0, 0])[0];
    }
    const shares = range(25 * 25 - 1).map((i) => share((i + 1) % 25, Math.floor((i + 1) / 25)));
    // With other numbers a fluid at rest can run away in a sharp corner.
    assert.ok(Math.min(...shares) > -1e-9 && Math.max(...shares) < 0.9, `${reach}: ${Math.max(...shares)}`);
    if (reach === circle.reach) assert.ok(share(1, 0) > 0.05);
  }
});

test('the flow spreads by one length each way, however fast it goes and however long the page is', () => {
  // A look at a place, f beyond the middle of a texel, as the sums of the powers of how far off that is.
  function spread(f, long) {
    const flow = ([x, y]) => [0, 1, 2].map((power) => between((i) => (i - f) ** power, [x - 0.5, y]));
    const page = { flow, span: [1, long], dx: [1, 0], dy: [0, 1], dt: 1 / 120 };
    return functionsOf(flowGLSL(false), page).smoothed([f + 0.5, 0.5]);
  }
  const [, , usual] = spread(0, 1);
  // A very long page counts as one of four squares, or a fluid at rest would grow there.
  for (const long of [0.02, 0.4, 1, 2.5, 50])
    for (const f of range(8).map((i) => i / 8))
      close(spread(f, long), [1, 0, usual * clamp(long, 1 / 4, 4)], `${long}, ${f}`);
});
