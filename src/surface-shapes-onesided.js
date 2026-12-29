// surface-shapes-onesided.js: surfaces with one side. Six closed ones, which cannot stand in space without passing through
// themselves (a red line says where), and four Möbius bands, each in the red rail of its one rim: three of paper, and Boy's
// surface with a hole, which has the red line too.
//
// Two tools stand first. `evenly` makes the mesh of a sheet that its chart draws out ten times as wide in one place as in
// another, as every surface is that is thrown here from the 3-sphere or turned inside out. `crossing` follows the line where
// a sheet passes through itself, to the last digit.

import { add3 as add, sub3 as sub, scale3 as mul, mix3 as mix, dot3 as dot, cross3 as cross, norm3 as norm, len3 as len, smoothstep } from './gl-math.js';
import { solidMesh } from './surface-solid.js';

const { PI, SQRT1_2, SQRT2, abs, acos, atan, atan2, cos, floor, hypot, max, min, round, sin, sqrt, tan } = Math, TAU = 2 * PI;

// ---------------------------------------------------------------------------------------------------------------
// A mesh that lies evenly.

/**
 * A few triangles, cut up until none has a side longer than `long`, nor one that the sheet bulges away from by more than `off`. It is always the longest side of a triangle that is
 * halved, for both that share it: so no needles grow (Cecilia Rivara, Algorithms for refining triangular grids, 1984), if the first ones are small enough to lie along the sheet. (On the five-fold
 * surface 35 grew from 8 x 8 cells, and from 12 x 12 none.)
 *   f(u, v)   the sheet
 *   first     the triangles to begin with (lattice, below): [{ v: the numbers of its three points, at: their places [u, v] }]. Where a chart is glued to itself a point has one
 *             number and two places; and as the sheet comes back there with its other side out, it is two points of the mesh, lit from either side (`weld`: they are one).
 */
function evenly(f, first, long, off) {
  // Points: where they are, how they are lit. Triangles: their three points, those points' places, for each side the same side in the neighbour (3 x triangle + side; -1 on a rim), the longest side.
  const P = [], N = [], V = [], A = [], O = [], L = [], big = [], left = [], E = 1e-6, most = long * long, much = (8 * off) ** 2, key = (a, b) => (a < b ? a * 1e6 + b : b * 1e6 + a);
  // (Its slopes are taken askew: along the diagonals of a square that is bent into a disc the chart has a crease, where to go along a and to go along b can be the same way.)
  const see = (i, u, v) => {
    const p = f(u, v), n = norm(cross(sub(f(u + E, v + 0.3 * E), p), sub(f(u - 0.3 * E, v + E), p)));
    for (let c = 0; c < 3; c++) { P[3 * i + c] = p[c]; N[3 * i + c] = n[c]; }
  };
  const apart = (a, b) => (P[3 * a] - P[3 * b]) ** 2 + (P[3 * a + 1] - P[3 * b + 1]) ** 2 + (P[3 * a + 2] - P[3 * b + 2]) ** 2;
  /** Does a side of this length squared, along which the light turns by an angle w, stand off the sheet too far? (Of an arc of length l the middle is l w / 8 off.) */
  const bulges = (ll, a, b) => ll * (2 - 2 * abs(N[3 * a] * N[3 * b] + N[3 * a + 1] * N[3 * b + 1] + N[3 * a + 2] * N[3 * b + 2])) > much;
  const judge = (t) => {
    const a = V[3 * t], b = V[3 * t + 1], c = V[3 * t + 2], x = apart(a, b), y = apart(b, c), z = apart(c, a), m = max(x, y, z), k = max(x === m ? key(a, b) : 0, y === m ? key(b, c) : 0, z === m ? key(c, a) : 0);
    L[t] = k === key(a, b) ? 0 : k === key(b, c) ? 1 : 2;                    // (of two sides of one length the same one to every triangle)
    big[t] = m > most || bulges(x, a, b) || bulges(y, b, c) || bulges(z, c, a);
    if (big[t]) left.push(t);
  };
  const meet = (e, o) => { O[e] = o; if (o >= 0) O[o] = e; };
  /** A triangle is cut from the middle m of its side e to the corner over there. It keeps the half that begins at e; a new one, whose first side is the other half, gets the rest. */
  const cut = (e, m) => {
    const n = V.length, r = e % 3, j = r === 2 ? e - 2 : e + 1, k = r === 0 ? e + 2 : e - 1, u = (A[2 * e] + A[2 * j]) / 2, v = (A[2 * e + 1] + A[2 * j + 1]) / 2;
    if (3 * m === P.length) see(m, u, v);
    V.push(m, V[j], V[k]); A.push(u, v, A[2 * j], A[2 * j + 1], A[2 * k], A[2 * k + 1]);
    V[j] = m; A[2 * j] = u; A[2 * j + 1] = v;
    meet(n, -1); meet(n + 1, O[j]); meet(n + 2, j);
    return n;
  };
  for (const { v, at } of first) for (const c of [0, 1, 2]) { V.push(v[c]); A.push(...at[c]); if (P[3 * v[c]] === undefined) see(v[c], ...at[c]); }
  const side = new Map();
  for (let e = 0; e < V.length; e++) { const k = key(V[e], V[e % 3 === 2 ? e - 2 : e + 1]); if (side.has(k)) meet(e, side.get(k)); else { side.set(k, e); O[e] = -1; } }
  for (let t = 0; t < first.length; t++) judge(t);
  while (left.length) {
    let t = left.at(-1), e = 0, o = 0;
    if (!big[t]) { left.pop(); continue; }
    // over the longest side to the neighbour, for as long as the neighbour's own is longer still: the last two share theirs, and are cut first
    for (;;) { e = 3 * t + L[t]; o = O[e]; const u = floor(o / 3); if (o < 0 || o === 3 * u + L[u]) break; t = u; }
    const m = P.length / 3, same = V[o] === V[e], n = cut(e, m), w = o < 0 ? -1 : cut(o, m);
    meet(e, same ? o : w);
    if (o >= 0) meet(n, same ? w : o);
    for (const i of o < 0 ? [e, n] : [e, n, o, w]) judge(floor(i / 3));
  }
  const pos = [], nrm = [], tri = [], weld = [], as = [0, 1].map(() => new Int32Array(P.length / 3).fill(-1));
  for (let t = 0; t < V.length; t += 3) {
    const a = 3 * V[t], b = 3 * V[t + 1], c = 3 * V[t + 2], g = cross([P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]], [P[c] - P[a], P[c + 1] - P[a + 1], P[c + 2] - P[a + 2]]);
    for (let q = t; q < t + 3; q++) {
      const i = V[q], w = g[0] * N[3 * i] + g[1] * N[3 * i + 1] + g[2] * N[3 * i + 2] < 0 ? -1 : 1, mine = as[w > 0 ? 0 : 1], other = as[w > 0 ? 1 : 0];
      if (mine[i] < 0) { mine[i] = weld.length; weld.push(other[i] < 0 ? mine[i] : other[i]); for (let c = 3 * i; c < 3 * i + 3; c++) { pos.push(P[c]); nrm.push(w * N[c]); } }
      tri.push(mine[i]);
    }
  }
  return { pos, nrm, tri, weld };
}

/** The triangles to begin with: nu x nv cells of a chart. point(i, j): a name for the lattice's point there, one name where two are glued. (out, as: more of them, to a list that is begun.) */
function lattice([u0, u1], [v0, v1], nu, nv, point, out = [], as = new Map()) {
  const put = (...three) => {
    const v = three.map(([i, j]) => { const k = point(i, j); if (!as.has(k)) as.set(k, as.size); return as.get(k); });
    out.push({ v, at: three.map(([i, j]) => [u0 + ((u1 - u0) * i) / nu, v0 + ((v1 - v0) * j) / nv]) });
  };
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
    const a = [i, j], b = [i + 1, j], c = [i, j + 1], d = [i + 1, j + 1];
    // (each cell is cut toward the middle: cut across two opposite corners that are glued, two sides would have the same two ends)
    if (2 * i < nu === 2 * j < nv) { put(a, b, d); put(a, d, c); } else { put(a, b, c); put(b, d, c); }
  }
  return out;
}
/** A disc that is glued to itself along its rim, each point to the one opposite: as a square, a and b from -1 to 1, for in a round chart needles grow at the pole. */
const disc = (n) => lattice([-1, 1], [-1, 1], n, n, (i, j) => (i && j && i < n && j < n ? `${i},${j}` : max(i * (n + 1) + j, (n - i) * (n + 1) + n - j)));
const inDisc = (f) => (a, b) => (abs(a) < abs(b) ? f(PI / 2 - ((PI / 4) * a) / b, b) : f(a ? ((PI / 4) * b) / a : 0, a));
/** A ring that is glued so along v = 1. */
const ring = (nu, nv) => lattice([0, TAU], [0, 1], nu, nv, (i, j) => `${j === nv ? i % (nu / 2) : i % nu},${j}`);
/** A tube that closes turned over: (PI, v) is (0, PI - v). */
const bottle = (nu, nv) => lattice([0, PI], [0, TAU], nu, nv, (i, j) => (i === nu ? `0,${(nv + nv / 2 - j) % nv}` : `${i},${j % nv}`));

// ---------------------------------------------------------------------------------------------------------------
// Where a sheet passes through itself.

/** The sheet at a place: where it is, how it runs along the chart's two numbers, and its normal. */
function flat(f, u, v, e = 1e-4) {
  const U = mul(sub(f(u + e, v), f(u - e, v)), 0.5 / e), V = mul(sub(f(u, v + e), f(u, v - e)), 0.5 / e);
  return { P: f(u, v), U, V, N: cross(U, V) };
}
/**
 * The line along which it does: from two places a and b that lie in one point (nearly), along both sheets, until it is back or `until` says so. Each step goes to where three planes meet, the two sheets' own and
 * one across the way, and does so five times over (Newton). It is h long, and shorter where the line bends, so as to turn by about 0.06: from 4 degrees on a drawn line shows its corners.
 */
function crossing(f, a, b, h, until = () => false) {
  const points = [];
  let [u, v] = a, [s, t] = b, p = f(u, v), way = null, step = h / 4;
  for (let k = 0; k < 900; k++) {
    let q = p, on = way;
    for (let i = 0; i < 5; i++) {
      const A = flat(f, u, v), B = flat(f, s, t), line = cross(A.N, B.N);
      way = norm(line);
      if (!on) on = way; else if (dot(way, on) < 0) way = mul(way, -1);
      const a = cross(B.N, on), b = cross(on, A.N), d = dot(line, on);
      q = add(p, mul(add(add(mul(a, dot(A.N, sub(A.P, p))), mul(b, dot(B.N, sub(B.P, p)))), mul(line, k ? step : 0)), 1 / d));
      const c = sub(q, A.P), e = sub(q, B.P), aa = dot(A.N, A.N), bb = dot(B.N, B.N);
      u += dot(cross(c, A.V), A.N) / aa; v += dot(cross(A.U, c), A.N) / aa; s += dot(cross(e, B.V), B.N) / bb; t += dot(cross(B.U, e), B.N) / bb;
    }
    if (until(q) || (k > 3 && len(sub(q, points[0])) < 0.75 * abs(step))) break;
    points.push(q); p = q;
    step = h * min(1, (step / h) * min(1.5, 0.06 / acos(min(1, dot(way, on)))));
  }
  return points;
}
/** The line that leaves a point where three sheets or more meet, along two of them, and comes back to it. */
const loop = (f, a, b, h) => { const points = crossing(f, a, b, h); return { closed: false, points: [...points, points[0]] }; };
/** A round line about m: p and q lead to two of its points, a quarter of a turn apart. from: an angle that it leaves out on either side of p. */
function circle(m, p, q, from = 0) {
  const all = TAU - 2 * from, n = round(all / 0.07), at = (t) => add(m, add(mul(p, cos(t)), mul(q, sin(t))));
  return { closed: !from, points: Array.from({ length: from ? n + 1 : n }, (_, i) => at(from + (all * i) / n)) };
}
/** Lines, and what they become under the turns by 1 / n of a whole one about z. */
const turned = (n, lines) => Array.from({ length: n }, (_, k) => { const c = cos((TAU * k) / n), s = sin((TAU * k) / n); return lines.map((l) => ({ ...l, points: l.points.map(([x, y, z]) => [c * x - s * y, s * x + c * y, z]) })); }).flat();

// ---------------------------------------------------------------------------------------------------------------
// The projective plane.

// Kusner's surfaces (Rob Kusner, Conformal geometry and complete minimal surfaces, Bulletin AMS 17, 1987): for every odd p a minimal projective plane with p flat ends, whose points are the numbers
// w = r e^(it), w and -1 / conj w one point. Turned inside out about a point of its axis (here the one at FIVE_C) each end closes, and all is smooth. p = 3 is Boy's surface as Bryant and he gave it;
// this is p = 5. (Its data: Lopez and Martin, Complete minimal surfaces in R3, Publicacions Matematiques 43, 1999, p. 397. Integrated, with D = w^10 + 3/2 w^5 - 1, it is a, b and c below over |D|^2.)
const FIVE_C = 0.8;
function fiveAt(t, r) {
  const x = r * cos(t), y = r * sin(t), r5 = r ** 5, r9 = r ** 9, r10 = r5 * r5, x9 = r9 * cos(9 * t), y9 = r9 * sin(9 * t), x10 = r10 * cos(10 * t), y10 = r10 * sin(10 * t);
  const dr = x10 + 1.5 * r5 * cos(5 * t) - 1, di = y10 + 1.5 * r5 * sin(5 * t), dd = dr * dr + di * di;
  const a = -1.25 * ((y - y9) * dr - (x - x9) * di), b = -1.25 * ((x + x9) * dr + (y + y9) * di), c = y10 * dr - (1 + x10) * di - FIVE_C * dd, k = dd / (a * a + b * b + c * c);
  return [a * k, b * k, c * k];
}
/** The five ends, where w^5 = 1/2, all go through one point. Any two of the five sheets there cross along a loop: ten in all. */
const fiveSeams = () => turned(5, [1, 2].map((k) => loop(fiveAt, [0, 0.5 ** 0.2], [(k * TAU) / 5, 0.5 ** 0.2], 0.07)));

// The Boy-cube (Jean-Pierre Petit, Le Topologicon, 1985, p. 47): Boy's surface with right angles alone, three slabs locked into each other. Fifteen faces: five lie level, [height, corners], and a third
// of a turn about the direction (1, -1, 1) makes the other ten of them. (Read off the drawing of its faces on mathcurve.com. 28 corners - 42 edges + 15 faces = 1, the projective plane's number.)
const LEVEL = [
  [2, [[1, 1], [2, 1], [2, 4], [1, 4]]], [1, [[1, 2], [4, 2], [4, 3], [1, 3]]], [0, [[0, 0], [3, 0], [3, 3], [1, 3], [1, 4], [0, 4]]],
  [-1, [[0, 0], [3, 0], [3, 3], [2, 3], [2, 1], [1, 1], [1, 2], [0, 2]]], [-2, [[0, 2], [4, 2], [4, 3], [2, 3], [2, 4], [0, 4]]],
];
const third = ([x, y, z]) => [z + 2, 4 - x, 2 - y], thirds = (rings) => rings.flatMap((a) => { const b = a.map(third); return [a, b, b.map(third)]; });
const boyCube = () => thirds(LEVEL.map(([z, ring]) => ring.map(([x, y]) => [x, y, z])));
/** It passes through itself along three squares that have the corner (2, 2, 0) in common. They are rounded at the others as the slabs' own edges are (surface-solid.js). */
function cubeSeams(by) {
  const [O, a, b, c] = [[2, 2, 0], [2, 1, 0], [1, 1, 0], [1, 2, 0]], bent = (p, q, r) => [0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => mix(mix(mix(q, p, by), q, i / 8), mix(q, mix(q, r, by), i / 8), i / 8));
  return thirds([[O, ...bent(O, a, b), ...bent(a, b, c), ...bent(b, c, O), O]]).map((points) => ({ closed: false, points }));
}

// ---------------------------------------------------------------------------------------------------------------
// The Klein bottle.

// Ida (George Francis, Donna Cox and Ray Idaszak, Urbana, about 1986; Francis, A Topological Picturebook, 1987). Steiner's Roman surface uncurls into the Etruscan Venus, a Klein bottle of ovals with
// twelve pinch points; Apéry's way from the Roman surface to Boy's, taken there, removes all twelve, and leaves two of Boy's surfaces in one. (t + PI, -s) is (t, s) again.
function idaAt(t, v) {
  const s = v - PI / 2, c = cos(s), k = 1 / (1 - 0.5 * sin(3 * t) * sin(2 * s));
  return [k * (0.5 * cos(2 * t) * c + cos(t) * sin(s)), k * (0.5 * sin(2 * t) * c - sin(t) * sin(s)), k * c];
}
/** Three sheets meet in a point above, where tan s = -1/2, and in one below; three loops at each. */
function idaSeams() {
  const v = PI / 2 - atan(0.5), above = loop(idaAt, [0, v], [TAU / 3, v], 0.06);
  return turned(3, [above, { ...above, points: above.points.map((p) => mul(p, -1)) }]);
}

// Lawson's Klein bottle, his tau_2,1 (Blaine Lawson, Complete minimal surfaces in S3, Annals of Mathematics 92, 1970, p. 351): a great circle of the 3-sphere that turns in two planes at once, twice as fast
// in the one, sweeps out this minimal surface, (cos 2x cos y, sin 2x cos y, cos x sin y, sin x sin y). It is thrown to space from (0, LO, HI, 0), as far from it as a point can be, and each of
// those circles is a circle here too. It passes through itself along one more, y = 0, here of radius sqrt(3 / 2) about (0, 0, sqrt(1 / 2)).
const LO = sqrt(1 / 3), HI = sqrt(2 / 3);
function tauAt(x, v) {
  const y = v - PI / 2, c = cos(y), s = sin(y), q = sin(2 * x) * c, r = cos(x) * s, k = 1 / (1 - LO * q - HI * r);
  return [k * cos(2 * x) * c, k * sin(x) * s, k * (HI * q - LO * r)];
}
const tauSeams = () => [circle([0, 0, SQRT1_2], [sqrt(1.5), 0, 0], [0, 0, sqrt(1.5)])];

// ---------------------------------------------------------------------------------------------------------------
// Three cross-caps, and four.

// Lawson's eta_m,1 (the same paper, section 8, Theorem 4): for every m a minimal surface of the 3-sphere with one side and m + 1 cross-caps. A soap film is spanned in a frame of four arcs of great circles, from
// Q2 = (0, 0, 1, 0) over P1 = (1, 0, 0, 0) to -Q2, on along the circle x1 = x2 = 0 to Q1, at PI / (m + 1) from Q2, over to P2 = (0, 1, 0, 0), and back to Q2; half turns about its sides make the rest of
// the surface, 4 (m + 1) such pieces. The film has no closed formula. Here the four pieces round -Q2 are a square, a and b from -1 to 1, where a -> -a and b -> -b are the half turns about the lines
// a = 0 and b = 0. The first part of each coordinate has the film's sides exactly, each run along with a speed of its own (the first four numbers). The other sixteen add what is zero on the sides:
// they make the area as small as it can be with so many (Ritz's way). It is 46.1417 for m = 2 and 59.991 for m = 3, and the surface lies within 0.0013 of a solution with 40 numbers, being 5 across.
//   u         4 times the number of the square, and a
//   off       how far from the point below the arcs begin that would show through there
function lawson(m, [k0, k1, k2, k3, ...n], off) {
  const count = m + 1, g = (PI * m) / count, h = SQRT1_2;
  const at = (u, b) => {
    const q = round(u / 4), a = u - 4 * q, A = a * a, B = b * b, C = 1 - A, D = 1 - B, s0 = g * a * (1 + k0 * C), s1 = (PI / 2) * a * (1 + k1 * C), s2 = PI * b * (1 + k2 * D), s3 = (PI / 2) * b * (1 + k3 * D), c3 = cos(s3);
    const x1 = C * (sin(s2) + A * b * D * (n[0] + n[1] * B + A * (n[2] + n[3] * B))), x2 = sin(s1) * sin(s3) + a * C * b * D * (n[4] + n[5] * B + A * (n[6] + n[7] * B));
    const x3 = C * (1 - 2 * B - cos(s2)) - A * cos(g) * (c3 - D) - D * cos(s0) + B * cos(s1) + A * C * B * D * (n[8] + n[9] * B + A * (n[10] + n[11] * B));
    const x4 = sin(s0) * c3 + a * C * B * D * (n[12] + n[13] * B + A * (n[14] + n[15] * B));
    // onto the sphere, and into space from the point half way between P1 and P2, the square turned to its place about the axis through the two
    const k = 1 / (sqrt(x1 * x1 + x2 * x2 + x3 * x3 + x4 * x4) - h * (x1 + x2)), t = (TAU * q) / count, c = cos(t), s = sin(t);
    return [k * (c * x3 - s * x4), k * (s * x3 + c * x4), k * h * (x2 - x1)];
  };
  /** The squares, glued where their borders lie in one place. */
  const squares = (N, out = [], as = new Map()) => {
    for (let q = 0; q < count; q++) lattice([4 * q - 1, 4 * q + 1], [-1, 1], N, N, (i, j) => (i % N && j % N ? `${q},${i},${j}` : at(4 * q - 1 + (2 * i) / N, -1 + (2 * j) / N).map((x) => round(1e5 * x)).join()), out, as);
    return out;
  };
  /**
   * The lines. The circle x1 = x2 = 0, which is the unit circle here. From the two points of the axis where all the squares meet, P1 below and -P1 inside, to that circle: four arcs for any two neighbouring squares.
   * And where two squares lie opposite each other, the great circle that they share, here one of radius sqrt 2 about (0, 0, -1). (Below, the squares lie nearly level. The first of the arcs runs close under them
   * there, and so does the great circle: they showed through as a star. So the arc begins `off` away from P1, and the great circle 0.9, an angle of 0.65 on it: deep enough for the bead at its end.)
   */
  const seams = () => {
    const corner = ([x, y]) => { const t = (TAU / count) * round((atan2(y, x) * count) / TAU); return [cos(t), sin(t), 0]; };
    // (P1 is on the line a = 0 of every square, at the b where s2 is PI / 2, found by Newton's rule; and -P1 at -b)
    let b = 0.4;
    for (let i = 0; i < 5; i++) b -= (b * (1 + k2 * (1 - b * b)) - 0.5) / (1 + k2 * (1 - 3 * b * b));
    const arcs = [b, -b].flatMap((v) => [0.1, -0.1].map((step, i) => {
      const way = crossing(at, [0, v], [4, v], step, (q) => q[2] * v > 0);
      return { closed: false, points: [...way.filter((p) => v < 0 || i || len(sub(p, way[0])) > off), corner(way.at(-1))] };
    }));
    const great = m % 2 ? turned(count, [circle([0, 0, -1], [0, 0, -SQRT2], [SQRT2, 0, 0], 0.65)]).slice(0, count / 2) : [];
    return [circle([0, 0, 0], [1, 0, 0], [0, 1, 0]), ...turned(count, arcs), ...great];
  };
  return { mesh: (k) => evenly(at, squares(6), 0.22 / k, 0.0042 / k ** 2), seams };
}
const DYCK = [0.084, -0.266, 0.17, -0.608, -3.33, 2.434, 1.978, -1.997, 0.222, -1.24, -0.696, -2.288, -5.397, 0.977, 2.833, -1.246, -4.065, 1.898, -1.192, 1.755];
const FOUR = [0.133, -0.453, 0.317, -0.779, -3.479, 2.598, 1.656, -1.347, 0.134, -1.059, -0.327, -3.189, -8.654, 2.846, 5.295, -4.46, -6.455, 2.373, 0.633, 1.515];

// ---------------------------------------------------------------------------------------------------------------
// The Möbius band.

// Boy's surface with the point above its three lobes sent to infinity: a flat sheet that winds through itself in three tunnels, the same from above and from below. In a round rim it is what Carlo Séquin calls
// a Boy cap, and builds one-sided surfaces of every kind from (Cross-Caps, Boy Caps, Boy Cups, Bridges 2013). It is Kusner's surface with p = 3, turned inside out about its own middle, cut off CAP_R from
// the axis, which is at r = capFrom(t); and its waves, which run on to infinity, are laid flat toward there.
const CAP_R = 2.4, capFrom = (t) => 0.27704 - 0.013 * cos(3 * t) + 0.0008 * cos(6 * t);
function capAt(t, v) {
  const from = capFrom(t), r = from + (1 - from) * v, x = r * cos(t), y = r * sin(t), r3 = r ** 3, r5 = r ** 5, r6 = r3 * r3, x5 = r5 * cos(5 * t), y5 = r5 * sin(5 * t), x6 = r6 * cos(6 * t), y6 = r6 * sin(6 * t);
  const dr = x6 + sqrt(5) * r3 * cos(3 * t) - 1, di = y6 + sqrt(5) * r3 * sin(3 * t), a = -1.5 * ((y - y5) * dr - (x - x5) * di), b = -1.5 * ((x + x5) * dr + (y + y5) * di), c = y6 * dr - (1 + x6) * di;
  const k = (dr * dr + di * di) / (a * a + b * b + c * c), far = (k * k * (a * a + b * b)) / (CAP_R * CAP_R);
  return [a * k, b * k, c * k * (1 - far * far)];
}
/** Where it passes through itself: three loops from its middle, where w^3 = (3 - sqrt 5) / 2. */
function capSeams() {
  const v = (((3 - sqrt(5)) / 2) ** (1 / 3) - capFrom(0)) / (1 - capFrom(0));
  return turned(3, [loop(capAt, [0, v], [TAU / 3, v], 0.04)]);
}

/**
 * A strip of paper 1 wide, bent along straight lines alone, so that it stays flat paper: on by l, then by `turn` round a rod of radius q that lies at the angle g to it, above it (e = 1) or below; and so on.
 * frame: how it begins, along t, across it b, and n above it. Its rulings once round, [one end, the other, its light], the last the first turned over; and its flat pieces.
 * (24 rulings to a fold: with 16 the rail turned by 5 degrees where one began, and the stage, which rounds a rail off from 4 on, bent the straight edge beside it.)
 */
function rolled(steps, [t, b, n], flats = 4, rolls = 24) {
  const rulings = [], pieces = [], cot = (g) => 1 / tan(g), rule = (at, light) => rulings.push([at(-0.5), at(0.5), light]);
  let p = [0, 0, 0], from = -cot(steps.at(-1).g);                            // (how far a ruling leans: at first as the last rod lies, turned over)
  for (const { l, g, q, e, turn = PI } of steps) {
    const to = cot(g), was = from, [p0, t0, b0, n0] = [p, t, b, n], on = (x, v) => add(p0, add(mul(t0, x), mul(b0, v)));
    pieces.push({ l, from, to, on });
    for (let i = 0; i < flats; i++) rule((v) => on(v * was + (i / flats) * (l + v * (to - was)), v), n0);
    const rod = add(mul(t0, cos(g)), mul(b0, sin(g))), axis = mul(rod, g > 0 ? -e : e), middle = add(on(l, 0), mul(n0, e * q));
    const swing = (w, th) => add(add(mul(w, cos(th)), mul(cross(axis, w), sin(th))), mul(axis, dot(axis, w) * (1 - cos(th)))), along = (th) => add(add(middle, swing(mul(n0, -e * q), th)), mul(rod, q * th * abs(to)));
    for (let i = 0; i < rolls; i++) { const th = (turn * i) / rolls; rule((v) => add(along(th), swing(add(mul(t0, v * to), mul(b0, v)), th)), swing(n0, th)); }
    p = along(turn); [t, b, n] = [t0, b0, n0].map((w) => swing(w, turn)); from = to;
  }
  rule((v) => add(p, add(mul(t, v * from), mul(b, v))), n);
  return { rulings, pieces };
}
/** The mesh of a band of paper: a ruling is lit alike from end to end. (Asked of a chart, the light was wrong where many rulings of the elastic band run together on an edge.) */
function paper(R, across = 6) {
  const pos = [], nrm = [], tri = [], weld = [], row = across + 1, last = R.length - 1;
  R.forEach(([p, q, n], i) => { for (let j = 0; j <= across; j++) { pos.push(...mix(p, q, j / across)); nrm.push(...n); weld.push(i < last ? i * row + j : across - j); } });
  for (let i = 0; i < last; i++) for (let j = 0; j < across; j++) { const a = i * row + j, b = a + row; tri.push(a, b, a + 1, b, b + 1, a + 1); }
  return { pos, nrm, tri, weld };
}

// The triangular band: a strip round three rods of the diameters d, d and 2d, with which Michael Sadowsky proved in 1930 that a Möbius band can be bent from flat paper (translated by Hinz and Fried,
// arXiv 1408.3034). The thinner the rods, the more it is a triangle, and the shorter it can be: sqrt 3 times its width in the end, and no smooth Möbius band of paper is as short as that
// (Richard Schwartz, The optimal paper Moebius band, Annals of Mathematics 201, 2025). This one is 2.52 times as long as wide.
function triangle(d = 0.08, l = 0.84) {
  const g = PI / 3, s = (sqrt(3) * PI * d) / 2;
  return rolled([{ l: l - s, g, q: d / 2, e: 1 }, { l: l - (PI * d) / sqrt(3), g: -g, q: d / 2, e: -1 }, { l: l - s, g, q: d, e: -1 }], [[1, 0, 0], [0, 1, 0], [0, 0, 1]]).rulings;
}

// The trihexaflexagon (Arthur Stone, Princeton, 1939): a strip of nine triangles folded at every third, always the same way, which is a Möbius band with three half twists. Each side of the hexagon lies over
// the next one, so the strip climbs, by the angle s, and is rolled a little farther than half round. (Folded tight, its sides are sqrt 3 long and meet in the middle, where three rails have no room.
// Here they are as long, with open folds of radius q between them, and the rails pass over one another round a small window.)
function flexagon(l = sqrt(3), q = 1 / 8) {
  const fold = (s) => { const g = atan2(sqrt(3) * cos(s), 1), turn = TAU - 2 * acos((sqrt(3) / 2) * sin(s)); return { g, turn, l: (q * (2 * cos(s) - (turn * sin(s)) / (2 * tan(g) * hypot(0.5, (sqrt(3) / 2) * cos(s))))) / sin(s) }; };
  let lo = 1e-4, hi = 1.2;
  for (let i = 0; i < 50; i++) { const s = (lo + hi) / 2; if (fold(s).l > l) lo = s; else hi = s; }
  const { g, turn } = fold(lo), step = (e) => ({ l, g: -e * g, q, e, turn });
  return rolled([step(-1), step(1), step(-1)], [[cos(lo), 0, sin(lo)], [0, 1, 0], [-sin(lo), 0, cos(lo)]]);
}
/** The creases between the three triangles of a side: from the middle of its long edge to the two ends of its short one. */
const creases = ({ pieces }) => pieces.flatMap(({ l, from, to, on }) => { const v = to > from ? 0.5 : -0.5; return [-v * from, l - v * to].map((x) => ({ closed: false, points: [0, 1, 2, 3, 4, 5, 6].map((i) => on(l / 2 + ((x - l / 2) * i) / 6, v - (v * i) / 3)) })); });

// The elastic band: what a strip of paper, 2 PI times as long as wide, springs into when its ends are glued after half a twist, the shape that costs least bending. Sadowsky asked for it in 1930; Eugene
// Starostin and Gert van der Heijden found its equations and solved them (The shape of a Möbius strip, Nature Materials 6, 2007). Its middle line bends by BEND and its rulings lean by LEAN, two series of
// cos (j + 1/2) x, where x runs from 0 to PI over half the strip and EASE slows it at the end: fitted to a solution of their problem, from which no edge is farther than 0.0023. The bending energy is 20.62
// (the least is 20.61). Whatever the numbers were, the paper would be flat.
const BEND = [1.6944, -0.7361, -0.2525, -0.1556, -0.0536, 0.1058], LEAN = [-0.0932, 0.7564, 0.1795, 0.0511, 0.0242, -0.0058], EASE = 0.6139;
function elastic(n = 80) {
  const sum = (list, x) => list.reduce((s, c, j) => s + c * cos((j + 0.5) * x), 0), half = [], x = (i) => (PI * i) / n, s = (i) => x(i) + EASE * sin(x(i));
  let r = [0, 0, 0], t = [1, 0, 0], b = [0, 0, 1];
  for (let i = 0; i <= n; i++) {
    const d = mul(add(b, mul(t, sum(LEAN, x(i)))), 0.5);
    half.push([sub(r, d), add(r, d), cross(b, t)]);
    // the strip turns about its ruling, by as much as it bends in this step
    const w = mul(add(b, mul(t, sum(LEAN, x(i + 0.5)))), sum(BEND, x(i + 0.5)) * (s(i + 1) - s(i))), a = len(w), u = mul(w, 1 / a), swing = (p, q) => add(add(mul(p, cos(q)), mul(cross(u, p), sin(q))), mul(u, dot(u, p) * (1 - cos(q))));
    r = add(r, mul(swing(t, a / 2), s(i + 1) - s(i))); t = swing(t, a); b = swing(b, a);
  }
  // The other half is this one, turned half round the axis y and run back; the last ruling lies on that axis. (By these numbers it ends 0.0002 beside it. Moved there alone it left a nick in the rail, for the rulings
  // run together at that edge: so all of them give way a little.)
  for (const e of [0, 1]) for (const c of [0, 2]) { const beside = half[n][e][c]; half.forEach((r, i) => { r[e][c] -= beside * smoothstep(0, n, i); }); }
  const over = ([p, q, w]) => [-p, q, -w];
  return [...half.slice(1).reverse().map(([p, q, light]) => [over(q), over(p), over(light)]), ...half];
}

// ---------------------------------------------------------------------------------------------------------------

export const ONE_SIDED = {
  kusner_five: { id: 'kusner_five', closed: true, sides: 1, mesh: (k) => evenly(inDisc(fiveAt), disc(12), 0.13 / k, 0.0026 / k ** 2), front: 1, eye: { az: 54, el: -60 }, seams: fiveSeams },
  boy_cube: { id: 'boy_cube', closed: true, sides: 1, mesh: () => solidMesh(boyCube(), { round: 0.06 }), front: 1, eye: { az: 49, el: 33 }, seams: () => cubeSeams(0.06) },
  ida: { id: 'ida', closed: true, sides: 1, mesh: (k) => evenly(idaAt, bottle(12, 12), 0.18 / k, 0.0032 / k ** 2), front: 1, eye: { az: 46, el: 26 }, seams: idaSeams },
  lawson_klein: { id: 'lawson_klein', closed: true, sides: 1, mesh: (k) => evenly(tauAt, bottle(12, 12), 0.24 / k, 0.0045 / k ** 2), front: 1, eye: { az: 55, el: -28 }, seams: tauSeams },
  lawson_dyck: { id: 'lawson_dyck', closed: true, sides: 1, ...lawson(2, DYCK, 0.2), front: 1, eye: { az: 62, el: -24 } },
  lawson_four: { id: 'lawson_four', closed: true, sides: 1, ...lawson(3, FOUR, 0.7), front: 1, eye: { az: 45, el: -20 } },
  boy_cap: { id: 'boy_cap', closed: false, sides: 1, mesh: (k) => evenly(capAt, ring(18, 5), 0.18 / k, 0.0035 / k ** 2), front: 1, eye: { az: 8, el: 56 }, seams: capSeams },
  paper_triangle: { id: 'paper_triangle', closed: false, sides: 1, mesh: () => paper(triangle()), front: 1, eye: { az: 60, el: 52 } },
  hexaflexagon: { id: 'hexaflexagon', closed: false, sides: 1, mesh: () => paper(flexagon().rulings), front: 1, eye: { az: -8, el: 56 }, lines: () => creases(flexagon()) },
  elastic_band: { id: 'elastic_band', closed: false, sides: 1, mesh: () => paper(elastic(), 12), front: 1, eye: { az: 0, el: 70 } },
};
