// fluid-turn-shaders.js — the programs of the film run backwards (fluid-turn-gl.js): the mark of whose side a place is on, a picture for
// the ring, the flow and the ink of the copies that run backwards, and the two exposures over each other. On the ball the mark, the ring
// and the layer are pictures of a page (TURN_PAGE_GLSL), and what reads them writes the faces of its cubes.

import { GLSL_HEAD, QUAD_VS } from './gl-utils.js';
import { GLSL_HDR, HYP_MINKOWSKI_GLSL, TURN_OVER_GLSL } from './fluid-shaders-common.js';
import { GROUP_GLSL, buildFaceShader } from './fluid-sphere-cube.js';
import { TURN_MAX_WALLS, TURN_SEAM_MAX } from './tc-turn.js';

/**
 * The ball's page (tc-turn.js, "The page"): a box of Lambert's equal-area map about its middle, [-uHalf, uHalf] each way. Where a place s of
 * it stands on the ball, in the page's own frame (pageDir), and back from the ball itself (pageAt; pageUv: in the picture of the page);
 * and a flow v at such a place as so much of s a second (pageStep), and back (pageFlow).
 */
export const TURN_PAGE_GLSL = `
uniform mat3 uPage;                      // (from the page's own frame to the ball)
uniform vec2 uHalf;
vec3 pageDir(vec2 s) {
  float r2 = dot(s, s);
  if (r2 > 2.0) { s *= sqrt(2.0 / r2); r2 = 2.0; }
  return vec3(s * sqrt(2.0 - r2), 1.0 - r2);
}
// (past the equator 1 + z is told by what is small in it: the point opposite lies all round the page, and not at its middle)
vec2 pageAt(vec3 h) {
  vec3 d = h * uPage;
  return d.xy / sqrt(max(1e-12, d.z < 0.0 ? dot(d.xy, d.xy) / (1.0 - d.z) : 1.0 + d.z));
}
vec2 pageUv(vec2 s) { return s / (2.0 * uHalf) + 0.5; }
vec2 pageStep(vec3 d, vec3 v) { float n2 = max(1e-4, 1.0 + d.z), n = sqrt(n2); return v.xy / n - (0.5 * v.z / (n * n2)) * d.xy; }
vec3 pageFlow(vec2 s, vec2 ds) { float q = sqrt(max(1e-4, 2.0 - dot(s, s))), k = dot(s, ds); return vec3(ds * q - s * (k / q), -2.0 * k); }
`;

/**
 * The mark, two numbers for the grid's place. The first, whose side it is on: 1 far inside a copy whose value turns
 * time round, 0 far inside one that runs forwards (tc-kernel.js, tcTurnSide), and within uZone of the seam between
 * the two so much that a place and its copy across the seam have 1 between them (tc-turn.js, turnShare). The second,
 * how much of the other side's ink it still shows: 1 on the seam, 0 from uReach on (turnVis).
 */
export const TURN_MASK_FS = GLSL_HDR + `
uniform int uKind;                       // (0: the hyperbolic plane, 1: a flat piece, 2: the ball's page)
uniform int uRes;
uniform vec2 uDomCenter;
uniform vec2 uDomHalf;
uniform mat3 uPre;                       // (from the frame of the fluid's piece to the surface's own)
uniform vec2 uE1;                        // (the fluid's torus)
uniform vec2 uE2;
uniform float uMid;                      // (where the plane's own y stands on the piece's second side: a strip's at its middle, 0.5)
uniform float uRim;                      // (where a rosette's fluid ends, from the middle of its square, as a part of the square; 0 on every other piece)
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
out vec4 o;` + HYP_MINKOWSKI_GLSL + TURN_PAGE_GLSL + `
void main() {
  vec2 uv = gl_FragCoord.xy / float(uRes);
  vec3 q;
  float side = 0.0;
  if (uKind == 0) {
    vec2 z = uvToZ(uv, uDomCenter, uDomHalf);
    if (dot(z, z) >= 0.94) { o = vec4(0.0); return; }
    q = uPre * fromDisc(z);
    q.z = sqrt(1.0 + q.x * q.x + q.y * q.y);
  } else if (uKind == 2) {
    q = uPage * pageDir((uv * 2.0 - 1.0) * uHalf);
  } else {
    // (past a rosette's rim there is nothing to show. A turn by no quarter takes the square's corners out of it, and the wrap would bring
    //  them back among the ink: the film of it stood in the corners)
    if (uRim > 0.0 && length(uv - 0.5) >= uRim) { o = vec4(0.0); return; }
    vec2 p = uv.x * uE1 + (uv.y - uMid) * uE2;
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
    else if (uKind == 2) bd = -dot(q, uP0) - 1e-6;
    else { vec2 e = q.xy - uP0.xy; bd = dot(e, e) - 1e-7; }
    for (int k = 0; k < ${TURN_MAX_WALLS}; k++) {
      if (k >= uWalls) break;
      vec3 w = uTW[k].xyz;
      float dd;
      if (uKind == 0) dd = q.z * w.z - q.x * w.x - q.y * w.y;
      else if (uKind == 2) dd = -dot(q, w);
      else { vec2 e = q.xy - w.xy; dd = dot(e, e); }
      if (dd < bd) { bd = dd; best = k; }
    }
    if (best < 0) break;
    vec2 n = vec2(dot(uTG0[best].xyz, q), dot(uTG1[best].xyz, q));
    // (the ball: the third row is the other two's cross product, by the sign of the symmetry)
    q = uKind == 0 ? vec3(n, sqrt(1.0 + n.x * n.x + n.y * n.y)) : uKind == 2 ? normalize(vec3(n, uTG0[best].w * dot(cross(uTG0[best].xyz, uTG1[best].xyz), q))) : vec3(n, 1.0);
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
    } else if (uKind == 2) {
      float h = clamp(dot(q, sn.xyz), -1.0, 1.0), c = sqrt(1.0 - h * h), mid = 0.5 * (sn.w + sm.w), t = c > 1e-4 ? atan(dot(q, se.xyz), dot(q, sm.xyz)) : mid;
      t -= 6.283185307 * floor((t - mid) / 6.283185307 + 0.5);
      float sh = sin(0.5 * (t - clamp(t, sn.w, sm.w)));
      d = 2.0 * asin(min(1.0, sqrt(0.5 * (h * h / (1.0 + c) + 2.0 * c * sh * sh))));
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
const TURN_SHOT_FS = `${GLSL_HEAD}
uniform sampler2D uSrc;
uniform int uRes;
uniform float uEnc;
out vec4 o;
void main() {
  vec4 c = texture(uSrc, gl_FragCoord.xy / float(uRes));
  o = uEnc > 0.5 ? pow(max(c, vec4(0.0)), vec4(1.0 / 3.0)) : c;
}`;

/**
 * The same for the ball: the ink, or the flow, of its cube where the partner of each place of the page stands (uFrom: from the page's
 * frame to there). The ink is the mean of four reads: a texel of a large page is as wide as three of the cube's, and a thread between
 * two reads would come and go from one picture to the next. The flow is kept as so much of the picture a second, by the pace that the
 * chart had then (fluid-sphere-shaders.js, sphereChartPace): what is carried between two pictures goes by that alone, whatever chart
 * is looked at since.
 */
const TURN_PAGE_SHOT_FS = GLSL_HDR + `
uniform samplerCube uSrc;
uniform mat3 uFrom;
uniform int uRes;
uniform float uEnc;
uniform float uPace;
out vec4 o;` + TURN_PAGE_GLSL + `
void main() {
  vec2 s = (gl_FragCoord.xy / float(uRes) * 2.0 - 1.0) * uHalf;
  vec3 d = pageDir(s);
  if (uEnc > 0.5) {
    vec2 h = 0.5 * uHalf / float(uRes);
    vec4 c = textureLod(uSrc, uFrom * pageDir(s + h), 0.0) + textureLod(uSrc, uFrom * pageDir(s + vec2(-h.x, h.y)), 0.0)
      + textureLod(uSrc, uFrom * pageDir(s + vec2(h.x, -h.y)), 0.0) + textureLod(uSrc, uFrom * pageDir(s - h), 0.0);
    o = pow(max(0.25 * c, vec4(0.0)), vec4(1.0 / 3.0));
  } else {
    o = vec4(pageStep(d, textureLod(uSrc, uFrom * d, 0.0).xyz * uFrom) * (0.5 * uPace / uHalf), 0.0, 1.0);
  }
}`;

// (what the passes begin with: how much of the film this place shows, and where its partner stands)
const TURN_PLACE_GLSL = `
uniform sampler2D uMask;
uniform sampler2D uLut;
uniform int uMode;                       // (1: a flat piece, 0: the hyperbolic plane, 2: the ball's page, whose ring is of the partners' places)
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
  if (uMode == 2) { f = vec4(0.0, 0.0, 1.0, 0.0); return uv; }
  f = texelFetch(uLut, ij, 0);
  return vec2(abs(f.x), f.y);
}`;

/** The flow of the copies that run backwards: the film's, carried over by ρ and against itself. */
const TURN_VEL_FS = `${GLSL_HEAD}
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
 * film's time (at a nozzle as it stands: film), carried over by ρ and its inks turned. It is a picture of its own;
 * nothing of it goes into the fluid.
 */
const TURN_LAYER_FS = GLSL_HDR + `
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
  if (uMode == 2) return v;
  return uMode == 1
    ? vec2(uInv.x * v.x + uInv.y * v.y, uInv.z * v.x + uInv.w * v.y)
    : v / (2.0 * uDomHalf * lamH(clamp(x, 0.0, 1.0), uDomCenter, uDomHalf));
}
vec2 flowAt(sampler2D a, sampler2D b, vec2 x, float k) { return mix(texture(a, x).xy, texture(b, x).xy, k); }
float apart(vec4 a, vec4 b) { vec4 d = a - b; float s = dot(d, d); return s * s; }
// The film at the place x and a time between the pictures A and B: t = (how far from A to B, seconds since A, seconds
// to B). The ink now at x stood, at A's time, where the flow of the time between brings it from; and will stand, at
// B's, where it carries it to. Two short steps each way (the midpoint rule).
// But ink comes out of a nozzle on the spot, and not from behind it. There the two pictures are far apart once they are
// carried and alike as they stand, so there they are shown as they stand, or the nozzle fades between any two of them.
// A thin thread that goes by between the two is on neither as it stands: more ink in the carried ones speaks for them.
vec4 film(sampler2D ia, sampler2D ib, sampler2D va, sampler2D vb, vec2 x, vec3 t) {
  float ka = 0.5 * t.x, kb = 0.5 + 0.5 * t.x;
  vec2 fa = texture(va, x).xy, fb = texture(vb, x).xy;
  vec2 xm = x - 0.5 * t.y * gridFlow(x, mix(fa, fb, ka));
  vec2 xa = x - t.y * gridFlow(xm, flowAt(va, vb, xm, ka));
  vec2 xn = x + 0.5 * t.z * gridFlow(x, mix(fa, fb, kb));
  vec2 xb = x + t.z * gridFlow(xn, flowAt(va, vb, xn, kb));
  vec4 a = dec(texture(ia, xa)), b = dec(texture(ib, xb)), a0 = dec(texture(ia, x)), b0 = dec(texture(ib, x));
  float k = clamp(t.x, 0.0, 1.0), moved = apart(a, b);
  float still = moved / (moved + apart(a0, b0) + 0.03 * apart(max(a + b, a0 + b0), a0 + b0) + 1e-4);
  return mix(mix(a, b, k), mix(a0, b0, k), still);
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
const TURN_SHOW_FS = `${GLSL_HEAD}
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

// ---- the ball: the two passes that write the faces of its cubes (fluid-sphere-turn.js), as buildFaceShader takes them

// (the cube as it is, `own`; the texel's home on the piece, h, with the element r0 to r2 that carries h to it; h's place on the page, and
// the mark there. A texel that has no home, at the tip of a cone, keeps its own)
const HOME_GLSL = `  vec3 p = cubeUnitPre(face, st, invLen), h = p, r0 = vec3(1.0, 0.0, 0.0), r1 = vec3(0.0, 1.0, 0.0), r2 = vec3(0.0, 0.0, 1.0);
  vec4 own = textureLod(uOwn, p, 0.0);
  if (uUseFold != 0) {
    int k = int(floor(FETCH_FOLD(face, ij).x + 0.5));
    if (k < 0) return own;
    if (k != uIdIdx) { loadGroupMat(uGrpTex, k, r0, r1, r2); h = normalize(applyGT(r0, r1, r2, p)); }
  }
  vec2 s = pageAt(h), uv = pageUv(s), m = clamp(textureLod(uMask, uv, 0.0).rg, 0.0, 1.0);
  if (uFlip > 0.5) m.x = 1.0 - m.x;`;
const HOME_UNIFORMS = `uniform samplerCube uOwn;
uniform sampler2D uMask;
uniform sampler2D uGrpTex;
uniform int uUseFold;
uniform int uIdIdx;
uniform int uRes;
uniform float uGain;
uniform float uFlip;
`;
/** The flow of the copies that run backwards: the film's, against itself (TURN_VEL_FS), read on the page at home and carried out to the texel. */
export const TURN_FLOW_S_SPEC = {
  usesFold: true,
  uniforms: HOME_UNIFORMS + `uniform sampler2D uVA;
uniform sampler2D uVB;
uniform sampler2D uVA2;
uniform sampler2D uVB2;
uniform vec2 uMix;
uniform float uW2;
uniform float uEdge;
uniform float uPace;`,
  helpers: GROUP_GLSL + TURN_PAGE_GLSL,
  evalBody: HOME_GLSL + `
  float w = smoothstep(0.5, uEdge, m.x) * uGain;
  if (w <= 0.0) return own;
  vec2 u = mix(textureLod(uVA, uv, 0.0).xy, textureLod(uVB, uv, 0.0).xy, uMix.x);
  if (uW2 > 0.0) u = mix(u, mix(textureLod(uVA2, uv, 0.0).xy, textureLod(uVB2, uv, 0.0).xy, uMix.y), uW2);
  vec3 v = mix(own.xyz, applyG(r0, r1, r2, uPage * pageFlow(s, u * (-2.0 * uHalf / uPace))), w);
  return vec4(v - dot(v, p) * p, 1.0);`,
};
/** The picture of the ball that is shown: the fluid's own ink and the film's layer, by the mark (TURN_SHOW_FS). */
export const TURN_SHOW_S_SPEC = {
  usesFold: true,
  uniforms: HOME_UNIFORMS + 'uniform sampler2D uLayer;',
  helpers: GROUP_GLSL + TURN_PAGE_GLSL + TURN_OVER_GLSL,
  evalBody: HOME_GLSL + `
  return turnOver(own, textureLod(uLayer, uv, 0.0), m.x, m.y, uGain);`,
};

/**
 * The programs of the film run backwards, by name, each with what it draws into (fluid-gl-warm.js), for the engine, which
 * has the card make them with those of the piece that turns time round, or in its idle time (fluid-gl-compile.js,
 * LAZY_WARM_LIST). A film needs five of them: TURN_FLAT on a flat piece and on the hyperbolic plane, whose table of the partners is
 * the hand's own (HOLD_PROGRAMS.table); turnOnBall on the ball.
 */
const program = (fs, into) => Object.freeze([QUAD_VS, fs, Object.freeze({ into })]);
export const TURN_PROGRAMS = Object.freeze({
  mask: program(TURN_MASK_FS, 'mask'),
  shot: program(TURN_SHOT_FS, 'shown vel'),
  vel: program(TURN_VEL_FS, 'vel'),
  layer: program(TURN_LAYER_FS, 'dye'),
  show: program(TURN_SHOW_FS, 'dye'),
  pageShot: program(TURN_PAGE_SHOT_FS, 'shown vel'),
  // (for passes of one, three and six faces of the ball: the card and the flags say which)
  ...Object.fromEntries([1, 3, 6].flatMap((w) => [
    [`ballFlow${w}`, program(buildFaceShader(TURN_FLOW_S_SPEC, w), `faces${w}`)],
    [`ballShow${w}`, program(buildFaceShader(TURN_SHOW_S_SPEC, w), `faces${w}`)],
  ])),
});
/** What a film draws with, by its part in it: the mark, a picture for the ring, the flow of the copies that run backwards, the layer, the picture that is shown. */
export const TURN_FLAT = Object.freeze({ mask: 'mask', shot: 'shot', vel: 'vel', layer: 'layer', show: 'show' });
/** The same on the ball, where a pass writes `flowW` faces of the flow, or `inkW` of the ink. */
export const turnOnBall = (flowW, inkW) => ({ mask: 'mask', shot: 'pageShot', vel: `ballFlow${flowW}`, layer: 'layer', show: `ballShow${inkW}` });
