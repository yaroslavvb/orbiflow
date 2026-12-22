// fluid-zoom-shaders.js — The GLSL of a zoom window that is the same text on the plane, the hyperbolic plane and the ball:
// the noise of its fine eddies, the soft and the sharp reading of the ink, the splats' loop, the pull towards the piece's own
// ink, and the eight passes of a step (buildZoomCoreShaders). What a geometry has of its own it hands in as text.

import { GLSL_HDR, clampVelGLSL, buildCatmull5TapGLSL } from './fluid-shaders-common.js';
import { STREAM_GAIN, STREAM_GAIN_CUT } from './fluid-zoom-core.js';

/** Shared 2D gradient noise & 3-octave streamfunction for symmetry-equivariant curl cascades. */
export const ZOOM_NOISE_GLSL = `
vec2 zHash2(vec2 p) {
  vec2 q = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)));
  return fract(sin(q) * 43758.5453123) * 2.0 - 1.0;
}
float zGradNoise(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float a = dot(zHash2(i + vec2(0.0, 0.0)), f - vec2(0.0, 0.0));
  float b = dot(zHash2(i + vec2(1.0, 0.0)), f - vec2(1.0, 0.0));
  float c = dot(zHash2(i + vec2(0.0, 1.0)), f - vec2(0.0, 1.0));
  float d = dot(zHash2(i + vec2(1.0, 1.0)), f - vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
float zStreamRaw(vec2 q, float t) {
  return zGradNoise(q + vec2(0.14 * t, -0.09 * t))
    + 0.50 * zGradNoise(q * 2.03 + vec2(-0.22 * t, 0.17 * t) + vec2(7.3, -4.1))
    + 0.25 * zGradNoise(q * 4.07 + vec2(0.31 * t, 0.25 * t) + vec2(-11.7, 9.2));
}
`;

export function buildZoomVelBoxGLSL(vecType, dstVar, sampleCall) {
  return `    if (uVelBox > 0.0) {
      ${dstVar} = ${vecType}(0.0);
      for (int j = -1; j <= 1; j++) {
        for (int i = -1; i <= 1; i++) ${dstVar} += ${sampleCall};
      }
      ${dstVar} /= 9.0;
    }`;
}

export function buildZoomCurlDiffGLSL(fnCallPrefix, coordVar, epsExpr, argSuffix, denomScale = '') {
  return `  float pL = ${fnCallPrefix}(${coordVar} - vec2(${epsExpr}, 0.0)${argSuffix});
  float pR = ${fnCallPrefix}(${coordVar} + vec2(${epsExpr}, 0.0)${argSuffix});
  float pB = ${fnCallPrefix}(${coordVar} - vec2(0.0, ${epsExpr})${argSuffix});
  float pT = ${fnCallPrefix}(${coordVar} + vec2(0.0, ${epsExpr})${argSuffix});
  return vec2(pT - pB, -(pR - pL)) / max(1e-5, 2.0 * ${epsExpr}${denomScale} * freq);`;
}

// packSplatPktMeta stores [start, end). Each packet has one dye radius
// shared by all of its copies. Visit only those copies, in blend order.
// `stream`: a statement that adds the i-th copy of a stream's ink to `acc` and `dom` (zStreamCopy), where the shader
// has `cell` and `back2`, and the nozzle's `nz` and `cut`; `streamVars`: what that statement keeps of the copy that
// gives most of the level, declared; `streamMid`: where that copy stands in the flow's square, from it; `streamWide`:
// the window's coarsest texel, in the length the radius is in (zStreamCoarse).
export function buildZoomSplatPktLoopGLSL({ maxPkt, maxCopy, copies, argExpr, boostScale, boostCap, stream = null, streamVars = '', streamMid = 'vec2(0.5)', streamWide = 'cell' }) {
  return `  ${stream ? 'vec2 rank = vec2(0.0);\n  ' : ''}for (int p = 0; p < ${maxPkt}; p++) {
    if (p >= uPktCount) break;
    vec2 rng = uPktRange[p]; int i0 = int(rng.x + 0.5), i1 = int(rng.y + 0.5);
    vec4 colH = uPktColor[p];
    float isHard = colH.w >= 0.5 ? 1.0 : 0.0, wSum = 0.0;
    int iStart = max(i0, 0), iEnd = min(i1, min(uCopyCount, ${maxCopy}));
    if (iStart >= iEnd) continue;
    float radius = max(${copies}[iStart].w, minR);
    float r2 = max(1e-6, radius * radius);${stream ? `
    if (colH.w < ${STREAM_GAIN_CUT}) {
      vec3 acc = vec3(0.0), dom = vec3(0.0);
      vec4 nz;
      float cut;
      ${streamVars}
      float coarse = zStreamCoarse(radius, ${streamWide});
      zStreamNozzle(radius, cell, coarse, back2, uInkGap, uInkLate, nz, cut);
      for (int i = iStart; i < iEnd; i++) { ${stream} }
      cur = zStreamInk(cur, rank, acc, dom, cut * cut * back2, cut, nz, cell, coarse, uInkFlow, ${streamMid}, uv, backUv, 1.0, colH.rgb, ${STREAM_GAIN.toFixed(1)} - colH.w);
      continue;
    }` : ''}
    for (int i = iStart; i < iEnd; i++) {
      float arg = ${argExpr};
      if (isHard > 0.5) { if (arg < 1.0) wSum += 1.0 - smoothstep(0.42, 1.0, arg); }
      else wSum += arg < 14.0 ? exp(-arg) : 0.0;
    }
    cur = zBlendSplatInk(cur, min(1.2, wSum), colH, ${boostScale}, ${boostCap});
  }`;
}

/** Build the 5-tap Catmull-Rom + unsharp-clamped (or 4-tap C2 cubic B-spline when crisp==0) dye sampler GLSL function. */
export function buildSampleCrispGLSL({ fnName = 'sampleDyeCrisp', domainClamp = false, fixedCrisp = null, resType = 'float' } = {}) {
  const isVec2 = resType === 'vec2';
  const maxRes = isVec2 ? 'max(vec2(1.0), res)' : 'max(1.0, res)';
  const epsDecl = isVec2 ? `${resType} eps = 0.5 / ${maxRes}, hi = 1.0 - eps;` : `float eps = 0.5 / ${maxRes}, hi = 1.0 - eps;`;
  const epsVec = isVec2 ? 'eps' : 'vec2(eps)';
  const hiVec = isVec2 ? 'hi' : 'vec2(hi)';
  const params = domainClamp
    ? `sampler2D tex, vec2 uv, ${resType} res, int domainType, float crisp`
    : (fixedCrisp !== null ? `sampler2D tex, vec2 uv, ${resType} res` : `sampler2D tex, vec2 uv, ${resType} res, float crisp`);
  const clampEdge = domainClamp
    ? `  if (domainType == 1) { tc0.y = clamp(tc0.y, eps, hi); tc12.y = clamp(tc12.y, eps, hi); tc3.y = clamp(tc3.y, eps, hi); }
  else if (domainType == 2) { tc0 = clamp(tc0, ${epsVec}, ${hiVec}); tc12 = clamp(tc12, ${epsVec}, ${hiVec}); tc3 = clamp(tc3, ${epsVec}, ${hiVec}); }`
    : `  tc0 = clamp(tc0, ${epsVec}, ${hiVec}); tc12 = clamp(tc12, ${epsVec}, ${hiVec}); tc3 = clamp(tc3, ${epsVec}, ${hiVec});`;
  const bsplineClamp = domainClamp
    ? `    if (domainType == 1) { bh0.y = clamp(bh0.y, eps, hi); bh1.y = clamp(bh1.y, eps, hi); }
    else if (domainType == 2) { bh0 = clamp(bh0, ${epsVec}, ${hiVec}); bh1 = clamp(bh1, ${epsVec}, ${hiVec}); }`
    : `    bh0 = clamp(bh0, ${epsVec}, ${hiVec}); bh1 = clamp(bh1, ${epsVec}, ${hiVec});`;
  const smoothBsplineBranch = fixedCrisp !== null ? '' : `
  if (crisp <= 1e-4) {
    vec2 bPos = (${domainClamp ? 'uv' : `clamp(uv, ${epsVec}, ${hiVec})`}) * res;
    vec2 bIdx = floor(bPos - 0.5) + 0.5;
    vec2 bf = bPos - bIdx;
    vec2 bf2 = bf * bf, bf3 = bf2 * bf;
    vec2 bg0 = (1.0 - 3.0 * bf + 3.0 * bf2 - bf3) * (1.0 / 6.0);
    vec2 bg1 = (4.0 - 6.0 * bf2 + 3.0 * bf3) * (1.0 / 6.0);
    vec2 bg3 = bf3 * (1.0 / 6.0);
    vec2 bg01 = bg0 + bg1;
    vec2 bg23 = 1.0 - bg01;
    vec2 bh0 = (bIdx - 1.0 + bg1 / max(vec2(1e-5), bg01)) / res;
    vec2 bh1 = (bIdx + 1.0 + bg3 / max(vec2(1e-5), bg23)) / res;
${bsplineClamp}
    vec4 bs00 = textureLod(tex, vec2(bh0.x, bh0.y), 0.0);
    vec4 bs10 = textureLod(tex, vec2(bh1.x, bh0.y), 0.0);
    vec4 bs01 = textureLod(tex, vec2(bh0.x, bh1.y), 0.0);
    vec4 bs11 = textureLod(tex, vec2(bh1.x, bh1.y), 0.0);
    return clamp(mix(mix(bs00, bs10, bg23.x), mix(bs01, bs11, bg23.x), bg23.y), vec4(0.0), vec4(1.0));
  }`;
  return `
vec4 ${fnName}(${params}) {
  ${epsDecl}${smoothBsplineBranch}
` + buildCatmull5TapGLSL({
  uvExpr: domainClamp ? 'uv' : `clamp(uv, ${epsVec}, ${hiVec})`,
  resExpr: 'res',
  prepCoords: clampEdge,
  sharpExpr: fixedCrisp !== null ? fixedCrisp : 'crisp',
}) + `
  return clamp(resCol, vec4(0.0), vec4(1.0));
}
`;
}

const CLAMP_VEL_GLSL = clampVelGLSL('vel');

/** Build low-frequency parent dye anchoring + border blend GLSL block. */
export function buildDyeAnchorBlock({
  guardAndSample,
  smoothTex = 'uDye',
  blurRadius = '10.0 * uTexelSize',
  edgeWidth = '0.025',
  edgeMix = '0.25',
  postMask = '',
}) {
  return `${guardAndSample}
    vec2 r = ${blurRadius};
    vec2 rIn = 0.45 * r, rDiag = 0.70710678 * r;
    // The anchor subtracts this average every step. A negative frequency
    // response feeds ripples back into the dye. Keep more weight at the
    // centre than on both rings together, for every radius and direction.
    vec4 dyeSmooth = 0.58 * cur
      + 0.06 * (
        texture(${smoothTex}, clamp(uv + vec2(rIn.x, 0.0), 0.0, 1.0)) +
        texture(${smoothTex}, clamp(uv - vec2(rIn.x, 0.0), 0.0, 1.0)) +
        texture(${smoothTex}, clamp(uv + vec2(0.0, rIn.y), 0.0, 1.0)) +
        texture(${smoothTex}, clamp(uv - vec2(0.0, rIn.y), 0.0, 1.0))
      )
      + 0.045 * (
        texture(${smoothTex}, clamp(uv + vec2(rDiag.x, rDiag.y), 0.0, 1.0)) +
        texture(${smoothTex}, clamp(uv + vec2(-rDiag.x, rDiag.y), 0.0, 1.0)) +
        texture(${smoothTex}, clamp(uv + vec2(rDiag.x, -rDiag.y), 0.0, 1.0)) +
        texture(${smoothTex}, clamp(uv + vec2(-rDiag.x, -rDiag.y), 0.0, 1.0))
      );
    // Across an edge, even a positive blur can ask for a push past the
    // parent or away from it. Project the correction onto the segment
    // from this texel to its parent, keeping premultiplied RGBA together.
    vec4 toward = parentCol - cur;
    float pull = clamp(dot(parentCol - dyeSmooth, toward) / max(dot(toward, toward), 1e-8), 0.0, 1.0);
    cur = mix(cur, parentCol, pull * clamp(max(uAnchorRate * uDt, uDyeLock), 0.0, 0.78));
    float edgeDist = min(min(uv.x, 1.0 - uv.x), min(uv.y, 1.0 - uv.y));
    float wEdge = 1.0 - smoothstep(0.0, ${edgeWidth}, edgeDist);
    cur = mix(cur, parentCol, wEdge * ${edgeMix});
    // Bare ground soaks up thin ink, up to a cap: the dim floor of the Jets' look (jets.js, seepCap). Only the base picture
    // soaks by itself, and a window had its floor by the pull above, which at one scale is no stronger than the fading: its
    // ground stood at half the base's, and leapt when a drag took the window off. Here it soaks from the base's ink.
    float bare = uSeepCap - cur.a;
    if (uSeepRate > 0.0 && bare > 0.0 && parentCol.a > 1e-4)
      cur = clamp(cur + min(bare, uSeepRate * parentCol.a) * vec4(parentCol.rgb / parentCol.a, 1.0), vec4(0.0), vec4(1.0));${postMask ? '\n' + postMask : ''}`;
}

function buildZoomCurlFS({ commonGlsl = '', lamFn = null, winUniforms = false } = {}) {
  const metric = !!lamFn;
  const uDecl = winUniforms ? 'uniform int uWinMode;\nuniform vec2 uWinCenter;\nuniform vec2 uWinHalf;\n' : (metric ? 'uniform float uHalfR;\n' : '');
  const lCall = (uvExpr) => (winUniforms ? `${lamFn}(${uvExpr}, uWinMode, uWinCenter, uWinHalf)` : `${lamFn}(${uvExpr}, uHalfR)`);
  return `${GLSL_HDR}uniform sampler2D uVelocity;\nuniform vec2 uTexelSize;\n${uDecl}out vec4 o;\n${commonGlsl}void main() {
  vec2 uv = gl_FragCoord.xy * uTexelSize;
${metric ? `  float hx = uTexelSize.x, hy = uTexelSize.y; vec2 uvLo = 0.5 * uTexelSize, uvHi = vec2(1.0) - uvLo;
  float vL = texture(uVelocity, uv - vec2(hx, 0.0)).y, vR = texture(uVelocity, uv + vec2(hx, 0.0)).y;
  float vB = texture(uVelocity, uv - vec2(0.0, hy)).x, vT = texture(uVelocity, uv + vec2(0.0, hy)).x;
  float lL = ${lCall('clamp(uv - vec2(hx, 0.0), uvLo, uvHi)')}, lR = ${lCall('clamp(uv + vec2(hx, 0.0), uvLo, uvHi)')};
  float lB = ${lCall('clamp(uv - vec2(0.0, hy), uvLo, uvHi)')}, lT = ${lCall('clamp(uv + vec2(0.0, hy), uvLo, uvHi)')};
  float lC = ${lCall('uv')};
  float curl = 0.5 * ((lR * vR - lL * vL) - (lT * vT - lB * vB)) / (lC * lC);`
    : `  float vL = texture(uVelocity, uv - vec2(uTexelSize.x, 0.0)).y, vR = texture(uVelocity, uv + vec2(uTexelSize.x, 0.0)).y;
  float vB = texture(uVelocity, uv - vec2(0.0, uTexelSize.y)).x, vT = texture(uVelocity, uv + vec2(0.0, uTexelSize.y)).x;
  float curl = 0.5 * ((vR - vL) - (vT - vB));`}
  o = vec4(curl, 0.0, 0.0, 1.0);
}`;
}

function buildZoomDivFS({ commonGlsl = '', lamFn = null, winUniforms = false } = {}) {
  const metric = !!lamFn;
  const uDecl = winUniforms ? 'uniform int uWinMode;\nuniform vec2 uWinCenter;\nuniform vec2 uWinHalf;\n' : (metric ? 'uniform float uHalfR;\n' : '');
  const lCall = (uvExpr) => (winUniforms ? `${lamFn}(${uvExpr}, uWinMode, uWinCenter, uWinHalf)` : `${lamFn}(${uvExpr}, uHalfR)`);
  return `${GLSL_HDR}uniform sampler2D uVelocity;\nuniform vec2 uTexelSize;\n${uDecl}out vec4 o;\n${commonGlsl}void main() {
  vec2 uv = gl_FragCoord.xy * uTexelSize;
${metric ? `  float hx = uTexelSize.x, hy = uTexelSize.y; vec2 uvLo = 0.5 * uTexelSize, uvHi = vec2(1.0) - uvLo;
  float vL = texture(uVelocity, uv - vec2(hx, 0.0)).x, vR = texture(uVelocity, uv + vec2(hx, 0.0)).x;
  float vB = texture(uVelocity, uv - vec2(0.0, hy)).y, vT = texture(uVelocity, uv + vec2(0.0, hy)).y;
  float lL = ${lCall('clamp(uv - vec2(hx, 0.0), uvLo, uvHi)')}, lR = ${lCall('clamp(uv + vec2(hx, 0.0), uvLo, uvHi)')};
  float lB = ${lCall('clamp(uv - vec2(0.0, hy), uvLo, uvHi)')}, lT = ${lCall('clamp(uv + vec2(0.0, hy), uvLo, uvHi)')};
  o = vec4(0.5 * ((lR * vR - lL * vL) + (lT * vT - lB * vB)), 0.0, 0.0, 1.0);`
    : `  float vL = texture(uVelocity, uv - vec2(uTexelSize.x, 0.0)).x, vR = texture(uVelocity, uv + vec2(uTexelSize.x, 0.0)).x;
  float vB = texture(uVelocity, uv - vec2(0.0, uTexelSize.y)).y, vT = texture(uVelocity, uv + vec2(0.0, uTexelSize.y)).y;
  o = vec4(0.5 * ((vR - vL) + (vT - vB)), 0.0, 0.0, 1.0);`}
}`;
}

function buildZoomPressureFS({ sizeUniform = 'int uRes', damped = true } = {}) {
  const szName = sizeUniform.startsWith('ivec2') ? sizeUniform.trim().split(/\s+/)[1] : '';
  const boundCond = szName
    ? `px.x <= 0 || px.y <= 0 || px.x >= ${szName}.x - 1 || px.y >= ${szName}.y - 1`
    : 'px.x <= 0 || px.y <= 0 || px.x >= uRes - 1 || px.y >= uRes - 1';
  return `${GLSL_HDR}uniform sampler2D uPressure;\nuniform sampler2D uDivergence;\nuniform vec2 uTexelSize;\nuniform ${sizeUniform};\nuniform float uWarmScale;\nout vec4 o;\nvoid main() {
  ivec2 px = ivec2(gl_FragCoord.xy);
  if (${boundCond}) { o = vec4(0.0, 0.0, 0.0, 1.0); return; }
  vec2 uv = gl_FragCoord.xy * uTexelSize;
  float pL = uWarmScale * texture(uPressure, uv - vec2(uTexelSize.x, 0.0)).x;
  float pR = uWarmScale * texture(uPressure, uv + vec2(uTexelSize.x, 0.0)).x;
  float pB = uWarmScale * texture(uPressure, uv - vec2(0.0, uTexelSize.y)).x;
  float pT = uWarmScale * texture(uPressure, uv + vec2(0.0, uTexelSize.y)).x;
  float div = texelFetch(uDivergence, px, 0).x;
${damped ? `  float p = 0.25 * (pL + pR + pB + pT - div);\n  o = vec4(mix(uWarmScale * texelFetch(uPressure, px, 0).x, p, 0.85), 0.0, 0.0, 1.0);`
    : '  o = vec4(0.25 * (pL + pR + pB + pT - div), 0.0, 0.0, 1.0);'}
}`;
}

function buildZoomGradSubFS({ commonGlsl = '', lamFn = null, winUniforms = false } = {}) {
  const metric = !!lamFn;
  const uDecl = winUniforms ? 'uniform int uWinMode;\nuniform vec2 uWinCenter;\nuniform vec2 uWinHalf;\n' : (metric ? 'uniform float uHalfR;\n' : '');
  const lCall = winUniforms ? `${lamFn}(uv, uWinMode, uWinCenter, uWinHalf)` : `${lamFn}(uv, uHalfR)`;
  return `${GLSL_HDR}uniform sampler2D uPressure;\nuniform sampler2D uVelocity;\nuniform vec2 uTexelSize;\n${uDecl}out vec4 o;\n${commonGlsl}void main() {
  vec2 uv = gl_FragCoord.xy * uTexelSize;
  float pL = texture(uPressure, uv - vec2(uTexelSize.x, 0.0)).x, pR = texture(uPressure, uv + vec2(uTexelSize.x, 0.0)).x;
  float pB = texture(uPressure, uv - vec2(0.0, uTexelSize.y)).x, pT = texture(uPressure, uv + vec2(0.0, uTexelSize.y)).x;
  vec2 grad = 0.5 * vec2(pR - pL, pT - pB);
  vec2 vel = texture(uVelocity, uv).xy - ${metric ? `grad / ${lCall}` : 'grad'};
${CLAMP_VEL_GLSL}
  o = vec4(vel, 0.0, 1.0);
}`;
}

function rk2TraceGlsl(lamFn, suffix = '', sign = '-', winUniforms = false) {
  if (!lamFn) {
    return `  vec2 uvMid${suffix} = clamp(uv ${sign} (0.5 * uDt * uInvSpan) * v0, uvLo, uvHi);
  vec2 vMid${suffix} = texture(uVelocity, uvMid${suffix}).xy;
  vec2 uvOut${suffix} = clamp(uv ${sign} (uDt * uInvSpan) * vMid${suffix}, uvLo, uvHi);`;
  }
  const lCall = (uvExpr) => (winUniforms ? `${lamFn}(${uvExpr}, uWinMode, uWinCenter, uWinHalf)` : `${lamFn}(${uvExpr}, uHalfR)`);
  return `  vec2 uvMid${suffix} = clamp(uv ${sign} (0.5 * uDt * inv2R / l0) * v0, uvLo, uvHi);
  float lMid${suffix} = ${lCall(`uvMid${suffix}`)};
  vec2 vMid${suffix} = texture(uVelocity, uvMid${suffix}).xy;
  vec2 uvOut${suffix} = clamp(uv ${sign} (uDt * inv2R / lMid${suffix}) * vMid${suffix}, uvLo, uvHi);`;
}

function buildZoomAdvectVelFS({ commonGlsl = '', lamFn = null, winUniforms = false } = {}) {
  const metric = !!lamFn;
  const uDecl = winUniforms ? 'uniform int uWinMode;\nuniform vec2 uWinCenter;\nuniform vec2 uWinHalf;' : (metric ? 'float uHalfR;' : 'float uInvSpan;');
  const initInv = winUniforms
    ? `  vec2 inv2R = 0.5 / max(vec2(1e-4), uWinHalf);\n  float l0 = ${lamFn}(uv, uWinMode, uWinCenter, uWinHalf);`
    : (metric ? `  float inv2R = 0.5 / max(1e-4, uHalfR);\n  float l0 = ${lamFn}(uv, uHalfR);` : '');
  return `${GLSL_HDR}uniform sampler2D uVelocity;\nuniform vec2 uTexelSize;\nuniform float uDt;\n${winUniforms ? uDecl : `uniform ${uDecl}`}\nuniform float uDissip;\nout vec4 o;\n${commonGlsl}void main() {
  vec2 uv = gl_FragCoord.xy * uTexelSize, uvLo = 0.5 * uTexelSize, uvHi = vec2(1.0) - 0.5 * uTexelSize;
${initInv}
  vec2 v0 = texture(uVelocity, uv).xy;
${rk2TraceGlsl(lamFn, '', '-', winUniforms)}
  vec2 vel = uDissip * texture(uVelocity, uvOut).xy;
${CLAMP_VEL_GLSL}
  o = vec4(vel, 0.0, 1.0);
}`;
}

const SEEP_UNIFORMS = 'uniform float uSeepRate;\nuniform float uSeepCap;\n';

function buildZoomAdvectDyeFS({
  commonGlsl = '', extraGlsl = '', lamFn = null, winUniforms = false, parentSampler = 'sampler2D uParentDye',
  extraUniforms = '', anchorUniforms = '', anchorCond = 'uAnchorParent != 0', anchorBody = '',
} = {}) {
  const metric = !!lamFn;
  const uDecl = winUniforms ? 'uniform int uWinMode;\nuniform vec2 uWinCenter;\nuniform vec2 uWinHalf;' : `uniform ${metric ? 'float uHalfR' : 'float uInvSpan'};`;
  const initInv = winUniforms
    ? `  vec2 inv2R = 0.5 / max(vec2(1e-4), uWinHalf);\n  float l0 = ${lamFn}(uv, uWinMode, uWinCenter, uWinHalf);`
    : (metric ? `  float inv2R = 0.5 / max(1e-4, uHalfR);\n  float l0 = ${lamFn}(uv, uHalfR);` : '');
  return `${GLSL_HDR}uniform sampler2D uVelocity;\nuniform sampler2D uDye;\nuniform ${parentSampler};\nuniform vec2 uTexelSize;\nuniform float uDt;\n${uDecl}\nuniform float uDissip;\nuniform int uAnchorParent;\n${SEEP_UNIFORMS}${extraUniforms}${anchorUniforms}out vec4 o;\n${commonGlsl}${extraGlsl}void main() {
  vec2 uv = gl_FragCoord.xy * uTexelSize, uvLo = 0.5 * uTexelSize, uvHi = vec2(1.0) - 0.5 * uTexelSize;
${initInv}
  vec2 v0 = texture(uVelocity, uv).xy;
${rk2TraceGlsl(lamFn, '', '-', winUniforms)}
  vec4 cur = clamp(uDissip * texture(uDye, uvOut), vec4(0.0), vec4(1.0));
  if (${anchorCond}) {\n${anchorBody}\n  }
  o = cur;
}`;
}

function buildZoomMacCormackDyeFS({
  commonGlsl = '', extraGlsl = '', lamFn = null, winUniforms = false, parentSampler = 'sampler2D uParentDye',
  sizeUniform = 'int uRes', extraUniforms = '', anchorUniforms = '', anchorCond = null, anchorBody = '',
} = {}) {
  const metric = !!lamFn;
  const szExpr = sizeUniform.startsWith('ivec2') ? (sizeUniform.includes('uSize') ? 'uSize' : sizeUniform.split(/\s+/)[1]) : 'ivec2(uRes)';
  const anchored = anchorCond ? `  if (${anchorCond}) {\n${anchorBody}\n  }` : anchorBody;
  const uDecl = winUniforms ? 'uniform int uWinMode;\nuniform vec2 uWinCenter;\nuniform vec2 uWinHalf;' : `uniform ${metric ? 'float uHalfR' : 'float uInvSpan'};`;
  const initInv = winUniforms
    ? `  vec2 inv2R = 0.5 / max(vec2(1e-4), uWinHalf);\n  float l0 = ${lamFn}(uv, uWinMode, uWinCenter, uWinHalf);`
    : (metric ? `  float inv2R = 0.5 / max(1e-4, uHalfR);\n  float l0 = ${lamFn}(uv, uHalfR);` : '');
  return `${GLSL_HDR}uniform sampler2D uVelocity;\nuniform sampler2D uDye;\nuniform sampler2D uDyeHat;\nuniform ${parentSampler};\nuniform vec2 uTexelSize;\nuniform ${sizeUniform};\nuniform float uDt;\n${uDecl}\nuniform float uDissip;\n${SEEP_UNIFORMS}${extraUniforms}${anchorUniforms}out vec4 o;\n${commonGlsl}${extraGlsl}void main() {
  ivec2 ij = ivec2(gl_FragCoord.xy);
  vec2 uv = (vec2(ij) + 0.5) * uTexelSize, uvLo = 0.5 * uTexelSize, uvHi = vec2(1.0) - 0.5 * uTexelSize;
${initInv}
  vec2 v0 = texture(uVelocity, uv).xy;
${rk2TraceGlsl(lamFn, 'B', '-', winUniforms)}
${rk2TraceGlsl(lamFn, 'F', '+', winUniforms)}
  vec4 phi0 = texelFetch(uDye, ij, 0), phiHat = texelFetch(uDyeHat, ij, 0);
  vec4 phiCorr = phiHat + 0.5 * (phi0 - texture(uDyeHat, uvOutF));
  ivec2 sz = ${szExpr};
  ivec2 b0 = clamp(ivec2(floor(uvOutB * vec2(sz) - 0.5)), ivec2(0), sz - 2);
  vec4 s00 = texelFetch(uDye, b0, 0), s10 = texelFetch(uDye, b0 + ivec2(1, 0), 0);
  vec4 s01 = texelFetch(uDye, b0 + ivec2(0, 1), 0), s11 = texelFetch(uDye, b0 + ivec2(1, 1), 0);
  vec4 cur = clamp(uDissip * clamp(phiCorr, min(min(s00, s10), min(s01, s11)), max(max(s00, s10), max(s01, s11))), vec4(0.0), vec4(1.0));
${anchored}
  o = cur;
}`;
}

function buildZoomVorticityCascadeFS({
  commonGlsl = '', extraGlsl = '', extraUniforms = '', coordInit = '',
  parentVelBlock = '', flowRefExpr = 'max(length(vel), length(parentVel))',
  cascadeBody = '', hasParentVel = true, postMask = '', lazyNeighbors = false,
} = {}) {
  const readNbrs = `    vL = texture(uVelocity, uv - vec2(uTexelSize.x, 0.0)).xy; vR = texture(uVelocity, uv + vec2(uTexelSize.x, 0.0)).xy;
    vB = texture(uVelocity, uv - vec2(0.0, uTexelSize.y)).xy; vT = texture(uVelocity, uv + vec2(0.0, uTexelSize.y)).xy;`;
  const anchorVelBlock = hasParentVel
    ? `  vec2 r = 5.0 * uTexelSize;
  vec2 velSmooth = 0.2 * (vel + texture(uVelocity, clamp(uv + vec2(r.x, 0.0), 0.0, 1.0)).xy + texture(uVelocity, clamp(uv - vec2(r.x, 0.0), 0.0, 1.0)).xy + texture(uVelocity, clamp(uv + vec2(0.0, r.y), 0.0, 1.0)).xy + texture(uVelocity, clamp(uv - vec2(0.0, r.y), 0.0, 1.0)).xy);
  vel = mix(velSmooth, parentVel, clamp(max(3.4 * uDt, uVelLock), 0.0, 0.85)) + (vel - velSmooth) * 0.992;
  float wEdge = 1.0 - smoothstep(0.0, 0.08, min(min(uv.x, 1.0 - uv.x), min(uv.y, 1.0 - uv.y)));
  vel = mix(vel, parentVel, wEdge * 0.65);`
    : `  if (uVelLock > 0.001) {
    vec2 r = 4.0 * uTexelSize;
    vec2 velSmooth = 0.2 * (vel + texture(uVelocity, clamp(uv + vec2(r.x, 0.0), 0.0, 1.0)).xy + texture(uVelocity, clamp(uv - vec2(r.x, 0.0), 0.0, 1.0)).xy + texture(uVelocity, clamp(uv + vec2(0.0, r.y), 0.0, 1.0)).xy + texture(uVelocity, clamp(uv - vec2(0.0, r.y), 0.0, 1.0)).xy);
    vel = mix(vel, velSmooth, clamp(uVelLock, 0.0, 0.65));
  }
  float wEdge = 1.0 - smoothstep(0.0, 0.08, min(min(uv.x, 1.0 - uv.x), min(uv.y, 1.0 - uv.y)));
  vel *= (1.0 - 0.45 * wEdge);`;

  return `${GLSL_HDR}uniform sampler2D uVelocity;\nuniform sampler2D uCurl;\nuniform sampler2D uDye;\n${extraUniforms}uniform vec2 uTexelSize;\nuniform vec2 uDyeTexelSize;\nuniform float uDt;\nuniform float uCurlStrength;\nuniform float uCascadeAmp;\nuniform float uVelSmooth;\nuniform float uVelLock;\nuniform float uTime;\nout vec4 o;\n${commonGlsl}${extraGlsl}void main() {
  vec2 uv = gl_FragCoord.xy * uTexelSize;
${coordInit}
  vec2 vel = texture(uVelocity, uv).xy;
  float cC = texture(uCurl, uv).x;
  float cL = abs(texture(uCurl, uv - vec2(uTexelSize.x, 0.0)).x), cR = abs(texture(uCurl, uv + vec2(uTexelSize.x, 0.0)).x);
  float cB = abs(texture(uCurl, uv - vec2(0.0, uTexelSize.y)).x), cT = abs(texture(uCurl, uv + vec2(0.0, uTexelSize.y)).x);
  vec2 grad = 0.5 * vec2(cR - cL, cT - cB);
  float gLen = length(grad);
  vec2 nrm = gLen > 1e-5 ? grad / gLen : vec2(0.0);
  vec2 confDelta = vec2(nrm.y, -nrm.x) * (uCurlStrength * cC * uDt);
  float maxStep = max(0.45, length(vel) * 0.30);
  float cLen = length(confDelta);
  if (cLen > maxStep) confDelta *= maxStep / cLen;
  bool needCascade = uCascadeAmp > 0.0;
${parentVelBlock}
${lazyNeighbors ? `  vec2 vL = vec2(0.0), vR = vec2(0.0), vB = vec2(0.0), vT = vec2(0.0);
  if (needCascade || uVelSmooth > 1e-4) {\n${readNbrs}\n  }
  vec2 cascadeDelta = vec2(0.0);
  if (needCascade) {` : `  vec2 vL, vR, vB, vT;\n${readNbrs}\n  vec2 cascadeDelta = vec2(0.0);`}
    float shear = 0.5 * (length(vR - vL) + length(vT - vB));
    vec4 dC = texture(uDye, uv);
    vec4 dL = texture(uDye, uv - vec2(uDyeTexelSize.x * 2.0, 0.0)), dR = texture(uDye, uv + vec2(uDyeTexelSize.x * 2.0, 0.0));
    vec4 dB = texture(uDye, uv - vec2(0.0, uDyeTexelSize.y * 2.0)), dT = texture(uDye, uv + vec2(0.0, uDyeTexelSize.y * 2.0));
    float dyeGrad = 0.5 * (length(dR.rgb - dL.rgb) + length(dT.rgb - dB.rgb) + abs(dR.a - dL.a) + abs(dT.a - dB.a));
    float flowRef = ${flowRefExpr};
    float activity = max(smoothstep(0.012, 0.22, shear * 1.4 + dyeGrad * 1.3), 0.45 * smoothstep(0.03, 0.16, dC.a) * smoothstep(0.08, 0.85, flowRef));
    if (activity > 0.005${lazyNeighbors ? '' : ' && needCascade'} && flowRef > 0.04) {
${cascadeBody}
      cascadeDelta = cn * (activity * uCascadeAmp * clamp(flowRef, 0.35, 3.2) * uDt);
      float cl = length(cascadeDelta);
      if (cl > maxStep) cascadeDelta *= maxStep / cl;
    }
${lazyNeighbors ? '  }' : ''}
  vel += confDelta + cascadeDelta;
  if (uVelSmooth > 1e-4) vel = mix(vel, 0.25 * (vL + vR + vB + vT), clamp(uVelSmooth, 0.0, 0.25));
${anchorVelBlock}
${postMask}
${CLAMP_VEL_GLSL}
  o = vec4(vel, 0.0, 1.0);
}`;
}

export function buildZoomCoreShaders({
  commonGlsl = '', extraVorticityGlsl = '', extraDyeGlsl = '', lamFn = null, winUniforms = false, sizeUniform = 'int uRes', damped = true,
  parentSampler = 'sampler2D uParentDye', extraVorticityUniforms = '', coordInit = '', parentVelBlock = '',
  flowRefExpr = 'max(length(vel), length(parentVel))', cascadeBody = '', hasParentVel = true,
  postMask = '', lazyNeighbors = false, extraDyeUniforms = '', anchorUniforms = '',
  anchorCond = 'uAnchorParent != 0', anchorBody = '',
}) {
  return {
    curl: buildZoomCurlFS({ commonGlsl, lamFn, winUniforms }),
    vorticity: buildZoomVorticityCascadeFS({
      commonGlsl, extraGlsl: extraVorticityGlsl, extraUniforms: extraVorticityUniforms, coordInit, parentVelBlock,
      flowRefExpr, cascadeBody, hasParentVel, postMask, lazyNeighbors,
    }),
    div: buildZoomDivFS({ commonGlsl, lamFn, winUniforms }),
    pressure: buildZoomPressureFS({ sizeUniform, damped }),
    gradSub: buildZoomGradSubFS({ commonGlsl, lamFn, winUniforms }),
    advectVel: buildZoomAdvectVelFS({ commonGlsl, lamFn, winUniforms }),
    advectDye: buildZoomAdvectDyeFS({
      commonGlsl, extraGlsl: extraDyeGlsl, lamFn, winUniforms, parentSampler,
      extraUniforms: extraDyeUniforms, anchorUniforms, anchorCond, anchorBody: anchorBody('uDye'),
    }),
    macCormackDye: buildZoomMacCormackDyeFS({
      commonGlsl, extraGlsl: extraDyeGlsl, lamFn, winUniforms, parentSampler, sizeUniform,
      extraUniforms: extraDyeUniforms, anchorUniforms,
      anchorCond: anchorCond === 'uAnchorParent != 0' ? null : anchorCond.replace('uAnchorParent != 0 && ', ''),
      anchorBody: anchorBody('uDyeHat'),
    }),
  };
}
