// fluid-gl-grids.js — the engine's pictures: the grids of the flow and of the ink, the shutter's pair and the cached uv. How each is
// made, kept for a while when another takes its place, cleared, and drawn into.

import { setPassStateGl } from './fluid-shaders-common.js';
import { createFbo as createFboGl, createDoubleFbo as createDoubleFboGl, deleteFbo, createLruPool } from './gl-utils.js';
import { bakeFold, setPlainCopy } from './fluid-gl-fold.js';

export function installGrids(ctx) {
  let wrapNowS = 0, wrapNowT = 0;                        // (how the fields are read past their sides, setSimWrap)
  const free = (...list) => { for (const f of list) deleteFbo(ctx.gl, f); };
  // (the targets of the shutter and of the cached uv, and the grids the fluid had last: each kept by its key, the
  //  oldest freed past its cap)
  const shutFboPool = createLruPool(3, (e) => free(e.sharp, e.tmp));
  const uvCachePool = createLruPool(2, (fbo) => free(fbo));
  const simGridPool = createLruPool(2, (e) => free(e.velFbo.read, e.velFbo.write, e.pressureFbo.read, e.pressureFbo.write, e.divFbo, e.curlFbo, e.foldSimFbo));
  const dyeGridPool = createLruPool(2, (e) => free(e.dyeFbo.read, e.dyeFbo.write, e.dyeTmpFbo, e.foldDyeFbo));

  // ---- making them

  const sized = (made, w, h) => { ctx.setVp(w, h); return made; };
  const createFbo = (w, h, internalFormat, format, type, filter, wrap = ctx.gl.CLAMP_TO_EDGE) =>
    sized(createFboGl(ctx.gl, w, h, internalFormat, format, type, filter, wrap), w, h);
  const createDoubleFbo = (w, h, internalFormat, format, type, filter, wrap = ctx.gl.CLAMP_TO_EDGE) =>
    sized(createDoubleFboGl(ctx.gl, w, h, internalFormat, format, type, filter, wrap), w, h);
  /** A grid of `res` cells a side in the format `fmt`; and one that is read while it is written. */
  const grid = (res, fmt, filter = fmt.filter) => createFbo(res, res, fmt.internal, fmt.format, fmt.type, filter);
  const doubleGrid = (res, fmt) => createDoubleFbo(res, res, fmt.internal, fmt.format, fmt.type, fmt.filter);

  const foldDyeGrid = (res, fmt) => Object.assign(grid(res, fmt, ctx.gl.NEAREST), { fmt });
  /**
   * The ink's table of the fold in the numbers a texel that the piece asks for: four where its copies are in other colours, or two.
   * Every pass over the ink reads it, and four of 32 bits are twice the ink itself: carried twice in a step (fluid-substeps.js) and
   * mended each time, the ink of 1024 a side read 64 MB of it for a picture.
   */
  function fitFoldDye(domain) {
    const fmt = domain.colorSym ? ctx.lutFmt : ctx.foldDyeFmt;
    if (ctx.foldDyeFbo.fmt === fmt) return;
    free(ctx.foldDyeFbo);
    ctx.foldDyeFbo = foldDyeGrid(ctx.DYE_RES, fmt);
  }

  /** All the grids of the plane's and the hyperbolic plane's fluid, at the sizes the engine has now. */
  function makeGrids() {
    const { SIM_RES, DYE_RES, velFmt, dyeFmt, scalarFmt, lutFmt } = ctx, { NEAREST } = ctx.gl;
    ctx.velFbo = doubleGrid(SIM_RES, velFmt);
    ctx.dyeFbo = doubleGrid(DYE_RES, dyeFmt);
    ctx.dyeTmpFbo = grid(DYE_RES, dyeFmt);
    ctx.pressureFbo = doubleGrid(SIM_RES, scalarFmt);
    ctx.divFbo = grid(SIM_RES, scalarFmt, NEAREST);
    ctx.curlFbo = grid(SIM_RES, scalarFmt);
    ctx.foldSimFbo = grid(SIM_RES, lutFmt, NEAREST);
    ctx.foldDyeFbo = foldDyeGrid(DYE_RES, ctx.foldDyeFmt);
  }

  /** The shutter's two pictures at that size: the sharp frame, and the first pass over it. */
  function ensureShutFbos(wPx, hPx) {
    const { gl } = ctx;
    if (ctx.shutSharpFbo && ctx.shutTmpFbo && ctx.shutSharpFbo.w === wPx && ctx.shutSharpFbo.h === hPx) return true;
    const srgb = !!ctx.srgbFboCap;
    const key = `${wPx}x${hPx}x${srgb ? 1 : 0}`;
    let pair = shutFboPool.get(key);
    if (!pair) {
      const shutFmt = srgb ? gl.SRGB8_ALPHA8 : gl.RGBA8;
      const sharp = createFbo(wPx, hPx, shutFmt, gl.RGBA, gl.UNSIGNED_BYTE, gl.LINEAR);
      const tmp = createFbo(wPx, hPx, shutFmt, gl.RGBA, gl.UNSIGNED_BYTE, gl.LINEAR);
      if (!sharp || !tmp) { free(sharp, tmp); return false; }
      pair = { sharp, tmp, srgb };
      shutFboPool.set(key, pair);
      shutFboPool.trim(key);
    }
    ctx.shutSharpFbo = pair.sharp;
    ctx.shutTmpFbo = pair.tmp;
    ctx.shutTmpSrgb = pair.srgb;
    return true;
  }

  /** The picture that holds where each pixel's ink is read (the display's cached uv), at that size. */
  function acquireUvCacheFbo(wPx, hPx, activeUvFmt, needCuspUv) {
    const { uvCache } = ctx;
    if (uvCache.fbo && uvCache.fbo.w === wPx && uvCache.fbo.h === hPx && !!uvCache.fbo.isCusp === !!needCuspUv) return uvCache.fbo;
    const key = `${wPx}x${hPx}x${needCuspUv ? 1 : 0}`;
    let fbo = uvCachePool.get(key);
    if (!fbo) {
      fbo = createFbo(wPx, hPx, activeUvFmt.internal, activeUvFmt.format, activeUvFmt.type, ctx.gl.NEAREST);
      if (!fbo) return null;
      fbo.isCusp = !!needCuspUv;
      uvCachePool.set(key, fbo);
      uvCachePool.trim(key);
    }
    uvCache.fbo = fbo;
    return fbo;
  }

  // ---- a grid of another size

  /** What a grid held, laid over the grid that takes its place. */
  function blitResized(isVel, res, oldRead, dstFbo) {
    setPassState();
    setPlainCopy(ctx.gl, ctx.programs.remapP, isVel, res, oldRead);
    blit(dstFbo, res, res);
  }

  /**
   * Put the grid the engine has (`held`, with its field `main`) away under its size, and take out the one of the size
   * wanted if it is there (`hit`). `canKeep`: what `main` holds (`oldRead`) can be laid over the new one.
   */
  function swapGrid(pool, oldRes, nextRes, held, main, preserve) {
    if (preserve) ctx.ensureRemapP();
    const canKeep = !!(preserve && main && ctx.programs.remapP && ctx.currentDomain && (ctx.currentDomain.kind === 'H' || ctx.currentDomain.kind === 'E'));
    const oldRead = canKeep ? main.read : null;
    if (held) pool.set(oldRes, held);
    ctx.setLastWritten(null, false);
    return { canKeep, oldRead, hit: pool.take(nextRes) || null };
  }

  function setDyeGrid(res, preserve = false) {
    if (!ctx.gl || !ctx.ready || ctx.lost || res === ctx.DYE_RES) return false;
    if (!ctx.resources2DReady) { ctx.DYE_RES = res; return true; }
    const { dyeFbo, dyeTmpFbo, foldDyeFbo } = ctx;
    const held = (dyeFbo && dyeTmpFbo && foldDyeFbo) ? { dyeFbo, dyeTmpFbo, foldDyeFbo } : null;
    const { canKeep, oldRead, hit } = swapGrid(dyeGridPool, ctx.DYE_RES, res, held, dyeFbo, preserve);
    ctx.uvCache.valid = false;
    ctx.DYE_RES = res;
    ctx.fbosClean2D = false;
    if (hit) Object.assign(ctx, hit);
    else {
      ctx.dyeFbo = doubleGrid(res, ctx.dyeFmt);
      ctx.dyeTmpFbo = grid(res, ctx.dyeFmt);
      ctx.foldDyeFbo = foldDyeGrid(res, ctx.foldDyeFmt);
    }
    const oldSparkInk = ctx.sparks.resizeGridFbos(canKeep, res, ctx.dyeFmt);
    wrapAnew();
    if (canKeep && oldRead) {
      blitResized(false, res, oldRead, ctx.dyeFbo.read.fbo);
      ctx.sparks.remapOldInk(oldSparkInk, ctx.programs.remapP, res);
      bakeFold(ctx, ctx.currentDomain, { sim: false, dye: true });
      ctx.sparks.layAgain();
    } else if (!hit) {
      ctx.dyeEpoch++;
      clearFboList([ctx.dyeFbo.read, ctx.dyeFbo.write, ctx.dyeTmpFbo]);
    }
    dyeGridPool.trim();
    return true;
  }

  function setSimGrid(res, preserve = false) {
    if (!ctx.gl || !ctx.ready || ctx.lost || res === ctx.SIM_RES) return false;
    if (!ctx.resources2DReady) { ctx.SIM_RES = res; return true; }
    const { velFbo, pressureFbo, divFbo, curlFbo, foldSimFbo } = ctx;
    const held = (velFbo && pressureFbo && divFbo && curlFbo && foldSimFbo) ? { velFbo, pressureFbo, divFbo, curlFbo, foldSimFbo } : null;
    const { canKeep, oldRead, hit } = swapGrid(simGridPool, ctx.SIM_RES, res, held, velFbo, preserve);
    ctx.SIM_RES = res;
    ctx.fbosClean2D = false;
    if (hit) Object.assign(ctx, hit);
    else {
      ctx.velFbo = doubleGrid(res, ctx.velFmt);
      ctx.pressureFbo = doubleGrid(res, ctx.scalarFmt);
      ctx.divFbo = grid(res, ctx.scalarFmt, ctx.gl.NEAREST);
      ctx.curlFbo = grid(res, ctx.scalarFmt);
      ctx.foldSimFbo = grid(res, ctx.lutFmt, ctx.gl.NEAREST);
    }
    wrapAnew();
    if (canKeep && oldRead) {
      blitResized(true, res, oldRead, ctx.velFbo.read.fbo);
      clearFboList([ctx.pressureFbo.read, ctx.pressureFbo.write]);
      bakeFold(ctx, ctx.currentDomain, { sim: true, dye: false });
    } else if (!hit) {
      clearFboList([ctx.velFbo.read, ctx.velFbo.write, ctx.pressureFbo.read, ctx.pressureFbo.write, ctx.divFbo, ctx.curlFbo]);
    }
    simGridPool.trim();
    return true;
  }

  // ---- all the fields at once

  /** The fields of the fluid, the fold's tables apart. */
  const fields = () => [
    ctx.velFbo.read, ctx.velFbo.write, ctx.dyeFbo.read, ctx.dyeFbo.write, ctx.dyeTmpFbo, ctx.pressureFbo.read, ctx.pressureFbo.write, ctx.divFbo, ctx.curlFbo,
  ];

  /** How the fields are read past their sides: a torus begins again there, a piece of the disc ends. */
  function setSimWrap(wrapS, wrapT = wrapS) {
    const { gl } = ctx;
    if (!gl || !ctx.ready || (wrapNowS === wrapS && wrapNowT === wrapT)) return;
    wrapNowS = wrapS;
    wrapNowT = wrapT;
    const list = fields();
    ctx.sparks.wrapTextures(list);
    for (let i = 0; i < list.length; i++) {
      gl.bindTexture(gl.TEXTURE_2D, list[i].tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrapS);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrapT);
    }
    gl.bindTexture(gl.TEXTURE_2D, null);
  }

  /** The same wrap, set again: grids just made or taken out of a pool have another. */
  function wrapAnew() {
    const wrapS = wrapNowS, wrapT = wrapNowT;
    wrapNowS = wrapNowT = -1;
    setSimWrap(wrapS, wrapT);
    ctx.setVp(0, 0);
  }

  function clearFboList(list) {
    const { gl } = ctx;
    gl.disable(gl.SCISSOR_TEST);
    gl.disable(gl.BLEND);
    gl.clearColor(0, 0, 0, 0);
    for (let i = 0; i < list.length; i++) {
      const { fbo, w, h } = list[i];
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.viewport(0, 0, w, h);
      ctx.setVp(w, h);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  function clearAllFbos() {
    ctx.dyeEpoch++;
    if (!ctx.gl || !ctx.ready || !ctx.resources2DReady || ctx.fbosClean2D) return;
    clearFboList(fields());
    ctx.fbosClean2D = true;
  }

  /** The card's pictures are gone, or another card's are to be made: hold none of them (`all`: nor the grids in use). */
  function forgetPictures(all) {
    if (all) {
      ctx.fbosClean2D = false;
      ctx.velFbo = ctx.dyeFbo = ctx.dyeTmpFbo = ctx.pressureFbo = ctx.divFbo = ctx.curlFbo = ctx.foldSimFbo = ctx.foldDyeFbo = null;
    }
    ctx.shutSharpFbo = ctx.shutTmpFbo = null;
    ctx.shutTmpSrgb = false;
    for (const pool of [shutFboPool, uvCachePool, simGridPool, dyeGridPool]) pool.clear();
    ctx.uvCache.fbo = null;
    ctx.uvCache.valid = false;
    ctx.uvCache.streak = 0;
    ctx.uvCache.bakedDomainSeq = -1;
    ctx.setLastWritten(null, false);
  }

  // ---- drawing into one

  function setPassState() { setPassStateGl(ctx.gl, ctx.emptyVao); }

  /**
   * One pass over the whole of `targetFbo` (null: the canvas), the program and its uniforms set. The target is emptied first, as
   * drawFullscreen's is (gl-utils.js has why): an ink of 1024 a side is 8 MB.
   */
  function blit(targetFbo, w, h) {
    const { gl, perfHooks } = ctx;
    gl.bindFramebuffer(gl.FRAMEBUFFER, targetFbo);
    if (targetFbo !== null) gl.clear(gl.COLOR_BUFFER_BIT);
    ctx.syncViewport(w, h);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    ctx.setLastWritten(targetFbo, targetFbo !== null && ctx.simIsFloat);
    if (targetFbo !== null && targetFbo !== (ctx.foldSimFbo && ctx.foldSimFbo.fbo) && targetFbo !== (ctx.foldDyeFbo && ctx.foldDyeFbo.fbo)) {
      ctx.fbosClean2D = false;
    }
    if (perfHooks && typeof perfHooks.addCount === 'function') perfHooks.addCount('fboPasses', 1);
  }

  Object.assign(ctx, {
    // (the viewport as it was set last: an engine that sets it itself says so, 0 by 0 where it is not known after)
    setVp(w, h) { ctx.curVpW = w; ctx.curVpH = h; },
    syncViewport(w, h) { if (ctx.curVpW !== w || ctx.curVpH !== h) { ctx.gl.viewport(0, 0, w, h); ctx.curVpW = w; ctx.curVpH = h; } },
    setLastWritten(fbo, isFloat) { ctx.lastWrittenFbo = fbo; ctx.lastWrittenIsFloat = isFloat; },
    mark2DFbosDirty() { ctx.fbosClean2D = false; },
    /** The fields of a card's first grids are made clamped (createFbo). */
    wrapFromTheFirst() { wrapNowS = wrapNowT = ctx.gl.CLAMP_TO_EDGE; },
    createFbo, makeGrids, fitFoldDye, ensureShutFbos, acquireUvCacheFbo, setDyeGrid, setSimGrid, setSimWrap, clearAllFbos, forgetPictures, setPassState, blit,
  });
}
