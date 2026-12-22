// fluid-display-chart-shut.js — the exposure of a flat pattern in a chart that bends the plane (the projective disc, the
// Riemann sphere, the ring): one pass that folds every moment into the piece, and the way the picture goes there.

import { unprojectEuclid, projectEuclidInto, euclidScaleAt } from './euclid-chart.js';
import { DISPLAY_VS } from './fluid-shaders-display.js';
import { stageProgramSpec, finalizeStagedProgram, cleanupStagedPrograms, deleteFbo } from './gl-utils.js';
import { radialTravelPx } from './exposure.js';
import { turnAngle } from './gl-math.js';
import { fluidDarkMode } from './fluid-shaders-common.js';
import { E_CHART_SHUT_FS, RIEM_UPSAMPLE_FS } from './fluid-shaders-chart-shut.js';
import { setMeshUniforms, bindEuclidChartUniforms, bindFlatChild } from './fluid-display-uniforms.js';
import { bindLinMipUniforms } from './fluid-display-mip.js';

const _euclidProjScratch = [0, 0, 0];
const _euclidProbes = [
  [0, 0],
  [0.45, 0], [-0.45, 0],
  [0, 0.45], [0, -0.45],
];

// A restored context gets a new display program even if the WebGL object
// survives. All projected Euclidean charts share one shutter per display.
const euclidChartShutCache = new WeakMap();
export function ensureEuclidChartShutP(gl, display, exposing) {
  let item = euclidChartShutCache.get(display);
  if (item === null || item?.prog) return item;
  try {
    if (!item) {
      const ready = gl.getExtension('KHR_parallel_shader_compile')?.COMPLETION_STATUS_KHR;
      const stage = stageProgramSpec(gl, [DISPLAY_VS, E_CHART_SHUT_FS, false]);
      item = { stage, ready };
      euclidChartShutCache.set(display, item);
      // At rest even a driver without a completion query gets a frame
      // to link. A view already in motion needs the full exposure now.
      if (!exposing) return null;
    }
    if (item.ready != null && !gl.getProgramParameter(item.stage.prog, item.ready)) return null;
    const program = finalizeStagedProgram(gl, item.stage);
    program.fastFbo = null;
    euclidChartShutCache.set(display, program);
    return program;
  } catch {
    if (item?.stage) cleanupStagedPrograms(gl, [item.stage]);
    euclidChartShutCache.set(display, null);
    return null;
  }
}

// Only fast Riemann moves need the upsampler. While it links, the
// projected shutter can already expose the full-resolution picture.
export function warmRiemUpsampler(gl, program) {
  if (program.up !== undefined) return;
  try {
    if (!program.upStage) {
      program.upReady = gl.getExtension('KHR_parallel_shader_compile')?.COMPLETION_STATUS_KHR;
      program.upStage = stageProgramSpec(gl, [DISPLAY_VS, RIEM_UPSAMPLE_FS, false]);
      return;
    }
    if (program.upReady != null && !gl.getProgramParameter(program.upStage.prog, program.upReady)) return;
    program.up = finalizeStagedProgram(gl, program.upStage);
  } catch {
    cleanupStagedPrograms(gl, [program.upStage]);
    program.up = null;
  }
  program.upStage = null;
}

function ensureRiemFastFbo(ctx, shutChartP, sw, sh) {
  const gl = ctx.gl;
  const have = shutChartP.fastFbo;
  if (have && have.w === sw && have.h === sh) return have;
  if (have) deleteFbo(gl, have);
  const f = ctx.createFbo(sw, sh, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.LINEAR);
  shutChartP.fastFbo = f;
  return f;
}

export function euclidChartTravelPx(Ge, euclidChartId, Vi, before, open, W, H) {
  if (!Ge || !before || !(open > 0)) return 0;
  const Rpx = Ge.Rpx || Math.min(W, H) * 0.44;
  const cx = Ge.cx != null ? Ge.cx : 0.5 * W;
  const cy = Ge.cy != null ? Ge.cy : 0.5 * H;
  const zoomPx = euclidChartId === 2 && before.zoomLogDelta
    ? radialTravelPx(before.zoomLogDelta, Rpx, cx, cy, W, H, before.zoomOffsetX, before.zoomOffsetY) * open
    : 0;
  let travelPx = 0;
  if (euclidChartId === 2 && Array.isArray(before.riemannView) && before.riemannView.length === 9) {
    travelPx = Math.max(travelPx, turnAngle(Ge.riemannView, before.riemannView) * Rpx * open);
  }
  const Vp = before.Vi;
  if (Vp && Vi) {
    const vScale = Math.hypot(Vi[0], Vi[3]) || 1;
    const spanR = euclidChartId === 3 ? (Ge.ringMid * 1.4 || 0.7 * Rpx) : Rpx;
    for (let i = 0; i < _euclidProbes.length; i++) {
      const sx = cx + _euclidProbes[i][0] * spanR;
      const sy = cy + _euclidProbes[i][1] * spanR;
      const u = unprojectEuclid(Ge, sx, sy);
      if (!u || !u.z) continue;
      const wx = u.z[0], wy = u.z[1];
      const dxm = (Vp[0] * wx + Vp[1] * wy + Vp[2]) - (Vi[0] * wx + Vi[1] * wy + Vi[2]);
      const dym = (Vp[3] * wx + Vp[4] * wy + Vp[5]) - (Vi[3] * wx + Vi[4] * wy + Vi[5]);
      if (dxm === 0 && dym === 0) continue;
      projectEuclidInto(Ge, u.z, _euclidProjScratch);
      const locScale = _euclidProjScratch[2] || euclidScaleAt(Ge, u.z) || 0;
      const dPx = (Math.hypot(dxm, dym) / vScale) * locScale * open;
      if (dPx > travelPx) travelPx = dPx;
    }
  }
  return travelPx + zoomPx;
}

// ---- the pass

/**
 * What one frame's exposure in a chart is made of, for the one pass here and for the sheet of a turning Riemann sphere
 * (fluid-riemann-sheet-gl.js): written again at each frame that has one (fluid-display-flat.js, exposeChart).
 *   shutChartP      the one pass's program              warm      a frame at rest: the programs are warmed, nothing is shown
 *   fbOpenE         the part of the step it is exposed over        cSoft      the soft end behind it, in that part's lengths
 *   openAll         the two together                               chartTravelPx, cReachPx     the picture's way over each
 *   cTaps, cNoJit   the one pass's moments, and whether each pixel has them at the same places
 *   fastRiem        painted smaller, into fastTarget, and enlarged       outW, outH, shutOutFbo      what is painted into
 */
export const chartShut = {
  shutChartP: null, warm: false, fbOpenE: 0, cSoft: 0, openAll: 0, chartTravelPx: 0, cReachPx: 0, cTaps: 0, cNoJit: false,
  fastRiem: false, fastTarget: null, outW: 0, outH: 0, shutOutFbo: null,
};

/** The frame is painted at `s` of its size from here on, into a target of its own. */
export function beginScaledOut(ctx, frame, F, S, s) {
  const { wPx, hPx } = frame, gl = ctx.gl;
  S.outW = Math.max(2, Math.round(wPx * s));
  S.outH = Math.max(2, Math.round(hPx * s));
  S.fastTarget = ensureRiemFastFbo(ctx, S.shutChartP, S.outW, S.outH);
  S.shutOutFbo = S.fastTarget ? S.fastTarget.fbo : F.mainOutFbo;
  if (S.fastTarget) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, S.fastTarget.fbo);
    ctx.syncViewport(S.outW, S.outH);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
  } else {
    S.outW = wPx; S.outH = hPx;
  }
}

/** And that target, where there is one, enlarged into the frame's own. */
export function finishScaledOut(ctx, frame, F, S) {
  const { W, H, wPx, hPx, cx, cy } = frame, gl = ctx.gl;
  if (!S.fastTarget || !S.shutChartP.up) return;
  gl.bindFramebuffer(gl.FRAMEBUFFER, F.mainOutFbo);
  ctx.setVp(0, 0);
  ctx.syncViewport(wPx, hPx);
  const up = S.shutChartP.up;
  gl.useProgram(up.prog);
  setMeshUniforms(gl, up.u, cx, cy, W, H, 0, 0, H);
  gl.uniform1i(up.u.uSrc, S.fastTarget.attach(0));
  gl.uniform2f(up.u.uDstInv, 1 / wPx, 1 / hPx);
  gl.bindVertexArray(ctx.emptyVao);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
}

/** A draw that leaves nothing on the picture but one pixel of its corner: it warms the program in the target it will draw to. */
export function drawClipped(gl) {
  gl.enable(gl.SCISSOR_TEST);
  try { gl.scissor(0, 0, 1, 1); gl.drawArrays(gl.TRIANGLES, 0, 3); }
  finally { gl.disable(gl.SCISSOR_TEST); }
}

/** The chart, the ink, the piece and the exposure, for the program `P`: the one pass's or one of the sheet's four. Gives its uniforms. */
export function bindChartShut(ctx, frame, F, S, P, taps, open, soft, noJit) {
  const { W, H, wPx, cx, cy, curDpr, scaleE, before } = frame;
  const { Vi, zoomChildOn, skipSymFold, shownDyeObjE, linMipObjE, didMipE } = F;
  const { gl, DYE_RES } = ctx;
  if (P === S.shutChartP && S.fastRiem && !S.fastTarget) beginScaledOut(ctx, frame, F, S, S.chartTravelPx >= 220 ? 0.35 : 0.5);
  const { outW, outH } = S;
  const su = P.u;
  gl.useProgram(P.prog);
  setMeshUniforms(gl, su, cx, cy, W, H, 0, 0, H);
  bindEuclidChartUniforms(ctx, frame, su);
  if (su.uDpr != null && outW !== wPx) gl.uniform1f(su.uDpr, curDpr * (outW / wPx));
  if (su.uDye != null) gl.uniform1i(su.uDye, shownDyeObjE.attach(0));
  bindLinMipUniforms(gl, su, linMipObjE, DYE_RES, 4);
  ctx.setDomainModeUniforms(su, skipSymFold);
  if (su.uDyeRes != null) gl.uniform1i(su.uDyeRes, DYE_RES);
  if (su.uInvPxScale != null) gl.uniform2f(su.uInvPxScale, W / outW, H / outH);
  if (su.uDark != null) gl.uniform1f(su.uDark, fluidDarkMode(frame.dark, frame.args?.jets));
  if (su.uOverlay != null) gl.uniform1f(su.uOverlay, frame.overlay ? 1.0 : 0.0);
  if (su.uDyeOnly != null) gl.uniform1i(su.uDyeOnly, ctx.dyeOnly ? 1 : 0);
  if (su.uScaleE != null) gl.uniform1f(su.uScaleE, scaleE);
  if (su.uVi0 != null) gl.uniform4f(su.uVi0, Vi[0], Vi[1], Vi[2], 0);
  if (su.uVi1 != null) gl.uniform4f(su.uVi1, Vi[3], Vi[4], Vi[5], 0);
  const Vp = before?.Vi || Vi;
  if (su.uVi0p != null) gl.uniform4f(su.uVi0p, Vp[0], Vp[1], Vp[2], 0);
  if (su.uVi1p != null) gl.uniform4f(su.uVi1p, Vp[3], Vp[4], Vp[5], 0);
  if (su.uSkipSymFold != null) gl.uniform1i(su.uSkipSymFold, skipSymFold ? 1 : 0);
  if (su.uTaps != null) gl.uniform1i(su.uTaps, taps);
  if (su.uOpen != null) gl.uniform1f(su.uOpen, open);
  if (su.uSoft != null) gl.uniform1f(su.uSoft, soft);
  if (su.uTurn != null) gl.uniform1f(su.uTurn, frame.turnVal);
  // (as light on either ground and on every device: the averaged dye came out up to a fifth too dark, and on the
  //  light ground 5 % of white away. The plan's lever by device and theme, shutterLinearLight, went with the
  //  choice, Sun 13 Dec 2026)
  if (su.uLinearLight != null) gl.uniform1f(su.uLinearLight, frame.overlay ? 0.0 : 1.0);
  if (su.uNoJit != null) gl.uniform1f(su.uNoJit, noJit ? 1.0 : 0.0);
  if (su.uUseMip != null) gl.uniform1f(su.uUseMip, didMipE ? 1.0 : 0.0);
  bindFlatChild(ctx, su, zoomChildOn);
  gl.bindVertexArray(ctx.emptyVao);
  return su;
}
