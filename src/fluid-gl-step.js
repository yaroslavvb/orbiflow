// fluid-gl-step.js — Simulation step, splat batching, fold LUT baking, and domain remap helpers for fluid-gl.js.

import { flag } from './flags.js';
import { knobDefs } from './knobs.js';
import {
  MAX_FLUID_WALLS,
  MAX_SPLAT_COPIES,
  MAX_BATCH_COPIES,
  MAX_BATCH_JETS,
} from './fluid-shaders-sim.js';
import { resolveViscosityTuning } from './fluid-quality.js';
import { fluidSubstepsForQueue, buildSubstepSplatQueue } from './fluid-domain-splats.js';
import { inkTilesOn, drawInkTiles, nearPiece, reachSinh } from './fluid-gl-ink.js';
import { toColMajor3, DEFAULT_E_SYMS, packHypWallBuf } from './fluid-gl-programs.js';
import {
  anyCuspZoomed as anyCuspZoomedState,
  anyCuspVisible as anyCuspVisibleState,
  buildCuspPacing as buildCuspPacingState,
  isPureCuspWell,
} from './fluid-gl-cusps.js';
import { withClass } from './device-profile.js';
import * as plan from './plan-fluid-step.js';

/**
 * A frame of the fluid longer than this, in seconds, carries a window's dye once (stepTwoDFrame, longFrameFirstHalf).
 * Not at a sixtieth: there the window carried once left 3 and 4 ribbed lines in two of fourteen zoomed views, where
 * two carries leave none (Sat 19 Dec 2026).
 */
export const LONG_FRAME_S = 1 / 50;

function packBatchJetHeader(buf, offCol, offRng, jetIdx, color, push, startIdx, copyCount, radius, dyeRadius) {
  const j4 = jetIdx * 4;
  buf[offCol + j4] = color[0];
  buf[offCol + j4 + 1] = color[1];
  buf[offCol + j4 + 2] = color[2];
  buf[offCol + j4 + 3] = push ? 0 : 1;
  buf[offRng + j4] = startIdx;
  buf[offRng + j4 + 1] = copyCount;
  buf[offRng + j4 + 2] = radius;
  buf[offRng + j4 + 3] = dyeRadius;
}

function prep2D(ctx, p, res, setMode = true) {
  ctx.gl.useProgram(p.prog);
  ctx.gl.uniform1i(p.u.uRes, res);
  if (setMode) ctx.setDomainModeUniforms(p.u);
  return p.u;
}

function blitSwap(ctx, dfbo, res) {
  ctx.blit(dfbo.write.fbo, res, res);
  dfbo.swap();
}

function bindFuseFold(gl, u, foldKey, foldFbo, unit, fuse) {
  if (u[foldKey] != null) gl.uniform1i(u[foldKey], foldFbo.attach(unit));
  if (u.uFuseSync != null) gl.uniform1i(u.uFuseSync, fuse ? 1 : 0);
}

function syncPendingChild(childGL, lastView, domain, opts, pendingTransitions) {
  lastView.synced = true;
  childGL.syncWindow(domain, opts);
  const tr = typeof childGL.didTransition === 'function' ? childGL.didTransition() : null;
  if (tr) pendingTransitions.push(tr);
}

function runDyeAdvectPass(ctx, prog, dyeReadTex, dyeHatTex, foldUnit, fuse, dt, dissip, seepRate, reachScaled, targetFbo) {
  const gl = ctx.gl;
  const u = prog.u;
  gl.useProgram(prog.prog);
  gl.uniform1i(u.uVelocity, ctx.velFbo.read.attach(0));
  gl.uniform1i(u.uDye, dyeReadTex.attach(1));
  if (dyeHatTex) gl.uniform1i(u.uDyeHat, dyeHatTex.attach(2));
  if (foldUnit >= 0) bindFuseFold(gl, u, 'uFoldDye', ctx.foldDyeFbo, foldUnit, fuse);
  else if (u.uFuseSync != null) gl.uniform1i(u.uFuseSync, fuse ? 1 : 0);
  gl.uniform1i(u.uRes, ctx.DYE_RES);
  ctx.setDomainModeUniforms(u);
  gl.uniform1f(u.uDt, dt);
  gl.uniform1f(u.uDissip, dissip);
  if (u.uSeepRate != null) {
    gl.uniform1f(u.uSeepRate, seepRate);
    gl.uniform1f(u.uSeepCap, ctx.seepCap);
    gl.uniform1i(u.uSeepReach, reachScaled);
  }
  ctx.blit(targetFbo, ctx.DYE_RES, ctx.DYE_RES);
}

export function warmProgramPso(ctx, kindKey = 'all') {
  const { gl, dyeTmpFbo, dyeFbo, flowTapsBuf } = ctx;
  // Warm up Apple Metal / ANGLE PSOs for FLOW_FLUID_H_FS, DISPLAY_H_FAST_FS, DISPLAY_E_FS, FLOW_PLANE_FAST_FS,
  // and REMAP_FS with scissored 2x2 dummy draws so Safari/iPad never blocks compiling a Metal PSO on first scroll/spin.
  // Before layout H has a minimum-size pair. Reuse it until the canvas has a real size.
  try {
    if (ctx.lastCanvasW >= 64 && ctx.lastCanvasH >= 64) {
      if (!ctx.ensureShutFbos(ctx.lastCanvasW, ctx.lastCanvasH)) return;
    }
    const shutSharpFbo = ctx.shutSharpFbo;
    const shutTmpFbo = ctx.shutTmpFbo;
    const shutTmpSrgb = ctx.shutTmpSrgb;
    ctx.setPassState();
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(0, 0, 1, 1);

    const remapP = (kindKey === 'all' || kindKey === 'remapP') ? ctx.peekRemapP : null;
    if (remapP && dyeTmpFbo && dyeFbo) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, dyeTmpFbo.fbo);
      gl.viewport(0, 0, 2, 2);
      gl.useProgram(remapP.prog);
      if (remapP.u.uMode != null) gl.uniform1i(remapP.u.uMode, 1);
      if (remapP.u.uEuclidU != null) gl.uniform4f(remapP.u.uEuclidU, 1, 0, 0, 1);
      gl.uniform1i(remapP.u.uIsVel, 0);
      gl.uniform1i(remapP.u.uRes, 2);
      gl.uniform1i(remapP.u.uSrc, dyeFbo.read.attach(0));
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    const displayHFastP = (kindKey === 'all' || kindKey === 'H' || kindKey === 'displayHFastP') ? ctx.peekDisplayHFastP : null;
    if (displayHFastP && dyeFbo && shutSharpFbo) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, shutSharpFbo.fbo);
      gl.viewport(0, 0, 2, 2);
      gl.useProgram(displayHFastP.prog);
      if (displayHFastP.u.uDye != null) gl.uniform1i(displayHFastP.u.uDye, dyeFbo.read.attach(0));
      if (displayHFastP.u.uDyeRes != null) gl.uniform1i(displayHFastP.u.uDyeRes, ctx.DYE_RES || 512);
      if (displayHFastP.u.uSize != null) gl.uniform2f(displayHFastP.u.uSize, 2, 2);
      if (displayHFastP.u.uCenter != null) gl.uniform2f(displayHFastP.u.uCenter, 1, 1);
      if (displayHFastP.u.uRpx != null) gl.uniform1f(displayHFastP.u.uRpx, 2);
      if (displayHFastP.u.uDpr != null) gl.uniform1f(displayHFastP.u.uDpr, 1);
      if (displayHFastP.u.uInvPxScale != null) gl.uniform2f(displayHFastP.u.uInvPxScale, 1, 1);
      if (displayHFastP.u.uDstLinear != null) gl.uniform1f(displayHFastP.u.uDstLinear, shutTmpSrgb ? 1 : 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      // Fast motion draws into sRGB. At the tail of a gesture the same
      // program draws directly into RGBA8, a separate Metal pipeline.
      if (shutTmpSrgb) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, ctx.peekBloomSceneFbo?.fbo ?? null);
        if (displayHFastP.u.uDstLinear != null) gl.uniform1f(displayHFastP.u.uDstLinear, 0);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
    }

    const flowFluidHP = (kindKey === 'all' || kindKey === 'H' || kindKey === 'flowFluidHP') ? ctx.peekFlowFluidHP : null;
    if (flowFluidHP && shutSharpFbo && shutTmpFbo) {
      gl.useProgram(flowFluidHP.prog);
      gl.uniform1i(flowFluidHP.u.uMeshMode, 0); // Warm the whole target even after a disc draw.
      gl.viewport(0, 0, 2, 2);
      gl.uniform1i(flowFluidHP.u.uChart, 0);
      gl.uniform4f(flowFluidHP.u.uRect, 1, 1, 1, 0);
      gl.uniform4f(flowFluidHP.u.uUhp, 1, 1, 1, 0);
      gl.uniform2f(flowFluidHP.u.uCssSize, 2, 2);
      gl.uniform2f(flowFluidHP.u.uDstInv, 0.5, 0.5);
      if (flowFluidHP.u.uSrcScale != null) gl.uniform2f(flowFluidHP.u.uSrcScale, 1, 1);
      gl.uniform1f(flowFluidHP.u.uDpr, 1);
      gl.uniform1f(flowFluidHP.u.uSrcFlipY, 0);
      gl.uniform1f(flowFluidHP.u.uSrcLinear, shutTmpSrgb ? 1 : 0);
      gl.uniform1f(flowFluidHP.u.uDstLinear, shutTmpSrgb ? 1 : 0);
      gl.uniform1f(flowFluidHP.u.uApplyRim, 0);
      gl.uniform1i(flowFluidHP.u.uTaps, 1);
      flowTapsBuf[0] = 1; flowTapsBuf[1] = 0; flowTapsBuf[2] = 0; flowTapsBuf[3] = 0;
      gl.uniform4fv(flowFluidHP.u.uTapsMat, flowTapsBuf);
      gl.bindFramebuffer(gl.FRAMEBUFFER, shutTmpFbo.fbo);
      gl.uniform1i(flowFluidHP.u.uSrc, shutSharpFbo.attach(0));
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      const bpScene = ctx.peekBloomSceneFbo;
      gl.bindFramebuffer(gl.FRAMEBUFFER, bpScene ? bpScene.fbo : null);
      gl.uniform1i(flowFluidHP.u.uSrc, shutTmpFbo.attach(0));
      gl.uniform1f(flowFluidHP.u.uDstLinear, 0);
      gl.uniform1f(flowFluidHP.u.uApplyRim, 1);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (bpScene) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
    }

    const displayEP = (kindKey === 'all' || kindKey === 'E' || kindKey === 'displayEP') ? ctx.peekDisplayEP : null;
    if (displayEP && dyeFbo) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, shutSharpFbo.fbo);
      gl.viewport(0, 0, 2, 2);
      gl.useProgram(displayEP.prog);
      if (displayEP.u.uDye != null) gl.uniform1i(displayEP.u.uDye, dyeFbo.read.attach(0));
      if (displayEP.u.uDyeRes != null) gl.uniform1i(displayEP.u.uDyeRes, ctx.DYE_RES || 512);
      if (displayEP.u.uSize != null) gl.uniform2f(displayEP.u.uSize, 2, 2);
      if (displayEP.u.uCenter != null) gl.uniform2f(displayEP.u.uCenter, 1, 1);
      if (displayEP.u.uScaleE != null) gl.uniform1f(displayEP.u.uScaleE, 1);
      if (displayEP.u.uInvPxScale != null) gl.uniform2f(displayEP.u.uInvPxScale, 1, 1);
      if (displayEP.u.uDstLinear != null) gl.uniform1f(displayEP.u.uDstLinear, shutTmpSrgb ? 1 : 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    const fpFast = (kindKey === 'all' || kindKey === 'E' || kindKey === 'flowPlaneFastP') ? ctx.flowPlaneFastP : null;
    if (fpFast) {
      gl.useProgram(fpFast.prog);
      gl.viewport(0, 0, 2, 2);
      gl.bindFramebuffer(gl.FRAMEBUFFER, shutTmpFbo.fbo);
      gl.uniform1i(fpFast.u.uSrc, shutSharpFbo.attach(0));
      if (fpFast.u.uCssSize != null) gl.uniform2f(fpFast.u.uCssSize, 2, 2);
      if (fpFast.u.uDstInv != null) gl.uniform2f(fpFast.u.uDstInv, 0.5, 0.5);
      if (fpFast.u.uRect != null) gl.uniform4f(fpFast.u.uRect, 1, 1, 1, 0);
      if (fpFast.u.uTaps != null) gl.uniform1i(fpFast.u.uTaps, 1);
      if (fpFast.u.uPureTrans != null) gl.uniform1i(fpFast.u.uPureTrans, 1);
      if (fpFast.u.uSrcLinear != null) gl.uniform1f(fpFast.u.uSrcLinear, shutTmpSrgb ? 1 : 0);
      if (fpFast.u.uDstLinear != null) gl.uniform1f(fpFast.u.uDstLinear, shutTmpSrgb ? 1 : 0);
      flowTapsBuf[0] = 1; flowTapsBuf[1] = 0; flowTapsBuf[2] = 0; flowTapsBuf[3] = 0;
      if (fpFast.u.uTapsMat != null) gl.uniform4fv(fpFast.u.uTapsMat, flowTapsBuf);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      const bpScene = ctx.peekBloomSceneFbo;
      gl.bindFramebuffer(gl.FRAMEBUFFER, bpScene ? bpScene.fbo : null);
      gl.uniform1i(fpFast.u.uSrc, shutTmpFbo.attach(0));
      if (fpFast.u.uDstLinear != null) gl.uniform1f(fpFast.u.uDstLinear, 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (bpScene) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
    }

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

export function uploadWalls(ctx, walls) {
  const gl = ctx.gl;
  const wallBuf = ctx.wallBuf;
  const { count, inradiusCosh } = packHypWallBuf(walls, MAX_FLUID_WALLS, MAX_FLUID_WALLS * 4, wallBuf);
  ctx.inradiusCosh = inradiusCosh;
  gl.bindBuffer(gl.UNIFORM_BUFFER, ctx.wallUbo);
  gl.bufferSubData(gl.UNIFORM_BUFFER, 0, wallBuf);
  gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, ctx.wallUbo);
  gl.bindBuffer(gl.UNIFORM_BUFFER, null);
  return count;
}

export function bakeFold(ctx, domain, { sim = true, dye = true } = {}) {
  const gl = ctx.gl;
  const bakeFoldP = ctx.bakeFoldP;
  const isE = domain.kind === 'E';
  const wallCount = isE ? 0 : Math.min(MAX_FLUID_WALLS, domain.walls ? domain.walls.length : 0);
  gl.useProgram(bakeFoldP.prog);
  ctx.setDomainModeUniforms(bakeFoldP.u);
  gl.uniform1i(bakeFoldP.u.uWallCount, wallCount);
  gl.uniform1i(bakeFoldP.u.uMaxFoldSteps, ctx.MAX_FOLD_STEPS);
  if (bakeFoldP.u.uInradiusCosh !== undefined && bakeFoldP.u.uInradiusCosh !== null) {
    gl.uniform1f(bakeFoldP.u.uInradiusCosh, ctx.inradiusCosh);
  }
  if (sim) {
    gl.uniform1i(bakeFoldP.u.uRes, ctx.SIM_RES);
    gl.uniform1i(bakeFoldP.u.uIsVel, 1);
    ctx.blit(ctx.foldSimFbo.fbo, ctx.SIM_RES, ctx.SIM_RES);
  }
  if (dye) {
    gl.uniform1i(bakeFoldP.u.uRes, ctx.DYE_RES);
    gl.uniform1i(bakeFoldP.u.uIsVel, 0);
    ctx.blit(ctx.foldDyeFbo.fbo, ctx.DYE_RES, ctx.DYE_RES);
  }
}

export function runRemap(ctx, oldDomain, newDomain, remapM) {
  const gl = ctx.gl;
  const remapP = ctx.ensureRemapP();
  const oldWallCount = Math.min(MAX_FLUID_WALLS, oldDomain.walls ? oldDomain.walls.length : 0);
  const oldBox = ctx.domainBox(oldDomain);
  const newBox = ctx.domainBox(newDomain);
  const M = remapM || [1, 0, 0, 0, 1, 0, 0, 0, 1];
  gl.useProgram(remapP.prog);
  if (remapP.u.uMode !== undefined && remapP.u.uMode !== null) {
    gl.uniform1i(remapP.u.uMode, 0);
  }
  gl.uniform1i(remapP.u.uWallCount, oldWallCount);
  gl.uniform1i(remapP.u.uMaxFoldSteps, ctx.MAX_FOLD_STEPS);
  if (remapP.u.uOldInradiusCosh !== undefined && remapP.u.uOldInradiusCosh !== null) {
    gl.uniform1f(remapP.u.uOldInradiusCosh, ctx.inradiusCosh);
  }
  if (remapP.u.uOldFoldDye !== undefined && remapP.u.uOldFoldDye !== null) {
    gl.uniform1i(remapP.u.uOldFoldDye, ctx.foldDyeFbo.attach(1));
  }
  gl.uniform2f(remapP.u.uNewDomCenter, newBox.cx, newBox.cy);
  gl.uniform2f(remapP.u.uNewDomHalf, newBox.hx, newBox.hy);
  gl.uniform2f(remapP.u.uOldDomCenter, oldBox.cx, oldBox.cy);
  gl.uniform2f(remapP.u.uOldDomHalf, oldBox.hx, oldBox.hy);
  gl.uniformMatrix3fv(remapP.u.uRemapM, false, toColMajor3(M, ctx.mat3Scratch));

  gl.uniform1i(remapP.u.uSrc, ctx.velFbo.read.attach(0));
  gl.uniform1i(remapP.u.uRes, ctx.SIM_RES);
  gl.uniform1i(remapP.u.uIsVel, 1);
  ctx.blit(ctx.velFbo.write.fbo, ctx.SIM_RES, ctx.SIM_RES);
  ctx.velFbo.swap();

  gl.uniform1i(remapP.u.uSrc, ctx.dyeFbo.read.attach(0));
  gl.uniform1i(remapP.u.uRes, ctx.DYE_RES);
  gl.uniform1i(remapP.u.uIsVel, 0);
  ctx.blit(ctx.dyeFbo.write.fbo, ctx.DYE_RES, ctx.DYE_RES);
  ctx.dyeFbo.swap();
}

export function runRemapE(ctx, remap) {
  if (!remap) return;
  const remapP = ctx.ensureRemapP();
  if (!remapP) return;
  const gl = ctx.gl;
  const { U, Uinv } = remap;
  gl.useProgram(remapP.prog);
  if (remapP.u.uMode !== undefined && remapP.u.uMode !== null) {
    gl.uniform1i(remapP.u.uMode, 1);
  }
  if (remapP.u.uEuclidU !== undefined && remapP.u.uEuclidU !== null) {
    gl.uniform4f(remapP.u.uEuclidU, U[0], U[1], U[2], U[3]);
  }

  // Velocity is stored in world Cartesian (vx, vy), so only torus UV coordinates remap.
  gl.uniform1i(remapP.u.uSrc, ctx.velFbo.read.attach(0));
  gl.uniform1i(remapP.u.uRes, ctx.SIM_RES);
  gl.uniform1i(remapP.u.uIsVel, 1);
  ctx.blit(ctx.velFbo.write.fbo, ctx.SIM_RES, ctx.SIM_RES);
  ctx.velFbo.swap();

  gl.uniform1i(remapP.u.uSrc, ctx.pressureFbo.read.attach(0));
  gl.uniform1i(remapP.u.uRes, ctx.SIM_RES);
  gl.uniform1i(remapP.u.uIsVel, 1);
  ctx.blit(ctx.pressureFbo.write.fbo, ctx.SIM_RES, ctx.SIM_RES);
  ctx.pressureFbo.swap();

  gl.uniform1i(remapP.u.uSrc, ctx.dyeFbo.read.attach(0));
  gl.uniform1i(remapP.u.uRes, ctx.DYE_RES);
  gl.uniform1i(remapP.u.uIsVel, 0);
  ctx.blit(ctx.dyeFbo.write.fbo, ctx.DYE_RES, ctx.DYE_RES);
  ctx.dyeFbo.swap();

  ctx.sparks.remapE(remapP, Uinv, ctx.DYE_RES, ctx.dyeTmpFbo);
}

export function runSyncVel(ctx) {
  const u = prep2D(ctx, ctx.syncVelP, ctx.SIM_RES);
  ctx.gl.uniform1i(u.uVelocity, ctx.velFbo.read.attach(0));
  ctx.gl.uniform1i(u.uFoldSim, ctx.foldSimFbo.attach(1));
  ctx.gl.uniform1i(u.uMode, ctx.modeOfDomain(ctx.currentDomain));
  blitSwap(ctx, ctx.velFbo, ctx.SIM_RES);
}

export function runSyncDye(ctx) {
  const u = prep2D(ctx, ctx.ensureSyncDyeP(), ctx.DYE_RES);
  ctx.gl.uniform1i(u.uDye, ctx.dyeFbo.read.attach(0));
  ctx.gl.uniform1i(u.uFoldDye, ctx.foldDyeFbo.attach(1));
  ctx.gl.uniform1i(u.uMode, ctx.modeOfDomain(ctx.currentDomain));
  blitSwap(ctx, ctx.dyeFbo, ctx.DYE_RES);
}

export function applySplatPacket(ctx, pkt, dyeOnly = false, velOnly = false) {
  const currentDomain = ctx.currentDomain;
  if (!pkt || !currentDomain || pkt.kind !== currentDomain.kind) return;
  const gl = ctx.gl;
  const splatVelP = ctx.ensureSplatVelP();
  const splatDyeP = ctx.ensureSplatDyeP();
  const radius = pkt.radius || currentDomain.splatRadius || 0.14;
  const color = pkt.color || [0.3, 0.85, 0.8];
  const dyeRadius = pkt.dyeRadius || radius;
  const push = !pkt.inkOnly;

  const bindSplat = (p, target, res, r) => {
    gl.useProgram(p.prog);
    gl.uniform1i(p.u.uTarget, target);
    gl.uniform1i(p.u.uRes, res);
    ctx.setDomainModeUniforms(p.u);
    gl.uniform1f(p.u.uSplatRadius, r);
  };

  if (pkt.kind === 'E') {
    const uv = pkt.uv || [0.5, 0.5], v = pkt.v || [0, 0];
    if (push && !dyeOnly) {
      bindSplat(splatVelP, ctx.velFbo.read.attach(0), ctx.SIM_RES, radius);
      gl.uniform2f(splatVelP.u.uSplatUV, uv[0], uv[1]);
      gl.uniform2f(splatVelP.u.uSplatVelE, v[0], v[1]);
      blitSwap(ctx, ctx.velFbo, ctx.SIM_RES);
    }
    if (!velOnly) {
      bindSplat(splatDyeP, ctx.dyeFbo.read.attach(0), ctx.DYE_RES, dyeRadius);
      gl.uniform2f(splatDyeP.u.uSplatUV, uv[0], uv[1]);
      gl.uniform3f(splatDyeP.u.uSplatColor, color[0], color[1], color[2]);
      gl.uniform1f(splatDyeP.u.uSplatHard, push ? 0 : 1);
      blitSwap(ctx, ctx.dyeFbo, ctx.DYE_RES);
    }
    return;
  }

  const copies = pkt.copies || [];
  const count = Math.min(MAX_SPLAT_COPIES, copies.length);
  if (count === 0) return;
  const splatQBuf = ctx.splatQBuf, splatVBuf = ctx.splatVBuf;
  for (let i = 0; i < count; i++) {
    const cp = copies[i];
    splatQBuf[i * 3] = cp.q[0]; splatQBuf[i * 3 + 1] = cp.q[1]; splatQBuf[i * 3 + 2] = cp.q[2];
    splatVBuf[i * 2] = cp.v[0]; splatVBuf[i * 2 + 1] = cp.v[1];
  }

  if (push && !dyeOnly) {
    bindSplat(splatVelP, ctx.velFbo.read.attach(0), ctx.SIM_RES, radius);
    gl.uniform3fv(splatVelP.u.uSplatQ, splatQBuf);
    gl.uniform2fv(splatVelP.u.uSplatV, splatVBuf);
    gl.uniform1i(splatVelP.u.uSplatCount, count);
    blitSwap(ctx, ctx.velFbo, ctx.SIM_RES);
  }

  if (!velOnly) {
    bindSplat(splatDyeP, ctx.dyeFbo.read.attach(0), ctx.DYE_RES, dyeRadius);
    gl.uniform3fv(splatDyeP.u.uSplatQ, splatQBuf);
    gl.uniform1i(splatDyeP.u.uSplatCount, count);
    gl.uniform3f(splatDyeP.u.uSplatColor, color[0], color[1], color[2]);
    gl.uniform1f(splatDyeP.u.uSplatHard, push ? 0 : 1);
    blitSwap(ctx, ctx.dyeFbo, ctx.DYE_RES);
  }
}

/** The least radius that the cells of a grid give a spot on a hyperbolic piece, where the piece is farthest out. */
function leastRadiusH(domain, half2, res, cells) {
  const out = !domain.hasIdeal && !domain.hasFunnel && domain.rMaxP > 0 ? domain.rMaxP * domain.rMaxP : 1;
  return (cells * half2 / res) * (2 / (1 - Math.min(out, 0.985)));
}

/** The step's ink, in one draw over the tiles that it falls on (fluid-gl-ink.js). */
function layInk(ctx, p, queue, cusps) {
  const { gl, ink, currentDomain, DYE_RES } = ctx;
  const isH = currentDomain.kind === 'H';
  const child = isH && ctx.hypZoomGL && ctx.hypZoomGL.isActive() && typeof ctx.hypZoomGL.leastInk === 'function' ? ctx.hypZoomGL.leastInk() : 0;
  const least = isH ? Math.max(leastRadiusH(currentDomain, ctx.domHx + ctx.domHy, DYE_RES, 0.85), child) : 0;
  const late = isH && ctx.hypZoomGL && ctx.hypZoomGL.isActive() && typeof ctx.hypZoomGL.inkLate === 'function' ? ctx.hypZoomGL.inkLate() : 1;
  const n = ink.pack(queue, currentDomain, { cusps, least, late });
  if (!n) return false;
  gl.useProgram(p.prog);
  gl.uniform1i(p.u.uRes, DYE_RES);
  if (p.u.uFoldDye != null) gl.uniform1i(p.u.uFoldDye, ctx.foldDyeFbo.attach(0));
  if (p.u.uWallCount != null) gl.uniform1i(p.u.uWallCount, Math.min(MAX_FLUID_WALLS, currentDomain.walls ? currentDomain.walls.length : 0));
  ctx.setDomainModeUniforms(p.u);
  ctx.syncViewport(DYE_RES, DYE_RES);
  for (let i = 0; i < n; i++) {
    ink.upload(i);
    gl.uniform1i(p.u.uInkCount, ink.copiesOf(i));
    drawInkTiles(gl, ctx.dyeFbo.read.fbo, DYE_RES);
    if (ctx.perfHooks && typeof ctx.perfHooks.addCount === 'function') ctx.perfHooks.addCount('fboPasses', 1);
  }
  ctx.setLastWritten(ctx.dyeFbo.read.fbo, ctx.simIsFloat);
  return true;
}

export function applySplatBatch(ctx, queue, fuseSync, dyeOnly = false, velOnly = false) {
  const currentDomain = ctx.currentDomain;
  if (!currentDomain || !queue || queue.length === 0) return false;
  const gl = ctx.gl;
  const kind = currentDomain.kind;
  const mode = ctx.modeOfDomain(currentDomain);
  // (with the ink in tiles the passes below are the push alone, and only what pushes is in them)
  const inkP = !velOnly && fuseSync && inkTilesOn() && typeof ctx.ensureInkP === 'function' ? ctx.ensureInkP(kind) : null;
  ctx.inkLaid = !!inkP;
  const splatUboBuf = ctx.splatUboBuf;
  const OFF_Q = 0;
  const OFF_V = MAX_BATCH_COPIES * 4;
  const OFF_COL = MAX_BATCH_COPIES * 8;
  const OFF_RNG = OFF_COL + MAX_BATCH_JETS * 4;

  const flushChunk = (jetCount, copyCount, hasPush) => {
    if (jetCount <= 0) return;
    gl.bindBuffer(gl.UNIFORM_BUFFER, ctx.splatUbo);
    gl.bufferSubData(gl.UNIFORM_BUFFER, 0, splatUboBuf);
    gl.bindBufferBase(gl.UNIFORM_BUFFER, 1, ctx.splatUbo);
    gl.bindBuffer(gl.UNIFORM_BUFFER, null);

    const runBatch = (p, fboDbl, foldFbo, res, isVel) => {
      gl.useProgram(p.prog);
      gl.uniform1i(p.u.uTarget, fboDbl.read.attach(0));
      gl.uniform1i(isVel ? p.u.uFoldSim : p.u.uFoldDye, foldFbo.attach(1));
      gl.uniform1i(p.u.uRes, res);
      if (isVel) gl.uniform1i(p.u.uBatchCount, copyCount);
      gl.uniform1i(p.u.uJetCount, jetCount);
      gl.uniform1i(p.u.uFuseSync, fuseSync ? 1 : 0);
      ctx.setDomainModeUniforms(p.u);
      ctx.blit(fboDbl.write.fbo, res, res);
      fboDbl.swap();
    };
    if (hasPush && !dyeOnly) runBatch(ctx.batchSplatVelP, ctx.velFbo, ctx.foldSimFbo, ctx.SIM_RES, true);
    if (!inkP && !velOnly) runBatch(ctx.batchSplatDyeP, ctx.dyeFbo, ctx.foldDyeFbo, ctx.DYE_RES, false);
  };

  let didAny = false;
  let jetCount = 0;
  let copyCount = 0;

  if (kind === 'E') {
    const syms = Array.isArray(currentDomain.syms) && currentDomain.syms.length > 0 ? currentDomain.syms : DEFAULT_E_SYMS;
    const symCount = Math.min(12, syms.length);
    const isFrieze = !!currentDomain.frieze;
    // Trailing wells add zero velocity. Keep their dye ranges and the original
    // order of every copy, but stop the velocity loop after the last push.
    let velocityCount = 0;
    for (let qIdx = 0; qIdx < queue.length; qIdx++) {
      const pkt = queue[qIdx];
      if (!pkt || pkt.kind !== 'E') continue;
      if (inkP && (dyeOnly || pkt.inkOnly)) continue;
      if (copyCount + symCount > MAX_BATCH_COPIES || (!inkP && jetCount >= MAX_BATCH_JETS)) {
        flushChunk(inkP ? 1 : jetCount, velocityCount, velocityCount > 0);
        didAny = true;
        jetCount = 0;
        copyCount = 0;
        velocityCount = 0;
      }
      const push = !pkt.inkOnly;
      const radius = pkt.radius || currentDomain.splatRadius || 0.14;
      const dyeRadius = pkt.dyeRadius || radius;
      const color = pkt.color || [0.3, 0.85, 0.8];
      const uv = pkt.uv || [0.5, 0.5];
      const v = pkt.v || [0, 0];
      const startIdx = copyCount;
      for (let k = 0; k < symCount; k++) {
        const s = syms[k];
        let uvx = s.M[0] * uv[0] + s.M[1] * uv[1] + s.t[0];
        let uvy = s.M[2] * uv[0] + s.M[3] * uv[1] + s.t[1];
        uvx -= Math.floor(uvx);
        if (!isFrieze) uvy -= Math.floor(uvy);
        const vx = push ? (s.A[0] * v[0] + s.A[1] * v[1]) : 0;
        const vy = push ? (s.A[2] * v[0] + s.A[3] * v[1]) : 0;
        const o4 = copyCount * 4;
        splatUboBuf[OFF_Q + o4] = uvx;
        splatUboBuf[OFF_Q + o4 + 1] = uvy;
        splatUboBuf[OFF_Q + o4 + 2] = radius;
        splatUboBuf[OFF_Q + o4 + 3] = dyeRadius;
        splatUboBuf[OFF_V + o4] = vx;
        splatUboBuf[OFF_V + o4 + 1] = vy;
        splatUboBuf[OFF_V + o4 + 2] = 0;
        splatUboBuf[OFF_V + o4 + 3] = 0;
        copyCount++;
      }
      if (push) velocityCount = copyCount;
      packBatchJetHeader(splatUboBuf, OFF_COL, OFF_RNG, jetCount, color, push, startIdx, copyCount, radius, dyeRadius);
      jetCount++;
    }
    if (inkP || jetCount > 0) {
      flushChunk(inkP ? 1 : jetCount, velocityCount, velocityCount > 0);
      didAny = true;
    }
    if (inkP && layInk(ctx, inkP, queue, null)) didAny = true;
    return didAny && mode === 1;
  }

  let hasPush = false;
  const cuspGL = ctx.cuspGL;
  const cuspsForCull = (kind === 'H' && cuspGL && cuspGL.count() > 0 && Array.isArray(currentDomain.cusps))
    ? currentDomain.cusps
    : null;

  const leastPush = inkP ? leastRadiusH(currentDomain, ctx.domHx + ctx.domHy, ctx.SIM_RES, 1.15) : 0;

  if (inkP) {
    for (let qIdx = 0; qIdx < queue.length; qIdx++) {
      const pkt = queue[qIdx];
      if (!pkt || pkt.kind !== kind) continue;
      const copies = pkt.copies || [];
      const count = Math.min(MAX_SPLAT_COPIES, copies.length);
      if (count === 0 || pkt.inkOnly) continue;
      const radius = pkt.radius || currentDomain.splatRadius || 0.14;
      const dyeRadius = pkt.dyeRadius || radius;
      if (cuspsForCull && isPureCuspWell(pkt, cuspsForCull, count, dyeRadius)) continue;
      const reach = reachSinh(Math.max(radius, leastPush));
      for (let i = 0; i < count; i++) {
        const cp = copies[i];
        if (!nearPiece(currentDomain.walls, cp.q, reach)) continue;
        if (copyCount >= MAX_BATCH_COPIES) {
          flushChunk(1, copyCount, true);
          didAny = true;
          copyCount = 0;
        }
        const o4 = copyCount * 4;
        splatUboBuf[OFF_Q + o4] = cp.q[0];
        splatUboBuf[OFF_Q + o4 + 1] = cp.q[1];
        splatUboBuf[OFF_Q + o4 + 2] = cp.q[2];
        splatUboBuf[OFF_Q + o4 + 3] = radius;
        splatUboBuf[OFF_V + o4] = cp.v[0];
        splatUboBuf[OFF_V + o4 + 1] = cp.v[1];
        splatUboBuf[OFF_V + o4 + 2] = dyeRadius;
        splatUboBuf[OFF_V + o4 + 3] = cp.c || 0;
        copyCount++;
      }
    }
    if (copyCount > 0) {
      flushChunk(1, copyCount, true);
      didAny = true;
    }
    if (layInk(ctx, inkP, queue, cuspsForCull)) didAny = true;
    return didAny;
  }

  for (let qIdx = 0; qIdx < queue.length; qIdx++) {
    const pkt = queue[qIdx];
    if (!pkt || pkt.kind !== kind) continue;
    const copies = pkt.copies || [];
    const count = Math.min(MAX_SPLAT_COPIES, copies.length);
    if (count === 0) continue;
    const push = !pkt.inkOnly;
    if (inkP && (dyeOnly || !push)) continue;
    const radius = pkt.radius || currentDomain.splatRadius || 0.14;
    const dyeRadius = pkt.dyeRadius || radius;
    if (cuspsForCull && isPureCuspWell(pkt, cuspsForCull, count, dyeRadius)) continue;
    if (jetCount >= MAX_BATCH_JETS || copyCount + count > MAX_BATCH_COPIES) {
      flushChunk(jetCount, copyCount, hasPush);
      didAny = true;
      jetCount = 0;
      copyCount = 0;
      hasPush = false;
    }
    if (push && !dyeOnly) hasPush = true;
    const color = pkt.color || [0.3, 0.85, 0.8];
    const startIdx = copyCount;
    // (a copy whose push does not reach the piece: the texels past the walls are read where they come home)
    const reach = inkP ? reachSinh(Math.max(radius, leastPush)) : 0;
    for (let i = 0; i < count; i++) {
      const cp = copies[i];
      if (inkP && !nearPiece(currentDomain.walls, cp.q, reach)) continue;
      const o4 = copyCount * 4;
      splatUboBuf[OFF_Q + o4] = cp.q[0];
      splatUboBuf[OFF_Q + o4 + 1] = cp.q[1];
      splatUboBuf[OFF_Q + o4 + 2] = cp.q[2];
      splatUboBuf[OFF_Q + o4 + 3] = radius;
      splatUboBuf[OFF_V + o4] = (push && !dyeOnly) ? cp.v[0] : 0;
      splatUboBuf[OFF_V + o4 + 1] = (push && !dyeOnly) ? cp.v[1] : 0;
      splatUboBuf[OFF_V + o4 + 2] = dyeRadius;
      // (a colour symmetry: the permutation of the inks this copy lays its ink under, color-sym.js; 0 is none)
      splatUboBuf[OFF_V + o4 + 3] = cp.c || 0;
      copyCount++;
    }
    packBatchJetHeader(splatUboBuf, OFF_COL, OFF_RNG, jetCount, color, push, startIdx, copyCount, radius, dyeRadius);
    jetCount++;
  }
  if (jetCount > 0) {
    flushChunk(jetCount, copyCount, hasPush);
    didAny = true;
  }
  if (inkP && layInk(ctx, inkP, queue, cuspsForCull)) didAny = true;
  return didAny;
}

// What the sphere's step hands its levers (src/plan-fluid-step.js), and what they give back: records made once and
// filled before each call, so that a step allocates nothing for them.
const sphereStepS = {
  childCoveredS: false, sphereChildDeep: false, forceStep: false, kItersS: undefined, dt: 0, stepOpts: null, kAdvS: undefined,
  gpuHot: false, stepCount: 0,
};
const sphereStepOut = {
  tabletTouchS: false, tabletSphereCadence: false, runParentSphereStep: false, parentSphereIters: undefined, parentSphereDt: 0,
  parentAdvS: undefined,
};
const sphereKnobItersS = { kd: undefined, rawK: 0, kItersS: undefined, PRESSURE_ITERS: 0, simFaceRes: 0 };
const sphereAdvectS = { stepOpts: null, kdAdvS: undefined, dyeFaceRes: 0, dyeAdvectKnob: undefined };
const sphereHeldSplatCapS = { tabletSphereCadence: false };
const sphereChildStaggerS = {
  sphereChildDeep: false, runParentSphereStep: false, forceStep: false, playOrPaint: false, sphereMustStep: false, stepCount: 0,
  gpuHot: false,
};
const sphereChildS = {
  kItersS: undefined, tierNow: 0, tabletTouchS: false, mAlpha: 0, kAdvS: undefined, lastShut: null, gpuHot: false, dyeRes: 0,
};
const sphereChildOut = { childItersS: 0, childAdvectS: undefined };

function stepSphereFrame(ctx, dt, stepOpts, state) {
  const sg = ctx.ensureSphereGL();
  if (!sg || (typeof sg.isReady === 'function' && !sg.isReady())) return false;
  const { isPlaying, isPainting, playOrPaint, surrogateOn, mAlpha, tierNow, forceStep } = state;
  const { splatQueue, pendingParentSphereSplats, pendingTransitions, perfHooks } = ctx;
  // (the step's view of the device: its GL context's, under the class the call names where it names one)
  const devS = withClass(ctx.devGl, stepOpts && stepOpts.gpuClass);
  const isZoomingS = !!(stepOpts && stepOpts.zooming);
  const swipeFastS = !isZoomingS && !playOrPaint && !!(stepOpts && stepOpts.swipeFast);
  let kItersS = stepOpts && Number.isFinite(stepOpts.pressureIters) ? stepOpts.pressureIters : undefined;
  if (kItersS === undefined) {
    const rawK = ctx.readKnob('fluid.pressureIters');
    if (Number.isFinite(rawK)) {
      const kd = knobDefs()['fluid.pressureIters'];
      sphereKnobItersS.kd = kd;
      sphereKnobItersS.rawK = rawK;
      sphereKnobItersS.kItersS = kItersS;
      sphereKnobItersS.PRESSURE_ITERS = ctx.PRESSURE_ITERS;
      sphereKnobItersS.simFaceRes = sg.simFaceRes;
      kItersS = plan.sphereKnobIters(ctx.dev, sphereKnobItersS);
    }
  }
  const kdAdvS = knobDefs()['fluid.dyeAdvect'];
  sphereAdvectS.stepOpts = stepOpts;
  sphereAdvectS.kdAdvS = kdAdvS;
  sphereAdvectS.dyeFaceRes = sg.dyeFaceRes;
  sphereAdvectS.dyeAdvectKnob = ctx.readKnob('fluid.dyeAdvect');
  const kAdvS = plan.sphereAdvect(null, sphereAdvectS);
  const useFuseS = !!flag('fluid.fusePasses');
  const hadSplats = splatQueue.length > 0;
  const sphereZoomGL = ctx.sphereZoomGL;
  const lastViewS = ctx.lastViewS;
  const sphereSuppressed = !!(sphereZoomGL && (
    (typeof sphereZoomGL.isSuppressed === 'function' && sphereZoomGL.isSuppressed())
    || (typeof sphereZoomGL.isShutFaded === 'function' && sphereZoomGL.isShutFaded())
  ));
  const shutFadeChild = !playOrPaint && ((ctx.lastShut && ctx.lastShut.taps >= 6) || mAlpha > 0.45);
  const shutOrMotionS = !!(ctx.lastShut || mAlpha > 0);
  const hasSphereRender = !!(ctx.prevRenderInfo && ctx.prevRenderInfo.domainSeq >= 0);
  const effChildBlendS = (shutOrMotionS && hasSphereRender && typeof sphereZoomGL?.effectiveBlendWeight === 'function')
    ? sphereZoomGL.effectiveBlendWeight()
    : (sphereZoomGL ? sphereZoomGL.blendWeight() : 0);
  const childCoveredS = !!(sphereZoomGL && sphereZoomGL.isActive() && !sphereSuppressed && !shutFadeChild
    && sphereZoomGL.blendWeight() > 0.25 && (!shutOrMotionS || effChildBlendS >= 0.5) && !isPainting);
  const sphereChildDeep = !!(childCoveredS && sphereZoomGL.blendWeight() > 0.70 && (!shutOrMotionS || effChildBlendS > 0.70));
  sphereStepS.childCoveredS = childCoveredS;
  sphereStepS.sphereChildDeep = sphereChildDeep;
  sphereStepS.forceStep = forceStep;
  sphereStepS.kItersS = kItersS;
  sphereStepS.dt = dt;
  sphereStepS.stepOpts = stepOpts;
  sphereStepS.kAdvS = kAdvS;
  const gpuHotS = (stepOpts && stepOpts.seeding) ? false : ctx.gpuHot;
  sphereStepS.gpuHot = gpuHotS;
  sphereStepS.stepCount = ctx.stepCount;
  const {
    tabletTouchS, tabletSphereCadence, runParentSphereStep, parentSphereIters, parentSphereDt, parentAdvS,
  } = plan.sphereStep(devS, sphereStepS, sphereStepOut);

  let ok = true;
  if (runParentSphereStep) {
    const parentSplats = hadSplats
      ? splatQueue
      : (pendingParentSphereSplats.length ? pendingParentSphereSplats.slice() : null);
    if (perfHooks) {
      perfHooks.startSpan(ctx.spanAdvect);
      if (parentSplats && parentSplats.length) perfHooks.addCount('fluidSplats', parentSplats.length);
    }
    try {
      ok = sg.step({
        dt: parentSphereDt,
        stepClock: stepOpts?.stepClock,
        splats: parentSplats,
        velFade: ctx.velFade,
        dyeFade: ctx.dyeFade,
        curlStrength: ctx.curlStrength,
        viscosity: ctx.viscosity,
        seepRate: ctx.seepRate,
        seepCap: ctx.seepCap,
        seepReach: ctx.seepReach,
        pressureIters: parentSphereIters,
        dyeAdvect: parentAdvS,
        useFuse: useFuseS,
        motionAlpha: mAlpha,
        tier: tierNow,
        gpuClass: devS.gpuClass,
        swipeFast: swipeFastS,
        zooming: isZoomingS,
        playing: isPlaying,
        painting: isPainting,
        forceStep,
        holdClock: ctx.holdClock,
        holdRate: ctx.holdRate,
      });
      pendingParentSphereSplats.length = 0;
      ctx.setVp(0, 0);
      ctx.setLastWritten(typeof sg.lastWrittenFbo === 'function' ? sg.lastWrittenFbo() : null, !!sg.isFloat);
    } finally {
      if (perfHooks) perfHooks.endSpan(ctx.spanAdvect, ctx.finishFluidGl);
    }
  } else if (hadSplats) {
    pendingParentSphereSplats.length = 0;
    sphereHeldSplatCapS.tabletSphereCadence = tabletSphereCadence;
    const capPending = plan.sphereHeldSplatCap(null, sphereHeldSplatCapS);
    for (let i = 0; i < splatQueue.length && i < capPending; i++) {
      pendingParentSphereSplats.push(splatQueue[i]);
    }
  }
  if (hadSplats) {
    if (sphereZoomGL && sphereZoomGL.isActive()) {
      sphereZoomGL.applySplatBatch(splatQueue, { dyeOnly: state.dyeOnly });
    }
    splatQueue.length = 0;
    ctx.wake(18);
  }
  if (sphereZoomGL && sphereZoomGL.isActive()) {
    const sParentTex = typeof sg.dyeTex === 'function' ? sg.dyeTex() : null;
    const sParentVelTex = typeof sg.velTex === 'function' ? sg.velTex() : null;
    if (lastViewS && !lastViewS.synced) {
      syncPendingChild(sphereZoomGL, lastViewS, ctx.currentDomain, {
        B: lastViewS.B, wantHalfR: lastViewS.wantHalfR, zoom: lastViewS.zoom, parentPpt: lastViewS.parentPpt,
        parentVelTex: sParentVelTex, parentDyeTex: sParentTex, simTime: ctx.simTime, dt,
        forceFadeOut: !!lastViewS.forceFadeOut, suppress: !!lastViewS.suppress, dyeOnly: state.dyeOnly,
      }, pendingTransitions);
    }
    // At one scale the window reuses the parent's velocity. It has no
    // pressure solve to stagger, and holding the dye on a parent update
    // would make the centre pause every fourth or sixth draw.
    const sphereMustStep = (!ctx.multiscale && !!sParentVelTex) ||
      (typeof sphereZoomGL.needsStep === 'function' && sphereZoomGL.needsStep());
    sphereChildStaggerS.sphereChildDeep = sphereChildDeep;
    sphereChildStaggerS.runParentSphereStep = runParentSphereStep;
    sphereChildStaggerS.forceStep = forceStep;
    sphereChildStaggerS.playOrPaint = playOrPaint;
    sphereChildStaggerS.sphereMustStep = sphereMustStep;
    sphereChildStaggerS.stepCount = ctx.stepCount;
    sphereChildStaggerS.gpuHot = gpuHotS;
    const staggerSkipChild = plan.sphereChildStagger(null, sphereChildStaggerS);
    if (sphereSuppressed) {
      sphereZoomGL.step({ suppress: true });
    } else if (staggerSkipChild) {
      ctx.skippedSphereChildDt = Math.min(1 / 20, ctx.skippedSphereChildDt + dt);
    } else if (sphereZoomGL.isActive()) {
      sphereChildS.kItersS = kItersS;
      sphereChildS.tierNow = tierNow;
      sphereChildS.tabletTouchS = tabletTouchS;
      sphereChildS.mAlpha = mAlpha;
      sphereChildS.kAdvS = kAdvS;
      sphereChildS.lastShut = ctx.lastShut;
      sphereChildS.gpuHot = gpuHotS;
      sphereChildS.dyeRes = sphereZoomGL.dyeRes;
      const { childItersS, childAdvectS } = plan.sphereChild(devS, sphereChildS, sphereChildOut);
      const childStepDt = ctx.skippedSphereChildDt > 0 ? Math.min(1 / 20, dt + ctx.skippedSphereChildDt) : dt;
      ctx.skippedSphereChildDt = 0;
      const advanced = sphereZoomGL.step({
        dt: childStepDt, simTime: ctx.simTime, velFade: ctx.velFade, dyeFade: ctx.dyeFade,
        curlStrength: ctx.curlStrength, viscosity: ctx.viscosity,
        parentDyeTex: sParentTex, parentVelTex: sParentVelTex, parentSimRes: sg.simFaceRes,
        parentStepped: !!(runParentSphereStep && ok),
        dyeAdvect: childAdvectS, pressureIters: childItersS, dyeOnly: state.dyeOnly,
      });
      if (advanced && !state.dyeOnly) recordZoomStep(stepOpts?.stepClock, childStepDt);
      ctx.setVp(0, 0);
    }
  }
  ctx.decayEnergy(dt);
  ctx.stepCount++;
  return ok;
}

function recordZoomStep(clock, dt) {
  if (!clock || !(dt > 0)) return;
  clock.childMs += dt * 1000;
  clock.childSteps++;
}

function stepTwoDChild(ctx, child, dt, dyeAdvect, pressureIters, dyeOnly, trackLastWritten, clock) {
  const advanced = child.step({
    jetRadius: ctx.jetRadius,
    dt, simTime: ctx.simTime, velFade: ctx.velFade, dyeFade: ctx.dyeFade,
    curlStrength: ctx.curlStrength, viscosity: ctx.viscosity,
    parentVelTex: ctx.velFbo.read, parentDyeTex: ctx.dyeFbo.read, parentDyeRes: ctx.DYE_RES,
    dyeAdvect, pressureIters, dyeOnly,
    // ("Time + Color" with a time reversal: the copies that run backwards, where the window takes the piece's ink)
    turn: typeof ctx.turnMark === 'function' ? ctx.turnMark() : null,
  });
  if (advanced && !dyeOnly) recordZoomStep(clock, dt);
  ctx.setVp(0, 0);
  if (trackLastWritten) ctx.setLastWritten(child.lastWrittenFbo() || ctx.dyeFbo.read.fbo, ctx.simIsFloat);
}

// What the 2D step hands its levers (src/plan-fluid-step.js), and what they give back: records made once and filled
// before each call, so that a step allocates nothing for them.
const motionGatesS = {
  playOrPaint: false, stepOpts: null, isZooming: false, gpuHot: false, tierNow: 0, fluidSwipeSurrogate: true, surrogateOn: true,
  mAlpha: 0, fastTouchDragActive: false,
};
const motionGatesOut = { fastTouchDragActive: false, disableTier0Surrogate: false, swipeSurrogateActive: false };
const heldChildItersS = { tierNow: 0 };
const parentStepS = {
  stepOpts: null, pressureItersKnob: undefined, PRESSURE_ITERS: 0, playOrPaint: false, surrogateOn: true, disableTier0Surrogate: false,
  mAlpha: 0, swipeSurrogateActive: false, kdIters2D: undefined, kdAdv2D: undefined, tierNow: 0, currentDomain: null,
  lastRenderChart: undefined, lastShut: null, lastCanvasW: 0, lastCanvasH: 0, cuspCount: 0, SIM_RES: 0, DYE_RES: 0, gpuHot: false,
  activeZoomChild: false, wallCount2D: 0, BASE_SIM_RES: 0, stepRateKnob: undefined, dyeAdvectKnob: undefined,
};
const parentStepOut = {
  kIters: undefined, pressureIters: 0, highMotion: false, holdChildPde: false, tabletTouch: false, childIters2D: 0,
  dyeAdvect: undefined, childDyeAdvect: undefined,
};
const sparksOnS = { tierNow: 0, sparksOk: false };
const cuspStepS = {
  kIters: undefined, anyCuspZoomed: false, cuspCount: 0, stepOpts: null, cuspDeferUnderHyp: false, dyeOnly: false, highMotion: false,
  tierNow: 0, dyeAdvect: undefined,
};
const cuspStepOut = { multiCuspIters: 0, cuspAdvect: undefined };
const hypChildHalfCadenceS = {
  gpuHot: false, playOrPaint: false, mAlpha: 0, hypMustStep: false, swipeSurrogateActive: false, lastShut: null, stepCount: 0,
};
const hypChildItersS = { wallCount2D: 0, gpuHot: false, tabletTouch: false, cuspCount: 0, lastRenderChart: undefined, childIters2D: 0 };
const hypChildItersOut = { highWallH: false, hypIters: 0 };
const hypChildAdvectS = {
  dyeOnly: false, highMotion: false, highWallH: false, tierNow: 0, mAlpha: 0, childDyeAdvect: undefined, multiscale: false,
  lastShut: null, dyeRes: 0,
};
const flatChildAdvectS = { dyeOnly: false, highMotion: false, tierNow: 0, childDyeAdvect: undefined };

function stepTwoDFrame(ctx, dt, stepOpts, state) {
  if (!ctx.ensure2DResources()) return false;
  ctx.setPassState();

  const gl = ctx.gl;
  const currentDomain = ctx.currentDomain;
  const { splatQueue, pendingTransitions, perfHooks, cuspState, sparks } = ctx;
  const { playOrPaint, surrogateOn, mAlpha, tierNow, forceStep, dyeOnly } = state;
  // (the step's view of the device: its GL context's, under the class the call names where it names one)
  const devNow = withClass(ctx.devGl, stepOpts && stepOpts.gpuClass);
  const isZooming = !!(stepOpts && stepOpts.zooming);
  const gpuHot = (stepOpts && stepOpts.seeding) ? false : !!ctx.gpuHot;
  motionGatesS.playOrPaint = playOrPaint;
  motionGatesS.stepOpts = stepOpts;
  motionGatesS.isZooming = isZooming;
  motionGatesS.gpuHot = gpuHot;
  motionGatesS.tierNow = tierNow;
  // A delayed generator compares this field to the one on the other
  // side of the turn. Combining two Jets ticks advances the right total
  // time but changes advection and the history sampled by the solver.
  // Keep the ordinary motion quality caps, and skip only the half-rate
  // shortcut on grids that actually have a nonzero time shift.
  const delayed = !currentDomain.frieze && !currentDomain.rosette &&
    currentDomain.tc?.hold?.list?.some(g => g.parts > 0);
  motionGatesS.fluidSwipeSurrogate = !delayed && flag('fluid.swipeSurrogate');
  motionGatesS.surrogateOn = surrogateOn;
  motionGatesS.mAlpha = mAlpha;
  motionGatesS.fastTouchDragActive = ctx.fastTouchDragActive;
  const { disableTier0Surrogate, swipeSurrogateActive, fastTouchDragActive } = plan.motionGatesNext(devNow, motionGatesS, motionGatesOut);
  ctx.fastTouchDragActive = fastTouchDragActive;
  ctx.lastSwipeSurrogateActive = swipeSurrogateActive;
  if (swipeSurrogateActive) ctx.swipeSurrogateFrames++;

  const hypZoomGL = ctx.hypZoomGL;
  const zoomGL = ctx.zoomGL;
  if (swipeSurrogateActive && !forceStep && (ctx.surrogate2DTick++ & 1) === 1) {
    const skipDt = (stepOpts && Number.isFinite(stepOpts.fullDt)) ? Math.max(dt, stepOpts.fullDt) : dt;
    ctx.surrogate2DAccumDt = Math.min(1 / 20, ctx.surrogate2DAccumDt + skipDt);
    state.surrogateSkipped = true;
    // queueSplat already reserves both ticks for Time + Color. Trimming here
    // would discard the first source family on every other swipe tick.
    if (splatQueue.length > 48 && !currentDomain?.jetPacketsPerStep && !currentDomain?.tc?.jetPacketsPerStep) splatQueue.splice(0, splatQueue.length - 48);
    const modeEarly = ctx.modeOfDomain(currentDomain);
    const childZoom = modeEarly === 0 ? hypZoomGL : (modeEarly === 1 ? zoomGL : null);
    if (childZoom && childZoom.isActive()) {
      let cuspFullCovEarly = false;
      if (modeEarly === 0 && cuspState && ctx.cuspGL && ctx.cuspGL.count() > 0 && cuspState.visCov60 && anyCuspZoomedState(cuspState, ctx.cuspGL.count())) {
        for (let ci = 0; ci < Math.min(4, ctx.cuspGL.count()); ci++) {
          if (cuspState.visCov60[ci] >= 0.95) { cuspFullCovEarly = true; break; }
        }
      }
      const childFaded = modeEarly === 0
        ? (cuspFullCovEarly || (Number.isFinite(ctx.lastHypEffBlend) && ctx.lastHypEffBlend < 0.03 && !playOrPaint && (!!ctx.lastShut || mAlpha > 0.25)))
        : !!((ctx.lastViewE && ctx.lastViewE.suppress) || (typeof childZoom.isSuppressed === 'function' && childZoom.isSuppressed()));
      if (!childFaded) {
        const waited = modeEarly === 0 ? ctx.skippedHypChildDt : ctx.skippedFlatChildDt;
        const childDt = waited > 0 ? Math.min(1 / 20, dt + waited) : dt;
        if (modeEarly === 0) ctx.skippedHypChildDt = 0;
        else ctx.skippedFlatChildDt = 0;
        heldChildItersS.tierNow = tierNow;
        stepTwoDChild(
          ctx, childZoom, childDt, 'semilag',
          plan.heldChildIters(devNow, heldChildItersS),
          dyeOnly, false, stepOpts?.stepClock
        );
        ctx.surrogateChildStepped = true;
      } else if (modeEarly === 0 && !cuspFullCovEarly) {
        ctx.skippedHypChildDt = Math.min(1 / 20, ctx.skippedHypChildDt + dt);
      }
    }
    ctx.decayEnergy(dt);
    ctx.stepCount++;
    return modeEarly >= 0;
  }

  const effDt2D = ctx.surrogate2DAccumDt > 0 ? Math.min(1 / 20, dt + ctx.surrogate2DAccumDt) : dt;
  ctx.surrogate2DAccumDt = 0;
  const childSteppedOdd = !!ctx.surrogateChildStepped;
  ctx.surrogateChildStepped = false;
  const childBaseDt2D = childSteppedOdd ? dt : effDt2D;

  const kdIters2D = knobDefs()['fluid.pressureIters'];
  const kdAdv2D = knobDefs()['fluid.dyeAdvect'];
  const cuspGL = ctx.cuspGL;
  const cuspCount = cuspGL ? cuspGL.count() : 0;
  const wallCount2D = currentDomain.walls ? currentDomain.walls.length : 0;
  const activeZoomChild = (hypZoomGL && hypZoomGL.isActive()) || (zoomGL && zoomGL.isActive());
  parentStepS.stepOpts = stepOpts;
  parentStepS.pressureItersKnob = ctx.readKnob('fluid.pressureIters');
  parentStepS.PRESSURE_ITERS = ctx.PRESSURE_ITERS;
  parentStepS.playOrPaint = playOrPaint;
  parentStepS.surrogateOn = surrogateOn;
  parentStepS.disableTier0Surrogate = disableTier0Surrogate;
  parentStepS.mAlpha = mAlpha;
  parentStepS.swipeSurrogateActive = swipeSurrogateActive;
  parentStepS.kdIters2D = kdIters2D;
  parentStepS.kdAdv2D = kdAdv2D;
  parentStepS.tierNow = tierNow;
  parentStepS.currentDomain = currentDomain;
  parentStepS.lastRenderChart = ctx.lastRenderChart;
  parentStepS.lastShut = ctx.lastShut;
  parentStepS.lastCanvasW = ctx.lastCanvasW;
  parentStepS.lastCanvasH = ctx.lastCanvasH;
  parentStepS.cuspCount = cuspCount;
  parentStepS.SIM_RES = ctx.SIM_RES;
  parentStepS.DYE_RES = ctx.DYE_RES;
  parentStepS.gpuHot = gpuHot;
  parentStepS.activeZoomChild = activeZoomChild;
  parentStepS.wallCount2D = wallCount2D;
  parentStepS.BASE_SIM_RES = ctx.BASE_SIM_RES;
  parentStepS.stepRateKnob = ctx.readKnob('fluid.stepRate');
  parentStepS.dyeAdvectKnob = ctx.readKnob('fluid.dyeAdvect');
  const {
    kIters, pressureIters: rawPressureIters, highMotion, holdChildPde, tabletTouch, childIters2D, dyeAdvect, childDyeAdvect,
  } = plan.parentStep(devNow, parentStepS, parentStepOut);
  const pressureIters = (stepOpts && Number.isFinite(stepOpts.pressureSubstepScale))
    ? Math.max(4, Math.ceil(rawPressureIters * stepOpts.pressureSubstepScale))
    : rawPressureIters;
  const cuspCadence = ctx.readCuspCadence(stepOpts);
  ctx.lastCuspCadence = cuspCadence;
  const useBatchSplat = !!flag('fluid.batchSplat');
  const useFuse = !!flag('fluid.fusePasses');
  const mode = ctx.modeOfDomain(currentDomain);
  const velOnlySubstep = !!(stepOpts && stepOpts.velOnlySubstep);
  // A frame of the fluid longer than a fiftieth of a second (a screen that draws under sixty pictures a second),
  // in its first half. The window's dye then waits for the second half and is carried once, by the whole frame:
  // a stream's ink is laid once a frame, along the one way that its flow says the dye went since the last lay
  // (zStreamNozzle), and two carries between two lays go a way of two legs. At a sixtieth the two ways differ by
  // less than the ribbon's side is wide, and two short carries keep the older ink truer; at a thirtieth the piece
  // a lay drew ended beside the piece before it, a notch to a frame (STREAM_INK.late).
  const longFrameFirstHalf = velOnlySubstep && !ctx.multiscale && Number.isFinite(stepOpts.fullDt) && stepOpts.fullDt > LONG_FRAME_S;
  const hasCuspsOnDomain = mode === 0 && cuspCount > 0;
  const cuspReady = hasCuspsOnDomain && (!cuspGL.isReady || cuspGL.isReady(true));
  const cuspBypassed = !cuspReady || cuspCadence === 'off' || (cuspCadence === 'zoom' && !anyCuspZoomedState(cuspState, cuspCount));
  const hasActiveCusps = cuspReady && !cuspBypassed;
  if (mode >= 0 && typeof ctx.mark2DFbosDirty === 'function') ctx.mark2DFbosDirty();
  const sliderActive = !!(stepOpts && stepOpts.sliderActive);
  const cuspPacing = hasActiveCusps
    ? buildCuspPacingState(cuspState, effDt2D, cuspCount, cuspCadence, highMotion, holdChildPde && ctx.dev.isPhone, !!ctx.lastViewH, sliderActive, ctx.dev.isTouch)
    : null;
  const anyCuspZoomedNow = hasActiveCusps ? anyCuspZoomedState(cuspState, cuspCount) : false;
  const cuspVisibleNow = hasActiveCusps ? (cuspState.warmupFrames <= 2 || anyCuspVisibleState(cuspState, cuspCount)) : false;
  const hypChildActiveNow = mode === 0 && !!(hypZoomGL && hypZoomGL.isActive());
  const cuspDeferUnderHyp = hasActiveCusps && hypChildActiveNow && !anyCuspZoomedNow && cuspState.warmupFrames > 2 && !(stepOpts && Number.isFinite(stepOpts.pressureIters));
  if (cuspPacing && cuspDeferUnderHyp && !forceStep) {
    const nC = Math.min(4, cuspCount);
    // Keep each cusp's two dye updates and one velocity solve per four
    // steps, but put the expensive pressure solves on different frames.
    for (let ci = 0; ci < nC; ci++) {
      const pc = cuspPacing[ci];
      if (!pc) continue;
      const phase = (cuspState.tick - ci) & 3;
      pc.stepDye = cuspVisibleNow && (phase & 1) === 0;
      pc.stepVel = cuspVisibleNow && phase === 0;
      if (pc.stepDye) pc.dtDye = Math.min(1 / 20, effDt2D * 2);
      if (pc.stepVel) { pc.dtVel = Math.min(1 / 20, effDt2D * 4); pc.velScale = 4; }
    }
  }
  if (hasActiveCusps) {
    cuspState.tick++;
    cuspState.warmupFrames++;
  }

  if (splatQueue.length > 0) {
    sparksOnS.tierNow = tierNow;
    sparksOnS.sparksOk = sparks.isOk();
    if (plan.sparksOn(null, sparksOnS)) {
      for (let i = 0; i < splatQueue.length; i++) {
        if (splatQueue[i].sparks > 0) sparks.spawn(splatQueue[i]);
      }
    }
    if (perfHooks) {
      perfHooks.startSpan(ctx.spanSplat);
      perfHooks.addCount('fluidSplats', splatQueue.length);
    }
    try {
      const velOnly = !!(stepOpts && stepOpts.velOnlySubstep);
      if (useBatchSplat) {
        applySplatBatch(ctx, splatQueue, useFuse, dyeOnly, velOnly);
        if (!useFuse) {
          if (!dyeOnly) runSyncVel(ctx);
          if (!velOnly) runSyncDye(ctx);
        }
      } else {
        for (let i = 0; i < splatQueue.length; i++) {
          applySplatPacket(ctx, splatQueue[i], dyeOnly, velOnly);
        }
        if (!dyeOnly) runSyncVel(ctx);
        if (!velOnly) runSyncDye(ctx);
      }
      if (hasActiveCusps) {
        if (useBatchSplat && typeof cuspGL.applySplatBatch === 'function') {
          cuspGL.applySplatBatch(splatQueue, { useFuse, pacing: cuspPacing });
        } else {
          for (let i = 0; i < splatQueue.length; i++) {
            cuspGL.applySplatPacket(splatQueue[i], { useFuse });
          }
        }
        ctx.setPassState();
        ctx.setVp(0, 0);
        if (typeof cuspGL.lastWrittenFbo === 'function') {
          ctx.setLastWritten(cuspGL.lastWrittenFbo() || ctx.lastWrittenFbo, ctx.simIsFloat);
        }
      }
      // The child borrows parent velocity in one-scale mode. A velocity-only
      // substep then needs no splat at all. Both steps still advect the dye.
      const child = mode === 0 ? hypZoomGL : zoomGL;
      if (child && child.isActive() && (!velOnly || ctx.multiscale)) {
        child.applySplatBatch(splatQueue, {
          cusps: mode === 0 && cuspGL && cuspGL.count() > 0 && Array.isArray(currentDomain.cusps) ? currentDomain.cusps : null,
          dyeOnly,
          velOnly,
          ink: useBatchSplat && ctx.inkLaid ? ctx.ink : null,
        });
        // The child sets gl.viewport directly, outside the parent blit cache.
        ctx.setVp(0, 0);
      }
      splatQueue.length = 0;
      ctx.wake(18);
    } finally {
      if (perfHooks) perfHooks.endSpan(ctx.spanSplat, ctx.finishFluidGl);
    }
  }

  const SIM_RES = ctx.SIM_RES;
  const DYE_RES = ctx.DYE_RES;
  const velFbo = ctx.velFbo;
  const dyeFbo = ctx.dyeFbo;
  const dyeTmpFbo = ctx.dyeTmpFbo;
  const pressureFbo = ctx.pressureFbo;
  const vt2D = resolveViscosityTuning({
    velFade: ctx.velFade,
    curl: ctx.curlStrength,
    viscosity: ctx.viscosity,
    simRes: SIM_RES,
  });

  if (!dyeOnly) {
    if (perfHooks) perfHooks.startSpan(ctx.spanPressure);
    try {
      // ("Time + Color" on a flat or a hyperbolic surface: the flow is drawn towards the film that has the
      // assignment's law, and then given the piece's own symmetries again. fluid-hold-gl.js)
      const holdDt = (stepOpts && Number.isFinite(stepOpts.holdDt)) ? stepOpts.holdDt : effDt2D;
      if (!velOnlySubstep && typeof ctx.holdStep === 'function' && ctx.holdStep(holdDt)) { ctx.setPassState(); runSyncVel(ctx); }
      // ("Time + Color" with a time reversal: the copies whose value turns time round take the flow of the film run
      // backwards, so that the fluid of the others feels it across the walls. fluid-turn-gl.js)
      if (!velOnlySubstep && typeof ctx.turnFlow === 'function' && ctx.turnFlow()) ctx.setPassState();
      let u = prep2D(ctx, ctx.curlP, SIM_RES);
      gl.uniform1i(u.uVelocity, velFbo.read.attach(0));
      ctx.blit(ctx.curlFbo.fbo, SIM_RES, SIM_RES);

      u = prep2D(ctx, ctx.vorticityP, SIM_RES);
      gl.uniform1i(u.uVelocity, velFbo.read.attach(0));
      gl.uniform1i(u.uCurl, ctx.curlFbo.attach(1));
      bindFuseFold(gl, u, 'uFoldSim', ctx.foldSimFbo, 2, useFuse);
      gl.uniform1f(u.uCurlStrength, vt2D.curl);
      const effVelSmooth = vt2D.velSmooth > 1e-4
        ? Math.min(0.25, 1 - Math.pow(1 - Math.min(0.25, vt2D.velSmooth), effDt2D * 60.0))
        : 0;
      if (u.uVelSmooth != null) gl.uniform1f(u.uVelSmooth, effVelSmooth);
      gl.uniform1f(u.uDt, effDt2D);
      blitSwap(ctx, velFbo, SIM_RES);
      if (!useFuse) runSyncVel(ctx);

      u = prep2D(ctx, ctx.divP, SIM_RES);
      gl.uniform1i(u.uVelocity, velFbo.read.attach(0));
      ctx.blit(ctx.divFbo.fbo, SIM_RES, SIM_RES);

      if (!useFuse) {
        u = prep2D(ctx, ctx.ensureClearP(), SIM_RES, false);
        gl.uniform1i(u.uPressure, pressureFbo.read.attach(0));
        gl.uniform1f(u.uValue, 0.8);
        blitSwap(ctx, pressureFbo, SIM_RES);
      }

      u = prep2D(ctx, ctx.pressureP, SIM_RES);
      gl.uniform1i(u.uDivergence, ctx.divFbo.attach(1));
      bindFuseFold(gl, u, 'uFoldSim', ctx.foldSimFbo, 2, useFuse);
      for (let i = 0; i < pressureIters; i++) {
        if (u.uPrevScale != null) gl.uniform1f(u.uPrevScale, (useFuse && i === 0) ? 0.8 : 1.0);
        gl.uniform1i(u.uPressure, pressureFbo.read.attach(0));
        blitSwap(ctx, pressureFbo, SIM_RES);
      }

      u = prep2D(ctx, ctx.gradSubP, SIM_RES);
      gl.uniform1i(u.uPressure, pressureFbo.read.attach(0));
      gl.uniform1i(u.uVelocity, velFbo.read.attach(1));
      bindFuseFold(gl, u, 'uFoldSim', ctx.foldSimFbo, 2, useFuse);
      blitSwap(ctx, velFbo, SIM_RES);
      if (!useFuse) runSyncVel(ctx);
    } finally {
      if (perfHooks) perfHooks.endSpan(ctx.spanPressure, ctx.finishFluidGl);
    }
  }

  if (perfHooks) perfHooks.startSpan(ctx.spanAdvect);
  try {
    if (!dyeOnly) {
      const u = prep2D(ctx, ctx.advectVelP, SIM_RES);
      gl.uniform1i(u.uVelocity, velFbo.read.attach(0));
      bindFuseFold(gl, u, 'uFoldSim', ctx.foldSimFbo, 1, useFuse);
      gl.uniform1f(u.uDt, effDt2D);
      gl.uniform1f(u.uDissip, Math.pow(vt2D.velFade, effDt2D * 60.0));
      blitSwap(ctx, velFbo, SIM_RES);
      if (!useFuse) runSyncVel(ctx);
    }

    const dyeDissip = Math.pow(ctx.dyeFade, effDt2D * 60.0);
    const effDyeAdvect = dyeOnly ? 'semilag' : dyeAdvect;
    const dyeAdvectDt = dyeOnly ? 0.0 : effDt2D;
    const effSeep = (!dyeOnly && ctx.seepRate > 0 && ctx.seepCap > 0) ? (1.0 - Math.pow(1.0 - ctx.seepRate, effDt2D * 60.0)) : 0.0;
    const reachScaled = Math.max(1, Math.round((ctx.seepReach * DYE_RES) / 512));

    const advectDyeP = ctx.advectDyeP;
    const macCormackDyeP = ctx.macCormackDyeP;
    const advectTarget = effDyeAdvect === 'semilag'
      ? dyeFbo.write.fbo
      : (useFuse ? dyeTmpFbo.fbo : dyeFbo.write.fbo);
    runDyeAdvectPass(
      ctx, advectDyeP, dyeFbo.read, null, 2, useFuse, dyeAdvectDt,
      effDyeAdvect === 'semilag' ? dyeDissip : 1.0,
      (effDyeAdvect === 'semilag' && useFuse) ? effSeep : 0.0,
      reachScaled, advectTarget
    );
    if (effDyeAdvect === 'semilag') {
      dyeFbo.swap();
    } else if (useFuse) {
      runDyeAdvectPass(ctx, macCormackDyeP, dyeFbo.read, dyeTmpFbo, 3, true, effDt2D, dyeDissip, effSeep, reachScaled, dyeFbo.write.fbo);
      dyeFbo.swap();
    } else {
      const u = prep2D(ctx, ctx.ensureSyncDyeP(), DYE_RES);
      gl.uniform1i(u.uDye, dyeFbo.write.attach(0));
      gl.uniform1i(u.uFoldDye, ctx.foldDyeFbo.attach(1));
      gl.uniform1i(u.uMode, mode);
      ctx.blit(dyeTmpFbo.fbo, DYE_RES, DYE_RES);

      runDyeAdvectPass(ctx, macCormackDyeP, dyeFbo.read, dyeTmpFbo, -1, false, effDt2D, dyeDissip, 0.0, reachScaled, dyeFbo.write.fbo);
      dyeFbo.swap();
    }

    if (!useFuse && effSeep > 0) {
      const u = prep2D(ctx, ctx.ensureSeepDyeP(), DYE_RES);
      gl.uniform1i(u.uDye, dyeFbo.read.attach(0));
      bindFuseFold(gl, u, 'uFoldDye', ctx.foldDyeFbo, 1, false);
      gl.uniform1i(u.uMode, mode);
      gl.uniform1f(u.uRate, effSeep);
      gl.uniform1f(u.uCap, ctx.seepCap);
      gl.uniform1i(u.uReach, reachScaled);
      blitSwap(ctx, dyeFbo, DYE_RES);
    }

    if (!useFuse) runSyncDye(ctx);

    // ("Time + Color" with a time reversal: the ink of the copies whose value turns time round is the film's, run
    // backwards; and the fluid as it is now is kept for the film. fluid-turn-gl.js)
    if (!velOnlySubstep && typeof ctx.turnInk === 'function') { ctx.turnInk(); ctx.setPassState(); }

    // The predictor and corrector together advance the dye once.
    if (stepOpts?.stepClock && dyeAdvectDt > 0) {
      stepOpts.stepClock.ms += dyeAdvectDt * 1000;
      stepOpts.stepClock.steps++;
    }
    if (!velOnlySubstep) {
      const sparkDt = (stepOpts && Number.isFinite(stepOpts.sparkDt)) ? stepOpts.sparkDt : effDt2D;
      if (tierNow < 2) sparks.step(sparkDt);
      else sparks.leave(sparkDt);
    }

    if (hasActiveCusps) {
      const anyCuspZoomed = anyCuspZoomedNow;
      cuspStepS.kIters = kIters;
      cuspStepS.anyCuspZoomed = anyCuspZoomed;
      cuspStepS.cuspCount = cuspCount;
      cuspStepS.stepOpts = stepOpts;
      cuspStepS.cuspDeferUnderHyp = cuspDeferUnderHyp;
      cuspStepS.dyeOnly = dyeOnly;
      cuspStepS.highMotion = highMotion;
      cuspStepS.tierNow = tierNow;
      cuspStepS.dyeAdvect = dyeAdvect;
      const { multiCuspIters, cuspAdvect } = plan.cuspStep(ctx.dev, cuspStepS, cuspStepOut);
      cuspGL.step(effDt2D, velFbo.read, dyeFbo.read, DYE_RES, {
        useFuse,
        pressureIters: multiCuspIters,
        dyeAdvect: cuspAdvect,
        pacing: cuspPacing,
      });
      ctx.setVp(0, 0);
      ctx.setLastWritten((typeof cuspGL.lastWrittenFbo === 'function' && cuspGL.lastWrittenFbo()) || dyeFbo.read.fbo, ctx.simIsFloat);
    }
    if (mode === 0 && hypZoomGL && hypZoomGL.isActive()) {
      if (velOnlySubstep && !ctx.multiscale && (longFrameFirstHalf || ctx.isPowerVrD || devNow.gpuClass === 'tablet_high' || (hypZoomGL.dyeRes >= 2048 && (!!ctx.lastShut || mAlpha > 0.10)))) {
        ctx.skippedHypChildDt = Math.min(1 / 20, ctx.skippedHypChildDt + childBaseDt2D);
      } else {
        const lvH = ctx.lastViewH;
        if (lvH && !lvH.synced) {
          syncPendingChild(hypZoomGL, lvH, currentDomain, {
            M: lvH.M, C: lvH.C, Cinv: lvH.Cinv, wantHalfR: lvH.wantHalfR, zoom: lvH.zoom, parentPpt: lvH.parentPhysPpt,
            enterPpt: lvH.enterPpt, exitPpt: lvH.exitPpt, isUhp: !!lvH.isUhp, isBand: !!lvH.isBand,
            winMode: lvH.winMode || 0, winCenter: lvH.winCenter || null, winHalf: lvH.winHalf || null, feather: lvH.feather || 0.085,
            parentVelTex: velFbo.read, parentDyeTex: dyeFbo.read, parentDyeRes: DYE_RES, simTime: ctx.simTime, dt: childBaseDt2D,
            forceFadeOut: !!lvH.forceFadeOut, dyeOnly,
          }, pendingTransitions);
        }
        let cuspFullCov = false;
        if (hasActiveCusps && anyCuspZoomedState(cuspState, cuspCount) && cuspState.visCov60) {
          for (let ci = 0; ci < Math.min(4, cuspCount); ci++) {
            if (cuspState.visCov60[ci] >= 0.95) { cuspFullCov = true; break; }
          }
        }
        const hypMustStep = typeof hypZoomGL.needsStep === 'function' && hypZoomGL.needsStep();
        const hypFadedOut = Number.isFinite(ctx.lastHypEffBlend)
          && ctx.lastHypEffBlend < 0.03
          && !playOrPaint
          && (!!ctx.lastShut || mAlpha > 0.25);
        hypChildHalfCadenceS.gpuHot = gpuHot;
        hypChildHalfCadenceS.playOrPaint = playOrPaint;
        hypChildHalfCadenceS.mAlpha = mAlpha;
        hypChildHalfCadenceS.hypMustStep = hypMustStep;
        hypChildHalfCadenceS.swipeSurrogateActive = swipeSurrogateActive;
        hypChildHalfCadenceS.lastShut = ctx.lastShut;
        hypChildHalfCadenceS.stepCount = ctx.stepCount;
        const hypSkipHotStep = plan.hypChildHalfCadence(null, hypChildHalfCadenceS);
        if ((hypFadedOut || hypSkipHotStep) && !forceStep) {
          ctx.skippedHypChildDt = Math.min(1 / 20, ctx.skippedHypChildDt + childBaseDt2D);
        } else if (hypZoomGL.isActive() && !cuspFullCov) {
          const hypStepDt = ctx.skippedHypChildDt > 0 ? Math.min(1 / 20, childBaseDt2D + ctx.skippedHypChildDt) : childBaseDt2D;
          ctx.skippedHypChildDt = 0;
          hypChildItersS.wallCount2D = wallCount2D;
          hypChildItersS.gpuHot = gpuHot;
          hypChildItersS.tabletTouch = tabletTouch;
          hypChildItersS.cuspCount = cuspCount;
          hypChildItersS.lastRenderChart = ctx.lastRenderChart;
          hypChildItersS.childIters2D = childIters2D;
          const { highWallH, hypIters } = plan.hypChildIters(ctx.dev, hypChildItersS, hypChildItersOut);
          hypChildAdvectS.dyeOnly = dyeOnly;
          hypChildAdvectS.highMotion = highMotion;
          hypChildAdvectS.highWallH = highWallH;
          hypChildAdvectS.tierNow = tierNow;
          hypChildAdvectS.mAlpha = mAlpha;
          hypChildAdvectS.childDyeAdvect = childDyeAdvect;
          hypChildAdvectS.multiscale = ctx.multiscale;
          hypChildAdvectS.lastShut = ctx.lastShut;
          hypChildAdvectS.dyeRes = hypZoomGL.dyeRes;
          const hypAdvMode = (!ctx.multiscale && hypZoomGL.dyeRes >= 2048 && (!!ctx.lastShut || mAlpha > 0.10))
            ? 'semilag'
            : plan.hypChildAdvect(ctx.dev, hypChildAdvectS);
          stepTwoDChild(
            ctx, hypZoomGL, hypStepDt,
            hypAdvMode,
            hypIters,
            dyeOnly, true, stepOpts?.stepClock,
          );
        }
      }
    }
    if (mode === 1 && zoomGL && zoomGL.isActive()) {
      const lvE = ctx.lastViewE;
      if (lvE && !lvE.synced) {
        syncPendingChild(zoomGL, lvE, currentDomain, {
          camX: lvE.camX, camY: lvE.camY, wantSpan: lvE.wantSpan, zoom: lvE.zoom,
          parentVelTex: velFbo.read, parentDyeTex: dyeFbo.read, parentDyeRes: DYE_RES,
          simTime: ctx.simTime, dt: childBaseDt2D, forceFadeOut: !!lvE.forceFadeOut,
        }, pendingTransitions);
      }
      if (zoomGL.isActive() && longFrameFirstHalf) {
        ctx.skippedFlatChildDt = Math.min(1 / 20, ctx.skippedFlatChildDt + childBaseDt2D);
      } else if (zoomGL.isActive()) {
        const flatStepDt = ctx.skippedFlatChildDt > 0 ? Math.min(1 / 20, childBaseDt2D + ctx.skippedFlatChildDt) : childBaseDt2D;
        ctx.skippedFlatChildDt = 0;
        flatChildAdvectS.dyeOnly = dyeOnly;
        flatChildAdvectS.highMotion = highMotion;
        flatChildAdvectS.tierNow = tierNow;
        flatChildAdvectS.childDyeAdvect = childDyeAdvect;
        stepTwoDChild(
          ctx, zoomGL, flatStepDt,
          plan.flatChildAdvect(ctx.dev, flatChildAdvectS),
          childIters2D, false, true, stepOpts?.stepClock,
        );
      }
    }
  } finally {
    if (perfHooks) perfHooks.endSpan(ctx.spanAdvect, ctx.finishFluidGl);
  }

  ctx.decayEnergy(dt);
  ctx.stepCount++;
  return mode >= 0;
}

const stepStateScratch = {
  isPlaying: false,
  isPainting: false,
  playOrPaint: false,
  surrogateOn: true,
  mAlpha: 0,
  tierNow: 0,
  forceStep: false,
  dyeOnly: false,
  surrogateSkipped: false,
};

export function stepFluidFrame(ctx, dtSec = 1 / 60, stepOpts = null) {
  if (!ctx.ready || ctx.lost || !ctx.active || !ctx.currentDomain) return false;
  ctx.gpuMonitor.beginGpuFrameCounters();
  ctx.updateMovingTouchState(stepOpts);
  if (!(stepOpts && stepOpts.seeding)) ctx.updateGpuHot();
  ctx.updateDrs(stepOpts);
  const dt = Math.max(1 / 240, Math.min(1 / 20, Number.isFinite(dtSec) ? dtSec : 1 / 60));
  const isPlaying = !!(stepOpts && stepOpts.playing);
  const isPainting = !!(stepOpts && stepOpts.painting);
  const playOrPaint = isPlaying || isPainting;
  const surrogateOn = flag('fluid.motionSurrogate') !== false;
  const mAlpha = surrogateOn && !playOrPaint && stepOpts && Number.isFinite(stepOpts.motionAlpha)
    ? Math.max(0, Math.min(1, stepOpts.motionAlpha))
    : 0;
  const tierNow = stepOpts && Number.isFinite(stepOpts.tier) ? Math.max(0, Math.round(stepOpts.tier)) : 0;
  const forceStep = !!(stepOpts && stepOpts.forceStep);
  const dyeOnly = !!(stepOpts && stepOpts.dyeOnly !== undefined ? stepOpts.dyeOnly : ctx.dyeOnly);
  if (stepOpts && typeof stepOpts.dyeOnly === 'boolean') ctx.dyeOnly = stepOpts.dyeOnly;
  ctx.lastStepDt = dt;

  stepStateScratch.isPlaying = isPlaying;
  stepStateScratch.isPainting = isPainting;
  stepStateScratch.playOrPaint = playOrPaint;
  stepStateScratch.surrogateOn = surrogateOn;
  stepStateScratch.mAlpha = mAlpha;
  stepStateScratch.tierNow = tierNow;
  stepStateScratch.forceStep = forceStep;
  stepStateScratch.dyeOnly = dyeOnly;
  stepStateScratch.surrogateSkipped = false;

  const nSub = (ctx.currentDomain.kind !== 'S' && !dyeOnly)
    ? fluidSubstepsForQueue(ctx.splatQueue, ctx.currentDomain, dt)
    : 1;

  let ok = false;
  if (nSub <= 1) {
    ctx.simTime += dt;
    ok = ctx.currentDomain.kind === 'S'
      ? stepSphereFrame(ctx, dt, stepOpts, stepStateScratch)
      : stepTwoDFrame(ctx, dt, stepOpts, stepStateScratch);
  } else {
    const origQueue = ctx.splatQueue.slice();
    const subDt = dt / nSub;
    const subScale = 1 / nSub;
    const totalStepDt = Math.min(1 / 20, dt + ctx.surrogate2DAccumDt);
    const hasCallerIters = !!(stepOpts && Number.isFinite(stepOpts.pressureIters));
    const subIters = hasCallerIters ? Math.min(stepOpts.pressureIters, Math.max(4, Math.ceil(stepOpts.pressureIters * 0.6))) : undefined;
    const velocityOpts = hasCallerIters
      ? { ...stepOpts, pressureIters: subIters, velOnlySubstep: true, fullDt: dt }
      : { ...stepOpts, pressureSubstepScale: 0.6, velOnlySubstep: true, fullDt: dt };
    const finalOpts = hasCallerIters
      ? { ...stepOpts, pressureIters: subIters, velOnlySubstep: false, holdDt: totalStepDt, sparkDt: totalStepDt }
      : { ...stepOpts, pressureSubstepScale: 0.6, velOnlySubstep: false, holdDt: totalStepDt, sparkDt: totalStepDt };
    for (let sub = 0; sub < nSub; sub++) {
      ctx.simTime += subDt;
      ctx.splatQueue.length = 0;
      const final = sub === nSub - 1;
      const subQ = buildSubstepSplatQueue(origQueue, subScale, final);
      for (let i = 0; i < subQ.length; i++) ctx.splatQueue.push(subQ[i]);
      if (sub > 0) stepStateScratch.forceStep = true;
      stepStateScratch.surrogateSkipped = false;
      const stepped = stepTwoDFrame(ctx, subDt, final ? finalOpts : velocityOpts, stepStateScratch);
      if (stepped) {
        ok = true;
        if (stepStateScratch.surrogateSkipped) {
          ctx.splatQueue.length = 0;
          for (let i = 0; i < origQueue.length; i++) ctx.splatQueue.push(origQueue[i]);
          break;
        }
      } else if (sub === 0) {
        ctx.splatQueue.length = 0;
        for (let i = 0; i < origQueue.length; i++) ctx.splatQueue.push(origQueue[i]);
        break;
      }
    }
  }

  ctx.gpuMonitor.snapshot(false);
  return ok;
}
