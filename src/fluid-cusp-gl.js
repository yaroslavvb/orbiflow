// fluid-cusp-gl.js — high-resolution conformal (x, y) velocity + logarithmic (x, s = ln y) dye
// WebGL2 fluid solver for hyperbolic cusps and ideal corners, coupled seamlessly to the main
// Poincaré-disc Dirichlet solver in fluid-gl.js.

import { MAX_FLUID_WALLS } from './domain-capacity.js';
import { apply, mdot, toDisc } from './hyp.js';
import { tangentBasis } from './fluid-domain.js';
import { defineFlag, flag } from './flags.js';
import { defineKnob } from './knobs.js';
import { toColMajor3 } from './gl-math.js';
import { resolveViscosityTuning } from './fluid-quality.js';
import { deviceView } from './device-profile.js';
import { cuspBase } from './plan-fluid-parts.js';
import {
  QUAD_VS,
  compileProgramWithUniforms,
  compileProgramBatch,
  stageProgramSpec,
  finalizeStagedProgram,
  cleanupStagedPrograms,
  createFbo as glCreateFbo,
  createDoubleFbo as glCreateDoubleFbo,
  deleteFbo,
  deleteDoubleFbo,
  drawFullscreen,
} from './gl-utils.js';
import { shaderCompile } from './shader-compile.js';
import {
  GLSL_HDR, WALL_UBO_GLSL, HYP_MINKOWSKI_GLSL, clampVelGLSL,
  buildCatmull5TapGLSL, worstWallGLSL,
} from './fluid-shaders-common.js';
import './fluid-flags.js';   // last of the modules: the page's flags keep their order (src/fluid-flags.js says why)

defineFlag('fluid.lazyCusp', true, { desc: 'Gate or stagger offscreen/peripheral cusp velocity solves while keeping prominently visible cusps at full 60 Hz' });
defineKnob('fluid.cuspCadence', ['auto', 'half', 'zoom', 'off'], 'auto');

export const MAX_CUSP_PATCHES = 4;
const MAX_CUSP_SPLATS = 4;
const MAX_CUSP_VEL_BATCH = 12;
const MAX_CUSP_DYE_PKTS = 12;
const MAX_CUSP_DYE_HITS = 32;

// Velocity lives on an isotropic conformal cylinder (x in [0,1) periodic, y in [Y_MIN, Y_MAX],
// metric ds^2 = (dx^2 + dy^2) / y^2 so lambda = 1/y and Delta_H p = y^2 Delta_{xy} p).
// Dye lives on (x in [0,1) periodic, s = ln y in [S_MIN, S_MAX]), giving uniform hyperbolic
// resolution from outside the length-1 horocycle all the way deep into the cusp tip.
export const CUSP_Y_MIN = 0.80;
export const CUSP_Y_MAX = 4.80;
const CUSP_Y_COUPLE_HI = 1.75;
export const CUSP_S_MIN = Math.log(CUSP_Y_MIN); // -0.22314...
export const CUSP_S_MAX = 6.60;                 // y = e^6.60 ~= 735
const CUSP_S_COUPLE_HI = 0.56;           // y ~= 1.75 (display blends over s in [0.60, 0.95])

const CUSP_HYP_GLSL = HYP_MINKOWSKI_GLSL + `
vec3 fromCuspXY(float x, float y) {
  float inv2y = 0.5 / max(1e-5, y);
  float x2 = x * x, y2 = y * y;
  return vec3(2.0 * x * inv2y, (1.0 - x2 - y2) * inv2y, (1.0 + x2 + y2) * inv2y);
}
vec3 cuspEx(float x) { return vec3(1.0, -x, x); }
vec3 cuspEy(float x, float y) {
  float inv2y = 0.5 / max(1e-5, y);
  float x2 = x * x, y2 = y * y;
  return vec3(-2.0 * x * inv2y, (-1.0 + x2 - y2) * inv2y, (-1.0 - x2 + y2) * inv2y);
}`;

const SAMPLE_CRISP_RECT_GLSL = `
vec4 sampleDyeCrispRect(sampler2D tex, vec2 uv, vec2 res, int wrapX) {
  vec2 eps = 0.5 / res;
` + buildCatmull5TapGLSL({
  uvExpr: 'uv',
  resExpr: 'res',
  prepCoords: `  tc0 = vec2(wrapX != 0 ? fract(tc0.x) : clamp(tc0.x, eps.x, 1.0 - eps.x), clamp(tc0.y, eps.y, 1.0 - eps.y));
  tc12 = vec2(wrapX != 0 ? fract(tc12.x) : clamp(tc12.x, eps.x, 1.0 - eps.x), clamp(tc12.y, eps.y, 1.0 - eps.y));
  tc3 = vec2(wrapX != 0 ? fract(tc3.x) : clamp(tc3.x, eps.x, 1.0 - eps.x), clamp(tc3.y, eps.y, 1.0 - eps.y));`,
}) + `
  return clamp(resCol, vec4(0.0), vec4(1.0));
}`;

const CUSP_WRAP_IDX_GLSL = `
ivec2 wrapIdx(ivec2 c, ivec2 sz) {
  return ivec2(((c.x % sz.x) + sz.x) % sz.x, clamp(c.y, 0, sz.y - 1));
}`;

const CUSP_MIRROR_VEL_HEAD = `
  ivec2 ij = ivec2(gl_FragCoord.xy);
  int nx = int(uSize.x);
  bool mirrorFlip = (uFuseSync != 0 && uIdeal != 0 && ij.x >= (nx >> 1));
  if (mirrorFlip) ij.x = nx - 1 - ij.x;`;

const CUSP_MIRROR_DYE_HEAD = `
  ivec2 ij = ivec2(gl_FragCoord.xy);
  ivec2 sz = ivec2(uSize);
  if (uFuseSync != 0 && uIdeal != 0 && ij.x >= (sz.x >> 1)) ij.x = sz.x - 1 - ij.x;`;

function buildCuspMirrorFS(isVel, uniforms, body, helpers = '') {
  return `${GLSL_HDR}${uniforms}uniform vec2 uSize;\nuniform int uIdeal;\nuniform int uFuseSync;\nout vec4 o;\n${helpers}void main() {${isVel ? CUSP_MIRROR_VEL_HEAD : CUSP_MIRROR_DYE_HEAD}\n${body}\n}`;
}

function buildCuspMetricDiffFS(expr) {
  return `${GLSL_HDR}uniform sampler2D uVelocity;\nuniform vec2 uSize;\nuniform vec2 uYRange;\nout vec4 o;
void main() {
  vec2 uv = gl_FragCoord.xy / uSize, h = 1.0 / uSize;
  float yC = mix(uYRange.x, uYRange.y, uv.y);
  float yB = mix(uYRange.x, uYRange.y, clamp(uv.y - h.y, 0.5 * h.y, 1.0 - 0.5 * h.y));
  float yT = mix(uYRange.x, uYRange.y, clamp(uv.y + h.y, 0.5 * h.y, 1.0 - 0.5 * h.y));
  vec2 vL = texture(uVelocity, uv - vec2(h.x, 0.0)).xy, vR = texture(uVelocity, uv + vec2(h.x, 0.0)).xy;
  vec2 vB = texture(uVelocity, uv - vec2(0.0, h.y)).xy, vT = texture(uVelocity, uv + vec2(0.0, h.y)).xy;
  o = vec4(${expr}, 0.0, 0.0, 1.0);
}`;
}

const CUSP_BAKE_COUPLE_FS = GLSL_HDR + WALL_UBO_GLSL + `
uniform int uWallCount;
uniform int uMaxFoldSteps;
uniform vec2 uDomCenter;
uniform vec2 uDomHalf;
uniform mat3 uCuspF;
uniform vec2 uSize;
uniform vec2 uRange;
uniform int uIsVel;
uniform float uCoupleHi;
out vec4 o;` + CUSP_HYP_GLSL + worstWallGLSL('worstWallCusp') + `
void main() {
  vec2 uv = gl_FragCoord.xy / uSize;
  float x = uv.x, y;
  if (uIsVel != 0) {
    y = mix(uRange.x, uRange.y, uv.y);
    if (y > uCoupleHi) { o = vec4(0.0); return; }
  } else {
    float s = mix(uRange.x, uRange.y, uv.y);
    if (s > uCoupleHi) { o = vec4(0.0); return; }
    y = exp(s);
  }
  vec3 q = uCuspF * fromCuspXY(x, y);
  q.z = sqrt(1.0 + q.x * q.x + q.y * q.y);
  mat3 Mfold = mat3(1.0);
  for (int step = 0; step < 48; step++) {
    if (step >= uMaxFoldSteps) break;
    int best = worstWallCusp(q);
    if (best < 0) break;
    mat3 Ginv = mat3(uWallInv0[best].xyz, uWallInv1[best].xyz, uWallInv2[best].xyz);
    q = Ginv * q;
    q.z = sqrt(1.0 + q.x * q.x + q.y * q.y);
    Mfold = Ginv * Mfold;
  }
  vec2 zIn = toDisc(q);
  vec2 uvIn = zToUv(zIn, uDomCenter, uDomHalf);
  if (uIsVel == 0) { o = vec4(uvIn, 0.0, 0.0); return; }
  mat3 T = Mfold * uCuspF;
  vec3 wx = T * cuspEx(x), wy = T * cuspEy(x, y), e1 = e1Vec(zIn), e2 = e2Vec(zIn);
  vec2 cs = vec2(mdot(wx, e1), mdot(wx, e2));
  float clen = length(cs);
  cs = clen > 1e-6 ? cs / clen : vec2(1.0, 0.0);
  float sigma = mdot(wy, -cs.y * e1 + cs.x * e2) >= 0.0 ? 1.0 : -1.0;
  o = vec4(sigma * uvIn.x, uvIn.y, cs.x, cs.y);
}`;

const CUSP_COUPLE_VEL_FS = buildCuspMirrorFS(true,
  'uniform sampler2D uCuspVel;\nuniform sampler2D uMainVel;\nuniform sampler2D uCoupleLut;\nuniform vec2 uYRange;\nuniform float uCoupleHi;\n',
  `  vec2 cur = texelFetch(uCuspVel, ij, 0).xy;
  float y = mix(uYRange.x, uYRange.y, (float(ij.y) + 0.5) / uSize.y);
  if (y >= uCoupleHi) {
    if (mirrorFlip) cur.x = -cur.x;
    o = vec4(cur, 0.0, 1.0);
    return;
  }
  float w = 1.0 - smoothstep(uYRange.x, uCoupleHi, y);
  vec4 f = texelFetch(uCoupleLut, ij, 0);
  float sigma = f.x < 0.0 ? -1.0 : 1.0;
  vec2 u = texture(uMainVel, vec2(abs(f.x), f.y)).xy;
  vec2 outV = mix(cur, vec2(f.z * u.x + f.w * u.y, sigma * (-f.w * u.x + f.z * u.y)), w);
` + clampVelGLSL('outV') + `
  if (mirrorFlip) outV.x = -outV.x;
  o = vec4(outV, 0.0, 1.0);`);

const CUSP_COUPLE_DYE_FS = buildCuspMirrorFS(false,
  'uniform sampler2D uCuspDye;\nuniform sampler2D uMainDye;\nuniform sampler2D uCoupleLut;\nuniform vec2 uSRange;\nuniform float uCoupleHi;\nuniform float uMainDyeRes;\n',
  `  vec4 cur = texelFetch(uCuspDye, ij, 0);
  float s = mix(uSRange.x, uSRange.y, (float(ij.y) + 0.5) / uSize.y);
  if (s >= uCoupleHi) { o = cur; return; }
  float w = 1.0 - smoothstep(uSRange.x, uCoupleHi, s);
  vec4 domCol = sampleDyeCrispRect(uMainDye, texelFetch(uCoupleLut, ij, 0).xy, vec2(uMainDyeRes), 0);
  o = clamp(mix(cur, domCol, w), vec4(0.0), vec4(1.0));`,
  SAMPLE_CRISP_RECT_GLSL);

const CUSP_SHIFT_FS = GLSL_HDR + `
uniform sampler2D uSrc;
uniform vec2 uSize;
uniform float uShiftX;
uniform int uIsVel;
out vec4 o;` + SAMPLE_CRISP_RECT_GLSL + `
void main() {
  vec2 uv = gl_FragCoord.xy / uSize;
  vec2 uvSrc = vec2(fract(uv.x + uShiftX), uv.y);
  o = uIsVel != 0 ? vec4(texture(uSrc, uvSrc).xy, 0.0, 1.0) : sampleDyeCrispRect(uSrc, uvSrc, uSize, 1);
}`;

const CUSP_SPLAT_VEL_FS = buildCuspMirrorFS(true,
  'uniform sampler2D uTarget;\nuniform vec2 uYRange;\nuniform int uSplatCount;\nuniform vec4 uSplatXYV[12];\nuniform float uSplatR[12];\n',
  `  vec2 uv = (vec2(ij) + 0.5) / uSize;
  float x = uv.x, y = mix(uYRange.x, uYRange.y, uv.y);
  vec2 vel = texelFetch(uTarget, ij, 0).xy;
  float minR = 1.15 / (uSize.x * max(0.25, y));
  for (int i = 0; i < 12; i++) {
    if (i >= uSplatCount) break;
    vec4 sp = uSplatXYV[i];
    float xs = sp.x, ys = sp.y;
    vec2 vs = sp.zw;
    float rEff = max(uSplatR[i], minR), r2Inv = 1.0 / max(1e-6, rEff * rEff);
    float invY = 1.0 / max(1e-5, y * ys), dy2 = (y - ys) * (y - ys);
    if (dy2 * invY * r2Inv >= 14.0) continue;
    for (int mir = 0; mir < 2; mir++) {
      if (mir == 1 && uIdeal == 0) break;
      float xSrc = mir == 0 ? xs : 1.0 - xs, dx0 = fract(x - xSrc + 0.5) - 0.5, wSum = 0.0;
      for (int m = -2; m <= 2; m++) {
        float dx = dx0 + float(m), arg = (dx * dx + dy2) * invY * r2Inv;
        if (arg < 14.0) wSum += exp(-arg);
      }
      vel += wSum * (mir == 0 ? vs : vec2(-vs.x, vs.y));
    }
  }
` + clampVelGLSL('vel') + `
  if (mirrorFlip) vel.x = -vel.x;
  o = vec4(vel, 0.0, 1.0);`);

const CUSP_SPLAT_DYE_FS = buildCuspMirrorFS(false,
  'uniform sampler2D uTarget;\nuniform vec2 uSRange;\nuniform float uTime;\nuniform int uPktCount;\nuniform vec4 uPktRange[12];\nuniform vec3 uPktColor[12];\nuniform vec2 uSplatXS[32];\n',
  `  vec2 uv = (vec2(ij) + 0.5) / uSize;
  float x = uv.x, s = mix(uSRange.x, uSRange.y, uv.y);
  vec4 cur = texelFetch(uTarget, ij, 0);
  float minR = 0.85 * (uSRange.y - uSRange.x) / uSize.y;
  for (int p = 0; p < 12; p++) {
    if (p >= uPktCount) break;
    vec4 pr = uPktRange[p];
    int iStart = int(pr.x + 0.5), iEnd = int(pr.y + 0.5);
    float rEff = max(pr.z, minR), r2Inv = 1.0 / max(1e-6, rEff * rEff);
    float isHard = pr.w > 0.5 ? 1.0 : 0.0, cut = isHard > 0.5 ? 1.0 : 14.0, wSum = 0.0;
    for (int i = iStart; i < iEnd && i < 32; i++) {
      float xs = uSplatXS[i].x, ss = uSplatXS[i].y, dyTerm = 2.0 * max(0.0, cosh(s - ss) - 1.0);
      if (dyTerm * r2Inv < cut) {
        float eSum = exp(-(s + ss));
        for (int mir = 0; mir < 2; mir++) {
          if (mir == 1 && uIdeal == 0) break;
          float dx0 = fract(x - (mir == 0 ? xs : 1.0 - xs) + 0.5) - 0.5;
          for (int m = -2; m <= 2; m++) {
            float dx = dx0 + float(m), arg = (dx * dx * eSum + dyTerm) * r2Inv;
            if (arg < cut) wSum += splatW(arg, isHard);
          }
        }
      }
    }
    if (wSum > 1e-5) {
      float alpha = clamp((1.0 - exp(-min(1.2, wSum) * (isHard > 0.5 ? 0.14 : 1.5))) * smoothstep(uSRange.y, uSRange.y - 0.65, s), 0.0, 1.0);
      vec3 srcRgb = clamp(uPktColor[p], 0.0, 1.0) * alpha;
      cur = vec4(clamp(srcRgb + cur.rgb * (1.0 - alpha), 0.0, 1.0), clamp(alpha + cur.a * (1.0 - alpha), 0.0, 1.0));
    }
  }
  o = cur;`,
  'float splatW(float x, float hard) { return hard > 0.5 ? 1.0 - smoothstep(0.42, 1.0, x) : exp(-x); }\n');

const CUSP_SYNC_VEL_FS = GLSL_HDR + `
uniform sampler2D uVelocity;
uniform vec2 uSize;
out vec4 o;
void main() {
  vec2 uv = gl_FragCoord.xy / uSize;
  vec2 v0 = texture(uVelocity, uv).xy, vM = texture(uVelocity, vec2(fract(1.0 - uv.x), uv.y)).xy;
  o = vec4(0.5 * (v0 + vec2(-vM.x, vM.y)), 0.0, 1.0);
}`;

const CUSP_SYNC_DYE_FS = GLSL_HDR + `
uniform sampler2D uDye;
uniform vec2 uSize;
out vec4 o;
void main() {
  vec2 uv = gl_FragCoord.xy / uSize;
  o = uv.x <= 0.5 ? texelFetch(uDye, ivec2(gl_FragCoord.xy), 0) : texture(uDye, vec2(fract(1.0 - uv.x), uv.y));
}`;

const CUSP_CURL_FS = buildCuspMetricDiffFS('0.25 * ((vR.y - vL.y) - yC * (vT.x / yT - vB.x / yB))');

const CUSP_VORTICITY_FS = buildCuspMirrorFS(true,
  'uniform sampler2D uVelocity;\nuniform sampler2D uCurl;\nuniform float uCurlStrength;\nuniform float uVelSmooth;\nuniform float uDt;\n',
  `  vec2 uv = (vec2(ij) + 0.5) / uSize, h = 1.0 / uSize;
  float cC = texture(uCurl, uv).x;
  float cL = abs(texture(uCurl, uv - vec2(h.x, 0.0)).x), cR = abs(texture(uCurl, uv + vec2(h.x, 0.0)).x);
  float cB = abs(texture(uCurl, uv - vec2(0.0, h.y)).x), cT = abs(texture(uCurl, uv + vec2(0.0, h.y)).x);
  vec2 force = 0.5 * vec2(cT - cB, -(cR - cL));
  float len = length(force);
  force = (len > 1e-6 ? force / len : vec2(0.0)) * (max(0.0, uCurlStrength) * cC * uDt);
  vec2 vel = texelFetch(uVelocity, ij, 0).xy + force;
  if (uVelSmooth > 1e-4) {
    vec2 vL = texture(uVelocity, uv - vec2(h.x, 0.0)).xy, vR = texture(uVelocity, uv + vec2(h.x, 0.0)).xy;
    vec2 vB = texture(uVelocity, uv - vec2(0.0, h.y)).xy, vT = texture(uVelocity, uv + vec2(0.0, h.y)).xy;
    vel = mix(vel, 0.25 * (vL + vR + vB + vT), clamp(uVelSmooth, 0.0, 0.25));
  }
` + clampVelGLSL('vel') + `
  if (mirrorFlip) vel.x = -vel.x;
  o = vec4(vel, 0.0, 1.0);`);

const CUSP_DIV_FS = buildCuspMetricDiffFS('0.5 * ((vR.x - vL.x) / yC + (vT.y / yT - vB.y / yB))');

const CUSP_PRESSURE_FS = GLSL_HDR + `
uniform sampler2D uPressure;
uniform sampler2D uDivergence;
uniform vec2 uSize;
uniform float uWarmScale;
out vec4 o;
void main() {
  ivec2 ij = ivec2(gl_FragCoord.xy);
  int ny = int(uSize.y);
  if (ij.y == 0) { o = vec4(0.0, 0.0, 0.0, 1.0); return; }
  vec2 uv = gl_FragCoord.xy / uSize, h = 1.0 / uSize;
  float pC = uWarmScale * texelFetch(uPressure, ij, 0).x;
  float pL = uWarmScale * texture(uPressure, uv - vec2(h.x, 0.0)).x, pR = uWarmScale * texture(uPressure, uv + vec2(h.x, 0.0)).x;
  float pB = uWarmScale * texture(uPressure, uv - vec2(0.0, h.y)).x;
  float pT = ij.y >= ny - 1 ? pC : uWarmScale * texture(uPressure, uv + vec2(0.0, h.y)).x;
  float pJac = 0.25 * (pL + pR + pB + pT - texelFetch(uDivergence, ij, 0).x);
  o = vec4(mix(pC, pJac, 0.85), 0.0, 0.0, 1.0);
}`;

const CUSP_GRAD_SUB_FS = buildCuspMirrorFS(true,
  'uniform sampler2D uPressure;\nuniform sampler2D uVelocity;\nuniform vec2 uYRange;\n',
  `  int ny = int(uSize.y);
  vec2 uv = (vec2(ij) + 0.5) / uSize, h = 1.0 / uSize;
  float y = mix(uYRange.x, uYRange.y, uv.y);
  vec2 vel = texelFetch(uVelocity, ij, 0).xy;
  float pL = texture(uPressure, uv - vec2(h.x, 0.0)).x, pR = texture(uPressure, uv + vec2(h.x, 0.0)).x;
  float pB = ij.y <= 0 ? 0.0 : texture(uPressure, uv - vec2(0.0, h.y)).x;
  float pT = ij.y >= ny - 1 ? texelFetch(uPressure, ij, 0).x : texture(uPressure, uv + vec2(0.0, h.y)).x;
  vel = (vel - y * 0.5 * vec2(pR - pL, pT - pB)) * smoothstep(uYRange.y, uYRange.y - 0.8, y);
` + clampVelGLSL('vel') + `
  if (mirrorFlip) vel.x = -vel.x;
  o = vec4(vel, 0.0, 1.0);`);

const CUSP_ADVECT_VEL_FS = buildCuspMirrorFS(true,
  'uniform sampler2D uVelocity;\nuniform vec2 uYRange;\nuniform float uDt;\nuniform float uDissip;\n',
  `  vec2 uv = (vec2(ij) + 0.5) / uSize;
  float ySpan = uYRange.y - uYRange.x, y = uYRange.x + uv.y * ySpan;
  vec2 v0 = texelFetch(uVelocity, ij, 0).xy;
  float dx1 = clamp(0.5 * uDt * y * v0.x, -0.25, 0.25), dy1 = clamp(0.5 * uDt * y * v0.y, -0.5 * y, 0.5 * y);
  float yMid = clamp(y - dy1, uYRange.x, uYRange.y);
  vec2 vMid = texture(uVelocity, vec2(fract(uv.x - dx1), clamp((yMid - uYRange.x) / ySpan, 0.001, 0.999))).xy;
  float dx = clamp(uDt * yMid * vMid.x, -0.4, 0.4), dy = clamp(uDt * yMid * vMid.y, -0.6 * y, 0.6 * y);
  vec2 vp = texture(uVelocity, vec2(fract(uv.x - dx), clamp((clamp(y - dy, uYRange.x, uYRange.y) - uYRange.x) / ySpan, 0.001, 0.999))).xy;
  float ang = -dx / max(0.25, yMid), ca = cos(ang), sa = sin(ang);
  vec2 outV = uDissip * vec2(ca * vp.x - sa * vp.y, sa * vp.x + ca * vp.y) * smoothstep(uYRange.y, uYRange.y - 0.8, y);
` + clampVelGLSL('outV') + `
  if (mirrorFlip) outV.x = -outV.x;
  o = vec4(outV, 0.0, 1.0);`);

const CUSP_EDDY_GLSL = `
vec2 cuspStepVel(float x, float s, float y) {
  if (y >= uYRange.y) return vec2(0.0);
  vec2 vGrid = texture(uVelocity, vec2(x, clamp((y - uYRange.x) / (uYRange.y - uYRange.x), 0.001, 0.999))).xy;
  return vec2(y * vGrid.x, vGrid.y);
}
vec2 cuspTraceUv(vec2 uv, float s, float sSpan, float dir) {
  vec2 v0 = cuspStepVel(uv.x, s, exp(s));
  float dx1 = clamp(0.5 * dir * uDt * v0.x, -0.2, 0.2), ds1 = clamp(0.5 * dir * uDt * v0.y, -0.35, 0.35);
  float sMid = clamp(s + ds1, uSRange.x, uSRange.y);
  vec2 vMid = cuspStepVel(fract(uv.x + dx1), sMid, exp(sMid));
  float dx = clamp(dir * uDt * vMid.x, -0.35, 0.35), ds = clamp(dir * uDt * vMid.y, -0.6, 0.6);
  return vec2(fract(uv.x + dx), clamp((s + ds - uSRange.x) / sSpan, 0.0005, 0.9995));
}
`;

const CUSP_DYE_ADVECT_UNIFORMS = 'uniform sampler2D uVelocity;\nuniform sampler2D uDye;\nuniform vec2 uYRange;\nuniform vec2 uSRange;\nuniform float uDt;\nuniform float uDissip;\nuniform float uTime;\n';

const CUSP_ADVECT_DYE_FS = buildCuspMirrorFS(false, CUSP_DYE_ADVECT_UNIFORMS,
  `  vec2 uv = (vec2(ij) + 0.5) / uSize;
  float sSpan = uSRange.y - uSRange.x, s = uSRange.x + uv.y * sSpan;
  vec2 uvPrev = cuspTraceUv(uv, s, sSpan, -1.0);
  vec4 cur = clamp(uDissip * texture(uDye, uvPrev), vec4(0.0), vec4(1.0));
  o = cur * smoothstep(uSRange.y, uSRange.y - 0.65, s);`,
  CUSP_WRAP_IDX_GLSL + CUSP_EDDY_GLSL);

const CUSP_MACCORMACK_DYE_FS = buildCuspMirrorFS(false, 'uniform sampler2D uDyeHat;\n' + CUSP_DYE_ADVECT_UNIFORMS,
  `  vec2 uv = (vec2(ij) + 0.5) / uSize;
  float sSpan = uSRange.y - uSRange.x, s = uSRange.x + uv.y * sSpan;
  vec4 phi0 = texelFetch(uDye, ij, 0);
  vec2 uvBack = cuspTraceUv(uv, s, sSpan, -1.0), uvFwd = cuspTraceUv(uv, s, sSpan, 1.0);
  vec4 phiCorr = texelFetch(uDyeHat, ij, 0) + 0.5 * (phi0 - texture(uDyeHat, uvFwd));
  ivec2 b0 = ivec2(floor(uvBack * uSize - 0.5));
  vec4 s00 = texelFetch(uDye, wrapIdx(b0, sz), 0), s10 = texelFetch(uDye, wrapIdx(b0 + ivec2(1, 0), sz), 0);
  vec4 s01 = texelFetch(uDye, wrapIdx(b0 + ivec2(0, 1), sz), 0), s11 = texelFetch(uDye, wrapIdx(b0 + ivec2(1, 1), sz), 0);
  vec4 cur = clamp(uDissip * clamp(phiCorr, min(min(s00, s10), min(s01, s11)), max(max(s00, s10), max(s01, s11))), vec4(0.0), vec4(1.0));
  o = cur * smoothstep(uSRange.y, uSRange.y - 0.65, s);`,
  CUSP_WRAP_IDX_GLSL + CUSP_EDDY_GLSL);

export const CUSP_SHADERS = Object.freeze({
  QUAD_VS,
  CUSP_BAKE_COUPLE_FS,
  CUSP_COUPLE_VEL_FS,
  CUSP_COUPLE_DYE_FS,
  CUSP_SHIFT_FS,
  CUSP_SPLAT_VEL_FS,
  CUSP_SPLAT_DYE_FS,
  CUSP_SYNC_VEL_FS,
  CUSP_SYNC_DYE_FS,
  CUSP_CURL_FS,
  CUSP_VORTICITY_FS,
  CUSP_DIV_FS,
  CUSP_PRESSURE_FS,
  CUSP_GRAD_SUB_FS,
  CUSP_ADVECT_VEL_FS,
  CUSP_ADVECT_DYE_FS,
  CUSP_MACCORMACK_DYE_FS,
});

/** Pure math helpers (exported for unit tests). */
export function fromCuspXY(x, y) {
  const inv2y = 0.5 / Math.max(1e-9, y);
  const x2 = x * x;
  const y2 = y * y;
  return [2 * x * inv2y, (1 - x2 - y2) * inv2y, (1 + x2 + y2) * inv2y];
}

export function toCuspXY(p) {
  const den = Math.max(1e-12, p[1] + p[2]);
  const y = 1 / den;
  return [p[0] * y, y];
}

export function cuspBasis(x, y) {
  const inv2y = 0.5 / Math.max(1e-9, y);
  const x2 = x * x;
  const y2 = y * y;
  return {
    ex: [1, -x, x],
    ey: [-2 * x * inv2y, (-1 + x2 - y2) * inv2y, (-1 - x2 + y2) * inv2y],
  };
}

/**
 * Transform a domain hyperboloid tangent velocity (Poincaré orthonormal basis at z = toDisc(qDom))
 * into cusp canonical orthonormal basis (ex, ey) at (xs, ys) = toCuspXY(Finv * qDom).
 */
export function domainVelToCusp(Finv, qDom, vDom) {
  const pLoc = apply(Finv, qDom);
  const [xs, ys] = toCuspXY(pLoc);
  const z = toDisc(qDom);
  const tb = tangentBasis(z);
  const v3Dom = [
    vDom[0] * tb.e1[0] + vDom[1] * tb.e2[0],
    vDom[0] * tb.e1[1] + vDom[1] * tb.e2[1],
    vDom[0] * tb.e1[2] + vDom[1] * tb.e2[2],
  ];
  const v3Loc = apply(Finv, v3Dom);
  const { ex, ey } = cuspBasis(xs, ys);
  return { xs, ys, vx: mdot(v3Loc, ex), vy: mdot(v3Loc, ey) };
}

function wrap01(x) {
  const r = x - Math.floor(x);
  return r >= 1 || r < 0 ? 0 : r;
}

function wrapDist(a, b) {
  const d = Math.abs(wrap01(a) - wrap01(b));
  return Math.min(d, 1 - d);
}

/**
 * Create the conformal cusp fluid solver sharing `gl`, `emptyVao`, and `wallUbo` with `fluid-gl.js`.
 */
export function createFluidCuspGL(gl, { dev: devGiven = null, isPhone = false, gpuClass = '', velFmt, dyeFmt, scalarFmt, lutFmt, emptyVao, maxFoldSteps = 40, perf = null, asyncCompile = false, onReady = null }) {
  // (the solver's view of the device: the one it is handed (src/fluid-gl.js hands the view of its GL context's class),
  // and where none is handed, the view of the phone's flag and the class it is given, and no touch. Its grids and its
  // iterations are cuspBase of src/plan-fluid-parts.js, the old lines word for word)
  const dev = devGiven || deviceView({ isPhone }, gpuClass);
  const { SIM_W, SIM_H, DYE_W, DYE_H, PRESSURE_ITERS } = cuspBase(dev, {}, {});

  let perfHooks = perf || null;
  let lastFbo = null;

  // Keep parallel compilation owned by shader-compile.js when asyncCompile is enabled,
  // avoiding duplicate polling/extension state.
  const parallelExt = (!asyncCompile && typeof gl.getExtension === 'function')
    ? gl.getExtension('KHR_parallel_shader_compile')
    : null;
  const hasParallelCompile = !!(parallelExt && typeof parallelExt.COMPLETION_STATUS_KHR === 'number');

  let bakeCoupleP = null, coupleVelP = null, coupleDyeP = null, shiftP = null, splatVelP = null, splatDyeP = null;
  let syncVelP = null, syncDyeP = null, curlP = null, vorticityP = null, divP = null, pressureP = null, gradSubP = null;
  let advectVelP = null, advectDyeP = null, macCormackDyeP = null;
  const allPrograms = [];
  const stagedQueue = [];
  let progsReady = false;
  let disposed = false;
  let compileJob = null;
  let pendingDomain = null;

  const lazyCompile = (cur, fs, assign) => {
    if (cur) return cur;
    const p = compileProgramWithUniforms(gl, QUAD_VS, fs, false);
    allPrograms.push(p);
    assign(p);
    return p;
  };
  const getShiftP = () => lazyCompile(shiftP, CUSP_SHIFT_FS, (p) => { shiftP = p; });
  const getSyncVelP = () => lazyCompile(syncVelP, CUSP_SYNC_VEL_FS, (p) => { syncVelP = p; });
  const getSyncDyeP = () => lazyCompile(syncDyeP, CUSP_SYNC_DYE_FS, (p) => { syncDyeP = p; });

  const activeItems = [
    [CUSP_BAKE_COUPLE_FS, true, (p) => { bakeCoupleP = p; }],
    [CUSP_COUPLE_VEL_FS, false, (p) => { coupleVelP = p; }],
    [CUSP_COUPLE_DYE_FS, false, (p) => { coupleDyeP = p; }],
    [CUSP_SPLAT_VEL_FS, false, (p) => { splatVelP = p; }],
    [CUSP_SPLAT_DYE_FS, false, (p) => { splatDyeP = p; }],
    [CUSP_CURL_FS, false, (p) => { curlP = p; }],
    [CUSP_VORTICITY_FS, false, (p) => { vorticityP = p; }],
    [CUSP_DIV_FS, false, (p) => { divP = p; }],
    [CUSP_PRESSURE_FS, false, (p) => { pressureP = p; }],
    [CUSP_GRAD_SUB_FS, false, (p) => { gradSubP = p; }],
    [CUSP_ADVECT_VEL_FS, false, (p) => { advectVelP = p; }],
    [CUSP_ADVECT_DYE_FS, false, (p) => { advectDyeP = p; }],
    [CUSP_MACCORMACK_DYE_FS, false, (p) => { macCormackDyeP = p; }],
  ];

  if (asyncCompile) {
    // Stage/compile only the 13 active cusp programs via shaderCompile; defer
    // `shiftP`, `syncVelP`, and `syncDyeP` until a slider remap or unfused pass asks for them.
    const batchSpecs = activeItems.map(([fs, wall]) => [QUAD_VS, fs, wall ? { wall: true } : false]);
    compileJob = shaderCompile.compileBatchAsync(gl, batchSpecs, {
      label: 'Compiling cusp fluid shaders',
      priority: 2,
      isCancelled: () => disposed,
      onDone(compiled) {
        compileJob = null;
        if (disposed) return;
        for (let i = 0; i < activeItems.length; i++) activeItems[i][2](compiled[i]);
        allPrograms.push(...compiled);
        progsReady = true;
        if (pendingDomain) {
          const { domain, opts } = pendingDomain;
          pendingDomain = null;
          api.setDomain(domain, opts);
        }
        if (typeof onReady === 'function') onReady();
      },
      onError() {
        compileJob = null;
      },
    });
  } else if (hasParallelCompile) {
    // Stage active cusp programs in one driver batch and defer lazy helpers
    // (`shiftP`, `syncVelP`, `syncDyeP`) so switching to cusped surfaces never blocks.
    for (let i = 0; i < activeItems.length; i++) {
      const [fs, wall, assign] = activeItems[i];
      stagedQueue.push({ st: stageProgramSpec(gl, [QUAD_VS, fs, !!wall]), assign });
    }
  } else {
    const syncSpecs = [
      ...activeItems.map(([fs, wall]) => [QUAD_VS, fs, !!wall]),
      [QUAD_VS, CUSP_SHIFT_FS, false],
      [QUAD_VS, CUSP_SYNC_VEL_FS, false],
      [QUAD_VS, CUSP_SYNC_DYE_FS, false],
    ];
    const compiled = compileProgramBatch(gl, syncSpecs);
    for (let i = 0; i < activeItems.length; i++) activeItems[i][2](compiled[i]);
    shiftP = compiled[activeItems.length];
    syncVelP = compiled[activeItems.length + 1];
    syncDyeP = compiled[activeItems.length + 2];
    allPrograms.push(...compiled);
    progsReady = true;
  }

  const createFbo = (w, h, fmt, filterOverride = null) =>
    glCreateFbo(gl, w, h, fmt.internal, fmt.format, fmt.type, filterOverride ?? fmt.filter, [gl.REPEAT, gl.CLAMP_TO_EDGE]);
  const createDoubleFbo = (w, h, fmt) =>
    glCreateDoubleFbo(gl, w, h, fmt.internal, fmt.format, fmt.type, fmt.filter, [gl.REPEAT, gl.CLAMP_TO_EDGE]);

  // Shared scratch FBOs reused across all active cusp patches
  const curlFbo = createFbo(SIM_W, SIM_H, scalarFmt, gl.NEAREST);
  const divFbo = createFbo(SIM_W, SIM_H, scalarFmt, gl.NEAREST);
  const dyeTmpFbo = createFbo(DYE_W, DYE_H, dyeFmt);

  // Per-cusp persistent state (allocated lazily up to MAX_CUSP_PATCHES)
  const slots = [];
  function ensureSlot(idx) {
    while (slots.length <= idx) {
      slots.push({
        key: null, ideal: false, F: null, Finv: null,
        vel: createDoubleFbo(SIM_W, SIM_H, velFmt),
        dye: createDoubleFbo(DYE_W, DYE_H, dyeFmt),
        pressure: createDoubleFbo(SIM_W, SIM_H, scalarFmt),
        coupleVelLut: createFbo(SIM_W, SIM_H, lutFmt, gl.NEAREST),
        coupleDyeLut: createFbo(DYE_W, DYE_H, lutFmt, gl.NEAREST),
      });
    }
    return slots[idx];
  }

  let activeCount = 0;
  let activeSlots = [];
  let simTime = 0;
  let velFade = 0.985;
  let dyeFade = 0.9975;
  let curlStrength = 28.0;
  let viscosity = 0.5;
  const mat3Scratch = new Float32Array(9);
  const invMatsBuf = new Float32Array(MAX_CUSP_PATCHES * 9);
  const idealBuf = new Float32Array(MAX_CUSP_PATCHES);
  const splatXYVBuf = new Float32Array(MAX_CUSP_VEL_BATCH * 4);
  const splatRBuf = new Float32Array(MAX_CUSP_VEL_BATCH);
  const pktRangeBuf = new Float32Array(MAX_CUSP_DYE_PKTS * 4);
  const pktColorBuf = new Float32Array(MAX_CUSP_DYE_PKTS * 3);
  const splatXSBuf = new Float32Array(MAX_CUSP_DYE_HITS * 2);

  function blit(targetFbo, w, h) {
    drawFullscreen(gl, targetFbo, w, h, perfHooks);
    lastFbo = targetFbo;
  }

  function clearSlot(sl) {
    sl.mipDirty = true;
    gl.disable(gl.SCISSOR_TEST);
    gl.disable(gl.BLEND);
    gl.clearColor(0, 0, 0, 0);
    for (const f of [sl.vel.read, sl.vel.write, sl.dye.read, sl.dye.write, sl.pressure.read, sl.pressure.write]) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, f.fbo);
      gl.viewport(0, 0, f.w, f.h);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  function bakeCoupleLuts(sl, domain, box) {
    const wallCount = Math.min(MAX_FLUID_WALLS, domain.walls ? domain.walls.length : 0);
    gl.useProgram(bakeCoupleP.prog);
    gl.uniform1i(bakeCoupleP.u.uWallCount, wallCount);
    gl.uniform1i(bakeCoupleP.u.uMaxFoldSteps, maxFoldSteps);
    gl.uniform2f(bakeCoupleP.u.uDomCenter, box.cx, box.cy);
    gl.uniform2f(bakeCoupleP.u.uDomHalf, box.hx, box.hy);
    gl.uniformMatrix3fv(bakeCoupleP.u.uCuspF, false, toColMajor3(sl.F, mat3Scratch));

    gl.uniform2f(bakeCoupleP.u.uSize, SIM_W, SIM_H);
    gl.uniform2f(bakeCoupleP.u.uRange, CUSP_Y_MIN, CUSP_Y_MAX);
    gl.uniform1i(bakeCoupleP.u.uIsVel, 1);
    gl.uniform1f(bakeCoupleP.u.uCoupleHi, CUSP_Y_COUPLE_HI + 0.02);
    blit(sl.coupleVelLut.fbo, SIM_W, SIM_H);

    gl.uniform2f(bakeCoupleP.u.uSize, DYE_W, DYE_H);
    gl.uniform2f(bakeCoupleP.u.uRange, CUSP_S_MIN, CUSP_S_MAX);
    gl.uniform1i(bakeCoupleP.u.uIsVel, 0);
    gl.uniform1f(bakeCoupleP.u.uCoupleHi, CUSP_S_COUPLE_HI + 0.02);
    blit(sl.coupleDyeLut.fbo, DYE_W, DYE_H);
  }

  function shiftSlotX(sl, dx) {
    sl.mipDirty = true;
    const pShift = getShiftP();
    gl.useProgram(pShift.prog);
    gl.uniform1f(pShift.u.uShiftX, dx);
    for (const [dbl, w, h, isVel] of [[sl.vel, SIM_W, SIM_H, 1], [sl.dye, DYE_W, DYE_H, 0]]) {
      gl.uniform1i(pShift.u.uSrc, dbl.read.attach(0));
      gl.uniform2f(pShift.u.uSize, w, h);
      gl.uniform1i(pShift.u.uIsVel, isVel);
      blit(dbl.write.fbo, w, h);
      dbl.swap();
    }
  }

  function runSyncSlot(p, dbl, texU, w, h) {
    gl.useProgram(p.prog);
    gl.uniform1i(p.u[texU], dbl.read.attach(0));
    gl.uniform2f(p.u.uSize, w, h);
    blit(dbl.write.fbo, w, h);
    dbl.swap();
  }
  const runSyncVel = (sl) => { if (sl.ideal) runSyncSlot(getSyncVelP(), sl.vel, 'uVelocity', SIM_W, SIM_H); };
  const runSyncDye = (sl) => { if (sl.ideal) runSyncSlot(getSyncDyeP(), sl.dye, 'uDye', DYE_W, DYE_H); };

  function flushPendingCoupleBakes() {
    if (!bakeCoupleP || activeCount <= 0) return;
    let didBake = false;
    for (let i = 0; i < activeCount; i++) {
      const sl = activeSlots[i];
      if (!sl || !sl.couplePending) continue;
      if (!didBake) {
        gl.disable(gl.SCISSOR_TEST);
        gl.disable(gl.BLEND);
        gl.disable(gl.DEPTH_TEST);
        gl.disable(gl.CULL_FACE);
        gl.bindVertexArray(emptyVao);
        didBake = true;
      }
      sl.couplePending = false;
      bakeCoupleLuts(sl, sl.domainRef, sl.boxRef);
    }
  }

  function pollReady(maxLinks = 6) {
    if (asyncCompile) return progsReady && !disposed;
    if (!progsReady && stagedQueue.length > 0) {
      let linked = 0;
      for (let i = stagedQueue.length - 1; i >= 0 && linked < maxLinks; i--) {
        const item = stagedQueue[i];
        if (!gl.getProgramParameter(item.st.prog, parallelExt.COMPLETION_STATUS_KHR)) continue;
        stagedQueue.splice(i, 1);
        try {
          const p = finalizeStagedProgram(gl, item.st);
          allPrograms.push(p);
          item.assign(p);
        } catch (err) {
          cleanupStagedPrograms(gl, [item.st]);
          throw err;
        }
        linked++;
      }
      if (stagedQueue.length === 0) progsReady = true;
    }
    if (bakeCoupleP) flushPendingCoupleBakes();
    return progsReady && !disposed;
  }

  function bindCuspProg(p, w, h, sl = null, fuseFlag = undefined) {
    gl.useProgram(p.prog);
    gl.uniform2f(p.u.uSize, w, h);
    if (sl) gl.uniform1i(p.u.uIdeal, sl.ideal ? 1 : 0);
    if (fuseFlag !== undefined) gl.uniform1i(p.u.uFuseSync, fuseFlag);
    return p.u;
  }

  function flushVelSplats(sl, count, fuseFlag) {
    if (count <= 0) return;
    const u = bindCuspProg(splatVelP, SIM_W, SIM_H, sl, fuseFlag);
    gl.uniform1i(u.uTarget, sl.vel.read.attach(0));
    gl.uniform2f(u.uYRange, CUSP_Y_MIN, CUSP_Y_MAX);
    gl.uniform1i(u.uSplatCount, count);
    gl.uniform4fv(u.uSplatXYV, splatXYVBuf);
    gl.uniform1fv(u.uSplatR, splatRBuf);
    blit(sl.vel.write.fbo, SIM_W, SIM_H);
    sl.vel.swap();
    if (!fuseFlag) runSyncVel(sl);
  }

  function flushDyeSplats(sl, pktCount, fuseFlag) {
    if (pktCount <= 0) return;
    sl.mipDirty = true;
    const u = bindCuspProg(splatDyeP, DYE_W, DYE_H, sl, fuseFlag);
    gl.uniform1i(u.uTarget, sl.dye.read.attach(0));
    gl.uniform2f(u.uSRange, CUSP_S_MIN, CUSP_S_MAX);
    if (u.uTime != null) gl.uniform1f(u.uTime, simTime);
    gl.uniform1i(u.uPktCount, pktCount);
    gl.uniform4fv(u.uPktRange, pktRangeBuf);
    gl.uniform3fv(u.uPktColor, pktColorBuf);
    gl.uniform2fv(u.uSplatXS, splatXSBuf);
    blit(sl.dye.write.fbo, DYE_W, DYE_H);
    sl.dye.swap();
    if (!fuseFlag) runSyncDye(sl);
  }

  function collectHitsForSlot(sl, pkt) {
    const copies = pkt.copies || [];
    if (!copies.length) return null;
    const radius = pkt.radius || 0.14;
    const dyeRadius = pkt.dyeRadius || radius;
    const push = !pkt.inkOnly;
    const deepKind = pkt.deep ? Number(pkt.deep) : 0;
    const isDeep = deepKind > 0;
    const sVelMin = CUSP_S_MIN - 3.5 * radius;
    const sVelMax = Math.log(CUSP_Y_MAX) + 3.5 * radius;
    const sDyeMin = CUSP_S_MIN - 3.5 * dyeRadius;
    const sDyeMax = CUSP_S_MAX + 3.5 * dyeRadius;
    const velHits = [];
    const dyeHits = [];
    for (let k = 0; k < copies.length; k++) {
      const cp = copies[k];
      const pLoc = apply(sl.Finv, cp.q);
      const den = pLoc[1] + pLoc[2];
      if (!(den > 1e-9)) continue;
      const ys = 1 / den;
      const ss = Math.log(ys);
      // By Shimizu's lemma, horocycles of length 1 (s > 0) around distinct cusps are pairwise disjoint,
      // so a deep cusp well (always at s > 0.5 in its own cusp) can only belong to the cusp where ss > 0.25.
      if (isDeep && !(ss > 0.25)) continue;
      if (!(ss >= sDyeMin && ss <= sDyeMax)) continue;
      const xs = pLoc[0] * ys;
      const xu = wrap01(xs);
      const isDup = (arr) => arr.some((h) => {
        if (Math.abs(h.ss - ss) >= 0.04) return false;
        if (isDeep) return true;
        if (wrapDist(h.xu, xu) < 0.04) return true;
        if (sl.ideal && wrapDist(1 - h.xu, xu) < 0.04) return true;
        return false;
      });
      if (!isDup(dyeHits) && dyeHits.length < MAX_CUSP_SPLATS) {
        dyeHits.push({ xs: xu, xu, ss, ys });
      }
      if (push && ss >= sVelMin && ss <= sVelMax && !isDup(velHits) && velHits.length < MAX_CUSP_SPLATS) {
        const tr = domainVelToCusp(sl.Finv, cp.q, cp.v || [0, 0]);
        velHits.push({ xs: wrap01(tr.xs), xu: wrap01(tr.xs), ss, ys: tr.ys, vx: tr.vx, vy: tr.vy });
      }
    }
    return { velHits, dyeHits, radius, dyeRadius, push, deepKind, color: pkt.color || [0.3, 0.85, 0.8] };
  }

  const api = {
    count: () => (disposed || (asyncCompile && !progsReady) ? 0 : activeCount),
    isReady: (poll = false) => (!asyncCompile && poll ? pollReady() : (progsReady && !disposed)),
    pollReady,
    pressureIters: PRESSURE_ITERS,
    lastWrittenFbo: () => lastFbo,
    setPerf(p) { perfHooks = p || null; },

    setTuning(t) {
      if (!t) return;
      if (Number.isFinite(t.velFade)) velFade = t.velFade;
      if (Number.isFinite(t.dyeFade)) dyeFade = t.dyeFade;
      if (Number.isFinite(t.curl)) curlStrength = t.curl;
      if (Number.isFinite(t.viscosity)) viscosity = Math.max(0, Math.min(1, t.viscosity));
    },

    clear() {
      for (let i = 0; i < activeCount; i++) clearSlot(activeSlots[i]);
      lastFbo = null;
    },

    setDomain(domain, { preserve = false, remapM = null, box = null } = {}) {
      if (!domain || domain.kind !== 'H' || !Array.isArray(domain.cusps) || domain.cusps.length === 0) {
        pendingDomain = null;
        activeCount = 0;
        activeSlots = [];
        return;
      }
      if (asyncCompile && !progsReady) {
        pendingDomain = { domain, opts: { preserve, remapM, box } };
        return;
      }
      gl.disable(gl.SCISSOR_TEST);
      gl.disable(gl.BLEND);
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.CULL_FACE);
      gl.bindVertexArray(emptyVao);

      const cusps = domain.cusps.slice(0, MAX_CUSP_PATCHES);
      const prevByKey = new Map();
      if (preserve) {
        for (let i = 0; i < activeCount; i++) {
          const sl = activeSlots[i];
          if (sl && sl.key) prevByKey.set(sl.key, sl);
        }
      }

      const nextActive = [];
      const usedSlots = new Set();
      // First match preserved cusps to their existing FBO slots so zero copies/clears are needed!
      for (let i = 0; i < cusps.length; i++) {
        const c = cusps[i];
        const prev = prevByKey.get(c.key);
        if (prev && !usedSlots.has(prev)) {
          usedSlots.add(prev);
          // Check horizontal phase shift dx under remapM (remapM maps qNew -> qOld)
          if (remapM && prev.Finv) {
            const pNew = fromCuspXY(0, 2.0);
            const qNew = apply(c.F, pNew);
            const qOld = apply(remapM, qNew);
            const pOld = apply(prev.Finv, qOld);
            const [xOld] = toCuspXY(pOld);
            const dx = wrap01(xOld);
            if (dx > 5e-4 && 1 - dx > 5e-4) shiftSlotX(prev, dx);
          }
          prev.ideal = !!c.ideal;
          prev.F = c.F;
          prev.Finv = c.Finv;
          prev.domainRef = domain;
          prev.boxRef = box;
          if (bakeCoupleP) {
            prev.couplePending = false;
            bakeCoupleLuts(prev, domain, box);
          } else {
            prev.couplePending = true;
          }
          nextActive.push(prev);
        } else {
          nextActive.push(null);
        }
      }
      // Allocate fresh/unused slots for new cusps
      let allocIdx = 0;
      for (let i = 0; i < cusps.length; i++) {
        if (nextActive[i]) continue;
        let sl = ensureSlot(allocIdx++);
        while (usedSlots.has(sl)) sl = ensureSlot(allocIdx++);
        usedSlots.add(sl);
        const c = cusps[i];
        sl.key = c.key;
        sl.ideal = !!c.ideal;
        sl.F = c.F;
        sl.Finv = c.Finv;
        sl.domainRef = domain;
        sl.boxRef = box;
        clearSlot(sl);
        if (bakeCoupleP) {
          sl.couplePending = false;
          bakeCoupleLuts(sl, domain, box);
        } else {
          sl.couplePending = true;
        }
        nextActive[i] = sl;
      }

      activeSlots = nextActive;
      activeCount = nextActive.length;
      invMatsBuf.fill(0);
      idealBuf.fill(0);
      for (let i = 0; i < activeCount; i++) {
        const m = activeSlots[i].Finv;
        const o = i * 9;
        invMatsBuf[o] = m[0]; invMatsBuf[o + 1] = m[3]; invMatsBuf[o + 2] = m[6];
        invMatsBuf[o + 3] = m[1]; invMatsBuf[o + 4] = m[4]; invMatsBuf[o + 5] = m[7];
        invMatsBuf[o + 6] = m[2]; invMatsBuf[o + 7] = m[5]; invMatsBuf[o + 8] = m[8];
        idealBuf[i] = activeSlots[i].ideal ? 1.0 : 0.0;
      }
    },

    applySplatPacket(pkt, opts = undefined) {
      if (!activeCount || !pkt || pkt.kind !== 'H') return;
      this.applySplatBatch([pkt], opts);
    },

    applySplatBatch(queue, { useFuse = undefined, pacing = null } = {}) {
      if (!activeCount || !queue || queue.length === 0) return;
      if (!pollReady()) return;
      const fuseFlag = (useFuse !== undefined ? !!useFuse : flag('fluid.fusePasses') !== false) ? 1 : 0;
      gl.bindVertexArray(emptyVao);

      for (let ci = 0; ci < activeCount; ci++) {
        const sl = activeSlots[ci];
        const pc = pacing && pacing[ci] ? pacing[ci] : null;
        const doVel = !pc || pc.stepVel !== false;
        const doDye = !pc || pc.stepDye !== false;
        if (!doVel && !doDye) continue;
        const velScale = pc && Number.isFinite(pc.velScale) ? pc.velScale : 1;

        let vCnt = 0;
        let dPkts = 0;
        let dHits = 0;

        for (let qIdx = 0; qIdx < queue.length; qIdx++) {
          const pkt = queue[qIdx];
          if (!pkt || pkt.kind !== 'H') continue;
          const info = collectHitsForSlot(sl, pkt);
          if (!info) continue;
          const { velHits, dyeHits, radius, dyeRadius, push, deepKind, color } = info;

          if (doVel && velHits.length > 0) {
            if (vCnt + velHits.length > MAX_CUSP_VEL_BATCH) { flushVelSplats(sl, vCnt, fuseFlag); vCnt = 0; }
            for (let i = 0; i < velHits.length; i++) {
              const h = velHits[i], o4 = vCnt * 4;
              splatXYVBuf[o4] = h.xs; splatXYVBuf[o4 + 1] = h.ys;
              splatXYVBuf[o4 + 2] = h.vx * velScale; splatXYVBuf[o4 + 3] = h.vy * velScale;
              splatRBuf[vCnt++] = radius;
            }
          }
          if (doDye && dyeHits.length > 0) {
            if (dPkts >= MAX_CUSP_DYE_PKTS || dHits + dyeHits.length > MAX_CUSP_DYE_HITS) {
              flushDyeSplats(sl, dPkts, fuseFlag); dPkts = dHits = 0;
            }
            const start = dHits;
            for (let i = 0; i < dyeHits.length; i++, dHits++) {
              splatXSBuf[dHits * 2] = dyeHits[i].xs;
              splatXSBuf[dHits * 2 + 1] = dyeHits[i].ss;
            }
            const p4 = dPkts * 4, p3 = dPkts * 3;
            pktRangeBuf[p4] = start; pktRangeBuf[p4 + 1] = dHits; pktRangeBuf[p4 + 2] = dyeRadius;
            pktRangeBuf[p4 + 3] = deepKind > 0 ? 1 + deepKind : (push ? 0 : 1);
            pktColorBuf[p3] = color[0]; pktColorBuf[p3 + 1] = color[1]; pktColorBuf[p3 + 2] = color[2];
            dPkts++;
          }
        }

        if (vCnt > 0) flushVelSplats(sl, vCnt, fuseFlag);
        if (dPkts > 0) flushDyeSplats(sl, dPkts, fuseFlag);
      }
    },

    step(dt, mainVelRead, mainDyeRead, mainDyeRes, { useFuse = undefined, pressureIters = undefined, dyeAdvect = undefined, pacing = null } = {}) {
      if (!activeCount || !pollReady()) return;
      simTime += dt;
      gl.bindVertexArray(emptyVao);
      const fuse = useFuse !== undefined ? !!useFuse : flag('fluid.fusePasses') !== false;
      const fuseFlag = fuse ? 1 : 0;
      const iters = Number.isFinite(pressureIters) && pressureIters >= 1
        ? Math.min(PRESSURE_ITERS, Math.round(pressureIters))
        : PRESSURE_ITERS;
      const globalAdvMode = dyeAdvect === 'semilag' ? 'semilag' : 'maccormack';
      const vt = resolveViscosityTuning({ velFade, curl: curlStrength, viscosity, simRes: Math.max(SIM_W, SIM_H) });

      for (let ci = 0; ci < activeCount; ci++) {
        const sl = activeSlots[ci];
        const pc = pacing && pacing[ci] ? pacing[ci] : null;
        const doVel = !pc || pc.stepVel !== false;
        const doDye = !pc || pc.stepDye !== false;
        if (!doVel && !doDye) continue;

        const dtVel = pc && Number.isFinite(pc.dtVel) ? pc.dtVel : dt;
        const dtDye = pc && Number.isFinite(pc.dtDye) ? pc.dtDye : dt;
        const slotAdvMode = (pc && pc.dyeAdvect === 'semilag') ? 'semilag' : globalAdvMode;

        const bindVelStep = (p, slArg, fArg, attach0) => {
          const u = bindCuspProg(p, SIM_W, SIM_H, slArg, fArg);
          gl.uniform1i(u[attach0.k], attach0.tex.attach(0));
          if (u.uYRange != null) gl.uniform2f(u.uYRange, CUSP_Y_MIN, CUSP_Y_MAX);
          return u;
        };
        const swapVel = () => { blit(sl.vel.write.fbo, SIM_W, SIM_H); sl.vel.swap(); if (!fuse) runSyncVel(sl); };

        if (doVel) {
          const velDissip = Math.pow(vt.velFade, dtVel * 60.0);
          let u = bindVelStep(coupleVelP, sl, fuseFlag, { k: 'uCuspVel', tex: sl.vel.read });
          gl.uniform1i(u.uMainVel, mainVelRead.attach(1));
          gl.uniform1i(u.uCoupleLut, sl.coupleVelLut.attach(2));
          gl.uniform1f(u.uCoupleHi, CUSP_Y_COUPLE_HI);
          swapVel();

          bindVelStep(curlP, null, undefined, { k: 'uVelocity', tex: sl.vel.read });
          blit(curlFbo.fbo, SIM_W, SIM_H);

          u = bindVelStep(vorticityP, sl, fuseFlag, { k: 'uVelocity', tex: sl.vel.read });
          gl.uniform1i(u.uCurl, curlFbo.attach(1));
          gl.uniform1f(u.uCurlStrength, vt.curl);
          if (u.uVelSmooth != null) gl.uniform1f(u.uVelSmooth, vt.velSmooth);
          gl.uniform1f(u.uDt, dtVel);
          swapVel();

          bindVelStep(divP, null, undefined, { k: 'uVelocity', tex: sl.vel.read });
          blit(divFbo.fbo, SIM_W, SIM_H);

          u = bindCuspProg(pressureP, SIM_W, SIM_H);
          gl.uniform1i(u.uDivergence, divFbo.attach(1));
          for (let i = 0; i < iters; i++) {
            gl.uniform1i(u.uPressure, sl.pressure.read.attach(0));
            gl.uniform1f(u.uWarmScale, i === 0 ? 0.8 : 1.0);
            blit(sl.pressure.write.fbo, SIM_W, SIM_H);
            sl.pressure.swap();
          }

          u = bindVelStep(gradSubP, sl, fuseFlag, { k: 'uPressure', tex: sl.pressure.read });
          gl.uniform1i(u.uVelocity, sl.vel.read.attach(1));
          swapVel();

          u = bindVelStep(advectVelP, sl, fuseFlag, { k: 'uVelocity', tex: sl.vel.read });
          gl.uniform1f(u.uDt, dtVel);
          gl.uniform1f(u.uDissip, velDissip);
          swapVel();
        }

        if (doDye) {
          sl.mipDirty = true;
          const dyeDissip = Math.pow(dyeFade, dtDye * 60.0);
          const swapDye = () => { blit(sl.dye.write.fbo, DYE_W, DYE_H); sl.dye.swap(); };

          const uc = bindCuspProg(coupleDyeP, DYE_W, DYE_H, sl, fuseFlag);
          gl.uniform1i(uc.uCuspDye, sl.dye.read.attach(0));
          gl.uniform1i(uc.uMainDye, mainDyeRead.attach(1));
          gl.uniform1i(uc.uCoupleLut, sl.coupleDyeLut.attach(2));
          gl.uniform2f(uc.uSRange, CUSP_S_MIN, CUSP_S_MAX);
          gl.uniform1f(uc.uCoupleHi, CUSP_S_COUPLE_HI);
          gl.uniform1f(uc.uMainDyeRes, mainDyeRes);
          swapDye();

          const bindAdvDyeCommon = (p, dissip) => {
            const ua = bindCuspProg(p, DYE_W, DYE_H, sl, fuseFlag);
            gl.uniform1i(ua.uVelocity, sl.vel.read.attach(0));
            gl.uniform1i(ua.uDye, sl.dye.read.attach(1));
            gl.uniform2f(ua.uYRange, CUSP_Y_MIN, CUSP_Y_MAX);
            gl.uniform2f(ua.uSRange, CUSP_S_MIN, CUSP_S_MAX);
            gl.uniform1f(ua.uDt, dtDye);
            gl.uniform1f(ua.uDissip, dissip);
            if (ua.uTime != null) gl.uniform1f(ua.uTime, simTime);
          };

          if (slotAdvMode === 'semilag') {
            bindAdvDyeCommon(advectDyeP, dyeDissip);
            swapDye();
          } else {
            bindAdvDyeCommon(advectDyeP, 1.0);
            blit(dyeTmpFbo.fbo, DYE_W, DYE_H);
            bindAdvDyeCommon(macCormackDyeP, dyeDissip);
            gl.uniform1i(macCormackDyeP.u.uDyeHat, dyeTmpFbo.attach(2));
            swapDye();
          }

          if (!fuse) runSyncDye(sl);
        }
      }
    },

    bindBakeUniforms(u) {
      if (u.uCuspCount != null) gl.uniform1i(u.uCuspCount, activeCount);
      if (activeCount > 0 && u.uCuspInv != null) gl.uniformMatrix3fv(u.uCuspInv, false, invMatsBuf);
    },

    // A swipe can hold the solver for multiple presentations. Reuse the
    // pyramid until that cusp is written again, even at half cadence.
    displayMip(setMipFilter, enabled) {
      for (const sl of activeSlots) {
        setMipFilter(gl, sl.dye.read, enabled, sl.mipDirty);
        if (enabled) sl.mipDirty = false;
      }
    },

    bindForDisplay(u, fallbackUnit = 0) {
      if (u.uCuspCount != null) gl.uniform1i(u.uCuspCount, activeCount);
      if (u.uCuspSRange != null) gl.uniform2f(u.uCuspSRange, CUSP_S_MIN, CUSP_S_MAX);
      if (u.uCuspDyeSize != null) gl.uniform2f(u.uCuspDyeSize, DYE_W, DYE_H);
      if (activeCount > 0 && u.uCuspInv != null) gl.uniformMatrix3fv(u.uCuspInv, false, invMatsBuf);
      for (let i = 0; i < MAX_CUSP_PATCHES; i++) {
        const loc = u[`uCuspDye${i}`];
        if (loc != null) gl.uniform1i(loc, i < activeCount ? activeSlots[i].dye.read.attach(1 + i) : fallbackUnit);
      }
    },

    dispose() {
      disposed = true;
      progsReady = false;
      pendingDomain = null;
      if (compileJob) { compileJob.cancel(); compileJob = null; }
      deleteFbo(gl, curlFbo);
      deleteFbo(gl, divFbo);
      deleteFbo(gl, dyeTmpFbo);
      for (let i = 0; i < slots.length; i++) {
        const sl = slots[i];
        deleteDoubleFbo(gl, sl.vel);
        deleteDoubleFbo(gl, sl.dye);
        deleteDoubleFbo(gl, sl.pressure);
        deleteFbo(gl, sl.coupleVelLut);
        deleteFbo(gl, sl.coupleDyeLut);
      }
      slots.length = 0;
      activeSlots = [];
      activeCount = 0;
      lastFbo = null;
      for (let i = 0; i < allPrograms.length; i++) {
        if (allPrograms[i]) gl.deleteProgram(allPrograms[i].prog);
      }
      allPrograms.length = 0;
      if (stagedQueue.length > 0) {
        cleanupStagedPrograms(gl, stagedQueue.map((item) => item.st));
        stagedQueue.length = 0;
      }
    },
  };
  return api;
}
