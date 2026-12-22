// fluid-child-plan.js — where a zoom window of the fluid should stand for the picture as it is: its frame on the surface and
// its reach, over the visible part of a hyperbolic chart (computeHypChildPlan) or of a spherical one (computeSphereChildPlan).

import { chartGeom, unproject as unprojectHyp, scaleMax } from './chart.js';
import { radialRho } from './radial-chart.js';
import { sphereChartGeom, peirceToS2, peirceConformalScale } from './sphere-chart.js';
import { mul as hypMul, rot as hypRot, ty as hypTy, inv as hypInv, toOrigin, toDisc as hypToDisc } from './hyp.js';
import { I3, apply3, dot3, norm3, transpose3 } from './gl-math.js';
import { UHP_ID, KLEIN_ID, BAND_ID, RADIAL_ID, GLOBE_ID, STEREO_ID, PEIRCE_ID, PROJDISC_ID, LAMBERT_ID } from './chart-ids.js';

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

// Axis bounds of the visible part of the disc. At a diagonal crop the
// nearest point on the other axis limits the chord. Intersecting the
// bounding square alone can put its midpoint outside the circle.
export function visibleDisc(G, W, H) {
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
const HYP_RIM_FEATHER = 0.04;
const HYP_WIN_OPAQUE = 0.88; // 1 - 2*(0.004 + 0.04) = 0.912, with 3% snap hysteresis

/** Convert a hyperboloid point p in H^2 to local UHP (u, v), rationalized against cancellation for p.y > 0. */
export function hypToLocalUhp(p) {
  const den = p[1] > 0
    ? (1 + p[0] * p[0]) / Math.max(1e-6, p[2] + p[1])
    : Math.max(1e-6, p[2] - p[1]);
  const d = Math.max(1e-6, den);
  return [p[0] / d, 1 / d];
}

function localUhpWindow(g, crop, x, y, center) {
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

// No window: the whole picture is left to the parent.
const noWindow = (wantHalfR) => ({ C: I3.slice(), Cinv: I3.slice(), wantHalfR, vCenter: 1, visible: false });

// (a radius of the picture, in the rim's radii, as a radius of Poincare's disc)
function toDiscR(g, k) {
  if (g.chartId === KLEIN_ID) return k / (1 + Math.sqrt(1 - k * k));
  return g.chartId === RADIAL_ID ? Math.tanh(radialRho(g.rk, g.ra, Math.min(k, 0.999)) / 2) : k;
}

// A window about the middle of the disc itself, for a picture that has it in its own middle.
function centredWindow(g, W, H, wantHalfR, kMost) {
  const win = { C: I3.slice(), Cinv: I3.slice(), wantHalfR, vCenter: 1 };
  if (!(g.zoom >= 1.25)) return win;
  const across = (side) => Math.max(.015, toDiscR(g, Math.min(kMost, (0.5 * side) / (Math.max(10, g.Rpx) * HYP_WIN_OPAQUE))));
  return Object.assign(win, { winMode: 0, winCenter: [0, 0], winHalf: [across(W), across(H)], feather: HYP_RIM_FEATHER });
}

// How far the visible part of the picture reaches from its middle (x, y), in the disc about that: each way, and the larger.
// Measure in screen pixels first. A single radial scale misses the
// large difference between radial and tangential stretch in Klein.
// The shader is fully opaque to .822 of the half-span. Reserve room
// for the span quantizer and for small pans on the retained texture.
const reachOut = { extX: 0, extY: 0, extent: 0 };
function measureReach(g, crop, x, y, Cinv, discPxScale) {
  const out = reachOut;
  out.extX = out.extY = out.extent = 0;
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
    if (!i && !j) continue;
    const q = unprojectHyp(g, x + .41 * i * (crop.right - crop.left), y + .41 * j * (crop.bottom - crop.top));
    if (!q) continue;
    const [u, v] = hypToDisc(apply3(Cinv, q.p));
    // Compressed pixels at the horizon need less detail. Let their
    // influence fall continuously to zero as they leave the picture.
    const weight = Math.min(1, 4 * scaleMax(g, q.p) / discPxScale);
    out.extX = Math.max(out.extX, weight * Math.abs(u));
    out.extY = Math.max(out.extY, weight * Math.abs(v));
    out.extent = Math.max(out.extent, weight * Math.max(Math.abs(u), Math.abs(v)));
  }
  return out;
}

// The window of a disc: Poincare's, Klein's or a radial view.
function discWindow(g, W, H) {
  if (g.deep) {
    // In deep mode, local coordinates are already O(1) normalized UHP (modes 1,3,4) or conformal disc (mode 2).
    return g.deep.mode === 2 ? { ...noWindow(0.5), visible: true } : noWindow(0.92);
  }
  const crop = visibleDisc(g, W, H);
  const x = crop && (crop.left + crop.right) / 2;
  const y = crop && (crop.top + crop.bottom) / 2;
  const center = crop && unprojectHyp(g, x, y);
  // A vanishing sliver can require subtracting two enormous, nearly
  // equal float32 coordinates in the shader. Leave it to the parent.
  if (!center || center.p[2] > 64) return noWindow(.92);
  const klein = g.chartId === KLEIN_ID, radial = g.chartId === RADIAL_ID;
  const kMost = klein || radial ? .96 : .92;
  const centered = Math.max(.015, toDiscR(g, Math.min(kMost, .52 * Math.max(W, H) / Math.max(10, g.Rpx))));
  if (Math.abs(x - g.cx) + Math.abs(y - g.cy) < 1e-7) return centredWindow(g, W, H, centered, kMost);

  const Cinv = toOrigin(center.p);
  const discPxScale = 2 * scaleMax(g, center.p);
  const { extX, extY, extent } = measureReach(g, crop, x, y, Cinv, discPxScale);
  // (px to Poincare's disc's unit at the middle: twice the middle's scale, which is Rpx / 2 there, Rpx in Klein's
  //  disc, and Rpx f'(0) in a radial view)
  const scale = radial ? 2 * g.originScale : (klein ? 2 : 1) * g.Rpx;
  // Keep at least the centered framing until the rim compresses it.
  // There a .625 half-span keeps the snapped square's corners inside
  // the local unit disc. The parent fills the surrounding fine repeats.
  const cap = Math.max(.625, .92 * discPxScale / scale);
  const wantHalfR = Math.min(cap, Math.max(centered, extent / .78));
  // Near the rim (center.p[2] > 1.85), switch the child solver to a local Cayley UHP chart
  // so texel density stays uniform top-to-bottom instead of magnifying the interior 3x-6x.
  const uhpWin = center.p[2] > 1.85 ? localUhpWindow(g, crop, x, y, center) : null;
  if (uhpWin) {
    return { C: uhpWin.C, Cinv: uhpWin.Cinv, wantHalfR, vCenter: 1, winMode: 1, winCenter: uhpWin.winCenter, winHalf: uhpWin.winHalf, feather: uhpWin.feather };
  }
  const win = { C: hypInv(Cinv), Cinv, wantHalfR, vCenter: 1 };
  if (!(g.zoom >= 1.25 && extX > 0 && extY > 0)) return win;
  const across = (ext) => Math.min(cap, Math.max(0.015, ext / HYP_WIN_OPAQUE));
  return Object.assign(win, { winMode: 0, winCenter: [0, 0], winHalf: [across(extX), across(extY)], feather: HYP_RIM_FEATHER });
}

/** How far from a window's middle the point `p` stands in the disc about it: the larger of its two coordinates there. */
export function reachInWindow(Cinv, p) {
  const qL = apply3(Cinv, p);
  qL[2] = Math.hypot(1, qL[0], qL[1]);
  const zL = hypToDisc(qL);
  return Math.max(Math.abs(zL[0]), Math.abs(zL[1]));
}

// The half-plane's where the entire viewport fits inside the fine window, at large zoom; null where it does not.
// Center at the geometric mean of the extreme heights so the top
// and bottom are equidistant in the disc. For horizontal offset x
// and height y, the child coordinates are (2cx, x²+y²-c²) / D.
// Check the true extrema (including the interior x maximum), then
// leave the shader's blend border plus 3% snap hysteresis outside.
function wholeUhpWindow(g, W, H) {
  const top = g.y0, bottom = top - H, side = W / 2;
  if (!(bottom > 0)) return null;
  const c = Math.sqrt(top * bottom);
  const bound = (x, y) => Math.max(2 * c * x, Math.abs(x*x + y*y - c*c)) / (x*x + (y+c)*(y+c));
  const extent = Math.max(bound(0, bottom), bound(side, top), bound(side, bottom),
    bound(Math.min(side, bottom + c), bottom)) / .79;
  if (!(extent < .22)) return null;
  const vCenter = c / g.S;
  const C = hypMul(hypRot(-g.uhpAngle), hypTy(Math.log(vCenter)));
  return { C, Cinv: hypInv(C), wantHalfR: Math.max(.015, extent), vCenter, fullViewport: true };
}

// The half-plane's: by a few points of the picture that are to lie in it.
function uhpWindow(g, W, H) {
  const whole = wholeUhpWindow(g, W, H);
  if (whole) return whole;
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
    const m = reachInWindow(Cinv, unp.p);
    if (m > maxCoord) maxCoord = m;
  }
  const wantHalfR = Math.max(0.015, Math.min(0.92, maxCoord * (tallOrSquare ? 1.12 : 1.03)));
  return { C, Cinv, wantHalfR, vCenter };
}

// The band's.
function bandWindow(g, W, H) {
  // (about the picture's middle, as far as its sides and its head and foot go there, told in the disc: the band's
  // middle line is the disc's level diameter, its unit twice that of a disc of the radius 2 S)
  const cross = g.upright ? W : H, alongSpan = g.upright ? H : W;
  const along = Math.tanh(alongSpan / (4 * g.S)), up = Math.tan(Math.min(1.2, cross / (2 * g.S)) / 2);
  const wantHalfR = Math.max(0.015, Math.min(0.92, Math.max(along, up) / 0.78));
  const hx = Math.max(0.015, Math.min(0.92, (g.upright ? up : along) / HYP_WIN_OPAQUE));
  const hy = Math.max(0.015, Math.min(0.92, (g.upright ? along : up) / HYP_WIN_OPAQUE));
  return {
    C: I3.slice(), Cinv: I3.slice(), wantHalfR, vCenter: 1,
    winMode: 0, winCenter: [0, 0], winHalf: [hx, hy], feather: HYP_RIM_FEATHER,
  };
}

/**
 * Compute optimal child frame (C, Cinv in SO+(2,1)) and Poincaré-disc half-extent `wantHalfR`
 * for any hyperbolic chart (`disc`, `uhp`, `klein`, `band`) so UHP biases onto the upper visible region
 * and Disc/Klein tightly frame the visible viewport without overshooting.
 */
export function computeHypChildPlan(chart, { W = 800, H = 600, uhpAngle = 0, zoom = 1, G = null } = {}) {
  const g = G || chartGeom(chart, W, H, uhpAngle, zoom);
  if (g.chartId === UHP_ID && !g.deep) return uhpWindow(g, W, H);
  if (g.chartId === BAND_ID && !g.deep) return bandWindow(g, W, H);
  return discWindow(g, W, H);
}

// view maps world to screen. Both the parent and zoom shaders sample
// dye at the inverse rotation of the direction under a screen pixel.
export const screenToWorld = view => view?.length === 9 ? transpose3(view) : I3;

/** Stereographic half-extent and world-space tangent basis for a spherical chart. */
export function computeSphereChildPlan(chart, { W = 800, H = 600, zoom = 1, peircePan = null, view = null, Gs = null } = {}) {
  const g = Gs || sphereChartGeom(chart, W, H, peircePan, zoom);
  const inverse = screenToWorld(view);
  let Lscr, e1Scr, e2Scr;
  if (g.chartId === PEIRCE_ID) {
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

  let wantHalfR;
  if (g.chartId === GLOBE_ID) {
    const ux = Math.min(0.95, (0.52 * W) / Math.max(10, g.Rpx));
    const uy = Math.min(0.95, (0.52 * H) / Math.max(10, g.Rpx));
    const uMax = Math.max(ux, uy);
    wantHalfR = uMax / (1 + Math.sqrt(Math.max(1e-4, 1 - uMax * uMax)));
  } else if (g.chartId === STEREO_ID) {
    wantHalfR = (0.52 * Math.max(W, H)) / Math.max(10, g.S);
  } else if (g.chartId === PROJDISC_ID) {
    wantHalfR = Math.min(0.95, (0.52 * Math.max(W, H)) / Math.max(10, g.Rpx));
  } else if (g.chartId === LAMBERT_ID) {
    const uMax = Math.min(0.95, (0.52 * Math.max(W, H)) / Math.max(10, g.Rpx));
    wantHalfR = uMax / Math.sqrt(Math.max(1e-4, 1 - uMax * uMax));
  } else {
    // Use Peirce's pole/bulk conformal scale (1/sqrt(2)) for child-window framing so the child grid
    // covers the full viewport everywhere and never jumps octaves when panning past the 4 branch corners.
    const sc = g.S * Math.SQRT1_2;
    wantHalfR = (0.52 * Math.max(W, H)) / Math.max(10, 2 * sc);
  }
  wantHalfR = Math.max(0.015, Math.min(0.92, wantHalfR));
  const originScale = g.chartId === GLOBE_ID
    ? g.Rpx
    : (g.chartId === STEREO_ID
      ? g.S * 0.5
      : ((g.chartId === PROJDISC_ID || g.chartId === LAMBERT_ID) ? 0.5 * g.Rpx : g.S * peirceConformalScale(Lscr)));
  return { B, lookDir: L, e1, e2, wantHalfR, originScale, Gs: g };
}
