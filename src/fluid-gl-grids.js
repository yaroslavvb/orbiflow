// fluid-gl-grids.js — the engine's pictures: the grids of the flow and of the ink, the shutter's pair and the cached uv. How each is
// made, kept for a while when another takes its place, cleared, and drawn into.

import { setPassStateGl } from './fluid-shaders-common.js';
import { createFbo as createFboGl, createDoubleFbo as createDoubleFboGl, deleteFbo, createLruPool } from './gl-utils.js';
import { bakeFold, setPlainCopy } from './fluid-gl-fold.js';
import { acrossOf, rowsOf } from './fluid-sheets.js';
import { sheetsOf } from './tc-inks.js';
import { STARS } from './fluid-sparks-gl.js';
import { ROWS, WHOLE, pieceRows } from './fluid-piece-rows.js';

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

  /**
   * The ink's table of the fold, in two numbers a texel where the card has such pictures (FOLD_DYE_GLSL). Every pass over the ink reads it, and four of 32 bits are twice the ink itself:
   * carried twice in a step (fluid-substeps.js) and mended each time, the ink of 1024 a side read 64 MB of it for a picture.
   */
  const foldDyeGrid = (res) => grid(res, ctx.foldDyeFmt, ctx.gl.NEAREST);

  /** How many cells a side a picture has in which the piece itself has `res`, and how many of its rows have anything of it: where that has sheets (fluid-sheets.js) it lies in the square of one of them. */
  const texSide = (res) => res * ctx.across, usedRows = (res) => res * ctx.down;
  /** And how many the stars' own layer has, over an ink of `res`: as many, but where that is finer for the figure that wears it, or wore it a moment ago (fluid-sparks-gl.js, `apart`). */
  const starsSide = (res, isWorn = ctx.worn > 0) => texSide(isWorn ? Math.min(STARS, res) : res);

  /** All the grids of the plane's and the hyperbolic plane's fluid, at the sizes the engine has now. */
  function makeGrids() {
    const { velFmt, dyeFmt, scalarFmt, lutFmt } = ctx, { NEAREST } = ctx.gl, sim = texSide(ctx.SIM_RES), dye = texSide(ctx.DYE_RES);
    ctx.velFbo = doubleGrid(sim, velFmt);
    ctx.dyeFbo = doubleGrid(dye, dyeFmt);
    ctx.dyeTmpFbo = grid(dye, dyeFmt);
    ctx.pressureFbo = doubleGrid(sim, scalarFmt);
    ctx.divFbo = grid(sim, scalarFmt, NEAREST);
    ctx.curlFbo = grid(sim, scalarFmt);
    ctx.foldSimFbo = grid(sim, lutFmt, NEAREST);
    ctx.foldDyeFbo = foldDyeGrid(dye);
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
    setPlainCopy(ctx.gl, ctx.programs.remapP, isVel, texSide(res), oldRead);
    blitPiece(dstFbo, res);
  }

  /**
   * Put the grid the engine has (`held`, with its field `main`) away under its size, and take out the one of the size
   * wanted if it is there (`hit`). `canKeep`: what `main` holds (`oldRead`) can be laid over the new one.
   */
  function swapGrid(pool, oldRes, nextRes, held, main, preserve) {
    if (preserve) ctx.ensureRemapP();
    const canKeep = !!(preserve && main && ctx.programs.remapP && ctx.currentDomain && (ctx.currentDomain.kind === 'H' || ctx.currentDomain.kind === 'E'));
    const oldRead = canKeep ? main.read : null;
    if (held) pool.set(texSide(oldRes), held);
    ctx.setLastWritten(null, false);
    return { canKeep, oldRead, hit: pool.take(texSide(nextRes)) || null };
  }

  /** (isWorn: the ink is a figure's, or was, and is laid and carried as such: plan-surface.js, inkAfterWorn;  isAside: another piece takes its place at once, which reads the picture there was from where it lies: fluid-gl-domain.js, fitGrids) */
  function setDyeGrid(res, preserve = false, isWorn = ctx.worn > 0, isAside = false) {
    if (!ctx.gl || !ctx.ready || ctx.lost || res === ctx.DYE_RES) return false;
    if (!ctx.resources2DReady) { ctx.DYE_RES = res; return true; }
    const { dyeFbo, dyeTmpFbo, foldDyeFbo } = ctx;
    const held = (dyeFbo && dyeTmpFbo && foldDyeFbo) ? { dyeFbo, dyeTmpFbo, foldDyeFbo } : null;
    const { canKeep, oldRead, hit } = swapGrid(dyeGridPool, ctx.DYE_RES, res, held, dyeFbo, preserve);
    ctx.uvCache.valid = false;
    ctx.DYE_RES = res;
    ctx.wornRes = isWorn ? res : 0;
    ctx.fbosClean2D = false;
    if (hit) Object.assign(ctx, hit);
    else {
      const side = texSide(res);
      ctx.dyeFbo = doubleGrid(side, ctx.dyeFmt);
      ctx.dyeTmpFbo = grid(side, ctx.dyeFmt);
      ctx.foldDyeFbo = foldDyeGrid(side);
    }
    const oldSparkInk = ctx.sparks.resizeGridFbos(canKeep, texSide(res), ctx.dyeFmt, false, starsSide(res, isWorn));
    wrapAnew();
    if (canKeep && oldRead) {
      blitResized(false, res, oldRead, ctx.dyeFbo.read.fbo);
      ctx.sparks.remapOldInk(oldSparkInk, ctx.programs.remapP);
      if (!isAside) bakeFold(ctx, ctx.currentDomain, { sim: false, dye: true });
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
      const side = texSide(res);
      ctx.velFbo = doubleGrid(side, ctx.velFmt);
      ctx.pressureFbo = doubleGrid(side, ctx.scalarFmt);
      ctx.divFbo = grid(side, ctx.scalarFmt, ctx.gl.NEAREST);
      ctx.curlFbo = grid(side, ctx.scalarFmt);
      ctx.foldSimFbo = grid(side, ctx.lutFmt, ctx.gl.NEAREST);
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

  /**
   * The grids laid out for a piece with so many sheets (fluid-sheets.js), `simRes` and `dyeRes` cells a side to each. No picture of another layout can stay, nor be of use later: those there are are given back, for what they hold to be carried
   * over (fluid-gl-fold.js, runRemap) and then to be let go. Null where the layout is this one. (`keepSpecks`: the specks afloat stay in their row, to be carried over by themselves.)
   */
  function layOut(sheets, simRes, dyeRes, keepSpecks) {
    const across = acrossOf(sheets), down = rowsOf(sheets);
    if (across === ctx.across && down === ctx.down) return null;
    const { velFbo, pressureFbo, divFbo, curlFbo, foldSimFbo, dyeFbo, dyeTmpFbo, foldDyeFbo } = ctx, were = [velFbo, pressureFbo, dyeFbo].flatMap((d) => [d.read, d.write]).concat(divFbo, curlFbo, foldSimFbo, dyeTmpFbo, foldDyeFbo);
    const before = { vel: velFbo.read, dye: dyeFbo.read, fold: foldDyeFbo, across: ctx.across, letGo: () => free(...were) };
    Object.assign(ctx, { across, down, SIM_RES: simRes, DYE_RES: dyeRes, wornRes: ctx.worn > 0 ? dyeRes : 0, fbosClean2D: false });
    ctx.uvCache.valid = false;
    ctx.setLastWritten(null, false);
    makeGrids();
    ctx.sparks.resizeGridFbos(false, texSide(dyeRes), ctx.dyeFmt, keepSpecks, starsSide(dyeRes));
    wrapAnew();
    clearFboList(fields());
    return before;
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
  function blit(targetFbo, w, h, corners = 3) {
    const { gl, perfHooks } = ctx;
    gl.bindFramebuffer(gl.FRAMEBUFFER, targetFbo);
    if (targetFbo !== null) gl.clear(gl.COLOR_BUFFER_BIT);
    ctx.syncViewport(w, h);
    gl.drawArrays(gl.TRIANGLES, 0, corners);
    ctx.setLastWritten(targetFbo, targetFbo !== null && ctx.simIsFloat);
    if (targetFbo !== null && targetFbo !== (ctx.foldSimFbo && ctx.foldSimFbo.fbo) && targetFbo !== (ctx.foldDyeFbo && ctx.foldDyeFbo.fbo)) {
      ctx.fbosClean2D = false;
    }
    if (perfHooks && typeof perfHooks.addCount === 'function') perfHooks.addCount('fboPasses', 1);
  }

  /** The same over a square of `side` cells of it, its corner at x and y; the first of them (`anew`) empties the whole picture before. */
  function blitSquare(targetFbo, x, y, side, anew) {
    const { gl } = ctx;
    gl.bindFramebuffer(gl.FRAMEBUFFER, targetFbo);
    if (anew) gl.clear(gl.COLOR_BUFFER_BIT);
    gl.viewport(x, y, side, side);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    ctx.setVp(0, 0);
    ctx.setLastWritten(targetFbo, ctx.simIsFloat);
    ctx.fbosClean2D = false;
  }

  /** The same over a picture of the piece in which that has `res` cells a side, as far as there is any of it: the full rows of its squares, and by itself what stands in a last one that is not full. (Of three sheets a quarter of the picture has none.) */
  function blitPiece(targetFbo, res) {
    const { gl } = ctx, rest = sheetsOf(ctx.currentDomain) % ctx.across, full = usedRows(res) - (rest ? res : 0);
    blit(targetFbo, texSide(res), full);
    if (!rest) return;
    gl.viewport(0, full, rest * res, res);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    ctx.setVp(0, 0);
  }

  /**
   * The same over those rows of a grid of `res` cells a side alone that have any of the piece, by a program whose vertices are told of them (`uRows`: fluid-piece-rows.js); but over all of it where another than a closed figure sees the ink. The Pattern
   * has the whole disc, and where its copies are small a pixel of it is the mean of many cells, of those beside the piece too: with nothing there the copies of 237 were darker along their sides, by up to 88 of 255, once the Surface had been in front.
   */
  let rows = null, rowsFor = null;
  function blitRows(targetFbo, res, uRows) {
    if (rowsFor !== ctx.currentDomain) { rowsFor = ctx.currentDomain; rows = pieceRows(rowsFor); }
    const isWorn = ctx.isLaid && ctx.worn > 0;
    ctx.gl.uniform2fv(uRows, isWorn ? rows : WHOLE);
    blit(targetFbo, res, res, isWorn ? 6 * ROWS : 3);
  }

  Object.assign(ctx, {
    // (the viewport as it was set last: an engine that sets it itself says so, 0 by 0 where it is not known after)
    setVp(w, h) { ctx.curVpW = w; ctx.curVpH = h; },
    syncViewport(w, h) { if (ctx.curVpW !== w || ctx.curVpH !== h) { ctx.gl.viewport(0, 0, w, h); ctx.curVpW = w; ctx.curVpH = h; } },
    setLastWritten(fbo, isFloat) { ctx.lastWrittenFbo = fbo; ctx.lastWrittenIsFloat = isFloat; },
    mark2DFbosDirty() { ctx.fbosClean2D = false; },
    /** The fields of a card's first grids are made clamped (createFbo). */
    wrapFromTheFirst() { wrapNowS = wrapNowT = ctx.gl.CLAMP_TO_EDGE; },
    createFbo, makeGrids, ensureShutFbos, acquireUvCacheFbo, setDyeGrid, setSimGrid, layOut, setSimWrap, clearAllFbos, forgetPictures, setPassState, blit, blitSquare, blitPiece, blitRows, texSide, usedRows, starsSide,
  });
}
