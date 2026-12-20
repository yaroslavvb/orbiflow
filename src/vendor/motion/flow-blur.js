// flow-blur.js — WebGL2 shutter blur along the exact group flow.
//
//   1. One sharp frame blurred in 2 light passes of 12 taps (144 moments) along the exact group flow
//      exp(tau X) w over 2 frames at 60 Hz ("blur, 2 frames"), removing both still-eye ghost copies
//      and periodic-print flicker (e.g. Weave on 2222 at 0.5 step/frame) while surviving unseen single skips.
//   2. A caller in a hurry may ask for ONE pass (motion.passes === 1: the Fenchel-Nielsen page does while its
//      picture moves fast). Eight moments at the same eight places for every pixel are eight copies of the
//      picture, one beside the other: a line showed as a comb of eight lines (his note of Thu 3 Dec 2026, late:
//      "when scrolling, my lines are kind of broken ... keep lines looking smooth and round without sacrificing
//      speed performance"). So in the one pass each pixel takes its moments at places of its own: all eight are
//      shifted along the way by one fraction of the gap between two, and that fraction differs from pixel to
//      pixel and from frame to frame (interleaved gradient noise: any three-by-three pixels have nine well
//      spread values). The copies are gone; what is left is a fine grain in the smear, which the eye and the
//      next frame even out. It costs nothing: the same eight moments. The two passes are as they were.

import { compileProgramBatch } from '../../gl-utils.js';
import { genDelta } from './motion-60hz.js';

const FLOW_VS = `#version 300 es
precision highp float;
void main() {
  float x = float((gl_VertexID & 1) << 2) - 1.0;
  float y = float((gl_VertexID & 2) << 1) - 1.0;
  gl_Position = vec4(x, y, 0.0, 1.0);
}`;

export const SRGB_LINEAR_GLSL = `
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
}
vec4 texelToLin(ivec2 p, ivec2 mx) {
  vec4 t = texelFetch(uSrc, clamp(p, ivec2(0), mx), 0);
  if (t.a <= 1e-4) return vec4(0.0, 0.0, 0.0, t.a);
  return vec4(srgbToLin(clamp(t.rgb / t.a, 0.0, 1.0)) * t.a, t.a);
}
vec4 sampleLin(vec2 uv) {
  vec2 q = uSrcFlipY > 0.5 ? vec2(uv.x, 1.0 - uv.y) : uv;
  if (uSrcLinear > 0.5) return texture(uSrc, q);
  ivec2 sz = textureSize(uSrc, 0);
  vec2 tc = q * vec2(sz) - 0.5;
  ivec2 p0 = ivec2(floor(tc));
  vec2 f = fract(tc);
  ivec2 mx = sz - 1;
  return mix(
    mix(texelToLin(p0, mx), texelToLin(p0 + ivec2(1, 0), mx), f.x),
    mix(texelToLin(p0 + ivec2(0, 1), mx), texelToLin(p0 + ivec2(1, 1), mx), f.x),
    f.y
  );
}
vec4 encodePremul(vec4 lin) {
  if (lin.a <= 1e-4) return vec4(0.0);
  vec3 rgb = linToSrgb(clamp(lin.rgb / lin.a, 0.0, 1.0));
  float a = clamp(lin.a, 0.0, 1.0);
  return vec4(rgb * a, a);
}
vec4 encodeOut(vec4 lin) {
  return uDstLinear > 0.5 ? lin : encodePremul(lin);
}`;

// Hyperbolic Poincaré disc flow blur: exact exp(tau X) w in PSU(1,1).
// Operates in Y-up CSS pixels so Pass 2 upscales directly from targetW x targetH to native canvas size.
const FLOW_HYP_FS = `#version 300 es
precision highp float;
uniform sampler2D uSrc;
uniform float uSrcFlipY;
uniform float uSrcLinear;
uniform float uDstLinear;
uniform vec4 uRect;      // (cxL, gH - cyL, R, 0) in Y-up CSS px
uniform vec2 uCssSize;   // (gW, gH) in CSS px
uniform vec2 uDstInv;    // (1/dstW, 1/dstH)
uniform vec4 uLabGen;    // (k, Re b, Im b, |b|^2 - k^2), per second
uniform vec2 uLabSpan;   // (tau0, tau1) in seconds
uniform vec4 uLabGate;   // (d0, d1, frameT, R)
uniform int uTaps;
uniform vec2 uJit;       // (1: this pixel takes its moments at its own places along the way; the frame's turn, 0..63)
out vec4 o;
${SRGB_LINEAR_GLSL}

vec4 labExp(float tau) {
  float d = uLabGen.w * tau * tau;
  float c, s;
  if (d > 1e-7) { float th = sqrt(d); c = cosh(th); s = sinh(th) / th; }
  else if (d < -1e-7) { float th = sqrt(-d); c = cos(th); s = sin(th) / th; }
  else { c = 1.0 + 0.5 * d; s = 1.0 + d / 6.0; }
  s *= tau;
  return vec4(c, s * uLabGen.x, s * uLabGen.y, s * uLabGen.z);
}

vec2 labApply(vec4 g, vec2 w) {
  float nr = g.x * w.x - g.y * w.y + g.z;
  float ni = g.x * w.y + g.y * w.x + g.w;
  float dr = g.z * w.x + g.w * w.y + g.x;
  float di = g.z * w.y - g.w * w.x - g.y;
  return vec2(nr * dr + ni * di, ni * dr - nr * di) / max(1e-20, dr * dr + di * di);
}

float labGate(vec2 w) {
  if (uLabGate.y <= 0.0) return 1.0;
  float d = length(labApply(labExp(uLabGate.z), w) - w) * uLabGate.w;
  return smoothstep(uLabGate.x, uLabGate.y, d);
}

void main() {
  vec2 uv0 = gl_FragCoord.xy * uDstInv;
  vec2 cssPos = uv0 * uCssSize;
  vec2 w = (cssPos - uRect.xy) / uRect.z;
  if (dot(w, w) >= 0.9999) {
    o = encodeOut(sampleLin(uv0));
    return;
  }
  float g = labGate(w);
  vec4 acc = vec4(0.0);
  float invN = 1.0 / float(uTaps);
  // (where in each of the uTaps stretches of the way this pixel looks: the middle, or, in the one-pass blur, a place of
  // its own. See tapPhase in flow-blur.js.)
  float ph = uJit.x > 0.5 ? fract(52.9829189 * fract(dot(gl_FragCoord.xy + 5.588238 * uJit.y, vec2(0.06711056, 0.00583715)))) : 0.5;
  for (int j = 0; j < 16; j++) {
    if (j >= uTaps) break;
    float tau = mix(uLabSpan.x, uLabSpan.y, (float(j) + ph) * invN) * g;
    vec2 wj = labApply(labExp(tau), w);
    vec2 uvj = (uRect.xy + wj * uRect.z) / uCssSize;
    acc += sampleLin(uvj);
  }
  o = encodeOut(acc * invN);
}`;

// Euclidean SE(2) plane flow blur with exact 2D (2222 / wallpaper) or 1D (frieze) lattice wrap.
const FLOW_PLANE_FS = `#version 300 es
precision highp float;
uniform sampler2D uSrc;
uniform float uSrcFlipY;
uniform float uSrcLinear;
uniform float uDstLinear;
uniform vec4 uRect;      // (cxL, gH - cyL, scalePx, latMode: 0/1/2)
uniform vec2 uCssSize;   // (gW, gH) in CSS px
uniform vec2 uDstInv;    // (1/dstW, 1/dstH)
uniform vec4 uLabGen;    // (k, br, bi, 0) in scalePx units/sec
uniform vec2 uLabSpan;   // (tau0, tau1) in seconds
uniform vec4 uLabGate;   // (d0, d1, frameT, scalePx)
uniform vec4 uLatE;      // (e1x, e1y, e2x, e2y) in Y-up CSS px
uniform vec4 uLatInv;    // 2x2 inverse of [e1 e2]
uniform int uTaps;
uniform vec2 uJit;       // (1: this pixel takes its moments at its own places along the way; the frame's turn, 0..63)
out vec4 o;
${SRGB_LINEAR_GLSL}

vec2 moveP(float tau, vec2 w) {
  float th = 2.0 * uLabGen.x * tau;
  float c = cos(th), s = sin(th), A, B;
  if (abs(th) > 1e-4) { A = s / th; B = (1.0 - c) / th; }
  else { A = 1.0 - (th * th) / 6.0; B = 0.5 * th; }
  return vec2(c * w.x - s * w.y, s * w.x + c * w.y) +
         tau * vec2(uLabGen.y * A - uLabGen.z * B, uLabGen.y * B + uLabGen.z * A);
}

float planeGate(vec2 w) {
  if (uLabGate.y <= 0.0) return 1.0;
  float d = length(moveP(uLabGate.z, w) - w) * uLabGate.w;
  return smoothstep(uLabGate.x, uLabGate.y, d);
}

vec2 wrapPos(vec2 pos, float mode) {
  if (pos.x >= 1.0 && pos.x <= uCssSize.x - 1.0 && pos.y >= 1.0 && pos.y <= uCssSize.y - 1.0) return pos;
  vec2 d = 0.5 * uCssSize - pos;
  if (mode > 1.5) {
    vec2 ij = floor(vec2(uLatInv.x * d.x + uLatInv.y * d.y, uLatInv.z * d.x + uLatInv.w * d.y) + 0.5);
    return pos + ij.x * uLatE.xy + ij.y * uLatE.zw;
  }
  if (mode > 0.5) {
    float e1Len2 = max(1e-6, dot(uLatE.xy, uLatE.xy));
    float i = floor(dot(d, uLatE.xy) / e1Len2 + 0.5);
    return pos + i * uLatE.xy;
  }
  return pos;
}

void main() {
  vec2 uv0 = gl_FragCoord.xy * uDstInv;
  vec2 cssPos = uv0 * uCssSize;
  vec2 w = (cssPos - uRect.xy) / uRect.z;
  float g = planeGate(w);
  float mode = uRect.w;
  vec4 acc = vec4(0.0);
  float wSum = 0.0;
  float invN = 1.0 / float(uTaps);
  // (where in each of the uTaps stretches of the way this pixel looks: the middle, or, in the one-pass blur, a place of
  // its own. See tapPhase in flow-blur.js.)
  float ph = uJit.x > 0.5 ? fract(52.9829189 * fract(dot(gl_FragCoord.xy + 5.588238 * uJit.y, vec2(0.06711056, 0.00583715)))) : 0.5;
  for (int j = 0; j < 16; j++) {
    if (j >= uTaps) break;
    float tau = mix(uLabSpan.x, uLabSpan.y, (float(j) + ph) * invN) * g;
    vec2 wj = moveP(tau, w);
    vec2 pos = wrapPos(uRect.xy + wj * uRect.z, mode);
    if (mode > 0.5 || (pos.x >= 0.0 && pos.x <= uCssSize.x && pos.y >= 0.0 && pos.y <= uCssSize.y)) {
      vec2 uvj = clamp(pos / uCssSize, vec2(0.0), vec2(1.0));
      acc += sampleLin(uvj);
      wSum += 1.0;
    }
  }
  o = wSum > 0.0 ? encodeOut(acc / wSum) : encodeOut(sampleLin(uv0));
}`;

// Spherical SO(3) orthographic hemisphere flow blur via Rodrigues rotation.
const FLOW_SPHERE_FS = `#version 300 es
precision highp float;
uniform sampler2D uSrc;
uniform float uSrcFlipY;
uniform float uSrcLinear;
uniform float uDstLinear;
uniform vec4 uRect;      // (cxL, gH - cyL, R, 0) in Y-up CSS px
uniform vec2 uCssSize;   // (gW, gH) in CSS px
uniform vec2 uDstInv;    // (1/dstW, 1/dstH)
uniform vec4 uLabGen;    // (wx, wy, wz, |w|) rad/sec
uniform vec2 uLabSpan;   // (tau0, tau1) in seconds
uniform vec4 uLabGate;   // (d0, d1, frameT, R)
uniform int uTaps;
uniform vec2 uJit;       // (1: this pixel takes its moments at its own places along the way; the frame's turn, 0..63)
out vec4 o;
${SRGB_LINEAR_GLSL}

vec3 rotVec(vec3 p, float tau) {
  float speed = uLabGen.w;
  float ang = speed * tau;
  if (abs(ang) < 1e-6) return p;
  vec3 u = uLabGen.xyz / speed;
  float c = cos(ang), s = sin(ang);
  return p * c + cross(u, p) * s + u * (dot(u, p) * (1.0 - c));
}

void main() {
  vec2 uv0 = gl_FragCoord.xy * uDstInv;
  vec2 cssPos = uv0 * uCssSize;
  vec2 w = (cssPos - uRect.xy) / uRect.z;
  float r2 = dot(w, w);
  if (r2 >= 0.9999) {
    o = encodeOut(sampleLin(uv0));
    return;
  }
  vec3 p0 = vec3(w.x, w.y, sqrt(max(0.0, 1.0 - r2)));
  float g = 1.0;
  if (uLabGate.y > 0.0) {
    vec3 p1 = rotVec(p0, uLabGate.z);
    g = smoothstep(uLabGate.x, uLabGate.y, length(p1.xy - w) * uLabGate.w);
  }
  vec4 acc = vec4(0.0);
  float wSum = 0.0;
  float invN = 1.0 / float(uTaps);
  // (where in each of the uTaps stretches of the way this pixel looks: the middle, or, in the one-pass blur, a place of
  // its own. See tapPhase in flow-blur.js.)
  float ph = uJit.x > 0.5 ? fract(52.9829189 * fract(dot(gl_FragCoord.xy + 5.588238 * uJit.y, vec2(0.06711056, 0.00583715)))) : 0.5;
  for (int j = 0; j < 16; j++) {
    if (j >= uTaps) break;
    float tau = mix(uLabSpan.x, uLabSpan.y, (float(j) + ph) * invN) * g;
    vec3 pj = rotVec(p0, tau);
    if (pj.z > 0.01) {
      vec2 uvj = clamp((uRect.xy + pj.xy * uRect.z) / uCssSize, vec2(0.0), vec2(1.0));
      acc += sampleLin(uvj);
      wSum += 1.0;
    }
  }
  o = wSum > 0.0 ? encodeOut(acc / wSum) : encodeOut(sampleLin(uv0));
}`;

// tapPhase (the shaders above name it): where, in each stretch of its way, a pixel of the one-pass blur takes its
// moment, a fraction 0..1 for the pixel at (x, y) of the frame (gl_FragCoord: pixel centres, so halves) on the given
// turn (0..63). The shaders work it out as interleaved gradient noise, fract(52.9829189 * fract(0.06711056 * px +
// 0.00583715 * py)) with px = x + 5.588238 * turn and py = y + 5.588238 * turn: a turn shifts the pattern by 5.588238
// px each way. Any three-by-three pixels have nine values spread over the whole stretch, which is what turns a comb of
// copies into an even smear. (Its JavaScript twin, for tests that were never written, went on Sun 13 Dec 2026, lm-03.)

/**
 * Shared 2-pass WebGL2 flow-blur post-processor attached to an existing WebGL2 context.
 * Supports:
 *   - FBO-rendered hyperbolic scenes (pattern-gl.js, chain-gl.js): beginSharp() -> draw scene -> applyBlur()
 *   - 2D canvas scenes (2222 Weave, wallpapers, friezes, hyperbolic 2D prints, sphere): uploadCanvas() -> applyBlur()
 */
export function createFlowBlurPass(gl) {
  let hypP = null, planeP = null, sphereP = null;
  let vao = null;
  const slots = []; // Pre-allocated FBO tiers: { sharpFbo, sharpTex, tmpFbo, tmpTex, w, h }
  let activeSlot = null;
  const uploadSlots = []; // Pre-allocated 2D upload texture slots: { sharpFbo, sharpTex, tmpFbo, tmpTex, w, h }
  let srgbFboCap = null;
  let srcFlipped = false;
  let ok = false;

  function canRenderSrgbFbo() {
    if (srgbFboCap !== null) return srgbFboCap;
    const fbo = gl.createFramebuffer();
    const tex = makeTex(2, 2, true);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    srgbFboCap = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.deleteFramebuffer(fbo);
    gl.deleteTexture(tex);
    return srgbFboCap;
  }

  function makeTex(w, h, srgb = false) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, srgb ? gl.SRGB8_ALPHA8 : gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    return tex;
  }

  function ensureSlot(arr, idx, w, h, sharpSrgb = false) {
    const rw = Math.max(2, w | 0);
    const rh = Math.max(2, h | 0);
    const wantSharpSrgb = !!sharpSrgb;
    let slot = arr[idx];
    if (!slot) {
      slot = {
        sharpFbo: gl.createFramebuffer(),
        tmpFbo: gl.createFramebuffer(),
        sharpTex: null,
        tmpTex: null,
        sharpSrgb: false,
        tmpSrgb: false,
        w: 0,
        h: 0,
      };
      arr[idx] = slot;
    }
    if (slot.sharpTex && slot.tmpTex && slot.w === rw && slot.h === rh && slot.sharpSrgb === wantSharpSrgb) return slot;
    if (slot.sharpTex) gl.deleteTexture(slot.sharpTex);
    if (slot.tmpTex) gl.deleteTexture(slot.tmpTex);
    slot.w = rw;
    slot.h = rh;
    slot.sharpSrgb = wantSharpSrgb;
    slot.sharpTex = makeTex(rw, rh, wantSharpSrgb);
    if (!wantSharpSrgb) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, slot.sharpFbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, slot.sharpTex, 0);
    }
    const useTmpSrgb = canRenderSrgbFbo();
    slot.tmpTex = makeTex(rw, rh, useTmpSrgb);
    gl.bindFramebuffer(gl.FRAMEBUFFER, slot.tmpFbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, slot.tmpTex, 0);
    slot.tmpSrgb = useTmpSrgb;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return slot;
  }

  function ensureTargets(w, h) {
    activeSlot = ensureSlot(slots, 0, w, h, false);
    return activeSlot;
  }

  function init() {
    // Let the driver link all three shutters before the first status read.
    [hypP, planeP, sphereP] = compileProgramBatch(gl, [
      [FLOW_VS, FLOW_HYP_FS, { label: 'flow-hyp' }],
      [FLOW_VS, FLOW_PLANE_FS, { label: 'flow-plane' }],
      [FLOW_VS, FLOW_SPHERE_FS, { label: 'flow-sphere' }],
    ]);
    vao = gl.createVertexArray();
    slots.length = 0;
    uploadSlots.length = 0;
    activeSlot = null;
    srgbFboCap = null;
    srcFlipped = false;
    // Warm up Metal/ANGLE PSOs at init so first 2222/332 drag never stalls compiling shaders
    const s0 = ensureTargets(2, 2);
    const warmMotion = { X: { k: 0, br: 0, bi: 0, wx: 0, wy: 0, wz: 0 }, gate: 0, frameT: 1 / 60, lattice: null };
    for (const [knd, progObj] of [['H', hypP], ['E', planeP], ['S', sphereP]]) {
      runSinglePass(progObj, s0.sharpTex, s0.tmpFbo, 2, 2, {
        kind: knd, gW: 2, gH: 2, cxL: 1, cyL: 1, scalePx: 1, motion: warmMotion, tau0: 0, tau1: 0, taps: 4, srcFlipY: 0,
        srcLinear: s0.sharpSrgb ? 1 : 0, dstLinear: s0.tmpSrgb ? 1 : 0,
      });
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindVertexArray(null);
    ok = true;
  }

  try {
    init();
  } catch {
    ok = false;
    return null;
  }

  // (the one-pass blur's turn: it goes on by one with every such pass, so that the grain is another one each frame)
  let jitTurn = 0;
  function runSinglePass(progObj, srcTex, dstFbo, dstW, dstH, { kind, gW, gH, cxL, cyL, scalePx, motion, tau0, tau1, taps, srcFlipY = 0, srcLinear = 0, dstLinear = 0, jit = false }) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, dstFbo);
    gl.viewport(0, 0, dstW, dstH);
    gl.disable(gl.SCISSOR_TEST);
    gl.disable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.useProgram(progObj.prog);
    gl.bindVertexArray(vao);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, srcTex);
    const u = progObj.u;
    gl.uniform1i(u.uSrc, 0);
    if (u.uSrcFlipY !== undefined && u.uSrcFlipY !== null) gl.uniform1f(u.uSrcFlipY, srcFlipY ? 1.0 : 0.0);
    if (u.uSrcLinear !== undefined && u.uSrcLinear !== null) gl.uniform1f(u.uSrcLinear, srcLinear ? 1.0 : 0.0);
    if (u.uDstLinear !== undefined && u.uDstLinear !== null) gl.uniform1f(u.uDstLinear, dstLinear ? 1.0 : 0.0);
    const lat = motion.lattice;
    const latMode = kind === 'E' && lat ? (lat.mode || 0) : 0;
    gl.uniform4f(u.uRect, cxL, gH - cyL, scalePx, latMode);
    gl.uniform2f(u.uCssSize, gW, gH);
    gl.uniform2f(u.uDstInv, 1 / dstW, 1 / dstH);
    if (kind === 'S') {
      const w = motion.X;
      const spd = Math.hypot(w.wx, w.wy, w.wz);
      gl.uniform4f(u.uLabGen, w.wx, w.wy, w.wz, spd);
    } else if (kind === 'E') {
      const X = motion.X;
      gl.uniform4f(u.uLabGen, X.k || 0, X.br || 0, X.bi || 0, 0);
      if (lat && latMode > 0) {
        gl.uniform4f(u.uLatE, lat.e1[0], lat.e1[1], lat.e2 ? lat.e2[0] : 0, lat.e2 ? lat.e2[1] : 0);
        gl.uniform4f(u.uLatInv, lat.inv ? lat.inv[0] : 0, lat.inv ? lat.inv[1] : 0, lat.inv ? lat.inv[2] : 0, lat.inv ? lat.inv[3] : 0);
      } else {
        gl.uniform4f(u.uLatE, 0, 0, 0, 0);
        gl.uniform4f(u.uLatInv, 0, 0, 0, 0);
      }
    } else {
      const X = motion.X;
      gl.uniform4f(u.uLabGen, X.k || 0, X.br || 0, X.bi || 0, genDelta(X));
    }
    gl.uniform2f(u.uLabSpan, tau0, tau1);
    const gate = motion.gate > 0 ? motion.gate : 0;
    gl.uniform4f(u.uLabGate, gate, gate > 0 ? 2 * gate : 0, motion.frameT || (1 / 60), scalePx);
    gl.uniform1i(u.uTaps, taps);
    if (u.uJit) { if (jit) jitTurn = (jitTurn + 1) & 63; gl.uniform2f(u.uJit, jit ? 1 : 0, jit ? jitTurn : 0); }
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  return {
    isReady: () => ok,
    prepareTargets(w, h) {
      if (ok && w >= 2 && h >= 2) ensureTargets(w, h);
    },
    prepareTiers(baseW, baseH, scales = [1.0, 0.75, 0.55], maxSide = 800) {
      if (!ok || baseW < 2 || baseH < 2) return null;
      const cap = maxSide > 0 ? Math.min(1, maxSide / Math.max(1, baseW, baseH)) : 1;
      const out = [];
      for (let i = 0; i < scales.length; i++) {
        const tw = Math.max(2, Math.round(baseW * cap * scales[i]));
        const th = Math.max(2, Math.round(baseH * cap * scales[i]));
        const s = ensureSlot(slots, i, tw, th, false);
        out.push({ w: s.w, h: s.h });
      }
      return out;
    },
    prepareUploadTiers(baseW, baseH, scales = [1.0, 0.78, 0.60]) {
      if (!ok || baseW < 2 || baseH < 2) return null;
      for (let i = 0; i < scales.length; i++) {
        ensureSlot(uploadSlots, i, Math.round(baseW * scales[i]), Math.round(baseH * scales[i]), true);
      }
      return true;
    },
    prepareUploadSizes(sizes) {
      if (!ok || !Array.isArray(sizes) || !sizes.length) return null;
      let idx = 0;
      for (let i = 0; i < sizes.length; i++) {
        const pair = sizes[i];
        if (!pair) continue;
        const w = Math.round(pair[0]);
        const h = Math.round(pair[1]);
        if (w >= 2 && h >= 2) {
          ensureSlot(uploadSlots, idx++, w, h, true);
        }
      }
      return idx > 0;
    },
    beginSharpTier(tierIdx = 0) {
      if (!ok || !slots[tierIdx]) return null;
      const s = slots[tierIdx];
      activeSlot = s;
      srcFlipped = false;
      gl.bindFramebuffer(gl.FRAMEBUFFER, s.sharpFbo);
      gl.viewport(0, 0, s.w, s.h);
      gl.disable(gl.SCISSOR_TEST);
      gl.disable(gl.BLEND);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      return { w: s.w, h: s.h };
    },
    beginSharp(w, h) {
      if (!ok) return false;
      const s = ensureTargets(w, h);
      srcFlipped = false;
      gl.bindFramebuffer(gl.FRAMEBUFFER, s.sharpFbo);
      gl.viewport(0, 0, s.w, s.h);
      gl.disable(gl.SCISSOR_TEST);
      gl.disable(gl.BLEND);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      return true;
    },
    uploadCanvas(sourceCanvas) {
      if (!ok || !sourceCanvas || !sourceCanvas.width || !sourceCanvas.height) return false;
      const sw = Math.max(2, sourceCanvas.width | 0);
      const sh = Math.max(2, sourceCanvas.height | 0);
      let s = uploadSlots.find((x) => x && x.w === sw && x.h === sh);
      if (!s) {
        const idx = uploadSlots.length < 4 ? uploadSlots.length : 0;
        s = ensureSlot(uploadSlots, idx, sw, sh, true);
      }
      activeSlot = s;
      srcFlipped = true;
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, s.sharpTex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, sourceCanvas);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      return true;
    },
    /**
     * Run the exact flow blur (2-pass 12x12, or 1-pass 8-tap directional when motion.passes === 1)
     * from sharpTex -> (tmpFbo ->) default framebuffer (dstW x dstH).
     */
    applyBlur({ kind = 'H', gW, gH, cxL, cyL, scalePx, dstW, dstH, motion }) {
      const s = activeSlot || slots[0];
      if (!ok || !s || !s.sharpTex || !s.tmpTex || !motion || !(motion.open > 0)) return false;
      const progObj = kind === 'E' ? planeP : kind === 'S' ? sphereP : hypP;
      const frameT = motion.frameT || (1 / 60);
      const open = motion.open;
      const srcLinear = s.sharpSrgb ? 1 : 0;
      if (motion.passes === 1) {
        const taps = Math.max(4, Math.min(12, motion.taps || 8));
        runSinglePass(progObj, s.sharpTex, null, dstW, dstH, {
          kind, gW, gH, cxL, cyL, scalePx, motion, tau0: 0, tau1: open, taps, srcFlipY: srcFlipped ? 1 : 0, srcLinear, dstLinear: 0, jit: motion.jitter !== false,
        });
        gl.bindVertexArray(null);
        return { passes: 1, taps, jitter: motion.jitter !== false };
      }
      const taps = Math.max(4, Math.min(16, motion.taps || (open > 1.5 * frameT ? 12 : 8)));
      const half = open / (2 * taps);
      // Pass 1: coarse comb over [0, open] at sharpTex resolution (s.w x s.h)
      runSinglePass(progObj, s.sharpTex, s.tmpFbo, s.w, s.h, {
        kind, gW, gH, cxL, cyL, scalePx, motion, tau0: 0, tau1: open, taps, srcFlipY: srcFlipped ? 1 : 0, srcLinear, dstLinear: s.tmpSrgb ? 1 : 0,
      });
      // Pass 2: fill each comb interval [-half, +half] directly into the screen framebuffer (dstW x dstH)
      runSinglePass(progObj, s.tmpTex, null, dstW, dstH, {
        kind, gW, gH, cxL, cyL, scalePx, motion, tau0: -half, tau1: half, taps, srcFlipY: 0, srcLinear: s.tmpSrgb ? 1 : 0, dstLinear: 0,
      });
      gl.bindVertexArray(null);
      return { passes: 2, taps };
    },
  };
}
