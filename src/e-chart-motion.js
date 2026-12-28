// The flat pattern's frame motion on the two charts that show the plane on a disc: the projective chart (1: the plane
// seen on a hemisphere from its centre, the gnomonic picture) and Riemann's sphere (2: the plane's stereographic picture
// on a sphere the view turns). The plane chart's shutter (FLOW_PLANE_FAST_FS) moves each moment's sample by the plane's
// own step. On these two charts the step is carried through the chart and back. On Riemann's sphere the sphere's turn
// over the frame comes first, because Play's slide and the hand turn that view and leave the plane where it was
// (page-camera.js, movePattern). Until Mon 14 Dec 2026 neither chart had a shutter for these prints: his notes of that evening,
// 20:48 to 21:06 (n-1214-204840), on Riemann's sphere under Play at x16: "the motion blur is not there".
//
// Points, on the projective chart: u is a screen pixel's point of the disc, y up, in units of the disc's radius (domain-gl-shaders.js, DOMAIN_E_FS); p = (u, sqrt(1 - |u|^2)) is the point of the hemisphere facing the eye; w is
// the plane point the chart shows there, before the view's inverse (Vi), in the plane units of the pattern's view, the units of the frame's step X (page-motion.js, buildFrameMotion). `param` is the chart's radius in those
// units, projR (euclid-chart.js, euclidChartGeom). On the ball every place is told from one of the picture's own, in px, and w from that one's (ball-near.js): beside a ball of a million px a point of the unit ball has no digits left.
//
// A moment tau seconds back along the frame's motion: what the pixel showed then, the sharp picture shows where the ball's turn has carried its spot (sphere-shutter.js, sphereDeltaOmega: "Looking back tau seconds along the
// shutter maps screen point p -> exp(tau * omega) * p"), and on that the plane its own step exp(tau X). The exposure averages the sharp picture over those points (chain-gl-shaders.js, FLOW_ECHART_FS, which is this file's map in
// GLSL: the page makes the matrices of it, chartWay).

import { ballOf, placeAt, screenAt, turnWay } from './ball-near.js';
import { eApply, eExp } from './vendor/motion/motion-60hz.js';

export const E_CHART_PROJ = 1;
export const E_CHART_RIEMANN = 2;

/** Whether the flat pattern's chart `id` is one of the two that show the plane on a disc. */
export const isDiscChart = (id) => id === E_CHART_PROJ || id === E_CHART_RIEMANN;

/**
 * What the shutter for a finished picture on one of them is told of the chart (chain-gl.js, runEChartBlurPass), from its geometry (euclid-chart.js, euclidChartGeom): `near`, the ball's record (null on the projective chart, whose radius in
 * plane units is `param`), and how far ink stands over its edge, px (past); null on any other.
 */
export const echartOf = (Ge, scaleE, past = 0) => (Ge && isDiscChart(Ge.chartId)
  ? { id: Ge.chartId, cx: Ge.cx, cy: Ge.cy, Rpx: Ge.Rpx, W: Ge.W, H: Ge.H, scaleE, param: Ge.projR, near: Ge.chartId === E_CHART_RIEMANN ? ballOf(Ge) : null, past }
  : null);

const moves = (X) => !!X && (Math.abs(X.k || 0) + Math.abs(X.br || 0) + Math.abs(X.bi || 0)) > 0;
/** The ball's turn a second, as its axis, as long as its angle. */
const turnOf = (omega) => (omega && omega.radPerSec > 0 ? [omega.wx, omega.wy, omega.wz] : null);

// The way of the picture's points through an exposure. A step of the plane that is seen from the sphere's centre is linear on p, and so is the
// turn of Riemann's sphere: one matrix carries every point of the picture to where it stood tau seconds before. (Play that turns the plane about a
// point while the ball stands goes by the chart and back.) The shutter has it for five moments (chartWay). It finds a
// pixel's places at those five, and lays a polynomial of the time through them (WAY_FIT): that is the pixel's way, and a moment of it costs
// four sums. With its sines, its exponential and its two maps at each moment, a picture of 632 far in on the ball took an M5's card 36 to
// 40 ms at the size of his window (the telemetry of Thu 24 Dec 2026).
export const WAY_PARTS = 5;
/** Those five moments, from 0 to 1 over the exposure. */
export const WAY_AT = Array.from({ length: WAY_PARTS }, (_, i) => 0.5 - 0.5 * Math.cos((Math.PI * (i + 0.5)) / WAY_PARTS));
/** By how much the place at the i-th of the five moments goes into the polynomial's coefficient of s^k: WAY_FIT[i][k], s from 0 to 1 over the exposure. */
export const WAY_FIT = WAY_AT.map((x, i) => WAY_AT.reduce((P, y, k) => (k === i ? P : [...P, 0].map((v, n) => ((n ? P[n - 1] : 0) - y * (P[n] || 0)) / (x - y))), [1]));

/**
 * The matrices of those five moments of the exposure from tau0 to tau1 seconds back, less the point itself: D = out[16 i ...] (p, 1), by columns as GL has it. On the ball that is the turn, in px, from p to where its point stood then;
 * what the plane goes by itself comes after it (chartSlides). On the projective chart it is the plane's step, and the way is D.xyz with p's length kept (chain-gl-shaders.js, wayTo). Small numbers all, so that they keep their digits.
 */
export function chartWay(ech, X, omega, tau0, tau1, out = new Float32Array(16 * WAY_PARTS)) {
  const turn = turnOf(omega) || [0, 0, 0];
  out.fill(0);
  WAY_AT.forEach((s, i) => {
    const tau = tau0 + s * (tau1 - tau0);
    if (ech.near) turnWay(turn, tau, ech.Rpx).forEach((v, n) => { out[16 * i + 4 * Math.floor(n / 3) + (n % 3)] = v; });
    else { const [x, y, z, t] = planeWay(X, tau); [x, y, 0, 0, -y, x, 0, 0, z / ech.param, t / ech.param].forEach((v, n) => { out[16 * i + n] = v; }); }
  });
  return out;
}
/** What the plane's own motion adds on the ball to a place, told from the anchor's, by each of those moments (planeWay); null where it stands. */
export function chartSlides(ech, X, tau0, tau1, out = new Float32Array(4 * WAY_PARTS)) {
  if (!ech.near || !moves(X)) return null;
  WAY_AT.forEach((s, i) => out.set(planeWay(X, tau0 + s * (tau1 - tau0), ech.near.w0), 4 * i));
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

/** Whether the frame's motion moves the picture on that chart: the plane's step, or on the ball its turn. */
export const chartMotionMoves = (ech, X, omega) => moves(X) || (!!ech.near && !!turnOf(omega));

/**
 * Where the spot of the picture stands now that stood under the pixel (x, y) `tau` seconds back along the frame's motion: { x, y, up: how high over the ball's or the disc's edge, in radii }, or null where the eye could not see it then
 * (beside the picture or behind the ball) or the chart shows nothing (the plane's infinity).
 */
export function chartTapPoint(ech, x, y, tau, X, omega) {
  if (ech.near) {
    const N = ech.near, turn = turnOf(omega);
    let at = placeAt(N, x, y);
    if (!at) return null;
    let to = { x, y, up: at.up };
    if (turn) {
      const M = turnWay(turn, tau, 1 / N.k), p = [N.p[0] + N.k * at.e[0], N.p[1] + N.k * at.e[1], at.up], go = (r) => M[r] * p[0] + M[3 + r] * p[1] + M[6 + r] * p[2];
      to = { x: x + go(0), y: y - go(1), up: at.up + N.k * go(2) };
      if (!(to.up > 0)) return null;
    }
    if (moves(X)) {
      const way = planeWay(X, tau, N.w0);
      at = placeAt(N, to.x, to.y); if (!at) return null;
      to = screenAt(N, [at.w[0] + way[0] * at.w[0] - way[1] * at.w[1] + way[2], at.w[1] + way[0] * at.w[1] + way[1] * at.w[0] + way[3]]);
    }
    return to.up > 0 ? to : null;
  }
  const { cx, cy, Rpx, param } = ech, u = [(x - cx) / Rpx, (cy - y) / Rpx], r2 = u[0] * u[0] + u[1] * u[1];
  if (!(r2 < 1)) return null;
  const s = param / Math.sqrt(1 - r2), w = [s * u[0], s * u[1]], way = planeWay(X, tau), a = (w[0] + way[0] * w[0] - way[1] * w[1] + way[2]) / param, b = (w[1] + way[0] * w[1] + way[1] * w[0] + way[3]) / param, n = Math.hypot(a, b, 1);
  return { x: cx + (Rpx * a) / n, y: cy - (Rpx * b) / n, up: 1 / n };
}

/**
 * The longest way, in CSS px, that a point of the picture goes over `open` seconds of the frame's motion, among the points of the disc on the screen: its middle, a grid of 9 by 9 over the picture and 16 points near its rim, those
 * inside the disc and on the screen: a four-thousandth of its radius inside, or a px, for of a disc that is zoomed into that part is wider than the picture.
 */
export function chartTravelPx(ech, X, omega, open) {
  if (!ech || !(open > 0) || !(ech.Rpx > 0) || !chartMotionMoves(ech, X, omega)) return 0;
  const { W, H, cx, cy, Rpx } = ech;
  let far = 0;
  const most = Rpx - Math.min(1, 2.5e-4 * Rpx), probe = (x, y) => {
    if (!(x >= 0 && x <= W && y >= 0 && y <= H && Math.hypot(x - cx, y - cy) < most)) return;
    const to = chartTapPoint(ech, x, y, open, X, omega);
    if (to) far = Math.max(far, Math.hypot(to.x - x, to.y - y));
  };
  probe(cx, cy);
  for (let i = 0; i <= 8; i++) for (let j = 0; j <= 8; j++) probe((W * i) / 8, (H * j) / 8);
  for (let k = 0; k < 16; k++) { const a = (k * Math.PI) / 8; probe(cx + 0.97 * Rpx * Math.cos(a), cy - 0.97 * Rpx * Math.sin(a)); }
  return far;
}
