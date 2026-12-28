// surface-shapes-polyhedra.js — the drawings that are made of flat faces: the regular solids, the four regular stars, uniform
// polyhedra that pass through themselves, polyhedra with holes, and regular maps in flat triangles. And a flat Klein bottle, which is
// made of three round pipes.
//
// A polyhedron is its faces, each the ring of its corners; surface-solid.js rounds its edges by a hair. The corners are the orbits of
// a few points, and the faces are told in one of three ways: as levels (all corners at one height along some direction, in turn, or
// every second one next, which makes a star), as orbits of a few faces under a group of turns, or as what is left of solids that are
// put together face to face.

import { add3 as add, sub3 as sub, scale3 as mul, dot3 as dot, cross3 as cross, norm3 as norm, len3 as len } from './gl-math.js';
import { solidMesh, crossingsOfFaces, facesOf } from './surface-solid.js';

const { PI, SQRT2, abs, cos, sin, sqrt, atan2 } = Math, TAU = 2 * PI, PHI = (1 + sqrt(5)) / 2, NO_SEAMS = () => [];

// ---------------------------------------------------------------------------------------------------------------
// Corners.

const once = (P) => P.filter((p, i) => P.findIndex((q) => len(sub(p, q)) < 1e-6) === i);
/** A point with its signs changed in every way; with its three numbers moved round as well; and with them in every order. */
const signs = ([x, y, z]) => once([0, 1, 2, 3, 4, 5, 6, 7].map((s) => [s & 1 ? -x : x, s & 2 ? -y : y, s & 4 ? -z : z]));
const cycles = ([x, y, z]) => once([[x, y, z], [y, z, x], [z, x, y]].flatMap(signs));
const orders = (p) => once([...cycles(p), ...cycles([p[1], p[0], p[2]])]);

const TETRA = [[1, 1, 1], [1, -1, -1], [-1, 1, -1], [-1, -1, 1]], ANTI = TETRA.map((p) => mul(p, -1));
const OCTA = cycles([1, 0, 0]), CUBE = signs([1, 1, 1]), CUBOCTA = orders([1, 1, 0]), TRUNC_OCTA = orders([0, 1, 2]);
const RHOMBICUBOCTA = orders([1, 1, 1 + SQRT2]), TRUNC_CUBOCTA = orders([1, 1 + SQRT2, 1 + 2 * SQRT2]);
const ICOSA = cycles([0, 1, PHI]), DODECA = [...CUBE, ...cycles([0, PHI, 1 / PHI])], ICOSIDODECA = [...cycles([0, 0, 2 * PHI]), ...cycles([PHI, 1, PHI * PHI])];

// ---------------------------------------------------------------------------------------------------------------
// Faces.

/**
 * The corners of V that stand highest along n (k = 0), or at the next height (1), and so on: one flat ring, counter-clockwise for who
 * looks from the end of n. step 2: every second one next, a star.
 */
function level(V, n, k = 0, step = 1) {
  const u = norm(n), high = V.map((p) => dot(p, u)), h = high.filter((x, i) => high.findIndex((y) => abs(x - y) < 1e-6) === i).sort((a, b) => b - a)[k];
  const on = V.filter((_, i) => abs(high[i] - h) < 1e-6), m = mul(on.reduce(add), 1 / on.length), a = sub(on[0], m), b = cross(u, a);
  const turn = (p) => atan2(dot(sub(p, m), b), dot(sub(p, m), a));
  on.sort((p, q) => turn(p) - turn(q));
  return on.map((_, i) => on[(i * step) % on.length]);
}
const levels = (ways, V, k, step) => ways.map((n) => level(V, n, k, step));
/** One of every two opposite ways. */
const half = (ways) => ways.filter((n) => (n[0] || n[1] || n[2]) > 0);

const keyOf = (ring) => ring.map((p) => p.map((x) => Math.round(1e4 * x)).join()).sort().join(' ');
/** The faces that a few of them become under the turns of a group, each once. */
const spread = (G, faces) => [...new Map(faces.flatMap((f) => G.map((g) => f.map(g))).map((f) => [keyOf(f), f])).values()];
/** The 12 turns of the tetrahedron, the 24 of the cube, and the 6 of a three-sided prism about z. */
const T12 = TETRA.flatMap(([a, b, c]) => [([x, y, z]) => [a * x, b * y, c * z], ([x, y, z]) => [a * y, b * z, c * x], ([x, y, z]) => [a * z, b * x, c * y]]);
const O24 = [...T12, ...T12.map((g) => ([x, y, z]) => g([y, -x, z]))];
const D6 = [0, 1, 2].flatMap((k) => [1, -1].map((s) => { const c = cos((TAU * k) / 3), n = sin((TAU * k) / 3); return ([x, y, z]) => [c * x - n * s * y, n * x + c * s * y, s * z]; }));

/** What is left of solids that are put together face to face: the faces that belong to one of them alone. */
function outside(faces) {
  const n = new Map();
  for (const f of faces) n.set(keyOf(f), (n.get(keyOf(f)) || 0) + 1);
  return faces.filter((f) => n.get(keyOf(f)) === 1);
}
/** The solid whose corners are the i of V and the j of W that stand highest along n. */
function piece(n, V, i, W, j) {
  const top = (P, k) => P.slice().sort((p, q) => dot(q, n) - dot(p, n)).slice(0, k), P = [...top(V, i), ...top(W, j)], out = new Map();
  for (const a of P) for (const b of P) for (const c of P) {
    const u = cross(sub(b, a), sub(c, a));
    if (len(u) > 1e-6 && P.every((p) => dot(sub(p, a), u) < 1e-6)) { const f = level(P, u); out.set(keyOf(f), f); }
  }
  return [...out.values()];
}

// ---------------------------------------------------------------------------------------------------------------
// The five regular solids, and one with its corners cut off.

const tetrahedron = () => levels(ANTI, TETRA), cube = () => levels(OCTA, CUBE), octahedron = () => levels(CUBE, OCTA);
const dodecahedron = () => levels(ICOSA, DODECA), icosahedron = () => levels(DODECA, ICOSA);
const TRUNC_TETRA = spread(T12, [[[3, 1, 1]]]).flat();
const truncTetra = () => [...levels(TETRA, TRUNC_TETRA), ...levels(ANTI, TRUNC_TETRA)];

// ---------------------------------------------------------------------------------------------------------------
// Stars.

const stellatedDodeca = () => levels(ICOSA, ICOSA, 1, 2), greatDodeca = () => levels(ICOSA, ICOSA, 1);
const greatStellated = () => levels(ICOSA, DODECA, 1, 2), greatIcosa = () => levels(DODECA, ICOSA, 1);
const dodecadodeca = () => [...levels(ICOSA, ICOSIDODECA, 0, 2), ...levels(ICOSA, ICOSIDODECA, 1)];
const ditrigonal = () => [...levels(ICOSA, DODECA, 0, 2), ...levels(DODECA, DODECA, 1)];
const heptahedron = () => [...levels(TETRA, OCTA), ...levels(half(OCTA), OCTA, 1)];
const octahemi = () => [...levels(CUBE, CUBOCTA), ...levels(half(CUBE), CUBOCTA, 1)];
const cubohemi = () => [...levels(OCTA, CUBOCTA), ...levels(half(CUBE), CUBOCTA, 1)];
const cubicubocta = () => [...levels(OCTA, RHOMBICUBOCTA), ...levels(OCTA, RHOMBICUBOCTA, 1), ...levels(CUBE, RHOMBICUBOCTA)];

// ---------------------------------------------------------------------------------------------------------------
// Regular maps.

const kleinTetra = () => spread(T12, [
  [[5, -6, 4], [6, -4, 5], [4, -5, 6]], [[4, -3, 4], [4, -4, 3], [3, -4, 4]], [[4, -5, 6], [6, -4, 5], [-3, 4, 4]],
  [[4, -4, 3], [4, -3, 4], [5, 6, -4]], [[4, -5, 6], [3, -4, 4], [-3, -4, -4]], [[4, -3, 4], [6, -4, 5], [6, 4, -5]],
]);
const TRI = 1.839286755214161, IRT = 1 / TRI;
const kleinSnub = () => spread(O24, [[[1, IRT, TRI], [IRT, TRI, 1], [TRI, 1, IRT]], [[1, IRT, TRI], [-IRT, 1, TRI], [IRT, TRI, 1]], [[1, IRT, TRI], [-IRT, 1, TRI], [1, -IRT, -TRI]]]);
const gordan = () => [...levels(OCTA, TRUNC_OCTA), ...spread(O24, [[[0, 1, 2], [1, 0, 2], [-1, -2, 0], [-2, -1, 0]], [[1, 0, 2], [2, 0, 1], [0, -2, -1], [-1, -2, 0]]])];
const dyck = (s = 2.5) => spread(T12, [[[s, 0, 0], [0, s, 0], [0, 0, s]], [[-1, 0, 0], [0, -1, 0], [0, 0, -1]], [[-s, 0, 0], [0, -s, 0], [0, 0, 1]], [[1, 0, 0], [0, 1, 0], [0, 0, -s]]]);
const grunbaum = () => spread(O24, [[[1, 2, 6], [2, 6, 1], [6, 1, 2]], [[1, 2, 6], [2, 6, 1], [-2, 1, 6]], [[2, -1, 6], [-1, 6, 2], [6, 2, -1]], [[2, -1, 6], [-1, 6, 2], [-2, 6, -1]]]);
function hurwitz() {
  const B = [[15.4001, -7.0629, 2.8252], [-2.1462, 13.3247, 0.1947], [9.3387, -11.6614, 4.7984], [9.3217, -18.216, 16.2271], [22.632, -3.3891, -9.9525], [-1.3639, -24.8139, 20.7038], [18.2595, 2.4738, 3.7805], [5.9085, -20.877, 9.5477], [-22.6922, -15.0609, 17.038], [10.9074, -23.5009, 20.4158], [32.9561, 6.3004, 1.2867], [14.4952, -11.1575, 14.2691]];
  const third = [0, 1, 2].map((k) => D6[2 * k]), over = [0, 1, 2].map((k) => D6[2 * k + 1]), V = B.flatMap((p) => [...third, ...over].map((g) => g(p)));
  const F = '0 10 6,0 6 12,0 18 10,0 12 24,0 30 18,0 24 42,0 42 30,6 13 12,6 40 13,6 22 40,12 39 24,12 13 14,18 30 32,18 48 36,18 32 56,18 56 48,24 29 42,24 39 60,24 60 47,30 42 54,30 31 32,36 48 66,36 66 63,42 62 54,42 65 62,48 56 51,48 68 66,48 58 68,54 62 71,66 68 67';
  return spread(D6, facesOf(V, F.split(',').map((f) => f.split(' ').map(Number))));
}
function booleStott(away = 0.6) {
  const h = sqrt(0.8), w = sqrt(15 / 48), E = [[h, 0, 0, 0], ...TETRA.map((p) => [-h / 4, ...mul(p, w)])], top = (5 * h) / 4, eye = top * (1 + away);
  const at = (i, j) => { const [x, ...p] = E[i].map((v, k) => v - E[j][k]); return mul(p, (eye - top) / (eye - x)); }, F = [];
  for (let i = 0; i < 5; i++) for (let j = i + 1; j < 5; j++) for (let k = 0; k < 5; k++) for (let l = k + 1; l < 5; l++) if (new Set([i, j, k, l]).size === 4) F.push([at(i, k), at(i, l), at(j, l), at(j, k)]);
  return F;
}

// ---------------------------------------------------------------------------------------------------------------
// With holes.

const halfTurn = [(p) => p, ([x, y, z]) => [-x, -y, z]];
const digits = (words) => words.split(' ').map((w) => [...w].map((c) => parseInt(c, 36)));
function szilassi() {
  const V = halfTurn.flatMap((g) => [[-12, 0, 12], [-2, 5, -8], [0, 12.6, -12], [3.75, 3.75, -3], [7, 2.5, 2], [7, 0, 2], [4.5, -2.5, 2]].map(g));
  return spread(halfTurn, facesOf(V, digits('013d47 0129cb 3a89cd 456bcd')));
}
function csaszar() {
  const V = [[4 * sqrt(15), 0, 0], [0, 8, 4], [-1, 2, 11], [1, -2, 11], [0, -8, 4], [-4 * sqrt(15), 0, 0], [0, 0, 20]];
  return facesOf(V, digits('051 031 134 023 046 436 356 504 524 421 532 516 126 206'));
}
function diplotorus(n = 8, d = 2, a = 5, h = 1) {
  const A = (k) => [cos((TAU * k) / n), sin((TAU * k) / n), 0], B = (k) => [cos((PI * (a + 1 + 2 * k)) / n), sin((PI * (a + 1 + 2 * k)) / n), h];
  return Array.from({ length: n }, (_, k) => [0, d].flatMap((e) => [[A(k), A(k + 1), B(k - e)], [B(k - e), A(k + 1), B(k + 1 - e)]])).flat();
}
function dodecaRing() {
  let solid = dodecahedron();
  const a = norm(ICOSA[0]), out = [], b = norm([0, -1, PHI]);
  for (const n of [norm([0, 1, PHI]), norm([0, 1, PHI]), b, b].flatMap((v, i, L) => [v]).concat([norm([0, -1, -PHI]), norm([0, -1, -PHI]), mul(b, -1), mul(b, -1)])) {
    out.push(...solid);
    const h = Math.max(...solid.flat().map((p) => dot(p, n)));
    solid = solid.map((ring) => ring.map((p) => sub(p, mul(n, 2 * (dot(p, n) - h)))).reverse());
  }
  return outside(out);
}
const stewart2 = () => outside([
  ...CUBE.filter(([x, y, z]) => !(x * y * z > 0 && (x > 0 || y > 0))).flatMap((g) => piece(g, TRUNC_OCTA, 6, OCTA, 3)),
  ...OCTA.flatMap((a) => piece(a, TRUNC_OCTA, 4, OCTA, 1)),
]);
const stewart7 = () => outside([...OCTA.flatMap((a) => piece(a, TRUNC_CUBOCTA, 8, RHOMBICUBOCTA, 4)), ...CUBOCTA.flatMap((e) => piece(e, TRUNC_CUBOCTA, 4, RHOMBICUBOCTA, 4))]);
function torculo(n = 12, m = 8, r = 0.26) {
  const q = r / cos(PI / m), at = (i, j) => { const u = (TAU * (i + 0.5)) / n, v = (TAU * (j + 0.5)) / m, d = 1 + q * cos(v); return [d * cos(u), d * sin(u), q * sin(v)]; }, F = [];
  for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) F.push([at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)]);
  return F;
}
function origami() {
  const V = halfTurn.flatMap((g) => [[-0.40126, -0.59971, -0.21301], [-0.74004, -0.03494, -0.17337], [-0.04733, 0.73907, -0.16861], [0.56819, -0.4333, -0.00862], [-0.62117, -0.038, -0.00546], [-0.49006, 0.16431, 0.37728]].map(g));
  return facesOf(V, digits('015 048 05b 061 076 087 0b4 127 162 178 189 195 237 26a 283 298 2a9 349 384 39a 3ab 3b7 459 4a5 4ba 56b 5a6 67b'));
}

// ---------------------------------------------------------------------------------------------------------------
// One-sided, and other spheres.

const lettered = (pts, words) => words.split(' ').map((w) => [...w].map((c) => pts[c]));
const C3 = [(p) => p, ([x, y, z]) => [z, x, y], ([x, y, z]) => [y, z, x]];
const boy9 = () => spread(C3, lettered({ a: [-2, 0, 0], b: [0, -2, 0], c: [0, 0, -2], e: [1, -1, 2], f: [2, 1, -1], g: [-1, 1, 0], h: [0, -1, 1], i: [1, 0, -1] }, 'abc abh ahe aei aig gif'));
const cervone = () => lettered({ a: [-2, 0, 0], b: [0, 0, 0], c: [1, 0, 0], d: [0, 1, 0], e: [-2, -1, 2], f: [1, -1, 2], g: [1, 1, 2], h: [0, 3, 2], i: [-3 / 8, 0, 1 / 2], j: [1 / 2, 1 / 4, 1], k: [-1 / 4, 7 / 12, 7 / 6], l: [0, 3 / 4, 7 / 6], m: [1 / 4, 0, 1 / 2] },
  'abk bgk bgj bij gfj adl akl cdl flm clm hij ehi bci cim fim efi hkl hjl fjl ghk abe bef bcf cfg cgh cdh adh aeh');
const jessen = () => spread(T12, [[[2, 1, 0], [0, 2, 1], [1, 0, 2]], [[-2, 1, 0], [0, 2, 1], [-1, 0, 2]], [[2, 1, 0], [-2, 1, 0], [0, 2, 1]]]);
function schoenhardt(turn = 30, h = 1.4) {
  const A = (i) => [cos((TAU * i) / 3), sin((TAU * i) / 3), 0], B = (i) => [cos((TAU * i) / 3 + (turn * PI) / 180), sin((TAU * i) / 3 + (turn * PI) / 180), h];
  return [[A(2), A(1), A(0)], [B(0), B(1), B(2)], ...[0, 1, 2].flatMap((i) => [[A(i), A(i + 1), B(i + 1)], [A(i), B(i + 1), B(i)]])];
}

// ---------------------------------------------------------------------------------------------------------------

/** The same faces, turned so that n points up. */
function stood(n, faces) {
  const e = norm(n), a = norm(cross(abs(e[2]) < 0.999 ? [0, 0, 1] : [1, 0, 0], e)), b = cross(e, a);
  return faces.map((ring) => ring.map((p) => [dot(p, a), dot(p, b), dot(p, e)]));
}
/** How far a drawing reaches from the middle of its box: what the stage gives every drawing alike (surface-mesh.js, framed). */
const reach = (P) => { const mid = [0, 1, 2].map((k) => (Math.min(...P.map((p) => p[k])) + Math.max(...P.map((p) => p[k]))) / 2); return Math.max(...P.map((p) => len(sub(p, mid)))); };
/** A drawing of flat faces: `round` how far from an edge a face begins to bend, as a share of the drawing's own reach. */
function solid(id, faces, eye, { up = null, round = 0.04, crosses = false, ...more } = {}) {
  let own = null;
  const made = () => own || (own = { F: up ? stood(up, faces()) : faces() }, own.r = round * reach(own.F.flat()), own);
  return [id, { id, closed: true, sides: 2, front: 1, mesh: () => solidMesh(made().F, { round: made().r }), seams: crosses ? () => crossingsOfFaces(made().F, made().r) : NO_SEAMS, eye, lab: { faces, up, round, crosses }, ...more }];
}

export const POLYHEDRA = Object.fromEntries([
  solid('tetrahedron', tetrahedron, { az: -26, el: 24 }),
  solid('cube', cube, { az: -28, el: 26 }),
  solid('octahedron', octahedron, { az: -24, el: 24 }),
  solid('dodecahedron', dodecahedron, { az: -22, el: 24 }),
  solid('icosahedron', icosahedron, { az: -22, el: 24 }),
  solid('trunc_tetra', truncTetra, { az: -26, el: 24 }),
  solid('stellated_dodeca', stellatedDodeca, { az: -22, el: 24 }, { round: 0.03, crosses: true }),
  solid('great_dodecahedron', greatDodeca, { az: -20, el: 25 }, { round: 0.03, crosses: true }),
  solid('great_icosahedron', greatIcosa, { az: -22, el: 24 }, { round: 0.02, crosses: true }),
  solid('great_stellated', greatStellated, { az: -22, el: 24 }, { round: 0.02, crosses: true }),
  solid('dodecadodeca', dodecadodeca, { az: 10, el: 15 }, { round: 0.03, crosses: true }),
  solid('ditrigonal', ditrigonal, { az: -22, el: 24 }, { round: 0.03, crosses: true }),
  solid('heptahedron', heptahedron, { az: 20, el: 20 }, { sides: 1, crosses: true }),
  solid('octahemioctahedron', octahemi, { az: -22, el: 24 }, { crosses: true }),
  solid('cubohemioctahedron', cubohemi, { az: -22, el: 24 }, { sides: 1, crosses: true }),
  solid('cubicuboctahedron', cubicubocta, { az: 20, el: 20 }, { crosses: true }),
  solid('klein_tetra', kleinTetra, { az: 25, el: 30 }, { round: 0.03 }),
  solid('klein_snub', kleinSnub, { az: 15, el: 10 }, { crosses: true }),
  solid('gordan_tunnels', gordan, { az: -20, el: 35 }, { crosses: true }),
  solid('dyck_octahedra', () => dyck(), { az: 20, el: 25 }, { crosses: true }),
  solid('grunbaum_g5', grunbaum, { az: 5, el: 10 }),
  solid('hurwitz_g7', hurwitz, { az: 60, el: 30 }, { round: 0.015 }),
  solid('boole_stott', () => booleStott(), { az: 108, el: 36 }),
  solid('szilassi', szilassi, { az: -20, el: 15 }),
  solid('csaszar', csaszar, { az: -20, el: 10 }),
  solid('diplotorus', () => diplotorus(), { az: 10, el: 45 }),
  solid('dodeca_ring', dodecaRing, { az: 70, el: 12 }, { round: 0.02 }),
  solid('stewart_g2', stewart2, { az: 30, el: -10 }),
  solid('stewart_g7', stewart7, { az: 35, el: 30 }, { round: 0.03 }),
  solid('torculo', () => torculo(), { az: 10, el: 35 }, { round: 0.02 }),
  solid('origami_genus2', origami, { az: 60, el: 30 }, { round: 0.02 }),
  solid('boy9', boy9, { az: 80, el: 40 }, { sides: 1, crosses: true }),
  solid('cervone', cervone, { az: -20, el: 45 }, { sides: 1, crosses: true, round: 0.02 }),
  solid('jessen', jessen, { az: 20, el: 20 }),
  solid('schoenhardt', () => schoenhardt(), { az: 0, el: 20 }),
  solid('pillow_tetra', tetrahedron, { az: -26, el: 24 }),
]);
