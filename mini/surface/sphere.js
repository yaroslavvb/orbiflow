// The finite groups by Conway type. Each gives its generating motions, an
// observer off every axis and the named points.
import { I3, TAU, apply, cross, inv, mul, rotation, spaces, unit } from '../math.js';
import { marker, triangular } from './cell.js';

const { S } = spaces;
const { PI } = Math;
const north = S.origin;
const south = [0, 0, -1];
const equator = (longitude) => [Math.cos(longitude), Math.sin(longitude), 0];
const meridian = (longitude) => S.mirror(north, equator(longitude));
const level = S.reflect(north);
const mark = marker(S);
// The triangles of *22n about the poles, and that of a cube.
const lune = (n) => [[north, equator(0), equator(PI / n)]];
const cube = [[north, unit([1, 0, 1]), unit([1, 1, 1])]];

const anywhere = S.polar(0.44, 0.52);
const beside = (n) => S.polar(0.85, (0.45 * PI) / n);
// Look at the solids from the front and at the other groups from the side.
const frontal = mul(S.slide(0.28, PI), S.slide(0.34, -PI / 2));
const lateral = mul(rotation(0.32), S.slide(0.92, -PI / 2));
// The incenter of a triangle is equally far from its three sides. A tiny
// displacement puts them in order.
const solid = { center: S.polar(1e-4, 0.3), opening: frontal };

// The spherical cosine rule gives the two arcs leaving vertex A.
// Place A at the pole and AB at zero longitude.
function cornersOf(orders) {
  const [A, B, C] = orders.map((n) => PI / n);
  const arc = (a, b, c) => Math.acos((Math.cos(a) + Math.cos(b) * Math.cos(c)) / (Math.sin(b) * Math.sin(c)));
  const corners = [north, S.polar(arc(C, A, B), 0), S.polar(arc(B, A, C), A)];
  if (orders[1] === 2) return corners;
  // For the three regular solids move the incenter to the pole, with AB
  // horizontal below it.
  const sides = corners.map((p, i) => S.norm(cross(p, corners[(i + 1) % 3])));
  const z = S.norm(apply(inv(sides.flat()), [1, 1, 1]));
  const x = S.norm(cross(sides[0], z));
  return corners.map((p) => apply([...x, ...cross(z, x), ...z], p));
}
function polyhedral(orders, mirrored) {
  orders.sort((a, b) => b - a);
  const view = orders[1] > 2 ? solid : { center: S.polar(mirrored ? 0.95 : 0.85, PI / (2 * orders[0])) };
  return { ...view, ...triangular(S, cornersOf(orders), orders, mirrored) };
}

const families = {
  1: () => ({ center: anywhere, steps: [], features: [mark('free', north)], tile: cube }),
  '*': () => ({ center: anywhere, steps: [level], features: [mark('mirror', equator(0))], tile: cube }),
  x: () => ({
    center: anywhere,
    steps: [mul(rotation(PI), level)],
    features: [mark('cross', equator(0))],
    tile: cube,
  }),
  nn: (n) => ({
    center: S.polar(0.95, 0.27),
    steps: [rotation(TAU / n)],
    features: [mark('cone', north, n), mark('cone', south, n)],
    tile: lune(n),
  }),
  '*nn': (n) => ({
    center: S.polar(1.05, PI / (2 * n)),
    steps: [meridian(0), meridian(PI / n)],
    features: [mark('corner', north, n), mark('corner', south, n)],
    tile: lune(n),
  }),
  'n*': (n) => ({
    center: beside(n),
    steps: [rotation(TAU / n), level],
    features: [mark('cone', north, n), mark('mirror', equator(0))],
    tile: lune(n),
  }),
  nx: (n) => ({
    center: beside(n),
    steps: [mul(rotation(PI / n), level)],
    features: [mark('cone', north, n), mark('cross', equator(0))],
    tile: lune(2 * n),
  }),
  // The cone has order two, except in 3*2.
  'n*n'(_, n) {
    const cone = equator(PI / (2 * n));
    return {
      center: beside(n),
      steps: [meridian(0), S.rotate(cone, PI)],
      features: [mark('cone', cone, 2), mark('corner', north, n)],
      tile: lune(2 * n),
    };
  },
  // The pyritohedral group has the three coordinate mirrors of a cube. A
  // third-turn about its body diagonal cycles them.
  '3*2'() {
    const chamber = cornersOf([4, 3, 2]).map(([x, y, z]) => [-x, y, z]);
    const [axis, cone] = chamber;
    const cycle = S.rotate(cone, TAU / 3);
    // Use the dual tetrahedron in the same Coxeter chamber.
    const half = S.rotate(cone, PI);
    const a = apply(half, axis);
    const b = apply(cycle, a);
    const c = apply(cycle, b);
    return {
      ...solid,
      steps: [S.reflect(a), S.reflect(b), S.reflect(c), cycle],
      features: [mark('cone', cone, 3), mark('corner', b, 2)],
      tile: [chamber.map((p) => apply(half, p))],
    };
  },
  nnn: (...orders) => polyhedral(orders, false),
  '*nnn': (...orders) => polyhedral(orders, true),
};

// A saved view is a quaternion. The full app turns by the opposite of the usual
// sign of w.
function savedView(numbers) {
  const q = numbers.slice(0, 4);
  const size = Math.hypot(...q);
  if (q.length !== 4 || !(size > 1e-8 && isFinite(size))) return;
  const [x, y, z, w] = unit(q, size);
  const skew = [0, -z, y, z, 0, -x, -y, x, 0];
  const square = mul(skew, skew);
  return I3.map((c, i) => c + 2 * (square[i] - w * skew[i]));
}
// Every row is four times the quaternion of a turn by one of its own entries.
// Take one that is not small.
function viewOf([a, b, c, d, e, f, g, h, i]) {
  const rows = [
    [1 + a - e - i, b + d, c + g, h - f],
    [b + d, 1 + e - a - i, f + h, c - g],
    [c + g, f + h, 1 + i - a - e, d - b],
    [h - f, c - g, d - b, 1 + a + e + i],
  ];
  const [x, y, z, w] = unit(rows[rows[3][3] > 0.04 ? 3 : [a, e, i].indexOf(Math.max(a, e, i))]);
  return { numbers: [x, y, z, -w] };
}

export function sphere({ sig, type, orders, corners }) {
  const family = families[sig] ?? families[type];
  const found = family(...orders, ...corners);
  // The full app never stands on a sphere behind a mirror, and both sides of one have
  // the same view.
  const mirror = found.steps.find((M) => S.hand(M) < 0);
  const seen = (m) => (S.hand(m) > 0 ? viewOf(m) : mirror && viewOf(mul(mirror, m)));
  return { opening: lateral, ...found, savedView, viewOf: seen };
}
