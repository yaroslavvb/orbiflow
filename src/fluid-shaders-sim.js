// fluid-shaders-sim.js — GLSL ES 3.00 simulation shaders & shared math snippets for fluid-gl.js.

import { MAX_FLUID_WALLS } from './domain-capacity.js';
import { QUAD_VS } from './gl-utils.js';
import {
  GLSL_HDR, WALL_UBO_GLSL, HYP_MINKOWSKI_GLSL, clampVelGLSL, blendInkIntoCurGLSL,
  buildCatmull5TapGLSL, buildSeep8TapGLSL, worstWallGLSL, overWallXYGLSL,
  E_SYM_MATS_GLSL, E_SYM_UNIFORMS_GLSL,
} from './fluid-shaders-common.js';
export { QUAD_VS, WALL_UBO_GLSL };

export { MAX_FLUID_WALLS };
export const MAX_SPLAT_COPIES = 12;
export const MAX_BATCH_COPIES = 80;
export const MAX_BATCH_JETS = 12;

export const SPARK_N = 512;
export const SPARK_EMITTERS = 40;
export const SPECK_N = 48;

export const ROSETTE_GLSL = `
uniform vec3 uRosette;
float rosetteFlow(vec2 uv) {
  float r = length(uv - 0.5);
  return r >= uRosette.x ? 0.0 : 1.0 - 0.12 * smoothstep(uRosette.y, uRosette.x, r);
}
float rosetteInk(vec2 uv) {
  float r = length(uv - 0.5);
  if (r >= uRosette.x) return 0.0;
  float s = clamp((r - uRosette.y) / max(1e-4, uRosette.x - uRosette.y), 0.0, 1.0);
  return 1.0 - uRosette.z * s * s;
}
`;

export const HYP_GLSL = HYP_MINKOWSKI_GLSL;

const SAMPLE_IDX_GLSL = `
ivec2 sampleIdx(ivec2 c, int mode, int frieze, int res) {
  if (mode == 1) {
    int x = c.x - res * int(floor(float(c.x) / float(res)));
    int y = frieze != 0 ? clamp(c.y, 0, res - 1) : (c.y - res * int(floor(float(c.y) / float(res))));
    return ivec2(x, y);
  }
  return clamp(c, ivec2(0), ivec2(res - 1));
}`;

export const COLOR_TWIST_GLSL = `
uniform int uColorSym;
uniform mat3 uInk;
uniform mat3 uInkInv;
vec3 inkTwist(vec3 rgb, int code) {
  if (code <= 0 || code > 5) return rgb;
  ivec3 p = code == 1 ? ivec3(1, 0, 2) : code == 2 ? ivec3(0, 2, 1) : code == 3 ? ivec3(1, 2, 0) : code == 4 ? ivec3(2, 0, 1) : ivec3(2, 1, 0);
  vec3 w = uInkInv * rgb;
  return uInk[p.x] * w.x + uInk[p.y] * w.y + uInk[p.z] * w.z;
}
int foldCode(vec4 f) {
  return int(f.w * 16.0 + 0.5);
}`;

const WORST_WALL_GLSL = worstWallGLSL('worstWallSim') + overWallXYGLSL('overWallSim');

function euclidVoronoiGLSL(refExpr, clampY = false) {
  const yOp = clampY ? 'uvk.y = clamp(uvk.y, 0.001, 0.999);' : 'uvk.y = fract(uvk.y);';
  return `
    vec2 bestUv = uv;
    float bestD2 = 1e9;
    int bestK = 0;
    for (int k = 0; k < 12; k++) {
      if (k >= uSymCount) break;
      vec4 M = uSymM[k];
      vec2 t = uSymT[k];
      vec2 uvk = vec2(M.x * uv.x + M.y * uv.y + t.x, M.z * uv.x + M.w * uv.y + t.y);
      uvk.x = fract(uvk.x);
      if (uFrieze == 0) uvk.y = fract(uvk.y);
      else uvk.y = clamp(uvk.y, 0.001, 0.999);
      vec2 duv = uvk - (${refExpr});
      duv.x -= floor(duv.x + 0.5);
      if (uFrieze == 0) duv.y -= floor(duv.y + 0.5);
      vec2 dc = duv.x * uE1 + duv.y * uE2;
      float d2 = dot(dc, dc);
      if (d2 < bestD2) { bestD2 = d2; bestUv = uvk; bestK = k; }
    }${clampY ? ` // ${yOp}` : ''}`;
}

const FOLD_SIM_PREAMBLE_GLSL = `
  ivec2 ij = ivec2(gl_FragCoord.xy);
  vec2 uv = gl_FragCoord.xy / float(uRes);
  bool isFolded = false;
  vec4 fSim = vec4(0.0);
  if (uFuseSync != 0) {
    fSim = texelFetch(uFoldSim, ij, 0);
    if (fSim.x < -1.5) { o = vec4(0.0, 0.0, 0.0, 1.0); return; }
    if (dot(fSim.zw, fSim.zw) >= 0.25) { isFolded = true; uv = vec2(abs(fSim.x), fSim.y); }
  }`;

function unrotateSimVelGLSL(v = 'vel') {
  return `  if (isFolded) {
    float sigma = fSim.x < 0.0 ? -1.0 : 1.0;
    ${v} = vec2(fSim.z * ${v}.x + fSim.w * ${v}.y, sigma * (-fSim.w * ${v}.x + fSim.z * ${v}.y));
  }`;
}

export const BAKE_FOLD_LUT_FS = GLSL_HDR + WALL_UBO_GLSL + `
uniform int uMode;
uniform int uWallCount;
uniform int uMaxFoldSteps;
uniform float uInradiusCosh;
uniform vec2 uDomCenter;
uniform vec2 uDomHalf;
uniform vec2 uE1;
uniform vec2 uE2;
` + E_SYM_MATS_GLSL + `uniform vec4 uSymA[12];
uniform int uRes;
uniform int uIsVel;
out vec4 o;` + HYP_GLSL + WORST_WALL_GLSL + `
void main() {
  vec2 uv = gl_FragCoord.xy / float(uRes);
  if (uMode == 1) {
    if (uSymCount <= 1) { o = uIsVel == 0 ? vec4(uv, 1.0, 0.0) : vec4(uv, 0.0, 0.0); return; }` +
    euclidVoronoiGLSL('vec2(0.1731, 0.3147)') + `
    if (bestK == 0) { o = uIsVel == 0 ? vec4(uv, 1.0, 0.0) : vec4(uv, 0.0, 0.0); return; }
    if (uIsVel == 0) { o = vec4(bestUv, 0.0, 0.0); return; }
    vec4 A = uSymA[bestK];
    float detA = A.x * A.w - A.y * A.z;
    float uIn = max(1e-4, bestUv.x);
    vec2 cs = vec2(A.x, A.z);
    float clen = length(cs);
    cs = clen > 1e-6 ? cs / clen : vec2(1.0, 0.0);
    o = vec4(detA < 0.0 ? -uIn : uIn, bestUv.y, cs.x, cs.y);
    return;
  }
  vec2 z = uvToZ(uv, uDomCenter, uDomHalf);
  float r2Raw = dot(z, z);
  if (r2Raw >= 0.996) z *= inversesqrt(r2Raw) * sqrt(0.996);
  vec3 q = fromDisc(z);
  mat3 Mfold = mat3(1.0);
  float detSign = 1.0;
  int steps = 0;
  ivec3 perm = ivec3(0, 1, 2);
  for (int step = 0; step < 48; step++) {
    if (step >= uMaxFoldSteps || q.z <= uInradiusCosh) break;
    int best = worstWallSim(q);
    if (best < 0) break;
    if (uIsVel == 0) {
      q = overWallSim(q, best);
      int sw = int(uWallInv0[best].w + 0.5);
      if (sw == 1) perm = perm.yxz;
      else if (sw == 2) perm = perm.xzy;
    } else {
      mat3 Ginv = mat3(uWallInv0[best].xyz, uWallInv1[best].xyz, uWallInv2[best].xyz);
      q = Ginv * q;
      q.z = sqrt(1.0 + q.x * q.x + q.y * q.y);
      Mfold = Ginv * Mfold;
      detSign *= uWallW[best].w;
    }
    steps++;
  }
  if (uIsVel == 0) {
    if (steps == 0) { o = vec4(uv, 1.0, 0.0); return; }
    vec2 uvIn = zToUv(toDisc(q), uDomCenter, uDomHalf);
    int code = perm.x == 0 ? (perm.y == 2 ? 2 : 0) : perm.x == 1 ? (perm.y == 0 ? 1 : 3) : (perm.y == 0 ? 4 : 5);
    o = vec4(uvIn, 0.0, float(code) / 16.0);
    return;
  }
  if (steps == 0) {
    ivec2 ij = ivec2(gl_FragCoord.xy);
    bool onBorder = (ij.x == 0 || ij.x == uRes - 1 || ij.y == 0 || ij.y == uRes - 1);
    o = (r2Raw >= 0.94 || onBorder) ? vec4(-2.0, 0.0, 0.0, 0.0) : vec4(uv, 0.0, 0.0);
    return;
  }
  vec2 zIn = toDisc(q);
  vec2 uvIn = zToUv(zIn, uDomCenter, uDomHalf);
  vec3 w1 = Mfold * e1Vec(z);
  vec2 cs = vec2(mdot(w1, e1Vec(zIn)), mdot(w1, e2Vec(zIn)));
  float clen = length(cs);
  cs = clen > 1e-6 ? cs / clen : vec2(1.0, 0.0);
  o = vec4(detSign < 0.0 ? -uvIn.x : uvIn.x, uvIn.y, cs.x, cs.y);
}`;

const REMAP_CATMULL_GLSL = buildCatmull5TapGLSL({
  uvExpr: 'uv',
  resExpr: 'res',
  prepCoords: `  vec2 lo = vec2(0.5 / res), hi = vec2(1.0 - 0.5 / res);`,
  sample: (c) => `textureLod(tex, clamp(${c}, lo, hi), 0.0)`,
});

export const REMAP_FS = GLSL_HDR + WALL_UBO_GLSL + `
uniform sampler2D uSrc;
uniform sampler2D uOldFoldDye;
uniform float uOldInradiusCosh;
uniform int uWallCount;
uniform int uMaxFoldSteps;
uniform vec2 uNewDomCenter;
uniform vec2 uNewDomHalf;
uniform vec2 uOldDomCenter;
uniform vec2 uOldDomHalf;
uniform int uRes;
uniform int uIsVel;
uniform int uMode;
uniform vec4 uEuclidU;
uniform mat3 uRemapM;
uniform mat3 uRemapInv;
out vec4 o;` + HYP_GLSL + WORST_WALL_GLSL + `
vec4 sampleDyeCrispClamp(sampler2D tex, vec2 uv, float res) {
` + REMAP_CATMULL_GLSL + `
  return clamp(resCol, vec4(0.0), vec4(1.0));
}
void main() {
  if (uMode == 1) {
    if (uIsVel == 2) {
      vec4 s = texelFetch(uSrc, ivec2(gl_FragCoord.xy), 0);
      if (s.z >= 1.0e5) { o = s; return; }
      vec2 nuv = fract(vec2(uEuclidU.x * s.x + uEuclidU.y * s.y, uEuclidU.z * s.x + uEuclidU.w * s.y));
      o = vec4(nuv, s.z, s.w);
      return;
    }
    vec2 uv = gl_FragCoord.xy / float(uRes);
    vec2 oldUv = fract(vec2(uEuclidU.x * uv.x + uEuclidU.y * uv.y, uEuclidU.z * uv.x + uEuclidU.w * uv.y));
    o = texture(uSrc, oldUv);
    return;
  }
  if (uIsVel == 2) {
    vec4 s = texelFetch(uSrc, ivec2(gl_FragCoord.xy), 0);
    if (s.z >= 1.0e5) { o = s; return; }
    vec3 qs = uRemapInv * fromDisc(uvToZ(s.xy, uOldDomCenter, uOldDomHalf));
    qs.z = sqrt(1.0 + qs.x * qs.x + qs.y * qs.y);
    for (int step = 0; step < 48; step++) {
      if (step >= uMaxFoldSteps) break;
      int best = worstWallSim(qs);
      if (best < 0) break;
      qs = overWallSim(qs, best);
    }
    vec2 uf = (toDisc(qs) - uNewDomCenter) / (2.0 * uNewDomHalf) + 0.5;
    if (uf.x < 0.0 || uf.x > 1.0 || uf.y < 0.0 || uf.y > 1.0) { o = vec4(0.5, 0.5, 1.0e4, s.w); return; }
    o = vec4(clamp(uf, 0.001, 0.999), s.z, s.w);
    return;
  }
  vec2 uv = gl_FragCoord.xy / float(uRes);
  vec2 zNew = uvToZ(uv, uNewDomCenter, uNewDomHalf);
  float r2 = dot(zNew, zNew);
  if (r2 >= 0.996) zNew *= inversesqrt(r2) * sqrt(0.996);
  vec3 q = uRemapM * fromDisc(zNew);
  q.z = sqrt(1.0 + q.x * q.x + q.y * q.y);
  if (uIsVel == 0) {
    if (q.z <= uOldInradiusCosh) {
      o = sampleDyeCrispClamp(uSrc, zToUv(toDisc(q), uOldDomCenter, uOldDomHalf), float(uRes));
      return;
    }
    vec2 uv1 = (toDisc(q) - uOldDomCenter) / (2.0 * uOldDomHalf) + 0.5;
    if (uv1.x >= 0.002 && uv1.x <= 0.998 && uv1.y >= 0.002 && uv1.y <= 0.998) {
      vec4 f = texture(uOldFoldDye, uv1);
      o = sampleDyeCrispClamp(uSrc, f.z > 0.5 ? uv1 : f.xy, float(uRes));
      return;
    }
  }
  mat3 Mfold = uRemapM;
  float detSign = determinant(uRemapM) < 0.0 ? -1.0 : 1.0;
  for (int step = 0; step < 48; step++) {
    if (step >= uMaxFoldSteps || q.z <= uOldInradiusCosh) break;
    int best = worstWallSim(q);
    if (best < 0) break;
    if (uIsVel == 0) {
      q = overWallSim(q, best);
    } else {
      mat3 Ginv = mat3(uWallInv0[best].xyz, uWallInv1[best].xyz, uWallInv2[best].xyz);
      q = Ginv * q;
      q.z = sqrt(1.0 + q.x * q.x + q.y * q.y);
      Mfold = Ginv * Mfold;
      detSign *= uWallW[best].w;
    }
  }
  vec2 zOld = toDisc(q);
  vec2 uvOld = zToUv(zOld, uOldDomCenter, uOldDomHalf);
  if (uIsVel == 0) { o = sampleDyeCrispClamp(uSrc, uvOld, float(uRes)); return; }
  vec2 u = texture(uSrc, uvOld).xy;
  vec3 w1 = Mfold * e1Vec(zNew);
  vec2 cs = vec2(mdot(w1, e1Vec(zOld)), mdot(w1, e2Vec(zOld)));
  float clen = length(cs);
  cs = clen > 1e-6 ? cs / clen : vec2(1.0, 0.0);
  o = vec4(cs.x * u.x + cs.y * u.y, detSign * (-cs.y * u.x + cs.x * u.y), 0.0, 1.0);
}`;

const SPLAT_TEXSIZE_GLSL = `
  float avgH = 0.5 * (uDomHalf.x + uDomHalf.y);
  float texSize = uMode == 1
    ? max(length(uE1), length(uE2)) / float(uRes)
    : (2.0 * avgH / float(uRes)) * lamH(uv, uDomCenter, uDomHalf);`;

const SIM_GRID_UNIFORMS_GLSL = `uniform int uMode;
uniform int uRes;
uniform vec2 uDomCenter;
uniform vec2 uDomHalf;`;

const SIM_INV_UNIFORMS_GLSL = SIM_GRID_UNIFORMS_GLSL + `\nuniform vec4 uInv;`;

const DYE_STEP_UNIFORMS_GLSL = `uniform sampler2D uVelocity;
uniform sampler2D uDye;
uniform sampler2D uFoldDye;
uniform int uFuseSync;
` + SIM_INV_UNIFORMS_GLSL + `
uniform int uFrieze;
uniform float uDt;
uniform float uDissip;
uniform float uSeepRate;
uniform float uSeepCap;
uniform int uSeepReach;
// (1: a surface's own piece, whose ink ends at a round edge about its middle; 2: a piece of several copies, "Time + Color",
// whose ink ends where the display's veil does, at one distance from the cuff on every copy: fluid-veil.js)
uniform int uHasFunnel;
uniform sampler2D uVeil;`;

const nbr4GLSL = (type, p, tex, swiz, wrap = v => v) => `
  ${type} ${p}L = ${wrap(`texture(${tex}, uv - vec2(h, 0.0))${swiz}`)};
  ${type} ${p}R = ${wrap(`texture(${tex}, uv + vec2(h, 0.0))${swiz}`)};
  ${type} ${p}B = ${wrap(`texture(${tex}, uv - vec2(0.0, h))${swiz}`)};
  ${type} ${p}T = ${wrap(`texture(${tex}, uv + vec2(0.0, h))${swiz}`)};`;

const LAMH_4NBR_GLSL = `
    vec2 uvLo = vec2(0.5 * h), uvHi = vec2(1.0 - 0.5 * h);
    float lL = lamH(clamp(uv - vec2(h, 0.0), uvLo, uvHi), uDomCenter, uDomHalf);
    float lR = lamH(clamp(uv + vec2(h, 0.0), uvLo, uvHi), uDomCenter, uDomHalf);
    float lB = lamH(clamp(uv - vec2(0.0, h), uvLo, uvHi), uDomCenter, uDomHalf);
    float lT = lamH(clamp(uv + vec2(0.0, h), uvLo, uvHi), uDomCenter, uDomHalf);`;

const SPLAT_SYMS_UNIFORMS_GLSL = `uniform sampler2D uTarget;
` + SIM_GRID_UNIFORMS_GLSL + `
uniform vec2 uE1;
uniform vec2 uE2;
uniform vec3 uSplatQ[12];
uniform int uSplatCount;
uniform float uSplatRadius;
uniform vec2 uSplatUV;
` + E_SYM_MATS_GLSL + `uniform float uStripHalf;`;

const splatSymLoopGLSL = (accumLine, extraUniforms = '') => `
  for (int k = 0; k < 12; k++) {
    if (k >= uSymCount) break;
    vec4 M = uSymM[k]; vec2 t = uSymT[k];${extraUniforms}
    vec2 uvSym = vec2(M.x * uSplatUV.x + M.y * uSplatUV.y + t.x, M.z * uSplatUV.x + M.w * uSplatUV.y + t.y);
    uvSym.x = fract(uvSym.x);
    if (uFrieze == 0) uvSym.y = fract(uvSym.y);
    vec2 duv = uv - uvSym;
    duv.x -= floor(duv.x + 0.5);
    if (uFrieze == 0) duv.y -= floor(duv.y + 0.5);
    vec2 d = duv.x * uE1 + duv.y * uE2;
    ${accumLine}
  }`;

export const SPLAT_VEL_FS = GLSL_HDR + SPLAT_SYMS_UNIFORMS_GLSL + `
uniform vec2 uSplatV[12];
uniform vec2 uSplatVelE;
uniform vec4 uSymA[12];
out vec4 o;` + HYP_GLSL + `
void main() {
  vec2 uv = gl_FragCoord.xy / float(uRes);
  vec2 vel = texture(uTarget, uv).xy;` + SPLAT_TEXSIZE_GLSL + `
  float rEff = max(uSplatRadius, 1.15 * texSize), r2Inv = 1.0 / max(1e-6, rEff * rEff);
  if (uMode == 1) {` + splatSymLoopGLSL(
    `vel += exp(-dot(d, d) * r2Inv) * vec2(A.x * uSplatVelE.x + A.y * uSplatVelE.y, A.z * uSplatVelE.x + A.w * uSplatVelE.y);`,
    ' vec4 A = uSymA[k];'
  ) + `
    if (uFrieze != 0) vel *= smoothstep(0.0, 0.08, uv.y) * smoothstep(1.0, 0.92, uv.y);
  } else {
    vec2 z = uvToZ(uv, uDomCenter, uDomHalf);
    if (dot(z, z) < 0.996) {
      vec3 q = fromDisc(z);
      for (int i = 0; i < 12; i++) {
        if (i >= uSplatCount) break;
        vec3 qk = uSplatQ[i];
        float ch = q.z * qk.z - q.x * qk.x - q.y * qk.y;
        vel += exp(-2.0 * max(0.0, ch - 1.0) * r2Inv) * uSplatV[i];
      }
    }
  }
` + clampVelGLSL('vel') + `
  o = vec4(vel, 0.0, 1.0);
}`;

export const SPLAT_DYE_FS = GLSL_HDR + SPLAT_SYMS_UNIFORMS_GLSL + `
uniform vec3 uSplatColor;
uniform float uSplatHard;
out vec4 o;` + HYP_GLSL + `
float splatW(float x) {
  return uSplatHard > 0.5 ? 1.0 - smoothstep(0.42, 1.0, x) : exp(-x);
}
void main() {
  vec2 uv = gl_FragCoord.xy / float(uRes);
  vec4 cur = texture(uTarget, uv);` + SPLAT_TEXSIZE_GLSL + `
  float rEff = max(uSplatRadius, 0.85 * texSize), r2Inv = 1.0 / max(1e-6, rEff * rEff), wSum = 0.0;
  if (uMode == 1) {` + splatSymLoopGLSL('wSum += splatW(dot(d, d) * r2Inv);') + `
    wSum = min(1.2, wSum);
    if (uFrieze != 0) wSum *= smoothstep(0.0, 0.05, uv.y) * smoothstep(1.0, 0.95, uv.y);
  } else {
    vec2 z = uvToZ(uv, uDomCenter, uDomHalf);
    if (dot(z, z) < 0.996) {
      vec3 q = fromDisc(z);
      for (int i = 0; i < 12; i++) {
        if (i >= uSplatCount) break;
        vec3 qk = uSplatQ[i];
        float ch = q.z * qk.z - q.x * qk.x - q.y * qk.y;
        wSum += splatW(2.0 * max(0.0, ch - 1.0) * r2Inv);
      }
      wSum = min(1.2, wSum);
    }
  }
` + blendInkIntoCurGLSL('wSum', 'uSplatColor', 'uSplatHard') + `
  o = cur;
}`;

export const SPLAT_UBO_GLSL = `
layout(std140) uniform SplatBlock {
  vec4 uBatchQ[${MAX_BATCH_COPIES}];
  vec4 uBatchV[${MAX_BATCH_COPIES}];
  vec4 uJetColor[${MAX_BATCH_JETS}];
  vec4 uJetRange[${MAX_BATCH_JETS}];
};`;

const BATCH_COMMON_UNIFORMS_GLSL = GLSL_HDR + SPLAT_UBO_GLSL + `
uniform sampler2D uTarget;
` + SIM_GRID_UNIFORMS_GLSL + `
uniform int uJetCount;
uniform int uFuseSync;
uniform vec2 uE1;
uniform vec2 uE2;
uniform int uFrieze;
uniform float uStripHalf;`;

export const BATCH_SPLAT_VEL_FS = BATCH_COMMON_UNIFORMS_GLSL + `
uniform sampler2D uFoldSim;
uniform int uBatchCount;
out vec4 o;` + HYP_GLSL + `
void main() {
  ivec2 ij = ivec2(gl_FragCoord.xy);
  vec2 uv = gl_FragCoord.xy / float(uRes);
  vec4 fSim = vec4(0.0);
  bool isFolded = false;
  if (uMode == 1) {
    if (uFuseSync != 0) {
      fSim = texelFetch(uFoldSim, ij, 0);
      if (dot(fSim.zw, fSim.zw) >= 0.25) isFolded = true;
    }
    vec2 uvDom = isFolded ? vec2(abs(fSim.x), fSim.y) : uv;
    vec2 vel = isFolded ? texture(uTarget, uvDom).xy : texelFetch(uTarget, ij, 0).xy;
    float minR = 1.15 * max(length(uE1), length(uE2)) / float(uRes);
    for (int i = 0; i < ${MAX_BATCH_COPIES}; i++) {
      if (i >= uBatchCount) break;
      vec4 bq = uBatchQ[i];
      float rEff = max(bq.z, minR);
      vec2 duv = uvDom - bq.xy;
      duv.x -= floor(duv.x + 0.5);
      if (uFrieze == 0) duv.y -= floor(duv.y + 0.5);
      vec2 d = duv.x * uE1 + duv.y * uE2;
      float arg = dot(d, d) / max(1e-6, rEff * rEff);
      if (arg < 14.0) vel += exp(-arg) * uBatchV[i].xy;
    }
    if (uFrieze != 0) vel *= smoothstep(0.0, 0.08, uvDom.y) * smoothstep(1.0, 0.92, uvDom.y);
` + clampVelGLSL('vel') + unrotateSimVelGLSL('vel') + `
    o = vec4(vel, 0.0, 1.0);
    return;
  }
  fSim = texelFetch(uFoldSim, ij, 0);
  if (fSim.x < -1.5) { o = vec4(0.0, 0.0, 0.0, 1.0); return; }
  isFolded = uFuseSync != 0 && dot(fSim.zw, fSim.zw) >= 0.25;
  vec2 uvDom = isFolded ? vec2(abs(fSim.x), fSim.y) : uv;
  vec2 vel = isFolded ? texture(uTarget, uvDom).xy : texelFetch(uTarget, ij, 0).xy;
  vec2 z = uvToZ(uvDom, uDomCenter, uDomHalf);
  if (dot(z, z) < 0.996) {
    float avgH = 0.5 * (uDomHalf.x + uDomHalf.y);
    float minR = 1.15 * (2.0 * avgH / float(uRes)) * lamH(uvDom, uDomCenter, uDomHalf);
    vec3 q = fromDisc(z);
    for (int i = 0; i < ${MAX_BATCH_COPIES}; i++) {
      if (i >= uBatchCount) break;
      vec4 bq = uBatchQ[i];
      float rEff = max(bq.w, minR);
      float ch = q.z * bq.z - q.x * bq.x - q.y * bq.y;
      float arg = 2.0 * max(0.0, ch - 1.0) / max(1e-6, rEff * rEff);
      if (arg < 14.0) vel += exp(-arg) * uBatchV[i].xy;
    }
  }
` + clampVelGLSL('vel') + unrotateSimVelGLSL('vel') + `
  o = vec4(vel, 0.0, 1.0);
}`;

export const BATCH_SPLAT_DYE_FS = BATCH_COMMON_UNIFORMS_GLSL + `
uniform sampler2D uFoldDye;
out vec4 o;` + HYP_GLSL + COLOR_TWIST_GLSL + `
float batchSplatW(float arg, float hard) {
  if (hard > 0.5) return arg < 1.0 ? (1.0 - smoothstep(0.42, 1.0, arg)) : 0.0;
  return arg < 14.0 ? exp(-arg) : 0.0;
}
void main() {
  ivec2 ij = ivec2(gl_FragCoord.xy);
  vec2 uv = gl_FragCoord.xy / float(uRes);
  vec4 f = texelFetch(uFoldDye, ij, 0);
  bool isInterior = uFuseSync == 0 || f.z > 0.5;
  vec2 uvDom = isInterior ? uv : f.xy;
  vec4 cur = isInterior ? texelFetch(uTarget, ij, 0) : texture(uTarget, uvDom);
  if (uMode == 1) {
    float minR = 0.85 * max(length(uE1), length(uE2)) / float(uRes);
    float friezeMask = uFrieze != 0 ? (smoothstep(0.0, 0.05, uvDom.y) * smoothstep(1.0, 0.95, uvDom.y)) : 1.0;
    for (int j = 0; j < ${MAX_BATCH_JETS}; j++) {
      if (j >= uJetCount) break;
      vec4 jr = uJetRange[j];
      int iStart = int(jr.x + 0.5), iEnd = int(jr.y + 0.5);
      float r2Inv = 1.0 / max(1e-6, max(jr.w, minR) * max(jr.w, minR));
      float isHard = uJetColor[j].w, wSum = 0.0;
      for (int i = iStart; i < iEnd && i < ${MAX_BATCH_COPIES}; i++) {
        vec2 duv = uvDom - uBatchQ[i].xy;
        duv.x -= floor(duv.x + 0.5);
        if (uFrieze == 0) duv.y -= floor(duv.y + 0.5);
        vec2 d = duv.x * uE1 + duv.y * uE2;
        wSum += batchSplatW(dot(d, d) * r2Inv, isHard);
      }
      wSum = min(1.2, wSum) * friezeMask;
      if (wSum > 1e-5) {
` + blendInkIntoCurGLSL('wSum', 'uJetColor[j].rgb', 'isHard') + `
      }
    }
    o = cur;
    return;
  }
  vec2 z = uvToZ(uvDom, uDomCenter, uDomHalf);
  if (dot(z, z) < 0.996) {
    float avgH = 0.5 * (uDomHalf.x + uDomHalf.y);
    float minR = 0.85 * (2.0 * avgH / float(uRes)) * lamH(uvDom, uDomCenter, uDomHalf);
    vec3 q = fromDisc(z);
    for (int j = 0; j < ${MAX_BATCH_JETS}; j++) {
      if (j >= uJetCount) break;
      vec4 jr = uJetRange[j];
      int iStart = int(jr.x + 0.5), iEnd = int(jr.y + 0.5);
      float r2Inv = 1.0 / max(1e-6, max(jr.w, minR) * max(jr.w, minR));
      float isHard = uJetColor[j].w;
      if (uColorSym != 0) {
        float wOf[6];
        for (int c = 0; c < 6; c++) wOf[c] = 0.0;
        for (int i = iStart; i < iEnd && i < ${MAX_BATCH_COPIES}; i++) {
          vec3 qk = uBatchQ[i].xyz;
          float arg = 2.0 * max(0.0, q.z * qk.z - q.x * qk.x - q.y * qk.y - 1.0) * r2Inv;
          wOf[clamp(int(uBatchV[i].w + 0.5), 0, 5)] += batchSplatW(arg, isHard);
        }
        for (int c = 0; c < 6; c++) {
          if (wOf[c] > 1e-5) {
` + blendInkIntoCurGLSL('min(1.2, wOf[c])', 'inkTwist(uJetColor[j].rgb, c)', 'isHard') + `
          }
        }
        continue;
      }
      float wSum = 0.0;
      for (int i = iStart; i < iEnd && i < ${MAX_BATCH_COPIES}; i++) {
        vec3 qk = uBatchQ[i].xyz;
        float arg = 2.0 * max(0.0, q.z * qk.z - q.x * qk.x - q.y * qk.y - 1.0) * r2Inv;
        wSum += batchSplatW(arg, isHard);
      }
      if (wSum > 1e-5) {
` + blendInkIntoCurGLSL('min(1.2, wSum)', 'uJetColor[j].rgb', 'isHard') + `
      }
    }
  }
  if (uColorSym != 0 && !isInterior) cur.rgb = inkTwist(cur.rgb, foldCode(f));
  o = cur;
}`;

export const SYNC_VEL_FS = GLSL_HDR + `
uniform sampler2D uVelocity;
uniform sampler2D uFoldSim;
uniform int uMode;
uniform int uRes;
` + E_SYM_MATS_GLSL + `uniform vec4 uSymA[12];
out vec4 o;` + ROSETTE_GLSL + `
void main() {
  ivec2 ij = ivec2(gl_FragCoord.xy);
  if (uMode == 1) {
    vec2 uv = gl_FragCoord.xy / float(uRes);
    vec2 sumV = vec2(0.0);
    for (int k = 0; k < 12; k++) {
      if (k >= uSymCount) break;
      vec4 M = uSymM[k], A = uSymA[k];
      vec2 t = uSymT[k];
      vec2 uvk = vec2(M.x * uv.x + M.y * uv.y + t.x, M.z * uv.x + M.w * uv.y + t.y);
      uvk.x = fract(uvk.x);
      uvk.y = uFrieze == 0 ? fract(uvk.y) : clamp(uvk.y, 0.001, 0.999);
      vec2 vk = (k == 0) ? texelFetch(uVelocity, ij, 0).xy : texture(uVelocity, uvk).xy;
      sumV += vec2(A.x * vk.x + A.z * vk.y, A.y * vk.x + A.w * vk.y);
    }
    vec2 outV = sumV / float(max(1, uSymCount));
    if (uFrieze != 0) outV *= smoothstep(0.0, 0.08, uv.y) * smoothstep(1.0, 0.92, uv.y);
    if (uRosette.x > 0.0) outV *= rosetteFlow(uv);
    o = vec4(outV, 0.0, 1.0);
    return;
  }
  vec4 f = texelFetch(uFoldSim, ij, 0);
  if (dot(f.zw, f.zw) < 0.25) {
    o = f.x < -1.5 ? vec4(0.0, 0.0, 0.0, 1.0) : texelFetch(uVelocity, ij, 0);
    return;
  }
  float sigma = f.x < 0.0 ? -1.0 : 1.0;
  vec2 u = texture(uVelocity, vec2(abs(f.x), f.y)).xy;
  o = vec4(f.z * u.x + f.w * u.y, sigma * (-f.w * u.x + f.z * u.y), 0.0, 1.0);
}`;

export const SYNC_DYE_FS = GLSL_HDR + `
uniform sampler2D uDye;
uniform sampler2D uFoldDye;
uniform int uMode;
uniform int uRes;
uniform vec2 uDomCenter;
uniform vec2 uE1;
uniform vec2 uE2;
` + E_SYM_MATS_GLSL + `out vec4 o;` + ROSETTE_GLSL + COLOR_TWIST_GLSL + `
void main() {
  ivec2 ij = ivec2(gl_FragCoord.xy);
  if (uMode == 1) {
    vec2 uv = gl_FragCoord.xy / float(uRes);` +
    euclidVoronoiGLSL('uDomCenter') + `
    vec4 col = (bestK == 0) ? texelFetch(uDye, ij, 0) : textureLod(uDye, bestUv, 0.0);
    if (uFrieze != 0) col *= smoothstep(0.0, 0.05, uv.y) * smoothstep(1.0, 0.95, uv.y);
    if (uRosette.x > 0.0) col *= rosetteInk(uv);
    o = col;
    return;
  }
  vec4 f = texelFetch(uFoldDye, ij, 0);
  if (f.z > 0.5) { o = texelFetch(uDye, ij, 0); return; }
  o = textureLod(uDye, f.xy, 0.0);
  if (uColorSym != 0) o.rgb = inkTwist(o.rgb, foldCode(f));
}`;

export const CURL_FS = GLSL_HDR + `
uniform sampler2D uVelocity;
` + SIM_INV_UNIFORMS_GLSL + `
out vec4 o;` + HYP_GLSL + `
void main() {
  vec2 uv = gl_FragCoord.xy / float(uRes);
  float h = 1.0 / float(uRes);` + nbr4GLSL('vec2', 'v', 'uVelocity', '.xy') + `
  float curl;
  if (uMode == 1) {
    vec2 dvdu = 0.5 * (vR - vL), dvdv = 0.5 * (vT - vB);
    curl = (uInv.x * dvdu.y + uInv.z * dvdv.y) - (uInv.y * dvdu.x + uInv.w * dvdv.x);
  } else {` + LAMH_4NBR_GLSL + `
    float lC = lamH(uv, uDomCenter, uDomHalf);
    float avgH = 0.5 * (uDomHalf.x + uDomHalf.y);
    curl = 0.5 * ((avgH / max(1e-4, uDomHalf.x)) * (lR * vR.y - lL * vL.y) - (avgH / max(1e-4, uDomHalf.y)) * (lT * vT.x - lB * vB.x)) / (lC * lC);
  }
  o = vec4(curl, 0.0, 0.0, 1.0);
}`;

export const VORTICITY_FS = GLSL_HDR + `
uniform sampler2D uVelocity;
uniform sampler2D uCurl;
uniform sampler2D uFoldSim;
uniform int uMode;
uniform int uRes;
uniform int uFuseSync;
uniform vec2 uDomHalf;
uniform vec4 uInv;
uniform float uCurlStrength;
uniform float uVelSmooth;
uniform float uDt;
out vec4 o;
void main() {` + FOLD_SIM_PREAMBLE_GLSL + `
  float h = 1.0 / float(uRes);
  float cC = texture(uCurl, uv).x;` + nbr4GLSL('float', 'c', 'uCurl', '.x', v => `abs(${v})`) + `
  vec2 g = 0.5 * vec2(cR - cL, cT - cB);
  float avgH = 0.5 * (uDomHalf.x + uDomHalf.y);
  vec2 grad = uMode == 1
    ? vec2(uInv.x * g.x + uInv.z * g.y, uInv.y * g.x + uInv.w * g.y)
    : g * vec2(avgH / max(1e-4, uDomHalf.x), avgH / max(1e-4, uDomHalf.y));
  vec2 force = vec2(grad.y, -grad.x);
  float len = length(force);
  force = (len > 1e-6 ? force / len : vec2(0.0)) * (uCurlStrength * cC * uDt);
  vec2 vel = texture(uVelocity, uv).xy + force;
  if (uVelSmooth > 1e-4) {
    vec2 vL = texture(uVelocity, uv - vec2(h, 0.0)).xy;
    vec2 vR = texture(uVelocity, uv + vec2(h, 0.0)).xy;
    vec2 vB = texture(uVelocity, uv - vec2(0.0, h)).xy;
    vec2 vT = texture(uVelocity, uv + vec2(0.0, h)).xy;
    vel = mix(vel, 0.25 * (vL + vR + vB + vT), clamp(uVelSmooth, 0.0, 0.25));
  }
` + clampVelGLSL('vel') + unrotateSimVelGLSL('vel') + `
  o = vec4(vel, 0.0, 1.0);
}`;

export const DIVERGENCE_FS = GLSL_HDR + `
uniform sampler2D uVelocity;
` + SIM_INV_UNIFORMS_GLSL + `
out vec4 o;` + HYP_GLSL + `
void main() {
  vec2 uv = gl_FragCoord.xy / float(uRes);
  float h = 1.0 / float(uRes);` + nbr4GLSL('vec2', 'v', 'uVelocity', '.xy') + `
  float div;
  if (uMode == 1) {
    float uL = uInv.x * vL.x + uInv.y * vL.y, uR = uInv.x * vR.x + uInv.y * vR.y;
    float vBv = uInv.z * vB.x + uInv.w * vB.y, vTv = uInv.z * vT.x + uInv.w * vT.y;
    div = 0.5 * ((uR - uL) + (vTv - vBv));
  } else {` + LAMH_4NBR_GLSL + `
    float avgH = 0.5 * (uDomHalf.x + uDomHalf.y);
    div = 0.5 * ((avgH / max(1e-4, uDomHalf.x)) * (lR * vR.x - lL * vL.x) + (avgH / max(1e-4, uDomHalf.y)) * (lT * vT.y - lB * vB.y));
  }
  o = vec4(div, 0.0, 0.0, 1.0);
}`;

export const CLEAR_PRESSURE_FS = GLSL_HDR + `
uniform sampler2D uPressure;
uniform int uRes;
uniform float uValue;
out vec4 o;
void main() {
  o = vec4(uValue * texelFetch(uPressure, ivec2(gl_FragCoord.xy), 0).x, 0.0, 0.0, 1.0);
}`;

export const PRESSURE_FS = GLSL_HDR + `
uniform sampler2D uPressure;
uniform sampler2D uDivergence;
uniform sampler2D uFoldSim;
uniform int uMode;
uniform int uRes;
uniform int uFuseSync;
uniform float uPrevScale;
uniform vec2 uDomHalf;
uniform vec3 uGinv;
out vec4 o;
void main() {
  ivec2 ij = ivec2(gl_FragCoord.xy);
  vec2 uv = gl_FragCoord.xy / float(uRes);
  float h = 1.0 / float(uRes);
  if (uMode != 1 || uFuseSync != 0) {
    vec4 f = texelFetch(uFoldSim, ij, 0);
    if (dot(f.zw, f.zw) >= 0.25) {
      o = vec4(uPrevScale * texture(uPressure, vec2(abs(f.x), f.y)).x, 0.0, 0.0, 1.0);
      return;
    }
    if (uMode != 1 && f.x < -1.5) { o = vec4(0.0, 0.0, 0.0, 1.0); return; }
  }` + nbr4GLSL('float', 'p', 'uPressure', '.x') + `
  float div = texelFetch(uDivergence, ij, 0).x;
  if (uMode == 1) {
    float diag = 0.0;
    if (abs(uGinv.y) > 1e-6) {
      float pTR = texture(uPressure, uv + vec2(h, h)).x, pTL = texture(uPressure, uv + vec2(-h, h)).x;
      float pBR = texture(uPressure, uv + vec2(h, -h)).x, pBL = texture(uPressure, uv + vec2(-h, -h)).x;
      diag = 0.5 * uGinv.y * (pTR - pTL - pBR + pBL);
    }
    o = vec4((uPrevScale * (uGinv.x * (pR + pL) + uGinv.z * (pT + pB) + diag) - div) / max(1e-6, 2.0 * (uGinv.x + uGinv.z)), 0.0, 0.0, 1.0);
    return;
  }
  float avgH = 0.5 * (uDomHalf.x + uDomHalf.y);
  float sx = avgH / max(1e-4, uDomHalf.x), sy = avgH / max(1e-4, uDomHalf.y);
  float sx2 = sx * sx, sy2 = sy * sy;
  float pC = uPrevScale * texelFetch(uPressure, ij, 0).x;
  float p = (uPrevScale * (sx2 * (pL + pR) + sy2 * (pB + pT)) - div) / max(1e-6, 2.0 * (sx2 + sy2));
  o = vec4(mix(pC, p, 0.85), 0.0, 0.0, 1.0);
}`;

export const GRAD_SUB_FS = GLSL_HDR + `
uniform sampler2D uPressure;
uniform sampler2D uVelocity;
uniform sampler2D uFoldSim;
uniform int uFuseSync;
` + SIM_INV_UNIFORMS_GLSL + `
out vec4 o;` + HYP_GLSL + `
void main() {` + FOLD_SIM_PREAMBLE_GLSL + `
  float h = 1.0 / float(uRes);
  vec2 vel = texture(uVelocity, uv).xy;` + nbr4GLSL('float', 'p', 'uPressure', '.x') + `
  vec2 grad = 0.5 * vec2(pR - pL, pT - pB);
  if (uMode == 1) {
    vel -= vec2(uInv.x * grad.x + uInv.z * grad.y, uInv.y * grad.x + uInv.w * grad.y);
  } else {
    float avgH = 0.5 * (uDomHalf.x + uDomHalf.y);
    vel -= vec2(grad.x * (avgH / max(1e-4, uDomHalf.x)), grad.y * (avgH / max(1e-4, uDomHalf.y))) / lamH(uv, uDomCenter, uDomHalf);
  }
` + clampVelGLSL('vel') + unrotateSimVelGLSL('vel') + `
  o = vec4(vel, 0.0, 1.0);
}`;

export const ADVECT_VEL_FS = GLSL_HDR + `
uniform sampler2D uVelocity;
uniform sampler2D uFoldSim;
uniform int uFuseSync;
` + SIM_INV_UNIFORMS_GLSL + `
uniform int uFrieze;
uniform float uDt;
uniform float uDissip;
out vec4 o;` + HYP_GLSL + ROSETTE_GLSL + `
void main() {` + FOLD_SIM_PREAMBLE_GLSL + `
  vec2 vel = texture(uVelocity, uv).xy;
  vec2 outV;
  if (uMode == 1) {
    vec2 vUv = vec2(uInv.x * vel.x + uInv.y * vel.y, uInv.z * vel.x + uInv.w * vel.y);
    vec2 uvPrev = uv - uDt * vUv;
    if (uFrieze != 0) uvPrev.y = clamp(uvPrev.y, 0.001, 0.999);
    outV = uDissip * texture(uVelocity, uvPrev).xy;
    if (uFuseSync != 0 && uFrieze != 0) outV *= smoothstep(0.0, 0.08, uv.y) * smoothstep(1.0, 0.92, uv.y);
    if (uFuseSync != 0 && uRosette.x > 0.0) outV *= rosetteFlow(gl_FragCoord.xy / float(uRes));
  } else {
    float lC = lamH(uv, uDomCenter, uDomHalf);
    vec2 uvPrev = clamp(uv - (uDt / (2.0 * uDomHalf * lC)) * vel, 0.001, 0.999);
    outV = uDissip * texture(uVelocity, uvPrev).xy;
  }
` + clampVelGLSL('outV') + unrotateSimVelGLSL('outV') + `
  o = vec4(outV, 0.0, 1.0);
}`;

const DYE_FOLD_PREAMBLE_GLSL = `
  ivec2 ij = ivec2(gl_FragCoord.xy);
  vec2 uv = gl_FragCoord.xy / float(uRes);
  ivec2 seepIj = ij;
  bool isHome = true;
  int twist = 0;
  if (uFuseSync != 0) {
    vec4 fDye = texelFetch(uFoldDye, ij, 0);
    if (fDye.z <= 0.5) {
      isHome = false;
      uv = fDye.xy;
      twist = foldCode(fDye);
      seepIj = clamp(ivec2(floor(uv * float(uRes))), ivec2(0), ivec2(uRes - 1));
    }
  }
  vec2 vel = texture(uVelocity, uv).xy;`;

function dyePostGLSL(seepTex) {
  return buildSeep8TapGLSL({
    outVar: 'outC',
    tapFn: (off) => `texelFetch(${seepTex}, sampleIdx(seepIj + ${off}, uMode, uFrieze, uRes), 0)`,
  }) + `
  if (uMode == 1 && uFuseSync != 0 && uFrieze != 0) {
    outC *= smoothstep(0.0, 0.05, uv.y) * smoothstep(1.0, 0.95, uv.y);
  }
  if (uMode == 1 && uFuseSync != 0 && uRosette.x > 0.0) outC *= rosetteInk(gl_FragCoord.xy / float(uRes));
  if (uMode == 0 && uHasFunnel == 2) outC *= smoothstep(0.0, 0.1, textureLod(uVeil, uv, 0.0).r);
  else if (uMode == 0 && uHasFunnel != 0) {
    vec2 zF = uvToZ(uv, uDomCenter, uDomHalf);
    float fMask = smoothstep(0.935, 0.84, dot(zF, zF));
    if (isHome) fMask *= smoothstep(0.002, 0.025, min(min(uv.x, 1.0 - uv.x), min(uv.y, 1.0 - uv.y)));
    outC *= fMask;
  }
  if (uColorSym != 0 && twist > 0) outC.rgb = inkTwist(outC.rgb, twist);
  o = outC;`;
}

export const ADVECT_DYE_FS = GLSL_HDR + DYE_STEP_UNIFORMS_GLSL + `
out vec4 o;` + HYP_GLSL + ROSETTE_GLSL + SAMPLE_IDX_GLSL + COLOR_TWIST_GLSL + `
void main() {` + DYE_FOLD_PREAMBLE_GLSL + `
  vec2 stepUv = uMode == 1 ? (uDt * vec2(uInv.x * vel.x + uInv.y * vel.y, uInv.z * vel.x + uInv.w * vel.y)) : ((uDt / (2.0 * uDomHalf * lamH(uv, uDomCenter, uDomHalf))) * vel);
  vec2 uvPrev = uMode == 1 ? (uv - stepUv) : clamp(uv - stepUv, 0.001, 0.999);
  if (uMode == 1 && uFrieze != 0) uvPrev.y = clamp(uvPrev.y, 0.001, 0.999);
  vec4 outC = uDissip * textureLod(uDye, uvPrev, 0.0);
  outC = clamp(outC, vec4(0.0), vec4(1.0));
` + dyePostGLSL('uDye') + `
}`;

export const MACCORMACK_DYE_FS = GLSL_HDR + DYE_STEP_UNIFORMS_GLSL + `
uniform sampler2D uDyeHat;
out vec4 o;` + HYP_GLSL + ROSETTE_GLSL + SAMPLE_IDX_GLSL + COLOR_TWIST_GLSL + `
void main() {` + DYE_FOLD_PREAMBLE_GLSL + `
  vec2 stepUv = uMode == 1 ? (uDt * vec2(uInv.x * vel.x + uInv.y * vel.y, uInv.z * vel.x + uInv.w * vel.y)) : ((uDt / (2.0 * uDomHalf * lamH(uv, uDomCenter, uDomHalf))) * vel);
  vec2 uvBack = uMode == 1 ? (uv - stepUv) : clamp(uv - stepUv, 0.001, 0.999);
  vec2 uvFwd = uMode == 1 ? (uv + stepUv) : clamp(uv + stepUv, 0.001, 0.999);
  if (uMode == 1 && uFrieze != 0) {
    uvBack.y = clamp(uvBack.y, 0.001, 0.999);
    uvFwd.y = clamp(uvFwd.y, 0.001, 0.999);
  }
  vec4 phiCorr = texture(uDyeHat, uv) + 0.5 * (textureLod(uDye, uv, 0.0) - texture(uDyeHat, uvFwd));
  ivec2 b0 = ivec2(floor(uvBack * float(uRes) - 0.5));
  vec4 s00 = texelFetch(uDye, sampleIdx(b0, uMode, uFrieze, uRes), 0);
  vec4 s10 = texelFetch(uDye, sampleIdx(b0 + ivec2(1, 0), uMode, uFrieze, uRes), 0);
  vec4 s01 = texelFetch(uDye, sampleIdx(b0 + ivec2(0, 1), uMode, uFrieze, uRes), 0);
  vec4 s11 = texelFetch(uDye, sampleIdx(b0 + ivec2(1, 1), uMode, uFrieze, uRes), 0);
  vec4 cMin = min(min(s00, s10), min(s01, s11)), cMax = max(max(s00, s10), max(s01, s11));
  vec4 outC = uDissip * clamp(phiCorr, cMin, cMax);
  outC = clamp(outC, vec4(0.0), vec4(1.0));
` + dyePostGLSL('uDyeHat') + `
}`;

export const SEEP_DYE_FS = GLSL_HDR + `
uniform sampler2D uDye;
uniform sampler2D uFoldDye;
uniform int uMode;
uniform int uRes;
uniform int uFrieze;
uniform int uFuseSync;
uniform float uRate;
uniform float uCap;
uniform int uReach;
out vec4 o;` + SAMPLE_IDX_GLSL + `
vec4 tap(ivec2 c) {
  return texelFetch(uDye, sampleIdx(c, uMode, uFrieze, uRes), 0);
}
void main() {
  ivec2 ij = ivec2(gl_FragCoord.xy);
  bool folded = false;
  vec2 uvFold = vec2(0.0);
  if (uFuseSync != 0) {
    vec4 fDye = texelFetch(uFoldDye, ij, 0);
    if (fDye.z <= 0.5) {
      folded = true;
      uvFold = fDye.xy;
      ij = clamp(ivec2(floor(uvFold * float(uRes))), ivec2(0), ivec2(uRes - 1));
    }
  }
  vec4 cur = folded ? textureLod(uDye, uvFold, 0.0) : texelFetch(uDye, ij, 0);
` + buildSeep8TapGLSL({
    outVar: 'cur',
    reachVar: 'uReach',
    rateVar: 'uRate',
    capVar: 'uCap',
    earlyReturn: 'o = cur; return;',
    tapFn: (off) => `tap(ij + ${off})`,
  }) + `
  if (uMode == 1 && uFuseSync != 0 && uFrieze != 0) {
    float v = gl_FragCoord.y / float(uRes);
    cur *= smoothstep(0.0, 0.05, v) * smoothstep(1.0, 0.95, v);
  }
  o = cur;
}`;
