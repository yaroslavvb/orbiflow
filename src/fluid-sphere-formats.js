// fluid-sphere-formats.js — what the card can draw of the ball's fluid: the formats of its cubes and its tables, and how many
// faces of a cube one pass may write.

import { flag } from './flags.js';
import { probeFormat, setTexParams } from './gl-utils.js';

/** Whether the card completes a target of `facesPerPass` faces of a small cube, or layers of an array, of that format. */
function probeMrtTarget(gl, isArray, facesPerPass, fmt, filter, useDrawBuffers) {
  const target = isArray ? gl.TEXTURE_2D_ARRAY : gl.TEXTURE_CUBE_MAP;
  const tex = gl.createTexture();
  gl.bindTexture(target, tex);
  setTexParams(gl, target, filter, filter, gl.CLAMP_TO_EDGE);
  if (isArray) {
    gl.texImage3D(gl.TEXTURE_2D_ARRAY, 0, fmt.internal, 4, 4, 6, 0, fmt.format, fmt.type, null);
  } else {
    for (let face = 0; face < 6; face++) {
      gl.texImage2D(gl.TEXTURE_CUBE_MAP_POSITIVE_X + face, 0, fmt.internal, 4, 4, 0, fmt.format, fmt.type, null);
    }
  }
  const fbo = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  if (useDrawBuffers) {
    const bufs = [];
    for (let k = 0; k < facesPerPass; k++) {
      const att = gl.COLOR_ATTACHMENT0 + k;
      if (isArray) gl.framebufferTextureLayer(gl.FRAMEBUFFER, att, tex, 0, k);
      else gl.framebufferTexture2D(gl.FRAMEBUFFER, att, gl.TEXTURE_CUBE_MAP_POSITIVE_X + k, tex, 0);
      bufs.push(att);
    }
    gl.drawBuffers(bufs);
  } else {
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_CUBE_MAP_POSITIVE_X, tex, 0);
  }
  const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.bindTexture(target, null);
  gl.deleteFramebuffer(fbo);
  gl.deleteTexture(tex);
  return ok;
}

/**
 * Probe WebGL2 MRT capability (6 faces in 1 pass when >= 6, else 2x3 when >= 3, else 6x1 fallback).
 * Decouple one-time fold-LUT baking width (RGBA32F x 6 = 96 B/px exceeds 64 B/px tile memory on
 * Apple7/M1/iPad/iPhone Metal GPUs!) from per-frame sim MRT width (RGBA16F x 6 = 48 B/px <= 64 B/px).
 */
function probeWidths(gl, vecFmt, scalarFmt, foldSimFmt, foldDyeFmt) {
  const one = { hwMrtWidth: 1, foldSimArrMrtW: 1, foldDyeArrMrtW: 1 };
  const hasMrtApi = typeof gl.drawBuffers === 'function'
    && typeof gl.getParameter === 'function'
    && typeof gl.texImage3D === 'function'
    && typeof gl.framebufferTextureLayer === 'function'
    && gl.TEXTURE_2D_ARRAY !== undefined
    && gl.MAX_DRAW_BUFFERS !== undefined
    && gl.MAX_COLOR_ATTACHMENTS !== undefined;
  if (!hasMrtApi) return one;
  const maxDraw = gl.getParameter(gl.MAX_DRAW_BUFFERS) || 0;
  const maxAtt = gl.getParameter(gl.MAX_COLOR_ATTACHMENTS) || 0;
  const cap = Math.min(maxDraw, maxAtt);
  const cubeOf = (w, fmt) => probeMrtTarget(gl, false, w, fmt, fmt.filter, true);
  const arrayWidth = (fmt, maxW) => {
    for (const w of [6, 3, 1]) if (maxW >= w && probeMrtTarget(gl, true, w, fmt, gl.NEAREST, true)) return w;
    return 0;
  };
  for (const w of [6, 3]) {
    if (!(cap >= w && cubeOf(w, vecFmt) && cubeOf(w, scalarFmt))) continue;
    const foldSimArrMrtW = arrayWidth(foldSimFmt, w), foldDyeArrMrtW = arrayWidth(foldDyeFmt, w);
    if (foldSimArrMrtW > 0 && foldDyeArrMrtW > 0) return { hwMrtWidth: w, foldSimArrMrtW, foldDyeArrMrtW };
  }
  return one;
}

/** The kind of a target, for the pools of them. */
export const fmtKeyOf = (fmt) => `${fmt.internal}|${fmt.format}|${fmt.type}`;

/**
 * What the ball's engine draws in on this card: the formats of the flow and the ink (`vecFmt`), of the pressure and the curl
 * (`scalarFmt`, `scalarNearestFmt`) and of the two fold tables, and how many faces a pass writes.
 */
export function sphereFormats(gl) {
  const cube = (internal, format, type, filter) => probeMrtTarget(gl, false, 1, { internal, format, type }, filter, false);
  const flat = (internal, format, type, filter) => probeFormat(gl, internal, format, type, filter);
  const rgba16f = cube(gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, gl.LINEAR);
  const r16f = rgba16f && cube(gl.R16F, gl.RED, gl.HALF_FLOAT, gl.LINEAR);
  const rgba32f2D = flat(gl.RGBA32F, gl.RGBA, gl.FLOAT, gl.NEAREST);
  const rgba16f2D = flat(gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, gl.NEAREST);
  const r16f2D = rgba16f2D && flat(gl.R16F, gl.RED, gl.HALF_FLOAT, gl.NEAREST);

  const vecFmt = rgba16f
    ? { internal: gl.RGBA16F, format: gl.RGBA, type: gl.HALF_FLOAT, filter: gl.LINEAR }
    : { internal: gl.RGBA8, format: gl.RGBA, type: gl.UNSIGNED_BYTE, filter: gl.LINEAR };
  const scalarFmt = r16f
    ? { internal: gl.R16F, format: gl.RED, type: gl.HALF_FLOAT, filter: gl.LINEAR }
    : vecFmt;
  const scalarNearestFmt = { ...scalarFmt, filter: gl.NEAREST };
  // Keep 32-bit exact mirror normals on tiny 96x96x6 foldSim (884 KB), while packing 512x512x6 foldDye
  // (integer group index 0..511, exact in FP16) into R16F (3.1 MB instead of 25.2 MB — 8x less DRAM traffic!).
  const foldSimFmt = rgba32f2D
    ? { internal: gl.RGBA32F, format: gl.RGBA, type: gl.FLOAT }
    : rgba16f2D
      ? { internal: gl.RGBA16F, format: gl.RGBA, type: gl.HALF_FLOAT }
      : { internal: gl.RGBA8, format: gl.RGBA, type: gl.UNSIGNED_BYTE };
  const foldDyeFmt = r16f2D
    ? { internal: gl.R16F, format: gl.RED, type: gl.HALF_FLOAT }
    : foldSimFmt;

  const widths = probeWidths(gl, vecFmt, scalarFmt, foldSimFmt, foldDyeFmt), { hwMrtWidth } = widths;
  const mrtWidth = () => ((hwMrtWidth > 1 && flag('fluid.sphereMrt') !== false) ? hwMrtWidth : 1);
  return {
    isFloat: rgba16f, name: rgba16f ? (r16f ? 'R16F/RGBA16F' : 'RGBA16F') : 'RGBA8',
    vecFmt, scalarFmt, scalarNearestFmt, foldSimFmt, foldDyeFmt, ...widths,
    /** How many faces a pass of the flow writes, by the card and the flag. */
    mrtWidth,
    /** ... and a pass of the ink, beside a flow of `simMrtW`. */
    dyeMrtWidth(simMrtW = mrtWidth()) {
      if (simMrtW === 1) return 1;
      const ov = Number(flag('fluid.sphereDyeMrt')) || 0;
      if (ov === 1) return 1;
      if (ov === 3 && hwMrtWidth >= 3) return 3;
      if (ov === 6 && hwMrtWidth >= 6) return 6;
      // On TBDR GPUs (Apple Metal, Mali, PowerVR), 3x RGBA16F = 24 B/px fits in the fast 32 B/px tile tier
      // (6x RGBA16F = 48 B/px spills tile memory & doubles register pressure at 512x512).
      return simMrtW === 6 ? 3 : simMrtW;
    },
  };
}
