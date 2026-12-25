// three-planes.js — the hyperbolic plane, the flat one and the sphere, by one set of words. Pure: no DOM, no GL.
//
// A PLACE is a vector: a point of the hyperboloid, (x, y, 1), or a point of the unit sphere; a MOTION a 3 x 3 matrix, row by row,
// as in hyp.js. `kappa` says which plane: 1, 0, −1, as the painted figures do (skin-sheet.js).
//
//   PLANES[kappa]   { kappa, lift, flat, unit, dot, inv, dist, frame, toOrigin }
//        lift(x, y)     the place of a point of the flat picture: Poincaré's disc, the plane itself, the sphere from its south pole
//        flat(p)        the other way: [x, y]
//        frame(p, q)    the motion that carries the origin to p, with its x along the way to q
//        toOrigin(p)    the motion that carries p to the origin by the shortest way
//   onto(plane, a, b, x, y, side)  the motion that carries x to a and y to b; side: +1 with its sides as they are, −1 turned over
//   partWay(plane, g)   s → the motion g a share s of its way: a turn about its point, a slide along its line, both along one line. What
//                       turns the plane over turns about its line, as a card does, seen from above: at half way it is as thin as the line
//   kindOf(plane, g)    { kind: 'none' | 'turn' | 'slide' | 'limit' | 'mirror' | 'glide', angle, length }

import { I3, apply, inv, mul, det, mdot, mcross, unitPt, unitLn, toOrigin, frameToward, toDisc, fromDisc } from './hyp.js';
import { cross3, dot3, norm3, transpose3 } from './gl-math.js';

const flatInv = ([a, b, x, c, d, y]) => { const k = 1 / (a * d - b * c); return [d * k, -b * k, (b * y - d * x) * k, -c * k, a * k, (c * x - a * y) * k, 0, 0, 1]; };
/** The turn of the sphere that carries p to the pole by the shortest way. */
function toPole(p) {
  const [x, y, z] = p;
  if (z < -1 + 1e-12) return [1, 0, 0, 0, -1, 0, 0, 0, -1];
  const k = 1 / (1 + z);
  return [1 - x * x * k, -x * y * k, -x, -x * y * k, 1 - y * y * k, -y, x, y, z];
}

/** Are two such motions one, or both none? */
export const sameView = (a, b) => a === b || (!!a && !!b && a.every((v, i) => Math.abs(v - b[i]) < 1e-9 * (1 + Math.abs(v))));

export const PLANES = Object.freeze({
  1: {
    kappa: 1, lift: fromDisc, flat: toDisc, unit: unitPt, dot: (p, q) => -mdot(p, q), inv, frame: frameToward, toOrigin,
    // (by the chord between them: two places far out that are nearly one differ by less than their products can tell)
    dist: (p, q) => { const x = p[0] - q[0], y = p[1] - q[1], z = p[2] - q[2]; return 2 * Math.asinh(Math.sqrt(Math.max(0, x * x + y * y - z * z)) / 2); },
    /** The line through two places, as a vector: 0 against a place on it. */
    line: (p, q) => unitLn(mcross(p, q)), off: mdot,
  },
  0: {
    kappa: 0, lift: (x, y) => [x, y, 1], flat: (p) => [p[0], p[1]], unit: (p) => [p[0] / p[2], p[1] / p[2], 1], dot: (p, q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2], inv: flatInv,
    dist: (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]),
    frame(p, q) { const x = q[0] - p[0], y = q[1] - p[1], l = Math.hypot(x, y) || 1, c = x / l, s = y / l; return [c, -s, p[0], s, c, p[1], 0, 0, 1]; },
    toOrigin: (p) => [1, 0, -p[0], 0, 1, -p[1], 0, 0, 1],
    line(p, q) { const x = p[1] - q[1], y = q[0] - p[0], l = Math.hypot(x, y) || 1; return [x / l, y / l, -(x * p[0] + y * p[1]) / l]; }, off: dot3,
  },
  [-1]: {
    kappa: -1, lift: (x, y) => { const r = x * x + y * y, k = 1 / (1 + r); return [2 * x * k, 2 * y * k, (1 - r) * k]; }, flat: (p) => { const k = 1 / Math.max(1e-9, 1 + p[2]); return [p[0] * k, p[1] * k]; },
    unit: norm3, dot: dot3, inv: transpose3, dist: (p, q) => Math.atan2(Math.hypot(...cross3(p, q)), dot3(p, q)),
    frame(p, q) { const n = norm3(cross3(p, q)), t = cross3(n, p); return [t[0], n[0], p[0], t[1], n[1], p[1], t[2], n[2], p[2]]; },
    toOrigin: toPole, line: (p, q) => norm3(cross3(p, q)), off: dot3,
  },
});

const FLIP = [1, 0, 0, 0, -1, 0, 0, 0, 1], TURN = [0, -1, 0, 1, 0, 0, 0, 0, 0];

/** The motion that carries x to a and y to b (they lie as far apart), as it stands or turned over about that line. */
export function onto(plane, a, b, x, y, side = 1) {
  const A = plane.frame(a, b), X = plane.frame(x, y);
  return mul(side < 0 ? mul(A, FLIP) : A, plane.inv(X));
}

/** What a motion that turns the plane over leaves in its place: its line's normal, and a point of that line. */
function axisOf(plane, g) {
  const m = [g[0] + 1, g[1], g[2], g[3], g[4] + 1, g[5], g[6], g[7], g[8] + 1];
  if (!plane.kappa) {
    // (the direction that is turned about, and the middle between a point and its image)
    const u = [m[0], m[1]], v = [m[3], m[4]], r = Math.hypot(...u) > Math.hypot(...v) ? u : v, l = Math.hypot(...r), n = [-r[1] / l, r[0] / l], p = [g[2] / 2, g[5] / 2, 1];
    return { n: [n[0], n[1], 0], c: n[0] * p[0] + n[1] * p[1], p };
  }
  const R = [[m[0], m[1], m[2]], [m[3], m[4], m[5]], [m[6], m[7], m[8]]], all = [cross3(R[0], R[1]), cross3(R[1], R[2]), cross3(R[2], R[0])];
  let n = all.reduce((a, b) => (dot3(a, a) >= dot3(b, b) ? a : b));
  // (a row annihilates it as numbers: it is the vector itself that g turns into its opposite)
  if (plane.kappa > 0) { const l = Math.sqrt(Math.max(1e-300, mdot(n, n))); n = n.map((v) => v / l); } else n = norm3(n);
  const o = [0, 0, 1], s = plane.kappa > 0 ? mdot(o, n) : dot3(o, n);
  let p = [o[0] - s * n[0], o[1] - s * n[1], o[2] - s * n[2]];
  if (plane.kappa < 0 && Math.hypot(...p) < 1e-6) p = norm3(cross3(n, [1, 0, 0]));
  return { n, c: 0, p: plane.unit(p) };
}

/** exp(s A), where A³ = k A. */
function power(A, A2, k, s) {
  const w = Math.sqrt(Math.abs(k)), x = w * s;
  const a = w < 1e-7 ? s : (k > 0 ? Math.sinh(x) : Math.sin(x)) / w, b = w < 1e-7 ? (s * s) / 2 : (k > 0 ? Math.cosh(x) - 1 : 1 - Math.cos(x)) / (w * w);
  return I3.map((e, i) => e + a * A[i] + b * A2[i]);
}

/** So near to half a turn is half a turn, rad. */
const HALF = 1e-6;
/** A motion that turns nothing over, a share s of its way. */
function straightWay(plane, g) {
  const back = plane.inv(g), c = (g[0] + g[4] + g[8] - 1) / 2;
  let A, k;
  if (c < -0.99) {
    // nearly half a turn, or half a one: about the point it leaves in its place, which the even part of the motion tells
    const E = g.map((v, i) => (v + back[i]) / 2 - (i % 4 === 0 ? c : 0)), d = (1 - g[0]) * (1 - g[4]) - g[1] * g[3];
    const p = plane.kappa ? [0, 1, 2].map((j) => [E[j], E[3 + j], E[6 + j]]).reduce((a, b) => (dot3(a, a) >= dot3(b, b) ? a : b)) : [((1 - g[4]) * g[2] + g[1] * g[5]) / d, (g[3] * g[2] + (1 - g[0]) * g[5]) / d, 1];
    // (one of just half a turn goes round to the left. Until Fri 25 Dec 2026 its last digit told which way round, and in the page that a link opened a copy about a 2-fold point came the other way)
    const T = plane.toOrigin(plane.unit(p[2] < 0 && plane.kappa >= 0 ? p.map((v) => -v) : p)), M = mul(mul(T, g), plane.inv(T)), round = Math.atan2(M[3], M[0]), angle = round < HALF - Math.PI ? round + 2 * Math.PI : round;
    A = mul(mul(plane.inv(T), TURN), T).map((v) => v * angle); k = -angle * angle;
  } else {
    k = c > 1 + 1e-9 ? Math.acosh(c) ** 2 : c < 1 - 1e-9 ? -(Math.acos(c) ** 2) : 0;
    const w = Math.sqrt(Math.abs(k)), f = w < 1e-7 ? 1 : (k > 0 ? Math.sinh(w) : Math.sin(w)) / w;
    A = g.map((v, i) => (v - back[i]) / (2 * f));
  }
  const A2 = mul(A, A);
  return (s) => (s <= 0 ? I3 : s >= 1 ? g : power(A, A2, k, s));
}

export function partWay(plane, g) {
  if (det(g) > 0) return straightWay(plane, g);
  // turned over: the slide along its line that is left when the mirror is taken off, and the card's own turn
  const { n, c } = axisOf(plane, g), J = plane.kappa > 0 ? [n[0], n[1], -n[2]] : plane.kappa < 0 ? n : [n[0], n[1], -c];
  const flip = (x) => { const k = 1 - x; return [1 - k * n[0] * J[0], -k * n[0] * J[1], -k * n[0] * J[2], -k * n[1] * J[0], 1 - k * n[1] * J[1], -k * n[1] * J[2], -k * n[2] * J[0], -k * n[2] * J[1], 1 - k * n[2] * J[2]]; };
  const slide = straightWay(plane, mul(g, flip(-1)));
  return (s) => (s <= 0 ? I3 : s >= 1 ? g : mul(slide(s), flip(Math.cos(Math.PI * s))));
}

/** What a motion does, for the words of a caption and for what may be counted. */
export function kindOf(plane, g) {
  const over = det(g) < 0;
  if (over) {
    const { n, c } = axisOf(plane, g), J = plane.kappa > 0 ? [n[0], n[1], -n[2]] : plane.kappa < 0 ? n : [n[0], n[1], -c], M = mul(g, I3.map((e, i) => e - 2 * n[Math.floor(i / 3)] * J[i % 3])), was = kindOf(plane, M);
    const length = plane.kappa < 0 ? was.angle || 0 : was.length || 0;
    return length > 1e-6 ? { kind: 'glide', length } : { kind: 'mirror' };
  }
  const x = (g[0] + g[4] + g[8] - 1) / 2;
  if (x < 1 - 1e-9) return { kind: 'turn', angle: Math.acos(Math.max(-1, x)) };
  if (!plane.kappa) { const l = Math.hypot(g[2], g[5]); return l > 1e-9 ? { kind: 'slide', length: l } : { kind: 'none' }; }
  if (plane.kappa > 0 && x > 1 + 1e-9) return { kind: 'slide', length: Math.acosh(x) };
  let d = 0;
  for (let i = 0; i < 9; i++) d = Math.max(d, Math.abs(g[i] - I3[i]));
  return d > 1e-6 ? { kind: 'limit' } : { kind: 'none' };
}

export { apply, mul, det, I3 };
