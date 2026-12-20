// gl-utils.js — Shared WebGL2 shader/program compilation, FBO/buffer management, and GLSL snippets.

import { RADIAL_GLSL } from './radial-chart.js';

/** Standard WebGL2 / GLSL ES 3.00 highp shader header. */
export const GLSL_HEAD = `#version 300 es
precision highp float;
precision highp int;
`;

/** Fullscreen triangle vertex shader using gl_VertexID (zero VBO needed). */
export const QUAD_VS = `${GLSL_HEAD}void main() {
  float x = float((gl_VertexID & 1) << 2) - 1.0;
  float y = float((gl_VertexID & 2) << 1) - 1.0;
  gl_Position = vec4(x, y, 0.0, 1.0);
}`;

/** sRGB <-> linear color conversion GLSL helpers. */
export const SRGB_GLSL = `
vec3 srgbToLin(vec3 c) {
  c = max(c, vec3(0.0));
  vec3 lo = c / 12.92;
  vec3 hi = pow((c + 0.055) / 1.055, vec3(2.4));
  return mix(hi, lo, lessThanEqual(c, vec3(0.04045)));
}
vec3 linToSrgb(vec3 c) {
  c = max(c, vec3(0.0));
  vec3 lo = 12.92 * c;
  vec3 hi = 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055;
  return clamp(mix(hi, lo, lessThanEqual(c, vec3(0.0031308))), 0.0, 1.0);
}`;

/**
 * Light for the average of a shutter, and back to the values a picture keeps. The way in is a cubic, cheap enough for
 * every moment of the loop. The way out, once a pixel, is that same cubic's inverse (the root of its first two terms, and
 * two steps of Newton's; no power), so what does not move comes out as it went in, to the last bit. Two shutters had
 * the cubic in and the exact curve, or a plain power, out: the ground of the Clocks went from 19 to 15 of 255 each time
 * the globe turned, and the Ripples' dark water from 9 to 16 (his note of Sat 12 Dec 2026, 19:49: "when I'm moving ...
 * the black areas get blacker"). GLSL of both versions; lightIn and lightOut in gl-math.js are the same in JavaScript.
 */
export const SHUTTER_LIGHT_GLSL = `
vec3 lightIn(vec3 c) {
  vec3 x = max(c, vec3(0.0));
  return x * (x * (0.305306011 * x + 0.682171111) + 0.012522878);
}
vec3 lightOut(vec3 l) {
  vec3 y = max(l, vec3(0.0)), x = (sqrt(0.00015682247 + 2.728684444 * y) - 0.012522878) / 1.364342222;
  x -= (lightIn(x) - y) / (x * (0.915918033 * x + 1.364342222) + 0.012522878);
  x -= (lightIn(x) - y) / (x * (0.915918033 * x + 1.364342222) + 0.012522878);
  return x;
}`;

/** Smooth hyperbolic outer-boundary fade GLSL helper matching chain-gl-shaders.js. */
export const HYP_EDGE_FADE_GLSL = RADIAL_GLSL + `
float hypEdgeFade() {
  if (uChart == 1 || uChart == 3 || uChart == 4 || !(uFadeZ.y > uFadeZ.x)) return 1.0;
  vec2 dd = (vCssPos - uCenter) / max(1.0, uRpx);
  float r2 = min(dot(dd, dd), 0.999999);
  // (z: cosh of how far from the middle the place is; a radial view, chart 5, by its own profile)
  float z = uChart == 5 ? cosh(radialRho(sqrt(r2))) : uChart == 2 ? inversesqrt(max(1e-6, 1.0 - r2)) : (1.0 + r2) / max(1e-6, 1.0 - r2);
  return 1.0 - smoothstep(uFadeZ.x, uFadeZ.y, z);
}`;

function safeDel(gl, method, obj) {
  if (!gl || !obj || typeof gl[method] !== 'function') return;
  try { gl[method](obj); } catch { /* ignore */ }
}

const formatError = (label, msg) => (label ? `${label}: ${msg}` : msg);

function getLinkError(gl, prog, vs, fs, label) {
  const vsOk = typeof gl.getShaderParameter === 'function' ? gl.getShaderParameter(vs, gl.COMPILE_STATUS) : true;
  const fsOk = typeof gl.getShaderParameter === 'function' ? gl.getShaderParameter(fs, gl.COMPILE_STATUS) : true;
  const msg = !vsOk
    ? ((typeof gl.getShaderInfoLog === 'function' && gl.getShaderInfoLog(vs)) || 'vs compile error')
    : !fsOk
      ? ((typeof gl.getShaderInfoLog === 'function' && gl.getShaderInfoLog(fs)) || 'fs compile error')
      : ((typeof gl.getProgramInfoLog === 'function' && gl.getProgramInfoLog(prog)) || 'link error');
  return formatError(label, msg);
}

/**
 * Compile (if given source strings) and link a WebGL2 program, returning the WebGLProgram.
 */
export function linkProgram(gl, vsOrSrc, fsOrSrc, label = '') {
  const ownsVs = typeof vsOrSrc === 'string';
  const ownsFs = typeof fsOrSrc === 'string';
  const prog = gl.createProgram();
  if (!prog) throw new Error(formatError(label, 'createProgram failed'));
  let vs = ownsVs ? null : vsOrSrc;
  let fs = ownsFs ? null : fsOrSrc;
  try {
    if (ownsVs) {
      vs = gl.createShader(gl.VERTEX_SHADER);
      if (!vs) throw new Error(formatError(label, 'createShader(VERTEX_SHADER) failed'));
      gl.shaderSource(vs, vsOrSrc);
      gl.compileShader(vs);
    }
    if (ownsFs) {
      fs = gl.createShader(gl.FRAGMENT_SHADER);
      if (!fs) throw new Error(formatError(label, 'createShader(FRAGMENT_SHADER) failed'));
      gl.shaderSource(fs, fsOrSrc);
      gl.compileShader(fs);
    }
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (typeof gl.getProgramParameter === 'function' && !gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      throw new Error(getLinkError(gl, prog, vs, fs, label));
    }
    if (ownsVs) safeDel(gl, 'deleteShader', vs);
    if (ownsFs) safeDel(gl, 'deleteShader', fs);
    return prog;
  } catch (err) {
    if (ownsVs) safeDel(gl, 'deleteShader', vs);
    if (ownsFs) safeDel(gl, 'deleteShader', fs);
    safeDel(gl, 'deleteProgram', prog);
    throw err;
  }
}

/**
 * Stage a [vsSrc, fsSrc, uboOpts] program spec for parallel shader compilation.
 */
export function stageProgramSpec(gl, [vsSrc, fsSrc, uboOpts = false]) {
  const usesWallUbo = typeof uboOpts === 'boolean' ? uboOpts : !!(uboOpts && uboOpts.wall);
  const usesSplatUbo = !!(uboOpts && typeof uboOpts === 'object' && uboOpts.splat);
  const label = (uboOpts && typeof uboOpts === 'object' && uboOpts.label) ? uboOpts.label : '';
  const prog = gl.createProgram();
  const vs = gl.createShader(gl.VERTEX_SHADER);
  const fs = gl.createShader(gl.FRAGMENT_SHADER);
  if (!prog || !vs || !fs) {
    safeDel(gl, 'deleteShader', vs);
    safeDel(gl, 'deleteShader', fs);
    safeDel(gl, 'deleteProgram', prog);
    throw new Error(formatError(label, 'createProgram/createShader failed'));
  }
  gl.shaderSource(vs, vsSrc);
  gl.compileShader(vs);
  gl.shaderSource(fs, fsSrc);
  gl.compileShader(fs);
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  return { prog, vs, fs, usesWallUbo, usesSplatUbo, label };
}

function bindUbo(gl, prog, name, slot) {
  if (typeof gl.getUniformBlockIndex !== 'function' || typeof gl.uniformBlockBinding !== 'function') return;
  const idx = gl.getUniformBlockIndex(prog, name);
  if (idx !== gl.INVALID_INDEX && idx !== undefined) gl.uniformBlockBinding(prog, idx, slot);
}

/**
 * Finalize a staged program: verify link/compile status, delete intermediate shaders,
 * bind UBOs if configured, and collect active uniform locations into `{ prog, u }`.
 */
export function finalizeStagedProgram(gl, st) {
  const { prog, vs, fs, usesWallUbo, usesSplatUbo, label } = st;
  const linked = typeof gl.getProgramParameter === 'function' ? gl.getProgramParameter(prog, gl.LINK_STATUS) : true;
  if (!linked) throw new Error(getLinkError(gl, prog, vs, fs, label));
  safeDel(gl, 'deleteShader', vs);
  safeDel(gl, 'deleteShader', fs);
  st.vs = null;
  st.fs = null;
  if (usesWallUbo) bindUbo(gl, prog, 'WallBlock', 0);
  if (usesSplatUbo) bindUbo(gl, prog, 'SplatBlock', 1);
  const u = {};
  const count = typeof gl.getProgramParameter === 'function' ? (gl.getProgramParameter(prog, gl.ACTIVE_UNIFORMS) || 0) : 0;
  if (typeof gl.getActiveUniform === 'function' && typeof gl.getUniformLocation === 'function') {
    for (let i = 0; i < count; i++) {
      const info = gl.getActiveUniform(prog, i);
      if (!info) continue;
      const base = info.name.replace(/\[0\]$/, '');
      u[base] = gl.getUniformLocation(prog, info.name);
      if (info.name !== base) u[info.name] = u[base];
    }
  }
  return { prog, u };
}

/**
 * Clean up any staged shaders and programs after a batch failure or cancellation.
 */
export function cleanupStagedPrograms(gl, staged) {
  if (!staged || !gl) return;
  for (const st of staged) {
    if (!st) continue;
    safeDel(gl, 'deleteShader', st.vs);
    safeDel(gl, 'deleteShader', st.fs);
    safeDel(gl, 'deleteProgram', st.prog);
  }
}

/**
 * Compile and finalize a batch of `[vsSrc, fsSrc, uboOpts]` specs in two passes
 * so drivers with parallel shader compile can process all shaders concurrently.
 */
export function compileProgramBatch(gl, specs) {
  const staged = [], out = [];
  try {
    for (const spec of specs) staged.push(stageProgramSpec(gl, spec));
    for (let s = 0; s < staged.length; s++) out.push(finalizeStagedProgram(gl, staged[s]));
  } catch (err) {
    cleanupStagedPrograms(gl, staged);
    throw err;
  }
  return out;
}

/**
 * Compile a program and collect its uniform locations into `{ prog, u }`.
 */
export function compileProgramWithUniforms(gl, vsSrc, fsSrc, opts = false) {
  const uboOpts = typeof opts === 'string' ? { label: opts } : opts;
  return compileProgramBatch(gl, [[vsSrc, fsSrc, uboOpts]])[0];
}

/**
 * Compatibility alias for `compileProgramWithUniforms(gl, vsSrc, fsSrc, uboOpts)`.
 */
export function compileProgram(gl, vsSrc, fsSrc, uboOpts = false) {
  return compileProgramBatch(gl, [[vsSrc, fsSrc, uboOpts]])[0];
}

/** Create and initialize a WebGLBuffer for `target` with `dataOrSize` and `usage`. */
export function createGlBuffer(gl, target, dataOrSize, usage = gl.DYNAMIC_DRAW) {
  const buf = gl.createBuffer();
  if (!buf) return null;
  gl.bindBuffer(target, buf);
  gl.bufferData(target, dataOrSize, usage);
  return buf;
}

/** Create and allocate a 2D texture with filter/wrap settings (leaves texture bound). */
export function createTex2D(gl, w, h, internalFormat, format, type, filter = gl.LINEAR, wrap = gl.CLAMP_TO_EDGE, magFilter = filter) {
  const wrapS = Array.isArray(wrap) ? wrap[0] : wrap;
  const wrapT = Array.isArray(wrap) ? wrap[1] : wrap;
  const tex = gl.createTexture();
  if (!tex) return null;
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, magFilter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrapS);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrapT);
  gl.texImage2D(gl.TEXTURE_2D, 0, internalFormat, w, h, 0, format, type, null);
  return tex;
}

/**
 * Probe whether a 2D texture internalFormat/format/type/filter is FBO-complete.
 */
/** One full-screen pass into `fbo`, w x h, counted as an 'fboPasses' (the cusps', the zoom children's; fluid-gl.js's
 *  own funnel leaves a viewport it has set alone). */
export function drawFullscreen(gl, fbo, w, h, perfHooks) {
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.viewport(0, 0, w, h);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  if (perfHooks && typeof perfHooks.addCount === 'function') perfHooks.addCount('fboPasses', 1);
}

/**
 * A pool of GPU targets kept in the order they were last asked for, the oldest freed (free(entry)) once there are more
 * than `cap` (the fluid's shutter, uv and grid targets, the hand's rings and tables: each pool its own cap).
 *   get(key)     the entry, now the newest (undefined if none)     take(key)    the entry, taken out of the pool
 *   set(k, v)    v the newest                                      trim(keep)   the oldest freed past the cap, but `keep`
 *   values()     the entries, oldest first                         clear()      empty, nothing freed (a lost context)
 */
export function createLruPool(cap, free) {
  const map = new Map();
  return {
    get(key) { const v = map.get(key); if (v !== undefined) { map.delete(key); map.set(key, v); } return v; },
    take(key) { const v = map.get(key); if (v !== undefined) map.delete(key); return v; },
    set(key, value) { map.delete(key); map.set(key, value); },
    trim(keep) {
      if (map.size <= cap) return;
      for (const [k, v] of map) {
        if (k === keep) continue;
        map.delete(k);
        free(v);
        if (map.size <= cap) break;
      }
    },
    values: () => map.values(),
    clear: () => map.clear(),
  };
}

export function probeFormat(gl, internalFormat, format, type, filter = gl.LINEAR) {
  const tex = createTex2D(gl, 4, 4, internalFormat, format, type, filter);
  const fbo = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  const ok = typeof gl.checkFramebufferStatus === 'function'
    ? gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE
    : true;
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.bindTexture(gl.TEXTURE_2D, null);
  safeDel(gl, 'deleteFramebuffer', fbo);
  safeDel(gl, 'deleteTexture', tex);
  return ok;
}

/**
 * Create a single 2D color-attachment FBO cleared to transparent black.
 */
export function createFbo(gl, w, h, internalFormat, format, type, filter = gl.LINEAR, wrap = gl.CLAMP_TO_EDGE) {
  const tex = createTex2D(gl, w, h, internalFormat, format, type, filter, wrap);
  const fbo = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  gl.viewport(0, 0, w, h);
  gl.clearColor(0, 0, 0, 0);
  gl.clear(gl.COLOR_BUFFER_BIT);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.bindTexture(gl.TEXTURE_2D, null);
  return {
    tex,
    fbo,
    w,
    h,
    attach(unit) {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      return unit;
    },
  };
}

/**
 * Create a ping-pong pair of FBOs with `.read`, `.write`, and `.swap()`.
 */
export function createDoubleFbo(gl, w, h, internalFormat, format, type, filter = gl.LINEAR, wrap = gl.CLAMP_TO_EDGE) {
  let a = createFbo(gl, w, h, internalFormat, format, type, filter, wrap);
  let b = createFbo(gl, w, h, internalFormat, format, type, filter, wrap);
  return {
    w,
    h,
    get read() { return a; },
    get write() { return b; },
    swap() { const t = a; a = b; b = t; },
  };
}

/**
 * Delete a single FBO created by `createFbo`, guarding missing methods or null entries.
 */
export function deleteFbo(gl, fbo) {
  if (!gl || !fbo) return;
  safeDel(gl, 'deleteFramebuffer', fbo.fbo);
  safeDel(gl, 'deleteTexture', fbo.tex);
}

/**
 * Delete both halves of a ping-pong FBO created by `createDoubleFbo`.
 */
export function deleteDoubleFbo(gl, dbl) {
  if (!gl || !dbl) return;
  const r = dbl.read;
  const w = dbl.write;
  deleteFbo(gl, r);
  if (w && w !== r) deleteFbo(gl, w);
}
