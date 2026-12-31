// clocks.js — the Clocks print: one scroll for every copy of the surface's own piece, filling and emptying once a
// period, each copy in its own colour and at its own time. Pure: no DOM (test/clocks.test.js); clocks-view.js draws it.
//
// His words (Fri 11 Dec 2026): "can you add another pattern in addition to jets which has an animation component?
// And it should be much simpler animation, maybe like spinning spirals something that I can see something that's
// much more obvious. So maybe I think earlier I had an animation of something filling up, like the bucket slowly
// filling up, and then emptying from the other side ... like a continuous thing. So add another layer that's there
// specifically to illustrate animation symmetry. ... look at the animations I've used for the animated groups fable."
// And of the first version, which drew that site's comma (Fri 11 Dec 2026, 11:01): "The commas look kind of ugly.
// Use the scrolls under clocks, the animated clocks. Use the sprite from the scrolls pattern rather commas".
//
// The figure is the Scrolls print's own (motifs.js): a band that comes in along a straight stem and coils round its
// eye. It has no symmetry of its own, so a turned copy looks turned and a mirrored copy mirrored. The animation is
// the Animated Groups site's "one-way wipe" (docs/js/motif.js), run along the band: in the first half of the period
// the colour runs in from the foot of the stem to the eye (the bucket fills), in the second it drains after itself,
// from the foot again (it empties from the other side). Always the same way; every moment of the period looks
// different from every other, and the round has no seam. (That site's notes say why not a spinning mark: inside a
// pattern that has turns of its own, a mark that turns reads as the pattern's turn and not as time.)
//
// The law drawn is the one the Jets are laid by ("Time + Color", tc-kernel.js): with φ = (σ, τ) the assignment's map,
// the scroll of the copy g · (piece) has the colour σ(g)(first colour) and does at the time t what the home copy's
// did at t − τ(g) T / m. (Of permutations that leave the first colour alone the first that they move: clockFirst.)
// Nothing here is a fluid: the picture has the law exactly, at every moment.
//
// Where g turns time round (a space-time crystal's symmetry, tc-store.js `rev`), the copy does at the time t what the
// home copy does at −(t − τ(g) T / m): its round runs backwards, the colour coming out of the eye towards the foot
// and then drawing back into the foot. This too the picture has exactly: a film of the home copy, run backwards.
//
// Where time by itself moves the colours (tc-store.js, `step`; his ask of Mon 28 Dec 2026, 18:27) a scroll still fills and empties once a beat, at the pace it has, and
// each round is of the next colour. As it empties, the band behind the front is the next one's already, thin; then it fills in that one. So no part of it ever changes its colour but where a front goes over it.

import { mdot as mink } from './hyp.js';
import { I3, dot3, apply3, mul3, invIso, flowOf, mod } from './tc-group.js';
import { fixPoint, step } from './draw-geom.js';
import { TC_PERIOD } from './tc-store.js';
import { shortestLatticePair } from './euclid-chart.js';
import { scrollSpine, unitWay } from './motifs.js';
import { cornerFrom, insidePoly } from './chart-common.js';
import { radialLeast, radialLeastTo, radialR, radialRho } from './radial-chart.js';
import { lightIn, lightOut, srgbChanToLin as toLin, combine3, smooth } from './gl-math.js';
import { exposureShare } from './exposure.js';

export const CLOCK_PERIOD = TC_PERIOD;
/**
 * The scroll's reach is at least this part of the room its piece has round its place; it is then grown, as it
 * stands, for as long as it stays clear of the piece's walls by CLOCK_CLEAR of its reach.
 *
 * It is not turned to find more room. It was, at first (twelve turns were tried, and the one at which it grew
 * largest taken: a scroll in a long thin piece lay along it and was half as large again), and at a step of a slider
 * another turn would win and every scroll turn over at once: on a Length sweep of `3333` sixteen times, by a
 * twelfth of a turn to nearly a half (tools/clocks-slide.mjs; his rule of 30 Nov 2026 that nothing may jump while
 * a slider moves). Standing one way in its place's own frame, it goes with the piece: 257 of the 258 sweeps of
 * the pre-coded surfaces have no leap (the 258th is a Length of seven handles, where the fluid's ground itself
 * comes and goes).
 */
export const CLOCK_FILL = 0.84;
const CLOCK_CLEAR = 0.07;
/** On a sphere a scroll reaches this far from its place at most (radians): one that went farther would wrap round. */
export const CLOCK_SPHERE_MOST = 1.05;
/**
 * And on the hyperbolic plane no farther than this, whatever room its piece has. A surface of handles has one piece
 * as large as the picture's whole disc (`ooo`: room for a scroll that reaches 2.2), and a scroll made to fill it
 * filled the picture: flat colour from side to side, and under Play a sheet of it going by. (His note of Fri 11 Dec
 * 2026, 15:15: "The clocks animation for OOO, it's obviously broken.") The Scrolls print's own largest figure
 * reaches 0.58; `3333` as it opens has room for 1.15.
 */
export const CLOCK_HYP_MOST = 1;

const frac = (x) => x - Math.floor(x);

// ---------------------------------------------------------------------------------------------------------------
// The scroll (the Scrolls print's lone figure: motifs.js, loneIn), in its own frame: y down, as the first version's
// comma had it; round the middle of its box, and scaled so that its farthest point is 1 from the middle.
//
// A scroll of K points along its middle line is { K, cap, n, u, spine, half, poly, lam, total, long, tip, rl }:
// u[i] the share of the line's length at point i; spine[i] and half[i] the middle line and the half width there;
// poly, the outline, n = 2 K + 2 cap points in this order:
//     the left side, K points from the foot of the stem to the eye        poly[i]
//     the round end at the eye, cap points                                 poly[K + j]
//     the right side, back from the eye to the foot                        poly[K + cap + (K − 1 − i)]
//     the round end at the foot, cap points                                poly[2 K + cap + j]
// lam[k]: how far along the band the outline's point k is, from the tip of the round end at the foot (0) to the tip
// of the one at the eye (total): a side's point is as far as its point of the middle line, a round end's as far as
// it stands along the band's own direction there.
//
// The outline is a ladder. Its rungs run across the band, K + cap + 1 of them from the foot's tip (rung 0, the
// outline's point `tip`) to the eye's tip: rung k joins the outline's points tip + k and tip − k (counted round the
// outline), which are equally far along the band, rl[k]. The part that is full is all of the band between two
// distances, and so between two places on the ladder (fillRungs): it lies in the scroll to the last digit, and it
// grows and shrinks through the round ends as evenly as along the band.
function scrollOf(K, cap, ref = null) {
  const S = scrollSpine([0.17, -0.2], 0.72, Math.PI, 1.05 * 0.72, K > 72 ? 8 : 4), fine = S.pts, len = [0];
  for (let i = 1; i < fine.length; i++) len.push(len[i - 1] + Math.hypot(fine[i][0] - fine[i - 1][0], fine[i][1] - fine[i - 1][1]));
  const long = len[len.length - 1];
  // K points evenly along the line, by its length
  const at = (d) => {
    let i = 1;
    while (i < fine.length - 1 && len[i] < d) i++;
    const f = len[i] > len[i - 1] ? (d - len[i - 1]) / (len[i] - len[i - 1]) : 0;
    return [fine[i - 1][0] + f * (fine[i][0] - fine[i - 1][0]), fine[i - 1][1] + f * (fine[i][1] - fine[i - 1][1])];
  };
  const spine = [], u = new Float64Array(K), half = [];
  for (let i = 0; i < K; i++) { u[i] = i / (K - 1); spine.push(at(long * u[i])); half.push(S.half(u[i])); }
  const dirAt = (i) => unitWay(spine[Math.max(0, i - 1)], spine[Math.min(K - 1, i + 1)]);
  const L = [], R = [], h0 = half[0], h1 = half[K - 1];
  for (let i = 0; i < K; i++) { const d = dirAt(i), h = half[i]; L.push([spine[i][0] - d[1] * h, spine[i][1] + d[0] * h]); R.push([spine[i][0] + d[1] * h, spine[i][1] - d[0] * h]); }
  // (a half circle round an end, an odd count of points so that one of them is its tip: at the eye from the left
  // side round the front to the right; at the foot from the right round the back to the left. `along`: how far
  // each of its points stands past the end, along the band)
  const round = (i, far) => {
    const d = dirAt(i), h = half[i], pts = [], along = [], sg = far ? 1 : -1;
    for (let k = 1; k <= cap; k++) { const a = (Math.PI * k) / (cap + 1), c = Math.cos(a) * sg, f = Math.sin(a) * sg; pts.push([spine[i][0] + h * (-d[1] * c + d[0] * f), spine[i][1] + h * (d[0] * c + d[1] * f)]); along.push(h * Math.sin(a)); }
    return { pts, along };
  };
  const eye = round(K - 1, true), foot = round(0, false);
  const poly = [...L, ...eye.pts, ...R.slice().reverse(), ...foot.pts], side = (i) => h0 + long * u[i];
  const lam = [...L.map((_, i) => side(i)), ...eye.along.map((x) => h0 + long + x), ...R.map((_, i) => side(K - 1 - i)), ...foot.along.map((x) => h0 - x)];
  // (the frame: the middle of the outline's box, and its farthest point at 1. The coarser scrolls take the finest
  // one's frame, `ref`, so that a scroll does not change its size or its place when it is drawn with fewer points.)
  let cx, cy, far = 0;
  if (ref) ({ cx, cy, far } = ref.frame); else {
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const q of poly) { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); }
    cx = 0.5 * (x0 + x1); cy = 0.5 * (y0 + y1);
    for (const q of poly) far = Math.max(far, Math.hypot(q[0] - cx, q[1] - cy));
  }
  // (y down: the model's second direction is taken the other way where the scroll is laid, buildClocks)
  const own = (q) => [(q[0] - cx) / far, -(q[1] - cy) / far];
  const n = poly.length, tip = 2 * K + cap + (cap - 1) / 2, rungs = K + cap + 1, rl = new Float64Array(rungs);
  for (let k = 0; k < rungs; k++) rl[k] = lam[(tip + k) % n] / far;
  rl[0] = 0;
  return { K, cap, n, tip, rl, frame: { cx, cy, far }, u, spine: spine.map(own), half: half.map((h) => h / far), poly: poly.map(own), lam: Float64Array.from(lam, (x) => x / far), total: (h0 + long + h1) / far, long: long / far };
}
/**
 * Seven places of the scroll's frame: its middle, one reach either way along each of its two directions, one aslant,
 * and one more aslant the other way. A small scroll is carried to the screen by the first six alone (buildClocks
 * gives them as `nodes`, points of the model): the map of the second order that takes them where they go takes the
 * rest of the outline with it. The seventh says whether it may: where that map puts it is compared with where the
 * chart does (clocks-layout.js, fitMap).
 */
export const CLOCK_NODES = Object.freeze([[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [0.7, 0.7], [-0.75, -0.55]]);
/**
 * How much of a scroll there is at its size on the screen (its reach, css pixels): `clockBody`, the scroll itself, 0 a
 * round dot alone and 1 the scroll alone, the dot going as the scroll comes; and `clockEdge`, its outline, from nothing
 * to as wide and as strong as any. Both go with the size and neither has a step: his note of Fri 11 Dec 2026, 22:04,
 * "If I zoom out, the, the, the outline of the thing just appears and disappears". (Until then a scroll turned from a
 * dot into itself in the one frame that brought it past 4.2 px, and its outline came at 6 px and was whole at 8.)
 */
export const CLOCK_DOT = 4.2, CLOCK_WHOLE = 6, CLOCK_EDGE = 5, CLOCK_EDGED = 8.5;
const between = (px, a, b) => Math.max(0, Math.min(1, (px - a) / (b - a)));
export const clockBody = (px) => between(px, CLOCK_DOT, CLOCK_WHOLE);
export const clockEdge = (px) => between(px, CLOCK_EDGE, CLOCK_EDGED);
/**
 * The scroll: 72 points along its line. And the finer and the coarser ones the picture draws by a scroll's size on
 * the screen, the finest first: 144 points for one that fills the picture (a sphere of four copies), down to 12
 * for one a dozen pixels across, of which a fine tiling has hundreds. (The picture draws a smooth curve through
 * the points of a large one, clocks-outline.js, so that few are needed.)
 */
const FINEST = scrollOf(144, 15);
export const SCROLL = scrollOf(72, 9, FINEST);
export const SCROLLS = Object.freeze([FINEST, SCROLL, scrollOf(36, 7, FINEST), scrollOf(18, 5, FINEST), scrollOf(12, 3, FINEST)]);

// Area of the scroll polygon in its unit-reach frame (~1.0626 of a unit circle's pi).
const SCROLL_UNIT_AREA = (() => {
  const poly = SCROLL.poly;
  let a = 0;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i], q = poly[(i + 1) % poly.length];
    a += p[0] * q[1] - p[1] * q[0];
  }
  return Math.abs(a) / 2;
})();

const RIM_RAYS = 64;
const RIM_RAMP_STEPS = 6;
const toSrgb = (x) => (x <= 0.0031308 ? 12.92 * x : 1.055 * Math.pow(Math.max(0, x), 1 / 2.4) - 0.055);

/**
 * Fraction of a compact hyperbolic piece covered by its scroll of reach `r`. Zero on open pieces (funnels, flat,
 * spherical) or when any ray from `q` escapes to infinity. Used to match the merged rim band's optical density to the
 * tiling's own scrolls.
 */
export function clockRimCover(kind, p0, q, walls, r, fr = frameAt(kind, q)) {
  if (kind !== 'H' || !p0 || !q || !walls || !walls.length || !(r > 0)) return 0;
  const [a, b] = fr;
  let pieceArea = 0;
  for (let k = 0; k < RIM_RAYS; k++) {
    const th = (2 * Math.PI * k) / RIM_RAYS, c = Math.cos(th), sn = Math.sin(th);
    const u0 = c * a[0] + sn * b[0], u1 = c * a[1] + sn * b[1], u2 = c * a[2] + sn * b[2];
    let t = Infinity;
    for (const wl of walls) {
      const w = wl.w, nx = p0[0] - w[0], ny = p0[1] - w[1], nz = p0[2] - w[2];
      const pn = q[0] * nx + q[1] * ny - q[2] * nz, un = u0 * nx + u1 * ny - u2 * nz;
      if (un < 0 && pn < -un) {
        const at = Math.atanh(pn / -un);
        if (at < t) t = at;
      }
    }
    if (!Number.isFinite(t)) return 0;
    pieceArea += Math.cosh(Math.min(t, 12)) - 1;
  }
  pieceArea *= (2 * Math.PI) / RIM_RAYS;
  if (!(pieceArea > 1e-9)) return 0;
  const scrollArea = 2 * SCROLL_UNIT_AREA * (Math.cosh(r) - 1);
  return Math.max(0, Math.min(0.65, scrollArea / pieceArea));
}

/**
 * Radial merge profile for a closed hyperbolic disc or Klein chart where discrete scrolls and dots fade out before the
 * boundary circle. The weight w(r) = 1 - shown(px(r)) is the exact complement of the discrete copy's body + dot fade,
 * ramping smoothly from 0 at rStart (where dots begin to fade) to 1 at rFull (where dots end) and holding 1 cleanly
 * to Rpx so the rim's dust merges into a smooth circle with no jagged edge and no dark strip during motion.
 * (A radial view, `rim.view`: which of them and its number, rk and ra. It may end at its rim while the copies are large as yet, and
 * has no ring then, or one that has only begun.)
 */
export function clockRimRing(rim, reach, leastPx, dotFull, W = 0, H = 0) {
  if (!rim || !(rim.Rpx > 2) || !(reach > 0) || !(leastPx > 0) || !(dotFull > leastPx)) return null;
  const { cx, cy, Rpx, klein, view } = rim;
  const scale = reach * Rpx;
  const radiusAt = view ? (px) => { const to = radialLeastTo(view.rk, view.ra, px / scale); return to < Infinity ? Rpx * radialR(view.rk, view.ra, to) : Rpx; } : (px) => {
    const u = klein ? Math.pow(px / scale, 4 / 3) : (2 * px) / scale;
    return u >= 1 ? 0 : Rpx * Math.sqrt(Math.max(0, 1 - u));
  };
  const pxAt = view ? (r) => scale * radialLeast(view.rk, view.ra, radialRho(view.rk, view.ra, r / Rpx)) : (r) => {
    const rho = Math.min(1, r / Rpx), u = Math.max(0, 1 - rho * rho);
    return klein ? scale * Math.pow(u, 0.75) : 0.5 * scale * u;
  };
  const wAtPx = (px) => {
    const body = clockBody(px);
    const fade = Math.max(0, Math.min(1, (px - leastPx) / (dotFull - leastPx)));
    return (1 - body) * (1 - fade);
  };
  const pxStart = Math.min(dotFull, CLOCK_WHOLE);
  const rStart = radiusAt(pxStart);
  if (view && rStart >= Rpx) return null;
  const rFull = Math.max(rStart, radiusAt(leastPx)), cut = !!view && rFull >= Rpx;
  if (W > 0 && H > 0 && cornerFrom(cx, cy, W, H) < rStart - 2) return null;
  const w0 = rStart > 0 ? 0 : wAtPx(pxAt(0));
  const stops = [];
  if (rFull > rStart + 0.25) {
    for (let i = 0; i <= RIM_RAMP_STEPS; i++) {
      const f = i / RIM_RAMP_STEPS;
      const r = rStart + f * (rFull - rStart);
      const w = i === 0 ? w0 : i === RIM_RAMP_STEPS && !cut ? 1 : wAtPx(pxAt(r));
      stops.push({ r, w });
    }
  } else if (rStart === 0 && rFull === 0) {
    stops.push({ r: 0, w: w0 }, { r: Rpx, w: 1 });
  } else {
    stops.push({ r: rStart, w: w0 }, { r: Math.min(Rpx, Math.max(rStart + 0.25, rFull)), w: 1 });
  }
  if (Rpx > stops[stops.length - 1].r + 1e-4) stops.push({ r: Rpx, w: 1 });
  return { cx, cy, Rpx, rStart, stops, least: view ? 0 : RIM_LEAST };
}
/**
 * The least of a piece that the ring takes for covered, however little of it the scroll is: at the rim of the disc and of Klein's the ring is a strip of a few px,
 * and one as dark as the ground was the gap that it is there to fill. A radial view's is a seventh of the radius wide on oooooo, whose scroll covers a fiftieth of its
 * piece, and stands beside the scrolls themselves: it has what they have.
 */
const RIM_LEAST = 0.16;

/** The stage's ground `bg` (0..255), or the theme's own where none is known; and the ink of a scroll's outline, 0..1. */
const groundOf = (bg, dark) => (bg && bg.length >= 3 ? bg : (dark ? [19, 19, 23] : [255, 255, 255]));
const TINT_DARK = [1, 1, 1], TINT_LIGHT = [20 / 255, 30 / 255, 45 / 255];
/**
 * How strong a scroll's colour is where its band is empty: the copy's own ink, laid this thin on the ground; where the
 * band is full it is that ink whole. His note of Tue 22 Dec 2026, 11:56: "maybe the clocks should have less of a
 * contrast. So, right now it's going from bright blue to faded black; maybe have them similar, closer in intensity to
 * each other." (Until then the empty part was one gray under every colour, a tenth of white on the dark ground: L* 18
 * against the azure's 68, and by day 93. Now it is 42, and by day 81, in the scroll's own hue: the two ends stand half as
 * far apart. At 0.4 the empty part still read as a shadow; at 0.6 the front of a scroll of 20 px was hard to find.)
 */
export const CLOCK_FAINT = 0.55;
/** How strong a scroll is in the mean that is full for the part `part` of its band: the strength of a dot, and of the rim. */
export const clockStrength = (part) => CLOCK_FAINT + (1 - CLOCK_FAINT) * part;
/**
 * And in which ink, of a kind of copy as clocks-paint.js, kindsAt, has it: its own, or where its empty part is of another colour the two by how much there is of each. (In its own alone all the dots, and the rim with them, would change their colour at a stroke
 * as the round turns.)
 */
export function clockMeanInk({ ink, empty = ink, part }) {
  if (empty === ink) return ink;
  const much = part / clockStrength(part);
  return [0, 1, 2].map((c) => much * ink[c] + (1 - much) * empty[c]);
}

/**
 * Target sRGB [r, g, b] (0..255) for the merged hyperbolic rim continuum at full merge weight w = 1: optical
 * linear-light average of the classes' scrolls and dots, and of the empty ones' outlines, over the stage ground.
 * (`cover`: how much of a piece its scroll covers; `least`: what is taken for it at the least, clockRimRing's word)
 */
export function clockRimColor(cls, dark, bg, cover, least = RIM_LEAST) {
  if (!cls || !cls.length) return null;
  const g = groundOf(bg, dark), tint = dark ? TINT_DARK : TINT_LIGHT, outline = dark ? 0.18 : 0.27, out = [0, 0, 0];
  for (let v = 0; v < cls.length; v++) {
    const { part } = cls[v], ink = clockMeanInk(cls[v]);
    const wInk = clockStrength(part);
    const wTint = outline * (1 - part);
    const wBg = Math.max(0, 1 - wInk - wTint);
    for (let c = 0; c < 3; c++) out[c] += toLin(wInk * ink[c] + wTint * tint[c] + wBg * (g[c] / 255));
  }
  const f = Math.max(least, Math.min(0.45, cover || 0));
  for (let c = 0; c < 3; c++) out[c] = Math.round(255 * Math.max(0, Math.min(1, toSrgb(toLin(g[c] / 255) * (1 - f) + (out[c] / cls.length) * f))));
  return out;
}

/** The stretch of the band that is full at the part `ph` of the period (0 to 1), as shares of its length: [from, to]. */
export function fillSpan(ph) {
  const q = frac(ph);
  return q < 0.5 ? [0, 2 * q] : [2 * q - 1, 1];
}
/** How much of the band is full at the part `ph` of the period: 0 at the turn of the period, 1 half way. */
export const fillShare = (ph) => { const [a, b] = fillSpan(ph); return b - a; };

/** Normalized sRGB [r, g, b] (0..1) of the empty part of a scroll of the colour `ink` on the stage ground `bg` (0..255). */
export function emptyRgbOf(ink, bg, dark) {
  const g = groundOf(bg, dark), a = CLOCK_FAINT;
  return [
    (g[0] / 255) * (1 - a) + ink[0] * a,
    (g[1] / 255) * (1 - a) + ink[1] * a,
    (g[2] / 255) * (1 - a) + ink[2] * a,
  ];
}

/** Linear-light mix of `emptyRgb` and `ink` (both normalized 0..1 sRGB) at fullness fraction `a` in [0, 1]. */
export function clockMixRgb(emptyRgb, ink, a) {
  if (!(a > 0)) return emptyRgb;
  if (a >= 1) return ink;
  const w = 1 - a;
  return [
    Math.max(0, Math.min(1, lightOut(w * lightIn(emptyRgb[0]) + a * lightIn(ink[0])))),
    Math.max(0, Math.min(1, lightOut(w * lightIn(emptyRgb[1]) + a * lightIn(ink[1])))),
    Math.max(0, Math.min(1, lightOut(w * lightIn(emptyRgb[2]) + a * lightIn(ink[2])))),
  ];
}

/**
 * Time-averaged fullness profile along [0, 1] of the scroll band over a trailing shutter exposure
 * [t - (1 + soft) * open, t], where `ph` is frac(t / period - offset) and `dPhi` = open / period.
 * Returns `{ solids: [[s0, s1], ...], slices: [{ s0, s1, a, dir }], part }`.
 */
export function fillSweep(ph, dPhi, soft = 0, nSlices = 12) {
  const sf = soft > 0 ? Math.min(1, soft) : 0;
  const U = 1 + sf;
  const spanPhi = dPhi > 0 ? U * dPhi : 0;
  if (!(spanPhi > 1e-6)) {
    const [a, b] = fillSpan(ph);
    return { solids: b - a > 1e-6 ? [[a, b]] : [], slices: [], part: b - a };
  }
  const phiTop = frac(ph);
  const clampedSpan = Math.min(spanPhi, 1);
  const phiBot = phiTop - clampedSpan;
  const effDPhi = clampedSpan / U;
  const pieces = [];
  for (let h = Math.ceil(phiTop * 2) - 1; 0.5 * (h + 1) > phiBot + 1e-12; h--) {
    const hi = Math.min(phiTop, 0.5 * (h + 1));
    const lo = Math.max(phiBot, 0.5 * h);
    if (!(hi > lo + 1e-12)) continue;
    const uA = (phiTop - hi) / effDPhi;
    const uB = (phiTop - lo) / effDPhi;
    const isFill = ((h % 2) + 2) % 2 === 0;
    const fLo = Math.max(0, Math.min(1, 2 * (lo - 0.5 * h)));
    const fHi = Math.max(0, Math.min(1, 2 * (hi - 0.5 * h)));
    const w = exposureShare(uB, sf) - exposureShare(uA, sf);
    pieces.push({ uA, uB, isFill, fLo, fHi, w });
  }
  const alphaAt = (s) => {
    let sum = 0;
    for (let i = 0; i < pieces.length; i++) {
      const p = pieces[i];
      if (p.isFill) {
        if (s <= p.fLo) sum += p.w;
        else if (s < p.fHi) {
          const u = p.uA + ((p.fHi - s) / (p.fHi - p.fLo)) * (p.uB - p.uA);
          sum += exposureShare(u, sf) - exposureShare(p.uA, sf);
        }
      } else {
        if (s >= p.fHi) sum += p.w;
        else if (s > p.fLo) {
          const u = p.uA + ((p.fHi - s) / (p.fHi - p.fLo)) * (p.uB - p.uA);
          sum += exposureShare(p.uB, sf) - exposureShare(u, sf);
        }
      }
    }
    return Math.max(0, Math.min(1, sum));
  };
  const rawPts = [0, 1];
  for (let i = 0; i < pieces.length; i++) rawPts.push(pieces[i].fLo, pieces[i].fHi);
  rawPts.sort((x, y) => x - y);
  const pts = [rawPts[0]];
  for (let i = 1; i < rawPts.length; i++) if (rawPts[i] - pts[pts.length - 1] > 1e-7) pts.push(rawPts[i]);

  const solids = [], ramps = [];
  let maxRampSpan = 0;
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i], b = pts[i + 1], d = b - a;
    if (!(d > 1e-6)) continue;
    const a0 = alphaAt(a + 1e-6 * d), aM = alphaAt(0.5 * (a + b)), a1 = alphaAt(b - 1e-6 * d);
    if (a0 <= 1e-6 && aM <= 1e-6 && a1 <= 1e-6) continue;
    if (a0 >= 1 - 1e-6 && aM >= 1 - 1e-6 && a1 >= 1 - 1e-6) {
      if (solids.length && Math.abs(solids[solids.length - 1][1] - a) <= 1e-6) solids[solids.length - 1][1] = b;
      else solids.push([a, b]);
    } else {
      ramps.push([a, b]);
      if (d > maxRampSpan) maxRampSpan = d;
    }
  }
  const slices = [];
  for (let r = 0; r < ramps.length; r++) {
    const [a, b] = ramps[r], d = b - a;
    const k = Math.max(1, Math.min(nSlices, Math.ceil((nSlices * d) / Math.max(1e-6, maxRampSpan))));
    for (let i = 0; i < k; i++) {
      const s0 = a + (i / k) * d, s1 = a + ((i + 1) / k) * d;
      const v0 = alphaAt(s0 + 1e-6 * (s1 - s0)), v1 = alphaAt(s1 - 1e-6 * (s1 - s0));
      const av = alphaAt(0.5 * (s0 + s1));
      if (av > 1e-4) slices.push({ s0, s1, a: av, dir: v1 > v0 + 1e-6 ? 1 : v0 > v1 + 1e-6 ? -1 : 0 });
    }
  }
  slices.sort((x, y) => x.a - y.a);
  let part = 0;
  const Q = 16;
  let prevShare = 0;
  for (let i = 0; i < Q; i++) {
    const uNext = ((i + 1) / Q) * U, sh = i + 1 < Q ? exposureShare(uNext, sf) : 1;
    const uMid = ((i + 0.5) / Q) * U;
    part += (sh - prevShare) * fillShare(phiTop - uMid * effDPhi);
    prevShare = sh;
  }
  return { solids, slices, part };
}

/**
 * The same profile for a copy whose round runs backwards, at its part `ph` of the period: in the moments before now
 * it was at later parts, ph + u dPhi. The band at the part 1 − q is the band at q end for end (fillSpan), so this is
 * the profile of a copy that runs on from the part 1 − ph, end for end.
 */
export function fillSweepBack(ph, dPhi, soft = 0, nSlices = 12) {
  const f = fillSweep(1 - ph, dPhi, soft, nSlices);
  return {
    solids: f.solids.map(([a, b]) => [1 - b, 1 - a]).reverse(),
    slices: f.slices.map(({ s0, s1, a, dir }) => ({ s0: 1 - s1, s1: 1 - s0, a, dir: -dir })),
    part: f.part,
  };
}

/** Convert a normalized `fillSweep` result into ladder rung coordinates for scroll model `M`. */
export function sweepRungs(sweep, M = SCROLL) {
  const solids = sweep.solids.map(([a, b]) => [rungAt(M, a * M.total), rungAt(M, b * M.total)]);
  const slices = sweep.slices.map(({ s0, s1, a, dir }) => ({
    r0: rungAt(M, s0 * M.total),
    r1: rungAt(M, s1 * M.total),
    a,
    dir,
  }));
  return { solid: solids.length === 1 ? solids[0] : null, solids, slices, part: sweep.part };
}

/** Where on the scroll's ladder the distance `level` along the band is: a rung's number, or a place between two. */
function rungAt(M, level) {
  const rl = M.rl, last = rl.length - 1;
  if (!(level > 0)) return 0;
  if (level >= M.total) return last;
  let lo = 0, hi = last;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (rl[mid] <= level) lo = mid; else hi = mid; }
  return lo + (level - rl[lo]) / (rl[lo + 1] - rl[lo]);
}
/**
 * The full part of a scroll at the part `ph` of the period, as two places on the scroll's ladder: [from, to], each
 * a rung's number or a place between two rungs (from the foot's tip, 0, to the eye's, K + cap). null when nothing
 * is full. The full part is what lies between the two: along the outline's left side from the point tip + from to
 * the point tip + to, across, and back along the right side from tip − to to tip − from (clocks-layout.js carries the
 * outline to the screen once and reads every copy's full part off it by this).
 */
export function fillRungs(ph, M = SCROLL) {
  const [f0, f1] = fillSpan(ph);
  if (!(f1 - f0 > 1e-6)) return null;
  return [rungAt(M, f0 * M.total), rungAt(M, f1 * M.total)];
}
/** The point of the outline at the place s round it (a point's number, or a place between two; counted round). */
export function outlineAt(M, s) {
  const n = M.n, i = Math.floor(s), t = s - i, a = M.poly[((i % n) + n) % n];
  if (!(t > 0)) return a;
  const b = M.poly[(((i + 1) % n) + n) % n];
  return [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])];
}
/** The full part as a polygon in the scroll's frame ([] when nothing is full). */
export function fillPoly(ph, M = SCROLL) {
  const span = fillRungs(ph, M), out = [];
  if (!span) return out;
  const run = (a, b) => {
    out.push(outlineAt(M, a));
    for (let i = Math.floor(a) + 1; i < b; i++) out.push(outlineAt(M, i));
    if (b > a) out.push(outlineAt(M, b));
  };
  run(M.tip + span[0], M.tip + span[1]);
  run(M.tip - span[1], M.tip - span[0]);
  return out;
}

/** Whether the point (x, y) of the scroll's frame lies in the scroll. */
export const inScroll = (x, y, M = SCROLL) => insidePoly(M.poly, x, y);
/**
 * How far along the band the point (x, y) of the scroll's frame is, as a share of the band's length from the tip of
 * its round end at the foot (0) to the tip of the one at the eye (1): by the nearest point of the middle line, and
 * past an end of that line by how far the point stands on along it.
 */
export function alongScroll(x, y, M = SCROLL) {
  const sp = M.spine, u = M.u, K = M.K, h0 = M.half[0];
  let best = Infinity, at = 0, seg = 0, part = 0;
  for (let i = 0; i + 1 < K; i++) {
    const a = sp[i], b = sp[i + 1], dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy;
    const t = l2 > 0 ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / l2)) : 0;
    const d = Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy);
    if (d < best) { best = d; at = u[i] + t * (u[i + 1] - u[i]); seg = i; part = t; }
  }
  let lam = h0 + M.long * at;
  const past = (i, j, sign) => { const a = sp[i], b = sp[j], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return (sign * ((x - (sign > 0 ? b[0] : a[0])) * (b[0] - a[0]) + (y - (sign > 0 ? b[1] : a[1])) * (b[1] - a[1]))) / l; };
  if (seg === 0 && part <= 0) lam = h0 - Math.max(0, past(0, 1, -1));
  else if (seg === K - 2 && part >= 1) lam = h0 + M.long + Math.max(0, past(K - 2, K - 1, 1));
  return Math.max(0, Math.min(1, lam / M.total));
}

// ---------------------------------------------------------------------------------------------------------------
// The three geometries: a point of the model, the two directions at it, and the way out from it.
export const clockDist = (kind, a, b) => (kind === 'H' ? Math.acosh(Math.max(1, -mink(a, b)))
  : kind === 'S' ? Math.acos(Math.max(-1, Math.min(1, dot3(a, b)))) : Math.sqrt((a[0] - b[0]) * (a[0] - b[0]) + (a[1] - b[1]) * (a[1] - b[1])));

/** Two unit directions at the point x, at right angles: [a, b] (as vectors of the model's own space). */
export function frameAt(kind, x) {
  if (kind === 'E') return [[1, 0, 0], [0, 1, 0]];
  const ip = kind === 'H' ? mink : dot3, sgn = kind === 'H' ? 1 : -1;
  // (the part of a vector e that lies along the surface at x: e + s <e, x> x, with <x, x> = -1 on the hyperboloid, 1 on the sphere)
  const along = (e) => { const k = sgn * ip(e, x); return [e[0] + k * x[0], e[1] + k * x[1], e[2] + k * x[2]]; };
  const unit = (v) => { const l = Math.sqrt(Math.max(1e-300, ip(v, v))); return [v[0] / l, v[1] / l, v[2] / l]; };
  const seed = kind === 'S' && Math.abs(x[0]) > 0.9 ? [0, 1, 0] : [1, 0, 0];
  const a = unit(along(seed));
  let b = along(kind === 'S' && Math.abs(x[1]) > 0.9 ? [0, 0, 1] : (seed[0] ? [0, 1, 0] : [0, 0, 1]));
  const k = ip(b, a);
  b = unit([b[0] - k * a[0], b[1] - k * a[1], b[2] - k * a[2]]);
  return [a, b];
}

/** The point at (u, v) from x: the distance hypot(u, v) along the direction u a + v b. */
export function outFrom(kind, x, fr, u, v) {
  const [a, b] = fr;
  if (kind === 'E') return [x[0] + u * a[0] + v * b[0], x[1] + u * a[1] + v * b[1], 1];
  const rho = Math.sqrt(u * u + v * v);
  if (!(rho > 1e-12)) return x.slice();
  return step(kind, x, [(u * a[0] + v * b[0]) / rho, (u * a[1] + v * b[1]) / rho, (u * a[2] + v * b[2]) / rho], rho);
}

/** The other way round: where the point y stands as seen from x, (u, v) with hypot(u, v) its distance. */
export function seenFrom(kind, x, fr, y) {
  const [a, b] = fr;
  if (kind === 'E') return [(y[0] - x[0]) * a[0] + (y[1] - x[1]) * a[1], (y[0] - x[0]) * b[0] + (y[1] - x[1]) * b[1]];
  const ip = kind === 'H' ? mink : dot3, rho = clockDist(kind, x, y);
  if (!(rho > 1e-12)) return [0, 0];
  const s = kind === 'H' ? Math.sinh(rho) : Math.sin(rho);
  return [(rho * ip(y, a)) / s, (rho * ip(y, b)) / s];
}

// ---------------------------------------------------------------------------------------------------------------
/**
 * How far the point x is from the wall between p0 and its copy w (the line of the points as far from the one as
 * from the other), on p0's side of it; less than nothing beyond it.
 */
export function wallDist(kind, p0, w, x) {
  const ax = p0[0] - w[0], ay = p0[1] - w[1];
  if (kind === 'E') { const l = Math.sqrt(ax * ax + ay * ay) || 1e-300; return ((x[0] - 0.5 * (p0[0] + w[0])) * ax + (x[1] - 0.5 * (p0[1] + w[1])) * ay) / l; }
  const az = p0[2] - w[2];
  if (kind === 'S') { const l = Math.sqrt(ax * ax + ay * ay + az * az) || 1e-300; return Math.asin(Math.max(-1, Math.min(1, (x[0] * ax + x[1] * ay + x[2] * az) / l))); }
  return Math.asinh((x[0] * ax + x[1] * ay - x[2] * az) / Math.sqrt(Math.max(1e-300, ax * ax + ay * ay - az * az)));
}

/**
 * How much room the point x has in the piece round p0: its distance to the nearest wall; negative outside the piece.
 * `edge(x)`: more room there is not, whatever the walls say (a frieze's strip has edges that are no walls).
 *
 * (Until 11 Dec 2026 this was half of how much nearer x is to p0 than to the wall's copy of p0, which is the
 * distance to the wall only on the line through the two, and less everywhere else: no place had more of it than p0
 * itself. Every scroll stood on its piece's own point, however near a wall that was, and was sized by it: on 4∗2
 * a scroll was 0.38 of what its piece has room for, on 3∗4 0.17. His note of that day, 18:30: "in the four star
 * two, the clocks animation, there's a lot of empty space, too much".)
 */
export function roomAt(kind, p0, walls, x, edge = null) {
  let least = edge ? edge(x) : Infinity;
  for (const wl of walls) { const d = wallDist(kind, p0, wl.w, x); if (d < least) least = d; }
  return least;
}

/**
 * How a place of the piece is weighed when a scroll's place is found (roomiest): by its room to the power
 * ROOM_POWER, and by how near p0 it is (a bell ROOM_NEAR of the piece's reach wide), on a grid of ROOM_GRID steps
 * each way from p0. The piece's reach is ROOM_REACH times how far it goes from p0 in most directions (three in
 * four of ROOM_RAYS), and no more than ROOM_FAR on the hyperbolic plane, where a piece may go on for ever.
 */
const ROOM_POWER = 8, ROOM_NEAR = 0.3, ROOM_GRID = 24;
export const ROOM_RAYS = 32;
const ROOM_REACH = 1.5, ROOM_FAR = 3.5;
/** A flat piece open to more than this much of the directions round its own point goes on for ever (radians; a closed piece is open to nothing, up to rounding; the narrowest rosette's wedge the page takes is of some degrees). */
export const ROOM_OPEN = 1e-6;

/**
 * How far the piece round p0 goes from p0, straight out in each of ROOM_RAYS directions: where the way out meets
 * the first wall (Infinity where it meets none). Each is a continuous measure of the piece's shape: a wall that
 * comes into the list as a slider moves comes in at a corner of the piece, where the way out already ended.
 */
export function pieceRays(kind, p0, walls, edge = null, fr = frameAt(kind, p0)) {
  const out = new Array(ROOM_RAYS).fill(Infinity), [a, b] = fr;
  for (let k = 0; k < ROOM_RAYS; k++) {
    const th = (2 * Math.PI * k) / ROOM_RAYS, c = Math.cos(th), sn = Math.sin(th);
    const u = combine3(c, a, sn, b);
    let t = Infinity;
    for (const wl of walls) {
      const w = wl.w, nx = p0[0] - w[0], ny = p0[1] - w[1], nz = p0[2] - w[2];
      let at = Infinity;
      if (kind === 'E') { const un = u[0] * nx + u[1] * ny; if (un < 0) at = (nx * nx + ny * ny) / (-2 * un); }
      else if (kind === 'S') at = Math.atan2(p0[0] * nx + p0[1] * ny + p0[2] * nz, -(u[0] * nx + u[1] * ny + u[2] * nz));
      else { const pn = p0[0] * nx + p0[1] * ny - p0[2] * nz, un = u[0] * nx + u[1] * ny - u[2] * nz; if (un < 0 && pn < -un) at = Math.atanh(pn / -un); }
      if (at < t) t = at;
    }
    // (a frieze's strip: its two edges are no walls, and end the way out all the same)
    if (edge && kind === 'E' && Math.abs(u[1]) > 1e-12) { const half = edge(p0) + Math.abs(p0[1]), at = (half - Math.sign(u[1]) * p0[1]) / Math.abs(u[1]); if (at < t) t = at; }
    out[k] = t;
  }
  return out;
}

/**
 * How much of the directions round p0 the piece is open to (radians, 0 to 2 pi): the ways out from p0 that meet no
 * wall. Nothing for a piece that is closed in, and for one whose only ways out are cusps; a rosette's wedge is open
 * to its own angle, a surface with a funnel to the angle the funnel's far edge is seen under. Exact, and it
 * changes by degrees as a slider moves (a funnel that closes to a cusp goes to nothing): each wall hides an arc of
 * the directions, centred on the way straight at it.
 */
export function openAngle(kind, p0, walls, fr = frameAt(kind, p0)) {
  if (kind === 'S' || !walls.length) return kind === 'S' ? 0 : 2 * Math.PI;
  const [a, b] = fr, arcs = [];
  for (const wl of walls) {
    const w = wl.w, n = [p0[0] - w[0], p0[1] - w[1], p0[2] - w[2]];
    const ip = kind === 'H' ? mink : (u, v) => u[0] * v[0] + u[1] * v[1];
    // (the way out u meets the wall where <u, n> < -<p0, n>; on the plane <p0, n> counts for nothing: half of the ways)
    const na = ip(a, n), nb = ip(b, n), rho = Math.hypot(na, nb), pn = kind === 'H' ? ip(p0, n) : 0;
    if (!(rho > 1e-300) || pn >= rho) continue;
    const mid = Math.atan2(-nb, -na), half = Math.acos(Math.max(-1, Math.min(1, pn / rho)));
    arcs.push([mid - half, mid + half]);
  }
  if (!arcs.length) return 2 * Math.PI;
  // (the arcs, each begun in [0, 2 pi), laid end to end once round)
  const TAU = 2 * Math.PI, list = arcs.map(([lo, hi]) => { const s0 = ((lo % TAU) + TAU) % TAU; return [s0, s0 + (hi - lo)]; }).sort((x, y) => x[0] - y[0]);
  let covered = 0, end = list[0][0];
  const first = list[0][0];
  for (const [lo, hi] of [...list, ...list.map(([lo, hi]) => [lo + TAU, hi + TAU])]) {
    if (lo >= first + TAU) break;
    const from = Math.max(lo, end), to = Math.min(hi, first + TAU);
    if (to > from) { covered += to - from; end = to; }
  }
  return Math.max(0, TAU - covered);
}

/**
 * Where a scroll stands in the piece round p0: { q, room }, the middle of the piece's room. Every place of the
 * piece within reach of p0 is weighed by its room (its distance to the nearest wall) raised to a power, and by how
 * near p0 it is; q is where the weights balance, as p0 sees the places (straight out from it, by distance and
 * direction). `most`: room beyond this is of no use to a scroll, and weighs no more.
 *
 * Why not the place with the most room. On the hyperbolic plane a piece often has two places with nearly the same
 * room (3333 has, under its Length slider), and which of them has more changes from one step of a slider to the
 * next: the scroll would leap between them (0.8 of its reach in one step, when this was tried on 11 Dec 2026). A
 * balance of weights moves as the piece's shape does. Between two such places it would stand in the neck, where
 * there is less room than at either: the weight for nearness to p0 keeps it at the nearer of the two.
 *
 * Nothing here may be read off the list of walls as a list: walls come into it and go out of it as a slider moves,
 * far from p0, and a measure that takes the farthest of them leaps when one does (the first cut of this did, at
 * 117 of 258 sweeps of the sliders). The reach is read off the piece's shape (pieceRays).
 *
 * A piece that goes on for ever (a rosette's wedge on the plane, a surface with a funnel) has no middle: its scroll
 * stands on p0, as it did. Whether a piece goes on for ever is a fact of its surface, and the caller says so
 * (`open`): on the hyperbolic plane it cannot be read off the walls, because a large piece's list of walls may
 * lack some (a surface of several handles), and what it lacks changes as a slider moves: a piece judged open by
 * its walls leapt between its point and its balance on ooo, oooo and o2222. On the plane a piece's walls are all
 * there, and a wedge that is open by its walls (openAngle) is taken as open whatever the caller said.
 *
 * What it gives (11 Dec 2026, 43 surfaces as they open): 0.93 of the most room any place of the piece has, or
 * more, and 0.98 in the middle of the list; standing on p0 gave 0.15 at the least (3∗4), 0.40 on 4∗2, and 0.90 in
 * the middle.
 */
export function roomiest(kind, p0, walls, edge = null, most = Infinity, open = false, turn = 0) {
  const fix = (x) => fixPoint(kind, x), room = (x) => roomAt(kind, p0, walls, x, edge);
  const here = room(p0);
  if (!walls.length) return { q: p0.slice(), room: here };
  // Sample the same grid after a diagonal Cut of 2222. As in lay(),
  // the scroll's y axis points down, so its turn is negative in the plane.
  const c = Math.cos(turn), sn = Math.sin(turn);
  const fr = turn ? [[c, -sn, 0], [sn, c, 0]] : frameAt(kind, p0);
  // (a frieze's strip has edges that are no walls, and is closed in by them)
  if (open || (kind === 'E' && !edge && openAngle(kind, p0, walls, fr) > ROOM_OPEN)) return { q: p0.slice(), room: here };
  const rays = pieceRays(kind, p0, walls, edge, fr).sort((x, y) => x - y);
  const third = rays[Math.floor(0.75 * ROOM_RAYS)];
  const far = Math.min(kind === 'S' ? 0.9 * Math.PI : kind === 'H' ? ROOM_FAR : Infinity, ROOM_REACH * third);
  if (!(far > 0) || !Number.isFinite(far)) return { q: p0.slice(), room: here };
  const s = far / ROOM_GRID, bell = -1 / (2 * ROOM_NEAR * ROOM_NEAR * far * far);
  let su = 0, sv = 0, sw = 0;
  for (let i = -ROOM_GRID; i <= ROOM_GRID; i++) for (let j = -ROOM_GRID; j <= ROOM_GRID; j++) {
    const u = i * s, v = j * s, rho = Math.sqrt(u * u + v * v) / far;
    if (rho >= 1) continue;
    const r = Math.min(most, room(fix(outFrom(kind, p0, fr, u, v))));
    if (!(r > 0)) continue;
    // (a place near the rim of the reach counts for less, so that none comes in or goes out all at once)
    const t = rho > 0.8 ? (1 - rho) / 0.2 : 1, w = Math.pow(r, ROOM_POWER) * t * t * (3 - 2 * t) * Math.exp(bell * (u * u + v * v));
    su += w * u; sv += w * v; sw += w;
  }
  if (!(sw > 0) || !(here > 0)) return { q: p0.slice(), room: here };
  const du = su / sw, dv = sv / sw, q = fix(outFrom(kind, p0, fr, du, dv)), got = room(q);
  // A piece with arms that go on for ever (three mirrors with three open ends between them, ∗|∗|∗) has its balance
  // between the arms, near a wall or beyond one. So the scroll goes the whole way from p0 to the balance only where
  // the balance has as much room as p0, none of the way where it has half as much or less, and a part of the way in
  // between: by degrees, with no place where one answer gives way to another all at once. (The way from p0 to the
  // balance is straight, and a piece's walls are straight: it stays inside.)
  const share = got / here;
  if (share <= 0.5) return { q: p0.slice(), room: here };
  const lam = smooth((share - 0.5) / 0.5);
  if (lam >= 1) return { q, room: got };
  const y = fix(outFrom(kind, p0, fr, lam * du, lam * dv));
  return { q: y, room: room(y) };
}

/**
 * Distant BFS walls in hyperbolic multi-cut pieces can accumulate floating-point drift along opposite paths so
 * w_i * w_j drifts noticeably from I, turning finite/discrete walks into overlapping ghost copies. Enforce
 * exact Minkowski-orthonormal inverse pairing among approximate-inverse wall pairs.
 */
function pairWalls(walls, p0, N, mulTab) {
  const used = new Uint8Array(walls.length);
  const nearI = (P) => {
    if (P[8] >= 1.05 || Math.abs(P[0] + P[4] + P[8] - 3) >= 0.02) return false;
    for (let k = 0; k < 9; k++) if (Math.abs(P[k] - I3[k]) >= 0.15) return false;
    return true;
  };
  for (let i = 0; i < walls.length; i++) {
    if (nearI(mul3(walls[i].g, walls[i].g)) && mulTab[walls[i].vi * N + walls[i].vi] === 0) used[i] = 1;
  }
  for (let i = 0; i < walls.length; i++) {
    if (used[i]) continue;
    let bestJ = -1, bestT = 1.05;
    for (let j = i + 1; j < walls.length; j++) {
      if (used[j]) continue;
      if (mulTab[walls[i].vi * N + walls[j].vi] !== 0) continue;
      const P = mul3(walls[i].g, walls[j].g);
      if (P[8] < bestT && nearI(P)) { bestT = P[8]; bestJ = j; }
    }
    if (bestJ >= 0) {
      used[i] = used[bestJ] = 1;
      const wi = walls[i], wj = walls[bestJ];
      const keepI = wi.g[8] <= wj.g[8];
      const src = keepI ? wi : wj, dst = keepI ? wj : wi;
      // (a far one is kept as it is: see the walk below, and hyp.js, tidyHigh. Made neat, the walls of eight handles to copies ten units away lost all their digits)
      if (src.g[8] <= 512) src.g = tidyH(src.g);
      src.w = fixPoint('H', apply3(src.g, p0));
      dst.g = invIso('H', src.g);
      dst.gInv = src.g.slice();
      dst.w = fixPoint('H', apply3(dst.g, p0));
      src.gInv = dst.g.slice();
    }
  }
}

/** buildClocks for the piece `base` of a surface (fluid-domain.js, baseFluidDomain), with what the piece says of its plane and of its open ends. */
export function clocksOn(base, grp, tc) {
  const flat = base.kind === 'E' && !base.rosette ? { e1: base.e1, e2: base.e2, inv: base.inv, frieze: !!base.frieze, stripHalf: base.stripHalf || 0, scrollAngle: base.scrollAngle } : null;
  return buildClocks(grp, tc, flat, !!(base.rosette || base.hasFunnel), base.rosette ? [0.5 * base.rosette.cell, 0.5 * base.rosette.cell, 1] : null);
}
/**
 * The print's own account of a surface's piece.
 *   grp: tcGroup(base) of the surface's own piece (kind, p0, faces: the symmetries across its walls, scale).
 *   tc:  the assignment's plan on that piece (tc-kernel.js, tcPlan(...).tc), or null where none is on.
 *   flat: a flat surface's lattice ({ e1, e2, inv, frieze, stripHalf }), so that a point far off is found without a
 *         long walk; and a frieze's strip, which the scroll stays in (the strip lies along y = 0, stripHalf either way).
 *   open: the piece goes on for ever (a rosette's wedge; a surface with a funnel or a half-funnel: the fluid's own
 *         piece says so, `rosette` and `hasFunnel`). Its scroll stands on the piece's own point (roomiest).
 *   middle: the middle of a rosette's square, on which its picture opens: where the one scroll of the bare plane stands.
 * Gives { kind, p0, walls: [{ g, gInv, w, vi }], N, n, m, period, vals, mul, flow, step, beats (the plan's: what each copy does within a beat, which `period` is), q, r, fr, bodies: the scroll's outline
 * as points of the model at the home copy, one for each of SCROLLS (fine to coarse), nodes: CLOCK_NODES there, tc
 * (what tcLocate reads a point's copy from) }, or null.
 */
export function buildClocks(grp, tc = null, flat = null, open = false, middle = null) {
  // (a surface with no symmetry at all, the sphere 1 or the rosette 1•, has one copy, the whole of it, and no wall:
  // its one scroll stands at the sphere's point, and on the plane in the middle. The plane's own point is there to tell the
  // wedges of a rosette by, 1.34 above the middle: until Fri 25 Dec 2026 the scroll stood on it, and the picture's top cut it off)
  if (!grp || !grp.faces || (!grp.faces.length && grp.kind === 'H')) return null;
  const kind = grp.kind, p0 = Array.from(grp.p0), on = !!(tc && tc.walls && tc.walls.length >= grp.faces.length);
  const walls = on
    ? tc.walls.map((wl) => ({ g: Array.from(wl.g), gInv: Array.from(wl.gInv), w: Array.from(wl.w), vi: wl.vi }))
    : grp.faces.map((M) => ({ g: Array.from(M), gInv: invIso(kind, M), w: fixPoint(kind, apply3(M, p0)), vi: 0 }));
  const N = on ? tc.N : 1, vals = on ? tc.vals : [{ p: [0], t: 0 }], mulTab = on ? tc.mul : new Int16Array([0]);
  if (kind === 'H') pairWalls(walls, p0, N, mulTab);
  const edge = kind === 'E' && flat && flat.frieze && flat.stripHalf > 0 ? (x) => flat.stripHalf - Math.abs(x[1]) : null;
  const most = kind === 'S' ? CLOCK_SPHERE_MOST : kind === 'H' ? CLOCK_HYP_MOST : Infinity;
  const turn = flat?.scrollAngle || 0;
  let found = middle && !walls.length ? { q: middle, room: Infinity } : roomiest(kind, p0, walls, edge, most / CLOCK_FILL, open === true, turn);
  // A frieze's strip lies along y = 0. Where the scroll has as much room on the middle line of the strip as where
  // the balance put it, it stands on that line, as the Jets' band stands in the middle of the picture. His note of
  // Fri 11 Dec 2026, 22:11: "The star Infinity Infinity Clocks visualization is not centered. It should be
  // centered similar to the jets." (The balance is taken round the piece's own point, which may be anywhere in the
  // strip's height: on ∗∞∞ the scrolls stood half-way down the lower half, with less room than the middle has.)
  // Not where the line is a mirror or runs through the middle of a half turn: the scroll has no room on it.
  if (edge && Math.abs(found.q[1]) > 1e-12) {
    const mid = [found.q[0], 0, 1], there = roomAt(kind, p0, walls, mid, edge);
    if (there >= found.room - 1e-9) found = { q: mid, room: there };
  }
  const q = found.q;
  // (on a sphere a scroll reaches no farther than a third of the way round, whatever room its piece has; on a
  // plane with no wall, as far as the piece's own length)
  const free = !walls.length;
  const room = kind === 'S' ? Math.min(found.room, CLOCK_SPHERE_MOST / CLOCK_FILL) : free ? (grp.scale || 1) : found.room;
  if (!(room > 0) || !Number.isFinite(room)) return null;
  const fr = frameAt(kind, q);
  // (the scroll's frame has y down: the model's second direction is taken the other way)
  const at = (th, sc, p) => { const c = Math.cos(th), sn = Math.sin(th); return fixPoint(kind, outFrom(kind, q, fr, sc * (c * p[0] - sn * p[1]), -sc * (sn * p[0] + c * p[1]))); };
  const fits = (th, sc) => sc <= most + 1e-12 && SCROLLS[3].poly.every((p) => roomAt(kind, p0, walls, at(th, sc, p), edge) >= CLOCK_CLEAR * sc);
  // (as it stands: CLOCK_FILL of the room always fits, since a point that far from the place has the rest of the
  // room left; from there it is grown to where it would come too near a wall)
  let r = Math.min(most, CLOCK_FILL * room);
  if (!free && r < most) {
    let lo = r, hi = Math.min(most, 3 * room);
    if (fits(turn, hi)) lo = hi;
    else for (let it = 0; it < 20; it++) { const mid = 0.5 * (lo + hi); if (fits(turn, mid)) lo = mid; else hi = mid; }
    r = lo;
  }
  const lay = (poly) => poly.map((p) => at(turn, r, p));
  // (what a point's copy is read from, where no assignment is on: one value for every copy)
  const plain = on ? null : {
    kind, N: 1, p0, scale: grp.scale || 1, mul: mulTab, inv: new Int16Array([0]), walls,
    lat: kind === 'E' && flat ? { e1: flat.e1, e2: flat.e2, inv: flat.inv, frieze: !!flat.frieze, pa: [0], pb: [0] } : null,
  };
  // (how far the scroll of a copy across a wall stands from this one, at most: a walk over the copies that a picture
  // shows has to go on through a copy whose scroll is that far outside it, since the next one's may be inside)
  let span = 0;
  for (const wl of walls) span = Math.max(span, clockDist(kind, q, fixPoint(kind, apply3(wl.g, q))));
  const cover = kind === 'H' && !open ? clockRimCover(kind, p0, q, walls, r, fr) : 0;
  return {
    kind, p0, walls, N, vals, mul: mulTab, n: on ? tc.n : 1, m: on ? tc.m : 1, flow: on ? flowOf(tc) : vals, step: (on && tc.step) || 0, beats: (on && tc.beats) || 1, period: (on && tc.period) || CLOCK_PERIOD, on,
    q, r, room, cover, fr, turn, bodies: SCROLLS.map((M) => lay(M.poly)), nodes: lay(CLOCK_NODES), lay, tc: on ? tc : plain,
    scale: grp.scale || 1, span,
  };
}

/**
 * How many rounds the copy of the value `vi` has gone, and what of one, at the time t (seconds): the home copy's, τ(vi) parts
 * earlier; and of a copy that turns time round, that counted backwards (tc-group.js, valTime).
 */
function roundsOf(set, vi, t) {
  const v = flowOf(set)[vi], x = t / set.period - (set.m > 0 ? v.t / set.m : 0);
  return v.r ? -x : x;
}
/** The part of its round that it is at. */
export const clockPhase = (set, vi, t) => frac(roundsOf(set, vi, t));
/** Whether the copy of the value `vi` runs its round backwards. */
export const clockBack = (set, vi) => !!set.vals[vi].r;
/**
 * The number of the colour that the home copy's scroll has: the first of those that the assignment moves at all. A scroll has one colour, and shows of a permutation what that does with this one. Every offset moves all of them, the first too, and so the home copy is in
 * the first ink wherever it was. But (2 3) alone, which "Any permutation" offers, leaves the first where it is: until Wed 30 Dec 2026 the key was lit and all scrolls stayed in the first ink, a third of the keys on an uncoloured picture. Now they go between
 * the second and the third. (Where one row moves some colours and another row others, (1 2) and (3 4), one colour cannot show both: it shows the first's)
 */
export function clockFirst({ n, vals }) {
  if (!(n > 1)) return 0;
  let c = firsts.get(vals);
  if (c === undefined) firsts.set(vals, c = Math.max(0, vals[0].p.findIndex((_, i) => vals.some(({ p }) => p[i] !== i))));
  return c;
}
const firsts = new WeakMap();
/** The number of the colour of the copy of the value `vi`, by its offsets: a scroll's that stands still. */
export const clockColour = (set, vi) => (set.n > 1 ? set.vals[vi].p[clockFirst(set)] : 0);
/** And of one that runs, at the time t: [its full part's, its empty part's]. Where time moves the colours that goes by its round, and as it empties the empty part has the next one's. */
export function clockColours(set, vi, t) {
  if (!set.step) return Array(2).fill(clockColour(set, vi));
  const x = roundsOf(set, vi, t), k = Math.floor(x), of = (round) => mod(flowOf(set)[vi].p[clockFirst(set)] + set.step * round, set.n);
  return [of(k), of(x - k < 0.5 ? k : k + 1)];
}

/**
 * Walk the same group in a new camera. Retain the neighbourhood of each visited tile across H, E, and S,
 * never a screen rank or visibility decision. Keep a generous generational cap (SC12) so steady Play never
 * triggers periodic cold-walk wipes, pruning only entries older than the previous walk when over budget.
 * Gives the walk's number.
 */
function nextWalk(cache, set, most) {
  if (cache.set !== set) {
    cache.set = set;
    cache.seen = new Map();
    cache.gen = 0;
    cache.count = 0;
  } else if ((cache.count ?? cache.seen.size) > 18 * most) {
    const keepGen = (cache.gen || 0) - 1;
    const nextSeen = new Map();
    let keptCount = 0;
    for (const [k, head] of cache.seen) {
      let nh = null, nt = null;
      for (let s = head; s; ) {
        const nxt = s.next;
        if (s.gen >= keepGen) {
          s.next = null;
          if (s.links) {
            for (let w = 0; w < s.links.length; w++) {
              const lw = s.links[w];
              if (lw && lw.gen < keepGen) s.links[w] = null;
            }
          }
          if (nt) nt.next = s; else nh = s;
          nt = s;
          keptCount++;
        }
        s = nxt;
      }
      if (nh) nextSeen.set(k, nh);
    }
    cache.seen = nextSeen;
    cache.count = keptCount;
  }
  return (cache.gen = (cache.gen || 0) + 1);
}

/**
 * How far the place p of the hyperbolic plane lies from another one, by Poincaré's disc, where that is (u, v) and z1 its third coordinate and 1: the same number as the difference of the two squared, |p − q|². From shell FAR on it is asked so: the squares are
 * some 10^12 there, and round a tube's ring (ring-chart.js), up to twenty-eight units from its top, 10^23, and what they leave of one another is no number. Two copies a repeat apart were taken for one there, and the ring stood open below.
 */
const FAR = 19, farOff = (p, u, v, z1) => { const z = 1 + p[2], du = p[0] / z - u, dv = p[1] / z - v; return (du * du + dv * dv) * z * z1; };
/**
 * The copies of the piece to draw, by walking over the walls from one copy: [{ M, vi, p, rank }], where M carries
 * the home copy onto the copy, vi is its value, and p is where it carries the scroll's place. `seed`: the copy to
 * start from ({ M, vi }; the home copy if left out), or a list of them: the wanted copies may lie in parts of the
 * picture with none between them (walkPlaces, below). `keep(M, p)`: how large a copy is drawn, a number (0 or
 * false: it is not wanted; true counts as 1). It is asked once for each copy met; the walk goes on from wanted copies only,
 * and one step beyond them is looked at. At most `most` copies: the walk takes the largest copy it knows of next,
 * so that where `most` stops it, what is left out is no larger than anything taken (his note of Fri 11 Dec 2026,
 * 12:04: "the rim is blinking weirdly": a walk in the order of the steps left out whichever copies it came to
 * last, large ones among them, and other ones after the picture had moved a little).
 * The list has `has(p)`: whether a copy with its place at p was met and wanted.
 */
export function clockCopies(set, keep, seed = null, most = 3000, cache = null, pointOnly = false) {
  const kind = set.kind, N = set.N;
  // (a copy is known by where it carries the scroll's place, which no symmetry but the identity leaves)
  // The same hyperbolic copy reached by two long paths can differ by
  // hundredths in hyperboloid coordinates. Distinct centres are at least
  // twice the room apart. Differences in x,y bound the intrinsic distance
  // from above, so a tenth of the room still separates distinct copies.
  const tol = kind === 'E' ? 1e-5 * (set.scale || 1) : kind === 'H' && set.room > 0 ? 0.1 * Math.min(1, set.room) : 1e-5;
  const hyp = kind === 'H', sphere = kind === 'S';
  const margin = hyp ? 0.5 * tol : tol;
  const cell = 8 * margin, invCell = 1 / cell;
  const hTol = hyp ? 4 * Math.pow(Math.sinh(0.5 * tol), 2) : 0;
  const eTol = hyp ? Math.exp(tol) : 1, invETol = 1 / eTol;
  // On H, bucket by dyadic shells of (1 + z) in Poincaré disc coordinates so each bucket covers O(tol)
  // hyperbolic area regardless of distance z instead of piling high-z copies into boundary cells.
  const hypEdge = hyp ? 0.5 - Math.min(0.45, eTol * (eTol - 1) * invCell + 1e-4) : 0;
  const HYP_SHELL_MAX = 26;
  // A table of the places met, by cells of eight tolerances. A cell's key is a number (the walk is made while the
  // picture is dragged: a key written out as text, nine of them a look, was most of its time). A point within a
  // tolerance of a cell's side is looked for in the cell beyond that side too.
  // Mix the cell coordinates into a small integer key. Hash collisions use the same full coordinate test
  // as two points in one cell. Most cells contain one entry, so avoid a separate array per entry.
  const keyOf = (ix, iy, iz) => Math.imul(ix, 73856093) ^ Math.imul(iy, 19349663) ^ Math.imul(iz, 83492791);
  const gen = cache ? nextWalk(cache, set, most) : 0, seen = cache ? cache.seen : new Map();
  const visit = {}, taken = new Set();
  const edge = 0.5 - margin * invCell;
  /**
   * The entry of the place (x, y, z) in the table, or null if there is none; with `add`, the place is then entered
   * (and null still given: it was not there). The walk is made while the picture is dragged: a place met before,
   * which two in three are, costs this one look and nothing more.
   */
  const look = (x, y, z, add) => {
    let k0;
    if (hyp) {
      const z1 = 1 + z, invZ1 = 1 / z1, u = x * invZ1, v = y * invZ1;
      const b = Math.max(0, Math.min(HYP_SHELL_MAX, Math.floor(Math.log2(z1))));
      const powB = 1 << b;
      const checkShell = (sh, sc, saveKey) => {
        const fx = u * sc, fy = v * sc;
        const ix = Math.round(fx), iy = Math.round(fy);
        const dx = fx - ix, dy = fy - iy;
        const ax = dx > hypEdge ? 1 : dx < -hypEdge ? -1 : 0;
        const ay = dy > hypEdge ? 1 : dy < -hypEdge ? -1 : 0;
        const key = keyOf(ix, iy, sh);
        if (saveKey) k0 = key;
        if ((ax | ay) === 0) {
          for (let s = seen.get(key); s; s = s.next) {
            const sp = s.p, rx = sp[0] - x, ry = sp[1] - y, rz = sp[2] - z;
            if ((b < FAR ? rx * rx + ry * ry - rz * rz : farOff(sp, u, v, z1)) <= hTol) return s;
          }
        } else {
          for (let a = 0; a <= (ax ? 1 : 0); a++) for (let c = 0; c <= (ay ? 1 : 0); c++) {
            for (let s = seen.get(keyOf(ix + a * ax, iy + c * ay, sh)); s; s = s.next) {
              const sp = s.p, rx = sp[0] - x, ry = sp[1] - y, rz = sp[2] - z;
              if ((b < FAR ? rx * rx + ry * ry - rz * rz : farOff(sp, u, v, z1)) <= hTol) return s;
            }
          }
        }
        return null;
      };
      const hit = checkShell(b, powB * invCell, true);
      if (hit) return hit;
      if (b > 0 && z1 < powB * eTol) {
        const hitLo = checkShell(b - 1, (powB * 0.5) * invCell, false);
        if (hitLo) return hitLo;
      } else if (b < HYP_SHELL_MAX && z1 >= 2 * powB * invETol) {
        const hitHi = checkShell(b + 1, (powB * 2) * invCell, false);
        if (hitHi) return hitHi;
      }
    } else {
      const fx = x * invCell, fy = y * invCell, fz = sphere ? z * invCell : 0;
      const ix = Math.round(fx), iy = Math.round(fy), iz = sphere ? Math.round(fz) : 0;
      const dx = fx - ix, dy = fy - iy, dz = sphere ? fz - iz : 0;
      const ax = dx > edge ? 1 : dx < -edge ? -1 : 0;
      const ay = dy > edge ? 1 : dy < -edge ? -1 : 0;
      const az = !sphere ? 0 : dz > edge ? 1 : dz < -edge ? -1 : 0;
      k0 = keyOf(ix, iy, iz);
      if ((ax | ay | az) === 0) {
        for (let s = seen.get(k0); s; s = s.next) {
          const sp = s.p;
          if (Math.abs(sp[0] - x) < tol && Math.abs(sp[1] - y) < tol && Math.abs(sp[2] - z) < tol) return s;
        }
      } else {
        for (let a = 0; a <= (ax ? 1 : 0); a++) for (let b = 0; b <= (ay ? 1 : 0); b++) for (let c = 0; c <= (az ? 1 : 0); c++) {
          for (let s = seen.get(keyOf(ix + a * ax, iy + b * ay, iz + c * az)); s; s = s.next) {
            const sp = s.p;
            if (Math.abs(sp[0] - x) < tol && Math.abs(sp[1] - y) < tol && Math.abs(sp[2] - z) < tol) return s;
          }
        }
      }
    }
    if (add) {
      added = { p: [x, y, z], next: seen.get(k0) || null, visit: null, gen, links: null, raw: null, pose: null };
      seen.set(k0, added);
      if (cache) cache.count = (cache.count || 0) + 1;
    }
    return null;
  };
  let added = null;
  // Parallel-array binary max-heap (largest rank on top; earliest seq breaks ties) avoiding per-node object wrappers.
  const hM = [], hVi = [], hP = [], hE = [], hRank = [], hSeq = [], hLeft = [];
  let hLen = 0;
  const push = (M, vi, p, e, rank, s, left) => {
    let i = hLen++;
    while (i > 0) {
      const j = (i - 1) >> 1, pr = hRank[j];
      if (!(rank > pr || (rank === pr && s < hSeq[j]))) break;
      hM[i] = hM[j]; hVi[i] = hVi[j]; hP[i] = hP[j]; hE[i] = hE[j]; hRank[i] = pr; hSeq[i] = hSeq[j]; hLeft[i] = hLeft[j];
      i = j;
    }
    hM[i] = M; hVi[i] = vi; hP[i] = p; hE[i] = e; hRank[i] = rank; hSeq[i] = s; hLeft[i] = left;
  };
  const rankOf = (r) => (r === true ? 1 : r > 0 ? r : 0);
  const out = [];
  // (where each wall's symmetry carries the scroll's place: a copy's neighbour across a wall stands at the copy's
  // matrix times this, so that its place is known before its matrix is worked out)
  const beyond = set._beyond || (set._beyond = set.walls.map((wl) => fixPoint(kind, apply3(wl.g, set.q))));
  let seq = 0, asked = 0;
  // (a copy to start from is walked from whether it is wanted or not: the picture's middle may stand on a copy too small to draw)
  for (const first of Array.isArray(seed) && seed.length ? seed : [Array.isArray(seed) || !seed ? { M: I3.slice(), vi: 0 } : seed]) {
    const p1 = fixPoint(kind, apply3(first.M, set.q)), e = look(p1[0], p1[1], p1[2], true) || added;
    if (e.visit === visit) continue;
    e.visit = visit; e.gen = gen;
    const r1 = rankOf(keep(first.M, p1));
    push(first.M, first.vi, p1, e, r1 > 0 ? r1 : Infinity, seq++, !(r1 > 0));
  }
  const walls = set.walls, wLen = walls.length, flat = kind === 'E', mulTab = set.mul;
  while (hLen && out.length < most && asked < 6 * most) {
    // Pop max entry from parallel-array heap
    const C = hM[0], curVi = hVi[0], curP = hP[0], curE = hE[0], curRank = hRank[0], curLeft = hLeft[0];
    const lastIdx = --hLen;
    if (hLen) {
      const eM = hM[lastIdx], eVi = hVi[lastIdx], eP = hP[lastIdx], eE = hE[lastIdx];
      const eRank = hRank[lastIdx], eSeq = hSeq[lastIdx], eLeft = hLeft[lastIdx];
      let i = 0;
      for (;;) {
        const l = (i << 1) + 1;
        if (l >= hLen) break;
        let b = l, br = hRank[l], bs = hSeq[l];
        const rIdx = l + 1;
        if (rIdx < hLen) {
          const rr = hRank[rIdx], rs = hSeq[rIdx];
          if (rr > br || (rr === br && rs < bs)) { b = rIdx; br = rr; bs = rs; }
        }
        if (!(br > eRank || (br === eRank && bs < eSeq))) break;
        hM[i] = hM[b]; hVi[i] = hVi[b]; hP[i] = hP[b]; hE[i] = hE[b]; hRank[i] = br; hSeq[i] = bs; hLeft[i] = hLeft[b];
        i = b;
      }
      hM[i] = eM; hVi[i] = eVi; hP[i] = eP; hE[i] = eE; hRank[i] = eRank; hSeq[i] = eSeq; hLeft[i] = eLeft;
    }
    if (!curLeft) { out.push({ M: C, vi: curVi, p: curP, rank: curRank, e: curE }); taken.add(curE); }
    const links = cache && (curE.links || (curE.links = []));
    const viBase = curVi * N;
    for (let w = 0; w < wLen; w++) {
      let e = links && links[w];
      if (!e) {
        const b = beyond[w];
        let x = C[0] * b[0] + C[1] * b[1] + C[2] * b[2], y = C[3] * b[0] + C[4] * b[1] + C[5] * b[2], z = C[6] * b[0] + C[7] * b[1] + C[8] * b[2];
        if (hyp) z = Math.sqrt(1 + x * x + y * y); else if (flat) z = 1; else { const l = Math.sqrt(x * x + y * y + z * z) || 1; x /= l; y /= l; z /= l; }
        if (!Number.isFinite(x)) continue;
        e = look(x, y, z, true) || added;
        if (links) links[w] = e;
      }
      if (e.visit === visit) continue;
      e.visit = visit; e.gen = gen;
      let M, r;
      if (pointOnly) {
        asked++;
        r = rankOf(keep(null, e.p));
        if (!(r > 0)) continue;
        M = e.raw || (e.raw = mul3(C, walls[w].g));
      } else {
        M = e.raw || (e.raw = mul3(C, walls[w].g));
        asked++;
        r = rankOf(keep(M, e.p));
        if (!(r > 0)) continue;
      }
      // At high z Gram–Schmidt subtracts nearly equal large terms.
      // A fourth-power error then feeds the next neighbour product;
      // on four handles a walk could invent dozens of nearby scrolls.
      // Keep the raw product there (the same cutoff as tidyHigh in hyp.js).
      const pose = hyp && M[8] <= 512 ? (e.pose || (e.pose = tidyH(M))) : M;
      push(pose, mulTab[viBase + walls[w].vi], e.p, e, r, seq++, false);
    }
  }
  out.has = (p) => taken.has(look(p[0], p[1], p[2], false));
  out.hasNode = (e) => taken.has(e);
  // (whether the walk stopped at `most` with copies still waiting: what it left out is then no larger than `least`)
  out.cut = hLen > 0 && out.length >= most;
  out.least = out.length ? out[out.length - 1].rank : 0;
  return out;
}

/**
 * The places of a picture W by H that a walk over its copies begins at, as points of the window. The middle; and where
 * the chart shows the plane on a ball (`limb`: { cx, cy, R }, the circle it ends at), the window's corners and the
 * middles of its sides too, each drawn in onto the ball where it falls outside it, and the places of the ball's rim,
 * LIMB_PLACES of them all round, that the window holds.
 *
 * On Riemann's sphere the plane's infinity may stand in the middle of the picture. The copies there are too small to
 * draw, and a walk that began there alone ended where it began: "the whole Riemann sphere is rendered completely dark"
 * (his note of Sat 12 Dec 2026, 21:59). What the hole round infinity leaves of the picture may be in several parts.
 * The hole is round and the picture has no dents, so each of those parts reaches a corner of the window or the ball's
 * rim, and holds one of these places.
 */
export const LIMB_PLACES = 36;
export function walkPlaces(W, H, limb = null) {
  const out = [[W / 2, H / 2]];
  if (!limb) return out;
  const { cx, cy } = limb, R = limb.R - Math.min(0.015 * limb.R, 40);
  for (const [x, y] of [[0, 0], [W / 2, 0], [W, 0], [W, H / 2], [W, H], [W / 2, H], [0, H], [0, H / 2]]) {
    const dx = x - cx, dy = y - cy, far = Math.sqrt(dx * dx + dy * dy), k = far > R ? R / far : 1;
    out.push([cx + k * dx, cy + k * dy]);
  }
  for (let k = 0; k < LIMB_PLACES; k++) {
    const a = (2 * Math.PI * k) / LIMB_PLACES, x = cx + R * Math.cos(a), y = cy + R * Math.sin(a);
    if (x >= 0 && x <= W && y >= 0 && y <= H) out.push([x, y]);
  }
  return out;
}

/** A cell of the plane by its corner o and its two sides: { o, a, b, Li (placeIn), la and lb (how long the sides are), det (its area, with a sign) }, or null where the sides lie along one line. */
export function cellOn(o, a, b) {
  const det = a[0] * b[1] - a[1] * b[0];
  if (!(Math.abs(det) > 1e-12)) return null;
  return { o, a, b, Li: [b[1] / det, -b[0] / det, -a[1] / det, a[0] / det], la: Math.hypot(a[0], a[1]), lb: Math.hypot(b[0], b[1]), det };
}
/** Where the point x of the plane lies in a cell: (0, 0) at its corner, (1, 1) at the one across. `Li`: the rows of that map. */
export const placeIn = ({ o, Li }, x) => [Li[0] * (x[0] - o[0]) + Li[1] * (x[1] - o[1]), Li[2] * (x[0] - o[0]) + Li[3] * (x[1] - o[1])];
/**
 * The cell that a flat surface's copies repeat over, values and all, its middle at the home copy's place (cellOn): the
 * slides whose value is the home copy's are its lattice. null where there is none: a frieze, a rosette, a curved surface.
 */
export function cellOfCopies(set) {
  const lat = set && set.kind === 'E' && set.tc && set.tc.lat;
  if (!lat || lat.frieze) return null;
  // (the least steps (i, j) of those slides along the first side, and the least along the second)
  const { e1, e2, pa, pb } = lat, oa = pa.length, ob = pb.length, home = (i, j) => set.mul[pa[i % oa] * set.N + pb[j % ob]] === 0;
  let i0 = 1, j0 = 1, i1 = 0;
  while (i0 < oa && !home(i0, 0)) i0++;
  out: for (; j0 <= ob; j0++) for (i1 = 0; i1 < i0; i1++) if (home(i1, j0)) break out;
  if (j0 > ob) return null;
  const [a, b] = shortestLatticePair([i0 * e1[0], i0 * e1[1]], [i1 * e1[0] + j0 * e2[0], i1 * e1[1] + j0 * e2[1]]);
  return cellOn([set.p0[0] - 0.5 * (a[0] + b[0]), set.p0[1] - 0.5 * (a[1] + b[1])], a, b);
}
/**
 * The copies that stand in that cell, each once: of those within `reach` of the home copy's place that fall on one place
 * of the cell, the first. Each as clockCopies has it, with that place, (u0, v0), and how many sides carry the copy there, (si, sj).
 */
export function copiesInCell(set, cell, reach) {
  const near = clockCopies(set, (M, p) => (Math.hypot(p[0] - set.p0[0], p[1] - set.p0[1]) < reach ? 1 : 0), null, 60000), seen = new Set(), out = [];
  const there = (fu, fv) => { for (const i of [Math.floor(fu), Math.ceil(fu)]) for (const j of [Math.floor(fv), Math.ceil(fv)]) if (seen.has(i * 65536 + j)) return true; return false; };
  for (const k of near) {
    const [u, v] = placeIn(cell, k.p), i = Math.floor(u + 1e-6), j = Math.floor(v + 1e-6), fu = 8192 * (u - i) + 0.25, fv = 8192 * (v - j) + 0.25;
    if (there(fu, fv)) continue;
    seen.add(Math.round(fu) * 65536 + Math.round(fv));
    out.push({ ...k, u0: u - i, v0: v - j, si: -i, sj: -j });
  }
  return out;
}

/** A motion of the hyperboloid, set right again after many products (its rows made to fit Minkowski's form). */
function tidyH(M) {
  // (Gram-Schmidt on the columns, the third the time-like one)
  // A walk may tidy thousands of matrices in one frame. Keep the columns in scalars and leave the
  // evaluation order of the projections and normalizations intact.
  const nt = Math.sqrt(Math.max(1e-300, -(M[2] * M[2] + M[5] * M[5] - M[8] * M[8])));
  const tx = M[2] / nt, ty = M[5] / nt, tz = M[8] / nt;
  const at = M[0] * tx + M[3] * ty - M[6] * tz;
  let ax = M[0] + at * tx, ay = M[3] + at * ty, az = M[6] + at * tz;
  const na = Math.sqrt(Math.max(1e-300, ax * ax + ay * ay - az * az));
  ax /= na; ay /= na; az /= na;
  const bt = M[1] * tx + M[4] * ty - M[7] * tz, ba = M[1] * ax + M[4] * ay - M[7] * az;
  const bx = M[1] + bt * tx - ba * ax, by = M[4] + bt * ty - ba * ay, bz = M[7] + bt * tz - ba * az;
  const nb = Math.sqrt(Math.max(1e-300, bx * bx + by * by - bz * bz));
  return [ax, bx / nb, tx, ay, by / nb, ty, az, bz / nb, tz];
}

/**
 * What the print shows at the point x (of the model, in the piece's frame) at the time t: which copy x lies in
 * ({ vi, colour, empty, phase }, the numbers of the colours of its full part and of its empty one), whether x is on that copy's scroll (`inside`), and whether the scroll is full there
 * (`full`). `locate(tc, x)`: tc-kernel.js's tcLocate. For the checks of the law.
 */
export function clockAt(set, locate, x, t) {
  const loc = locate(set.tc, x), vi = loc.vi, home = fixPoint(set.kind, apply3(loc.f, x));
  // (back into the scroll's own frame: out of the model's two directions, y turned down, and the scroll's turn undone)
  const uv = seenFrom(set.kind, set.q, set.fr, home), ux = uv[0] / set.r, uy = -uv[1] / set.r, tc = Math.cos(set.turn || 0), ts = Math.sin(set.turn || 0);
  const cx = tc * ux + ts * uy, cy = -ts * ux + tc * uy;
  const inside = cx * cx + cy * cy <= 1 && inScroll(cx, cy), ph = clockPhase(set, vi, t);
  let full = false;
  if (inside) { const [f0, f1] = fillSpan(ph), f = alongScroll(cx, cy); full = f1 - f0 > 1e-6 && f >= f0 && f <= f1; }
  const [colour, empty] = clockColours(set, vi, t);
  return { vi, colour, empty, phase: ph, inside, full, at: [cx, cy] };
}

