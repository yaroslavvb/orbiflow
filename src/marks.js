// marks.js — crystallographic order marks (2-lens, 3..9 n-gons, >=10 ring/badge) and shared mirror ink palette.
// Angles follow each copy's frame (`framesOf`), so orientations evolve continuously under sliders and re-cutting.

import { projectEuclidInto, seenScale, isInverted, invertedAt } from './euclid-chart.js';
import { bandCurve, bandLineScale, markAngleChart, project, projectIdeal, radialCurve, radialLineEnd, radialLineSeen, radialScaleAtPx } from './chart.js';
import { isStripGeom } from './strip-chart.js';
import { isRingGeom, isWaist, onWaist, ringLargest, ringRun } from './ring-chart.js';
import { straightRim } from './chart-kinds.js';
import { radialRho } from './radial-chart.js';
import { deepLine, deepPixelScale, deepSight, runIn } from './hyp-deep-zoom.js';
import { unitPt } from './hyp.js';
import { areaOfState } from './tree.js';
import { clamp01, lightOut, parseHexRgb, smooth, smoothstep, wrapPi } from './gl-math.js';
import { DISC_ID, UHP_ID, KLEIN_ID, BAND_ID, RADIAL_ID, PLANE_ID, PROJ_ID, RIEMANN_ID, RING_ID, GLOBE_ID, STEREO_ID, PEIRCE_ID, PROJDISC_ID, LEE_ID, MERCATOR_ID } from './chart-ids.js';

const TAU = 2 * Math.PI;
/** The largest that a mark is, its radius in px, on a small screen. */
export const MARK_MAX = 7.5;
/**
 * … and in a picture W by H px: three quarters of a hundredth of its shorter side where that is more. All that is drawn of the group in a picture is so many parts of this one number: its marks, how wide its lines are and how large their arrows, the cusps' dots.
 * His note of Mon 28 Dec 2026, 12:18, of 222 on a globe of 1354 px: "the generators are nearly invisible. Generators should be more prominent, so make them, make them at least two times larger". Until then a mark was 5 px on every screen, by his word of 3 Dec
 * ("crystallographic generator symbols right now are too prominent, maybe make them a little smaller or faded", said of 6.5 px in the ink's full strength), and a line 1.3. For a day it was 10 px, and a hundredth of a large picture's side. Then he said, Tue 29 Dec 2026,
 * 11:07, on the laptop's own screen: "the double the size for generator was too much; maybe do the extra 50% rather than double". So it is half as large again as it was there, and in the window of the first note, whose picture is 1387 px high, still twice.
 */
export const markMost = (W, H) => Math.round(10 * Math.max(MARK_MAX, (0.75 * Math.min(W, H)) / 100 || 0)) / 10;
/** How strong a mark's ink is, on every print. */
export const MARK_FILL = 0.85;
/** A mark's radius on the surface is at most this (0.12 of a unit of length), and at least MARK_UNIT_MIN. */
export const MARK_UNIT = 0.12, MARK_UNIT_MIN = 0.0375;
/** Of the way from a point to the nearest wall of its cell, a mark's radius takes this share at most. */
export const MARK_ROOM = 0.375;
/** Minimum screen radius (px) to draw a crystallographic shape instead of a dot; and how large a mark of a high order is, as a part of the picture's largest, from which on it is a ring with its number (badgeOf). */
export const MARK_SHAPE_MIN = 1.6, MARK_BADGE_MIN = 0.5;
/** Clean sub-pixel radius floor (px); and how small a mark is, as a part of the picture's largest, where it begins to fade and where it is gone: far out they are specks side by side, a veil over the print. */
export const MARK_FLOOR = 0.55, MARK_FADE_LO = 0.05, MARK_FADE_HI = 0.21;
/** Alpha multipliers for 2D canvas fade buckets (weak, mid, full). */
export const MARK_FADE_MULTS = [0.22, 0.55, 1.0];
/** Bucket index (0..2) for a mark fade alpha in (0, 1]. */
export const markFadeBucket = (alpha) => (alpha >= 0.82 ? 2 : alpha >= 0.40 ? 1 : 0);

/**
 * A mark's radius (px) where the picture shows `k` px to a unit of length (disc.js, scaleAt): `unit` of a unit
 * (MARK_UNIT, or less where the point has little room: markUnits), and no more than the picture's largest, `most`. So the
 * copies about the middle of a picture are all of one size, as on that page, and the ones towards the rim shrink with
 * everything else there.
 */
export const markRadius = (k, unit = MARK_UNIT, most = MARK_MAX) => Math.max(0.7, Math.min(most, unit * k));

/**
 * Reference pattern scale (CSS px per surface unit) for chart geometry `G` of surface kind `'H' | 'E' | 'S'`.
 * Smooth in chart parameters so marks scale proportionally with the local pattern scale `k / kRef` without pops.
 * On Riemann's sphere it is the largest that the ball has anywhere; and as one zooms in from 8 times to 32, by and by the largest that
 * the picture has (`whole`: not so). On the inverted plane, whose copies grow without end round the plane's origin, it is the one a cell from that, or the largest that the picture has where that is less.
 * By the plane's infinity a cell is thousands of times smaller than there, and at 1,000 times a mark was a thirtieth of a px.
 */
export function markRefScale(kind, G, scaleE = 0, whole = false) {
  if (kind === 'E') {
    if (!G || G.chartId === PLANE_ID) return scaleE > 0 ? scaleE : (G && G.scaleE > 0 ? G.scaleE : 0);
    if (G.chartId === PROJ_ID) return G.Rpx / Math.max(1e-6, G.projR || 2.6);
    if (isInverted(G)) { const { unit, k, past } = invertedAt(G); return whole ? unit : Math.min(unit, (past * past) / k); }
    if (G.chartId === RIEMANN_ID) {
      const vz = G.riemannView ? G.riemannView[8] : 1;
      const maxInv = vz >= 0 ? 1 : 0.5 * (1 + Math.sqrt(Math.max(0, 1 - vz * vz)));
      const fore = vz >= 0 ? 0.82 + 0.18 * vz : 0.82;
      const all = ((2 * G.Rpx) / Math.max(1e-6, G.stereoR || 2.1)) * maxInv * fore;
      return whole || !(G.zoom > 8) || G.subtype !== 'wallpaper' ? all : all * (seenScale(G) / all) ** Math.min(1, Math.log2(G.zoom / 8) / 2);
    }
    if (G.chartId === RING_ID) return Math.max(scaleE > 0 ? scaleE : (G.scaleE || 0), G.ringMid / Math.max(1e-6, G.ringKappa || 1));
    return scaleE > 0 ? scaleE : (G.scaleE || 0);
  }
  if (kind === 'S') {
    if (!G || G.chartId === GLOBE_ID) return G && G.Rpx > 0 ? G.Rpx : 0;
    if (G.chartId === STEREO_ID) return G.S > 0 ? G.S : 0;
    if (G.chartId === PEIRCE_ID || G.chartId === LEE_ID || G.chartId === MERCATOR_ID) return G.S > 0 ? 1.25 * G.S : 0;
    if (G.chartId === PROJDISC_ID) return G.Rpx > 0 ? G.Rpx : 0;
    return G.Rpx > 0 ? 0.5 * G.Rpx : 0;
  }
  if (!G) return 0;
  if (G.chartId === UHP_ID) return Math.max(G.S || 0, G.deep ? G.deep.h0Px : (G.y0 || 0) - 0.5 * (G.H || 0));
  if (G.chartId === KLEIN_ID) return G.Rpx || 0;
  if (G.chartId === BAND_ID) return G.S || 0;
  if (G.chartId === RADIAL_ID) return G.originScale || 0;
  return 0.5 * (G.Rpx || 0);
}

/**
 * Compute mark screen radius `r` (px), unfloored `rawR`, and sub-pixel fade `alpha` in [0, 1] at local scale `k`,
 * proportional to `k / kRef` relative to the reference mark radius `min(maxR, unit * kRef)`. most: the picture's largest (markMost).
 */
export function markLocalRadius(k, kRef, unit = MARK_UNIT, opts = null) {
  const most = opts && opts.most > 0 ? opts.most : MARK_MAX;
  const maxR = opts && opts.maxR !== undefined ? opts.maxR : most;
  const minR = opts && opts.minR !== undefined ? opts.minR : MARK_FLOOR;
  const fadeLo = opts && opts.fadeLo !== undefined ? opts.fadeLo : MARK_FADE_LO * most;
  const fadeHi = opts && opts.fadeHi !== undefined ? opts.fadeHi : MARK_FADE_HI * most;
  const pen = opts && opts.pen > 0 ? opts.pen : 1;
  if (!(k > 0) || !Number.isFinite(k)) return { r: 0, rawR: 0, alpha: 0 };
  const kEff = k / pen;
  const refEff = Number.isFinite(kRef) && kRef > 0 ? kRef / pen : 0;
  const rRef = refEff > 0 ? Math.min(maxR, unit * refEff) : maxR;
  const rawR = pen * Math.min(maxR, refEff > 0 ? rRef * (kEff / refEff) : unit * kEff);
  if (!(rawR > fadeLo)) return { r: 0, rawR, alpha: 0 };
  if (rawR >= fadeHi) return { r: rawR, rawR, alpha: 1 };
  const t = Math.max(0, Math.min(1, (rawR - fadeLo) / Math.max(1e-6, fadeHi - fadeLo)));
  return { r: Math.max(minR, rawR), rawR, alpha: t * (0.4 + 0.6 * t) };
}

/**
 * The cosh of how far from the picture's middle a mark is seen at all, in Poincaré's disc and in Klein's: past it one of any unit
 * is under MARK_FADE_LO (markLocalRadius). Undefined in the other charts, where it is not told by the distance alone.
 */
export function marksSeenTo(G) {
  const kRef = markRefScale('H', G), most = markMost(G.W, G.H), k = (MARK_FADE_LO * most * kRef) / Math.min(most, MARK_UNIT * kRef);
  return G.chartId === DISC_ID ? G.Rpx / k - 1 : G.chartId === KLEIN_ID ? Math.pow(G.Rpx / k, 2 / 3) : undefined;
}

/** That size for a mark drawn large, as a cut's own features are (o.mark), and for the others: smaller `beside` large ones. most: the picture's largest (markMost); pen: what a pixel of the picture at zoom 1 is there. */
export const largeMarkSize = (k, kRef, unit, most, pen = 1) => markLocalRadius(k, kRef, 1.3 * unit, { pen, most, maxR: 1.7 * most });
export const plainMarkSize = (k, kRef, unit, beside, most, pen = 1) => markLocalRadius(k, kRef, (beside ? 0.8 : 1) * unit, { pen, most, maxR: beside ? 0.8 * most : most });
/** How far a mark that is drawn large reaches from its point at the most, with its line and the glow of a chosen one, as a part of the picture's largest: so far beside the picture a copy may stand and still come into it. */
export const MARK_REACH = 2.7;
/**
 * How wide the glow round a chosen mark of radius r is, px, both sides together, to the next half: so much of the picture's largest mark at the most, and no more than so many times the mark's own radius. So it shrinks with the mark, and
 * no glow lies over the next one's, for a mark has at most a fifth of the way to its neighbour (MARK_ROOM). (As wide everywhere, twice as wide as until Mon 28 Dec 2026, those of a chosen P2 of 237 were one yellow ring on a phone.)
 */
const GLOW_MOST = 0.92, GLOW_OF = 1.8;
export const markGlow = (r, most) => Math.round(2 * Math.min(GLOW_MOST * most, GLOW_OF * r)) / 2;
/** … and how small a chosen one is drawn at the least, as a part of the picture's largest, and from which size on at all. */
export const CHOSEN_LEAST = 0.2, CHOSEN_FROM = 0.14;
/**
 * A chosen handle's or cusp's ring, at each place where its comma stands, where the unit has k px: { r, glow }, its radius and how wide it is, px, or null. As large as a share of a unit, a cusp's a smaller
 * one, for about a point of 23∞ three of them stand 0.22 of a unit from one another; and 1.3 of the picture's largest mark at the most. A handle has one everywhere, and none is smaller than 0.3 of that mark, for
 * there may be no larger one in the picture; a cusp has its dot too, and rings only as far out as one sees them. (Until Mon 28 Dec 2026 there was one as large as that however far out, and a cusp's too: twice as large they were a yellow band on the rim.)
 */
export function chosenRing(k, most, isCusp) {
  const own = Math.min(1.3 * most, (isCusp ? 0.064 : 0.1125) * k), r = isCusp ? own : Math.max(0.3 * most, own);
  return r >= CHOSEN_FROM * most ? { r, glow: Math.max(0.5, Math.round(1.08 * r) / 2) } : null;
}
/** The line round a mark of radius r drawn large (px); and the one round a plain mark, dark by night and light by day, half of which is seen, outside of the mark: by it a mark stands out from a ground that is as light as its own ink. */
export const markPen = (r) => Math.max(0.4, r * 0.22), markRim = (r, most) => Math.min(0.28 * most, Math.max(0.35, 0.38 * r));

/**
 * Local screen pattern scale (CSS px per surface unit) at screen coordinate `(x, y)` for chart geometry `G`.
 */
export function screenScaleAt(kind, G, x, y, scaleE = 0) {
  if (kind === 'E') {
    if (!G || G.chartId === PLANE_ID) return scaleE > 0 ? scaleE : (G && G.scaleE > 0 ? G.scaleE : 0);
    if (G.chartId === PROJ_ID) {
      const dx = (x - G.cx) / Math.max(1, G.Rpx), dy = (y - G.cy) / Math.max(1, G.Rpx);
      const r2 = dx * dx + dy * dy;
      return r2 < 1 ? (G.Rpx / Math.max(1e-6, G.projR || 2.6)) * (1 - r2) : 0;
    }
    if (G.chartId === RIEMANN_ID) {
      const sx = (x - G.cx) / Math.max(1, G.Rpx), sy = (G.cy - y) / Math.max(1, G.Rpx);
      const r2 = sx * sx + sy * sy;
      if (r2 >= 1) return 0;
      const sz = Math.sqrt(Math.max(0, 1 - r2));
      const Rv = G.riemannView;
      const qz = Rv ? Rv[2] * sx + Rv[5] * sy + Rv[8] * sz : sz;
      return (G.Rpx / Math.max(1e-6, G.stereoR || 2.1)) * Math.max(0, 1 + qz) * (0.82 + 0.18 * sz);
    }
    if (G.chartId === RING_ID) return Math.hypot(x - G.cx, y - G.cy) / Math.max(1e-6, G.ringKappa || 1);
    return scaleE > 0 ? scaleE : (G.scaleE || 0);
  }
  if (!G) return 0;
  if (G.deep) { const k = deepPixelScale(G.deep, G.W, G.H, x, y); return G.deep.mode === 3 ? k * Math.sqrt(k * G.deep.kap) : k; }   // (the camera's own numbers; Klein's chart has two scales, and tells their mean)
  if (G.chartId === UHP_ID) return Math.max(0, G.y0 - y);
  if (G.chartId === BAND_ID) {
    const d = Math.abs(G.upright ? x - G.cx : y - G.cy) / Math.max(1, G.S);
    return d < 0.5 * Math.PI ? G.S * Math.cos(d) : 0;
  }
  if (G.chartId === RADIAL_ID) return radialScaleAtPx(G, x, y);
  const dx = (x - G.cx) / Math.max(1, G.Rpx), dy = (y - G.cy) / Math.max(1, G.Rpx);
  const r2 = dx * dx + dy * dy;
  if (r2 >= 1) return 0;
  return G.chartId === KLEIN_ID ? G.Rpx * Math.pow(1 - r2, 0.75) : 0.5 * G.Rpx * (1 - r2);
}

/** How large an arrowhead is where the pattern is as large as it gets, and the least that one is drawn, as parts of the picture's largest mark. */
export const ARROW_MOST = 1.24, ARROW_LEAST = 0.22;
/**
 * Directional arrowhead screen size (px) at `(x, y)` proportional to local pattern scale, and 0 where that is under `minSize`: it comes up from nothing there, and is all there at half as much again, so that none comes or goes by a leap as a line turns in from the rim.
 */
export function markArrowSize(kind, G, x, y, baseSize = ARROW_MOST * MARK_MAX, scaleE = 0, minSize = ARROW_LEAST * MARK_MAX) {
  const kRef = markRefScale(kind, G, scaleE);
  if (!(kRef > 0)) return baseSize;
  const k = screenScaleAt(kind, G, x, y, scaleE);
  const sz = baseSize * Math.min(1, k / kRef);
  return sz * clamp01(2 * (sz / minSize - 1));
}

/**
 * How a line's arrowheads are laid (px), `most` the picture's largest mark: so large where the pattern is as large as it gets, none smaller than `least`, 85 apart;
 * and in how many px to the unit one is large enough at all (leastScale: hypLineArrowPlacements looks for none where there are fewer). pen: what a pixel of the picture at zoom 1 is there.
 */
export function markArrowOpts(kind, G, scaleE, most, pen = 1) {
  const size = ARROW_MOST * most * pen, least = ARROW_LEAST * most * pen;
  return {
    size, sizeAt: (x, y) => markArrowSize(kind, G, x, y, size, scaleE, least), spacing: 85, minLen: 4 * most, edgeMargin: 3.2 * most,
    leastScale: kind === 'H' ? (markRefScale(kind, G, scaleE) * least) / size : 0,
  };
}

/** The same of the folding painter's arrowheads on a wallpaper's round charts (domain-cell.js, packMarks; marksAt in domain-gl-shaders.js), for a canvas whose picture is to be that one's. An arrowhead is as large on the plane itself everywhere, `mag` times as large as at zoom 1, and all of a line's go at once as they crowd. */
export function cardArrowOpts(G, most, mag) {
  const own = (ARROW_MOST * most * mag) / markRefScale('E', G, G.scaleE, true);
  return { alike: true, sizeAt: (x, y) => own * screenScaleAt('E', G, x, y, G.scaleE) };
}

/**
 * How large each point's mark may be, on the surface: MARK_ROOM of the way to the nearest wall of its cell, taken as
 * half the way to the nearest other marked point of the picture's list (a copy of another cone point or of itself, a
 * mirror's corner), and MARK_UNIT at most. (A cusp and a handle's waist are listed by one place a turn, where their
 * commas stand: places of no meaning to a neighbour, so they are not counted. On 23∞ the cusp's stood 0.15 from the
 * point of order 3 and shrank its triangle to a speck.) On 3333 every point has room and its mark is 0.12 of a
 * unit; on 237, whose points of orders 2 and 3 are 0.28 apart, theirs are 0.053.
 * Read off the copy of each point nearest the picture's middle; every copy has the same answer, and it moves smoothly
 * with every Length and Twist, so no mark changes size at a stroke.
 *   cones   the picture's list [{ f, p, port?, corner? }] (p: a point of the hyperboloid, or of the plane)
 *   count   how many features and corners there are
 *   hyp     the disc (true) or the plane
 * Returns [unit for f = 0 .. count - 1] (MARK_UNIT for one that has no copy in the list).
 */
export function markUnits(cones, count, hyp) {
  const first = new Array(count).fill(null), units = new Array(count).fill(MARK_UNIT);
  const off = hyp ? (p) => p[2] : (p) => p[0] * p[0] + p[1] * p[1];
  for (const c of cones) { if (isPort(c)) continue; const b = first[c.f]; if (!b || off(c.p) < off(b.p)) first[c.f] = c; }
  for (let f = 0; f < count; f++) {
    const c = first[f];
    if (!c) continue;
    const p = c.p;
    let best = Infinity;
    if (hyp) { for (const e of cones) { if (e === c || isPort(e)) continue; const q = e.p, B = p[2] * q[2] - p[0] * q[0] - p[1] * q[1]; if (B > 1 + 1e-9 && B < best) best = B; } }
    else for (const e of cones) { if (e === c || isPort(e)) continue; const q = e.p, B = (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2; if (B > 1e-12 && B < best) best = B; }
    if (best === Infinity) continue;
    const d = hyp ? Math.acosh(best) : Math.sqrt(best);
    units[f] = Math.max(MARK_UNIT_MIN, Math.min(MARK_UNIT, (MARK_ROOM * d) / 2));
  }
  return units;
}
/** Is it an order a mark is drawn for? (2, 3, 4, ...; not a cusp's, not an end of a handle) */
export const marked = (n) => Number.isFinite(n) && n >= 2;
/** Two places of the picture's list that bear no mark: a port (where commas stand at a cusp or a handle's waist), and a mirror's bend (a corner with no order). */
export const isPort = (c) => c.port && !c.corner;
export const isBend = (c, orders) => c.corner && !(orders && marked(orders[c.f]));
/** Orders at or above this render as a clean ring (plus crisp integer badge when radius >= MARK_BADGE_R). */
export const MARK_RING_MIN = 10;
/** Minimum screen radius (px) at which an integer badge ('13', '30') is drawn inside/over a ring mark. */
export const MARK_BADGE_R = 1.5;
/** Does this order render as a ring (+ optional integer badge) instead of an n-gon? */
export const isRingOrder = (n) => marked(n) && n >= MARK_RING_MIN;
/** A triangle is drawn a little larger than the other polygons, a lens longer than it is wide (see markShape). */
export const cornerRadius = (n, r) => r * (n === 3 ? 1.25 : 1.08);
export const LENS_LONG = 1.25, LENS_WIDE = 0.95;
/**
 * How many times longer and wider the shape of the order n is that reaches so much farther on every side, `by` in parts of the mark's radius: [along it, across it]. It is that shape again, a lens a longer and a wider one: by it a painter fills what is seen of
 * the line round a mark, as a stroke with sharp corners has it.
 */
export function markGrown(n, by) {
  if (n === 2) return [1 + (by * Math.hypot(1, LENS_WIDE / LENS_LONG)) / LENS_WIDE, 1 + by / (LENS_WIDE / 2)];
  const k = 1 + (marked(n) && n < MARK_RING_MIN ? by / (cornerRadius(n, 1) * Math.cos(Math.PI / n)) : by);
  return [k, k];
}

/**
 * A marked point's shape, added to a path (a Path2D or a canvas's context): a lens for order 2 (its long axis along
 * `ang`), a regular n-gon with a corner along `ang` for 3..9, and a clean hollow ring for n >= 10 (opposite-winding
 * outer and inner circles so nonzero fill draws a crisp ring without overlapping a 30-gon's edges).
 * r: the mark's radius, px; ang: on the screen (y down).
 */
export function markShape(path, n, x, y, r, ang) {
  if (n === 2) {
    const ux = Math.cos(ang), uy = Math.sin(ang), a1 = LENS_LONG * r, w = LENS_WIDE * r;
    path.moveTo(x + a1 * ux, y + a1 * uy);
    path.quadraticCurveTo(x - w * uy, y + w * ux, x - a1 * ux, y - a1 * uy);
    path.quadraticCurveTo(x + w * uy, y - w * ux, x + a1 * ux, y + a1 * uy);
    path.closePath();
  } else if (n >= MARK_RING_MIN) {
    const ro = cornerRadius(n, r), ri = ro * 0.56;
    if (typeof path.arc === 'function') {
      path.moveTo(x + ro, y);
      path.arc(x, y, ro, 0, TAU, false);
      path.closePath();
      path.moveTo(x + ri, y);
      path.arc(x, y, ri, 0, TAU, true);
      path.closePath();
    } else {
      const segs = 24;
      for (let k = 0; k < segs; k++) { const a = (TAU * k) / segs, qx = x + ro * Math.cos(a), qy = y + ro * Math.sin(a); if (k) path.lineTo(qx, qy); else path.moveTo(qx, qy); }
      path.closePath();
      for (let k = segs - 1; k >= 0; k--) { const a = (TAU * k) / segs, qx = x + ri * Math.cos(a), qy = y + ri * Math.sin(a); if (k === segs - 1) path.moveTo(qx, qy); else path.lineTo(qx, qy); }
      path.closePath();
    }
  } else {
    const rr = cornerRadius(n, r);
    for (let k = 0; k < n; k++) { const a = ang + (TAU * k) / n, qx = x + rr * Math.cos(a), qy = y + rr * Math.sin(a); if (k) path.lineTo(qx, qy); else path.moveTo(qx, qy); }
    path.closePath();
  }
}

/**
 * A screw's tails, in shares of the mark's radius: how long (the Tables' proportions for 3, 4 and 6), how wide, and how
 * far inside the core they begin. A lens's go on along its sides, round by LENS_SWEEP, radians, in LENS_PARTS straight
 * parts.
 */
export const tailLong = (n) => (n === 3 ? 0.82 : n === 4 ? 0.68 : 0.62);
export const TAIL_WIDE = 0.175, TAIL_INSET = 0.167, LENS_SWEEP = (32 * Math.PI) / 180;
const LENS_PARTS = 4;
/** How many tails the screw n over m has, n / gcd(n, m): one for each step of its stair, and none where nothing rises. */
export function screwTails(n, m) {
  let steps = m ? 1 : 0;
  while ((steps * m) % n) steps++;
  return steps;
}
/** The screw n over m seen from its other side: the same step on for a turn that goes the other way round. */
export const otherSide = (n, m) => (m ? n - m : 0);

/**
 * The tails that make the mark of a turn the screw n over m, as the International Tables for Crystallography draw one,
 * and his catalogue of polar groups after them (the Animated Groups repository, enumerate/correspondence_symbols.py): a
 * turn by an n-th of a round, counter-clockwise on the screen, that takes the colors (or the time) m n-ths of their
 * round on. They stand evenly round the core, the first at the corner along `ang`. Each is a straight bar that prolongs
 * the side arriving at its corner, the corners taken counter-clockwise, the way that the stair climbs. Where m is over
 * half of n it climbs in fewer steps the other way, and the mark is the mirror image. At half of n the screw is its own
 * mirror image, and is drawn as the catalogue has it, clockwise. The two of a lens go on along its sides. A mark of
 * order ten or more is a ring (markShape), and its tails leave it along the ring.
 *   r, ang the mark's radius and its heading, as markShape takes them (px; on the screen, y down)
 * Returns an outline for each: along the side's line from just inside the corner to the tail's end, and back on the
 * core's side of that line.
 */
export function turnTails(n, m, x, y, r, ang) {
  const count = r > 0 ? screwTails(n, m) : 0, way = 2 * m < n ? 1 : -1, tail = n === 2 ? lensTail : n >= MARK_RING_MIN ? ringTail : sideTail;
  return Array.from({ length: count }, (_, k) => tail(x, y, r, ang + (TAU * k) / count, way, n, count));
}
/** The tail at the corner of a polygon that lies along `a`: the side arrives from the corner before it, going round `way`, 1 for counter-clockwise (on a screen with y down the way that the angle falls). */
function sideTail(x, y, r, a, way, n) {
  const rr = cornerRadius(n, r), b = a + (way * TAU) / n, u = rr * Math.cos(a), v = rr * Math.sin(a);
  return bar(x, y, r, u, v, u - rr * Math.cos(b), v - rr * Math.sin(b), Math.min(tailLong(n) * r, 1.8 * rr * Math.sin(Math.PI / n)));
}
function ringTail(x, y, r, a, way, n, count) {
  const rr = cornerRadius(n, r), c = Math.cos(a), s = Math.sin(a);
  return bar(x, y, r, rr * c, rr * s, way * s, -way * c, Math.min(tailLong(n) * r, 1.8 * rr * Math.sin(Math.PI / count)));
}
/** A bar that goes `long` px on from the place (u, v) of the core's edge, seen from its middle (x, y), in the direction (dx, dy). Its body hangs on the core's side of its line. */
function bar(x, y, r, u, v, dx, dy, long) {
  const l = Math.hypot(dx, dy), ex = dx / l, ey = dy / l, wide = (v * ex > u * ey ? -1 : 1) * TAIL_WIDE * r, inset = TAIL_INSET * r;
  const at = (along, off) => [x + u + along * ex - off * ey, y + v + along * ey + off * ex];
  return [at(-inset, 0), at(long, 0), at(long, wide), at(-inset, wide)];
}
/** The tail at the tip of a lens that lies along `a`: the side that comes to the tip clockwise goes on past it, on the circle through both tips. */
function lensTail(x, y, r, a) {
  const tip = LENS_LONG * r, deep = (LENS_WIDE * r) / 2, R = (tip * tip + deep * deep) / (2 * deep), at = Math.asin(tip / R), from = at - (TAIL_INSET * r) / R, to = at + LENS_SWEEP, c = Math.cos(a), s = Math.sin(a), out = [], back = [];
  const on = (R1, t) => { const u = R1 * Math.sin(t), v = R - deep - R1 * Math.cos(t); return [x + c * u - s * v, y + s * u + c * v]; };
  for (let i = 0; i <= LENS_PARTS; i++) { const t = from + ((to - from) * i) / LENS_PARTS; out.push(on(R, t)); back.unshift(on(R - TAIL_WIDE * r, t)); }
  return out.concat(back);
}
/** A tail as convex pieces, for a painter that takes no others: one, or the two halves of a lens's. (The smear of a thing is a little darker at each seam: by its four straight parts such a tail was striped.) */
export function tailPieces(q) {
  const parts = q.length / 2 - 1, by = Math.ceil(parts / 2), last = q.length - 1;
  return Array.from({ length: parts / by }, (_, i) => [q[i * by], q[(i + 1) * by], q[last - (i + 1) * by], q[last - i * by]]);
}

/** The badge of the order n at a mark's radius r: { label, r (its ring's radius, px), pen (how wide that is), font }. */
export function badgeOf(n, r) {
  const label = String(Math.round(n)), br = Math.max(r * 1.85, label.length >= 2 ? 7.8 : 6.4), fontPx = Math.max(7.2, br * (label.length >= 2 ? 0.92 : 1.15));
  return { label, r: br, pen: Math.max(1.15, r * 0.28), font: `600 ${fontPx.toFixed(1)}px system-ui, -apple-system, sans-serif` };
}
/** How far above its point a feature's name stands, px, its pill 18 high (copy-labels.js): clear of the mark there, of the order n and the radius r. r 0: none is drawn. */
export const nameAbove = (n, r) => (r > 0 ? 11 + (isRingOrder(n) && r >= MARK_BADGE_R ? badgeOf(n, r).r : 1.25 * r) + 0.5 * markPen(r) : 14);
/**
 * Draw a clean ring + crisp integer badge ('13', '30', ...) for orders n >= MARK_RING_MIN at readable radius
 * (r >= MARK_BADGE_R). Returns true if the badge was drawn, or false when n < 10 or r < MARK_BADGE_R (the caller
 * draws the plain ring via markShape when small).
 */
export function markBadge(ctx, n, x, y, r, ink, bg = null) {
  if (!isRingOrder(n) || !(r >= MARK_BADGE_R)) return false;
  const { label, r: br, pen, font } = badgeOf(n, r);
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, br, 0, TAU);
  if (bg) { ctx.fillStyle = bg; ctx.fill(); }
  ctx.strokeStyle = ink;
  ctx.lineWidth = pen;
  ctx.stroke();
  ctx.fillStyle = ink;
  ctx.font = font;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, x, y + 0.45);
  ctx.restore();
  return true;
}

/**
 * Which way the mark at one copy of a point is turned on the screen (radians, y down).
 *   hyp   the Poincare disc (true) or the plane
 *   T     the copy's frame (pattern.js scene: it carries the point's own pair of pants there)
 *   C     the point's own frame in that pair of pants (framesOf), or null: T's own heading
 *   p     where the copy is (a point of the hyperboloid, or of the plane)
 * The heading is the first column of T C, a tangent vector at p. The disc keeps angles, so its picture there is
 * that vector pushed through the disc's map (x, y) = (p0, p1) / (1 + p2).
 */
export function markAngle(hyp, T, C, p) {
  const c0 = C ? C[0] : 1, c3 = C ? C[3] : 0, c6 = C ? C[6] : 0;
  const v0 = T[0] * c0 + T[1] * c3 + T[2] * c6, v1 = T[3] * c0 + T[4] * c3 + T[5] * c6;
  if (!hyp) return Math.atan2(-v1, v0);
  const v2 = T[6] * c0 + T[7] * c3 + T[8] * c6, w = 1 + p[2];
  return Math.atan2(-(v1 * w - p[1] * v2), v0 * w - p[0] * v2);
}

/** A point's own frame in its pair of pants, by which its mark is turned (`frames`: commas.js framesOf); null for a corner, which its copy's frame turns. */
const ownFrame = (c, frames) => (c.corner ? null : frames && frames[c.f]);
/** How far the mark of the cone or corner `c` is turned on the screen: in the hyperbolic plane (hyp), seen in the chart G, or in the plane. */
export function markTurn(c, frames, hyp, chart, uhpAngle, G) {
  const C = ownFrame(c, frames);
  return hyp ? markAngleChart(chart, uhpAngle, c.T, C, c.p, !!(G && G.upright), G && G.deep) : markAngle(false, c.T, C, c.p);
}
/** The heading of that mark as a direction of the plane, into `out`. */
export function markHeading(c, frames, out) {
  const T = c.T, C = ownFrame(c, frames), c0 = C ? C[0] : 1, c3 = C ? C[3] : 0;
  out[0] = T[0] * c0 + T[1] * c3;
  out[1] = T[3] * c0 + T[4] * c3;
  return out;
}

/**
 * The same shape as an SVG path, about (0, 0), for a mark that stands in a line of text or beside a name (the
 * figure's tips), as it is printed in a table of symbols: a lens lying on its side, a triangle or a pentagon with a
 * corner up, a square or a hexagon standing on a side, or a crisp ring for orders >= 10.
 */
export function markPath(n, r) {
  const f = (v) => String(Math.round(v * 100) / 100);
  if (n === 2) { const a1 = LENS_LONG * r, w = LENS_WIDE * r; return `M${f(a1)} 0Q0 ${f(w)} ${f(-a1)} 0Q0 ${f(-w)} ${f(a1)} 0Z`; }
  if (n >= MARK_RING_MIN) {
    const ro = cornerRadius(n, r), ri = ro * 0.56;
    const roS = f(ro), riS = f(ri), nroS = f(-ro), nriS = f(-ri);
    return `M${roS} 0A${roS} ${roS} 0 1 0 ${nroS} 0A${roS} ${roS} 0 1 0 ${roS} 0ZM${riS} 0A${riS} ${riS} 0 1 1 ${nriS} 0A${riS} ${riS} 0 1 1 ${riS} 0Z`;
  }
  const rr = cornerRadius(n, r), pts = [];
  const a0 = -Math.PI / 2 + (n % 2 ? 0 : Math.PI / n);
  for (let k = 0; k < n; k++) { const a = a0 + (TAU * k) / n; pts.push(f(rr * Math.cos(a)) + ' ' + f(rr * Math.sin(a))); }
  return 'M' + pts.join('L') + 'Z';
}
/** And the tails that make it the screw n over m (turnTails), a path of their own: '' where it has none. */
export function tailsPath(n, m, r) {
  const at = n === 2 ? 0 : -Math.PI / 2 + (n % 2 ? 0 : Math.PI / n), f = (v) => Math.round(v * 100) / 100;
  return turnTails(n, m, 0, 0, r, at).map((q) => `M${q.map(([x, y]) => `${f(x)} ${f(y)}`).join('L')}Z`).join('');
}

// Mirror-line RGBA inks shared by 2D canvas and WebGL renderers (night/day and over-fluid variants). A gray by night, at his word of Sat 5 Dec 2026, 12:12, of the white lines that they were: "they're a little too bright … should be more subdued gray type". It stayed so when they became twice as wide.
export const MIRROR_INK = {
  night: [150, 160, 168, 0.62],
  // (as light as this it stands out from the Quotient's deep tiles too, whose dark edge it covers since it is so wide: in the lighter gray of until then, 70 84 104, the mirrors of ∗642 were fainter by day than before they were widened)
  day: [42, 53, 68, 0.8],
  nightFluid: [210, 222, 232, 0.44],
  dayFluid: [50, 64, 82, 0.4],
};
// Translation-generator RGBA inks (cool teal/cyan, distinct from neutral mirrors and warm dashed glides).
const TRANS_INK = {
  night: [128, 214, 210, 0.74],
  // (darker since the lines are so wide, as the mirrors': in 20 114 118 those of oo were all but lost by day on the Quotient's deep teal)
  day: [10, 84, 88, 0.8],
  nightFluid: [148, 228, 224, 0.68],
  dayFluid: [16, 102, 108, 0.66],
};
// The globe's glides', warmer than the mirrors: the lines are broken.
const GLIDE_INK = {
  night: [232, 200, 140, 0.68],
  day: [120, 76, 40, 0.62],
  nightFluid: [232, 200, 140, 0.46],
  dayFluid: [120, 76, 40, 0.42],
};
const inkIn = (table, dark, fluid) => table[(dark ? 'night' : 'day') + (fluid ? 'Fluid' : '')];
/** An ink as CSS (for the 2D canvas), and as four numbers from 0 to 1 (for WebGL). */
/** The ink of mirrors that are not drawn: under a print whose own borders they are (page-draw2-sphere.js). */
export const NO_INK = 'rgba(0,0,0,0)';
const cssInk = (c) => `rgba(${c[0]},${c[1]},${c[2]},${c[3]})`, glInk = (c) => [c[0] / 255, c[1] / 255, c[2] / 255, c[3]];
/** The mirrors' ink. fluid: over the Fluid or the Jets. */
export const mirrorInk = (dark, fluid = false) => cssInk(inkIn(MIRROR_INK, dark, fluid));
export const mirrorInk4 = (dark, fluid = false) => glInk(inkIn(MIRROR_INK, dark, fluid));
/** The slides' ink. */
export const transInk = (dark, fluid = false) => cssInk(inkIn(TRANS_INK, dark, fluid));
export const transInk4 = (dark, fluid = false) => glInk(inkIn(TRANS_INK, dark, fluid));
/** The glides' ink: the globe's, and the plane's where no fluid runs. */
export const glideInk = (dark, fluid = false) => cssInk(inkIn(GLIDE_INK, dark, fluid));
export const planeGlideInk = (dark) => (dark ? 'rgba(235,196,136,0.72)' : 'rgba(130,78,38,0.62)');
/** The ink of a crosscap's line in the hyperbolic plane, and of an arc's. */
export const crossInk = (dark) => (dark ? 'rgba(235,196,136,0.78)' : 'rgba(130,78,38,0.70)');
export const arcInk = (dark) => (dark ? 'rgba(190,206,214,0.48)' : 'rgba(60,76,92,0.42)');
/** How wide a mirror is drawn (px), and a line in dashes, `most` the picture's largest mark (markMost): finer over the Fluid. */
export const mirrorPen = (fluid, most) => (fluid ? 0.22 : 0.26) * most, dashPen = (fluid, most) => (fluid ? 0.22 : 0.25) * most;
/**
 * How wide a line of the group is at the most on a hyperbolic surface, the plane's unit: a tenth of the root of one copy's area, by which no more than a quarter of the plane is under the mirrors of a triangle however small its copies are; Infinity for a surface that has no area of its own (ff, f∗, f×).
 * So in the middle of a picture a line is as wide as its pen, and toward the rim it shrinks with all that is round it, as his note of Thu 17 Dec 2026, 12:06, has it: "as everything around it shrinks, the generator size should also shrink". (Until Mon 28 Dec it was as wide everywhere, and the outer tenth of ∗237 on a phone
 * a gray ring; twice as wide it would have been a fifth.) The card's painters ask it at every pixel, a canvas has line-steps.js.
 */
const LINE_ROOM = 0.1;
export function lineRoom(model) {
  const area = model && model.kind === 'H' && model.st ? areaOfState(model.st) : 0;
  return area > 1e-9 ? LINE_ROOM * Math.sqrt(area) : Infinity;
}
/**
 * The same on the flat plane, where its picture shrinks toward an edge (Riemann's sphere, the projective disc): as wide as the pen where a copy is as large as in the plane at zoom 1, `cssScale` px to the unit, and beyond it a share of the copy; over a fluid only from half that size on, for so fine a one
 * would soon be lost there.
 */
export const flatLineRoom = (pen, cssScale, over) => pen / (cssScale * (over ? 0.5 : 1));
/** … and of an arc between two features. */
export const arcPen = (most) => 0.21 * most;
/**
 * Where a crown's mirrors run up to a corner at infinity they crowd: each goes out as the px between two of them fall from `hi` to `lo`, if there is the room for that on the screen: more than `small` px about the corner's place on the rim.
 */
export const crowdedAt = (most) => ({ lo: 0.2 * most, hi: 0.64 * most, small: 0.57 * most });
/** The line round a point's mark. */
export const markRimInk = (dark) => (dark ? 'rgba(12,18,17,0.72)' : 'rgba(255,255,255,0.78)');
/** The yellow of what is lit, the generator of Time + Color with every copy of it, the dark line round that (tc-over.js), and a mirror's of its kind. The pane lays the marks of its points and its mirrors in it: gen-omit.js, filterMarksForOmit. */
export const LIT_INK = '#ffd640', LIT_RIM = 'rgba(0,0,0,0.6)', LIT_MIRROR = 'rgba(255,214,64,0.62)';
/** What a point's mark is laid in, and the line round it: one that is `lit`, or another, whose ink is the picture's. */
export const markInks = (lit, ink, dark) => (lit ? { ink: LIT_INK, rim: LIT_RIM } : { ink, rim: markRimInk(dark) });
/** The lines and the stretches of mirrors of a picture in two: { others, lit }, each { lines, segs }; or null where none is lit. */
export function litApart({ lines, segs }) {
  const its = [lines, segs].map((list) => (Array.isArray(list) ? list.filter((l) => l?.lit) : []));
  if (!its[0].length && !its[1].length) return null;
  const rest = (list) => (Array.isArray(list) ? list.filter((l) => !l?.lit) : list);
  return { others: { lines: rest(lines), segs: rest(segs) }, lit: { lines: its[0], segs: its[1] } };
}
/** The glow of what is chosen: under a line or a ribbon, and round a point's mark. */
export const glowInk = (dark) => (dark ? 'rgba(255,214,64,0.9)' : 'rgba(255,196,0,0.95)');
/** The same as it comes out over the bare ground, '#rrggbb': an ink that is whole. */
export const glowOver = (dark, ground) => { const [rgb, a] = dark ? [[255, 214, 64], 0.9] : [[255, 196, 0], 0.95], under = parseHexRgb(ground); return `rgb(${rgb.map((v, i) => Math.round(a * v + (1 - a) * 255 * under[i])).join()})`; };
export const markGlowInk = (dark) => (dark ? 'rgba(255,214,64,0.95)' : 'rgba(255,196,0,0.98)');
/** The plate under a name that stands in the picture. */
export const plateInk = (dark) => (dark ? 'rgba(23,34,32,0.86)' : 'rgba(255,255,255,0.88)');
/** The arc of a Cut that cannot be made; and what lies under the line of one that can, so that its colour reads on the print. */
export const refusedInk = (dark) => (dark ? '#f08a4b' : '#c2500a');
export const underCutInk = (dark) => (dark ? 'rgba(12,18,17,0.5)' : 'rgba(255,255,255,0.62)');
/** The tint of the plane beyond a frieze's open edges, fainter over a fluid. */
export const beyondInk = (dark, fluid = false) => (fluid
  ? (dark ? 'rgba(90,140,145,0.08)' : 'rgba(0,114,178,0.05)')
  : (dark ? 'rgba(90,140,145,0.11)' : 'rgba(0,114,178,0.065)'));
/** The corners of the plane beyond the open line l, `big` units each way: into `out` as eight numbers (px), the line's two ends first. */
export function beyondCorners(out, l, big, cx, cy, scaleE) {
  const tx = l.t[0], ty = l.t[1], nx = -ty, ny = tx;
  // Outward normal points away from strip center (0,0) in line's side or use sign of dot(p, n)
  const side = l.p[0] * nx + l.p[1] * ny >= 0 ? 1 : -1, ox = side * nx * big, oy = side * ny * big;
  out[0] = cx + scaleE * (l.p[0] - tx * big); out[1] = cy - scaleE * (l.p[1] - ty * big);
  out[2] = cx + scaleE * (l.p[0] + tx * big); out[3] = cy - scaleE * (l.p[1] + ty * big);
  out[4] = cx + scaleE * (l.p[0] + tx * big + ox); out[5] = cy - scaleE * (l.p[1] + ty * big + oy);
  out[6] = cx + scaleE * (l.p[0] - tx * big + ox); out[7] = cy - scaleE * (l.p[1] - ty * big + oy);
  return out;
}
/** The rim's ink, a disc's and a ball's; and the colour a globe has where the light falls on it. */
export const rimInk = (dark) => (dark ? '#5d6b68' : '#7d8a87');
export const globeLightInk = (dark) => (dark ? '#20302d' : '#fbfefd');
/** The theme's own colours, night and day: a picture's ground, its ink, and the dark edge of its figures and ribbons. */
const THEME = {
  night: Object.freeze({ ground: '#000000', ink: '#e8e8ee', edge: '#0c1211' }),
  day: Object.freeze({ ground: '#f3faf8', ink: '#22222a', edge: '#1d1d24' }),
};
export const themeOf = (dark) => (dark ? THEME.night : THEME.day);

// The fluid probe runs before the guide layer is composited. Estimate the
// contrast contributed by a fully covered stroke against black or white.
// Its integrated ink survives normal shutter spreading. Neither camera
// displacement nor the number of copies on screen is a contrast change.
export function generatorLineSample(kind, rgba, dark, linear, W, H, ax, ay, bx, by) {
  // Only sample a substantial visible run. Reject tiny tiles before clipping.
  if ((bx - ax) ** 2 + (by - ay) ** 2 < 24 ** 2) return null;
  const span = clipSegmentRect(ax, ay, bx, by, 0, 0, W, H);
  if (!span) return null;
  const px = Math.hypot(span[0][0] - span[1][0], span[0][1] - span[1][1]);
  if (!(px >= 24)) return null;
  const r = linear ? lightOut(rgba[0]) : rgba[0], g = linear ? lightOut(rgba[1]) : rgba[1], b = linear ? lightOut(rgba[2]) : rgba[2];
  const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return { kind, dark, px, ink: rgba[3] * (dark ? luma : 1 - luma) };
}

/** Default screen size (CSS px) and minimum curve length (CSS px) for directional generator arrowheads. */
export const ARROW_SIZE = 7.2;
export const ARROW_MIN_LEN = 14;

/**
 * Append a crisp filled directional dart arrowhead at screen position (x, y) pointing along unit vector (ux, uy).
 * Proportions match the GLSL arrowhead SDF in CONE_FS (`n = -1`). `one`: of thousands in one path. Its last side is drawn and
 * the outline not closed: closePath() takes as long as the path has points by then, in Chrome.
 */
export function arrowHeadPath(path, x, y, ux, uy, size = ARROW_SIZE, one = false) {
  const tip = 0.58 * size, back = -0.46 * size, notch = -0.20 * size, halfW = 0.44 * size;
  const nx = -uy, ny = ux;
  path.moveTo(x + tip * ux, y + tip * uy);
  path.lineTo(x + back * ux + halfW * nx, y + back * uy + halfW * ny);
  path.lineTo(x + notch * ux, y + notch * uy);
  path.lineTo(x + back * ux - halfW * nx, y + back * uy - halfW * ny);
  if (one) path.lineTo(x + tip * ux, y + tip * uy); else path.closePath();
}

/** The same as its two halves, each a row of points: one that has no notch. */
export function arrowHeadHalves(x, y, ux, uy, size) {
  const at = (along, aside) => [x + size * (along * ux - aside * uy), y + size * (along * uy + aside * ux)];
  return [0.44, -0.44].map((aside) => [at(0.58, 0), at(-0.46, aside), at(-0.20, 0)]);
}

/** An arrowhead at each place of `list`, [{ x, y, ux, uy, size }]. */
export function arrowHeadsPath(path, list) {
  for (let i = 0; i < list.length; i++) {
    const a = list[i];
    arrowHeadPath(path, a.x, a.y, a.ux, a.uy, a.size);
  }
}

/**
 * Compute evenly spaced directional arrowhead placements `[{ x, y, ux, uy, ang, seg, t }]` along a screen polyline
 * `pts = [[x, y], ...]`, respecting `forward` orientation and `minLen` / `spacing` / `edgeMargin` in CSS px. `seg`, `t`: a part t of the way from the point pts[seg] to the next.
 */
export function polylineArrowPlacements(pts, { spacing = 78, minLen = ARROW_MIN_LEN, edgeMargin = 14, forward = true, midOnly = false } = {}) {
  if (!pts || pts.length < 2) return [];
  const cum = new Float64Array(pts.length);
  for (let i = 1; i < pts.length; i++) {
    cum[i] = cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  }
  const total = cum[pts.length - 1];
  if (!(total >= minLen)) return [];
  const targets = [];
  if (midOnly || total < Math.max(spacing * 1.35, 2 * edgeMargin + 12)) {
    targets.push(0.5 * total);
  } else {
    const usable = total - 2 * edgeMargin;
    const count = Math.max(2, Math.floor(usable / spacing) + 1);
    const step = usable / (count - 1);
    for (let k = 0; k < count; k++) targets.push(edgeMargin + k * step);
  }
  const dirSign = forward ? 1 : -1;
  const out = [];
  let seg = 0;
  for (const s of targets) {
    while (seg + 1 < cum.length - 1 && cum[seg + 1] < s) seg++;
    const s0 = cum[seg], s1 = cum[seg + 1], dl = s1 - s0;
    if (!(dl > 1e-6)) continue;
    const t = Math.max(0, Math.min(1, (s - s0) / dl));
    const ax = pts[seg][0], ay = pts[seg][1], bx = pts[seg + 1][0], by = pts[seg + 1][1];
    const ux = dirSign * ((bx - ax) / dl), uy = dirSign * ((by - ay) / dl);
    out.push({ x: ax + t * (bx - ax), y: ay + t * (by - ay), ux, uy, ang: Math.atan2(uy, ux), seg, t });
  }
  return out;
}

/** Append arrowheads along a screen polyline `pts` into `path`. Returns number of arrowheads placed. */
export function traceArrowHeadsOnPolyline(path, pts, opts = {}) {
  const size = opts.size !== undefined ? opts.size : ARROW_SIZE;
  const sizeAt = typeof opts.sizeAt === 'function' ? opts.sizeAt : null;
  const list = polylineArrowPlacements(pts, opts);
  let count = 0;
  for (let i = 0; i < list.length; i++) {
    const p = list[i], sz = sizeAt ? sizeAt(p.x, p.y) : size;
    if (!(sz > 0)) continue;
    arrowHeadPath(path, p.x, p.y, p.ux, p.uy, sz);
    count++;
  }
  return count;
}

/**
 * Compact horocyclic arc parameters for a cusp dot at screen `(x, y)` with inward normal `(ix, iy)` and
 * standard horocycle screen radius `rad`, `most` the picture's largest mark. Returns null if the cusp is too small to draw an arc cleanly.
 */
export function cuspArcParams(x, y, ix, iy, rad, most, cw = false) {
  if (!(rad >= 5)) return null;
  const hR = Math.max(1.1 * most, Math.min(2.7 * most, 0.84 * rad));
  const cx = x + hR * ix, cy = y + hR * iy;
  const base = Math.atan2(-iy, -ix), span = 0.78;
  const a0 = base - span, a1 = base + span;
  const tipAng = cw ? a0 : a1;
  // Screen y is down, so angle increasing is clockwise? Let's keep tangent exact: d/da (cos a, sin a) = (-sin a, cos a).
  const tx = (cw ? 1 : -1) * Math.sin(tipAng), ty = (cw ? -1 : 1) * Math.cos(tipAng);
  return {
    cx, cy, hR, a0, a1, anticlockwise: cw,
    tipX: cx + hR * Math.cos(tipAng), tipY: cy + hR * Math.sin(tipAng),
    ux: tx, uy: ty, tipAng: Math.atan2(ty, tx),
  };
}

/** How large the arrowhead of a cusp's turn is, as a part of the picture's largest mark. */
export const CUSP_ARROW = 1.04;
/** So large (px, projectIdeal's rad) a cusp's horocycle is on the screen at the least for the cusp to have its mark, and how high its ideal point then stands at the most, where the chart tells that by the height alone. */
export const CUSP_LEAST = 4;
export function cuspsSeenTo(G) {
  let lo = 1, hi = 1e9;
  for (let i = 0; i < 40; i++) { const z = Math.sqrt(lo * hi); if (projectIdeal(G, [z, 0, z]).rad < CUSP_LEAST) hi = z; else lo = z; }
  return hi;
}
/** The radius (px) of a cusp's dot; rad: its horocycle's own on the screen (projectIdeal, chart.js); most: the picture's largest mark. */
export const cuspDot = (rad, most) => Math.max(0.26 * most, Math.min(0.72 * most, 0.3 * rad));
/**
 * How strong its two parts are by that size, the dot and the arc with its arrow: they come in from nothing as a zoom or a hand brings a cusp nearer. By the rim there are cusps by the hundred, and with each part there at one stroke the
 * rim of ∗23∞ had a string of white dots, and under a zoom of a hundredth one or another went on or off in every picture.
 */
export const cuspDotIn = (rad) => smoothstep(CUSP_LEAST, 8, rad), cuspArrowIn = (rad) => smoothstep(10, 18, rad);
/** The way from a cusp's place on the rim (pt: chart.js projectIdeal) into the picture, whose middle is (cx, cy): into `out`. */
export function cuspInward(G, pt, cx, cy, out) {
  let ix = 0, iy = -1;
  if (pt.inward) [ix, iy] = pt.inward;
  else if (G.chartId === BAND_ID) {
    if (G.upright) { ix = pt.up; iy = 0; }
    else iy = pt.up;
  } else if (G.chartId !== UHP_ID) {
    const dx = cx - pt.x, dy = cy - pt.y, d = Math.hypot(dx, dy);
    if (d > 1e-3) { ix = dx / d; iy = dy / d; }
  }
  out[0] = ix; out[1] = iy;
  return out;
}
/**
 * How far in from its place the mark of radius r stands, (ix, iy) the way into the picture, where the rim is the pane's own edge, as the half-plane's foot is and both edges of the band: so far that it is whole. (Until Mon 28 Dec 2026 half of it lay beyond the
 * pane, whoever laid it.) As a zoom takes the rim off that edge, to either side, it is less by as much.
 */
export function cuspStandsIn(G, pt, ix, iy, r) {
  if (G.deep || !straightRim(G.chart)) return 0;
  const room = iy < 0 ? G.H - pt.y : iy > 0 ? pt.y : ix > 0 ? pt.x : G.W - pt.x;
  return Math.max(0, r - Math.abs(room));
}

/** Append a compact cusp-rotation horocyclic arc + directional arrowhead into `arcPath` and `headPath`. */
export function traceCuspArrow(arcPath, headPath, x, y, ix, iy, rad, { most = MARK_MAX, size = CUSP_ARROW * most, cw = false } = {}) {
  const p = cuspArcParams(x, y, ix, iy, rad, most, cw);
  if (!p) return false;
  if (cw) {
    arcPath.moveTo(p.cx + p.hR * Math.cos(p.a1), p.cy + p.hR * Math.sin(p.a1));
    arcPath.arc(p.cx, p.cy, p.hR, p.a1, p.a0, true);
  } else {
    arcPath.moveTo(p.cx + p.hR * Math.cos(p.a0), p.cy + p.hR * Math.sin(p.a0));
    arcPath.arc(p.cx, p.cy, p.hR, p.a0, p.a1, false);
  }
  arrowHeadPath(headPath, p.tipX, p.tipY, p.ux, p.uy, size);
  return true;
}

/**
 * Liang-Barsky clip of directed segment `(ax, ay) -> (bx, by)` against axis-aligned rectangle `[x0, y0, x1, y1]`.
 * Returns `[[cx0, cy0], [cx1, cy1]]` or `null` if outside.
 */
export function clipSegmentRect(ax, ay, bx, by, x0, y0, x1, y1) {
  const dx = bx - ax, dy = by - ay;
  let t0 = 0, t1 = 1;
  const checks = [[-dx, ax - x0], [dx, x1 - ax], [-dy, ay - y0], [dy, y1 - ay]];
  for (let i = 0; i < 4; i++) {
    const p = checks[i][0], q = checks[i][1];
    if (Math.abs(p) < 1e-12) { if (q < 0) return null; }
    else {
      const r = q / p;
      if (p < 0) { if (r > t1) return null; if (r > t0) t0 = r; }
      else { if (r < t0) return null; if (r < t1) t1 = r; }
    }
  }
  return [[ax + t0 * dx, ay + t0 * dy], [ax + t1 * dx, ay + t1 * dy]];
}

/** The window `W` x `H` as a circle round its middle, with room to spare: its radius. */
const windowReach = (W, H) => 0.65 * Math.hypot(W, H) + 32;
/**
 * How far round a circle of radius `r`, whose middle is `D` from the window's, the window sees (an angle to either
 * side of the way to it); `Rv` the window's own circle. -1: nothing of it, Infinity: all of it.
 */
function circleReach(D, r, Rv) {
  if (Math.abs(D - r) > Rv) return -1;
  const c = (D * D + r * r - Rv * Rv) / (2 * Math.max(1e-9, D * r));
  return c > -1 ? Math.acos(Math.max(-1, Math.min(1, c))) : Infinity;
}

/**
 * Sample visible directed screen runs `[[[x, y], ...], ...]` along a hyperbolic geodesic `n` (MDOT normal)
 * oriented by `orient` (+1/-1) in Disc, UHP, or Klein chart coordinates.
 */
export function hypLineScreenRuns(G, W, H, cx, cy, Rpx, isUhp, isKlein, n, orient = 1) {
  let n0 = n[0], n1 = n[1], n2 = n[2];
  const nn = n0 * n0 + n1 * n1 - n2 * n2;
  if (!(nn > 1e-12)) return [];
  if (Math.abs(nn - 1) > 1e-9) { const k = 1 / Math.sqrt(nn); n0 *= k; n1 *= k; n2 *= k; }
  const sgn = orient < 0 ? -1 : 1;
  const d2 = 1 + n2 * n2;
  const splitRuns = (pts) => {
    const runs = [];
    let cur = null;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      const inB = p[0] >= -24 && p[0] <= W + 24 && p[1] >= -24 && p[1] <= H + 24;
      if (inB) {
        if (!cur) cur = [];
        cur.push(p);
      } else if (cur) {
        if (cur.length >= 2) runs.push(cur);
        cur = null;
      }
    }
    if (cur && cur.length >= 2) runs.push(cur);
    return runs;
  };
  if (G && G.deep) {
    // (as many places as the line needs, and no two of them that show farther apart than 14 px: where it is all but straight there are two in a picture, and no run between them)
    const pts = [];
    for (const [x, y] of deepLine(G.deep, W, H, [n0, n1, n2], deepSight(G.deep, W, H))) {
      const [x0, y0] = pts.at(-1) || [x, y], N = Math.max(1, Math.min(400, Math.ceil(Math.hypot(x - x0, y - y0) / 14)));
      for (let i = 1; i <= N; i++) pts.push([x0 + ((x - x0) * i) / N, y0 + ((y - y0) * i) / N]);
    }
    if (sgn < 0) pts.reverse();
    return splitRuns(pts);
  }
  if (G && G.chartId === BAND_ID) {
    if (!bandLineScale(G, [n0, n1, n2], 24)) return [];
    const pts = bandCurve(G, [n0, n1, n2], 0, 24);
    if (sgn < 0) pts.reverse();
    return splitRuns(pts);
  }
  if (G && G.chartId === RADIAL_ID) {
    // (a radial view: the line through its points, the way the disc's arc goes for the same `orient`)
    if (!radialLineSeen(G, [n0, n1, n2])) return [];
    const pts = radialCurve(G, [n0, n1, n2], 0, 0.5);
    if (sgn > 0) pts.reverse();
    return splitRuns(pts);
  }
  if (isUhp) {
    const nx = G.cosA * n0 - G.sinA * n1, ny = G.sinA * n0 + G.cosA * n1, nz = n2;
    const a = nz - ny, b = nz + ny;
    if (Math.abs(a) < 1e-3) {
      if (Math.abs(nx) < 1e-6) return [];
      const vTop = (G.y0 + 12) / G.S, N = 16, pts = [];
      const up = sgn * nx < 0;
      const lineX = (v) => G.cx + G.S * ((b + a * v * v) / (nx + (nx >= 0 ? 1 : -1) * Math.sqrt(Math.max(0, 1 - a * a * v * v))));
      for (let i = 0; i <= N; i++) {
        const v = up ? (vTop * i) / N : (vTop * (N - i)) / N;
        pts.push([lineX(v), G.y0 - G.S * v]);
      }
      return splitRuns(pts);
    }
    const sx = G.cx + G.S * (nx / a), rPx = G.S / Math.abs(a);
    if (sx + rPx < -12 || sx - rPx > W + 12 || rPx < 8) return [];
    const lr = sgn * a < 0; // true => left-to-right (th: PI -> 0), false => right-to-left (0 -> PI)
    let tMin = 0, tMax = Math.PI;
    if (rPx > Math.max(W, H)) {
      const dx = W * 0.5 - sx, dy = G.y0 - H * 0.5, sp = circleReach(Math.hypot(dx, dy), rPx, windowReach(W, H));
      if (sp < 0) return [];
      const thScreen = Math.atan2(dy, dx);   // (on screen x = sx + r cos(th), y = G.y0 - r sin(th))
      tMin = Math.max(0, thScreen - sp);
      tMax = Math.min(Math.PI, thScreen + sp);
      if (!(tMax > tMin)) return [];
    }
    const N = Math.max(6, Math.min(72, Math.ceil((rPx * (tMax - tMin)) / 14)));
    const pts = [];
    for (let i = 0; i <= N; i++) {
      const th = lr ? (tMax - ((tMax - tMin) * i) / N) : (tMin + ((tMax - tMin) * i) / N);
      pts.push([sx + rPx * Math.cos(th), G.y0 - rPx * Math.sin(th)]);
    }
    return splitRuns(pts);
  }
  const ax = cx + (Rpx * (n2 * n0 - sgn * n1)) / d2, ay = cy - (Rpx * (n2 * n1 + sgn * n0)) / d2;
  const bx = cx + (Rpx * (n2 * n0 + sgn * n1)) / d2, by = cy - (Rpx * (n2 * n1 - sgn * n0)) / d2;
  if (isKlein || Math.abs(n2) < 1e-4) {
    const seg = clipSegmentRect(ax, ay, bx, by, -16, -16, W + 16, H + 16);
    return seg ? [seg] : [];
  }
  const ox = cx + (Rpx * n0) / n2, oy = cy - (Rpx * n1) / n2, r = Rpx / Math.abs(n2);
  const angA = Math.atan2(ay - oy, ax - ox), angB = Math.atan2(by - oy, bx - ox);
  const dAng = wrapPi(angB - angA);
  if (r * Math.abs(dAng) < 14) return [];
  let u0 = 0, u1 = 1;
  if (r * Math.abs(dAng) > 600) {
    const dx = W * 0.5 - ox, dy = H * 0.5 - oy, sp = circleReach(Math.hypot(dx, dy), r, windowReach(W, H));
    if (sp < 0) return [];
    const thScreen = Math.atan2(dy, dx), midA = angA + 0.5 * dAng;
    const rel = wrapPi(thScreen - midA);
    const aStart = 0.5 + (rel - sp) / dAng, aEnd = 0.5 + (rel + sp) / dAng;
    u0 = Math.max(0, Math.min(aStart, aEnd));
    u1 = Math.min(1, Math.max(aStart, aEnd));
    if (!(u1 > u0)) return [];
  }
  const arcLen = r * Math.abs(dAng) * (u1 - u0);
  const N = Math.max(6, Math.min(72, Math.ceil(arcLen / 14)));
  const pts = [];
  for (let i = 0; i <= N; i++) {
    const th = angA + (u0 + ((u1 - u0) * i) / N) * dAng;
    pts.push([ox + r * Math.cos(th), oy + r * Math.sin(th)]);
  }
  return splitRuns(pts);
}

// ---- Surface-anchored generator dashes (hyperbolic charts + Euclidean plane) ----

const SC_ANCHOR_CACHE = new WeakMap();
const HYP_DASH_CACHE = new Map();
const HYP_ARROW_CACHE = new Map();
const EUCLID_DASH_CACHE = new Map();
const EUCLID_ARROW_CACHE = new Map();

/** Bucket base hyperbolic CSS-px scale so dash spacing stays identical across Play, pan, zoom, and minor resizes. */
export function hypDashBucket(rpxBase) {
  const base = Math.max(10, Number.isFinite(rpxBase) && rpxBase > 0 ? rpxBase : 200);
  return Math.max(80, Math.round(base / 24) * 24);
}

/** Zoom-1 CSS px per hyperbolic unit at the chart origin for chart geometry G. */
export function hypBasePx(G) {
  if (!G) return 200;
  if (G.chartId === UHP_ID || G.chartId === BAND_ID) return G.SBase || G.S || 200;
  if (G.chartId === KLEIN_ID) return G.RpxBase || G.Rpx || 200;
  if (G.chartId === RADIAL_ID) return ((G.RpxBase || G.Rpx || 200) * (G.originScale || 0)) / Math.max(1e-9, G.Rpx || 1) || 200;
  return 0.5 * (G.RpxBase || G.Rpx || 200);
}

/** `target`, or the nearest to it that goes a whole number of times into the step of the tiles (0: there is none). */
const fitPeriod = (stepL, target) => (stepL > 1e-6 ? stepL / Math.max(1, Math.round(stepL / target)) : target);

/** How long a dash and its gap are together, as a part of the picture's largest mark: of a glide or a crosscap's line, and of an arc. */
export const DASH_LAP = 2.4;
const ARC_LAP = 1.6;
/**
 * Intrinsic hyperbolic arc-length dash specification for a cross/glide or orthogeodesic arc line, `most` the picture's largest mark.
 * When stepL > 0, fits an integer number of periods inside the tile step stepL so every copy shares phase.
 */
export function hypDashSpec(basePx, stepL = 0, isArc = false, most = MARK_MAX) {
  const bucket = hypDashBucket(basePx);
  const qStep = stepL > 1e-6 ? Math.round(stepL * 1e6) : 0;
  const key = `${bucket}|${qStep}|${isArc ? 1 : 0}|${most}`;
  const cached = HYP_DASH_CACHE.get(key);
  if (cached) return cached;
  const duty = isArc ? 3 / 8 : 7 / 12;
  const periodH = fitPeriod(stepL, ((isArc ? ARC_LAP : DASH_LAP) * most) / bucket);
  const spec = { bucket, periodH, dashH: periodH * duty, duty, stepL: stepL > 1e-6 ? stepL : 0 };
  HYP_DASH_CACHE.set(key, spec);
  return spec;
}

/** Bucket zoom-1 Euclidean CSS-px scale so plane dash periods stay fixed across pan, play, and zoom. */
export function euclidDashBucket(scaleEBase) {
  const base = Math.max(10, Number.isFinite(scaleEBase) && scaleEBase > 0 ? scaleEBase : 100);
  return Math.max(48, Math.round(base / 16) * 16);
}

/** Intrinsic world-unit dash specification for Euclidean glide/crosscap lines, `most` the picture's largest mark. */
export function euclidDashSpec(scaleEBase, isArc = false, most = MARK_MAX) {
  const bucket = euclidDashBucket(scaleEBase);
  const key = `${bucket}|${isArc ? 1 : 0}|${most}`;
  const cached = EUCLID_DASH_CACHE.get(key);
  if (cached) return cached;
  const duty = isArc ? 3 / 8 : 7 / 12;
  const periodE = ((isArc ? ARC_LAP : DASH_LAP) * most) / bucket;
  const spec = { bucket, periodE, dashE: periodE * duty, duty };
  EUCLID_DASH_CACHE.set(key, spec);
  return spec;
}

/** Signed world coordinate of world point (x, y) projected onto unit axis t relative to surface origin view[2,5]. */
export function euclidLineCoord(view, l, x, y) {
  const vx = view ? view[2] : 0, vy = view ? view[5] : 0;
  const tx = l.t[0], ty = l.t[1];
  const tl = Math.hypot(tx, ty) || 1;
  return ((x - vx) * tx + (y - vy) * ty) / tl;
}

/** Intrinsic hyperbolic arc-length arrow spacing, fitted to integer periods along stepL so copies share phase. */
export function hypArrowSpec(basePx, stepL = 0, spacingPx = 85) {
  const bucket = hypDashBucket(basePx);
  const qStep = stepL > 1e-6 ? Math.round(stepL * 1e6) : 0;
  const qSp = Math.round(spacingPx);
  const key = `${bucket}|${qStep}|${qSp}`;
  const cached = HYP_ARROW_CACHE.get(key);
  if (cached) return cached;
  const spec = { bucket, periodH: fitPeriod(stepL, qSp / bucket), stepL: stepL > 1e-6 ? stepL : 0 };
  HYP_ARROW_CACHE.set(key, spec);
  return spec;
}

/** Intrinsic world-unit arrow spacing for Euclidean lines across pan, play, and zoom. */
export function euclidArrowSpec(scaleEBase, spacingPx = 85) {
  const bucket = euclidDashBucket(scaleEBase);
  const qSp = Math.round(spacingPx);
  const key = `${bucket}|${qSp}`;
  const cached = EUCLID_ARROW_CACHE.get(key);
  if (cached) return cached;
  const spec = { bucket, periodE: qSp / bucket };
  EUCLID_ARROW_CACHE.set(key, spec);
  return spec;
}

/** Dyadic trailing-zero rank of integer k so zooming out thins arrows smoothly in place without sliding. */
function dyadicLevel(k) {
  if (k === 0) return 30;
  let n = Math.abs(k | 0), r = 0;
  while ((n & 1) === 0 && r < 30) { n >>= 1; r++; }
  return r;
}

/** The least room between two arrows of a line, px. */
const ARROW_GAP = 32;
/** Smooth scale factor in [0, 1] for arrow k when its spacing shrinks below ARROW_GAP. */
function arrowCrowdFade(k, periodPx) {
  const eff = periodPx * Math.pow(2, Math.min(20, dyadicLevel(k)));
  return smooth((eff - ARROW_GAP * 0.75) / (0.5 * ARROW_GAP));
}
/** Arrow k's size (px) where it stands at (x, y), its neighbours periodPx away; 0 where it is too small to be seen. */
function arrowSizeAt(opts, k, periodPx, x, y) {
  const crowd = arrowCrowdFade(opts?.alike ? 1 : k, periodPx);
  if (!(crowd > 0.02)) return 0;
  const size = (typeof opts?.sizeAt === 'function' ? opts.sizeAt(x, y) : opts?.size ?? ARROW_MOST * MARK_MAX) * crowd;
  return size > 0.2 ? size : 0;
}
/** Of `count` arrows, every how many-th is tried: a power of two, so that no more than `most` are. */
export const arrowStep = (count, most) => (count > most ? 1 << Math.ceil(Math.log2(count / most)) : 1);

/** Surface coordinates for the dashes and arrows. The scene moves each origin along with its own line. */
export function getHypLineAnchors(sc, model) {
  if (!sc || (!sc.lines?.length && !sc.funnels?.length)) return null;
  if (SC_ANCHOR_CACHE.has(sc)) return SC_ANCHOR_CACHE.get(sc);
  let hasAnchored = false;
  for (let i = 0; i < (sc.lines?.length || 0); i++) {
    const l = sc.lines[i];
    if (l && (l.cross || l.arc || l.trans)) { hasAnchored = true; break; }
  }
  if (!hasAnchored && sc.funnels?.length) hasAnchored = true;
  if (!hasAnchored || !model || model.kind !== 'H' || !model.st) {
    SC_ANCHOR_CACHE.set(sc, null);
    return null;
  }
  const st = model.st, out = new Map();
  if (st.elementary) {
    const L = st.cuts?.[1]?.len || 0;
    const stepL = L > 0 ? 0.5 * L : 0;
    const V = st.view;
    const q = V ? unitPt([V[2], V[5], V[8]]) : [0, 0, 1];
    for (const l of sc.lines || []) if (l && (l.cross || l.arc || l.trans)) out.set(l, { q, stepL });
    for (const fn of sc.funnels || []) if (fn) out.set(fn, { q, stepL });
    SC_ANCHOR_CACHE.set(sc, out);
    return out;
  }
  for (const list of [sc.lines || [], sc.funnels || []]) for (const l of list) if (l?.dashOrigin) out.set(l, { q: unitPt(l.dashOrigin), stepL: dashStep(st, l) });
  SC_ANCHOR_CACHE.set(sc, out);
  return out;
}

/** The step of the tiles along a line, or along a funnel's cuff: the origins that two copies have for its dashes lie a whole number of them apart. */
function dashStep(st, l) {
  const len = l.loopLen || st.cuts?.[l.c]?.len || 0;
  return len > 0 ? len * (l.arc ? 0.25 : 0.5) : 0;
}
/**
 * The origin of the dashes of l, told from another copy than before, by which its arrows keep the numbers that they had from the
 * origin `was`: where they stand close they fade by how often their number can be halved (arrowCrowdFade; past two times
 * none is large enough to be drawn), and one that was odd and is even now would come and go.
 */
export function keptDashOrigin(st, l, was) {
  const step = dashStep(st, l), s = hypLinePhase(l.n, l.dashOrigin, 0).s0, k = step > 0 ? Math.round((hypLinePhase(l.n, was, 0).s0 - s) / step) & 3 : 0;
  if (k === 0) return l.dashOrigin;
  const [n0, n1, n2] = l.n, w = Math.hypot(n0, n1);
  return geodesicPoint([(n2 * n0) / w, (n2 * n1) / w, w], [n1 / w, -n0 / w, 0], s + (k === 3 ? -1 : k) * step);
}

/**
 * Signed intrinsic arc-length position `s0` of anchor `q` along geodesic `rawN` and wrapped dash phase in `[0, periodH)`.
 */
export function hypLinePhase(rawN, q, periodH) {
  let n0 = rawN[0], n1 = rawN[1];
  const n2 = rawN[2], nn = Math.sqrt(Math.max(1e-18, n0 * n0 + n1 * n1 - n2 * n2));
  n0 /= nn; n1 /= nn;
  const w = Math.hypot(n0, n1);
  if (!(w > 1e-9) || !q) return { s0: 0, phaseH: 0 };
  const s0 = Math.asinh((n1 * q[0] - n0 * q[1]) / w);
  if (!(periodH > 0)) return { s0, phaseH: 0 };
  const phaseH = ((-s0 % periodH) + periodH) % periodH;
  return { s0, phaseH };
}

/** The point `p(s) = cosh(s)*p0 + sinh(s)*v0` of a hyperbolic geodesic. */
function geodesicPoint(p0, v0, s) {
  const ch = Math.cosh(s), sh = Math.sinh(s);
  return [ch * p0[0] + sh * v0[0], ch * p0[1] + sh * v0[1], ch * p0[2] + sh * v0[2]];
}

/**
 * The hyperbolic geodesic `rawN` where it shows, for any hyperbolic chart (`disc`, `uhp`, `klein`, `band`, `equi`,
 * `log`, `area`, `soft`, `geodesic`): { p0, v0, sMin, sMax }, its points `geodesicPoint(p0, v0, s)` for s in [sMin, sMax];
 * null where nothing of it does.
 */
function hypLineSeen(G, flags, rawN) {
  let n0 = rawN[0], n1 = rawN[1], n2 = rawN[2];
  const nn = Math.sqrt(n0 * n0 + n1 * n1 - n2 * n2);
  if (!(nn > 1e-9)) return null;
  n0 /= nn; n1 /= nn; n2 /= nn;
  const onRing = !!G && isRingGeom(G);
  if (onRing) [n0, n1, n2] = onWaist([n0, n1, n2]);
  const w = Math.hypot(n0, n1);
  if (!(w > 1e-9)) return null;
  const p0 = [(n2 * n0) / w, (n2 * n1) / w, w];
  const v0 = [n1 / w, -n0 / w, 0];
  const { W, H, cx, cy, Rpx, isUhp, isBand, isKlein } = flags;
  let sMin, sMax;
  if (G && G.deep) {
    // (told in the deep camera's own frame, as far as the window reaches)
    const run = runIn(deepSight(G.deep, W, H), n0, n1, n2);
    if (!run) return null;
    [sMin, sMax] = run;
  } else if (onRing) {
    // (a tube's ring counts it the other way, ring-chart.js, ringRun; and the two ends of its waist are one place: what stands there is laid once)
    const n = [n0, n1, n2], run = ringRun(G, n);
    if (!run) return null;
    sMin = -run[1]; sMax = -run[0] - (isWaist(n) ? 1e-6 : 0);
  } else if (G && G.chartId === RADIAL_ID) {
    if (!radialLineSeen(G, [n0, n1, n2])) return null;
    const seen = isStripGeom(G) ? radialLineEnd(G) : G.rk !== 3 ? G.ra : 2 * G.ra * Math.atanh(0.9997);
    const sBound = Math.acosh(Math.max(1, Math.cosh(seen) / w));
    sMin = -sBound; sMax = sBound;
  } else if (isBand) {
    const r = G.S > 0 ? Math.tanh(Math.min(8, (0.5 * W + 24) / G.S)) : 1;
    let lo = -1, hi = 1;
    if (Math.abs(v0[0]) >= 1e-6) {
      const a = (-r * p0[2] - p0[0]) / v0[0], b = (r * p0[2] - p0[0]) / v0[0];
      lo = Math.max(-1, Math.min(a, b));
      hi = Math.min(1, Math.max(a, b));
      if (!(hi > lo)) return null;
    } else if (Math.abs(p0[0]) > r * p0[2]) {
      return null;
    }
    sMin = Math.atanh(Math.max(-0.99995, lo));
    sMax = Math.atanh(Math.min(0.99995, hi));
  } else if (isUhp) {
    const rx = G.cosA * n0 - G.sinA * n1, ry = G.sinA * n0 + G.cosA * n1;
    const a = n2 - ry, b = n2 + ry;
    if (Math.abs(a) <= 1e-4) {
      if (Math.abs(rx) < 1e-6) return null;
      const sx = G.cx + G.S * (b / (2 * rx));
      if (sx < -20 || sx > W + 20) return null;
      const vTop = (G.y0 + 20) / G.S;
      const yMinH = Math.max(1e-4, 0.5 / Math.max(10, G.S));
      const invUhp = (uR, vR) => {
        const vv = Math.max(1e-4, vR), den = 2 * vv, uu2 = uR * uR + vv * vv;
        const xr = (2 * uR) / den, yr = (uu2 - 1) / den, zr = (uu2 + 1) / den;
        return [G.cosA * xr + G.sinA * yr, -G.sinA * xr + G.cosA * yr, zr];
      };
      const uLine = b / (2 * rx);
      const qA = invUhp(uLine, yMinH), qB = invUhp(uLine, Math.max(yMinH * 2, vTop));
      const sA1 = Math.asinh(qA[0] * v0[0] + qA[1] * v0[1]);
      const sB1 = Math.asinh(qB[0] * v0[0] + qB[1] * v0[1]);
      sMin = Math.min(sA1, sB1);
      sMax = Math.max(sA1, sB1);
    } else {
      const sx = G.cx + G.S * (rx / a), rPx = G.S / Math.abs(a);
      if (sx + rPx < -20 || sx - rPx > W + 20 || rPx < 0.8) return null;
      let tMin = 0.002, tMax = Math.PI - 0.002;
      if (rPx > Math.max(W, H)) {
        const dx = W * 0.5 - sx, dy = G.y0 - H * 0.5, sp = circleReach(Math.hypot(dx, dy), rPx, windowReach(W, H));
        if (sp < 0) return null;
        const thS = Math.atan2(dy, dx);
        tMin = Math.max(0.002, thS - sp);
        tMax = Math.min(Math.PI - 0.002, thS + sp);
        if (!(tMax > tMin)) return null;
      }
      const invAngle = (th) => {
        const uR = rx / a + Math.cos(th) / Math.abs(a), vR = Math.max(1e-4, Math.sin(th) / Math.abs(a));
        const den = 2 * vR, uu2 = uR * uR + vR * vR;
        const xr = (2 * uR) / den, yr = (uu2 - 1) / den;
        return Math.asinh((G.cosA * xr + G.sinA * yr) * v0[0] + (-G.sinA * xr + G.cosA * yr) * v0[1]);
      };
      const sa = invAngle(tMin), sb = invAngle(tMax);
      sMin = Math.min(sa, sb);
      sMax = Math.max(sa, sb);
    }
  } else {
    const rVis = Math.min(0.9998, (Math.hypot(Math.abs(cx - 0.5 * W) + 0.5 * W, Math.abs(cy - 0.5 * H) + 0.5 * H) + 24) / Rpx);
    const zMax = isKlein ? 1 / Math.sqrt(1 - rVis * rVis) : (1 + rVis * rVis) / (1 - rVis * rVis);
    if (w > zMax) return null;
    const sBound = Math.acosh(Math.max(1, zMax / w));
    sMin = -sBound;
    sMax = sBound;
    if (isKlein) {
      const ax = cx + (Rpx * (n2 * n0 - n1)) / (w * w), ay = cy - (Rpx * (n2 * n1 + n0)) / (w * w);
      const bx = cx + (Rpx * (n2 * n0 + n1)) / (w * w), by = cy - (Rpx * (n2 * n1 - n0)) / (w * w);
      const seg = clipSegmentRect(ax, ay, bx, by, -20, -20, W + 20, H + 20);
      if (!seg) return null;
      const toS = (pxCss, pyCss) => {
        const ux = (pxCss - cx) / Rpx, uy = (cy - pyCss) / Rpx;
        const r2 = Math.min(0.99996, ux * ux + uy * uy);
        return Math.asinh((v0[0] * ux + v0[1] * uy) / Math.sqrt(1 - r2));
      };
      const sa = toS(seg[0][0], seg[0][1]), sb = toS(seg[1][0], seg[1][1]);
      sMin = Math.max(sMin, Math.min(sa, sb));
      sMax = Math.min(sMax, Math.max(sa, sb));
    } else if (Math.abs(n2) >= 1e-4) {
      const d2 = w * w;
      const ax = cx + (Rpx * (n2 * n0 - n1)) / d2, ay = cy - (Rpx * (n2 * n1 + n0)) / d2;
      const bx = cx + (Rpx * (n2 * n0 + n1)) / d2, by = cy - (Rpx * (n2 * n1 - n0)) / d2;
      const ox = cx + (Rpx * n0) / n2, oy = cy - (Rpx * n1) / n2, r = Rpx / Math.abs(n2);
      const dx = W * 0.5 - ox, dy = H * 0.5 - oy, D = Math.hypot(dx, dy);
      const Rv = windowReach(W, H);
      if (Math.abs(D - r) > Rv) return null;
      if (r > Rv) {
        const angA = Math.atan2(ay - oy, ax - ox), angB = Math.atan2(by - oy, bx - ox);
        const dAng = wrapPi(angB - angA);
        const thS = Math.atan2(dy, dx), sp = circleReach(D, r, Rv), midA = angA + 0.5 * dAng;
        const rel = wrapPi(thS - midA);
        const aStart = 0.5 + (rel - sp) / dAng, aEnd = 0.5 + (rel + sp) / dAng;
        const u0 = Math.max(0.0005, Math.min(aStart, aEnd)), u1 = Math.min(0.9995, Math.max(aStart, aEnd));
        if (!(u1 > u0)) return null;
        const toS = (u) => {
          const th = angA + u * dAng;
          const ux = (ox + r * Math.cos(th) - cx) / Rpx, uy = (cy - (oy + r * Math.sin(th))) / Rpx;
          const r2 = Math.min(0.99996, ux * ux + uy * uy);
          return Math.asinh((2 * (v0[0] * ux + v0[1] * uy)) / (1 - r2));
        };
        const sa = toS(u0), sb = toS(u1);
        sMin = Math.max(sMin, Math.min(sa, sb));
        sMax = Math.min(sMax, Math.max(sa, sb));
      }
    }
  }
  if (!(sMax > sMin) || !Number.isFinite(sMin) || !Number.isFinite(sMax)) return null;
  return { p0, v0, sMin, sMax };
}

/**
 * Local screen scale (CSS px per hyperbolic unit along geodesic tangent `v0`) at hyperboloid point `p`.
 */
function hypLineScaleAt(G, flags, p, v0) {
  if (G && G.deep) {
    if (G.deep.mode !== 3) return project(G, p)[2];
    // (along the line, for Klein's chart has another scale across it: the way along it at p, from p0 and v0's own)
    const e = 1e-4, sh = p[0] * v0[0] + p[1] * v0[1], ch = Math.sqrt(1 + sh * sh), way = [0, 1, 2].map((i) => (sh * (p[i] - sh * v0[i])) / ch + ch * v0[i]);
    const a = project(G, p.map((v, i) => v + e * way[i])), b = project(G, p.map((v, i) => v - e * way[i]));
    return Math.hypot(a[0] - b[0], a[1] - b[1]) / (2 * e);
  }
  if (G && G.chartId === RADIAL_ID) return project(G, p)[2];
  if (flags.isBand) return G.S / Math.sqrt(1 + p[1] * p[1]);
  if (flags.isUhp) {
    const pyRot = G.sinA * p[0] + G.cosA * p[1];
    return G.S / Math.max(1e-6, p[2] - pyRot);
  }
  if (flags.isKlein) {
    const invZ = 1 / Math.max(1, p[2]);
    const ux = p[0] * invZ, uy = p[1] * invZ, r2 = Math.min(0.99996, ux * ux + uy * uy);
    return G.Rpx * (1 - r2) / Math.sqrt(Math.max(1e-6, 1 - Math.pow(ux * v0[1] - uy * v0[0], 2)));
  }
  return G.Rpx / (1 + p[2]);
}

/** The s where |a cosh(s) + b sinh(s)| is at most d: from and to; null where it never is. */
function reachOfCosh(a, b, d) {
  const up = a + b, down = a - b, q = d * d - up * down;
  if (!(d > 0 && q >= 0)) return null;
  const r = d + Math.sqrt(q);
  return [Math.log(Math.abs(down) / r), Math.log(r / Math.abs(up))];
}
/** The cosh of how far from its middle a radial view has `least` px to the unit; none of them has more farther out. Found once for all the lines of a picture. */
const radialFar = { rk: -1, ra: 0, Rpx: 0, least: 0, z: 0 };
function radialReachOver(G, least) {
  const { rk, ra, Rpx } = G, was = radialFar;
  if (was.rk === rk && was.ra === ra && was.Rpx === Rpx && was.least === least) return was.z;
  const over = (r) => radialScaleAtPx(G, G.cx + r * Rpx, G.cy) >= least;
  let lo = 0, hi = 1 - 1e-9;
  if (over(hi)) lo = hi; else if (!over(lo)) hi = lo;
  for (let i = 0; i < 44 && hi > lo; i++) { const r = 0.5 * (lo + hi); if (over(r)) lo = r; else hi = r; }
  return Object.assign(was, { rk, ra, Rpx, least, z: hi > 0 ? Math.cosh(radialRho(rk, ra, hi)) : 0 }).z;
}
/**
 * Where on a line p(s) = cosh(s) p0 + sinh(s) v0 the chart has `least` px to the unit: [from, to]; null where it has so many nowhere
 * on it. (screenScaleAt, by the place on the line and not by the pixel)
 */
function lineReachOver(G, p0, v0, least) {
  const { chartId, S, Rpx } = G;
  if (!(least > 0) || G.deep) return [-Infinity, Infinity];                   // (the deep camera's frame is not the chart's)
  if (isStripGeom(G)) return reachOfCosh(p0[1], v0[1], Math.sqrt(Math.max(0, (S / least) ** 4 - 1)));
  if (isRingGeom(G)) return ringLargest(G) >= least ? [-Infinity, Infinity] : null;      // (it falls off to both sides of the waist, and one and the same along it: each arrow is asked)
  if (chartId === RADIAL_ID) return reachOfCosh(p0[2], v0[2], radialReachOver(G, least));
  if (chartId === UHP_ID) return reachOfCosh(p0[2] - G.sinA * p0[0] - G.cosA * p0[1], v0[2] - G.sinA * v0[0] - G.cosA * v0[1], S / least);
  if (chartId === BAND_ID) return reachOfCosh(p0[1], v0[1], Math.sqrt((S / least) ** 2 - 1));
  return reachOfCosh(p0[2], v0[2], chartId === KLEIN_ID ? Math.pow(Rpx / least, 2 / 3) : Rpx / least - 1);
}

/**
 * Surface-anchored directional arrowhead placements `[{ x, y, ux, uy, ang, size }]` along hyperbolic geodesic `rawN`
 * across all hyperbolic charts (`disc`, `uhp`, `klein`, `band`, `equi`, `log`, `area`, `soft`).
 * Arrow positions are pinned to hyperbolic arc-length: a quarter of `arrowSpec.periodH` ahead of `s0 + k * periodH`, the way that the arrow goes, and never drift under pan/zoom.
 * (Ahead, for the waist of a surface that is all funnel, ff, f∗, f× and 22f, is run both ways: so the arrows of the one way stand halfway between those of the other. Until Mon 28 Dec 2026 each lay on one of the other way, which nobody could tell at 6 px, and at twice that every pair was a star.)
 */
export function hypLineArrowPlacements(G, flags, rawN, orient, arrowSpec, s0 = 0, opts = null) {
  const seen = hypLineSeen(G, flags, rawN);
  if (!seen) return [];
  const { p0, v0, sMin, sMax } = seen;
  const { periodH } = arrowSpec;
  if (!(periodH > 0)) return [];
  const { W, H } = flags;
  const sgn = orient < 0 ? -1 : 1, first = s0 + 0.25 * sgn * periodH;
  // Note: v0 = (n1/w, -n0/w, 0) equals mcross(n, p0) = -mcross(p0, n), matching hypLineScreenRuns's `orient` sign.
  // Verify on disc: at p0 with n = (0, 1, 0), v0 = (1, 0, 0) (rightward).
  const kMin = Math.ceil((sMin - first) / periodH);
  const kMax = Math.floor((sMax - first) / periodH);
  if (kMax < kMin) return [];
  const stepK = arrowStep(kMax - kMin + 1, 128);
  const out = [];
  const eps = 1e-3;
  // (most of a line runs where an arrow would be a speck, and all of it was tried until 24 Dec 2026: 2 ms of every picture of oo in the band)
  const large = lineReachOver(G, p0, v0, opts?.leastScale);
  if (!large) return out;
  const kFrom = Math.max(kMin, Math.floor((large[0] - first) / periodH)), kTo = Math.min(kMax, Math.ceil((large[1] - first) / periodH));
  for (let k = Math.ceil(kFrom / stepK) * stepK; k <= kTo; k += stepK) {
    const s = first + k * periodH;
    const p = geodesicPoint(p0, v0, s);
    const pt = project(G, p);
    if (!pt || !Number.isFinite(pt[0] + pt[1])) continue;
    if (pt[0] < -20 || pt[0] > W + 20 || pt[1] < -20 || pt[1] > H + 20) continue;
    if (flags.isBand) {
      if (G.upright ? (pt[0] < G.xLeft - 2 || pt[0] > G.xRight + 2) : (pt[1] < G.yTop - 2 || pt[1] > G.y0 + 2)) continue;
    } else if (flags.isUhp && pt[1] > G.y0 + 2) continue;
    const size = arrowSizeAt(opts, k, hypLineScaleAt(G, flags, p, v0) * periodH, pt[0], pt[1]);
    if (!size) continue;
    const pA = project(G, geodesicPoint(p0, v0, s - eps)), pB = project(G, geodesicPoint(p0, v0, s + eps));
    if (!pA || !pB) continue;
    const dx = sgn * (pB[0] - pA[0]), dy = sgn * (pB[1] - pA[1]);
    const dl = Math.hypot(dx, dy);
    if (!(dl > 1e-6)) continue;
    const ux = dx / dl, uy = dy / dl;
    out.push({ x: pt[0], y: pt[1], ux, uy, ang: Math.atan2(uy, ux), size });
  }
  return out;
}

/** Append surface-anchored hyperbolic arrowheads into `path`. Returns number placed. */
export function traceHypLineArrows(path, G, flags, rawN, orient, arrowSpec, s0 = 0, opts = null) {
  const list = hypLineArrowPlacements(G, flags, rawN, orient, arrowSpec, s0, opts);
  arrowHeadsPath(path, list);
  return list.length;
}

/**
 * Surface-anchored directional arrowhead placements along a straight Euclidean line segment `seg = [[ax, ay], [bx, by]]`
 * in world-to-screen coordinates `(cx, cy, scaleE)`, using `euclidLineCoord` so arrows stay fixed to surface features.
 */
export function euclidLineArrowPlacements(G, eView, l, seg, arrowSpec, opts = null) {
  if (!seg || !l || !l.t || !arrowSpec || !(arrowSpec.periodE > 0)) return [];
  const scaleE = G.scaleE || 1;
  const cx = G.cx, cy = G.cy;
  const x0 = seg[0][0], y0 = seg[0][1], dx = seg[1][0] - x0, dy = seg[1][1] - y0;
  const dlPx = Math.hypot(dx, dy);
  if (!(dlPx > 1e-6)) return [];
  const sA = euclidLineCoord(eView, l, (x0 - cx) / scaleE, (cy - y0) / scaleE);
  const sB = euclidLineCoord(eView, l, (seg[1][0] - cx) / scaleE, (cy - seg[1][1]) / scaleE);
  const sLo = Math.min(sA, sB), sHi = Math.max(sA, sB), span = sHi - sLo;
  if (!(span > 1e-6)) return [];
  const { periodE } = arrowSpec;
  const periodPx = periodE * scaleE;
  const kMin = Math.ceil(sLo / periodE), kMax = Math.floor(sHi / periodE);
  if (kMax < kMin) return [];
  const stepK = arrowStep(kMax - kMin + 1, 128);
  const ux = dx / dlPx, uy = dy / dlPx, ang = Math.atan2(uy, ux);
  const out = [];
  for (let k = Math.ceil(kMin / stepK) * stepK; k <= kMax; k += stepK) {
    const s = k * periodE;
    const u = (s - sA) / (sB - sA);
    if (u < 0 || u > 1) continue;
    const x = x0 + dx * u, y = y0 + dy * u, size = arrowSizeAt(opts, k, periodPx, x, y);
    if (size) out.push({ x, y, ux, uy, ang, size });
  }
  return out;
}

/**
 * Surface-anchored directional arrowhead placements along any projected Euclidean chart (`proj`, `riemann`, `ring`).
 * Positions live at fixed surface coordinates `s = k * arrowSpec.periodE` measured from `eView` origin along line `l`.
 */
export function euclidCurveArrowPlacements(G, W, H, eView, l, sLo, sHi, arrowSpec, opts = null) {
  if (!G || !l || !l.p || !l.t || !arrowSpec || !(arrowSpec.periodE > 0)) return [];
  const tl = Math.hypot(l.t[0], l.t[1]) || 1;
  const tux = l.t[0] / tl, tuy = l.t[1] / tl;
  const s0 = euclidLineCoord(eView, l, l.p[0], l.p[1]);
  const { periodE } = arrowSpec;
  const kMin = Math.ceil((s0 + sLo) / periodE), kMax = Math.floor((s0 + sHi) / periodE);
  if (kMax < kMin) return [];
  const stepK = arrowStep(kMax - kMin + 1, 160);
  const eps = 1e-3;
  const pOut = [0, 0, 0], pA = [0, 0, 0], pB = [0, 0, 0];
  const out = [];
  for (let k = Math.ceil(kMin / stepK) * stepK; k <= kMax; k += stepK) {
    const sSurf = k * periodE;
    const t = sSurf - s0;
    const wx = l.p[0] + tux * t, wy = l.p[1] + tuy * t;
    projectEuclidInto(G, [wx, wy, 1], pOut);
    // (nor one that stands on the far half of the ball: those about the plane's infinity were all laid over the front, a fan of them in the first picture of 22× there, and since they are twice as large a solid wedge. Found Mon 28 Dec 2026)
    if (!Number.isFinite(pOut[0] + pOut[1]) || !(pOut[2] > 0)) continue;
    if (pOut[0] < -20 || pOut[0] > W + 20 || pOut[1] < -20 || pOut[1] > H + 20) continue;
    if ((G.chartId === PROJ_ID || G.chartId === RIEMANN_ID) && Math.hypot(pOut[0] - G.cx, pOut[1] - G.cy) > G.Rpx) continue;
    if (G.chartId === RIEMANN_ID) {
      const sx = (pOut[0] - G.cx) / Math.max(1, G.Rpx), sy = (G.cy - pOut[1]) / Math.max(1, G.Rpx);
      const r2 = sx * sx + sy * sy;
      if (r2 >= 0.995) continue;
    }
    const size = arrowSizeAt(opts, k, screenScaleAt('E', G, pOut[0], pOut[1], G.scaleE) * periodE, pOut[0], pOut[1]);
    if (!size) continue;
    projectEuclidInto(G, [wx - tux * eps, wy - tuy * eps, 1], pA);
    projectEuclidInto(G, [wx + tux * eps, wy + tuy * eps, 1], pB);
    const dx = pB[0] - pA[0], dy = pB[1] - pA[1], dl = Math.hypot(dx, dy);
    if (!(dl > 1e-6)) continue;
    const ux = dx / dl, uy = dy / dl;
    out.push({ x: pOut[0], y: pOut[1], ux, uy, ang: Math.atan2(uy, ux), size });
  }
  return out;
}

/**
 * Trace a surface-anchored hyperbolic dashed line into `dashPath` (for dashes >= 2.2 px period)
 * and `solidPath` (for subpixel rim regions so moire shimmer is avoided).
 * Returns true if any geometry was emitted.
 */
export function traceHypDashedLine(dashPath, solidPath, G, flags, rawN, dashSpec, s0 = 0) {
  const seen = hypLineSeen(G, flags, rawN);
  if (!seen) return false;
  const { p0, v0, sMin, sMax } = seen;

  const { periodH, dashH } = dashSpec;
  const pointAt = (s) => geodesicPoint(p0, v0, s);
  const scaleAtS = (p) => hypLineScaleAt(G, flags, p, v0);

  // Sample along [sMin, sMax] to bracket resolved dash zone (periodPx >= 2.2) vs subpixel tail (solidPath)
  const M = Math.max(12, Math.min(48, Math.ceil((sMax - sMin) / Math.max(0.2, periodH))));
  const minPeriodPx = 2.2;
  let resStart = null, resEnd = null;
  const ss = new Float64Array(M + 1), ppPx = new Float64Array(M + 1);
  for (let i = 0; i <= M; i++) {
    const s = sMin + ((sMax - sMin) * i) / M;
    ss[i] = s;
    ppPx[i] = scaleAtS(pointAt(s)) * periodH;
    if (ppPx[i] >= minPeriodPx) {
      if (resStart === null) resStart = i;
      resEnd = i;
    }
  }
  const traceSolidRange = (a, b) => {
    if (!(b > a + 1e-5)) return false;
    const steps = Math.max(3, Math.min(36, Math.ceil((b - a) * 6)));
    let started = false;
    for (let i = 0; i <= steps; i++) {
      const pt = project(G, pointAt(a + ((b - a) * i) / steps));
      if (!pt || !Number.isFinite(pt[0] + pt[1])) continue;
      if (!started) { solidPath.moveTo(pt[0], pt[1]); started = true; }
      else solidPath.lineTo(pt[0], pt[1]);
    }
    return started;
  };
  if (resStart === null) {
    return solidPath ? traceSolidRange(sMin, sMax) : false;
  }
  const refineThreshold = (i0, i1) => {
    let lo = ss[i0], hi = ss[i1];
    for (let it = 0; it < 6; it++) {
      const mid = 0.5 * (lo + hi);
      if ((scaleAtS(pointAt(mid)) * periodH >= minPeriodPx) === (ppPx[i0] >= minPeriodPx)) lo = mid;
      else hi = mid;
    }
    return 0.5 * (lo + hi);
  };
  const sRes0 = resStart === 0 ? sMin : refineThreshold(resStart - 1, resStart);
  const sRes1 = resEnd === M ? sMax : refineThreshold(resEnd, resEnd + 1);

  let emitted = false;
  if (solidPath && sRes0 > sMin + 1e-4) emitted = traceSolidRange(sMin, sRes0) || emitted;
  if (solidPath && sMax > sRes1 + 1e-4) emitted = traceSolidRange(sRes1, sMax) || emitted;

  const kMin = Math.ceil((sRes0 - s0 - 0.5 * dashH) / periodH);
  const kMax = Math.floor((sRes1 - s0 + 0.5 * dashH) / periodH);
  const maxDashes = 420;
  const stepK = kMax - kMin + 1 > maxDashes ? Math.ceil((kMax - kMin + 1) / maxDashes) : 1;
  for (let k = kMin; k <= kMax; k += stepK) {
    const a = Math.max(sRes0, s0 + k * periodH - 0.5 * dashH);
    const b = Math.min(sRes1, s0 + k * periodH + 0.5 * dashH);
    if (!(b > a + 1e-5)) continue;
    const pA = project(G, pointAt(a));
    const pB = project(G, pointAt(b));
    if (!pA || !pB || !Number.isFinite(pA[0] + pA[1] + pB[0] + pB[1])) continue;
    const segLenPx = Math.hypot(pB[0] - pA[0], pB[1] - pA[1]);
    if (segLenPx < 0.2) continue;
    dashPath.moveTo(pA[0], pA[1]);
    // (past 16 times a dash may be as long as the picture: it bends with its line)
    for (let j = 1, bits = segLenPx <= 12 ? 1 : G.deep ? Math.ceil(segLenPx / 40) + 1 : 2; j < bits; j++) {
      const pM = project(G, pointAt(a + ((b - a) * j) / bits));
      if (pM && Number.isFinite(pM[0] + pM[1])) dashPath.lineTo(pM[0], pM[1]);
    }
    dashPath.lineTo(pB[0], pB[1]);
    emitted = true;
  }
  return emitted;
}

