// pattern-ghost.js — The ghosts of the pattern in motion: how far a frame took it, how much of that way the shutter of its painter was open
// for, and whether its marks rode sharp over it.

import { hasUnblurredPatternMarks, printEdges, resolveEffectiveGhostHz } from './ghost-model.js';
import { usesScrollLayout } from './motifs.js';

export function createPatternGhost({
  meter, getPaneBridge, getPane, getFluidInitStats, activeChart, fluidMotion, getSkipLog, activeRenderPath, getUiFlags,
  readWavesGl,
}) {
  const { fidelity, syncMon, markMetaDirty, schedulePaintLatency } = meter;

  /** The ghosts of a picture in motion: its step against what of the step its shutter had open, and against the marks that ride sharp over it. */
  function sampleGhost(f) {
    const { t, dtMs, m, print, disc, fluid, fstate, box, camMotion, stepPx, blurNow, isFluidNow, shown2Now } = f;
    if (!camMotion) return;
    const paneBridge = getPaneBridge(), pane = getPane(), fluidInitStats = getFluidInitStats();
    if ((fstate.didMove || fstate.zoomChanged) && (stepPx > 0.1 || fstate.zoomChanged)) {
      const isWavesFrame = !!(isFluidNow && fluid.isWaves?.());
      const { wStats, wBlur } = isWavesFrame ? readWavesGl(fluid) : { wStats: null, wBlur: null };
      const bInfo = (paneBridge.on && pane?.state().glInfo) ? pane.state().glInfo : (wBlur || disc.blurInfo?.());
      const flStats = (!isWavesFrame && fstate.fluidShutNow) ? fluidMotion(fluid) : null;
      // Only the renderer of this picture can vouch for its shutter.
      // The disc overlay can still report a previous non-fluid exposure.
      const flow = flStats?.flowTaps;
      const fluidTaps = isWavesFrame ? (wBlur?.effectiveTaps ?? wBlur?.blurTaps ?? wStats?.shutTaps ?? 0)
        : (flow?.effective ?? flow?.n2 ?? flStats?.shut?.taps ?? 0);
      const fluidPasses = isWavesFrame ? (wBlur?.blurPasses || 0)
        : (flow?.passes || (flow ? 2 : fluidTaps ? 1 : 0));
      const fluidJitter = isWavesFrame ? !!wBlur?.blurJitter : (flow ? !!flow.jitter : fluidTaps > 0);
      const blurActiveNow = isFluidNow
        ? (isWavesFrame ? !!(wBlur?.blurActive || wStats?.blurActive) : fluidTaps > 0) : !!blurNow;
      // Use travel in the displayed frame only if its shutter actually
      // ran. Never reuse the previous moving frame's ghost measurement.
      if (shown2Now && m?.kind === 'S' && activeChart() === 'globe' && blurActiveNow) f.exposurePx = stepPx;
      const uiSnap = getUiFlags();
      const mShown = disc.marksShown?.() || null;
      const marksVisibleNow = mShown
        ? (!mShown.off && ((mShown.cones || 0) + (mShown.lines || 0) + (mShown.segs || 0) + (mShown.glides || 0) + (mShown.ideal || 0) > 0))
        : Boolean(uiSnap?.marksOn);
      const pathForGhost = activeRenderPath(disc, print?.kind);
      // Submitted geometry can be culled or come from a cached frame.
      // On fluid prints use the current overlay painter's report.
      // Enabled marks alone don't establish that any sharp ink was drawn.
      const scrollSphere = m?.kind === 'S' && usesScrollLayout(print?.kind);
      let generatorDraw = (isFluidNow || scrollSphere) && (uiSnap?.marksOn ?? (mShown?.off === false))
        ? (fstate.generatorDraw || 'unknown') : null;
      if (scrollSphere && generatorDraw === 'sharp' && blurNow && bInfo?.marksInTex) generatorDraw = 'exposed';
      // The fluid probe sees the scene before the generator overlay. A
      // collapsed target can cover it with ink even with a perfect shutter.
      // Allow ordinary resolution changes. Flag only a stretch beyond 4×
      // in CSS pixels, and only for ink submitted on this frame.
      if (generatorDraw === 'exposed' && bInfo?.drewOverlay && bInfo.blurActive
          && bInfo.pxPerCss > 0 && bInfo.pxPerCss < 0.25) {
        fidelity.recordAnomaly('generator-undersampling', {
          t, source: print?.kind, severity: 'high', pxPerCss: bInfo.pxPerCss,
        });
      }
      // The generators' marks (cones, mirrors, axes) that ride sharp over a smeared picture are ghosts he sees (his
      // note of Wed 9 Dec 2026, 11:11), and the frame is graded as if it had no shutter. The names of the corners ride
      // sharp too, to be read, and are a few letters: they say nothing of the picture. Until Sun 13 Dec one name in
      // sight had all of it graded so: the Pebbles of *237 with Decompose on read 0.90 on every moving frame ("it
      // looks super smooth. even though the ghosting thing is going up, it's actually looking very nice", 10:11).
      const estimatedSharp = hasUnblurredPatternMarks({
        isFluid: isFluidNow,
        blurActive: blurNow,
        renderPath: pathForGhost,
        marksShown: mShown,
        marksVisible: marksVisibleNow,
        namesVisible: false,
        blurInfo: bInfo,
      });
      const unblurredGenNow = generatorDraw ? generatorDraw === 'sharp' : Boolean(estimatedSharp);
      const ghostRes = fidelity.sampleGhosting({
        stepPx, zoomPx: camMotion.zoomPx, t, dtMs,
        drawHz: resolveEffectiveGhostHz(syncMon.drawHz() || 60, dtMs), screenHz: syncMon.clockHz() || 60,
        dpr: typeof window !== 'undefined' ? (window.devicePixelRatio || 1) : 1,
        isPhone: !!fluidInitStats?.isPhone, blurActive: blurActiveNow,
        generatorDraw,
        unblurredMarks: unblurredGenNow,
        ...(unblurredGenNow ? { ghostSource: 'generators' } : {}),
        blurTaps: isFluidNow ? fluidTaps : (bInfo?.effectiveTaps ?? bInfo?.blurTaps ?? 0),
        blurPasses: isFluidNow ? fluidPasses : (bInfo?.blurPasses || 0),
        blurJitter: isFluidNow ? fluidJitter : !!bInfo?.blurJitter,
        tentTravel: flow?.tentTravel, prevTravel: flow?.prevTravel,
        // the exposure's length in steps, as the shutter that drew the frame says it (1: even over the step; 2: a
        // tent of two; ghost-model.js), and the picture's shorter side: what the eye has to follow a point across
        blurSteps: isFluidNow ? (wBlur?.blurSteps ?? flow?.coveredSteps ?? flow?.steps ?? 1) : (bInfo?.blurSteps ?? 1),
        spanPx: Math.min(box?.width > 0 ? box.width : 800, box?.height > 0 ? box.height : 600),
        edges: printEdges(print?.kind),
      });
      if (ghostRes?.counted) {
        markMetaDirty();
        schedulePaintLatency(ghostRes.ghostFrames === 1);
        getSkipLog()?.recordGhosting();
      }
    }
  }

  return { sampleGhost };
}
