// surface-shapes-tori.js: famous tori (pure: no page, no GL). Every one is the surface o: one handle, two sides, no rim.
//
// A torus is a rectangle whose opposite sides are one. So nearly all of these are one chart that closes on itself both ways,
// and that is the proof that it is a torus, however it is knotted or passes through itself in space.

import { clamp, norm3 as norm, cross3 as cross } from './gl-math.js';

const { PI, sin, cos, sinh, cosh, sqrt, exp, atan2, hypot, floor } = Math, TAU = 2 * PI, NO_SEAMS = () => [];
/** One chart that closes both ways. */
const ring = (f, u, v, n) => () => [{ name: 'torus', f, u: [0, u], v: [0, v], n, wrapU: true, wrapV: true }];

// ---------------------------------------------------------------------------------------------------------------
// The flat torus: a square of paper, its opposite sides joined, in space with every length on it kept. No smooth surface can do
// that; one that has a tangent plane everywhere and no more than that can (John Nash, 1954, and Nicolaas Kuiper, 1955). Nobody had seen it until Vincent
// Borrelli, Saïd Jabrane, Francis Lazarus and Boris Thibert drew it (Flat tori in three-dimensional space and convex integration,
// PNAS, 2012): a round torus, too short every way, is thrown into waves that take up a part of what is missing, these into finer
// waves aslant, and so on for ever. Here are the first two layers, from their own round torus, of 9 and 29 waves where theirs have
// 12 and 80. A layer is written down in one go, as Mélanie Theillière does it (Convex integration theory without integration, 2019).
//
// The first layer leaves a surface of revolution. So the second is a few points turned about the axis, and the mesh goes with both
// layers: four rows of points to every fine wave, on its crest, its foot and its two sides, or its light would beat.

/** Bessel's J_n(x), for x under 3. */
const bessel = (n, x) => { let t = 1, s = 0; for (let k = 1; k <= n; k++) t *= x / 2 / k; for (let k = 0; k < 14; k++) { s += t; t *= (-x * x) / 4 / ((k + 1) * (k + 1 + n)); } return s; };
/** A wave whose way is 1 / y times as long as it is wide, s of the way through: how far it has gone, [along, up]. (Its slope swings as a cosine, out to the angle whose J_0 is y.) */
function wave(y, s) {
  let a = 2.2 * sqrt(1 - y), along = 0, up = 0;
  for (let i = 0; i < 6; i++) a += (bessel(0, a) - y) / bessel(1, a);
  for (let n = 1; n < 10; n++) { const w = ((n & 2 ? -1 : 1) * bessel(n, a) * sin(TAU * n * s)) / (PI * n); if (n & 1) up += w; else along += w; }
  return [along, up];
}
const FLAT = { R: 1 / (4 * PI), r: 1 / (10 * PI), coarse: 9, fine: 29, part: 0.3 };
function flatTorus(k) {
  const { R, r, coarse: N, fine: M, part } = FLAT, e0 = TAU * r, two = k === 1, rows = 14 * N, per = two ? 4 : 2, cols = 2 * M * per;
  const wide = (x) => (TAU * (R + r * cos(TAU * x))) ** 2;                    // (the round torus: the square of how long its parallel is, that should be 1)
  /** The first layer: its section, x of the way round. */
  const section = (x) => {
    const c = cos(TAU * x), s = sin(TAU * x), l = sqrt(e0 * e0 + part * (0.75 - e0 * e0 + wide(x) / 4)), [a, u] = wave(e0 / l, N * x + 0.25);
    return [R + r * c + (l / N) * (c * u - s * a), r * s + (l / N) * (c * a + s * u)];
  };
  /** The second, x round the section and y round the axis: the point of the sheet that was (x, y) of the square. */
  const point = (x, y) => {
    const h = 1e-5, [d, z] = section(x), [d1, z1] = section(x + h), [d0, z0] = section(x - h), p = (d1 - d0) / 2 / h, q = (z1 - z0) / 2 / h, e = hypot(p, q), g = TAU * d, m = hypot(g, 2 * e), l = (e * g) / m;
    const L = two ? sqrt(l * l + Math.max(1e-9, wide(x) + part * (1 - wide(x)) - g * g) / 8) : 0, [a, u] = two ? wave(l / L, M * (x + 2 * y) + 0.25) : [0, 0];
    const f = d + ((L / M) * ((a * g * p) / m + u * q)) / e, t = ((L / M) * a * 2 * e) / m, c = cos(TAU * y), s = sin(TAU * y);
    return [f * c - t * s, f * s + t * c, z + ((L / M) * ((a * g * q) / m - u * p)) / e];
  };
  // (closer rows on the crests of the first layer, where it turns fastest)
  const at = (i) => i / 14 + (0.4 * sin((2 * TAU * i) / 14)) / (2 * TAU) + (0.2 * (cos((TAU * i) / 14) - 1)) / TAU - 0.25;
  const pos = new Float64Array(3 * rows * cols), nrm = new Float64Array(3 * rows * cols), tri = [];
  for (let j = 0; j < rows; j++) for (let i = 0; i < per; i++) {
    const x = (floor(j / 14) + at(j % 14)) / N, y = ((i / per - 0.25) / M - x) / 2, h = 1e-5, p = point(x, y), a = point(x + h, y), b = point(x - h, y), c = point(x, y + h), d = point(x, y - h);
    const n = norm(cross([c[0] - d[0], c[1] - d[1], c[2] - d[2]], [a[0] - b[0], a[1] - b[1], a[2] - b[2]]));
    for (let t = 0; t < 2 * M; t++) {
      const w = (PI * t) / M, cw = cos(w), sw = sin(w), o = 3 * (j * cols + t * per + i);
      pos[o] = p[0] * cw - p[1] * sw; pos[o + 1] = p[0] * sw + p[1] * cw; pos[o + 2] = p[2];
      nrm[o] = n[0] * cw - n[1] * sw; nrm[o + 1] = n[0] * sw + n[1] * cw; nrm[o + 2] = n[2];
    }
  }
  // (a crest that has gone once round the section comes home half a turn further on)
  const id = (j, i) => (j < rows ? j * cols + (i % cols) : (i + cols / 2) % cols), gap = (a, b) => (pos[3 * a] - pos[3 * b]) ** 2 + (pos[3 * a + 1] - pos[3 * b + 1]) ** 2 + (pos[3 * a + 2] - pos[3 * b + 2]) ** 2;
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const a = id(j, i), b = id(j, i + 1), c = id(j + 1, i + 1), d = id(j + 1, i);
    if (gap(a, c) < gap(b, d)) tri.push(a, b, c, a, c, d); else tri.push(a, b, d, b, c, d);
  }
  return { pos, nrm, tri };
}

// ---------------------------------------------------------------------------------------------------------------
// The umbilic torus: a curved triangle, the deltoid, is carried round a ring and makes a third of a turn on the way. So its three
// edges are one, which goes round three times, and so are its three faces. Christopher Zeeman named it the umbilic bracelet (1976):
// up to scale, the cubic forms in two variables that have a repeated root. Helaman Ferguson cast it in bronze, and one 24 feet
// across has stood at Stony Brook since 2012. One edge to the next is one chart, held at its two sides, so that the light there is
// each face's own.
function umbilic(u, v) {
  const t = clamp(v, 0, TAU / 3), a = u / 3 - 2 * t, b = u / 3 + t, d = 7 + cos(a) + 2 * cos(b);
  return [d * sin(u), d * cos(u), sin(a) + 2 * sin(b)];
}

// ---------------------------------------------------------------------------------------------------------------
// Henry Wente's torus (1986): its mean curvature is the same at every point, as a soap bubble's is, and it is no sphere, as Heinz
// Hopf had asked. From outside it is three bubbles; inside, the sheet runs from each into the next. Rolf Walter wrote it in closed form (Explicit
// examples to the H-problem of Heinz Hopf, 1987), and it comes down to little: with g = G cos u, the curve of one u
// lies in an upright plane through (cos w, sin w), and goes out from there as (cn v - g) / (1 - g cn v) does.
// M2 is where K = 2 E, as on the elastic curve that is a figure eight; M1 closes it after three lobes.
const M1 = 0.049006913934, M2 = 0.826114765985, WENTE = (() => {
  const mean = (a, b) => { for (let i = 0; i < 7; i++) [a, b] = [(a + b) / 2, sqrt(a * b)]; return a; };
  const K = PI / 2 / mean(1, sqrt(1 - M2)), q = exp((-PI * mean(1, sqrt(1 - M2))) / mean(1, sqrt(M2))), s1 = sqrt(M1 * (1 - M1)), s2 = sqrt(M2 * (1 - M2)), D = 1 - 2 * M1 - ((2 * M2 - 1) * s1) / s2, a = sqrt(M1 / (1 - M1)), b = sqrt(M2 / (1 - M2)), G = sqrt(a * b);
  // cn and Jacobi's zeta by their Fourier series, in t = PI v / 2 K; and w, which has gone 4 PI / 3 when u has gone PI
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
  let cn = 0, sd = 0, zn = 0, w = (4 / 3) * u;
  for (let n = 0; n < 9; n++) { const m = 2 * n + 1; cn += WENTE.cn[n] * cos(m * t); sd += WENTE.cn[n] * m * slope * sin(m * t); zn += WENTE.zn[n] * sin(2 * n * t); w += WENTE.w[n] * sin(2 * n * u); }
  const c = cos(u), s = sin(u), g = G * c, W = 1 - M1 * s * s, h = (out * (a * c * c + b) * (cn - g)) / ((D * c * c + W * s * s) * (1 - g * cn)), x = 1 + h * D * c, y = -h * sqrt(D * W) * s;
  return [x * cos(w) - y * sin(w), x * sin(w) + y * cos(w), up * ((g * sd) / (1 - g * cn) + zn)];
}
/** A bubble is small on the chart and large in space: rows and columns draw together at the middle of each, (0, 0), (PI, PI) and (2 PI, 0). */
const wente = (s, t) => wenteAt(s - 0.6 * sin(s) * cos(t), t - 0.6 * sin(t) * cos(s));
/** Where two bubbles meet: on every ray from the middle of one, the first point in the plane midway to the next. (Within, where no eye comes, the tubes cross as well.) */
function wenteSeams() {
  const arc = Array.from({ length: 49 }, (_, i) => {
    const th = (PI * (i - 24)) / 48;
    let lo = 0, hi = 2.5;
    for (let k = 0; k < 40; k++) { const r = (lo + hi) / 2, p = wenteAt(r * cos(th), r * sin(th)); if (p[0] * sin(PI / 3) > p[1] * cos(PI / 3)) lo = r; else hi = r; }
    return wenteAt(lo * cos(th), lo * sin(th));
  });
  return [0, 1, 2].map((k) => { const c = cos((TAU * k) / 3), s = sin((TAU * k) / 3); return { closed: false, points: arc.map(([x, y, z]) => [x * c - y * s, x * s + y * c, z]) }; });
}

// ---------------------------------------------------------------------------------------------------------------
// One of a pair. Pierre Ossian Bonnet asked (1867) whether a surface is told by its lengths and its mean curvature. Alexander Bobenko, Tim
// Hoffmann and Andrew Sageman-Furnas found two tori that have both the same and are not one shape (Compact Bonnet pairs: isometric
// tori with the same curvatures, 2025); this is the first of their Figure 1, and side -1 is the other.
//
// It is made of theta functions of the rhombic lattice 1/2 + i T: h(z) = sum of Q_n cos((2 n + 1) z), whose own factor falls out of every
// quotient here. A row has a frame e1, e2, e3 that never turns about e1, and w, how far in the row lies; the point is a sum along the
// three, and a shift that belongs to the row. Rows and columns stand where the two pairs of bubbles need them (fitted).
const RHOMB = 0.3205128205, BONNET = { w: 0.3890180475872, a: 1.44531765156, b: 1.33527652772, c: 1.05005399924, axis: [-0.848185, 0.132755, -0.512795] };
const Q = [1, -1, -1, 1, 1].map((sign, n) => sign * exp(-PI * RHOMB * (n + 0.5) ** 2));
/** h and its slope at x + i y: [re, im, re, im]. */
const theta = (x, y) => { let a = 0, b = 0, c = 0, d = 0; for (let n = 0; n < 5; n++) { const m = 2 * n + 1, s = sin(m * x), k = cos(m * x), C = Q[n] * cosh(m * y), S = Q[n] * sinh(m * y); a += k * C; b -= s * S; c -= m * s * C; d -= m * k * S; } return [a, b, c, d]; };
function bonnet(side) {
  const { w: W, a: A, b: B, c: C, axis } = BONNET, h0 = theta(W, 0)[0], h1 = theta(-PI / 2, 0)[2], h2 = theta(2 * W - PI / 2, 0)[0], R = (2 * h0 * h0) / (h1 * h2), bow = -Q.reduce((s, q, n) => s + (2 * n + 1) ** 2 * q * cos((2 * n + 1) * W), 0) / h0;
  const deep = (v) => C + (A * sin(v) - (A * cos(v)) / PI - (B * sin(2 * v)) / 2 + (B * cos(2 * v)) / (4 * PI)) / PI, deepens = (v) => (A * cos(v) + (A * sin(v)) / PI - B * cos(2 * v) - (B * sin(2 * v)) / TAU) / PI;
  const lift = (x, y) => { const [a, b, c, d] = theta(x, y); return bow * y - (d * a - c * b) / (a * a + b * b); };
  /** How fast a row's frame turns and its shift grows, at v. */
  const rate = (v, Y) => {
    const w = deep(v), S = sqrt(1 - deepens(v) ** 2), [hr, hi] = theta(W, w), s1 = theta(-PI / 2, w)[1], k = (S * h1) / (h0 * s1), a = k * hr, b = -k * hi, d = theta(0, w / 2)[0], [p, q] = theta(-W - PI / 2, w / 2), g = ((2 * h0) / (h1 * s1)) * lift(0, w / 2);
    const x = R * S * (g * hr + (p * p - q * q) / (d * d)), y = R * S * ((2 * p * q) / (d * d) - g * hi);
    return Y.map((_, i) => (i < 3 ? -a * Y[i + 3] - b * Y[i + 6] : i < 6 ? a * Y[i - 3] : i < 9 ? b * Y[i - 6] : x * Y[i - 6] + y * Y[i - 3]));
  };
  const step = (Y, v, h) => { const on = (K, t) => Y.map((y, i) => y + t * K[i]), a = rate(v, Y), b = rate(v + h / 2, on(a, h / 2)), c = rate(v + h / 2, on(b, h / 2)), d = rate(v + h, on(c, h)); return Y.map((y, i) => y + (h / 6) * (a[i] + 2 * b[i] + 2 * c[i] + d[i])); };
  // (its axis of symmetry stands upright)
  const e1 = norm(cross(axis, [0, 0, 1])), e2 = cross(axis, e1), FINE = TAU / 256, frames = [[e1[0], e2[0], axis[0], e1[1], e2[1], axis[1], e1[2], e2[2], axis[2], 0, 0, 0]], rows = new Map();
  for (let i = 0; i < 540; i++) frames.push(step(frames[i], i * FINE, FINE));
  const rowAt = (t) => { const v = t - 0.636 * sin(t - 2.474) - 0.192 * sin(2 * t - 3.395) + 0.082 * sin(3 * t - 5.75), i = floor(v / FINE); return { Y: step(frames[i], i * FINE, v - i * FINE), y: deep(v) / 2, k: exp(-0.45 - 1.38 * cos(t - 2.063)) }; };
  return (s, t) => {
    let row = rows.get(t);
    if (!row) rows.set(t, (row = rowAt(t)));
    const { Y, y, k } = row, x = atan2(k * sin(s / 2), cos(s / 2)), [a, b] = theta(x, y), [c, d] = theta(x - 2 * W, y), [e, f] = theta(x + 2 * W, y), q = a * a + b * b;
    const p1 = ((2 * side * R * R * h2) / h1) * lift(x, y), p2 = (R * (R * R * (d * a - c * b) + (f * a - e * b))) / q, p3 = (-R * (R * R * (c * a + d * b) - (e * a + f * b))) / q;
    return [p1 * Y[0] + p2 * Y[3] + p3 * Y[6] + 2 * side * Y[9], p1 * Y[1] + p2 * Y[4] + p3 * Y[7] + 2 * side * Y[10], p1 * Y[2] + p2 * Y[5] + p3 * Y[8] + 2 * side * Y[11]];
  };
}

// ---------------------------------------------------------------------------------------------------------------
// Ulrich Pinkall's hexagonal torus (Hopf tori in S^3, Inventiones mathematicae, 1985). Every flat torus can be laid in space with all
// its angles right: draw a closed curve on a sphere, take the circles of Hopf's fibration that stand over it, and project them from the
// 3-sphere. The curve's length and the area within it alone say which torus comes out. This one waves three times about the equator and is
// 2 sqrt(3) PI long: the torus of the triangular lattice. The circle over a point at the angle a from the pole is, once projected, a round one:
// 1 / sin a its radius, cot a its middle's distance from the axis, and it leans by a.
const HOPF = 0.381719004481;
function hopf(t, x) {
  const p = x - 0.25 * cos(3 * x), a = PI / 4 + HOPF * sin(3 * p), r = (cos(a) + cos(t)) / sin(a), s = sin(t), c = cos(p), d = sin(p);
  return [r * c + s * d, s * c - r * d, s / Math.tan(a)];
}

// ---------------------------------------------------------------------------------------------------------------
// The skin of the plasma in Wendelstein 7-X at Greifswald (first run in December 2015). In a round ring of magnets a plasma drifts out;
// Lyman Spitzer twisted the ring itself (1951) and called it a stellarator. Its section goes from a bean to a triangle and back
// five times on the way round. These are the terms of more than a centimetre in the file that is handed round for it (hiddenSymmetries/simsopt, input.W7-X,
// without the ripple of the coils), in metres: out + i up is the sum of c exp(i (m th - 5 n ph)).
const W7X = [[0.55, 1, 0], [-0.0731, -1, 0], [0.063, 2, 0], [0.06, 0, 1], [0.1755, 0, -1], [-0.2233, -1, -1], [0.1163, 2, 1], [-0.0157, -2, -1], [0.0112, -3, -1], [0.0127, 0, -2], [-0.0314, -1, -2], [0.055, -2, -2], [-0.0121, 1, -1]].flat();
function plasma(ph, th) {
  let r = 5.5, z = 0;
  for (let i = 0; i < W7X.length; i += 3) { const a = W7X[i + 1] * th - 5 * W7X[i + 2] * ph; r += W7X[i] * cos(a); z += W7X[i] * sin(a); }
  return [r * cos(ph), r * sin(ph), z];
}

// Stephen Smale's solenoid (Differentiable dynamical systems, 1967): a ring of rubber is drawn out to twice its length, wound twice round
// within itself, and again. After three rounds it runs round eight times, in pairs of pairs, and is still one torus; what is left
// after all of them is the solenoid. A strand is Q as thick as the one that it lies in.
const SOLENOID = { Q: 0.45, ring: 1.5 };
function solenoid(t, v) {
  const { Q: q, ring: R } = SOLENOID, r = R + 0.5 * cos(t / 2) + 0.5 * q * cos(t / 4) + 0.5 * q * q * cos(t / 8) + 0.9 * q ** 3 * cos(v);
  return [r * cos(t), r * sin(t), 0.5 * sin(t / 2) + 0.5 * q * sin(t / 4) + 0.5 * q * q * sin(t / 8) + 0.9 * q ** 3 * sin(v)];
}

// The other torus: where a surface may pass through itself but never crease, every torus can be worked into the round one or into this,
// and never the one into the other (Joel Hass and John Hughes counted the kinds, 1985; Carlo Séquin drew them, Tori story, 2011). Its section is a
// figure eight, which makes one whole turn on its way round. It passes through itself along one circle.
const EIGHT = 2.1;
function eightTorus(u, w) {
  const x = sin(w), y = 0.58 * sin(2 * w), c = cos(u), s = sin(u), r = EIGHT + x * c - y * s;
  return [r * c, r * s, x * s + y * c];
}
const eightSeams = () => [{ closed: true, points: Array.from({ length: 144 }, (_, i) => [EIGHT * cos((TAU * i) / 144), EIGHT * sin((TAU * i) / 144), 0]) }];

// ---------------------------------------------------------------------------------------------------------------
// Blum's cyclide: r^4 - 2 (a x^2 + b y^2 + c z^2) + 1 = 0 with a > b > 1 > |c|. Through each point of a round torus go four circles that lie on it; here go six (R. Blum,
// Circles on surfaces in the Euclidean 3-space, 1980), and on no torus seven (N. Takeuchi, 1987). A ray from the middle meets it twice or not at all.
const BLUM = [2.2, 1.25, -0.4];
function blum(u, v) {
  const [a, b, c] = BLUM, p = a * cos(u) ** 2 + b * sin(u) ** 2, m = Math.asin(sqrt((p - 1) / (p - c))) * sin(v), q = p * cos(m) ** 2 + c * sin(m) ** 2, e = sqrt(Math.max(0, q * q - 1)), r = sqrt(q + (cos(v) < 0 ? -e : e));
  return [r * cos(m) * cos(u), r * cos(m) * sin(u), r * sin(m)];
}
/**
 * The six circles through the point (u, v). With X = (r^2 - 1) / 2 and Y = (r^2 + 1) / 2 a sphere or a plane is one linear equation in x, y, z, X, Y, and the
 * cyclide is a sum of five squares, in as many ways as there are numbers l: for l = b, c and 1 one of the five falls out and two are left on either side,
 * A^2 + B^2 = C^2 + D^2. So A - C = t (D - B) with t (A + C) = D + B: two spheres, whose circle lies on it. And again with -B.
 */
function blumCircles(u, v) {
  const [a, b, c] = BLUM, P = blum(u, v), rr = P[0] ** 2 + P[1] ** 2 + P[2] ** 2, at = [...P, (rr - 1) / 2, (rr + 1) / 2], out = [];
  for (const l of [b, c, 1]) for (const side of [1, -1]) {
    const w = [a - l, b - l, c - l, -1 - l, l - 1], [A, B] = [0, 1, 2, 3, 4].filter((i) => w[i] > 1e-9), [C, D] = [0, 1, 2, 3, 4].filter((i) => w[i] < -1e-9), f = [0, 0, 0, 0, 0], g = [0, 0, 0, 0, 0], q = w.map((x) => sqrt(Math.abs(x)));
    const t = (q[A] * at[A] - q[C] * at[C]) / (q[D] * at[D] - side * q[B] * at[B]);
    f[A] = q[A]; f[C] = -q[C]; f[D] = -t * q[D]; f[B] = side * t * q[B]; g[A] = t * q[A]; g[C] = t * q[C]; g[D] = -q[D]; g[B] = -side * q[B];
    // two spheres k r^2 + n p + .. = 0 that both go through P: the plane of their circle, and its middle
    const [k, j] = [f, g].map((e) => (e[3] + e[4]) / 2), n = norm([0, 1, 2].map((i) => f[i] * j - g[i] * k)), S = Math.abs(k) > Math.abs(j) ? f.map((e) => -e / 2 / k) : g.map((e) => -e / 2 / j), d = n[0] * (P[0] - S[0]) + n[1] * (P[1] - S[1]) + n[2] * (P[2] - S[2]);
    const M = [0, 1, 2].map((i) => S[i] + d * n[i]), e = P.map((x, i) => x - M[i]), h = cross(n, e);
    out.push({ closed: true, points: Array.from({ length: 144 }, (_, i) => M.map((x, m) => x + e[m] * cos((TAU * i) / 144) + h[m] * sin((TAU * i) / 144))) });
  }
  return out;
}

export const TORI = {
  flat_torus: { id: 'flat_torus', closed: true, sides: 2, mesh: (k) => flatTorus(k), front: 1, eye: { az: 20, el: 42 }, seams: NO_SEAMS },
  umbilic_torus: { id: 'umbilic_torus', closed: true, weld: true, sides: 2, charts: () => [{ name: 'face', f: umbilic, u: [0, 3 * TAU], v: [0, TAU / 3], n: [360, 20] }], front: 1, eye: { az: 40, el: 48 }, seams: NO_SEAMS },
  wente_torus: { id: 'wente_torus', closed: true, weld: true, sides: 2, charts: () => [{ name: 'torus', f: wente, u: [0, 3 * PI], v: [0, TAU], n: [84, 108], wrapV: true }], front: 1, eye: { az: 20, el: 50 }, seams: wenteSeams },
  bonnet_torus: { id: 'bonnet_torus', closed: true, sides: 2, charts: () => ring(bonnet(1), TAU, 2 * TAU, [50, 176])(), front: 1, eye: { az: 120, el: 60 } },
  hopf_torus: { id: 'hopf_torus', closed: true, sides: 2, charts: ring(hopf, TAU, TAU, [72, 144]), front: 1, eye: { az: 10, el: 62 }, seams: NO_SEAMS },
  stellarator: { id: 'stellarator', closed: true, sides: 2, charts: ring(plasma, TAU, TAU, [280, 40]), front: 1, eye: { az: 20, el: 52 }, seams: NO_SEAMS },
  solenoid: { id: 'solenoid', closed: true, sides: 2, charts: ring(solenoid, 8 * TAU, TAU, [640, 14]), front: 1, eye: { az: 20, el: 50 }, seams: NO_SEAMS },
  eight_torus: { id: 'eight_torus', closed: true, sides: 2, charts: ring(eightTorus, TAU, TAU, [160, 64]), front: 1, eye: { az: 20, el: 48 }, seams: eightSeams },
  blum_cyclide: { id: 'blum_cyclide', closed: true, sides: 2, charts: ring(blum, TAU, TAU, [128, 64]), front: 1, eye: { az: 30, el: 52 }, seams: NO_SEAMS, lines: () => blumCircles(0.9, 0.55) },
};
