// fluid-gl-pace.js — how hard the engine may work, frame by frame: whether a finger moves the picture, whether the card is hot, the
// engine's own scale where there is no governor, whether it has the time for a long frame in parts, the cusps' cadence, and how long the
// fluid stays awake.

import { flag } from './flags.js';
import { onItsWay } from './canvas-bytes.js';
import * as fluidPlan from './plan-fluid.js';
import { readCuspCadence } from './fluid-gl-cusps.js';
import { sixtiethsOf } from './stream-ink.js';

// (pictures: so many long frames on end come first, and so long is a rest, at the least and at the most. ms: so much longer than those a frame in parts may be, and so far
// apart are two pictures of one motion)
const LONG = Object.freeze({ first: 6, rest: 60, most: 1920, more: 4, apart: 100 });

/**
 * Whether a zoom's window may take a long frame in parts (windowParts, fluid-gl-child-step.js): that asks of the card in a second what sixty pictures do, and a frame taken at
 * once a quarter of it. The card has the time where the screen is slow. Where frames are long because the card is late, as much work as at sixty keeps it late. With every long
 * frame in parts his view (∗238 in the band at 9.2 times, the laptop) went from 51 pictures a second to 34 on a card that needs 19 ms for one, and from 36 to 18 where it needs
 * 30 (Sun 27 Dec 2026, the built page in Node on a card with time in it, tools/lib/page-twin/timed.mjs). And where the browser begins a frame only when the card is through with the
 * last, one stall of the page is enough to hold a card of 12 ms at thirty (test/stream-ink.test.js).
 *   (ms, isLong, waits) -> as each picture is begun: how long after the one before it, whether the fluid takes it for a long frame, and how many pictures the card still has to do.
 * So a frame is taken in parts after some long ones on end, and while the card is through with every picture before the next is begun. And if frames get longer with the parts
 * than those before them were, the card was late with them: then every frame is taken at once for a while, and for twice as long whenever that comes again soon.
 */
export function createLongFrames() {
  const lasted = [];                                     // (how long the last frames of this run were that were taken at once)
  let inParts = false, usual = 0, over = 0, held = 0, rest = 0, wait = LONG.rest;
  return (ms, isLong, waits) => {
    const runs = isLong && ms < LONG.apart;
    if (inParts) { held++; over = ms <= usual + LONG.more ? Math.max(0, over - 1) : over + (ms < LONG.apart ? 1 : 2); }      // (one alone may be a stall of the page's)
    if (inParts && (waits > 0 || over > 1)) {
      if (held > wait) wait = LONG.rest;
      rest = Math.max(rest, wait);
      wait = Math.min(LONG.most, 2 * wait);
    } else if (waits > 0) rest = Math.max(rest, LONG.rest);
    else if (rest > 0) rest--;
    if (!runs || (inParts && rest > 0)) lasted.length = 0;
    else if (!inParts && lasted.push(ms) > LONG.first) lasted.shift();
    const may = runs && rest === 0 && lasted.length === LONG.first;
    // (the longest but one: a screen may give its frames at uneven times, and one of them may have been a stall)
    if (may && !inParts) { usual = lasted.slice().sort((a, b) => b - a)[1]; over = held = 0; }
    return (inParts = may);
  };
}

export function installPace(ctx) {
  // (whether a finger is moving the picture: src/plan-fluid.js, `movingTouchNext`, a rule with memory; the engine stores
  // its answer here as before, and the record it is handed is kept)
  const touchS = { optsObj: null, activeMovingTouch: false };
  function updateMovingTouchState(optsObj = null) {
    touchS.optsObj = optsObj; touchS.activeMovingTouch = ctx.activeMovingTouch;
    ctx.activeMovingTouch = fluidPlan.movingTouchNext(ctx.dev, touchS);
    touchS.optsObj = null;
    return ctx.activeMovingTouch;
  }

  // (whether the card's heat is watched: src/plan-fluid.js, `gpuHotWatched`, of the GL context's class; it reads nothing
  // of the record it is handed)
  const noFacts = Object.freeze({});
  // (the latch: src/plan-fluid.js, `gpuHotNext`, handed its last state and the two times of the monitor, and giving its
  // new state in the same record, which is kept)
  const hot = { ms: 0, qMs: 0, gpuHot: false, gpuHotCoolFrames: 0 };
  function updateGpuHot() {
    if (!fluidPlan.gpuHotWatched(ctx.devGl, noFacts)) {
      ctx.gpuHot = false;
      ctx.gpuHotCoolFrames = 0;
      return ctx.gpuHot;
    }
    // (a figure takes this picture as bytes, in WebKit. Until Wed 23 Dec 2026 the page waited there for the card in every
    // picture, and never found it behind; now one hiccup would do, and his Jets on the surface would be softer for a second.
    // A card that was hot when the figure put them on does cool there)
    if (!ctx.gpuHot && onItsWay(ctx.canvas)) return false;
    const gm = ctx.gpuMonitor.snapshot(false);
    // (a long frame in parts is the work of the sixtieths that it is made of, and the card has their time for it: 20 ms of 33 is no hot card)
    hot.ms = gm ? (gm.gpuMs || 0) / (ctx.longInParts ? sixtiethsOf(ctx.lastStepDt) : 1) : 0; hot.qMs = gm ? (gm.gpuQueueMs || 0) : 0;
    hot.gpuHot = ctx.gpuHot; hot.gpuHotCoolFrames = ctx.gpuHotCoolFrames;
    fluidPlan.gpuHotNext(ctx.dev, hot, hot);
    ctx.gpuHot = hot.gpuHot; ctx.gpuHotCoolFrames = hot.gpuHotCoolFrames;
    return ctx.gpuHot;
  }

  // (the machine of the engine's own scale: src/plan-fluid.js, `drsNext`, of the touch flag: its four fields, and the time
  // since the last step. It is given its last state and gives the new one in the same record)
  const drs = { dtMs: 0, emaFrameMs: 0, slowStreak: 0, fastStreak: 0, drsScale: 1 };
  let lastStepAt = 0;
  function updateDrs(stepOpts = null) {
    if (typeof performance === 'undefined') return;
    const now = performance.now();
    const kRate = stepOpts && Number.isFinite(stepOpts.stepRate)
      ? stepOpts.stepRate
      : ctx.readKnob('fluid.stepRate');
    const stepRate = Number.isFinite(kRate) && kRate > 1 ? kRate : 1;
    const governorOn = flag('perf.governor') === true;
    if (stepRate > 1 || governorOn) {
      drs.slowStreak = drs.fastStreak = 0;
      if (governorOn) ctx.drsScale = 1.0;
    } else if (lastStepAt > 0) {
      drs.dtMs = now - lastStepAt; drs.emaFrameMs = ctx.emaFrameMs; drs.drsScale = ctx.drsScale;
      fluidPlan.drsNext(ctx.dev, drs, drs);
      ctx.emaFrameMs = drs.emaFrameMs; ctx.drsScale = drs.drsScale;
    }
    lastStepAt = now;
  }

  const takeLong = createLongFrames();
  let begunAt = 0;
  /** Once a picture, and not in the further steps that the solve of a time reversal takes in it. `dt`: the frame's time, as the fluid takes it, seconds. */
  function updateLongFrames(dt, stepOpts = null) {
    if (stepOpts && stepOpts.seeding) return;
    const now = performance.now();
    ctx.longInParts = takeLong(now - begunAt, sixtiethsOf(dt) > 1, ctx.gpuMonitor.snapshot(false).gpuInFlight);
    begunAt = now;
  }

  Object.assign(ctx, {
    updateMovingTouchState, updateGpuHot, updateDrs, updateLongFrames,
    /** The print is put away or shown again: the time between is no frame's. */
    restartDrs() { lastStepAt = drs.slowStreak = drs.fastStreak = 0; },
    readCuspCadence: (optsObj = null) =>
      readCuspCadence(optsObj, ctx.readKnob, ctx.devHead, ctx.activeMovingTouch, ctx.cuspGL ? ctx.cuspGL.count() : 0, ctx.gpuHot),
    /** The fluid moves for that long yet, unless it is stilled sooner. */
    wake(durationSec = 18) {
      ctx.energy = 1.0;
      ctx.awakeUntilSim = Math.max(ctx.awakeUntilSim, ctx.simTime + durationSec);
    },
    decayEnergy(dt) { ctx.energy *= Math.pow(0.995, dt * 60.0); if (ctx.energy < 0.01) ctx.energy = 0; },
    isAwake: () => ctx.splatQueue.length > 0 || (ctx.simTime < ctx.awakeUntilSim && ctx.energy > 0.015),
  });
}
