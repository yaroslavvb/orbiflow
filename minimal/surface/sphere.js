// The finite groups by Conway type. Each gives its generating motions, an
// observer off every axis and the named points.
import { I3, TAU, apply, cross, det, inv, mul, rotation, spaces, unit } from '../math.js';
import { marker, triangular } from './cell.js';

const { S } = spaces,
  { PI } = Math,
  north = S.origin,
  south = [0, 0, -1];
const equator = (longitude) => [Math.cos(longitude), Math.sin(longitude), 0];
const meridian = (longitude) => S.mirror(north, equator(longitude));
const level = S.reflect(north);
const mark = marker(S);

const anywhere = S.polar(0.44, 0.52),
  beside = (n) => S.polar(0.85, (0.45 * PI) / n);
// Look at the solids from the front and at the other groups from the side.
const frontal = mul(S.lift(S.polar(0.28, PI)), S.lift(S.polar(0.34, -PI / 2))),
  lateral = mul(rotation(0.32), S.lift(S.polar(0.92, -PI / 2)));
// The incenter of a triangle is equally far from its three sides. A tiny
// displacement puts them in order.
const solid = { center: S.polar(1e-4, 0.3), opening: frontal };

// The spherical cosine rule gives the two arcs leaving vertex A.
// Place A at the pole and AB at zero longitude.
function triangle(orders) {
  const [A, B, C] = orders.map((n) => PI / n);
  const arc = (a, b, c) => Math.acos((Math.cos(a) + Math.cos(b) * Math.cos(c)) / (Math.sin(b) * Math.sin(c)));
  const corners = [north, S.polar(arc(C, A, B), 0), S.polar(arc(B, A, C), A)];
  if (orders[1] === 2) return corners;
  // For the three regular solids move the incenter to the pole, with AB
  // horizontal below it.
  const sides = corners.map((p, i) => S.norm(cross(p, corners[(i + 1) % 3])));
  const z = S.norm(apply(inv(sides.flat()), [1, 1, 1])),
    x = S.norm(cross(sides[0], z));
  return corners.map((p) => apply([...x, ...cross(z, x), ...z], p));
}
function polyhedral(orders, mirrored) {
  orders.sort((a, b) => b - a);
  const view = orders[1] > 2 ? solid : { center: S.polar(mirrored ? 0.95 : 0.85, PI / (2 * orders[0])) };
  return { ...view, ...triangular(S, triangle(orders), orders, mirrored) };
}

const families = {
  1: () => ({ center: anywhere, steps: [], features: [mark('free', north)] }),
  '*': () => ({ center: anywhere, steps: [level], features: [mark('mirror', equator(0))] }),
  x: () => ({ center: anywhere, steps: [mul(rotation(PI), level)], features: [mark('cross', equator(0))] }),
  nn: (n) => ({
    center: S.polar(0.95, 0.27),
    steps: [rotation(TAU / n)],
    features: [mark('cone', north, n), mark('cone', south, n)],
  }),
  '*nn': (n) => ({
    center: S.polar(1.05, PI / (2 * n)),
    steps: [meridian(0), meridian(PI / n)],
    features: [mark('corner', north, n), mark('corner', south, n)],
  }),
  'n*': (n) => ({
    center: beside(n),
    steps: [rotation(TAU / n), level],
    features: [mark('cone', north, n), mark('mirror', equator(0))],
  }),
  nx: (n) => ({
    center: beside(n),
    steps: [mul(rotation(PI / n), level)],
    features: [mark('cone', north, n), mark('cross', equator(0))],
  }),
  // The cone has order two, except in 3*2.
  'n*n'(_, n) {
    const cone = equator(PI / (2 * n));
    return {
      center: beside(n),
      steps: [meridian(0), S.rotate(cone, PI)],
      features: [mark('cone', cone, 2), mark('corner', north, n)],
    };
  },
  // The pyritohedral group has the three coordinate mirrors of a cube. A
  // third-turn about its body diagonal cycles them.
  '3*2'() {
    const [axis, cone] = triangle([4, 3, 2]).map(([x, y, z]) => [-x, y, z]);
    const cycle = S.rotate(cone, TAU / 3);
    // Use the dual tetrahedron in the same Coxeter chamber.
    const a = apply(S.rotate(cone, PI), axis),
      b = apply(cycle, a),
      c = apply(cycle, b);
    return {
      ...solid,
      steps: [S.reflect(a), S.reflect(b), S.reflect(c), cycle],
      features: [mark('cone', cone, 3), mark('corner', b, 2)],
    };
  },
  nnn: (...orders) => polyhedral(orders, false),
  '*nnn': (...orders) => polyhedral(orders, true),
};

// A saved view is a quaternion x_y_z_w.
function savedView(v) {
  const q = v.split('_').slice(0, 4).map(Number),
    size = Math.hypot(...q);
  if (q.length !== 4 || !(size > 1e-8 && isFinite(size))) return;
  const [x, y, z, w] = unit(q, size);
  const skew = [0, -z, y, z, 0, -x, -y, x, 0],
    square = mul(skew, skew);
  return I3.map((c, i) => c + 2 * (square[i] - w * skew[i]));
}

// The quaternion of a turn. A reflected camera has none.
function viewOf(m) {
  if (det(m) < 0) return;
  const [a, b, c, d, e, f, g, h, i] = m,
    w = Math.sqrt(Math.max(0, 1 + a + e + i)) / 2;
  const q =
    w > 0.1
      ? [h - f, c - g, d - b].map((x) => x / (4 * w)).concat(w)
      : largest(m);
  // The reader turns by the opposite of the usual sign of w.
  return [q[0], q[1], q[2], -q[3]].map((x) => +x.toFixed(10)).join('_');
}
// Near a half turn take the axis from the largest diagonal entry.
function largest([a, b, c, d, e, f, g, h, i]) {
  const k = [a, e, i].indexOf(Math.max(a, e, i));
  const s = 2 * Math.sqrt(Math.max(1e-12, 1 + 2 * [a, e, i][k] - a - e - i));
  const v = [
    [s / 4, (b + d) / s, (c + g) / s, (h - f) / s],
    [(b + d) / s, s / 4, (f + h) / s, (c - g) / s],
    [(c + g) / s, (f + h) / s, s / 4, (d - b) / s],
  ][k];
  return v;
}

export function sphere({ sig, type, orders, mirrors }, { p, c, e }) {
  if (p != null || c != null || e != null) throw Error('Invalid parameters for ' + sig);
  const family = families[sig] ?? families[type];
  return { opening: lateral, ...family(...orders, ...mirrors.flat()), savedView, viewOf };
}
