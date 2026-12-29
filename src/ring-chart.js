// ring-chart.js — the conformal ring of a surface that is all funnel, ff, f×, f∗ and 22f: its band, wound round.
//
// His note of Mon 14 Dec 2026, 15:52, a minute after he had asked for the band: "also maybe add the conformal ring. Uh, it could make
// sense for FX, FF, and F*, the siblings." Asked how many repeats go round, one, which is the true tube with a waist that is a dot, or
// eight, he wrote on Tue 29 Dec 2026, 07:14: "better picture". So eight, as the ring of the flat strips has them (euclid-chart.js).
//
// On the band (chart.js) a point stands at (x, y): x how far along the surface's one closed line, its waist, and y = atan(sinh d), d how
// far over that line. Here it stands in the direction rn x, told from the top of the picture as a clock tells it, and at the radius
// e^(rn (y - pi/2)) of the rim's: the band through an exponential, with rn the turn that a unit of the line makes. So eight repeats go
// round and meet; the waist is a circle; the one end flares out to the rim, the other in to a hole; and an angle is what it is on the
// surface: a place has one scale, the same along the line and off it. The Length says how wide the ring is: outside it is 2.8 times as
// wide as the hole at 2.4, 22 times at 0.8, and 1.6 times at 5.
//
// A slide of the surface along its waist is a turn of the picture about its middle, and that is all that a hand does here. At the top of
// the ring the picture stands as on the band: the waist level, along it to the right, and up.
//
// It goes round, and the band does not: a place and the one that is a whole round on from it are one place here. So what is listed for it
// by its copies is listed once round (isOnceRound), within half a round of the place at the top, and what is drawn of a copy may go over
// the seam below and on.
//
// To a painter it is one more of the views whose places have a rule of their own (radial-chart.js: chart 5, number RING). Pure: no DOM.

import { RADIAL_ID } from './chart-ids.js';
import { cornerFrom } from './chart-common.js';
import { wrapPi } from './gl-math.js';
import { unitPt } from './hyp.js';
import { RING } from './radial-chart.js';

/** The chart's name, in the page and in its address. The ring of the flat strips has it too: chart-kinds.js. */
const NAME = 'ring';
/** Is this the ring, by that name, of a surface of the hyperbolic plane; and is the geometry G (chart.js, chartGeom) its? */
export const isRingChart = (chart) => chart === NAME;
export const isRingGeom = (G) => G.chartId === RADIAL_ID && G.rk === RING;

/** So many repeats of the surface go round, or as near to that as comes out even where its colors or its times are back only after some of them (euclid-chart.js, ringCopies). */
export const RING_REPEATS = 8;

/** What goes round now: `len`, the surface's own repeat along its line, in the plane's unit, and how many of them. It is the surface's, as a radial view's number is (radial-chart.js), and goes with its Length and its colors. */
const goesRound = { len: 2.4, repeats: RING_REPEATS };
/** → whether that is another round than it was. */
export function setRingRound(len, repeats = RING_REPEATS) {
  if (!(len > 0) || !(repeats >= 1) || (len === goesRound.len && repeats === goesRound.repeats)) return false;
  goesRound.len = len; goesRound.repeats = Math.round(repeats);
  return true;
}
export const ringRound = () => ({ ...goesRound });
/** The turn of the picture that a unit of the line makes, radians; and the hole's radius, the rim's as 1. */
export const ringTurn = () => (2 * Math.PI) / (goesRound.len * goesRound.repeats);
export const holeOfRing = () => Math.exp(-Math.PI * ringTurn());

const HALF_PI = Math.PI / 2;
/** How far off the waist a place of the ring is told at the most, in the plane's unit: there it is a hundred thousandth of the ring's own width from the rim. */
const FAR = 12;

/**
 * The view on a pane of W by H css px, in the middle of a room fitW wide, shifted by (panX, panY). Its numbers are those of a radial view, Rpx the rim's radius, ra and rn; and beside them `half`, how far along the line the seam is to either side; `hole`,
 * the hole's radius where the rim's is 1; and S, how many px a unit has on the waist.
 */
export function ringGeom(W, H, zoom, fitW = W, panX = 0, panY = 0) {
  const { len, repeats } = goesRound, half = (len * repeats) / 2, rn = ringTurn(), RpxBase = Math.max(10, 0.47 * Math.min(fitW, H)), Rpx = RpxBase * zoom, S = Rpx * rn * Math.exp(-rn * HALF_PI);
  return {
    chart: NAME, chartId: RADIAL_ID, W, H, cx: fitW / 2 + panX, cy: H / 2 + panY, Rpx, RpxBase, upright: false, y0: H, y0Base: H, S, SBase: S / zoom, uhpAngle: 0, cosA: 1, sinA: 0, originScale: S, zoom,
    rk: RING, ra: 1 / rn, rn, half, len, repeats, hole: holeOfRing(),
  };
}

/** The radius at which the height y of the band stands, css px; the waist's circle; the hole's. */
export const ringRadiusAt = (G, y) => G.Rpx * Math.exp(G.rn * (y - HALF_PI));
export const waistRadius = (G) => ringRadiusAt(G, 0);
export const holeRadius = (G) => G.Rpx * G.hole;

/** The place of the waist that is nearest to the px (x, y): the one at the top, of the ring's own middle. */
export function waistNear(G, x, y) {
  const dx = x - G.cx, dy = y - G.cy, far = Math.hypot(dx, dy), r = waistRadius(G);
  return far > 0.5 ? [G.cx + (r * dx) / far, G.cy + (r * dy) / far] : [G.cx, G.cy - r];
}
/**
 * Where the ring's middle may stand that would stand at c, its hole's radius `hole` px, so that some of the ring is in the pane of W by H, `least` px of it at the corner that is farthest from there: a ring that is near has a hole larger than all of the
 * pane, and stood so about it there was nothing to be seen. There, or as little farther aside as that asks: the way it stands aside already, or down, so that the top of the ring comes in.
 */
export function ringKeptIn(c, hole, least, [W, H]) {
  const mid = [W / 2, H / 2], aside = [c[0] - mid[0], c[1] - mid[1]], off = Math.hypot(...aside), way = off > 0.5 ? aside.map((v) => v / off) : [0, 1], at = (s) => [c[0] + s * way[0], c[1] + s * way[1]];
  if (cornerFrom(...c, W, H) >= hole + least) return c;
  let lo = 0, hi = hole + least + W + H;
  for (let i = 0; i < 40; i++) { const s = (lo + hi) / 2; if (cornerFrom(...at(s), W, H) < hole + least) lo = s; else hi = s; }
  return at(hi);
}

/** Where the ring's middle stands under the pane's as the picture is `zoom` times as near about no place of its own, in the rim's radii at one: the top of the waist stays in its place. In the ring's own middle there is nothing to be seen. */
export const ringRest = (zoom) => Math.max(0, zoom - 1) * Math.exp(-ringTurn() * HALF_PI);
/** How many times as far aside of it that stands once another round goes round, so that the place in the middle of the pane stays there: it stood `aside` of the rim's radius from there, and a unit of the line made the turn `rn`. */
export function ringHeld(aside, rn) {
  const y = Math.min(HALF_PI, Math.max(-HALF_PI, HALF_PI + Math.log(Math.max(1e-9, aside)) / rn));
  return Math.exp((ringTurn() - rn) * (y - HALF_PI));
}

/**
 * What of the ring is in a pane of W by H: { mid, half, how far along the waist from the top the middle of it stands and how far it goes to either side (Infinity: all the way round); low, high, between which heights of the band }, or null: nothing.
 */
export function ringInPane(G, W, H) {
  const { cx, cy, rn } = G, beside = [Math.max(0, -cx, cx - W), Math.max(0, -cy, cy - H)], near = Math.hypot(...beside), far = cornerFrom(cx, cy, W, H), heightAt = (r) => HALF_PI + Math.log(r / G.Rpx) / rn;
  const low = near > holeRadius(G) ? heightAt(near) : -HALF_PI, high = far < G.Rpx ? heightAt(far) : HALF_PI;
  if (!(high > low)) return null;
  if (!(near > 0)) return { mid: 0, half: Infinity, low, high };
  // (from beside it the pane is seen in less than half of a turn, between two of its corners)
  const way = Math.atan2(W / 2 - cx, cy - H / 2), half = Math.max(...[[0, 0], [W, 0], [W, H], [0, H]].map(([x, y]) => Math.abs(wrapPi(Math.atan2(x - cx, cy - y) - way))));
  return { mid: way / rn, half: half / rn, low, high };
}

/** The band's place (x, y) in the picture, css px, into `out`; and the place of the band that the pixel (px, py) shows, within half a round to either side of the top (a height beyond the band's edges: off the ring). */
export function ringToPx(G, x, y, out) {
  const r = ringRadiusAt(G, y), a = G.rn * x;
  out[0] = G.cx + r * Math.sin(a); out[1] = G.cy - r * Math.cos(a);
  return out;
}
export function ringOfPx(G, px, py) {
  const dx = px - G.cx, dy = G.cy - py;
  return [Math.atan2(dx, dy) / G.rn, HALF_PI + Math.log(Math.max(1e-300, Math.hypot(dx, dy) / G.Rpx)) / G.rn];
}
/** How many px a unit has at the height y of the band: one number, for an angle is kept. And the most that it has anywhere, a little outside the waist. */
export const ringScaleAt = (G, y) => ringRadiusAt(G, y) * G.rn * Math.max(0, Math.cos(y));
export const ringLargest = (G) => ringScaleAt(G, Math.atan(G.rn));

/** A step along the waist, in the plane's unit, as near to `step` as goes a whole number of times into the round: what is laid at even steps, arrows and dashes, meets itself so where the ring closes. */
export const evenlyRound = (G, step) => (2 * G.half) / Math.max(1, Math.round((2 * G.half) / step));

/** The point of the plane that stands x along the waist, and whose own second number, the sinh of how far off that it stands, is s. */
export function besideWaist(x, s) { const c = Math.sqrt(1 + s * s); return [Math.sinh(x) * c, s, Math.cosh(x) * c]; }
/** The place of the ring's top where the same stands as at p, as many of the surface's own repeats nearer: a mark that is looked for by how far it is from a place is looked for there, for twenty units on no number says how far. */
export const nearTop = (p) => { const x = alongRing(p); return besideWaist(x - goesRound.len * Math.round(x / goesRound.len), p[1]); };
/** So far along the waist as `by` says, the shorter way round. */
export const shorterRound = (G, by) => by - 2 * G.half * Math.round(by / (2 * G.half));
/** Where the ring shows the middle of the straight way between two places of the plane, the shorter way round: told at the top, for twenty units on the sum of the two has no digit left of it. */
export function ringMidway(G, a, b) {
  const x = alongRing(a), A = besideWaist(0, a[1]), B = besideWaist(shorterRound(G, alongRing(b) - x), b[1]), mid = unitPt(A.map((v, i) => v + B[i]));
  return ringToPx(G, x + alongRing(mid), Math.atan(mid[1]), [0, 0]);
}

/** How far along the line a point of the plane stands, by the foot of its perpendicular; and a line, by its place nearest the waist, or by where it crosses that. n: its unit normal. (By no difference of two large numbers: a place 28 units on has its digits too) */
export const alongRing = (p) => Math.asinh(p[0] / Math.sqrt(1 + p[1] * p[1]));
export function lineAlong(n) {
  const over = n[1] * n[1] - 1;
  if (Math.abs(over) < 1e-14) return 0;
  return over > 0 ? Math.asinh((Math.sign(n[2]) * n[0]) / Math.sqrt(over)) : Math.asinh((Math.sign(n[0]) * n[2]) / Math.sqrt(-over));
}
/**
 * How far along the waist, and how far off it, a tangent v of the plane at its point p goes: [v's part along, its part off], both by so many times the point's own cosh of its way off the waist. (v0 p2 - p0 v2 is the first, and has no digit left
 * from fifteen units along on: there both are as large as e^30. That v is a tangent at p says it by the sums of the first and the third alone, which are large and are not taken from one another.)
 */
export function waysOf(p, v) {
  const s = p[0] < 0 ? -1 : 1, c2 = 1 + p[1] * p[1];
  return [s * (((v[2] + s * v[0]) / (p[2] + s * p[0])) * c2 - v[1] * p[1]), v[1]];
}
/**
 * The same line at the top of the ring, and the turn, radians, that brings the picture of it there to where it stands: what crosses the waist far round is told so to a card, whose seven digits do not say to a pixel how far from such a line that lies.
 */
export function lineAtTop(G, n) {
  if (isWaist(n)) return { n: onWaist(n), turn: 0 };
  const over = n[1] * n[1] - 1, l = Math.sqrt(Math.abs(over));
  return { n: over > 0 ? [0, n[1], Math.sign(n[2]) * l] : [Math.sign(n[0]) * l, n[1], 0], turn: G.rn * lineAlong(n) };
}
/** Is the line of the plane with the unit normal n the waist itself, but for the digits that a way along it has cost? And that line without them: twenty units on, a billionth of them is a tenth of a unit off the waist. */
export const isWaist = (n) => Math.abs(n[0]) + Math.abs(n[2]) < 1e-5 * Math.abs(n[1]);
export const onWaist = (n) => (isWaist(n) ? [0, Math.sign(n[1]), 0] : n);

/**
 * Is what stands so far `along` the line the one of its kind that is listed for the ring? The places from half a round behind the one at the top to half a round before it are; and of the two that stand on the seam itself the one behind.
 * (On the seam: within SEAM of it. Two marks stood there one over the other, and their glow was twice as bright as their fellows'.)
 */
const SEAM = 1e-6;
export const isOnceRound = (half, along) => along >= -half - SEAM && along < half - SEAM;

/**
 * From where to where along itself, [s0, s1], counted from its point nearest the picture's middle (chart.js, radialCurve), the ring shows the line of the plane with the unit normal n, and a band `wide` to either side of it. The waist goes once round. Any
 * other line is there whole, from the rim or the hole to the rim or the hole, as often as it may go round on the way.
 */
export function ringRun(G, n, wide = 0) {
  const h = Math.hypot(n[0], n[1]);
  if (!(h > 1e-12)) return null;
  if (isWaist(n)) return [-G.half, G.half];
  // (its height over the waist at s, by the sinh: a cosh s + b sinh s, which is one cosh or one sinh about another place)
  const a = (n[2] * n[1]) / h, b = n[0] / h, end = Math.sinh(FAR + wide), long = Math.sqrt(Math.abs(a * a - b * b)), most = FAR + wide + 2 * G.half;
  if (long < 1e-9) return [-most, most];
  const beside = Math.abs(a) > Math.abs(b), mid = beside ? -Math.atanh(b / a) : -Math.atanh(a / b);
  if (beside && !(end > long)) return null;
  const to = Math.min(most, beside ? Math.acosh(end / long) : Math.asinh(end / long));
  return [mid - to, mid + to];
}
