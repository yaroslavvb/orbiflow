// fluid-hold-gl.js — a hand on the fluid ("Time + Color"): the film that has the law, found by the fluid itself.
//
// The page lays its jets so that, with φ = (σ, τ) the assignment's map,
//     ink(g x, t + τ(g) T / m) = σ(g) · ink(x, t)        for every g of the surface's group
// holds for what is PUT IN. The fluid does not keep to it by itself: thin enough, it leaves the film that has the law
// for another (README, "Does the film come round?", and what the model fluid on Modal found, "A solver, tried off
// the page"). So here the flow is drawn, gently, towards what the law says it should be:
//
//     v(x, t)  ←  v + rate · ( A_g v(g⁻¹ x, t − τ(g) T / m) − v )        for the generators g that cost something
//
// the flow as it was one part of the period ago (or now, for a generator that only moves colours), carried by the
// generator. On a film that has the law the hand does nothing at all, so what it finds is a film of the fluid's own;
// a film with the law that the fluid alone would leave is held by it (delayed feedback, as Pyragas used it to hold
// unstable periodic orbits; here with the symmetry in it). The model fluid said: a strength of 0.1 to 1 a second
// finds the film where the film is not left too fast; a much stronger hand does not settle.
//
// On a flat surface (the fluid's torus) a generator is a shuffle of the torus's own coordinates. On the hyperbolic
// plane it is not: there, once for a piece of surface, a table is baked for each generator, which says for every
// place of the fluid's grid where g⁻¹ takes it, brought back into the fluid's piece by a symmetry that costs
// nothing, and how the flow there is turned on the way back (the form of the engine's own fold table). The flow
// alone is held: the ink follows a flow that has the law. The sphere's fluid is another engine (a cube of six
// faces that holds the whole sphere): there a generator is a turn or a mirror of the cube itself, and the hand has
// its own small program (createSphereHoldGL).
//
// The flow's own past is kept in a ring of small pictures of it (half the fluid's grid each way), one every
// `every` seconds of the jets' clock, as far back as the longest part any generator costs.

import { MAX_FLUID_WALLS } from './domain-capacity.js';
import { GLSL_HEAD, QUAD_VS, createLruPool } from './gl-utils.js';
import { GLSL_HDR, WALL_UBO_GLSL, HYP_MINKOWSKI_GLSL, worstWallGLSL } from './fluid-shaders-common.js';
import { toColMajor3 } from './gl-math.js';
import { buildFaceShader } from './fluid-sphere-shaders.js';

/**
 * How strongly the hand pulls unless told (a second⁻¹). The model fluid found its film with 0.1 to 1; in the page
 * itself, measured on the torus, `2222` and `∗632` (tools/tc-period.mjs, Thu 10 Dec 2026), the film came round
 * better the stronger the hand, up to the 1.6 that was tried. 1.2: strong, and inside what both have seen settle.
 */
export const HOLD_RATE = 1.2;
/**
 * ... and on the hyperbolic plane. There a stronger hand found more (the same evening, `3333`, `o2`, `2223`: the
 * law's error against the measure's floor of 4 to 5 was 13, 10, 7.5 at 1.2 a second; 8.6, 7.7, 7.4 at 2.4; 7.5, 6.4,
 * 6.9 at 4), where on the flat surfaces 2.4 and 4 found nothing more than 1.2 and made `∗632` come round less well.
 */
export const HOLD_RATE_H = 3;
// Three input slots per shader pass, not a limit on the assignment. A cyclic
// window of three consecutive generators gives each the same number of visits.
// The full list determines the history horizon and the cached table indices.
const MAX_GENS = 3, MAX_SLOTS = 36;
function holdWindow() {
  let next = 0, start = 0, size = 0, problem = '';
  return {
    reset() { next = start = size = 0; problem = ''; },
    begin(n) {
      size = n;
      start = n > MAX_GENS ? next % n : 0;
      next = n > MAX_GENS ? (start + MAX_GENS) % n : 0;
      problem = '';
      return start;
    },
    fail(reason) { problem = reason; return false; },
    stats: () => ({ firstGenerator: start, generators: size, problem }),
  };
}
const HOLD_UNIS = [
  ['uPastA0', 'uPastB0', 'uMixW0', 'uGM0', 'uGT0', 'uGA0'],
  ['uPastA1', 'uPastB1', 'uMixW1', 'uGM1', 'uGT1', 'uGA1'],
  ['uPastA2', 'uPastB2', 'uMixW2', 'uGM2', 'uGT2', 'uGA2'],
];
const LUT_UNIS = ['uLut0', 'uLut1', 'uLut2'];
const SPHERE_PAST_UNIS = ['uPastA0', 'uPastB0', 'uPastA1', 'uPastB1', 'uPastA2', 'uPastB2'];
const SPHERE_MIX_UNIS = ['uMixW0', 'uMixW1', 'uMixW2'];
const SPHERE_G_UNIS = ['uG0', 'uG1', 'uG2'];

export const HOLD_VEL_FS = `${GLSL_HEAD}
uniform sampler2D uVelocity;
uniform sampler2D uPastA0, uPastB0, uPastA1, uPastB1, uPastA2, uPastB2;
uniform vec2 uMixW0, uMixW1, uMixW2;     // (how far from A to B, and the generator's weight: 0 while its past is not there yet)
uniform vec4 uGM0, uGM1, uGM2;           // (the generator's inverse, in the torus's coordinates: rows of its 2 x 2)
uniform vec2 uGT0, uGT1, uGT2;           // (and its shift)
uniform vec4 uGA0, uGA1, uGA2;           // (its linear part in the plane, by rows: the flow is turned by its transpose)
uniform int uRes;
uniform int uCopy;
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
  if (uCopy == 1) { o = vec4(v, 0.0, 1.0); return; }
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
  vec2 uvIn = (zIn - uDomCenter) / (2.0 * uDomHalf) + 0.5;
  if (uvIn.x < 0.002 || uvIn.x > 0.998 || uvIn.y < 0.002 || uvIn.y > 0.998) { o = vec4(-2.0, 0.0, 0.0, 0.0); return; }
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

/** ... and on the sphere (measured the same evening on `∗532`, `332`, `422`, with 1.2 and 3). */
export const HOLD_RATE_S = 3;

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
 * Which two kept pictures stand round the time `at`, and how far from the first to the second: { a, b, mix } with a
 * and b places in the ring, or null where the ring does not reach back to `at` yet. `times[k]`: when the picture at
 * the place k was taken; `head`: the place the next one goes to; `count`: how many are kept. Pure.
 */
export function holdBracket(times, head, count, at) {
  if (count < 2) return null;
  const n = times.length, oldest = (head - count + n * 2) % n, newest = (head - 1 + n) % n;
  if (!(at >= times[oldest]) || !(at <= times[newest])) return null;
  let a = oldest;
  for (let i = 0; i < count - 1; i++) {
    const k = (oldest + i) % n, k1 = (k + 1) % n;
    if (times[k] <= at && at <= times[k1]) { a = k; break; }
  }
  const b = (a + 1) % n, span = times[b] - times[a];
  return { a, b, mix: span > 1e-9 ? Math.max(0, Math.min(1, (at - times[a]) / span)) : 0 };
}

/**
 * The hand's programs on a flat and on a hyperbolic piece, by name: the flat pull, which also keeps the pictures of
 * the flow; the table of a hyperbolic generator; the pull there. For the engine, which has the card make them in its
 * idle time (fluid-gl.js, LAZY_WARM_LIST): they were compiled in the frame in which an assignment was first given a
 * cost, 8 ms of script here and 35 on his iPad (Sat 12 Dec 2026, 08:27, episode 13068: "3 compiles and 44 framebuffers").
 */
export const HOLD_PROGRAMS = Object.freeze({
  flat: Object.freeze([QUAD_VS, HOLD_VEL_FS, false]),
  table: Object.freeze([QUAD_VS, HOLD_LUT_H_FS, Object.freeze({ wall: true })]),
  plane: Object.freeze([QUAD_VS, HOLD_VEL_H_FS, false]),
});

/**
 * The textures of the grids the fluid had last, two at the most, by name: a change of the quality goes from one grid to
 * the other and back, and each time made the whole ring anew (episode 13068: 44 framebuffers in one drag).
 */
const bankOf = (pool, key) => {
  const bank = pool.get(key) || [];
  pool.set(key, bank);                                     // (the last one asked for stands last)
  pool.trim(key);
  return bank;
};

/**
 * The hand. deps: { gl, program(name), createFbo(w, h, internal, format, type, filter, wrap) }; `program` gives one of
 * HOLD_PROGRAMS, or null while the card is still making it: the hand then waits, and nothing is lost by it, for it has
 * nothing to pull towards before a part of the period has gone by.
 *   step(ctx, dt, hold, domain)   one step of the fluid: keep a picture of the flow if it is time, and pull the flow.
 *                         `hold`: { part (s), list: [{ M, t, A, parts }] } of a flat piece, { kind: 'H', part, list:
 *                         [{ G, parts }] } of a hyperbolic one (tc-kernel.js), or null; `domain`: the fluid's piece.
 *   setClock(t)           the jets' clock (the period is the jets')
 *   setRate(k)            how strongly the hand pulls (a second⁻¹; 0: not at all); null: as it opens (HOLD_RATE on
 *                         a flat piece, HOLD_RATE_H on a hyperbolic one)
 *   reset()               forget the flow's past (another piece of surface, another assignment)
 */
export function createHoldGL(deps) {
  const gl = deps.gl, ringPool = createLruPool(2, (list) => free(list)), lutPool = createLruPool(2, (list) => free(list));
  let bank = [];
  let ring = [], times = new Float64Array(MAX_SLOTS), head = 0, count = 0, ringRes = 0, ringFmt = '';
  // (`rate`: null is "as it opens", which is HOLD_RATE on a flat piece and HOLD_RATE_H on a hyperbolic one)
  let clock = 0, lastShot = -1e9, rate = null, pulls = 0, shots = 0, lastWeights = [0, 0, 0], lastKey = '', lastKind = '';
  const rateNow = (kind = lastKind) => (rate === null ? (kind === 'H' ? HOLD_RATE_H : HOLD_RATE) : rate);
  // (the tables of a hyperbolic piece's generators)
  let luts = [], lutRes = 0, lutFmt = '', lutDomKey = '', lutSlotKeys = [], bakes = 0;
  let flatSamplersDirty = false;
  const mat3 = new Float32Array(9);
  const plan = Array.from({ length: MAX_GENS }, () => ({ g: null, w: 0, mixAB: 0, a: -1, b: -1 }));

  let progs = {};
  const failed = new Set();
  function program(name) {
    if (progs[name] || failed.has(name)) return progs[name] || null;
    try { progs[name] = deps.program(name) || null; } catch { failed.add(name); }
    return progs[name];
  }
  const free = (list) => { for (const f of list) { try { if (f && f.tex) gl.deleteTexture(f.tex); if (f && f.fbo) gl.deleteFramebuffer(f.fbo); } catch { /* a lost context */ } } };
  function drop() {
    for (const list of ringPool.values()) free(list);
    ringPool.clear(); bank = [];
    ring = []; ringRes = 0; ringFmt = '';
    head = 0; count = 0; lastShot = -1e9;
  }
  function dropLuts() {
    for (const list of lutPool.values()) free(list);
    lutPool.clear();
    luts = []; lutRes = 0; lutFmt = ''; lutDomKey = ''; lutSlotKeys.length = 0;
  }

  /**
   * The tables of a hyperbolic piece's generators, baked when the piece, the assignment or the grid is another:
   * one pass per generator in the assignment. Keep spare targets in the grid's bank for later reuse.
   */
  function ensureLuts(ctx, list, nGens, domain) {
    const SIM = ctx.SIM_RES, box = ctx.domainBox(domain), fmt = ctx.lutFmt, walls = Array.isArray(domain.walls) ? domain.walls.length : 0;
    if (!fmt || !box || !walls) return false;
    const fk = `${fmt.internal}|${fmt.format}|${fmt.type}`;
    const domKey = `${SIM}|${fk}|${box.cx}|${box.cy}|${box.hx}|${box.hy}|${walls}|${ctx.inradiusCosh}`;
    if (domKey !== lutDomKey) { lutSlotKeys.length = 0; lutDomKey = domKey; }
    if (luts.length < nGens || lutRes !== SIM || lutFmt !== fk) {
      luts = bankOf(lutPool, `${SIM}|${fk}`);
      lutSlotKeys.length = 0;
      try { while (luts.length < nGens) luts.push(deps.createFbo(SIM, SIM, fmt.internal, fmt.format, fmt.type, gl.NEAREST)); } catch { dropLuts(); return false; }
      lutRes = SIM; lutFmt = fk;
    }
    let needBake = false;
    for (let i = 0; i < nGens; i++) {
      const G = list[i].G;
      const gk = `${G[0]},${G[1]},${G[2]},${G[3]},${G[4]},${G[5]},${G[6]},${G[7]},${G[8]}`;
      if (lutSlotKeys[i] !== gk) { needBake = true; break; }
    }
    if (!needBake) return true;
    const p = program('table');
    if (!p) return false;
    const u = p.u;
    gl.useProgram(p.prog);
    if (u.uHasFoldSim !== undefined) {
      if (ctx.foldSimFbo && typeof ctx.foldSimFbo.attach === 'function') {
        gl.uniform1i(u.uFoldSim, ctx.foldSimFbo.attach(0));
        gl.uniform1i(u.uHasFoldSim, 1);
      } else {
        gl.uniform1i(u.uHasFoldSim, 0);
      }
    }
    gl.uniform2f(u.uDomCenter, box.cx, box.cy);
    gl.uniform2f(u.uDomHalf, box.hx, box.hy);
    gl.uniform1i(u.uWallCount, Math.min(MAX_FLUID_WALLS, walls));
    gl.uniform1i(u.uMaxFoldSteps, ctx.MAX_FOLD_STEPS || 40);
    gl.uniform1f(u.uInradiusCosh, ctx.inradiusCosh);
    gl.uniform1i(u.uRes, SIM);
    let bakedNow = false;
    for (let i = 0; i < nGens; i++) {
      const G = list[i].G;
      const gk = `${G[0]},${G[1]},${G[2]},${G[3]},${G[4]},${G[5]},${G[6]},${G[7]},${G[8]}`;
      if (lutSlotKeys[i] === gk) continue;
      const det = G[0] * (G[4] * G[8] - G[5] * G[7]) - G[1] * (G[3] * G[8] - G[5] * G[6]) + G[2] * (G[3] * G[7] - G[4] * G[6]);
      gl.uniformMatrix3fv(u.uPreM, false, toColMajor3(G, mat3));
      gl.uniform1f(u.uPreDet, det < 0 ? -1 : 1);
      ctx.blit(luts[i].fbo, SIM, SIM);
      lutSlotKeys[i] = gk;
      bakedNow = true;
    }
    if (bakedNow) bakes++;
    return true;
  }
  const batch = holdWindow();
  function clearHistory() { head = 0; count = 0; lastShot = -1e9; }
  function reset() { batch.reset(); clearHistory(); }

  /** The ring, for the fluid's grid as it is now. A place in it is made when its first picture is kept, not all in one frame. */
  function ensureRing(ctx, slots) {
    // (half the fluid's grid each way, at least 64 on a side)
    const res = Math.max(64, ctx.SIM_RES >> 1), fmt = ctx.velFmt, key = `${fmt.internal}|${fmt.format}|${fmt.type}`;
    if (ring.length === slots && ringRes === res && ringFmt === key) return true;
    bank = bankOf(ringPool, `${res}|${key}`);
    ring = Array.from({ length: slots }, (_, i) => bank[i] || null);
    ringRes = res; ringFmt = key;
    times = new Float64Array(slots);              // (as many times as pictures: the ring goes round both alike)
    clearHistory();
    return true;
  }
  function placeInRing(ctx, i) {
    const fmt = ctx.velFmt;
    if (!ring[i]) {
      try { ring[i] = bank[i] = deps.createFbo(ringRes, ringRes, fmt.internal, fmt.format, fmt.type, fmt.filter || gl.LINEAR, gl.REPEAT); } catch { ring[i] = null; }
    }
    return ring[i];
  }

  function step(ctx, dt, hold, domain = null) {
    if (!hold || !Array.isArray(hold.list) || !hold.list.length || !(hold.part > 0)) { if (count) reset(); lastKey = ''; lastKind = ''; return false; }
    const key = hold.key || '', isH = hold.kind === 'H';
    if (key !== lastKey) { reset(); lastKey = key; }
    lastKind = isH ? 'H' : 'E';
    const start = batch.begin(hold.list.length);
    // A strength of zero stops the pull. Keep an existing history current
    // so restoring the strength never interpolates across a gap.
    const off = !(rateNow() > 0);
    if (off && !count) return batch.fail('Loop feedback is off.');
    // (each is asked for, so that the card makes them side by side)
    const p = program('flat'), pH = isH ? program('plane') : null, pT = isH ? program('table') : null;
    // (a program the card is still making is no problem yet, and nothing is said of it: the line under the picture
    // would show for a moment at every opening; one that the card could not make is)
    if (!p || (isH && (!domain || !pH || !pT))) return batch.fail(failed.size || (isH && !domain) ? 'Loop feedback is unavailable.' : '');
    const list = hold.list, nGens = Math.min(MAX_GENS, list.length);
    let far = 0;
    for (let i = 0; i < list.length; i++) far = Math.max(far, (list[i].parts || 0) * hold.part);
    // (a picture of the flow about two dozen times in the longest part: the flow changes little in a tenth of a second)
    const every = far > 0 ? Math.max(1 / 24, far / (MAX_SLOTS - 4)) : 1e9;
    const slots = far > 0 ? Math.min(MAX_SLOTS, Math.ceil(far / every) + 3) : 2;
    if (!ensureRing(ctx, slots)) return batch.fail('No loop found. Velocity history is unavailable.');
    const u = p.u, velFbo = ctx.velFbo, SIM = ctx.SIM_RES;
    // 1. the flow as it is now, kept (before the hand has touched it this step)
    if (far > 0 && clock - lastShot >= every - 1e-6) {
      if (!placeInRing(ctx, head)) return batch.fail('No loop found. Velocity history is unavailable.');
      gl.useProgram(p.prog);
      if (flatSamplersDirty) {
        for (let i = 0; i < MAX_GENS; i++) {
          gl.uniform1i(u[HOLD_UNIS[i][0]], 0);
          gl.uniform1i(u[HOLD_UNIS[i][1]], 0);
        }
        flatSamplersDirty = false;
      }
      gl.uniform1i(u.uRes, ringRes);
      gl.uniform1i(u.uCopy, 1);
      gl.uniform1i(u.uVelocity, velFbo.read.attach(0));
      ctx.blit(ring[head].fbo, ringRes, ringRes);
      times[head] = clock; head = (head + 1) % ring.length; count = Math.min(ring.length, count + 1);
      lastShot = clock; shots++;
    }
    if (off) return batch.fail('Loop feedback is off.');
    // 2. the pull: first which kept pictures each generator reads, and whether any has its past yet
    let any = false;
    for (let i = 0; i < MAX_GENS; i++) {
      const g = i < nGens ? list[(start + i) % list.length] : null, slot = plan[i];
      let w = 0, mixAB = 0, a = -1, b = -1;
      if (g) {
        const delay = (g.parts || 0) * hold.part;
        if (!(delay > 0)) w = 1;                                                    // (no time: the flow as it is now)
        else {
          const br = holdBracket(times, head, count, clock - delay);
          if (br && ring[br.a] && ring[br.b]) { w = 1; a = br.a; b = br.b; mixAB = a === b ? 0 : br.mix; }
        }
      }
      lastWeights[i] = w;
      if (w > 0) any = true;
      slot.g = g; slot.w = w; slot.mixAB = mixAB; slot.a = a; slot.b = b;
    }
    if (!any) return false;
    // (the hyperbolic plane: the generators' tables, baked now that there is something to pull with, so that a
    // slider, under which the flow's past starts again with every shape, bakes none for a generator that costs time)
    if (isH && !ensureLuts(ctx, list, list.length, domain)) return batch.fail('No loop found. The symmetry map is unavailable.');
    // (the units: the flat pull has the flow at 0 and the pasts from 1; the hyperbolic one the flow at 0, the piece's
    // own fold at 1, the generators' tables at 2 to 4 and the pasts from 5)
    const pu = isH ? pH : p, first = isH ? 5 : 1;
    gl.useProgram(pu.prog);
    if (isH) {
      gl.uniform1i(pu.u.uFoldSim, ctx.foldSimFbo.attach(1));
      // The unused samplers have zero weight. Point them at the first live table on every pull,
      // including the first one after changing to a shorter list.
      for (let i = 0; i < MAX_GENS; i++) gl.uniform1i(pu.u[LUT_UNIS[i]], i < nGens ? luts[(start + i) % list.length].attach(2 + i) : 2);
    } else {
      gl.uniform1i(u.uRes, SIM);
      gl.uniform1i(u.uCopy, 0);
      flatSamplersDirty = true;
    }
    gl.uniform1i(pu.u.uVelocity, velFbo.read.attach(0));
    for (let i = 0; i < MAX_GENS; i++) {
      const { g, w, mixAB, a: ia, b: ib } = plan[i], nm = HOLD_UNIS[i];
      // (a sampler that is not used still names a unit that holds a picture of the right kind: the flow's own)
      let ua = 0, ub = 0;
      if (ia >= 0 && ib >= 0) {
        if (mixAB <= 0) { ua = ring[ia].attach(first + 2 * i); ub = ua; }
        else if (mixAB >= 1) { ub = ring[ib].attach(first + 1 + 2 * i); ua = ub; }
        else { ua = ring[ia].attach(first + 2 * i); ub = ring[ib].attach(first + 1 + 2 * i); }
      }
      gl.uniform1i(pu.u[nm[0]], ua);
      gl.uniform1i(pu.u[nm[1]], ub);
      gl.uniform2f(pu.u[nm[2]], mixAB, w);
      if (g && !isH) {
        gl.uniform4f(u[nm[3]], g.M[0], g.M[1], g.M[2], g.M[3]);
        gl.uniform2f(u[nm[4]], g.t[0], g.t[1]);
        gl.uniform4f(u[nm[5]], g.A[0], g.A[1], g.A[2], g.A[3]);
      }
    }
    gl.uniform1f(pu.u.uRate, 1 - Math.exp(-rateNow() * Math.max(0, Math.min(0.1, dt))));
    ctx.blit(velFbo.write.fbo, SIM, SIM);
    velFbo.swap();
    pulls++;
    return true;
  }

  return {
    step, reset,
    setClock: (t) => { if (Number.isFinite(t)) { if (t < clock - 1e-6) reset(); clock = t; } },
    setRate: (k) => { rate = k === null || k === undefined ? null : Math.max(0, Math.min(4, Number(k) || 0)); return rateNow(); },
    getRate: () => rateNow(),
    dispose: () => { drop(); dropLuts(); progs = {}; failed.clear(); },
    lost: () => { batch.reset(); ringPool.clear(); lutPool.clear(); bank = []; ring = []; ringRes = 0; ringFmt = ''; luts = []; lutRes = 0; lutFmt = ''; lutDomKey = ''; lutSlotKeys.length = 0; flatSamplersDirty = false; progs = {}; failed.clear(); head = 0; count = 0; lastShot = -1e9; },
    stats: () => ({ ...batch.stats(), rate: rateNow(), clock, kept: count, slots: ring.length, res: ringRes, pulls, shots, weights: lastWeights.slice(), ready: !!progs.flat, kind: lastKind, tables: lastKind === 'H' ? bakes : 0 }),
  };
}

/**
 * The hand on the sphere's own fluid. deps: { gl, compile(fragment source) → { prog, u }, or null while the card is
 * still making it, createCube(res, fmt), deleteCube(cube), blitCube(target cube, program, faces a pass) }, all the
 * sphere engine's (fluid-sphere-gl.js).
 *   step({ hold, dt, velCube, simRes, fmt, mrtW })   one step: keep a picture of the flow if it is time, and pull
 *                         the flow (velCube is written and swapped). `hold`: { kind: 'S', part, list: [{ G, parts }] }
 *                         (tc-kernel.js), or null. Gives whether the flow was pulled.
 *   setClock(t), setRate(k), reset(), lost(), stats()   as createHoldGL has them.
 */
export function createSphereHoldGL(deps) {
  const gl = deps.gl, progs = new Map(), sources = new Map(), mat3 = new Float32Array(9), ringPool = createLruPool(2, (list) => free(list));
  let bank = [];
  let ring = [], times = new Float64Array(MAX_SLOTS), head = 0, count = 0, ringKey = '';
  let clock = 0, lastShot = -1e9, rate = null, pulls = 0, shots = 0, lastWeights = [0, 0, 0], lastKey = '', on = false;
  const rateNow = () => (rate === null ? HOLD_RATE_S : rate);
  const program = (w) => {
    if (progs.has(w)) return progs.get(w);
    if (!sources.has(w)) sources.set(w, buildFaceShader(HOLD_VEL_S_SPEC, w));
    let p = null;
    try { p = deps.compile(sources.get(w)); } catch { progs.set(w, null); }
    if (p) progs.set(w, p);
    return p;
  };
  const free = (list) => { for (const c of list) { try { if (c) deps.deleteCube(c); } catch { /* a lost context */ } } };
  function drop() {
    for (const list of ringPool.values()) free(list);
    ringPool.clear(); bank = [];
    ring = []; ringKey = ''; head = 0; count = 0; lastShot = -1e9;
  }
  const batch = holdWindow();
  function clearHistory() { head = 0; count = 0; lastShot = -1e9; }
  function reset() { batch.reset(); clearHistory(); }
  // (a kept picture is a cube of six faces: at most 96 a side, so that the ring stays under 16 MB on a fine sphere)
  const ringResOf = (simRes) => Math.min(simRes, 96);
  function ensureRing(simRes, fmt, slots) {
    const res = ringResOf(simRes), key = `${res}|${fmt.internal}|${fmt.format}|${fmt.type}`;
    if (ring.length === slots && ringKey === key) return true;
    bank = bankOf(ringPool, key);
    ring = Array.from({ length: slots }, (_, i) => bank[i] || null);
    ringKey = key; times = new Float64Array(slots);
    clearHistory();
    return true;
  }
  function placeInRing(simRes, fmt, i) {
    if (!ring[i]) { try { ring[i] = bank[i] = deps.createCube(ringResOf(simRes), fmt); } catch { ring[i] = null; } }
    return ring[i];
  }
  function step({ hold, dt, velCube, simRes, fmt, mrtW }) {
    on = !!(hold && Array.isArray(hold.list) && hold.list.length && hold.part > 0);
    if (!on) { if (count) reset(); lastKey = ''; return false; }
    const key = hold.key || '';
    if (key !== lastKey) { reset(); lastKey = key; }
    const start = batch.begin(hold.list.length);
    const off = !(rateNow() > 0);
    if (off && !count) return batch.fail('Loop feedback is off.');
    const p = program(mrtW);
    // (as on the other surfaces: said of a program that could not be made, not of one still being made)
    if (!p) return batch.fail(progs.has(mrtW) ? 'Loop feedback is unavailable.' : '');
    const list = hold.list, nGens = Math.min(MAX_GENS, list.length), u = p.u;
    let far = 0;
    for (let i = 0; i < list.length; i++) far = Math.max(far, (list[i].parts || 0) * hold.part);
    const every = far > 0 ? Math.max(1 / 24, far / (MAX_SLOTS - 4)) : 1e9;
    const slots = far > 0 ? Math.min(MAX_SLOTS, Math.ceil(far / every) + 3) : 2;
    if (!ensureRing(simRes, fmt, slots)) return batch.fail('No loop found. Velocity history is unavailable.');
    // (the new place is made before anything is bound: making it takes the texture unit that is in use)
    const keep = far > 0 && clock - lastShot >= every - 1e-6;
    if (keep && !placeInRing(simRes, fmt, head)) return batch.fail('No loop found. Velocity history is unavailable.');
    gl.useProgram(p.prog);
    // (every sampler names a unit that holds a cube: the flow's own, until a kept picture is put there)
    gl.uniform1i(u.uVelocity, velCube.read.attach(0));
    // 1. the flow as it is now, kept
    if (keep) {
      for (let i = 0; i < SPHERE_PAST_UNIS.length; i++) gl.uniform1i(u[SPHERE_PAST_UNIS[i]], 0);
      gl.uniform1i(u.uRes, ringResOf(simRes));
      gl.uniform1i(u.uCopy, 1);
      deps.blitCube(ring[head], p, mrtW);
      times[head] = clock; head = (head + 1) % ring.length; count = Math.min(ring.length, count + 1);
      lastShot = clock; shots++;
    }
    if (off) return batch.fail('Loop feedback is off.');
    // 2. the pull
    let any = false;
    gl.uniform1i(u.uRes, simRes);
    gl.uniform1i(u.uCopy, 0);
    for (let i = 0; i < MAX_GENS; i++) {
      const g = i < nGens ? list[(start + i) % list.length] : null;
      let w = 0, mixAB = 0, ua = 0, ub = 0;
      if (g) {
        const delay = (g.parts || 0) * hold.part;
        if (!(delay > 0)) w = 1;                                                    // (no time: the flow as it is now)
        else {
          const br = holdBracket(times, head, count, clock - delay);
          if (br && ring[br.a] && ring[br.b]) {
            w = 1;
            mixAB = br.a === br.b ? 0 : br.mix;
            if (mixAB <= 0) { ua = ring[br.a].attach(1 + 2 * i); ub = ua; }
            else if (mixAB >= 1) { ub = ring[br.b].attach(2 + 2 * i); ua = ub; }
            else { ua = ring[br.a].attach(1 + 2 * i); ub = ring[br.b].attach(2 + 2 * i); }
          }
        }
        gl.uniformMatrix3fv(u[SPHERE_G_UNIS[i]], false, toColMajor3(g.G, mat3));
      }
      lastWeights[i] = w;
      if (w > 0) any = true;
      gl.uniform1i(u[SPHERE_PAST_UNIS[2 * i]], w > 0 ? ua : 0);
      gl.uniform1i(u[SPHERE_PAST_UNIS[2 * i + 1]], w > 0 ? ub : 0);
      gl.uniform2f(u[SPHERE_MIX_UNIS[i]], mixAB, w);
    }
    if (!any) return false;
    gl.uniform1f(u.uRate, 1 - Math.exp(-rateNow() * Math.max(0, Math.min(0.1, dt))));
    deps.blitCube(velCube.write, p, mrtW);
    velCube.swap();
    pulls++;
    return true;
  }
  return {
    step, reset,
    /** Have the card make the program, in its idle time: whether it is there. */
    warm: (mrtW) => !!program(mrtW),
    setClock: (t) => { if (Number.isFinite(t)) { if (t < clock - 1e-6) reset(); clock = t; } },
    setRate: (k) => { rate = k === null || k === undefined ? null : Math.max(0, Math.min(4, Number(k) || 0)); return rateNow(); },
    getRate: () => rateNow(),
    dispose: () => { drop(); for (const p of progs.values()) if (p && p.prog) gl.deleteProgram(p.prog); progs.clear(); },
    lost: () => { batch.reset(); ringPool.clear(); bank = []; ring = []; ringKey = ''; progs.clear(); head = 0; count = 0; lastShot = -1e9; },
    stats: () => ({ ...batch.stats(), rate: rateNow(), clock, kept: count, slots: ring.length, res: ring[0] ? ring[0].res : 0, pulls, shots, weights: lastWeights.slice(), ready: progs.size > 0, kind: on ? 'S' : '', tables: 0 }),
  };
}
