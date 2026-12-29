// prints/jets/pressure.js and far.js, and the thickness of the fluid in flow.js. A few sums over the
// texels near by do what nine sweeps would, and one over places on a coarse sheet does what they leave.
import test from 'node:test';
import assert from 'node:assert/strict';
import { TAU, clamp, range, total } from '../math.js';
import { circle, farGLSL } from '../prints/jets/far.js';
import { flowGLSL } from '../prints/jets/flow.js';
import { pressureOf } from '../prints/jets/pressure.js';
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

// Do what a function of the GLSL says: every line adds a matrix times the three numbers of a texel.
const { glsl, uniforms } = pressureOf(span);
function run(name, state) {
  const [body] = glsl.match(RegExp(`vec3 ${name}[^}]*`));
  const lines = body.match(/all \+= .*/g).map((line, i) => {
    assert.ok(line.includes(`mat3(${[0, 1, 2].map((k) => `${name}Weights[${3 * i + k}]`)})`));
    const ways = line.match(/-?\d+(?=\.\*d)/g).map(Number);
    return [...uniforms[name + 'Weights'].slice(9 * i, 9 * i + 9), ...ways];
  });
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
  // A look between four texels, as a list of ways with their weights.
  const look = (x, y, w) =>
    [0, 1].flatMap((i) =>
      [0, 1].map((j) => {
        const [a, b] = [Math.floor(x) + i, Math.floor(y) + j];
        return [a, b, w * (1 - Math.abs(x - a)) * (1 - Math.abs(y - b))];
      }),
    );
  const potential = Function('r', `return Math.${farGLSL.match(/sum \+= \((log.*?)\)\*r\*c/)[1]}`);
  // The flux is read on the sides of a square two texels wide, and the sum has this factor. With
  // other numbers a fluid at rest can run away in a sharp corner.
  assert.match(
    farGLSL,
    /size = 2\.\*texel\(\)[^]*\/3\.;[^]*flux\(p\+dx\+s\*dy\)[^]*vec4\(4\.\*reach\*reach\//,
  );
  // Near the rim of the disc the circle reaches fewer texels.
  for (const reach of range(circle.reach).map((i) => i + 1)) {
    const places = range(circle.rings * circle.spokes).flatMap((i) => {
      const ring = Math.floor(i / circle.spokes) + 0.5;
      const r = ring / circle.rings;
      const angle = (TAU / circle.spokes) * ((i % circle.spokes) + 0.5 * ring);
      const weight = (potential(r) * r * reach ** 2) / (circle.rings * circle.spokes);
      return look(reach * r * Math.cos(angle), reach * r * Math.sin(angle), weight);
    });
    // What a round takes away of a wave with so many turns in 48 texels.
    const share = (k, l) => {
      const [u, v] = [k, l].map((n) => (TAU * n) / 48);
      const far = -total(places.map(([i, j, w]) => w * Math.cos(u * i + v * j)));
      const side = (a, b) => Math.sin(a) ** 2 * (0.5 + 0.5 * Math.cos(b));
      return far * (side(u, v) + side(v, u));
    };
    const shares = range(25 * 25 - 1).map((i) => share((i + 1) % 25, Math.floor((i + 1) / 25)));
    assert.ok(Math.min(...shares) > -1e-9 && Math.max(...shares) < 0.9, `${reach}: ${Math.max(...shares)}`);
    if (reach === circle.reach) assert.ok(share(1, 0) > 0.05);
  }
});

test('the flow spreads by one length each way, however fast it goes and however long the page is', () => {
  const [, spread, share] = flowGLSL(false).match(/SPREAD = ([\d.]+);[^]* s = (.*);\n/);
  const body = share.replace('span.yx/span', 'long');
  const code = `const dt = 1/120, SPREAD = ${spread}; return ${body}`;
  const shareOf = Function('clamp', 'f', 'long', code).bind(null, clamp);
  // A very long page counts as one of four squares, or a fluid at rest would grow there.
  for (const long of [0.02, 0.4, 1, 2.5, 50]) {
    for (const f of range(9).map((i) => i / 8)) {
      const s = shareOf(f, long);
      // A look between two texels, and the two beside it.
      const weights = [s * (1 - f), (1 - 2 * s) * (1 - f) + s * f, (1 - 2 * s) * f + s * (1 - f), s * f];
      const sum = (power) => total(weights.map((w, i) => w * (i - 1 - f) ** power));
      close([sum(0), sum(1), sum(2)], [1, 0, (spread * clamp(long, 1 / 4, 4)) / 120], `${long}, ${f}`);
    }
  }
});
