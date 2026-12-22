// scene-sample.js — The flow's own picture, read frame against frame: on which frames it is read, and the rhythm of the solver's steps in it.

import { CADENCE_BURST_LEN } from './fidelity.js';

export function createSceneSample({ meter, paintMode, isMobileFidelityDevice }) {
  const { fidelity, scheduleFidelityReadback } = meter;

  /** The rhythm of the flow's pictures: how many steps of the solver each frame shows. */
  function sampleCadence(f) {
    const { t, dtMs, print, disc, fstate, camMotion, activeDraw, slidingNow, fidZoomingNow, wheelActiveNow, fm, stepClock, pausedNow } = f;
    if (activeDraw && !pausedNow && fstate.fluidRunning && stepClock) {
      const movingCad = Boolean(
        fstate.didMove || slidingNow || fidZoomingNow || disc.moving() || wheelActiveNow
        || fstate.zoomChanged || (camMotion && (Math.abs(camMotion.zoomRatio - 1) > 1e-3 || camMotion.speedPx >= 0.15))
      );
      fidelity.samplePictureCadence({
        t,
        dtMs,
        steps: stepClock.steps,
        childSteps: stepClock.childSteps,
        childActive: Boolean(fm?.childActive),
        childBlend: Number.isFinite(fm?.childBlend) ? fm.childBlend : 0,
        moving: movingCad,
        zooming: fidZoomingNow,
        speedPx: camMotion ? camMotion.speedPx : 0,
        paused: false,
        running: true,
        source: fm?.source || print?.kind || '',
      });
    }
  }

  let cadenceBurstPos = -1, lastCadenceBurstAt = -1e9, hasSceneBaseline = false;
  let lastIdleFidelitySampleAt = 0, skippedIdleFidelity = false;
  /** A frame that shows no scene, or one of another size, ends the burst, and what the next one would be compared with. */
  function restScene(f) {
    const { activeDraw, dyeNow, dimensionsChanged } = f;
    if (!dyeNow || !activeDraw || dimensionsChanged) {
      cadenceBurstPos = -1;
      if (!dyeNow || dimensionsChanged) hasSceneBaseline = false;
    }
  }

  /** The scene's picture is read, frame against frame (fidelity.js, sampleFrame): on every frame of a desk's machine; on a phone or a tablet while something moves, and now and then. */
  function sampleScene(f) {
    const { ctx, t, dtMs, print, disc, playCtrl, fstate, lodGov, glide, box, blurNow, camMotion, activeDraw, isHyperbolicDisc, isUhPlane, slidingNow, fidZoomingNow, dimensionsChanged, fm, stepClock, hadQualityTransition, sceneTex, pausedNow } = f;
    if (sceneTex && fm?.wPx > 0 && fm?.hPx > 0 && camMotion) {
      const curW = box?.width > 0 ? box.width : fm.wPx, curH = box?.height > 0 ? box.height : fm.hPx;
      const zoomRatio = camMotion.zoomRatio;
      const velFallbackPx = lodGov ? lodGov.velEma * 400 * (ctx.dtSec || 1 / 60) : 0;
      const activeFidCapture = Boolean(
        playCtrl.getPlay()?.kind === 'go' || paintMode() || fstate.didMove || fstate.zoomChanged
        || Math.abs(zoomRatio - 1) > 1e-3 || slidingNow || hadQualityTransition || fstate.restSnap
        || disc.moving() || disc.holding() || glide
      );
      const mobileFid = isMobileFidelityDevice();
      const cadenceEligible = activeDraw && !pausedNow && fstate.fluidRunning && !hadQualityTransition && !dimensionsChanged;
      if (cadenceEligible && lastCadenceBurstAt < -1e8) lastCadenceBurstAt = t;
      if (!cadenceEligible) cadenceBurstPos = -1;
      const cadenceInProgress = cadenceEligible && cadenceBurstPos >= 0 && cadenceBurstPos < CADENCE_BURST_LEN;
      const cadenceWantsStart = cadenceEligible && cadenceBurstPos < 0 && (t - lastCadenceBurstAt >= 1000);
      if (!mobileFid || activeFidCapture || cadenceInProgress || cadenceWantsStart || (t - lastIdleFidelitySampleAt >= 1200)) {
        lastIdleFidelitySampleAt = t;
        const skipCompare = (skippedIdleFidelity || !hasSceneBaseline) && !hadQualityTransition;
        skippedIdleFidelity = false;
        hasSceneBaseline = true;
        let cadenceSlot;
        if (cadenceInProgress && !skipCompare) {
          cadenceSlot = cadenceBurstPos++;
          if (cadenceBurstPos >= CADENCE_BURST_LEN) {
            cadenceBurstPos = -1;
            lastCadenceBurstAt = t;
          }
        } else if (cadenceWantsStart) {
          if (!skipCompare) {
            cadenceSlot = 0;
            cadenceBurstPos = 1;
            lastCadenceBurstAt = t;
          } else {
            cadenceBurstPos = 0;
            lastCadenceBurstAt = t;
          }
        }
        const cadenceDone = cadenceSlot === CADENCE_BURST_LEN - 1;
        const hasValidSpatial = fidelity.hasValidSpatial();
        const kickIdx = fidelity.pboKicks();
        fidelity.sampleFrame(sceneTex, fm.wPx, fm.hPx, {
          shiftUv: camMotion.shiftUv, rotRad: camMotion.rotRad, aspect: curW / Math.max(1, curH),
          discMask: camMotion.discMask, isHyperbolicDisc, isUhPlane,
          speedPx: Math.max(camMotion.speedPx, fstate.fluidRunning ? Math.max(4, velFallbackPx) : 0),
          flowPx: camMotion.flowPx, zoomRatio, warpZoom: camMotion.warpZoom,
          moving: !!(fstate.didMove || slidingNow || fstate.fluidRunning || Math.abs(zoomRatio - 1) > 1e-3 || camMotion.flowPx > 0.25),
          paused: pausedNow,
          zooming: fidZoomingNow, sliding: slidingNow, shuttering: !!(fstate.fluidShutNow || blurNow),
          dtMs, deferReadback: true,
          deferKick: !!(mobileFid && !activeFidCapture && !hadQualityTransition),
          flushPbo: hadQualityTransition || !(mobileFid && activeFidCapture),
          flushReadback: hadQualityTransition,
          skipStats: Boolean(!pausedNow && mobileFid && activeFidCapture && !hadQualityTransition && hasValidSpatial && ((kickIdx % 3) !== 0)),
          maxBatchFrames: hadQualityTransition ? 1 : (pausedNow ? (mobileFid ? 6 : 4) : (mobileFid ? (activeFidCapture ? 24 : 16) : 8)), skipCompare,
          ...(cadenceSlot !== undefined ? {
            cadenceSlot,
            cadenceFlush: cadenceDone && !(mobileFid && activeFidCapture),
            childActive: Boolean(fm.childActive),
            childBlend: Number.isFinite(fm.childBlend) ? fm.childBlend : 0,
            steps: stepClock ? stepClock.steps : undefined,
            childSteps: stepClock ? stepClock.childSteps : undefined,
            source: fm.source || print?.kind || '',
          } : {}),
        });
        if (fidelity.hasPendingReadback()) scheduleFidelityReadback(hadQualityTransition || cadenceDone);
      } else skippedIdleFidelity = true;
    } else {
      cadenceBurstPos = -1;
      if (!sceneTex) hasSceneBaseline = false;
    }
  }

  return { sampleCadence, restScene, sampleScene };
}
