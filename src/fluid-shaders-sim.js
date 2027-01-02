// fluid-shaders-sim.js — The passes of a step of the fluid on the piece's own pictures: the flow's (curl, vortices, pressure, its
// carrying of itself) and the ink's (carried in one pass, or by MacCormack in two; and the ground's soaking). The folding of
// the piece is fluid-shaders-fold.js's, and the splats are fluid-shaders-splat.js's.

import { MAX_FLUID_WALLS } from './domain-capacity.js';
import {
  GLSL_HDR, HYP_MINKOWSKI_GLSL, clampVelGLSL, inkAtGLSL, buildSeep8TapGLSL, ROSETTE_GLSL, COLOR_TWIST_GLSL, FOLD_DYE_GLSL,
  SIM_GRID_UNIFORMS_GLSL, unrotateSimVelGLSL,
} from './fluid-shaders-common.js';
export { BAKE_FOLD_LUT_FS, REMAP_FS, SYNC_VEL_FS, SYNC_DYE_FS } from './fluid-shaders-fold.js';
export {
  MAX_SPLAT_COPIES, MAX_BATCH_COPIES, MAX_BATCH_JETS, SPLAT_VEL_FS, SPLAT_DYE_FS, BATCH_SPLAT_VEL_FS, BATCH_SPLAT_DYE_FS,
} from './fluid-shaders-splat.js';
export { SPARK_N, SPARK_EMITTERS, SPECK_N } from './fluid-shaders-sparks.js';
export { MAX_FLUID_WALLS, COLOR_TWIST_GLSL };

// A texel of the piece's pictures by its number: round the lattice's cell on the plane, held to the border on the disc.
const SAMPLE_IDX_GLSL = `
ivec2 sampleIdx(ivec2 c, int mode, int frieze, int res) {
  if (mode == 1) {
    int x = c.x - res * int(floor(float(c.x) / float(res)));
    int y = frieze != 0 ? clamp(c.y, 0, res - 1) : (c.y - res * int(floor(float(c.y) / float(res))));
    return ivec2(x, y);
  }
  return clamp(c, ivec2(0), ivec2(res - 1));
}`;

// A flow's main() begins: where the table of the fold says that the texel is another's copy (isFolded), that one's place is asked.
const FOLD_SIM_PREAMBLE_GLSL = `
  ivec2 ij = ivec2(gl_FragCoord.xy);
  vec2 uv = gl_FragCoord.xy / float(uRes);
  bool isFolded = false;
  vec4 fSim = vec4(0.0);
  if (uFuseSync != 0) {
    fSim = texelFetch(uFoldSim, ij, 0);
    if (fSim.x < -1.5) { o = vec4(0.0, 0.0, 0.0, 1.0); return; }
    if (dot(fSim.zw, fSim.zw) >= 0.25) { isFolded = true; uv = vec2(abs(fSim.x), fSim.y); }
  }`;

const SIM_INV_UNIFORMS_GLSL = SIM_GRID_UNIFORMS_GLSL + `\nuniform vec4 uInv;`;

// What the two passes are told that carry the ink.
const DYE_STEP_UNIFORMS_GLSL = `uniform sampler2D uVelocity;
uniform sampler2D uDye;
uniform sampler2D uFoldDye;
uniform int uFuseSync;
` + SIM_INV_UNIFORMS_GLSL + `
uniform int uFrieze;
uniform float uDt;
uniform float uDissip;
uniform float uSeepRate;
uniform float uSeepCap;
uniform int uSeepReach;
// (1: a surface's own piece, whose ink ends at a round edge about its middle; 2: a piece of several copies, "Time + Color",
// whose ink ends where the display's veil does, at one distance from the cuff on every copy: fluid-veil.js)
uniform int uHasFunnel;
uniform sampler2D uVeil;`;

// The picture `tex` at the texel's four neighbours: <p>L, <p>R, <p>B, <p>T.
const nbr4GLSL = (type, p, tex, swiz, wrap = v => v) => `
  ${type} ${p}L = ${wrap(`texture(${tex}, uv - vec2(h, 0.0))${swiz}`)};
  ${type} ${p}R = ${wrap(`texture(${tex}, uv + vec2(h, 0.0))${swiz}`)};
  ${type} ${p}B = ${wrap(`texture(${tex}, uv - vec2(0.0, h))${swiz}`)};
  ${type} ${p}T = ${wrap(`texture(${tex}, uv + vec2(0.0, h))${swiz}`)};`;

// … and how long the disc's unit is at each of them. (At the side of a sheet's square, fluid-sheets.js, that is a place of the next one: no texel of the piece's own is there, and what is worked out at another is not read.)
const LAMH_4NBR_GLSL = `
    vec2 uvLo = vec2(0.5 * h), uvHi = vec2(1.0 - 0.5 * h);
    float lL = lamH(clamp(uv - vec2(h, 0.0), uvLo, uvHi), uDomCenter, uDomHalf);
    float lR = lamH(clamp(uv + vec2(h, 0.0), uvLo, uvHi), uDomCenter, uDomHalf);
    float lB = lamH(clamp(uv - vec2(0.0, h), uvLo, uvHi), uDomCenter, uDomHalf);
    float lT = lamH(clamp(uv + vec2(0.0, h), uvLo, uvHi), uDomCenter, uDomHalf);`;

// The curl's and the divergence's program begin alike: the flow at the texel's four neighbours (vL, vR, vB, vT).
const FLOW_STENCIL_HEAD_GLSL = GLSL_HDR + `
uniform sampler2D uVelocity;
` + SIM_INV_UNIFORMS_GLSL + `
out vec4 o;` + HYP_MINKOWSKI_GLSL + `
void main() {
  vec2 uv = gl_FragCoord.xy / float(uRes);
  float h = 1.0 / float(uRes);` + nbr4GLSL('vec2', 'v', 'uVelocity', '.xy');

// How the flow turns at a place: its curl.
export const CURL_FS = FLOW_STENCIL_HEAD_GLSL + `
  float curl;
  if (uMode == 1) {
    vec2 dvdu = 0.5 * (vR - vL), dvdv = 0.5 * (vT - vB);
    curl = (uInv.x * dvdu.y + uInv.z * dvdv.y) - (uInv.y * dvdu.x + uInv.w * dvdv.x);
  } else {` + LAMH_4NBR_GLSL + `
    float lC = lamH(uv, uDomCenter, uDomHalf);
    float avgH = 0.5 * (uDomHalf.x + uDomHalf.y);
    curl = 0.5 * ((avgH / max(1e-4, uDomHalf.x)) * (lR * vR.y - lL * vL.y) - (avgH / max(1e-4, uDomHalf.y)) * (lT * vT.x - lB * vB.x)) / (lC * lC);
  }
  o = vec4(curl, 0.0, 0.0, 1.0);
}`;

// The vortices kept from dying away: a push round the places where the flow turns most.
export const VORTICITY_FS = GLSL_HDR + `
uniform sampler2D uVelocity;
uniform sampler2D uCurl;
uniform sampler2D uFoldSim;
uniform int uMode;
uniform int uRes;
uniform int uFuseSync;
uniform vec2 uDomHalf;
uniform vec4 uInv;
uniform float uCurlStrength;
uniform float uVelSmooth;
uniform float uDt;
out vec4 o;
void main() {` + FOLD_SIM_PREAMBLE_GLSL + `
  float h = 1.0 / float(uRes);
  float cC = texture(uCurl, uv).x;` + nbr4GLSL('float', 'c', 'uCurl', '.x', v => `abs(${v})`) + `
  vec2 g = 0.5 * vec2(cR - cL, cT - cB);
  float avgH = 0.5 * (uDomHalf.x + uDomHalf.y);
  vec2 grad = uMode == 1
    ? vec2(uInv.x * g.x + uInv.z * g.y, uInv.y * g.x + uInv.w * g.y)
    : g * vec2(avgH / max(1e-4, uDomHalf.x), avgH / max(1e-4, uDomHalf.y));
  vec2 force = vec2(grad.y, -grad.x);
  float len = length(force);
  force = (len > 1e-6 ? force / len : vec2(0.0)) * (uCurlStrength * cC * uDt);
  vec2 vel = texture(uVelocity, uv).xy + force;
  if (uVelSmooth > 1e-4) {
    vec2 vL = texture(uVelocity, uv - vec2(h, 0.0)).xy;
    vec2 vR = texture(uVelocity, uv + vec2(h, 0.0)).xy;
    vec2 vB = texture(uVelocity, uv - vec2(0.0, h)).xy;
    vec2 vT = texture(uVelocity, uv + vec2(0.0, h)).xy;
    vel = mix(vel, 0.25 * (vL + vR + vB + vT), clamp(uVelSmooth, 0.0, 0.25));
  }
` + clampVelGLSL('vel') + unrotateSimVelGLSL('vel') + `
  o = vec4(vel, 0.0, 1.0);
}`;

// How the flow gathers at a place, or parts: its divergence.
export const DIVERGENCE_FS = FLOW_STENCIL_HEAD_GLSL + `
  float div;
  if (uMode == 1) {
    float uL = uInv.x * vL.x + uInv.y * vL.y, uR = uInv.x * vR.x + uInv.y * vR.y;
    float vBv = uInv.z * vB.x + uInv.w * vB.y, vTv = uInv.z * vT.x + uInv.w * vT.y;
    div = 0.5 * ((uR - uL) + (vTv - vBv));
  } else {` + LAMH_4NBR_GLSL + `
    float avgH = 0.5 * (uDomHalf.x + uDomHalf.y);
    div = 0.5 * ((avgH / max(1e-4, uDomHalf.x)) * (lR * vR.x - lL * vL.x) + (avgH / max(1e-4, uDomHalf.y)) * (lT * vT.y - lB * vB.y));
  }
  o = vec4(div, 0.0, 0.0, 1.0);
}`;

// A part of the pressure of the step before, for this one to begin from.
export const CLEAR_PRESSURE_FS = GLSL_HDR + `
uniform sampler2D uPressure;
uniform int uRes;
uniform float uValue;
out vec4 o;
void main() {
  o = vec4(uValue * texelFetch(uPressure, ivec2(gl_FragCoord.xy), 0).x, 0.0, 0.0, 1.0);
}`;

// One more round of the pressure that answers the divergence; or two of them (uRounds), of which the first is worked out at the texel and its neighbours by
// the way. A pass costs the card a twentieth of a millisecond before anything is reckoned in it, on a grid of 160 a side nearly all that it costs, and 18 of the 58 passes
// of a picture of the Jets were these (Sun 27 Dec 2026). The numbers are the same as in two passes, but for what a half float loses between them.
export const PRESSURE_FS = GLSL_HDR + `
uniform sampler2D uPressure;
uniform sampler2D uDivergence;
uniform sampler2D uFoldSim;
uniform int uMode;
uniform int uRes;
uniform int uFrieze;
uniform int uFuseSync;
uniform int uRounds;
uniform float uPrevScale;
uniform vec2 uDomHalf;
uniform vec3 uGinv;
out vec4 o;` + SAMPLE_IDX_GLSL + `
// (the table of the fold: a texel that is another's copy, whose place it says; and one that is no place of the piece at all)
bool isCopy(vec4 f) { return (uMode != 1 || uFuseSync != 0) && dot(f.zw, f.zw) >= 0.25; }
bool isNowhere(vec4 f) { return uMode != 1 && f.x < -1.5; }
float copied(vec4 f) { return uPrevScale * textureLod(uPressure, vec2(abs(f.x), f.y), 0.0).x; }
float was(ivec2 c) { return uPrevScale * texelFetch(uPressure, sampleIdx(c, uMode, uFrieze, uRes), 0).x; }
// The round at a texel of the piece: \`corners\`, what the four aslant of it add on a lattice that is not square.
float round1(ivec2 c, float pC, float pL, float pR, float pB, float pT, float corners) {
  float div = texelFetch(uDivergence, c, 0).x;
  if (uMode == 1) return (uGinv.x * (pR + pL) + uGinv.z * (pT + pB) + corners - div) / max(1e-6, 2.0 * (uGinv.x + uGinv.z));
  float avgH = 0.5 * (uDomHalf.x + uDomHalf.y);
  float sx = avgH / max(1e-4, uDomHalf.x), sy = avgH / max(1e-4, uDomHalf.y);
  float sx2 = sx * sx, sy2 = sy * sy;
  float p = (sx2 * (pL + pR) + sy2 * (pB + pT) - div) / max(1e-6, 2.0 * (sx2 + sy2));
  return mix(pC, p, 0.85);
}
float around(ivec2 c, float corners) {
  return round1(c, was(c), was(c - ivec2(1, 0)), was(c + ivec2(1, 0)), was(c - ivec2(0, 1)), was(c + ivec2(0, 1)), corners);
}
// The pressure at a texel as the first of two rounds leaves it.
float after(ivec2 at) {
  ivec2 c = sampleIdx(at, uMode, uFrieze, uRes);
  vec4 f = texelFetch(uFoldSim, c, 0);
  return isCopy(f) ? copied(f) : isNowhere(f) ? 0.0 : around(c, 0.0);
}
void main() {
  ivec2 ij = ivec2(gl_FragCoord.xy);
  vec4 f = texelFetch(uFoldSim, ij, 0);
  float p = 0.0;
  if (isNowhere(f)) {
  } else if (isCopy(f)) {
    p = copied(f);
    if (uRounds > 1) {
      // (what its own place has after a round: it lies between four texels)
      vec2 at = vec2(abs(f.x), f.y) * float(uRes) - 0.5, part = fract(at);
      ivec2 c = ivec2(floor(at));
      p = mix(mix(after(c), after(c + ivec2(1, 0)), part.x), mix(after(c + ivec2(0, 1)), after(c + ivec2(1, 1)), part.x), part.y);
    }
  } else if (uRounds > 1) {
    p = round1(ij, after(ij), after(ij - ivec2(1, 0)), after(ij + ivec2(1, 0)), after(ij - ivec2(0, 1)), after(ij + ivec2(0, 1)), 0.0);
  } else {
    float corners = 0.0;
    if (uMode == 1 && abs(uGinv.y) > 1e-6) corners = 0.5 * uGinv.y * (was(ij + ivec2(1, 1)) - was(ij + ivec2(-1, 1)) - was(ij + ivec2(1, -1)) + was(ij - ivec2(1, 1)));
    p = around(ij, corners);
  }
  o = vec4(p, 0.0, 0.0, 1.0);
}`;

// The flow less the pressure's slope: it neither gathers nor parts now.
export const GRAD_SUB_FS = GLSL_HDR + `
uniform sampler2D uPressure;
uniform sampler2D uFar;                  // (its far part, where there is one: fluid-far-gl.js)
uniform float uFarGain;
uniform vec4 uFarSteps;                  // (from the piece's own coordinates to its sheet's: whole numbers)
uniform sampler2D uVelocity;
uniform sampler2D uFoldSim;
uniform int uFuseSync;
` + SIM_INV_UNIFORMS_GLSL + `
out vec4 o;` + HYP_MINKOWSKI_GLSL + `
float farAt(vec2 p) { return textureLod(uFar, vec2(dot(uFarSteps.xy, p), dot(uFarSteps.zw, p)), 0.0).x; }
void main() {` + FOLD_SIM_PREAMBLE_GLSL + `
  float h = 1.0 / float(uRes);
  vec2 vel = texture(uVelocity, uv).xy;` + nbr4GLSL('float', 'p', 'uPressure', '.x') + `
  vec2 grad = 0.5 * vec2(pR - pL, pT - pB);
  if (uFarGain > 0.0) {
    vec2 x = vec2(h, 0.0), y = vec2(0.0, h);
    grad += 0.5 * uFarGain * vec2(farAt(uv + x) - farAt(uv - x), farAt(uv + y) - farAt(uv - y));
  }
  if (uMode == 1) {
    vel -= vec2(uInv.x * grad.x + uInv.z * grad.y, uInv.y * grad.x + uInv.w * grad.y);
  } else {
    float avgH = 0.5 * (uDomHalf.x + uDomHalf.y);
    vel -= vec2(grad.x * (avgH / max(1e-4, uDomHalf.x)), grad.y * (avgH / max(1e-4, uDomHalf.y))) / lamH(uv, uDomCenter, uDomHalf);
  }
` + clampVelGLSL('vel') + unrotateSimVelGLSL('vel') + `
  o = vec4(vel, 0.0, 1.0);
}`;

// A way that the flow carries a texel by, as far as the piece's box goes. (Where another sheet begins beyond that, fluid-sheets.js, half a texel less: what is read is mixed from the two next to it.)
const HELD_IN_GLSL = `
vec2 heldIn(vec2 uv, vec2 to) { return heldOnSheet(uv, to, uSheets == 0 ? 0.001 : max(0.001, 0.51 * float(sheetsAcross()) / float(uRes))); }`;

// The flow carried along itself for a step.
export const ADVECT_VEL_FS = GLSL_HDR + `
uniform sampler2D uVelocity;
uniform sampler2D uWind;                 // (what carries it: itself, or with a time reversal the wind)
uniform sampler2D uFoldSim;
uniform int uFuseSync;
` + SIM_INV_UNIFORMS_GLSL + `
uniform int uFrieze;
uniform float uDt;
uniform float uDissip;
out vec4 o;` + HYP_MINKOWSKI_GLSL + ROSETTE_GLSL + HELD_IN_GLSL + `
void main() {` + FOLD_SIM_PREAMBLE_GLSL + `
  vec2 vel = texture(uWind, uv).xy;
  vec2 outV;
  if (uMode == 1) {
    vec2 vUv = vec2(uInv.x * vel.x + uInv.y * vel.y, uInv.z * vel.x + uInv.w * vel.y);
    vec2 uvPrev = uv - uDt * vUv;
    if (uFrieze != 0) uvPrev.y = clamp(uvPrev.y, 0.001, 0.999);
    outV = uDissip * texture(uVelocity, uvPrev).xy;
    if (uFuseSync != 0 && uFrieze != 0) outV *= smoothstep(0.0, 0.08, uv.y) * smoothstep(1.0, 0.92, uv.y);
    if (uFuseSync != 0 && uRosette.x > 0.0) outV *= rosetteFlow(gl_FragCoord.xy / float(uRes));
  } else {
    float lC = lamH(uv, uDomCenter, uDomHalf);
    vec2 uvPrev = heldIn(uv, uv - (uDt / (2.0 * uDomHalf * lC)) * vel);
    outV = uDissip * texture(uVelocity, uvPrev).xy;
  }
` + clampVelGLSL('outV') + unrotateSimVelGLSL('outV') + `
  o = vec4(outV, 0.0, 1.0);
}`;

// Where a texel's ink is read, at home on the piece (uv, seepIj, twist), and the way the flow took it in this step (stepUv).
const DYE_STEP_PREAMBLE_GLSL = `
  ivec2 ij = ivec2(gl_FragCoord.xy);
  vec2 uv = gl_FragCoord.xy / float(uRes);
  ivec2 seepIj = ij;
  bool isHome = true;
  int twist = 0;
  if (uFuseSync != 0) {
    vec4 fDye = foldDye(texelFetch(uFoldDye, ij, 0));
    if (fDye.z <= 0.5) {
      isHome = false;
      uv = fDye.xy;
      twist = foldCode(fDye);
      seepIj = clamp(ivec2(floor(uv * float(uRes))), ivec2(0), ivec2(uRes - 1));
    }
  }
  vec2 vel = texture(uVelocity, uv).xy;
  vec2 stepUv = uMode == 1 ? (uDt * vec2(uInv.x * vel.x + uInv.y * vel.y, uInv.z * vel.x + uInv.w * vel.y)) : ((uDt / (2.0 * uDomHalf * lamH(uv, uDomCenter, uDomHalf))) * vel);`;

// The same way by the flow at its middle, and the way on (onUv) by that at its own, as a window's carrying has them (fluid-zoom-shaders.js): for the ink of a hyperbolic piece that a closed figure wears, which has a side a few cells wide (fluid-gl-ink.js,
// INK_H_RIBBON_FS). By the flow at the texel the way back and the way on do not meet where a stream turns: they miss each other by the step's square over the bend's radius, on the inside of a bend by several cells. The mending took that for ink that was
// lost, and wrote it into the side at each step: a comb, a tooth to a step, in the bend of the magenta stream of 2223 beside its nozzle (Tue 29 Dec 2026).
const DYE_MIDWAY_GLSL = `
  vec2 halfBack = heldIn(uv, uv - 0.5 * stepUv), halfOn = heldIn(uv, uv + 0.5 * stepUv), span = uDt / (2.0 * uDomHalf);
  stepUv = (span / lamH(halfBack, uDomCenter, uDomHalf)) * texture(uVelocity, halfBack).xy;
  vec2 onUv = (span / lamH(halfOn, uDomCenter, uDomHalf)) * texture(uVelocity, halfOn).xy;`;

// Both end with this: the soaking of bare ground, the ends of the ink at a strip's sides, a rosette's rim and a funnel's, and
// the colours of the copy.
function dyePostGLSL(seepTex) {
  return buildSeep8TapGLSL({
    outVar: 'outC',
    tapFn: (off) => `texelFetch(${seepTex}, sampleIdx(seepIj + ${off}, uMode, uFrieze, uRes), 0)`,
  }) + `
  if (uMode == 1 && uFuseSync != 0 && uFrieze != 0) {
    outC *= smoothstep(0.0, 0.05, uv.y) * smoothstep(1.0, 0.95, uv.y);
  }
  if (uMode == 1 && uFuseSync != 0 && uRosette.x > 0.0) outC *= rosetteInk(gl_FragCoord.xy / float(uRes));
  if (uMode == 0 && uHasFunnel == 2) outC *= smoothstep(0.0, 0.1, textureLod(uVeil, offSheet(uv), 0.0).r);
  else if (uMode == 0 && uHasFunnel != 0) {
    vec2 zF = uvToZ(uv, uDomCenter, uDomHalf), at = offSheet(uv);
    float fMask = smoothstep(0.935, 0.84, dot(zF, zF));
    if (isHome) fMask *= smoothstep(0.002, 0.025, min(min(at.x, 1.0 - at.x), min(at.y, 1.0 - at.y)));
    outC *= fMask;
  }
  if (uColorSym != 0 && twist > 0) outC.rgb = inkTwist(outC.rgb, twist);
  o = outC;`;
}

// The piece's ink at a place, read sharp. Past the side of a sheet's square lies another sheet (fluid-sheets.js): nothing is read there.
const INK_AT_GLSL = inkAtGLSL('vec2(float(uRes))', `  float edge = uSheets == 0 ? -9.0 : 0.5 * float(sheetsAcross()) / res.x;
  tc0 = heldOnSheet(at, tc0, edge); tc3 = heldOnSheet(at, tc3, edge);`);

// The ink carried back along the flow for a step, in one pass; or for the first of two (uSharp 0), which the second mends.
const advectDyeFS = (midway = '') => GLSL_HDR + DYE_STEP_UNIFORMS_GLSL + `
uniform int uSharp;
out vec4 o;` + HYP_MINKOWSKI_GLSL + HELD_IN_GLSL + ROSETTE_GLSL + SAMPLE_IDX_GLSL + COLOR_TWIST_GLSL + FOLD_DYE_GLSL + INK_AT_GLSL + `void main() {` + DYE_STEP_PREAMBLE_GLSL + midway + `
  vec2 uvPrev = uMode == 1 ? (uv - stepUv) : heldIn(uv, uv - stepUv);
  if (uMode == 1 && uFrieze != 0) uvPrev.y = clamp(uvPrev.y, 0.001, 0.999);
  vec4 outC = uDissip * (uSharp != 0 ? inkAt(uvPrev) : textureLod(uDye, uvPrev, 0.0));
  outC = clamp(outC, vec4(0.0), vec4(1.0));
` + dyePostGLSL('uDye') + `
}`;
export const ADVECT_DYE_FS = advectDyeFS(), ADVECT_DYE_MIDWAY_FS = advectDyeFS(DYE_MIDWAY_GLSL);

// The same, mended by the way on (MacCormack): uDyeHat is the ink as ADVECT_DYE_FS carried it.
const macCormackDyeFS = (midway = '', onUv = 'stepUv') => GLSL_HDR + DYE_STEP_UNIFORMS_GLSL + `
uniform sampler2D uDyeHat;
out vec4 o;` + HYP_MINKOWSKI_GLSL + HELD_IN_GLSL + ROSETTE_GLSL + SAMPLE_IDX_GLSL + COLOR_TWIST_GLSL + FOLD_DYE_GLSL + `
void main() {` + DYE_STEP_PREAMBLE_GLSL + midway + `
  vec2 uvBack = uMode == 1 ? (uv - stepUv) : heldIn(uv, uv - stepUv);
  vec2 uvFwd = uMode == 1 ? (uv + ${onUv}) : heldIn(uv, uv + ${onUv});
  if (uMode == 1 && uFrieze != 0) {
    uvBack.y = clamp(uvBack.y, 0.001, 0.999);
    uvFwd.y = clamp(uvFwd.y, 0.001, 0.999);
  }
  vec4 phiCorr = texture(uDyeHat, uv) + 0.5 * (textureLod(uDye, uv, 0.0) - texture(uDyeHat, uvFwd));
  ivec2 b0 = ivec2(floor(uvBack * float(uRes) - 0.5));
  vec4 s00 = texelFetch(uDye, sampleIdx(b0, uMode, uFrieze, uRes), 0);
  vec4 s10 = texelFetch(uDye, sampleIdx(b0 + ivec2(1, 0), uMode, uFrieze, uRes), 0);
  vec4 s01 = texelFetch(uDye, sampleIdx(b0 + ivec2(0, 1), uMode, uFrieze, uRes), 0);
  vec4 s11 = texelFetch(uDye, sampleIdx(b0 + ivec2(1, 1), uMode, uFrieze, uRes), 0);
  vec4 cMin = min(min(s00, s10), min(s01, s11)), cMax = max(max(s00, s10), max(s01, s11));
  vec4 outC = uDissip * clamp(phiCorr, cMin, cMax);
  outC = clamp(outC, vec4(0.0), vec4(1.0));
` + dyePostGLSL('uDyeHat') + `
}`;
export const MACCORMACK_DYE_FS = macCormackDyeFS(), MACCORMACK_DYE_MIDWAY_FS = macCormackDyeFS(DYE_MIDWAY_GLSL, 'onUv');

// Bare ground soaks up thin ink from about it, in a pass of its own: the two above do it as they carry.
export const SEEP_DYE_FS = GLSL_HDR + `
uniform sampler2D uDye;
uniform sampler2D uFoldDye;
uniform int uMode;
uniform int uRes;
uniform int uFrieze;
uniform int uFuseSync;
uniform float uRate;
uniform float uCap;
uniform int uReach;
out vec4 o;` + SAMPLE_IDX_GLSL + FOLD_DYE_GLSL + `
vec4 tap(ivec2 c) {
  return texelFetch(uDye, sampleIdx(c, uMode, uFrieze, uRes), 0);
}
void main() {
  ivec2 ij = ivec2(gl_FragCoord.xy);
  bool folded = false;
  vec2 uvFold = vec2(0.0);
  if (uFuseSync != 0) {
    vec4 fDye = foldDye(texelFetch(uFoldDye, ij, 0));
    if (fDye.z <= 0.5) {
      folded = true;
      uvFold = fDye.xy;
      ij = clamp(ivec2(floor(uvFold * float(uRes))), ivec2(0), ivec2(uRes - 1));
    }
  }
  vec4 cur = folded ? textureLod(uDye, uvFold, 0.0) : texelFetch(uDye, ij, 0);
` + buildSeep8TapGLSL({
    outVar: 'cur',
    reachVar: 'uReach',
    rateVar: 'uRate',
    capVar: 'uCap',
    earlyReturn: 'o = cur; return;',
    tapFn: (off) => `tap(ij + ${off})`,
  }) + `
  if (uMode == 1 && uFuseSync != 0 && uFrieze != 0) {
    float v = gl_FragCoord.y / float(uRes);
    cur *= smoothstep(0.0, 0.05, v) * smoothstep(1.0, 0.95, v);
  }
  o = cur;
}`;
