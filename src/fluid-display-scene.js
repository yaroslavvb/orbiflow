// fluid-display-scene.js — where a frame of the fluid is painted before its shock filter (fluid-shock-gl.js) and its glow
// (fluid-bloom-gl.js): the scene of the first of the two that runs, or the canvas itself.

import { flag } from './flags.js';
import * as plan from './plan-fluid-render.js';
import { computeShockPlan } from './fluid-shock-gl.js';

/** Whether a frame may wait for the shock filter's programs: a print that is paused, with nothing moving. */
export function shockForceSyncNow(ctx, frame) {
  return !!(frame.args?.paused && !frame.shut && !frame.zooming && !ctx.activeMovingTouch && !frame.movingTouch && !(frame.mAlphaR > 0.02));
}

function planShockForFrame(ctx, frame, ppt) {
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

/**
 * The two filters of a frame, asked and made ready, into `out`: { shockPlan, shockPassRef, shockActive, bloomPassRef,
 * bloomActive }. `shockPpt`: how far the ink's texels are stretched at the middle of the picture, in pixels.
 */
export function beginScene(ctx, frame, out, shockPpt) {
  const { wPx, hPx, bloomLevels } = frame;
  const shockPlan = planShockForFrame(ctx, frame, shockPpt);
  out.shockPlan = shockPlan;
  out.shockPassRef = shockPlan.active ? ctx.ensureShockPass() : null;
  out.bloomPassRef = (bloomLevels > 0 && flag('fluid.bloom')) ? ctx.ensureBloomPass() : null;
  out.shockActive = false;
  out.bloomActive = false;
  // (the scene kept is this frame's, or there is none: on the planes the last frame with a glow stood on in the ones without, and the
  // pencil of the Jets, which takes its colour from it, took one that the picture had had before)
  ctx.lastSceneTex = null;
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
}

/** What the frame is on in the end: null, the canvas; or a sheet that is laid over that, where it has not the picture's size as yet (fluid-gl-canvas.js). */
const pageOf = (ctx) => ctx.paper?.fbo ?? null;
/** What the frame is painted into: the scene of its first filter ({ tex, fbo, … }); or, where none runs, what it is on in the end (null: the canvas). */
export function sceneOf(ctx, out) {
  return out.shockActive ? out.shockPassRef.sceneFbo() : (out.bloomActive ? out.bloomPassRef.sceneFbo() : ctx.paper ?? null);
}
export function sceneFboOf(ctx, out) {
  const scene = sceneOf(ctx, out);
  return scene ? scene.fbo : null;
}

/**
 * The scene of a frame of the plane or of the hyperbolic plane, bound and emptied; the canvas, where no filter runs, emptied where
 * `clearNoBloom` asks. The picture is to be drawn into it at once: a pass into another target in between, or coarser copies made of a
 * picture, end this one, and the card stores an empty scene of 13 MB and reads it back.
 */
export function beginTwoDBloomScene(ctx, frame, out, clearNoBloom, shockPpt) {
  const { wPx, hPx } = frame;
  const gl = ctx.gl;
  beginScene(ctx, frame, out, shockPpt);
  if (!out.shockActive && !out.bloomActive) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, pageOf(ctx));
    ctx.syncViewport(wPx, hPx);
    if (clearNoBloom) {
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }
  } else {
    ctx.setVp(0, 0);
  }
}

/** The painted scene through its filters into the canvas: sharpened where the ink is stretched, then with its glow. */
export function endScene(ctx, frame, out) {
  const { wPx, hPx } = frame;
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
      targetFbo: out.bloomActive ? undefined : pageOf(ctx),
    });
    ctx.setVp(0, 0);
  }
  if (out.bloomActive && out.bloomPassRef) {
    out.bloomPassRef.endAndComposite({
      targetFbo: pageOf(ctx), dark: frame.dark, wPx, hPx, levels: frame.bloomLevels, paintShine: ctx.paintShine,
      // (the shock filter may carry a colour out past a round picture's rim)
      fast: plan.bloomFast(frame.devNow, frame), box: shockTex ? null : out.box, smear: ctx.smear,
      ...(shockTex ? { sceneTex: shockTex } : null),
    });
    ctx.setVp(0, 0);
    ctx.lastSceneTex = shockTex || out.bloomPassRef.sceneTex();
  } else if (shockTex) {
    ctx.lastSceneTex = shockTex;
  }
  ctx.shockActive = !!(out.shockActive && shockTex);
  ctx.shockStrength = ctx.shockActive ? out.shockPlan.strength : 0;
}
