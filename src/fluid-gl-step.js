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
import { inkTilesOn, drawInkTiles, nearPiece, reachSinh } from './fluid-gl-ink.js';
import { toColMajor3, DEFAULT_E_SYMS, packHypWallBuf } from './fluid-gl-programs.js';
import {
  anyCuspZoomed as anyCuspZoomedState,
  anyCuspVisible as anyCuspVisibleState,
  buildCuspPacing as buildCuspPacingState,
  isPureCuspWell,
} from './fluid-gl-cusps.js';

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
  // Skip dummy 2x2 shutFbo allocation when canvas dimensions are not yet known (<64); real shutFbos are pre-warmed at rest.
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
    }

    const flowFluidHP = (kindKey === 'all' || kindKey === 'H' || kindKey === 'flowFluidHP') ? ctx.peekFlowFluidHP : null;
    if (flowFluidHP && shutSharpFbo && shutTmpFbo) {
      gl.useProgram(flowFluidHP.prog);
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

export function applySplatPacket(ctx, pkt, dyeOnly = false) {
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
    bindSplat(splatDyeP, ctx.dyeFbo.read.attach(0), ctx.DYE_RES, dyeRadius);
    gl.uniform2f(splatDyeP.u.uSplatUV, uv[0], uv[1]);
    gl.uniform3f(splatDyeP.u.uSplatColor, color[0], color[1], color[2]);
    gl.uniform1f(splatDyeP.u.uSplatHard, push ? 0 : 1);
    blitSwap(ctx, ctx.dyeFbo, ctx.DYE_RES);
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

  bindSplat(splatDyeP, ctx.dyeFbo.read.attach(0), ctx.DYE_RES, dyeRadius);
  gl.uniform3fv(splatDyeP.u.uSplatQ, splatQBuf);
  gl.uniform1i(splatDyeP.u.uSplatCount, count);
  gl.uniform3f(splatDyeP.u.uSplatColor, color[0], color[1], color[2]);
  gl.uniform1f(splatDyeP.u.uSplatHard, push ? 0 : 1);
  blitSwap(ctx, ctx.dyeFbo, ctx.DYE_RES);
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
  const n = ink.pack(queue, currentDomain, { cusps, least });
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

export function applySplatBatch(ctx, queue, fuseSync, dyeOnly = false) {
  const currentDomain = ctx.currentDomain;
  if (!currentDomain || !queue || queue.length === 0) return false;
  const gl = ctx.gl;
  const kind = currentDomain.kind;
  const mode = ctx.modeOfDomain(currentDomain);
  // (with the ink in tiles the passes below are the push alone, and only what pushes is in them)
  const inkP = fuseSync && inkTilesOn() && typeof ctx.ensureInkP === 'function' ? ctx.ensureInkP(kind) : null;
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
    if (!inkP) runBatch(ctx.batchSplatDyeP, ctx.dyeFbo, ctx.foldDyeFbo, ctx.DYE_RES, false);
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
      if (jetCount >= MAX_BATCH_JETS || copyCount + symCount > MAX_BATCH_COPIES) {
        flushChunk(jetCount, velocityCount, velocityCount > 0);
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
    if (jetCount > 0) {
      flushChunk(jetCount, velocityCount, velocityCount > 0);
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

function stepSphereFrame(ctx, dt, stepOpts, state) {
  const sg = ctx.ensureSphereGL();
  if (!sg) return false;
  const { isPlaying, isPainting, playOrPaint, surrogateOn, mAlpha, tierNow, forceStep } = state;
  const { isPhone, isTouch, splatQueue, pendingParentSphereSplats, pendingTransitions, perfHooks } = ctx;
  const gpuClassS = (stepOpts && stepOpts.gpuClass) || ctx.glGpuClass;
  const isZoomingS = !!(stepOpts && stepOpts.zooming);
  const swipeFastS = !isZoomingS && !playOrPaint && !!(stepOpts && stepOpts.swipeFast);
  const tabletTouchS = !isPhone && (gpuClassS === 'tablet_high' || isTouch);
  let kItersS = stepOpts && Number.isFinite(stepOpts.pressureIters) ? stepOpts.pressureIters : undefined;
  if (kItersS === undefined) {
    const rawK = ctx.readKnob('fluid.pressureIters');
    if (Number.isFinite(rawK)) {
      const kd = knobDefs()['fluid.pressureIters'];
      // On phone, fluid.pressureIters defaults to H/E baseIters (10); keep Sphere's native 12 at Tier 0 unless overridden.
      const unchangedPhoneDef = isPhone && kd && !kd.isForced && rawK === kd.def && rawK === ctx.PRESSURE_ITERS;
      if (!unchangedPhoneDef) kItersS = (sg.simFaceRes >= 160 && (!kd || !kd.isForced)) ? Math.min(rawK, 10) : rawK;
    }
  }
  const kdAdvS = knobDefs()['fluid.dyeAdvect'];
  const advUnforcedS = !(stepOpts && stepOpts.dyeAdvect) && (!kdAdvS || !kdAdvS.isForced);
  const kAdvS = stepOpts && stepOpts.dyeAdvect
    ? stepOpts.dyeAdvect
    : ((advUnforcedS && (sg.dyeFaceRes || 512) >= 768) ? 'semilag' : ctx.readKnob('fluid.dyeAdvect'));
  const useFuseS = !!flag('fluid.fusePasses');
  const hadSplats = splatQueue.length > 0;
  const sphereZoomGL = ctx.sphereZoomGL;
  const childCoveredS = !!(sphereZoomGL && sphereZoomGL.isActive() && sphereZoomGL.blendWeight() > 0.25 && !isPainting);
  const sphereChildDeep = !!(childCoveredS && sphereZoomGL.blendWeight() > 0.70);
  const tabletSphereCadence = tabletTouchS && childCoveredS;
  const parentStepPeriod = tabletSphereCadence
    ? ((sphereChildDeep || ctx.gpuHot) ? 6 : 4)
    : (sphereChildDeep ? 4 : (childCoveredS ? 2 : 1));
  const runParentSphereStep = !childCoveredS || (ctx.stepCount % parentStepPeriod) === 0 || forceStep;
  const parentSphereIters = (sphereChildDeep || tabletSphereCadence)
    ? Math.min(Number.isFinite(kItersS) ? kItersS : 10, 4)
    : (childCoveredS ? Math.min(Number.isFinite(kItersS) ? kItersS : 10, 6) : kItersS);
  const parentSphereDt = childCoveredS ? Math.min(1 / 15, dt * parentStepPeriod) : dt;
  const parentAdvS = (tabletSphereCadence || (childCoveredS && ctx.gpuHot)) && !(stepOpts && stepOpts.dyeAdvect) ? 'semilag' : kAdvS;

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
        gpuClass: gpuClassS,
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
    const capPending = tabletSphereCadence ? 8 : 16;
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
    const lastViewS = ctx.lastViewS;
    if (lastViewS && !lastViewS.synced) {
      syncPendingChild(sphereZoomGL, lastViewS, ctx.currentDomain, {
        B: lastViewS.B, wantHalfR: lastViewS.wantHalfR, zoom: lastViewS.zoom, parentPpt: lastViewS.parentPpt,
        parentVelTex: sParentVelTex, parentDyeTex: sParentTex, simTime: ctx.simTime, dt,
        forceFadeOut: !!lastViewS.forceFadeOut, suppress: !!lastViewS.suppress, dyeOnly: state.dyeOnly,
      }, pendingTransitions);
    }
    const sphereSuppressed = !!((lastViewS && lastViewS.suppress)
      || (typeof sphereZoomGL.isSuppressed === 'function' && sphereZoomGL.isSuppressed()));
    const sphereMustStep = typeof sphereZoomGL.needsStep === 'function' && sphereZoomGL.needsStep();
    const staggerSkipChild = sphereChildDeep && runParentSphereStep && ctx.stepCount > 0 && !forceStep && !(playOrPaint && !ctx.gpuHot) && !sphereMustStep;
    if (sphereSuppressed) {
      sphereZoomGL.step({ suppress: true });
    } else if (staggerSkipChild) {
      ctx.skippedSphereChildDt = Math.min(1 / 20, ctx.skippedSphereChildDt + dt);
    } else if (sphereZoomGL.isActive()) {
      const childItersS = Math.min(
        Number.isFinite(kItersS) ? kItersS : 10,
        tierNow >= 2
          ? 4
          : (tabletTouchS
              ? ((ctx.lastShut || mAlpha > 0.25 || ctx.gpuHot) ? 4 : 5)
              : (gpuClassS === 'desktop_igpu' || gpuClassS === 'mobile_mid' || gpuClassS === 'mobile_low' || tierNow >= 1 ? 6 : 8)),
      );
      const childAdvectS = (isTouch || tabletTouchS || tierNow >= 1 || sphereZoomGL.dyeRes >= 1024) ? 'semilag' : kAdvS;
      const childStepDt = ctx.skippedSphereChildDt > 0 ? Math.min(1 / 20, dt + ctx.skippedSphereChildDt) : dt;
      ctx.skippedSphereChildDt = 0;
      sphereZoomGL.step({
        dt: childStepDt, simTime: ctx.simTime, velFade: ctx.velFade, dyeFade: ctx.dyeFade,
        curlStrength: ctx.curlStrength, viscosity: ctx.viscosity,
        parentDyeTex: sParentTex, parentVelTex: sParentVelTex, parentSimRes: sg.simFaceRes,
        parentStepped: !!(runParentSphereStep && ok),
        dyeAdvect: childAdvectS, pressureIters: childItersS, dyeOnly: state.dyeOnly,
      });
      ctx.setVp(0, 0);
    }
  }
  ctx.decayEnergy(dt);
  ctx.stepCount++;
  return ok;
}

function stepTwoDChild(ctx, child, dt, dyeAdvect, pressureIters, dyeOnly, trackLastWritten) {
  child.step({
    dt, simTime: ctx.simTime, velFade: ctx.velFade, dyeFade: ctx.dyeFade,
    curlStrength: ctx.curlStrength, viscosity: ctx.viscosity,
    parentVelTex: ctx.velFbo.read, parentDyeTex: ctx.dyeFbo.read, parentDyeRes: ctx.DYE_RES,
    dyeAdvect, pressureIters, dyeOnly,
  });
  ctx.setVp(0, 0);
  if (trackLastWritten) ctx.setLastWritten(child.lastWrittenFbo() || ctx.dyeFbo.read.fbo, ctx.simIsFloat);
}

function stepTwoDFrame(ctx, dt, stepOpts, state) {
  if (!ctx.ensure2DResources()) return false;
  ctx.setPassState();

  const gl = ctx.gl;
  const currentDomain = ctx.currentDomain;
  const { isPhone, isTouch, splatQueue, pendingTransitions, perfHooks, cuspState, sparks } = ctx;
  const { playOrPaint, surrogateOn, mAlpha, tierNow, forceStep, dyeOnly } = state;
  const gpuClassNow = (stepOpts && stepOpts.gpuClass) || ctx.glGpuClass;
  const isTouchOrPhone = !playOrPaint && (isPhone || !!(stepOpts && stepOpts.movingTouch));
  const isZooming = !!(stepOpts && stepOpts.zooming);
  const gpuHot = !!ctx.gpuHot;
  const disableTier0Surrogate = gpuClassNow === 'desktop_high' && tierNow === 0 && !isTouchOrPhone && !gpuHot;
  // Keep continuous 60 Hz drag advection on desktop_high and tablet_high (iPad) Tier 0; only engage
  // half-cadence 2D swipe surrogate on constrained mobile/iGPU devices or throttled tiers (Tier >= 1).
  const allowHalfCadence2D = isPhone || gpuClassNow === 'mobile_mid' || gpuClassNow === 'mobile_low' || gpuClassNow === 'desktop_igpu' || tierNow >= 1;
  const swipeFast = !isZooming && !playOrPaint && !!(stepOpts && stepOpts.swipeFast);
  const hasPx60 = !!(stepOpts && Number.isFinite(stepOpts.px60));
  const px60 = hasPx60 ? stepOpts.px60 : 0;
  const movingTouchNow = !!(stepOpts && stepOpts.movingTouch);
  if (!(movingTouchNow || swipeFast)) {
    ctx.fastTouchDragActive = false;
  } else if (!hasPx60 || px60 >= 5.5) {
    ctx.fastTouchDragActive = true;
  } else if (px60 <= 3.8) {
    ctx.fastTouchDragActive = false;
  }
  const fastTouchDrag = !hasPx60 || ctx.fastTouchDragActive;
  const swipeSurrogateOn = flag('fluid.swipeSurrogate') !== false && surrogateOn && !isZooming && !playOrPaint && allowHalfCadence2D;
  const swipeSurrogateActive = swipeSurrogateOn && !disableTier0Surrogate && fastTouchDrag
    && (mAlpha > 0.42 || (swipeFast && mAlpha > 0.18) || (gpuHot && mAlpha > 0.22));
  ctx.lastSwipeSurrogateActive = swipeSurrogateActive;
  if (swipeSurrogateActive) ctx.swipeSurrogateFrames++;

  const hypZoomGL = ctx.hypZoomGL;
  const zoomGL = ctx.zoomGL;
  if (swipeSurrogateActive && !forceStep && (ctx.surrogate2DTick++ & 1) === 1) {
    ctx.surrogate2DAccumDt = Math.min(1 / 20, ctx.surrogate2DAccumDt + dt);
    if (splatQueue.length > 48) splatQueue.splice(0, splatQueue.length - 48);
    const modeEarly = ctx.modeOfDomain(currentDomain);
    const childZoom = modeEarly === 0 ? hypZoomGL : (modeEarly === 1 ? zoomGL : null);
    if (childZoom && childZoom.isActive() && typeof childZoom.needsStep === 'function' && childZoom.needsStep()) {
      stepTwoDChild(
        ctx, childZoom, Math.min(1 / 20, dt + ctx.surrogate2DAccumDt), 'semilag',
        (gpuClassNow === 'desktop_igpu' || gpuClassNow === 'mobile_mid' || gpuClassNow === 'mobile_low') && tierNow >= 1 ? (tierNow >= 2 ? 6 : 8) : undefined,
        dyeOnly, false
      );
    }
    ctx.decayEnergy(dt);
    ctx.stepCount++;
    return modeEarly >= 0;
  }

  const effDt2D = ctx.surrogate2DAccumDt > 0 ? Math.min(1 / 20, dt + ctx.surrogate2DAccumDt) : dt;
  ctx.surrogate2DAccumDt = 0;

  const kIters = stepOpts && Number.isFinite(stepOpts.pressureIters)
    ? stepOpts.pressureIters
    : ctx.readKnob('fluid.pressureIters');
  let pressureIters = Number.isFinite(kIters) && kIters >= 1 ? Math.round(kIters) : ctx.PRESSURE_ITERS;
  const highMotion = !playOrPaint && surrogateOn && !disableTier0Surrogate && mAlpha > 0.35;
  const holdChildPde = !playOrPaint && swipeSurrogateActive && mAlpha > 0.35;
  if (highMotion && !(stepOpts && Number.isFinite(stepOpts.pressureIters))) {
    pressureIters = Math.min(pressureIters, 5);
  }
  const kdIters2D = knobDefs()['fluid.pressureIters'];
  const kdAdv2D = knobDefs()['fluid.dyeAdvect'];
  const unforcedIters2D = !(stepOpts && Number.isFinite(stepOpts.pressureIters)) && (!kdIters2D || !kdIters2D.isForced);
  const unforcedAdv2D = !(stepOpts && stepOpts.dyeAdvect) && (!kdAdv2D || !kdAdv2D.isForced);
  const capIters = (n) => { if (unforcedIters2D) pressureIters = Math.min(pressureIters, n); };
  if (isPhone) capIters(tierNow >= 2 ? (gpuClassNow === 'mobile_low' ? 3 : 4) : (tierNow >= 1 ? 5 : 8));
  if ((gpuClassNow === 'desktop_igpu' || gpuClassNow === 'mobile_mid' || gpuClassNow === 'mobile_low')
    && tierNow >= 1 && !(stepOpts && Number.isFinite(stepOpts.pressureIters))) {
    pressureIters = Math.min(pressureIters, tierNow >= 2 ? (gpuClassNow === 'mobile_low' ? 3 : 4) : (isPhone ? 5 : 6));
  }
  const cuspGL = ctx.cuspGL;
  const cuspCount = cuspGL ? cuspGL.count() : 0;
  const wallCount2D = currentDomain.walls ? currentDomain.walls.length : 0;
  const activeZoomChild = (hypZoomGL && hypZoomGL.isActive()) || (zoomGL && zoomGL.isActive());
  const tabletWideUhpShut = !!(gpuClassNow === 'tablet_high' && !isPhone && currentDomain.kind === 'H' && ctx.lastRenderChart === 'uhp' && !!ctx.lastShut && (ctx.lastCanvasW * ctx.lastCanvasH) > 1.8e6);
  const tabletTouch = gpuClassNow === 'tablet_high' || (!isPhone && isTouch);
  if (gpuClassNow === 'tablet_high') {
    capIters(8);
    if (ctx.lastShut || mAlpha > 0.25 || (currentDomain.kind === 'E' && currentDomain.rosette)) capIters(6);
  }
  if (gpuClassNow === 'desktop_high' && cuspCount >= 2 && (ctx.SIM_RES >= 224 || ctx.DYE_RES >= 1024)) capIters(10);
  if (gpuClassNow === 'desktop_high' && currentDomain.kind === 'E' && currentDomain.frieze) capIters(10);
  if (tabletWideUhpShut) capIters(6);
  if (gpuHot) capIters(6);
  if (isPhone && ctx.DYE_RES >= 384 && !!ctx.lastShut) capIters(6);
  if (activeZoomChild && !(stepOpts && Number.isFinite(stepOpts.pressureIters))) {
    const heavyHypChild = cuspCount >= 1 || ctx.lastRenderChart === 'klein' || wallCount2D >= 12;
    pressureIters = Math.min(pressureIters, (isPhone || tabletTouch) ? (heavyHypChild ? 3 : 4) : ((heavyHypChild || ctx.SIM_RES >= 224) ? 6 : 8));
  }
  const childIters2D = Math.min(
    Number.isFinite(kIters) ? kIters : 10,
    (isPhone || tabletTouch || tierNow >= 2)
      ? 4
      : ((gpuClassNow === 'desktop_igpu' || gpuClassNow === 'mobile_mid' || gpuClassNow === 'mobile_low' || tierNow >= 1) ? 6 : 8),
  );
  if (isPhone && currentDomain.kind === 'E' && currentDomain.rosette && ctx.SIM_RES > ctx.BASE_SIM_RES
    && !(stepOpts && Number.isFinite(stepOpts.pressureIters)) && ctx.readKnob('fluid.stepRate') !== 2 && !highMotion) {
    pressureIters = Math.max(pressureIters, 16);
  }
  const activeMotion1024 = ctx.DYE_RES >= 1024 && (!!ctx.lastShut || mAlpha > 0.05 || highMotion);
  if (activeMotion1024) capIters(tabletTouch ? 6 : 10);
  const forceParentSemilag = highMotion
    || (activeZoomChild && (ctx.DYE_RES >= 512 || isPhone || tabletTouch) && !(stepOpts && stepOpts.dyeAdvect))
    || (unforcedAdv2D && (activeMotion1024 || tabletWideUhpShut || gpuHot || (isPhone && ctx.DYE_RES >= 256 && !!ctx.lastShut)));
  const kAdv = (stepOpts && stepOpts.dyeAdvect) || (forceParentSemilag ? 'semilag' : ctx.readKnob('fluid.dyeAdvect'));
  const dyeAdvect = kAdv === 'semilag' ? 'semilag' : 'maccormack';
  const forceChildSemilag = highMotion || (unforcedAdv2D && (isPhone || tabletTouch) && (!!ctx.lastShut || mAlpha > 0.25));
  const childBaseAdvect = (stepOpts && stepOpts.dyeAdvect) || (forceChildSemilag ? 'semilag' : ctx.readKnob('fluid.dyeAdvect'));
  const childDyeAdvect = childBaseAdvect === 'semilag' ? 'semilag' : 'maccormack';
  const cuspCadence = ctx.readCuspCadence(stepOpts);
  ctx.lastCuspCadence = cuspCadence;
  const useBatchSplat = !!flag('fluid.batchSplat');
  const useFuse = !!flag('fluid.fusePasses');
  const mode = ctx.modeOfDomain(currentDomain);
  const hasCuspsOnDomain = mode === 0 && cuspCount > 0;
  const cuspBypassed = !hasCuspsOnDomain || cuspCadence === 'off' || (cuspCadence === 'zoom' && !anyCuspZoomedState(cuspState, cuspCount));
  const hasActiveCusps = hasCuspsOnDomain && !cuspBypassed;
  const sliderActive = !!(stepOpts && stepOpts.sliderActive);
  const cuspPacing = hasActiveCusps
    ? buildCuspPacingState(cuspState, effDt2D, cuspCount, cuspCadence, highMotion, holdChildPde && isPhone, !!ctx.lastViewH, sliderActive, isTouch)
    : null;
  const anyCuspZoomedNow = hasActiveCusps ? anyCuspZoomedState(cuspState, cuspCount) : false;
  const cuspVisibleNow = hasActiveCusps ? (cuspState.warmupFrames <= 2 || anyCuspVisibleState(cuspState, cuspCount)) : false;
  const hypChildActiveNow = mode === 0 && !!(hypZoomGL && hypZoomGL.isActive());
  const cuspDeferUnderHyp = hasActiveCusps && hypChildActiveNow && !anyCuspZoomedNow && cuspState.warmupFrames > 2 && !(stepOpts && Number.isFinite(stepOpts.pressureIters));
  if (cuspPacing && cuspDeferUnderHyp && !forceStep) {
    const nC = Math.min(4, cuspCount);
    const stepDyeTick = cuspVisibleNow && (cuspState.tick & 1) === 0;
    const stepVelTick = stepDyeTick && (cuspState.tick & 3) === 0;
    for (let ci = 0; ci < nC; ci++) {
      const pc = cuspPacing[ci];
      if (!pc) continue;
      if (!stepDyeTick) { pc.stepVel = false; pc.stepDye = false; }
      else if (!stepVelTick) { pc.stepVel = false; pc.stepDye = true; pc.dtDye = Math.min(1 / 20, effDt2D * 2); }
      else { pc.stepVel = true; pc.stepDye = true; pc.dtVel = Math.min(1 / 20, effDt2D * 4); pc.dtDye = Math.min(1 / 20, effDt2D * 2); pc.velScale = 4; }
    }
  }
  if (hasActiveCusps) {
    cuspState.tick++;
    cuspState.warmupFrames++;
  }

  if (splatQueue.length > 0) {
    if (tierNow < 2 && sparks.isOk()) {
      for (let i = 0; i < splatQueue.length; i++) {
        if (splatQueue[i].sparks > 0) sparks.spawn(splatQueue[i]);
      }
    }
    if (perfHooks) {
      perfHooks.startSpan(ctx.spanSplat);
      perfHooks.addCount('fluidSplats', splatQueue.length);
    }
    try {
      if (useBatchSplat) {
        applySplatBatch(ctx, splatQueue, useFuse, dyeOnly);
        if (!useFuse) {
          if (!dyeOnly) runSyncVel(ctx);
          runSyncDye(ctx);
        }
      } else {
        for (let i = 0; i < splatQueue.length; i++) {
          applySplatPacket(ctx, splatQueue[i], dyeOnly);
        }
        if (!dyeOnly) runSyncVel(ctx);
        runSyncDye(ctx);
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
      if (mode === 0 && hypZoomGL && hypZoomGL.isActive()) {
        hypZoomGL.applySplatBatch(splatQueue, {
          cusps: cuspGL && cuspGL.count() > 0 && Array.isArray(currentDomain.cusps) ? currentDomain.cusps : null,
          dyeOnly,
          ink: useBatchSplat && ctx.inkLaid ? ctx.ink : null,
        });
      }
      if (mode === 1 && zoomGL && zoomGL.isActive()) {
        zoomGL.applySplatBatch(splatQueue, { ink: useBatchSplat && ctx.inkLaid ? ctx.ink : null });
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
      if (typeof ctx.holdStep === 'function' && ctx.holdStep(effDt2D)) { ctx.setPassState(); runSyncVel(ctx); }
      let u = prep2D(ctx, ctx.curlP, SIM_RES);
      gl.uniform1i(u.uVelocity, velFbo.read.attach(0));
      ctx.blit(ctx.curlFbo.fbo, SIM_RES, SIM_RES);

      u = prep2D(ctx, ctx.vorticityP, SIM_RES);
      gl.uniform1i(u.uVelocity, velFbo.read.attach(0));
      gl.uniform1i(u.uCurl, ctx.curlFbo.attach(1));
      bindFuseFold(gl, u, 'uFoldSim', ctx.foldSimFbo, 2, useFuse);
      gl.uniform1f(u.uCurlStrength, vt2D.curl);
      if (u.uVelSmooth != null) gl.uniform1f(u.uVelSmooth, vt2D.velSmooth);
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

    if (tierNow < 2) sparks.step(effDt2D);
    else sparks.leave(effDt2D);

    if (hasActiveCusps) {
      const anyCuspZoomed = anyCuspZoomedNow;
      const baseCuspIters = Number.isFinite(kIters) ? kIters : (isPhone ? 6 : 10);
      const cuspIters = anyCuspZoomed ? baseCuspIters : Math.min(baseCuspIters, isTouch ? 4 : 8);
      let multiCuspIters = (cuspCount >= 2 && !anyCuspZoomed && !(stepOpts && Number.isFinite(stepOpts.pressureIters)))
        ? Math.min(cuspIters, isTouch ? 4 : 6)
        : cuspIters;
      if (cuspDeferUnderHyp) multiCuspIters = Math.min(multiCuspIters, 2);
      const cuspAdvect = dyeOnly ? 'semilag' : ((anyCuspZoomed || (!highMotion && !isTouch && tierNow === 0)) ? dyeAdvect : 'semilag');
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
      const lvH = ctx.lastViewH;
      if (lvH && !lvH.synced) {
        syncPendingChild(hypZoomGL, lvH, currentDomain, {
          M: lvH.M, C: lvH.C, Cinv: lvH.Cinv, wantHalfR: lvH.wantHalfR, zoom: lvH.zoom, parentPpt: lvH.parentPhysPpt,
          enterPpt: lvH.enterPpt, exitPpt: lvH.exitPpt, isUhp: !!lvH.isUhp,
          parentVelTex: velFbo.read, parentDyeTex: dyeFbo.read, parentDyeRes: DYE_RES, simTime: ctx.simTime, dt: effDt2D,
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
      const hypHotMotion = gpuHot && !playOrPaint && (mAlpha > 0.15 || !!ctx.lastShut);
      const hypSkipHotStep = (hypHotMotion && !hypMustStep && (ctx.stepCount & 1) === 1)
        || (swipeSurrogateActive && !playOrPaint);
      if ((hypFadedOut || hypSkipHotStep) && !forceStep) {
        ctx.skippedHypChildDt = Math.min(1 / 20, ctx.skippedHypChildDt + effDt2D);
      } else if (hypZoomGL.isActive() && !cuspFullCov) {
        const hypStepDt = ctx.skippedHypChildDt > 0 ? Math.min(1 / 20, effDt2D + ctx.skippedHypChildDt) : effDt2D;
        ctx.skippedHypChildDt = 0;
        const highWallH = wallCount2D >= 12;
        const hypIters = (gpuHot || highWallH || ((isPhone || tabletTouch) && (cuspCount >= 1 || ctx.lastRenderChart === 'klein')))
          ? Math.min(childIters2D, 3)
          : Math.min(childIters2D, cuspCount >= 1 ? 4 : 5);
        stepTwoDChild(
          ctx, hypZoomGL, hypStepDt,
          (dyeOnly || highMotion || highWallH || tierNow >= 1 || (isTouch && (ctx.multiscale || !!ctx.lastShut || mAlpha > 0.10)) || (ctx.multiscale && hypZoomGL.dyeRes >= 1536)) ? 'semilag' : childDyeAdvect,
          hypIters,
          dyeOnly, true,
        );
      }
    }
    if (mode === 1 && zoomGL && zoomGL.isActive()) {
      const lvE = ctx.lastViewE;
      if (lvE && !lvE.synced) {
        syncPendingChild(zoomGL, lvE, currentDomain, {
          camX: lvE.camX, camY: lvE.camY, wantSpan: lvE.wantSpan, zoom: lvE.zoom,
          parentVelTex: velFbo.read, parentDyeTex: dyeFbo.read, parentDyeRes: DYE_RES,
          simTime: ctx.simTime, dt: effDt2D, forceFadeOut: !!lvE.forceFadeOut,
        }, pendingTransitions);
      }
      if (zoomGL.isActive()) {
        stepTwoDChild(
          ctx, zoomGL, effDt2D,
          (dyeOnly || highMotion || isTouch || tierNow >= 1) ? 'semilag' : childDyeAdvect,
          childIters2D, false, true,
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
};

export function stepFluidFrame(ctx, dtSec = 1 / 60, stepOpts = null) {
  if (!ctx.ready || ctx.lost || !ctx.active || !ctx.currentDomain) return false;
  ctx.gpuMonitor.beginGpuFrameCounters();
  ctx.updateMovingTouchState(stepOpts);
  ctx.updateGpuHot();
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
  ctx.simTime += dt;

  stepStateScratch.isPlaying = isPlaying;
  stepStateScratch.isPainting = isPainting;
  stepStateScratch.playOrPaint = playOrPaint;
  stepStateScratch.surrogateOn = surrogateOn;
  stepStateScratch.mAlpha = mAlpha;
  stepStateScratch.tierNow = tierNow;
  stepStateScratch.forceStep = forceStep;
  stepStateScratch.dyeOnly = dyeOnly;

  const ok = ctx.currentDomain.kind === 'S'
    ? stepSphereFrame(ctx, dt, stepOpts, stepStateScratch)
    : stepTwoDFrame(ctx, dt, stepOpts, stepStateScratch);

  ctx.gpuMonitor.snapshot(false);
  return ok;
}
