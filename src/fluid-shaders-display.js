// fluid-shaders-display.js — GLSL ES 3.00 display, shutter, flow-blur, and spark/speck shaders for fluid-gl.js.

import { SRGB_LINEAR_GLSL } from './vendor/motion/motion-60hz.js';
import { SRGB_GLSL } from './gl-utils.js';
import { DEEP_H_UNIFORMS_GLSL, DEEP_H_FUNCS_GLSL } from './hyp-deep-zoom.js';
import { RADIAL_GLSL } from './radial-chart.js';
import {
  GLSL_HDR, TAP_PHASE_GLSL, RIEMANN_GLSL, fluidGroundGLSL, buildCatmull5TapGLSL, E_SYM_UNIFORMS_GLSL, worstWallGLSL, overWallXYGLSL,
} from './fluid-shaders-common.js';
import {
  MAX_FLUID_WALLS,
  MAX_SPLAT_COPIES,
  MAX_BATCH_COPIES,
  MAX_BATCH_JETS,
  SPARK_EMITTERS,
  SPECK_N,
  QUAD_VS,
  HYP_GLSL,
  WALL_UBO_GLSL,
  COLOR_TWIST_GLSL,
  BAKE_FOLD_LUT_FS,
  REMAP_FS,
  SPLAT_VEL_FS,
  SPLAT_DYE_FS,
  BATCH_SPLAT_VEL_FS,
  BATCH_SPLAT_DYE_FS,
  SYNC_VEL_FS,
  SYNC_DYE_FS,
  CURL_FS,
  VORTICITY_FS,
  DIVERGENCE_FS,
  CLEAR_PRESSURE_FS,
  PRESSURE_FS,
  GRAD_SUB_FS,
  ADVECT_VEL_FS,
  ADVECT_DYE_FS,
  MACCORMACK_DYE_FS,
  SEEP_DYE_FS,
} from './fluid-shaders-sim.js';

// (a copied piece of surface, "Time + Color", has no grids of its own for its cusps: uCuspCount is -1 there, and uCuspDye0
// says how much of the ink is shown at each place of its box: fluid-veil.js)
const CUSP_DISPLAY_UNIFORMS_GLSL = `
uniform int uCuspCount;
uniform mat3 uCuspInv[4];
uniform vec2 uCuspSRange;
uniform vec2 uCuspDyeSize;
uniform sampler2D uCuspDye0;
uniform sampler2D uCuspDye1;
uniform sampler2D uCuspDye2;
uniform sampler2D uCuspDye3;`;

const BEST_CUSP_SEARCH_GLSL = `
    int bestC = -1;
    float bestS = -1e9, bestX = 0.0;
    for (int c = 0; c < 4; c++) {
      if (c >= uCuspCount) break;
      vec3 pl = uCuspInv[c] * q;
      // On the deep side avoid subtracting two nearly equal float32s:
      // (z+y)(z-y) = 1+x² on the unit hyperboloid.
      float den = pl.y < 0.0 ? (1.0 + pl.x * pl.x) / (pl.z - pl.y) : pl.y + pl.z;
      if (den > 1e-6) {
        float y = 1.0 / den, s = log(y);
        if (s > bestS) { bestS = s; bestC = c; bestX = pl.x * y; }
      }
    }`;

export const CUSP_DISPLAY_GLSL = `
vec4 texCuspLod(int idx, vec2 uv, float lod) {
  if (idx == 0) return textureLod(uCuspDye0, uv, lod);
  if (idx == 1) return textureLod(uCuspDye1, uv, lod);
  if (idx == 2) return textureLod(uCuspDye2, uv, lod);
  return textureLod(uCuspDye3, uv, lod);
}
vec4 sampleDyeCrispRectIdx(int idx, vec2 uv, vec2 res) {
  float epsY = 0.5 / max(1.0, res.y);
` + buildCatmull5TapGLSL({
  uvExpr: 'uv',
  resExpr: 'res',
  sample: (c) => `texCuspLod(idx, vec2(fract((${c}).x), clamp((${c}).y, epsY, 1.0 - epsY)), 0.0)`,
}) + `
  return clamp(resCol, vec4(0.0), vec4(1.0));
}
vec4 sampleCuspTexIdx(int idx, vec2 uv, float lod) {
  vec4 mip = (lod > 0.0 || uFilter != 0) ? clamp(texCuspLod(idx, uv, lod), vec4(0.0), vec4(1.0)) : vec4(0.0);
  if (uFilter == 1 || lod >= 0.75) return mip;
  vec4 crisp = sampleDyeCrispRectIdx(idx, uv, uCuspDyeSize);
  return lod <= 0.0 ? crisp : mix(crisp, mip, smoothstep(0.0, 0.75, lod));
}
vec4 sampleCuspDye(int idx, vec2 uv, float s) {
  // In (x, s = log y) the metric is exp(-2s) dx² + ds². Compute
  // the footprint before wrapping x, including across the periodic seam.
  vec2 pos = vec2(gl_FragCoord.x * uInvPxScale.x, uSize.y - gl_FragCoord.y * uInvPxScale.y);
  float dl = hypPixelLength(pos, uChart, uUhp, uCenter, uRpx, uDpr);
  float nx = uCuspDyeSize.x * exp(s) * dl;
  float ny = uCuspDyeSize.y * dl / (uCuspSRange.y - uCuspSRange.x);
  // Avoid mixing distant heights into a thin horizontal period.
  float lod = uUseMip > 0.5 ? log2(clamp(nx, 1.0, 8.0 * max(1.0, ny))) : 0.0;
  return sampleCuspTexIdx(idx, uv, lod);
}
float gCuspWSum = 0.0;
float gCuspWCount = 0.0;
float cuspInkShare() {
  return gCuspWCount > 0.0 ? clamp(gCuspWSum / gCuspWCount, 0.0, 1.0) : 0.0;
}
vec4 veilInkH(vec4 base, vec2 uv) {
  float left = textureLod(uCuspDye0, uv, max(0.0, gTapLod + log2(float(textureSize(uCuspDye0, 0).x) / float(uDyeRes)))).r;
  gCuspWSum += 1.0 - left;
  return base * left;
}
vec4 blendCuspInkH(vec4 base, vec3 q) {
  gCuspWCount += 1.0;
  if (uCuspCount < 0) return veilInkH(base, (q.xy / (1.0 + q.z) - uDomCenter) / (2.0 * uDomHalf) + 0.5);
  if (uCuspCount == 0) return base;` + BEST_CUSP_SEARCH_GLSL + `
  if (bestC < 0 || bestS <= 0.60) return base;
  vec4 cInk = vec4(0.0);
  if (bestS < uCuspSRange.y) {
    float epsY = 0.5 / max(1.0, uCuspDyeSize.y);
    float v = clamp((bestS - uCuspSRange.x) / max(1e-5, uCuspSRange.y - uCuspSRange.x), epsY, 1.0 - epsY);
    cInk = sampleCuspDye(bestC, vec2(fract(bestX), v), bestS) * smoothstep(uCuspSRange.y, uCuspSRange.y - 0.65, bestS);
  }
  float w = smoothstep(0.60, 0.95, bestS);
  gCuspWSum += w;
  return mix(base, cInk, w);
}`;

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
` + WALL_UBO_GLSL + HYP_GLSL + worstWallGLSL('worstWallSpark') + overWallXYGLSL('overWallSpark') + `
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
  vec4 f = texelFetch(uFoldDye, tj, 0);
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
  vec4 f = texelFetch(uFoldDye, tj, 0);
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
` + HYP_GLSL + `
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

export const SPARK_FADE_FS = GLSL_HDR + `
out vec4 o;
void main() { o = vec4(0.0); }`;

export const SPARK_LIT_FS = GLSL_HDR + `
uniform sampler2D uDye;
uniform sampler2D uSpark;
uniform sampler2D uFoldDye;
uniform vec3 uRosette;
uniform float uShown;
out vec4 o;` + COLOR_TWIST_GLSL + `
void main() {
  ivec2 ij = ivec2(gl_FragCoord.xy);
  vec4 d = texelFetch(uDye, ij, 0);
  vec4 f = texelFetch(uFoldDye, ij, 0);
  vec4 s = f.z > 0.5 ? texelFetch(uSpark, ij, 0) : textureLod(uSpark, f.xy, 0.0);
  if (uColorSym != 0 && f.z <= 0.5) s.rgb = inkTwist(s.rgb, foldCode(f));
  if (uRosette.x > 0.0 && length((vec2(ij) + 0.5) / vec2(textureSize(uDye, 0)) - 0.5) >= uRosette.x) s = vec4(0.0);
  s = clamp(s, vec4(0.0), vec4(1.0)) * uShown;
  o = vec4(d.rgb * (1.0 - s.a) + s.rgb, d.a + (1.0 - d.a) * s.a);
}`;

export const DISPLAY_VS = `#version 300 es
precision highp float;
precision highp int;
uniform int uMeshMode;
uniform vec2 uCenter;
uniform float uMeshR;
uniform vec2 uSize;
uniform float uMeshYMax;
void main() {
  if (uMeshMode == 1) {
    // Circumscribed regular 12-gon as 10 wide chord triangles (30 verts, zero hub overdraw)
    int tri = gl_VertexID / 3;
    int s = tri + (gl_VertexID - tri * 3);
    int k = (s & 1) == 0 ? ((12 - (s >> 1)) % 12) : ((s + 1) >> 1);
    float a = float(k) * 0.5235987755982988;
    vec2 p = uCenter + uMeshR * vec2(cos(a), sin(a));
    gl_Position = vec4((p.x / uSize.x) * 2.0 - 1.0, 1.0 - (p.y / uSize.y) * 2.0, 0.0, 1.0);
    return;
  }
  if (uMeshMode == 2) {
    int id = gl_VertexID;
    float px = (id == 1 || id == 2 || id == 5) ? 1.0 : -1.0;
    float nyBot = 1.0 - (uMeshYMax / uSize.y) * 2.0;
    float py = (id == 0 || id == 1 || id == 3) ? 1.0 : nyBot;
    gl_Position = vec4(px, py, 0.0, 1.0);
    return;
  }
  float x = float((gl_VertexID & 1) << 2) - 1.0;
  float y = float((gl_VertexID & 2) << 1) - 1.0;
  gl_Position = vec4(x, y, 0.0, 1.0);
}`;

export const SHADE_FLUID_GLSL = `
uniform float uMsCascade;
// Screen-space magnification factor in [0, 1] from domain UV derivatives:
// 0 at well-sampled regions (e.g. bottom of UHP or normal disc), -> 1 when magnified (top of UHP, Klein o∞, phone *632, or zoomed in).
// Fold-seam jumps produce huge fwidth(uv) so smoothstep automatically yields 0 on seams (zero wall artifacts).
float viewMagFromUv2(vec2 uv, vec2 res) {
  vec2 duv = max(abs(dFdx(uv)), abs(dFdy(uv))) * res;
  float tpp = min(duv.x, duv.y);
  return 1.0 - smoothstep(0.22, 0.95, tpp);
}
float viewMagFromUv(vec2 uv, float res) {
  return viewMagFromUv2(uv, vec2(res));
}
// Physical pixels per base dye texel (0 on fold/wrap seams where UV jumps).
float viewPptFromUv2(vec2 uv, vec2 res) {
  vec2 duv = max(abs(dFdx(uv)), abs(dFdy(uv))) * res;
  if (max(duv.x, duv.y) > 3.5) return 0.0;
  float tpp = min(duv.x, duv.y);
  return 1.0 / max(0.02, tpp);
}
float viewPptFromUv(vec2 uv, float res) {
  return viewPptFromUv2(uv, vec2(res));
}
// Multi-scale Kolmogorov curl-noise detail cascade (adapted from turbulence-multi-scale/src/shaders.js).
// Zero cost at 1x native views (ppt <= 1.35); smoothly reveals orbifold-symmetric fine eddies when zoomed in.
vec2 msHashGrad2(vec2 p, float period) {
  vec2 q = mod(p, period);
  float h = fract(sin(dot(q, vec2(127.1, 311.7))) * 43758.5453123);
  float ang = 6.28318530718 * h;
  return vec2(cos(ang), sin(ang));
}
float msGradNoise(vec2 p, float period) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float a = dot(msHashGrad2(i, period), f);
  float b = dot(msHashGrad2(i + vec2(1.0, 0.0), period), f - vec2(1.0, 0.0));
  float c = dot(msHashGrad2(i + vec2(0.0, 1.0), period), f - vec2(0.0, 1.0));
  float d = dot(msHashGrad2(i + vec2(1.0, 1.0), period), f - vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
vec3 msCurlPsi(vec2 uv, float period, float t) {
  vec2 p1 = uv * period + vec2(0.11 * t, -0.07 * t);
  vec2 uvRot = mat2(0.8, -0.6, 0.6, 0.8) * uv;
  vec2 p2 = uvRot * (period * 2.0) + vec2(-0.17 * t, 0.13 * t);
  float e = 0.08;
  float c0 = msGradNoise(p1, period) + 0.45 * msGradNoise(p2, period * 2.0);
  float cx = msGradNoise(p1 + vec2(e, 0.0), period) + 0.45 * msGradNoise(p2 + vec2(2.0 * e, 0.0), period * 2.0);
  float cy = msGradNoise(p1 + vec2(0.0, e), period) + 0.45 * msGradNoise(p2 + vec2(0.0, 2.0 * e), period * 2.0);
  return vec3((cy - c0) / e, -(cx - c0) / e, c0);
}
vec3 msCascade(vec2 uv, float res, float ppt, float simTime, float activity) {
  float fade = smoothstep(2.2, 3.2, ppt) * activity;
  if (fade <= 0.002) return vec3(0.0);
  float logP = clamp(log2(max(1.0, ppt)) - 0.35, 0.0, 4.0);
  float oct = floor(logP);
  float w = smoothstep(0.0, 1.0, fract(logP));
  float baseFreq = clamp(res * 0.0625, 16.0, 64.0);
  float f0 = baseFreq * exp2(oct);
  float f1 = f0 * 2.0;
  float t0 = simTime * (0.65 * pow(2.0, 0.45 * oct));
  float t1 = simTime * (0.65 * pow(2.0, 0.45 * (oct + 1.0)));
  vec3 cp0 = msCurlPsi(uv, f0, t0);
  vec3 cp1 = msCurlPsi(uv, f1, t1);
  vec2 curl = mix(cp0.xy, 0.55 * cp0.xy + 0.65 * cp1.xy, w);
  float psi = mix(cp0.z, 0.45 * cp0.z + 0.65 * cp1.z, w);
  float cLen = length(curl);
  vec2 dir = cLen > 1e-4 ? (curl / cLen) : vec2(0.0);
  float amp = min(0.75, cLen * 0.24) * fade * (0.95 / max(1.0, res));
  return vec3(dir * amp, psi * fade);
}
uniform int uDyeOnly;
uniform float uOverlay;
vec4 shadeFluidCore(vec4 dye, float dark, float rimCov, float rimSoft, float globeShade, float specMask, float mag, float lod, float nativeGrad) {
  float inkAmt = clamp(dye.a, 0.0, 1.0);
  if (uOverlay > 0.5 && inkAmt <= 1e-4) return vec4(0.0);
  vec3 ground = ${fluidGroundGLSL('dark')};
  vec3 groundShaded = ground * globeShade;
  float relief = max(dot(dye.rgb, vec3(0.299, 0.587, 0.114)), inkAmt * 0.35);
  float dx = dFdx(relief);
  float dy = dFdy(relief);
  vec3 col = groundShaded;
  if (inkAmt > 1e-4) {
    vec3 inkCol = clamp(dye.rgb / inkAmt, 0.0, 1.0);
    float lum = dot(inkCol, vec3(0.299, 0.587, 0.114));
    float lodFade = smoothstep(0.5, 2.5, lod);
    float crowdFade = 1.0 - smoothstep(4.2, 6.2, lod);
    // dFdx/dFdy share slopes across 2x2 fragment quads. On a magnified
    // smooth edge the specular power turns the slope changes into dots.
    // Fade only the screen-space lighting as the dye texels enlarge.
    // Geodesics already suppress this relief at every scale.
    float reliefOn = uDyeOnly != 0 ? 0.0 : 1.0 - smoothstep(0.0, 0.6, mag);
    float rGain = 18.0 * (1.0 + 0.55 * mag) * (1.0 - 0.72 * lodFade) * crowdFade * reliefOn;
    vec3 nrm = normalize(vec3(-dx * rGain, dy * rGain, 1.0));
    float ndl = max(0.0, dot(nrm, vec3(0.38832158, 0.56090895, 0.73349632)));
    float s2 = ndl * ndl;
    float s4 = s2 * s2;
    float s8 = s4 * s4;
    float spec = s8 * s8 * s2 * specMask * (1.0 - 0.85 * lodFade) * crowdFade * reliefOn;
    float edgeSpec = max(0.0, spec - 0.004);
    // Gradient-coupled micro-contrast along fine turbulent filaments (native floor omitted on spherical child composite)
    float gradScale = nativeGrad > 0.0 ? (nativeGrad + (1.0 - nativeGrad) * mag) : mag;
    float gradMag = clamp(length(vec2(dx, dy)) * 14.0, 0.0, 1.0) * gradScale * (1.0 - lodFade) * crowdFade * reliefOn;
    float darkEdge = dark > 1.5
      ? max(smoothstep(0.08, 0.45, lum), 0.40 * smoothstep(0.006, 0.035, length(vec2(dx, dy))))
      : smoothstep(0.08, 0.45, lum);
    if (uOverlay > 0.5) {
      vec3 overInk;
      vec3 specCol;
      if (dark > 0.5) {
        overInk = inkCol * (1.0 + 0.18 * smoothstep(0.15, 0.75, lum) + 0.12 * gradMag);
        specCol = vec3(0.16, 0.20, 0.22) * (dark > 1.5 ? edgeSpec : spec) * (1.0 + 0.35 * mag) * darkEdge * inkAmt;
      } else {
        overInk = pow(inkCol, vec3(1.18)) * (0.90 - 0.05 * gradMag);
        specCol = vec3(0.12) * spec * (1.0 + 0.35 * mag) * smoothstep(0.06, 0.4, inkAmt);
      }
      vec3 litCol = clamp(overInk * inkAmt + specCol, 0.0, 1.0);
      float outA = clamp(max(inkAmt, max(litCol.r, max(litCol.g, litCol.b))) * rimSoft * rimCov, 0.0, 1.0);
      return vec4(litCol * rimSoft * rimCov, outA);
    }
    if (dark > 0.5) {
      vec3 litInk = inkCol * (1.0 + 0.18 * smoothstep(0.15, 0.75, lum) + 0.12 * gradMag);
      col = mix(groundShaded, litInk, inkAmt) + vec3(0.16, 0.20, 0.22) * (dark > 1.5 ? edgeSpec : spec) * (1.0 + 0.35 * mag) * darkEdge * inkAmt;
    } else {
      vec3 jewel = pow(inkCol, vec3(1.18)) * (0.90 - 0.05 * gradMag);
      col = mix(groundShaded, jewel, inkAmt) + vec3(0.12) * spec * (1.0 + 0.35 * mag) * smoothstep(0.06, 0.4, inkAmt);
    }
    col = clamp(col, 0.0, 1.0);
  }
  col = mix(groundShaded, col, rimSoft);
  return vec4(col * rimCov, rimCov);
}
vec4 shadeFluidLod(vec4 dye, float dark, float rimCov, float rimSoft, float globeShade, float specMask, float mag, float lod) {
  return shadeFluidCore(dye, dark, rimCov, rimSoft, globeShade, specMask, mag, lod, 0.45);
}
vec4 shadeFluid(vec4 dye, float dark, float rimCov, float rimSoft, float globeShade, float specMask, float mag) {
  return shadeFluidCore(dye, dark, rimCov, rimSoft, globeShade, specMask, mag, 0.0, 0.45);
}
vec4 shadeFluidMagOnly(vec4 dye, float dark, float rimCov, float rimSoft, float globeShade, float specMask, float mag) {
  return shadeFluidCore(dye, dark, rimCov, rimSoft, globeShade, specMask, mag, 0.0, 0.0);
}
vec4 maybeLinearOut(vec4 col, float dstLin) {
  if (dstLin <= 0.5 || col.a <= 1e-4) return col;
  vec3 c = clamp(col.rgb / col.a, 0.0, 1.0);
  return vec4(mix(pow((c + 0.055) / 1.055, vec3(2.4)), c / 12.92, lessThanEqual(c, vec3(0.04045))) * col.a, col.a);
}`;

// Keep one base filter per sampler. Inlining it separately for magnified
// pixels and for the transition to a mip doubles the costly part of the
// shader on a cold Metal pipeline. Fully minified pixels still skip it.
const dyeMipBody = (base) => `
  gTapLod = useMip > 0.5 ? lod : 0.0;
  if (uHasFunnel != 0 && (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0)) return vec4(0.0);
  bool blendMip = useMip > 0.5 && lod > 0.15;
  vec4 mipCol = vec4(0.0);
  if (blendMip) {
    float topLod = log2(max(2.0, res));
    float epsM = min(0.25, (0.5 * exp2(min(lod, 4.0))) / res);
    mipCol = clamp(textureLod(tex, clamp(uv, vec2(epsM), vec2(1.0 - epsM)), min(lod, topLod - 1.0)), vec4(0.0), vec4(1.0));
    if (lod > topLod - 3.2) {
      vec4 avgCol = sampleDomainInteriorMean(tex, max(2.0, topLod - 2.5));
      mipCol = mix(mipCol, avgCol, smoothstep(topLod - 3.2, topLod - 0.8, lod));
    }
    if (lod >= 0.75 || filt == 1) return mipCol;
  }
  vec4 baseCol = ${base};
  return blendMip ? mix(baseCol, mipCol, smoothstep(0.15, 0.75, lod)) : baseCol;
`;

export const SAMPLE_CLAMPED_GLSL = `
uniform int uHasFunnel;
vec4 sampleDyeClamped(sampler2D tex, vec2 uv, float res, int filt, float mag, float ppt, float simTime) {
  if (uHasFunnel != 0 && (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0)) return vec4(0.0);
  float eps = 0.5 / res;
  vec2 lo = vec2(eps), hi = vec2(1.0 - eps);
  if (filt == 1) return clamp(textureLod(tex, clamp(uv, lo, hi), 0.0), vec4(0.0), vec4(1.0));
` + buildCatmull5TapGLSL({
  uvExpr: 'uv',
  resExpr: 'res',
  prepCoords: `  tc0 = clamp(tc0, lo, hi); tc3 = clamp(tc3, lo, hi); tc12 = clamp(tc12, lo, hi);`,
  sharpExpr: '0.28 * (1.0 - smoothstep(1.6, 2.8, ppt))',
}) + `
  if (mag > 0.01 && uMsCascade > 0.5 && ppt > 2.2) {
    float dyeGrad = length(t4.rgb - t0.rgb) + length(t3.rgb - t1.rgb) + abs(t4.a - t0.a) + abs(t3.a - t1.a);
    float edgeFade = smoothstep(0.0, 0.025, min(min(uv.x, 1.0 - uv.x), min(uv.y, 1.0 - uv.y)));
    float act = smoothstep(0.03, 0.26, dyeGrad) * edgeFade;
    if (act > 0.004) {
      vec3 ms = msCascade(uv, res, ppt, simTime, act);
      if (dot(ms.xy, ms.xy) > 1e-12) {
        vec4 adv = textureLod(tex, clamp(uv + ms.xy, lo, hi), 0.0);
        resCol = mix(resCol, adv, 0.65);
        if (resCol.a > 0.04) resCol.rgb = clamp(resCol.rgb * (1.0 + 0.14 * ms.z), vec3(0.0), vec3(1.0));
      }
    }
  }
  return clamp(resCol, vec4(0.0), vec4(1.0));
}
vec4 sampleDyeClamped(sampler2D tex, vec2 uv, vec2 res, int filt, float mag, float ppt, float simTime) {
  if (uHasFunnel != 0 && (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0)) return vec4(0.0);
  vec2 eps = 0.5 / res;
  vec2 lo = eps, hi = 1.0 - eps;
  if (filt == 1) return clamp(textureLod(tex, clamp(uv, lo, hi), 0.0), vec4(0.0), vec4(1.0));
` + buildCatmull5TapGLSL({
  uvExpr: 'uv',
  resExpr: 'res',
  prepCoords: `  tc0 = clamp(tc0, lo, hi); tc3 = clamp(tc3, lo, hi); tc12 = clamp(tc12, lo, hi);`,
  sharpExpr: '0.28 * (1.0 - smoothstep(1.6, 2.8, ppt))',
}) + `
  if (mag > 0.01 && uMsCascade > 0.5 && ppt > 2.2) {
    float dyeGrad = length(t4.rgb - t0.rgb) + length(t3.rgb - t1.rgb) + abs(t4.a - t0.a) + abs(t3.a - t1.a);
    float edgeFade = smoothstep(0.0, 0.025, min(min(uv.x, 1.0 - uv.x), min(uv.y, 1.0 - uv.y)));
    float act = smoothstep(0.03, 0.26, dyeGrad) * edgeFade;
    if (act > 0.004) {
      vec3 ms = msCascade(uv, max(res.x, res.y), ppt, simTime, act);
      if (dot(ms.xy, ms.xy) > 1e-12) {
        vec4 adv = textureLod(tex, clamp(uv + ms.xy, lo, hi), 0.0);
        resCol = mix(resCol, adv, 0.65);
        if (resCol.a > 0.04) resCol.rgb = clamp(resCol.rgb * (1.0 + 0.14 * ms.z), vec3(0.0), vec3(1.0));
      }
    }
  }
  return clamp(resCol, vec4(0.0), vec4(1.0));
}
// (the band, chart 4: how many CSS px the plane's unit has across the strip. uhp.y: on its middle line)
float bandUnit(vec2 pos, vec4 uhp, vec2 center) {
  float off = uSize.y > uSize.x ? abs(pos.x - center.x) : abs(pos.y - center.y);
  return uhp.y * max(0.0, cos(min(1.5707, off / uhp.y)));
}
float hypPixelLength(vec2 pos, int chart, vec4 uhp, vec2 center, float rpx, float dpr) {
  float screenMetric;
  if (uDeepAxis.z > 0.5) {
    screenMetric = 1.0 / deepPxPerUnitAt(pos, uSize);
  } else if (chart == 1) {
    screenMetric = 1.0 / max(0.12, uhp.x - pos.y);
  } else if (chart == 4) {
    screenMetric = 1.0 / max(0.12, bandUnit(pos, uhp, center));
  } else if (chart == 5) {
    // (a radial view, radial-chart.js: along the radius a unit has rpx f', across it rpx f / sinh. Across is the
    //  smaller far out, by much: the level is taken between the two, a quarter of the way from the smaller, so that
    //  what is drawn far out is neither a blur of the whole tile nor a glitter of single samples)
    vec2 p = (pos - center) / max(1.0, rpx);
    float r = min(length(p), 0.9995);
    float rho = radialRho(r);
    float along = radialDr(rho);
    float across = r > 1e-4 ? r / max(1e-6, sinh(rho)) : along;
    float lo = max(1e-7, min(along, across)), hi = max(along, across);
    screenMetric = 1.0 / (lo * pow(hi / lo, 0.25) * max(1.0, rpx));
  } else {
    vec2 p = (pos - center) / max(1.0, rpx);
    float r2 = min(dot(p, p), 0.9995);
    screenMetric = (chart == 2 ? 1.0 : 2.0) / (max(1e-3, 1.0 - r2) * max(1.0, rpx));
  }
  return screenMetric / max(0.001, dpr);
}
float hypConformalLod(vec2 pos, int chart, vec4 uhp, vec2 center, float rpx, float dpr, vec2 uvDom, vec2 domCenter, vec2 domHalf, float res) {
  float metric = hypPixelLength(pos, chart, uhp, center, rpx, dpr);
  vec2 zDom = domCenter + (uvDom * 2.0 - 1.0) * domHalf;
  float domScaleZ = 0.5 * max(1e-4, 1.0 - min(dot(zDom, zDom), 0.9995));
  float texPerPhys = metric * domScaleZ * res / (2.0 * max(1e-3, min(domHalf.x, domHalf.y)));
  float maxLod = max(5.5, log2(max(2.0, res)));
  return texPerPhys > 1.0 ? clamp(log2(texPerPhys), 0.0, maxLod) : 0.0;
}
vec4 sampleDomainInteriorMean(sampler2D tex, float mipLod) {
  return clamp(
    0.36 * textureLod(tex, vec2(0.5, 0.5), mipLod)
    + 0.16 * (
      textureLod(tex, vec2(0.38, 0.5), mipLod)
      + textureLod(tex, vec2(0.62, 0.5), mipLod)
      + textureLod(tex, vec2(0.5, 0.38), mipLod)
      + textureLod(tex, vec2(0.5, 0.62), mipLod)
    ),
    vec4(0.0), vec4(1.0)
  );
}
// (the level at which the ink was read last, for what is laid over it)
float gTapLod = 0.0;
vec4 sampleDyeClampedBasic(sampler2D tex, vec2 uv, float res, int filt) {
  if (uHasFunnel != 0 && (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0)) return vec4(0.0);
  float eps = 0.5 / res;
  vec2 lo = vec2(eps), hi = vec2(1.0 - eps);
  if (filt == 1) return clamp(textureLod(tex, clamp(uv, lo, hi), 0.0), vec4(0.0), vec4(1.0));
` + buildCatmull5TapGLSL({
  uvExpr: 'uv',
  resExpr: 'res',
  prepCoords: `  tc0 = clamp(tc0, lo, hi); tc3 = clamp(tc3, lo, hi); tc12 = clamp(tc12, lo, hi);`,
  sharpExpr: '0.28',
}) + `
  return clamp(resCol, vec4(0.0), vec4(1.0));
}
vec4 sampleDyeTapLod(sampler2D tex, vec2 uv, float res, int filt, float lod, float useMip) {
  ${dyeMipBody('sampleDyeClampedBasic(tex, uv, res, filt)')}}
vec4 sampleDyeClampedLod(sampler2D tex, vec2 uv, float res, int filt, float mag, float ppt, float simTime, float lod, float useMip) {
  ${dyeMipBody('sampleDyeClamped(tex, uv, res, filt, mag, ppt, simTime)')}}`;

export const SCREEN_TO_QPIC_GLSL = `
vec3 screenToQPic(vec2 pos, int chart, vec4 uhpParam, vec2 center, float rpx) {
  if (uDeepAxis.z > 0.5) return deepScreenToQPic(pos, uSize);
  if (chart == 1) {
    vec2 uhp = vec2((pos.x - center.x) / uhpParam.y, max(0.002, (uhpParam.x - pos.y) / uhpParam.y));
    float r2 = dot(uhp, uhp);
    float rx = uhp.x / uhp.y;
    float ry = (r2 - 1.0) / (2.0 * uhp.y);
    float pz = (r2 + 1.0) / (2.0 * uhp.y);
    return vec3(uhpParam.z * rx + uhpParam.w * ry, -uhpParam.w * rx + uhpParam.z * ry, pz);
  }
  if (chart == 4) {
    vec2 b = (uSize.y > uSize.x ? vec2(center.y - pos.y, center.x - pos.x) : vec2(pos.x - center.x, center.y - pos.y)) / uhpParam.y;
    b.y = clamp(b.y, -1.5688, 1.5688);
    return vec3(sinh(b.x), sin(b.y), cosh(b.x)) / cos(b.y);
  }
  if (chart == 2) {
    vec2 k = vec2((pos.x - center.x) / rpx, -(pos.y - center.y) / rpx);
    float r2 = dot(k, k);
    if (r2 >= 0.9995) {
      k *= inversesqrt(r2) * sqrt(0.9995);
      r2 = 0.9995;
    }
    float pz = inversesqrt(max(1e-4, 1.0 - r2));
    return vec3(k * pz, pz);
  }
  if (chart == 5) {
    // (a radial view: the point rho = f^-1(r) from the middle, in the pixel's own direction)
    return radialToQ(vec2((pos.x - center.x) / rpx, -(pos.y - center.y) / rpx));
  }
  vec2 z = vec2((pos.x - center.x) / rpx, -(pos.y - center.y) / rpx);
  float r2 = dot(z, z);
  if (r2 >= 0.9995) {
    z *= inversesqrt(r2) * sqrt(0.9995);
    r2 = 0.9995;
  }
  float k = 1.0 / max(1e-5, 1.0 - r2);
  return vec3(2.0 * z.x * k, 2.0 * z.y * k, (1.0 + r2) * k);
}`;

const FOLD_H_DISPLAY_GLSL = SCREEN_TO_QPIC_GLSL + `
` + worstWallGLSL('worstWallFast', 'wallCount') + overWallXYGLSL('overWallFast') + `
uniform float uUhpPeriod;
vec3 screenToFoldQ(vec2 pos, int chart, vec4 uhpParam, vec2 center, float rpx) {
  // Only the base ink repeats. The child window, horizon and lighting
  // still use the original pixel. Reduce before constructing large q.
  if (uUhpPeriod > 0.0) pos.x -= uUhpPeriod * round((pos.x - center.x) / uUhpPeriod);
  return screenToQPic(pos, chart, uhpParam, center, rpx);
}
vec3 foldHypQ(vec2 pos, int chart, vec4 uhpParam, vec2 center, float rpx, mat3 picToDom, int wallCount, int maxFoldSteps, float inradiusCosh) {
  vec3 qPic = screenToFoldQ(pos, chart, uhpParam, center, rpx);
  vec3 q = picToDom * qPic;
  q.z = sqrt(1.0 + q.x * q.x + q.y * q.y);
  for (int step = 0; step < 48; step++) {
    if (step >= maxFoldSteps || q.z <= inradiusCosh) break;
    int best = worstWallFast(q, wallCount);
    if (best < 0) break;
    q = overWallFast(q, best);
  }
  return q;
}
vec2 computeHypUvDom(vec2 pos, int chart, vec4 uhpParam, vec2 center, float rpx, mat3 picToDom, int wallCount, int maxFoldSteps, float inradiusCosh, vec2 domCenter, vec2 domHalf) {
  vec3 q = foldHypQ(pos, chart, uhpParam, center, rpx, picToDom, wallCount, maxFoldSteps, inradiusCosh);
  return zToUv(toDisc(q), domCenter, domHalf);
}`;

const HYP_CHILD_UNIFORMS_GLSL = `
uniform sampler2D uHypChildDye;
uniform sampler2D uHypSpark;
uniform float uHypSparkGain;
uniform vec2 uHypChildParams; // (halfR > 0 ? 1/(2*halfR) : 0, blendWeight)
uniform float uHypChildDyeRes;
uniform mat3 uHypChildInvC;
uniform int uHypChildMode;
uniform vec2 uHypChildCenter;
uniform vec2 uHypChildInv2Half;
uniform float uHypChildFeather;
uniform vec2 uHypChildDyeSize;
`;
export const HYP_CHILD_SAMPLE_GLSL = `
// Only dye is simulated in the window. Composite the parent's current
// premultiplied particles on it before feathering against the lit parent.
// Still pixels share the fold of the dye. Moving pixels accumulate each
// tap in display colors, since successive taps may cross a color wall.
vec2 gHypSparkUv = vec2(0.0);
vec4 gHypSparkSum = vec4(0.0);
float gHypSparkCount = 0.0;
vec4 hypSpark(vec2 uv) {
  vec2 sz = vec2(textureSize(uHypSpark, 0));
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
  vec2 eps = 0.5 / sz;
  vec2 h0 = clamp((i - 0.5 + w1 / max(vec2(1e-5), g0)) / sz, eps, 1.0 - eps);
  vec2 h1 = clamp((i + 1.5 + w3 / max(vec2(1e-5), g1)) / sz, eps, 1.0 - eps);
  vec4 c = g0.y * (g0.x * textureLod(uHypSpark, vec2(h0.x, h0.y), 0.0)
                 + g1.x * textureLod(uHypSpark, vec2(h1.x, h0.y), 0.0))
         + g1.y * (g0.x * textureLod(uHypSpark, vec2(h0.x, h1.y), 0.0)
                 + g1.x * textureLod(uHypSpark, vec2(h1.x, h1.y), 0.0));
  return clamp(c, vec4(0.0), vec4(1.0)) * uHypSparkGain;
}
vec2 screenToZPicH(vec2 pos, int chart, vec4 uhpParam, vec2 center, float rpx) {
  vec3 qChild = uHypChildInvC * screenToQPic(pos, chart, uhpParam, center, rpx);
  return qChild.xy / max(1.0, 1.0 + qChild.z);
}
vec2 hypToLocalUhpH(vec3 q) {
  float den = q.y > 0.0 ? (1.0 + q.x * q.x) / max(1e-6, q.z + q.y) : max(1e-6, q.z - q.y);
  den = max(1e-6, den);
  return vec2(q.x / den, 1.0 / den);
}
vec4 applyHypChild(vec4 baseDye, vec2 pos, float mag) {
  if (uHypChildParams.y > 0.001 && uHypChildParams.x > 0.0 && uHypChildDyeRes > 1.0) {
    // Yield to cusp shader ink inside cusps so parent-fed zoom window stays invisible above cusp blend seam.
    float keep = 1.0 - cuspInkShare();
    if (keep <= 0.002) return baseDye;
    vec2 cUv;
    if (uHypChildMode == 1) {
      vec3 qChild = uHypChildInvC * screenToQPic(pos, uChart, uUhp, uCenter, uRpx);
      cUv = (hypToLocalUhpH(qChild) - uHypChildCenter) * uHypChildInv2Half + 0.5;
    } else {
      vec2 zChild = screenToZPicH(pos, uChart, uUhp, uCenter, uRpx);
      vec2 inv2H = uHypChildInv2Half.x > 0.0 ? uHypChildInv2Half : vec2(uHypChildParams.x);
      cUv = (zChild - uHypChildCenter) * inv2H + 0.5;
    }
    float fWidth = uHypChildFeather > 0.0 ? uHypChildFeather : 0.085;
    float edgeMin = min(min(cUv.x, 1.0 - cUv.x), min(cUv.y, 1.0 - cUv.y));
    if (edgeMin > 0.004) {
      float t = clamp((edgeMin - 0.004) / fWidth, 0.0, 1.0);
      float edge = t * t * t * (t * (t * 6.0 - 15.0) + 10.0);
      vec2 cSize = uHypChildDyeSize.x > 1.0 ? uHypChildDyeSize : vec2(uHypChildDyeRes);
      float cMag = uFilter == 0 ? viewMagFromUv2(cUv, cSize) : 0.0;
      float cPpt = uFilter == 0 ? viewPptFromUv2(cUv, cSize) : 0.0;
      vec4 childCol = sampleDyeClamped(uHypChildDye, cUv, cSize, uFilter, cMag, cPpt, uSimTime);
      if (uHypSparkGain > 0.0) {
        vec4 s = gHypSparkCount > 0.0 ? gHypSparkSum / gHypSparkCount : hypSpark(gHypSparkUv);
        childCol = childCol * (1.0 - s.a) + s;
      }
      return mix(baseDye, childCol, edge * uHypChildParams.y * keep);
    }
  }
  return baseDye;
}
`;

const H_SCREEN_UNIFORMS_GLSL = `uniform int uChart;
uniform vec4 uUhp;
uniform vec2 uCenter;
uniform float uRpx;
uniform float uDpr;
uniform vec2 uSize;
uniform vec2 uInvPxScale;
uniform vec2 uDomCenter;
uniform vec2 uDomHalf;` + DEEP_H_UNIFORMS_GLSL + DEEP_H_FUNCS_GLSL + RADIAL_GLSL;

export const LIN_MIP_UNIFORMS_GLSL = `uniform sampler2D uLinMip;
uniform float uHasLinMip;
uniform float uLinMipShift;
`;
export const LIN_MIP_OPTICAL_GLSL = LIN_MIP_UNIFORMS_GLSL + `
vec3 linMipOpticalLin(vec4 m, vec3 groundShaded) {
  vec3 gLin = srgbToLin(clamp(groundShaded, 0.0, 1.0));
  return clamp(gLin * (1.0 - clamp(m.a, 0.0, 1.0)) + m.rgb, 0.0, 1.0);
}
`;
export const LIN_MIP_HELPER_GLSL = SRGB_GLSL + LIN_MIP_OPTICAL_GLSL;
const DISPLAY_H_HEADER_GLSL = GLSL_HDR + WALL_UBO_GLSL + `
uniform sampler2D uDye;
` + H_SCREEN_UNIFORMS_GLSL + `
uniform mat3 uPicToDom;
uniform mat3 uPicToDomPrev;
uniform float uZoomLogDelta;
uniform vec2 uZoomOffset; // Current centre minus pivot, CSS px, Y down
uniform float uOpen;
uniform int uTaps;
uniform float uTurn;
uniform float uDark;
uniform int uWallCount;
uniform int uMaxFoldSteps;
uniform float uInradiusCosh;
uniform int uDyeRes;
uniform int uFilter;
uniform float uSimTime;
uniform float uUseMip;
uniform int uColorSym;
uniform vec3 uColorPerm0;
uniform mat3 uInk;
uniform mat3 uInkInv;
` + CUSP_DISPLAY_UNIFORMS_GLSL + HYP_CHILD_UNIFORMS_GLSL;

const COLOR_SYM_H_GLSL = `
ivec3 stepColorPerm(ivec3 perm, int wallIdx) {
  int sw = int(uWallInv0[wallIdx].w + 0.5);
  if (sw == 1) return perm.yxz;
  if (sw == 2) return perm.xzy;
  return perm;
}
vec4 applyColorSym3(vec4 dye, ivec3 perm) {
  if (perm.x == 0 && perm.y == 1) return dye;
  vec3 w = uInkInv * dye.rgb;
  return vec4(uInk[perm.x] * w.x + uInk[perm.y] * w.y + uInk[perm.z] * w.z, dye.a);
}
vec3 foldHypQColor(vec2 pos, int chart, vec4 uhpParam, vec2 center, float rpx, mat3 picToDom, int wallCount, int maxFoldSteps, float inradiusCosh, out ivec3 permOut) {
  vec3 qPic = screenToFoldQ(pos, chart, uhpParam, center, rpx);
  vec3 q = picToDom * qPic;
  q.z = sqrt(1.0 + q.x * q.x + q.y * q.y);
  ivec3 perm = ivec3(uColorPerm0 + 0.5);
  for (int step = 0; step < 48; step++) {
    if (step >= maxFoldSteps || q.z <= inradiusCosh) break;
    int best = worstWallFast(q, wallCount);
    if (best < 0) break;
    q = overWallFast(q, best);
    if (uColorSym != 0) perm = stepColorPerm(perm, best);
  }
  permOut = perm;
  return q;
}`;

const SAMPLE_TAP_H_GLSL = `
vec4 sampleTapRawH(vec2 pos, vec3 qTap, ivec3 perm) {
  vec2 zTap = toDisc(qTap);
  vec2 uvTap = uHasFunnel != 0 ? ((zTap - uDomCenter) / (2.0 * uDomHalf) + 0.5) : zToUv(zTap, uDomCenter, uDomHalf);
  if (uHypSparkGain > 0.0 && uHypChildParams.y > 0.001) {
    vec4 s = hypSpark(uvTap);
    gHypSparkSum += uColorSym != 0 ? applyColorSym3(s, perm) : s;
    gHypSparkCount += 1.0;
  }
  float lodTap = uUseMip > 0.5 ? hypConformalLod(pos, uChart, uUhp, uCenter, uRpx, uDpr, uvTap, uDomCenter, uDomHalf, float(uDyeRes)) : 0.0;
  if (uHasLinMip > 0.5 && uUseMip > 0.5 && uColorSym == 0 && uHasFunnel == 0 && lodTap > 1.2) {
    float topLod = log2(max(2.0, float(uDyeRes)));
    float topLinLod = max(2.0, topLod - uLinMipShift);
    vec4 m = textureLod(uLinMip, clamp(uvTap, vec2(0.002), vec2(0.998)), max(0.0, lodTap - uLinMipShift));
    if (lodTap > topLod - 3.2) {
      vec4 infMean = sampleDomainInteriorMean(uLinMip, max(1.0, topLinLod - 2.0));
      m = mix(m, infMean, smoothstep(topLod - 3.2, topLod - 0.8, lodTap));
    }
    float ma = clamp(m.a, 0.0, 1.0);
    if (ma <= 1e-4) return vec4(0.0);
    vec3 mSrgb = linToSrgb(clamp(m.rgb / ma, 0.0, 1.0));
    vec4 mDye = vec4(mSrgb * ma, ma);
    if (lodTap >= 2.6 || uFilter == 1) return mDye;
    vec4 bDye = sampleDyeTapLod(uDye, uvTap, float(uDyeRes), uFilter, 0.0, 0.0);
    return mix(bDye, mDye, smoothstep(1.2, 2.6, lodTap));
  }
  return sampleDyeTapLod(uDye, uvTap, float(uDyeRes), uFilter, lodTap, uUseMip);
}`;

const blendTapH = (qExpr, permExpr) =>
  `vec4 tapRaw = sampleTapRawH(pos, ${qExpr}, ${permExpr});
      vec4 tapInk = blendCuspInkH(tapRaw, ${qExpr});
      dye += uColorSym != 0 ? applyColorSym3(tapInk, ${permExpr}) : tapInk;`;

const MOBIUS_H_APPLY_GLSL = `
vec2 mobiusApplyH(vec4 g, vec2 w) {
  float nr = g.x * w.x - g.y * w.y + g.z, ni = g.x * w.y + g.y * w.x + g.w;
  float dr = g.z * w.x + g.w * w.y + g.x, di = g.z * w.y - g.w * w.x - g.y;
  return vec2(nr * dr + ni * di, ni * dr - nr * di) / max(1e-20, dr * dr + di * di);
}`;

const rimSetupH = (opaque = false, needSoft = true) => `
  vec2 pos = vec2(gl_FragCoord.x * uInvPxScale.x, uSize.y - gl_FragCoord.y * uInvPxScale.y);
  float bandRim = abs(uSize.y > uSize.x ? (pos.x - uCenter.x) : (pos.y - uCenter.y)) - 1.57079632679 * uUhp.y;
  float distRim = uDeepAxis.z > 0.5 ? deepDistRimAt(pos, uSize) : (uChart == 1 ? (pos.y - uUhp.x) : uChart == 4 ? bandRim : (length(pos - uCenter) - uRpx));
  float rimCov = ${opaque ? 'uOpaqueRim > 0.5 ? (distRim < 2.0 / max(1.0, uDpr) ? 1.0 : 0.0) : ' : ''}clamp(0.5 - distRim * uDpr, 0.0, 1.0);
  if (rimCov <= 0.002) discard;${needSoft ? `
  float rimSoft = (uChart == 0 || uChart == 2) ? 1.0 : ${opaque ? 'uOpaqueRim > 0.5 ? 1.0 : ' : ''}smoothstep(0.0, 2.0, -distRim * uDpr);
  if (uChart == 5) rimSoft = 1.0;   // (a radial view's rim is a circle as the disc's is)` : ''}`;

const HYP_RIM_FINISH_GLSL = LIN_MIP_HELPER_GLSL + `
vec4 applyHyperbolicRimAndMip(vec4 shaded, vec2 uvDom, float lod, float distRim, float rimCov, float cuspShare, int colorSym, int isOpaqueRim) {
  if (uOverlay > 0.5 || uHasFunnel != 0) return shaded;
  float topLod = log2(max(2.0, float(uDyeRes)));
  bool isDiscRim = uChart == 0 || uChart == 2;
  vec3 groundShaded = ${fluidGroundGLSL('uDark')};
  vec3 gLin = srgbToLin(clamp(groundShaded, 0.0, 1.0));
  vec3 colLin = srgbToLin(clamp(shaded.rgb / max(1e-4, rimCov), 0.0, 1.0));
  vec4 infMean = vec4(0.0);
  bool haveInf = false;
  if (uHasLinMip > 0.5 && uUseMip > 0.5 && colorSym == 0) {
    float topLinLod = max(2.0, topLod - uLinMipShift);
    infMean = sampleDomainInteriorMean(uLinMip, max(1.0, topLinLod - 2.0));
    haveInf = true;
    if (lod > 1.2 && (1.0 - cuspShare) > 0.01) {
      vec4 m = textureLod(uLinMip, clamp(uvDom, vec2(0.002), vec2(0.998)), max(0.0, lod - uLinMipShift));
      if (lod > topLod - 3.2) m = mix(m, infMean, smoothstep(topLod - 3.2, topLod - 0.8, lod));
      vec3 mipLin = linMipOpticalLin(m, groundShaded);
      float lodW = smoothstep(1.2, 2.6, lod) * (1.0 - cuspShare * (1.0 - smoothstep(topLod - 2.5, topLod - 0.5, lod)));
      colLin = mix(colLin, mipLin, lodW);
    }
  } else if (isDiscRim && uUseMip > 0.5) {
    vec4 dm = sampleDomainInteriorMean(uDye, max(2.0, topLod - 2.5));
    float da = clamp(dm.a, 0.0, 1.0);
    if (da > 1e-4) {
      vec3 dInk = clamp(dm.rgb / da, 0.0, 1.0);
      if (colorSym != 0) dInk = vec3(dot(dInk, vec3(0.3333333)));
      vec3 shadedInk = uDark > 0.5
        ? dInk * (1.0 + 0.18 * smoothstep(0.15, 0.75, dot(dInk, vec3(0.299, 0.587, 0.114))))
        : pow(dInk, vec3(1.18)) * 0.90;
      infMean = vec4(da * srgbToLin(clamp(shadedInk, 0.0, 1.0)), da);
    }
    haveInf = true;
  }
  if (isDiscRim && haveInf && isOpaqueRim == 0 && distRim > -3.0) {
    float infA = clamp(infMean.a, 0.0, 1.0);
    float hasInf = smoothstep(0.004, 0.06, infA);
    if (hasInf > 0.0) {
      vec3 infLin = clamp(gLin * (1.0 - infA) + infMean.rgb, 0.0, 1.0);
      vec3 pureInkLin = clamp(infMean.rgb / max(1e-4, infA), 0.0, 1.0);
      vec3 rimLin = uDark > 0.5
        ? clamp(infLin * 1.45 + 0.18 * pureInkLin + 0.012, 0.0, 1.0)
        : mix(infLin, pureInkLin, 0.55);
      float rimBand = smoothstep(-2.6, -0.5, distRim);
      colLin = mix(colLin, rimLin, 0.88 * rimBand * hasInf);
    }
  }
  return vec4(linToSrgb(clamp(colLin, 0.0, 1.0)) * rimCov, rimCov);
}
`;

const DISPLAY_H_COMMON_GLSL = HYP_GLSL + FOLD_H_DISPLAY_GLSL + COLOR_SYM_H_GLSL + SHADE_FLUID_GLSL + SAMPLE_CLAMPED_GLSL + CUSP_DISPLAY_GLSL + HYP_CHILD_SAMPLE_GLSL + TAP_PHASE_GLSL + HYP_RIM_FINISH_GLSL + SAMPLE_TAP_H_GLSL + MOBIUS_H_APPLY_GLSL;

const makeDisplayHRestGlsl = (linearOut = false) => `
    ivec3 permRest = ivec3(uColorPerm0 + 0.5);
    vec3 q = foldHypQColor(pos, uChart, uUhp, uCenter, uRpx, uPicToDom, uWallCount, uMaxFoldSteps, uInradiusCosh, permRest);
    vec2 uvDom = uHasFunnel != 0 ? ((toDisc(q) - uDomCenter) / (2.0 * uDomHalf) + 0.5) : zToUv(toDisc(q), uDomCenter, uDomHalf);
    float mag = uFilter == 0 ? viewMagFromUv(uvDom, float(uDyeRes)) : 0.0;
    float ppt = uFilter == 0 ? viewPptFromUv(uvDom, float(uDyeRes)) : 0.0;
    float lod = uUseMip > 0.5 ? hypConformalLod(pos, uChart, uUhp, uCenter, uRpx, uDpr, uvDom, uDomCenter, uDomHalf, float(uDyeRes)) : 0.0;
    gHypSparkUv = uvDom;
    dye = blendCuspInkH(sampleDyeClampedLod(uDye, uvDom, float(uDyeRes), uFilter, mag, ppt, uSimTime, lod, uUseMip), q);
    dye = applyHypChild(dye, pos, mag);
    if (uColorSym != 0) {
      dye = applyColorSym3(dye, permRest);
      float symHorizon = smoothstep(float(uDyeRes > 512 ? 7.2 : 6.2), float(uDyeRes > 512 ? 9.4 : 8.4), lod);
      if (symHorizon > 0.0) dye.rgb = mix(dye.rgb, vec3(dot(dye.rgb, vec3(0.3333333))), symHorizon);
    }
    float specMask = smoothstep(1.0, 3.0, -distRim * uDpr);
    float cuspShare = gCuspWCount > 0.0 ? clamp(gCuspWSum / gCuspWCount, 0.0, 1.0) : 0.0;
    vec4 outShaded = applyHyperbolicRimAndMip(shadeFluidLod(dye, uDark, rimCov, rimSoft, 1.0, specMask, mag, lod), uvDom, lod, distRim, rimCov, cuspShare, uColorSym, 0);
    o = ${linearOut ? 'maybeLinearOut(outShaded, uDstLinear)' : 'outShaded'};
    return;`;

const hypFoldTapGLSL = (qVar, permVar) => `      for (int step = 0; step < 48; step++) {
        if (step >= uMaxFoldSteps || ${qVar}.z <= uInradiusCosh) break;
        int best = worstWallFast(${qVar}, uWallCount);
        if (best < 0) break;
        ${qVar} = overWallFast(${qVar}, best);
        if (uColorSym != 0) ${permVar} = stepColorPerm(${permVar}, best);
      }`;

// Trace the centre as well as the radius. This keeps the same point
// under the fingers in each sample, including the rim visibility test.
const zoomSampleH = `float ratio = exp(-uZoomLogDelta * t);
        vec3 p;
        if (uDeepAxis.z > 0.5) {
          vec2 posP = uZoomOffset + (pos - uZoomOffset) / max(1e-4, ratio);
          if (deepDistRimAt(posP, uSize) > 0.0) {
            if (j > 0) break;
            t = 0.0;
            posP = pos;
          }
          p = deepScreenToQPic(posP, uSize);
        } else {
          float radius = uRpx * ratio;
          vec2 center = uCenter + uZoomOffset * (ratio - 1.0);
          if (length(pos - center) > radius) {
            if (j > 0) break;
            t = 0.0;
            radius = uRpx;
            center = uCenter;
          }
          p = screenToFoldQ(pos, uChart, uUhp, center, radius);
        }`;

export const DISPLAY_H_FS = DISPLAY_H_HEADER_GLSL + `
out vec4 o;
` + DISPLAY_H_COMMON_GLSL + `
void main() {` + rimSetupH(false, true) + `
  int taps = uOpen > 0.0 ? min(uTaps, 8) : 0;
  vec4 dye = vec4(0.0);
  if (taps > 1) {
    float ph = tapPhase();
    bool isZoom = uZoomLogDelta != 0.0;
    vec3 qPic = isZoom ? vec3(0.0) : screenToFoldQ(pos, uChart, uUhp, uCenter, uRpx);
    vec3 q0 = isZoom ? vec3(0.0) : uPicToDom * qPic;
    if (!isZoom) q0.z = sqrt(1.0 + q0.x * q0.x + q0.y * q0.y);
    int way[48];
    int wayLen = 0;
    if (!isZoom) {
      vec3 q = q0;
      for (int step = 0; step < 48; step++) {
        if (step >= uMaxFoldSteps || q.z <= uInradiusCosh) break;
        int best = worstWallFast(q, uWallCount);
        if (best < 0) break;
        way[wayLen++] = best;
        q = overWallFast(q, best);
      }
    }
    vec3 qBefore = isZoom ? vec3(0.0) : uPicToDomPrev * qPic;
    ivec3 perm0 = ivec3(uColorPerm0 + 0.5);
    int used = 0;
    for (int j = 0; j < 8; j++) {
      if (j >= taps) break;
      float t = uOpen * (float(j) + ph) / float(taps);
      vec3 qTap;
      ivec3 permTap = perm0;
      if (isZoom) {
        ${zoomSampleH}
        qTap = mix(uPicToDom * p, uPicToDomPrev * p, t);
        qTap.z = sqrt(1.0 + dot(qTap.xy, qTap.xy));
      } else {
        qTap = mix(q0, qBefore, t);
        qTap.z = sqrt(1.0 + qTap.x * qTap.x + qTap.y * qTap.y);
        for (int k = 0; k < 48; k++) {
          if (k >= wayLen) break;
          qTap = overWallFast(qTap, way[k]);
          if (uColorSym != 0) permTap = stepColorPerm(permTap, way[k]);
        }
      }
` + hypFoldTapGLSL('qTap', 'permTap') + `
      ${blendTapH('qTap', 'permTap')}
      used++;
    }
    dye /= float(max(1, used));
    dye = applyHypChild(dye, pos, 0.0);
  } else {` + makeDisplayHRestGlsl(false) + `
  }
  float specMask = smoothstep(1.0, 3.0, -distRim * uDpr);
  float shutLod = uDeepAxis.z > 0.5 ? clamp(log2(max(1.0, 24.0 / deepPxPerUnitAt(pos, uSize))), 0.0, 8.0) : (uChart == 1 || uChart == 4 ? clamp(log2(max(1.0, 24.0 / max(0.12, uChart == 1 ? uUhp.x - pos.y : bandUnit(pos, uUhp, uCenter)))), 0.0, 8.0) : 0.0);
  o = applyHyperbolicRimAndMip(shadeFluidLod(dye, uDark, rimCov, rimSoft, 1.0, specMask, 0.0, shutLod), vec2(0.5), 0.0, distRim, rimCov, 0.0, uColorSym, 0);
}`;

export const DISPLAY_H_FAST_FS = DISPLAY_H_HEADER_GLSL + `
uniform float uOpaqueRim;
uniform vec4 uFlowGen;
uniform float uDstLinear;
out vec4 o;
` + DISPLAY_H_COMMON_GLSL + `
void stepPairWall(inout vec3 q, inout vec3 qp, int best) {
  vec2 c0 = uWallInv0[best].xy, c1 = uWallInv1[best].xy, c2 = uWallInv2[best].xy;
  vec2 qxy = c0 * q.x + c1 * q.y + c2 * q.z;
  q = vec3(qxy, sqrt(1.0 + dot(qxy, qxy)));
  vec2 pxy = c0 * qp.x + c1 * qp.y + c2 * qp.z;
  qp = vec3(pxy, sqrt(1.0 + dot(pxy, pxy)));
}
vec4 flowExpH(float tau) {
  float d = uFlowGen.w * tau * tau;
  float c, s;
  if (d > 1e-7) { float th = sqrt(d); c = cosh(th); s = sinh(th) / th; }
  else if (d < -1e-7) { float th = sqrt(-d); c = cos(th); s = sin(th) / th; }
  else { c = 1.0 + 0.5 * d; s = 1.0 + d / 6.0; }
  s *= tau;
  return vec4(c, s * uFlowGen.x, s * uFlowGen.y, s * uFlowGen.z);
}
void main() {` + rimSetupH(true, true) + `
  int taps = uOpen > 0.0 ? min(uTaps, 8) : 0;
  vec4 dye = vec4(0.0);
  if (taps > 1) {
    float ph = tapPhase();
    float invTaps = 1.0 / float(taps);
    int tapMode = 0;
    vec3 q = vec3(0.0), qp = vec3(0.0);
    vec2 zPic = vec2(0.0);
    ivec3 permFast = ivec3(uColorPerm0 + 0.5);
    if (uZoomLogDelta == 0.0) {
      vec3 qPic = screenToFoldQ(pos, uChart, uUhp, uCenter, uRpx);
      q = uPicToDom * qPic;
      q.z = sqrt(1.0 + dot(q.xy, q.xy));
      qp = uPicToDomPrev * qPic;
      qp.z = sqrt(1.0 + dot(qp.xy, qp.xy));
      // Dual-point lockstep fold: carry qp by the exact same wall isometries as q (zero local array, zero replay loop).
      int foldSteps = 0;
      for (int step = 0; step < 48; step++) {
        if (step >= uMaxFoldSteps || q.z <= uInradiusCosh) break;
        int best = worstWallFast(q, uWallCount);
        if (best < 0) break;
        stepPairWall(q, qp, best);
        if (uColorSym != 0) permFast = stepColorPerm(permFast, best);
        foldSteps++;
      }
      if (foldSteps >= uMaxFoldSteps) {
        tapMode = 4;
      } else {
        vec2 endXY = mix(q.xy, qp.xy, uOpen);
        qp = vec3(endXY, sqrt(1.0 + dot(endXY, endXY)));
        bool endInD = (qp.z <= uInradiusCosh) || (worstWallFast(qp, uWallCount) < 0);
        if (endInD) {
          tapMode = 1;
        } else if (dot(uFlowGen.xyz, uFlowGen.xyz) > 1e-12) {
          tapMode = 2;
          zPic = toDisc(qPic);
        } else {
          tapMode = 3;
        }
      }
    }
    int used = 0;
    int subUsed = 0;
    int loopTaps = tapMode == 4 ? 1 : taps;
    for (int j = 0; j < 8; j++) {
      if (j >= loopTaps) break;
      vec3 qTap = q;
      ivec3 permTap = permFast;
      if (tapMode == 0) {
        float t = uOpen * (float(j) + ph) * invTaps;
        ${zoomSampleH}
        qTap = mix(uPicToDom * p, uPicToDomPrev * p, t);
        qTap.z = sqrt(1.0 + dot(qTap.xy, qTap.xy));
        permTap = ivec3(uColorPerm0 + 0.5);
      } else if (tapMode == 1) {
        float a = (float(j) + ph) * invTaps;
        vec3 v = mix(q, qp, a);
        qTap = v * inversesqrt(max(1e-6, v.z * v.z - dot(v.xy, v.xy)));
      } else if (tapMode == 2) {
        float tau = uOpen * (float(j) + ph) * invTaps;
        vec2 zj = mobiusApplyH(flowExpH(tau), zPic);
        float r2j = dot(zj, zj);
        if (r2j >= 0.9995) zj *= inversesqrt(r2j) * sqrt(0.9995);
        qTap = uPicToDom * fromDisc(zj);
        qTap.z = sqrt(1.0 + dot(qTap.xy, qTap.xy));
        permTap = ivec3(uColorPerm0 + 0.5);
      } else if (tapMode == 3) {
        float frac = (j == 0) ? (ph * invTaps) : (1.0 / max(1e-4, float(taps - j + 1) - ph));
        vec3 v = mix(q, qp, frac);
        q = v * inversesqrt(max(1e-6, v.z * v.z - dot(v.xy, v.xy)));
        for (int step = 0; step < 48; step++) {
          if (subUsed >= uMaxFoldSteps || q.z <= uInradiusCosh) break;
          int best = worstWallFast(q, uWallCount);
          if (best < 0) break;
          stepPairWall(q, qp, best);
          if (uColorSym != 0) permFast = stepColorPerm(permFast, best);
          subUsed++;
        }
        qTap = q;
        permTap = permFast;
      }
      if (tapMode == 0 || tapMode == 2) {
` + hypFoldTapGLSL('qTap', 'permTap') + `
      }
      ${blendTapH('qTap', 'permTap')}
      used++;
    }
    dye /= float(max(1, used));
    dye = applyHypChild(dye, pos, 0.0);
  } else {` + makeDisplayHRestGlsl(true) + `
  }
  float specMask = smoothstep(1.0, 3.0, -distRim * uDpr);
  float shutLod = uDeepAxis.z > 0.5 ? clamp(log2(max(1.0, 24.0 / deepPxPerUnitAt(pos, uSize))), 0.0, 8.0) : (uChart == 1 || uChart == 4 ? clamp(log2(max(1.0, 24.0 / max(0.12, uChart == 1 ? uUhp.x - pos.y : bandUnit(pos, uUhp, uCenter)))), 0.0, 8.0) : 0.0);
  o = maybeLinearOut(applyHyperbolicRimAndMip(shadeFluidLod(dye, uDark, rimCov, rimSoft, 1.0, specMask, 0.0, shutLod), vec2(0.5), 0.0, distRim, rimCov, 0.0, uColorSym, uOpaqueRim > 0.5 ? 1 : 0), uDstLinear);
}`;

// Keep the radius decision outside the hot pan loop. Both paths use the
// same inverse camera move, visibility weights and linear-light average.
const discFlowPosition = `vec2 wj = mobiusApplyH(uTapsMat[j], w);
      vec2 pj = uChart == 2 ? ((2.0 * wj) / (1.0 + dot(wj, wj))) : uChart == 5 ? radialFromW(wj) : wj;
      vec2 posj = uRect.xy + pj * uRect.z;`;
const discFlowTap = `${discFlowPosition}
      float weight = cropped ? visibleTap(posj, prev, j, vec2(0.0)) : 1.0;
      if (uShaped > 0.5) weight *= uTapW[j];
      prev = posj;
      if (weight > 0.0) {
        acc += weight * sampleLin(clamp((posj * invCss) * srcScale, halfSrcPx, uvSrcMax));
        wSum += weight;
      }`;

// Lazy-compiled exact Lie-group hyperbolic flow blur for Fluid/Jets (Disc, UHP, Klein, Band).
// Renders 1 sharp pass into shutSharpFbo and averages it over the moments of uTapsMat along exact PSU(1,1) /
// PSL(2,R) flow curves (fluid-gl-render.js lays them in two or three passes, evenly over the step from the pose of the frame
// before to this one), so outer edges blur smoothly along curved equidistant arcs with zero fold-budget drop-off.
// uShaped: the pass that paints the screen weighs its moments by the shape of a fast frame's exposure (uTapW, of mean
// 1: exposure.js, exposureWeights). At 0, as it stands when nothing sets it, they are alike.
export const FLOW_FLUID_H_FS = GLSL_HDR + `
uniform sampler2D uSrc;
uniform float uSrcFlipY;
uniform float uSrcLinear;
uniform float uDstLinear;
uniform int uChart;      // 0: Disc, 1: UHP, 2: Klein, 4: Band
uniform vec4 uRect;      // (cx, H - cy, Rpx, log radius change) in Y-up CSS px
uniform vec2 uRadiusStep; // First projected scale and factor per tap in this pass
uniform vec2 uZoomOffset; // Current centre minus pivot, disc radii, Y up
uniform int uBandPairs;
uniform vec2 uBandReads[4]; // signed texel offset, fraction of the exposure
uniform vec4 uUhp;       // (H - y0, S, cosA, sinA) in Y-up CSS px
uniform vec2 uCssSize;   // (W, H) in CSS px
uniform vec2 uDstInv;    // (1/dstW, 1/dstH)
uniform vec2 uSrcScale;  // (activeW/texW, activeH/texH)
uniform float uDpr;
uniform float uApplyRim; // 1.0 on final screen pass to apply crisp antialiased disc/UHP rim
uniform int uTaps;
uniform vec4 uTapsMat[24];
uniform float uTapW[24];
uniform float uShaped;
out vec4 o;
` + DEEP_H_UNIFORMS_GLSL + DEEP_H_FUNCS_GLSL + RADIAL_GLSL + `
// (a radial view, chart 5: the picture's point, in the rim's radii, to Poincare's disc and back)
vec2 radialToW(vec2 q) { vec3 Q = radialToQ(q); return Q.xy / (1.0 + Q.z); }
vec2 radialFromW(vec2 w) { float d = max(1e-7, 1.0 - dot(w, w)); return radialFromQ(vec3(2.0 * w, 1.0 + dot(w, w)) / d); }
` + SRGB_LINEAR_GLSL + MOBIUS_H_APPLY_GLSL + `
vec2 uhpMobApplyF(vec4 m, vec2 z) {
  float dr = m.z * z.x + m.w;
  float di = m.z * z.y;
  float invD = 1.0 / max(1e-20, dr * dr + di * di);
  float nr = m.x * z.x + m.y;
  return vec2((nr * dr + m.x * z.y * di) * invD, z.y * invD);
}
// Each tap covers a time interval. Clip that interval to the visible
// source using its local projected width.
// The first and middle passes straddle the current pose. The final pass
// starts there, so its first midpoint is half a spacing away.
float visibleTap(vec2 p, vec2 prev, int j, vec2 lo) {
  vec2 span = abs(p - prev);
  if (j == 0) span *= uApplyRim > 0.5 ? 2.0 : 2.0 / max(1.0, float(uTaps - 1));
  vec2 dist = min(p - lo, uCssSize - p);
  vec2 coverage = 0.5 + dist / max(span, vec2(0.001));
  return clamp(min(coverage.x, coverage.y), 0.0, 1.0);
}
vec4 finishFlow(vec4 acc, float wSum, vec2 here) {
  if (wSum < 1.0) acc += (1.0 - wSum) * sampleLin(here);
  return encodeOut(acc / max(1.0, wSum));
}
void main() {
  vec2 uv0 = gl_FragCoord.xy * uDstInv;
  vec2 cssPos = uv0 * uCssSize;
  if (uDeepAxis.z > 0.5) {
    vec2 srcScaleD = max(vec2(1e-4), uSrcScale);
    vec2 srcSzD = vec2(textureSize(uSrc, 0));
    vec2 halfSrcPxD = 0.5 / max(vec2(1.0), srcSzD);
    vec2 uvSrcMaxD = max(halfSrcPxD, srcScaleD - halfSrcPxD);
    vec2 uv0SrcD = clamp(uv0 * srcScaleD, halfSrcPxD, uvSrcMaxD);
    vec2 invCssD = 1.0 / uCssSize;
    vec2 posD = vec2(cssPos.x, uCssSize.y - cssPos.y);
    float dRim = deepDistRimAt(posD, uCssSize);
    float rc = uApplyRim > 0.5 ? clamp(0.5 - dRim * uDpr, 0.0, 1.0) : 1.0;
    if (rc <= 0.002) discard;
    vec4 accD = vec4(0.0);
    float wSumD = 0.0;
    float gainD = uRadiusStep.x;
    for (int j = 0; j < 24; j++) {
      if (j >= uTaps) break;
      vec2 posj = uZoomOffset + (cssPos - uZoomOffset) * gainD;
      gainD *= uRadiusStep.y;
      vec2 posjD = vec2(posj.x, uCssSize.y - posj.y);
      if (deepDistRimAt(posjD, uCssSize) > 0.0) continue;
      if (posj.x < 0.0 || posj.x > uCssSize.x || posj.y < 0.0 || posj.y > uCssSize.y) continue;
      float wj = uShaped > 0.5 ? uTapW[j] : 1.0;
      accD += wj * sampleLin(clamp((posj * invCssD) * srcScaleD, halfSrcPxD, uvSrcMaxD));
      wSumD += wj;
    }
    vec4 resD = finishFlow(accD, wSumD, uv0SrcD);
    o = uApplyRim > 0.5 ? resD * rc : resD;
    return;
  }
  bool bandUpright = uCssSize.y > uCssSize.x;
  float bandRim = abs(bandUpright ? (cssPos.x - uRect.x) : (cssPos.y - uRect.y)) - 1.57079632679 * uUhp.y;
  float distRim = uChart == 1 ? (uUhp.x - cssPos.y) : uChart == 4 ? bandRim : (length(cssPos - uRect.xy) - uRect.z);
  float rimCov = uApplyRim > 0.5 ? clamp(0.5 - distRim * uDpr, 0.0, 1.0) : 1.0;
  if (rimCov <= 0.002) discard;
  vec2 srcScale = max(vec2(1e-4), uSrcScale);
  vec2 srcSz = vec2(textureSize(uSrc, 0));
  vec2 halfSrcPx = 0.5 / max(vec2(1.0), srcSz);
  vec2 uvSrcMax = max(halfSrcPx, srcScale - halfSrcPx);
  vec2 uv0Src = clamp(uv0 * srcScale, halfSrcPx, uvSrcMax);
  vec2 invCss = 1.0 / uCssSize;
  vec2 prev = cssPos;
  vec4 acc = vec4(0.0);
  if (uChart == 4) {
    // (the band is the half-plane whose point at infinity is its endless end, through a logarithm: w = e^x (-sin y, cos y),
    // and the same matrices move it, chart.js; rotated 90 deg CCW upright when uCssSize.y > uCssSize.x)
    vec2 z = (bandUpright ? vec2(cssPos.y - uRect.y, uRect.x - cssPos.x) : (cssPos - uRect.xy)) / uUhp.y;
    if (abs(z.y) >= 1.5706) {
      vec4 res = encodeOut(sampleLin(uv0Src));
      o = uApplyRim > 0.5 ? res * rimCov : res;
      return;
    }
    if (uBandPairs > 0 && (bandUpright ? min(uv0.y, 1.0 - uv0.y) > 8.0 * uDstInv.y : min(uv0.x, 1.0 - uv0.x) > 8.0 * uDstInv.x)) {
      for (int j = 0; j < 4; j++) {
        if (j >= uBandPairs) break;
        vec2 tap = uBandReads[j];
        acc += tap.y * sampleLin(uv0Src + (bandUpright ? vec2(0.0, tap.x / srcSz.y) : vec2(tap.x / srcSz.x, 0.0)));
      }
      o = encodeOut(acc) * rimCov;
      return;
    }
    vec2 w0 = exp(z.x) * vec2(-sin(z.y), cos(z.y));
    float sum = 0.0;
    for (int j = 0; j < 24; j++) {
      if (j >= uTaps) break;
      vec4 m = uTapsMat[j];
      vec2 posj;
      if (abs(m.y) + abs(m.z) < 1e-6) {
        float ds = log(m.x / m.w) * uUhp.y;
        posj = cssPos + (bandUpright ? vec2(0.0, ds) : vec2(ds, 0.0));   // (a slide along the strip: every place goes as far)
      } else {
        vec2 wj = uhpMobApplyF(m, w0);
        vec2 zj = vec2(0.5 * log(max(1e-20, dot(wj, wj))), atan(-wj.x, wj.y)) * uUhp.y;
        posj = uRect.xy + (bandUpright ? vec2(-zj.y, zj.x) : zj);
      }
      float weight = visibleTap(posj, prev, j, vec2(0.0));
      if (uShaped > 0.5) weight *= uTapW[j];
      prev = posj;
      if (weight > 0.0) {
        acc += weight * sampleLin(clamp((clamp(posj, vec2(0.0), uCssSize) * invCss) * srcScale, halfSrcPx, uvSrcMax));
        sum += weight;
      }
    }
    vec4 res = finishFlow(acc, sum, uv0Src);
    o = uApplyRim > 0.5 ? res * rimCov : res;
    return;
  }
  if (uChart == 1) {
    vec2 uhp = (cssPos - vec2(uRect.x, uUhp.x)) / uUhp.y;
    if (uhp.y <= 0.0001) {
      vec4 res = encodeOut(sampleLin(uv0Src));
      o = uApplyRim > 0.5 ? res * rimCov : res;
      return;
    }
    float wSum = 0.0;
    vec2 origin = vec2(uRect.x, uUhp.x);
    for (int j = 0; j < 24; j++) {
      if (j >= uTaps) break;
      vec2 posj = origin + uhpMobApplyF(uTapsMat[j], uhp) * uUhp.y;
      float weight = visibleTap(posj, prev, j, vec2(0.0, max(0.0, uUhp.x)));
      if (uShaped > 0.5) weight *= uTapW[j];
      prev = posj;
      if (weight > 0.0) {
        acc += weight * sampleLin(clamp((max(posj, vec2(0.0, uUhp.x)) * invCss) * srcScale, halfSrcPx, uvSrcMax));
        wSum += weight;
      }
    }
    vec4 res = finishFlow(acc, wSum, uv0Src);
    o = uApplyRim > 0.5 ? res * rimCov : res;
    return;
  }
  vec2 q = (cssPos - uRect.xy) / uRect.z;
  float r2 = dot(q, q);
  if (r2 >= 0.9995) {
    q *= inversesqrt(max(1e-8, r2)) * sqrt(0.9995);
    r2 = 0.9995;
  }
  float wSum = 0.0;
  // An uncropped disc stays inside its source rectangle under every isometry.
  vec2 inset = min(uRect.xy, uCssSize - uRect.xy);
  bool cropped = uRect.z > min(inset.x, inset.y);
  if (uRect.w == 0.0) {
    vec2 w = uChart == 2 ? (q / (1.0 + sqrt(max(0.0, 1.0 - r2)))) : uChart == 5 ? radialToW(q) : q;
    // With a complete disc and hardware linear filtering, all moments
    // contribute. Leave visibility and colour conversion out of this loop.
    if (!cropped && uSrcLinear > 0.5 && uSrcFlipY <= 0.5) {
      for (int j = 0; j < 24; j++) {
        if (j >= uTaps) break;
        ${discFlowPosition}
        float weight = uShaped > 0.5 ? uTapW[j] : 1.0;
        acc += weight * texture(uSrc, clamp((posj * invCss) * srcScale, halfSrcPx, uvSrcMax));
        wSum += weight;
      }
    } else {
      for (int j = 0; j < 24; j++) {
        if (j >= uTaps) break;
        ${discFlowTap}
      }
    }
  } else {
    float gain = uRadiusStep.x;
    for (int j = 0; j < 24; j++) {
      if (j >= uTaps) break;
      // Scale in the displayed chart before the inverse camera move.
      // A centred inner pass may re-enter the visible disc at later taps.
      vec2 qt = q * gain + uZoomOffset * (gain - 1.0);
      gain *= uRadiusStep.y;
      float rr = dot(qt, qt);
      if (rr >= 1.0) continue;
      vec2 w = uChart == 2 ? qt / (1.0 + sqrt(1.0 - rr)) : uChart == 5 ? radialToW(qt) : qt;
      ${discFlowTap}
    }
  }
  vec4 res = finishFlow(acc, wSum, uv0Src);
  o = uApplyRim > 0.5 ? res * rimCov : res;
}`;

export const BAKE_DISPLAY_UV_FS = GLSL_HDR + WALL_UBO_GLSL + `
` + H_SCREEN_UNIFORMS_GLSL + `
uniform mat3 uPicToDom;
uniform int uWallCount;
uniform int uMaxFoldSteps;
uniform float uInradiusCosh;
uniform int uCuspCount;
uniform mat3 uCuspInv[4];
uniform int uHasFunnel;
out vec4 o;
` + HYP_GLSL + FOLD_H_DISPLAY_GLSL + `
void main() {` + rimSetupH(false, false) + `
  vec3 q = foldHypQ(pos, uChart, uUhp, uCenter, uRpx, uPicToDom, uWallCount, uMaxFoldSteps, uInradiusCosh);
  vec2 uvDom = uHasFunnel != 0 ? ((toDisc(q) - uDomCenter) / (2.0 * uDomHalf) + 0.5) : zToUv(toDisc(q), uDomCenter, uDomHalf);
  float cuspPacked = -1.0;
  float cuspS = 0.0;
  if (uCuspCount > 0) {` + BEST_CUSP_SEARCH_GLSL + `
    if (bestC >= 0 && bestS > 0.60) {
      cuspPacked = float(bestC) + clamp(fract(bestX), 0.0, 0.99999);
      cuspS = bestS;
    }
  }
  o = vec4(uvDom, cuspPacked, cuspS);
}`;

export const DISPLAY_CACHED_H_FS = GLSL_HDR + `
uniform sampler2D uDye;
uniform sampler2D uDisplayUv;
` + H_SCREEN_UNIFORMS_GLSL + `
uniform float uDark;
uniform int uDyeRes;
uniform int uFilter;
uniform float uSimTime;
uniform float uUseMip;
` + CUSP_DISPLAY_UNIFORMS_GLSL + HYP_CHILD_UNIFORMS_GLSL + `
out vec4 o;
` + SCREEN_TO_QPIC_GLSL + SHADE_FLUID_GLSL + SAMPLE_CLAMPED_GLSL + CUSP_DISPLAY_GLSL + HYP_CHILD_SAMPLE_GLSL + HYP_RIM_FINISH_GLSL + `
void main() {` + rimSetupH(false, true) + `
  vec4 uvRec = texelFetch(uDisplayUv, ivec2(gl_FragCoord.xy), 0);
  float mag = uFilter == 0 ? viewMagFromUv(uvRec.xy, float(uDyeRes)) : 0.0;
  float ppt = uFilter == 0 ? viewPptFromUv(uvRec.xy, float(uDyeRes)) : 0.0;
  float lod = uUseMip > 0.5 ? hypConformalLod(pos, uChart, uUhp, uCenter, uRpx, uDpr, uvRec.xy, uDomCenter, uDomHalf, float(uDyeRes)) : 0.0;
  vec4 dye;
  if (uCuspCount > 0 && uvRec.z >= 0.0) {
    int cIdx = clamp(int(floor(uvRec.z)), 0, 3);
    float uCusp = clamp(uvRec.z - float(cIdx), 0.0, 0.99999);
    float bestS = uvRec.w;
    vec4 cInk = vec4(0.0);
    if (bestS < uCuspSRange.y) {
      float epsY = 0.5 / max(1.0, uCuspDyeSize.y);
      float vCusp = clamp((bestS - uCuspSRange.x) / max(1e-5, uCuspSRange.y - uCuspSRange.x), epsY, 1.0 - epsY);
      cInk = sampleCuspDye(cIdx, vec2(uCusp, vCusp), bestS) * smoothstep(uCuspSRange.y, uCuspSRange.y - 0.65, bestS);
    }
    float w = smoothstep(0.60, 0.95, bestS);
    gCuspWSum = w;
    gCuspWCount = 1.0;
    if (w >= 0.9999) {
      dye = cInk;
    } else {
      vec4 base = sampleDyeClampedLod(uDye, uvRec.xy, float(uDyeRes), uFilter, mag, ppt, uSimTime, lod, uUseMip);
      dye = mix(base, cInk, w);
    }
  } else {
    dye = sampleDyeClampedLod(uDye, uvRec.xy, float(uDyeRes), uFilter, mag, ppt, uSimTime, lod, uUseMip);
    if (uCuspCount < 0) { gCuspWCount = 1.0; dye = veilInkH(dye, uvRec.xy); }
  }
  gHypSparkUv = uvRec.xy;
  dye = applyHypChild(dye, pos, mag);
  float specMask = smoothstep(1.0, 3.0, -distRim * uDpr);
  float cuspShare = gCuspWCount > 0.0 ? clamp(gCuspWSum / gCuspWCount, 0.0, 1.0) : 0.0;
  o = applyHyperbolicRimAndMip(shadeFluidLod(dye, uDark, rimCov, rimSoft, 1.0, specMask, mag, lod), uvRec.xy, lod, distRim, rimCov, cuspShare, 0, 0);
}`;

// The Euclidean charts' picture is drawn by two shaders, DISPLAY_E_FS below and the charts' shutter
// (fluid-gl-render.js E_CHART_SHUT_FS, whose head the Riemann sheet's passes take too). What they write alike is written
// once, here: the uniforms they begin with, the screen's helpers, and the point of the chart under a pixel. Each shader
// comes out character for character as it was written before (the take-outs' fluid-06).
export const E_CHART_UNIFORMS_GLSL = `
uniform sampler2D uDye;
uniform vec2 uCenter;
uniform vec2 uSize;
uniform vec2 uInvPxScale;
uniform float uDark;
uniform vec2 uDomCenter;
uniform int uDyeRes;
uniform float uScaleE;
uniform vec4 uVi0;
uniform vec4 uVi1;
uniform vec4 uVi0p;
uniform vec4 uVi1p;
uniform float uZoomLogDelta; // Riemann only, log(current radius / previous radius)
uniform vec2 uZoomOffset;   // Riemann only, current centre minus pivot, sphere radii, Y up
` + E_SYM_UNIFORMS_GLSL.replace('uniform vec4 uSymA[12];\n', '') + `uniform int uFrieze;
uniform float uStripHalf;
`;
export const E_CHART_SCREEN_GLSL = RIEMANN_GLSL + `
// Reconstruct the visible hemisphere at the earlier radius. Negative z
// marks a pixel the disc did not yet cover. Never sample its far side.
vec3 radialPoint(vec2 xy) {
  float z2 = 1.0 - dot(xy, xy);
  return vec3(xy, z2 < 0.0 ? -1.0 : sqrt(max(0.0, z2)));
}
// One planar unit spans sqrt(|det(inv)|) periods in area-equivalent
// length. Use the actual draw buffer pixel, even in a reduced motion pass.
// The factor is common to every moment of an exposure at this pixel.
float riemannDyeScale(float z) {
  float density = sqrt(abs(uInv.x * uInv.w - uInv.y * uInv.z));
  return float(uDyeRes) * density * riemannPixel(uRpx, uInvPxScale, z, uEuclidParam.x);
}
// In a mixed gesture, change the radius before applying either rotation.
// A pixel first exposed at this frame's rim always gets its present ink.
bool zoomTap(vec3 screen, int j, inout float t, out vec3 q, out float scale) {
  float gain = exp(uZoomLogDelta * t);
  vec3 p = radialPoint(screen.xy * gain + uZoomOffset * (gain - 1.0));
  if (p.z < 0.0) {
    if (j > 0) return false;
    p = screen;
    t = 0.0;
    gain = 1.0;
  }
  q = normalize(mix(uRiemannT * p, uRiemannTPrev * p, t));
  scale = uUseMip > 0.5 ? riemannDyeScale(p.z) * gain : 0.0;
  return true;
}
float riemannLod(float tpp) {
  // Offset slightly so filaments stay crisp toward the pole while entering linear-light mips without a dark sRGB gap.
  return tpp > 1.4 ? max(0.0, log2(tpp) - 0.25) * smoothstep(1.4, 2.6, tpp) : 0.0;
}
vec2 screenPosE() { return vec2(gl_FragCoord.x * uInvPxScale.x, uSize.y - gl_FragCoord.y * uInvPxScale.y); }
vec2 xmOf(vec4 r0, vec4 r1, vec2 wp) { return vec2(r0.x * wp.x + r0.y * wp.y + r0.z, r1.x * wp.x + r1.y * wp.y + r1.z); }
bool applyFriezeRimE(float absY, float scale, bool allowDiscard, bool minSoft, inout float rimCov, inout float rimSoft) {
  float stripDist = absY - uStripHalf;
  float pxFade = max(0.03 * uStripHalf, 2.5 / max(1.0, scale));
  rimCov *= smoothstep(pxFade, -0.5 * pxFade, stripDist);
  if (allowDiscard && rimCov <= 0.002) return false;
  float sfF = smoothstep(0.0, 2.0 * pxFade, -stripDist);
  rimSoft = minSoft ? min(rimSoft, sfF) : sfF;
  return true;
}
`;
// The point of the chart under the pixel `pos`, in the lines of a main() that has declared pos and the floats rimCov,
// rimSoft, globeShade, specMask, localScale and infFade. It sets those, declares wp, pScreen, qRiem
// and xm (the point of the lattice), and lays a strip's rim over the pixel. Written at the shutter's depth;
// DISPLAY_E_FS takes it two spaces deeper, inside its branch of the charts.
export const E_CHART_UNPROJECT_GLSL = `  vec2 wp = vec2(0.0);
  vec3 pScreen = vec3(0.0, 0.0, 1.0), qRiem = vec3(0.0, 0.0, 1.0);
  if (uEuclidChart == 1 || uEuclidChart == 2) {
    float distRim = length(pos - uCenter) - uRpx;
    rimCov = clamp(0.5 - distRim * uDpr, 0.0, 1.0);
    if (rimCov <= 0.002) discard;
    rimSoft = smoothstep(0.0, 2.0, -distRim * uDpr);
    specMask = smoothstep(1.0, 3.0, -distRim * uDpr);
    vec2 u = vec2((pos.x - uCenter.x) / uRpx, -(pos.y - uCenter.y) / uRpx);
    float r2 = dot(u, u);
    if (uEuclidChart == 1) {
      if (r2 > 0.9994) { u *= inversesqrt(r2) * sqrt(0.9994); r2 = 0.9994; }
      float oneMinusR2 = max(6e-4, 1.0 - r2);
      wp = uEuclidParam.x * u * inversesqrt(oneMinusR2);
      localScale = (uRpx / max(1e-3, uEuclidParam.x)) * oneMinusR2;
      if (oneMinusR2 < 0.03) infFade = smoothstep(0.002, 0.030, oneMinusR2);
    } else {
      if (r2 >= 1.0) { u *= inversesqrt(r2) * 0.9999; r2 = dot(u, u); }
      pScreen = vec3(u, sqrt(max(0.0, 1.0 - r2)));
      globeShade = mix(0.80, 1.04, clamp(0.32 + 0.62 * pScreen.z + 0.14 * (-pScreen.x + pScreen.y), 0.0, 1.0));
      qRiem = uRiemannT * pScreen;
      float denom = riemannDenom(qRiem);
      wp = uEuclidParam.x * riemannPlane(qRiem, denom);
      localScale = (uRpx / max(1e-3, uEuclidParam.x)) * denom * (0.82 + 0.18 * pScreen.z);
    }
  } else if (uEuclidChart == 3) {
    vec2 d = vec2(pos.x - uCenter.x, -(pos.y - uCenter.y));
    float r = length(d);
    if (r < 2.0) discard;
    rimCov *= smoothstep(1.5, 3.0, r);
    float ringKappa = uEuclidParam.x;
    wp = vec2(ringKappa * atan(d.x, d.y), ringKappa * log(r / uEuclidParam.y));
    localScale = r / max(1e-3, ringKappa);
  }
  vec2 xm = xmOf(uVi0, uVi1, wp);
  if (uFrieze != 0 && !applyFriezeRimE(abs(xm.y), localScale, uEuclidChart != 2, uEuclidChart == 2, rimCov, rimSoft)) discard;`;

// The normal display and its shutter must look up the same fine dye. A ring
// uses the true translation of the ink (including Time + Color). The child
// evolves locally, so the two copies can differ slightly. Crossfade across
// their overlap, entirely inside the child’s full-weight interior.
export const E_CHILD_DYE_GLSL = `
vec4 applyChildDyeE(vec4 baseDye, vec2 xmW, float mag) {
  if (uChildRect.w > 0.001 && uChildDyeRes > 1.0) {
    vec2 cUv = (xmW - uChildRect.xy) * uChildRect.z;
    float shift = 0.0, weight = 0.0;
    if (uEuclidChart == 3) {
      float period = abs(uE1.x) * uChildRect.z;
      if (period > 0.0 && period < 0.85) {
        float dx = (fract((cUv.x - 0.5) / period + 0.5) - 0.5) * period;
        cUv.x = 0.5 + dx;
        float halfW = 0.5 * period;
        float overlap = min(0.05 * period, 0.425 - halfW);
        weight = 0.5 * smoothstep(halfW - overlap, halfW, abs(dx));
        shift = sign(dx) * period;
      }
    }
    if (cUv.x > 0.004 && cUv.x < 0.996 && cUv.y > 0.004 && cUv.y < 0.996) {
      float edge = smoothstep(0.004, 0.075, min(min(cUv.x, 1.0 - cUv.x), min(cUv.y, 1.0 - cUv.y)));
      vec4 childCol = childDyeAtE(cUv, mag);
      if (weight > 0.0) childCol = mix(childCol, childDyeAtE(cUv - vec2(shift, 0.0), mag), weight);
      return mix(baseDye, childCol, edge * uChildRect.w);
    }
  }
  return baseDye;
}
`;

export const DISPLAY_E_FS = GLSL_HDR + E_CHART_UNIFORMS_GLSL + `uniform int uFilter;
uniform vec3 uScreenToUvX;
uniform vec3 uScreenToUvY;
uniform vec3 uScreenToUvXp;
uniform vec3 uScreenToUvYp;
uniform int uSkipSymFold;
uniform float uOpen;
uniform int uTaps;
uniform float uTurn;
uniform vec3 uRosette;
uniform float uSimTime;
uniform sampler2D uChildDye;
uniform vec4 uChildRect; // (originX, originY, invSpan, blendWeight)
uniform float uChildDyeRes;
uniform float uRpx;
uniform float uDpr;
uniform int uEuclidChart;
uniform vec4 uEuclidParam;
uniform mat3 uRiemannT;
uniform mat3 uRiemannTPrev;
uniform float uUseMip;
uniform float uDstLinear;
out vec4 o;
` + SHADE_FLUID_GLSL + TAP_PHASE_GLSL + E_CHART_SCREEN_GLSL + LIN_MIP_HELPER_GLSL + `
vec4 sampleDyeChild(sampler2D tex, vec2 uv, float res, int filt, float mag) {
  float eps = 0.5 / max(1.0, res);
  vec2 lo = vec2(eps), hi = vec2(1.0 - eps);
  if (filt == 1) return clamp(textureLod(tex, clamp(uv, lo, hi), 0.0), vec4(0.0), vec4(1.0));
` + buildCatmull5TapGLSL({
  uvExpr: 'uv',
  resExpr: 'res',
  prepCoords: `  tc0 = clamp(tc0, lo, hi); tc3 = clamp(tc3, lo, hi); tc12 = clamp(tc12, lo, hi);`,
  sharpExpr: '0.28',
}) + `
  return clamp(resCol, vec4(0.0), vec4(1.0));
}
// A rosette is one square of the plane and no more: is this point of the lattice's own measure beyond it?
bool beyondRosette(vec2 uv) {
  return uRosette.x > 0.0 && max(abs(uv.x - 0.5), abs(uv.y - 0.5)) >= 0.5;
}
vec2 foldSymEWithSeam(vec2 uvLat, int frieze, out float seamFade) {
  vec2 bestUv = uvLat;
  seamFade = 1.0;
  if (uSymCount > 1) {
    float bestD2 = 1e9;
    float secondD2 = 1e9;
    for (int k = 0; k < 12; k++) {
      if (k >= uSymCount) break;
      vec4 M = uSymM[k];
      vec2 t = uSymT[k];
      vec2 uvk = vec2(M.x * uvLat.x + M.y * uvLat.y + t.x, M.z * uvLat.x + M.w * uvLat.y + t.y);
      uvk.x = fract(uvk.x);
      if (frieze == 0) uvk.y = fract(uvk.y);
      else uvk.y = clamp(uvk.y, 0.001, 0.999);
      vec2 duv = uvk - uDomCenter;
      duv.x -= floor(duv.x + 0.5);
      if (frieze == 0) duv.y -= floor(duv.y + 0.5);
      vec2 dc = duv.x * uE1 + duv.y * uE2;
      float d2 = dot(dc, dc);
      if (d2 < bestD2) {
        secondD2 = bestD2;
        bestD2 = d2;
        bestUv = uvk;
      } else if (d2 < secondD2) {
        secondD2 = d2;
      }
    }
    seamFade = smoothstep(0.0, 0.025, sqrt(max(0.0, secondD2)) - sqrt(max(0.0, bestD2)));
  }
  return bestUv;
}
vec4 sampleDyeE(sampler2D tex, vec2 uv, float res, int frieze, int filt, float mag, float ppt, float simTime, vec2 symUv, float seamFade) {
  float eps = 0.5 / res;
  bool useMip = uUseMip > 0.5 && uEuclidChart == 2 && ppt > 0.0 && ppt < 0.78;
  if (filt == 1 || (useMip && ppt <= 0.42)) {
    vec2 tc = frieze != 0 ? vec2(uv.x, clamp(uv.y, eps, 1.0 - eps)) : uv;
    return clamp(textureLod(tex, tc, useMip ? riemannLod(1.0 / ppt) : 0.0), vec4(0.0), vec4(1.0));
  }
` + buildCatmull5TapGLSL({
  uvExpr: 'uv',
  resExpr: 'res',
  prepCoords: `  if (frieze != 0) { float hi = 1.0 - eps; tc0.y = clamp(tc0.y, eps, hi); tc12.y = clamp(tc12.y, eps, hi); tc3.y = clamp(tc3.y, eps, hi); }`,
  sharpExpr: '0.28',
}) + `
  if (useMip) {
    vec4 area = clamp(textureLod(tex, uv, -log2(ppt)), vec4(0.0), vec4(1.0));
    resCol = mix(area, resCol, smoothstep(0.42, 0.78, ppt));
  }
  return clamp(resCol, vec4(0.0), vec4(1.0));
}
vec4 childDyeAtE(vec2 cUv, float mag) {
  return sampleDyeChild(uChildDye, cUv, uChildDyeRes, uFilter, mag);
}
` + E_CHILD_DYE_GLSL + `
vec4 sampleUvAndChildE(vec2 uvRaw, vec2 xmPos, int frieze, int filt, float mag, float ppt, float simTime, bool applyChild) {
  if (frieze == 0 && beyondRosette(uvRaw)) return vec4(0.0);
  vec2 uvl = frieze == 0 ? fract(uvRaw) : vec2(fract(uvRaw.x), clamp(uvRaw.y, 0.001, 0.999));
  float sf = 1.0;
  bool doSym = frieze == 0 ? (uSkipSymFold == 0) : (ppt > 1.35 || uSkipSymFold == 0);
  vec2 symUv = doSym ? foldSymEWithSeam(uvl, frieze, sf) : uvl;
  vec2 baseUv = uSkipSymFold != 0 ? uvl : symUv;
  vec4 tc = sampleDyeE(uDye, baseUv, float(uDyeRes), frieze, filt, mag, ppt, simTime, symUv, sf);
  return (applyChild && uChildRect.w > 0.001 && uChildDyeRes > 1.0) ? applyChildDyeE(tc, xmPos, mag) : tc;
}
vec4 evalDyeAtXm(vec2 xmPos, int frieze, int filt, float mag, float ppt, float simTime, bool applyChild) {
  vec2 uvRaw = vec2(uInv.x * xmPos.x + uInv.y * xmPos.y, uInv.z * xmPos.x + uInv.w * xmPos.y + (frieze != 0 ? 0.5 : 0.0));
  return sampleUvAndChildE(uvRaw, xmPos, frieze, filt, mag, ppt, simTime, applyChild);
}
vec4 evalTapE(vec2 xmJ, int frieze, int filt) {
  return evalDyeAtXm(xmJ, frieze, filt, 0.0, 0.0, 0.0, true);
}
vec4 sampleTapE(vec2 uvl, int frieze, int filt, vec2 xmJ) {
  float sf;
  vec2 su = uSkipSymFold != 0 ? uvl : foldSymEWithSeam(uvl, frieze, sf);
  vec4 tc = sampleDyeE(uDye, su, float(uDyeRes), frieze, filt, 0.0, 0.0, 0.0, su, 0.0);
  return uChildRect.w > 0.001 ? applyChildDyeE(tc, xmJ, 0.0) : tc;
}
void main() {
  float rimCov = 1.0, rimSoft = 1.0;
  int taps = uOpen > 0.0 ? min(uTaps, 8) : 0;
  float ph = taps > 1 ? tapPhase() : 0.0;
  vec4 dye = vec4(0.0);
  if (uEuclidChart != 0) {
    vec2 pos = screenPosE();
    float globeShade = 1.0, specMask = 1.0, localScale = max(1.0, uScaleE), infFade = 1.0;
` + E_CHART_UNPROJECT_GLSL.replace(/^(?=.)/gm, '  ') + `
    float invScalePx = 1.0 / max(1e-4, localScale * max(1.0, uDpr));
    float dyeScale = uEuclidChart == 2 ? riemannDyeScale(pScreen.z) : 0.0;
    float tppC = uEuclidChart == 2 ? dyeScale / riemannDenom(qRiem)
      : float(uDyeRes) * invScalePx * min(length(uInv.xy), length(uInv.zw));
    float magC = (taps <= 1 && uFilter == 0) ? 1.0 - smoothstep(0.22, 0.95, tppC) : 0.0;
    float pptC = (taps <= 1 && (uFilter == 0 || uUseMip > 0.5)) ? (1.0 / max(0.02, tppC)) : 0.0;
    bool useLinMipE = uEuclidChart == 2 && uFrieze == 0 && uRosette.x <= 0.0 && uHasLinMip > 0.5 && uUseMip > 0.5 && uOverlay <= 0.5;
    if (taps <= 1 && useLinMipE) {
      float lodC = riemannLod(tppC);
      if (lodC > 0.4) {
        vec2 uvRawC = vec2(uInv.x * xm.x + uInv.y * xm.y, uInv.z * xm.x + uInv.w * xm.y);
        vec2 uvMipC = fract(uvRawC);
        float sfMip = 1.0;
        vec2 baseUvMip = uSkipSymFold != 0 ? uvMipC : foldSymEWithSeam(uvMipC, 0, sfMip);
        vec4 mLin = textureLod(uLinMip, baseUvMip, max(0.0, lodC - uLinMipShift));
        float mipW = smoothstep(0.4, 1.4, lodC);
        if (uChildRect.w > 0.001 && uChildDyeRes > 1.0) {
          vec2 cUvC = (xm - uChildRect.xy) * uChildRect.z;
          if (cUvC.x > 0.004 && cUvC.x < 0.996 && cUvC.y > 0.004 && cUvC.y < 0.996) {
            float edgeC = smoothstep(0.004, 0.075, min(min(cUvC.x, 1.0 - cUvC.x), min(cUvC.y, 1.0 - cUvC.y)));
            mipW *= (1.0 - edgeC * uChildRect.w);
          }
        }
        vec3 groundS = ${fluidGroundGLSL()} * globeShade;
        vec3 mipLin = linMipOpticalLin(mLin, groundS);
        if (mipW >= 0.999) {
          vec3 col = mix(groundS, linToSrgb(mipLin), rimSoft);
          o = maybeLinearOut(vec4(col * rimCov, rimCov), uDstLinear);
          return;
        }
        if (mipW > 0.0) {
          dye = evalDyeAtXm(xm, 0, uFilter, magC, pptC, uSimTime, true);
          vec4 baseOut = shadeFluid(dye, uDark, rimCov, rimSoft, globeShade, specMask, magC);
          vec3 baseLin = srgbToLin(clamp(baseOut.rgb / max(1e-4, rimCov), 0.0, 1.0));
          vec3 col = mix(groundS, linToSrgb(mix(baseLin, mipLin, mipW)), rimSoft);
          o = maybeLinearOut(vec4(col * rimCov, rimCov), uDstLinear);
          return;
        }
      }
    }
    if (taps > 1) {
      if (uEuclidChart == 2) {
        vec3 qPrev = uRiemannTPrev * pScreen;
        int used = 0;
        vec3 lightAcc = vec3(0.0);
        vec3 groundS = ${fluidGroundGLSL()} * globeShade;
        for (int j = 0; j < 8; j++) {
          if (j >= taps) break;
          float tFrac = uOpen * (float(j) + ph) / float(taps);
          vec3 qJ;
          float scaleJ = dyeScale;
          if (uZoomLogDelta != 0.0) {
            if (!zoomTap(pScreen, j, tFrac, qJ, scaleJ)) break;
          } else qJ = normalize(mix(qRiem, qPrev, tFrac));
          float denomJ = riemannDenom(qJ);
          vec2 wpJ = uEuclidParam.x * riemannPlane(qJ, denomJ);
          float pptJ = uUseMip > 0.5 ? denomJ / scaleJ : 0.0;
          vec2 xmJ = mix(xmOf(uVi0, uVi1, wpJ), xmOf(uVi0p, uVi1p, wpJ), tFrac);
          vec4 dJ = evalDyeAtXm(xmJ, uFrieze, uFilter, 0.0, pptJ, 0.0, true);
          dye += dJ;
          if (useLinMipE) {
            float lodJ = riemannLod(scaleJ / denomJ);
            vec3 tapLin = srgbToLin(clamp(shadeFluid(dJ, uDark, 1.0, 1.0, globeShade, 0.0, 0.0).rgb, 0.0, 1.0));
            if (lodJ > 0.4) {
              vec2 uvRawJ = fract(vec2(uInv.x * xmJ.x + uInv.y * xmJ.y, uInv.z * xmJ.x + uInv.w * xmJ.y));
              float sfJ = 1.0;
              vec2 bUvJ = uSkipSymFold != 0 ? uvRawJ : foldSymEWithSeam(uvRawJ, 0, sfJ);
              vec4 mJ = textureLod(uLinMip, bUvJ, max(0.0, lodJ - uLinMipShift));
              float wJ = smoothstep(0.4, 1.4, lodJ);
              tapLin = mix(tapLin, linMipOpticalLin(mJ, groundS), wJ);
            }
            lightAcc += tapLin;
          }
          used++;
        }
        taps = max(1, used);
        if (useLinMipE) {
          vec3 col = mix(groundS, linToSrgb(lightAcc / float(taps)), rimSoft);
          o = maybeLinearOut(vec4(col * rimCov, rimCov), uDstLinear);
          return;
        }
      } else {
        vec2 xp = xmOf(uVi0p, uVi1p, wp);
        for (int j = 0; j < 8; j++) {
          if (j >= taps) break;
          dye += evalTapE(mix(xm, xp, uOpen * (float(j) + ph) / float(taps)), uFrieze, uFilter) * infFade;
        }
      }
      dye /= float(taps);
    } else {
      dye = evalDyeAtXm(xm, uFrieze, uFilter, magC, pptC, uSimTime, true) * infFade;
    }
    o = maybeLinearOut(shadeFluid(dye, uDark, rimCov, rimSoft, globeShade, specMask, magC), uDstLinear);
    return;
  }
  vec2 posW = screenPosE();
  vec2 wpW = (posW - uCenter) / vec2(uScaleE, -uScaleE);
  vec2 xm = xmOf(uVi0, uVi1, wpW);
  if (uFrieze == 0) {
    vec2 uv0 = vec2(uScreenToUvX.x * gl_FragCoord.x + uScreenToUvX.y * gl_FragCoord.y + uScreenToUvX.z, uScreenToUvY.x * gl_FragCoord.x + uScreenToUvY.y * gl_FragCoord.y + uScreenToUvY.z);
    float magE = (taps <= 1 && uFilter == 0) ? viewMagFromUv(uv0, float(uDyeRes)) : 0.0;
    float pptE = (taps <= 1 && uFilter == 0) ? viewPptFromUv(uv0, float(uDyeRes)) : 0.0;
    if (taps > 1) {
      vec2 xmP = xmOf(uVi0p, uVi1p, wpW);
      vec2 uvP = vec2(uScreenToUvXp.x * gl_FragCoord.x + uScreenToUvXp.y * gl_FragCoord.y + uScreenToUvXp.z, uScreenToUvYp.x * gl_FragCoord.x + uScreenToUvYp.y * gl_FragCoord.y + uScreenToUvYp.z);
      float wTap = 0.0;
      vec2 d0 = uv0 - vec2(0.5), dP = uvP - vec2(0.5);
      float r0 = length(d0), rP = length(dP);
      float dAng = (uRosette.x > 0.0 && r0 > 1e-5 && rP > 1e-5) ? atan(d0.x * dP.y - d0.y * dP.x, dot(d0, dP)) : 0.0;
      float rRatio = r0 > 1e-5 ? (rP / r0) : 1.0;
      for (int j = 0; j < 8; j++) {
        if (j >= taps) break;
        float tFrac = uOpen * (float(j) + ph) / float(taps);
        vec2 uvRaw;
        if (uRosette.x > 0.0) {
          float angJ = clamp(dAng * tFrac, -1.35, 1.35);
          float cJ = cos(angJ), sJ = sin(angJ);
          uvRaw = vec2(0.5) + mix(1.0, rRatio, tFrac) * vec2(cJ * d0.x - sJ * d0.y, sJ * d0.x + cJ * d0.y);
        } else {
          uvRaw = mix(uv0, uvP, tFrac);
        }
        if (beyondRosette(uvRaw)) continue;
        dye += sampleTapE(fract(uvRaw), 0, uFilter, mix(xm, xmP, tFrac));
        wTap += 1.0;
      }
      dye = wTap > 0.0 ? (dye / wTap) : vec4(0.0);
    } else {
      dye = sampleUvAndChildE(uv0, xm, 0, uFilter, magE, pptE, uSimTime, true);
    }
    o = maybeLinearOut(shadeFluid(dye, uDark, 1.0, 1.0, 1.0, 1.0, magE), uDstLinear);
    return;
  }
  if (!applyFriezeRimE(abs(xm.y), uScaleE, true, false, rimCov, rimSoft)) discard;
  float magF = 0.0;
  if (taps > 1) {
    vec2 xp = xmOf(uVi0p, uVi1p, wpW);
    float pxFade = 1.5 / max(1.0, uScaleE);
    for (int j = 0; j < 8; j++) {
      if (j >= taps) break;
      vec2 xj = mix(xm, xp, uOpen * (float(j) + ph) / float(taps));
      float edgeMask = smoothstep(pxFade, -0.5 * pxFade, abs(xj.y) - uStripHalf);
      if (edgeMask <= 1e-4) continue;
      vec2 uvl = vec2(fract(uInv.x * xj.x + uInv.y * xj.y), clamp(uInv.z * xj.x + uInv.w * xj.y + 0.5, 0.001, 0.999));
      dye += sampleTapE(uvl, 1, uFilter, xj) * edgeMask;
    }
    dye /= float(taps);
  } else {
    vec2 uvRaw = vec2(uInv.x * xm.x + uInv.y * xm.y, clamp(uInv.z * xm.x + uInv.w * xm.y + 0.5, 0.001, 0.999));
    magF = uFilter == 0 ? viewMagFromUv(uvRaw, float(uDyeRes)) : 0.0;
    float pptF = uFilter == 0 ? viewPptFromUv(uvRaw, float(uDyeRes)) : 0.0;
    dye = sampleUvAndChildE(uvRaw, xm, 1, uFilter, magF, pptF, uSimTime, true);
  }
  o = maybeLinearOut(shadeFluid(dye, uDark, rimCov, rimSoft, 1.0, 1.0, magF), uDstLinear);
}`;

export const FLUID_SHADERS = Object.freeze({
  QUAD_VS,
  DISPLAY_VS,
  BAKE_FOLD_LUT_FS,
  REMAP_FS,
  SPLAT_VEL_FS,
  SPLAT_DYE_FS,
  BATCH_SPLAT_VEL_FS,
  BATCH_SPLAT_DYE_FS,
  SYNC_VEL_FS,
  SYNC_DYE_FS,
  CURL_FS,
  VORTICITY_FS,
  DIVERGENCE_FS,
  CLEAR_PRESSURE_FS,
  PRESSURE_FS,
  GRAD_SUB_FS,
  ADVECT_VEL_FS,
  ADVECT_DYE_FS,
  MACCORMACK_DYE_FS,
  SEEP_DYE_FS,
  DISPLAY_H_FS,
  DISPLAY_H_FAST_FS,
  FLOW_FLUID_H_FS,
  BAKE_DISPLAY_UV_FS,
  DISPLAY_CACHED_H_FS,
  DISPLAY_E_FS,
  uboName: 'WallBlock',
  splatUboName: 'SplatBlock',
  maxWalls: MAX_FLUID_WALLS,
  maxSplatCopies: MAX_SPLAT_COPIES,
  maxBatchCopies: MAX_BATCH_COPIES,
  maxBatchJets: MAX_BATCH_JETS,
});

/** The sparks' shaders (kept apart from FLUID_SHADERS, whose count the tests of the fluid's own passes hold). */
export const SPARK_SHADERS = Object.freeze({ SPARK_UPDATE_FS, SPARK_DRAW_VS, SPARK_DRAW_FS, SPARK_FADE_FS, SPARK_LIT_FS });
