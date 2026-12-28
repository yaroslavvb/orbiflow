// fluid-shaders-display-h.js — The hyperbolic pictures of the fluid: the exact one, at rest or as an average over a step
// (DISPLAY_H_FS); the quick one of a moving frame (DISPLAY_H_FAST_FS); and the two passes that keep every pixel's place while
// the camera rests (BAKE_DISPLAY_UV_FS, DISPLAY_CACHED_H_FS). Their pieces are fluid-shaders-parts-h.js's.

import { GLSL_HDR, TAP_PHASE_GLSL, HYP_MINKOWSKI_GLSL, WALL_UBO_GLSL, COLOR_SYM_UNIFORMS_GLSL, COLOR_TURN_GLSL, INK_BESIDE_GLSL } from './fluid-shaders-common.js';
import {
  CUSP_DISPLAY_UNIFORMS_GLSL, BEST_CUSP_SEARCH_GLSL, CUSP_DISPLAY_GLSL, SAMPLE_CLAMPED_GLSL, SCREEN_TO_QPIC_GLSL,
  FOLD_H_DISPLAY_GLSL, foldHomeGLSL, HYP_CHILD_UNIFORMS_GLSL, HYP_CHILD_SAMPLE_GLSL, H_SCREEN_UNIFORMS_GLSL, COLOR_SYM_H_GLSL,
  SAMPLE_TAP_H_GLSL, MOBIUS_H_APPLY_GLSL, rimSetupH, HYP_RIM_FINISH_GLSL, INK_AT_REST_GLSL,
} from './fluid-shaders-parts-h.js';
import { SHADE_FLUID_H_GLSL } from './fluid-shaders-shade.js';

// What both pictures of a frame are told, the exact one and the quick.
const DISPLAY_H_HEADER_GLSL = GLSL_HDR + WALL_UBO_GLSL + `
uniform sampler2D uDye;
` + H_SCREEN_UNIFORMS_GLSL + `
uniform mat3 uPicToDom;
uniform mat3 uPicToDomPrev;
uniform float uZoomLogDelta;
uniform vec2 uZoomOffset; // Current centre minus pivot, CSS px, Y down
uniform float uOpen;
uniform int uTaps;
uniform float uTurn;
uniform float uDark;
uniform int uWallCount;
uniform int uMaxFoldSteps;
uniform float uInradiusCosh;
uniform int uDyeRes;
uniform int uFilter;
uniform float uSimTime;
uniform float uUseMip;
uniform vec3 uColorPerm0;
` + COLOR_SYM_UNIFORMS_GLSL + CUSP_DISPLAY_UNIFORMS_GLSL + HYP_CHILD_UNIFORMS_GLSL;

// One moment's ink, at a place that is home, added to `dye` with the cusps' and in the colours of its copy.
const blendTapH = (qExpr, permExpr) =>
  `vec4 tapRaw = sampleTapRawH(pos, ${qExpr}, ${permExpr});
      vec4 tapInk = blendCuspInkH(tapRaw, ${qExpr});
      dye += uColorSym != 0 ? applyColorSym3(tapInk, ${permExpr}) : tapInk;`;

const DISPLAY_H_COMMON_GLSL = HYP_MINKOWSKI_GLSL + FOLD_H_DISPLAY_GLSL + COLOR_SYM_H_GLSL + SHADE_FLUID_H_GLSL + SAMPLE_CLAMPED_GLSL + CUSP_DISPLAY_GLSL + HYP_CHILD_SAMPLE_GLSL + INK_AT_REST_GLSL + TAP_PHASE_GLSL + HYP_RIM_FINISH_GLSL + SAMPLE_TAP_H_GLSL + MOBIUS_H_APPLY_GLSL;

// Where a point q that is home lies in the piece's pictures; a funnel's ends beyond them.
const DOM_UV_OF_Q = 'uHasFunnel != 0 ? ((toDisc(q) - uDomCenter) / (2.0 * uDomHalf) + 0.5) : zToUv(toDisc(q), uDomCenter, uDomHalf)';

// The picture at rest: one place to a pixel.
const makeDisplayHRestGlsl = (linearOut = false) => `
    ivec3 permRest = ivec3(uColorPerm0 + 0.5);
    vec3 q = foldHypQColor(pos, uChart, uUhp, uCenter, uRpx, uPicToDom, uWallCount, uMaxFoldSteps, uInradiusCosh, permRest);
    vec2 uvDom = ${DOM_UV_OF_Q};
    float mag = uFilter == 0 ? viewMagFromUv(uvDom, float(uDyeRes)) : 0.0;
    float ppt = uFilter == 0 ? viewPptFromUv(uvDom, float(uDyeRes)) : 0.0;
    float lod = uUseMip > 0.5 ? hypConformalLod(pos, uChart, uUhp, uCenter, uRpx, uDpr, uvDom, uDomCenter, uDomHalf, float(uDyeRes)) : 0.0;
    gHypSparkUv = uvDom;
    if (uColorSym != 0) inkIs(permRest, lod);
    if (!(onlyLightH(lod) && uCuspCount == 0 && uColorSym != 1)) {
      dye = blendCuspInkH(sampleDyeClampedLod(uDye, uvDom, float(uDyeRes), uFilter, mag, ppt, uSimTime, lod, uUseMip), q);
      if (uColorSym != 0) dye = inkAtRest(dye, uvDom);
      dye = applyHypChild(dye, pos, mag);
    }
    inkSlope(uvDom, mag, lod);
    float specMask = smoothstep(1.0, 3.0, -distRim * uDpr);
    float cuspShare = gCuspWCount > 0.0 ? clamp(gCuspWSum / gCuspWCount, 0.0, 1.0) : 0.0;
    vec4 outShaded = applyHyperbolicRimAndMip(shadeFluidLod(dye, uDark, rimCov, rimSoft, 1.0, specMask, mag, lod), uvDom, lod, distRim, rimCov, cuspShare, uColorSym, 0);
    o = ${linearOut ? 'maybeLinearOut(outShaded, uDstLinear)' : 'outShaded'};
    return;`;

// A moment's place brought home, and with it the colours.
const hypFoldTapGLSL = (qVar, permVar) => foldHomeGLSL('      ', qVar, [`${qVar} = overWallFast(${qVar}, best);`, `if (uColorSym != 0) ${permVar} = stepColorPerm(${permVar}, best);`]);

// Trace the centre as well as the radius. This keeps the same point
// under the fingers in each sample, including the rim visibility test.
const zoomSampleH = `float ratio = exp(-uZoomLogDelta * t);
        vec3 p;
        if (uDeepAxis.z > 0.5) {
          vec2 posP = uZoomOffset + (pos - uZoomOffset) / max(1e-4, ratio);
          if (deepDistRimAt(posP, uSize) > 0.0) {
            if (j > 0) break;
            t = 0.0;
            posP = pos;
          }
          p = deepScreenToQPic(posP, uSize);
        } else {
          float radius = uRpx * ratio;
          vec2 center = uCenter + uZoomOffset * (ratio - 1.0);
          if (length(pos - center) > radius) {
            if (j > 0) break;
            t = 0.0;
            radius = uRpx;
            center = uCenter;
          }
          p = screenToFoldQ(pos, uChart, uUhp, center, radius);
        }`;

// The light on a moving frame's ink: the shine leaves the rim free, and the relief goes where many texels fall on a pixel.
const SHUT_LIGHT_GLSL = `  float specMask = smoothstep(1.0, 3.0, -distRim * uDpr);
  float shutLod = uDeepAxis.z > 0.5 ? clamp(log2(max(1.0, 24.0 / deepPxPerUnitAt(pos, uSize))), 0.0, 8.0) : (uChart == 1 || uChart == 4 ? clamp(log2(max(1.0, 24.0 / max(0.12, uChart == 1 ? uUhp.x - pos.y : bandUnit(pos, uUhp, uCenter)))), 0.0, 8.0) : 0.0);`;

// The exact picture: every pixel folded home; and in a moving frame the mean of up to eight moments, each folded by itself.
export const DISPLAY_H_FS = DISPLAY_H_HEADER_GLSL + `
out vec4 o;
` + DISPLAY_H_COMMON_GLSL + `
void main() {` + rimSetupH(false, true) + `
  int taps = uOpen > 0.0 ? min(uTaps, 8) : 0;
  vec4 dye = vec4(0.0);
  if (taps > 1) {
    float ph = tapPhase();
    bool isZoom = uZoomLogDelta != 0.0;
    vec3 qPic = isZoom ? vec3(0.0) : screenToFoldQ(pos, uChart, uUhp, uCenter, uRpx);
    vec3 q0 = isZoom ? vec3(0.0) : uPicToDom * qPic;
    if (!isZoom) q0.z = sqrt(1.0 + q0.x * q0.x + q0.y * q0.y);
    int way[48];
    int wayLen = 0;
    if (!isZoom) {
      vec3 q = q0;
${foldHomeGLSL('      ', 'q', ['way[wayLen++] = best;', 'q = overWallFast(q, best);'])}
    }
    vec3 qBefore = isZoom ? vec3(0.0) : uPicToDomPrev * qPic;
    ivec3 perm0 = ivec3(uColorPerm0 + 0.5);
    int used = 0;
    for (int j = 0; j < 8; j++) {
      if (j >= taps) break;
      float t = uOpen * (float(j) + ph) / float(taps);
      vec3 qTap;
      ivec3 permTap = perm0;
      if (isZoom) {
        ${zoomSampleH}
        qTap = mix(uPicToDom * p, uPicToDomPrev * p, t);
        qTap.z = sqrt(1.0 + dot(qTap.xy, qTap.xy));
      } else {
        qTap = mix(q0, qBefore, t);
        qTap.z = sqrt(1.0 + qTap.x * qTap.x + qTap.y * qTap.y);
        for (int k = 0; k < 48; k++) {
          if (k >= wayLen) break;
          qTap = overWallFast(qTap, way[k]);
          if (uColorSym != 0) permTap = stepColorPerm(permTap, way[k]);
        }
      }
` + hypFoldTapGLSL('qTap', 'permTap') + `
      ${blendTapH('qTap', 'permTap')}
      used++;
    }
    dye /= float(max(1, used));
    dye = applyHypChild(dye, pos, 0.0);
  } else {` + makeDisplayHRestGlsl(false) + `
  }
${SHUT_LIGHT_GLSL}
  o = applyHyperbolicRimAndMip(shadeFluidLod(dye, uDark, rimCov, rimSoft, 1.0, specMask, 0.0, shutLod), vec2(0.5), 0.0, distRim, rimCov, 0.0, uColorSym, 0);
}`;

// (the quick picture's beginning: the two ends of the step, q and qp, come home over the same walls; tapMode says how the moments
// between them are found: 0 each folded by itself, a zoom's; 1 on the line between the ends; 2 on the camera's own flow; 3 on the
// line, folded on as it leaves the piece; 4 the far rim, where the walls ran out: this frame's end alone)
const FOLD_BOTH_ENDS_GLSL = `    if (uZoomLogDelta == 0.0) {
      vec3 qPic = screenToFoldQ(pos, uChart, uUhp, uCenter, uRpx);
      q = uPicToDom * qPic;
      q.z = sqrt(1.0 + dot(q.xy, q.xy));
      qp = uPicToDomPrev * qPic;
      qp.z = sqrt(1.0 + dot(qp.xy, qp.xy));
      // Dual-point lockstep fold: carry qp by the exact same wall isometries as q (zero local array, zero replay loop).
      int foldSteps = 0;
${foldHomeGLSL('      ', 'q', ['stepPairWall(q, qp, best);', 'if (uColorSym != 0) permFast = stepColorPerm(permFast, best);', 'foldSteps++;'])}
      if (foldSteps >= uMaxFoldSteps) {
        tapMode = 4;
      } else {
        vec2 endXY = mix(q.xy, qp.xy, uOpen);
        qp = vec3(endXY, sqrt(1.0 + dot(endXY, endXY)));
        bool endInD = (qp.z <= uInradiusCosh) || (worstWallFast(qp, uWallCount) < 0);
        if (endInD) {
          tapMode = 1;
        } else if (dot(uFlowGen.xyz, uFlowGen.xyz) > 1e-12) {
          tapMode = 2;
          zPic = toDisc(qPic);
        } else {
          tapMode = 3;
        }
      }
    }`;

// (… and the j-th of those moments, qTap, with the turn of its colours)
const QUICK_MOMENT_GLSL = `      if (tapMode == 0) {
        float t = uOpen * (float(j) + ph) * invTaps;
        ${zoomSampleH}
        qTap = mix(uPicToDom * p, uPicToDomPrev * p, t);
        qTap.z = sqrt(1.0 + dot(qTap.xy, qTap.xy));
        permTap = ivec3(uColorPerm0 + 0.5);
      } else if (tapMode == 1) {
        float a = (float(j) + ph) * invTaps;
        vec3 v = mix(q, qp, a);
        qTap = v * inversesqrt(max(1e-6, v.z * v.z - dot(v.xy, v.xy)));
      } else if (tapMode == 2) {
        float tau = uOpen * (float(j) + ph) * invTaps;
        vec2 zj = mobiusApplyH(flowExpH(tau), zPic);
        float r2j = dot(zj, zj);
        if (r2j >= 0.9995) zj *= inversesqrt(r2j) * sqrt(0.9995);
        qTap = uPicToDom * fromDisc(zj);
        qTap.z = sqrt(1.0 + dot(qTap.xy, qTap.xy));
        permTap = ivec3(uColorPerm0 + 0.5);
      } else if (tapMode == 3) {
        float frac = (j == 0) ? (ph * invTaps) : (1.0 / max(1e-4, float(taps - j + 1) - ph));
        vec3 v = mix(q, qp, frac);
        q = v * inversesqrt(max(1e-6, v.z * v.z - dot(v.xy, v.xy)));
${foldHomeGLSL('        ', 'q', ['stepPairWall(q, qp, best);', 'if (uColorSym != 0) permFast = stepColorPerm(permFast, best);', 'subUsed++;'], { used: 'subUsed' })}
        qTap = q;
        permTap = permFast;
      }`;

// The quick picture of a moving frame: the two ends of the step are folded together, and the moments between them lie on a
// line where both ends come home to the piece, on the camera's own flow where they do not, or are folded on step by step.
export const DISPLAY_H_FAST_FS = DISPLAY_H_HEADER_GLSL + `
uniform float uOpaqueRim;
uniform vec4 uFlowGen;
uniform float uDstLinear;
out vec4 o;
` + DISPLAY_H_COMMON_GLSL + `
void stepPairWall(inout vec3 q, inout vec3 qp, int best) {
  vec2 c0 = uWallInv0[best].xy, c1 = uWallInv1[best].xy, c2 = uWallInv2[best].xy;
  vec2 qxy = c0 * q.x + c1 * q.y + c2 * q.z;
  q = vec3(qxy, sqrt(1.0 + dot(qxy, qxy)));
  vec2 pxy = c0 * qp.x + c1 * qp.y + c2 * qp.z;
  qp = vec3(pxy, sqrt(1.0 + dot(pxy, pxy)));
}
vec4 flowExpH(float tau) {
  float d = uFlowGen.w * tau * tau;
  float c, s;
  if (d > 1e-7) { float th = sqrt(d); c = cosh(th); s = sinh(th) / th; }
  else if (d < -1e-7) { float th = sqrt(-d); c = cos(th); s = sin(th) / th; }
  else { c = 1.0 + 0.5 * d; s = 1.0 + d / 6.0; }
  s *= tau;
  return vec4(c, s * uFlowGen.x, s * uFlowGen.y, s * uFlowGen.z);
}
void main() {` + rimSetupH(true, true) + `
  int taps = uOpen > 0.0 ? min(uTaps, 8) : 0;
  vec4 dye = vec4(0.0);
  if (taps > 1) {
    float ph = tapPhase();
    float invTaps = 1.0 / float(taps);
    int tapMode = 0;
    vec3 q = vec3(0.0), qp = vec3(0.0);
    vec2 zPic = vec2(0.0);
    ivec3 permFast = ivec3(uColorPerm0 + 0.5);
${FOLD_BOTH_ENDS_GLSL}
    int used = 0;
    int subUsed = 0;
    int loopTaps = tapMode == 4 ? 1 : taps;
    for (int j = 0; j < 8; j++) {
      if (j >= loopTaps) break;
      vec3 qTap = q;
      ivec3 permTap = permFast;
${QUICK_MOMENT_GLSL}
      if (tapMode == 0 || tapMode == 2) {
` + hypFoldTapGLSL('qTap', 'permTap') + `
      }
      ${blendTapH('qTap', 'permTap')}
      used++;
    }
    dye /= float(max(1, used));
    dye = applyHypChild(dye, pos, 0.0);
  } else {` + makeDisplayHRestGlsl(true) + `
  }
${SHUT_LIGHT_GLSL}
  o = maybeLinearOut(applyHyperbolicRimAndMip(shadeFluidLod(dye, uDark, rimCov, rimSoft, 1.0, specMask, 0.0, shutLod), vec2(0.5), 0.0, distRim, rimCov, 0.0, uColorSym, uOpaqueRim > 0.5 ? 1 : 0), uDstLinear);
}`;

// Where every pixel's place lies in the piece's pictures, and in which cusp: kept while the camera rests. On a piece with a colour symmetry the number of its copy's colours
// stands with the first number, four to each (FOLD_DYE_GLSL).
export const BAKE_DISPLAY_UV_FS = GLSL_HDR + WALL_UBO_GLSL + `
` + H_SCREEN_UNIFORMS_GLSL + `
uniform mat3 uPicToDom;
uniform int uWallCount;
uniform int uMaxFoldSteps;
uniform float uInradiusCosh;
uniform int uCuspCount;
uniform mat3 uCuspInv[4];
uniform int uHasFunnel;
uniform vec3 uColorPerm0;
` + COLOR_SYM_UNIFORMS_GLSL + `
out vec4 o;
` + HYP_MINKOWSKI_GLSL + FOLD_H_DISPLAY_GLSL + COLOR_SYM_H_GLSL + `
void main() {` + rimSetupH(false, false) + `
  ivec3 perm = ivec3(0);
  vec3 q = foldHypQColor(pos, uChart, uUhp, uCenter, uRpx, uPicToDom, uWallCount, uMaxFoldSteps, uInradiusCosh, perm);
  vec2 uvDom = ${DOM_UV_OF_Q};
  float cuspPacked = -1.0;
  float cuspS = 0.0;
  if (uCuspCount > 0) {` + BEST_CUSP_SEARCH_GLSL + `
    if (bestC >= 0 && bestS > 0.60) {
      cuspPacked = float(bestC) + clamp(fract(bestX), 0.0, 0.99999);
      cuspS = bestS;
    }
  }
  if (uColorSym != 0) uvDom.x += 4.0 * float(inkCode(perm));
  o = vec4(uvDom, cuspPacked, cuspS);
}`;

// The picture at rest, from the places BAKE_DISPLAY_UV_FS kept.
export const DISPLAY_CACHED_H_FS = GLSL_HDR + `
uniform sampler2D uDye;
uniform sampler2D uDisplayUv;
` + H_SCREEN_UNIFORMS_GLSL + `
uniform float uDark;
uniform int uDyeRes;
uniform int uFilter;
uniform float uSimTime;
uniform float uUseMip;
` + COLOR_SYM_UNIFORMS_GLSL + CUSP_DISPLAY_UNIFORMS_GLSL + HYP_CHILD_UNIFORMS_GLSL + `
out vec4 o;
` + COLOR_TURN_GLSL + INK_BESIDE_GLSL + SCREEN_TO_QPIC_GLSL + SHADE_FLUID_H_GLSL + SAMPLE_CLAMPED_GLSL + CUSP_DISPLAY_GLSL + HYP_CHILD_SAMPLE_GLSL + INK_AT_REST_GLSL + HYP_RIM_FINISH_GLSL + `
void main() {` + rimSetupH(false, true) + `
  vec4 uvRec = texelFetch(uDisplayUv, ivec2(gl_FragCoord.xy), 0);
  float inkNo = uColorSym != 0 ? inkBeside(uvRec.x) : 0.0;
  uvRec.x -= 4.0 * inkNo;
  float mag = uFilter == 0 ? viewMagFromUv(uvRec.xy, float(uDyeRes)) : 0.0;
  float ppt = uFilter == 0 ? viewPptFromUv(uvRec.xy, float(uDyeRes)) : 0.0;
  float lod = uUseMip > 0.5 ? hypConformalLod(pos, uChart, uUhp, uCenter, uRpx, uDpr, uvRec.xy, uDomCenter, uDomHalf, float(uDyeRes)) : 0.0;
  vec4 dye = vec4(0.0);
  if (uColorSym != 0) inkIs(inkOfCode(int(inkNo + 0.5)), lod);
  bool farInk = onlyLightH(lod) && (uCuspCount == 0 || (uCuspCount > 0 && uvRec.z < 0.0));
  if (farInk) {
    // (nothing of it is seen: applyHyperbolicRimAndMip)
  } else if (uCuspCount > 0 && uvRec.z >= 0.0) {
    int cIdx = clamp(int(floor(uvRec.z)), 0, 3);
    float uCusp = clamp(uvRec.z - float(cIdx), 0.0, 0.99999);
    float bestS = uvRec.w;
    vec4 cInk = vec4(0.0);
    if (bestS < uCuspSRange.y) {
      float epsY = 0.5 / max(1.0, uCuspDyeSize.y);
      float vCusp = clamp((bestS - uCuspSRange.x) / max(1e-5, uCuspSRange.y - uCuspSRange.x), epsY, 1.0 - epsY);
      cInk = sampleCuspDye(cIdx, vec2(uCusp, vCusp), bestS) * smoothstep(uCuspSRange.y, uCuspSRange.y - 0.65, bestS);
    }
    float w = smoothstep(0.60, 0.95, bestS);
    gCuspWSum = w;
    gCuspWCount = 1.0;
    if (w >= 0.9999) {
      dye = cInk;
    } else {
      vec4 base = sampleDyeClampedLod(uDye, uvRec.xy, float(uDyeRes), uFilter, mag, ppt, uSimTime, lod, uUseMip);
      dye = mix(base, cInk, w);
    }
  } else {
    dye = sampleDyeClampedLod(uDye, uvRec.xy, float(uDyeRes), uFilter, mag, ppt, uSimTime, lod, uUseMip);
    if (uCuspCount < 0) { gCuspWCount = 1.0; dye = veilInkH(dye, uvRec.xy); }
    if (uColorSym != 0) dye = inkAtRest(dye, uvRec.xy);
  }
  gHypSparkUv = uvRec.xy;
  if (!farInk) dye = applyHypChild(dye, pos, mag);
  inkSlope(uvRec.xy, mag, lod);
  float specMask = smoothstep(1.0, 3.0, -distRim * uDpr);
  float cuspShare = gCuspWCount > 0.0 ? clamp(gCuspWSum / gCuspWCount, 0.0, 1.0) : 0.0;
  o = applyHyperbolicRimAndMip(shadeFluidLod(dye, uDark, rimCov, rimSoft, 1.0, specMask, mag, lod), uvRec.xy, lod, distRim, rimCov, cuspShare, uColorSym, 0);
}`;
