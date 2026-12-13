// fluid-shaders-common.js — Shared GLSL ES 3.00 building blocks for fluid simulation, display, sphere, cusp, and zoom shaders.

import { MAX_FLUID_WALLS } from './domain-capacity.js';
export const GLSL_HDR = `#version 300 es
precision highp float;
precision highp int;
`;

export const WALL_UBO_GLSL = `
layout(std140) uniform WallBlock {
  vec4 uWallW[${MAX_FLUID_WALLS}];
  vec4 uWallInv0[${MAX_FLUID_WALLS}];
  vec4 uWallInv1[${MAX_FLUID_WALLS}];
  vec4 uWallInv2[${MAX_FLUID_WALLS}];
};`;

export const HYP_MINKOWSKI_GLSL = `
vec3 fromDisc(vec2 z) {
  float r2 = dot(z, z);
  float k = 1.0 / max(1e-5, 1.0 - r2);
  return vec3(2.0 * z.x * k, 2.0 * z.y * k, (1.0 + r2) * k);
}
vec2 toDisc(vec3 p) {
  return p.xy / max(1.0, 1.0 + p.z);
}
vec3 e1Vec(vec2 z) {
  float r2 = dot(z, z);
  float s = 1.0 / max(1e-5, 1.0 - r2);
  return vec3(s * (1.0 + z.x * z.x - z.y * z.y), s * (2.0 * z.x * z.y), s * (2.0 * z.x));
}
vec3 e2Vec(vec2 z) {
  float r2 = dot(z, z);
  float s = 1.0 / max(1e-5, 1.0 - r2);
  return vec3(s * (2.0 * z.x * z.y), s * (1.0 - z.x * z.x + z.y * z.y), s * (2.0 * z.y));
}
float mdot(vec3 a, vec3 b) {
  return a.x * b.x + a.y * b.y - a.z * b.z;
}
vec2 uvToZ(vec2 uv, vec2 domCenter, vec2 domHalf) {
  return domCenter + (uv * 2.0 - 1.0) * domHalf;
}
vec2 zToUv(vec2 z, vec2 domCenter, vec2 domHalf) {
  return clamp((z - domCenter) / (2.0 * domHalf) + 0.5, 0.001, 0.999);
}
float lamH(vec2 uv, vec2 domCenter, vec2 domHalf) {
  vec2 z = uvToZ(uv, domCenter, domHalf);
  return 2.0 / (1.0 - min(dot(z, z), 0.985));
}`;

export const TAP_PHASE_GLSL = `
float tapPhase() {
  return fract(52.9829189 * fract(dot(gl_FragCoord.xy + 5.588238 * uTurn, vec2(0.06711056, 0.00583715))));
}`;

export function clampVelGLSL(v = 'vel') {
  return `  float sp = length(${v});
  if (!(sp >= 0.0)) ${v} = vec2(0.0);
  else if (sp > 28.0) ${v} *= 28.0 / sp;`;
}

/** Shared 5-tap Catmull-Rom weight & tap coordinate setup. */
export function buildCatmullWeightsGLSL(uvExpr = 'uv', resExpr = 'res') {
  return `  vec2 samplePos = ${uvExpr} * ${resExpr};
  vec2 texPos1 = floor(samplePos - 0.5) + 0.5;
  vec2 f = samplePos - texPos1;
  vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f));
  vec2 w1 = 1.0 + f * f * (-2.5 + 1.5 * f);
  vec2 w2 = f * (0.5 + f * (2.0 - 1.5 * f));
  vec2 w3 = f * f * (-0.5 + 0.5 * f);
  vec2 w12 = w1 + w2;
  vec2 tc0 = (texPos1 - 1.0) / ${resExpr};
  vec2 tc3 = (texPos1 + 2.0) / ${resExpr};
  vec2 tc12 = (texPos1 + w2 / max(vec2(1e-5), w12)) / ${resExpr};
  float s0 = w0.x * w12.y, s1 = w12.x * w0.y, s2 = w12.x * w12.y, s3 = w12.x * w3.y, s4 = w3.x * w12.y;`;
}

/** Full 5-tap Catmull-Rom accumulation body (with optional unsharp neighborhood clamp). */
export function buildCatmull5TapGLSL({
  uvExpr = 'uv',
  resExpr = 'res',
  prepCoords = '',
  sample = (c) => `textureLod(tex, ${c}, 0.0)`,
  c0 = 'vec2(tc0.x, tc12.y)',
  c1 = 'vec2(tc12.x, tc0.y)',
  c2 = 'tc12',
  c3 = 'vec2(tc12.x, tc3.y)',
  c4 = 'vec2(tc3.x, tc12.y)',
  sharpExpr = '',
} = {}) {
  return `${buildCatmullWeightsGLSL(uvExpr, resExpr)}${prepCoords ? `\n${prepCoords}` : ''}
  vec4 t0 = ${sample(c0)}, t1 = ${sample(c1)}, t2 = ${sample(c2)}, t3 = ${sample(c3)}, t4 = ${sample(c4)};
  vec4 resCol = (s0 * t0 + s1 * t1 + s2 * t2 + s3 * t3 + s4 * t4) / max(1e-5, s0 + s1 + s2 + s3 + s4);${sharpExpr ? `
  vec4 nbMin = min(t2, min(min(t0, t4), min(t1, t3))), nbMax = max(t2, max(max(t0, t4), max(t1, t3)));
  resCol = clamp(resCol + (${sharpExpr}) * (t2 - 0.25 * (t0 + t1 + t3 + t4)), nbMin, nbMax);` : ''}`;
}

/** Shared 8-neighbor seep accumulation block used across 2D, cusp, and spherical dye advection/seep passes. */
export function buildSeep8TapGLSL({
  outVar = 'cur',
  reachVar = 'uSeepReach',
  rateVar = 'uSeepRate',
  capVar = 'uSeepCap',
  offsetsDecl = `int s = ${reachVar}; int d = max(1, (7 * ${reachVar} + 5) / 10);`,
  tapFn,
  guard = true,
  earlyReturn = '',
  indent = '  ',
}) {
  const i1 = indent;
  const i2 = indent + '  ';
  const bodyCore = `${i2}${offsetsDecl}
${i2}vec4 sum = ${tapFn('ivec2(s, 0)')} + ${tapFn('ivec2(-s, 0)')} + ${tapFn('ivec2(0, s)')} + ${tapFn('ivec2(0, -s)')}
${i2}         + ${tapFn('ivec2(d, d)')} + ${tapFn('ivec2(-d, -d)')} + ${tapFn('ivec2(d, -d)')} + ${tapFn('ivec2(-d, d)')};
${i2}float a = 0.125 * sum.a;
${i2}if (a > 1e-4) {
${i2}  float add = min(need, ${rateVar} * a);
${i2}  ${outVar} = clamp(${outVar} + add * vec4(sum.rgb / sum.a, 1.0), vec4(0.0), vec4(1.0));
${i2}}`;
  if (earlyReturn) {
    return `${i1}float need = ${capVar} - ${outVar}.a;
${i1}if (need <= 0.0) { ${earlyReturn} }
${bodyCore.replace(new RegExp('^' + i2, 'gm'), i1)}`;
  }
  const body = `${i2}float need = ${capVar} - ${outVar}.a;\n${i2}if (need > 0.0) {\n${bodyCore}\n${i2}}`;
  return guard ? `${i1}if (${rateVar} > 0.0) {\n${body}\n${i1}}` : body;
}

/** Shared Euclidean wallpaper/frieze symmetry uniforms used across sim, display, and zoom shaders. */
export const E_SYM_MATS_GLSL = `uniform int uSymCount;
uniform vec4 uSymM[12];
uniform vec2 uSymT[12];
uniform int uFrieze;
`;

export const E_SYM_UNIFORMS_GLSL = `uniform vec4 uInv;
uniform vec2 uE1;
uniform vec2 uE2;
uniform int uSymCount;
uniform vec4 uSymM[12];
uniform vec2 uSymT[12];
uniform vec4 uSymA[12];
`;

export function blendInkIntoCurGLSL(wExpr, rgbExpr, isHardExpr, indent = '  ') {
  return `${indent}float alpha = clamp(1.0 - exp(-(${wExpr}) * (${isHardExpr} > 0.5 ? 0.14 : 1.5)), 0.0, 1.0);
${indent}vec3 srcRgb = clamp(${rgbExpr}, 0.0, 1.0) * alpha;
${indent}cur = vec4(clamp(srcRgb + cur.rgb * (1.0 - alpha), 0.0, 1.0), clamp(alpha + cur.a * (1.0 - alpha), 0.0, 1.0));`;
}

/** Disable per-fragment fixed-function state for fullscreen WebGL2 passes and bind the quad VAO. */
export function setPassStateGl(gl, vao) {
  gl.disable(gl.SCISSOR_TEST);
  gl.disable(gl.BLEND);
  gl.disable(gl.DEPTH_TEST);
  gl.disable(gl.CULL_FACE);
  if (vao) gl.bindVertexArray(vao);
}

/** Shared hyperbolic Dirichlet wall search loop & fold step against WallBlock UBO. */
export const worstWallGLSL = (fnName = 'worstWall', countExpr = 'uWallCount') => `
int ${fnName}(vec3 q${countExpr === 'wallCount' ? ', int wallCount' : ''}) {
  float bestZn = q.z * (1.0 - 1e-5);
  int best = -1;
  for (int i = 0; i < ${MAX_FLUID_WALLS}; i++) {
    if (i >= ${countExpr}) break;
    vec3 w = uWallW[i].xyz;
    float zn = q.z * w.z - q.x * w.x - q.y * w.y;
    if (zn < bestZn) { bestZn = zn; best = i; }
  }
  return best;
}`;

export const overWallXYGLSL = (fnName = 'overWall') => `
vec3 ${fnName}(vec3 q, int i) {
  vec2 qxy = uWallInv0[i].xy * q.x + uWallInv1[i].xy * q.y + uWallInv2[i].xy * q.z;
  return vec3(qxy, sqrt(1.0 + dot(qxy, qxy)));
}`;
