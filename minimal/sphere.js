import { geometry, rotation, apply, mul, cross, inv, ORIGIN, I3 } from './math.js';
import { orbitFaces } from './cell.js';

const G = geometry('S'),
  pi = Math.PI;
const equator = (a) => [Math.cos(a), Math.sin(a), 0];
function reflection(n) {
  return I3.map((x, i) => x - 2 * n[Math.floor(i / 3)] * n[i % 3]);
}

// The spherical cosine rule gives the two arcs leaving vertex A.
// Place A at the pole and AB at zero longitude. Points, mirrors and
// rotations can then all be constructed in this one frame.
function triangle(orders) {
  const [A, B, C] = orders.map((n) => pi / n);
  const arc = (a, b, c) => Math.acos((Math.cos(a) + Math.cos(b) * Math.cos(c)) / (Math.sin(b) * Math.sin(c)));
  const corners = [ORIGIN, G.polar(arc(C, A, B), 0), G.polar(arc(B, A, C), A)];
  if (orders[1] === 2) return { corners, center: G.polar(0.95, A / 2) };
  // For the three regular solids put the spherical incenter at the
  // pole, with AB horizontal below it. A tiny off-axis displacement
  // selects a unique side when the observer is equidistant from all three.
  const normals = corners.map((p, i) => G.norm(cross(p, corners[(i + 1) % 3])));
  const z = G.norm(apply(inv(normals.flat()), [1, 1, 1]));
  const x = G.norm(cross(normals[0], z)),
    y = cross(z, x);
  const frame = [...x, ...y, ...z];
  return { center: G.polar(1e-4, 0.3), corners: corners.map((p) => apply(frame, p)) };
}

function quaternion(v) {
  const q = v.split('_').slice(0, 4).map(Number),
    n = Math.hypot(...q);
  if (q.length !== 4 || !(n > 1e-8 && isFinite(n))) return;
  const [x, y, z, w] = q.map((c) => c / n);
  const skew = [0, -z, y, z, 0, -x, -y, x, 0],
    sq = mul(skew, skew);
  return I3.map((c, i) => c + 2 * (sq[i] - w * skew[i]));
}

export function sphereSurface({ sig, orders, mirrors, cross: crosscaps, cost }, input) {
  if (input.c != null || input.p != null || input.e != null) throw Error('Invalid parameters for ' + sig);
  const features = [],
    corners = mirrors[0] || [];
  const pole = ORIGIN,
    south = [0, 0, -1];
  const feature = (kind, point, order) =>
    features.push({ kind, fi: features.length, order, D: G.lift(point) });
  const side = (p, q) => reflection(G.norm(cross(p, q)));
  const through = (a) => side(pole, equator(a));
  let steps = [],
    center = G.polar(0.44, 0.52);
  const n = orders[0] || corners[0] || 1;
  if (crosscaps) {
    if (n > 1) center = G.polar(0.85, (0.45 * pi) / n);
    steps = [mul(rotation(pi / n), reflection(pole))];
    if (n > 1) feature('cone', pole, n);
    feature('cross', equator(0));
  } else if (corners.length === 3 || orders.length === 3) {
    const pure = corners.length === 3,
      ns = [...(pure ? corners : orders)].sort((a, b) => b - a);
    const t = triangle(ns),
      [a, b, c] = t.corners;
    center = ns[1] === 2 && !pure ? G.polar(0.85, pi / (2 * ns[0])) : t.center;
    steps = pure
      ? [side(a, b), side(a, c), side(b, c)]
      : t.corners.map((p, i) => G.rotate(p, (2 * pi) / ns[i]));
    t.corners.forEach((p, i) => feature(pure ? 'corner' : 'cone', p, ns[i]));
  } else if (orders.length && corners.length) {
    if (n === 3 && corners[0] === 2) {
      // The pyritohedral group has the three coordinate mirrors of
      // a cube. A third-turn about its body diagonal cycles them.
      const cube = triangle([4, 3, 2]);
      center = cube.center;
      const [axis, cone] = cube.corners.map(([x, y, z]) => [-x, y, z]);
      const cycle = G.rotate(cone, (2 * pi) / 3);
      // Use the dual tetrahedron in the same Coxeter chamber.
      const first = apply(G.rotate(cone, pi), axis);
      const axes = [first, apply(cycle, first), apply(cycle, apply(cycle, first))];
      steps = [...axes.map(reflection), cycle];
      feature('cone', cone, 3);
      feature(
        'corner',
        axes.find((v) => v[1] < 0 && v !== first),
        2,
      );
    } else {
      const m = corners[0];
      if (n !== 2) throw Error('Invalid spherical orders.');
      const cone = equator(pi / (2 * m));
      steps = [through(0), G.rotate(cone, pi)];
      center = G.polar(0.85, (0.45 * pi) / m);
      feature('cone', cone, 2);
      feature('corner', pole, m);
    }
  } else if (orders.length) {
    center = mirrors.length ? G.polar(0.85, (0.45 * pi) / n) : G.polar(0.95, 0.27);
    steps = [rotation((2 * pi) / n)];
    feature('cone', pole, n);
    if (mirrors.length) {
      steps.push(reflection(pole));
      feature('mirror', equator(0));
    } else feature('cone', south, n);
  } else if (corners.length) {
    center = G.polar(1.05, pi / (2 * n));
    steps = [through(0), through(pi / n)];
    feature('corner', pole, n);
    feature('corner', south, n);
  } else if (mirrors.length) {
    steps = [reflection(pole)];
    feature('mirror', equator(0));
  } else feature('free', pole, 1);
  const solid =
    Math.max(...corners, ...orders) >= 3 &&
    ((corners.length + orders.length === 3 && [...corners, ...orders].filter((n) => n > 2).length >= 2) ||
      sig === '3*2');
  const opening = mul(
    solid ? G.lift(G.polar(0.28, pi)) : rotation(0.32),
    G.lift(G.polar(solid ? 0.34 : 0.92, -pi / 2)),
  );
  const faces = orbitFaces('S', center, steps);
  return {
    kind: 'S',
    spec: { sig },
    features,
    center,
    faces,
    area: 2 * pi * (2 - cost),
    model: { opening, camera: (v) => (v && quaternion(v)) || opening },
  };
}
