// fluid-child-plan.js — where a zoom window of the fluid should stand for the picture as it is: its frame on the surface and
// its reach, over the visible part of a hyperbolic chart (computeHypChildPlan) or of a spherical one (computeSphereChildPlan).

import { chartGeom, unproject as unprojectHyp, scaleMax } from './chart.js';
import { radialRho } from './radial-chart.js';
import { bandHeight, isStripGeom, stripSides } from './strip-chart.js';
import { isRingGeom, ringInPane } from './ring-chart.js';
import { ballInPane, sphereChartGeom, sphereScaleAt, sheetOf, unprojectSphere } from './sphere-chart.js';
import { mul as hypMul, rot as hypRot, tx as hypTx, ty as hypTy, inv as hypInv, toOrigin, toDisc as hypToDisc } from './hyp.js';
import { DEEP_ENTER_LOG_Z, deepMiddle } from './hyp-deep-zoom.js';
import { I3, apply3, dot3, norm3, transpose3 } from './gl-math.js';
import { hypToUhp, poincareToHyp, WIN_UHP, WIN_BAND } from './fluid-hyp-window.js';
import { sideOfView } from './fluid-zoom-core.js';
import { UHP_ID, KLEIN_ID, BAND_ID, RADIAL_ID, STEREO_ID } from './chart-ids.js';

// Project a capped disc texture into the actual backing store. At
// radius r the parent spacing falls with (1-r²), whereas the centered
// child's spacing is constant. Reserve the child for the middle when
// the 1280 grid would otherwise be stretched across the whole disc.
// `limit` is how many px the window may have from side to side. By the px
// that the chart gives a unit of Poincaré's disc: in the middle, and, where
// it gives more farther out (an equidistant disc), at the window's border.
export function discDetailRadius(G, dpr, limit) {
  const side = (r, half) => (4 * half * scaleMax(G, poincareToHyp([r, 0])) * dpr) / (1 - r * r);
  const byMiddle = Math.min(.92, limit / Math.max(1, side(0, 1)));
  // Cover at least the middle half plus the edge feather. Do not chase
  // transient changes in dynamic resolution by shifting the camera.
  return byMiddle > .61 && side(.78 * byMiddle, byMiddle) <= 1.01 * limit ? byMiddle : .61;
}

// Axis bounds of the visible part of the disc. At a diagonal crop the
// nearest point on the other axis limits the chord. Intersecting the
// bounding square alone can put its midpoint outside the circle.
export function visibleDisc(G, W, H) {
  const { cx, cy, Rpx } = G;
  const dx = Math.max(0, -cx, cx - W), dy = Math.max(0, -cy, cy - H);
  // (two px inside of the edge at the most: of Riemann's sphere, zoomed in on, a four-thousandth is many times the picture)
  const r2 = Math.max(.9995 * Rpx * Rpx, (Rpx - 2) ** 2);
  if (dx * dx + dy * dy >= r2) return null;
  const rx = Math.sqrt(r2 - dy * dy), ry = Math.sqrt(r2 - dx * dx);
  return {
    left: Math.max(0, cx - rx), right: Math.min(W, cx + rx),
    top: Math.max(0, cy - ry), bottom: Math.min(H, cy + ry),
  };
}

export const HYP_CHILD_FEATHER = 0.085;
const HYP_RIM_FEATHER = 0.04;
export const HYP_WIN_OPAQUE = 0.88; // 1 - 2*(0.004 + 0.04) = 0.912, with 3% snap hysteresis
/** How high on the hyperboloid the middle of a picture stands, over the middle of its disc, from where on its window lies on the rim's half-plane. */
const RIM_FROM = 1.85;
/**
 * The same past 16 times for a window that is there already (`lies`: its chart, winMode), which stays as it lies a little beyond. One that turns has a grid of another shape and begins anew, and a zoom about a place near the
 * border drew the picture's middle over it, once on the way in and once on the way out.
 */
const rimFrom = (lies) => (lies === WIN_UHP ? 1.5 : lies == null ? RIM_FROM : 2.4);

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
  return coverUhp(g, crop, hypInv(Cinv), Cinv);
}

// The window on the half-plane of the frame C that covers the part of the picture in `crop`, with `least` of the plane beside it at the least.
function coverUhp(g, crop, C, Cinv, least = 0.02) {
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
      const [u, v] = hypToUhp(pL);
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
  const padU = Math.max(least, (uMax - uMin) * (1 / HYP_WIN_OPAQUE - 1) * 0.5);
  const padV = Math.max(least, (vMax - vMin) * (1 / HYP_WIN_OPAQUE - 1) * 0.5);
  const loU = uMin - padU, hiU = uMax + padU;
  const loV = Math.max(0.01, vMin - padV), hiV = vMax + padV;
  const halfU = Math.max(0.5 * least, 0.5 * (hiU - loU));
  const halfV = Math.max(0.5 * least, 0.5 * (hiV - loV));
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
  // Near the rim (RIM_FROM), switch the child solver to a local Cayley UHP chart
  // so texel density stays uniform top-to-bottom instead of magnifying the interior 3x-6x.
  const uhpWin = center.p[2] > RIM_FROM ? localUhpWindow(g, crop, x, y, center) : null;
  if (uhpWin) {
    return { C: uhpWin.C, Cinv: uhpWin.Cinv, wantHalfR, vCenter: 1, winMode: 1, winCenter: uhpWin.winCenter, winHalf: uhpWin.winHalf, feather: uhpWin.feather };
  }
  const win = { C: hypInv(Cinv), Cinv, wantHalfR, vCenter: 1 };
  if (!(g.zoom >= 1.25 && extX > 0 && extY > 0)) return win;
  const across = (ext) => Math.min(cap, Math.max(0.015, ext / HYP_WIN_OPAQUE));
  return Object.assign(win, { winMode: 0, winCenter: [0, 0], winHalf: [across(extX), across(extY)], feather: HYP_RIM_FEATHER, leaves: true });
}

/**
 * The side of a texel by which a window keeps what it has of the pane but for a twentieth of it, asked where a zoom rests (fluid-zoom-core.js, createSide): for one whose plan leaves the ends of the pane out (`leaves`: over a disc that stands aside, over the half-plane, or cut to the
 * pane's middle). `sideOf` tells that side of a window with such halves, `held` is the one that it has, and `inkAt(x, y)` how many px of the screen a texel of the piece's own ink takes there. A place of the pane counts where that ink is soft, and a quarter coarser than the window's.
 * For all of them the middle was a tenth coarser, and as fine as a link's the window gave up to a third of the pane to ink twice as coarse, in the one picture of the rest (3333 on the iPad, and ff on the Pixel 10; Thu 31 Dec 2026).
 */
const SOFT = 1.65, COARSER = 1.25, FEW = 4;
export function sideToKeep(g, W, H, { Cinv, feather = HYP_CHILD_FEATHER }, dpr, inkAt, sideOf, held) {
  const crop = g.chartId === UHP_ID ? { left: 0, right: W, top: 0, bottom: H } : visibleDisc(g, W, H);
  if (!crop) return 0;
  // (it is to have a place whole, and what lies within the middle of its fading edge it has now)
  const whole = 1 - 2 * (0.004 + feather), most = (held * (whole + feather)) / whole;
  return sideOfView((s, t) => {
    const x = crop.left + s * (crop.right - crop.left), y = crop.top + t * (crop.bottom - crop.top), ink = inkAt(x, y), q = ink > SOFT && unprojectHyp(g, x, y);
    if (!q) return 0;
    const [u, v] = hypToDisc(apply3(Cinv, q.p)), side = sideOf([Math.abs(u) / whole, Math.abs(v) / whole]), own = (2 * side * scaleMax(g, q.p) * dpr) / (1 - u * u - v * v);
    return side <= most && ink > COARSER * own ? side : 0;
  }, FEW);
}

/** The half-plane's picture as its window is measured: the chart itself, and past 16 times, where it has a camera of its own, the same picture in that camera's frame. */
export function halfPlaneOf(g, W, H) {
  if (!g.deep) return g;
  const { mode, scalePx, h0Px, vRefPx } = g.deep, up = mode === 2 ? scalePx : h0Px;
  return { chartId: UHP_ID, W, H, cx: W / 2, y0: up + H / 2, S: Math.max(1, mode === 2 ? scalePx : vRefPx), uhpAngle: 0, cosA: 1, sinA: 0 };
}

// Past 16 times the picture has a camera of its own (hyp-deep-zoom.js), and the window is the one that its chart had there: about the picture's middle,
// upright, or along the band, or by the rim's half-plane where the place in the chart has that (discWindow), and with as much of the plane in it as then
// (deepHalves). So nothing steps as a zoom passes 16, nor where the camera changes its way of telling. (Until Sat 26 Dec 2026 there was none before the rim
// was 16 windows away, at some 50 times, and then one 15 times as wide as the picture: between the two the Jets were the whole grid's, soft.)
function deepWindow(g, W, H, lies) {
  const d = g.deep;
  if (g.chartId === UHP_ID) {
    const win = uhpWindow(halfPlaneOf(g, W, H), W, H), r = win.wantHalfR;
    return win.fullViewport ? { ...win, wantHalfR: deepHalves(d, [r, r], 0.5).wantHalfR } : win;
  }
  const { T } = deepMiddle(d, W, H), onBand = d.chartId === BAND_ID;
  const C = onBand && H > W ? hypMul(T, hypRot(Math.PI / 2)) : T, Cinv = hypInv(C);
  let x = 0, y = 0, whole = true;
  for (const u of [0, 0.5, 1]) for (const v of [0, 0.5, 1]) {
    const q = unprojectHyp(g, u * W, v * H), z = q && hypToDisc(apply3(Cinv, q.p));
    if (z) { x = Math.max(x, Math.abs(z[0])); y = Math.max(y, Math.abs(z[1])); } else whole = false;
  }
  // (how far out the picture's middle is: how high it stands on the hyperboloid over the chart's own middle, or over the band's middle line)
  const k = Math.max(0, d.kap * d.h0Px), s = onBand ? Math.sin(Math.min(k, Math.PI / 2)) : k * (2 - k);
  const out = d.chartId === KLEIN_ID ? 1 / Math.sqrt(s) : onBand ? 1 / s : (2 - s) / s;
  if (whole && !(out > rimFrom(lies))) return { C, Cinv, aside: d.mode !== 2, vCenter: 1, winMode: 0, winCenter: [0, 0], ...deepHalves(d, [x / HYP_WIN_OPAQUE, y / HYP_WIN_OPAQUE], 0.5), feather: HYP_RIM_FEATHER };
  const byRim = hypMul(T, hypRot(Math.atan2(d.nx, d.ny))), win = coverUhp(g, planePart(d, W, H), byRim, hypInv(byRim), 0);
  return win ? { ...win, ...deepHalves(d, win.winHalf, 1), aside: true, vCenter: 1 } : noWindow(0.92);
}
// The box about the part of the picture that shows the plane, as visibleDisc gives it before 16 times: the rim stands h0Px from the middle, towards (nx, ny), and the box ends a px and a half inside of it. (The places in coverUhp
// stand an eighth of a box apart. Over the whole picture the last of them inside may stand 150 px from the rim, and there the window ended.)
function planePart({ nx, ny, h0Px }, W, H) {
  const box = { left: W, right: 0, top: H, bottom: 0 }, ends = [[0, 0], [W, 0], [W, H], [0, H]], inside = ([x, y]) => h0Px - 1.5 - nx * (x - W / 2) - ny * (y - H / 2);
  const take = (x, y) => { box.left = Math.min(box.left, x); box.right = Math.max(box.right, x); box.top = Math.min(box.top, y); box.bottom = Math.max(box.bottom, y); };
  ends.forEach((a, i) => {
    const b = ends[(i + 1) % 4], s = inside(a), t = inside(b);
    if (s >= 0) take(...a);
    if (s * t < 0) take(a[0] + ((b[0] - a[0]) * s) / (s - t), a[1] + ((b[1] - a[1]) * s) / (s - t));
  });
  return box;
}
/**
 * The halves of the window's sides past 16 times: as the picture asks, and no less of the plane than at 16, as far as half a unit of it to the longer (`unit`: a unit of the plane in the window's middle, in the
 * window's own numbers). A stream is drawn with a sharp side where its nozzle stands in the window, and what comes from beyond is the piece's ink, soft. In a window that went on shrinking with the picture the streams
 * lost their sides as the picture stood, and more the deeper it was. (The two sides keep their ratio, for a grid of another shape begins anew.)
 */
function deepHalves({ logZ }, [x, y], unit) {
  const longer = Math.max(x, y), k = Math.max(1, Math.min((0.5 * unit) / longer, Math.exp(logZ - DEEP_ENTER_LOG_Z)));
  return { winHalf: [k * x, k * y], wantHalfR: k * longer };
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

/** The most px of the screen that a texel in a window's middle is to have: 1.63 with the sixth of an octave by which it may be rounded up (snapPitch, snapHypSpan), and the page calls a picture soft from 1.65. */
export const WIN_PX = 1.45;
/** How far from the strip's middle line its window goes at the most, where a half of the strip is pi / 2: beyond, the picture is so small that the piece's own ink is finer. */
const BAND_MOST = 1.45;
/** The halves of the band's window, along the strip and across it, where the plane's unit takes S px on the middle line. */
const bandHalves = (S, W, H) => [Math.max(W, H) / (2 * S * HYP_WIN_OPAQUE), Math.min(BAND_MOST, Math.min(W, H) / (2 * S * HYP_WIN_OPAQUE))];
/**
 * How many texels a side the window of a chart has to have for that, `half` the half of its side in Poincaré's disc (the band's has halves of its own):
 * at a zoom of 1, whatever the zoom, for a grid that went with it would be made anew all the way.
 */
export function winResAtOne(g, W, H, half, dpr, round = 0) {
  if (isRingGeom(g)) return 64 * Math.ceil((Math.sqrt(W * H) * dpr) / (64 * WIN_PX * HYP_WIN_OPAQUE) - 1e-6);       // (a tube's ring brought nearer fills the pane, and its window lies over that: ringWindow)
  const strip = isStripGeom(g), unitPx = (g.originScale / g.zoom) * dpr, [hx, hy] = g.chartId === BAND_ID ? bandHalves(g.S / g.zoom, W, H) : strip ? stripHalves(g.S / g.zoom, W, H) : [2 * half, 2 * half];
  const texels = (along, px) => 64 * Math.ceil((2 * Math.sqrt(along * hy) * unitPx) / (64 * px) - 1e-6), all = texels(hx, strip ? STRIP_PX : WIN_PX);
  return strip && goesRound(hx * HYP_WIN_OPAQUE, round) ? Math.min(all, texels(round / 2 / HYP_WIN_OPAQUE, ROUND_PX)) : all;
}
// The band's.
function bandWindow(g, W, H) {
  // (about the picture's middle, in the band's own measure, as far as the picture's sides go and its head and foot, or as BAND_MOST.
  // The window's first side lies along the strip, which stands upright on a high screen. Until Sun 27 Dec 2026 it was a rectangle of the disc, whose
  // texels are three times as large on the screen at a wide picture's sides as in its middle: 3333 at the laptop's size had 1.5 px to one in the
  // middle and 5.2 there, where the piece's own ink has 4.4)
  const cross = g.upright ? W : H, alongSpan = g.upright ? H : W;
  const along = Math.tanh(alongSpan / (4 * g.S)), up = Math.tan(Math.min(1.2, cross / (2 * g.S)) / 2);
  return {
    C: I3.slice(), Cinv: I3.slice(), wantHalfR: Math.max(0.015, Math.min(0.92, Math.max(along, up) / 0.78)), vCenter: 1,
    winMode: WIN_BAND, winCenter: [0, 0], winHalf: bandHalves(g.S, W, H), feather: HYP_RIM_FEATHER,
  };
}

// The geodesic strip has the band's places at other heights (strip-chart.js), so its window lies on the band.
/** As far out as this: what the band shows there small is as tall here as it is, and the last of the Jets, 2.45 off the line, is in the window whole. */
const STRIP_MOST = 1.54;
/** The px of a texel in its middle. The unit takes less of the pane here than on the band, and what lies d off the line is cosh d times as tall, its texels with it: with these the window has as many as the band's on the same pane, and up to a fifth more. */
const STRIP_PX = 1.1;
/**
 * The same of a window that lies over one round of the picture (stripWindow). It has as many texels as one from side to side of the pane has, and no more, on two fifths of the length at the laptop's size: so they are half as large, each way. Out in the funnels they were 4.7 px tall on
 * his laptop (`ff`, Tue 29 Dec 2026, 08:59), under a middle that was crisp, and are 2.3.
 */
const ROUND_PX = 0.55;
/** Does a pane that shows `half` of the line to either side of its middle show all but a tenth of a round? A window over the whole of one has all of it then: what flows out of it on the one side comes in on the other (fluid-zoom-shaders.js). */
const goesRound = (half, round) => round > 0 && half > 0.45 * round;
/** The halves of that window where the line is in the pane's middle. */
const stripHalves = (S, W, H) => [bandHalves(S, W, H)[0], Math.min(STRIP_MOST, bandHeight(Math.min(W, H) / (2 * S)) / HYP_WIN_OPAQUE)];
/**
 * The farthest that the pane goes along the line with such a window in it. A window lays its ink by the whole way of a texel's place home, whose numbers grow as that place's own do, and at some seven units a card has no digits left of the two together: at half zoom on a window of 1717 px
 * the last two units to either side were noise (Mon 28 Dec 2026). A pane that shows more has the piece's own ink from side to side, and zoomed out so far that is as fine as the screen.
 */
const STRIP_LONG = 6;
// It lies about what of the strip the pane shows, from its foot to its head, wherever its line stands; and along the line over one round of the picture, `round` (fluid-ring-round.js, windowRound), which the strip shows again and again (`once`), or over as
// much of it as the pane shows. (None of its places is far then, however long the pane is. It is never the longer of the two, for it begins where the pane shows a whole round: from nine tenths of one on, as the ring's does, its texels were up to a tenth larger. A
// round that is too long for that, three colors at a Length of 4, has the window that the strip had before, where the pane shows no more than STRIP_LONG.)
function stripWindow(g, W, H, round, own) {
  const half = (own * Math.max(W, H)) / (2 * g.S), whole = round / 2 / HYP_WIN_OPAQUE, once = round > 0 && half >= round / 2 && whole < STRIP_LONG;
  if (!once && half > STRIP_LONG) return noWindow(0.92);
  const win = bandWindow(g, W, H), [foot, head] = stripSides(g).map(bandHeight), room = ((head - foot) / 2) * (1 / HYP_WIN_OPAQUE - 1), lo = Math.max(-STRIP_MOST, foot - room), hi = Math.min(STRIP_MOST, head + room);
  return hi - lo > 0.05 ? { ...win, winCenter: [0, (lo + hi) / 2], winHalf: [once ? whole : own * win.winHalf[0], (hi - lo) / 2], round, once } : noWindow(win.wantHalfR);
}

// A tube's ring is the band wound round (ring-chart.js), and so its window lies on the band: over one round of its picture along the waist, `round` (fluid-ring-round.js, windowRound), which the ring shows again and again, or over as much of it as the
// pane shows; and as far out as the strip's, for toward its rim the ring is larger than the band, four times at a Length of .8. (It goes no farther from the top than STRIP_LONG says of the strip's. A piece that is longer has so few px to the unit that its own ink is as fine as the screen.)
function ringWindow(g, W, H, round, own) {
  const shown = ringInPane(g, W, H), seen = shown && { ...shown, mid: own * shown.mid, half: own * shown.half };
  if (!seen || !(round > 0)) return noWindow(0.92);
  // (where the pane shows all but a tenth of a round it lies over the whole of it: what flows out of it on the one side comes in on the other then, fluid-zoom-shaders.js)
  const mid = seen.mid - round * Math.round(seen.mid / round), hx = (goesRound(seen.half, round) ? round / 2 : seen.half) / HYP_WIN_OPAQUE, room = ((seen.high - seen.low) / 2) * (1 / HYP_WIN_OPAQUE - 1), lo = Math.max(-BAND_MOST, seen.low - room), hi = Math.min(STRIP_MOST, seen.high + room);
  if (hx + Math.abs(mid) > STRIP_LONG || !(hi - lo > 0.05)) return noWindow(0.92);
  return {
    C: hypTx(mid), Cinv: hypTx(-mid), aside: false, wantHalfR: Math.max(0.015, Math.min(0.92, Math.tanh(hx / 2) / 0.78)), vCenter: 1,
    winMode: WIN_BAND, winCenter: [0, (lo + hi) / 2], winHalf: [hx, (hi - lo) / 2], feather: HYP_RIM_FEATHER, round,
  };
}

/**
 * Compute optimal child frame (C, Cinv in SO+(2,1)) and Poincaré-disc half-extent `wantHalfR`
 * for any hyperbolic chart (`disc`, `uhp`, `klein`, `band`) so UHP biases onto the upper visible region
 * and Disc/Klein tightly frame the visible viewport without overshooting. `round`: on a tube's ring and on its geodesic strip, after how much of its waist the picture comes again; `own`: how long a repeat is in the piece, for one of the picture (fluid-ring-round.js, ownScale). The window lies where the piece does.
 */
export function computeHypChildPlan(chart, { W = 800, H = 600, uhpAngle = 0, zoom = 1, G = null, lies = null, round = 0, own = 1 } = {}) {
  const g = G || chartGeom(chart, W, H, uhpAngle, zoom);
  if (g.deep) return deepWindow(g, W, H, lies);
  if (g.chartId === UHP_ID) return uhpWindow(g, W, H);
  if (g.chartId === BAND_ID) return bandWindow(g, W, H);
  if (isRingGeom(g)) return ringWindow(g, W, H, round, own);
  return isStripGeom(g) ? stripWindow(g, W, H, round, own) : discWindow(g, W, H);
}

// view maps world to screen. Both the parent and zoom shaders sample
// dye at the inverse rotation of the direction under a screen pixel.
export const screenToWorld = view => view?.length === 9 ? transpose3(view) : I3;

/**
 * So much of a ball's window is whole, from its middle to its side: past that its fade begins (fluid-sphere-zoom-shaders.js, the composite). And over the picture that a closed figure reads it reaches so far at the most, on the stereographic picture about its middle:
 * with more its 1280 texels a side lie no closer than those of the ball's own ink, 768 to a face of its cube. And ROOM lies between what is read and its side: what flows in over that is the ball's own ink, and is another one for some way, softer and brighter.
 */
export const SPHERE_WIN_OPAQUE = 0.84;
const WORN_WIN_MOST = 0.5, ROOM = 0.095;
/**
 * The place of the ball that lies so far across and down from the middle of what the picture shows of it, of the two sides of that part; `at`: where the map's own middle stands in the picture, CSS px. What lies past the rim is taken on it, or near it in a pane, where the rim
 * is seen from the side. A pane shows a part of the ball's picture beside the controls, and where a hand has taken the whole ball along in it (place-hand.js; ballInPane); a closed round figure reads the whole of one (`isWorn`; torus-print.js, overSheet).
 *
 * (Until Thu 31 Dec 2026 a pane's window lay about the map's own middle, wherever that was. Beside the controls' card a strip along the right of the pane, a tenth of the picture, had the ball's own ink, at 8 times 19 px of the screen to a texel for 3. A wheel and two fingers
 * leave the middle where it is, for they turn the ball under themselves; but a globe on his laptop at 5 times that a hand had put aside, by 1.3 of the radius that it opens with, had the window over 55 % of the picture, at 8 times and by 2.2 over 30 %, and 12 and 19 px to a texel
 * elsewhere. The page told the middle, and said 2)
 */
function placesIn(g, W, H, at, isWorn) {
  const G = at ? { ...g, cx: at[0], cy: at[1] } : g, { x, y, halfX, halfY } = (!isWorn && ballInPane(G, W, H)) || { x: W / 2, y: H / 2, halfX: W / 2, halfY: H / 2 };
  const most = g.chartId === STEREO_ID ? Infinity : (isWorn ? 0.999 : 0.95) * g.Rpx;
  return (i, j) => { const u = x + 2 * i * halfX - G.cx, v = y + 2 * j * halfY - G.cy, k = Math.min(1, most / Math.max(1e-9, Math.hypot(u, v))); return unprojectSphere(G, G.cx + k * u, G.cy + k * v).p; };
}
/** Places along the border of such a part; and the middles of its four sides, by which a pane's window goes: a corner of a near globe lies by the rim, far round, and a window with that in it would have texels half as large again everywhere. */
const BORDER = Object.freeze([-0.5, -0.25, 0, 0.25, 0.5].flatMap((i, k, all) => all.map((j) => [i, j])).filter((at) => at.some((v) => Math.abs(v) === 0.5)));
const SIDES = Object.freeze(BORDER.filter((at) => at.includes(0)));
/** How far these places of what is seen reach from its middle L, across (e1) and up (e2), whichever is more, on the stereographic picture about that. */
const reaches = (on, places, L, e1, e2) => Math.max(...places.map((at) => { const p = on(...at), c = 1 + dot3(p, L); return c > 1e-9 ? Math.max(Math.abs(dot3(p, e1)), Math.abs(dot3(p, e2))) / c : Infinity; }));

/**
 * Stereographic half-extent and world-space tangent basis for a spherical chart. `at`: where the map's own middle stands in the picture, CSS px (none: in the middle); `isWorn`: a closed figure reads the picture, and all of it. `gateHalfR`: the side by which a window comes and goes (fluid-ppt.js, ballWindowGain): `wantHalfR`, and on a sheet,
 * which a hand slides, the most that any place of it asks for, so that no slide brings a window or takes one away.
 */
export function computeSphereChildPlan(chart, { W = 800, H = 600, zoom = 1, peircePan = null, view = null, Gs = null, at = null, isWorn = false } = {}) {
  const g = Gs || sphereChartGeom(chart, W, H, peircePan, zoom), sheet = sheetOf(g.chartId), eps = 1e-3;
  const inverse = screenToWorld(view), on = sheet ? (i, j) => sheet.toBall((i * W) / g.S - g.ox, (-j * H) / g.S - g.oy) : placesIn(g, W, H, at, isWorn);
  const Lscr = on(0, 0), px = on(eps, 0), d1 = [px[0] - Lscr[0], px[1] - Lscr[1], px[2] - Lscr[2]], along = dot3(d1, Lscr);
  // (the pane's own way across, brought into the ball's face there: where the middle lies past the rim both places are the same one of it)
  const d1p = [0, 1, 2].map((k) => d1[k] - along * Lscr[k]), e1Scr = norm3(Math.hypot(...d1p) > 1e-9 ? d1p : [0, 1, 2].map((k) => (k ? 0 : 1) - Lscr[0] * Lscr[k]));
  const e2Scr = norm3([
    Lscr[1] * e1Scr[2] - Lscr[2] * e1Scr[1],
    Lscr[2] * e1Scr[0] - Lscr[0] * e1Scr[2],
    Lscr[0] * e1Scr[1] - Lscr[1] * e1Scr[0],
  ]);
  const e1 = norm3(apply3(inverse, e1Scr));
  const e2 = norm3(apply3(inverse, e2Scr));
  const L = norm3(apply3(inverse, Lscr));
  // Columns of B are [e1, e2, L]
  const B = [
    e1[0], e2[0], L[0],
    e1[1], e2[1], L[1],
    e1[2], e2[2], L[2],
  ];

  // (`most`: as far as the picture reaches where a sheet is smallest, in the middle of the ball's two faces, by its even scale. Until Thu 31 Dec 2026 a sheet's window had that side at every place, so that it did not leap as a hand slid the sheet past a corner of Peirce's square. But at half of the places the picture shows
  //  three quarters as much of the ball there, or less: near by they had 3.2 px of the screen to a texel for 2.4. Now it goes from place to place as the window is laid anew, a little each time: fluid-sphere-zoom-gl.js, syncWindow. By a corner it stays at half of the most: a fifth of it is all that is seen there, and
  //  most of the ink in so small a window has come in over its side, from the ball's own cube. The picture was a fifth softer so than with the large window)
  const seen = reaches(on, isWorn ? BORDER : SIDES, Lscr, e1Scr, e2Scr), most = sheet ? (0.5 * Math.max(W, H)) / Math.max(10, 2 * g.S * sheet.evenScale) : seen, far = Math.max(most / 2, Math.min(most, seen));
  // (whole as far as that. Until Thu 31 Dec 2026 a pane's window went only .04 past it: at two zooms of three a strip along the left and the right side of the picture was the ball's own ink, or half of it, up to a seventh of the way in)
  let wantHalfR = Math.max(far / SPHERE_WIN_OPAQUE, isWorn ? far + ROOM : 0);
  // (a figure reads its picture along both sides of a seam, and the two may lie far from one another in it: over a part of that a window ends in a line across the figure)
  const holds = !isWorn || wantHalfR <= WORN_WIN_MOST;
  const within = (half) => Math.max(0.015, Math.min(0.92, half)); wantHalfR = within(wantHalfR);
  // (originScale: px to a radian of the ball in the middle of what is seen)
  return { B, lookDir: L, e1, e2, wantHalfR, gateHalfR: sheet ? within(most / SPHERE_WIN_OPAQUE) : wantHalfR, holds, originScale: sheet ? g.S * sheet.scaleAt(Lscr) : sphereScaleAt(g, Lscr), Gs: g };
}
