// fluid-shaders-display-e.js — The flat pictures of the fluid (DISPLAY_E_FS), in the plane and in the charts of it: Riemann's
// sphere, the projective disc and the ring; and the pieces of it that the charts' shutter (fluid-shaders-chart-shut.js) takes too.

import { GLOBE_SHADE_GLSL } from './gl-utils.js';
import {
  GLSL_HDR, TAP_PHASE_GLSL, DISC_RIM_GLSL, DISC_RIM_ENDS_GLSL, fluidGroundGLSL, buildCatmull5TapGLSL, E_SYM_UNIFORMS_GLSL,
  EUCLID_FOLD_SEAM_GLSL,
} from './fluid-shaders-common.js';
import { SHADE_FLUID_GLSL, LIN_MIP_HELPER_GLSL, sampleWindowInkGLSL } from './fluid-shaders-shade.js';
import { starsAtGLSL } from './fluid-shaders-sparks.js';
import { BALL_GLSL, BALL_PIXEL_GLSL, BALL_MOVED_GLSL } from './ball-near.js';

// The Euclidean charts' picture is drawn by two shaders, DISPLAY_E_FS below and the charts' shutter
// (fluid-shaders-chart-shut.js E_CHART_SHUT_FS, whose head the Riemann sheet's passes take too). What they write alike is written
// once, here: the uniforms they begin with, the screen's helpers, and the point of the chart under a pixel. Each shader
// comes out character for character as it was written before (the take-outs' fluid-06).
export const E_CHART_UNIFORMS_GLSL = `
uniform sampler2D uDye;
uniform vec2 uCenter;
uniform vec2 uSize;
uniform vec2 uInvPxScale;
uniform float uDark;
uniform vec2 uDomCenter;
uniform int uDyeRes;        // (the ink's texels a side, in the charts that are not the plane itself)
uniform float uScaleE;
uniform vec4 uVi0;
uniform vec4 uVi1;
uniform vec4 uVi0p;
uniform vec4 uVi1p;
uniform float uZoomLogDelta; // the two round charts, log(current radius / previous radius)
uniform vec2 uZoomAbout;    // and the place that it leaves where it is, Y up: on the ball px from the anchor (ball-near.js), on the projective disc in its radii from the middle
` + E_SYM_UNIFORMS_GLSL.replace('uniform vec4 uSymA[12];\n', '') + `uniform int uFrieze;
uniform float uStripHalf;
`;
export const E_CHART_SCREEN_GLSL = BALL_GLSL + BALL_PIXEL_GLSL + BALL_MOVED_GLSL + `
// By how much larger e^a makes, less one: a small one has its digits.
float grownBy(float a) { return abs(a) < 0.05 ? a * (1.0 + a * (0.5 + a * (1.0 / 6.0 + a / 24.0))) : exp(a) - 1.0; }
// One planar unit spans sqrt(|det(inv)|) periods in area-equivalent
// length. Use the actual draw buffer pixel, even in a reduced motion pass.
// The factor is common to every moment of an exposure at this pixel.
float riemannDyeScale(float z) {
  float density = sqrt(abs(uInv.x * uInv.w - uInv.y * uInv.z));
  return float(uDyeRes) * density * ballPixel(z, 1.0);
}
// In a mixed gesture, change the radius before applying either rotation.
// A pixel first exposed at this frame's rim always gets its present ink.
bool zoomTap(vec3 at, int j, inout float t, out vec3 e, out float scale) {
  float grown = grownBy(uZoomLogDelta * t), room, up;
  e = ballAt(at.xy + grown * (at.xy - uZoomAbout), room, up);
  // (the ball did not yet cover this pixel)
  if (room < 0.0) {
    if (j > 0) return false;
    e = ballAt(at.xy, room, up);
    t = 0.0;
    grown = 0.0;
  }
  e = ballMoved(e, ballUnit(e, up), t);
  scale = uUseMip > 0.5 ? riemannDyeScale(up) * (1.0 + grown) : 0.0;
  return true;
}
float riemannLod(float tpp) {
  // Offset slightly so filaments stay crisp toward the pole while entering linear-light mips without a dark sRGB gap.
  return tpp > 1.4 ? max(0.0, log2(tpp) - 0.25) * smoothstep(1.4, 2.6, tpp) : 0.0;
}
// How much of a pixel's light is the average of the ink's own (uLinMip), where tpp of its texels fall on it. The average is much the brighter of the two where the ink is
// thin: it lays the ink over the ground as light, and the ink itself is laid as colour. So its share goes by the pixels that the window has at level 0, and not by
// the picture's, which a fast move and a lower level paint larger (uFinePx: how wide one of the window's is beside one of the picture's; and, for the second after the ink has gone to another grid, by how much its light
// has still to go over to that: fluid-gl-frame.js, weighLight), as on the hyperbolic plane (uCoarser, fluid-shaders-parts-h.js). Until Sun 27 Dec 2026 a ring round infinity grew brighter as the ball was flung, and dark again as it stopped.
uniform float uFinePx;
float riemannLight(float tpp) { return smoothstep(0.4, 1.4, riemannLod(tpp * uFinePx)); }
vec2 screenPosE() { return vec2(gl_FragCoord.x * uInvPxScale.x, uSize.y - gl_FragCoord.y * uInvPxScale.y); }
vec2 xmOf(vec4 r0, vec4 r1, vec2 wp) { return vec2(r0.x * wp.x + r0.y * wp.y + r0.z, r1.x * wp.x + r1.y * wp.y + r1.z); }
bool applyFriezeRimE(float absY, float scale, bool allowDiscard, bool minSoft, inout float rimCov, inout float rimSoft) {
  float stripDist = absY - uStripHalf;
  float pxFade = max(0.03 * uStripHalf, 2.5 / max(1.0, scale));
  rimCov *= smoothstep(pxFade, -0.5 * pxFade, stripDist);
  if (allowDiscard && rimCov <= 0.002) return false;
  float sfF = smoothstep(0.0, 2.0 * pxFade, -stripDist);
  rimSoft = minSoft ? min(rimSoft, sfF) : sfF;
  return true;
}
`;
// The point of the chart under the pixel `pos`, in the lines of a main() that has declared pos and the floats rimCov,
// rimSoft, globeShade, specMask, localScale and infFade. It sets those, declares wp, pScreen, eBall and pxBall (the ball's: the place
// from its anchor, and how many px the plane's unit has there) and xm (the point of the lattice), and lays a strip's rim over the pixel. Written at the shutter's depth;
// DISPLAY_E_FS takes it two spaces deeper, inside its branch of the charts.
export const E_CHART_UNPROJECT_GLSL = `  vec2 wp = vec2(0.0);
  vec3 pScreen = vec3(0.0, 0.0, 1.0), eBall = vec3(0.0);
  float pxBall = 1.0;
  if (uEuclidChart == 1) {
${DISC_RIM_GLSL.slice(1)}
    vec2 u = vec2((pos.x - uCenter.x) / uRpx, -(pos.y - uCenter.y) / uRpx);
    float r2 = dot(u, u);
    if (r2 > 0.9994) { u *= inversesqrt(r2) * sqrt(0.9994); r2 = 0.9994; }
    float oneMinusR2 = max(6e-4, 1.0 - r2);
    wp = uEuclidParam.x * u * inversesqrt(oneMinusR2);
    localScale = (uRpx / max(1e-3, uEuclidParam.x)) * oneMinusR2;
    if (oneMinusR2 < 0.03) infFade = smoothstep(0.002, 0.030, oneMinusR2);
  } else if (uEuclidChart == 2) {
    float room, up;
    eBall = ballAt(ballD(pos), room, up);
    float distRim = ballRim(room);
${DISC_RIM_ENDS_GLSL.slice(1)}
    pScreen = ballUnit(eBall, up);
    globeShade = ${GLOBE_SHADE_GLSL};
    wp = ballPlane(eBall, pxBall);
    localScale = pxBall * (0.82 + 0.18 * pScreen.z);
  } else if (uEuclidChart == 3) {
    vec2 d = vec2(pos.x - uCenter.x, -(pos.y - uCenter.y));
    float r = length(d);
    if (r < 2.0) discard;
    rimCov *= smoothstep(1.5, 3.0, r);
    float ringKappa = uEuclidParam.x;
    wp = vec2(ringKappa * atan(d.x, d.y), ringKappa * log(r / uEuclidParam.y));
    localScale = r / max(1e-3, ringKappa);
  }
  vec2 xm = xmOf(uVi0, uVi1, wp);
  if (uFrieze != 0 && !applyFriezeRimE(abs(xm.y), localScale, uEuclidChart != 2, uEuclidChart == 2, rimCov, rimSoft)) discard;`;

// The zoom window of a flat surface (fluid-zoom-gl.js), as both shaders are told it: its ink, and where it lies on the plane; and the piece's own layer of the
// sparks and the specks (fluid-sparks-gl.js, bindOver), of which the window's ink has none.
export const E_CHILD_UNIFORMS_GLSL = `uniform sampler2D uChildDye;
uniform vec4 uChildRect; // (originX, originY, invSpan, blendWeight)
uniform float uChildDyeRes;
uniform sampler2D uChildStars;
uniform float uChildStarGain;
`;

// The normal display and its shutter must look up the same fine dye. A ring
// uses the true translation of the ink (including Time + Color). The child
// evolves locally, so the two copies can differ slightly. Crossfade across
// their overlap, entirely inside the child’s full-weight interior.
//
// The window steps ink alone. The stars are the piece's: they are laid over the window's ink here, read at the pixel's place on the piece, as on the hyperbolic
// plane since Tue 15 Dec 2026 (fluid-shaders-parts-h.js, applyHypChild). Until Sun 27 Dec 2026 those of a flat surface went out as the window came in, from 1.25
// times on, and were gone for as long as it stood. (childDyeAtE, the reading of the window's ink, is each shader's own: sharp or soft at rest, and plain for a moment of an exposure.)
export const E_CHILD_DYE_GLSL = starsAtGLSL('softStarsE', 'uChildStars', 'uChildStarGain') + `
// (one reading first: nearly all of a picture has none of them, and an exposure asks at each of its moments)
vec4 starsAtE(vec2 uv) { return textureLod(uChildStars, uv, 0.0).a > 0.002 ? softStarsE(uv) : vec4(0.0); }
vec4 withStarsE(vec4 ink, vec2 xm) {
  vec2 uv = vec2(uInv.x * xm.x + uInv.y * xm.y, uInv.z * xm.x + uInv.w * xm.y + (uFrieze != 0 ? 0.5 : 0.0));
  if (uChildStarGain <= 0.0 || (uRosette.x > 0.0 && length(uv - 0.5) >= uRosette.x)) return ink;
  vec4 s = starsAtE(vec2(fract(uv.x), uFrieze != 0 ? uv.y : fract(uv.y)));
  return ink * (1.0 - s.a) + s;
}
vec4 applyChildDyeE(vec4 baseDye, vec2 xmW, float mag) {
  if (uChildRect.w > 0.001 && uChildDyeRes > 1.0) {
    vec2 cUv = (xmW - uChildRect.xy) * uChildRect.z;
    float shift = 0.0, weight = 0.0;
    if (uEuclidChart == 3) {
      float period = abs(uE1.x) * uChildRect.z;
      if (period > 0.0 && period < 0.85) {
        float dx = (fract((cUv.x - 0.5) / period + 0.5) - 0.5) * period;
        cUv.x = 0.5 + dx;
        float halfW = 0.5 * period;
        float overlap = min(0.05 * period, 0.425 - halfW);
        weight = 0.5 * smoothstep(halfW - overlap, halfW, abs(dx));
        shift = sign(dx) * period;
      }
    }
    if (cUv.x > 0.004 && cUv.x < 0.996 && cUv.y > 0.004 && cUv.y < 0.996) {
      float edge = smoothstep(0.004, 0.075, min(min(cUv.x, 1.0 - cUv.x), min(cUv.y, 1.0 - cUv.y)));
      vec4 childCol = childDyeAtE(cUv, mag);
      if (weight > 0.0) childCol = mix(childCol, childDyeAtE(cUv - vec2(shift, 0.0), mag), weight);
      return mix(baseDye, withStarsE(childCol, xmW), edge * uChildRect.w);
    }
  }
  return baseDye;
}
`;

// (Riemann's sphere at rest, where many texels fall on a pixel: the ink averaged as light, by degrees over the sharp one)
const E_RIEMANN_FAR_GLSL = `    if (taps <= 1 && useLinMipE) {
      float mipW = riemannLight(tppC);
      if (mipW > 0.0) {
        vec2 uvRawC = vec2(uInv.x * xm.x + uInv.y * xm.y, uInv.z * xm.x + uInv.w * xm.y);
        vec2 uvMipC = fract(uvRawC);
        float sfMip = 1.0;
        vec2 baseUvMip = uSkipSymFold != 0 ? uvMipC : foldSymEWithSeam(uvMipC, 0, sfMip);
        vec4 mLin = textureLod(uLinMip, baseUvMip, max(0.0, riemannLod(tppC) - uLinMipShift));
        if (uChildRect.w > 0.001 && uChildDyeRes > 1.0) {
          vec2 cUvC = (xm - uChildRect.xy) * uChildRect.z;
          if (cUvC.x > 0.004 && cUvC.x < 0.996 && cUvC.y > 0.004 && cUvC.y < 0.996) {
            float edgeC = smoothstep(0.004, 0.075, min(min(cUvC.x, 1.0 - cUvC.x), min(cUvC.y, 1.0 - cUvC.y)));
            mipW *= (1.0 - edgeC * uChildRect.w);
          }
        }
        vec3 groundS = ${fluidGroundGLSL()} * globeShade;
        vec3 mipLin = linMipOpticalLin(mLin, groundS);
        if (mipW >= 0.999) {
          vec3 col = mix(groundS, linToSrgb(mipLin), rimSoft);
          o = maybeLinearOut(vec4(col * rimCov, rimCov), uDstLinear);
          return;
        }
        if (mipW > 0.0) {
          dye = evalDyeAtXm(xm, 0, uFilter, magC, pptC, uSimTime, true);
          vec4 baseOut = shadeFluid(dye, uDark, rimCov, rimSoft, globeShade, specMask, magC);
          vec3 baseLin = srgbToLin(clamp(baseOut.rgb / max(1e-4, rimCov), 0.0, 1.0));
          vec3 col = mix(groundS, linToSrgb(mix(baseLin, mipLin, mipW)), rimSoft);
          o = maybeLinearOut(vec4(col * rimCov, rimCov), uDstLinear);
          return;
        }
      }
    }`;

// (… and turning: each moment by its own place on the sphere, and far out averaged as light too)
const E_RIEMANN_MOMENTS_GLSL = `        int used = 0;
        vec3 lightAcc = vec3(0.0);
        vec3 groundS = ${fluidGroundGLSL()} * globeShade;
        for (int j = 0; j < 8; j++) {
          if (j >= taps) break;
          float tFrac = uOpen * (float(j) + ph) / float(taps);
          vec3 eJ;
          float scaleJ = dyeScale, denomJ;
          if (uZoomLogDelta != 0.0) {
            if (!zoomTap(eBall, j, tFrac, eJ, scaleJ)) break;
          } else eJ = ballMoved(eBall, pScreen, tFrac);
          vec2 wpJ = ballPlane(eJ, denomJ);
          float pptJ = uUseMip > 0.5 ? denomJ / scaleJ : 0.0;
          vec2 xmJ = mix(xmOf(uVi0, uVi1, wpJ), xmOf(uVi0p, uVi1p, wpJ), tFrac);
          vec4 dJ = evalDyeAtXm(xmJ, uFrieze, uFilter, 0.0, pptJ, 0.0, true);
          dye += dJ;
          if (useLinMipE) {
            float wJ = riemannLight(scaleJ / denomJ);
            vec3 tapLin = srgbToLin(clamp(shadeFluid(dJ, uDark, 1.0, 1.0, globeShade, 0.0, 0.0).rgb, 0.0, 1.0));
            if (wJ > 0.0) {
              vec2 uvRawJ = fract(vec2(uInv.x * xmJ.x + uInv.y * xmJ.y, uInv.z * xmJ.x + uInv.w * xmJ.y));
              float sfJ = 1.0;
              vec2 bUvJ = uSkipSymFold != 0 ? uvRawJ : foldSymEWithSeam(uvRawJ, 0, sfJ);
              vec4 mJ = textureLod(uLinMip, bUvJ, max(0.0, riemannLod(scaleJ / denomJ) - uLinMipShift));
              tapLin = mix(tapLin, linMipOpticalLin(mJ, groundS), wJ);
            }
            lightAcc += tapLin;
          }
          used++;
        }
        taps = max(1, used);
        if (useLinMipE) {
          vec3 col = mix(groundS, linToSrgb(lightAcc / float(taps)), rimSoft);
          o = maybeLinearOut(vec4(col * rimCov, rimCov), uDstLinear);
          return;
        }`;

// (the plane itself: a wallpaper, or a rosette, whose moments go round with it)
const E_WALLPAPER_GLSL = `  if (uFrieze == 0) {
    vec2 uv0 = vec2(uScreenToUvX.x * gl_FragCoord.x + uScreenToUvX.y * gl_FragCoord.y + uScreenToUvX.z, uScreenToUvY.x * gl_FragCoord.x + uScreenToUvY.y * gl_FragCoord.y + uScreenToUvY.z);
    float magE = (taps <= 1 && uFilter == 0) ? viewMagFromUv2(uv0, uDyeSides) : 0.0;
    float pptE = (taps <= 1 && uFilter == 0) ? viewPptFromUv2(uv0, uDyeSides) : 0.0;
    if (taps > 1) {
      vec2 xmP = xmOf(uVi0p, uVi1p, wpW);
      vec2 uvP = vec2(uScreenToUvXp.x * gl_FragCoord.x + uScreenToUvXp.y * gl_FragCoord.y + uScreenToUvXp.z, uScreenToUvYp.x * gl_FragCoord.x + uScreenToUvYp.y * gl_FragCoord.y + uScreenToUvYp.z);
      float wTap = 0.0;
      vec2 d0 = uv0 - vec2(0.5), dP = uvP - vec2(0.5);
      float r0 = length(d0), rP = length(dP);
      float dAng = (uRosette.x > 0.0 && r0 > 1e-5 && rP > 1e-5) ? atan(d0.x * dP.y - d0.y * dP.x, dot(d0, dP)) : 0.0;
      float rRatio = r0 > 1e-5 ? (rP / r0) : 1.0;
      for (int j = 0; j < 8; j++) {
        if (j >= taps) break;
        float tFrac = uOpen * (float(j) + ph) / float(taps);
        vec2 uvRaw;
        if (uRosette.x > 0.0) {
          float angJ = clamp(dAng * tFrac, -1.35, 1.35);
          float cJ = cos(angJ), sJ = sin(angJ);
          uvRaw = vec2(0.5) + mix(1.0, rRatio, tFrac) * vec2(cJ * d0.x - sJ * d0.y, sJ * d0.x + cJ * d0.y);
        } else {
          uvRaw = mix(uv0, uvP, tFrac);
        }
        if (beyondRosette(uvRaw)) continue;
        dye += sampleTapE(fract(uvRaw), 0, uFilter, mix(xm, xmP, tFrac));
        wTap += 1.0;
      }
      dye = wTap > 0.0 ? (dye / wTap) : vec4(0.0);
    } else {
      dye = sampleUvAndChildE(uv0, xm, 0, uFilter, magE, pptE, uSimTime, true);
    }
    float magR = (taps <= 1 && uFilter == 0) ? viewMagFromUv(uv0, float(uDyeRes)) : 0.0;
    inkSlopeE(uv0, magR);
    o = maybeLinearOut(shadeFluid(dye, uDark, 1.0, 1.0, 1.0, 1.0, magR), uDstLinear);
    return;
  }`;

// (the plane itself: a strip)
const E_STRIP_GLSL = `  if (!applyFriezeRimE(abs(xm.y), uScaleE, true, false, rimCov, rimSoft)) discard;
  float magF = 0.0;
  if (taps > 1) {
    vec2 xp = xmOf(uVi0p, uVi1p, wpW);
    float pxFade = 1.5 / max(1.0, uScaleE);
    for (int j = 0; j < 8; j++) {
      if (j >= taps) break;
      vec2 xj = mix(xm, xp, uOpen * (float(j) + ph) / float(taps));
      float edgeMask = smoothstep(pxFade, -0.5 * pxFade, abs(xj.y) - uStripHalf);
      if (edgeMask <= 1e-4) continue;
      vec2 uvl = vec2(fract(uInv.x * xj.x + uInv.y * xj.y), clamp(uInv.z * xj.x + uInv.w * xj.y + 0.5, 0.001, 0.999));
      dye += sampleTapE(uvl, 1, uFilter, xj) * edgeMask;
    }
    dye /= float(taps);
  } else {
    vec2 uvRaw = vec2(uInv.x * xm.x + uInv.y * xm.y, clamp(uInv.z * xm.x + uInv.w * xm.y + 0.5, 0.001, 0.999));
    magF = uFilter == 0 ? viewMagFromUv2(uvRaw, uDyeSides) : 0.0;
    float pptF = uFilter == 0 ? viewPptFromUv2(uvRaw, uDyeSides) : 0.0;
    dye = sampleUvAndChildE(uvRaw, xm, 1, uFilter, magF, pptF, uSimTime, true);
    magF = uFilter == 0 ? viewMagFromUv(uvRaw, float(uDyeRes)) : 0.0;
    inkSlopeE(uvRaw, magF);
  }
  o = maybeLinearOut(shadeFluid(dye, uDark, rimCov, rimSoft, 1.0, 1.0, magF), uDstLinear);`;

// The flat picture, at rest or as the mean of up to eight moments: a wallpaper, a strip or a rosette (the first branch: in
// the charts that are not the plane itself).
export const DISPLAY_E_FS = GLSL_HDR + E_CHART_UNIFORMS_GLSL + `uniform int uFilter;
uniform vec2 uDyeSides;      // (how many texels the picture of the ink has along the piece, and up: with a film in it they are not alike, fluid-turn-gl.js)
uniform vec3 uScreenToUvX;
uniform vec3 uScreenToUvY;
uniform vec3 uScreenToUvXp;
uniform vec3 uScreenToUvYp;
uniform int uSkipSymFold;
uniform float uOpen;
uniform int uTaps;
uniform float uTurn;
uniform vec3 uRosette;
uniform float uSimTime;
` + E_CHILD_UNIFORMS_GLSL + `uniform float uRpx;
uniform float uDpr;
uniform int uEuclidChart;
uniform vec4 uEuclidParam;
uniform float uUseMip;
uniform float uDstLinear;
out vec4 o;
` + SHADE_FLUID_GLSL + TAP_PHASE_GLSL + E_CHART_SCREEN_GLSL + LIN_MIP_HELPER_GLSL
  + sampleWindowInkGLSL('sampleDyeChild', 'float mag', '0.28') + `// A rosette is one square of the plane and no more: is this point of the lattice's own measure beyond it?
${EUCLID_FOLD_SEAM_GLSL}
vec4 sampleDyeE(sampler2D tex, vec2 uv, vec2 res, int frieze, int filt, float mag, float ppt, float simTime, vec2 symUv, float seamFade) {
  float eps = 0.5 / res.y;
  bool useMip = uUseMip > 0.5 && uEuclidChart == 2 && ppt > 0.0 && ppt < 0.78;
  if (filt == 1 || (useMip && ppt <= 0.42)) {
    vec2 tc = frieze != 0 ? vec2(uv.x, clamp(uv.y, eps, 1.0 - eps)) : uv;
    return clamp(textureLod(tex, tc, useMip ? riemannLod(1.0 / ppt) : 0.0), vec4(0.0), vec4(1.0));
  }
` + buildCatmull5TapGLSL({
  uvExpr: 'uv',
  resExpr: 'res',
  prepCoords: `  if (frieze != 0) { float hi = 1.0 - eps; tc0.y = clamp(tc0.y, eps, hi); tc12.y = clamp(tc12.y, eps, hi); tc3.y = clamp(tc3.y, eps, hi); }`,
  sharpExpr: '0.28',
}) + `
  if (useMip) {
    vec4 area = clamp(textureLod(tex, uv, -log2(ppt)), vec4(0.0), vec4(1.0));
    resCol = mix(area, resCol, smoothstep(0.42, 0.78, ppt));
  }
  return clamp(resCol, vec4(0.0), vec4(1.0));
}
// The relief goes by the ink two pixels to every side where a film is shown (uReliefRead), as it does on the hyperbolic plane (fluid-shaders-parts-h.js, inkSlope): a film's edges are a pixel or two wide, and by the card's own differences the shine
// along them was a row of bright dots. How much relief there is goes by the fluid's own texels (uDyeRes), as they grow over the pixels: the picture of a film has a texel to a pixel at any zoom.
uniform float uReliefRead;
float reliefAtE(vec2 uv) { return reliefOf(textureLod(uDye, uFrieze != 0 ? vec2(uv.x, clamp(uv.y, 0.001, 0.999)) : uv, 0.0)); }
void inkSlopeE(vec2 uv, float mag) {
  vec2 right = 2.0 * dFdx(uv), up = 2.0 * dFdy(uv);
  if (uReliefRead > 0.5) {
    float here = 2.0 * reliefAtE(uv), r = reliefAtE(uv + right), l = reliefAtE(uv - right), u = reliefAtE(uv + up), d = reliefAtE(uv - up);
    gSlope = vec4(0.25 * (r - l), 0.25 * (u - d), 0.25 * max(abs(r + l - here), abs(u + d - here)), max(length(right), length(up)) * float(uDyeRes) > 96.0 ? 0.0 : 1.0 - smoothstep(0.4, 0.6, mag));
  }
}
vec4 childDyeAtE(vec2 cUv, float mag) {
  return sampleDyeChild(uChildDye, cUv, uChildDyeRes, uFilter, mag);
}
` + E_CHILD_DYE_GLSL + `
vec4 sampleUvAndChildE(vec2 uvRaw, vec2 xmPos, int frieze, int filt, float mag, float ppt, float simTime, bool applyChild) {
  if (frieze == 0 && beyondRosette(uvRaw)) return vec4(0.0);
  vec2 uvl = frieze == 0 ? fract(uvRaw) : vec2(fract(uvRaw.x), clamp(uvRaw.y, 0.001, 0.999));
  float sf = 1.0;
  bool doSym = frieze == 0 ? (uSkipSymFold == 0) : (ppt > 1.35 || uSkipSymFold == 0);
  vec2 symUv = doSym ? foldSymEWithSeam(uvl, frieze, sf) : uvl;
  vec2 baseUv = uSkipSymFold != 0 ? uvl : symUv;
  vec4 tc = sampleDyeE(uDye, baseUv, uDyeSides, frieze, filt, mag, ppt, simTime, symUv, sf);
  return (applyChild && uChildRect.w > 0.001 && uChildDyeRes > 1.0) ? applyChildDyeE(tc, xmPos, mag) : tc;
}
vec4 evalDyeAtXm(vec2 xmPos, int frieze, int filt, float mag, float ppt, float simTime, bool applyChild) {
  vec2 uvRaw = vec2(uInv.x * xmPos.x + uInv.y * xmPos.y, uInv.z * xmPos.x + uInv.w * xmPos.y + (frieze != 0 ? 0.5 : 0.0));
  return sampleUvAndChildE(uvRaw, xmPos, frieze, filt, mag, ppt, simTime, applyChild);
}
vec4 evalTapE(vec2 xmJ, int frieze, int filt) {
  return evalDyeAtXm(xmJ, frieze, filt, 0.0, 0.0, 0.0, true);
}
vec4 sampleTapE(vec2 uvl, int frieze, int filt, vec2 xmJ) {
  float sf;
  vec2 su = uSkipSymFold != 0 ? uvl : foldSymEWithSeam(uvl, frieze, sf);
  vec4 tc = sampleDyeE(uDye, su, uDyeSides, frieze, filt, 0.0, 0.0, 0.0, su, 0.0);
  return uChildRect.w > 0.001 ? applyChildDyeE(tc, xmJ, 0.0) : tc;
}
void main() {
  float rimCov = 1.0, rimSoft = 1.0;
  int taps = uOpen > 0.0 ? min(uTaps, 8) : 0;
  float ph = taps > 1 ? tapPhase() : 0.0;
  vec4 dye = vec4(0.0);
  if (uEuclidChart != 0) {
    vec2 pos = screenPosE();
    float globeShade = 1.0, specMask = 1.0, localScale = max(1.0, uScaleE), infFade = 1.0;
` + E_CHART_UNPROJECT_GLSL.replace(/^(?=.)/gm, '  ') + `
    float invScalePx = 1.0 / max(1e-4, localScale * max(1.0, uDpr));
    float dyeScale = uEuclidChart == 2 ? riemannDyeScale(pScreen.z) : 0.0;
    float tppC = uEuclidChart == 2 ? dyeScale / pxBall
      : float(uDyeRes) * invScalePx * min(length(uInv.xy), length(uInv.zw));
    float magC = (taps <= 1 && uFilter == 0) ? 1.0 - smoothstep(0.22, 0.95, tppC) : 0.0;
    float pptC = (taps <= 1 && (uFilter == 0 || uUseMip > 0.5)) ? (1.0 / max(0.02, tppC)) : 0.0;
    bool useLinMipE = uEuclidChart == 2 && uFrieze == 0 && uRosette.x <= 0.0 && uHasLinMip > 0.5 && uUseMip > 0.5 && uOverlay <= 0.5;
${E_RIEMANN_FAR_GLSL}
    if (taps > 1) {
      if (uEuclidChart == 2) {
${E_RIEMANN_MOMENTS_GLSL}
      } else {
        vec2 xp = xmOf(uVi0p, uVi1p, wp);
        for (int j = 0; j < 8; j++) {
          if (j >= taps) break;
          dye += evalTapE(mix(xm, xp, uOpen * (float(j) + ph) / float(taps)), uFrieze, uFilter) * infFade;
        }
      }
      dye /= float(taps);
    } else {
      dye = evalDyeAtXm(xm, uFrieze, uFilter, magC, pptC, uSimTime, true) * infFade;
      inkSlopeE(vec2(uInv.x * xm.x + uInv.y * xm.y, uInv.z * xm.x + uInv.w * xm.y + (uFrieze != 0 ? 0.5 : 0.0)), magC);
    }
    o = maybeLinearOut(shadeFluid(dye, uDark, rimCov, rimSoft, globeShade, specMask, magC), uDstLinear);
    return;
  }
  vec2 posW = screenPosE();
  vec2 wpW = (posW - uCenter) / vec2(uScaleE, -uScaleE);
  vec2 xm = xmOf(uVi0, uVi1, wpW);
${E_WALLPAPER_GLSL}
${E_STRIP_GLSL}
}`;
