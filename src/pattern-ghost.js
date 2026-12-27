// pattern-ghost.js — The ghosts of the pattern in motion: how far a frame took it, how much of that way the shutter of its painter was open
// for, and whether something rode sharp over it: its marks, the generator's that is lit over the picture (tc-over.js) among them, and at the
// end of Unfold the edges of the tiles, which the stage lays over the whole of it (gl3.js, edges).

import { GAP_SEEN_PX, hasUnblurredPatternMarks, resolveEffectiveGhostHz } from './ghost-model.js';
import { usesScrollLayout } from './print-kinds.js';
import { readWavesGl } from './waves-probe.js';

// What each painter says of the exposure it drew: whether its shutter ran, from how many pictures, in how many passes, jittered or not, and
// its length in steps (1: even over the step; 2: a tent of two; ghost-model.js). Only the renderer of this picture can vouch for its
// shutter: the disc's overlay can still report a previous exposure, that of a painter which no longer draws.
const wavesExposure = ({ wStats, wBlur }) => ({
  active: !!(wBlur?.blurActive || wStats?.blurActive), taps: wBlur?.effectiveTaps ?? wBlur?.blurTaps ?? wStats?.shutTaps ?? 0,
  passes: wBlur?.blurPasses || 0, jitter: !!wBlur?.blurJitter, steps: wBlur?.blurSteps ?? 1,
});
export function dyeExposure(motion) {
  const flow = motion?.flowTaps, taps = flow?.effective ?? flow?.n2 ?? motion?.shut?.taps ?? 0;
  return {
    active: taps > 0, taps, passes: flow?.passes || (flow ? 2 : taps ? 1 : 0), jitter: flow ? !!flow.jitter : taps > 0,
    steps: flow?.coveredSteps ?? flow?.steps ?? 1,
  };
}
const painterExposure = (bInfo, blurNow) => ({
  active: !!blurNow, taps: bInfo?.effectiveTaps ?? bInfo?.blurTaps ?? 0,
  passes: bInfo?.blurPasses || 0, jitter: !!bInfo?.blurJitter, steps: bInfo?.blurSteps ?? 1,
});

const anyMark = ({ off, cones, lines, segs, glides, ideal }) => !off && ((cones || 0) + (lines || 0) + (segs || 0) + (glides || 0) + (ideal || 0) > 0);

export function createPatternGhost({
  meter, tell, getPaneBridge, getPane, activeChart, fluidMotion, activeRenderPath, getUiFlags, getLit = () => null, getStage = () => null,
}) {
  const { fidelity, syncMon } = meter;

  /** What a frame drew of the generators, where its painter reports it ('sharp', 'exposed', 'empty', 'hidden' under a canvas of the print's, 'unknown'; else null), whether something rides sharp over the picture, and whose it is ('generators', 'edges'). */
  function marksOf(f, bInfo, exposed) {
    const { t, m, print, disc, fstate, blurNow, isFluidNow } = f;
    const uiSnap = getUiFlags(), marksShown = disc.marksShown?.() || null;
    const marksVisible = marksShown ? anyMark(marksShown) : Boolean(uiSnap?.marksOn), renderPath = activeRenderPath(disc, print.kind);
    // Submitted geometry can be culled or come from a cached frame.
    // On fluid prints use the current overlay painter's report.
    // Enabled marks alone don't establish that any sharp ink was drawn.
    const scrollSphere = m?.kind === 'S' && usesScrollLayout(print.kind);
    let drew = (isFluidNow || scrollSphere) && (uiSnap?.marksOn ?? (marksShown?.off === false)) ? (fstate.generatorDraw || 'unknown') : null;
    if (scrollSphere && drew === 'sharp' && blurNow && bInfo?.marksInTex) drew = 'exposed';
    // The fluid probe sees the scene before the generator overlay. A
    // collapsed target can cover it with ink even with a perfect shutter.
    // Allow ordinary resolution changes. Flag only a stretch beyond 4×
    // in CSS pixels, and only for ink submitted on this frame.
    if (drew === 'exposed' && bInfo?.drewOverlay && bInfo.blurActive && bInfo.pxPerCss > 0 && bInfo.pxPerCss < 0.25) {
      fidelity.recordAnomaly('generator-undersampling', { t, source: print.kind, severity: 'high', pxPerCss: bInfo.pxPerCss });
    }
    // The generators' marks (cones, mirrors, axes) that ride sharp over a smeared picture are ghosts he sees (his
    // note of Wed 9 Dec 2026, 11:11), and the frame is graded as if it had no shutter. The names of the corners say
    // nothing of the picture (they are exposed with it since Sat 26 Dec, below). Until Sun 13 Dec one name in
    // sight had all of it graded so: the Pebbles of *237 with Decompose on read 0.90 on every moving frame ("it
    // looks super smooth. even though the ghosting thing is going up, it's actually looking very nice", 10:11).
    const sharp = drew ? drew === 'sharp' : Boolean(hasUnblurredPatternMarks({
      isFluid: isFluidNow, blurActive: blurNow, renderPath, marksShown, marksVisible, namesVisible: false, blurInfo: bInfo,
    }));
    // The lit generator lies on a canvas of its own and says itself how far it went sharp. Until Wed 23 Dec 2026 nobody
    // asked it: his yellow marks of 3333 went 18 px a picture, sharp over a blurred pattern, and the line at the top said
    // 0 ghosts (17:29, "I can see clear ghosting as it's moving"). It goes less far than the picture's rim, and is graded by its own way.
    const lit = getLit(), litPx = lit && lit.sharpPx > GAP_SEEN_PX ? lit.sharpPx : 0;
    // Nor was the stage asked for the edges of the tiles, which lie over the Pattern at the end of Unfold and go as far as it does. They had no shutter, and of a minute in which he slid them by up to 800 px a picture
    // the line at the top said 0 ghosts (his note of Sat 26 Dec 2026, 13:41: "After unfolding, if I slide, the motion blur is not applied").
    const edged = getStage()?.edges?.()?.exposed === false;
    if (litPx) return { drew: 'sharp', sharp: 'generators', stepPx: sharp || edged ? null : litPx };
    // And so does what the pane lays on its own 2D canvas: the names, what is chosen, the cut to come (pane-shutter.js). Until Sat 26 Dec 2026 they all rode sharp over
    // every blur, and nobody was asked (13:41: "I thought there was a shared way of doing motion blur, or why do I keep finding new cases?").
    if (exposed && disc.laidOver?.().sharp) return { drew: 'sharp', sharp: 'generators', stepPx: null };
    return { drew: lit && lit.exposed && !sharp && drew !== 'hidden' ? 'exposed' : drew, sharp: sharp ? 'generators' : edged ? 'edges' : '', stepPx: null };
  }

  /** The ghosts of a picture in motion: its step against what of the step its shutter had open, and against what rides sharp over it. */
  function frame(f) {
    const { t, dtMs, m, disc, fluid, fstate, box, camMotion, stepPx, blurNow, isFluidNow } = f;
    // (what lies open on the stage is what the hand slides for the eye, and the stage's ghosts are counted by itself: surface-ghost.js. The Pattern stands
    // behind it, out of sight and with no shutter, and its step there was a severe ghost in nine pictures of ten)
    if (f.slid) return;
    if (!camMotion || !(fstate.zoomChanged || (fstate.didMove && stepPx > 0.1))) return;
    const waves = isFluidNow && fluid.isWaves?.() ? readWavesGl(fluid) : null;
    const bInfo = (getPaneBridge().on && getPane()?.state().glInfo) || waves?.wBlur || disc.blurInfo?.();
    const motion = !waves && fstate.fluidShutNow ? fluidMotion(fluid) : null;
    const shutter = waves ? wavesExposure(waves) : isFluidNow ? dyeExposure(motion) : painterExposure(bInfo, blurNow);
    // Use travel in the displayed frame only if its shutter actually
    // ran. Never reuse the previous moving frame's ghost measurement.
    if (f.shown2Now && m?.kind === 'S' && activeChart() === 'globe' && shutter.active) f.exposurePx = stepPx;
    f.exposedSteps = shutter.active ? shutter.steps : 0;
    const marks = marksOf(f, bInfo, shutter.active);
    tell.ghost({ stepPx: marks.stepPx ?? stepPx, zoomPx: camMotion.zoomPx, t, dtMs, drawHz: resolveEffectiveGhostHz(syncMon.drawHz() || 60, dtMs) }, {
      blurActive: shutter.active, generatorDraw: marks.drew, unblurredMarks: !!marks.sharp, ...(marks.sharp ? { ghostSource: marks.sharp } : {}),
      blurTaps: shutter.taps, blurPasses: shutter.passes, blurJitter: shutter.jitter,
      tentTravel: motion?.flowTaps?.tentTravel, prevTravel: motion?.flowTaps?.prevTravel, blurSteps: shutter.steps,
      strayLight: motion?.flowTaps?.stray,
      // (the picture's shorter side: what the eye has to follow a point across)
      spanPx: Math.min(box?.width > 0 ? box.width : 800, box?.height > 0 ? box.height : 600),
    });
  }

  return { frame };
}
