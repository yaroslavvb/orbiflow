// fluid-shaders-chart-shut.js — the shaders of a flat pattern's exposure in the charts that bend it: the one pass that
// folds every moment into the piece (fluid-display-chart-shut.js), and the four of a turning Riemann sphere's sheet
// (fluid-riemann-sheet-gl.js).

import { GLSL_HDR, TAP_PHASE_GLSL, SOFT_LIGHT_GLSL, EUCLID_FOLD_SEAM_GLSL, fluidGroundGLSL, inkBaseGLSL, inkOverGLSL } from './fluid-shaders-common.js';
import {
  DISPLAY_VS, SHADE_FLUID_GLSL, E_CHART_UNIFORMS_GLSL, E_CHART_SCREEN_GLSL, E_CHART_UNPROJECT_GLSL, E_CHILD_UNIFORMS_GLSL, E_CHILD_DYE_GLSL, LIN_MIP_OPTICAL_GLSL,
} from './fluid-shaders-display.js';
import { SRGB_GLSL, GLOBE_SHADE_GLSL } from './gl-utils.js';

// (its uniforms, its screen and the point of the chart under a pixel are DISPLAY_E_FS's own words:
//  fluid-shaders-display-e.js, E_CHART_UNIFORMS_GLSL, E_CHART_SCREEN_GLSL, E_CHART_UNPROJECT_GLSL)
const E_CHART_SHUT_HEAD = GLSL_HDR + E_CHART_UNIFORMS_GLSL + `uniform int uSkipSymFold;
uniform float uOpen;
uniform int uTaps;
uniform float uTurn;
uniform vec3 uRosette;
` + E_CHILD_UNIFORMS_GLSL + `uniform float uRpx;
uniform float uDpr;
uniform int uEuclidChart;
uniform vec4 uEuclidParam;
uniform float uLinearLight;
uniform float uNoJit;
uniform float uUseMip;
out vec4 o;
` + SRGB_GLSL + SHADE_FLUID_GLSL + TAP_PHASE_GLSL + SOFT_LIGHT_GLSL + EUCLID_FOLD_SEAM_GLSL + E_CHART_SCREEN_GLSL + `
vec4 sampleDyeBilinear(sampler2D tex, vec2 uv, float res, int frieze, float lod) {
  float eps = 0.5 / max(1.0, res);
  vec2 tc = frieze != 0 ? vec2(uv.x, clamp(uv.y, eps, 1.0 - eps)) : uv;
  return clamp(textureLod(tex, tc, lod), vec4(0.0), vec4(1.0));
}
// A zoom takes the picture's edge along, and so does a hand that takes the whole picture: a moment in which the pixel stood beside the ball, or the disc, counts, and has no ink. (Until Mon 28 Dec 2026 such moments were left out, and the picture was cut where its
// edge stands now: in the strip that this had crossed since the picture before the light was 4 % of white off, QUEUE.md, item 17.)
// How much of a moment is on the picture, whose place stands so many px outside of the edge (past), and which goes so many px across that to the next: it stands for the time half way to the next on either side. (With whole ones a line along
// the edge had one moment more than the next line, and they stood there as a comb.) And of a short exposure about it, as long as two of those ways and strongest in the middle.
float onPicture(float past, float way) { return clamp(0.5 - past / max(way, 1.0 / uDpr), 0.0, 1.0); }
float spanOnPicture(float past, float way) { float s = clamp(-past / max(way, 1.0 / uDpr), -1.0, 1.0); return s >= 0.0 ? 1.0 - 0.5 * (1.0 - s) * (1.0 - s) : 0.5 * (1.0 + s) * (1.0 + s); }
float besideBall(vec2 d) { return ballRim(ballRoom(d)); }
float softBy(float past) { return smoothstep(0.0, 2.0, -past * uDpr); }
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
` + LIN_MIP_OPTICAL_GLSL + inkBaseGLSL('euclidInkBase') + inkOverGLSL('shadeEuclidInkOver', true);
export const E_CHART_SHUT_FS = E_CHART_SHUT_HEAD + `void main() {
  float rimCov = 1.0, rimSoft = 1.0, globeShade = 1.0, specMask = 1.0, localScale = max(1.0, uScaleE), infFade = 1.0;
  vec2 pos = screenPosE();
  bool zooms = uZoomLogDelta != 0.0 && (uEuclidChart == 1 || uEuclidChart == 2);
` + E_CHART_UNPROJECT_GLSL.replaceAll('if (rimCov <= 0.002) discard;', 'if (rimCov <= 0.002 && !zooms) discard;') + `
  // (in a zoom the moments say how much of the round picture there is; a strip's own edge lies over that)
  if (zooms) { rimCov = rimSoft = 1.0; if (uFrieze != 0) applyFriezeRimE(abs(xm.y), localScale, false, uEuclidChart == 2, rimCov, rimSoft); }
  float wAll = 0.0, soft = 0.0;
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
    float dyeScale = uUseMip > 0.5 ? riemannDyeScale(pScreen.z) : 0.0;
    bool useLinMipS = uHasLinMip > 0.5 && uUseMip > 0.5 && uFrieze == 0 && uRosette.x <= 0.0 && uOverlay <= 0.5;
    for (int j = 0; j < 72; j++) {
      if (j >= taps) break;
      float part = (float(j) + ph) / float(taps), wJ = softLight(part), tFrac = uOpen * part;
      vec3 eJ;
      float scaleJ = dyeScale, denomJ;
      if (zooms) {
        float grown = grownBy(uZoomLogDelta * tFrac), room, up;
        vec2 at = eBall.xy + grown * (eBall.xy - uZoomAbout);
        float past = besideBall(at);
        wAll += wJ;
        wJ *= onPicture(past, abs(besideBall(at + (at - uZoomAbout) * uZoomLogDelta * uOpen / float(taps)) - past));
        if (wJ <= 0.0) continue;
        soft += wJ * softBy(past);
        eJ = ballAt(at, room, up);
        eJ = ballMoved(eJ, ballUnit(eJ, up), tFrac);
        scaleJ = uUseMip > 0.5 ? riemannDyeScale(up) * (1.0 + grown) : 0.0;
      } else eJ = ballMoved(eBall, pScreen, tFrac);
      wSum += wJ;
      vec2 wpJ = ballPlane(eJ, denomJ);
      float lodJ = riemannLod(scaleJ / denomJ);
      vec2 xmJ = mix(xmOf(uVi0, uVi1, wpJ), xmOf(uVi0p, uVi1p, wpJ), tFrac);
      float fadeJ = uFrieze != 0 ? smoothstep(pxFadeF, -0.5 * pxFadeF, abs(xmJ.y) - uStripHalf) : 1.0;
      vec4 dJ = evalTapEShut(xmJ, uFrieze, lodJ) * fadeJ;
      dye += wJ * dJ;
      if (lit) {
        vec3 tapLin = srgbToLin(clamp(euclidInkBase(dJ, groundS), vec3(0.0), vec3(1.0)));
        float mipWJ = useLinMipS ? riemannLight(scaleJ / denomJ) : 0.0;
        if (mipWJ > 0.0) {
          vec2 uvRawJ = fract(vec2(uInv.x * xmJ.x + uInv.y * xmJ.y, uInv.z * xmJ.x + uInv.w * xmJ.y));
          float sfJ = 1.0;
          vec2 bUvJ = uSkipSymFold != 0 ? uvRawJ : foldSymEWithSeam(uvRawJ, 0, sfJ);
          vec4 mJ = textureLod(uLinMip, bUvJ, max(0.0, lodJ - uLinMipShift));
          if (uChildRect.w > 0.001 && uChildDyeRes > 1.0) {
            vec2 cUvJ = (xmJ - uChildRect.xy) * uChildRect.z;
            if (cUvJ.x > 0.004 && cUvJ.x < 0.996 && cUvJ.y > 0.004 && cUvJ.y < 0.996) {
              float edgeJ = smoothstep(0.004, 0.075, min(min(cUvJ.x, 1.0 - cUvJ.x), min(cUvJ.y, 1.0 - cUvJ.y)));
              mipWJ *= (1.0 - edgeJ * uChildRect.w);
            }
          }
          tapLin = mix(tapLin, linMipOpticalLin(mJ, groundS), mipWJ);
          dye.a += wJ * mipWJ * (clamp(mJ.a, 0.0, 1.0) - dJ.a);   // (and the ink's share is the average's, as in sheetLight)
        }
        light += wJ * tapLin;
      }
    }
  } else {
    vec2 xp = xmOf(uVi0p, uVi1p, wp), u0 = vec2(pos.x - uCenter.x, uCenter.y - pos.y) / uRpx;
    // (through a zoom, or a slide of the whole disc, another place of the plane stood at this pixel at each moment of the projective chart. Between the first of them and the last there is no straight way on the plane:
    // toward the rim it goes off to infinity)
    for (int j = 0; j < 72; j++) {
      if (j >= taps) break;
      float part = (float(j) + ph) / float(taps), wJ = softLight(part), tFrac = uOpen * part, far = infFade;
      vec2 xmJ = mix(xm, xp, tFrac);
      if (zooms) {
        vec2 at = u0 + grownBy(uZoomLogDelta * tFrac) * (u0 - uZoomAbout);
        float past = (length(at) - 1.0) * uRpx, left = max(6e-4, 1.0 - dot(at, at));
        wAll += wJ;
        wJ *= onPicture(past, abs((length(at + (at - uZoomAbout) * uZoomLogDelta * uOpen / float(taps)) - 1.0) * uRpx - past));
        if (wJ <= 0.0) continue;
        soft += wJ * softBy(past);
        vec2 wpJ = uEuclidParam.x * at * inversesqrt(left);
        xmJ = mix(xmOf(uVi0, uVi1, wpJ), xmOf(uVi0p, uVi1p, wpJ), tFrac);
        far = smoothstep(0.002, 0.030, left);
      }
      wSum += wJ;
      float edgeF = uFrieze != 0 ? smoothstep(pxFadeF, -0.5 * pxFadeF, abs(xmJ.y) - uStripHalf) : 1.0;
      vec4 dJ = evalTapEShut(xmJ, uFrieze, 0.0) * (far * edgeF);
      dye += wJ * dJ;
      if (lit) light += wJ * srgbToLin(clamp(euclidInkBase(dJ, groundS), vec3(0.0), vec3(1.0)));
    }
  }
  if (zooms) {
    rimCov *= wSum / max(1e-5, wAll);
    rimSoft *= soft / max(1e-5, wSum);
    if (rimCov <= 0.002) discard;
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
// (a point of the screen's ball is told from the picture's anchor, px: ball-near.js)
const E_RIEM_SHEET_HEAD = E_CHART_SHUT_HEAD + `
uniform sampler2D uSheet;
uniform vec4 uSheetMap;
uniform vec4 uSheetBox;
uniform float uSheetZMin;
uniform float uSheetLinear;
uniform float uSheetStepLog;      // from one moment to the next: of a zoom its logarithm; and
uniform mat3 uSheetStep;          // the turn as a matrix, less the point itself, px (turnWay), or by what share the zoom makes larger. (uBallTurn: the turn again, of one such step; beside a zoom it is told by that alone)
uniform vec2 uSheetOff;
uniform float uSheetMid;          // half of the exposure, in such steps; nought where the picture only grew
// A point of the screen's sphere as the sheet holds it: its light over the plain ground, and the ink's share beside it.
// zPix is the height of the pixel that asks: the one pass takes a moment's mip by its own pixel's.
vec4 sheetLight(vec3 s, float zPix) {
  float denom;
  vec2 wp = ballPlane(s, denom);
  float tpp = uUseMip > 0.5 ? riemannDyeScale(zPix) / denom : 0.0, lod = riemannLod(tpp);
  vec2 xm = xmOf(uVi0, uVi1, wp);
  float fade = 1.0;
  if (uFrieze != 0) {
    float locScale = denom * (0.82 + 0.18 * zPix);
    float pxFade = 1.5 / max(1.0, locScale);
    fade *= smoothstep(pxFade, -0.5 * pxFade, abs(xm.y) - uStripHalf);
  }
  vec4 d = evalTapEShut(xm, uFrieze, lod) * fade;
  vec3 ground = ${fluidGroundGLSL()};
  vec3 linCol = srgbToLin(clamp(euclidInkBase(d, ground), vec3(0.0), vec3(1.0)));
  float mipWS = uHasLinMip > 0.5 && uFrieze == 0 && uRosette.x <= 0.0 && uOverlay <= 0.5 ? riemannLight(tpp) : 0.0;
  if (mipWS > 0.0) {
    vec2 uvRawS = fract(vec2(uInv.x * xm.x + uInv.y * xm.y, uInv.z * xm.x + uInv.w * xm.y));
    float sfS = 1.0;
    vec2 bUvS = uSkipSymFold != 0 ? uvRawS : foldSymEWithSeam(uvRawS, 0, sfS);
    vec4 mS = textureLod(uLinMip, bUvS, max(0.0, lod - uLinMipShift));
    if (uChildRect.w > 0.001 && uChildDyeRes > 1.0) {
      vec2 cUvS = (xm - uChildRect.xy) * uChildRect.z;
      if (cUvS.x > 0.004 && cUvS.x < 0.996 && cUvS.y > 0.004 && cUvS.y < 0.996) {
        float edgeS = smoothstep(0.004, 0.075, min(min(cUvS.x, 1.0 - cUvS.x), min(cUvS.y, 1.0 - cUvS.y)));
        mipWS *= (1.0 - edgeS * uChildRect.w);
      }
    }
    linCol = mix(linCol, linMipOpticalLin(mS, ground), mipWS);
    // (and so is the ink's share the average's. By the one texel that was read of the ink a pixel by infinity had none of it now and then, and stood as a dark speck in the crowd's light through every zoom)
    d.a = mix(d.a, mS.a, mipWS);
  }
  return vec4(linCol, clamp(d.a, 0.0, 1.0));
}
// The same from the sheet where the sheet holds the point; behind the rim, near it, or past the sheet's side it is
// painted here.
vec4 sheetAt(vec3 s, float zPix) {
  vec2 uv = uSheetMap.xy + s.xy * uSheetMap.zw;
  if (ballUp(s) >= uSheetZMin && uv.x >= uSheetBox.x && uv.y >= uSheetBox.y && uv.x <= uSheetBox.z && uv.y <= uSheetBox.w) {
    vec4 d = textureLod(uSheet, uv, 0.0);
    if (uSheetLinear < 0.5) d.rgb = srgbToLin(d.rgb);
    return d;
  }
  return sheetLight(s, zPix);
}
// The sheet follows a turn, a zoom, and the two at once. In a zoom a step
// is a log-radius interval. Both compose, even for a two-pass exposure.
// (what a zoom had not yet brought onto the ball stands far under its edge. a: so many steps)
const float OFF_THE_BALL = -1e30;
vec3 grownAt(vec2 d) { float room, up; vec3 e = ballAt(d, room, up); if (room < 0.0) e.z = OFF_THE_BALL; return e; }
bool isOff(vec3 e) { return uZoomLogDelta != 0.0 && e.z < 0.5 * OFF_THE_BALL; }
vec3 spun(vec3 e, float a) { return ballMoved(e, ballUnit(e, ballUp(e)), a); }
vec3 turnBy(vec3 e, float a) {
  if (uZoomLogDelta != 0.0) return grownAt(e.xy + grownBy(a * uSheetStepLog) * (e.xy - uZoomAbout));
  return spun(e, a);
}
// (and on from there, by a step or a stride, as the matrix has it. A moment asks once whether the picture grows, and what a zoom needs of it stands behind that question: with one more beside it a step that only turned took a
// twentieth longer on an M4)
vec3 grownOn(vec3 e, mat3 stepMat) { return grownAt(e.xy + stepMat[0].x * (e.xy - uZoomAbout)); }
vec3 turnedOn(vec3 e, mat3 stepMat) { return e + stepMat * ballUnit(e, ballUp(e)); }
// Two fingers turn the ball and make it larger in one step. A place goes from moment to moment by the zoom alone then, which
// says how much of the ball there was and how high over its edge the pixel stood; and the spot that it showed is found as it
// is read, by the turn of all the steps a that it has gone. (Until Thu 31 Dec 2026 such a picture was folded into the piece
// anew at each of its moments. With a little of both at every step a spot that the turn had taken behind the edge came to
// the front again, and the edge itself went with the turn: by a fifth of its light at 12 px a picture. What was off the ball stays
// far under its edge: it turns by a sixth of a turn at the most, SHEET_MAX_TURN.)
vec3 spotAt(vec3 e, float a) { return uSheetMid > 0.0 && uZoomLogDelta != 0.0 ? spun(e, a) : e; }
// And how much of the plane the pixel took in there goes by how high over the edge it stood then, a steps ago (ballPixel: it is as long as one over the root of that), and by how much smaller the picture was. Both are told as a height: a pixel
// that was larger by e^g is one that stood lower by e^2g. (A zoom alone goes by how high the pixel stands now, where that is higher, and not by what it grew. By that rule two fingers had, beside the one pass, a fifth less light and more in a ring
// round infinity as they went in, where the average of the light comes in, and as much more as they came out: up to 7 % of white by day on the inverted plane. And the strip that the ball's edge had just crossed was up to two fifths darker)
float lowerBy(float up, float a) { float larger = 1.0 + grownBy(a * uSheetStepLog); return up / (larger * larger); }
float stoodAt(vec3 e, float a, float up) { return uSheetMid > 0.0 ? lowerBy(ballUp(e), a) : max(up, ballUp(e)); }
// (the point of the screen's sphere a texel of a sheet is: the sheet begins a margin before the picture's corner)
vec3 sheetTexel(out float room, out float up) {
  vec2 fc = gl_FragCoord.xy - uSheetOff;
  return ballAt(ballD(vec2(fc.x * uInvPxScale.x, uSize.y - fc.y * uInvPxScale.y)), room, up);
}
vec4 sheetStored(vec4 t) { return vec4(uSheetLinear > 0.5 ? t.rgb : linToSrgb(t.rgb), t.a); }
// A pixel of the frame: its point of the screen's sphere, how high that is over the rim, and what the rim and the globe's light make of it.
bool sheetPixel(out vec3 e, out float up, out float rimCov, out float rimSoft, out float globeShade, out float specMask) {
  float room;
  e = ballAt(ballD(screenPosE()), room, up);
  float distRim = ballRim(room);
  rimCov = clamp(0.5 - distRim * uDpr, 0.0, 1.0);
  rimSoft = smoothstep(0.0, 2.0, -distRim * uDpr);
  specMask = smoothstep(1.0, 3.0, -distRim * uDpr);
  vec3 pScreen = ballUnit(e, up);
  globeShade = ` + GLOBE_SHADE_GLSL + `;
  // (in a zoom the moments say how much of the ball there is, edgeWent; a strip's own edge lies over that)
  if (uZoomLogDelta != 0.0) rimCov = rimSoft = 1.0;
  if (rimCov <= 0.002) return false;
  if (uFrieze != 0) {
    float px;
    vec2 xm = xmOf(uVi0, uVi1, ballPlane(e, px));
    float localScale = px * (0.82 + 0.18 * pScreen.z);
    applyFriezeRimE(abs(xm.y), localScale, false, true, rimCov, rimSoft);
  }
  return true;
}
// What a zoom's moments weigh in all (wAll), on the ball (wSum), and by the soft edge of its ink (soft) makes of a pixel's edge; false: there was no ball.
bool edgeWent(float wAll, float wSum, float soft, inout float rimCov, inout float rimSoft) {
  rimCov *= wSum / max(1e-5, wAll);
  rimSoft *= soft / max(1e-5, wSum);
  return rimCov > 0.002;
}
vec3 heldOnBall(vec2 d) { float room, up; return ballAt(d, room, up); }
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
  float room, up;
  vec3 pSheet = sheetTexel(room, up);
  // (nothing is read at the rim or past it: riemann-sheet.js, sheetZMin)
  if (room <= 0.0) discard;
  // (how much of the plane a pixel takes in goes by how high over the rim its spot stands, and the frame shows this spot where it stood all along the exposure: by the middle of that, or where it came over the rim since)
  float stood = uSheetMid > 0.0 ? max(0.5 * up, ballUp(spun(pSheet, -uSheetMid))) : up;
  if (uSheetMid > 0.0 && uZoomLogDelta != 0.0) stood = lowerBy(stood, uSheetMid);
  o = sheetStored(sheetLight(pSheet, stood));
}`;
export const E_RIEM_READ_FS = E_RIEM_SHEET_HEAD + `void main() {
  vec3 eScreen;
  float up, rimCov, rimSoft, globeShade, specMask;
  if (!sheetPixel(eScreen, up, rimCov, rimSoft, globeShade, specMask)) discard;
  int taps = clamp(uTaps, 1, 96);
  float ph = taps > 1 ? (uNoJit > 0.5 ? 0.5 : tapPhase()) : 0.0;
  // (a moment stands where the turn has carried the pixel's spot: the first by the pixel's own share of a step, then
  //  a step on for each)
  bool zooms = uZoomLogDelta != 0.0;
  vec3 pj = turnBy(eScreen, ph);
  vec4 acc = vec4(0.0);
  float wSum = 0.0, wAll = 0.0, soft = 0.0;
  for (int j = 0; j < 96; j++) {
    if (j >= taps) break;
    float wJ = softLight((float(j) + ph) / float(taps)), high = up;
    vec3 next, spot = pj;
    if (zooms) {
      next = grownOn(pj, uSheetStep);
      float past = besideBall(pj.xy);
      wAll += wJ;
      wJ *= onPicture(past, abs(besideBall(next.xy) - past));
      soft += wJ * softBy(past);
      if (isOff(pj)) pj = heldOnBall(pj.xy);
      high = stoodAt(pj, float(j) + ph, up);
      spot = spotAt(pj, float(j) + ph);
    } else next = turnedOn(pj, uSheetStep);
    if (wJ > 0.0) { acc += wJ * sheetAt(spot, high); wSum += wJ; }
    pj = next;
  }
  if (zooms && !edgeWent(wAll, wSum, soft, rimCov, rimSoft)) discard;
  o = sheetFinish(wSum > 0.0 ? acc / wSum : sheetAt(eScreen, up), globeShade, specMask, rimSoft, rimCov);
}`;
// The two passes of a long exposure (riemann-sheet.js, sheetSpanWeights). A short exposure at a texel: 2·uSpanN − 1
// moments of the sheet about the texel's own, a step of the turn apart, weighed uSpanN at the middle and one less for
// each step away. It is laid where the second pass may read it, higher over the rim than uSheetRim. (gone: the steps that
// the place itself has gone already, spotAt)
const E_RIEM_SPAN_GLSL = `
uniform int uSpanN;
vec4 sheetSpan(vec3 mid, float gone, float zPix) {
  int n1 = clamp(uSpanN, 1, 16);
  vec3 q = turnBy(mid, -float(n1 - 1));
  vec4 acc = vec4(0.0);
  float wSum = 0.0;
  for (int i = 0; i < 31; i++) {
    if (i >= 2 * n1 - 1) break;
    float wI = float(n1 - abs(i - (n1 - 1)));
    vec3 spot = q;
    if (uZoomLogDelta != 0.0) {
      if (isOff(q)) wI = 0.0;
      spot = spotAt(q, gone + float(i - (n1 - 1)));
      q = grownOn(q, uSheetStep);
    } else q = turnedOn(q, uSheetStep);
    if (wI > 0.0) { acc += wI * sheetAt(spot, zPix); wSum += wI; }
  }
  return acc / max(1e-5, wSum);
}
`;
export const E_RIEM_SPAN_FS = E_RIEM_SHEET_HEAD + E_RIEM_SPAN_GLSL + `uniform float uSheetRim;   // (told as a height over the rim)
void main() {
  float room, up;
  vec3 mid = sheetTexel(room, up);
  if (room <= 0.0 || up <= uSheetRim) discard;
  o = sheetStored(sheetSpan(mid, 0.0, up));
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
vec4 sheetSpanFew(vec3 mid, float gone, float zPix, float ph) {
  int k = clamp(uSpanFew, 2, 8);
  float n1 = float(clamp(uSpanN, 1, 16)), apart = 2.0 * n1 / float(k);
  vec4 acc = vec4(0.0);
  float wSum = 0.0;
  for (int i = 0; i < 8; i++) {
    if (i >= k) break;
    float x = (float(i) + ph) * apart - n1;
    float wI = 1.0 - abs(x) / n1;
    vec3 q = turnBy(mid, x);
    if (isOff(q)) continue;
    acc += wI * sheetAt(spotAt(q, gone + x), zPix);
    wSum += wI;
  }
  return acc / max(1e-5, wSum);
}
void main() {
  vec3 eScreen;
  float up, rimCov, rimSoft, globeShade, specMask;
  if (!sheetPixel(eScreen, up, rimCov, rimSoft, globeShade, specMask)) discard;
  int nodes = clamp(uTaps, 1, 31);
  float ph = uNoJit > 0.5 ? 0.0 : tapPhase() - 0.5;
  bool zooms = uZoomLogDelta != 0.0;
  float n1 = float(clamp(uSpanN, 1, 16));
  vec3 pj = turnBy(eScreen, n1 + ph);
  vec4 acc = vec4(0.0);
  float wSum = 0.0, wAll = 0.0, soft = 0.0;
  for (int j = 1; j < 32; j++) {
    if (j > nodes) break;
    float fj = float(j), gone = fj * n1 + ph;
    float wJ = min(fj, uSpanSteps.y) - min(max(0.0, fj - uSpanSteps.x), uSpanSteps.y);
    float high = up;
    vec3 next, spot = pj;
    if (zooms) {
      next = grownOn(pj, uSpanStride);
      float past = besideBall(pj.xy);
      wAll += wJ;
      wJ *= spanOnPicture(past, abs(besideBall(next.xy) - past));
      if (wJ <= 0.0) { pj = next; continue; }
      soft += wJ * softBy(past);
      high = stoodAt(heldOnBall(pj.xy), gone, up);
      spot = spotAt(pj, gone);
    } else next = turnedOn(pj, uSpanStride);
    vec2 uv = uSheetMap.xy + spot.xy * uSheetMap.zw;
    vec4 d;
    if (ballUp(spot) >= uSheetZMin && uv.x >= uSpanBox.x && uv.y >= uSpanBox.y && uv.x <= uSpanBox.z && uv.y <= uSpanBox.w) {
      d = textureLod(uSpan, uv, 0.0);
      if (uSheetLinear < 0.5) d.rgb = srgbToLin(d.rgb);
    } else if (uSpanFew > 0) {
      d = sheetSpanFew(pj, gone, high, fract(tapPhase() + 0.5 * float(j & 1)));
    } else {
      d = sheetSpan(pj, gone, high);
    }
    acc += wJ * d;
    wSum += wJ;
    pj = next;
  }
  if (zooms && !edgeWent(wAll, wSum, soft, rimCov, rimSoft)) discard;
  o = sheetFinish(wSum > 0.0 ? acc / wSum : sheetAt(eScreen, up), globeShade, specMask, rimSoft, rimCov);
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
