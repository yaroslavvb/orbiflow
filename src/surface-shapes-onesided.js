// surface-shapes-onesided.js — surfaces with one side: closed ones, which cannot stand in space without passing through themselves,
// and Möbius bands of paper.

import { add3 as add, sub3 as sub, scale3 as mul, mix3 as mix, dot3 as dot, cross3 as cross, norm3 as norm, len3 as len } from './gl-math.js';
import { solidMesh, crossingsOfFaces } from './surface-solid.js';

const { PI, SQRT1_2, abs, cos, sin, sqrt, exp, log, hypot, atan2, round, floor, max, min } = Math, TAU = 2 * PI, DEG = PI / 180;

// ---------------------------------------------------------------------------------------------------------------
// Where a sheet passes through itself.

/** The point of a chart, how it runs along its two numbers, and its normal. */
function flat(f, u, v, e = 1e-4) {
  const U = mul(sub(f(u + e, v), f(u - e, v)), 0.5 / e), V = mul(sub(f(u, v + e), f(u, v - e)), 0.5 / e);
  return { P: f(u, v), U, V, N: cross(U, V) };
}
/**
 * The line along which a chart passes through itself, to the last digit: from two places a, b of it that lie in one point (nearly), on along both sheets by steps of h,
 * until it is back. Each step goes to where three planes meet: the two sheets' own, and one across the way (Newton).
 */
export function crossing(f, a, b, h, most = 900) {
  let [u, v] = a, [s, t] = b, p = f(u, v), way = null;
  const points = [];
  for (let k = 0; k < most; k++) {
    let q = p;
    for (let i = 0, on = way; i < 5; i++) {
      const A = flat(f, u, v), B = flat(f, s, t), n = norm(cross(A.N, B.N));
      if (!on) on = n;
      const aa = dot(A.N, A.N), bb = dot(B.N, B.N), ab = dot(A.N, B.N), x = dot(A.N, sub(A.P, p)), y = dot(B.N, sub(B.P, p)), d = aa * bb - ab * ab;
      q = add(add(p, mul(on, k ? h : 0)), add(mul(A.N, (x * bb - y * ab) / d), mul(B.N, (y * aa - x * ab) / d)));
      const c = sub(q, A.P), e = sub(q, B.P);
      u += dot(cross(c, A.V), A.N) / aa; v += dot(cross(A.U, c), A.N) / aa; s += dot(cross(e, B.V), B.N) / bb; t += dot(cross(B.U, e), B.N) / bb;
      if (i === 4) { const m = norm(cross(A.N, B.N)); way = way && dot(m, way) < 0 ? mul(m, -1) : m; }
    }
    if (k > 3 && len(sub(q, points[0])) < 0.75 * h) return { closed: true, points, a: [u, v], b: [s, t], way };
    points.push(q); p = q;
  }
  return { closed: false, points, a: [u, v], b: [s, t], way };
}

// ---------------------------------------------------------------------------------------------------------------
// A mesh that lies evenly.

/**
 * A surface that is thrown into space from the 3-sphere, or turned inside out, is ten times as wide in one place as in another, and the rows and columns of a chart lie as
 * unevenly. So a few triangles are cut up here until none has a side longer than `long`, and none along which the light turns by more than `bend`. It is always the longest
 * side of a triangle that is halved, for both that share it, so that no needles grow (Cecilia Rivara, Algorithms for refining triangular grids, 1984).
 *   f(u, v)   the sheet
 *   first     the triangles to begin with: [{ v: the numbers of its three points, at: their places [u, v] }]. Where the chart is glued to itself a point has one number and two
 *             places; and as the sheet comes back there with its other side out, it is two points of the mesh, lit from either side (`weld` says that they are one).
 */
export function evenly(f, first, long, bend = 0.3) {
  const P = [], N = [], all = [], left = [], on = new Map(), E = 1e-6, key = (a, b) => (a < b ? a * 1e6 + b : b * 1e6 + a);
  const see = (i, [u, v]) => {
    const p = (P[i] = f(u, v)), n = cross(sub(f(u + E, v), p), sub(f(u, v + E), p));
    if (dot(n, n) > 1e-30) { N[i] = norm(n); return; }
    const q = f(u, v + 1e-3);                                                // (a pole)
    N[i] = norm(cross(sub(f(u + E, v + 1e-3), q), sub(f(u, v + 1e-3 + E), q)));
  };
  const far = (a, b) => { const p = P[a], q = P[b], x = p[0] - q[0], y = p[1] - q[1], z = p[2] - q[2]; return sqrt(x * x + y * y + z * z); };
  const turns = (a, b) => { const n = N[a], m = N[b]; return sqrt(max(0, 2 - 2 * abs(n[0] * m[0] + n[1] * m[1] + n[2] * m[2]))); };
  const put = (v, at) => {
    const [a, b, c] = v, l = [far(a, b), far(b, c), far(c, a)], k = [key(a, b), key(b, c), key(c, a)];
    let s = 0;
    for (const i of [1, 2]) if (l[i] > l[s] || (l[i] === l[s] && k[i] > k[s])) s = i;
    const from = (x) => [x[s], x[(s + 1) % 3], x[(s + 2) % 3]], t = { v: from(v), at: from(at), k: from(k), gone: false };
    for (const q of k) { const two = on.get(q); if (two) two.push(t); else on.set(q, [t]); }
    all.push(t);
    if (l[s] > long || (l[s] > 0.2 * long && max(turns(a, b), turns(b, c), turns(c, a)) > bend)) left.push(t);
  };
  for (const { v, at } of first) { v.forEach((i, c) => { if (!P[i]) see(i, at[c]); }); }
  for (const { v, at } of first) put(v, at);
  while (left.length) {
    const t = left.pop();
    while (!t.gone) {
      // over the longest side to a neighbour whose own is longer still, and so on: the last two share theirs
      let s = t, m = -1;
      for (let o; (o = on.get(s.k[0]).find((x) => x !== s)) && o.k[0] !== s.k[0];) s = o;
      const k = s.k[0], two = on.get(k);
      on.delete(k);
      for (const w of two) {
        const { v: [a, b, c], at: [A, B, C] } = w, M = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2];
        w.gone = true;
        for (const q of [w.k[1], w.k[2]]) on.set(q, on.get(q).filter((x) => x !== w));
        if (m < 0) { m = P.length; see(m, M); }
        put([a, m, c], [A, M, C]); put([m, b, c], [M, B, C]);
      }
    }
  }
  const pos = [], nrm = [], tri = [], weld = [], as = [0, 1].map(() => new Int32Array(P.length).fill(-1));
  for (const { v: [a, b, c], gone } of all) {
    if (gone) continue;
    const g = cross(sub(P[b], P[a]), sub(P[c], P[a]));
    for (const i of [a, b, c]) {
      const n = N[i], back = dot(g, n) < 0 ? 1 : 0, w = back ? -1 : 1;
      if (as[back][i] < 0) { as[back][i] = weld.length; pos.push(P[i][0], P[i][1], P[i][2]); nrm.push(w * n[0], w * n[1], w * n[2]); weld.push(as[1 - back][i] < 0 ? weld.length : as[1 - back][i]); }
      tri.push(as[back][i]);
    }
  }
  return { pos, nrm, tri, weld };
}
/** The triangles to begin with: nu x nv cells of a chart. point(i, j) says which one the point is that has the place (i, j) of the lattice, where it is glued to another. */
function lattice([u0, u1], [v0, v1], nu, nv, point) {
  const out = [], put = (...c) => { const v = c.map(([i, j]) => { const [p, q] = point(i, j); return p * (nv + 1) + q; }); if (v[0] !== v[1] && v[1] !== v[2] && v[2] !== v[0]) out.push({ v, at: c.map(([i, j]) => [u0 + ((u1 - u0) * i) / nu, v0 + ((v1 - v0) * j) / nv]) }); };
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { put([i, j], [i + 1, j], [i, j + 1]); put([i + 1, j], [i + 1, j + 1], [i, j + 1]); }
  // (points of the lattice are numbered with gaps; the numbers are closed up here)
  const as = new Map();
  for (const { v } of out) v.forEach((p, c) => { if (!as.has(p)) as.set(p, as.size); v[c] = as.get(p); });
  return out;
}
/** A disc whose rim is glued to itself, opposite points one: the projective plane; or (from > 0) a ring glued so along its inner... */
const disc = (from, nu, nv) => lattice([0, TAU], [from, 1], nu, nv, (i, j) => (j === 0 && !from ? [0, 0] : [j === nv ? i % (nu / 2) : i % nu, j]));
/** A tube that closes turned over: (u1, v) is (u0, PI - v). */
const bottle = (nu, nv) => lattice([0, PI], [0, TAU], nu, nv, (i, j) => (i === nu ? [0, (nv + nv / 2 - j) % nv] : [i, j % nv]));

// ---------------------------------------------------------------------------------------------------------------
// The projective plane.

// Kusner's surfaces (Rob Kusner, Conformal geometry and complete minimal surfaces, Bulletin AMS 17, 1987): for every odd p a minimal projective plane with p flat ends, the
// plane w = r e^(it) with w and -1 / conj w one point; turned inside out about a point of its axis, each end closes to a smooth point. p = 3 is Boy's surface as Bryant and he
// gave it (surface-shapes.js). This is p = 5. (The survey of Lopez and Martin, Publicacions Matematiques 43, 1999, p. 397, has the data; integrated here by hand.)
const FIVE_C = 0.8;
export function fiveAt(t, r) {
  const x = r * cos(t), y = r * sin(t), r2 = r * r, r5 = r2 * r2 * r, r9 = r5 * r2 * r2, r10 = r5 * r5;
  const x5 = r5 * cos(5 * t), y5 = r5 * sin(5 * t), x9 = r9 * cos(9 * t), y9 = r9 * sin(9 * t), x10 = r10 * cos(10 * t), y10 = r10 * sin(10 * t);
  const dr = x10 + 1.5 * x5 - 1, di = y10 + 1.5 * y5, dd = dr * dr + di * di || 1e-300;
  const a = (-1.25 * ((y - y9) * dr - (x - x9) * di)) / dd, b = (-1.25 * ((x + x9) * dr + (y + y9) * di)) / dd, c = (y10 * dr - (1 + x10) * di) / dd - FIVE_C, g = a * a + b * b + c * c || 1e-300;
  return [a / g, b / g, c / g];
}
/** Lines and what they become under the turns by 1 / n of a whole turn about z. */
const turned = (n, lines) => Array.from({ length: n }, (_, k) => { const c = cos((TAU * k) / n), s = sin((TAU * k) / n); return lines.map((l) => ({ closed: l.closed, points: l.points.map(([x, y, z]) => [c * x - s * y, s * x + c * y, z]) })); }).flat();
// Its five ends all go through one point. Ten loops begin and end there, where two of the five sheets cross; and a ring goes round the axis.
function fiveSeams() {
  const r = 2 ** -0.2, loop = (k) => { const { points } = crossing(fiveAt, [0, r], [(k * TAU) / 5, r], 0.05); return { closed: false, points: [...points, points[0]] }; }, ring = crossing(fiveAt, [0.0262, 0.4938], [0.8639, 0.9063], 0.05);
  return [...turned(5, [loop(1), loop(2)]), { closed: true, points: ring.points }];
}

// ---------------------------------------------------------------------------------------------------------------
// The Klein bottle.

// Ida (George Francis, Donna Cox and Ray Idaszak, Urbana, 1987; Francis, A Topological Picturebook): the Etruscan Venus, a Klein bottle of ovals with twelve pinch points,
// taken along Apéry's way from the Roman surface to Boy's until all twelve are gone. t + pi and s turned over is the same point.
export function idaAt(t, v) {
  const s = v - PI / 2, c = cos(s), d = 1 - 0.5 * sin(3 * t) * sin(2 * s);
  return [(0.5 * cos(2 * t) * c + cos(t) * sin(s)) / d, (0.5 * sin(2 * t) * c - sin(t) * sin(s)) / d, c / d];
}

// Lawson's Klein bottle tau_2,1 (Blaine Lawson, Complete minimal surfaces in S3, Annals of Mathematics 92, 1970): a great circle of the 3-sphere that turns in two planes at
// once, twice as fast in the one, (cos 2x cos y, sin 2x cos y, cos x sin y, sin x sin y). Thrown to space from the point (0, a, b, 0), as far from it as a point can be.
const TAU_A = 1 / sqrt(3), TAU_B = sqrt(2 / 3);
export function tauAt(x, v) {
  const y = v - PI / 2, c = cos(y), s = sin(y), q2 = sin(2 * x) * c, q3 = cos(x) * s, d = 1 - TAU_A * q2 - TAU_B * q3;
  return [(cos(2 * x) * c) / d, (sin(x) * s) / d, (TAU_B * q2 - TAU_A * q3) / d];
}
const tauSeams = () => [{ closed: true, points: Array.from({ length: 160 }, (_, i) => tauAt((PI * i) / 160, PI / 2)) }];

// ---------------------------------------------------------------------------------------------------------------
// Lawson's surfaces.

const DYCK = [[[-1.15, 0, 2], [-2.15, 1, 1], [3.05, 2, 0], [-1.74, 2, 1], [2.68, 2, 2], [-1.76, 3, 0]],
  [[-0.71, 0, 0], [-0.56, 0, 1], [-0.42, 1, 0], [-1.27, 2, 0], [4.27, 2, 1], [1.23, 3, 0]],
  [[3.2, 0, 0], [-3.5, 0, 1], [7.92, 1, 0], [-2.78, 1, 1], [4.99, 3, 0]],
  [[1.2, 0, 1], [1.8, 1, 0], [-3.37, 3, 0]]];
const FOUR = [[[4.36, 0, 0], [-9.71, 0, 1], [-5.04, 1, 0], [14.44, 1, 2], [3.8, 2, 0], [-2.61, 2, 1], [-6.57, 2, 3]],
  [[-0.91, 0, 0], [-0.66, 0, 1], [-1.34, 0, 2], [5.32, 1, 2], [-1.98, 2, 0], [19.01, 2, 2], [1.16, 3, 0], [26.09, 3, 1]],
  [[25.6, 0, 0], [-18.17, 0, 1], [14.54, 1, 0], [23.61, 3, 0]],
  [[2.52, 0, 3], [-7.19, 1, 3]]];
export function eta(m, ang, terms) {
  const g = (PI * m) / (m + 1), cb = -cos(g), c = cos(ang), s = sin(ang);
  const [p1, p2, p3, p4] = terms.map((list) => { const C = new Float64Array(16); for (const [x, i, j] of list) C[4 * i + j] = x; return (A, B) => C[0] + B * (C[1] + B * (C[2] + B * C[3])) + A * (C[4] + B * (C[5] + B * (C[6] + B * C[7])) + A * (C[8] + B * (C[9] + B * (C[10] + B * C[11])) + A * (C[12] + B * (C[13] + B * (C[14] + B * C[15]))))); });
  return (u, b) => {
    const q = round(u / 4), a = u - 4 * q, A = a * a, B = b * b, sa = sin((PI * a) / 2), ca = cos((PI * a) / 2), sb = sin((PI * b) / 2), cc = cos((PI * b) / 2);
    const x1 = 2 * sb * cc * (1 - A) * (1 + A * p1(A, B)), x2 = sa * sb * (1 + (1 - A) * (1 - B) * p2(A, B)), x4 = sin(g * a) * cc * (1 + (1 - A) * B * p4(A, B));
    const x3 = (1 - A) * (2 * sb * sb - 2 * B) + A * cb * (cc - 1 + B) - (1 - B) * cos(g * a) + B * ca + A * (1 - A) * B * (1 - B) * p3(A, B);
    const d = 1 / (sqrt(x1 * x1 + x2 * x2 + x3 * x3 + x4 * x4) - c * x1 - s * x2), t = (TAU * q) / (m + 1), co = cos(t), si = sin(t);
    return [(co * x3 - si * x4) * d, (si * x3 + co * x4) * d, (c * x2 - s * x1) * d];
  };
}
/** The squares to begin with, cut n x n, glued where their borders lie in one place. */
function squares(f, count, n) {
  const out = [], as = new Map(), point = (q, i, j) => { const u = 4 * q - 1 + (2 * i) / n, v = -1 + (2 * j) / n, k = i && j && i < n && j < n ? `${q} ${i} ${j}` : f(u, v).map((x) => round(1e5 * x)).join(); if (!as.has(k)) as.set(k, as.size); return { v: as.get(k), at: [u, v] }; };
  const put = (...c) => out.push({ v: c.map((p) => p.v), at: c.map((p) => p.at) });
  for (let q = 0; q < count; q++) for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const a = point(q, i, j), b = point(q, i + 1, j), c = point(q, i, j + 1), d = point(q, i + 1, j + 1); put(a, b, c); put(b, d, c); }
  return out;
}
export const dyckAt = eta(2, 45 * DEG, DYCK), fourAt = eta(3, 48 * DEG, FOUR);

// ---------------------------------------------------------------------------------------------------------------
// The Möbius band.

// Boy's surface with the point above its three lobes sent to infinity: a flat sheet that winds through itself in three tunnels. Kusner's surface with p = 3, turned inside out about its own middle.
const CAP_FROM = 0.27;
export function capAt(t, r) {
  const x = r * cos(t), y = r * sin(t), r2 = r * r, r3 = r2 * r, r5 = r3 * r2, r6 = r3 * r3, q = sqrt(5);
  const x3 = r3 * cos(3 * t), y3 = r3 * sin(3 * t), x5 = r5 * cos(5 * t), y5 = r5 * sin(5 * t), x6 = r6 * cos(6 * t), y6 = r6 * sin(6 * t);
  const dr = x6 + q * x3 - 1, di = y6 + q * y3, dd = dr * dr + di * di || 1e-300;
  const a = (-1.5 * ((y - y5) * dr - (x - x5) * di)) / dd, b = (-1.5 * ((x + x5) * dr + (y + y5) * di)) / dd, c = (y6 * dr - (1 + x6) * di) / dd, g = a * a + b * b + c * c || 1e-300;
  return [a / g, b / g, c / g];
}

/**
 * A strip of paper of width 1 that runs straight and is rolled round rods, over and over: on by l, then by `turn` round a rod of radius q that lies at the angle g across it, above it (e = 1) or
 * below. Its rulings, [left end, right end], once round (the last is the first turned over), and its flat pieces. frame: how it runs to begin with, along t, with n above it.
 */
function rolled(steps, [t, b, n], flats = 4, rolls = 16) {
  const rulings = [], flat = [], cot = (g) => cos(g) / sin(g);
  let p = [0, 0, 0], from = -cot(steps.at(-1).g);
  for (const { l, g, q, e, turn = PI } of steps) {
    const to = cot(g), at = (x, v, p0 = p, t0 = t, b0 = b) => add(p0, add(mul(t0, x), mul(b0, v))), a = add(mul(t, cos(g)), mul(b, sin(g))), axis = mul(a, g > 0 ? -e : e), way = [p, t, b];
    flat.push({ l, from, to, at: (x, v) => at(x, v, ...way) });
    for (let i = 0; i < flats; i++) { const x = i / flats; rulings.push([-0.5, 0.5].map((v) => at((1 - x) * v * from + x * (l + v * to), v))); }
    const c = add(at(l, 0), mul(n, e * q)), arm = mul(n, -e * q), round = (w, th) => add(add(mul(w, cos(th)), mul(cross(axis, w), sin(th))), mul(axis, dot(axis, w) * (1 - cos(th))));
    const on = (th) => ({ p: add(add(c, round(arm, th)), mul(a, q * th * abs(to))), t: round(t, th), b: round(b, th), n: round(n, th) });
    for (let i = 0; i < rolls; i++) { const s = on((turn * i) / rolls); rulings.push([-0.5, 0.5].map((v) => at(v * to, v, s.p, s.t, s.b))); }
    ({ p, t, b, n } = on(turn));
    from = to;
  }
  rulings.push([-0.5, 0.5].map((v) => add(p, add(mul(t, v * from), mul(b, v)))));
  return { rulings, flat };
}
/** A band given by its rulings, as a chart. */
const ruled = (R, across = 6) => ({ name: 'band', f: (u, v) => { const k = max(0, min(R.length - 2, floor(u))), x = u - k; return mix(mix(R[k][0], R[k + 1][0], x), mix(R[k][1], R[k + 1][1], x), v); }, u: [0, R.length - 1], v: [0, 1], n: [R.length - 1, across] });

// Sadowsky's band (Michael Sadowsky, 1930: the first proof that a Möbius band can be bent from flat paper), a strip round three rods of the diameters d, d and 2d, that crosses each at 60 degrees. With
// ever thinner rods it lies as a triangle, and is as short as a Möbius band of paper can be: sqrt 3 times its width (Richard Schwartz, The optimal paper Moebius band, 2023).
function triangle(d = 0.12, l = 1.02) {
  const s = (sqrt(3) * PI * d) / 2, g = 60 * DEG;
  return rolled([{ l: l - s, g, q: d / 2, e: 1 }, { l: l - (PI * d) / sqrt(3), g: -g, q: d / 2, e: -1 }, { l: l - s, g, q: d, e: -1 }], [[1, 0, 0], [0, 1, 0], [0, 0, 1]]);
}

// The trihexaflexagon (Arthur Stone, Princeton, 1939): a strip of nine triangles, folded at every third, always the same way: three half twists. Each side of the hexagon lies over the next one, so
// the strip climbs, by the angle s, and is rolled round a little more than half a turn.
function flexagon(l = 1.8, q = 0.05) {
  const at = (s) => { const g = atan2(sqrt(3) * cos(s), 1), turn = TAU - 2 * Math.acos((sqrt(3) / 2) * sin(s)); return { g, turn, l: (q * (2 * cos(s) - (turn / Math.tan(g)) * ((0.5 * sin(s)) / hypot(0.5, (sqrt(3) / 2) * cos(s))))) / sin(s) }; };
  let lo = 1e-4, hi = 1.2;
  for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; if (at(m).l > l) lo = m; else hi = m; }
  const { g, turn } = at(lo), step = (e) => ({ l, g: -e * g, q, e, turn });
  return rolled([step(-1), step(1), step(-1)], [[cos(lo), 0, sin(lo)], [0, 1, 0], [-sin(lo), 0, cos(lo)]]);
}
/** The creases inside a side: from the middle of its long edge to the ends of its short one. */
const creases = ({ flat }) => flat.flatMap(({ l, from, to, at }) => { const v = to > from ? 0.5 : -0.5; return [-v * from, l - v * to].map((x) => ({ closed: false, points: Array.from({ length: 9 }, (_, i) => at(l / 2 + ((x - l / 2) * i) / 8, v - (2 * v * i) / 8)) })); });

// ---------------------------------------------------------------------------------------------------------------
// The Boy-cube.

const LEVELS = [[0, [[0, 0], [3, 0], [3, 3], [1, 3], [1, 4], [0, 4]]], [-1, [[0, 0], [3, 0], [3, 3], [2, 3], [2, 1], [1, 1], [1, 2], [0, 2]]], [-2, [[0, 2], [4, 2], [4, 3], [2, 3], [2, 4], [0, 4]]], [2, [[1, 1], [2, 1], [2, 4], [1, 4]]], [1, [[1, 2], [4, 2], [4, 3], [1, 3]]]];
const WIDTHS = [0, 1.07, 2.03, 2.96, 4.05];
function boyCube() {
  const third = ([x, y, z]) => [z + 2, 4 - x, 2 - y], uneven = ([x, y, z]) => [WIDTHS[x], 4 - WIDTHS[4 - y], WIDTHS[z + 2] - 2];
  return LEVELS.flatMap(([z, P]) => { const a = P.map(([x, y]) => [x, y, z]), b = a.map(third); return [a, b, b.map(third)]; }).map((ring) => ring.map(uneven));
}

// ---------------------------------------------------------------------------------------------------------------

export const ONE_SIDED = {
  kusner_five: { id: 'kusner_five', closed: true, sides: 1, front: 1, eye: { az: 90, el: -50 }, mesh: (k) => evenly(fiveAt, disc(0, 20, 5), 0.12 / k, 0.3 / k), seams: fiveSeams },
  ida: { id: 'ida', closed: true, sides: 1, front: 1, eye: { az: 40, el: 20 }, mesh: (k) => evenly(idaAt, bottle(12, 12), 0.16 / k, 0.3 / k), seams: () => [] },
  lawson_klein: { id: 'lawson_klein', closed: true, sides: 1, front: 1, eye: { az: 45, el: -35 }, mesh: (k) => evenly(tauAt, bottle(12, 12), 0.2 / k, 0.3 / k), seams: tauSeams },
  lawson_dyck: { id: 'lawson_dyck', closed: true, sides: 1, front: 1, eye: { az: 0, el: 10 }, mesh: (k) => evenly(dyckAt, squares(dyckAt, 3, 6), 0.2 / k, 0.35 / k), seams: () => [] },
  lawson_four: { id: 'lawson_four', closed: true, sides: 1, front: 1, eye: { az: 20, el: 10 }, mesh: (k) => evenly(fourAt, squares(fourAt, 4, 6), 0.2 / k, 0.35 / k), seams: () => [] },
  boy_cube: { id: 'boy_cube', closed: true, sides: 1, front: 1, eye: { az: 60, el: 30 }, mesh: () => solidMesh(boyCube(), { round: 0.06 }), seams: () => crossingsOfFaces(boyCube(), 0.06) },
  paper_triangle: { id: 'paper_triangle', closed: false, sides: 1, front: 1, eye: { az: 0, el: 50 }, charts: () => [ruled(triangle().rulings)] },
  hexaflexagon: { id: 'hexaflexagon', closed: false, sides: 1, front: 1, eye: { az: 0, el: 60 }, charts: () => [ruled(flexagon().rulings)], lines: () => creases(flexagon()) },
  boy_cap: { id: 'boy_cap', closed: false, sides: 1, front: 1, eye: { az: 0, el: 72 }, mesh: (k) => evenly(capAt, disc(CAP_FROM, 18, 5), 0.2 / k, 0.3 / k) },
};
