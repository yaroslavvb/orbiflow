// fluid-quality.js — Single source of truth for adaptive simulation/dye grid resolution,
// viewport pixels-per-texel (PPT) sampling across all H/S/E charts, child-zoom framing,
// and brush normalization.

import { chartGeom, unproject as unprojectHyp, scaleMax, bandPoint, BAND_ID, RADIAL_ID } from './chart.js';
import { radialRho } from './radial-chart.js';
import { sphereChartGeom, sphereScaleAt, peirceToS2, peirceConformalScale } from './sphere-chart.js';
import {
  euclidChartGeom,
  euclidSubtype,
  unprojectEuclid,
  euclidScaleAt,
} from './euclid-chart.js';
import { mul as hypMul, rot as hypRot, ty as hypTy, inv as hypInv, toOrigin, toDisc as hypToDisc } from './hyp.js';
import { TAP_PITCH_PX } from './exposure-spacing.js';
import { apply3, dot3, norm3, transpose3 } from './gl-math.js';

// The half-width threshold in Poincare disc units above which a hyperbolic domain counts as wide: moved whole into
// src/plan-fluid.js with the ink grid's rule that reads it (below); this module exports it from there as before.
export { WIDE_PIECE } from './plan-fluid.js';

/** PPT threshold above which nested fine-scale zoom child solvers activate. */
export const CHILD_PPT_THRESHOLD = 1.45;

/** PPT threshold above which spherical tangent-plane zoom child solver activates. */
export const SPHERE_CHILD_PPT_THRESHOLD = 1.60;

const I3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];

/**
 * How large a moving picture is drawn before the shutter goes over it, as a part of the still one's size: `least`
 * where the frame's smear hides what is left out, and all of it where the picture hardly moves. `smear` is how far
 * the picture goes while the frame is exposed, in device px.
 *
 * The half-plane on a tablet was drawn at 0.68 as soon as it moved at all, and whole again in the first frame after
 * the shutter had closed: as a drag came to rest the picture was 14 % sharper from one frame to the next, under his
 * eye ("I don't want to have these sharp transitions between qualities while I'm looking at the picture", 7 Dec 2026,
 * 14:31). By the smear it is whole before the shutter closes. Every device goes by this rule: a phone (0.67) and the
 * laptop (0.78) went by the speed of the hand, and were still small in their last moving frame.
 */
export function movingScale(smear, least) {
  const t = Math.max(0, Math.min(1, (smear - 2) / 8));
  return 1 - (1 - least) * t * t * (3 - 2 * t);
}

// The adaptive velocity/pressure simulation grid resolution for a domain & chart, and the adaptive dye texture
// resolution for a domain, chart and zoom level, with the helper both called (which charts of a flat surface are its
// wide views): moved whole, with their text and their parameters, into src/plan-fluid.js (Sun 13 Dec 2026, the
// levers' wave), where the decisions by device and level stand together. This module exports them from there as before.
export { wantAdaptiveSimRes, wantAdaptiveDyeRes } from './plan-fluid.js';

/**
 * The moments of the fluid's shutter for an exposure with a soft end (exposure.js), in passes over the sharp picture:
 * `n2` in the pass that paints the screen, weighed by the exposure's shape (exposureWeights), and `n1` and `n0` in the
 * passes before it, each of which fills the gaps of the next evenly. `n1` and `n2` come in as the even step's;
 * `reachPx` is the picture's way over the whole exposure, its soft end too, in CSS px. The n0 * n1 * n2 moments stand
 * no further than TAP_PITCH_PX apart.
 *
 * `few`: a phone, and a tablet under a finger, where a read of the whole screen counts. Six moments in the last pass
 * are enough: a step of 37 px on his phone leaves 1.5 jnd in six and 1.6 in eight, where the even step leaves 10.6
 * (ghost-model.js). They cost two reads a pixel more than the even step's four. The passes before, at two thirds of
 * the size, have as few as fill the gaps: one up to five moments, two of about the square root each from there on.
 */
export function softFlowPlan({ n1, n2 }, reachPx, few = false) {
  const last = few ? 6 : Math.max(6, n2 + (n2 & 1));
  const fill = Math.max(1, Math.ceil(reachPx / (last * TAP_PITCH_PX) - 1e-9));
  if (few ? fill <= 5 : fill <= n1) return { n0: 1, n1: few ? Math.max(2, fill) : n1, n2: last };
  // (20 moments at most in either: a way of 3200 px in the fewest, the edge of the half-plane in a fast drag)
  const mid = Math.min(20, few ? Math.ceil(Math.sqrt(fill)) : Math.max(n1, Math.ceil(fill / 20)));
  return { n0: Math.min(20, Math.ceil(fill / mid)), n1: mid, n2: last };
}

function computePercentile95(values) {
  if (!Array.isArray(values) || values.length === 0) return 0;
  const sorted = values.filter(Number.isFinite).slice().sort((a, b) => a - b);
  if (sorted.length === 0) return 0;
  const pos = 0.95 * (sorted.length - 1);
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  if (lo === hi) return sorted[lo];
  const frac = pos - lo;
  return sorted[lo] * (1 - frac) + sorted[hi] * frac;
}

// Keep the projected spacing in observer coordinates. A sharp edge
// outside a blurry zone cannot conceal the coarsest sample inside it.
// Zero means the visible chart supplied no samples to that region.
export function regionPpt(samples, W, H) {
  const r = { top: 0, bottom: 0, left: 0, right: 0, center: 0 };
  const x0 = W * .25, x1 = W * .75, y0 = H * .25, y1 = H * .75;
  for (const { sx, sy, ppt } of samples) {
    if (sx < 0 || sy < 0 || sx > W || sy > H || !(ppt > 0 && Number.isFinite(ppt))) continue;
    if (sy < y0) r.top = Math.max(r.top, ppt);
    if (sy > y1) r.bottom = Math.max(r.bottom, ppt);
    if (sx < x0) r.left = Math.max(r.left, ppt);
    if (sx > x1) r.right = Math.max(r.right, ppt);
    if (sx >= x0 && sx <= x1 && sy >= y0 && sy <= y1) r.center = Math.max(r.center, ppt);
  }
  return r;
}

// Project a capped disc texture into the actual backing store. At
// radius r the parent spacing falls with (1-r²), whereas the centered
// child's spacing is constant. Reserve the child for the middle when
// the 1280 grid would otherwise be stretched across the whole disc.
export function discDetailRadius(G, dpr, limit) {
  const onePixel = limit / Math.max(1, 2 * G.Rpx * dpr);
  // Cover at least the middle half plus the edge feather. Do not chase
  // transient changes in dynamic resolution by shifting the camera.
  return Math.min(.92, Math.max(.61, onePixel));
}

function blendWithChildPpt(parentPpt, childPpt, blendWeight) {
  if (!(childPpt > 0) || !(blendWeight > 0.05)) return parentPpt;
  const target = Math.min(parentPpt, childPpt);
  const w = Math.max(0, Math.min(1, blendWeight));
  return parentPpt + (target - parentPpt) * w;
}

// Axis bounds of the visible part of the disc. At a diagonal crop the
// nearest point on the other axis limits the chord. Intersecting the
// bounding square alone can put its midpoint outside the circle.
function visibleDisc(G, W, H) {
  const { cx, cy, Rpx } = G;
  const dx = Math.max(0, -cx, cx - W), dy = Math.max(0, -cy, cy - H);
  const r2 = .9995 * Rpx * Rpx;
  if (dx * dx + dy * dy >= r2) return null;
  const rx = Math.sqrt(r2 - dy * dy), ry = Math.sqrt(r2 - dx * dx);
  return {
    left: Math.max(0, cx - rx), right: Math.min(W, cx + rx),
    top: Math.max(0, cy - ry), bottom: Math.min(H, cy + ry),
  };
}

export const HYP_CHILD_FEATHER = 0.085;
export const HYP_RIM_FEATHER = 0.04;
const HYP_WIN_OPAQUE = 0.88; // 1 - 2*(0.004 + 0.04) = 0.912, with 3% snap hysteresis

/** Convert a hyperboloid point p in H^2 to local UHP (u, v), rationalized against cancellation for p.y > 0. */
export function hypToLocalUhp(p) {
  const den = p[1] > 0
    ? (1 + p[0] * p[0]) / Math.max(1e-6, p[2] + p[1])
    : Math.max(1e-6, p[2] - p[1]);
  const d = Math.max(1e-6, den);
  return [p[0] / d, 1 / d];
}

function localUhpWindow(g, crop, x, y, center, W, H) {
  const vx = x - g.cx;
  const vy = -(y - g.cy);
  if (!(vx * vx + vy * vy > 1e-6)) return null;
  const ang = Math.atan2(vx, -vy);
  const R = hypRot(-ang);
  const pm = apply3(R, center.p);
  const denM = pm[1] > 0
    ? (1 + pm[0] * pm[0]) / Math.max(1e-6, pm[2] + pm[1])
    : Math.max(1e-6, pm[2] - pm[1]);
  if (!(denM > 1e-6) || !Number.isFinite(denM)) return null;
  const v0 = 1 / denM;
  const Cinv = hypMul(hypTy(-Math.log(v0)), R);
  const C = hypInv(Cinv);

  let uMin = Infinity, uMax = -Infinity, vMin = Infinity, vMax = -Infinity, vPeak = 0;
  const pts = [];
  const x0 = crop.left, x1 = crop.right, y0 = crop.top, y1 = crop.bottom;
  for (let iy = 0; iy <= 8; iy++) {
    const sy = y0 + ((y1 - y0) * iy) / 8;
    for (let ix = 0; ix <= 8; ix++) {
      const sx = x0 + ((x1 - x0) * ix) / 8;
      const q = unprojectHyp(g, sx, sy);
      if (!q) continue;
      const pL = apply3(Cinv, q.p);
      const [u, v] = hypToLocalUhp(pL);
      if (!Number.isFinite(u) || !Number.isFinite(v) || v <= 0) continue;
      if (v > vPeak) vPeak = v;
      pts.push([u, v]);
    }
  }
  if (pts.length < 3 || !(vPeak > 1e-4) || vPeak > 64) return null;
  // Drop ultra-compressed rim slivers (where the parent grid is already sub-pixel sharp) so vMin stays bounded.
  const vKeep = Math.max(0.02, 0.03 * vPeak);
  for (let i = 0; i < pts.length; i++) {
    const [u, v] = pts[i];
    if (v < vKeep) continue;
    if (u < uMin) uMin = u;
    if (u > uMax) uMax = u;
    if (v < vMin) vMin = v;
    if (v > vMax) vMax = v;
  }
  if (!(uMax > uMin) || !(vMax > vMin)) return null;
  const padU = Math.max(0.02, (uMax - uMin) * (1 / HYP_WIN_OPAQUE - 1) * 0.5);
  const padV = Math.max(0.02, (vMax - vMin) * (1 / HYP_WIN_OPAQUE - 1) * 0.5);
  const loU = uMin - padU, hiU = uMax + padU;
  const loV = Math.max(0.01, vMin - padV), hiV = vMax + padV;
  const halfU = Math.max(0.01, 0.5 * (hiU - loU));
  const halfV = Math.max(0.01, 0.5 * (hiV - loV));
  if (!(halfU < 24 && halfV < 24)) return null;
  return {
    C, Cinv,
    winMode: 1,
    winCenter: [0.5 * (loU + hiU), 0.5 * (loV + hiV)],
    winHalf: [halfU, halfV],
    feather: HYP_RIM_FEATHER,
  };
}

function discWindow(g, W, H) {
  if (g.deep) {
    // In deep mode, local coordinates are already O(1) normalized UHP (modes 1,3,4) or conformal disc (mode 2).
    if (g.deep.mode === 2) {
      return { C: I3.slice(), Cinv: I3.slice(), wantHalfR: 0.5, vCenter: 1, discPxScale: 2 * g.deep.scalePx, visible: true };
    }
    return { C: I3.slice(), Cinv: I3.slice(), wantHalfR: 0.92, vCenter: 1, discPxScale: 2 * g.deep.vRefPx, visible: false };
  }
  const crop = visibleDisc(g, W, H);
  const klein = g.chartId === 2, radial = g.chartId === RADIAL_ID;
  // (px to Poincare's disc's unit at the middle: twice the middle's scale, which is Rpx / 2 there, Rpx in Klein's
  //  disc, and Rpx f'(0) in a radial view)
  const scale = radial ? 2 * g.originScale : (klein ? 2 : 1) * g.Rpx;
  // (a radius of the picture, in the rim's radii, as a radius of Poincare's disc)
  const toDiscR = (k) => (klein ? k / (1 + Math.sqrt(1 - k * k)) : radial ? Math.tanh(radialRho(g.rk, g.ra, Math.min(k, 0.999)) / 2) : k);
  const kMost = klein || radial ? .96 : .92;
  const x = crop && (crop.left + crop.right) / 2;
  const y = crop && (crop.top + crop.bottom) / 2;
  const center = crop && unprojectHyp(g, x, y);
  // A vanishing sliver can require subtracting two enormous, nearly
  // equal float32 coordinates in the shader. Leave it to the parent.
  if (!center || center.p[2] > 64) {
    return { C: I3.slice(), Cinv: I3.slice(), wantHalfR: .92, vCenter: 1, discPxScale: scale, visible: false };
  }
  const k = Math.min(kMost, .52 * Math.max(W, H) / Math.max(10, g.Rpx));
  const centered = Math.max(.015, toDiscR(k));
  if (Math.abs(x - g.cx) + Math.abs(y - g.cy) < 1e-7) {
    const winZoomed = g.zoom >= 1.25;
    let halfX = centered, halfY = centered;
    if (winZoomed) {
      const kx = Math.min(kMost, (0.5 * W) / (Math.max(10, g.Rpx) * HYP_WIN_OPAQUE));
      const ky = Math.min(kMost, (0.5 * H) / (Math.max(10, g.Rpx) * HYP_WIN_OPAQUE));
      halfX = Math.max(.015, toDiscR(kx));
      halfY = Math.max(.015, toDiscR(ky));
    }
    return {
      C: I3.slice(), Cinv: I3.slice(), wantHalfR: centered, vCenter: 1, discPxScale: scale,
      ...(winZoomed ? { winMode: 0, winCenter: [0, 0], winHalf: [halfX, halfY], feather: HYP_RIM_FEATHER } : null),
    };
  }
  const Cinv = toOrigin(center.p);
  const discPxScale = 2 * scaleMax(g, center.p);
  // Measure in screen pixels first. A single radial scale misses the
  // large difference between radial and tangential stretch in Klein.
  // The shader is fully opaque to .822 of the half-span. Reserve room
  // for the span quantizer and for small pans on the retained texture.
  let extent = 0;
  let extX = 0, extY = 0;
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
    if (!i && !j) continue;
    const q = unprojectHyp(g, x + .41 * i * (crop.right - crop.left), y + .41 * j * (crop.bottom - crop.top));
    if (!q) continue;
    const [u, v] = hypToDisc(apply3(Cinv, q.p));
    // Compressed pixels at the horizon need less detail. Let their
    // influence fall continuously to zero as they leave the picture.
    const weight = Math.min(1, 4 * scaleMax(g, q.p) / discPxScale);
    extX = Math.max(extX, weight * Math.abs(u));
    extY = Math.max(extY, weight * Math.abs(v));
    extent = Math.max(extent, weight * Math.max(Math.abs(u), Math.abs(v)));
  }
  // Keep at least the centered framing until the rim compresses it.
  // There a .625 half-span keeps the snapped square's corners inside
  // the local unit disc. The parent fills the surrounding fine repeats.
  const cap = Math.max(.625, .92 * discPxScale / scale);
  const wantHalfR = Math.min(cap, Math.max(centered, extent / .78));
  // Near the rim (center.p[2] > 1.85), switch the child solver to a local Cayley UHP chart
  // so texel density stays uniform top-to-bottom instead of magnifying the interior 3x-6x.
  const uhpWin = center.p[2] > 1.85 ? localUhpWindow(g, crop, x, y, center, W, H) : null;
  if (uhpWin) {
    return { C: uhpWin.C, Cinv: uhpWin.Cinv, wantHalfR, vCenter: 1, discPxScale, winMode: 1, winCenter: uhpWin.winCenter, winHalf: uhpWin.winHalf, feather: uhpWin.feather };
  }
  if (g.zoom >= 1.25 && extX > 0 && extY > 0) {
    const hx = Math.min(cap, Math.max(0.015, extX / HYP_WIN_OPAQUE));
    const hy = Math.min(cap, Math.max(0.015, extY / HYP_WIN_OPAQUE));
    return { C: hypInv(Cinv), Cinv, wantHalfR, vCenter: 1, discPxScale, winMode: 0, winCenter: [0, 0], winHalf: [hx, hy], feather: HYP_RIM_FEATHER };
  }
  return { C: hypInv(Cinv), Cinv, wantHalfR, vCenter: 1, discPxScale };
}

/**
 * Compute optimal child frame (C, Cinv in SO+(2,1)) and Poincaré-disc half-extent `wantHalfR`
 * for any hyperbolic chart (`disc`, `uhp`, `klein`, `band`) so UHP biases onto the upper visible region
 * and Disc/Klein tightly frame the visible viewport without overshooting.
 */
export function computeHypChildPlan(chart, { W = 800, H = 600, uhpAngle = 0, zoom = 1, G = null } = {}) {
  const g = G || chartGeom(chart, W, H, uhpAngle, zoom);
  if (g.chartId === 1 && !g.deep) {
    // At large zoom the entire viewport fits inside the fine window.
    // Center at the geometric mean of the extreme heights so the top
    // and bottom are equidistant in the disc. For horizontal offset x
    // and height y, the child coordinates are (2cx, x²+y²-c²) / D.
    // Check the true extrema (including the interior x maximum), then
    // leave the shader's blend border plus 3% snap hysteresis outside.
    const top = g.y0, bottom = top - H, side = W / 2;
    if (bottom > 0) {
      const c = Math.sqrt(top * bottom);
      const bound = (x, y) => Math.max(2 * c * x, Math.abs(x*x + y*y - c*c)) / (x*x + (y+c)*(y+c));
      const extent = Math.max(bound(0, bottom), bound(side, top), bound(side, bottom),
        bound(Math.min(side, bottom + c), bottom)) / .79;
      if (extent < .22) {
        const vCenter = c / g.S;
        const C = hypMul(hypRot(-g.uhpAngle), hypTy(Math.log(vCenter)));
        return { C, Cinv: hypInv(C), wantHalfR: Math.max(.015, extent),
          vCenter, discPxScale: 2*c, fullViewport: true };
      }
    }
    const vBot = Math.max(0.04, (g.y0 - H) / Math.max(10, g.S));
    const vTop = Math.max(vBot + 0.25, (g.y0 - 4) / Math.max(10, g.S));
    const tallOrSquare = H >= 0.9 * W;
    const vCenter = Math.max(1.0, Math.sqrt(vBot * vTop), (tallOrSquare ? 0.78 : 0.72) * vTop);
    const C = hypMul(hypRot(-g.uhpAngle), hypTy(Math.log(vCenter)));
    const Cinv = hypInv(C);
    const xLeft = Math.min(8, 0.02 * W);
    const xRight = Math.max(W - 8, 0.98 * W);
    const probes = tallOrSquare
      ? [
          [0.5 * W, 4],
          [xLeft, 4],
          [xRight, 4],
          [xLeft, 0.35 * H],
          [xRight, 0.35 * H],
          [xLeft, 0.55 * H],
          [xRight, 0.55 * H],
          [xLeft, 0.76 * H],
          [0.5 * W, 0.76 * H],
          [xRight, 0.76 * H],
          [0.5 * W, Math.min(H - 6, g.y0 - 6)],
        ]
      : [
          [0.5 * W, 6],
          [0.02 * W, 6],
          [0.98 * W, 6],
          [0.02 * W, 0.35 * H],
          [0.98 * W, 0.35 * H],
          [0.5 * W, Math.min(H - 6, g.y0 - 6)],
        ];
    let maxCoord = 0.22;
    for (let i = 0; i < probes.length; i++) {
      const unp = unprojectHyp(g, probes[i][0], probes[i][1]);
      if (!unp) continue;
      // Cover upper and mid visible UHP region cleanly at 1x
      const vPt = (g.y0 - probes[i][1]) / Math.max(10, g.S);
      if (tallOrSquare ? (vPt < 0.16 * vCenter) : (vPt < 0.48 * vCenter && vBot < 0.25)) continue;
      const qL = apply3(Cinv, unp.p);
      qL[2] = Math.hypot(1, qL[0], qL[1]);
      const zL = hypToDisc(qL);
      const m = Math.max(Math.abs(zL[0]), Math.abs(zL[1]));
      if (m > maxCoord) maxCoord = m;
    }
    const wantHalfR = Math.max(0.015, Math.min(0.92, maxCoord * (tallOrSquare ? 1.12 : 1.03)));
    return { C, Cinv, wantHalfR, vCenter, discPxScale: 2 * g.S * vCenter };
  }

  if (g.chartId === BAND_ID && !g.deep) {
    // (about the picture's middle, as far as its sides and its head and foot go there, told in the disc: the band's
    // middle line is the disc's level diameter, its unit twice that of a disc of the radius 2 S)
    const cross = g.upright ? W : H, alongSpan = g.upright ? H : W;
    const along = Math.tanh(alongSpan / (4 * g.S)), up = Math.tan(Math.min(1.2, cross / (2 * g.S)) / 2);
    const wantHalfR = Math.max(0.015, Math.min(0.92, Math.max(along, up) / 0.78));
    const hx = Math.max(0.015, Math.min(0.92, (g.upright ? up : along) / HYP_WIN_OPAQUE));
    const hy = Math.max(0.015, Math.min(0.92, (g.upright ? along : up) / HYP_WIN_OPAQUE));
    return {
      C: I3.slice(), Cinv: I3.slice(), wantHalfR, vCenter: 1, discPxScale: 2 * g.S,
      winMode: 0, winCenter: [0, 0], winHalf: [hx, hy], feather: HYP_RIM_FEATHER,
    };
  }

  return discWindow(g, W, H);
}

// view maps world to screen. Both the parent and zoom shaders sample
// dye at the inverse rotation of the direction under a screen pixel.
const screenToWorld = view => view?.length === 9 ? transpose3(view) : I3;

/** Stereographic half-extent and world-space tangent basis for a spherical chart. */
export function computeSphereChildPlan(chart, { W = 800, H = 600, zoom = 1, peircePan = null, view = null, Gs = null } = {}) {
  const g = Gs || sphereChartGeom(chart, W, H, peircePan, zoom);
  const inverse = screenToWorld(view);
  let Lscr, e1Scr, e2Scr;
  if (g.chartId === 2) {
    Lscr = peirceToS2(-g.ox, -g.oy);
    const eps = 1e-3;
    const px = peirceToS2(-g.ox + eps, -g.oy);
    const d1 = [px[0] - Lscr[0], px[1] - Lscr[1], px[2] - Lscr[2]];
    const d1p = [d1[0] - dot3(d1, Lscr) * Lscr[0], d1[1] - dot3(d1, Lscr) * Lscr[1], d1[2] - dot3(d1, Lscr) * Lscr[2]];
    e1Scr = norm3(d1p);
    e2Scr = norm3([
      Lscr[1] * e1Scr[2] - Lscr[2] * e1Scr[1],
      Lscr[2] * e1Scr[0] - Lscr[0] * e1Scr[2],
      Lscr[0] * e1Scr[1] - Lscr[1] * e1Scr[0],
    ]);
  } else {
    Lscr = [0, 0, 1];
    e1Scr = [1, 0, 0];
    e2Scr = [0, 1, 0];
  }
  const e1 = norm3(apply3(inverse, e1Scr));
  const e2 = norm3(apply3(inverse, e2Scr));
  const L = norm3(apply3(inverse, Lscr));
  // Columns of B are [e1, e2, L]
  const B = [
    e1[0], e2[0], L[0],
    e1[1], e2[1], L[1],
    e1[2], e2[2], L[2],
  ];

  let wantHalfR = 0.35;
  if (g.chartId === 0) {
    const ux = Math.min(0.95, (0.52 * W) / Math.max(10, g.Rpx));
    const uy = Math.min(0.95, (0.52 * H) / Math.max(10, g.Rpx));
    const uMax = Math.max(ux, uy);
    wantHalfR = uMax / (1 + Math.sqrt(Math.max(1e-4, 1 - uMax * uMax)));
  } else if (g.chartId === 1) {
    wantHalfR = (0.52 * Math.max(W, H)) / Math.max(10, g.S);
  } else if (g.chartId === 3) {
    wantHalfR = Math.min(0.95, (0.52 * Math.max(W, H)) / Math.max(10, g.Rpx));
  } else if (g.chartId === 4) {
    const uMax = Math.min(0.95, (0.52 * Math.max(W, H)) / Math.max(10, g.Rpx));
    wantHalfR = uMax / Math.sqrt(Math.max(1e-4, 1 - uMax * uMax));
  } else {
    // Use Peirce's pole/bulk conformal scale (1/sqrt(2)) for child-window framing so the child grid
    // covers the full viewport everywhere and never jumps octaves when panning past the 4 branch corners.
    const sc = g.S * Math.SQRT1_2;
    wantHalfR = (0.52 * Math.max(W, H)) / Math.max(10, 2 * sc);
  }
  wantHalfR = Math.max(0.015, Math.min(0.92, wantHalfR));
  const originScale = g.chartId === 0
    ? g.Rpx
    : (g.chartId === 1
      ? g.S * 0.5
      : ((g.chartId === 3 || g.chartId === 4) ? 0.5 * g.Rpx : g.S * peirceConformalScale(Lscr)));
  return { B, lookDir: L, e1, e2, wantHalfR, originScale, Gs: g };
}

// Same descent test as worstWallGLSL. Hitting the step limit alone
// doesn't establish a miss. Another wall must still be nearer.
function nearerWall(qx, qy, qz, walls, wallCount) {
  let best = -1;
  let bestZn = qz * (1 - 1e-5);
  for (let wi = 0; wi < wallCount; wi++) {
    const w = walls[wi].w;
    const zn = qz * w[2] - qx * w[0] - qy * w[1];
    if (zn < bestZn) {
      bestZn = zn;
      best = wi;
    }
  }
  return best;
}

function foldHyperboloidQ(qPic, M, walls, maxFoldSteps, wallCount = walls?.length ?? 0, inradiusCosh = 0) {
  let qx = M[0] * qPic[0] + M[1] * qPic[1] + M[2] * qPic[2];
  let qy = M[3] * qPic[0] + M[4] * qPic[1] + M[5] * qPic[2];
  let qz = Math.sqrt(1 + qx * qx + qy * qy);
  for (let step = 0; step < maxFoldSteps && wallCount > 0 && qz > inradiusCosh; step++) {
    const best = nearerWall(qx, qy, qz, walls, wallCount);
    if (best < 0) break;
    const g = walls[best].gInv;
    const nx = g[0] * qx + g[1] * qy + g[2] * qz;
    const ny = g[3] * qx + g[4] * qy + g[5] * qz;
    qx = nx;
    qy = ny;
    qz = Math.sqrt(1 + nx * nx + ny * ny);
  }
  return [qx, qy, qz];
}

// Look along both sides of the actual upper half-plane viewport. Use
// the base pass's period and wall limit, including the shutter's direct
// fold. Leave the adaptive resolution grid and its decisions alone.
const edgeRows = [0.05, 0.5, 0.85, 0.95, 0.99];
export function sampleUhpFold(G, M, walls, wallCount, inradiusCosh, maxSteps, periodPx) {
  if (G?.chartId !== 1 || !(G.W >= 4 && G.H >= 4 && G.S > 0) || !M ||
      !Number.isInteger(wallCount) || !(wallCount > 0 && wallCount <= walls?.length) ||
      !(inradiusCosh >= 1 && Number.isFinite(inradiusCosh)) || !Number.isInteger(maxSteps) ||
      maxSteps < 1 || !Number.isFinite(periodPx) || periodPx < 0) return null;
  const limit = Math.min(48, maxSteps);
  const sample = { n: 2 * edgeRows.length, left: 0, right: 0, unknown: 0, limit, periodPx, views: 1 };
  for (const side of ['left', 'right']) for (const inset of [0.5, G.W / 8]) {
    let x = side === 'left' ? inset : G.W - inset;
    if (periodPx) x -= periodPx * Math.round((x - G.cx) / periodPx);
    for (const y of edgeRows) {
      const point = unprojectHyp(G, x, G.H * y);
      if (!point) { sample.unknown++; continue; }
      const [qx, qy, qz] = foldHyperboloidQ(point.p, M, walls, limit, wallCount, inradiusCosh);
      if (!Number.isFinite(qz)) sample.unknown++;
      else if (qz > inradiusCosh && nearerWall(qx, qy, qz, walls, wallCount) >= 0) sample[side]++;
    }
  }
  return sample;
}

function sampleHyperbolicPptAt(sx, sy, G, M, walls, maxFoldSteps, texDisc, hypChild, flow) {
  let qPic = null;
  let screenPxPerHyp = 0;
  if (G.deep) {
    const unp = unprojectHyp(G, sx, sy);
    if (!unp) return null;
    qPic = unp.p;
    if (G.deep.mode === 2) {
      screenPxPerHyp = Math.max(1, G.deep.scalePx);
    } else {
      const dx = sx - 0.5 * G.W, dy = sy - 0.5 * G.H;
      const tx = dx * G.deep.ny - dy * G.deep.nx;
      const eps = G.deep.h0Px - (dx * G.deep.nx + dy * G.deep.ny);
      const kap = Math.max(0, G.deep.kap);
      if (G.deep.mode === 4) {
        screenPxPerHyp = Math.max(0.12, kap > 1e-12 ? Math.sin(Math.max(0, Math.min(Math.PI, eps * kap))) / kap : eps);
      } else {
        const numer = Math.max(0.12, eps - 0.5 * kap * (tx * tx + eps * eps));
        screenPxPerHyp = G.deep.mode === 3 && kap > 0 ? Math.sqrt((2 * numer) / kap) : numer;
      }
    }
  } else if (G.chartId === 1) {
    if (sy < 2 || sy >= G.y0 - 2) return null;
    const u = (sx - G.cx) / G.S;
    const v = Math.max(0.02, (G.y0 - sy) / G.S);
    const r2 = u * u + v * v;
    const rx = u / v;
    const ry = (r2 - 1) / (2 * v);
    const pz = (r2 + 1) / (2 * v);
    qPic = [G.cosA * rx + G.sinA * ry, -G.sinA * rx + G.cosA * ry, pz];
    screenPxPerHyp = G.S * v;
  } else if (G.chartId === BAND_ID) {
    const x = G.upright ? (G.cy - sy) / G.S : (sx - G.cx) / G.S;
    const y = G.upright ? (G.cx - sx) / G.S : (G.cy - sy) / G.S;
    if (!(Math.abs(y) < 1.5)) return null;
    qPic = bandPoint(x, y);
    screenPxPerHyp = G.S * Math.cos(y);
  } else if (G.chartId === RADIAL_ID) {
    // (a radial view, radial-chart.js: the larger of its two scales, along the radius or across it, as Klein's below)
    const hit = unprojectHyp(G, sx, sy);
    if (!hit) return null;
    qPic = hit.p;
    screenPxPerHyp = scaleMax(G, hit.p);
  } else if (G.chartId === 2) {
    const kx = (sx - G.cx) / G.Rpx;
    const ky = -(sy - G.cy) / G.Rpx;
    const r2 = kx * kx + ky * ky;
    if (r2 >= 0.9995) return null;
    const pz = 1 / Math.sqrt(1 - r2);
    qPic = [kx * pz, ky * pz, pz];
    // Radial: d_px / (Rpx * (1 - r^2)), Tangential: d_px / (Rpx * sqrt(1 - r^2)); tangential yields larger px/hyp (worstPpt).
    screenPxPerHyp = G.Rpx * Math.sqrt(1 - r2);
  } else {
    const zx = (sx - G.cx) / G.Rpx;
    const zy = -(sy - G.cy) / G.Rpx;
    const r2 = zx * zx + zy * zy;
    if (r2 >= 0.9995) return null;
    const k = 1 / (1 - r2);
    qPic = [2 * zx * k, 2 * zy * k, (1 + r2) * k];
    screenPxPerHyp = 0.5 * G.Rpx * (1 - r2);
  }

  let oneMinusZDom2 = 1;
  if (M || (walls && walls.length)) {
    const mat = M || I3;
    const qDom = foldHyperboloidQ(qPic, mat, walls, maxFoldSteps);
    const inv = 1 / (1 + Math.max(1, qDom[2]));
    const zx = qDom[0] * inv;
    const zy = qDom[1] * inv;
    oneMinusZDom2 = Math.max(0.05, 1 - (zx * zx + zy * zy));
  } else if (G.chartId === 0) {
    const zx = (sx - G.cx) / G.Rpx;
    const zy = -(sy - G.cy) / G.Rpx;
    oneMinusZDom2 = Math.max(0.05, 1 - (zx * zx + zy * zy));
  }
  const texHypParent = (2 * texDisc) / oneMinusZDom2;
  const parentPpt = texHypParent * screenPxPerHyp;
  if (flow) flow.ppt = parentPpt * flow.parent;

  if (hypChild && hypChild.active && (hypChild.halfR > 0 || (hypChild.half && hypChild.half[0] > 0 && hypChild.half[1] > 0)) && hypChild.dyeRes > 0) {
    const qChild = hypChild.invC ? apply3(hypChild.invC, qPic) : qPic;
    const mode = hypChild.mode === 1 ? 1 : 0;
    const cx = hypChild.center ? hypChild.center[0] : 0;
    const cy = hypChild.center ? hypChild.center[1] : 0;
    const hx = hypChild.half ? hypChild.half[0] : hypChild.halfR;
    const hy = hypChild.half ? hypChild.half[1] : hypChild.halfR;
    const dw = hypChild.dyeW > 0 ? hypChild.dyeW : hypChild.dyeRes;
    const dh = hypChild.dyeH > 0 ? hypChild.dyeH : hypChild.dyeRes;
    const feather = hypChild.feather > 0 ? hypChild.feather : HYP_CHILD_FEATHER;
    let ux, uy, lamChild;
    if (mode === 1) {
      [ux, uy] = hypToLocalUhp(qChild);
      lamChild = 1 / Math.max(0.04, uy);
    } else {
      const qz = Math.hypot(1, qChild[0], qChild[1]);
      const inv = 1 / (1 + Math.max(1, qz));
      ux = qChild[0] * inv;
      uy = qChild[1] * inv;
      lamChild = 2 / Math.max(0.08, 1 - (ux * ux + uy * uy));
    }
    const nx = Math.abs(ux - cx) / (2 * hx);
    const ny = Math.abs(uy - cy) / (2 * hy);
    const uvRad = Math.max(nx, ny);
    if (uvRad < 0.5) {
      const texHypChild = Math.max((2 * hx) / dw, (2 * hy) / dh) * lamChild;
      const childPpt = texHypChild * screenPxPerHyp;
      // applyHypChild uses the same quintic edge as the sphere. A coarse
      // window can displace finer parent samples where the view shrinks.
      const weight = sphereDyeCoverage(uvRad, hypChild.blendWeight ?? 1, feather);
      if (flow) flow.ppt += (childPpt * flow.child - flow.ppt) * weight;
      return parentPpt + (childPpt - parentPpt) * weight;
    }
  }
  return parentPpt;
}

// Largest screen step made by a texel on one face. The face spans [-1,1].
// Normalizing its direction contributes |p[i]|. The chart stretches the
// radial and tangential directions equally except on the globe and Lambert.
export function cubeStepCss(g, inverse, p, world, faceRes, scale) {
  const ax = Math.abs(world[0]), ay = Math.abs(world[1]), az = Math.abs(world[2]);
  const i = ax >= ay && ax >= az ? 0 : ay >= az ? 1 : 2;
  const a = world[i], z = p[2];
  const step = 2 * Math.abs(a) * scale / faceRes;
  if (g.chartId !== 0 && g.chartId !== 4) return step;
  // The two eigenvalues of the projected face's squared Jacobian
  // follow from its trace and determinant. Work in units of chart scale.
  const h = inverse[3 * i + 2] - z * a;
  let trace = a * a + z * z + h * h, det = a * a * z * z;
  if (g.chartId === 4) {
    const k2 = (1 + z) / 2;
    if (k2 >= 1 - 1e-12) return step;
    const radial2 = h * h / (1 - z * z);
    trace = k2 * (1 - radial2) + (a * a + radial2) / k2;
    det = a * a;
  }
  return step * Math.sqrt((trace + Math.sqrt(Math.max(0, trace * trace - 4 * det))) / 2);
}

// Same edge fade as the sphere zoom compositor. A coarse child can cover
// a finer cube. Taking the minimum of the two hides that case.
export function sphereDyeCoverage(uvRadius, blend, feather = 0.085) {
  const t = Math.max(0, Math.min(1, (0.5 - uvRadius - 0.004) / Math.max(1e-4, feather)));
  return t * t * t * (t * (6 * t - 15) + 10) * Math.max(0, Math.min(1, blend));
}

/**
 * Sample pixels-per-texel (PPT, in CSS px per fluid texel, or physical px if `opts.dpr` is provided)
 * across the visible viewport for any H (`disc`, `uhp`, `klein`), S (`globe`, `stereo`, `peirce`),
 * or E (`plane`, `frieze`, `proj`, `ring`, `riemann`) chart.
 *
 * Accepts optional active child patch descriptors (`opts.hypChild`, `opts.euclidChild`, `opts.sphereChild`)
 * so `worstPpt` reflects the composite. For H, supplying both `simRes` values
 * measures the velocity lattice used to advect dye in the same projection walk.
 * In one-scale mode that lattice resamples the parent flow.
 * Returns `{ centerPpt, worstPpt, samples }` where `worstPpt = max(centerPpt, p95(samples))`.
 * Supply the actual dyeFaceRes to also measure the displayed sphere dye in CSS
 * pixels. Keep it independent of the nominal grid used to allocate zoom windows.
 */
export function computeViewportPptGrid(domain, chart, opts = {}) {
  const W = Number.isFinite(opts.W) && opts.W > 0 ? opts.W : 600;
  const H = Number.isFinite(opts.H) && opts.H > 0 ? opts.H : 600;
  const zoom = Number.isFinite(opts.zoom) && opts.zoom > 0 ? opts.zoom : 1;
  const dpr = Number.isFinite(opts.dpr) && opts.dpr > 0 ? opts.dpr : 1;
  const dyeRes = Math.max(64, Number.isFinite(opts.dyeRes) && opts.dyeRes > 0 ? opts.dyeRes : 512);
  const gridN = Math.max(3, Math.min(9, Math.round(opts.gridSize || 5)));
  const kind = domain && domain.kind ? domain.kind : (opts.kind || 'H');
  const samples = [];

  if (kind === 'S') {
    const Gs = sphereChartGeom(chart, W, H, opts.peircePan || null, zoom, opts.fitW || W);
    const texRad = 2.0 / dyeRes;
    const scChild = opts.sphereChild && opts.sphereChild.active && opts.sphereChild.halfR > 0 && opts.sphereChild.dyeRes > 0
      ? opts.sphereChild
      : null;
    const spacing = opts.dyeFaceRes > 0 ? [] : null;
    const inverse = scChild || spacing ? screenToWorld(opts.view) : null;
    const evalSpherePt = (pScr) => {
      const scale = sphereScaleAt(Gs, pScr);
      const parentPpt = texRad * scale * dpr;
      if (!inverse) return parentPpt;
      const pWorld = apply3(inverse, pScr);
      if (spacing) spacing.push(cubeStepCss(Gs, inverse, pScr, pWorld, opts.dyeFaceRes, scale));
      if (!scChild?.B) return parentPpt;
      const B = scChild.B;
      // B^T * pWorld
      const qx = B[0] * pWorld[0] + B[3] * pWorld[1] + B[6] * pWorld[2];
      const qy = B[1] * pWorld[0] + B[4] * pWorld[1] + B[7] * pWorld[2];
      const qz = B[2] * pWorld[0] + B[5] * pWorld[1] + B[8] * pWorld[2];
      if (qz <= -0.5) return parentPpt;
      const inv = 1 / (1 + qz);
      const wx = qx * inv;
      const wy = qy * inv;
      const extent = Math.max(Math.abs(wx), Math.abs(wy));
      if (extent < scChild.halfR) {
        const lamS = 2 / (1 + wx * wx + wy * wy);
        const texRadChild = ((2 * scChild.halfR) / scChild.dyeRes) * lamS;
        if (spacing) {
          const weight = sphereDyeCoverage(extent / (2 * scChild.halfR), scChild.blendWeight ?? 1);
          const childStep = texRadChild * scale * (Gs.chartId === 4 ? Math.sqrt(2 / (1 + pScr[2])) : 1);
          const last = spacing.length - 1;
          spacing[last] += (childStep - spacing[last]) * weight;
        }
        if (extent > scChild.halfR * 0.96) return parentPpt;
        const childPpt = texRadChild * scale * dpr;
        return blendWithChildPpt(parentPpt, childPpt, scChild.blendWeight ?? 1);
      }
      return parentPpt;
    };

    const centerPScr = Gs.chartId === 2 ? peirceToS2(-Gs.ox, -Gs.oy) : [0, 0, 1];
    const centerPpt = Math.max(texRad * 10 * dpr, evalSpherePt(centerPScr));
    const centerSpacing = spacing?.pop();
    for (let iy = 0; iy < gridN; iy++) {
      for (let ix = 0; ix < gridN; ix++) {
        let sx, sy, p;
        if (Gs.chartId === 0 || Gs.chartId === 3 || Gs.chartId === 4) {
          const uy = -0.88 + (1.76 * iy) / (gridN - 1), ux = -0.88 + (1.76 * ix) / (gridN - 1);
          const r2 = ux * ux + uy * uy;
          if (r2 >= 0.92) continue;
          sx = Gs.cx + ux * Gs.Rpx; sy = Gs.cy - uy * Gs.Rpx;
          if (sx < 0 || sx > W || sy < 0 || sy > H) continue;
          if (Gs.chartId === 0) {
            p = [ux, uy, Math.sqrt(1 - r2)];
          } else if (Gs.chartId === 3) {
            const inv = 1 / (1 + r2);
            p = [2 * ux * inv, 2 * uy * inv, (1 - r2) * inv];
          } else {
            const s = 2 * Math.sqrt(Math.max(0, 1 - r2));
            p = [s * ux, s * uy, 1 - 2 * r2];
          }
        } else {
          sy = ((iy + 0.5) / gridN) * H; sx = ((ix + 0.5) / gridN) * W;
          if (Gs.chartId === 1) {
            const u = (sx - Gs.cx) / Gs.S, v = -(sy - Gs.cy) / Gs.S, r2 = u * u + v * v, inv = 1 / (1 + r2);
            p = [2 * u * inv, 2 * v * inv, (1 - r2) * inv];
          } else {
            p = peirceToS2((sx - Gs.cx) / Gs.S - Gs.ox, -(sy - Gs.cy) / Gs.S - Gs.oy);
          }
        }
        samples.push({ sx, sy, ppt: evalSpherePt(p) });
      }
    }
    const grid = { centerPpt, worstPpt: Math.max(centerPpt, computePercentile95(samples.map((s) => s.ppt))), samples };
    if (spacing) grid.dyeFootprintCssPx = Math.max(centerSpacing, computePercentile95(spacing));
    return grid;
  }

  if (kind === 'E') {
    const subtype = opts.subtype || euclidSubtype(domain) || 'wallpaper';
    const eMax = domain && domain.e1 && domain.e2
      ? Math.max(Math.hypot(domain.e1[0], domain.e1[1]), Math.hypot(domain.e2[0], domain.e2[1]))
      : 2.0;
    const Ge = euclidChartGeom(chart, W, H, {
      subtype, zoom, scaleE: opts.scaleE, cellScale: opts.cellScale || 1, riemannView: opts.riemannView,
    });
    if (opts.cx !== undefined) Ge.cx = opts.cx;
    if (opts.cy !== undefined) Ge.cy = opts.cy;
    if (opts.Rpx !== undefined) Ge.Rpx = opts.Rpx;
    const texWorld = eMax / dyeRes;
    const ec = opts.euclidChild && opts.euclidChild.active && opts.euclidChild.span > 0 && opts.euclidChild.dyeRes > 0 ? opts.euclidChild : null;
    const Vi = Array.isArray(opts.Vi) && opts.Vi.length >= 6 ? opts.Vi : [1, 0, 0, 0, 1, 0];

    const evalEuclidSample = (unp, sc) => {
      const parentPpt = texWorld * sc * dpr;
      if (!ec || !unp || !unp.p) return parentPpt;
      const wx = unp.p[0], wy = unp.p[1];
      const xm0 = Vi[0] * wx + Vi[1] * wy + Vi[2], xm1 = Vi[3] * wx + Vi[4] * wy + Vi[5];
      // On the ring every angular copy samples the same complete ink
      // period. The solver can still be holding a flat strip while fading.
      const wrapped = Ge.chartId === 3 && eMax < 0.85 * ec.span;
      if ((wrapped || (xm0 >= ec.originX + 0.02 * ec.span && xm0 <= ec.originX + 0.98 * ec.span)) &&
          xm1 >= ec.originY + 0.02 * ec.span && xm1 <= ec.originY + 0.98 * ec.span) {
        return blendWithChildPpt(parentPpt, (ec.span / ec.dyeRes) * sc * dpr, ec.blendWeight ?? 1);
      }
      return parentPpt;
    };

    // The centre of the ring is a hole. Measure at its middle radius,
    // and omit points beyond the two rims when estimating screen pitch.
    const centerUnp = unprojectEuclid(Ge, Ge.cx, Ge.cy - (Ge.chartId === 3 ? Ge.ringMid : 0));
    const centerPpt = Ge.chartId === 3
      ? evalEuclidSample(centerUnp, Ge.ringMid / Ge.ringKappa)
      : evalEuclidSample(centerUnp, centerUnp ? euclidScaleAt(Ge, centerUnp.p) : Ge.originScale);

    for (let iy = 0; iy < gridN; iy++) {
      const sy = ((iy + 0.5) / gridN) * H;
      for (let ix = 0; ix < gridN; ix++) {
        const sx = ((ix + 0.5) / gridN) * W;
        const unp = unprojectEuclid(Ge, sx, sy);
        if (Ge.chartId === 3 && unp && Math.abs(Vi[3] * unp.p[0] + Vi[4] * unp.p[1] + Vi[5]) > (domain.stripHalf || 1.5)) continue;
        const sc = unp ? euclidScaleAt(Ge, unp.p) : 0;
        if (sc > 0) samples.push({ sx, sy, ppt: evalEuclidSample(unp, sc) });
      }
    }
    return { centerPpt, worstPpt: Math.max(centerPpt, computePercentile95(samples.map((s) => s.ppt))), samples };
  }

  // Hyperbolic ('H'): disc, uhp (including upper viewport y up to visible top), klein, band
  const G = opts.G || chartGeom(chart, W, H, Number.isFinite(opts.uhpAngle) ? opts.uhpAngle : 0, zoom);
  const dh = domain && domain.domHalf ? domain.domHalf : [0.96, 0.96];
  const texDisc = (2 * Math.max(dh[0], dh[1])) / dyeRes;
  const M = opts.M || (opts.picToDom && opts.picToDom.M) || null;
  const walls = domain && Array.isArray(domain.walls) ? domain.walls : null;
  const maxFoldSteps = Number.isFinite(opts.maxFoldSteps) ? opts.maxFoldSteps : 24;
  const hypChild = opts.hypChild || null;
  const flow = opts.simRes > 0 && hypChild?.active && hypChild.simRes > 0
    ? {
        parent: dyeRes / opts.simRes,
        child: Math.max((hypChild.dyeW || hypChild.dyeRes) / (hypChild.simW || hypChild.simRes), (hypChild.dyeH || hypChild.dyeRes) / (hypChild.simH || hypChild.simRes)),
        ppt: 0,
        samples: [],
      }
    : null;
  const flatRim = G.chartId === 1 || G.chartId === BAND_ID;
  const clipped = !flatRim && (G.cx - G.Rpx < 0 || G.cx + G.Rpx > W || G.cy - G.Rpx < 0 || G.cy + G.Rpx > H);
  // A deep zoom about a pointer can leave every sample of the full disc
  // outside the picture. Measure the visible crop in screen coordinates,
  // up to the shader's radial clamp. Never substitute the hidden origin.
  const crop = clipped ? visibleDisc(G, W, H) : null;
  if (clipped && !crop) return { centerPpt: 0, worstPpt: 0, samples };
  const { left, right, top, bottom } = crop || {};
  const centerX = clipped ? (left + right) / 2 : G.cx;
  const centerY = clipped ? (top + bottom) / 2 : G.chartId === 1 ? G.y0 - G.S : G.cy;
  const rawCenter = sampleHyperbolicPptAt(centerX, centerY, G, M, walls, maxFoldSteps, texDisc, hypChild, flow);
  const centerPpt = (rawCenter ?? (clipped ? 0 : texDisc * 2 * G.originScale)) * dpr;
  const centerFlow = flow?.ppt;

  const yTop = 4, yBot = G.chartId === BAND_ID ? H - 4 : G.chartId === 1 ? Math.max(8, Math.min(H - 4, G.y0 - 4)) : 0;
  for (let iy = 0; iy < gridN; iy++) {
    for (let ix = 0; ix < gridN; ix++) {
      let sx, sy;
      if (flatRim) {
        sy = yTop + ((yBot - yTop) * iy) / (gridN - 1);
        sx = 8 + ((W - 16) * ix) / (gridN - 1);
      } else if (clipped) {
        sx = left + (right - left) * (ix + 0.5) / gridN;
        sy = top + (bottom - top) * (iy + 0.5) / gridN;
      } else {
        const uy = -0.88 + (1.76 * iy) / (gridN - 1), ux = -0.88 + (1.76 * ix) / (gridN - 1);
        if (ux * ux + uy * uy >= 0.92) continue;
        sx = G.cx + ux * G.Rpx; sy = G.cy - uy * G.Rpx;
        if (sx < 0 || sx > W || sy < 0 || sy > H) continue;
      }
      const val = sampleHyperbolicPptAt(sx, sy, G, M, walls, maxFoldSteps, texDisc, hypChild, flow);
      if (val === null) continue;
      samples.push({ sx, sy, ppt: val * dpr });
      if (flow) flow.samples.push(flow.ppt);
    }
  }
  const grid = { centerPpt, worstPpt: Math.max(centerPpt, computePercentile95(samples.map((s) => s.ppt))), samples };
  if (flow) {
    grid.centerSimPpt = dpr * centerFlow;
    grid.simPpt = Math.max(grid.centerSimPpt, dpr * computePercentile95(flow.samples));
  }
  return grid;
}

/**
 * Compute zoom- and chart-normalized brush radius, velocity gain, and dye alpha gain
 * so interactive Fluid/Jets strokes retain consistent screen-space thickness and perceptual
 * pixel intensity across zoom levels (1x..32x) and projections.
 */
export function computeBrushNormalization(zoom, domain, chart, opts = {}) {
  const z = Number.isFinite(zoom) && zoom > 0 ? zoom : 1;
  const baseRadius = Number.isFinite(opts.baseRadius) && opts.baseRadius > 0
    ? opts.baseRadius
    : (domain && Number.isFinite(domain.splatRadius) && domain.splatRadius > 0 ? domain.splatRadius : 0.12);
  const kind = domain && domain.kind ? domain.kind : 'H';
  const chartBoost = kind === 'H' ? (chart === 'klein' ? 0.85 : chart === 'uhp' ? 0.92 : 1) : (kind === 'S' && chart === 'peirce' ? 0.9 : 1);
  const scaleFactor = Math.max(0.03, Math.min(2.5, (1 / Math.pow(z, 0.7)) * chartBoost));
  const splatRadius = Math.max(0.006, Math.min(0.45, baseRadius * scaleFactor));
  return {
    zoom: z,
    chart: chart || (kind === 'E' ? 'plane' : kind === 'S' ? 'globe' : 'disc'),
    scaleFactor,
    splatRadius,
    dyeRadius: Math.max(0.005, splatRadius * 0.82),
    velGain: Math.min(2.4, Math.max(1.0, Math.pow(z, 0.35))),
    alphaGain: Math.min(1.48, Math.max(1.0, 1.0 + 0.24 * Math.log2(Math.max(1, z)))),
  };
}

// One-scale mode: child zoom windows sample the parent's flow (zero sub-scale eddies) while owning fine dye.
export const MULTISCALE_DEFAULT = false;

export const ONE_SCALE = Object.freeze({ anchorRate: 0.3, parentCrisp: 0, velBox: 1 });

const clamp = (x, lo, hi) => (x < lo ? lo : (x > hi ? hi : x));

/**
 * Normalize effective velocity damping, curl confinement, explicit viscous smoothing,
 * and child synthetic cascade amplitude from a normalized viscosity parameter [0..1]
 * and active simulation grid resolution.
 *
 * At viscosity = 0.5 (default, Dec 5 look), velFade and curl match baseVelFade and
 * baseCurl without amplifying curl linearly with SIM_RES. Jets (curl <= 12) keeps
 * cascadeScale = 0 across all viscosity values so parent and child share one model.
 */
export function resolveViscosityTuning({
  velFade = 0.985,
  curl = 28,
  viscosity = 0.5,
  simRes = 160,
} = {}) {
  const baseVelFade = Number.isFinite(velFade) ? clamp(velFade, 0.9, 1) : 0.985;
  const baseCurl = Number.isFinite(curl) ? Math.max(0, curl) : 28;
  const v = Number.isFinite(viscosity) ? clamp(viscosity, 0, 1) : 0.5;
  const res = Number.isFinite(simRes) && simRes > 0 ? Math.max(96, simRes) : 160;

  const fadeScale = v <= 0.5 ? (0.55 + 0.90 * v) : (1.0 + 3.0 * (v - 0.5));
  const effVelFade = clamp(1 - (1 - baseVelFade) * fadeScale, 0.90, 0.9985);
  const curlMult = v <= 0.5 ? (2.2 - 2.4 * v) : (1.0 - 1.5 * (v - 0.5));
  const effCurl = Math.max(0, baseCurl * curlMult);

  const smoothBase = v <= 0.5 ? (0.006 * (v / 0.5)) : (0.006 + 0.134 * ((v - 0.5) / 0.5));
  const velSmooth = clamp(smoothBase * (res / 160), 0, 0.24);
  const cascadeScale = (baseCurl <= 12 || effCurl <= 12)
    ? 0
    : clamp(((effCurl - 12) / 16) * 0.28, 0, 0.45);

  return {
    viscosity: v,
    velFade: effVelFade,
    curl: effCurl,
    velSmooth,
    cascadeScale,
  };
}
