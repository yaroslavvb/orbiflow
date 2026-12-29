// surface-shapes-films.js: sheets with rims. The surfaces that hang in knots and links, Schwarz's films in the edges of a solid, his
// lantern, and a disc of the hyperbolic plane (pure: no page, no GL).
//
// Every knot and every link is the rim of a sheet with two sides. Felix Frankl and Lev Pontrjagin proved it in 1930, and Herbert Seifert
// showed how to make one (Über das Geschlecht von Knoten, Mathematische Annalen 110, 1934). Two kinds are here: the pages of a book that
// has the link for its binding, each a formula, and soap films on a wire, which are solved on the spot.

import { add3 as add, sub3 as sub, scale3 as mul, mix3 as mix, cross3 as cross, norm3 as norm } from './gl-math.js';
import { levelMesh } from './surface-level.js';

const { PI, SQRT2, SQRT1_2, abs, atan2, cos, floor, hypot, max, min, round, sign, sin, sqrt } = Math, TAU = 2 * PI;

/** Grids of points sewn together where their borders lie in one place. lay(N, M, at, over): N by M steps, at(i, j) -> [x, y, z]; over: the other side up. It gives the numbers of its points, row by row. */
function quilt() {
  const pos = [], tri = [], seen = new Map(), far = (a, b) => hypot(pos[3 * a] - pos[3 * b], pos[3 * a + 1] - pos[3 * b + 1], pos[3 * a + 2] - pos[3 * b + 2]);
  const lay = (N, M, at, over = 0) => {
    const id = [];
    for (let j = 0; j <= M; j++) for (let i = 0; i <= N; i++) {
      const p = at(i, j), key = i % N && j % M ? '' : p.map((x) => round(x * 1e5)).join();
      let v = key ? seen.get(key) : undefined;
      if (v === undefined) { v = pos.length / 3; pos.push(p[0], p[1], p[2]); if (key) seen.set(key, v); }
      id.push(v);
    }
    // (each four-sided face in two, along the shorter way across, and nothing of one that is drawn together to a line)
    const face = (a, b, c) => { if (a !== b && b !== c && c !== a) { if (over) tri.push(a, c, b); else tri.push(a, b, c); } };
    for (let j = 0; j < M; j++) for (let i = 0; i < N; i++) {
      const o = j * (N + 1) + i, a = id[o], b = id[o + 1], c = id[o + N + 2], d = id[o + N + 1];
      if (far(a, c) <= far(b, d)) { face(a, b, c); face(a, c, d); } else { face(a, b, d); face(b, c, d); }
    }
    return id;
  };
  return { pos, tri, lay };
}
/** u from 0 to 1, its steps shorter about `at`: 1 - by of what they were. */
const closer = (u, at, by) => u - (by / TAU) * sin(TAU * (u - at));

// ---------------------------------------------------------------------------------------------------------------
// The pages of the torus links.

// John Milnor (Singular points of complex hypersurfaces, 1968): on the 3-sphere |z|² + |w|² = 1 the points where z^p + w^q is 0 are the
// torus link of p and q, and the rest falls into pages, one for each direction of z^p + w^q. This is the page where it is real and
// positive. Saul Schleimer and Henry Segerman printed such pages (Seifert surfaces for torus knots and links, 2012). 2 and 2 make Heinz
// Hopf's link, and the page is half of William Clifford's flat torus; 2 and 3 the trefoil, 2 and 4 Solomon's knot, 2 and 5 the cinquefoil,
// 2 and 6 the link of the interlaced hexagram, 3 and 3 three rings, every two of them linked, 3 and 6 three rings, every two of them linked twice.
//
// z^p = T (c + i s n)² and w^q = T (n - i s c)², c and n the cosine and sine of h, add up to T (1 - s²). So s = ±1 is the rim, and p q
// patches, s from -1 to 1 and h from 0 to a quarter turn, make up the page: q of them meet where w = 0, and p where z = 0. T brings the
// point onto the sphere. It is seen from the middle of the opposite page: so the page is p discs, one above the other, each joined to the
// next by q bands.
/** The point s, h of a patch of disc j: how far z is from 0 and in which direction, and the same of w. */
function pageAt(p, q, j, s, h) {
  const c = cos(h), n = sin(h), A = (c * c + s * s * n * n) ** (2 / p), B = (n * n + s * s * c * c) ** (2 / q), e = q / p;
  let X = min(A ** (-1 / e), 1 / B);                                         // X = T^(2/q) solves X^e A + X B = 1: from above, by Newton's rule
  for (let i = 0, d = 1; i < 9 && d > 1e-7 * X; i++) { const Y = X ** e * A; d = (Y + X * B - 1) / ((e * Y) / X + B); X -= d; }
  return [sqrt(X ** e * A), (2 * atan2(s * n, c) + PI * (2 * j + 1 - p)) / p, sqrt(X * B), (2 * atan2(-s * c, n)) / q];
}
/** N by M steps to a patch (n by m, for the stage). */
function torusPage(p, q, k, n, m) {
  const { pos, tri, lay } = quilt(), N = 2 * round((n * k) / 2), M = round(m * k), TIGHT = 0.6;
  for (let j = 0; j < p; j++) {
    const out = (j === p - 1) - (j === 0), patch = [];                       // (1 for the disc on top, -1 at the bottom, 0 between)
    for (let l = 0; l <= M; l++) for (let i = 0; i <= N; i++) {
      // the rows and columns are drawn in towards the far rims, which are seen larger, and towards the points where q and p patches meet: w and z go there as the power 2/q and 2/p of the way
      const x = (2 * i) / N - 1, y = l / M, o = max(0, x * out), s = x + out * TIGHT * y * y * o * o * (1 - o), v = y + TIGHT * o * o * y * y * (1 - y);
      const S = s * s, V = v * v, U = (1 - v) * (1 - v), a = (S + V - S * V) ** (q / 4 - 0.5), b = (S + U - S * U) ** (p / 4 - 0.5);
      patch.push(pageAt(p, q, j, s * a * b, ((PI / 2) * v * a) / (v * a + (1 - v) * b)));
    }
    for (let turn = 0; turn < q; turn++) lay(N, M, (i, l) => { const [R, a, r, b] = patch[l * (N + 1) + i], t = b + (TAU * turn) / q, d = 1 + R * cos(a); return [(r * cos(t)) / d, (r * sin(t)) / d, (R * sin(a)) / d]; });
  }
  // the light: the slope of the imaginary part of z^p + w^q on the 3-sphere, brought down into space, where angles are the same
  const nrm = new Float64Array(pos.length), up = p % 2 ? p : -p;
  for (let o = 0; o < pos.length; o += 3) {
    const x = pos[o], y = pos[o + 1], z = pos[o + 2], d = 2 / (1 + x * x + y * y + z * z), R = hypot(d - 1, d * z) ** (p - 1), a = (p - 1) * atan2(d * z, d - 1), r = (d * hypot(x, y)) ** (q - 1), b = (q - 1) * atan2(y, x);
    const g0 = up * R * sin(a), g1 = q * r * sin(b), g2 = q * r * cos(b), g3 = up * R * cos(a), f = g0 * d + d * (g1 * x + g2 * y + g3 * z);
    const X = g1 - f * x, Y = g2 - f * y, Z = g3 - f * z, l = hypot(X, Y, Z) || 1;
    nrm[o] = X / l; nrm[o + 1] = Y / l; nrm[o + 2] = Z / l;
  }
  return { pos, nrm, tri };
}

// The trefoil's page once more, seen from a point of the knot itself. That point goes to infinity: the knot becomes a line that runs on for ever both ways with a trefoil tied in it, a long knot, and the page a half plane with a
// handle at its edge. So it has one mirror, whose one corner lies at infinity: o∗∞. The drawing ends on a ball. A half turn about the upright axis carries the line onto itself, and changes the sides of the sheet.
//
// Where |w| = r, r³ + r² = 1, lies the point (i a, r) of the knot, from which it is seen. t, the way of the knot there, goes along x; z is the axis.
const LONG = 2.6, R3 = 0.7548776662466927, A3 = sqrt(1 - R3 * R3), T0 = (-3 * A3) / hypot(3 * A3, 2 * R3), T3 = (2 * R3) / hypot(3 * A3, 2 * R3);
let knotRe = 0, knotIm = 0;
/** z² + w³ at a point of space, in the measure of space: its real part (0 on the knot) and its imaginary one (0 on its page, and on the page across from it). */
function fromKnot(x, y, z) {
  const s = x * x + y * y + z * z, d = 1 + s, u = 2 * (x * T0 + y * T3), v = 2 * z * R3 + (s - 1) * A3, p = (s - 1) * R3 - 2 * z * A3, q = 2 * (x * T3 - y * T0);
  knotRe = ((p * p - 3 * q * q) * p / d + u * u - v * v) / d; knotIm = ((3 * p * p - q * q) * q / d + 2 * u * v) / d;
}
const longPage = (k) => levelMesh({ f: (x, y, z) => { fromKnot(x, y, z); return knotIm; }, box: [[-LONG - 0.3, -LONG - 0.3, -LONG - 0.3], [LONG + 0.3, LONG + 0.3, LONG + 0.3]], cells: round(64 * k), keep: (x, y, z) => { fromKnot(x, y, z); return min(knotRe, LONG - hypot(x, y, z)); } });

// A Möbius band with three half twists in place of one: its one rim is a trefoil knot. It is a strip of a ruled minimal surface of the
// 3-sphere (Blaine Lawson, Complete minimal surfaces in S³, 1970: his τ(3, 2)), z = i sin(a) e^(3it) and w = cos(a) e^(2it), just so wide
// that its rim is the very curve z² + w³ = 0 in which the trefoil's page hangs: cos(a)³ + cos(a)² = 1. Seen from the same point.
const TREFOIL = Math.acos(0.7548776662466927);
function trefoilBand() {
  // (the steps along it are shorter where one of its rims is seen large)
  const f = (u, a) => { const t = u - 0.06 * sin(6 * u), c = cos(a), s = sin(a), d = 1 - s * cos(3 * t); return [(c * cos(2 * t)) / d, (c * sin(2 * t)) / d, (-s * sin(3 * t)) / d]; };
  return [{ name: 'band', f, u: [0, PI], v: [-TREFOIL, TREFOIL], n: [168, 20] }];
}

// ---------------------------------------------------------------------------------------------------------------
// Soap films.

// A film draws itself together until it bends as much one way as the other at every point. It is found as Ulrich Pinkall and Konrad
// Polthier find it (Computing discrete minimal surfaces and their conjugates, 1993): the three coordinates are made harmonic on the sheet
// as it is, which gives a new sheet, and so on until it rests. First on a few triangles, which settles the shape and costs next to nothing;
// then each of them is cut in four, twice over. Drawn so, the films below lie within a thousandth of their width of the true ones (the
// figure-eight's within two, where it turns fastest).
//
// A sheet here is { pos, tri, ends, of }: ends[2e] and ends[2e + 1] are the points of its side e (times three: where they are in pos), and
// of[q] is the side that goes from corner q of its triangles to the next.

/** How hard the two ends of each side pull at each other: the cotangents of the two angles across it. */
function weigh({ pos, tri, of }, w) {
  w.fill(0);
  for (let q = 0; q < tri.length; q++) {
    const k = q % 3, a = 3 * tri[q], b = 3 * tri[k === 2 ? q - 2 : q + 1], c = 3 * tri[k === 0 ? q + 2 : q - 1];
    const ux = pos[a] - pos[c], uy = pos[a + 1] - pos[c + 1], uz = pos[a + 2] - pos[c + 2], vx = pos[b] - pos[c], vy = pos[b + 1] - pos[c + 1], vz = pos[b + 2] - pos[c + 2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
    w[of[q]] += (ux * vx + uy * vy + uz * vz) / (sqrt(x * x + y * y + z * z) + 1e-12);
  }
}
/** How each point is pulled where all of them are at p. */
function pull(w, ends, p, out) {
  out.fill(0);
  for (let e = 0; e < w.length; e++) {
    const a = ends[2 * e], b = ends[2 * e + 1], s = w[e], x = s * (p[a] - p[b]), y = s * (p[a + 1] - p[b + 1]), z = s * (p[a + 2] - p[b + 2]);
    out[a] += x; out[a + 1] += y; out[a + 2] += z; out[b] -= x; out[b + 1] -= y; out[b + 2] -= z;
  }
}
/** A step of the conjugate gradients: along p, which is pulled by q; r is the pull that is left, D how easily each point goes. It gives how much is left. */
function step(pos, r, p, q, D, left) {
  let on = 0, now = 0;
  for (let c = 0; c < p.length; c++) on += p[c] * q[c];
  const by = left / on;
  for (let c = 0; c < p.length; c++) { pos[c] += by * p[c]; const x = r[c] - by * q[c]; r[c] = x; now += x * x * D[c]; }
  for (let c = 0; c < p.length; c++) p[c] = D[c] * r[c] + (now / left) * p[c];
  return now;
}
/** The sheet drawn tight, so many times over. What is held stays. */
function tighten(sheet, held, rounds) {
  const { pos, ends } = sheet, w = new Float64Array(ends.length / 2), [D, r, p, q] = [0, 1, 2, 3].map(() => new Float64Array(pos.length));
  for (let t = 0; t < rounds; t++) {
    weigh(sheet, w); pull(w, ends, pos, r); D.fill(0);
    for (let e = 0; e < w.length; e++) { D[ends[2 * e]] += w[e]; D[ends[2 * e + 1]] += w[e]; }
    let left = 0;
    for (let v = 0; v < D.length; v += 3) { D[v] = D[v + 1] = D[v + 2] = held[v / 3] ? 0 : 1 / D[v]; for (let c = v; c < v + 3; c++) { r[c] = -r[c]; p[c] = D[c] * r[c]; left += r[c] * p[c]; } }
    for (const enough = 0.01 * left; left > enough;) { pull(w, ends, p, q); left = step(pos, r, p, q, D, left); }
  }
}
/**
 * The light of a sheet: at each point that of the faces round it, each by the sine of its angle there over the lengths of its two sides (Nelson Max, Weights for computing vertex normals from facet
 * normals, 1999). By their areas alone the long thin ones round a point where a wire goes through say too much, and show as streaks.
 */
function lightOf({ pos, tri }) {
  const nrm = new Float64Array(pos.length);
  for (let q = 0; q < tri.length; q++) {
    const k = q % 3, a = 3 * tri[q], b = 3 * tri[k === 2 ? q - 2 : q + 1], c = 3 * tri[k === 0 ? q + 2 : q - 1];
    const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2], vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2], w = 1 / ((ux * ux + uy * uy + uz * uz) * (vx * vx + vy * vy + vz * vz));
    nrm[a] += w * (uy * vz - uz * vy); nrm[a + 1] += w * (uz * vx - ux * vz); nrm[a + 2] += w * (ux * vy - uy * vx);
  }
  for (let v = 0; v < nrm.length; v += 3) { const l = hypot(nrm[v], nrm[v + 1], nrm[v + 2]) || 1; nrm[v] /= l; nrm[v + 1] /= l; nrm[v + 2] /= l; }
  return nrm;
}
/** Each triangle in four: a point more in the middle of every side, as far out as the light at its two ends says that the sheet bends there (Alex Vlachos and others, Curved PN triangles, 2001). */
function quartered(sheet) {
  const { pos, tri, ends, of } = sheet, n = pos.length, m = ends.length / 2, nrm = lightOf(sheet), out = { pos: new Float64Array(n + 3 * m), tri: new Int32Array(4 * tri.length), ends: new Int32Array(4 * m + 2 * tri.length), of: new Int32Array(4 * tri.length) };
  out.pos.set(pos);
  for (let e = 0; e < m; e++) {
    const a = ends[2 * e], b = ends[2 * e + 1], o = n + 3 * e, x = pos[b] - pos[a], y = pos[b + 1] - pos[a + 1], z = pos[b + 2] - pos[a + 2], s = (x * nrm[a] + y * nrm[a + 1] + z * nrm[a + 2]) / 8, t = (x * nrm[b] + y * nrm[b + 1] + z * nrm[b + 2]) / 8;
    for (let c = 0; c < 3; c++) out.pos[o + c] = (pos[a + c] + pos[b + c]) / 2 - s * nrm[a + c] + t * nrm[b + c];
    out.ends.set([a, o, o, b], 4 * e);
  }
  const half = (e, v) => 2 * e + (ends[2 * e] === 3 * v ? 0 : 1);             // (of side e, the half at its end v)
  for (let t = 0; t < tri.length; t += 3) {
    const a = tri[t], b = tri[t + 1], c = tri[t + 2], x = of[t], y = of[t + 1], z = of[t + 2], X = n / 3 + x, Y = n / 3 + y, Z = n / 3 + z, i = 2 * m + t;
    out.tri.set([a, X, Z, X, b, Y, Z, Y, c, X, Y, Z], 4 * t);
    out.of.set([half(x, a), i, half(z, a), half(x, b), half(y, b), i + 1, i + 2, half(y, c), half(z, c), i + 1, i + 2, i], 4 * t);
    out.ends.set([3 * X, 3 * Z, 3 * X, 3 * Y, 3 * Y, 3 * Z], 2 * i);
  }
  return out;
}
/**
 * A soap film on a wire that some turns and reflections carry onto itself.
 *   group    these, each [p -> its image, 1 where the sheet comes out of it the other side up]; the first leaves everything in place
 *   sheets   one piece of the film, laid out roughly, as grids of n[0] by n[1] steps: [{ n, wire(u), spine(u) }], the row of points on the wire and the row farthest from it, u from 0
 *            to 1. All rows run along the wire. The piece and its images are sewn together where their borders lie in one place
 *   times    how often the triangles are cut in four
 */
function film({ group, sheets }, times) {
  const { pos, tri, lay } = quilt(), held = [], sides = new Map(), ends = [], of = [], laid = [];
  for (const [g, over] of group) for (const { n: [N, M], wire, spine } of sheets) laid.push([lay(N, M, (i, j) => g(mix(wire(i / N), spine(i / N), j / M)), over), N, (u) => g(wire(u))]);
  const side = (a, b) => { const key = `${min(a, b)},${max(a, b)}`; if (!sides.has(key)) { sides.set(key, ends.length / 2); ends.push(3 * a, 3 * b); } return sides.get(key); };
  for (let q = 0; q < tri.length; q++) of.push(side(tri[q], tri[q % 3 === 2 ? q - 2 : q + 1]));
  // the sides that lie on the wire: [which, the wire, u at its two ends]
  let rim = laid.flatMap(([id, N, wire]) => Array.from({ length: N }, (_, i) => { const e = side(id[i], id[i + 1]), u = i / N, v = (i + 1) / N; held[id[i]] = held[id[i + 1]] = true; return ends[2 * e] === 3 * id[i] ? [e, wire, u, v] : [e, wire, v, u]; }));
  let sheet = { pos: Float64Array.from(pos), tri: Int32Array.from(tri), ends: Int32Array.from(ends), of: Int32Array.from(of) };
  tighten(sheet, held, 16);
  for (let half = 0; half < times; half++) {
    const n = sheet.pos.length / 3;
    sheet = quartered(sheet);
    // (a new point of the rim is put on the wire itself)
    rim = rim.flatMap(([e, wire, u, v]) => { const x = (u + v) / 2; sheet.pos.set(wire(x), 3 * (n + e)); held[n + e] = true; return [[2 * e, wire, u, x], [2 * e + 1, wire, x, v]]; });
    tighten(sheet, held, 4);
  }
  return { pos: sheet.pos, nrm: lightOf(sheet), tri: sheet.tri };
}
/** How often a film's triangles are cut in four, for the stage and for the small picture. */
const halves = (k) => (k < 1 ? 1 : 2);
/** The way along some points, u from 0 to 1, evenly. */
function along(...P) {
  const L = [0];
  for (let i = 1; i < P.length; i++) L.push(L[i - 1] + hypot(...sub(P[i], P[i - 1])));
  return (u) => { const s = u * L.at(-1), i = max(1, L.findIndex((l) => l >= s - 1e-12)); return mix(P[i - 1], P[i], (s - L[i - 1]) / (L[i] - L[i - 1])); };
}
/** The last row of a piece that is folded in its middle, at a point B about which `back` turns the sheet onto itself: `line` goes from B to the end of the row, and the half before B is its image. */
const folded = (line, back) => (u) => (u < 0.5 ? back(line(1 - 2 * u)) : line(2 * u - 1));
const stay = (p) => p, minus = ([x, y, z]) => [-x, -y, -z];

// The Borromean rings: three ovals, 1.6 times as long as wide, in three planes at right angles. No two of them are linked, and they do not
// come apart. (Three round circles cannot do it.) Of the fifteen films that Ken Brakke found on them (Soap films on the Borromean rings,
// kenbrakke.com) this is the only one with two sides. A third of a turn about (1, 1, 1) carries it onto itself, and so does the reflection
// in its middle; the piece is what hangs in half a ring. Six times a wire goes through the sheet, which turns about it there by half a turn
// within a short way: the points of the wire lie closer.
function borromean(times) {
  const next = ([x, y, z]) => [z, x, y], back = ([x, y, z]) => [y, z, x], group = [stay, next, back].flatMap((g) => [[g, 0], [(p) => minus(g(p)), 0]]);
  const wire = (u) => { const t = PI * (closer(u, 0.755, 0.5) - 0.25); return [1.6 * cos(t), sin(t), 0]; };
  return film({ group, sheets: [{ n: [18, 4], wire, spine: folded(along([0.52, 0.52, 0.52], [0, 1.15, 0], [0, 0, 0]), back) }] }, times);
}

// The figure-eight knot, and the film with two sides on it. The wire is Ken Brakke's (Soap films on knots, kenbrakke.com, his file
// fig8rect.fe) with its second and third coordinates exchanged: its mirror image, which is the same knot. A quarter turn with a reflection
// carries it onto itself; the piece is what hangs in a quarter of it.
function figureEight(times) {
  const quarter = ([x, y, z]) => [y, -x, -z], half = ([x, y, z]) => [-x, -y, z], group = [stay, quarter, half, (p) => quarter(half(p))].map((g) => [g, 0]);
  const wire = (u) => { const t = PI * (0.2167 + 0.5 * closer(u, 0.09, 0.6)); return [0.2 * cos(t) + 0.5 * sin(t) + 0.8 * cos(3 * t) - 0.5 * sin(3 * t), 0.5 * cos(t) - 0.2 * sin(t) + 0.5 * cos(3 * t) + 0.8 * sin(3 * t), cos(2 * t) + (0.2 * SQRT2 - SQRT1_2) * sin(2 * t)]; };
  return film({ group, sheets: [{ n: [24, 4], wire, spine: folded(along([0, 0, -0.75], [0.35, -0.26, -0.66], [0.5, -0.35, -0.42], [0, 0, 0]), half) }] }, times);
}

// Three round rings in a row, the middle one flat and through both the others, and the film with two sides on them: a pair of pants. The
// chain is two of Hopf's links joined, the simplest link that binds a book with pairs of pants for its pages (Carson Rogers, The genus zero,
// 3-component fibered links in S³, 2020, arXiv 2006.01341). The measures of the rings are ours. A half turn about the row carries the film
// onto itself, the other side up, and so does the reflection that changes the outer rings. Two pieces, on the upper half of the left ring
// and on a quarter of the middle one, meet along a line from the plane between the outer rings to the row.
function ringChain(times) {
  const half = ([x, y, z]) => [x, -y, -z], other = ([x, y, z]) => [-x, y, z], line = along([0, -0.32, 0.06], [-0.75, -0.22, 0.2], [-1.45, 0, 0]);
  const left = { n: [12, 3], wire: (u) => [-1.15 + 0.85 * cos(PI * u), 0, 0.85 * sin(PI * u)], spine: (u) => (u < 1 / 3 ? mul(line(0), 3 * u) : line(1.5 * u - 0.5)) };
  const flat = { n: [8, 3], wire: (u) => [-cos((PI / 2) * u), -sin((PI / 2) * u), 0], spine: (u) => line(1 - u) };
  return film({ group: [[stay, 0], [half, 1], [other, 1], [minus, 0]], sheets: [left, flat] }, times);
}

// Hermann Amandus Schwarz, 1865 (Gesammelte Mathematische Abhandlungen I, 1890, pp. 1-5): the film in four edges of a regular tetrahedron.
// A straight edge is an axis of a half turn of the film beyond it, and those half turns spread it over all of space, as his surface D. On
// the film each of them is a mirror, and the corners have 60°. Six edges of a cube, with corners of 90°, hold another piece of D. Straight
// lines run through the middle of each from side to side, and plane ones from corner to corner: eight triangles of ∗642 make up the one,
// and twelve the other.
/** A wire with the corners P, bent there over the width of a rail as a real one is (a tube that turns at a point is pinched), with more of its points near them. */
function frame(P) {
  const n = P.length, BEND = 0.09;
  return (u) => {
    const i = round(n * u), v = n * u - i, on = closer(abs(v), 0, 0.7), at = P[i % n], arm = (j) => sub(P[(i + j + n) % n], at), w = BEND / hypot(...arm(1)), t = 0.5 + (sign(v) * on) / (2 * w);
    return on < w ? add(at, add(mul(arm(-1), w * (1 - t) * (1 - t)), mul(arm(1), w * t * t))) : add(at, mul(arm(sign(v)), on));
  };
}
const discIn = (P, n) => (times) => film({ group: [[stay, 0]], sheets: [{ n: [n * P.length, 5], wire: frame(P), spine: () => mul(P.reduce(add), 1 / P.length) }] }, times);
const tetraFilm = discIn([[1, 1, 1], [-1, 1, -1], [-1, -1, 1], [1, -1, -1]], 8), cubeFilm = discIn([[1, 1, -1], [-1, 1, -1], [-1, 1, 1], [-1, -1, 1], [1, -1, 1], [1, -1, -1]], 6);
/** A line through the middle of a sheet, f(s) for s from -to to `to`. */
const run = (f, n = 8, to = 1) => ({ closed: false, points: Array.from({ length: n + 1 }, (_, i) => f(to * ((2 * i) / n - 1))) });
/** The plane line, the same on both: its height over the way from the middle of the first to a corner. Schwarz's formula gives it as elliptic integrals; these four numbers are within 0.0001 of that. */
const bow = (s) => s * s * (0.8444 + s * s * (0.1796 + s * s * (0.1116 - 0.1356 * s * s)));
const SHY = 0.975;                                                           // (it ends a hair before the corner, where the wire is bent)
const tetraLines = () => [run((s) => [s, 0, 0]), run((s) => [0, s, 0]), run((s) => [s, s, bow(s)], 32, SHY), run((s) => [s, -s, -bow(s)], 32, SHY)];
const cubeLines = () => [stay, ([x, y, z]) => [z, x, y], ([x, y, z]) => [y, z, x]].flatMap((g) => [run((s) => g([0, s, -s])), run((s) => g([s, s, sign(s) * (bow(1 - abs(s)) - 1)]), 32, SHY)]);

// ---------------------------------------------------------------------------------------------------------------
// Two sheets that are flat, or bent alike everywhere, and say so to the last digit.

// Schwarz's lantern (1880; Sur une définition erronée de l'aire d'une surface courbe, in his Abhandlungen II, 1890, pp. 309-311): m rings
// of 2n flat triangles with their corners on a cylinder. Make them small, with rings enough, and they close in on the cylinder while their
// area grows without end. Round every corner the angles add up to a full turn: it is folded from a flat strip of paper, in the pattern of
// Yoshimaru Yoshimura. (Each triangle is cut in sixteen. One would draw the same, but the tests ask for 24 points on a rim.)
function lantern(n = 6, m = 8, H = 2.4, parts = 4) {
  const pos = [], nrm = [], tri = [], weld = [], seen = new Map(), at = (i, k) => { const a = (TAU * (k + (i % 2) / 2)) / n; return [cos(a), sin(a), (H * i) / m - H / 2]; };
  const face = (A, B, C) => {
    const N = norm(cross(sub(B, A), sub(C, A))), id = [];
    for (let i = 0; i <= parts; i++) for (let j = 0; j <= parts - i; j++) {
      const p = add(A, add(mul(sub(B, A), i / parts), mul(sub(C, A), j / parts))), key = p.map((x) => round(x * 1e5)).join(), v = weld.length;
      if (!seen.has(key)) seen.set(key, v);
      pos.push(...p); nrm.push(...N); weld.push(seen.get(key)); id.push(v);
    }
    const o = (i, j) => id[i * (parts + 1) - (i * (i - 1)) / 2 + j];
    for (let i = 0; i < parts; i++) for (let j = 0; j < parts - i; j++) { tri.push(o(i, j), o(i + 1, j), o(i, j + 1)); if (i + j < parts - 1) tri.push(o(i + 1, j), o(i + 1, j + 1), o(i, j + 1)); }
  };
  for (let i = 0; i < m; i++) for (let k = 0; k < n; k++) { const s = i % 2; face(at(i, k), at(i, k + 1), at(i + 1, k + s)); face(at(i + 1, k), at(i, k + 1 - s), at(i + 1, k + 1)); }
  return { pos, nrm, tri, weld };
}

// A disc of the hyperbolic plane, curvature -1 and radius 2.4, laid in space without any stretching. Its rim is 2π sinh 2.4 long, more than
// twice a flat one's, and so it waves. Marc-Henri Amsler (Des surfaces à courbure négative constante, 1955) has the surface that holds two
// straight lines through one point; turned over about the one and the other, again and again, a sector between them closes up round the
// point (John Gemmer and Shankar Venkataramani, Shape selection in non-Euclidean plates, 2011). Here they are 36° apart: five waves.
//
// Through every point go two lines that turn with the sheet and do not bend out of it. u and v are the lengths along them, and the angle φ
// between them depends on y = u v alone: (y φ')' = sin φ. A geodesic from the middle makes the angle θ with the first; along it change u,
// v, θ, φ and φ', the point, the way ahead and the light: fourteen numbers and one equation, solved step by step (Runge and Kutta).
const WAVES = 5, REACH = 2.4;
function ahead(S, out) {
  const [u, v, th, f, q] = S, s = sin(f), du = sin(f - th) / s, dv = sin(th) / s, dy = du * v + u * dv, bend = 2 * s * du * dv, twist = sin(f - 2 * th) / s;
  out[0] = du; out[1] = dv; out[2] = q * v * du; out[3] = q * dy; out[4] = ((s - q) * dy) / (u * v + 1e-300);
  for (let c = 0; c < 3; c++) {
    const a = (c + 1) % 3, b = (c + 2) % 3, side = S[11 + a] * S[8 + b] - S[11 + b] * S[8 + a];
    out[5 + c] = S[8 + c]; out[8 + c] = bend * S[11 + c]; out[11 + c] = -bend * S[8 + c] - twist * side;
  }
}
function hyperbolicDisc(k) {
  const a = PI / WAVES, cols = round(36 * k), rows = round(24 * k), fine = max(1, round(6 / k)), h = REACH / (rows * fine), half = [];
  for (let i = 0; i <= cols; i++) {
    const psi = a * closer(i / cols, 0, 0.35), S = [0, 0, psi, a, sin(a), 0, 0, 0, cos(psi), sin(psi), 0, 0, 0, 1], T = S.slice(), K = [0, 1, 2, 3].map(() => S.slice());
    for (let j = 0; j <= rows * fine; j++) {
      if (j % fine === 0) half.push([S.slice(5, 8), S.slice(11)]);
      for (let r = 0; r < 4; r++) { const w = r === 3 ? h : h / 2; for (let c = 0; c < 14; c++) T[c] = S[c] + (r ? w * K[r - 1][c] : 0); ahead(T, K[r]); }
      for (let c = 0; c < 14; c++) S[c] += (h / 6) * (K[0][c] + 2 * K[1][c] + 2 * K[2][c] + K[3][c]);
    }
  }
  // (every other sector is the one before it turned over about the straight line between them)
  const pos = [0, 0, 0], nrm = [0, 0, 1], tri = [], N = 2 * WAVES * cols, id = (i, j) => (j ? 1 + (i % N) * rows + j - 1 : 0);
  for (let i = 0; i < N; i++) for (let j = 1; j <= rows; j++) {
    const w = floor(i / cols), odd = w % 2, x = i - w * cols, [p, n] = half[(odd ? cols - x : x) * (rows + 1) + j], t = (w + odd) * a, c = cos(t), s = sin(t), f = odd ? -1 : 1;
    pos.push(c * p[0] - f * s * p[1], s * p[0] + f * c * p[1], f * p[2]); nrm.push(f * c * n[0] - s * n[1], f * s * n[0] + c * n[1], n[2]);
  }
  for (let i = 0; i < N; i++) for (let j = 0; j < rows; j++) { tri.push(id(i, j), id(i, j + 1), id(i + 1, j + 1)); if (j) tri.push(id(i, j), id(i + 1, j + 1), id(i + 1, j)); }
  return { pos, nrm, tri };
}
/** What runs straight on it, and in space as well: the lines about which it is turned over. */
const discLines = () => Array.from({ length: WAVES }, (_, k) => run((s) => [s * REACH * cos((PI * k) / WAVES), s * REACH * sin((PI * k) / WAVES), 0]));

// ---------------------------------------------------------------------------------------------------------------
// A sheet from a book.

// "The following strange surface" of John Conway, Heidi Burgiel and Chaim Goodman-Strauss (The Symmetries of Things, 2008, p. 104): a round
// sheet with three holes, and half a twist in each of the three strips between them, all the same way. The holes have one edge between
// them, a trefoil knot. Drawn tight, it is the film between a round wire and that knot. Thirds of a turn carry it onto itself, and half
// turns that change its sides; the piece is what lies along the knot from where it is farthest out to where it is farthest in.
function strange(halves) {
  const turn = (a) => ([x, y, z]) => [cos(a) * x - sin(a) * y, sin(a) * x + cos(a) * y, z], over = ([x, y, z]) => [x, -y, -z], at = (r, a) => [r * cos(a), r * sin(a), 0], third = PI / 3, mid = 0.86;
  const group = [0, 1, 2].flatMap((k) => [[turn(2 * k * third), 0], [(p) => turn(2 * k * third)(over(p)), 1]]);
  const knot = (u) => { const t = third * u, r = 0.48 + 0.24 * cos(3 * t) + 0.03 * cos(6 * t); return [r * cos(2 * t), r * sin(2 * t), 0.14 * sin(3 * t)]; };
  return film({ group, sheets: [{ n: [20, 4], wire: knot, spine: (u) => (u <= 0.5 ? at(mid, third * 2 * u) : at(mid * (2 - 2 * u), third)) }, { n: [10, 3], wire: (u) => at(1, third * (1 - u)), spine: (u) => at(mid, third * (1 - u)) }] }, halves);
}

// ---------------------------------------------------------------------------------------------------------------

export const FILMS = {
  strange: { id: 'strange', closed: false, sides: 2, mesh: (k) => strange(halves(k)), front: -1, eye: { az: -10, el: 58 } },
  borromean_film: { id: 'borromean_film', closed: false, sides: 2, mesh: (k) => borromean(halves(k)), front: 1, eye: { az: -133, el: 35 } },
  trefoil_page: { id: 'trefoil_page', closed: false, sides: 2, mesh: (k) => torusPage(2, 3, k, 32, 22), front: 1, eye: { az: 30, el: 40 } },
  figure_eight_film: { id: 'figure_eight_film', closed: false, sides: 2, mesh: (k) => figureEight(halves(k)), front: 1, eye: { az: -150, el: 6 } },
  long_trefoil: { id: 'long_trefoil', closed: false, sides: 2, mesh: (k) => longPage(k), cut: (p) => { fromKnot(p[0], p[1], p[2]); return knotRe > 0.04; }, front: -1, eye: { az: -42, el: 22 } },
  solomon_page: { id: 'solomon_page', closed: false, sides: 2, mesh: (k) => torusPage(2, 4, k, 30, 20), front: 1, eye: { az: 22, el: 42 } },
  cinquefoil_page: { id: 'cinquefoil_page', closed: false, sides: 2, mesh: (k) => torusPage(2, 5, k, 28, 20), front: 1, eye: { az: 36, el: 42 } },
  hexafoil_page: { id: 'hexafoil_page', closed: false, sides: 2, mesh: (k) => torusPage(2, 6, k, 26, 18), front: 1, eye: { az: 15, el: 42 } },
  sextic_page: { id: 'sextic_page', closed: false, sides: 2, mesh: (k) => torusPage(3, 6, k, 22, 16), front: 1, eye: { az: 30, el: 15 } },
  triple_page: { id: 'triple_page', closed: false, sides: 2, mesh: (k) => torusPage(3, 3, k, 30, 20), front: 1, eye: { az: 30, el: 15 } },
  hopf_band: { id: 'hopf_band', closed: false, sides: 2, mesh: (k) => torusPage(2, 2, k, 36, 28), front: 1, eye: { az: 24, el: 24 } },
  trefoil_moebius: { id: 'trefoil_moebius', closed: false, sides: 1, charts: trefoilBand, front: 1, eye: { az: 30, el: 58 } },
  ring_chain: { id: 'ring_chain', closed: false, sides: 2, mesh: (k) => ringChain(halves(k)), front: 1, eye: { az: 38, el: -40 } },
  schwarz_film: { id: 'schwarz_film', closed: false, sides: 2, mesh: (k) => tetraFilm(halves(k)), lines: tetraLines, front: 1, eye: { az: 20, el: 8 } },
  hexagon_film: { id: 'hexagon_film', closed: false, sides: 2, mesh: (k) => cubeFilm(halves(k)), lines: cubeLines, front: 1, eye: { az: -32, el: 63 } },
  schwarz_lantern: { id: 'schwarz_lantern', closed: false, sides: 2, mesh: () => lantern(), front: 1, eye: { az: 12, el: 20 } },
  hyperbolic_disc: { id: 'hyperbolic_disc', closed: false, sides: 2, mesh: (k) => hyperbolicDisc(k), lines: discLines, front: 1, eye: { az: 30, el: 37 } },
};
