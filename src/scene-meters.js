// scene-meters.js — The meters that follow the scene as it moves (the Jets, the ring's join, the sphere's pole, a pan that drifts, a turn
// that a hand let go, the seams of Unfold): which of them look at a frame, what each is handed, and their replay.

import { createPanDrift } from './pan-drift.js';
import { createReleaseTurnMeter } from './release-turn-meter.js';
import { createRingWrapMeter } from './ring-wrap-meter.js';
import { createRiemannPoleMeter } from './riemann-pole-meter.js';
import { createUnfoldSeamMeter } from './unfold-seam-meter.js';
import { createJetMotion } from './jet-motion.js';
import { createTcDiscrepancy } from './tc-discrepancy.js';
import { isWoven } from './print-kinds.js';
import { partOf } from './fidelity.js';

export function createSceneMeters({
  meter, c2El, isShown3, isDark, activeChart, paintMode, isPageHiddenNow, getSkipLog, getViewportWatch,
}) {
  const { fidelity, setTcDiscrepancy, looker, scheduleFidelityReadback } = meter;

  const panDrift = createPanDrift({ emit: (kind, evidence) => fidelity.recordAnomaly(kind, evidence) });
  const releaseTurn = createReleaseTurnMeter();
  const ringWrap = createRingWrapMeter();
  const riemannPole = createRiemannPoleMeter();
  const unfoldSeams = createUnfoldSeamMeter();
  const jetMotion = createJetMotion({ tc: createTcDiscrepancy({ onReading: setTcDiscrepancy }),
    emit: (kind, evidence) => fidelity.recordAnomaly(kind, { ...evidence, cooldownMs: 0 }) });
  /** The page's own, whose findings go to its episodes. */
  const own = { panDrift, jetMotion, releaseTurn, ringWrap, unfoldSeams, riemannPole };
  // Replays pause uploads. Keep measuring locally without mixing replay
  // observations into either the live anomaly stream or the next run.
  let replay = null;

  const isLogging = () => { const log = getSkipLog(); return !!log && !log.isPaused(); };
  /** Those that look at the page now: a replay's, or the page's own while an episode is kept (null: none). */
  const looking = () => replay || (isLogging() ? own : null);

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
    const run = { panDrift: pan, jetMotion: jets, ringWrap: ring, unfoldSeams: seams, riemannPole: pole };
    replay = run;
    function detach() {
      if (replay === run) replay = null;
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

  /** staged: the picture is one that the Surface's stage has just drawn (unfoldview.js, sawStage). At the end its lines stand over the Pattern, and the figure itself is not in sight: they are looked at all the same. */
  function inspectUnfoldSeams(frame) {
    if ((isShown3() || frame.staged) && !isPageHiddenNow()) looking()?.unfoldSeams.frame(frame);
  }

  /** The page falls asleep or wakes: what the meters compare broke off. */
  function rest() {
    jetMotion.interrupt();
    jetMotion.tc.interrupt();
    ringWrap.frame(null);
  }

  /**
   * A turn that a hand let go: a frame that a plain pan drew is looked at, any other ends it. On what Unfold has laid open the hand is the
   * Pattern's own, and is looked at in the picture that is in sight: the disc is told where that lies while it is asked (disc.js, seenAs).
   */
  function watchRelease(f) {
    const { t, m, disc, stage, slid, fstate } = f;
    if (!(isLogging() && (f.shown2Now || slid) && f.activeDraw && fstate.didMove &&
        !fstate.zoomChanged && !f.slidingNow && !f.glide && !f.playCtrl.getPlay())) { releaseTurn.idle(t); return; }
    const look = (chart, box) => releaseTurn.frame(t, disc.panPhase?.(), m, disc, chart, box, f.fidSnap, slid?.throughEye);
    const seen = slid ? stage.sheetSeen?.() : null;
    if (seen) disc.seenAs({ ...seen, zoom: f.patZoom }, () => look('open', seen)); else look(activeChart(), f.box);
  }

  let pausedDyeWrites = null;
  // The flow meter stops on pause. A moving camera can still erase the
  // frozen picture by repeatedly filtering its fine dye into a new grid.
  function watchPausedDye({ print, fm, fstate, pausedNow }) {
    const held = fm?.childActive && pausedNow && (fstate.didMove || fstate.zoomChanged);
    if (held && pausedDyeWrites !== null && fm.dyeReprojections > pausedDyeWrites) {
      fidelity.recordAnomaly('paused-dye-reprojection', { source: print.kind, cooldownMs: 2000 });
    }
    pausedDyeWrites = held ? fm.dyeReprojections ?? null : null;
  }

  // What aim() found for the frame's sample(): the Jets' meter while they run, the ring's while its join is in sight, and the dye of Time + Color.
  let jets = null, join = null, tcDye = null;
  /** Which of the meters look at the picture in this frame; the others are told that it broke off. The pole is looked at once here: any print has one. */
  function aim(f) {
    const { t, m, print, disc, fluid, fstate, dyeNow } = f;
    watchPausedDye(f);
    const now = looking(), chart = now && m?.kind === 'E' && disc.euclidChart;
    if (chart === 'riemann' && f.shown2Now && print.kind !== 'draw' && (fstate.drewPattern2 || fstate.drewNonFluid2) && !isPageHiddenNow()) {
      now.riemannPole.frame({ t, geom: disc.euclidGeom, canvas: c2El,
        fluid: f.isFluidNow, own: f.ownNow ? fluid.getOwnGL().canvas : undefined, looker,
        limited: isWoven(print.kind) && disc.renderPath?.() === '2d' });
    }
    join = chart === 'ring' && dyeNow && !isPageHiddenNow() ? now.ringWrap : null;
    if (!join) (replay || own).ringWrap.frame(null);
    jets = now && dyeNow && fstate.fluidRunning && !f.printPaused ? now.jetMotion : null;
    if (!jets) now?.jetMotion.interrupt();
    tcDye = jets && fluid.isJetsOn?.() && fluid.getTcDye?.();
    if (!tcDye) (now || own).jetMotion.tc.interrupt();
  }

  /** Nothing but the flow moves the scene's picture: no hand, no turn, no zoom, no shutter, and it is as large as in the frame before. */
  function isSteady(f) {
    const { fm, fstate } = f;
    return jets && f.sceneTex && fm?.wPx > 0 && fm?.hPx > 0 && f.camMotion &&
      !fstate.didMove && !f.slidingNow && !f.fidZoomingNow && !fstate.restSnap &&
      // A scratch FBO can be allocated every few frames with identical scene dimensions.
      !fstate.fluidShutNow && !f.blurNow && !f.dimensionsChanged && !f.hadQualityTransition &&
      !f.holdingNow && !f.glide && !f.disc.moving() && !f.wheelActiveNow && f.stepPxCombined < 0.01;
  }

  /** The scene's picture, for the meters that aim() chose. */
  function sample(f) {
    const steady = isSteady(f);
    if (jets) sampleJets(f, steady);
    if (join) sampleJoin(f, steady);
  }

  /** The Jets' own motion and their Time + Color, looked at while they run (jet-motion.js, tc-discrepancy.js). */
  function sampleJets(f, steady) {
    const { t, m, fluid, disc, fstate, box, discMask, fm, sceneTex } = f;
    const fixed = steady && !paintMode();
    const solver = m.kind === 'S' ? 'sphere' : m.kind === 'H' ? 'hyperbolic' : 'flat';
    const dye = jets.frame(t, solver, fixed, box?.width, box?.height,
      !!fm?.childActive && fm.childBlend > 0, f.stepClock);
    if (dye && fidelity.sampleDye(sceneTex, fm.wPx, fm.hPx, { ...dye, mask: discMask })) scheduleFidelityReadback();
    const moving = !!(fstate.didMove || f.slidingNow || f.fidZoomingNow || disc.moving() || f.wheelActiveNow || f.stepPxCombined >= 0.01);
    const ground = f.shown2Now && f.isHyperbolicDisc && discMask?.[2] === 1 &&
      Math.max(discMask[0], discMask[1]) >= 0.36 && (partOf(discMask)?.seen ?? 1) === 1 && !f.dimensionsChanged && !f.hadQualityTransition &&
      fluid.isJetsOn?.() && fluid.getJetsLook?.() === 'glow' && isDark() && !paintMode() &&
      (moving ? 'moving' : fixed ? 'still' : null);
    const picture = jets.picture(t, fixed, sceneTex && fm.wPx, sceneTex && fm.hPx, f.patZoom >= 1.25, ground);
    if (picture && fidelity.sampleDye(sceneTex, fm.wPx, fm.hPx, { ...picture, mask: discMask })) scheduleFidelityReadback(picture.index === 8);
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
  function sampleJoin(f, steady) {
    const { m, fluid, disc, box, fm } = f;
    // Time + Color and the seam share the two sparse readback slots.
    // Never wait for a slot or sample an old bloom texture.
    // Fluid starts in Draw mode. Only an actual brush stroke
    // contaminates the comparison across the join.
    const inspect = !!(steady && f.fstate.drewPattern2 && !fluid.hasActiveBrush?.());
    const strip = join.frame({ t: f.t, domain: fluid.getDomain?.(), geom: disc.euclidGeom,
      view: m.st?.view, width: box?.width, height: box?.height, zoom: f.patZoom, inspect });
    if (inspect && strip && fidelity.sampleDye(f.sceneTex, fm.wPx, fm.hPx, strip)) scheduleFidelityReadback(true);
  }

  return {
    own, beginMotionReplay, isReplaying: () => !!replay, getPanDrift: () => looking()?.panDrift || null, inspectUnfoldSeams,
    rest, watchRelease, aim, sample,
  };
}
