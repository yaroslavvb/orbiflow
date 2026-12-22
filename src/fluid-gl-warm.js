// fluid-gl-warm.js — the first draw of the engine's display programs, done ahead of the first frame that needs it.

import { setPlainCopy } from './fluid-gl-fold.js';

/** One exposure, of no motion, for a shutter's program. */
function stillTap(gl, loc, buf) {
  buf[0] = 1; buf[1] = 0; buf[2] = 0; buf[3] = 0;
  if (loc != null) gl.uniform4fv(loc, buf);
}

/** Draw into the scene the bloom reads, where there is one, and into the canvas: each has a pipeline of its own. */
function drawToSceneAndCanvas(ctx, setLast) {
  const { gl } = ctx, scene = ctx.peekBloomSceneFbo;
  gl.bindFramebuffer(gl.FRAMEBUFFER, scene ? scene.fbo : null);
  setLast();
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  if (scene) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}

/** A frame of two pixels by a display program, into the shutter's sharp picture; `own`: what this program asks besides. */
function drawTinyFrame(ctx, { prog, u }, own) {
  const { gl } = ctx;
  gl.bindFramebuffer(gl.FRAMEBUFFER, ctx.shutSharpFbo.fbo);
  gl.viewport(0, 0, 2, 2);
  gl.useProgram(prog);
  if (u.uDye != null) gl.uniform1i(u.uDye, ctx.dyeFbo.read.attach(0));
  if (u.uDyeRes != null) gl.uniform1i(u.uDyeRes, ctx.DYE_RES || 512);
  if (u.uSize != null) gl.uniform2f(u.uSize, 2, 2);
  if (u.uCenter != null) gl.uniform2f(u.uCenter, 1, 1);
  for (const name of Object.keys(own)) if (u[name] != null) gl.uniform1f(u[name], own[name]);
  if (u.uInvPxScale != null) gl.uniform2f(u.uInvPxScale, 1, 1);
  if (u.uDstLinear != null) gl.uniform1f(u.uDstLinear, ctx.shutTmpSrgb ? 1 : 0);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
}

const WARMERS = {
  remapP(ctx, p) {
    const { gl, dyeTmpFbo, dyeFbo } = ctx;
    if (!dyeTmpFbo || !dyeFbo) return;
    gl.bindFramebuffer(gl.FRAMEBUFFER, dyeTmpFbo.fbo);
    gl.viewport(0, 0, 2, 2);
    setPlainCopy(gl, p, false, 2, dyeFbo.read);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  },

  displayHFastP(ctx, p) {
    const { gl } = ctx;
    if (!ctx.dyeFbo || !ctx.shutSharpFbo) return;
    drawTinyFrame(ctx, p, { uRpx: 2, uDpr: 1 });
    // Fast motion draws into sRGB. At the tail of a gesture the same
    // program draws directly into RGBA8, a separate Metal pipeline.
    if (ctx.shutTmpSrgb) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, ctx.peekBloomSceneFbo?.fbo ?? null);
      if (p.u.uDstLinear != null) gl.uniform1f(p.u.uDstLinear, 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
  },

  flowFluidHP(ctx, { prog, u }) {
    const { gl, shutSharpFbo, shutTmpFbo, shutTmpSrgb } = ctx;
    if (!shutSharpFbo || !shutTmpFbo) return;
    gl.useProgram(prog);
    gl.uniform1i(u.uMeshMode, 0); // Warm the whole target even after a disc draw.
    gl.viewport(0, 0, 2, 2);
    gl.uniform1i(u.uChart, 0);
    gl.uniform4f(u.uRect, 1, 1, 1, 0);
    gl.uniform4f(u.uUhp, 1, 1, 1, 0);
    gl.uniform2f(u.uCssSize, 2, 2);
    gl.uniform2f(u.uDstInv, 0.5, 0.5);
    if (u.uSrcScale != null) gl.uniform2f(u.uSrcScale, 1, 1);
    gl.uniform1f(u.uDpr, 1);
    gl.uniform1f(u.uSrcFlipY, 0);
    gl.uniform1f(u.uSrcLinear, shutTmpSrgb ? 1 : 0);
    gl.uniform1f(u.uDstLinear, shutTmpSrgb ? 1 : 0);
    gl.uniform1f(u.uApplyRim, 0);
    gl.uniform1i(u.uTaps, 1);
    stillTap(gl, u.uTapsMat, ctx.flowTapsBuf);
    gl.bindFramebuffer(gl.FRAMEBUFFER, shutTmpFbo.fbo);
    gl.uniform1i(u.uSrc, shutSharpFbo.attach(0));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    drawToSceneAndCanvas(ctx, () => {
      gl.uniform1i(u.uSrc, shutTmpFbo.attach(0));
      gl.uniform1f(u.uDstLinear, 0);
      gl.uniform1f(u.uApplyRim, 1);
    });
  },

  displayEP(ctx, p) {
    if (ctx.dyeFbo) drawTinyFrame(ctx, p, { uScaleE: 1 });
  },

  flowPlaneFastP(ctx, { prog, u }) {
    const { gl, shutSharpFbo, shutTmpFbo, shutTmpSrgb } = ctx;
    gl.useProgram(prog);
    gl.viewport(0, 0, 2, 2);
    gl.bindFramebuffer(gl.FRAMEBUFFER, shutTmpFbo.fbo);
    gl.uniform1i(u.uSrc, shutSharpFbo.attach(0));
    if (u.uCssSize != null) gl.uniform2f(u.uCssSize, 2, 2);
    if (u.uDstInv != null) gl.uniform2f(u.uDstInv, 0.5, 0.5);
    if (u.uRect != null) gl.uniform4f(u.uRect, 1, 1, 1, 0);
    if (u.uTaps != null) gl.uniform1i(u.uTaps, 1);
    if (u.uPureTrans != null) gl.uniform1i(u.uPureTrans, 1);
    if (u.uSrcLinear != null) gl.uniform1f(u.uSrcLinear, shutTmpSrgb ? 1 : 0);
    if (u.uDstLinear != null) gl.uniform1f(u.uDstLinear, shutTmpSrgb ? 1 : 0);
    stillTap(gl, u.uTapsMat, ctx.flowTapsBuf);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    drawToSceneAndCanvas(ctx, () => {
      gl.uniform1i(u.uSrc, shutTmpFbo.attach(0));
      if (u.uDstLinear != null) gl.uniform1f(u.uDstLinear, 0);
    });
  },
};
/** The programs that are drawn with once, ahead. */
export const WARM_DRAWN = Object.keys(WARMERS);
const OF_KIND = { H: ['displayHFastP', 'flowFluidHP'], E: ['displayEP', 'flowPlaneFastP'] };

/** Draw once with a program, by its key, or with those that a kind of piece ('H', 'E') is shown with, as far as they are there. */
export function warmProgramPso(ctx, key) {
  const { gl } = ctx;
  // Warm up Apple Metal / ANGLE PSOs for FLOW_FLUID_H_FS, DISPLAY_H_FAST_FS, DISPLAY_E_FS, FLOW_PLANE_FAST_FS,
  // and REMAP_FS with scissored 2x2 dummy draws so Safari/iPad never blocks compiling a Metal PSO on first scroll/spin.
  // Before layout H has a minimum-size pair. Reuse it until the canvas has a real size.
  try {
    if (ctx.lastCanvasW >= 64 && ctx.lastCanvasH >= 64) {
      if (!ctx.ensureShutFbos(ctx.lastCanvasW, ctx.lastCanvasH)) return;
    }
    ctx.setPassState();
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(0, 0, 1, 1);
    for (const name of OF_KIND[key] || [key]) if (ctx.programs[name]) WARMERS[name](ctx, ctx.programs[name]);
    gl.disable(gl.SCISSOR_TEST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindVertexArray(null);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, null);
    ctx.setVp(0, 0);
  } catch {
    try { gl.disable(gl.SCISSOR_TEST); } catch { /* ignore */ }
  }
}

export function warmInitial2DPso(ctx, kindHint) {
  warmProgramPso(ctx, kindHint === 'E' ? 'E' : 'H');
}
