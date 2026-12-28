// fluid-hold-shaders.js — the programs of the hand on the fluid (fluid-hold-gl.js): the pull on a flat piece, the table of a generator
// of the hyperbolic plane and the pull there, and the pull on the sphere, as a face of its cube.

import { GLSL_HEAD, QUAD_VS } from './gl-utils.js';
import { GLSL_HDR, WALL_UBO_GLSL, HYP_MINKOWSKI_GLSL, worstWallGLSL } from './fluid-shaders-common.js';

export const HOLD_VEL_FS = `${GLSL_HEAD}
uniform sampler2D uVelocity;
uniform sampler2D uPastA0, uPastB0, uPastA1, uPastB1, uPastA2, uPastB2;
uniform vec2 uMixW0, uMixW1, uMixW2;     // (how far from A to B, and the generator's weight: 0 while its past is not there yet)
uniform vec4 uGM0, uGM1, uGM2;           // (the generator's inverse, in the torus's coordinates: rows of its 2 x 2)
uniform vec2 uGT0, uGT1, uGT2;           // (and its shift)
uniform vec4 uGA0, uGA1, uGA2;           // (its linear part in the plane, by rows: the flow is turned by its transpose)
uniform int uRes;
uniform int uCopy;
uniform int uDisc;                       // (1: a rosette's square: its turns keep the disc in it, and past that there is no flow)
uniform float uRate;
out vec4 o;
vec2 pull(sampler2D a, sampler2D b, vec2 mw, vec4 M, vec2 T, vec4 A, vec2 uv) {
  vec2 src = fract(vec2(M.x * uv.x + M.y * uv.y + T.x, M.z * uv.x + M.w * uv.y + T.y));
  vec2 v = mw.x <= 0.0 ? texture(a, src).xy : (mw.x >= 1.0 ? texture(b, src).xy : mix(texture(a, src).xy, texture(b, src).xy, mw.x));
  return vec2(A.x * v.x + A.z * v.y, A.y * v.x + A.w * v.y);
}
void main() {
  vec2 uv = gl_FragCoord.xy / float(uRes);
  vec2 v = texture(uVelocity, uv).xy;
  if (uCopy == 1 || (uDisc == 1 && length(uv - 0.5) > 0.5)) { o = vec4(v, 0.0, 1.0); return; }
  vec2 sum = vec2(0.0);
  float w = 0.0;
  if (uMixW0.y > 0.0) { sum += uMixW0.y * pull(uPastA0, uPastB0, uMixW0, uGM0, uGT0, uGA0, uv); w += uMixW0.y; }
  if (uMixW1.y > 0.0) { sum += uMixW1.y * pull(uPastA1, uPastB1, uMixW1, uGM1, uGT1, uGA1, uv); w += uMixW1.y; }
  if (uMixW2.y > 0.0) { sum += uMixW2.y * pull(uPastA2, uPastB2, uMixW2, uGM2, uGT2, uGA2, uv); w += uMixW2.y; }
  o = vec4(w > 0.0 ? mix(v, sum / w, uRate) : v, 0.0, 1.0);
}`;

/**
 * The hyperbolic plane: for each place x of the fluid's grid, where the motion uPreM (a generator's inverse, in the
 * frame of the fluid's piece) takes it, folded back into the piece over its walls: (±u, v, cos, sin), the place in
 * the grid's own coordinates (u negative where the way turns the surface over) and the turn that carries the flow
 * found there back to x, as fluid-shaders-sim.js bakes the fold of the grid itself. x = -2: nothing to be had there
 * (off the disc; a place whose way did not come home).
 * Where each time has a sheet of its own (fluid-sheets.js) the law is that of the same place, uOn sheets on: the motion
 * is none then, and no wall is gone over.
 */
export const HOLD_LUT_H_FS = GLSL_HDR + WALL_UBO_GLSL + `
uniform sampler2D uFoldSim;
uniform int uHasFoldSim;
uniform int uWallCount;
uniform int uMaxFoldSteps;
uniform float uInradiusCosh;
uniform vec2 uDomCenter;
uniform vec2 uDomHalf;
uniform int uRes;
uniform mat3 uPreM;
uniform float uPreDet;
uniform int uOn;
out vec4 o;` + HYP_MINKOWSKI_GLSL + worstWallGLSL('worstWallHold') + `
void main() {
  if (uHasFoldSim == 1) {
    vec4 fs = texelFetch(uFoldSim, ivec2(gl_FragCoord.xy), 0);
    if (fs.x < -1.5 || dot(fs.zw, fs.zw) >= 0.25) { o = vec4(-2.0, 0.0, 0.0, 0.0); return; }
  }
  vec2 uv = gl_FragCoord.xy / float(uRes);
  vec2 z = uvToZ(uv, uDomCenter, uDomHalf);
  if (dot(z, z) >= 0.94) { o = vec4(-2.0, 0.0, 0.0, 0.0); return; }
  vec3 q = uPreM * fromDisc(z);
  q.z = sqrt(1.0 + q.x * q.x + q.y * q.y);
  mat3 Mfold = uPreM;
  float detSign = uPreDet;
  bool home = false;
  for (int step = 0; step < 48; step++) {
    if (q.z <= uInradiusCosh) { home = true; break; }
    if (step >= uMaxFoldSteps) break;
    int best = worstWallHold(q);
    if (best < 0) { home = true; break; }
    mat3 Ginv = mat3(uWallInv0[best].xyz, uWallInv1[best].xyz, uWallInv2[best].xyz);
    q = Ginv * q;
    q.z = sqrt(1.0 + q.x * q.x + q.y * q.y);
    Mfold = Ginv * Mfold;
    detSign *= uWallW[best].w;
  }
  if (!home) { o = vec4(-2.0, 0.0, 0.0, 0.0); return; }
  vec2 zIn = toDisc(q);
  vec2 uvIn = atOf(zIn, uDomCenter, uDomHalf);
  if (uvIn.x < 0.002 || uvIn.x > 0.998 || uvIn.y < 0.002 || uvIn.y > 0.998) { o = vec4(-2.0, 0.0, 0.0, 0.0); return; }
  uvIn = onSheet(uvIn, uSheets == 0 ? 0 : (sheetAt(uv) + uOn) % uSheets);
  vec3 w1 = Mfold * e1Vec(z);
  vec2 cs = vec2(mdot(w1, e1Vec(zIn)), mdot(w1, e2Vec(zIn)));
  float clen = length(cs);
  cs = clen > 1e-6 ? cs / clen : vec2(1.0, 0.0);
  o = vec4(detSign < 0.0 ? -uvIn.x : uvIn.x, uvIn.y, cs.x, cs.y);
}`;

/** The pull on the hyperbolic plane: the piece's own places only (the rest are its copies, given their flow after). */
export const HOLD_VEL_H_FS = `${GLSL_HEAD}
uniform sampler2D uVelocity;
uniform sampler2D uFoldSim;
uniform sampler2D uLut0, uLut1, uLut2;
uniform sampler2D uPastA0, uPastB0, uPastA1, uPastB1, uPastA2, uPastB2;
uniform vec2 uMixW0, uMixW1, uMixW2;     // (how far from A to B, and the generator's weight: 0 while its past is not there yet)
uniform float uRate;
out vec4 o;
vec3 pull(sampler2D lut, sampler2D a, sampler2D b, vec2 mw, ivec2 ij) {
  vec4 f = texelFetch(lut, ij, 0);
  if (f.x < -1.5) return vec3(0.0);
  float sigma = f.x < 0.0 ? -1.0 : 1.0;
  vec2 src = vec2(abs(f.x), f.y);
  vec2 u = mw.x <= 0.0 ? texture(a, src).xy : (mw.x >= 1.0 ? texture(b, src).xy : mix(texture(a, src).xy, texture(b, src).xy, mw.x));
  return vec3(f.z * u.x + f.w * u.y, sigma * (-f.w * u.x + f.z * u.y), 1.0);
}
void main() {
  ivec2 ij = ivec2(gl_FragCoord.xy);
  vec4 cur = texelFetch(uVelocity, ij, 0);
  vec4 fs = texelFetch(uFoldSim, ij, 0);
  if (fs.x < -1.5 || dot(fs.zw, fs.zw) >= 0.25) { o = cur; return; }
  vec2 sum = vec2(0.0);
  float w = 0.0;
  if (uMixW0.y > 0.0) { vec3 p = pull(uLut0, uPastA0, uPastB0, uMixW0, ij); sum += uMixW0.y * p.z * p.xy; w += uMixW0.y * p.z; }
  if (uMixW1.y > 0.0) { vec3 p = pull(uLut1, uPastA1, uPastB1, uMixW1, ij); sum += uMixW1.y * p.z * p.xy; w += uMixW1.y * p.z; }
  if (uMixW2.y > 0.0) { vec3 p = pull(uLut2, uPastA2, uPastB2, uMixW2, ij); sum += uMixW2.y * p.z * p.xy; w += uMixW2.y * p.z; }
  o = vec4(w > 0.0 ? mix(cur.xy, sum / w, uRate) : cur.xy, cur.zw);
}`;

/**
 * The pull on the sphere, as a face of the sphere's cube (fluid-sphere-shaders.js builds one, three or six faces a
 * pass from it): the flow at p is drawn towards the flow of a part of the period ago at g⁻¹ p, carried by g. uG is
 * g⁻¹ (a turn or a mirror of the cube: g is its transpose). uCopy = 1: the flow as it is, for the ring.
 */
export const HOLD_VEL_S_SPEC = {
  uniforms: `uniform samplerCube uVelocity;
uniform samplerCube uPastA0;
uniform samplerCube uPastB0;
uniform samplerCube uPastA1;
uniform samplerCube uPastB1;
uniform samplerCube uPastA2;
uniform samplerCube uPastB2;
uniform vec2 uMixW0;
uniform vec2 uMixW1;
uniform vec2 uMixW2;
uniform mat3 uG0;
uniform mat3 uG1;
uniform mat3 uG2;
uniform int uRes;
uniform int uCopy;
uniform float uRate;`,
  helpers: `vec3 pullS(samplerCube a, samplerCube b, vec2 mw, mat3 G, vec3 p) {
  vec3 q = normalize(G * p);
  vec3 u = mw.x <= 0.0 ? textureLod(a, q, 0.0).xyz : (mw.x >= 1.0 ? textureLod(b, q, 0.0).xyz : mix(textureLod(a, q, 0.0).xyz, textureLod(b, q, 0.0).xyz, mw.x));
  return transpose(G) * u;
}
`,
  evalBody: `  vec3 p = cubeUnitPre(face, st, invLen);
  vec3 v = textureLod(uVelocity, p, 0.0).xyz;
  if (uCopy == 1) return vec4(v, 1.0);
  vec3 sum = vec3(0.0);
  float w = 0.0;
  if (uMixW0.y > 0.0) { sum += uMixW0.y * pullS(uPastA0, uPastB0, uMixW0, uG0, p); w += uMixW0.y; }
  if (uMixW1.y > 0.0) { sum += uMixW1.y * pullS(uPastA1, uPastB1, uMixW1, uG1, p); w += uMixW1.y; }
  if (uMixW2.y > 0.0) { sum += uMixW2.y * pullS(uPastA2, uPastB2, uMixW2, uG2, p); w += uMixW2.y; }
  if (w > 0.0) v = mix(v, sum / w, uRate);
  v -= dot(v, p) * p;
  return vec4(v, 1.0);`,
};

/**
 * The hand's programs on a flat and on a hyperbolic piece, by name: the flat pull, which also keeps the pictures of
 * the flow; the table of a hyperbolic generator (and of the film's partner, whose ink has a table too); the pull there.
 * Each with what it draws into (fluid-gl-warm.js). For the engine, which has the card make them before a piece with an
 * offset is shown, or else in its idle time (fluid-gl-compile.js, LAZY_WARM_LIST): they were compiled in the frame in
 * which an assignment was first given a cost, 8 ms of script here and 35 on his iPad (Sat 12 Dec 2026, 08:27, episode
 * 13068: "3 compiles and 44 framebuffers").
 */
export const HOLD_PROGRAMS = Object.freeze({
  flat: Object.freeze([QUAD_VS, HOLD_VEL_FS, Object.freeze({ into: 'vel' })]),
  table: Object.freeze([QUAD_VS, HOLD_LUT_H_FS, Object.freeze({ wall: true, into: 'table partner' })]),
  plane: Object.freeze([QUAD_VS, HOLD_VEL_H_FS, Object.freeze({ into: 'vel' })]),
});
