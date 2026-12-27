// fluid-shaders-chart-shut.js — the shaders of a flat pattern's exposure in the charts that bend it: the one pass that
// folds every moment into the piece (fluid-display-chart-shut.js), and the four of a turning Riemann sphere's sheet
// (fluid-riemann-sheet-gl.js).

import { GLSL_HDR, RIM_AHEAD_GLSL, TAP_PHASE_GLSL, SOFT_LIGHT_GLSL, EUCLID_FOLD_SEAM_GLSL, fluidGroundGLSL, inkBaseGLSL, inkOverGLSL } from './fluid-shaders-common.js';
import { DISPLAY_VS, SHADE_FLUID_GLSL, E_CHART_UNIFORMS_GLSL, E_CHART_SCREEN_GLSL, E_CHART_UNPROJECT_GLSL, E_CHILD_DYE_GLSL, LIN_MIP_OPTICAL_GLSL } from './fluid-shaders-display.js';
import { SRGB_GLSL, GLOBE_SHADE_GLSL } from './gl-utils.js';

// (its uniforms, its screen and the point of the chart under a pixel are DISPLAY_E_FS's own words:
//  fluid-shaders-display-e.js, E_CHART_UNIFORMS_GLSL, E_CHART_SCREEN_GLSL, E_CHART_UNPROJECT_GLSL)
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
` + SRGB_GLSL + SHADE_FLUID_GLSL + TAP_PHASE_GLSL + SOFT_LIGHT_GLSL + EUCLID_FOLD_SEAM_GLSL + RIM_AHEAD_GLSL + `
vec4 sampleDyeBilinear(sampler2D tex, vec2 uv, float res, int frieze, float lod) {
  float eps = 0.5 / max(1.0, res);
  vec2 tc = frieze != 0 ? vec2(uv.x, clamp(uv.y, eps, 1.0 - eps)) : uv;
  return clamp(textureLod(tex, tc, lod), vec4(0.0), vec4(1.0));
}
// How much of a moment is on the picture whose place is p, in radii, and the next one's v further: as a place comes in over the rim behind the ball, the one that has it first is no whole one. (With whole moments alone, a line
// along that rim had one more than the next line, and they stood there as a comb: found Sat 26 Dec 2026, with the hand that takes the whole picture along.) And of a short exposure about p, as long as both ways to the next ones.
float rimShare(vec2 p, vec2 v) { return clamp(rimAhead(p, v), 0.0, 1.0); }
float rimShareOfSpan(vec2 p, vec2 v) { float s = clamp(rimAhead(p, v), -1.0, 1.0); return s >= 0.0 ? 1.0 - 0.5 * (1.0 - s) * (1.0 - s) : 0.5 * (1.0 + s) * (1.0 + s); }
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
export const E_CHART_SHUT_FS = E_CHART_SHUT_HEAD + `void main() {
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
      if (uZoomLogDelta != 0.0) {
        float g = exp(uZoomLogDelta * tFrac);
        vec2 at = pScreen.xy * g + uZoomOffset * (g - 1.0);
        wJ *= rimShare(at, (at + uZoomOffset) * uZoomLogDelta * uOpen / float(taps));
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
    vec2 xp = xmOf(uVi0p, uVi1p, wp), u0 = vec2(pos.x - uCenter.x, uCenter.y - pos.y) / uRpx;
    // (through a zoom, or a slide of the whole disc, another place of the plane stood at this pixel at each moment of the projective chart. Between the first of them and the last there is no straight way on the plane:
    // toward the rim it goes off to infinity)
    bool grew = uEuclidChart == 1 && uZoomLogDelta != 0.0;
    for (int j = 0; j < 72; j++) {
      if (j >= taps) break;
      float part = (float(j) + ph) / float(taps), wJ = softLight(part), tFrac = uOpen * part, far = infFade;
      vec2 xmJ = mix(xm, xp, tFrac);
      if (grew) {
        float g = exp(uZoomLogDelta * tFrac);
        vec2 at = u0 * g + uZoomOffset * (g - 1.0);
        float share = rimShare(at, (at + uZoomOffset) * uZoomLogDelta * uOpen / float(taps)), left = max(6e-4, 1.0 - dot(at, at));
        if (share <= 0.0 && j > 0) break;
        if (share > 0.0) {
          vec2 wpJ = uEuclidParam.x * at * inversesqrt(left);
          xmJ = mix(xmOf(uVi0, uVi1, wpJ), xmOf(uVi0p, uVi1p, wpJ), tFrac);
          far = smoothstep(0.002, 0.030, left);
          wJ *= share;
        }
      }
      wSum += wJ;
      float edgeF = uFrieze != 0 ? smoothstep(pxFadeF, -0.5 * pxFadeF, abs(xmJ.y) - uStripHalf) : 1.0;
      vec4 dJ = evalTapEShut(xmJ, uFrieze, 0.0) * (far * edgeF);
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
  globeShade = ` + GLOBE_SHADE_GLSL + `;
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
export const E_RIEM_SHEET_FS = E_RIEM_SHEET_HEAD + `void main() {
  vec2 u = sheetTexelU();
  float r2 = dot(u, u);
  // (nothing is read at the rim or past it: riemann-sheet.js, sheetZMin)
  if (r2 >= 1.0) discard;
  vec3 pSheet = vec3(u, sqrt(1.0 - r2));
  o = sheetStored(sheetLight(pSheet, pSheet.z));
}`;
export const E_RIEM_READ_FS = E_RIEM_SHEET_HEAD + `void main() {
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
    vec3 next = advanceSheet(pj, uSheetStep);
    if (uZoomLogDelta != 0.0) wJ *= rimShare(pj.xy, next.xy - pj.xy);
    acc += wJ * sheetAt(pj, pScreen.z);
    wSum += wJ;
    pj = next;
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
export const E_RIEM_SPAN_FS = E_RIEM_SHEET_HEAD + E_RIEM_SPAN_GLSL + `uniform float uSheetRim;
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
export const E_RIEM_SUM_FS = E_RIEM_SHEET_HEAD + E_RIEM_SPAN_GLSL + `uniform sampler2D uSpan;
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
    float fj = float(j);
    float wJ = min(fj, uSpanSteps.y) - min(max(0.0, fj - uSpanSteps.x), uSpanSteps.y);
    vec3 next = advanceSheet(pj, uSpanStride);
    if (uZoomLogDelta != 0.0) { wJ *= rimShareOfSpan(pj.xy, next.xy - pj.xy); if (wJ <= 0.0) { pj = next; continue; } }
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
    pj = next;
  }
  o = sheetFinish(wSum > 0.0 ? acc / wSum : sheetAt(pScreen, pScreen.z), globeShade, specMask, rimSoft, rimCov);
}`;

export const RIEM_UPSAMPLE_FS = GLSL_HDR + `uniform sampler2D uSrc;
uniform vec2 uDstInv;
out vec4 o;
void main() { o = texture(uSrc, gl_FragCoord.xy * uDstInv); }`;

/**
 * The programs of a flat pattern's exposure in a bent chart, by name, each with what it draws into (fluid-gl-warm.js): the one pass
 * and the upsampler of a picture painted smaller (fluid-display-chart-shut.js), and the four of a turning sphere's sheet
 * (fluid-riemann-sheet-gl.js).
 */
const program = (fs, into) => Object.freeze([DISPLAY_VS, fs, Object.freeze({ into })]);
export const CHART_PROGRAMS = Object.freeze({
  shut: program(E_CHART_SHUT_FS, 'shown'),
  up: program(RIEM_UPSAMPLE_FS, 'shown'),
  bake: program(E_RIEM_SHEET_FS, 'shutter'),
  read: program(E_RIEM_READ_FS, 'shown'),
  span: program(E_RIEM_SPAN_FS, 'shutter'),
  sum: program(E_RIEM_SUM_FS, 'shown'),
});
