// fluid-display-hyp-uv.js — where each pixel of a sharp hyperbolic picture falls in the piece, folded once and kept: a frame at rest reads it
// and folds nothing, and one that goes too slowly for a blur has its own, folded anew.

import { det as hypDet } from './hyp.js';
import { toColMajor3 } from './fluid-gl-programs.js';
import {
  updateCuspVisibility,
  anyCuspZoomed,
  anyCuspVisible,
} from './fluid-gl-cusps.js';
import { bindHypScreenUniforms, bindInks } from './fluid-display-uniforms.js';
import { inkCode, wallCode } from './color-sym.js';
import { sheetsOf } from './tc-inks.js';
import { countPasses } from './fluid-display-metrics.js';
import { UHP_ID, RADIAL_ID } from './chart-ids.js';
import { bindRingStep, ownScale, pieceRound } from './fluid-ring-round.js';
import { bakeOf } from './fluid-display-plain.js';

// A horizontal screen shift is a symmetry only if UHP infinity is this
// cusp's tip. In its frame the map is then (x,y) -> (±k*x+b,k*y):
// the null vector at infinity becomes (0,-k,k). One *whole* turn there
// translates x by 1, including both mirrors of an ideal corner. A Time
// + Color cover has its own (often longer) periods in kernelCusps.
export function uhpPeriodPx(domain, M, G, before = null) {
  // (three inks in slots have no cusp. On a wheel of inks `ends` has how often it takes to go round for the colours to come round too: tc-inks.js)
  if (G.deep || G.chartId !== UHP_ID || (domain.colorSym && !domain.tc)) return 0;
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

/**
 * How often the picture shows the piece again, for a program that brings its pixels home (screenToFoldQ): across the half-plane by uhpPeriodPx, which is given back, and round a tube's ring by the turn after which the piece comes again.
 */
export function bindPeriod(gl, u, domain, M, G, before = null) {
  const across = uhpPeriodPx(domain, M, G, before);
  gl.uniform1f(u.uUhpPeriod, across);
  bindRingStep(gl, u, pieceRound(domain, M, G));
  return across;
}

// (the picture of this frame, by every number that says where its pixels fall, on which sheet, and in whose colours)
const staticUvCand = new Float64Array(31);

// Whether the picture stands where it stood a frame ago, by those numbers: they are kept as the cache's key, and once the picture
// has moved its places are no longer good.
function standsStill(ctx, frame, M) {
  const { W, H, wPx, hPx, cx, cy, Rpx, G } = frame;
  const uvCache = ctx.uvCache, staticUvKey = uvCache.key, cand = staticUvCand;
  cand[0] = ctx.domainSeq; cand[1] = wPx; cand[2] = hPx; cand[3] = W; cand[4] = H;
  // (a radial view, chart 5: which of them and its number stand where the half-plane's rim and unit do, which it has not)
  const radialG = G.chartId === RADIAL_ID;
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
  const colorSym = ctx.currentDomain?.colorSym, perm = frame.picToDom?.colorPerm;
  cand[29] = colorSym && perm ? wallCode(colorSym, inkCode(colorSym, perm), sheetsOf(ctx.currentDomain) && perm[2]) : 0;
  // (the geodesic strip under a slider shows the piece longer or shorter with every picture, and nothing else of it is another; its far repeats stood still from one new piece to the next)
  cand[30] = ownScale(ctx.currentDomain, G);
  let sameKey = !frame.shut;
  for (let i = 0; sameKey && i < cand.length; i++) sameKey = staticUvKey[i] === cand[i];
  if (!sameKey) {
    staticUvKey.set(cand);
    uvCache.valid = false;
  }
  return sameKey;
}

// Fold every pixel once, into the cache's target (`cusps`: with the cusps' own places beside; `wide`: the target has room for them).
function bakeDisplayUv(ctx, frame, F, cusps, wide) {
  const { wPx, hPx, G } = frame, { M } = F;
  const { gl, uvCache, cuspGL } = ctx, fmt = wide ? ctx.displayUvCuspFmt : ctx.displayUvFmt;
  if (!uvCache.fbo || uvCache.fbo.w !== wPx || uvCache.fbo.h !== hPx || uvCache.fbo.isCusp !== wide) {
    if (typeof ctx.acquireUvCacheFbo === 'function') {
      ctx.acquireUvCacheFbo(wPx, hPx, fmt, wide);
    } else {
      if (uvCache.fbo) {
        gl.deleteFramebuffer(uvCache.fbo.fbo);
        gl.deleteTexture(uvCache.fbo.tex);
      }
      uvCache.fbo = ctx.createFbo(wPx, hPx, fmt.internal, fmt.format, fmt.type, gl.NEAREST);
      uvCache.fbo.isCusp = wide;
    }
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, uvCache.fbo.fbo);
  gl.clear(gl.COLOR_BUFFER_BIT);   // (as drawFullscreen, gl-utils.js, which has why: 26 MB on his iPad)
  ctx.syncViewport(wPx, hPx);
  const bakeDisplayUvP = bakeOf(ctx), u = bakeDisplayUvP.u;
  gl.useProgram(bakeDisplayUvP.prog);
  bindHypScreenUniforms(ctx, frame, F, u, wPx, hPx);
  gl.uniformMatrix3fv(u.uPicToDom, false, toColMajor3(M, ctx.mat3Scratch));
  uvCache.uhpPeriod = bindPeriod(gl, u, ctx.currentDomain, M, G);
  gl.uniform1i(u.uWallCount, F.wallCount);
  gl.uniform1i(u.uMaxFoldSteps, ctx.MAX_FOLD_STEPS);
  gl.uniform1f(u.uInradiusCosh, ctx.inradiusCosh);
  bindInks(gl, u, ctx.currentDomain?.colorSym || null, frame.picToDom?.colorPerm);
  if (u.uHasFunnel != null) {
    gl.uniform1i(u.uHasFunnel, ctx.currentDomain && ctx.currentDomain.hasFunnel ? 1 : 0);
  }
  if (cusps && typeof cuspGL.bindBakeUniforms === 'function') {
    cuspGL.bindBakeUniforms(u);
  } else if (u.uCuspCount != null) {
    gl.uniform1i(u.uCuspCount, 0);
  }
  gl.bindVertexArray(ctx.emptyVao);
  gl.drawArrays(gl.TRIANGLES, 0, F.drawVerts);
  countPasses(ctx, 1);
  uvCache.valid = true;
  uvCache.cusps = cusps;
}

/**
 * Before the picture is drawn: whether its cusps are shown (F.showCusps), whether its places can be kept (F.canCacheUv) and
 * with the cusps' beside them (F.needCuspUv), and the keeping itself, where it is drawn sharp (planHypPicture).
 */
export function keepStaticUv(ctx, frame, F) {
  const { W, H, wPx, hPx, cx, cy, Rpx, G, shut, cuspCadenceR } = frame;
  const { M, hasCusps } = F;
  const { uvCache, cuspState, currentDomain, displayUvCuspFmt, displayUvFmt } = ctx;
  const sameKey = standsStill(ctx, frame, M);

  if (hasCusps && (!sameKey || !cuspState.visValid)) {
    updateCuspVisibility(cuspState, currentDomain, G, cx, cy, Rpx, W, H, M, ctx.inradiusCosh, ctx.MAX_FOLD_STEPS);
  }
  const cuspCount = hasCusps ? ctx.cuspGL.count() : 0;
  const showCusps = hasCusps && cuspCadenceR !== 'off' && (cuspCadenceR !== 'zoom' || anyCuspZoomed(cuspState, cuspCount));
  const anyCuspVis = showCusps ? anyCuspVisible(cuspState, cuspCount) : false;
  // (three inks in slots: a triangle of three walls, which is folded as fast as it is kept)
  const slots = currentDomain?.colorSym?.mode === 1;
  const needCuspUv = showCusps && !!displayUvCuspFmt;
  const canCacheUv = slots
    ? false
    : (!showCusps
      ? !!displayUvFmt
      : (needCuspUv || (!anyCuspVis && !!displayUvFmt)));
  // (the places alone need half the room. Where the first picture of a visit was of a piece with cusps the program was not drawn with into such a picture yet: until it was, those of its lowest level, where the cusps are shown no more, and those of a surface without any go where the others went)
  const wide = needCuspUv || (canCacheUv && !!displayUvCuspFmt && !!ctx.hasPlainUv && !ctx.hasPlainUv());
  if (uvCache.cusps !== needCuspUv || uvCache.fbo?.isCusp !== wide) uvCache.valid = false;

  const bakeCacheReady = !ctx.hasParallelCompile || (!!ctx.peekBakeDisplayUvP && !!ctx.peekDisplayCachedHP);
  if (!shut && canCacheUv && !bakeCacheReady && typeof ctx.stageCorePending === 'function') {
    ctx.stageCorePending('H');
  }
  // (whether it stands or goes. Until Wed 30 Dec 2026 the first picture after a motion, and each step under a third of a pixel, was folded by the program of the shutter's sharp picture straight into the one that is shown. For that kind of picture alone
  //  a card that never met that program built it a second time, 0.14 s on an M4, and every picture stood behind that. This way it is the same to the byte, or to a level in a few pixels, and takes the card as long)
  if (F.isSharp && canCacheUv && bakeCacheReady && !uvCache.valid && (!F.isUhp || F.meshYMax > 0)) {
    bakeDisplayUv(ctx, frame, F, needCuspUv, wide);
    // Pre-allocate full-size shutter FBOs while at rest so the very first fast swipe/turn
    // never stalls deleting and reallocating two full-resolution Retina textures mid-gesture.
    ctx.ensureShutFbos(Math.max(64, wPx), Math.max(64, hPx));
  }

  F.showCusps = showCusps;
  F.needCuspUv = needCuspUv;
  F.canCacheUv = canCacheUv;
}
