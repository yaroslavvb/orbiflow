// fluid-hyp-window.js — Where a hyperbolic zoom window lies and how large it is, in numbers alone: its three charts and the
// hyperboloid, the sizes its grids and its pitch go by, and the shift of the piece that takes one camera to the next by the
// shortest way (findBestHypShift).

import { MAX_FLUID_WALLS } from './domain-capacity.js';
import { apply, inv as hypInv, mul as hypMul } from './hyp.js';
import { maxAbsDiff3 } from './gl-math.js';
import { snapHalfSpan } from './fluid-zoom-core.js';

export const I3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];

/** Convert a local Poincaré-disc coordinate z = [zx, zy] to a hyperboloid point p in H^2. */
export function poincareToHyp(z) {
  let zx = z[0];
  let zy = z[1];
  let r2 = zx * zx + zy * zy;
  if (r2 >= 0.996) {
    const s = Math.sqrt(0.996 / r2);
    zx *= s; zy *= s; r2 = 0.996;
  }
  const k = 1 / Math.max(1e-5, 1 - r2);
  return [2 * zx * k, 2 * zy * k, (1 + r2) * k];
}

/** Convert a hyperboloid point p = [x, y, z] in H^2 to Poincaré-disc coordinate z. */
export function hypToPoincare(p) {
  const k = 1 / Math.max(1, 1 + p[2]);
  return [p[0] * k, p[1] * k];
}

/** Convert a local UHP coordinate [u, v] to a hyperboloid point p in H^2. */
export function uhpToHyp(u) {
  const v = Math.max(1e-4, u[1]);
  const iv = 1 / v;
  const u2v2 = u[0] * u[0] + v * v;
  return [u[0] * iv, 0.5 * (u2v2 - 1) * iv, 0.5 * (u2v2 + 1) * iv];
}

/** Convert a hyperboloid point p in H^2 to local UHP coordinate [u, v] (rationalized for p.y > 0). */
export function hypToUhp(p) {
  const den = p[1] > 0
    ? (1 + p[0] * p[0]) / Math.max(1e-6, p[2] + p[1])
    : Math.max(1e-6, p[2] - p[1]);
  const d = Math.max(1e-6, den);
  return [p[0] / d, 1 / d];
}

/**
 * The charts that a window lies on, by their numbers (`mode`, and uWinMode in the shaders): Poincaré's disc, the half-plane, and the
 * band (chart.js). The band's own picture has a window of the third: a texel of it is as large on the screen at the ends of the
 * strip as in the middle, where one of the disc's is three times as large there.
 */
export const WIN_DISC = 0, WIN_UHP = 1, WIN_BAND = 2;

/** The place (x, y) of such a chart on the hyperboloid, written into `p`. */
export function fromWin(mode, x, y, p) {
  if (mode === WIN_BAND) {
    const k = 1 / Math.max(1e-3, Math.cos(y));
    p[0] = Math.sinh(x) * k; p[1] = Math.sin(y) * k; p[2] = Math.cosh(x) * k;
    return p;
  }
  const r2 = x * x + y * y, up = mode === WIN_UHP, k = up ? 0.5 / Math.max(1e-4, y) : 1 / Math.max(1e-5, 1 - r2);
  p[0] = 2 * x * k; p[1] = up ? (r2 - 1) * k : 2 * y * k; p[2] = (1 + r2) * k;
  return p;
}

/** … and the point (q0, q1, q2) of the hyperboloid on that chart, written into `w`. */
export function toWin(mode, q0, q1, q2, w) {
  if (mode === WIN_BAND) {
    w[0] = Math.asinh(q0 / Math.sqrt(1 + q1 * q1)); w[1] = Math.atan(q1);
    return w;
  }
  const up = mode === WIN_UHP, d = Math.max(1e-6, !up ? 1 + q2 : q1 > 0 ? (1 + q0 * q0) / (q2 + q1) : q2 - q1);
  w[0] = q0 / d; w[1] = up ? 1 / d : q1 / d;
  return w;
}

/** What a length of the plane takes of such a chart, at the place (x, y) there: 1 over the plane's unit. */
export const shrinkAt = (mode, x, y) => Math.max(1e-4, mode === WIN_UHP ? y : mode === WIN_BAND ? Math.cos(y) : (1 - x * x - y * y) / 2);

/**
 * A window as it is laid anew: the halves of its sides on the chart `mode` and its texels, for the halves asked for (`half`; `custom`: each of its own, where the window is no square of the disc), as many texels as a square of `texels` a side
 * has, and at most `most` to a side.
 */
export function freshWindow(mode, half, custom, texels, most) {
  const [dyeW, dyeH] = custom ? rectGridSize(texels, half[0] / Math.max(1e-5, half[1]), most, 256, 64) : [texels, texels];
  const pitch = custom ? snapPitch(Math.max((2 * half[0]) / dyeW, (2 * half[1]) / dyeH), 0) : (2 * snapHypSpan(half[0], 0)) / dyeW;
  const k = 0.5 * pitch * (mode === WIN_DISC ? Math.min(1, 1.84 / (pitch * Math.max(dyeW, dyeH))) : 1);
  return { dyeW, dyeH, half: [k * dyeW, k * dyeH] };
}

/** Compute aspect-matched grid dimensions [w, h] keeping area near `baseSide * baseSide`. */
export function rectGridSize(baseSide, wantAr, maxSide = 4096, minSide = 256, mult = 64) {
  const ar = Math.max(0.25, Math.min(4, Number.isFinite(wantAr) && wantAr > 0 ? wantAr : 1));
  if (Math.abs(Math.log(ar)) < 0.14) {
    const s = Math.max(minSide, Math.min(maxSide, Math.round(baseSide / mult) * mult));
    return [s, s];
  }
  const area = baseSide * baseSide;
  let w = Math.sqrt(area * ar);
  let h = Math.sqrt(area / ar);
  if (w > maxSide) { h *= maxSide / w; w = maxSide; }
  if (h > maxSide) { w *= maxSide / h; h = maxSide; }
  w = Math.max(minSide, Math.min(maxSide, Math.round(w / mult) * mult));
  h = Math.max(minSide, Math.min(maxSide, Math.round(h / mult) * mult));
  return [w, h];
}

/** Half a window's side on the disc, in sixths of an octave with hysteresis (exported for unit tests). */
export const snapHypSpan = (wantHalfR, prevHalfR = 0) => snapHalfSpan(wantHalfR, prevHalfR, 6, 1.03, 0.5);

/** … and the side of a texel, the same way. */
export function snapPitch(wantPitch, prevPitch = 0) {
  const safe = Math.max(1e-5, Number.isFinite(wantPitch) ? wantPitch : 0.01);
  if (prevPitch > 0 && safe <= prevPitch * 1.03 && safe >= prevPitch * 0.56) return prevPitch;
  const k = Math.ceil((Math.log2(safe) * 6) - 1e-9);
  return Math.max(1e-5, Math.pow(2, k / 6));
}

const DISC_PROBES = [[0, 0], [0.6, 0], [-0.6, 0], [0, 0.6], [0, -0.6]];
const HYP_PROBES = DISC_PROBES.map(([x, y]) => poincareToHyp([x, y]));

function maxDiscTravel(S) {
  let worst = 0;
  for (let i = 0; i < HYP_PROBES.length; i++) {
    const p = apply(S, HYP_PROBES[i]);
    const denom = 1 + p[2];
    if (!(denom > 1e-6)) return Infinity;
    const dz = Math.hypot(p[0] / denom - DISC_PROBES[i][0], p[1] / denom - DISC_PROBES[i][1]);
    if (dz > worst) worst = dz;
  }
  return worst;
}

/** Find the group-equivalent hyperbolic shift S = inv(B) * nextM minimizing 5-point Poincaré-disc travel. */
export function findBestHypShift(prevM, nextM, walls = null, maxWalls = MAX_FLUID_WALLS) {
  let bestS = hypMul(hypInv(prevM), nextM);
  let bestTravel = maxDiscTravel(bestS);
  const lim = Array.isArray(walls) ? Math.min(maxWalls, walls.length) : 0;
  if (lim === 0 || (bestTravel <= 0.05 && maxAbsDiff3(bestS, I3) <= 0.06)) return bestS;

  const hop1 = [];
  for (let i = 0; i < lim; i++) {
    const wg = walls[i] && walls[i].g;
    if (!wg) continue;
    const B = hypMul(wg, prevM);
    const cand = hypMul(hypInv(B), nextM);
    const tr = maxDiscTravel(cand);
    hop1.push({ g: wg, B, tr });
    if (tr < bestTravel) { bestTravel = tr; bestS = cand; }
  }
  if (bestTravel > 0.03 && hop1.length > 0) {
    const candidates = hop1.length > 14 ? hop1.slice().sort((a, b) => a.tr - b.tr).slice(0, 12) : hop1;
    for (let i = 0; i < candidates.length; i++) {
      for (let j = 0; j < candidates.length; j++) {
        const cand2 = hypMul(hypInv(hypMul(candidates[j].g, candidates[i].B)), nextM);
        const tr2 = maxDiscTravel(cand2);
        if (tr2 < bestTravel) { bestTravel = tr2; bestS = cand2; }
      }
    }
  }
  return bestS;
}

/**
 * How far the shift S of the piece moves the picture of the window `win`, in parts of the window: the most that any of five
 * places about its middle goes.
 */
export function maxWinTravel(S, { mode, center, half }) {
  if (mode === WIN_DISC) return maxDiscTravel(S) / Math.max(1e-4, Math.max(half[0], half[1]));
  let worst = 0;
  const inv2X = 0.5 / Math.max(1e-4, half[0]), inv2Y = 0.5 / Math.max(1e-4, half[1]);
  for (const [fx, fy] of [[0, 0], [-0.3, 0], [0.3, 0], [0, -0.3], [0, 0.3]]) {
    const u = center[0] + 2 * fx * half[0];
    const v = mode === WIN_UHP ? Math.max(0.02, center[1] + 2 * fy * half[1]) : center[1] + 2 * fy * half[1];
    const p = apply(S, fromWin(mode, u, v, [0, 0, 1]));
    if (!(p[2] > 0)) return Infinity;
    const [u2, v2] = toWin(mode, p[0], p[1], p[2], [0, 0]);
    const d = Math.hypot((u2 - u) * inv2X, (v2 - v) * inv2Y);
    if (d > worst) worst = d;
  }
  return worst;
}
