// page-fluid-step.js — the painted fluid takes its step of a frame and draws itself: the Fluid, the Jets, and in their
// seat the Waves and the Ripples, where they are the print, or the fluid painted over another print. It is told how the
// camera went in the frame, and what the hand and Play are doing.

import { perf } from './perf.js';

const NOOP_GPU = () => {};

export function createPageFluidStep({
  page, disc, fluid, playCtrl, camAcc, fstate, fluidy, shown2, getActiveTouchPtrs, pageFidelity,
}) {
  // (what a print with a renderer of its own takes of a frame has its own name: the engine tells of its frame itself)
  const spanWaves = perf.registerStage('waves.render'), spanFields = perf.registerStage('fields.render');
  const spanOfOwn = () => (fluid.isFields?.() ? spanFields : fluid.isWaves?.() ? spanWaves : null);
  // (is the hand painting: the fluid that is the print asks first whether it still is)
  const paintingFluid = () => !!(fluidy() && fluid.isPainting && fluid.isPainting());
  const paintingOverlay = () => !!(fluid.isPainting && fluid.isPainting());

  function stepOptsOf(isPainting) {
    const glide = page.hand.glide;
    const lastGestureTouch = page.hand.lastGestureTouch, activeTouchPtrs = getActiveTouchPtrs();
    const playingNow = !!(playCtrl.getPlay() && playCtrl.getPlay().kind === 'go');
    const paintingNow = isPainting();
    const movingTouchNow = !!(lastGestureTouch && !playingNow && !paintingNow && (activeTouchPtrs.size > 0 || disc.moving() || glide));
    const swipingNow = !!(disc.moving() && !playingNow && !paintingNow && !glide);
    return {
      deltaH: camAcc.frame.H,
      deltaE: camAcc.frame.E,
      ...(fstate.zoomChanged && { zoomLogDelta: fstate.zoomLogDelta, zoomDx: camAcc.frame.zoomDx, zoomDy: camAcc.frame.zoomDy }),
      prevView: camAcc.frame.prevSphereView,
      prevPeircePan: camAcc.frame.prevPeircePan,
      movingTouch: movingTouchNow,
      swiping: swipingNow,
      holding: !!disc.holding(),
      pinched: !!disc.pinched(),
      playing: playingNow,
      painting: paintingNow,
    };
  }

  function noteStepped() {
    fstate.drewPattern2 = true;
    fstate.fluidShutNow = fluid.wasShut();
    if (!pageFidelity.getLastGlRendererSeen()) pageFidelity.syncLateGlDevice();
  }

  function stepFluid(ctx) {
    if (!page.view.m) return;
    fstate.fluidShutNow = false;
    fstate.generatorDraw = null;
    fstate.generatorLine = null;
    if (fluidy() && fluid.hasDomain() && fluid.isActive() && shown2()) {
      const stepOpts = stepOptsOf(paintingFluid), span = spanOfOwn();
      if (span !== null) {
        perf.startSpan(span);
        try {
          fluid.stepAndRender(ctx.dtSec, ctx.pace, stepOpts);
        } finally {
          perf.endSpan(span, NOOP_GPU);
        }
      } else {
        fluid.stepAndRender(ctx.dtSec, ctx.pace, stepOpts);
      }
      if (!fluid.isAwaited?.()) noteStepped();
    } else if (fluid.isOverlayActive?.() && shown2()) {
      const stepOpts = stepOptsOf(paintingOverlay);
      fluid.stepAndRender(ctx.dtSec, ctx.pace, stepOpts);
      noteStepped();
    }
  }

  return { stepFluid };
}
