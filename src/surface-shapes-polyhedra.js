// surface-shapes-polyhedra.js: drawings that are made of flat faces: the regular solids and the regular stars, uniform polyhedra that
// pass through themselves, regular maps folded in space, polyhedra with holes. And a Klein bottle that is flat in another sense, of
// three round pipes (pure: no page, no GL).
//
// A polyhedron is its faces, each the ring of its corners; surface-solid.js rounds its edges. The corners are the orbits of a few
// points. The faces are told in one of three ways: as levels (all corners at one height along some way, in turn, or every second one
// next, which makes a star), as the orbits of a few faces under a group of turns, or as what is left of solids put together face to face.
//
// Red is where faces pass through each other, never an edge. V - E + F is what makes each of them the surface that it is.

import { add3 as add, sub3 as sub, scale3 as mul, mix3 as mix, dot3 as dot, cross3 as cross, norm3 as norm, len3 as len } from './gl-math.js';
import { solidMesh, crossingsOfFaces } from './surface-solid.js';

const { PI, SQRT2, abs, acos, cos, sin, sqrt, atan2, floor, max, min } = Math, TAU = 2 * PI, PHI = (1 + sqrt(5)) / 2, NO_SEAMS = () => [];

// ---------------------------------------------------------------------------------------------------------------
// Corners.

const once = (P) => P.filter((p, i) => P.findIndex((q) => len(sub(p, q)) < 1e-6) === i);
/** A point with its signs changed in every way; with its three numbers moved round as well; and with them in every order. */
const signs = ([x, y, z]) => once([0, 1, 2, 3, 4, 5, 6, 7].map((s) => [s & 1 ? -x : x, s & 2 ? -y : y, s & 4 ? -z : z]));
const cycles = ([x, y, z]) => once([[x, y, z], [y, z, x], [z, x, y]].flatMap(signs));
const orders = ([x, y, z]) => once([...cycles([x, y, z]), ...cycles([y, x, z])]);

const TETRA = [[1, 1, 1], [1, -1, -1], [-1, 1, -1], [-1, -1, 1]], ANTI = TETRA.map((p) => mul(p, -1));
const OCTA = cycles([1, 0, 0]), CUBE = signs([1, 1, 1]), CUBOCTA = orders([1, 1, 0]), TRUNC_OCTA = orders([0, 1, 2]);
const RHOMBICUBOCTA = orders([1, 1, 1 + SQRT2]), TRUNC_CUBOCTA = orders([1, 1 + SQRT2, 1 + 2 * SQRT2]);
const ICOSA = cycles([0, 1, PHI]), DODECA = [...CUBE, ...cycles([0, PHI, 1 / PHI])], ICOSIDODECA = [...cycles([0, 0, 2 * PHI]), ...cycles([PHI, 1, PHI * PHI])];

// ---------------------------------------------------------------------------------------------------------------
// Faces.

/** The corners of V that stand highest along n (k = 0), at the next height (1), and so on: a flat ring, counter-clockwise for who looks back from the end of n. step 2: every second one next, a star. */
function level(V, n, k = 0, step = 1) {
  const u = norm(n), high = V.map((p) => dot(p, u)), h = high.filter((x, i) => high.findIndex((y) => abs(x - y) < 1e-6) === i).sort((a, b) => b - a)[k];
  const on = V.filter((_, i) => abs(high[i] - h) < 1e-6), m = mul(on.reduce(add), 1 / on.length), a = sub(on[0], m), b = cross(u, a);
  const turn = (p) => atan2(dot(sub(p, m), b), dot(sub(p, m), a));
  on.sort((p, q) => turn(p) - turn(q));
  return on.map((_, i) => on[(i * step) % on.length]);
}
const levels = (ways, V, k, step) => ways.map((n) => level(V, n, k, step));
/** One of every two opposite ways. */
const half = (ways) => ways.filter(([x, y, z]) => (x || y || z) > 0);

const keyOf = (ring) => ring.map((p) => p.map((x) => Math.round(1e4 * x)).join()).sort().join(' ');
/** All that a few faces become under the turns of a group, each once. */
const spread = (G, faces) => [...new Map(faces.flatMap((f) => G.map((g) => f.map(g))).map((f) => [keyOf(f), f])).values()];
/** The half turn about z; the three turns about (1, 1, 1); the six of a three-sided prism about z; the twelve of the tetrahedron; the twenty-four of the cube. */
const C2 = [(p) => p, ([x, y, z]) => [-x, -y, z]], C3 = [(p) => p, ([x, y, z]) => [z, x, y], ([x, y, z]) => [y, z, x]];
const D3 = [1, -1].flatMap((s) => [0, 1, 2].map((k) => { const c = cos((TAU * k) / 3), n = sin((TAU * k) / 3); return ([x, y, z]) => [c * x - n * s * y, n * x + c * s * y, s * z]; }));
const T12 = TETRA.flatMap(([a, b, c]) => C3.map((g) => (p) => { const [x, y, z] = g(p); return [a * x, b * y, c * z]; })), O24 = [...T12, ...T12.map((g) => ([x, y, z]) => g([y, -x, z]))];

/** Faces as words: a letter is a corner, and a digit after it says by which turn of G it is moved. Then all that they become under G. */
const spelt = (G, corners, words) => spread(G, words.split(' ').map((w) => w.match(/[a-z]\d?/g).map((c) => G[c[1] || 0](corners[c[0]]))));

/** What is left of solids put together face to face: the faces that belong to one of them alone. */
function outside(faces) {
  const n = new Map();
  for (const f of faces) n.set(keyOf(f), (n.get(keyOf(f)) || 0) + 1);
  return faces.filter((f) => n.get(keyOf(f)) === 1);
}
/** The solid whose corners are the i of V and the j of W that stand highest along n. */
function piece(n, V, i, W, j) {
  const top = (P, k) => P.slice().sort((p, q) => dot(q, n) - dot(p, n)).slice(0, k), P = [...top(V, i), ...top(W, j)], out = new Map();
  for (const a of P) for (const b of P) for (const c of P) {
    const u = cross(sub(b, a), sub(c, a)), l = len(u);
    if (l < 1e-6 || !P.every((p) => dot(sub(p, a), u) < 1e-6)) continue;
    const key = keyOf([mul(u, 1 / l)]);
    if (!out.has(key)) out.set(key, level(P, u));
  }
  return [...out.values()];
}

// ---------------------------------------------------------------------------------------------------------------
// The five regular solids, and the tetrahedron with its corners cut off. Each has as many triangles of ∗332, ∗432 or ∗532 on it as it
// has symmetries: 24, 48, 120.

const tetrahedron = () => levels(ANTI, TETRA), cube = () => levels(OCTA, CUBE), octahedron = () => levels(CUBE, OCTA);
const dodecahedron = () => levels(ICOSA, DODECA), icosahedron = () => levels(DODECA, ICOSA);
const TRUNC_TETRA = T12.map((g) => g([3, 1, 1])), truncTetra = () => [...levels(TETRA, TRUNC_TETRA), ...levels(ANTI, TRUNC_TETRA)];

// The four regular stars: twelve pentagrams, five or three at a corner (Kepler, Harmonices mundi, 1619), and faces that go round a
// corner as a star does (Poinsot, 1809). Two of them have 12 - 30 + 12 = -6, four handles, which Poinsot saw first; Klein read the small
// stellated dodecahedron as a Riemann surface, Bring's curve, in 1877. The other two are spheres that go seven times round their middle.
// A pentagram's edge goes round twice, and so does the sheet in it; the two lie on each other in the middle, out of sight.
const stellatedDodeca = () => levels(ICOSA, ICOSA, 1, 2), greatDodeca = () => levels(ICOSA, ICOSA, 1);
const greatStellated = () => levels(ICOSA, DODECA, 1, 2), greatIcosa = () => levels(DODECA, ICOSA, 1);

// ---------------------------------------------------------------------------------------------------------------
// Uniform polyhedra that pass through themselves (Coxeter, Longuet-Higgins and Miller, Uniform polyhedra, 1954).

// The dodecadodecahedron (Hess, 1878): a pentagram and, under it, a pentagon along each of twelve ways. 30 - 60 + 24 = -6: Bring's surface
// again, and with the stars pulled straight all its 240 flags are alike, though space shows 120 of them so: the regular map {5,4} of ∗245.
const dodecadodeca = () => [...levels(ICOSA, ICOSIDODECA, 0, 2), ...levels(ICOSA, ICOSIDODECA, 1)];
// The small ditrigonal icosidodecahedron: the stars in a dodecahedron's faces, and a triangle through the three neighbours of each of its
// corners. 20 - 60 + 32 = -8: five handles, cut by its 120 symmetries into triangles of ∗335.
const ditrigonal = () => [...levels(ICOSA, DODECA, 0, 2), ...levels(DODECA, DODECA, 1)];
// Hilbert's heptahedron: every second face of an octahedron, and the three squares through its middle. 6 - 12 + 7 = 1: the projective
// plane, and Steiner's Roman surface with flat faces.
const heptahedron = () => [...levels(TETRA, OCTA), ...levels(half(OCTA), OCTA, 1)];
// The eight triangles of a cuboctahedron, and the four hexagons through its middle: 12 - 24 + 12 = 0, a torus, and the only one among the
// uniform polyhedra. A flat one: at every corner 60 + 120 + 60 + 120 = 360 degrees. It is the tiling by triangles and hexagons, rolled up.
const octahemi = () => [...levels(CUBE, CUBOCTA), ...levels(half(CUBE), CUBOCTA, 1)];
// Its six squares with the same four hexagons: 12 - 24 + 10 = -2, and one side: a sphere with four cross-caps, a cover of ∗642.
const cubohemi = () => [...levels(OCTA, CUBOCTA), ...levels(half(CUBE), CUBOCTA, 1)];
// The small cubicuboctahedron: eight triangles, six squares, and six octagons that lie deep. 24 - 48 + 20 = -4: three handles, a cover of
// ∗443. (It is often called Klein's quartic cut up another way. Of the 200 ways to cut its faces into triangles with seven at every corner
// none makes his map: tried Mon 28 Dec 2026.)
const cubicubocta = () => [...levels(OCTA, RHOMBICUBOCTA), ...levels(OCTA, RHOMBICUBOCTA, 1), ...levels(CUBE, RHOMBICUBOCTA)];

// ---------------------------------------------------------------------------------------------------------------
// Regular maps: surfaces cut up in such a way that every corner of every face is like every other, folded from flat faces.

// Klein's 56 triangles, seven at a corner, on three handles (1879), as the frame of a tetrahedron with twisted bars, which nowhere cuts
// itself (Schulte and Wills, 1985). In whole numbers after Bokowski and Kevin H., Polyhedral embeddings of triangular regular maps,
// Symmetry 17 (2025), 622, table A1.
const kleinTetra = () => spread(T12, [
  [[5, -6, 4], [6, -4, 5], [4, -5, 6]], [[4, -3, 4], [4, -4, 3], [3, -4, 4]], [[4, -5, 6], [6, -4, 5], [-3, 4, 4]],
  [[4, -4, 3], [4, -3, 4], [5, 6, -4]], [[4, -5, 6], [3, -4, 4], [-3, -4, -4]], [[4, -3, 4], [6, -4, 5], [6, 4, -5]],
]);
// The same map with all the turns of a cube: a snub cube whose squares are left open, each two opposite ones joined by a twisted tunnel
// (Schulte and Wills, Kepler-Poinsot-type realizations of regular maps, Canad. Math. Bull. 30, 1987). t^3 = t^2 + t + 1.
const kleinSnub = (t = 1.839286755214161, s = 1 / t) => spread(O24, [[[1, s, t], [t, 1, s], [s, t, 1]], [[1, s, t], [s, t, 1], [-s, 1, t]], [[1, s, t], [-s, 1, t], [1, -s, -t]]]);
// Gordan's map of 1878: thirty four-sided faces, five at a corner, on four handles. A truncated octahedron whose hexagons are left open, and
// each two opposite ones joined by a straight tunnel (from the same paper).
const gordan = () => [...levels(OCTA, TRUNC_OCTA), ...spread(O24, [[[0, 1, 2], [1, 0, 2], [-1, -2, 0], [-2, -1, 0]], [[1, 0, 2], [2, 0, 1], [0, -2, -1], [-1, -2, 0]]])];
// Dyck's map of 1880: 32 triangles, eight at a corner, on the three handles of x^4 + y^4 + z^4 = 0. Two octahedra, one in the other, keep
// four faces each; from every hole of the outer one a tunnel runs to the hole on the far side of the inner one (Schulte and Wills, Geometric
// realizations for Dyck's regular map on a surface of genus 3, Discrete Comput. Geom. 1, 1986). How much larger the outer one is, a, is free.
const dyck = (a = 2.5) => spread(T12, [[[a, 0, 0], [0, a, 0], [0, 0, a]], [[-1, 0, 0], [0, 0, -1], [0, -1, 0]], [[-a, 0, 0], [0, 0, 1], [0, -a, 0]], [[1, 0, 0], [0, 1, 0], [0, 0, -a]]]);
// Grünbaum's: two shells of 32 triangles on the corners of a snub cube, sewn together round its six windows, eight at a corner, on five
// handles, and no crossing (1999; the numbers: Gévay, Schulte and Wills, The regular Grünbaum polyhedron of genus 5, arXiv 1212.6588).
const grunbaum = () => spread(O24, [[[1, 2, 6], [6, 1, 2], [2, 6, 1]], [[1, 2, 6], [2, 6, 1], [-2, 1, 6]], [[2, -1, 6], [-1, 6, 2], [6, 2, -1]], [[2, -1, 6], [-2, 6, -1], [-1, 6, 2]]]);
// The next surface after Klein's with as many symmetries as its handles allow, 84 turns for each but one (Hurwitz, 1893): seven handles, 168
// triangles, seven at each of 72 corners. Bokowski and Cuntz folded it first (2018); this one keeps the six turns of a prism (table A7 of the
// paper of 2025). Its edges are drawn: from most sides many of its triangles are lit alike.
const hurwitz = () => spelt(D3, {
  a: [15.4001, -7.0629, 2.8252], b: [-2.1462, 13.3247, 0.1947], c: [9.3387, -11.6614, 4.7984], d: [9.3217, -18.216, 16.2271], e: [22.632, -3.3891, -9.9525], f: [-1.3639, -24.8139, 20.7038],
  g: [18.2595, 2.4738, 3.7805], h: [5.9085, -20.877, 9.5477], i: [-22.6922, -15.0609, 17.038], j: [10.9074, -23.5009, 20.4158], k: [32.9561, 6.3004, 1.2867], l: [14.4952, -11.1575, 14.2691],
}, 'ab4b abc adb4 ace afd aeh ahf bc1c bg4c1 bd4g4 cg3e cc1c2 dff2 dig df2j2 dj2i ee5h eg3k ekh5 fhj ff1f2 gil glk3 hk2j hk5k2 ij2i3 il2l ij4l2 jk2l5 ll2l1');
// {4,6|3}: thirty squares of four-space, six at a corner, on six handles. It goes back to Alicia Boole Stott; Coxeter wrote it up (Regular skew
// polyhedra, 1937). Its corners are the differences of the five corners of a simplex, and seen from near one of its cells the squares are
// flat four-sided faces of our own space that nowhere cut each other (McMullen, Schulz and Wills, 1982).
function booleStott(near = 0.6) {
  const h = sqrt(0.8), top = 1.25 * h, E = [[h, 0, 0, 0], ...TETRA.map((p) => [-h / 4, ...mul(p, sqrt(5 / 16))])];
  const at = (i, j) => { const [x, ...p] = E[i].map((v, k) => v - E[j][k]); return mul(p, (near * top) / ((1 + near) * top - x)); };
  const twos = [0, 1, 2, 3].flatMap((i) => [1, 2, 3, 4].filter((j) => j > i).map((j) => [i, j]));
  return twos.flatMap(([i, j]) => twos.filter((two) => !two.includes(i) && !two.includes(j)).map(([k, l]) => {
    const odd = (i + j + k + l + (i > k) + (i > l) + (j > k) + (j > l)) & 1;   // (which way round it runs, seen from outside)
    return odd ? [at(i, k), at(j, k), at(j, l), at(i, l)] : [at(i, k), at(i, l), at(j, l), at(j, k)];
  }));
}

// ---------------------------------------------------------------------------------------------------------------
// Tori and more, with holes that one can look through.

// Seven hexagons, every two of them neighbours: the map on the torus that needs seven colours (Szilassi, 1977). 14 - 21 + 7 = 0. His own
// numbers: Regular toroids, Structural Topology 13 (1986), table 2. It is stood upside down against his figure 4, on its long edge.
const szilassi = () => spelt(C2, { a: [-12, 0, 12], b: [-2, 5, -8], c: [0, 12.6, -12], d: [3.75, 3.75, -3], e: [7, 2.5, 2], f: [7, 0, 2], g: [4.5, -2.5, 2] }, 'aa1eg1db abcc1f1e1 dg1f1c1b1d1 efge1f1g1');
// Seven corners, every two of them joined by an edge: a torus without diagonals, and none has fewer corners (Császár, 1949). 7 - 21 + 14 = 0.
// Variant C2 of the three in table 1 of the same paper: Császár's own, made a little roomier.
const csaszar = () => spelt(C2, { a: [4 * sqrt(15), 0, 0], b: [0, 8, 4], c: [-1, 2, 11], d: [0, 0, 20] }, 'aa1b abc1 bb1c1 ac1c adb1 b1dc1 c1da1');
// A diplotorus: two rings of triangles between the same two polygons, twisted differently. The angles at each of its sixteen corners make 360
// degrees, whatever n, d, a and h are: a flat torus, folded from a sheet of paper (Brehm, 1978; Lazarus and Tallerie, A universal triangulation
// for flat tori, arXiv 2203.05496, 5.2).
function diplotorus(n = 8, d = 2, a = 5, h = 1) {
  const A = (k) => [cos((TAU * k) / n), sin((TAU * k) / n), 0], B = (k) => [cos((PI * (a + 1 + 2 * k)) / n), sin((PI * (a + 1 + 2 * k)) / n), h];
  return Array.from({ length: n }, (_, k) => [[A(k + 1), A(k), B(k)], [A(k + 1), B(k), B(k + 1)], [A(k), A(k + 1), B(k - d)], [B(k - d), A(k + 1), B(k + 1 - d)]]).flat();
}
// Eight regular dodecahedra, glued face to face, close up into a ring (Stewart, Adventures among the toroids, 2nd edition, 1980): each is the last one's image in
// the mirror of the face between them, two steps one way, two another, and back. Of regular tetrahedra no ring closes (Świerczkowski, 1958).
function dodecaRing() {
  const [a, b] = [[0, 1, PHI], [0, -1, PHI]].map(norm), out = [];
  let solid = dodecahedron();
  for (const n of [a, a, b, b, mul(a, -1), mul(a, -1), mul(b, -1), mul(b, -1)]) {
    const h = max(...solid.flat().map((p) => dot(p, n)));
    out.push(...solid);
    solid = solid.map((ring) => ring.map((p) => sub(p, mul(n, 2 * (dot(p, n) - h)))).reverse());
  }
  return outside(out);
}
// Two toroids after Stewart (Adventures among the toroids, 1970), every face regular. A truncated octahedron is an octahedron, eight cupolas round it and six
// pyramids; without the octahedron and three of the cupolas three tunnels meet in its middle: two handles. (Those listed as his keep six of the cupolas, or
// four. This one stands between them and keeps his rules, but no list that we opened has it.) A truncated cuboctahedron is a rhombicuboctahedron wrapped in six
// square cupolas, eight three-sided ones and twelve cubes; without it and the eight there are eight tunnels: seven handles, and one of his.
const stewart2 = () => outside([...[...ANTI, TETRA[3]].flatMap((g) => piece(g, TRUNC_OCTA, 6, OCTA, 3)), ...OCTA.flatMap((a) => piece(a, TRUNC_OCTA, 4, OCTA, 1))]);
const stewart7 = () => outside([...OCTA.flatMap((a) => piece(a, TRUNC_CUBOCTA, 8, RHOMBICUBOCTA, 4)), ...CUBOCTA.flatMap((e) => piece(e, TRUNC_CUBOCTA, 4, RHOMBICUBOCTA, 4))]);
// The mazzocchio, the ring in a Florentine hat, on which painters proved their perspective. "The given torculo, having eight circles that hold its
// thickness, divided into twelve equal parts": Piero della Francesca, De prospectiva pingendi, book III, 4. How thick it is he leaves free.
function torculo(n = 12, m = 8, r = 0.26) {
  const at = (i, j) => { const u = (TAU * (i + 0.5)) / n, v = (TAU * (j + 0.5)) / m, q = r / cos(PI / m), d = 1 + q * cos(v); return [d * cos(u), d * sin(u), q * sin(v)]; };
  return Array.from({ length: n * m }, (_, k) => { const i = floor(k / m), j = k % m; return [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)]; });
}
// A double torus folded from hyperbolic paper: 28 triangles of curvature -1, seven at each of twelve corners, where their angles make 360 degrees (Zou,
// Vertex-minimal hyperbolic origami 2-torus, arXiv 2509.18668, 5.3). It stands in Klein's ball, where what is straight looks straight.
const origami = () => spelt(C2, { a: [-0.40126, -0.59971, -0.21301], b: [-0.74004, -0.03494, -0.17337], c: [-0.04733, 0.73907, -0.16861], d: [0.56819, -0.4333, -0.00862], e: [-0.62117, -0.038, -0.00546], f: [-0.49006, 0.16431, 0.37728] },
  'afb ac1e af1f aba1 ab1c1 aef1 bb1c bd1c1 bfd1 cdc1 cd1e1 dd1e df1e1 efe1');

// ---------------------------------------------------------------------------------------------------------------
// With one side, and spheres with a story.

// Boy's surface in sixteen triangles on nine corners, the fewest that it can have (Brehm, How to build minimal polyhedral models of the Boy surface, 1990; these
// corners are Aschenbach's): one point where three sheets meet, and an axis of three-fold symmetry. 9 - 24 + 16 = 1.
const boy9 = () => spelt(C3, { a: [-2, 0, 0], b: [-1, 2, 1], c: [-1, 1, 0] }, 'aa1a2 aa1c1 ac1b1 ab1c2 ac2c cc2b2');
// A projective plane with a handle that every plane cuts into two pieces at the most: 13 - 42 + 28 = -1. Kuiper (1960) had settled that question for every surface but
// this one, and no smooth one does it (Haab, 1992). Cervone, A tight polyhedral immersion in three-space of the real projective plane with one handle, Pacific J. Math.
// 196 (2000), figure 2.
const cervone = () => spelt([(p) => p], {
  a: [-2, 0, 0], b: [0, 0, 0], c: [1, 0, 0], d: [0, 1, 0], e: [-2, -1, 2], f: [1, -1, 2], g: [1, 1, 2], h: [0, 3, 2], i: [-3 / 8, 0, 1 / 2], j: [1 / 2, 1 / 4, 1], k: [-1 / 4, 7 / 12, 7 / 6], l: [0, 3 / 4, 7 / 6], m: [1 / 4, 0, 1 / 2],
}, 'abk bgk bgj bij gfj adl akl cdl flm clm hij ehi bci cim fim efi hkl hjl fjl ghk abe bef bcf cfg cgh cdh adh aeh');
// Jessen's icosahedron (Orthogonal icosahedra, Nordisk Mat. Tidskr. 15, 1967): its faces meet at right angles alone. It cannot move, and yet a model of it gives; six
// struts and some string along its edges make a well-known tensegrity. Its symmetries are those of 3∗2 and no more.
const jessen = () => spread(T12, [[[2, 1, 0], [0, 2, 1], [1, 0, 2]], [[-2, 1, 0], [-1, 0, 2], [0, 2, 1]], [[-2, 1, 0], [0, 2, 1], [2, 1, 0]]]);
// Schönhardt's polyhedron (Über die Zerlegung von Dreieckspolyedern in Tetraeder, Math. Ann. 98, 1928): a three-sided prism with its top turned by 30 degrees and its
// walls folded inwards. It is the smallest solid that cannot be cut into tetrahedra without a new corner. Its symmetries are the six turns of 223. The height is free.
function schoenhardt(turn = PI / 6, h = 1.4) {
  const at = (i, up) => { const w = (TAU * i) / 3 + up * turn; return [cos(w), sin(w), up * h]; };
  return [[at(2, 0), at(1, 0), at(0, 0)], [at(0, 1), at(1, 1), at(2, 1)], ...[0, 1, 2].flatMap((i) => [[at(i, 0), at(i + 1, 0), at(i + 1, 1)], [at(i, 0), at(i + 1, 1), at(i, 1)]])];
}

// ---------------------------------------------------------------------------------------------------------------
// One that goes on for ever, and one of round pipes.

// Squares, six at every corner, for ever: the mucube {4,6|4}, which John Flinders Petrie found in 1926 (Coxeter, Regular skew polyhedra, 1937). Rooms and corridors
// without end, and the same without as within; one ∗642 triangle is left of it under all its symmetries. It is where the middle one of cos x, cos y and cos z is 0,
// as Schwarz's surface P is, nearly, where their sum is. Here are n rooms each way, each with its six corridors, cut off half way to the next.
function mucube(n = 2) {
  const F = [], ring = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  for (let k = 0; k < 3; k++) for (const s of [1, -1]) {
    const at = (h, [u, v]) => { const p = []; p[k] = s * h; p[(k + 1) % 3] = u; p[(k + 2) % 3] = v; return p; };
    // (a corridor's four walls, and a lid at its far end, for the maker's sake: it is cut off again)
    for (const f of [ring.map((c) => at(3, c)), ...ring.map((c, i) => { const d = ring[(i + 1) % 4]; return [at(1, c), at(1, d), at(3, d), at(3, c)]; })]) F.push(s > 0 ? f : f.reverse());
  }
  const room = cutAt(solidMesh(F, { round: 0.12 }), 2), many = room.weld.length, out = { pos: [], nrm: [], tri: [], weld: [] }, rims = new Map();
  for (let x = 0; x < n; x++) for (let y = 0; y < n; y++) for (let z = 0; z < n; z++) {
    const from = out.weld.length, to = [4 * x, 4 * y, 4 * z];
    for (let v = 0; v < many; v++) {
      const p = [0, 1, 2].map((k) => room.pos[3 * v + k] + to[k]), key = keyOf([p]), rim = max(...p.map((q, k) => abs(q - to[k]))) > 2 - 1e-6;
      if (rim && !rims.has(key)) rims.set(key, from + v);
      out.pos.push(...p); out.weld.push(rim ? rims.get(key) : from + room.weld[v]);
    }
    for (const q of room.nrm) out.nrm.push(q);
    for (const v of room.tri) out.tri.push(from + v);
  }
  return out;
}
/** What of a mesh lies within r of the middle along each axis, ended there on a clean line. (No triangle of it meets two of the six planes.) */
function cutAt({ pos, nrm, tri, weld }, r) {
  const out = { pos: [], nrm: [], tri: [], weld: [] }, to = [], made = new Map(), at = (L, v) => [L[3 * v], L[3 * v + 1], L[3 * v + 2]], over = weld.map((_, v) => max(...at(pos, v).map(abs)) - r);
  const put = (p, n, w = out.weld.length) => { out.pos.push(...p); out.nrm.push(...n); return out.weld.push(w) - 1; };
  over.forEach((h, v) => { if (h <= 0) to[v] = put(at(pos, v), at(nrm, v), to[weld[v]]); });
  const between = (a, b) => {
    const key = weld[a] < weld[b] ? `${weld[a]},${weld[b]}` : `${weld[b]},${weld[a]}`, h = over[a] / (over[a] - over[b]);
    if (!made.has(key)) made.set(key, put(mix(at(pos, a), at(pos, b), h), norm(mix(at(nrm, a), at(nrm, b), h))));
    return made.get(key);
  };
  for (let i = 0; i < tri.length; i += 3) {
    const ring = [];
    for (let c = 0; c < 3; c++) { const a = tri[i + c], b = tri[i + ((c + 1) % 3)]; if (over[a] <= 0) ring.push(to[a]); if (over[a] <= 0 !== over[b] <= 0) ring.push(between(a, b)); }
    for (let c = 2; c < ring.length; c++) out.tri.push(ring[0], ring[c - 1], ring[c]);
  }
  return out;
}

// A flat Klein bottle: three equal round pipes along the sides of a triangle, each cut slantwise at a corner by the plane that stands across the way out, and sewn to the
// next along that oval. Going round a corner the outside becomes the inside; three corners, an odd number, leave one side. Nothing is stretched: laid flat, two ends that
// meet are the two sides of one wave, but for two points of each oval (Stepan Paul, who folded it from clear film: The flat Klein bottle rendered in curved-crease
// origami, Bridges 2021). The creases are turned round by a hair, LIP.
const PIPE = 0.22, LIP = 0.05;
function flatKlein() {
  const side = sqrt(3), end = (w) => (PIPE * cos(w)) / sqrt(3);
  // a point of pipe i: w round it (0 is farthest out), y along it from its first corner, which is 1 from the middle; and where it ends there
  const pipe = (i, w, y) => { const a = TAU * (i / 3 + 1 / 4), o = a + PI / 3, x = PIPE * cos(w); return [cos(a) + cos(o) * x - sin(o) * y, sin(a) + sin(o) * x + cos(o) * y, PIPE * sin(w)]; };
  // k: the way round all three, of each step a quarter along a pipe and the rest over the crease at its end, where the way round the pipe is turned over
  const f = (k, v) => {
    const i = floor(k), h = 4 * (k - i), w = i & 1 ? PI - v : v, e = end(w) + LIP;
    if (h < 1) return pipe(i, w, e + (side - 2 * e) * h);
    const u = (h - 1) / 3, a = pipe(i, w, side - e), b = pipe(i, w, side - end(w)), c = pipe(i + 1, PI - w, LIP - end(w));
    return mix(mix(a, b, u), mix(b, c, u), u);
  };
  return [{ name: 'tube', f, u: [0, 3], v: [0, TAU], n: [24, 72], wrapV: true, turnU: true }];
}
/** Where two pipes pass through each other: half an oval at every corner, from the top of the crease in and down to its foot. */
const flatKleinSeams = () => [0, 1, 2].map((i) => {
  const a = TAU * (i / 3 + 1 / 4), most = acos(LIP / (2 * PIPE));
  return { closed: false, points: Array.from({ length: 25 }, (_, k) => { const w = most * (k / 12 - 1), d = 1 - 2 * PIPE * cos(w); return [d * cos(a), d * sin(a), PIPE * sin(w)]; }) };
});

// ---------------------------------------------------------------------------------------------------------------

/** The same faces, turned so that n points up. */
function stood(n, faces) {
  const e = norm(n), a = norm(cross(abs(e[2]) < 0.999 ? [0, 0, 1] : [1, 0, 0], e)), b = cross(e, a);
  return faces.map((ring) => ring.map((p) => [dot(p, a), dot(p, b), dot(p, e)]));
}
/** How far a drawing reaches from the middle of its box. */
const reach = (P) => { const mid = [0, 1, 2].map((k) => (min(...P.map((p) => p[k])) + max(...P.map((p) => p[k]))) / 2); return max(...P.map((p) => len(sub(p, mid)))); };
const near = (p, q) => abs(p[0] - q[0]) < 2e-3 && abs(p[1] - q[1]) < 2e-3 && abs(p[2] - q[2]) < 2e-3;
/** The faces round a corner, each by the ways along which its two edges leave there. None where p is no corner. */
const fan = (F, p) => F.flatMap((f) => { const i = f.findIndex((q) => near(p, q)); return i < 0 ? [] : [[f[(i + 1) % f.length], f.at(i - 1)].map((x) => norm(sub(x, p)))]; });
/** How far the way d leads off one of them, for every step along it: off the face, with a minus behind it, or off the nearer edge. */
function off([a, b], d) {
  const n = norm(cross(a, b)), h = dot(d, n), y = sub(d, mul(n, h)), beside = (e) => len(sub(d, mul(e, max(0, dot(d, e)))));
  return dot(cross(a, y), n) > 0 && dot(cross(y, b), n) > 0 ? h : min(beside(a), beside(b));
}
/**
 * Where the faces pass through each other. What goes on over an edge, onto the next face, is one line with a bend, turned round there as the edges are (r). At a corner a line ends where it has just
 * room, as thick as it is drawn, between the other faces and the other lines there, and a rounding farther in: nearer it would stand out on their far side. Where two edges cross it ends half a rounding
 * short, for there the sheets fall away under it.
 */
function crossings(F, r, thick) {
  const L = crossingsOfFaces(F).map((l) => l.points), ends = L.flatMap(([p, q]) => [[p, q], [q, p]]), at = (p) => ends.filter(([q]) => near(p, q)), out = [];
  const short = (p, q) => {
    const d = norm(sub(q, p)), faces = fan(F, p), room = [...faces.map((f) => abs(off(f, d))), ...at(p).map(([, x]) => len(sub(d, norm(sub(x, p)))) / 2)];
    return thick / min(1, ...room.filter((x) => x > 1e-4)) + (faces.length ? r : r / 2);
  };
  const toward = (p, q, by, most) => mix(p, q, min(most, by / len(sub(q, p)))), goesOn = (p) => at(p).length === 2 && !fan(F, p).length;
  while (L.length) {
    const line = L.pop();
    for (let side = 0; side < 2; side++, line.reverse()) for (let i; goesOn(line.at(-1)) && (i = L.findIndex((l) => l.some((p) => near(p, line.at(-1))))) >= 0;) {
      const [l] = L.splice(i, 1);
      line.push(near(l[0], line.at(-1)) ? l[1] : l[0]);
    }
    const closed = near(line[0], line.at(-1)), n = line.length - closed;
    out.push({ closed, points: line.slice(0, n).flatMap((p, i) => {
      const a = line[(i + n - 1) % n], b = line[(i + 1) % n];
      if (!closed && (i === 0 || i === n - 1)) return [at(p).length < 3 || fan(F, p).length ? toward(p, i ? a : b, short(p, i ? a : b), 0.4) : p];
      const x = toward(p, a, r, 0.45), y = toward(p, b, r, 0.45);
      return [0, 0.25, 0.5, 0.75, 1].map((u) => mix(mix(x, p, u), mix(p, y, u), u));
    }) });
  }
  return out;
}
/** The edges as lines, from corner to corner. But one that leaves a corner close behind another face begins only where that face hides it: as thick as it is drawn it would show through. */
function edgesOf(F, thick) {
  const from = (p, q) => { const l = len(sub(q, p)), d = mul(sub(q, p), 1 / l); return mix(p, q, min(0.4, max(0, ...fan(F, p).map((f) => off(f, d)).filter((h) => h < -1e-3).map((h) => -thick / h)) / l)); };
  return [...new Map(F.flatMap((f) => f.map((p, i) => [p, f[(i + 1) % f.length]])).map((e) => [keyOf(e), e])).values()].map(([p, q]) => ({ closed: false, points: [from(p, q), from(q, p)] }));
}
/**
 * A drawing of flat faces.
 *   up       what of its own axes stands up
 *   round    how far from an edge a face begins to bend, as a share of the drawing's reach: less where a part is thin, or where edges that go in and edges that stand out meet in
 *            one corner, which the maker leaves a little creased
 *   crosses  it passes through itself
 *   edged    its edges are drawn as lines: where the faces are many and hard to tell apart
 */
function solid(id, faces, eye, { up = null, round = 0.035, crosses = false, edged = false, ...more } = {}) {
  let own = null;
  const made = () => own || (own = { F: up ? stood(up, faces()) : faces() }, own.far = reach(own.F.flat()), own.r = round * own.far, own);
  const seams = crosses ? () => (made().red ??= crossings(made().F, made().r, RED * made().far)) : NO_SEAMS, lines = edged && { lines: () => edgesOf(made().F, LINE * made().far) };
  return [id, { id, closed: true, sides: 2, front: 1, mesh: () => solidMesh(made().F, { round: made().r }), seams, ...lines, eye, ...more }];
}
const RED = 0.021 / 1.3, LINE = 0.0125 / 1.3;                                // (half as thick as the page draws a red line and a line on the sheet, as shares of the reach: SEAM, LINE and MODEL_R)
const FIVE = [0, 1, PHI];                                                    // (a way of five-fold symmetry of the icosahedron and all its kin)

export const POLYHEDRA = Object.fromEntries([
  solid('tetrahedron', tetrahedron, { az: 152, el: 71 }),
  solid('cube', cube, { az: 20, el: 38 }),
  solid('octahedron', octahedron, { az: -18, el: 20 }),
  solid('dodecahedron', dodecahedron, { az: -172, el: 20 }),
  solid('icosahedron', icosahedron, { az: -80, el: 40 }),
  solid('trunc_tetra', truncTetra, { az: 74, el: 14 }),
  solid('stellated_dodeca', stellatedDodeca, { az: 12, el: 14 }, { up: FIVE, crosses: true }),
  solid('great_dodecahedron', greatDodeca, { az: -10, el: -10 }, { crosses: true }),
  solid('great_icosahedron', greatIcosa, { az: -22, el: 24 }, { round: 0.02, crosses: true }),
  solid('great_stellated', greatStellated, { az: -70, el: -50 }, { up: FIVE, round: 0.02, crosses: true }),
  solid('dodecadodeca', dodecadodeca, { az: -90, el: 10 }, { crosses: true }),
  solid('ditrigonal', ditrigonal, { az: -80, el: 20 }, { crosses: true }),
  solid('heptahedron', heptahedron, { az: 110, el: -10 }, { sides: 1, round: 0.02, crosses: true }),
  solid('octahemioctahedron', octahemi, { az: -22, el: 24 }, { round: 0.02, crosses: true }),
  solid('cubohemioctahedron', cubohemi, { az: -30, el: -50 }, { sides: 1, round: 0.02, crosses: true }),
  solid('cubicuboctahedron', cubicubocta, { az: -160, el: -10 }, { round: 0.02, crosses: true }),
  solid('klein_tetra', kleinTetra, { az: 60, el: 70 }, { round: 0.025 }),
  solid('klein_snub', kleinSnub, { az: 20, el: 18 }, { crosses: true }),
  solid('gordan_tunnels', gordan, { az: -110, el: 10 }, { round: 0.02, crosses: true }),
  solid('dyck_octahedra', dyck, { az: 28, el: 18 }, { round: 0.02, crosses: true }),
  solid('grunbaum_g5', grunbaum, { az: -130, el: -80 }),
  solid('hurwitz_g7', hurwitz, { az: 61, el: 43 }, { round: 0.01, edged: true }),
  solid('boole_stott', booleStott, { az: 28, el: 10 }, { up: [-1, -1, -1] }),
  solid('szilassi', szilassi, { az: -66, el: -11 }, { up: [0, 0, -1], round: 0.02 }),
  solid('csaszar', csaszar, { az: -10, el: -8 }),
  solid('diplotorus', diplotorus, { az: -50, el: -56 }),
  solid('dodeca_ring', dodecaRing, { az: 110, el: 20 }, { round: 0.02 }),
  solid('stewart_g2', stewart2, { az: 170, el: 60 }),
  solid('stewart_g7', stewart7, { az: 38, el: 31 }),
  solid('torculo', torculo, { az: 10, el: 30 }, { round: 0.02 }),
  solid('origami_genus2', origami, { az: -178, el: 44 }),
  solid('boy9', boy9, { az: 118, el: 40 }, { sides: 1, crosses: true }),
  solid('cervone', cervone, { az: -24, el: 72 }, { sides: 1, round: 0.02, crosses: true }),
  solid('jessen', jessen, { az: 150, el: 20 }),
  solid('schoenhardt', schoenhardt, { az: -5, el: 35 }),
  // The pillow 2222, as it stands in space: three angles of 60 degrees make half a turn at each corner, and everywhere else a tetrahedron is flat, on its edges too.
  // However it is cut open, the piece tiles the plane (Akiyama, Tile-makers and semi-tile-makers, 2007). Seen so that all four corners are in sight.
  solid('pillow_tetra', tetrahedron, { az: -80, el: -10 }),
  ['mucube', { id: 'mucube', closed: false, ends: true, sides: 2, mesh: () => mucube(), front: 1, eye: { az: 28, el: 23 } }],
  ['flat_klein', { id: 'flat_klein', closed: true, sides: 1, charts: flatKlein, front: 1, eye: { az: 14, el: 42 }, seams: flatKleinSeams }],
]);
