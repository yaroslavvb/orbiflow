// fluid-gl-programs.js — Pure matrix/flow math helpers for the fluid's engine (fluid-gl.js and its parts). (The program
// staging and compilation and the FBO helpers it once re-exported are gl-utils.js's, where every engine takes them.)

import { besideZoom } from './exposure.js';
import { toColMajor3, combine3, cross3, dot3, norm3 } from './gl-math.js';
import { psuMaxTravel } from './vendor/motion/motion-60hz.js';
import { bandMaxTravelPx, discMaxTravelPx } from './chain-gl-geom.js';
import { isStripGeom } from './strip-chart.js';
import { detectDevice, POWERVR_D_RE } from './device-profile.js';
import { UHP_ID, KLEIN_ID, BAND_ID, RADIAL_ID } from './chart-ids.js';
export { toColMajor3 };
// What device this is: device-profile.js since Sun 13 Dec 2026, where the fluid's detector stands word for word
// beside the governor's. The two names stay this module's as well.
export { detectDevice, POWERVR_D_RE };

// The maximum offscreen/display render pixel budget per class of card and governor tier: moved whole, with its text and
// its parameters, into src/plan-fluid.js (Sun 13 Dec 2026, the levers' wave), where the decisions by device and level
// stand together. This module exports it from there as before.
export { resolveMaxRenderArea } from './plan-fluid.js';

export const DEFAULT_E_SYMS = [
  { M: [1, 0, 0, 1], t: [0, 0], A: [1, 0, 0, 1], det: 1 },
  { M: [-1, 0, 0, -1], t: [0, 0], A: [-1, 0, 0, -1], det: 1 },
];

/** Four splats round the middle of the piece, each in a colour of its own: what a burst with no splats of its own lays. */
export function buildFallbackBurst(domain) {
  if (!domain) return [];
  const r = domain.splatRadius || 0.14;
  const palette = [
    [0.96, 0.34, 0.46],
    [0.18, 0.88, 0.78],
    [0.98, 0.74, 0.22],
    [0.54, 0.44, 0.98],
  ];
  if (domain.kind === 'E') {
    const pts = domain.frieze
      ? [[0.22, 0.34], [0.76, 0.32], [0.35, 0.64], [0.68, 0.68]]
      : [[0.22, 0.28], [0.76, 0.22], [0.35, 0.65], [0.68, 0.74]];
    const vels = [[2.8, 3.6], [-3.4, 2.5], [3.2, -2.9], [-2.7, -3.5]];
    return pts.map((uv, i) => ({ kind: 'E', uv, v: vels[i], color: palette[i], radius: r }));
  }
  if (domain.kind === 'S') {
    const p0 = norm3(domain.p0 || [0.17, 0.31, 0.935]);
    const e1 = norm3(cross3(Math.abs(p0[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0], p0)), e2 = cross3(p0, e1);
    const rad = Math.min(0.28, r * 1.9);
    const ca = Math.cos(rad), sa = Math.sin(rad);
    const out = [];
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 + 0.35;
      const cx = Math.cos(a), sy = Math.sin(a);
      const p = combine3(ca, p0, sa, combine3(cx, e1, sy, e2));
      // Project onto tangent plane of p so velocity is purely tangential on S^2.
      const b = combine3(-sy, e1, cx, e2), dotP = dot3(b, p);
      const sp = { p, v: [(b[0] - dotP * p[0]) * 4.0, (b[1] - dotP * p[1]) * 4.0, (b[2] - dotP * p[2]) * 4.0] };
      out.push({ kind: 'S', splats: [sp], copies: [sp], color: palette[i], radius: r });
    }
    return out;
  }
  const rad = Math.min(0.28, (domain.rBox || 0.9) * 0.22);
  const out = [];
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + 0.35;
    const x = rad * Math.cos(a);
    const y = rad * Math.sin(a);
    const r2 = x * x + y * y;
    const k = 1 / Math.max(1e-6, 1 - r2);
    const q = [2 * x * k, 2 * y * k, (1 + r2) * k];
    const v = [-4.2 * Math.sin(a), 4.2 * Math.cos(a)];
    out.push({ kind: 'H', copies: [{ q, v }], color: palette[i], radius: r });
  }
  return out;
}

export function invO21Mul(M, B, out = null) {
  // M^{-1} = J M^T J for any M in O^+(2,1) (det = +1 or -1); S = M^{-1} * B is in SO^+(2,1).
  const i0 = M[0], i1 = M[3], i2 = -M[6];
  const i3 = M[1], i4 = M[4], i5 = -M[7];
  const i6 = -M[2], i7 = -M[5], i8 = M[8];
  const dst = out || new Array(9);
  dst[0] = i0 * B[0] + i1 * B[3] + i2 * B[6];
  dst[1] = i0 * B[1] + i1 * B[4] + i2 * B[7];
  dst[2] = i0 * B[2] + i1 * B[5] + i2 * B[8];
  dst[3] = i3 * B[0] + i4 * B[3] + i5 * B[6];
  dst[4] = i3 * B[1] + i4 * B[4] + i5 * B[7];
  dst[5] = i3 * B[2] + i4 * B[5] + i5 * B[8];
  dst[6] = i6 * B[0] + i7 * B[3] + i8 * B[6];
  dst[7] = i6 * B[1] + i7 * B[4] + i8 * B[7];
  dst[8] = i6 * B[2] + i7 * B[5] + i8 * B[8];
  return dst;
}

// An inner band pass starts on texel centres. In a horizontal slide of
// at most one texel the whole interval lies inside the active rectangle,
// even at an edge. Bilinear light is affine on either side of the centre.
// Replace each half by its mean position, splitting an odd middle sample
// equally. Two midpoint samples of this shorter interval are those means.
export function bandInnerSpan(X, span, taps, texelsPerUnit) {
  if (taps <= 2 || Math.abs(X.bi) + Math.abs(X.k) > 1e-12 ||
      !(2 * Math.abs(X.br) * span * texelsPerUnit <= 1)) return 0;
  return taps % 2 ? span * (1 - 1 / (taps * taps)) : span;
}

// A horizontal pass starting on texel centres is a weighted sum of
// neighbouring texels. Accumulate the linear contribution of each tap,
// then read each adjacent pair once at its weighted mean. The screen
// edges still need the original taps to clip the exposure.
export function bandOuterPairs(out, travel, taps) {
  const width = Math.abs(travel);
  if (taps <= 4 || !(width <= 7)) return 0;
  out.fill(0);
  for (let j = 0; j < taps; j++) {
    const x = (j + 0.5) * width / taps, i = Math.floor(x);
    out[i] += 1 - (x - i);
    out[i + 1] += x - i;
  }
  let count = 0;
  for (let i = 0; i < 8; i += 2) {
    const weight = out[i] + out[i + 1];
    if (!weight) break;
    out[i] = Math.sign(travel) * (i + out[i + 1] / weight);
    out[i + 1] = weight / taps;
    count++;
  }
  return count;
}

/** The longest way, of the band's unit (its half-plane's logarithm), whose places a cubic through four of them tells. */
const BAND_CUBIC_WAY = 0.6;

/**
 * In how many stretches an inner pass of the band takes its moments from cubics (bandOnCubics in fluid-shaders-flow-h.js):
 * `travel` is the pass's way at the picture's fastest place and `unit` the band's unit, both in CSS px. 0 where that asks
 * for as many exact places as the pass has moments. Within 0.6 of the unit a cubic keeps within 0.1 px of the true way.
 */
export function bandCubics(travel, unit, taps) {
  const n = Math.max(1, Math.ceil(travel / (BAND_CUBIC_WAY * unit)));
  return taps > 4 * n ? n : 0;
}

/**
 * Where the flow of X has come to at the time tau, as the shutter's taps take it: the four numbers of its matrix, of
 * SU(1, 1) for a disc, or for the half-plane turned by the chart's angle, into `out` from `o`. (chain-gl-geom.js's
 * genExp4 and uhpMob4 are the same numbers in an array of their own; a frame's taps allocate nothing.)
 */
function flowInto(out, o, X, tau, isUhp, cosA, sinA) {
  const k = X.k || 0, br = X.br || 0, bi = X.bi || 0;
  const d = (br * br + bi * bi - k * k) * tau * tau;
  let c, s;
  if (d > 1e-7) { const th = Math.sqrt(d); c = Math.cosh(th); s = Math.sinh(th) / th; }
  else if (d < -1e-7) { const th = Math.sqrt(-d); c = Math.cos(th); s = Math.sin(th) / th; }
  else { c = 1 + 0.5 * d; s = 1 + d / 6; }
  s *= tau;
  motionInto(out, o, c, s * k, s * br, s * bi, isUhp, cosA, sinA);
}

/** The motion of SU(1, 1) whose numbers are c, g1, g2 and g3, as the taps take it. */
export function motionInto(out, o, c, g1, g2, g3, isUhp, cosA, sinA) {
  if (isUhp) {
    const pr = cosA * g2 - sinA * g3;
    const pi = sinA * g2 + cosA * g3;
    out[o] = c + pi;
    out[o + 1] = pr + g1;
    out[o + 2] = pr - g1;
    out[o + 3] = c - pi;
  } else {
    out[o] = c;
    out[o + 1] = g1;
    out[o + 2] = g2;
    out[o + 3] = g3;
  }
}

/** The flow of X at the middle of each of `taps` equal parts of the time from tau0 to tau1, in steps: four numbers to a tap. (`grown`: a zoom beside it, and `part`, how the slide goes with that: exposure.js.) */
export function fillFlowTapMatsH(outBuf, X, tau0, tau1, taps, isUhp, cosA, sinA, grown = 0, part = besideZoom) {
  const dt = (tau1 - tau0) / taps;
  for (let j = 0; j < taps; j++) flowInto(outBuf, j * 4, X, part(tau0 + (j + 0.5) * dt, grown), isUhp, cosA, sinA);
}

export function packHypWallBuf(walls, maxWalls, rowStride, out) {
  const count = Math.min(maxWalls, Array.isArray(walls) ? walls.length : 0);
  out.fill(0);
  let minWz = Infinity;
  for (let i = 0; i < count; i++) {
    const { w, gInv, flip, colorSwap } = walls[i];
    if (w[2] < minWz) minWz = w[2];
    const o = i * 4;
    out[o] = w[0]; out[o + 1] = w[1]; out[o + 2] = w[2]; out[o + 3] = flip ? -1.0 : 1.0;
    out[rowStride + o] = gInv[0]; out[rowStride + o + 1] = gInv[3]; out[rowStride + o + 2] = gInv[6]; out[rowStride + o + 3] = colorSwap || 0;
    out[2 * rowStride + o] = gInv[1]; out[2 * rowStride + o + 1] = gInv[4]; out[2 * rowStride + o + 2] = gInv[7];
    out[3 * rowStride + o] = gInv[2]; out[3 * rowStride + o + 1] = gInv[5]; out[3 * rowStride + o + 2] = gInv[8];
  }
  const inradiusCosh = count === 0 ? 1e9 : Math.max(1.0, Math.sqrt(0.5 * (1.0 + Math.max(1.0, minWz))) - 1e-3);
  return { count, inradiusCosh };
}

const uhpProbeScratch = new Float64Array(12), uhpFlowScratch = new Float64Array(4);

/** How far the fastest of six places of a half-plane's picture goes in the time `open`, CSS px. */
function uhpFlowTravelPx(G, W, X, open) {
  flowInto(uhpFlowScratch, 0, X, open, true, G.cosA, G.sinA);
  const m0 = uhpFlowScratch[0], m1 = uhpFlowScratch[1], m2 = uhpFlowScratch[2], m3 = uhpFlowScratch[3];
  const uSpan = W / (2 * G.S), vTop = Math.max(0.2, (G.y0 - 4) / G.S);
  uhpProbeScratch[0] = 0;             uhpProbeScratch[1] = Math.min(1, 0.5 * vTop);
  uhpProbeScratch[2] = 0;             uhpProbeScratch[3] = 0.9 * vTop;
  uhpProbeScratch[4] = -0.85 * uSpan; uhpProbeScratch[5] = 0.85 * vTop;
  uhpProbeScratch[6] = 0.85 * uSpan;  uhpProbeScratch[7] = 0.85 * vTop;
  uhpProbeScratch[8] = -0.96 * uSpan; uhpProbeScratch[9] = 0.95 * vTop;
  uhpProbeScratch[10] = 0.96 * uSpan; uhpProbeScratch[11] = 0.95 * vTop;
  let best = 0;
  for (let i = 0; i < 12; i += 2) {
    const u = uhpProbeScratch[i], v = uhpProbeScratch[i + 1];
    const dr = m2 * u + m3, di = m2 * v, den = dr * dr + di * di;
    if (!(den > 1e-12)) continue;
    const nr = m0 * u + m1;
    const dist = Math.hypot((nr * dr + m0 * v * di) / den - u, v / den - v) * G.S;
    if (dist > best && Number.isFinite(dist)) best = dist;
  }
  return best;
}

/** How far the fastest place of a hyperbolic picture goes in the time `open`, CSS px, by its chart (the flow of the shutter). */
export function hypFlowTravelPx(G, W, H, X, open, Rpx) {
  if (G.chartId === BAND_ID) return bandMaxTravelPx(G, W, H, X, open);
  if (isStripGeom(G)) return discMaxTravelPx(G, W, H, X, open);
  return G.chartId === UHP_ID ? uhpFlowTravelPx(G, W, X, open) : (G.chartId === KLEIN_ID || G.chartId === RADIAL_ID ? 2.0 : 1.0) * psuMaxTravel(X, open) * Rpx;
}
