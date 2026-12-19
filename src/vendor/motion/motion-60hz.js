// motion-60hz.js — 60 Hz refresh-counted grid pacing, exact Lie-group motion logs,
// and 2-pass WebGL2 shutter blur ("blur, 2 frames" at 60 Hz) from 60hz-motion-lab.
//
// Implements the findings of docs/60hz-motion-lab.html (standalone/sixty-hz-lab):
//   1. Measure display refresh rate over many rAF intervals; count refreshes and keep to a 60 Hz grid
//      (div = max(1, round(hz / 60)): every 2nd refresh on 120 Hz, every refresh on 60 Hz).
//   2. Autonomous motion (coast, fling, auto-pan, glides) never jumps after a late turn (step = 1 frame).
//      Hand-driven motion (drag, wheel) catches up and stretches the shutter across any gap > 2 frames.
//   3. One sharp frame blurred in 2 light passes of 12 taps (144 moments) along the exact group flow
//      exp(tau X) w over 2 frames at 60 Hz ("blur, 2 frames"), removing both still-eye ghost copies
//      and periodic-print flicker (e.g. Weave on 2222 at 0.5 step/frame) while surviving unseen single skips.
//   4. A caller in a hurry may ask for ONE pass (motion.passes === 1: the Fenchel-Nielsen page does while its
//      picture moves fast). Eight moments at the same eight places for every pixel are eight copies of the
//      picture, one beside the other: a line showed as a comb of eight lines (his note of Thu 3 Dec 2026, late:
//      "when scrolling, my lines are kind of broken ... keep lines looking smooth and round without sacrificing
//      speed performance"). So in the one pass each pixel takes its moments at places of its own: all eight are
//      shifted along the way by one fraction of the gap between two, and that fraction differs from pixel to
//      pixel and from frame to frame (interleaved gradient noise: any three-by-three pixels have nine well
//      spread values). The copies are gone; what is left is a fine grain in the smear, which the eye and the
//      next frame even out. It costs nothing: the same eight moments. The two passes are as they were.

import { so21ToPSU } from '../psu.js';
import { compileProgramBatch } from '../../gl-utils.js';
import { createRhythm } from '../../rhythm.js';

export const STANDARD_HZ = [24, 30, 48, 50, 60, 72, 75, 90, 100, 120, 144, 165, 180, 200, 240, 360];
export const PACER_LOCK_HZ = [60, 120, 144, 240];
// The other rates a screen runs at above 60 Hz. Until Fri 4 Dec 2026 the pacer knew only the four above: on a 90 Hz
// phone or a 75, 100 or 165 Hz monitor its rate stayed "60", and motion that steps once a frame (Play, a glide, a
// coast) took a sixtieth of a second's step in every refresh: 1.25 to 2.75 times too fast. These are taken on steadier
// evidence than the four (PACER_OTHER_IQR_MS), and never on the way DOWN: frames that come at half a faster screen's
// rate because each took two refreshes look just like a slower screen. (His ask that day: "Aiming for 60 hz sync on
// all devices".) Rates under 60 Hz stay out for the same reason: a browser that holds the page to 30 frames a second
// cannot be told from a page that takes two refreshes a frame.
// 360 Hz stays out as well: its 2.8 ms between frames is under what observeTs takes for a burst of frames, not a rate.
export const PACER_OTHER_HZ = STANDARD_HZ.filter((v) => v > 60 && v <= 240 && !PACER_LOCK_HZ.includes(v));
export const PACER_OTHER_IQR_MS = 0.8;
export const FRESH_GAP_FRAMES = 6;
export const DEFAULT_MOTION_CFG = Object.freeze({ rate: '60hz', shutter: 2, gate: 0 });

// ============================================================================
// 1. Hyperbolic PSU(1,1) Lie algebra (Poincaré disc automorphisms)
// ============================================================================

export const genZero = () => ({ k: 0, br: 0, bi: 0 });
export const genDelta = (X) => X.br * X.br + X.bi * X.bi - X.k * X.k;
export const genIsZero = (X) => !X || (Math.abs(X.k) + Math.abs(X.br) + Math.abs(X.bi) < 1e-12);

/** exp(tau X) as a proper PSU(1,1) spinor [Re a, Im a, Re b, Im b, 0]. */
export function genExp(X, tau) {
  const d = genDelta(X) * tau * tau;
  let c, s;
  if (d > 1e-10) { const th = Math.sqrt(d); c = Math.cosh(th); s = Math.sinh(th) / th; }
  else if (d < -1e-10) { const th = Math.sqrt(-d); c = Math.cos(th); s = Math.sin(th) / th; }
  else { c = 1 + d / 2; s = 1 + d / 6; }
  s *= tau;
  return [c, s * X.k, s * X.br, s * X.bi, 0];
}

/** Steady motion X in su(1,1) with exp(T X) = g for proper spinor g over duration T > 0. */
export function genLog(g, T) {
  if (!g || !(T > 1e-9)) return genZero();
  const sign = g[0] < 0 ? -1 : 1;
  const n = Math.sqrt(Math.max(1e-30, g[0] * g[0] + g[1] * g[1] - g[2] * g[2] - g[3] * g[3]));
  const c = (sign * g[0]) / n;
  const ai = (sign * g[1]) / n;
  const br = (sign * g[2]) / n;
  const bi = (sign * g[3]) / n;
  let f;
  if (c > 1 + 1e-12) { const th = Math.acosh(c); f = th / Math.sinh(th); }
  else if (c < 1 - 1e-12) { const th = Math.acos(Math.max(-1, c)); f = th / Math.sin(th); }
  else f = 1;
  return { k: (ai * f) / T, br: (br * f) / T, bi: (bi * f) / T };
}

/** Convert a proper SO+(2,1) 3x3 step matrix S to a PSU(1,1) spinor. */
export function so21StepToPSU(S) {
  if (!S) return [1, 0, 0, 0, 0];
  return so21ToPSU(S, false);
}

/** Distance (in units of the disc radius) that screen point w moves over time tau under X. */
export function psuTravel(X, tau, w) {
  const g = genExp(X, tau);
  const u = w[0], v = w[1];
  const nr = g[0] * u - g[1] * v + g[2], ni = g[0] * v + g[1] * u + g[3];
  const dr = g[2] * u + g[3] * v + g[0], di = g[2] * v - g[3] * u - g[1];
  const d2 = dr * dr + di * di;
  return Math.hypot((nr * dr + ni * di) / d2 - u, (ni * dr - nr * di) / d2 - v);
}

const PROBE_DISC_PTS = [[0, 0], [0.9, 0], [-0.9, 0], [0, 0.9], [0, -0.9], [0.96, 0], [-0.96, 0], [0, 0.96], [0, -0.96], [0.5, 0.5], [0.68, 0.68], [-0.68, 0.68], [0.68, -0.68], [-0.68, -0.68]];

/** Max screen travel (in disc-radius units) across the Poincaré disc over duration tau. */
export function psuMaxTravel(X, tau) {
  if (genIsZero(X) || !(tau > 0)) return 0;
  let far = 0;
  for (let i = 0; i < PROBE_DISC_PTS.length; i++) {
    const d = psuTravel(X, tau, PROBE_DISC_PTS[i]);
    if (d > far) far = d;
  }
  return far;
}

// ============================================================================
// 2. Euclidean SE(2) Lie algebra + Lagrange 2D lattice reduction
// ============================================================================

export const eI = () => [1, 0, 0, 0];
export function eMul(g, h) {
  return [
    g[0] * h[0] - g[1] * h[1],
    g[1] * h[0] + g[0] * h[1],
    g[0] * h[2] - g[1] * h[3] + g[2],
    g[1] * h[2] + g[0] * h[3] + g[3],
  ];
}
export const eApply = (g, w) => [g[0] * w[0] - g[1] * w[1] + g[2], g[1] * w[0] + g[0] * w[1] + g[3]];
export const eIsId = (g) => !g || (Math.abs(g[0] - 1) < 1e-13 && Math.abs(g[1]) < 1e-13 && Math.hypot(g[2], g[3]) < 1e-13);

const sinCosAB = (th) => (Math.abs(th) > 1e-5 ? [Math.sin(th) / th, (1 - Math.cos(th)) / th] : [1 - (th * th) / 6, th / 2]);

export function eExp(X, tau) {
  const th = 2 * X.k * tau;
  const [A, B] = sinCosAB(th);
  return [Math.cos(th), Math.sin(th), tau * (X.br * A - X.bi * B), tau * (X.br * B + X.bi * A)];
}

/** Steady motion X in se(2) with eExp(X, T) = g over duration T > 0. */
export function eLog(g, T) {
  if (!g || !(T > 1e-9)) return genZero();
  const th = Math.atan2(g[1], g[0]);
  const [A, B] = sinCosAB(th);
  const d = (A * A + B * B) * T;
  return { k: th / (2 * T), br: (g[2] * A + g[3] * B) / d, bi: (g[3] * A - g[2] * B) / d };
}

export function eTravel(X, tau, w) {
  const q = eApply(eExp(X, tau), w);
  return Math.hypot(q[0] - w[0], q[1] - w[1]);
}

/** Max travel in CSS pixels across a viewport rectangle [0, W] x [0, H] centered at (cx, cy) with scalePx. */
export function eMaxTravelPx(X, tau, W, H, cx, cy, scalePx) {
  if (genIsZero(X) || !(tau > 0) || !(scalePx > 0)) return 0;
  const corners = [
    [-cx / scalePx, -(H - cy) / scalePx],
    [(W - cx) / scalePx, -(H - cy) / scalePx],
    [-cx / scalePx, cy / scalePx],
    [(W - cx) / scalePx, cy / scalePx],
    [0, 0],
  ];
  let far = 0;
  for (let i = 0; i < corners.length; i++) {
    const d = eTravel(X, tau, corners[i]) * scalePx;
    if (d > far) far = d;
  }
  return far;
}

/**
 * Lagrange basis reduction of a 2D periodic lattice (v1, v2) in screen CSS px (Y-up).
 * Returns { mode: 2, e1, e2, inv: [a, b, c, d] } where inv * [e1 e2] = I,
 * or { mode: 1, e1 } if only 1D periodic (frieze), or { mode: 0 } if degenerate.
 */
export function buildPlaneLattice(v1, v2) {
  const l1 = v1 ? Math.hypot(v1[0], v1[1]) : 0;
  const l2 = v2 ? Math.hypot(v2[0], v2[1]) : 0;
  if (!(l1 > 1e-4) && !(l2 > 1e-4)) return { mode: 0, e1: [0, 0], e2: [0, 0], inv: [0, 0, 0, 0] };
  if (!(l2 > 1e-4)) return { mode: 1, e1: [v1[0], v1[1]], e2: [0, 0], inv: [0, 0, 0, 0] };
  if (!(l1 > 1e-4)) return { mode: 1, e1: [v2[0], v2[1]], e2: [0, 0], inv: [0, 0, 0, 0] };
  let a = [v1[0], v1[1]], b = [v2[0], v2[1]];
  if (Math.abs(a[0] * b[1] - a[1] * b[0]) < 1e-6 * l1 * l2) {
    const e = l1 <= l2 ? a : b;
    return { mode: 1, e1: e, e2: [0, 0], inv: [0, 0, 0, 0] };
  }
  for (let iter = 0; iter < 32; iter++) {
    let la = a[0] * a[0] + a[1] * a[1];
    let lb = b[0] * b[0] + b[1] * b[1];
    if (lb < la) { const t = a; a = b; b = t; const tl = la; la = lb; lb = tl; }
    if (la < 1e-12) break;
    const mu = Math.round((a[0] * b[0] + a[1] * b[1]) / la);
    if (mu === 0) break;
    b = [b[0] - mu * a[0], b[1] - mu * a[1]];
  }
  const det = a[0] * b[1] - a[1] * b[0];
  if (Math.abs(det) < 1e-9) return { mode: 1, e1: a, e2: [0, 0], inv: [0, 0, 0, 0] };
  const inv = [b[1] / det, -b[0] / det, -a[1] / det, a[0] / det];
  return { mode: 2, e1: a, e2: b, inv };
}

// ============================================================================
// 3. (The spherical SO(3) log, rot3Log and rot3IsZero, went with the Pattern pane's sphere on Sun 13 Dec 2026.)
// ============================================================================

// ============================================================================
// 4. Refresh-counted 60 Hz grid pacer (skips.js / lab.js rules 1–5)
// ============================================================================

/** Parse optional non-colliding motion overrides from URL query/hash (?rate=60|native&blur=2|1|0&gate=0). */
export function parseMotionConfig(search = '', hash = '') {
  const cfg = { ...DEFAULT_MOTION_CFG };
  const applyParams = (raw, allowShort) => {
    if (!raw) return;
    let q;
    try { q = new URLSearchParams(String(raw).replace(/^[?#]/, '')); } catch { return; }
    const rate = q.get('mrate') || (allowShort ? q.get('rate') : null);
    if (rate === '60' || rate === '60hz' || rate === 'base') cfg.rate = '60hz';
    else if (rate === 'native' || rate === 'full' || rate === '120' || rate === '120hz') cfg.rate = 'native';
    else if (rate === 'auto120' || rate === 'auto') cfg.rate = 'auto120';
    const blur = q.get('mblur') ?? (allowShort ? q.get('blur') : null);
    if (blur !== null && blur !== '') {
      const v = Number(blur);
      if (Number.isFinite(v)) cfg.shutter = Math.max(0, Math.min(2, v));
    }
    const gate = q.get('mgate') ?? (allowShort ? q.get('gate') : null);
    if (gate !== null && gate !== '') {
      const v = Number(gate);
      if (Number.isFinite(v)) cfg.gate = Math.max(0, Math.min(24, v));
    }
  };
  applyParams(search, true);
  applyParams(hash, false);
  return cfg;
}

// A picture's time is a sixtieth of a second, or the refreshes nearest under it; the next picture is due when this share of
// it has gone by. (Never more than a sixtieth: on a screen that is taken for one of 90 Hz still, and beats at 60 again,
// every beat is a picture's.)
const SIXTIETH = 1000 / 60;
const SOONEST = 0.78;
// In a run of beats that no screen makes (under 3.6 ms apart: a browser that does not keep to one, or the steps of a
// tool) the time itself is counted, and more of it has to have gone by.
const SOONEST_IN_A_RUN = 0.9;

/**
 * Every how-manyth refresh of a screen of `hz` is drawn: the first that comes a picture's time after the picture before it,
 * less what it may come sooner. Every one at 60, 72 and 75 Hz (and on slower screens); every second at 90, 100, 120 and
 * 144; every third at 165, 180 and 200; every fourth at 240.
 */
export const pictureEvery = (hz) => Math.max(1, Math.ceil((SOONEST * hz) / 60 - 1e-6));

// THE QUICKER WITNESS of the clock's rate (the pacer's stepUp, below). Android raises the clock from 60 to 120 Hz under a
// finger, and an iPad's frame does at its first tap; the pacer's own ring takes 0.8 to 1.1 s to follow. Three beats of a
// fast clock on end say that it is fast, twenty-four of 60 Hz that it is 60 again (that many, so that an iPad with a slow
// frame now and then does not swing between the two). It says which rate the pacer goes by, and nothing else: which beats
// are drawn in is the pacer's one rule.
const FAST_DT_MIN = 6.5;
const FAST_DT_MAX = 10.5;
const SLOW_DT_MIN = 14.0;
const SLOW_DT_MAX = 20.0;
const FAST_LOCK_STREAK = 3;
const SLOW_RELEASE_STREAK = 24;
const FAST_SNAP_HZ = [100, 120, 144];

function snapHighHz(estHz, capHz = Infinity) {
  const est = estHz > capHz ? capHz : estHz;
  let best = FAST_SNAP_HZ[0];
  let bestDiff = Math.abs(best - est);
  for (let i = 1; i < FAST_SNAP_HZ.length; i++) {
    const r = FAST_SNAP_HZ[i];
    if (r > capHz) break;
    const d = Math.abs(r - est);
    if (d < bestDiff) { best = r; bestDiff = d; }
  }
  const got = bestDiff / best <= 0.08 ? best : Math.round(est);
  return got > capHz ? capHz : got;
}

/**
 * The pacer: which frames of the browser's are drawn in. Sixty a second on every screen (or as near as its refreshes
 * allow, pictureEvery), each refresh in the native rate.
 *
 * THE RULE: a beat is a picture's turn when a picture's time has gone by since the last picture, COUNTED BY THE SCREEN'S
 * RHYTHM from the one beat to the other (rhythm.js) and not by the moments they were begun at. Until Sat 12 Dec 2026 it was the
 * moment: a frame that WebKit began 4 ms late had the next one, which was on time, 12.7 ms after it, under the 13.0
 * asked for, and the page let it go by and showed one picture for two refreshes (his notes of Fri 11 Dec, 10:23, "I'm
 * seeing a lot of skips when I'm scrolling", and Sat 12 Dec, 08:30, "It's jerky. It's like showing at 50-45 frames per
 * second on my Chrome iPad"; on that iPad two late pictures in three were of this kind). tools/pacer-beats.mjs sets it
 * beside the clocks of every screen and engine.
 *
 * ONE ANSWER A BEAT: whoever asks about a beat, and however often, hears the same. So all that draws on the page draws in
 * the same beats: the page's own loop, Unfold's, Zip it up's and the Clocks' (loop.js, pictureDue).
 *
 * The distance holds through a rest too: the first picture of a motion waits for the last one of the motion before. (A
 * repaint at rest used to be drawn in whatever beat it was asked for in, step()'s `force`: at 120 Hz that was 120 a
 * second under a hand that moves over the page. It waits its turn now, which after any rest is at once.)
 */
export function createMotionPacer(initialCfg = {}) {
  let rate = initialCfg.rate === 'native' ? 'native' : (initialCfg.rate === 'auto120' ? 'auto120' : '60hz');
  let auto120Ready = false;
  let shutter = Number.isFinite(initialCfg.shutter) ? Math.max(0, Math.min(2, initialCfg.shutter)) : 2;
  let gate = Number.isFinite(initialCfg.gate) ? Math.max(0, Math.min(24, initialCfg.gate)) : 0;

  let hz = 60;
  let nominalMs = 1000 / 60;
  let known = false;
  let lastTs = 0;
  let lastTickTs = 0;
  let subFrameBurst = false;
  let sinceEst = 0;
  const ring = [];
  let tick = 0;
  let started = false;
  let lateRefreshes = 0;
  let probeRaf = 0;
  const placeOf = createRhythm(typeof initialCfg.late === 'boolean' ? { late: initialCfg.late } : undefined);   // (`late`: the kind of browser, rhythm.js; a test says which)
  let drawnAt = 0, drawnGone = 0;          // the last picture: the time of its frame, and how far the rhythm had gone on by then
  let asked = null;                        // the beat last asked about, and what it was told
  // the quicker witness (stepUp): off until the page's loop puts it on (loop.js, attachFastStepUpPacer)
  let heeded = null, capHz = Infinity;     // once on: whether it is heeded now (the flag 'pacer.fastStepUp'), and the clock's highest rate
  let prev = 0;                            // the place of the beat before
  let fastStreak = 0, slowStreak = 0;
  const fastDts = new Float64Array(8);     // the last fast beats, all of one streak
  let fastDtCount = 0, fastDtHead = 0;
  const slowTs = [];
  let fastHz = 0;                          // the rate in force, 0: the ring's own
  let lastStepRejected = false;

  const native = () => rate === 'native' || (rate === 'auto120' && auto120Ready && hz >= 100);
  const everyOf = (v) => (native() ? 1 : pictureEvery(v));
  const baseDiv = () => everyOf(hz);

  function observeTs(ts, P = nominalMs) {
    if (!Number.isFinite(ts) || ts <= 0) return 1;
    if (!lastTs) {
      lastTs = ts;
      lastTickTs = ts;
      subFrameBurst = false;
      return 1;
    }
    const dt = ts - lastTs;
    lastTs = ts;
    if (!(dt > 0)) return 0;
    if (dt > 250) {
      // Tab switched away or long idle pause: do not pollute the interval ring or count as late ticks
      lastTickTs = ts;
      subFrameBurst = false;
      return 1;
    }
    // Unpaced / Metal backpressure sub-frame burst (< 3.6 ms): accumulate until a nominal frame elapses
    if (dt < 3.6) {
      subFrameBurst = true;
      const sinceTick = ts - (lastTickTs || ts);
      if (sinceTick < P * 0.90) return 0;
      lastTickTs = ts;
      return Math.max(1, Math.min(12, Math.round(sinceTick / P)));
    }
    subFrameBurst = false;
    const effDt = lastTickTs && ts - lastTickTs > dt ? (ts - lastTickTs) : dt;
    lastTickTs = ts;
    ring.push(dt);
    if (ring.length > 120) ring.shift();
    sinceEst++;
    const need = known ? 30 : (ring.length < 8 ? 4 : 8);
    if (sinceEst >= need && ring.length >= 4) {
      sinceEst = 0;
      const s = ring.slice().sort((a, b) => a - b);
      const n = s.length;
      const lo = Math.floor(n * 0.25);
      const hi = Math.max(lo + 1, Math.ceil(n * 0.75));
      let sum = 0;
      for (let i = lo; i < hi; i++) sum += s[i];
      const med = sum / (hi - lo);
      const q1 = s[lo];
      const q3 = s[hi - 1];
      const iqr = q3 - q1;
      // Reject bimodal burst+stall windows (e.g. Metal backpressure oscillating between ~4 ms and ~18 ms)
      const bimodal = iqr > 2.5 || q3 > q1 * 1.45;
      if (!bimodal && med > 1 && med < 100) {
        const est = 1000 / med;
        let near = PACER_LOCK_HZ.reduce((best, v) => (Math.abs(v - est) < Math.abs(best - est) ? v : best), 60);
        let snapped = Math.abs(near - est) / near < 0.06;
        // (one of the other rates, if the intervals are that steady and it is the nearer; only upward from a known rate: PACER_OTHER_HZ)
        const other = PACER_OTHER_HZ.reduce((best, v) => (Math.abs(v - est) < Math.abs(best - est) ? v : best), PACER_OTHER_HZ[0]);
        if (Math.abs(other - est) / other < 0.03 && Math.abs(other - est) < Math.abs(near - est) && iqr <= PACER_OTHER_IQR_MS && ring.length >= 12 && (!known || other > hz)) {
          near = other;
          snapped = true;
        }
        if (!known) {
          if (snapped) {
            hz = near;
            nominalMs = 1000 / hz;
            known = ring.length >= 16;
          }
        } else if (est > hz * 1.08 && snapped && iqr <= 2.2 && ring.length >= 24) {
          hz = near;
          nominalMs = 1000 / hz;
        } else if (est < hz * 0.92 && (near <= 60 || hz > 120 && near >= 100) && snapped && iqr <= 1.01 && ring.length >= 48) {
          // (down to 60, and from 144 or more to 120 or 100: half of the steps as long as that and alike are no 144 Hz with
          // refreshes lost. In Safari on his laptop the first beats of a busy load read as 144, and the page stayed there:
          // pictures 17, 17 and 8 ms apart, in one load of twelve)
          hz = near;
          nominalMs = 1000 / hz;
        }
      }
    }
    const ticks = Math.max(1, Math.min(12, Math.round(effDt / P)));
    if (ticks > 1 && known) lateRefreshes += ticks - 1;
    return ticks;
  }

  /** The beat of time `ts`, judged once: is it a picture's turn, and how many refreshes after the last picture. */
  function judge(ts, beatHz) {
    const P = 1000 / beatHz, div = everyOf(beatHz), valid = Number.isFinite(ts) && ts > 0;
    const ticks = observeTs(ts, P);
    tick += ticks;
    if (valid) placeOf(ts, P);
    const gone = placeOf.gone, since = gone - drawnGone, least = (subFrameBurst ? SOONEST_IN_A_RUN : SOONEST) * Math.min(div * P, SIXTIETH);
    const first = !valid || !(drawnAt > 0) || ts < drawnAt;
    const due = first || (native() && !subFrameBurst && since > 0) || since >= least;
    let gap = 0, fresh = false;
    if (due) {
      // (less than one, while the rate is still being learnt: a beat that comes much sooner than a refresh as the pacer has it,
      // on a fast screen right after a load or a return to the tab. The picture's time is what has gone by, then)
      const sooner = !known && !first && since < 0.9 * P;
      gap = sooner ? since / P : first || !started ? div : Math.max(1, Math.round(since / P));
      fresh = !started || gap > FRESH_GAP_FRAMES * div;
      started = true;
      if (valid) { drawnAt = ts; drawnGone = gone; }
    }
    return { ts, due, gap, fresh, ticks, hz: beatHz, div, P };
  }

  const isNativeRate = () => rate === 'native';
  const clearStreaks = () => { fastStreak = slowStreak = fastDtCount = fastDtHead = 0; slowTs.length = 0; };
  const isOverrideLive = () => {
    if (!heeded()) { if (fastHz > 0) { fastHz = 0; clearStreaks(); } return false; }
    return fastHz > 0 && !isNativeRate();
  };
  /** The rate that the pacer is to go by, where it is not the ring's own (0: it is). */
  const told = () => (isOverrideLive() ? fastHz : hz > capHz ? capHz : 0);
  const rateNow = () => told() || hz;

  function meanFastDt() {
    let sum = 0;
    for (let i = 0; i < fastDtCount; i++) sum += fastDts[i];
    return fastDtCount > 0 ? sum / fastDtCount : 1000 / 120;
  }

  /** A beat, for the rate alone: by its place, so that frames begun late do not break a streak. */
  function heed(ts) {
    const place = placeOf(ts, 1000 / rateNow()), dt = place - prev;
    if (prev > 0 && dt >= 0 && dt < 2) return;
    const first = !(prev > 0) || dt < 0 || dt > 100;      // (the first beat, one after a rest, or a clock set back)
    prev = place;
    if (first) { clearStreaks(); return; }
    if (dt >= FAST_DT_MIN && dt <= FAST_DT_MAX) {
      fastStreak++;
      slowStreak = 0;
      slowTs.length = 0;
      fastDts[fastDtHead] = dt;
      fastDtHead = (fastDtHead + 1) & 7;
      if (fastDtCount < 8) fastDtCount++;
      // (three beats say that the clock is fast, and how fast if they are alike; three that are not, for WebKit began them
      // late, are 120 Hz, as a screen that goes faster is. Eight on end say it again)
      if (fastStreak >= FAST_LOCK_STREAK && !isNativeRate() && (!(fastHz > 0) || fastDtCount === 8)) {
        const alike = fastDtCount === 8 || Math.max(fastDts[0], fastDts[1], fastDts[2]) - Math.min(fastDts[0], fastDts[1], fastDts[2]) < 1.1;
        fastHz = Math.min(capHz, alike ? snapHighHz(1000 / meanFastDt(), capHz) : 120);
      }
    } else if (dt >= SLOW_DT_MIN && dt <= SLOW_DT_MAX) {
      slowStreak++;
      fastStreak = fastDtCount = fastDtHead = 0;
      if (slowTs.length === 0) slowTs.push(place - dt);
      if (slowStreak >= SLOW_RELEASE_STREAK) {
        fastHz = 0;
        if (pictureEvery(hz) > 1) relearn(slowTs);
      }
      slowTs.push(place);
      if (slowTs.length > 8) slowTs.shift();
    } else {
      // Single jitter/hiccup outside both bands: break streak, preserve active state (hysteresis).
      clearStreaks();
    }
  }

  /** The rate in force and what follows from it, once the witness is on. */
  const curRate = () => {
    const r = rateNow(), div = isNativeRate() ? 1 : told() ? pictureEvery(r) : baseDiv(), nominal = 1000 / r;
    return { hz: r, div, drawHz: r / div, nominalMs: nominal, frameMs: div * nominal };
  };

  /**
   * Is the beat of time `ts` a picture's turn, and how far has motion gone since the last one? With the witness on, the beat
   * is heeded first and the rate in force is the one the beat is judged by; with it off, `told`: the clock's rate in Hz as
   * another, quicker witness has it than the ring.
   */
  function step(ts, { policy = 'catch', shutterFrames = shutter, told: toldNow = 0 } = {}) {
    if (heeded) {
      if (heeded() && Number.isFinite(ts) && ts > 0) heed(ts);
      toldNow = told();
    }
    if (!asked || !(ts === asked.ts)) asked = judge(ts, toldNow > 0 ? toldNow : hz);
    const { due, gap, fresh, ticks, hz: beatHz, div, P } = asked, frameT = ((due && gap < 1 ? gap : div) * P) / 1000;
    if (heeded) lastStepRejected = !due;
    let stepSec = 0, openSec = 0;
    if (due) {
      if (policy === 'step') {
        // Autonomous motion (Rule 4): never jump on a late turn; always step 1 nominal frame.
        stepSec = frameT;
        openSec = shutterFrames > 0 ? shutterFrames * frameT : 0;
      } else {
        // Hand-driven motion (Rule 3 + Rule 5): catch up to where the hand is, blur >= 2 frames & cover any skip.
        stepSec = fresh ? frameT : (gap * P) / 1000;
        openSec = shutterFrames <= 0 ? 0 : fresh ? shutterFrames * frameT : Math.max(shutterFrames * frameT, stepSec);
      }
    }
    return {
      draw: due, fresh, ticks, tick, gap, div, hz: beatHz, drawHz: beatHz / div, nominalMs: P, frameT, stepSec, openSec,
      taps: !due || openSec > 1.5 * frameT ? 12 : 8,
    };
  }

  /** Reset active draw cadence when motion finishes (keeps measured display refresh rate, and when the last picture was). */
  function resetCadence() {
    started = false;
    lastTs = 0;
    lastTickTs = 0;
    subFrameBurst = false;
  }

  /** Reset display-rate samples (e.g. on visibilitychange when window may have moved monitors). */
  function resetDisplayRate() {
    if (heeded) { fastHz = 0; prev = 0; lastStepRejected = false; clearStreaks(); }
    ring.length = 0;
    known = false;
    sinceEst = 0;
    asked = null;
    resetCadence();
  }

  /** The clock turns out to run at another rate than the ring has: it is learnt anew from these beats, and the cadence goes on. */
  function relearn(beats) {
    ring.length = 0;
    known = false;
    sinceEst = 0;
    lastTs = lastTickTs = 0;
    for (const ts of beats) observeTs(ts);
  }

  /** Lightweight passive rAF probe on startup/resume so display Hz (60 vs 120) is known before first swipe. */
  function probeDisplayHz(samples = 14) {
    if (typeof requestAnimationFrame !== 'function') return;
    if (probeRaf) { cancelAnimationFrame(probeRaf); probeRaf = 0; }
    let left = samples;
    const loop = (ts) => {
      probeRaf = 0;
      observeTs(ts);
      if (--left > 0) probeRaf = requestAnimationFrame(loop);
      else lastTs = 0;
    };
    probeRaf = requestAnimationFrame(loop);
  }

  /**
   * Put the quicker witness on, once (the page's loop does: loop.js, attachFastStepUpPacer; a second call changes nothing).
   * `isHeeded()` says whether it is heeded now (the flag 'pacer.fastStepUp'), `maxHz` is the clock's highest rate. From then
   * on step() goes by the rate in force, and hz(), div(), drawHz(), nominalMs(), frameMs(), snapshot() and info() say it.
   */
  function stepUp(isHeeded, maxHz) {
    if (heeded) return;
    heeded = isHeeded;
    capHz = maxHz;
  }

  const ownSnapshot = () => ({
    rate,
    auto120Ready,
    shutter,
    gate,
    hz,
    drawHz: hz / baseDiv(),
    div: baseDiv(),
    nominalMs,
    frameMs: baseDiv() * nominalMs,
    known,
    lateRefreshes,
  });
  const snapshot = () => (heeded ? { ...ownSnapshot(), ...curRate() } : ownSnapshot());

  return {
    step,
    stepUp,
    observeTs,
    placeOf,
    relearn,
    resetCadence,
    resetDisplayRate,
    probeDisplayHz,
    div: () => (heeded ? curRate().div : baseDiv()),
    hz: () => (heeded ? curRate().hz : hz),
    drawHz: () => (heeded ? curRate().drawHz : hz / baseDiv()),
    nominalMs: () => (heeded ? curRate().nominalMs : nominalMs),
    frameMs: () => (heeded ? curRate().frameMs : baseDiv() * nominalMs),
    known: () => known,
    lateRefreshes: () => lateRefreshes,
    getConfig: () => ({ rate, shutter, gate }),
    setConfig(next = {}) {
      if (heeded) {
        prev = 0;
        clearStreaks();
        if (next && (next.rate === 'native' || next.rate === 'full' || next.rate === '120hz' || next.rate === 'auto120' || next.rate === 'auto')) fastHz = 0;
      }
      if (next.rate === '60hz' || next.rate === '60' || next.rate === 'base') rate = '60hz';
      else if (next.rate === 'native' || next.rate === 'full' || next.rate === '120hz') rate = 'native';
      else if (next.rate === 'auto120' || next.rate === 'auto') rate = 'auto120';
      if (Number.isFinite(next.shutter)) shutter = Math.max(0, Math.min(2, next.shutter));
      if (Number.isFinite(next.gate)) gate = Math.max(0, Math.min(24, next.gate));
      asked = null;
      resetCadence();
    },
    setAuto120Ready(v) {
      auto120Ready = !!v;
    },
    snapshot,
    info: () => { const s = snapshot(); return { ...s, every: s.div, paceHz: s.hz, fastStepUp: !!heeded && isOverrideLive() }; },
    wasDeferred: () => lastStepRejected,
  };
}

// ============================================================================
// 5. Shared 2-pass WebGL2 flow-blur post-processor (H, E, S)
// ============================================================================

const FLOW_VS = `#version 300 es
precision highp float;
void main() {
  float x = float((gl_VertexID & 1) << 2) - 1.0;
  float y = float((gl_VertexID & 2) << 1) - 1.0;
  gl_Position = vec4(x, y, 0.0, 1.0);
}`;

export const SRGB_LINEAR_GLSL = `
vec3 srgbToLin(vec3 c) {
  c = max(c, vec3(0.0));
  vec3 lo = c / 12.92;
  vec3 hi = pow((c + 0.055) / 1.055, vec3(2.4));
  return mix(hi, lo, lessThanEqual(c, vec3(0.04045)));
}
vec3 linToSrgb(vec3 c) {
  c = max(c, vec3(0.0));
  vec3 lo = 12.92 * c;
  vec3 hi = 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055;
  return clamp(mix(hi, lo, lessThanEqual(c, vec3(0.0031308))), 0.0, 1.0);
}
// A picture placed between pixels as a canvas places it (uSrcLinear 2): the card mixes the four texels as they are
// shown, and each moment is then counted as light by a power of 2.25, whose root below is its exact way back, so that
// what does not move comes out as it went in. The sRGB curve is within two parts in 255 of it over a mix.
vec3 shownToLight(vec3 c) {
  c = max(c, vec3(0.0));
  return c * c * sqrt(sqrt(c));
}
vec3 lightToShown(vec3 x) {
  return clamp(pow(max(x, vec3(0.0)), vec3(4.0 / 9.0)), 0.0, 1.0);
}
vec4 texelToLin(ivec2 p, ivec2 mx) {
  vec4 t = texelFetch(uSrc, clamp(p, ivec2(0), mx), 0);
  if (t.a <= 1e-4) return vec4(0.0, 0.0, 0.0, t.a);
  return vec4(srgbToLin(clamp(t.rgb / t.a, 0.0, 1.0)) * t.a, t.a);
}
vec4 sampleLin(vec2 uv) {
  vec2 q = uSrcFlipY > 0.5 ? vec2(uv.x, 1.0 - uv.y) : uv;
  if (uSrcLinear > 1.5) {
    vec4 t = texture(uSrc, q);
    if (t.a <= 1e-4) return vec4(0.0, 0.0, 0.0, t.a);
    return vec4(shownToLight(clamp(t.rgb / t.a, 0.0, 1.0)) * t.a, t.a);
  }
  if (uSrcLinear > 0.5) return texture(uSrc, q);
  ivec2 sz = textureSize(uSrc, 0);
  vec2 tc = q * vec2(sz) - 0.5;
  ivec2 p0 = ivec2(floor(tc));
  vec2 f = fract(tc);
  ivec2 mx = sz - 1;
  return mix(
    mix(texelToLin(p0, mx), texelToLin(p0 + ivec2(1, 0), mx), f.x),
    mix(texelToLin(p0 + ivec2(0, 1), mx), texelToLin(p0 + ivec2(1, 1), mx), f.x),
    f.y
  );
}
vec4 encodePremul(vec4 lin) {
  if (lin.a <= 1e-4) return vec4(0.0);
  vec3 rgb = uSrcLinear > 1.5 ? lightToShown(lin.rgb / lin.a) : linToSrgb(clamp(lin.rgb / lin.a, 0.0, 1.0));
  float a = clamp(lin.a, 0.0, 1.0);
  return vec4(rgb * a, a);
}
vec4 encodeOut(vec4 lin) {
  return uDstLinear > 0.5 ? lin : encodePremul(lin);
}`;

// Hyperbolic Poincaré disc flow blur: exact exp(tau X) w in PSU(1,1).
// Operates in Y-up CSS pixels so Pass 2 upscales directly from targetW x targetH to native canvas size.
const FLOW_HYP_FS = `#version 300 es
precision highp float;
uniform sampler2D uSrc;
uniform float uSrcFlipY;
uniform float uSrcLinear;
uniform float uDstLinear;
uniform vec4 uRect;      // (cxL, gH - cyL, R, 0) in Y-up CSS px
uniform vec2 uCssSize;   // (gW, gH) in CSS px
uniform vec2 uDstInv;    // (1/dstW, 1/dstH)
uniform vec4 uLabGen;    // (k, Re b, Im b, |b|^2 - k^2), per second
uniform vec2 uLabSpan;   // (tau0, tau1) in seconds
uniform vec4 uLabGate;   // (d0, d1, frameT, R)
uniform int uTaps;
uniform vec2 uJit;       // (1: this pixel takes its moments at its own places along the way; the frame's turn, 0..63)
out vec4 o;
${SRGB_LINEAR_GLSL}

vec4 labExp(float tau) {
  float d = uLabGen.w * tau * tau;
  float c, s;
  if (d > 1e-7) { float th = sqrt(d); c = cosh(th); s = sinh(th) / th; }
  else if (d < -1e-7) { float th = sqrt(-d); c = cos(th); s = sin(th) / th; }
  else { c = 1.0 + 0.5 * d; s = 1.0 + d / 6.0; }
  s *= tau;
  return vec4(c, s * uLabGen.x, s * uLabGen.y, s * uLabGen.z);
}

vec2 labApply(vec4 g, vec2 w) {
  float nr = g.x * w.x - g.y * w.y + g.z;
  float ni = g.x * w.y + g.y * w.x + g.w;
  float dr = g.z * w.x + g.w * w.y + g.x;
  float di = g.z * w.y - g.w * w.x - g.y;
  return vec2(nr * dr + ni * di, ni * dr - nr * di) / max(1e-20, dr * dr + di * di);
}

float labGate(vec2 w) {
  if (uLabGate.y <= 0.0) return 1.0;
  float d = length(labApply(labExp(uLabGate.z), w) - w) * uLabGate.w;
  return smoothstep(uLabGate.x, uLabGate.y, d);
}

void main() {
  vec2 uv0 = gl_FragCoord.xy * uDstInv;
  vec2 cssPos = uv0 * uCssSize;
  vec2 w = (cssPos - uRect.xy) / uRect.z;
  if (dot(w, w) >= 0.9999) {
    o = encodeOut(sampleLin(uv0));
    return;
  }
  float g = labGate(w);
  vec4 acc = vec4(0.0);
  float invN = 1.0 / float(uTaps);
  // (where in each of the uTaps stretches of the way this pixel looks: the middle, or, in the one-pass blur, a place of
  // its own. See tapPhase in motion-60hz.js.)
  float ph = uJit.x > 0.5 ? fract(52.9829189 * fract(dot(gl_FragCoord.xy + 5.588238 * uJit.y, vec2(0.06711056, 0.00583715)))) : 0.5;
  for (int j = 0; j < 16; j++) {
    if (j >= uTaps) break;
    float tau = mix(uLabSpan.x, uLabSpan.y, (float(j) + ph) * invN) * g;
    vec2 wj = labApply(labExp(tau), w);
    vec2 uvj = (uRect.xy + wj * uRect.z) / uCssSize;
    acc += sampleLin(uvj);
  }
  o = encodeOut(acc * invN);
}`;

// Euclidean SE(2) plane flow blur with exact 2D (2222 / wallpaper) or 1D (frieze) lattice wrap.
const FLOW_PLANE_FS = `#version 300 es
precision highp float;
uniform sampler2D uSrc;
uniform float uSrcFlipY;
uniform float uSrcLinear;
uniform float uDstLinear;
uniform vec4 uRect;      // (cxL, gH - cyL, scalePx, latMode: 0/1/2)
uniform vec2 uCssSize;   // (gW, gH) in CSS px
uniform vec2 uDstInv;    // (1/dstW, 1/dstH)
uniform vec4 uLabGen;    // (k, br, bi, 0) in scalePx units/sec
uniform vec2 uLabSpan;   // (tau0, tau1) in seconds
uniform vec4 uLabGate;   // (d0, d1, frameT, scalePx)
uniform vec4 uLatE;      // (e1x, e1y, e2x, e2y) in Y-up CSS px
uniform vec4 uLatInv;    // 2x2 inverse of [e1 e2]
uniform int uTaps;
uniform vec2 uJit;       // (1: this pixel takes its moments at its own places along the way; the frame's turn, 0..63)
out vec4 o;
${SRGB_LINEAR_GLSL}

vec2 moveP(float tau, vec2 w) {
  float th = 2.0 * uLabGen.x * tau;
  float c = cos(th), s = sin(th), A, B;
  if (abs(th) > 1e-4) { A = s / th; B = (1.0 - c) / th; }
  else { A = 1.0 - (th * th) / 6.0; B = 0.5 * th; }
  return vec2(c * w.x - s * w.y, s * w.x + c * w.y) +
         tau * vec2(uLabGen.y * A - uLabGen.z * B, uLabGen.y * B + uLabGen.z * A);
}

float planeGate(vec2 w) {
  if (uLabGate.y <= 0.0) return 1.0;
  float d = length(moveP(uLabGate.z, w) - w) * uLabGate.w;
  return smoothstep(uLabGate.x, uLabGate.y, d);
}

vec2 wrapPos(vec2 pos, float mode) {
  if (pos.x >= 1.0 && pos.x <= uCssSize.x - 1.0 && pos.y >= 1.0 && pos.y <= uCssSize.y - 1.0) return pos;
  vec2 d = 0.5 * uCssSize - pos;
  if (mode > 1.5) {
    vec2 ij = floor(vec2(uLatInv.x * d.x + uLatInv.y * d.y, uLatInv.z * d.x + uLatInv.w * d.y) + 0.5);
    return pos + ij.x * uLatE.xy + ij.y * uLatE.zw;
  }
  if (mode > 0.5) {
    float e1Len2 = max(1e-6, dot(uLatE.xy, uLatE.xy));
    float i = floor(dot(d, uLatE.xy) / e1Len2 + 0.5);
    return pos + i * uLatE.xy;
  }
  return pos;
}

void main() {
  vec2 uv0 = gl_FragCoord.xy * uDstInv;
  vec2 cssPos = uv0 * uCssSize;
  vec2 w = (cssPos - uRect.xy) / uRect.z;
  float g = planeGate(w);
  float mode = uRect.w;
  vec4 acc = vec4(0.0);
  float wSum = 0.0;
  float invN = 1.0 / float(uTaps);
  // (where in each of the uTaps stretches of the way this pixel looks: the middle, or, in the one-pass blur, a place of
  // its own. See tapPhase in motion-60hz.js.)
  float ph = uJit.x > 0.5 ? fract(52.9829189 * fract(dot(gl_FragCoord.xy + 5.588238 * uJit.y, vec2(0.06711056, 0.00583715)))) : 0.5;
  for (int j = 0; j < 16; j++) {
    if (j >= uTaps) break;
    float tau = mix(uLabSpan.x, uLabSpan.y, (float(j) + ph) * invN) * g;
    vec2 wj = moveP(tau, w);
    vec2 pos = wrapPos(uRect.xy + wj * uRect.z, mode);
    if (mode > 0.5 || (pos.x >= 0.0 && pos.x <= uCssSize.x && pos.y >= 0.0 && pos.y <= uCssSize.y)) {
      vec2 uvj = clamp(pos / uCssSize, vec2(0.0), vec2(1.0));
      acc += sampleLin(uvj);
      wSum += 1.0;
    }
  }
  o = wSum > 0.0 ? encodeOut(acc / wSum) : encodeOut(sampleLin(uv0));
}`;

// Spherical SO(3) orthographic hemisphere flow blur via Rodrigues rotation.
const FLOW_SPHERE_FS = `#version 300 es
precision highp float;
uniform sampler2D uSrc;
uniform float uSrcFlipY;
uniform float uSrcLinear;
uniform float uDstLinear;
uniform vec4 uRect;      // (cxL, gH - cyL, R, 0) in Y-up CSS px
uniform vec2 uCssSize;   // (gW, gH) in CSS px
uniform vec2 uDstInv;    // (1/dstW, 1/dstH)
uniform vec4 uLabGen;    // (wx, wy, wz, |w|) rad/sec
uniform vec2 uLabSpan;   // (tau0, tau1) in seconds
uniform vec4 uLabGate;   // (d0, d1, frameT, R)
uniform int uTaps;
uniform vec2 uJit;       // (1: this pixel takes its moments at its own places along the way; the frame's turn, 0..63)
out vec4 o;
${SRGB_LINEAR_GLSL}

vec3 rotVec(vec3 p, float tau) {
  float speed = uLabGen.w;
  float ang = speed * tau;
  if (abs(ang) < 1e-6) return p;
  vec3 u = uLabGen.xyz / speed;
  float c = cos(ang), s = sin(ang);
  return p * c + cross(u, p) * s + u * (dot(u, p) * (1.0 - c));
}

void main() {
  vec2 uv0 = gl_FragCoord.xy * uDstInv;
  vec2 cssPos = uv0 * uCssSize;
  vec2 w = (cssPos - uRect.xy) / uRect.z;
  float r2 = dot(w, w);
  if (r2 >= 0.9999) {
    o = encodeOut(sampleLin(uv0));
    return;
  }
  vec3 p0 = vec3(w.x, w.y, sqrt(max(0.0, 1.0 - r2)));
  float g = 1.0;
  if (uLabGate.y > 0.0) {
    vec3 p1 = rotVec(p0, uLabGate.z);
    g = smoothstep(uLabGate.x, uLabGate.y, length(p1.xy - w) * uLabGate.w);
  }
  vec4 acc = vec4(0.0);
  float wSum = 0.0;
  float invN = 1.0 / float(uTaps);
  // (where in each of the uTaps stretches of the way this pixel looks: the middle, or, in the one-pass blur, a place of
  // its own. See tapPhase in motion-60hz.js.)
  float ph = uJit.x > 0.5 ? fract(52.9829189 * fract(dot(gl_FragCoord.xy + 5.588238 * uJit.y, vec2(0.06711056, 0.00583715)))) : 0.5;
  for (int j = 0; j < 16; j++) {
    if (j >= uTaps) break;
    float tau = mix(uLabSpan.x, uLabSpan.y, (float(j) + ph) * invN) * g;
    vec3 pj = rotVec(p0, tau);
    if (pj.z > 0.01) {
      vec2 uvj = clamp((uRect.xy + pj.xy * uRect.z) / uCssSize, vec2(0.0), vec2(1.0));
      acc += sampleLin(uvj);
      wSum += 1.0;
    }
  }
  o = wSum > 0.0 ? encodeOut(acc / wSum) : encodeOut(sampleLin(uv0));
}`;

// tapPhase (the shaders above name it): where, in each stretch of its way, a pixel of the one-pass blur takes its
// moment, a fraction 0..1 for the pixel at (x, y) of the frame (gl_FragCoord: pixel centres, so halves) on the given
// turn (0..63). The shaders work it out as interleaved gradient noise, fract(52.9829189 * fract(0.06711056 * px +
// 0.00583715 * py)) with px = x + 5.588238 * turn and py = y + 5.588238 * turn: a turn shifts the pattern by 5.588238
// px each way. Any three-by-three pixels have nine values spread over the whole stretch, which is what turns a comb of
// copies into an even smear. (Its JavaScript twin, for tests that were never written, went on Sun 13 Dec 2026, lm-03.)

/**
 * Shared 2-pass WebGL2 flow-blur post-processor attached to an existing WebGL2 context.
 * Supports:
 *   - FBO-rendered hyperbolic scenes (pattern-gl.js, chain-gl.js): beginSharp() -> draw scene -> applyBlur()
 *   - 2D canvas scenes (2222 Weave, wallpapers, friezes, hyperbolic 2D prints, sphere): uploadCanvas() -> applyBlur()
 */
export function createFlowBlurPass(gl) {
  let hypP = null, planeP = null, sphereP = null;
  let vao = null;
  const slots = []; // Pre-allocated FBO tiers: { sharpFbo, sharpTex, tmpFbo, tmpTex, w, h }
  let activeSlot = null;
  const uploadSlots = []; // Pre-allocated 2D upload texture slots: { sharpFbo, sharpTex, tmpFbo, tmpTex, w, h }
  let srgbFboCap = null;
  let srcFlipped = false;
  let ok = false;

  function canRenderSrgbFbo() {
    if (srgbFboCap !== null) return srgbFboCap;
    const fbo = gl.createFramebuffer();
    const tex = makeTex(2, 2, true);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    srgbFboCap = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.deleteFramebuffer(fbo);
    gl.deleteTexture(tex);
    return srgbFboCap;
  }

  function makeTex(w, h, srgb = false) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, srgb ? gl.SRGB8_ALPHA8 : gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    return tex;
  }

  function ensureSlot(arr, idx, w, h, sharpSrgb = false) {
    const rw = Math.max(2, w | 0);
    const rh = Math.max(2, h | 0);
    const wantSharpSrgb = !!sharpSrgb;
    let slot = arr[idx];
    if (!slot) {
      slot = {
        sharpFbo: gl.createFramebuffer(),
        tmpFbo: gl.createFramebuffer(),
        sharpTex: null,
        tmpTex: null,
        sharpSrgb: false,
        tmpSrgb: false,
        w: 0,
        h: 0,
      };
      arr[idx] = slot;
    }
    if (slot.sharpTex && slot.tmpTex && slot.w === rw && slot.h === rh && slot.sharpSrgb === wantSharpSrgb) return slot;
    if (slot.sharpTex) gl.deleteTexture(slot.sharpTex);
    if (slot.tmpTex) gl.deleteTexture(slot.tmpTex);
    slot.w = rw;
    slot.h = rh;
    slot.sharpSrgb = wantSharpSrgb;
    slot.sharpTex = makeTex(rw, rh, wantSharpSrgb);
    if (!wantSharpSrgb) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, slot.sharpFbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, slot.sharpTex, 0);
    }
    const useTmpSrgb = canRenderSrgbFbo();
    slot.tmpTex = makeTex(rw, rh, useTmpSrgb);
    gl.bindFramebuffer(gl.FRAMEBUFFER, slot.tmpFbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, slot.tmpTex, 0);
    slot.tmpSrgb = useTmpSrgb;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return slot;
  }

  function ensureTargets(w, h) {
    activeSlot = ensureSlot(slots, 0, w, h, false);
    return activeSlot;
  }

  function init() {
    // Let the driver link all three shutters before the first status read.
    [hypP, planeP, sphereP] = compileProgramBatch(gl, [
      [FLOW_VS, FLOW_HYP_FS, { label: 'flow-hyp' }],
      [FLOW_VS, FLOW_PLANE_FS, { label: 'flow-plane' }],
      [FLOW_VS, FLOW_SPHERE_FS, { label: 'flow-sphere' }],
    ]);
    vao = gl.createVertexArray();
    slots.length = 0;
    uploadSlots.length = 0;
    activeSlot = null;
    srgbFboCap = null;
    srcFlipped = false;
    // Warm up Metal/ANGLE PSOs at init so first 2222/332 drag never stalls compiling shaders
    const s0 = ensureTargets(2, 2);
    const warmMotion = { X: { k: 0, br: 0, bi: 0, wx: 0, wy: 0, wz: 0 }, gate: 0, frameT: 1 / 60, lattice: null };
    for (const [knd, progObj] of [['H', hypP], ['E', planeP], ['S', sphereP]]) {
      runSinglePass(progObj, s0.sharpTex, s0.tmpFbo, 2, 2, {
        kind: knd, gW: 2, gH: 2, cxL: 1, cyL: 1, scalePx: 1, motion: warmMotion, tau0: 0, tau1: 0, taps: 4, srcFlipY: 0,
        srcLinear: s0.sharpSrgb ? 1 : 0, dstLinear: s0.tmpSrgb ? 1 : 0,
      });
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindVertexArray(null);
    ok = true;
  }

  try {
    init();
  } catch {
    ok = false;
    return null;
  }

  // (the one-pass blur's turn: it goes on by one with every such pass, so that the grain is another one each frame)
  let jitTurn = 0;
  function runSinglePass(progObj, srcTex, dstFbo, dstW, dstH, { kind, gW, gH, cxL, cyL, scalePx, motion, tau0, tau1, taps, srcFlipY = 0, srcLinear = 0, dstLinear = 0, jit = false }) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, dstFbo);
    gl.viewport(0, 0, dstW, dstH);
    gl.disable(gl.SCISSOR_TEST);
    gl.disable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.useProgram(progObj.prog);
    gl.bindVertexArray(vao);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, srcTex);
    const u = progObj.u;
    gl.uniform1i(u.uSrc, 0);
    if (u.uSrcFlipY !== undefined && u.uSrcFlipY !== null) gl.uniform1f(u.uSrcFlipY, srcFlipY ? 1.0 : 0.0);
    if (u.uSrcLinear !== undefined && u.uSrcLinear !== null) gl.uniform1f(u.uSrcLinear, srcLinear ? 1.0 : 0.0);
    if (u.uDstLinear !== undefined && u.uDstLinear !== null) gl.uniform1f(u.uDstLinear, dstLinear ? 1.0 : 0.0);
    const lat = motion.lattice;
    const latMode = kind === 'E' && lat ? (lat.mode || 0) : 0;
    gl.uniform4f(u.uRect, cxL, gH - cyL, scalePx, latMode);
    gl.uniform2f(u.uCssSize, gW, gH);
    gl.uniform2f(u.uDstInv, 1 / dstW, 1 / dstH);
    if (kind === 'S') {
      const w = motion.X;
      const spd = Math.hypot(w.wx, w.wy, w.wz);
      gl.uniform4f(u.uLabGen, w.wx, w.wy, w.wz, spd);
    } else if (kind === 'E') {
      const X = motion.X;
      gl.uniform4f(u.uLabGen, X.k || 0, X.br || 0, X.bi || 0, 0);
      if (lat && latMode > 0) {
        gl.uniform4f(u.uLatE, lat.e1[0], lat.e1[1], lat.e2 ? lat.e2[0] : 0, lat.e2 ? lat.e2[1] : 0);
        gl.uniform4f(u.uLatInv, lat.inv ? lat.inv[0] : 0, lat.inv ? lat.inv[1] : 0, lat.inv ? lat.inv[2] : 0, lat.inv ? lat.inv[3] : 0);
      } else {
        gl.uniform4f(u.uLatE, 0, 0, 0, 0);
        gl.uniform4f(u.uLatInv, 0, 0, 0, 0);
      }
    } else {
      const X = motion.X;
      gl.uniform4f(u.uLabGen, X.k || 0, X.br || 0, X.bi || 0, genDelta(X));
    }
    gl.uniform2f(u.uLabSpan, tau0, tau1);
    const gate = motion.gate > 0 ? motion.gate : 0;
    gl.uniform4f(u.uLabGate, gate, gate > 0 ? 2 * gate : 0, motion.frameT || (1 / 60), scalePx);
    gl.uniform1i(u.uTaps, taps);
    if (u.uJit) { if (jit) jitTurn = (jitTurn + 1) & 63; gl.uniform2f(u.uJit, jit ? 1 : 0, jit ? jitTurn : 0); }
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  return {
    isReady: () => ok,
    prepareTargets(w, h) {
      if (ok && w >= 2 && h >= 2) ensureTargets(w, h);
    },
    prepareTiers(baseW, baseH, scales = [1.0, 0.75, 0.55], maxSide = 800) {
      if (!ok || baseW < 2 || baseH < 2) return null;
      const cap = maxSide > 0 ? Math.min(1, maxSide / Math.max(1, baseW, baseH)) : 1;
      const out = [];
      for (let i = 0; i < scales.length; i++) {
        const tw = Math.max(2, Math.round(baseW * cap * scales[i]));
        const th = Math.max(2, Math.round(baseH * cap * scales[i]));
        const s = ensureSlot(slots, i, tw, th, false);
        out.push({ w: s.w, h: s.h });
      }
      return out;
    },
    prepareUploadTiers(baseW, baseH, scales = [1.0, 0.78, 0.60]) {
      if (!ok || baseW < 2 || baseH < 2) return null;
      for (let i = 0; i < scales.length; i++) {
        ensureSlot(uploadSlots, i, Math.round(baseW * scales[i]), Math.round(baseH * scales[i]), true);
      }
      return true;
    },
    prepareUploadSizes(sizes) {
      if (!ok || !Array.isArray(sizes) || !sizes.length) return null;
      let idx = 0;
      for (let i = 0; i < sizes.length; i++) {
        const pair = sizes[i];
        if (!pair) continue;
        const w = Math.round(pair[0]);
        const h = Math.round(pair[1]);
        if (w >= 2 && h >= 2) {
          ensureSlot(uploadSlots, idx++, w, h, true);
        }
      }
      return idx > 0;
    },
    beginSharpTier(tierIdx = 0) {
      if (!ok || !slots[tierIdx]) return null;
      const s = slots[tierIdx];
      activeSlot = s;
      srcFlipped = false;
      gl.bindFramebuffer(gl.FRAMEBUFFER, s.sharpFbo);
      gl.viewport(0, 0, s.w, s.h);
      gl.disable(gl.SCISSOR_TEST);
      gl.disable(gl.BLEND);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      return { w: s.w, h: s.h };
    },
    beginSharp(w, h) {
      if (!ok) return false;
      const s = ensureTargets(w, h);
      srcFlipped = false;
      gl.bindFramebuffer(gl.FRAMEBUFFER, s.sharpFbo);
      gl.viewport(0, 0, s.w, s.h);
      gl.disable(gl.SCISSOR_TEST);
      gl.disable(gl.BLEND);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      return true;
    },
    uploadCanvas(sourceCanvas) {
      if (!ok || !sourceCanvas || !sourceCanvas.width || !sourceCanvas.height) return false;
      const sw = Math.max(2, sourceCanvas.width | 0);
      const sh = Math.max(2, sourceCanvas.height | 0);
      let s = uploadSlots.find((x) => x && x.w === sw && x.h === sh);
      if (!s) {
        const idx = uploadSlots.length < 4 ? uploadSlots.length : 0;
        s = ensureSlot(uploadSlots, idx, sw, sh, true);
      }
      activeSlot = s;
      srcFlipped = true;
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, s.sharpTex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, sourceCanvas);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      return true;
    },
    /**
     * Run the exact flow blur (2-pass 12x12, or 1-pass 8-tap directional when motion.passes === 1)
     * from sharpTex -> (tmpFbo ->) default framebuffer (dstW x dstH).
     */
    applyBlur({ kind = 'H', gW, gH, cxL, cyL, scalePx, dstW, dstH, motion }) {
      const s = activeSlot || slots[0];
      if (!ok || !s || !s.sharpTex || !s.tmpTex || !motion || !(motion.open > 0)) return false;
      const progObj = kind === 'E' ? planeP : kind === 'S' ? sphereP : hypP;
      const frameT = motion.frameT || (1 / 60);
      const open = motion.open;
      const srcLinear = s.sharpSrgb ? 1 : 0;
      if (motion.passes === 1) {
        const taps = Math.max(4, Math.min(12, motion.taps || 8));
        runSinglePass(progObj, s.sharpTex, null, dstW, dstH, {
          kind, gW, gH, cxL, cyL, scalePx, motion, tau0: 0, tau1: open, taps, srcFlipY: srcFlipped ? 1 : 0, srcLinear, dstLinear: 0, jit: motion.jitter !== false,
        });
        gl.bindVertexArray(null);
        return { passes: 1, taps, jitter: motion.jitter !== false };
      }
      const taps = Math.max(4, Math.min(16, motion.taps || (open > 1.5 * frameT ? 12 : 8)));
      const half = open / (2 * taps);
      // Pass 1: coarse comb over [0, open] at sharpTex resolution (s.w x s.h)
      runSinglePass(progObj, s.sharpTex, s.tmpFbo, s.w, s.h, {
        kind, gW, gH, cxL, cyL, scalePx, motion, tau0: 0, tau1: open, taps, srcFlipY: srcFlipped ? 1 : 0, srcLinear, dstLinear: s.tmpSrgb ? 1 : 0,
      });
      // Pass 2: fill each comb interval [-half, +half] directly into the screen framebuffer (dstW x dstH)
      runSinglePass(progObj, s.tmpTex, null, dstW, dstH, {
        kind, gW, gH, cxL, cyL, scalePx, motion, tau0: -half, tau1: half, taps, srcFlipY: 0, srcLinear: s.tmpSrgb ? 1 : 0, dstLinear: 0,
      });
      gl.bindVertexArray(null);
      return { passes: 2, taps };
    },
  };
}
