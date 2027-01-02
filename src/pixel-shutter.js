// pixel-shutter.js — how a picture that is worked out at every pixel (pixel-print.js) is exposed as it moves: which way it went over the frame's step, how far, and how over the step before that; in how many moments that way is looked at, where
// each of them stands, and what it weighs. Numbers alone: pixel-print.js draws by them, with the words of pixel-place.js.
//
// The exposure is the page's own (exposure.js): evenly over the step, and of a fast step a soft end behind it, back along the way that the picture came before. Until Thu 31 Dec 2026 the Ripples and the Waves had the even step at every speed, the
// last to have it. A bright line went as a flat ribbon with two hard ends, and an eye that rests sees those as copies that stand and crawl. (His words of Sat 26 Dec 2026: "I thought there was a shared way of doing motion blur, or why do I keep
// finding new cases?")

import { SLIDE_AS_ZOOM, besideZoom, exposureWeights, ringSpinStepPx, softEnd, zoomPivotHolds } from './exposure.js';
import { sheetStep } from './sphere-chart.js';
import { riemannTurnPx, isInverted, seenScale } from './euclid-chart.js';
import { planeStood } from './riemann-sheet.js';
import { ballOf, turnFrom } from './ball-near.js';
import { deepStepPx } from './hyp-deep-zoom.js';
import { isStripGeom } from './strip-chart.js';
import { isRingGeom } from './ring-chart.js';
import { bandMaxTravelPx, discMaxTravelPx, uhpMaxTravelPx } from './chain-gl-geom.js';
import { genLog, so21StepToPSU } from './vendor/motion/motion-60hz.js';
import { apply3, inv3, mul3, rodrigues, toColMajor3, turnAngle } from './gl-math.js';
import { UHP_ID, BAND_ID, PROJ_ID, RIEMANN_ID, RING_ID, GLOBE_ID, PROJDISC_ID, LAMBERT_ID } from './chart-ids.js';

// One exposure sample per 2/3 of a source pixel suffices on a short
// orthographic turn. Keep long and non-uniform projections in two passes.
export function shortGlobeTaps(step) {
  return step > 0 && step <= 6 ? Math.max(4, Math.ceil(1.5 * step)) : 0;
}

/** How many moments the one of two passes has that the other has one more than, for a step of so many px. */
const tentTaps = (travel, slow) => (slow ? (travel <= 24 ? 5 : travel <= 54 ? 7 : 9) : travel <= 12 ? 5 : travel <= 28 ? 7 : travel <= 52 ? 9 : travel <= 84 ? 11 : 13);

/** The ball's record, where the flat chart Ge is Riemann's sphere; or null. */
export const nearIn = (Ge) => (Ge && Ge.chartId === RIEMANN_ID ? ballOf(Ge) : null);
const MIDDLE = Object.freeze([0, 0]);
/** The plane's step from the pose B to the pose V (six numbers each), V^-1 B, as it takes on a place that is told from (x, y): the ball's anchor (ball-near.js, w0), or the plane's own middle. */
function stepBetween(V, B, [x, y]) {
  const d = V[0] * V[4] - V[1] * V[3] || 1, back = (u, v) => [(V[4] * u - V[1] * v) / d, (V[0] * v - V[3] * u) / d], a = back(B[0], B[3]), b = back(B[1], B[4]), t = back(B[2] - V[2], B[5] - V[5]);
  return [a[0], b[0], t[0] + (a[0] - 1) * x + b[0] * y, a[1], b[1], t[1] + a[1] * x + (b[1] - 1) * y];
}
const STOOD = Object.freeze([1, 0, 0, 0, 1, 0]);

/**
 * The step of the surface in its chart, from the pose `bef` to the picture's own: what the blur's program is told of it, and how far it goes on the screen, CSS px: `px` by the scale that the moments have been counted by, `far()` where the picture
 * in the window goes the farthest, as the pane measures it (chain-gl-geom.js) and the soft end is asked by. (`px` is by the chart's own middle. In the band the edges go up to seven times as far. And of a disc that is zoomed into the middle may stand
 * out of the window: by the rim at 15 times it goes five times as far as anything that one sees, and by that a slow hand would have twice the smear that the rule gives it, from 5 px a picture on. It is read off some fifty places, so it is worked out
 * where it is asked for.)
 *   H  { S }          the step as a matrix: where what stood at a place then stands now
 *   E  { six, turn }  the same of the plane, by two rows, told from the place that the chart is; and of Riemann's sphere, a vector (radians)
 *   S  { back, slid } the ball's, by the rows of its inverse; and the sheet's slide
 * and `from`, the pose itself.
 */
function surfaceStep({ W, H, domain, picToDom, view }, bef) {
  if (domain.kind === 'H') {
    const G = view.geom, Q = picToDom.M, from = { M: bef.M || Q }, S = mul3(inv3(Q, new Float32Array(9)), from.M, new Float32Array(9));
    if (G.deep) { const { far } = deepStepPx(G.deep, W, H, S); return { S, from, px: far, far: () => far }; }
    // (on a tube's ring a step along the waist turns the picture, and the rim goes the farthest)
    const long = Math.acosh(Math.max(1, S[8])) + Math.abs(Math.atan2(S[3] - S[1], S[0] + S[4])), isHalf = G.chartId === UHP_ID, isBand = G.chartId === BAND_ID;
    const px = long * (isRingGeom(G) ? G.rn * G.Rpx : isHalf || isBand || isStripGeom(G) ? G.S : G.Rpx);
    const far = () => { const seen = (isHalf ? uhpMaxTravelPx : isBand ? bandMaxTravelPx : discMaxTravelPx)(G, W, H, genLog(so21StepToPSU(S), 1), 1); return isHalf ? Math.max(px, seen) : seen; };
    return { S, from, px, far };
  }
  if (domain.kind === 'E') {
    const Ge = view.euclidGeom, near = nearIn(Ge), Vi = picToDom.Vi, Vb = bef.Vi || Vi, rvPrev = near && (bef.riemannView || Ge.riemannView);
    // (where the plane stood it is told as that to the last digit: on Riemann's sphere the shader asks no more of it then)
    const by = (place) => (stood ? STOOD : stepBetween(Vi, Vb, place)), stood = planeStood(Vi, Vb), own = by(MIDDLE);
    const scE = isInverted(Ge) ? seenScale(Ge) : (near && Ge.Rpx && Ge.stereoR) ? (2 * Ge.Rpx / Ge.stereoR) : view.scaleE;
    const dPan = Math.hypot(Vi[2] - Vb[2], Vi[5] - Vb[5]) * scE;
    // (the turn by the step's own angle. By the difference of the two poses' it was once round more in the one picture in which that goes past half a round)
    const turned = Math.abs(Math.atan2(own[3], own[0])), wide = 0.4 * Math.hypot(W, H), ofBall = near ? riemannTurnPx(Ge, rvPrev, W, H) : 0;
    const px = Math.max(dPan + turned * wide, ofBall);
    // (a picture that ends at a rim goes no farther in a turn than that does)
    const far = Ge?.chartId === RING_ID ? Math.max(px, ringSpinStepPx((dPan / scE) / Ge.ringKappa, Ge.ringMid, Ge.ringKappa)) : near || Ge?.chartId === PROJ_ID ? Math.max(dPan + turned * Math.min(wide, Ge.Rpx), ofBall) : px;
    return { six: near ? by(near.w0) : own, own, turn: near ? turnFrom(rvPrev, Ge.riemannView) : null, from: { Vi: Vb, riemannView: rvPrev }, px, far: () => far };
  }
  const Gs = view.sphereGeom, V = picToDom.view, from = { view: bef.view || V, peircePan: bef.peircePan || [Gs.ox, Gs.oy] };
  // (the slide is brought back by whole periods, and the frame in which that happened is told from it by the nearest one)
  const slid = sheetStep(Gs.chartId, from.peircePan, [Gs.ox, Gs.oy]), back = mul3(from.view, toColMajor3(V, new Float32Array(9)), new Float32Array(9));
  const px = Math.max(turnAngle(V, from.view) * (Gs.chartId === GLOBE_ID ? Gs.Rpx : (Gs.chartId === PROJDISC_ID || Gs.chartId === LAMBERT_ID ? 0.5 * Gs.Rpx : Gs.S)), Math.hypot(slid[0], slid[1]) * Gs.S);
  return { back, slid, from, px, far: () => px };
}

/** The pose a step before `from`, that the step `was` had made this one of: in the copy of the surface that `from` is told in. */
function poseBefore(from, was) {
  if (was.S) return { M: mul3(from.M, was.S) };
  if (was.back) return { view: mul3(was.back, from.view), peircePan: from.peircePan.map((v, i) => v - was.slid[i]) };
  const [a, b, x, c, d, y] = was.own, V = from.Vi;
  return {
    Vi: [V[0] * a + V[1] * c, V[0] * b + V[1] * d, V[0] * x + V[1] * y + V[2], V[3] * a + V[4] * c, V[3] * b + V[4] * d, V[3] * x + V[4] * y + V[5]],
    riemannView: was.turn && mul3(rodrigues(...was.turn.map((v) => -v)), from.riemannView),
  };
}

/**
 * The picture's step since the frame before, whose pose `bef` is (fluid-shutter.js): the surface's own (surfaceStep), and beside it a zoom, which is one of the screen: `grown`, the logarithm of what it made the picture larger by, and `pivot`,
 * the place that it left where it was, about the chart's middle or the point under the hand (fluid-shutter.js, zoomTravelPx).
 */
export function stepOf(args, bef) {
  const { W, H, view, domain } = args, way = surfaceStep(args, bef), far = way.far(), zoomPx = bef.zoomPx || 0;
  // (past 16 times that is told from the pane's middle)
  const G = view.geom || view.euclidGeom || view.sphereGeom || {}, cx = G.deep ? 0.5 * W : G.cx ?? view.cx ?? 0.5 * W, cy = G.deep ? 0.5 * H : G.chartId === UHP_ID && domain.kind === 'H' ? G.y0 - G.S : G.cy ?? view.cy ?? 0.5 * H;
  // (none under a tenth of a pixel in the farthest corner: the last pictures of a pinch that runs out zoom by a hundred-millionth, which a card cannot tell from none)
  const grown = Math.abs(bef.zoomLogDelta) > 1e-4 ? bef.zoomLogDelta : 0;
  // (with no zoom any place does. A chart that is zoomed into has its middle so far off that a card may lose the picture's own digits beside it: mix(x, y, 1.0) is x + (y - x) to some)
  return { kind: domain.kind, ...way, far, bef, zoomPx, grown, pivot: grown ? [cx - (bef.zoomOffsetX || 0), cy - (bef.zoomOffsetY || 0)] : [0, 0], goes: way.px + zoomPx, most: far + zoomPx };
}

/** A soft end goes back by up to so many times this step's own pace, where the step before was the faster one (as the Jets': fluid-display-hyp-shut.js, previousFlowTravel). */
const FASTER_MOST = 1.5;
/** Beside a slide or a turn that goes farther than so many times as far as it a zoom is a trembling hand's: two fingers that slide always zoom a little too, in and out by turns. */
const ZOOM_COUNTS = 0.25;
/** An end that is shorter than this part of the step is none, and so is one along a step before that was: there is no way to go back along, and the pace on it would be one divided by nothing. */
const LEAST = 1e-3;
/** No soft end: an even step. */
export const NO_END = Object.freeze({ soft: 0, faster: 1, pace: 0, then: null, turnWas: null });

/** How far a zoom like the one before `was` had taken the picture on the way of this one, px: 0 where that one went the other way, or about another place. */
function zoomBefore(step, was, [mx, my]) {
  if (!(step.grown * was.grown > 0)) return 0;
  const apart = [step.pivot[0] - was.pivot[0], step.pivot[1] - was.pivot[1]];
  // (a hand that takes the whole picture along is told as a zoom by a hair about a place far off, and that is another one at every change of its pace: exposure.js, SLIDE_AS_ZOOM. It is a slide, and counts by its way)
  if (step.grown === SLIDE_AS_ZOOM && was.grown === SLIDE_AS_ZOOM) { const now = [step.pivot[0] - mx, step.pivot[1] - my], old = [was.pivot[0] - mx, was.pivot[1] - my]; return SLIDE_AS_ZOOM * (Math.hypot(now[0] + old[0], now[1] + old[1]) - Math.hypot(...now)); }
  return zoomPivotHolds(...apart, step.grown) ? was.zoomPx : 0;
}

/**
 * How many times as long as this step the one before was, as one sees it: 0 where the picture went back over it, for then it stood nearer to here two steps ago than the longer of the two is long (`real`: both together).
 * There are two measures of a step (surfaceStep), and each wavers under an even hand that curves: that of the chart's middle to a third and to three times, beside the middle and by a rim, and that of the farthest place that is seen by a sixth, for it
 * is read off a few places. So of the two the one counts that tells the evener hand, and only what both call a way back is one. (By the middle alone the smear of an even hand by a rim was now one step long and now two.)
 */
function longerBefore(step, was, real) {
  if (!(step.px > 0 && step.far > 0) || (real.px < Math.max(step.px, was.px) && real.far() < Math.max(step.far, was.far))) return 0;
  const middle = was.px / step.px, seen = was.far / step.far;
  return Math.abs(Math.log(middle)) < Math.abs(Math.log(seen)) ? middle : seen;
}

/**
 * The soft end of a frame's exposure (exposure.js), that goes over `part` of the step under a shutter of `shutter` frames: how long it is, in steps, `soft`, and which way it goes, back over the step before, `was` (null: the picture stood).
 *   then     where the picture stood two steps ago: the way from now, as stepOf has it
 *   pace     the part of the older step that it goes back in the time of one, `faster` times this step's own pace: that one's own, or this one's where that one was slower
 *   turnWas  on Riemann's sphere the turn of the older step, about an axis that this one has turned since
 * It is no longer than the step before really was: 0 after a rest or a turn-about, little after a short step. Under a hand that curves the older step went another way than this one, and half of the light of a fast picture is there: at 64 px a picture
 * and 10 degrees the end laid on straight was 3.7 of L* off, along the way that it came 0.1.
 */
export function softTail(args, step, was, part, shutter) {
  const px = step.most * part, span = Math.min(args.W, args.H);
  // (a step on another kind of surface is no way that this picture came, nor is one of a flat picture on its ball where this is none)
  if (was?.kind !== step.kind || !was.turn !== !step.turn || !(softEnd(px, shutter, Infinity, span) > 0)) return NO_END;
  const zoomed = zoomBefore(step, was, [0.5 * args.W, 0.5 * args.H]), isZoom = Math.max(step.zoomPx, was.zoomPx) > ZOOM_COUNTS * step.most;
  if (isZoom && !(zoomed > 0)) return NO_END;
  const real = surfaceStep(args, poseBefore(step.from, was)), longer = longerBefore(step, was, real), soft = softEnd(px, shutter, longer * step.far + zoomed, span);
  if (!(soft > LEAST)) return NO_END;
  // (a zoom goes on as it does, and what slides or turns beside it with it: so the place under the hand stands to the end)
  if (isZoom) return { soft, faster: 1, pace: 1, then: surfaceStep(args, poseBefore(step.from, step)), turnWas: step.turn };
  if (!(longer > LEAST)) return NO_END;
  const faster = Math.min(FASTER_MOST, Math.max(1, longer));
  return { soft, faster, pace: faster / longer, then: real, turnWas: was.turn && apply3(rodrigues(...step.turn), was.turn) };
}

/**
 * The two passes of a frame over `part` of a step of `goes` px with this soft end, each { open: how far back it looks, in steps, taps: in how many moments, soft, weights }; and what the meters are told: `n1`, `n2`, the exposure's whole length in
 * steps, and how many moments one step has.
 *
 * An even step: the first pass lays n1 moments along it, a pitch of step / n1 apart, and the second fills one pitch with n2 more, so the n1 * n2 moments stand at equal distances and reach over the whole step: the next frame's begin where
 * this one's end, with no gap and none shown twice. (Two passes of the whole step each made a tent over two steps, the older of them never travelled, whose moments bunch in the middle and stand apart at the ends: copies. And a first pass of
 * n1 / (n1 + 1) of the step, as this stood for an hour on Sat 12 Dec 2026, left a pitch of every step unshown.)
 *
 * With a soft end the two counts change places: the first pass lays n2, an even number (exposureWeights says why), over the whole exposure and weighs each by its share of the shape, and the second fills the part of one of them. As many looks as
 * before; and as long an exposure on every level of the quality: a level says how many moments carry it, never how long it is. (By ghost-model.js the whole end leaves the least up to 200 px a picture with the fewest of them.) The globe's
 * shutter fills first and weighs last (sphere-shutter.js). Here that drew stripes along the window's edge that the picture goes toward: the moments past it are left out, one after the other, and nothing came after that to smooth it.
 */
export function pixelPasses(goes, part, { soft, faster }, { least = 0, isSlow = false } = {}) {
  const n1 = tentTaps(Math.max(goes * part, least), isSlow), n2 = n1 + 1, steps = part * (1 + soft), told = { n1, n2, steps, effective: Math.floor((n1 * n2) / (steps * faster) + 1e-9) };
  if (!(soft > 0)) return { ...told, passes: [{ open: part, taps: n1 }, { open: part / n1, taps: n2 }] };
  return { ...told, passes: [{ open: steps, taps: n2, soft, weights: exposureWeights(n2, soft, n2, new Float32Array(MOST_TAPS)) }, { open: (faster * steps) / n2, taps: n1 }] };
}
/** So many moments a pass takes at the most (its loop, pixel-place.js). */
export const MOST_TAPS = 16;

/**
 * The moments of a pass as the shader is told them (uTap, pixel-place.js), four numbers each: how much of the step it goes back over, and of the step before that; how much larger a zoom has made the picture since; and what it weighs. They are
 * alike for all pixels, so they are worked out once, here. `grown`: the zoom's logarithm over the step; `pace`: softTail's.
 *
 * Moments that are alike stand in the middles of their parts, and the pass after fills from there on: an even step lies half a part late. With a soft end they stand where their parts begin. While it grows the lateness goes by degrees, and
 * nothing leaps where it sets in.
 */
export function momentsOf({ open, taps, soft = 0, weights = null }, grown = 0, pace = 0, out = new Float32Array(4 * taps)) {
  for (let j = 0; j < taps; j++) {
    // (what slides or turns beside a zoom goes with it)
    const u = (open * (j + 0.5 - 0.5 * soft)) / taps, back = besideZoom(u, grown), early = pace > 0 ? Math.max(0, back - 1) : 0;
    out[4 * j] = back - early; out[4 * j + 1] = early * pace; out[4 * j + 2] = Math.exp(grown * u); out[4 * j + 3] = weights ? weights[j] : 1;
  }
  return out;
}
