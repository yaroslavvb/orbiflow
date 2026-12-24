// page-fluid-step.js — the painted fluid takes its step of a frame and draws itself: the Fluid, the Jets and the Waves
// where they are the print, or the fluid painted over another print. It is told how the camera went in the frame, and
// what the hand and Play are doing.

import { perf } from './perf.js';

const NOOP_GPU = () => {};

export function createPageFluidStep({
  page, disc, fluid, playCtrl, camAcc, fstate, fluidy, shown2, getActiveTouchPtrs, pageFidelity,
}) {
  const spanWavesRender = perf.registerStage('waves.render');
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
      const stepOpts = stepOptsOf(paintingFluid);
      if (fluid.isWaves && fluid.isWaves()) {
        perf.startSpan(spanWavesRender);
        try {
          fluid.stepAndRender(ctx.dtSec, ctx.pace, stepOpts);
        } finally {
          perf.endSpan(spanWavesRender, NOOP_GPU);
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
