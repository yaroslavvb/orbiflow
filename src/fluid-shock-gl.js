// fluid-shock-gl.js — Velocity-guided coherence-enhancing shock filter for magnified fluid views.
// Runs in RGBA16F right before bloomPass across Hyperbolic (H), Euclidean (E), and Spherical (S)
// charts when the rendered view has magnified texels (ppt > 1.65) and low motion blur.

import { defineFlag, flag } from './flags.js';
import {
  QUAD_VS,
  stageProgramSpec,
  finalizeStagedProgram,
  cleanupStagedPrograms,
  createFbo,
  deleteFbo,
  createLruPool,
} from './gl-utils.js';
import {
  GLSL_HDR,
  RIEMANN_GLSL,
  WALL_UBO_GLSL,
  HYP_MINKOWSKI_GLSL,
  setPassStateGl,
  worstWallGLSL,
} from './fluid-shaders-common.js';
import { SCREEN_TO_QPIC_GLSL } from './fluid-shaders-display.js';
import { RADIAL_GLSL, bindRadialUniform } from './radial-chart.js';
import { DEEP_H_UNIFORMS_GLSL, DEEP_H_FUNCS_GLSL, bindDeepUniforms } from './hyp-deep-zoom.js';
import {
  PEIRCE_GLSL,
  PEIRCE_LUT_GLSL,
  SPHERE_PEIRCE_PROJ_GLSL,
  sphereChartScreenGLSL,
} from './fluid-sphere-shaders.js';
import { deviceView } from './device-profile.js';

defineFlag('fluid.shockFilter', true, {
  desc: 'Velocity-guided coherence-enhancing shock filter for magnified fluid views',
});

const ss = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * Pure per-frame plan for whether and how strongly the shock filter runs.
 * Requires `paused === true` and `ppt > 2.0`, guaranteeing zero live program compiles or FBO
 * passes while playing, panning, or zooming live views. Ramps smoothly across ppt in [2.0, 5.0],
 * scales stride/tensor reach with `ppt` up to z=32+, and keeps paused scroll/pan active (with
 * bounded iterations) whenever motion blur shutter is not heavy.
 */
export function computeShockPlan({
  ppt = 1,
  paused = false,
  overlay = false,
  shut = false,
  shutOpen = 0,
  motionAlpha = 0,
  tier = 0,
  isPhone = false,
  flagOn = true,
  zooming = false,
  movingTouch = false,
  seeding = false,
} = {}) {
  const inactive = { active: false, strength: 0, iters: 0, maxRadius: 1, tensorScale: 1 };
  if (!paused || seeding || !flagOn || overlay || tier >= 2 || !Number.isFinite(ppt) || ppt <= 2.0) return inactive;

  const pptWeight = ss(2.0, 5.0, ppt);
  const shutWeight = shut
    ? (1 - ss(0.05, 0.30, Number.isFinite(shutOpen) && shutOpen > 0 ? shutOpen : 1))
    : 1;
  const mAlpha = Number.isFinite(motionAlpha) ? Math.max(0, motionAlpha) : 0;
  // Keep shock active during gentle/settling paused scroll so sharpness and intensity do not drop out
  // as soon as motionAlpha rises above 0.10; gently taper at high motionAlpha while capping iters.
  const motionWeight = 1 - 0.25 * ss(0.20, 0.90, mAlpha);

  const strength = pptWeight * shutWeight * motionWeight;
  if (!(strength > 0.01)) return inactive;

  const maxIters = isPhone ? 5 : 8;
  let iters = Math.max(3, Math.round(maxIters * (0.45 + 0.55 * strength)));
  if (zooming || movingTouch || mAlpha > 0.15) iters = Math.min(iters, maxIters <= 5 ? 3 : 4);
  const maxRadius = Math.max(1.5, Math.min(isPhone ? 7.5 : 14.0, 0.62 * ppt));
  const tensorScale = Math.max(1.5, Math.min(isPhone ? 14.0 : 26.0, 1.15 * ppt));
  return { active: true, strength, iters, maxRadius, tensorScale };
}

const SHOCK_VEL_H_FS = GLSL_HDR + WALL_UBO_GLSL + `
uniform sampler2D uVelocity;
uniform int uChart;
uniform vec4 uUhp;
uniform vec2 uCenter;
uniform float uRpx;
uniform vec2 uSize;
uniform vec2 uInvPxScale;
uniform mat3 uPicToDom;
uniform float uUhpPeriod;
uniform int uWallCount;
uniform int uMaxFoldSteps;
uniform float uInradiusCosh;
uniform vec2 uDomCenter;
uniform vec2 uDomHalf;
out vec4 o;
` + HYP_MINKOWSKI_GLSL + DEEP_H_UNIFORMS_GLSL + DEEP_H_FUNCS_GLSL + RADIAL_GLSL + SCREEN_TO_QPIC_GLSL + worstWallGLSL('worstWallShock', 'wallCount') + `
void main() {
  vec2 pos = vec2(gl_FragCoord.x * uInvPxScale.x, uSize.y - gl_FragCoord.y * uInvPxScale.y);
  if (uUhpPeriod > 0.0) pos.x -= uUhpPeriod * round((pos.x - uCenter.x) / uUhpPeriod);
  float bandRim = abs(uSize.y > uSize.x ? (pos.x - uCenter.x) : (pos.y - uCenter.y)) - 1.57079632679 * uUhp.y;
  float distRim = uDeepAxis.z > 0.5 ? deepDistRimAt(pos, uSize) : (uChart == 1 ? (pos.y - uUhp.x) : uChart == 4 ? bandRim : (length(pos - uCenter) - uRpx));
  if (distRim >= 0.0) { o = vec4(0.0); return; }

  vec3 qC = screenToQPic(pos, uChart, uUhp, uCenter, uRpx);
  vec3 qX = 0.5 * (screenToQPic(pos + vec2(0.5, 0.0), uChart, uUhp, uCenter, uRpx)
                 - screenToQPic(pos - vec2(0.5, 0.0), uChart, uUhp, uCenter, uRpx));
  vec3 qY = 0.5 * (screenToQPic(pos + vec2(0.0, -0.5), uChart, uUhp, uCenter, uRpx)
                 - screenToQPic(pos + vec2(0.0,  0.5), uChart, uUhp, uCenter, uRpx));

  vec3 q = uPicToDom * qC;
  q.z = sqrt(1.0 + dot(q.xy, q.xy));
  mat3 Mfold = mat3(1.0);
  for (int step = 0; step < 48; step++) {
    if (step >= uMaxFoldSteps || q.z <= uInradiusCosh) break;
    int best = worstWallShock(q, uWallCount);
    if (best < 0) break;
    mat3 Ginv = mat3(uWallInv0[best].xyz, uWallInv1[best].xyz, uWallInv2[best].xyz);
    q = Ginv * q;
    q.z = sqrt(1.0 + dot(q.xy, q.xy));
    Mfold = Ginv * Mfold;
  }
  mat3 Mtot = Mfold * uPicToDom;
  vec2 zDom = toDisc(q);
  vec2 uvDom = zToUv(zDom, uDomCenter, uDomHalf);
  vec2 vDom = texture(uVelocity, uvDom).xy;
  float spd = length(vDom);
  if (!(spd > 1e-4)) { o = vec4(0.0); return; }

  vec3 wDom = (vDom.x * e1Vec(zDom) + vDom.y * e2Vec(zDom)) / spd;
  vec3 tmp = transpose(Mtot) * vec3(wDom.xy, -wDom.z);
  vec3 wPic = vec3(tmp.xy, -tmp.z);

  float g00 = mdot(qX, qX), g01 = mdot(qX, qY), g11 = mdot(qY, qY);
  float b0 = mdot(qX, wPic), b1 = mdot(qY, wPic);
  float det = g00 * g11 - g01 * g01;
  if (abs(det) <= 1e-12) { o = vec4(0.0); return; }
  vec2 vScr = vec2(g11 * b0 - g01 * b1, -g01 * b0 + g00 * b1) / det;
  float sl = length(vScr);
  if (!(sl > 1e-8)) { o = vec4(0.0); return; }
  o = vec4(vScr / sl, smoothstep(0.02, 0.25, spd), 1.0);
}`;

const SHOCK_VEL_E_FS = GLSL_HDR + `
uniform sampler2D uVelocity;
uniform vec2 uCenter;
uniform vec2 uSize;
uniform vec2 uInvPxScale;
uniform float uScaleE;
uniform vec4 uVi0;
uniform vec4 uVi1;
uniform vec4 uInv;
uniform int uFrieze;
uniform float uStripHalf;
uniform float uRpx;
uniform int uEuclidChart;
uniform vec4 uEuclidParam;
uniform mat3 uRiemannT;
out vec4 o;
` + RIEMANN_GLSL + `
vec2 xmOf(vec4 r0, vec4 r1, vec2 wp) {
  return vec2(r0.x * wp.x + r0.y * wp.y + r0.z, r1.x * wp.x + r1.y * wp.y + r1.z);
}
bool wpAtE(vec2 pos, out vec2 wpOut) {
  if (uEuclidChart == 0) {
    wpOut = (pos - uCenter) / vec2(uScaleE, -uScaleE);
    return true;
  }
  if (uEuclidChart == 1 || uEuclidChart == 2) {
    if (length(pos - uCenter) >= uRpx) { wpOut = vec2(0.0); return false; }
    vec2 u = vec2((pos.x - uCenter.x) / uRpx, -(pos.y - uCenter.y) / uRpx);
    float r2 = dot(u, u);
    if (uEuclidChart == 1) {
      if (r2 > 0.9994) { u *= inversesqrt(r2) * sqrt(0.9994); r2 = 0.9994; }
      wpOut = uEuclidParam.x * u * inversesqrt(max(6e-4, 1.0 - r2));
    } else {
      if (r2 >= 1.0) { u *= inversesqrt(r2) * 0.9999; r2 = dot(u, u); }
      vec3 qR = uRiemannT * vec3(u, sqrt(max(0.0, 1.0 - r2)));
      float denom = riemannDenom(qR);
      wpOut = uEuclidParam.x * riemannPlane(qR, denom);
    }
    return true;
  }
  vec2 d = vec2(pos.x - uCenter.x, -(pos.y - uCenter.y));
  float r = length(d);
  if (r < 2.0) { wpOut = vec2(0.0); return false; }
  wpOut = vec2(uEuclidParam.x * atan(d.x, d.y), uEuclidParam.x * log(r / uEuclidParam.y));
  return true;
}
void main() {
  vec2 pos = vec2(gl_FragCoord.x * uInvPxScale.x, uSize.y - gl_FragCoord.y * uInvPxScale.y);
  vec2 wpC;
  if (!wpAtE(pos, wpC)) { o = vec4(0.0); return; }
  vec2 xmC = xmOf(uVi0, uVi1, wpC);
  if (uFrieze != 0 && abs(xmC.y) >= uStripHalf) { o = vec4(0.0); return; }

  vec2 uv = vec2(uInv.x * xmC.x + uInv.y * xmC.y, uInv.z * xmC.x + uInv.w * xmC.y + (uFrieze != 0 ? 0.5 : 0.0));
  uv = uFrieze != 0 ? vec2(fract(uv.x), clamp(uv.y, 0.001, 0.999)) : fract(uv);
  vec2 vWorld = texture(uVelocity, uv).xy;
  float spd = length(vWorld);
  if (!(spd > 1e-4)) { o = vec4(0.0); return; }

  vec2 wpXp, wpXm, wpYp, wpYm;
  bool okX = wpAtE(pos + vec2(0.5, 0.0), wpXp) && wpAtE(pos - vec2(0.5, 0.0), wpXm);
  bool okY = wpAtE(pos + vec2(0.0, -0.5), wpYp) && wpAtE(pos + vec2(0.0, 0.5), wpYm);
  if (!okX || !okY) { o = vec4(0.0); return; }
  vec2 dWpX = wpXp - wpXm;
  vec2 dWpY = wpYp - wpYm;
  if (uEuclidChart == 3) {
    float per = 6.283185307179586 * uEuclidParam.x;
    if (per > 1e-4) {
      dWpX.x -= per * round(dWpX.x / per);
      dWpY.x -= per * round(dWpY.x / per);
    }
  }
  vec2 xmX = vec2(uVi0.x * dWpX.x + uVi0.y * dWpX.y, uVi1.x * dWpX.x + uVi1.y * dWpX.y);
  vec2 xmY = vec2(uVi0.x * dWpY.x + uVi0.y * dWpY.y, uVi1.x * dWpY.x + uVi1.y * dWpY.y);
  float det = xmX.x * xmY.y - xmX.y * xmY.x;
  if (abs(det) <= 1e-12) { o = vec4(0.0); return; }
  vec2 vScr = vec2(xmY.y * vWorld.x - xmY.x * vWorld.y, -xmX.y * vWorld.x + xmX.x * vWorld.y) / det;
  float sl = length(vScr);
  if (!(sl > 1e-8)) { o = vec4(0.0); return; }
  o = vec4(vScr / sl, smoothstep(0.02, 0.25, spd), 1.0);
}`;

const SHOCK_VEL_S_FS = GLSL_HDR + `
uniform samplerCube uVelCube;
uniform sampler2D uPeirceLut;
uniform int uUsePeirceLut;
uniform vec2 uPeircePan;
uniform int uSphereChart;
uniform float uSphereScale;
uniform vec2 uCenter;
uniform float uRpx;
uniform float uDpr;
uniform vec2 uSize;
uniform vec2 uInvPxScale;
uniform mat3 uPicToDom;
out vec4 o;
` + PEIRCE_GLSL + PEIRCE_LUT_GLSL + `
bool screenToS2Vel(vec2 pos, out vec3 pScreen) {
  pScreen = vec3(0.0, 0.0, 1.0);
  if (uSphereChart == 0 || uSphereChart == 3 || uSphereChart == 4) {
    if (length(pos - uCenter) >= uRpx) return false;
  }
  float rimCov = 1.0, rimSoft = 1.0, specMask = 1.0, globeShade = 1.0;
` + sphereChartScreenGLSL(SPHERE_PEIRCE_PROJ_GLSL).replace(/if\s*\(rimCov\s*<=\s*0\.002\)\s*discard;/g, '') + `
  return true;
}
void main() {
  vec2 pos = vec2(gl_FragCoord.x * uInvPxScale.x, uSize.y - gl_FragCoord.y * uInvPxScale.y);
  vec3 pC, pXp, pXm, pYp, pYm;
  if (!screenToS2Vel(pos, pC)
      || !screenToS2Vel(pos + vec2(0.5, 0.0), pXp) || !screenToS2Vel(pos - vec2(0.5, 0.0), pXm)
      || !screenToS2Vel(pos + vec2(0.0, -0.5), pYp) || !screenToS2Vel(pos + vec2(0.0, 0.5), pYm)) {
    o = vec4(0.0);
    return;
  }
  vec3 pWorld = normalize(uPicToDom * pC);
  vec3 vWorld = textureLod(uVelCube, pWorld, 0.0).xyz;
  vWorld -= dot(vWorld, pWorld) * pWorld;
  float spd = length(vWorld);
  if (!(spd > 1e-4)) { o = vec4(0.0); return; }

  vec3 vScr3 = transpose(uPicToDom) * (vWorld / spd);
  vec3 dpX = pXp - pXm;
  vec3 dpY = pYp - pYm;
  float g00 = dot(dpX, dpX), g01 = dot(dpX, dpY), g11 = dot(dpY, dpY);
  float b0 = dot(dpX, vScr3), b1 = dot(dpY, vScr3);
  float det = g00 * g11 - g01 * g01;
  if (abs(det) <= 1e-12) { o = vec4(0.0); return; }
  vec2 vScr = vec2(g11 * b0 - g01 * b1, -g01 * b0 + g00 * b1) / det;
  float sl = length(vScr);
  if (!(sl > 1e-8)) { o = vec4(0.0); return; }
  o = vec4(vScr / sl, smoothstep(0.02, 0.25, spd), 1.0);
}`;

const SHOCK_TENSOR_FS = GLSL_HDR + `
uniform sampler2D uSrc;
uniform sampler2D uVelMap;
uniform vec2 uTexel;
uniform vec2 uDstTexel;
uniform float uStride;
out vec4 o;
void main() {
  vec2 uv = gl_FragCoord.xy * uDstTexel;
  vec2 d = uTexel * uStride;
  vec2 lo = uTexel * 0.5, hi = 1.0 - lo;
  vec4 cC  = texture(uSrc, uv);
  vec4 cL  = texture(uSrc, clamp(uv - vec2(d.x, 0.0), lo, hi));
  vec4 cR  = texture(uSrc, clamp(uv + vec2(d.x, 0.0), lo, hi));
  vec4 cB  = texture(uSrc, clamp(uv - vec2(0.0, d.y), lo, hi));
  vec4 cT  = texture(uSrc, clamp(uv + vec2(0.0, d.y), lo, hi));
  vec4 cLB = texture(uSrc, clamp(uv + vec2(-d.x, -d.y), lo, hi));
  vec4 cRB = texture(uSrc, clamp(uv + vec2( d.x, -d.y), lo, hi));
  vec4 cLT = texture(uSrc, clamp(uv + vec2(-d.x,  d.y), lo, hi));
  vec4 cRT = texture(uSrc, clamp(uv + vec2( d.x,  d.y), lo, hi));

  float minA = min(cC.a, min(min(min(cL.a, cR.a), min(cB.a, cT.a)), min(min(cLB.a, cRB.a), min(cLT.a, cRT.a))));
  float rimSafe = smoothstep(0.92, 0.995, minA);

  vec3 gx = (3.0 * (cRT.rgb - cLT.rgb + cRB.rgb - cLB.rgb) + 10.0 * (cR.rgb - cL.rgb)) * (1.0 / 32.0);
  vec3 gy = (3.0 * (cRT.rgb - cRB.rgb + cLT.rgb - cLB.rgb) + 10.0 * (cT.rgb - cB.rgb)) * (1.0 / 32.0);

  float jxx = dot(gx, gx);
  float jxy = dot(gx, gy);
  float jyy = dot(gy, gy);
  float tr = jxx + jyy;

  vec4 vel = texture(uVelMap, uv);
  float wSpd = vel.z * vel.w;
  if (wSpd > 0.01 && dot(vel.xy, vel.xy) > 0.5) {
    vec2 tVel = normalize(vel.xy);
    vec2 nVel = vec2(-tVel.y, tVel.x);
    if (tr > 1e-6) {
      float diff = jxx - jyy;
      float ang = 0.5 * atan(2.0 * jxy, diff);
      vec2 nImg = vec2(cos(ang), sin(ang));
      vec2 tImg = vec2(-nImg.y, nImg.x);
      float aPar = dot(tImg, tVel);
      aPar *= aPar;
      if (aPar >= 0.5) {
        float wPar = 0.75 * tr * wSpd * smoothstep(0.50, 0.85, aPar);
        jxx += wPar * nVel.x * nVel.x;
        jxy += wPar * nVel.x * nVel.y;
        jyy += wPar * nVel.y * nVel.y;
      } else {
        float wPerp = 0.55 * tr * wSpd * smoothstep(0.50, 0.85, 1.0 - aPar);
        jxx += wPerp * tVel.x * tVel.x;
        jxy += wPerp * tVel.x * tVel.y;
        jyy += wPerp * tVel.y * tVel.y;
      }
    }
    float floorW = 1e-5 * wSpd;
    jxx += floorW * nVel.x * nVel.x;
    jxy += floorW * nVel.x * nVel.y;
    jyy += floorW * nVel.y * nVel.y;
  }

  o = vec4(jxx, jxy, jyy, rimSafe);
}`;

const SHOCK_TENSOR_BLUR_FS = GLSL_HDR + `
uniform sampler2D uSrc;
uniform vec2 uTexel;
uniform vec2 uStep;
out vec4 o;
void main() {
  vec2 uv = gl_FragCoord.xy * uTexel;
  vec2 lo = uTexel * 0.5, hi = 1.0 - lo;
  vec4 c0 = texture(uSrc, uv);
  vec4 c1 = texture(uSrc, clamp(uv + uStep, lo, hi));
  vec4 c2 = texture(uSrc, clamp(uv - uStep, lo, hi));
  vec4 c3 = texture(uSrc, clamp(uv + 2.0 * uStep, lo, hi));
  vec4 c4 = texture(uSrc, clamp(uv - 2.0 * uStep, lo, hi));
  vec3 j = 0.28 * c0.rgb + 0.24 * (c1.rgb + c2.rgb) + 0.12 * (c3.rgb + c4.rgb);
  float rimSafe = min(c0.a, min(min(c1.a, c2.a), min(c3.a, c4.a)));
  o = vec4(j, rimSafe);
}`;

const SHOCK_STEP_FS = GLSL_HDR + `
uniform sampler2D uSrc;
uniform sampler2D uTensor;
uniform sampler2D uVelMap;
uniform vec2 uTexel;
uniform float uStride;
uniform float uTanStep;
uniform float uShockGain;
uniform float uTanGain;
out vec4 o;
vec2 tensorTangentAt(vec2 p, vec2 refT) {
  vec4 J = texture(uTensor, p);
  float ang = 0.5 * atan(2.0 * J.y, J.x - J.z);
  vec2 tv = vec2(-sin(ang), cos(ang));
  return dot(tv, refT) < 0.0 ? -tv : tv;
}
void main() {
  vec2 uv = gl_FragCoord.xy * uTexel;
  vec2 lo = uTexel * 0.5, hi = 1.0 - lo;
  vec4 c0 = texture(uSrc, uv);
  vec4 J = texture(uTensor, uv);
  float rimSafe = J.a;
  if (rimSafe <= 0.002) { o = c0; return; }

  float jxx = J.x, jxy = J.y, jyy = J.z;
  float tr = jxx + jyy;
  float diff = jxx - jyy;
  float disc = sqrt(max(0.0, diff * diff + 4.0 * jxy * jxy));
  float coh = disc / (tr + 2e-4);

  float ang = 0.5 * atan(2.0 * jxy, diff);
  vec2 n = vec2(cos(ang), sin(ang));
  vec2 t = vec2(-n.y, n.x);

  vec2 dn = n * (uTexel * uStride);
  vec4 cp = texture(uSrc, clamp(uv + dn, lo, hi));
  vec4 cm = texture(uSrc, clamp(uv - dn, lo, hi));
  float pairSafe = rimSafe * smoothstep(0.92, 0.995, min(cp.a, cm.a));

  vec3 delta = cp.rgb - cm.rgb;
  float g = length(delta);
  vec3 col = c0.rgb;

  if (g > 1e-4 && uShockGain > 0.0) {
    vec3 dir = delta / g;
    float dp = dot(cp.rgb - c0.rgb, dir);
    float dm = dot(c0.rgb - cm.rgb, dir);
    float rampOk = 1.0;
    if (uStride > 1.75) {
      vec4 cpm = texture(uSrc, clamp(uv + 0.5 * dn, lo, hi));
      vec4 cmm = texture(uSrc, clamp(uv - 0.5 * dn, lo, hi));
      pairSafe *= smoothstep(0.92, 0.995, min(cpm.a, cmm.a));
      float d1 = dot(cmm.rgb - cm.rgb, dir);
      float d2 = dot(c0.rgb - cmm.rgb, dir);
      float d3 = dot(cpm.rgb - c0.rgb, dir);
      float d4 = dot(cp.rgb - cpm.rgb, dir);
      float minSub = min(min(d1, d2), min(d3, d4));
      rampOk = smoothstep(-0.005, 0.025, minSub / g);
    }
    float mono = smoothstep(0.0, 0.035, min(dp, dm) / g) * rampOk;
    float asym = (dp - dm) / (abs(dp) + abs(dm) + 1e-4);
    float asymDrive = smoothstep(0.0, 0.14, abs(asym));
    float gNorm = g / (1.0 + 0.15 * max(0.0, uStride - 1.0));
    float edgeGate = smoothstep(0.015, 0.080, gNorm) * smoothstep(0.12, 0.46, coh);
    float w = clamp(asymDrive * uShockGain * edgeGate * mono * pairSafe, 0.0, 0.45);
    vec3 target = asym < 0.0 ? cp.rgb : cm.rgb;
    col = mix(col, target, w);
  }

  if (uTanGain > 0.0) {
    vec4 vel = texture(uVelMap, uv);
    float aPar = dot(t, vel.xy);
    aPar *= aPar;
    float cohBoost = min(1.0, coh + 0.30 * vel.z * vel.w * smoothstep(0.50, 0.88, aPar));
    vec2 tStepUv = uTexel * uTanStep;
    vec2 p1 = clamp(uv + t * tStepUv, lo, hi);
    vec2 t1 = tensorTangentAt(p1, t);
    vec2 p2 = clamp(p1 + t1 * tStepUv, lo, hi);
    vec2 m1 = clamp(uv - t * tStepUv, lo, hi);
    vec2 tm1 = tensorTangentAt(m1, t);
    vec2 m2 = clamp(m1 - tm1 * tStepUv, lo, hi);
    vec4 cp1 = texture(uSrc, p1);
    vec4 cp2 = texture(uSrc, p2);
    vec4 cm1 = texture(uSrc, m1);
    vec4 cm2 = texture(uSrc, m2);
    float tSafe = pairSafe * smoothstep(0.92, 0.995, min(min(cp1.a, cp2.a), min(cm1.a, cm2.a)));
    float tDiff = max(length(cp1.rgb - cm1.rgb), 0.7 * length(cp2.rgb - cm2.rgb));
    vec3 tAvg = 0.28 * col + 0.24 * (cp1.rgb + cm1.rgb) + 0.12 * (cp2.rgb + cm2.rgb);
    float tGate = (1.0 - smoothstep(0.16, 0.46, tDiff)) * smoothstep(0.18, 0.58, cohBoost);
    col = mix(col, tAvg, clamp(uTanGain * tGate * tSafe, 0.0, 0.52));
  }

  o = vec4(clamp(col, 0.0, c0.a), c0.a);
}`;

const SHOCK_BLIT_FS = GLSL_HDR + `
uniform sampler2D uSrc;
uniform vec2 uTexel;
out vec4 o;
void main() {
  o = texture(uSrc, gl_FragCoord.xy * uTexel);
}`;

export const SHOCK_SHADERS = Object.freeze({
  QUAD_VS,
  SHOCK_VEL_H_FS,
  SHOCK_VEL_E_FS,
  SHOCK_VEL_S_FS,
  SHOCK_TENSOR_FS,
  SHOCK_TENSOR_BLUR_FS,
  SHOCK_STEP_FS,
  SHOCK_BLIT_FS,
});

/**
 * Create the velocity-guided coherence-enhancing shock filter pass.
 */
export function createFluidShockPass(gl, emptyVao = null, { dev: devGiven = null, isPhone = false, isTouch = false, isFloat = true, perf = null } = {}) {
  const dev = devGiven || deviceView({ isPhone, isTouch });
  const ownsVao = !emptyVao;
  const vao = emptyVao || gl.createVertexArray();
  let perfHooks = perf || null;
  let failed = !isFloat;
  let ready = false;
  const parallelExt = typeof gl.getExtension === 'function' ? gl.getExtension('KHR_parallel_shader_compile') : null;
  const hasParallelCompile = !!(parallelExt && typeof parallelExt.COMPLETION_STATUS_KHR === 'number');
  const mat3Scratch = new Float32Array(9);

  const stageCore = () => [
    stageProgramSpec(gl, [QUAD_VS, SHOCK_TENSOR_FS, { label: 'fluid-shock-gl tensor failed' }]),
    stageProgramSpec(gl, [QUAD_VS, SHOCK_TENSOR_BLUR_FS, { label: 'fluid-shock-gl blur failed' }]),
    stageProgramSpec(gl, [QUAD_VS, SHOCK_STEP_FS, { label: 'fluid-shock-gl step failed' }]),
    stageProgramSpec(gl, [QUAD_VS, SHOCK_BLIT_FS, { label: 'fluid-shock-gl blit failed' }]),
  ];

  let tensorP = null;
  let blurP = null;
  let stepP = null;
  let blitP = null;
  let allPrograms = [];
  let pendingCore = null;
  const velProgs = { H: null, E: null, S: null };
  const pendingVel = { H: null, E: null, S: null };
  const velFailed = { H: false, E: false, S: false };

  try {
    if (!failed) pendingCore = stageCore();
  } catch {
    failed = true;
    cleanupStagedPrograms(gl, pendingCore);
    pendingCore = null;
  }

  function pollReady(forceSync = false) {
    if (ready) return true;
    if (failed || !pendingCore) return false;
    if (hasParallelCompile && !forceSync) {
      for (let i = 0; i < pendingCore.length; i++) {
        if (!gl.getProgramParameter(pendingCore[i].prog, parallelExt.COMPLETION_STATUS_KHR)) {
          return false;
        }
      }
    }
    try {
      const finalized = pendingCore.map((st) => finalizeStagedProgram(gl, st));
      pendingCore = null;
      [tensorP, blurP, stepP, blitP] = finalized;
      allPrograms.push(...finalized);
      ready = true;
      return true;
    } catch {
      failed = true;
      cleanupStagedPrograms(gl, pendingCore);
      pendingCore = null;
      for (const p of allPrograms) {
        try { gl.deleteProgram(p.prog); } catch { /* ignore */ }
      }
      allPrograms = [];
      return false;
    }
  }

  if (!hasParallelCompile && !failed) pollReady(true);

  function ensureVelProg(kind, forceSync = false) {
    if (velProgs[kind]) return velProgs[kind];
    if (velFailed[kind]) return null;
    if (!pendingVel[kind]) {
      try {
        const spec = kind === 'H'
          ? [QUAD_VS, SHOCK_VEL_H_FS, { wall: true, label: 'fluid-shock-gl velH failed' }]
          : kind === 'E'
            ? [QUAD_VS, SHOCK_VEL_E_FS, { label: 'fluid-shock-gl velE failed' }]
            : [QUAD_VS, SHOCK_VEL_S_FS, { label: 'fluid-shock-gl velS failed' }];
        pendingVel[kind] = stageProgramSpec(gl, spec);
      } catch {
        velFailed[kind] = true;
        return null;
      }
    }
    if (hasParallelCompile && !forceSync) {
      if (!gl.getProgramParameter(pendingVel[kind].prog, parallelExt.COMPLETION_STATUS_KHR)) {
        return null;
      }
    }
    try {
      const p = finalizeStagedProgram(gl, pendingVel[kind]);
      pendingVel[kind] = null;
      velProgs[kind] = p;
      allPrograms.push(p);
      return p;
    } catch {
      cleanupStagedPrograms(gl, [pendingVel[kind]]);
      pendingVel[kind] = null;
      velFailed[kind] = true;
      return null;
    }
  }

  let activeBundle = null;
  let sceneA = null;
  let sceneB = null;
  let tenA = null;
  let tenB = null;
  let velFbo = null;

  const allocFbo = (w, h) => createFbo(gl, w, h, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, gl.LINEAR);

  function freeBundle(b) {
    if (!b) return;
    deleteFbo(gl, b.sceneIn);
    deleteFbo(gl, b.sceneOut);
    deleteFbo(gl, b.tenA);
    deleteFbo(gl, b.tenB);
    deleteFbo(gl, b.velFbo);
  }

  const bundlePool = createLruPool(2, freeBundle);

  function setActiveBundle(b) {
    activeBundle = b;
    sceneA = b ? b.sceneIn : null;
    sceneB = b ? b.sceneOut : null;
    tenA = b ? b.tenA : null;
    tenB = b ? b.tenB : null;
    velFbo = b ? b.velFbo : null;
  }

  function ensureFbos(wPx, hPx) {
    const tenW = Math.max(64, Math.ceil(wPx / 2));
    const tenH = Math.max(64, Math.ceil(hPx / 2));
    const velW = Math.min(tenW, Math.max(64, Math.ceil(wPx / 4)));
    const velH = Math.min(tenH, Math.max(64, Math.ceil(hPx / 4)));
    const key = `${wPx}x${hPx}`;
    if (activeBundle && activeBundle.key === key) {
      return true;
    }
    const hit = bundlePool.get(key);
    if (hit) {
      setActiveBundle(hit);
      return true;
    }
    const sA = allocFbo(wPx, hPx);
    const sB = allocFbo(wPx, hPx);
    const tA = allocFbo(tenW, tenH);
    const tB = allocFbo(tenW, tenH);
    const vF = allocFbo(velW, velH);
    if (!sA || !sB || !tA || !tB || !vF) {
      freeBundle({ sceneIn: sA, sceneOut: sB, tenA: tA, tenB: tB, velFbo: vF });
      return false;
    }
    const bundle = { key, wPx, hPx, tenW, tenH, velW, velH, sceneIn: sA, sceneOut: sB, tenA: tA, tenB: tB, velFbo: vF };
    bundlePool.set(key, bundle);
    bundlePool.trim(key);
    setActiveBundle(bundle);
    return true;
  }

  function bindTex(tex, unit) {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    return unit;
  }

  function drawPass(fbo, w, h) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.viewport(0, 0, w, h);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (perfHooks && typeof perfHooks.addCount === 'function') perfHooks.addCount('fboPasses', 1);
  }

  function clearVel() {
    if (!velFbo) return;
    gl.bindFramebuffer(gl.FRAMEBUFFER, velFbo.fbo);
    gl.viewport(0, 0, velFbo.w, velFbo.h);
    setPassStateGl(gl, vao);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
  }

  function toCol3(M) {
    mat3Scratch[0] = M[0]; mat3Scratch[1] = M[3]; mat3Scratch[2] = M[6];
    mat3Scratch[3] = M[1]; mat3Scratch[4] = M[4]; mat3Scratch[5] = M[7];
    mat3Scratch[6] = M[2]; mat3Scratch[7] = M[5]; mat3Scratch[8] = M[8];
    return mat3Scratch;
  }

  return {
    setPerf(p) { perfHooks = p || null; },
    isReady: () => ready,
    pollReady,
    get isFloat() { return !!isFloat; },
    get dev() { return dev; },

    beginScene(wPx, hPx, { forceSync = false } = {}) {
      if (failed || !flag('fluid.shockFilter') || !gl || !(wPx > 0) || !(hPx > 0)) return false;
      if (!pollReady(forceSync)) return false;
      if (!ensureFbos(Math.max(1, Math.round(wPx)), Math.max(1, Math.round(hPx)))) return false;
      gl.bindFramebuffer(gl.FRAMEBUFFER, sceneA.fbo);
      gl.viewport(0, 0, sceneA.w, sceneA.h);
      setPassStateGl(gl, vao);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      return true;
    },

    sceneFbo: () => sceneA,
    sceneTex: () => (sceneA ? sceneA.tex : null),
    velFbo: () => velFbo,
    clearVel,

    renderVelocityH({
      velTex, chartId, uhp, center, rpx, deep = null, radial = null, size, picToDom, uhpPeriod = 0,
      wallCount = 0, maxFoldSteps = 40, inradiusCosh = 1.0, domCenter, domHalf, forceSync = false,
    } = {}) {
      if (!velFbo || !velTex) { clearVel(); return false; }
      const p = ensureVelProg('H', forceSync);
      if (!p) { clearVel(); return false; }
      setPassStateGl(gl, vao);
      gl.useProgram(p.prog);
      gl.uniform1i(p.u.uVelocity, bindTex(velTex, 0));
      gl.uniform1i(p.u.uChart, chartId);
      gl.uniform4f(p.u.uUhp, uhp[0], uhp[1], uhp[2], uhp[3]);
      gl.uniform2f(p.u.uCenter, center[0], center[1]);
      gl.uniform1f(p.u.uRpx, rpx);
      bindDeepUniforms(gl, p.u, deep ? { deep } : null);
      bindRadialUniform(gl, p.u, radial);
      gl.uniform2f(p.u.uSize, size[0], size[1]);
      gl.uniform2f(p.u.uInvPxScale, size[0] / velFbo.w, size[1] / velFbo.h);
      gl.uniformMatrix3fv(p.u.uPicToDom, false, toCol3(picToDom));
      gl.uniform1f(p.u.uUhpPeriod, uhpPeriod);
      gl.uniform1i(p.u.uWallCount, wallCount);
      gl.uniform1i(p.u.uMaxFoldSteps, maxFoldSteps);
      gl.uniform1f(p.u.uInradiusCosh, inradiusCosh);
      gl.uniform2f(p.u.uDomCenter, domCenter[0], domCenter[1]);
      gl.uniform2f(p.u.uDomHalf, domHalf[0], domHalf[1]);
      drawPass(velFbo.fbo, velFbo.w, velFbo.h);
      return true;
    },

    renderVelocityE({
      velTex, center, size, scaleE, vi0, vi1, inv, frieze = 0, stripHalf = 1,
      rpx = 1, euclidChart = 0, euclidParam, riemannT, forceSync = false,
    } = {}) {
      if (!velFbo || !velTex) { clearVel(); return false; }
      const p = ensureVelProg('E', forceSync);
      if (!p) { clearVel(); return false; }
      setPassStateGl(gl, vao);
      gl.useProgram(p.prog);
      gl.uniform1i(p.u.uVelocity, bindTex(velTex, 0));
      gl.uniform2f(p.u.uCenter, center[0], center[1]);
      gl.uniform2f(p.u.uSize, size[0], size[1]);
      gl.uniform2f(p.u.uInvPxScale, size[0] / velFbo.w, size[1] / velFbo.h);
      gl.uniform1f(p.u.uScaleE, scaleE);
      gl.uniform4f(p.u.uVi0, vi0[0], vi0[1], vi0[2], 0);
      gl.uniform4f(p.u.uVi1, vi1[0], vi1[1], vi1[2], 0);
      gl.uniform4f(p.u.uInv, inv[0], inv[1], inv[2], inv[3]);
      gl.uniform1i(p.u.uFrieze, frieze ? 1 : 0);
      gl.uniform1f(p.u.uStripHalf, stripHalf);
      gl.uniform1f(p.u.uRpx, rpx);
      gl.uniform1i(p.u.uEuclidChart, euclidChart);
      gl.uniform4f(p.u.uEuclidParam, euclidParam[0], euclidParam[1], euclidParam[2], euclidParam[3]);
      if (p.u.uRiemannT != null && riemannT) {
        mat3Scratch.set(riemannT);
        gl.uniformMatrix3fv(p.u.uRiemannT, false, mat3Scratch);
      }
      drawPass(velFbo.fbo, velFbo.w, velFbo.h);
      return true;
    },

    renderVelocityS({
      velCubeTex, peirceLutTex = null, usePeirceLut = 0, peircePan, sphereChart = 0,
      sphereScale = 1, center, rpx = 1, dpr = 1, size, picToDom, forceSync = false,
    } = {}) {
      if (!velFbo || !velCubeTex) { clearVel(); return false; }
      const p = ensureVelProg('S', forceSync);
      if (!p) { clearVel(); return false; }
      setPassStateGl(gl, vao);
      gl.useProgram(p.prog);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_CUBE_MAP, velCubeTex);
      gl.uniform1i(p.u.uVelCube, 0);
      if (p.u.uPeirceLut != null) {
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, peirceLutTex || null);
        gl.uniform1i(p.u.uPeirceLut, 1);
      }
      if (p.u.uUsePeirceLut != null) gl.uniform1i(p.u.uUsePeirceLut, usePeirceLut ? 1 : 0);
      if (p.u.uPeircePan != null && peircePan) gl.uniform2f(p.u.uPeircePan, peircePan[0], peircePan[1]);
      gl.uniform1i(p.u.uSphereChart, sphereChart);
      gl.uniform1f(p.u.uSphereScale, sphereScale);
      gl.uniform2f(p.u.uCenter, center[0], center[1]);
      gl.uniform1f(p.u.uRpx, rpx);
      gl.uniform1f(p.u.uDpr, dpr);
      gl.uniform2f(p.u.uSize, size[0], size[1]);
      gl.uniform2f(p.u.uInvPxScale, size[0] / velFbo.w, size[1] / velFbo.h);
      gl.uniformMatrix3fv(p.u.uPicToDom, false, toCol3(picToDom));
      drawPass(velFbo.fbo, velFbo.w, velFbo.h);
      return true;
    },

    apply({ wPx, hPx, strength = 1, iters = 8, maxRadius = 5, tensorScale = 10, targetFbo = undefined } = {}) {
      if (failed || !ready || !activeBundle || !sceneA || !sceneB || !tenA || !tenB || !velFbo) return null;
      const w = wPx > 0 ? Math.round(wPx) : activeBundle.wPx;
      const h = hPx > 0 ? Math.round(hPx) : activeBundle.hPx;
      const tenW = activeBundle.tenW, tenH = activeBundle.tenH;
      const invW = 1 / w, invH = 1 / h;
      const invTenW = 1 / tenW, invTenH = 1 / tenH;
      const tenRatioX = tenW / w, tenRatioY = tenH / h;
      const nIters = Math.max(1, Math.round(iters));
      const baseR = Math.max(1.0, maxRadius);
      const tScale = Math.max(1.5, tensorScale);
      const tBase = Math.max(1.2, Math.min(8.0, 0.35 * tScale));
      const refreshAt = Math.floor(nIters / 2);

      setPassStateGl(gl, vao);
      let read = sceneA;
      let write = sceneB;

      const runBlurStage = (bStep) => {
        gl.useProgram(blurP.prog);
        gl.uniform2f(blurP.u.uTexel, invTenW, invTenH);
        gl.uniform1i(blurP.u.uSrc, bindTex(tenA.tex, 0));
        gl.uniform2f(blurP.u.uStep, bStep * tenRatioX * invTenW, 0);
        drawPass(tenB.fbo, tenW, tenH);

        gl.uniform1i(blurP.u.uSrc, bindTex(tenB.tex, 0));
        gl.uniform2f(blurP.u.uStep, 0, bStep * tenRatioY * invTenH);
        drawPass(tenA.fbo, tenW, tenH);
      };

      for (let it = 0; it < nIters; it++) {
        const frac = nIters > 1 ? it / (nIters - 1) : 1;
        const stride = Math.max(1.0, baseR * Math.pow(1.0 / baseR, frac));
        const tanStep = Math.max(1.0, tBase * Math.pow(1.2 / tBase, frac));

        if (it === 0 || it === refreshAt) {
          const decay = it === 0 ? 1.0 : 0.7;
          const tStride = Math.max(1.0, Math.min(10.0, 0.32 * tScale * decay));
          gl.useProgram(tensorP.prog);
          gl.uniform1i(tensorP.u.uSrc, bindTex(read.tex, 0));
          gl.uniform1i(tensorP.u.uVelMap, bindTex(velFbo.tex, 1));
          gl.uniform2f(tensorP.u.uTexel, invW, invH);
          if (tensorP.u.uDstTexel != null) gl.uniform2f(tensorP.u.uDstTexel, invTenW, invTenH);
          gl.uniform1f(tensorP.u.uStride, tStride);
          drawPass(tenA.fbo, tenW, tenH);

          runBlurStage(Math.max(1.0, Math.min(8.5, 0.28 * tScale * decay)));
          runBlurStage(Math.max(2.0, Math.min(18.0, 0.58 * tScale * decay)));
        }

        const stepShock = (it < 2 ? 0.62 : it < nIters - 2 ? 0.78 : 0.65) * strength;
        const stepTan = (it < 2 ? 0.56 : it < nIters - 2 ? 0.40 : 0.28) * strength;
        gl.useProgram(stepP.prog);
        gl.uniform1i(stepP.u.uSrc, bindTex(read.tex, 0));
        gl.uniform1i(stepP.u.uTensor, bindTex(tenA.tex, 1));
        gl.uniform1i(stepP.u.uVelMap, bindTex(velFbo.tex, 2));
        gl.uniform2f(stepP.u.uTexel, invW, invH);
        gl.uniform1f(stepP.u.uStride, stride);
        if (stepP.u.uTanStep != null) gl.uniform1f(stepP.u.uTanStep, tanStep);
        gl.uniform1f(stepP.u.uShockGain, stepShock);
        gl.uniform1f(stepP.u.uTanGain, stepTan);
        drawPass(write.fbo, w, h);
        const tmp = read;
        read = write;
        write = tmp;
      }

      if (targetFbo !== undefined) {
        gl.useProgram(blitP.prog);
        gl.uniform1i(blitP.u.uSrc, bindTex(read.tex, 0));
        gl.uniform2f(blitP.u.uTexel, invW, invH);
        drawPass(targetFbo, w, h);
      }

      gl.bindVertexArray(null);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, null);
      return read.tex;
    },

    dispose() {
      cleanupStagedPrograms(gl, pendingCore);
      pendingCore = null;
      for (const k of ['H', 'E', 'S']) {
        if (pendingVel[k]) cleanupStagedPrograms(gl, [pendingVel[k]]);
        pendingVel[k] = null;
        velProgs[k] = null;
      }
      ready = false;
      for (const p of allPrograms) {
        try { gl.deleteProgram(p.prog); } catch { /* ignore */ }
      }
      allPrograms = [];
      tensorP = blurP = stepP = blitP = null;
      for (const b of bundlePool.values()) freeBundle(b);
      bundlePool.clear();
      setActiveBundle(null);
      if (ownsVao && vao && typeof gl.deleteVertexArray === 'function') {
        gl.deleteVertexArray(vao);
      }
    },
  };
}
