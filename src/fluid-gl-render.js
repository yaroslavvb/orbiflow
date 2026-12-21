// fluid-gl-render.js — Focused render-pass helpers for fluid-gl.js:
// spherical cubemap branch, Euclidean display branch, hyperbolic display / static-UV /
// Lie-group shutter composite (the even average along the step), and render telemetry.

import { unproject as unprojectHyp, BAND_ID } from './chart.js';
import { bindDeepUniforms } from './hyp-deep-zoom.js';
import { bindRadialUniform } from './radial-chart.js';
import { sphereChartGeom } from './sphere-chart.js';
import { defaultRiemannView, unprojectEuclid, projectEuclidInto, euclidScaleAt } from './euclid-chart.js';
import { defineFlag, flag } from './flags.js';
import { mul as hypMul, rot as hypRot, ty as hypTy, inv as hypInv, toDisc as hypToDisc, det as hypDet } from './hyp.js';
import { MAX_FLUID_WALLS } from './fluid-shaders-sim.js';
import { GLSL_HDR, TAP_PHASE_GLSL, SOFT_LIGHT_GLSL, fluidDarkMode, fluidGroundGLSL, inkBaseGLSL, inkOverGLSL } from './fluid-shaders-common.js';
import { DISPLAY_VS, SHADE_FLUID_GLSL, E_CHART_UNIFORMS_GLSL, E_CHART_SCREEN_GLSL, E_CHART_UNPROJECT_GLSL, E_CHILD_DYE_GLSL, LIN_MIP_OPTICAL_GLSL } from './fluid-shaders-display.js';
import { SRGB_GLSL, stageProgramSpec, finalizeStagedProgram, cleanupStagedPrograms, deleteFbo } from './gl-utils.js';
import {
  CHILD_PPT_THRESHOLD,
  SPHERE_CHILD_PPT_THRESHOLD,
  computeHypChildPlan,
  computeSphereChildPlan,
  computeViewportPptGrid, regionPpt, discDetailRadius, sampleUhpFold,
  movingScale,
  softFlowPlan,
} from './fluid-quality.js';
import { so21StepToPSU, genLog, psuMaxTravel, eLog, eMaxTravelPx, buildPlaneLattice } from './vendor/motion/motion-60hz.js';
import { FLOW_MAX_TAPS } from './chain-gl-shaders.js';
import { resolveBlurPlan, TAP_PITCH_PX, fillPlaneTapMats } from './chain-gl-geom.js';
import { softEnd, exposureWeights, radialTravelPx, zoomPivotHolds } from './exposure.js';
import {
  toColMajor3,
  invO21Mul,
  bandInnerSpan,
  bandOuterPairs,
  fillFlowTapMatsH,
  hypFlowTravelPx,
} from './fluid-gl-programs.js';
import {
  updateCuspVisibility,
  anyCuspZoomed,
  anyCuspVisible,
} from './fluid-gl-cusps.js';
import { stepShutFade } from './fluid-zoom-core.js';
import { apply3 } from './gl-math.js';
// (the decisions by device and level of these passes: each lever is the run of lines that stood where it is called,
//  word for word, and its facts are gathered into a record of its own below, filled before each call)
import * as plan from './plan-fluid-render.js';
import { computeShockPlan } from './fluid-shock-gl.js';
import { planeStood, sheetTurn, turnAbout, sheetMargin, sheetZMin, sheetSpanRim, sheetReach, sheetLayout, sheetShutterTaps, SHEET_MAX_TURN, SHEET_MIN_RADIUS_PX } from './riemann-sheet.js';
import { readMaxTexSize } from './device-profile.js';

const COS_PI_12 = 0.9659258262890683;
const IDENTITY_MAT3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];

/**
 * How much of the way back to `before` a frame is exposed over, in steps, for a caller that says only how long the
 * shutter stands open: the step itself, from where the picture stood a frame ago to where it stands now, and never
 * beyond it. `open` is two under the default shutter, whose first half is that step; 1.25 and under it is read as the
 * exposure itself. The loop says the part outright (`exposed`, fluid-loop.js fluidShutter; `frame.shutStep` here),
 * because `open` alone cannot: see there.
 */
export const shutterStepOf = (open) => Math.min(1, open > 1.25 ? 0.5 * open : open);
const frameShutStep = (frame) => (frame.shutStep > 0 ? frame.shutStep : shutterStepOf(frame.shutOpen));

/**
 * The soft end of this frame's exposure, in steps, 0 to 1, by the one rule (exposure.js): `stepPx` is the way the
 * picture goes over the step the frame is exposed over, CSS px, as the branch that draws it measures that way, and is
 * kept as the next frame's step before. Until Sun 13 Dec 2026 the Jets and the Fluid were exposed evenly over the step
 * at any speed. His note of that morning, of the Jets of 3333 on his phone: "I can see ghosting, and it's also reported
 * in the telemetry". Every drag there from 14 px a frame up read as ghosting, 0.52 to 0.54.
 */
function softEndOf(ctx, frame, stepPx) {
  ctx.stepNowPx = stepPx;
  return frame.shutFrames > 0 ? softEnd(stepPx, frame.shutFrames, frame.stepBeforePx, Math.min(frame.W, frame.H)) : 0;
}

/** Hand the pass that paints the screen the weights of its `taps` moments (mean 1), or none: alike (soft = 0). */
function bindTapLight(ctx, u, taps, soft) {
  const gl = ctx.gl;
  if (u.uShaped != null) gl.uniform1f(u.uShaped, soft > 0 ? 1.0 : 0.0);
  if (soft > 0 && u.uTapW != null) gl.uniform1fv(u.uTapW, exposureWeights(taps, soft, taps, ctx.flowLightBuf));
}
const _staticUvCand = new Float64Array(29);
const ZERO_FLOW_X = Object.freeze({ k: 0, br: 0, bi: 0 });
const CUSP_DYE_UNIFORMS = ['uCuspDye0', 'uCuspDye1', 'uCuspDye2', 'uCuspDye3'];

// Pre-allocated scratch containers reused across render() frames (zero hot-path allocations).
const invO21Scratch = new Float64Array(9);
const planeJitStep = new Float64Array(4);   // (the plane pass's uJitStep, as fillPlaneTapMats leaves it)
const _euclidProjScratch = [0, 0, 0];
const _euclidProbes = [
  [0, 0],
  [0.45, 0], [-0.45, 0],
  [0, 0.45], [0, -0.45],
];

// (its uniforms, its screen and the point of the chart under a pixel are DISPLAY_E_FS's own words:
//  fluid-shaders-display.js, E_CHART_UNIFORMS_GLSL, E_CHART_SCREEN_GLSL, E_CHART_UNPROJECT_GLSL)
const E_CHART_SHUT_HEAD = GLSL_HDR + E_CHART_UNIFORMS_GLSL + `uniform int uSkipSymFold;
uniform float uOpen;
uniform int uTaps;
uniform float uTurn;
uniform vec3 uRosette;
uniform sampler2D uChildDye;
uniform vec4 uChildRect;
uniform float uChildDyeRes;
uniform float uRpx;
uniform float uDpr;
uniform int uEuclidChart;
uniform vec4 uEuclidParam;
uniform mat3 uRiemannT;
uniform mat3 uRiemannTPrev;
uniform float uLinearLight;
uniform float uNoJit;
uniform float uUseMip;
out vec4 o;
` + SRGB_GLSL + SHADE_FLUID_GLSL + TAP_PHASE_GLSL + SOFT_LIGHT_GLSL + `
bool beyondRosette(vec2 uv) {
  return uRosette.x > 0.0 && max(abs(uv.x - 0.5), abs(uv.y - 0.5)) >= 0.5;
}
vec2 foldSymEWithSeam(vec2 uvLat, int frieze, out float seamFade) {
  vec2 bestUv = uvLat;
  seamFade = 1.0;
  if (uSymCount > 1) {
    float bestD2 = 1e9, secondD2 = 1e9;
    for (int k = 0; k < 12; k++) {
      if (k >= uSymCount) break;
      vec4 M = uSymM[k];
      vec2 t = uSymT[k];
      vec2 uvk = vec2(M.x * uvLat.x + M.y * uvLat.y + t.x, M.z * uvLat.x + M.w * uvLat.y + t.y);
      uvk.x = fract(uvk.x);
      uvk.y = frieze == 0 ? fract(uvk.y) : clamp(uvk.y, 0.001, 0.999);
      vec2 duv = uvk - uDomCenter;
      duv.x -= floor(duv.x + 0.5);
      if (frieze == 0) duv.y -= floor(duv.y + 0.5);
      vec2 dc = duv.x * uE1 + duv.y * uE2;
      float d2 = dot(dc, dc);
      if (d2 < bestD2) { secondD2 = bestD2; bestD2 = d2; bestUv = uvk; }
      else if (d2 < secondD2) { secondD2 = d2; }
    }
    seamFade = smoothstep(0.0, 0.025, sqrt(max(0.0, secondD2)) - sqrt(max(0.0, bestD2)));
  }
  return bestUv;
}
vec4 sampleDyeBilinear(sampler2D tex, vec2 uv, float res, int frieze, float lod) {
  float eps = 0.5 / max(1.0, res);
  vec2 tc = frieze != 0 ? vec2(uv.x, clamp(uv.y, eps, 1.0 - eps)) : uv;
  return clamp(textureLod(tex, tc, lod), vec4(0.0), vec4(1.0));
}
vec4 childDyeAtE(vec2 cUv, float mag) {
  float eps = 0.5 / max(1.0, uChildDyeRes);
  return clamp(textureLod(uChildDye, clamp(cUv, vec2(eps), vec2(1.0 - eps)), 0.0), vec4(0.0), vec4(1.0));
}
` + E_CHILD_DYE_GLSL + `
vec4 evalTapEShut(vec2 xmPos, int frieze, float lod) {
  vec2 uvRaw = vec2(uInv.x * xmPos.x + uInv.y * xmPos.y, uInv.z * xmPos.x + uInv.w * xmPos.y + (frieze != 0 ? 0.5 : 0.0));
  if (frieze == 0 && beyondRosette(uvRaw)) return vec4(0.0);
  vec2 uvl = frieze == 0 ? fract(uvRaw) : vec2(fract(uvRaw.x), clamp(uvRaw.y, 0.001, 0.999));
  float sf = 1.0;
  vec2 baseUv = uSkipSymFold != 0 ? uvl : foldSymEWithSeam(uvl, frieze, sf);
  vec4 tc = sampleDyeBilinear(uDye, baseUv, float(uDyeRes), frieze, lod);
  return uChildRect.w > 0.001 ? applyChildDyeE(tc, xmPos, 0.0) : tc;
}
` + E_CHART_SCREEN_GLSL + LIN_MIP_OPTICAL_GLSL + inkBaseGLSL('euclidInkBase') + inkOverGLSL('shadeEuclidInkOver', true);
const E_CHART_SHUT_FS = E_CHART_SHUT_HEAD + `void main() {
  float rimCov = 1.0, rimSoft = 1.0, globeShade = 1.0, specMask = 1.0, localScale = max(1.0, uScaleE), infFade = 1.0;
  vec2 pos = screenPosE();
` + E_CHART_UNPROJECT_GLSL + `
  int taps = clamp(uTaps, 1, 72);
  float ph = taps > 1 ? (uNoJit > 0.5 ? 0.5 : tapPhase()) : 0.0;
  bool lit = uLinearLight > 0.5;
  vec3 ground = ${fluidGroundGLSL()};
  vec3 groundS = ground * globeShade;
  vec4 dye = vec4(0.0);
  vec3 light = vec3(0.0);
  float wSum = 0.0;
  float pxFadeF = 1.5 / max(1.0, localScale);
  if (uEuclidChart == 2) {
    vec3 qPrev = uRiemannTPrev * pScreen;
    float dyeScale = uUseMip > 0.5 ? riemannDyeScale(pScreen.z) : 0.0;
    float dQ = clamp(dot(qRiem, qPrev), -1.0, 1.0);
    bool useSlerp = dQ < 0.9999;
    float om = useSlerp ? acos(dQ) : 0.0;
    float invS = useSlerp ? inversesqrt(max(1e-7, 1.0 - dQ * dQ)) : 1.0;
    bool useLinMipS = uHasLinMip > 0.5 && uUseMip > 0.5 && uFrieze == 0 && uRosette.x <= 0.0 && uOverlay <= 0.5;
    for (int j = 0; j < 72; j++) {
      if (j >= taps) break;
      float part = (float(j) + ph) / float(taps), wJ = softLight(part), tFrac = uOpen * part;
      vec3 qJ;
      float scaleJ = dyeScale;
      if (uZoomLogDelta != 0.0) {
        if (!zoomTap(pScreen, j, tFrac, qJ, scaleJ)) break;
      } else {
        qJ = useSlerp
          ? ((sin((1.0 - tFrac) * om) * qRiem + sin(tFrac * om) * qPrev) * invS)
          : normalize(mix(qRiem, qPrev, tFrac));
      }
      wSum += wJ;
      float denomJ = riemannDenom(qJ);
      vec2 wpJ = uEuclidParam.x * riemannPlane(qJ, denomJ);
      float lodJ = riemannLod(scaleJ / denomJ);
      vec2 xmJ = mix(xmOf(uVi0, uVi1, wpJ), xmOf(uVi0p, uVi1p, wpJ), tFrac);
      float fadeJ = uFrieze != 0 ? smoothstep(pxFadeF, -0.5 * pxFadeF, abs(xmJ.y) - uStripHalf) : 1.0;
      vec4 dJ = evalTapEShut(xmJ, uFrieze, lodJ) * fadeJ;
      dye += wJ * dJ;
      if (lit) {
        vec3 tapLin = srgbToLin(clamp(euclidInkBase(dJ, groundS), vec3(0.0), vec3(1.0)));
        if (useLinMipS && lodJ > 0.0) {
          vec2 uvRawJ = fract(vec2(uInv.x * xmJ.x + uInv.y * xmJ.y, uInv.z * xmJ.x + uInv.w * xmJ.y));
          float sfJ = 1.0;
          vec2 bUvJ = uSkipSymFold != 0 ? uvRawJ : foldSymEWithSeam(uvRawJ, 0, sfJ);
          vec4 mJ = textureLod(uLinMip, bUvJ, max(0.0, lodJ - uLinMipShift));
          float mipWJ = smoothstep(0.4, 1.4, lodJ);
          if (uChildRect.w > 0.001 && uChildDyeRes > 1.0) {
            vec2 cUvJ = (xmJ - uChildRect.xy) * uChildRect.z;
            if (cUvJ.x > 0.004 && cUvJ.x < 0.996 && cUvJ.y > 0.004 && cUvJ.y < 0.996) {
              float edgeJ = smoothstep(0.004, 0.075, min(min(cUvJ.x, 1.0 - cUvJ.x), min(cUvJ.y, 1.0 - cUvJ.y)));
              mipWJ *= (1.0 - edgeJ * uChildRect.w);
            }
          }
          tapLin = mix(tapLin, linMipOpticalLin(mJ, groundS), mipWJ);
        }
        light += wJ * tapLin;
      }
    }
  } else {
    vec2 xp = xmOf(uVi0p, uVi1p, wp);
    for (int j = 0; j < 72; j++) {
      if (j >= taps) break;
      float part = (float(j) + ph) / float(taps), wJ = softLight(part), tFrac = uOpen * part;
      wSum += wJ;
      vec2 xmJ = mix(xm, xp, tFrac);
      float edgeF = uFrieze != 0 ? smoothstep(pxFadeF, -0.5 * pxFadeF, abs(xmJ.y) - uStripHalf) : 1.0;
      vec4 dJ = evalTapEShut(xmJ, uFrieze, 0.0) * (infFade * edgeF);
      dye += wJ * dJ;
      if (lit) light += wJ * srgbToLin(clamp(euclidInkBase(dJ, groundS), vec3(0.0), vec3(1.0)));
    }
  }
  dye = clamp(dye / max(1e-5, wSum), vec4(0.0), vec4(1.0));
  vec3 base = lit ? linToSrgb(light / max(1e-5, wSum)) : euclidInkBase(dye, groundS);
  o = shadeEuclidInkOver(dye, base, ground, globeShade, specMask, rimSoft, rimCov);
}`;

// The sheet of a turning Riemann sphere (riemann-sheet.js). Where a flat pattern's sphere turned and the plane under
// it stood, the picture on the sphere is one picture carried rigidly. E_RIEM_SHEET_FS paints the frame's sharp picture
// once, as the screen shows it and a margin past the screen's sides (a texel to a pixel), and the frame's moments are
// read from it along the turn: by E_RIEM_READ_FS in one pass, or, a long exposure with a soft end, in two:
// E_RIEM_SPAN_FS lays short exposures of the sheet into a second sheet, and E_RIEM_SUM_FS adds those a stride apart.
// What the one pass above does at every moment of every pixel (the fold into the piece, the mip and the fades
// at a strip's edges) is done once a texel. A moment the sheet does not hold (it stood behind the rim, or
// near it, or past the sheet's side) is painted where it is asked for, as the one pass would. The sheet holds light and
// not ink: the picture's colour over the plain ground, with the ink's share beside it, as the sphere's own sheet does
// (TENT_PASS1_FS); the globe's shade of the ground and the shine come last, once a pixel.
defineFlag('fluid.riemannSheet', true, { desc: 'On Riemann\'s sphere of a flat pattern, expose a frame in which only the sphere turned from one sharp picture of it (a sheet) and not by folding every moment into the piece' });
const E_RIEM_SHEET_HEAD = E_CHART_SHUT_HEAD + `
uniform sampler2D uSheet;
uniform vec4 uSheetMap;
uniform vec4 uSheetBox;
uniform float uSheetZMin;
uniform float uSheetLinear;
uniform vec3 uSheetAxis;
uniform float uSheetStepAngle;
uniform mat3 uSheetStep;
uniform vec2 uSheetOff;
// A point of the screen's sphere as the sheet holds it: its light over the plain ground, and the ink's share beside it.
// zPix is the height of the pixel that asks: the one pass takes a moment's mip by its own pixel's.
vec4 sheetLight(vec3 s, float zPix) {
  vec3 q = uRiemannT * s;
  float denom = riemannDenom(q);
  vec2 wp = uEuclidParam.x * riemannPlane(q, denom);
  float lod = uUseMip > 0.5 ? riemannLod(riemannDyeScale(zPix) / denom) : 0.0;
  vec2 xm = xmOf(uVi0, uVi1, wp);
  float fade = 1.0;
  if (uFrieze != 0) {
    float locScale = (uRpx / max(1e-3, uEuclidParam.x)) * denom * (0.82 + 0.18 * zPix);
    float pxFade = 1.5 / max(1.0, locScale);
    fade *= smoothstep(pxFade, -0.5 * pxFade, abs(xm.y) - uStripHalf);
  }
  vec4 d = evalTapEShut(xm, uFrieze, lod) * fade;
  vec3 ground = ${fluidGroundGLSL()};
  vec3 linCol = srgbToLin(clamp(euclidInkBase(d, ground), vec3(0.0), vec3(1.0)));
  if (uHasLinMip > 0.5 && uUseMip > 0.5 && lod > 0.4 && uFrieze == 0 && uRosette.x <= 0.0 && uOverlay <= 0.5) {
    vec2 uvRawS = fract(vec2(uInv.x * xm.x + uInv.y * xm.y, uInv.z * xm.x + uInv.w * xm.y));
    float sfS = 1.0;
    vec2 bUvS = uSkipSymFold != 0 ? uvRawS : foldSymEWithSeam(uvRawS, 0, sfS);
    vec4 mS = textureLod(uLinMip, bUvS, max(0.0, lod - uLinMipShift));
    float mipWS = smoothstep(0.4, 1.4, lod);
    if (uChildRect.w > 0.001 && uChildDyeRes > 1.0) {
      vec2 cUvS = (xm - uChildRect.xy) * uChildRect.z;
      if (cUvS.x > 0.004 && cUvS.x < 0.996 && cUvS.y > 0.004 && cUvS.y < 0.996) {
        float edgeS = smoothstep(0.004, 0.075, min(min(cUvS.x, 1.0 - cUvS.x), min(cUvS.y, 1.0 - cUvS.y)));
        mipWS *= (1.0 - edgeS * uChildRect.w);
      }
    }
    linCol = mix(linCol, linMipOpticalLin(mS, ground), mipWS);
  }
  return vec4(linCol, clamp(d.a, 0.0, 1.0));
}
// The same from the sheet where the sheet holds the point; behind the rim, near it, or past the sheet's side it is
// painted here.
vec4 sheetAt(vec3 s, float zPix) {
  vec2 uv = uSheetMap.xy + s.xy * uSheetMap.zw;
  if (s.z >= uSheetZMin && uv.x >= uSheetBox.x && uv.y >= uSheetBox.y && uv.x <= uSheetBox.z && uv.y <= uSheetBox.w) {
    vec4 d = textureLod(uSheet, uv, 0.0);
    if (uSheetLinear < 0.5) d.rgb = srgbToLin(d.rgb);
    return d;
  }
  return sheetLight(s, zPix);
}
// The sheet follows a rotation or a pure zoom. In the latter case a step
// is a log-radius interval. Both compose, even for a two-pass exposure.
vec3 turnBy(vec3 p, float a) {
  if (uZoomLogDelta != 0.0) {
    float g = exp(a);
    return radialPoint(p.xy * g + uZoomOffset * (g - 1.0));
  }
  float c = cos(a), s = sin(a);
  return p * c + cross(uSheetAxis, p) * s + uSheetAxis * (dot(uSheetAxis, p) * (1.0 - c));
}
vec3 advanceSheet(vec3 p, mat3 stepMat) {
  if (uZoomLogDelta == 0.0) return stepMat * p;
  return radialPoint((stepMat * vec3(p.xy, 1.0)).xy);
}
// (the point of the screen's sphere a texel of a sheet is: the sheet begins a margin before the picture's corner)
vec2 sheetTexelU() {
  vec2 fc = gl_FragCoord.xy - uSheetOff;
  vec2 pos = vec2(fc.x * uInvPxScale.x, uSize.y - fc.y * uInvPxScale.y);
  return vec2((pos.x - uCenter.x) / uRpx, -(pos.y - uCenter.y) / uRpx);
}
vec4 sheetStored(vec4 t) { return vec4(uSheetLinear > 0.5 ? t.rgb : linToSrgb(t.rgb), t.a); }
// A pixel of the frame: its point of the screen's sphere, and what the rim and the globe's light make of it.
bool sheetPixel(out vec3 pScreen, out float rimCov, out float rimSoft, out float globeShade, out float specMask) {
  vec2 pos = screenPosE();
  float distRim = length(pos - uCenter) - uRpx;
  rimCov = clamp(0.5 - distRim * uDpr, 0.0, 1.0);
  rimSoft = smoothstep(0.0, 2.0, -distRim * uDpr);
  specMask = smoothstep(1.0, 3.0, -distRim * uDpr);
  vec2 u = vec2((pos.x - uCenter.x) / uRpx, -(pos.y - uCenter.y) / uRpx);
  float r2 = dot(u, u);
  if (r2 >= 1.0) { u *= inversesqrt(r2) * 0.9999; r2 = dot(u, u); }
  pScreen = vec3(u, sqrt(max(0.0, 1.0 - r2)));
  globeShade = mix(0.80, 1.04, clamp(0.32 + 0.62 * pScreen.z + 0.14 * (-pScreen.x + pScreen.y), 0.0, 1.0));
  if (rimCov <= 0.002) return false;
  if (uFrieze != 0) {
    vec3 qRiem = uRiemannT * pScreen;
    float denom = riemannDenom(qRiem);
    vec2 xm = xmOf(uVi0, uVi1, uEuclidParam.x * riemannPlane(qRiem, denom));
    float localScale = (uRpx / max(1e-3, uEuclidParam.x)) * denom * (0.82 + 0.18 * pScreen.z);
    applyFriezeRimE(abs(xm.y), localScale, false, true, rimCov, rimSoft);
  }
  return true;
}
// The frame's pixel from the mean light of its moments.
vec4 sheetFinish(vec4 light, float globeShade, float specMask, float rimSoft, float rimCov) {
  vec4 dye = clamp(light, vec4(0.0), vec4(1.0));
  vec3 ground = ${fluidGroundGLSL()};
  vec3 groundS = ground * globeShade;
  // (the light stood on the plain ground; where the ink lets it through, the globe's shade of it goes in here. Then the
  //  ink by itself, which the shine is read from: TENT_PASS2_FS)
  vec3 base = linToSrgb(dye.rgb) + (groundS - ground) * (1.0 - dye.a);
  vec3 ink = clamp((base - groundS * (1.0 - dye.a)) / max(1e-4, dye.a), 0.0, 1.0);
  ink = uDark > 0.5 ? ink / (1.0 + 0.18 * smoothstep(0.15, 0.75, dot(ink, vec3(0.299, 0.587, 0.114)))) : pow(ink / 0.90, vec3(1.0 / 1.18));
  dye.rgb = min(ink, vec3(1.0)) * dye.a;
  return shadeEuclidInkOver(dye, base, ground, globeShade, specMask, rimSoft, rimCov);
}
`;
const E_RIEM_SHEET_FS = E_RIEM_SHEET_HEAD + `void main() {
  vec2 u = sheetTexelU();
  float r2 = dot(u, u);
  // (nothing is read at the rim or past it: riemann-sheet.js, sheetZMin)
  if (r2 >= 1.0) discard;
  vec3 pSheet = vec3(u, sqrt(1.0 - r2));
  o = sheetStored(sheetLight(pSheet, pSheet.z));
}`;
const E_RIEM_READ_FS = E_RIEM_SHEET_HEAD + `void main() {
  vec3 pScreen;
  float rimCov, rimSoft, globeShade, specMask;
  if (!sheetPixel(pScreen, rimCov, rimSoft, globeShade, specMask)) discard;
  int taps = clamp(uTaps, 1, 96);
  float ph = taps > 1 ? (uNoJit > 0.5 ? 0.5 : tapPhase()) : 0.0;
  // (a moment stands where the turn has carried the pixel's spot: the first by the pixel's own share of a step, then
  //  a step on for each)
  vec3 pj = turnBy(pScreen, ph * uSheetStepAngle);
  vec4 acc = vec4(0.0);
  float wSum = 0.0;
  for (int j = 0; j < 96; j++) {
    if (j >= taps) break;
    if (uZoomLogDelta != 0.0 && pj.z < 0.0) break;
    float wJ = softLight((float(j) + ph) / float(taps));
    acc += wJ * sheetAt(pj, pScreen.z);
    wSum += wJ;
    pj = advanceSheet(pj, uSheetStep);
  }
  o = sheetFinish(wSum > 0.0 ? acc / wSum : sheetAt(pScreen, pScreen.z), globeShade, specMask, rimSoft, rimCov);
}`;
// The two passes of a long exposure (riemann-sheet.js, sheetSpanWeights). A short exposure at a texel: 2·uSpanN − 1
// moments of the sheet about the texel's own, a step of the turn apart, weighed uSpanN at the middle and one less for
// each step away. It is laid where the second pass may read it, uSheetRim of the radius from the middle.
const E_RIEM_SPAN_GLSL = `
uniform int uSpanN;
vec4 sheetSpan(vec3 mid, float zPix) {
  int n1 = clamp(uSpanN, 1, 16);
  vec3 q = turnBy(mid, -float(n1 - 1) * uSheetStepAngle);
  vec4 acc = vec4(0.0);
  float wSum = 0.0;
  for (int i = 0; i < 31; i++) {
    if (i >= 2 * n1 - 1) break;
    float wI = float(n1 - abs(i - (n1 - 1)));
    if (uZoomLogDelta == 0.0 || q.z >= 0.0) {
      acc += wI * sheetAt(q, zPix);
      wSum += wI;
    }
    q = advanceSheet(q, uSheetStep);
  }
  return acc / max(1e-5, wSum);
}
`;
const E_RIEM_SPAN_FS = E_RIEM_SHEET_HEAD + E_RIEM_SPAN_GLSL + `uniform float uSheetRim;
void main() {
  vec2 u = sheetTexelU();
  float r2 = dot(u, u);
  if (r2 >= uSheetRim * uSheetRim) discard;
  vec3 mid = vec3(u, sqrt(1.0 - r2));
  o = sheetStored(sheetSpan(mid, mid.z));
}`;
// The frame: the short exposures a stride apart along the turn, at the strides 1 to uTaps, each weighed as a step's
// worth of ones spread over the soft end (uSpanSteps: the strides in a step, and in the soft end; riemann-sheet.js,
// sheetNodeWeight). One the second sheet does not hold (it stands behind the rim or past the sheet's side) is laid
// here: whole, or by uSpanFew of its moments, evenly over its two strides, each pixel at its own places and the odd
// strides' between the even ones' (riemann-sheet.js, sheetShutterTaps).
const E_RIEM_SUM_FS = E_RIEM_SHEET_HEAD + E_RIEM_SPAN_GLSL + `uniform sampler2D uSpan;
uniform vec4 uSpanBox;
uniform mat3 uSpanStride;
uniform vec2 uSpanSteps;
uniform int uSpanFew;
vec4 sheetSpanFew(vec3 mid, float zPix, float ph) {
  int k = clamp(uSpanFew, 2, 8);
  float n1 = float(clamp(uSpanN, 1, 16)), apart = 2.0 * n1 / float(k);
  vec4 acc = vec4(0.0);
  float wSum = 0.0;
  for (int i = 0; i < 8; i++) {
    if (i >= k) break;
    float x = (float(i) + ph) * apart - n1;
    float wI = 1.0 - abs(x) / n1;
    vec3 q = turnBy(mid, x * uSheetStepAngle);
    if (uZoomLogDelta != 0.0 && q.z < 0.0) continue;
    acc += wI * sheetAt(q, zPix);
    wSum += wI;
  }
  return acc / max(1e-5, wSum);
}
void main() {
  vec3 pScreen;
  float rimCov, rimSoft, globeShade, specMask;
  if (!sheetPixel(pScreen, rimCov, rimSoft, globeShade, specMask)) discard;
  int nodes = clamp(uTaps, 1, 31);
  float ph = uNoJit > 0.5 ? 0.0 : tapPhase() - 0.5;
  vec3 pj = turnBy(pScreen, (float(clamp(uSpanN, 1, 16)) + ph) * uSheetStepAngle);
  vec4 acc = vec4(0.0);
  float wSum = 0.0;
  for (int j = 1; j < 32; j++) {
    if (j > nodes) break;
    if (uZoomLogDelta != 0.0 && pj.z < 0.0) break;
    float fj = float(j);
    float wJ = min(fj, uSpanSteps.y) - min(max(0.0, fj - uSpanSteps.x), uSpanSteps.y);
    vec2 uv = uSheetMap.xy + pj.xy * uSheetMap.zw;
    vec4 d;
    if (pj.z >= uSheetZMin && uv.x >= uSpanBox.x && uv.y >= uSpanBox.y && uv.x <= uSpanBox.z && uv.y <= uSpanBox.w) {
      d = textureLod(uSpan, uv, 0.0);
      if (uSheetLinear < 0.5) d.rgb = srgbToLin(d.rgb);
    } else if (uSpanFew > 0) {
      d = sheetSpanFew(pj, pScreen.z, fract(tapPhase() + 0.5 * float(j & 1)));
    } else {
      d = sheetSpan(pj, pScreen.z);
    }
    acc += wJ * d;
    wSum += wJ;
    pj = advanceSheet(pj, uSpanStride);
  }
  o = sheetFinish(wSum > 0.0 ? acc / wSum : sheetAt(pScreen, pScreen.z), globeShade, specMask, rimSoft, rimCov);
}`;

// The sheet's four programs, by the display program as the one pass's is. They are compiled as the chart opens and
// handed over only when all are linked: a frame never waits for them, the one pass has it until then.
const riemannSheetCache = new WeakMap();
const RIEM_SHEET_PROGRAMS = [['bake', E_RIEM_SHEET_FS], ['read', E_RIEM_READ_FS], ['span', E_RIEM_SPAN_FS], ['sum', E_RIEM_SUM_FS]];
function ensureRiemannSheetP(gl, display) {
  let item = riemannSheetCache.get(display);
  if (item === null || item?.bake) return item;
  try {
    if (!item) {
      const ready = gl.getExtension('KHR_parallel_shader_compile')?.COMPLETION_STATUS_KHR;
      item = { stages: RIEM_SHEET_PROGRAMS.map(([, fs]) => stageProgramSpec(gl, [DISPLAY_VS, fs, false])), ready };
      riemannSheetCache.set(display, item);
      return null;
    }
    if (item.ready != null && !item.stages.every((st) => gl.getProgramParameter(st.prog, item.ready))) return null;
    const made = { drawn: false, fbo: null, fbo2: null, maxSide: 0, noW: 0, noH: 0 };
    RIEM_SHEET_PROGRAMS.forEach(([name], i) => { made[name] = finalizeStagedProgram(gl, item.stages[i]); });
    riemannSheetCache.set(display, made);
    return made;
  } catch {
    if (item?.stages) cleanupStagedPrograms(gl, item.stages);
    riemannSheetCache.set(display, null);
    return null;
  }
}
// The sheets themselves: two targets, the picture's size and two margins each way (riemann-sheet.js, sheetMargin; a
// frame lays the picture in them so that the room is where its moments come from), kept while they are large enough: the sharp picture's, and the short exposures' of a frame laid in two passes. A
// frame at rest makes them, so that nothing is made under a hand, and makes smaller ones where the picture has shrunk.
// They take light where the card renders to an sRGB target (eight bits then hold the dark ground's light), and the
// colour as shown where it does not.
function ensureRiemannSheetFbo(ctx, item, wPx, hPx, atRest) {
  const gl = ctx.gl;
  if (!item.maxSide) item.maxSide = readMaxTexSize(gl) || 2048;
  const margin = sheetMargin(wPx, hPx, item.maxSide);
  if (!margin) return null;
  const needW = wPx + 2 * margin, needH = hPx + 2 * margin, have = item.fbo;
  if (have && item.fbo2 && have.w >= needW && have.h >= needH && !(atRest && have.w * have.h > 1.5 * needW * needH)) return have;
  // (a size the card refused is not asked for again, frame after frame)
  if (item.noW === needW && item.noH === needH) return null;
  releaseRiemannSheetFbos(gl, item);
  const make = () => {
    let fbo = null, srgb = item.noSrgb !== true;
    for (let turn = 0; turn < 2 && !fbo; turn++) {
      const f = ctx.createFbo(needW, needH, srgb ? gl.SRGB8_ALPHA8 : gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.LINEAR);
      gl.bindFramebuffer(gl.FRAMEBUFFER, f.fbo);
      const whole = typeof gl.checkFramebufferStatus !== 'function' || gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      if (whole) fbo = f;
      else { deleteFbo(gl, f); if (!srgb) break; srgb = false; item.noSrgb = true; }
    }
    if (fbo) fbo.srgb = srgb;
    return fbo;
  };
  const a = make(), b = a ? make() : null;
  if (!a || !b || a.srgb !== b.srgb) { deleteFbo(gl, a); deleteFbo(gl, b); item.noW = needW; item.noH = needH; return null; }
  item.noW = item.noH = 0;
  item.fbo = a;
  item.fbo2 = b;
  return a;
}
function releaseRiemannSheetFbos(gl, item) {
  if (item.fbo) { deleteFbo(gl, item.fbo); item.fbo = null; }
  if (item.fbo2) { deleteFbo(gl, item.fbo2); item.fbo2 = null; }
}
// (another chart has no use for them)
function releaseRiemannSheet(gl, display) {
  const item = riemannSheetCache.get(display);
  if (item && (item.fbo || item.fbo2)) releaseRiemannSheetFbos(gl, item);
}
const sheetTurnOut = { D: new Array(9).fill(0), axis: [0, 0, 1], angle: 0 };
const sheetStepMat = new Array(9).fill(0);
const sheetStrideMat = new Array(9).fill(0);
const sheetShutterTapsOut = { cTaps: 0, cNoJit: false, n1: 0, n: 0, nodes: 0, few: 0, soft: 0, reads: 0 };
const sheetReachOut = [0, 0, 0, 0];
const sheetGrowOut = [0, 0, 0, 0];
function sheetStep(axis, step, radial, out, ox = 0, oy = 0) {
  if (!radial) return turnAbout(axis, step, out);
  const e = Math.exp(step), d = e - 1;
  out.fill(0);
  out[0] = out[4] = e;
  out[6] = ox * d;
  out[7] = oy * d;
  out[8] = 1;
  return out;
}

// Look back along rays from the zoom pivot. For an expanding disc, the source
// may be outside the screen but never beyond the disc itself; for a shrinking
// off-screen pivot, pixels can still be pulled past the edge toward it.
function zoomReach(d, cx, cy, radius, w, h, kx, ky, out, ox = 0, oy = 0) {
  const px = cx - ox, py = cy - oy;
  const x0 = Math.max(0, cx - radius), x1 = Math.min(w, cx + radius);
  const y0 = Math.max(0, cy - radius), y1 = Math.min(h, cy + radius);
  const g = Math.expm1(d);
  if (g >= 0) {
    out[0] = kx * Math.max(0, px - x0) * g;
    out[1] = kx * Math.max(0, x1 - px) * g;
    out[2] = ky * Math.max(0, y1 - py) * g;
    out[3] = ky * Math.max(0, py - y0) * g;
  } else {
    const sg = -g, keep = 1 - sg;
    out[0] = kx * Math.max(0, -(x0 * keep + px * sg));
    out[1] = kx * Math.max(0, x1 * keep + px * sg - w);
    out[2] = ky * Math.max(0, y1 * keep + py * sg - h);
    out[3] = ky * Math.max(0, -(y0 * keep + py * sg));
  }
  return out;
}
const sheetLayoutOut = { ox: 0, oy: 0, x0: 0, y0: 0, w: 0, h: 0, ax0: 0, ay0: 0, aw: 0, ah: 0, cu: 0, cv: 0, ku: 0, kv: 0, ulo: 0, vlo: 0, uhi: 0, vhi: 0, aulo: 0, avlo: 0, auhi: 0, avhi: 0 };

const RIEM_UPSAMPLE_FS = GLSL_HDR + `uniform sampler2D uSrc;
uniform vec2 uDstInv;
out vec4 o;
void main() { o = texture(uSrc, gl_FragCoord.xy * uDstInv); }`;

// A restored context gets a new display program even if the WebGL object
// survives. All projected Euclidean charts share one shutter per display.
const euclidChartShutCache = new WeakMap();
function ensureEuclidChartShutP(gl, display, exposing) {
  let item = euclidChartShutCache.get(display);
  if (item === null || item?.prog) return item;
  try {
    if (!item) {
      const ready = gl.getExtension('KHR_parallel_shader_compile')?.COMPLETION_STATUS_KHR;
      const stage = stageProgramSpec(gl, [DISPLAY_VS, E_CHART_SHUT_FS, false]);
      item = { stage, ready };
      euclidChartShutCache.set(display, item);
      // At rest even a driver without a completion query gets a frame
      // to link. A view already in motion needs the full exposure now.
      if (!exposing) return null;
    }
    if (item.ready != null && !gl.getProgramParameter(item.stage.prog, item.ready)) return null;
    const program = finalizeStagedProgram(gl, item.stage);
    program.fastFbo = null;
    euclidChartShutCache.set(display, program);
    return program;
  } catch {
    if (item?.stage) cleanupStagedPrograms(gl, [item.stage]);
    euclidChartShutCache.set(display, null);
    return null;
  }
}

// Only fast Riemann moves need the upsampler. While it links, the
// projected shutter can already expose the full-resolution picture.
function warmRiemUpsampler(gl, program) {
  if (program.up !== undefined) return;
  try {
    if (!program.upStage) {
      program.upReady = gl.getExtension('KHR_parallel_shader_compile')?.COMPLETION_STATUS_KHR;
      program.upStage = stageProgramSpec(gl, [DISPLAY_VS, RIEM_UPSAMPLE_FS, false]);
      return;
    }
    if (program.upReady != null && !gl.getProgramParameter(program.upStage.prog, program.upReady)) return;
    program.up = finalizeStagedProgram(gl, program.upStage);
  } catch {
    cleanupStagedPrograms(gl, [program.upStage]);
    program.up = null;
  }
  program.upStage = null;
}

function ensureRiemFastFbo(ctx, shutChartP, sw, sh) {
  const gl = ctx.gl;
  const have = shutChartP.fastFbo;
  if (have && have.w === sw && have.h === sh) return have;
  if (have) deleteFbo(gl, have);
  const f = ctx.createFbo(sw, sh, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.LINEAR);
  shutChartP.fastFbo = f;
  return f;
}

function euclidChartTravelPx(Ge, euclidChartId, Vi, before, open, W, H) {
  if (!Ge || !before || !(open > 0)) return 0;
  const Rpx = Ge.Rpx || Math.min(W, H) * 0.44;
  const cx = Ge.cx != null ? Ge.cx : 0.5 * W;
  const cy = Ge.cy != null ? Ge.cy : 0.5 * H;
  const zoomPx = euclidChartId === 2 && before.zoomLogDelta
    ? radialTravelPx(before.zoomLogDelta, Rpx, cx, cy, W, H, before.zoomOffsetX, before.zoomOffsetY) * open
    : 0;
  let travelPx = 0;
  if (euclidChartId === 2 && Array.isArray(before.riemannView) && before.riemannView.length === 9) {
    const R = Ge.riemannView;
    const Rp = before.riemannView;
    const dotR = R[0] * Rp[0] + R[1] * Rp[1] + R[2] * Rp[2]
      + R[3] * Rp[3] + R[4] * Rp[4] + R[5] * Rp[5]
      + R[6] * Rp[6] + R[7] * Rp[7] + R[8] * Rp[8];
    const cosTh = Math.max(-1, Math.min(1, 0.5 * (dotR - 1)));
    travelPx = Math.max(travelPx, Math.acos(cosTh) * Rpx * open);
  }
  const Vp = before.Vi;
  if (Vp && Vi) {
    const vScale = Math.hypot(Vi[0], Vi[3]) || 1;
    const spanR = euclidChartId === 3 ? (Ge.ringMid * 1.4 || 0.7 * Rpx) : Rpx;
    for (let i = 0; i < _euclidProbes.length; i++) {
      const sx = cx + _euclidProbes[i][0] * spanR;
      const sy = cy + _euclidProbes[i][1] * spanR;
      const u = unprojectEuclid(Ge, sx, sy);
      if (!u || !u.z) continue;
      const wx = u.z[0], wy = u.z[1];
      const dxm = (Vp[0] * wx + Vp[1] * wy + Vp[2]) - (Vi[0] * wx + Vi[1] * wy + Vi[2]);
      const dym = (Vp[3] * wx + Vp[4] * wy + Vp[5]) - (Vi[3] * wx + Vi[4] * wy + Vi[5]);
      if (dxm === 0 && dym === 0) continue;
      projectEuclidInto(Ge, u.z, _euclidProjScratch);
      const locScale = _euclidProjScratch[2] || euclidScaleAt(Ge, u.z) || 0;
      const dPx = (Math.hypot(dxm, dym) / vScale) * locScale * open;
      if (dPx > travelPx) travelPx = dPx;
    }
  }
  return travelPx + zoomPx;
}
const uhpProbesBase = [
  [0, 0], [0, 0], [0, 0], [0, 0],
  [0, 0], [0, 0], [0, 0], [0, 0],
  [0, 0], [0, 0], [0, 0],
];
const hypSyncScratch = { hypPlan: null, parentGridH: null, hypChildOn: false };
const hypUvScratch = { showCusps: false, needCuspUv: false, canCacheUv: false };

function fadeOutChildWindow(ctx, child, domain, syncOpts) {
  const active = child.syncWindow(domain, syncOpts);
  const tr = typeof child.didTransition === 'function' ? child.didTransition() : null;
  if (tr) ctx.pendingTransitions.push(tr);
  ctx.setVp(0, 0);
  return active;
}

function shockForceSyncNow(ctx, frame) {
  return !!(frame.args?.paused && !frame.shut && !frame.zooming && !ctx.activeMovingTouch && !frame.movingTouch && !(frame.mAlphaR > 0.02));
}

function planShockForFrame(ctx, frame, ppt) {
  if (frame.args?.seeding && ppt > 1.8 && ctx.hasParallelCompile && !frame.overlay && frame.tierR < 2 && flag('fluid.shockFilter')) {
    const spWarm = ctx.ensureShockPass();
    if (spWarm && !spWarm.isReady()) spWarm.pollReady(false);
  }
  return computeShockPlan({
    ppt,
    paused: !!frame.args?.paused,
    overlay: !!frame.overlay,
    shut: !!frame.shut,
    shutOpen: frame.shutOpen,
    motionAlpha: frame.mAlphaR,
    tier: frame.tierR,
    isPhone: !!ctx.dev.isPhone,
    flagOn: !!flag('fluid.shockFilter'),
    zooming: !!frame.zooming,
    movingTouch: !!(ctx.activeMovingTouch || frame.movingTouch),
    seeding: !!frame.args?.seeding,
  });
}

function beginTwoDBloomScene(ctx, frame, out, clearNoBloom, shockPpt = 1) {
  const { wPx, hPx, bloomLevels } = frame;
  const gl = ctx.gl;
  const shockPlan = planShockForFrame(ctx, frame, shockPpt);
  out.shockPlan = shockPlan;
  out.shockPassRef = shockPlan.active ? ctx.ensureShockPass() : null;
  out.bloomPassRef = (bloomLevels > 0 && flag('fluid.bloom')) ? ctx.ensureBloomPass() : null;
  out.shockActive = false;
  out.bloomActive = false;
  if (shockPlan.active && out.shockPassRef) {
    if (out.bloomPassRef) {
      out.bloomActive = !!out.bloomPassRef.ensureTargets(wPx, hPx);
    }
    out.shockActive = !!out.shockPassRef.beginScene(wPx, hPx, { forceSync: shockForceSyncNow(ctx, frame) });
    if (!out.shockActive) {
      out.bloomActive = !!(out.bloomPassRef && out.bloomPassRef.beginScene(wPx, hPx));
    }
  } else {
    out.bloomActive = !!(out.bloomPassRef && out.bloomPassRef.beginScene(wPx, hPx));
  }
  if (!out.shockActive && !out.bloomActive) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    ctx.syncViewport(wPx, hPx);
    if (clearNoBloom) {
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }
  } else {
    ctx.setVp(0, 0);
  }
}

function setMipFilter(gl, fboObj, enable, dirty = true) {
  if (!fboObj || !fboObj.tex) return false;
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, fboObj.tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, enable ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
  if (enable && dirty) gl.generateMipmap(gl.TEXTURE_2D);
  return true;
}

const LIN_MIP_RES = 512;
const LIN_MIP_FS = GLSL_HDR + `
uniform sampler2D uSrc;
uniform float uDarkMode;
uniform float uSubStep;
out vec4 o;
` + SRGB_GLSL + `
void main() {
  vec2 cellCenter = gl_FragCoord.xy / ${LIN_MIP_RES}.0;
  vec4 acc = vec4(0.0);
  for (int iy = 0; iy < 2; iy++) {
    for (int ix = 0; ix < 2; ix++) {
      vec2 uv = cellCenter + (vec2(float(ix), float(iy)) - 0.5) * uSubStep;
      vec4 c = clamp(textureLod(uSrc, uv, 0.0), vec4(0.0), vec4(1.0));
      float a = c.a;
      if (a > 1e-4) {
        vec3 ink = clamp(c.rgb / a, 0.0, 1.0);
        vec3 shaded;
        if (uDarkMode > 0.5) {
          float lum = dot(ink, vec3(0.299, 0.587, 0.114));
          shaded = ink * (1.0 + 0.18 * smoothstep(0.15, 0.75, lum));
        } else {
          shaded = pow(ink, vec3(1.18)) * 0.90;
        }
        acc += vec4(a * srgbToLin(clamp(shaded, 0.0, 1.0)), a);
      }
    }
  }
  o = acc * 0.25;
}`;
const linMipCache = new WeakMap();
function prepareLinMip(ctx, srcObj, darkMode, wrapMode, restoreFbo, wPx, hPx) {
  const gl = ctx.gl;
  if (!gl || !srcObj?.tex || !gl.LINEAR_MIPMAP_LINEAR || typeof gl.generateMipmap !== 'function') return null;
  let item = linMipCache.get(gl);
  if (item === null) return null;
  try {
    if (!item) {
      const ready = gl.getExtension('KHR_parallel_shader_compile')?.COMPLETION_STATUS_KHR;
      item = { stage: stageProgramSpec(gl, [DISPLAY_VS, LIN_MIP_FS, false]), ready, prog: null, fbo: null, wrap: -1 };
      linMipCache.set(gl, item);
      if (item.ready != null && !gl.getProgramParameter(item.stage.prog, item.ready)) return null;
    }
    if (!item.prog) {
      if (item.ready != null && !gl.getProgramParameter(item.stage.prog, item.ready)) return null;
      item.prog = finalizeStagedProgram(gl, item.stage);
      item.stage = null;
    }
    if (!item.fbo) {
      const isFloat = !!ctx.simIsFloat;
      item.fbo = ctx.createFbo(
        LIN_MIP_RES, LIN_MIP_RES,
        isFloat ? gl.RGBA16F : gl.RGBA8, gl.RGBA, isFloat ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE,
        gl.LINEAR, wrapMode
      );
      item.wrap = wrapMode;
    } else if (item.wrap !== wrapMode) {
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, item.fbo.tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrapMode);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrapMode);
      item.wrap = wrapMode;
    }
    ctx.setPassState();
    gl.bindFramebuffer(gl.FRAMEBUFFER, item.fbo.fbo);
    ctx.syncViewport(LIN_MIP_RES, LIN_MIP_RES);
    gl.useProgram(item.prog.prog);
    gl.uniform1i(item.prog.u.uSrc, srcObj.attach(0));
    gl.uniform1f(item.prog.u.uDarkMode, darkMode);
    if (item.prog.u.uSubStep != null) {
      const srcW = srcObj.w || LIN_MIP_RES;
      gl.uniform1f(item.prog.u.uSubStep, srcW > LIN_MIP_RES ? (1.0 / srcW) : 0.0);
    }
    gl.bindVertexArray(ctx.emptyVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    setMipFilter(gl, item.fbo, true);
    gl.bindFramebuffer(gl.FRAMEBUFFER, restoreFbo);
    ctx.syncViewport(wPx, hPx);
    return item.fbo;
  } catch {
    if (item?.stage) cleanupStagedPrograms(gl, [item.stage]);
    linMipCache.set(gl, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, restoreFbo);
    ctx.syncViewport(wPx, hPx);
    return null;
  }
}
function bindLinMipUniforms(gl, u, linMipObj, dyeRes, unit) {
  if (u.uHasLinMip != null) gl.uniform1f(u.uHasLinMip, linMipObj ? 1.0 : 0.0);
  if (u.uLinMip != null) gl.uniform1i(u.uLinMip, linMipObj ? linMipObj.attach(unit) : 0);
  if (u.uLinMipShift != null) gl.uniform1f(u.uLinMipShift, linMipObj ? Math.max(0, Math.log2(Math.max(1, dyeRes) / LIN_MIP_RES)) : 0.0);
}

const bloomFastS = { tierR: 0, mAlphaR: 0, childActive: false, shut: false, wPx: 0, hPx: 0 };
function isFastBloom(ctx, frame, childActive = false) {
  const s = bloomFastS;
  s.tierR = frame.tierR; s.mAlphaR = frame.mAlphaR; s.childActive = childActive; s.shut = frame.shut; s.wPx = frame.wPx; s.hPx = frame.hPx;
  return plan.bloomFast(frame.devNow, s);
}

function setFidelityOut(out, grid, parentGrid, childActive, childSpan, W, H) {
  out.fidelityRegionPpt = regionPpt(grid.samples, W, H);
  out.fidelityChildActive = childActive;
  out.fidelityChildSpan = childSpan;
  out.fidelityCenterPpt = grid.centerPpt;
  out.fidelityWorstPpt = grid.worstPpt;
  out.fidelityPpt = grid.worstPpt;
  out.fidelityParentWorstPpt = parentGrid.worstPpt;
  out.fidelitySimPpt = grid.simPpt;
  out.fidelityCenterSimPpt = grid.centerSimPpt;
}

function setMeshUniforms(gl, u, cx, cy, W, H, meshMode, meshR, meshYMax) {
  gl.uniform1i(u.uMeshMode, meshMode);
  gl.uniform2f(u.uCenter, cx, cy);
  gl.uniform2f(u.uSize, W, H);
  if (u.uMeshR != null) gl.uniform1f(u.uMeshR, meshR);
  if (u.uMeshYMax != null) gl.uniform1f(u.uMeshYMax, meshYMax);
}

function bindHypChildDisplay(ctx, u, hypOn = false, nTaps = 0, mAlphaR = 0, activePlay = false) {
  if (!u) return;
  const gl = ctx.gl;
  const hypZoomGL = ctx.hypZoomGL;
  const mat3Scratch = ctx.mat3Scratch;
  const active = hypOn && hypZoomGL && hypZoomGL.isActive();
  // Units 0–6 are the parent, four cusps, cached UVs and the window.
  // Reset the sampler when inactive so a previous window cannot leak.
  if (u.uHypSpark != null) {
    const ink = active && ctx.sparks?.ink;
    gl.uniform1i(u.uHypSpark, ink ? ink.attach(7) : 0);
    gl.uniform1f(u.uHypSparkGain, ink ? ctx.sparks.inkGain : 0);
  }
  if (active) {
    const hr = hypZoomGL.halfR();
    const tapOver = (!activePlay && nTaps >= 6) ? Math.max(0, (nTaps - 5) / 3) : 0;
    const mThresh = activePlay ? 0.78 : 0.45;
    const mDenom = activePlay ? 0.22 : 0.40;
    const mOver = mAlphaR > mThresh ? Math.max(0, (mAlphaR - mThresh) / mDenom) : 0;
    const targetShutFade = Math.max(0, 1 - Math.min(1, Math.max(tapOver, mOver)));
    ctx.hypShutFade = stepShutFade(ctx.hypShutFade, targetShutFade);
    const bw = hypZoomGL.blendWeight() * ctx.hypShutFade;
    const wi = typeof hypZoomGL.winInfo === 'function' ? hypZoomGL.winInfo() : null;
    const hx = wi?.half?.[0] > 0 ? wi.half[0] : hr;
    const hy = wi?.half?.[1] > 0 ? wi.half[1] : hr;
    ctx.lastHypEffBlend = bw;
    if (u.uHypChildDye != null) gl.uniform1i(u.uHypChildDye, hypZoomGL.shownTex().attach(6));
    if (u.uHypChildParams != null) gl.uniform2f(u.uHypChildParams, hr > 0 ? 0.5 / hr : 0, bw);
    if (u.uHypChildDyeRes != null) gl.uniform1f(u.uHypChildDyeRes, hypZoomGL.dyeRes);
    if (u.uHypChildMode != null) gl.uniform1i(u.uHypChildMode, wi?.mode === 1 ? 1 : 0);
    if (u.uHypChildCenter != null) gl.uniform2f(u.uHypChildCenter, wi?.center?.[0] || 0, wi?.center?.[1] || 0);
    if (u.uHypChildInv2Half != null) gl.uniform2f(u.uHypChildInv2Half, hx > 0 ? 0.5 / hx : 0, hy > 0 ? 0.5 / hy : 0);
    if (u.uHypChildFeather != null) gl.uniform1f(u.uHypChildFeather, wi?.feather > 0 ? wi.feather : 0.085);
    if (u.uHypChildDyeSize != null) gl.uniform2f(u.uHypChildDyeSize, wi?.dyeW || hypZoomGL.dyeRes, wi?.dyeH || hypZoomGL.dyeRes);
    if (u.uHypChildInvC != null) {
      const invC = typeof hypZoomGL.childInvC === 'function' ? hypZoomGL.childInvC() : IDENTITY_MAT3;
      gl.uniformMatrix3fv(u.uHypChildInvC, false, toColMajor3(invC, mat3Scratch));
    }
  } else {
    ctx.lastHypEffBlend = 0;
    if (u.uHypChildDye != null) gl.uniform1i(u.uHypChildDye, 0);
    if (u.uHypChildParams != null) gl.uniform2f(u.uHypChildParams, 0, 0);
    if (u.uHypChildDyeRes != null) gl.uniform1f(u.uHypChildDyeRes, 0);
    if (u.uHypChildMode != null) gl.uniform1i(u.uHypChildMode, 0);
    if (u.uHypChildCenter != null) gl.uniform2f(u.uHypChildCenter, 0, 0);
    if (u.uHypChildInv2Half != null) gl.uniform2f(u.uHypChildInv2Half, 0, 0);
    if (u.uHypChildFeather != null) gl.uniform1f(u.uHypChildFeather, 0.085);
    if (u.uHypChildDyeSize != null) gl.uniform2f(u.uHypChildDyeSize, 0, 0);
    if (u.uHypChildInvC != null) gl.uniformMatrix3fv(u.uHypChildInvC, false, toColMajor3(IDENTITY_MAT3, mat3Scratch));
  }
}

const childColdDeferS = { ready: false, zooming: false, activeMovingTouch: false, activePlayOrPaint: false, shut: false, renderCount: 0 };
function shouldDeferColdChild(ctx, existing, activePlayOrPaint, shut, zooming, activeMovingTouch) {
  const ready = !!(existing && (existing.isReady() || (ctx.hasParallelCompile && existing.pollReady())));
  const s = childColdDeferS;
  s.ready = ready; s.zooming = zooming; s.activeMovingTouch = activeMovingTouch; s.activePlayOrPaint = activePlayOrPaint; s.shut = shut; s.renderCount = ctx.renderCount;
  return plan.childColdDefer(ctx.dev, s);
}

const childBackgroundCompileS = { existing: false, hasParallelCompile: false };
function startParallelBgChild(ctx, existing, ensureFn) {
  // (`existing`: whether the window is made; the plan asks no more of it)
  const s = childBackgroundCompileS;
  s.existing = !!existing; s.hasParallelCompile = ctx.hasParallelCompile;
  if (plan.childBackgroundCompile(ctx.dev, s)) {
    const bg = ensureFn({ staggered: true });
    if (bg) bg.pollReady();
  }
}

// The larger batch shortens the wait for the first globe or projected
// Euclidean zoom on tablets. It cost a six-program burst on the first
// frame of a hyperbolic surface switched into during Play.
function childWarmBudget(ctx) {
  return ctx.hasParallelCompile && !ctx.dev.isPhone && ctx.currentDomain.kind !== 'H' ? 6 : 1;
}

const childStaggeredBuildS = { hasParallelCompile: false };
const childWarmPollS = { hasParallelCompile: false };
function ensureAndWarmChild(ctx, existing, ensureFn) {
  childStaggeredBuildS.hasParallelCompile = ctx.hasParallelCompile;
  const z = existing || ensureFn({ staggered: plan.childStaggeredBuild(ctx.dev, childStaggeredBuildS) });
  if (z && !z.isReady()) {
    childWarmPollS.hasParallelCompile = ctx.hasParallelCompile;
    if (plan.childWarmPoll(ctx.dev, childWarmPollS)) z.pollReady();
    else z.warmStep(childWarmBudget(ctx));
  }
  return z;
}

function syncReadyChildWindow(ctx, z, domain, opts, shut, activePlayOrPaint, activeMovingTouch) {
  if (!z || !z.isReady()) return false;
  if (ctx.renderCount >= 6 && (!shut || activePlayOrPaint) && (!activeMovingTouch || activePlayOrPaint) && typeof z.isSplatReady === 'function' && !z.isSplatReady()) {
    z.warmStep(1);
  }
  const on = z.syncWindow(domain, opts);
  const tr = typeof z.didTransition === 'function' ? z.didTransition() : null;
  if (tr) ctx.pendingTransitions.push(tr);
  ctx.setVp(0, 0);
  return on;
}

function dropDisabledChild(ctx, existing, lowTier, tierR) {
  const prevBlend = typeof existing.blendWeight === 'function' ? existing.blendWeight() : 0;
  if (prevBlend > 0.15) {
    ctx.pendingTransitions.push({
      kind: 'child-drop',
      prevBlend: +prevBlend.toFixed(3),
      tier: tierR,
      abrupt: prevBlend >= 0.45 && lowTier,
      score: Math.min(0.95, 0.35 + prevBlend * 0.4),
    });
  }
  existing.invalidate();
}

const childIdleWarmCadenceS = { renderCount: 0, hasParallelCompile: false, zooming: false, allowShut: false, activeMovingTouch: false };
const idleWarmPollS = { hasParallelCompile: false };
function warmIdleChild(ctx, existing, ensureFn, canWarm, allowShut, zooming, activeMovingTouch, stagger) {
  if (!canWarm) return;
  const { hasParallelCompile, renderCount } = ctx;
  const s = childIdleWarmCadenceS;
  s.renderCount = renderCount; s.hasParallelCompile = hasParallelCompile; s.zooming = zooming; s.allowShut = allowShut; s.activeMovingTouch = activeMovingTouch;
  if (plan.childIdleWarmCadence(ctx.dev, s)) {
    const z = existing || ensureFn({ staggered: stagger });
    if (z && (!z.isReady() || (typeof z.isSplatReady === 'function' && !z.isSplatReady()))) {
      idleWarmPollS.hasParallelCompile = hasParallelCompile;
      if (plan.idleWarmPoll(ctx.dev, idleWarmPollS)) z.pollReady();
      else z.warmStep(childWarmBudget(ctx));
    }
  }
}

const idleStaggeredBuildS = { hasParallelCompile: false };
/** stepChildLifecycle's idleStagger where a caller gives none (its default, asked then and only then). */
function idleStaggerOf(ctx) {
  idleStaggeredBuildS.hasParallelCompile = ctx.hasParallelCompile;
  return plan.idleStaggeredBuild(ctx.dev, idleStaggeredBuildS);
}

function stepChildLifecycle(ctx, frame, viewKey, existing, ensureFn, wantActive, flagOn, lowTier, tierR, activePlayOrPaint, shut, zooming, activeMovingTouch, needChild = true, allowShutIdle = !shut || activePlayOrPaint, idleStagger = idleStaggerOf(ctx)) {
  // A frozen field has no solver steps to replenish the detail lost on
  // each grid shift. Read the original window, or the parent on a cold load.
  if (frame.args?.paused) {
    if (flagOn && existing?.isActive() && existing.matchesDomain(ctx.currentDomain)) return 'held';
    ctx[viewKey] = null;
    return null;
  }
  if (wantActive) {
    if (shouldDeferColdChild(ctx, existing, activePlayOrPaint, shut, zooming, activeMovingTouch)) {
      if (needChild) startParallelBgChild(ctx, existing, ensureFn);
      ctx[viewKey] = null;
      return 'deferred';
    }
    return needChild ? ensureAndWarmChild(ctx, existing, ensureFn) : null;
  }
  let fadeChild = null;
  if (existing && existing.isActive()) {
    if (!flagOn) { ctx[viewKey] = null; dropDisabledChild(ctx, existing, lowTier, tierR); }
    else fadeChild = existing;
  } else {
    ctx[viewKey] = null;
  }
  warmIdleChild(ctx, existing, ensureFn, !lowTier && flagOn && needChild, allowShutIdle, zooming, activeMovingTouch, idleStagger);
  return fadeChild ? 'fade' : null;
}

/**
 * "Time + Color" with a time reversal (fluid-turn-gl.js): before a frame of the piece is drawn, the picture of the
 * piece with the film in it (ctx.displayDye() gives it from here on), and the zoom window's own ink with the same
 * film laid over and under it (its shownTex()). Where no film is shown both are the fluid's own, and nothing is drawn
 * here. Each picture is drawn on the scratch picture its ink's step keeps (ctx.dyeTmpFbo, the window's dyeTmpFbo),
 * so neither takes memory of its own. The window's is a pass over its ink at the ink's own size: 2.0 ms of a frame at
 * the laptop's size on an M4, 0.4 to 0.6 at the iPad's, 0.1 to 0.2 at a phone's (tools/perf/frame-passes.mjs, Sun 20
 * Dec 2026).
 */
function showTurnFilm(ctx, child, childOn) {
  if (typeof ctx.turnShow !== 'function') return;
  const window = child && typeof child.showFilm === 'function' ? child : null;
  // (no time reversal on this piece: nothing is asked of the graphics)
  if (!ctx.turnWanted()) { if (window) window.showFilm(null, ctx.simTime, false); return; }
  ctx.setPassState();
  const shown = ctx.turnShow();
  const film = shown ? ctx.turnLayer() : null;
  if (window) {
    window.showFilm(film && childOn && window.isActive() ? film : null, ctx.simTime, true);
    ctx.setVp(0, 0);
  }
  ctx.setPassState();
}

function applyChildStep(ctx, viewKey, existing, step, domain, viewState, syncOpts, shut, activePlayOrPaint, activeMovingTouch) {
  if (step === 'fade') {
    ctx[viewKey] = { ...viewState, forceFadeOut: true, synced: true };
    return fadeOutChildWindow(ctx, existing, domain, { ...syncOpts, forceFadeOut: true });
  }
  ctx[viewKey] = { ...viewState, synced: false };
  if (step === 'held') {
    // Keep the latest view for the first step after Play. The plane and
    // sphere already address the retained rect and basis in world space.
    existing.trackPausedCamera?.(viewState);
    return true;
  }
  if (step.isReady()) {
    ctx[viewKey].synced = true;
    return syncReadyChildWindow(ctx, step, domain, syncOpts, shut, activePlayOrPaint, activeMovingTouch);
  }
  return false;
}

function isChildActiveNow(prevActive, raw) {
  return prevActive ? raw > 0.02 : raw > 0.15;
}

function bindHypScreenUniforms(ctx, frame, u, meshMode, meshR, meshYMax, outW, outH, dprScale) {
  const { W, H, cx, cy, Rpx, curDpr, G } = frame;
  const gl = ctx.gl;
  setMeshUniforms(gl, u, cx, cy, W, H, G.deep ? 0 : meshMode, meshR, meshYMax);
  gl.uniform1i(u.uChart, G.chartId);
  gl.uniform4f(u.uUhp, G.y0, G.S, G.cosA, G.sinA);
  gl.uniform1f(u.uRpx, G.deep ? 1 : Rpx);
  gl.uniform1f(u.uDpr, curDpr * dprScale);
  gl.uniform2f(u.uInvPxScale, W / outW, H / outH);
  bindDeepUniforms(gl, u, G);
  bindRadialUniform(gl, u, G);
  if (u.uDomCenter != null) gl.uniform2f(u.uDomCenter, ctx.domCx, ctx.domCy);
  if (u.uDomHalf != null) gl.uniform2f(u.uDomHalf, ctx.domHx, ctx.domHy);
}

/** A colour symmetry's three inks for the painter (color-sym.js, inkBasis): what its applyColorSym3 permutes. */
function bindInkBasis(gl, u, basis) {
  if (!basis) return;
  if (u.uInk != null) gl.uniformMatrix3fv(u.uInk, false, basis.M);
  if (u.uInkInv != null) gl.uniformMatrix3fv(u.uInkInv, false, basis.Minv);
}

function bindCuspDisplay(ctx, u, hasCusps, show = true) {
  const { gl, veil } = ctx;
  if (hasCusps && show) {
    ctx.cuspGL.bindForDisplay(u, 0);
  } else {
    const veiled = veil.on();
    if (u.uCuspCount != null) gl.uniform1i(u.uCuspCount, veiled ? -1 : 0);
    for (let i = 0; i < CUSP_DYE_UNIFORMS.length; i++) {
      const name = CUSP_DYE_UNIFORMS[i];
      if (u[name] != null) gl.uniform1i(u[name], veiled && i === 0 ? veil.attach(gl, 1) : 0);
    }
  }
}

function bindEuclidChartUniforms(ctx, frame, u) {
  if (!u) return;
  const gl = ctx.gl;
  const mat3Scratch = ctx.mat3Scratch;
  const { Ge, euclidChartId, Rpx, curDpr, cx, cy, subtypeE, shut, before } = frame;
  if (u.uEuclidChart != null) gl.uniform1i(u.uEuclidChart, euclidChartId);
  const rpxE = Ge ? Ge.Rpx : Rpx;
  const zoomR = shut && euclidChartId === 2 ? before?.zoomLogDelta || 0 : 0;
  if (u.uZoomLogDelta != null) gl.uniform1f(u.uZoomLogDelta, zoomR);
  if (u.uZoomOffset != null) {
    gl.uniform2f(
      u.uZoomOffset,
      zoomR ? (before.zoomOffsetX || 0) / Math.max(1e-6, rpxE) : 0,
      zoomR ? -(before.zoomOffsetY || 0) / Math.max(1e-6, rpxE) : 0,
    );
  }
  if (u.uRpx != null) gl.uniform1f(u.uRpx, Ge ? Ge.Rpx : Rpx);
  if (u.uDpr != null) gl.uniform1f(u.uDpr, curDpr);
  if (u.uCenter != null) gl.uniform2f(u.uCenter, Ge ? Ge.cx : cx, Ge ? Ge.cy : cy);
  if (u.uEuclidParam != null && Ge) {
    if (euclidChartId === 1) gl.uniform4f(u.uEuclidParam, Ge.projR, 0, 0, 0);
    else if (euclidChartId === 2) gl.uniform4f(u.uEuclidParam, Ge.stereoR, 0, 0, 0);
    else if (euclidChartId === 3) gl.uniform4f(u.uEuclidParam, Ge.ringKappa, Ge.ringMid, 0, 0);
    else gl.uniform4f(u.uEuclidParam, 0, 0, 0, 0);
  }
  if (u.uRiemannT != null) {
    mat3Scratch.set((Ge && Ge.riemannView) || defaultRiemannView(subtypeE || 'wallpaper'));
    gl.uniformMatrix3fv(u.uRiemannT, false, mat3Scratch);
  }
  if (u.uRiemannTPrev != null) {
    const rvPrev = (shut && before && Array.isArray(before.riemannView) && before.riemannView.length === 9)
      ? before.riemannView
      : ((Ge && Ge.riemannView) || defaultRiemannView(subtypeE || 'wallpaper'));
    mat3Scratch.set(rvPrev);
    gl.uniformMatrix3fv(u.uRiemannTPrev, false, mat3Scratch);
  }
}

function recordRenderTransitionsAndMetrics(
  ctx,
  frame,
  simRes,
  dyeRes,
  filterName,
  effBloom,
  childActive,
  childSpan,
  childBlend,
  ppt,
  centerPpt,
  worstPpt,
  source,
  parentWorstPpt = worstPpt,
  simPpt = null
) {
  const { W, H, wPx, hPx, tierR, activeDrs } = frame;
  const { prevRenderInfo, pendingTransitions } = ctx;
  const domainSeq = ctx.domainSeq;
  const cP = prevRenderInfo, area = wPx * hPx, prevArea = cP.wPx * cP.hPx;
  if (ctx.renderCount >= 2 && cP.domainSeq === domainSeq) {
    if (prevArea > 0 && cP.W === W && cP.H === H && Math.max(area / prevArea, prevArea / area) >= 1.20) {
      pendingTransitions.push({ kind: 'render-res', fromPx: `${cP.wPx}x${cP.hPx}`, toPx: `${wPx}x${hPx}`, areaRatio: +(area / prevArea).toFixed(2), tier: tierR, abrupt: false });
    }
    if ((cP.displayFilter && cP.displayFilter !== filterName) || (cP.bloomLevels && cP.bloomLevels !== effBloom)) {
      pendingTransitions.push({ kind: 'quality-switch', fromTier: cP.tier, toTier: tierR, fromFilter: cP.displayFilter, toFilter: filterName, fromBloom: cP.bloomLevels, toBloom: effBloom, abrupt: false });
    }
    if (!cP.childActive && childActive && !pendingTransitions.some((x) => x && x.kind === 'child-init')) {
      pendingTransitions.push({ kind: 'child-init', tier: tierR, prevBlend: +cP.childBlend.toFixed(3), toBlend: +childBlend.toFixed(3), initial: ctx.rendersSinceDomain <= 45, abrupt: false });
    } else if (cP.childActive && !childActive) {
      const trKind = cP.childBlend > 0.15 ? 'child-drop' : 'child-exit';
      if (!pendingTransitions.some((x) => x && x.kind === trKind)) {
        pendingTransitions.push({ kind: trKind, tier: tierR, prevBlend: +cP.childBlend.toFixed(3), abrupt: false });
      }
    }
  }
  Object.assign(cP, { W, H, wPx, hPx, dyeRes, simRes, tier: tierR, displayFilter: filterName, bloomLevels: effBloom, drsScale: activeDrs, childActive, childBlend, domainSeq });

  const pWorst = Number.isFinite(parentWorstPpt) && parentWorstPpt > 0 ? parentWorstPpt : worstPpt;
  const blendClamped = Math.max(0, Math.min(1, Number.isFinite(childBlend) ? childBlend : 0));
  const effWorstForSim = childActive ? (pWorst + (worstPpt - pWorst) * blendClamped) : worstPpt;
  const rawDpr = Number.isFinite(frame.args && frame.args.dpr) && frame.args.dpr > 0 ? frame.args.dpr : frame.curDpr;
  const canvasUpscale = frame.curDpr > 0 ? Math.max(1, rawDpr / frame.curDpr) : 1;
  const child = ctx.currentDomain.kind === 'H' ? ctx.hypZoomGL : ctx.currentDomain.kind === 'S' ? ctx.sphereZoomGL : ctx.zoomGL;
  ctx.lastFidelityMetrics = {
    dyeReprojections: child?.dyeReprojections?.() ?? 0,
    ppt,
    centerPpt,
    worstPpt,
    parentWorstPpt: pWorst,
    simPpt: simPpt ?? effWorstForSim * (dyeRes / Math.max(32, simRes)),
    canvasUpscale,
    simRes,
    dyeRes,
    drsScale: activeDrs,
    canvasW: wPx,
    canvasH: hPx,
    displayFilter: filterName,
    bloomLevels: effBloom,
    tier: tierR,
    childActive,
    childSpan,
    childBlend,
    wPx,
    hPx,
    source,
  };
}

// (what the sphere's levers read, filled before each call. The knob and the flag of the low level are read at every
//  call: reading either does nothing else, see src/plan-fluid-render.js)
const sphereLowTierS = { stepRateKnob: undefined, perfGovernor: undefined, useBilinear: 0 };
const sphereChildEnterS = { chart: 'disc', zoom: 1, parentGridS: null, lowTierS: false, sphereFlagOn: false, SPHERE_CHILD_PPT_THRESHOLD };
const sphereChildEnterOut = { enterPptS: 0, wantSphereEnter: false };
const warmAfterFramesS = { zooming: false, shut: false, activePlayOrPaint: false, activeMovingTouch: false, renderCount: 0, hasParallelCompile: false };
const sphereParentUnderChildS = { sphereChildOn: false, sphereZoomGL: false, sphereZoomActive: false, sphereBlendEff: 0, tierR: 0, shutFilter: 0 };
const sphereParentUnderChildOut = { sphereParentTier: 0, sphereParentFilter: 0 };
export function renderSphericalBranch(ctx, frame) {
  const {
    W, H, wPx, hPx, curDpr, chart, zoom, dark, picToDom, before,
    useBilinear, tierR, zooming, shut, nTaps, shutOpen, turnVal, shutFilter,
    bloomLevels, mAlphaR,
  } = frame;
  const { prevRenderInfo, pendingTransitions } = ctx;
  const currentDomain = ctx.currentDomain;
  const renderCount = ctx.renderCount;
  const activeMovingTouch = ctx.activeMovingTouch;
  const simTime = ctx.simTime;

  ctx.lastSceneTex = null;
  ctx.shockActive = false;
  ctx.shockStrength = 0;
  const sg = ctx.ensureSphereGL();
  if (!sg || (typeof sg.isReady === 'function' && !sg.isReady())) return false;
  const fitW = frame.args && frame.args.fitW ? frame.args.fitW : W;
  const Gs = sphereChartGeom(chart, W, H, picToDom && picToDom.peircePan, zoom, fitW);
  const cx = frame.args && frame.args.cx !== undefined ? frame.args.cx : Gs.cx;
  const cy = frame.args && frame.args.cy !== undefined ? frame.args.cy : Gs.cy;
  const Rpx = frame.args && frame.args.Rpx !== undefined ? frame.args.Rpx : Gs.Rpx;
  const sLow = sphereLowTierS;
  sLow.stepRateKnob = ctx.readKnob('fluid.stepRate'); sLow.perfGovernor = flag('perf.governor'); sLow.useBilinear = useBilinear;
  const lowTierS = plan.sphereLowTier(ctx.dev, sLow);
  const spPlan = computeSphereChildPlan(chart, {
    W,
    H,
    zoom,
    peircePan: picToDom && picToDom.peircePan,
    view: picToDom && picToDom.view,
    Gs,
  });
  const activePlayOrPaint = !!(frame.playing || frame.painting);
  const pptGridOptsS = {
    W, H, fitW, zoom, dpr: curDpr, dyeRes: 2 * (sg.dyeFaceRes || ctx.SPHERE_DYE_FACE_RES),
    dyeFaceRes: sg.dyeFaceRes || ctx.SPHERE_DYE_FACE_RES,
    peircePan: picToDom && picToDom.peircePan, view: picToDom && picToDom.view,
  };
  const parentGridS = computeViewportPptGrid(currentDomain, chart, pptGridOptsS);
  let sphereChildOn = false;
  const sphereFlagOn = !!flag('fluid.sphereZoom') && !frame.overlay;
  const existingSphereZoom = ctx.sphereZoomGL;
  const sphereWasActive = !!(existingSphereZoom && existingSphereZoom.isActive());
  const sEnter = sphereChildEnterS;
  sEnter.chart = chart; sEnter.zoom = zoom; sEnter.parentGridS = parentGridS; sEnter.lowTierS = lowTierS; sEnter.sphereFlagOn = sphereFlagOn;
  const { enterPptS, wantSphereEnter } = plan.sphereChildEnter(ctx.dev, sEnter, sphereChildEnterOut);
  const sStep = stepChildLifecycle(
    ctx, frame, 'lastViewS', existingSphereZoom, ctx.ensureSphereZoomGL,
    wantSphereEnter || (sphereFlagOn && !lowTierS && sphereWasActive), sphereFlagOn,
    lowTierS, tierR, activePlayOrPaint, shut, zooming, activeMovingTouch || !!frame.movingTouch, true, !shut,
  );
  if (sStep === 'deferred') {
    const szCur = ctx.sphereZoomGL;
    sphereChildOn = !!(szCur && szCur.isActive());
  } else if (sStep) {
    const isFade = sStep === 'fade';
    const prevBlurTravel = (shut && ctx.lastFlowTaps && Number.isFinite(ctx.lastFlowTaps.tentTravel)) ? ctx.lastFlowTaps.tentTravel : 0;
    const playShutSuppress = !isFade && !!(frame.playing && !frame.painting && prevBlurTravel > 6.5 && typeof sStep.isShutFaded === 'function' && sStep.isShutFaded());
    const sSuppress = (!isFade && !activePlayOrPaint && (
      frame.nTaps >= 8 || frame.mAlphaR >= 0.85
      || !!(typeof sStep.isSuppressed === 'function' && sStep.isSuppressed() && (frame.nTaps >= 6 || frame.mAlphaR > 0.45))
    )) || playShutSuppress;
    sphereChildOn = applyChildStep(
      ctx, 'lastViewS', existingSphereZoom, sStep, currentDomain,
      { B: spPlan.B, wantHalfR: spPlan.wantHalfR, zoom, parentPpt: parentGridS.worstPpt, ...(isFade ? null : { forceFadeOut: false }), suppress: isFade ? false : sSuppress },
      {
        B: spPlan.B, wantHalfR: spPlan.wantHalfR, zoom, parentPpt: enterPptS,
        parentVelTex: typeof sg.velTex === 'function' ? sg.velTex() : null,
        parentDyeTex: typeof sg.dyeTex === 'function' ? sg.dyeTex() : null,
        simTime, dt: ctx.lastStepDt, ...(isFade ? null : { suppress: sSuppress }), dyeOnly: ctx.dyeOnly,
      },
      shut, activePlayOrPaint, activeMovingTouch,
    );
  }
  const sWarm = warmAfterFramesS;
  sWarm.zooming = zooming; sWarm.shut = shut; sWarm.activePlayOrPaint = activePlayOrPaint; sWarm.activeMovingTouch = activeMovingTouch; sWarm.renderCount = renderCount; sWarm.hasParallelCompile = ctx.hasParallelCompile;
  if (plan.warmAfterFrames(ctx.dev, sWarm) && typeof sg.warmStep === 'function') {
    sg.warmStep(ctx.hasParallelCompile && !ctx.dev.isPhone ? 2 : 1);
  }

  const sphereZoomGL = ctx.sphereZoomGL;
  const sphereBlendEff = (sphereZoomGL && sphereZoomGL.isActive())
    ? (typeof sphereZoomGL.effectiveBlendWeight === 'function' ? sphereZoomGL.effectiveBlendWeight() : sphereZoomGL.blendWeight())
    : 0;
  const preGridS = (sphereChildOn && sphereZoomGL && sphereZoomGL.isActive() && isChildActiveNow(prevRenderInfo.childActive, sphereBlendEff))
    ? computeViewportPptGrid(currentDomain, chart, {
        ...pptGridOptsS,
        sphereChild: {
          active: true,
          B: (typeof sphereZoomGL.basis === 'function' ? sphereZoomGL.basis() : null) || (ctx.lastViewS ? ctx.lastViewS.B : spPlan.B),
          halfR: sphereZoomGL.halfR(),
          dyeRes: sphereZoomGL.dyeRes,
          blendWeight: sphereBlendEff,
        },
      })
    : parentGridS;
  const shockPlanS = planShockForFrame(ctx, frame, preGridS.centerPpt);
  const sp = shockPlanS.active ? ctx.ensureShockPass() : null;
  const bp = (bloomLevels > 0 && flag('fluid.bloom')) ? ctx.ensureBloomPass() : null;
  let bloomActive = false;
  let shockActive = false;
  if (shockPlanS.active && sp) {
    if (bp) bloomActive = !!bp.ensureTargets(wPx, hPx);
    shockActive = !!sp.beginScene(wPx, hPx, { forceSync: shockForceSyncNow(ctx, frame) });
    if (!shockActive) {
      bloomActive = !!(bp && bp.beginScene(wPx, hPx));
    }
  } else {
    bloomActive = !!(bp && bp.beginScene(wPx, hPx));
  }
  const targetFbo = shockActive ? sp.sceneFbo() : (bloomActive ? bp.sceneFbo() : null);
  // (the window's isActive() is asked wherever there is a window: it reads the window's state and does nothing else)
  const sParent = sphereParentUnderChildS;
  sParent.sphereChildOn = sphereChildOn; sParent.sphereZoomGL = !!sphereZoomGL; sParent.sphereZoomActive = !!sphereZoomGL && sphereZoomGL.isActive();
  sParent.sphereBlendEff = sphereBlendEff; sParent.tierR = tierR; sParent.shutFilter = shutFilter;
  const { sphereParentTier, sphereParentFilter } = plan.sphereParentUnderChild(frame.devNow, sParent, sphereParentUnderChildOut);
  const ok = sg.render({
    wPx,
    hPx,
    W,
    H,
    fitW,
    cx,
    cy,
    Rpx,
    chart,
    zoom,
    dark,
    jets: frame.args?.jets,
    picToDom,
    before,
    nTaps,
    open: shutOpen,
    exposed: shut ? frameShutStep(frame) : 0,
    shutter: frame.shutFrames,
    stepBeforePx: frame.stepBeforePx,
    turn: turnVal,
    filter: sphereParentFilter,
    simTime,
    targetFbo,
    tier: sphereParentTier,
    overlay: !!frame.overlay,
  });
  ctx.lastFlowTaps = (ok && shut && typeof sg.lastBlurStats === 'function') ? sg.lastBlurStats() : null;
  ctx.stepNowPx = ctx.lastFlowTaps && ctx.lastFlowTaps.stepPx > 0 ? ctx.lastFlowTaps.stepPx : 0;
  let sphereComposited = false;
  if (ok && sphereChildOn && sphereZoomGL && sphereZoomGL.isActive() && sphereZoomGL.blendWeight() > 0.002) {
    const curTravelPx = (shut && ctx.lastFlowTaps && Number.isFinite(ctx.lastFlowTaps.tentTravel)) ? ctx.lastFlowTaps.tentTravel : 0;
    sphereComposited = !!sphereZoomGL.composite({
      targetFbo: targetFbo ? targetFbo.fbo : null,
      wPx,
      hPx,
      W,
      H,
      fitW,
      cx,
      cy,
      Rpx,
      curDpr,
      chart,
      zoom,
      dark,
      jets: frame.args?.jets,
      picToDom,
      simTime,
      filter: shutFilter,
      open: shutOpen,
      motionAlpha: mAlphaR,
      nTaps,
      travelPx: curTravelPx,
      activePlay: !!frame.playing,
      dyeOnly: ctx.dyeOnly,
    });
    ctx.setVp(0, 0);
    // The zoom child is laid over the parent after the parent's shutter and has none of its own (fluid-sphere-zoom-gl.js,
    // composite): where it covers, fast drags or Play shutter travel fade it out smoothly via sphereShutFade.
    if (shut && ctx.lastFlowTaps) {
      const wChild = typeof sphereZoomGL.effectiveBlendWeight === 'function' ? sphereZoomGL.effectiveBlendWeight() : sphereZoomGL.blendWeight();
      ctx.lastFlowTaps = { ...ctx.lastFlowTaps, sharpChild: sphereComposited ? Math.max(0, Math.min(1, Number(wChild) || 0)) : 0 };
    }
  }
  let shockTexS = null;
  if (ok && shockActive && sp) {
    const V = (picToDom && picToDom.view) || IDENTITY_MAT3;
    const Vt = [V[0], V[3], V[6], V[1], V[4], V[7], V[2], V[5], V[8]];
    sp.renderVelocityS({
      velCubeTex: typeof sg.velTex === 'function' ? sg.velTex() : null,
      peirceLutTex: typeof sg.peirceLutTex === 'function' ? sg.peirceLutTex() : null,
      usePeirceLut: typeof sg.usePeirceLut === 'function' ? sg.usePeirceLut() : 0,
      peircePan: [Gs.ox, Gs.oy],
      sphereChart: Gs.chartId,
      sphereScale: Gs.S,
      center: [cx, cy],
      rpx: Rpx,
      dpr: curDpr,
      size: [W, H],
      picToDom: Vt,
      forceSync: shockForceSyncNow(ctx, frame),
    });
    shockTexS = sp.apply({
      wPx,
      hPx,
      strength: shockPlanS.strength,
      iters: shockPlanS.iters,
      maxRadius: shockPlanS.maxRadius,
      tensorScale: shockPlanS.tensorScale,
      targetFbo: bloomActive ? undefined : null,
    });
    ctx.setVp(0, 0);
  }
  if (ok && bloomActive) {
    bp.endAndComposite({
      dark, wPx, hPx, levels: bloomLevels, motionAlpha: mAlphaR, paintShine: ctx.paintShine,
      fast: isFastBloom(ctx, frame, sphereChildOn),
      ...(shockTexS ? { sceneTex: shockTexS } : null),
    });
    ctx.lastSceneTex = shockTexS || bp.sceneTex();
  } else if (ok && shockTexS) {
    ctx.lastSceneTex = shockTexS;
  }
  ctx.shockActive = !!(ok && shockActive && shockTexS);
  ctx.shockStrength = ctx.shockActive ? shockPlanS.strength : 0;
  if (ok && !shut && !zooming && !activeMovingTouch && renderCount >= 2 && typeof sg.warmStep === 'function' && typeof sg.isTentReady === 'function' && !sg.isTentReady()) {
    sg.warmStep(ctx.hasParallelCompile && !ctx.dev.isPhone ? 2 : 1);
  }
  const sChildBlendRaw = (ok && sphereChildOn && sphereComposited && sphereZoomGL && sphereZoomGL.isActive())
    ? (typeof sphereZoomGL.effectiveBlendWeight === 'function' ? sphereZoomGL.effectiveBlendWeight() : sphereZoomGL.blendWeight())
    : 0;
  const sChildActive = !!(sphereChildOn && sphereComposited && sphereZoomGL && sphereZoomGL.isActive() && isChildActiveNow(prevRenderInfo.childActive, sChildBlendRaw));
  const lastViewS = ctx.lastViewS;
  // The cube can change size during this draw. Reuse the parent measurement
  // at its new scale without changing the plan that selected the zoom patch.
  const faceRes = sg.dyeFaceRes || ctx.SPHERE_DYE_FACE_RES;
  const fidelityGridS = sChildActive
    ? computeViewportPptGrid(currentDomain, chart, {
        ...pptGridOptsS, dyeFaceRes: faceRes,
        sphereChild: {
          active: true,
          B: (typeof sphereZoomGL.basis === 'function' ? sphereZoomGL.basis() : null) || (lastViewS ? lastViewS.B : spPlan.B),
          halfR: sphereZoomGL.halfR(),
          dyeRes: sphereZoomGL.dyeRes,
          blendWeight: sChildBlendRaw,
        },
      })
    : parentGridS;
  const sFilterName = useBilinear ? 'bilinear' : 'catmull';
  const sEffBloom = bloomActive ? bloomLevels : 0;
  const sChildBlend = sChildActive ? sChildBlendRaw : 0;
  const sDyeRes = 2 * faceRes;
  const sSimRes = 2 * (sg.simFaceRes || ctx.SPHERE_SIM_FACE_RES);
  recordRenderTransitionsAndMetrics(
    ctx,
    frame,
    sSimRes,
    sDyeRes,
    sFilterName,
    sEffBloom,
    sChildActive,
    sChildActive ? 2 * sphereZoomGL.halfR() : 0,
    sChildBlend,
    fidelityGridS.worstPpt,
    fidelityGridS.centerPpt,
    fidelityGridS.worstPpt,
    'fluid-s'
  );
  ctx.lastFidelityMetrics.regionPpt = regionPpt(fidelityGridS.samples, frame.W, frame.H);
  ctx.lastFidelityMetrics.dyeFootprintCssPx = sChildActive
    ? fidelityGridS.dyeFootprintCssPx
    : parentGridS.dyeFootprintCssPx * pptGridOptsS.dyeFaceRes / faceRes;
  ctx.setVp(wPx, hPx);
  ctx.setLastWritten(null, false);
  return ok;
}

// A plane step moves a point p by the velocity b + 2 k J p, where J is
// a quarter turn. Average the dot product across the viewport in CSS
// pixels. About its centre the cross terms vanish and the mean squared
// radius is (W² + H²)/12. This also covers a ring rotating in the plane.
function trackPlaneTravel(ctx, frame, X) {
  const { W, H, cx, cy, scaleE, euclidChartId, stepBeforePx } = frame;
  const omega = 2 * X.k;
  const x = scaleE * X.br - omega * (cy - H / 2);
  const y = scaleE * X.bi + omega * (W / 2 - cx);
  const spin = omega * Math.sqrt((W * W + H * H) / 12);
  const p = ctx.lastPlaneFlow;
  let along = 0;
  if (stepBeforePx > 0 && p.at === ctx.renderCount - 1 && p.domain === ctx.domainSeq && p.chart === euclidChartId) {
    const dot = x * p.x + y * p.y + spin * p.spin;
    if (dot > 0) {
      const scale = Math.sqrt((x * x + y * y + spin * spin) * (p.x * p.x + p.y * p.y + p.spin * p.spin));
      const alignment = dot / scale;
      if (alignment > 1e-12) along = alignment >= 1 - 1e-12 ? stepBeforePx : alignment * stepBeforePx;
    }
  }
  p.at = ctx.renderCount;
  p.domain = ctx.domainSeq;
  p.chart = euclidChartId;
  p.x = x; p.y = y; p.spin = spin;
  return along;
}

// (what the flat picture's levers read, filled before each call)
const flatLowTierS = { stepRateKnob: undefined, perfGovernor: undefined, useBilinear: 0 };
const euclidChildEnterS = {
  euclidChartId: 0, CHILD_PPT_THRESHOLD, ringOffscreen: false, zoom: 1, currentDomain: null, wantSpan: 0, eMax: 0, parentGridE: null, lowTierE: false,
};
const euclidChildEnterOut = { canChildE: false, canStayChildE: false, wantChildE: false };
const flatFlowBudgetS = { currentDomain: null, flowXE: null, tapCap: 0, tierR: 0, displayFilterKnob: undefined, lowTierE: false };
const flatFlowBudgetOut = { rosetteTouchSpin: false, kTaps: 0, isTouch: false };
const flatFlowTapsS = { tentTravelE: 0, fastTouchShut: false, rosetteTouchSpin: false, FLOW_MAX_TAPS, planE: null, currentDomain: null, flowTravelE: 0 };
const flatFlowTapsOut = { n1: 0, n2: 0, useJitE: false, few: false };
const chartShutterTapsS = { tapCap: 0, tierR: 0, displayFilterKnob: undefined, lowTierE: false, warm: false, nTaps: 0, chartTravelPx: 0, stepPx: 0 };
const chartShutterTapsOut = { cTaps: 0, cNoJit: false };
export function renderEuclideanBranch(ctx, frame, out) {
  const {
    args, W, H, wPx, hPx, cx, cy, Rpx, curDpr, scaleE, chart, zoom, Ge, euclidChartId, subtypeE,
    picToDom, dark, before, useBilinear, zooming, shut, nTaps, shutOpen, turnVal, shutFilter,
  } = frame;
  const gl = ctx.gl;
  const currentDomain = ctx.currentDomain;
  const { prevRenderInfo, pendingTransitions } = ctx;
  const renderCount = ctx.renderCount;
  const activeMovingTouch = ctx.activeMovingTouch;
  const simTime = ctx.simTime;
  const DYE_RES = ctx.DYE_RES;

  const Vi = (picToDom && picToDom.Vi) || IDENTITY_MAT3;
  const eLow = flatLowTierS;
  eLow.stepRateKnob = ctx.readKnob('fluid.stepRate'); eLow.perfGovernor = flag('perf.governor'); eLow.useBilinear = useBilinear;
  const lowTierE = plan.flatLowTier(ctx.dev, eLow);
  const eMax = Math.max(
    Math.hypot(currentDomain.e1[0], currentDomain.e1[1]),
    Math.hypot(currentDomain.e2[0], currentDomain.e2[1])
  );
  let camX = Vi[2];
  let camY = Vi[5];
  let wantSpan;
  if (euclidChartId === 3) {
    // A turn still spans the whole strip when magnified. Keep one full
    // dye period and the full strip height in the child, fixed to the ink.
    // Even at the 3% snap hysteresis limit, both fit inside its inner 85%.
    camX = camY = 0;
    wantSpan = 1.25 * eMax;
  } else if (euclidChartId === 2 && Ge) {
    const wMax = 1.5 * (Ge.stereoR || 2.1);
    const parentDx = eMax / Math.max(64, DYE_RES);
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, maxSc = 0, cnt = 0;
    for (let iy = 0; iy < 5; iy++) {
      const sy = ((iy + 0.5) / 5) * H;
      for (let ix = 0; ix < 5; ix++) {
        const sx = ((ix + 0.5) / 5) * W;
        const unp = unprojectEuclid(Ge, sx, sy);
        if (!unp || !unp.p) continue;
        const sc = euclidScaleAt(Ge, unp.p);
        if (parentDx * sc * curDpr <= 1.15) continue;
        let px = unp.p[0], py = unp.p[1];
        const pl = Math.hypot(px, py);
        if (pl > wMax && pl > 1e-6) { px *= wMax / pl; py *= wMax / pl; }
        const xmX = Vi[0] * px + Vi[1] * py + Vi[2];
        const xmY = Vi[3] * px + Vi[4] * py + Vi[5];
        if (xmX < minX) minX = xmX; if (xmX > maxX) maxX = xmX;
        if (xmY < minY) minY = xmY; if (xmY > maxY) maxY = xmY;
        if (sc > maxSc) maxSc = sc;
        cnt++;
      }
    }
    if (cnt > 0) {
      camX = 0.5 * (minX + maxX);
      camY = 0.5 * (minY + maxY);
      const boxSpan = Math.max(maxX - minX, maxY - minY);
      const minBoxSpan = 0.35 * (Math.hypot(W, H) / Math.max(1e-4, maxSc));
      wantSpan = Math.max(0.25, Math.max(boxSpan, minBoxSpan) * 1.06);
    } else {
      const uc = unprojectEuclid(Ge, cx, cy);
      if (uc && uc.z) {
        let px = uc.z[0], py = uc.z[1];
        const pl = Math.hypot(px, py);
        if (pl > wMax && pl > 1e-6) { px *= wMax / pl; py *= wMax / pl; }
        camX = Vi[0] * px + Vi[1] * py + Vi[2];
        camY = Vi[3] * px + Vi[4] * py + Vi[5];
      }
      const cScale = (uc && uc.z && euclidScaleAt(Ge, uc.z)) || ((2 * Rpx) / Math.max(1e-4, Ge.stereoR || 2.1));
      wantSpan = Math.max(0.25, Math.min(eMax * 0.92, (0.75 * Math.hypot(W, H)) / Math.max(1e-4, cScale)));
    }
  } else {
    const rotT = currentDomain.rosette ? 1 : Math.min(1, Math.max(0, (Math.abs(Vi[1]) - 0.02) / 0.12));
    const spanCoef = 1.12 * Math.max(W, H) * (1 - rotT) + 1.06 * Math.hypot(W, H) * rotT;
    const rawWantSpan = spanCoef / Math.max(1e-4, scaleE);
    wantSpan = euclidChartId === 0
      ? (currentDomain.rosette ? Math.min(eMax * 0.91, rawWantSpan) : rawWantSpan)
      : Math.max(0.25, Math.min(eMax * 0.92, (0.75 * Math.hypot(W, H)) / Math.max(1e-4, Ge ? Ge.originScale : scaleE)));
  }
  const pptGridOptsE = {
    W, H, zoom, dpr: curDpr, dyeRes: DYE_RES, cx, cy, Rpx, scaleE,
    subtype: subtypeE, cellScale: args.cellScale || 1, riemannView: args.riemannView, Vi,
  };
  const parentGridE = computeViewportPptGrid(currentDomain, chart, pptGridOptsE);
  const activePlayOrPaintE = !!(frame.playing || frame.painting);
  const ringR0 = (euclidChartId === 3 && Ge) ? (Ge.ringMid * Math.exp(-(currentDomain.stripHalf || 1.5) / Math.max(1e-4, Ge.ringKappa))) : 0;
  const ringOffscreen = euclidChartId === 3 && ringR0 > 0.5 * Math.hypot(W, H);
  // (the lever's two runs had these two lines between them: they ask the window and nothing the lever reads, so they
  //  follow it)
  const sEnterE = euclidChildEnterS;
  sEnterE.euclidChartId = euclidChartId; sEnterE.ringOffscreen = ringOffscreen; sEnterE.zoom = zoom; sEnterE.currentDomain = currentDomain;
  sEnterE.wantSpan = wantSpan; sEnterE.eMax = eMax; sEnterE.parentGridE = parentGridE; sEnterE.lowTierE = lowTierE;
  const { canChildE, canStayChildE, wantChildE } = plan.euclidChildEnter(ctx.dev, sEnterE, euclidChildEnterOut);
  const existingZoomGL = ctx.zoomGL;
  const zoomWasActive = !!(existingZoomGL && existingZoomGL.isActive());
  let zoomChildOn = false;
  const eStep = stepChildLifecycle(
    ctx, frame, 'lastViewE', existingZoomGL, ctx.ensureZoomGL,
    wantChildE || (!lowTierE && zoomWasActive && canStayChildE), true,
    lowTierE, frame.tierR, activePlayOrPaintE, shut, zooming, activeMovingTouch || !!frame.movingTouch,
    !!(existingZoomGL || canChildE), !shut || activePlayOrPaintE, true,
  );
  if (eStep === 'deferred') {
    const zgCur = ctx.zoomGL;
    if (zgCur && zgCur.isActive()) {
      const rc = zgCur.rect(), halfS = 0.5 * rc.span;
      zoomChildOn = rc.span > 0
        && wantSpan <= rc.span * 0.98
        && Math.abs(camX - (rc.originX + halfS)) + 0.5 * wantSpan <= halfS
        && Math.abs(camY - (rc.originY + halfS)) + 0.5 * wantSpan <= halfS;
    }
  } else if (eStep) {
    const isFadeE = eStep === 'fade';
    const eSuppress = !isFadeE && euclidChartId === 2 && !activePlayOrPaintE && shut && frame.stepBeforePx >= 120;
    zoomChildOn = applyChildStep(
      ctx, 'lastViewE', existingZoomGL, eStep, currentDomain,
      { camX, camY, wantSpan, zoom, forceFadeOut: false, ...(isFadeE ? null : { suppress: eSuppress }) },
      { camX, camY, wantSpan, zoom, parentVelTex: ctx.velFbo.read, parentDyeTex: ctx.shownDye(), parentDyeRes: DYE_RES, simTime, dt: ctx.lastStepDt, ...(isFadeE ? null : { suppress: eSuppress }) },
      shut, activePlayOrPaintE, activeMovingTouch,
    );
  }

  if (euclidChartId === 3 && zoomChildOn) {
    // A flat-strip window may still be fading out after a chart switch.
    const rc = ctx.zoomGL.rect();
    zoomChildOn = eMax < 0.85 * rc.span && Math.abs(rc.originY + 0.5 * rc.span) + currentDomain.stripHalf <= 0.425 * rc.span;
  }
  const zoomGL = ctx.zoomGL;
  showTurnFilm(ctx, zoomGL, zoomChildOn);
  const eChildBlendRaw = (zoomChildOn && zoomGL && zoomGL.isActive()) ? zoomGL.blendWeight() : 0;
  const eChildActive = !!(zoomChildOn && zoomGL && zoomGL.isActive() && isChildActiveNow(prevRenderInfo.childActive, eChildBlendRaw));
  const fidelityGridE = eChildActive
    ? computeViewportPptGrid(currentDomain, chart, {
        ...pptGridOptsE,
        euclidChild: { active: true, ...zoomGL.rect(), dyeRes: zoomGL.dyeRes, blendWeight: zoomGL.blendWeight() },
      })
    : parentGridE;
  beginTwoDBloomScene(ctx, frame, out, !!(currentDomain.frieze || currentDomain.rosette || euclidChartId !== 0 || frame.overlay), fidelityGridE.centerPpt);

  const invE = currentDomain.inv;
  const invPxX = W / wPx;
  const invPxY = H / hPx;
  const sx = invPxX / scaleE;
  const ox = -cx / scaleE;
  const sy = invPxY / scaleE;
  const oy = (cy - H) / scaleE;
  const ax = invE[0] * Vi[0] + invE[1] * Vi[3];
  const ay = invE[0] * Vi[1] + invE[1] * Vi[4];
  const at = invE[0] * Vi[2] + invE[1] * Vi[5];
  const bx = invE[2] * Vi[0] + invE[3] * Vi[3];
  const by = invE[2] * Vi[1] + invE[3] * Vi[4];
  const bt = invE[2] * Vi[2] + invE[3] * Vi[5];
  const skipSymFold = !!(flag('fluid.fusePasses') && !currentDomain.frieze);
  const displayEP = ctx.displayEP;
  const mainOutFbo = out.shockActive ? out.shockPassRef.sceneFbo().fbo : (out.bloomActive ? out.bloomPassRef.sceneFbo().fbo : null);
  if (out.shockActive && out.shockPassRef) {
    out.shockVelFn = () => out.shockPassRef.renderVelocityE({
      velTex: ctx.velFbo?.read?.tex || null,
      center: [Ge ? Ge.cx : cx, Ge ? Ge.cy : cy],
      size: [W, H],
      scaleE,
      vi0: [Vi[0], Vi[1], Vi[2]],
      vi1: [Vi[3], Vi[4], Vi[5]],
      inv: currentDomain.inv,
      frieze: currentDomain.frieze,
      stripHalf: currentDomain.stripHalf || 0,
      rpx: Ge ? Ge.Rpx : Rpx,
      euclidChart: euclidChartId,
      euclidParam: euclidChartId === 1 ? [Ge.projR, 0, 0, 0] : euclidChartId === 2 ? [Ge.stereoR, 0, 0, 0] : euclidChartId === 3 ? [Ge.ringKappa, Ge.ringMid, 0, 0] : [0, 0, 0, 0],
      riemannT: (Ge && Ge.riemannView) || defaultRiemannView(subtypeE || 'wallpaper'),
      forceSync: shockForceSyncNow(ctx, frame),
    });
  }

  let canFlowBlurE = false;
  let flowXE = null;
  let flowTravelE = 0;
  let shutOpenE = shutOpen;
  let latticeE = null;
  let sweepStepsE = Infinity;     // (how many steps of a turn the caps below let a frame's exposure sweep, its soft end too)
  if (euclidChartId === 0 && shut && frame.useFastShutter && before && before.Vi && picToDom && picToDom.Vi) {
    const Vp = before.Vi;
    const detV = Vi[0] * Vi[4] - Vi[1] * Vi[3];
    if (Number.isFinite(detV) && Math.abs(detV) > 1e-12) {
      const invD = 1 / detV;
      const iv0 = Vi[4] * invD, iv1 = -Vi[1] * invD, iv2 = -(Vi[4] * Vi[2] - Vi[1] * Vi[5]) * invD;
      const iv3 = -Vi[3] * invD, iv4 = Vi[0] * invD, iv5 = -(-Vi[3] * Vi[2] + Vi[0] * Vi[5]) * invD;
      const c = iv0 * Vp[0] + iv1 * Vp[3];
      const s = iv3 * Vp[0] + iv4 * Vp[3];
      const tx = iv0 * Vp[2] + iv1 * Vp[5] + iv2;
      const ty = iv3 * Vp[2] + iv4 * Vp[5] + iv5;
      const candX = eLog([c, s, tx, ty], 1.0);
      if (candX && Number.isFinite(candX.k + candX.br + candX.bi)) {
        flowXE = candX;
        const rotSweep = Math.abs(2 * (flowXE.k || 0) * shutOpenE);
        // Rosettes use the same angular sweep budget as the other Euclidean surfaces so fast spins keep
        // their soft-ended tent (otherwise 0.45*2pi/nRos cuts off blurSteps ~ 1 on 6• and leaves ghosts).
        const maxRotSweep = 1.85;
        if (rotSweep > maxRotSweep) {
          shutOpenE *= maxRotSweep / rotSweep;
        }
        sweepStepsE = maxRotSweep / Math.max(1e-6, Math.abs(2 * (flowXE.k || 0)));
        flowTravelE = eMaxTravelPx(flowXE, shutOpenE, W, H, cx, cy, scaleE);
        if (flowTravelE >= 0.75 && ctx.ensureFlowPlaneFastP() && ctx.ensureShutFbos(wPx, hPx)) {
          if (!currentDomain.rosette && currentDomain.e1) {
            const e1 = currentDomain.e1, e2 = currentDomain.e2;
            const v1 = [scaleE * (iv0 * e1[0] + iv1 * e1[1]), scaleE * (iv3 * e1[0] + iv4 * e1[1])];
            // Friezes are 1D-periodic along e1 only; passing e2 (strip height) caused mode=2 vertical wrapping
            // of blank top/bottom margins back into the colored strip during horizontal scroll.
            const v2 = (!currentDomain.frieze && e2)
              ? [scaleE * (iv0 * e2[0] + iv1 * e2[1]), scaleE * (iv3 * e2[0] + iv4 * e2[1])]
              : null;
            latticeE = buildPlaneLattice(v1, v2);
          }
          canFlowBlurE = true;
        }
      }
    }
  } else if (euclidChartId === 3 && Ge && shut && frame.useFastShutter && before && before.Vi && picToDom && picToDom.Vi) {
    const Vp = before.Vi;
    if (Math.abs(Vi[0] - Vp[0]) < 1e-6 && Ge.ringKappa > 0) {
      const dTh = (Vp[2] - Vi[2]) / ((Vi[0] || 1) * Ge.ringKappa);
      if (Number.isFinite(dTh)) {
        const ringR1 = Ge.ringMid * Math.exp((currentDomain.stripHalf || 1.5) / Ge.ringKappa);
        flowXE = { k: -0.5 * dTh, br: 0, bi: 0 };
        const rotSweep = Math.abs(dTh * shutOpenE);
        if (rotSweep > 1.85) shutOpenE *= 1.85 / rotSweep;
        sweepStepsE = 1.85 / Math.max(1e-6, Math.abs(dTh));
        flowTravelE = Math.abs(dTh) * ringR1 * shutOpenE;
        if (flowTravelE >= 0.75 && ctx.ensureFlowPlaneFastP() && ctx.ensureShutFbos(wPx, hPx)) {
          canFlowBlurE = true;
        }
      }
    }
  }

  const shownDyeObjE = ctx.displayDye();
  // The zoom patch only covers a finite part of the plane. At infinity
  // even the lean pass needs the parent tile's coarsest mip levels.
  const poleMip = euclidChartId === 2 && subtypeE === 'wallpaper' &&
    (Ge.riemannView[8] < 0.75 || (shut && before?.riemannView?.[8] < 0.75));
  const canMipE = euclidChartId === 2 && (poleMip || (!zoomChildOn && frame.tierR < 2)) &&
    shownDyeObjE?.tex && typeof gl.generateMipmap === 'function' && gl.LINEAR_MIPMAP_LINEAR;
  const linMipObjE = canMipE && !frame.overlay && subtypeE === 'wallpaper'
    ? prepareLinMip(ctx, shownDyeObjE, fluidDarkMode(dark, frame.args?.jets), gl.REPEAT, mainOutFbo, wPx, hPx)
    : null;
  const mipTargetE = linMipObjE || shownDyeObjE;
  const didMipE = canMipE && (linMipObjE ? true : setMipFilter(gl, shownDyeObjE, true));

  const bindDisplayE = (tapsVal, openVal, turnArg, dstLin = false) => {
    gl.useProgram(displayEP.prog);
    setMeshUniforms(gl, displayEP.u, cx, cy, W, H, 0, 0, H);
    bindEuclidChartUniforms(ctx, frame, displayEP.u);
    gl.uniform1i(displayEP.u.uDye, shownDyeObjE.attach(0));
    bindLinMipUniforms(gl, displayEP.u, linMipObjE, DYE_RES, 4);
    ctx.setDomainModeUniforms(displayEP.u, skipSymFold);
    gl.uniform1i(displayEP.u.uDyeRes, DYE_RES);
    gl.uniform2f(displayEP.u.uInvPxScale, invPxX, invPxY);
    gl.uniform1f(displayEP.u.uDark, fluidDarkMode(dark, frame.args?.jets));
    if (displayEP.u.uOverlay != null) gl.uniform1f(displayEP.u.uOverlay, frame.overlay ? 1.0 : 0.0);
    gl.uniform1i(displayEP.u.uFilter, shutFilter);
    if (displayEP.u.uUseMip !== undefined && displayEP.u.uUseMip !== null) gl.uniform1f(displayEP.u.uUseMip, didMipE ? 1.0 : 0.0);
    if (displayEP.u.uDstLinear !== undefined && displayEP.u.uDstLinear !== null) gl.uniform1f(displayEP.u.uDstLinear, dstLin ? 1.0 : 0.0);
    if (displayEP.u.uSimTime !== undefined && displayEP.u.uSimTime !== null) gl.uniform1f(displayEP.u.uSimTime, simTime);
    if (displayEP.u.uDyeOnly != null) gl.uniform1i(displayEP.u.uDyeOnly, ctx.dyeOnly ? 1 : 0);
    gl.uniform1f(displayEP.u.uScaleE, scaleE);
    gl.uniform4f(displayEP.u.uVi0, Vi[0], Vi[1], Vi[2], 0);
    gl.uniform4f(displayEP.u.uVi1, Vi[3], Vi[4], Vi[5], 0);
    gl.uniform1i(displayEP.u.uTaps, tapsVal);
    gl.uniform1f(displayEP.u.uOpen, openVal);
    gl.uniform1f(displayEP.u.uTurn, turnArg);
    if (displayEP.u.uScreenToUvX !== undefined && displayEP.u.uScreenToUvX !== null) {
      gl.uniform3f(displayEP.u.uScreenToUvX, ax * sx, ay * sy, ax * ox + ay * oy + at);
    }
    if (displayEP.u.uScreenToUvY !== undefined && displayEP.u.uScreenToUvY !== null) {
      gl.uniform3f(displayEP.u.uScreenToUvY, bx * sx, by * sy, bx * ox + by * oy + bt + (currentDomain.frieze ? 0.5 : 0.0));
    }
    const bindUvMats = (M, loc0, loc1, locX, locY) => {
      gl.uniform4f(loc0, M[0], M[1], M[2], 0);
      gl.uniform4f(loc1, M[3], M[4], M[5], 0);
      if (locX != null) {
        const ax = invE[0] * M[0] + invE[1] * M[3], ay = invE[0] * M[1] + invE[1] * M[4], at = invE[0] * M[2] + invE[1] * M[5];
        gl.uniform3f(locX, ax * sx, ay * sy, ax * ox + ay * oy + at);
      }
      if (locY != null) {
        const bx = invE[2] * M[0] + invE[3] * M[3], by = invE[2] * M[1] + invE[3] * M[4], bt = invE[2] * M[2] + invE[3] * M[5];
        gl.uniform3f(locY, bx * sx, by * sy, bx * ox + by * oy + bt + (currentDomain.frieze ? 0.5 : 0.0));
      }
    };
    if (tapsVal > 1) {
      bindUvMats(before.Vi || Vi, displayEP.u.uVi0p, displayEP.u.uVi1p, displayEP.u.uScreenToUvXp, displayEP.u.uScreenToUvYp);
    }
    if (displayEP.u.uSkipSymFold != null) gl.uniform1i(displayEP.u.uSkipSymFold, skipSymFold ? 1 : 0);
    const zoomGL = ctx.zoomGL;
    if (displayEP.u.uChildRect != null) {
      const childOn = zoomChildOn && zoomGL && zoomGL.isActive(), rc = childOn ? zoomGL.rect() : null;
      gl.uniform1i(displayEP.u.uChildDye, childOn ? zoomGL.shownTex().attach(1) : 0);
      gl.uniform4f(displayEP.u.uChildRect, childOn ? rc.originX : 0, childOn ? rc.originY : 0, childOn ? rc.invSpan : 0, childOn ? zoomGL.blendWeight() : 0);
      gl.uniform1f(displayEP.u.uChildDyeRes, childOn ? zoomGL.dyeRes : 0);
    }
    gl.bindVertexArray(ctx.emptyVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };

  try {
    if (canFlowBlurE) {
      const shutSharpFbo = ctx.shutSharpFbo;
      const shutTmpFbo = ctx.shutTmpFbo;
      const shutTmpSrgb = ctx.shutTmpSrgb;
      // (the budget's knob is read at every frame here: a plain lookup. The two options of the blur plan below are
      //  the lever's)
      const sBudget = flatFlowBudgetS;
      sBudget.currentDomain = currentDomain; sBudget.flowXE = flowXE; sBudget.tapCap = frame.tapCap; sBudget.tierR = frame.tierR;
      sBudget.displayFilterKnob = ctx.readKnob('fluid.displayFilter'); sBudget.lowTierE = lowTierE;
      const { rosetteTouchSpin, kTaps: flowKTapsE, isTouch: flowTouchE } = plan.flatFlowBudget(ctx.dev, sBudget, flatFlowBudgetOut);
      // (the part of the way back this exposure covers: the frame's own, or what a turn's cap above left of it. A
      //  cap only ever shortens: `shutOpenE` cut from 2 to between 1 and 1.25 read as an exposure of its own was
      //  longer than the step it was cut from.)
      const stepFrame = frameShutStep(frame);
      const stepE = shutOpenE < shutOpen ? Math.min(shutterStepOf(shutOpenE), stepFrame) : stepFrame;
      const planE = resolveBlurPlan({
        kind: 'E',
        X: flowXE,
        open: shutOpenE,
        step: stepE,
        frameT: 1.0,
        lattice: latticeE,
        tent: true,
      }, flowTravelE, {
        kTaps: flowKTapsE,
        kPasses: 2,
        adaptive: true,
        allowTent: true,
        isTouch: flowTouchE,
      });
      // (the exposure, in steps: that step, or what the pane's plan leaves of it: one rule for the pane's shutter
      //  and this one, chain-gl-geom.js)
      const T = Math.min(planE.tentT || stepE, stepE);
      const tentTravelE = flowTravelE * (T / Math.max(1e-6, shutOpenE));
      const prevTravel = trackPlaneTravel(ctx, frame, flowXE);
      const sTaps = flatFlowTapsS;
      sTaps.tentTravelE = tentTravelE; sTaps.fastTouchShut = frame.fastTouchShut; sTaps.rosetteTouchSpin = rosetteTouchSpin; sTaps.planE = planE;
      sTaps.currentDomain = currentDomain; sTaps.flowTravelE = flowTravelE;
      const fTaps = plan.flatFlowTaps(ctx.dev, sTaps, flatFlowTapsOut);
      let n0 = 1, n1 = fTaps.n1, n2 = fTaps.n2;
      // Do not extend beyond a reversal. When the end disappears, keep
      // enough samples for the step itself, as on the hyperbolic shutter.
      const couldExtend = frame.shutFrames > 1 && frame.stepBeforePx > 0;
      frame.stepBeforePx = prevTravel;
      const soft = Math.max(0, Math.min(softEndOf(ctx, frame, tentTravelE), sweepStepsE / Math.max(1e-6, T) - 1));
      const reachE = T * (1 + soft);
      if (soft > 0 || (couldExtend && tentTravelE > n1 * n2 * TAP_PITCH_PX)) {
        ({ n0, n1, n2 } = softFlowPlan({ n1, n2 }, tentTravelE * (1 + soft), fTaps.few));
      }
      const passesE = n0 > 1 ? 3 : 2, momentsE = n0 * n1 * n2;
      // (the plan's jitter is of its n1 * n2 moments; where the soft end changed them, the same rule of the moments taken)
      const useJitE = soft > 0 ? !!(currentDomain.rosette && flowTravelE > momentsE * 0.9) : fTaps.useJitE;
      // (tentTravel: the way the picture goes over the step it is exposed over, T, its soft end left out; flowTravelE is
      //  over the whole of `open`. `steps`: the whole exposure in those steps; `effective`: the moments in one of them)
      ctx.lastFlowTaps = {
        n0, n1, n2, total: (n0 > 1 ? n0 : 0) + n1 + n2, effective: Math.floor(momentsE / (1 + soft) + 1e-9), passes: passesE, jitter: useJitE,
        // A rotation cap can shorten the base step. Keep the actual
        // camera span separate from the normalized profile above.
        tentTravel: tentTravelE, prevTravel, steps: 1 + soft, coveredSteps: reachE,
      };

      gl.bindFramebuffer(gl.FRAMEBUFFER, shutSharpFbo.fbo);
      ctx.syncViewport(wPx, hPx);
      if (currentDomain.frieze || currentDomain.rosette || euclidChartId !== 0 || frame.overlay) {
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
      }
      bindDisplayE(0, 0, 0, shutTmpSrgb);
      if (ctx.perfHooks && typeof ctx.perfHooks.addCount === 'function') ctx.perfHooks.addCount('fboPasses', 1);

      const fp = ctx.flowPlaneFastP;
      const fu = fp.u;
      const flowTapsBuf = ctx.flowTapsBuf;
      const latMode = latticeE ? (latticeE.mode || 0) : 0;
      const runPlanePass = (srcTexObj, dstFboObj, tau0, tau1, taps, srcLin, dstLin, jitterOn = false, softNow = 0) => {
        gl.bindFramebuffer(gl.FRAMEBUFFER, dstFboObj);
        gl.useProgram(fp.prog);
        gl.bindVertexArray(ctx.emptyVao);
        gl.uniform1i(fu.uSrc, srcTexObj.attach(0));
        gl.uniform1f(fu.uSrcFlipY, 0.0);
        gl.uniform1f(fu.uSrcLinear, srcLin ? 1.0 : 0.0);
        gl.uniform1f(fu.uDstLinear, dstLin ? 1.0 : 0.0);
        gl.uniform4f(fu.uRect, cx, H - cy, scaleE, latMode);
        gl.uniform2f(fu.uCssSize, W, H);
        gl.uniform2f(fu.uDstInv, 1 / wPx, 1 / hPx);
        if (latticeE && latMode > 0) {
          gl.uniform4f(fu.uLatE, latticeE.e1[0], latticeE.e1[1], latticeE.e2 ? latticeE.e2[0] : 0, latticeE.e2 ? latticeE.e2[1] : 0);
          gl.uniform4f(fu.uLatInv, latticeE.inv ? latticeE.inv[0] : 0, latticeE.inv ? latticeE.inv[1] : 0, latticeE.inv ? latticeE.inv[2] : 0, latticeE.inv ? latticeE.inv[3] : 0);
        } else {
          gl.uniform4f(fu.uLatE, 0, 0, 0, 0);
          gl.uniform4f(fu.uLatInv, 0, 0, 0, 0);
        }
        gl.uniform1i(fu.uTaps, taps);
        gl.uniform2f(fu.uJit, jitterOn ? 1 : 0, jitterOn ? turnVal : 0);
        // (the moments' maps, by the plane shutter's one rule, chain-gl-geom.js: no zoom here; the middle of each
        //  moment's share unless the pixel's phase places it)
        const pureTrans = fillPlaneTapMats(flowTapsBuf, planeJitStep, flowXE, tau0, tau1, taps, jitterOn ? 0.0 : 0.5, scaleE);
        gl.uniform1i(fu.uPureTrans, pureTrans ? 1 : 0);
        gl.uniform4f(fu.uJitStep, planeJitStep[0], planeJitStep[1], planeJitStep[2], planeJitStep[3]);
        gl.uniform4fv(fu.uTapsMat, flowTapsBuf);
        bindTapLight(ctx, fu, taps, softNow);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      };
      // One step's way, evenly, and its soft end. The last pass lays n2 moments over [0, reachE] looking back, at the
      // middles of n2 equal parts, and weighs them by the exposure's shape; the one before fills one such part (span1,
      // centred on its moment) with n1, and a first one, where the way is long, each of those gaps with n0: each placed
      // in its own share of the part by the pixel's phase where the turn of a rosette asks for it. The moments then
      // stand at equal distances over exactly [0, reachE]: nothing ahead of this frame's pose, and nothing before the
      // last one but the soft end. (Both passes over the whole of [0, T] made a tent two steps long, a whole step
      // behind the pose at its middle, and with its two ends in clusters.)
      const span1 = reachE / n2;
      let srcE = shutSharpFbo, dstE = shutTmpFbo;
      if (n0 > 1) {
        const span0 = span1 / n1;
        runPlanePass(srcE, dstE.fbo, -0.5 * span0, 0.5 * span0, n0, shutTmpSrgb, shutTmpSrgb, useJitE);
        srcE = shutTmpFbo;
        dstE = shutSharpFbo;
      }
      runPlanePass(srcE, dstE.fbo, -0.5 * span1, 0.5 * span1, n1, shutTmpSrgb, shutTmpSrgb, useJitE && n0 === 1);
      runPlanePass(dstE, mainOutFbo, 0, reachE, n2, shutTmpSrgb, false, false, soft);
      if (ctx.perfHooks && typeof ctx.perfHooks.addCount === 'function') ctx.perfHooks.addCount('fboPasses', passesE);
    } else {
      // (the one-pass shutter, where the two passes cannot run: the same step and no longer. It was `shutOpen`,
      //  twice the step, the second half beyond where the picture had stood.)
      let fbOpenE = frameShutStep(frame), fbSweep = Infinity;
      if (shut && currentDomain.rosette && before && before.Vi && picToDom && picToDom.Vi) {
        const dAng = Math.abs(Math.atan2(
          Vi[0] * before.Vi[3] - Vi[3] * before.Vi[0],
          Vi[0] * before.Vi[0] + Vi[3] * before.Vi[3],
        ));
        const maxFbRot = 1.85;
        if (dAng * fbOpenE > maxFbRot) fbOpenE = maxFbRot / Math.max(1e-4, dAng);
        fbSweep = maxFbRot / Math.max(1e-6, dAng);
      }
      const chartTravelPx = (shut && nTaps > 1 && frame.useFastShutter && before && euclidChartId !== 0)
        ? euclidChartTravelPx(Ge, euclidChartId, Vi, before, fbOpenE, W, H)
        : 0;
      // Sat 12 Dec, 18:08. LINK_STATUS on the first Riemann drag took more
      // than 100 ms. Link as the chart opens. A clipped draw warms the Metal
      // pipeline in the same target the real shutter uses, before the ordinary
      // sharp pass covers it. DISPLAY_E can expose a step while the link runs.
      const needsExposure = chartTravelPx >= 0.35 && nTaps > 1;
      const shutChartP = euclidChartId !== 0 && frame.useFastShutter && frame.tapCap > 1
        ? ensureEuclidChartShutP(gl, displayEP, needsExposure) : null;
      // (the sheet's four programs, compiled as the chart opens; null until all are linked, and with its flag off)
      if (shutChartP && euclidChartId === 2) warmRiemUpsampler(gl, shutChartP);
      const sheetOn = euclidChartId === 2 && !frame.overlay && flag('fluid.riemannSheet');
      const sheetP = shutChartP && sheetOn ? ensureRiemannSheetP(gl, displayEP) : null;
      if (!sheetOn) releaseRiemannSheet(gl, displayEP);
      const warm = shutChartP && (!shutChartP.drawn || (sheetP && !sheetP.drawn)) && !shut && !zooming && !activeMovingTouch;
      const expose = shutChartP && needsExposure;
      if (warm || expose) {
        // (the soft end of a fast frame, as on the plane; its moments go on along the same map beyond the step before.
        //  The plan's taps are handed the way over the whole exposure, cReachPx, where they were handed chartTravelPx,
        //  and the frame's own way beside it: a phone and a tablet count their moments by that one)
        const cSoft = warm ? 0 : Math.max(0, Math.min(softEndOf(ctx, frame, chartTravelPx), fbSweep / Math.max(1e-6, fbOpenE) - 1));
        const cReachPx = chartTravelPx * (1 + cSoft);
        const sChart = chartShutterTapsS;
        sChart.tapCap = frame.tapCap; sChart.tierR = frame.tierR; sChart.displayFilterKnob = ctx.readKnob('fluid.displayFilter'); sChart.lowTierE = lowTierE;
        sChart.warm = warm; sChart.nTaps = nTaps; sChart.chartTravelPx = cReachPx; sChart.stepPx = chartTravelPx;
        const { cTaps, cNoJit } = plan.chartShutterTaps(ctx.dev, sChart, chartShutterTapsOut);
        const fastRiem = euclidChartId === 2 && !warm && expose && (chartTravelPx >= 100 || (cTaps >= 8 && chartTravelPx >= 18 && wPx * hPx > 4.5e6)) && !!shutChartP.up;
        let outW = wPx, outH = hPx, shutOutFbo = mainOutFbo, fastTarget = null;
        const beginScaledOut = (s) => {
          outW = Math.max(2, Math.round(wPx * s));
          outH = Math.max(2, Math.round(hPx * s));
          fastTarget = ensureRiemFastFbo(ctx, shutChartP, outW, outH);
          shutOutFbo = fastTarget ? fastTarget.fbo : mainOutFbo;
          if (fastTarget) {
            gl.bindFramebuffer(gl.FRAMEBUFFER, fastTarget.fbo);
            ctx.syncViewport(outW, outH);
            gl.clearColor(0, 0, 0, 0);
            gl.clear(gl.COLOR_BUFFER_BIT);
          } else {
            outW = wPx; outH = hPx;
          }
        };
        const finishScaledOut = () => {
          if (!fastTarget || !shutChartP.up) return;
          gl.bindFramebuffer(gl.FRAMEBUFFER, mainOutFbo);
          ctx.setVp(0, 0);
          ctx.syncViewport(wPx, hPx);
          const up = shutChartP.up;
          gl.useProgram(up.prog);
          setMeshUniforms(gl, up.u, cx, cy, W, H, 0, 0, H);
          gl.uniform1i(up.u.uSrc, fastTarget.attach(0));
          gl.uniform2f(up.u.uDstInv, 1 / wPx, 1 / hPx);
          gl.bindVertexArray(ctx.emptyVao);
          gl.drawArrays(gl.TRIANGLES, 0, 3);
        };
        // (the one binding for the one pass and for the sheet's two: the chart, the dye, the piece and the exposure)
        const bindShut = (P, taps, open, soft, noJit) => {
          if (P === shutChartP && fastRiem && !fastTarget) beginScaledOut(chartTravelPx >= 220 ? 0.35 : 0.5);
          const su = P.u;
          gl.useProgram(P.prog);
          setMeshUniforms(gl, su, cx, cy, W, H, 0, 0, H);
          bindEuclidChartUniforms(ctx, frame, su);
          if (su.uDpr != null && outW !== wPx) gl.uniform1f(su.uDpr, curDpr * (outW / wPx));
          if (su.uDye != null) gl.uniform1i(su.uDye, shownDyeObjE.attach(0));
          bindLinMipUniforms(gl, su, linMipObjE, DYE_RES, 4);
          ctx.setDomainModeUniforms(su, skipSymFold);
          if (su.uDyeRes != null) gl.uniform1i(su.uDyeRes, DYE_RES);
          if (su.uInvPxScale != null) gl.uniform2f(su.uInvPxScale, W / outW, H / outH);
          if (su.uDark != null) gl.uniform1f(su.uDark, fluidDarkMode(dark, frame.args?.jets));
          if (su.uOverlay != null) gl.uniform1f(su.uOverlay, frame.overlay ? 1.0 : 0.0);
          if (su.uDyeOnly != null) gl.uniform1i(su.uDyeOnly, ctx.dyeOnly ? 1 : 0);
          if (su.uScaleE != null) gl.uniform1f(su.uScaleE, scaleE);
          if (su.uVi0 != null) gl.uniform4f(su.uVi0, Vi[0], Vi[1], Vi[2], 0);
          if (su.uVi1 != null) gl.uniform4f(su.uVi1, Vi[3], Vi[4], Vi[5], 0);
          const Vp = before?.Vi || Vi;
          if (su.uVi0p != null) gl.uniform4f(su.uVi0p, Vp[0], Vp[1], Vp[2], 0);
          if (su.uVi1p != null) gl.uniform4f(su.uVi1p, Vp[3], Vp[4], Vp[5], 0);
          if (su.uSkipSymFold != null) gl.uniform1i(su.uSkipSymFold, skipSymFold ? 1 : 0);
          if (su.uTaps != null) gl.uniform1i(su.uTaps, taps);
          if (su.uOpen != null) gl.uniform1f(su.uOpen, open);
          if (su.uSoft != null) gl.uniform1f(su.uSoft, soft);
          if (su.uTurn != null) gl.uniform1f(su.uTurn, turnVal);
          // (as light on either ground and on every device: the averaged dye came out up to a fifth too dark, and on the
          //  light ground 5 % of white away. The plan's lever by device and theme, shutterLinearLight, went with the
          //  choice, Sun 13 Dec 2026)
          if (su.uLinearLight != null) gl.uniform1f(su.uLinearLight, frame.overlay ? 0.0 : 1.0);
          if (su.uNoJit != null) gl.uniform1f(su.uNoJit, noJit ? 1.0 : 0.0);
          if (su.uUseMip != null) gl.uniform1f(su.uUseMip, didMipE ? 1.0 : 0.0);
          const zoomGL = ctx.zoomGL;
          if (su.uChildRect != null) {
            const childOn = zoomChildOn && zoomGL && zoomGL.isActive(), rc = childOn ? zoomGL.rect() : null;
            if (su.uChildDye != null) gl.uniform1i(su.uChildDye, childOn ? zoomGL.shownTex().attach(1) : 0);
            gl.uniform4f(su.uChildRect, childOn ? rc.originX : 0, childOn ? rc.originY : 0, childOn ? rc.invSpan : 0, childOn ? zoomGL.blendWeight() : 0);
            if (su.uChildDyeRes != null) gl.uniform1f(su.uChildDyeRes, childOn ? zoomGL.dyeRes : 0);
          }
          gl.bindVertexArray(ctx.emptyVao);
          return su;
        };
        const drawClipped = () => {
          gl.enable(gl.SCISSOR_TEST);
          try { gl.scissor(0, 0, 1, 1); gl.drawArrays(gl.TRIANGLES, 0, 3); }
          finally { gl.disable(gl.SCISSOR_TEST); }
        };
        const openAll = fbOpenE * (1 + cSoft);
        // (the sheet of a turning Riemann sphere, riemann-sheet.js: where the sphere turned and the plane under it stood,
        //  the frame's sharp picture is painted once, as the screen shows it and as far past the screen's sides as the
        //  frame reaches, and the moments are read from it along the turn, in one pass or in two. A frame at rest warms
        //  the four programs in the targets they will draw to, as the one pass's is warmed, and makes the sheets)
        let sheetDrew = false;
        const Rnow = Ge && Ge.riemannView, Rwas = before && before.riemannView;
        const turned = !warm && Array.isArray(Rwas) && Rwas.length === 9 && planeStood(Vi, before.Vi);
        const backToFrame = () => { gl.bindFramebuffer(gl.FRAMEBUFFER, shutOutFbo); ctx.setVp(0, 0); ctx.syncViewport(outW, outH); };
        if (sheetP && Rnow && (warm ? !sheetP.drawn : turned)) {
          const th = warm ? 0 : sheetTurn(Rnow, Rwas, sheetTurnOut);
          const radial = warm ? 0 : before.zoomLogDelta || 0;
          const ox = radial ? before.zoomOffsetX || 0 : 0;
          const oy = radial ? before.zoomOffsetY || 0 : 0;
          const kx = wPx / W, ky = hPx / H, rCss = Ge.Rpx || Rpx, had = sheetP.fbo;
          const uOx = ox / Math.max(1e-6, rCss), uOy = -oy / Math.max(1e-6, rCss);
          // (the sheet's own count, beside the one pass's for this frame, which is the plan's by device and level. In
          //  one pass the moments share the whole exposure. In two a step of the picture is sN strides of sN1 moments,
          //  and the exposure the strides that carry light and one more: riemann-sheet.js, sheetSpanWeights)
          const { cTaps: sTaps, cNoJit: sNoJit, n1: sN1, n: sN, nodes: sNodes, few: sFew, soft: sSoft } = sheetShutterTaps(cReachPx, chartTravelPx, nTaps, cTaps, sheetShutterTapsOut);
          const two = sNodes > 0, axis = sheetTurnOut.axis;
          const stepAngle = (radial || th) * (two ? fbOpenE / (sN * sN1) : openAll / sTaps);
          const whole = two ? stepAngle * sN1 * (sNodes + 1) : (radial || th) * openAll;
          // Rotation and radial scaling do not commute. Mixed steps take
          // the direct path below, which evaluates both at each sample.
          const canSheet = (!radial || th < 1e-8) && Math.abs(whole) <= SHEET_MAX_TURN && rCss * kx >= SHEET_MIN_RADIUS_PX;
          const sheet = canSheet ? ensureRiemannSheetFbo(ctx, sheetP, wPx, hPx, warm) : null;
          // (how far from its pixel a moment of this exposure can stand, towards each side: a drag reaches to one; and
          //  how far from its middle a moment of a short exposure stands, either way)
          const zoomSpanR = rCss + Math.hypot(ox, oy);
          const reach = radial ? zoomReach(whole, Ge.cx, Ge.cy, rCss, W, H, kx, ky, sheetReachOut, ox, oy)
            : sheetReach(axis, whole, rCss * kx, rCss * ky, sheetReachOut);
          const halfSpan = (sN1 - 1) * Math.abs(stepAngle);
          const grow = !two ? 0 : 1 + (radial ? zoomSpanR * Math.max(kx, ky) * Math.expm1(halfSpan)
            : Math.max(...sheetReach(axis, halfSpan, rCss * kx, rCss * ky, sheetGrowOut)));
          let L = sheet ? sheetLayout(wPx, hPx, Ge.cx * kx, (H - Ge.cy) * ky, rCss * kx, rCss * ky, reach, grow, sheet.w, sheet.h, sheetLayoutOut) : null;
          // (making a target leaves the frame's own unbound: it is bound again here, and below once the sheets are painted)
          if (!L && sheetP.fbo !== had) backToFrame();
          if (L) {
            let rMin = rCss * Math.min(kx, ky);
            if (fastRiem) {
              beginScaledOut(0.5);
              const fkx = outW / W, fky = outH / H;
              const fReach = radial ? zoomReach(whole, Ge.cx, Ge.cy, rCss, W, H, fkx, fky, sheetReachOut, ox, oy)
                : sheetReach(axis, whole, rCss * fkx, rCss * fky, sheetReachOut);
              const fGrow = !two ? 0 : 1 + (radial ? zoomSpanR * Math.max(fkx, fky) * Math.expm1(halfSpan)
                : Math.max(...sheetReach(axis, halfSpan, rCss * fkx, rCss * fky, sheetGrowOut)));
              L = sheetLayout(outW, outH, Ge.cx * fkx, (H - Ge.cy) * fky, rCss * fkx, rCss * fky, fReach, fGrow, sheet.w, sheet.h, sheetLayoutOut);
              rMin = rCss * Math.min(fkx, fky);
            }
            const zMin = sheetZMin(rMin);
            // (what every one of the four is told of the sheet and of the turn)
            const bindSheet = (P, taps, noJit) => {
              const u = bindShut(P, taps, openAll, cSoft, noJit);
              if (u.uSheet != null) gl.uniform1i(u.uSheet, sheet.attach(2));
              if (u.uSheetMap != null) gl.uniform4f(u.uSheetMap, L.cu, L.cv, L.ku, L.kv);
              if (u.uSheetBox != null) gl.uniform4f(u.uSheetBox, L.ulo, L.vlo, L.uhi, L.vhi);
              if (u.uSheetZMin != null) gl.uniform1f(u.uSheetZMin, zMin);
              if (u.uSheetLinear != null) gl.uniform1f(u.uSheetLinear, sheet.srgb ? 1.0 : 0.0);
              if (u.uSheetAxis != null) gl.uniform3f(u.uSheetAxis, axis[0], axis[1], axis[2]);
              if (u.uSheetStepAngle != null) gl.uniform1f(u.uSheetStepAngle, stepAngle);
              if (u.uSheetStep != null) gl.uniformMatrix3fv(u.uSheetStep, false, sheetStep(axis, stepAngle, radial, sheetStepMat, uOx, uOy));
              if (u.uSheetOff != null) gl.uniform2f(u.uSheetOff, L.ox, L.oy);
              if (u.uSpanN != null) gl.uniform1i(u.uSpanN, Math.max(1, sN1));
              return u;
            };
            const drawBox = (x, y, w, h) => {
              gl.enable(gl.SCISSOR_TEST);
              try { gl.scissor(x, y, w, h); gl.drawArrays(gl.TRIANGLES, 0, 3); }
              finally { gl.disable(gl.SCISSOR_TEST); }
            };
            // the sharp picture
            gl.bindFramebuffer(gl.FRAMEBUFFER, sheet.fbo);
            ctx.syncViewport(sheet.w, sheet.h);
            bindSheet(sheetP.bake, 1, true);
            if (warm) drawClipped(); else drawBox(L.x0, L.y0, L.w, L.h);
            // the short exposures of a frame laid in two passes
            if (warm || two) {
              gl.bindFramebuffer(gl.FRAMEBUFFER, sheetP.fbo2.fbo);
              const su = bindSheet(sheetP.span, 1, true);
              if (su.uSheetRim != null) gl.uniform1f(su.uSheetRim, sheetSpanRim(rMin));
              if (warm) drawClipped(); else drawBox(L.ax0, L.ay0, L.aw, L.ah);
            }
            if (ctx.perfHooks && typeof ctx.perfHooks.addCount === 'function') ctx.perfHooks.addCount('fboPasses', two ? 2 : 1);
            gl.bindFramebuffer(gl.FRAMEBUFFER, shutOutFbo);
            ctx.syncViewport(outW, outH);
            // the frame
            if (warm || two) {
              const mu = bindSheet(sheetP.sum, Math.max(1, sNodes), sNoJit);
              if (mu.uSpan != null) gl.uniform1i(mu.uSpan, sheetP.fbo2.attach(3));
              if (mu.uSpanBox != null) gl.uniform4f(mu.uSpanBox, L.aulo, L.avlo, L.auhi, L.avhi);
              if (mu.uSpanSteps != null) gl.uniform2f(mu.uSpanSteps, Math.max(1, sN), sSoft * Math.max(1, sN));
              if (mu.uSpanFew != null) gl.uniform1i(mu.uSpanFew, warm ? 2 : sFew);
              if (mu.uSpanStride != null) gl.uniformMatrix3fv(mu.uSpanStride, false, sheetStep(axis, Math.max(1, sN1) * stepAngle, radial, sheetStrideMat, uOx, uOy));
              if (warm) drawClipped(); else gl.drawArrays(gl.TRIANGLES, 0, 3);
            }
            if (warm || !two) {
              bindSheet(sheetP.read, sTaps, sNoJit);
              if (warm) drawClipped(); else gl.drawArrays(gl.TRIANGLES, 0, 3);
            }
            if (fastRiem) finishScaledOut();
            if (!warm) {
              // (what the meter is told: the moments of one step, and the exposure's length in steps, which is the
              //  rule's in two passes too: the soft end's last stride takes the part of a stride that is left of it.
              //  `reads` is what a pixel of the frame costs, `sheet` the texels painted)
              ctx.lastFlowTaps = two
                ? { n1: sN1, n2: sNodes, total: sTaps, effective: sN * sN1, passes: 2, jitter: !sNoJit, tentTravel: chartTravelPx, steps: 1 + sSoft, coveredSteps: fbOpenE * (1 + sSoft), sheet: L.w * L.h, reads: 2 * sN1 - 1 + sNodes }
                : { n1: sTaps, n2: 0, total: sTaps, effective: Math.floor(sTaps / (1 + cSoft) + 1e-9), passes: 1, jitter: !sNoJit, tentTravel: chartTravelPx, steps: 1 + cSoft, coveredSteps: openAll, sheet: L.w * L.h, reads: sTaps };
              sheetDrew = true;
            }
            sheetP.drawn = true;
          }
        }
        // (the one pass: every frame the sheet did not draw, and its own first draw at rest, once)
        if (!sheetDrew && !(warm && shutChartP.drawn)) {
          bindShut(shutChartP, cTaps, openAll, cSoft, cNoJit);
          if (warm) drawClipped();
          else {
            gl.drawArrays(gl.TRIANGLES, 0, 3);
            if (fastRiem) finishScaledOut();
            ctx.lastFlowTaps = { n1: cTaps, n2: 0, total: cTaps, effective: Math.floor(cTaps / (1 + cSoft) + 1e-9), passes: 1, jitter: !cNoJit, tentTravel: chartTravelPx, steps: 1 + cSoft, coveredSteps: openAll };
          }
          shutChartP.drawn = true;
        }
        // (a warm frame has warmed what it could: a picture no sheet can be made for leaves the one pass its frames)
        if (warm && sheetP) sheetP.drawn = true;
      }
      // (a picture that changed its size at rest has its sheets made again at rest, and not under the next hand)
      if (sheetP && sheetP.drawn && !warm && !expose && !shut && !zooming && !activeMovingTouch) {
        const had = sheetP.fbo;
        ensureRiemannSheetFbo(ctx, sheetP, wPx, hPx, true);
        if (sheetP.fbo !== had) {
          gl.bindFramebuffer(gl.FRAMEBUFFER, mainOutFbo); ctx.setVp(0, 0); ctx.syncViewport(wPx, hPx);
          // (the first sheets this picture could have: the next frame at rest warms the four in them)
          if (!had) sheetP.drawn = false;
        }
      }
      if (!expose) {
        ctx.lastFlowTaps = shut ? { n1: nTaps, n2: 0, total: nTaps, effective: nTaps, passes: 1, jitter: true, coveredSteps: fbOpenE, ...(chartTravelPx > 0 ? { tentTravel: chartTravelPx } : null) } : null;
        bindDisplayE(nTaps, fbOpenE, turnVal, false);
      }
    }
  } finally {
    if (didMipE) setMipFilter(gl, mipTargetE, false);
  }
  setFidelityOut(out, fidelityGridE, parentGridE, eChildActive, eChildActive ? zoomGL.rect().span : 0, W, H);
}

// (what the hyperbolic fine window's levers read, filled before each call)
const uhpCentreS = { zoom: 1, vBot: 0, vTop: 0 };
const uhpProbesS = { zoom: 1 };
const hypChildEnterPptS = { chart: 'disc', args: null, cuspCount: 0, zoom: 1, wallCountH: 0, DYE_RES: 0, tierR: 0 };
const hypChildEnterPptOut = { centerDetail: false, isUhpH: false, highCuspTabletUhp: false, enterPptH: 0, stayPptH: 0 };
const hypChildEnterS = {
  hypWasActive: false, shut: false, activePlayOrPaintH: false, zoom: 1, highCuspTabletUhp: false, CHILD_PPT_THRESHOLD,
  isUhpH: false, enterPptH: 0, stayPptH: 0, lowTierH: false, hypFlagOn: false, parentGridH: null,
};
const hypChildEnterOut = { syncEnterPptH: 0, syncExitPptH: 0, wantHypEnter: false, wantHypStay: false };
function syncHyperbolicChild(ctx, frame, M, lowTierH) {
  const { W, H, chart, uhpAngle, zoom, G, curDpr, tierR, zooming, shut } = frame;
  const { pendingTransitions } = ctx;
  const currentDomain = ctx.currentDomain;
  const renderCount = ctx.renderCount;
  const activeMovingTouch = ctx.activeMovingTouch;
  const DYE_RES = ctx.DYE_RES;
  const simTime = ctx.simTime;

  const activePlayOrPaintH = !!(frame.playing || frame.painting);
  let hypPlan = computeHypChildPlan(chart, { W, H, uhpAngle, zoom, G });
  if (G.chartId === 1 && !hypPlan.fullViewport) {
    const vBot = Math.max(0.04, (G.y0 - H) / Math.max(10, G.S));
    const vTop = Math.max(vBot + 0.25, (G.y0 - 4) / Math.max(10, G.S));
    const tallOrSquare = H >= 0.9 * W;
    const tallPhone = !!(ctx.dev.isPhone && H >= 1.35 * W);
    const sCentre = uhpCentreS;
    sCentre.zoom = zoom; sCentre.vBot = vBot; sCentre.vTop = vTop;
    const baseVCenter = plan.uhpCentre(ctx.dev, sCentre);
    // On tall portrait phones (`412x915`, `443x771`), focus the child window on the upper ~70%
    // where the parent grid stretches (`ppt > 1`), snapping `curHalfR` cleanly to 0.50 while
    // keeping 1:1 / landscape UHP framing (`0.78 * vTop`, `0.76 * H`) unchanged.
    const vCenter = tallOrSquare ? Math.max(baseVCenter, (tallPhone ? 0.75 : 0.78) * vTop) : baseVCenter;
    const C = hypMul(hypRot(-G.uhpAngle), hypTy(Math.log(vCenter)));
    const Cinv = hypInv(C);
    uhpProbesS.zoom = zoom;
    const extraMid = plan.uhpProbes(ctx.dev, uhpProbesS);
    const xLeft = Math.min(8, 0.02 * W);
    const xRight = Math.max(W - 8, 0.98 * W);
    uhpProbesBase[0][0] = 0.5 * W; uhpProbesBase[0][1] = 4;
    uhpProbesBase[1][0] = xLeft;   uhpProbesBase[1][1] = 4;
    uhpProbesBase[2][0] = xRight;  uhpProbesBase[2][1] = 4;
    uhpProbesBase[3][0] = xLeft;   uhpProbesBase[3][1] = 0.35 * H;
    uhpProbesBase[4][0] = xRight;  uhpProbesBase[4][1] = 0.35 * H;
    let probeCount = 5;
    if (tallOrSquare) {
      const botY = (tallPhone ? 0.70 : 0.76) * H;
      uhpProbesBase[5][0] = xLeft;   uhpProbesBase[5][1] = 0.55 * H;
      uhpProbesBase[6][0] = xRight;  uhpProbesBase[6][1] = 0.55 * H;
      uhpProbesBase[7][0] = xLeft;   uhpProbesBase[7][1] = botY;
      uhpProbesBase[8][0] = 0.5 * W; uhpProbesBase[8][1] = botY;
      uhpProbesBase[9][0] = xRight;  uhpProbesBase[9][1] = botY;
      probeCount = 10;
    } else if (extraMid) {
      uhpProbesBase[5][0] = xLeft;  uhpProbesBase[5][1] = 0.50 * H;
      uhpProbesBase[6][0] = xRight; uhpProbesBase[6][1] = 0.50 * H;
      probeCount = 7;
    }
    uhpProbesBase[probeCount][0] = 0.5 * W;
    uhpProbesBase[probeCount][1] = Math.min(H - 6, G.y0 - 6);
    probeCount++;
    const minVPtRatio = tallOrSquare ? 0.16 : 0.25;
    let maxCoord = 0.22;
    for (let i = 0; i < probeCount; i++) {
      const px = uhpProbesBase[i][0];
      const py = uhpProbesBase[i][1];
      const unp = unprojectHyp(G, px, py);
      if (!unp) continue;
      const vPt = (G.y0 - py) / Math.max(10, G.S);
      if (vPt < minVPtRatio * vCenter) continue;
      const qL = apply3(Cinv, unp.p);
      qL[2] = Math.hypot(1, qL[0], qL[1]);
      const zL = hypToDisc(qL);
      const m = Math.max(Math.abs(zL[0]), Math.abs(zL[1]));
      if (m > maxCoord) maxCoord = m;
    }
    const wantHalfR = Math.max(0.015, Math.min(0.92, maxCoord * (tallOrSquare ? 1.12 : 1.08)));
    hypPlan = { C, Cinv, wantHalfR, vCenter, discPxScale: 2 * G.S * vCenter };
  }
  let wantHalfR = hypPlan.wantHalfR;
  const parentGridH = computeViewportPptGrid(currentDomain, chart, {
    W,
    H,
    zoom,
    uhpAngle,
    G,
    dpr: curDpr,
    dyeRes: DYE_RES,
    M,
    maxFoldSteps: ctx.MAX_FOLD_STEPS,
  });
  const parentPhysPptH = parentGridH.worstPpt;
  const hypFlagOn = !!flag('fluid.hypZoom') && !(currentDomain && currentDomain.colorSym);
  const existingHypZoom = ctx.hypZoomGL;
  const hypWasActive = !!(existingHypZoom && existingHypZoom.isActive());
  // (the thresholds' lever is asked after the two counts that stood between its two runs: what it moved past them
  //  does nothing but compute)
  const cuspCount = ctx.cuspGL ? ctx.cuspGL.count() : 0;
  const wallCountH = currentDomain && Array.isArray(currentDomain.walls) ? currentDomain.walls.length : 0;
  const sPpt = hypChildEnterPptS;
  sPpt.chart = chart; sPpt.args = frame.args; sPpt.cuspCount = cuspCount; sPpt.zoom = zoom; sPpt.wallCountH = wallCountH; sPpt.DYE_RES = DYE_RES; sPpt.tierR = tierR;
  const { isUhpH, highCuspTabletUhp, enterPptH, stayPptH, centerDetail } = plan.hypChildEnterPpt(frame.devNow, sPpt, hypChildEnterPptOut);
  if (centerDetail) wantHalfR = Math.min(wantHalfR, discDetailRadius(G, curDpr, 1280));
  // At modest zoom on a dense screen the 1536² dye window can spend
  // more than a pixel per sample. Leave the compressed rim to the parent.
  // Keep the existing opening threshold and ordinary deep-zoom framing.
  const fineJets = ctx.jetRadius > 0 && chart === 'disc' && tierR === 0 && !frame.args?.dyeOnly;
  if (fineJets && zoom < 1.6) {
    // Match the 1.45–1.60 changeover in hypZoomDyeRes without a jump.
    const reach = Math.min(wantHalfR, discDetailRadius(G, curDpr, 1536));
    wantHalfR = reach + (wantHalfR - reach) * Math.max(0, (zoom - 1.45) / 0.15);
  }
  const sWant = hypChildEnterS;
  sWant.hypWasActive = hypWasActive; sWant.shut = shut; sWant.activePlayOrPaintH = activePlayOrPaintH; sWant.zoom = zoom; sWant.highCuspTabletUhp = highCuspTabletUhp;
  sWant.isUhpH = isUhpH; sWant.enterPptH = enterPptH; sWant.stayPptH = stayPptH; sWant.lowTierH = lowTierH; sWant.hypFlagOn = hypFlagOn; sWant.parentGridH = parentGridH;
  // Retain a window opened by zoom until the parent can take over.
  // Opening one from rest here is costly on a fast wheel pan.
  if (fineJets && hypWasActive) sWant.stayPptH = Math.min(stayPptH, 1.35);
  const { syncEnterPptH, syncExitPptH, wantHypEnter, wantHypStay } = plan.hypChildEnter(ctx.dev, sWant, hypChildEnterOut);
  // Zoom alone can request refinement even when the whole disc is
  // outside the viewport. Let any previous texture fade in its own frame.
  const visible = hypPlan.visible !== false;
  let hypChildOn = false;
  const hStep = stepChildLifecycle(
    ctx, frame, 'lastViewH', existingHypZoom, ctx.ensureHypZoomGL,
    visible && (wantHypEnter || (hypFlagOn && !lowTierH && hypWasActive && wantHypStay)), hypFlagOn,
    lowTierH, tierR, activePlayOrPaintH, shut, zooming, activeMovingTouch || !!frame.movingTouch, visible,
  );
  if (hStep === 'deferred') {
    const hzgCur = ctx.hypZoomGL;
    hypChildOn = !!(hzgCur && hzgCur.isActive());
  } else if (hStep) {
    const isFade = hStep === 'fade';
    const zH = isFade ? 1.0 : zoom, pPptH = isFade ? 0 : parentPhysPptH;
    const planWinHalf = hypPlan.winMode === 0 && hypPlan.winHalf && wantHalfR < hypPlan.wantHalfR
      ? [Math.min(hypPlan.winHalf[0], wantHalfR), Math.min(hypPlan.winHalf[1], wantHalfR)]
      : hypPlan.winHalf || null;
    const winOpts = {
      winMode: hypPlan.winMode || 0,
      winCenter: hypPlan.winCenter || null,
      winHalf: planWinHalf,
      feather: hypPlan.feather || 0.085,
    };
    hypChildOn = applyChildStep(
      ctx, 'lastViewH', existingHypZoom, hStep, currentDomain,
      { M, C: hypPlan.C, Cinv: hypPlan.Cinv, wantHalfR, zoom: zH, parentPhysPpt: pPptH, enterPpt: syncEnterPptH, exitPpt: syncExitPptH, isUhp: isUhpH, isBand: G.chartId === BAND_ID, ...winOpts },
      { M, C: hypPlan.C, Cinv: hypPlan.Cinv, wantHalfR, zoom: zH, parentPpt: pPptH, enterPpt: syncEnterPptH, exitPpt: syncExitPptH, isUhp: isUhpH, isBand: G.chartId === BAND_ID, ...winOpts, parentVelTex: ctx.velFbo.read, parentDyeTex: ctx.dyeFbo.read, parentDyeRes: DYE_RES, simTime, dt: ctx.lastStepDt, ...(isFade ? null : { dyeOnly: ctx.dyeOnly }) },
      shut, activePlayOrPaintH, activeMovingTouch,
    );
  }

  hypSyncScratch.hypPlan = hypPlan;
  hypSyncScratch.parentGridH = parentGridH;
  hypSyncScratch.hypChildOn = hypChildOn;
  return hypSyncScratch;
}

// A horizontal screen shift is a symmetry only if UHP infinity is this
// cusp's tip. In its frame the map is then (x,y) -> (±k*x+b,k*y):
// the null vector at infinity becomes (0,-k,k). One *whole* turn there
// translates x by 1, including both mirrors of an ideal corner. A Time
// + Color cover has its own (often longer) periods in kernelCusps.
export function uhpPeriodPx(domain, M, G, before = null) {
  if (G.deep || G.chartId !== 1 || domain.colorSym) return 0;
  const ends = domain.tc ? domain.ends : domain.allCusps;
  if (!ends?.length) return 0;
  const { sinA, cosA, S, W } = G;
  function scale(B, A) {
    const x = A[0] * sinA + A[1] * cosA + A[2];
    const y = A[3] * sinA + A[4] * cosA + A[5];
    const z = A[6] * sinA + A[7] * cosA + A[8];
    const lateral = B[0] * x + B[1] * y + B[2] * z;
    const vertical = B[3] * x + B[4] * y + B[5] * z;
    const k = B[6] * x + B[7] * y + B[8] * z;
    return Math.abs(lateral) < 1e-8 && Math.abs(vertical + k) < 1e-8 ? k : 0;
  }
  for (const { Finv } of ends) {
    const k = scale(Finv, M);
    // Leave the ordinary fold alone unless several full periods fit.
    if (!(k > 0 && W * k > 4 * S)) continue;
    // A single-pass shutter shares the point between both cameras. The
    // same translation must work in both, even across a change of tile.
    if (before && (Math.abs(scale(Finv, before) - k) > 1e-8 || hypDet(M) * hypDet(before) < 0)) return 0;
    return S / k;
  }
  return 0;
}

function maybeBakeStaticDisplayUv(ctx, frame, M, wallCount, meshMode, meshR, meshYMax, drawVerts, isUhp, hasCusps) {
  const { W, H, wPx, hPx, cx, cy, Rpx, curDpr, G, shut, cuspCadenceR } = frame;
  const gl = ctx.gl;
  const uvCache = ctx.uvCache;
  const staticUvKey = uvCache.key;
  const domainSeq = ctx.domainSeq;
  const cuspGL = ctx.cuspGL;
  const cuspState = ctx.cuspState;

  const cand = _staticUvCand;
  cand[0] = domainSeq; cand[1] = wPx; cand[2] = hPx; cand[3] = W; cand[4] = H;
  // (a radial view, chart 5: which of them and its number stand where the half-plane's rim and unit do, which it has not)
  const radialG = G.chartId === 5;
  cand[5] = G.chartId; cand[6] = radialG ? G.rk : G.y0; cand[7] = radialG ? G.ra : G.S; cand[8] = G.cosA; cand[9] = G.sinA;
  cand[10] = cx; cand[11] = cy; cand[12] = G.deep ? 0 : Rpx;
  for (let i = 0; i < 9; i++) cand[13 + i] = M[i];
  if (G.deep) {
    cand[22] = G.deep.mode; cand[23] = G.deep.nx; cand[24] = G.deep.ny;
    cand[25] = G.deep.h0Px; cand[26] = G.deep.kap; cand[27] = G.deep.vRefPx;
    cand[28] = G.deep.mode === 2 ? G.deep.scalePx : 0;
  } else {
    cand[22] = 0; cand[23] = 0; cand[24] = 0; cand[25] = 0; cand[26] = 0; cand[27] = 0; cand[28] = 0;
  }
  let sameKey = !shut;
  for (let i = 0; sameKey && i < 29; i++) sameKey = staticUvKey[i] === cand[i];
  if (sameKey) {
    uvCache.streak++;
  } else {
    staticUvKey.set(cand);
    uvCache.streak = 0;
    uvCache.valid = false;
  }

  if (hasCusps && (!sameKey || !cuspState.visValid)) {
    updateCuspVisibility(cuspState, ctx.currentDomain, G, cx, cy, Rpx, W, H, M, ctx.inradiusCosh, ctx.MAX_FOLD_STEPS, frame.activeMovingTouch ? 9 : 15);
  }
  const cuspCount = hasCusps ? cuspGL.count() : 0;
  const showCusps = hasCusps && cuspCadenceR !== 'off' && (cuspCadenceR !== 'zoom' || anyCuspZoomed(cuspState, cuspCount));
  const anyCuspVis = showCusps ? anyCuspVisible(cuspState, cuspCount) : false;
  const displayUvCuspFmt = ctx.displayUvCuspFmt;
  const displayUvFmt = ctx.displayUvFmt;
  const hasColorSym = !!(ctx.currentDomain && ctx.currentDomain.colorSym);
  const needCuspUv = showCusps && !!displayUvCuspFmt;
  const canCacheUv = hasColorSym
    ? false
    : (!showCusps
      ? !!displayUvFmt
      : (needCuspUv || (!anyCuspVis && !!displayUvFmt)));
  const activeUvFmt = needCuspUv ? displayUvCuspFmt : displayUvFmt;
  if (uvCache.fbo && uvCache.fbo.isCusp !== needCuspUv) uvCache.valid = false;

  const bakeCacheReady = !ctx.hasParallelCompile || (!!ctx.peekBakeDisplayUvP && !!ctx.peekDisplayCachedHP);
  if (!shut && canCacheUv && !bakeCacheReady && typeof ctx.stageCorePending === 'function') {
    ctx.stageCorePending('H');
  }
  if (!shut && canCacheUv && bakeCacheReady && (uvCache.streak >= 1 || uvCache.bakedDomainSeq !== domainSeq) && !uvCache.valid && (!isUhp || meshYMax > 0)) {
    if (!uvCache.fbo || uvCache.fbo.w !== wPx || uvCache.fbo.h !== hPx || uvCache.fbo.isCusp !== needCuspUv) {
      if (typeof ctx.acquireUvCacheFbo === 'function') {
        ctx.acquireUvCacheFbo(wPx, hPx, activeUvFmt, needCuspUv);
      } else {
        if (uvCache.fbo) {
          gl.deleteFramebuffer(uvCache.fbo.fbo);
          gl.deleteTexture(uvCache.fbo.tex);
        }
        uvCache.fbo = ctx.createFbo(wPx, hPx, activeUvFmt.internal, activeUvFmt.format, activeUvFmt.type, gl.NEAREST);
        uvCache.fbo.isCusp = needCuspUv;
      }
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, uvCache.fbo.fbo);
    ctx.syncViewport(wPx, hPx);
    const bakeDisplayUvP = ctx.bakeDisplayUvP;
    gl.useProgram(bakeDisplayUvP.prog);
    bindHypScreenUniforms(ctx, frame, bakeDisplayUvP.u, meshMode, meshR, meshYMax, wPx, hPx, 1);
    gl.uniformMatrix3fv(bakeDisplayUvP.u.uPicToDom, false, toColMajor3(M, ctx.mat3Scratch));
    uvCache.uhpPeriod = uhpPeriodPx(ctx.currentDomain, M, G);
    gl.uniform1f(bakeDisplayUvP.u.uUhpPeriod, uvCache.uhpPeriod);
    gl.uniform1i(bakeDisplayUvP.u.uWallCount, wallCount);
    gl.uniform1i(bakeDisplayUvP.u.uMaxFoldSteps, ctx.MAX_FOLD_STEPS);
    gl.uniform1f(bakeDisplayUvP.u.uInradiusCosh, ctx.inradiusCosh);
    if (bakeDisplayUvP.u.uHasFunnel != null) {
      gl.uniform1i(bakeDisplayUvP.u.uHasFunnel, ctx.currentDomain && ctx.currentDomain.hasFunnel ? 1 : 0);
    }
    if (needCuspUv && typeof cuspGL.bindBakeUniforms === 'function') {
      cuspGL.bindBakeUniforms(bakeDisplayUvP.u);
    } else if (bakeDisplayUvP.u.uCuspCount != null) {
      gl.uniform1i(bakeDisplayUvP.u.uCuspCount, 0);
    }
    gl.bindVertexArray(ctx.emptyVao);
    gl.drawArrays(gl.TRIANGLES, 0, drawVerts);
    if (ctx.perfHooks && typeof ctx.perfHooks.addCount === 'function') ctx.perfHooks.addCount('fboPasses', 1);
    uvCache.valid = true;
    uvCache.bakedDomainSeq = domainSeq;
    // Pre-allocate full-size shutter FBOs while at rest so the very first fast swipe/turn
    // never stalls deleting and reallocating two full-resolution Retina textures mid-gesture.
    ctx.ensureShutFbos(Math.max(64, wPx), Math.max(64, hPx));
  }

  hypUvScratch.showCusps = showCusps;
  hypUvScratch.needCuspUv = needCuspUv;
  hypUvScratch.canCacheUv = canCacheUv;
  return hypUvScratch;
}

function bindCommonDisplayHUniforms(ctx, frame, u, shownDyeFbo, meshMode, meshR, meshYMax, outW, outH, dprScale, filterVal, useMip, hasCusps, showCusps, hypChildOn, nTaps, mAlphaR, activePlay, linMipObj = null) {
  const gl = ctx.gl;
  bindHypScreenUniforms(ctx, frame, u, meshMode, meshR, meshYMax, outW, outH, dprScale);
  gl.uniform1i(u.uDye, shownDyeFbo.attach(0));
  bindLinMipUniforms(gl, u, linMipObj, ctx.DYE_RES, 8);
  gl.uniform1f(u.uDark, fluidDarkMode(frame.dark, frame.args?.jets));
  if (u.uOverlay != null) gl.uniform1f(u.uOverlay, frame.overlay ? 1.0 : 0.0);
  gl.uniform1i(u.uDyeRes, ctx.DYE_RES);
  gl.uniform1i(u.uFilter, filterVal);
  if (u.uUseMip != null) gl.uniform1f(u.uUseMip, useMip ? 1.0 : 0.0);
  if (u.uHasFunnel != null) gl.uniform1i(u.uHasFunnel, ctx.currentDomain && ctx.currentDomain.hasFunnel ? 1 : 0);
  if (u.uMsCascade != null) gl.uniform1f(u.uMsCascade, ctx.multiscale ? 1.0 : 0.0);
  if (u.uSimTime != null) gl.uniform1f(u.uSimTime, ctx.simTime);
  if (u.uDyeOnly != null) gl.uniform1i(u.uDyeOnly, ctx.dyeOnly ? 1 : 0);
  bindCuspDisplay(ctx, u, hasCusps, showCusps);
  bindHypChildDisplay(ctx, u, hypChildOn, nTaps, mAlphaR, activePlay);
}

function drawDisplayHPass(
  ctx, frame, dispH, M, wallCount, meshMode, meshR, meshYMax, drawVerts,
  hasCusps, showCusps, hypChildOn, useMip, outW, outH, nTaps, shutOpen, turnVal,
  mAlphaR, activePlay, opaqueRim, dstLinear, prevM, flowX, linMipObj = null
) {
  const gl = ctx.gl, u = dispH.u;
  gl.useProgram(dispH.prog);
  bindCommonDisplayHUniforms(ctx, frame, u, ctx.displayDye(), meshMode, meshR, meshYMax, outW, outH, outW / Math.max(1, frame.wPx), frame.shutFilter, useMip, hasCusps, showCusps, hypChildOn, nTaps, mAlphaR, activePlay, linMipObj);
  gl.uniformMatrix3fv(u.uPicToDom, false, toColMajor3(M, ctx.mat3Scratch));
  frame.uhpPeriod = uhpPeriodPx(ctx.currentDomain, M, frame.G, nTaps > 1 ? prevM : null);
  gl.uniform1f(u.uUhpPeriod, frame.uhpPeriod);
  gl.uniform1i(u.uTaps, nTaps);
  gl.uniform1f(u.uOpen, shutOpen);
  gl.uniform1f(u.uTurn, turnVal);
  if (u.uZoomLogDelta != null) gl.uniform1f(u.uZoomLogDelta, nTaps > 1 && frame.G.chartId !== 1 && frame.G.chartId !== BAND_ID ? frame.before?.zoomLogDelta || 0 : 0);
  if (u.uZoomOffset != null && nTaps > 1) {
    if (frame.G.deep) {
      gl.uniform2f(u.uZoomOffset, frame.W * 0.5 - (frame.before?.zoomOffsetX || 0), frame.H * 0.5 - (frame.before?.zoomOffsetY || 0));
    } else {
      gl.uniform2f(u.uZoomOffset, frame.before?.zoomOffsetX || 0, frame.before?.zoomOffsetY || 0);
    }
  }
  if (prevM) gl.uniformMatrix3fv(u.uPicToDomPrev, false, toColMajor3(prevM, ctx.mat3Scratch));
  gl.uniform1i(u.uWallCount, wallCount);
  gl.uniform1i(u.uMaxFoldSteps, ctx.MAX_FOLD_STEPS);
  gl.uniform1f(u.uInradiusCosh, ctx.inradiusCosh);
  if (u.uOpaqueRim != null) gl.uniform1f(u.uOpaqueRim, opaqueRim);
  if (u.uDstLinear != null) gl.uniform1f(u.uDstLinear, dstLinear);
  if (u.uFlowGen != null) {
    if (flowX) {
      const fd = flowX.br * flowX.br + flowX.bi * flowX.bi - flowX.k * flowX.k;
      gl.uniform4f(u.uFlowGen, flowX.k || 0, flowX.br || 0, flowX.bi || 0, fd);
    } else gl.uniform4f(u.uFlowGen, 0, 0, 0, 0);
  }
  const hasColorSym = !!(ctx.currentDomain && ctx.currentDomain.colorSym);
  const perm = (frame.picToDom && frame.picToDom.colorPerm) || [0, 1, 2];
  if (u.uColorSym != null) gl.uniform1i(u.uColorSym, hasColorSym ? 1 : 0);
  if (u.uColorPerm0 != null) gl.uniform3f(u.uColorPerm0, perm[0], perm[1], perm[2]);
  bindInkBasis(gl, u, hasColorSym ? ctx.currentDomain.colorSym.basis : null);
  gl.bindVertexArray(ctx.emptyVao);
  gl.drawArrays(gl.TRIANGLES, 0, drawVerts);
}

// In the common disc coordinates the velocity is b + 2ikz - conj(b)z²,
// plus a radial term r*z. Averaging the dot product over the unit disc
// cancels the cross terms. The mean squared radius is 1/2 and the mean
// fourth power 1/3, giving weights 4/3, 2, 1/2 for b, k, r.
function flowDot(a, r, b, s) {
  return 8 * (a.br * b.br + a.bi * b.bi) + 12 * a.k * b.k + 3 * r * s;
}

// The passes can extrapolate only along the current step. Use the part
// of the preceding travel in that direction. A reversal has none.
// A mirror crossing alone is harmless: the common reflection cancels
// in M⁻¹ * before.M, leaving both generators in picture coordinates.
function previousFlowTravel(ctx, frame, X, radial) {
  const p = ctx.lastHypFlow;
  if (!(frame.stepBeforePx > 0) || p.at !== ctx.renderCount - 1 || p.domain !== ctx.domainSeq
      || p.chart !== frame.G.chartId || p.angle !== frame.uhpAngle) return 0;
  // Equal changes of radius about different points can move the
  // same pixel in opposite directions. End the trail at a pivot change,
  // unless the two ways part by less than can be told (exposure.js).
  const pivotBaseX = frame.G.deep ? frame.W * 0.5 : frame.cx;
  const pivotBaseY = frame.G.deep ? frame.H * 0.5 : frame.cy;
  if (radial && !zoomPivotHolds(pivotBaseX - (frame.before.zoomOffsetX || 0) - p.pivotX,
    pivotBaseY - (frame.before.zoomOffsetY || 0) - p.pivotY, radial)) return 0;
  const dot = flowDot(X, radial, p.X, p.radial);
  if (!(dot > 0)) return 0;
  const scale = Math.sqrt(flowDot(X, radial, X, radial) * flowDot(p.X, p.radial, p.X, p.radial));
  const alignment = dot / scale;
  if (!(alignment > 1e-12)) return 0;
  return alignment >= 1 - 1e-12 ? frame.stepBeforePx : alignment * frame.stepBeforePx;
}

// (what the hyperbolic flow shutter's levers read, filled before each call)
const flowShortPassesS = { G: null, fastTouchShut: false };
const flowShortPassesOut = { tabletUhpFlow: false, shortPasses: false };
const hypFlowLowBlurS = { tapCap: 0, tierR: 0, gpuHot: false, G: null, wPx: 0, hPx: 0, displayFilterKnob: undefined, stepRateKnob: undefined };
const flowPassesS = { fastTouchShut: false, tabletUhpFlow: false, lowBlur: false, tentTravel: 0, FLOW_MAX_TAPS, shortPasses: false };
const flowPassesOut = { n0: 1, n1: 0, n2: 0, passes: 2 };
const bandReads = new Float32Array(8);
function renderHyperbolicShutterComposite(
  ctx, frame, M, wallCount, meshMode, meshR, meshYMax, drawVerts,
  mainOutFbo, hasCusps, showCusps, hypChildOn, useMip = false, linMipObj = null
) {
  const {
    W, H, wPx, hPx, cx, cy, Rpx, curDpr, G, before, tierR,
    useFastShutter, tapCap, shut, nTaps, shutOpen, turnVal, baseShutScale, mAlphaR,
  } = frame;
  const gl = ctx.gl;
  const stepOpen = frameShutStep(frame);

  // Always measure the exposed step. Halving a double turn's chord can
  // make a half turn look stationary and disable the flow passes entirely.
  const sShort = flowShortPassesS;
  const radial = shut && G.chartId !== 1 && G.chartId !== BAND_ID ? before.zoomLogDelta || 0 : 0;
  sShort.G = G; sShort.fastTouchShut = frame.fastTouchShut;
  const { tabletUhpFlow, shortPasses } = plan.flowShortPasses(frame.devNow, sShort, flowShortPassesOut);
  let flowX = null;
  let flowTravelPx = 0;
  if (shut && useFastShutter && G.deep && radial) {
    flowX = ZERO_FLOW_X;
    const pvX = W * 0.5 - (before.zoomOffsetX || 0);
    const pvY = H * 0.5 - (before.zoomOffsetY || 0);
    const maxR = Math.max(
      Math.hypot(pvX, pvY), Math.hypot(W - pvX, pvY),
      Math.hypot(pvX, H - pvY), Math.hypot(W - pvX, H - pvY)
    );
    flowTravelPx = maxR * Math.abs(radial) * stepOpen;
  } else if (!G.deep && shut && useFastShutter && before && before.M && M) {
    const Sstep = invO21Mul(M, before.M, invO21Scratch);
    flowX = genLog(so21StepToPSU(Sstep), 1.0);
    flowTravelPx = hypFlowTravelPx(G, W, H, flowX, stepOpen, Rpx);
    if (radial) flowTravelPx += radialTravelPx(radial, Rpx, cx, cy, W, H, before.zoomOffsetX, before.zoomOffsetY) * stepOpen;
  }
  // (the hot card and the two knobs are read at every call, in their order: each read does nothing else)
  const sBlur = hypFlowLowBlurS;
  sBlur.tapCap = tapCap; sBlur.tierR = tierR; sBlur.gpuHot = ctx.gpuHot; sBlur.G = G; sBlur.wPx = wPx; sBlur.hPx = hPx;
  sBlur.displayFilterKnob = ctx.readKnob('fluid.displayFilter'); sBlur.stepRateKnob = ctx.readKnob('fluid.stepRate');
  const lowBlur = plan.hypFlowLowBlur(ctx.dev, sBlur) || (wPx * hPx > 6e6 && mAlphaR > 0.20);
  // Allocate shutter FBOs at full device baseline (baseShutScale) once at rest and scale the active
  // viewport + uSrcScale during movingTouch (0.75x on tablet, 0.67x on phone) for zero FBO reallocation
  // and smooth restoration at rest without any pixel-intensity discontinuity.
  const baseW = Math.max(64, Math.round(wPx * baseShutScale));
  const baseH = Math.max(64, Math.round(hPx * baseShutScale));
  if (frame.leastShutScale < 1 && flowX) {
    const hiResLeast = wPx * hPx > 4e6 ? Math.max(0.55, Math.sqrt(3.6e6 / (wPx * hPx))) : 1.0;
    ctx.curShutScale = movingScale(flowTravelPx * (stepOpen / Math.max(1e-6, shutOpen)) * curDpr, Math.min(frame.leastShutScale, hiResLeast));
  }
  const curShutScale = ctx.curShutScale;
  const shutW = Math.max(64, Math.min(baseW, Math.round(wPx * curShutScale)));
  const shutH = Math.max(64, Math.min(baseH, Math.round(hPx * curShutScale)));
  const flowProgReady = ctx.peekFlowFluidHP
    ? ctx.peekFlowFluidHP
    : (ctx.hasParallelCompile ? (typeof ctx.stageCorePending === 'function' && ctx.stageCorePending('H'), null) : ctx.ensureFlowFluidHP());
  const canFlowBlur = !!(
    shut && useFastShutter && flowX && flowTravelPx * shutOpen >= 0.35 * stepOpen
    && flowProgReady && ctx.ensureShutFbos(baseW, baseH)
  );
  if (canFlowBlur) {
    const shutSharpFbo = ctx.shutSharpFbo;
    const shutTmpFbo = ctx.shutTmpFbo;
    const shutTmpSrgb = ctx.shutTmpSrgb;
    // 1. Render ONE sharp frame (single fold/px) with opaque disc interior into shutSharpFbo.
    gl.bindFramebuffer(gl.FRAMEBUFFER, shutSharpFbo.fbo);
    ctx.syncViewport(shutW, shutH);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    drawDisplayHPass(
      ctx, frame, ctx.displayHFastP, M, wallCount, meshMode, meshR, meshYMax, drawVerts,
      hasCusps, showCusps, hypChildOn, useMip, shutW, shutH, 0, 0.0, 0.0, 0, false,
      1.0, shutTmpSrgb ? 1.0 : 0.0, null, null, linMipObj
    );

    // 2. Follow the exact Lie-group flow (PSU(1,1) Disc/Klein, PSL(2,R) UHP): the even average of the
    //    sharp frame along the step, from where the picture stood a frame ago to where it stands now (tentT, in
    //    steps: 1 is the whole way back to `before`), and behind it, where the frame is fast, the soft end.
    const tentT = stepOpen;
    const tentTravel = flowTravelPx;
    const sPasses = flowPassesS;
    sPasses.fastTouchShut = frame.fastTouchShut; sPasses.tabletUhpFlow = tabletUhpFlow; sPasses.lowBlur = lowBlur; sPasses.tentTravel = tentTravel; sPasses.shortPasses = shortPasses;
    const fPasses = plan.flowPasses(ctx.dev, sPasses, flowPassesOut);
    let n0 = fPasses.n0, n1 = fPasses.n1, n2 = fPasses.n2;
    const couldExtend = frame.shutFrames > 1 && frame.stepBeforePx > 0;
    frame.stepBeforePx = previousFlowTravel(ctx, frame, flowX, radial);
    const soft = softEndOf(ctx, frame, tentTravel), reachT = tentT * (1 + soft);
    // Keep the sample spacing through a reversal, even on a long swipe.
    // The first swipe after rest keeps the touch budget of flowPasses.
    if (soft > 0 || ((!shortPasses || couldExtend) && tentTravel > n0 * n1 * n2 * TAP_PITCH_PX)) {
      ({ n0, n1, n2 } = softFlowPlan({ n1, n2 }, tentTravel * (1 + soft), shortPasses));
    }
    const passes = n0 > 1 ? 3 : 2;
    ctx.lastFlowTaps = {
      // Density is per camera step. A partial exposure packs the same
      // moments into a shorter distance and leaves part of the step bare.
      n0, n1, n2, total: (n0 > 1 ? n0 : 0) + n1 + n2, effective: Math.floor(n0 * n1 * n2 / reachT + 1e-9), passes, jitter: false,
      tentTravel, prevTravel: frame.stepBeforePx, steps: reachT,
    };
    const fp = ctx.flowFluidHP, fu = fp.u, isUhpF = G.chartId === 1 || G.chartId === BAND_ID, flowTapsBuf = ctx.flowTapsBuf;
    gl.useProgram(fp.prog);
    // The disc and Klein flows stay inside the disc. Clamping a tap to the
    // viewport also stays inside when the centre is on screen. Leave room
    // for the final AA edge and two bilinear reads at the active resolution.
    const boundDisc = !G.deep && !isUhpF && cx >= 0 && cx <= W && cy >= 0 && cy <= H
      && Rpx < Math.hypot(Math.max(cx, W - cx), Math.max(cy, H - cy));
    const guard = 4 * Math.max(W / shutW, H / shutH, 1 / curDpr);
    setMeshUniforms(gl, fu, cx, cy, W, H, boundDisc ? meshMode : 0, (Rpx + guard) / COS_PI_12, H);
    gl.uniform1i(fu.uChart, G.chartId);
    bindDeepUniforms(gl, fu, G);
    bindRadialUniform(gl, fu, G);
    gl.uniform4f(fu.uRect, cx, H - cy, G.deep ? 1 : Rpx, radial);
    if (radial) {
      if (G.deep) {
        gl.uniform2f(fu.uZoomOffset, W * 0.5 - (before.zoomOffsetX || 0), H * 0.5 + (before.zoomOffsetY || 0));
      } else {
        gl.uniform2f(fu.uZoomOffset, (before.zoomOffsetX || 0) / Rpx, -(before.zoomOffsetY || 0) / Rpx);
      }
    }
    gl.uniform4f(fu.uUhp, H - G.y0, G.S, G.cosA, G.sinA);
    gl.uniform2f(fu.uCssSize, W, H);
    if (fu.uSrcScale != null) gl.uniform2f(fu.uSrcScale, shutW / baseW, shutH / baseH);
    gl.uniform1f(fu.uDpr, curDpr);
    gl.uniform1f(fu.uSrcFlipY, 0.0);

    const runFlowPass = (outFbo, w, h, srcFbo, srcLin, dstLin, rim, tapsCount, tau0, tau1, softNow = 0) => {
      if (G.chartId === BAND_ID && !rim && !softNow && tau0 === -tau1) {
        const span = bandInnerSpan(flowX, tau1 - tau0, tapsCount, G.S * (G.upright ? shutH / H : shutW / W));
        if (span) {
          // Report actual texture reads, keeping the equivalent exposure
          // density and the outer pass's interval spacing unchanged.
          ctx.lastFlowTaps.total -= tapsCount - 2;
          tapsCount = 2;
          tau0 = -span / 2;
          tau1 = span / 2;
        }
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, outFbo);
      if (outFbo === mainOutFbo) ctx.syncViewport(w, h);
      else if (boundDisc) gl.clear(gl.COLOR_BUFFER_BIT); // No stale corners on reused targets.
      gl.uniform2f(fu.uDstInv, 1 / w, 1 / h);
      gl.uniform1i(fu.uSrc, srcFbo.attach(0));
      gl.uniform1f(fu.uSrcLinear, srcLin);
      gl.uniform1f(fu.uDstLinear, dstLin);
      gl.uniform1f(fu.uApplyRim, rim);
      gl.uniform1i(fu.uTaps, tapsCount);
      fillFlowTapMatsH(flowTapsBuf, flowX, tau0, tau1, tapsCount, isUhpF, G.cosA, G.sinA);
      if (G.chartId === BAND_ID) {
        // Combining samples requires bilinear filtering in linear light,
        // equal weights and matching source and destination texel centres.
        const pairs = rim && !softNow && srcLin && w === shutW && h === shutH &&
          Math.abs(flowX.bi) + Math.abs(flowX.k) <= 1e-12
          ? bandOuterPairs(bandReads, 2 * flowX.br * G.sinA * tau1 * G.S * (G.upright ? h / H : w / W), tapsCount) : 0;
        gl.uniform1i(fu.uBandPairs, pairs);
        if (pairs) gl.uniform2fv(fu.uBandReads, bandReads);
      }
      if (radial) {
        // Same midpoints as the camera matrices. Centre the inner passes
        // on zero so their scales multiply to the full exposure's scale.
        const stride = radial * (tau1 - tau0) / tapsCount;
        gl.uniform2f(fu.uRadiusStep, Math.exp(radial * tau0 + stride / 2), Math.exp(stride));
      }
      gl.uniform4fv(fu.uTapsMat, flowTapsBuf);
      bindTapLight(ctx, fu, tapsCount, softNow);
      gl.drawArrays(gl.TRIANGLES, 0, boundDisc ? drawVerts : 3);
    };
    const srgbF = shutTmpSrgb ? 1.0 : 0.0;
    // Only the last pass spans the exposure. Each earlier pass fills one interval of the next,
    // centred on its midpoint. The n0 * n1 * n2 moments then cover [0, reachT] evenly, none
    // ahead of this pose, and none beyond the previous one but the soft end's, whose shape the
    // last pass's weights are. Reuse the same two offscreen textures.
    const span1 = reachT / n2;
    let src = shutSharpFbo, dst = shutTmpFbo;
    if (n0 > 1) {
      const span0 = span1 / n1;
      runFlowPass(dst.fbo, shutW, shutH, src, srgbF, srgbF, 0.0, n0, -0.5 * span0, 0.5 * span0);
      src = shutTmpFbo;
      dst = shutSharpFbo;
    }
    runFlowPass(dst.fbo, shutW, shutH, src, srgbF, srgbF, 0.0, n1, -0.5 * span1, 0.5 * span1);
    runFlowPass(mainOutFbo, wPx, hPx, dst, srgbF, 0.0, 1.0, n2, 0, reachT, soft);
    const history = ctx.lastHypFlow;
    history.at = ctx.renderCount;
    history.domain = ctx.domainSeq;
    history.chart = G.chartId;
    history.angle = frame.uhpAngle;
    history.X = flowX;
    history.radial = radial;
    history.pivotX = (G.deep ? W * 0.5 : cx) - (before.zoomOffsetX || 0);
    history.pivotY = (G.deep ? H * 0.5 : cy) - (before.zoomOffsetY || 0);
    if (ctx.perfHooks && typeof ctx.perfHooks.addCount === 'function') ctx.perfHooks.addCount('fboPasses', passes);
  } else {
    ctx.lastFlowTaps = shut ? {
      n1: nTaps, n2: 0, total: nTaps, effective: Math.floor(nTaps / stepOpen + 1e-9),
      passes: 1, jitter: true, steps: stepOpen,
    } : null;
    // (the one-pass shutter, where the flow passes cannot run: the same step and no longer, `stepOpen` of the way
    //  back to `before`. It was `shutOpen`, twice the step, the second half beyond where the picture had stood.)
    drawDisplayHPass(
      ctx, frame, useFastShutter ? ctx.displayHFastP : ctx.ensureDisplayHP(),
      M, wallCount, meshMode, meshR, meshYMax, drawVerts,
      hasCusps, showCusps, hypChildOn, useMip, wPx, hPx, nTaps, stepOpen, turnVal, mAlphaR, !!frame.playing,
      0.0, 0.0, shut ? before.M : null, flowX, linMipObj
    );
  }
}

const hypLowTierS = { stepRateKnob: undefined, perfGovernor: undefined, useBilinear: 0 };
export function renderHyperbolicBranch(ctx, frame, out) {
  const {
    W, H, wPx, hPx, cx, cy, Rpx, curDpr, chart, uhpAngle, zoom, G,
    picToDom, dark, useBilinear, shut,
  } = frame;
  const gl = ctx.gl;
  const currentDomain = ctx.currentDomain;
  const cuspGL = ctx.cuspGL;
  const hasCusps = !!(cuspGL && cuspGL.count() > 0 && (!cuspGL.isReady || cuspGL.isReady(true)));
  const DYE_RES = ctx.DYE_RES;

  const M = (picToDom && picToDom.M) || IDENTITY_MAT3;
  const wallCount = Math.min(MAX_FLUID_WALLS, currentDomain.walls ? currentDomain.walls.length : 0);
  const hLow = hypLowTierS;
  hLow.stepRateKnob = ctx.readKnob('fluid.stepRate'); hLow.perfGovernor = flag('perf.governor'); hLow.useBilinear = useBilinear;
  const lowTierH = plan.hypLowTier(ctx.dev, hLow);
  const { hypPlan, parentGridH, hypChildOn } = syncHyperbolicChild(ctx, frame, M, lowTierH);
  showTurnFilm(ctx, ctx.hypZoomGL, hypChildOn);

  const isUhp = G.chartId === 1 || G.chartId === BAND_ID;   // (a picture that is a rectangle of the plane, and no round)
  const meshMode = G.deep ? 0 : (isUhp ? 2 : 1);
  const meshR = (G.deep || isUhp) ? 0 : (Rpx + 3.0 / curDpr) / COS_PI_12;
  const meshYMax = G.deep ? H : (isUhp ? Math.max(0, Math.min(H, G.y0 + 3.0 / curDpr)) : H);
  const drawVerts = G.deep ? 3 : (isUhp ? 6 : 30);

  const { showCusps, needCuspUv, canCacheUv } = maybeBakeStaticDisplayUv(
    ctx, frame, M, wallCount, meshMode, meshR, meshYMax, drawVerts, isUhp, hasCusps,
  );
  const hypZoomGLPre = ctx.hypZoomGL;
  const hPreBlend = (hypChildOn && hypZoomGLPre && hypZoomGLPre.isActive())
    ? (Number.isFinite(ctx.lastHypEffBlend) && ctx.lastHypEffBlend > 0 ? ctx.lastHypEffBlend : hypZoomGLPre.blendWeight())
    : 0;
  const hPreActive = !!(hypChildOn && hypZoomGLPre && hypZoomGLPre.isActive() && isChildActiveNow(ctx.prevRenderInfo.childActive, hPreBlend));
  const wiPre = hPreActive && typeof hypZoomGLPre.winInfo === 'function' ? hypZoomGLPre.winInfo() : null;
  const preGridH = hPreActive
    ? computeViewportPptGrid(currentDomain, chart, {
        W, H, zoom, uhpAngle, G, dpr: curDpr, dyeRes: DYE_RES, simRes: ctx.SIM_RES, M, maxFoldSteps: ctx.MAX_FOLD_STEPS,
        hypChild: {
          active: true, halfR: hypZoomGLPre.halfR(), dyeRes: hypZoomGLPre.dyeRes, simRes: hypZoomGLPre.simRes, blendWeight: hPreBlend,
          invC: typeof hypZoomGLPre.childInvC === 'function' ? hypZoomGLPre.childInvC() : hypPlan.Cinv,
          ...(wiPre ? { mode: wiPre.mode, center: wiPre.center, half: wiPre.half, dyeW: wiPre.dyeW, dyeH: wiPre.dyeH, simW: wiPre.simW, simH: wiPre.simH, feather: wiPre.feather } : null),
        },
      })
    : parentGridH;
  beginTwoDBloomScene(ctx, frame, out, true, preGridH.centerPpt);
  const mainOutFbo = out.shockActive ? out.shockPassRef.sceneFbo().fbo : (out.bloomActive ? out.bloomPassRef.sceneFbo().fbo : null);
  if (out.shockActive && out.shockPassRef) {
    out.shockVelFn = () => {
      if (ctx.wallUbo) gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, ctx.wallUbo);
      out.shockPassRef.renderVelocityH({
        velTex: ctx.velFbo?.read?.tex || null,
        chartId: G.chartId,
        uhp: [G.y0, G.S, G.cosA, G.sinA],
        center: [cx, cy],
        rpx: G.deep ? 1 : Rpx,
        deep: G.deep || null,
        radial: G.chartId === 5 ? G : null,
        size: [W, H],
        picToDom: M,
        uhpPeriod: frame.uhpPeriod || 0,
        wallCount,
        maxFoldSteps: ctx.MAX_FOLD_STEPS,
        inradiusCosh: ctx.inradiusCosh,
        domCenter: [ctx.domCx, ctx.domCy],
        domHalf: [ctx.domHx, ctx.domHy],
        forceSync: shockForceSyncNow(ctx, frame),
      });
    };
  }

  const uvCache = ctx.uvCache;
  frame.uhpPeriod = null;
  if (!isUhp || meshYMax > 0) {
    const shownDyeFbo = ctx.displayDye();
    // The fine window covers the magnified region only. The disc rim and
    // half-plane horizon still need the parent pyramid, especially when
    // the shutter's active resolution falls during a fast touch.
    const canMip = !!(gl.LINEAR_MIPMAP_LINEAR && typeof gl.generateMipmap === 'function');
    const hasColorSymH = !!(currentDomain && currentDomain.colorSym);
    const linMipObjH = canMip && !frame.overlay && !hasColorSymH && !currentDomain.hasFunnel
      ? prepareLinMip(ctx, shownDyeFbo, fluidDarkMode(dark, frame.args?.jets), gl.CLAMP_TO_EDGE, mainOutFbo, wPx, hPx)
      : null;
    const mipTargetH = linMipObjH || shownDyeFbo;
    const didMip = canMip && (linMipObjH ? true : setMipFilter(gl, shownDyeFbo, true));
    const cuspMip = didMip && showCusps;
    try {
      if (cuspMip) ctx.cuspGL.displayMip(setMipFilter, true);
      if (!shut && canCacheUv && uvCache.valid && uvCache.fbo && uvCache.fbo.isCusp === needCuspUv) {
        frame.uhpPeriod = uvCache.uhpPeriod;
        const displayCachedHP = ctx.displayCachedHP;
        gl.useProgram(displayCachedHP.prog);
        bindCommonDisplayHUniforms(ctx, frame, displayCachedHP.u, shownDyeFbo, meshMode, meshR, meshYMax, wPx, hPx, 1, useBilinear, didMip, hasCusps && needCuspUv, needCuspUv, hypChildOn, 0, 0, false, linMipObjH);
        gl.uniform1i(displayCachedHP.u.uDisplayUv, uvCache.fbo.attach(5));
        gl.bindVertexArray(ctx.emptyVao);
        gl.drawArrays(gl.TRIANGLES, 0, drawVerts);
      } else {
        renderHyperbolicShutterComposite(
          ctx, frame, M, wallCount, meshMode, meshR, meshYMax, drawVerts,
          mainOutFbo, hasCusps, showCusps, hypChildOn, didMip, linMipObjH,
        );
      }
    } finally {
      if (cuspMip) ctx.cuspGL.displayMip(setMipFilter, false);
      if (didMip) setMipFilter(gl, mipTargetH, false);
    }
  }

  const hypZoomGL = ctx.hypZoomGL;
  const hChildBlendRaw = (hypChildOn && hypZoomGL && hypZoomGL.isActive())
    ? (Number.isFinite(ctx.lastHypEffBlend) ? ctx.lastHypEffBlend : hypZoomGL.blendWeight())
    : 0;
  const hChildActive = !!(hypChildOn && hypZoomGL && hypZoomGL.isActive() && isChildActiveNow(ctx.prevRenderInfo.childActive, hChildBlendRaw));
  const wiPost = hChildActive && typeof hypZoomGL.winInfo === 'function' ? hypZoomGL.winInfo() : null;
  const fidelityGridH = hChildActive
    ? computeViewportPptGrid(currentDomain, chart, {
        W, H, zoom, uhpAngle, G, dpr: curDpr, dyeRes: DYE_RES, simRes: ctx.SIM_RES, M, maxFoldSteps: ctx.MAX_FOLD_STEPS,
        hypChild: {
          active: true, halfR: hypZoomGL.halfR(), dyeRes: hypZoomGL.dyeRes, simRes: hypZoomGL.simRes, blendWeight: hChildBlendRaw,
          invC: typeof hypZoomGL.childInvC === 'function' ? hypZoomGL.childInvC() : hypPlan.Cinv,
          ...(wiPost ? { mode: wiPost.mode, center: wiPost.center, half: wiPost.half, dyeW: wiPost.dyeW, dyeH: wiPost.dyeH, simW: wiPost.simW, simH: wiPost.simH, feather: wiPost.feather } : null),
        },
      })
    : parentGridH;
  setFidelityOut(out, fidelityGridH, parentGridH, hChildActive, hChildActive ? 2 * hypZoomGL.halfR() : 0, W, H);
  // Sample from the actual uniform (or the baked UVs), never a second
  // guess about the shutter path. No extra WebGL work or readback.
  if (isUhp && frame.uhpPeriod != null) {
    const now = performance.now();
    // A short turn can lose periodic reduction and go back to the
    // cached view before the next poll. Check that direct pass too,
    // but never resample it every frame at the boundary.
    if (frame.foldDomain !== ctx.domainSeq || now >= frame.foldDue ||
        (!frame.uhpPeriod && now >= frame.directDue)) {
      frame.foldDomain = ctx.domainSeq;
      frame.foldDue = now + 250;
      if (!frame.uhpPeriod) frame.directDue = frame.foldDue;
      out.uhpFold = sampleUhpFold(G, M, currentDomain.walls, wallCount, ctx.inradiusCosh,
        ctx.MAX_FOLD_STEPS, frame.uhpPeriod);
    }
  }
}

export function finishTwoDRender(ctx, frame, out) {
  const { wPx, hPx, dark, useBilinear, kindNow, zooming, resized2D, shut, bloomLevels, mAlphaR, tierR } = frame;
  const gl = ctx.gl;

  let shockTex = null;
  if (out.shockActive && out.shockPassRef && out.shockPlan) {
    if (typeof out.shockVelFn === 'function') out.shockVelFn();
    shockTex = out.shockPassRef.apply({
      wPx,
      hPx,
      strength: out.shockPlan.strength,
      iters: out.shockPlan.iters,
      maxRadius: out.shockPlan.maxRadius,
      tensorScale: out.shockPlan.tensorScale,
      targetFbo: out.bloomActive ? undefined : null,
    });
    ctx.setVp(0, 0);
  }
  if (out.bloomActive && out.bloomPassRef) {
    out.bloomPassRef.endAndComposite({
      dark, wPx, hPx, levels: bloomLevels, motionAlpha: mAlphaR, paintShine: ctx.paintShine,
      fast: isFastBloom(ctx, frame, out.fidelityChildActive),
      ...(shockTex ? { sceneTex: shockTex } : null),
    });
    ctx.setVp(0, 0);
    ctx.lastSceneTex = shockTex || out.bloomPassRef.sceneTex();
  } else if (shockTex) {
    ctx.lastSceneTex = shockTex;
  }
  ctx.shockActive = !!(out.shockActive && shockTex);
  ctx.shockStrength = ctx.shockActive ? out.shockPlan.strength : 0;
  // Leave the other geometry for after the gesture. The brush has its
  // own input flag, and autonomous Play still gets one program a frame.
  const movingHand = ctx.activeMovingTouch || frame.movingTouch || frame.painting;
  if (!resized2D && !zooming && !shut && !movingHand) {
    const warmedCore = (ctx.hasParallelCompile && typeof ctx.warmCorePendingStep === 'function')
      ? ctx.warmCorePendingStep()
      : false;
    if (!warmedCore && ctx.renderCount >= 6) {
      ctx.warmLazyProgramsStep();
    }
    const shutSharpFbo = ctx.shutSharpFbo;
    const shutTmpFbo = ctx.shutTmpFbo;
    if (ctx.renderCount >= 1 && (!shutSharpFbo || !shutTmpFbo || shutSharpFbo.w < wPx || shutSharpFbo.h < hPx)) {
      ctx.ensureShutFbos(Math.max(64, wPx), Math.max(64, hPx));
    }
  } else if (!movingHand && ctx.renderCount >= 3 && typeof ctx.stageOnePending === 'function') {
    if (!ctx.stageOnePending() && ctx.hasParallelCompile && typeof ctx.warmCorePendingStep === 'function') {
      ctx.warmCorePendingStep({ skipPso: true });
    }
  }
  const filterName = useBilinear ? 'bilinear' : 'catmull';
  const effBloom = out.bloomActive ? bloomLevels : 0;
  const hypZoomGL = ctx.hypZoomGL;
  const zoomGL = ctx.zoomGL;
  const curChildBlend = out.fidelityChildActive
    ? (kindNow === 'H' && hypZoomGL && typeof hypZoomGL.blendWeight === 'function'
      ? (Number.isFinite(ctx.lastHypEffBlend) ? ctx.lastHypEffBlend : hypZoomGL.blendWeight())
      : (kindNow === 'E' && zoomGL && typeof zoomGL.blendWeight === 'function' ? zoomGL.blendWeight() : 0))
    : 0;
  recordRenderTransitionsAndMetrics(
    ctx,
    frame,
    ctx.SIM_RES,
    ctx.DYE_RES,
    filterName,
    effBloom,
    out.fidelityChildActive,
    out.fidelityChildSpan,
    curChildBlend,
    out.fidelityPpt,
    out.fidelityCenterPpt,
    out.fidelityWorstPpt,
    kindNow === 'H' ? 'fluid-h' : 'fluid-e',
    out.fidelityParentWorstPpt,
    out.fidelitySimPpt
  );
  if (out.fidelityCenterSimPpt > 0) ctx.lastFidelityMetrics.centerSimPpt = out.fidelityCenterSimPpt;

  gl.bindVertexArray(null);
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, null);
  ctx.setLastWritten(null, false);
  return true;
}
