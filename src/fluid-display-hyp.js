// fluid-display-hyp.js — a frame of the fluid on a hyperbolic surface.

import { BAND_ID } from './chart.js';
import { flag } from './flags.js';
import { MAX_FLUID_WALLS } from './fluid-shaders-sim.js';
import { fluidDarkMode } from './fluid-shaders-common.js';
import { computeViewportPptGrid, sampleUhpFold } from './fluid-quality.js';
import * as plan from './plan-fluid-render.js';
import { COS_PI_12, IDENTITY_MAT3 } from './fluid-display-uniforms.js';
import { syncHyperbolicChild } from './fluid-display-hyp-child.js';
import { showTurnFilm, isChildActiveNow } from './fluid-display-child.js';
import { maybeBakeStaticDisplayUv } from './fluid-display-hyp-uv.js';
import { shockForceSyncNow, beginTwoDBloomScene } from './fluid-display-scene.js';
import { setMipFilter, prepareLinMip } from './fluid-display-mip.js';
import { bindCommonDisplayHUniforms, renderHyperbolicShutterComposite } from './fluid-display-hyp-shut.js';
import { setFidelityOut } from './fluid-display-metrics.js';

const hypLowTierS = { stepRateKnob: undefined, perfGovernor: undefined, useBilinear: 0 };
export function renderHyperbolicBranch(ctx, frame, out) {
  const {
    W, H, wPx, hPx, cx, cy, Rpx, curDpr, chart, uhpAngle, zoom, G,
    picToDom, dark, useBilinear, shut,
  } = frame;
  const gl = ctx.gl;
  const currentDomain = ctx.currentDomain;
  const cuspGL = ctx.cuspGL;
  const hasCusps = !!(cuspGL && cuspGL.count() > 0 && (!cuspGL.isReady || cuspGL.isReady(true)));
  const DYE_RES = ctx.DYE_RES;

  const M = (picToDom && picToDom.M) || IDENTITY_MAT3;
  const wallCount = Math.min(MAX_FLUID_WALLS, currentDomain.walls ? currentDomain.walls.length : 0);
  const hLow = hypLowTierS;
  hLow.stepRateKnob = ctx.readKnob('fluid.stepRate'); hLow.perfGovernor = flag('perf.governor'); hLow.useBilinear = useBilinear;
  const lowTierH = plan.hypLowTier(ctx.dev, hLow);
  const { hypPlan, parentGridH, hypChildOn } = syncHyperbolicChild(ctx, frame, M, lowTierH);
  showTurnFilm(ctx, ctx.hypZoomGL, hypChildOn);

  const isUhp = G.chartId === 1 || G.chartId === BAND_ID;   // (a picture that is a rectangle of the plane, and no round)
  const meshMode = G.deep ? 0 : (isUhp ? 2 : 1);
  const meshR = (G.deep || isUhp) ? 0 : (Rpx + 3.0 / curDpr) / COS_PI_12;
  const meshYMax = G.deep ? H : (isUhp ? Math.max(0, Math.min(H, G.y0 + 3.0 / curDpr)) : H);
  const drawVerts = G.deep ? 3 : (isUhp ? 6 : 30);

  const { showCusps, needCuspUv, canCacheUv } = maybeBakeStaticDisplayUv(
    ctx, frame, M, wallCount, meshMode, meshR, meshYMax, drawVerts, isUhp, hasCusps,
  );
  const hypZoomGLPre = ctx.hypZoomGL;
  const hPreBlend = (hypChildOn && hypZoomGLPre && hypZoomGLPre.isActive())
    ? (Number.isFinite(ctx.lastHypEffBlend) && ctx.lastHypEffBlend > 0 ? ctx.lastHypEffBlend : hypZoomGLPre.blendWeight())
    : 0;
  const hPreActive = !!(hypChildOn && hypZoomGLPre && hypZoomGLPre.isActive() && isChildActiveNow(ctx.prevRenderInfo.childActive, hPreBlend));
  const wiPre = hPreActive && typeof hypZoomGLPre.winInfo === 'function' ? hypZoomGLPre.winInfo() : null;
  const preGridH = hPreActive
    ? computeViewportPptGrid(currentDomain, chart, {
        W, H, zoom, uhpAngle, G, dpr: curDpr, dyeRes: DYE_RES, simRes: ctx.SIM_RES, M, maxFoldSteps: ctx.MAX_FOLD_STEPS,
        hypChild: {
          active: true, halfR: hypZoomGLPre.halfR(), dyeRes: hypZoomGLPre.dyeRes, simRes: hypZoomGLPre.simRes, blendWeight: hPreBlend,
          invC: typeof hypZoomGLPre.childInvC === 'function' ? hypZoomGLPre.childInvC() : hypPlan.Cinv,
          ...(wiPre ? { mode: wiPre.mode, center: wiPre.center, half: wiPre.half, dyeW: wiPre.dyeW, dyeH: wiPre.dyeH, simW: wiPre.simW, simH: wiPre.simH, feather: wiPre.feather } : null),
        },
      })
    : parentGridH;
  beginTwoDBloomScene(ctx, frame, out, true, preGridH.centerPpt);
  const mainOutFbo = out.shockActive ? out.shockPassRef.sceneFbo().fbo : (out.bloomActive ? out.bloomPassRef.sceneFbo().fbo : null);
  if (out.shockActive && out.shockPassRef) {
    out.shockVelFn = () => {
      if (ctx.wallUbo) gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, ctx.wallUbo);
      out.shockPassRef.renderVelocityH({
        velTex: ctx.velFbo?.read?.tex || null,
        chartId: G.chartId,
        uhp: [G.y0, G.S, G.cosA, G.sinA],
        center: [cx, cy],
        rpx: G.deep ? 1 : Rpx,
        deep: G.deep || null,
        radial: G.chartId === 5 ? G : null,
        size: [W, H],
        picToDom: M,
        uhpPeriod: frame.uhpPeriod || 0,
        wallCount,
        maxFoldSteps: ctx.MAX_FOLD_STEPS,
        inradiusCosh: ctx.inradiusCosh,
        domCenter: [ctx.domCx, ctx.domCy],
        domHalf: [ctx.domHx, ctx.domHy],
        forceSync: shockForceSyncNow(ctx, frame),
      });
    };
  }

  const uvCache = ctx.uvCache;
  frame.uhpPeriod = null;
  if (!isUhp || meshYMax > 0) {
    const shownDyeFbo = ctx.displayDye();
    // The fine window covers the magnified region only. The disc rim and
    // half-plane horizon still need the parent pyramid, especially when
    // the shutter's active resolution falls during a fast touch.
    const canMip = !!(gl.LINEAR_MIPMAP_LINEAR && typeof gl.generateMipmap === 'function');
    const hasColorSymH = !!(currentDomain && currentDomain.colorSym);
    const linMipObjH = canMip && !frame.overlay && !hasColorSymH && !currentDomain.hasFunnel
      ? prepareLinMip(ctx, shownDyeFbo, fluidDarkMode(dark, frame.args?.jets), gl.CLAMP_TO_EDGE, mainOutFbo, wPx, hPx)
      : null;
    const mipTargetH = linMipObjH || shownDyeFbo;
    const didMip = canMip && (linMipObjH ? true : setMipFilter(gl, shownDyeFbo, true));
    const cuspMip = didMip && showCusps;
    try {
      if (cuspMip) ctx.cuspGL.displayMip(setMipFilter, true);
      if (!shut && canCacheUv && uvCache.valid && uvCache.fbo && uvCache.fbo.isCusp === needCuspUv) {
        frame.uhpPeriod = uvCache.uhpPeriod;
        const displayCachedHP = ctx.displayCachedHP;
        gl.useProgram(displayCachedHP.prog);
        bindCommonDisplayHUniforms(ctx, frame, displayCachedHP.u, shownDyeFbo, meshMode, meshR, meshYMax, wPx, hPx, 1, useBilinear, didMip, hasCusps && needCuspUv, needCuspUv, hypChildOn, 0, 0, false, linMipObjH);
        gl.uniform1i(displayCachedHP.u.uDisplayUv, uvCache.fbo.attach(5));
        gl.bindVertexArray(ctx.emptyVao);
        gl.drawArrays(gl.TRIANGLES, 0, drawVerts);
      } else {
        renderHyperbolicShutterComposite(
          ctx, frame, M, wallCount, meshMode, meshR, meshYMax, drawVerts,
          mainOutFbo, hasCusps, showCusps, hypChildOn, didMip, linMipObjH,
        );
      }
    } finally {
      if (cuspMip) ctx.cuspGL.displayMip(setMipFilter, false);
      if (didMip) setMipFilter(gl, mipTargetH, false);
    }
  }

  const hypZoomGL = ctx.hypZoomGL;
  const hChildBlendRaw = (hypChildOn && hypZoomGL && hypZoomGL.isActive())
    ? (Number.isFinite(ctx.lastHypEffBlend) ? ctx.lastHypEffBlend : hypZoomGL.blendWeight())
    : 0;
  const hChildActive = !!(hypChildOn && hypZoomGL && hypZoomGL.isActive() && isChildActiveNow(ctx.prevRenderInfo.childActive, hChildBlendRaw));
  const wiPost = hChildActive && typeof hypZoomGL.winInfo === 'function' ? hypZoomGL.winInfo() : null;
  const fidelityGridH = hChildActive
    ? computeViewportPptGrid(currentDomain, chart, {
        W, H, zoom, uhpAngle, G, dpr: curDpr, dyeRes: DYE_RES, simRes: ctx.SIM_RES, M, maxFoldSteps: ctx.MAX_FOLD_STEPS,
        hypChild: {
          active: true, halfR: hypZoomGL.halfR(), dyeRes: hypZoomGL.dyeRes, simRes: hypZoomGL.simRes, blendWeight: hChildBlendRaw,
          invC: typeof hypZoomGL.childInvC === 'function' ? hypZoomGL.childInvC() : hypPlan.Cinv,
          ...(wiPost ? { mode: wiPost.mode, center: wiPost.center, half: wiPost.half, dyeW: wiPost.dyeW, dyeH: wiPost.dyeH, simW: wiPost.simW, simH: wiPost.simH, feather: wiPost.feather } : null),
        },
      })
    : parentGridH;
  setFidelityOut(out, fidelityGridH, parentGridH, hChildActive, hChildActive ? 2 * hypZoomGL.halfR() : 0, W, H);
  // Sample from the actual uniform (or the baked UVs), never a second
  // guess about the shutter path. No extra WebGL work or readback.
  if (isUhp && frame.uhpPeriod != null) {
    const now = performance.now();
    // A short turn can lose periodic reduction and go back to the
    // cached view before the next poll. Check that direct pass too,
    // but never resample it every frame at the boundary.
    if (frame.foldDomain !== ctx.domainSeq || now >= frame.foldDue ||
        (!frame.uhpPeriod && now >= frame.directDue)) {
      frame.foldDomain = ctx.domainSeq;
      frame.foldDue = now + 250;
      if (!frame.uhpPeriod) frame.directDue = frame.foldDue;
      out.uhpFold = sampleUhpFold(G, M, currentDomain.walls, wallCount, ctx.inradiusCosh,
        ctx.MAX_FOLD_STEPS, frame.uhpPeriod);
    }
  }
}
