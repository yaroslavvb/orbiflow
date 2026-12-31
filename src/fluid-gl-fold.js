// fluid-gl-fold.js — the piece of surface on the engine's grids: the walls on the card, the tables that say where a cell comes home,
// the fields made whole again over the copies of the piece, and the fields carried over to another piece.

import { MAX_FLUID_WALLS } from './fluid-shaders-sim.js';
import { toColMajor3, packHypWallBuf } from './fluid-gl-programs.js';
import { bindInks } from './fluid-display-uniforms.js';
import { deleteFbo } from './gl-utils.js';

const SAME_INK = [1, 0, 0, 0, 1, 0, 0, 0, 1], SAME_PLACE = SAME_INK;

/** Begin a pass over a picture in which the piece has `res` cells a side: the program, its grid and (unless told not to) the piece. Gives its uniforms. */
export function prep2D(ctx, p, res, setMode = true) {
  ctx.gl.useProgram(p.prog);
  ctx.gl.uniform1i(p.u.uRes, ctx.texSide(res));
  if (setMode) ctx.setDomainModeUniforms(p.u);
  return p.u;
}

/** End a pass over a field that is read while it is written. */
export function blitSwap(ctx, dfbo, res) {
  ctx.blitPiece(dfbo.write.fbo, res);
  dfbo.swap();
}

export function uploadWalls(ctx, walls) {
  const { gl, wallBuf, wallUbo } = ctx;
  const { count, inradiusCosh } = packHypWallBuf(walls, MAX_FLUID_WALLS, MAX_FLUID_WALLS * 4, wallBuf);
  ctx.inradiusCosh = inradiusCosh;
  gl.bindBuffer(gl.UNIFORM_BUFFER, wallUbo);
  gl.bufferSubData(gl.UNIFORM_BUFFER, 0, wallBuf);
  gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, wallUbo);
  gl.bindBuffer(gl.UNIFORM_BUFFER, null);
  return count;
}

const wallCountOf = (domain) => Math.min(MAX_FLUID_WALLS, domain.walls ? domain.walls.length : 0);

/** The tables of the piece: for each cell of the flow's grid and of the ink's, where it comes home to. */
export function bakeFold(ctx, domain, { sim = true, dye = true } = {}) {
  const { gl } = ctx, { prog, u } = ctx.bakeFoldP;
  gl.useProgram(prog);
  ctx.setDomainModeUniforms(u);
  gl.uniform1i(u.uWallCount, domain.kind === 'E' ? 0 : wallCountOf(domain));
  gl.uniform1i(u.uMaxFoldSteps, ctx.MAX_FOLD_STEPS);
  if (u.uInradiusCosh != null) gl.uniform1f(u.uInradiusCosh, ctx.inradiusCosh);
  if (sim) {
    gl.uniform1i(u.uRes, ctx.texSide(ctx.SIM_RES));
    gl.uniform1i(u.uIsVel, 1);
    ctx.blitPiece(ctx.foldSimFbo.fbo, ctx.SIM_RES);
  }
  if (dye) {
    gl.uniform1i(u.uRes, ctx.texSide(ctx.DYE_RES));
    gl.uniform1i(u.uIsVel, 0);
    if (u.uInkBeside != null) gl.uniform1f(u.uInkBeside, ctx.foldDyeFmt === ctx.lutFmt ? 0 : 4);
    ctx.blitPiece(ctx.foldDyeFbo.fbo, ctx.DYE_RES);
  }
}

// ---- the fields of the piece there was, on the piece there is

/** The remap program set to a plain copy of the picture `from` into one of `res` cells a side. */
export function setPlainCopy(gl, { prog, u }, isVel, res, from) {
  gl.useProgram(prog);
  if (u.uMode != null) gl.uniform1i(u.uMode, 1);
  if (u.uEuclidU != null) gl.uniform4f(u.uEuclidU, 1, 0, 0, 1);
  gl.uniform1i(u.uIsVel, isVel ? 1 : 0);
  gl.uniform1i(u.uRes, res);
  gl.uniform1i(u.uSrc, from.attach(0));
}

/** The pictures that the piece has now, as layOut (fluid-gl-grids.js) gives those that there were. */
export const fieldsNow = ({ velFbo, dyeFbo, foldDyeFbo, across }) => ({ vel: velFbo.read, dye: dyeFbo.read, fold: foldDyeFbo, across });

/** One field through the remap program, as it is set. */
function carryField(ctx, u, field, res, isVel) {
  const { gl } = ctx;
  gl.uniform1i(u.uSrc, field.read.attach(0));
  gl.uniform1i(u.uRes, res);
  gl.uniform1i(u.uIsVel, isVel);
  blitSwap(ctx, field, res);
}

/** What a program is told of the piece before, whose fields it reads (pieceWasGLSL), and of the box of the new one. `across`: how many squares stood in a row of its pictures (fluid-sheets.js); `fold`: its table for the ink. */
export function bindPieces(ctx, u, oldDomain, newDomain, { fold, across }) {
  const { gl } = ctx, oldBox = ctx.domainBox(oldDomain), newBox = ctx.domainBox(newDomain);
  gl.uniform1i(u.uWallCount, wallCountOf(oldDomain));
  gl.uniform1i(u.uMaxFoldSteps, ctx.MAX_FOLD_STEPS);
  if (u.uOldInradiusCosh != null) gl.uniform1f(u.uOldInradiusCosh, ctx.inradiusCosh);
  if (u.uOldFoldDye != null) gl.uniform1i(u.uOldFoldDye, fold.attach(1));
  gl.uniform2f(u.uNewDomCenter, newBox.cx, newBox.cy);
  gl.uniform2f(u.uNewDomHalf, newBox.hx, newBox.hy);
  gl.uniform2f(u.uOldDomCenter, oldBox.cx, oldBox.cy);
  gl.uniform2f(u.uOldDomHalf, across * oldBox.hx, across * oldBox.hy);
  bindInks(gl, u, oldDomain.colorSym || null, null);
}
/** … and of one of its fields, and of the way by which a sheet of the new piece comes by what is on it (tc-inks.js, waysBetween). */
export function bindField({ gl }, u, was, isVel) {
  gl.uniform1i(u.uSrc, was.attach(0));
  gl.uniform1i(u.uRes, was.w);
  gl.uniform1i(u.uIsVel, isVel);
}
export function bindWay({ gl }, u, { ink, from }) {
  if (u.uInkAfter != null) gl.uniformMatrix3fv(u.uInkAfter, false, ink || SAME_INK);
  if (u.uOldSheet != null) gl.uniform1i(u.uOldSheet, from || 0);
}

/**
 * A piece about another place has the widest of its texels where those of the one before are the finest, up to three and a half times as wide: taken at its middle alone a thin stream came over as a row of teeth, and stayed one for a second (oo, Wed 30 Dec 2026).
 */
const PARTS = 3;

/**
 * `ways`: how the new piece comes by what the old one had, once, or for each of its sheets (tc-inks.js, waysBetween): `M`, from the new piece's frame to the old one's; `ink`, from the old one's colours to the new one's, where walls carry any; and `from`, the
 * sheet of the old one that it begins on, where that has some. `before`: the pictures there were, where those of the new piece are laid out another way (fluid-gl-grids.js, layOut). `isWhole`: the motion has every place right, and what the sparks have drawn goes over too.
 */
export function runRemap(ctx, oldDomain, newDomain, ways, before = null, isWhole = false) {
  const { gl } = ctx, { prog, u } = ctx.ensureRemapP(), was = before || fieldsNow(ctx);
  gl.useProgram(prog);
  if (u.uMode != null) gl.uniform1i(u.uMode, 0);
  if (u.uParts != null) gl.uniform1i(u.uParts, isWhole ? PARTS : 1);
  bindPieces(ctx, u, oldDomain, newDomain, was);
  const carry = (field, from, res, isVel) => {
    bindField(ctx, u, from, isVel);
    ways.forEach((way, s) => {
      gl.uniformMatrix3fv(u.uRemapM, false, toColMajor3(way.M || SAME_PLACE, ctx.mat3Scratch));
      bindWay(ctx, u, way);
      const x = (s % ctx.across) * res, y = Math.floor(s / ctx.across) * res;
      if (u.uNewSquare != null) gl.uniform3f(u.uNewSquare, x, y, res);
      if (ways.length > 1) ctx.blitSquare(field.write.fbo, x, y, res, !s);
      else ctx.blitPiece(field.write.fbo, res);
    });
    field.swap();
  };
  carry(ctx.velFbo, was.vel, ctx.SIM_RES, 1);
  carry(ctx.dyeFbo, was.dye, ctx.DYE_RES, 0);
  const drawn = isWhole && ctx.sparks.drawn();
  if (!drawn) return;
  const { internal, format, type, filter } = ctx.dyeFmt, write = ctx.createFbo(drawn.w, drawn.h, internal, format, type, filter);
  carry({ write, swap() {} }, drawn, drawn.w, 0);
  deleteFbo(gl, ctx.sparks.takeDrawn(write));
}

export function runRemapE(ctx, remap) {
  if (!remap) return;
  const remapP = ctx.ensureRemapP();
  if (!remapP) return;
  const { gl } = ctx, { u } = remapP, { U, T = [0, 0], turn = 0 } = remap;
  gl.useProgram(remapP.prog);
  if (u.uMode != null) gl.uniform1i(u.uMode, 1);
  if (u.uEuclidU != null) gl.uniform4f(u.uEuclidU, U[0], U[1], U[2], U[3]);

  // Velocity is stored in world Cartesian (vx, vy), so only torus UV coordinates remap; after a Cut (cutRemap) the plane is another one, and it turns.
  gl.uniform3f(u.uEuclidT, T[0], T[1], turn);
  carryField(ctx, u, ctx.velFbo, ctx.SIM_RES, 1);
  gl.uniform3f(u.uEuclidT, T[0], T[1], 0);
  carryField(ctx, u, ctx.pressureFbo, ctx.SIM_RES, 1);
  carryField(ctx, u, ctx.dyeFbo, ctx.DYE_RES, 0);

  ctx.sparks.remapE(remapP, remap, ctx.DYE_RES, ctx.dyeTmpFbo);
  // (a plain copy says nothing of it: setPlainCopy)
  gl.uniform3f(u.uEuclidT, 0, 0, 0);
}

// ---- every copy of the piece the same again

export function runSyncVel(ctx) {
  const u = prep2D(ctx, ctx.syncVelP, ctx.SIM_RES);
  ctx.gl.uniform1i(u.uVelocity, ctx.velFbo.read.attach(0));
  ctx.gl.uniform1i(u.uFoldSim, ctx.foldSimFbo.attach(1));
  ctx.gl.uniform1i(u.uMode, ctx.modeOfDomain(ctx.currentDomain));
  blitSwap(ctx, ctx.velFbo, ctx.SIM_RES);
}

/** The same of the ink, from the picture `from` into `to` (no `to`: the ink's own, in its place). */
export function runSyncDye(ctx, from = ctx.dyeFbo.read, to = null) {
  const u = prep2D(ctx, ctx.ensureSyncDyeP(), ctx.DYE_RES);
  ctx.gl.uniform1i(u.uDye, from.attach(0));
  ctx.gl.uniform1i(u.uFoldDye, ctx.foldDyeFbo.attach(1));
  ctx.gl.uniform1i(u.uMode, ctx.modeOfDomain(ctx.currentDomain));
  if (to) ctx.blitPiece(to.fbo, ctx.DYE_RES);
  else blitSwap(ctx, ctx.dyeFbo, ctx.DYE_RES);
}
