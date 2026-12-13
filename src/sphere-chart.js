// sphere-chart.js — Spherical chart projections: 3D Globe (orthographic), Stereographic, Peirce Quincuncial,
// Projective disc (centrosymmetric orbifolds), and Equal-area disc (Lambert azimuthal, non-centrosymmetric orbifolds).
// Coordinates:

import { defineFlag, flag } from './flags.js';
import { QUAD_VS, linkProgram } from './gl-utils.js';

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

export const SPHERE_CENTRO_CHARTS = ['globe', 'stereo', 'peirce', 'projdisc'];
export const SPHERE_NONCENTRO_CHARTS = ['globe', 'stereo', 'peirce', 'lambert'];
export const SPHERE_CHARTS = ['globe', 'stereo', 'peirce', 'projdisc', 'lambert'];

export const SPHERE_CHART_IDS = {
  globe: 0,
  stereo: 1,
  peirce: 2,
  projdisc: 3,
  lambert: 4,
};

const SPHERE_CHART_BY_ID = ['globe', 'stereo', 'peirce', 'projdisc', 'lambert'];

// (a view's name has a capital for its first letter and for a person's name, and no other: in chart.js and
// euclid-chart.js as here. test/views-note.test.js)
export const SPHERE_CHART_NAMES = {
  globe: '3D globe',
  stereo: 'Stereographic',
  peirce: 'Peirce quincuncial',
  projdisc: 'Projective disc',
  lambert: 'Equal-area disc',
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

export function defaultSphereChart() {
  return 'globe';
}

export function isSphereDiscChart(chart) {
  return chart === 'globe' || chart === 'projdisc' || chart === 'lambert';
}

export function normSphereChart(chart, subtype = null) {
  let c = null;
  if (typeof chart === 'number' && Number.isInteger(chart) && chart >= 0 && chart < SPHERE_CHART_BY_ID.length) {
    c = SPHERE_CHART_BY_ID[chart];
  } else if (typeof chart === 'string') {
    const s = chart.trim().toLowerCase();
    if (Object.prototype.hasOwnProperty.call(SPHERE_CHART_IDS, s)) c = s;
  }
  const allowed = subtype === 'centro' || subtype === 'noncentro' ? sphereChartsFor(subtype) : SPHERE_CHARTS;
  return c && allowed.includes(c) ? c : 'globe';
}

/**
 * Parse `chart=...` for a spherical orbifold from URL search/hash text, validating against `subtype`, defaulting to `'globe'`.
 */
export function sphereChartOf(text, subtype = null) {
  const raw = String(text || '').trim();
  if (!raw) return 'globe';
  const parts = raw.includes('?') || raw.includes('#') ? raw.split(/[?#]/).slice(1) : [raw];
  for (let i = parts.length - 1; i >= 0; i--) {
    if (!parts[i]) continue;
    let q;
    try { q = new URLSearchParams(parts[i]); } catch { continue; }
    const v = (q.get('chart') || '').toLowerCase();
    if (v) return normSphereChart(v, subtype);
  }
  return 'globe';
}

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

/**
 * Screen geometry and projection parameters for a spherical chart on a W x H CSS-pixel canvas.
 */
export function sphereChartGeom(chart, W, H, peircePan = null, zoom = 1) {
  const c = normSphereChart(chart);
  const chartId = SPHERE_CHART_IDS[c];
  const cx = W / 2;
  const cy = H / 2;
  const z = Number.isFinite(zoom) && zoom > 0 ? zoom : 1;
  const RpxBase = Math.max(10, (0.94 * Math.min(W, H)) / 2);
  const Rpx = RpxBase * z;
  let S, originScale, rVis = 1, zCut = 0;
  if (chartId === 1) {
    S = Math.max(10, 0.65 * Rpx);
    originScale = S / 2;
    const pad = 48;
    rVis = Math.hypot(cx + pad, cy + pad) / S;
    const r2 = rVis * rVis;
    zCut = (1 - r2) / (1 + r2);
  } else if (chartId === 2) {
    // One 2K x 2K whole-sphere tile fills 78% of min(W, H) at zoom = 1, revealing seamless neighboring tiles around all 4 edges.
    S = Math.max(10, ((0.39 * Math.min(W, H)) / PEIRCE_K) * z);
    originScale = S / SQRT2;
  } else if (chartId === 3) {
    S = Rpx;
    originScale = Rpx * 0.5;
    rVis = 1;
    zCut = 0;
  } else if (chartId === 4) {
    S = Rpx;
    originScale = Rpx * 0.5;
    rVis = 1;
    zCut = -0.995;
  } else {
    S = Rpx;
    originScale = Rpx;
  }
  const ox = peircePan && Number.isFinite(peircePan[0]) ? peircePan[0] : 0;
  const oy = peircePan && Number.isFinite(peircePan[1]) ? peircePan[1] : 0;
  return { chart: c, chartId, W, H, cx, cy, Rpx, RpxBase, zoom: z, S, scale: S, originScale, rVis, zCut, ox, oy };
}

/**
 * Local screen scale (CSS px per spherical radian) at unit sphere point p.
 */
export function sphereScaleAt(G, p) {
  if (G.chartId === 1) {
    return G.S / Math.max(1e-4, 1 + p[2]);
  }
  if (G.chartId === 2) {
    return G.S * peirceConformalScale(p);
  }
  if (G.chartId === 3) {
    return G.Rpx / Math.max(1e-4, 1 + Math.max(0, p[2]));
  }
  if (G.chartId === 4) {
    return G.Rpx * 0.5;
  }
  return G.Rpx;
}

const _pqBuf = [0, 0];

/**
 * Project a unit vector p on S^2 into [sx, sy, k] (CSS pixels + local scale).
 * For Peirce Quincuncial this projects into the base tile (0, 0) shifted by G.ox, G.oy.
 */
export function projectSphereInto(G, p, out) {
  if (G.chartId === 1) {
    const den = Math.max(1e-6, 1 + p[2]);
    const k = G.S / den;
    out[0] = G.cx + k * p[0];
    out[1] = G.cy - k * p[1];
    out[2] = k;
    return out;
  }
  if (G.chartId === 2) {
    s2ToPeirce(p, _pqBuf);
    out[0] = G.cx + G.S * (_pqBuf[0] + G.ox);
    out[1] = G.cy - G.S * (_pqBuf[1] + G.oy);
    out[2] = G.S * peirceConformalScale(p);
    return out;
  }
  if (G.chartId === 3) {
    const den = Math.max(1e-6, 1 + p[2]);
    const k = G.Rpx / den;
    out[0] = G.cx + k * p[0];
    out[1] = G.cy - k * p[1];
    out[2] = k;
    return out;
  }
  if (G.chartId === 4) {
    const den = Math.sqrt(Math.max(1e-12, 2 * (1 + p[2])));
    const k = G.Rpx / den;
    out[0] = G.cx + k * p[0];
    out[1] = G.cy - k * p[1];
    out[2] = G.Rpx * 0.5;
    return out;
  }
  out[0] = G.cx + G.Rpx * p[0];
  out[1] = G.cy - G.Rpx * p[1];
  out[2] = G.Rpx;
  return out;
}

export function projectSphere(G, p) {
  return projectSphereInto(G, p, [0, 0, 0]);
}

/**
 * Unproject CSS pixel coordinates (x, y) back to { z, p, pq? } on S^2, or null outside the unit disc charts.
 */
export function unprojectSphere(G, x, y) {
  if (G.chartId === 1) {
    const u = (x - G.cx) / G.S;
    const v = -(y - G.cy) / G.S;
    const r2 = u * u + v * v;
    const inv = 1 / (1 + r2);
    return { z: [u, v], p: [2 * u * inv, 2 * v * inv, (1 - r2) * inv] };
  }
  if (G.chartId === 2) {
    const ux = (x - G.cx) / G.S;
    const vy = -(y - G.cy) / G.S;
    const p = peirceToS2(ux - G.ox, vy - G.oy);
    return { z: [ux - G.ox, vy - G.oy], pq: [ux, vy], p };
  }
  if (G.chartId === 3) {
    const u = (x - G.cx) / G.Rpx;
    const v = -(y - G.cy) / G.Rpx;
    const r2 = u * u + v * v;
    if (r2 > 1) return null;
    const inv = 1 / (1 + r2);
    return { z: [u, v], p: [2 * u * inv, 2 * v * inv, (1 - r2) * inv] };
  }
  if (G.chartId === 4) {
    const u = (x - G.cx) / G.Rpx;
    const v = -(y - G.cy) / G.Rpx;
    const r2 = u * u + v * v;
    if (r2 > 1) return null;
    const s = 2 * Math.sqrt(Math.max(0, 1 - r2));
    return { z: [u, v], p: [s * u, s * v, 1 - 2 * r2] };
  }
  const u = (x - G.cx) / G.Rpx;
  const v = -(y - G.cy) / G.Rpx;
  const r2 = u * u + v * v;
  if (r2 > 1) return null;
  return { z: [u, v], p: [u, v, Math.sqrt(Math.max(0, 1 - r2))] };
}

/**
 * Screen heading angle (radians, y down) of the crystallographic mark's local x-axis (first column of T) at p.
 * For Peirce Quincuncial this gives the angle on an even tile (odd tiles rotate by +Math.PI).
 */
export function markAngleSphere(G, T, p) {
  const v0 = T ? T[0] : 1, v1 = T ? T[3] : 0, v2 = T ? T[6] : 0;
  if (G.chartId === 1 || G.chartId === 3) {
    const w = 1 + p[2];
    return Math.atan2(-(v1 * w - p[1] * v2), v0 * w - p[0] * v2);
  }
  if (G.chartId === 4) {
    const w = 2 * (1 + p[2]);
    return Math.atan2(-(v1 * w - p[1] * v2), v0 * w - p[0] * v2);
  }
  if (G.chartId === 2) {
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

const peirceLutCache = new WeakMap();

/**
 * Bake and cache a 512x512 RGBA16F periodic GL_REPEAT lookup texture for inverse Peirce Quincuncial projection
 * once per WebGL2 context. Returns `{ tex, useLut: () => 0 | 1, dispose }` or `null` if float RT is unsupported.
 */
export function createPeirceLut(gl, emptyVao = null) {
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
          if (peirceLutCache.get(gl) === entry) peirceLutCache.delete(gl);
          gl.deleteTexture(entry.tex);
        }
      },
    };
  };

  const cached = peirceLutCache.get(gl);
  if (cached) return makeHandle(cached);

  const hasExtFn = typeof gl.getExtension === 'function';
  const extFloat = hasExtFn ? gl.getExtension('EXT_color_buffer_float') : true;
  const extHalf = hasExtFn ? gl.getExtension('EXT_color_buffer_half_float') : true;
  const extFloatLinear = hasExtFn ? gl.getExtension('OES_texture_float_linear') : true;
  if (hasExtFn && !extFloat && !extHalf) return null;

  const tex = gl.createTexture();
  if (!tex) return null;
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
    return null;
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);

  let ok = false;
  if (gl.RGBA16F && gl.HALF_FLOAT) {
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, PEIRCE_LUT_SIZE, PEIRCE_LUT_SIZE, 0, gl.RGBA, gl.HALF_FLOAT, null);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
  }
  if (!ok && extFloat && extFloatLinear && gl.RGBA32F && gl.FLOAT) {
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, PEIRCE_LUT_SIZE, PEIRCE_LUT_SIZE, 0, gl.RGBA, gl.FLOAT, null);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
  }
  if (!ok) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.deleteFramebuffer(fbo);
    gl.deleteTexture(tex);
    return null;
  }

  let prog = null;
  try {
    prog = linkProgram(gl, PEIRCE_LUT_VS, PEIRCE_LUT_FS, 'peirce LUT');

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
  gl.deleteProgram(prog);
  gl.deleteFramebuffer(fbo);

  const entry = { tex, refs: 0 };
  peirceLutCache.set(gl, entry);
  return makeHandle(entry);
}
