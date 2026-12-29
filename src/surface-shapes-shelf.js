// surface-shapes-shelf.js: surfaces given by an equation, for the glass case of a mathematical institute (pure: no page, no GL).
//
// Two cubics with the straight lines on them; a hyperboloid and a saddle, which are made of straight lines; the roots of a complex number, each on its own floor;
// a curve in the plane of two complex numbers; and a horn that can be filled with paint and not painted. Each is laid out in charts by its own formula. A straight
// line on a sheet is given by its two ends alone: the sheet is under all of it.

import { smoothstep } from './gl-math.js';

const { PI, SQRT1_2, acos, acosh, atan2, cos, cosh, floor, hypot, max, pow, sin, sinh, sqrt } = Math, TAU = 2 * PI, DEG = PI / 180;
const NO_SEAMS = () => [], times = (n, f) => Array.from({ length: n }, (_, i) => f(i)), straight = (p, q) => ({ closed: false, points: [p, q] });
/** f of one number, asked once for each. */
const once = (f) => { const known = new Map(); return (t) => { let p = known.get(t); if (p === undefined) known.set(t, (p = f(t))); return p; }; };

// ---------------------------------------------------------------------------------------------------------------
// The cubics x^2 + y^2 + z^2 + xyz = c, with the symmetry of a tetrahedron (William Goldman, A remarkable family of affine cubics: x, y and -z are the traces of two
// matrices A and B and of AB, and c - 2 is that of their commutator). For c from 0 to 4 there is a ball in the middle and four sheets round it. At 4 they touch it in
// four points, and that is Cayley's cubic. Beyond they are one sheet with four legs, and at 20 that is Clebsch's. Both stand here the same way up.

/** A point of the cubics' own axes, stood up: the leg (-1, -1, -1) upwards, and the other three to stand on. */
const S2 = SQRT1_2, S3 = sqrt(1 / 3), S6 = sqrt(1 / 6), stood = (x, y, z) => [S2 * (z - y), S6 * (y + z - 2 * x), -S3 * (x + y + z)];
/** Where the ray from the middle through (x, y, z) first meets the cubic, stood up. (One over how far that is solves an equation of the third degree: Viète's cosine.) */
function onCubic(c, x, y, z) {
  const a = sqrt((x * x + y * y + z * z) / (3 * c)), w = (x * y * z) / (2 * c * a * a * a), r = 1 / (2 * a * (w < 1 ? cos(acos(max(-1, w)) / 3) : cosh(acosh(w) / 3)));
  return stood(r * x, r * y, r * z);
}

// Clebsch's cubic (Alfred Clebsch, 1871): x0 + ... + x4 = 0 and x0^3 + ... + x4^3 = 0, here with the plane x4 = 0 at infinity, and three of its 27 straight lines in it. All
// 27 are real, and the other 24 are drawn: twelve like z = 2, x + y = 4, by threes through four points, and twelve like z = sqrt 20, y = -(2 + sqrt 5) x. It is a sphere
// less four points, for the legs run on for ever. (The plaster of the institutes, Schilling VII, 1, after Adolf Weiler's model of 1872, has x4 = -2 x3 at infinity, and so
// have the usual pictures: there all 27 lines are in reach, and it is a surface with three handles and one end, oooi.) The ball of radius sqrt 60 cuts the legs off at right
// angles: a ray from the middle meets the sheet once up to there, and there it only touches it. (So it can be laid out along those rays. As a level set it took six times as
// long to make.)
/** The way that leaves the axis of the leg (-1, -1, -1) at the angle p, t round it. */
const from = (t, p) => { const a = S2 * sin(p) * cos(t), b = S6 * sin(p) * sin(t), c = S3 * cos(p); return [-2 * b - c, b - a - c, b + a - c]; };
/** At which angle the mouth of the leg is. */
const mouthAt = once((t) => {
  let a = 0, b = 1;
  for (let i = 0; i < 40; i++) { const m = (a + b) / 2, [x, y, z] = from(t, m); if (x * y * z < -1 / sqrt(135)) a = m; else b = m; }
  return b;
});
const clebsch = () => [[1, 1, 1], [1, -1, -1], [-1, 1, -1], [-1, -1, 1]].map(([i, j, k]) => ({ name: 'leg', u: [0, TAU], v: [0, 1], n: [72, 20], wrapU: true, f: (t, s) => {
  // from the mouth to where another leg is as near
  const a = mouthAt(t), b = atan2(sqrt(2), max(sin(t), sin(t + TAU / 3), sin(t - TAU / 3))), [x, y, z] = from(t, a + (b - a) * s * s);
  return onCubic(20, i * x, j * y, k * z);
} }));
function clebschLines() {
  const G = 2 + sqrt(5), H = sqrt(20), out = [];
  for (let k = 0; k < 3; k++) for (const s of [1, -1]) for (const [x, y, z, a, b] of [[2, 2 * s, 2 * s, 1, -s], [-2, -2 * s, 2 * s, 1, -s], [0, 0, s * H, 1, -s * G], [0, 0, s * H, G, -s]]) {
    // (x, y, z: the point of the line that is nearest to the middle; a, b: its way; k: the axis that takes z. It ends a hair inside the cut)
    const far = sqrt((59.2 - x * x - y * y - z * z) / (a * a + b * b)), end = (t) => { const p = [0, 0, 0]; p[k] = z; p[(k + 1) % 3] = x + t * a; p[(k + 2) % 3] = y + t * b; return stood(...p); };
    out.push(straight(end(-far), end(far)));
  }
  return out;
}

// Cayley's cubic (Arthur Cayley, A memoir on cubic surfaces, 1869), the closed piece of it. No other cubic has four nodes, and none has more. The piece is the pillow 2222
// itself: (a, b) -> (2 cos a, 2 cos b, -2 cos(a + b)) lays the torus on it twice, and the nodes are its half turns. The net on it is the torus's own: where a, b or
// a + b is 0, 60, 120 or 180 degrees. At 0 and 180 those are the six straight lines that join the nodes, and between them lie six ellipses, where x, y or z is 1 or -1. (Bare,
// it was taken for a tetrahedron with flat sides. The mesh is not laid out by that map, which crowds round the nodes: its points are those of the flat tetrahedron, pushed out
// along their rays, in a chart for each corner of each face. Its columns all run into the node, and it is lit well up to the very point.)
const NODES = [[2, 2, -2], [2, -2, 2], [-2, 2, 2], [-2, -2, -2]];
const cayley = () => NODES.flatMap((A, i) => times(3, (j) => {
  const others = NODES.filter((_, m) => m !== i), B = others[j], C = others[(j + 1) % 3];
  return { name: 'corner', u: [0, 1], v: [0, 1], n: [24, 22], f: (t, s) => {
    // from the corner A to a line that goes from the middle of A B by way of the middle of the face to that of A C
    const b = s * (t < 0.5 ? 1 / 2 - t / 3 : (2 - 2 * t) / 3), c = s * (t < 0.5 ? (2 * t) / 3 : 1 / 6 + t / 3), a = 1 - b - c;
    return onCubic(4, a * A[0] + b * B[0] + c * C[0], a * A[1] + b * B[1] + c * C[1], a * A[2] + b * B[2] + c * C[2]);
  } };
}));
const cayleyNet = () => [
  ...NODES.flatMap((p, i) => NODES.slice(i + 1).map((q) => straight(stood(...p), stood(...q)))),
  ...times(6, (i) => ({ closed: true, points: times(120, (j) => {
    const a = (i < 3 ? 60 : 120) * DEG, b = (TAU * j) / 120, p = [0, 0, 0];
    p[i % 3] = 2 * cos(a); p[(i + 1) % 3] = 2 * cos(b); p[(i + 2) % 3] = -2 * cos(a + b);
    return stood(...p);
  }) })),
];

// ---------------------------------------------------------------------------------------------------------------
// Made of straight lines, in two ways.

// Hyperboloid of one sheet: a slanted line turned about an upright one (Christopher Wren, 1669), and the lattice of straight bars of Vladimir Shukhov's water tower
// (Nizhny Novgorod, 1896). It is cut off where it is twice as wide as at the waist: a bar has gone 60 degrees round by then, and the bars of both kinds meet on either rim.
const SLANT = 1.3, HIGH = SLANT * sqrt(3), BARS = 15;
const hyperboloid = () => [{ name: 'sheet', f: (u, z) => { const r = hypot(1, z / SLANT); return [r * cos(u), r * sin(u), z]; }, u: [0, TAU], v: [-HIGH, HIGH], n: [108, 44], wrapU: true }];
const bars = () => times(2 * BARS, (i) => {
  const a = (TAU * i) / BARS, way = i < BARS ? 1 : -1, end = (z) => { const t = (way * z) / SLANT; return [cos(a) - t * sin(a), sin(a) + t * cos(a), z]; };
  return straight(end(-0.99 * HIGH), end(0.99 * HIGH));
});

// Saddle, z = x^2 - y^2 (a hyperbolic paraboloid), and monkey saddle, z = x^3 - 3xy^2, with a third way down for the tail (both in David Hilbert and Stefan Cohn-Vossen,
// Anschauliche Geometrie, 1932): r^k cos kt over a disc. A turn by 1/k of a circle takes it into itself, and half as much together with z -> -z: so it stands for the
// rosettes of order k and 2k. The saddle is made of straight lines as well, and seven of each kind are drawn; on the monkey saddle there are three, through its middle.
const saddle = (k, h) => [{ name: 'disc', f: (t, r) => [r * cos(t), r * sin(t), h * pow(r, k) * cos(k * t)], u: [0, TAU], v: [0, 1], n: [48 * k + 48, 32], wrapU: true, pole0: true }];
const rulings = (h) => () => times(14, (i) => {
  const c = (floor(i / 2) - 3) / 4, far = 0.99 * sqrt(1 - c * c), end = (u) => [SQRT1_2 * (u + c), (i % 2 ? 1 : -1) * SQRT1_2 * (u - c), 2 * h * u * c];
  return straight(end(-far), end(far));
});
const level = () => times(3, (i) => { const t = PI / 6 + (i * PI) / 3, x = 0.99 * cos(t), y = 0.99 * sin(t); return straight([-x, -y, 0], [x, y, 0]); });

// ---------------------------------------------------------------------------------------------------------------
// Of one complex number, and of two.

// The n-th root w of z, on n floors over the disc of z (Bernhard Riemann, in his thesis, 1851). Once round the middle leads to the next floor, and n times home: a circle that does
// so is drawn. The sheet is the plane of w, and a turn of that by 1/n leads from floor to floor: divided by it the sheet is the disc, with a cone point of order n where all floors
// meet. The height is the real part of w, as in most plots of it. So the floors pass through each other, in space and not on the surface, along the red lines. (The
// chart begins a little beside t = 0: two floors cross at t and -t, and the two points of the rim there would be welded. And a red line is drawn out to the rim and back, a
// hair beside itself: the stage puts a bead where a line ends, and here that is the branch point alone.)
const rootAt = (n, h, t, r) => [pow(r, n) * cos(n * t), pow(r, n) * sin(n * t), h * r * cos(t)];
const root = (n, h) => [() => [{ name: 'floors', f: (t, r) => rootAt(n, h, t, r), u: [0.0137, TAU + 0.0137], v: [0, 1], n: [72 * n, 32], wrapU: true }], {
  front: -1,
  seams: () => times(n - 1, (j) => {
    const out = times(41, (i) => rootAt(n, h, (PI * (j + 1)) / n, i / 40));
    return { closed: false, points: [...out, ...out.map(([x, y, z]) => [x, y + 1e-5, z]).reverse()] };
  }),
  lines: () => [{ closed: true, points: times(80 * n, (i) => rootAt(n, h, (TAU * i) / (80 * n), pow(0.5, 1 / n))) }],
}];

// Calabi-Yau slice: x^5 + y^5 = 1 in the plane of two complex numbers, what is left of the quintic of string theory when two of its coordinates stand still. As Andrew Hanson
// draws it (A construction for computer visualization of certain complex curves, Notices of the AMS 41, 1994): 25 patches, x^5 = cos^2 and y^5 = sin^2 of one complex angle
// a - ih, each with its own two of the fifth roots. It has six handles, and five rings that run on for ever. The paper looks at (Re x, Re y, (Im x + Im y) / sqrt 2). The
// picture of his that everyone knows (CalabiYau5.jpg on Wikimedia Commons) is turned in 4-space besides. RIGHT, UP and AWAY are its axes, in (Re x, Im x, Re y, Im y), found by
// fitting the patches to the colours that they have there. The sides of the patches are drawn, five to a point: on the steel one in Bloomington they are ribs. (It passes
// through itself in space alone, and in so many places that red lines would bury it. So none is given. And the eye stands two degrees to the side: from straight ahead a rib
// of the sheet below showed through as a stray dash.)
const RIGHT = [-0.584, 0.075, 0.761, 0.271], UP = [0.086, -0.785, 0.328, -0.518], AWAY = [-0.134, 0.568, 0.127, -0.802];
const along = (w, x, y, u, v) => w[0] * x + w[1] * y + w[2] * u + w[3] * v;
function quinticAt(i, h, a) {
  const c = cosh(h) * cos(a), d = sinh(h) * sin(a), e = cosh(h) * sin(a), f = -sinh(h) * cos(a);
  const p = pow(hypot(c, d), 0.4), P = 0.4 * (atan2(d, c) + PI * (i % 5)), q = pow(hypot(e, f), 0.4), Q = 0.4 * (atan2(f, e) + PI * floor(i / 5)), x = p * cos(P), y = p * sin(P), u = q * cos(Q), v = q * sin(Q);
  return [along(RIGHT, x, y, u, v), along(AWAY, x, y, u, v), along(UP, x, y, u, v)];
}
const quintic = () => times(25, (i) => ({ name: 'patch ' + i, u: [-1, 1], v: [0, 1], n: [16, 14], f: (h, s) => quinticAt(i, h, (PI / 2) * s) }));
const ribs = () => times(50, (i) => ({ closed: false, points: times(41, (k) => quinticAt(floor(i / 2), 0.985 * (k / 20 - 1), (i % 2) * (PI / 2))) }));

// ---------------------------------------------------------------------------------------------------------------
// One mirror and one end.

// Gabriel's horn (Evangelista Torricelli, 1641: De solido hyperbolico acuto): y = 1 / x from x = 1 on, turned about its axis. What it holds is finite and its skin is not: it can be
// filled with paint and not painted. The mouth is a mirror, and the other way it runs on for ever. (Its axis is tipped up, so that it lies across the picture and fills it. It
// fades from where it is less than a quarter as wide as the mouth: sooner, and it was a short trumpet in a fog.)
const TIP = 32 * DEG;
const horn = () => [{ name: 'horn', f: (u, x) => { const z = sin(u) / x; return [cos(TIP) * x - sin(TIP) * z, cos(u) / x, sin(TIP) * x + cos(TIP) * z]; }, u: [0, TAU], v: [1, 7], n: [96, 64], wrapU: true, left: (u, x) => smoothstep(7, 4.5, x) }];

// ---------------------------------------------------------------------------------------------------------------

const open = (id, az, el, charts, more) => ({ id, closed: false, ends: true, sides: 2, charts, front: 1, eye: { az, el }, ...more });
// (front -1: these charts run clockwise for who stands outside, or above. Two eyes stand where they do for one thing: Cayley's cubic shows all four of its nodes from there, and
// the fourth root its branch point, which a floor hides from the side that is best for the other two)
export const SHELF = {
  clebsch_cubic: open('clebsch_cubic', 36, 30, clebsch, { front: -1, lines: clebschLines }),
  cayley_pillow: { id: 'cayley_pillow', closed: true, weld: true, sides: 2, charts: cayley, front: 1, eye: { az: 52, el: 8 }, seams: NO_SEAMS, lines: cayleyNet },
  hyperboloid: open('hyperboloid', 12, 15, hyperboloid, { lines: bars }),
  saddle: open('saddle', 34, 21, () => saddle(2, 0.7), { front: -1, lines: rulings(0.7) }),
  monkey_saddle: open('monkey_saddle', 27, 29, () => saddle(3, 0.65), { front: -1, lines: level }),
  root_2: open('root_2', 45, 20, ...root(2, 0.9)),
  root_3: open('root_3', 45, 20, ...root(3, 1.1)),
  root_4: open('root_4', -32, 18, ...root(4, 1.3)),
  calabi_yau: open('calabi_yau', 2, 0, quintic, { seams: NO_SEAMS, lines: ribs }),
  gabriels_horn: open('gabriels_horn', -50, 13, horn, { ends: false }),
};
