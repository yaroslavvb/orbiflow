// The flat pattern's frame motion on the two charts that show the plane on a disc: the projective chart (1: the plane
// seen on a hemisphere from its centre, the gnomonic picture) and Riemann's sphere (2: the plane's stereographic picture
// on a sphere the view turns). The plane chart's shutter (FLOW_PLANE_FAST_FS) moves each moment's sample by the plane's
// own step. On these two charts the step is carried through the chart and back. On Riemann's sphere the sphere's turn
// over the frame comes first, because Play's slide and the hand turn that view and leave the plane where it was
// (page-camera.js, movePattern). Until Mon 14 Dec 2026 neither chart had a shutter for these prints: his notes of that evening,
// 20:48 to 21:06 (n-1214-204840), on Riemann's sphere under Play at x16: "the motion blur is not there".
//
// Points: u is a screen pixel's point of the disc, y up, in units of the disc's radius (domain-gl-shaders.js, DOMAIN_E_FS);
// p = (u, sqrt(1 - |u|^2)) is the point of the hemisphere facing the eye; w is the plane point the chart shows there,
// before the view's inverse (Vi), in the plane units of the pattern's view, the units of the frame's step X
// (page-motion.js, buildFrameMotion). R is the sphere's view as the page keeps it: row-major, p = R q for q on the
// pattern's sphere (the shader's uRiemannT is its transpose: euclid-chart.js, projectEuclidInto). `param` is the chart's
// radius in plane units: projR or stereoR (euclid-chart.js, euclidChartGeom).
//
// A moment tau seconds back along the frame's motion: what the pixel u showed then, the sharp picture shows at
//   p' = R S^-1( exp(tau X) S( R^T exp(tau w^) p ) )
// where S is the chart's map from its sphere to the plane, X the plane's step (eExp) and w the sphere's turn
// (sphere-shutter.js, sphereDeltaOmega: "Looking back tau seconds along the shutter maps screen point p -> exp(tau * omega) * p").
// The exposure averages the sharp picture over those points (chain-gl-shaders.js, FLOW_ECHART_FS, which is this
// file's map in GLSL: the page makes the matrices of it, chartWay).

import { eApply, eExp } from './vendor/motion/motion-60hz.js';

export const E_CHART_PROJ = 1;
export const E_CHART_RIEMANN = 2;

/** Whether the flat pattern's chart `id` is one of the two that show the plane on a disc. */
export const isDiscChart = (id) => id === E_CHART_PROJ || id === E_CHART_RIEMANN;

/** What the shutter for a finished picture on one of them is told of the chart (chain-gl.js, runEChartBlurPass), from its geometry (euclid-chart.js, euclidChartGeom), and how far ink stands over its edge, px; null on any other. */
export const echartOf = (Ge, scaleE, past = 0) => (Ge && isDiscChart(Ge.chartId)
  ? { id: Ge.chartId, cx: Ge.cx, cy: Ge.cy, Rpx: Ge.Rpx, scaleE, param: Ge.chartId === E_CHART_PROJ ? Ge.projR : Ge.stereoR, riemannView: Ge.riemannView, past }
  : null);

const ID_R = [1, 0, 0, 0, 1, 0, 0, 0, 1];

/** The plane point the chart shows at the hemisphere point p, or null where it shows none (the plane's infinity). */
export function chartPlanePoint(id, p, param, R = ID_R) {
  if (id === E_CHART_PROJ) {
    if (!(p[2] > 1e-9)) return null;
    return [(param * p[0]) / p[2], (param * p[1]) / p[2]];
  }
  const qx = R[0] * p[0] + R[3] * p[1] + R[6] * p[2];
  const qy = R[1] * p[0] + R[4] * p[1] + R[7] * p[2];
  const qz = R[2] * p[0] + R[5] * p[1] + R[8] * p[2];
  const d = 1 + qz;
  if (!(d > 1e-9)) return null;
  return [(param * qx) / d, (param * qy) / d];
}

/** The hemisphere point at which the chart shows the plane point w. Its z is not above 0 where the eye cannot see it. */
export function chartScreenPoint(id, w, param, R = ID_R) {
  const ax = w[0] / param, ay = w[1] / param;
  if (id === E_CHART_PROJ) {
    const n = Math.hypot(ax, ay, 1);
    return [ax / n, ay / n, 1 / n];
  }
  const a2 = ax * ax + ay * ay, inv = 1 / (1 + a2);
  const qx = 2 * ax * inv, qy = 2 * ay * inv, qz = (1 - a2) * inv;
  return [R[0] * qx + R[1] * qy + R[2] * qz, R[3] * qx + R[4] * qy + R[5] * qz, R[6] * qx + R[7] * qy + R[8] * qz];
}

/** The sphere's turn `omega` ({ wx, wy, wz } rad/s about its axis, radPerSec its rate) over tau seconds, applied to p. */
export function turnPoint(omega, tau, p) {
  if (!omega || !(omega.radPerSec > 0)) return p;
  const inv = 1 / omega.radPerSec, kx = omega.wx * inv, ky = omega.wy * inv, kz = omega.wz * inv;
  const ang = omega.radPerSec * tau, c = Math.cos(ang), s = Math.sin(ang), t = 1 - c;
  const kp = kx * p[0] + ky * p[1] + kz * p[2];
  return [
    p[0] * c + (ky * p[2] - kz * p[1]) * s + kx * kp * t,
    p[1] * c + (kz * p[0] - kx * p[2]) * s + ky * kp * t,
    p[2] * c + (kx * p[1] - ky * p[0]) * s + kz * kp * t,
  ];
}

const moves = (X) => !!X && (Math.abs(X.k || 0) + Math.abs(X.br || 0) + Math.abs(X.bi || 0)) > 0;

// The way of the picture's points through an exposure. A step of the plane is linear as either sphere shows it: on p where the plane is
// seen from the sphere's centre, and on (p, 1) on Riemann's sphere, where it is a Moebius map, as the sphere's own turn is. So one matrix
// carries every point of the picture to where it stood tau seconds before. The shutter has it for five moments (chartWay). It finds a
// pixel's places at those five, and lays a polynomial of the time through them (WAY_FIT): that is the pixel's way, and a moment of it costs
// four sums. With its sines, its exponential and its two maps at each moment, a picture of 632 far in on the ball took an M5's card 36 to
// 40 ms at the size of his window (the telemetry of Thu 24 Dec 2026).
export const WAY_PARTS = 5;
const WAY_AT = Array.from({ length: WAY_PARTS }, (_, i) => 0.5 - 0.5 * Math.cos((Math.PI * (i + 0.5)) / WAY_PARTS));
/** By how much the place at the i-th of the five moments goes into the polynomial's coefficient of s^k: WAY_FIT[i][k], s from 0 to 1 over the exposure. */
export const WAY_FIT = WAY_AT.map((x, i) => WAY_AT.reduce((P, y, k) => (k === i ? P : [...P, 0].map((v, n) => ((n ? P[n - 1] : 0) - y * (P[n] || 0)) / (x - y))), [1]));

const mul4 = (A, B) => A.map((_, n) => { const i = n >> 2, j = n & 3; return A[4 * i] * B[j] + A[4 * i + 1] * B[4 + j] + A[4 * i + 2] * B[8 + j] + A[4 * i + 3] * B[12 + j]; });
const onRays = (R) => [R[0], R[1], R[2], 0, R[3], R[4], R[5], 0, R[6], R[7], R[8], 0, 0, 0, 0, 1];
/** The plane's motion w -> e^(i angle) w + t as the sphere of chart `id` has it, by rows: on (p, 1), in proportion to (2z, 1 - |z|^2, 1 + |z|^2) with z = w / param; or on p, in proportion to (z, 1). */
function planeOnRays(id, X, tau, param) {
  const E = eExp({ k: X.k || 0, br: X.br || 0, bi: X.bi || 0 }, tau), o = eApply(E, [0, 0]), e = eApply(E, [1, 0]);
  const c = e[0] - o[0], s = e[1] - o[1], a = o[0] / param, b = o[1] / param, n = 0.5 * (a * a + b * b), f = c * a + s * b, g = c * b - s * a;
  return id === E_CHART_PROJ ? [c, -s, a, 0, s, c, b, 0, 0, 0, 1, 0, 0, 0, 0, 1] : [c, -s, a, a, s, c, b, b, -f, -g, 1 - n, -n, f, g, n, 1 + n];
}

/**
 * The matrices of those five moments of the exposure from tau0 to tau1 seconds back, less the point itself: D = out[16 i ...] (p, 1), by
 * columns as GL has it. From p to where its point stood then goes, on Riemann's sphere, (D.xyz - p D.w) / (1 + D.w); on the projective chart
 * D.xyz with p's length kept (chain-gl-shaders.js, wayTo). Small numbers all, so that they keep their digits a thousand times in.
 */
export function chartWay(id, X, omega, param, R, tau0, tau1, out = new Float32Array(16 * WAY_PARTS)) {
  const ball = id === E_CHART_RIEMANN, view = R || ID_R, back = onRays(view), there = onRays([0, 3, 6, 1, 4, 7, 2, 5, 8].map((i) => view[i]));
  WAY_AT.forEach((s, i) => {
    const tau = tau0 + s * (tau1 - tau0), step = planeOnRays(id, X || {}, tau, param);
    const axes = [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map((e) => turnPoint(omega, tau, e)), turn = onRays([0, 1, 2].flatMap((r) => axes.map((a) => a[r])));
    const M = ball ? mul4(back, mul4(step, mul4(there, turn))) : step;
    for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) out[16 * i + 4 * c + r] = M[4 * r + c] - (r === c ? 1 : 0);
  });
  return out;
}
/** By what share a zoom has made the picture larger since each of those moments, from z0 to z1 (logarithms) over the exposure. */
export const zoomGrowth = (z0, z1, out = new Float32Array(WAY_PARTS)) => { WAY_AT.forEach((s, i) => { out[i] = Math.expm1(z0 + s * (z1 - z0)); }); return out; };

/**
 * What the plane's own motion X (Play that turns it about a point, a slide on the projective chart) adds over tau seconds to a place w: [x, y, z, t], that is (x + i y) w + (z + i t). at: the place that w is told from
 * (ball-near.js, w0), or the plane's own middle. (cos - 1 as twice the square of a sine, for a small turn's cosine has no digits left)
 */
export function planeWay(X, tau, at = [0, 0]) {
  const angle = 2 * (X?.k || 0) * tau, x = -2 * Math.sin(angle / 2) ** 2, y = Math.sin(angle), [z, t] = eApply(eExp({ k: X?.k || 0, br: X?.br || 0, bi: X?.bi || 0 }, tau), [0, 0]);
  return [x, y, x * at[0] - y * at[1] + z, x * at[1] + y * at[0] + t];
}

/** Whether the frame's motion moves the picture on chart `id`: the plane's step, or on Riemann's sphere its turn. */
export function chartMotionMoves(id, X, omega) {
  return moves(X) || (id === E_CHART_RIEMANN && !!omega && omega.radPerSec > 0);
}

/**
 * The point of the sharp picture that holds, `tau` seconds back along the frame's motion, what the disc point u shows:
 * a hemisphere point [x, y, z] whose (x, y) is its disc point, or null where the eye could not see it then (behind
 * Riemann's sphere) or the chart shows nothing (the plane's infinity).
 */
export function chartTapPoint(id, u, tau, X, omega, param, R = ID_R) {
  const r2 = u[0] * u[0] + u[1] * u[1];
  if (!(r2 < 1)) return null;
  let p = [u[0], u[1], Math.sqrt(1 - r2)];
  if (id === E_CHART_RIEMANN) p = turnPoint(omega, tau, p);
  let w = chartPlanePoint(id, p, param, R);
  if (!w) return null;
  if (moves(X)) w = eApply(eExp({ k: X.k || 0, br: X.br || 0, bi: X.bi || 0 }, tau), w);
  const p2 = chartScreenPoint(id, w, param, R);
  return p2[2] > 0 ? p2 : null;
}

/**
 * The longest way, in CSS px, that a point of the picture goes over `open` seconds of the frame's motion, among the
 * points of the disc on the screen: its centre, a grid of 9 by 9 over the screen and 16 points near its rim, those
 * inside the disc and on the screen. `g`: { W, H, cx, cy, Rpx, param, R } (cx, cy in CSS px, y down).
 */
export function chartTravelPx(id, X, omega, open, g) {
  if (!isDiscChart(id) || !(open > 0) || !(g && g.Rpx > 0 && g.param > 0) || !chartMotionMoves(id, X, omega)) return 0;
  const { W, H, cx, cy, Rpx, param } = g, R = g.R || ID_R;
  let far = 0;
  const probe = (x, y) => {
    if (!(x >= 0 && x <= W && y >= 0 && y <= H)) return;
    const u = [(x - cx) / Rpx, -(y - cy) / Rpx];
    if (!(u[0] * u[0] + u[1] * u[1] < 0.9995)) return;
    const p2 = chartTapPoint(id, u, open, X, omega, param, R);
    if (!p2) return;
    const d = Math.hypot(p2[0] - u[0], p2[1] - u[1]) * Rpx;
    if (d > far) far = d;
  };
  probe(cx, cy);
  for (let i = 0; i <= 8; i++) for (let j = 0; j <= 8; j++) probe((W * i) / 8, (H * j) / 8);
  for (let k = 0; k < 16; k++) {
    const a = (k * Math.PI) / 8;
    probe(cx + 0.97 * Rpx * Math.cos(a), cy - 0.97 * Rpx * Math.sin(a));
  }
  return far;
}
