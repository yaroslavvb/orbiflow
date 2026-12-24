// fluid-shaders-sparks.js — The shaders of the sparks and the specks (fluid-sparks-gl.js): a particle to a texel of a small state
// texture, carried by the flow (SPARK_UPDATE_FS), drawn as a round point of light (SPARK_DRAW_VS, SPARK_DRAW_FS), and laid
// over the ink (SPARK_LIT_FS).

import {
  GLSL_HDR, WALL_UBO_GLSL, HYP_MINKOWSKI_GLSL, COLOR_TWIST_GLSL, FOLD_DYE_GLSL, worstWallGLSL, overWallXYGLSL,
} from './fluid-shaders-common.js';

// (how many texels the state has; the last four emitters are the brushes'; and how many of the texels are specks)
export const SPARK_N = 512;
export const SPARK_EMITTERS = 40;
export const SPECK_N = 48;

// A step of every particle: a spark goes with the flow and its own kick until its life is over; a speck is laid again at
// another place when its is.
export const SPARK_UPDATE_FS = GLSL_HDR + `
uniform sampler2D uState;
uniform sampler2D uVelocity;
uniform sampler2D uFoldDye;
uniform sampler2D uFoldSim;
uniform int uMode;
uniform int uFrieze;
uniform int uRes;
uniform vec2 uDomCenter;
uniform vec2 uDomHalf;
uniform vec4 uInv;
uniform float uDt;
uniform float uLife;
uniform float uKickTau;
uniform vec3 uRosette;
uniform float uKick[${SPARK_EMITTERS}];
uniform int uSpeckFrom;
uniform float uSpecks;
uniform float uSpeckLife;
uniform float uSeed;
uniform int uWallCount;
uniform int uHasFunnel;
out vec4 o;
` + WALL_UBO_GLSL + HYP_MINKOWSKI_GLSL + worstWallGLSL('worstWallSpark') + overWallXYGLSL('overWallSpark') + FOLD_DYE_GLSL + `
// Evenly spaced quasi-random seed placement in [0, 1]^2 (Roberts R2 low-discrepancy sequence).
vec2 speckSeat(float k, float g) {
  float n = k + 1.0 + ${SPECK_N}.0 * g;
  return fract(vec2(0.7548776662, 0.5698402910) * n + vec2(uSeed, 0.37 + uSeed));
}
bool advectSparkUv(inout vec2 uv, vec2 vel, float rimLim) {
  if (uMode == 1) {
    uv += uDt * vec2(uInv.x * vel.x + uInv.y * vel.y, uInv.z * vel.x + uInv.w * vel.y);
    if (uRosette.x > 0.0 && length(uv - 0.5) >= uRosette.x) return false;
    uv.x = fract(uv.x);
    if (uFrieze == 0) uv.y = fract(uv.y);
    else if (uv.y < 0.04 || uv.y > 0.96) return false;
  } else {
    float lC = lamH(uv, uDomCenter, uDomHalf);
    uv += (uDt / (2.0 * uDomHalf * lC)) * vel;
    vec2 z = uvToZ(uv, uDomCenter, uDomHalf);
    if (uv.x < 0.003 || uv.x > 0.997 || uv.y < 0.003 || uv.y > 0.997 || dot(z, z) > rimLim) return false;
  }
  return true;
}
void speck(float k, vec4 s) {
  if (k >= uSpecks) { o = vec4(0.0, 0.0, 1.0e6, 0.0); return; }
  float life = uSpeckLife * (0.7 + 0.6 * fract(k * 0.6180339887));
  bool fresh = s.z >= 1.0e5;
  float age = fresh ? 0.0 : s.z + uDt;
  float g = fresh ? 0.0 : s.w;
  vec2 uv = s.xy;
  bool lay = fresh || age >= life;
  if (!lay && age > 0.0 && !advectSparkUv(uv, texture(uVelocity, uv).xy, uHasFunnel == 1 ? 0.90 : 0.985)) {
    lay = true;
  }
  if (lay) {
    // (the first time it waits a moment of its own, so that they do not all come at once; after that it is laid
    // at once, and comes up softly)
    g = fresh ? 0.0 : mod(g + 1.0, 61.0);
    age = fresh ? -0.2 - 2.8 * fract(k * 0.7548776662 + uSeed) : 0.0;
    vec2 h = speckSeat(k, g);
    bool bad = false;
    if (uMode == 1) {
      uv = h;
      if (uFrieze != 0) uv.y = 0.12 + 0.76 * h.y;
      if (uRosette.x > 0.0 && length(uv - 0.5) >= uRosette.y) bad = true;
    } else {
      uv = 0.02 + 0.96 * h;
      vec2 z = uvToZ(uv, uDomCenter, uDomHalf);
      if (dot(z, z) > (uHasFunnel == 1 ? 0.84 : 0.9)) bad = true;
      else if (uHasFunnel != 0 && length(texture(uVelocity, uv).xy) < 0.04) bad = true;
    }
    // (no ground for it there: in the next step it tries the next of its places)
    if (bad) { o = vec4(0.5, 0.5, life + 1.0, g); return; }
  }
  // (beside the piece of the surface the ink is kept on: it is at the place there that is the same)
  ivec2 tj = clamp(ivec2(floor(uv * float(uRes))), ivec2(0), ivec2(uRes - 1));
  vec4 f = foldDye(texelFetch(uFoldDye, tj, 0));
  if (f.z <= 0.5) {
    // (its cell of the grid lies off the piece the ink is kept on. The table has where the cell's middle belongs,
    // which is up to a cell from where the speck does: on the hyperbolic plane the place itself is brought onto
    // the piece by the walls, so that a speck by the edge keeps its place to the hair when a slider moves the edge)
    vec2 back = f.xy;
    if (uMode == 0 && uWallCount > 0) {
      vec3 q = fromDisc(uvToZ(uv, uDomCenter, uDomHalf));
      for (int step = 0; step < 48; step++) {
        int best = worstWallSpark(q);
        if (best < 0) break;
        q = overWallSpark(q, best);
      }
      vec2 u2 = (toDisc(q) - uDomCenter) / (2.0 * uDomHalf) + 0.5;
      if (u2.x > 0.0 && u2.x < 1.0 && u2.y > 0.0 && u2.y < 1.0) back = u2;
    }
    uv = back;
  }
  o = vec4(uv, age, g);
}
void main() {
  ivec2 ij = ivec2(gl_FragCoord.xy);
  vec4 s = texelFetch(uState, ij, 0);
  if (ij.x >= uSpeckFrom) { speck(float(ij.x - uSpeckFrom), s); return; }
  if (s.z >= 1.0e5) { o = s; return; }
  float slot = float(ij.x);
  float life = uLife * (0.55 + 0.9 * fract(slot * 0.6180339887));
  float age = s.z + uDt;
  if (age >= life) { o = vec4(s.xy, 1.0e6, s.w); return; }
  float ef = floor(s.w / 8.0);
  float th = s.w - 8.0 * ef;
  vec2 uv = s.xy;
  vec2 vel = texture(uVelocity, uv).xy;
  bool kicking = ef < 63.5;
  if (kicking) {
    float m = uKick[int(ef + 0.5)] * (0.35 + 0.95 * fract(slot * 0.7548776662)) * exp(-s.z / uKickTau);
    vel += m * vec2(cos(th), sin(th));
  }
  if (!advectSparkUv(uv, vel, 0.985)) { o = vec4(s.xy, 1.0e6, s.w); return; }
  ivec2 tj = clamp(ivec2(floor(uv * float(uRes))), ivec2(0), ivec2(uRes - 1));
  vec4 f = foldDye(texelFetch(uFoldDye, tj, 0));
  if (f.z <= 0.5) {
    // it has left the piece of the surface the ink is kept on: it goes on from the place there that is the same,
    // and what is left of its push is turned as the surface is (the table of the flow's images says how)
    vec4 g = texture(uFoldSim, uv);
    uv = f.xy;
    if (kicking) {
      if (dot(g.zw, g.zw) >= 0.25) {
        float ph = atan(g.w, g.z);
        th = mod(g.x < 0.0 ? ph - th : th + ph, 6.283185307179586);
      } else {
        ef += 64.0;
      }
    }
  }
  o = vec4(uv, age, 8.0 * ef + th);
}`;

// A particle as a point on the piece's picture: its size, its colour and how bright it is at its age.
export const SPARK_DRAW_VS = GLSL_HDR + `
uniform sampler2D uState;
uniform int uMode;
uniform vec2 uDomCenter;
uniform vec2 uDomHalf;
uniform float uLife;
uniform float uScale;
uniform float uSigma;
uniform float uGain;
uniform vec4 uTint[${SPARK_EMITTERS}];
uniform float uRad[${SPARK_EMITTERS}];
uniform int uSpeckFrom;
uniform float uSpecks;
uniform float uSpeckLife;
uniform vec4 uSpeckTint;
uniform float uSpeckRad;
uniform float uSpeckHalo;
uniform float uTime;
uniform vec3 uRosette;
uniform int uFrieze;
out vec4 vCol;
out float vSize;
out float vInvRho;
out float vWhole;
` + HYP_MINKOWSKI_GLSL + `
void emitParticle(float rho, vec2 xy, vec2 z, vec4 col) {
  if (uMode == 0) rho *= 0.5 * max(0.2, 1.0 - dot(z, z));
  rho = max(rho, 0.75 * uSigma);
  vSize = max(1.0, 2.0 * rho / uSigma);
  vInvRho = 1.0 / rho;
  gl_PointSize = vSize;
  gl_Position = vec4(xy * 2.0 - 1.0, 0.0, 1.0);
  vCol = col;
}
void main() {
  gl_Position = vec4(2.0, 2.0, 0.0, 1.0);
  gl_PointSize = 1.0;
  vCol = vec4(0.0); vSize = 1.0; vInvRho = 1.0;
  vec4 s = texelFetch(uState, ivec2(gl_VertexID, 0), 0);
  if (gl_VertexID >= uSpeckFrom) {
    float k = float(gl_VertexID - uSpeckFrom);
    float lifeK = uSpeckLife * (0.7 + 0.6 * fract(k * 0.6180339887));
    float b = clamp(uSpecks - k, 0.0, 1.0) * smoothstep(0.0, 1.2, s.z) * (1.0 - smoothstep(lifeK - 2.0, lifeK, s.z));
    vec2 zk = uMode == 1 ? vec2(0.0) : uvToZ(s.xy, uDomCenter, uDomHalf);
    if (uMode == 1) {
      if (uRosette.x > 0.0) b *= 1.0 - smoothstep(uRosette.y, uRosette.x, length(s.xy - 0.5));
      if (uFrieze != 0) b *= smoothstep(0.04, 0.12, s.y) * (1.0 - smoothstep(0.88, 0.96, s.y));
    } else {
      b *= smoothstep(0.015, 0.08, 1.0 - dot(zk, zk));
    }
    vWhole = uSpeckHalo > 0.5 ? 0.05 : 0.66;
    if (!(b > 0.0)) return;
    float r3k = fract(k * 0.5698402910);
    float glint = pow(0.5 + 0.5 * sin(uTime * (0.8 + 1.6 * r3k) + 6.2831853 * fract(k * 0.7548776662)), 10.0);
    emitParticle(uSpeckRad * uScale * (0.8 + 0.4 * r3k), s.xy, zk, vec4(uSpeckTint.rgb, 1.0) * (b * (uSpeckHalo > 0.5 ? uGain * glint : mix(uSpeckTint.a, 1.0, glint))));
    return;
  }
  float slot = float(gl_VertexID), life = uLife * (0.55 + 0.9 * fract(slot * 0.6180339887));
  vWhole = 0.3;
  if (s.z >= life) return;
  int e = int(mod(floor(s.w / 8.0), 64.0) + 0.5);
  bool brush = e >= ${SPARK_EMITTERS - 4};
  if (brush && mod(slot, 3.0) > 0.5) return;
  float a = s.z / life, r3 = fract(slot * 0.5698402910);
  float b = smoothstep(0.0, 0.04, a) * pow(1.0 - a, 1.25) * (0.78 + 0.22 * sin(31.0 * s.z + 40.0 * r3));
  float tone = (brush ? 0.38 : 0.55) * uGain * b;
  emitParticle(uRad[e] * uScale * (brush ? 0.78 : 1.0) * (0.75 + 0.6 * r3), s.xy, uMode == 0 ? uvToZ(s.xy, uDomCenter, uDomHalf) : vec2(0.0), vec4(uTint[e].rgb, 1.0) * tone);
}`;

// The point itself, round on the surface, with a soft side.
export const SPARK_DRAW_FS = GLSL_HDR + `
uniform vec4 uTexel;
in vec4 vCol;
in float vSize;
in float vInvRho;
in float vWhole;
out vec4 o;
void main() {
  vec2 p = vec2(gl_PointCoord.x - 0.5, 0.5 - gl_PointCoord.y) * vSize;
  vec2 d = vec2(uTexel.x * p.x + uTexel.z * p.y, uTexel.y * p.x + uTexel.w * p.y);
  float w = 1.0 - smoothstep(vWhole, 1.0, length(d) * vInvRho);
  o = vCol * w;
}`;

// Nothing of its own: the pass dims the light of the frame before by the card's blending alone.
export const SPARK_FADE_FS = GLSL_HDR + `
out vec4 o;
void main() { o = vec4(0.0); }`;

// The ink with the particles' light over it, which the display reads in the ink's place.
export const SPARK_LIT_FS = GLSL_HDR + `
uniform sampler2D uDye;
uniform sampler2D uSpark;
uniform sampler2D uFoldDye;
uniform vec3 uRosette;
uniform float uShown;
out vec4 o;` + COLOR_TWIST_GLSL + FOLD_DYE_GLSL + `
void main() {
  ivec2 ij = ivec2(gl_FragCoord.xy);
  vec4 d = texelFetch(uDye, ij, 0);
  vec4 f = foldDye(texelFetch(uFoldDye, ij, 0));
  vec4 s = f.z > 0.5 ? texelFetch(uSpark, ij, 0) : textureLod(uSpark, f.xy, 0.0);
  if (uColorSym != 0 && f.z <= 0.5) s.rgb = inkTwist(s.rgb, foldCode(f));
  if (uRosette.x > 0.0 && length((vec2(ij) + 0.5) / vec2(textureSize(uDye, 0)) - 0.5) >= uRosette.x) s = vec4(0.0);
  s = clamp(s, vec4(0.0), vec4(1.0)) * uShown;
  o = vec4(d.rgb * (1.0 - s.a) + s.rgb, d.a + (1.0 - d.a) * s.a);
}`;

/** The sparks' shaders (kept apart from FLUID_SHADERS, whose count the tests of the fluid's own passes hold). */
export const SPARK_SHADERS = Object.freeze({ SPARK_UPDATE_FS, SPARK_DRAW_VS, SPARK_DRAW_FS, SPARK_FADE_FS, SPARK_LIT_FS });
