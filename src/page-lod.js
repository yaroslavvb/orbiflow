// page-lod.js — how fine the Pattern is drawn while it moves, and the timers that bring it back when it rests.
//
//   lodGov                  the level of detail in hand: how fast the picture goes, which way, what a frame costs the
//                           script, and the tier and the level that come of it
//   noteMotion(…)           a frame in which the picture moved: its speed and heading, the tier of the pane's resolution
//                           (up at once and down with a dwell), the part of its pixels that a card which is late moves it
//                           with, and the governor's share of it
//   noteOwnFrame()          a frame that a print goes on in by itself while the picture stands (the Clocks, Draw): with that part too
//   noteStill(t)            a frame in which nothing did: back to rest, when no motion has come for a while
//   resetLodGov()           all of it back to rest
//   scheduleRestRedraw(ms)  the picture is drawn again when it has rested long enough to be drawn whole
//   finishRestTimer(…)      after a frame: that redraw is set, or the next frame is asked for at once

import { request } from './loop.js';
import { sigText } from './model.js';
import { genLog } from './vendor/motion/motion-60hz.js';
import { isStrands, usesScrollLayout } from './print-kinds.js';
import { straightRim } from './chart-kinds.js';
import { paneShare } from './plan-late.js';
import { densityShare, setDensityShare } from './browser.js';

const DRS_REST_MS = 120;
const SHARE_REST_MS = 700, SHARE_SOON_MS = 100;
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
  let shareTimer = 0;
  let strokeShare = 0, sharedAt = 0;         // the share that a finger's stroke began with, 0 where there is no finger; and when a frame last asked for one
  let isSoon = false;                        // what moves the picture is a finger or Play, which end at one stroke, and the card is no small one: it is whole as soon as it stands
  let ownFrameAt = -Infinity;                // when a print went on by itself while the picture stood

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

  function drawAgain(overlay) {
    page.pane.dirty2 = true;
    if (overlay) fluid.setOverlayDirty(true);
    request();
  }
  // (A picture sets the timer anew, and one that goes on is drawn all the while. But a hand slides the open tile with nothing drawn, torus-print.js: one picture that the governor had asked for set it, and under the whole
  // stroke that picture was drawn again five times a second. Found Fri 25 Dec 2026)
  function scheduleRestRedraw(delayMs, overlay = false) {
    clearTimeout(restTimer);
    restTimer = setTimeout(() => {
      restTimer = 0;
      const now = performance.now();
      if (now - page.view.movedAt < NAME_REST) scheduleRestRedraw(untilRest(now, page.view.movedAt), overlay); else drawAgain(overlay);
    }, delayMs);
  }
  function finishRestTimer(restNow, tNow, fluidOn) {
    clearTimeout(restTimer); restTimer = 0;
    if (disc.fading()) drawAgain(fluidOn);
    else if (!restNow) scheduleRestRedraw(untilRest(tNow, page.view.movedAt), fluidOn);
  }

  // The governor is asked for the level's way back until it is due. (It was asked once, 0.7 s after a motion, and a rest counts for it
  // after four seconds, after late frames twenty: so it never said yes, and what one quick drag had cost stayed until another print or
  // surface was taken: docs/reports/fixes-that-wait/quality-controllers.md, qc-1.) A motion sets the timer anew.
  function scheduleGovRest() {
    clearTimeout(govRestTimer);
    govRestTimer = setTimeout(askForRest, 680);
  }
  function askForRest() {
    govRestTimer = 0;
    tellRest();
    // (a hand stands still on the picture: again, for no motion may come after it)
    if (!govRestTimer && !playCtrl.getPlay() && isHandDown()) scheduleGovRest();
  }
  /** A hand is on the picture. (The disc takes one that has stood still for 80 ms for gone: pattern-gestures.js, HOLD_MS. A finger is there until it is up.) */
  const isHandDown = () => disc.holding() || !!governor.snapshot().touchActive;
  function tellRest() {
    if (!page.view.m || page.figure.phases.length > 0 || !!page.hand.glide || !!playCtrl.getPlay() || disc.moving() || isHandDown()) return;
    const now = performance.now(), runs = fluidy() || now - ownFrameAt < 500;
    if (governor.noteRest(now, { runs })) return;
    const due = governor.restDueIn(now, { runs });
    if (due < Infinity) govRestTimer = setTimeout(askForRest, due + 20);
  }

  // The part of the screen's pixels that the pane's canvases have while a print moves (plan-late.js, paneShare). A change of it makes them
  // and the painter's targets anew, which can cost the small card that it is for a picture. So they are whole again not as soon as
  // the picture stands, but when it has stood for longer than a hand takes between two strokes. A card that is no small one, whose
  // picture was made softer because it was late (plan-late.js, SOFTER), has it whole in the first picture that stands, where the smear
  // goes too (noteStill), or a tenth of a second after the last that moved: the Weave of ∗642 stood on an iPad with half of its fine
  // detail for 0.7 s after each stroke, and then leapt to the whole of it. Nothing of it changes under a finger, one that stands still
  // on the picture too. (A wheel's motion has gaps, and there it waits as long.)
  function setShare(k) {
    if (k === densityShare()) return;
    setDensityShare(k);
    disc.invalidateSize();
    page.pane.dirty2 = true;
  }
  const isUnderFinger = () => strokeShare > 0 && isHandDown(), goesByItself = () => disc.moving() || !!page.hand.glide || !!playCtrl.getPlay();
  function moveWithShare({ tier, isTouch, size, touchActive = false }, isOwn = false) {
    // (what comes under a finger waits for its next stroke: plan-late.js, paneShare)
    const now = performance.now(), want = paneShare(tier, { isTouch, isFluid: fluidy(), size }), goesOn = strokeShare > 0 && now - sharedAt < SHARE_REST_MS / 3;
    sharedAt = now;
    const isHeld = isTouch && (touchActive || disc.holding()), k = isHeld && goesOn ? strokeShare : want;
    strokeShare = isHeld ? k : 0;
    isSoon = !isOwn && tier < 3 && (isTouch || !!playCtrl.getPlay());
    setShare(k);
    clearTimeout(shareTimer);
    if (k < 1 || isHeld) shareTimer = setTimeout(restShare, isSoon ? SHARE_SOON_MS : SHARE_REST_MS);
  }
  function restShare() {
    if (isUnderFinger() || (isSoon && goesByItself())) { sharedAt = performance.now(); shareTimer = setTimeout(restShare, SHARE_SOON_MS); return; }
    if (wholeAgain()) drawAgain(false);
  }
  function wholeAgain() {
    clearTimeout(shareTimer);
    if (densityShare() === 1) return false;
    setShare(1);
    return (lodGov.justRestored = true);
  }
  const noteOwnFrame = () => { ownFrameAt = performance.now(); moveWithShare(governor.snapshot(), true); };

  function resetLodGov({ redraw = false } = {}) {
    const needRedraw = lodGov.drsTier > 0 || lodGov.lod > 0;
    if (needRedraw || lodGov.velEma > 0 || lodGov.jsEma > 0) {
      lodGov.drsTier = 0;
      lodGov.lod = 0;
      lodGov.velEma = 0;
      lodGov.jsEma = 0;
      lodGov.lastTierChangeAt = performance.now();
      if (needRedraw) lodGov.justRestored = true;
      if (needRedraw && redraw) drawAgain(false);
    }
    clearTimeout(lodGov.timer);
    lodGov.timer = 0;
    return needRedraw;
  }

  function setTier(tier, t) {
    lodGov.drsTier = tier;
    lodGov.lastTierChangeAt = t;
  }

  // The tier of the pane's resolution: up at once, and down after a dwell. byCost: by what a frame costs the script, however
  // fast the picture goes.
  function stepLodDrsTier(t, byCost, holding) {
    const cur = lodGov.drsTier;
    let want = 0;
    if (lodGov.jsEma > 13.5 || (!byCost && lodGov.velEma >= 0.65)) want = 2;
    else if (lodGov.jsEma > 10.5 || (!byCost && lodGov.velEma >= 0.25)) want = 1;
    if (want === cur) return;
    const dwelt = t - lodGov.lastTierChangeAt >= DRS_DWELL_MS;
    if (want > cur) {
      if (cur === 0 || dwelt) setTier(want, t);
      return;
    }
    // Keep tier held while pointer is down so touch-drag beat aliasing never thrashes down/up mid-drag.
    if (holding || !dwelt) return;
    const calm = lodGov.jsEma < 8.5 && (byCost || lodGov.velEma < 0.14);
    if (calm) setTier(0, t);
    else if (cur === 2 && lodGov.jsEma < 11.5 && (byCost || lodGov.velEma < 0.42)) setTier(1, t);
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

  // How fast the picture goes in the frame p, 1.5 at most: by the pane's pixels, and by the plane's own length. The heading of
  // the hyperbolic plane is noted on the way.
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
      // (past 16 times by the camera's own px to a unit: by the disc's radius, which is a dozen windows there, a slow hand was as fast as any, and a card at a lower level drew it at half its size)
      const deep = disc.deep?.(), vPx = deep ? 2 * vMag * deep.scalePx : vMag * disc.Rpx();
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
    moveWithShare(govSnap);
    const lockDesktopDrs = !!(govSnap && govSnap.tier === 0 && (govSnap.gpuClass === 'desktop_high' || govSnap.mode === 'manual'));
    const lockDrs = lockDesktopDrs || !!(govSnap && govSnap.tier === 0 && govSnap.gpuClass === 'tablet_high');
    const skipVelDrop = !!(disc.renderPath && disc.renderPath() === 'domain-gl');
    stepLodDrsTier(t, lockDrs || skipVelDrop, !!disc.holding());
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
    // (a print that is laid by tiles asks of the card so many corners, whatever the size of the picture, and moves at full size in the radial views
    // and the disc. On the half-plane and the band it was given half the pixels with the first quick picture, and went from soft to sharp and back in
    // one stroke: his 642 of Wed 23 Dec 2026, 17:42)
    // (the print is asked first: under the Clocks, the Weave and the others that lay none the pane still has the layer of the print before)
    const byTiles = isStrands(page.print.kind) && !!(page.pane.collar && page.pane.collar.byTile);
    governor.noteMotion(t, { workloadKey, hardMotion: hardMotion && !byTiles, isFluid: fluidy() });
    scheduleGovRest();
    scheduleDrsSnap();
  }

  function noteStill(t) {
    if ((lodGov.drsTier > 0 || lodGov.lod > 0 || lodGov.jsEma > 0) && t - lodGov.lastMotionAt >= DRS_REST_MS) resetLodGov();
    if (isSoon && densityShare() < 1 && !isUnderFinger() && !goesByItself()) wholeAgain();
  }

  return { lodGov, scheduleRestRedraw, finishRestTimer, resetLodGov, noteMotion, noteOwnFrame, noteStill };
}
