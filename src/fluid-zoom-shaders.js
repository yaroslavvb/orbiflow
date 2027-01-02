// fluid-zoom-shaders.js — The GLSL of a zoom window that is the same text on the plane, the hyperbolic plane and the ball:
// the noise of its fine eddies, the soft and the sharp reading of the ink, the splats' loop, the pull towards the piece's own
// ink, and the eight passes of a step (buildZoomCoreShaders). What a geometry has of its own it hands in as text.

import { GLSL_HDR, clampVelGLSL, buildCatmull5TapGLSL, inkAtGLSL } from './fluid-shaders-common.js';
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

/** The piece's flow as the mean over nine places of a box, where the window has none of its own (uVelBox: ONE_SCALE.velBox). */
export function buildZoomVelBoxGLSL(vecType, dstVar, sampleCall) {
  return `    if (uVelBox > 0.0) {
      ${dstVar} = ${vecType}(0.0);
      for (int j = -1; j <= 1; j++) {
        for (int i = -1; i <= 1; i++) ${dstVar} += ${sampleCall};
      }
      ${dstVar} /= 9.0;
    }`;
}

/** The flow of a stream function, by differences: the last lines of a function that gives the noise's curl. */
export function buildZoomCurlDiffGLSL(fnCallPrefix, coordVar, epsExpr, argSuffix, denomScale = '') {
  return `  float pL = ${fnCallPrefix}(${coordVar} - vec2(${epsExpr}, 0.0)${argSuffix});
  float pR = ${fnCallPrefix}(${coordVar} + vec2(${epsExpr}, 0.0)${argSuffix});
  float pB = ${fnCallPrefix}(${coordVar} - vec2(0.0, ${epsExpr})${argSuffix});
  float pT = ${fnCallPrefix}(${coordVar} + vec2(0.0, ${epsExpr})${argSuffix});
  return vec2(pT - pB, -(pR - pL)) / max(1e-5, 2.0 * ${epsExpr}${denomScale} * freq);`;
}

// packSplatPktMeta stores [start, end), and how many times as fast a stream's ink is laid (inkRate). Each packet has one
// dye radius shared by all of its copies. Visit only those copies, in blend order.
// `stream`: a statement that adds the i-th copy of a stream's ink to `acc` and `dom` (zStreamCopy), where the shader
// has `cell` and `back2`, and the nozzle's `inv` and `cut`; `streamVars`: what that statement keeps of the copy that
// gives most of the level, declared; `streamMid`: where that copy stands in the flow's square, from it; `streamWide`:
// the window's coarsest texel, in the length the radius is in (zStreamCoarse). `narrow`: where a jet's ink is no
// stream's (on the ball), the statement that adds the i-th copy of a nozzle narrower than the full size to wSum, and to `near`
// its level where the fluid's way comes nearest to it (zNarrowInk).
export function buildZoomSplatPktLoopGLSL({ maxPkt, maxCopy, copies, argExpr, boostScale, boostCap, stream = null, streamVars = '', streamMid = 'vec2(0.5)', streamWide = 'cell', tint = '', narrow = '' }) {
  return `  ${stream ? 'vec2 rank = vec2(0.0);\n  ' : ''}for (int p = 0; p < ${maxPkt}; p++) {
    if (p >= uPktCount) break;
    vec3 rng = uPktRange[p]; int i0 = int(rng.x + 0.5), i1 = int(rng.y + 0.5);
    vec4 colH = uPktColor[p];${tint ? `\n    ${tint}` : ''}
    float isHard = colH.w >= 0.5 ? 1.0 : 0.0, wSum = 0.0;
    int iStart = max(i0, 0), iEnd = min(i1, min(uCopyCount, ${maxCopy}));
    if (iStart >= iEnd) continue;
    float radius = max(${copies}[iStart].w, minR);
    float r2 = max(1e-9, radius * radius);${stream ? `
    if (colH.w < ${STREAM_GAIN_CUT}) {
      vec3 acc = vec3(0.0); vec4 dom = vec4(0.0, 0.0, 0.0, 1.0);
      ${streamVars}
      float times = inkTimes(-rng.z, ${copies}[iStart].w, radius);
      float inv = 1.0 / r2, coarse = zStreamCoarse(radius, ${streamWide}, times), alike = zStreamAlike(rng.z), cut = zStreamCut(radius, back2, uInkGap, uInkLate, times, alike);
      for (int i = iStart; i < iEnd; i++) { ${stream} }
      cur = zStreamInk(cur, rank, acc, dom, cut * cut * back2, cut, inv, cell, coarse, uInkFlow, ${streamMid}, 1.0, colH.rgb, ${STREAM_GAIN.toFixed(1)} - colH.w, times, alike);
      continue;
    }` : ''}${narrow ? `
    float times = inkTimes(colH.w, ${copies}[iStart].w, radius);
    if (times > 1.0) {
      float near = 0.0;
      for (int i = iStart; i < iEnd; i++) { ${narrow} }
      cur = mix(cur, vec4(clamp(colH.rgb, 0.0, 1.0), 1.0), zNarrowInk(wSum, near, times, zStreamAlike(-colH.w)));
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

/**
 * How much a window's own ink is sharpened as it is read over into its new place at the same scale, in every picture while the camera moves or a slider (`crisp`, below): next to nothing, for the cubic takes next to nothing (and with none at all it would
 * be the soft reader). With 0.55, from 16 Dec 2026 on, the edges were saw teeth after a second of scrolling. With the 0.15 of the week after a wave of 6 to 20 texels grew by one to six in a hundred from picture to picture, and nothing but the blur of a
 * plain pass of the ink held it down: where that reads sharp (inkAtGLSL) a soft side was a step after two seconds, six times as steep as it had been, with ripples beside it (Thu 31 Dec 2026, 3333 under Play at the Pixel 10's size).
 */
export const OVER_CRISP = '0.001';

/**
 * How much of the ink of a window that goes along is its own still, at a place `at` of its picture as it lay, in texels: all of it but towards the border, where it gives way to the piece's by degrees. What comes in there is the piece's ink, whose streams
 * have softer and wider sides than those that the window lays (STREAM_INK, "Alike"). With a hard edge a strip of the one stood beside a strip of the other from picture to picture, and a stream whose nozzle passed the border had a tooth to each; until
 * Thu 31 Dec 2026 the blur of a tablet's ink in motion hid them. (`wide`: over so many texels, no fewer than the window goes in a picture. `isRound`: the picture comes again to the side, and has no border there)
 */
export const OWN_AT_BORDER_GLSL = `
float ownAtBorder(vec2 at, vec2 size, float wide, bool isRound) { vec2 in2 = min(at, size - at); return smoothstep(1.5, 1.5 + wide, isRound ? in2.y : min(in2.x, in2.y)); }
`;

/** Build the 5-tap Catmull-Rom + unsharp-clamped (or 4-tap C2 cubic B-spline when crisp==0) dye sampler GLSL function. */
export function buildSampleCrispGLSL({ fnName = 'sampleDyeCrisp', domainClamp = false, fixedCrisp = null, resType = 'float' } = {}) {
  const isVec2 = resType === 'vec2';
  const maxRes = isVec2 ? 'max(vec2(1.0), res)' : 'max(1.0, res)';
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
  ${resType} eps = 0.5 / ${maxRes}, hi = 1.0 - eps;${smoothBsplineBranch}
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

/** The hyperbolic window's place on its chart, as its shaders are told it: the chart, the middle, and half of each side; and after how much of its first side its picture comes again (0: it does not). */
export const WIN_UNIFORMS_GLSL = 'uniform int uWinMode;\nuniform vec2 uWinCenter;\nuniform vec2 uWinHalf;\nuniform float uWinRound;\n';

/**
 * What tells the three windows apart in the passes below: how long a place of the window is. On the plane (no lamFn) it is
 * the same everywhere. In the other two the function lamFn gives it, from half the window's side (uHalfR) or from its place
 * on its chart (winUniforms).
 *   flat       the plane's
 *   uniforms   what lamFn reads, declared; nothing on the plane
 *   extent     what a trace reads, declared: the same, or the plane's one over the window's side
 *   lam(uv)    lamFn asked at uv
 *   trace      the lines a trace begins with: one over the window's side, and lamFn at the texel; nothing on the plane
 */
function windowMetric(lamFn, winUniforms) {
  const uniforms = winUniforms ? WIN_UNIFORMS_GLSL : lamFn ? 'uniform float uHalfR;\n' : '';
  const lam = (uv) => (winUniforms ? `${lamFn}(${uv}, uWinMode, uWinCenter, uWinHalf)` : `${lamFn}(${uv}, uHalfR)`);
  const overSide = winUniforms ? 'vec2 inv2R = 0.5 / max(vec2(1e-4), uWinHalf);' : 'float inv2R = 0.5 / max(1e-4, uHalfR);';
  return {
    flat: !lamFn,
    uniforms,
    extent: uniforms || 'uniform float uInvSpan;\n',
    lam,
    trace: lamFn ? `  ${overSide}\n  float l0 = ${lam('uv')};` : '',
  };
}

/** The name of an ivec2 that holds a grid's two sides; '' where the sides are alike and one int, uRes, says both. */
const gridSizeName = (sizeUniform) => (sizeUniform.startsWith('ivec2') ? sizeUniform.trim().split(/\s+/)[1] : '');

/**
 * A pass that asks the flow at a texel's four neighbours: the component `lr` of the left and the right one (vL, vR), `bt` of
 * those below and above (vB, vT), and off the plane how long each place is (lL, lR, lB, lT). `sum`: the lines that end it.
 */
function buildZoomStencilFS(m, commonGlsl, lr, bt, sum) {
  return `${GLSL_HDR}uniform sampler2D uVelocity;\nuniform vec2 uTexelSize;\n${m.uniforms}out vec4 o;\n${commonGlsl}void main() {
  vec2 uv = gl_FragCoord.xy * uTexelSize;
${m.flat ? `  float vL = texture(uVelocity, uv - vec2(uTexelSize.x, 0.0)).${lr}, vR = texture(uVelocity, uv + vec2(uTexelSize.x, 0.0)).${lr};
  float vB = texture(uVelocity, uv - vec2(0.0, uTexelSize.y)).${bt}, vT = texture(uVelocity, uv + vec2(0.0, uTexelSize.y)).${bt};`
    : `  float hx = uTexelSize.x, hy = uTexelSize.y; vec2 uvLo = 0.5 * uTexelSize, uvHi = vec2(1.0) - uvLo;
  float vL = texture(uVelocity, uv - vec2(hx, 0.0)).${lr}, vR = texture(uVelocity, uv + vec2(hx, 0.0)).${lr};
  float vB = texture(uVelocity, uv - vec2(0.0, hy)).${bt}, vT = texture(uVelocity, uv + vec2(0.0, hy)).${bt};
  float lL = ${m.lam('clamp(uv - vec2(hx, 0.0), uvLo, uvHi)')}, lR = ${m.lam('clamp(uv + vec2(hx, 0.0), uvLo, uvHi)')};
  float lB = ${m.lam('clamp(uv - vec2(0.0, hy), uvLo, uvHi)')}, lT = ${m.lam('clamp(uv + vec2(0.0, hy), uvLo, uvHi)')};`}
${sum}
}`;
}

function buildZoomCurlFS(m, commonGlsl) {
  const curl = m.flat
    ? '  float curl = 0.5 * ((vR - vL) - (vT - vB));'
    : `  float lC = ${m.lam('uv')};\n  float curl = 0.5 * ((lR * vR - lL * vL) - (lT * vT - lB * vB)) / (lC * lC);`;
  return buildZoomStencilFS(m, commonGlsl, 'y', 'x', `${curl}\n  o = vec4(curl, 0.0, 0.0, 1.0);`);
}

function buildZoomDivFS(m, commonGlsl) {
  const div = m.flat ? '(vR - vL) + (vT - vB)' : '(lR * vR - lL * vL) + (lT * vT - lB * vB)';
  return buildZoomStencilFS(m, commonGlsl, 'x', 'y', `  o = vec4(0.5 * (${div}), 0.0, 0.0, 1.0);`);
}

function buildZoomPressureFS(sizeUniform, damped) {
  const size = gridSizeName(sizeUniform);
  return `${GLSL_HDR}uniform sampler2D uPressure;\nuniform sampler2D uDivergence;\nuniform vec2 uTexelSize;\nuniform ${sizeUniform};\nuniform float uWarmScale;\nout vec4 o;\nvoid main() {
  ivec2 px = ivec2(gl_FragCoord.xy);
  if (px.x <= 0 || px.y <= 0 || px.x >= ${size ? size + '.x' : 'uRes'} - 1 || px.y >= ${size ? size + '.y' : 'uRes'} - 1) { o = vec4(0.0, 0.0, 0.0, 1.0); return; }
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

function buildZoomGradSubFS(m, commonGlsl) {
  return `${GLSL_HDR}uniform sampler2D uPressure;\nuniform sampler2D uVelocity;\nuniform vec2 uTexelSize;\n${m.uniforms}out vec4 o;\n${commonGlsl}void main() {
  vec2 uv = gl_FragCoord.xy * uTexelSize;
  float pL = texture(uPressure, uv - vec2(uTexelSize.x, 0.0)).x, pR = texture(uPressure, uv + vec2(uTexelSize.x, 0.0)).x;
  float pB = texture(uPressure, uv - vec2(0.0, uTexelSize.y)).x, pT = texture(uPressure, uv + vec2(0.0, uTexelSize.y)).x;
  vec2 grad = 0.5 * vec2(pR - pL, pT - pB);
  vec2 vel = texture(uVelocity, uv).xy - ${m.flat ? 'grad' : `grad / ${m.lam('uv')}`};
${CLAMP_VEL_GLSL}
  o = vec4(vel, 0.0, 1.0);
}`;
}

/** Where the flow takes a texel in a step, by the flow at the middle of the way: uvOut<suffix>, back (`-`) or on (`+`). */
function rk2TraceGLSL(m, suffix = '', sign = '-') {
  if (m.flat) {
    return `  vec2 uvMid${suffix} = clamp(uv ${sign} (0.5 * uDt * uInvSpan) * v0, uvLo, uvHi);
  vec2 vMid${suffix} = texture(uVelocity, uvMid${suffix}).xy;
  vec2 uvOut${suffix} = clamp(uv ${sign} (uDt * uInvSpan) * vMid${suffix}, uvLo, uvHi);`;
  }
  return `  vec2 uvMid${suffix} = clamp(uv ${sign} (0.5 * uDt * inv2R / l0) * v0, uvLo, uvHi);
  float lMid${suffix} = ${m.lam(`uvMid${suffix}`)};
  vec2 vMid${suffix} = texture(uVelocity, uvMid${suffix}).xy;
  vec2 uvOut${suffix} = clamp(uv ${sign} (uDt * inv2R / lMid${suffix}) * vMid${suffix}, uvLo, uvHi);`;
}

/**
 * What came in this step from beyond a hyperbolic window's border: there the piece's ink (parentCol, buildDyeAnchorBlock) is the ink. (Held to the border, all of it was read from the last texel. A few hundred times in
 * a step is as long as a part of the picture, and a stream's front went through it as a ladder of level bands.) Where that ink is a step old, as at every other step on an iPad (hypAnchorCadence), it would come in as a
 * comb of stripes, and the border's texel is read as before: uInkIn says which.
 */
const cameIn = (m, suffix = '') => (m.uniforms === WIN_UNIFORMS_GLSL ? `
    vec2 uvFree = uv - (uDt * inv2R / lMid${suffix}) * vMid${suffix};
    if (uInkIn > 0.5 && uvFree != clamp(uvFree, uvLo, uvHi)) cur = parentCol;` : '');

function buildZoomAdvectVelFS(m, commonGlsl) {
  return `${GLSL_HDR}uniform sampler2D uVelocity;\nuniform vec2 uTexelSize;\nuniform float uDt;\n${m.extent}uniform float uDissip;\nout vec4 o;\n${commonGlsl}void main() {
  vec2 uv = gl_FragCoord.xy * uTexelSize, uvLo = 0.5 * uTexelSize, uvHi = vec2(1.0) - 0.5 * uTexelSize;
${m.trace}
  vec2 v0 = texture(uVelocity, uv).xy;
${rk2TraceGLSL(m)}
  vec2 vel = uDissip * texture(uVelocity, uvOut).xy;
${CLAMP_VEL_GLSL}
  o = vec4(vel, 0.0, 1.0);
}`;
}

/**
 * On a tube's ring the window's picture comes again after one round, and the window is a little longer than that (fluid-child-plan.js, ringWindow). A texel past the round's end is the one that stands a round nearer: so the ink that flows out of
 * the picture on the one side comes in on the other. (Each side had its own way with what came in from beyond the window, and after a few seconds the two did not meet: a cut went through every stream there.)
 */
const onceRound = (m) => (m.uniforms === WIN_UNIFORMS_GLSL ? `
  if (uWinRound > 0.0) uv.x -= uWinRound * round((uv.x - 0.5) / uWinRound);` : '');

// (the two passes that carry the ink: `parentSampler` is the piece's own ink, declared, `dyeUniforms` what the anchor reads
// besides, and `anchorBody` the anchor's lines, buildDyeAnchorBlock, which stand under `anchorIf` where there is one)
const SEEP_UNIFORMS = 'uniform float uSeepRate;\nuniform float uSeepCap;\n';

// (alone, it is held to the piece's ink too, uAnchorParent, and reads its own sharp; as the first of two it reads plainly, for the second mends that: `sharpIf`. `homeward`: lines that bring a texel's place, `uv`, to the copy of it that the ink is carried at)
function buildZoomAdvectDyeFS(m, { glsl, parentSampler, dyeUniforms, homeward, sharpIf, anchorIf, anchorBody }) {
  return `${GLSL_HDR}uniform sampler2D uVelocity;\nuniform sampler2D uDye;\nuniform ${parentSampler};\nuniform vec2 uTexelSize;\nuniform float uDt;\n${m.extent}uniform float uDissip;\nuniform int uAnchorParent;\n${SEEP_UNIFORMS}${dyeUniforms}out vec4 o;\n${glsl}${inkAtGLSL('1.0 / uTexelSize')}void main() {
  vec2 uv = gl_FragCoord.xy * uTexelSize, uvLo = 0.5 * uTexelSize, uvHi = vec2(1.0) - 0.5 * uTexelSize;${onceRound(m)}${homeward}
${m.trace}
  vec2 v0 = texture(uVelocity, uv).xy;
${rk2TraceGLSL(m)}
  vec4 cur = clamp(uDissip * (${sharpIf} ? inkAt(uvOut) : texture(uDye, uvOut)), vec4(0.0), vec4(1.0));
  if (uAnchorParent != 0${anchorIf ? ` && ${anchorIf}` : ''}) {\n${anchorBody('uDye')}${cameIn(m)}\n  }
  o = cur;
}`;
}

function buildZoomMacCormackDyeFS(m, { glsl, parentSampler, dyeUniforms, anchorIf, anchorBody, sizeUniform }) {
  const anchored = anchorBody('uDyeHat') + cameIn(m, 'B');
  return `${GLSL_HDR}uniform sampler2D uVelocity;\nuniform sampler2D uDye;\nuniform sampler2D uDyeHat;\nuniform ${parentSampler};\nuniform vec2 uTexelSize;\nuniform ${sizeUniform};\nuniform float uDt;\n${m.extent}uniform float uDissip;\n${SEEP_UNIFORMS}${dyeUniforms}out vec4 o;\n${glsl}void main() {
  ivec2 ij = ivec2(gl_FragCoord.xy);
  vec2 uv = (vec2(ij) + 0.5) * uTexelSize, uvLo = 0.5 * uTexelSize, uvHi = vec2(1.0) - 0.5 * uTexelSize;${onceRound(m)}${onceRound(m) && `
  ij = ivec2(floor(uv / uTexelSize));`}
${m.trace}
  vec2 v0 = texture(uVelocity, uv).xy;
${rk2TraceGLSL(m, 'B', '-')}
${rk2TraceGLSL(m, 'F', '+')}
  vec4 phi0 = texelFetch(uDye, ij, 0), phiHat = texelFetch(uDyeHat, ij, 0);
  vec4 phiCorr = phiHat + 0.5 * (phi0 - texture(uDyeHat, uvOutF));
  ivec2 sz = ${gridSizeName(sizeUniform) || 'ivec2(uRes)'};
  ivec2 b0 = clamp(ivec2(floor(uvOutB * vec2(sz) - 0.5)), ivec2(0), sz - 2);
  vec4 s00 = texelFetch(uDye, b0, 0), s10 = texelFetch(uDye, b0 + ivec2(1, 0), 0);
  vec4 s01 = texelFetch(uDye, b0 + ivec2(0, 1), 0), s11 = texelFetch(uDye, b0 + ivec2(1, 1), 0);
  vec4 cur = clamp(uDissip * clamp(phiCorr, min(min(s00, s10), min(s01, s11)), max(max(s00, s10), max(s01, s11))), vec4(0.0), vec4(1.0));
${anchorIf ? `  if (${anchorIf}) {\n${anchored}\n  }` : anchored}
  o = cur;
}`;
}

// The flow of a window is held to the piece's own (hasParentVel), or, on the ball, to its own average: both take the average
// of a texel and four about it, and let go towards the window's border.
const VEL_SMOOTH_GLSL = 'vec2 velSmooth = 0.2 * (vel + texture(uVelocity, clamp(uv + vec2(r.x, 0.0), 0.0, 1.0)).xy + texture(uVelocity, clamp(uv - vec2(r.x, 0.0), 0.0, 1.0)).xy + texture(uVelocity, clamp(uv + vec2(0.0, r.y), 0.0, 1.0)).xy + texture(uVelocity, clamp(uv - vec2(0.0, r.y), 0.0, 1.0)).xy);';
const BORDER_WEIGHT_GLSL = '  float wEdge = 1.0 - smoothstep(0.0, 0.08, min(min(uv.x, 1.0 - uv.x), min(uv.y, 1.0 - uv.y)));';
const HOLD_TO_PARENT_GLSL = `  vec2 r = 5.0 * uTexelSize;
  ${VEL_SMOOTH_GLSL}
  vel = mix(velSmooth, parentVel, clamp(max(3.4 * uDt, uVelLock), 0.0, 0.85)) + (vel - velSmooth) * 0.992;
${BORDER_WEIGHT_GLSL}
  vel = mix(vel, parentVel, wEdge * 0.65);`;
const HOLD_TO_ITSELF_GLSL = `  if (uVelLock > 0.001) {
    vec2 r = 4.0 * uTexelSize;
    ${VEL_SMOOTH_GLSL}
    vel = mix(vel, velSmooth, clamp(uVelLock, 0.0, 0.65));
  }
${BORDER_WEIGHT_GLSL}
  vel *= (1.0 - 0.45 * wEdge);`;

/** The pass of the vortices: confinement, the noise of the fine eddies (cascadeBody gives its curl, `cn`), and the hold. */
function buildZoomVorticityCascadeFS({ glsl, uniforms, coordInit, parentVelBlock, flowRefExpr, cascadeBody, hasParentVel, postMask, lazyNeighbors }) {
  const readNbrs = `    vL = texture(uVelocity, uv - vec2(uTexelSize.x, 0.0)).xy; vR = texture(uVelocity, uv + vec2(uTexelSize.x, 0.0)).xy;
    vB = texture(uVelocity, uv - vec2(0.0, uTexelSize.y)).xy; vT = texture(uVelocity, uv + vec2(0.0, uTexelSize.y)).xy;`;
  return `${GLSL_HDR}uniform sampler2D uVelocity;\nuniform sampler2D uCurl;\nuniform sampler2D uDye;\n${uniforms}uniform vec2 uTexelSize;\nuniform vec2 uDyeTexelSize;\nuniform float uDt;\nuniform float uCurlStrength;\nuniform float uCascadeAmp;\nuniform float uVelSmooth;\nuniform float uVelLock;\nuniform float uTime;\nout vec4 o;\n${glsl}void main() {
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
${hasParentVel ? HOLD_TO_PARENT_GLSL : HOLD_TO_ITSELF_GLSL}
${postMask}
${CLAMP_VEL_GLSL}
  o = vec4(vel, 0.0, 1.0);
}`;
}

/** The eight passes of a window's step, from what the geometry has of its own. */
export function buildZoomCoreShaders({
  commonGlsl = '', extraVorticityGlsl = '', extraDyeGlsl = '', lamFn = null, winUniforms = false, sizeUniform = 'int uRes', damped = true,
  parentSampler = 'sampler2D uParentDye', extraVorticityUniforms = '', coordInit = '', parentVelBlock = '',
  flowRefExpr = 'max(length(vel), length(parentVel))', cascadeBody = '', hasParentVel = true,
  postMask = '', lazyNeighbors = false, dyeUniforms = '', homeward = '', sharpIf = 'uAnchorParent != 0', anchorIf = '', anchorBody = '',
}) {
  const m = windowMetric(lamFn, winUniforms);
  const dyeParts = { glsl: commonGlsl + extraDyeGlsl, parentSampler, dyeUniforms, homeward, sharpIf, anchorIf, anchorBody, sizeUniform };
  return {
    curl: buildZoomCurlFS(m, commonGlsl),
    vorticity: buildZoomVorticityCascadeFS({
      glsl: commonGlsl + extraVorticityGlsl, uniforms: extraVorticityUniforms, coordInit, parentVelBlock,
      flowRefExpr, cascadeBody, hasParentVel, postMask, lazyNeighbors,
    }),
    div: buildZoomDivFS(m, commonGlsl),
    pressure: buildZoomPressureFS(sizeUniform, damped),
    gradSub: buildZoomGradSubFS(m, commonGlsl),
    advectVel: buildZoomAdvectVelFS(m, commonGlsl),
    advectDye: buildZoomAdvectDyeFS(m, dyeParts),
    macCormackDye: buildZoomMacCormackDyeFS(m, dyeParts),
  };
}
