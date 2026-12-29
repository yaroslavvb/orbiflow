// fluid-shock-shaders.js — the programs of the shock filter (fluid-shock-gl.js): which way the flow goes at each pixel of the picture, on
// a hyperbolic, a flat and a round piece; the tensor of the picture's edges, guided by it, and its blur; and the filter's step.

import { QUAD_VS } from './gl-utils.js';
import { BALL_GLSL } from './ball-near.js';
import { GLSL_HDR, WALL_UBO_GLSL, HYP_MINKOWSKI_GLSL, COLOR_SYM_UNIFORMS_GLSL, COLOR_TURN_GLSL, worstWallGLSL } from './fluid-shaders-common.js';
import { SCREEN_TO_QPIC_GLSL } from './fluid-shaders-display.js';
import { INKS_ROUND_GLSL, RING_STEP_GLSL } from './fluid-ring-round.js';
import { RADIAL_GLSL } from './radial-chart.js';
import { DEEP_H_UNIFORMS_GLSL, DEEP_H_FUNCS_GLSL } from './hyp-deep-zoom.js';
import { PEIRCE_GLSL, PEIRCE_LUT_GLSL, SPHERE_PEIRCE_PROJ_GLSL, sphereChartScreenGLSL } from './fluid-sphere-shaders.js';
import { SHEET_AT_GLSL } from './sphere-chart.js';

/** How the three directions end: the flow at the pixel (vScr, in pixels) as a direction, and how fast it is (spd, where it is). */
const DIRECTION_GLSL = `
  float sl = length(vScr);
  if (!(sl > 1e-8)) { o = vec4(0.0); return; }
  o = vec4(vScr / sl, smoothstep(0.02, 0.25, spd), 1.0);
}`;
/** ... where vScr is found by the metric of a pixel's two steps on the surface (g00, g01, g11) and the flow's part along each (b0, b1). */
const BY_METRIC_GLSL = `
  float det = g00 * g11 - g01 * g01;
  if (abs(det) <= 1e-12) { o = vec4(0.0); return; }
  vec2 vScr = vec2(g11 * b0 - g01 * b1, -g01 * b0 + g00 * b1) / det;` + DIRECTION_GLSL;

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
uniform int uOnSheet;                    // (the one of the piece's that the picture stands on: fluid-sheets.js)
` + COLOR_SYM_UNIFORMS_GLSL + `
out vec4 o;
` + HYP_MINKOWSKI_GLSL + COLOR_TURN_GLSL + DEEP_H_UNIFORMS_GLSL + DEEP_H_FUNCS_GLSL + RADIAL_GLSL + SCREEN_TO_QPIC_GLSL + RING_STEP_GLSL + INKS_ROUND_GLSL + worstWallGLSL('worstWallShock', 'wallCount') + `
// (a tube's ring: a pixel is told from so many repeats of the piece nearer, and the ring is turned by that: fluid-ring-round.js)
vec2 gBack = vec2(0.0, 1.0);
vec3 placeAt(vec2 pos) {
  if (!isRing()) return screenToQPic(pos, uChart, uUhp, uCenter, uRpx);
  vec2 k = vec2(pos.x - uCenter.x, uCenter.y - pos.y) / uRpx;
  return radialToQ(vec2(k.x * gBack.y - k.y * gBack.x, k.x * gBack.x + k.y * gBack.y));
}
void main() {
  vec2 pos = vec2(gl_FragCoord.x * uInvPxScale.x, uSize.y - gl_FragCoord.y * uInvPxScale.y);
  int round_ = 0;
  if (uUhpPeriod > 0.0) {
    if (isRing()) { float n = round((atan(pos.x - uCenter.x, uCenter.y - pos.y + 1e-9) - uRingStep.x) / uUhpPeriod); round_ = int(n); gBack = vec2(sin(n * uUhpPeriod), cos(n * uUhpPeriod)); }
    else pos.x -= uUhpPeriod * round((pos.x - uCenter.x) / uUhpPeriod);
  }
  float bandRim = abs(uSize.y > uSize.x ? (pos.x - uCenter.x) : (pos.y - uCenter.y)) - 1.57079632679 * uUhp.y;
  float distRim = uDeepAxis.z > 0.5 ? deepDistRimAt(pos, uSize) : (uChart == 1 ? (pos.y - uUhp.x) : uChart == 4 ? bandRim : roundBeyond(length(pos - uCenter), uRpx));
  if (distRim >= 0.0) { o = vec4(0.0); return; }

  vec3 qC = placeAt(pos);
  vec3 qX = 0.5 * (placeAt(pos + vec2(0.5, 0.0)) - placeAt(pos - vec2(0.5, 0.0)));
  vec3 qY = 0.5 * (placeAt(pos + vec2(0.0, -0.5)) - placeAt(pos + vec2(0.0,  0.5)));

  vec3 q = uPicToDom * qC;
  q.z = sqrt(1.0 + dot(q.xy, q.xy));
  mat3 Mfold = mat3(1.0);
  ivec3 perm = ivec3(0, 0, uOnSheet);
  if (uSheets != 0) perm = inksRound(perm, round_);
  for (int step = 0; step < 48; step++) {
    if (step >= uMaxFoldSteps || q.z <= uInradiusCosh) break;
    int best = worstWallShock(q, uWallCount);
    if (best < 0) break;
    if (uSheets != 0) perm = crossInk(perm, int(uWallInv0[best].w + 0.5));
    mat3 Ginv = mat3(uWallInv0[best].xyz, uWallInv1[best].xyz, uWallInv2[best].xyz);
    q = Ginv * q;
    q.z = sqrt(1.0 + dot(q.xy, q.xy));
    Mfold = Ginv * Mfold;
  }
  mat3 Mtot = Mfold * uPicToDom;
  vec2 zDom = toDisc(q);
  vec2 uvDom = zToUv(zDom, uDomCenter, uDomHalf, perm.z);
  vec2 vDom = texture(uVelocity, uvDom).xy;
  float spd = length(vDom);
  if (!(spd > 1e-4)) { o = vec4(0.0); return; }

  vec3 wDom = (vDom.x * e1Vec(zDom) + vDom.y * e2Vec(zDom)) / spd;
  vec3 tmp = transpose(Mtot) * vec3(wDom.xy, -wDom.z);
  vec3 wPic = vec3(tmp.xy, -tmp.z);

  float g00 = mdot(qX, qX), g01 = mdot(qX, qY), g11 = mdot(qY, qY);
  float b0 = mdot(qX, wPic), b1 = mdot(qY, wPic);` + BY_METRIC_GLSL;

export const SHOCK_VEL_E_FS = GLSL_HDR + `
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
out vec4 o;
` + BALL_GLSL + `
vec2 xmOf(vec4 r0, vec4 r1, vec2 wp) {
  return vec2(r0.x * wp.x + r0.y * wp.y + r0.z, r1.x * wp.x + r1.y * wp.y + r1.z);
}
bool wpAtE(vec2 pos, out vec2 wpOut) {
  if (uEuclidChart == 0) {
    wpOut = (pos - uCenter) / vec2(uScaleE, -uScaleE);
    return true;
  }
  if (uEuclidChart == 1) {
    if (length(pos - uCenter) >= uRpx) { wpOut = vec2(0.0); return false; }
    vec2 u = vec2((pos.x - uCenter.x) / uRpx, -(pos.y - uCenter.y) / uRpx);
    float r2 = dot(u, u);
    if (r2 > 0.9994) { u *= inversesqrt(r2) * sqrt(0.9994); r2 = 0.9994; }
    wpOut = uEuclidParam.x * u * inversesqrt(max(6e-4, 1.0 - r2));
    return true;
  }
  if (uEuclidChart == 2) {
    float room, up, px;
    wpOut = ballPlane(ballAt(ballD(pos), room, up), px);
    return room > 0.0;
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
  vec2 vScr = vec2(xmY.y * vWorld.x - xmY.x * vWorld.y, -xmX.y * vWorld.x + xmX.x * vWorld.y) / det;` + DIRECTION_GLSL;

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
` + PEIRCE_GLSL + PEIRCE_LUT_GLSL + SHEET_AT_GLSL + `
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
  float b0 = dot(dpX, vScr3), b1 = dot(dpY, vScr3);` + BY_METRIC_GLSL;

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
