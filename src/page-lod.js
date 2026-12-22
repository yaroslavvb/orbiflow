// page-lod.js — how fine the Pattern is drawn while it moves, and the timers that bring it back when it rests.
//
//   lodGov                  the level of detail in hand: how fast the picture goes, which way, what a frame costs the
//                           script, and the tier and the level that come of it
//   noteMotion(…)           a frame in which the picture moved: its speed and heading, the tier of the pane's resolution
//                           (up at once and down with a dwell), and the governor's share of it
//   noteStill(t)            a frame in which nothing did: back to rest, when no motion has come for a while
//   resetLodGov()           all of it back to rest
//   scheduleRestRedraw(ms)  the picture is drawn again when it has rested long enough to be drawn whole
//   finishRestTimer(…)      after a frame: that redraw is set, or the next frame is asked for at once

import { request } from './loop.js';
import { sigText } from './model.js';
import { straightRim } from './chart.js';
import { genLog } from './vendor/motion/motion-60hz.js';
import { usesScrollLayout } from './motifs.js';

const DRS_REST_MS = 120;
const DRS_DWELL_MS = 260;
export const NAME_REST = 180;
/** How long from now the picture has rested enough to be drawn whole, in ms, and a little over. */
export const untilRest = (now, movedAt) => Math.max(16, NAME_REST - (now - movedAt)) + 8;

// Scroll layouts already keep two passes for thin edges. Forcing one on the
// hyperbolic pane still runs both, but freezes the exposure at 3 × 4 moments
// even across hundreds of pixels. Let its planner use the measured travel.
export function limitBusyMotion(motion, print) {
  if (motion.kind !== 'H' || !usesScrollLayout(print)) motion.passes = 1;
  motion.taps = 8;
}

export function createPageLod({ page, fluid, disc, playCtrl, governor, fluidy, activeChart, camAcc }) {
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
    else if (!restNow) scheduleRestRedraw(untilRest(tNow, page.view.movedAt), fluidOn);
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

  // Which way the hyperbolic plane goes: a sharp turn at once, a slight one eased into.
  function noteHeading(Xv, vMag) {
    const uNewX = -Xv.br / vMag, uNewY = -Xv.bi / vMag;
    if (!lodGov.hasDir || (uNewX * lodGov.ux + uNewY * lodGov.uy) < 0.3) {
      lodGov.ux = uNewX; lodGov.uy = uNewY; lodGov.hasDir = true;
    } else {
      const bx = 0.7 * uNewX + 0.3 * lodGov.ux, by = 0.7 * uNewY + 0.3 * lodGov.uy;
      const bl = Math.hypot(bx, by) || 1;
      lodGov.ux = bx / bl; lodGov.uy = by / bl;
    }
  }

  // How fast the picture goes in the frame p, 1.5 at most: by the pane's pixels, and by the plane's own length.
  function speedOf(m, p, motion) {
    const fr = camAcc.frame;
    if (m.kind === 'S' && motion && motion.omega) {
      const vPx = motion.omega.radPerSec * disc.Rpx();
      return Math.min(1.5, vPx / 1200);
    }
    if (m.kind === 'H') {
      const Xv = motion ? motion.X : genLog(fr.H, p.stepSec);
      const vMag = Math.hypot(Xv.br, Xv.bi);
      const vHyp = 2 * vMag;
      const vPx = vMag * disc.Rpx();
      if (vMag > 0.12) noteHeading(Xv, vMag);
      return Math.min(1.5, Math.max(vHyp / 10, vPx / 1200));
    }
    if (m.kind === 'E') {
      const vE = Math.hypot(fr.E[2], fr.E[3]) / p.stepSec;
      const vPx = vE * disc.scaleE;
      return Math.min(1.5, Math.max(vE / 4, vPx / 1200));
    }
    return 0;
  }

  function noteMotion(t, p, m, motion) {
    const vNorm = speedOf(m, p, motion);
    lodGov.velEma = vNorm > lodGov.velEma ? (0.7 * vNorm + 0.3 * lodGov.velEma) : (0.35 * vNorm + 0.65 * lodGov.velEma);
    lodGov.lastMotionAt = t;
    lodGov.justRestored = false;
    const govSnap = governor.snapshot();
    const lockDesktopDrs = !!(govSnap && govSnap.tier === 0 && (govSnap.gpuClass === 'desktop_high' || govSnap.mode === 'manual'));
    const lockDrs = lockDesktopDrs || !!(govSnap && govSnap.tier === 0 && govSnap.gpuClass === 'tablet_high');
    const skipVelDrop = !!(disc.renderPath && disc.renderPath() === 'domain-gl');
    stepLodDrsTier(t, lockDrs, !!disc.holding(), skipVelDrop);
    const jsLod = lodGov.jsEma > 10.5 ? Math.min(1, (lodGov.jsEma - 10.5) / 5.0) : 0;
    lodGov.lod = Math.max(0, Math.min(1, Math.max(lodGov.velEma, jsLod)));
    if (motion && lodGov.jsEma > (lockDrs ? 15.0 : 13.5)) {
      limitBusyMotion(motion, page.print.kind);
    }
    const chartKind = page.view.chartKind;
    const workloadKey = `${sigText(m)}|${activeChart()}|${page.print.kind}`;
    const hardMotion = (
      (m.kind === 'H' && straightRim(chartKind) && (lodGov.velEma >= 0.20 || (m.st && (m.st.B || 0) > 0 && lodGov.velEma >= 0.14)))
      || (m.kind === 'H' && fluidy() && chartKind !== 'disc' && lodGov.velEma >= 0.28)
    );
    governor.noteMotion(t, { workloadKey, hardMotion, isFluid: fluidy() });
    scheduleGovRest();
    scheduleDrsSnap();
  }

  function noteStill(t) {
    if ((lodGov.drsTier > 0 || lodGov.lod > 0 || lodGov.jsEma > 0) && t - lodGov.lastMotionAt >= DRS_REST_MS) resetLodGov();
  }

  return { lodGov, scheduleRestRedraw, finishRestTimer, resetLodGov, noteMotion, noteStill };
}
