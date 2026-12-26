// fluid-turn-shaders.js — the programs of time that runs backwards (fluid-turn-gl.js): a picture for the ring, the wind that the jets of both
// kinds make, the ink that is going to be caught, and the meeting of the two inks. On the ball the ring and the layer are pictures of a page
// (TURN_PAGE_GLSL), and what reads them writes the faces of its cubes.

import { GLSL_HEAD, QUAD_VS } from './gl-utils.js';
import { GLSL_HDR, HYP_MINKOWSKI_GLSL, TURN_MEET_GLSL } from './fluid-shaders-common.js';
import { GROUP_GLSL, buildFaceShader } from './fluid-sphere-cube.js';
import { FAR_PROGRAMS } from './fluid-far-shaders.js';

/**
 * The ball's page (tc-turn.js, "The page"): a box of Lambert's equal-area map about its middle, [-uHalf, uHalf] each way. Where a place s of
 * it stands on the ball, in the page's own frame (pageDir), and back (pagePlace; pageAt: from the ball itself; pageUv: in the picture of the
 * page). And a flow v at such a place as the two numbers it has once the ball is rolled to bring the place to the page's middle (pageRolled),
 * and back (pageFlow): they are as large as the flow is, at the point opposite the middle too, where a step on the page has no size.
 */
export const TURN_PAGE_GLSL = `
uniform mat3 uPage;                      // (from the page's own frame to the ball)
uniform vec2 uHalf;
// (the corners of a page of the whole ball are the places at its rim; a hair within it, so that the point opposite keeps a side it lies on)
vec2 pageIn(vec2 s) { return s * min(1.0, sqrt(1.9999 / max(1e-9, dot(s, s)))); }
vec3 pageDir(vec2 at) { vec2 s = pageIn(at); float r2 = dot(s, s); return vec3(s * sqrt(2.0 - r2), 1.0 - r2); }
// (past the equator 1 + z is told by what is small in it: the point opposite lies all round the page, and not at its middle)
vec2 pagePlace(vec3 d) { return d.xy / sqrt(max(1e-12, d.z < 0.0 ? dot(d.xy, d.xy) / (1.0 - d.z) : 1.0 + d.z)); }
vec2 pageAt(vec3 h) { return pagePlace(h * uPage); }
vec2 pageUv(vec2 s) { return s / (2.0 * uHalf) + 0.5; }
// (and so is v.z / √(1 + z), for v lies along the ball: but only well past the equator, for at it that is a small number by a small number)
vec2 pageRolled(vec2 at, vec3 v) { vec2 s = pageIn(at); float z = 1.0 - dot(s, s); return v.xy - s * (z < -0.5 ? -dot(s, v.xy) / z : v.z / sqrt(1.0 + z)); }
vec3 pageFlow(vec2 at, vec2 a) { vec2 s = pageIn(at); float k = dot(s, a); return vec3(a - k * s, -k * sqrt(2.0 - dot(s, s))); }
`;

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
 * two reads would come and go from one picture to the next. The flow is kept times the pace that the chart had then
 * (fluid-sphere-shaders.js, sphereChartPace): what is carried between two pictures goes by that alone, whatever chart is looked at since.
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
  if (uEnc > 0.5) {
    vec2 h = 0.5 * uHalf / float(uRes);
    vec4 c = textureLod(uSrc, uFrom * pageDir(s + h), 0.0) + textureLod(uSrc, uFrom * pageDir(s + vec2(-h.x, h.y)), 0.0)
      + textureLod(uSrc, uFrom * pageDir(s + vec2(h.x, -h.y)), 0.0) + textureLod(uSrc, uFrom * pageDir(s - h), 0.0);
    o = pow(max(0.25 * c, vec4(0.0)), vec4(1.0 / 3.0));
  } else {
    o = vec4(uPace * pageRolled(s, textureLod(uSrc, uFrom * pageDir(s), 0.0).xyz * uFrom), 0.0, 1.0);
  }
}`;

// (what the passes begin with: where the partner of a place stands)
const TURN_PLACE_GLSL = `
uniform sampler2D uLut;
uniform int uMode;                       // (1: a flat piece, 0: the hyperbolic plane, 2: the ball's page, whose ring is of the partners' places)
uniform int uRes;
uniform vec4 uGM;                        // (a flat piece: ρ⁻¹ in its own coordinates, rows of the 2 x 2)
uniform vec2 uGT;
uniform int uOpen;                       // (1: a rosette's square, past which there is nothing: ρ takes its corners out of it)
// (f: on the hyperbolic plane the table's own entry; x < -1.5 where a place has no partner)
vec2 turnPartner(vec2 uv, ivec2 ij, out vec4 f) {
  if (uMode == 1) {
    vec2 d = uv - 0.5;
    bool isOut = uOpen == 1 && max(abs(uGM.x * d.x + uGM.y * d.y), abs(uGM.z * d.x + uGM.w * d.y)) > 0.5;
    f = vec4(isOut ? -2.0 : 0.0, 0.0, 1.0, 0.0);
    return fract(vec2(uGM.x * uv.x + uGM.y * uv.y + uGT.x, uGM.z * uv.x + uGM.w * uv.y + uGT.y));
  }
  if (uMode == 2) { f = vec4(0.0, 0.0, 1.0, 0.0); return uv; }
  f = texelFetch(uLut, ij, 0);
  return vec2(abs(f.x), f.y);
}`;

// (the film's flow at a moment: how far it is from the picture A to B, of the film and of the film a period before, and how much of that)
const FILM_FLOW_GLSL = `
uniform sampler2D uVA, uVB, uVA2, uVB2;
uniform vec2 uMix;
uniform float uW2;
uniform float uGain;                     // (how much of it there is)
vec2 filmFlow(vec2 uv) {
  vec2 u = mix(textureLod(uVA, uv, 0.0).xy, textureLod(uVB, uv, 0.0).xy, uMix.x);
  return uW2 > 0.0 ? mix(u, mix(textureLod(uVA2, uv, 0.0).xy, textureLod(uVB2, uv, 0.0).xy, uMix.y), uW2) : u;
}`;

/**
 * The wind: what the jets that blow make, uVelocity, and what the others do to it, which is the film's flow at the mirrored moment, carried
 * over by ρ and against itself.
 */
const TURN_WIND_FS = `${GLSL_HEAD}
uniform sampler2D uVelocity;
uniform vec4 uGA;                        // (a flat piece: ρ⁻¹'s linear part in the plane, by rows: the flow is turned by its transpose)
out vec4 o;` + TURN_PLACE_GLSL + FILM_FLOW_GLSL + `
void main() {
  ivec2 ij = ivec2(gl_FragCoord.xy);
  vec4 cur = texelFetch(uVelocity, ij, 0), f;
  vec2 src = turnPartner(gl_FragCoord.xy / float(uRes), ij, f);
  if (f.x < -1.5) { o = cur; return; }
  vec2 u = filmFlow(src), v = uMode == 1
    ? vec2(uGA.x * u.x + uGA.z * u.y, uGA.y * u.x + uGA.w * u.y)
    : vec2(f.z * u.x + f.w * u.y, (f.x < 0.0 ? -1.0 : 1.0) * (-f.w * u.x + f.z * u.y));
  o = vec4(cur.xy - uGain * v, cur.zw);
}`;

/**
 * The layer: the film's ink at every place of the grid, each kept picture carried along the film's flow to the
 * film's time (at a nozzle as it stands: film), carried over by ρ and its inks turned. It is a picture of its own;
 * nothing of it goes into the fluid. (It was the wind that carried that ink. A ring that kept the wind too was tried, Fri 25 Dec 2026: read place by
 * place on an M5's card the picture half way between two of the film's was no nearer to the law, 6.3 to 14.4 of 255 beside 6.2 to 14.3, and on a
 * phone's grid the nozzles of `*642` flickered again.)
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
out vec4 o;` + HYP_MINKOWSKI_GLSL + TURN_PLACE_GLSL + TURN_PAGE_GLSL + `
vec4 dec(vec4 c) { return uEnc > 0.5 ? c * c * c : c; }
// (where the place x of the grid is brought in t seconds by the flow v that stands at the place m)
vec2 carried(vec2 x, float t, vec2 m, vec2 v) {
  if (uMode == 2) return pageUv(pagePlace(normalize(pageDir((2.0 * x - 1.0) * uHalf) + t * pageFlow((2.0 * m - 1.0) * uHalf, v))));
  return x + t * (uMode == 1
    ? vec2(uInv.x * v.x + uInv.y * v.y, uInv.z * v.x + uInv.w * v.y)
    : v / (2.0 * uDomHalf * lamH(clamp(m, 0.0, 1.0), uDomCenter, uDomHalf)));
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
  vec2 xm = carried(x, -0.5 * t.y, x, mix(fa, fb, ka)), xa = carried(x, -t.y, xm, flowAt(va, vb, xm, ka));
  vec2 xn = carried(x, 0.5 * t.z, x, mix(fa, fb, kb)), xb = carried(x, t.z, xn, flowAt(va, vb, xn, kb));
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
 * How strong the two inks are round about: a small picture of the squares of both, and then that spread, twice (uSpread, of uWas). `read`: where the
 * fluid's own ink is at a place of the picture.
 */
const strongGLSL = (head, read) => GLSL_HDR + `
uniform sampler2D uLayer;
uniform sampler2D uWas;
uniform int uRes;
uniform int uSpread;
out vec4 o;` + TURN_MEET_GLSL + head + `
void main() {
  vec2 uv = gl_FragCoord.xy / float(uRes);
  float h = 1.0 / float(uRes);
  if (uSpread == 1) {
    vec2 a = vec2(1.5 * h), b = vec2(1.5 * h, -1.5 * h);
    o = 0.25 * (textureLod(uWas, uv + a, 0.0) + textureLod(uWas, uv - a, 0.0) + textureLod(uWas, uv + b, 0.0) + textureLod(uWas, uv - b, 0.0));
    return;
  }
  vec2 sum = vec2(0.0);
  for (int k = 0; k < 4; k++) for (int i = 0; i < 4; i++) {
    vec2 at = uv + h * (0.25 * vec2(float(i), float(k)) - 0.375), s = vec2(inkStrength(${read}), inkStrength(textureLod(uLayer, at, 0.0)));
    sum += s * s;
  }
  o = vec4(sum / 16.0, 0.0, 1.0);
}`;
const TURN_STRONG_FS = strongGLSL('\nuniform sampler2D uSrc;', 'textureLod(uSrc, at, 0.0)');
const TURN_PAGE_STRONG_FS = strongGLSL('\nuniform samplerCube uSrc;' + TURN_PAGE_GLSL, 'textureLod(uSrc, uPage * pageDir((at * 2.0 - 1.0) * uHalf), 0.0)');

/** The picture of the piece that is shown: at each place the fluid's own ink or the film's (meet). */
const TURN_SHOW_FS = GLSL_HDR + `
uniform sampler2D uSrc;                  // (the fluid's own ink, as it is shown)
uniform sampler2D uLayer;                // (the film's, at the clock's time)
uniform sampler2D uStrong;               // (how strong the two are round about)
uniform int uRes;
uniform float uGain;
out vec4 o;` + TURN_MEET_GLSL + `
void main() {
  vec2 uv = gl_FragCoord.xy / float(uRes);
  o = meet(textureLod(uSrc, uv, 0.0), textureLod(uLayer, uv, 0.0), textureLod(uStrong, uv, 0.0).xy, uGain);
}`;

// ---- the ball: the two passes that write the faces of its cubes (fluid-sphere-turn.js), as buildFaceShader takes them

// (the cube as it is, `own`; the texel's home on the piece, h, with the element r0 to r2 that carries h to it; and h's place on the page.
// A texel that has no home, at the tip of a cone, keeps its own)
const HOME_GLSL = `  vec3 p = cubeUnitPre(face, st, invLen), h = p, r0 = vec3(1.0, 0.0, 0.0), r1 = vec3(0.0, 1.0, 0.0), r2 = vec3(0.0, 0.0, 1.0);
  vec4 own = textureLod(uOwn, p, 0.0);
  if (uUseFold != 0) {
    int k = int(floor(FETCH_FOLD(face, ij).x + 0.5));
    if (k < 0) return own;
    if (k != uIdIdx) { loadGroupMat(uGrpTex, k, r0, r1, r2); h = normalize(applyGT(r0, r1, r2, p)); }
  }
  vec2 s = pageAt(h), uv = pageUv(s);`;
const HOME_UNIFORMS = `uniform samplerCube uOwn;
uniform sampler2D uGrpTex;
uniform int uUseFold;
uniform int uIdIdx;
uniform int uRes;
`;
/** The wind on the ball (TURN_WIND_FS): the film's flow is read on the page at home and carried out to the texel. */
export const TURN_WIND_S_SPEC = {
  usesFold: true,
  uniforms: HOME_UNIFORMS + 'uniform float uPace;',
  helpers: GROUP_GLSL + TURN_PAGE_GLSL + FILM_FLOW_GLSL,
  evalBody: HOME_GLSL + `
  vec3 v = own.xyz - applyG(r0, r1, r2, uPage * pageFlow(s, filmFlow(uv) * (uGain / uPace)));
  return vec4(v - dot(v, p) * p, 1.0);`,
};
/** The picture of the ball that is shown (TURN_SHOW_FS). */
export const TURN_SHOW_S_SPEC = {
  usesFold: true,
  uniforms: HOME_UNIFORMS + `uniform sampler2D uLayer;
uniform sampler2D uStrong;
uniform float uGain;`,
  helpers: GROUP_GLSL + TURN_PAGE_GLSL + TURN_MEET_GLSL,
  evalBody: HOME_GLSL + `
  return meet(own, textureLod(uLayer, uv, 0.0), textureLod(uStrong, uv, 0.0).xy, uGain);`,
};

/**
 * The programs of time that runs backwards, by name, each with what it draws into (fluid-gl-warm.js), for the engine, which has the card make them
 * with those of the piece that turns time round, or in its idle time (fluid-gl-compile.js, LAZY_WARM_LIST). The far part of the pressure is among
 * them (fluid-far-shaders.js), for no other fluid asks for it. A piece needs seven: TURN_ON.E on a flat one, turnOnBall on the ball; and TURN_ON.H on
 * the hyperbolic plane, with a table more, beside that of the partners, which is the hand's own (HOLD_PROGRAMS.table).
 */
const program = (fs, into) => Object.freeze([QUAD_VS, fs, Object.freeze({ into })]);
export const TURN_PROGRAMS = Object.freeze({
  ...FAR_PROGRAMS,
  shot: program(TURN_SHOT_FS, 'shown vel'),
  wind: program(TURN_WIND_FS, 'vel'),
  layer: program(TURN_LAYER_FS, 'dye'),
  strong: program(TURN_STRONG_FS, 'vel'),
  show: program(TURN_SHOW_FS, 'dye'),
  pageShot: program(TURN_PAGE_SHOT_FS, 'shown vel'),
  pageStrong: program(TURN_PAGE_STRONG_FS, 'vel'),
  // (for passes of one, three and six faces of the ball: the card and the flags say which)
  ...Object.fromEntries([1, 3, 6].flatMap((w) => [
    [`ballWind${w}`, program(buildFaceShader(TURN_WIND_S_SPEC, w), `faces${w}`)],
    [`ballShow${w}`, program(buildFaceShader(TURN_SHOW_S_SPEC, w), `faces${w}`)],
  ])),
});
/** What is drawn with, by its part in it: the far pressure's two, a picture for the ring, the wind, the layer, how strong the inks are round about, the picture that is shown. */
const ON_PIECE = { shot: 'shot', wind: 'wind', layer: 'layer', strong: 'strong', show: 'show' };
export const TURN_ON = Object.freeze({ E: Object.freeze({ surplus: 'surplusE', far: 'farE', ...ON_PIECE }), H: Object.freeze({ places: 'placesH', surplus: 'surplusH', far: 'farH', ...ON_PIECE }) });
/** The same on the ball, where a pass writes `flowW` faces of the flow, or `inkW` of the ink. */
export const turnOnBall = (flowW, inkW) => ({ surplus: `ballSurplus${flowW}`, far: `ballFar${flowW}`, shot: 'pageShot', wind: `ballWind${flowW}`, layer: 'layer', strong: 'pageStrong', show: `ballShow${inkW}` });
