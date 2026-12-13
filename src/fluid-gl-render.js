// fluid-gl-render.js — Focused render-pass helpers for fluid-gl.js:
// spherical cubemap branch, Euclidean display branch, hyperbolic display / static-UV /
// Lie-group shutter composite (the even average along the step), and render telemetry.

import { unproject as unprojectHyp } from './chart.js';
import { sphereChartGeom } from './sphere-chart.js';
import { defaultRiemannView, clampLpPanY, unprojectEuclid, projectEuclidInto, euclidScaleAt } from './euclid-chart.js';
import { flag } from './flags.js';
import { mul as hypMul, rot as hypRot, ty as hypTy, inv as hypInv, toDisc as hypToDisc } from './hyp.js';
import { MAX_FLUID_WALLS } from './fluid-shaders-sim.js';
import { GLSL_HDR, E_SYM_UNIFORMS_GLSL, TAP_PHASE_GLSL } from './fluid-shaders-common.js';
import { DISPLAY_VS, SHADE_FLUID_GLSL } from './fluid-shaders-display.js';
import { SRGB_GLSL, stageProgramSpec, finalizeStagedProgram, cleanupStagedPrograms } from './gl-utils.js';
import {
  CHILD_PPT_THRESHOLD,
  SPHERE_CHILD_PPT_THRESHOLD,
  computeHypChildPlan,
  computeSphereChildPlan,
  computeViewportPptGrid,
  movingScale,
} from './fluid-quality.js';
import { so21StepToPSU, genLog, psuMaxTravel, eLog, eMaxTravelPx, buildPlaneLattice } from './vendor/motion/motion-60hz.js';
import { FLOW_MAX_TAPS } from './chain-gl-shaders.js';
import { resolveBlurPlan } from './chain-gl-geom.js';
import {
  applyMat3H,
  toColMajor3,
  invO21Mul,
  fillFlowTapMatsH,
  uhpFlowTravelPx,
} from './fluid-gl-programs.js';
import {
  updateCuspVisibility,
  anyCuspZoomed,
  anyCuspVisible,
} from './fluid-gl-cusps.js';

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
const _staticUvCand = new Float64Array(22);
const CUSP_DYE_UNIFORMS = ['uCuspDye0', 'uCuspDye1', 'uCuspDye2', 'uCuspDye3'];

// Pre-allocated scratch containers reused across render() frames (zero hot-path allocations).
const invO21Scratch = new Float64Array(9);
const _euclidProjScratch = [0, 0, 0];
const _euclidProbes = [
  [0, 0],
  [0.45, 0], [-0.45, 0],
  [0, 0.45], [0, -0.45],
];

const E_CHART_SHUT_FS = GLSL_HDR + `
uniform sampler2D uDye;
uniform vec2 uCenter;
uniform vec2 uSize;
uniform vec2 uInvPxScale;
uniform float uDark;
uniform vec2 uDomCenter;
uniform int uDyeRes;
uniform float uScaleE;
uniform vec4 uVi0;
uniform vec4 uVi1;
uniform vec4 uVi0p;
uniform vec4 uVi1p;
` + E_SYM_UNIFORMS_GLSL.replace('uniform vec4 uSymA[12];\n', '') + `uniform int uFrieze;
uniform float uStripHalf;
uniform int uSkipSymFold;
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
uniform float uLpPanYPrev;
uniform float uLpSpin;
uniform float uLinearLight;
uniform float uNoJit;
uniform float uUseMip;
out vec4 o;
` + SRGB_GLSL + SHADE_FLUID_GLSL + TAP_PHASE_GLSL + `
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
vec4 applyChildBilinear(vec4 baseDye, vec2 xmW) {
  if (uChildRect.w > 0.001 && uChildDyeRes > 1.0) {
    vec2 cUv = (xmW - uChildRect.xy) * uChildRect.z;
    if (cUv.x > 0.004 && cUv.x < 0.996 && cUv.y > 0.004 && cUv.y < 0.996) {
      float eps = 0.5 / max(1.0, uChildDyeRes);
      float edge = smoothstep(0.004, 0.075, min(min(cUv.x, 1.0 - cUv.x), min(cUv.y, 1.0 - cUv.y)));
      vec4 childCol = clamp(textureLod(uChildDye, clamp(cUv, vec2(eps), vec2(1.0 - eps)), 0.0), vec4(0.0), vec4(1.0));
      return mix(baseDye, childCol, edge * uChildRect.w);
    }
  }
  return baseDye;
}
vec4 evalTapEShut(vec2 xmPos, int frieze, float lod) {
  vec2 uvRaw = vec2(uInv.x * xmPos.x + uInv.y * xmPos.y, uInv.z * xmPos.x + uInv.w * xmPos.y + (frieze != 0 ? 0.5 : 0.0));
  if (frieze == 0 && beyondRosette(uvRaw)) return vec4(0.0);
  vec2 uvl = frieze == 0 ? fract(uvRaw) : vec2(fract(uvRaw.x), clamp(uvRaw.y, 0.001, 0.999));
  float sf = 1.0;
  vec2 baseUv = uSkipSymFold != 0 ? uvl : foldSymEWithSeam(uvl, frieze, sf);
  vec4 tc = sampleDyeBilinear(uDye, baseUv, float(uDyeRes), frieze, lod);
  return uChildRect.w > 0.001 ? applyChildBilinear(tc, xmPos) : tc;
}
vec2 screenPosE() { return vec2(gl_FragCoord.x * uInvPxScale.x, uSize.y - gl_FragCoord.y * uInvPxScale.y); }
vec2 xmOf(vec4 r0, vec4 r1, vec2 wp, float tr) { return vec2(r0.x * wp.x + r0.y * wp.y + tr * r0.z, r1.x * wp.x + r1.y * wp.y + tr * r1.z); }
bool applyFriezeRimE(float absY, float scale, bool allowDiscard, bool minSoft, inout float rimCov, inout float rimSoft) {
  float stripDist = absY - uStripHalf;
  float pxFade = max(0.03 * uStripHalf, 2.5 / max(1.0, scale));
  rimCov *= smoothstep(pxFade, -0.5 * pxFade, stripDist);
  if (allowDiscard && rimCov <= 0.002) return false;
  float sfF = smoothstep(0.0, 2.0 * pxFade, -stripDist);
  rimSoft = minSoft ? min(rimSoft, sfF) : sfF;
  return true;
}
vec3 euclidInkBase(vec4 dye, vec3 groundShaded) {
  float inkAmt = clamp(dye.a, 0.0, 1.0);
  if (inkAmt <= 1e-4) return groundShaded;
  vec3 inkCol = clamp(dye.rgb / inkAmt, 0.0, 1.0);
  if (uDark > 0.5) {
    float lum = dot(inkCol, vec3(0.299, 0.587, 0.114));
    vec3 litInk = inkCol * (1.0 + 0.18 * smoothstep(0.15, 0.75, lum));
    return mix(groundShaded, litInk, inkAmt);
  }
  vec3 jewel = pow(inkCol, vec3(1.18)) * 0.90;
  return mix(groundShaded, jewel, inkAmt);
}
vec4 shadeEuclidInkOver(vec4 dye, vec3 base, vec3 ground, float globeShade, float specMask, float rimSoft, float rimCov) {
  float inkAmt = clamp(dye.a, 0.0, 1.0);
  float relief = max(dot(dye.rgb, vec3(0.299, 0.587, 0.114)), inkAmt * 0.35);
  float dx = dFdx(relief), dy = dFdy(relief);
  vec3 groundShaded = ground * globeShade;
  vec3 col = groundShaded;
  if (inkAmt > 1e-4) {
    vec3 inkCol = clamp(dye.rgb / inkAmt, 0.0, 1.0);
    float lum = dot(inkCol, vec3(0.299, 0.587, 0.114));
    float reliefOn = uDyeOnly != 0 ? 0.0 : 1.0;
    vec3 nrm = normalize(vec3(-dx * 18.0 * reliefOn, dy * 18.0 * reliefOn, 1.0));
    float ndl = max(0.0, dot(nrm, vec3(0.38832158, 0.56090895, 0.73349632)));
    float s2 = ndl * ndl, s4 = s2 * s2, s8 = s4 * s4;
    float spec = s8 * s8 * s2 * specMask * reliefOn;
    col = base;
    if (uDark > 0.5) col += vec3(0.16, 0.20, 0.22) * spec * smoothstep(0.08, 0.45, lum) * inkAmt;
    else col += vec3(0.12) * spec * smoothstep(0.06, 0.4, inkAmt);
    col = clamp(col, 0.0, 1.0);
  }
  col = mix(groundShaded, col, rimSoft);
  return vec4(col * rimCov, rimCov);
}
void main() {
  float rimCov = 1.0, rimSoft = 1.0, globeShade = 1.0, specMask = 1.0, localScale = max(1.0, uScaleE), infFade = 1.0, thetaLp = 0.0;
  vec2 pos = screenPosE();
  vec2 wp = vec2(0.0), dLp = vec2(0.0);
  vec3 pScreen = vec3(0.0, 0.0, 1.0), qRiem = vec3(0.0, 0.0, 1.0);
  if (uEuclidChart == 1 || uEuclidChart == 2) {
    float distRim = length(pos - uCenter) - uRpx;
    rimCov = clamp(0.5 - distRim * uDpr, 0.0, 1.0);
    if (rimCov <= 0.002) discard;
    rimSoft = smoothstep(0.0, 2.0, -distRim * uDpr);
    specMask = smoothstep(1.0, 3.0, -distRim * uDpr);
    vec2 u = vec2((pos.x - uCenter.x) / uRpx, -(pos.y - uCenter.y) / uRpx);
    float r2 = dot(u, u);
    if (uEuclidChart == 1) {
      if (r2 > 0.9994) { u *= inversesqrt(r2) * sqrt(0.9994); r2 = 0.9994; }
      float oneMinusR2 = max(6e-4, 1.0 - r2);
      wp = uEuclidParam.x * u * inversesqrt(oneMinusR2);
      localScale = (uRpx / max(1e-3, uEuclidParam.x)) * oneMinusR2;
      if (oneMinusR2 < 0.03) infFade = smoothstep(0.002, 0.030, oneMinusR2);
    } else {
      if (r2 >= 1.0) { u *= inversesqrt(r2) * 0.9999; r2 = dot(u, u); }
      pScreen = vec3(u, sqrt(max(0.0, 1.0 - r2)));
      globeShade = mix(0.80, 1.04, clamp(0.32 + 0.62 * pScreen.z + 0.14 * (-pScreen.x + pScreen.y), 0.0, 1.0));
      qRiem = uRiemannT * pScreen;
      float denom = max(1e-4, 1.0 + qRiem.z);
      wp = uEuclidParam.x * qRiem.xy / denom;
      localScale = (uRpx / max(1e-3, uEuclidParam.x)) * denom * (0.82 + 0.18 * pScreen.z);
      if (uFrieze == 0 && uRosette.x <= 0.0 && denom < 0.025) infFade = smoothstep(0.002, 0.025, denom);
    }
  } else if (uEuclidChart == 3) {
    vec2 d = vec2(pos.x - uCenter.x, -(pos.y - uCenter.y));
    float r = length(d);
    if (r < 2.0) discard;
    rimCov *= smoothstep(1.5, 3.0, r);
    float ringKappa = uEuclidParam.x;
    wp = vec2(ringKappa * atan(d.x, d.y), ringKappa * log(r / uEuclidParam.y));
    localScale = r / max(1e-3, ringKappa);
  } else {
    dLp = vec2(pos.x - uCenter.x, -(pos.y - uCenter.y));
    float lpScale = uEuclidParam.x;
    thetaLp = dLp.x / lpScale;
    float r = exp(clamp(uEuclidParam.y + dLp.y / lpScale, -10.0, 6.0));
    wp = vec2(r * sin(thetaLp), r * cos(thetaLp));
    localScale = lpScale / max(1e-4, r);
  }
  vec2 roCenter = uRosette.x > 0.0 ? 0.5 * (uE1 + uE2) : vec2(0.0);
  vec2 xm = xmOf(uVi0, uVi1, wp, uEuclidChart == 4 ? 0.0 : 1.0) + (uEuclidChart == 4 ? roCenter : vec2(0.0));
  if (uFrieze != 0 && !applyFriezeRimE(abs(xm.y), localScale, uEuclidChart != 2, uEuclidChart == 2, rimCov, rimSoft)) discard;
  int taps = clamp(uTaps, 1, 72);
  float ph = taps > 1 ? (uNoJit > 0.5 ? 0.5 : tapPhase()) : 0.0;
  bool lit = uLinearLight > 0.5;
  vec3 ground = uDark > 0.5 ? vec3(0.035, 0.055, 0.062) : vec3(0.953, 0.980, 0.973);
  vec3 groundS = ground * globeShade;
  vec4 dye = vec4(0.0);
  vec3 light = vec3(0.0);
  float pxFadeF = 1.5 / max(1.0, localScale);
  if (uEuclidChart == 2) {
    vec3 qPrev = uRiemannTPrev * pScreen;
    float dQ = clamp(dot(qRiem, qPrev), -1.0, 1.0);
    bool useSlerp = dQ < 0.9999;
    float om = useSlerp ? acos(dQ) : 0.0;
    float invS = useSlerp ? inversesqrt(max(1e-7, 1.0 - dQ * dQ)) : 1.0;
    for (int j = 0; j < 72; j++) {
      if (j >= taps) break;
      float tFrac = uOpen * (float(j) + ph) / float(taps);
      vec3 qJ = useSlerp
        ? ((sin((1.0 - tFrac) * om) * qRiem + sin(tFrac * om) * qPrev) * invS)
        : normalize(mix(qRiem, qPrev, tFrac));
      float denomJ = max(1e-4, 1.0 + qJ.z);
      vec2 wpJ = uEuclidParam.x * qJ.xy / denomJ;
      float fadeJ = (uFrieze == 0 && uRosette.x <= 0.0 && denomJ < 0.025) ? smoothstep(0.002, 0.025, denomJ) : 1.0;
      float lodJ = 0.0;
      if (uUseMip > 0.5) {
        float locScaleJ = (uRpx / max(1e-3, uEuclidParam.x)) * denomJ * (0.82 + 0.18 * pScreen.z);
        float tppJ = float(uDyeRes) * min(length(uInv.xy), length(uInv.zw)) / max(1e-4, locScaleJ * max(1.0, uDpr));
        if (tppJ > 1.28) lodJ = clamp(log2(tppJ), 0.0, 4.0) * smoothstep(1.28, 2.38, tppJ);
      }
      vec2 xmJ = mix(xmOf(uVi0, uVi1, wpJ, 1.0), xmOf(uVi0p, uVi1p, wpJ, 1.0), tFrac);
      if (uFrieze != 0) fadeJ *= smoothstep(pxFadeF, -0.5 * pxFadeF, abs(xmJ.y) - uStripHalf);
      vec4 dJ = evalTapEShut(xmJ, uFrieze, lodJ) * fadeJ;
      dye += dJ;
      if (lit) light += srgbToLin(clamp(euclidInkBase(dJ, groundS), vec3(0.0), vec3(1.0)));
    }
  } else if (uEuclidChart == 4) {
    for (int j = 0; j < 72; j++) {
      if (j >= taps) break;
      float tFrac = uOpen * (float(j) + ph) / float(taps);
      float rJ = exp(clamp(mix(uEuclidParam.y, uLpPanYPrev, tFrac) + dLp.y / uEuclidParam.x, -10.0, 6.0));
      vec2 xmJ;
      if (abs(uLpSpin) > 1e-6) {
        float thJ = thetaLp - tFrac * uLpSpin;
        vec2 wpJ = vec2(rJ * sin(thJ), rJ * cos(thJ));
        xmJ = xmOf(uVi0, uVi1, wpJ, 0.0) + roCenter;
      } else {
        vec2 wpJ = vec2(rJ * sin(thetaLp), rJ * cos(thetaLp));
        xmJ = mix(xmOf(uVi0, uVi1, wpJ, 0.0), xmOf(uVi0p, uVi1p, wpJ, 0.0), tFrac) + roCenter;
      }
      vec4 dJ = evalTapEShut(xmJ, 0, 0.0);
      dye += dJ;
      if (lit) light += srgbToLin(clamp(euclidInkBase(dJ, groundS), vec3(0.0), vec3(1.0)));
    }
  } else {
    vec2 xp = xmOf(uVi0p, uVi1p, wp, 1.0);
    for (int j = 0; j < 72; j++) {
      if (j >= taps) break;
      float tFrac = uOpen * (float(j) + ph) / float(taps);
      vec2 xmJ = mix(xm, xp, tFrac);
      float edgeF = uFrieze != 0 ? smoothstep(pxFadeF, -0.5 * pxFadeF, abs(xmJ.y) - uStripHalf) : 1.0;
      vec4 dJ = evalTapEShut(xmJ, uFrieze, 0.0) * (infFade * edgeF);
      dye += dJ;
      if (lit) light += srgbToLin(clamp(euclidInkBase(dJ, groundS), vec3(0.0), vec3(1.0)));
    }
  }
  dye = clamp(dye / float(taps), vec4(0.0), vec4(1.0));
  vec3 base = lit ? linToSrgb(light / float(taps)) : euclidInkBase(dye, groundS);
  o = shadeEuclidInkOver(dye, base, ground, globeShade, specMask, rimSoft, rimCov);
}`;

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
    euclidChartShutCache.set(display, program);
    return program;
  } catch {
    if (item?.stage) cleanupStagedPrograms(gl, [item.stage]);
    euclidChartShutCache.set(display, null);
    return null;
  }
}

function euclidChartTravelPx(Ge, euclidChartId, Vi, before, open, W, H) {
  if (!Ge || !before || !(open > 0)) return { travelPx: 0, lpSpin: 0 };
  const Rpx = Ge.Rpx || Math.min(W, H) * 0.44;
  const cx = Ge.cx != null ? Ge.cx : 0.5 * W;
  const cy = Ge.cy != null ? Ge.cy : 0.5 * H;
  let lpSpin = 0;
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
    if (euclidChartId === 4) {
      const detV = Vi[0] * Vi[4] - Vi[1] * Vi[3];
      if (Math.abs(detV) > 1e-12) {
        const invD = 1 / detV;
        const c = (Vi[4] * Vp[0] - Vi[1] * Vp[3]) * invD;
        const s = (-Vi[3] * Vp[0] + Vi[0] * Vp[3]) * invD;
        if (Math.abs(Math.hypot(c, s) - 1) < 1e-4) lpSpin = Math.atan2(s, c);
        travelPx = Math.max(travelPx, Math.abs(Math.atan2(s, c)) * Ge.lpScale * open);
      }
      const lpCur = Ge.lpLogCenter;
      const lpPrev = Number.isFinite(before.lpPanY) ? (Ge.lpLogR0 + clampLpPanY(before.lpPanY)) : lpCur;
      const panPx = Math.abs(lpPrev - lpCur) * Ge.lpScale * open;
      travelPx = Math.hypot(travelPx, panPx);
      return { travelPx, lpSpin };
    }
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
  } else if (euclidChartId === 4 && Number.isFinite(before.lpPanY)) {
    const panPx = Math.abs((Ge.lpLogR0 + clampLpPanY(before.lpPanY)) - Ge.lpLogCenter) * Ge.lpScale * open;
    travelPx = Math.max(travelPx, panPx);
  }
  return { travelPx, lpSpin };
}
const uhpProbesBase = [
  [0, 0], [0, 0], [0, 0], [0, 0],
  [0, 0], [0, 0], [0, 0], [0, 0],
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

function beginTwoDBloomScene(ctx, frame, out, clearNoBloom) {
  const { wPx, hPx, bloomLevels } = frame;
  const gl = ctx.gl;
  out.bloomPassRef = (bloomLevels > 0 && flag('fluid.bloom')) ? ctx.ensureBloomPass() : null;
  out.bloomActive = !!(out.bloomPassRef && out.bloomPassRef.beginScene(wPx, hPx));
  if (!out.bloomActive) {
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

function isFastBloom(ctx, frame, childActive = false) {
  return (ctx.isPhone && (frame.tierR >= 1 || frame.mAlphaR > 0.25))
    || (frame.gpuClassNow === 'tablet_high' && (childActive || frame.shut || frame.mAlphaR > 0.20 || (frame.mAlphaR > 0.35 && frame.wPx * frame.hPx > 2.0e6)));
}

function setFidelityOut(out, grid, parentGrid, childActive, childSpan) {
  out.fidelityChildActive = childActive;
  out.fidelityChildSpan = childSpan;
  out.fidelityCenterPpt = grid.centerPpt;
  out.fidelityWorstPpt = grid.worstPpt;
  out.fidelityPpt = grid.worstPpt;
  out.fidelityParentWorstPpt = parentGrid.worstPpt;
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
  if (hypOn && hypZoomGL && hypZoomGL.isActive()) {
    const hr = hypZoomGL.halfR();
    const tapOver = (!activePlay && nTaps >= 6) ? Math.max(0, (nTaps - 5) / 3) : 0;
    const mThresh = activePlay ? 0.78 : 0.45;
    const mDenom = activePlay ? 0.22 : 0.40;
    const mOver = mAlphaR > mThresh ? Math.max(0, (mAlphaR - mThresh) / mDenom) : 0;
    const targetShutFade = Math.max(0, 1 - Math.min(1, Math.max(tapOver, mOver)));
    if (!Number.isFinite(ctx.hypShutFade)) {
      ctx.hypShutFade = targetShutFade;
    } else if (targetShutFade >= 0.999 && ctx.hypShutFade >= 0.90) {
      ctx.hypShutFade = 1.0;
    } else {
      const kFade = targetShutFade > ctx.hypShutFade ? 0.60 : 0.25;
      ctx.hypShutFade += (targetShutFade - ctx.hypShutFade) * kFade;
    }
    const bw = hypZoomGL.blendWeight() * ctx.hypShutFade;
    ctx.lastHypEffBlend = bw;
    if (u.uHypChildDye != null) gl.uniform1i(u.uHypChildDye, hypZoomGL.dyeTex().attach(6));
    if (u.uHypChildParams != null) gl.uniform2f(u.uHypChildParams, hr > 0 ? 0.5 / hr : 0, bw);
    if (u.uHypChildDyeRes != null) gl.uniform1f(u.uHypChildDyeRes, hypZoomGL.dyeRes);
    if (u.uHypChildInvC != null) {
      const invC = typeof hypZoomGL.childInvC === 'function' ? hypZoomGL.childInvC() : IDENTITY_MAT3;
      gl.uniformMatrix3fv(u.uHypChildInvC, false, toColMajor3(invC, mat3Scratch));
    }
  } else {
    ctx.lastHypEffBlend = 0;
    if (u.uHypChildDye != null) gl.uniform1i(u.uHypChildDye, 0);
    if (u.uHypChildParams != null) gl.uniform2f(u.uHypChildParams, 0, 0);
    if (u.uHypChildDyeRes != null) gl.uniform1f(u.uHypChildDyeRes, 0);
    if (u.uHypChildInvC != null) gl.uniformMatrix3fv(u.uHypChildInvC, false, toColMajor3(IDENTITY_MAT3, mat3Scratch));
  }
}

function shouldDeferColdChild(ctx, existing, activePlayOrPaint, shut, zooming, activeMovingTouch) {
  const ready = !!(existing && (existing.isReady() || (ctx.hasParallelCompile && existing.pollReady())));
  const { isPhone, isTouch, renderCount } = ctx;
  return !ready && (zooming || activeMovingTouch || (!activePlayOrPaint && (shut || ((isPhone || isTouch) && (renderCount < 6 || (isPhone && (renderCount & 1) === 1))))));
}

function startParallelBgChild(ctx, existing, ensureFn) {
  if (!existing && ctx.hasParallelCompile && !(ctx.isPhone || ctx.isTouch)) {
    const bg = ensureFn({ staggered: true });
    if (bg) bg.pollReady();
  }
}

function ensureAndWarmChild(ctx, existing, ensureFn) {
  const z = existing || ensureFn({ staggered: ctx.isPhone || ctx.isTouch || ctx.hasParallelCompile });
  if (z && !z.isReady()) {
    if (ctx.hasParallelCompile && !ctx.isPhone && !ctx.isTouch) z.pollReady();
    else z.warmStep(1);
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

function warmIdleChild(ctx, existing, ensureFn, canWarm, allowShut, zooming, activeMovingTouch, stagger) {
  if (!canWarm) return;
  const { isPhone, isTouch, hasParallelCompile, renderCount } = ctx;
  if (renderCount >= (hasParallelCompile ? 1 : 6) && !zooming && allowShut && !activeMovingTouch && (!isPhone || (renderCount & 1) === 0)) {
    const z = existing || ensureFn({ staggered: stagger });
    if (z && (!z.isReady() || (typeof z.isSplatReady === 'function' && !z.isSplatReady()))) {
      if (hasParallelCompile && !isPhone && !isTouch) z.pollReady();
      else z.warmStep(1);
    }
  }
}

function stepChildLifecycle(ctx, viewKey, existing, ensureFn, wantActive, flagOn, lowTier, tierR, activePlayOrPaint, shut, zooming, activeMovingTouch, needChild = true, allowShutIdle = !shut || activePlayOrPaint, idleStagger = ctx.isPhone || ctx.isTouch || ctx.hasParallelCompile) {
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

function applyChildStep(ctx, viewKey, existing, step, domain, viewState, syncOpts, shut, activePlayOrPaint, activeMovingTouch) {
  if (step === 'fade') {
    ctx[viewKey] = { ...viewState, forceFadeOut: true, synced: true };
    return fadeOutChildWindow(ctx, existing, domain, { ...syncOpts, forceFadeOut: true });
  }
  ctx[viewKey] = { ...viewState, synced: false };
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
  setMeshUniforms(gl, u, cx, cy, W, H, meshMode, meshR, meshYMax);
  gl.uniform1i(u.uChart, G.chartId);
  gl.uniform4f(u.uUhp, G.y0, G.S, G.cosA, G.sinA);
  gl.uniform1f(u.uRpx, Rpx);
  gl.uniform1f(u.uDpr, curDpr * dprScale);
  gl.uniform2f(u.uInvPxScale, W / outW, H / outH);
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
  if (u.uRpx != null) gl.uniform1f(u.uRpx, Ge ? Ge.Rpx : Rpx);
  if (u.uDpr != null) gl.uniform1f(u.uDpr, curDpr);
  if (u.uCenter != null) gl.uniform2f(u.uCenter, Ge ? Ge.cx : cx, Ge ? Ge.cy : cy);
  if (u.uEuclidParam != null && Ge) {
    if (euclidChartId === 1) gl.uniform4f(u.uEuclidParam, Ge.projR, 0, 0, 0);
    else if (euclidChartId === 2) gl.uniform4f(u.uEuclidParam, Ge.stereoR, 0, 0, 0);
    else if (euclidChartId === 3) gl.uniform4f(u.uEuclidParam, Ge.ringKappa, Ge.ringMid, 0, 0);
    else if (euclidChartId === 4) gl.uniform4f(u.uEuclidParam, Ge.lpScale, Ge.lpLogCenter, 0, 0);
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
  if (u.uLpPanYPrev != null) {
    const lpCenterCur = Ge ? Ge.lpLogCenter : 0;
    const lpCenterPrev = (Ge && shut && before && Number.isFinite(before.lpPanY))
      ? Ge.lpLogR0 + clampLpPanY(before.lpPanY)
      : lpCenterCur;
    gl.uniform1f(u.uLpPanYPrev, lpCenterPrev);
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
  parentWorstPpt = worstPpt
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
  ctx.lastFidelityMetrics = {
    ppt,
    centerPpt,
    worstPpt,
    parentWorstPpt: pWorst,
    simPpt: effWorstForSim * (dyeRes / Math.max(32, simRes)),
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

export function renderSphericalBranch(ctx, frame) {
  const {
    W, H, wPx, hPx, cx, cy, Rpx, curDpr, chart, zoom, dark, picToDom, before,
    useBilinear, tierR, zooming, shut, nTaps, shutOpen, turnVal, shutFilter,
    bloomLevels, mAlphaR,
  } = frame;
  const { isPhone, isTouch, prevRenderInfo, pendingTransitions } = ctx;
  const currentDomain = ctx.currentDomain;
  const renderCount = ctx.renderCount;
  const activeMovingTouch = ctx.activeMovingTouch;
  const simTime = ctx.simTime;

  ctx.lastSceneTex = null;
  const sg = ctx.ensureSphereGL();
  if (!sg) return false;
  const Gs = sphereChartGeom(chart, W, H, picToDom && picToDom.peircePan, zoom);
  const lowTierS = ctx.readKnob('fluid.stepRate') === 2 || (flag('perf.governor') !== true && useBilinear === 1);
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
    W, H, zoom, dpr: curDpr, dyeRes: 2 * (sg.dyeFaceRes || ctx.SPHERE_DYE_FACE_RES),
    peircePan: picToDom && picToDom.peircePan, view: picToDom && picToDom.view,
  };
  const parentGridS = computeViewportPptGrid(currentDomain, chart, pptGridOptsS);
  let sphereChildOn = false;
  const sphereFlagOn = !!flag('fluid.sphereZoom');
  const existingSphereZoom = ctx.sphereZoomGL;
  const sphereWasActive = !!(existingSphereZoom && existingSphereZoom.isActive());
  const enterPptS = (chart === 'peirce' && zoom < 1.35)
    ? Math.min(parentGridS.worstPpt, parentGridS.centerPpt * 1.35)
    : parentGridS.worstPpt;
  const wantSphereEnter = !lowTierS && sphereFlagOn && (zoom >= 1.48 || enterPptS > Math.max(SPHERE_CHILD_PPT_THRESHOLD, 1.85));
  const sStep = stepChildLifecycle(
    ctx, 'lastViewS', existingSphereZoom, ctx.ensureSphereZoomGL,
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
  if (!zooming && (!shut || activePlayOrPaint) && !activeMovingTouch && renderCount >= (ctx.hasParallelCompile ? 1 : (isPhone || isTouch ? 6 : 2)) && typeof sg.warmStep === 'function') {
    sg.warmStep(1);
  }

  const bp = (bloomLevels > 0 && flag('fluid.bloom')) ? ctx.ensureBloomPass() : null;
  const bloomActive = !!(bp && bp.beginScene(wPx, hPx));
  const targetFbo = bloomActive ? bp.sceneFbo() : null;
  const sphereZoomGL = ctx.sphereZoomGL;
  const sphereBlendEff = (sphereZoomGL && sphereZoomGL.isActive())
    ? (typeof sphereZoomGL.effectiveBlendWeight === 'function' ? sphereZoomGL.effectiveBlendWeight() : sphereZoomGL.blendWeight())
    : 0;
  const tabletSphereCovered = !isPhone && (frame.gpuClassNow === 'tablet_high' || isTouch)
    && sphereChildOn && sphereZoomGL && sphereZoomGL.isActive() && sphereBlendEff > 0.25;
  const sphereParentTier = tabletSphereCovered ? Math.max(tierR, 1) : tierR;
  const sphereParentFilter = (tabletSphereCovered && sphereBlendEff > 0.85) ? 1 : shutFilter;
  const ok = sg.render({
    wPx,
    hPx,
    W,
    H,
    cx,
    cy,
    Rpx,
    chart,
    zoom,
    dark,
    picToDom,
    before,
    nTaps,
    open: shutOpen,
    exposed: shut ? frameShutStep(frame) : 0,
    turn: turnVal,
    filter: sphereParentFilter,
    simTime,
    targetFbo,
    tier: sphereParentTier,
  });
  ctx.lastFlowTaps = (ok && shut && typeof sg.lastBlurStats === 'function') ? sg.lastBlurStats() : null;
  let sphereComposited = false;
  if (ok && sphereChildOn && sphereZoomGL && sphereZoomGL.isActive() && sphereZoomGL.blendWeight() > 0.002) {
    const curTravelPx = (shut && ctx.lastFlowTaps && Number.isFinite(ctx.lastFlowTaps.tentTravel)) ? ctx.lastFlowTaps.tentTravel : 0;
    sphereComposited = !!sphereZoomGL.composite({
      targetFbo: targetFbo ? targetFbo.fbo : null,
      wPx,
      hPx,
      W,
      H,
      cx,
      cy,
      Rpx,
      curDpr,
      chart,
      zoom,
      dark,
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
  if (ok && bloomActive) {
    bp.endAndComposite({ dark, wPx, hPx, levels: bloomLevels, motionAlpha: mAlphaR, paintShine: ctx.paintShine, fast: isFastBloom(ctx, frame, sphereChildOn) });
    ctx.lastSceneTex = bp.sceneTex();
  }
  if (ok && !shut && !zooming && !activeMovingTouch && renderCount >= 2 && typeof sg.warmStep === 'function' && typeof sg.isTentReady === 'function' && !sg.isTentReady()) {
    sg.warmStep(1);
  }
  const sChildBlendRaw = (ok && sphereChildOn && sphereComposited && sphereZoomGL && sphereZoomGL.isActive())
    ? (typeof sphereZoomGL.effectiveBlendWeight === 'function' ? sphereZoomGL.effectiveBlendWeight() : sphereZoomGL.blendWeight())
    : 0;
  const sChildActive = !!(sphereChildOn && sphereComposited && sphereZoomGL && sphereZoomGL.isActive() && isChildActiveNow(prevRenderInfo.childActive, sChildBlendRaw));
  const lastViewS = ctx.lastViewS;
  const fidelityGridS = sChildActive
    ? computeViewportPptGrid(currentDomain, chart, {
        ...pptGridOptsS,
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
  const sDyeRes = 2 * (sg.dyeFaceRes || ctx.SPHERE_DYE_FACE_RES);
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
  ctx.setVp(wPx, hPx);
  ctx.setLastWritten(null, false);
  return ok;
}

export function renderEuclideanBranch(ctx, frame, out) {
  const {
    args, W, H, wPx, hPx, cx, cy, Rpx, curDpr, scaleE, chart, zoom, Ge, euclidChartId, subtypeE,
    picToDom, dark, before, useBilinear, zooming, shut, nTaps, shutOpen, turnVal, shutFilter,
  } = frame;
  const gl = ctx.gl;
  const currentDomain = ctx.currentDomain;
  const { isPhone, isTouch, prevRenderInfo, pendingTransitions } = ctx;
  const renderCount = ctx.renderCount;
  const activeMovingTouch = ctx.activeMovingTouch;
  const simTime = ctx.simTime;
  const DYE_RES = ctx.DYE_RES;

  const Vi = (picToDom && picToDom.Vi) || IDENTITY_MAT3;
  const lowTierE = ctx.readKnob('fluid.stepRate') === 2 || (flag('perf.governor') !== true && useBilinear === 1);
  const eMax = Math.max(
    Math.hypot(currentDomain.e1[0], currentDomain.e1[1]),
    Math.hypot(currentDomain.e2[0], currentDomain.e2[1])
  );
  let camX = Vi[2];
  let camY = Vi[5];
  let wantSpan;
  if (euclidChartId === 2 && Ge) {
    const uc = unprojectEuclid(Ge, cx, cy);
    if (uc && uc.z) {
      let wx = Vi[0] * uc.z[0] + Vi[1] * uc.z[1] + Vi[2];
      let wy = Vi[3] * uc.z[0] + Vi[4] * uc.z[1] + Vi[5];
      const wMax = 1.5 * (Ge.stereoR || 2.1);
      const wl = Math.hypot(wx, wy);
      if (wl > wMax && wl > 1e-6) { wx *= wMax / wl; wy *= wMax / wl; }
      camX = wx;
      camY = wy;
    }
    const cScale = (uc && uc.z && euclidScaleAt(Ge, uc.z)) || ((2 * Rpx) / Math.max(1e-4, Ge.stereoR || 2.1));
    wantSpan = Math.max(0.25, Math.min(eMax * 0.92, (0.75 * Math.hypot(W, H)) / Math.max(1e-4, cScale)));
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
    subtype: subtypeE, cellScale: args.cellScale || 1, riemannView: args.riemannView, lpPanY: args.lpPanY || 0, Vi,
  };
  const parentGridE = computeViewportPptGrid(currentDomain, chart, pptGridOptsE);
  const activePlayOrPaintE = !!(frame.playing || frame.painting);
  const ringR0 = (euclidChartId === 3 && Ge) ? (Ge.ringMid * Math.exp(-(currentDomain.stripHalf || 1.5) / Math.max(1e-4, Ge.ringKappa))) : 0;
  const ringOffscreen = euclidChartId === 3 && ringR0 > 0.5 * Math.hypot(W, H);
  const enterChildPptE = euclidChartId === 2 ? 1.25 : CHILD_PPT_THRESHOLD;
  const canChildE = !ringOffscreen && (euclidChartId !== 0 || zoom > 1.25 || (!currentDomain.rosette ? wantSpan < eMax * 0.92 : parentGridE.worstPpt > enterChildPptE));
  const canStayChildE = !ringOffscreen && (euclidChartId !== 0 || zoom > 1.08 || (!currentDomain.rosette ? wantSpan < eMax * 1.12 : parentGridE.worstPpt > 1.35));
  const existingZoomGL = ctx.zoomGL;
  const zoomWasActive = !!(existingZoomGL && existingZoomGL.isActive());
  const wantChildE = !lowTierE && canChildE && (zoom > 1.25 || parentGridE.worstPpt > enterChildPptE);
  let zoomChildOn = false;
  const eStep = stepChildLifecycle(
    ctx, 'lastViewE', existingZoomGL, ctx.ensureZoomGL,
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
    zoomChildOn = applyChildStep(
      ctx, 'lastViewE', existingZoomGL, eStep, currentDomain,
      { camX, camY, wantSpan, zoom, forceFadeOut: false },
      { camX, camY, wantSpan, zoom, parentVelTex: ctx.velFbo.read, parentDyeTex: ctx.shownDye(), parentDyeRes: DYE_RES, simTime, dt: ctx.lastStepDt },
      shut, activePlayOrPaintE, activeMovingTouch,
    );
  }

  beginTwoDBloomScene(ctx, frame, out, currentDomain.frieze || currentDomain.rosette || euclidChartId !== 0);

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
  const mainOutFbo = out.bloomActive ? out.bloomPassRef.sceneFbo().fbo : null;

  let canFlowBlurE = false;
  let flowXE = null;
  let flowTravelE = 0;
  let shutOpenE = shutOpen;
  let latticeE = null;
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
        const nRos = (currentDomain.rosette && currentDomain.rosette.n) || 1;
        const maxRotSweep = currentDomain.rosette
          ? Math.min(0.95, Math.max(0.42, (0.45 * 2 * Math.PI) / nRos))
          : 1.85;
        if (rotSweep > maxRotSweep) {
          shutOpenE *= maxRotSweep / rotSweep;
        }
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
        flowTravelE = Math.abs(dTh) * ringR1 * shutOpenE;
        if (flowTravelE >= 0.75 && ctx.ensureFlowPlaneFastP() && ctx.ensureShutFbos(wPx, hPx)) {
          canFlowBlurE = true;
        }
      }
    }
  } else if (euclidChartId === 4 && Ge && shut && frame.useFastShutter && before && before.Vi && picToDom && picToDom.Vi) {
    const Vp = before.Vi;
    const lpCur = Ge.lpLogCenter;
    const lpPrev = Number.isFinite(before.lpPanY) ? (Ge.lpLogR0 + clampLpPanY(before.lpPanY)) : lpCur;
    const detV = Vi[0] * Vi[4] - Vi[1] * Vi[3];
    if (Math.abs(lpPrev - lpCur) < 1e-5 && Ge.lpScale > 0 && 2 * Math.PI * Ge.lpScale <= W + 2 && Math.abs(detV) > 1e-12) {
      const invD = 1 / detV;
      const c = (Vi[4] * Vp[0] - Vi[1] * Vp[3]) * invD;
      const s = (-Vi[3] * Vp[0] + Vi[0] * Vp[3]) * invD;
      if (Math.abs(Math.hypot(c, s) - 1) < 1e-4) {
        const dAng = Math.atan2(s, c);
        if (Number.isFinite(dAng)) {
          flowXE = { k: 0, br: (-dAng * Ge.lpScale) / scaleE, bi: 0 };
          const nRos = (currentDomain.rosette && currentDomain.rosette.n) || 1;
          const maxRotSweep = Math.min(0.95, Math.max(0.42, (0.45 * 2 * Math.PI) / nRos));
          if (Math.abs(dAng * shutOpenE) > maxRotSweep) {
            shutOpenE *= maxRotSweep / Math.abs(dAng * shutOpenE);
          }
          flowTravelE = Math.abs(dAng) * Ge.lpScale * shutOpenE;
          if (flowTravelE >= 0.75 && ctx.ensureFlowPlaneFastP() && ctx.ensureShutFbos(wPx, hPx)) {
            latticeE = buildPlaneLattice([2 * Math.PI * Ge.lpScale, 0], null);
            canFlowBlurE = true;
          }
        }
      }
    }
  }

  const shownDyeObjE = ctx.shownDye();
  const canMipE = !!(euclidChartId === 2 && !zoomChildOn && shownDyeObjE && shownDyeObjE.tex && typeof gl.generateMipmap === 'function' && gl.LINEAR_MIPMAP_LINEAR && frame.tierR < 2);
  const didMipE = canMipE && setMipFilter(gl, shownDyeObjE, true);

  const bindDisplayE = (tapsVal, openVal, turnArg, dstLin = false) => {
    gl.useProgram(displayEP.prog);
    setMeshUniforms(gl, displayEP.u, cx, cy, W, H, 0, 0, H);
    bindEuclidChartUniforms(ctx, frame, displayEP.u);
    gl.uniform1i(displayEP.u.uDye, shownDyeObjE.attach(0));
    ctx.setDomainModeUniforms(displayEP.u, skipSymFold);
    gl.uniform1i(displayEP.u.uDyeRes, DYE_RES);
    gl.uniform2f(displayEP.u.uInvPxScale, invPxX, invPxY);
    gl.uniform1f(displayEP.u.uDark, dark ? 1.0 : 0.0);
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
      gl.uniform1i(displayEP.u.uChildDye, childOn ? zoomGL.dyeTex().attach(1) : 0);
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
      const rosetteTouchSpin = !!(isTouch && currentDomain.rosette && Math.abs(flowXE.k || 0) > 1e-4);
      const lowBlurE = isPhone || frame.tapCap <= 4 || frame.tierR >= 1 || ctx.readKnob('fluid.displayFilter') === 'bilinear' || lowTierE;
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
        kTaps: lowBlurE ? 8 : 12,
        kPasses: 2,
        adaptive: true,
        allowTent: true,
        isTouch: isPhone || isTouch,
      });
      // (the exposure, in steps: that step, or what the pane's plan leaves of it: one rule for the pane's shutter
      //  and this one, chain-gl-geom.js)
      const T = Math.min(planE.tentT || stepE, stepE);
      const tentTravelE = flowTravelE * (T / Math.max(1e-6, shutOpenE));
      // Scale phone/touch 2-pass taps with step travel: ~11-15 texture reads yield 30-56 moments cleanly spaced.
      const phoneMax1 = tentTravelE > 65 ? 7 : (tentTravelE > 32 ? 6 : (tentTravelE > 12 ? 5 : 4));
      const phoneMax2 = phoneMax1 + 1;
      const touchMax1 = tentTravelE > 40 ? 7 : 6;
      const touchMax2 = touchMax1 + 1;
      const touchCap = frame.fastTouchShut && !rosetteTouchSpin;
      const n1 = Math.min(FLOW_MAX_TAPS, isPhone
        ? Math.max(2, Math.min(phoneMax1, planE.taps1))
        : (rosetteTouchSpin
            ? Math.max(4, Math.min(10, planE.taps1))
            : (touchCap ? Math.max(2, Math.min(touchMax1, planE.taps1)) : planE.taps1)));
      const n2 = Math.min(FLOW_MAX_TAPS, isPhone
        ? Math.max(2, Math.min(phoneMax2, planE.taps2))
        : (rosetteTouchSpin
            ? Math.max(5, Math.min(11, planE.taps2))
            : (touchCap ? Math.max(2, Math.min(touchMax2, planE.taps2)) : planE.taps2)));
      const even1 = evenPass1(flowTravelE * (T / Math.max(1e-6, shutOpenE)), isPhone);
      const n1 = Math.min(FLOW_MAX_TAPS - 1, Math.max(even1, isPhone
        ? Math.max(2, Math.min(3, planE.taps1))
        : (rosetteTouchSpin
            ? Math.max(4, Math.min(10, planE.taps1))
            : (touchCap ? Math.max(2, Math.min(5, planE.taps1)) : planE.taps1))));
      const n2 = Math.min(FLOW_MAX_TAPS, Math.max(even1 + 1, isPhone
        ? Math.max(2, Math.min(4, planE.taps2))
        : (rosetteTouchSpin
            ? Math.max(5, Math.min(11, planE.taps2))
            : (touchCap ? Math.max(2, Math.min(6, planE.taps2)) : planE.taps2))));
      const useJitE = !!(currentDomain.rosette && flowTravelE > n1 * n2 * 0.9);
      // (tentTravel: the way the picture goes over the exposure itself, T; flowTravelE is over the whole of `open`)
      ctx.lastFlowTaps = { n1, n2, total: n1 + n2, effective: n1 * n2, passes: 2, jitter: useJitE, tentTravel: tentTravelE };

      gl.bindFramebuffer(gl.FRAMEBUFFER, shutSharpFbo.fbo);
      ctx.syncViewport(wPx, hPx);
      if (currentDomain.frieze || currentDomain.rosette || euclidChartId !== 0) {
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
      }
      bindDisplayE(0, 0, 0, shutTmpSrgb);
      if (ctx.perfHooks && typeof ctx.perfHooks.addCount === 'function') ctx.perfHooks.addCount('fboPasses', 1);

      const fp = ctx.flowPlaneFastP;
      const fu = fp.u;
      const flowTapsBuf = ctx.flowTapsBuf;
      const latMode = latticeE ? (latticeE.mode || 0) : 0;
      const kx = flowXE.k || 0, br = flowXE.br || 0, bi = flowXE.bi || 0;
      const pureTrans = Math.abs(kx) < 1e-6;
      const runPlanePass = (srcTexObj, dstFboObj, tau0, tau1, taps, srcLin, dstLin, jitterOn = false) => {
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
        gl.uniform1i(fu.uPureTrans, pureTrans ? 1 : 0);
        const dt = (tau1 - tau0) / taps;
        const jOff = jitterOn ? 0.0 : 0.5;
        if (pureTrans) {
          gl.uniform4f(fu.uJitStep, dt * br * scaleE, dt * bi * scaleE, 0, 0);
          for (let j = 0; j < taps; j++) {
            const tau = tau0 + (j + jOff) * dt;
            const o4 = j * 4;
            flowTapsBuf[o4] = 1; flowTapsBuf[o4 + 1] = 0;
            flowTapsBuf[o4 + 2] = tau * br * scaleE;
            flowTapsBuf[o4 + 3] = tau * bi * scaleE;
          }
        } else {
          gl.uniform4f(fu.uJitStep, 2 * kx * dt, br, bi, dt);
          for (let j = 0; j < taps; j++) {
            const tau = tau0 + (j + jOff) * dt;
            const th = 2 * kx * tau;
            const cc = Math.cos(th), ss = Math.sin(th);
            const A = Math.abs(th) > 1e-4 ? ss / th : 1 - (th * th) / 6;
            const B = Math.abs(th) > 1e-4 ? (1 - cc) / th : 0.5 * th;
            const o4 = j * 4;
            flowTapsBuf[o4] = cc; flowTapsBuf[o4 + 1] = ss;
            flowTapsBuf[o4 + 2] = tau * (br * A - bi * B);
            flowTapsBuf[o4 + 3] = tau * (br * B + bi * A);
          }
        }
        gl.uniform4fv(fu.uTapsMat, flowTapsBuf);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      };
      // One step's way, evenly. The second pass lays n2 moments over [0, T] looking back, at the middles of n2 equal
      // parts; the first fills one such part (span1, centred on its moment) with n1, each placed in its own share
      // of the part by the pixel's phase where the turn of a rosette asks for it. The n1 * n2 moments then stand
      // T / (n1 * n2) apart over exactly [0, T]: nothing ahead of this frame's pose, nothing before the last one.
      // (Both passes over the whole of [0, T] made a tent two steps long, a whole step behind the pose at its
      // middle, and with its two ends in clusters.)
      const span1 = T / n2;
      runPlanePass(shutSharpFbo, shutTmpFbo.fbo, -0.5 * span1, 0.5 * span1, n1, shutTmpSrgb, shutTmpSrgb, useJitE);
      runPlanePass(shutTmpFbo, mainOutFbo, 0, T, n2, shutTmpSrgb, false, false);
      if (ctx.perfHooks && typeof ctx.perfHooks.addCount === 'function') ctx.perfHooks.addCount('fboPasses', 2);
    } else {
      // (the one-pass shutter, where the two passes cannot run: the same step and no longer. It was `shutOpen`,
      //  twice the step, the second half beyond where the picture had stood.)
      let fbOpenE = frameShutStep(frame);
      if (shut && currentDomain.rosette && before && before.Vi && picToDom && picToDom.Vi) {
        const dAng = Math.abs(Math.atan2(
          Vi[0] * before.Vi[3] - Vi[3] * before.Vi[0],
          Vi[0] * before.Vi[0] + Vi[3] * before.Vi[3],
        ));
        const nRos = (currentDomain.rosette && currentDomain.rosette.n) || 1;
        const maxFbRot = Math.min(0.95, Math.max(0.42, (0.45 * 2 * Math.PI) / nRos));
        if (dAng * fbOpenE > maxFbRot) fbOpenE = maxFbRot / Math.max(1e-4, dAng);
      }
      const { travelPx: chartTravelPx, lpSpin } = (shut && nTaps > 1 && frame.useFastShutter && before && euclidChartId !== 0)
        ? euclidChartTravelPx(Ge, euclidChartId, Vi, before, fbOpenE, W, H)
        : { travelPx: 0, lpSpin: 0 };
      // Sat 12 Dec, 18:08. LINK_STATUS on the first Riemann drag took more
      // than 100 ms. Link as the chart opens. A clipped draw warms the Metal
      // pipeline in the same target the real shutter uses, before the ordinary
      // sharp pass covers it. DISPLAY_E can expose a step while the link runs.
      const needsExposure = chartTravelPx >= 0.35 && nTaps > 1;
      const shutChartP = euclidChartId !== 0 && frame.useFastShutter && frame.tapCap > 1
        ? ensureEuclidChartShutP(gl, displayEP, needsExposure) : null;
      const warm = shutChartP && !shutChartP.drawn && !shut && !zooming && !activeMovingTouch;
      const expose = shutChartP && needsExposure;
      if (warm || expose) {
        const lowBlurC = isPhone || frame.tapCap <= 4 || frame.tierR >= 1 || ctx.readKnob('fluid.displayFilter') === 'bilinear' || lowTierE;
        const cCap = isPhone ? 28 : (lowBlurC ? 48 : 72);
        const cTaps = warm ? 2 : Math.max(nTaps, Math.min(cCap, Math.ceil(chartTravelPx / 1.35)));
        const cNoJit = (chartTravelPx / cTaps) <= 1.8;
        const su = shutChartP.u;
        gl.useProgram(shutChartP.prog);
        setMeshUniforms(gl, su, cx, cy, W, H, 0, 0, H);
        bindEuclidChartUniforms(ctx, frame, su);
        if (su.uDye != null) gl.uniform1i(su.uDye, shownDyeObjE.attach(0));
        ctx.setDomainModeUniforms(su, skipSymFold);
        if (su.uDyeRes != null) gl.uniform1i(su.uDyeRes, DYE_RES);
        if (su.uInvPxScale != null) gl.uniform2f(su.uInvPxScale, invPxX, invPxY);
        if (su.uDark != null) gl.uniform1f(su.uDark, dark ? 1.0 : 0.0);
        if (su.uDyeOnly != null) gl.uniform1i(su.uDyeOnly, ctx.dyeOnly ? 1 : 0);
        if (su.uScaleE != null) gl.uniform1f(su.uScaleE, scaleE);
        if (su.uVi0 != null) gl.uniform4f(su.uVi0, Vi[0], Vi[1], Vi[2], 0);
        if (su.uVi1 != null) gl.uniform4f(su.uVi1, Vi[3], Vi[4], Vi[5], 0);
        const Vp = before?.Vi || Vi;
        if (su.uVi0p != null) gl.uniform4f(su.uVi0p, Vp[0], Vp[1], Vp[2], 0);
        if (su.uVi1p != null) gl.uniform4f(su.uVi1p, Vp[3], Vp[4], Vp[5], 0);
        if (su.uSkipSymFold != null) gl.uniform1i(su.uSkipSymFold, skipSymFold ? 1 : 0);
        if (su.uTaps != null) gl.uniform1i(su.uTaps, cTaps);
        if (su.uOpen != null) gl.uniform1f(su.uOpen, fbOpenE);
        if (su.uTurn != null) gl.uniform1f(su.uTurn, turnVal);
        if (su.uLpSpin != null) gl.uniform1f(su.uLpSpin, lpSpin);
        if (su.uLinearLight != null) gl.uniform1f(su.uLinearLight, (isPhone || !dark) ? 0.0 : 1.0);
        if (su.uNoJit != null) gl.uniform1f(su.uNoJit, cNoJit ? 1.0 : 0.0);
        if (su.uUseMip != null) gl.uniform1f(su.uUseMip, didMipE ? 1.0 : 0.0);
        const zoomGL = ctx.zoomGL;
        if (su.uChildRect != null) {
          const childOn = zoomChildOn && zoomGL && zoomGL.isActive(), rc = childOn ? zoomGL.rect() : null;
          if (su.uChildDye != null) gl.uniform1i(su.uChildDye, childOn ? zoomGL.dyeTex().attach(1) : 0);
          gl.uniform4f(su.uChildRect, childOn ? rc.originX : 0, childOn ? rc.originY : 0, childOn ? rc.invSpan : 0, childOn ? zoomGL.blendWeight() : 0);
          if (su.uChildDyeRes != null) gl.uniform1f(su.uChildDyeRes, childOn ? zoomGL.dyeRes : 0);
        }
        gl.bindVertexArray(ctx.emptyVao);
        if (warm) {
          gl.enable(gl.SCISSOR_TEST);
          try { gl.scissor(0, 0, 1, 1); gl.drawArrays(gl.TRIANGLES, 0, 3); }
          finally { gl.disable(gl.SCISSOR_TEST); }
        } else {
          gl.drawArrays(gl.TRIANGLES, 0, 3);
          ctx.lastFlowTaps = { n1: cTaps, n2: 0, total: cTaps, effective: cTaps, passes: 1, jitter: !cNoJit, tentTravel: chartTravelPx };
        }
        shutChartP.drawn = true;
      }
      if (!expose) {
        ctx.lastFlowTaps = shut ? { n1: nTaps, n2: 0, total: nTaps, effective: nTaps, passes: 1, jitter: true, ...(chartTravelPx > 0 ? { tentTravel: chartTravelPx } : null) } : null;
        bindDisplayE(nTaps, fbOpenE, turnVal, false);
      }
    }
  } finally {
    if (didMipE) setMipFilter(gl, shownDyeObjE, false);
  }
  const zoomGL = ctx.zoomGL;
  const eChildBlendRaw = (zoomChildOn && zoomGL && zoomGL.isActive()) ? zoomGL.blendWeight() : 0;
  const eChildActive = !!(zoomChildOn && zoomGL && zoomGL.isActive() && isChildActiveNow(prevRenderInfo.childActive, eChildBlendRaw));
  const fidelityGridE = eChildActive
    ? computeViewportPptGrid(currentDomain, chart, {
        ...pptGridOptsE,
        euclidChild: { active: true, ...zoomGL.rect(), dyeRes: zoomGL.dyeRes, blendWeight: zoomGL.blendWeight() },
      })
    : parentGridE;
  setFidelityOut(out, fidelityGridE, parentGridE, eChildActive, eChildActive ? zoomGL.rect().span : 0);
}

function syncHyperbolicChild(ctx, frame, M, lowTierH) {
  const { W, H, chart, uhpAngle, zoom, G, curDpr, tierR, zooming, shut } = frame;
  const { isPhone, isTouch, pendingTransitions } = ctx;
  const currentDomain = ctx.currentDomain;
  const renderCount = ctx.renderCount;
  const activeMovingTouch = ctx.activeMovingTouch;
  const DYE_RES = ctx.DYE_RES;
  const simTime = ctx.simTime;
  const maxDH = Math.max(ctx.domHx, ctx.domHy);

  const activePlayOrPaintH = !!(frame.playing || frame.painting);
  let hypPlan = computeHypChildPlan(chart, { W, H, uhpAngle, zoom, G });
  if (G.chartId === 1) {
    const vBot = Math.max(0.04, (G.y0 - H) / Math.max(10, G.S));
    const vTop = Math.max(vBot + 0.25, (G.y0 - 4) / Math.max(10, G.S));
    const deskUhp1x = !isPhone && !isTouch && zoom <= 1.25;
    const vCenter = Math.max(1.0, Math.sqrt(vBot * vTop), (deskUhp1x ? 1.0 : (!isPhone && zoom <= 1.25 ? 0.76 : 0.72)) * vTop);
    const C = hypMul(hypRot(-G.uhpAngle), hypTy(Math.log(vCenter)));
    const Cinv = hypInv(C);
    const extraMid = !isPhone && zoom <= 1.25;
    const xLeft = Math.min(8, 0.02 * W);
    const xRight = Math.max(W - 8, 0.98 * W);
    uhpProbesBase[0][0] = 0.5 * W; uhpProbesBase[0][1] = 4;
    uhpProbesBase[1][0] = xLeft;   uhpProbesBase[1][1] = 4;
    uhpProbesBase[2][0] = xRight;  uhpProbesBase[2][1] = 4;
    uhpProbesBase[3][0] = xLeft;   uhpProbesBase[3][1] = 0.35 * H;
    uhpProbesBase[4][0] = xRight;  uhpProbesBase[4][1] = 0.35 * H;
    let probeCount = 5;
    if (extraMid) {
      uhpProbesBase[5][0] = xLeft;  uhpProbesBase[5][1] = 0.50 * H;
      uhpProbesBase[6][0] = xRight; uhpProbesBase[6][1] = 0.50 * H;
      probeCount = 7;
    }
    uhpProbesBase[probeCount][0] = 0.5 * W;
    uhpProbesBase[probeCount][1] = Math.min(H - 6, G.y0 - 6);
    probeCount++;
    let maxCoord = 0.22;
    for (let i = 0; i < probeCount; i++) {
      const px = uhpProbesBase[i][0];
      const py = uhpProbesBase[i][1];
      const unp = unprojectHyp(G, px, py);
      if (!unp) continue;
      const vPt = (G.y0 - py) / Math.max(10, G.S);
      if (vPt < 0.25 * vCenter) continue;
      const qL = applyMat3H(Cinv, unp.p);
      qL[2] = Math.hypot(1, qL[0], qL[1]);
      const zL = hypToDisc(qL);
      const m = Math.max(Math.abs(zL[0]), Math.abs(zL[1]));
      if (m > maxCoord) maxCoord = m;
    }
    const wantHalfR = Math.max(0.015, Math.min(0.92, maxCoord * 1.08));
    hypPlan = { C, Cinv, wantHalfR, vCenter, discPxScale: 2 * G.S * vCenter };
  }
  const wantHalfR = hypPlan.wantHalfR;
  const parentGridH = computeViewportPptGrid(currentDomain, chart, {
    W,
    H,
    zoom,
    uhpAngle,
    dpr: curDpr,
    dyeRes: DYE_RES,
    M,
    maxFoldSteps: ctx.MAX_FOLD_STEPS,
  });
  const parentPhysPptH = parentGridH.worstPpt;
  const hypFlagOn = !!flag('fluid.hypZoom') && !(currentDomain && currentDomain.colorSym);
  const existingHypZoom = ctx.hypZoomGL;
  const hypWasActive = !!(existingHypZoom && existingHypZoom.isActive());
  const isUhpH = chart === 'uhp';
  const isDyeOnlyH = !!(frame.args && frame.args.dyeOnly);
  const cuspCount = ctx.cuspGL ? ctx.cuspGL.count() : 0;
  const wallCountH = currentDomain && Array.isArray(currentDomain.walls) ? currentDomain.walls.length : 0;
  const highCuspTabletUhp = isTouch && !isPhone && isUhpH && cuspCount >= 1 && zoom <= 1.1;
  const deferDyeOnlyDiscH = isDyeOnlyH && chart !== 'uhp' && zoom <= 1.25;
  const highWall1xH = wallCountH >= 12 && !isUhpH && !isDyeOnlyH && zoom <= 1.38 && DYE_RES >= 1024;
  const phoneKleinTier2 = isPhone && tierR >= 2 && chart === 'klein' && zoom <= 1.25;
  // On a native desktop disc a 512² parent can already be soft at 1.65 px/texel
  // (3333 in a wide laptop frame). Keep the extra headroom on costlier paths.
  const refineDisc = chart === 'disc' && !isDyeOnlyH && DYE_RES === 512 && wallCountH < 12
    && frame.gpuClassNow === 'desktop_high' && tierR === 0;
  const enterPptH = phoneKleinTier2 ? 4.0 : deferDyeOnlyDiscH ? 3.5 : highWall1xH ? 4.50
    : highCuspTabletUhp ? 1.95 : isPhone ? (zoom <= 1.2 ? 2.75 : 2.50) : isTouch ? 2.05 : refineDisc ? 1.65 : 2.15;
  const stayPptH = phoneKleinTier2 ? 3.5 : (deferDyeOnlyDiscH ? 3.0 : (highWall1xH ? 3.60 : (highCuspTabletUhp ? 1.65 : (enterPptH - 0.30))));
  const deferSwipeEnterH = !hypWasActive && shut && !activePlayOrPaintH && zoom <= 1.25;
  const hypCuspMinPpt = highCuspTabletUhp ? 1.95 : CHILD_PPT_THRESHOLD;
  const hypCuspStayPpt = highCuspTabletUhp ? 1.65 : 1.22;
  const syncEnterPptH = isUhpH ? Math.min(enterPptH, hypCuspMinPpt) : enterPptH;
  const syncExitPptH = isUhpH ? Math.min(stayPptH, hypCuspStayPpt) : stayPptH;
  const wantHypEnter = !lowTierH && hypFlagOn && !deferSwipeEnterH && (zoom > 1.38 || (isUhpH && parentGridH.worstPpt > hypCuspMinPpt) || parentGridH.worstPpt > enterPptH);
  const wantHypStay = !lowTierH && hypFlagOn && (zoom > 1.18 || (isUhpH && parentGridH.worstPpt > hypCuspStayPpt) || parentGridH.worstPpt > stayPptH);
  let hypChildOn = false;
  const hStep = stepChildLifecycle(
    ctx, 'lastViewH', existingHypZoom, ctx.ensureHypZoomGL,
    wantHypEnter || (hypFlagOn && !lowTierH && hypWasActive && wantHypStay), hypFlagOn,
    lowTierH, tierR, activePlayOrPaintH, shut, zooming, activeMovingTouch || !!frame.movingTouch,
  );
  if (hStep === 'deferred') {
    const hzgCur = ctx.hypZoomGL;
    hypChildOn = !!(hzgCur && hzgCur.isActive());
  } else if (hStep) {
    const isFade = hStep === 'fade';
    const zH = isFade ? 1.0 : zoom, pPptH = isFade ? 0 : parentPhysPptH;
    hypChildOn = applyChildStep(
      ctx, 'lastViewH', existingHypZoom, hStep, currentDomain,
      { M, C: hypPlan.C, Cinv: hypPlan.Cinv, wantHalfR, zoom: zH, parentPhysPpt: pPptH, enterPpt: syncEnterPptH, exitPpt: syncExitPptH, isUhp: isUhpH },
      { M, C: hypPlan.C, Cinv: hypPlan.Cinv, wantHalfR, zoom: zH, parentPpt: pPptH, enterPpt: syncEnterPptH, exitPpt: syncExitPptH, isUhp: isUhpH, parentVelTex: ctx.velFbo.read, parentDyeTex: ctx.shownDye(), parentDyeRes: DYE_RES, simTime, dt: ctx.lastStepDt, ...(isFade ? null : { dyeOnly: ctx.dyeOnly }) },
      shut, activePlayOrPaintH, activeMovingTouch,
    );
  }

  hypSyncScratch.hypPlan = hypPlan;
  hypSyncScratch.parentGridH = parentGridH;
  hypSyncScratch.hypChildOn = hypChildOn;
  return hypSyncScratch;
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
  cand[5] = G.chartId; cand[6] = G.y0; cand[7] = G.S; cand[8] = G.cosA; cand[9] = G.sinA;
  cand[10] = cx; cand[11] = cy; cand[12] = Rpx;
  for (let i = 0; i < 9; i++) cand[13 + i] = M[i];
  let sameKey = !shut;
  for (let i = 0; sameKey && i < 22; i++) sameKey = staticUvKey[i] === cand[i];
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

  if (!shut && canCacheUv && (uvCache.streak >= 1 || uvCache.bakedDomainSeq !== domainSeq) && !uvCache.valid && (!isUhp || meshYMax > 0)) {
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

function bindCommonDisplayHUniforms(ctx, frame, u, shownDyeFbo, meshMode, meshR, meshYMax, outW, outH, dprScale, filterVal, useMip, hasCusps, showCusps, hypChildOn, nTaps, mAlphaR, activePlay) {
  const gl = ctx.gl;
  bindHypScreenUniforms(ctx, frame, u, meshMode, meshR, meshYMax, outW, outH, dprScale);
  gl.uniform1i(u.uDye, shownDyeFbo.attach(0));
  gl.uniform1f(u.uDark, frame.dark ? 1.0 : 0.0);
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
  mAlphaR, activePlay, opaqueRim, dstLinear, prevM, flowX
) {
  const gl = ctx.gl, u = dispH.u;
  gl.useProgram(dispH.prog);
  bindCommonDisplayHUniforms(ctx, frame, u, ctx.shownDye(), meshMode, meshR, meshYMax, outW, outH, outW / Math.max(1, frame.wPx), frame.shutFilter, useMip, hasCusps, showCusps, hypChildOn, nTaps, mAlphaR, activePlay);
  gl.uniformMatrix3fv(u.uPicToDom, false, toColMajor3(M, ctx.mat3Scratch));
  gl.uniform1i(u.uTaps, nTaps);
  gl.uniform1f(u.uOpen, shutOpen);
  gl.uniform1f(u.uTurn, turnVal);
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

/**
 * The first pass's moments that leave no row of copies behind a step of `px` css pixels: n of them, filled by the second
 * pass's n + 1, stand within 1.4 px of one another. A touch screen had 12 moments on a phone and 30 on a tablet however
 * fast the hand went, and under a drag of 108 px a frame on his iPad the meter said "severe" (Sat 12 Dec 2026, 08:27;
 * "the meter flags ghosting, well, this should be fixed", Fri 11 Dec, 17:57). Each is one look at a picture that is
 * drawn already.
 */
export const evenPass1 = (px, isPhone = false) => Math.min(isPhone ? 8 : 10, Math.ceil(Math.sqrt(Math.max(0, px) / 1.4)));

export function renderHyperbolicShutterComposite(
  ctx, frame, M, wallCount, meshMode, meshR, meshYMax, drawVerts,
  mainOutFbo, hasCusps, showCusps, hypChildOn, useMip = false
) {
  const {
    W, H, wPx, hPx, cx, cy, Rpx, curDpr, G, before, tierR,
    useFastShutter, tapCap, shut, nTaps, shutOpen, turnVal, baseShutScale, mAlphaR,
  } = frame;
  const gl = ctx.gl;
  const isPhone = ctx.isPhone;
  const stepOpen = frameShutStep(frame);

  // On touch the two short passes can run out of samples. Measure the exposed step itself:
  // half the chord of a double turn understates its travel, even going to zero at a half turn.
  const tabletUhpFlow = !isPhone && (ctx.isTouch || frame.gpuClassNow === 'tablet_high') && G.chartId === 1;
  const shortPasses = isPhone || frame.fastTouchShut || tabletUhpFlow;
  const travelTime = shortPasses ? stepOpen : shutOpen;
  let flowX = null;
  let flowTravelPx = 0;
  if (shut && useFastShutter && before && before.M && M) {
    const Sstep = invO21Mul(M, before.M, invO21Scratch);
    flowX = genLog(so21StepToPSU(Sstep), 1.0);
    flowTravelPx = G.chartId === 1
      ? uhpFlowTravelPx(G, W, H, flowX, travelTime)
      : (G.chartId === 2 ? 2.0 : 1.0) * psuMaxTravel(flowX, travelTime) * Rpx;
  }
  const lowBlur = isPhone || tapCap <= 4 || tierR >= 1 || ctx.gpuHot || (ctx.isTouch && !isPhone && G.chartId === 1 && wPx * hPx > 2.2e6) || ctx.readKnob('fluid.displayFilter') === 'bilinear' || ctx.readKnob('fluid.stepRate') === 2;
  // Allocate shutter FBOs at full device baseline (baseShutScale) once at rest and scale the active
  // viewport + uSrcScale during movingTouch (0.75x on tablet, 0.67x on phone) for zero FBO reallocation
  // and smooth restoration at rest without any pixel-intensity discontinuity.
  const baseW = Math.max(64, Math.round(wPx * baseShutScale));
  const baseH = Math.max(64, Math.round(hPx * baseShutScale));
  if (frame.leastShutScale < 1 && flowX) {
    ctx.curShutScale = movingScale(flowTravelPx * (stepOpen / Math.max(1e-6, shutOpen)) * curDpr, frame.leastShutScale);
  }
  const curShutScale = ctx.curShutScale;
  const shutW = Math.max(64, Math.min(baseW, Math.round(wPx * curShutScale)));
  const shutH = Math.max(64, Math.min(baseH, Math.round(hPx * curShutScale)));
  const canFlowBlur = !!(
    shut && useFastShutter && flowX && flowTravelPx * shutOpen >= 0.35 * travelTime
    && ctx.ensureFlowFluidHP() && ctx.ensureShutFbos(baseW, baseH)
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
      1.0, shutTmpSrgb ? 1.0 : 0.0, null, null
    );

    // 2. Follow the exact Lie-group flow (PSU(1,1) Disc/Klein, PSL(2,R) UHP): the even average of the
    //    sharp frame along the step, from where the picture stood a frame ago to where it stands now (tentT, in
    //    steps: 1 is the whole way back to `before`).
    const tentT = stepOpen;
    const tentTravel = flowTravelPx * (tentT / Math.max(1e-6, travelTime));
    let minPass1;
    let maxPass1;
    let n1Raw;
    if (ctx.isPhone) {
      minPass1 = 2; maxPass1 = 3;
      n1Raw = 1.5 + 1.0 * Math.sqrt(Math.max(0, tentTravel));
    } else if (frame.fastTouchShut) {
      minPass1 = 3; maxPass1 = 5;
      n1Raw = 1.5 + 1.05 * Math.sqrt(Math.max(0, tentTravel));
    } else if (tabletUhpFlow) {
      minPass1 = 3; maxPass1 = lowBlur ? 6 : 8;
      n1Raw = 1.5 + 1.05 * Math.sqrt(Math.max(0, tentTravel));
    } else {
      minPass1 = 5; maxPass1 = lowBlur ? 13 : 20;
      n1Raw = 4 + (lowBlur ? 1.18 : 2.10) * Math.sqrt(Math.max(0, tentTravel));
    }
    const n1 = Math.min(FLOW_MAX_TAPS - 1, Math.max(minPass1, Math.min(maxPass1, Math.round(n1Raw)), evenPass1(tentTravel, isPhone)));
    const n2 = Math.min(FLOW_MAX_TAPS, n1 + 1);
    // If the samples would be over a CSS pixel apart, split each interval again, to a bounded
    // cost. A 175 px iPad spin now gets 6 * 5 * 6 = 180 moments for 17 reads instead of 30 for 11.
    const n0 = shortPasses ? Math.max(1, Math.min(10, Math.ceil(tentTravel / (n1 * n2)))) : 1;
    const passes = n0 > 1 ? 3 : 2;
    ctx.lastFlowTaps = { n0, n1, n2, total: (n0 > 1 ? n0 : 0) + n1 + n2, effective: n0 * n1 * n2, passes, jitter: false, tentTravel };
    const fp = ctx.flowFluidHP, fu = fp.u, isUhpF = G.chartId === 1, flowTapsBuf = ctx.flowTapsBuf;
    gl.useProgram(fp.prog);
    gl.uniform1i(fu.uChart, G.chartId);
    gl.uniform4f(fu.uRect, cx, H - cy, Rpx, 0);
    gl.uniform4f(fu.uUhp, H - G.y0, G.S, G.cosA, G.sinA);
    gl.uniform2f(fu.uCssSize, W, H);
    if (fu.uSrcScale != null) gl.uniform2f(fu.uSrcScale, shutW / baseW, shutH / baseH);
    gl.uniform1f(fu.uDpr, curDpr);
    gl.uniform1f(fu.uSrcFlipY, 0.0);

    const runFlowPass = (outFbo, w, h, srcFbo, srcLin, dstLin, rim, tapsCount, tau0, tau1) => {
      gl.bindFramebuffer(gl.FRAMEBUFFER, outFbo);
      if (outFbo === mainOutFbo) ctx.syncViewport(w, h);
      gl.uniform2f(fu.uDstInv, 1 / w, 1 / h);
      gl.uniform1i(fu.uSrc, srcFbo.attach(0));
      gl.uniform1f(fu.uSrcLinear, srcLin);
      gl.uniform1f(fu.uDstLinear, dstLin);
      gl.uniform1f(fu.uApplyRim, rim);
      gl.uniform1i(fu.uTaps, tapsCount);
      fillFlowTapMatsH(flowTapsBuf, flowX, tau0, tau1, tapsCount, isUhpF, G.cosA, G.sinA);
      gl.uniform4fv(fu.uTapsMat, flowTapsBuf);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    const srgbF = shutTmpSrgb ? 1.0 : 0.0;
    // Only the last pass spans the step. Each earlier pass fills one interval of the next,
    // centred on its midpoint. The n0 * n1 * n2 moments then cover [0, tentT] evenly, none
    // ahead of this pose or beyond the previous one. Reuse the same two offscreen textures.
    const span1 = tentT / n2;
    let src = shutSharpFbo, dst = shutTmpFbo;
    if (n0 > 1) {
      const span0 = span1 / n1;
      runFlowPass(dst.fbo, shutW, shutH, src, srgbF, srgbF, 0.0, n0, -0.5 * span0, 0.5 * span0);
      src = shutTmpFbo;
      dst = shutSharpFbo;
    }
    runFlowPass(dst.fbo, shutW, shutH, src, srgbF, srgbF, 0.0, n1, -0.5 * span1, 0.5 * span1);
    runFlowPass(mainOutFbo, wPx, hPx, dst, srgbF, 0.0, 1.0, n2, 0, tentT);
    if (ctx.perfHooks && typeof ctx.perfHooks.addCount === 'function') ctx.perfHooks.addCount('fboPasses', passes);
  } else {
    ctx.lastFlowTaps = shut ? { n1: nTaps, n2: 0, total: nTaps, effective: nTaps, passes: 1, jitter: true } : null;
    // (the one-pass shutter, where the flow passes cannot run: the same step and no longer, `stepOpen` of the way
    //  back to `before`. It was `shutOpen`, twice the step, the second half beyond where the picture had stood.)
    drawDisplayHPass(
      ctx, frame, useFastShutter ? ctx.displayHFastP : ctx.ensureDisplayHP(),
      M, wallCount, meshMode, meshR, meshYMax, drawVerts,
      hasCusps, showCusps, hypChildOn, useMip, wPx, hPx, nTaps, stepOpen, turnVal, mAlphaR, !!frame.playing,
      0.0, 0.0, shut ? before.M : null, flowX
    );
  }
}

export function renderHyperbolicBranch(ctx, frame, out) {
  const {
    W, H, wPx, hPx, cx, cy, Rpx, curDpr, chart, uhpAngle, zoom, G,
    picToDom, dark, useBilinear, shut,
  } = frame;
  const gl = ctx.gl;
  const currentDomain = ctx.currentDomain;
  const cuspGL = ctx.cuspGL;
  const hasCusps = !!(cuspGL && cuspGL.count() > 0);
  const DYE_RES = ctx.DYE_RES;

  const M = (picToDom && picToDom.M) || IDENTITY_MAT3;
  const wallCount = Math.min(MAX_FLUID_WALLS, currentDomain.walls ? currentDomain.walls.length : 0);
  const lowTierH = ctx.readKnob('fluid.stepRate') === 2 || (flag('perf.governor') !== true && useBilinear === 1);
  const { hypPlan, parentGridH, hypChildOn } = syncHyperbolicChild(ctx, frame, M, lowTierH);

  const isUhp = G.chartId === 1;
  const meshMode = isUhp ? 2 : 1;
  const meshR = isUhp ? 0 : (Rpx + 3.0 / curDpr) / COS_PI_12;
  const meshYMax = isUhp ? Math.max(0, Math.min(H, G.y0 + 3.0 / curDpr)) : H;
  const drawVerts = isUhp ? 6 : 30;

  const { showCusps, needCuspUv, canCacheUv } = maybeBakeStaticDisplayUv(
    ctx, frame, M, wallCount, meshMode, meshR, meshYMax, drawVerts, isUhp, hasCusps,
  );
  beginTwoDBloomScene(ctx, frame, out, true);
  const mainOutFbo = out.bloomActive ? out.bloomPassRef.sceneFbo().fbo : null;

  const uvCache = ctx.uvCache;
  if (!isUhp || meshYMax > 0) {
    const shownDyeFbo = ctx.shownDye();
    // The fine window covers the magnified region only. The disc rim and
    // half-plane horizon still need the parent pyramid, especially when
    // the shutter's active resolution falls during a fast touch.
    const canMip = !!(gl.LINEAR_MIPMAP_LINEAR && typeof gl.generateMipmap === 'function');
    const didMip = canMip && setMipFilter(gl, shownDyeFbo, true);
    const cuspMip = didMip && showCusps;
    try {
      if (cuspMip) ctx.cuspGL.displayMip(setMipFilter, true);
      if (!shut && canCacheUv && uvCache.valid && uvCache.fbo && uvCache.fbo.isCusp === needCuspUv) {
        const displayCachedHP = ctx.displayCachedHP;
        gl.useProgram(displayCachedHP.prog);
        bindCommonDisplayHUniforms(ctx, frame, displayCachedHP.u, shownDyeFbo, meshMode, meshR, meshYMax, wPx, hPx, 1, useBilinear, didMip, hasCusps && needCuspUv, needCuspUv, hypChildOn, 0, 0, false);
        gl.uniform1i(displayCachedHP.u.uDisplayUv, uvCache.fbo.attach(5));
        gl.bindVertexArray(ctx.emptyVao);
        gl.drawArrays(gl.TRIANGLES, 0, drawVerts);
      } else {
        renderHyperbolicShutterComposite(
          ctx, frame, M, wallCount, meshMode, meshR, meshYMax, drawVerts,
          mainOutFbo, hasCusps, showCusps, hypChildOn, didMip,
        );
      }
    } finally {
      if (cuspMip) ctx.cuspGL.displayMip(setMipFilter, false);
      if (didMip) setMipFilter(gl, shownDyeFbo, false);
    }
  }

  const hypZoomGL = ctx.hypZoomGL;
  const hChildBlendRaw = (hypChildOn && hypZoomGL && hypZoomGL.isActive())
    ? (Number.isFinite(ctx.lastHypEffBlend) ? ctx.lastHypEffBlend : hypZoomGL.blendWeight())
    : 0;
  const hChildActive = !!(hypChildOn && hypZoomGL && hypZoomGL.isActive() && isChildActiveNow(ctx.prevRenderInfo.childActive, hChildBlendRaw));
  const fidelityGridH = hChildActive
    ? computeViewportPptGrid(currentDomain, chart, {
        W, H, zoom, uhpAngle, dpr: curDpr, dyeRes: DYE_RES, M, maxFoldSteps: ctx.MAX_FOLD_STEPS,
        hypChild: {
          active: true, halfR: hypZoomGL.halfR(), dyeRes: hypZoomGL.dyeRes, blendWeight: hChildBlendRaw,
          invC: typeof hypZoomGL.childInvC === 'function' ? hypZoomGL.childInvC() : hypPlan.Cinv,
        },
      })
    : parentGridH;
  setFidelityOut(out, fidelityGridH, parentGridH, hChildActive, hChildActive ? 2 * hypZoomGL.halfR() : 0);
}

export function finishTwoDRender(ctx, frame, out) {
  const { wPx, hPx, dark, useBilinear, kindNow, zooming, resized2D, shut, bloomLevels, mAlphaR, tierR, gpuClassNow } = frame;
  const gl = ctx.gl;

  if (out.bloomActive && out.bloomPassRef) {
    out.bloomPassRef.endAndComposite({ dark, wPx, hPx, levels: bloomLevels, motionAlpha: mAlphaR, paintShine: ctx.paintShine, fast: isFastBloom(ctx, frame, out.fidelityChildActive) });
    ctx.setVp(0, 0);
    ctx.lastSceneTex = out.bloomPassRef.sceneTex();
  }
  if (!resized2D && !zooming && !shut && !ctx.activeMovingTouch) {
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
  } else if (ctx.renderCount >= 3 && typeof ctx.stageOnePending === 'function') {
    ctx.stageOnePending();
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
    out.fidelityParentWorstPpt
  );

  gl.bindVertexArray(null);
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, null);
  ctx.setLastWritten(null, false);
  return true;
}
