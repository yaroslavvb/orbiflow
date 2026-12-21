// psu.js — Exact Lorentz O+(2,1) & PSU(1,1) x Z2 hyperbolic isometries and exact hyperbolic geometry GH.
// Extracted from two-features-two-handles/src/handles.js (lines 23–155) with zero module-level side effects.

import { geometry, mul, apply, det, I3 } from './sym/geom.js';

// ---- Exact Lorentz O+(2,1) & PSU(1,1) x Z2 hyperbolic isometries (exact at large L and twist)
export const invH = (M) => [M[0], M[3], -M[6], M[1], M[4], -M[7], -M[2], -M[5], M[8]];
const boostTo0 = (p) => { const [x, y, z] = p, k = 1 / (z + 1); return [1 + x * x * k, x * y * k, -x, x * y * k, 1 + y * y * k, -y, -x, -y, z]; };
const boostFrom0 = (p) => { const [x, y, z] = p, k = 1 / (z + 1); return [1 + x * x * k, x * y * k, x, x * y * k, 1 + y * y * k, y, x, y, z]; };
const normH = (v) => {
  const l = Math.sqrt(Math.abs(v[0] * v[0] + v[1] * v[1] - v[2] * v[2])) || 1;
  const s = v[2] < 0 ? -1 : 1;
  return [(s * v[0]) / l, (s * v[1]) / l, (s * v[2]) / l];
};

export const psuI = () => [1, 0, 0, 0, 0];
export const psuNorm = (g) => {
  const s = 1 / Math.sqrt(Math.max(1e-30, g[0] * g[0] + g[1] * g[1] - g[2] * g[2] - g[3] * g[3]));
  return [g[0] * s, g[1] * s, g[2] * s, g[3] * s, g[4]];
};
export const psuInv = (g) => (g[4] ? [g[0], g[1], -g[2], g[3], 1] : [g[0], -g[1], -g[2], -g[3], 0]);
export const psuMul = (g1, g2) => {
  const ar1 = g1[0], ai1 = g1[1], br1 = g1[2], bi1 = g1[3];
  const ar2 = g2[0], ai2 = g1[4] ? -g2[1] : g2[1];
  const br2 = g2[2], bi2 = g1[4] ? -g2[3] : g2[3];
  return psuNorm([
    (ar1 * ar2 - ai1 * ai2) + (br1 * br2 + bi1 * bi2),
    (ar1 * ai2 + ai1 * ar2) + (bi1 * br2 - br1 * bi2),
    (ar1 * br2 - ai1 * bi2) + (br1 * ar2 + bi1 * ai2),
    (ar1 * bi2 + ai1 * br2) + (bi1 * ar2 - br1 * ai2),
    g1[4] ^ g2[4],
  ]);
};
export const psuApplyDisc = (g, w) => {
  const u = w[0], v = g[4] ? -w[1] : w[1];
  const nr = g[0] * u - g[1] * v + g[2], ni = g[0] * v + g[1] * u + g[3];
  const dr = g[2] * u + g[3] * v + g[0], di = g[2] * v - g[3] * u - g[1];
  const d2 = dr * dr + di * di;
  return [(nr * dr + ni * di) / d2, (ni * dr - nr * di) / d2];
};
export const psuToSO21 = (g) => {
  const ar = g[0], ai = g[1], br = g[2], bi = g[3], s = g[4] ? -1 : 1;
  const a2r = ar * ar - ai * ai, a2i = 2 * ar * ai, b2r = br * br - bi * bi, b2i = 2 * br * bi;
  return [
    a2r + b2r, s * (b2i - a2i), 2 * (ar * br - ai * bi),
    a2i + b2i, s * (a2r - b2r), 2 * (ar * bi + ai * br),
    2 * (ar * br + ai * bi), s * 2 * (ar * bi - ai * br), ar * ar + ai * ai + br * br + bi * bi,
  ];
};
export const discDist = (w1, w2) => {
  const dx = w1[0] - w2[0], dy = w1[1] - w2[1];
  const r1 = w1[0] * w1[0] + w1[1] * w1[1], r2 = w2[0] * w2[0] + w2[1] * w2[1];
  const den = Math.max(1e-30, (1 - r1) * (1 - r2));
  return Math.acosh(1 + (2 * (dx * dx + dy * dy)) / den);
};
const psuBoostFrom0 = (p) => { const s = Math.sqrt(2 * (p[2] + 1)); return [s / 2, 0, p[0] / s, p[1] / s, 0]; };
export const psuRot = (th) => [Math.cos(th / 2), Math.sin(th / 2), 0, 0, 0];
export const psuBoostX = (x) => [Math.cosh(x / 2), 0, Math.sinh(x / 2), 0, 0];
/** Exact PSU(1,1) frame at finite point p pointing toward q (where q may be finite or ideal). */
export const psuFrame = (p, q) => {
  const qr = apply(boostTo0(p), q);
  return psuMul(psuBoostFrom0(p), psuRot(Math.atan2(qr[1], qr[0])));
};
const psuFit = (a0, a1, b0, b1, rev = false) =>
  psuMul(psuFrame(b0, b1), psuMul(rev ? [1, 0, 0, 0, 1] : psuI(), psuInv(psuFrame(a0, a1))));
const psuReflect = (a, b) => psuFit(a, b, a, b, true);

export function so21ToPSU(M, flip) {
  const p = normH([M[2], M[5], M[8]]);
  const t0 = apply(boostTo0(p), [M[0], M[3], M[6]]);
  const g = psuMul(psuBoostFrom0(p), psuRot(Math.atan2(t0[1], t0[0])));
  const rev = (flip === true || flip === false) ? flip : det(M) < 0;
  return rev ? [g[0], g[1], g[2], g[3], 1] : g;
}

function makeExactH() {
  const G = geometry('H');
  G.inv = invH;
  G.fix = (M, hand) => {
    const sign = hand === 1 || hand === -1 ? hand : (det(M) < 0 ? -1 : 1);
    const p = G.norm([M[2], M[5], M[8]]);
    const t0 = apply(boostTo0(p), [M[0], M[3], M[6]]);
    const th = Math.atan2(t0[1], t0[0]), c = Math.cos(th), s = Math.sin(th);
    return mul(boostFrom0(p), [c, -sign * s, 0, s, sign * c, 0, 0, 0, 1]);
  };
  G.dist = (a, b) => {
    const d = [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
    const dd = d[0] * d[0] + d[1] * d[1] - d[2] * d[2];
    if (dd < 4 && (dd >= 0 || Math.hypot(d[0], d[1], d[2]) < 1e-3 * (a[2] + b[2]))) {
      return 2 * Math.asinh(Math.sqrt(Math.max(0, dd)) / 2);
    }
    return Math.acosh(Math.max(1, a[2] * b[2] - a[0] * b[0] - a[1] * b[1]));
  };
  G.frame = (p, q) => {
    const qr = apply(boostTo0(p), q);
    const th = Math.atan2(qr[1], qr[0]), c = Math.cos(th), s = Math.sin(th);
    return mul(boostFrom0(p), [c, -s, 0, s, c, 0, 0, 0, 1]);
  };
  G.fit = (a0, a1, b0, b1, rev = false) => psuToSO21(psuFit(a0, a1, b0, b1, rev));
  G.reflect = (a, b) => psuToSO21(psuReflect(a, b));
  G.rotate = (p, ang) => {
    const c = Math.cos(ang), s = Math.sin(ang);
    return mul(mul(boostFrom0(p), [c, -s, 0, s, c, 0, 0, 0, 1]), boostTo0(p));
  };
  G.translate = (a, b) => (G.dist(a, b) < 1e-12 ? I3.slice() : mul(mul(G.frame(b, a), [-1, 0, 0, 0, -1, 0, 0, 0, 1]), invH(G.frame(a, b))));
  G.angle = (p, a, b) => {
    const B = boostTo0(p), qa = apply(B, a), qb = apply(B, b);
    return Math.abs(Math.atan2(qa[0] * qb[1] - qa[1] * qb[0], qa[0] * qb[0] + qa[1] * qb[1]));
  };
  G.lineDist = (p, a, b) => {
    const F = G.frame(a, b), n = [F[1], F[4], F[7]];
    return Math.asinh(Math.abs(p[0] * n[0] + p[1] * n[1] - p[2] * n[2]));
  };
  G.foot = (p, a, b) => {
    const F = G.frame(a, b), n = [F[1], F[4], F[7]];
    const s = p[0] * n[0] + p[1] * n[1] - p[2] * n[2];
    return G.norm([p[0] - s * n[0], p[1] - s * n[1], p[2] - s * n[2]]);
  };
  return G;
}

export const GH = makeExactH();
