// surface-shapes-solids.js: solids with flat faces, one for each group of the sphere: each has the symmetries that its signature names,
// and no others (pure: no page, no GL).
//
// A convex solid is told by its corners alone, which are the orbits of a few points under a few moves; its faces are what a sheet drawn
// tight round them makes of itself.

import { add3 as add, sub3 as sub, scale3 as mul, dot3 as dot, cross3 as cross, norm3 as norm, len3 as len } from './gl-math.js';
import { solidMesh, facesOf } from './surface-solid.js';

const { PI, sin, cos, atan, atan2, sqrt, cbrt, min, max } = Math, TAU = 2 * PI, PHI = (1 + sqrt(5)) / 2, NO_SEAMS = () => [];
const range = (n, f) => Array.from({ length: n }, (_, i) => f(i));

// ---------------------------------------------------------------------------------------------------------------
// Corners and faces.

/** The n-th part of a turn about z; the three axes moved round; a quarter turn about z; the half turns about x and z; the mirrors across x, y and z; and the point reflection. */
const turn = (n) => ([x, y, z]) => [x * cos(TAU / n) - y * sin(TAU / n), x * sin(TAU / n) + y * cos(TAU / n), z];
const round3 = ([x, y, z]) => [y, z, x], quarter = ([x, y, z]) => [-y, x, z], flipX = ([x, y, z]) => [x, -y, -z], flipZ = ([x, y, z]) => [-x, -y, z];
const overX = ([x, y, z]) => [-x, y, z], overY = ([x, y, z]) => [x, -y, z], overZ = ([x, y, z]) => [x, y, -z], through = ([x, y, z]) => [-x, -y, -z];

/** Every point that the moves, one after another, make of a few. */
function orbit(points, moves) {
  const out = [], put = (p) => { if (!out.some((q) => len(sub(p, q)) < 1e-6)) out.push(p); };
  points.forEach(put);
  for (let i = 0; i < out.length; i++) for (const g of moves) put(g(out[i]));
  return out;
}

/** The faces of the convex solid with the corners V: the planes through three of them that leave none outside, each the ring of the corners on it. */
function hull(V) {
  const faces = [], n = V.length, done = new Set();
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) for (let k = j + 1; k < n; k++) {
    let u = cross(sub(V[j], V[i]), sub(V[k], V[i])), up = 0, down = 0;
    const l = len(u), on = [];
    if (l < 1e-9) continue;
    u = mul(u, 1 / l);
    const h = dot(u, V[i]);
    for (let q = 0; q < n && !(up && down); q++) { const d = dot(u, V[q]) - h; if (d > 1e-6) up++; else if (d < -1e-6) down++; else on.push(q); }
    if ((up && down) || done.has(on.join())) continue;
    done.add(on.join());
    if (up) u = mul(u, -1);
    const m = mul(on.map((q) => V[q]).reduce(add), 1 / on.length), a = sub(V[on[0]], m), b = cross(u, a), at = (q) => atan2(dot(sub(V[q], m), b), dot(sub(V[q], m), a));
    faces.push(on.sort((p, q) => at(p) - at(q)).map((q) => V[q]));
  }
  return faces;
}

// ---------------------------------------------------------------------------------------------------------------

function durer() {
  const al = 2 * atan(PHI / 2), s = sqrt((2 * (1 - cos(al))) / 3), c = sqrt(1 - s * s), f = 1 - 1 / sqrt(5);
  return hull(orbit([[s, 0, 0.5 * c], [f * s, 0, (1.5 - f) * c]], [turn(3), through]));
}
const associahedron = () => hull(orbit([[0, 0, sqrt(6)], [0, 2, 0], [sqrt(3), 0, sqrt(1.5)]], [turn(3), overY, overZ]));
function snubDodeca() {
  let x = 1;
  for (let i = 0; i < 9; i++) x -= (x ** 3 + 2 * x * x - PHI * PHI) / (3 * x * x + 4 * x);
  const fifth = ([a, b, c]) => [a / (2 * PHI) - (b * PHI) / 2 + c / 2, (a * PHI) / 2 + b / 2 + c / (2 * PHI), -a / 2 + b / (2 * PHI) + (c * PHI) / 2];
  return hull(orbit([[PHI * PHI * (1 - x), PHI * (x + 2 * x * x - PHI * PHI), x]], [fifth, round3]));
}
const TRI = (1 + cbrt(19 - 3 * sqrt(33)) + cbrt(19 + 3 * sqrt(33))) / 3;
const snubCube = () => hull(orbit([[1, 1 / TRI, TRI]], [quarter, round3]));
const kelvin = () => hull(orbit([[0, 1, 2]], [quarter, round3]));
const pyritohedron = (h = 0.5) => hull(orbit([[1, 1, 1], [0, 1 + h, 1 - h * h]], [overX, round3]));
function tetartoid(a = 0.5, b = 1, c = 2) {
  const n = a * a * c - b * c * c, p = n / (a * a - a * b + b * b + a * c - 2 * b * c), q = n / (a * a + a * b + b * b - a * c - 2 * b * c);
  return hull(orbit([[a, b, c], [-p, -p, p], [-q, q, q]], [flipZ, round3]));
}
function weairePhelan() {
  const s = 1 / cbrt(108);
  return hull(orbit([[0, 1 / 4, -1 / 4], [1 / 2 - 1.5 * s, 0.75 * s, -1 / 4], [0, 1 / 2 - 0.75 * s, 1 / 4 - 1.5 * s], [s, 1 / 2 - s, 1 / 4 - s]], [([x, y, z]) => [y, -x, -z], overX]));
}
const disphenoid = (a, b, c) => hull(orbit([[sqrt(b * b + c * c - a * a), sqrt(a * a + c * c - b * b), sqrt(a * a + b * b - c * c)]], [flipX, flipZ]));
const TIP = 259375205, noperthedron = () => hull(orbit([[152024884 / TIP, 0, 210152163 / TIP], [0.6632738028, 0.6106948881, 0.3980949609], [0.8193990033, 0.5298215096, 0.1230614493]], [turn(15), through]));
/** A box that leans: its three edges, and the diagonals of the three faces between two of them. */
function box(a, b, c, ab, ac, bc) {
  const p = (a * a + b * b - ab * ab) / (2 * a), y = sqrt(b * b - p * p), q = (a * a + c * c - ac * ac) / (2 * a), r = ((b * b + c * c - bc * bc) / 2 - p * q) / y;
  const A = [a, 0, 0], B = [p, y, 0], C = [q, r, sqrt(c * c - q * q - r * r)];
  return hull(orbit([add(add(A, B), C), sub(add(A, B), C), add(sub(A, B), C), sub(sub(A, B), C)].map((v) => mul(v, 1 / a)), [through]));
}
function twistedPrism(n, tw, h) {
  const at = (z, off) => range(n, (k) => { const a = (TAU * k) / n + off; return [cos(a), sin(a), z]; }), A = at(-h / 2, (-tw * PI) / 360), B = at(h / 2, (tw * PI) / 360);
  return [A.slice().reverse(), B, ...range(n, (k) => [[A[k], A[(k + 1) % n], B[(k + 1) % n]], [A[k], B[(k + 1) % n], B[k]]]).flat()];
}
function steffen() {
  const V = orbit([[0, -8.5, sqrt(166) / 2], [-5.5, 0, 0], [-1.98248, 0.834943, 3.453972], [6.895595, -4.796312, 0.218428], [0, 0, -1.5 * sqrt(31)]], [flipZ]);
  return facesOf(V, '1');
}

// ---------------------------------------------------------------------------------------------------------------

const reach = (P) => { const mid = [0, 1, 2].map((k) => (min(...P.map((p) => p[k])) + max(...P.map((p) => p[k]))) / 2); return max(...P.map((p) => len(sub(p, mid)))); };
/** A solid: `round` how far from an edge a face begins to bend, as a share of the solid's own reach. */
function solid(id, faces, eye, { round = 0.04, ...more } = {}) {
  let F = null;
  const made = () => F || (F = faces());
  return [id, { id, closed: true, sides: 2, front: 1, mesh: () => solidMesh(made(), { round: round * reach(made().flat()) }), seams: NO_SEAMS, faces, eye, ...more }];
}

export const SOLIDS = Object.fromEntries([
  solid('durer_solid', durer, { az: -14, el: 12 }),
  solid('associahedron', associahedron, { az: 12, el: 18 }),
  solid('snub_dodecahedron', snubDodeca, { az: 8, el: 14 }, { round: 0.025 }),
  solid('snub_cube', snubCube, { az: -22, el: 22 }, { round: 0.03 }),
  solid('weaire_phelan', weairePhelan, { az: 40, el: 22 }),
  solid('kelvin_cell', kelvin, { az: -24, el: 18 }),
  solid('tetartoid', () => tetartoid(), { az: 20, el: 16 }),
  solid('pyritohedron', () => pyritohedron(), { az: -24, el: 20 }),
  solid('disphenoid', () => disphenoid(5, 6, 7), { az: 100, el: 20 }),
  solid('twisted_prism_5', () => twistedPrism(5, 36, 1.5), { az: 15, el: 22 }, { round: 0.02 }),
  solid('twisted_prism_6', () => twistedPrism(6, 30, 1.4), { az: 15, el: 22 }, { round: 0.02 }),
  solid('perfect_box', () => box(271, 106, 103, 255, 266, 101), { az: -30, el: 24 }),
  solid('perfect_box_2', () => box(1120, 1035, 840, 1525, 1400, 969), { az: -30, el: 24 }),
  solid('noperthedron', noperthedron, { az: 10, el: 22 }, { round: 0.012 }),
]);
