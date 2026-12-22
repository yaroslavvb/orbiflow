// fluid-zoom-gl.js — Camera-tracked nested fine-scale Navier-Stokes child solver for zoomed Euclidean domains.

import { ONE_SCALE } from './fluid-quality.js';
import { E_SYM_UNIFORMS_GLSL, TURN_OVER_GLSL } from './fluid-shaders-common.js';
import { deviceView } from './device-profile.js';
import { flatZoomBase } from './plan-fluid-parts.js';
import {
  INK_TILE_VS_GLSL, INK_FS_HEAD, E_NEAR_GLSL, inkLoopGLSL, createZoomInk, INK_TILE,
} from './fluid-gl-ink.js';
import {
  QUAD_VS, GLSL_HDR, clampVelGLSL, createZoomState, encodeSplatGain, evaluateSyncGate, ZOOM_SPLAT_INK_GLSL,
  STREAM_INK_UNIFORMS, streamInkGap, streamInkLate, lockFactorNow, smoothCurlScale, advanceBlend,
} from './fluid-zoom-core.js';
import {
  ZOOM_NOISE_GLSL, buildSampleCrispGLSL, buildZoomCurlDiffGLSL, buildZoomVelBoxGLSL, buildZoomCoreShaders,
  buildDyeAnchorBlock,
} from './fluid-zoom-shaders.js';
import { createZoomRuntime, createZoomFilm, setUniform1fIf } from './fluid-zoom-runtime.js';
import {
  assignZoomCoreProgs, bindZoomShiftExtras, prepareZoomStep, finishZoomReproject, runZoomPdeStep,
} from './fluid-zoom-step.js';

const ZOOM_DOMAIN_GLSL = `
vec2 zWorldToRawUv(vec2 xm, vec4 invM, int domainType) {
  vec2 u = vec2(invM.x * xm.x + invM.y * xm.y, invM.z * xm.x + invM.w * xm.y);
  if (domainType == 1) u.y += 0.5;
  return u;
}
float zRosetteFlow(vec2 uv, vec2 ros) {
  float r = length(uv - 0.5);
  return r >= ros.x ? 0.0 : 1.0 - 0.12 * smoothstep(ros.y, ros.x, r);
}
float zRosetteInk(vec2 uv, vec2 ros) {
  float r = length(uv - 0.5);
  if (r >= ros.x) return 0.0;
  float s = clamp((r - ros.y) / max(1e-4, ros.x - ros.y), 0.0, 1.0);
  return 1.0 - 0.035 * s * s;
}
float zFriezeMask(float y) {
  return smoothstep(0.0, 0.05, y) * smoothstep(1.0, 0.95, y);
}
float zDomainMask(vec2 rawUv, int domainType, vec2 ros, int isVel) {
  if (domainType == 1) return zFriezeMask(rawUv.y);
  if (domainType == 2 && ros.x > 0.0) return isVel != 0 ? zRosetteFlow(rawUv, ros) : zRosetteInk(rawUv, ros);
  return 1.0;
}
bool zIsInsideDomain(vec2 rawUv, int domainType, vec2 ros) {
  if (domainType == 1) return abs(rawUv.y - 0.5) <= 0.5;
  if (domainType == 2) {
    if (rawUv.x < 0.0 || rawUv.x > 1.0 || rawUv.y < 0.0 || rawUv.y > 1.0) return false;
    if (ros.x > 0.0 && length(rawUv - 0.5) >= ros.x) return false;
  }
  return true;
}
vec2 zWrapDomainUv(vec2 rawUv, int domainType) {
  if (domainType == 0) return fract(rawUv);
  if (domainType == 1) return vec2(fract(rawUv.x), clamp(rawUv.y, 0.001, 0.999));
  return clamp(rawUv, vec2(0.001), vec2(0.999));
}
`;

const SAMPLE_PARENT_GLSL = buildSampleCrispGLSL({ fnName: 'sampleParentDyeCrisp', domainClamp: true });

const ZOOM_SYM_CURL_GLSL = ZOOM_NOISE_GLSL + `
float zSymPsi(
  vec2 xm, float freq, float t, float seamWidth,
  vec4 invM, vec2 e1, vec2 e2, vec2 domCenter,
  int symCount, vec4 symM[12], vec2 symT[12], vec4 symA[12],
  int domainType, vec2 ros
) {
  vec2 rawUv = zWorldToRawUv(xm, invM, domainType);
  if (!zIsInsideDomain(rawUv, domainType, ros)) return 0.0;
  vec2 uv = domainType == 0 ? fract(rawUv) : (domainType == 1 ? vec2(fract(rawUv.x), rawUv.y) : rawUv);
  vec2 bestD = vec2(0.0);
  float bestD2 = 1e9;
  float secondD2 = 1e9;
  float bestDet = 1.0;
  for (int k = 0; k < 12; k++) {
    if (k >= symCount) break;
    vec4 M = symM[k];
    vec2 tr = symT[k];
    vec2 uvk = vec2(M.x * uv.x + M.y * uv.y + tr.x, M.z * uv.x + M.w * uv.y + tr.y);
    if (domainType == 0) uvk = fract(uvk);
    else if (domainType == 1) uvk.x = fract(uvk.x);
    vec2 duv = uvk - domCenter;
    if (domainType == 0) duv -= floor(duv + 0.5);
    else if (domainType == 1) duv.x -= floor(duv.x + 0.5);
    vec2 dc = duv.x * e1 + duv.y * e2;
    float d2 = dot(dc, dc);
    if (d2 < bestD2) {
      secondD2 = bestD2;
      bestD2 = d2;
      bestD = dc;
      vec4 A = symA[k];
      bestDet = (A.x * A.w - A.y * A.z) >= 0.0 ? 1.0 : -1.0;
    } else if (d2 < secondD2) {
      secondD2 = d2;
    }
  }
  float wallGap = symCount > 1 ? max(0.0, sqrt(secondD2) - sqrt(bestD2)) : 1.0;
  float seamFade = symCount > 1 ? smoothstep(0.0, max(1e-4, seamWidth), wallGap) : 1.0;
  float mask = 1.0;
  if (domainType == 1) mask = zFriezeMask(rawUv.y);
  else if (domainType == 2 && ros.x > 0.0) mask = zRosetteFlow(rawUv, ros);
  return mask * bestDet * seamFade * zStreamRaw(bestD * freq, t);
}
vec2 zSymCurlNoise(
  vec2 xm, float freq, float t, float eps, float seamWidth,
  vec4 invM, vec2 e1, vec2 e2, vec2 domCenter,
  int symCount, vec4 symM[12], vec2 symT[12], vec4 symA[12],
  int domainType, vec2 ros
) {
${buildZoomCurlDiffGLSL('zSymPsi', 'xm', 'eps', ', freq, t, seamWidth, invM, e1, e2, domCenter, symCount, symM, symT, symA, domainType, ros')}
}
`;

const E_SYM_UNIFORMS = `uniform int uDomainType;\nuniform vec2 uRosette;\n` + E_SYM_UNIFORMS_GLSL.replace('uniform vec2 uSymT[12];\n', 'uniform vec2 uDomCenter;\nuniform vec2 uSymT[12];\n');

const ZOOM_SHIFT_INIT_FS = GLSL_HDR + `
uniform sampler2D uSelf;
uniform sampler2D uParent;
uniform sampler2D uPrevTex;
uniform ivec2 uSize;
uniform ivec2 uShiftTexels;
uniform int uForceInit;
uniform int uIsVel;
uniform float uParentRes;
uniform vec2 uOrigin;
uniform float uSpan;
uniform int uHasPrevChild;
uniform vec2 uPrevOrigin;
uniform float uPrevSpan;
uniform float uCurlScale;
uniform float uCascadeAmp;
uniform float uParentCrisp;
uniform float uVelBox;
${E_SYM_UNIFORMS}uniform float uTime;
out vec4 o;
` + ZOOM_DOMAIN_GLSL + SAMPLE_PARENT_GLSL + ZOOM_SYM_CURL_GLSL + `
void main() {
  ivec2 dst = ivec2(gl_FragCoord.xy);
  ivec2 src = dst + uShiftTexels;
  if (uForceInit == 0 && src.x >= 0 && src.x < uSize.x && src.y >= 0 && src.y < uSize.y) {
    o = texelFetch(uSelf, src, 0);
    return;
  }
  vec2 uv = (vec2(dst) + 0.5) / vec2(uSize);
  vec2 xm = uOrigin + uv * uSpan;
  vec2 rawUv = zWorldToRawUv(xm, uInv, uDomainType);
  if (!zIsInsideDomain(rawUv, uDomainType, uRosette)) {
    o = uIsVel != 0 ? vec4(0.0, 0.0, 0.0, 1.0) : vec4(0.0);
    return;
  }
  if (uHasPrevChild != 0) {
    vec2 prevUv = (xm - uPrevOrigin) / max(1e-6, uPrevSpan);
    float pad = max(0.02, 2.5 / float(uSize.x));
    float prevEdge = min(min(prevUv.x, 1.0 - prevUv.x), min(prevUv.y, 1.0 - prevUv.y));
    if (prevEdge > pad) {
      if (uIsVel != 0) {
        o = vec4(textureLod(uPrevTex, prevUv, 0.0).xy * zDomainMask(rawUv, uDomainType, uRosette, 1), 0.0, 1.0);
      } else {
        o = sampleParentDyeCrisp(uPrevTex, prevUv, float(uSize.x), 2, 0.0) * zDomainMask(rawUv, uDomainType, uRosette, 0);
      }
      return;
    }
  }
  vec2 pUv = zWrapDomainUv(rawUv, uDomainType);
  if (uIsVel != 0) {
    vec2 v = textureLod(uParent, pUv, 0.0).xy;
${buildZoomVelBoxGLSL('vec2', 'v', 'textureLod(uParent, zWrapDomainUv(rawUv + vec2(float(i), float(j)) * (uVelBox / 3.0), uDomainType), 0.0).xy')}
    float spd = length(v);
    if (spd > 1e-3 && uCascadeAmp > 0.0) {
      float freq = 14.0 / max(1e-4, uSpan);
      vec2 cn = zSymCurlNoise(xm, freq, uTime, 0.004 * uSpan, 0.025 * uSpan, uInv, uE1, uE2, uDomCenter, uSymCount, uSymM, uSymT, uSymA, uDomainType, uRosette);
      v += cn * (0.12 * spd * uCascadeAmp);
    }
    o = vec4(v * zDomainMask(rawUv, uDomainType, uRosette, 1), 0.0, 1.0);
    return;
  }
  o = sampleParentDyeCrisp(uParent, pUv, uParentRes, uDomainType, uParentCrisp) * zDomainMask(rawUv, uDomainType, uRosette, 0);
}`;

const E_DYE_EXTRA_UNIFORMS = `uniform vec2 uOrigin;\nuniform float uSpan;\nuniform vec4 uInv;\nuniform float uParentRes;\nuniform int uDomainType;\nuniform vec2 uRosette;\n`;
const E_DYE_ANCHOR_UNIFORMS = `uniform float uDyeLock;\nuniform float uAnchorRate;\nuniform float uParentCrisp;\n`;

// "Time + Color" with a time reversal (fluid-turn-gl.js): the window's ink is one fluid that runs forwards, as the
// piece's is. What the window shows is that ink and the film's, each side's own over the other's (TURN_OVER_GLSL);
// the film's layer and the mark are pictures of the piece, read where the window's place lies on it. (Until Sun 20
// Dec 2026 the window took the piece's ink, with the film laid in it, into its own in the copies that run backwards.)
const ZOOM_TURN_SHOW_FS = GLSL_HDR + `
uniform sampler2D uInk;
uniform sampler2D uLayer;
uniform sampler2D uMask;
uniform ivec2 uSize;
uniform vec2 uOrigin;
uniform float uSpan;
uniform vec4 uInv;
uniform float uParentRes;
uniform int uDomainType;
uniform vec2 uRosette;
uniform float uGain;
uniform float uFlip;
out vec4 o;
` + ZOOM_DOMAIN_GLSL + SAMPLE_PARENT_GLSL + TURN_OVER_GLSL + `
void main() {
  vec4 ink = texelFetch(uInk, ivec2(gl_FragCoord.xy), 0);
  if (!(uGain > 0.0)) { o = ink; return; }
  vec2 rawUv = zWorldToRawUv(uOrigin + (gl_FragCoord.xy / vec2(uSize)) * uSpan, uInv, uDomainType);
  if (!zIsInsideDomain(rawUv, uDomainType, uRosette)) { o = ink; return; }
  vec2 pUv = zWrapDomainUv(rawUv, uDomainType);
  vec2 m = clamp(textureLod(uMask, pUv, 0.0).rg, 0.0, 1.0);
  if (uFlip > 0.5) m.x = 1.0 - m.x;
  o = turnOver(ink, sampleParentDyeCrisp(uLayer, pUv, uParentRes, uDomainType, 0.5), m.x, m.y, uGain);
}`;

const {
  curl: ZOOM_CURL_FS, vorticity: ZOOM_VORTICITY_CASCADE_FS, div: ZOOM_DIV_FS, pressure: ZOOM_PRESSURE_FS,
  gradSub: ZOOM_GRAD_SUB_FS, advectVel: ZOOM_ADVECT_VEL_FS, advectDye: ZOOM_ADVECT_DYE_FS, macCormackDye: ZOOM_MACCORMACK_DYE_FS,
} = buildZoomCoreShaders({
  commonGlsl: ZOOM_DOMAIN_GLSL, extraDyeGlsl: SAMPLE_PARENT_GLSL, sizeUniform: 'ivec2 uSize', damped: false,
  extraVorticityGlsl: ZOOM_SYM_CURL_GLSL,
  extraVorticityUniforms: `uniform sampler2D uParentVel;\nuniform vec2 uOrigin;\nuniform float uSpan;\n${E_SYM_UNIFORMS}`,
  coordInit: `  vec2 xm = uOrigin + uv * uSpan;\n  vec2 rawUv = zWorldToRawUv(xm, uInv, uDomainType);\n  if (!zIsInsideDomain(rawUv, uDomainType, uRosette)) { o = vec4(0.0, 0.0, 0.0, 1.0); return; }`,
  parentVelBlock: `  vec2 pUv = zWrapDomainUv(rawUv, uDomainType);\n  vec2 parentVel = textureLod(uParentVel, pUv, 0.0).xy;`,
  cascadeBody: `      float freq = 14.0 / max(1e-4, uSpan);\n      vec2 cn = zSymCurlNoise(xm, freq, uTime, 0.004 * uSpan, 0.025 * uSpan, uInv, uE1, uE2, uDomCenter, uSymCount, uSymM, uSymT, uSymA, uDomainType, uRosette);`,
  postMask: `  if (uDomainType == 1) vel *= zFriezeMask(rawUv.y);\n  else if (uDomainType == 2 && uRosette.x > 0.0) vel *= zRosetteFlow(rawUv, uRosette);`,
  extraDyeUniforms: E_DYE_EXTRA_UNIFORMS,
  anchorUniforms: E_DYE_ANCHOR_UNIFORMS,
  anchorBody: (smoothTex) => buildDyeAnchorBlock({
    guardAndSample: `    vec2 xm = uOrigin + uv * uSpan;\n    vec2 rawUv = zWorldToRawUv(xm, uInv, uDomainType);\n    if (!zIsInsideDomain(rawUv, uDomainType, uRosette)) { o = vec4(0.0); return; }\n    vec4 parentCol = sampleParentDyeCrisp(uParentDye, zWrapDomainUv(rawUv, uDomainType), uParentRes, uDomainType, uParentCrisp);`,
    smoothTex,
    blurRadius: 'max(10.0 * uTexelSize, vec2(clamp(1.45 / max(1.0, max(64.0, uParentRes) * uSpan * max(1e-4, min(length(uInv.xy), length(uInv.zw)))), 0.006, 0.085)))',
    edgeWidth: '0.07', edgeMix: '0.55',
    postMask: '    if (uDomainType == 1) cur *= zFriezeMask(rawUv.y);\n    else if (uDomainType == 2 && uRosette.x > 0.0) cur *= zRosetteInk(rawUv, uRosette);',
  }),
});

export const ZOOM_SHADERS = Object.freeze({
  QUAD_VS,
  ZOOM_SHIFT_INIT_FS,
  ZOOM_CURL_FS,
  ZOOM_VORTICITY_CASCADE_FS,
  ZOOM_DIV_FS,
  ZOOM_PRESSURE_FS,
  ZOOM_GRAD_SUB_FS,
  ZOOM_ADVECT_VEL_FS,
  ZOOM_ADVECT_DYE_FS,
  ZOOM_MACCORMACK_DYE_FS,
});

const E_SPLAT_HEADER = GLSL_HDR + `
uniform sampler2D uTarget;
uniform ivec2 uSize;
uniform vec2 uOrigin;
uniform float uSpan;
` + E_SYM_UNIFORMS.replace('uniform vec4 uSymA[12];\n', '');

const splatESymLoopGLSL = (extraSym, bodyLine) => `
    for (int k = 0; k < 12; k++) {
      if (k >= uSymCount) break;
      vec4 M = uSymM[k]; vec2 t = uSymT[k];${extraSym}
      vec2 uvSym = vec2(M.x * sr.x + M.y * sr.y + t.x, M.z * sr.x + M.w * sr.y + t.y);
      if (uDomainType == 0) uvSym = fract(uvSym);
      else if (uDomainType == 1) uvSym.x = fract(uvSym.x);
      vec2 duv = uvDom - uvSym;
      if (uDomainType == 0) { duv.x -= floor(duv.x + 0.5); duv.y -= floor(duv.y + 0.5); }
      else if (uDomainType == 1) { duv.x -= floor(duv.x + 0.5); }
      vec2 d = duv.x * uE1 + duv.y * uE2;
      float arg = dot(d, d) * r2Inv;
      ${bodyLine}
    }`;

const ZOOM_SPLAT_VEL_FS = E_SPLAT_HEADER + `
uniform vec4 uSymA[12];
uniform int uSplatCount;
uniform vec4 uSplatUVR[16];
uniform vec2 uSplatVel[16];
out vec4 o;
` + ZOOM_DOMAIN_GLSL + `
void main() {
  ivec2 ij = ivec2(gl_FragCoord.xy);
  vec2 uv = (vec2(ij) + 0.5) / vec2(uSize);
  vec2 xm = uOrigin + uv * uSpan;
  vec2 rawUv = zWorldToRawUv(xm, uInv, uDomainType);
  if (!zIsInsideDomain(rawUv, uDomainType, uRosette)) { o = vec4(0.0, 0.0, 0.0, 1.0); return; }
  vec2 uvDom = zWrapDomainUv(rawUv, uDomainType);
  vec2 vel = texelFetch(uTarget, ij, 0).xy;
  float minR = 1.15 * (uSpan / float(uSize.x));
  for (int i = 0; i < 16; i++) {
    if (i >= uSplatCount) break;
    vec4 sr = uSplatUVR[i]; vec2 sv = uSplatVel[i];
    float rEff = max(sr.z, minR), r2Inv = 1.0 / max(1e-6, rEff * rEff);` +
    splatESymLoopGLSL(' vec4 A = uSymA[k];', 'if (arg < 14.0) vel += exp(-arg) * vec2(A.x * sv.x + A.y * sv.y, A.z * sv.x + A.w * sv.y);') + `
  }
  if (uDomainType == 1) vel *= zFriezeMask(rawUv.y);
  else if (uDomainType == 2 && uRosette.x > 0.0) vel *= zRosetteFlow(rawUv, uRosette);
` + clampVelGLSL('vel') + `
  o = vec4(vel, 0.0, 1.0);
}`;

// A stream's ink in the window (zStreamCopy of fluid-zoom-core.js): the fluid at a texel was, when ink was last laid,
// back along the flow that carried the dye since, and on the plane that is one vector for every copy of the nozzle.
const E_STREAM_GLSL = `
// e: from the copy to the texel, on the plane. mid: where the copy that gives most of the level stands in the
// window's square (uv: where the texel does; span: the window's side).
void eStreamCopy(inout vec3 acc, inout vec3 dom, inout vec2 mid, vec2 uv, float span, vec2 e, vec2 back, float back2, float cut, vec4 nz) {
  if (zStreamCopy(acc, dom, dot(e, e), cut * dot(e, back), cut * cut * back2, nz)) mid = uv - e / span;
}
// The way to where a texel's fluid was when ink was last laid, by the flow at the middle of that way, as the dye's own
// trace goes (runZoomPdeStep). backUv: the same way in the window's own square.
vec2 eStreamBack(vec2 uv, float span, out vec2 backUv) {
  vec2 mid = uv - (0.5 * uInkGap / span) * zInkFlow(uInkFlow, uv);
  vec2 back = -uInkGap * zInkFlow(uInkFlow, clamp(mid, vec2(0.0), vec2(1.0)));
  backUv = back / span;
  return back;
}
`;

const ZOOM_SPLAT_DYE_FS = E_SPLAT_HEADER + `
uniform int uSplatCount;
uniform vec4 uSplatUVR[16];
uniform vec4 uSplatColH[16];
${STREAM_INK_UNIFORMS}out vec4 o;
` + ZOOM_DOMAIN_GLSL + ZOOM_SPLAT_INK_GLSL + E_STREAM_GLSL + `
void main() {
  ivec2 ij = ivec2(gl_FragCoord.xy);
  vec2 uv = (vec2(ij) + 0.5) / vec2(uSize);
  vec2 xm = uOrigin + uv * uSpan;
  vec2 rawUv = zWorldToRawUv(xm, uInv, uDomainType);
  if (!zIsInsideDomain(rawUv, uDomainType, uRosette)) { o = vec4(0.0); return; }
  vec2 uvDom = zWrapDomainUv(rawUv, uDomainType);
  vec4 cur = texelFetch(uTarget, ij, 0);
  float cell = uSpan / float(uSize.x), minR = 0.85 * cell;
  float friezeMask = uDomainType == 1 ? zFriezeMask(rawUv.y) : 1.0;
  float rosMask = (uDomainType == 2 && uRosette.x > 0.0) ? zRosetteInk(rawUv, uRosette) : 1.0;
  vec2 backUv, back = eStreamBack(uv, uSpan, backUv);
  float back2 = dot(back, back);
  vec2 rank = vec2(0.0);
  for (int i = 0; i < 16; i++) {
    if (i >= uSplatCount) break;
    vec4 sr = uSplatUVR[i], colH = uSplatColH[i];
    float isHard = colH.w >= 0.5 ? 1.0 : 0.0, rEff = max(sr.w, minR), r2Inv = 1.0 / max(1e-6, rEff * rEff), wSum = 0.0;
    if (colH.w < -0.6) {
      vec3 acc = vec3(0.0), dom = vec3(0.0);
      vec4 nz;
      vec2 mid = vec2(0.5);
      // (the plane's window has one texel's width everywhere: its own is its coarsest)
      float cut, coarse = zStreamCoarse(rEff, cell);
      zStreamNozzle(rEff, cell, coarse, back2, uInkGap, uInkLate, nz, cut);` +
    splatESymLoopGLSL('', 'eStreamCopy(acc, dom, mid, uv, uSpan, d, back, back2, cut, nz);') + `
      cur = zStreamInk(cur, rank, acc, dom, cut * cut * back2, cut, nz, cell, coarse, uInkFlow, mid, uv, backUv, friezeMask * rosMask, colH.rgb, -1.0 - colH.w);
      continue;
    }` +
    splatESymLoopGLSL('', 'if (isHard > 0.5) { if (arg < 1.0) wSum += 1.0 - smoothstep(0.42, 1.0, arg); } else if (arg < 14.0) wSum += exp(-arg);') + `
    cur = zBlendSplatInk(cur, min(1.2, wSum) * friezeMask * rosMask, colH, 1.05, 0.50);
  }
  o = cur;
}`;

export const ZOOM_SPLAT_SHADERS = Object.freeze({
  ZOOM_SPLAT_VEL_FS,
  ZOOM_SPLAT_DYE_FS,
});

// The ink of a step in the child's window, laid only where it falls (fluid-gl-ink.js).
const ZOOM_INK_UNIFORMS = `
uniform vec2 uOrigin;
uniform float uSpan;
uniform int uDomainType;
uniform vec2 uRosette;
uniform vec4 uInv;
uniform vec2 uE1;
uniform vec2 uE2;
`;
const ZOOM_INK_VS = GLSL_HDR + INK_TILE_VS_GLSL + ZOOM_INK_UNIFORMS + 'uniform float uInkLate;\n' + ZOOM_DOMAIN_GLSL + E_NEAR_GLSL + `
void main() {
  vec2 lo, hi;
  tileTexels(lo, hi);
  float res = float(uRes);
  vec2 uv = zWorldToRawUv(uOrigin + 0.5 * (lo + hi) / res * uSpan, uInv, uDomainType);
  // (a strip's or a rosette's coordinate is held a thousandth inside its end)
  float circle = 0.7072 * (${INK_TILE}.0 + 1.0) / res * uSpan + (uDomainType != 0 ? 0.0015 * (length(uE1) + length(uE2)) : 0.0);
  nameNearE(uv, circle, 0.85 * (uSpan / res), uE1, uE2, uDomainType != 2, uDomainType == 0, uInkLate);
  placeCorner(lo, hi, false);
}`;
const ZOOM_INK_FS = INK_FS_HEAD + ZOOM_INK_UNIFORMS + STREAM_INK_UNIFORMS + ZOOM_DOMAIN_GLSL + ZOOM_SPLAT_INK_GLSL + E_STREAM_GLSL + `
vec2 farE(vec2 uv, vec2 at) {
  vec2 duv = uv - at;
  if (uDomainType != 2) duv.x -= floor(duv.x + 0.5);
  if (uDomainType == 0) duv.y -= floor(duv.y + 0.5);
  return duv.x * uE1 + duv.y * uE2;
}
float far2(vec2 uv, vec2 at) {
  vec2 d = farE(uv, at);
  return dot(d, d);
}
void main() {
  vec2 uvNow = gl_FragCoord.xy / float(uRes);
  vec2 rawUv = zWorldToRawUv(uOrigin + uvNow * uSpan, uInv, uDomainType);
  if (!zIsInsideDomain(rawUv, uDomainType, uRosette)) { o = vec4(0.0); return; }
  vec2 uvDom = zWrapDomainUv(rawUv, uDomainType);
  float cell = uSpan / float(uRes), minR = 0.85 * cell;
  float mask = (uDomainType == 1 ? zFriezeMask(rawUv.y) : 1.0) * ((uDomainType == 2 && uRosette.x > 0.0) ? zRosetteInk(rawUv, uRosette) : 1.0);
  vec2 backUv, back = eStreamBack(uvNow, uSpan, backUv);
  float back2 = dot(back, back);` + inkLoopGLSL({
  arg: 'far2(uvDom, at.xy) * r2Inv',
  stream: {
    vars: 'vec2 rank = vec2(0.0), mid = vec2(0.5);\n    vec3 acc = vec3(0.0), dom = vec3(0.0);\n    vec4 nz = vec4(0.0);\n    float cut = 1.0, coarse = 0.0;',
    open: 'acc = vec3(0.0); dom = vec3(0.0); coarse = zStreamCoarse(r, cell); zStreamNozzle(r, cell, coarse, back2, uInkGap, uInkLate, nz, cut);',
    copy: 'eStreamCopy(acc, dom, mid, uvNow, uSpan, farE(uvDom, at.xy), back, back2, cut, nz);',
  },
  lay: '          cur = uInkHow[ink].z > 0.5 ? zStreamInk(cur, rank, acc, dom, cut * cut * back2, cut, nz, cell, coarse, uInkFlow, mid, uvNow, backUv, mask, uInkCol[ink].rgb, uInkHow[ink].w) : zBlendSplatInk(cur, min(1.2, wSum) * mask, uInkCol[ink], 1.05, 0.50);',
}) + `
  o = cur;
}`;
const ZOOM_INK = { vs: ZOOM_INK_VS, fs: ZOOM_INK_FS };
export const ZOOM_INK_SHADERS = Object.freeze({ ZOOM_INK_VS, ZOOM_INK_FS });

/**
 * Pure half-octave window snap helper (exported for unit tests).
 */
export function snapZoomWindow(camX, camY, wantSpan, simRes, curSpan = 0) {
  const safeWant = Math.max(0.04, wantSpan);
  let span = curSpan;
  if (!(span > 0) || safeWant > span * 1.03 || safeWant < span * 0.62) {
    const step = Math.ceil(4 * Math.log2(safeWant));
    span = Math.pow(2, step / 4);
  }
  const simDx = span / simRes;
  const ox = Math.round((camX - 0.5 * span) / simDx) * simDx;
  const oy = Math.round((camY - 0.5 * span) / simDx) * simDx;
  return { originX: ox, originY: oy, span, simDx };
}

/**
 * Create the lazily-allocated nested fine-scale Euclidean wallpaper zoom solver.
 */
export function createFluidZoomGL(gl, { velFmt, dyeFmt, scalarFmt, dev: devGiven = null, isPhone = false, dyeRes = null, perf = null, staggered = false } = {}) {
  // (the window's view of the device: the one it is handed (src/fluid-gl.js hands the view of its detector's two flags),
  // and where none is handed, the view of the phone's flag alone. Its sizes are flatZoomBase of
  // src/plan-fluid-parts.js, the old lines word for word)
  const dev = devGiven || deviceView({ isPhone });
  const { SIM_RES, DYE_RES, DYE_PER_SIM, PRESSURE_ITERS } = flatZoomBase(dev, { dyeRes }, {});
  const BLEND_TAU = 0.28;
  const DETAIL_TAU = 0.45;
  const MIN_DWELL_S = 0.55;

  const progs = {};
  const splats = createZoomInk(gl, { tiles: ZOOM_INK, passes: [ZOOM_SPLAT_VEL_FS, ZOOM_SPLAT_DYE_FS] });

  const rt = createZoomRuntime(gl, {
    label: 'fluid-zoom-gl',
    coreFsList: [
      ZOOM_SHIFT_INIT_FS, ZOOM_CURL_FS, ZOOM_VORTICITY_CASCADE_FS, ZOOM_DIV_FS,
      ZOOM_PRESSURE_FS, ZOOM_GRAD_SUB_FS, ZOOM_ADVECT_VEL_FS, ZOOM_ADVECT_DYE_FS, ZOOM_MACCORMACK_DYE_FS,
    ],
    simRes: SIM_RES,
    dyeRes: DYE_RES,
    velFmt,
    dyeFmt,
    scalarFmt,
    perf,
    staggered,
    splatBudget: 2,
    queueSplatEarly: true,
    onAssignCore: (c) => assignZoomCoreProgs(progs, c),
    ...splats.list,
  });
  splats.setRuntime(rt);
  const film = createZoomFilm(gl, rt, ZOOM_TURN_SHOW_FS);

  const { st, methods } = createZoomState({ simRes: SIM_RES, dyeRes: DYE_RES, minDwellS: MIN_DWELL_S, detailTau: DETAIL_TAU, activeCutoff: 0.005 });
  let originX = 0;
  let originY = 0;
  let span = 0;
  const splatUvrBuf = new Float32Array(16 * 4);
  const splatVelBuf = new Float32Array(16 * 2);
  const splatColHBuf = new Float32Array(16 * 4);
  const symMBuf = new Float32Array(12 * 4);
  const symTBuf = new Float32Array(12 * 2);
  const symABuf = new Float32Array(12 * 4);
  let sinceInk = 0;   // (for how long the dye was carried since ink was last laid into it: a stream's ink asks, zStreamNozzle)
  let cachedSymCount = 1, cachedDomainType = 0, cachedRosette = [0, 0];
  let cachedInv = [1, 0, 0, 1], cachedE1 = [1, 0], cachedE2 = [0, 1], cachedDomCenter = [0.5, 0.5];
  const ANCHOR_RATE = 0.85, PARENT_CRISP = 0.45;
  const anchorRateNow = () => (st.multiscale ? ANCHOR_RATE : ONE_SCALE.anchorRate);
  const parentCrispNow = () => (st.multiscale ? PARENT_CRISP : ONE_SCALE.parentCrisp);

  function loadDomainSyms(domain) {
    const syms = domain.syms || [{ M: [1, 0, 0, 1], t: [0, 0], A: [1, 0, 0, 1] }];
    cachedSymCount = Math.min(12, Math.max(1, syms.length));
    for (let k = 0; k < 12; k++) {
      const s = k < cachedSymCount ? syms[k] : syms[0];
      symMBuf[k * 4] = s.M[0]; symMBuf[k * 4 + 1] = s.M[1];
      symMBuf[k * 4 + 2] = s.M[2]; symMBuf[k * 4 + 3] = s.M[3];
      symTBuf[k * 2] = s.t[0]; symTBuf[k * 2 + 1] = s.t[1];
      symABuf[k * 4] = s.A[0]; symABuf[k * 4 + 1] = s.A[1];
      symABuf[k * 4 + 2] = s.A[2]; symABuf[k * 4 + 3] = s.A[3];
    }
    cachedDomainType = domain.frieze ? 1 : domain.rosette ? 2 : 0;
    const ro = domain.rosette || null;
    cachedRosette = ro ? [0.5 * (ro.rim ?? 0.96), 0.5 * (ro.fade ?? 0.9)] : [0, 0];
    cachedInv = domain.inv || [1, 0, 0, 1];
    cachedE1 = domain.e1 || [1, 0];
    cachedE2 = domain.e2 || [0, 1];
    cachedDomCenter = (cachedDomainType === 2 && cachedSymCount === 1)
      ? [0.5, 0.5]
      : (domain.domCenter || domain.uv0 || (cachedDomainType === 2 ? [0.5, 0.71] : [0.5, 0.5]));
  }

  function bindSymUniforms(u) {
    gl.uniform1i(u.uDomainType, cachedDomainType);
    gl.uniform2f(u.uRosette, cachedRosette[0], cachedRosette[1]);
    gl.uniform4f(u.uInv, cachedInv[0], cachedInv[1], cachedInv[2], cachedInv[3]);
    gl.uniform2f(u.uE1, cachedE1[0], cachedE1[1]);
    gl.uniform2f(u.uE2, cachedE2[0], cachedE2[1]);
    gl.uniform2f(u.uDomCenter, cachedDomCenter[0], cachedDomCenter[1]);
    gl.uniform1i(u.uSymCount, cachedSymCount);
    gl.uniform4fv(u.uSymM, symMBuf);
    gl.uniform2fv(u.uSymT, symTBuf);
    gl.uniform4fv(u.uSymA, symABuf);
  }

  /** The window of the tiles' ink: where it lies on the plane, and the cell. */
  function setInkWindow(u) {
    gl.uniform2f(u.uOrigin, originX, originY);
    gl.uniform1f(u.uSpan, span);
    gl.uniform1i(u.uDomainType, cachedDomainType);
    gl.uniform2f(u.uRosette, cachedRosette[0], cachedRosette[1]);
    gl.uniform4f(u.uInv, cachedInv[0], cachedInv[1], cachedInv[2], cachedInv[3]);
    gl.uniform2f(u.uE1, cachedE1[0], cachedE1[1]);
    gl.uniform2f(u.uE2, cachedE2[0], cachedE2[1]);
    bindStreamInk(u, 0);
  }

  /** What a stream's ink asks: the flow that last carried the window's dye, and for how long. */
  function bindStreamInk(u, unit) {
    if (u.uInkFlow == null) return;
    gl.uniform1i(u.uInkFlow, rt.getFbos().vel.read.attach(unit));
    gl.uniform1f(u.uInkGap, streamInkGap(sinceInk));
    if (u.uInkLate != null) gl.uniform1f(u.uInkLate, streamInkLate(streamInkGap(sinceInk)));
  }
  function bindDyeDomainUniforms(u, parentDyeRes) {
    gl.uniform2f(u.uOrigin, originX, originY);
    gl.uniform1f(u.uSpan, span);
    gl.uniform4f(u.uInv, cachedInv[0], cachedInv[1], cachedInv[2], cachedInv[3]);
    gl.uniform1f(u.uParentRes, parentDyeRes);
    gl.uniform1i(u.uDomainType, cachedDomainType);
    gl.uniform2f(u.uRosette, cachedRosette[0], cachedRosette[1]);
  }

  function runShiftInit(targetDbl, parentTex, size, shiftX, shiftY, forceInit, isVel, parentRes, simTime, prevChild, plain = false) {
    const p = progs.shiftInitP;
    gl.useProgram(p.prog);
    gl.uniform1i(p.u.uSelf, targetDbl.read.attach(0));
    gl.uniform1i(p.u.uParent, parentTex.attach(1));
    gl.uniform1i(p.u.uPrevTex, targetDbl.read.attach(2));
    rt.setUniform2i(p.u.uSize, size, size);
    rt.setUniform2i(p.u.uShiftTexels, shiftX, shiftY);
    gl.uniform1i(p.u.uForceInit, forceInit ? 1 : 0);
    gl.uniform1i(p.u.uIsVel, isVel ? 1 : 0);
    gl.uniform1f(p.u.uParentRes, parentRes);
    gl.uniform2f(p.u.uOrigin, originX, originY);
    gl.uniform1f(p.u.uSpan, span);
    gl.uniform1i(p.u.uHasPrevChild, prevChild ? 1 : 0);
    gl.uniform2f(p.u.uPrevOrigin, prevChild ? prevChild.originX : 0, prevChild ? prevChild.originY : 0);
    gl.uniform1f(p.u.uPrevSpan, prevChild ? prevChild.span : 0);
    const pw = (parentTex && (parentTex.w || parentTex.width || parentTex.size)) || 0;
    const cs = smoothCurlScale(st.blendAlpha);
    bindZoomShiftExtras(gl, p.u, st, {
      isVel, multiscale: st.multiscale, velBoxPx: ONE_SCALE.velBox, parentWidth: pw, parentCrisp: parentCrispNow(),
      simRes: SIM_RES, plain, curlScale: cs, cascadeCurlScale: cs, simTime,
    });
    bindSymUniforms(p.u);
    rt.blit(targetDbl.write.fbo, size);
    targetDbl.swap();
  }

  let suppressedByMotion = false;
  const baseMethods = methods(rt, () => { span = 0; suppressedByMotion = false; sinceInk = 0; film.off(); });
  return {
    ...baseMethods,
    isSplatReady: splats.ready,
    rect: () => ({ originX, originY, span, invSpan: span > 0 ? 1 / span : 0 }),

    /**
     * Before a frame is drawn: the window's ink with the film in it (shownTex), where a film is shown. `layer`: the
     * engine's (fluid-turn-gl.js, layer()), or null where none is shown; `warm`: a film may come, so the program is
     * begun. Gives whether the picture was made.
     */
    showFilm(layer, simTime = 0, warm = false) {
      film.off();
      if (warm || layer) film.warm();
      if (!layer || !rt.isReady() || !st.active || !st.valid || !(span > 0)) return false;
      const { dye } = rt.getFbos(), size = rt.getDyeSize();
      if (!dye) return false;
      return film.show(dye.read, size[0], size[1], (u) => {
        gl.uniform1i(u.uLayer, rt.bindTex(layer.layer, 1));
        gl.uniform1i(u.uMask, rt.bindTex(layer.mark, 2));
        bindDyeDomainUniforms(u, layer.res);
        gl.uniform1f(u.uGain, layer.gain);
        gl.uniform1f(u.uFlip, layer.flip);
      });
    },
    /** The ink the window shows: its own, or the picture with the film in it where showFilm made one for this frame. */
    shownTex: () => film.tex(baseMethods.dyeTex()),

    applySplatBatch(queue, opts = null) {
      if (!rt.isReady() || !st.active || !st.valid || !Array.isArray(queue) || queue.length === 0) return false;
      const tiles = opts && opts.ink && !st.multiscale ? splats.tiles() : false;
      if (tiles === null) return false;
      if (tiles) {
        const laid = splats.lay(tiles, opts.ink, rt.getFbos().dye.read.fbo, DYE_RES, setInkWindow);
        if (laid) sinceInk = 0;
        return laid;
      }
      const passes = splats.passes();
      if (!passes) return false;
      const [splatVelP, splatDyeP] = passes;
      rt.setPassState();
      const { vel, dye } = rt.getFbos();
      let didAny = false;
      let count = 0;
      let hasPush = false;
      let laidDye = false;
      const flushChunk = () => {
        if (count <= 0) return;
        if (hasPush && st.multiscale) {
          gl.useProgram(splatVelP.prog);
          gl.uniform1i(splatVelP.u.uTarget, vel.read.attach(0));
          rt.setUniform2i(splatVelP.u.uSize, SIM_RES, SIM_RES);
          gl.uniform2f(splatVelP.u.uOrigin, originX, originY);
          gl.uniform1f(splatVelP.u.uSpan, span);
          bindSymUniforms(splatVelP.u);
          gl.uniform1i(splatVelP.u.uSplatCount, count);
          gl.uniform4fv(splatVelP.u.uSplatUVR, splatUvrBuf);
          gl.uniform2fv(splatVelP.u.uSplatVel, splatVelBuf);
          rt.blit(vel.write.fbo, SIM_RES);
          vel.swap();
        }
        if (!(opts && opts.velOnly)) {
          gl.useProgram(splatDyeP.prog);
          gl.uniform1i(splatDyeP.u.uTarget, dye.read.attach(0));
          rt.setUniform2i(splatDyeP.u.uSize, DYE_RES, DYE_RES);
          gl.uniform2f(splatDyeP.u.uOrigin, originX, originY);
          gl.uniform1f(splatDyeP.u.uSpan, span);
          bindSymUniforms(splatDyeP.u);
          gl.uniform1i(splatDyeP.u.uSplatCount, count);
          gl.uniform4fv(splatDyeP.u.uSplatUVR, splatUvrBuf);
          gl.uniform4fv(splatDyeP.u.uSplatColH, splatColHBuf);
          bindStreamInk(splatDyeP.u, 1);
          rt.blit(dye.write.fbo, DYE_RES);
          dye.swap();
          laidDye = true;
        }
        didAny = true;
        count = 0;
        hasPush = false;
      };

      for (let i = 0; i < queue.length; i++) {
        const pkt = queue[i];
        if (!pkt || pkt.kind !== 'E') continue;
        if (count >= 16) flushChunk();
        const uv = pkt.uv || [0.5, 0.5];
        const v = pkt.v || [0, 0];
        const col = pkt.color || [0.3, 0.85, 0.8];
        const r = pkt.radius || 0.14;
        const dr = pkt.dyeRadius || r;
        const push = !pkt.inkOnly;
        if (push) hasPush = true;
        const o4 = count * 4;
        const o2 = count * 2;
        splatUvrBuf[o4] = uv[0]; splatUvrBuf[o4 + 1] = uv[1];
        splatUvrBuf[o4 + 2] = r; splatUvrBuf[o4 + 3] = dr;
        splatVelBuf[o2] = push ? v[0] : 0; splatVelBuf[o2 + 1] = push ? v[1] : 0;
        splatColHBuf[o4] = col[0]; splatColHBuf[o4 + 1] = col[1]; splatColHBuf[o4 + 2] = col[2];
        splatColHBuf[o4 + 3] = encodeSplatGain(pkt, push);
        count++;
      }
      if (count > 0) flushChunk();
      if (laidDye) sinceInk = 0;
      return didAny;
    },

    syncWindow(domain, { camX, camY, wantSpan, zoom = 1, dt = 0, parentVelTex, parentDyeTex, parentDyeRes, simTime = 0, forceFadeOut = false, suppress = false }) {
      if (!domain || domain.kind !== 'E') { suppressedByMotion = false; baseMethods.invalidate(); return false; }
      if (!rt.pollReady()) { suppressedByMotion = false; st.active = false; st.blendAlpha = 0; st.targetBlend = 0; return false; }
      if (suppress && st.valid && st.domainKey === domain.key && st.active && !forceFadeOut) {
        suppressedByMotion = true;
        return true;
      }
      suppressedByMotion = false;
      const parentDyeDx = Math.max(Math.hypot(domain.e1[0], domain.e1[1]), Math.hypot(domain.e2[0], domain.e2[1])) / Math.max(64, parentDyeRes);
      const sameDomain = st.valid && st.domainKey === domain.key;
      const snapped = snapZoomWindow(camX, camY, wantSpan, SIM_RES, sameDomain ? span : 0);
      const gain = parentDyeDx / Math.max(1e-7, snapped.span / DYE_RES);
      const gate = evaluateSyncGate(st, {
        sameOrFamily: sameDomain,
        wantEnter: !forceFadeOut && gain >= 1.12,
        wantStay: !forceFadeOut && (gain >= 0.88 || (zoom > 1.05 && gain >= 0.82) || (st.stateAge < MIN_DWELL_S && gain >= 0.72)),
        strongOverride: !forceFadeOut && gain >= 1.45,
        sameDomainKey: st.domainKey === domain.key,
        dt, tau: BLEND_TAU, minDwellS: MIN_DWELL_S, targetThreshold: 0.001, fadeCutoff: 0.005, fadeCompareInclusive: false, clearValidOnFadeOut: false,
      });
      if (gate !== 'active') return gate === 'fading';

      const nextBlend = Math.max(0.25, Math.min(1, (gain - 0.96) / 0.64));
      const wasValid = st.valid, wasActive = sameDomain && st.active;
      const prevSpanVal = span, prevOriginX = originX, prevOriginY = originY;
      const octaveChanged = sameDomain && Math.abs(snapped.span - prevSpanVal) > 1e-7;
      const needReinit = !sameDomain || octaveChanged;
      const shiftSimX = needReinit ? 0 : Math.round((snapped.originX - originX) / snapped.simDx);
      const shiftSimY = needReinit ? 0 : Math.round((snapped.originY - originY) / snapped.simDx);
      const fullShift = needReinit || Math.abs(shiftSimX) >= SIM_RES || Math.abs(shiftSimY) >= SIM_RES;

      if (!sameDomain) { loadDomainSyms(domain); st.blendAlpha = 0; st.detailTimer = 0; st.stateAge = 0; }
      else { if (!wasActive || st.targetBlend <= 0.001) st.stateAge = 0; if (st.multiscale && octaveChanged) st.detailTimer = Math.min(st.detailTimer, DETAIL_TAU * 0.25); }
      st.targetBlend = nextBlend;
      advanceBlend(st, dt, BLEND_TAU, DETAIL_TAU, 0.001);

      st.domainKey = domain.key; originX = snapped.originX; originY = snapped.originY; span = snapped.span; st.active = true;
      if (!sameDomain) st.pendingTransition = { kind: 'init', prevSpan: wasValid ? prevSpanVal : 0, newSpan: span, abrupt: false };
      else if (octaveChanged) st.pendingTransition = { kind: 'octave', prevSpan: prevSpanVal, newSpan: span, abrupt: false };

      const prevChild = octaveChanged ? { originX: prevOriginX, originY: prevOriginY, span: prevSpanVal } : null;
      if (fullShift || shiftSimX !== 0 || shiftSimY !== 0) {
        const { vel, dye } = rt.getFbos();
        finishZoomReproject(
          rt, st, SIM_RES, false, fullShift,
          () => runShiftInit(vel, parentVelTex, SIM_RES, shiftSimX, shiftSimY, fullShift, true, parentDyeRes, simTime, prevChild, octaveChanged),
          () => runShiftInit(dye, parentDyeTex, DYE_RES, shiftSimX * DYE_PER_SIM, shiftSimY * DYE_PER_SIM, fullShift, false, parentDyeRes, simTime, prevChild, octaveChanged),
        );
      }
      st.valid = true;
      return true;
    },

    step({
      dt = 1 / 60, simTime = 0, velFade = 0.985, dyeFade = 0.9975, curlStrength = 28.0,
      viscosity = undefined, parentVelTex, parentDyeTex, parentDyeRes = 1024,
      dyeAdvect = 'maccormack', pressureIters = undefined,
    }) {
      if (!rt.isReady() || !st.active || !st.valid || !(span > 0) || suppressedByMotion) return false;
      const ps = prepareZoomStep(st, {
        dt, clampDt: false, velFade, dyeFade, curlStrength, viscosity,
        simRes: SIM_RES, blendTau: BLEND_TAU, detailTau: DETAIL_TAU, targetThreshold: 0.001,
        maxPressureIters: PRESSURE_ITERS, pressureIters, fadeAlphaCut: 0.005, fadeInclusive: false,
      });
      if (!ps) { st.blendAlpha = 0; st.active = false; return false; }
      gl.bindVertexArray(rt.vao);
      const { iters, vt, velDissip, dyeDissip } = ps;
      const invSpan = 1 / span;
      const lockFrac = lockFactorNow(st.detailTimer, DETAIL_TAU);
      const anchorRate = anchorRateNow();
      const parentCrisp = parentCrispNow();
      const { vel } = rt.getFbos();

      sinceInk += dt;
      runZoomPdeStep({
        gl, rt, progs, simRes: SIM_RES, dyeRes: DYE_RES, iters, dt, velDissip, dyeDissip,
        curlScale: smoothCurlScale(st.blendAlpha), vt,
        velLock: Math.min(0.85, (3.4 + 14.0 * lockFrac) * dt),
        dyeLock: Math.min(0.78, (anchorRate + 12.0 * lockFrac) * dt),
        anchorRate, seepRate: st.seepRate, seepCap: st.seepCap, simTime, dyeAdvect, multiscale: st.multiscale, useOneScaleVel: true,
        onOneScaleVel: () => runShiftInit(vel, parentVelTex, SIM_RES, 0, 0, true, true, parentDyeRes, simTime, null, true),
        bindExtent: () => {},
        bindAdvectVelExtent: (u) => { gl.uniform1f(u.uInvSpan, invSpan); },
        bindVorticityExtra: (u) => {
          gl.uniform1i(u.uParentVel, parentVelTex.attach(3));
          gl.uniform2f(u.uOrigin, originX, originY);
          gl.uniform1f(u.uSpan, span);
          bindSymUniforms(u);
        },
        bindPressureSize: (u, sz) => { rt.setUniform2i(u.uSize, sz, sz); },
        bindDyeAdvectExtra: (u, anchored) => {
          gl.uniform1i(u.uParentDye, parentDyeTex.attach(2));
          bindDyeDomainUniforms(u, parentDyeRes);
          if (anchored) setUniform1fIf(gl, u.uParentCrisp, parentCrisp);
        },
        bindDyeMacCormackExtra: (u) => {
          gl.uniform1i(u.uParentDye, parentDyeTex.attach(3));
          rt.setUniform2i(u.uSize, DYE_RES, DYE_RES);
          bindDyeDomainUniforms(u, parentDyeRes);
          setUniform1fIf(gl, u.uParentCrisp, parentCrisp);
        },
      });
      return true;
    },

    dispose() {
      film.dispose();
      rt.dispose([...splats.take(), film.take()].filter(Boolean));
      baseMethods.invalidate();
    },
  };
}
