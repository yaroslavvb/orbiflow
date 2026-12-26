// fluid-gl-pace.js — how hard the engine may work, frame by frame: whether a finger moves the picture, whether the card is hot, the
// engine's own scale where there is no governor, the cusps' cadence, and how long the fluid stays awake.

import { flag } from './flags.js';
import { onItsWay } from './canvas-bytes.js';
import * as fluidPlan from './plan-fluid.js';
import { readCuspCadence } from './fluid-gl-cusps.js';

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
    hot.ms = gm ? (gm.gpuMs || 0) : 0; hot.qMs = gm ? (gm.gpuQueueMs || 0) : 0;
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

  Object.assign(ctx, {
    updateMovingTouchState, updateGpuHot, updateDrs,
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
