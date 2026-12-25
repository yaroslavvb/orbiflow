// The finite groups by Conway type. Each gives its generating motions, an
// observer off every axis and the named points.
import { I3, ORIGIN, TAU, apply, cross, inv, mul, rotation, spaces, unit } from '../math.js';
import { mirrored } from './tiles.js';
import { featureIn, triangular } from './triangle.js';

const { S } = spaces;
const { PI } = Math;
const north = ORIGIN;
const south = [0, 0, -1];
const equator = (longitude) => [Math.cos(longitude), Math.sin(longitude), 0];
const meridian = (longitude) => S.mirror(north, equator(longitude));
const level = S.reflect(north);
const feature = featureIn(S);
// The triangles of *22n about the poles, and that of a cube.
const lune = (n) => mirrored(S, [north, equator(0), equator(PI / n)]);
const cube = mirrored(S, [north, unit([1, 0, 1]), unit([1, 1, 1])]);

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
function polyhedral(orders, mirrors) {
  orders.sort((a, b) => b - a);
  const view = orders[1] > 2 ? solid : { center: S.polar(mirrors ? 0.95 : 0.85, PI / (2 * orders[0])) };
  return { ...view, ...triangular(S, cornersOf(orders), orders, mirrors) };
}

// A row has the observer, the steps, the features and the tiles.
const row = (center, steps, features, tiles) => ({ center, steps, features, tiles });
const poles = (kind, n) => [feature(kind, north, n), feature(kind, south, n)];
const [mirror, crosscap] = [feature('mirror', equator(0)), feature('cross', equator(0))];
const families = {
  1: () => row(anywhere, [], [feature('free', north)], cube),
  '*': () => row(anywhere, [level], [mirror], cube),
  x: () => row(anywhere, [mul(rotation(PI), level)], [crosscap], cube),
  nn: (n) => row(S.polar(0.95, 0.27), [rotation(TAU / n)], poles('cone', n), lune(n)),
  '*nn': (n) =>
    row(S.polar(1.05, PI / (2 * n)), [meridian(0), meridian(PI / n)], poles('corner', n), lune(n)),
  'n*': (n) => row(beside(n), [rotation(TAU / n), level], [feature('cone', north, n), mirror], lune(n)),
  nx: (n) =>
    row(beside(n), [mul(rotation(PI / n), level)], [feature('cone', north, n), crosscap], lune(2 * n)),
  // The cone has order two, except in 3*2.
  'n*n'(_, n) {
    const cone = equator(PI / (2 * n));
    const features = [feature('cone', cone, 2), feature('corner', north, n)];
    return row(beside(n), [meridian(0), S.turn(cone)], features, lune(2 * n));
  },
  // The pyritohedral group has the three coordinate mirrors of a cube. A
  // third-turn about its body diagonal cycles them.
  '3*2'() {
    const chamber = cornersOf([4, 3, 2]).map(([x, y, z]) => [-x, y, z]);
    const [axis, cone] = chamber;
    const cycle = S.turn(cone, 3);
    // Use the dual tetrahedron in the same Coxeter chamber.
    const half = S.turn(cone);
    const a = apply(half, axis);
    const b = apply(cycle, a);
    const c = apply(cycle, b);
    return {
      ...solid,
      steps: [S.reflect(a), S.reflect(b), S.reflect(c), cycle],
      features: [feature('cone', cone, 3), feature('corner', b, 2)],
      tiles: mirrored(
        S,
        chamber.map((p) => apply(half, p)),
      ),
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
// Each row is the quaternion of the turn, multiplied by four times one of its entries. Take a row
// where that entry is not small.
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
