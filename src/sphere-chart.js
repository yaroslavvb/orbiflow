// sphere-chart.js — Spherical chart projections: 3D Globe (orthographic), Stereographic, Peirce Quincuncial, Lee's
// triangle and Mercator's strip (sphere-sheet.js), Projective disc (centrosymmetric orbifolds), and Equal-area disc
// (Lambert azimuthal, non-centrosymmetric orbifolds).
// Coordinates:

import { defineFlag, flag } from './flags.js';
import { QUAD_VS, linkProgram, isTargetWhole } from './gl-utils.js';
import { chartMeant, chartNamed, ZOOM_MAX, ZOOM_MIN } from './chart-common.js';
import { GLOBE_ID, STEREO_ID, PEIRCE_ID, PROJDISC_ID, LAMBERT_ID, LEE_ID, MERCATOR_ID } from './chart-ids.js';
import { LEE, MERCATOR, LEE_SIDE, LEE_GLSL, MERC_GLSL, SHEET_REACH_GLSL, MERC_END, COMPLEX_GLSL, rowGLSL, LEE_FROM_GLSL, MERC_FROM_GLSL } from './sphere-sheet.js';

defineFlag('peirce.lut', true, { desc: 'Pre-baked 512x512 RGBA16F periodic lookup table for inverse Peirce Quincuncial projection' });
//   View-space unit vectors p = [x, y, z] on S^2 have +z toward the viewer, +x right, +y up.
//   - globe  (0): orthographic front hemisphere (x, y) -> (cx + Rpx * x, cy - Rpx * y), z >= 0.
//   - stereo (1): conformal stereographic projection from antipodal pole (0, 0, -1):
//                 w = (x, y) / (1 + z), (sx, sy) = (cx + S * u, cy - S * v).
//   - peirce (2): conformal Peirce Quincuncial map via the lemniscate Jacobi elliptic function (k = 1/sqrt(2)):
//                 w(Z) = cn(K - Z, 1/sqrt(2)) = (1/sqrt(2)) * sd(Z, 1/sqrt(2)), Z = u + i*v.
//                 Each 2K x 2K square tile holds the entire sphere (north pole at center, equator as the inscribed
//                 diamond |u| + |v| = K, south pole at the 4 corners, 4 equatorial branch points at edge midpoints).
//                 The deck group Gamma_Peirce = { Z + (2mK, 2nK) : m+n even } U { (2mK, 2nK) - Z : m+n odd }
//                 tiles the infinite plane seamlessly with orientation-preserving conformal copies of S^2.

//   - projdisc (3): conformal stereographic front hemisphere z >= 0 onto closed unit disc |u| <= 1 of radius Rpx,
//                   (u, v) = (x, y) / (1 + z), inverse p = (2u, 2v, 1 - r^2) / (1 + r^2); antipodal equator gluing for -I orbifolds.
//   - lambert  (4): Lambert azimuthal equal-area projection of S^2 onto closed unit disc |u| <= 1 of radius Rpx,
//                   (u, v) = (x, y) / sqrt(2(1 + z)), inverse p = (2 sqrt(1 - r^2) u, 2 sqrt(1 - r^2) v, 1 - 2 r^2).
//   - lee      (5): Lee's conformal triangle, the ball on a tetrahedron's faces: sphere-sheet.js.
//   - mercator (6): Mercator's strip, the ball unrolled from its upright axis: sphere-sheet.js.

// The charts a ball has, by its kind, in the order of the long list of views.
export const SPHERE_CENTRO_CHARTS = ['globe', 'stereo', 'peirce', 'mercator', 'projdisc', 'lee'];
export const SPHERE_NONCENTRO_CHARTS = ['globe', 'stereo', 'peirce', 'mercator', 'lambert', 'lee'];
export const SPHERE_CHARTS = ['globe', 'stereo', 'peirce', 'projdisc', 'lambert', 'lee', 'mercator'];
/**
 * The charts of a ball that the short list under the views' key does not offer, and the long one does (view-list.js), as
 * the hyperbolic plane has CHARTS_MORE (chart.js). Mercator's strip is in the short list: he asked for it by its name
 * three times (Sun 13 Dec 2026, typed, "Implement mercator strip view for spherical"; Tue 15 Dec, 14:10, "I still don't
 * have a mercator view for spherical orbifolds"; Sat 19 Dec, 22:52, "like the Mercator projection"). Lee's triangle is
 * one of the "couple of other flat visualizations" of his note of Sat 12 Dec, 21:42, never asked for by a name: it
 * stands where the less used views stand. So does the equal-area disc since his note of Wed 23 Dec, 17:31: "on a single
 * click it will not show, but on a long press it will show". Each is in the short list while it is the one in front.
 */
export const SPHERE_CHARTS_MORE = ['lambert', 'lee'];

export const SPHERE_CHART_IDS = {
  globe: GLOBE_ID,
  stereo: STEREO_ID,
  peirce: PEIRCE_ID,
  projdisc: PROJDISC_ID,
  lambert: LAMBERT_ID,
  lee: LEE_ID,
  mercator: MERCATOR_ID,
};

// (a view's name has a capital for its first letter and for a person's name, and no other: in chart.js and
// euclid-chart.js as here. test/views-note.test.js)
export const SPHERE_CHART_NAMES = {
  globe: '3D globe',
  stereo: 'Stereographic',
  peirce: 'Peirce quincuncial',
  projdisc: 'Projective disc',
  lambert: 'Equal-area disc',
  lee: 'Lee tetrahedral',
  mercator: 'Mercator',
};

// Complete elliptic integral K(1/sqrt(2)) = Gamma(1/4)^2 / (4 * sqrt(pi))
export const PEIRCE_K = 1.854074677301371918;
export const PEIRCE_TILE = 2 * PEIRCE_K;
export const PEIRCE_PERIOD = 4 * PEIRCE_K;

const SQRT2 = Math.SQRT2;
const Q = Math.exp(-Math.PI);
const Q2 = Q * Q;
const Q4 = Q2 * Q2;
const Q6 = Q4 * Q2;
const Q9 = Q6 * Q2 * Q;
const Q12 = Q6 * Q6;
const P2_K = Math.PI / (2 * PEIRCE_K);
const S2_4 = Math.pow(2, 0.25);
const INV_S2_4 = 1 / S2_4;
const Q14_2 = 2 * Math.pow(Q, 0.25);

/**
 * True iff a spherical orbifold spec is centrosymmetric (-I belongs to its 3D point group).
 */
export function isCentrosymmetricSpec(spec) {
  return Boolean(
    spec && (
      spec.family === 'x'
      || spec.family === '3*2'
      || spec.family === '*432'
      || spec.family === '*532'
      || ((spec.family === 'nx' || spec.family === '2*n') && (spec.n & 1) === 1)
      || ((spec.family === 'n*' || spec.family === '*22n') && (spec.n & 1) === 0)
    ),
  );
}

/**
 * Classify a model into its spherical chart subtype: 'centro' | 'noncentro' | null.
 */
export function sphereSubtype(model) {
  if (!model || model.kind !== 'S') return null;
  if (Array.isArray(model.st?.group)) {
    return model.st.group.some((g) => g?.M && g.M[0] < -0.9999 && g.M[4] < -0.9999 && g.M[8] < -0.9999)
      ? 'centro'
      : 'noncentro';
  }
  return isCentrosymmetricSpec(model.st?.spec || model.spec) ? 'centro' : 'noncentro';
}

/**
 * Return the ordered spherical chart list for a subtype ('centro', 'noncentro', or null for superset).
 */
export function sphereChartsFor(subtype) {
  if (subtype === 'centro') return SPHERE_CENTRO_CHARTS;
  if (subtype === 'noncentro') return SPHERE_NONCENTRO_CHARTS;
  return SPHERE_CHARTS;
}

/** The short list for a ball whose chart in front is `now`: its charts but the long list's own, and the one in front where it is one of those. */
export const sphereChartsListed = (subtype, now = '') => sphereChartsFor(subtype).filter((c) => c === now || !SPHERE_CHARTS_MORE.includes(c));


export function normSphereChart(chart, subtype = null) {
  const c = chartMeant(SPHERE_CHARTS, chart);
  return sphereChartsFor(subtype).includes(c) ? c : 'globe';
}

/**
 * Parse `chart=...` for a spherical orbifold from URL search/hash text, validating against `subtype`, defaulting to `'globe'`.
 */
export const sphereChartOf = (text, subtype = null) => chartNamed(text, (v) => v && normSphereChart(v, subtype)) || 'globe';

/**
 * Wrap a 2D Peirce plane pan offset [ox, oy] into [-2K, 2K)^2 (an exact identity of the 4K-periodic map).
 */
export function wrapPeircePan(ox, oy) {
  const wrap1 = (a) => {
    if (!Number.isFinite(a)) return 0;
    let r = ((a + PEIRCE_TILE) % PEIRCE_PERIOD + PEIRCE_PERIOD) % PEIRCE_PERIOD - PEIRCE_TILE;
    if (Math.abs(r) < 1e-12) r = 0;
    return r;
  };
  return [wrap1(ox), wrap1(oy)];
}

/**
 * The step `d` between two pans of the Peirce plane along one axis, taken the short way: a step of more than a tile
 * (2K) either way is one period (4K) less.
 */
export function wrapPeirceDelta(d) {
  if (d > PEIRCE_TILE) return d - PEIRCE_PERIOD;
  if (d < -PEIRCE_TILE) return d + PEIRCE_PERIOD;
  return d;
}

/**
 * Real Jacobi elliptic functions sn(t), cn(t), dn(t) at modulus k = 1/sqrt(2) (m = 1/2)
 * via rapidly convergent Jacobi theta series (nome q = e^-pi ~ 0.0432, full double precision).
 */
export function jacobiSCD(t, out = [0, 0, 0]) {
  const th = t * P2_K;
  const s1 = Math.sin(th), c1 = Math.cos(th);
  const s2 = 2 * s1 * c1, c2 = 2 * c1 * c1 - 1;
  const s3 = s2 * c1 + c2 * s1, c3 = c2 * c1 - s2 * s1;
  const c4 = 2 * c2 * c2 - 1;
  const s5 = s3 * c2 + c3 * s2, c5 = c3 * c2 - s3 * s2;
  const c6 = 2 * c3 * c3 - 1;
  const s7 = s5 * c2 + c5 * s2, c7 = c5 * c2 - s5 * s2;
  const th1 = Q14_2 * (s1 - Q2 * s3 + Q6 * s5 - Q12 * s7);
  const th2 = Q14_2 * (c1 + Q2 * c3 + Q6 * c5 + Q12 * c7);
  const th3 = 1 + 2 * (Q * c2 + Q4 * c4 + Q9 * c6);
  const th4 = 1 + 2 * (-Q * c2 + Q4 * c4 - Q9 * c6);
  const inv4 = 1 / th4;
  out[0] = S2_4 * th1 * inv4;
  out[1] = th2 * inv4;
  out[2] = INV_S2_4 * th3 * inv4;
  return out;
}

const _scdA = [0, 0, 0];
const _scdB = [0, 0, 0];

/**
 * Exact inverse Peirce Quincuncial map: complex plane point Z = (u, v) -> unit vector [x, y, z] on S^2.
 * Doubly periodic with period lattice (2K, 2K), (2K, -2K) and 180-degree rotational symmetry at edge midpoints.
 */
export function peirceToS2(u, v) {
  jacobiSCD(PEIRCE_K - u, _scdA);
  jacobiSCD(-v, _scdB);
  const sa = _scdA[0], ca = _scdA[1], da = _scdA[2];
  const sb = _scdB[0], cb = _scdB[1], db = _scdB[2];
  const A = ca * cb;
  const B = -sa * da * sb * db;
  const D0 = cb * cb + 0.5 * sa * sa * sb * sb;
  const denom = D0 * D0 + A * A + B * B;
  if (!(denom > 1e-30)) return [0, 0, -1];
  const inv = 1 / denom;
  return [2 * A * D0 * inv, 2 * B * D0 * inv, (D0 * D0 - A * A - B * B) * inv];
}

// Complex Carlson symmetric elliptic integral R_F(x, y, z) with Re(x), Re(y), Re(z) >= 0 (4 duplication steps + 5th-order tail)
const _rfTmp = [0, 0];
function complexRF(xr, xi, yr, yi, zr, zi, out) {
  for (let i = 0; i < 4; i++) {
    let r, sxr, sxi, syr, syi, szr, szi;
    r = Math.hypot(xr, xi);
    if (r === 0) { sxr = 0; sxi = 0; }
    else if (xr >= 0) { sxr = Math.sqrt(0.5 * (r + xr)); sxi = xi / (2 * sxr); }
    else { sxi = Math.sqrt(0.5 * (r - xr)) * (xi < 0 ? -1 : 1); sxr = xi / (2 * sxi); }
    r = Math.hypot(yr, yi);
    if (r === 0) { syr = 0; syi = 0; }
    else if (yr >= 0) { syr = Math.sqrt(0.5 * (r + yr)); syi = yi / (2 * syr); }
    else { syi = Math.sqrt(0.5 * (r - yr)) * (yi < 0 ? -1 : 1); syr = yi / (2 * syi); }
    r = Math.hypot(zr, zi);
    if (r === 0) { szr = 0; szi = 0; }
    else if (zr >= 0) { szr = Math.sqrt(0.5 * (r + zr)); szi = zi / (2 * szr); }
    else { szi = Math.sqrt(0.5 * (r - zr)) * (zi < 0 ? -1 : 1); szr = zi / (2 * szi); }
    const lr = sxr * syr - sxi * syi + syr * szr - syi * szi + szr * sxr - szi * sxi;
    const li = sxr * syi + sxi * syr + syr * szi + syi * szr + szr * sxi + szi * sxr;
    xr = 0.25 * (xr + lr); xi = 0.25 * (xi + li);
    yr = 0.25 * (yr + lr); yi = 0.25 * (yi + li);
    zr = 0.25 * (zr + lr); zi = 0.25 * (zi + li);
  }
  const ar = (xr + yr + zr) / 3, ai = (xi + yi + zi) / 3;
  const d = ar * ar + ai * ai;
  if (!(d > 1e-30)) { out[0] = 0; out[1] = 0; return out; }
  const invD = 1 / d;
  const Xr = 1 - (xr * ar + xi * ai) * invD, Xi = -(xi * ar - xr * ai) * invD;
  const Yr = 1 - (yr * ar + yi * ai) * invD, Yi = -(yi * ar - yr * ai) * invD;
  const Zr = -Xr - Yr, Zi = -Xi - Yi;
  const E2r = Xr * Yr - Xi * Yi - (Zr * Zr - Zi * Zi);
  const E2i = Xr * Yi + Xi * Yr - 2 * Zr * Zi;
  const XYr = Xr * Yr - Xi * Yi, XYi = Xr * Yi + Xi * Yr;
  const E3r = XYr * Zr - XYi * Zi, E3i = XYr * Zi + XYi * Zr;
  const E22r = E2r * E2r - E2i * E2i, E22i = 2 * E2r * E2i;
  const E23r = E2r * E3r - E2i * E3i, E23i = E2r * E3i + E2i * E3r;
  const pr = 1 - E2r / 10 + E3r / 14 + E22r / 24 - (3 * E23r) / 44;
  const pi = -E2i / 10 + E3i / 14 + E22i / 24 - (3 * E23i) / 44;
  const rr = Math.hypot(ar, ai);
  let sar, sai;
  if (ar >= 0) { sar = Math.sqrt(0.5 * (rr + ar)); sai = ai / (2 * sar); }
  else { sai = Math.sqrt(0.5 * (rr - ar)) * (ai < 0 ? -1 : 1); sar = ai / (2 * sai); }
  const sd = sar * sar + sai * sai;
  const ir = sar / sd, ii = -sai / sd;
  out[0] = pr * ir - pi * ii;
  out[1] = pr * ii + pi * ir;
  return out;
}

/**
 * Exact forward Peirce Quincuncial map: unit vector p = [x, y, z] -> fundamental square Z0 = [u0, v0] in [-K, K]^2.
 */
export function s2ToPeirce(p, out = [0, 0]) {
  const x = p[0], y = p[1], z = p[2];
  const sx = x < 0 ? -1 : 1, sy = y < 0 ? -1 : 1, sz = z < 0 ? -1 : 1;
  const a = x < 0 ? -x : x, b = y < 0 ? -y : y, c = z < 0 ? -z : z;
  const inv = 1 / (1 + c);
  const wr = a * inv, wi = b * inv;
  const w2r = wr * wr - wi * wi, w2i = 2 * wr * wi;
  complexRF(1 - w2r, -w2i, 1 + w2r, w2i, 1, 0, _rfTmp);
  let u1 = SQRT2 * (wr * _rfTmp[0] - wi * _rfTmp[1]);
  let v1 = SQRT2 * (wr * _rfTmp[1] + wi * _rfTmp[0]);
  if (sz < 0) {
    const t = u1;
    u1 = PEIRCE_K - v1;
    v1 = PEIRCE_K - t;
  }
  out[0] = sx * u1;
  out[1] = sy * v1;
  return out;
}

/**
 * Exact conformal metric factor |dZ / ds_{S^2}| (Peirce Z-units per spherical radian) at p = [x, y, z].
 * Equals 1 / (sqrt(2) * ((y^2 + z^2)(x^2 + z^2))^(1/4)), capped smoothly near the 4 equatorial branch points.
 */
export function peirceConformalScale(p, minFactor = 1e-4) {
  const x = p[0], y = p[1], z = p[2];
  const prod = Math.max(minFactor, (y * y + z * z) * (x * x + z * z));
  return 1 / (SQRT2 * Math.pow(prod, 0.25));
}

const PEIRCE = {
  name: 'peirce',
  id: PEIRCE_ID,
  toBall: peirceToS2,
  fromBall: s2ToPeirce,
  scaleAt: peirceConformalScale,
  knots: [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0]],
  evenScale: Math.SQRT1_2,
  reach: 1.2 * PEIRCE_K,
  span: 3.2 * PEIRCE_K,
  half: [PEIRCE_TILE, 0],
  at: (i, j) => [(i + j) * PEIRCE_TILE, (i - j) * PEIRCE_TILE],
  near: (x, y) => {
    const a = x / PEIRCE_TILE, b = y / PEIRCE_TILE, i = Math.round(0.5 * (a + b)), j = Math.round(0.5 * (a - b));
    return [i, j];
  },
  wrap: (x, y) => wrapPeircePan(x, y),
  play: PEIRCE_PERIOD,
  /** A slide that way (deg, its unit vector): { t, len }, len the way to the next copy standing alike, 0 where there is none. */
  lap: (deg, ux, uy) => ({ t: [ux, uy], len: deg % 90 === 0 ? PEIRCE_PERIOD : deg % 45 === 0 ? PEIRCE_TILE * Math.SQRT2 : 0 }),
  /** The ways a slide of it closes, in degrees, as the two others have them (sphere-sheet.js). */
  ways: Array.from({ length: 8 }, (_, i) => 45 * i),
};

/**
 * The maps that cover the plane with the ball over and over: Peirce's square, Lee's triangle, Mercator's strip. A hand
 * slides the sheet, Play slides it on, and nothing of the picture changes its shape under either. By a chart's number
 * or its name; null for the others.
 */
const SHEETS = { [PEIRCE_ID]: PEIRCE, [LEE_ID]: LEE, [MERCATOR_ID]: MERCATOR, peirce: PEIRCE, lee: LEE, mercator: MERCATOR };
export const sheetOf = (chart) => SHEETS[chart] || null;
export const isSheetChart = (chart) => !!SHEETS[chart];

/** A slide of the sheet, brought back by whole periods (Mercator's is held besides where its middle line is in sight). */
export const wrapSheetPan = (chart, x, y) => {
  const T = sheetOf(chart) || PEIRCE;
  return T.wrap(Number.isFinite(x) ? x : 0, Number.isFinite(y) ? y : 0);
};

/** The way from one slide to another, by whichever whole period is nearest: [du, dv]. */
export function sheetStep(chart, from, to) {
  const x = to[0] - from[0], y = to[1] - from[1], T = sheetOf(chart);
  if (!T) return [x, y];
  if (T === PEIRCE) {
    return [x > PEIRCE_TILE ? x - PEIRCE_PERIOD : x < -PEIRCE_TILE ? x + PEIRCE_PERIOD : x, y > PEIRCE_TILE ? y - PEIRCE_PERIOD : y < -PEIRCE_TILE ? y + PEIRCE_PERIOD : y];
  }
  const [i, j] = T.near(x, y), t = T.at(i, j);
  return [x - t[0], y - t[1]];
}

/** Is this point of the ball one of the sheet's knots, where two copies of it fall on each other? (An end of Mercator's
 *  strip is nowhere on it.) */
export const onKnot = (chart, p, near = 1e-7) => {
  const T = sheetOf(chart);
  return !!T && T.knots.some((k) => 1 - (p[0] * k[0] + p[1] * k[1] + p[2] * k[2]) < near);
};

/**
 * The copies of the ball in sight: what is at Z of the first one is at s Z + [u, v] of each. pad: how far, in the
 * plane's units, a thing of the first copy may stand out of it.
 */
export function sheetCopies(G, pad) {
  const T = sheetOf(G.chartId), out = [];
  if (!T) return out;
  if (T === PEIRCE) {
    for (const t of peirceVisibleTiles(G, pad)) out.push({ s: t.even ? 1 : -1, u: t.m * PEIRCE_TILE, v: t.n * PEIRCE_TILE, even: t.even });
    return out;
  }
  const W = G.cx / G.S, H = G.cy / G.S, u0 = -W - G.ox - pad, u1 = W - G.ox + pad, v0 = -H - G.oy - pad, v1 = H - G.oy + pad;
  if (T === MERCATOR) {
    for (let i = Math.floor(u0 / T.play); i <= Math.ceil(u1 / T.play); i++) out.push({ s: 1, u: i * T.play, v: 0, even: true });
    return out;
  }
  const up = T.at(0, 1);
  for (let j = Math.floor(v0 / up[1]); j <= Math.ceil(v1 / up[1]); j++) {
    for (let i = Math.floor((u0 - j * up[0]) / LEE_SIDE); i <= Math.ceil((u1 - j * up[0]) / LEE_SIDE); i++) {
      const [x, y] = T.at(i, j);
      if (x >= u0 && x <= u1 && y >= v0 && y <= v1) out.push({ s: 1, u: x, v: y, even: true });
      if (x + T.half[0] >= u0 && x + T.half[0] <= u1 && y >= v0 && y <= v1) out.push({ s: -1, u: x + T.half[0], v: y, even: false });
    }
  }
  return out;
}

/** How a path that was traced in the sheet's own unit, v up, about its place (u0, v0), is laid in a copy of the ball (sheetCopies): the matrix that addPath takes. */
export function onSheet({ cx, cy, S, ox, oy }, { s, u, v }, u0 = 0, v0 = 0) {
  const k = s * S;
  return { a: k, b: 0, c: 0, d: -k, e: cx + S * (u + s * u0 + ox), f: cy - S * (v + s * v0 + oy) };
}

/** The copy of the point q of the ball that is nearest to a place of the sheet: [u, v]. `quick`: by the sheet's table. */
export function sheetNear(chart, from, q, quick = false) {
  const T = sheetOf(chart), Z = (quick && T.quick || T.fromBall)(q, [0, 0]);
  if (T === PEIRCE) return peirceLiftNext(from, q);
  const t = T.at(...T.near(from[0] - Z[0], from[1] - Z[1])), a = [Z[0] + t[0], Z[1] + t[1]];
  if (!T.half) return a;
  const x = T.half[0] - Z[0], y = T.half[1] - Z[1], h = T.at(...T.near(from[0] - x, from[1] - y)), b = [x + h[0], y + h[1]];
  const da = (a[0] - from[0]) ** 2 + (a[1] - from[1]) ** 2, db = (b[0] - from[0]) ** 2 + (b[1] - from[1]) ** 2;
  return db < da ? b : a;
}

/**
 * Where a sheet in front shows a point of the ball, px of the picture: [x, y] of the copy nearest to the picture's
 * middle (to `near`, where one is given). Null at an end of Mercator's strip, which is nowhere.
 */
export function sheetScreen(G, p, near = null) {
  if (!sheetOf(G.chartId).half && onKnot(G.chartId, p)) return null;
  const x = near ? near[0] : G.cx, y = near ? near[1] : G.cy;
  const Z = sheetNear(G.chartId, [(x - G.cx) / G.S - G.ox, (G.cy - y) / G.S - G.oy], p);
  return [G.cx + G.S * (Z[0] + G.ox), G.cy - G.S * (Z[1] + G.oy)];
}

/**
 * A line or an outline of the ball, carried onto the sheet without a break: what peirceLiftCurve says of it, for each
 * sheet. `wave`: it comes back a period away (round two knots, or round Mercator's axis). `evenOnly`: round one knot it
 * closes after two laps, which are both the copies that the knot makes of it.
 */
export function sheetLift(chart, pts, closed = true, wantFill = false) {
  const T = sheetOf(chart), n = pts ? pts.length : 0;
  if (!T || n < 2) return null;
  if (T === PEIRCE) return peirceLiftCurve(pts, closed, wantFill);
  const away = (p) => { let d = 2; for (const k of T.knots) d = Math.min(d, 1 - (p[0] * k[0] + p[1] * k[1] + p[2] * k[2])); return d; };
  let start = 0;
  if (closed) { let most = -1; for (let i = 0; i < n; i++) { const d = away(pts[i]); if (d > most + 1e-9) { most = d; start = i; } } }
  const Z0 = T.fromBall(pts[start], [0, 0]), outZ = [Z0], outP = [pts[start]];
  const go = (pa, Za, pb, depth) => {
    const Zb = sheetNear(chart, Za, pb), du = Zb[0] - Za[0], dv = Zb[1] - Za[1], close = Math.min(away(pa), away(pb)) < 0.06;
    if (depth < (close ? 7 : 4) && (du * du + dv * dv > (close ? 0.0036 : 0.0144) || pa[0] * pb[0] + pa[1] * pb[1] + pa[2] * pb[2] < 0.96)) {
      const x = pa[0] + pb[0], y = pa[1] + pb[1], z = pa[2] + pb[2], l = Math.hypot(x, y, z);
      if (l > 1e-9) { const pm = [x / l, y / l, z / l]; return go(pm, go(pa, Za, pm, depth + 1), pb, depth + 1); }
    }
    outZ.push(Zb); outP.push(pb);
    return Zb;
  };
  let at = pts[start], Z = Z0;
  for (let i = 1, m = closed ? n : n - 1; i <= m; i++) { const next = pts[(start + i) % n]; Z = go(at, Z, next, 0); at = next; }
  if (!closed) return { pts: outZ, s2: outP, kind: 'open', evenOnly: false, period: null };
  const whole = T.at(...T.near(Z[0] - Z0[0], Z[1] - Z0[1])), miss = Math.hypot(Z[0] - Z0[0] - whole[0], Z[1] - Z0[1] - whole[1]);
  if (T.half) {
    const x = Z[0] + Z0[0] - T.half[0], y = Z[1] + Z0[1] - T.half[1], h = T.at(...T.near(x, y));
    if (Math.hypot(x - h[0], y - h[1]) < Math.min(miss, 0.2)) {
      const c = [h[0] + T.half[0], h[1] + T.half[1]];
      for (let i = 1, L = outZ.length - 1; i < L; i++) { outZ.push([c[0] - outZ[i][0], c[1] - outZ[i][1]]); outP.push(outP[i]); }
      return { pts: outZ, s2: outP, kind: 'closed', evenOnly: true, period: null };
    }
  }
  if (whole[0] === 0 && whole[1] === 0) { outZ.pop(); outP.pop(); return { pts: outZ, s2: outP, kind: 'closed', evenOnly: false, period: null }; }
  if (!wantFill) return { pts: outZ, s2: outP, kind: 'wave', evenOnly: false, period: whole };
  // (an outline round two knots, with its inside on the left: the strip from it to the other half of the same inside,
  //  which a half turn lays along it; on Mercator's strip, all of the strip on that side, out to the end)
  if (!T.half) {
    const end = whole[0] > 0 ? MERC_END : -MERC_END, last = outZ[outZ.length - 1];
    outZ.push([last[0], end], [outZ[0][0], end]); outP.push([0, Math.sign(end), 0], [0, Math.sign(end), 0]);
    return { pts: outZ, s2: outP, kind: 'strip', evenOnly: false, period: whole };
  }
  let mu = 0, mv = 0;
  for (const q of outZ) { mu += q[0] / outZ.length; mv += q[1] / outZ.length; }
  let pair = null, least = Infinity;
  for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++) {
    const near = T.at(...T.near(2 * mu - T.half[0], 2 * mv - T.half[1])), t = T.at(i, j), c = [near[0] + t[0] + T.half[0], near[1] + t[1] + T.half[1]];
    const across = whole[0] * (c[1] - 2 * mv) - whole[1] * (c[0] - 2 * mu);
    if (across > 1e-3 && across < least - 1e-6) { least = across; pair = c; }
  }
  if (!pair) return { pts: outZ, s2: outP, kind: 'closed', evenOnly: false, period: null };
  const last = outZ[outZ.length - 1], l2 = whole[0] * whole[0] + whole[1] * whole[1];
  const k = Math.round(((last[0] - pair[0] + outZ[0][0]) * whole[0] + (last[1] - pair[1] + outZ[0][1]) * whole[1]) / l2);
  const c = [pair[0] + k * whole[0], pair[1] + k * whole[1]], strip = outZ.slice(), ball = outP.slice();
  for (let i = 0; i < outZ.length; i++) { strip.push([c[0] - outZ[i][0], c[1] - outZ[i][1]]); ball.push(outP[i]); }
  return { pts: strip, s2: ball, kind: 'strip', evenOnly: true, period: whole };
}

/**
 * How large the two new sheets stand at zoom 1, in px to a unit, by the picture's lesser side. Lee's triangle is as tall
 * as 95 % of it (what its corners lose on an upright phone is in sight in the next triangle). Of Mercator's strip it has
 * five units, the latitudes of 80 degrees up and down: past those its poles only grow. (On an upright phone the picture
 * is four fifths of a turn wide by that.)
 */
const openSheet = (chartId, W, H) => (chartId === LEE_ID ? (0.952 * Math.min(W, H)) / LEE.at(0, 1)[1] : Math.min(W, H) / 5);

/**
 * What the `z=` of a link says of a ball's map that stands as it opens, which is a zoom of 1 inside of the page.
 *
 * Until Wed 30 Dec 2026 three maps opened smaller here than in Orbiflow Mini: the stereographic one at .65 of its size of
 * now, Peirce's square with .39 of the lesser side to a K, and Mercator's strip, in an upright window, with all of a turn
 * across it. Asked whether Mini should match them he typed that morning: "yes they should match, but maybe match full to
 * the mini instead. Mini is meant to be a cleaner slate". A link goes on telling a zoom by the size of before. So it opens
 * the picture that it was made of, whichever day that was (principle 5), and Mini reads the same word. One that says no
 * zoom has the map as it opens.
 * pane: () -> { width, height } of the picture, which the strip alone asks for.
 */
const WIDE = () => ({ width: 2, height: 1 }), UPRIGHT = () => ({ width: 1, height: 2 });
const OPENING_Z = {
  stereo: () => 1 / 0.65,
  peirce: () => 0.47 / 0.39,
  mercator: (pane) => { const { width: W, height: H } = pane(); return Math.min(W, H) / 5 / Math.min((0.94 * W) / MERCATOR.play, H / 5); },
};
// (a frame that is out of sight as the page loads has no size, and the strip no ratio in it)
export const openingZ = (chart, pane = WIDE) => OPENING_Z[chart]?.(pane) || 1;
/** Does that go by the shape of the picture? For the strip alone. */
export const opensByPane = (chart) => openingZ(chart, UPRIGHT) !== openingZ(chart);
/**
 * How far out a chart of a ball is zoomed and how far in, [least, most] as the page counts it: to as many px as ever, whatever it opens with. (The strip has one pair for every window, that of both shapes: a picture that
 * stands at an end does not leap with the first step of a zoom after the window was turned.)
 */
export const sphereZoomEnds = (chart) => [ZOOM_MIN / openingZ(chart, UPRIGHT), ZOOM_MAX / openingZ(chart)];

/**
 * Screen geometry and projection parameters for a spherical chart on a W x H CSS-pixel canvas. (panX, panY: how far its middle has been shifted, px)
 */
export function sphereChartGeom(chart, W, H, peircePan = null, zoom = 1, fitW = W, panX = 0, panY = 0) {
  const c = normSphereChart(chart);
  const chartId = SPHERE_CHART_IDS[c];
  const fw = chartId !== STEREO_ID && chartId !== PEIRCE_ID && Number.isFinite(fitW) && fitW > 0 ? fitW : W;
  const cx = fw / 2 + panX;
  const cy = H / 2 + panY;
  const z = Number.isFinite(zoom) && zoom > 0 ? zoom : 1;
  const RpxBase = Math.max(10, (0.94 * Math.min(fw, H)) / 2);
  const Rpx = RpxBase * z;
  let S, originScale, rVis = 1, zCut = 0;
  if (chartId === STEREO_ID) {
    // (the half of the ball in front has the circle that is the projective disc's, and the other half lies round it)
    S = Math.max(10, Rpx);
    originScale = S / 2;
    const pad = 48;
    rVis = Math.hypot(Math.max(cx, W - cx) + pad, Math.max(cy, H - cy) + pad) / S;
    const r2 = rVis * rVis;
    zCut = (1 - r2) / (1 + r2);
  } else if (chartId === PEIRCE_ID) {
    // One 2K x 2K whole-sphere tile is as wide as the globe at zoom = 1, 94% of min(W, H), revealing seamless neighboring tiles around all 4 edges.
    S = Math.max(10, Rpx / PEIRCE_K);
    originScale = S / SQRT2;
  } else if (chartId === PROJDISC_ID) {
    S = Rpx;
    originScale = Rpx * 0.5;
    rVis = 1;
    zCut = 0;
  } else if (chartId === LAMBERT_ID) {
    S = Rpx;
    originScale = Rpx * 0.5;
    rVis = 1;
    zCut = -0.995;
  } else if (chartId === LEE_ID || chartId === MERCATOR_ID) {
    S = Math.max(6, openSheet(chartId, W, H) * z);
    originScale = S;
  } else {
    S = Rpx;
    originScale = Rpx;
  }
  const ox = peircePan && Number.isFinite(peircePan[0]) ? peircePan[0] : 0;
  const oy = peircePan && Number.isFinite(peircePan[1]) ? peircePan[1] : 0;
  return { chart: c, chartId, W, H, cx, cy, Rpx, RpxBase, zoom: z, S, scale: S, originScale, rVis, zCut, ox, oy };
}

/**
 * The part of a pane, W by H, that shows the ball in the picture G: its middle, and a half of its two sides, CSS px. (A round map has a rim, and stands aside where the controls have the right of the pane, open-space.js, and where a hand has brought it nearer about a
 * place, disc.js, setZoomAbout. The others fill the pane.) null: none of the pane does.
 */
export function ballInPane(G, W, H) {
  const r = G.chartId === GLOBE_ID || G.chartId === PROJDISC_ID || G.chartId === LAMBERT_ID ? G.Rpx : Infinity, along = (at, size) => [Math.max(0, at - r), Math.min(size, at + r)];
  const [x0, x1] = along(G.cx, W), [y0, y1] = along(G.cy, H);
  return x1 > x0 && y1 > y0 ? { x: (x0 + x1) / 2, y: (y0 + y1) / 2, halfX: (x1 - x0) / 2, halfY: (y1 - y0) / 2 } : null;
}

/**
 * Local screen scale (CSS px per spherical radian) at unit sphere point p.
 */
export function sphereScaleAt(G, p) {
  if (G.chartId === STEREO_ID) {
    return G.S / Math.max(1e-4, 1 + p[2]);
  }
  if (G.chartId === PEIRCE_ID) {
    return G.S * peirceConformalScale(p);
  }
  if (G.chartId === PROJDISC_ID) {
    return G.Rpx / Math.max(1e-4, 1 + Math.max(0, p[2]));
  }
  if (G.chartId === LAMBERT_ID) {
    return G.Rpx * 0.5;
  }
  if (G.chartId === LEE_ID || G.chartId === MERCATOR_ID) return G.S * sheetOf(G.chartId).scaleAt(p);
  return G.Rpx;
}

const _pqBuf = [0, 0];

/**
 * Project a unit vector p on S^2 into [sx, sy, k] (CSS pixels + local scale).
 * For Peirce Quincuncial this projects into the base tile (0, 0) shifted by G.ox, G.oy.
 */
export function projectSphereInto(G, p, out) {
  if (G.chartId === PEIRCE_ID) {
    s2ToPeirce(p, _pqBuf);
    out[0] = G.cx + G.S * (_pqBuf[0] + G.ox);
    out[1] = G.cy - G.S * (_pqBuf[1] + G.oy);
    out[2] = G.S * peirceConformalScale(p);
    return out;
  }
  if (G.chartId === LEE_ID || G.chartId === MERCATOR_ID) {
    const T = sheetOf(G.chartId);
    T.fromBall(p, _pqBuf);
    out[0] = G.cx + G.S * (_pqBuf[0] + G.ox);
    out[1] = G.cy - G.S * (_pqBuf[1] + G.oy);
    out[2] = G.S * T.scaleAt(p);
    return out;
  }
  let k = G.Rpx, unit = k;                                                      // (k lays the place out, unit is the scale told of it)
  if (G.chartId === STEREO_ID) unit = k = G.S / Math.max(1e-6, 1 + p[2]);
  else if (G.chartId === PROJDISC_ID) unit = k = G.Rpx / Math.max(1e-6, 1 + p[2]);
  else if (G.chartId === LAMBERT_ID) { k = G.Rpx / Math.sqrt(Math.max(1e-12, 2 * (1 + p[2]))); unit = G.Rpx * 0.5; }
  out[0] = G.cx + k * p[0];
  out[1] = G.cy - k * p[1];
  out[2] = unit;
  return out;
}

export function projectSphere(G, p) {
  return projectSphereInto(G, p, [0, 0, 0]);
}

/**
 * Unproject CSS pixel coordinates (x, y) back to { z, p, pq? } on S^2, or null outside the unit disc charts.
 */
export function unprojectSphere(G, x, y) {
  if (G.chartId === PEIRCE_ID) {
    const ux = (x - G.cx) / G.S;
    const vy = -(y - G.cy) / G.S;
    const p = peirceToS2(ux - G.ox, vy - G.oy);
    return { z: [ux - G.ox, vy - G.oy], pq: [ux, vy], p };
  }
  if (G.chartId === LEE_ID || G.chartId === MERCATOR_ID) {
    const ux = (x - G.cx) / G.S, vy = -(y - G.cy) / G.S;
    return { z: [ux - G.ox, vy - G.oy], pq: [ux, vy], p: sheetOf(G.chartId).toBall(ux - G.ox, vy - G.oy) };
  }
  const whole = G.chartId === STEREO_ID, unit = whole ? G.S : G.Rpx;                    // (the stereographic plane has no rim)
  const u = (x - G.cx) / unit;
  const v = -(y - G.cy) / unit;
  const r2 = u * u + v * v;
  if (r2 > 1 && !whole) return null;
  if (whole || G.chartId === PROJDISC_ID) {
    const inv = 1 / (1 + r2);
    return { z: [u, v], p: [2 * u * inv, 2 * v * inv, (1 - r2) * inv] };
  }
  if (G.chartId === LAMBERT_ID) {
    const s = 2 * Math.sqrt(Math.max(0, 1 - r2));
    return { z: [u, v], p: [s * u, s * v, 1 - 2 * r2] };
  }
  return { z: [u, v], p: [u, v, Math.sqrt(Math.max(0, 1 - r2))] };
}

/**
 * Screen heading angle (radians, y down) of the crystallographic mark's local x-axis (first column of T) at p.
 * For Peirce Quincuncial this gives the angle on an even tile (odd tiles rotate by +Math.PI).
 */
export function markAngleSphere(G, T, p) {
  const v0 = T ? T[0] : 1, v1 = T ? T[3] : 0, v2 = T ? T[6] : 0;
  if (G.chartId === STEREO_ID || G.chartId === PROJDISC_ID || G.chartId === LAMBERT_ID) {
    const w = G.chartId === LAMBERT_ID ? 2 * (1 + p[2]) : 1 + p[2];
    return Math.atan2(-(v1 * w - p[1] * v2), v0 * w - p[0] * v2);
  }
  if (G.chartId === LEE_ID || G.chartId === MERCATOR_ID) {
    const T = sheetOf(G.chartId), e = 1e-4, x = p[0] + e * v0, y = p[1] + e * v1, z = p[2] + e * v2, l = Math.hypot(x, y, z) || 1;
    const Z = T.fromBall(p, [0, 0]), N = sheetNear(G.chartId, Z, [x / l, y / l, z / l]);
    const du = N[0] - Z[0], dv = N[1] - Z[1];
    return du * du + dv * dv > 1e-20 ? Math.atan2(-dv, du) : 0;
  }
  if (G.chartId === PEIRCE_ID) {
    // Exact finite-difference conformal pushforward in Peirce Z-plane (smooth everywhere away from branch points)
    const eps = 1e-4;
    const Z0 = s2ToPeirce(p, [0, 0]);
    const px = p[0] + eps * v0, py = p[1] + eps * v1, pz = p[2] + eps * v2;
    const pl = Math.hypot(px, py, pz) || 1;
    const Z1 = peirceLiftNext(Z0, [px / pl, py / pl, pz / pl]);
    const du = Z1[0] - Z0[0], dv = Z1[1] - Z0[1];
    if (du * du + dv * dv > 1e-20) return Math.atan2(-dv, du);
    return 0;
  }
  return Math.atan2(-v1, v0);
}

const _liftZ0 = [0, 0];

/**
 * Unique continuous deck-group continuation in the Peirce plane: given lifted point Zprev = [u, v]
 * and the next point q on S^2, return the nearest deck-group preimage Znext of q to Zprev.
 */
export function peirceLiftNext(Zprev, q) {
  s2ToPeirce(q, _liftZ0);
  const u0 = _liftZ0[0], v0 = _liftZ0[1];
  const m0 = Math.round(Zprev[0] / PEIRCE_TILE);
  const n0 = Math.round(Zprev[1] / PEIRCE_TILE);
  let bestU = 0, bestV = 0, bestD = Infinity;
  for (let dm = -1; dm <= 1; dm++) {
    const m = m0 + dm;
    const mu = m * PEIRCE_TILE;
    for (let dn = -1; dn <= 1; dn++) {
      const n = n0 + dn;
      const even = ((m + n) & 1) === 0;
      const u = even ? mu + u0 : mu - u0;
      const v = even ? n * PEIRCE_TILE + v0 : n * PEIRCE_TILE - v0;
      const du = u - Zprev[0], dv = v - Zprev[1];
      const d = du * du + dv * dv;
      if (d < bestD) {
        bestD = d;
        bestU = u;
        bestV = v;
      }
    }
  }
  return [bestU, bestV];
}

/**
 * List of Peirce tile indices { m, n, even } whose 2K x 2K square intersects the canvas viewport (with margin).
 */
export function peirceVisibleTiles(G, padZ = 2.4 * PEIRCE_K) {
  const halfW = G.cx / G.S + padZ;
  const halfH = G.cy / G.S + padZ;
  const uMin = -halfW - G.ox, uMax = halfW - G.ox;
  const vMin = -halfH - G.oy, vMax = halfH - G.oy;
  const mMin = Math.floor((uMin - PEIRCE_K) / PEIRCE_TILE);
  const mMax = Math.ceil((uMax + PEIRCE_K) / PEIRCE_TILE);
  const nMin = Math.floor((vMin - PEIRCE_K) / PEIRCE_TILE);
  const nMax = Math.ceil((vMax + PEIRCE_K) / PEIRCE_TILE);
  const tiles = [];
  for (let m = mMin; m <= mMax; m++) {
    for (let n = nMin; n <= nMax; n++) {
      tiles.push({ m, n, even: ((m + n) & 1) === 0 });
    }
  }
  return tiles;
}

/**
 * Lift a 3D spherical polyline/polygon into continuous Peirce plane coordinates with adaptive subdivision
 * near the 4 equatorial branch points.
 *
 * Returns:
 *   {
 *     pts: [[u, v], ...],       // lifted Peirce Z-plane points
 *     s2: [[x, y, z], ...],     // matching unit S^2 points (for exact conformal scale along ribbons)
 *     kind: 'open' | 'closed' | 'wave' | 'strip',
 *     evenOnly: boolean,        // true when odd tiles map the shape onto itself (branch-point 2-lap or filled strip)
 *     period: [du, dv] | null,  // translation vector for periodic waves / filled strips
 *   }
 */
export function peirceLiftCurve(pts, closed = true, wantFill = false) {
  const n = pts ? pts.length : 0;
  if (n < 2) return null;

  // For closed loops, start at the vertex farthest from the 4 equatorial branch points for clean conditioning
  let start = 0;
  if (closed) {
    let bestScore = -1;
    for (let i = 0; i < n; i++) {
      const p = pts[i];
      const sc = (p[1] * p[1] + p[2] * p[2]) * (p[0] * p[0] + p[2] * p[2]);
      if (sc > bestScore) { bestScore = sc; start = i; }
    }
  }

  const outZ = [];
  const outP = [];
  const p0 = pts[start];
  const Z0 = s2ToPeirce(p0, [0, 0]);
  outZ.push(Z0);
  outP.push(p0);

  const MAX_STEP = 0.055 * PEIRCE_K;
  const MAX_STEP2 = MAX_STEP * MAX_STEP;
  const MAX_STEP_BP = 0.022 * PEIRCE_K;
  const MAX_STEP_BP2 = MAX_STEP_BP * MAX_STEP_BP;
  const bpMetric = (p) => (p[1] * p[1] + p[2] * p[2]) * (p[0] * p[0] + p[2] * p[2]);

  const pushSeg = (pa, Za, pb, depth) => {
    const Zb = peirceLiftNext(Za, pb);
    const du = Zb[0] - Za[0], dv = Zb[1] - Za[1];
    const nearBp = bpMetric(pa) < 0.09 || bpMetric(pb) < 0.09;
    const maxDepth = nearBp ? 6 : 4;
    const stepLim2 = nearBp ? MAX_STEP_BP2 : MAX_STEP2;
    if (depth < maxDepth && (du * du + dv * dv > stepLim2 || pa[0] * pb[0] + pa[1] * pb[1] + pa[2] * pb[2] < 0.96)) {
      const mx = pa[0] + pb[0], my = pa[1] + pb[1], mz = pa[2] + pb[2];
      const ml = Math.hypot(mx, my, mz);
      if (ml > 1e-9) {
        const pm = [mx / ml, my / ml, mz / ml];
        const Zm = pushSeg(pa, Za, pm, depth + 1);
        return pushSeg(pm, Zm, pb, depth + 1);
      }
    }
    outZ.push(Zb);
    outP.push(pb);
    return Zb;
  };

  let curP = p0, curZ = Z0;
  const count = closed ? n : n - 1;
  for (let i = 1; i <= count; i++) {
    const nextP = pts[(start + i) % n];
    curZ = pushSeg(curP, curZ, nextP, 0);
    curP = nextP;
  }

  if (!closed) {
    return { pts: outZ, s2: outP, kind: 'open', evenOnly: false, period: null };
  }

  const Zn = outZ[outZ.length - 1];
  const du = Zn[0] - Z0[0], dv = Zn[1] - Z0[1];

  // Case 1: Closed in 1 lap (0 branch points enclosed, or exact branch-through diamond)
  if (Math.hypot(du, dv) < 0.04 * PEIRCE_K) {
    outZ.pop();
    outP.pop();
    return { pts: outZ, s2: outP, kind: 'closed', evenOnly: false, period: null };
  }

  // Case 2: 1 branch point enclosed -> Zn is 180-deg image of Z0 around (ru*K, rv*K) with ru+rv odd
  const su = (Z0[0] + Zn[0]) / PEIRCE_TILE;
  const sv = (Z0[1] + Zn[1]) / PEIRCE_TILE;
  const ru = Math.round(su), rv = Math.round(sv);
  if (((ru + rv) & 1) !== 0 && Math.hypot(su - ru, sv - rv) < 0.06) {
    const cx2 = ru * PEIRCE_TILE, cy2 = rv * PEIRCE_TILE;
    const L = outZ.length - 1; // exclude Zn which is already start of lap 2
    for (let i = 1; i < L; i++) {
      outZ.push([cx2 - outZ[i][0], cy2 - outZ[i][1]]);
      outP.push(outP[i]);
    }
    return { pts: outZ, s2: outP, kind: 'closed', evenOnly: true, period: null };
  }

  // Case 3: Periodic wave (2 branch points enclosed -> shifts by translation period T = (2aK, 2bK), a+b even)
  const a = Math.round(du / PEIRCE_TILE), b = Math.round(dv / PEIRCE_TILE);
  const period = [a * PEIRCE_TILE, b * PEIRCE_TILE];
  if (!wantFill || (a === 0 && b === 0)) {
    return { pts: outZ, s2: outP, kind: 'wave', evenOnly: false, period };
  }

  // Filled polygon enclosing 2 branch points (e.g., hemisphere pebble on 22 / *22 / 33):
  // Pair the wave with its nearest odd-tile companion on the LEFT (interior) side of T to form a closed 1-period strip.
  let avgU = 0, avgV = 0;
  for (let i = 0; i < outZ.length; i++) { avgU += outZ[i][0]; avgV += outZ[i][1]; }
  avgU /= outZ.length; avgV /= outZ.length;
  const tx = period[0], ty = period[1];
  const tLen2 = tx * tx + ty * ty;
  const mBase = Math.round(avgU / PEIRCE_K), nBase = Math.round(avgV / PEIRCE_K);
  let bestPair = null, bestPerp = Infinity;
  for (let rm = mBase - 3; rm <= mBase + 3; rm++) {
    for (let rn = nBase - 3; rn <= nBase + 3; rn++) {
      if (((rm + rn) & 1) === 0) continue;
      const cmU = rm * PEIRCE_TILE - avgU, cmV = rn * PEIRCE_TILE - avgV;
      const cross = tx * (cmV - avgV) - ty * (cmU - avgU);
      if (cross > 1e-3 && cross < bestPerp) {
        bestPerp = cross;
        bestPair = [rm, rn];
      }
    }
  }
  if (!bestPair) {
    return { pts: outZ, s2: outP, kind: 'closed', evenOnly: false, period: null };
  }
  const [rm, rn] = bestPair;
  const cx2 = rm * PEIRCE_TILE, cy2 = rn * PEIRCE_TILE;
  // Shift companion by integer multiple k*T so comp[0] aligns right across from outZ[last]
  const c0u = cx2 - outZ[0][0], c0v = cy2 - outZ[0][1];
  const lastZ = outZ[outZ.length - 1];
  const proj = ((lastZ[0] - c0u) * tx + (lastZ[1] - c0v) * ty) / tLen2;
  const kShift = Math.round(proj);
  const offU = cx2 + kShift * tx, offV = cy2 + kShift * ty;
  const stripZ = outZ.slice();
  const stripP = outP.slice();
  for (let i = 0; i < outZ.length; i++) {
    stripZ.push([offU - outZ[i][0], offV - outZ[i][1]]);
    stripP.push(outP[i]);
  }
  return { pts: stripZ, s2: stripP, kind: 'strip', evenOnly: true, period };
}

/**
 * WebGL2 GLSL ES 3.00 implementation of exact inverse Peirce Quincuncial map `peirceToS2(vec2 Z)`
 * using the same theta series (zero loops, zero branches, full float32 precision across infinite pan).
 */
export const PEIRCE_GLSL = `
const float PEIRCE_K = 1.854074677301372;
const float PEIRCE_TILE = 3.708149354602744;
const float PEIRCE_PERIOD = 7.416298709205488;
const float PEIRCE_P2K = 0.8472130847939791;
const float PEIRCE_Q = 0.04321391826377225;
const float PEIRCE_Q2 = 0.0018674427317079888;
const float PEIRCE_Q4 = 3.487342356208924e-6;
const float PEIRCE_Q6 = 6.512412474814873e-9;
const float PEIRCE_Q14_2 = 0.9118906527810400;
const float PEIRCE_S2_4 = 1.1892071150027210;
const float PEIRCE_INV_S2_4 = 0.8408964152537145;

vec3 jacobiSCD(float t) {
  float tw = mod(t + PEIRCE_TILE, PEIRCE_PERIOD) - PEIRCE_TILE;
  float th = tw * PEIRCE_P2K;
  float s1 = sin(th), c1 = cos(th);
  float s2 = 2.0 * s1 * c1, c2 = 2.0 * c1 * c1 - 1.0;
  float s3 = s2 * c1 + c2 * s1, c3 = c2 * c1 - s2 * s1;
  float c4 = 2.0 * c2 * c2 - 1.0;
  float s5 = s3 * c2 + c3 * s2, c5 = c3 * c2 - s3 * s2;
  float th1 = PEIRCE_Q14_2 * (s1 - PEIRCE_Q2 * s3 + PEIRCE_Q6 * s5);
  float th2 = PEIRCE_Q14_2 * (c1 + PEIRCE_Q2 * c3 + PEIRCE_Q6 * c5);
  float th3 = 1.0 + 2.0 * (PEIRCE_Q * c2 + PEIRCE_Q4 * c4);
  float th4 = 1.0 + 2.0 * (-PEIRCE_Q * c2 + PEIRCE_Q4 * c4);
  float inv4 = 1.0 / th4;
  return vec3(PEIRCE_S2_4 * th1 * inv4, th2 * inv4, PEIRCE_INV_S2_4 * th3 * inv4);
}

vec3 peirceToS2(vec2 Z) {
  vec3 a = jacobiSCD(PEIRCE_K - Z.x);
  vec3 b = jacobiSCD(-Z.y);
  float A = a.y * b.y;
  float B = -a.x * a.z * b.x * b.z;
  float D0 = b.y * b.y + 0.5 * a.x * a.x * b.x * b.x;
  float denom = D0 * D0 + A * A + B * B;
  if (denom <= 1e-18) return vec3(0.0, 0.0, -1.0);
  float inv = 1.0 / denom;
  return normalize(vec3(2.0 * A * D0 * inv, 2.0 * B * D0 * inv, (D0 * D0 - A * A - B * B) * inv));
}
`;

export const PEIRCE_LUT_SIZE = 512;

export const PEIRCE_LUT_GLSL = `
vec3 peirceToS2Fast(vec2 Z, sampler2D lut, int useLut) {
  vec2 w = mod(Z + PEIRCE_TILE, PEIRCE_PERIOD) - PEIRCE_TILE;
  vec2 m0 = abs(mod(w, PEIRCE_TILE) - PEIRCE_K);
  vec2 m1 = abs(mod(w + PEIRCE_K, PEIRCE_TILE) - PEIRCE_K);
  float dCorner = min(max(m0.x, m1.y), max(m1.x, m0.y));
  if (useLut == 0 || dCorner < 0.035) return peirceToS2(Z);
  return normalize(textureLod(lut, w * (1.0 / PEIRCE_PERIOD) + 0.5, 0.0).xyz);
}
`;

const PEIRCE_LUT_VS = QUAD_VS;

const PEIRCE_LUT_FS = `#version 300 es
precision highp float;
precision highp int;
out vec4 o;
${PEIRCE_GLSL}
void main() {
  vec2 uv = gl_FragCoord.xy * ${(1 / PEIRCE_LUT_SIZE).toFixed(10)};
  vec2 Z = (uv - 0.5) * PEIRCE_PERIOD;
  vec3 p = peirceToS2(Z);
  float prod = max(1e-4, (p.y * p.y + p.z * p.z) * (p.x * p.x + p.z * p.z));
  float scale = 0.7071067811865475 * pow(prod, -0.25);
  o = vec4(p, scale);
}`;

// Lee's triangle has a table of its own, over one cell of its lattice: [0, 1] along the side, [0, 1] up a row.
const LEE_LUT_FS = `#version 300 es
precision highp float;
precision highp int;
out vec4 o;
${LEE_GLSL}
void main() {
  vec2 ab = gl_FragCoord.xy * ${(1 / PEIRCE_LUT_SIZE).toFixed(10)};
  o = vec4(leeToS2(vec2((ab.x + 0.5 * ab.y) * ${LEE_SIDE.toFixed(8)}, ab.y * ${(LEE_SIDE * Math.sqrt(3) / 2).toFixed(8)})), 1.0);
}`;

/** The two new sheets in a shader: a point of the plane of chart 5 (Lee's) or 6 (Mercator's) on the ball, and how far a
 *  unit of the plane reaches there. `Fast` reads Lee's from its table, and works it out beside a knot, where the table's
 *  straight steps are too coarse: for the many moments of a moving frame. */
export const SHEET_GLSL = LEE_GLSL + MERC_GLSL + SHEET_REACH_GLSL + `
vec3 sheetToS2(int chart, vec2 Z) { return chart == 5 ? leeToS2(Z) : mercToS2(Z); }
float sheetReach(int chart, vec3 p) { return chart == 5 ? leeReach(p) : mercReach(p); }
vec3 sheetToS2Fast(int chart, vec2 Z, sampler2D lut, int useLut) {
  if (chart != 5) return mercToS2(Z);
  if (useLut == 0) return leeToS2(Z);
  vec2 ab = vec2(0.0, Z.y * ${(2 / (Math.sqrt(3) * LEE_SIDE)).toFixed(10)});
  ab.x = Z.x * ${(1 / LEE_SIDE).toFixed(10)} - 0.5 * ab.y;
  vec2 k = fract(2.0 * ab + vec2(0.0, 0.5)) - 0.5;
  if (k.x * k.x + k.x * k.y + k.y * k.y < 0.0004) return leeToS2(Z);
  return normalize(textureLod(lut, ab, 0.0).xyz);
}
`;

/** A point of any sheet's plane on the ball, in a shader that has PEIRCE_GLSL, PEIRCE_LUT_GLSL and SHEET_GLSL before it:
 *  Peirce's square (2), Lee's triangle (5) or Mercator's strip (6). `onSheet`: whether a chart is one of the three. */
export const SHEET_AT_GLSL = SHEET_GLSL + `
bool onSheet(int chart) { return chart == 2 || chart >= 5; }
vec3 sheetAt(int chart, vec2 Z, sampler2D lut, int useLut) {
  return chart == 2 ? peirceToS2Fast(Z, lut, useLut) : sheetToS2Fast(chart, Z, lut, useLut);
}
`;

/**
 * The other way, in a shader that has PEIRCE_GLSL and COMPLEX_GLSL before it: one of the places of the point p of the ball on Peirce's square
 * (sphere-sheet.js has how, at Lee's). From the pole in the middle of a tile by the fourth power of the disc's own coordinate, or from the
 * nearest knot by the square of the coordinate there, whichever is the smaller: 0.21 at the most.
 */
const PEIRCE_FROM_GLSL = `${rowGLSL('peirceRow', 4, 6)}
vec2 peirceFrom(vec3 p) {
  vec3 a = abs(p);
  bool over = a.y > a.x;       // (the map is its own mirror image over the diagonal)
  if (over) a.xy = a.yx;
  vec2 w = a.xy / (1.0 + a.z), s = vec2(a.z, -a.y) / (1.0 + a.x), w2 = cmul(w, w), byPole = cmul(w2, w2), byKnot = -cmul(s, s);
  vec2 Z = dot(byPole, byPole) < dot(byKnot, byKnot) ? 1.414213562 * cmul(w, peirceRow(byPole)) : vec2(PEIRCE_K, 0.0) - 2.0 * cmul(croot(s), peirceRow(byKnot));
  if (over) Z = Z.yx;
  if (p.z < 0.0) Z = PEIRCE_K - Z.yx;
  return vec2(p.x < 0.0 ? -Z.x : Z.x, p.y < 0.0 ? -Z.y : Z.y);
}`;
/** The same of any sheet, in a shader that has PEIRCE_GLSL before it: `sheetFrom`, one of the point's places, and `sheetNear`, the one of all of them (Z is one) that is nearest to a place. */
export const SHEET_FROM_GLSL = COMPLEX_GLSL + PEIRCE_FROM_GLSL + LEE_FROM_GLSL + MERC_FROM_GLSL + `
vec2 sheetFrom(int chart, vec3 p) { return chart == 2 ? peirceFrom(p) : chart == 5 ? leeFrom(p) : mercFrom(p); }
// (the sheet's own period that is nearest to d)
vec2 sheetLap(int chart, vec2 d) {
  if (chart == 6) return vec2(6.28318531 * floor(d.x / 6.28318531 + 0.5), 0.0);
  if (chart == 2) { vec2 n = floor(vec2(d.x + d.y, d.x - d.y) / PEIRCE_PERIOD + 0.5); return PEIRCE_TILE * vec2(n.x + n.y, n.x - n.y); }
  float j = floor(d.y * ${(1 / LEE.at(0, 1)[1]).toFixed(10)} + 0.5), i = floor(d.x * ${(1 / LEE_SIDE).toFixed(10)} - 0.5 * j + 0.5);
  return vec2((i + 0.5 * j) * ${LEE_SIDE.toFixed(8)}, j * ${LEE.at(0, 1)[1].toFixed(8)});
}
vec2 sheetNear(int chart, vec2 Z, vec2 to) {
  Z += sheetLap(chart, to - Z);
  if (chart == 6) return Z;
  vec2 other = vec2(chart == 2 ? PEIRCE_TILE : ${LEE.half[0].toFixed(8)}, 0.0) - Z;
  other += sheetLap(chart, to - other);
  return dot(Z - to, Z - to) <= dot(other - to, other - to) ? Z : other;
}
`;

const peirceLutCache = new WeakMap(), leeLutCache = new WeakMap();

/** The table a sheet's shader reads: Peirce's or Lee's, as createPeirceLut gives it; null for a sheet that needs none.
 *  `made`: the program that draws it, where it was compiled ahead (LUT_SPECS). */
export const createSheetLut = (gl, chartId, emptyVao = null, made = null) => (
  chartId === PEIRCE_ID ? createPeirceLut(gl, emptyVao, peirceLutCache, PEIRCE_LUT_FS, made) : chartId === LEE_ID ? createPeirceLut(gl, emptyVao, leeLutCache, LEE_LUT_FS, made) : null
);
export const LUT_SPECS = { [PEIRCE_ID]: [PEIRCE_LUT_VS, PEIRCE_LUT_FS], [LEE_ID]: [PEIRCE_LUT_VS, LEE_LUT_FS] };

/**
 * Bake and cache a 512x512 RGBA16F periodic GL_REPEAT lookup texture for inverse Peirce Quincuncial projection
 * once per WebGL2 context. Returns `{ tex, useLut: () => 0 | 1, dispose }` or `null` if float RT is unsupported.
 * `made`: its program, where the caller has it; it is the table's from then on, to be deleted with it.
 */
export function createPeirceLut(gl, emptyVao = null, lutCache = peirceLutCache, lutFs = PEIRCE_LUT_FS, made = null) {
  if (!gl) return null;

  const makeHandle = (entry) => {
    entry.refs++;
    let disposed = false;
    return {
      tex: entry.tex,
      useLut: () => (flag('peirce.lut') ? 1 : 0),
      dispose() {
        if (disposed) return;
        disposed = true;
        entry.refs--;
        if (entry.refs <= 0) {
          if (lutCache.get(gl) === entry) lutCache.delete(gl);
          gl.deleteTexture(entry.tex);
          gl.deleteProgram(entry.prog);
        }
      },
    };
  };

  /** (no table: and the program that was handed over for it goes) */
  const none = () => { if (made) gl.deleteProgram(made); return null; };
  const cached = lutCache.get(gl);
  if (cached) { none(); return makeHandle(cached); }

  const hasExtFn = typeof gl.getExtension === 'function';
  const extFloat = hasExtFn ? gl.getExtension('EXT_color_buffer_float') : true;
  const extHalf = hasExtFn ? gl.getExtension('EXT_color_buffer_half_float') : true;
  const extFloatLinear = hasExtFn ? gl.getExtension('OES_texture_float_linear') : true;
  if (hasExtFn && !extFloat && !extHalf) return none();

  const tex = gl.createTexture();
  if (!tex) return none();
  if (typeof gl.activeTexture === 'function') gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, tex);
  const wrapRepeat = gl.REPEAT || 0x2901;
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrapRepeat);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrapRepeat);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

  const fbo = gl.createFramebuffer();
  if (!fbo) {
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.deleteTexture(tex);
    return none();
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);

  let ok = false;
  if (gl.RGBA16F && gl.HALF_FLOAT) {
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, PEIRCE_LUT_SIZE, PEIRCE_LUT_SIZE, 0, gl.RGBA, gl.HALF_FLOAT, null);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    // (where its program was made ahead the page does not ask: such a picture is one that a card with the extension draws into, and the answer comes when it is through with all it has)
    ok = !!made || isTargetWhole(gl);
  }
  if (!ok && extFloat && extFloatLinear && gl.RGBA32F && gl.FLOAT) {
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, PEIRCE_LUT_SIZE, PEIRCE_LUT_SIZE, 0, gl.RGBA, gl.FLOAT, null);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    ok = isTargetWhole(gl);
  }
  if (!ok) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.deleteFramebuffer(fbo);
    gl.deleteTexture(tex);
    return none();
  }

  let prog = null;
  try {
    prog = made || linkProgram(gl, PEIRCE_LUT_VS, lutFs, 'peirce LUT');

    gl.viewport(0, 0, PEIRCE_LUT_SIZE, PEIRCE_LUT_SIZE);
    gl.disable(gl.SCISSOR_TEST);
    gl.disable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.useProgram(prog);
    const tmpVao = !emptyVao && typeof gl.createVertexArray === 'function' ? gl.createVertexArray() : null;
    const vao = emptyVao || tmpVao;
    if (vao) gl.bindVertexArray(vao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (vao) gl.bindVertexArray(null);
    if (tmpVao && typeof gl.deleteVertexArray === 'function') gl.deleteVertexArray(tmpVao);
  } catch {
    gl.useProgram(null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindTexture(gl.TEXTURE_2D, null);
    if (prog) gl.deleteProgram(prog);
    gl.deleteFramebuffer(fbo);
    gl.deleteTexture(tex);
    return null;
  }

  gl.useProgram(null);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.bindTexture(gl.TEXTURE_2D, null);
  gl.deleteFramebuffer(fbo);

  // (the program goes with the table, not now: Chrome goes on asking how the linking of a program went for some frames after it is
  // drawn with, and of one that is gone it got GL_INVALID_VALUE, a dozen times over, which the page's meter then told as a fault of
  // the picture, `gl-error`; Sun 13 Dec 2026)
  const entry = { tex, prog, refs: 0 };
  lutCache.set(gl, entry);
  // (it goes with its context, whoever still holds it: the same `gl` comes back and has none. The Jets in Peirce's square and in Lee's triangle were black from then on, until Mon 28 Dec 2026)
  gl.canvas?.addEventListener?.('webglcontextlost', () => { if (lutCache.get(gl) === entry) lutCache.delete(gl); }, { once: true });
  return makeHandle(entry);
}
