// hyp-deep-zoom.js — Unbounded cancellation-free local hyperbolic camera math & shared GLSL.
// Pure ES module with no DOM dependencies.
//
// Representations (`deep.mode`):
//   1: Near-rim conformal local Cayley UHP (Poincaré disc with kap = 1/Rpx >= 0, and UHP with kap = 0).
//      Coordinates rotate so outward normal n = (nx, ny) points from disc center toward nearest rim (CSS Y-down).
//      Local normalized UHP coordinates U = (tx + i*eps) / (1 + i*0.5*kap*(tx + i*eps)) / vRefPx stay O(1)
//      at any zoom Z up to 10^(10^14), with exact circular rim curvature kap -> 0 smoothly.
//   2: Strictly-interior local tangent plane (used when rim distance h0Px > 4 * max(W, H)).
//      p_loc = (dx/scalePx, -dy/scalePx, sqrt(1 + r^2)); M_cam stays folded into D_0.
//   3: Klein disc near-rim projective UHP (exact sqrt(kap) formula avoiding 1 - |k|^2 cancellation).
//   4: Band near-rim rationalized sinh/sin local UHP (exact for kap = 1/S >= 0).
// By the rim (1, 3, 4) the frame's own middle stands vRefPx over the rim, straight inward from its nearest point: as high as the picture's middle does, and `unitPx`, the pane's radius, at the least (standHigh).
//
// Every incremental zoom/pan step multiplies m.st.view only by an O(1) matrix and re-folds via settleAll(),
// so matrices never overflow or lose digits, and Time+Color / colorSym permutations stay exact forever.

import { I3, mul, inv, apply, turnAbout, rot, tx as slideX, ty, tidy, toDisc, fromDisc, uhpTranslate, bandPoint, halfTurn, unitPt } from './hyp.js';
import { DISC_ID, UHP_ID, KLEIN_ID, BAND_ID } from './chart-ids.js';


const DEEP_ENTER_ZOOM = 16.0;
const DEEP_EXIT_ZOOM = 15.5;
export const DEEP_ENTER_LOG_Z = Math.log(DEEP_ENTER_ZOOM);
export const DEEP_EXIT_LOG_Z = Math.log(DEEP_EXIT_ZOOM);
const DEEP_RIM_FACTOR = 16.0;
const DEEP_RIM_EXIT_FACTOR = 14.0;
const DEEP_MAX_LINEAR_ZOOM = 1e300;
const DEEP_MAX_LOG_Z_EXP = Math.log(DEEP_MAX_LINEAR_ZOOM);

/** Safe linear zoom number for legacy callers (caps at 1e300 so exp never becomes Infinity). */
export const safeLinearZoom = (logZ) => (
  Number.isFinite(logZ)
    ? Math.exp(Math.min(DEEP_MAX_LOG_Z_EXP, logZ))
    : 1
);

/** Convert SL(2, R) matrix [[a, b], [c, d]] (ad - bc = 1) acting on UHP w -> (aw+b)/(cw+d) into SO+(2,1). */
export function sl2ToO21(a, b, c, d) {
  // Basis mapping from UHP w = u + i v to hyperboloid p = (x, y, z):
  //   x = u / v,  y = (u^2 + v^2 - 1) / (2 v),  z = (u^2 + v^2 + 1) / (2 v)
  // Equivalently, map symmetric 2x2 matrix X = [[u^2+v^2, u], [u, 1]] / v via G * X * G^T.
  const a2 = a * a, b2 = b * b, c2 = c * c, d2 = d * d;
  const ab = a * b, cd = c * d, ac = a * c, bd = b * d;
  const adbc = a * d + b * c;
  // p = (u/v, (r2 - 1)/(2v), (r2 + 1)/(2v)) => r2/v = z + y, 1/v = z - y, u/v = x.
  // X' = [[r2', u'], [u', 1]]/v':
  //   r2'/v' = a^2 (z+y) + 2ab x + b^2 (z-y)
  //   1/v'   = c^2 (z+y) + 2cd x + d^2 (z-y)
  //   u'/v'  = ac (z+y) + (ad+bc) x + bd (z-y)
  const m00 = adbc;
  const m01 = ac - bd;
  const m02 = ac + bd;
  const m10 = ab - cd;
  const m11 = 0.5 * (a2 - b2 - c2 + d2);
  const m12 = 0.5 * (a2 + b2 - c2 - d2);
  const m20 = ab + cd;
  const m21 = 0.5 * (a2 - b2 + c2 - d2);
  const m22 = 0.5 * (a2 + b2 + c2 + d2);
  return [m00, m01, m02, m10, m11, m12, m20, m21, m22];
}

/** Exact rationalized signed distance inside circle: R - hypot(tx, R - eps) = (2*eps - kap*r2) / (1 + sqrt(...)). */
function rationalRimHeight(tx, eps, kap) {
  const r2 = tx * tx + eps * eps;
  const halfK = 0.5 * kap;
  const numer = eps - halfK * r2;
  const disc = 1 - 2 * kap * eps + kap * kap * r2;
  const denSqrt = Math.sqrt(disc > 0 ? disc : 0);
  return (2 * numer) / (1 + denSqrt);
}

/** CSS px per unit in mode 2. */
const interiorScale = (d) => (d.scalePx > 0 ? d.scalePx : Math.exp(d.logScalePx));

/** The pane's radius, px, by which this camera's lengths are told: the disc's at a zoom of 1. (One that was told without it stands as high as that itself.) */
export const deepUnit = (d) => Math.max(1, d.unitPx > 0 ? d.unitPx : d.vRefPx);
/** Klein's half-plane goes by the root of a height (byTheRim), the others by the height. */
const shareOf = (d) => (d.mode === 3 ? 0.5 : 1);
/**
 * How high over the rim the camera's own frame stands, px of its half-plane: as high as the picture's middle does, and a pane's radius at the least, for the middle may lie on the rim, or beyond it.
 * (Until Sun 27 Dec 2026 it was that one radius wherever the window stood. From 16 times to some 50 the rim is up to sixteen windows away from it, and the frame's middle was as much as four units below the picture. But Play takes its line by
 * the frame's middle, and there the picture raced along at up to thirty times its pace.)
 */
function standHigh(d) {
  const kap = Math.max(0, d.kap), k = kap * d.h0Px;
  const over = !(d.h0Px > 0) ? 0 : d.mode !== 4 ? d.h0Px / (1 - 0.5 * Math.min(1, k)) : kap > 1e-12 ? (2 / kap) * Math.tan(0.5 * Math.min(3, k)) : d.h0Px;
  return Math.max(deepUnit(d), over);
}
/** The camera d by the rim with its frame stood there, and the px that the plane's unit has in the frame's middle. The view is to go with it: deepRise. */
export function deepStood(d) {
  if (d.mode === 2) return d;
  const at = { ...d, unitPx: deepUnit(d), vRefPx: standHigh(d) }, scalePx = Math.max(1, deepProjectInto(at, 0, 0, [0, 0, 1], [0, 0, 0])[2]);
  return { ...at, scalePx, logScalePx: Math.log(scalePx) };
}
/**
 * By how much this camera's own frame stands turned on the screen, radians, counter-clockwise: by the rim it is upright on that, far inside on the screen. (On the band a way is told along the strip, and the frame of its upper edge, or its left
 * one, has that the other way about.) What goes `a` round on the screen goes `a` less this in the frame.
 */
export const deepTurn = (d) => (!d || d.mode === 2 ? 0 : d.chartId === BAND_ID ? (d.nx + d.ny > 0 ? 0 : Math.PI) : Math.atan2(d.nx, d.ny));
/** One camera, its frame stood at two heights: the motion from the frame of `to` to that of `from`, so that `q_from = S * q_to`. less: a zoom between the two, in logarithm. */
export const deepRise = (from, to, less = 0) => ty(shareOf(from) * (Math.log(to.vRefPx / Math.max(1, from.vRefPx)) - less));

/**
 * Signed rim distance (CSS px; < 0 inside, 0 on rim, > 0 outside) at CSS pixel (px, py).
 */
export function deepDistRim(d, W, H, px, py) {
  if (!d) return -1;
  if (d.mode === 2) return -1e9;
  const dx = px - 0.5 * W, dy = py - 0.5 * H;
  const tx = dx * d.ny - dy * d.nx;
  const eps = d.h0Px - (dx * d.nx + dy * d.ny);
  if (d.mode === 4) return -eps;
  if (d.kap <= 0) return -eps;
  return -rationalRimHeight(tx, eps, d.kap);
}

/** What stands at the place (u, v) of the local half-plane: the point p, and z, where the disc shows it. */
function atLocalUhp(u, v) {
  const r2 = u * u + v * v;
  const p = [u / v, (r2 - 1) / (2 * v), (r2 + 1) / (2 * v)];
  return { z: toDisc(p), p };
}

/**
 * Convert CSS pixel (px, py) to local canonical hyperboloid point p = [x, y, z] (or null outside chart).
 * When allowRim is true, clamps near the rim instead of returning null.
 */
export function deepUnproject(d, W, H, px, py, allowRim = false) {
  if (!d) return null;
  const dx = px - 0.5 * W, dy = py - 0.5 * H;
  if (d.mode === 2) {
    const s = interiorScale(d);
    const u = dx / (2 * s), v = -dy / (2 * s);
    const r2 = u * u + v * v;
    if (r2 >= 0.999) {
      const sc = Math.sqrt(0.999 / r2);
      const uc = u * sc, vc = v * sc, kc = 1 / 0.001;
      return { z: [uc, vc], p: [2 * uc * kc, 2 * vc * kc, 1.999 * kc] };
    }
    return { z: [u, v], p: fromDisc(u, v) };
  }
  return byTheRim(d, dx * d.ny - dy * d.nx, d.h0Px - (dx * d.nx + dy * d.ny), allowRim);
}
/** The same of a camera near the rim, by the place's own two lengths: tx px along the rim from its nearest point, and eps px inside of it. */
function byTheRim(d, tx, eps, allowRim) {
  const kap = d.kap > 0 ? d.kap : 0;
  const vRef = Math.max(1, d.vRefPx);
  if (d.mode === 1) {
    const halfK = 0.5 * kap;
    const r2 = tx * tx + eps * eps;
    const numer = eps - halfK * r2;
    const a = 1 - halfK * eps, b = halfK * tx;
    const d2 = a * a + b * b;
    if (!(d2 > 1e-24)) return null;
    const uRaw = tx / (d2 * vRef);
    const vRaw = numer / (d2 * vRef);
    if (!allowRim && !(vRaw > 1e-4)) return null;
    return atLocalUhp(uRaw, Math.max(1e-4, vRaw));
  }
  if (d.mode === 3) {
    // Klein disc near-rim projective UHP: 1 - |k|^2 = 2 * kap * numer
    const halfK = 0.5 * kap;
    const r2 = tx * tx + eps * eps;
    const numer = eps - halfK * r2;
    if (!allowRim && !(numer > 1e-3)) return null;
    const numC = Math.max(1e-3, numer);
    const denK = 2 - kap * eps;
    if (!(denK > 1e-6)) return null;
    const sqR = Math.sqrt(Math.max(1, vRef));
    const u = (Math.sqrt(2 * kap) * tx) / (denK * sqR);
    return atLocalUhp(u, Math.max(1e-4, (2 * Math.sqrt(numC)) / (denK * sqR)));
  }
  if (d.mode === 4) {
    // Band near-rim rationalized sinh/sin -> local UHP
    if (!allowRim && !(eps > 1e-2)) return null;
    const epsC = Math.max(1e-2, eps);
    const ek = epsC * kap;
    if (ek >= Math.PI - 1e-4) return null;
    const xk = tx * kap;
    if (Math.abs(xk) > 80) return null;
    const denom = Math.cosh(xk) + Math.cos(ek);
    if (!(denom > 1e-12)) return null;
    const sincX = Math.abs(xk) < 1e-5 ? (1 + (xk * xk) / 6) : Math.sinh(xk) / xk;
    const sincE = Math.abs(ek) < 1e-5 ? (1 - (ek * ek) / 6) : Math.sin(ek) / ek;
    const u = (2 * tx * sincX) / (denom * vRef);
    return atLocalUhp(u, Math.max(1e-4, (2 * epsC * sincE) / (denom * vRef)));
  }
  return null;
}

/**
 * Project local canonical hyperboloid point p = [x, y, z] to CSS pixel [sx, sy, k] into `out`.
 */
export function deepProjectInto(d, W, H, p, out) {
  if (!d) return out;
  if (d.mode === 2) {
    const k = (2 * interiorScale(d)) / Math.max(1, 1 + p[2]);
    out[0] = 0.5 * W + k * p[0];
    out[1] = 0.5 * H - k * p[1];
    out[2] = k;
    return out;
  }
  // Convert hyperboloid point p -> local UHP [u, v] (rationalized for p[1] > 0)
  const den = p[1] > 0
    ? (1 + p[0] * p[0]) / Math.max(1e-12, p[2] + p[1])
    : Math.max(1e-12, p[2] - p[1]);
  const u = p[0] / den, v = 1 / den;
  const vRef = Math.max(1, d.vRefPx);
  const kap = d.kap > 0 ? d.kap : 0;
  let tx = 0, eps = 0, scale = 0;
  if (d.mode === 1) {
    const Ux = u * vRef, Uy = v * vRef;
    const halfK = 0.5 * kap;
    const A = 1 + halfK * Uy, B = -halfK * Ux;
    const invM = 1 / Math.max(1e-24, A * A + B * B);
    tx = (Ux * A + Uy * B) * invM;
    eps = (Uy * A - Ux * B) * invM;
    scale = Math.max(0, Uy * invM);
  } else if (d.mode === 3) {
    const sqR = Math.sqrt(Math.max(1, vRef));
    // Inverse of Klein projective UHP:
    //   p_x = U * sqrt(2/kap) / den, ... simpler: solve using q_uhp = ty(ln(sqrt(kap/2) * sqR)) * p
    const sk = Math.sqrt(0.5 * kap) * sqR;
    const us = u * sk, vs = v * sk;
    const r2 = us * us + vs * vs;
    const kx = (2 * us) / (1 + r2);
    // In Klein, k = (kap*tx, -1 + kap*eps) => tx = kx/kap, eps = (1 + ky)/kap = 2*r2 / (kap*(1+r2)).
    const invK = kap > 0 ? 1 / kap : 1;
    tx = kx * invK;
    eps = (2 * r2 * invK) / (1 + r2);
    // (the mean of its two scales, as the plain chart tells it: Rpx / z^1.5. Until Tue 22 Dec 2026 it was some hundreds of times too small
    // here, and past the zoom of 16 every scroll, dot and mark of Klein's disc was taken for one too small to draw)
    const w = (2 * vs) / (1 + r2);
    scale = w * Math.sqrt(w) * invK;
  } else if (d.mode === 4) {
    const Ux = u * vRef, Uy = v * vRef;
    // Inverse of band edge UHP:
    //   tanh(xk) = 2*u_raw / (1 + u_raw^2 + v_raw^2), tan(ek) = 2*v_raw / (1 - u_raw^2 - v_raw^2)
    // where (u_raw, v_raw) = (0.5 * kap) * (Ux, Uy).
    const halfK = 0.5 * kap;
    const ur = halfK * Ux, vr = halfK * Uy;
    const r2 = ur * ur + vr * vr;
    const xVal = Math.atanh(Math.max(-0.999999999, Math.min(0.999999999, (2 * ur) / (1 + r2))));
    let eVal = Math.atan2(2 * vr, 1 - r2);
    if (eVal < 0) eVal += Math.PI;
    if (kap > 1e-12) {
      tx = xVal / kap;
      eps = eVal / kap;
      scale = (1 / kap) * Math.sin(eVal);
    } else {
      tx = Ux;
      eps = Uy;
      scale = Uy;
    }
  }
  const dx = tx * d.ny + (d.h0Px - eps) * d.nx;
  const dy = -tx * d.nx + (d.h0Px - eps) * d.ny;
  out[0] = 0.5 * W + dx;
  out[1] = 0.5 * H + dy;
  out[2] = scale;
  return out;
}

/**
 * A point of the rim as this camera shows it (chart.js, projectIdeal), by its horocycle, the null vector X: { x, y, rad: the radius of the horocycle's disc, px, inward: the way from
 * there into the plane, a unit vector of the screen, atInf }. The half-plane's point at infinity (atInf) is told by how high its horocycle lies. Far inside, in mode 2, no rim is near: rad is 0.
 */
export function deepIdeal(d, W, H, X) {
  if (d.mode === 2) return { x: 1e6 * W, y: 1e6 * H, atInf: false, rad: 0, u: 0, inward: [0, -1] };
  const down = X[2] - X[1], up = X[2] + X[1], vRef = Math.max(1, d.vRefPx), kap = d.kap > 0 ? d.kap : 0, sg = 0.5 * kap * vRef, u = X[0] / Math.max(1e-12, down);
  if (!(kap > 0) && !(down > 1e-6 * X[2])) return { x: 0.5 * W, y: 0.5 * H + d.h0Px - vRef * X[2], atInf: true, rad: Infinity, u: 0, inward: [0, -1] };
  // (tx px along the rim from its nearest point and eps px in from it there; ax and ae, the way into the plane, in the same two)
  let tx, eps = 0, rad, ax = 0, ae = 1;
  if (d.mode === 4) {
    const D = down - sg * sg * up;                                             // (less than nothing: it is on the band's other edge)
    tx = Math.log(Math.abs((down + sg * X[0]) / (down - sg * X[0]))) / kap;
    if (D < 0) { eps = Math.PI / kap; ae = -1; }
    rad = vRef / Math.max(1e-9, Math.abs(D));
  } else {
    if (d.mode === 3) { const D = down + sg * up; tx = (2 * Math.sqrt(sg) * X[0]) / (kap * D); eps = (vRef * up) / D; rad = 1 / (kap + (D * D) / (2 * vRef)); }
    else { const D = down + sg * sg * up; tx = (vRef * X[0]) / D; eps = (sg * vRef * up) / D; rad = vRef / (D + 2 * sg); }
    ax = -kap * tx; ae = 1 - kap * eps;
  }
  return { x: 0.5 * W + tx * d.ny + (d.h0Px - eps) * d.nx, y: 0.5 * H - tx * d.nx + (d.h0Px - eps) * d.ny, atInf: false, rad, u, inward: [ax * d.ny - ae * d.nx, -ax * d.nx - ae * d.ny] };
}

/**
 * What the motion S of the plane, told in this camera's frame, does to the picture: { dx, dy: how far the middle of the window goes, px, turn: by what angle the picture turns there,
 * counter-clockwise, far: the longest way of the window's middle, its corners and the middles of its sides }. By the frame's own middle it cannot be told: by the rim that may
 * lie beside the picture (standHigh).
 */
export function deepStepPx(d, W, H, S) {
  const out = { dx: 0, dy: 0, turn: 0, far: 0 }, to = [0, 0, 0];
  const goes = (x, y) => { const at = deepUnproject(d, W, H, x, y); if (!at) return null; deepProjectInto(d, W, H, apply(S, at.p), to); return Number.isFinite(to[0] + to[1]) ? [to[0] - x, to[1] - y] : null; };
  for (const x of [0, 0.5, 1]) for (const y of [0, 0.5, 1]) { const way = goes(x * W, y * H); if (way) out.far = Math.max(out.far, Math.hypot(way[0], way[1])); }
  const mid = goes(0.5 * W, 0.5 * H), left = goes(0.5 * W - 8, 0.5 * H), right = goes(0.5 * W + 8, 0.5 * H);
  if (mid) [out.dx, out.dy] = mid;
  if (left && right) out.turn = Math.atan2(left[1] - right[1], 16 + right[0] - left[0]);
  return out;
}

/** Local CSS pixels per hyperbolic unit at CSS pixel (px, py). */
export function deepPixelScale(d, W, H, px, py) {
  if (!d) return 1;
  if (d.mode === 2) return interiorScale(d);
  const dx = px - 0.5 * W, dy = py - 0.5 * H;
  return rimScale(d, dx * d.ny - dy * d.nx, d.h0Px - (dx * d.nx + dy * d.ny));
}
/** The same of a camera near the rim, by the place's two lengths (byTheRim). */
function rimScale(d, tx, eps) {
  const kap = d.kap > 0 ? d.kap : 0;
  if (d.mode === 1) {
    return Math.max(0.12, eps - 0.5 * kap * (tx * tx + eps * eps));
  }
  if (d.mode === 4) {
    const ek = Math.max(0, Math.min(Math.PI, eps * kap));
    return Math.max(0.12, kap > 1e-12 ? Math.sin(ek) / kap : eps);
  }
  // mode 3 (Klein)
  const numer = Math.max(0.12, eps - 0.5 * kap * (tx * tx + eps * eps));
  return Math.max(0.12, kap > 0 ? Math.sqrt((2 * numer) / kap) : numer);
}

/**
 * How far from the camera's own middle the farthest place of the window lies: one of its corners, for a circle of the plane is
 * convex in each of these pictures. Infinity where the rim comes into the window, or as good as into it: there a unit
 * has some two px, and the smallest tiles that can be seen say how far the walk goes.
 */
function windowReach(d, W, H) {
  let z = 1;
  for (const x of [0, W]) for (const y of [0, H]) { const at = deepUnproject(d, W, H, x, y); if (!at) return Infinity; z = Math.max(z, at.p[2]); }
  const far = Math.acosh(z);
  return far < 5.3 ? far : Infinity;
}

/**
 * Hyperbolic radius needed to walk visible tiles in deep mode (always bounded O(1)!). By the rim (modes 1, 3 and 4) it was 6.6 wherever the
 * window stood until Thu 24 Dec 2026, also where the rim is a dozen windows away and the picture shows four tiles of ∗642: thirteen thousand
 * were walked, told and sent in every picture, and those that lie as high as the window were each drawn as fine as the four.
 */
export function deepViewRadius(d, W, H) {
  if (!d) return 4;
  if (d.mode === 2) return Math.min(5.0, Math.max(0.6, Math.hypot(0.5 * W, 0.5 * H) / Math.max(1, interiorScale(d)) + 0.5));
  const vRef = Math.max(1, d.vRefPx);
  const uSpan = Math.max(W, H) / vRef;
  const vMin = Math.max(3.2 / vRef, 0.004);
  const vMax = Math.max(1, (Math.max(0, d.h0Px) + Math.max(W, H)) / vRef);
  const zBot = (1 + uSpan * uSpan) / vMin;
  const zTop = (1 + uSpan * uSpan + vMax * vMax) / (2 * vMax);
  return Math.min(6.6, Math.acosh(Math.max(1.5, zBot, zTop)), windowReach(d, W, H) + 0.5);
}

/** Corner radius in deep mode (Infinity if rim is in view). */
export function deepCornerRadius(d, W, H) {
  if (!d) return Infinity;
  return d.mode === 2 ? Math.min(6.0, Math.hypot(0.5 * W, 0.5 * H) / Math.max(1, interiorScale(d))) : windowReach(d, W, H);
}

/** The window as a ball of the plane, in the camera's own frame: { c, its middle, r, how far its farthest corner lies from there }; about the camera's own middle and 6.6 out, as far as anything is listed, where the rim is in it. */
export function deepWindow(d, W, H) {
  const at = (x, y) => deepUnproject(d, W, H, x * W, y * H), mid = at(0.5, 0.5), corners = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([x, y]) => at(x, y));
  if (!mid || corners.some((q) => !q)) return { c: [0, 0, 1], r: 6.6 };
  const c = mid.p;
  return { c, r: Math.min(6.6, Math.acosh(Math.max(1, ...corners.map(({ p }) => p[2] * c[2] - p[0] * c[0] - p[1] * c[1])))) };
}
/**
 * The window by which the half-plane's list and the band's leave out what lies beside it (page-scene-reach.js, uhpCullOf; pattern.js, windowOf), told in both as the band tells its own. Past 16 times it stands on the upright line through
 * the camera's middle, high over the rim, however the chart itself is turned. xHalf: how far it goes to either side of that line, by the plane's measure; at: the place in its own middle; S: the px to a unit in it. (By the half-plane's
 * own window, turned as the chart is, the stones and rings of 222∞, ∞∞f and their like went as the zoom passed 16. Until Fri 25 Dec 2026)
 */
export function deepViewport(d, W, H) {
  const at = (x, y) => deepUnproject(d, W, H, x * W, y * H, true)?.p, side = (x, y) => Math.asinh(Math.abs(at(x, y)?.[0] ?? 999));
  return { band: true, upright: false, W, H, cx: W / 2, cy: H / 2, S: Math.max(1, d.mode === 2 ? d.scalePx : d.h0Px), cosA: 1, sinA: 0, xHalf: Math.max(side(0, 0), side(1, 0), side(0, 1), side(1, 1)), at: at(0.5, 0.5) };
}
/** Where the line with the unit normal (n0, n1, n2), or what lies within `beside` of it, is in that ball: [from, to], by the way along it from its point nearest the camera's own middle; null where it is not. */
export function stretchIn({ c, r }, n0, n1, n2, beside = 0) {
  const h = Math.hypot(n0, n1), a = h * c[2] - (n2 * (n0 * c[0] + n1 * c[1])) / h, b = (n0 * c[1] - n1 * c[0]) / h;
  const near = Math.sqrt(Math.max(1, a * a - b * b)), far = Math.cosh(r + beside);
  if (!(far > near)) return null;
  const mid = Math.atanh(-b / a), on = Math.acosh(far / near);
  return [mid - on, mid + on];
}

/**
 * A line's unit normal, or a point of the rim, as a pixel of this camera asks for it (chain-gl-shaders.js, deepBeside), into buf at o. By the rim that is by x, z - y and z + y: the camera stands on its own half-plane
 * there, over which the middle of the disc is so high that of y and z alone the card has no digit left for the last px.
 */
export function writeDeepNormal(buf, o, d, x, y, z) { buf[o] = x; buf[o + 1] = d.mode === 2 ? y : z - y; buf[o + 2] = d.mode === 2 ? z : z + y; }
const spotOut = [0, 0, 0];
/**
 * Where the window shows what lies within a circle of the camera's half-plane, of the radius r about (u, up): a square that holds it, into out: [the middle's x and y, half its side], px. up = 0 is what a line cuts off,
 * and up = r a horocycle's disc. All of the window for a large one (r = Infinity: the rest beside a line), and false where it shows nothing of it.
 */
export function deepSquare(d, W, H, u, up, r, out) {
  const kap = d.mode === 2 ? Infinity : Math.max(0, d.kap) * Math.max(1, d.vRefPx), size = Math.abs(u) + up + r;
  let x0 = 0, x1 = W, y0 = 0, y1 = H;
  // (so near the rim's nearest point the picture hardly bends the half-plane, and the circle is told by a few of its places)
  if (size * (d.mode === 3 ? Math.sqrt(0.5 * kap) : 0.5 * kap) < 0.5) {
    x0 = y0 = Infinity; x1 = y1 = -Infinity;
    for (let i = 0; i < 24; i++) {
      const a = (Math.PI * (i + 0.5)) / 12;
      deepProjectInto(d, W, H, atLocalUhp(u + r * Math.cos(a), Math.max(1e-5 * r, up + r * Math.sin(a))).p, spotOut);
      x0 = Math.min(x0, spotOut[0]); x1 = Math.max(x1, spotOut[0]); y0 = Math.min(y0, spotOut[1]); y1 = Math.max(y1, spotOut[1]);
    }
    const pad = 0.05 * Math.max(x1 - x0, y1 - y0) + 5;
    x0 = Math.max(0, x0 - pad); x1 = Math.min(W, x1 + pad); y0 = Math.max(0, y0 - pad); y1 = Math.min(H, y1 + pad);
  }
  out[0] = 0.5 * (x0 + x1); out[1] = 0.5 * (y0 + y1); out[2] = 0.5 * Math.max(x1 - x0, y1 - y0);
  return x1 > x0 && y1 > y0;
}

/** Does the rim run through a window W x H, or by it? (Far inside, mode 2, it is sixteen windows off at the least.) */
export const deepRimInSight = (d, W, H) => d.mode !== 2 && d.h0Px < 0.5 * Math.hypot(W, H) + 2;
/** The horizon in a window W x H, as a path: the local line or arc of the rim, for its circle's radius may be too large for the canvas's arc. */
export function layDeepRim(ctx, d, W, H) {
  const { nx, ny, h0Px, kap } = d, span = Math.hypot(W, H) + 8;
  const hcx = 0.5 * W + nx * h0Px, hcy = 0.5 * H + ny * h0Px;
  const tx0 = ny, ty0 = -nx; // tangent along rim
  const steps = 24;
  for (let i = 0; i <= steps; i++) {
    const s = -span + (2 * span * i) / steps;
    const eps = kap > 0 && d.mode !== 4 && Math.abs(kap * s) < 0.99
      ? (kap * s * s) / (1 + Math.sqrt(1 - kap * kap * s * s))
      : 0;
    const px = hcx + tx0 * s - nx * eps, py = hcy + ty0 * s - ny * eps;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
}
/** The plane's side of it, as a closed path. */
export function layDeepSide(ctx, d, W, H) {
  const { nx, ny, h0Px } = d, span = Math.hypot(W, H) + 8, hcx = 0.5 * W + nx * h0Px, hcy = 0.5 * H + ny * h0Px, tx0 = ny, ty0 = -nx;
  // (in from the rim as far as the window's far side, however far away the rim is: from the middle of the disc it is 8,400 px at 16.5 times. Until Fri 25 Dec 2026 it was two windows wide
  // from there, and past 16 times this lay outside of the picture: no line, no mark and no name was seen under it)
  const inward = Math.max(0, h0Px) + 2 * span;
  layDeepRim(ctx, d, W, H);
  ctx.lineTo(hcx + tx0 * span - nx * inward, hcy + ty0 * span - ny * inward);
  ctx.lineTo(hcx - tx0 * span - nx * inward, hcy - ty0 * span - ny * inward);
  ctx.closePath();
}

/**
 * How far out the marks' lines go by the rim: 1 over how high a place lies in the camera's own half-plane, where they begin to fade and where they are gone. The chart's own picture
 * lists them 6.6 from its middle, and at 16 times the card lets them go there from 35 px off the disc's rim to 19. Here they are listed to the rim itself, and would crowd into one
 * band of light: so they go out over the same px at every depth. (Klein's chart lists them 5.2 out, a px and a half from its rim.)
 */
export const LINES_FADE = [12.05, 22.35], LINES_FADE_KLEIN = [16.7, 31.1];
/** That height is told in the pane's radius: by so much 1 over a place's height in the camera's own frame is to be taken for it. */
const lowBy = (d) => (d.mode === 2 ? 1 : Math.pow(deepUnit(d) / Math.max(1, d.vRefPx), shareOf(d)));
/**
 * What the window shows of the plane, for the marks that are cut to it: a ball { c, r } about its middle, 24 px larger than it is, and, where the rim is in the window, how far to either
 * side of the camera's own half-plane it goes (`side`) and how high (`high`), a little more than it does. The ball is then about the camera's own middle and as large as the walk of the
 * tiles. Elsewhere the two are endless. (end: past which no line is drawn, LINES_FADE)
 */
export function deepSight(d, W, H) {
  const all = { c: [0, 0, 1], r: 6.6, side: Infinity, high: Infinity, end: (d.mode === 3 ? LINES_FADE_KLEIN : LINES_FADE)[1] / lowBy(d) };
  if (d.mode === 2) return { ...all, r: Math.min(6.6, (Math.hypot(0.5 * W, 0.5 * H) + 24) / interiorScale(d)) };
  const corners = [[0, 0], [W, 0], [0, H], [W, H]], mid = deepUnproject(d, W, H, 0.5 * W, 0.5 * H), at = corners.map(([x, y]) => deepUnproject(d, W, H, x, y));
  if (mid && at.every(Boolean)) {
    const c = mid.p, least = Math.min(...corners.map(([x, y]) => deepPixelScale(d, W, H, x, y)));
    all.r = Math.min(6.6, Math.acosh(Math.max(1, ...at.map(({ p }) => p[2] * c[2] - p[0] * c[0] - p[1] * c[1]))) + 24 / least);
    if (all.r < 6.6) { all.c = c; return all; }
  }
  let side = 0, high = 0;
  for (const [x, y] of corners) {
    const near = deepUnproject(d, W, H, x, y, true), v = near ? 1 / (near.p[2] - near.p[1]) : Infinity;
    side = Math.max(side, near ? Math.abs(near.p[0]) * v : Infinity); high = Math.max(high, v);
  }
  return { ...all, side: 1.15 * side + 0.05, high: 1.3 * high + 0.05 };
}
/** Where the line with the unit normal (n0, n1, n2) is in that ball: [from, to], by the way along it from its point nearest the camera's own middle; null where it is not, or lies past where the lines go (LINES_FADE). */
export function runIn({ c, r, side, end }, n0, n1, n2) {
  if (side < Infinity && Math.abs(n2 - n1) > end) return null;
  // (off: the sinh of how far it passes from the ball's middle. By sinh all along, for far into a zoom the window is a millionth wide, and the cosh of that is 1)
  const off = n0 * c[0] + n1 * c[1] - n2 * c[2], R = Math.sinh(r), h = Math.hypot(n0, n1);
  if (!(R > Math.abs(off))) return null;
  const mid = Math.atanh((n1 * c[0] - n0 * c[1]) / (h * h * c[2] - n2 * (n0 * c[0] + n1 * c[1]))), on = Math.asinh(Math.sqrt(((R - off) * (R + off)) / (1 + off * off)));
  return [mid - on, mid + on];
}
/** Does the stretch between two points lie past `end`, all of it? (wa, wb: 1 over how high the two lie; c: the cosh of the way between them) */
function pastTheLines(wa, wb, c, end) {
  if (!(wa > end && wb > end)) return false;
  return wb >= c * wa || wa >= c * wb || 2 * c * wa * wb - wa * wa - wb * wb > end * end * (c * c - 1);   // (its highest place is an end of it, or lies between them)
}
/**
 * The stretch between the points a and b as far as the window shows it (`sight`: deepSight): { n: the unit normal of its line, s0, s1: from where to where, by the way along that from its
 * point nearest the camera's own middle, turned: a is the end at s1 and b the one at s0 }; null where nothing of it does, or it lies past where the lines go.
 */
export function stretchBetween(sight, a, b) {
  const { c, r, side, high, end } = sight, far = a[2] * b[2] - a[0] * b[0] - a[1] * b[1];
  if (side < Infinity) {
    const wa = a[2] - a[1], wb = b[2] - b[1], ua = a[0] / wa, ub = b[0] / wb;
    if ((ua > side && ub > side) || (ua < -side && ub < -side) || (wa * high < 1 && wb * high < 1) || pastTheLines(wa, wb, far, end)) return null;
  } else if (Math.min(a[2] * c[2] - a[0] * c[0] - a[1] * c[1], b[2] * c[2] - b[0] * c[0] - b[1] * c[1]) > 2 * Math.cosh(r) * far) return null;
  const x = a[1] * b[2] - a[2] * b[1], y = a[2] * b[0] - a[0] * b[2], z = a[1] * b[0] - a[0] * b[1], l = Math.sqrt(x * x + y * y - z * z);
  if (!(l > 0)) return null;
  const n = [x / l, y / l, z / l], run = runIn(sight, n[0], n[1], n[2]);
  if (!run) return null;
  const h = Math.hypot(n[0], n[1]), sa = Math.asinh((n[1] * a[0] - n[0] * a[1]) / h), sb = Math.asinh((n[1] * b[0] - n[0] * b[1]) / h);
  const s0 = Math.max(run[0], Math.min(sa, sb)), s1 = Math.min(run[1], Math.max(sa, sb));
  return s1 > s0 ? { n, s0, s1, turned: sa > sb } : null;
}
/** The point at s on the line with the unit normal n, by the way along it from its point nearest the camera's own middle, into `out`. */
export function pointAlong(n, s, out) {
  const h = Math.hypot(n[0], n[1]), c = Math.cosh(s) / h, t = Math.sinh(s) / h;
  out[0] = n[2] * n[0] * c + n[1] * t; out[1] = n[2] * n[1] * c - n[0] * t; out[2] = h * h * c;
  return out;
}
/** Where the line with the unit normal n runs in the window, from s0 to s1 along it at the most: its places [x, y], px, so many that it lies within a tenth of a px of them. */
export function deepLine(d, W, H, n, sight, s0 = -Infinity, s1 = Infinity) {
  const run = runIn(sight, n[0], n[1], n[2]), lo = run ? Math.max(run[0], s0) : 0, hi = run ? Math.min(run[1], s1) : 0, out = [];
  if (!(hi > lo)) return out;
  const p = [0, 0, 0], q = [0, 0, 0], at = (s) => { deepProjectInto(d, W, H, pointAlong(n, s, p), q); return [q[0], q[1]]; };
  const part = (sa, a, sb, b, k) => {
    const sm = (sa + sb) / 2, m = at(sm), dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy);
    const off = l > 1e-9 ? Math.abs((m[0] - a[0]) * dy - (m[1] - a[1]) * dx) / l : Math.hypot(m[0] - a[0], m[1] - a[1]);
    if (k > 0 && off > 0.1) { part(sa, a, sm, m, k - 1); part(sm, m, sb, b, k - 1); } else out.push(b);
  };
  const from = at(lo), to = at(hi);
  // (four pieces to begin with, but for a short one: a line of the band bends one way and then the other, and has its middle on its chord)
  const N = hi - lo > 1 || Math.hypot(to[0] - from[0], to[1] - from[1]) > 9 ? 4 : 1;
  out.push(from);
  for (let i = 1, a = from; i <= N; i++) {
    const b = i < N ? at(lo + ((hi - lo) * i) / N) : to;
    if (N > 1) part(lo + ((hi - lo) * (i - 1)) / N, a, lo + ((hi - lo) * i) / N, b, 9); else out.push(b);
    a = b;
  }
  return out;
}
/**
 * How large a disc, px, about the camera's own middle would show some place of the window as large as it is here, at the most: by it is told how near the lines to one corner at infinity
 * come to each other (pattern.js, spreadOf).
 */
export function deepRadius(d, W, H) {
  if (d.mode === 2) return 2 * interiorScale(d);
  let most = 0;
  for (const x of [0, W]) for (const y of [0, H]) { const at = deepUnproject(d, W, H, x, y, true); most = Math.max(most, at ? deepPixelScale(d, W, H, x, y) * (1 + at.p[2]) : 0); }
  return most;
}

/**
 * Screen angle (radians, y-down) of the tangent (v0, v1, v2) at local hyperboloid point p: the way the picture goes there along it. (Until Fri 25 Dec 2026 each camera had a formula of
 * its own. The one by the disc's rim turned a mark the wrong way with the rim's bend, by up to 21 degrees at 16 times, and those of Klein's disc and of the band left the bend out.)
 */
export function deepMarkAngle(d, v0, v1, v2, p) {
  const e = 1e-5, a = [0, 0, 0], b = [0, 0, 0];
  deepProjectInto(d, 0, 0, [p[0] + e * v0, p[1] + e * v1, p[2] + e * v2], a);
  deepProjectInto(d, 0, 0, [p[0] - e * v0, p[1] - e * v1, p[2] - e * v2], b);
  return Math.atan2(a[1] - b[1], a[0] - b[0]);
}

/** The point that the disc, or Klein's (chartId 2), shows at (u, v), its u^2 + v^2 held in at r2. */
function interiorPoint(chartId, u, v, r2) {
  if (chartId === KLEIN_ID) { const pz = 1 / Math.sqrt(1 - r2); return [u * pz, v * pz, pz]; }
  const k = 1 / (1 - r2);
  return [2 * u * k, 2 * v * k, (1 + r2) * k];
}

/** The camera d as it is entered by the motion T, with its frame stood where deepStood has it. */
function entered(d, T) {
  const deep = deepStood({ ...d, unitPx: d.vRefPx });
  return { deep, T_enter: d.mode === 2 ? T : mul(T, deepRise(d, deep)) };
}
/**
 * Compute exact deep state and picture->old-picture matrix T_enter so that:
 *   q_old = T_enter * q_loc
 *   => caller calls shift(m, inv(T_enter)) and settleAll()!
 */
export function enterDeepFromChart(G, W, H, logZ) {
  const mw = Math.max(W, H, 100);
  const vRefBase = Math.max(10, G.RpxBase || G.SBase || 0.45 * Math.min(W, H));
  if (G.chartId === UHP_ID) {
    const h0Px = G.y0 - 0.5 * H;
    const S = G.SBase * Math.exp(logZ);
    const interior = h0Px > DEEP_RIM_FACTOR * mw;
    return entered({
      mode: interior ? 2 : 1, chartId: UHP_ID, nx: 0, ny: 1, h0Px, kap: 0, vRefPx: vRefBase,
      logZ, logScalePx: Math.log(Math.max(1, h0Px)), scalePx: Math.max(1, h0Px),
    }, mul(rot(-G.uhpAngle), mul(uhpTranslate((0.5 * W - G.cx) / S), ty(Math.log((interior ? h0Px : vRefBase) / S)))));
  }
  if (G.chartId === BAND_ID) {
    // Band: nearest of top/bottom (landscape) or left/right (portrait)
    const S = G.SBase * Math.exp(logZ);
    const dTop = G.upright ? (0.5 * W - G.xLeft) : (0.5 * H - G.yTop);
    const dBot = G.upright ? (G.xRight - 0.5 * W) : (G.y0 - 0.5 * H);
    const nearBot = dBot <= dTop;
    const h0Px = nearBot ? dBot : dTop;
    const kap = 1 / S;
    const nx = G.upright ? (nearBot ? 1 : -1) : 0;
    const ny = G.upright ? 0 : (nearBot ? 1 : -1);
    const bx0 = G.upright ? (G.cy - 0.5 * H) / S : (0.5 * W - G.cx) / S;
    if (h0Px > DEEP_RIM_FACTOR * mw) {
      const by0 = G.upright ? (G.cx - 0.5 * W) / S : (G.cy - 0.5 * H) / S;
      const p0 = bandPoint(bx0, Math.max(-1.568, Math.min(1.568, by0)));
      const scalePx = S * Math.cos(by0);
      // Tangent frame aligned with band orientation:
      const bRot = G.upright ? Math.PI * 0.5 : 0;
      return entered({
        mode: 2, chartId: BAND_ID, nx, ny,
        h0Px, kap, vRefPx: vRefBase, logZ, logScalePx: Math.log(Math.max(1, scalePx)), scalePx: Math.max(1, scalePx),
      }, mul(fromOriginNoTurn(p0), rot(bRot)));
    }
    // Align band edge to local UHP: the band's own lower edge stands at the south pole, its upper one at the north
    const phi = nearBot ? 0 : Math.PI;
    // In band coords, p_edge(x, y) maps to UHP rotated by phi and scaled by (kap * vRefBase / 2)
    return entered({ mode: 4, chartId: BAND_ID, nx, ny, h0Px, kap, vRefPx: vRefBase, logZ }, mul(slideX(bx0), mul(rot(phi), ty(Math.log((kap * vRefBase) / 2)))));
  }
  // Disc (0) or Klein (2)
  const Rpx = G.RpxBase * Math.exp(logZ);
  const kap = 1 / Rpx;
  const dxc = 0.5 * W - G.cx, dyc = 0.5 * H - G.cy;
  const distC = Math.hypot(dxc, dyc);
  const nx = distC > 1e-9 ? dxc / distC : 0;
  const ny = distC > 1e-9 ? dyc / distC : 1;
  const h0Px = Rpx - distC;
  if (h0Px > DEEP_RIM_FACTOR * mw) {
    // Strictly interior: move viewport center to local origin (0, 0, 1).
    const u0 = dxc / Rpx, v0 = -dyc / Rpx;
    const r2 = Math.min(0.999999, u0 * u0 + v0 * v0);
    const scalePx = G.chartId === KLEIN_ID ? Rpx * (1 - r2) : 0.5 * Rpx * (1 - r2);
    return entered({
      mode: 2, chartId: G.chartId, nx, ny, h0Px, kap, vRefPx: vRefBase,
      logZ, logScalePx: Math.log(Math.max(1, scalePx)), scalePx: Math.max(1, scalePx),
    }, fromOriginNoTurn(interiorPoint(G.chartId, u0, v0, r2)));
  }
  const phi = Math.atan2(nx, ny);
  const mode = G.chartId === KLEIN_ID ? 3 : 1;
  return entered({ mode, chartId: G.chartId === KLEIN_ID ? KLEIN_ID : DISC_ID, nx, ny, h0Px, kap, vRefPx: vRefBase, logZ }, mul(rot(phi), ty(shareOf({ mode }) * Math.log(0.5 * kap * vRefBase))));
}

function fromOriginNoTurn(p) {
  // Pure hyperbolic boost mapping (0, 0, 1) -> p without rotation (same as disc straight slide).
  const c = p[2], d = 1 + c;
  return [
    1 + (p[0] * p[0]) / d, (p[0] * p[1]) / d, p[0],
    (p[0] * p[1]) / d, 1 + (p[1] * p[1]) / d, p[1],
    p[0], p[1], c,
  ];
}

/**
 * What another chart has to open on to show what this picture has in its middle:
 *   T      `q_old = T * q_new`: that place stands in the chart's own middle, the way up it stood here
 *   scale  the CSS px to the plane's unit there
 * Where the middle of the picture lies beyond the rim, or on it, it is the place a tenth of the picture inside of the rim.
 */
export function deepMiddle(d, W, H) {
  const still = { T: I3.slice(), scale: interiorScale(d) };                // (mode 2: its frame stands in the middle, upright)
  if (d.mode === 2) return still;
  const at = middleFrame(d, Math.max(0.1 * Math.min(W, H), d.h0Px));
  return at.T.every(Number.isFinite) ? at : still;                          // (a pointer beyond the rim leaves the plane behind, without end)
}

/**
 * The same camera for what has to tell a part of a px in single precision (the fluid's fine window): { vRef, S }, the reference height by which
 * deepScreenToQBy stands the middle of the picture in the middle of its frame, and the way from there to the camera's own frame. The two
 * are one but by the rim, where that frame stands a pane's radius over it and the picture's middle may be lower (standHigh). (Until Sun 27 Dec 2026 it stood so everywhere, and with the rim 16 windows away what its numbers leave of a px was noise.)
 */
export function deepNear(d, W, H) {
  const at = d.mode === 2 ? null : byTheRim(d, 0, Math.max(0.1 * Math.min(W, H), d.h0Px), true);
  if (!at) return { vRef: Math.max(1, d.vRefPx), S: I3 };
  const v = at.p[1] + at.p[2];                                              // (how high it stands in the camera's own half-plane)
  return { vRef: Math.max(1, d.vRefPx) * (d.mode === 3 ? v * v : v), S: ty(Math.log(v)) };
}

/**
 * Of a camera near the rim, the place eps px inside of the rim's nearest point: { T: the motion that stands it in the middle of a
 * frame that is as upright as the picture is (this camera's own stands on the rim, wherever on the screen that is), scale }.
 */
function middleFrame(d, eps) {
  const at = byTheRim(d, 0, eps, true);
  return { T: mul(at ? fromOriginNoTurn(at.p) : I3, rot(-Math.atan2(d.nx, d.ny))), scale: rimScale(d, 0, eps) };
}

/**
 * Convert deep camera back to standard (viewOffX, viewOffY, T_exit) when logZ <= DEEP_EXIT_LOG_Z, at the zoom it stands at: its
 * lengths (h0Px) are of that zoom, and with another they put the middle of the picture outside the plane. fitW: as wide as the
 * picture is beside the card (chartGeom), in whose middle the disc and Klein's stand with no offset.
 * `q_old = T_exit * q_new` (so caller shifts m by inv(T_exit)).
 */
export function exitDeepToChart(d, W, H, RpxBase, SBase, fitW = W) {
  if (d.chartId === UHP_ID) {
    // (the half-plane has no offset: its rim's height goes by its zoom, chart.js, and this is the zoom that leaves the rim where it stands)
    const z = Math.max(1, 1 + (d.h0Px - 0.5 * H) / SBase);
    return { logZ: Math.log(z), zoom: z, viewOffX: 0, viewOffY: 0, T_exit: ty(Math.log((SBase * z) / Math.max(1, d.mode === 2 ? d.h0Px : d.vRefPx))) };
  }
  const z = Math.exp(d.logZ);
  const Rpx = RpxBase * z;
  const distC = Rpx - d.h0Px;
  const cx = 0.5 * W - distC * d.nx;
  const cy = 0.5 * H - distC * d.ny;
  const viewOffX = (cx - 0.5 * fitW) / RpxBase;
  const viewOffY = (cy - 0.5 * H) / RpxBase;
  if (d.mode === 2) {
    const u0 = (0.5 * W - cx) / Rpx, v0 = -(0.5 * H - cy) / Rpx;
    const p0 = interiorPoint(d.chartId, u0, v0, Math.min(0.99999, u0 * u0 + v0 * v0));
    return { logZ: d.logZ, zoom: z, viewOffX, viewOffY, T_exit: inv(fromOriginNoTurn(p0)) };
  }
  const vRef = Math.max(1, d.vRefPx), onBand = d.chartId === BAND_ID;
  const k = d.chartId === KLEIN_ID ? Math.sqrt(0.5 * (1 / Rpx) * vRef) : vRef / (2 * (onBand ? SBase * z : Rpx));
  const T_exit = inv(mul(rot(onBand ? (d.nx + d.ny > 0 ? 0 : Math.PI) : Math.atan2(d.nx, d.ny)), ty(Math.log(k))));
  return { logZ: d.logZ, zoom: z, viewOffX: onBand ? 0 : viewOffX, viewOffY: onBand ? 0 : viewOffY, T_exit };
}

/**
 * The camera for a pane in which the chart has a unit of `unit` px at a zoom of 1 (the disc's radius; the band's own), and in which a strip stands `upright`: its lengths go with the pane, about the middle of it, as the whole
 * picture's do below 16 times. The same camera where nothing has changed. (Its radius, 1 / kap, stayed that of the size before, until the next step of a zoom took the new one: there the picture leapt, by 850 px as a laptop at 22
 * times had gone to the whole screen. The half-plane tells its zoom by the disc's radius too, unitPx: with the one of the pane before, a link that was made after the change opened another picture, until Sun 27 Dec 2026.)
 * By its rim the camera's frame is told from the strip's edge, and the picture turns with the strip. Far inside (mode 2) it stands upright on the screen, and only the way to the edge would turn: zoomed out again the picture lay across
 * its strip, off its own line for good. There the page turns the picture, and the way to the edge with it (page-camera.js, standInPane).
 * `mid`, where the camera has one, is where the picture's own middle stood from the pane's as the camera was told, px: the page takes the picture aside by what that has changed.
 */
export function deepInPane(d, unit, upright) {
  const own = deepUnit(d), by = d.chartId === UHP_ID ? unit / own : d.kap * unit * Math.exp(d.logZ), turned = d.chartId === BAND_ID && d.mode !== 2 && upright !== Math.abs(d.nx) > 0.5;
  if (!(by > 0 && by < Infinity) || (Math.abs(by - 1) < 1e-9 && !turned)) return d;
  const { logH0 } = d, log = Math.log(by);
  return { ...d, unitPx: by * own, h0Px: by * d.h0Px, kap: d.kap / by, vRefPx: by * d.vRefPx, scalePx: by * d.scalePx, logScalePx: d.logScalePx + log, ...(Number.isFinite(d.mid) ? { mid: by * d.mid } : null), ...(Number.isFinite(logH0) ? { logH0: logH0 + log } : null), ...(turned ? { nx: d.ny, ny: d.nx } : null) };
}

/** The most px that a chart's own unit has where a part of a px can still be told by it in single precision. */
const CHART_MOST_PX = 1.5e6;
/**
 * The picture of this camera as its chart alone would tell it, for what carries the whole of it by one motion (the passes of the fluid's shutter):
 * { G, T }, the chart with its rim where that stands outside of the window (the fields of chartGeom, chart.js), and the way from its frame to the
 * camera's. Far inside it is the disc about the picture's own middle. null where the chart is too large for the card's numbers, and where a strip lies across the way that the pane has it.
 */
export function deepAsChart({ deep: d }, W, H) {
  const bare = { W, H, cx: 0.5 * W, cy: 0.5 * H, Rpx: 1, y0: H, S: 1, uhpAngle: 0, cosA: 1, sinA: 0, upright: H > W };
  if (d.mode === 2) { const s = interiorScale(d); return { G: { ...bare, chartId: DISC_ID, Rpx: 2 * s, originScale: s }, T: I3 }; }
  if (d.chartId === UHP_ID) { const S = Math.max(1, d.vRefPx); return { G: { ...bare, chartId: UHP_ID, y0: d.h0Px + 0.5 * H, S, originScale: S }, T: I3 }; }
  // (its radius is the camera's own, of its last zoom: the pane may have been made another size since. By the pane's radius a drag was smeared too little or too much there, and in a pane of less than half the size the whole picture lay outside
  // of the disc that was told, and was thrown away. And the passes tell by the pane's shape whether a strip stands upright: one that lies the other way, for the pane was turned, has no chart for them)
  const onBand = d.chartId === BAND_ID, unit = 1 / d.kap;
  if (!(unit < CHART_MOST_PX) || (onBand && bare.upright !== Math.abs(d.nx) > 0.5)) return null;
  const base = unit / Math.exp(d.logZ), { viewOffX, viewOffY, T_exit: T } = exitDeepToChart(d, W, H, base, base);
  if (onBand) { const off = d.h0Px - 0.5 * Math.PI * unit; return { G: { ...bare, chartId: BAND_ID, cx: 0.5 * W + off * d.nx, cy: 0.5 * H + off * d.ny, S: unit, uhpAngle: 0.5 * Math.PI, cosA: 0, sinA: 1, originScale: unit }, T }; }
  return { G: { ...bare, chartId: d.chartId, cx: 0.5 * W + viewOffX * base, cy: 0.5 * H + viewOffY * base, Rpx: unit, originScale: d.chartId === KLEIN_ID ? unit : 0.5 * unit }, T };
}

/** The way to the nearest point of the rim, (nx, ny), turned by an angle. */
function turnedBy(d, by) {
  const c = Math.cos(by), s = Math.sin(by), x = d.nx * c + d.ny * s, y = d.ny * c - d.nx * s, l = Math.hypot(x, y) || 1;
  return [x / l, y / l];
}

/**
 * What is upright in a chart turns against the plane's own slides: by this much of the way along the rim, in its distance from
 * there, `deep` of the chart's units (from the rim to the middle of the disc: 1). By the rim all of it, along a radius nothing.
 */
function leanAt(chartId, deep) {
  if (!(deep > 1e-12)) return chartId === KLEIN_ID ? 0 : 1;
  if (chartId === BAND_ID) return deep / Math.tan(deep);
  if (chartId === KLEIN_ID) return deep / Math.max(1e-9, 1 - deep) * (1 / Math.sqrt(deep * (2 - deep)) - 1);
  return 2 * (1 - deep) / (2 - deep);
}
/**
 * The rim after a zoom by f about the place (dx, dy) from the middle, for the camera inside, which does not see it and needs it on
 * the way back out: { logH0, the logarithm of how far it is (a number at any depth), nx, ny, which way }, and { turn }, by how
 * much the picture turns with the chart's upright. unit: px to the chart's own unit at a zoom of 1, its radius for the disc.
 */
function rimFarOff(d, f, dx, dy, unit) {
  const was = Number.isFinite(d.logH0) ? d.logH0 : Math.log(Math.max(1, d.h0Px)), g = (1 - 1 / f) * Math.exp(-was);
  const up = 1 - g * (dx * d.nx + dy * d.ny), along = g * (dx * d.ny - dy * d.nx);
  const deep = d.chartId === UHP_ID ? 0 : Math.exp(was - d.logZ) / unit, bend = d.chartId === BAND_ID ? 0 : deep;
  const [nx, ny] = turnedBy(d, Math.atan2(bend * along, 1 - bend * up));
  const far = (2 * up - bend * (up * up + along * along)) / (1 + Math.hypot(bend * along, 1 - bend * up));
  return { nx, ny, turn: along * leanAt(d.chartId, deep), logH0: was + Math.log(f) + Math.log(far) };
}

/**
 * Step deep camera by incremental `dLogZ` around CSS pixel `(ax, ay)`.
 * Returns `{ deep, S_picToOld }` where `q_old = S_picToOld * q_new`
 * (caller calls `shift(m, inv(S_picToOld))` and `settleAll()`).
 * stays: it is the same camera after it, by the rim or far inside, however far off the rim is then.
 */
export function stepDeepZoom(d, W, H, dLogZ, ax, ay, RpxBase, SBase, stays = false) {
  if (!d || !Number.isFinite(dLogZ) || Math.abs(dLogZ) < 1e-12) {
    return { deep: d, S_picToOld: I3.slice() };
  }
  const f = Math.exp(dLogZ);
  const nextLogZ = d.logZ + dLogZ;
  const mw = Math.max(W, H, 100);
  const baseUnit = d.chartId === UHP_ID || d.chartId === BAND_ID ? SBase : RpxBase;
  const kapNew = d.chartId === UHP_ID ? 0 : Math.exp(-nextLogZ) / Math.max(1, baseUnit);
  const vRef = Math.max(1, d.vRefPx);
  const px = Number.isFinite(ax) ? ax : 0.5 * W;
  const py = Number.isFinite(ay) ? ay : 0.5 * H;
  const dx = px - 0.5 * W, dy = py - 0.5 * H;

  if (d.mode === 2) {
    // Strictly interior conformal tangent/disc frame: anchor at (dx, dy), scale by f.
    const nextLogScale = d.logScalePx + dLogZ;
    const nextScale = Math.exp(Math.min(DEEP_MAX_LOG_Z_EXP, nextLogScale));
    const sOld = interiorScale(d);
    const uShift = (1 - 1 / f) * (dx / (2 * sOld));
    const vShift = (1 - 1 / f) * (-dy / (2 * sOld));
    const r2S = uShift * uShift + vShift * vShift;
    const { turn, ...rim } = rimFarOff(d, f, dx, dy, Math.max(1, baseUnit));
    const next = {
      ...d,
      ...rim,
      h0Px: Math.exp(Math.min(DEEP_MAX_LOG_Z_EXP, rim.logH0)),
      kap: kapNew,
      logZ: nextLogZ,
      logScalePx: nextLogScale,
      scalePx: nextScale,
    };
    const S_picToOld = (r2S > 1e-30 && r2S < 0.999 && Number.isFinite(r2S))
      ? mul(fromOriginNoTurn([(2 * uShift) / (1 - r2S), (2 * vShift) / (1 - r2S), (1 + r2S) / (1 - r2S)]), turnAbout(deepUnproject(next, W, H, px, py).p, turn))
      : I3.slice();
    if (!stays && dLogZ < 0 && next.h0Px <= DEEP_RIM_EXIT_FACTOR * mw) {
      return heldAt(px, py, d, promoteMode2To1(next, S_picToOld), W, H);
    }
    return { deep: next, S_picToOld };
  }

  // Modes 1 (disc/uhp), 3 (klein), 4 (band)
  const txA = dx * d.ny - dy * d.nx;
  const epsA = d.h0Px - (dx * d.nx + dy * d.ny);
  const tShift = (f - 1) * txA;
  const hRaw = d.h0Px + (f - 1) * epsA;

  let way = [d.nx, d.ny], hNew = hRaw, dTheta = 0;
  if ((d.mode === 1 || d.mode === 3) && kapNew > 0) {
    // (from the disc's own middle every way to the rim is as long. Until Fri 25 Dec 2026 the last digit chose one there, and a zoom about the middle of the opening view turned the camera's
    // frame right round, seven units in one step: on 15 of the catalogue's surfaces no tile was found under it, and the picture was empty, its print and its marks. Until the day after it went on so where the page
    // had been loaded again: the six digits by which an address tells the zoom and the rim put the disc's middle a hundredth of a px off. A fortieth of a px is taken for none)
    const inward = 1 - kapNew * hRaw, aside = kapNew * tShift;
    dTheta = Math.hypot(inward, aside) < 2e-6 ? 0 : Math.atan2(aside, inward);
    way = turnedBy(d, dTheta);
    hNew = rationalRimHeight(tShift, hRaw, kapNew);
  }

  // Compute exact O(1) hyperbolic motion S_picToOld mapping q_new -> q_old. The local frame stands on the rim, sigma of it to
  // the chart's own unit (enterDeepFromChart), and the zoom takes the nearest point of the rim along it: by the angle dTheta
  // round the disc and Klein's disc, by a slide along the band. Seen from the local frame that is the motion with sigma
  // taken out and put back; where sigma is nothing any more, a slide along the straight rim.
  const own = d.mode === 3 ? 0.5 : 1, sigma = Math.pow(0.5 * Math.max(0, d.kap) * vRef, own);
  let along;
  if (!(sigma > 1e-12)) along = uhpTranslate(d.mode === 3 ? 0 : tShift / (f * vRef));
  else if (d.mode === 4) { const h = 0.5 * tShift * kapNew; along = sl2ToO21(Math.cosh(h), Math.sinh(h) / sigma, Math.sinh(h) * sigma, Math.cosh(h)); }
  else { const h = 0.5 * dTheta; along = sl2ToO21(Math.cos(h), Math.sin(h) / sigma, -Math.sin(h) * sigma, Math.cos(h)); }
  // (and the frame goes up with the picture's middle, as far as that goes from the rim: a zoom about it leaves the view as it is)
  const next = deepStood({ ...d, nx: way[0], ny: way[1], h0Px: hNew, kap: kapNew, logZ: nextLogZ });
  const S_picToOld = tidy(mul(along, deepRise(d, next, dLogZ)));

  // Promote smoothly to interior tangent mode if the rim has moved > 4 * max(W, H) offscreen
  if (!stays && dLogZ > 0 && hNew > DEEP_RIM_FACTOR * mw) {
    return heldAt(px, py, d, promoteMode1To2(next, S_picToOld), W, H);
  }
  return { deep: next, S_picToOld };
}

/**
 * The picture (tx, ty) px farther right and down, in the same pane and as near: { deep, S_picToOld }, as of a step of the zoom. For a zoom in about one place of the screen and out again about another is no more than that, whatever the chart
 * and wherever its rim. (Both by the camera that it is: with the rim eight windows off the way in went over to the one far inside, which draws Klein's disc as another picture, and that stood up to 480 px beside.)
 */
export function stepDeepAside(d, W, H, tx, ty, RpxBase, SBase) {
  const into = stepDeepZoom(d, W, H, Math.LN2, 0.5 * W - tx, 0.5 * H - ty, RpxBase, SBase, true), out = stepDeepZoom(into.deep, W, H, -Math.LN2, 0.5 * W + tx, 0.5 * H + ty, RpxBase, SBase, true);
  return { deep: { ...out.deep, logZ: d.logZ }, S_picToOld: mul(into.S_picToOld, out.S_picToOld) };
}

/** A change of camera from d, with what stood at (px, py) there still: only round the middle of the picture do the two draw the plane alike. */
function heldAt(px, py, d, { deep, S_picToOld: S }, W, H) {
  const was = deepUnproject(d, W, H, px, py), at = deepUnproject(deep, W, H, px, py);
  if (!was || !at) return { deep, S_picToOld: S };
  // (slid in the frame that has the place near its middle, and by two half turns, which are as good for the shortest slide)
  const slid = (a, b) => mul(halfTurn(unitPt([a[0] + b[0], a[1] + b[1], a[2] + b[2]])), halfTurn(unitPt(a)));
  const held = at.p[2] < was.p[2] ? mul(S, slid(at.p, apply(inv(S), was.p))) : mul(slid(apply(S, at.p), was.p), S);
  return { deep, S_picToOld: tidy(held) };
}

// (the interior camera, mode 2, has its frame in the middle of the picture, and upright)
function promoteMode1To2(d, S_soFar) {
  const { T, scale } = middleFrame(d, d.h0Px), scalePx = Math.max(1, scale);
  return {
    deep: {
      ...d,
      mode: 2,
      vRefPx: deepUnit(d),
      logH0: Math.log(d.h0Px),
      logScalePx: Math.log(scalePx),
      scalePx,
    },
    S_picToOld: tidy(mul(S_soFar, T)),
  };
}

function promoteMode2To1(d, S_soFar) {
  const deep = deepStood({ ...d, mode: d.chartId === KLEIN_ID ? 3 : d.chartId === BAND_ID ? 4 : 1 });
  return { deep, S_picToOld: tidy(mul(S_soFar, inv(middleFrame(deep, deep.h0Px).T))) };
}

/**
 * Shared GLSL snippet providing cancellation-free deep-zoom hyperbolic chart projection
 * across fluid-shaders-display.js, domain-gl.js, pixel-place.js (the Waves and the Ripples), fluid-shock-gl.js, and chain-gl.
 *
 * When `uDeepAxis.z == 0.0`, callers fall through verbatim to their existing code path.
 */
export const DEEP_H_UNIFORMS_GLSL = `
uniform vec4 uDeepAxis; // (nx, ny, mode, low): mode 0=off, 1=disc/uhp UHP, 2=tangent, 3=klein UHP, 4=band UHP; low: what the marks' lines fade by, lowBy
uniform vec4 uDeepRim;  // (h0Px, kap, vRefPx, scalePx)
`;

export const DEEP_H_FUNCS_GLSL = `
float deepDistRimAt(vec2 pos, vec2 sizePx) {
  int dm = int(uDeepAxis.z + 0.5);
  if (dm == 2) return -1e6;
  vec2 d = pos - 0.5 * sizePx;
  vec2 n = uDeepAxis.xy;
  float tx = d.x * n.y - d.y * n.x;
  float eps = uDeepRim.x - (d.x * n.x + d.y * n.y);
  if (dm == 4 || uDeepRim.y <= 0.0) return -eps;
  float kap = uDeepRim.y;
  float r2 = tx * tx + eps * eps;
  float numer = eps - 0.5 * kap * r2;
  float denSqrt = sqrt(max(0.0, 1.0 - 2.0 * kap * eps + kap * kap * r2));
  return -(2.0 * numer) / (1.0 + denSqrt);
}
float deepPxPerUnitAt(vec2 pos, vec2 sizePx) {
  int dm = int(uDeepAxis.z + 0.5);
  if (dm == 2) return max(1.0, uDeepRim.w);
  vec2 d = pos - 0.5 * sizePx;
  vec2 n = uDeepAxis.xy;
  float tx = d.x * n.y - d.y * n.x;
  float eps = uDeepRim.x - (d.x * n.x + d.y * n.y);
  float kap = max(0.0, uDeepRim.y);
  if (dm == 4) {
    float ek = clamp(eps * kap, 0.0, 3.14159265);
    return max(0.12, kap > 1e-6 ? sin(ek) / kap : eps);
  }
  float numer = max(0.12, eps - 0.5 * kap * (tx * tx + eps * eps));
  if (dm == 3) return max(0.12, kap > 1e-12 ? sqrt(2.0 * numer / kap) : numer);
  return numer;
}
// (by the rim the frame is a half-plane, in which the place vRef px over it stands at the height 1)
vec2 deepUvBy(vec2 pos, vec2 sizePx, float vRef) {
  int dm = int(uDeepAxis.z + 0.5);
  vec2 d = pos - 0.5 * sizePx;
  vec2 n = uDeepAxis.xy;
  float tx = d.x * n.y - d.y * n.x;
  float eps = uDeepRim.x - (d.x * n.x + d.y * n.y);
  float kap = max(0.0, uDeepRim.y);
  if (dm == 1) {
    float halfK = 0.5 * kap;
    float r2 = tx * tx + eps * eps;
    float numer = eps - halfK * r2;
    float a = 1.0 - halfK * eps;
    float b = halfK * tx;
    float invD2 = 1.0 / max(1e-12, a * a + b * b);
    return vec2((tx * invD2) / vRef, max(1e-4, (numer * invD2) / vRef));
  }
  if (dm == 3) {
    float r2 = tx * tx + eps * eps;
    float numer = max(1e-3, eps - 0.5 * kap * r2);
    float denK = max(1e-6, 2.0 - kap * eps);
    float sqR = sqrt(vRef);
    return vec2((sqrt(2.0 * kap) * tx) / (denK * sqR), max(1e-4, (2.0 * sqrt(numer)) / (denK * sqR)));
  }
  float epsC = max(1e-2, eps);
  float ek = clamp(epsC * kap, 0.0, 3.1414);
  float xk = clamp(tx * kap, -12.0, 12.0);
  float denom = max(1e-6, cosh(xk) + cos(ek));
  float sincX = abs(xk) < 1e-3 ? (1.0 + xk * xk * (1.0 / 6.0)) : sinh(xk) / xk;
  float sincE = abs(ek) < 1e-3 ? (1.0 - ek * ek * (1.0 / 6.0)) : sin(ek) / ek;
  return vec2((2.0 * tx * sincX) / (denom * vRef), max(1e-4, (2.0 * epsC * sincE) / (denom * vRef)));
}
vec3 deepScreenToQBy(vec2 pos, vec2 sizePx, float vRef) {
  if (int(uDeepAxis.z + 0.5) == 2) {
    vec2 d = pos - 0.5 * sizePx;
    float s = max(1.0, uDeepRim.w);
    vec2 u = vec2(d.x / (2.0 * s), -d.y / (2.0 * s));
    float r2 = dot(u, u);
    if (r2 >= 0.999) { u *= inversesqrt(r2) * sqrt(0.999); r2 = 0.999; }
    float k = 1.0 / max(1e-4, 1.0 - r2);
    return vec3(2.0 * u * k, (1.0 + r2) * k);
  }
  vec2 uv = deepUvBy(pos, sizePx, vRef);
  float ur2 = dot(uv, uv);
  return vec3(uv.x / uv.y, (ur2 - 1.0) / (2.0 * uv.y), (ur2 + 1.0) / (2.0 * uv.y));
}
vec3 deepScreenToQPic(vec2 pos, vec2 sizePx) { return deepScreenToQBy(pos, sizePx, max(1.0, uDeepRim.z)); }
`;

export const DEEP_H_PROJECT_GLSL = `
// (where the place (u, v) of that half-plane is shown, and how many px the plane's unit has there)
vec2 deepFromUv(float u, float v, vec2 sizePx, out float k) {
  int dm = int(uDeepAxis.z + 0.5);
  float vRef = max(1.0, uDeepRim.z);
  float kap = max(0.0, uDeepRim.y);
  float tx = 0.0, eps = 0.0;
  if (dm == 1) {
    float Ux = u * vRef, Uy = v * vRef;
    float halfK = 0.5 * kap;
    float A = 1.0 + halfK * Uy, B = -halfK * Ux;
    float invM = 1.0 / max(1e-12, A * A + B * B);
    tx = (Ux * A + Uy * B) * invM;
    eps = (Uy * A - Ux * B) * invM;
    k = max(0.0, Uy * invM);
  } else if (dm == 3) {
    float sqR = sqrt(vRef);
    float sk = sqrt(0.5 * kap) * sqR;
    float us = u * sk, vs = v * sk;
    float r2 = us * us + vs * vs;
    float invK = kap > 1e-12 ? 1.0 / kap : 1.0;
    tx = ((2.0 * us) / (1.0 + r2)) * invK;
    eps = ((2.0 * r2) / (1.0 + r2)) * invK;
    float w = (2.0 * vs) / (1.0 + r2);
    k = w * sqrt(w) * invK;
  } else {
    float halfK = 0.5 * kap;
    float ur = halfK * u * vRef, vr = halfK * v * vRef;
    float r2 = ur * ur + vr * vr;
    float xVal = atanh(clamp((2.0 * ur) / (1.0 + r2), -0.9999, 0.9999));
    float eVal = atan(2.0 * vr, 1.0 - r2);
    if (eVal < 0.0) eVal += 3.14159265;
    if (kap > 1e-6) {
      tx = xVal / kap;
      eps = eVal / kap;
      k = sin(eVal) / kap;
    } else {
      tx = u * vRef;
      eps = v * vRef;
      k = v * vRef;
    }
  }
  vec2 n = uDeepAxis.xy;
  return 0.5 * sizePx + vec2(tx * n.y + (uDeepRim.x - eps) * n.x, -tx * n.x + (uDeepRim.x - eps) * n.y);
}
vec2 deepProject(vec3 p, vec2 sizePx, out float k) {
  if (int(uDeepAxis.z + 0.5) == 2) {
    float s = max(1.0, uDeepRim.w);
    k = (2.0 * s) / max(1.0, 1.0 + p.z);
    return vec2(0.5 * sizePx.x + k * p.x, 0.5 * sizePx.y - k * p.y);
  }
  float den = p.y > 0.0
    ? (1.0 + p.x * p.x) / max(1e-6, p.z + p.y)
    : max(1e-6, p.z - p.y);
  return deepFromUv(p.x / den, 1.0 / den, sizePx, k);
}
/**
 * How many px the plane's unit has at the place pos of Klein's disc along the way bn on the screen, k the mean of the two scales there (deepProject): R w^2 toward the rim and R w along it, w = sqrt(1 - r^2). Far from
 * the rim (2) the camera has one for every way.
 */
float deepKleinAcross(vec2 pos, vec2 sizePx, vec2 bn, float k) {
  float kap = uDeepRim.y;
  if (uDeepAxis.z < 2.5 || kap <= 1e-12) return k;
  vec2 out1 = kap * (pos - 0.5 * sizePx) + (1.0 - kap * uDeepRim.x) * uDeepAxis.xy;
  float w = pow(max(1e-12, k * kap), 2.0 / 3.0), c = dot(bn, out1) / max(1e-6, length(out1));
  return (w / kap) * sqrt(w * w * c * c + max(0.0, 1.0 - c * c));
}
`;

/** Hand a renderer the deep camera; where there is none, zeros (`uDeepAxis.z == 0` disables deep mode). */
export function bindDeepUniforms(gl, u, G) {
  if (!u || (u.uDeepAxis == null && u.uDeepRim == null)) return false;
  const d = G && G.deep ? G.deep : null;
  if (u.uDeepAxis != null) {
    if (d) gl.uniform4f(u.uDeepAxis, d.nx, d.ny, d.mode, lowBy(d));
    else gl.uniform4f(u.uDeepAxis, 0, 1, 0, 0);
  }
  if (u.uDeepRim != null) {
    if (d) gl.uniform4f(u.uDeepRim, d.h0Px, d.kap, Math.max(1, d.vRefPx), d.mode === 2 ? Math.max(1, d.scalePx) : 0);
    else gl.uniform4f(u.uDeepRim, 0, 0, 0, 0);
  }
  return !!d;
}

/**
 * Serialize deep camera state for URL hash sharing (`lz`, `dr`, `da`, `dm`, `dp`). exact: with ten places, for an open tile that a hand has slid lies by this view (page-address.js; in six it lay a px aside at 30 times).
 * The view itself (`dm`) has as many as the picture asks for, six at the least: so that a place comes back to within a part of a px. In six at every depth an address that was made a million times in opened 130 to 300 px away until
 * Fri 25 Dec 2026, and at 66 million times thousands.
 */
export function encodeDeepUrlParams(d, stView, colorPerm = null, baseUnit = 400, exact = false) {
  if (!d) return [];
  // (by the rim an address tells the view from the pane's radius over it, wherever the frame stands: as it did when that was the frame's own height)
  const told9 = stView?.length === 9, most = told9 ? Math.max(1, ...stView.map(Math.abs)) : 1;
  if (told9 && d.mode !== 2 && d.vRefPx !== baseUnit) stView = mul(deepRise({ ...d, vRefPx: baseUnit }, d), stView);
  const unit = Math.max(1, baseUnit), least = exact ? 10 : 6, tell = (v, places) => String(Math.round(v * 10 ** places) / 10 ** places), told = (v) => tell(v, least);
  const parts = ['lz=' + told(d.logZ)];
  parts.push('dr=' + told(d.h0Px / unit));
  parts.push('da=' + told(Math.atan2(d.nx, d.ny)));
  if (Number.isFinite(d.mid)) parts.push('dx=' + told(d.mid / unit));   // (where the picture's own middle stands from the pane's: in a pane of another shape it is that one which stays, standInPane)
  if (d.mode === 2) parts.push('ls=' + told(d.logScalePx - Math.log(unit)));
  if (told9) {
    // (by how much the picture magnifies a digit of the view: far inside as the zoom does. By the rim the view is told from a place there: by the square of how far that is away, and along the rim of Klein's disc by the root of the zoom too.
    // And by the square of how far its tile is from the picture, for the page makes a true motion of what it has read, and that turns it about the tile: deep in a cusp the picture stood 3 to 12 px beside itself after a reload)
    const away = Math.log(Math.max(1, d.h0Px / unit)), size = d.mode === 2 ? d.logScalePx - Math.log(unit) : d.mode === 3 ? away + 0.5 * (Math.LN2 + d.logZ) : 2 * away;
    const places = Math.min(15, Math.max(least, 3 + Math.ceil((size + 2 * Math.log(most)) / Math.LN10)));
    parts.push('dm=' + stView.map((x) => tell(x, places)).join('_'));
  }
  if (colorPerm && colorPerm.length === 3 && (colorPerm[0] !== 0 || colorPerm[1] !== 1 || colorPerm[2] !== 2)) {
    parts.push('dp=' + colorPerm.join(''));
  }
  return parts;
}

/** The motion that leads from this camera's frame to the one that an address tells the picture in, from the pane's radius over the rim; null where they are one. */
export const deepToTold = (d) => (!d || d.mode === 2 || d.vRefPx === deepUnit(d) ? null : deepRise({ ...d, vRefPx: deepUnit(d) }, d));
/** A motion of the plane, told in this camera's frame, as an address tells it, as the view is. back: and read again from there. */
export function deepMotionTold(d, M, back = false) {
  const S = deepToTold(d), Si = S && inv(S);
  if (!S) return M;
  return back ? mul(Si, mul(M, S)) : mul(S, mul(M, Si));
}

/**
 * The camera that an address tells (`ld`: parseDeepUrlParams), on the chart `chartId`, for a pane whose disc has the radius `radius` at a zoom of 1 and its chart the unit `unit`. Its frame stands at that radius over the rim, by which the
 * address tells the view: deepStood has it stand as high as the picture, and deepRise the view told from there.
 */
export function deepOfLink(ld, chartId, radius, unit) {
  const h0Px = ld.dr * radius, inside = ld.ls !== null, logScalePx = inside ? ld.ls + Math.log(radius) : Math.log(Math.max(1, h0Px));
  return {
    mode: inside ? 2 : chartId === KLEIN_ID ? 3 : chartId === BAND_ID ? 4 : 1, chartId, nx: Math.sin(ld.da), ny: Math.cos(ld.da), h0Px, kap: chartId === UHP_ID ? 0 : Math.exp(-ld.logZ) / Math.max(1, unit),
    unitPx: radius, vRefPx: radius, logZ: ld.logZ, logScalePx, scalePx: Math.exp(Math.min(690, logScalePx)), ...(Number.isFinite(ld.dx) ? { mid: ld.dx * radius } : null),
  };
}
/** Parse deep zoom URL parameters (`lz`, `dr`, `da`, `dx`, `ls`, `dm`, `dp`) from URLSearchParams. */
export function parseDeepUrlParams(q) {
  if (!q || !q.has('lz')) return null;
  const lz = Number(q.get('lz'));
  if (!Number.isFinite(lz)) return null;
  const dr = q.has('dr') ? Number(q.get('dr')) : 0.9;
  const da = q.has('da') ? Number(q.get('da')) : 0;
  const ls = q.has('ls') ? Number(q.get('ls')) : null;
  const dx = q.has('dx') ? Number(q.get('dx')) : NaN;
  const dmRaw = q.has('dm') ? q.get('dm').split('_').map(Number) : null;
  const dm = dmRaw && dmRaw.length === 9 && dmRaw.every(Number.isFinite) ? dmRaw : null;
  const dpStr = q.get('dp') || '';
  const dp = /^[012]{3}$/.test(dpStr) ? [Number(dpStr[0]), Number(dpStr[1]), Number(dpStr[2])] : null;
  return {
    logZ: lz,
    dr: Number.isFinite(dr) ? dr : 0.9,
    da: Number.isFinite(da) ? da : 0,
    ls: ls !== null && Number.isFinite(ls) ? ls : null,
    dx: Math.abs(dx) < 9 ? dx : null,
    dm,
    dp,
  };
}
