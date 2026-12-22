// scene-meters.js — The meters that follow the scene as it moves (the Jets, the ring's join, the sphere's pole, a pan that drifts, a turn
// that a hand let go, the seams of Unfold): which of them look at a frame, what each is handed, and their replay.

import { createPanDrift } from './pan-drift.js';
import { createReleaseTurnMeter } from './release-turn-meter.js';
import { createRingWrapMeter } from './ring-wrap-meter.js';
import { createRiemannPoleMeter } from './riemann-pole-meter.js';
import { createUnfoldSeamMeter } from './unfold-seam-meter.js';
import { createJetMotion } from './jet-motion.js';
import { createTcDiscrepancy } from './tc-discrepancy.js';

export function createSceneMeters({
  meter, isShown3, c2El, isDark, paintMode, getSkipLog, getViewportWatch, isPageHiddenNow,
}) {
  const { fidelity, setTcDiscrepancy, looker, scheduleFidelityReadback } = meter;

  const panDrift = createPanDrift({ emit: (kind, evidence) => fidelity.recordAnomaly(kind, evidence) });
  const releaseTurn = createReleaseTurnMeter();
  const ringWrap = createRingWrapMeter();
  const riemannPole = createRiemannPoleMeter();
  let pausedDyeWrites = null;
  const unfoldSeams = createUnfoldSeamMeter();
  function inspectUnfoldSeams(frame) {
    if (!isShown3() || isPageHiddenNow()) return;
    if (replayMotion) replayMotion.seams.frame(frame);
    else if (getSkipLog() && !getSkipLog().isPaused()) unfoldSeams.frame(frame);
  }
  const jetMotion = createJetMotion({ tc: createTcDiscrepancy({ onReading: setTcDiscrepancy }),
    emit: (kind, evidence) => fidelity.recordAnomaly(kind, { ...evidence, cooldownMs: 0 }) });
  // Replays pause uploads. Keep measuring locally without mixing replay
  // observations into either the live anomaly stream or the next run.
  let replayMotion = null;
  function beginMotionReplay() {
    if (!getSkipLog()?.isPaused()) return null;
    // A steady layout can predate the replay's meter reset. Ask for fresh
    // evidence within this run, outside the draw loop.
    getViewportWatch()?.beginReplay();
    jetMotion.tc.interrupt();
    jetMotion.reset();
    const alerts = [];
    const pan = createPanDrift({ emit: () => true });
    const jets = createJetMotion({ tc: createTcDiscrepancy(), emit: kind => alerts.push(kind) });
    const ring = createRingWrapMeter();
    const seams = createUnfoldSeamMeter();
    const pole = createRiemannPoleMeter();
    replayMotion = { pan, jets, ring, seams, pole };
    function detach() {
      if (replayMotion?.jets === jets) replayMotion = null;
    }
    return {
      detach,
      snapshot() {
        const infinity = pole.snapshot();
        const drift = pan.snapshot(), motion = jets.snapshot(), wrap = ring.snapshot(), outlines = seams.snapshot();
        return {
          ...(drift && { panDrift: drift }),
          ...(wrap && { ringWrap: wrap }),
          ...(infinity && { riemannPole: infinity }),
          ...(outlines && { unfoldSeams: outlines }),
          ...(motion && { jetMotion: motion }),
          ...(motion?.picturePairs > 0 && { sceneAlerts: alerts.slice() }),
        };
      },
      close() {
        detach();
        jets.reset(); // Ignore readbacks still pending after settling.
        ring.reset();
        pole.reset();
        seams.reset();
      },
    };
  }
  const isReplaying = () => !!replayMotion;
  const getPanDrift = () => replayMotion?.pan || (getSkipLog() && !getSkipLog().isPaused() ? panDrift : null);

  /** Which of the scene's meters look at the picture in this frame; the others are told that it broke off. */
  function aimSceneMeters(f) {
    const { t, m, print, disc, fluid, fstate, isFluidNow, shown2Now, isWavesNow, dyeNow, fm, printPaused, pausedNow } = f;
    // The flow meter stops on pause. A moving camera can still erase the
    // frozen picture by repeatedly filtering its fine dye into a new grid.
    const held = fm?.childActive && pausedNow && (fstate.didMove || fstate.zoomChanged);
    if (held && pausedDyeWrites !== null && fm.dyeReprojections > pausedDyeWrites) {
      fidelity.recordAnomaly('paused-dye-reprojection', { source: print?.kind, cooldownMs: 2000 });
    }
    pausedDyeWrites = held ? fm.dyeReprojections ?? null : null;
    const jets = replayMotion?.jets || (getSkipLog() && !getSkipLog().isPaused() ? jetMotion : null);
    const trackJets = jets && dyeNow && fstate.fluidRunning && !printPaused;
    if (jets && shown2Now && m?.kind === 'E' && disc.euclidChart === 'riemann' &&
        print?.kind !== 'draw' && (fstate.drewPattern2 || fstate.drewNonFluid2) && !isPageHiddenNow()) {
      (replayMotion?.pole || riemannPole).frame({ t, geom: disc.euclidGeom, canvas: c2El,
        fluid: isFluidNow, waves: isWavesNow, looker,
        limited: (print?.kind === 'weave' || print?.kind === 'kagome') && disc.renderPath?.() === '2d' });
    }
    const ring = replayMotion?.ring || ringWrap;
    const watchJoin = jets && dyeNow && m?.kind === 'E' &&
      disc.euclidChart === 'ring' && !isPageHiddenNow();
    if (!watchJoin) ring.frame(null);
    if (!trackJets) jets?.interrupt();
    const tcDye = trackJets && fluid.isJetsOn?.() && fluid.getTcDye?.();
    if (!tcDye) (jets || jetMotion).tc.interrupt();
    f.jets = jets; f.trackJets = trackJets; f.watchJoin = watchJoin; f.tcDye = tcDye;
  }

  /** The Jets' own motion and their Time + Color, looked at while they run (jet-motion.js, tc-discrepancy.js). */
  function sampleJets(f) {
    const { t, m, fluid, disc, fstate, box, patZoom, discMask, isHyperbolicDisc, shown2Now, slidingNow, fidZoomingNow, wheelActiveNow, stepPxCombined, dimensionsChanged, fm, stepClock, jets, trackJets, tcDye, hadQualityTransition, sceneTex, steady } = f;
    if (!trackJets) return;
    const fixed = steady && !paintMode();
    const solver = m.kind === 'S' ? 'sphere' : m.kind === 'H' ? 'hyperbolic' : 'flat';
    const sample = jets.frame(t, solver, fixed, box?.width, box?.height,
      !!fm?.childActive && fm.childBlend > 0, stepClock);
    if (sample && fidelity.sampleDye(sceneTex, fm.wPx, fm.hPx, sample)) scheduleFidelityReadback();
    const moving = !!(fstate.didMove || slidingNow || fidZoomingNow || disc.moving() || wheelActiveNow || stepPxCombined >= 0.01);
    const ground = shown2Now && isHyperbolicDisc && discMask?.[2] === 1 &&
      Math.max(discMask[0], discMask[1]) >= 0.36 && !dimensionsChanged && !hadQualityTransition &&
      fluid.isJetsOn?.() && fluid.getJetsLook?.() === 'glow' && isDark() && !paintMode() &&
      (moving ? 'moving' : fixed ? 'still' : null);
    const picture = jets.picture(t, fixed, sceneTex && fm.wPx, sceneTex && fm.hPx, patZoom >= 1.25, ground);
    if (picture && fidelity.sampleDye(sceneTex, fm.wPx, fm.hPx, picture)) scheduleFidelityReadback(picture.index === 8);
    if (tcDye && fm?.wPx > 0 && fm?.hPx > 0) {
      const ink = jets.tc.request(t, tcDye, moving);
      if (ink) {
        fidelity.sampleDye(tcDye.tex, fm.wPx, fm.hPx, ink);
        // Mobile idle polls are one second apart. Both shared slots
        // can be full by the next look. Allow one deferred, nonblocking
        // poll per scheduled look even when the queue refused this one.
        scheduleFidelityReadback(true);
      }
    }
  }

  /** The join of the ring, where the strip closes on itself (ring-wrap-meter.js). */
  function sampleJoin(f) {
    const { t, m, fluid, disc, fstate, box, patZoom, fm, watchJoin, sceneTex, steady } = f;
    if (!watchJoin) return;
    const ring = replayMotion?.ring || ringWrap;
    // Time + Color and the seam share the two sparse readback slots.
    // Never wait for a slot or sample an old bloom texture.
    // Fluid starts in Draw mode. Only an actual brush stroke
    // contaminates the comparison across the join.
    const inspect = !!(steady && fstate.drewPattern2 && !fluid.hasActiveBrush?.());
    const request = ring.frame({ t, domain: fluid.getDomain?.(), geom: disc.euclidGeom,
      view: m.st?.view, width: box?.width, height: box?.height, zoom: patZoom, inspect });
    if (inspect && request && fidelity.sampleDye(sceneTex, fm.wPx, fm.hPx, request)) {
      scheduleFidelityReadback(true);
    }
  }

  return {
    panDrift, releaseTurn, ringWrap, riemannPole, unfoldSeams, inspectUnfoldSeams, jetMotion, beginMotionReplay, isReplaying,
    getPanDrift, aimSceneMeters, sampleJets, sampleJoin,
  };
}
