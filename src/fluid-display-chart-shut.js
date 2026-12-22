// fluid-display-chart-shut.js — the exposure of a flat pattern in a chart that bends the plane (the projective disc, the
// Riemann sphere, the ring): one pass that folds every moment into the piece, and the way the picture goes there.

import { unprojectEuclid, projectEuclidInto, euclidScaleAt } from './euclid-chart.js';
import { DISPLAY_VS } from './fluid-shaders-display.js';
import { stageProgramSpec, finalizeStagedProgram, cleanupStagedPrograms, deleteFbo } from './gl-utils.js';
import { radialTravelPx } from './exposure.js';
import { E_CHART_SHUT_FS, RIEM_UPSAMPLE_FS } from './fluid-shaders-chart-shut.js';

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

export function ensureRiemFastFbo(ctx, shutChartP, sw, sh) {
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
    const R = Ge.riemannView;
    const Rp = before.riemannView;
    const dotR = R[0] * Rp[0] + R[1] * Rp[1] + R[2] * Rp[2]
      + R[3] * Rp[3] + R[4] * Rp[4] + R[5] * Rp[5]
      + R[6] * Rp[6] + R[7] * Rp[7] + R[8] * Rp[8];
    const cosTh = Math.max(-1, Math.min(1, 0.5 * (dotR - 1)));
    travelPx = Math.max(travelPx, Math.acos(cosTh) * Rpx * open);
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
