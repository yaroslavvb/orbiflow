// motion-60hz.js — 60 Hz refresh-counted grid pacing and exact Lie-group motion logs.
//
// Implements the findings of docs/60hz-motion-lab.html (standalone/sixty-hz-lab):
//   1. Measure display refresh rate over many rAF intervals; count refreshes and keep to a 60 Hz grid
//      (div = max(1, round(hz / 60)): every 2nd refresh on 120 Hz, every refresh on 60 Hz).
//   2. Autonomous motion (coast, fling, auto-pan, glides) never jumps after a late turn (step = 1 frame).
//      Hand-driven motion (drag, wheel) catches up and stretches the shutter across any gap > 2 frames.

import { so21ToPSU } from '../psu.js';
import { begunLate, createRhythm, turnsWithFinger } from '../../rhythm.js';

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

export const PROBE_DISC_PTS = [[0, 0], [0.9, 0], [-0.9, 0], [0, 0.9], [0, -0.9], [0.96, 0], [-0.96, 0], [0, 0.96], [0, -0.96], [0.5, 0.5], [0.68, 0.68], [-0.68, 0.68], [0.68, -0.68], [-0.68, -0.68]];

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
    const lb = b[0] * b[0] + b[1] * b[1];
    if (lb < la) { const t = a; a = b; b = t; la = lb; }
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
// 3. Refresh-counted 60 Hz grid pacer (skips.js / lab.js rules 1–5)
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
// A CARD WITHOUT A MOMENT TO SPARE. In WebKit a frame begins when the card is through. One that takes 13.6 ms can have every beat for a
// picture's turn so: 73 pictures a second, unevenly on the screen, and since it never catches up it goes on so for good. (It began when
// an iPad's picture had got softer after a while at 51 a second: test/late-card.test.js plays it, Mon 28 Dec 2026.) A screen of 75 Hz
// that nobody knows yet looks the same. So after a second of pictures that each came sooner than this part of a picture's time one beat
// is let go. Where the next comes soon after it the card has caught up; where it comes as late as ever it is the screen, and that is
// remembered.
const SOONEST_OF_MANY = 0.97, MANY = 60;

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
 *
 * A FINGER'S BEAT is the one exception. On a screen of 120 Hz Chrome on Android gives a page a frame no sooner than 15 ms after
 * its last one, and at the very next refresh only for a finger's move, and for what is asked or changed as a finger comes down
 * or lifts. So the last of a finger's frames is the last for two refreshes. Where it came one refresh after a picture it was let
 * go as too soon, and the old picture stood for three or four: from 14 to 26 Dec 2026 his Pixel 10 lost a picture at 943 of 2,031
 * lifts. Now the first beat after the page has heard of a finger (fingerTurned) is a picture's, however soon it comes: one beat
 * for one word, and only where a finger turns the clock (rhythm.js, turnsWithFinger). A screen of 90 Hz Chrome leaves alone.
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
  const late = typeof initialCfg.late === 'boolean' ? initialCfg.late : begunLate(), placeOf = createRhythm({ late });   // (`late`: the kind of browser, rhythm.js; a test says which)
  let drawnAt = 0, drawnGone = 0;          // the last picture: the time of its frame, and how far the rhythm had gone on by then
  // pictures on end that came sooner than a picture's time; how far the rhythm had gone on by the beat that was let go for them; the
  // screen turned out to be as fast as they; and three beats on end were a fast clock's, so that the screen is a fast one
  let sooner = 0, letGoAt = 0, isScreen = false, wasFast = false;
  let asked = null;                        // the beat last asked about, and what it was told
  const byFinger = initialCfg.byFinger ?? turnsWithFinger();      // (a test says which)
  let turned = '';                         // the page has heard of a finger since the last beat ('now'), or one is down on a key ('down')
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
        // (nor on a screen that has shown to be a fast one: there it is a card that takes so long)
        if (Math.abs(other - est) / other < 0.03 && Math.abs(other - est) < Math.abs(near - est) && iqr <= PACER_OTHER_IQR_MS && ring.length >= 12 && (!known || other > hz) && !wasFast) {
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

  /** In WebKit, where a picture's turn comes sooner than sixty a second: whether this one is let go, to see if the card catches up. */
  function isLetGo(gone, since, div) {
    if (letGoAt > 0) { isScreen = gone - letGoAt > 0.9 * (letGoAt - drawnGone); letGoAt = sooner = 0; return false; }
    const isOdd = placeOf.ownTime || (wasFast && div === 1);
    sooner = isOdd && !isScreen && !native() && since < SOONEST_OF_MANY * SIXTIETH ? sooner + 1 : 0;
    if (sooner <= MANY) return false;
    letGoAt = gone;
    return true;
  }

  /** The beat of time `ts`, judged once: is it a picture's turn, and how many refreshes after the last picture. */
  function judge(ts, beatHz) {
    const P = 1000 / beatHz, div = everyOf(beatHz), valid = Number.isFinite(ts) && ts > 0;
    const ticks = observeTs(ts, P);
    tick += ticks;
    if (valid) placeOf(ts, P);
    const gone = placeOf.gone, since = gone - drawnGone, least = (subFrameBurst ? SOONEST_IN_A_RUN : SOONEST) * Math.min(div * P, SIXTIETH);
    const first = !valid || !(drawnAt > 0) || ts < drawnAt;
    const soon = !!turned && !subFrameBurst && since > 0 && since < least && div * P < SIXTIETH + 1;      // (a finger's beat, and none on a screen of 90 Hz)
    const due = (first || (native() && !subFrameBurst && since > 0) || since >= least || soon) && (first || !isLetGo(gone, since, div));
    if (soon || turned === 'now') turned = '';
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
    return { ts, due, gap, fresh, ticks, hz: beatHz, div, P, went: soon ? since : gap * P };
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
      if (fastStreak >= FAST_LOCK_STREAK) wasFast = late;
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
    const { due, gap, fresh, ticks, hz: beatHz, div, P, went } = asked, frameT = ((due && gap < 1 ? gap : div) * P) / 1000;
    if (heeded) lastStepRejected = !due;
    let stepSec = 0, openSec = 0;
    if (due) {
      if (policy === 'step') {
        // Autonomous motion (Rule 4): never jump on a late turn; always step 1 nominal frame.
        stepSec = frameT;
        openSec = shutterFrames > 0 ? shutterFrames * frameT : 0;
      } else {
        // Hand-driven motion (Rule 3 + Rule 5): catch up to where the hand is, blur >= 2 frames & cover any skip.
        stepSec = fresh ? frameT : went / 1000;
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
    sooner = letGoAt = 0; isScreen = wasFast = false;
    ring.length = 0;
    known = false;
    sinceEst = 0;
    asked = null;
    resetCadence();
  }

  /**
   * The page hears of a finger: the next beat is a picture's. `isDown`: it has come down on a key, which the browser shows pressed a while
   * later without a word to the page: the first beat that is too soon is a picture's then. False where no finger turns the clock.
   */
  function fingerTurned(isDown = false) { if (byFinger) turned = isDown ? 'down' : 'now'; return byFinger; }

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
    fingerTurned,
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
