// ideal.js — ideal hyperbolic geometry (null vectors at infinity, parabolic stabilizers, horocycles).
// Pure module with zero DOM dependencies. What is left is what the Pattern pane asks of it (pattern-ext.js,
// pattern-gl.js): the ideal domains, their analysis, their motif and the signature helpers were taken out on Sun
// 13 Dec 2026 (the refactor's take-out lm-02), as nothing reached them. test/ideal-live.test.js holds what stays to
// the numbers it gave before.

import { psuInv, psuMul, psuRot, psuFrame } from '../psu.js';
import { combine3 } from '../../gl-math.js';

const PI = Math.PI;

// ---- Lorentz & PSU(1,1) x Z2 primitives (the spinor's product, inverse, turn and frame are psu.js's, the same bits)
export const ldot = (a, b) => a[0] * b[0] + a[1] * b[1] - a[2] * b[2];
export const lcross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  -(a[0] * b[1] - a[1] * b[0]),
];

/** True iff p is a positive null vector on the light cone (an ideal point on the Poincare/Klein disc boundary). */
export function isIdealPt(p) {
  if (!p || p.length < 3 || !(p[2] > 0) || p[2] > 1e6) return false;
  const l = p[0] * p[0] + p[1] * p[1] - p[2] * p[2];
  return Math.abs(l) < 0.25 && Math.abs(l) <= 1e-6 * p[2] * p[2];
}

/** Normalize a finite hyperboloid point (z > 0, x^2 + y^2 - z^2 = -1). */
export function normFinite(v) {
  const l = Math.sqrt(Math.max(1e-30, v[2] * v[2] - v[0] * v[0] - v[1] * v[1]));
  const s = v[2] < 0 ? -1 : 1;
  return [(s * v[0]) / l, (s * v[1]) / l, (s * v[2]) / l];
}

/** Project a finite or ideal hyperboloid point to the Poincare disc (unit circle for ideal points). */
export function toDiscAny(p) {
  if (isIdealPt(p)) return [p[0] / p[2], p[1] / p[2]];
  return [p[0] / (1 + p[2]), p[1] / (1 + p[2])];
}

/** Spacelike unit normal of the hyperbolic geodesic through a and b (each finite or ideal). */
export function lineNorm(a, b) {
  const N = lcross(a, b);
  const nn = Math.sqrt(Math.max(1e-30, ldot(N, N)));
  return [N[0] / nn, N[1] / nn, N[2] / nn];
}

/** Exact orthogonal foot of finite point p on the geodesic through a, b (each finite or ideal). */
export function footOnAny(p, a, b) {
  const n = lineNorm(a, b);
  const s = ldot(p, n);
  return normFinite([p[0] - s * n[0], p[1] - s * n[1], p[2] - s * n[2]]);
}

/** Point at hyperbolic distance d from finite point p along the ray toward ideal point X. */
export function pointTowardIdeal(p, X, d) {
  const c = Math.max(1e-15, -ldot(p, X));
  const k = Math.exp(-d), s = Math.sinh(d) / c;
  return normFinite(combine3(k, p, s, X));
}

/** Exact PSU(1,1) frame along directed geodesic a -> b (finite-finite, finite-ideal, ideal-finite, or ideal-ideal). */
export function psuFrameAny(a, b) {
  const ia = isIdealPt(a), ib = isIdealPt(b);
  if (!ia) return psuFrame(a, b);
  if (!ib) return psuMul(psuFrame(b, a), [0, 1, 0, 0, 0]);
  const p0 = footOnAny([0, 0, 1], a, b);
  return psuFrame(p0, b);
}

/** Exact Gauss-Bonnet area of a hyperbolic domain (finite or ideal) from its vertex angles. */
export function domainAreaH(D, A = null) {
  const n = D.n;
  if (!n) return 0;
  if (A && A.angles && A.angles.length === n) {
    return (n - 2) * PI - A.angles.reduce((s, a) => s + a, 0);
  }
  const ideal = D.ideal || D.verts.map(isIdealPt);
  let sum = 0;
  for (let i = 0; i < n; i++) {
    if (ideal[i]) continue;
    const prev = D.verts[(i + n - 1) % n], next = D.verts[(i + 1) % n];
    const f1 = psuFrame(D.verts[i], prev), f2 = psuFrame(D.verts[i], next);
    const rel = psuMul(psuInv(f1), f2);
    sum += Math.abs(Math.atan2(2 * rel[0] * rel[1], rel[0] * rel[0] - rel[1] * rel[1]));
  }
  return (n - 2) * PI - sum;
}

/**
 * Parabolic horocycle jump for a disc point qD using A.ideals: if qD lies inside an ideal vertex's horoball
 * with sideways offset > 0.75 period, apply P^{-k} in O(1) time to snap it to the central strip.
 * Returns { qD, gJump } where gJump is the PSU(1,1) symmetry applied (qD_new = gJump^{-1}(qD_old)), or null if no jump.
 */
export function parabolicJumpDisc(ideals, qD) {
  if (!ideals || !ideals.length) return null;
  for (let i = 0; i < ideals.length; i++) {
    const id = ideals[i];
    const ax = id.cos * qD[0] + id.sin * qD[1];
    const ay = -id.sin * qD[0] + id.cos * qD[1];
    const dx = 1 - ax, dy = -ay;
    const den = dx * dx + dy * dy;
    if (!(den > 1e-18)) continue;
    const r2 = ax * ax + ay * ay;
    const y = (1 - r2) / den;
    if (!(y > 0.02 * id.absS)) continue;
    const x = (-2 * ay) / den;
    const u = (x - id.refX) / id.s;
    if (Math.abs(u) < 0.85) continue;
    const k = Math.round(u);
    if (k === 0) continue;
    // Apply P^k to the tile accumulator (i.e. shift qD by P^{-k}: z -> z - k*s in UHP)
    const xn = x - k * id.s;
    const d2 = xn * xn + (y + 1) * (y + 1);
    const wx = (xn * xn + y * y - 1) / d2;
    const wy = (-2 * xn) / d2;
    const qNew = [id.cos * wx - id.sin * wy, id.sin * wx + id.cos * wy];
    // In Cayley frame (z = i*(1+w)/(1-w)), z -> z + sh has a = 1 + i*(sh/2), b = -i*(sh/2)
    const sh = k * id.s;
    const halfSh = 0.5 * sh;
    const g1 = [1, halfSh, 0, -halfSh, 0];
    const R = psuRot(Math.atan2(id.sin, id.cos));
    const gJump = psuMul(R, psuMul(g1, psuInv(R)));
    return { qD: qNew, gJump };
  }
  return null;
}

/**
 * Cusp depth of disc point qD inside the deepest horocycle of length 1 of A.ideals:
 * depth = ln(y / absS) = -ln(-<p, X>). Positive inside the horoball, negative outside.
 */
export function maxCuspDepthDisc(ideals, qD) {
  if (!ideals || !ideals.length) return -Infinity;
  let best = -Infinity;
  const r2 = qD[0] * qD[0] + qD[1] * qD[1];
  for (let i = 0; i < ideals.length; i++) {
    const id = ideals[i];
    const ax = id.cos * qD[0] + id.sin * qD[1];
    const ay = -id.sin * qD[0] + id.cos * qD[1];
    const den = (1 - ax) * (1 - ax) + ay * ay;
    if (!(den > 1e-18)) return Infinity;
    const y = Math.max(1e-18, 1 - r2) / den;
    const depth = Math.log(y / id.absS);
    if (depth > best) best = depth;
  }
  return best;
}
