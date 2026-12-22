// fluid-sphere-zoom-gl.js — Camera-tracked conformal stereographic tangent-plane nested
// fine-scale Navier-Stokes child solver for zoomed spherical orbifolds (*532, 532, *432, etc.).

import { defineFlag, flag } from './flags.js';
import { fluidDarkMode, buildCatmull5TapGLSL } from './fluid-shaders-common.js';
import { SHADE_FLUID_GLSL } from './fluid-shaders-display.js';
import { sphereChartGeom, PEIRCE_GLSL } from './sphere-chart.js';
import {
  sphereChartScreenGLSL, SPHERE_CHART_PACE, sphereChartPace,
  cubeDirGLSL, DOMINANT_CUBE_FACE_UV_GLSL, buildSampleCubeCrispGLSL,
} from './fluid-sphere-shaders.js';
import { toColMajor3, det3, transpose3 } from './gl-math.js';
import { ONE_SCALE } from './fluid-quality.js';
import { deviceView } from './device-profile.js';
import { zoomBase } from './plan-fluid-sphere.js';
import {
  QUAD_VS, GLSL_HDR, clampVelGLSL, createZoomState, runSplatChunks, advanceEnterRamp, evaluateSyncGate, ZOOM_SPLAT_INK_GLSL,
  lockFactorNow, smoothCurlScale, snapHalfSpan, stepShutFade,
} from './fluid-zoom-core.js';
import {
  ZOOM_NOISE_GLSL, buildSampleCrispGLSL, buildZoomCurlDiffGLSL, buildZoomVelBoxGLSL, buildZoomCoreShaders,
  buildZoomSplatPktLoopGLSL, buildDyeAnchorBlock,
} from './fluid-zoom-shaders.js';
import { createSquareFbo, createNearestDataTex, createZoomRuntime } from './fluid-zoom-runtime.js';
import { bindZoomShiftExtras, prepareZoomStep, finishZoomReproject, runZoomPdeStep } from './fluid-zoom-step.js';

defineFlag('fluid.sphereZoom', true, {
  desc: 'Conformal stereographic tangent-plane nested fine-scale Navier-Stokes solver for zoomed spherical orbifolds',
});

export const SPHERE_ZOOM_TAU_S = 0.26;
export const MAX_SPHERE_ZOOM_GROUP = 512;      // (as many as the whole sphere's own solver takes)
const FOLD_LUT_RES = 128;
const I3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];

const OCT_ENCODE_DECODE_GLSL = `
vec2 octEncode(vec3 p) {
  float s = abs(p.x) + abs(p.y) + abs(p.z);
  vec2 u = p.xy / max(1e-6, s);
  if (p.z < 0.0) {
    u = vec2((1.0 - abs(u.y)) * (u.x >= 0.0 ? 1.0 : -1.0),
             (1.0 - abs(u.x)) * (u.y >= 0.0 ? 1.0 : -1.0));
  }
  return 0.5 * u + 0.5;
}
vec3 octDecode(vec2 uv) {
  vec2 f = uv * 2.0 - 1.0;
  vec3 p = vec3(f.x, f.y, 1.0 - abs(f.x) - abs(f.y));
  float t = max(-p.z, 0.0);
  p.x += (p.x >= 0.0 ? -t : t);
  p.y += (p.y >= 0.0 ? -t : t);
  return normalize(p);
}
`;

const SPHERE_COMMON_GLSL = `
vec3 stereoToS2(vec2 w) {
  float r2 = dot(w, w);
  float s = 1.0 / (1.0 + r2);
  return vec3(2.0 * w.x * s, 2.0 * w.y * s, (1.0 - r2) * s);
}
vec2 s2ToStereo(vec3 q) {
  float k = 1.0 / max(1e-4, 1.0 + q.z);
  return q.xy * k;
}
vec3 sE1Vec(vec2 w) {
  float s = 1.0 / (1.0 + dot(w, w));
  return vec3((1.0 - w.x * w.x + w.y * w.y) * s, (-2.0 * w.x * w.y) * s, (-2.0 * w.x) * s);
}
vec3 sE2Vec(vec2 w) {
  float s = 1.0 / (1.0 + dot(w, w));
  return vec3((-2.0 * w.x * w.y) * s, (1.0 + w.x * w.x - w.y * w.y) * s, (-2.0 * w.y) * s);
}
vec2 uvToW(vec2 uv, float halfR) { return (uv * 2.0 - 1.0) * halfR; }
float lamSW(vec2 w) { return 2.0 / (1.0 + dot(w, w)); }
float lamSUv(vec2 uv, float halfR) { return lamSW(uvToW(uv, halfR)); }
vec2 pullBackSphereVel(mat3 Bnow, mat3 Bprev, vec2 wNow, vec2 wPrev, vec2 vPrev) {
  vec3 e1Now = Bnow * sE1Vec(wNow);
  vec3 e1Prev = Bprev * sE1Vec(wPrev);
  vec3 e2Prev = Bprev * sE2Vec(wPrev);
  float c0 = dot(e1Now, e1Prev);
  float s0 = dot(e1Now, e2Prev);
  float cl = length(vec2(c0, s0));
  vec2 cs = cl > 1e-6 ? vec2(c0, s0) / cl : vec2(1.0, 0.0);
  return vec2(cs.x * vPrev.x + cs.y * vPrev.y, -cs.y * vPrev.x + cs.x * vPrev.y);
}
`;

const SAMPLE_CRISP_S_GLSL = buildSampleCrispGLSL({ fnName: 'sampleDyeCrispS', fixedCrisp: '0.45' });

// For each place of the sphere, the element that brings it home to the base cell: where that is (xy), which element it is
// (its number + 1, with the sign of its determinant) and how far the place is from the next cell.
const SPHERE_ZOOM_BAKE_FOLD_FS = GLSL_HDR + `
uniform sampler2D uGroupTex;
uniform int uGroupCount;
uniform int uRes;
uniform vec3 uAnchorP0;
out vec4 o;
` + OCT_ENCODE_DECODE_GLSL + `
void main() {
  vec2 uv = (vec2(gl_FragCoord.xy)) / float(uRes);
  vec3 p = octDecode(uv);
  if (uGroupCount <= 1) {
    o = vec4(uv, 1.0, 1.0);
    return;
  }
  float bestD = -1e9;
  float secondD = -1e9;
  vec3 bestP = p;
  float bestDet = 1.0;
  for (int i = 0; i < ${MAX_SPHERE_ZOOM_GROUP}; i++) {
    if (i >= uGroupCount) break;
    vec4 r0 = texelFetch(uGroupTex, ivec2(i, 0), 0);
    vec4 r1 = texelFetch(uGroupTex, ivec2(i, 1), 0);
    vec4 r2 = texelFetch(uGroupTex, ivec2(i, 2), 0);
    vec3 gp = vec3(dot(r0.xyz, p), dot(r1.xyz, p), dot(r2.xyz, p));
    float dp = dot(gp, uAnchorP0);
    if (dp > bestD) {
      secondD = bestD;
      bestD = dp;
      bestP = gp;
      bestDet = r0.w * float(i + 1);
    } else if (dp > secondD) {
      secondD = dp;
    }
  }
  vec2 domUv = octEncode(normalize(bestP));
  float gap = max(0.0, bestD - secondD);
  o = vec4(domUv, bestDet, clamp(gap * 12.0, 0.0, 1.0));
}`;

const SAMPLE_CUBE_CRISP_S_GLSL = cubeDirGLSL('cubeFaceDir') + DOMINANT_CUBE_FACE_UV_GLSL
  + buildSampleCubeCrispGLSL({
    fnName: 'sampleCubeCrispInit',
    samplerExpr: 'uParentDye',
    sharpExpr: 'edgeClean * uParentCrisp',
    argDecl: 'float uParentCrisp',
  });

const SPHERE_SYM_CURL_GLSL = ZOOM_NOISE_GLSL + `
float sSymPsiRaw(vec2 w, float freq, float t, mat3 Bnow, vec3 r0, vec3 r1, vec3 r2, int useFold) {
  vec3 p = normalize(Bnow * stereoToS2(w));
  if (useFold != 0) p = normalize(vec3(dot(r0, p), dot(r1, p), dot(r2, p)));
  return zStreamRaw(octEncode(p) * freq, t);
}
vec2 sSymCurlUnfolded(vec2 w, float freq, float t, float epsW, mat3 Bnow, vec3 r0, vec3 r1, vec3 r2, int useFold) {
  float lam = lamSW(w);
${buildZoomCurlDiffGLSL('sSymPsiRaw', 'w', 'epsW', ', freq, t, Bnow, r0, r1, r2, useFold', ' * lam')}
}
vec2 sSymCurlNoise(vec2 w, float freq, float t, float epsW, mat3 Bnow, sampler2D foldOctTex, sampler2D groupTex, int useFold) {
  float detSign = 1.0, seamFade = 1.0;
  vec3 r0 = vec3(1.0, 0.0, 0.0), r1 = vec3(0.0, 1.0, 0.0), r2 = vec3(0.0, 0.0, 1.0);
  if (useFold != 0) {
    vec3 pC = normalize(Bnow * stereoToS2(w));
    vec4 f = textureLod(foldOctTex, octEncode(pC), 0.0);
    seamFade = smoothstep(0.0, 0.18, f.w);
    if (seamFade <= 0.001) return vec2(0.0);
    detSign = f.z < 0.0 ? -1.0 : 1.0;
    int gIdx = max(0, int(abs(f.z) + 0.5) - 1);
    r0 = texelFetch(groupTex, ivec2(gIdx, 0), 0).xyz;
    r1 = texelFetch(groupTex, ivec2(gIdx, 1), 0).xyz;
    r2 = texelFetch(groupTex, ivec2(gIdx, 2), 0).xyz;
  }
  return sSymCurlUnfolded(w, freq, t, epsW, Bnow, r0, r1, r2, useFold) * (detSign * seamFade);
}
`;

const SPHERE_ZOOM_SHIFT_INIT_FS = GLSL_HDR + `
uniform sampler2D uSelf;
uniform samplerCube uParentDye;
uniform samplerCube uParentVel;
uniform sampler2D uFoldOctTex;
uniform sampler2D uGroupTex;
uniform int uHasParentDye;
uniform int uHasParentVel;
uniform int uUseFold;
uniform int uRes;
uniform int uForceInit;
uniform int uIsVel;
uniform float uHalfR;
uniform float uPrevHalfR;
uniform mat3 uBNow;
uniform mat3 uBPrev;
uniform float uCurlScale;
uniform float uCascadeAmp;
uniform float uParentCrisp;
uniform float uVelBox;
uniform float uTime;
out vec4 o;
` + OCT_ENCODE_DECODE_GLSL + SPHERE_COMMON_GLSL + SAMPLE_CRISP_S_GLSL + SAMPLE_CUBE_CRISP_S_GLSL + SPHERE_SYM_CURL_GLSL + `
void main() {
  ivec2 dst = ivec2(gl_FragCoord.xy);
  vec2 uv = (vec2(dst) + 0.5) / float(uRes);
  vec2 w = uvToW(uv, uHalfR);
  vec3 pWorld = normalize(uBNow * stereoToS2(w));

  if (uForceInit == 0 && uPrevHalfR > 0.005) {
    vec3 qPrev = transpose(uBPrev) * pWorld;
    if (qPrev.z > -0.5) {
      vec2 wPrev = s2ToStereo(qPrev);
      vec2 prevUv = wPrev / (2.0 * uPrevHalfR) + 0.5;
      float margin = 1.5 / float(max(1, uRes));
      if (prevUv.x > margin && prevUv.x < 1.0 - margin && prevUv.y > margin && prevUv.y < 1.0 - margin) {
        if (uIsVel == 0) {
          o = sampleDyeCrispS(uSelf, prevUv, float(uRes));
          return;
        }
        vec2 vPrev = textureLod(uSelf, prevUv, 0.0).xy;
        vec2 vel = pullBackSphereVel(uBNow, uBPrev, w, wPrev, vPrev);
` + clampVelGLSL('vel') + `
        o = vec4(vel, 0.0, 1.0);
        return;
      }
    }
  }

  if (uIsVel != 0) {
    vec2 v = vec2(0.0);
    if (uHasParentVel != 0) {
      float h = 1e-3;
      vec3 pX = normalize(uBNow * stereoToS2(w + vec2(h, 0.0)));
      vec3 pY = normalize(uBNow * stereoToS2(w + vec2(0.0, h)));
      vec3 eX = normalize(pX - pWorld * dot(pX, pWorld));
      vec3 eY = normalize(pY - pWorld * dot(pY, pWorld));
      vec3 v3 = textureLod(uParentVel, pWorld, 0.0).xyz;
${buildZoomVelBoxGLSL('vec3', 'v3', 'textureLod(uParentVel, normalize(pWorld + (float(i) * eX + float(j) * eY) * (uVelBox / 3.0)), 0.0).xyz')}
      v = vec2(dot(v3, eX), dot(v3, eY));
    }
    if (uCascadeAmp > 0.0) {
      float freq = clamp(14.0 / max(0.02, uHalfR), 16.0, 240.0);
      v += sSymCurlNoise(w, freq, uTime, 0.004 * uHalfR, uBNow, uFoldOctTex, uGroupTex, uUseFold) * (0.45 * clamp(uCascadeAmp, 0.0, 1.5));
    }
` + clampVelGLSL('v') + `
    o = vec4(v, 0.0, 1.0);
    return;
  }

  o = uHasParentDye != 0 ? sampleCubeCrispInit(pWorld, uParentCrisp, float(textureSize(uParentDye, 0).x)) : vec4(0.0);
}`;

const S_DYE_EXTRA_UNIFORMS = `uniform int uHasParentDye;\nuniform mat3 uBNow;\n`;
const S_DYE_ANCHOR_UNIFORMS = `uniform float uDyeLock;\nuniform float uAnchorRate;\n`;
const SAMPLE_ZOOM_ADVECT_CLAMPED_GLSL = `
vec4 sampleZoomDyeClamped(sampler2D tex, vec2 uv, vec2 ts) {
  ivec2 sz = textureSize(tex, 0);
  if (sz.x <= 512) return texture(tex, uv);
  vec2 res = 1.0 / max(vec2(1e-6), ts);
  vec2 lo = 0.5 * ts, hi = vec2(1.0) - 0.5 * ts;
  vec2 uvc = clamp(uv, lo, hi);
` + buildCatmull5TapGLSL({
  uvExpr: 'uvc',
  resExpr: 'res',
  prepCoords: '  tc0 = clamp(tc0, lo, hi); tc3 = clamp(tc3, lo, hi); tc12 = clamp(tc12, lo, hi);',
}) + `
  ivec2 b0 = clamp(ivec2(floor(uvc * vec2(sz) - 0.5)), ivec2(0), max(ivec2(0), sz - 2));
  vec4 s00 = texelFetch(tex, b0, 0), s10 = texelFetch(tex, b0 + ivec2(1, 0), 0);
  vec4 s01 = texelFetch(tex, b0 + ivec2(0, 1), 0), s11 = texelFetch(tex, b0 + ivec2(1, 1), 0);
  return clamp(resCol, min(min(s00, s10), min(s01, s11)), max(max(s00, s10), max(s01, s11)));
}
`;
const {
  curl: SPHERE_ZOOM_CURL_FS, vorticity: SPHERE_ZOOM_VORTICITY_CASCADE_FS, div: SPHERE_ZOOM_DIV_FS, pressure: SPHERE_ZOOM_PRESSURE_FS,
  gradSub: SPHERE_ZOOM_GRAD_SUB_FS, advectVel: SPHERE_ZOOM_ADVECT_VEL_FS, advectDye: _SPHERE_ZOOM_ADVECT_DYE_BASE_FS, macCormackDye: SPHERE_ZOOM_MACCORMACK_DYE_FS,
} = buildZoomCoreShaders({
  commonGlsl: SPHERE_COMMON_GLSL, extraVorticityGlsl: OCT_ENCODE_DECODE_GLSL + SPHERE_SYM_CURL_GLSL, lamFn: 'lamSUv', sizeUniform: 'int uRes', damped: true,
  parentSampler: 'samplerCube uParentDye',
  extraVorticityUniforms: `uniform sampler2D uFoldOctTex;\nuniform sampler2D uGroupTex;\nuniform int uUseFold;\nuniform float uHalfR;\nuniform mat3 uBNow;\n`,
  coordInit: '  vec2 w = uvToW(uv, uHalfR);',
  flowRefExpr: 'max(length(vel), 0.35 * smoothstep(0.04, 0.25, dC.a))',
  cascadeBody: `      float freq = clamp(14.0 / max(0.02, uHalfR), 16.0, 240.0);\n      vec2 cn = sSymCurlNoise(w, freq, uTime, 0.004 * uHalfR, uBNow, uFoldOctTex, uGroupTex, uUseFold);`,
  hasParentVel: false,
  extraDyeUniforms: S_DYE_EXTRA_UNIFORMS,
  anchorUniforms: S_DYE_ANCHOR_UNIFORMS,
  anchorCond: 'uAnchorParent != 0 && uHasParentDye != 0',
  anchorBody: (smoothTex) => buildDyeAnchorBlock({
    guardAndSample: '    vec3 pWorld = normalize(uBNow * stereoToS2(uvToW(uv, uHalfR)));\n    vec4 parentCol = clamp(textureLod(uParentDye, pWorld, 0.0), vec4(0.0), vec4(1.0));',
    smoothTex, blurRadius: 'max(10.0 * uTexelSize, vec2(min(0.085, 0.0028 / max(0.02, uHalfR))))', edgeWidth: '0.025', edgeMix: '0.25',
  }),
});
const SPHERE_ZOOM_ADVECT_DYE_FS = _SPHERE_ZOOM_ADVECT_DYE_BASE_FS
  .replace('out vec4 o;\n', 'out vec4 o;\n' + SAMPLE_ZOOM_ADVECT_CLAMPED_GLSL)
  .replace('texture(uDye, uvOut)', 'sampleZoomDyeClamped(uDye, uvOut, uTexelSize)');

const SPHERE_ZOOM_COMPOSITE_FS = GLSL_HDR + `
uniform sampler2D uChildDye;
uniform int uSphereChart;
uniform float uSphereScale;
uniform vec2 uPeircePan;
uniform vec2 uCenter;
uniform float uRpx;
uniform float uDpr;
uniform vec2 uSize;
uniform vec2 uInvPxScale;
uniform mat3 uPicToDom;
uniform mat3 uBInv;
uniform float uHalfR;
uniform float uBlendWeight;
uniform float uDark;
uniform float uChildDyeRes;
uniform int uFilter;
uniform float uSimTime;
out vec4 o;
` + PEIRCE_GLSL + SHADE_FLUID_GLSL + `
vec4 sampleSphereChildCrisp(sampler2D tex, vec2 uv, float res, int filt, float mag, float ppt, float simTime) {
  float eps = 0.5 / max(1.0, res);
  vec2 lo = vec2(eps), hi = vec2(1.0 - eps);
  if (filt == 1) return clamp(textureLod(tex, clamp(uv, lo, hi), 0.0), vec4(0.0), vec4(1.0));
` + buildCatmull5TapGLSL({
  uvExpr: 'uv',
  resExpr: 'res',
  prepCoords: '  tc0 = clamp(tc0, lo, hi); tc3 = clamp(tc3, lo, hi); tc12 = clamp(tc12, lo, hi);',
  sharpExpr: 'res > 512.5 ? mix(0.18, 0.42, smoothstep(0.75, 2.2, ppt)) : mix(0.0, 0.28, smoothstep(1.2, 2.5, ppt))',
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
void main() {
  if (uBlendWeight <= 0.002 || uHalfR <= 0.0) discard;
  vec2 pos = vec2(gl_FragCoord.x * uInvPxScale.x, uSize.y - gl_FragCoord.y * uInvPxScale.y);
  float rimCov = 1.0;
  float rimSoft = 1.0;
  float globeShade = 1.0;
  float specMask = 1.0;
  vec3 pScreen;
` + sphereChartScreenGLSL(`
    vec2 baseZ = vec2((pos.x - uCenter.x) / uSphereScale, -(pos.y - uCenter.y) / uSphereScale);
    pScreen = peirceToS2(baseZ - uPeircePan);`) + `
  vec3 pWorld = normalize(uPicToDom * pScreen);
  vec3 qLocal = uBInv * pWorld;
  if (qLocal.z <= -0.5) discard;
  vec2 w = qLocal.xy / max(1e-4, 1.0 + qLocal.z);
  vec2 cUv = w / (2.0 * uHalfR) + 0.5;
  float edgeMin = min(min(cUv.x, 1.0 - cUv.x), min(cUv.y, 1.0 - cUv.y));
  if (edgeMin <= 0.004) discard;
  float t = clamp((edgeMin - 0.004) / 0.085, 0.0, 1.0);
  float edge = t * t * t * (t * (t * 6.0 - 15.0) + 10.0);
  float mag = uFilter == 0 ? viewMagFromUv(cUv, uChildDyeRes) : 0.0;
  float ppt = uFilter == 0 ? viewPptFromUv(cUv, uChildDyeRes) : 0.0;
  vec4 childCol = sampleSphereChildCrisp(uChildDye, cUv, uChildDyeRes, uFilter, mag, ppt, uSimTime);
  vec4 shaded = shadeFluidMagOnly(childCol, uDark, rimCov, rimSoft, globeShade, specMask, mag);
  o = shaded * (edge * uBlendWeight);
}`;

export const SPHERE_ZOOM_SHADERS = Object.freeze({
  QUAD_VS,
  SPHERE_ZOOM_BAKE_FOLD_FS,
  SPHERE_ZOOM_SHIFT_INIT_FS,
  SPHERE_ZOOM_CURL_FS,
  SPHERE_ZOOM_VORTICITY_CASCADE_FS,
  SPHERE_ZOOM_DIV_FS,
  SPHERE_ZOOM_PRESSURE_FS,
  SPHERE_ZOOM_GRAD_SUB_FS,
  SPHERE_ZOOM_ADVECT_VEL_FS,
  SPHERE_ZOOM_ADVECT_DYE_FS,
  SPHERE_ZOOM_MACCORMACK_DYE_FS,
  SPHERE_ZOOM_COMPOSITE_FS,
});

// A place of the window, brought home. A packet carries the copies of its spot about the base cell, twelve at most, and the
// window may show any part of the sphere: at rest in the stereographic view it shows nearly all of it. The whole sphere's
// solver brings each place home before it reads its ink. This one laid the spots where the packet had them and nowhere else,
// so that of the sixty copies of 532 the twelve had the jets' light and the others only what the two layers share, a dim
// picture of it, until a drag took the window off (seen Sun 13 Dec 2026, in stills of the stereographic view at his phone's
// size). The element comes from a table of 128 by 128 places: at a wall it may be the neighbour's, and the place then comes
// home to just outside the cell, where the twelve copies reach too.
const SPHERE_HOME_GLSL = `
uniform sampler2D uFoldOctTex;
uniform sampler2D uGroupTex;
uniform int uUseFold;
vec3 sphereHome(vec3 p, out vec3 r0, out vec3 r1, out vec3 r2) {
  r0 = vec3(1.0, 0.0, 0.0); r1 = vec3(0.0, 1.0, 0.0); r2 = vec3(0.0, 0.0, 1.0);
  if (uUseFold == 0) return p;
  int k = int(abs(textureLod(uFoldOctTex, octEncode(p), 0.0).z) + 0.5) - 1;
  if (k < 0) return p;
  r0 = texelFetch(uGroupTex, ivec2(k, 0), 0).xyz;
  r1 = texelFetch(uGroupTex, ivec2(k, 1), 0).xyz;
  r2 = texelFetch(uGroupTex, ivec2(k, 2), 0).xyz;
  return vec3(dot(r0, p), dot(r1, p), dot(r2, p));
}
`;

const SPHERE_ZOOM_SPLAT_VEL_FS = GLSL_HDR + `
uniform sampler2D uTarget;
uniform int uRes;
uniform float uHalfR;
uniform mat3 uBNow;
uniform int uSplatCount;
uniform vec4 uSplatPR[24];
uniform vec3 uSplatV3[24];
out vec4 o;
` + OCT_ENCODE_DECODE_GLSL + SPHERE_COMMON_GLSL + SPHERE_HOME_GLSL + `
void main() {
  ivec2 ij = ivec2(gl_FragCoord.xy);
  vec2 uv = (vec2(ij) + 0.5) / float(uRes);
  vec2 w = uvToW(uv, uHalfR);
  vec3 pWorld = normalize(uBNow * stereoToS2(w));
  vec3 e1w = normalize(uBNow * sE1Vec(w));
  vec3 e2w = normalize(uBNow * sE2Vec(w));
  vec2 vel = texelFetch(uTarget, ij, 0).xy;
  vec3 r0, r1, r2, home = sphereHome(pWorld, r0, r1, r2), push = vec3(0.0);
  float minR = 1.15 * (2.0 * uHalfR / float(uRes)) * lamSW(w);
  for (int i = 0; i < 24; i++) {
    if (i >= uSplatCount) break;
    vec4 pr = uSplatPR[i];
    float rEff = max(pr.w, minR);
    vec3 d = home - pr.xyz;
    float arg = dot(d, d) / max(1e-6, rEff * rEff);
    if (arg < 14.0) push += exp(-arg) * uSplatV3[i];
  }
  push = r0 * push.x + r1 * push.y + r2 * push.z;      // (the push at home, carried back to where the place stands)
  vel += vec2(dot(push, e1w), dot(push, e2w));
` + clampVelGLSL('vel') + `
  o = vec4(vel, 0.0, 1.0);
}`;

const SPHERE_ZOOM_SPLAT_DYE_FS = GLSL_HDR + `
uniform sampler2D uTarget;
uniform int uRes;
uniform float uHalfR;
uniform mat3 uBNow;
uniform int uCopyCount;
uniform int uPktCount;
uniform vec4 uSplatPR[24];
uniform vec4 uPktColor[8];
uniform vec2 uPktRange[8];
out vec4 o;
` + OCT_ENCODE_DECODE_GLSL + SPHERE_COMMON_GLSL + SPHERE_HOME_GLSL + ZOOM_SPLAT_INK_GLSL + `
void main() {
  ivec2 ij = ivec2(gl_FragCoord.xy);
  vec2 uv = (vec2(ij) + 0.5) / float(uRes), w = uvToW(uv, uHalfR);
  vec3 r0, r1, r2, home = sphereHome(normalize(uBNow * stereoToS2(w)), r0, r1, r2);
  vec4 cur = texelFetch(uTarget, ij, 0);
  float minR = 0.85 * (2.0 * uHalfR / float(uRes)) * lamSW(w);
` + buildZoomSplatPktLoopGLSL({
  maxPkt: 8,
  maxCopy: 24,
  copies: 'uSplatPR',
  argExpr: 'dot(home - uSplatPR[i].xyz, home - uSplatPR[i].xyz) / r2',
  boostScale: '0.35',
  boostCap: '0.14',
}) + `
  o = cur;
}`;

export const SPHERE_ZOOM_SPLAT_SHADERS = Object.freeze({
  SPHERE_ZOOM_SPLAT_VEL_FS,
  SPHERE_ZOOM_SPLAT_DYE_FS,
});

export function stereoToS2(w) {
  const r2 = w[0] * w[0] + w[1] * w[1];
  const s = 1 / (1 + r2);
  return [2 * w[0] * s, 2 * w[1] * s, (1 - r2) * s];
}

export function s2ToStereo(q) {
  const k = 1 / Math.max(1e-4, 1 + q[2]);
  return [q[0] * k, q[1] * k];
}

export const snapSphereSpan = (wantHalfR, prevHalfR = 0) => snapHalfSpan(wantHalfR, prevHalfR, 3, 1.12, 0.4);

/**
 * Create the lazily-allocated conformal stereographic tangent-plane nested spherical zoom solver.
 */
export function createFluidSphereZoomGL(
  gl,
  { velFmt, dyeFmt, scalarFmt, lutFmt = null, dev: devGiven = null, isPhone = false, simRes = null, dyeRes = null, emptyVao = null, perf = null, staggered = false } = {},
) {
  // (the view it is handed (src/fluid-gl.js hands the view of its detector's two flags), and where none is handed, the
  // view of its one flag: it is given no touch flag and no class; the plan's zoomBase is handed it)
  const dev = devGiven || deviceView({ isPhone });
  const { SIM_RES, DYE_RES, PRESSURE_ITERS } = zoomBase(dev, { simRes, dyeRes }, {});
  const DETAIL_TAU = 0.45;
  const ENTER_ZOOM = 1.48;
  const EXIT_ZOOM = 1.24;
  const ENTER_PPT = 1.85;
  const EXIT_PPT = 1.50;
  const MIN_DWELL_S = 0.35;

  const groupData = new Float32Array(MAX_SPHERE_ZOOM_GROUP * 3 * 4);
  const progs = {};
  let bakeFoldP = null;
  let compositeP = null;
  let splatVelP = null;
  let splatDyeP = null;
  let foldOctFbo = null;
  let groupTex = null;
  let dummyCubeTex = null;

  function createDummyCube() {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, tex);
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    if (gl.TEXTURE_WRAP_R !== undefined) gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE);
    const px = new Uint8Array([0, 0, 0, 0]);
    for (let f = 0; f < 6; f++) {
      gl.texImage2D((gl.TEXTURE_CUBE_MAP_POSITIVE_X || 0x8515) + f, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, px);
    }
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, null);
    return tex;
  }

  const rt = createZoomRuntime(gl, {
    label: 'fluid-sphere-zoom-gl',
    coreFsList: [
      SPHERE_ZOOM_BAKE_FOLD_FS, SPHERE_ZOOM_SHIFT_INIT_FS, SPHERE_ZOOM_CURL_FS,
      SPHERE_ZOOM_VORTICITY_CASCADE_FS, SPHERE_ZOOM_DIV_FS, SPHERE_ZOOM_PRESSURE_FS,
      SPHERE_ZOOM_GRAD_SUB_FS, SPHERE_ZOOM_ADVECT_VEL_FS, SPHERE_ZOOM_ADVECT_DYE_FS,
      SPHERE_ZOOM_MACCORMACK_DYE_FS, SPHERE_ZOOM_COMPOSITE_FS,
    ],
    getSplatFsList: () => [SPHERE_ZOOM_SPLAT_VEL_FS, SPHERE_ZOOM_SPLAT_DYE_FS],
    simRes: SIM_RES, dyeRes: DYE_RES, velFmt, dyeFmt, scalarFmt, emptyVao, perf, staggered,
    // Pre-warm splat shaders alongside core shaders at rest on tablets/desktop so the first Play or drag
    // frame never blocks on lazy compilation; phones still step them one at a time via warmStep.
    splatBudget: 2, queueSplatEarly: !dev.isPhone, requireReadyForSplat: false,
    onAssignCore: (c) => {
      [
        bakeFoldP, progs.shiftInitP, progs.curlP, progs.vorticityP, progs.divP, progs.pressureP,
        progs.gradSubP, progs.advectVelP, progs.advectDyeP, progs.macCormackDyeP, compositeP,
      ] = c;
    },
    onAssignSplat: (idx, compiled) => { if (idx === 0) splatVelP = compiled; else splatDyeP = compiled; },
    onSplatReady: () => !!(splatVelP && splatDyeP),
    onAllocateExtraFbos: () => {
      const foldFmt = lutFmt || dyeFmt;
      foldOctFbo = createSquareFbo(gl, FOLD_LUT_RES, { ...foldFmt, filter: gl.NEAREST }, gl.NEAREST);
      groupTex = createNearestDataTex(gl, MAX_SPHERE_ZOOM_GROUP, 3, groupData);
      dummyCubeTex = createDummyCube();
      return { fbos: [foldOctFbo], textures: [groupTex, dummyCubeTex] };
    },
  });

  function bindCubeTex(texOrObj, unit) {
    gl.activeTexture(gl.TEXTURE0 + unit);
    const raw = texOrObj && texOrObj.tex !== undefined ? texOrObj.tex : texOrObj;
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, raw || dummyCubeTex);
    return unit;
  }

  const { st, methods } = createZoomState({ simRes: SIM_RES, dyeRes: DYE_RES, minDwellS: MIN_DWELL_S, detailTau: DETAIL_TAU, activeCutoff: 0.005 });
  let lastEffBlend = 0, curHalfR = 0, curB = I3.slice(), curGroupCount = 1, parentVelRes = 0;
  let suppressedByMotion = false, needsResync = false, sphereShutFade = 1;
  let oneScaleVelFresh = false, lastParentVelTex = null;
  let activeChart = 'globe';
  const ANCHOR_RATE = 0.85;
  const PARENT_CRISP = 0.45;
  const mat3Scratch = new Float32Array(9);
  const splatPRBuf = new Float32Array(24 * 4), splatV3Buf = new Float32Array(24 * 3);
  const splatColBuf = new Float32Array(8 * 4), splatRngBuf = new Float32Array(8 * 2);
  // (a packet's copies, and one copy into the splat buffers: runSplatChunks of src/fluid-zoom-core.js)
  const sphereCopiesOf = (pkt) => pkt.splats || pkt.copies || [];
  let splatVelScale = 1;
  const packSphereCopy = (slot, cp, push, r, dr) => {
    const o4 = slot * 4;
    const o3 = slot * 3;
    splatPRBuf[o4] = cp.p[0]; splatPRBuf[o4 + 1] = cp.p[1]; splatPRBuf[o4 + 2] = cp.p[2]; splatPRBuf[o4 + 3] = dr;
    splatV3Buf[o3] = push ? cp.v[0] * splatVelScale : 0;
    splatV3Buf[o3 + 1] = push ? cp.v[1] * splatVelScale : 0;
    splatV3Buf[o3 + 2] = push ? cp.v[2] * splatVelScale : 0;
  };

  function uploadAndBakeFold(domain) {
    const grp = Array.isArray(domain.group) ? domain.group : [];
    const cnt = Math.min(MAX_SPHERE_ZOOM_GROUP, grp.length);
    curGroupCount = Math.max(1, cnt);
    groupData.fill(0);
    const rowStride = MAX_SPHERE_ZOOM_GROUP * 4;
    for (let i = 0; i < cnt; i++) {
      const m = grp[i];
      const o = i * 4;
      groupData[o] = m[0]; groupData[o + 1] = m[1]; groupData[o + 2] = m[2]; groupData[o + 3] = det3(m) < 0 ? -1 : 1;
      groupData[rowStride + o] = m[3]; groupData[rowStride + o + 1] = m[4]; groupData[rowStride + o + 2] = m[5];
      groupData[2 * rowStride + o] = m[6]; groupData[2 * rowStride + o + 1] = m[7]; groupData[2 * rowStride + o + 2] = m[8];
    }
    if (cnt === 0) {
      groupData[0] = 1; groupData[3] = 1;
      groupData[rowStride + 1] = 1;
      groupData[2 * rowStride + 2] = 1;
    }
    if (groupTex) {
      gl.bindTexture(gl.TEXTURE_2D, groupTex);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, MAX_SPHERE_ZOOM_GROUP, 3, gl.RGBA, gl.FLOAT, groupData);
      gl.bindTexture(gl.TEXTURE_2D, null);
    }
    const p0 = domain.p0 || [0, 0, 1];
    const pl = Math.hypot(p0[0], p0[1], p0[2]) || 1;
    rt.setPassState();
    gl.useProgram(bakeFoldP.prog);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, groupTex);
    gl.uniform1i(bakeFoldP.u.uGroupTex, 0);
    gl.uniform1i(bakeFoldP.u.uGroupCount, curGroupCount);
    gl.uniform1i(bakeFoldP.u.uRes, FOLD_LUT_RES);
    gl.uniform3f(bakeFoldP.u.uAnchorP0, p0[0] / pl, p0[1] / pl, p0[2] / pl);
    rt.blit(foldOctFbo.fbo, FOLD_LUT_RES);
  }

  function runShiftInit(targetDbl, parentCubeTex, parentVelCubeTex, size, forceInit, isVel, prevHalfR, nextHalfR, prevB, nextB, simTime, plain = false) {
    const p = progs.shiftInitP;
    gl.useProgram(p.prog);
    gl.uniform1i(p.u.uSelf, targetDbl.read.attach(0));
    gl.uniform1i(p.u.uParentDye, bindCubeTex(parentCubeTex, 1));
    if (p.u.uParentVel !== undefined && p.u.uParentVel !== null) {
      gl.uniform1i(p.u.uParentVel, bindCubeTex(parentVelCubeTex, 3));
      gl.uniform1i(p.u.uHasParentVel, parentVelCubeTex ? 1 : 0);
    }
    gl.uniform1i(p.u.uFoldOctTex, foldOctFbo.attach(2));
    if (p.u.uGroupTex != null) {
      gl.activeTexture(gl.TEXTURE4);
      gl.bindTexture(gl.TEXTURE_2D, groupTex);
      gl.uniform1i(p.u.uGroupTex, 4);
    }
    gl.uniform1i(p.u.uHasParentDye, parentCubeTex ? 1 : 0);
    gl.uniform1i(p.u.uUseFold, curGroupCount > 1 ? 1 : 0);
    gl.uniform1i(p.u.uRes, size);
    gl.uniform1i(p.u.uForceInit, forceInit ? 1 : 0);
    gl.uniform1i(p.u.uIsVel, isVel ? 1 : 0);
    gl.uniform1f(p.u.uHalfR, nextHalfR);
    gl.uniform1f(p.u.uPrevHalfR, prevHalfR);
    gl.uniformMatrix3fv(p.u.uBNow, false, toColMajor3(nextB, mat3Scratch));
    gl.uniformMatrix3fv(p.u.uBPrev, false, toColMajor3(prevB, mat3Scratch));
    bindZoomShiftExtras(gl, p.u, st, {
      isVel, multiscale: st.multiscale, velBoxPx: ONE_SCALE.velBox, parentWidth: parentVelRes, velBoxScale: 2,
      parentCrisp: st.multiscale ? PARENT_CRISP : ONE_SCALE.parentCrisp,
      simRes: SIM_RES, plain, curlScale: smoothCurlScale(st.blendAlpha, st.detailTimer, DETAIL_TAU), cascadeCurlScale: 1, simTime,
    });
    rt.blit(targetDbl.write.fbo, size);
    targetDbl.swap();
  }

  function resetSphereState(clearValid) {
    st.active = false; st.blendAlpha = 0; lastEffBlend = 0; sphereShutFade = 1;
    suppressedByMotion = false; needsResync = false; oneScaleVelFresh = false;
    st.targetBlend = 0; st.detailTimer = 0;
    if (clearValid) { st.valid = false; st.stateAge = MIN_DWELL_S; }
    return false;
  }

  const baseMethods = methods(rt, () => {
    lastEffBlend = 0; curHalfR = 0; curB = I3.slice(); sphereShutFade = 1;
    suppressedByMotion = false; needsResync = false; oneScaleVelFresh = false; lastParentVelTex = null;
  });
  return {
    ...baseMethods,
    pressureIters: PRESSURE_ITERS,
    isSplatReady: () => !!(splatVelP && splatDyeP),
    isSuppressed: () => suppressedByMotion,
    isShutFaded: () => sphereShutFade <= 0.01,
    effectiveBlendWeight: () => (rt.isReady() && st.active && st.valid ? lastEffBlend : 0),
    halfR: () => curHalfR,
    basis: () => curB,

    applySplatBatch(queue, opts = null) {
      if (!rt.isReady() || !st.active || !st.valid || !Array.isArray(queue) || queue.length === 0) return false;
      const dyeOnly = !!(opts && opts.dyeOnly);
      if (!rt.ensureSplatProgs()) return false;
      rt.setPassState();
      const { vel, dye } = rt.getFbos();
      const bNowCol = toColMajor3(curB, mat3Scratch);
      const bindHome = (u) => {
        gl.uniform1i(u.uFoldOctTex, foldOctFbo.attach(1));
        gl.activeTexture(gl.TEXTURE2);
        gl.bindTexture(gl.TEXTURE_2D, groupTex);
        gl.uniform1i(u.uGroupTex, 2);
        gl.uniform1i(u.uUseFold, curGroupCount > 1 ? 1 : 0);
      };

      const flushChunk = (copyCount, pktCount, hasPush) => {
        if (hasPush && st.multiscale && !dyeOnly) {
          gl.useProgram(splatVelP.prog);
          gl.uniform1i(splatVelP.u.uTarget, vel.read.attach(0));
          gl.uniform1i(splatVelP.u.uRes, SIM_RES);
          gl.uniform1f(splatVelP.u.uHalfR, curHalfR);
          gl.uniformMatrix3fv(splatVelP.u.uBNow, false, bNowCol);
          bindHome(splatVelP.u);
          gl.uniform1i(splatVelP.u.uSplatCount, copyCount);
          gl.uniform4fv(splatVelP.u.uSplatPR, splatPRBuf);
          gl.uniform3fv(splatVelP.u.uSplatV3, splatV3Buf);
          rt.blit(vel.write.fbo, SIM_RES);
          vel.swap();
          oneScaleVelFresh = false;
        }
        gl.useProgram(splatDyeP.prog);
        gl.uniform1i(splatDyeP.u.uTarget, dye.read.attach(0));
        gl.uniform1i(splatDyeP.u.uRes, DYE_RES);
        gl.uniform1f(splatDyeP.u.uHalfR, curHalfR);
        gl.uniformMatrix3fv(splatDyeP.u.uBNow, false, bNowCol);
        bindHome(splatDyeP.u);
        gl.uniform1i(splatDyeP.u.uCopyCount, copyCount);
        gl.uniform1i(splatDyeP.u.uPktCount, pktCount);
        gl.uniform4fv(splatDyeP.u.uSplatPR, splatPRBuf);
        gl.uniform4fv(splatDyeP.u.uPktColor, splatColBuf);
        gl.uniform2fv(splatDyeP.u.uPktRange, splatRngBuf);
        rt.blit(dye.write.fbo, DYE_RES);
        dye.swap();
      };

      // (at most 8 packets and 24 copies a chunk)
      // Advection dt already scales jet motion by pace; only inverse-scale pointer strokes.
      const pace = sphereChartPace(activeChart);
      const hasBrush = queue.some((p) => p && p.isBrush);
      if (!hasBrush || pace === 1) {
        splatVelScale = 1;
        return runSplatChunks(queue, 'S', 8, 24, sphereCopiesOf, null, null, packSphereCopy, splatColBuf, splatRngBuf, flushChunk);
      }
      const jetPkts = queue.filter((p) => p && !p.isBrush);
      const brushPkts = queue.filter((p) => p && p.isBrush);
      let did = false;
      if (jetPkts.length) {
        splatVelScale = 1;
        did = runSplatChunks(jetPkts, 'S', 8, 24, sphereCopiesOf, null, null, packSphereCopy, splatColBuf, splatRngBuf, flushChunk) || did;
      }
      if (brushPkts.length) {
        splatVelScale = 1 / Math.max(1e-3, pace);
        did = runSplatChunks(brushPkts, 'S', 8, 24, sphereCopiesOf, null, null, packSphereCopy, splatColBuf, splatRngBuf, flushChunk) || did;
      }
      return did;
    },

    syncWindow(domain, {
      B = I3, wantHalfR = 0.35, zoom = 1, parentPpt = 0,
      parentVelTex = null, parentDyeTex = null, simTime = 0, dt = 1 / 60, forceFadeOut = false,
      suppress = false, dyeOnly = false,
    } = {}) {
      if (!flag('fluid.sphereZoom') || !domain || domain.kind !== 'S') return resetSphereState(true);
      if (!rt.pollReady()) return resetSphereState(false);

      const safeDt = Math.max(0, Math.min(0.1, Number.isFinite(dt) ? dt : 1 / 60));
      st.stateAge = Math.min(10, st.stateAge + safeDt);
      const sameDomain = st.valid && st.domainKey === domain.key;
      const gate = evaluateSyncGate(st, {
        sameOrFamily: sameDomain,
        wantEnter: !forceFadeOut && (zoom >= ENTER_ZOOM || parentPpt > ENTER_PPT),
        wantStay: !forceFadeOut && (zoom >= EXIT_ZOOM || parentPpt > EXIT_PPT || st.stateAge < MIN_DWELL_S),
        strongOverride: !forceFadeOut && (zoom >= 2.1 || parentPpt > 2.2),
        sameDomainKey: st.domainKey === domain.key,
        dt: safeDt, tau: SPHERE_ZOOM_TAU_S, minDwellS: MIN_DWELL_S, targetThreshold: 0.5, fadeCutoff: 0.005, fadeCompareInclusive: true, clearValidOnFadeOut: true,
      });
      if (gate !== 'active') {
        if (gate === 'inactive') {
          lastEffBlend = 0;
          sphereShutFade = 1;
          suppressedByMotion = false;
          needsResync = false;
        }
        return gate === 'fading';
      }

      const nextB = Array.isArray(B) && B.length === 9 ? B.slice() : I3.slice();
      const nextHalfR = snapSphereSpan(wantHalfR, sameDomain ? curHalfR : 0);
      if (st.domainKey !== domain.key) uploadAndBakeFold(domain);

      const coldInit = !sameDomain || !(curHalfR > 0);
      const wasActive = sameDomain && st.active;
      const octaveChanged = sameDomain && Math.abs(nextHalfR - curHalfR) > 1e-6;
      const poleDot = Math.max(-1, Math.min(1, curB[2] * nextB[2] + curB[5] * nextB[5] + curB[8] * nextB[8]));
      const poleDrift = Math.acos(poleDot);
      const poleDrifted = !coldInit && poleDrift > 0.15 * curHalfR;
      const needReproject = coldInit || octaveChanged || needsResync || poleDrifted;

      if (coldInit) {
        st.blendAlpha = 0; lastEffBlend = 0; sphereShutFade = 1; st.detailTimer = 0; st.stateAge = 0;
        suppressedByMotion = false; needsResync = false; oneScaleVelFresh = false;
      } else {
        if (!wasActive || st.targetBlend <= 0.5) st.stateAge = 0;
        if (octaveChanged && nextHalfR > curHalfR) st.detailTimer = Math.min(st.detailTimer, DETAIL_TAU * 0.60);
      }
      st.targetBlend = 1;
      advanceEnterRamp(st, safeDt, SPHERE_ZOOM_TAU_S, DETAIL_TAU);

      const prevHalfR = curHalfR;
      const prevB = curB;
      const wasValid = st.valid;
      st.domainKey = domain.key;
      st.active = true;

      if (!sameDomain) st.pendingTransition = { kind: 'init', prevSpan: wasValid ? 2 * prevHalfR : 0, newSpan: 2 * nextHalfR, abrupt: false };
      else if (octaveChanged && !suppress) st.pendingTransition = { kind: 'octave', prevSpan: 2 * prevHalfR, newSpan: 2 * nextHalfR, abrupt: false };

      if (!coldInit && suppress) {
        suppressedByMotion = true;
        if (octaveChanged || poleDrifted) needsResync = true;
        curHalfR = prevHalfR;
        curB = prevB;
      } else {
        suppressedByMotion = false;
        if (needReproject) {
          curHalfR = nextHalfR;
          curB = nextB;
          oneScaleVelFresh = false;
          const { vel, dye } = rt.getFbos();
          finishZoomReproject(
            rt, st, SIM_RES, coldInit, coldInit,
            dyeOnly ? null : () => runShiftInit(vel, parentDyeTex, parentVelTex, SIM_RES, coldInit, true, prevHalfR, nextHalfR, prevB, nextB, simTime),
            () => runShiftInit(dye, parentDyeTex, parentVelTex, DYE_RES, coldInit, false, prevHalfR, nextHalfR, prevB, nextB, simTime),
          );
          needsResync = false;
        } else {
          curHalfR = prevHalfR;
          curB = prevB;
        }
      }
      st.valid = true;
      return true;
    },

    step({
      dt = 1 / 60, simTime = 0, velFade = 0.985, dyeFade = 0.9975, curlStrength = 28.0,
      viscosity = undefined, parentDyeTex = null, parentVelTex = null, parentSimRes = 0,
      parentStepped = true, dyeAdvect = 'maccormack', pressureIters = undefined, dyeOnly = false, suppress = false,
      chart = undefined,
    } = {}) {
      if (!rt.isReady() || !st.active || !st.valid || !(curHalfR > 0)) return false;
      if (chart && SPHERE_CHART_PACE[chart]) activeChart = chart;
      if (parentSimRes > 0) parentVelRes = parentSimRes;
      if (parentStepped || parentVelTex !== lastParentVelTex) {
        oneScaleVelFresh = false;
        lastParentVelTex = parentVelTex;
      }
      const ps = prepareZoomStep(st, {
        dt, clampDt: true, velFade, dyeFade, curlStrength, viscosity,
        simRes: SIM_RES, blendTau: SPHERE_ZOOM_TAU_S, detailTau: DETAIL_TAU, targetThreshold: 0.5,
        maxPressureIters: PRESSURE_ITERS, pressureIters, fadeTargetCut: 0.001, fadeAlphaCut: 0.005, fadeInclusive: true, skipAdvanceIfZeroDt: true,
      });
      if (!ps) {
        st.blendAlpha = 0; lastEffBlend = 0; st.active = false; st.valid = false; st.stateAge = 0;
        suppressedByMotion = false; needsResync = false; oneScaleVelFresh = false;
        return false;
      }
      if (suppressedByMotion || suppress) {
        suppressedByMotion = true;
        needsResync = true;
        oneScaleVelFresh = false;
        return false;
      }
      rt.setPassState();

      const { iters, vt, velDissip, dyeDissip, safeDt } = ps;
      const pace = sphereChartPace(activeChart);
      const advDt = Math.min(1 / 12, safeDt) * pace;
      const bNowCol = toColMajor3(curB, mat3Scratch);
      const lockFrac = lockFactorNow(st.detailTimer, DETAIL_TAU);
      const anchorRate = st.multiscale ? ANCHOR_RATE : ONE_SCALE.anchorRate;
      const { vel } = rt.getFbos();

      runZoomPdeStep({
        gl, rt, progs, simRes: SIM_RES, dyeRes: DYE_RES, iters, dt: advDt, velDissip, dyeDissip,
        curlScale: smoothCurlScale(st.blendAlpha, st.detailTimer, DETAIL_TAU), vt,
        velLock: Math.min(0.85, (1.8 + 12.0 * lockFrac) * advDt),
        dyeLock: Math.min(0.78, (anchorRate + 12.0 * lockFrac) * advDt),
        anchorRate, seepRate: st.seepRate, seepCap: st.seepCap,
        simTime,
        dyeAdvect,
        multiscale: st.multiscale,
        useOneScaleVel: !!parentVelTex,
        onOneScaleVel: () => {
          if (oneScaleVelFresh) return;
          runShiftInit(vel, parentDyeTex, parentVelTex, SIM_RES, true, true, curHalfR, curHalfR, curB, curB, simTime, true);
          oneScaleVelFresh = true;
        },
        bindExtent: (u) => { gl.uniform1f(u.uHalfR, curHalfR); },
        bindAdvectVelExtent: (u) => { gl.uniform1f(u.uHalfR, curHalfR); },
        bindVorticityExtra: (u) => {
          gl.uniform1i(u.uFoldOctTex, foldOctFbo.attach(3));
          if (u.uGroupTex != null) {
            gl.activeTexture(gl.TEXTURE4);
            gl.bindTexture(gl.TEXTURE_2D, groupTex);
            gl.uniform1i(u.uGroupTex, 4);
          }
          gl.uniform1i(u.uUseFold, curGroupCount > 1 ? 1 : 0);
          gl.uniform1f(u.uHalfR, curHalfR);
          gl.uniformMatrix3fv(u.uBNow, false, bNowCol);
        },
        bindPressureSize: (u, sz) => { gl.uniform1i(u.uRes, sz); },
        bindDyeAdvectExtra: (u) => {
          gl.uniform1i(u.uParentDye, bindCubeTex(parentDyeTex, 2));
          gl.uniform1i(u.uHasParentDye, parentDyeTex ? 1 : 0);
          gl.uniformMatrix3fv(u.uBNow, false, bNowCol);
        },
        bindDyeMacCormackExtra: (u) => {
          gl.uniform1i(u.uParentDye, bindCubeTex(parentDyeTex, 3));
          gl.uniform1i(u.uHasParentDye, parentDyeTex ? 1 : 0);
          gl.uniform1i(u.uRes, DYE_RES);
          gl.uniformMatrix3fv(u.uBNow, false, bNowCol);
        },
        dyeOnly,
      });
      return true;
    },

    composite({
      targetFbo = null, wPx, hPx, W, H, fitW = 0, cx, cy, Rpx, curDpr = 1, chart = 'globe', zoom = 1,
      dark = false, jets = false, picToDom = null, simTime = 0, filter = 0, open = 0,
      motionAlpha = -1, nTaps = -1, activePlay = false, travelPx = 0, dyeOnly = false,
    } = {}) {
      if (!rt.isReady() || !st.active || !st.valid || !(curHalfR > 0) || !(st.blendAlpha > 0.002)) { lastEffBlend = 0; return false; }
      let targetShutFade = 1;
      const travelOver = (nTaps > 1 && travelPx > 2.5) ? Math.min(1, (travelPx - 2.5) / 4.5) : 0;
      if (motionAlpha >= 0 || nTaps >= 0 || travelPx > 0) {
        if (activePlay) {
          const mOver = motionAlpha > 0.78 ? Math.min(1, (motionAlpha - 0.78) / 0.22) : 0;
          targetShutFade = Math.max(0, 1 - Math.min(1, Math.max(mOver, travelOver)));
        } else if (nTaps >= 6 || motionAlpha > 0.45 || travelOver > 0) {
          const tapOver = nTaps >= 6 ? Math.max(0, (nTaps - 5) / 3) : 0;
          const mOver = motionAlpha > 0.45 ? Math.max(0, (motionAlpha - 0.45) / 0.40) : 0;
          targetShutFade = Math.max(0, 1 - Math.min(1, Math.max(tapOver, mOver, travelOver)));
        }
      } else if (open > 1.35) {
        targetShutFade = Math.max(0, 1 - Math.min(1, (open - 1.35) / 0.45));
      }
      if (!activePlay && (nTaps >= 8 || motionAlpha >= 0.85)) sphereShutFade = targetShutFade;
      else sphereShutFade = stepShutFade(sphereShutFade, targetShutFade);
      const effWeight = st.blendAlpha * sphereShutFade;
      if (effWeight <= 0.002) {
        lastEffBlend = 0;
        if (!activePlay && sphereShutFade <= 0.01) suppressedByMotion = true;
        return false;
      }
      suppressedByMotion = false;

      const Gs = sphereChartGeom(chart, W, H, picToDom && picToDom.peircePan, zoom, fitW || W);
      activeChart = Gs.chart || 'globe';
      const V = (picToDom && picToDom.view) || I3;
      const { dye } = rt.getFbos();

      rt.setPassState();
      gl.bindFramebuffer(gl.FRAMEBUFFER, targetFbo);
      gl.viewport(0, 0, wPx, hPx);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

      gl.useProgram(compositeP.prog);
      gl.uniform1i(compositeP.u.uChildDye, dye.read.attach(0));
      gl.uniform1i(compositeP.u.uSphereChart, Gs.chartId);
      gl.uniform1f(compositeP.u.uSphereScale, Gs.S);
      gl.uniform2f(compositeP.u.uPeircePan, Gs.ox, Gs.oy);
      gl.uniform2f(compositeP.u.uCenter, cx, cy);
      gl.uniform1f(compositeP.u.uRpx, Rpx);
      gl.uniform1f(compositeP.u.uDpr, curDpr);
      gl.uniform2f(compositeP.u.uSize, W, H);
      gl.uniform2f(compositeP.u.uInvPxScale, W / wPx, H / hPx);
      gl.uniformMatrix3fv(compositeP.u.uPicToDom, false, toColMajor3(transpose3(V), mat3Scratch));
      gl.uniformMatrix3fv(compositeP.u.uBInv, false, toColMajor3(transpose3(curB), mat3Scratch));
      gl.uniform1f(compositeP.u.uHalfR, curHalfR);
      gl.uniform1f(compositeP.u.uBlendWeight, effWeight);
      gl.uniform1f(compositeP.u.uDark, fluidDarkMode(dark, jets));
      if (compositeP.u.uOverlay != null) gl.uniform1f(compositeP.u.uOverlay, 0.0);
      if (compositeP.u.uMsCascade != null) gl.uniform1f(compositeP.u.uMsCascade, st.multiscale ? 1.0 : 0.0);
      gl.uniform1f(compositeP.u.uChildDyeRes, DYE_RES);
      gl.uniform1i(compositeP.u.uFilter, filter ? 1 : 0);
      gl.uniform1f(compositeP.u.uSimTime, simTime);
      if (compositeP.u.uDyeOnly != null) gl.uniform1i(compositeP.u.uDyeOnly, dyeOnly ? 1 : 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.disable(gl.BLEND);
      gl.bindTexture(gl.TEXTURE_2D, null);
      lastEffBlend = effWeight;
      return true;
    },

    dispose() {
      rt.dispose([splatVelP, splatDyeP]);
      splatVelP = splatDyeP = null;
      foldOctFbo = groupTex = dummyCubeTex = null;
      baseMethods.invalidate();
    },
  };
}
