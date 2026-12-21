// fluid-hyp-zoom-gl.js — Camera-tracked conformal Poincaré-disc nested fine-scale Navier-Stokes solver
// for zoomed hyperbolic orbifolds and wide multi-wall domains (e.g., 23i zoom and 22-wall oof at 1x).

import { MAX_FLUID_WALLS } from './domain-capacity.js';
import { defineFlag, flag } from './flags.js';
import { deleteFbo, cleanupStagedPrograms } from './gl-utils.js';
import { apply, det as hypDet, inv as hypInv, mul as hypMul } from './hyp.js';
import { toColMajor3, maxAbsDiff3 } from './gl-math.js';
import { ONE_SCALE } from './fluid-quality.js';
import { needsFineProjection } from './jet-velocity-grid.js';
import { packHypWallBuf } from './fluid-gl-programs.js';
import { isPureCuspWell } from './fluid-gl-cusps.js';
import { deviceView } from './device-profile.js';
import { hypZoomBase, hypGateTimes, hypWindowShrink, hypZoomFrameNext, hypZoomDyeRes, hypAnchorCadence } from './plan-fluid-parts.js';
import {
  INK_BLOCK_GLSL, INK_TILE, INK_FS_HEAD, inkLoopGLSL, createZoomInk,
} from './fluid-gl-ink.js';
import {
  QUAD_VS, GLSL_HDR, clampVelGLSL, ZOOM_NOISE_GLSL,
  buildZoomCurlDiffGLSL, buildZoomVelBoxGLSL, buildZoomCoreShaders,
  createRectFbo, createSquareFbo, createNearestDataTex, createZoomRuntime, createZoomState,
  assignZoomCoreProgs, bindZoomShiftExtras, prepareZoomStep, runSplatChunks,
  finishZoomReproject, buildZoomSplatPktLoopGLSL, advanceEnterRamp, runZoomPdeStep,
  evaluateSyncGate, buildDyeAnchorBlock, ZOOM_SPLAT_INK_GLSL, STREAM_INK_UNIFORMS, streamInkGap, streamInkLate,
  lockFactorNow, smoothCurlScale, setUniform1fIf, snapHalfSpan, createZoomFilm,
} from './fluid-zoom-core.js';
import { buildCatmull5TapGLSL, TURN_OVER_GLSL } from './fluid-shaders-common.js';
import { readMaxTexSize } from './device-profile.js';

defineFlag('fluid.hypZoom', true, {
  desc: 'Conformal Poincare-disc nested fine-scale Navier-Stokes solver for zoomed hyperbolic orbifolds',
});

const MAX_HYP_ZOOM_WALLS = MAX_FLUID_WALLS;
export const HYP_ZOOM_TAU_S = 0.26;
const WALL_TEX_W = MAX_HYP_ZOOM_WALLS;
const WALL_TEX_H = 4;
const I3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];

const HYP_COMMON_GLSL = `
float clampDiscZ(inout vec2 z) {
  float r2 = dot(z, z);
  if (r2 >= 0.996) { z *= inversesqrt(r2) * sqrt(0.996); r2 = dot(z, z); }
  return r2;
}
vec3 fromDisc(vec2 z) {
  float k = 1.0 / max(1e-5, 1.0 - clampDiscZ(z));
  return vec3(2.0 * z.x * k, 2.0 * z.y * k, (1.0 + dot(z, z)) * k);
}
vec2 toDisc(vec3 p) {
  float k = 1.0 / max(1.0, 1.0 + p.z);
  return p.xy * k;
}
vec3 fromUhp(vec2 u) {
  float v = max(1e-4, u.y);
  float iv = 1.0 / v;
  float u2v2 = u.x * u.x + v * v;
  return vec3(u.x * iv, 0.5 * (u2v2 - 1.0) * iv, 0.5 * (u2v2 + 1.0) * iv);
}
vec2 toUhp(vec3 p) {
  float den = p.y > 0.0 ? (1.0 + p.x * p.x) / max(1e-6, p.z + p.y) : max(1e-6, p.z - p.y);
  den = max(1e-6, den);
  return vec2(p.x / den, 1.0 / den);
}
vec3 e1Vec(vec2 z) {
  float s = 1.0 / max(1e-5, 1.0 - clampDiscZ(z));
  return vec3(s * (1.0 + z.x * z.x - z.y * z.y), s * (2.0 * z.x * z.y), s * (2.0 * z.x));
}
vec3 e2Vec(vec2 z) {
  float s = 1.0 / max(1e-5, 1.0 - clampDiscZ(z));
  return vec3(s * (2.0 * z.x * z.y), s * (1.0 - z.x * z.x + z.y * z.y), s * (2.0 * z.y));
}
vec3 e1Uhp(vec2 u) { return vec3(1.0, u.x, u.x); }
vec3 e2Uhp(vec2 u) {
  float v = max(1e-4, u.y);
  float d = u.x * u.x;
  float v2 = v * v;
  return vec3(-u.x / v, 0.5 * (v2 - d + 1.0) / v, 0.5 * (v2 - d - 1.0) / v);
}
float mdot(vec3 a, vec3 b) { return a.x * b.x + a.y * b.y - a.z * b.z; }
vec2 uvToZ(vec2 uv, float halfR) { return (uv * 2.0 - 1.0) * halfR; }
vec2 uvToWin(vec2 uv, vec2 winCenter, vec2 winHalf) { return winCenter + (uv * 2.0 - 1.0) * winHalf; }
vec3 fromWin(vec2 w, int mode) { return mode != 0 ? fromUhp(w) : fromDisc(w); }
vec2 toWin(vec3 p, int mode) { return mode != 0 ? toUhp(p) : toDisc(p); }
float lamHZ(vec2 z) { return 2.0 / max(0.08, 1.0 - dot(z, z)); }
float lamHUhp(vec2 u) { return 1.0 / max(0.04, u.y); }
float lamWin(vec2 w, int mode) { return mode != 0 ? lamHUhp(w) : lamHZ(w); }
float lamHUv(vec2 uv, int mode, vec2 winCenter, vec2 winHalf) { return lamWin(uvToWin(uv, winCenter, winHalf), mode); }
vec2 zToDomUv(vec2 z, vec2 domCenter, vec2 domHalf) {
  return clamp((z - domCenter) / max(vec2(1e-5), 2.0 * domHalf) + 0.5, 0.001, 0.999);
}
vec2 pullBackVelWin(mat3 M, float detM, int srcMode, vec2 srcW, int dstMode, vec2 dstW, vec2 vDst) {
  vec3 srcE1 = srcMode != 0 ? e1Uhp(srcW) : e1Vec(srcW);
  vec3 dstE1 = dstMode != 0 ? e1Uhp(dstW) : e1Vec(dstW);
  vec3 dstE2 = dstMode != 0 ? e2Uhp(dstW) : e2Vec(dstW);
  vec3 w1 = M * srcE1;
  float c0 = mdot(w1, dstE1);
  float s0 = mdot(w1, dstE2);
  float cl = length(vec2(c0, s0));
  vec2 cs = cl > 1e-6 ? vec2(c0, s0) / cl : vec2(1.0, 0.0);
  return vec2(cs.x * vDst.x + cs.y * vDst.y, detM * (-cs.y * vDst.x + cs.x * vDst.y));
}
vec2 pullBackVel(mat3 M, float detM, vec2 zSrc, vec2 zDst, vec2 vDst) {
  return pullBackVelWin(M, detM, 0, zSrc, 0, zDst, vDst);
}
`;

const SAMPLE_CRISP_GLSL = `
vec4 sampleDyeCrisp2(sampler2D tex, vec2 uv, vec2 res, float crisp) {
  vec2 eps = 0.5 / max(vec2(1.0), res), hi = vec2(1.0) - eps;
  if (crisp <= 1e-4) {
    vec2 bPos = clamp(uv, eps, hi) * res;
    vec2 bIdx = floor(bPos - 0.5) + 0.5;
    vec2 bf = bPos - bIdx;
    vec2 bf2 = bf * bf, bf3 = bf2 * bf;
    vec2 bg0 = (1.0 - 3.0 * bf + 3.0 * bf2 - bf3) * (1.0 / 6.0);
    vec2 bg1 = (4.0 - 6.0 * bf2 + 3.0 * bf3) * (1.0 / 6.0);
    vec2 bg3 = bf3 * (1.0 / 6.0);
    vec2 bg01 = bg0 + bg1;
    vec2 bg23 = 1.0 - bg01;
    vec2 bh0 = clamp((bIdx - 1.0 + bg1 / max(vec2(1e-5), bg01)) / res, eps, hi);
    vec2 bh1 = clamp((bIdx + 1.0 + bg3 / max(vec2(1e-5), bg23)) / res, eps, hi);
    vec4 bs00 = textureLod(tex, vec2(bh0.x, bh0.y), 0.0);
    vec4 bs10 = textureLod(tex, vec2(bh1.x, bh0.y), 0.0);
    vec4 bs01 = textureLod(tex, vec2(bh0.x, bh1.y), 0.0);
    vec4 bs11 = textureLod(tex, vec2(bh1.x, bh1.y), 0.0);
    return clamp(mix(mix(bs00, bs10, bg23.x), mix(bs01, bs11, bg23.x), bg23.y), vec4(0.0), vec4(1.0));
  }
` + buildCatmull5TapGLSL({
  uvExpr: 'clamp(uv, eps, hi)',
  resExpr: 'res',
  prepCoords: '  tc0 = clamp(tc0, eps, hi); tc12 = clamp(tc12, eps, hi); tc3 = clamp(tc3, eps, hi);',
  sharpExpr: 'crisp',
}) + `
  return clamp(resCol, vec4(0.0), vec4(1.0));
}
`;

const WALL_FOLD_GLSL = `
void foldHypDomain(
  vec3 pDom,
  sampler2D wallTex,
  int wallCount,
  int maxFoldSteps,
  float inradiusCosh,
  bool needMat,
  bool needWallDist,
  out vec3 qOut,
  out mat3 mFoldOut,
  out float detFoldOut,
  out float minWallDist
) {
  vec3 q = pDom;
  q.z = sqrt(1.0 + q.x * q.x + q.y * q.y);
  mat3 Mfold = mat3(1.0);
  float detSign = 1.0;
  for (int step = 0; step < 48; step++) {
    if (step >= maxFoldSteps || q.z <= inradiusCosh) break;
    float bestZn = q.z * (1.0 - 1e-5);
    int best = -1;
    float bestFlip = 1.0;
    for (int i = 0; i < ${MAX_HYP_ZOOM_WALLS}; i++) {
      if (i >= wallCount) break;
      vec4 w4 = texelFetch(wallTex, ivec2(i, 0), 0);
      float zn = q.z * w4.z - q.x * w4.x - q.y * w4.y;
      if (zn < bestZn) {
        bestZn = zn;
        best = i;
        bestFlip = w4.w;
      }
    }
    if (best < 0) break;
    vec4 c0 = texelFetch(wallTex, ivec2(best, 1), 0);
    vec4 c1 = texelFetch(wallTex, ivec2(best, 2), 0);
    vec4 c2 = texelFetch(wallTex, ivec2(best, 3), 0);
    if (!needMat) {
      vec2 qxy = c0.xy * q.x + c1.xy * q.y + c2.xy * q.z;
      q = vec3(qxy, sqrt(1.0 + dot(qxy, qxy)));
    } else {
      mat3 Ginv = mat3(c0.xyz, c1.xyz, c2.xyz);
      q = Ginv * q;
      q.z = sqrt(1.0 + q.x * q.x + q.y * q.y);
      Mfold = Ginv * Mfold;
    }
    detSign *= bestFlip;
  }
  float minD = 1e6;
  if (needWallDist && wallCount > 0) {
    for (int i = 0; i < ${MAX_HYP_ZOOM_WALLS}; i++) {
      if (i >= wallCount) break;
      vec3 w = texelFetch(wallTex, ivec2(i, 0), 0).xyz;
      float zn = q.z * w.z - q.x * w.x - q.y * w.y;
      float normLen = sqrt(2.0 * max(1e-6, w.z - 1.0));
      float d = max(0.0, zn - q.z) / normLen;
      if (d < minD) minD = d;
    }
  }
  qOut = q;
  mFoldOut = Mfold;
  detFoldOut = detSign;
  minWallDist = minD;
}
`;

const HYP_SYM_CURL_GLSL = ZOOM_NOISE_GLSL + `
float hSymPsiW(
  vec2 w, int mode, float freq, float t, float seamWidth,
  mat3 Mnow, float MnowDet,
  sampler2D wallTex, int wallCount, int maxFoldSteps, float inradiusCosh
) {
  vec3 pDom = Mnow * fromWin(w, mode);
  vec3 q;
  mat3 dummyM;
  float detFold;
  float minD;
  foldHypDomain(pDom, wallTex, wallCount, maxFoldSteps, inradiusCosh, false, true, q, dummyM, detFold, minD);
  float seamFade = wallCount > 0 ? smoothstep(0.0, max(1e-4, seamWidth), minD) : 1.0;
  return detFold * MnowDet * seamFade * zStreamRaw(toDisc(q) * freq, t);
}
vec2 hSymCurlNoiseW(
  vec2 w, int mode, float freq, float t, float epsZ, float seamWidth,
  mat3 Mnow, float MnowDet,
  sampler2D wallTex, int wallCount, int maxFoldSteps, float inradiusCosh
) {
  float lam = lamWin(w, mode);
${buildZoomCurlDiffGLSL('hSymPsiW', 'w', 'epsZ', ', mode, freq, t, seamWidth, Mnow, MnowDet, wallTex, wallCount, maxFoldSteps, inradiusCosh', ' * lam')}
}
vec2 hSymCurlFastW(
  vec2 w, int mode, mat3 Mtot, float detTot, float minD,
  float freq, float t, float epsZ, float seamWidth, int wallCount
) {
  float seamFade = wallCount > 0 ? smoothstep(0.0, max(1e-4, seamWidth), minD) : 1.0;
  if (seamFade <= 1e-4) return vec2(0.0);
  float s = detTot * seamFade;
  float pL = s * zStreamRaw(toDisc(Mtot * fromWin(w - vec2(epsZ, 0.0), mode)) * freq, t);
  float pR = s * zStreamRaw(toDisc(Mtot * fromWin(w + vec2(epsZ, 0.0), mode)) * freq, t);
  float pB = s * zStreamRaw(toDisc(Mtot * fromWin(w - vec2(0.0, epsZ), mode)) * freq, t);
  float pT = s * zStreamRaw(toDisc(Mtot * fromWin(w + vec2(0.0, epsZ), mode)) * freq, t);
  float lam = lamWin(w, mode);
  return vec2(pT - pB, -(pR - pL)) / max(1e-5, 2.0 * epsZ * lam * freq);
}
`;

const H_WALL_UNIFORMS = `uniform sampler2D uWallTex;
uniform mat3 uMNow;
uniform int uWallCount;
uniform int uMaxFoldSteps;
uniform float uInradiusCosh;
`;

const HYP_ZOOM_SHIFT_INIT_FS = GLSL_HDR + `
uniform sampler2D uSelf;
uniform sampler2D uParent;
${H_WALL_UNIFORMS}uniform ivec2 uRes2;
uniform ivec2 uPrevRes2;
uniform int uForceInit;
uniform int uIsVel;
uniform float uParentRes;
uniform int uWinMode;
uniform vec2 uWinCenter;
uniform vec2 uWinHalf;
uniform int uPrevWinMode;
uniform vec2 uPrevWinCenter;
uniform vec2 uPrevWinHalf;
uniform mat3 uShiftM;
uniform float uShiftDet;
uniform float uMNowDet;
uniform vec2 uDomCenter;
uniform vec2 uDomHalf;
uniform float uCurlScale;
uniform float uCascadeAmp;
uniform float uParentCrisp;
uniform float uVelBox;
uniform float uTime;
out vec4 o;
` + HYP_COMMON_GLSL + SAMPLE_CRISP_GLSL + WALL_FOLD_GLSL + HYP_SYM_CURL_GLSL + `
void main() {
  ivec2 dst = ivec2(gl_FragCoord.xy);
  vec2 resF = vec2(max(ivec2(1), uRes2));
  vec2 uv = (vec2(dst) + 0.5) / resF;
  vec2 wNow = uvToWin(uv, uWinCenter, uWinHalf);

  if (uForceInit == 0 && uPrevWinHalf.x > 0.005 && uPrevWinHalf.y > 0.005) {
    vec3 pPrev = uShiftM * fromWin(wNow, uWinMode);
    pPrev.z = sqrt(1.0 + pPrev.x * pPrev.x + pPrev.y * pPrev.y);
    vec2 wPrev = toWin(pPrev, uPrevWinMode);
    vec2 prevUv = (wPrev - uPrevWinCenter) / (2.0 * uPrevWinHalf) + 0.5;
    vec2 prevResF = vec2(max(ivec2(1), uPrevRes2));
    vec2 margin = 1.5 / prevResF;
    if (prevUv.x > margin.x && prevUv.x < 1.0 - margin.x && prevUv.y > margin.y && prevUv.y < 1.0 - margin.y) {
      if (uIsVel == 0) {
        bool sameScale = uWinMode == uPrevWinMode && abs(uWinHalf.x - uPrevWinHalf.x) < 1e-4 && abs(uWinHalf.y - uPrevWinHalf.y) < 1e-4;
        o = sampleDyeCrisp2(uSelf, prevUv, prevResF, sameScale ? 0.55 : 0.45);
        return;
      }
      vec2 vPrev = textureLod(uSelf, prevUv, 0.0).xy;
      vec2 vel = pullBackVelWin(uShiftM, uShiftDet, uWinMode, wNow, uPrevWinMode, wPrev, vPrev);
` + clampVelGLSL('vel') + `
      o = vec4(vel, 0.0, 1.0);
      return;
    }
  }

  vec3 pDom = uMNow * fromWin(wNow, uWinMode);
  vec3 q;
  mat3 Mfold;
  float detFold;
  float minD;
  foldHypDomain(pDom, uWallTex, uWallCount, uMaxFoldSteps, uInradiusCosh, uIsVel != 0, false, q, Mfold, detFold, minD);
  vec2 zIn = toDisc(q);
  vec2 pUv = zToDomUv(zIn, uDomCenter, uDomHalf);
  if (uIsVel != 0) {
    vec2 vPar = textureLod(uParent, pUv, 0.0).xy;
${buildZoomVelBoxGLSL('vec2', 'vPar', 'textureLod(uParent, pUv + vec2(float(i), float(j)) * (uVelBox / 3.0), 0.0).xy')}
    mat3 Mtot = Mfold * uMNow;
    float detTot = detFold * uMNowDet;
    vec2 v = pullBackVelWin(Mtot, detTot, uWinMode, wNow, 0, zIn, vPar);
    float spd = length(v);
    if (spd > 1e-3 && uCascadeAmp > 0.0) {
      float span = max(0.02, max(uWinHalf.x, uWinHalf.y));
      float freq = clamp(7.0 / span, 8.0, 220.0);
      v += hSymCurlNoiseW(wNow, uWinMode, freq, uTime, 0.004 * span, 0.04, uMNow, uMNowDet, uWallTex, uWallCount, uMaxFoldSteps, uInradiusCosh) * (0.12 * spd * uCascadeAmp);
    }
` + clampVelGLSL('v') + `
    o = vec4(v, 0.0, 1.0);
    return;
  }
  o = sampleDyeCrisp2(uParent, pUv, vec2(uParentRes), uParentCrisp);
}`;

const H_DYE_ANCHOR_UNIFORMS = `uniform float uDyeLock;\nuniform float uAnchorRate;\n`;
// "Time + Color" with a time reversal (fluid-turn-gl.js): the window's ink is one fluid that runs forwards, as the
// piece's is. What the window shows is that ink and the film's, each side's own over the other's (TURN_OVER_GLSL).
// The film's layer and the mark are pictures of the piece: both are brought into the window's own frame first, as the
// piece's ink is for the anchor (the layer before every frame, the mark when the window or the mark is another).
// (Until Sun 20 Dec 2026 the window took the piece's ink, with the film laid in it, into its own in the copies that
// run backwards.)
const HYP_ZOOM_TURN_SHOW_FS = GLSL_HDR + `
uniform sampler2D uInk;
uniform sampler2D uLayer;
uniform sampler2D uMask;
uniform ivec2 uSize;
uniform float uGain;
uniform float uFlip;
out vec4 o;
` + TURN_OVER_GLSL + `
void main() {
  vec4 ink = texelFetch(uInk, ivec2(gl_FragCoord.xy), 0);
  if (!(uGain > 0.0)) { o = ink; return; }
  vec2 uv = gl_FragCoord.xy / vec2(uSize);
  vec2 m = clamp(textureLod(uMask, uv, 0.0).rg, 0.0, 1.0);
  if (uFlip > 0.5) m.x = 1.0 - m.x;
  o = turnOver(ink, max(textureLod(uLayer, uv, 0.0), vec4(0.0)), m.x, m.y, uGain);
}`;
const {
  curl: HYP_ZOOM_CURL_FS, vorticity: HYP_ZOOM_VORTICITY_CASCADE_FS, div: HYP_ZOOM_DIV_FS, pressure: HYP_ZOOM_PRESSURE_FS,
  gradSub: HYP_ZOOM_GRAD_SUB_FS, advectVel: HYP_ZOOM_ADVECT_VEL_FS, advectDye: HYP_ZOOM_ADVECT_DYE_FS, macCormackDye: HYP_ZOOM_MACCORMACK_DYE_FS,
} = buildZoomCoreShaders({
  commonGlsl: HYP_COMMON_GLSL, extraVorticityGlsl: WALL_FOLD_GLSL + HYP_SYM_CURL_GLSL, lamFn: 'lamHUv', winUniforms: true, sizeUniform: 'ivec2 uRes2', damped: true,
  extraVorticityUniforms: `uniform sampler2D uParentVel;\n${H_WALL_UNIFORMS}uniform int uWinMode;\nuniform vec2 uWinCenter;\nuniform vec2 uWinHalf;\nuniform float uMNowDet;\nuniform vec2 uDomCenter;\nuniform vec2 uDomHalf;\n`,
  coordInit: '  vec2 wNow = uvToWin(uv, uWinCenter, uWinHalf);',
  parentVelBlock: `  vec3 pDom = uMNow * fromWin(wNow, uWinMode);\n  vec3 q; mat3 Mfold; float detFold, minD;\n  foldHypDomain(pDom, uWallTex, uWallCount, uMaxFoldSteps, uInradiusCosh, true, needCascade, q, Mfold, detFold, minD);\n  vec2 zIn = toDisc(q), pUv = zToDomUv(zIn, uDomCenter, uDomHalf);\n  mat3 Mtot = Mfold * uMNow; float detTot = detFold * uMNowDet;\n  vec2 parentVel = pullBackVelWin(Mtot, detTot, uWinMode, wNow, 0, zIn, textureLod(uParentVel, pUv, 0.0).xy);`,
  lazyNeighbors: true,
  cascadeBody: `      float span = max(0.02, max(uWinHalf.x, uWinHalf.y));\n      float freq = clamp(14.0 / span, 16.0, 240.0);\n      vec2 cn = hSymCurlFastW(wNow, uWinMode, Mtot, detTot, minD, freq, uTime, 0.004 * span, 0.04, uWallCount);`,
  anchorUniforms: H_DYE_ANCHOR_UNIFORMS,
  anchorBody: (smoothTex) => buildDyeAnchorBlock({
    guardAndSample: '    vec4 parentCol = texture(uParentDye, uv);',
    smoothTex, blurRadius: 'max(10.0 * uTexelSize, min(vec2(0.085), 0.0028 / max(vec2(0.02), uWinHalf)))', edgeWidth: '0.025', edgeMix: '0.25',
  }),
});

export const HYP_ZOOM_SHADERS = Object.freeze({
  QUAD_VS,
  HYP_ZOOM_SHIFT_INIT_FS,
  HYP_ZOOM_CURL_FS,
  HYP_ZOOM_VORTICITY_CASCADE_FS,
  HYP_ZOOM_DIV_FS,
  HYP_ZOOM_PRESSURE_FS,
  HYP_ZOOM_GRAD_SUB_FS,
  HYP_ZOOM_ADVECT_VEL_FS,
  HYP_ZOOM_ADVECT_DYE_FS,
  HYP_ZOOM_MACCORMACK_DYE_FS,
});

const HYP_ZOOM_SPLAT_VEL_FS = GLSL_HDR + `
uniform sampler2D uTarget;
${H_WALL_UNIFORMS}uniform ivec2 uRes2;
uniform int uWinMode;
uniform vec2 uWinCenter;
uniform vec2 uWinHalf;
uniform float uMNowDet;
uniform int uSplatCount;
uniform vec3 uSplatQ[48];
uniform vec3 uSplatVR[48];
out vec4 o;
` + HYP_COMMON_GLSL + WALL_FOLD_GLSL + `
void main() {
  ivec2 ij = ivec2(gl_FragCoord.xy);
  vec2 resF = vec2(max(ivec2(1), uRes2));
  vec2 uv = (vec2(ij) + 0.5) / resF;
  vec2 wNow = uvToWin(uv, uWinCenter, uWinHalf);
  vec2 vel = texelFetch(uTarget, ij, 0).xy;
  if (uWinMode == 0 && dot(wNow, wNow) >= 0.996) {
    o = vec4(vel, 0.0, 1.0);
    return;
  }
  vec3 pDom = uMNow * fromWin(wNow, uWinMode);
  vec3 q;
  mat3 Mfold;
  float detFold;
  float minD;
  foldHypDomain(pDom, uWallTex, uWallCount, uMaxFoldSteps, uInradiusCosh, true, false, q, Mfold, detFold, minD);
  vec2 zIn = toDisc(q);
  float minR = 1.15 * max(2.0 * uWinHalf.x / resF.x, 2.0 * uWinHalf.y / resF.y) * lamWin(wNow, uWinMode);
  vec2 vDomAdd = vec2(0.0);
  for (int i = 0; i < 48; i++) {
    if (i >= uSplatCount) break;
    vec3 qk = uSplatQ[i];
    vec3 vr = uSplatVR[i];
    float rEff = max(vr.z, minR);
    float ch = q.z * qk.z - q.x * qk.x - q.y * qk.y;
    float arg = 2.0 * max(0.0, ch - 1.0) / max(1e-6, rEff * rEff);
    if (arg < 14.0) vDomAdd += exp(-arg) * vr.xy;
  }
  if (dot(vDomAdd, vDomAdd) > 1e-12) vel += pullBackVelWin(Mfold * uMNow, detFold * uMNowDet, uWinMode, wNow, 0, zIn, vDomAdd);
` + clampVelGLSL('vel') + `
  o = vec4(vel, 0.0, 1.0);
}`;

// A stream's ink in the window (zStreamCopy of fluid-zoom-core.js). The fluid at a texel was, when ink was last laid,
// where the flow that carried the dye since had it: the way of runZoomPdeStep's trace, one step of it. Both places
// come home by the texel's own element, and the nozzle's copies are asked there, by differences: a product of two
// places on the hyperboloid loses a rim of three texels where the window is small.
const HYP_STREAM_GLSL = `
// domAt: the copy that gives most of the level, where the texel's own element has it.
void hStreamCopy(inout vec3 acc, inout vec3 dom, inout vec3 domAt, vec3 q, vec3 at, vec3 back, float back2, float cut, vec4 nz) {
  vec3 e = q - at;
  if (zStreamCopy(acc, dom, max(0.0, mdot(e, e)), cut * mdot(e, back), cut * cut * back2, nz)) domAt = at;
}
// Where a place that came home by \`home\` lies in the window's square: back by that element (the inverse of an
// element of the group is its transpose between two turns of the time axis), and through the window's chart.
vec2 hStreamUv(mat3 home, vec3 at) {
  vec3 p = vec3(at.xy, -at.z) * home;
  p.z = sqrt(1.0 + dot(p.xy, p.xy));
  return 0.5 * ((toWin(p, uWinMode) - uWinCenter) / uWinHalf + 1.0);
}
// The window's characteristic coarsest texel on a grid of \`resF\`, in the plane's own length (zStreamCoarse):
// clamp disc corners inside r=0.60 and UHP rows above 0.65*center.y so wide windows never evaluate lam=25
// outside the unit disc or flip abruptly between soft spots and ribbons across snapPitch steps.
float hStreamWide(vec2 resF) {
  vec2 corner = uWinMode != 0
    ? vec2(uWinCenter.x, max(uWinCenter.y * 0.65, uWinCenter.y - uWinHalf.y))
    : abs(uWinCenter) + uWinHalf;
  if (uWinMode == 0 && dot(corner, corner) > 0.36) corner *= 0.60 / length(corner);
  return max(2.0 * uWinHalf.x / resF.x, 2.0 * uWinHalf.y / resF.y) * lamWin(corner, uWinMode);
}
vec3 hStreamBack(mat3 home, vec3 q, vec2 wNow, vec2 uvNow, float lam, out float back2, out vec2 backUv) {
  // (by the flow at the middle of the way, as the dye's own trace goes; backUv: the same way in the window's square)
  vec2 wMid = wNow - (0.5 * uInkGap / lam) * zInkFlow(uInkFlow, uvNow);
  vec2 uvMid = clamp(0.5 * ((wMid - uWinCenter) / uWinHalf + 1.0), vec2(0.0), vec2(1.0));
  vec2 wWas = wNow - (uInkGap / lamWin(wMid, uWinMode)) * zInkFlow(uInkFlow, uvMid);
  vec3 was = home * fromWin(wWas, uWinMode);
  backUv = 0.5 * (wWas - wNow) / uWinHalf;
  was.z = sqrt(1.0 + dot(was.xy, was.xy));
  vec3 back = was - q;
  back2 = max(0.0, mdot(back, back));
  return back;
}
`;

const HYP_ZOOM_SPLAT_DYE_FS = GLSL_HDR + `
uniform sampler2D uTarget;
${H_WALL_UNIFORMS}uniform ivec2 uRes2;
uniform int uWinMode;
uniform vec2 uWinCenter;
uniform vec2 uWinHalf;
uniform int uCopyCount;
uniform int uPktCount;
uniform int uAddOnly;
uniform vec4 uSplatQR[48];
uniform vec4 uPktColor[12];
uniform vec2 uPktRange[12];
${STREAM_INK_UNIFORMS}out vec4 o;
` + HYP_COMMON_GLSL + WALL_FOLD_GLSL + ZOOM_SPLAT_INK_GLSL + HYP_STREAM_GLSL + `
void main() {
  ivec2 ij = ivec2(gl_FragCoord.xy);
  vec2 resF = vec2(max(ivec2(1), uRes2));
  vec2 uv = (vec2(ij) + 0.5) / resF;
  vec2 wNow = uvToWin(uv, uWinCenter, uWinHalf);
  vec4 cur = uAddOnly != 0 ? vec4(0.0) : texelFetch(uTarget, ij, 0);
  if (uWinMode == 0 && dot(wNow, wNow) >= 0.996) { o = cur; return; }
  vec3 q; mat3 home; float dummyDet, dummyD;
  foldHypDomain(uMNow * fromWin(wNow, uWinMode), uWallTex, uWallCount, uMaxFoldSteps, uInradiusCosh, true, false, q, home, dummyDet, dummyD);
  float lam = lamWin(wNow, uWinMode);
  float cell = max(2.0 * uWinHalf.x / resF.x, 2.0 * uWinHalf.y / resF.y) * lam, minR = 0.85 * cell, back2;
  mat3 homeWin = home * uMNow;
  vec2 backUv;
  vec3 back = hStreamBack(homeWin, q, wNow, uv, lam, back2, backUv);
` + buildZoomSplatPktLoopGLSL({
  maxPkt: 12,
  maxCopy: 48,
  copies: 'uSplatQR',
  argExpr: '2.0 * max(0.0, q.z * uSplatQR[i].z - q.x * uSplatQR[i].x - q.y * uSplatQR[i].y - 1.0) / r2',
  boostScale: '1.05',
  boostCap: '0.50',
  stream: 'hStreamCopy(acc, dom, domAt, q, uSplatQR[i].xyz, back, back2, cut, nz);',
  streamVars: 'vec3 domAt = vec3(0.0, 0.0, 1.0);',
  streamMid: 'hStreamUv(homeWin, domAt)',
  streamWide: 'hStreamWide(resF)',
}) + `
  o = cur;
}`;

export const HYP_ZOOM_SPLAT_SHADERS = Object.freeze({
  HYP_ZOOM_SPLAT_VEL_FS,
  HYP_ZOOM_SPLAT_DYE_FS,
});

// The ink of a step in the child's window, laid only where it falls (fluid-gl-ink.js). Supports both
// rectangular (uRes2) grids and local Cayley UHP (uWinMode == 1) / Poincare disc (uWinMode == 0) frames.
const HYP_ZOOM_INK_VS = GLSL_HDR + INK_BLOCK_GLSL + `
uniform ivec2 uRes2;
flat out uvec4 vList;
flat out int vAll;
uvec4 tileList = uvec4(0xffffffffu);
int tileCount = 0;
void nameCopy(int i) {
  if (tileCount < 16) {
    uint bits = (255u ^ uint(i)) << uint(8 * (tileCount & 3));
    int at = tileCount >> 2;
    if (at == 0) tileList.x ^= bits;
    else if (at == 1) tileList.y ^= bits;
    else if (at == 2) tileList.z ^= bits;
    else tileList.w ^= bits;
  }
  tileCount++;
}
${H_WALL_UNIFORMS}uniform int uWinMode;
uniform vec2 uWinCenter;
uniform vec2 uWinHalf;
uniform float uInkLate;
flat out mat3 vHome;
` + HYP_COMMON_GLSL + WALL_FOLD_GLSL + `
// (a stream's copy is listed uInkLate times as far as a soft spot's ink goes: STREAM_INK.late)
void nameNearP(vec3 q, float circle, float minR) {
  float sinhC = sqrt(circle * (circle + 2.0));
  int ink = -1;
  float reach = 0.0;
  for (int i = 0; i < 240; i++) {
    if (i >= uInkCount) break;
    vec4 at = uInkAt[i];
    int of = int(at.w + 0.5);
    if (of != ink) {
      ink = of;
      float r = max(uInkHow[of].x, minR), c = (uInkCol[of].w >= 0.5 ? 0.5 : (uInkHow[of].z > 0.5 ? 7.0 * uInkLate * uInkLate : 7.0)) * r * r;
      reach = c + circle + c * circle + sqrt(c * (c + 2.0)) * sinhC;
    }
    float away = q.z * at.z - q.x * at.x - q.y * at.y - 1.0;
    if (away <= reach * 1.02 + 4e-6 * q.z * at.z) nameCopy(i);
  }
}
void main() {
  ivec2 sz = max(ivec2(1), uRes2);
  vec2 resF = vec2(sz);
  int across = (sz.x + ${INK_TILE - 1}) / ${INK_TILE};
  int tile = gl_VertexID / 6;
  vec2 lo = vec2(ivec2(tile % across, tile / across) * ${INK_TILE});
  vec2 hi = min(lo + ${INK_TILE}.0, resF);
  vec2 wMid = uvToWin(0.5 * (lo + hi) / resF, uWinCenter, uWinHalf);
  vec3 pMid = fromWin(wMid, uWinMode);
  pMid.z = sqrt(1.0 + dot(pMid.xy, pMid.xy));
  float circle = 0.0, maxLam = lamWin(wMid, uWinMode);
  for (int k = 0; k < 4; k++) {
    vec2 wC = uvToWin(vec2((k & 1) == 0 ? lo.x - 0.5 : hi.x + 0.5, (k & 2) == 0 ? lo.y - 0.5 : hi.y + 0.5) / resF, uWinCenter, uWinHalf);
    vec3 pC = fromWin(wC, uWinMode);
    pC.z = sqrt(1.0 + dot(pC.xy, pC.xy));
    maxLam = max(maxLam, lamWin(wC, uWinMode));
    circle = max(circle, max(0.0, pMid.z * pC.z - pMid.x * pC.x - pMid.y * pC.y - 1.0));
  }
  vec3 q; mat3 home; float flip, inside;
  foldHypDomain(uMNow * pMid, uWallTex, uWallCount, uMaxFoldSteps, uInradiusCosh, true, true, q, home, flip, inside);
  vHome = home * uMNow;
  bool overWall = inside <= sqrt(circle * (circle + 2.0)) * 1.02 + 1e-4;
  if (!overWall) nameNearP(q, circle, 0.85 * max(2.0 * uWinHalf.x / resF.x, 2.0 * uWinHalf.y / resF.y) * maxLam);
  vList = tileList;
  vAll = overWall || tileCount > 16 ? 1 : 0;
  if (!overWall && tileCount == 0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  int c = gl_VertexID % 6;
  vec2 k = vec2(c == 1 || c == 2 || c == 4 ? 1.0 : 0.0, c == 2 || c == 4 || c == 5 ? 1.0 : 0.0);
  gl_Position = vec4(mix(lo, hi, k) * (2.0 / resF) - 1.0, 0.0, 1.0);
}`;

const HYP_ZOOM_INK_FS = INK_FS_HEAD + `
${H_WALL_UNIFORMS}uniform ivec2 uRes2;
uniform int uWinMode;
uniform vec2 uWinCenter;
uniform vec2 uWinHalf;
${STREAM_INK_UNIFORMS}flat in mat3 vHome;
` + HYP_COMMON_GLSL + WALL_FOLD_GLSL + ZOOM_SPLAT_INK_GLSL + HYP_STREAM_GLSL + `
void main() {
  vec2 resF = vec2(max(ivec2(1), uRes2));
  vec2 uvNow = gl_FragCoord.xy / resF;
  vec2 wNow = uvToWin(uvNow, uWinCenter, uWinHalf);
  if (uWinMode == 0 && dot(wNow, wNow) >= 0.996) { o = vec4(0.0); return; }
  vec3 pNow = fromWin(wNow, uWinMode);
  vec3 q;
  mat3 home = vHome;
  if (vAll != 0) {
    float d, e;
    foldHypDomain(uMNow * pNow, uWallTex, uWallCount, uMaxFoldSteps, uInradiusCosh, true, false, q, home, d, e);
    home = home * uMNow;
  } else {
    q = vHome * pNow;
    q.z = sqrt(1.0 + dot(q.xy, q.xy));
  }
  float lam = lamWin(wNow, uWinMode);
  float cell = max(2.0 * uWinHalf.x / resF.x, 2.0 * uWinHalf.y / resF.y) * lam, minR = 0.85 * cell, back2;
  vec2 backUv;
  vec3 back = hStreamBack(home, q, wNow, uvNow, lam, back2, backUv);` + inkLoopGLSL({
  hyperbolic: true,
  stream: {
    vars: 'vec2 rank = vec2(0.0);\n    vec3 acc = vec3(0.0), dom = vec3(0.0), domAt = vec3(0.0, 0.0, 1.0);\n    vec4 nz = vec4(0.0);\n    float cut = 1.0, coarse = 0.0;',
    open: 'acc = vec3(0.0); dom = vec3(0.0); coarse = zStreamCoarse(r, hStreamWide(resF)); zStreamNozzle(r, cell, coarse, back2, uInkGap, uInkLate, nz, cut);',
    copy: 'hStreamCopy(acc, dom, domAt, q, at.xyz, back, back2, cut, nz);',
    late: 'uInkLate',
  },
  lay: '          cur = uInkHow[ink].z > 0.5 ? zStreamInk(cur, rank, acc, dom, cut * cut * back2, cut, nz, cell, coarse, uInkFlow, hStreamUv(home, domAt), uvNow, backUv, 1.0, uInkCol[ink].rgb, uInkHow[ink].w) : zBlendSplatInk(cur, min(1.2, wSum), uInkCol[ink], 1.05, 0.50);',
}) + `
  o = cur;
}`;
const HYP_ZOOM_INK = { vs: HYP_ZOOM_INK_VS, fs: HYP_ZOOM_INK_FS };
export const HYP_ZOOM_INK_SHADERS = Object.freeze({ HYP_ZOOM_INK_VS, HYP_ZOOM_INK_FS });

const SPLAT_BLIT_FS = GLSL_HDR + `
uniform sampler2D uSrc;
uniform vec2 uDstInv;
out vec4 o;
void main() { o = texture(uSrc, gl_FragCoord.xy * uDstInv); }`;

/** Convert a local Poincaré-disc coordinate z = [zx, zy] to a hyperboloid point p in H^2. */
export function poincareToHyp(z) {
  let zx = z[0];
  let zy = z[1];
  let r2 = zx * zx + zy * zy;
  if (r2 >= 0.996) {
    const s = Math.sqrt(0.996 / r2);
    zx *= s; zy *= s; r2 = 0.996;
  }
  const k = 1 / Math.max(1e-5, 1 - r2);
  return [2 * zx * k, 2 * zy * k, (1 + r2) * k];
}

/** Convert a hyperboloid point p = [x, y, z] in H^2 to Poincaré-disc coordinate z. */
export function hypToPoincare(p) {
  const k = 1 / Math.max(1, 1 + p[2]);
  return [p[0] * k, p[1] * k];
}

/** Convert a local UHP coordinate [u, v] to a hyperboloid point p in H^2. */
export function uhpToHyp(u) {
  const v = Math.max(1e-4, u[1]);
  const iv = 1 / v;
  const u2v2 = u[0] * u[0] + v * v;
  return [u[0] * iv, 0.5 * (u2v2 - 1) * iv, 0.5 * (u2v2 + 1) * iv];
}

/** Convert a hyperboloid point p in H^2 to local UHP coordinate [u, v] (rationalized for p.y > 0). */
export function hypToUhp(p) {
  const den = p[1] > 0
    ? (1 + p[0] * p[0]) / Math.max(1e-6, p[2] + p[1])
    : Math.max(1e-6, p[2] - p[1]);
  const d = Math.max(1e-6, den);
  return [p[0] / d, 1 / d];
}

/** Compute aspect-matched grid dimensions [w, h] keeping area near `baseSide * baseSide`. */
export function rectGridSize(baseSide, wantAr, maxSide = 4096, minSide = 256, mult = 64) {
  const ar = Math.max(0.25, Math.min(4, Number.isFinite(wantAr) && wantAr > 0 ? wantAr : 1));
  if (Math.abs(Math.log(ar)) < 0.14) {
    const s = Math.max(minSide, Math.min(maxSide, Math.round(baseSide / mult) * mult));
    return [s, s];
  }
  const area = baseSide * baseSide;
  let w = Math.sqrt(area * ar);
  let h = Math.sqrt(area / ar);
  if (w > maxSide) { h *= maxSide / w; w = maxSide; }
  if (h > maxSide) { w *= maxSide / h; h = maxSide; }
  w = Math.max(minSide, Math.min(maxSide, Math.round(w / mult) * mult));
  h = Math.max(minSide, Math.min(maxSide, Math.round(h / mult) * mult));
  return [w, h];
}

/** Pure half-octave Poincaré-disc half-extent quantizer with hysteresis (exported for unit tests). */
export const snapHypSpan = (wantHalfR, prevHalfR = 0) => snapHalfSpan(wantHalfR, prevHalfR, 6, 1.03, 0.5);

function snapPitch(wantPitch, prevPitch = 0) {
  const safe = Math.max(1e-5, Number.isFinite(wantPitch) ? wantPitch : 0.01);
  if (prevPitch > 0 && safe <= prevPitch * 1.03 && safe >= prevPitch * 0.56) return prevPitch;
  const k = Math.ceil((Math.log2(safe) * 6) - 1e-9);
  return Math.max(1e-5, Math.pow(2, k / 6));
}

const DISC_PROBES = [[0, 0], [0.6, 0], [-0.6, 0], [0, 0.6], [0, -0.6]];
const HYP_PROBES = DISC_PROBES.map(([x, y]) => poincareToHyp([x, y]));

function maxDiscTravel(S) {
  let worst = 0;
  for (let i = 0; i < HYP_PROBES.length; i++) {
    const p = apply(S, HYP_PROBES[i]);
    const denom = 1 + p[2];
    if (!(denom > 1e-6)) return Infinity;
    const dz = Math.hypot(p[0] / denom - DISC_PROBES[i][0], p[1] / denom - DISC_PROBES[i][1]);
    if (dz > worst) worst = dz;
  }
  return worst;
}

/** Find the group-equivalent hyperbolic shift S = inv(B) * nextM minimizing 5-point Poincaré-disc travel. */
export function findBestHypShift(prevM, nextM, walls = null, maxWalls = MAX_HYP_ZOOM_WALLS) {
  let bestS = hypMul(hypInv(prevM), nextM);
  let bestTravel = maxDiscTravel(bestS);
  const lim = Array.isArray(walls) ? Math.min(maxWalls, walls.length) : 0;
  if (lim === 0 || (bestTravel <= 0.05 && maxAbsDiff3(bestS, I3) <= 0.06)) return bestS;

  const hop1 = [];
  for (let i = 0; i < lim; i++) {
    const wg = walls[i] && walls[i].g;
    if (!wg) continue;
    const B = hypMul(wg, prevM);
    const cand = hypMul(hypInv(B), nextM);
    const tr = maxDiscTravel(cand);
    hop1.push({ g: wg, B, tr });
    if (tr < bestTravel) { bestTravel = tr; bestS = cand; }
  }
  if (bestTravel > 0.03 && hop1.length > 0) {
    const candidates = hop1.length > 14 ? hop1.slice().sort((a, b) => a.tr - b.tr).slice(0, 12) : hop1;
    for (let i = 0; i < candidates.length; i++) {
      for (let j = 0; j < candidates.length; j++) {
        const cand2 = hypMul(hypInv(hypMul(candidates[j].g, candidates[i].B)), nextM);
        const tr2 = maxDiscTravel(cand2);
        if (tr2 < bestTravel) { bestTravel = tr2; bestS = cand2; }
      }
    }
  }
  return bestS;
}

/** Create the lazily-allocated conformal Poincaré-disc nested fine-scale hyperbolic zoom solver. */
export function createFluidHypZoomGL(
  gl,
  { velFmt, dyeFmt, scalarFmt, dev: devGiven = null, isPhone = false, tabletHigh = false, gpuClass = '', simRes = null, dyeRes = null, emptyVao = null, perf = null, staggered = false } = {},
) {
  // (the window's view of the device: the one it is handed (src/fluid-gl.js hands the view of its GL context's class),
  // and where none is handed, the view of the phone's flag and the class it is given, and no touch. Its sizes are
  // hypZoomBase of src/plan-fluid-parts.js, the old lines word for word)
  const dev = devGiven || deviceView({ isPhone }, gpuClass);
  const hypBase = hypZoomBase(dev, { tabletHigh, simRes, dyeRes }, {});
  const { SIM_RES, BASE_DYE_RES, PRESSURE_ITERS, MAX_FOLD_STEPS } = hypBase;
  let DYE_RES = hypBase.DYE_RES;
  let DYE_W = DYE_RES, DYE_H = DYE_RES;
  let SIM_W = SIM_RES, SIM_H = SIM_RES;
  const maxTexSize = Math.min(4096, Math.max(256, readMaxTexSize(gl) || 4096));
  const DETAIL_TAU = 0.45;
  const ENTER_ZOOM = 1.25;
  const EXIT_ZOOM = 1.08;
  const ENTER_PPT = 1.45;
  const EXIT_PPT = 1.22;
  const MIN_DWELL_S = 0.45;

  const anchorRes = hypBase.anchorRes;
  const wallData = new Float32Array(WALL_TEX_W * WALL_TEX_H * 4);
  const IDENTITY_COL3 = new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]);

  const progs = {};
  const splats = createZoomInk(gl, {
    tiles: HYP_ZOOM_INK,
    passes: BASE_DYE_RES > 1024 ? [HYP_ZOOM_SPLAT_VEL_FS, HYP_ZOOM_SPLAT_DYE_FS, SPLAT_BLIT_FS] : [HYP_ZOOM_SPLAT_VEL_FS, HYP_ZOOM_SPLAT_DYE_FS],
  });
  let splatBlitP = null;
  let parentDyeAnchorFbo = null;
  // (the film run backwards, where it is shown: its mark in the window's frame, made when a film is first shown and
  // again when the window or the mark is another (turnMarkAt is where it was made, and for which mark), and its layer
  // in the window's frame, made before every frame. Both are of the piece's own fineness at most: the film is no finer.)
  let turnMarkFbo = null, turnMarkFor = '', turnLayerFbo = null, turnLayerRes = 0;
  const turnMarkAt = new Float64Array(10);
  let splatTmpFbo = null;
  let projectedSize = 0;
  let wallTex = null;

  const rt = createZoomRuntime(gl, {
    label: 'fluid-hyp-zoom-gl',
    coreFsList: [
      HYP_ZOOM_SHIFT_INIT_FS, HYP_ZOOM_CURL_FS, HYP_ZOOM_VORTICITY_CASCADE_FS, HYP_ZOOM_DIV_FS,
      HYP_ZOOM_PRESSURE_FS, HYP_ZOOM_GRAD_SUB_FS, HYP_ZOOM_ADVECT_VEL_FS, HYP_ZOOM_ADVECT_DYE_FS, HYP_ZOOM_MACCORMACK_DYE_FS,
    ],
    simRes: SIM_RES, dyeRes: BASE_DYE_RES, velFmt, dyeFmt, scalarFmt, emptyVao, perf, staggered,
    splatBudget: 3, queueSplatEarly: true,
    onAssignCore: (c) => assignZoomCoreProgs(progs, c),
    ...splats.list,
    onAllocateExtraFbos: () => {
      parentDyeAnchorFbo = createSquareFbo(gl, anchorRes, dyeFmt);
      if (BASE_DYE_RES > 1024 && !splatTmpFbo) splatTmpFbo = createSquareFbo(gl, 512, dyeFmt, gl.LINEAR);
      wallTex = createNearestDataTex(gl, WALL_TEX_W, WALL_TEX_H, wallData);
      return { fbos: [parentDyeAnchorFbo, splatTmpFbo].filter(Boolean), textures: [wallTex] };
    },
  });
  splats.setRuntime(rt);
  const film = createZoomFilm(gl, rt, HYP_ZOOM_TURN_SHOW_FS);

  const { st, methods } = createZoomState({ simRes: SIM_RES, dyeRes: BASE_DYE_RES, minDwellS: MIN_DWELL_S, detailTau: DETAIL_TAU, activeCutoff: 0.002 });
  let curHalfR = 0, curWinMode = 0, curWinCenter = [0, 0], curWinHalf = [0, 0], curFeather = 0.085, curPitch = 0;
  let curM = I3.slice(), curMDet = 1, curCinv = I3.slice();
  let sinceInk = 0;   // (for how long the dye was carried since ink was last laid into it: a stream's ink asks, zStreamNozzle)
  let lastCamera = I3, pausedAnchor = null;
  let lastRequested = null;
  const mat3Scratch = new Float32Array(9);
  const splatQBuf = new Float32Array(48 * 3), splatVRBuf = new Float32Array(48 * 3);
  const splatQRBuf = new Float32Array(48 * 4), splatColBuf = new Float32Array(12 * 4), splatRngBuf = new Float32Array(12 * 2);
  // (a packet's copies, and one copy into the splat buffers: runSplatChunks of src/fluid-zoom-core.js)
  const hypCopiesOf = (pkt) => pkt.copies || [];
  const packHypCopy = (slot, cp, push, r, dr) => {
    const o3 = slot * 3;
    const o4 = slot * 4;
    splatQBuf[o3] = cp.q[0]; splatQBuf[o3 + 1] = cp.q[1]; splatQBuf[o3 + 2] = cp.q[2];
    splatVRBuf[o3] = push ? cp.v[0] : 0; splatVRBuf[o3 + 1] = push ? cp.v[1] : 0; splatVRBuf[o3 + 2] = r;
    splatQRBuf[o4] = cp.q[0]; splatQRBuf[o4 + 1] = cp.q[1]; splatQRBuf[o4 + 2] = cp.q[2]; splatQRBuf[o4 + 3] = dr;
  };
  let pendingBlitItem = null;
  let lazySplatTmpFbo = null;
  const parallelBlitExt = typeof gl.getExtension === 'function' ? gl.getExtension('KHR_parallel_shader_compile') : null;
  let cachedWalls = [], cachedWallCount = 0, cachedInradiusCosh = 1.0, cachedDomCenter = [0, 0], cachedDomHalf = [0.96, 0.96];
  let stillFrames = 0, deepRest1024 = false, anchorDirty = true, anchorTick = 0;
  // (what the window's levers in syncWindow are handed, made once: hypZoomBase's answers, kept, and the frame's facts,
  // filled before each call; and the record of the deep rest's two answers. maxDyeRes stays 0: no caller caps the grid)
  const syncS = {
    ...hypBase, dyeOnly: false, highWall: false, forceFadeOut: false, zoom: 1, cameraStill: false,
    sameDomain: false, sameFamily: false, stillFrames: 0, deepRest1024: false, maxDyeRes: 0, isUhp: false,
    wantHalfR: 0.5, curHalfR: 0,
  };
  const syncOut = { stillFrames: 0, deepRest1024: false };
  // (and what the anchor's lever in step is handed, the same way; and the gate's lever, with the window's own thresholds)
  const anchorS = { ...hypBase, anchorDirty: true, iters: 0, anchorTick: 0 };
  const gateS = { domain: null, enterPpt: ENTER_PPT, exitPpt: EXIT_PPT, ENTER_PPT, EXIT_PPT, minDwellS: MIN_DWELL_S, exitCooldownS: 0 };
  const gateOut = { wallCountDom: 0, highWall: false, effEnterPpt: ENTER_PPT, effExitPpt: EXIT_PPT, effMinDwell: MIN_DWELL_S, effExitCooldown: 1.0 };
  const ANCHOR_RATE = 0.85, ANCHOR_LOCK = 2.6, PARENT_CRISP = 0.45;
  const parentCrispNow = () => (st.multiscale ? PARENT_CRISP : ONE_SCALE.parentCrisp);

  /** The window of the tiles' ink: the camera, how far it sees, and the walls by which a place comes home. */
  function setInkWindow(u) {
    bindDomainUniforms(u, 0);
    if (u.uWinMode != null) gl.uniform1i(u.uWinMode, curWinMode);
    if (u.uWinCenter != null) gl.uniform2f(u.uWinCenter, curWinCenter[0], curWinCenter[1]);
    if (u.uWinHalf != null) gl.uniform2f(u.uWinHalf, curWinHalf[0], curWinHalf[1]);
    if (u.uHalfR != null) gl.uniform1f(u.uHalfR, curHalfR);
    gl.uniformMatrix3fv(u.uMNow, false, toColMajor3(curM, mat3Scratch));
    bindStreamInk(u, 1);
  }

  /** What a stream's ink asks: the flow that last carried the window's dye (the fine projection where the step made
   *  one at one scale, else the window's own grid), and for how long. */
  function bindStreamInk(u, unit) {
    if (u.uInkFlow == null) return;
    gl.uniform1i(u.uInkFlow, (!st.multiscale && projectedSize && splatTmpFbo ? splatTmpFbo : rt.getFbos().vel.read).attach(unit));
    gl.uniform1f(u.uInkGap, streamInkGap(sinceInk));
    if (u.uInkLate != null) gl.uniform1f(u.uInkLate, streamInkLate(streamInkGap(sinceInk)));
  }

  function ensureHiResSplatHelper() {
    if (splatBlitP && splatTmpFbo) return true;
    try {
      if (!splatBlitP) {
        if (rt.hasParallelCompile && parallelBlitExt && typeof parallelBlitExt.COMPLETION_STATUS_KHR === 'number') {
          if (!pendingBlitItem) {
            pendingBlitItem = rt.startBatch([SPLAT_BLIT_FS])[0] || null;
            return false;
          }
          if (!gl.getProgramParameter(pendingBlitItem.prog, parallelBlitExt.COMPLETION_STATUS_KHR)) {
            return false;
          }
          splatBlitP = rt.linkCompiledItem(pendingBlitItem);
          pendingBlitItem = null;
        } else {
          splatBlitP = rt.linkCompiledItem(rt.startBatch([SPLAT_BLIT_FS])[0]);
        }
      }
      if (!splatTmpFbo) {
        splatTmpFbo = createSquareFbo(gl, 512, dyeFmt, gl.LINEAR);
        lazySplatTmpFbo = splatTmpFbo;
      }
      return !!(splatBlitP && splatTmpFbo);
    } catch {
      if (pendingBlitItem) { cleanupStagedPrograms(gl, [pendingBlitItem]); pendingBlitItem = null; }
      return false;
    }
  }

  function uploadDomainWalls(domain) {
    const walls = Array.isArray(domain.walls) ? domain.walls : [];
    const { count, inradiusCosh } = packHypWallBuf(walls, MAX_HYP_ZOOM_WALLS, WALL_TEX_W * 4, wallData);
    cachedWalls = walls;
    cachedWallCount = count;
    cachedInradiusCosh = inradiusCosh;
    const r = domain.rBox || 0.96;
    cachedDomCenter = domain.domCenter ? [domain.domCenter[0], domain.domCenter[1]] : [0, 0];
    cachedDomHalf = domain.domHalf ? [domain.domHalf[0], domain.domHalf[1]] : [r, r];

    if (wallTex) {
      gl.bindTexture(gl.TEXTURE_2D, wallTex);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, WALL_TEX_W, WALL_TEX_H, gl.RGBA, gl.FLOAT, wallData);
      gl.bindTexture(gl.TEXTURE_2D, null);
    }
  }

  function bindDomainUniforms(u, wallUnit) {
    if (u.uWallTex != null) gl.uniform1i(u.uWallTex, rt.bindTex(wallTex, wallUnit));
    if (u.uWallCount != null) gl.uniform1i(u.uWallCount, cachedWallCount);
    if (u.uMaxFoldSteps != null) gl.uniform1i(u.uMaxFoldSteps, MAX_FOLD_STEPS);
    setUniform1fIf(gl, u.uInradiusCosh, cachedInradiusCosh);
    if (u.uDomCenter != null) gl.uniform2f(u.uDomCenter, cachedDomCenter[0], cachedDomCenter[1]);
    if (u.uDomHalf != null) gl.uniform2f(u.uDomHalf, cachedDomHalf[0], cachedDomHalf[1]);
  }

  function runShiftInit(target, parentTex, w, h, forceInit, isVel, parentRes, shiftM, shiftDet, prevState, nextMode, nextCenter, nextHalf, nextM, nextMDet, simTime, plain = false, selfRead = target.read, crisp = parentCrispNow()) {
    const p = progs.shiftInitP;
    gl.useProgram(p.prog);
    gl.uniform1i(p.u.uSelf, selfRead.attach(0));
    gl.uniform1i(p.u.uParent, rt.bindTex(parentTex, 1));
    bindDomainUniforms(p.u, 2);
    if (p.u.uRes2 != null) rt.setUniform2i(p.u.uRes2, w, h);
    if (p.u.uPrevRes2 != null) rt.setUniform2i(p.u.uPrevRes2, prevState.w, prevState.h);
    if (p.u.uRes != null) gl.uniform1i(p.u.uRes, w);
    gl.uniform1i(p.u.uForceInit, forceInit ? 1 : 0);
    gl.uniform1i(p.u.uIsVel, isVel ? 1 : 0);
    gl.uniform1f(p.u.uParentRes, parentRes);
    if (p.u.uWinMode != null) gl.uniform1i(p.u.uWinMode, nextMode);
    if (p.u.uWinCenter != null) gl.uniform2f(p.u.uWinCenter, nextCenter[0], nextCenter[1]);
    if (p.u.uWinHalf != null) gl.uniform2f(p.u.uWinHalf, nextHalf[0], nextHalf[1]);
    if (p.u.uPrevWinMode != null) gl.uniform1i(p.u.uPrevWinMode, prevState.mode);
    if (p.u.uPrevWinCenter != null) gl.uniform2f(p.u.uPrevWinCenter, prevState.center[0], prevState.center[1]);
    if (p.u.uPrevWinHalf != null) gl.uniform2f(p.u.uPrevWinHalf, prevState.half[0], prevState.half[1]);
    if (p.u.uHalfR != null) gl.uniform1f(p.u.uHalfR, Math.max(nextHalf[0], nextHalf[1]));
    if (p.u.uPrevHalfR != null) gl.uniform1f(p.u.uPrevHalfR, Math.max(prevState.half[0], prevState.half[1]));
    gl.uniformMatrix3fv(p.u.uShiftM, false, shiftM === I3 ? IDENTITY_COL3 : toColMajor3(shiftM, mat3Scratch));
    gl.uniform1f(p.u.uShiftDet, shiftDet);
    gl.uniformMatrix3fv(p.u.uMNow, false, toColMajor3(nextM, mat3Scratch));
    gl.uniform1f(p.u.uMNowDet, nextMDet);
    const pw = (parentTex && (parentTex.w || parentTex.width || parentTex.size)) || 0;
    bindZoomShiftExtras(gl, p.u, st, {
      isVel, multiscale: st.multiscale, velBoxPx: target === splatTmpFbo ? 0 : ONE_SCALE.velBox,
      parentWidth: pw, parentCrisp: crisp,
      simRes: Math.max(SIM_W, SIM_H), plain, curlScale: smoothCurlScale(st.blendAlpha, st.detailTimer, DETAIL_TAU), cascadeCurlScale: 1, simTime,
    });
    rt.blit(target.write ? target.write.fbo : target.fbo, w, h);
    if (target.swap) target.swap();
  }

  function maxWinTravel(S, mode, center, half) {
    if (mode !== 1) return maxDiscTravel(S) / Math.max(1e-4, Math.max(half[0], half[1]));
    let worst = 0;
    const inv2X = 0.5 / Math.max(1e-4, half[0]), inv2Y = 0.5 / Math.max(1e-4, half[1]);
    for (const [fx, fy] of [[0, 0], [-0.3, 0], [0.3, 0], [0, -0.3], [0, 0.3]]) {
      const u = center[0] + 2 * fx * half[0];
      const v = Math.max(0.02, center[1] + 2 * fy * half[1]);
      const p = apply(S, uhpToHyp([u, v]));
      if (!(p[2] > 0)) return Infinity;
      const [u2, v2] = hypToUhp(p);
      const d = Math.hypot((u2 - u) * inv2X, (v2 - v) * inv2Y);
      if (d > worst) worst = d;
    }
    return worst;
  }

  const baseMethods = methods(rt, () => {
    rt.releaseSpareDye();
    pausedAnchor = null;
    lastRequested = null;
    projectedSize = 0; curHalfR = 0; curWinMode = 0; curWinCenter = [0, 0]; curWinHalf = [0, 0]; curFeather = 0.085; curPitch = 0;
    curM = I3.slice(); curMDet = 1; curCinv = I3.slice();
    sinceInk = 0;
    film.off(); turnMarkFor = '';
  });
  return {
    ...baseMethods,
    get simRes() { return projectedSize || Math.max(SIM_W, SIM_H); },
    get dyeRes() { return DYE_RES; },
    pressureIters: PRESSURE_ITERS,
    isSplatReady: splats.ready,
    halfR: () => curHalfR,
    winInfo: () => ({
      mode: curWinMode,
      center: curWinCenter,
      half: curWinHalf,
      dyeW: DYE_W,
      dyeH: DYE_H,
      simW: SIM_W,
      simH: SIM_H,
      feather: curFeather,
    }),
    /** How many times further the window's next lay follows a stream back, and lists its copies (STREAM_INK.late). */
    inkLate: () => (st.active && st.valid ? streamInkLate(streamInkGap(sinceInk)) : 1),
    /** The least radius that a texel of the window gives a spot, at the window's worst corner. */
    leastInk: () => {
      if (!(curWinHalf[0] > 0 && curWinHalf[1] > 0)) return 0;
      const step = Math.max((2 * curWinHalf[0]) / DYE_W, (2 * curWinHalf[1]) / DYE_H);
      if (curWinMode === 1) return 0.85 * step / Math.max(0.04, curWinCenter[1] - curWinHalf[1]);
      return 0.85 * step * (2 / Math.max(0.08, 1 - (curWinHalf[0] * curWinHalf[0] + curWinHalf[1] * curWinHalf[1])));
    },
    childInvC: () => curCinv,
    /**
     * Before a frame is drawn: the window's ink with the film in it (shownTex), where a film is shown. `layer`: the
     * engine's (fluid-turn-gl.js, layer()), or null where none is shown; `warm`: a film may come, so the program is
     * begun. The layer and the mark are pictures of the piece: each is brought into the window's frame as the piece's
     * ink is for the anchor (plainly: neither is sharpened), the layer at every call, the mark when the window or the
     * mark is another. Gives whether the picture was made.
     */
    showFilm(layer, simTime = 0, warm = false) {
      film.off();
      if (warm || layer) film.warm();
      if (!layer || !rt.isReady() || !st.active || !st.valid || !(curHalfR > 0) || !progs.shiftInitP) return false;
      const { dye } = rt.getFbos();
      if (!dye) return false;
      // (the layer is of the piece's fineness, and the window shows a part of the piece: twice the anchor's grid holds it)
      const res = Math.max(64, Math.min(2 * anchorRes, 1024, Math.max(DYE_W, DYE_H)));
      try {
        if (!turnMarkFbo) { turnMarkFbo = createSquareFbo(gl, anchorRes, dyeFmt); turnMarkFor = ''; }
        if (!turnLayerFbo || turnLayerRes !== res) {
          if (turnLayerFbo) deleteFbo(gl, turnLayerFbo);
          turnLayerFbo = null; turnLayerRes = 0;
          turnLayerFbo = createSquareFbo(gl, res, dyeFmt); turnLayerRes = res;
        }
      } catch { return false; }
      rt.setPassState();
      // (these pictures are no part of the window's step: what the step wrote last stays what it wrote last)
      const last = rt.getLastFbo();
      const curState = { mode: curWinMode, center: curWinCenter, half: curWinHalf, w: DYE_W, h: DYE_H };
      const bring = (target, tex, size) => runShiftInit(target, tex, size, size, true, false, layer.res, I3, 1, curState,
        curWinMode, curWinCenter, curWinHalf, curM, curMDet, simTime, true, dye.read, 0);
      const at = turnMarkAt;
      const same = turnMarkFor === layer.key && at[0] === curWinMode && at[1] === curWinCenter[0] && at[2] === curWinCenter[1] && at[3] === curWinHalf[0] && at[4] === curWinHalf[1]
        && at[5] === curM[0] && at[6] === curM[1] && at[7] === curM[2] && at[8] === curM[5] && at[9] === curMDet;
      if (!same) {
        bring(turnMarkFbo, layer.mark, anchorRes);
        turnMarkFor = layer.key;
        at[0] = curWinMode; at[1] = curWinCenter[0]; at[2] = curWinCenter[1]; at[3] = curWinHalf[0]; at[4] = curWinHalf[1];
        at[5] = curM[0]; at[6] = curM[1]; at[7] = curM[2]; at[8] = curM[5]; at[9] = curMDet;
      }
      bring(turnLayerFbo, layer.layer, res);
      rt.setLastFbo(last);
      return film.show(dye.read, DYE_W, DYE_H, (u) => {
        gl.uniform1i(u.uLayer, rt.bindTex(turnLayerFbo, 1));
        gl.uniform1i(u.uMask, rt.bindTex(turnMarkFbo, 2));
        gl.uniform1f(u.uGain, layer.gain);
        gl.uniform1f(u.uFlip, layer.flip);
      });
    },
    /** The ink the window shows: its own, or the picture with the film in it where showFilm made one for this frame. */
    shownTex: () => film.tex(baseMethods.dyeTex()),
    // Resolve wall crossings relative to the camera at pause. The grid
    // itself can be far off-centre, so using curM as that camera could
    // select a different copy on the very first pixel of travel.
    trackPausedCamera({ M }) {
      if (maxAbsDiff3(lastCamera, M) <= 1e-10) return;
      pausedAnchor ??= { camera: lastCamera, lookup: curCinv };
      const shift = findBestHypShift(pausedAnchor.camera, M, cachedWalls, cachedWallCount);
      curCinv = hypMul(pausedAnchor.lookup, shift);
      lastCamera = M.slice();
    },

    applySplatBatch(queue, opts = null) {
      if (!rt.isReady() || !st.active || !st.valid || !Array.isArray(queue) || queue.length === 0) return false;
      const cusps = opts && Array.isArray(opts.cusps) && opts.cusps.length > 0 ? opts.cusps : null;
      const dyeOnly = !!(opts && opts.dyeOnly);
      const tiles = opts && opts.ink && !st.multiscale ? splats.tiles() : false;
      if (tiles === null) return false;
      if (tiles) {
        const laid = splats.lay(tiles, opts.ink, rt.getFbos().dye.read.fbo, DYE_W, setInkWindow, DYE_H);
        if (laid) sinceInk = 0;
        return laid;
      }
      const passes = splats.passes();
      if (!passes) return false;
      const [splatVelP, splatDyeP] = passes;
      if (!splatBlitP && passes[2]) splatBlitP = passes[2];
      rt.setPassState();
      const { vel, dye } = rt.getFbos();
      const mNowCol = toColMajor3(curM, mat3Scratch);
      let laidDye = false;

      const flushChunk = (copyCount, pktCount, hasPush) => {
        if (hasPush && st.multiscale && !dyeOnly) {
          gl.useProgram(splatVelP.prog);
          gl.uniform1i(splatVelP.u.uTarget, vel.read.attach(0));
          bindDomainUniforms(splatVelP.u, 1);
          if (splatVelP.u.uRes2 != null) rt.setUniform2i(splatVelP.u.uRes2, SIM_W, SIM_H);
          if (splatVelP.u.uWinMode != null) gl.uniform1i(splatVelP.u.uWinMode, curWinMode);
          if (splatVelP.u.uWinCenter != null) gl.uniform2f(splatVelP.u.uWinCenter, curWinCenter[0], curWinCenter[1]);
          if (splatVelP.u.uWinHalf != null) gl.uniform2f(splatVelP.u.uWinHalf, curWinHalf[0], curWinHalf[1]);
          gl.uniformMatrix3fv(splatVelP.u.uMNow, false, mNowCol);
          gl.uniform1f(splatVelP.u.uMNowDet, curMDet);
          gl.uniform1i(splatVelP.u.uSplatCount, copyCount);
          gl.uniform3fv(splatVelP.u.uSplatQ, splatQBuf);
          gl.uniform3fv(splatVelP.u.uSplatVR, splatVRBuf);
          rt.blit(vel.write.fbo, SIM_W, SIM_H);
          vel.swap();
        }
        if (opts && opts.velOnly) return;
        const useCoarseSplat = st.multiscale && !dyeOnly && Math.max(DYE_W, DYE_H) >= 1024 && ensureHiResSplatHelper();
        const splatW = useCoarseSplat ? splatTmpFbo.size : DYE_W;
        const splatH = useCoarseSplat ? splatTmpFbo.size : DYE_H;
        gl.useProgram(splatDyeP.prog);
        gl.uniform1i(splatDyeP.u.uTarget, dye.read.attach(0));
        bindDomainUniforms(splatDyeP.u, 1);
        if (splatDyeP.u.uRes2 != null) rt.setUniform2i(splatDyeP.u.uRes2, splatW, splatH);
        if (splatDyeP.u.uWinMode != null) gl.uniform1i(splatDyeP.u.uWinMode, curWinMode);
        if (splatDyeP.u.uWinCenter != null) gl.uniform2f(splatDyeP.u.uWinCenter, curWinCenter[0], curWinCenter[1]);
        if (splatDyeP.u.uWinHalf != null) gl.uniform2f(splatDyeP.u.uWinHalf, curWinHalf[0], curWinHalf[1]);
        gl.uniformMatrix3fv(splatDyeP.u.uMNow, false, mNowCol);
        gl.uniform1i(splatDyeP.u.uCopyCount, copyCount);
        gl.uniform1i(splatDyeP.u.uPktCount, pktCount);
        if (splatDyeP.u.uAddOnly !== undefined && splatDyeP.u.uAddOnly !== null) {
          gl.uniform1i(splatDyeP.u.uAddOnly, useCoarseSplat ? 1 : 0);
        }
        gl.uniform4fv(splatDyeP.u.uSplatQR, splatQRBuf);
        gl.uniform4fv(splatDyeP.u.uPktColor, splatColBuf);
        gl.uniform2fv(splatDyeP.u.uPktRange, splatRngBuf);
        bindStreamInk(splatDyeP.u, 2);
        laidDye = true;
        if (useCoarseSplat) {
          rt.blit(splatTmpFbo.fbo, splatW, splatH);
          gl.enable(gl.BLEND);
          gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
          gl.useProgram(splatBlitP.prog);
          gl.uniform1i(splatBlitP.u.uSrc, splatTmpFbo.attach(0));
          gl.uniform2f(splatBlitP.u.uDstInv, 1 / DYE_W, 1 / DYE_H);
          rt.blit(dye.read.fbo, DYE_W, DYE_H);
          gl.disable(gl.BLEND);
        } else {
          rt.blit(dye.write.fbo, DYE_W, DYE_H);
          dye.swap();
        }
      };

      // (at most 12 packets and 48 copies a chunk; a pure cusp well is left out)
      const didAny = runSplatChunks(queue, 'H', 12, 48, hypCopiesOf, isPureCuspWell, cusps, packHypCopy, splatColBuf, splatRngBuf, flushChunk);
      if (laidDye) sinceInk = 0;
      return didAny;
    },

    syncWindow(domain, {
      M = I3, C = I3, Cinv = null, wantHalfR = 0.5, zoom = 1, parentPpt = 0,
      parentVelTex, parentDyeTex, parentDyeRes = 512, simTime = 0, dt = 1 / 60, forceFadeOut = false,
      dyeOnly = false, enterPpt = ENTER_PPT, exitPpt = EXIT_PPT, minDwellS = MIN_DWELL_S, exitCooldownS = 0,
      isUhp = false, isBand = false, winMode = 0, winCenter = null, winHalf = null, feather = 0.085,
    } = {}) {
      if (!flag('fluid.hypZoom') || !domain || domain.kind !== 'H' || !rt.pollReady()) {
        st.active = false; st.blendAlpha = 0; st.targetBlend = 0; st.detailTimer = 0;
        st.stateAge = MIN_DWELL_S; st.needsStepAfterShift = false;
        return false;
      }
      const safeDt = Math.max(0, Math.min(0.1, Number.isFinite(dt) ? dt : 1 / 60));
      st.stateAge = Math.min(10, st.stateAge + safeDt);

      // (what the gate is given, longer on a piece of twelve walls or more: hypGateTimes of src/plan-fluid-parts.js)
      gateS.domain = domain; gateS.enterPpt = enterPpt; gateS.exitPpt = exitPpt; gateS.minDwellS = minDwellS; gateS.exitCooldownS = exitCooldownS;
      hypGateTimes(dev, gateS, gateOut);
      const { highWall, effEnterPpt, effExitPpt, effMinDwell, effExitCooldown } = gateOut;

      pausedAnchor = null;
      const sameDomain = st.valid && st.domainKey === domain.key;
      const sameFamily = !sameDomain && st.valid && st.active && typeof st.domainKey === 'string' && typeof domain.key === 'string'
        && st.domainKey.split('|').slice(0, 3).join('|') === domain.key.split('|').slice(0, 3).join('|');
      const gate = evaluateSyncGate(st, {
        sameOrFamily: sameDomain || sameFamily,
        wantEnter: !forceFadeOut && (zoom > ENTER_ZOOM || parentPpt > effEnterPpt),
        wantStay: !forceFadeOut && (zoom > EXIT_ZOOM || parentPpt > effExitPpt || (st.stateAge < effMinDwell && (zoom > 1.04 || parentPpt > Math.min(1.22, effExitPpt)))),
        strongOverride: !forceFadeOut && (zoom >= 1.55 || parentPpt >= (highWall ? 3.2 : Math.max(1.85, effEnterPpt + 0.4))),
        sameDomainKey: st.domainKey === domain.key,
        dt: safeDt, tau: HYP_ZOOM_TAU_S, minDwellS: effMinDwell, exitCooldownS: effExitCooldown, targetThreshold: 0.5, fadeCutoff: 0.002, fadeCompareInclusive: true, clearValidOnFadeOut: true,
      });
      const baseM = Array.isArray(M) && M.length === 9 ? M : I3;
      if (gate !== 'active') {
        // The fading texture stays in its old chart. Move the lookup with the camera,
        // including changes of representative at walls. Taking each step separately
        // keeps the patch attached to the same copy even after a long swipe.
        if (gate === 'fading' && maxAbsDiff3(lastCamera, baseM) > 1e-10) {
          curCinv = hypMul(curCinv, findBestHypShift(lastCamera, baseM, cachedWalls, cachedWallCount));
          lastCamera = baseM.slice();
        }
        lastRequested = null;
        stillFrames = 0;
        deepRest1024 = false;
        anchorDirty = true;
        return gate === 'fading';
      }

      lastCamera = baseM.slice();
      const childC = Array.isArray(C) && C.length === 9 ? C : I3;
      const childCinv = Array.isArray(Cinv) && Cinv.length === 9 ? Cinv.slice() : hypInv(childC);
      const nextM = childC === I3 ? baseM.slice() : hypMul(baseM, childC);
      const nextMDet = hypDet(nextM) < 0 ? -1 : 1;
      const wasActive = (sameDomain || sameFamily) && st.active;
      // The visible crop can shrink much faster than the whole disc.
      // Use the half-plane's two-step resize hysteresis for it too.
      const shiftedDisc = !isUhp && !isBand && childC[8] > 1;
      syncS.isUhp = isUhp || shiftedDisc; syncS.wantHalfR = wantHalfR; syncS.curHalfR = curHalfR;
      const shrink = hypWindowShrink(dev, syncS);
      if (st.domainKey !== domain.key) uploadDomainWalls(domain);

      const hasPrevFamily = (sameDomain || sameFamily) && curHalfR > 0;
      const shiftM = hasPrevFamily ? findBestHypShift(curM, nextM, cachedWalls, cachedWallCount) : I3.slice();
      const shiftDet = hypDet(shiftM) < 0 ? -1 : 1;
      const nextMode = winMode === 1 && winHalf && winHalf[0] > 0 && winHalf[1] > 0 ? 1 : 0;
      const hasCustomHalf = !!(winHalf && winHalf[0] > 0 && winHalf[1] > 0);
      const wantHalfX = hasCustomHalf ? winHalf[0] : wantHalfR;
      const wantHalfY = hasCustomHalf ? winHalf[1] : wantHalfR;
      const nextCenter = (hasCustomHalf && winCenter) ? [winCenter[0], winCenter[1]] : [0, 0];
      const nextFeather = hasCustomHalf && feather > 0 ? feather : 0.085;
      const wantAr = hasCustomHalf ? Math.max(0.25, Math.min(4, wantHalfX / Math.max(1e-5, wantHalfY))) : 1;

      // (a tablet's deep rest, a rule with memory: hypZoomFrameNext of src/plan-fluid-parts.js)
      const shiftEpsPre = Math.max(1e-4, 0.5 * (curHalfR || 0.5) / Math.max(64, DYE_RES));
      const wantPitchPre = hasCustomHalf ? Math.max((2 * wantHalfX) / DYE_W, (2 * wantHalfY) / DYE_H) : 0;
      const sameShapePre = hasPrevFamily && sameDomain && nextMode === curWinMode
        && (hasCustomHalf
          ? (curPitch > 0 && Math.abs(snapPitch(wantPitchPre, !shrink ? curPitch : 0) - curPitch) <= 1e-6
              && Math.abs(Math.log(wantAr / (DYE_W / Math.max(1, DYE_H)))) < 0.22)
          : Math.abs(snapHypSpan(wantHalfR, !shrink && (sameDomain || sameFamily) ? curHalfR : 0) - curHalfR) <= 1e-6);
      // Small pans move the lookup but can leave curM behind permanently.
      // Measure tablet rest against the last requested view in that case.
      const cameraStill = sameShapePre
        && (maxAbsDiff3(shiftM, I3) <= shiftEpsPre || (lastRequested !== null && maxAbsDiff3(lastRequested, nextM) <= shiftEpsPre));
      lastRequested = hypBase.isTabletHigh ? nextM : null;
      syncS.dyeOnly = dyeOnly; syncS.highWall = highWall; syncS.forceFadeOut = forceFadeOut; syncS.zoom = zoom;
      syncS.cameraStill = cameraStill; syncS.sameDomain = sameDomain; syncS.sameFamily = sameFamily;
      syncS.stillFrames = stillFrames; syncS.deepRest1024 = deepRest1024;
      hypZoomFrameNext(dev, syncS, syncOut);
      stillFrames = syncOut.stillFrames;
      deepRest1024 = syncOut.deepRest1024;

      // (the ink grid the window wants, capped: hypZoomDyeRes of src/plan-fluid-parts.js)
      syncS.deepRest1024 = deepRest1024; syncS.isUhp = isUhp; syncS.DYE_RES = DYE_RES;
      const targetBudgetSide = hypZoomDyeRes(dev, syncS);
      const curAr = DYE_W / Math.max(1, DYE_H);
      const keepAr = hasCustomHalf && sameDomain && Math.abs(Math.log(wantAr / curAr)) < 0.22
        && Math.abs(Math.log((DYE_W * DYE_H) / (targetBudgetSide * targetBudgetSide))) < 0.25;
      const sideCap = highWall ? Math.min(maxTexSize, targetBudgetSide) : maxTexSize;
      const [wantDyeW, wantDyeH] = keepAr
        ? [DYE_W, DYE_H]
        : (hasCustomHalf ? rectGridSize(targetBudgetSide, wantAr, sideCap, 256, 64) : [targetBudgetSide, targetBudgetSide]);
      const [wantSimW, wantSimH] = keepAr
        ? [SIM_W, SIM_H]
        : (hasCustomHalf ? rectGridSize(SIM_RES, wantDyeW / wantDyeH, Math.max(256, SIM_RES * 2), 64, 16) : [SIM_RES, SIM_RES]);
      // On desktop the first pinch can replace the warm grid with 1536
      // and then need it back 32 ms later. Only hold a spare for this
      // crossing. Phones, tablets and the smaller high-wall cap opt out.
      let dyeResChanged = false;
      if (wantDyeW !== DYE_W || wantDyeH !== DYE_H || wantSimW !== SIM_W || wantSimH !== SIM_H) {
        const keepDye = !dev.isPhone && !hypBase.isTabletHigh && !highWall
          && wantDyeW === wantDyeH && DYE_W === DYE_H
          && Math.min(DYE_RES, wantDyeW) === 1536 && Math.max(DYE_RES, wantDyeW) <= 2560;
        const sizeChanged = rt.resizeGrid(wantDyeW, wantDyeH, wantSimW, wantSimH, keepDye ? 120 : 0);
        if (sizeChanged) {
          const [nw, nh] = rt.getDyeSize();
          const [sw, sh] = rt.getSimSize();
          dyeResChanged = nw !== DYE_W || nh !== DYE_H || sw !== SIM_W || sh !== SIM_H;
          DYE_W = nw; DYE_H = nh; DYE_RES = Math.max(nw, nh);
          SIM_W = sw; SIM_H = sh;
        }
      }

      // Quantize the conformal pitch (2*half/res) in half-octaves with hysteresis so gentle zoom never churns.
      const prevState = { mode: curWinMode, center: curWinCenter.slice(), half: curWinHalf.slice(), w: DYE_W, h: DYE_H };
      let nextHalfX, nextHalfY, nextHalfR;
      if (hasCustomHalf) {
        const wantPitch = Math.max((2 * wantHalfX) / DYE_W, (2 * wantHalfY) / DYE_H);
        const allowHyst = !shrink && (sameDomain || sameFamily) && nextMode === curWinMode && !dyeResChanged && curPitch > 0;
        const usePitch = snapPitch(wantPitch, allowHyst ? curPitch : 0);
        nextHalfX = 0.5 * usePitch * DYE_W;
        nextHalfY = 0.5 * usePitch * DYE_H;
        // Clamp disc mode corners strictly inside the unit disc while preserving equal texel pitch.
        if (nextMode === 0) {
          const lim = 0.92;
          if (nextHalfX > lim || nextHalfY > lim) {
            const s = lim / Math.max(nextHalfX, nextHalfY);
            nextHalfX *= s; nextHalfY *= s;
          }
        }
        curPitch = Math.max((2 * nextHalfX) / DYE_W, (2 * nextHalfY) / DYE_H);
        nextHalfR = Math.max(nextHalfX, nextHalfY);
      } else {
        nextHalfR = snapHypSpan(wantHalfR, !shrink && (sameDomain || sameFamily) ? curHalfR : 0);
        nextHalfX = nextHalfR;
        nextHalfY = nextHalfR;
        curPitch = (2 * nextHalfR) / DYE_W;
      }

      const preserveFamily = (sameDomain || sameFamily) && !dyeResChanged;
      const coldInit = !preserveFamily || !(curWinHalf[0] > 0 && curWinHalf[1] > 0);
      const modeChanged = preserveFamily && nextMode !== curWinMode;
      const octaveChanged = preserveFamily && (Math.abs(nextHalfX - curWinHalf[0]) > 1e-6 || Math.abs(nextHalfY - curWinHalf[1]) > 1e-6);
      const centerChanged = preserveFamily && (Math.abs(nextCenter[0] - curWinCenter[0]) > 0.04 * nextHalfX || Math.abs(nextCenter[1] - curWinCenter[1]) > 0.04 * nextHalfY);
      // In a moving window, let the lookup follow small camera
      // steps without filtering the whole dye grid on each step.
      const shiftEps = Math.max(1e-4, 0.5 * (curHalfR || 0.5) / Math.max(64, DYE_RES));
      const keepGrid = sameDomain && !coldInit && !modeChanged && !octaveChanged && !centerChanged
        && maxWinTravel(shiftM, curWinMode, curWinCenter, curWinHalf) < 0.016;
      const needReproject = !keepGrid && (coldInit || modeChanged || octaveChanged || centerChanged || maxAbsDiff3(shiftM, I3) > shiftEps);
      if (needReproject || !sameDomain) anchorDirty = true;

      if (coldInit) {
        st.blendAlpha = 0; st.detailTimer = 0;
        if (!wasActive || st.targetBlend <= 0.5) st.stateAge = 0;
      } else {
        if (!wasActive || st.targetBlend <= 0.5) st.stateAge = 0;
        if (st.multiscale) {
          if (sameFamily) st.detailTimer = Math.min(st.detailTimer, DETAIL_TAU * 0.40);
          else if (octaveChanged && nextHalfR > curHalfR) st.detailTimer = Math.min(st.detailTimer, DETAIL_TAU * 0.60);
        }
      }
      st.targetBlend = 1;
      advanceEnterRamp(st, safeDt, HYP_ZOOM_TAU_S, DETAIL_TAU);

      const prevHalfR = curHalfR;
      const wasValid = st.valid;
      st.domainKey = domain.key;
      if (keepGrid) {
        curCinv = hypMul(shiftM, childCinv);
      } else {
        curHalfR = nextHalfR; curWinMode = nextMode; curWinCenter = nextCenter; curWinHalf = [nextHalfX, nextHalfY]; curFeather = nextFeather;
        curM = nextM; curMDet = nextMDet; curCinv = childCinv;
      }
      st.active = true;

      if (!preserveFamily) st.pendingTransition = { kind: 'init', prevSpan: wasValid ? 2 * prevHalfR : 0, newSpan: 2 * curHalfR, abrupt: false };
      else if (octaveChanged) st.pendingTransition = { kind: 'octave', prevSpan: 2 * prevHalfR, newSpan: 2 * curHalfR, abrupt: false };

      if (needReproject && parentVelTex && parentDyeTex) {
        const { vel, dye } = rt.getFbos();
        finishZoomReproject(
          rt, st, Math.max(SIM_W, SIM_H), coldInit, coldInit,
          dyeOnly ? null : () => runShiftInit(vel, parentVelTex, SIM_W, SIM_H, coldInit, true, parentDyeRes, shiftM, shiftDet, prevState, curWinMode, curWinCenter, curWinHalf, curM, curMDet, simTime),
          () => runShiftInit(dye, parentDyeTex, DYE_W, DYE_H, coldInit, false, parentDyeRes, shiftM, shiftDet, prevState, curWinMode, curWinCenter, curWinHalf, curM, curMDet, simTime),
        );
      }
      st.valid = true;
      return true;
    },

    step({
      dt = 1 / 60, simTime = 0, velFade = 0.985, dyeFade = 0.9975, curlStrength = 28.0,
      viscosity = undefined, parentVelTex, parentDyeTex, parentDyeRes = 512,
      dyeAdvect = 'maccormack', pressureIters = undefined, dyeOnly = false, jetRadius = 0,
    } = {}) {
      if (!rt.isReady() || !st.active || !st.valid || !(curHalfR > 0)) return false;
      const ps = prepareZoomStep(st, {
        dt, clampDt: true, velFade, dyeFade, curlStrength, viscosity,
        simRes: SIM_RES, blendTau: HYP_ZOOM_TAU_S, detailTau: DETAIL_TAU, targetThreshold: 0.5,
        maxPressureIters: PRESSURE_ITERS, pressureIters, fadeAlphaCut: 0.002, fadeInclusive: true,
      });
      if (!ps) { st.blendAlpha = 0; st.active = false; st.valid = false; return false; }
      rt.setPassState();

      const { iters, vt, velDissip, dyeDissip } = ps;
      const mNowCol = toColMajor3(curM, mat3Scratch);
      const lockFrac = lockFactorNow(st.detailTimer, DETAIL_TAU);
      const oneScaleTaper = st.multiscale || curHalfR >= 0.15 ? 1.0 : Math.max(0.0, Math.min(1.0, (curHalfR - 0.03) / 0.12));
      const anchorRate = (st.multiscale ? ANCHOR_RATE : ONE_SCALE.anchorRate) * oneScaleTaper;
      const { vel, dye } = rt.getFbos();
      const bindAnchorDye = (unit) => (parentDyeAnchorFbo ? parentDyeAnchorFbo.attach(unit) : rt.bindTex(parentDyeTex, unit));

      // One scale projects parent flow, with no local velocity solve. The
      // multiscale splat target is idle here. Only a float target can store
      // signed velocity. Read the old velocity from a different attachment.
      const projectedVel = !st.multiscale && !dyeOnly && splatTmpFbo?.size > Math.max(SIM_W, SIM_H)
        && dyeFmt.type === gl.HALF_FLOAT && needsFineProjection(jetRadius, curHalfR, Math.max(SIM_W, SIM_H))
        ? splatTmpFbo : null;
      const curState = { mode: curWinMode, center: curWinCenter, half: curWinHalf, w: DYE_W, h: DYE_H };
      const project = (target, w, h = w) => runShiftInit(target, parentVelTex, w, h, true, true, parentDyeRes,
        I3, 1, curState, curWinMode, curWinCenter, curWinHalf, curM, curMDet, simTime, true, vel.read);
      // On returning to a local solve the old double buffer no longer tracks
      // the parent. Refresh it before curl, even if splats reused the target.
      if (!dyeOnly) {
        if (projectedSize && st.multiscale) project(vel, SIM_W, SIM_H);
        projectedSize = projectedVel?.size || 0;
      }
      const bindWin = (u) => {
        if (u.uWinMode != null) gl.uniform1i(u.uWinMode, curWinMode);
        if (u.uWinCenter != null) gl.uniform2f(u.uWinCenter, curWinCenter[0], curWinCenter[1]);
        if (u.uWinHalf != null) gl.uniform2f(u.uWinHalf, curWinHalf[0], curWinHalf[1]);
        if (u.uHalfR != null) gl.uniform1f(u.uHalfR, curHalfR);
      };
      if (!dyeOnly) sinceInk += dt;
      runZoomPdeStep({
        gl, rt, progs, simRes: Math.max(SIM_W, SIM_H), dyeRes: DYE_RES,
        simW: SIM_W, simH: SIM_H, dyeW: DYE_W, dyeH: DYE_H, iters, dt, velDissip, dyeDissip,
        curlScale: smoothCurlScale(st.blendAlpha, st.detailTimer, DETAIL_TAU), vt,
        velLock: Math.min(0.85, (3.4 + 14.0 * lockFrac) * dt),
        dyeLock: Math.min(0.78, ((st.multiscale ? ANCHOR_LOCK : ONE_SCALE.anchorRate * oneScaleTaper) + 12.0 * lockFrac) * dt),
        anchorRate, seepRate: st.seepRate, seepCap: st.seepCap,
        simTime,
        dyeAdvect,
        multiscale: st.multiscale,
        useOneScaleVel: true,
        projectedVel,
        onOneScaleVel: () => project(projectedVel || vel, projectedVel ? projectedSize : SIM_W, projectedVel ? projectedSize : SIM_H),
        bindExtent: bindWin,
        bindAdvectVelExtent: bindWin,
        bindVorticityExtra: (u) => {
          gl.uniform1i(u.uParentVel, rt.bindTex(parentVelTex, 3));
          bindDomainUniforms(u, 4);
          bindWin(u);
          gl.uniformMatrix3fv(u.uMNow, false, mNowCol);
          gl.uniform1f(u.uMNowDet, curMDet);
        },
        bindPressureSize: (u, sw, sh) => {
          if (u.uRes2 != null) rt.setUniform2i(u.uRes2, sw, sh);
          if (u.uRes != null) gl.uniform1i(u.uRes, sw);
        },
        onBeforeDyeAnchor: () => {
          if (!dyeOnly && parentDyeTex && parentDyeAnchorFbo) {
            // (whether the anchor is made again in this step: hypAnchorCadence of src/plan-fluid-parts.js)
            anchorS.anchorDirty = anchorDirty; anchorS.iters = iters; anchorS.anchorTick = anchorTick;
            if (hypAnchorCadence(dev, anchorS)) {
              runShiftInit(parentDyeAnchorFbo, parentDyeTex, anchorRes, anchorRes, true, false, parentDyeRes, I3, 1, curState, curWinMode, curWinCenter, curWinHalf, curM, curMDet, simTime, true, dye.read);
              anchorDirty = false;
            }
            anchorTick++;
          }
        },
        bindDyeAdvectExtra: (u) => {
          gl.uniform1i(u.uParentDye, bindAnchorDye(2));
        },
        bindDyeMacCormackExtra: (u) => {
          gl.uniform1i(u.uParentDye, bindAnchorDye(3));
          if (u.uRes2 != null) rt.setUniform2i(u.uRes2, DYE_W, DYE_H);
          if (u.uRes != null) gl.uniform1i(u.uRes, DYE_W);
        },
        dyeOnly,
      });
      return true;
    },

    dispose() {
      if (pendingBlitItem) { cleanupStagedPrograms(gl, [pendingBlitItem]); pendingBlitItem = null; }
      if (lazySplatTmpFbo) { deleteFbo(gl, lazySplatTmpFbo); lazySplatTmpFbo = null; }
      if (turnMarkFbo) { deleteFbo(gl, turnMarkFbo); turnMarkFbo = null; turnMarkFor = ''; }
      if (turnLayerFbo) { deleteFbo(gl, turnLayerFbo); turnLayerFbo = null; turnLayerRes = 0; }
      film.dispose();
      rt.dispose([...new Set([...splats.take(), splatBlitP, film.take()].filter(Boolean))]);
      splatBlitP = null;
      parentDyeAnchorFbo = splatTmpFbo = wallTex = null;
      baseMethods.invalidate();
    },
  };
}
