// The finite groups by Conway type. Each gives its generating motions, an
// observer off every axis and the named points.
import { I3, ORIGIN, TAU, apply, cross, inv, mul, rotation, spaces, times, unit } from '../math.js';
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
const lune = (n, from = 0) => mirrored(S, [north, equator(from), equator(from + PI / n)]);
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
  // A hair off the middle puts two half turns in order, and two mirrors, which *223 and *22(10) have the
  // other way round.
  const half = mirrors && ![3, 10].includes(orders[0]) ? 1.9999 : 2.0001;
  const view = orders[1] > 2 ? solid : { center: S.polar(mirrors ? 0.95 : 0.85, PI / (half * orders[0])) };
  const corners = cornersOf(orders);
  // The full app counts the two of order three in 332 the other way round.
  if (String(orders) === '3,3,2') corners.splice(1, 0, corners.shift());
  return { ...view, ...triangular(S, corners, orders, mirrors) };
}

// The plane of a rosette is a ball too, seen from its south pole. That one is infinitely far on the plane and
// no point of the surface, but its end. Streams come in from there, off a ring around the middle.
function rosette(kind, order) {
  const wedge = PI / (order ?? 1);
  const upright = PI / 2;
  const mirrors = [upright, upright + wedge].map(meridian); // one and the same without an order
  // The steps, how far the observer stands from the upright, and the angles of the streams. As in the
  // full app the upright mirror comes first for ∗2• and ∗3• alone. A hair puts it there.
  const [steps, off, ring] = {
    free: [[]],
    mirror: [mirrors, wedge / 2, [1.77, -1.3]],
    cone: [[rotation(2 * wedge)], 0, [1.25 * wedge]],
    corner: [mirrors, wedge / (order < 4 ? 2.0001 : 1.9999), [upright + 0.75 * wedge]],
  }[kind];
  const end = ring && { kind: 'end', frame: I3, ring, tilt: kind === 'cone' ? 0.8 : 0.3 };
  return {
    figure: 'rosette',
    opening: I3,
    center: kind === 'free' ? north : S.polar(0.95, upright + off),
    steps,
    features: [feature(kind, north, order), end].filter(Boolean),
    tiles: order ? lune(order, upright) : cube,
    // The full app saves the turn of a plane on which the middle stands at (3.2, 3.2).
    savedView: ([, , a]) => (isFinite(a) ? rotation(-a) : undefined),
    viewOf: ([c, , , s]) => ({ numbers: [...times(-3.2, [c + s, c - s]), -Math.atan2(s, c)] }),
  };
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
    row(S.polar(1.05, PI / (1.9999 * n)), [meridian(0), meridian(PI / n)], poles('corner', n), lune(n)),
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
    const cone = chamber[1];
    const cycle = S.turn(cone, 3);
    // Use the dual tetrahedron in the same Coxeter chamber. It has the pole of a mirror first, and
    // there the two others meet.
    const dual = chamber.map((p) => apply(S.turn(cone), p));
    return {
      ...solid,
      steps: [S.reflect(dual[0]), cycle],
      features: [feature('cone', cone, 3), feature('corner', apply(cycle, dual[0]), 2)],
      tiles: mirrored(S, dual),
    };
  },
  '.': () => rosette('free'),
  '*.': () => rosette('mirror'),
  'n.': (n) => rosette('cone', n),
  '*n.': (n) => rosette('corner', n),
  nnn: (...orders) => polyhedral(orders, false),
  '*nnn': (...orders) => polyhedral(orders, true),
};

// A saved view is a quaternion, with the opposite of the usual sign of w. That is the four numbers of
// the turn in another order, and the same change of order leads back.
const reorder = ([a, b, c, d]) => [-d, c, b, -a];
const viewOf = (m) => ({ numbers: reorder(S.spinor(m)) });
function savedView(numbers) {
  const four = reorder(numbers);
  const size = Math.hypot(...four);
  if (size > 1e-8 && isFinite(size)) return S.matrixOf(unit(four, size), 1);
}

export function sphere({ sig, type, orders, corners }) {
  const family = families[sig] ?? families[type];
  const found = { opening: lateral, savedView, viewOf, ...family(...orders, ...corners) };
  // The full app never stands on a sphere behind a mirror, and both sides of one have
  // the same view.
  const mirror = found.steps.find((M) => S.hand(M) < 0);
  const seen = (m) => (S.hand(m) > 0 ? found.viewOf(m) : mirror && found.viewOf(mul(mirror, m)));
  return { ...found, viewOf: seen };
}
