// fluid-gl-render.js — the display of the fluid (fluid-gl.js, render): one branch for each geometry, and the end of a
// frame of the plane or of the hyperbolic plane, its shock filter, its glow and its measures.
//
//   fluid-display-sphere.js      the sphere                     fluid-display-exposure.js   how long a frame is exposed
//   fluid-display-flat.js        the plane and its charts       fluid-display-scene.js      the shock filter and the glow
//   fluid-display-hyp.js         the hyperbolic plane           fluid-display-child.js      the life of a zoom window
//   fluid-display-uniforms.js    what their programs share      fluid-display-mip.js        an ink's coarser copies
//   fluid-display-metrics.js     what a frame tells the meters
//
// The decisions by device and level of these passes are levers of plan-fluid-render.js: each is the run of lines that
// stood where it is called, word for word, and its facts are gathered into a record of its own beside it, filled before
// each call.

import { endScene } from './fluid-display-scene.js';
import { recordRenderTransitionsAndMetrics } from './fluid-display-metrics.js';

export { renderSphericalBranch } from './fluid-display-sphere.js';
export { renderEuclideanBranch } from './fluid-display-flat.js';
export { renderHyperbolicBranch } from './fluid-display-hyp.js';
export { uhpPeriodPx } from './fluid-display-hyp-uv.js';
export { shutterStepOf } from './fluid-display-exposure.js';

export function finishTwoDRender(ctx, frame, out) {
  const { wPx, hPx, useBilinear, kindNow, zooming, resized2D, shut, bloomLevels } = frame;
  const gl = ctx.gl;

  endScene(ctx, frame, out);
  // Leave the other geometry for after the gesture. The brush has its
  // own input flag, and autonomous Play still gets one program a frame. (What
  // the first picture did not wait for goes first: it rests, or plays.)
  const movingHand = ctx.activeMovingTouch || frame.movingTouch || frame.painting;
  if (!resized2D && !zooming && !shut && !movingHand) {
    if (!ctx.bringCarry() && !ctx.bringOwed(frame) && !ctx.bringSpared(frame) && !ctx.stageOnePending() && ctx.renderCount >= 6) ctx.warmLazyProgramsStep();
    // (the shutter's two pictures, at the size that a drag draws at: larger ones will not do, and the first drag made them anew)
    if (ctx.renderCount >= 1) ctx.ensureShutFbos(Math.max(64, wPx), Math.max(64, hPx));
  // (under Play the picture never stands: what one has asked for that is zoomed into comes there too, once the zoom is over)
  } else if (!movingHand && ctx.renderCount >= 3 && !(frame.playing && (ctx.bringCarry() || ctx.bringOwed(frame) || (!zooming && ctx.bringSpared(frame, true))))) ctx.stageOnePending();
  // (the Fluid has its brush at hand all the time, and none of these steps: what its sliders ask for comes there too, and what a zoom does)
  else if (frame.painting && !frame.movingTouch && !ctx.activeMovingTouch && !resized2D && !zooming && !shut && ctx.renderCount >= 6 && !ctx.bringSlides() && !ctx.bringSpared(frame, true)) ctx.bringByHand();
  const filterName = useBilinear ? 'bilinear' : 'catmull';
  const effBloom = out.bloomActive ? bloomLevels : 0;
  const hypZoomGL = ctx.hypZoomGL;
  const zoomGL = ctx.zoomGL;
  const curChildBlend = out.fidelityChildActive
    ? (kindNow === 'H' && hypZoomGL && typeof hypZoomGL.blendWeight === 'function'
      ? (Number.isFinite(ctx.lastHypEffBlend) ? ctx.lastHypEffBlend : hypZoomGL.blendWeight())
      : (kindNow === 'E' && zoomGL && typeof zoomGL.blendWeight === 'function' ? zoomGL.blendWeight() : 0))
    : 0;
  recordRenderTransitionsAndMetrics(
    ctx,
    frame,
    ctx.SIM_RES,
    ctx.DYE_RES,
    filterName,
    effBloom,
    out.fidelityChildActive,
    out.fidelityChildSpan,
    curChildBlend,
    out.fidelityPpt,
    out.fidelityCenterPpt,
    out.fidelityWorstPpt,
    kindNow === 'H' ? 'fluid-h' : 'fluid-e',
    out.fidelityParentWorstPpt,
    out.fidelitySimPpt
  );
  if (out.fidelityCenterSimPpt > 0) ctx.lastFidelityMetrics.centerSimPpt = out.fidelityCenterSimPpt;

  gl.bindVertexArray(null);
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, null);
  ctx.setLastWritten(null, false);
  return true;
}
