// fluid-turn-gl.js — the film run backwards ("Time + Color" with a time reversal), on the fluid's own grid.
//
// Half of the copies of the surface's piece have a value that turns time round (tc-kernel.js, tcTurnOf; tc-turn.js
// has what is asked and why a fluid cannot do it). The fluid is one fluid that runs forwards, everywhere, and nothing
// of the film is ever laid into its ink. What is asked of a copy that runs backwards,
//
//     ink(y, s)   =  σ(ρ) · ink(ρ⁻¹ y, τ(ρ) − s)
//     flow(y, s)  =  − dρ · flow(ρ⁻¹ y, τ(ρ) − s)
//
// with ρ one symmetry that turns time round, is kept by the picture: the film of the fluid, carried over by ρ and run
// backwards, is a second exposure of the same fluid. Each side shows its own ink whole and the other's under it, less
// of the other's with the way in from the seam between the two (tc-turn.js, "The seam"; fluid-shaders-common.js,
// turnOver). For that:
//
//   a mark       for each place of the grid, whose side it is on (0 the fluid's, 1 the film's, a half on the seam) and
//                how much of the other side's ink it still shows: a walk over the walls of the surface's own piece,
//                each wall with whether the symmetry across it turns time round (tcTurnSide is the same walk), and
//                then the distance to the seam from where the walk ends (turnSeams: the seam's sides, in a small
//                picture of numbers)
//   a ring       one period and a little of the fluid, a picture of its ink and one of its flow TURN_SHOTS times a
//                period. The newest picture is always the fluid as it is now.
//   the partner  ρ⁻¹ y in the grid's own coordinates: on the fluid's torus a whole shuffle of it; on the hyperbolic
//                plane a table, baked once for a piece, as the hand's own are (fluid-hold-gl.js)
//   in a step    the flow of the copies that run backwards is set to the film's, turned and against itself, before
//                the fluid is kept from thinning or thickening, so that the copies that run forwards feel it across
//                the walls; and at the step's end a picture of the fluid is kept for the ring.
//   in a frame   the film's ink at the clock's time is made as a picture of its own (the layer), and the picture of
//                the piece that is shown is the two, each over the other by the mark. A zoom window lays its own fine
//                ink and the same layer over each other by the same mark (fluid-zoom-gl.js, fluid-hyp-zoom-gl.js).
//                Each shown picture is drawn on the scratch picture the ink's step keeps, so it takes no memory.
//
// Between two kept pictures the ink is carried along the film's own flow from each of them (two short steps each), and
// the two are faded into one another: a plain fade of pictures a sixth of a second apart would show every thread of
// ink twice.
//
// Until Sun 20 Dec 2026 the film's ink was laid into the fluid's own in the copies that run backwards. The flow then
// carried it across the walls into the copies that run forwards, where it was filmed again, turned and recoloured
// again, and never left: a well on such a wall drew stripes round itself, laid again in every period a little further
// along (his screenshots of that day). And the mark was a yes or a no for each cell of the grid: a wall was a stair
// of cells, and the two sides met as they were, which is a cut wherever the fluid at the wall is not the same before
// and after the turn's own moment.

import { GLSL_HEAD, QUAD_VS, createLruPool } from './gl-utils.js';
import { GLSL_HDR, HYP_MINKOWSKI_GLSL, TURN_OVER_GLSL } from './fluid-shaders-common.js';
import { MAX_FLUID_WALLS } from './domain-capacity.js';
import { toColMajor3 } from './gl-math.js';
import { TURN_MAX_WALLS, TURN_SEAM_MAX, turnEvery, turnSlots, turnNeed, turnTimes, turnBracket, turnSeams, turnZone, turnReach } from './tc-turn.js';

/** The ink's pictures together may take this much of the card's memory (bytes): on a touch device, and elsewhere. */
const INK_BUDGET_TOUCH = 48e6, INK_BUDGET = 120e6;
/** A picture of the flow is at most this many cells a side. */
const VEL_RES_MAX = 256;
/**
 * `edge`: the film's flow is all there is where the mark has reached it (the mark is a half at the seam: the fluid's
 * own side of the seam takes none of the film's flow). `flow` and `ink`: how much of the film's flow is laid and how
 * much of its ink is shown (1: all of it). `zone`: how far from the seam the two sides turn over, in the piece's own
 * measure (-1: as the nozzles' size has it, tc-turn.js TURN_ZONE; 0: a hard mark). `reach`: how far from the seam the
 * other side's ink is still shown (-1: as a copy's depth has it, TURN_REACH; 0: not at all). They are for a look at
 * what each brings to a picture (`orbiflow.jetsTurn({ band: { ink: 0 } })`), and nothing in the page sets them.
 */
const BAND = { edge: 0.9, flow: 1, ink: 1, zone: -1, reach: -1 };
/** What is said where the card has no room for the film's pictures, or cannot make one of its programs. */
const NO_ROOM = 'This device has no room to run the fluid backwards.';

/**
 * The mark, two numbers for the grid's place. The first, whose side it is on: 1 far inside a copy whose value turns
 * time round, 0 far inside one that runs forwards (tc-kernel.js, tcTurnSide), and within uZone of the seam between
 * the two so much that a place and its copy across the seam have 1 between them (tc-turn.js, turnShare). The second,
 * how much of the other side's ink it still shows: 1 on the seam, 0 from uReach on (turnVis).
 */
export const TURN_MASK_FS = GLSL_HDR + `
uniform int uKind;                       // (0: the hyperbolic plane, 1: a flat torus)
uniform int uRes;
uniform vec2 uDomCenter;
uniform vec2 uDomHalf;
uniform mat3 uPre;                       // (from the frame of the fluid's piece to the surface's own)
uniform vec2 uE1;                        // (the fluid's torus)
uniform vec2 uE2;
uniform vec4 uLatE;                      // (the surface's own lattice: its two slides)
uniform vec4 uLatInv;
uniform vec2 uLatR;                      // (1 where a slide turns time round)
uniform vec3 uP0;
uniform int uWalls;
uniform vec4 uTW[${TURN_MAX_WALLS}];     // (where the symmetry across a wall carries p0, and whether it turns time round)
uniform vec4 uTG0[${TURN_MAX_WALLS}];    // (that symmetry's inverse, its first two rows: the third is the model's own)
uniform vec4 uTG1[${TURN_MAX_WALLS}];
uniform sampler2D uSeam;                 // (the seam's sides near the piece, three cells a side: tc-turn.js, turnSeams)
uniform int uSeamN;
uniform float uZone;                     // (how far from the seam the sides turn over; 0: at the seam, a yes or a no)
uniform float uReach;                    // (how far from the seam the other side's ink is still shown; 0: not at all)
out vec4 o;` + HYP_MINKOWSKI_GLSL + `
void main() {
  vec2 uv = gl_FragCoord.xy / float(uRes);
  vec3 q;
  float side = 0.0;
  if (uKind == 0) {
    vec2 z = uvToZ(uv, uDomCenter, uDomHalf);
    if (dot(z, z) >= 0.94) { o = vec4(0.0); return; }
    q = uPre * fromDisc(z);
    q.z = sqrt(1.0 + q.x * q.x + q.y * q.y);
  } else {
    vec2 p = uv.x * uE1 + uv.y * uE2;
    vec2 d = p - uP0.xy;
    float i = floor(uLatInv.x * d.x + uLatInv.y * d.y + 0.5), j = floor(uLatInv.z * d.x + uLatInv.w * d.y + 0.5);
    p -= i * uLatE.xy + j * uLatE.zw;
    side = mod(abs(i) * uLatR.x + abs(j) * uLatR.y, 2.0);
    q = vec3(p, 1.0);
  }
  for (int s = 0; s < 96; s++) {
    int best = -1;
    float bd;
    if (uKind == 0) bd = q.z * (1.0 - 1e-6);
    else { vec2 e = q.xy - uP0.xy; bd = dot(e, e) - 1e-7; }
    for (int k = 0; k < ${TURN_MAX_WALLS}; k++) {
      if (k >= uWalls) break;
      vec3 w = uTW[k].xyz;
      float dd;
      if (uKind == 0) dd = q.z * w.z - q.x * w.x - q.y * w.y;
      else { vec2 e = q.xy - w.xy; dd = dot(e, e); }
      if (dd < bd) { bd = dd; best = k; }
    }
    if (best < 0) break;
    vec2 n = vec2(dot(uTG0[best].xyz, q), dot(uTG1[best].xyz, q));
    q = uKind == 0 ? vec3(n, sqrt(1.0 + n.x * n.x + n.y * n.y)) : vec3(n, 1.0);
    side = mod(side + uTW[best].w, 2.0);
  }
  // (the mark: whose side the place is on, and how much of the other side's ink it still shows)
  float back = side > 0.5 ? 1.0 : 0.0;
  if ((uZone <= 0.0 && uReach <= 0.0) || uSeamN <= 0) { o = vec4(back, 0.0, 0.0, 1.0); return; }
  // (q is the place's copy in the surface's own piece: how far it is from the nearest side of the seam. A side is a
  // line from m along e, over [lo, hi] of it; n is across it.)
  float near = 1e9;
  for (int k = 0; k < ${TURN_SEAM_MAX}; k++) {
    if (k >= uSeamN) break;
    vec4 sn = texelFetch(uSeam, ivec2(0, k), 0), sm = texelFetch(uSeam, ivec2(1, k), 0), se = texelFetch(uSeam, ivec2(2, k), 0);
    float d;
    if (uKind == 0) {
      float h = mdot(q, sn.xyz);
      float t = atanh(clamp(mdot(q, se.xyz) / max(1e-20, -mdot(q, sm.xyz)), -0.999999, 0.999999));
      float dt = t - clamp(t, sn.w, sm.w), ch = h * h / (1.0 + sqrt(1.0 + h * h)), sh = sinh(0.5 * dt), cd = 2.0 * sh * sh;
      d = 2.0 * asinh(sqrt(0.5 * (ch * (1.0 + cd) + cd)));
    } else {
      vec2 v = q.xy - sm.xy;
      float t = dot(v, se.xy), dt = t - clamp(t, sn.w, sm.w), h = dot(v, sn.xy);
      d = sqrt(h * h + dt * dt);
    }
    near = min(near, d);
  }
  float x = uZone > 0.0 ? clamp(near / uZone, 0.0, 1.0) : 1.0, r = 0.5 * x * (3.0 - x * x);
  float far = uReach > 0.0 ? clamp(near / uReach, 0.0, 1.0) : 1.0;
  o = vec4(0.5 + (back > 0.5 ? 0.5 : -0.5) * r, 1.0 - far * far * (3.0 - 2.0 * far), 0.0, 1.0);
}`;

/** A picture for the ring: the fluid as it is, at the ring's own size; the ink by its cube root, so that eight bits hold its faint ends. */
export const TURN_SHOT_FS = `${GLSL_HEAD}
uniform sampler2D uSrc;
uniform int uRes;
uniform float uEnc;
out vec4 o;
void main() {
  vec4 c = texture(uSrc, gl_FragCoord.xy / float(uRes));
  o = uEnc > 0.5 ? pow(max(c, vec4(0.0)), vec4(1.0 / 3.0)) : c;
}`;

// (what the passes begin with: how much of the film this place shows, and where its partner stands)
const TURN_PLACE_GLSL = `
uniform sampler2D uMask;
uniform sampler2D uLut;
uniform int uMode;                       // (1: a flat torus, 0: the hyperbolic plane)
uniform int uRes;
uniform vec4 uGM;                        // (the torus: ρ⁻¹ in its own coordinates, rows of the 2 x 2)
uniform vec2 uGT;
uniform float uGain;
uniform float uFlip;
uniform float uEdge;
// (how much of the film the place shows: a half at the seam)
float turnShare(vec2 uv) {
  float m = textureLod(uMask, uv, 0.0).r;
  return uFlip > 0.5 ? 1.0 - m : m;
}
// (how much of the film's flow the place takes: none on the fluid's own side of the seam)
float turnWeight(vec2 uv) { return smoothstep(0.5, uEdge, turnShare(uv)) * uGain; }
// (the partner's place; f: on the hyperbolic plane the table's own entry, x < -1.5 where there is none)
vec2 turnPartner(vec2 uv, ivec2 ij, out vec4 f) {
  if (uMode == 1) {
    f = vec4(0.0, 0.0, 1.0, 0.0);
    return fract(vec2(uGM.x * uv.x + uGM.y * uv.y + uGT.x, uGM.z * uv.x + uGM.w * uv.y + uGT.y));
  }
  f = texelFetch(uLut, ij, 0);
  return vec2(abs(f.x), f.y);
}`;

/** The flow of the copies that run backwards: the film's, carried over by ρ and against itself. */
export const TURN_VEL_FS = `${GLSL_HEAD}
uniform sampler2D uVelocity;
uniform sampler2D uVA, uVB, uVA2, uVB2;
uniform vec4 uGA;                        // (the torus: ρ⁻¹'s linear part in the plane, by rows: the flow is turned by its transpose)
uniform vec2 uMix;                       // (how far from A to B, of the film and of the film a period before)
uniform float uW2;                       // (how much of the film a period before)
out vec4 o;` + TURN_PLACE_GLSL + `
void main() {
  ivec2 ij = ivec2(gl_FragCoord.xy);
  vec2 uv = gl_FragCoord.xy / float(uRes);
  vec4 cur = texelFetch(uVelocity, ij, 0);
  float w = turnWeight(uv);
  if (w <= 0.0) { o = cur; return; }
  vec4 f;
  vec2 src = turnPartner(uv, ij, f);
  if (f.x < -1.5) { o = cur; return; }
  vec2 u = mix(texture(uVA, src).xy, texture(uVB, src).xy, uMix.x);
  if (uW2 > 0.0) u = mix(u, mix(texture(uVA2, src).xy, texture(uVB2, src).xy, uMix.y), uW2);
  vec2 v = uMode == 1
    ? vec2(uGA.x * u.x + uGA.z * u.y, uGA.y * u.x + uGA.w * u.y)
    : vec2(f.z * u.x + f.w * u.y, (f.x < 0.0 ? -1.0 : 1.0) * (-f.w * u.x + f.z * u.y));
  o = vec4(mix(cur.xy, -v, w), cur.zw);
}`;

/**
 * The layer: the film's ink at every place of the grid, each kept picture carried along the film's flow to the
 * film's time, carried over by ρ and its inks turned. It is a picture of its own; nothing of it goes into the fluid.
 */
export const TURN_LAYER_FS = GLSL_HDR + `
uniform sampler2D uIA, uIB, uVA, uVB, uIA2, uIB2, uVA2, uVB2;
uniform vec2 uDomCenter;
uniform vec2 uDomHalf;
uniform vec4 uInv;                       // (the torus: from the plane to its own coordinates)
uniform vec3 uT1;                        // (how far from A to B, and the seconds from A and to B)
uniform vec3 uT2;                        // (the same of the film a period before)
uniform float uW2;
uniform float uEnc;
uniform int uHueN;
uniform vec2 uHue[8];                    // (a colour's hue and how far the turn turns it, in turns of the wheel)
out vec4 o;` + HYP_MINKOWSKI_GLSL + TURN_PLACE_GLSL + `
vec4 dec(vec4 c) { return uEnc > 0.5 ? c * c * c : c; }
// (a flow as so much of the grid a second, at the place x of it)
vec2 gridFlow(vec2 x, vec2 v) {
  return uMode == 1
    ? vec2(uInv.x * v.x + uInv.y * v.y, uInv.z * v.x + uInv.w * v.y)
    : v / (2.0 * uDomHalf * lamH(clamp(x, 0.0, 1.0), uDomCenter, uDomHalf));
}
vec2 flowAt(sampler2D a, sampler2D b, vec2 x, float k) { return mix(texture(a, x).xy, texture(b, x).xy, k); }
// The film at the place x and a time between the pictures A and B: t = (how far from A to B, seconds since A, seconds
// to B). The ink now at x stood, at A's time, where the flow of the time between brings it from; and will stand, at
// B's, where it carries it to. Two short steps each way (the midpoint rule).
vec4 film(sampler2D ia, sampler2D ib, sampler2D va, sampler2D vb, vec2 x, vec3 t) {
  float ka = 0.5 * t.x, kb = 0.5 + 0.5 * t.x;
  vec2 fa = texture(va, x).xy, fb = texture(vb, x).xy;
  vec2 xm = x - 0.5 * t.y * gridFlow(x, mix(fa, fb, ka));
  vec2 xa = x - t.y * gridFlow(xm, flowAt(va, vb, xm, ka));
  vec2 xn = x + 0.5 * t.z * gridFlow(x, mix(fa, fb, kb));
  vec2 xb = x + t.z * gridFlow(xn, flowAt(va, vb, xn, kb));
  return mix(dec(texture(ia, xa)), dec(texture(ib, xb)), clamp(t.x, 0.0, 1.0));
}
// (jets.js, tcRecolour: the ink takes the turn of the colour it is nearest to in hue; how light and how strong it is stay)
vec3 recolour(vec3 c) {
  if (uHueN <= 0) return c;
  float mx = max(c.r, max(c.g, c.b)), mn = min(c.r, min(c.g, c.b)), d = mx - mn;
  if (mx < 1e-5 || d < 0.04 * mx) return c;
  float h = mx == c.r ? (c.g - c.b) / d : (mx == c.g ? (c.b - c.r) / d + 2.0 : (c.r - c.g) / d + 4.0);
  h = fract(h / 6.0);
  float best = 9.0, shift = 0.0;
  for (int k = 0; k < 8; k++) {
    if (k >= uHueN) break;
    float e = abs(h - uHue[k].x);
    e = min(e, 1.0 - e);
    if (e < best) { best = e; shift = uHue[k].y; }
  }
  if (shift == 0.0) return c;
  float x = fract(h + shift) * 6.0, i = floor(x), fr = x - i;
  float p = mn, q = mx - d * fr, t = mn + d * fr;
  return i < 1.0 ? vec3(mx, t, p) : i < 2.0 ? vec3(q, mx, p) : i < 3.0 ? vec3(p, mx, t) : i < 4.0 ? vec3(p, q, mx) : i < 5.0 ? vec3(t, p, mx) : vec3(mx, p, q);
}
void main() {
  ivec2 ij = ivec2(gl_FragCoord.xy);
  vec2 uv = gl_FragCoord.xy / float(uRes);
  vec4 f;
  vec2 src = turnPartner(uv, ij, f);
  if (f.x < -1.5) { o = vec4(0.0); return; }
  vec4 c = film(uIA, uIB, uVA, uVB, src, uT1);
  if (uW2 > 0.0) c = mix(c, film(uIA2, uIB2, uVA2, uVB2, src, uT2), uW2);
  c = clamp(c, vec4(0.0), vec4(1.0));
  c.rgb = recolour(c.rgb);
  o = c;
}`;

/**
 * The picture of the piece that is shown: the fluid's own ink and the film's, each side's own over the other's
 * (TURN_OVER_GLSL), by the mark. `uGain`: how much of the film is there (it comes in by degrees when a solve ends).
 */
export const TURN_SHOW_FS = `${GLSL_HEAD}
uniform sampler2D uSrc;                  // (the fluid's own ink, as it is shown)
uniform sampler2D uLayer;                // (the film's, at the clock's time)
uniform sampler2D uMask;
uniform int uRes;
uniform float uGain;
uniform float uFlip;
out vec4 o;
${TURN_OVER_GLSL}
void main() {
  vec2 uv = gl_FragCoord.xy / float(uRes);
  vec4 c = textureLod(uSrc, uv, 0.0);
  if (!(uGain > 0.0)) { o = c; return; }
  vec2 m = clamp(textureLod(uMask, uv, 0.0).rg, 0.0, 1.0);
  if (uFlip > 0.5) m.x = 1.0 - m.x;
  o = turnOver(c, textureLod(uLayer, uv, 0.0), m.x, m.y, uGain);
}`;

/**
 * The programs of the film run backwards, by name, for the engine, which has the card make them in its idle time
 * (fluid-gl.js, LAZY_WARM_LIST). The table of the partner on the hyperbolic plane is the hand's own (HOLD_PROGRAMS.table).
 */
export const TURN_PROGRAMS = Object.freeze({
  mask: Object.freeze([QUAD_VS, TURN_MASK_FS, false]),
  shot: Object.freeze([QUAD_VS, TURN_SHOT_FS, false]),
  vel: Object.freeze([QUAD_VS, TURN_VEL_FS, false]),
  layer: Object.freeze([QUAD_VS, TURN_LAYER_FS, false]),
  show: Object.freeze([QUAD_VS, TURN_SHOW_FS, false]),
});

/** How many cells a side a picture of the ink has, for a grid of `dye` cells: as many, within the memory it may take. */
export function turnInkRes(dye, slots, touch) {
  const most = Math.floor(Math.sqrt((touch ? INK_BUDGET_TOUCH : INK_BUDGET) / (4 * Math.max(1, slots))) / 64) * 64;
  return Math.max(128, Math.min(dye, most));
}

const bankOf = (pool, key) => {
  const bank = pool.get(key) || [];
  pool.set(key, bank);
  pool.trim(key);
  return bank;
};

/**
 * The film run backwards. deps: { gl, program(name), createFbo(w, h, internal, format, type, filter, wrap) }; `program`
 * gives one of TURN_PROGRAMS or the hand's 'table', or null while the card is still making it: nothing is shown
 * backwards until all are there, and the ring is kept from then on.
 *   flow(ctx, turn, domain)   in a step, before the fluid is kept from thinning: the flow of the copies that run
 *                             backwards. Gives whether it wrote the flow.
 *   ink(ctx, turn, domain)    at the end of a step: a picture of the fluid for the ring. Nothing is laid into the ink.
 *                             `turn`: tc-kernel.js's (tcTurnOf), with `hues` where it moves the colours (tc-turn.js), or null.
 *   show(ctx, turn, domain, src)   before a frame is drawn: the film's ink at the clock's time (the layer), and the
 *                             picture of the piece with it, of `src` (the fluid's own ink as it is shown). Gives that
 *                             picture, or null where nothing of the film is shown: `src` is then the picture.
 *   layer()                   what a zoom window weighs its own ink with, after a show() that gave a picture:
 *                             { mark, layer, res, gain, flip, key } (the mark and the layer are pictures of the piece), else null
 *   setClock(t)               the jets' clock at the end of the step (a clock that goes back starts the film again)
 *   setGain(k)                how much of the film is shown, 0 to 1 (0: the ring is kept and nothing is shown)
 *   setFlip(on)               the other half of the copies is the one that is shown backwards
 *   setNozzle(r)              the nozzles' radius, by which the zone at the seam is sized (tc-turn.js, turnZone)
 *   reset()                   forget the film
 *   stats()                   { on, ready, covered, need, kept, slots, inkRes, velRes, bytes, gain, flip, shown, shots, bakes, misses,
 *                               zone, reach, seam, depth, problem, stuck (the card cannot do it: nothing will change that for this piece) }
 */
export function createTurnGL(deps) {
  const gl = deps.gl;
  const free = (list) => { for (const f of list) { try { if (f && f.tex) gl.deleteTexture(f.tex); if (f && f.fbo) gl.deleteFramebuffer(f.fbo); } catch { /* a lost context */ } } };
  const inkPool = createLruPool(2, free), velPool = createLruPool(2, free);
  let inkBank = [], velBank = [], ink = [], vel = [], times = new Float64Array(2);
  let newest = -1, count = 0, frozen = true, lastFrozen = -1e9, slots = 0, every = 1, need = Infinity;
  let inkRes = 0, velRes = 0, ringKey = '', filmKey = '';
  let mask = null, maskKey = '', maskRes = 0, seamTex = null, zone = 0, reach = 0, seamN = 0, depth = 0;
  let lutSim = null, lutDye = null, lutKey = '', lutDims = '';
  // (the film's layer: made once for each step of the fluid, at the ink's own size)
  let layerFbo = null, showDims = '';
  let serial = 0, shownOf = -1, shownOk = false;
  let clock = 0, gain = 0, flip = 0, nozzle = 0, on = false, baked = false, stuck = false, problem = '';
  let shown = 0, shots = 0, bakes = 0, misses = 0;
  const mat3 = new Float32Array(9), wallW = new Float32Array(4 * TURN_MAX_WALLS), wallG0 = new Float32Array(4 * TURN_MAX_WALLS),
    wallG1 = new Float32Array(4 * TURN_MAX_WALLS), hueBuf = new Float32Array(16), seamNone = new Float32Array(12 * TURN_SEAM_MAX);
  const band = { ...BAND };
  const layerOut = { mark: null, layer: null, res: 0, gain: 0, flip: 0, key: '' };

  let progs = {};
  const failed = new Set();
  function program(name) {
    if (progs[name] || failed.has(name)) return progs[name] || null;
    try { progs[name] = deps.program(name) || null; } catch { failed.add(name); }
    return progs[name];
  }

  function forget() { newest = -1; count = 0; frozen = true; lastFrozen = -1e9; serial++; shownOk = false; }
  function reset() { forget(); problem = ''; stuck = false; }
  function dropTables() {
    free([mask, lutSim, lutDye, layerFbo]);
    if (seamTex) { try { gl.deleteTexture(seamTex); } catch { /* a lost context */ } }
    mask = lutSim = lutDye = layerFbo = seamTex = null; maskKey = lutKey = lutDims = showDims = ''; maskRes = 0; shownOk = false;
  }
  function drop() {
    for (const list of inkPool.values()) free(list);
    for (const list of velPool.values()) free(list);
    inkPool.clear(); velPool.clear(); inkBank = []; velBank = []; ink = []; vel = []; ringKey = '';
    forget();
  }
  const fail = (why) => { problem = why; return false; };

  /** What of the fluid's piece the film, the mark and the table are of. */
  function pieceKey(ctx, domain) {
    if (domain.kind === 'E') return `E|${domain.e1[0]},${domain.e1[1]}|${domain.e2[0]},${domain.e2[1]}`;
    const box = ctx.domainBox(domain), walls = Array.isArray(domain.walls) ? domain.walls.length : 0;
    return `H|${box.cx}|${box.cy}|${box.hx}|${box.hy}|${walls}|${ctx.inradiusCosh}`;
  }

  /**
   * The ring. Its pictures have the size that suits the fluid's grids as they are when a film begins; a film that is
   * running keeps its pictures where the engine changes its grids under it (the pictures are read between their own
   * cells, whatever the grid's). A place in the ring is made when its first picture is kept.
   */
  function ensureRing(ctx, turn, isE) {
    const n = turnSlots(turn.period), vf = ctx.velFmt, key = `${n}|${isE ? 'r' : 'c'}|${vf.internal}|${vf.type}`;
    const wantInk = turnInkRes(ctx.DYE_RES, n, !!(ctx.dev && ctx.dev.isTouch)), wantVel = Math.min(ctx.SIM_RES, VEL_RES_MAX);
    if (key === ringKey && (count > 0 || (wantInk === inkRes && wantVel === velRes))) return;
    inkBank = bankOf(inkPool, `${wantInk}|${isE ? 'r' : 'c'}`);
    velBank = bankOf(velPool, `${wantVel}|${isE ? 'r' : 'c'}|${vf.internal}|${vf.type}`);
    ink = Array.from({ length: n }, (_, i) => inkBank[i] || null);
    vel = Array.from({ length: n }, (_, i) => velBank[i] || null);
    times = new Float64Array(n);
    slots = n; inkRes = wantInk; velRes = wantVel; ringKey = key;
    every = turnEvery(turn.period); need = turnNeed(turn.period);
    forget();
  }
  function place(ctx, i, isE) {
    const wrap = isE ? gl.REPEAT : gl.CLAMP_TO_EDGE, vf = ctx.velFmt;
    try {
      if (!ink[i]) ink[i] = inkBank[i] = deps.createFbo(inkRes, inkRes, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.LINEAR, wrap);
      if (!vel[i]) vel[i] = velBank[i] = deps.createFbo(velRes, velRes, vf.internal, vf.format, vf.type, vf.filter || gl.LINEAR, wrap);
    } catch { return false; }
    return !!(ink[i] && vel[i]);
  }

  /** The seam's sides as a picture of numbers, three cells a side (tc-turn.js, turnSeams): made once, written at each bake. */
  function seamPicture(data) {
    try {
      if (!seamTex) {
        seamTex = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, seamTex);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      } else gl.bindTexture(gl.TEXTURE_2D, seamTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, 3, TURN_SEAM_MAX, 0, gl.RGBA, gl.FLOAT, data);
      gl.bindTexture(gl.TEXTURE_2D, null);
    } catch { seamTex = null; }
    return !!seamTex;
  }

  /**
   * The mark, baked when the piece, the assignment, the grid or the zone is another: how much of the film each place
   * shows. The seam's sides are worked out here once for it (a few milliseconds at most).
   */
  function ensureMask(ctx, turn, domain, isE, pk) {
    const res = ctx.DYE_RES, key = `${turn.key}|${pk}|${res}|${nozzle.toFixed(5)}|${band.zone}|${band.reach}`;
    if (mask && key === maskKey) return true;
    const p = program('mask');
    if (!p) return false;
    if (!mask || maskRes !== res) {
      free([mask]); mask = null;
      try { mask = deps.createFbo(res, res, gl.RG8, gl.RG, gl.UNSIGNED_BYTE, gl.LINEAR, isE ? gl.REPEAT : gl.CLAMP_TO_EDGE); } catch { mask = null; }
      if (!mask) return false;
      maskRes = res;
    }
    // (the seam: first how deep a copy is, by which the zone and the reach are held, then the sides within the reach)
    const s0 = turnSeams(turn, 0);
    depth = s0 ? s0.depth : 0;
    zone = !s0 ? 0 : band.zone >= 0 ? band.zone : turnZone(s0, nozzle);
    reach = !s0 ? 0 : band.reach >= 0 ? band.reach : turnReach(s0, zone);
    const seams = zone > 0 || reach > 0 ? turnSeams(turn, Math.max(zone, reach)) : null;
    seamN = seams ? seams.n : 0;
    if (!seamPicture(seams ? seams.data : seamNone)) { seamN = 0; zone = 0; reach = 0; }
    const u = p.u, walls = turn.walls, n = Math.min(TURN_MAX_WALLS, walls.length);
    wallW.fill(0); wallG0.fill(0); wallG1.fill(0);
    for (let i = 0; i < n; i++) {
      const wl = walls[i], g = wl.gInv, o = 4 * i;
      wallW[o] = wl.w[0]; wallW[o + 1] = wl.w[1]; wallW[o + 2] = wl.w[2]; wallW[o + 3] = wl.r ? 1 : 0;
      wallG0[o] = g[0]; wallG0[o + 1] = g[1]; wallG0[o + 2] = g[2];
      wallG1[o] = g[3]; wallG1[o + 1] = g[4]; wallG1[o + 2] = g[5];
    }
    gl.useProgram(p.prog);
    gl.uniform1i(u.uKind, isE ? 1 : 0);
    gl.uniform1i(u.uRes, res);
    gl.uniform1i(u.uWalls, n);
    gl.uniform4fv(u.uTW, wallW); gl.uniform4fv(u.uTG0, wallG0); gl.uniform4fv(u.uTG1, wallG1);
    gl.uniform3f(u.uP0, turn.p0[0], turn.p0[1], turn.p0[2] === undefined ? 1 : turn.p0[2]);
    gl.uniform1i(u.uSeamN, seamN);
    gl.uniform1f(u.uZone, seamN > 0 ? zone : 0);
    gl.uniform1f(u.uReach, seamN > 0 ? reach : 0);
    gl.activeTexture(gl.TEXTURE0 + 3);
    gl.bindTexture(gl.TEXTURE_2D, seamTex);
    gl.uniform1i(u.uSeam, 3);
    if (isE) {
      const L = turn.lat;
      gl.uniform2f(u.uE1, domain.e1[0], domain.e1[1]);
      gl.uniform2f(u.uE2, domain.e2[0], domain.e2[1]);
      gl.uniform4f(u.uLatE, L.e1[0], L.e1[1], L.e2[0], L.e2[1]);
      gl.uniform4f(u.uLatInv, L.inv[0], L.inv[1], L.inv[2], L.inv[3]);
      gl.uniform2f(u.uLatR, L.ra, L.rb);
    } else {
      const box = ctx.domainBox(domain);
      gl.uniform2f(u.uDomCenter, box.cx, box.cy);
      gl.uniform2f(u.uDomHalf, box.hx, box.hy);
      gl.uniformMatrix3fv(u.uPre, false, toColMajor3(turn.pre || [1, 0, 0, 0, 1, 0, 0, 0, 1], mat3));
    }
    ctx.blit(mask.fbo, res, res);
    gl.activeTexture(gl.TEXTURE0 + 3);
    gl.bindTexture(gl.TEXTURE_2D, null);
    maskKey = key; bakes++; shownOk = false;
    return true;
  }

  /**
   * The hyperbolic plane: where ρ⁻¹ takes each place of the two grids, brought home into the fluid's piece, and how
   * the flow is turned on the way (the hand's own table program, here for every place of the grid: the places beside
   * the piece are given their film as the piece's own are).
   */
  function ensureTables(ctx, turn, domain, pk) {
    const SIM = ctx.SIM_RES, DYE = ctx.DYE_RES, fs = ctx.lutFmt, fd = ctx.displayUvFmt || ctx.lutFmt;
    const walls = Array.isArray(domain.walls) ? domain.walls.length : 0;
    if (!fs || !fd || !walls) return false;
    const dims = `${SIM}|${DYE}|${fs.internal}|${fd.internal}`, key = `${turn.key}|${pk}|${dims}`;
    if (lutSim && lutDye && key === lutKey) return true;
    const p = program('table');
    if (!p) return false;
    if (!lutSim || !lutDye || dims !== lutDims) {
      free([lutSim, lutDye]); lutSim = lutDye = null;
      try {
        lutSim = deps.createFbo(SIM, SIM, fs.internal, fs.format, fs.type, gl.NEAREST);
        lutDye = deps.createFbo(DYE, DYE, fd.internal, fd.format, fd.type, gl.NEAREST);
      } catch { free([lutSim, lutDye]); lutSim = lutDye = null; }
      if (!lutSim || !lutDye) return false;
      lutDims = dims;
    }
    const u = p.u, box = ctx.domainBox(domain), G = turn.G;
    const det = G[0] * (G[4] * G[8] - G[5] * G[7]) - G[1] * (G[3] * G[8] - G[5] * G[6]) + G[2] * (G[3] * G[7] - G[4] * G[6]);
    gl.useProgram(p.prog);
    if (u.uFoldSim != null) gl.uniform1i(u.uFoldSim, ctx.foldSimFbo.attach(0));
    if (u.uHasFoldSim != null) gl.uniform1i(u.uHasFoldSim, 0);
    gl.uniform2f(u.uDomCenter, box.cx, box.cy);
    gl.uniform2f(u.uDomHalf, box.hx, box.hy);
    gl.uniform1i(u.uWallCount, Math.min(MAX_FLUID_WALLS, walls));
    gl.uniform1i(u.uMaxFoldSteps, ctx.MAX_FOLD_STEPS || 40);
    gl.uniform1f(u.uInradiusCosh, ctx.inradiusCosh);
    gl.uniformMatrix3fv(u.uPreM, false, toColMajor3(G, mat3));
    gl.uniform1f(u.uPreDet, det < 0 ? -1 : 1);
    gl.uniform1i(u.uRes, SIM);
    ctx.blit(lutSim.fbo, SIM, SIM);
    gl.uniform1i(u.uRes, DYE);
    ctx.blit(lutDye.fbo, DYE, DYE);
    lutKey = key; bakes++; shownOk = false;
    return true;
  }

  const filmKeyOf = (ctx, turn, domain) => `${turn.key}|${pieceKey(ctx, domain)}|${flip}`;

  /** Whether the turn can be worked on this piece at all, and what it needs is there: programs, the ring, the mark, the tables. */
  function ready(ctx, turn, domain) {
    on = false;
    if (!turn || !domain || !(turn.period > 0)) { if (count) forget(); filmKey = ''; problem = ''; stuck = false; return false; }
    const isE = domain.kind === 'E';
    on = true;
    // (each is asked for, so that the card makes them side by side)
    const pm = program('mask'), ps = program('shot'), pv = program('vel'), pl = program('layer'), pw = program('show'), pt = isE ? true : program('table');
    if (!pm || !ps || !pv || !pl || !pw || !pt) {
      stuck = ['mask', 'shot', 'vel', 'layer', 'show', 'table'].some((k) => failed.has(k));
      return fail(stuck ? NO_ROOM : '');
    }
    const pk = pieceKey(ctx, domain), key = `${turn.key}|${pk}|${flip}`;
    if (key !== filmKey) { forget(); filmKey = key; stuck = false; }
    if (stuck) return fail(NO_ROOM);
    ensureRing(ctx, turn, isE);
    problem = '';
    // (the mark and the tables are baked once the film has run a while: under a slider the piece is another at every
    // step, the film starts again with each, and nothing is baked for a piece that is gone the next moment)
    baked = false;
    if (count >= 3) {
      baked = ensureMask(ctx, turn, domain, isE, pk) && (isE || ensureTables(ctx, turn, domain, pk));
      // (the programs are there, so what is missing is a picture the card would not give: it will not give it later)
      if (!baked) { stuck = true; forget(); return fail(NO_ROOM); }
    }
    return true;
  }

  /** What the film shows at the clock's time: the pictures round it, or null where the ring does not hold them yet. */
  function nowOf(turn) {
    const t = turnTimes(clock, turn.at * turn.part, turn.period);
    const b1 = turnBracket(times, newest, count, t.at);
    if (!b1 || !ink[b1.a] || !ink[b1.b]) return null;
    const b2 = t.w2 > 0 ? turnBracket(times, newest, count, t.at2) : null;
    if (t.w2 > 0 && (!b2 || !ink[b2.a] || !ink[b2.b])) return null;
    return { b1, b2, w2: b2 ? t.w2 : 0 };
  }

  function setPlace(ctx, p, turn, domain, res, lut) {
    const u = p.u, isE = domain.kind === 'E';
    gl.uniform1i(u.uMode, isE ? 1 : 0);
    gl.uniform1i(u.uRes, res);
    gl.uniform1i(u.uMask, mask.attach(1));
    gl.uniform1i(u.uLut, isE ? 1 : lut.attach(2));
    if (isE) {
      const F = turn.flat;
      gl.uniform4f(u.uGM, F.M[0], F.M[1], F.M[2], F.M[3]);
      gl.uniform2f(u.uGT, F.t[0], F.t[1]);
    }
    gl.uniform1f(u.uGain, gain);
    gl.uniform1f(u.uFlip, flip);
    gl.uniform1f(u.uEdge, band.edge);
  }

  function flow(ctx, turn, domain) {
    if (!ready(ctx, turn, domain) || !baked || !(gain > 0)) return false;
    const now = nowOf(turn);
    if (!now) { misses++; return false; }
    const p = progs.vel, u = p.u, SIM = ctx.SIM_RES, isE = domain.kind === 'E', { b1, b2, w2 } = now;
    gl.useProgram(p.prog);
    setPlace(ctx, p, turn, domain, SIM, lutSim);
    if (band.flow !== 1) gl.uniform1f(u.uGain, gain * Math.max(0, Math.min(1, band.flow)));
    gl.uniform1i(u.uVelocity, ctx.velFbo.read.attach(0));
    const ua = vel[b1.a].attach(3), ub = vel[b1.b].attach(4);
    gl.uniform1i(u.uVA, ua); gl.uniform1i(u.uVB, ub);
    gl.uniform1i(u.uVA2, b2 ? vel[b2.a].attach(5) : ua); gl.uniform1i(u.uVB2, b2 ? vel[b2.b].attach(6) : ub);
    gl.uniform2f(u.uMix, Math.max(0, Math.min(1, b1.mix)), b2 ? Math.max(0, Math.min(1, b2.mix)) : 0);
    gl.uniform1f(u.uW2, w2);
    if (isE) { const A = turn.flat.A; gl.uniform4f(u.uGA, A[0], A[1], A[2], A[3]); }
    ctx.blit(ctx.velFbo.write.fbo, SIM, SIM);
    ctx.velFbo.swap();
    return true;
  }

  /** The fluid as it is now, kept: the newest picture, which stays where a sixth of a second has gone by since the last that stayed. */
  function keep(ctx, isE) {
    if (count > 0 && clock - times[newest] > 4 * every) forget();                    // (a hole in the film: it starts again)
    let w = newest;
    if (count === 0 || (frozen && clock - times[newest] > 1e-6)) { w = (newest + 1) % slots; count = Math.min(slots, count + 1); }
    if (!place(ctx, w, isE)) { forget(); stuck = true; return fail(NO_ROOM); }
    const p = progs.shot, u = p.u;
    gl.useProgram(p.prog);
    gl.uniform1i(u.uSrc, ctx.dyeFbo.read.attach(0));
    gl.uniform1i(u.uRes, inkRes);
    gl.uniform1f(u.uEnc, 1);
    ctx.blit(ink[w].fbo, inkRes, inkRes);
    gl.uniform1i(u.uSrc, ctx.velFbo.read.attach(0));
    gl.uniform1i(u.uRes, velRes);
    gl.uniform1f(u.uEnc, 0);
    ctx.blit(vel[w].fbo, velRes, velRes);
    times[w] = clock; newest = w;
    frozen = count === 1 || clock - lastFrozen >= every - 1e-6;
    if (frozen) lastFrozen = clock;
    shots++;
    return true;
  }

  /** The end of a step: a picture of the fluid for the ring. Gives whether a film is there to be shown. */
  function inkStep(ctx, turn, domain) {
    serial++;
    if (!ready(ctx, turn, domain)) return false;
    keep(ctx, domain.kind === 'E');
    return baked && gain > 0;
  }

  /** The film's layer, at the ink's own size and of its kind: the one picture the two exposures keep. */
  function ensureShow(ctx, isE) {
    const DYE = ctx.DYE_RES, df = ctx.dyeFmt, dims = df ? `${DYE}|${df.internal}|${df.type}|${isE ? 'r' : 'c'}` : '';
    if (!df) return false;
    if (layerFbo && dims === showDims) return true;
    free([layerFbo]); layerFbo = null; shownOk = false;
    try { layerFbo = deps.createFbo(DYE, DYE, df.internal, df.format, df.type, gl.LINEAR, isE ? gl.REPEAT : gl.CLAMP_TO_EDGE); } catch { layerFbo = null; }
    showDims = layerFbo ? dims : '';
    return !!showDims;
  }

  /**
   * Before a frame is drawn: the layer at the clock's time, and the picture of the piece with it. The same picture is
   * given again where nothing has stepped since (a frame of a stopped print, under a hand that moves the view).
   */
  function show(ctx, turn, domain, src) {
    layerOut.mark = null;
    if (!turn || !domain || !src || !on || !baked || !mask || !(gain > 0) || stuck || filmKeyOf(ctx, turn, domain) !== filmKey) { shownOk = false; return null; }
    const share = Math.max(0, Math.min(1, band.ink)) * gain;
    if (!(share > 0)) { shownOk = false; return null; }
    const isE = domain.kind === 'E', DYE = ctx.DYE_RES, out = ctx.dyeTmpFbo;
    if (!out || (!isE && !lutDye)) { shownOk = false; return null; }
    // (the layer: once for each step of the fluid)
    if (!(shownOk && shownOf === serial && layerFbo)) {
      shownOk = false;
      const now = nowOf(turn);
      if (!now) { misses++; return null; }
      if (!ensureShow(ctx, isE)) { stuck = true; forget(); problem = NO_ROOM; return null; }
      const p = progs.layer, u = p.u, { b1, b2, w2 } = now;
      gl.useProgram(p.prog);
      setPlace(ctx, p, turn, domain, DYE, lutDye);
      const ia = ink[b1.a].attach(3), ib = ink[b1.b].attach(4), va = vel[b1.a].attach(5), vb = vel[b1.b].attach(6);
      gl.uniform1i(u.uIA, ia); gl.uniform1i(u.uIB, ib); gl.uniform1i(u.uVA, va); gl.uniform1i(u.uVB, vb);
      gl.uniform1i(u.uIA2, b2 ? ink[b2.a].attach(7) : ia); gl.uniform1i(u.uIB2, b2 ? ink[b2.b].attach(8) : ib);
      gl.uniform1i(u.uVA2, b2 ? vel[b2.a].attach(9) : va); gl.uniform1i(u.uVB2, b2 ? vel[b2.b].attach(10) : vb);
      gl.uniform3f(u.uT1, b1.mix, b1.da, b1.db);
      if (b2) gl.uniform3f(u.uT2, b2.mix, b2.da, b2.db); else gl.uniform3f(u.uT2, 0, 0, 0);
      gl.uniform1f(u.uW2, w2);
      gl.uniform1f(u.uEnc, 1);
      if (isE) {
        const inv = domain.inv;
        gl.uniform4f(u.uInv, inv[0], inv[1], inv[2], inv[3]);
      } else {
        const box = ctx.domainBox(domain);
        gl.uniform2f(u.uDomCenter, box.cx, box.cy);
        gl.uniform2f(u.uDomHalf, box.hx, box.hy);
      }
      const hues = Array.isArray(turn.hues) ? turn.hues : null, hn = hues ? Math.min(8, hues.length) : 0;
      gl.uniform1i(u.uHueN, hn);
      if (hn && u.uHue != null) {
        hueBuf.fill(0);
        for (let i = 0; i < hn; i++) { hueBuf[2 * i] = hues[i][0]; hueBuf[2 * i + 1] = hues[i][1]; }
        gl.uniform2fv(u.uHue, hueBuf);
      }
      ctx.blit(layerFbo.fbo, DYE, DYE);
      shownOk = true; shownOf = serial;
      shown++;
    }
    // (the picture: at every frame, on the scratch picture of the ink's step, which nothing reads between two steps.
    // So the two exposures hold no picture of their own but the layer, and nothing of the film can reach the fluid.)
    const q = progs.show, v = q.u;
    gl.useProgram(q.prog);
    gl.uniform1i(v.uSrc, src.attach(0));
    gl.uniform1i(v.uLayer, layerFbo.attach(1));
    gl.uniform1i(v.uMask, mask.attach(2));
    gl.uniform1i(v.uRes, DYE);
    gl.uniform1f(v.uGain, share);
    gl.uniform1f(v.uFlip, flip);
    ctx.blit(out.fbo, DYE, DYE);
    layerOut.mark = mask; layerOut.layer = layerFbo; layerOut.res = DYE; layerOut.gain = share; layerOut.flip = flip; layerOut.key = maskKey;
    return out;
  }

  const bytes = () => {
    let n = 0;
    for (const f of ink) if (f) n += 4 * inkRes * inkRes;
    for (const f of vel) if (f) n += 4 * velRes * velRes;
    if (mask) n += 2 * maskRes * maskRes;
    if (lutSim) n += 16 * lutSim.w * lutSim.h;
    if (lutDye) n += 8 * lutDye.w * lutDye.h;
    if (layerFbo) n += 8 * layerFbo.w * layerFbo.h;
    return n;
  };
  const covered = () => (count > 1 ? times[newest] - times[(newest - count + 1 + 2 * slots) % slots] : 0);

  return {
    flow, ink: inkStep, show, reset,
    /** What a zoom window weighs its own ink with, after a show() that gave a picture; else null. */
    layer: () => (shownOk && layerOut.mark ? layerOut : null),
    setClock: (t) => { if (Number.isFinite(t)) { if (t < clock - 1e-6) forget(); clock = t; } },
    setGain: (k) => { gain = Math.max(0, Math.min(1, Number(k) || 0)); return gain; },
    setFlip: (v) => { const f = v ? 1 : 0; if (f !== flip) { flip = f; forget(); } return flip; },
    setNozzle: (r) => { if (Number.isFinite(r) && r >= 0) nozzle = r; return nozzle; },
    setBand: (b) => { if (b && typeof b === 'object') for (const k of Object.keys(band)) if (Number.isFinite(b[k])) band[k] = b[k]; return { ...band }; },
    /** The mark's own picture, for a check that reads it: { tex, fbo, res } or null. */
    mark: () => (mask ? { tex: mask.tex, fbo: mask.fbo, res: maskRes, key: maskKey } : null),
    markRes: () => maskRes,
    markKey: () => maskKey,
    dispose: () => { drop(); dropTables(); progs = {}; failed.clear(); },
    lost: () => { inkPool.clear(); velPool.clear(); inkBank = []; velBank = []; ink = []; vel = []; ringKey = ''; filmKey = ''; mask = lutSim = lutDye = layerFbo = seamTex = null; maskKey = lutKey = lutDims = showDims = ''; maskRes = 0; inkRes = velRes = 0; progs = {}; failed.clear(); stuck = false; forget(); },
    stats: () => ({
      on, ready: on && !problem && baked && covered() >= need, covered: covered(), need: Number.isFinite(need) ? need : 0, kept: count, slots,
      inkRes, velRes, bytes: bytes(), gain, flip, clock, shown, shots, bakes, misses, zone, reach, seam: seamN, depth, problem, stuck,
      // (the mark is a yes or a no, and the picture has a cut at the seam: no side of the seam was found for it)
      hard: !!mask && (seamN === 0 || !(zone > 0 || reach > 0)),
    }),
  };
}
