// sphere-sheet.js — two flat maps of the ball, sisters of Peirce's square: Lee's triangle and Mercator's strip.
//
// His note of Sat 12 Dec 2026, 21:42, on 532's Jets in Peirce's square: "I kind of like the Pierce Quincuncial. Maybe
// add a couple of other flat visualizations which, lay out the three-dimensional ball onto a sphere, onto a plane".
// What the three have in common is that each is conformal and covers the plane with the ball over and over, so a hand
// slides the sheet and the ball does not turn under it. The points where a sheet's angles fail, its knots, are the ends
// of the flat surface the ball is laid out on: four corners of half a turn each on Peirce's pillow and on Lee's
// tetrahedron, the two open ends of Mercator's tube.
//
//   Lee's triangle (L. P. Lee, 1965). The ball on a regular tetrahedron's faces, unfolded: an equilateral triangle
//   holds the whole of it, and the plane is covered by half turns about its corners and the middles of its sides. The
//   point in front is half way up the triangle, in the middle of an edge of the tetrahedron, so that the triangle
//   stands in the middle of the picture; the edge's two corners are to its left and right, the other two above and
//   below. With w the stereographic coordinate from a face's middle and z = x + iy the plane's from there (one unit
//   of it to one radian of the ball),
//        dw/dz = (1/2) sqrt(1 - (w / wb)^3),   wb = -i / sqrt(2),
//   so w is an elliptic function of the hexagonal lattice (Weierstrass's, with g2 = 0). Inside the face it is its
//   power series, whose terms go down by 8; a face is carried to the next by a half turn of the ball, so no point of
//   the plane needs anything else, and none is singular.
//
//   Mercator's strip. The ball unrolled from its upright axis: u is the angle round it, v = atanh(sin(latitude)). It
//   goes on sideways for ever, 2 pi to a turn, and the two poles are out at infinity, above and below.
//
// The view's unit vectors are sphere-chart.js's: +x right, +y up, +z toward the viewer.

import { LEE_ID, MERCATOR_ID } from './chart-ids.js';

const SQ3 = Math.sqrt(3);

// ---------------------------------------------------------------------------------------------------------------
// Lee's triangle

/** The integral of dt / sqrt(1 - t^3) from 0 to 1. */
const A3 = 1.4021821053254542612;
/** From a face's middle to the middle of its side, twice; a face's corner is as far from its middle. */
export const LEE_IN = Math.SQRT2 * A3;
/** The side of the triangle, which is the lattice's period; a face is half as wide. */
export const LEE_SIDE = 2 * SQ3 * LEE_IN;
const FACE = SQ3 * LEE_IN, FACE_UP = 1.5 * LEE_IN;
const ROW = 2 * FACE_UP;                                     // (the period's second way: half a side across, one triangle up)
const R23 = Math.sqrt(2 / 3), R13 = Math.sqrt(1 / 3), R12 = Math.SQRT1_2;

/** The knots, as points of the ball: the four corners of the tetrahedron, left and right in front, below and above behind. */
const LEE_KNOTS = [[-R23, 0, R13], [R23, 0, R13], [0, -R23, -R13], [0, R23, -R13]];
/** The middles of the four faces, each opposite a corner: the face under the middle of the picture, above it, to the right, to the left. */
const LEE_FACES = [[0, -R23, R13], [0, R23, R13], [R23, 0, -R13], [-R23, 0, -R13]];
/** The half turns of the ball that carry the first face to each of the others, by their axes: the middles of its edges. */
const LEE_AXES = [null, [0, 0, 1], [R12, -R12, 0], [-R12, -R12, 0]];

function halfTurn(k, p, out) {
  const n = LEE_AXES[k];
  if (!n) { out[0] = p[0]; out[1] = p[1]; out[2] = p[2]; return out; }
  const d = 2 * (n[0] * p[0] + n[1] * p[1] + n[2] * p[2]);
  const x = d * n[0] - p[0], y = d * n[1] - p[1], z = d * n[2] - p[2];
  out[0] = x; out[1] = y; out[2] = z;
  return out;
}

// The series of s(t), s'^2 = 1 - s^3, s(0) = 0, s'(0) = 1: s = sum a_n t^(3n + 1), from s'' = -3/2 s^2.
const SERIES_N = 24;
const SERIES = (() => {
  const a = [1];
  for (let n = 1; n < SERIES_N; n++) {
    let c = 0;
    for (let i = 0; i < n; i++) c += a[i] * a[n - 1 - i];
    a.push((-1.5 * c) / ((3 * n + 1) * (3 * n)));
  }
  return a;
})();

/** s(t) for a complex t of one face (|t| <= A3), by its series. */
function faceS(tr, ti, out) {
  const t2r = tr * tr - ti * ti, t2i = 2 * tr * ti;
  const cr = t2r * tr - t2i * ti, ci = t2r * ti + t2i * tr;
  let r = SERIES[SERIES_N - 1], i = 0;
  for (let n = SERIES_N - 2; n >= 0; n--) {
    const x = r * cr - i * ci + SERIES[n];
    i = r * ci + i * cr;
    r = x;
  }
  out[0] = r * tr - i * ti;
  out[1] = r * ti + i * tr;
  return out;
}

const _c = [0, 0];

/**
 * Which face of the unfolded tetrahedron a point of the plane is on: { k: which half turn of the ball carries the
 * first face to it, x, y: the point carried home to that face, from the face's own middle }. Cells (i, j) are the
 * faces' rhombs, from the middle of the triangle's base.
 */
function leeHome(u, v, out) {
  const b = v / FACE_UP + 1, a = u / FACE - 0.5 * b;
  const i = Math.floor(a), j = Math.floor(b);
  if (a - i + (b - j) < 1) {
    // (a face that points up: the half turn of the plane about a knot carries it to one that points down, and is
    // nothing to the ball)
    out.x = -u + (i + 0.5 * (j + 1)) * FACE;
    out.y = -v + (j + 1) * FACE_UP - 2.5 * LEE_IN;
    out.k = (i & 1) | (((j + 1) & 1) << 1);
  } else {
    out.x = u - (i + 1 + 0.5 * j) * FACE;
    out.y = v - j * FACE_UP + 0.5 * LEE_IN;
    out.k = ((i + 1) & 1) | ((j & 1) << 1);
  }
  return out;
}

const _home = { k: 0, x: 0, y: 0 };
const _p = [0, 0, 0];

/** The point of the ball at (u, v) of Lee's plane. */
export function leeToS2(u, v) {
  const h = leeHome(u, v, _home);
  // (the series' own variable: t = i z / sqrt(2), its knots at the cube roots of 1 times A3; w = -i s / sqrt(2))
  faceS(-h.y * Math.SQRT1_2, h.x * Math.SQRT1_2, _c);
  const wr = _c[1] * Math.SQRT1_2, wi = -_c[0] * Math.SQRT1_2;
  const m = wr * wr + wi * wi, inv = 1 / (1 + m), y = 2 * wi * inv, z = (1 - m) * inv;
  // (seen from the face's middle; the ball is turned so that the middle of the face's upper edge is in front)
  _p[0] = 2 * wr * inv; _p[1] = R13 * y - R23 * z; _p[2] = R23 * y + R13 * z;
  return halfTurn(h.k, _p, [0, 0, 0]);
}

// Carlson's R_F for complex arguments with one that may be 0 (six doublings: 2e-16).
function rf(xr, xi, yr, yi, zr, zi, out) {
  const root = (r, i) => {
    const l = Math.hypot(r, i);
    if (l === 0) { _c[0] = 0; _c[1] = 0; return; }
    if (r >= 0) { _c[0] = Math.sqrt(0.5 * (l + r)); _c[1] = i / (2 * _c[0]); } else { _c[1] = Math.sqrt(0.5 * (l - r)) * (i < 0 ? -1 : 1); _c[0] = i / (2 * _c[1]); }
  };
  for (let n = 0; n < 6; n++) {
    root(xr, xi); const ar = _c[0], ai = _c[1];
    root(yr, yi); const br = _c[0], bi = _c[1];
    root(zr, zi); const cr = _c[0], ci = _c[1];
    const lr = ar * br - ai * bi + br * cr - bi * ci + cr * ar - ci * ai;
    const li = ar * bi + ai * br + br * ci + bi * cr + cr * ai + ci * ar;
    xr = 0.25 * (xr + lr); xi = 0.25 * (xi + li);
    yr = 0.25 * (yr + lr); yi = 0.25 * (yi + li);
    zr = 0.25 * (zr + lr); zi = 0.25 * (zi + li);
  }
  const mr = (xr + yr + zr) / 3, mi = (xi + yi + zi) / 3, d = 1 / (mr * mr + mi * mi);
  const Xr = 1 - (xr * mr + xi * mi) * d, Xi = -(xi * mr - xr * mi) * d;
  const Yr = 1 - (yr * mr + yi * mi) * d, Yi = -(yi * mr - yr * mi) * d;
  const Zr = -Xr - Yr, Zi = -Xi - Yi;
  const e2r = Xr * Yr - Xi * Yi - (Zr * Zr - Zi * Zi), e2i = Xr * Yi + Xi * Yr - 2 * Zr * Zi;
  const xyr = Xr * Yr - Xi * Yi, xyi = Xr * Yi + Xi * Yr;
  const e3r = xyr * Zr - xyi * Zi, e3i = xyr * Zi + xyi * Zr;
  const pr = 1 - e2r / 10 + e3r / 14, pi = -e2i / 10 + e3i / 14;
  root(mr, mi);
  const q = 1 / (_c[0] * _c[0] + _c[1] * _c[1]), ir = _c[0] * q, ii = -_c[1] * q;
  out[0] = pr * ir - pi * ii; out[1] = pr * ii + pi * ir;
  return out;
}

const _f = [0, 0], _q = [0, 0, 0], _t = [0, 0];

/** The series' variable of the point s of a third of a face, with its knot at 1: t(s), s(t) = s. */
function thirdT(sr, si, out) {
  // t(s) = A3 - the integral from s to 1 = A3 - 2 sqrt(1 - s) R_F((s - r)(1 - r*), (s - r*)(1 - r), 3), r = e^(2 pi i / 3)
  const dr = sr + 0.5, dm = si - 0.5 * SQ3, dp = si + 0.5 * SQ3;
  rf(1.5 * dr - 0.5 * SQ3 * dm, 1.5 * dm + 0.5 * SQ3 * dr, 1.5 * dr + 0.5 * SQ3 * dp, 1.5 * dp - 0.5 * SQ3 * dr, 3, 0, _f);
  const l = Math.hypot(1 - sr, si), gr = Math.sqrt(Math.max(0, 0.5 * (l + 1 - sr))), gi = gr > 0 ? -si / (2 * gr) : Math.sqrt(0.5 * l);
  out[0] = A3 - 2 * (gr * _f[0] - gi * _f[1]); out[1] = -2 * (gr * _f[1] + gi * _f[0]);
  return out;
}

// The same from a table, as Peirce's square has one (clocks-view.js, peirceOf): while the ball turns, a print of outlines
// carries thousands of points a frame. t is smooth in s away from the knot, and its values stand on a grid of 1/128, each
// worked out when a point first falls by it: 2e-5 of a unit off at most. By the knot the integral itself is used.
const GRID = 128, GRID_UP = 113, TABLE = new Float64Array(2 * (GRID + 1) * (GRID_UP + 1)).fill(NaN);
function tableAt(i, j) {
  const k = 2 * (j * (GRID + 1) + i);
  if (TABLE[k] !== TABLE[k]) { thirdT(i / GRID, j / GRID, _t); TABLE[k] = _t[0]; TABLE[k + 1] = _t[1]; }
  return k;
}
function thirdQuick(sr, si, out) {
  const x = sr * GRID, y = Math.abs(si) * GRID, i = Math.floor(x), j = Math.floor(y);
  if (i < 0 || i >= GRID || j >= GRID_UP || (1 - sr) * (1 - sr) + si * si < 0.02) return thirdT(sr, si, out);
  const a = tableAt(i, j), b = tableAt(i + 1, j), c = tableAt(i, j + 1), d = tableAt(i + 1, j + 1), fx = x - i, fy = y - j;
  const wa = (1 - fx) * (1 - fy), wb = fx * (1 - fy), wc = (1 - fx) * fy, wd = fx * fy;
  out[0] = wa * TABLE[a] + wb * TABLE[b] + wc * TABLE[c] + wd * TABLE[d];
  const im = wa * TABLE[a + 1] + wb * TABLE[b + 1] + wc * TABLE[c + 1] + wd * TABLE[d + 1];
  out[1] = si < 0 ? -im : im;
  return out;
}

/** Where a point of the ball is on Lee's triangle: [u, v] of the triangle about the plane's origin. `third`: by the table. */
export function s2ToLee(p, out = [0, 0], third = thirdT) {
  let k = 0, top = -Infinity;
  for (let i = 0; i < 4; i++) {
    const F = LEE_FACES[i], d = F[0] * p[0] + F[1] * p[1] + F[2] * p[2];
    if (d > top + 1e-15) { top = d; k = i; }
  }
  halfTurn(k, p, _q);
  // (the first face: its stereographic coordinate from its own middle, turned so that the knots are at the cube roots of 1)
  const inv = Math.SQRT2 / (1 - R23 * _q[1] + R13 * _q[2]);
  let sr = -(R13 * _q[1] + R23 * _q[2]) * inv, si = _q[0] * inv;
  // (the third of the face whose knot is at 1: the whole is three times it)
  let turn = 0;
  if (Math.abs(si) > SQ3 * sr) turn = si > 0 ? 1 : 2;
  if (turn) {
    const c = -0.5, s = turn === 1 ? -0.5 * SQ3 : 0.5 * SQ3;
    const x = c * sr - s * si; si = s * sr + c * si; sr = x;
  }
  third(sr, si, _t);
  let tr = _t[0], ti = _t[1];
  if (turn) {
    const c = -0.5, s = turn === 1 ? 0.5 * SQ3 : -0.5 * SQ3;
    const x = c * tr - s * ti; ti = s * tr + c * ti; tr = x;
  }
  const x = Math.SQRT2 * ti, y = -Math.SQRT2 * tr;
  // (the first face points down, under the middle; the other three are the triangle's corners, turned half round)
  if (k === 0) { out[0] = x; out[1] = y - 0.5 * LEE_IN; return out; }
  out[0] = (k === 1 ? 0 : k === 2 ? 0.5 * FACE : -0.5 * FACE) - x;
  out[1] = (k === 1 ? 0.5 * LEE_IN : -LEE_IN) - y;
  return out;
}

export const s2ToLeeQuick = (p, out) => s2ToLee(p, out, thirdQuick);

const LEE_C = Math.pow(16 / 27, 0.25);
/** Units of the plane to a radian of the ball at p: 1 at a face's middle, 1.07 in front, without bound at the four knots. */
export function leeScale(p, least = 1e-6) {
  let m = 1;
  for (const k of LEE_KNOTS) m *= 1 - (p[0] * k[0] + p[1] * k[1] + p[2] * k[2]);
  return LEE_C * Math.pow(Math.max(least, m), -0.25);
}

// ---------------------------------------------------------------------------------------------------------------
// Mercator's strip

/** How far up and down the strip is followed: past it a whole screen is one point of the pole. */
export const MERC_END = 14;
/** How far the strip's middle line may be slid from the middle of the picture (a latitude of 77 degrees): it stays in sight. */
export const MERC_SLIDE = 2.2;

export function mercToS2(u, v) {
  const c = 1 / Math.cosh(Math.max(-30, Math.min(30, v)));
  return [Math.sin(u) * c, Math.tanh(v), Math.cos(u) * c];
}

export function s2ToMerc(p, out = [0, 0]) {
  const y = p[1], r = Math.hypot(p[0], p[2]);
  out[0] = r > 0 ? Math.atan2(p[0], p[2]) : 0;
  // (log of (1 + |y|) / r and not atanh: whole to the last digit right up to the pole)
  const v = Math.min(MERC_END, r > 1e-9 ? Math.log((1 + Math.abs(y)) / r) : MERC_END);
  out[1] = y < 0 ? -v : v;
  return out;
}

export const mercScale = (p, least = 1e-6) => 1 / Math.sqrt(Math.max(least, p[0] * p[0] + p[2] * p[2]));

// ---------------------------------------------------------------------------------------------------------------
// What a sheet says of itself. sphere-chart.js has Peirce's beside these two.

const TAU = 2 * Math.PI;

/** The lattice vector nearest to (x, y) of Lee's periods, as [i, j]: i sides across, j rows up. */
function leeNear(x, y) {
  const b = y / ROW, a = x / LEE_SIDE - 0.5 * b;
  let best = [0, 0], least = Infinity;
  for (let i = Math.floor(a); i <= Math.floor(a) + 1; i++) for (let j = Math.floor(b); j <= Math.floor(b) + 1; j++) {
    const dx = x - (i + 0.5 * j) * LEE_SIDE, dy = y - j * ROW, d = dx * dx + dy * dy;
    if (d < least) { least = d; best = [i, j]; }
  }
  return best;
}

export const LEE = {
  name: 'lee',
  id: LEE_ID,
  toBall: leeToS2,
  fromBall: s2ToLee,
  quick: s2ToLeeQuick,
  scaleAt: leeScale,
  knots: LEE_KNOTS,
  evenScale: 1,
  // (how far the first copy's own points lie from the middle, and how far a line that sets out in it may go on)
  reach: 3.6,
  span: 10.5,
  /** At how many places by as many the sharpness of its picture is read (fluid-ppt.js). */
  readAt: 9,
  /** Half turns about the knots are nothing to the ball: Z -> half - Z, and the periods after it. */
  half: [FACE, 0],
  at: (i, j) => [(i + 0.5 * j) * LEE_SIDE, j * ROW],
  near: leeNear,
  /** The least slide equal to this one. */
  wrap(x, y) { const [i, j] = leeNear(x, y); return [x - (i + 0.5 * j) * LEE_SIDE, y - j * ROW]; },
  play: LEE_SIDE,
  /** A slide that way (deg, its unit vector): { t, len }, len the way to the next copy standing alike, 0 where there is
   *  none. The triangles' lattice is the hexagonal one: a side along every 60 degrees, sqrt(3) sides between those. */
  lap: (deg, ux, uy) => ({ t: [ux, uy], len: deg % 60 === 0 ? LEE_SIDE : deg % 30 === 0 ? SQ3 * LEE_SIDE : 0 }),
  /** The ways a slide of it closes, in degrees: what the dial of Play's card stops at (play-dial.js). */
  ways: Array.from({ length: 12 }, (_, i) => 30 * i),
};

export const MERCATOR = {
  name: 'mercator',
  id: MERCATOR_ID,
  toBall: mercToS2,
  fromBall: s2ToMerc,
  quick: s2ToMerc,
  scaleAt: mercScale,
  knots: [[0, 1, 0], [0, -1, 0]],
  evenScale: 1,
  reach: 3.3,
  span: 9.7,
  readAt: 9,
  /** ... and how far up and down: 80 degrees of latitude. Past them the poles only grow, and on an upright phone they are
   *  half of the picture. */
  readTo: 2.44,
  half: null,
  at: (i) => [i * TAU, 0],
  near: (x) => [Math.round(x / TAU), 0],
  wrap: (x, y) => [x - TAU * Math.round(x / TAU), Math.max(-MERC_SLIDE, Math.min(MERC_SLIDE, y))],
  play: TAU,
  /** The strip has one heading and its reverse, as a frieze has: whichever of the two the angle leans to. */
  lap: (deg, ux) => ({ t: [ux >= 0 ? 1 : -1, 0], len: TAU }),
  ways: [0, 180],
};

// ---------------------------------------------------------------------------------------------------------------
// In a shader

const f = (x) => { const s = String(+x.toPrecision(10)); return /[.e]/.test(s) ? s : s + '.0'; };
const GLSL_N = 9;                                            // (8^-9 of 9 terms: 7e-8, the last digit of a 32-bit float)

export const LEE_GLSL = `
vec3 leeToS2(vec2 Z) {
  float b = Z.y * ${f(1 / FACE_UP)} + 1.0, a = Z.x * ${f(1 / FACE)} - 0.5 * b;
  float i = floor(a), j = floor(b);
  // (a face that points up is carried to one that points down by a half turn, which is nothing to the ball)
  bool up = a - i + b - j < 1.0;
  vec2 h = up ? vec2((i + 0.5 * j + 0.5) * ${f(FACE)} - Z.x, (j + 1.0) * ${f(FACE_UP)} - ${f(2.5 * LEE_IN)} - Z.y)
              : vec2(Z.x - (i + 1.0 + 0.5 * j) * ${f(FACE)}, Z.y - j * ${f(FACE_UP)} + ${f(0.5 * LEE_IN)});
  vec2 t = 0.70710678 * vec2(-h.y, h.x), t2 = vec2(t.x * t.x - t.y * t.y, 2.0 * t.x * t.y);
  vec2 c = vec2(t2.x * t.x - t2.y * t.y, t2.x * t.y + t2.y * t.x);
  vec2 s = vec2(${f(SERIES[GLSL_N - 1])}, 0.0);
${Array.from({ length: GLSL_N - 1 }, (_, n) => `  s = vec2(s.x * c.x - s.y * c.y + ${f(SERIES[GLSL_N - 2 - n])}, s.x * c.y + s.y * c.x);`).join('\n')}
  s = vec2(s.x * t.x - s.y * t.y, s.x * t.y + s.y * t.x);
  float m = 0.5 * dot(s, s), inv = 1.0 / (1.0 + m), y = -1.41421356 * s.x * inv, z = (1.0 - m) * inv;
  vec3 p = vec3(1.41421356 * s.y * inv, ${f(R13)} * y - ${f(R23)} * z, ${f(R23)} * y + ${f(R13)} * z);
  // (which of the ball's three half turns carries the first face to this one)
  float ki = mod(up ? i : i + 1.0, 2.0), kj = mod(up ? j + 1.0 : j, 2.0);
  if (kj < 0.5) return ki < 0.5 ? p : vec3(-p.xy, p.z);
  return ki < 0.5 ? vec3(-p.y, -p.x, -p.z) : vec3(p.y, p.x, -p.z);
}
`;

export const MERC_GLSL = `
vec3 mercToS2(vec2 Z) {
  float e = exp(min(abs(Z.y), 30.0)), c = 2.0 * e / (e * e + 1.0), y = (e * e - 1.0) / (e * e + 1.0);
  float u = mod(Z.x + 3.14159265, 6.28318531) - 3.14159265;
  return vec3(sin(u) * c, Z.y < 0.0 ? -y : y, cos(u) * c);
}
`;

/**
 * The other way, from the ball to the sheet, for a shutter that is handed a finished picture of the sheet and has to know where the ball's
 * points stood in it before the ball turned (clocks-shutter-gl.js). A sheet is told from the knot that is nearest to the point: with s the
 * stereographic coordinate from there, the way in the plane is a root of s times a row in a power of s, whose terms go down by 8 on Lee's
 * triangle and by 5 at the least on Peirce's square (sphere-chart.js, which has a second row, from its poles). Half a turn about a knot is
 * nothing to the ball, so either root will do.
 */
export const COMPLEX_GLSL = `
vec2 cmul(vec2 a, vec2 b) { return vec2(a.x * b.x - a.y * b.y, a.x * b.y + a.y * b.x); }
vec2 croot(vec2 a) {
  float r = sqrt(0.5 * (length(a) + abs(a.x))), i = r > 0.0 ? 0.5 * a.y / r : 0.0;
  return a.x >= 0.0 ? vec2(r, i) : vec2(abs(i), a.y < 0.0 ? -r : r);
}`;
/** The integral of dt / sqrt(1 - t^m) from 0 to t, over t, as a shader's function of the complex v = t^m: so many terms of its row. */
export function rowGLSL(name, m, terms) {
  const c = [1];
  for (let k = 1; k < terms; k++) c.push((c[k - 1] * (2 * k - 1)) / (2 * k));
  const a = c.map((x, k) => f(x / (m * k + 1)));
  return `
vec2 ${name}(vec2 v) {
  vec2 h = vec2(${a[terms - 1]}, 0.0);
${a.slice(0, -1).reverse().map((x) => `  h = cmul(h, v) + vec2(${x}, 0.0);`).join('\n')}
  return h;
}`;
}

// (the half turns of the ball carry the point to where the knot on the right in front is the nearest; the edge to the one on the left is the
// real axis, so that the other three knots stand at the cube roots of 2 sqrt 2)
export const LEE_FROM_GLSL = `${rowGLSL('leeRow', 6, 5)}
vec2 leeFrom(vec3 p) {
  vec2 knot = vec2(${f(FACE / 2)}, 0.0);
  if (${f(R23)} * (abs(p.x) - abs(p.y)) + ${f(2 * R13)} * p.z >= 0.0) {
    if (p.x < 0.0) { knot.x = -knot.x; p.xy = -p.xy; }
  } else {
    knot = vec2(0.0, p.y < 0.0 ? ${f(-FACE_UP)} : ${f(FACE_UP)});
    p = p.y < 0.0 ? vec3(-p.y, -p.x, -p.z) : vec3(p.y, p.x, -p.z);
  }
  vec2 s = vec2(${f(R23)} * p.z - ${f(R13)} * p.x, -p.y) / (1.0 + ${f(R23)} * p.x + ${f(R13)} * p.z);
  return knot - ${f(2 * 2 ** 0.25)} * cmul(croot(s), leeRow(${f(Math.SQRT1_2 / 2)} * cmul(s, cmul(s, s))));
}`;

export const MERC_FROM_GLSL = `
vec2 mercFrom(vec3 p) {
  float up = min(log((1.0 + abs(p.y)) / max(length(p.xz), 1e-6)), ${f(MERC_END)});
  return vec2(atan(p.x, p.z), p.y < 0.0 ? -up : up);
}`;

/** How far a pixel reaches on the ball, against the plane: 1 / the sheet's scale. */
export const SHEET_REACH_GLSL = `
float leeReach(vec3 p) {
  float a = 1.0 - ${f(R13)} * p.z, b = 1.0 + ${f(R13)} * p.z;
  float m = (a * a - ${f(2 / 3)} * p.x * p.x) * (b * b - ${f(2 / 3)} * p.y * p.y);
  return ${f(1 / LEE_C)} * pow(max(m, 1e-4), 0.25);
}
float mercReach(vec3 p) { return sqrt(max(1.0 - p.y * p.y, 1e-6)); }
`;
