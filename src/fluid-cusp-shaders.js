// fluid-cusp-shaders.js — the shaders of the cusps' fluid (fluid-cusp-gl.js): the coupling to the main grid, the splats, the flow's
// passes and the ink's.

import { QUAD_VS } from './gl-utils.js';
import {
  GLSL_HDR, WALL_UBO_GLSL, HYP_MINKOWSKI_GLSL, SPLAT_W_GLSL, NARROW_INK_GLSL, clampVelGLSL,
  buildCatmull5TapGLSL, inkAtGLSL, worstWallGLSL,
} from './fluid-shaders-common.js';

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

/** The flow `v` held to its greatest speed, turned over again on the mirrored half, and given out. */
const velOut = (v) => clampVelGLSL(v) + `
  if (mirrorFlip) ${v}.x = -${v}.x;
  o = vec4(${v}, 0.0, 1.0);`;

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

export const CUSP_BAKE_COUPLE_FS = GLSL_HDR + WALL_UBO_GLSL + `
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
  vec2 uvIn = zToUv(zIn, uDomCenter, uDomHalf, 0);
  if (uIsVel == 0) { o = vec4(uvIn, 0.0, 0.0); return; }
  mat3 T = Mfold * uCuspF;
  vec3 wx = T * cuspEx(x), wy = T * cuspEy(x, y), e1 = e1Vec(zIn), e2 = e2Vec(zIn);
  vec2 cs = vec2(mdot(wx, e1), mdot(wx, e2));
  float clen = length(cs);
  cs = clen > 1e-6 ? cs / clen : vec2(1.0, 0.0);
  float sigma = mdot(wy, -cs.y * e1 + cs.x * e2) >= 0.0 ? 1.0 : -1.0;
  o = vec4(sigma * uvIn.x, uvIn.y, cs.x, cs.y);
}`;

export const CUSP_COUPLE_VEL_FS = buildCuspMirrorFS(true,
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
` + velOut('outV'));

export const CUSP_COUPLE_DYE_FS = buildCuspMirrorFS(false,
  'uniform sampler2D uCuspDye;\nuniform sampler2D uMainDye;\nuniform sampler2D uCoupleLut;\nuniform vec2 uSRange;\nuniform float uCoupleHi;\nuniform float uMainDyeRes;\n',
  `  vec4 cur = texelFetch(uCuspDye, ij, 0);
  float s = mix(uSRange.x, uSRange.y, (float(ij.y) + 0.5) / uSize.y);
  if (s >= uCoupleHi) { o = cur; return; }
  float w = 1.0 - smoothstep(uSRange.x, uCoupleHi, s);
  vec4 domCol = sampleDyeCrispRect(uMainDye, texelFetch(uCoupleLut, ij, 0).xy, vec2(uMainDyeRes), 0);
  o = clamp(mix(cur, domCol, w), vec4(0.0), vec4(1.0));`,
  SAMPLE_CRISP_RECT_GLSL);

export const CUSP_SHIFT_FS = GLSL_HDR + `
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

export const CUSP_SPLAT_VEL_FS = buildCuspMirrorFS(true,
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
` + velOut('vel'));

// (uInkFlow, over uYRange, and uInkWay: the cusp's flow, and for how long it carries the ink from one lay to the next, seconds, which only a nozzle narrower than the full size asks: NARROW_INK_GLSL. `way` is in lengths of the surface, x round
// the cusp and s up it, as the line from a copy to the texel is; and so is uSplatLong, by what each copy of a narrow nozzle is longer than wide: asRound)
export const CUSP_SPLAT_DYE_FS = buildCuspMirrorFS(false,
  'uniform sampler2D uTarget;\nuniform sampler2D uInkFlow;\nuniform vec2 uYRange;\nuniform float uInkWay;\nuniform vec2 uSRange;\nuniform float uTime;\nuniform int uPktCount;\nuniform vec4 uPktRange[12];\nuniform vec3 uPktColor[12];\nuniform vec2 uSplatXS[32];\nuniform vec2 uSplatLong[32];\n',
  `  vec2 uv = (vec2(ij) + 0.5) / uSize;
  float x = uv.x, s = mix(uSRange.x, uSRange.y, uv.y);
  vec4 cur = texelFetch(uTarget, ij, 0);
  vec2 way = uInkWay > 0.0 && exp(s) < uYRange.y ? uInkWay * textureLod(uInkFlow, vec2(x, clamp((exp(s) - uYRange.x) / (uYRange.y - uYRange.x), 0.001, 0.999)), 0.0).xy : vec2(0.0);
  float minR = 0.85 * (uSRange.y - uSRange.x) / uSize.y;
  for (int p = 0; p < 12; p++) {
    if (p >= uPktCount) break;
    vec4 pr = uPktRange[p];
    int iStart = int(pr.x + 0.5), iEnd = int(pr.y + 0.5);
    float rEff = max(pr.z, minR), r2Inv = 1.0 / max(1e-9, rEff * rEff);
    float isHard = pr.w > 0.5 ? 1.0 : 0.0, cut = isHard > 0.5 ? 1.0 : 14.0, wSum = 0.0, times = inkTimes(pr.w, pr.z, rEff);
    for (int i = iStart; i < iEnd && i < 32; i++) {
      float xs = uSplatXS[i].x, ss = uSplatXS[i].y, dyTerm = 2.0 * max(0.0, cosh(s - ss) - 1.0);
      if (times > 1.0) {
        float up = 2.0 * sinh(0.5 * (s - ss)), about = exp(-0.5 * (s + ss));
        for (int mir = 0; mir < 2; mir++) {
          if (mir == 1 && uIdeal == 0) break;
          float dx0 = fract(x - (mir == 0 ? xs : 1.0 - xs) + 0.5) - 0.5; vec2 l = mir == 0 ? uSplatLong[i] : vec2(-uSplatLong[i].x, uSplatLong[i].y);
          for (int m = -2; m <= 2; m++) wSum += spotAlong(vec2(about * (dx0 + float(m)), up), way, l, r2Inv);
        }
      } else if (dyTerm * r2Inv < cut) {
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
      float alpha = clamp((1.0 - exp(-min(1.2, wSum) * (isHard > 0.5 ? 0.14 : 1.5 * times))) * smoothstep(uSRange.y, uSRange.y - 0.65, s), 0.0, 1.0);
      vec3 srcRgb = clamp(uPktColor[p], 0.0, 1.0) * alpha;
      cur = vec4(clamp(srcRgb + cur.rgb * (1.0 - alpha), 0.0, 1.0), clamp(alpha + cur.a * (1.0 - alpha), 0.0, 1.0));
    }
  }
  o = cur;`,
  SPLAT_W_GLSL + NARROW_INK_GLSL);

export const CUSP_SYNC_VEL_FS = GLSL_HDR + `
uniform sampler2D uVelocity;
uniform vec2 uSize;
out vec4 o;
void main() {
  vec2 uv = gl_FragCoord.xy / uSize;
  vec2 v0 = texture(uVelocity, uv).xy, vM = texture(uVelocity, vec2(fract(1.0 - uv.x), uv.y)).xy;
  o = vec4(0.5 * (v0 + vec2(-vM.x, vM.y)), 0.0, 1.0);
}`;

export const CUSP_SYNC_DYE_FS = GLSL_HDR + `
uniform sampler2D uDye;
uniform vec2 uSize;
out vec4 o;
void main() {
  vec2 uv = gl_FragCoord.xy / uSize;
  o = uv.x <= 0.5 ? texelFetch(uDye, ivec2(gl_FragCoord.xy), 0) : texture(uDye, vec2(fract(1.0 - uv.x), uv.y));
}`;

export const CUSP_CURL_FS = buildCuspMetricDiffFS('0.25 * ((vR.y - vL.y) - yC * (vT.x / yT - vB.x / yB))');

export const CUSP_VORTICITY_FS = buildCuspMirrorFS(true,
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
` + velOut('vel'));

export const CUSP_DIV_FS = buildCuspMetricDiffFS('0.5 * ((vR.x - vL.x) / yC + (vT.y / yT - vB.y / yB))');

export const CUSP_PRESSURE_FS = GLSL_HDR + `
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

export const CUSP_GRAD_SUB_FS = buildCuspMirrorFS(true,
  'uniform sampler2D uPressure;\nuniform sampler2D uVelocity;\nuniform vec2 uYRange;\n',
  `  int ny = int(uSize.y);
  vec2 uv = (vec2(ij) + 0.5) / uSize, h = 1.0 / uSize;
  float y = mix(uYRange.x, uYRange.y, uv.y);
  vec2 vel = texelFetch(uVelocity, ij, 0).xy;
  float pL = texture(uPressure, uv - vec2(h.x, 0.0)).x, pR = texture(uPressure, uv + vec2(h.x, 0.0)).x;
  float pB = ij.y <= 0 ? 0.0 : texture(uPressure, uv - vec2(0.0, h.y)).x;
  float pT = ij.y >= ny - 1 ? texelFetch(uPressure, ij, 0).x : texture(uPressure, uv + vec2(0.0, h.y)).x;
  vel = (vel - y * 0.5 * vec2(pR - pL, pT - pB)) * smoothstep(uYRange.y, uYRange.y - 0.8, y);
` + velOut('vel'));

export const CUSP_ADVECT_VEL_FS = buildCuspMirrorFS(true,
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
` + velOut('outV'));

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

export const CUSP_ADVECT_DYE_FS = buildCuspMirrorFS(false, CUSP_DYE_ADVECT_UNIFORMS + 'uniform int uSharp;\n',
  `  vec2 uv = (vec2(ij) + 0.5) / uSize;
  float sSpan = uSRange.y - uSRange.x, s = uSRange.x + uv.y * sSpan;
  vec2 uvPrev = cuspTraceUv(uv, s, sSpan, -1.0);
  vec4 cur = clamp(uDissip * (uSharp != 0 ? inkAt(uvPrev) : texture(uDye, uvPrev)), vec4(0.0), vec4(1.0));
  o = cur * smoothstep(uSRange.y, uSRange.y - 0.65, s);`,
  CUSP_EDDY_GLSL + inkAtGLSL('uSize'));

export const CUSP_MACCORMACK_DYE_FS = buildCuspMirrorFS(false, 'uniform sampler2D uDyeHat;\n' + CUSP_DYE_ADVECT_UNIFORMS,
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
