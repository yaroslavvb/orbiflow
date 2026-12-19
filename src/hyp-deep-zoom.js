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
//
// Every incremental zoom/pan step multiplies m.st.view only by an O(1) matrix and re-folds via settleAll(),
// so matrices never overflow or lose digits, and Time+Color / colorSym permutations stay exact forever.

import { I3, mul, inv, rot, ty, tidy } from './hyp.js';

const BAND_ID = 4;
const uhpTranslate = (beta) => {
  const h = 0.5 * beta * beta;
  return [1, -beta, beta, beta, 1 - h, h, beta, -h, 1 + h];
};
const bandPoint = (x, y) => {
  const k = 1 / Math.cos(y);
  return [Math.sinh(x) * k, Math.sin(y) * k, Math.cosh(x) * k];
};

export const DEEP_ENTER_ZOOM = 16.0;
export const DEEP_EXIT_ZOOM = 15.5;
export const DEEP_ENTER_LOG_Z = Math.log(DEEP_ENTER_ZOOM);
export const DEEP_EXIT_LOG_Z = Math.log(DEEP_EXIT_ZOOM);
export const DEEP_RIM_FACTOR = 16.0;
export const DEEP_RIM_EXIT_FACTOR = 14.0;
export const DEEP_MAX_LINEAR_ZOOM = 1e300;
export const DEEP_MAX_LOG_Z_EXP = Math.log(DEEP_MAX_LINEAR_ZOOM);
export const DEEP_CHECKPOINT_STEP = 1.0;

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

/** Clone a deep camera descriptor (without cloning its checkpoint stack unless requested). */
export function cloneDeep(d, withStack = false) {
  if (!d) return null;
  const out = {
    mode: d.mode,
    chartId: d.chartId,
    nx: d.nx,
    ny: d.ny,
    h0Px: d.h0Px,
    kap: d.kap,
    vRefPx: d.vRefPx,
    logZ: d.logZ,
    logScalePx: d.logScalePx,
    scalePx: d.scalePx,
  };
  if (withStack && d.checkpoints) out.checkpoints = d.checkpoints.slice();
  return out;
}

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

/**
 * Convert CSS pixel (px, py) to local canonical hyperboloid point p = [x, y, z] (or null outside chart).
 * When allowRim is true, clamps near the rim instead of returning null.
 */
export function deepUnproject(d, W, H, px, py, allowRim = false) {
  if (!d) return null;
  const dx = px - 0.5 * W, dy = py - 0.5 * H;
  if (d.mode === 2) {
    const s = d.scalePx > 0 ? d.scalePx : Math.exp(d.logScalePx);
    const u = dx / (2 * s), v = -dy / (2 * s);
    const r2 = u * u + v * v;
    if (r2 >= 0.999) {
      const sc = Math.sqrt(0.999 / r2);
      const uc = u * sc, vc = v * sc, kc = 1 / 0.001;
      return { z: [uc, vc], p: [2 * uc * kc, 2 * vc * kc, 1.999 * kc] };
    }
    const k = 1 / (1 - r2);
    return { z: [u, v], p: [2 * u * k, 2 * v * k, (1 + r2) * k] };
  }
  const tx = dx * d.ny - dy * d.nx;
  const eps = d.h0Px - (dx * d.nx + dy * d.ny);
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
    const v = Math.max(1e-4, vRaw);
    const ur2 = uRaw * uRaw + v * v;
    const p = [uRaw / v, (ur2 - 1) / (2 * v), (ur2 + 1) / (2 * v)];
    const k = 1 / (1 + p[2]);
    return { z: [p[0] * k, p[1] * k], p };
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
    const v = Math.max(1e-4, (2 * Math.sqrt(numC)) / (denK * sqR));
    const ur2 = u * u + v * v;
    const p = [u / v, (ur2 - 1) / (2 * v), (ur2 + 1) / (2 * v)];
    const k = 1 / (1 + p[2]);
    return { z: [p[0] * k, p[1] * k], p };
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
    const v = Math.max(1e-4, (2 * epsC * sincE) / (denom * vRef));
    const ur2 = u * u + v * v;
    const p = [u / v, (ur2 - 1) / (2 * v), (ur2 + 1) / (2 * v)];
    const k = 1 / (1 + p[2]);
    return { z: [p[0] * k, p[1] * k], p };
  }
  return null;
}

/**
 * Project local canonical hyperboloid point p = [x, y, z] to CSS pixel [sx, sy, k] into `out`.
 */
export function deepProjectInto(d, W, H, p, out) {
  if (!d) return out;
  if (d.mode === 2) {
    const s = d.scalePx > 0 ? d.scalePx : Math.exp(d.logScalePx);
    const k = (2 * s) / Math.max(1, 1 + p[2]);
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
    const U = u * sqR, V = v * sqR;
    // Inverse of Klein projective UHP:
    //   p_x = U * sqrt(2/kap) / den, ... simpler: solve using q_uhp = ty(ln(sqrt(kap/2) * sqR)) * p
    const sk = Math.sqrt(0.5 * kap) * sqR;
    const us = u * sk, vs = v * sk;
    const r2 = us * us + vs * vs;
    const kx = (2 * us) / (1 + r2);
    const ky = (r2 - 1) / (1 + r2);
    // In Klein, k = (kap*tx, -1 + kap*eps) => tx = kx/kap, eps = (1 + ky)/kap = 2*r2 / (kap*(1+r2)).
    const invK = kap > 0 ? 1 / kap : 1;
    tx = kx * invK;
    eps = (2 * r2 * invK) / (1 + r2);
    // Scale estimate (geometric mean of directional scales):
    scale = Math.max(0, (Math.sqrt(2 * kap) * V * sqR) / Math.max(1e-6, 1 + r2));
    void U;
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

/** Local CSS pixels per hyperbolic unit at CSS pixel (px, py). */
export function deepPixelScale(d, W, H, px, py) {
  if (!d) return 1;
  if (d.mode === 2) return d.scalePx > 0 ? d.scalePx : Math.exp(d.logScalePx);
  const dx = px - 0.5 * W, dy = py - 0.5 * H;
  const tx = dx * d.ny - dy * d.nx;
  const eps = d.h0Px - (dx * d.nx + dy * d.ny);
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

/** Hyperbolic radius needed to walk visible tiles in deep mode (always bounded O(1)!). */
export function deepViewRadius(d, W, H) {
  if (!d) return 4;
  if (d.mode === 2) {
    const s = d.scalePx > 0 ? d.scalePx : Math.exp(d.logScalePx);
    return Math.min(5.0, Math.max(0.6, Math.hypot(0.5 * W, 0.5 * H) / Math.max(1, s) + 0.5));
  }
  const vRef = Math.max(1, d.vRefPx);
  const uSpan = Math.max(W, H) / vRef;
  const vMin = Math.max(3.2 / vRef, 0.004);
  const vMax = Math.max(1, (Math.max(0, d.h0Px) + Math.max(W, H)) / vRef);
  const zBot = (1 + uSpan * uSpan) / vMin;
  const zTop = (1 + uSpan * uSpan + vMax * vMax) / (2 * vMax);
  return Math.min(6.6, Math.acosh(Math.max(1.5, zBot, zTop)));
}

/** Corner radius in deep mode (Infinity if rim is in view). */
export function deepCornerRadius(d, W, H) {
  if (!d) return Infinity;
  if (d.mode === 2) {
    const s = d.scalePx > 0 ? d.scalePx : Math.exp(d.logScalePx);
    return Math.min(6.0, Math.hypot(0.5 * W, 0.5 * H) / Math.max(1, s));
  }
  return Infinity;
}

/** Screen angle (radians, y-down) of frame tangent column T*C at local hyperboloid point p. */
export function deepMarkAngle(d, T, C, p) {
  const c0 = C ? C[0] : 1, c3 = C ? C[3] : 0, c6 = C ? C[6] : 0;
  const v0 = T[0] * c0 + T[1] * c3 + T[2] * c6;
  const v1 = T[3] * c0 + T[4] * c3 + T[5] * c6;
  const v2 = T[6] * c0 + T[7] * c3 + T[8] * c6;
  if (d.mode === 2) {
    const w = 1 + p[2];
    return Math.atan2(-(v1 * w - p[1] * v2), v0 * w - p[0] * v2);
  }
  // Base angle in local UHP coordinates (u right, v up -> screen angle in (tx, -eps) rotated by n)
  const den = p[2] - p[1];
  const dden = v2 - v1;
  const rx = p[0];
  let angU = Math.atan2(dden, v0 * den - rx * dden);
  if (d.mode === 1) {
    const vRef = Math.max(1, d.vRefPx), halfK = 0.5 * Math.max(0, d.kap);
    const u = rx / Math.max(1e-12, den), v = 1 / Math.max(1e-12, den);
    // dw/dU = 1 / (1 - i * halfK * U)^2 rotates tangent by +2 * atan(halfK*Ux, 1 + halfK*Uy) in Y-up => -2 in Y-down
    const rotW = Math.atan2(-halfK * u * vRef, 1 + halfK * v * vRef);
    angU -= 2 * rotW;
  }
  // Rotate from (tx, -eps) frame to CSS (dx, dy) via (dx, dy) = (tx*ny - (-eps)*nx, -tx*nx + (-eps)*ny)
  return angU + Math.atan2(-d.nx, d.ny);
}

/**
 * Compute exact deep state and picture->old-picture matrix T_enter so that:
 *   q_old = T_enter * q_loc
 *   => caller calls shift(m, inv(T_enter)) and settleAll()!
 */
export function enterDeepFromChart(G, W, H, logZ) {
  const mw = Math.max(W, H, 100);
  const vRefBase = Math.max(10, G.RpxBase || G.SBase || 0.45 * Math.min(W, H));
  if (G.chartId === 1) {
    const h0Px = G.y0 - 0.5 * H;
    const S = G.SBase * Math.exp(logZ);
    if (h0Px > DEEP_RIM_FACTOR * mw) {
      const v0 = h0Px / S;
      const T = mul(rot(-G.uhpAngle), mul(uhpTranslate((0.5 * W - G.cx) / S), ty(Math.log(v0))));
      const scalePx = h0Px;
      return {
        deep: {
          mode: 2, chartId: 1, nx: 0, ny: 1, h0Px, kap: 0, vRefPx: vRefBase,
          logZ, logScalePx: Math.log(scalePx), scalePx,
        },
        T_enter: T,
      };
    }
    const T = mul(rot(-G.uhpAngle), mul(uhpTranslate((0.5 * W - G.cx) / S), ty(Math.log(vRefBase / S))));
    return {
      deep: {
        mode: 1, chartId: 1, nx: 0, ny: 1, h0Px, kap: 0, vRefPx: vRefBase,
        logZ, logScalePx: Math.log(Math.max(1, h0Px)), scalePx: Math.max(1, h0Px),
      },
      T_enter: T,
    };
  }
  if (G.chartId === BAND_ID) {
    // Band: nearest of top/bottom (landscape) or left/right (portrait)
    const S = G.SBase * Math.exp(logZ);
    const halfW = 0.5 * Math.PI * S;
    const dTop = G.upright ? (0.5 * W - G.xLeft) : (0.5 * H - G.yTop);
    const dBot = G.upright ? (G.xRight - 0.5 * W) : (G.y0 - 0.5 * H);
    const nearBot = dBot <= dTop;
    const h0Px = nearBot ? dBot : dTop;
    const kap = 1 / S;
    if (h0Px > DEEP_RIM_FACTOR * mw) {
      const bx0 = G.upright ? (G.cy - 0.5 * H) / S : (0.5 * W - G.cx) / S;
      const by0 = G.upright ? (G.cx - 0.5 * W) / S : (G.cy - 0.5 * H) / S;
      const p0 = bandPoint(bx0, Math.max(-1.568, Math.min(1.568, by0)));
      const scalePx = S * Math.cos(by0);
      // Tangent frame aligned with band orientation:
      const bRot = G.upright ? Math.PI * 0.5 : 0;
      const T = mul(fromPointAlignBand(p0, bRot), I3);
      return {
        deep: {
          mode: 2, chartId: BAND_ID, nx: G.upright ? (nearBot ? 1 : -1) : 0, ny: G.upright ? 0 : (nearBot ? 1 : -1),
          h0Px, kap, vRefPx: vRefBase, logZ, logScalePx: Math.log(Math.max(1, scalePx)), scalePx: Math.max(1, scalePx),
        },
        T_enter: T,
      };
    }
    const nx = G.upright ? (nearBot ? 1 : -1) : 0;
    const ny = G.upright ? 0 : (nearBot ? 1 : -1);
    const bx0 = G.upright ? (G.cy - 0.5 * H) / S : (0.5 * W - G.cx) / S;
    // Align band edge to local UHP (same angle convention as disc: south pole -> (nx, -ny))
    const phi = Math.atan2(nx, ny);
    const T_shift = bandTranslateX(bx0);
    // In band coords, p_edge(x, y) maps to UHP rotated by phi and scaled by (kap * vRefBase / 2)
    const T_enter = mul(T_shift, mul(rot(phi), ty(Math.log((kap * vRefBase) / 2))));
    void halfW;
    return {
      deep: {
        mode: 4, chartId: BAND_ID, nx, ny, h0Px, kap, vRefPx: vRefBase,
        logZ, logScalePx: Math.log(Math.max(1, h0Px)), scalePx: Math.max(1, h0Px),
      },
      T_enter,
    };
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
    let p0;
    const scalePx = G.chartId === 2 ? Rpx * (1 - r2) : 0.5 * Rpx * (1 - r2);
    if (G.chartId === 2) {
      const pz = 1 / Math.sqrt(1 - r2);
      p0 = [u0 * pz, v0 * pz, pz];
    } else {
      const k = 1 / (1 - r2);
      p0 = [2 * u0 * k, 2 * v0 * k, (1 + r2) * k];
    }
    const T_enter = fromOriginNoTurn(p0);
    return {
      deep: {
        mode: 2, chartId: G.chartId, nx, ny, h0Px, kap, vRefPx: vRefBase,
        logZ, logScalePx: Math.log(Math.max(1, scalePx)), scalePx: Math.max(1, scalePx),
      },
      T_enter,
    };
  }
  const phi = Math.atan2(nx, ny);
  if (G.chartId === 2) {
    // Klein mode 3
    const sk = Math.sqrt(0.5 * kap * vRefBase);
    const T_enter = mul(rot(phi), ty(Math.log(sk)));
    return {
      deep: {
        mode: 3, chartId: 2, nx, ny, h0Px, kap, vRefPx: vRefBase,
        logZ, logScalePx: Math.log(Math.max(1, Math.sqrt(2 * Math.max(1, h0Px) * Rpx))), scalePx: Math.max(1, h0Px),
      },
      T_enter,
    };
  }
  const T_enter = mul(rot(phi), ty(Math.log(vRefBase / (2 * Rpx))));
  return {
    deep: {
      mode: 1, chartId: 0, nx, ny, h0Px, kap, vRefPx: vRefBase,
      logZ, logScalePx: Math.log(Math.max(1, h0Px)), scalePx: Math.max(1, h0Px),
    },
    T_enter,
  };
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

function bandTranslateX(bx) {
  const c = Math.cosh(bx), s = Math.sinh(bx);
  return [c, 0, s, 0, 1, 0, s, 0, c];
}

function fromPointAlignBand(p, bRot) {
  return mul(fromOriginNoTurn(p), rot(bRot));
}

/**
 * Convert deep camera back to standard (viewOffX, viewOffY, T_exit) when logZ <= DEEP_EXIT_LOG_Z.
 * `q_old = T_exit * q_new` (so caller shifts m by inv(T_exit)).
 */
export function exitDeepToChart(d, W, H, RpxBase, SBase) {
  const z = Math.exp(d.logZ);
  if (d.chartId === 1) {
    const S = SBase * z;
    const y0 = 0.5 * H + d.h0Px;
    void y0;
    const vRef = Math.max(1, d.vRefPx);
    const T_exit = d.mode === 2
      ? ty(Math.log(S / Math.max(1, d.h0Px)))
      : ty(Math.log(S / vRef));
    return { logZ: d.logZ, zoom: z, viewOffX: 0, viewOffY: 0, T_exit };
  }
  const Rpx = RpxBase * z;
  const distC = Rpx - d.h0Px;
  const cx = 0.5 * W - distC * d.nx;
  const cy = 0.5 * H - distC * d.ny;
  const viewOffX = (cx - 0.5 * W) / RpxBase;
  const viewOffY = (cy - 0.5 * H) / RpxBase;
  if (d.mode === 2) {
    const u0 = (0.5 * W - cx) / Rpx, v0 = -(0.5 * H - cy) / Rpx;
    const r2 = Math.min(0.99999, u0 * u0 + v0 * v0);
    const p0 = d.chartId === 2
      ? (() => { const pz = 1 / Math.sqrt(1 - r2); return [u0 * pz, v0 * pz, pz]; })()
      : (() => { const k = 1 / (1 - r2); return [2 * u0 * k, 2 * v0 * k, (1 + r2) * k]; })();
    return { logZ: d.logZ, zoom: z, viewOffX, viewOffY, T_exit: inv(fromOriginNoTurn(p0)) };
  }
  const phi = Math.atan2(d.nx, d.ny);
  const vRef = Math.max(1, d.vRefPx);
  if (d.chartId === 2) {
    const sk = Math.sqrt(0.5 * (1 / Rpx) * vRef);
    return { logZ: d.logZ, zoom: z, viewOffX, viewOffY, T_exit: inv(mul(rot(phi), ty(Math.log(sk)))) };
  }
  if (d.chartId === BAND_ID) {
    const S = SBase * z;
    return { logZ: d.logZ, zoom: z, viewOffX: 0, viewOffY: 0, T_exit: inv(mul(rot(phi), ty(Math.log(vRef / (2 * S))))) };
  }
  return { logZ: d.logZ, zoom: z, viewOffX, viewOffY, T_exit: inv(mul(rot(phi), ty(Math.log(vRef / (2 * Rpx))))) };
}

/**
 * Step deep camera by incremental `dLogZ` around CSS pixel `(ax, ay)`.
 * Returns `{ deep, S_picToOld, zoomShiftPx }` where `q_old = S_picToOld * q_new`
 * (caller calls `shift(m, inv(S_picToOld))` and `settleAll()`).
 */
export function stepDeepZoom(d, W, H, dLogZ, ax, ay, RpxBase, SBase) {
  if (!d || !Number.isFinite(dLogZ) || Math.abs(dLogZ) < 1e-12) {
    return { deep: d, S_picToOld: I3.slice(), zoomShiftPx: [0, 0] };
  }
  const f = Math.exp(dLogZ);
  const nextLogZ = d.logZ + dLogZ;
  const mw = Math.max(W, H, 100);
  const baseUnit = d.chartId === 1 || d.chartId === BAND_ID ? SBase : RpxBase;
  const kapNew = d.chartId === 1 ? 0 : Math.exp(-nextLogZ) / Math.max(1, baseUnit);
  const vRef = Math.max(1, d.vRefPx);
  const px = Number.isFinite(ax) ? ax : 0.5 * W;
  const py = Number.isFinite(ay) ? ay : 0.5 * H;
  const dx = px - 0.5 * W, dy = py - 0.5 * H;

  if (d.mode === 2) {
    // Strictly interior conformal tangent/disc frame: anchor at (dx, dy), scale by f.
    const nextLogScale = d.logScalePx + dLogZ;
    const nextScale = Math.exp(Math.min(DEEP_MAX_LOG_Z_EXP, nextLogScale));
    const sOld = d.scalePx > 0 ? d.scalePx : Math.exp(d.logScalePx);
    const uShift = (1 - 1 / f) * (dx / (2 * sOld));
    const vShift = (1 - 1 / f) * (-dy / (2 * sOld));
    const r2S = uShift * uShift + vShift * vShift;
    const S_picToOld = (r2S > 1e-30 && r2S < 0.999 && Number.isFinite(r2S))
      ? fromOriginNoTurn([(2 * uShift) / (1 - r2S), (2 * vShift) / (1 - r2S), (1 + r2S) / (1 - r2S)])
      : I3.slice();
    // Track rim distance cleanly in case user zooms back out to near-rim mode:
    const epsA = d.h0Px - (dx * d.nx + dy * d.ny);
    const nextH0 = d.h0Px + (f - 1) * epsA;
    const next = {
      ...d,
      h0Px: nextH0,
      kap: kapNew,
      logZ: nextLogZ,
      logScalePx: nextLogScale,
      scalePx: nextScale,
    };
    if (dLogZ < 0 && nextH0 <= DEEP_RIM_EXIT_FACTOR * mw && Number.isFinite(nextH0)) {
      return promoteMode2To1(next, W, H, S_picToOld);
    }
    return { deep: next, S_picToOld, zoomShiftPx: [(f - 1) * -dx, (f - 1) * -dy] };
  }

  // Modes 1 (disc/uhp), 3 (klein), 4 (band)
  const txA = dx * d.ny - dy * d.nx;
  const epsA = d.h0Px - (dx * d.nx + dy * d.ny);
  const tShift = (f - 1) * txA;
  const hRaw = d.h0Px + (f - 1) * epsA;

  let nxNew = d.nx, nyNew = d.ny, hNew = hRaw, dTheta = 0;
  if (d.mode === 1 || d.mode === 3) {
    if (kapNew > 0) {
      dTheta = Math.atan2(kapNew * tShift, 1 - kapNew * hRaw);
      const c = Math.cos(dTheta), s = Math.sin(dTheta);
      const nnx = d.nx * c + d.ny * s;
      const nny = d.ny * c - d.nx * s;
      const nl = Math.hypot(nnx, nny) || 1;
      nxNew = nnx / nl;
      nyNew = nny / nl;
      hNew = rationalRimHeight(tShift, hRaw, kapNew);
    }
  } else if (d.mode === 4) {
    hNew = hRaw;
  }

  // Compute exact O(1) hyperbolic motion S_picToOld mapping q_new -> q_old
  let S_picToOld;
  if (d.mode === 1) {
    const kapOld = d.kap > 0 ? d.kap : 0;
    const sigma = 0.5 * kapOld * vRef;
    const halfD = 0.5 * dTheta;
    let gA, gB, gC, gD;
    if (sigma > 1e-12 && Math.abs(halfD) > 0) {
      gA = Math.cos(halfD);
      gD = gA;
      const sH = Math.sin(halfD);
      gB = sH / sigma;
      gC = -sH * sigma;
    } else {
      gA = 1; gD = 1; gC = 0;
      gB = tShift / (f * vRef);
    }
    const Grot = sl2ToO21(gA, gB, gC, gD);
    S_picToOld = tidy(mul(Grot, ty(-dLogZ)));
  } else if (d.mode === 3) {
    // Klein mode 3: vertical scales as sqrt(f)
    const sqR = Math.sqrt(Math.max(1, vRef));
    const beta = kapNew > 0 ? (Math.sqrt(2 * kapNew) * tShift) / (Math.sqrt(f) * sqR) : 0;
    S_picToOld = tidy(mul(uhpTranslate(beta), ty(-0.5 * dLogZ)));
  } else {
    // Band mode 4: horizontal band slide by tShift * kapNew, vertical dilation by f
    const bx = tShift * kapNew;
    S_picToOld = tidy(mul(bandTranslateX(bx), ty(-dLogZ)));
  }

  const next = {
    ...d,
    nx: nxNew,
    ny: nyNew,
    h0Px: hNew,
    kap: kapNew,
    logZ: nextLogZ,
    logScalePx: Math.log(Math.max(1, hNew)),
    scalePx: Math.max(1, hNew),
  };

  // Promote smoothly to interior tangent mode if the rim has moved > 4 * max(W, H) offscreen
  if (dLogZ > 0 && hNew > DEEP_RIM_FACTOR * mw) {
    return promoteMode1To2(next, W, H, S_picToOld);
  }
  return { deep: next, S_picToOld, zoomShiftPx: [(f - 1) * -dx, (f - 1) * -dy] };
}

function promoteMode1To2(d, W, H, S_soFar) {
  const cPt = deepUnproject(d, W, H, 0.5 * W, 0.5 * H, true);
  const scalePx = Math.max(1, deepPixelScale(d, W, H, 0.5 * W, 0.5 * H));
  const T = cPt ? fromOriginNoTurn(cPt.p) : I3.slice();
  return {
    deep: {
      ...d,
      mode: 2,
      logScalePx: Math.log(scalePx),
      scalePx,
    },
    S_picToOld: tidy(mul(S_soFar, T)),
    zoomShiftPx: [0, 0],
  };
}

function promoteMode2To1(d, W, H, S_soFar) {
  const targetMode = d.chartId === 2 ? 3 : d.chartId === BAND_ID ? 4 : 1;
  const cand = { ...d, mode: targetMode };
  const cPt = deepUnproject(cand, W, H, 0.5 * W, 0.5 * H, true);
  const T = cPt ? inv(fromOriginNoTurn(cPt.p)) : I3.slice();
  return {
    deep: cand,
    S_picToOld: tidy(mul(S_soFar, T)),
    zoomShiftPx: [0, 0],
  };
}

/**
 * Step deep camera under a pure hyperbolic motion `S_loc` (e.g. panning via uhpBorelMotion / dragging / Play)
 * while keeping the deep rim coordinates consistent. Only updates `m.st.view` externally via `shift(m, S_loc)`.
 */
export function deepPanUnitStep(d) {
  if (!d) return 1;
  return d.mode === 2 ? Math.max(1, d.scalePx) : Math.max(1, d.vRefPx);
}

/**
 * Encode deep zoom shader uniforms for all hyperbolic WebGL renderers.
 * When `d` is null, returns zeroed sentinel arrays (`uDeepAxis.z == 0` disables deep mode).
 */
export function packDeepUniforms(d, axisOut, rimOut) {
  if (!d) {
    axisOut[0] = 0; axisOut[1] = 1; axisOut[2] = 0; axisOut[3] = 0;
    rimOut[0] = 0; rimOut[1] = 0; rimOut[2] = 0; rimOut[3] = 0;
    return false;
  }
  axisOut[0] = d.nx;
  axisOut[1] = d.ny;
  axisOut[2] = d.mode;
  axisOut[3] = 0;
  rimOut[0] = d.h0Px;
  rimOut[1] = d.kap;
  rimOut[2] = Math.max(1, d.vRefPx);
  rimOut[3] = d.mode === 2 ? Math.max(1, d.scalePx) : 0;
  return true;
}

/**
 * Shared GLSL snippet providing cancellation-free deep-zoom hyperbolic chart projection
 * across fluid-shaders-display.js, domain-gl.js, waves-gl.js, fluid-shock-gl.js, and chain-gl.
 *
 * When `uDeepAxis.z == 0.0`, callers fall through verbatim to their existing code path.
 */
export const DEEP_H_UNIFORMS_GLSL = `
uniform vec4 uDeepAxis; // (nx, ny, mode, 0): mode 0=off, 1=disc/uhp UHP, 2=tangent, 3=klein UHP, 4=band UHP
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
vec3 deepScreenToQPic(vec2 pos, vec2 sizePx) {
  int dm = int(uDeepAxis.z + 0.5);
  vec2 d = pos - 0.5 * sizePx;
  if (dm == 2) {
    float s = max(1.0, uDeepRim.w);
    vec2 u = vec2(d.x / (2.0 * s), -d.y / (2.0 * s));
    float r2 = dot(u, u);
    if (r2 >= 0.999) { u *= inversesqrt(r2) * sqrt(0.999); r2 = 0.999; }
    float k = 1.0 / max(1e-4, 1.0 - r2);
    return vec3(2.0 * u * k, (1.0 + r2) * k);
  }
  vec2 n = uDeepAxis.xy;
  float tx = d.x * n.y - d.y * n.x;
  float eps = uDeepRim.x - (d.x * n.x + d.y * n.y);
  float kap = max(0.0, uDeepRim.y);
  float vRef = max(1.0, uDeepRim.z);
  float u = 0.0, v = 1.0;
  if (dm == 1) {
    float halfK = 0.5 * kap;
    float r2 = tx * tx + eps * eps;
    float numer = eps - halfK * r2;
    float a = 1.0 - halfK * eps;
    float b = halfK * tx;
    float invD2 = 1.0 / max(1e-12, a * a + b * b);
    u = (tx * invD2) / vRef;
    v = max(1e-4, (numer * invD2) / vRef);
  } else if (dm == 3) {
    float r2 = tx * tx + eps * eps;
    float numer = max(1e-3, eps - 0.5 * kap * r2);
    float denK = max(1e-6, 2.0 - kap * eps);
    float sqR = sqrt(vRef);
    u = (sqrt(2.0 * kap) * tx) / (denK * sqR);
    v = max(1e-4, (2.0 * sqrt(numer)) / (denK * sqR));
  } else {
    float epsC = max(1e-2, eps);
    float ek = clamp(epsC * kap, 0.0, 3.1414);
    float xk = clamp(tx * kap, -12.0, 12.0);
    float denom = max(1e-6, cosh(xk) + cos(ek));
    float sincX = abs(xk) < 1e-3 ? (1.0 + xk * xk * (1.0 / 6.0)) : sinh(xk) / xk;
    float sincE = abs(ek) < 1e-3 ? (1.0 - ek * ek * (1.0 / 6.0)) : sin(ek) / ek;
    u = (2.0 * tx * sincX) / (denom * vRef);
    v = max(1e-4, (2.0 * epsC * sincE) / (denom * vRef));
  }
  float ur2 = u * u + v * v;
  return vec3(u / v, (ur2 - 1.0) / (2.0 * v), (ur2 + 1.0) / (2.0 * v));
}
`;

export const DEEP_H_PROJECT_GLSL = `
vec2 deepProject(vec3 p, vec2 sizePx, out float k) {
  int dm = int(uDeepAxis.z + 0.5);
  if (dm == 2) {
    float s = max(1.0, uDeepRim.w);
    k = (2.0 * s) / max(1.0, 1.0 + p.z);
    return vec2(0.5 * sizePx.x + k * p.x, 0.5 * sizePx.y - k * p.y);
  }
  float den = p.y > 0.0
    ? (1.0 + p.x * p.x) / max(1e-6, p.z + p.y)
    : max(1e-6, p.z - p.y);
  float u = p.x / den;
  float v = 1.0 / den;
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
    k = max(0.0, (sqrt(2.0 * kap) * v * vRef) / max(1e-6, 1.0 + r2));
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
`;

export function bindDeepUniforms(gl, u, G) {
  if (!u || (u.uDeepAxis == null && u.uDeepRim == null)) return false;
  const d = G && G.deep ? G.deep : null;
  if (u.uDeepAxis != null) {
    if (d) gl.uniform4f(u.uDeepAxis, d.nx, d.ny, d.mode, 0);
    else gl.uniform4f(u.uDeepAxis, 0, 1, 0, 0);
  }
  if (u.uDeepRim != null) {
    if (d) gl.uniform4f(u.uDeepRim, d.h0Px, d.kap, Math.max(1, d.vRefPx), d.mode === 2 ? Math.max(1, d.scalePx) : 0);
    else gl.uniform4f(u.uDeepRim, 0, 0, 0, 0);
  }
  return !!d;
}

/**
 * Push a reversible checkpoint onto `d.checkpoints` whenever |logZ - last.logZ| >= DEEP_CHECKPOINT_STEP.
 * Stores exact `(logZ, nx, ny, h0Px, kap, mode, scalePx, logScalePx, view, root, colorPerm)`.
 */
export function maybePushCheckpoint(d, stView, stRoot, colorPerm = null) {
  if (!d) return;
  if (!d.checkpoints) d.checkpoints = [];
  const last = d.checkpoints.length ? d.checkpoints[d.checkpoints.length - 1] : null;
  if (last && Math.abs(d.logZ - last.logZ) < DEEP_CHECKPOINT_STEP) return;
  d.checkpoints.push({
    logZ: d.logZ,
    nx: d.nx,
    ny: d.ny,
    h0Px: d.h0Px,
    kap: d.kap,
    mode: d.mode,
    vRefPx: d.vRefPx,
    logScalePx: d.logScalePx,
    scalePx: d.scalePx,
    view: stView ? stView.slice() : I3.slice(),
    root: stRoot | 0,
    colorPerm: colorPerm ? colorPerm.slice() : null,
  });
}

/** Serialize deep camera state for URL hash sharing (`lz`, `dr`, `da`, `dm`, `dp`). */
export function encodeDeepUrlParams(d, stView, colorPerm = null, baseUnit = 400) {
  if (!d) return [];
  const r6 = (v) => String(Math.round(v * 1e6) / 1e6);
  const parts = ['lz=' + r6(d.logZ)];
  parts.push('dr=' + r6(d.h0Px / Math.max(1, baseUnit)));
  parts.push('da=' + r6(Math.atan2(d.nx, d.ny)));
  if (d.mode === 2) parts.push('ls=' + r6(d.logScalePx - Math.log(Math.max(1, baseUnit))));
  if (stView && stView.length === 9) {
    parts.push('dm=' + stView.map((x) => r6(x)).join('_'));
  }
  if (colorPerm && colorPerm.length === 3 && (colorPerm[0] !== 0 || colorPerm[1] !== 1 || colorPerm[2] !== 2)) {
    parts.push('dp=' + colorPerm.join(''));
  }
  return parts;
}

/** Parse deep zoom URL parameters (`lz`, `dr`, `da`, `ls`, `dm`, `dp`) from URLSearchParams. */
export function parseDeepUrlParams(q) {
  if (!q || !q.has('lz')) return null;
  const lz = Number(q.get('lz'));
  if (!Number.isFinite(lz)) return null;
  const dr = q.has('dr') ? Number(q.get('dr')) : 0.9;
  const da = q.has('da') ? Number(q.get('da')) : 0;
  const ls = q.has('ls') ? Number(q.get('ls')) : null;
  const dmRaw = q.has('dm') ? q.get('dm').split('_').map(Number) : null;
  const dm = dmRaw && dmRaw.length === 9 && dmRaw.every(Number.isFinite) ? dmRaw : null;
  const dpStr = q.get('dp') || '';
  const dp = /^[012]{3}$/.test(dpStr) ? [Number(dpStr[0]), Number(dpStr[1]), Number(dpStr[2])] : null;
  return {
    logZ: lz,
    dr: Number.isFinite(dr) ? dr : 0.9,
    da: Number.isFinite(da) ? da : 0,
    ls: ls !== null && Number.isFinite(ls) ? ls : null,
    dm,
    dp,
  };
}
