// fluid-shaders-splat.js — The passes that lay splats, a push and a spot of ink each, into the piece's flow and ink: one splat to a
// pass (SPLAT_VEL_FS, SPLAT_DYE_FS), or all of a step's jets in one (BATCH_SPLAT_VEL_FS, BATCH_SPLAT_DYE_FS).

import {
  GLSL_HDR, HYP_MINKOWSKI_GLSL, SPLAT_W_GLSL, NARROW_INK_GLSL, INK_WAY_GLSL, clampVelGLSL, blendInkIntoCurGLSL, E_SYM_MATS_GLSL, COLOR_TWIST_GLSL, INK_CODES,
  FOLD_DYE_GLSL, SIM_GRID_UNIFORMS_GLSL, unrotateSimVelGLSL,
} from './fluid-shaders-common.js';
import { SHEET_RANGE_GLSL } from './fluid-sheets.js';

// (the copies of one splat; and of a batch, the copies of all its jets together, and the jets)
export const MAX_SPLAT_COPIES = 12;
export const MAX_BATCH_COPIES = 80;
export const MAX_BATCH_JETS = 12;

// How long a texel is on the surface (texSize): a splat is no narrower than about one.
const SPLAT_TEXSIZE_GLSL = `
  float avgH = 0.5 * (uDomHalf.x + uDomHalf.y);
  float texSize = uMode == 1
    ? max(length(uE1), length(uE2)) / float(uRes)
    : (2.0 * avgH / float(uRes)) * lamH(uv, uDomCenter, uDomHalf);`;

const SPLAT_SYMS_UNIFORMS_GLSL = `uniform sampler2D uTarget;
` + SIM_GRID_UNIFORMS_GLSL + `
uniform vec2 uE1;
uniform vec2 uE2;
uniform vec3 uSplatQ[12];
uniform int uSplatCount;
uniform float uSplatRadius;
uniform vec2 uSplatUV;
` + E_SYM_MATS_GLSL + `uniform float uStripHalf;`;

// `accumLine` for every image of the splat by the cell's symmetries: d is the way from the image to the texel.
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

// (the same on the disc: `ch` is the cosh of how far the copy is; `after`: what is done with the sum)
const splatDiscLoopGLSL = (accumLine, after = '') => `
    vec2 z = uvToZ(uv, uDomCenter, uDomHalf);
    if (dot(z, z) < 0.996) {
      vec3 q = fromDisc(z);
      for (int i = 0; i < 12; i++) {
        if (i >= uSplatCount) break;
        vec3 qk = uSplatQ[i];
        float ch = q.z * qk.z - q.x * qk.x - q.y * qk.y;
        ${accumLine}
      }${after ? `\n      ${after}` : ''}
    }`;

// One splat's push, at every copy of it: on the plane by the cell's symmetries, on the disc by the copies it is handed.
export const SPLAT_VEL_FS = GLSL_HDR + SPLAT_SYMS_UNIFORMS_GLSL + `
uniform vec2 uSplatV[12];
uniform vec2 uSplatVelE;
uniform vec4 uSymA[12];
out vec4 o;` + HYP_MINKOWSKI_GLSL + `
void main() {
  vec2 uv = gl_FragCoord.xy / float(uRes);
  vec2 vel = texture(uTarget, uv).xy;` + SPLAT_TEXSIZE_GLSL + `
  float rEff = max(uSplatRadius, 1.15 * texSize), r2Inv = 1.0 / max(1e-6, rEff * rEff);
  if (uMode == 1) {` + splatSymLoopGLSL(
    `vel += exp(-dot(d, d) * r2Inv) * vec2(A.x * uSplatVelE.x + A.y * uSplatVelE.y, A.z * uSplatVelE.x + A.w * uSplatVelE.y);`,
    ' vec4 A = uSymA[k];'
  ) + `
    if (uFrieze != 0) vel *= smoothstep(0.0, 0.08, uv.y) * smoothstep(1.0, 0.92, uv.y);
  } else {${splatDiscLoopGLSL('vel += exp(-2.0 * max(0.0, ch - 1.0) * r2Inv) * uSplatV[i];')}
  }
` + clampVelGLSL('vel') + `
  o = vec4(vel, 0.0, 1.0);
}`;

// One splat's spot of ink, soft or with an edge, laid over what is there.
export const SPLAT_DYE_FS = GLSL_HDR + SPLAT_SYMS_UNIFORMS_GLSL + `
uniform vec3 uSplatColor;
uniform float uSplatHard;
uniform vec2 uSplatLong[12];             // (by what each copy of a narrow nozzle is longer than wide: asRound)
out vec4 o;` + HYP_MINKOWSKI_GLSL + SPLAT_W_GLSL + NARROW_INK_GLSL + INK_WAY_GLSL + `
float splatW(float x) { return splatW(x, uSplatHard); }
void main() {
  vec2 uv = gl_FragCoord.xy / float(uRes);
  vec4 cur = texture(uTarget, uv);` + SPLAT_TEXSIZE_GLSL + `
  float rEff = max(uSplatRadius, 0.85 * texSize), r2Inv = 1.0 / max(1e-9, rEff * rEff), wSum = 0.0, times = inkTimes(uSplatHard, uSplatRadius, rEff);
  vec2 way = inkWay(uv);
  if (uMode == 1) {` + splatSymLoopGLSL('wSum += times > 1.0 ? spotAlong(d, way, uSplatLong[k], r2Inv) : splatW(dot(d, d) * r2Inv);') + `
    wSum = min(1.2, wSum);
    if (uFrieze != 0) wSum *= smoothstep(0.0, 0.05, uv.y) * smoothstep(1.0, 0.95, uv.y);
  } else {${splatDiscLoopGLSL('wSum += times > 1.0 ? spotAlong(lineOnDisc(qk, z), way, uSplatLong[i], r2Inv) : splatW(2.0 * max(0.0, ch - 1.0) * r2Inv);', 'wSum = min(1.2, wSum);')}
  }
` + blendInkIntoCurGLSL('wSum', 'uSplatColor', 'uSplatHard', '  ', 'times') + `
  o = cur;
}`;

const SPLAT_UBO_GLSL = `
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

// The pushes of all of a step's jets at once, and the same flow in every copy of the piece (uFuseSync). Where the piece has sheets the copies are packed sheet by sheet (SHEET_RANGE_GLSL, fluid-sheets.js).
export const BATCH_SPLAT_VEL_FS = BATCH_COMMON_UNIFORMS_GLSL + `
uniform sampler2D uFoldSim;
uniform int uBatchCount;
out vec4 o;` + HYP_MINKOWSKI_GLSL + SHEET_RANGE_GLSL + `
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
    ivec2 mine = ofSheet(sheetAt(uvDom), uBatchCount);
    for (int i = mine.x; i < ${MAX_BATCH_COPIES}; i++) {
      if (i >= mine.y) break;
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

// By what the i-th copy of the batch is longer than wide (asRound). It stands in the place of its push, in a block that pushes nothing (uInkLongs; layBlock, fluid-gl-splats.js).
const BATCH_LONG_GLSL = `
uniform int uInkLongs;
vec2 batchLong(int i) { return uInkLongs != 0 ? uBatchV[i].xy : vec2(0.0); }`;

// The j-th jet of the batch: its copies, from iStart to iEnd, one over its radius squared, and how its ink is laid (isHard: inkKind; times: inkTimes).
const JET_OF_BATCH_GLSL = `      if (j >= uJetCount) break;
      vec4 jr = uJetRange[j];
      int iStart = int(jr.x + 0.5), iEnd = int(jr.y + 0.5);
      float r2Inv = 1.0 / max(1e-9, max(jr.w, minR) * max(jr.w, minR)), isHard = uJetColor[j].w, times = inkTimes(isHard, jr.w, max(jr.w, minR));`;

// (BATCH_SPLAT_DYE_FS on the plane, where every copy of a jet has its place in the cell)
const BATCH_INK_PLANE_GLSL = `  if (uMode == 1) {
    float minR = 0.85 * max(length(uE1), length(uE2)) / float(uRes);
    float friezeMask = uFrieze != 0 ? (smoothstep(0.0, 0.05, uvDom.y) * smoothstep(1.0, 0.95, uvDom.y)) : 1.0;
    vec2 way = inkWay(uvDom);
    for (int j = 0; j < ${MAX_BATCH_JETS}; j++) {
${JET_OF_BATCH_GLSL}
      float wSum = 0.0;
      for (int i = iStart; i < iEnd && i < ${MAX_BATCH_COPIES}; i++) {
        vec2 duv = uvDom - uBatchQ[i].xy;
        duv.x -= floor(duv.x + 0.5);
        if (uFrieze == 0) duv.y -= floor(duv.y + 0.5);
        vec2 d = duv.x * uE1 + duv.y * uE2;
        wSum += times > 1.0 ? spotAlong(d, way, batchLong(i), r2Inv) : batchSplatW(dot(d, d) * r2Inv, isHard);
      }
      wSum = min(1.2, wSum) * friezeMask;
      if (wSum > 1e-5) {
` + blendInkIntoCurGLSL('wSum', 'uJetColor[j].rgb', 'isHard', '  ', 'times') + `
      }
    }
    o = cur;
    return;
  }`;

// The ink of all of a step's jets at once, one after another in their order, each in the colours of its copy.
export const BATCH_SPLAT_DYE_FS = BATCH_COMMON_UNIFORMS_GLSL + `
uniform sampler2D uFoldDye;
out vec4 o;` + HYP_MINKOWSKI_GLSL + SHEET_RANGE_GLSL + COLOR_TWIST_GLSL + FOLD_DYE_GLSL + NARROW_INK_GLSL + INK_WAY_GLSL + BATCH_LONG_GLSL + `
float batchSplatW(float arg, float hard) {
  if (hard > 0.5) return arg < 1.0 ? (1.0 - smoothstep(0.42, 1.0, arg)) : 0.0;
  return arg < 14.0 ? exp(-arg) : 0.0;
}
// How much there is of the spot of the i-th copy at the place q of the hyperboloid, z of the disc: along the way that the fluid goes there, where the nozzle is narrow.
float spotOnH(vec3 q, vec2 z, int i, vec2 way, float r2Inv, float hard, float times) {
  vec3 qk = uBatchQ[i].xyz;
  if (times > 1.0) return spotAlong(lineOnDisc(qk, z), way, batchLong(i), r2Inv);
  float arg = 2.0 * max(0.0, q.z * qk.z - q.x * qk.x - q.y * qk.y - 1.0) * r2Inv;
  return batchSplatW(arg, hard);
}
void main() {
  ivec2 ij = ivec2(gl_FragCoord.xy);
  vec2 uv = gl_FragCoord.xy / float(uRes);
  vec4 f = foldDye(texelFetch(uFoldDye, ij, 0));
  bool isInterior = uFuseSync == 0 || f.z > 0.5;
  vec2 uvDom = isInterior ? uv : f.xy;
  vec4 cur = isInterior ? texelFetch(uTarget, ij, 0) : texture(uTarget, uvDom);
` + BATCH_INK_PLANE_GLSL + `
  vec2 z = uvToZ(uvDom, uDomCenter, uDomHalf);
  if (dot(z, z) < 0.996) {
    float avgH = 0.5 * (uDomHalf.x + uDomHalf.y);
    float minR = 0.85 * (2.0 * avgH / float(uRes)) * lamH(uvDom, uDomCenter, uDomHalf);
    vec3 q = fromDisc(z);
    vec2 way = inkWay(uvDom);
    ivec2 mine = ofSheet(sheetAt(uvDom), ${MAX_BATCH_COPIES});
    for (int j = 0; j < ${MAX_BATCH_JETS}; j++) {
${JET_OF_BATCH_GLSL}
      if (iStart < mine.x || iStart >= mine.y) continue;
      if (uColorSym != 0) {
        float wOf[${INK_CODES}];
        for (int c = 0; c < ${INK_CODES}; c++) wOf[c] = 0.0;
        for (int i = iStart; i < iEnd && i < ${MAX_BATCH_COPIES}; i++) {
          wOf[clamp(int(uBatchV[i].w + 0.5), 0, ${INK_CODES - 1})] += spotOnH(q, z, i, way, r2Inv, isHard, times);
        }
        for (int c = 0; c < ${INK_CODES}; c++) {
          if (wOf[c] > 1e-5) {
` + blendInkIntoCurGLSL('min(1.2, wOf[c])', 'inkTwist(uJetColor[j].rgb, c)', 'isHard', '  ', 'times') + `
          }
        }
        continue;
      }
      float wSum = 0.0;
      for (int i = iStart; i < iEnd && i < ${MAX_BATCH_COPIES}; i++) {
        wSum += spotOnH(q, z, i, way, r2Inv, isHard, times);
      }
      if (wSum > 1e-5) {
` + blendInkIntoCurGLSL('min(1.2, wSum)', 'uJetColor[j].rgb', 'isHard', '  ', 'times') + `
      }
    }
  }
  if (uColorSym != 0 && !isInterior) cur.rgb = inkTwist(cur.rgb, foldCode(f));
  o = cur;
}`;
