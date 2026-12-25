// sphere-shutter.js — a turn of the ball as an exposure: how far a frame turned it, how many moments that asks for,
// and where each stands. Numbers alone; sphere-gl.js draws by them.

import { mul3, rodrigues, transpose3 } from './gl-math.js';
import { TAP_PITCH_PX } from './chain-gl-geom.js';
import { exposureWeights } from './exposure.js';

// The map the moving globe's first pass paints into keeps areas (Lambert's: a point at the angle t from the middle of
// the view stands 2 sin(t / 2) from the map's middle), so that the whole near half of the ball has the middle's own
// sharpness and no more. GLOBE_MAP_RMAX is how far the map may reach: 107 degrees, 17 past the rim.
export const GLOBE_MAP_RMAX = 1.61;

// ---- Pure SO(3) & Shutter Helpers (exported for unit tests) ----

export const mulSO3 = (A, B) => mul3(A, B);
// (the transpose and Rodrigues' exp([w]_x) of w in radians are gl-math.js's, under the names this file's tests and
// tools/globe-detail.mjs use)
export { transpose3 as transpSO3, rodrigues as rodriguesSO3 };

/** Exact logarithm log(R) -> [wx, wy, wz] in radians for R in SO(3). */
export function logSO3(R) {
  const tr = R[0] + R[4] + R[8];
  const cosTh = Math.max(-1, Math.min(1, 0.5 * (tr - 1)));
  const th = Math.acos(cosTh);
  const rx = R[7] - R[5];
  const ry = R[2] - R[6];
  const rz = R[3] - R[1];
  const s2 = Math.hypot(rx, ry, rz);
  if (th < 1e-7 || s2 < 1e-12) {
    return [0.5 * rx, 0.5 * ry, 0.5 * rz];
  }
  const k = th / s2;
  return [rx * k, ry * k, rz * k];
}

/**
 * Compute screen-space angular velocity omega = [wx, wy, wz] (rad/s) for a frame transition
 * V_prev -> V_now over `stepSec` seconds, where R_delta = V_now * V_prev^T.
 * Looking back tau seconds along the shutter maps screen point p -> R_delta(tau) * p = exp(tau * omega) * p
 * and canonical sphere point q(tau) = V_now^T * exp(tau * omega) * p.
 */
export function sphereDeltaOmega(prevView, curView, stepSec) {
  if (!prevView || !curView || !(stepSec > 1e-6)) return null;
  const Rd = mulSO3(curView, transpose3(prevView));
  const w = logSO3(Rd);
  const mag = Math.hypot(w[0], w[1], w[2]);
  if (!(mag > 1e-9) || !Number.isFinite(mag)) return null;
  const invDt = 1 / stepSec;
  return { wx: w[0] * invDt, wy: w[1] * invDt, wz: w[2] * invDt, radPerSec: mag * invDt };
}

/** The most taps either pass of the globe's shutter takes (the loops of its two shaders). */
export const SPHERE_MAX_TAPS = 16;

/**
 * Choose the 2-pass tap counts (n1, n2 = n1 + 1) for spherical travel `travelPx` (equatorial CSS px over the step).
 * The exposure looks back from this frame's pose over the step to the pose before (T) and, with a soft end, over
 * `soft` of a step more (exposure.js): pass 2 lays n2 moments evenly over that whole length, and pass 1 fills one
 * pass-2 pitch (centred on its moment) with n1, so the n1 * n2 moments stand at equal distances over exactly the
 * exposure. `soft` comes back as much as the moments can carry: the whole length over n1 * n2 is never more than
 * TAP_PITCH_PX, from which neighbouring moments stand apart as copies of a thin line (at the most taps a tent of
 * two steps up to 162 CSS px a frame, an even step up to 324). `steps` is the exposure's length in steps and
 * `effective` the moments in one step of it, which is what the meter is told.
 *
 * The lower tier takes 7 by 8, which carry 75.6 px. A phone's picture is too small for a turn to outrun that
 * (Play x16 reaches 50 px there with a whole soft end). A tablet's is not: on the iPad, which the page takes down a
 * tier under skips, Play x16 reaches 99 px, and the soft end cut to what 56 moments carry (0.53 of a step) leaves
 * three times the ghost of a whole one (7.7 jnd against 2.2 in that view's frames; his notes of Sat 12 Dec 2026
 * came from that screen). So where a soft end is asked and the screen is not a phone's (`phone`), the lower tier
 * takes the moments it needs and no more: 9 by 10 up to a reach of 121 px, the upper tier's 11 by 12 beyond.
 */
export function chooseSphereBlurPlan(travelPx, { lowTier = false, soft = 0, phone = false } = {}) {
  if (!(travelPx >= 0.75)) return { passes: 0, n1: 0, n2: 0, effective: 1, soft: 0, steps: 1 };
  let e = soft > 0 ? Math.min(1, soft) : 0;
  const reach = travelPx * (1 + e);
  let n1 = 5;
  if (lowTier) {
    n1 = reach >= 14 ? 7 : 5;
    if (e > 0 && !phone && reach > 56 * TAP_PITCH_PX) n1 = reach > 90 * TAP_PITCH_PX ? 11 : 9;
  }
  else if (reach >= 220) n1 = 15;
  else if (reach >= 150) n1 = 13;
  else if (reach >= 18) n1 = 11;
  else if (reach >= 9) n1 = 9;
  else if (reach >= 4) n1 = 7;
  const n2 = n1 + 1, moments = n1 * n2;
  if (e > 0 && reach > moments * TAP_PITCH_PX) e = Math.max(0, moments * TAP_PITCH_PX / travelPx - 1);
  return { passes: 2, n1, n2, effective: e > 0 ? Math.max(1, Math.floor(moments / (1 + e))) : moments, soft: e, steps: 1 + e };
}

// A short turn fits into one native-resolution pass at a pitch of at
// most half a backing pixel, including on a high-DPR panel. Longer turns
// use the factored plan above so the moments never grow widely spaced.
// (That plan's map of the ball knows no zoom. A ball that is zoomed stays in the
// one pass, with as many moments as keep them 1.2 CSS px apart, up to 48.)
export function directSphereTaps(travelPx, dpr, zoomed = false) {
  const pixels = travelPx * dpr, most = zoomed ? Math.min(DIRECT_MAX_TAPS, Math.max(24, 4 * Math.ceil(travelPx / 4.8))) : 24;
  return travelPx >= 0.75 && (zoomed || pixels <= 12) ? Math.min(most, Math.max(8, 4 * Math.ceil(0.5 * pixels))) : 0;
}
/** The most moments of that one pass (the loops of its shader). */
export const DIRECT_MAX_TAPS = 48;
/** What `n` moments weigh together that stand at the middles of n parts of an exposure with this soft end (shutW, sphere-gl-shaders.js). */
export function shutterWeight(n, soft) {
  let sum = 0;
  for (let i = 0; i < n; i++) { const u = ((1 + soft) * (i + 0.5)) / n; sum += soft > 1e-4 ? Math.max(0, Math.min(1, Math.min(u, 1 + soft - u) / soft)) : 1; }
  return sum;
}

// The same angular steps recur over a Play turn. Keep only the rotations in
// screen coordinates, never the view they apply to. The logarithm of two
// successive views carries rounding noise, especially on a short turn.
// Compare to the original sample (never accumulate that tolerance) within
// 1e-13 radian, well below a pixel even at the highest zoom.
const atAngle = (slot, omega, t) => rodrigues(omega.wx * t, omega.wy * t, omega.wz * t);
export function sphereTurnBank() {
  const turns = [];
  return (slot, omega, t) => {
    const x = omega.wx * t, y = omega.wy * t, z = omega.wz * t;
    const last = turns[slot];
    if (last && Math.abs(x - last.x) + Math.abs(y - last.y) + Math.abs(z - last.z) < 1e-13) return last.matrix;
    const matrix = rodrigues(x, y, z);
    turns[slot] = { x, y, z, matrix };
    return matrix;
  };
}

// The four spatial samples of the sharp image take consecutive moments
// of the turn. Each then advances by four moments in canonical space.
// Compute these rotations once a frame, independently of its pixel count.
export function directSphereRotations(viewS, viewT, omega, T, taps, turn = atAngle) {
  const dt = T / taps;
  const pitch = turn(0, omega, dt);
  const first = [mulSO3(viewT, turn(1, omega, 0.5 * dt))];
  for (let i = 1; i < 4; i++) first.push(mulSO3(first[i - 1], pitch));
  return { first, stride: mulSO3(mulSO3(viewT, turn(2, omega, 4 * dt)), viewS) };
}

/** The most moments the one pass of the flat sphere charts takes (the loops of its shader). */
export const SPHERE_CHART_MAX_TAPS = 20;

/**
 * The window of the first pass's map (GLOBE_MAP_RMAX) that a view needs, and how finely it is painted. The view shows
 * the part of the ball between qx0 and qx1 across and qy0 and qy1 up, in radii from its middle; `turn` is the angle of
 * the whole exposure (radians). The window is what that part takes in the map and the way a point at its edge goes in it;
 * `side` is its side in texels, 1.12 to a pixel of the screen in the middle of the ball, `across` pixels across.
 * `reach`: the farthest from the map's middle that the second pass reads.
 */
export function globeMapWindow({ qx0, qx1, qy0, qy1, turn, across, most }) {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, low = 1;
  const see = (qx, qy) => {
    const z = Math.sqrt(Math.max(0, 1 - qx * qx - qy * qy)), m = Math.sqrt(2 / (1 + z));
    x0 = Math.min(x0, qx * m); x1 = Math.max(x1, qx * m); y0 = Math.min(y0, qy * m); y1 = Math.max(y1, qy * m); low = Math.min(low, z);
  };
  // (along an edge of the view the map is widest at the edge's end, or where the edge leaves the ball)
  const cut = (q, across) => Math.sign(q) * Math.min(Math.abs(q), Math.sqrt(Math.max(0, 1 - across * across)));
  for (const qx of [qx0, qx1]) for (const qy of [qy0, qy1]) { see(cut(qx, qy), qy); see(qx, cut(qy, qx)); }
  see(qx0, 0); see(qx1, 0); see(0, qy0); see(0, qy1); see(0, 0);
  // (at the angle t from the middle the map moves cos(t / 2) for a turn of one)
  const a = Math.max(0, turn), pad = Math.min(0.45, a * Math.sqrt(0.5 * (1 + low)) + 0.03);
  const half = Math.min(GLOBE_MAP_RMAX, Math.max(0.04, Math.max(0.5 * (x1 - x0), 0.5 * (y1 - y0)) + pad));
  const side = Math.min(most, Math.max(384, Math.round(half * across * 1.12)));
  const far = Math.min(Math.PI, Math.acos(low) + a);
  return { x: 0.5 * (x0 + x1), y: 0.5 * (y0 + y1), half, side, reach: 2 * Math.sin(0.5 * far) + 6 * half / side };
}

/**
 * How many moments the one pass of the stereographic, Peirce, projective and equal-area views takes over an
 * exposure of `travelPx` CSS px a step with a soft end of `soft` steps behind it: as many in each step as the even
 * step had, so a soft end thins nothing out (each pixel lays its own in turn, by its own phase, so what is left
 * between them is grain and not copies). `effective` is the moments in one step, which is what the meter is told.
 */
export function chooseChartBlurTaps(travelPx, { soft = 0 } = {}) {
  const e = soft > 0 ? Math.min(1, soft) : 0;
  // (the same at every quality: a lower one took six where there are ten, and from one frame to the next the picture
  // was two thirds sharper, a few copies of itself in the middle of a turn. "When the quality setting drops, and the
  // meter flags ghosting, well, this should be fixed", Fri 11 Dec 2026, 17:57.)
  const base = travelPx >= 16 ? 10 : travelPx >= 6 ? 8 : 6;
  const taps = Math.min(SPHERE_CHART_MAX_TAPS, Math.ceil(base * (1 + e) - 1e-9));
  return { taps, effective: Math.max(1, Math.floor(taps / (1 + e) + 1e-9)), steps: 1 + e };
}

/**
 * Where the two passes' moments stand, as times back from this frame's pose (0), and what each of pass 2's weighs.
 * The exposure is (1 + soft) * T long: the step T back to the pose before, and `soft` of a step beyond it. Pass 2
 * has its n2 at the middles of n2 equal parts of that length; pass 1 fills one such part, centred on its moment,
 * with n1. A pass-2 moment plus a pass-1 moment is one of n1 * n2 moments that stand at equal distances over
 * exactly the exposure: nothing ahead of this pose, none counted twice.
 *
 * `w2` is the light of each of pass 2's moments, summing to 1. With no soft end they are alike: the even average
 * of the step. With one, the exposure is the even step averaged once more over `soft` of a step (exposure.js): it
 * rises over soft * T from this pose, holds, and falls over the last soft * T, a tent of two steps at soft = 1.
 * Each weight is that shape's own share of its part, so the n2 parts are a staircase under it.
 */
export function sphereShutterMoments(T, n1, n2, soft = 0) {
  const e = soft > 0 ? Math.min(1, soft) : 0, len = (1 + e) * T;
  const dt2 = len / n2, dt1 = dt2 / n1;
  const w2 = exposureWeights(n2, e);
  return { tau0_1: -0.5 * dt2 + 0.5 * dt1, dt1, tau0_2: 0.5 * dt2, dt2, w2 };
}
