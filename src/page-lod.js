// page-lod.js — how fine the Pattern is drawn while it moves, and the timers that bring it back when it rests.
//
//   lodGov                  the level of detail in hand: how fast the picture goes, which way, what a frame costs the
//                           script, and the tier and the level that come of it
//   stepLodDrsTier(…)       the tier of the pane's resolution, up at once and down with a dwell
//   resetLodGov()           all of it back to rest; scheduleDrsSnap() does so when no motion has come for a while
//   scheduleGovRest()       the governor is told of the rest that follows a motion
//   scheduleRestRedraw(ms)  the picture is drawn again when it has rested long enough to be drawn whole
//   finishRestTimer(…)      after a frame: that redraw is set, or the next frame is asked for at once

import { request } from './loop.js';
import { usesScrollLayout } from './motifs.js';

export const DRS_REST_MS = 120;
const DRS_DWELL_MS = 260;
export const NAME_REST = 180;

// Scroll layouts already keep two passes for thin edges. Forcing one on the
// hyperbolic pane still runs both, but freezes the exposure at 3 × 4 moments
// even across hundreds of pixels. Let its planner use the measured travel.
export function limitBusyMotion(motion, print) {
  if (motion.kind !== 'H' || !usesScrollLayout(print)) motion.passes = 1;
  motion.taps = 8;
}

export function createPageLod({ page, fluid, disc, playCtrl, governor }) {
  let restTimer = 0;
  let govRestTimer = 0;

  const lodGov = {
    jsEma: 0,
    velEma: 0,
    ux: 1,
    uy: 0,
    hasDir: false,
    drsTier: 0,
    lod: 0,
    lastMotionAt: 0,
    lastTierChangeAt: 0,
    justRestored: false,
    timer: 0,
  };

  function scheduleRestRedraw(delayMs, overlay = false) {
    clearTimeout(restTimer);
    restTimer = setTimeout(() => {
      restTimer = 0;
      page.pane.dirty2 = true;
      if (overlay) fluid.setOverlayDirty(true);
      request();
    }, delayMs);
  }
  function finishRestTimer(restNow, tNow, fluidOn) {
    clearTimeout(restTimer); restTimer = 0;
    if (disc.fading()) { page.pane.dirty2 = true; if (fluidOn) fluid.setOverlayDirty(true); request(); }
    else if (!restNow) scheduleRestRedraw(Math.max(16, NAME_REST - (tNow - page.view.movedAt)) + 8, fluidOn);
  }

  function scheduleGovRest() {
    clearTimeout(govRestTimer);
    govRestTimer = setTimeout(() => {
      govRestTimer = 0;
      if (!page.view.m || page.figure.phases.length > 0 || !!page.hand.glide || !!playCtrl.getPlay() || disc.moving() || disc.holding()) return;
      governor.noteRest(performance.now());
    }, 680);
  }

  function resetLodGov({ redraw = false } = {}) {
    const needRedraw = lodGov.drsTier > 0 || lodGov.lod > 0;
    if (needRedraw || lodGov.velEma > 0 || lodGov.jsEma > 0) {
      lodGov.drsTier = 0;
      lodGov.lod = 0;
      lodGov.velEma = 0;
      lodGov.jsEma = 0;
      lodGov.lastTierChangeAt = performance.now();
      if (needRedraw) lodGov.justRestored = true;
      if (needRedraw && redraw) {
        page.pane.dirty2 = true;
        request();
      }
    }
    clearTimeout(lodGov.timer);
    lodGov.timer = 0;
    return needRedraw;
  }

  function stepLodDrsTier(t, lockDesktopDrs, holding, skipVelDrop = false) {
    const cur = lodGov.drsTier;
    let want = 0;
    if (lodGov.jsEma > 13.5 || (!lockDesktopDrs && !skipVelDrop && lodGov.velEma >= 0.65)) want = 2;
    else if (lodGov.jsEma > 10.5 || (!lockDesktopDrs && !skipVelDrop && lodGov.velEma >= 0.25)) want = 1;
    if (want === cur) return cur;
    if (want > cur) {
      if (cur === 0 || t - lodGov.lastTierChangeAt >= DRS_DWELL_MS) {
        lodGov.drsTier = want;
        lodGov.lastTierChangeAt = t;
      }
      return lodGov.drsTier;
    }
    // Keep tier held while pointer is down so touch-drag beat aliasing never thrashes down/up mid-drag.
    if (holding) return cur;
    if (t - lodGov.lastTierChangeAt < DRS_DWELL_MS) return cur;
    if (cur === 2) {
      const dropFrom2 = lodGov.jsEma < 11.5 && (lockDesktopDrs || skipVelDrop || lodGov.velEma < 0.42);
      if (!dropFrom2) return cur;
      lodGov.drsTier = want === 0 && lodGov.jsEma < 8.5 && (lockDesktopDrs || skipVelDrop || lodGov.velEma < 0.14) ? 0 : 1;
      lodGov.lastTierChangeAt = t;
      return lodGov.drsTier;
    }
    if (lodGov.jsEma < 8.5 && (lockDesktopDrs || skipVelDrop || lodGov.velEma < 0.14)) {
      lodGov.drsTier = 0;
      lodGov.lastTierChangeAt = t;
    }
    return lodGov.drsTier;
  }

  function scheduleDrsSnap() {
    clearTimeout(lodGov.timer);
    lodGov.timer = setTimeout(() => {
      lodGov.timer = 0;
      resetLodGov({ redraw: true });
    }, DRS_REST_MS);
  }

  return { lodGov, scheduleRestRedraw, finishRestTimer, scheduleGovRest, resetLodGov, stepLodDrsTier, scheduleDrsSnap };
}
