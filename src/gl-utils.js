// gl-utils.js — Shared WebGL2 shader/program compilation, FBO/buffer management, and GLSL snippets.

import { RADIAL_GLSL } from './radial-chart.js';
import { theLinks } from './card-programs.js';
import { theLine } from './card-line.js';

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

/** sRGB <-> linear color conversion GLSL helpers, in GLSL of both versions. */
export const SRGB_GLSL = `
vec3 srgbToLin(vec3 c) {
  c = max(c, vec3(0.0));
  vec3 lo = c / 12.92;
  vec3 hi = pow((c + 0.055) / 1.055, vec3(2.4));
  return mix(lo, hi, step(vec3(0.04045), c));
}
vec3 linToSrgb(vec3 c) {
  c = max(c, vec3(0.0));
  vec3 lo = 12.92 * c;
  vec3 hi = 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055;
  return clamp(mix(lo, hi, step(vec3(0.0031308), c)), 0.0, 1.0);
}`;

/** Premultiplied sRGB <-> linear helpers (shared by blur3.js and vendor/motion/flow-blur.js). */
export const ENCODE_PREMUL_GLSL = `${SRGB_GLSL}
vec4 toLinPremul(vec4 t) {
  if (t.a <= 1e-4) return vec4(0.0, 0.0, 0.0, t.a);
  return vec4(srgbToLin(clamp(t.rgb / t.a, 0.0, 1.0)) * t.a, t.a);
}
vec4 encodePremul(vec4 lin) {
  if (lin.a <= 1e-4) return vec4(0.0);
  float a = clamp(lin.a, 0.0, 1.0);
  return vec4(linToSrgb(clamp(lin.rgb / lin.a, 0.0, 1.0)) * a, a);
}`;

/** A motion of the unit disc, a and b of PSU(1,1), and where it takes the place w. */
export const LAB_APPLY_GLSL = `
vec2 labApply(vec4 g, vec2 w) {
  float nr = g.x * w.x - g.y * w.y + g.z;
  float ni = g.x * w.y + g.y * w.x + g.w;
  float dr = g.z * w.x + g.w * w.y + g.x;
  float di = g.z * w.y - g.w * w.x - g.y;
  return vec2(nr * dr + ni * di, ni * dr - nr * di) / max(1e-20, dr * dr + di * di);
}`;

/** PSU(1,1) one-parameter group flow exponential & Mobius action (shared by chain-gl-shaders.js and flow-blur.js). */
export const LAB_FLOW_GLSL = `
vec4 labExp(float tau) {
  float d = uLabGen.w * tau * tau;
  float c, s;
  if (d > 1e-7) { float th = sqrt(d); c = cosh(th); s = sinh(th) / th; }
  else if (d < -1e-7) { float th = sqrt(-d); c = cos(th); s = sin(th) / th; }
  else { c = 1.0 + 0.5 * d; s = 1.0 + d / 6.0; }
  s *= tau;
  return vec4(c, s * uLabGen.x, s * uLabGen.y, s * uLabGen.z);
}${LAB_APPLY_GLSL}`;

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

/** The GLSL of a place of its own for each pixel's moments, 0..1, and another each `turn` (0..63): interleaved gradient
 *  noise. What it is for: vendor/motion/flow-blur.js, tapPhase. */
export const tapNoiseGlsl = (turn) => `fract(52.9829189 * fract(dot(gl_FragCoord.xy + 5.588238 * ${turn}, vec2(0.06711056, 0.00583715))))`;

/** Smooth hyperbolic outer-boundary fade GLSL helper matching chain-gl-shaders.js. (It asks for that file's CHART_RIM_UNIFORMS: past 16 times a place is told by the px that the plane's unit has there, deepOut.) */
export const HYP_EDGE_FADE_GLSL = RADIAL_GLSL + `
float hypEdgeFade() {
  if (uChart == 1 || uChart == 3 || uChart == 4 || !(uFadeZ.y > uFadeZ.x)) return 1.0;
  if (uDeepAxis.z > 0.5) return 1.0 - smoothstep(uFadeZ.x, uFadeZ.y, deepOut(deepPxPerUnitAt(vCssPos, uSize)));
  vec2 dd = (vCssPos - uCenter) / max(1.0, uRpx);
  float r2 = min(dot(dd, dd), 0.999999);
  // (z: cosh of how far from the middle the place is; a radial view, chart 5, by its own profile)
  float z = uChart == 5 ? cosh(radialRho(sqrt(r2))) : uChart == 2 ? inversesqrt(max(1e-6, 1.0 - r2)) : (1.0 + r2) / max(1e-6, 1.0 - r2);
  return 1.0 - smoothstep(uFadeZ.x, uFadeZ.y, z);
}`;

/**
 * Which part of what lies at a place of the disc the list of a print's copies has, by the rim, where that list ends (chain-gl-rim.js, listLaw). z: the third coordinate of the place; past: cosh and sinh of how far a thing lies from the
 * point that it is listed by, and cosh of how far out those points are listed; fade: from where to where it is let go; byCopy: by how far off its copy's middle is, or by the pixel's own place. drawnTo: the
 * part of what lies at a place whose points stand no farther out than `end`; for the points whose things lie at a place stand all round it, as far off as those lie from their points. goneAt: the same for the copies of which so much is gone.
 * Both painters of the pattern go by it: the one that lays the list lights its ground with what is missing of the print, and the one that folds comes to the same picture before it gives way to that one.
 */
export const LISTED_GLSL = `
float drawnTo(float end, float z, vec2 past) { return acos(clamp((past.x - end / z) / max(1e-6, past.y), -1.0, 1.0)) / 3.14159265; }
float goneAt(float part, float z, vec2 past, vec2 fade) { return drawnTo(mix(fade.x, fade.y, part), z, past); }
float listedAt(float z, vec3 past, vec2 fade, bool byCopy) {
  if (past.x * z + past.y * sqrt(max(0.0, z * z - 1.0)) <= fade.x) return 1.0;   // (far inside every one is there)
  if (!byCopy) return drawnTo(past.z, z, past.xy) * (1.0 - smoothstep(fade.x, fade.y, z));
  // (the bands' copies go out one by one, by the smoothstep of RIBBON_WIDTH_GLSL: Gauss's six places for its slope. With one place, where half of a copy is gone, the light began in one step: on 222222, 13 px from the rim,
  // it went from none to 36 of 255 in a pixel and a half, and stood there as a ring with an edge)
  return 0.0379377 * (goneAt(0.0641299, z, past.xy, fade) + goneAt(0.9358701, z, past.xy, fade)) + 0.1662694 * (goneAt(0.2041499, z, past.xy, fade) + goneAt(0.7958501, z, past.xy, fade))
    + 0.2957929 * (goneAt(0.3953504, z, past.xy, fade) + goneAt(0.6046496, z, past.xy, fade));
}`;

/** How much of a stretch lies on the lines of a grating. g, the length of the stretch, and t, where its middle stands, are told by the way from one line to the next: the lines stand at the whole numbers. */
export const LAW_INK_GLSL = `
// The part of the stretch that lies on lines of the width w.
float lawInk(float t, float w, float g) {
  vec2 x = t - floor(t + 0.5) + vec2(-0.5, 0.5) * g, r = floor(x + 0.5), F = w * r + clamp(x - r, -0.5 * w, 0.5 * w);
  return clamp((F.y - F.x) / g, 0.0, 1.0);
}`;

/** How light a globe is at the place pScreen of its face (z towards the eye): lit from the upper left. */
export const GLOBE_SHADE_GLSL = 'mix(0.80, 1.04, clamp(0.32 + 0.62 * pScreen.z + 0.14 * (-pScreen.x + pScreen.y), 0.0, 1.0))';
/** The same in numbers, for the 2D canvas (paint-2d.js, shadeLimb). */
export const globeShade = (x, y, z) => 0.80 + 0.24 * Math.min(1, Math.max(0, 0.32 + 0.62 * z + 0.14 * (y - x)));

/** Delete a GL object by the context's own method, if there is one. */
export function safeDel(gl, method, obj) {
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
export function linkProgram(gl, vsOrSrc, fsOrSrc, label = '', beforeLink = null) {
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
    if (beforeLink) beforeLink(prog);
    gl.linkProgram(prog);
    if (typeof gl.getProgramParameter === 'function' && !theLine.ask('linked', () => gl.getProgramParameter(prog, gl.LINK_STATUS))) {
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
 * A shader's text with some of its uniforms written in, as what they are in every picture that it is drawn with: `facts`, { name: value }. The card's compiler leaves out all that this rules out, and
 * a first draw takes as long as what is left. Whoever draws with the program tells it of them as before: a uniform that is not there is told to nobody.
 */
export const withFacts = (text, facts) => Object.entries(facts).reduce((t, [name, value]) => t.replace(new RegExp(`\\buniform (\\w+) ${name};`), (_, type) => `const ${type} ${name} = ${value};`), text);

/**
 * Stage a [vsSrc, fsSrc, uboOpts] program spec for parallel shader compilation. ({ st }, a spec that was staged before, is what it was staged as.)
 */
export function stageProgramSpec(gl, spec) {
  if (spec.st) return spec.st;
  const [vsSrc, fsSrc, uboOpts = false] = spec;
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
  theLinks.begin(gl, prog, vsSrc, fsSrc, () => { if (gl.isContextLost?.()) return false; said.set(prog, readProgram(gl, prog, blocksOf(vsSrc, fsSrc))); return true; });
  return { prog, vs, fs, usesWallUbo, usesSplatUbo, label };
}

/**
 * Is the card through with a program that was staged (`st`), and will it answer at once whatever is asked of it (finalizeStagedProgram)? A card
 * that links in its line answers only when it is through with every program that was begun there (card-programs.js). Asked of a card that
 * says when one is through: KHR_parallel_shader_compile.
 */
export const isLinked = (gl, st, atOnce) => theLinks.isLinked(gl, st, atOnce);

/** Begin a list of them side by side. Where one of them cannot be begun, those that were are let go, and the error goes on. */
export function stageProgramSpecs(gl, specs) {
  const staged = [];
  try {
    for (const spec of specs) staged.push(stageProgramSpec(gl, spec));
  } catch (err) {
    cleanupStagedPrograms(gl, staged);
    throw err;
  }
  return staged;
}

/** The program's block of that name, if it has one, reads the buffer at `slot`. (`blocks`: where each of its blocks is, if that was asked before.) */
export function bindUbo(gl, prog, name, slot, blocks = null) {
  if (typeof gl.getUniformBlockIndex !== 'function' || typeof gl.uniformBlockBinding !== 'function') return;
  const idx = blocks && name in blocks ? blocks[name] : theLine.ask('block', () => gl.getUniformBlockIndex(prog, name));
  if (idx !== gl.INVALID_INDEX && idx !== undefined) gl.uniformBlockBinding(prog, idx, slot);
}

/** The names of the blocks that a program's texts declare. */
const blocksOf = (...texts) => texts.flatMap((text) => [...text.matchAll(/\buniform\s+(\w+)\s*\{/g)].map((m) => m[1]));
const said = new WeakMap();                    // (of a program that is linked and not taken yet, what the card said of it as a picture began: readProgram)
/** All that a card is asked of a program that it has linked: whether it did, its uniforms with their types, and where the blocks of these names are. Each is a question that the page stands for (card-line.js). */
function readProgram(gl, prog, names = []) {
  const u = {}, types = {}, blocks = {};
  const linked = typeof gl.getProgramParameter === 'function' ? theLine.ask('linked', () => gl.getProgramParameter(prog, gl.LINK_STATUS)) : true;
  if (!linked) return { linked, u, types, blocks };
  const count = typeof gl.getProgramParameter === 'function' ? (theLine.ask('uniforms', () => gl.getProgramParameter(prog, gl.ACTIVE_UNIFORMS)) || 0) : 0;
  if (typeof gl.getActiveUniform === 'function' && typeof gl.getUniformLocation === 'function') {
    for (let i = 0; i < count; i++) {
      const info = gl.getActiveUniform(prog, i);
      if (!info) continue;
      const base = info.name.replace(/\[0\]$/, '');
      u[base] = gl.getUniformLocation(prog, info.name);
      if (info.name !== base) u[info.name] = u[base];
      if (info.type) types[base] = info.type;
    }
  }
  if (typeof gl.getUniformBlockIndex === 'function') for (const name of names) blocks[name] = theLine.ask('block', () => gl.getUniformBlockIndex(prog, name));
  return { linked, u, types, blocks };
}

/**
 * Finalize a staged program: verify link/compile status, delete intermediate shaders,
 * bind UBOs if configured, and collect active uniform locations into `{ prog, u }`. (What the card said of it as a picture began is not asked again: said.)
 */
export function finalizeStagedProgram(gl, st) {
  const { prog, vs, fs, usesWallUbo, usesSplatUbo, label } = st;
  const { linked, u, types, blocks } = said.get(prog) || readProgram(gl, prog);
  said.delete(prog);
  theLinks.end(prog, linked);
  if (!linked) throw new Error(getLinkError(gl, prog, vs, fs, label));
  safeDel(gl, 'deleteShader', vs);
  safeDel(gl, 'deleteShader', fs);
  st.vs = null;
  st.fs = null;
  if (usesWallUbo) bindUbo(gl, prog, 'WallBlock', 0, blocks);
  if (usesSplatUbo) bindUbo(gl, prog, 'SplatBlock', 1, blocks);
  return { prog, u, types, blocks };
}

/** Finalize a staged batch once every program finishes parallel compilation; returns array or null while pending. */
export function finalizeReadyBatch(gl, pending, parallelExt) {
  if (!pending) return null;
  if (parallelExt && !pending.every((st) => isLinked(gl, st))) return null;
  return pending.map((st) => finalizeStagedProgram(gl, st));
}

/** Bind a 2D texture to `TEXTURE0 + unit` and return `unit`. */
export function bindTex2D(gl, tex, unit) {
  gl.activeTexture(gl.TEXTURE0 + unit);
  gl.bindTexture(gl.TEXTURE_2D, tex);
  return unit;
}

/**
 * Declaratively bind active uniforms on a compiled `{ prog, u, types }` object (minimal/gpu.js pattern).
 * Silently skips absent/null locations. Uses reflected GL types when available, falling back cleanly for untyped mocks.
 */
export function bindUniforms(gl, progObj, values) {
  const u = progObj && progObj.u;
  if (!u || !values) return;
  const types = progObj.types;
  let nextUnit = 0;
  for (const name in values) {
    const loc = u[name];
    if (loc === undefined || loc === null) continue;
    const val = values[name];
    if (val === undefined || val === null) continue;
    const t = types ? types[name] : 0;
    if (typeof val === 'number') {
      if (t && (t === gl.INT || t === gl.BOOL || t === gl.SAMPLER_2D || t === gl.SAMPLER_CUBE || t === gl.SAMPLER_2D_ARRAY)) gl.uniform1i(loc, val);
      else gl.uniform1f(loc, val);
    } else if (typeof val === 'boolean') {
      gl.uniform1i(loc, val ? 1 : 0);
    } else if (typeof val.attach === 'function') {
      const unit = val.unit !== undefined ? val.unit : nextUnit++;
      gl.uniform1i(loc, val.attach(unit));
    } else if (val.tex !== undefined) {
      const unit = val.unit !== undefined ? val.unit : nextUnit++;
      gl.uniform1i(loc, bindTex2D(gl, val.tex, unit));
    } else if (val.i !== undefined) {
      gl.uniform1i(loc, val.i);
    } else if (val.length !== undefined) {
      if ((t && t === gl.FLOAT_MAT3) || (val.length === 9 && !t)) gl.uniformMatrix3fv(loc, false, val);
      else if ((t && t === gl.FLOAT_VEC2) || (val.length === 2 && !t)) {
        if (val.length > 2) gl.uniform2fv(loc, val);
        else gl.uniform2f(loc, val[0], val[1]);
      } else if ((t && t === gl.FLOAT_VEC3) || (val.length === 3 && !t)) {
        if (val.length > 3) gl.uniform3fv(loc, val);
        else gl.uniform3f(loc, val[0], val[1], val[2]);
      } else if ((t && t === gl.FLOAT_VEC4) || (val.length === 4 && !t)) {
        if (val.length > 4) gl.uniform4fv(loc, val);
        else gl.uniform4f(loc, val[0], val[1], val[2], val[3]);
      } else if (t && t === gl.INT_VEC2) {
        if (val.length > 2) gl.uniform2iv(loc, val);
        else gl.uniform2i(loc, val[0], val[1]);
      } else if (t && (t === gl.INT || t === gl.BOOL)) {
        gl.uniform1iv(loc, val);
      } else {
        gl.uniform1fv(loc, val);
      }
    }
  }
}

/** Delete an array of WebGLPrograms, ignoring null entries and driver errors. */
export function deletePrograms(gl, programs) {
  if (!gl || !programs) return;
  for (let i = 0; i < programs.length; i++) {
    const p = programs[i];
    if (p) safeDel(gl, 'deleteProgram', p.prog !== undefined ? p.prog : p);
  }
}

/**
 * Clean up any staged shaders and programs after a batch failure or cancellation.
 */
export function cleanupStagedPrograms(gl, staged) {
  if (!staged || !gl) return;
  for (const st of staged) {
    if (!st) continue;
    theLinks.end(st.prog);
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
  const staged = stageProgramSpecs(gl, specs), out = [];
  try {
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

/** Create and initialize a WebGLBuffer for `target` with `dataOrSize` and `usage`. */
export function createGlBuffer(gl, target, dataOrSize, usage = gl.DYNAMIC_DRAW) {
  const buf = gl.createBuffer();
  if (!buf) return null;
  gl.bindBuffer(target, buf);
  gl.bufferData(target, dataOrSize, usage);
  return buf;
}

/** The filters and the wrap of the texture bound to `target`. */
export function setTexParams(gl, target, min, mag, wrapS, wrapT = wrapS) {
  gl.texParameteri(target, gl.TEXTURE_MIN_FILTER, min);
  gl.texParameteri(target, gl.TEXTURE_MAG_FILTER, mag);
  gl.texParameteri(target, gl.TEXTURE_WRAP_S, wrapS);
  gl.texParameteri(target, gl.TEXTURE_WRAP_T, wrapT);
}

/** Create and allocate a 2D texture with filter/wrap settings (leaves texture bound). */
export function createTex2D(gl, w, h, internalFormat, format, type, filter = gl.LINEAR, wrap = gl.CLAMP_TO_EDGE, magFilter = filter) {
  const wrapS = Array.isArray(wrap) ? wrap[0] : wrap;
  const wrapT = Array.isArray(wrap) ? wrap[1] : wrap;
  const tex = gl.createTexture();
  if (!tex) return null;
  gl.bindTexture(gl.TEXTURE_2D, tex);
  setTexParams(gl, gl.TEXTURE_2D, filter, magFilter, wrapS, wrapT);
  gl.texImage2D(gl.TEXTURE_2D, 0, internalFormat, w, h, 0, format, type, null);
  return tex;
}

/** An 8-bit colour texture (leaves it bound); with `srgb` the GPU decodes and encodes its colours. */
export const createColorTex = (gl, w, h, srgb = false) => createTex2D(gl, w, h, srgb ? gl.SRGB8_ALPHA8 : gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE);

/** Give the canvas `cv` w x h pixels, where it has another size (setting one empties it). */
export function sizeCanvas(cv, w, h) {
  if (cv.width !== w || cv.height !== h) theLine.ask('size', () => { cv.width = w; cv.height = h; });
}

/** Put the 2D canvas `src` into `tex`, which has its size, with premultiplied colours (leaves it bound to unit 0). */
export function uploadCanvasTex(gl, tex, src) {
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, src);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
}

/** Make `tex` what `fbo` draws into (leaves the framebuffer bound). */
export function attachTex2D(gl, fbo, tex) {
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
}

/** The target `T` ({ tex, fbo, w, h }) at w x h, RGBA8 and read pixel for pixel: made at the first call, and given a new picture at a change of
 *  size; it is left bound then. Every card draws into RGBA8: this one is not asked, for it answers only when it is through with all it was told. */
export function fitTarget(gl, T, w, h) {
  if (T.tex && T.w === w && T.h === h) return;
  if (!T.tex) T.tex = gl.createTexture();
  if (!T.fbo) T.fbo = gl.createFramebuffer();
  gl.bindTexture(gl.TEXTURE_2D, T.tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  setTexParams(gl, gl.TEXTURE_2D, gl.NEAREST, gl.NEAREST, gl.CLAMP_TO_EDGE);
  attachTex2D(gl, T.fbo, T.tex);
  T.w = w; T.h = h;
}

/** The bound texture read along up to `most` places of a slant, where the card can (`ext`: its EXT_texture_filter_anisotropic, or null). */
export function setAnisotropy(gl, target, ext, most) {
  if (ext) gl.texParameterf(target, ext.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(most, limitsOf(gl).slant));
}

/** What the page's painters ask a card to turn on, whichever of them a context is for. */
const EXTENSIONS = ['KHR_parallel_shader_compile', 'EXT_color_buffer_float', 'EXT_color_buffer_half_float', 'OES_texture_float_linear', 'EXT_disjoint_timer_query_webgl2'];
const limits = new WeakMap();

export const slantExtOf = (gl) => gl.getExtension?.('EXT_texture_filter_anisotropic') || gl.getExtension?.('MOZ_EXT_texture_filter_anisotropic')
  || gl.getExtension?.('WEBKIT_EXT_texture_filter_anisotropic') || null;

/** A card's own limits, asked once: the longest side of a texture, and along how many places of a slant one can be read (1: along none). */
export function limitsOf(gl) {
  if (!limits.has(gl)) {
    const ask = (what) => (typeof gl.getParameter === 'function' ? Number(theLine.ask('limit', () => gl.getParameter(what))) : 0), ext = slantExtOf(gl);
    limits.set(gl, { side: ask(gl.MAX_TEXTURE_SIZE) || 2048, slant: (ext && ask(ext.MAX_TEXTURE_MAX_ANISOTROPY_EXT)) || 1 });
  }
  return limits.get(gl);
}

/**
 * A context that has just been opened is asked all that any painter will want of it. The browser answers such a question when
 * the card's process is through with everything that any canvas of the page has sent it: asked at a painter's first use, while
 * programs were being made, one of them held the page for a second (Chrome, a card that knew none of them, Thu 24 Dec 2026).
 * The opening has had that wait, and what was asked once the browser answers by itself.
 */
export function askAhead(gl) {
  if (!gl || typeof gl.getExtension !== 'function' || gl.isContextLost?.()) return gl;
  for (const name of EXTENSIONS) gl.getExtension(name);
  limitsOf(gl);
  return gl;
}
/** And by a painter that draws into pictures of its own, as it opens one: whether the card can draw into the two kinds that they are of, besides the canvas's. */
export function askKinds(gl) {
  if (gl && typeof gl.createFramebuffer === 'function' && !gl.isContextLost?.()) for (const [internal, type] of [[gl.SRGB8_ALPHA8, gl.UNSIGNED_BYTE], [gl.RGBA16F, gl.HALF_FLOAT]]) if (internal !== undefined) probeFormat(gl, internal, gl.RGBA, type);
  return gl;
}

/** Begin a picture in `fbo`, w x h: bound and clear, with no scissor and no blending. */
export function clearTarget(gl, fbo, w, h) {
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.viewport(0, 0, w, h);
  gl.disable(gl.SCISSOR_TEST);
  gl.disable(gl.BLEND);
  gl.clearColor(0, 0, 0, 0);
  gl.clear(gl.COLOR_BUFFER_BIT);
}

/** One full-screen pass into `fbo`, w x h, counted as an 'fboPasses' (the cusps', the zoom children's; fluid-gl.js's
 *  own funnel leaves a viewport it has set alone). The target is emptied first, but where the pass is laid `over` what is
 *  there: a card that draws by tiles (every Apple one) else reads into them, from memory, all that is about to be painted
 *  over. Of the Jets' 34 passes at rest at his iPad's size 29 began so, 53 MB a frame (23 Dec 2026). */
export function drawFullscreen(gl, fbo, w, h, perfHooks, over = false) {
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  if (!over) gl.clear(gl.COLOR_BUFFER_BIT);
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
 * held(entry): it is in use, and it stays however many there are, and all that were asked for after it.
 */
export function createLruPool(cap, free, held = null) {
  const map = new Map();
  return {
    get(key) { const v = map.get(key); if (v !== undefined) { map.delete(key); map.set(key, v); } return v; },
    take(key) { const v = map.get(key); if (v !== undefined) map.delete(key); return v; },
    set(key, value) { map.delete(key); map.set(key, value); },
    trim(keep) {
      if (map.size <= cap) return;
      for (const [k, v] of map) {
        if (k === keep) continue;
        if (held && held(v)) break;
        map.delete(k);
        free(v);
        if (map.size <= cap) break;
      }
    },
    values: () => map.values(),
    clear: () => map.clear(),
  };
}

const formats = new WeakMap();                 // (of each context, what its card answered)
/**
 * Can a 2D texture internalFormat/format/type/filter be drawn into (`isDeep`: with a depth under it)? Asked once of a context: the answer comes behind all that the card has, and a painter that
 * shares another's context asks for the same (domain-gl.js).
 */
export function probeFormat(gl, internalFormat, format, type, filter = gl.LINEAR, isDeep = false) {
  const known = formats.get(gl) || formats.set(gl, new Map()).get(gl), key = [internalFormat, format, type, filter, isDeep].join();
  if (known.has(key)) return known.get(key);
  const can = askFormat(gl, internalFormat, format, type, filter, isDeep);
  if (!gl.isContextLost?.()) known.set(key, can);     // (one that was lost meanwhile says no to all of it, and is asked again as it comes back)
  return can;
}
/** The card's error, if there is one since this was asked last. (A question: card-line.js) */
export const errorOf = (gl) => theLine.ask('error', () => gl.getError());
/** Can the card draw into the target that is bound? (Whether it has the room for one, or can draw into such a kind at all. A question: card-line.js) */
export const isTargetWhole = (gl) => typeof gl.checkFramebufferStatus !== 'function' || theLine.ask('target', () => gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE);
function askFormat(gl, internalFormat, format, type, filter, isDeep) {
  const tex = createTex2D(gl, 4, 4, internalFormat, format, type, filter);
  const fbo = gl.createFramebuffer();
  attachTex2D(gl, fbo, tex);
  const depth = isDeep ? layDepth(gl, 4, 4) : null, ok = isTargetWhole(gl);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.bindTexture(gl.TEXTURE_2D, null);
  safeDel(gl, 'deleteFramebuffer', fbo);
  safeDel(gl, 'deleteTexture', tex);
  if (depth) safeDel(gl, 'deleteRenderbuffer', depth);
  return ok;
}

/** A depth of w x h under the target that is bound: the store of it. */
export function layDepth(gl, w, h) {
  const depth = gl.createRenderbuffer();
  gl.bindRenderbuffer(gl.RENDERBUFFER, depth); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, w, h); gl.bindRenderbuffer(gl.RENDERBUFFER, null);
  gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
  return depth;
}

/**
 * Create a single 2D color-attachment FBO cleared to transparent black.
 */
export function createFbo(gl, w, h, internalFormat, format, type, filter = gl.LINEAR, wrap = gl.CLAMP_TO_EDGE) {
  const tex = createTex2D(gl, w, h, internalFormat, format, type, filter, wrap);
  const fbo = gl.createFramebuffer();
  attachTex2D(gl, fbo, tex);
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
    attach: (unit) => bindTex2D(gl, tex, unit),
  };
}

/**
 * Create a ping-pong pair of FBOs with `.read`, `.write`, and `.swap()`; `.take(x)`: the picture x is the one to read from now on, and the one that was it is given back.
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
    take(x) { const was = a; a = x; return was; },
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
