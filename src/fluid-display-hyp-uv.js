// fluid-display-hyp-uv.js — where each pixel of a hyperbolic picture that stands still falls in the piece, folded once and
// kept: a frame at rest reads it and folds nothing.

import { det as hypDet } from './hyp.js';
import { toColMajor3 } from './fluid-gl-programs.js';
import {
  updateCuspVisibility,
  anyCuspZoomed,
  anyCuspVisible,
} from './fluid-gl-cusps.js';
import { bindHypScreenUniforms } from './fluid-display-uniforms.js';

const _staticUvCand = new Float64Array(29);

const hypUvScratch = { showCusps: false, needCuspUv: false, canCacheUv: false };

// A horizontal screen shift is a symmetry only if UHP infinity is this
// cusp's tip. In its frame the map is then (x,y) -> (±k*x+b,k*y):
// the null vector at infinity becomes (0,-k,k). One *whole* turn there
// translates x by 1, including both mirrors of an ideal corner. A Time
// + Color cover has its own (often longer) periods in kernelCusps.
export function uhpPeriodPx(domain, M, G, before = null) {
  if (G.deep || G.chartId !== 1 || domain.colorSym) return 0;
  const ends = domain.tc ? domain.ends : domain.allCusps;
  if (!ends?.length) return 0;
  const { sinA, cosA, S, W } = G;
  function scale(B, A) {
    const x = A[0] * sinA + A[1] * cosA + A[2];
    const y = A[3] * sinA + A[4] * cosA + A[5];
    const z = A[6] * sinA + A[7] * cosA + A[8];
    const lateral = B[0] * x + B[1] * y + B[2] * z;
    const vertical = B[3] * x + B[4] * y + B[5] * z;
    const k = B[6] * x + B[7] * y + B[8] * z;
    return Math.abs(lateral) < 1e-8 && Math.abs(vertical + k) < 1e-8 ? k : 0;
  }
  for (const { Finv } of ends) {
    const k = scale(Finv, M);
    // Leave the ordinary fold alone unless several full periods fit.
    if (!(k > 0 && W * k > 4 * S)) continue;
    // A single-pass shutter shares the point between both cameras. The
    // same translation must work in both, even across a change of tile.
    if (before && (Math.abs(scale(Finv, before) - k) > 1e-8 || hypDet(M) * hypDet(before) < 0)) return 0;
    return S / k;
  }
  return 0;
}

export function maybeBakeStaticDisplayUv(ctx, frame, M, wallCount, meshMode, meshR, meshYMax, drawVerts, isUhp, hasCusps) {
  const { W, H, wPx, hPx, cx, cy, Rpx, G, shut, cuspCadenceR } = frame;
  const gl = ctx.gl;
  const uvCache = ctx.uvCache;
  const staticUvKey = uvCache.key;
  const domainSeq = ctx.domainSeq;
  const cuspGL = ctx.cuspGL;
  const cuspState = ctx.cuspState;

  const cand = _staticUvCand;
  cand[0] = domainSeq; cand[1] = wPx; cand[2] = hPx; cand[3] = W; cand[4] = H;
  // (a radial view, chart 5: which of them and its number stand where the half-plane's rim and unit do, which it has not)
  const radialG = G.chartId === 5;
  cand[5] = G.chartId; cand[6] = radialG ? G.rk : G.y0; cand[7] = radialG ? G.ra : G.S; cand[8] = G.cosA; cand[9] = G.sinA;
  cand[10] = cx; cand[11] = cy; cand[12] = G.deep ? 0 : Rpx;
  for (let i = 0; i < 9; i++) cand[13 + i] = M[i];
  if (G.deep) {
    cand[22] = G.deep.mode; cand[23] = G.deep.nx; cand[24] = G.deep.ny;
    cand[25] = G.deep.h0Px; cand[26] = G.deep.kap; cand[27] = G.deep.vRefPx;
    cand[28] = G.deep.mode === 2 ? G.deep.scalePx : 0;
  } else {
    cand[22] = 0; cand[23] = 0; cand[24] = 0; cand[25] = 0; cand[26] = 0; cand[27] = 0; cand[28] = 0;
  }
  let sameKey = !shut;
  for (let i = 0; sameKey && i < 29; i++) sameKey = staticUvKey[i] === cand[i];
  if (sameKey) {
    uvCache.streak++;
  } else {
    staticUvKey.set(cand);
    uvCache.streak = 0;
    uvCache.valid = false;
  }

  if (hasCusps && (!sameKey || !cuspState.visValid)) {
    updateCuspVisibility(cuspState, ctx.currentDomain, G, cx, cy, Rpx, W, H, M, ctx.inradiusCosh, ctx.MAX_FOLD_STEPS, frame.activeMovingTouch ? 9 : 15);
  }
  const cuspCount = hasCusps ? cuspGL.count() : 0;
  const showCusps = hasCusps && cuspCadenceR !== 'off' && (cuspCadenceR !== 'zoom' || anyCuspZoomed(cuspState, cuspCount));
  const anyCuspVis = showCusps ? anyCuspVisible(cuspState, cuspCount) : false;
  const displayUvCuspFmt = ctx.displayUvCuspFmt;
  const displayUvFmt = ctx.displayUvFmt;
  const hasColorSym = !!(ctx.currentDomain && ctx.currentDomain.colorSym);
  const needCuspUv = showCusps && !!displayUvCuspFmt;
  const canCacheUv = hasColorSym
    ? false
    : (!showCusps
      ? !!displayUvFmt
      : (needCuspUv || (!anyCuspVis && !!displayUvFmt)));
  const activeUvFmt = needCuspUv ? displayUvCuspFmt : displayUvFmt;
  if (uvCache.fbo && uvCache.fbo.isCusp !== needCuspUv) uvCache.valid = false;

  const bakeCacheReady = !ctx.hasParallelCompile || (!!ctx.peekBakeDisplayUvP && !!ctx.peekDisplayCachedHP);
  if (!shut && canCacheUv && !bakeCacheReady && typeof ctx.stageCorePending === 'function') {
    ctx.stageCorePending('H');
  }
  if (!shut && canCacheUv && bakeCacheReady && (uvCache.streak >= 1 || uvCache.bakedDomainSeq !== domainSeq) && !uvCache.valid && (!isUhp || meshYMax > 0)) {
    if (!uvCache.fbo || uvCache.fbo.w !== wPx || uvCache.fbo.h !== hPx || uvCache.fbo.isCusp !== needCuspUv) {
      if (typeof ctx.acquireUvCacheFbo === 'function') {
        ctx.acquireUvCacheFbo(wPx, hPx, activeUvFmt, needCuspUv);
      } else {
        if (uvCache.fbo) {
          gl.deleteFramebuffer(uvCache.fbo.fbo);
          gl.deleteTexture(uvCache.fbo.tex);
        }
        uvCache.fbo = ctx.createFbo(wPx, hPx, activeUvFmt.internal, activeUvFmt.format, activeUvFmt.type, gl.NEAREST);
        uvCache.fbo.isCusp = needCuspUv;
      }
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, uvCache.fbo.fbo);
    ctx.syncViewport(wPx, hPx);
    const bakeDisplayUvP = ctx.bakeDisplayUvP;
    gl.useProgram(bakeDisplayUvP.prog);
    bindHypScreenUniforms(ctx, frame, bakeDisplayUvP.u, meshMode, meshR, meshYMax, wPx, hPx, 1);
    gl.uniformMatrix3fv(bakeDisplayUvP.u.uPicToDom, false, toColMajor3(M, ctx.mat3Scratch));
    uvCache.uhpPeriod = uhpPeriodPx(ctx.currentDomain, M, G);
    gl.uniform1f(bakeDisplayUvP.u.uUhpPeriod, uvCache.uhpPeriod);
    gl.uniform1i(bakeDisplayUvP.u.uWallCount, wallCount);
    gl.uniform1i(bakeDisplayUvP.u.uMaxFoldSteps, ctx.MAX_FOLD_STEPS);
    gl.uniform1f(bakeDisplayUvP.u.uInradiusCosh, ctx.inradiusCosh);
    if (bakeDisplayUvP.u.uHasFunnel != null) {
      gl.uniform1i(bakeDisplayUvP.u.uHasFunnel, ctx.currentDomain && ctx.currentDomain.hasFunnel ? 1 : 0);
    }
    if (needCuspUv && typeof cuspGL.bindBakeUniforms === 'function') {
      cuspGL.bindBakeUniforms(bakeDisplayUvP.u);
    } else if (bakeDisplayUvP.u.uCuspCount != null) {
      gl.uniform1i(bakeDisplayUvP.u.uCuspCount, 0);
    }
    gl.bindVertexArray(ctx.emptyVao);
    gl.drawArrays(gl.TRIANGLES, 0, drawVerts);
    if (ctx.perfHooks && typeof ctx.perfHooks.addCount === 'function') ctx.perfHooks.addCount('fboPasses', 1);
    uvCache.valid = true;
    uvCache.bakedDomainSeq = domainSeq;
    // Pre-allocate full-size shutter FBOs while at rest so the very first fast swipe/turn
    // never stalls deleting and reallocating two full-resolution Retina textures mid-gesture.
    ctx.ensureShutFbos(Math.max(64, wPx), Math.max(64, hPx));
  }

  hypUvScratch.showCusps = showCusps;
  hypUvScratch.needCuspUv = needCuspUv;
  hypUvScratch.canCacheUv = canCacheUv;
  return hypUvScratch;
}
