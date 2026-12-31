// fluid-display-hyp.js — a frame of the fluid on a hyperbolic surface: the fine window (fluid-display-hyp-child.js), then
// the picture: sharp, from the places kept for it (fluid-display-hyp-uv.js), or exposed over the step it made
// (fluid-display-hyp-shut.js).

import { flag } from './flags.js';
import { MAX_FLUID_WALLS } from './fluid-shaders-sim.js';
import { fluidDarkMode } from './fluid-shaders-common.js';
import { computeViewportPptGrid, sampleUhpFold, inkPitchH } from './fluid-ppt.js';
import * as plan from './plan-fluid-render.js';
import { I3 } from './gl-math.js';
import { COS_PI_12, bindHypChildDisplay, bindInks } from './fluid-display-uniforms.js';
import { syncHyperbolicChild } from './fluid-display-hyp-child.js';
import { showTurnFilm, isChildActiveNow } from './fluid-display-child.js';
import { keepStaticUv } from './fluid-display-hyp-uv.js';
import { shockForceSyncNow, sceneFboOf, beginTwoDBloomScene } from './fluid-display-scene.js';
import { setMipFilter, prepareLinMip } from './fluid-display-mip.js';
import { bindCommonDisplayHUniforms, drawHypPicture, planHypPicture, prepareDeepSlide, tellSharp } from './fluid-display-hyp-shut.js';
import { setFidelityOut } from './fluid-display-metrics.js';
import { UHP_ID, BAND_ID, RADIAL_ID } from './chart-ids.js';
import { isStripGeom } from './strip-chart.js';
import { displayOf, mayShowCusps } from './fluid-display-plain.js';
import { pieceRound } from './fluid-ring-round.js';
import { sheetsOf } from './tc-inks.js';

/**
 * What the steps of one frame hand to each other: one record, written again at every frame (none is made for it).
 *   M             the picture to the piece                         wallCount     the piece's walls, as the shaders hold them
 *   isUhp         a picture that is a rectangle of the plane, and no round
 *   meshMode, meshR, meshYMax, drawVerts      the mesh the picture is drawn on
 *   hypChildOn    the fine window is shown                         mainOutFbo    where the frame is painted (null: the canvas)
 *   hasCusps, showCusps         the piece has inks of its cusps' own, and this frame shows them
 *   isSmeared, isSharp, filter  it is exposed by the shutter's passes; it is drawn sharp, and with which filter then (planHypPicture)
 *   isPlain, readsRelief, laysStars   which of the display's texts it takes, and what of a whole one it asks for (fluid-display-plain.js, choosePlain)
 *   canCacheUv, needCuspUv      the places of a sharp picture can be kept, and with the cusps' beside them
 *   shownDyeFbo, linMipObjH     the ink that is shown, and the small picture of its light, or null
 *   didMip        coarser copies of the one or the other are read
 */
const hypFrame = {
  M: I3, wallCount: 0, isUhp: false, meshMode: 0, meshR: 0, meshYMax: 0, drawVerts: 0,
  hypChildOn: false, mainOutFbo: null, hasCusps: false, showCusps: false, isSmeared: false, isSharp: true, filter: 0, isPlain: false, readsRelief: false, laysStars: false, canCacheUv: false, needCuspUv: false,
  shownDyeFbo: null, linMipObjH: null, didMip: false,
};

// How fine the ink stands on the screen with the fine window over it, at the weight it is shown with.
function measureWithWindow(ctx, frame, M, hypPlan, hypZoomGL, blendWeight) {
  const { W, H, chart, uhpAngle, zoom, G, curDpr } = frame;
  const wi = typeof hypZoomGL.winInfo === 'function' ? hypZoomGL.winInfo() : null;
  return computeViewportPptGrid(ctx.currentDomain, chart, {
    W, H, zoom, uhpAngle, G, dpr: curDpr, dyeRes: ctx.DYE_RES, simRes: ctx.SIM_RES, M, maxFoldSteps: ctx.MAX_FOLD_STEPS,
    hypChild: {
      active: true, halfR: hypZoomGL.halfR(), dyeRes: hypZoomGL.dyeRes, simRes: hypZoomGL.simRes, blendWeight,
      invC: typeof hypZoomGL.childInvC === 'function' ? hypZoomGL.childInvC() : hypPlan.Cinv,
      ...(wi ? { mode: wi.mode, center: wi.center, half: wi.half, dyeW: wi.dyeW, dyeH: wi.dyeH, simW: wi.simW, simH: wi.simH, feather: wi.feather, round: wi.round } : null),
    },
  });
}

// The flow of the ink under this picture, for the shock filter: painted once the picture is (finishTwoDRender).
function paintShockVelocity(ctx, frame, out, F) {
  const { W, H, cx, cy, Rpx, G } = frame, gl = ctx.gl;
  if (ctx.wallUbo) gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, ctx.wallUbo);
  out.shockPassRef.renderVelocityH({
    velTex: ctx.velFbo ? ctx.carrier().tex : null,
    chartId: G.chartId,
    uhp: [G.y0, G.S, G.cosA, G.sinA],
    center: [cx, cy],
    rpx: G.deep ? 1 : Rpx,
    deep: G.deep || null,
    radial: G.chartId === RADIAL_ID ? G : null,
    size: [W, H],
    picToDom: F.M,
    uhpPeriod: frame.uhpPeriod || 0,
    round: pieceRound(ctx.currentDomain, F.M, G),
    wallCount: F.wallCount,
    maxFoldSteps: ctx.MAX_FOLD_STEPS,
    inradiusCosh: ctx.inradiusCosh,
    domCenter: [ctx.domCx, ctx.domCy],
    domHalf: [ctx.across * ctx.domHx, ctx.across * ctx.domHy],
    colorSym: ctx.currentDomain.colorSym || null,
    onSheet: sheetsOf(ctx.currentDomain) ? frame.picToDom?.colorPerm?.[2] || 0 : 0,
    forceSync: shockForceSyncNow(ctx, frame),
  });
}

// The ink of the frame, and coarser copies of it, or of a small picture of its light, for where the picture shrinks it.
function mipHypDye(ctx, frame, F) {
  const { gl, currentDomain } = ctx;
  const shownDyeFbo = F.shownDyeFbo = ctx.displayDye();
  // The fine window covers the magnified region only. The disc rim and
  // half-plane horizon still need the parent pyramid, especially when
  // the shutter's active resolution falls during a fast touch.
  const canMip = !!(gl.LINEAR_MIPMAP_LINEAR && typeof gl.generateMipmap === 'function');
  // (three inks in slots have none: ∗238c. A wheel's light is turned as its ink is, fluid-shaders-parts-h.js, HYP_RIM_FINISH_GLSL)
  const linMipObjH = F.linMipObjH = canMip && !frame.overlay && currentDomain.colorSym?.mode !== 1 && !currentDomain.hasFunnel
    ? prepareLinMip(ctx, shownDyeFbo, fluidDarkMode(frame.dark, frame.args?.jets), gl.CLAMP_TO_EDGE)
    : null;
  F.didMip = canMip && (linMipObjH ? true : setMipFilter(gl, shownDyeFbo, true));
  if (F.didMip && F.showCusps) ctx.cuspGL.displayMip(setMipFilter, true);
}

// The picture, from the places kept for it where it is sharp and they are good.
function paintHypPicture(ctx, frame, F) {
  const { wPx, hPx } = frame;
  const { gl, uvCache } = ctx;
  prepareDeepSlide(ctx, frame);
  try {
    if (F.isSharp && F.canCacheUv && uvCache.valid && uvCache.fbo && uvCache.cusps === F.needCuspUv) {
      frame.uhpPeriod = uvCache.uhpPeriod;
      const displayCachedHP = displayOf(ctx, 'displayCachedHP', F), u = displayCachedHP.u;
      gl.useProgram(displayCachedHP.prog);
      bindCommonDisplayHUniforms(ctx, frame, F, u, wPx, hPx, F.filter, F.needCuspUv);
      bindHypChildDisplay(ctx, frame, F, u, 0, 0, false);
      bindInks(gl, u, ctx.currentDomain.colorSym || null, null);
      gl.uniform1i(u.uDisplayUv, uvCache.fbo.attach(5));
      gl.bindVertexArray(ctx.emptyVao);
      gl.drawArrays(gl.TRIANGLES, 0, F.drawVerts);
      tellSharp(ctx, frame, F);
    } else {
      drawHypPicture(ctx, frame, F);
    }
  } finally {
    if (F.didMip && F.showCusps) ctx.cuspGL.displayMip(setMipFilter, false);
    if (F.didMip) setMipFilter(gl, F.linMipObjH || F.shownDyeFbo, false);
  }
}

// How well the walls' folds end at the sides of a half-plane, four times a second at most.
function sampleFold(ctx, frame, out, F) {
  const { G } = frame;
  // Sample from the actual uniform (or the baked UVs), never a second
  // guess about the shutter path. No extra WebGL work or readback.
  if (F.isUhp && frame.uhpPeriod != null) {
    const now = performance.now();
    // A short turn can lose periodic reduction and go back to the
    // cached view before the next poll. Check that direct pass too,
    // but never resample it every frame at the boundary.
    if (frame.foldDomain !== ctx.domainSeq || now >= frame.foldDue ||
        (!frame.uhpPeriod && now >= frame.directDue)) {
      frame.foldDomain = ctx.domainSeq;
      frame.foldDue = now + 250;
      if (!frame.uhpPeriod) frame.directDue = frame.foldDue;
      out.uhpFold = sampleUhpFold(G, F.M, ctx.currentDomain.walls, F.wallCount, ctx.inradiusCosh,
        ctx.MAX_FOLD_STEPS, frame.uhpPeriod);
    }
  }
}

// The part of the canvas that a round picture of radius r (CSS px) is in: left, bottom, right and top, of 1. In the midst of a zoom it is in all that it was in over the two steps that its exposure may reach back, for the
// rim is exposed too (fluid-shaders-flow-h.js).
const box = [0, 0, 1, 1];
function roundBox({ W, H, cx, cy, shut, before }, r) {
  const f = Math.exp(-2 * ((shut && before?.zoomLogDelta) || 0)), x = cx + (f - 1) * (before?.zoomOffsetX || 0), y = cy + (f - 1) * (before?.zoomOffsetY || 0), R = f * r;
  box[0] = Math.min(cx - r, x - R) / W; box[1] = 1 - Math.max(cy + r, y + R) / H; box[2] = Math.max(cx + r, x + R) / W; box[3] = 1 - Math.min(cy - r, y - R) / H;
  return box;
}

const hypLowTierS = { stepRateKnob: undefined, perfGovernor: undefined, useBilinear: 0 };

export function renderHyperbolicBranch(ctx, frame, out) {
  const { W, H, wPx, hPx, wholeDpr, Rpx, curDpr, G, chart, zoom, picToDom } = frame;
  const { currentDomain, cuspGL } = ctx, F = hypFrame;
  // (the whole texts of the display are asked for with the solver, and both are made under the picture: until they are there it is drawn without the cusps' inks)
  const may = !!cuspGL && !!currentDomain.cusps?.length && mayShowCusps(ctx);
  F.hasCusps = ctx.cuspsShown = !!(cuspGL && cuspGL.count() > 0 && (!cuspGL.isReady || cuspGL.isReady(true))) && may;

  const M = F.M = (picToDom && picToDom.M) || I3;
  F.wallCount = Math.min(MAX_FLUID_WALLS, currentDomain.walls ? currentDomain.walls.length : 0);
  const hLow = hypLowTierS;
  hLow.stepRateKnob = ctx.readKnob('fluid.stepRate'); hLow.perfGovernor = flag('perf.governor'); hLow.useBilinear = frame.useBilinear;
  const lowTierH = plan.hypLowTier(ctx.dev, hLow);
  const { hypPlan, parentGridH, hypChildOn } = syncHyperbolicChild(ctx, frame, M, lowTierH);
  F.hypChildOn = hypChildOn;
  // (a film is shown on a picture with a texel to a pixel of the middle of the piece, where the view has that largest; and on a square one, for the display's programs are told one side)
  const asked = ctx.turnWanted?.() ? inkPitchH(chart, W * wholeDpr, H * wholeDpr, zoom, Math.max(ctx.domHx, ctx.domHy), 1) : 0;
  showTurnFilm(ctx, ctx.hypZoomGL, hypChildOn, asked > 0 ? [asked, asked] : null);

  ctx.dress?.(frame, F);          // (under a slider the rest of the picture is of the surface as it is now, and the fluid on its piece of a moment ago: fluid-slide-gl.js. It has its own again once this returns: fluid-gl-frame.js, drawTwoD)

  // (the whole pane, where the picture has no rim: past 16 times, and in the geodesic strip)
  const isUhp = F.isUhp = G.chartId === UHP_ID || G.chartId === BAND_ID, whole = !!G.deep || isStripGeom(G);
  F.meshMode = whole ? 0 : (isUhp ? 2 : 1);
  F.meshR = (whole || isUhp) ? 0 : (Rpx + 3.0 / curDpr) / COS_PI_12;
  F.meshYMax = whole ? H : (isUhp ? Math.max(0, Math.min(H, G.y0 + 3.0 / curDpr)) : H);
  F.drawVerts = whole ? 3 : (isUhp ? 6 : 30);
  if (F.meshMode === 1) out.box = roundBox(frame, Rpx + 3.0 / curDpr);

  planHypPicture(ctx, frame, F);
  keepStaticUv(ctx, frame, F);
  const hypZoomGLPre = ctx.hypZoomGL;
  const hPreBlend = (hypChildOn && hypZoomGLPre && hypZoomGLPre.isActive())
    ? (Number.isFinite(ctx.lastHypEffBlend) && ctx.lastHypEffBlend > 0 ? ctx.lastHypEffBlend : hypZoomGLPre.blendWeight())
    : 0;
  const hPreActive = !!(hypChildOn && hypZoomGLPre && hypZoomGLPre.isActive() && isChildActiveNow(ctx.prevRenderInfo.childActive, hPreBlend));
  const preGridH = hPreActive ? measureWithWindow(ctx, frame, F.M, hypPlan, hypZoomGLPre, hPreBlend) : parentGridH;
  const paints = !isUhp || F.meshYMax > 0;
  if (paints) mipHypDye(ctx, frame, F);
  beginTwoDBloomScene(ctx, frame, out, true, preGridH.centerPpt);
  F.mainOutFbo = sceneFboOf(out);
  if (out.shockActive && out.shockPassRef) out.shockVelFn = () => paintShockVelocity(ctx, frame, out, F);

  frame.uhpPeriod = null;
  if (paints) paintHypPicture(ctx, frame, F);

  // (the window's weight as it was shown: the frame's shutter may have faded it)
  const hypZoomGL = ctx.hypZoomGL;
  const hChildBlendRaw = (hypChildOn && hypZoomGL && hypZoomGL.isActive())
    ? (Number.isFinite(ctx.lastHypEffBlend) ? ctx.lastHypEffBlend : hypZoomGL.blendWeight())
    : 0;
  const hChildActive = !!(hypChildOn && hypZoomGL && hypZoomGL.isActive() && isChildActiveNow(ctx.prevRenderInfo.childActive, hChildBlendRaw));
  const fidelityGridH = hChildActive ? measureWithWindow(ctx, frame, F.M, hypPlan, hypZoomGL, hChildBlendRaw) : parentGridH;
  setFidelityOut(out, fidelityGridH, parentGridH, hChildActive, hChildActive ? 2 * hypZoomGL.halfR() : 0, W, H);
  sampleFold(ctx, frame, out, F);
}
