// fluid-shaders-sparks.js — The shaders of the sparks and the specks (fluid-sparks-gl.js): a particle to a texel of a small state
// texture, carried by the flow (SPARK_UPDATE_FS), drawn as a round point of light on both sides of a wall that it stands by
// (SPARK_DRAW_VS, SPARK_DRAW_FS), and laid over the ink (SPARK_LIT_FS).

import {
  GLSL_HDR, WALL_UBO_GLSL, HYP_MINKOWSKI_GLSL, COLOR_TWIST_GLSL, FOLD_DYE_GLSL, E_SYM_MATS_GLSL, worstWallGLSL, overWallXYGLSL,
} from './fluid-shaders-common.js';
import { SHEETS_GLSL } from './fluid-sheets.js';

// (how many texels the state has; the last four emitters are the brushes'; and how many of the texels are specks)
export const SPARK_N = 512;
export const SPARK_EMITTERS = 40;
export const SPECK_N = 48;
/** Of a spark's last number, how much stands for the number of the colours that it has (color-sym.js, inkCode): its emitter's own turned by the walls that it has gone over. Below it are its emitter, eight to each, and its heading. */
const SPARK_INK = 1024;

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
` + WALL_UBO_GLSL + HYP_MINKOWSKI_GLSL + worstWallGLSL('worstWallSpark') + overWallXYGLSL('overWallSpark') + COLOR_TWIST_GLSL + FOLD_DYE_GLSL + `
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
    vec2 to = uv + (uDt / (2.0 * uDomHalf * lC)) * vel, at = inSquareOf(uv, to);
    if (at.x < 0.003 || at.x > 0.997 || at.y < 0.003 || at.y > 0.997) return false;
    vec2 z = uvToZ(to, uDomCenter, uDomHalf);
    if (dot(z, z) > rimLim) return false;
    uv = to;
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
      uv = onSheet(0.02 + 0.96 * h, uSheets == 0 ? 0 : int(k) % uSheets);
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
      ivec3 on = ivec3(0, 0, sheetAt(uv));
      for (int step = 0; step < 48; step++) {
        int best = worstWallSpark(q);
        if (best < 0) break;
        q = overWallSpark(q, best);
        if (uSheets != 0) on = crossInk(on, int(uWallInv0[best].w + 0.5));
      }
      vec2 u2 = atOf(toDisc(q), uDomCenter, uDomHalf);
      if (u2.x > 0.0 && u2.x < 1.0 && u2.y > 0.0 && u2.y < 1.0) back = onSheet(u2, on.z);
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
  // (the last number has the heading, from 0 to 8 the emitter, and from 1024 on in whose colours it is, where walls turn the inks: SPARK_INK)
  float ink = floor(s.w / ${SPARK_INK}.0);
  float ef = floor(s.w / 8.0) - ${SPARK_INK / 8}.0 * ink;
  float th = s.w - 8.0 * floor(s.w / 8.0);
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
    // (and its colour is told anew where the walls turn the inks: on the screen it is over the wall in the colour that it came in, as the ink is that it swims in. ∗238c's walls are mirrors, where one that goes over
    // and its image that comes the other way are the same picture as two that turn back)
    if (uColorSym > 1) ink = float(inkCode(crossInk(inkBack(inkOfCode(foldCode(f))), int(ink + 0.5))));
    if (kicking) {
      if (dot(g.zw, g.zw) >= 0.25) {
        float ph = atan(g.w, g.z);
        th = mod(g.x < 0.0 ? ph - th : th + ph, 6.283185307179586);
      } else {
        ef += 64.0;
      }
    }
  }
  o = vec4(uv, age, ${SPARK_INK}.0 * ink + 8.0 * ef + th);
}`;

// A particle as a square on the piece's picture: its size, its colour and how bright it is at its age. Its light is seen on
// both sides of a wall that it stands by, and what lies over the wall is the piece again. So it is drawn once more where its
// image over the wall stands. (Until Sat 26 Dec 2026 it was drawn where it stood alone. A star that came by a wall was cut
// along it, with the stairs of the pixels for a side, and there is one by some wall at nearly every moment. His note of Sun
// 20 Dec 2026, 12:03, of 3333 at 2.2 times: "while zoomed in, and there's still... some things look pixelated".)
//   The squares of a draw: \`uMany\` particles from the place \`uFirst\` of the row on, once for each of their images (imageAt).
export const SPARK_DRAW_VS = GLSL_HDR + WALL_UBO_GLSL + `
uniform sampler2D uState;
uniform int uMode;
uniform int uRes;
uniform int uFirst;
uniform int uMany;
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
` + E_SYM_MATS_GLSL + COLOR_TWIST_GLSL + `
out vec4 vCol;
out vec2 vAt;
out float vInvRho;
out float vWhole;
flat out int vOn;                        // (the sheet it is on: fluid-sheets.js)
` + HYP_MINKOWSKI_GLSL + overWallXYGLSL('overWallSpark') + `
// The image i of a particle of the radius rho at uv, and its colour there; false where nothing of it reaches the piece. On
// the hyperbolic plane 0 is the particle and i the image over the wall i - 1. On the plane every symmetry of the cell has four:
// as the image lies in the cell, and once more past the side that it reaches over, the one way, the other way and both.
bool imageAt(int i, float rho, inout vec2 uv, inout vec3 rgb) {
  if (uMode == 0) {
    if (i == 0) return true;
    int by = int(uWallInv0[i - 1].w + 0.5);
    vec3 q = fromDisc(uvToZ(uv, uDomCenter, uDomHalf)), w = uWallW[i - 1].xyz;
    // (how far the particle is from the wall: its sinh)
    if ((q.z * w.z - q.x * w.x - q.y * w.y - q.z) * inversesqrt(2.0 * max(1e-6, w.z - 1.0)) > 1.1 * rho) return false;
    // (it stands where the wall's own way back takes it, and has the colours of that place: a third of the wheel on over the wall is a third back there. And so it is seen from the sheet that is as many on as the wall leads)
    if (uSheets != 0) vOn = crossInk(ivec3(0, 0, vOn), by).z;
    uv = onSheet(atOf(toDisc(overWallSpark(q, i - 1)), uDomCenter, uDomHalf), vOn);
    if (uColorSym != 0) rgb = inkTurned(rgb, inkBack(inkOfCode(uSheets == 0 ? by : inkCode(crossInk(inkHome(), by)))));
    return true;
  }
  int k = i / 4;
  vec4 M = uSymM[k];
  uv = vec2(M.x * uv.x + M.y * uv.y, M.z * uv.x + M.w * uv.y) + uSymT[k];
  uv.x = fract(uv.x);
  if (uFrieze == 0) uv.y = fract(uv.y);
  float reach = rho / uSigma / float(uRes);
  if ((i & 1) != 0) {
    if (min(uv.x, 1.0 - uv.x) > reach) return false;
    uv.x += uv.x < 0.5 ? 1.0 : -1.0;
  }
  if ((i & 2) != 0) {
    if (uFrieze != 0 || min(uv.y, 1.0 - uv.y) > reach) return false;
    uv.y += uv.y < 0.5 ? 1.0 : -1.0;
  }
  return true;
}
// How long a length of the surface is on the piece's picture at uv.
float lengthAt(vec2 uv) {
  if (uMode != 0) return 1.0;
  vec2 z = uvToZ(uv, uDomCenter, uDomHalf);
  return 0.5 * max(0.2, 1.0 - dot(z, z));
}
void emitParticle(float rho, vec2 uv, vec4 col) {
  vec3 rgb = col.rgb;
  vOn = uMode == 0 ? sheetAt(uv) : 0;
  // (no smaller than the texels can show, and by that size it is asked whether it reaches over a wall)
  rho = max(rho, 0.75 * uSigma / lengthAt(uv));
  if (!imageAt(gl_VertexID / (6 * max(1, uMany)), rho, uv, rgb)) return;
  rho = max(rho * lengthAt(uv), 0.75 * uSigma);
  int c = gl_VertexID % 6;
  // (the square's corner, in texels from its middle)
  vAt = (vec2(c == 1 || c == 2 || c == 4 ? 1.0 : 0.0, c == 2 || c == 4 || c == 5 ? 1.0 : 0.0) - 0.5) * max(1.0, 2.0 * rho / uSigma);
  vInvRho = 1.0 / rho;
  gl_Position = vec4((uv + vAt / float(uRes)) * 2.0 - 1.0, 0.0, 1.0);
  vCol = vec4(rgb, col.a);
}
void main() {
  gl_Position = vec4(2.0, 2.0, 0.0, 1.0);
  vCol = vec4(0.0); vAt = vec2(0.0); vInvRho = 1.0; vOn = 0;
  int at = uFirst + gl_VertexID / 6 % max(1, uMany);
  // (the sparks' part of the row is a ring)
  if (uFirst < uSpeckFrom) at %= uSpeckFrom;
  vec4 s = texelFetch(uState, ivec2(at, 0), 0);
  if (at >= uSpeckFrom) {
    float k = float(at - uSpeckFrom);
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
    emitParticle(uSpeckRad * uScale * (0.8 + 0.4 * r3k), s.xy, vec4(uSpeckTint.rgb, 1.0) * (b * (uSpeckHalo > 0.5 ? uGain * glint : mix(uSpeckTint.a, 1.0, glint))));
    return;
  }
  float slot = float(at), life = uLife * (0.55 + 0.9 * fract(slot * 0.6180339887));
  vWhole = 0.3;
  if (s.z >= life) return;
  int e = int(mod(floor(s.w / 8.0), 64.0) + 0.5);
  bool brush = e >= ${SPARK_EMITTERS - 4};
  if (brush && mod(slot, 3.0) > 0.5) return;
  float a = s.z / life, r3 = fract(slot * 0.5698402910);
  float b = smoothstep(0.0, 0.04, a) * pow(1.0 - a, 1.25) * (0.78 + 0.22 * sin(31.0 * s.z + 40.0 * r3));
  float tone = (brush ? 0.38 : 0.55) * uGain * b;
  vec3 rgb = uColorSym > 1 ? inkTwist(uTint[e].rgb, int(s.w / ${SPARK_INK}.0)) : uTint[e].rgb;
  emitParticle(uRad[e] * uScale * (brush ? 0.78 : 1.0) * (0.75 + 0.6 * r3), s.xy, vec4(rgb, 1.0) * tone);
}`;

// The point itself, round on the surface, with a soft side.
export const SPARK_DRAW_FS = GLSL_HDR + `
uniform vec4 uTexel;
uniform int uRes;
in vec4 vCol;
in vec2 vAt;
in float vInvRho;
in float vWhole;
flat in int vOn;
out vec4 o;` + SHEETS_GLSL + `
void main() {
  if (uSheets != 0 && sheetAt(gl_FragCoord.xy / float(uRes)) != vOn) discard;
  vec2 d = vec2(uTexel.x * vAt.x + uTexel.z * vAt.y, uTexel.y * vAt.x + uTexel.w * vAt.y);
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

/**
 * The particles' light at the place uv of the piece, as much of it as the quality shows (`gain`, a uniform), for a zoom's window, whose own ink has none of it. `fn` reads the piece's layer of
 * it (the sampler `tex`; fluid-sparks-gl.js, ink) softly, by a cubic B-spline in four reads: a texel of the layer is many pixels wide there, and a plain reading shows its corners. `held`: a place that
 * is read, kept on the picture where the piece ends at the picture's side.
 */
export const starsAtGLSL = (fn, tex, gain, held = (at) => at) => `vec4 ${fn}(vec2 uv) {
  vec2 sz = vec2(textureSize(${tex}, 0));
  if (sz.x < 4.0 || sz.y < 4.0) return vec4(0.0);
  vec2 p = uv * sz - 0.5;
  vec2 i = floor(p);
  vec2 f = p - i;
  vec2 f2 = f * f, f3 = f2 * f;
  vec2 w0 = (1.0 - 3.0 * f + 3.0 * f2 - f3) * (1.0 / 6.0);
  vec2 w1 = (4.0 - 6.0 * f2 + 3.0 * f3) * (1.0 / 6.0);
  vec2 w2 = (1.0 + 3.0 * f + 3.0 * f2 - 3.0 * f3) * (1.0 / 6.0);
  vec2 w3 = f3 * (1.0 / 6.0);
  vec2 g0 = w0 + w1, g1 = w2 + w3;
  vec2 h0 = ${held('(i - 0.5 + w1 / max(vec2(1e-5), g0)) / sz')};
  vec2 h1 = ${held('(i + 1.5 + w3 / max(vec2(1e-5), g1)) / sz')};
  vec4 c = g0.y * (g0.x * textureLod(${tex}, vec2(h0.x, h0.y), 0.0)
                 + g1.x * textureLod(${tex}, vec2(h1.x, h0.y), 0.0))
         + g1.y * (g0.x * textureLod(${tex}, vec2(h0.x, h1.y), 0.0)
                 + g1.x * textureLod(${tex}, vec2(h1.x, h1.y), 0.0));
  return clamp(c, vec4(0.0), vec4(1.0)) * ${gain};
}`;

/** The sparks' shaders (kept apart from FLUID_SHADERS, whose count the tests of the fluid's own passes hold). */
export const SPARK_SHADERS = Object.freeze({ SPARK_UPDATE_FS, SPARK_DRAW_VS, SPARK_DRAW_FS, SPARK_FADE_FS, SPARK_LIT_FS });
