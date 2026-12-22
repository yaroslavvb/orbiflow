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

import { isFastBloom } from './fluid-display-scene.js';
import { recordRenderTransitionsAndMetrics } from './fluid-display-metrics.js';

export { renderSphericalBranch } from './fluid-display-sphere.js';
export { renderEuclideanBranch } from './fluid-display-flat.js';
export { renderHyperbolicBranch } from './fluid-display-hyp.js';
export { uhpPeriodPx } from './fluid-display-hyp-uv.js';
export { shutterStepOf } from './fluid-display-exposure.js';

export function finishTwoDRender(ctx, frame, out) {
  const { wPx, hPx, dark, useBilinear, kindNow, zooming, resized2D, shut, bloomLevels, mAlphaR } = frame;
  const gl = ctx.gl;

  let shockTex = null;
  if (out.shockActive && out.shockPassRef && out.shockPlan) {
    if (typeof out.shockVelFn === 'function') out.shockVelFn();
    shockTex = out.shockPassRef.apply({
      wPx,
      hPx,
      strength: out.shockPlan.strength,
      iters: out.shockPlan.iters,
      maxRadius: out.shockPlan.maxRadius,
      tensorScale: out.shockPlan.tensorScale,
      targetFbo: out.bloomActive ? undefined : null,
    });
    ctx.setVp(0, 0);
  }
  if (out.bloomActive && out.bloomPassRef) {
    out.bloomPassRef.endAndComposite({
      dark, wPx, hPx, levels: bloomLevels, motionAlpha: mAlphaR, paintShine: ctx.paintShine,
      fast: isFastBloom(frame, out.fidelityChildActive),
      ...(shockTex ? { sceneTex: shockTex } : null),
    });
    ctx.setVp(0, 0);
    ctx.lastSceneTex = shockTex || out.bloomPassRef.sceneTex();
  } else if (shockTex) {
    ctx.lastSceneTex = shockTex;
  }
  ctx.shockActive = !!(out.shockActive && shockTex);
  ctx.shockStrength = ctx.shockActive ? out.shockPlan.strength : 0;
  // Leave the other geometry for after the gesture. The brush has its
  // own input flag, and autonomous Play still gets one program a frame.
  const movingHand = ctx.activeMovingTouch || frame.movingTouch || frame.painting;
  if (!resized2D && !zooming && !shut && !movingHand) {
    const warmedCore = (ctx.hasParallelCompile && typeof ctx.warmCorePendingStep === 'function')
      ? ctx.warmCorePendingStep()
      : false;
    if (!warmedCore && ctx.renderCount >= 6) {
      ctx.warmLazyProgramsStep();
    }
    const shutSharpFbo = ctx.shutSharpFbo;
    const shutTmpFbo = ctx.shutTmpFbo;
    if (ctx.renderCount >= 1 && (!shutSharpFbo || !shutTmpFbo || shutSharpFbo.w < wPx || shutSharpFbo.h < hPx)) {
      ctx.ensureShutFbos(Math.max(64, wPx), Math.max(64, hPx));
    }
  } else if (!movingHand && ctx.renderCount >= 3 && typeof ctx.stageOnePending === 'function') {
    if (!ctx.stageOnePending() && ctx.hasParallelCompile && typeof ctx.warmCorePendingStep === 'function') {
      ctx.warmCorePendingStep({ skipPso: true });
    }
  }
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
