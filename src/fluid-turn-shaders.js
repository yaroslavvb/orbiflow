// fluid-turn-shaders.js — the programs of time that runs backwards (fluid-turn-gl.js): a picture for the ring, the wind that the jets of both
// kinds make, the ink that is going to be caught, and the meeting of the two inks. The walk by which that ink is found is fluid-walk-shaders.js's.
// On the ball the ring and the layer are pictures of a page (TURN_PAGE_GLSL), and what reads them writes the faces of its cubes.

import { GLSL_HEAD, QUAD_VS } from './gl-utils.js';
import { GLSL_HDR, TURN_MEET_GLSL } from './fluid-shaders-common.js';
import { TURN_PAGE_GLSL, TURN_NEAR_FS, TURN_HOME_FS, WALK_GLSL } from './fluid-walk-shaders.js';
import { GROUP_GLSL, buildFaceShader } from './fluid-sphere-cube.js';

export { TURN_PAGE_GLSL };

/** A picture of the fluid at the film's own size: of its flow, of the wind, or of its ink. */
const TURN_SHOT_FS = `${GLSL_HEAD}
uniform sampler2D uSrc;
uniform int uRes;
out vec4 o;
void main() { o = texture(uSrc, gl_FragCoord.xy / float(uRes)); }`;

/**
 * The same for the ball, or its ink (uInk = 1): what its cube has where the partner of each place of the page stands (uFrom: from the page's
 * frame to there). The ink is the mean of four reads: a texel of a large page is as wide as three of the cube's, and a thread between
 * two reads would come and go from one picture to the next. The flow is kept times the pace that the chart had then
 * (fluid-sphere-shaders.js, sphereChartPace): what is carried between two pictures goes by that alone, whatever chart is looked at since.
 */
const TURN_PAGE_SHOT_FS = GLSL_HDR + `
uniform samplerCube uSrc;
uniform mat3 uFrom;
uniform int uRes;
uniform int uInk;
uniform float uPace;
out vec4 o;` + TURN_PAGE_GLSL + `
void main() {
  vec2 s = (gl_FragCoord.xy / float(uRes) * 2.0 - 1.0) * uHalf;
  if (uInk != 0) {
    vec2 h = 0.5 * uHalf / float(uRes);
    o = 0.25 * (textureLod(uSrc, uFrom * pageDir(s + h), 0.0) + textureLod(uSrc, uFrom * pageDir(s + vec2(-h.x, h.y)), 0.0)
      + textureLod(uSrc, uFrom * pageDir(s + vec2(h.x, -h.y)), 0.0) + textureLod(uSrc, uFrom * pageDir(s - h), 0.0));
  } else {
    o = vec4(uPace * pageRolled(s, textureLod(uSrc, uFrom * pageDir(s), 0.0).xyz * uFrom), 0.0, 1.0);
  }
}`;

// (what the passes begin with: where the partner of a place stands)
const PLACE_UNIFORMS_GLSL = `
uniform int uMode;                       // (1: a flat piece, 0: the hyperbolic plane, 2: the ball's page, whose ring is of the partners' places)
uniform int uRes;
uniform int uOpen;                       // (1: a rosette's square, past which there is nothing: ρ takes its corners out of it)`;
const TURN_PLACE_GLSL = `
uniform highp sampler2D uLut;
uniform vec4 uGM;                        // (a flat piece: ρ⁻¹ in its own coordinates, rows of the 2 x 2)
uniform vec2 uGT;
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
out vec4 o;` + PLACE_UNIFORMS_GLSL + TURN_PLACE_GLSL + FILM_FLOW_GLSL + `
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

/** A picture read by a cubic (Catmull and Rom's), in five looks between its texels: it takes far less of the finest detail than the card's own reading. */
const CUBIC_GLSL = `
vec4 cubicAt(sampler2D t, vec2 x) {
  float n = float(textureSize(t, 0).x);
  vec2 p = x * n - 0.5, i = floor(p), f = p - i, f2 = f * f, f3 = f2 * f;
  vec2 w0 = -0.5 * f3 + f2 - 0.5 * f, w1 = 1.5 * f3 - 2.5 * f2 + 1.0, w2 = -1.5 * f3 + 2.0 * f2 + 0.5 * f, w3 = 0.5 * f3 - 0.5 * f2, w = w1 + w2;
  vec2 a = (i - 0.5) / n, m = (i + 0.5 + w2 / w) / n, b = (i + 2.5) / n;
  float l = w0.x * w.y, r = w3.x * w.y, d = w.x * w0.y, u = w.x * w3.y, c = w.x * w.y;
  return (textureLod(t, m, 0.0) * c + textureLod(t, vec2(a.x, m.y), 0.0) * l + textureLod(t, vec2(b.x, m.y), 0.0) * r
    + textureLod(t, vec2(m.x, a.y), 0.0) * d + textureLod(t, vec2(m.x, b.y), 0.0) * u) / (c + l + r + d + u);
}`;

/** So much of each picture of the film's own ink is the fluid's: TURN_GROW_FS. */
export const TOWARD = 0.1;
/**
 * The film's own ink (fluid-turn-gl.js, growInk): each place of the next picture is walked back along the wind to the picture before, a sixth of a second, and read there
 * once; what the mouths have laid meanwhile is laid on the way. The fluid's ink goes from cell to cell at every step, and each time a little of its finest detail is lost:
 * after some seconds its edges are five or six cells wide, and its threads are gone. Here ten steps are one reading, and what the flow has drawn out fine stays fine.
 *
 * What a hand has drawn since then the walk cannot know. The fluid's own picture has it, and where the two are far apart after a stroke the fluid's is taken.
 *
 * And at each picture a tenth of the ink is the fluid's (TOWARD). The one side of a mirror shows the fluid's ink and the other the film's, and by the law of the reversal they are one ink. Told by the walk alone the
 * film's stayed sharper than the fluid's, by a tenth to a fifth, and brighter, and an old plume stood a pixel or two from where the fluid had it: of 255 the two sides were 6.6 to 7.1 apart on ∗•, ∗∞∞ and 442, where the
 * film that was live had 3.5 to 4.4 (his ask of Sun 27 Dec 2026, 19:19: "see if … it satisfies the time reversal equation across the mirror"). So they are 3.3 to 3.8. More of it brings the film's beat back: with a fifth
 * 2.3 to 2.7 apart, and at the worst of the ten steps from one picture to the next the ink of ∗• went by .07 less evenly, for .05.
 *
 * Where the flow draws ink out into threads the mean of three places is taken along the way that neighbours come from (between). The cubic reading is held within the four
 * texels about the place: one that is free sharpens a little each time, and in a second every edge has teeth.
 */
const TURN_GROW_FS = GLSL_HDR + `
uniform sampler2D uInk;                  // (the fluid's: on a flat or a hyperbolic piece its own picture, on the ball one of the page)
uniform sampler2D uWas;                  // (the film's picture before)
uniform sampler2D uVA;                   // (the wind then)
uniform sampler2D uVB;                   // (and now)
uniform float uDt;                       // (the seconds between; 0: there is no picture before)
uniform float uFade;                     // (what is left of an ink after a second)
uniform int uDrawn;                      // (1: a hand has drawn meanwhile)
out vec4 o;` + WALK_GLSL + `
vec4 was(vec2 x) { return textureLod(uWas, x, 0.0); }
vec4 readOnce(vec2 x) {
  float n = float(uRes);
  vec2 p = x * n - 0.5, i = floor(p), f = p - i, f2 = f * f, f3 = f2 * f;
  vec2 w0 = -0.5 * f3 + f2 - 0.5 * f, w1 = 1.5 * f3 - 2.5 * f2 + 1.0, w2 = -1.5 * f3 + 2.0 * f2 + 0.5 * f, w3 = 0.5 * f3 - 0.5 * f2, w = w1 + w2;
  vec2 a = (i - 0.5) / n, m = (i + 0.5 + w2 / w) / n, b = (i + 2.5) / n, s = (i + 0.5) / n, t = (i + 1.5) / n;
  vec4 c = (was(a) * w0.x + was(vec2(m.x, a.y)) * w.x + was(vec2(b.x, a.y)) * w3.x) * w0.y
    + (was(vec2(a.x, m.y)) * w0.x + was(m) * w.x + was(vec2(b.x, m.y)) * w3.x) * w.y
    + (was(vec2(a.x, b.y)) * w0.x + was(vec2(m.x, b.y)) * w.x + was(b) * w3.x) * w3.y;
  vec4 q = was(s), r = was(vec2(t.x, s.y)), u = was(vec2(s.x, t.y)), v = was(t);
  return clamp(c, min(min(q, r), min(u, v)), max(max(q, r), max(u, v)));
}
void main() {
  vec2 uv = gl_FragCoord.xy / float(uRes), p; float bare;
  if (uDt <= 0.0) { o = textureLod(uInk, uv, 0.0); return; }
  vec4 laid = walk(uVA, uVB, uv, uDt, uDt, uFade, 0, p, bare);
  vec2 way = between(p, float(uRes));
  vec4 old = readOnce(p);
  if (way != vec2(0.0)) old = (old + readOnce(p + way) + readOnce(p - way)) / 3.0;
  o = clamp(laid + bare * old, vec4(0.0), vec4(1.0));
  vec4 now = textureLod(uInk, uv, 0.0);
  if (uDrawn == 1) o = mix(o, now, smoothstep(0.2, 0.45, length(now - o)));
  o = mix(o, now, ${TOWARD});
}`;
/** And a picture of it for the ring, by its cube root, so that eight bits hold its faint ends. */
const TURN_KEEP_FS = `${GLSL_HEAD}
uniform sampler2D uSrc;
out vec4 o;
void main() { o = pow(max(texelFetch(uSrc, ivec2(gl_FragCoord.xy), 0), vec4(0.0)), vec4(1.0 / 3.0)); }`;

/**
 * The layer: the film's ink at every place of the grid, found from the one picture before the film's time by the walk that made the next, carried over by ρ and its inks turned. It is
 * a picture of its own; nothing of it goes into the fluid.
 */
const TURN_LAYER_FS = GLSL_HDR + `
uniform sampler2D uIA, uVA, uVB;         // (the picture before; the wind at it, and at the next one)
uniform sampler2D uIA2, uVA2, uVB2;      // (the same of the film a period before)
uniform vec3 uT1, uT2;                   // (the seconds between the two, and since the first; what is left of an ink after a second of that time)
uniform float uW2;
uniform int uRow2;                       // (where in uLaid the rows of the film a period before begin)
uniform sampler2D uIB;                   // (the next picture, asked where a hand has drawn between the two)
uniform int uDrawn;
uniform int uHueN;
uniform vec2 uHue[8];                    // (a colour's hue and how far the turn turns it, in turns of the wheel)
out vec4 o;` + WALK_GLSL + TURN_PLACE_GLSL + CUBIC_GLSL + `
vec4 dec(vec4 c) { c = max(c, vec4(0.0)); return c * c * c; }
// The cubic draws a fine thread a little finer still, and the farther the walk has come from the picture, the more: a frame right behind a picture was a twelfth less sharp than the one before it, whose walk
// is from the picture before that, six times a second. So the card's own reading, which is softer, has a part in it that grows with the way. (And no frame is a plain copy of a picture, which would be sharper than either: fluid-turn-gl.js,
// LEAST_WAY.) What is fine in the ink so changes by 3 % on 442 and by 4 on ∗• as the film goes from one of its pictures to another, where it was 5 and 9 in the film before this one.
vec4 seen(sampler2D pic, vec2 p, float soft) { return mix(dec(cubicAt(pic, p)), dec(textureLod(pic, p, 0.0)), soft); }
vec4 film(sampler2D pic, sampler2D a, sampler2D b, vec2 x, vec3 t, int row) {
  vec2 p; float bare; vec4 laid = walk(a, b, x, t.x, t.y, t.z, row, p, bare);
  vec2 way = between(p, float(textureSize(pic, 0).x));
  float soft = 0.7 * clamp(t.y / t.x, 0.0, 1.0);
  vec4 old = seen(pic, p, soft);
  if (way != vec2(0.0)) old = (old + seen(pic, p + way, soft) + seen(pic, p - way, soft)) / 3.0;
  return laid + bare * old;
}
// (a stroke is in the next picture and not in the one before: that one, carried back, comes in by degrees wherever the two differ. They are one walk's where nobody has drawn. With a bound as high as TURN_GROW_FS has
// it the faint side of a stroke leapt at every picture, on 0.48 % of the places for 0.14)
vec4 stroked(vec4 c, vec2 x) {
  float h = max(0.0, uT1.x - uT1.y) / 4.0; vec2 p = x;
  for (int i = 0; i < 4; i++) { float k = (uT1.y + (float(i) + 0.5) * h) / uT1.x; vec2 m = carried(p, 0.5 * h, p, windOf(uVA, uVB, p, k)); p = home(carried(p, h, m, windOf(uVA, uVB, m, k))); }
  vec4 next = dec(cubicAt(uIB, p));
  return mix(c, next, clamp(uT1.y / uT1.x, 0.0, 1.0) * smoothstep(0.02, 0.06, length(next - c)));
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
  vec4 c = film(uIA, uVA, uVB, src, uT1, 0);
  if (uDrawn == 1) c = stroked(c, src);
  if (uW2 > 0.0) c = mix(c, film(uIA2, uVA2, uVB2, src, uT2, uRow2), uW2);
  c = clamp(c, vec4(0.0), vec4(1.0));
  c.rgb = recolour(c.rgb);
  o = c;
}`;

/** The picture of the piece that is shown: the fluid's own ink and the film's (meet). */
const TURN_SHOW_FS = GLSL_HDR + `
uniform sampler2D uSrc;                  // (the fluid's own ink, as it is shown)
uniform sampler2D uLayer;                // (the film's, at the clock's time)
uniform int uRes;
uniform vec2 uMuch;                      // (how much is shown of the one and of the other)
out vec4 o;` + TURN_MEET_GLSL + `
void main() {
  vec2 uv = gl_FragCoord.xy / float(uRes);
  o = meet(textureLod(uSrc, uv, 0.0), textureLod(uLayer, uv, 0.0), uMuch);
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
uniform vec2 uMuch;`,
  helpers: GROUP_GLSL + TURN_PAGE_GLSL + TURN_MEET_GLSL,
  evalBody: HOME_GLSL + `
  return meet(own, textureLod(uLayer, uv, 0.0), uMuch);`,
};

/**
 * The programs of time that runs backwards, by name, each with what it draws into (fluid-gl-warm.js), for the engine, which has the card make them
 * with those of the piece that turns time round, or in its idle time (fluid-gl-compile.js, LAZY_WARM_LIST). A piece needs seven, TURN_ON on one that is
 * no ball, and the ball eight, turnOnBall; and on the hyperbolic plane the hand's own table (HOLD_PROGRAMS.table).
 */
const program = (fs, into) => Object.freeze([QUAD_VS, fs, Object.freeze({ into })]);
export const TURN_PROGRAMS = Object.freeze({
  shot: program(TURN_SHOT_FS, 'dye vel'),
  grow: program(TURN_GROW_FS, 'dye'),
  keep: program(TURN_KEEP_FS, 'shown'),
  wind: program(TURN_WIND_FS, 'vel'),
  layer: program(TURN_LAYER_FS, 'dye'),
  near: program(TURN_NEAR_FS, 'dye'),
  show: program(TURN_SHOW_FS, 'dye'),
  pageHome: program(TURN_HOME_FS, 'dye'),
  pageShot: program(TURN_PAGE_SHOT_FS, 'dye vel'),
  // (for passes of one, three and six faces of the ball: the card and the flags say which)
  ...Object.fromEntries([1, 3, 6].flatMap((w) => [
    [`ballWind${w}`, program(buildFaceShader(TURN_WIND_S_SPEC, w), `faces${w}`)],
    [`ballShow${w}`, program(buildFaceShader(TURN_SHOW_S_SPEC, w), `faces${w}`)],
  ])),
});
/** What is drawn with, by its part in it: a picture for the ring, the film's own ink and a picture of that, the wind, which mouths are near, the layer, the picture that is shown. */
export const TURN_ON = Object.freeze({ shot: 'shot', grow: 'grow', keep: 'keep', wind: 'wind', near: 'near', layer: 'layer', show: 'show' });
/** The same on the ball, where a pass writes `flowW` faces of the flow, or `inkW` of the ink; and `home`, by which its page's places come home. */
export const turnOnBall = (flowW, inkW) => ({ shot: 'pageShot', grow: 'grow', keep: 'keep', wind: `ballWind${flowW}`, near: 'near', home: 'pageHome', layer: 'layer', show: `ballShow${inkW}` });
