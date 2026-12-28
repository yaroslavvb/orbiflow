// fluid-hyp-zoom-parts.js — What the hyperbolic zoom window (fluid-hyp-zoom-gl.js) keeps on the card beside its runtime's
// pictures: the walls of the piece, by which a place comes home; the small picture on which a large window's splats are laid
// and from which they are blended up; and a film run backwards, as the window sees it.

import { MAX_FLUID_WALLS } from './domain-capacity.js';
import { deleteFbo, cleanupStagedPrograms, isLinked } from './gl-utils.js';
import { packHypWallBuf } from './fluid-gl-programs.js';
import { createSquareFbo, createNearestDataTex, setUniform1fIf, parallelCompileOf } from './fluid-zoom-runtime.js';
import { SPLAT_BLIT_FS } from './fluid-hyp-zoom-shaders.js';
import { I3, findBestHypShift } from './fluid-hyp-window.js';
import { bestFoldWall } from './fluid-domain-fold.js';
import { mul as hypMul } from './hyp.js';
import { inkHome, crossInk, inkOfCode, turnInk } from './color-sym.js';
import { bindInks } from './fluid-display-uniforms.js';

const WALL_TEX_W = MAX_FLUID_WALLS;
const WALL_TEX_H = 4;

/** The walls of the piece in a texture (packHypWallBuf), and the box that the piece's own pictures show. */
export function createHypWalls(gl, maxFoldSteps) {
  const wallData = new Float32Array(WALL_TEX_W * WALL_TEX_H * 4);
  let wallTex = null;
  let walls = [], wallCount = 0, inradiusCosh = 1.0, domCenter = [0, 0], domHalf = [0.96, 0.96], sym = null, piece = null;
  return {
    makeTex() { wallTex = createNearestDataTex(gl, WALL_TEX_W, WALL_TEX_H, wallData); return wallTex; },
    forgetTex() { wallTex = null; },

    /** How much of the plane a texel stands for in the middle of the piece's pictures, `res` texels wide: the least there is. */
    texelOf: (res) => 4 * Math.max(domHalf[0], domHalf[1]) / res,

    /** The shift of the piece that takes one camera to another by the shortest way, over its walls where that is shorter. */
    shiftOf: (prevM, nextM) => findBestHypShift(prevM, nextM, walls, wallCount),

    /**
     * The camera M brought home to the piece by its own middle. (A picture is brought home by the middle of its chart, which may be far from the
     * window: past 16 times by thousands of px. As that crossed a wall the camera under the window came from another copy, farther than shiftOf
     * looks, and the window let its ink go and was filled from the piece's.)
     */
    homeOf(M) {
      for (let i = 0; i < 64; i++) {
        const wall = bestFoldWall(walls, M[2], M[5], M[8]);
        if (!wall) break;
        M = hypMul(wall.gInv, M);
      }
      return M;
    },

    /** The colours of the copy that such a camera stood on, where walls change them: `perm`, those of the picture's own (picToDomMatrix). */
    inkOf(M, perm) {
      if (!sym) return null;
      let at = perm || inkHome(sym);
      for (let i = 0; i < 64; i++) {
        const wall = bestFoldWall(walls, M[2], M[5], M[8]);
        if (!wall) break;
        M = hypMul(wall.gInv, M);
        at = crossInk(sym, at, wall.colorSwap);
      }
      return at;
    },
    /** The packets of a queue with each copy in the colours of its own place: a packet goes in as many parts as its copies have. */
    inOwnInks: (queue) => (sym ? queue.flatMap((pkt) => ownInks(sym, pkt)) : queue),
    bindInks(u, ink) {
      bindInks(gl, u, sym, null);
      if (sym && u.uInkFrom != null) gl.uniform3f(u.uInkFrom, ...(ink || inkHome(sym)));
    },

    /** Whether these are the walls of that piece. (By the piece and not by its key: back at a Length that a slider had left, the same assignment may lie on another piece.) */
    are: (domain) => piece === domain,

    /** The walls of the piece from now on; and the way from the last one's frame to its own where the one or the other lies round a middle of its own (fluid-domain-kernel.js), else null. */
    upload(domain) {
      const into = piece?.mid || domain.mid ? hypMul(domain.mid || I3, piece?.midInv || I3) : null;
      piece = domain;
      walls = Array.isArray(domain.walls) ? domain.walls : [];
      sym = domain.colorSym || null;
      ({ count: wallCount, inradiusCosh } = packHypWallBuf(walls, MAX_FLUID_WALLS, WALL_TEX_W * 4, wallData));
      const r = domain.rBox || 0.96;
      domCenter = domain.domCenter ? [domain.domCenter[0], domain.domCenter[1]] : [0, 0];
      domHalf = domain.domHalf ? [domain.domHalf[0], domain.domHalf[1]] : [r, r];
      if (wallTex) {
        gl.bindTexture(gl.TEXTURE_2D, wallTex);
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, WALL_TEX_W, WALL_TEX_H, gl.RGBA, gl.FLOAT, wallData);
        gl.bindTexture(gl.TEXTURE_2D, null);
      }
      return into;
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

function ownInks(sym, pkt) {
  const parts = new Map();
  for (const c of pkt.copies || []) { const code = c.c || 0; if (!parts.has(code)) parts.set(code, []); parts.get(code).push(c); }
  const seen = (rgb, code) => (rgb && code ? turnInk(sym, rgb, inkOfCode(sym, code)) : rgb);
  return [...parts].map(([code, copies]) => ({ ...pkt, copies, color: seen(pkt.color, code), colorWas: seen(pkt.colorWas, code) }));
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
            if (!isLinked(gl, pendingBlit)) return false;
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

/** How many cells a side the picture has of how strong the inks are round about: it is smooth. */
const STRONG_RES = 128;
/**
 * The ink that is going to be caught, where time runs backwards: the film's layer, and how strong the two inks are round about, brought into the
 * window's frame before every frame. The layer is of the piece's own fineness at most: the film is no finer.
 */
export function createFilmFrames(gl, dyeFmt) {
  let layerFbo = null, layerRes = 0, strongFbo = null;
  return {
    layer: () => layerFbo,
    strong: () => strongFbo,
    /** The two pictures, the layer's `res` by `res`: whether they stand. */
    make(res) {
      try {
        if (!strongFbo) strongFbo = createSquareFbo(gl, STRONG_RES, dyeFmt);
        if (!layerFbo || layerRes !== res) {
          if (layerFbo) deleteFbo(gl, layerFbo);
          layerFbo = null; layerRes = 0;
          layerFbo = createSquareFbo(gl, res, dyeFmt); layerRes = res;
        }
        return true;
      } catch { return false; }
    },
    /** Bring the film's two pictures into the window's frame: bring(target, picture, side). */
    bringIn(film, bring) {
      bring(strongFbo, film.strong, STRONG_RES);
      bring(layerFbo, film.layer, layerRes);
    },
    dispose() {
      if (strongFbo) { deleteFbo(gl, strongFbo); strongFbo = null; }
      if (layerFbo) { deleteFbo(gl, layerFbo); layerFbo = null; layerRes = 0; }
    },
  };
}
