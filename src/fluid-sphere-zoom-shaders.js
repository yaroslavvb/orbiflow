// fluid-sphere-zoom-shaders.js — The shaders of the ball's zoom window (fluid-sphere-zoom-gl.js): its chart, the stereographic
// one about the middle of the view; the table by which a place comes home to the base cell; and with these the pass that fills
// the window anew from the ball's cubes, the passes of its step (fluid-zoom-shaders.js builds them), its splats, and the pass
// that lays the window over the ball's picture.

import { QUAD_VS } from './gl-utils.js';
import { GLSL_HDR, clampVelGLSL, buildCatmull5TapGLSL, CLAMP_TAPS_GLSL, WINDOW_FILM_GLSL, ownInkGLSL } from './fluid-shaders-common.js';
import { TURN_BLOWN_S_GLSL } from './fluid-turn-shaders.js';
import { SHADE_FLUID_GLSL, fineEddiesGLSL, sampleWindowInkGLSL } from './fluid-shaders-shade.js';
import { PEIRCE_GLSL, SHEET_GLSL } from './sphere-chart.js';
import { sphereChartScreenGLSL } from './fluid-sphere-display-shaders.js';
import { CUBE_FACE_DIR_GLSL, DOMINANT_CUBE_FACE_UV_GLSL } from './fluid-sphere-cube.js';
import { ZOOM_SPLAT_INK_GLSL } from './stream-ink.js';
import {
  ZOOM_NOISE_GLSL, buildSampleCrispGLSL, buildZoomCurlDiffGLSL, buildZoomVelBoxGLSL, buildZoomCoreShaders,
  buildZoomSplatPktLoopGLSL, buildDyeAnchorBlock,
} from './fluid-zoom-shaders.js';

export const MAX_SPHERE_ZOOM_GROUP = 512;      // (as many as the whole sphere's own solver takes)

// The ball laid out on a square, as an octahedron unfolds: a direction's place on it, and back.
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

// The window's chart, the stereographic one: a place of it and the ball, its two directions, how long its unit is there, and a
// flow as another view sees it (pullBackSphereVel).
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
const SAMPLE_SOFT_S_GLSL = buildSampleCrispGLSL({ fnName: 'sampleDyeSoftS' });

// For each place of the sphere, the element that brings it home to the base cell: where that is (xy), which element it is
// (its number + 1, with the sign of its determinant) and how far the place is from the next cell.
export const SPHERE_ZOOM_BAKE_FOLD_FS = GLSL_HDR + `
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

// The ball's ink read sharp from its cube, `res` texels to a face; at the cube's edges, where the sharp reading would need
// texels of two faces, as the card reads it.
const SAMPLE_CUBE_CRISP_S_GLSL = CUBE_FACE_DIR_GLSL + DOMINANT_CUBE_FACE_UV_GLSL + `vec4 sampleCubeCrispInit(vec3 pWorld, float uParentCrisp, float res) {
  vec4 hwLin = clamp(textureLod(uParentDye, pWorld, 0.0), vec4(0.0), vec4(1.0));
  if (res <= 1.0) return hwLin;
  int face; vec2 uv;
  dominantCubeFaceUv(pWorld, face, uv);
  float faceEdge = 1.0 - max(abs(uv.x * 2.0 - 1.0), abs(uv.y * 2.0 - 1.0));
  float edgeClean = smoothstep(0.0, 3.5 / max(1.0, res), faceEdge);
  if (edgeClean <= 0.001) return hwLin;
` + buildCatmull5TapGLSL({
  uvExpr: 'uv',
  resExpr: 'res',
  sample: (c) => `textureLod(uParentDye, cubeFaceDir(face, ${c}), 0.0)`,
  sharpExpr: 'edgeClean * uParentCrisp',
}) + `
  return mix(hwLin, clamp(resCol, vec4(0.0), vec4(1.0)), edgeClean);
}
`;

// The noise of the fine eddies, the same in every copy of the base cell.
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

// The window filled anew: from its own picture where it had the place, and elsewhere from the ball's cubes; its flow with fine
// eddies of its own.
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

// The window's ink read sharp, and held to the four texels about the place.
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
  prepCoords: CLAMP_TAPS_GLSL,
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
  dyeUniforms: 'uniform int uHasParentDye;\nuniform mat3 uBNow;\nuniform float uDyeLock;\nuniform float uAnchorRate;\n',
  anchorIf: 'uHasParentDye != 0',
  anchorBody: (smoothTex) => buildDyeAnchorBlock({
    guardAndSample: '    vec3 pWorld = normalize(uBNow * stereoToS2(uvToW(uv, uHalfR)));\n    vec4 parentCol = clamp(textureLod(uParentDye, pWorld, 0.0), vec4(0.0), vec4(1.0));',
    smoothTex, blurRadius: 'max(10.0 * uTexelSize, vec2(min(0.085, 0.0028 / max(0.02, uHalfR))))', edgeWidth: '0.025', edgeMix: '0.25',
  }),
});
// (the ball's window reads the ink it carries sharp, and held to the four texels about the place)
const SPHERE_ZOOM_ADVECT_DYE_FS = _SPHERE_ZOOM_ADVECT_DYE_BASE_FS
  .replace('out vec4 o;\n', 'out vec4 o;\n' + SAMPLE_ZOOM_ADVECT_CLAMPED_GLSL)
  .replace('texture(uDye, uvOut)', 'sampleZoomDyeClamped(uDye, uvOut, uTexelSize)');

// The window laid over the ball's picture: the point of the ball under a pixel, where it lies in the window, and the light on its ink.
export const SPHERE_ZOOM_COMPOSITE_FS = GLSL_HDR + `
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
` + PEIRCE_GLSL + SHEET_GLSL + SHADE_FLUID_GLSL + sampleWindowInkGLSL(
  'sampleSphereChildCrisp', 'float mag, float ppt, float simTime',
  'res > 512.5 ? mix(0.18, 0.42, smoothstep(0.75, 2.2, ppt)) : mix(0.0, 0.28, smoothstep(1.2, 2.5, ppt))', fineEddiesGLSL('res'),
) + `void main() {
  if (uBlendWeight <= 0.002 || uHalfR <= 0.0) discard;
  vec2 pos = vec2(gl_FragCoord.x * uInvPxScale.x, uSize.y - gl_FragCoord.y * uInvPxScale.y);
  float rimCov = 1.0;
  float rimSoft = 1.0;
  float globeShade = 1.0;
  float specMask = 1.0;
  vec3 pScreen;
` + sphereChartScreenGLSL(`
    vec2 baseZ = vec2((pos.x - uCenter.x) / uSphereScale, -(pos.y - uCenter.y) / uSphereScale);
    pScreen = uSphereChart >= 5 ? sheetToS2(uSphereChart, baseZ - uPeircePan) : peirceToS2(baseZ - uPeircePan);`) + `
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

/** The passes the three windows have alike, in the order zoomPasses (fluid-zoom-step.js) takes them. */
export const SPHERE_ZOOM_PASSES = [
  SPHERE_ZOOM_SHIFT_INIT_FS, SPHERE_ZOOM_CURL_FS, SPHERE_ZOOM_VORTICITY_CASCADE_FS, SPHERE_ZOOM_DIV_FS,
  SPHERE_ZOOM_PRESSURE_FS, SPHERE_ZOOM_GRAD_SUB_FS, SPHERE_ZOOM_ADVECT_VEL_FS, SPHERE_ZOOM_ADVECT_DYE_FS,
  SPHERE_ZOOM_MACCORMACK_DYE_FS,
];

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

// "Time + Color" with a time reversal (fluid-turn-gl.js): the window shows the film's two inks, mixed as the ball shows them (WINDOW_FILM_GLSL). Their layers
// are pictures of the ball's page (TURN_PAGE_GLSL), read where the window's place, brought home, stands on them.
// (uWinHalf is half the window, uHalf half the page.)
export const SPHERE_ZOOM_TURN_SHOW_FS = GLSL_HDR + `
uniform sampler2D uInk;
uniform ivec2 uSize;
uniform float uWinHalf;
uniform mat3 uBNow;
out vec4 o;
` + OCT_ENCODE_DECODE_GLSL + SPHERE_COMMON_GLSL + SPHERE_HOME_GLSL + TURN_BLOWN_S_GLSL + WINDOW_FILM_GLSL + `
void main() {
  vec3 r0, r1, r2, home = sphereHome(normalize(uBNow * stereoToS2(uvToW(gl_FragCoord.xy / vec2(uSize), uWinHalf))), r0, r1, r2);
  vec2 uv = pageUv(pageAt(home));
  o = withFilm(${ownInkGLSL('textureLod(uInk, gl_FragCoord.xy / vec2(uSize), 0.0)')}, blownAt(home, uv), uv);
}`;

// The pushes of a chunk of splats, laid at home and carried back to where the texel is.
export const SPHERE_ZOOM_SPLAT_VEL_FS = GLSL_HDR + `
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

// The ink of a chunk of splats. uInkFlow, uInkWay: the window's flow, and for how long it has carried the ink since the lay before (seconds), which only a nozzle narrower than the full size asks (NARROW_INK_GLSL). The way of the fluid at a texel,
// half of it to either side, comes home with the place, and so does its bend: how much of it turns from its one end to the other.
// spotPast: how much of a narrow nozzle's spot that fluid gets (spotOnWay), and the spot's level where it comes nearest (zNarrowInk); d: the line from the nozzle to the texel. The way is taken for the straight one that touches it there, for in a
// window the one through its middle left a tooth to a step along a stream's sides (zStreamBent of stream-ink.js has the same of the way back).
export const SPHERE_ZOOM_SPLAT_DYE_FS = GLSL_HDR + `
uniform sampler2D uTarget;
uniform sampler2D uInkFlow;
uniform float uInkWay;
uniform int uRes;
uniform float uHalfR;
uniform mat3 uBNow;
uniform int uCopyCount;
uniform int uPktCount;
uniform vec4 uSplatPR[24];
uniform vec4 uPktColor[8];
uniform vec3 uPktRange[8];
uniform vec3 uSplatLong[24];             // (by what each copy of a narrow nozzle is longer than wide: asRound)
out vec4 o;
` + OCT_ENCODE_DECODE_GLSL + SPHERE_COMMON_GLSL + SPHERE_HOME_GLSL + ZOOM_SPLAT_INK_GLSL + `
vec2 spotPast(vec3 d, vec3 way, vec3 bend, vec3 l, float inv) {
  d -= dot(d, l) * l; way -= dot(way, l) * l; bend -= dot(bend, l) * l;
  float t = clamp(-dot(d, way) / max(dot(way, way), 1e-16), -0.5, 0.5);
  vec3 on = way + t * bend;
  t = clamp(t - dot(d + t * way + 0.5 * t * t * bend, on) / max(dot(on, on), 1e-16), -0.5, 0.5);
  on = way + t * bend; d -= 0.5 * t * t * bend;
  vec3 at = d + t * on;
  return vec2(spotOnWay(dot(d, d), dot(d, on), dot(on, on), inv), exp(-min(40.0, dot(at, at) * inv)));
}
void main() {
  ivec2 ij = ivec2(gl_FragCoord.xy);
  vec2 uv = (vec2(ij) + 0.5) / float(uRes), w = uvToW(uv, uHalfR);
  vec3 r0, r1, r2, home = sphereHome(normalize(uBNow * stereoToS2(w)), r0, r1, r2);
  vec4 cur = texelFetch(uTarget, ij, 0);
  float minR = 0.85 * (2.0 * uHalfR / float(uRes)) * lamSW(w);
  vec3 way = vec3(0.0), bend = vec3(0.0); float wayLong = 0.0;
  if (uInkWay > 0.0) {
    vec3 e1 = normalize(uBNow * sE1Vec(w)), e2 = normalize(uBNow * sE2Vec(w));
    e1 = vec3(dot(r0, e1), dot(r1, e1), dot(r2, e1)); e2 = vec3(dot(r0, e2), dot(r1, e2), dot(r2, e2));
    vec2 v = uInkWay * textureLod(uInkFlow, uv, 0.0).xy, to = 0.25 * v / (uHalfR * lamSW(w));
    vec2 turn = uInkWay * (textureLod(uInkFlow, uv + to, 0.0).xy - textureLod(uInkFlow, uv - to, 0.0).xy);
    way = v.x * e1 + v.y * e2; bend = turn.x * e1 + turn.y * e2;
    wayLong = 0.5 * length(way) + 0.4 * length(bend);
  }
` + buildZoomSplatPktLoopGLSL({
  maxPkt: 8,
  maxCopy: 24,
  copies: 'uSplatPR',
  argExpr: 'dot(home - uSplatPR[i].xyz, home - uSplatPR[i].xyz) / r2',
  // (most copies are too far away for any place of the way: asked for all of them the ink of a ball drawn near took the card twice as long)
  narrow: 'vec3 off = home - uSplatPR[i].xyz; float far = 3.75 * radius / (1.0 - dot(uSplatLong[i], uSplatLong[i])) + wayLong; if (dot(off, off) < far * far) { vec2 spot = spotPast(off, way, bend, uSplatLong[i], 1.0 / r2); wSum += spot.x; near += spot.y; }',
  boostScale: '0.35',
  boostCap: '0.14',
}) + `
  o = cur;
}`;

export const SPHERE_ZOOM_SPLAT_SHADERS = Object.freeze({
  SPHERE_ZOOM_SPLAT_VEL_FS,
  SPHERE_ZOOM_SPLAT_DYE_FS,
});
