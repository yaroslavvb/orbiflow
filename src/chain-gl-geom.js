// chain-gl-geom.js — Pure math, color, Lie-group flow-blur planning, DRS tiers,
// and comma/ribbon polygon tessellation helpers for chain-gl.

import { FLOW_MAX_TAPS } from './chain-gl-shaders.js';
import { clamp01, srgbChanToLin, parseHexRgb, smooth } from './gl-math.js';
import { softEnd } from './exposure.js';
import { TAP_PITCH_PX } from './exposure-spacing.js';
import { curveOf, subdivideH2 } from './smooth.js';
import { PROBE_DISC_PTS } from './vendor/motion/motion-60hz.js';
import { cornerFrom } from './chart-common.js';
import { radialR, radialRho } from './radial-chart.js';
import { isStripGeom, stripAt, stripOfPx, stripPoint, stripToPx } from './strip-chart.js';
import { isRingGeom } from './ring-chart.js';
import { KLEIN_ID, RADIAL_ID } from './chart-ids.js';

// ---- the exposure of a moving frame
// The contract (Sat 12 Dec 2026). A frame whose pose came from the pose of the frame drawn before it by a step shows
// the average, in linear light, of the picture along that step: from where the picture stood then to where it stands
// now. Nothing ahead of the pose (the page has not been there), nothing from before the step (it is the frame
// before's to show), and no part of the step left out (a part left out is a gap between two frames' smears: copies).
// The moments of the average stand at equal distances over the step.
//
// Until that day two passes of a whole frame each made a tent over two frames. The older of the two frames was never
// travelled (the step drawn out again behind itself), the tent's middle lay a whole frame behind the pose, and its
// taps1 * taps2 moments stood in bunches a pass's pitch apart: single at the ends, touching only in the middle. His
// note of 8 Dec 2026 on a dragged Voronoi of 442: the blur "in both directions seems a little unpleasant".
//
// What the change bought and cost, measured that day (tools/perf/motion-naturalness.mjs: the page's frames against
// a 240 Hz picture with no shutter, through a model of an eye at rest; its error in lightness, less is better; in
// Chromium at an iPad's size, on no device of his). The tent, then the box:
//   442's Voronoi under a hand at 20 px a frame          0.95, 0.82, and the picture half a frame nearer the hand
//   442's Voronoi, Play at x16 (15 px a frame)           0.80, 0.75
//   237's Voronoi in the disc, Play at x16 (50 px)       1.05, 1.26
//   442's Voronoi dragged 0.57 of its period a frame     0.10, 0.99
// (with no shutter: 3.6, 2.7, 7.5, 9.0). The box was the nearer of the two at 24 px a frame and under, the tent at 50
// and over, and by most on a lattice that goes a good part of its period in a frame: a box of one frame lets more of
// what repeats through, as a faint pattern that crawls.

/**
 * The time a frame's exposure covers, in seconds: the step its pose made since the frame drawn before it.
 * `motion.step` is the time that step stands for and `motion.X` its generator a second, so a hand's frame that came
 * late covers its whole real way and no more, and no frame reaches back before the pose it came from. A shutter of one
 * frame and a shutter of two (`motion.open`) are the same window; only a shutter of less than a frame is shorter than
 * the step. A motion that does not say its step is counted as before: half of a shutter that stands open longer than
 * a frame.
 */
export function exposureSpan(motion) {
  const open = motion && motion.open > 0 ? motion.open : 0;
  if (!(open > 0)) return 0;
  if (motion.step > 1e-6) return Math.min(motion.step, open);
  const frameT = motion.frameT > 0 ? motion.frameT : 1 / 60;
  return open > 1.25 * frameT ? 0.5 * open : open;
}

/** A motion whose shutter is `ramp` of itself (the blur coming on, blurOnsetRamp): its open time, its step and its zoom alike. */
export function rampedMotion(motion, ramp) {
  if (!motion || !(ramp < 1)) return motion;
  const m = { ...motion, open: motion.open * ramp };
  if (motion.step > 0) m.step = motion.step * ramp;
  if (Number.isFinite(motion.zoomLog)) m.zoomLog = motion.zoomLog * ramp;
  return m;
}

/**
 * Conformal-ring (`chart=ring`) maximum arc travel in CSS pixels over duration `tau`:
 * clamped to the visible frieze ring outer radius `ringMid * exp((stripHalf + ringY) / ringKappa)` (or the viewport
 * corner radius when zoomed in) so empty screen corners do not inflate tap count or falsely trigger `softEnd`.
 */
export function ringTravelPx(X, tau, Ge, W, H, cx, cy, stripHalf = 1.5, ringY = 0) {
  if (!X || !(tau > 0) || !Ge || !(Ge.ringMid > 0) || !(Ge.ringKappa > 0)) return 0;
  const k = Math.abs(X.k || 0);
  if (!(k > 1e-12)) return 0;
  const cornerR = cornerFrom(cx, cy, W, H);
  const edge = (Number.isFinite(stripHalf) ? stripHalf : 1.5) + (Number.isFinite(ringY) ? ringY : 0);
  const outerR = Math.min(cornerR, Ge.ringMid * Math.exp(Math.max(-6, Math.min(6, edge / Ge.ringKappa))));
  return 2 * k * tau * outerR;
}

// ---- the soft end of a fast frame's exposure
// Above a step of 24 CSS px the one-step box is averaged once more over a part of the step, behind it: a trapezoid
// (1 + eps) steps long, a tent of two steps at eps = 1 (exposure.js has the rule and its reasons). In the two passes
// of the pane: the first is as it was (taps1 moments at the starts of taps1 parts of the step, a pitch apart), and
// the second lays its taps across 1 + m pitches instead of one, m = round(eps * taps1), going further back along the
// frame's own map. That is the box averaged over m + 1 shifts, of 0 to m pitches: over m / taps1 of a step. A pitch
// of the way then holds a moment of every tap of the second pass that has reached it: of few near the two ends of the
// exposure, of all of them in between. Every moment holds the same light, so the moments stand as close as the
// exposure is strong, and furthest apart at its two ends.
//
// What is left to choose is the second pass's count, taps2. Its tap j stands (j + 1/2) * (1 + m) / taps2 pitches back.
//   - The count has no factor in common with 1 + m. With one, taps fall into each other's places a pitch on, and with
//     taps2 = 1 + m every moment stands on the first pass's own pitch: a comb.
//   - It is never more than the box's own second pass takes (taps1 + 1, or the pane's cap), so a soft frame costs no
//     more than a plain one, and no less than half of that.
//   - Of such counts, the one whose moments stand most evenly: the least `rough`, the gap a place taken at random
//     in the exposure lies in, on average. The taps of 21 across 25 pitches fall 4/21 of a pitch on from each other
//     and fill a pitch evenly at every height of the ramp; those of 24 fall 1/24 on and fill it from one side, in
//     bunches a pitch apart, as two whole passes of 24 and 25 taps did.
//
// What the taps cannot carry is not asked of them. The soft end is as long as the rule says, or as long as leaves
// all but SOFT_TAIL_LIGHT of the light at either end in moments no further than TAP_PITCH_PX from their neighbours
// (softLayout's `gap`): on a touch screen's 24 taps a whole step up to 136 CSS px a frame, 0.83 of one up to 200
// and next to none from 400; on the others' 43 a whole step up to 306 and 0.88 of one at 500. A longer one would be
// copies of a thin line, which is what the exposure is there to take away.

export { TAP_PITCH_PX };
/** The part of an exposure's light, at either of its ends, that the widest gap told of a soft exposure leaves out. */
export const SOFT_TAIL_LIGHT = 0.025;
/** How far, in steps, the soft end of a lower quality may be from the full quality's (resolveBlurPlan). */
export const LOWER_SOFT_SLACK = 0.04;

const gcd = (a, b) => { while (b) { const t = a % b; a = b; b = t; } return a; };

const softLayouts = new Map();
/**
 * The second pass of a soft end of m pitches (m > 0) behind a first pass of n1 taps: `taps2`, its count (see above),
 * and of the n1 * taps2 moments it makes `gap`, the widest distance between two neighbours, in pitches of the first
 * pass, the outermost SOFT_TAIL_LIGHT of the moments at either end left out. A matter of whole numbers alone, so it
 * is worked out once for each (n1, m, cap): the moments stand at (i * taps2 + j * (1 + m)) / taps2 pitches.
 */
export function softLayout(n1, m, maxN2) {
  const key = (n1 * 64 + m) * 64 + maxN2;
  let lay = softLayouts.get(key);
  if (lay) return lay;
  const q = 1 + m, most = Math.min(maxN2, n1 + 1);
  let best = 0, bestRough = Infinity, bestGap = 0;
  for (let n2 = most; n2 >= Math.max(4, Math.ceil(most / 2)); n2--) {
    if (gcd(n2, q) !== 1) continue;
    const size = (n1 - 1) * n2 + (n2 - 1) * q + 1, at = new Uint8Array(size), N = n1 * n2;
    for (let i = 0; i < n1; i++) for (let j = 0; j < n2; j++) at[i * n2 + j * q] = 1;
    const out = Math.ceil(SOFT_TAIL_LIGHT * N);
    let prev = 0, rank = 0, sumSq = 0, widest = 0;
    for (let k = 1; k < size; k++) {
      if (!at[k]) continue;
      rank++;
      const g = k - prev;
      sumSq += g * g;
      if (rank - 1 >= out && rank <= N - 1 - out && g > widest) widest = g;
      prev = k;
    }
    const rough = sumSq / (n2 * (size - 1));
    if (rough < bestRough) { bestRough = rough; best = n2; bestGap = widest / n2; }
  }
  lay = best ? { taps2: best, gap: bestGap } : { taps2: most, gap: 1 };
  softLayouts.set(key, lay);
  return lay;
}

/**
 * The plan of a frame's exposure (exported for the unit tests): how many passes, how many taps in each, and `span`,
 * the time they cover (exposureSpan). `travelPx` is the picture's way over the motion's whole open time, as the
 * callers measure it for the blur's onset; its way over the span is in proportion.
 *
 * One pass lays its taps over the span itself, jittered where they would stand apart. Two passes lay taps1 * taps2
 * moments at equal distances over it: the first pass one at the start of each of taps1 equal parts of the span, the
 * second taps2 across one such part (chain-gl.js, runPlannedBlur). `tentT` is the span under the name the fluid's
 * flat shutter reads (fluid-display-flat-shut.js), and `stepPx` the picture's way over the span, in CSS px.
 *
 * `prevStepPx` is the way of the frame drawn before, over its own step (0 after rest), from a caller that keeps it.
 * With it a fast frame on the full budget of taps gets its soft end (exposure.js; "the soft end of a fast frame's
 * exposure" above): `soft` is m, the pitches the second pass goes further back, and `steps` the length of the
 * exposure in steps (1 + m / taps1). The shutter the rule asks for is the motion's own: `shutter`, in frames, when
 * the motion says it, else its `open` time in frames. (A frame that came late has an open time as long as its step
 * whatever the setting, so only the motion's own word keeps a shutter of one frame the plain box on that frame too.)
 * `spanPx` is the picture's shorter side, CSS px: the rule's two sizes go by it (exposure.js, softSizes).
 * A caller that gives no `prevStepPx` (the fluid's flat shutter) and one pass get the box: twelve moments cannot
 * carry a ramp without standing apart in it. A lower quality's two passes (`kTaps` 8 or 6) take the soft end of the
 * full quality, in the fewest moments that carry it: see the lower quality, below.
 *
 * `effective` is what the meter is told: fidelity-math.js takes the distance between neighbouring moments for its
 * step over this count. Of the box it is taps1 * taps2, every gap alike. Of a soft exposure it is the step over
 * softLayout's `gap`: the widest gap among the moments that hold all but SOFT_TAIL_LIGHT of the light at either
 * end. The few moments beyond stand up to a pitch of the first pass apart.
 *
 * The span is never cut short. From 6 Dec 2026 to 12 Dec a flat pattern with two periods had its exposure held to
 * 0.48 of the shorter one (0.60 in one pass), after his note that a scrolled Voronoi of 442 "jumps to diagonal
 * stripes": the tent of two frames cancels a lattice that goes about a period a frame. What the cut left out is a gap
 * between two frames' smears, and the lattice shows through it as copies that stand or crawl. A box of one frame
 * cancels less (it keeps half of the lattice's first wave up to 0.6 of a period a frame, the tent to 0.44). Measured
 * on 442's Voronoi zoomed to 0.35, the error of an eye at rest with the cut and without, by the part of a period gone
 * in a frame: 0.57: 0.50, 0.99; 0.65: 0.49, 0.57; 0.82: 0.58, 0.42; 0.90: 0.71, 0.63; 1.0: 1.28, 0.55; 1.25: 0.69,
 * 0.44; along the diagonal, 0.57 each way: 2.92, 0.89. At a period a frame and over the frames are stripes again,
 * which is what that eye sees of the motion itself.
 */
export function resolveBlurPlan(motion, travelPx, {
  kTaps = 12,
  kPasses = 2,
  adaptive = false,
  allowTent = true,
  isTouch = false,
  prevStepPx = null,
  spanPx = undefined,
} = {}) {
  const open = motion.open;
  const onePass = motion.passes === 1 || kPasses === 1;
  const span = exposureSpan(motion);
  const spanTravel = travelPx * (span / Math.max(1e-6, open));
  // A print on a canvas of its own (the Clocks, `keepTent`): a jittered pass makes its thin moving outlines strobe.
  // Its smaller budget of taps goes into two passes instead, whose moments stand evenly as everyone's.
  const keepTwo = onePass && allowTent && motion.tent && motion.keepTent;
  // A plane slide or ring turn still needs a continuous exposure when a costly frame or a lower tier asks for
  // just one pass. Eight moments can carry at most eight CSS pixels. Beyond that, spread a box over the whole
  // step in two short passes: n + m reads buy n * m evenly spaced moments. Limit the work on a runaway fling.
  const flatBudget = onePass && adaptive && allowTent && motion.tent && motion.kind === 'E';
  if (flatBudget && spanTravel > 8) {
    const n = Math.min(16, Math.ceil(Math.sqrt(spanTravel)));
    const m = Math.min(16, Math.ceil(spanTravel / n));
    return { passes: 2, taps1: n, taps2: m, jitter: false, span, tentT: span, stepPx: spanTravel };
  }
  if (onePass && !keepTwo) {
    const cap = Math.max(4, Math.min(12, Math.min(kTaps, motion.taps || 8)));
    // (as many taps as the pass had while it lay over the whole open time, counted from that way: they stand closer now)
    const taps = (adaptive && travelPx > 0) ? Math.max(4, Math.min(cap, Math.ceil(travelPx * 1.1))) : cap;
    if (flatBudget) return { passes: 1, taps1: Math.max(taps, Math.ceil(spanTravel)), taps2: 0, jitter: false, span, stepPx: spanTravel };
    const jitter = motion.jitter !== false && (!adaptive || (spanTravel >= 4.0 && spanTravel / taps >= 0.75));
    return { passes: 1, taps1: taps, taps2: 0, jitter, span, stepPx: spanTravel };
  }
  const baseCap = Math.max(4, Math.min(16, Math.min(kTaps, motion.taps || 12)));
  if (motion.tent && allowTent) {
    if (keepTwo) {
      const budget = Math.min(baseCap, 8);
      const n = Math.max(2, Math.floor((budget - 1) / 2));
      return { passes: 2, taps1: n, taps2: n + 1, jitter: false, span, tentT: span, stepPx: spanTravel };
    }
    // (a motion that itself asks for fewer than eight taps gets the plain box of its quality)
    const dense = !!(adaptive && !(motion.taps > 0 && motion.taps < 8));
    const allowDense = dense && kTaps >= 12;
    const frames = motion.shutter >= 0 ? motion.shutter : open / (motion.frameT > 0 ? motion.frameT : 1 / 60);
    const eps = dense && Number.isFinite(prevStepPx) ? softEnd(spanTravel, frames, prevStepPx, spanPx) : 0;
    const box = (n1, n2) => ({ passes: 2, taps1: n1, taps2: n2, jitter: false, span, tentT: span, stepPx: spanTravel, soft: 0, steps: 1, effective: n1 * n2 });
    const softened = (n1, m, lay) => ({
      passes: 2, taps1: n1, taps2: lay.taps2, jitter: false, span, tentT: span, stepPx: spanTravel,
      soft: m, steps: 1 + m / n1, effective: Math.max(1, Math.floor(n1 / lay.gap + 1e-9)),
    });
    const carries = (n1, lay) => lay.gap * (spanTravel / n1) <= TAP_PITCH_PX;
    // The full quality's plan: a first pass a pitch apart where its taps reach, and of the soft end as much as they
    // carry. A lower quality needs it too when the rule asks for a soft end: it is what that quality must look like.
    let full = null;
    if (allowDense || eps > 0) {
      const topN1 = Math.min(isTouch ? 24 : (FLOW_MAX_TAPS - 1), FLOW_MAX_TAPS - 1), topN2 = Math.min(FLOW_MAX_TAPS, topN1 + 1);
      let want1 = 5;
      if (spanTravel >= 10) want1 = Math.max(9, Math.ceil(spanTravel / TAP_PITCH_PX));
      else if (spanTravel >= 9) want1 = 9;
      else if (spanTravel >= 4) want1 = 7;
      const n1 = Math.max(4, Math.min(topN1, want1));
      for (let m = Math.round(eps * n1); m > 0 && !full; m--) {
        const lay = softLayout(n1, m, topN2);
        if (carries(n1, lay)) full = softened(n1, m, lay);
      }
      if (!full) full = box(n1, Math.min(topN2, n1 + 1));
    }
    if (allowDense) return full;
    // A lower quality (8 taps, or 6). Its box is its own: 8 and 9 lay 72 moments over the step. Its soft end is the
    // full quality's, as long as that one's to a twenty-fifth of a step: a quality says how many moments carry the
    // exposure, never how long it is. (Until Sun 13 Dec 2026 a lower quality had the box alone: in the frame in which
    // the quality stepped down in a fast drag the picture was a sixth sharper, by half of what the drag itself
    // changes in a frame; and his iPad is at that quality in half of its episodes.) It takes the least first pass
    // whose moments carry that length, which is fewer reads than the full quality's up to the fastest fling: at
    // 50 CSS px a frame 14 and 11 against 24 and 21, where its box takes 8 and 9.
    let want1 = 5;
    if (spanTravel >= 18) want1 = 11;
    else if (spanTravel >= 9) want1 = 9;
    else if (spanTravel >= 4) want1 = 7;
    const n1 = Math.max(4, Math.min(baseCap, want1));
    if (full && full.soft > 0) {
      const want = full.soft / full.taps1;
      for (let n = n1; n < full.taps1; n++) {
        const m = Math.round(want * n);
        if (m < 1 || Math.abs(m / n - want) > LOWER_SOFT_SLACK) continue;
        const lay = softLayout(n, m, n + 1);
        if (carries(n, lay) && n + lay.taps2 < full.taps1 + full.taps2) return softened(n, m, lay);
      }
      return full;
    }
    return box(n1, Math.min(16, n1 + 1));
  }
  // (a motion that does not ask for the dense budget: tests only, the page's motions all do)
  if (!adaptive) return { passes: 2, taps1: baseCap, taps2: baseCap, jitter: false, span, stepPx: spanTravel };
  const taps1 = Math.max(4, Math.min(baseCap, Math.ceil(travelPx * 1.25)));
  const tapPx = travelPx / taps1;
  const taps2 = Math.max(2, Math.min(taps1, Math.ceil(tapPx * 2.0)));
  return { passes: 2, taps1, taps2, jitter: false, span, stepPx: spanTravel };
}

/**
 * The ink [r, g, b, strength] of a half-transparent line for a picture whose pixels are mixed as they are stored, so that
 * over the ground it looks as the same line does in an atlas that mixes light: `rgb` (sRGB) at the strength `a` in light.
 * The other way round from rgbaOverGroundToLin below, for what he has known from the atlas alone.
 * `dark`: the ground's kind, which sets the strength it is then mixed at. One line over the ground is exact at either; a
 * line over another one, as the outlines of two neighbours lie all along their edge, comes nearest at the atlas's own
 * strength on a dark ground, and at 0.22 on a light one (test/outline-ink.test.js has both, for every two inks).
 */
export function inkAsInLight(rgb, a, gRgb, dark) {
  const to = dark ? a : 0.22, enc = (v) => (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055);
  const at = (i) => Math.max(0, Math.min(1, (enc(a * srgbChanToLin(rgb[i]) + (1 - a) * srgbChanToLin(gRgb[i])) - (1 - to) * gRgb[i]) / to));
  return [at(0), at(1), at(2), to];
}

// Normalize a semi-transparent sRGB overlay color [r, g, b, a] for linear blending in an SRGB8_ALPHA8 target
// over `gRgb` (sRGB) / `gLin` (linear) so the resulting encoded pixel matches rest 2D/RGBA8 sRGB compositing
// (prevents generator marks, mirrors, and tints from jumping brighter during motion blur).
export function rgbaOverGroundToLin(rgba, gRgb, gLin) {
  const a = rgba[3];
  if (!(a > 0)) return [0, 0, 0, 0];
  if (a >= 1) return [srgbChanToLin(rgba[0]), srgbChanToLin(rgba[1]), srgbChanToLin(rgba[2]), 1];
  const m0 = srgbChanToLin(a * rgba[0] + (1 - a) * gRgb[0]);
  const m1 = srgbChanToLin(a * rgba[1] + (1 - a) * gRgb[1]);
  const m2 = srgbChanToLin(a * rgba[2] + (1 - a) * gRgb[2]);
  const c0 = srgbChanToLin(rgba[0]);
  const c1 = srgbChanToLin(rgba[1]);
  const c2 = srgbChanToLin(rgba[2]);
  const g0 = gLin[0], g1 = gLin[1], g2 = gLin[2];
  const d0 = c0 - g0, d1 = c1 - g1, d2 = c2 - g2;
  const e0 = m0 - g0, e1 = m1 - g1, e2 = m2 - g2;
  const den = d0 * d0 + d1 * d1 + d2 * d2;
  const aBest = den > 1e-12 ? (e0 * d0 + e1 * d1 + e2 * d2) / den : a;
  let aMin = 1e-4;
  const boundA = (m, g) => {
    if (g > 1e-6) aMin = Math.max(aMin, 1 - m / g);
    if (g < 1 - 1e-6) aMin = Math.max(aMin, (m - g) / (1 - g));
  };
  boundA(m0, g0);
  boundA(m1, g1);
  boundA(m2, g2);
  const aL = Math.max(aMin, Math.min(1, aBest));
  return [
    clamp01((m0 - (1 - aL) * g0) / aL),
    clamp01((m1 - (1 - aL) * g1) / aL),
    clamp01((m2 - (1 - aL) * g2) / aL),
    aL,
  ];
}

export function psuMul4(a, b) {
  const ar1 = a[0], ai1 = a[1], br1 = a[2], bi1 = a[3];
  const ar2 = b[0], ai2 = b[1], br2 = b[2], bi2 = b[3];
  return [
    (ar1 * ar2 - ai1 * ai2) + (br1 * br2 + bi1 * bi2),
    (ar1 * ai2 + ai1 * ar2) + (bi1 * br2 - br1 * bi2),
    (ar1 * br2 - ai1 * bi2) + (br1 * ar2 + bi1 * ai2),
    (ar1 * bi2 + ai1 * br2) + (bi1 * ar2 - br1 * ai2),
  ];
}

export function genExp4(X, tau) {
  const k = X.k || 0, br = X.br || 0, bi = X.bi || 0;
  const d = (br * br + bi * bi - k * k) * tau * tau;
  let c, s;
  if (d > 1e-7) { const th = Math.sqrt(d); c = Math.cosh(th); s = Math.sinh(th) / th; }
  else if (d < -1e-7) { const th = Math.sqrt(-d); c = Math.cos(th); s = Math.sin(th) / th; }
  else { c = 1 + 0.5 * d; s = 1 + d / 6; }
  s *= tau;
  return [c, s * k, s * br, s * bi];
}

export function uhpMob4(X, tau, cosA, sinA) {
  const g = genExp4(X, tau);
  const pr = cosA * g[2] - sinA * g[3];
  const pi = sinA * g[2] + cosA * g[3];
  return [g[0] + pi, pr + g[1], pr - g[1], g[0] - pi];
}

/**
 * The shutter's taps in the plane (the Euclidean prints' fast pass, chain-gl.js runFastPlaneBlurPass; the fluid's
 * plane pass is the same with no zoom): the motion X (a turn at the rate 2 k, a slide (br, bi) in units of the
 * picture, scalePx pixels to the unit) at the moments tau0 + (j + off) * (tau1 - tau0) / taps, each a map of four
 * numbers into `out` (the turn's cos and sin, then the slide, all times exp of a zoom that goes from z0 to z1 over the
 * span). Into `jitStep` go the four numbers by which a jittered pixel moves on from one moment to the next (uJitStep).
 * Returns whether the motion is a pure slide (no turn and no zoom): its maps are then [1, 0, slide in pixels].
 * `stepT`: the time of the whole step that the zoom and the slide were made in together. They are one motion then, a similarity that
 * leaves one point where it is, the place under the hand, and each moment is that motion's own. (A slide at an even pace beside a growth
 * at an even rate moves that point: 260 px aside of the middle by 2 px, at 9 % a picture.) Allocates nothing.
 */
export function fillPlaneTapMats(out, jitStep, X, tau0, tau1, taps, off, scalePx, z0 = 0, z1 = 0, baseTheta = 0, stepT = 0) {
  const k = X.k || 0, br = X.br || 0, bi = X.bi || 0;
  const hasZoom = Math.abs(z0) + Math.abs(z1) > 1e-6;
  const pureTrans = Math.abs(k) < 1e-6 && Math.abs(baseTheta) < 1e-6 && !hasZoom;
  const dt = (tau1 - tau0) / taps, dz = (z1 - z0) / taps;
  if (pureTrans) {
    jitStep[0] = dt * br * scalePx; jitStep[1] = dt * bi * scalePx; jitStep[2] = 0; jitStep[3] = 0;
    for (let j = 0; j < taps; j++) {
      const tau = tau0 + (j + off) * dt, o = j * 4;
      out[o] = 1; out[o + 1] = 0; out[o + 2] = tau * br * scalePx; out[o + 3] = tau * bi * scalePx;
    }
  } else {
    jitStep[0] = 2 * k * dt; jitStep[1] = br; jitStep[2] = bi; jitStep[3] = dt;
    for (let j = 0; j < taps; j++) {
      const tau = tau0 + (j + off) * dt, th = baseTheta + 2 * k * tau;
      const zScale = hasZoom ? Math.exp(z0 + (j + off) * dz) : 1;
      const c = Math.cos(th), s = Math.sin(th);
      const A = Math.abs(th) > 1e-4 ? s / th : 1 - (th * th) / 6;
      const B = Math.abs(th) > 1e-4 ? (1 - c) / th : 0.5 * th;
      const o = j * 4;
      out[o] = c * zScale; out[o + 1] = s * zScale;
      if (hasZoom && stepT > 0) {
        // (the step's slide, S, at the size of now, and of it (g^u e^(i u a) - 1) / (g e^(i a) - 1), with a the step's turn, g its growth, u = tau / stepT)
        const a = 2 * k * stepT, g = Math.exp(((z1 - z0) / (tau1 - tau0)) * stepT), a1 = Math.abs(a) > 1e-4 ? Math.sin(a) / a : 1 - (a * a) / 6, b1 = Math.abs(a) > 1e-4 ? (1 - Math.cos(a)) / a : 0.5 * a;
        const sx = stepT * (br * a1 - bi * b1), sy = stepT * (br * b1 + bi * a1), nx = zScale * c - 1, ny = zScale * s, dx = g * Math.cos(a) - 1, dy = g * Math.sin(a), d = 1 / (dx * dx + dy * dy);
        const qx = (nx * dx + ny * dy) * d, qy = (ny * dx - nx * dy) * d;
        out[o + 2] = qx * sx - qy * sy; out[o + 3] = qx * sy + qy * sx;
        continue;
      }
      out[o + 2] = tau * (br * A - bi * B) * zScale; out[o + 3] = tau * (br * B + bi * A) * zScale;
    }
  }
  return pureTrans;
}

/**
 * How far the fastest place of the band's picture goes while the shutter is open, CSS px: at its middle, at its sides and
 * near its two edges. (The band is the half-plane whose point at infinity is its right end, through a logarithm: chart.js.)
 */
export function bandMaxTravelPx(G, gW, gH, X, open) {
  const m = uhpMob4(X, open, 0, 1);
  const along = G.upright ? gH : gW, cross = G.upright ? gW : gH;
  const xh = along / (2 * G.S), yh = Math.min(Math.PI / 2 - 4 / G.S, cross / (2 * G.S));
  let best = 0;
  for (const fx of [-0.96, -0.5, 0, 0.5, 0.96]) {
    for (const fy of [-0.9, -0.45, 0, 0.45, 0.9]) {
      const x = fx * xh, y = fy * yh, e = Math.exp(x), u = -e * Math.sin(y), v = e * Math.cos(y);
      const dr = m[2] * u + m[3], di = m[2] * v, den = dr * dr + di * di;
      if (!(den > 1e-12)) continue;
      const u2 = ((m[0] * u + m[1]) * dr + m[0] * v * di) / den, v2 = v / den;
      const d = Math.hypot(Math.log(Math.hypot(u2, v2)) - x, Math.atan2(-u2, v2) - y) * G.S;
      if (d > best && Number.isFinite(d)) best = d;
    }
  }
  return best;
}

export function uhpMaxTravelPx(G, gW, gH, X, open) {
  const m = uhpMob4(X, open, G.cosA, G.sinA);
  const uSpan = gW / (2 * G.S), vTop = Math.max(0.2, (G.y0 - 4) / G.S);
  const probes = [
    [0, Math.min(1, 0.5 * vTop)],
    [0, 0.9 * vTop],
    [-0.85 * uSpan, 0.85 * vTop],
    [0.85 * uSpan, 0.85 * vTop],
    [-0.85 * uSpan, 0.15 * vTop],
    [0.85 * uSpan, 0.15 * vTop],
  ];
  let best = 0;
  for (let i = 0; i < probes.length; i++) {
    const u = probes[i][0], v = probes[i][1];
    const dr = m[2] * u + m[3], di = m[2] * v;
    const den = dr * dr + di * di;
    if (!(den > 1e-12)) continue;
    const nr = m[0] * u + m[1];
    const u2 = (nr * dr + m[0] * v * di) / den;
    const v2 = v / den;
    const dist = Math.hypot(u2 - u, v2 - v) * G.S;
    if (dist > best && Number.isFinite(dist)) best = dist;
  }
  return best;
}

/** How far the motion g (genExp4) takes the place (qx, qy) of the disc, of Klein's chart, of a radial view or of the geodesic strip, in its radii, y up: CSS px. (The ring knows slides along its waist alone, and those turn it) */
export function discTravelAt(G, g, qx, qy) {
  if (isRingGeom(G)) return 2 * Math.hypot(qx, qy) * G.Rpx * Math.abs(Math.sin(G.rn * Math.atanh(Math.max(-1, Math.min(1, g[2] / g[0])))));
  const isStrip = isStripGeom(G), isKlein = G.chartId === KLEIN_ID, isRadial = G.chartId === RADIAL_ID && !isStrip, r2 = qx * qx + qy * qy;
  let u = qx, v = qy;
  if (isStrip) {
    const p = stripPoint(...stripOfPx(G, G.cx + qx * G.Rpx, G.cy - qy * G.Rpx));
    u = p[0] / (1 + p[2]); v = p[1] / (1 + p[2]);
  } else if (isKlein && r2 > 0) {
    const s = 1 / (1 + Math.sqrt(Math.max(1e-6, 1 - r2)));
    u *= s; v *= s;
  } else if (isRadial && r2 > 0) {
    const r = Math.sqrt(r2), s = Math.tanh(radialRho(G.rk, G.ra, r) / 2) / r;
    u *= s; v *= s;
  }
  const nr = g[0] * u - g[1] * v + g[2], ni = g[0] * v + g[1] * u + g[3];
  const dr = g[2] * u + g[3] * v + g[0], di = g[2] * v - g[3] * u - g[1];
  const d2 = dr * dr + di * di;
  if (!(d2 > 1e-12)) return 0;
  const u2 = (nr * dr + ni * di) / d2, v2 = (ni * dr - nr * di) / d2;
  let x2 = u2, y2 = v2;
  if (isStrip) {
    const k = 1 / Math.max(1e-14, 1 - u2 * u2 - v2 * v2), [x, y] = stripToPx(G, ...stripAt([2 * u2 * k, 2 * v2 * k]), [0, 0]);
    x2 = (x - G.cx) / G.Rpx; y2 = (G.cy - y) / G.Rpx;
  } else if (isKlein) {
    const k2 = 2 / (1 + u2 * u2 + v2 * v2);
    x2 *= k2; y2 *= k2;
  } else if (isRadial) {
    const w = Math.hypot(u2, v2), k2 = w > 1e-9 ? Math.min(1, radialR(G.rk, G.ra, 2 * Math.atanh(Math.min(w, 1 - 1e-12)))) / w : 0;
    x2 *= k2; y2 *= k2;
  }
  const dist = Math.hypot(x2 - qx, y2 - qy) * G.Rpx;
  return Number.isFinite(dist) ? dist : 0;
}

/**
 * Max screen travel (in CSS pixels) across the visible portion of the disc, of Klein's chart or of a radial view over `open`.
 * Clips probe points to `[0, gW] x [0, gH]` so deep zoom (`Rpx >> W`) never measures off-screen rotation travel.
 * (A radial view, radial-chart.js, by its own profile, as far as its rim: until Tue 22 Dec 2026 its way was read as the
 * disc's, which is 0.6 of it in the middle of o2's log-radial view: the moments of its exposure stood 1.6 times as far apart
 * as their count was made for.)
 */
export function discMaxTravelPx(G, gW, gH, X, open) {
  if (!G || !(G.Rpx > 0) || !X || !(open > 0)) return 0;
  if (!(X.k || 0) && !(X.br || 0) && !(X.bi || 0)) return 0;
  const w = gW > 0 ? gW : (G.W > 0 ? G.W : 2 * G.Rpx);
  const h = gH > 0 ? gH : (G.H > 0 ? G.H : 2 * G.Rpx);
  const qx0 = -G.cx / G.Rpx, qx1 = (w - G.cx) / G.Rpx;
  const qy0 = (G.cy - h) / G.Rpx, qy1 = G.cy / G.Rpx;
  const ax0 = Math.max(-0.96, qx0), ax1 = Math.min(0.96, qx1);
  const ay0 = Math.max(-0.96, qy0), ay1 = Math.min(0.96, qy1);
  if (ax0 > ax1 || ay0 > ay1) return 0;
  const g = genExp4(X, open);
  let best = 0;
  const probe = (qx, qy) => { if (qx * qx + qy * qy <= 0.921601) best = Math.max(best, discTravelAt(G, g, qx, qy)); };
  for (let i = 0; i < PROBE_DISC_PTS.length; i++) {
    const [px, py] = PROBE_DISC_PTS[i];
    if (px >= qx0 && px <= qx1 && py >= qy0 && py <= qy1) probe(px, py);
  }
  for (let ix = 0; ix <= 4; ix++) {
    const qx = ax0 + (ix / 4) * (ax1 - ax0);
    for (let iy = 0; iy <= 4; iy++) probe(qx, ay0 + (iy / 4) * (ay1 - ay0));
  }
  const addBoundaryCircleY = (qx) => {
    const y2 = 0.9216 - qx * qx;
    if (y2 < 0) return;
    const sy = Math.sqrt(y2);
    if (sy >= ay0 && sy <= ay1) probe(qx, sy);
    if (-sy >= ay0 && -sy <= ay1) probe(qx, -sy);
  };
  const addBoundaryCircleX = (qy) => {
    const x2 = 0.9216 - qy * qy;
    if (x2 < 0) return;
    const sx = Math.sqrt(x2);
    if (sx >= ax0 && sx <= ax1) probe(sx, qy);
    if (-sx >= ax0 && -sx <= ax1) probe(-sx, qy);
  };
  addBoundaryCircleY(ax0); addBoundaryCircleY(ax1);
  addBoundaryCircleX(ay0); addBoundaryCircleX(ay1);
  return best;
}

export function decimateClosedPoly(poly, step) {
  const m = poly.length;
  const out = [];
  for (let i = 0; i < m; i += step) out.push(poly[i]);
  return out;
}

// Smooth quadratic midpoint subdivision + ear-clipping triangulation + 1-px AA fringe for WebGL2 Commas.
const COMMA_ROUND_SHARP = (24 * Math.PI) / 180;
const COMMA_ROUND_TURN = (15 * Math.PI) / 180;

/**
 * Which points of a closed outline its curve is led by (indices, in order): every point where the outline turns
 * COMMA_ROUND_SHARP or more (the round of a comma's head) or that is given twice (its tip: both are kept, and the curve has
 * its corner there), and of the others so many that the outline turns no more than COMMA_ROUND_TURN between two that are
 * kept. hyp: the points lie on the hyperboloid (their angles are read in the Poincare disc, which keeps angles).
 */
export function commaRoundKeep(poly, hyp) {
  const n = poly.length;
  const X = new Float64Array(n), Y = new Float64Array(n), out = [];
  for (let i = 0; i < n; i++) {
    const q = poly[i], w = hyp ? 1 / (1 + q[2]) : 1;
    X[i] = q[0] * w; Y[i] = q[1] * w;
  }
  let acc = 0;
  for (let i = 0; i < n; i++) {
    const a = i === 0 ? n - 1 : i - 1, b = i + 1 === n ? 0 : i + 1;
    const ux = X[i] - X[a], uy = Y[i] - Y[a], vx = X[b] - X[i], vy = Y[b] - Y[i];
    const lu = ux * ux + uy * uy, lv = vx * vx + vy * vy;
    const twice = !(lu > 1e-18) || !(lv > 1e-18);
    const t = twice ? 0 : Math.abs(Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy));
    if (twice || t >= COMMA_ROUND_SHARP || acc + t > COMMA_ROUND_TURN) { out.push(i); acc = 0; }
    else acc += t;
  }
  return out.length >= 3 ? out : Array.from({ length: n }, (_, i) => i);
}

/** Twice the area inside a closed outline: positive where it runs anticlockwise, y up. */
export function signedArea2(xs, ys) {
  const n = xs.length;
  let area = 0;
  for (let i = 0; i < n; i++) {
    const j = i + 1 === n ? 0 : i + 1;
    area += xs[i] * ys[j] - xs[j] * ys[i];
  }
  return area;
}

export function earClip2D(xs, ys) {
  const n = xs.length;
  if (n < 3) return [];
  const idx = [];
  for (let i = 0; i < n; i++) idx.push(i);
  const tris = [];
  const cross = (a, b, c) => (xs[b] - xs[a]) * (ys[c] - ys[a]) - (ys[b] - ys[a]) * (xs[c] - xs[a]);
  const inTri = (p, a, b, c) => {
    const c1 = cross(a, b, p), c2 = cross(b, c, p), c3 = cross(c, a, p);
    return c1 >= -1e-12 && c2 >= -1e-12 && c3 >= -1e-12;
  };
  let guard = n * n + 16;
  while (idx.length > 3 && --guard > 0) {
    const m = idx.length;
    let clipped = false;
    for (let i = 0; i < m; i++) {
      const a = idx[(i + m - 1) % m], b = idx[i], c = idx[(i + 1) % m];
      if (cross(a, b, c) <= 1e-12) continue;
      let anyIn = false;
      for (let j = 0; j < m; j++) {
        const p = idx[j];
        if (p === a || p === b || p === c) continue;
        if (inTri(p, a, b, c)) { anyIn = true; break; }
      }
      if (!anyIn) {
        tris.push(a, b, c);
        idx.splice(i, 1);
        clipped = true;
        break;
      }
    }
    if (!clipped) {
      // Fallback: pick sharpest positive-area ear
      let bestI = 0, bestA = Infinity;
      for (let i = 0; i < m; i++) {
        const a = idx[(i + m - 1) % m], b = idx[i], c = idx[(i + 1) % m];
        const ar = cross(a, b, c);
        if (ar > 0 && ar < bestA) { bestA = ar; bestI = i; }
      }
      const a = idx[(bestI + m - 1) % m], b = idx[bestI], c = idx[(bestI + 1) % m];
      tris.push(a, b, c);
      idx.splice(bestI, 1);
    }
  }
  if (idx.length === 3) tris.push(idx[0], idx[1], idx[2]);
  return tris;
}

/**
 * The triangles of a polygon, cut again so that none of them is long and thin: the side between two of them is laid
 * along the other diagonal of the two, as long as a corner of the one lies inside the circle through the three of
 * the other (Delaunay's rule, by Lawson's turns). T: the corners' numbers, three to a triangle, in place. The
 * polygon's own sides are never touched, so the figure is the same; only its inside is cut another way.
 *
 * Why this rule: the points lie in the disc round the figure's own middle, and a chart draws every copy with
 * straight sides. The charts and the motions take circles to circles. A triangle whose circle lies inside the disc
 * keeps its sense under all of them, wherever the copy stands; one whose circle reaches past the rim is turned over
 * somewhere, and there it lies outside the figure. A band has rungs of its own width under this rule, and each rung's
 * circle is as small as the band.
 */
export function evenTris(T, xs, ys) {
  const n = xs.length, E = T.length, nb = new Int32Array(E).fill(-1), seen = new Map();
  const nextOf = (e) => (e % 3 === 2 ? e - 2 : e + 1);
  for (let e = 0; e < E; e++) {
    const a = T[e], b = T[nextOf(e)], key = a < b ? a * n + b : b * n + a, f = seen.get(key);
    if (f === undefined) seen.set(key, e);
    else { nb[e] = f; nb[f] = e; }
  }
  const todo = [];
  for (let e = 0; e < E; e++) if (nb[e] > e) todo.push(e);
  const join = (e, f) => { nb[e] = f; if (f >= 0) nb[f] = e; };
  for (let guard = 64 * E + 64; todo.length && guard > 0; guard--) {
    const e = todo.pop(), f = nb[e];
    if (f < 0) continue;
    const e1 = nextOf(e), e2 = nextOf(e1), f1 = nextOf(f), f2 = nextOf(f1);
    const a = T[e], b = T[e1], c = T[e2], d = T[f2];
    if (T[f] !== b || T[f1] !== a) continue;
    const ax = xs[a] - xs[d], ay = ys[a] - ys[d], bx = xs[b] - xs[d], by = ys[b] - ys[d], cx = xs[c] - xs[d], cy = ys[c] - ys[d];
    const aa = ax * ax + ay * ay, bb = bx * bx + by * by, cc = cx * cx + cy * cy;
    const in1 = aa * (bx * cy - cx * by), in2 = bb * (cx * ay - ax * cy), in3 = cc * (ax * by - bx * ay);
    if (!(in1 + in2 + in3 > 1e-9 * (Math.abs(in1) + Math.abs(in2) + Math.abs(in3)))) continue;
    // (the two triangles abc and bad become adc and bcd)
    const nf1 = nb[f1], ne2 = nb[e2], ne1 = nb[e1], nf2 = nb[f2];
    const t = e - (e % 3), u = f - (f % 3);
    T[t] = a; T[t + 1] = d; T[t + 2] = c;
    T[u] = b; T[u + 1] = c; T[u + 2] = d;
    join(t, nf1); join(t + 1, u + 1); join(t + 2, ne2); join(u, ne1); join(u + 2, nf2);
    todo.push(t, t + 2, u, u + 2);
  }
  return T;
}

// (the last few polygons' triangles: the copies of one figure round its point, turned, lie alike, and the next one's
// triangles are then known)
const CUT_KEPT = 4;
const cutKept = [];

/** The triangles of any polygon run anticlockwise, for a chart that bends it: cut by its corners, then evened out. */
export function cutFill(xs, ys) {
  const n = xs.length;
  for (let k = 0; k < cutKept.length; k++) {
    const T = cutKept[k];
    if (T.length !== 3 * (n - 2)) continue;
    let lies = true;
    for (let t = 0; t < T.length && lies; t += 3) {
      const a = T[t], b = T[t + 1], c = T[t + 2];
      lies = (xs[b] - xs[a]) * (ys[c] - ys[a]) - (ys[b] - ys[a]) * (xs[c] - xs[a]) > 1e-12;
    }
    if (!lies) continue;
    if (k) { cutKept.splice(k, 1); cutKept.unshift(T); }
    return evenTris(T.slice(), xs, ys);
  }
  const T = evenTris(earClip2D(xs, ys), xs, ys);
  if (T.length === 3 * (n - 2)) { cutKept.unshift(T); if (cutKept.length > CUT_KEPT) cutKept.pop(); }
  return T;
}

export const ID3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];

function hypDist3(a, b) {
  const ch = a[2] * b[2] - a[0] * b[0] - a[1] * b[1];
  return ch > 1 ? Math.acosh(ch) : 0;
}

function hypNorm3(x, y, z) {
  const s = 1 / Math.sqrt(Math.max(1e-12, z * z - x * x - y * y));
  return [x * s, y * s, z * s];
}

function hypLerp3(a, b, t) {
  if (t <= 0) return a;
  if (t >= 1) return b;
  const ch = a[2] * b[2] - a[0] * b[0] - a[1] * b[1];
  if (!(ch > 1 + 1e-10)) {
    const it = 1 - t;
    return hypNorm3(it * a[0] + t * b[0], it * a[1] + t * b[1], it * a[2] + t * b[2]);
  }
  const d = Math.acosh(ch);
  const invSh = 1 / Math.sinh(d);
  const wa = Math.sinh((1 - t) * d) * invSh;
  const wb = Math.sinh(t * d) * invSh;
  return hypNorm3(wa * a[0] + wb * b[0], wa * a[1] + wb * b[1], wa * a[2] + wb * b[2]);
}

/** How far out from the rim, in hyperbolic length, the point stands that names the way out there. */
const OUT_STEP = 0.005, OUT_CH = Math.cosh(OUT_STEP), OUT_SH = Math.sinh(OUT_STEP), _out = new Float64Array(3);
/**
 * The way out of an outline at its point p, from b before it to a after it, into _out: square to it by the exact tangents there, in the tangent plane of the hyperboloid at p. sign: +1 where the outline runs anticlockwise (y up),
 * whose right hand is out. A side with no length has no say; where neither has one it is p itself. (In numbers and with no list made: a slider asks it at every point of every stone's outline in each picture)
 */
function wayOut(px, py, pz, bx, by, bz, ax, ay, az, sign) {
  let nx = 0, ny = 0, nz = 0, ch = pz * az - px * ax - py * ay, x = ax - ch * px, y = ay - ch * py, z = az - ch * pz, l2 = x * x + y * y - z * z;
  // (the Lorentz cross product of p and a unit tangent is the unit tangent 90 degrees anticlockwise of that)
  if (l2 > 1e-14) {
    const k = 1 / Math.sqrt(l2);
    x *= k; y *= k; z *= k;
    nx += -sign * (py * z - pz * y); ny += -sign * (pz * x - px * z); nz += -sign * -(px * y - py * x);
  }
  // (the side that comes in, if it has a length as b sees it, by the way back along it)
  ch = bz * pz - bx * px - by * py; x = px - ch * bx; y = py - ch * by; z = pz - ch * bz;
  if (x * x + y * y - z * z > 1e-14) {
    ch = pz * bz - px * bx - py * by; x = bx - ch * px; y = by - ch * py; z = bz - ch * pz; l2 = x * x + y * y - z * z;
    if (l2 > 1e-14) {
      const k = 1 / Math.sqrt(l2);
      x = -(x * k); y = -(y * k); z = -(z * k);
      nx += -sign * (py * z - pz * y); ny += -sign * (pz * x - px * z); nz += -sign * -(px * y - py * x);
    }
  }
  const n2 = nx * nx + ny * ny - nz * nz;
  if (!(n2 > 1e-12)) { _out[0] = px; _out[1] = py; _out[2] = pz; return; }
  const se = OUT_SH * (1 / Math.sqrt(n2));
  x = OUT_CH * px + se * nx; y = OUT_CH * py + se * ny; z = OUT_CH * pz + se * nz;
  const s = 1 / Math.sqrt(Math.max(1e-12, z * z - x * x - y * y));
  _out[0] = x * s; _out[1] = y * s; _out[2] = z * s;
}
export function hypOutwardPt(p, prev, next, sign) {
  wayOut(p[0], p[1], p[2], prev[0], prev[1], prev[2], next[0], next[1], next[2], sign);
  return [_out[0], _out[1], _out[2]];
}

/** The way out of a closed outline at each of its points (`sign`: +1 where it runs anticlockwise, y up). */
function outwardPts(rim, sign) {
  const n = rim.length, out = new Array(n);
  for (let i = 0; i < n; i++) {
    out[i] = hypOutwardPt(rim[i], rim[i === 0 ? n - 1 : i - 1], rim[i + 1 === n ? 0 : i + 1], sign);
  }
  return out;
}

// (Each of the builders below writes its corners itself, eight floats each: pos(3), out(3), meta(2: extrude, alpha).
// Through one pen for all, whichever builder came second cost a fifth to a third more a mesh, and a drag that changes the
// surface builds its meshes again at every frame.)
const figureMesh = (verts) => ({ data: new Float32Array(verts), vertCount: verts.length / 8 });

// ---- the mesh of a stone's fill
//
// A slider makes that of every stone anew in each picture. It is made from and into rows of numbers that are kept and grow with the largest stone. (Through lists of points and of numbers, until Wed 30 Dec 2026, it took twice as
// long and more, and left the collector three times what goes to the card.)
//   places   three numbers each. A place is told by where its three begin
//   corners  as they go to the card
//   apart    how far the two places of a pair lie apart (layRows), and by1 is 1 / sinh of that;  sinhs: the sinh of the shares of it, row by row
let places = new Float64Array(6144), corners = new Float32Array(65536), nCorners = 0, apart = new Float64Array(1024), by1 = new Float64Array(1024), sinhs = new Float64Array(8192), from = new Int32Array(1024), onto = new Int32Array(1024);
const roomFor = (row, need) => (need <= row.length ? row : new row.constructor(2 * need));
const put = (o, p) => { places[o] = p[0]; places[o + 1] = p[1]; places[o + 2] = p[2]; };
/** cosh of how far the places a and b lie apart. */
const coshOf = (a, b) => places[a + 2] * places[b + 2] - places[a] * places[b] - places[a + 1] * places[b + 1];

/** So many triangles and so many sides of an outline are all that comes: the corners begin anew, and have the room. */
function beginMesh(triangles, sides) { nCorners = 0; corners = roomFor(corners, 24 * triangles + 48 * sides); }
/** A corner at the place p that moves out towards the place o by `ext` px, with the light `alp`. */
function corner(p, o, ext, alp) {
  const C = corners, P = places, k = nCorners;
  C[k] = P[p]; C[k + 1] = P[p + 1]; C[k + 2] = P[p + 2]; C[k + 3] = P[o]; C[k + 4] = P[o + 1]; C[k + 5] = P[o + 2]; C[k + 6] = ext; C[k + 7] = alp;
  nCorners = k + 8;
}
/** A triangle inside the figure. */
function tri(a, b, c) { corner(a, a, 0, 1); corner(b, b, 0, 1); corner(c, c, 0, 1); }
/** The 1-px AA fringe along the closed outline of the n places from `rim` on, out towards those that are laid behind them. */
function fringe(rim, n, sign) {
  const out = rim + 3 * n, P = places;
  for (let i = 0; i < n; i++) {
    const p = rim + 3 * i, b = rim + 3 * (i === 0 ? n - 1 : i - 1), a = rim + 3 * (i + 1 === n ? 0 : i + 1), o = p + 3 * n;
    wayOut(P[p], P[p + 1], P[p + 2], P[b], P[b + 1], P[b + 2], P[a], P[a + 1], P[a + 2], sign);
    P[o] = _out[0]; P[o + 1] = _out[1]; P[o + 2] = _out[2];
  }
  for (let i = 0; i < n; i++) {
    const j = i + 1 === n ? 0 : i + 1, p = rim + 3 * i, q = rim + 3 * j, op = out + 3 * i, oq = out + 3 * j;
    corner(p, p, 0, 1); corner(q, q, 0, 1); corner(q, oq, 1, 0);
    corner(p, p, 0, 1); corner(q, oq, 1, 0); corner(p, op, 1, 0);
  }
}
/** The mesh as it stands in `corners`: whoever asks for it sends it to the card before the next one is made. */
const meshNow = () => ({ data: corners.subarray(0, nCorners), vertCount: nCorners / 8 });

/**
 * The places at even shares of the way between the two of each pair, from[k] and onto[k], of which there are n: rows 1 to R - 1, laid one after another from `to` on, as hypLerp3 has each. `apart` has how far the two lie apart.
 */
function layRows(n, R, to) {
  const P = places;
  by1 = roomFor(by1, n); sinhs = roomFor(sinhs, n * R);
  for (let k = 0; k < n; k++) by1[k] = coshOf(from[k], onto[k]) > 1 + 1e-10 ? 1 / Math.sinh(apart[k]) : 0;
  for (let r = 1; r < R; r++) for (let k = 0, t = r / R; k < n; k++) sinhs[r * n + k] = by1[k] ? Math.sinh(t * apart[k]) : 0;
  for (let r = 1, o = to; r < R; r++) {
    // (what is left of the way is most often a share that another row has gone, to the last bit)
    const t = r / R, left = 1 - t, had = left === (R - r) / R ? (R - r) * n : -1;
    for (let k = 0; k < n; k++, o += 3) {
      const a = from[k], b = onto[k], w = by1[k], u = w ? (had >= 0 ? sinhs[had + k] : Math.sinh(left * apart[k])) * w : left, v = w ? sinhs[r * n + k] * w : t;
      const x = u * P[a] + v * P[b], y = u * P[a + 1] + v * P[b + 1], z = u * P[a + 2] + v * P[b + 2], s = 1 / Math.sqrt(Math.max(1e-12, z * z - x * x - y * y));
      P[o] = x * s; P[o + 1] = y * s; P[o + 2] = z * s;
    }
  }
}

/** The fill of an open band or of a cusp's (`half`: so many points its rim has, and as many its floor): a grid of rows from the floor to the rim, so that no triangle has a long side in any chart. */
function stripMesh(poly, half, finer) {
  // The line follows a smooth open curve. Add the same samples to the
  // fill, pairing each new point with the same fraction of its floor step.
  // subdivideH2 retains the original points, including both endpoints.
  const rim = Object.assign(poly.slice(0, half), { open: true, prev: poly.prev, next: poly.next }), curve = (finer ? subdivideH2(rim, finer) : curveOf(rim)).pts;
  // 1. Subdivide along the strip so every rim/floor step has short hyperbolic length
  const MAX_U_H = 0.16, rimPts = [rim[0]], flrPts = [poly[2 * half - 1]];
  for (let k = 0, start = 0; k < half - 1; k++) {
    const end = curve.indexOf(rim[k + 1], start + 1), f0 = poly[2 * half - 1 - k], f1 = poly[2 * half - 2 - k];
    const sub = Math.max(1, Math.min(8, Math.ceil(hypDist3(f0, f1) / (end - start) / MAX_U_H)));
    for (let j = start; j < end; j++) for (let s = 1; s <= sub; s++) {
      rimPts.push(s === sub ? curve[j + 1] : hypLerp3(curve[j], curve[j + 1], s / sub));
      flrPts.push(hypLerp3(f0, f1, (j - start + s / sub) / (end - start)));
    }
    start = end;
  }
  // 2. Subdivide radially from floor to rim along each paired ray
  const K = rimPts.length, MAX_R_H = 0.22, MOST = 12;
  places = roomFor(places, 3 * ((MOST + 1) * K + 2 * (2 * K + 2 * MOST)));
  apart = roomFor(apart, K); from = roomFor(from, K); onto = roomFor(onto, K);
  let maxRad = 0;
  for (let k = 0; k < K; k++) {
    put(from[k] = 3 * k, flrPts[k]); put(onto[k] = 3 * (K + k), rimPts[k]);
    const ch = coshOf(from[k], onto[k]);
    maxRad = Math.max(maxRad, apart[k] = ch > 1 ? Math.acosh(ch) : 0);
  }
  const R = Math.max(2, Math.min(MOST, Math.ceil(maxRad / MAX_R_H))), rowAt = (r) => 3 * K * (r === 0 ? 0 : r === R ? 1 : r + 1);
  layRows(K, R, 6 * K);
  // 3. Emit interior quad-grid triangles
  beginMesh(2 * R * (K - 1), 2 * (K + R - 1));
  for (let r = 0; r < R; r++) for (let k = 0, a = rowAt(r), d = rowAt(r + 1); k < K - 1; k++, a += 3, d += 3) { tri(a, a + 3, d + 3); tri(a, d + 3, d); }
  // 4. Perimeter loop (rim -> right end -> floor reversed -> left end) for 1-px AA fringe
  const loop = rowAt(R - 1) + 3 * K, P = places;
  let end = loop;
  const goOn = (at) => { P[end] = P[at]; P[end + 1] = P[at + 1]; P[end + 2] = P[at + 2]; end += 3; };
  for (let k = 0; k < K; k++) goOn(rowAt(R) + 3 * k);
  for (let r = R - 1; r >= 1; r--) goOn(rowAt(r) + 3 * (K - 1));
  for (let k = K - 1; k >= 0; k--) goOn(3 * k);
  for (let r = 1; r < R; r++) goOn(rowAt(r));
  let area = 0;
  for (let a = loop; a < end; a += 3) {
    const b = a + 3 === end ? loop : a + 3, wa = 1 / (1 + P[a + 2]), wb = 1 / (1 + P[b + 2]);
    area += (P[a] * wa) * (P[b + 1] * wb) - (P[b] * wb) * (P[a + 1] * wa);
  }
  fringe(loop, (end - loop) / 3, area >= 0 ? 1 : -1);
  return meshNow();
}

/** The fill of a closed stone: rings about its middle where that sees all of its rim, else the triangles of its corners. */
function roundMesh(poly, finer) {
  // A closed pebble must meet its Catmull-Rom rim too. Straight chords
  // between the original points left wedges of ground under the curved line,
  // especially at the top of the half plane (Sat 12 Dec, 17:52).
  const pts = (finer ? subdivideH2(poly, finer) : curveOf(poly)).pts, ring = [], isPoint = [];
  for (let i = 0, k = 0; i < pts.length; i++) {
    // (the outline's own points come in their order among those that are new)
    const own = pts[i] === poly[k];
    if (own) k++;
    if (!ring.length || hypDist3(ring[ring.length - 1], pts[i]) > 1e-6) { ring.push(pts[i]); isPoint.push(own); }
  }
  while (ring.length > 2 && hypDist3(ring[0], ring[ring.length - 1]) < 1e-6) { ring.pop(); isPoint.pop(); }
  const N = ring.length;
  nCorners = 0;
  if (N < 3) return meshNow();
  const xs = new Array(N), ys = new Array(N);
  let sx = 0, sy = 0, sz = 0;
  for (let i = 0; i < N; i++) {
    const p = ring[i];
    const w = 1 / (1 + p[2]);
    xs[i] = p[0] * w;
    ys[i] = p[1] * w;
    sx += p[0]; sy += p[1]; sz += p[2];
  }
  if (signedArea2(xs, ys) < 0) { ring.reverse(); isPoint.reverse(); xs.reverse(); ys.reverse(); }
  // (the middle, the rim and the ways out of it stand first, and then the rows between)
  const MOST = 8, P = (places = roomFor(places, 3 * (1 + 2 * N + MOST * N))), rim = 3;
  put(0, hypNorm3(sx, sy, sz));
  for (let i = 0; i < N; i++) put(rim + 3 * i, ring[i]);
  apart = roomFor(apart, N); from = roomFor(from, N); onto = roomFor(onto, N);
  let sees = true, maxRad = 0;
  for (let i = 0; i < N && sees; i++) {
    const a = rim + 3 * i, b = rim + 3 * (i + 1 === N ? 0 : i + 1);
    sees = P[0] * (P[a + 1] * P[b + 2] - P[a + 2] * P[b + 1]) + P[1] * (P[a + 2] * P[b] - P[a] * P[b + 2]) + P[2] * (P[a] * P[b + 1] - P[a + 1] * P[b]) > 1e-9;
    if (!sees) break;
    const ch = coshOf(0, a);
    maxRad = Math.max(maxRad, apart[i] = ch > 1 ? Math.acosh(ch) : 0);
  }
  if (sees) {
    const R = Math.max(2, Math.min(MOST, Math.ceil(maxRad / 0.28)));
    // Keep the fine sampling at the perimeter. Carrying every new point
    // all the way to the centre quadrupled the triangles on seventeen twos.
    let n = 0;
    for (let i = 0; i < N; i++) if (i === 0 || isPoint[i] || Math.acosh(Math.max(1, coshOf(onto[n - 1], rim + 3 * i))) >= 0.16) { from[n] = 0; onto[n] = rim + 3 * i; apart[n] = apart[i]; n++; }
    const rows = rim + 6 * N;
    layRows(n, R, rows);
    beginMesh(2 * n * R + N, N);
    for (let r = 1; r < R; r++) for (let i = 0, row = rows + 3 * n * (r - 1), inner = row - 3 * n; i < n; i++) {
      const j = i + 1 === n ? 0 : i + 1;
      tri(r > 1 ? inner + 3 * i : 0, row + 3 * i, row + 3 * j);
      if (r > 1) tri(inner + 3 * i, row + 3 * j, inner + 3 * j);
    }
    // Join the last inner chord to its arc. The two half fans share the
    // middle point with the chord's triangle so no side has a T-junction.
    const inner = rows + 3 * n * (R - 2), last = rim + 3 * N;
    for (let i = 0; i < n; i++) {
      const a = inner + 3 * i, b = inner + 3 * (i + 1 === n ? 0 : i + 1), start = (onto[i] - rim) / 3, end = i + 1 < n ? (onto[i + 1] - rim) / 3 : N, mid = (start + end) >> 1;
      tri(a, rim + 3 * mid, b);
      for (let j = start, q = onto[i]; j < end; j++, q += 3) tri(j < mid ? a : b, q, q + 3 === last ? rim : q + 3);
    }
  } else {
    const tris = cutFill(xs, ys);
    beginMesh(tris.length / 3, N);
    for (let t = 0; t < tris.length; t += 3) tri(rim + 3 * tris[t], rim + 3 * tris[t + 1], rim + 3 * tris[t + 2]);
  }
  fringe(rim, N, 1);
  return meshNow();
}

/**
 * Build a curvature-conforming hyperbolic mesh for a filled pebble polygon (`look === 'fill'`).
 * Open band/cusp strips (`poly.half > 0`) are triangulated as a structured hyperbolic quad grid
 * between the paired rim and floor curves (eliminating giant ear-clipping chords under Möbius
 * transforms and canonical domain bakes). Closed fills subdivide any long hyperbolic triangle edge.
 * `finer`: { within }, for a side in the finer pieces of its line (smooth.js, subdivideH2).
 * { data, vertCount }: `data` is read before the next mesh is made (meshNow).
 */
export function buildHypFillMeshData(poly, finer) {
  if (!poly || poly.length < 3) return figureMesh([]);
  const half = poly.half | 0;
  return half >= 2 && poly.length === 2 * half ? stripMesh(poly, half, finer) : roundMesh(poly, finer);
}

/** Of how many points of a stone its light mesh takes one, and in how many rows it lays a strip from its floor to its rim. */
const LIGHT_STEP = 4, LIGHT_ROWS = 3;
/**
 * A stone for its copies that are drawn small (`light`: prints.js, crownPebble; chain-gl-ribbons.js, LIGHT_PX), with a tenth of the corners: every fourth of its
 * points, straight from each to the next, and the fringe; of a closed one every second, as a fan about its middle. A strip keeps three rows, for its two ends have
 * to follow the lines on which the next turns begin, whichever mesh those are laid with. Null where the middle does not see all of the rim, but for an outline that
 * says `light: 'cut'` (the blades of a Pinwheel, one behind the other): that is cut by its corners, as the full mesh is.
 */
export function buildLightFillMeshData(poly) {
  const half = poly.half | 0, strip = half >= 2 && poly.length === 2 * half, last = strip ? half - 1 : poly.length - 1, at = [], verts = [];
  // (and where the rim bends by more than half a px between two of them, in a copy as large as they go, 10 px from its place to the farthest of its rim, the point half way as well. At long Lengths the round heads of the stones were
  //  drawn pointed, up to 2 px off on 22∗∞ and 333∗∞ and 4 on 22∗3∞, and leapt to round as a hand brought them nearer)
  const step = strip ? LIGHT_STEP : LIGHT_STEP / 2, size = Math.sqrt((strip ? poly.slice(0, half) : poly).reduce((most, q) => Math.max(most, q[2] * q[2] - 1), 0));
  const go = (i, j) => { const k = (i + j) >> 1, q = poly[k]; if (k > i && (10 / size) * (q[2] + Math.sqrt(q[2] * q[2] - 1)) * hypDist3(q, hypLerp3(poly[i], poly[j], 0.5)) > 0.5) { go(i, k); go(k, j); } else at.push(j); };
  at.push(0); for (let i = 0; i < last; i += step) go(i, Math.min(last, i + step));
  const corner = (p, o, ext, alp) => { verts.push(p[0], p[1], p[2], o[0], o[1], o[2], ext, alp); };
  const tri = (a, b, c) => { corner(a, a, 0, 1); corner(b, b, 0, 1); corner(c, c, 0, 1); };
  // (row 0: the floor; the last one: the rim, or all there is of a closed one. The strip of a stone at a cusp runs nine down, and past its rim's own row it has the disc: next to the rim it has the row of the full mesh, the last of
  //  twelve, so that its ends lie on those of the turns that are laid with that. By thirds a black nick stood there, 2 px wide and 5 long, on 22∗2∞ and 22∗3∞)
  const part = (r) => (r === LIGHT_ROWS - 1 && poly.cuspE > 0 ? 11 / 12 : r / LIGHT_ROWS);
  const rows = strip ? Array.from({ length: LIGHT_ROWS + 1 }, (_, r) => at.map((i) => (r === 0 ? poly[2 * half - 1 - i] : r === LIGHT_ROWS ? poly[i] : hypLerp3(poly[2 * half - 1 - i], poly[i], part(r))))) : [at.map((i) => poly[i])];
  const rim = rows[rows.length - 1], m = rim.length, ring = rim.slice();
  if (strip) {
    for (let r = LIGHT_ROWS - 1; r > 0; r--) ring.push(rows[r][m - 1]);
    ring.push(...rows[0].slice().reverse());
    for (let r = 1; r < LIGHT_ROWS; r++) ring.push(rows[r][0]);
  }
  const n = ring.length;
  if (n < 3) return null;
  const way = signedArea2(ring.map((p) => p[0] / (1 + p[2])), ring.map((p) => p[1] / (1 + p[2]))) >= 0 ? 1 : -1;
  if (strip) for (let r = 0; r < LIGHT_ROWS; r++) for (let k = 0; k + 1 < m; k++) { tri(rows[r][k], rows[r][k + 1], rows[r + 1][k + 1]); tri(rows[r][k], rows[r + 1][k + 1], rows[r + 1][k]); }
  else if (poly.light === 'cut') {
    const tris = cutFill(ring.map((p) => p[0] / (1 + p[2])), ring.map((p) => p[1] / (1 + p[2])));
    for (let t = 0; t < tris.length; t += 3) tri(ring[tris[t]], ring[tris[t + 1]], ring[tris[t + 2]]);
  } else {
    const c = hypNorm3(...[0, 1, 2].map((k) => ring.reduce((sum, p) => sum + p[k], 0)));
    for (let i = 0; i < n; i++) {
      const a = ring[i], b = ring[(i + 1) % n];
      if (!(way * (c[0] * (a[1] * b[2] - a[2] * b[1]) + c[1] * (a[2] * b[0] - a[0] * b[2]) + c[2] * (a[0] * b[1] - a[1] * b[0])) > 1e-9)) return null;
      tri(c, a, b);
    }
  }
  const out = outwardPts(ring, way);
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; corner(ring[i], ring[i], 0, 1); corner(ring[j], ring[j], 0, 1); corner(ring[j], out[j], 1, 0); corner(ring[i], ring[i], 0, 1); corner(ring[j], out[j], 1, 0); corner(ring[i], out[i], 1, 0); }
  return figureMesh(verts);
}

/** How many pieces of curve a ladder's point leads (the other figures': 8, of half as many points). */
const LADDER_SUB = 4;
/** ... and into how many times as many it is cut, at the most, for a picture that has been brought nearer (smooth.js, HALVINGS). */
const FIGURE_FINER = 16;
/**
 * How far the straight pieces of a figure's curve stand off it, in the plane's unit, where each of the points X, Y that lead it (in the disc about the figure's middle, or in the flat plane) has `sub` of them. The curve goes from the middle
 * of one side of the outline to the middle of the next, bent towards the point between the two; and a chart that bends its lines adds what it does in smooth.js, offH2.
 */
function piecesOff(X, Y, isHyp, sub) {
  const m = X.length;
  let off = 0;
  for (let i = 0; i < m; i++) {
    const a = i ? i - 1 : m - 1, b = i + 1 < m ? i + 1 : 0, unit = isHyp ? 2 / Math.max(2e-3, 1 - X[i] * X[i] - Y[i] * Y[i]) : 1;
    const bend = Math.hypot(X[a] + X[b] - 2 * X[i], Y[a] + Y[b] - 2 * Y[i]) / 2, long = Math.hypot(X[b] - X[a], Y[b] - Y[a]) / (2 * sub);
    off = Math.max(off, (unit * bend) / (4 * sub * sub) + (isHyp ? (unit * long) ** 2 / 8 : 0));
  }
  return off;
}
/** That curve, `sub` places of it for each of the points: [xs, ys]. */
function curveLedBy(X, Y, sub) {
  const m = X.length, xs = [], ys = [];
  for (let i = 0; i < m; i++) {
    const prev = i === 0 ? m - 1 : i - 1, next = i + 1 === m ? 0 : i + 1;
    const ax = 0.5 * (X[prev] + X[i]), ay = 0.5 * (Y[prev] + Y[i]);
    const cx0 = X[i], cy0 = Y[i];
    const ex = 0.5 * (X[i] + X[next]), ey = 0.5 * (Y[i] + Y[next]);
    for (let s = 0; s < sub; s++) {
      const t = s / sub, it = 1 - t;
      xs.push(it * it * ax + 2 * it * t * cx0 + t * t * ex);
      ys.push(it * it * ay + 2 * it * t * cy0 + t * t * ey);
    }
  }
  return [xs, ys];
}
/** Is the outline a ladder (motifs.js, buildCommaPoly): its point k stands across the figure from its point n - 1 - k? */
const isLadder = (poly) => poly.half > 0 && poly.length === 2 * poly.half;
/**
 * The outline of a figure as the card has it (buildCommaMeshData), for the 2D canvas: { off, bends, ladder, at(sub) }. off: how far straight pieces from point to point stand off it, in the plane's unit, and `bends`, what of that is the doing of a
 * chart that draws a straight side as a curve; `sub` times as many pieces stand off by a sub²-th. at(sub): its places, three numbers each.
 */
export function figureOutline(poly, isHyp) {
  const ladder = isLadder(poly), led = ladder ? poly : commaRoundKeep(poly, isHyp).map((i) => poly[i]), w = (q) => (isHyp ? 1 / (1 + q[2]) : 1), X = led.map((q) => q[0] * w(q)), Y = led.map((q) => q[1] * w(q)), made = new Map();
  const side = (i) => { const b = i + 1 < X.length ? i + 1 : 0; return (2 * Math.hypot(X[b] - X[i], Y[b] - Y[i])) / Math.max(2e-3, 1 - X[i] * X[i] - Y[i] * Y[i]); };
  return {
    ladder, off: piecesOff(X, Y, isHyp, 1), bends: isHyp ? X.reduce((most, _, i) => Math.max(most, side(i) ** 2 / 8), 0) : 0,
    at(sub) {
      let pts = made.get(sub);
      if (pts) return pts;
      const [xs, ys] = curveLedBy(X, Y, sub);
      pts = new Float64Array(3 * xs.length);
      xs.forEach((x, i) => { const y = ys[i], k = isHyp ? 2 / Math.max(1e-6, 1 - x * x - y * y) : 1; pts[3 * i] = x * k; pts[3 * i + 1] = y * k; pts[3 * i + 2] = isHyp ? k - 1 : 1; });
      made.set(sub, pts);
      return pts;
    },
  };
}
/**
 * The triangles of a ladder of N points round its outline, rung by rung: [indices], each triangle run the way the
 * outline runs. `curved`: the points are those of the curve drawn through the ladder's own (buildCommaMeshData:
 * LADDER_SUB of them for each, the first of each half way from the point before), so that the point q stands
 * across from the point N - q, and the points 0 and N / 2 are the figure's two ends; else across from N - 1 - q.
 * `turned`: the points were put the other way round after the ladder was made.
 */
export function ladderTris(N, curved, turned) {
  const tris = [];
  // (in the order the ladder was made in; a triangle (a, b, c) there is (a, c, b) of the turned outline)
  const at = (q) => (turned ? N - 1 - q : q);
  const put = (a, b, c) => { if (turned) tris.push(at(a), at(c), at(b)); else tris.push(a, b, c); };
  if (curved) {
    const h = N >> 1;
    put(0, 1, N - 1);
    for (let q = 1; q < h - 1; q++) { put(q, q + 1, N - q - 1); put(q, N - q - 1, N - q); }
    put(h - 1, h, h + 1);
  } else {
    const h = N >> 1;
    for (let k = 0; k < h - 1; k++) { put(k, k + 1, N - 2 - k); put(k, N - 2 - k, N - 1 - k); }
  }
  return tris;
}

/**
 * The triangles of a print's figures (commas and their like) and the edge round each that fades out: { data, vertCount, off }, off: how far the pieces of their curves stand off them (piecesOff). With `within` in pieces that stand off by no
 * more than that. A finer curve has every point of a coarser one, so nothing leaps as a zoom goes from the one to the other.
 */
export function buildCommaMeshData(polys, C, isHyp, smooth = true, within = 0) {
  const verts = [];
  let off = 0;
  const C0 = C[0], C1 = C[1], C2 = C[2], C3 = C[3], C4 = C[4], C5 = C[5], C6 = C[6], C7 = C[7], C8 = C[8];
  const pushV = (p, o, ext, alp) => {
    verts.push(p[0], p[1], p[2], o[0], o[1], o[2], ext, alp);
  };
  const liftPt = (u, v) => {
    if (!isHyp) return [C0 * u + C1 * v + C2, C3 * u + C4 * v + C5, 1];
    let r2 = u * u + v * v;
    if (r2 > 0.998001) {
      const s = 0.999 / Math.sqrt(r2);
      u *= s; v *= s; r2 = 0.998001;
    }
    const inv = 1 / Math.max(1e-6, 1 - r2);
    const hx = 2 * u * inv, hy = 2 * v * inv, hz = (1 + r2) * inv;
    return [C0 * hx + C1 * hy + C2 * hz, C3 * hx + C4 * hy + C5 * hz, C6 * hx + C7 * hy + C8 * hz];
  };
  for (let pi = 0; pi < polys.length; pi++) {
    const poly = polys[pi];
    if (!poly || poly.length < 3) continue;
    // A LADDER (motifs.js, buildCommaPoly): the outline's point k stands across the figure from its point n - 1 - k.
    // Such a figure is cut into triangles rung by rung, and no triangle has a side longer than the figure is wide.
    // Cut by its corners alone (earClip2D), as they lie in the disc round its own middle, a comma, which is no
    // star, had triangles with a side as long as itself, and such a triangle is not that triangle in the half plane
    // or far from the middle: a straight facet stood across the comma's hollow side, the larger the closer he
    // looked (his note of Fri 11 Dec 2026, 15:38, of 23∞ in the half plane at five times: "I just zoomed in on the
    // commas visualization and it looks a little blocky").
    // ANY OTHER (a scroll, a plank) is cut by its corners and then evened out (cutFill), so that no chart and no
    // motion turns a triangle over. Until Sat 12 Dec 2026 it was cut by its corners alone: a facet of the dark
    // under-figure stood across a scroll's coil, another one in every copy and another at every place, so that it
    // came and went as the picture was zoomed or moved (his note of Fri 11 Dec 2026, 22:04, of oo in the Scrolls:
    // "my current, twist, twisty thingy, it's rendered, unevenly. … If I zoom out, the, the, the outline of the
    // thing just appears and disappears").
    const ladder = isLadder(poly);
    // (a ladder keeps all its points, so that they stay in pairs; its curve has half as many pieces a point)
    const keep = smooth && !ladder ? commaRoundKeep(poly, isHyp) : null;
    const m = keep ? keep.length : poly.length;
    const bx = [], by = [];
    for (let i = 0; i < m; i++) {
      const q = poly[keep ? keep[i] : i];
      const w = isHyp ? 1 / (1 + q[2]) : 1;
      bx.push(q[0] * w); by.push(q[1] * w);
    }
    let rawX, rawY;
    if (smooth && m >= 3) {
      const least = ladder ? LADDER_SUB : 8;
      let SUB = least, stands = piecesOff(bx, by, isHyp, SUB);
      while (within > 0 && stands > within && SUB < FIGURE_FINER * least) stands = piecesOff(bx, by, isHyp, (SUB *= 2));
      off = Math.max(off, stands);
      [rawX, rawY] = curveLedBy(bx, by, SUB);
    } else {
      rawX = bx; rawY = by;
    }
    // Deduplicate consecutive identical points (a ladder keeps them: its points are counted in pairs)
    const xs = [], ys = [];
    for (let i = 0; i < rawX.length; i++) {
      const px = rawX[i], py = rawY[i];
      const n = xs.length;
      if (!ladder && n > 0 && Math.hypot(px - xs[n - 1], py - ys[n - 1]) < 1e-7) continue;
      xs.push(px); ys.push(py);
    }
    while (!ladder && xs.length > 2 && Math.hypot(xs[0] - xs[xs.length - 1], ys[0] - ys[ys.length - 1]) < 1e-7) {
      xs.pop(); ys.pop();
    }
    const N = xs.length;
    if (N < 3) continue;
    // Ensure CCW orientation (positive signed area in y-up)
    const turned = signedArea2(xs, ys) < 0;
    if (turned) { xs.reverse(); ys.reverse(); }
    const pts3 = new Array(N);
    const out3 = new Array(N);
    const enx = new Float64Array(N), eny = new Float64Array(N);
    for (let i = 0; i < N; i++) {
      const j = i + 1 === N ? 0 : i + 1;
      const dx = xs[j] - xs[i], dy = ys[j] - ys[i], l = Math.hypot(dx, dy) || 1;
      enx[i] = dy / l; eny[i] = -dx / l; // outward right-hand normal for CCW in y-up
      pts3[i] = liftPt(xs[i], ys[i]);
    }
    const eps = 0.004;
    for (let i = 0; i < N; i++) {
      const prev = i === 0 ? N - 1 : i - 1;
      let nx = enx[prev] + enx[i], ny = eny[prev] + eny[i];
      const nl = Math.hypot(nx, ny);
      if (nl > 1e-5) { nx /= nl; ny /= nl; } else { nx = enx[i]; ny = eny[i]; }
      out3[i] = liftPt(xs[i] + eps * nx, ys[i] + eps * ny);
    }
    const tris = ladder ? ladderTris(N, smooth && m >= 3, turned) : cutFill(xs, ys);
    for (let t = 0; t < tris.length; t += 3) {
      const a = tris[t], b = tris[t + 1], c = tris[t + 2];
      pushV(pts3[a], pts3[a], 0, 1);
      pushV(pts3[b], pts3[b], 0, 1);
      pushV(pts3[c], pts3[c], 0, 1);
    }
    for (let i = 0; i < N; i++) {
      const j = i + 1 === N ? 0 : i + 1;
      pushV(pts3[i], pts3[i], 0, 1);
      pushV(pts3[j], pts3[j], 0, 1);
      pushV(pts3[j], out3[j], 1, 0);
      pushV(pts3[i], pts3[i], 0, 1);
      pushV(pts3[j], out3[j], 1, 0);
      pushV(pts3[i], out3[i], 1, 0);
    }
  }
  return { ...figureMesh(verts), off };
}

export function parseCssColor(col, fallback) {
  if (typeof col !== 'string') return fallback;
  if (col[0] === '#' && col.length >= 7) {
    const rgb = parseHexRgb(col);
    return [rgb[0], rgb[1], rgb[2], 1];
  }
  const m = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+)\s*)?\)$/.exec(col);
  return m ? [+m[1] / 255, +m[2] / 255, +m[3] / 255, m[4] === undefined ? 1 : +m[4]] : fallback;
}

export function mixRgb(a, b, t) {
  return [a[0] * (1 - t) + b[0] * t, a[1] * (1 - t) + b[1] * t, a[2] * (1 - t) + b[2] * t];
}
/** The ink of a band's rim, or of a figure's: its own colour, most of the way to the edge's. */
export const rimRgb = (rgb, edge) => mixRgb(rgb, edge, 0.62);

export function isCollapsedPoly(poly) {
  if (poly.open || poly.length < 3) return false;
  const q0 = poly[0];
  for (let i = 1; i < poly.length; i++) {
    const q = poly[i];
    if (Math.abs(q[0] - q0[0]) > 1e-5 || Math.abs(q[1] - q0[1]) > 1e-5 || Math.abs(q[2] - q0[2]) > 1e-5) {
      return false;
    }
  }
  return true;
}

let stripScratch = new Float32Array(256 * 12);

export function buildStripData(poly) {
  const m = poly.length;
  const open = !!poly.open;
  const pairs = open ? m : m + 1;
  const need = pairs * 2 * 12;
  if (need > stripScratch.length) {
    let next = stripScratch.length;
    while (next < need) next *= 2;
    stripScratch = new Float32Array(next);
  }
  const data = stripScratch, last = m - 1, first = poly[0], end = poly[last];
  for (let i = 0, ptr = 0; i < pairs; i++, ptr += 24) {
    const at = i === m ? 0 : i, curr = poly[at];
    // (an open strand goes on past its ends to the points that it is told there, or is cut off square)
    const prev = at > 0 ? poly[at - 1] : open ? poly.prev || first : end, next = at < last ? poly[at + 1] : open ? poly.next || end : first;
    const cap = !open || (at > 0 && at < last) ? 0 : at === 0 ? (poly.prev ? 0 : -1) : poly.next ? 0 : 1;
    data[ptr] = data[ptr + 12] = prev[0]; data[ptr + 1] = data[ptr + 13] = prev[1]; data[ptr + 2] = data[ptr + 14] = prev[2];
    data[ptr + 3] = data[ptr + 15] = curr[0]; data[ptr + 4] = data[ptr + 16] = curr[1]; data[ptr + 5] = data[ptr + 17] = curr[2];
    data[ptr + 6] = data[ptr + 18] = next[0]; data[ptr + 7] = data[ptr + 19] = next[1]; data[ptr + 8] = data[ptr + 20] = next[2];
    data[ptr + 9] = -1; data[ptr + 21] = 1; data[ptr + 10] = data[ptr + 22] = cap; data[ptr + 11] = data[ptr + 23] = 0;
  }
  return { data: data.subarray(0, need), vertCount: pairs * 2 };
}

export const clampPatZoom = (z) => (Number.isFinite(z) && z > 0 ? Math.max(0.35, Math.min(32.0, z)) : 1);

// ---- how small a moving picture is drawn
// A moving picture is drawn small: by its tier (DRS_TIERS: at rest, moving, moving fast) and, where it is blurred, no
// wider than BLUR_MAX_SIDE. Neither may take it under PX_PER_CSS_MIN pixels to the CSS pixel, nor both. Under one
// pixel to the CSS pixel a ribbon's outline, 1 to 2 CSS px wide, falls between the pixels and comes out as dashes: his
// note of Thu 3 Dec 2026, late, "when scrolling, my lines are kind of broken" (on the iPad a fast frame was drawn at
// 0.55 pixels to the CSS pixel: the cap halves its canvas, and the tier took 55% of that). One pixel to the CSS pixel
// is what a plain screen shows at rest, and what a blurred frame was drawn at before there were tiers (7fca2dce).
// What it costs is in the README ("Lines stay round while the picture moves"): the blur's own pass, at the screen's
// size, is the work of a moving frame; the small picture it reads from is a few hundredths of it.
export const DRS_TIERS = [1.0, 0.75, 0.55];
export const BLUR_MAX_SIDE = 800;
export const PX_PER_CSS_MIN = 1.0;

/**
 * The blur's own scale on a canvas of wPx by hPx device pixels, `dpr` of them to the CSS pixel: its longer side is
 * BLUR_MAX_SIDE at most, and never so short that the picture falls under PX_PER_CSS_MIN. (A cap in pixels is a rule
 * about one size of picture. These 800 were chosen when the picture was 798 CSS px wide; since it has the whole of a
 * wide window, his notes of Fri 11 Dec 2026, 16:38 and 18:24, it is 1376 on the iPad and 1705 on the laptop, and the
 * cap alone would draw a fast frame at 0.58 and 0.47 pixels to the CSS pixel.) With no `dpr` it is the cap alone.
 */
export const blurCapOf = (wPx, hPx, dpr = 0) => {
  const side = Math.max(1, wPx, hPx), least = dpr > 0 ? (PX_PER_CSS_MIN * side) / dpr : 0;
  return Math.min(1, Math.max(BLUR_MAX_SIDE, least) / side);
};

/** Tier-0 blur-FBO scale cap: keeps desktop/iPad Retina blur at native 1.0× up to 4096 px so sharp/blur paths match thickness and luminance. */
export const tier0BlurCapOf = (wPx, hPx) => {
  const maxSide = Math.max(1, wPx, hPx);
  if (maxSide <= 4096) return 1.0;
  return Math.min(1, Math.max(BLUR_MAX_SIDE, Math.min(4096, Math.round(0.86 * maxSide))) / maxSide);
};

export function blurOnsetRamp(travelPx, minPx = 1.5, spanPx = 1.75) {
  if (!(travelPx >= minPx)) return 0;
  return smooth((travelPx - minPx) / spanPx);
}

/**
 * The scale of tier i (0, 1, 2) on a canvas of `dpr` device pixels to the CSS pixel, on top of `cap` (the blur's own
 * scale there: blurCapOf; 1 where the picture is not blurred): the tier's own, or as much more as keeps the picture at
 * PX_PER_CSS_MIN pixels to the CSS pixel, and never over 1 (where the cap has taken the picture that low, a tier takes
 * nothing more).
 */
export function tierScaleOf(i, dpr, cap = 1) {
  const least = PX_PER_CSS_MIN / (Math.max(0.25, dpr || 1) * Math.max(1e-3, cap));
  return Math.max(DRS_TIERS[i], least > 0.97 ? 1 : least);
}
