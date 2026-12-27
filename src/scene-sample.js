// scene-sample.js — The flow's own picture, read frame against frame: on which frames it is read, and the rhythm of the solver's steps in it.

import { CADENCE_BURST_LEN } from './fidelity.js';
import { dyeExposure } from './pattern-ghost.js';

const childBlendOf = (fm) => (Number.isFinite(fm?.childBlend) ? fm.childBlend : 0);

export function createSceneSample({ meter, paintMode, isMobileFidelityDevice, fluidMotion }) {
  const { fidelity, scheduleFidelityReadback } = meter;

  /** The rhythm of the flow's pictures: how many steps of the solver each frame shows. */
  function cadence(f) {
    const { print, fstate, camMotion, fm, stepClock } = f;
    if (!f.activeDraw || f.pausedNow || !fstate.fluidRunning || !stepClock) return;
    fidelity.samplePictureCadence({
      t: f.t, dtMs: f.dtMs, steps: stepClock.steps, childSteps: stepClock.childSteps,
      childActive: Boolean(fm?.childActive), childBlend: childBlendOf(fm),
      moving: Boolean(fstate.didMove || f.slidingNow || f.fidZoomingNow || f.disc.moving() || f.wheelActiveNow || camMotion?.speedPx >= 0.15),
      zooming: f.fidZoomingNow, speedPx: camMotion ? camMotion.speedPx : 0, paused: false, running: true,
      source: fm?.source || print.kind,
    });
  }

  // Whether the last frame can be compared with, when one was last read, and whether one was left out since.
  let hasBaseline = false, lastReadAt = 0, leftOut = false;
  // Once a second a burst of CADENCE_BURST_LEN frames is read one after another, for the rhythm of what they show: the next one's place in it (-1: no burst).
  let burstPos = -1, lastBurstAt = -1e9;

  /** A frame that shows no scene, or one of another size, ends the burst, and what the next one would be compared with. */
  function rest({ activeDraw, dyeNow, dimensionsChanged }) {
    if (dyeNow && activeDraw && !dimensionsChanged) return;
    burstPos = -1;
    if (!dyeNow || dimensionsChanged) hasBaseline = false;
  }

  /** The place in the burst of a frame that is read (undefined: it is in none). A burst whose first frame has nothing to be compared with begins a frame later. */
  function takeBurstSlot(t, startsBurst, skipCompare) {
    if (startsBurst) { lastBurstAt = t; burstPos = 0; }
    if (burstPos < 0 || skipCompare) return undefined;
    const slot = burstPos++;
    if (burstPos >= CADENCE_BURST_LEN) { burstPos = -1; lastBurstAt = t; }
    return slot;
  }

  /** The scene's picture is read, frame against frame (fidelity.js, sampleFrame): on every frame of a desk's machine; on a phone or a tablet while something moves, and now and then. */
  function frame(f) {
    const { t, disc, fstate, box, camMotion, fm, stepClock, sceneTex, slidingNow, pausedNow, hadQualityTransition } = f;
    if (!sceneTex || !(fm?.wPx > 0 && fm.hPx > 0) || !camMotion) {
      burstPos = -1;
      if (!sceneTex) hasBaseline = false;
      return;
    }
    const curW = box?.width > 0 ? box.width : fm.wPx, curH = box?.height > 0 ? box.height : fm.hPx, { zoomRatio, flowPx } = camMotion;
    const busy = !!(f.playCtrl.getPlay()?.kind === 'go' || paintMode() || fstate.didMove || f.zoomActiveGlobal || slidingNow
      || hadQualityTransition || fstate.restSnap || disc.moving() || disc.holding() || f.glide);
    const mobile = isMobileFidelityDevice();
    const inRhythm = f.activeDraw && !pausedNow && fstate.fluidRunning && !hadQualityTransition && !f.dimensionsChanged;
    if (!inRhythm) burstPos = -1;
    else if (lastBurstAt < -1e8) lastBurstAt = t;
    const startsBurst = inRhythm && burstPos < 0 && t - lastBurstAt >= 1000;
    if (mobile && !busy && burstPos < 0 && !startsBurst && !(t - lastReadAt >= 1200)) { leftOut = true; return; }
    lastReadAt = t;
    // (one that comes after others that were not read has nothing beside it, whatever the page changes in it: at rest a phone reads twelve a second, and its quality changing then was a pop in five of six)
    const skipCompare = leftOut || (!hasBaseline && !hadQualityTransition);
    leftOut = false; hasBaseline = true;
    const cadenceSlot = takeBurstSlot(t, startsBurst, skipCompare), cadenceDone = cadenceSlot === CADENCE_BURST_LEN - 1;
    // (a phone or a tablet under a hand is read as seldom as can be)
    const sparing = mobile && busy && !hadQualityTransition, hasStats = fidelity.hasValidSpatial(), kick = fidelity.pboKicks();
    fidelity.sampleFrame(sceneTex, fm.wPx, fm.hPx, {
      shiftUv: camMotion.ownShiftUv ?? camMotion.shiftUv, rotRad: camMotion.rotRad, wentUv: camMotion.wentUv, aspect: curW / Math.max(1, curH),
      discMask: camMotion.discMask, isHyperbolicDisc: f.isHyperbolicDisc, isUhPlane: f.isUhPlane, isDeep: f.isDeep, evenSides: f.evenSides, magnified: f.patZoom || 1,
      speedPx: Math.max(camMotion.speedPx, fstate.fluidRunning ? Math.max(4, f.lodGov.velEma * 400 * f.dtSec) : 0),
      wayPx: camMotion.speedPx, flowPx, zoomRatio, warpZoom: camMotion.warpZoom,
      moving: !!(fstate.didMove || slidingNow || fstate.fluidRunning || Math.abs(zoomRatio - 1) > 1e-3 || flowPx > 0.25),
      paused: pausedNow, zooming: f.fidZoomingNow, sliding: slidingNow, shuttering: !!(fstate.fluidShutNow || f.blurNow),
      // (how many of its steps its shutter was open for: by half of that it stands behind its camera. And how much ink the pencil has laid)
      exposed: fstate.fluidShutNow ? dyeExposure(fluidMotion(f.fluid)).steps : 0, inkLaid: f.fluid?.inkLaid?.() ?? 0,
      dtMs: f.dtMs, deferReadback: true, deferKick: mobile && !busy, flushPbo: !sparing, flushReadback: hadQualityTransition,
      // (a computer looks at each picture, as at those that a hand moves of the other prints: meter-probes.js)
      lookEach: !mobile, skipStats: sparing && !pausedNow && hasStats && kick % 3 !== 0,
      maxBatchFrames: hadQualityTransition ? 1 : pausedNow ? (mobile ? 6 : 4) : mobile ? (busy ? 24 : 16) : 8, skipCompare,
      ...(cadenceSlot !== undefined ? {
        cadenceSlot, cadenceFlush: cadenceDone && !(mobile && busy),
        childActive: Boolean(fm.childActive), childBlend: childBlendOf(fm),
        steps: stepClock ? stepClock.steps : undefined, childSteps: stepClock ? stepClock.childSteps : undefined,
        source: fm.source || f.print.kind,
      } : {}),
    });
    if (fidelity.hasPendingReadback()) scheduleFidelityReadback(hadQualityTransition || cadenceDone);
  }

  return { cadence, rest, frame };
}
