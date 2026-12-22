// fluid-display-scene.js — where a frame of the fluid is painted before its shock filter (fluid-shock-gl.js) and its glow
// (fluid-bloom-gl.js): the scene of the first of the two that runs, or the canvas itself.

import { flag } from './flags.js';
import * as plan from './plan-fluid-render.js';
import { computeShockPlan } from './fluid-shock-gl.js';

export function shockForceSyncNow(ctx, frame) {
  return !!(frame.args?.paused && !frame.shut && !frame.zooming && !ctx.activeMovingTouch && !frame.movingTouch && !(frame.mAlphaR > 0.02));
}

export function planShockForFrame(ctx, frame, ppt) {
  if (frame.args?.seeding && ppt > 1.8 && ctx.hasParallelCompile && !frame.overlay && frame.tierR < 2 && flag('fluid.shockFilter')) {
    const spWarm = ctx.ensureShockPass();
    if (spWarm && !spWarm.isReady()) spWarm.pollReady(false);
  }
  return computeShockPlan({
    ppt,
    paused: !!frame.args?.paused,
    overlay: !!frame.overlay,
    shut: !!frame.shut,
    shutOpen: frame.shutOpen,
    motionAlpha: frame.mAlphaR,
    tier: frame.tierR,
    isPhone: !!ctx.dev.isPhone,
    flagOn: !!flag('fluid.shockFilter'),
    zooming: !!frame.zooming,
    movingTouch: !!(ctx.activeMovingTouch || frame.movingTouch),
    seeding: !!frame.args?.seeding,
  });
}

/** What a frame of the plane or of the hyperbolic plane is painted into: the scene of its first filter, or null, the canvas. */
export function sceneFboOf(out) {
  return out.shockActive ? out.shockPassRef.sceneFbo().fbo : (out.bloomActive ? out.bloomPassRef.sceneFbo().fbo : null);
}

export function beginTwoDBloomScene(ctx, frame, out, clearNoBloom, shockPpt = 1) {
  const { wPx, hPx, bloomLevels } = frame;
  const gl = ctx.gl;
  const shockPlan = planShockForFrame(ctx, frame, shockPpt);
  out.shockPlan = shockPlan;
  out.shockPassRef = shockPlan.active ? ctx.ensureShockPass() : null;
  out.bloomPassRef = (bloomLevels > 0 && flag('fluid.bloom')) ? ctx.ensureBloomPass() : null;
  out.shockActive = false;
  out.bloomActive = false;
  if (shockPlan.active && out.shockPassRef) {
    if (out.bloomPassRef) {
      out.bloomActive = !!out.bloomPassRef.ensureTargets(wPx, hPx);
    }
    out.shockActive = !!out.shockPassRef.beginScene(wPx, hPx, { forceSync: shockForceSyncNow(ctx, frame) });
    if (!out.shockActive) {
      out.bloomActive = !!(out.bloomPassRef && out.bloomPassRef.beginScene(wPx, hPx));
    }
  } else {
    out.bloomActive = !!(out.bloomPassRef && out.bloomPassRef.beginScene(wPx, hPx));
  }
  if (!out.shockActive && !out.bloomActive) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    ctx.syncViewport(wPx, hPx);
    if (clearNoBloom) {
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }
  } else {
    ctx.setVp(0, 0);
  }
}

const bloomFastS = { tierR: 0, mAlphaR: 0, childActive: false, shut: false, wPx: 0, hPx: 0 };
export function isFastBloom(frame, childActive) {
  const s = bloomFastS;
  s.tierR = frame.tierR; s.mAlphaR = frame.mAlphaR; s.childActive = childActive; s.shut = frame.shut; s.wPx = frame.wPx; s.hPx = frame.hPx;
  return plan.bloomFast(frame.devNow, s);
}
