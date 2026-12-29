// strip-chart.js — the geodesic strip: the view of a surface that is all funnel, ff, f×, f∗ and 22f.
//
// His comment of Mon 28 Dec 2026, 12:38, written after he had opened ff on the band: "I wanted to get maybe a specialized view
// for this kind of surface, like Exact Geodesic Strip. Find an appropriate view and add it to show in the main menu, not the
// extended menu."
//
// Such a surface is one closed line, its waist, and what flares out from it to one side or to both. The waist lies level
// across the picture. A point stands as far along it as the foot of its perpendicular is, s, and as far over it or under it as
// it is away from it, d: at (S s, S d), with one S for both. (Fermi's coordinates about the line: a length is dd² + cosh² d ds².)
// So a repeat is as wide as the surface's own Length wherever one looks, the lines straight across the waist are straight and
// upright and as long as they are, and what the band presses into its two edges goes on here, up and down without end. What is
// far out is as tall as it is, and narrower along the line by cosh d. It is to the band what the equidistant disc is to
// Poincaré's.
//
// A motion of the plane that keeps the waist where it is moves this picture as a flat one is moved: along the line by S for each
// unit, over the line as a mirror does. The view keeps it there. A hand slides the pattern along its line by such a motion, and up
// and down its ends by where the picture stands in its pane (disc.js, standAt), and every motion of a hand is one of the screen.
//
// To a painter it is one more of the views that have two scales at a place (radial-chart.js: chart 5, number STRIP): S straight off
// the line, S / cosh d along it. On a pane that is higher than it is wide the line stands upright, as the band's does. Pure: no DOM.

import { RADIAL_ID } from './chart-ids.js';
import { STRIP } from './radial-chart.js';

/** Is this the geodesic strip, by the chart's name; and is the geometry G (chart.js, chartGeom) its? */
export const isStripChart = (chart) => chart === 'geodesic';
export const isStripGeom = (G) => G.chartId === RADIAL_ID && G.rk === STRIP;

/** So many units off the line the pane's nearer sides are at zoom 1: the whole of what a print lays on such a surface is in sight, the last of the Jets with it, which come to 2.45 whatever the Length is. */
export const STRIP_HALF = 2.5;
/** And so many along it at the most, to either side, where a pane is longer than 2.3 times its width: at half the size those are eleven and a half, and from twelve on a card has no digits left to tell two places of the line apart. (In a full screen of 1920 by 500, 19 units to either side at half the size, 22f's Jets were noise from the fourteenth on, and its Chain ended in loose ends there.) */
export const STRIP_ALONG = 5.75;
/** So far off the line the middle of the picture goes at the most, in the plane's unit: there the last of the Jets stands in the middle. */
export const STRIP_REACH = 2.5;
/**
 * And so far a hand takes it that slides or throws the picture, on a pane that shows `half` units to either side across the line. Some of the pattern stays in the pane then, as in every other view. What flows and what is drawn goes out to the ends (`far`);
 * any other print lies about the line, and with that the picture goes till the line is a quarter of a unit inside the pane's edge, or, near by, as deep into an end as into a funnel elsewhere (model.js, FUNNEL_DEPTH_MAX).
 * (By the three units of the day that it was made a few throws left a pane with none of 22f's Chain in it.)
 */
const handReach = (half, far) => (far ? STRIP_REACH : Math.min(STRIP_REACH, Math.max(1.5, half - 0.25)));
/** And so far the picture is made smaller: twice as much of the ends as holds what a print lays there, and twice as many repeats. */
export const STRIP_ZOOM_MIN = 0.5;
/** Where the painters that ask for a view's rim are told that it is, in the plane's unit: no picture comes to it. */
const RIM = 100;

/** Where the point p of the plane is: how far along the line, and how far off it. */
export function stripAt(p, out = [0, 0]) {
  out[0] = Math.asinh(p[0] / Math.sqrt(1 + p[1] * p[1])); out[1] = Math.asinh(p[1]);
  return out;
}
/** The point that is there. */
export const stripPoint = (s, d) => { const c = Math.cosh(d); return [Math.sinh(s) * c, Math.sinh(d), Math.cosh(s) * c]; };

/** So many css px the plane's unit has at zoom 1 on a pane of W by H. */
const unitPx = (W, H) => Math.max(10, Math.min(W, H) / (2 * STRIP_HALF), Math.max(W, H) / (2 * STRIP_ALONG));
/**
 * Where the line stands from the pane's middle, [right, down] css px, that is to be `off` px aside, down, or to the right where it stands upright: no farther than STRIP_REACH.
 * `slid`: { from, far }, if it is a hand that slides it from there, and whether its print goes out to the ends. That takes it no farther out than handReach, or than it stands.
 */
export function lineAside(W, H, zoom, off, slid = null) {
  const unit = unitPx(W, H) * zoom, side = Math.sign(off), held = slid ? Math.max(side * slid.from, unit * handReach(Math.min(W, H) / (2 * unit), slid.far)) : Infinity;
  const at = side * Math.min(Math.abs(off), STRIP_REACH * unit, held);
  return H > W ? [at, 0] : [0, at];
}

/**
 * The view on a pane of W by H css px. `off`: how far the line lies from the pane's middle, px, down or, where it stands upright, to the right: so much of the end over it (or to its left) is come into the picture.
 * Its numbers are those of a radial view, whose rim would be RIM units from the middle, and the band's `upright`.
 */
export function stripGeom(W, H, zoom, off = 0) {
  const upright = H > W, SBase = unitPx(W, H), S = SBase * zoom;
  return {
    chart: 'geodesic', chartId: RADIAL_ID, W, H, cx: W / 2 + (upright ? off : 0), cy: H / 2 + (upright ? 0 : off), Rpx: RIM * S, RpxBase: RIM * SBase, upright,
    y0: H, y0Base: H, S, SBase, uhpAngle: 0, cosA: 1, sinA: 0, originScale: S, zoom, rk: STRIP, ra: RIM, rn: 1 / RIM,
  };
}

/** The place s along the line and d off it, CSS px, into `out`; and what of the plane is at the place (x, y) of the pane, as [s, d]. */
export function stripToPx(G, s, d, out) {
  if (G.upright) { out[0] = G.cx - G.S * d; out[1] = G.cy - G.S * s; } else { out[0] = G.cx + G.S * s; out[1] = G.cy - G.S * d; }
  return out;
}
export const stripOfPx = (G, x, y) => (G.upright ? [(G.cy - y) / G.S, (G.cx - x) / G.S] : [(x - G.cx) / G.S, (G.cy - y) / G.S]);

/** From how far off the line to how far the pane goes, and how far along it to its farther side; and the farther of the two ways off it, in the plane's unit. */
export const stripSides = (G) => (G.upright ? [(G.cx - G.W) / G.S, G.cx / G.S] : [(G.cy - G.H) / G.S, G.cy / G.S]);
export function stripSeen(G) {
  const [below, above] = stripSides(G), [c, side] = G.upright ? [G.cy, G.H] : [G.cx, G.W];
  return [Math.max(c, side - c) / G.S, Math.max(-below, above)];
}
/** The height at which the band (chart.js) has what stands d off the line. */
export const bandHeight = (d) => Math.atan(Math.sinh(d));
/** The way on the screen, y down, that goes straight off the line. */
export const stripOut = (G) => (G.upright ? [-1, 0] : [0, -1]);
