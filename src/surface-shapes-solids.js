// surface-shapes-solids.js: solids for the groups that move a sphere (pure: no page, no GL). Each is a sphere, and has the symmetries
// that its signature names and no others: it stands for the surface that its group makes of it.
//
// A convex solid is told by its corners alone, the orbits of a few points under a few moves; its faces are what a sheet drawn tight
// round them makes of itself. surface-solid.js rounds its edges by a hair. Lines are drawn on five of them, where they are what the
// solid is known for: the diagonals of a hexagon, a line that runs straight, whole lengths, a hundred and fifty-two faces.

import { add3 as add, sub3 as sub, scale3 as mul, mix3 as mix, dot3 as dot, cross3 as cross, norm3 as norm, len3 as len } from './gl-math.js';
import { solidMesh } from './surface-solid.js';

const { PI, abs, sin, cos, atan, atan2, sqrt, cbrt, floor, min, max } = Math, TAU = 2 * PI, DEG = PI / 180, PHI = (1 + sqrt(5)) / 2, NO_SEAMS = () => [];
const range = (n, f) => Array.from({ length: n }, (_, i) => f(i));

// ---------------------------------------------------------------------------------------------------------------
// Moves, corners and faces.

/** The n-th part of a turn about z; a lean of z towards x, by an angle; a quarter turn about z; the axes moved round, which lays z along the line of sight. */
const turn = (n) => ([x, y, z]) => [x * cos(TAU / n) - y * sin(TAU / n), x * sin(TAU / n) + y * cos(TAU / n), z];
const lean = (a) => ([x, y, z]) => [x * cos(a) + z * sin(a), y, z * cos(a) - x * sin(a)];
const quarter = ([x, y, z]) => [-y, x, z], round3 = ([x, y, z]) => [y, z, x];
/** The half turns about x and z; the mirrors across x, y and z; the point reflection. */
const halfX = ([x, y, z]) => [x, -y, -z], halfZ = ([x, y, z]) => [-x, -y, z];
const overX = ([x, y, z]) => [-x, y, z], overY = ([x, y, z]) => [x, -y, z], overZ = ([x, y, z]) => [x, y, -z], through = ([x, y, z]) => [-x, -y, -z];
const moved = (F, g) => F.map((f) => f.map(g)), turnedOver = (F) => F.map((f) => f.slice().reverse());

/** Every point that the moves, one after another, make of a few. */
function orbit(points, moves) {
  const out = [], put = (p) => { if (!out.some((q) => len(sub(p, q)) < 1e-6)) out.push(p); };
  points.forEach(put);
  for (let i = 0; i < out.length; i++) for (const g of moves) put(g(out[i]));
  return out;
}

/**
 * The faces of the convex solid with the corners V: the planes through three of them that leave none outside, each as the ring of the corners on it. (The arithmetic is written out: of ninety corners there
 * are 117,480 threes.)
 */
function hull(V) {
  const faces = [], done = new Set(), n = V.length;
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) for (let k = j + 1; k < n; k++) {
    const P = V[i], Q = V[j], R = V[k], ax = Q[0] - P[0], ay = Q[1] - P[1], az = Q[2] - P[2], bx = R[0] - P[0], by = R[1] - P[1], bz = R[2] - P[2];
    const x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx, l = sqrt(x * x + y * y + z * z), h = x * P[0] + y * P[1] + z * P[2];
    let up = false, down = false;
    for (let q = 0; q < n && !(up && down); q++) { const p = V[q], d = x * p[0] + y * p[1] + z * p[2] - h; if (d > 1e-6 * l) up = true; else if (d < -1e-6 * l) down = true; }
    if (up === down) continue;                                               // (some on either side of it, or three corners in one line)
    const u = norm(up ? [-x, -y, -z] : [x, y, z]), on = V.filter((p) => abs(dot(u, sub(p, P))) < 1e-6), key = on.map((p) => V.indexOf(p)).join();
    if (done.has(key)) continue;
    done.add(key);
    const m = mul(on.reduce(add), 1 / on.length), a = sub(on[0], m), b = cross(u, a), at = (p) => atan2(dot(sub(p, m), b), dot(sub(p, m), a));
    faces.push(on.sort((p, q) => at(p) - at(q)));
  }
  return faces;
}
/** The corners of the solid that the planes x . n = 1 enclose: three of them meet in each, and it is told by a face of what the points n span. */
const cornersOf = (N) => hull(N).map(([a, b, c]) => { const u = cross(sub(b, a), sub(c, a)); return mul(u, 1 / dot(u, a)); });
/** Faces told by the letters of their corners. */
const lettered = (V, words) => words.split(' ').map((w) => [...w].map((c) => V[c]));

// ---------------------------------------------------------------------------------------------------------------
// Convex solids.

// The stone in Albrecht Dürer's Melencolia I (1514): a cube drawn out along a diagonal, and its two tips cut off. The angle of its
// rhombi, 2 atan(PHI / 2) = 78 degrees, and the cut, 1 - 1 / sqrt 5 of an edge from the tip, are what Futamura, Frantz and Crannell
// propose, who measured the engraving by cross ratios (arXiv 1405.6481). Its eye is Dürer's own: fitted to the ten corners that he
// shows, it finds the stone upright and himself 14 degrees above it, and the corners off by a fiftieth of its height on the average.
function durer() {
  const al = 2 * atan(PHI / 2), s = sqrt((2 * (1 - cos(al))) / 3), c = sqrt(1 - s * s), f = 1 - 1 / sqrt(5);
  return hull(orbit([[s, 0, 0.5 * c], [f * s, 0, (1.5 - f) * c]], [turn(3), through]));
}

// The associahedron (Dov Tamari, 1951; Jim Stasheff, 1963): a corner for each of the 14 ways to cut a hexagon into triangles, an
// edge where one diagonal is changed for another. As the secondary polytope of a regular hexagon it has all the symmetry that the
// hexagon has (Ceballos, Santos, Ziegler, Many non-equivalent realizations of the associahedron, arXiv 1109.5544): each corner of
// the hexagon counts the area of the triangles that meet in it, and the six counts fill no more than three dimensions.
const associahedron = () => hull(orbit([[0, 0, sqrt(6)], [0, 2, 0], [sqrt(3), 0, sqrt(1.5)]], [turn(3), overY, overZ]));
/**
 * What each face stands for: a hexagon with the one diagonal that all the cuttings at its corners share, a short one on a pentagon and a long one on a rhombus. (The hexagon has a point on either side of each corner:
 * the stage bends its tube between them, and does not make it thinner all along the sides.)
 */
const diagonalOnEach = (F) => F.flatMap((f) => {
  const five = f.length === 5, m = mul(f.reduce(add), 1 / f.length), e = norm(sub(f.find((p) => abs(p[2]) > (five ? 2 : 1)), m)), w = cross(norm(cross(sub(f[1], f[0]), sub(f[2], f[0]))), e);
  const H = range(6, (k) => { const a = ((five ? k + 1 : k) * PI) / 3; return add(m, add(mul(e, 0.55 * cos(a)), mul(w, 0.55 * sin(a)))); });
  return [{ closed: true, points: H.flatMap((p, k) => { const q = H[(k + 1) % 6]; return [p, mix(p, q, 0.05), mix(p, q, 0.95)]; }) }, { closed: false, points: [H[0], H[five ? 4 : 3]] }];
});

// The two snub solids of Archimedes, as Johannes Kepler named them (Harmonices Mundi, 1619): the faces of a cube, or of a dodecahedron,
// moved apart and each turned a little the same way, and the gaps filled with triangles. The corners are Wikipedia's (Snub cube, Snub
// dodecahedron): TRI is the root of t^3 = t^2 + t + 1, x that of x^3 + 2 x^2 = PHI^2, and `fifth` a fifth of a turn about (0, 1, PHI).
const TRI = (1 + cbrt(19 - 3 * sqrt(33)) + cbrt(19 + 3 * sqrt(33))) / 3;
const snubCube = () => hull(orbit([[1, 1 / TRI, TRI]], [quarter, round3]));
function snubDodecahedron() {
  let x = 1;
  for (let i = 0; i < 9; i++) x -= (x ** 3 + 2 * x * x - PHI * PHI) / (3 * x * x + 4 * x);
  const fifth = ([a, b, c]) => [(a / PHI - b * PHI + c) / 2, (a * PHI + b + c / PHI) / 2, (b / PHI + c * PHI - a) / 2];
  return hull(orbit([[PHI * PHI * (1 - x), PHI * (x + 2 * x * x - PHI * PHI), x]], [fifth, round3]));
}

// Kelvin's cell (1887): eight hexagons and six squares, which he took for the bubble of the foam with the least film (his had faces a
// little curved). And three of every four bubbles of the foam that beat it (Denis Weaire and Robert Phelan, 1993): twelve pentagons
// and two hexagons set crosswise. With flat faces, and all bubbles of one size, its corners come from the number s = 1 / 108^(1/3).
const kelvin = () => hull(orbit([[0, 1, 2]], [quarter, round3]));
function weairePhelan() {
  const s = 1 / cbrt(108), V = [[0, 1 / 4, -1 / 4], [1 / 2 - 1.5 * s, 0.75 * s, -1 / 4], [0, 1 / 2 - 0.75 * s, 1 / 4 - 1.5 * s], [s, 1 / 2 - s, 1 / 4 - s]];
  return moved(hull(orbit(V, [([x, y, z]) => [y, -x, -z], overX])), round3);
}

// Two crystals with twelve equal pentagons. Pyrite's {210}: on each face of a cube a roof, a quarter as high as the cube (h in halves
// of it); the fourth bubble of Weaire and Phelan's foam is the same solid. And the tetartoid, a form of cobaltite: for nearly any
// 0 <= a <= b <= c it has the turns of a tetrahedron and no mirror, and here it is as lopsided as is still handsome. One of its faces has
// the corners (a, b, c), (-a, -b, c), (-p, -p, p), (-c, -a, b) and (-q, q, q), and p and q are such that it is flat (Wikipedia,
// Dodecahedron, section Tetartoid).
const pyritohedron = (h = 0.5) => hull(orbit([[1, 1, 1], [0, 1 + h, 1 - h * h]], [overX, round3]));
function tetartoid(a = 0.5, b = 1, c = 2) {
  const n = c * (a * a - b * c), p = n / (a * a - a * b + b * b + a * c - 2 * b * c), q = n / (a * a + a * b + b * b - a * c - 2 * b * c);
  return hull(orbit([[a, b, c], [-p, -p, p], [-q, q, q]], [halfZ, round3]));
}

// The isosceles tetrahedron: opposite edges are equal, here 6, 7 and 8, so that its four faces are one triangle. It is the only convex
// solid on which lines that run straight, close, and never cross themselves are as long as you please (Arseniy Akopyan and Anton
// Petrunin, Long geodesics on convex surfaces, 2018). One of them is drawn.
const isosceles = (a = 6, b = 7, c = 8) => hull(orbit([[sqrt(b * b + c * c - a * a), sqrt(a * a + c * c - b * b), sqrt(a * a + b * b - c * c)]], [halfX, halfZ]));
/**
 * That line. Rolled out over the plane the solid prints a lattice of triangles, and the point (m, n) of it is always the same corner, by whether m and n are even. A line from (1 / 2q, 0) along
 * (p, q) keeps clear of them all and is back after twice that way. `hits` are where it goes over an edge; it is bent there as the solid is, from d before the edge to d behind it.
 */
function windingLine(F, d, p = 2, q = 1) {
  const K = [...new Set(F.flat())], o = 1 / (2 * q), hits = [];
  const hit = (t, m, n, dm, dn, f) => { const at = (i, j) => K[(i & 1) + 2 * (j & 1)], P = at(m, n), Q = at(m + dm, n + dn); hits.push({ t, c: mix(P, Q, f), e: norm(sub(Q, P)) }); };
  for (let k = 0; k < 2 * q; k++) { const m = o + (p * k) / q; hit(k / q, floor(m), k, 1, 0, m - floor(m)); }
  for (let k = 1; k <= 2 * p; k++) { const t = (k - o) / p, n = q * t; hit(t, k, floor(n), 0, 1, n - floor(n)); }
  for (let k = 1; k <= 2 * (p + q); k++) { const t = (k - o) / (p + q), m = o + p * t; hit(t, floor(m), k - floor(m), 1, -1, m - floor(m)); }
  hits.sort((x, y) => x.t - y.t);
  const points = hits.flatMap(({ c, e }, i) => {
    const u = norm(sub(c, hits.at(i - 1).c)), v = norm(sub(hits[(i + 1) % hits.length].c, c)), s = d / len(cross(u, e)), x = sub(c, mul(u, s)), y = add(c, mul(v, s));
    return range(5, (k) => mix(mix(x, c, k / 4), mix(c, y, k / 4), k / 4));
  });
  return [{ closed: true, points }];
}

// C70 (Harold Kroto, Robert Curl, Richard Smalley and their students, 1985): a football with a belt of ten more atoms, 12 pentagons
// and 25 hexagons. In the molecule the belt's hexagons are bent. Here every face is flat, at the price of edges from 0.93 to 1.12 of
// their mean: the five kinds of planes, [how far they lean from the axis, how far round, the distance in edges], are those that keep
// edges and angles most nearly alike in a cage as long for its width as the molecule, 7.906 to 7.178 (Hedberg and others, Molecular
// structure of free molecules of the fullerene C70 from gas-phase electron diffraction, 1997).
const C70 = [[0, 0, 2.8226], [38.9895, 36, 2.5971], [61.0194, 0, 2.4964], [72.758, 36, 2.3888], [90, 0, 2.3515]];
const c70 = () => moved(hull(cornersOf(orbit(C70.map(([a, b, far]) => mul([sin(a * DEG) * cos(b * DEG), sin(a * DEG) * sin(b * DEG), cos(a * DEG)], 1 / far)), [turn(5), overY, overZ]))), lean(55 * DEG));

// A brick whose edges, face diagonals and long diagonals are all whole numbers: nobody knows one. If it may lean there are many (Jorge
// Sawyer and Clifford Reiter, Perfect parallelepipeds exist, arXiv 0907.0220). The smallest leans every way; the other one way
// only, and has four rectangles. Every line drawn on them has a whole length, and so have the four through the middle.
/** A box by its three edges and by one diagonal between each two of them. */
function box(a, b, c, ab, ac, bc) {
  const p = (a * a + b * b - ab * ab) / (2 * a), y = sqrt(b * b - p * p), q = (a * a + c * c - ac * ac) / (2 * a), r = ((b * b + c * c - bc * bc) / 2 - p * q) / y, A = [a, 0, 0], B = [p, y, 0], C = [q, r, sqrt(c * c - q * q - r * r)];
  return hull(orbit([1, -1].flatMap((s) => [1, -1].map((t) => mul(add(A, add(mul(B, s), mul(C, t))), 1 / a))), [through]));
}
/** The sides of all faces, each once (of its two faces one runs it the way that counts); and with them the diagonals of faces with four. */
const sidesOf = (F) => F.flatMap((f) => f.map((p, i) => [p, f[(i + 1) % f.length]])).filter(([p, q]) => (q[0] - p[0] || q[1] - p[1] || q[2] - p[2]) > 0).map((points) => ({ closed: false, points }));
const wholeLines = (F) => [...sidesOf(F), ...F.flatMap(([a, b, c, d]) => [[a, c], [b, d]]).map((points) => ({ closed: false, points }))];

// The noperthedron (Jakob Steininger and Sergey Yurkevich, A convex polyhedron without Rupert's property, 2025, arXiv 2508.18475): the
// first convex polyhedron that is known not to pass through a hole in its own twin. Its 90 corners are three points, turned by
// fifteenths of a turn and put through the middle. Neighbours among its 150 triangles are bent by so little that only their edges tell
// them apart.
const noperthedron = () => hull(orbit([[152024884 / 259375205, 0, 210152163 / 259375205], [0.6632738028, 0.6106948881, 0.3980949609], [0.8193990033, 0.5298215096, 0.1230614493]], [turn(15), through]));

// ---------------------------------------------------------------------------------------------------------------
// Solids that fold inward, and one with curved sides.

// Klaus Steffen's polyhedron (1978): fourteen stiff triangles, and yet it bends. This is the middle of its motion, the one position
// that has a half turn. Its edges are 17, 12, 11, 10 and 5 long, its corners those of Alexandrov and Volokitin, who proved in 2025
// that in this position it nowhere meets itself (arXiv 2508.02392). Once corner 9 has gone 13.7 degrees round the line 34, either way,
// it does.
function steffen() {
  const V = { 1: [0, -8.5, sqrt(166) / 2], 3: [-5.5, 0, 0], 5: [-1.98248, 0.834943, 3.453972], 6: [6.895595, -4.796312, 0.218428], 9: [0, 0, -1.5 * sqrt(31)] };
  Object.assign(V, { 2: halfZ(V[1]), 4: halfZ(V[3]), 8: halfZ(V[5]), 7: halfZ(V[6]) });
  const F = lettered(V, '123 135 156 164 953 965 946');
  return moved([...F, ...moved(F, halfZ)], round3);
}

// Jörg Rambau's twisted prisms (On a generalization of Schönhardt's polyhedron, 2005): the top of a prism turned, and each side folded
// in along its longer diagonal; he proved that after a small turn no tetrahedra on its own corners fill it. Here the turn is 90 - 180 / n
// degrees, Schönhardt's own 30 for n = 3, where the solid is shaky: its slanting edges keep their lengths while the top begins to turn
// further and to sink. (Every way to fill these two was tried by computer, and there is none.)
function twistedPrism(n, h = 2) {
  const half = (PI / 2 - PI / n) / 2, end = (z, off) => range(n, (k) => [cos((TAU * k) / n + off), sin((TAU * k) / n + off), z]), A = end(-h / 2, -half), B = end(h / 2, half);
  return [A.slice().reverse(), B, ...range(n, (k) => { const l = (k + 1) % n; return [[A[k], A[l], B[l]], [A[k], B[l], B[k]]]; }).flat()];
}

// A snow crystal, a stellar plate after the photographs of Kenneth Libbrecht (snowcrystals.com): a plate with six ribs, which run out
// into arms with a pair of branches at 60 degrees and a longer plate at the end. Every side of the outline is one of the six facets of
// ice, and every plate has a hipped roof above and below, whose ridges run to its corners, as the crystal's do: a point is `steep`
// times as high as it is far from the nearest side of its plate, and the plate in the middle goes level `flat` in from its sides.
// An arm is 1 long and 2 w wide. The plate at its end is 2 tip wide, and its inner corner, hidden in the arm, lies `from` out; a pair of
// branches, `long` each, springs from `at`; and `plate` is how far the sides of the middle plate are from its centre.
function snow({ w = 0.07, tip = 0.13, from = 0.62, at = 0.47, long = 0.33, plate = 0.3, flat = 0.032, steep = 0.8 } = {}) {
  const T = 1 / sqrt(3), H = sqrt(3) / 2, q = w - flat, branch = (x, y, h) => [at + x / 2 - y * H, x * H + y / 2, h];
  // half an arm, from above: [along it, across it, height]
  const V = {
    c: [0, 0, w], q: [2 * H * q, q, flat], p: [(plate - flat - q / 2) / H, q, flat], o: [(plate - w / 2) / H, w, 0], j: [at, 0, w], k: [at - T * w, w, 0], l: [at + 3 * T * w, w, 0],
    s: branch(long - T * w, w, 0), t: branch(long, 0, 0), u: branch(long - T * w, -w, 0), v: branch(long - 2 * T * w, 0, w),
    r: [from + 2 * T * w, 0, w], m: [from + T * w, w, 0], n: [from + T * tip, tip, 0], g: [from + 2 * T * tip, 0, tip], h: [1 - 2 * T * tip, 0, tip], e: [1 - T * tip, tip, 0], f: [1, 0, 0],
  };
  for (const p of Object.values(V)) p[2] *= steep;
  V.P = turn(6)(overY(V.p)); V.O = turn(6)(overY(V.o));
  const half = lettered(V, 'cjkopq jvsk vts vut jluv jrml rgnm ghen hfe'), sixth = [...half, ...turnedOver(moved(half, overY)), ...lettered(V, 'qpP poOP')], top = range(6, (k) => moved(sixth, turn(6 / k))).flat();
  return moved([...top, ...turnedOver(moved(top, overZ))], round3);
}

// The scutoid (Gómez-Gálvez and others, Scutoids are a geometrical solution to three-dimensional packing of epithelia, 2018): a cell of
// a bent skin may have six neighbours on one side and five on the other, and then one of its edges forks on the way. Each level of it is
// what the level lines of its neighbours leave. Here they are six, which turn and move from the sides of a regular pentagon to five of
// a regular hexagon's, the later the faster, while the sixth comes in and cuts off the front corner from the fork up: so its sides are
// smooth sheets of level lines, with no crease. The mesh follows the edges: on each level it has points along the six sides and round
// the six rounded corners between them, and those that fall together are one.
const SCUTOID = { high: 1.08, round: 0.05, fork: 0.36, small: 0.92, late: 1.6, sides: [[-90, -90], [-54, -30], [18, 30], [90, 90], [162, 150], [234, 210]] };
function scutoid() {
  const { high, round, fork, small, late, sides } = SCUTOID, pos = [], nrm = [], tri = [], known = new Map(), ACROSS = 6, BEND = 4, UP = 26, h = high - round;
  const below = small * cos(PI / 5), above = cos(PI / 6), way = (i, t) => (sides[i][0] + (sides[i][1] - sides[i][0]) * t ** late) * DEG, far = (t) => below + (above - below) * t ** late, corner = (t) => far(t) / sin(-way(1, t)), front = (t) => above + ((corner(fork) - above) * (1 - t)) / (1 - fork);
  const put = (p, n) => { const key = p.map((x) => Math.round(1e6 * x)).join(); if (!known.has(key)) { known.set(key, pos.length / 3); pos.push(...p); nrm.push(...norm(n)); } return known.get(key); };
  // round one level, drawn in by the rounding: [x, y, which way it looks out]
  const level = (z) => {
    const t = (z + high) / (2 * high), a = sides.map((_, i) => way(i, t)), d = a.map((_, i) => (i ? far(t) : front(t)) - round), meet = (i, j) => { const s = sin(a[j] - a[i]); return [(d[i] * sin(a[j]) - d[j] * sin(a[i])) / s, (d[j] * cos(a[i]) - d[i] * cos(a[j])) / s]; };
    const C = a.map((_, i) => meet(i, (i + 1) % 6)), nose = meet(5, 1);
    if (-nose[1] < d[0]) C[0] = C[5] = nose;
    return a.flatMap((w, i) => { const p = C[(i + 5) % 6], q = C[i], next = i < 5 ? a[i + 1] : a[0] + TAU; return [...range(ACROSS + 1, (k) => [p[0] + ((q[0] - p[0]) * k) / ACROSS, p[1] + ((q[1] - p[1]) * k) / ACROSS, w]), ...range(BEND - 1, (k) => [q[0], q[1], w + ((next - w) * (k + 1)) / BEND])]; });
  };
  // the same as points of the solid, `bend` of the way over to its end (-90 to 90 degrees), lit by how fast the level grows with the height
  const row = (z, bend) => { const A = level(z), B = level(z + 1e-4), c = cos(bend), s = sin(bend); return A.map(([x, y, w], i) => put([x + round * c * cos(w), y + round * c * sin(w), z], [c * cos(w), c * sin(w), s - (c * ((B[i][0] - x) * cos(w) + (B[i][1] - y) * sin(w))) / 1e-4])); };
  const end = (side) => range(BEND + 1, (k) => { const b = (side * PI * k) / (2 * BEND); return row(side * h + round * sin(b), b); });
  const rows = [...end(-1).reverse(), ...range(UP - 1, (k) => row(-h + (2 * h * (k + 1)) / UP, 0)), ...end(1)], n = rows[0].length, low = put([0, 0, -high], [0, 0, -1]), top = put([0, 0, high], [0, 0, 1]);
  const face = (a, b, c) => { if (a !== b && b !== c && c !== a) tri.push(a, b, c); };
  for (let i = 0, j = 1; i < n; i++, j = (i + 1) % n) {
    face(low, rows[0][j], rows[0][i]); face(top, rows.at(-1)[i], rows.at(-1)[j]);
    for (let r = 1; r < rows.length; r++) { const a = rows[r - 1], b = rows[r]; face(a[i], a[j], b[j]); face(a[i], b[j], b[i]); }
  }
  return { pos, nrm, tri };
}

// ---------------------------------------------------------------------------------------------------------------

/** How far a solid reaches from the middle of its own box; the roundings are shares of it. */
const reach = (P) => { const mid = [0, 1, 2].map((k) => (min(...P.map((p) => p[k])) + max(...P.map((p) => p[k]))) / 2); return max(...P.map((p) => len(sub(p, mid)))); };
/** A solid: `round` how far from an edge a face begins to bend, as a share of the solid's own reach; `lines` what is drawn on it, asked for its faces and that distance. */
function solid(id, faces, eye, { round = 0.04, lines } = {}) {
  let own = null;
  const made = () => own || (own = { F: faces() }, own.d = round * reach(own.F.flat()), own);
  return [id, { id, closed: true, sides: 2, front: 1, mesh: () => solidMesh(made().F, { round: made().d }), seams: NO_SEAMS, ...(lines ? { lines: () => lines(made().F, made().d) } : {}), faces, eye }];
}

export const SOLIDS = Object.fromEntries([
  solid('durer_solid', durer, { az: -5, el: 14 }),
  solid('associahedron', associahedron, { az: -36, el: 8 }, { lines: diagonalOnEach }),
  solid('snub_dodecahedron', snubDodecahedron, { az: -80, el: 22 }, { round: 0.016 }),
  solid('snub_cube', snubCube, { az: 4, el: -22 }, { round: 0.025 }),
  solid('kelvin_cell', kelvin, { az: 8, el: -22 }),
  solid('weaire_phelan', weairePhelan, { az: 30, el: -8 }),
  solid('pyritohedron', () => pyritohedron(), { az: -8, el: -14 }),
  solid('tetartoid', () => tetartoid(), { az: -102, el: 46 }),
  solid('disphenoid', () => isosceles(), { az: -50, el: 30 }, { round: 0.035, lines: windingLine }),
  solid('c70', c70, { az: 26, el: -26 }, { round: 0.025 }),
  solid('perfect_box', () => box(271, 106, 103, 255, 266, 101), { az: 20, el: 22 }, { round: 0.012, lines: wholeLines }),
  solid('perfect_box_2', () => box(1120, 1035, 840, 1525, 1400, 969), { az: 116, el: 17 }, { round: 0.012, lines: wholeLines }),
  solid('noperthedron', noperthedron, { az: 0, el: 26 }, { round: 0.01, lines: sidesOf }),
  solid('steffen', steffen, { az: 12, el: 14 }, { round: 0.015 }),
  solid('twisted_prism_5', () => twistedPrism(5), { az: 27, el: 27 }, { round: 0.018 }),
  solid('twisted_prism_6', () => twistedPrism(6), { az: 36, el: 27 }, { round: 0.018 }),
  solid('snow_crystal', () => snow(), { az: -12, el: 12 }, { round: 0.012 }),
  ['scutoid', { id: 'scutoid', closed: true, sides: 2, front: 1, mesh: () => scutoid(), seams: NO_SEAMS, eye: { az: 18, el: 19 } }],
]);
