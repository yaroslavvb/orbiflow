// fluid-riemann-sheet-gl.js — the sheet of a turning Riemann sphere on the card: its four programs and its two targets,
// and how a frame's moments are read from it (riemann-sheet.js has the geometry, fluid-shaders-chart-shut.js the shaders).

import { defineFlag } from './flags.js';
import { DISPLAY_VS } from './fluid-shaders-display.js';
import { stageProgramSpec, finalizeStagedProgram, cleanupStagedPrograms, deleteFbo } from './gl-utils.js';
import { turnAbout, sheetMargin } from './riemann-sheet.js';
import { readMaxTexSize } from './device-profile.js';
import { E_RIEM_SHEET_FS, E_RIEM_READ_FS, E_RIEM_SPAN_FS, E_RIEM_SUM_FS } from './fluid-shaders-chart-shut.js';

defineFlag('fluid.riemannSheet', true, { desc: 'On Riemann\'s sphere of a flat pattern, expose a frame in which only the sphere turned from one sharp picture of it (a sheet) and not by folding every moment into the piece' });

// The sheet's four programs, by the display program as the one pass's is. They are compiled as the chart opens and
// handed over only when all are linked: a frame never waits for them, the one pass has it until then.
const riemannSheetCache = new WeakMap();
const RIEM_SHEET_PROGRAMS = [['bake', E_RIEM_SHEET_FS], ['read', E_RIEM_READ_FS], ['span', E_RIEM_SPAN_FS], ['sum', E_RIEM_SUM_FS]];
export function ensureRiemannSheetP(gl, display) {
  let item = riemannSheetCache.get(display);
  if (item === null || item?.bake) return item;
  try {
    if (!item) {
      const ready = gl.getExtension('KHR_parallel_shader_compile')?.COMPLETION_STATUS_KHR;
      item = { stages: RIEM_SHEET_PROGRAMS.map(([, fs]) => stageProgramSpec(gl, [DISPLAY_VS, fs, false])), ready };
      riemannSheetCache.set(display, item);
      return null;
    }
    if (item.ready != null && !item.stages.every((st) => gl.getProgramParameter(st.prog, item.ready))) return null;
    const made = { drawn: false, fbo: null, fbo2: null, maxSide: 0, noW: 0, noH: 0 };
    RIEM_SHEET_PROGRAMS.forEach(([name], i) => { made[name] = finalizeStagedProgram(gl, item.stages[i]); });
    riemannSheetCache.set(display, made);
    return made;
  } catch {
    if (item?.stages) cleanupStagedPrograms(gl, item.stages);
    riemannSheetCache.set(display, null);
    return null;
  }
}
// The sheets themselves: two targets, the picture's size and two margins each way (riemann-sheet.js, sheetMargin; a
// frame lays the picture in them so that the room is where its moments come from), kept while they are large enough: the sharp picture's, and the short exposures' of a frame laid in two passes. A
// frame at rest makes them, so that nothing is made under a hand, and makes smaller ones where the picture has shrunk.
// They take light where the card renders to an sRGB target (eight bits then hold the dark ground's light), and the
// colour as shown where it does not.
export function ensureRiemannSheetFbo(ctx, item, wPx, hPx, atRest) {
  const gl = ctx.gl;
  if (!item.maxSide) item.maxSide = readMaxTexSize(gl) || 2048;
  const margin = sheetMargin(wPx, hPx, item.maxSide);
  if (!margin) return null;
  const needW = wPx + 2 * margin, needH = hPx + 2 * margin, have = item.fbo;
  if (have && item.fbo2 && have.w >= needW && have.h >= needH && !(atRest && have.w * have.h > 1.5 * needW * needH)) return have;
  // (a size the card refused is not asked for again, frame after frame)
  if (item.noW === needW && item.noH === needH) return null;
  releaseRiemannSheetFbos(gl, item);
  const make = () => {
    let fbo = null, srgb = item.noSrgb !== true;
    for (let turn = 0; turn < 2 && !fbo; turn++) {
      const f = ctx.createFbo(needW, needH, srgb ? gl.SRGB8_ALPHA8 : gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.LINEAR);
      gl.bindFramebuffer(gl.FRAMEBUFFER, f.fbo);
      const whole = typeof gl.checkFramebufferStatus !== 'function' || gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      if (whole) fbo = f;
      else { deleteFbo(gl, f); if (!srgb) break; srgb = false; item.noSrgb = true; }
    }
    if (fbo) fbo.srgb = srgb;
    return fbo;
  };
  const a = make(), b = a ? make() : null;
  if (!a || !b || a.srgb !== b.srgb) { deleteFbo(gl, a); deleteFbo(gl, b); item.noW = needW; item.noH = needH; return null; }
  item.noW = item.noH = 0;
  item.fbo = a;
  item.fbo2 = b;
  return a;
}
function releaseRiemannSheetFbos(gl, item) {
  if (item.fbo) { deleteFbo(gl, item.fbo); item.fbo = null; }
  if (item.fbo2) { deleteFbo(gl, item.fbo2); item.fbo2 = null; }
}
// (another chart has no use for them)
export function releaseRiemannSheet(gl, display) {
  const item = riemannSheetCache.get(display);
  if (item && (item.fbo || item.fbo2)) releaseRiemannSheetFbos(gl, item);
}
export const sheetTurnOut = { D: new Array(9).fill(0), axis: [0, 0, 1], angle: 0 };
export const sheetStepMat = new Array(9).fill(0);
export const sheetStrideMat = new Array(9).fill(0);
export const sheetShutterTapsOut = { cTaps: 0, cNoJit: false, n1: 0, n: 0, nodes: 0, few: 0, soft: 0, reads: 0 };
export const sheetReachOut = [0, 0, 0, 0];
export const sheetGrowOut = [0, 0, 0, 0];
export function sheetStep(axis, step, radial, out, ox = 0, oy = 0) {
  if (!radial) return turnAbout(axis, step, out);
  const e = Math.exp(step), d = e - 1;
  out.fill(0);
  out[0] = out[4] = e;
  out[6] = ox * d;
  out[7] = oy * d;
  out[8] = 1;
  return out;
}

// Look back along rays from the zoom pivot. For an expanding disc, the source
// may be outside the screen but never beyond the disc itself; for a shrinking
// off-screen pivot, pixels can still be pulled past the edge toward it.
export function zoomReach(d, cx, cy, radius, w, h, kx, ky, out, ox = 0, oy = 0) {
  const px = cx - ox, py = cy - oy;
  const x0 = Math.max(0, cx - radius), x1 = Math.min(w, cx + radius);
  const y0 = Math.max(0, cy - radius), y1 = Math.min(h, cy + radius);
  const g = Math.expm1(d);
  if (g >= 0) {
    out[0] = kx * Math.max(0, px - x0) * g;
    out[1] = kx * Math.max(0, x1 - px) * g;
    out[2] = ky * Math.max(0, y1 - py) * g;
    out[3] = ky * Math.max(0, py - y0) * g;
  } else {
    const sg = -g, keep = 1 - sg;
    out[0] = kx * Math.max(0, -(x0 * keep + px * sg));
    out[1] = kx * Math.max(0, x1 * keep + px * sg - w);
    out[2] = ky * Math.max(0, y1 * keep + py * sg - h);
    out[3] = ky * Math.max(0, -(y0 * keep + py * sg));
  }
  return out;
}
export const sheetLayoutOut = { ox: 0, oy: 0, x0: 0, y0: 0, w: 0, h: 0, ax0: 0, ay0: 0, aw: 0, ah: 0, cu: 0, cv: 0, ku: 0, kv: 0, ulo: 0, vlo: 0, uhi: 0, vhi: 0, aulo: 0, avlo: 0, auhi: 0, avhi: 0 };
