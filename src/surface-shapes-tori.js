// surface-shapes-tori.js: famous smooth tori (pure: no page, no GL). Every one is the surface o: one handle, two sides, no rim.
//
// A torus is a rectangle whose opposite sides are one. So most of these are one chart that closes on itself both ways, and that is
// the proof that it is a torus, however it is knotted in space or passes through itself.

import { mod, add3 as add, sub3 as sub, scale3 as mul, dot3 as dot, len3 as len, norm3 as norm, cross3 as cross } from './gl-math.js';

const { PI, sin, cos, tan, asin, atan, atan2, sinh, cosh, sqrt, exp, hypot, floor } = Math, TAU = 2 * PI, NO_SEAMS = () => [];
/** One chart that closes both ways, u from 0 to `u` and v from 0 to `v`. */
const ring = (f, u, v, n) => () => [{ name: 'torus', f, u: [0, u], v: [0, v], n, wrapU: true, wrapV: true }];
/** A closed line of n points. */
const loop = (n, at) => ({ closed: true, points: Array.from({ length: n }, (_, i) => at((TAU * i) / n)) });

// ---------------------------------------------------------------------------------------------------------------
// The flat torus: a square of paper, its opposite sides joined, laid in space with every length on it kept. No surface smooth enough to
// have a curvature can do that; one that has a tangent plane everywhere, and no more, can (John Nash, 1954; Nicolaas Kuiper, 1955).
// Nobody had seen one until Vincent Borrelli, Saïd Jabrane, Francis Lazarus and Boris Thibert drew it (Flat tori in three-dimensional
// space and convex integration, PNAS, 2012). A round torus, too short every way, is thrown into waves that take up a part of what is
// missing, those into finer waves aslant, and so on for ever. Here are the first two layers, from the round torus that they began
// with, of 9 waves and 34 where theirs have 12 and 80. A layer is written down at a stroke, as Mélanie Theillière does it (Convex
// integration theory without integration, 2019).
//
// What is missing of the square of a length is a sum of squares of dx, dx + 2 dy and dx - 2 dy, and a layer takes up `first`, or `second`, of
// one of them. The first leaves a surface of revolution. So the second is a few points turned about the axis, and the mesh can go with both:
// each fine wave has its four points at the same places as the next, or the light on them would beat, and three of them are on its crest,
// which is what one sees. (One mesh serves the stage and the small picture: with the first layer alone it is a ringed bun.)
const FLAT = { R: 1 / (4 * PI), r: 1 / (10 * PI), waves: 9, fine: 34, first: 0.25, second: 0.5 };

/** Bessel's J_n(x), for x under 3. */
const bessel = (n, x) => { let t = 1, s = 0; for (let k = 1; k <= n; k++) t *= x / 2 / k; for (let k = 0; k < 14; k++) { s += t; t *= (-x * x) / 4 / ((k + 1) * (k + 1 + n)); } return s; };
/** A wave that is 1 / y times as long as it is wide, s of the way through: how far it has gone, [along, up]. Its slope swings as a cosine does, out to the angle whose J_0 is y. */
function wave(y, s) {
  let a = 2.2 * sqrt(1 - y), along = 0, up = 0;
  for (let i = 0; i < 6; i++) a += (bessel(0, a) - y) / bessel(1, a);
  for (let n = 1; n < 10; n++) { const w = ((n & 2 ? -1 : 1) * bessel(n, a) * sin(TAU * n * s)) / (PI * n); if (n & 1) up += w; else along += w; }
  return [along, up];
}
function flatTorus() {
  const { R, r, waves: N, fine: M, first, second } = FLAT, m = 12, per = 4, rows = N * m, cols = 2 * M * per;
  // (squares of lengths, that should all be 1: the round torus has E0 round its section, and `wide` round its axis)
  const E0 = (TAU * r) ** 2, wide = (x) => (TAU * (R + r * cos(TAU * x))) ** 2;
  /** The section of the first layer, x of the way round: [out, up]. */
  const section = (x) => {
    const c = cos(TAU * x), s = sin(TAU * x), l = sqrt(E0 + first * (0.75 - E0 + wide(x) / 4)), [a, b] = wave(sqrt(E0) / l, N * x + 0.25);
    return [R + r * c + (l / N) * (c * b - s * a), r * s + (l / N) * (c * a + s * b)];
  };
  /** The point (x, y) of the square, x round the section and y round the axis. */
  const point = (x, y) => {
    const h = 1e-5, [d, z] = section(x), [d1, z1] = section(x + h), [d0, z0] = section(x - h), p = (d1 - d0) / 2 / h, q = (z1 - z0) / 2 / h, c = cos(TAU * y), s = sin(TAU * y);
    const e = hypot(p, q), g = TAU * d, f = hypot(g, 2 * e), was = (e * g) / f, l = sqrt(was * was + (wide(x) + second * (1 - wide(x)) - g * g) / 8), [a, b] = wave(was / l, M * (x + 2 * y) + 0.25);
    const out = d + ((l / M) * ((a * g * p) / f + b * q)) / e, aside = ((l / M) * 2 * a * e) / f;
    return [out * c - aside * s, out * s + aside * c, z + ((l / M) * ((a * g * q) / f - b * p)) / e];
  };
  // (closer rows on the crests of the first layer, where it turns fastest)
  const row = (j) => { const t = ((j % m) + 0.5) / m; return (floor(j / m) + t + (0.2 * sin(2 * TAU * t) + 0.2 * cos(TAU * t) - 0.2) / TAU - 0.25) / N; };
  /** How far through the fine waves the point i of a row is: three stand on a crest and one in its groove. */
  const through = (i) => floor(i / per) + [0.08, 0.25, 0.42, 0.75][i % per];
  /** The y at which the row x is so far through them. */
  const level = (x, s) => ((s - 0.25) / M - x) / 2;
  const pos = new Float64Array(3 * rows * cols), nrm = new Float64Array(3 * rows * cols), tri = [];
  for (let j = 0; j < rows; j++) for (let i = 0; i < per; i++) {
    const x = row(j), y = level(x, through(i)), h = 1e-5, p = point(x, y), a = point(x + h, y), b = point(x - h, y), c = point(x, y + h), d = point(x, y - h);
    const n = norm(cross([c[0] - d[0], c[1] - d[1], c[2] - d[2]], [a[0] - b[0], a[1] - b[1], a[2] - b[2]]));
    for (let t = 0; t < 2 * M; t++) {
      const w = cos((PI * t) / M), v = sin((PI * t) / M), o = 3 * (j * cols + t * per + i);
      pos[o] = p[0] * w - p[1] * v; pos[o + 1] = p[0] * v + p[1] * w; pos[o + 2] = p[2];
      nrm[o] = n[0] * w - n[1] * v; nrm[o + 1] = n[0] * v + n[1] * w; nrm[o + 2] = n[2];
    }
  }
  // (a fine crest that has gone once round the section comes home half way round the axis)
  const id = (j, i) => (j < rows ? j * cols + (i % cols) : (i + cols / 2) % cols);
  // (four points are cut in two along the diagonal that lies nearer to the sheet, the same one in every fine wave)
  for (let j = 0; j < rows; j++) for (let i = 0; i < per; i++) {
    const x = (row(j) + row(j + 1)) / 2, mid = point(x, level(x, (through(i) + through(i + 1)) / 2));
    const off = (a, b) => hypot(...mid.map((c, k) => c - (pos[3 * a + k] + pos[3 * b + k]) / 2)), up = off(id(j, i), id(j + 1, i + 1)) < off(id(j, i + 1), id(j + 1, i));
    for (let t = i; t < cols; t += per) {
      const a = id(j, t), b = id(j, t + 1), c = id(j + 1, t + 1), d = id(j + 1, t);
      if (up) tri.push(a, b, c, a, c, d); else tri.push(a, b, d, b, c, d);
    }
  }
  return { pos, nrm, tri };
}

// ---------------------------------------------------------------------------------------------------------------
// The umbilic torus: a triangle with curved sides, the deltoid, goes round a ring and makes a third of a turn on the way. So its three
// edges are one, which goes round three times, and its three faces are one too. Christopher Zeeman named it the umbilic bracelet (1976):
// up to scale it is the set of the cubic forms in two variables that have a repeated root. Helaman Ferguson cast it in bronze, and one
// 24 feet across has stood at Stony Brook since 2012. The equations, with a ring of 7 and a deltoid that reaches 3 from its middle, are the
// usual ones (Wikipedia, Umbilic torus).
//
// The mesh is the one face, three times round, from the edge to the edge again. The way across it has the angle u / 3 - v / 2 in the section, on the
// edge too, where the section comes to a stop: so each side of the edge has a light of its own, and it is sharp.
function umbilicTorus(k) {
  const U = 120 * k, V = 20 * k, n = 3 * U, pos = [], nrm = [], tri = [], weld = [], id = (i, j) => ((i + n) % n) * (V + 1) + j;
  for (let i = 0; i < n; i++) for (let j = 0; j <= V; j++) {
    const u = (TAU * i) / U, v = (TAU * j) / V / 3, a = u / 3 - 2 * v, b = u / 3 + v, m = u / 3 - v / 2, d = 7 + cos(a) + 2 * cos(b), z = sin(a) + 2 * sin(b), s = sin(u), c = cos(u);
    pos.push(d * s, d * c, z);
    nrm.push(...norm(cross([d * c - (z * s) / 3, -d * s - (z * c) / 3, (d - 7) / 3], [cos(m) * s, cos(m) * c, sin(m)])));
    weld.push(Math.min(id(i, j), j === V ? id(i + U, 0) : j ? Infinity : id(i - U, V)));
    if (j < V) tri.push(id(i, j), id(i, j + 1), id(i + 1, j), id(i, j + 1), id(i + 1, j + 1), id(i + 1, j));
  }
  return { pos, nrm, tri, weld };
}

// ---------------------------------------------------------------------------------------------------------------
// Henry Wente's torus (1986). Its mean curvature is the same at every point, as a soap bubble's is, and it is no sphere: Heinz Hopf had
// asked whether that can be. From outside it is three bubbles; inside, the sheet runs on from each into the next. Rolf Walter wrote it
// in closed form (Explicit examples to the H-problem of Heinz Hopf, 1987), and that comes down to little: with g = G cos u, the curve
// of one u lies in an upright plane through (cos w, sin w), and goes out from there as (cn v - g) / (1 - g cn v) does. M2 is where
// K = 2 E, as on the elastic curve that is a figure eight; M1 is what closes it after three bubbles.
const M1 = 0.049006913934, M2 = 0.826114765985, WENTE = (() => {
  const mean = (a, b) => { for (let i = 0; i < 7; i++) [a, b] = [(a + b) / 2, sqrt(a * b)]; return a; };
  const K = PI / 2 / mean(1, sqrt(1 - M2)), q = exp((-PI * mean(1, sqrt(1 - M2))) / mean(1, sqrt(M2))), s1 = sqrt(M1 * (1 - M1)), s2 = sqrt(M2 * (1 - M2));
  const D = 1 - 2 * M1 - ((2 * M2 - 1) * s1) / s2, a = sqrt(M1 / (1 - M1)), b = sqrt(M2 / (1 - M2)), G = sqrt(a * b);
  // cn and Jacobi's zeta by their Fourier series in t = PI v / 2 K, and w, which goes 4 PI / 3 while u goes PI
  const cn = [], zn = [], w = [], turn = (u) => { const g = (G * cos(u)) ** 2; return (sqrt(D) * (1 + g)) / (1 - g) / sqrt(1 - M1 * sin(u) ** 2); };
  for (let n = 0; n < 9; n++) {
    let s = 0;
    for (let i = 0; i < 48; i++) s += (turn((PI * i) / 48) * cos((TAU * n * i) / 48)) / 48;
    cn.push(((TAU / sqrt(M2) / K) * q ** (n + 0.5)) / (1 + q ** (2 * n + 1)));
    zn.push(n && ((TAU / K) * q ** n) / (1 - q ** (2 * n)));
    w.push(n && s / n);
  }
  return { cn, zn, w, D, G, a, b, out: (2 * s2) / G, slope: PI / 2 / K, up: 2 * sqrt((D * s2) / s1) };
})();
function wenteAt(u, t) {
  const { D, G, a, b, out, slope, up } = WENTE;
  let cn = 0, sd = 0, zn = 0, w = (4 / 3) * u;                                // (sd: sn dn, the slope of cn the other way round)
  for (let n = 0; n < 9; n++) { const m = 2 * n + 1; cn += WENTE.cn[n] * cos(m * t); sd += WENTE.cn[n] * m * slope * sin(m * t); zn += WENTE.zn[n] * sin(2 * n * t); w += WENTE.w[n] * sin(2 * n * u); }
  const c = cos(u), s = sin(u), g = G * c, W = 1 - M1 * s * s, h = (out * (a * c * c + b) * (cn - g)) / ((D * c * c + W * s * s) * (1 - g * cn)), x = 1 + h * D * c, y = -h * sqrt(D * W) * s;
  return [x * cos(w) - y * sin(w), x * sin(w) + y * cos(w), up * ((g * sd) / (1 - g * cn) + zn)];
}
/**
 * A bubble is small on the chart and large in space: rows and columns draw together at the middle of each, (0, 0), (PI, PI) and (2 PI, 0). And (3 PI, PI) is (0, 0) again:
 * the chart leans by that much, so that it closes straight. (The number of its lines goes by three either way: so the three bubbles are cut alike.)
 */
function wente(s, q) {
  const t = q + s / 3;
  return wenteAt(s - 0.6 * sin(s) * cos(t), t - 0.6 * sin(t) * cos(s));
}
/** Where two bubbles meet: on every ray from the middle of one, the first point in the plane midway to the next. (Inside, where no eye comes, the tubes cross too.) */
function wenteSeams() {
  const arc = Array.from({ length: 49 }, (_, i) => {
    const c = cos((PI * (i - 24)) / 48), s = sin((PI * (i - 24)) / 48);
    let lo = 0, hi = 2.5;
    for (let k = 0; k < 40; k++) { const r = (lo + hi) / 2, p = wenteAt(r * c, r * s); if (p[0] * sin(PI / 3) > p[1] * cos(PI / 3)) lo = r; else hi = r; }
    return wenteAt(lo * c, lo * s);
  });
  return [0, 1, 2].map((k) => { const c = cos((TAU * k) / 3), s = sin((TAU * k) / 3); return { closed: false, points: arc.map(([x, y, z]) => [x * c - y * s, x * s + y * c, z]) }; });
}

// ---------------------------------------------------------------------------------------------------------------
// One of a pair. Do its lengths and its mean curvature tell a surface? Pierre Ossian Bonnet asked it in 1867. Alexander Bobenko, Tim
// Hoffmann and Andrew Sageman-Furnas found two tori that have both the same, point for point, and are two shapes (Compact Bonnet pairs:
// isometric tori with the same curvatures, 2025): bonnet(1) is the first of their Figure 1, and bonnet(-1) the other. Of the four bubbles of
// each, the two small ones show the other side of the sheet, and so they are in both inks.
//
// It is written in the theta function of the rhombic lattice 1/2 + i T, h(z) = sum of Q_n cos((2 n + 1) z): only quotients of it occur, so
// what its terms have in common falls out. Each row of points has a depth w, a frame of three vectors, which never turns about the first
// of them, and a shift; the last two are carried on from v to v by Runge and Kutta's rule. A large bubble is 46 times as wide in
// space as on the chart, and a tube hardly wider at all: so rows and columns draw together at the bubbles, by a law that was fitted to make
// its outline as round as it can be from all sides.
const BONNET = { T: 0.3205128205, W: 0.3890180475872, A: 1.44531765156, B: 1.33527652772, C: 1.05005399924, axis: [-0.848185, 0.132755, -0.512795] };
const Q = [1, -1, -1, 1, 1].map((sign, n) => sign * exp(-PI * BONNET.T * (n + 0.5) ** 2));
/** The terms of h at the height y: Q cosh and Q sinh of (2 n + 1) y, by turns. */
const terms = (y) => Q.flatMap((q, n) => [q * cosh((2 * n + 1) * y), q * sinh((2 * n + 1) * y)]);
/** h and its slope at x + i y, given the terms of y: [re, im, re, im]. */
function theta(x, E) {
  const c2 = cos(2 * x), s2 = sin(2 * x);
  let s = sin(x), k = cos(x), a = 0, b = 0, c = 0, d = 0;
  for (let n = 0; n < 5; n++) {
    const m = 2 * n + 1, C = E[2 * n], S = E[2 * n + 1], next = s * c2 + k * s2;
    a += k * C; b -= s * S; c -= m * s * C; d -= m * k * S;
    k = k * c2 - s * s2; s = next;
  }
  return [a, b, c, d];
}
function bonnet(side) {
  const { W, A, B, C, axis } = BONNET, flat = terms(0), h0 = theta(W, flat)[0], h1 = theta(-PI / 2, flat)[2], h2 = theta(2 * W - PI / 2, flat)[0], R = (2 * h0 * h0) / (h1 * h2), bow = -Q.reduce((s, q, n) => s + (2 * n + 1) ** 2 * q * cos((2 * n + 1) * W), 0) / h0;
  const depth = (v) => C + (A * sin(v) - (A * cos(v)) / PI - (B * sin(2 * v)) / 2 + (B * cos(2 * v)) / (4 * PI)) / PI, deepens = (v) => (A * cos(v) + (A * sin(v)) / PI - B * cos(2 * v) - (B * sin(2 * v)) / TAU) / PI;
  const lift = (y, [a, b, c, d]) => bow * y - (d * a - c * b) / (a * a + b * b);
  /** How fast the frame (nine numbers) turns, and the shift (three) grows, at v. */
  const rate = (v, Y) => {
    const w = depth(v), S = sqrt(1 - deepens(v) ** 2), E = terms(w), F = terms(w / 2), [a, b] = theta(W, E), k = theta(-PI / 2, E)[1], [p, q] = theta(-W - PI / 2, F), mid = theta(0, F), f = (S * h1) / (h0 * k), g = ((2 * h0) / (h1 * k)) * lift(w / 2, mid), o = mid[0] ** 2;
    const x = R * S * (g * a + (p * p - q * q) / o), y = R * S * ((2 * p * q) / o - g * b);
    return Y.map((_, i) => (i < 3 ? f * (b * Y[i + 6] - a * Y[i + 3]) : i < 6 ? f * a * Y[i - 3] : i < 9 ? -f * b * Y[i - 6] : x * Y[i - 6] + y * Y[i - 3]));
  };
  const step = (Y, v, h) => { const on = (K, t) => Y.map((y, i) => y + t * K[i]), a = rate(v, Y), b = rate(v + h / 2, on(a, h / 2)), c = rate(v + h / 2, on(b, h / 2)), d = rate(v + h, on(c, h)); return Y.map((y, i) => y + (h / 6) * (a[i] + 2 * b[i] + 2 * c[i] + d[i])); };
  // (it stands with its axis upright: half a turn about that carries it to itself)
  const e = norm(cross(axis, [0, 0, 1])), f = cross(axis, e), H = TAU / 256, frames = [[e[0], f[0], axis[0], e[1], f[1], axis[1], e[2], f[2], axis[2], 0, 0, 0]], rows = new Map();
  for (let i = 0; i < 530; i++) frames.push(step(frames[i], i * H, H));
  const rowAt = (t0) => { const t = mod(t0, 2 * TAU), v = t - 0.62 * sin(t - 2.564) - 0.243 * sin(2 * t - 3.35) + 0.106 * sin(3 * t - 5.68), i = floor(v / H); return { Y: step(frames[i], i * H, v - i * H), y: depth(v) / 2, E: terms(depth(v) / 2), k: exp(-0.488 - 1.568 * cos(t - 1.935)) }; };
  return (s, t) => {
    let row = rows.get(t);
    if (!row) rows.set(t, (row = rowAt(t)));
    const { Y, y, E, k } = row, x = atan2(-k * sin(s / 2), cos(s / 2)), here = theta(x, E), [a, b] = here, [c, d] = theta(x - 2 * W, E), [e, f] = theta(x + 2 * W, E), q = a * a + b * b;
    const p1 = ((2 * side * R * R * h2) / h1) * lift(y, here), p2 = (R * (R * R * (d * a - c * b) + (f * a - e * b))) / q, p3 = (R * (e * a + f * b - R * R * (c * a + d * b))) / q;
    return [p1 * Y[0] + p2 * Y[3] + p3 * Y[6] + 2 * side * Y[9], p1 * Y[1] + p2 * Y[4] + p3 * Y[7] + 2 * side * Y[10], p1 * Y[2] + p2 * Y[5] + p3 * Y[8] + 2 * side * Y[11]];
  };
}
/**
 * The one line along which it passes through itself, from two places a and b of the chart that lie together in space: a step along both sheets at once, then onto where
 * their tangent planes meet, and so on to the point where half a turn about the axis (TAU more of t) takes the first. The rest is this half, turned. (To find the line
 * on the mesh takes four times as long.)
 */
function bonnetSeams(side, a, b) {
  const f = bonnet(side), h = 0.4, half = [], rest = [];
  const at = (x) => { const e = 1e-4, p = f(x[0], x[1]), u = mul(sub(f(x[0] + e, x[1]), p), 1 / e), v = mul(sub(f(x[0], x[1] + e), p), 1 / e), n = cross(u, v); return { p, u, v, n, q: dot(n, n) }; };
  const go = (x, { u, v, n, q }, d) => { x[0] += dot(cross(d, v), n) / q; x[1] += dot(cross(u, d), n) / q; };
  while (half.length < 200) {
    for (const ahead of [h, 0]) {
      const A = at(a), B = at(b), gap = sub(B.p, A.p), along = cross(A.n, B.n), across = cross(along, A.n), d = add(mul(along, ahead / len(along)), mul(across, dot(B.n, gap) / dot(B.n, across)));
      go(a, A, d); go(b, B, sub(d, gap));
    }
    const p = f(a[0], a[1]);
    if (half.length > 4 && len(sub(p, rest[0])) < 0.7 * h) break;
    half.push(p); rest.push(f(a[0], a[1] + TAU));
  }
  return [{ closed: true, points: half.concat(rest) }];
}

// ---------------------------------------------------------------------------------------------------------------
// Ulrich Pinkall's hexagonal torus (Hopf tori in S^3, Inventiones mathematicae, 1985). Every flat torus can be laid in space with all
// its angles right: draw a closed curve on a sphere, take the circles of Hopf's fibration that stand over it, and project them from the
// 3-sphere. The curve's length and the area within it say which torus comes out: half the sphere and 2 sqrt(3) PI make the one of the
// lattice of triangles. In his Figure 4 the curve is where a cubic cone cuts the sphere. He does not write the cone down; the one that fits
// is z (x^2 + y^2) = CONE Im (x + i y)^3. Its curve waves three times about the equator, as far up as down, and so halves the sphere, and
// CONE gives it that length. The circle over a point at the angle 2 a from the pole is a round one in space too: its radius is 1 / sin a,
// its middle lies cot a from the axis, and its plane makes the angle a with that.
const CONE = 0.936151902668;
function hopf(t, x) {
  const p = x - 0.25 * cos(3 * x), a = PI / 4 + atan(CONE * sin(3 * p)) / 2, r = (cos(a) + cos(t)) / sin(a), s = sin(t), c = cos(p), d = sin(p);
  return [r * c + s * d, s * c - r * d, s / tan(a)];
}
/** Twelve of the circles that it is made of. */
const hopfCircles = () => Array.from({ length: 12 }, (_, j) => loop(96, (t) => hopf(t, (TAU * j) / 12)));

// ---------------------------------------------------------------------------------------------------------------
// The skin of the plasma in Wendelstein 7-X, at Greifswald since 2015. In a round ring of magnets a plasma drifts out; Lyman Spitzer
// twisted the ring itself (1951), and called it a stellarator. Its section goes from a bean to a triangle and back five times on the
// way round. Out + i up is a sum of c exp(i (m th - 5 n ph)), and here are [c, m, n] for every c of more than a centimetre in the
// published shape without the ripple of the coils (input.W7-X in the tests of hiddenSymmetries/simsopt); in metres.
const W7X = [[0.55, 1, 0], [-0.0731, -1, 0], [0.063, 2, 0], [0.06, 0, 1], [0.1755, 0, -1], [-0.2233, -1, -1], [0.1163, 2, 1], [-0.0157, -2, -1], [0.0112, -3, -1], [0.0127, 0, -2], [-0.0314, -1, -2], [0.055, -2, -2], [-0.0121, 1, -1]].flat();
function plasma(ph, th) {
  let r = 5.5, z = 0;
  for (let i = 0; i < W7X.length; i += 3) { const a = W7X[i + 1] * th - 5 * W7X[i + 2] * ph; r += W7X[i] * cos(a); z += W7X[i] * sin(a); }
  return [r * cos(ph), r * sin(ph), z];
}

// Stephen Smale's solenoid (Differentiable dynamical systems, 1967). A ring of rubber is drawn out to twice its length and laid twice
// round within itself, and again, and again: here after three times, when it runs round eight times in pairs of pairs, and is still
// one torus. What is left of the ring after all of them is the solenoid. A strand is THIN as thick as the one that it lies in, less a
// hair, so that the two of a pair do not touch. (The rows draw together where the strands run far out, or their long bends show corners.)
const THIN = 0.45;
function solenoid(s, v) {
  const t = s - 0.7 * sin(s / 2), a = 0.5, b = a * THIN, c = b * THIN, w = 1.9 * c * THIN, r = 1.3 + a * cos(t / 2) + b * cos(t / 4) + c * cos(t / 8) + w * cos(v);
  return [r * cos(t), r * sin(t), a * sin(t / 2) + b * sin(t / 4) + c * sin(t / 8) + w * sin(v)];
}

// The other torus. Let a surface pass through itself, but never crease it: then every torus can be worked into the round one or into
// this one, and never the one into the other (Joel Hass and John Hughes counted the kinds, 1985; Carlo Séquin drew them, Tori Story, 2011).
// Its section is a figure eight, which makes one whole turn on its way round, and it passes through itself along one circle. One lobe of
// the eight has the outside of the sheet out and the other the inside, and so it is in both inks: they change at that circle.
const EIGHT = 2.1;
function eightTorus(u, w) {
  const x = sin(w), y = 0.58 * sin(2 * w), c = cos(u), s = sin(u), r = EIGHT + x * c - y * s;
  return [r * c, r * s, x * s + y * c];
}
const eightSeams = () => [loop(144, (a) => [EIGHT * cos(a), EIGHT * sin(a), 0])];

// ---------------------------------------------------------------------------------------------------------------
// Blum's cyclide, r^4 - 2 (a x^2 + b y^2 + c z^2) + 1 = 0 with a > b > 1 > |c|. Through each point of a round torus go four circles that
// lie on it, and through each point of this one six (R. Blum, Circles on surfaces in the Euclidean 3-space, 1980); no torus has seven
// (N. Takeuchi, 1987). A ray from the middle meets it twice, or not at all.
const BLUM = [2.2, 1.25, -0.4];
function blum(u, v) {
  const a = BLUM[0], b = BLUM[1], c = BLUM[2], p = a * cos(u) ** 2 + b * sin(u) ** 2, m = asin(sqrt((p - 1) / (p - c))) * sin(v), q = p * cos(m) ** 2 + c * sin(m) ** 2, e = sqrt(Math.max(0, q * q - 1)), r = sqrt(q + (cos(v) < 0 ? -e : e));
  return [r * cos(m) * cos(u), r * cos(m) * sin(u), r * sin(m)];
}
/** The same with its rows drawn together on the outside: there they lay up to five times as far apart as in the hole. */
const blumSheet = (u, t) => blum(u, t - sin(t) / 2);
/**
 * The six circles through the point (u, v). With X = (r^2 - 1) / 2 and Y = (r^2 + 1) / 2 a sphere or a plane is a linear equation in x, y, z, X and Y. The cyclide is
 * a x^2 + b y^2 + c z^2 = X^2 + Y^2, and x^2 + y^2 + z^2 + X^2 = Y^2 everywhere: take that l times from it, and the five squares have the weights w. For l = b, c and 1 one
 * of them falls out, and two are left on either side: A^2 + B^2 = C^2 + D^2. So A - C = t (D - B) and t (A + C) = D + B are two spheres, and their circle lies on it; and
 * the same with -B.
 */
function blumCircles(u, v) {
  const [a, b, c] = BLUM, P = blum(u, v), rr = P[0] ** 2 + P[1] ** 2 + P[2] ** 2, at = [...P, (rr - 1) / 2, (rr + 1) / 2], all = [0, 1, 2, 3, 4], out = [];
  for (const l of [b, c, 1]) for (const side of [1, -1]) {
    const w = [a - l, b - l, c - l, -1 - l, l - 1], q = w.map((x) => sqrt(Math.abs(x))), [A, B] = all.filter((i) => w[i] > 1e-9), [C, D] = all.filter((i) => w[i] < -1e-9);
    const t = (q[A] * at[A] - q[C] * at[C]) / (q[D] * at[D] - side * q[B] * at[B]), f = [0, 0, 0, 0, 0], g = [0, 0, 0, 0, 0];
    f[A] = q[A]; f[C] = -q[C]; f[D] = -t * q[D]; f[B] = side * t * q[B]; g[A] = t * q[A]; g[C] = t * q[C]; g[D] = -q[D]; g[B] = -side * q[B];
    // (a sphere is k r^2 + n p + .. = 0. The plane of the circle, the middle S of one of the two, and under it the circle's own)
    const k = (f[3] + f[4]) / 2, j = (g[3] + g[4]) / 2, n = norm([0, 1, 2].map((i) => f[i] * j - g[i] * k)), S = (Math.abs(k) > Math.abs(j) ? f.map((x) => -x / 2 / k) : g.map((x) => -x / 2 / j)).slice(0, 3);
    const d = n[0] * (P[0] - S[0]) + n[1] * (P[1] - S[1]) + n[2] * (P[2] - S[2]), O = S.map((x, i) => x + d * n[i]), e = P.map((x, i) => x - O[i]), h = cross(n, e);
    out.push(loop(144, (s) => O.map((x, i) => x + e[i] * cos(s) + h[i] * sin(s))));
  }
  return out;
}

export const TORI = {
  flat_torus: { id: 'flat_torus', closed: true, sides: 2, mesh: flatTorus, front: 1, eye: { az: 20, el: 40 }, seams: NO_SEAMS },
  umbilic_torus: { id: 'umbilic_torus', closed: true, sides: 2, mesh: umbilicTorus, front: 1, eye: { az: 0, el: 60 }, seams: NO_SEAMS },
  wente_torus: { id: 'wente_torus', closed: true, sides: 2, charts: ring(wente, 3 * PI, TAU, [114, 108]), front: 1, eye: { az: 20, el: 50 }, seams: wenteSeams },
  bonnet_torus: { id: 'bonnet_torus', closed: true, both: true, sides: 2, charts: () => ring(bonnet(1), TAU, 2 * TAU, [64, 194])(), front: 1, eye: { az: 120, el: 60 }, seams: () => bonnetSeams(1, [2.524, 9.373], [3.142, 6.741]) },
  // (the pair: the same lengths on it, and the same mean curvature at every point, and yet another shape)
  bonnet_mate: { id: 'bonnet_mate', closed: true, both: true, sides: 2, charts: () => ring(bonnet(-1), TAU, 2 * TAU, [64, 194])(), front: 1, eye: { az: 60, el: 80 }, seams: () => bonnetSeams(-1, [0.966, 12.32], [3.98, 0.418]) },
  hopf_torus: { id: 'hopf_torus', closed: true, sides: 2, charts: ring(hopf, TAU, TAU, [80, 144]), front: 1, eye: { az: 10, el: 72 }, seams: NO_SEAMS, lines: hopfCircles },
  stellarator: { id: 'stellarator', closed: true, sides: 2, charts: ring(plasma, TAU, TAU, [200, 56]), front: 1, eye: { az: 54, el: 52 }, seams: NO_SEAMS },
  solenoid: { id: 'solenoid', closed: true, sides: 2, charts: ring(solenoid, 8 * TAU, TAU, [704, 16]), front: 1, eye: { az: 80, el: 55 }, seams: NO_SEAMS },
  eight_torus: { id: 'eight_torus', closed: true, both: true, sides: 2, charts: ring(eightTorus, TAU, TAU, [144, 80]), front: 1, eye: { az: 20, el: 48 }, seams: eightSeams },
  blum_cyclide: { id: 'blum_cyclide', closed: true, sides: 2, charts: ring(blumSheet, TAU, TAU, [128, 64]), front: 1, eye: { az: 30, el: 48 }, seams: NO_SEAMS, lines: () => blumCircles(-1.1, 0.8) },
};
