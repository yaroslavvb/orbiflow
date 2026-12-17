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
  INK_TILE_VS_GLSL, INK_FS_HEAD, H_NEAR_GLSL, inkLoopGLSL, createZoomInk,
} from './fluid-gl-ink.js';
import {
  QUAD_VS, GLSL_HDR, clampVelGLSL, ZOOM_NOISE_GLSL, buildSampleCrispGLSL,
  buildZoomCurlDiffGLSL, buildZoomVelBoxGLSL, buildZoomCoreShaders,
  createSquareFbo, createNearestDataTex, createZoomRuntime, createZoomState,
  assignZoomCoreProgs, bindZoomShiftExtras, prepareZoomStep, runSplatChunks,
  finishZoomReproject, buildZoomSplatPktLoopGLSL, advanceEnterRamp, runZoomPdeStep,
  evaluateSyncGate, buildDyeAnchorBlock, ZOOM_SPLAT_INK_GLSL,
  lockFactorNow, smoothCurlScale, setUniform1fIf, snapHalfSpan,
} from './fluid-zoom-core.js';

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
vec3 e1Vec(vec2 z) {
  float s = 1.0 / max(1e-5, 1.0 - clampDiscZ(z));
  return vec3(s * (1.0 + z.x * z.x - z.y * z.y), s * (2.0 * z.x * z.y), s * (2.0 * z.x));
}
vec3 e2Vec(vec2 z) {
  float s = 1.0 / max(1e-5, 1.0 - clampDiscZ(z));
  return vec3(s * (2.0 * z.x * z.y), s * (1.0 - z.x * z.x + z.y * z.y), s * (2.0 * z.y));
}
float mdot(vec3 a, vec3 b) { return a.x * b.x + a.y * b.y - a.z * b.z; }
vec2 uvToZ(vec2 uv, float halfR) { return (uv * 2.0 - 1.0) * halfR; }
float lamHZ(vec2 z) { return 2.0 / max(0.08, 1.0 - dot(z, z)); }
float lamHUv(vec2 uv, float halfR) { return lamHZ(uvToZ(uv, halfR)); }
vec2 zToDomUv(vec2 z, vec2 domCenter, vec2 domHalf) {
  return clamp((z - domCenter) / max(vec2(1e-5), 2.0 * domHalf) + 0.5, 0.001, 0.999);
}
vec2 pullBackVel(mat3 M, float detM, vec2 zSrc, vec2 zDst, vec2 vDst) {
  vec3 w1 = M * e1Vec(zSrc);
  float c0 = mdot(w1, e1Vec(zDst));
  float s0 = mdot(w1, e2Vec(zDst));
  float cl = length(vec2(c0, s0));
  vec2 cs = cl > 1e-6 ? vec2(c0, s0) / cl : vec2(1.0, 0.0);
  return vec2(cs.x * vDst.x + cs.y * vDst.y, detM * (-cs.y * vDst.x + cs.x * vDst.y));
}
`;

const SAMPLE_CRISP_GLSL = buildSampleCrispGLSL({ fnName: 'sampleDyeCrisp' });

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
float hSymPsi(
  vec2 z, float freq, float t, float seamWidth,
  mat3 Mnow, float MnowDet,
  sampler2D wallTex, int wallCount, int maxFoldSteps, float inradiusCosh
) {
  vec3 pDom = Mnow * fromDisc(z);
  vec3 q;
  mat3 dummyM;
  float detFold;
  float minD;
  foldHypDomain(pDom, wallTex, wallCount, maxFoldSteps, inradiusCosh, false, true, q, dummyM, detFold, minD);
  float seamFade = wallCount > 0 ? smoothstep(0.0, max(1e-4, seamWidth), minD) : 1.0;
  return detFold * MnowDet * seamFade * zStreamRaw(toDisc(q) * freq, t);
}
vec2 hSymCurlNoise(
  vec2 z, float freq, float t, float epsZ, float seamWidth,
  mat3 Mnow, float MnowDet,
  sampler2D wallTex, int wallCount, int maxFoldSteps, float inradiusCosh
) {
  float lam = lamHZ(z);
${buildZoomCurlDiffGLSL('hSymPsi', 'z', 'epsZ', ', freq, t, seamWidth, Mnow, MnowDet, wallTex, wallCount, maxFoldSteps, inradiusCosh', ' * lam')}
}
vec2 hSymCurlFast(
  vec2 z, mat3 Mtot, float detTot, float minD,
  float freq, float t, float epsZ, float seamWidth, int wallCount
) {
  float seamFade = wallCount > 0 ? smoothstep(0.0, max(1e-4, seamWidth), minD) : 1.0;
  if (seamFade <= 1e-4) return vec2(0.0);
  float s = detTot * seamFade;
  float pL = s * zStreamRaw(toDisc(Mtot * fromDisc(z - vec2(epsZ, 0.0))) * freq, t);
  float pR = s * zStreamRaw(toDisc(Mtot * fromDisc(z + vec2(epsZ, 0.0))) * freq, t);
  float pB = s * zStreamRaw(toDisc(Mtot * fromDisc(z - vec2(0.0, epsZ))) * freq, t);
  float pT = s * zStreamRaw(toDisc(Mtot * fromDisc(z + vec2(0.0, epsZ))) * freq, t);
  float lam = lamHZ(z);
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
${H_WALL_UNIFORMS}uniform int uRes;
uniform int uForceInit;
uniform int uIsVel;
uniform float uParentRes;
uniform float uHalfR;
uniform float uPrevHalfR;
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
  vec2 uv = (vec2(dst) + 0.5) / float(uRes);
  vec2 z = uvToZ(uv, uHalfR);

  if (uForceInit == 0 && uPrevHalfR > 0.005) {
    vec3 pPrev = uShiftM * fromDisc(z);
    pPrev.z = sqrt(1.0 + pPrev.x * pPrev.x + pPrev.y * pPrev.y);
    vec2 zPrev = toDisc(pPrev);
    vec2 prevUv = zPrev / (2.0 * uPrevHalfR) + 0.5;
    float margin = 1.5 / float(max(1, uRes));
    if (prevUv.x > margin && prevUv.x < 1.0 - margin && prevUv.y > margin && prevUv.y < 1.0 - margin) {
      if (uIsVel == 0) {
        o = sampleDyeCrisp(uSelf, prevUv, float(uRes), abs(uHalfR - uPrevHalfR) < 1e-4 ? 0.04 : 0.45);
        return;
      }
      vec2 vPrev = textureLod(uSelf, prevUv, 0.0).xy;
      vec2 vel = pullBackVel(uShiftM, uShiftDet, z, zPrev, vPrev);
` + clampVelGLSL('vel') + `
      o = vec4(vel, 0.0, 1.0);
      return;
    }
  }

  vec3 pDom = uMNow * fromDisc(z);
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
    vec2 v = pullBackVel(Mtot, detTot, z, zIn, vPar);
    float spd = length(v);
    if (spd > 1e-3 && uCascadeAmp > 0.0) {
      float freq = clamp(7.0 / max(0.02, uHalfR), 8.0, 220.0);
      v += hSymCurlNoise(z, freq, uTime, 0.004 * uHalfR, 0.04, uMNow, uMNowDet, uWallTex, uWallCount, uMaxFoldSteps, uInradiusCosh) * (0.12 * spd * uCascadeAmp);
    }
` + clampVelGLSL('v') + `
    o = vec4(v, 0.0, 1.0);
    return;
  }
  o = sampleDyeCrisp(uParent, pUv, uParentRes, uParentCrisp);
}`;

const H_DYE_ANCHOR_UNIFORMS = `uniform float uDyeLock;\nuniform float uAnchorRate;\n`;
const {
  curl: HYP_ZOOM_CURL_FS, vorticity: HYP_ZOOM_VORTICITY_CASCADE_FS, div: HYP_ZOOM_DIV_FS, pressure: HYP_ZOOM_PRESSURE_FS,
  gradSub: HYP_ZOOM_GRAD_SUB_FS, advectVel: HYP_ZOOM_ADVECT_VEL_FS, advectDye: HYP_ZOOM_ADVECT_DYE_FS, macCormackDye: HYP_ZOOM_MACCORMACK_DYE_FS,
} = buildZoomCoreShaders({
  commonGlsl: HYP_COMMON_GLSL, extraVorticityGlsl: WALL_FOLD_GLSL + HYP_SYM_CURL_GLSL, lamFn: 'lamHUv', sizeUniform: 'int uRes', damped: true,
  extraVorticityUniforms: `uniform sampler2D uParentVel;\n${H_WALL_UNIFORMS}uniform float uHalfR;\nuniform float uMNowDet;\nuniform vec2 uDomCenter;\nuniform vec2 uDomHalf;\n`,
  coordInit: '  vec2 z = uvToZ(uv, uHalfR);',
  parentVelBlock: `  vec3 pDom = uMNow * fromDisc(z);\n  vec3 q; mat3 Mfold; float detFold, minD;\n  foldHypDomain(pDom, uWallTex, uWallCount, uMaxFoldSteps, uInradiusCosh, true, needCascade, q, Mfold, detFold, minD);\n  vec2 zIn = toDisc(q), pUv = zToDomUv(zIn, uDomCenter, uDomHalf);\n  mat3 Mtot = Mfold * uMNow; float detTot = detFold * uMNowDet;\n  vec2 parentVel = pullBackVel(Mtot, detTot, z, zIn, textureLod(uParentVel, pUv, 0.0).xy);`,
  lazyNeighbors: true,
  cascadeBody: `      float freq = clamp(14.0 / max(0.02, uHalfR), 16.0, 240.0);\n      vec2 cn = hSymCurlFast(z, Mtot, detTot, minD, freq, uTime, 0.004 * uHalfR, 0.04, uWallCount);`,
  anchorUniforms: H_DYE_ANCHOR_UNIFORMS,
  anchorBody: (smoothTex) => buildDyeAnchorBlock({
    guardAndSample: '    vec4 parentCol = texture(uParentDye, uv);',
    smoothTex, blurRadius: 'max(10.0 * uTexelSize, vec2(min(0.085, 0.0028 / max(0.02, uHalfR))))', edgeWidth: '0.025', edgeMix: '0.25',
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
${H_WALL_UNIFORMS}uniform int uRes;
uniform float uHalfR;
uniform float uMNowDet;
uniform int uSplatCount;
uniform vec3 uSplatQ[48];
uniform vec3 uSplatVR[48];
out vec4 o;
` + HYP_COMMON_GLSL + WALL_FOLD_GLSL + `
void main() {
  ivec2 ij = ivec2(gl_FragCoord.xy);
  vec2 uv = (vec2(ij) + 0.5) / float(uRes);
  vec2 z = uvToZ(uv, uHalfR);
  vec2 vel = texelFetch(uTarget, ij, 0).xy;
  if (dot(z, z) >= 0.996) {
    o = vec4(vel, 0.0, 1.0);
    return;
  }
  vec3 pDom = uMNow * fromDisc(z);
  vec3 q;
  mat3 Mfold;
  float detFold;
  float minD;
  foldHypDomain(pDom, uWallTex, uWallCount, uMaxFoldSteps, uInradiusCosh, true, false, q, Mfold, detFold, minD);
  vec2 zIn = toDisc(q);
  float minR = 1.15 * (2.0 * uHalfR / float(uRes)) * lamHZ(z);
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
  if (dot(vDomAdd, vDomAdd) > 1e-12) vel += pullBackVel(Mfold * uMNow, detFold * uMNowDet, z, zIn, vDomAdd);
` + clampVelGLSL('vel') + `
  o = vec4(vel, 0.0, 1.0);
}`;

const HYP_ZOOM_SPLAT_DYE_FS = GLSL_HDR + `
uniform sampler2D uTarget;
${H_WALL_UNIFORMS}uniform int uRes;
uniform float uHalfR;
uniform int uCopyCount;
uniform int uPktCount;
uniform int uAddOnly;
uniform vec4 uSplatQR[48];
uniform vec4 uPktColor[12];
uniform vec2 uPktRange[12];
out vec4 o;
` + HYP_COMMON_GLSL + WALL_FOLD_GLSL + ZOOM_SPLAT_INK_GLSL + `
void main() {
  ivec2 ij = ivec2(gl_FragCoord.xy);
  vec2 uv = (vec2(ij) + 0.5) / float(uRes);
  vec2 z = uvToZ(uv, uHalfR);
  vec4 cur = uAddOnly != 0 ? vec4(0.0) : texelFetch(uTarget, ij, 0);
  if (dot(z, z) >= 0.996) { o = cur; return; }
  vec3 q; mat3 dummyM; float dummyDet, dummyD;
  foldHypDomain(uMNow * fromDisc(z), uWallTex, uWallCount, uMaxFoldSteps, uInradiusCosh, false, false, q, dummyM, dummyDet, dummyD);
  float minR = 0.85 * (2.0 * uHalfR / float(uRes)) * lamHZ(z);
` + buildZoomSplatPktLoopGLSL({
  maxPkt: 12,
  maxCopy: 48,
  copies: 'uSplatQR',
  argExpr: '2.0 * max(0.0, q.z * uSplatQR[i].z - q.x * uSplatQR[i].x - q.y * uSplatQR[i].y - 1.0) / r2',
  boostScale: '1.05',
  boostCap: '0.50',
}) + `
  o = cur;
}`;

export const HYP_ZOOM_SPLAT_SHADERS = Object.freeze({
  HYP_ZOOM_SPLAT_VEL_FS,
  HYP_ZOOM_SPLAT_DYE_FS,
});

// The ink of a step in the child's window, laid only where it falls (fluid-gl-ink.js). The window is the plane about
// the camera, and the copies of a spot are those about the piece, so that every place of the window is brought home
// first. The passes brought home each texel of the window, twelve spots at a time. Here the corner of a tile brings
// home its middle, and keeps the element that did it: where the whole tile comes home by that element its texels are
// taken there by one product, and only the tiles over a wall fold each texel for itself.
const HYP_ZOOM_INK_VS = GLSL_HDR + INK_TILE_VS_GLSL + `
${H_WALL_UNIFORMS}uniform float uHalfR;
flat out mat3 vHome;
` + HYP_COMMON_GLSL + WALL_FOLD_GLSL + H_NEAR_GLSL + `
void main() {
  vec2 lo, hi;
  tileTexels(lo, hi);
  float res = float(uRes);
  vec2 z = inDisc(uvToZ(0.5 * (lo + hi) / res, uHalfR));
  float circle = 0.0, rim = 0.0;
  for (int k = 0; k < 4; k++) {
    vec2 c = uvToZ(vec2((k & 1) == 0 ? lo.x - 0.5 : hi.x + 0.5, (k & 2) == 0 ? lo.y - 0.5 : hi.y + 0.5) / res, uHalfR);
    rim = max(rim, dot(c, c));
    circle = max(circle, spread(z, inDisc(c)));
  }
  vec3 q; mat3 home; float flip, inside;
  foldHypDomain(uMNow * fromDisc(z), uWallTex, uWallCount, uMaxFoldSteps, uInradiusCosh, true, true, q, home, flip, inside);
  vHome = home * uMNow;
  bool overWall = inside <= sqrt(circle * (circle + 2.0)) * 1.02 + 1e-4;
  if (!overWall) nameNearH(q, circle, 0.85 * (2.0 * uHalfR / res) * (2.0 / max(0.08, 1.0 - rim)));
  placeCorner(lo, hi, overWall);
}`;

const HYP_ZOOM_INK_FS = INK_FS_HEAD + `
${H_WALL_UNIFORMS}uniform float uHalfR;
flat in mat3 vHome;
` + HYP_COMMON_GLSL + WALL_FOLD_GLSL + ZOOM_SPLAT_INK_GLSL + `
void main() {
  vec2 z = uvToZ(gl_FragCoord.xy / float(uRes), uHalfR);
  if (dot(z, z) >= 0.996) { o = vec4(0.0); return; }
  vec3 q;
  if (vAll != 0) {
    mat3 m; float d, e;
    foldHypDomain(uMNow * fromDisc(z), uWallTex, uWallCount, uMaxFoldSteps, uInradiusCosh, false, false, q, m, d, e);
  } else {
    q = vHome * fromDisc(z);
    q.z = sqrt(1.0 + dot(q.xy, q.xy));
  }
  float minR = 0.85 * (2.0 * uHalfR / float(uRes)) * lamHZ(z);` + inkLoopGLSL({
  hyperbolic: true,
  lay: '          cur = zBlendSplatInk(cur, min(1.2, wSum), uInkCol[ink], 1.05, 0.50);',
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

/** Pure half-octave Poincaré-disc half-extent quantizer with hysteresis (exported for unit tests). */
export const snapHypSpan = (wantHalfR, prevHalfR = 0) => snapHalfSpan(wantHalfR, prevHalfR, 6, 1.03, 0.5);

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

  const { st, methods } = createZoomState({ simRes: SIM_RES, dyeRes: BASE_DYE_RES, minDwellS: MIN_DWELL_S, detailTau: DETAIL_TAU, activeCutoff: 0.002 });
  let curHalfR = 0, curM = I3.slice(), curMDet = 1, curCinv = I3.slice();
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
    gl.uniform1f(u.uHalfR, curHalfR);
    gl.uniformMatrix3fv(u.uMNow, false, toColMajor3(curM, mat3Scratch));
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

  function runShiftInit(target, parentTex, size, forceInit, isVel, parentRes, shiftM, shiftDet, prevHalfR, nextHalfR, nextM, nextMDet, simTime, plain = false, selfRead = target.read) {
    const p = progs.shiftInitP;
    gl.useProgram(p.prog);
    gl.uniform1i(p.u.uSelf, selfRead.attach(0));
    gl.uniform1i(p.u.uParent, rt.bindTex(parentTex, 1));
    bindDomainUniforms(p.u, 2);
    gl.uniform1i(p.u.uRes, size);
    gl.uniform1i(p.u.uForceInit, forceInit ? 1 : 0);
    gl.uniform1i(p.u.uIsVel, isVel ? 1 : 0);
    gl.uniform1f(p.u.uParentRes, parentRes);
    gl.uniform1f(p.u.uHalfR, nextHalfR);
    gl.uniform1f(p.u.uPrevHalfR, prevHalfR);
    gl.uniformMatrix3fv(p.u.uShiftM, false, shiftM === I3 ? IDENTITY_COL3 : toColMajor3(shiftM, mat3Scratch));
    gl.uniform1f(p.u.uShiftDet, shiftDet);
    gl.uniformMatrix3fv(p.u.uMNow, false, toColMajor3(nextM, mat3Scratch));
    gl.uniform1f(p.u.uMNowDet, nextMDet);
    const pw = (parentTex && (parentTex.w || parentTex.width || parentTex.size)) || 0;
    bindZoomShiftExtras(gl, p.u, st, {
      isVel, multiscale: st.multiscale, velBoxPx: target === splatTmpFbo ? 0 : ONE_SCALE.velBox,
      parentWidth: pw, parentCrisp: parentCrispNow(),
      simRes: SIM_RES, plain, curlScale: smoothCurlScale(st.blendAlpha, st.detailTimer, DETAIL_TAU), cascadeCurlScale: 1, simTime,
    });
    rt.blit(target.write ? target.write.fbo : target.fbo, size);
    if (target.swap) target.swap();
  }

  const baseMethods = methods(rt, () => {
    rt.releaseSpareDye();
    pausedAnchor = null;
    lastRequested = null;
    projectedSize = 0; curHalfR = 0; curM = I3.slice(); curMDet = 1; curCinv = I3.slice();
  });
  return {
    ...baseMethods,
    get simRes() { return projectedSize || SIM_RES; },
    get dyeRes() { return DYE_RES; },
    pressureIters: PRESSURE_ITERS,
    isSplatReady: splats.ready,
    halfR: () => curHalfR,
    /** The least radius that a texel of the window gives a spot, at the window's corner. */
    leastInk: () => (curHalfR > 0 ? 0.85 * (2 * curHalfR / DYE_RES) * (2 / Math.max(0.08, 1 - 2 * curHalfR * curHalfR)) : 0),
    childInvC: () => curCinv,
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
      if (tiles) return splats.lay(tiles, opts.ink, rt.getFbos().dye.read.fbo, DYE_RES, setInkWindow);
      const passes = splats.passes();
      if (!passes) return false;
      const [splatVelP, splatDyeP] = passes;
      if (!splatBlitP && passes[2]) splatBlitP = passes[2];
      rt.setPassState();
      const { vel, dye } = rt.getFbos();
      const mNowCol = toColMajor3(curM, mat3Scratch);

      const flushChunk = (copyCount, pktCount, hasPush) => {
        if (hasPush && st.multiscale && !dyeOnly) {
          gl.useProgram(splatVelP.prog);
          gl.uniform1i(splatVelP.u.uTarget, vel.read.attach(0));
          bindDomainUniforms(splatVelP.u, 1);
          gl.uniform1i(splatVelP.u.uRes, SIM_RES);
          gl.uniform1f(splatVelP.u.uHalfR, curHalfR);
          gl.uniformMatrix3fv(splatVelP.u.uMNow, false, mNowCol);
          gl.uniform1f(splatVelP.u.uMNowDet, curMDet);
          gl.uniform1i(splatVelP.u.uSplatCount, copyCount);
          gl.uniform3fv(splatVelP.u.uSplatQ, splatQBuf);
          gl.uniform3fv(splatVelP.u.uSplatVR, splatVRBuf);
          rt.blit(vel.write.fbo, SIM_RES);
          vel.swap();
        }
        if (opts && opts.velOnly) return;
        const useCoarseSplat = st.multiscale && !dyeOnly && DYE_RES >= 1024 && ensureHiResSplatHelper();
        const splatRes = useCoarseSplat ? splatTmpFbo.size : DYE_RES;
        gl.useProgram(splatDyeP.prog);
        gl.uniform1i(splatDyeP.u.uTarget, dye.read.attach(0));
        bindDomainUniforms(splatDyeP.u, 1);
        gl.uniform1i(splatDyeP.u.uRes, splatRes);
        gl.uniform1f(splatDyeP.u.uHalfR, curHalfR);
        gl.uniformMatrix3fv(splatDyeP.u.uMNow, false, mNowCol);
        gl.uniform1i(splatDyeP.u.uCopyCount, copyCount);
        gl.uniform1i(splatDyeP.u.uPktCount, pktCount);
        if (splatDyeP.u.uAddOnly !== undefined && splatDyeP.u.uAddOnly !== null) {
          gl.uniform1i(splatDyeP.u.uAddOnly, useCoarseSplat ? 1 : 0);
        }
        gl.uniform4fv(splatDyeP.u.uSplatQR, splatQRBuf);
        gl.uniform4fv(splatDyeP.u.uPktColor, splatColBuf);
        gl.uniform2fv(splatDyeP.u.uPktRange, splatRngBuf);
        if (useCoarseSplat) {
          rt.blit(splatTmpFbo.fbo, splatRes);
          gl.enable(gl.BLEND);
          gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
          gl.useProgram(splatBlitP.prog);
          gl.uniform1i(splatBlitP.u.uSrc, splatTmpFbo.attach(0));
          gl.uniform2f(splatBlitP.u.uDstInv, 1 / DYE_RES, 1 / DYE_RES);
          rt.blit(dye.read.fbo, DYE_RES);
          gl.disable(gl.BLEND);
        } else {
          rt.blit(dye.write.fbo, DYE_RES);
          dye.swap();
        }
      };

      // (at most 12 packets and 48 copies a chunk; a pure cusp well is left out)
      return runSplatChunks(queue, 'H', 12, 48, hypCopiesOf, isPureCuspWell, cusps, packHypCopy, splatColBuf, splatRngBuf, flushChunk);
    },

    syncWindow(domain, {
      M = I3, C = I3, Cinv = null, wantHalfR = 0.5, zoom = 1, parentPpt = 0,
      parentVelTex, parentDyeTex, parentDyeRes = 512, simTime = 0, dt = 1 / 60, forceFadeOut = false,
      dyeOnly = false, enterPpt = ENTER_PPT, exitPpt = EXIT_PPT, minDwellS = MIN_DWELL_S, exitCooldownS = 0,
      isUhp = false, isBand = false,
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
      const nextHalfR = snapHypSpan(wantHalfR, !shrink && (sameDomain || sameFamily) ? curHalfR : 0);
      if (st.domainKey !== domain.key) uploadDomainWalls(domain);

      const hasPrevFamily = (sameDomain || sameFamily) && curHalfR > 0;
      const shiftM = hasPrevFamily ? findBestHypShift(curM, nextM, cachedWalls, cachedWallCount) : I3.slice();
      const shiftDet = hypDet(shiftM) < 0 ? -1 : 1;
      const shiftEpsPre = Math.max(1e-4, 0.5 * (curHalfR || 0.5) / Math.max(64, DYE_RES));
      // Small pans move the lookup but can leave curM behind permanently.
      // Measure tablet rest against the last requested view in that case.
      const cameraStill = hasPrevFamily && sameDomain && Math.abs(nextHalfR - curHalfR) <= 1e-6
        && (maxAbsDiff3(shiftM, I3) <= shiftEpsPre || (lastRequested !== null && maxAbsDiff3(lastRequested, nextM) <= shiftEpsPre));
      lastRequested = hypBase.isTabletHigh ? nextM : null;
      // (a tablet's deep rest, a rule with memory: hypZoomFrameNext of src/plan-fluid-parts.js)
      syncS.dyeOnly = dyeOnly; syncS.highWall = highWall; syncS.forceFadeOut = forceFadeOut; syncS.zoom = zoom;
      syncS.cameraStill = cameraStill; syncS.sameDomain = sameDomain; syncS.sameFamily = sameFamily;
      syncS.stillFrames = stillFrames; syncS.deepRest1024 = deepRest1024;
      hypZoomFrameNext(dev, syncS, syncOut);
      stillFrames = syncOut.stillFrames;
      deepRest1024 = syncOut.deepRest1024;

      // (the ink grid the window wants, capped: hypZoomDyeRes of src/plan-fluid-parts.js)
      syncS.deepRest1024 = deepRest1024; syncS.isUhp = isUhp; syncS.DYE_RES = DYE_RES;
      const targetDyeRes = hypZoomDyeRes(dev, syncS);
      // On desktop the first pinch can replace the warm grid with 1536
      // and then need it back 32 ms later. Only hold a spare for this
      // crossing. Phones, tablets and the smaller high-wall cap opt out.
      let dyeResChanged = false;
      if (targetDyeRes !== DYE_RES) {
        const keepDye = !dev.isPhone && !hypBase.isTabletHigh && !highWall
          && Math.min(DYE_RES, targetDyeRes) === 1536 && Math.max(DYE_RES, targetDyeRes) <= 2560;
        dyeResChanged = rt.resizeDye(targetDyeRes, keepDye ? 120 : 0);
        if (dyeResChanged) DYE_RES = rt.getDyeRes();
      }

      const preserveFamily = (sameDomain || sameFamily) && !dyeResChanged;
      const coldInit = !preserveFamily || !(curHalfR > 0);
      const octaveChanged = preserveFamily && Math.abs(nextHalfR - curHalfR) > 1e-6;
      // In a moving window, let the lookup follow small camera
      // steps without filtering the whole dye grid on each step. The
      // shift is measured from the retained grid, including wall changes.
      // Recenter within a tenth of the soft border (0.085 of the texture).
      const shiftEps = Math.max(1e-4, 0.5 * curHalfR / Math.max(64, DYE_RES));
      const keepGrid = (isUhp || isBand || shiftedDisc) && sameDomain && !coldInit && !octaveChanged
        && maxDiscTravel(shiftM) < 0.016 * curHalfR;
      const needReproject = !keepGrid && (coldInit || octaveChanged || maxAbsDiff3(shiftM, I3) > shiftEps);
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
        curHalfR = nextHalfR; curM = nextM; curMDet = nextMDet; curCinv = childCinv;
      }
      st.active = true;

      if (!preserveFamily) st.pendingTransition = { kind: 'init', prevSpan: wasValid ? 2 * prevHalfR : 0, newSpan: 2 * curHalfR, abrupt: false };
      else if (octaveChanged) st.pendingTransition = { kind: 'octave', prevSpan: 2 * prevHalfR, newSpan: 2 * curHalfR, abrupt: false };

      if (needReproject && parentVelTex && parentDyeTex) {
        const { vel, dye } = rt.getFbos();
        finishZoomReproject(
          rt, st, SIM_RES, coldInit, coldInit,
          dyeOnly ? null : () => runShiftInit(vel, parentVelTex, SIM_RES, coldInit, true, parentDyeRes, shiftM, shiftDet, prevHalfR, nextHalfR, nextM, nextMDet, simTime),
          () => runShiftInit(dye, parentDyeTex, DYE_RES, coldInit, false, parentDyeRes, shiftM, shiftDet, prevHalfR, nextHalfR, nextM, nextMDet, simTime),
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
      const projectedVel = !st.multiscale && !dyeOnly && splatTmpFbo?.size > SIM_RES
        && dyeFmt.type === gl.HALF_FLOAT && needsFineProjection(jetRadius, curHalfR, SIM_RES)
        ? splatTmpFbo : null;
      const project = (target, size) => runShiftInit(target, parentVelTex, size, true, true, parentDyeRes,
        I3, 1, curHalfR, curHalfR, curM, curMDet, simTime, true, vel.read);
      // On returning to a local solve the old double buffer no longer tracks
      // the parent. Refresh it before curl, even if splats reused the target.
      if (!dyeOnly) {
        if (projectedSize && st.multiscale) project(vel, SIM_RES);
        projectedSize = projectedVel?.size || 0;
      }
      runZoomPdeStep({
        gl, rt, progs, simRes: SIM_RES, dyeRes: DYE_RES, iters, dt, velDissip, dyeDissip,
        curlScale: smoothCurlScale(st.blendAlpha, st.detailTimer, DETAIL_TAU), vt,
        velLock: Math.min(0.85, (3.4 + 14.0 * lockFrac) * dt),
        dyeLock: Math.min(0.78, ((st.multiscale ? ANCHOR_LOCK : ONE_SCALE.anchorRate * oneScaleTaper) + 12.0 * lockFrac) * dt),
        anchorRate, seepRate: st.seepRate, seepCap: st.seepCap,
        simTime,
        dyeAdvect,
        multiscale: st.multiscale,
        useOneScaleVel: true,
        projectedVel,
        onOneScaleVel: () => project(projectedVel || vel, projectedSize || SIM_RES),
        bindExtent: (u) => { gl.uniform1f(u.uHalfR, curHalfR); },
        bindAdvectVelExtent: (u) => { gl.uniform1f(u.uHalfR, curHalfR); },
        bindVorticityExtra: (u) => {
          gl.uniform1i(u.uParentVel, rt.bindTex(parentVelTex, 3));
          bindDomainUniforms(u, 4);
          gl.uniform1f(u.uHalfR, curHalfR);
          gl.uniformMatrix3fv(u.uMNow, false, mNowCol);
          gl.uniform1f(u.uMNowDet, curMDet);
        },
        bindPressureSize: (u, sz) => { gl.uniform1i(u.uRes, sz); },
        onBeforeDyeAnchor: () => {
          if (!dyeOnly && parentDyeTex && parentDyeAnchorFbo) {
            // (whether the anchor is made again in this step: hypAnchorCadence of src/plan-fluid-parts.js)
            anchorS.anchorDirty = anchorDirty; anchorS.iters = iters; anchorS.anchorTick = anchorTick;
            if (hypAnchorCadence(dev, anchorS)) {
              runShiftInit(parentDyeAnchorFbo, parentDyeTex, anchorRes, true, false, parentDyeRes, I3, 1, curHalfR, curHalfR, curM, curMDet, simTime, true, dye.read);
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
          gl.uniform1i(u.uRes, DYE_RES);
        },
        dyeOnly,
      });
      return true;
    },

    dispose() {
      if (pendingBlitItem) { cleanupStagedPrograms(gl, [pendingBlitItem]); pendingBlitItem = null; }
      if (lazySplatTmpFbo) { deleteFbo(gl, lazySplatTmpFbo); lazySplatTmpFbo = null; }
      rt.dispose([...new Set([...splats.take(), splatBlitP])]);
      splatBlitP = null;
      parentDyeAnchorFbo = splatTmpFbo = wallTex = null;
      baseMethods.invalidate();
    },
  };
}
