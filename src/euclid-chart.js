// euclid-chart.js — Euclidean & Rosette chart projections (flat plane/strip, projective disc, Riemann sphere,
// conformal ring for friezes, and log-polar strip for rosettes).
// Pure ES module with zero DOM dependencies.

export const EUCLID_WALLPAPER_CHARTS = ['plane', 'proj', 'riemann'];
// Friezes open in their flat strip, with the conformal ring as the second view: his note of Fri 11 Dec 2026, 11:41,
// "for the frieze patterns, make the flat strip the default view". (From Sun 6 Dec, at his word of that day, the
// ring was the first: "make this original circular one the default, and the strip should be the second view".)
export const EUCLID_FRIEZE_CHARTS = ['plane', 'ring'];
export const EUCLID_ROSETTE_CHARTS = ['plane', 'logpolar', 'riemann'];
export const EUCLID_CHARTS = ['plane', 'proj', 'riemann', 'ring', 'logpolar'];

export const EUCLID_CHART_IDS = {
  plane: 0,
  proj: 1,
  riemann: 2,
  ring: 3,
  logpolar: 4,
};

const CHART_BY_ID = ['plane', 'proj', 'riemann', 'ring', 'logpolar'];

export const EUCLID_RING_COPIES = 8;
export const RING_KAPPA = (EUCLID_RING_COPIES * 2) / (2 * Math.PI); // 8 / Math.PI

export const LP_PAN_Y_MIN = -2.2;
export const LP_PAN_Y_MAX = 1.4;

const ZOOM_MIN = 0.35;
const ZOOM_MAX = 8.0;
const DEG = Math.PI / 180;

const clampZoom = (z) => (Number.isFinite(z) && z > 0 ? Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, z)) : 1);

/**
 * Clamp log-polar vertical pan offset (log-radius units) to [LP_PAN_Y_MIN, LP_PAN_Y_MAX].
 */
export function clampLpPanY(y) {
  return Number.isFinite(y) ? Math.max(LP_PAN_Y_MIN, Math.min(LP_PAN_Y_MAX, y)) : 0;
}

/**
 * Classify a model into its Euclidean chart subtype: 'rosette' | 'frieze' | 'wallpaper' | null.
 */
export function euclidSubtype(model) {
  if (model?.st?.rosette) return 'rosette';
  if (model?.st?.frieze) return 'frieze';
  if (model?.kind === 'E') return 'wallpaper';
  return null;
}

/**
 * Return the ordered chart list for a Euclidean subtype ('wallpaper', 'frieze', or 'rosette').
 */
export function euclidChartsFor(subtype) {
  if (subtype === 'rosette') return EUCLID_ROSETTE_CHARTS;
  if (subtype === 'frieze') return EUCLID_FRIEZE_CHARTS;
  return EUCLID_WALLPAPER_CHARTS;
}

/**
 * The chart a surface of `subtype` opens in, where nothing else is asked: the first of its list (the flat plane; of
 * a frieze, its flat strip). An address names a chart only where it is another.
 */
export function defaultEuclidChart(subtype = 'wallpaper') {
  return euclidChartsFor(subtype)[0];
}

/**
 * Normalize a chart name or numeric id (0..4) against the charts allowed for `subtype`, defaulting to the subtype's
 * own first chart (defaultEuclidChart).
 */
export function normEuclidChart(chart, subtype = 'wallpaper') {
  const allowed = euclidChartsFor(subtype);
  let c = null;
  if (typeof chart === 'number' && Number.isInteger(chart) && chart >= 0 && chart < CHART_BY_ID.length) {
    c = CHART_BY_ID[chart];
  } else if (typeof chart === 'string') {
    const s = chart.trim().toLowerCase();
    if (Object.prototype.hasOwnProperty.call(EUCLID_CHART_IDS, s)) c = s;
  }
  return c && allowed.includes(c) ? c : allowed[0];
}

/**
 * Cycle to the next chart in the ordered list for `subtype`.
 */
export function nextEuclidChart(chart, subtype = 'wallpaper') {
  const allowed = euclidChartsFor(subtype);
  const cur = normEuclidChart(chart, subtype);
  return allowed[(allowed.indexOf(cur) + 1) % allowed.length];
}

/**
 * Parse `chart=...` from URL search/hash text, validating against `euclidChartsFor(subtype)`, defaulting to the
 * subtype's own first chart (defaultEuclidChart).
 */
export function euclidChartOf(text, subtype = 'wallpaper') {
  const raw = String(text || '').trim();
  const allowed = euclidChartsFor(subtype);
  if (!raw) return allowed[0];
  const parts = raw.includes('?') || raw.includes('#') ? raw.split(/[?#]/).slice(1) : [raw];
  for (let i = parts.length - 1; i >= 0; i--) {
    if (!parts[i]) continue;
    let q;
    try { q = new URLSearchParams(parts[i]); } catch { continue; }
    const v = (q.get('chart') || '').trim().toLowerCase();
    if (allowed.includes(v)) return v;
  }
  return allowed[0];
}

/**
 * Display name for a Euclidean chart given `subtype`.
 */
export function euclidChartName(chart, subtype = 'wallpaper') {
  const c = normEuclidChart(chart, subtype);
  if (c === 'plane') return subtype === 'frieze' ? 'Flat strip' : 'Flat plane';
  if (c === 'proj') return 'Projective disc';
  if (c === 'riemann') return 'Riemann sphere';
  if (c === 'ring') return 'Conformal ring';
  return 'Log-polar strip';
}

/**
 * The same name in the middle of a sentence (as CHART_NEXT and SPHERE_CHART_NEXT, page-views.js).
 */
export function euclidChartNext(chart, subtype = 'wallpaper') {
  const c = normEuclidChart(chart, subtype);
  if (c === 'plane') return subtype === 'frieze' ? 'flat strip' : 'flat plane';
  if (c === 'proj') return 'projective disc';
  if (c === 'riemann') return 'Riemann sphere';
  if (c === 'ring') return 'conformal ring';
  return 'log-polar strip';
}

// ---- SO(3) helpers for Riemann sphere view ----

const I3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];

const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross3 = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];

function norm3(v) {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}

function mul3(A, B) {
  return [
    A[0] * B[0] + A[1] * B[3] + A[2] * B[6],
    A[0] * B[1] + A[1] * B[4] + A[2] * B[7],
    A[0] * B[2] + A[1] * B[5] + A[2] * B[8],
    A[3] * B[0] + A[4] * B[3] + A[5] * B[6],
    A[3] * B[1] + A[4] * B[4] + A[5] * B[7],
    A[3] * B[2] + A[4] * B[5] + A[5] * B[8],
    A[6] * B[0] + A[7] * B[3] + A[8] * B[6],
    A[6] * B[1] + A[7] * B[4] + A[8] * B[7],
    A[6] * B[2] + A[7] * B[5] + A[8] * B[8],
  ];
}

function fixSO3(M) {
  if (!Array.isArray(M) || M.length !== 9 || !M.every(Number.isFinite)) return I3.slice();
  const l2 = Math.hypot(M[2], M[5], M[8]);
  const c2 = l2 > 1e-12 ? [M[2] / l2, M[5] / l2, M[8] / l2] : [0, 0, 1];
  let c0 = [M[0], M[3], M[6]];
  const d02 = dot3(c0, c2);
  c0 = [c0[0] - d02 * c2[0], c0[1] - d02 * c2[1], c0[2] - d02 * c2[2]];
  let l0 = Math.hypot(c0[0], c0[1], c0[2]);
  if (!(l0 > 1e-12)) {
    const ref = Math.abs(c2[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
    c0 = cross3(ref, c2);
    l0 = Math.hypot(c0[0], c0[1], c0[2]) || 1;
  }
  c0 = [c0[0] / l0, c0[1] / l0, c0[2] / l0];
  const c1 = cross3(c2, c0);
  return [c0[0], c1[0], c2[0], c0[1], c1[1], c2[1], c0[2], c1[2], c2[2]];
}

function rodrigues(kx, ky, kz, ang) {
  const c = Math.cos(ang);
  const s = Math.sin(ang);
  const t = 1 - c;
  return [
    c + kx * kx * t,      kx * ky * t - kz * s, kx * kz * t + ky * s,
    ky * kx * t + kz * s, c + ky * ky * t,      ky * kz * t - kx * s,
    kz * kx * t - ky * s, kz * ky * t + kx * s, c + kz * kz * t,
  ];
}

function liftToS2(v) {
  if (!v || v.length < 2 || !Number.isFinite(v[0]) || !Number.isFinite(v[1])) return null;
  if (v.length >= 3 && Number.isFinite(v[2])) {
    const l = Math.hypot(v[0], v[1], v[2]);
    return l > 1e-12 ? [v[0] / l, v[1] / l, v[2] / l] : null;
  }
  const r2 = v[0] * v[0] + v[1] * v[1];
  if (r2 >= 1) {
    const r = Math.sqrt(r2) || 1;
    return [v[0] / r, v[1] / r, 0];
  }
  return [v[0], v[1], Math.sqrt(1 - r2)];
}

/**
 * Default SO(3) view rotation for the Riemann sphere chart, matching sphere.js rotX(-a) convention:
 * tilts the stereographic North Pole (0, 0, 1) toward +y and +z by subtype-specific angle.
 */
export function defaultRiemannView(subtype = 'wallpaper') {
  const deg = subtype === 'rosette' ? 22 : subtype === 'frieze' ? 35 : 32;
  const a = deg * DEG;
  const c = Math.cos(a);
  const s = Math.sin(a);
  return [1, 0, 0, 0, c, s, 0, -s, c];
}

/**
 * Apply an SO(3) trackball rotation carrying unit vector `fromS2` to `toS2` in view space (left-multiplies R).
 */
export function stepRiemannView(R, fromS2, toS2) {
  const base = fixSO3(R);
  const a = liftToS2(fromS2);
  const b = liftToS2(toS2);
  if (!a || !b) return base;
  const k = cross3(a, b);
  const kl = Math.hypot(k[0], k[1], k[2]);
  const d = Math.max(-1, Math.min(1, dot3(a, b)));
  const ang = Math.atan2(kl, d);
  if (!(ang > 1e-12)) return base;
  let rot;
  if (kl > 1e-12) {
    rot = rodrigues(k[0] / kl, k[1] / kl, k[2] / kl, ang);
  } else {
    const ref = Math.abs(a[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
    const ax = norm3(cross3(a, ref));
    rot = rodrigues(ax[0], ax[1], ax[2], Math.PI);
  }
  return fixSO3(mul3(rot, base));
}

/**
 * Apply an SO(3) rotation around the view Z-axis by `angle` radians (left-multiplies R).
 */
export function spinRiemannView(R, angle) {
  const base = fixSO3(R);
  if (!Number.isFinite(angle) || angle === 0) return base;
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const rz = [c, -s, 0, s, c, 0, 0, 0, 1];
  return fixSO3(mul3(rz, base));
}

// ---- Chart geometry & projections ----

/**
 * Screen geometry and projection parameters for a Euclidean or rosette chart on a W x H CSS-pixel canvas.
 */
export function euclidChartGeom(chart, W, H, opts = {}) {
  const o = opts || {};
  const subtype = o.subtype === 'rosette' || o.subtype === 'frieze' ? o.subtype : 'wallpaper';
  const c = normEuclidChart(chart, subtype);
  const chartId = EUCLID_CHART_IDS[c];
  const cx = W / 2;
  const cy = H / 2;
  const RpxBase = Math.max(10, 0.47 * Math.min(W, H));
  const z = clampZoom(o.zoom);
  const Rpx = RpxBase * z;
  const cs = Number.isFinite(o.cellScale) && o.cellScale > 0 ? Math.max(0.25, Math.min(1, o.cellScale)) : 1;
  const scaleE = Number.isFinite(o.scaleE) && o.scaleE > 0 ? o.scaleE : (RpxBase / 2.35) * cs * z;

  const projR = 2.6 / cs;
  const stereoR = subtype === 'rosette' ? 1.65 : subtype === 'frieze' ? 1.8 : 2.1 / cs;
  const riemannView = o.riemannView && Array.isArray(o.riemannView) && o.riemannView.length === 9
    ? fixSO3(o.riemannView)
    : defaultRiemannView(subtype);
  const ringKappa = RING_KAPPA;
  const ringMid = 0.54 * Rpx;
  const lpScaleBase = Math.max(W / (2 * Math.PI), H / 4.4);
  const lpScale = lpScaleBase * z;
  const lpLogR0 = Math.log(3.35) - H / (2 * lpScaleBase);
  const lpPanY = clampLpPanY(o.lpPanY ?? 0);
  const lpLogCenter = lpLogR0 + lpPanY;

  let originScale;
  if (chartId === 0) originScale = scaleE;
  else if (chartId === 1) originScale = Rpx / projR;
  else if (chartId === 2) originScale = Rpx;
  else if (chartId === 3) originScale = ringMid;
  else originScale = lpScale;

  return {
    chart: c,
    chartId,
    subtype,
    W,
    H,
    cx,
    cy,
    RpxBase,
    Rpx,
    zoom: z,
    cellScale: cs,
    scaleE,
    originScale,
    projR,
    stereoR,
    riemannView,
    ringKappa,
    ringMid,
    lpScaleBase,
    lpScale,
    lpLogR0,
    lpPanY,
    lpLogCenter,
  };
}

/**
 * Project a world point p = [x, y, 1] (or [x, y]) into existing [sx, sy, k] array `out`.
 * `thetaShift` is an optional branch shift in radians for the log-polar strip.
 */
export function projectEuclidInto(G, p, out, thetaShift = 0) {
  const px = p[0];
  const py = p[1];
  const id = G.chartId;

  if (id === 0) {
    out[0] = G.cx + G.scaleE * px;
    out[1] = G.cy - G.scaleE * py;
    out[2] = G.scaleE;
    return out;
  }

  if (id === 1) {
    const ax = px / G.projR;
    const ay = py / G.projR;
    const invD = 1 / Math.sqrt(1 + ax * ax + ay * ay);
    out[0] = G.cx + G.Rpx * ax * invD;
    out[1] = G.cy - G.Rpx * ay * invD;
    out[2] = (G.Rpx / G.projR) * invD * invD;
    return out;
  }

  if (id === 2) {
    const ax = px / G.stereoR;
    const ay = py / G.stereoR;
    const a2 = ax * ax + ay * ay;
    const inv = 1 / (1 + a2);
    const qx = 2 * ax * inv;
    const qy = 2 * ay * inv;
    const qz = (1 - a2) * inv;
    const R = G.riemannView;
    const ps0 = R[0] * qx + R[1] * qy + R[2] * qz;
    const ps1 = R[3] * qx + R[4] * qy + R[5] * qz;
    const ps2 = R[6] * qx + R[7] * qy + R[8] * qz;
    out[0] = G.cx + G.Rpx * ps0;
    out[1] = G.cy - G.Rpx * ps1;
    out[2] = ps2 >= 0 ? ((2 * G.Rpx) / G.stereoR) * inv * (0.82 + 0.18 * ps2) : 0;
    return out;
  }

  if (id === 3) {
    const th = px / G.ringKappa;
    const r = G.ringMid * Math.exp(Math.max(-6, Math.min(6, py / G.ringKappa)));
    out[0] = G.cx + r * Math.sin(th);
    out[1] = G.cy - r * Math.cos(th);
    out[2] = r / G.ringKappa;
    return out;
  }

  // chartId === 4: logpolar
  const r = Math.hypot(px, py);
  if (r < 1e-9) {
    out[0] = G.cx + G.lpScale * thetaShift;
    out[1] = G.cy;
    out[2] = 0;
    return out;
  }
  const th = Math.atan2(px, py) + thetaShift;
  out[0] = G.cx + G.lpScale * th;
  out[1] = G.cy - G.lpScale * (Math.log(r) - G.lpLogCenter);
  out[2] = G.lpScale / r;
  return out;
}

/**
 * Convenience allocating wrapper around `projectEuclidInto(G, p, [0, 0, 0], thetaShift)`.
 */
export function projectEuclid(G, p, thetaShift = 0) {
  return projectEuclidInto(G, p, [0, 0, 0], thetaShift);
}

/**
 * Unproject CSS pixel coordinates (sx, sy) back to `{ z: [wx, wy], p: [wx, wy, 1], ... }`, or `null` outside chart.
 */
export function unprojectEuclid(G, sx, sy) {
  if (!Number.isFinite(sx) || !Number.isFinite(sy)) return null;
  const id = G.chartId;

  if (id === 0) {
    const wx = (sx - G.cx) / G.scaleE;
    const wy = -(sy - G.cy) / G.scaleE;
    return { z: [wx, wy], p: [wx, wy, 1] };
  }

  if (id === 1) {
    let ux = (sx - G.cx) / G.Rpx;
    let uy = -(sy - G.cy) / G.Rpx;
    let r2 = ux * ux + uy * uy;
    if (!(r2 < 1)) return null;
    if (r2 > 0.9994) {
      const sc = Math.sqrt(0.9994 / r2);
      ux *= sc;
      uy *= sc;
      r2 = 0.9994;
    }
    const s = 1 / Math.sqrt(1 - r2);
    const wx = G.projR * s * ux;
    const wy = G.projR * s * uy;
    return { z: [wx, wy], p: [wx, wy, 1] };
  }

  if (id === 2) {
    const ux = (sx - G.cx) / G.Rpx;
    const uy = -(sy - G.cy) / G.Rpx;
    const r2 = ux * ux + uy * uy;
    if (!(r2 < 1)) return null;
    const pz = Math.sqrt(Math.max(0, 1 - r2));
    const R = G.riemannView;
    const qx = R[0] * ux + R[3] * uy + R[6] * pz;
    const qy = R[1] * ux + R[4] * uy + R[7] * pz;
    const qz = R[2] * ux + R[5] * uy + R[8] * pz;
    const denom = Math.max(1e-4, 1 + qz);
    const wx = (G.stereoR * qx) / denom;
    const wy = (G.stereoR * qy) / denom;
    return { z: [wx, wy], p: [wx, wy, 1], s2: [ux, uy, pz] };
  }

  if (id === 3) {
    const dx = sx - G.cx;
    const dy = -(sy - G.cy);
    const r = Math.hypot(dx, dy);
    if (!(r >= 2)) return null;
    const theta = Math.atan2(dx, dy);
    const wx = G.ringKappa * theta;
    const wy = G.ringKappa * Math.log(r / G.ringMid);
    return { z: [wx, wy], p: [wx, wy, 1], ringTheta: theta };
  }

  // chartId === 4: logpolar
  const dx = sx - G.cx;
  const dy = -(sy - G.cy);
  const theta = dx / G.lpScale;
  const logR = G.lpLogCenter + dy / G.lpScale;
  const r = Math.exp(Math.max(-10, Math.min(6, logR)));
  const wx = r * Math.sin(theta);
  const wy = r * Math.cos(theta);
  return { z: [wx, wy], p: [wx, wy, 1], lp: [theta, logR] };
}

const _scaleTmp = [0, 0, 0];

/**
 * Local screen scale (CSS pixels per world unit) at world point `p`.
 */
export function euclidScaleAt(G, p) {
  return projectEuclidInto(G, p, _scaleTmp)[2];
}

/**
 * Whether world point `p` is visible in the current chart (front hemisphere for Riemann, non-singular for logpolar).
 */
export function euclidVisible(G, p) {
  return projectEuclidInto(G, p, _scaleTmp)[2] > 0;
}

/**
 * Screen angle `Math.atan2(dy, dx)` (radians, y down) for a unit direction vector `dir` at world point `p`.
 */
export function euclidMarkAngle(G, p, dir) {
  const px = p[0];
  const py = p[1];
  const vx = dir ? dir[0] : 1;
  const vy = dir ? dir[1] : 0;
  const id = G.chartId;

  if (id === 0) {
    return Math.atan2(-vy, vx);
  }

  if (id === 1) {
    const ax = px / G.projR;
    const ay = py / G.projR;
    const dux = (1 + ay * ay) * vx - ax * ay * vy;
    const duy = (1 + ax * ax) * vy - ax * ay * vx;
    return Math.atan2(-duy, dux);
  }

  if (id === 2) {
    const ax = px / G.stereoR;
    const ay = py / G.stereoR;
    const dqx = (1 - ax * ax + ay * ay) * vx - 2 * ax * ay * vy;
    const dqy = (1 + ax * ax - ay * ay) * vy - 2 * ax * ay * vx;
    const dqz = -2 * (ax * vx + ay * vy);
    const R = G.riemannView;
    const dpx = R[0] * dqx + R[1] * dqy + R[2] * dqz;
    const dpy = R[3] * dqx + R[4] * dqy + R[5] * dqz;
    return Math.atan2(-dpy, dpx);
  }

  if (id === 3) {
    const th = px / G.ringKappa;
    const c = Math.cos(th);
    const s = Math.sin(th);
    const dx = vx * c + vy * s;
    const dy = vx * s - vy * c;
    return Math.atan2(dy, dx);
  }

  // chartId === 4: logpolar
  const r2 = px * px + py * py;
  if (r2 < 1e-18) return Math.atan2(-vy, vx);
  const dx = py * vx - px * vy;
  const dy = -(px * vx + py * vy);
  return Math.atan2(dy, dx);
}

/**
 * World-space scene radius needed to cover the chart viewport.
 */
export function euclidViewRadius(G) {
  const id = G.chartId;
  if (id === 1) return Math.min(18, G.projR * 4.5);
  if (id === 2) return Math.min(18, G.stereoR * 4.5);
  if (id === 3) return 8.5;
  if (id === 4) return 3.5;
  return Math.hypot(G.W, G.H) / (2 * G.scaleE) + 0.5;
}

/**
 * Exact analytic inverse Jacobian [dwx/dux, dwx/duy, dwy/dux, dwy/duy] of the projective disc chart
 * with respect to normalized disc coordinates (ux, uy) = ((sx - cx) / Rpx, -(sy - cy) / Rpx).
 */
export function projJacobian(G, ux, uy) {
  const r2 = ux * ux + uy * uy;
  const oneMinusR2 = Math.max(1e-8, 1 - r2);
  const s = 1 / Math.sqrt(oneMinusR2);
  const k = G.projR * s * s * s;
  return [
    k * (1 - uy * uy),
    k * ux * uy,
    k * ux * uy,
    k * (1 - ux * ux),
  ];
}

/**
 * Exact analytic inverse Jacobian [dwx/dux, dwx/duy, dwy/dux, dwy/duy] of the Riemann sphere chart
 * with respect to normalized orthographic sphere coordinates (ux, uy) = ((sx - cx) / Rpx, -(sy - cy) / Rpx).
 */
export function riemannJacobian(G, ux, uy) {
  const r2 = ux * ux + uy * uy;
  const pz = Math.sqrt(Math.max(1e-12, 1 - r2));
  const R = G.riemannView;
  const qx = R[0] * ux + R[3] * uy + R[6] * pz;
  const qy = R[1] * ux + R[4] * uy + R[7] * pz;
  const qz = R[2] * ux + R[5] * uy + R[8] * pz;
  const denom = Math.max(1e-4, 1 + qz);
  const invD = 1 / denom;
  const scale = G.stereoR * invD;
  const qxD = qx * invD;
  const qyD = qy * invD;

  const dp0z = -ux / pz;
  const dqx0 = R[0] + R[6] * dp0z;
  const dqy0 = R[1] + R[7] * dp0z;
  const dqz0 = R[2] + R[8] * dp0z;

  const dp1z = -uy / pz;
  const dqx1 = R[3] + R[6] * dp1z;
  const dqy1 = R[4] + R[7] * dp1z;
  const dqz1 = R[5] + R[8] * dp1z;

  return [
    scale * (dqx0 - qxD * dqz0),
    scale * (dqx1 - qxD * dqz1),
    scale * (dqy0 - qyD * dqz0),
    scale * (dqy1 - qyD * dqz1),
  ];
}
