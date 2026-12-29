// fluid-sphere-display-shaders.js — The ball's picture: the point of the ball under a pixel in each of its charts, the light on its
// ink, the picture at rest and as an average over a step (DISPLAY_FS), and the shutter of a turning ball in two passes
// (TENT_PASS1_FS, TENT_PASS2_FS).

import { PEIRCE_GLSL, PEIRCE_LUT_GLSL, SHEET_AT_GLSL } from './sphere-chart.js';
import { SRGB_GLSL, GLOBE_SHADE_GLSL } from './gl-utils.js';
import {
  GLSL_HDR, TAP_PHASE_GLSL, SOFT_LIGHT_GLSL, buildCatmull5TapGLSL, fluidGroundGLSL, inkBaseGLSL, inkOverGLSL, DISC_RIM_GLSL,
  DISC_MESH_GLSL,
} from './fluid-shaders-common.js';
import { CUBE_FACE_DIR_GLSL, DOMINANT_CUBE_FACE_UV_GLSL } from './fluid-sphere-cube.js';

// The whole screen, or a disc's mesh where the chart is one.
export const SPHERE_DISPLAY_VS = GLSL_HDR + `
uniform int uMeshMode;
uniform vec2 uCenter;
uniform vec2 uSize;
uniform float uMeshR;
void main() {
  if (uMeshMode == 0) {
    float x = float((gl_VertexID & 1) << 2) - 1.0;
    float y = float((gl_VertexID & 2) << 1) - 1.0;
    gl_Position = vec4(x, y, 0.0, 1.0);
    return;
  }${DISC_MESH_GLSL}
}`;

// The ink's colour is not a straight function of the dye: averaging the dye along a step and colouring the average
// gives about the average of the stored values, which is darker than the light the eye would have gathered (a bright
// jet at Play x16 on the globe kept 83 % of its light, by the exposure fit of Sat 12 Dec 2026). So a moving frame
// colours each moment (sphereInkBase), averages those in linear light, and lays the shine over the result
// (shadeSphereInkOver), which a still frame does in one call (shadeSphereInk).
// (the pair is written once, fluid-shaders-common.js inkBaseGLSL and inkOverGLSL; the sphere's shine has no dye-only
//  switch)
const SPHERE_SHADE_GLSL = SRGB_GLSL + '\n' + inkBaseGLSL('sphereInkBase') + `// One moment's light: its colour as a still frame would show it (the dye and the colour held to 0..1, as the screen
// holds them: a lit ink reaches 1.18 and the globe's bright side 1.02 before that), in linear light.
vec3 sphereInkLight(vec4 dye, vec3 groundShaded) {
  return srgbToLin(clamp(sphereInkBase(clamp(dye, vec4(0.0), vec4(1.0)), groundShaded), vec3(0.0), vec3(1.0)));
}
` + inkOverGLSL('shadeSphereInkOver', false) + `vec4 shadeSphereInk(vec4 dye, vec3 ground, float globeShade, float specMask, float rimSoft, float rimCov) {
  return shadeSphereInkOver(dye, sphereInkBase(dye, ground * globeShade), ground, globeShade, specMask, rimSoft, rimCov);
}`;

// The globe, the projective disc and Lambert's disc begin alike: the rim's coverage, its soft edge and the specular
// mask, and the point of the disc under the pixel, held inside the rim. Each then lifts that point to the sphere.
const SPHERE_DISC_RIM_GLSL = DISC_RIM_GLSL + `
    vec2 uvDisk = vec2((pos.x - uCenter.x) / uRpx, -(pos.y - uCenter.y) / uRpx);
    float r2 = dot(uvDisk, uvDisk);
    if (r2 >= 1.0) { uvDisk *= inversesqrt(r2) * 0.9999; r2 = dot(uvDisk, uvDisk); }`;

const SPHERE_GLOBE_SETUP_GLSL = SPHERE_DISC_RIM_GLSL + `
    pScreen = vec3(uvDisk, sqrt(max(0.0, 1.0 - r2)));
    globeShade = ${GLOBE_SHADE_GLSL};`;

const SPHERE_STEREO_PROJ_GLSL = `
    vec2 uv = vec2((pos.x - uCenter.x) / uSphereScale, -(pos.y - uCenter.y) / uSphereScale);
    float r2 = dot(uv, uv);
    pScreen = vec3(2.0 * uv, 1.0 - r2) / (1.0 + r2);`;

export const SPHERE_PEIRCE_PROJ_GLSL = `
    vec2 baseZ = vec2((pos.x - uCenter.x) / uSphereScale, -(pos.y - uCenter.y) / uSphereScale);
    pScreen = sheetAt(uSphereChart, baseZ - uPeircePan, uPeirceLut, uUsePeirceLut);`;

const SPHERE_PROJDISC_SETUP_GLSL = SPHERE_DISC_RIM_GLSL + `
    pScreen = vec3(2.0 * uvDisk, 1.0 - r2) / (1.0 + r2);
    globeShade = 1.0;`;

const SPHERE_LAMBERT_SETUP_GLSL = SPHERE_DISC_RIM_GLSL + `
    pScreen = vec3(2.0 * sqrt(max(0.0, 1.0 - r2)) * uvDisk, 1.0 - 2.0 * r2);
    globeShade = 1.0;`;

// the ground of the page, unshaded
const SPHERE_GROUND_GLSL = fluidGroundGLSL();
const SPHERE_TENT_SCREEN_SETUP_GLSL = `  vec2 pos = vec2(gl_FragCoord.x * uInvPxScale.x, uSize.y - gl_FragCoord.y * uInvPxScale.y);
  vec3 ground = ` + SPHERE_GROUND_GLSL + `;
  float rimCov = 1.0, rimSoft = 1.0, specMask = 1.0, globeShade = 1.0;`;

/**
 * The point of the sphere under the pixel, chart by chart: 0 the globe, 1 stereographic, 3 the projective disc,
 * 4 Lambert's disc, and `peirce`, where it is given, for the rest (Peirce's chart). The GLSL of an `if` chain; it sets
 * pScreen and, on the three discs, rimCov, rimSoft, specMask and globeShade. The sphere child's composite
 * (fluid-sphere-zoom-shaders.js) builds its own with its exact Peirce branch.
 */
export function sphereChartScreenGLSL(peirce = '') {
  return `  if (uSphereChart == 0) {
` + SPHERE_GLOBE_SETUP_GLSL + `
  } else if (uSphereChart == 1) {
` + SPHERE_STEREO_PROJ_GLSL + `
  } else if (uSphereChart == 3) {
` + SPHERE_PROJDISC_SETUP_GLSL + `
  } else if (uSphereChart == 4) {
` + SPHERE_LAMBERT_SETUP_GLSL + (peirce ? `
  } else {
` + peirce : '') + `
  }`;
}

const SPHERE_CHART_SCREEN_GLSL = sphereChartScreenGLSL(SPHERE_PEIRCE_PROJ_GLSL);

const SPHERE_DISPLAY_BASE_UNIFORMS = `uniform samplerCube uDyeCube;
uniform int uSphereChart;
uniform float uSphereScale;
uniform vec2 uCenter;
uniform float uRpx;
uniform float uDpr;
uniform vec2 uSize;
uniform vec2 uInvPxScale;
uniform mat3 uPicToDom;
uniform float uDark;
uniform float uOverlay;
uniform int uTaps;
uniform float uLinearLight;   // 1.0: a moving frame's moments are averaged in linear light (0.0: the dye is, as it was)
`;

// The moments of a step, each added to `dye`, and to `light` where they are averaged as light (lit): by the turn from one to the
// next …
const MOMENTS_BY_TURN_GLSL = `      vec3 q = uStartRot * pScreen;
      vec3 groundS = ground * globeShade;
      for (int j = 0; j < 8; j++) {
        if (j >= taps) break;
        vec4 d = textureLod(uDyeCube, q, 0.0);
        dye += d;
        if (lit) light += sphereInkLight(d, groundS);
        q = uStepRot * q;
      }
      dye /= float(taps);
      light /= float(taps);`;

// … through a zoom, each at its own size of the ball, whose edge goes along: a moment in which the pixel stood beside the ball counts, and has no ink. (Until Mon 28 Dec 2026 such moments were left out, and the ball was cut where its edge stands now: in the
// strip that this had crossed since the picture before, 13 to 17 px at 2.8 % a picture, the light was as far off as in a picture with no shutter, 5 % of white: QUEUE.md, item 17) …
const MOMENTS_BY_ZOOM_GLSL = `      vec2 uvBase = vec2((pos.x - uCenter.x) / uSphereScale, -(pos.y - uCenter.y) / uSphereScale);
      float wSum = 0.0, wAll = 0.0, soft = 0.0, invT = 1.0 / float(taps);
      vec3 groundS = ground * globeShade;
      for (int j = 0; j < 64; j++) {
        if (j >= taps) break;
        float u = (float(j) + ph) * invT, f = u * tentT, wJ = softLight(u);
        vec2 uvT = mix(uZoomAbout, uvBase, exp(uZoomLogDelta * f));
        float r2T = dot(uvT, uvT);
        wAll += wJ;
        if (uSphereChart != 1) {
          float past = (sqrt(r2T) - 1.0) * uSphereScale;
          wJ *= clamp(0.5 - past * uDpr, 0.0, 1.0);
          if (wJ <= 0.0) continue;
          soft += wJ * smoothstep(0.0, 2.0, -past * uDpr);
          if (r2T >= 1.0) { uvT *= inversesqrt(r2T) * 0.9999; r2T = dot(uvT, uvT); }
        }
        vec3 pT = uSphereChart == 0 ? vec3(uvT, sqrt(max(0.0, 1.0 - r2T))) : uSphereChart == 4 ? vec3(2.0 * sqrt(max(0.0, 1.0 - r2T)) * uvT, 1.0 - 2.0 * r2T) : vec3(2.0 * uvT, 1.0 - r2T) / (1.0 + r2T);
        vec3 w0 = normalize(uPicToDom * pT);
        vec3 w1 = normalize(uPicToDomPrev * pT);
        float cT = clamp(dot(w0, w1), -1.0, 1.0);
        vec3 dT = w1 - cT * w0;
        float sT = length(dT);
        vec3 dir = sT > 1e-5 ? normalize(cos(atan(sT, cT) * f) * w0 + sin(atan(sT, cT) * f) * (dT / sT)) : w0;
        vec4 d = textureLod(uDyeCube, dir, 0.0);
        dye += wJ * d;
        if (lit) light += wJ * sphereInkLight(d, groundS);
        wSum += wJ;
      }
      if (uSphereChart != 1) { rimCov = wSum / max(1e-5, wAll); rimSoft = soft / max(1e-5, wSum); }
      if (rimCov <= 0.002) discard;
      dye /= max(1e-5, wSum);
      light /= max(1e-5, wSum);`;

// … along the great circle that a pixel's place went by …
const MOMENTS_BY_ARC_GLSL = `      vec3 pBefore = normalize(uPicToDomPrev * pScreen);
      float cTh = clamp(dot(pWorld, pBefore), -1.0, 1.0);
      vec3 dVec = pBefore - cTh * pWorld;
      float sTh = length(dVec), th = atan(sTh, cTh), wSum = 0.0, invT = 1.0 / float(taps);
      vec3 tanDir = sTh > 1e-5 ? (dVec / sTh) : vec3(0.0);
      vec3 groundS = ground * globeShade;
      // (the average along the step: u from 0, this frame's view, to 1, the view before, or the far end of the soft
      //  end beyond it; one moment in each of the taps' equal parts, placed in its part by the pixel's own phase. It
      //  was a tent over [-0.5, 1.5].)
      for (int j = 0; j < 64; j++) {
        if (j >= taps) break;
        float u = (float(j) + ph) * invT, wJ = softLight(u);
        float ang = th * (u * tentT);
        vec3 dir = sTh > 1e-5 ? normalize(cos(ang) * pWorld + sin(ang) * tanDir) : pWorld;
        vec4 d = textureLod(uDyeCube, dir, 0.0);
        dye += wJ * d;
        if (lit) light += wJ * sphereInkLight(d, groundS);
        wSum += wJ;
      }
      dye /= max(1e-5, wSum);
      light /= max(1e-5, wSum);`;

// … and in Peirce's square, which slides besides.
const MOMENTS_IN_PEIRCE_GLSL = `      float wSum = 0.0, invT = 1.0 / float(taps);
      float gainDen = abs(uZoomLogDelta) > 1e-4 ? (exp(uZoomLogDelta) - 1.0) : 0.0;
      for (int j = 0; j < 64; j++) {
        if (j >= taps) break;
        float u = (float(j) + ph) * invT, wJ = softLight(u), f = u * tentT;
        float gain = uZoomLogDelta != 0.0 ? exp(uZoomLogDelta * f) : 1.0;
        float panF = gainDen != 0.0 ? (gain - 1.0) / gainDen : f;
        vec3 pSc = sheetAt(uSphereChart, baseZ * gain - mix(uPeircePan, uPeircePanPrev, panF), uPeirceLut, uUsePeirceLut);
        vec4 d = textureLod(uDyeCube, normalize(mix(uPicToDom * pSc, uPicToDomPrev * pSc, f)), 0.0);
        dye += wJ * d;
        if (lit) light += wJ * sphereInkLight(d, ground);
        wSum += wJ;
      }
      dye /= max(1e-5, wSum);
      light /= max(1e-5, wSum);`;

// The ball's picture, at rest or as the mean of a step's moments: along the great circle a pixel's place went by, through a
// zoom, or (uDirect) by the turn from one moment to the next.
export const DISPLAY_FS = GLSL_HDR + SPHERE_DISPLAY_BASE_UNIFORMS + `
uniform sampler2D uPeirceLut;
uniform int uUsePeirceLut;
uniform vec2 uPeircePan;
uniform vec2 uPeircePanPrev;
uniform mat3 uPicToDomPrev;
uniform int uDirect;
uniform mat3 uStartRot;
uniform mat3 uStepRot;
uniform float uOpen;
uniform float uZoomLogDelta;
uniform vec2 uZoomAbout;      // the place that the zoom left where it was, in the ball's unit from its middle, up is up
uniform float uTurn;
uniform float uDyeFaceRes;
uniform int uFilter;
uniform float uNoJit;
uniform mat3 uWinInv;
uniform float uWinHalf;       // half the side of the window of finer ink that is laid over this picture next, at its full weight; or 0
out vec4 o;
${PEIRCE_GLSL}
${PEIRCE_LUT_GLSL}
${SHEET_AT_GLSL}
/** Whether that window hides the place wholly. (Its border is the outer 0.089 of its side, SPHERE_ZOOM_COMPOSITE_FS; the outer 0.1 is painted here still) */
bool underWindow(vec3 pWorld) {
  vec3 q = uWinInv * pWorld;
  return uWinHalf > 0.0 && q.z > -0.5 && max(abs(q.x), abs(q.y)) < 0.8 * uWinHalf * (1.0 + q.z);
}
${TAP_PHASE_GLSL}
${SOFT_LIGHT_GLSL}
${CUBE_FACE_DIR_GLSL}
${DOMINANT_CUBE_FACE_UV_GLSL}
vec4 sampleCubeCrisp(vec3 pWorld, float ppt) {
  vec4 hwLin = clamp(textureLod(uDyeCube, pWorld, 0.0), vec4(0.0), vec4(1.0));
  if (uFilter != 0 || uDyeFaceRes <= 1.0) return hwLin;
  int face; vec2 uv;
  dominantCubeFaceUv(pWorld, face, uv);
  float res = uDyeFaceRes;
  float faceEdge = 1.0 - max(abs(uv.x * 2.0 - 1.0), abs(uv.y * 2.0 - 1.0));
  float edgeClean = smoothstep(0.0, 3.5 / max(1.0, res), faceEdge);
` + buildCatmull5TapGLSL({
  uvExpr: 'uv',
  resExpr: 'res',
  sample: (c) => `textureLod(uDyeCube, cubeFaceDir(face, ${c}), 0.0)`,
  sharpExpr: 'edgeClean * mix(0.24, 0.50, smoothstep(0.75, 2.2, ppt))',
}) + `
  return mix(hwLin, clamp(resCol, vec4(0.0), vec4(1.0)), edgeClean);
}
float spherePpt(vec3 pWorld) {
  vec3 ap = abs(pWorld);
  float angTexel = (2.0 / max(1.0, uDyeFaceRes)) * max(ap.x, max(ap.y, ap.z));
  float fw = length(fwidth(pWorld));
  if (fw > 0.25) return 1.0;
  return angTexel / max(1e-5, fw * 0.70710678);
}
${SPHERE_SHADE_GLSL}
void main() {
${SPHERE_TENT_SCREEN_SETUP_GLSL}
  int taps = uOpen > 0.0 ? min(uTaps, 64) : 0;
  float ph = taps > 1 ? (uNoJit > 0.5 ? 0.5 : tapPhase()) : 0.0;
  float tentT = (uOpen > 1.25 ? 0.5 * uOpen : uOpen) * (1.0 + uSoft);
  vec4 dye = vec4(0.0);
  vec3 light = vec3(0.0);
  bool lit = taps > 1 && uLinearLight > 0.5, zooms = taps > 1 && uDirect == 0 && uZoomLogDelta != 0.0;
  if (!onSheet(uSphereChart)) {
    vec3 pScreen = vec3(0.0, 0.0, 1.0);
` + sphereChartScreenGLSL().replaceAll('if (rimCov <= 0.002) discard;', 'if (rimCov <= 0.002 && !zooms) discard;') + `
    vec3 pWorld = normalize(uPicToDom * pScreen);
    if (uDirect != 0) {
${MOMENTS_BY_TURN_GLSL}
    } else if (zooms) {
${MOMENTS_BY_ZOOM_GLSL}
    } else if (taps > 1) {
${MOMENTS_BY_ARC_GLSL}
    } else {
      float ppt = spherePpt(pWorld);
      if (rimCov >= 1.0 && underWindow(pWorld)) { o = vec4(0.0, 0.0, 0.0, 1.0); return; }
      dye = sampleCubeCrisp(pWorld, ppt);
    }
  } else {
    vec2 baseZ = vec2((pos.x - uCenter.x) / uSphereScale, -(pos.y - uCenter.y) / uSphereScale);
    if (taps > 1) {
${MOMENTS_IN_PEIRCE_GLSL}
    } else {
      vec3 pWorld = normalize(uPicToDom * sheetAt(uSphereChart, baseZ - uPeircePan, uPeirceLut, uUsePeirceLut));
      float ppt = spherePpt(pWorld);
      if (underWindow(pWorld)) { o = vec4(0.0, 0.0, 0.0, 1.0); return; }
      dye = sampleCubeCrisp(pWorld, ppt);
    }
  }
  dye = clamp(dye, vec4(0.0), vec4(1.0));
  // (a moving frame: each moment's colour, averaged in linear light, and the shine of the averaged dye over it)
  vec3 base = lit ? linToSrgb(light) : sphereInkBase(dye, ground * globeShade);
  o = shadeSphereInkOver(dye, base, ground, globeShade, specMask, rimSoft, rimCov);
}`;

// The moving sphere's shutter, in two passes (fluid-sphere-gl.js, render): the second lays n2 moments evenly over the
// step, looking back from this frame's view to the one before; the first fills one such part of the step with n1,
// into a stereographic sheet of the screen's sphere. Together n1 * n2 moments at equal distances over the step, and
// over its soft end beyond it where a frame is fast (exposure.js): then uShaped is on and the second pass weighs its
// moments by the exposure's shape (uTapW, of mean 1).
// With uLinearLight the sheet holds light and not ink: each of the n1 * n2 moments is coloured, over the plain ground,
// where it is read from the sphere, and from there on only light is added up; the globe's shading of the ground and the
// shine come last, once a pixel. Until Sun 13 Dec 2026 the sheet held ink and the second pass coloured each of its
// moments at every pixel of the screen: that averaged the light of n2 parts of the step and not of the moments in them,
// and cost a phone too much to have at all, so that there a globe turned at 50 px a frame lost 11 of 255.
const SPHERE_MOMENT_GLSL = `vec4 momentOf(vec4 d) {
  if (uLinearLight < 0.5) return d;
  return vec4(sphereInkLight(d, ${SPHERE_GROUND_GLSL}), clamp(d.a, 0.0, 1.0));
}`;
export const TENT_PASS1_FS = GLSL_HDR + `
uniform samplerCube uDyeCube;
uniform mat3 uStartCan;
uniform mat3 uStepCan;
uniform int uTaps;
uniform vec2 uDstInv;
uniform float uRmax;
uniform int uGlobe;
uniform float uDark;
uniform float uOverlay;
uniform float uLinearLight;
out vec4 o;
${SPHERE_SHADE_GLSL}
${SPHERE_MOMENT_GLSL}
void main() {
  vec2 uv = gl_FragCoord.xy * uDstInv;
  float rMax = uRmax > 0.01 ? uRmax : 2.0;
  vec2 s = (uv * 2.0 - 1.0) * rMax;
  float r2 = dot(s, s);
  vec3 pScreen;
  if (uGlobe != 0) {
    // Lambert equal-area, scaled so the equator has unit radius.
    // The shutter never reaches the corners beyond this disc.
    if (r2 > rMax * rMax) discard;
    pScreen = vec3(s * sqrt(max(0.0, 2.0 - r2)), 1.0 - r2);
  } else {
    pScreen = vec3(2.0 * s, 1.0 - r2) / (1.0 + r2);
  }
  vec3 q = uStartCan * pScreen;
  vec4 acc = vec4(0.0);
  for (int j = 0; j < 14; j++) {
    if (j >= uTaps) break;
    acc += momentOf(textureLod(uDyeCube, q, 0.0));
    q = uStepCan * q;
  }
  o = acc / float(max(1, uTaps));
}`;

export const TENT_PASS2_FS = GLSL_HDR + SPHERE_DISPLAY_BASE_UNIFORMS + `
uniform sampler2D uTmp;
uniform sampler2D uPeirceLut;
uniform int uUsePeirceLut;
uniform vec2 uPeircePan;
uniform mat3 uStartRot;
uniform mat3 uStepRot;
uniform float uInvSpan;
uniform float uTapW[14];
uniform float uShaped;
out vec4 o;
${PEIRCE_GLSL}
${PEIRCE_LUT_GLSL}
${SHEET_AT_GLSL}
${SPHERE_SHADE_GLSL}
${SPHERE_MOMENT_GLSL}
void main() {
${SPHERE_TENT_SCREEN_SETUP_GLSL}
  vec3 pScreen;
${SPHERE_CHART_SCREEN_GLSL}
  vec3 pj = uStartRot * pScreen;
  vec4 acc = vec4(0.0);
  vec3 groundS = ground * globeShade;
  float invSpan = uInvSpan > 0.001 ? uInvSpan : 0.25;
  for (int j = 0; j < 14; j++) {
    if (j >= uTaps) break;
    float den = 1.0 + pj.z;
    vec4 d;
    // (the first pass's sheet is read wherever it reaches, to the edge of its square. It was read only inside a
    //  circle, 1.6 of the sphere's scale from the middle, and outside it a moment was one point of the dye: in the
    //  stereographic view, where the far side travels three times as far a frame, a quarter of the picture had n2
    //  moments in place of n1 * n2.)
    if (den > 0.02) {
      vec2 uvTmp = 0.5 + pj.xy * (uSphereChart == 0 ? inversesqrt(den) : 1.0 / den) * invSpan;
      d = (uvTmp.x >= 0.002 && uvTmp.x <= 0.998 && uvTmp.y >= 0.002 && uvTmp.y <= 0.998)
        ? textureLod(uTmp, uvTmp, 0.0)
        : momentOf(textureLod(uDyeCube, uPicToDom * pj, 0.0));
    } else {
      d = momentOf(textureLod(uDyeCube, uPicToDom * pj, 0.0));
    }
    acc += (uShaped > 0.5 ? uTapW[j] : 1.0) * d;
    pj = uStepRot * pj;
  }
  vec4 dye = clamp(acc / float(max(1, uTaps)), vec4(0.0), vec4(1.0));
  vec3 base;
  if (uLinearLight > 0.5) {
    // (the light stood on the plain ground; where the ink lets it through, the globe's shade of it goes in here. Then the
    //  ink by itself, which the shine is read from.)
    base = linToSrgb(dye.rgb) + (groundS - ground) * (1.0 - dye.a);
    vec3 ink = clamp((base - groundS * (1.0 - dye.a)) / max(1e-4, dye.a), 0.0, 1.0);
    ink = uDark > 0.5 ? ink / (1.0 + 0.18 * smoothstep(0.15, 0.75, dot(ink, vec3(0.299, 0.587, 0.114)))) : pow(ink / 0.90, vec3(1.0 / 1.18));
    dye.rgb = min(ink, vec3(1.0)) * dye.a;
  } else base = sphereInkBase(dye, groundS);
  o = shadeSphereInkOver(dye, base, ground, globeShade, specMask, rimSoft, rimCov);
}`;
