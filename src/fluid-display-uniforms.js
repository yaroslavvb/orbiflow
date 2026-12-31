// fluid-display-uniforms.js — what the display's programs are told alike: the mesh they are drawn on, the chart under a
// pixel, the cusps' inks, the hyperbolic fine window and the inks of a colour symmetry.

import { bindDeepUniforms, deepNear } from './hyp-deep-zoom.js';
import { bindRadialUniform, goesByLine } from './radial-chart.js';
import { ownScale } from './fluid-ring-round.js';
import { ballOf, fromAnchor, setBall, turnFrom, turnPx } from './ball-near.js';
import { I3, mul3 } from './gl-math.js';
import { toColMajor3 } from './fluid-gl-programs.js';
import { stepShutFade } from './fluid-zoom-core.js';
import { inkHome } from './color-sym.js';
import { PROJ_ID, RIEMANN_ID, RING_ID } from './chart-ids.js';

export const COS_PI_12 = 0.9659258262890683;

const CUSP_DYE_UNIFORMS = ['uCuspDye0', 'uCuspDye1', 'uCuspDye2', 'uCuspDye3'];
const childPose = new Float64Array(9);

export function setMeshUniforms(gl, u, cx, cy, W, H, meshMode, meshR, meshYMax) {
  gl.uniform1i(u.uMeshMode, meshMode);
  gl.uniform2f(u.uCenter, cx, cy);
  gl.uniform2f(u.uSize, W, H);
  if (u.uMeshR != null) gl.uniform1f(u.uMeshR, meshR);
  if (u.uMeshYMax != null) gl.uniform1f(u.uMeshYMax, meshYMax);
}

/**
 * The hyperbolic fine window (`hypOn`: it is shown) in the picture `frame`, faded where that has many moments or moves fast. `E`: the
 * way from this frame's pose to the picture's own, where that is another moment's (sourceAt, fluid-hyp-source.js).
 */
export function bindHypChildDisplay(ctx, { G, W, H }, u, hypOn, nTaps, mAlphaR, activePlay, E = null) {
  const gl = ctx.gl;
  const hypZoomGL = ctx.hypZoomGL;
  const mat3Scratch = ctx.mat3Scratch;
  const active = hypOn && hypZoomGL && hypZoomGL.isActive();
  // Units 0–6 are the parent, four cusps, cached UVs and the window.
  // Reset the sampler when inactive so a previous window cannot leak.
  if (u.uHypSpark != null) {
    // (over: the piece's own ink has none of them either, for they have a grid of their own: fluid-sparks-gl.js, apart. A film's picture has them)
    const over = !!ctx.sparks?.apart && !ctx.filmShown?.(), ink = (active || over) && ctx.displayStars?.();
    gl.uniform1i(u.uHypSpark, ink ? ink.attach(7) : 0);
    gl.uniform1f(u.uHypSparkGain, ink ? ctx.sparks.inkGain : 0);
    if (u.uHypSparkOver != null) gl.uniform1f(u.uHypSparkOver, over ? 1 : 0);
  }
  if (active) {
    const hr = hypZoomGL.halfR();
    const tapOver = (!activePlay && nTaps >= 6) ? Math.max(0, (nTaps - 5) / 3) : 0;
    const mThresh = activePlay ? 0.78 : 0.45;
    const mDenom = activePlay ? 0.22 : 0.40;
    const mOver = mAlphaR > mThresh ? Math.max(0, (mAlphaR - mThresh) / mDenom) : 0;
    const targetShutFade = Math.max(0, 1 - Math.min(1, Math.max(tapOver, mOver)));
    ctx.hypShutFade = stepShutFade(ctx.hypShutFade, targetShutFade);
    const bw = hypZoomGL.blendWeight() * ctx.hypShutFade;
    const wi = typeof hypZoomGL.winInfo === 'function' ? hypZoomGL.winInfo() : null;
    const hx = wi?.half?.[0] > 0 ? wi.half[0] : hr;
    const hy = wi?.half?.[1] > 0 ? wi.half[1] : hr;
    ctx.lastHypEffBlend = bw;
    if (u.uHypChildDye != null) gl.uniform1i(u.uHypChildDye, (ctx.slid?.window || hypZoomGL.shownTex()).attach(6));
    if (u.uHypChildParams != null) gl.uniform2f(u.uHypChildParams, hr > 0 ? 0.5 / hr : 0, bw);
    if (u.uHypChildDyeRes != null) gl.uniform1f(u.uHypChildDyeRes, hypZoomGL.dyeRes);
    if (u.uHypChildMode != null) gl.uniform1i(u.uHypChildMode, wi?.mode || 0);
    if (u.uHypChildCenter != null) gl.uniform2f(u.uHypChildCenter, wi?.center?.[0] || 0, wi?.center?.[1] || 0);
    if (u.uHypChildInv2Half != null) gl.uniform2f(u.uHypChildInv2Half, hx > 0 ? 0.5 / hx : 0, hy > 0 ? 0.5 / hy : 0);
    if (u.uHypChildFeather != null) gl.uniform1f(u.uHypChildFeather, wi?.feather > 0 ? wi.feather : 0.085);
    if (u.uHypChildDyeSize != null) gl.uniform2f(u.uHypChildDyeSize, wi?.dyeW || hypZoomGL.dyeRes, wi?.dyeH || hypZoomGL.dyeRes);
    if (u.uHypChildInvC != null) {
      const invC = typeof hypZoomGL.childInvC === 'function' ? hypZoomGL.childInvC() : I3, near = G.deep ? deepNear(G.deep, W, H) : null;
      if (near && u.uHypChildNear != null) gl.uniform1f(u.uHypChildNear, near.vRef);
      gl.uniformMatrix3fv(u.uHypChildInvC, false, toColMajor3(near ? mul3(invC, near.S, childPose) : E ? mul3(invC, E, childPose) : invC, mat3Scratch));
    }
    if (u.uHypChildRound != null) {
      const invC = goesByLine(G) ? hypZoomGL.childInvC() : null;
      gl.uniform3f(u.uHypChildRound, invC ? Math.asinh((E ? mul3(invC, E, childPose) : invC)[2]) : 0, wi?.round || 0, ownScale(ctx.currentDomain, G));
    }
  } else {
    ctx.lastHypEffBlend = 0;
    if (u.uHypChildDye != null) gl.uniform1i(u.uHypChildDye, 0);
    if (u.uHypChildParams != null) gl.uniform2f(u.uHypChildParams, 0, 0);
    if (u.uHypChildDyeRes != null) gl.uniform1f(u.uHypChildDyeRes, 0);
    if (u.uHypChildMode != null) gl.uniform1i(u.uHypChildMode, 0);
    if (u.uHypChildCenter != null) gl.uniform2f(u.uHypChildCenter, 0, 0);
    if (u.uHypChildInv2Half != null) gl.uniform2f(u.uHypChildInv2Half, 0, 0);
    if (u.uHypChildFeather != null) gl.uniform1f(u.uHypChildFeather, 0.085);
    if (u.uHypChildDyeSize != null) gl.uniform2f(u.uHypChildDyeSize, 0, 0);
    if (u.uHypChildInvC != null) gl.uniformMatrix3fv(u.uHypChildInvC, false, toColMajor3(I3, mat3Scratch));
  }
}

/** So many levels coarser than the picture's own the ink's average is taken for: more than there are, and it has no part in the picture. */
const NO_AVERAGE = 32;
/**
 * The hyperbolic picture's chart, on the mesh it is drawn on (F: fluid-display-hyp.js), for a target of outW x outH that shows
 * the window, or a box with the window in it (sourceAt, fluid-hyp-source.js).
 */
export function bindHypScreenUniforms(ctx, frame, F, u, outW, outH, box = null) {
  const { wPx, cx, cy, Rpx, curDpr, G } = frame;
  const gl = ctx.gl, l = box ? box.l : 0, t = box ? box.t : 0, W = box ? box.W : frame.W, H = box ? box.H : frame.H;
  // (the half-plane and a level strip end at y0; an upright strip goes on past the window's foot, as far as the box does)
  const meshYMax = !box ? F.meshYMax : F.isUhp && !G.upright ? Math.min(H, G.y0 + t + 3.0 / curDpr) : H;
  setMeshUniforms(gl, u, cx + l, cy + t, W, H, G.deep ? 0 : F.meshMode, F.meshR, meshYMax);
  gl.uniform1i(u.uChart, G.chartId);
  gl.uniform4f(u.uUhp, G.y0 + t, G.S, G.cosA, G.sinA);
  gl.uniform1f(u.uRpx, G.deep ? 1 : Rpx);
  gl.uniform1f(u.uDpr, curDpr * (outW / Math.max(1, wPx)) * (frame.W / W));
  gl.uniform2f(u.uInvPxScale, W / outW, H / outH);
  bindDeepUniforms(gl, u, G);
  bindRadialUniform(gl, u, G);
  // (by the pixels that the window has at level 0, at any level. Until Fri 25 Dec 2026 it was by those of the canvas, which a
  // level down makes smaller: an iPad's from 2,237 to 1,594 px across, and in that one picture the Jets of 3333 got 8 % brighter.
  // And where the ink has just gone to another grid, by how much its light has still to go over to that: fluid-gl-frame.js, weighLight)
  // (and none of it in the pictures that a closed figure wears of a flow that is stopped, which has each triangle in the finest of them: where one meets another of a fourth of its pixels the average was in the one and not in the other, and it is the
  // brighter of the two. 23∞ had a row of teeth across its thin streams there, by up to 28 of 255, once its ink had 2,048 cells a side, Wed 30 Dec 2026. On a card that has no finer ink for a figure it is as it was)
  if (u.uCoarser != null) gl.uniform1f(u.uCoarser, ctx.wornAsks && frame.args?.isOneOfSeveral ? NO_AVERAGE : Math.log2((frame.fullW / frame.W) / (outW / W) * ((ctx.shownSide ? ctx.shownSide() / ctx.across : ctx.DYE_RES) / frame.lightDye)));
  if (u.uDomCenter != null) gl.uniform2f(u.uDomCenter, ctx.domCx, ctx.domCy);
  // (as that of the whole picture, of which the piece has a square where that has sheets: fluid-sheets.js)
  if (u.uDomHalf != null) gl.uniform2f(u.uDomHalf, ctx.across * ctx.domHx, ctx.across * ctx.domHy);
}

/** A colour symmetry's inks for the painter (COLOR_TURN_GLSL), `sym` the piece's (none: null), and the colours `perm` of the copy that the picture stands on (picToDomMatrix). And how many sheets the piece's pictures have (fluid-sheets.js). */
export function bindInks(gl, u, sym, perm) {
  if (u.uColorSym != null) gl.uniform1i(u.uColorSym, sym ? sym.mode ?? 1 : 0);
  if (u.uSheets != null) gl.uniform1i(u.uSheets, sym?.sheets || 0);
  if (u.uColorPerm0 != null) gl.uniform3f(u.uColorPerm0, ...(perm || inkHome(sym)));
  if (!sym) return;
  if (u.uInk != null) gl.uniformMatrix3fv(u.uInk, false, sym.basis.M);
  if (u.uInkInv != null) gl.uniformMatrix3fv(u.uInkInv, false, sym.basis.Minv);
}

/** The cusps' own inks where they are shown; else none, and the veil in their place where the piece has one. */
export function bindCuspDisplay(ctx, u, shown) {
  const { gl, veil } = ctx;
  if (shown) {
    ctx.cuspGL.bindForDisplay(u, 0);
  } else {
    const veiled = veil.on();
    if (u.uCuspCount != null) gl.uniform1i(u.uCuspCount, veiled ? -1 : 0);
    for (let i = 0; i < CUSP_DYE_UNIFORMS.length; i++) {
      const name = CUSP_DYE_UNIFORMS[i];
      if (u[name] != null) gl.uniform1i(u[name], veiled && i === 0 ? veil.attach(gl, 1) : 0);
    }
  }
}

/** The zoom window of a flat surface, or none (`on`: it is shown), for a program that lays it over the parent's ink. pose: the one that the program is told (fluid-display-flat.js), and after its six numbers the steps of the cell that it is less. */
export function bindFlatChild(ctx, u, on, pose) {
  const { gl, zoomGL } = ctx;
  if (u.uChildRect != null) {
    const childOn = on && zoomGL && zoomGL.isActive(), rc = childOn ? zoomGL.rect() : null;
    if (u.uChildDye != null) gl.uniform1i(u.uChildDye, childOn ? zoomGL.shownTex().attach(1) : 0);
    gl.uniform4f(u.uChildRect, childOn ? rc.originX - pose[6] : 0, childOn ? rc.originY - pose[7] : 0, childOn ? rc.invSpan : 0, childOn ? zoomGL.blendWeight() : 0);
    if (u.uChildDyeRes != null) gl.uniform1f(u.uChildDyeRes, childOn ? zoomGL.dyeRes : 0);
  }
}

export function bindEuclidChartUniforms(ctx, frame, u) {
  if (!u) return;
  const gl = ctx.gl;
  const { Ge, euclidChartId, Rpx, curDpr, cx, cy, shut, before } = frame, near = Ge && euclidChartId === RIEMANN_ID ? ballOf(Ge) : null;
  if (u.uEuclidChart != null) gl.uniform1i(u.uEuclidChart, euclidChartId);
  const rpxE = Ge ? Ge.Rpx : Rpx;
  const zoomR = shut && (euclidChartId === RIEMANN_ID || euclidChartId === PROJ_ID) ? before?.zoomLogDelta || 0 : 0;
  if (u.uZoomLogDelta != null) gl.uniform1f(u.uZoomLogDelta, zoomR);
  if (u.uZoomAbout != null) {
    const ox = zoomR ? before.zoomOffsetX || 0 : 0, oy = zoomR ? before.zoomOffsetY || 0 : 0;
    gl.uniform2f(u.uZoomAbout, ...(near ? (zoomR ? fromAnchor(near, Ge.cx - ox, Ge.cy - oy) : [0, 0]) : [-ox / Math.max(1e-6, rpxE), oy / Math.max(1e-6, rpxE)]));
  }
  if (u.uRpx != null) gl.uniform1f(u.uRpx, Ge ? Ge.Rpx : Rpx);
  if (u.uDpr != null) gl.uniform1f(u.uDpr, curDpr);
  if (u.uCenter != null) gl.uniform2f(u.uCenter, Ge ? Ge.cx : cx, Ge ? Ge.cy : cy);
  if (u.uEuclidParam != null && Ge) {
    if (euclidChartId === PROJ_ID) gl.uniform4f(u.uEuclidParam, Ge.projR, 0, 0, 0);
    else if (euclidChartId === RING_ID) gl.uniform4f(u.uEuclidParam, Ge.ringKappa, Ge.ringMid, 0, 0);
    else gl.uniform4f(u.uEuclidParam, 0, 0, 0, 0);
  }
  if (near) {
    setBall(gl, u, near);
    if (u.uBallTurn != null) gl.uniform3f(u.uBallTurn, ...(shut && before?.riemannView ? turnPx(turnFrom(before.riemannView, Ge.riemannView), 1, Ge.Rpx) : [0, 0, 0]));
  }
}
