// fluid-zoom-core.js — What the zoom windows of the three geometries (fluid-zoom-gl.js, fluid-hyp-zoom-gl.js and
// fluid-sphere-zoom-gl.js) keep alike beside their passes: the state of a window and its answers, when it opens, stays and
// fades (evaluateSyncGate), how its picture comes in, the steps its size goes by, as a zoom goes on and once it has come to rest
// (createSide), and how a queue of splats is packed for it.
// Its programs and targets are fluid-zoom-runtime.js's, its shaders fluid-zoom-shaders.js's, and its step fluid-zoom-step.js's.

import { packInkWas } from './stream-ink.js';
import { inkKind } from './fluid-shaders-common.js';

export {
  INK_WAS_SPAN, packInkWas, unpackInkWas, SOFT_RATE, STREAM_INK,
  streamInkGap, streamInkLate, ZOOM_SPLAT_INK_GLSL, STREAM_INK_UNIFORMS,
} from './stream-ink.js';

function quintic01(t) {
  const p = Math.max(0, Math.min(1, t));
  return p * p * p * (p * (p * 6 - 15) + 10);
}

/** How long a window's own fine detail takes to come in, seconds: the same in the three windows. */
export const DETAIL_TAU_S = 0.45;

const detailWeightNow = (detailTimer) => quintic01(detailTimer / DETAIL_TAU_S);

/**
 * A zoom child's shutter fade one frame on (the hyperbolic child's in fluid-display-uniforms.js bindHypChildDisplay, the
 * sphere child's in its composite): the target where the fade is not yet a number; whole where the target is whole and
 * the fade nearly so; else 0.60 of the way up or 0.25 of the way down, per frame and not per second.
 */
export function stepShutFade(cur, target) {
  if (!Number.isFinite(cur)) return target;
  if (target >= 0.999 && cur >= 0.90) return 1.0;
  const kFade = target > cur ? 0.60 : 0.25;
  return cur + (target - cur) * kFade;
}

export function lockFactorNow(detailTimer) {
  const dw = detailWeightNow(detailTimer);
  if (dw >= 0.25) return 0;
  const s = dw / 0.25;
  return 1 - s * s * (3 - 2 * s);
}

export function smoothCurlScale(blendAlpha, detailTimer = null) {
  const b = Math.max(0, Math.min(1, blendAlpha));
  const sb = b * b * (3 - 2 * b);
  return detailTimer === null ? sb : sb * (0.2 + 0.8 * detailWeightNow(detailTimer));
}

export function advanceBlend(state, dt, tau, targetThreshold) {
  if (!(dt > 0)) return;
  state.stateAge = Math.min(10, state.stateAge + dt);
  const k = state.atOnce ? 1 : 1 - Math.exp(-dt / tau);
  state.blendAlpha = Math.max(0, Math.min(1, state.blendAlpha + (state.targetBlend - state.blendAlpha) * k));
  if (state.targetBlend > targetThreshold) {
    state.detailTimer = Math.min(DETAIL_TAU_S, state.detailTimer + dt);
  } else {
    state.detailTimer = Math.max(0, state.detailTimer - dt);
  }
}

/** Exponential blend ramp + detail-timer update during active syncWindow frame. */
export function advanceEnterRamp(state, dt, tau) {
  const k = state.atOnce ? 1 : dt > 0 ? 1 - Math.exp(-dt / tau) : 0;
  state.blendAlpha = state.blendAlpha + (1 - state.blendAlpha) * k;
  state.detailTimer = Math.min(DETAIL_TAU_S, state.detailTimer + dt);
}

/**
 * What the passes' blend reads of a spot besides its colour: 1 where it has an edge (a well); -1 or under for the
 * ink of a nozzle that stands in a stream (zStreamCopy: a jet's), by as much under as its colour's change since the
 * step before (packInkWas); else its strength over one, from -0.4 to 0.48. (On the ball no jet's ink is a stream's, and
 * -1 and under is that of a nozzle narrower than the full size: inkKind.)
 */
export const STREAM_GAIN = -1;
export const STREAM_GAIN_CUT = '-0.6';
export function encodeSplatGain(pkt, push) {
  if (!push) return 1.0;
  return pkt.stream ? STREAM_GAIN - packInkWas(pkt.color, pkt.colorWas) : inkKind(pkt) || Math.min(0.48, Math.max(-0.4, (pkt.alphaGain || 1) - 1));
}

export function packSplatPktMeta(colBuf, rngBuf, pktIdx, pkt, push, start, end) {
  const col = pkt.color || [0.3, 0.85, 0.8];
  const p4 = pktIdx * 4, p3 = pktIdx * 3;
  colBuf[p4] = col[0]; colBuf[p4 + 1] = col[1]; colBuf[p4 + 2] = col[2];
  colBuf[p4 + 3] = encodeSplatGain(pkt, push);
  rngBuf[p3] = start; rngBuf[p3 + 1] = end; rngBuf[p3 + 2] = pkt.inkRate || 1;
}

/**
 * The splat chunks of the hyperbolic and the sphere zoom child (their applySplatBatch). The queue's packets of one
 * kind, the first 12 copies of each, are packed into the child's buffers copy by copy (packCopy(slot, copy, push, r,
 * dr)) and packet by packet (packSplatPktMeta, into colBuf and rngBuf); a chunk holds at most maxPkts packets and
 * maxCopies copies, and is flushed (flush(copyCount, pktCount, hasPush): the child's passes) before a packet that would
 * overfill it, and once at the end. A packet for which skip(pkt, skipWith, cnt, dr) holds is left out: the hyperbolic
 * child's pure cusp wells (none without skipWith). Returns whether a chunk was flushed. (The plane's child packs single
 * splats with no copies, and has a loop of its own.)
 */
export function runSplatChunks(queue, kind, maxPkts, maxCopies, copiesOf, skip, skipWith, packCopy, colBuf, rngBuf, flush) {
  let didAny = false;
  let copyCount = 0;
  let pktCount = 0;
  let hasPush = false;
  for (let qIdx = 0; qIdx < queue.length; qIdx++) {
    const pkt = queue[qIdx];
    if (!pkt || pkt.kind !== kind) continue;
    const copies = copiesOf(pkt);
    const cnt = Math.min(12, copies.length);
    if (cnt === 0) continue;
    const r = pkt.radius || 0.14;
    const dr = pkt.dyeRadius || r;
    if (skipWith && skip(pkt, skipWith, cnt, dr)) continue;
    if ((pktCount >= maxPkts || copyCount + cnt > maxCopies) && pktCount > 0 && copyCount > 0) {
      flush(copyCount, pktCount, hasPush);
      didAny = true;
      copyCount = 0;
      pktCount = 0;
      hasPush = false;
    }
    const push = !pkt.inkOnly;
    if (push) hasPush = true;
    const start = copyCount;
    for (let i = 0; i < cnt; i++) {
      packCopy(copyCount, copies[i], push, r, dr);
      copyCount++;
    }
    packSplatPktMeta(colBuf, rngBuf, pktCount, pkt, push, start, copyCount);
    pktCount++;
  }
  if (pktCount > 0 && copyCount > 0) {
    flush(copyCount, pktCount, hasPush);
    didAny = true;
  }
  return didAny;
}

/** Shared hysteresis + dwell + smooth fade-out state gate for nested zoom windows. */
export function evaluateSyncGate(state, {
  sameOrFamily,
  wantEnter,
  wantStay,
  strongOverride,
  sameDomainKey,
  dt,
  tau,
  minDwellS,
  exitCooldownS = 0,
  targetThreshold,
  fadeCutoff,
  fadeCompareInclusive,
  clearValidOnFadeOut,
}) {
  const wasActive = sameOrFamily && state.active;
  const reenterDwell = Math.max(minDwellS, exitCooldownS);
  const wantActive = wasActive
    ? (state.targetBlend > targetThreshold ? wantStay : (wantEnter && (state.stateAge >= reenterDwell || strongOverride)))
    : (wantEnter && (!sameDomainKey || state.stateAge >= reenterDwell || strongOverride));

  if (wantActive) return 'active';

  if (state.targetBlend > targetThreshold) state.stateAge = 0;
  state.targetBlend = 0;
  const keepFading = fadeCompareInclusive ? state.blendAlpha > fadeCutoff : state.blendAlpha >= fadeCutoff;
  if (wasActive && keepFading) {
    if (dt > 0) {
      const k = 1 - Math.exp(-dt / tau);
      state.blendAlpha = Math.max(0, state.blendAlpha - state.blendAlpha * k);
      state.detailTimer = Math.max(0, state.detailTimer - dt);
    }
    const done = fadeCompareInclusive ? state.blendAlpha <= fadeCutoff : state.blendAlpha < fadeCutoff;
    if (done) {
      state.blendAlpha = 0;
      state.detailTimer = 0;
      state.active = false;
      if (clearValidOnFadeOut) state.valid = false;
      state.stateAge = 0;
      state.needsStepAfterShift = false;
      return 'inactive';
    }
    return 'fading';
  }

  if (wasActive) state.stateAge = 0;
  state.blendAlpha = 0;
  state.detailTimer = 0;
  state.active = false;
  state.needsStepAfterShift = false;
  return 'inactive';
}

const SNAP_MIN_HALF = 0.011;
const SNAP_MAX_HALF = 0.92;

/** Quantize local zoom half-extent in `octSteps` per octave with hysteresis. */
export function snapHalfSpan(wantHalfR, prevHalfR = 0, octSteps = 6, upperHyst = 1.03, defWant = 0.5) {
  const safeWant = Math.max(SNAP_MIN_HALF, Math.min(SNAP_MAX_HALF, Number.isFinite(wantHalfR) ? wantHalfR : defWant));
  if (Number.isFinite(prevHalfR) && prevHalfR > 0.01 && prevHalfR <= SNAP_MAX_HALF) {
    if (safeWant <= prevHalfR * upperHyst && safeWant >= prevHalfR * 0.56) return prevHalfR;
    if (prevHalfR >= SNAP_MAX_HALF - 1e-6 && safeWant >= SNAP_MAX_HALF * 0.56) return SNAP_MAX_HALF;
  }
  const step = Math.ceil(octSteps * Math.log2(safeWant));
  return Math.max(SNAP_MIN_HALF, Math.min(SNAP_MAX_HALF, Math.pow(2, step / octSteps)));
}

/** For so many pictures a view has stood once it has come to rest: two more than the page takes a zoom to go on for (160 ms: fluid-loop.js, noteZoom), for then the piece's own ink may go to another grid, and that is a pass of its own. */
const RESTED = 12;
/** And what it asks of the window has gone no farther than this meanwhile (a logarithm): on Riemann's sphere, and where a picture turns, the wish is another at every place. */
const STILL = 0.03;
/** But a zoom has one rest. For another at the same zoom the wish has to stand, but for so much, and nothing play: the picture was slid, and lies still again (comesToRest). */
const STANDS = 1e-4;
/** For less than so many times as fine a window is not laid anew, nor for so little more of the view. */
const WORTH = 1.06, ENOUGH = 1.01;
/** Nine places from one end of the view to the other, but for a thirtieth of it at each. (To the very ends a window over a disc beside the controls gained a third less by all this) */
const ACROSS = Array.from({ length: 9 }, (_, i) => 0.03 + (0.94 * i) / 8);
/** How wide a window has to be to have all of the view in it, but for so many of those 81 places: `sideAt(s, t)` tells it of the place that lies so far across the view and so far down, in parts of it (0 where a window is of no use). */
export const sideOfView = (sideAt, but = 0) => ACROSS.flatMap((s) => ACROSS.map((t) => sideAt(s, t))).sort((a, b) => b - a)[but];

/**
 * The side of a window, or of its texel, in a picture: `sideFor(snap, want, held, view, need)`, in the place of the window's own steps, `snap(want, held)`.
 *
 * Those hold a side while a zoom goes on, until the wish has gone far past the next step, so that a gentle one has nothing laid anew. Where the zoom came to rest nothing took that back: ∗642's disc, brought to 3.6 times on his laptop, stood at 2.3 px of the screen to a texel of
 * ink, and the same address opened has 1.26. "Blurry" and "soft" are the words that he says most often of a picture that he has brought nearer (his ask of Sat 26 Dec 2026, "go through requests and keep improving the main orbiflow app"). So once the view has stood for RESTED
 * pictures, whether the picture slides, plays or stands, the side is chosen once more: that of a window that opens now, for what a hand has come to is to be as fine as what its link opens; and where the window is the finer already it keeps its side, but for so much as
 * the view reaches beyond it (after a zoom out it may be a thirtieth too small, and its corners fall to the piece's own ink). It is laid anew for that out of its own ink, as at any other step, on the grid that it has: nothing is seen of it but that what flows in from there on is finer.
 *
 *   snap(want, held)   the window's own steps: the side for a wish, `held` the one that it has now, 0 where it has none (it opens, or was shut, or lies on another chart)
 *   view               the frame that asks: its zoom, its pane (W, H), its chart, whether two fingers have hold of it (`pinched`: a pinch that has only paused is not over), and whether it plays. None: no rest is told, and the side goes by the steps alone.
 *   need()             the side by which the window has all of the view in it, sharp to its ends (sideOfView): asked at a rest alone. Mostly it is the wish or a little less, for a wish has something to spare, and a side that is no smaller holds the view still. Where it is more, the wish leaves the ends
 *                      of the view out: over a disc that stands aside, beside the open controls say, a link's window has the middle four fifths of the pane, on Riemann's sphere less, and on a laptop over a piece of many walls no more than the middle of the disc. The wider window of
 *                      a zoom had most of the rest too, and one as fine as a link's gave that up, sharp until then, to ink three times as coarse, in one picture. So at a rest it is laid no finer than so that it has them, but in the hyperbolic
 *                      plane for a twentieth of the pane (fluid-child-plan.js, sideToKeep)
 *
 * A window that is kept as it is for a while, under a fast motion say, does not ask in those pictures, or asks with a view that is `pinched`, or the one picture in which its side is another would pass it by. `st.isRest` says of the side given last whether a rest made it another.
 * (All three windows have their state from createZoomState, and with it this: the ball's takes it as `sideFor(snapSphereSpan, wantHalfR, sameDomain ? curHalfR : 0, view)`, with its `need` where its plan leaves some of the view out, and is handed the view with all else that it is told, by
 * applyChildStep of fluid-display-child.js.)
 */
function createSide(st) {
  let zoom = 0, W = 0, H = 0, chart, wish = 0, stood = 0, hasRested = false;
  const isSame = (view) => !view.pinched && view.zoom === zoom && view.W === W && view.H === H && view.chart === chart;
  /**
   * Has the view of this picture stood for as long as makes a rest? In one picture of each, and of a zoom in one, however the picture goes on from there: under Play the wish goes to and fro on Riemann's sphere, by a fifth each way, and slowly. With a rest at every third of
   * it the iPad's window over 442 was laid anew three times in each round of Play: as fine as that place asks, a hundredth wider, and as wide again as the round needs. So from there on its own steps hold it, as before, until the picture lies still.
   */
  function comesToRest(view, want) {
    const same = isSame(view), goesOn = hasRested && view.playing;
    if (same && !goesOn && Math.abs(Math.log(want / wish)) < (hasRested ? STANDS : STILL)) {
      if (++stood !== RESTED) return false;
      hasRested = true;
      return true;
    }
    ({ zoom, W, H, chart } = view); wish = want; stood = 0; hasRested &&= same;
    return false;
  }
  function atRest(side, fine, want, need) {
    const most = Math.max(fine, need), least = Math.min(want, need);
    return side > WORTH * most ? most : least > ENOUGH * side ? least : side;
  }
  function sideFor(snap, want, held, view = null, need = null) {
    const side = snap(want, held), rests = view && comesToRest(view, want) ? atRest(side, snap(want, 0), want, need ? need() : want) : side;
    st.isRest = rests !== side;
    return rests;
  }
  // (rests: does the view stand in this picture, and has stood for as long as makes a rest? Asked before the side, by what is chosen before it)
  return { sideFor, rests: (view) => !!view && (hasRested || stood >= RESTED - 1) && isSame(view) };
}

/**
 * A window's state, what the three windows answer alike (methods: the window adds its own; `onInvalidate`: what it forgets besides), its side in a picture, and whether the view has come to rest (sideFor, rests: createSide),
 * and whether the window has a picture (stands: its programs are made, it is open, and it has been filled); and pollReady, the runtime's own but where a film alone is seen. `film`: what shows a film of its two inks here (createZoomFilm).
 */
export function createZoomState(rt, { simRes, dyeRes, minDwellS, activeCutoff, film }) {
  const st = {
    valid: false,
    active: false,
    blendAlpha: 0,
    targetBlend: 0,
    detailTimer: 0,
    stateAge: minDwellS,
    dyeReprojections: 0,
    needsStepAfterShift: false,
    isRest: false,
    curViscosity: 0.5,
    curBaseVelFade: 0.985,
    curBaseCurl: 28.0,
    seepRate: 0,      // (how fast bare ground soaks up thin ink, a sixtieth of a second, and up to how much: buildDyeAnchorBlock)
    seepCap: 0,
    multiscale: true,
    domainKey: null,
    pendingTransition: null,
    // While a film is all that is seen of the ink (fluid-gl-film.js, readUnseen) the window is placed, comes in and counts its steps, and its own ink rests: that is not laid, carried nor moved along, and is old from there on. The window has moved since its last frame: what that showed lies elsewhere.
    unseen: false, isOld: false, isMoved: false,
    // In this very frame all of a film has come at once: the whole picture is another, so its window is there at once too, and does not come in by and by.
    atOnce: false,
  };

  /** Whether it can be shown: all is there that it is made of, or while a film is all that is seen in it what shows that. */
  const isReady = () => rt.isReady() || (st.unseen && rt.stands());
  const pollReady = () => isReady() || rt.pollReady(), stands = () => isReady() && st.active && st.valid;

  function methods(onInvalidate) {
    return {
      simRes,
      dyeRes,
      isReady, pollReady,
      /** Whether its own ink can be laid and carried too. */
      isWhole: rt.isReady, isMet: rt.isMet,
      /** Or is what that takes still to come? (The card has not refused it.) */
      isOwing: () => !rt.isReady() && !rt.splatFailed(),
      warmStep: rt.warmStep,
      /** Whether a film can be shown here: the card has not refused its program. And a step towards what one is shown with alone, that one's first; false: all of it is there. */
      takesFilm: () => film.isMade() || film.isAwaited(),
      warmForFilm() { if (!film.isAwaited()) return rt.warmForFilm(); film.warm(); return true; },
      setTuning(t = null) {
        if (t == null) {
          st.curViscosity = 0.5;
          st.curBaseVelFade = 0.985;
          st.curBaseCurl = 28.0;
          st.seepRate = st.seepCap = 0;
          return;
        }
        if (Number.isFinite(t.viscosity)) st.curViscosity = Math.max(0, Math.min(1, t.viscosity));
        if (Number.isFinite(t.velFade)) st.curBaseVelFade = Math.max(0.9, Math.min(1, t.velFade));
        if (Number.isFinite(t.curl)) st.curBaseCurl = Math.max(0, Math.min(60, t.curl));
        if (Number.isFinite(t.seep)) st.seepRate = Math.max(0, Math.min(1, t.seep));
        if (Number.isFinite(t.seepCap)) st.seepCap = Math.max(0, Math.min(1, t.seepCap));
        if (typeof t.multiscale === 'boolean') st.multiscale = t.multiscale;
      },
      isMultiscale: () => st.multiscale,
      dyeReprojections: () => st.dyeReprojections,
      matchesDomain: domain => st.domainKey === domain.key,
      isActive: () => stands() && (st.blendAlpha >= activeCutoff || st.targetBlend > 0.001),
      needsStep: () => st.needsStepAfterShift,
      /** (Until the card has made the program by which the film is shown here the window's own ink is what is seen. And where what that is made with has not come yet the window is shut as a film goes, and opens again with it.) */
      setUnseen(is, atOnce = false) { st.unseen = !!is && film.isMade(); st.atOnce = atOnce && st.unseen; if (st.active && !isReady()) this.invalidate(); },
      isUnseen: () => st.unseen,
      blendWeight: () => (stands() ? st.blendAlpha : 0),
      detailWeight: () => (stands() ? detailWeightNow(st.detailTimer) : 0),
      dyeTex: () => { const d = rt.getFbos().dye; return d ? d.read : null; },
      lastWrittenFbo: rt.getLastFbo,
      setPerf: rt.setPerf,
      didTransition() {
        const t = st.pendingTransition;
        st.pendingTransition = null;
        return t;
      },
      invalidate() {
        st.valid = false; st.active = false; st.blendAlpha = 0; st.targetBlend = 0;
        st.detailTimer = 0; st.stateAge = minDwellS; st.needsStepAfterShift = false;
        st.domainKey = null; st.pendingTransition = null; st.unseen = st.isOld = false;
        rt.setLastFbo(null);
        onInvalidate();
      },
    };
  }
  return { st, stands, pollReady, ...createSide(st), methods };
}
