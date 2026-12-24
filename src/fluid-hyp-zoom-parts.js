// fluid-hyp-zoom-parts.js — What the hyperbolic zoom window (fluid-hyp-zoom-gl.js) keeps on the card beside its runtime's
// pictures: the walls of the piece, by which a place comes home; the small picture on which a large window's splats are laid
// and from which they are blended up; and a film run backwards, as the window sees it.

import { MAX_FLUID_WALLS } from './domain-capacity.js';
import { deleteFbo, cleanupStagedPrograms } from './gl-utils.js';
import { packHypWallBuf } from './fluid-gl-programs.js';
import { createSquareFbo, createNearestDataTex, setUniform1fIf, parallelCompileOf } from './fluid-zoom-runtime.js';
import { SPLAT_BLIT_FS } from './fluid-hyp-zoom-shaders.js';
import { findBestHypShift } from './fluid-hyp-window.js';

const WALL_TEX_W = MAX_FLUID_WALLS;
const WALL_TEX_H = 4;

/** The walls of the piece in a texture (packHypWallBuf), and the box that the piece's own pictures show. */
export function createHypWalls(gl, maxFoldSteps) {
  const wallData = new Float32Array(WALL_TEX_W * WALL_TEX_H * 4);
  let wallTex = null;
  let walls = [], wallCount = 0, inradiusCosh = 1.0, domCenter = [0, 0], domHalf = [0.96, 0.96];
  return {
    makeTex() { wallTex = createNearestDataTex(gl, WALL_TEX_W, WALL_TEX_H, wallData); return wallTex; },
    forgetTex() { wallTex = null; },

    /** How much of the plane a texel stands for in the middle of the piece's pictures, `res` texels wide: the least there is. */
    texelOf: (res) => 4 * Math.max(domHalf[0], domHalf[1]) / res,

    /** The shift of the piece that takes one camera to another by the shortest way, over its walls where that is shorter. */
    shiftOf: (prevM, nextM) => findBestHypShift(prevM, nextM, walls, wallCount),

    upload(domain) {
      walls = Array.isArray(domain.walls) ? domain.walls : [];
      ({ count: wallCount, inradiusCosh } = packHypWallBuf(walls, MAX_FLUID_WALLS, WALL_TEX_W * 4, wallData));
      const r = domain.rBox || 0.96;
      domCenter = domain.domCenter ? [domain.domCenter[0], domain.domCenter[1]] : [0, 0];
      domHalf = domain.domHalf ? [domain.domHalf[0], domain.domHalf[1]] : [r, r];
      if (wallTex) {
        gl.bindTexture(gl.TEXTURE_2D, wallTex);
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, WALL_TEX_W, WALL_TEX_H, gl.RGBA, gl.FLOAT, wallData);
        gl.bindTexture(gl.TEXTURE_2D, null);
      }
    },

    bind(rt, u, unit) {
      if (u.uWallTex != null) gl.uniform1i(u.uWallTex, rt.bindTex(wallTex, unit));
      if (u.uWallCount != null) gl.uniform1i(u.uWallCount, wallCount);
      if (u.uMaxFoldSteps != null) gl.uniform1i(u.uMaxFoldSteps, maxFoldSteps);
      setUniform1fIf(gl, u.uInradiusCosh, inradiusCosh);
      if (u.uDomCenter != null) gl.uniform2f(u.uDomCenter, domCenter[0], domCenter[1]);
      if (u.uDomHalf != null) gl.uniform2f(u.uDomHalf, domHalf[0], domHalf[1]);
    },
  };
}

/**
 * The small picture of a large window's splats, 512 by 512, and the pass that blends it up into the window's ink. The picture
 * is made with the window (make) where that is large from the start, and else, like the program, when it is first asked for
 * (ready: false while the card is still making the program, and for good once it has refused it). At one scale the step lays
 * the piece's flow on it, finer.
 */
export function createCoarseSplat(gl, dyeFmt) {
  let rt = null, beside = null;
  let blitP = null, pendingBlit = null, refused = false;
  let fbo = null, lateFbo = null;   // (lateFbo: the same picture, where the runtime does not know of it and will not delete it)
  return {
    setRuntime(r) { rt = r; beside = parallelCompileOf(gl); },
    fbo: () => fbo,
    make() { if (!fbo) fbo = createSquareFbo(gl, 512, dyeFmt, gl.LINEAR); return fbo; },
    takeProgram(p) { if (!blitP && p) blitP = p; },

    ready() {
      if (blitP && fbo) return true;
      if (refused) return false;
      try {
        if (!blitP) {
          if (rt.hasParallelCompile && beside) {
            if (!pendingBlit) {
              pendingBlit = rt.startBatch([SPLAT_BLIT_FS])[0] || null;
              return false;
            }
            if (!gl.getProgramParameter(pendingBlit.prog, beside.COMPLETION_STATUS_KHR)) return false;
            blitP = rt.linkCompiledItem(pendingBlit);
            pendingBlit = null;
          } else {
            blitP = rt.linkCompiledItem(rt.startBatch([SPLAT_BLIT_FS])[0]);
          }
        }
        if (!fbo) lateFbo = this.make();
        return !!(blitP && fbo);
      } catch {
        if (pendingBlit) { cleanupStagedPrograms(gl, [pendingBlit]); pendingBlit = null; }
        refused = true;
        return false;
      }
    },

    /** Blend the picture into `dyeFbo`, w by h, over what is there. */
    blendInto(dyeFbo, w, h) {
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(blitP.prog);
      gl.uniform1i(blitP.u.uSrc, fbo.attach(0));
      gl.uniform2f(blitP.u.uDstInv, 1 / w, 1 / h);
      rt.blit(dyeFbo, w, h, true);
      gl.disable(gl.BLEND);
    },

    /** Let it all go; gives the program, to be deleted with the runtime's own. */
    drop() {
      if (pendingBlit) { cleanupStagedPrograms(gl, [pendingBlit]); pendingBlit = null; }
      if (lateFbo) { deleteFbo(gl, lateFbo); lateFbo = null; }
      const p = blitP;
      blitP = fbo = null;
      return p;
    },
  };
}

/**
 * A film run backwards, where it is shown: its mark in the window's frame, made when a film is first shown and again when the
 * window or the mark is another (markAt is where it was made, and markFor for which mark), and its layer in the window's
 * frame, made before every frame. Both are of the piece's own fineness at most: the film is no finer.
 */
export function createFilmFrames(gl, markRes, dyeFmt) {
  let markFbo = null, markFor = '', layerFbo = null, layerRes = 0;
  const markAt = new Float64Array(10);
  const isAt = (win) => markAt[0] === win.mode && markAt[1] === win.center[0] && markAt[2] === win.center[1] && markAt[3] === win.half[0] && markAt[4] === win.half[1]
    && markAt[5] === win.M[0] && markAt[6] === win.M[1] && markAt[7] === win.M[2] && markAt[8] === win.M[5] && markAt[9] === win.MDet;
  const setAt = (win) => {
    markAt[0] = win.mode; markAt[1] = win.center[0]; markAt[2] = win.center[1]; markAt[3] = win.half[0]; markAt[4] = win.half[1];
    markAt[5] = win.M[0]; markAt[6] = win.M[1]; markAt[7] = win.M[2]; markAt[8] = win.M[5]; markAt[9] = win.MDet;
  };
  return {
    mark: () => markFbo,
    layer: () => layerFbo,
    /** The two pictures, the layer's `res` by `res`: whether they stand. */
    make(res) {
      try {
        if (!markFbo) { markFbo = createSquareFbo(gl, markRes, dyeFmt); markFor = ''; }
        if (!layerFbo || layerRes !== res) {
          if (layerFbo) deleteFbo(gl, layerFbo);
          layerFbo = null; layerRes = 0;
          layerFbo = createSquareFbo(gl, res, dyeFmt); layerRes = res;
        }
        return true;
      } catch { return false; }
    },
    /** Bring the film's two pictures into the frame of `win`: bring(target, picture, side). */
    bringIn(film, win, bring) {
      if (!(markFor === film.key && isAt(win))) {
        bring(markFbo, film.mark, markRes);
        markFor = film.key;
        setAt(win);
      }
      bring(layerFbo, film.layer, layerRes);
    },
    forgetMark() { markFor = ''; },
    dispose() {
      if (markFbo) { deleteFbo(gl, markFbo); markFbo = null; markFor = ''; }
      if (layerFbo) { deleteFbo(gl, layerFbo); layerFbo = null; layerRes = 0; }
    },
  };
}
