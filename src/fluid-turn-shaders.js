// fluid-turn-shaders.js — the programs of time that runs backwards (fluid-turn-gl.js): a picture for the ring, the wind that the jets of both
// kinds make, the ink that is going to be caught, and the meeting of the two inks. On the ball the ring and the layer are pictures of a page
// (TURN_PAGE_GLSL), and what reads them writes the faces of its cubes.

import { GLSL_HEAD, QUAD_VS } from './gl-utils.js';
import { GLSL_HDR, HYP_MINKOWSKI_GLSL, TURN_MEET_GLSL } from './fluid-shaders-common.js';
import { GROUP_GLSL, buildFaceShader } from './fluid-sphere-cube.js';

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

// (what carries a place: the piece as it lies in its own coordinates)
const CARRY_UNIFORMS_GLSL = `
uniform vec2 uDomCenter;
uniform vec2 uDomHalf;
uniform vec4 uInv;                       // (the torus: from the plane to its own coordinates)`;
const CARRIED_GLSL = `
// (where the place x of the grid is brought in t seconds by the flow v that stands at the place m)
vec2 carried(vec2 x, float t, vec2 m, vec2 v) {
  if (uMode == 2) return pageUv(pagePlace(normalize(pageDir((2.0 * x - 1.0) * uHalf) + t * pageFlow((2.0 * m - 1.0) * uHalf, v))));
  return x + t * (uMode == 1
    ? vec2(uInv.x * v.x + uInv.y * v.y, uInv.z * v.x + uInv.w * v.y)
    : v / (2.0 * uDomHalf * lamH(clamp(m, 0.0, 1.0), uDomCenter, uDomHalf)));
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

/**
 * The film's own ink (fluid-turn-gl.js, growInk): each place is walked back along the wind to the picture before, a sixth of a second, and read there
 * once. The fluid's ink goes from cell to cell at every step, and each time a little of its finest detail is lost: after some seconds its edges are five or
 * six cells wide, and its threads are gone. Here ten steps are one reading, and what the flow has drawn out fine stays fine.
 *
 * What is new since then the walk cannot know: ink from a jet, or from a hand. The fluid's own picture of then tells it, carried along the same way: what
 * the fluid has now beside that is new (`fresh`), and is added; and where that is much, a jet's stream, the fluid's is taken as it is. (Beside the film's own
 * the fluid's would seem new at every edge that has gone soft in it, and each picture left a row of ticks there.) And the film is drawn a little to the
 * fluid in the mean over some cells (uPull), which is the same for an edge, sharp or soft: it has the fluid's broad shapes however long it runs.
 *
 * Where the flow draws ink out into threads neighbours come from places farther apart than they stand, and one reading would skip what lay between: there the
 * mean of three is taken along that way. The cubic reading is held within the four texels about the place: one that is free sharpens a little each time, and
 * in a second every edge has teeth.
 */
const TURN_GROW_FS = GLSL_HDR + `
uniform sampler2D uInk;                  // (the fluid's, at the film's own size)
uniform sampler2D uHad;                  // (what it was uDt seconds ago)
uniform sampler2D uWas;                  // (and the film's own then; uDt = 0: there is none)
uniform sampler2D uVA;                   // (the wind then)
uniform sampler2D uVB;                   // (and now)
uniform float uDt;
uniform float uFade;                     // (how much ink is left of what there was)
uniform float uPull;
uniform int uMode;                       // (as in TURN_PLACE_GLSL)
uniform int uRes;
out vec4 o;` + HYP_MINKOWSKI_GLSL + TURN_PAGE_GLSL + CARRY_UNIFORMS_GLSL + CARRIED_GLSL + CUBIC_GLSL + `
vec2 windAt(vec2 x, float k) { return mix(textureLod(uVB, x, 0.0).xy, textureLod(uVA, x, 0.0).xy, k); }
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
// (the mean about a place: of four looks, each at four cells' mean, for one look at a block of cells goes by where in it the place lies)
vec4 broad(sampler2D t, vec2 x) {
  vec2 a = vec2(2.0) / float(uRes), b = vec2(a.x, -a.y);
  return 0.25 * (textureLod(t, x + a, 2.0) + textureLod(t, x - a, 2.0) + textureLod(t, x + b, 2.0) + textureLod(t, x - b, 2.0));
}
void main() {
  vec2 uv = gl_FragCoord.xy / float(uRes), x = uv;
  vec4 now = textureLod(uInk, uv, 0.0);
  if (uDt <= 0.0) { o = now; return; }
  float h = 0.25 * uDt;
  for (int i = 0; i < 4; i++) {
    float k = 0.25 * float(i);
    vec2 m = carried(x, -0.5 * h, x, windAt(x, k));
    x = carried(x, -h, m, windAt(m, k + 0.125));
  }
  // (the way in which neighbours come from places the farthest apart, and how far, in cells)
  vec2 p = float(uRes) * dFdx(x), q = float(uRes) * dFdy(x);
  float a = p.x * p.x + q.x * q.x, b = p.x * p.y + q.x * q.y, d = p.y * p.y + q.y * q.y, l = 0.5 * (a + d) + sqrt(0.25 * (a - d) * (a - d) + b * b);
  vec2 way = a > d ? vec2(l - d, b) : vec2(b, l - a);
  // (a place that comes from past the end of a piece of the disc, or of a ball's page: nothing is known of it. Nor of one whose neighbours come from everywhere)
  if (l > 36.0 || (uMode != 1 && any(greaterThan(abs(x - 0.5), vec2(0.5 - 2.0 / float(uRes)))))) { o = now; return; }
  vec4 old = readOnce(x);
  if (l > 1.05) {
    way *= sqrt(l - 1.0) / (3.0 * float(uRes) * max(1e-9, length(way)));
    old = (old + readOnce(x + way) + readOnce(x - way)) / 3.0;
  }
  vec4 fresh = now - uFade * cubicAt(uHad, x);
  float much = length(fresh);
  old = uFade * (old + uPull * (broad(uHad, x) - broad(uWas, x))) + smoothstep(0.02, 0.07, much) * fresh;
  o = mix(clamp(old, vec4(0.0), vec4(1.0)), now, smoothstep(0.15, 0.4, much));
}`;
/** And a picture of it for the ring, by its cube root, so that eight bits hold its faint ends. */
const TURN_KEEP_FS = `${GLSL_HEAD}
uniform sampler2D uSrc;
out vec4 o;
void main() { o = pow(max(texelFetch(uSrc, ivec2(gl_FragCoord.xy), 0), vec4(0.0)), vec4(1.0 / 3.0)); }`;

/** Up to how far from the middle of a nozzle that runs backwards, in its radii, its ink goes by its own clock alone (fluid-turn-mouths.js), and from where on not at all. (A stream's ink, laid once, has a quarter of its strength at 1.2 radii.) */
export const MOUTH = Object.freeze({ whole: 1.2, end: 2.2 });

/**
 * The layer: the film's ink at every place of the grid, each kept picture carried along the film's wind to the
 * film's time (at a nozzle as it stands: film), carried over by ρ and its inks turned. It is a picture of its own;
 * nothing of it goes into the fluid.
 */
const TURN_LAYER_FS = GLSL_HDR + `
uniform sampler2D uIA, uIB, uVA, uVB, uIA2, uIB2, uVA2, uVB2;
uniform vec3 uT1;                        // (how far from A to B, and the seconds from A and to B)
uniform vec3 uT2;                        // (the same of the film a period before)
uniform float uW2;
uniform int uHueN;
uniform vec2 uHue[8];                    // (a colour's hue and how far the turn turns it, in turns of the wheel)
uniform vec2 uMouthAt;                   // (a nozzle that runs backwards, where it stands in this picture)
uniform vec3 uMouthX;                    // (how far one goes there for the picture's width, in the nozzle's radii, and for its height)
uniform vec3 uMouthY;
uniform vec4 uMouthInk;                  // (how far its ink has gone over from A to B, and what it has beside that, in its own colours; under 0: there is none here)
uniform vec4 uMouthInk2;                 // (and in the film a period before)
out vec4 o;` + HYP_MINKOWSKI_GLSL + TURN_PLACE_GLSL + TURN_PAGE_GLSL + CARRY_UNIFORMS_GLSL + `
vec4 dec(vec4 c) { return c * c * c; }
` + CARRIED_GLSL + CUBIC_GLSL + `
// (by the flow of the jets that blow. By the wind, which carried it, the law is kept no better over so short a time, and the mouths of a phone's jets beat
// twice as much in the rhythm of the pictures)
vec2 flowAt(sampler2D a, sampler2D b, vec2 x, float k) { return mix(texture(a, x).xy, texture(b, x).xy, k); }
float apart(vec4 a, vec4 b) { vec4 d = a - b; float s = dot(d, d); return s * s; }
// The film at the place x and a time between the pictures A and B: t = (how far from A to B, seconds since A, seconds
// to B). The ink now at x stood, at A's time, where the wind of the time between brings it from; and will stand, at
// B's, where it carries it to. Two short steps each way (the midpoint rule).
// But ink comes out of a nozzle on the spot, and not from behind it. There the two pictures are far apart once they are
// carried and alike as they stand, so there they are shown as they stand, or the nozzle fades between any two of them.
// A thin thread that goes by between the two is on neither as it stands: more ink in the carried ones speaks for them.
// And a nozzle goes dark, or lights up, sooner than from one picture to the next: where one is (mouth) they are faded as far as its own clock says (gone; fluid-turn-mouths.js).
vec4 film(sampler2D ia, sampler2D ib, sampler2D va, sampler2D vb, vec2 x, vec3 t, float mouth, float gone) {
  float ka = 0.5 * t.x, kb = 0.5 + 0.5 * t.x;
  vec2 fa = texture(va, x).xy, fb = texture(vb, x).xy;
  vec2 xm = carried(x, -0.5 * t.y, x, mix(fa, fb, ka)), xa = carried(x, -t.y, xm, flowAt(va, vb, xm, ka));
  vec2 xn = carried(x, 0.5 * t.z, x, mix(fa, fb, kb)), xb = carried(x, t.z, xn, flowAt(va, vb, xn, kb));
  vec4 a = dec(max(cubicAt(ia, xa), vec4(0.0))), b = dec(max(cubicAt(ib, xb), vec4(0.0))), a0 = dec(texture(ia, x)), b0 = dec(texture(ib, x));
  float k = clamp(t.x, 0.0, 1.0), moved = apart(a, b);
  float still = moved / (moved + apart(a0, b0) + 0.03 * apart(max(a + b, a0 + b0), a0 + b0) + 1e-4);
  return mix(mix(mix(a, b, k), mix(a0, b0, k), still), mix(a0, b0, gone), mouth);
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
  vec2 off = uv - uMouthAt;
  float mouth = uMouthInk.x < 0.0 ? 0.0 : 1.0 - smoothstep(${MOUTH.whole}, ${MOUTH.end}, length(off.x * uMouthX + off.y * uMouthY));
  if (uMouthInk.x >= 0.0 && mouth <= 0.0) discard;                    // (a pass for a mouth is over what is there, and leaves the rest of it)
  vec4 c = film(uIA, uIB, uVA, uVB, src, uT1, mouth, uMouthInk.x);
  if (uW2 > 0.0) c = mix(c, film(uIA2, uIB2, uVA2, uVB2, src, uT2, mouth, uMouthInk2.x), uW2);
  c = clamp(c, vec4(0.0), vec4(1.0));
  c.rgb = recolour(c.rgb);
  if (mouth > 0.0) c.rgb = clamp(c.rgb + mouth * c.a * mix(uMouthInk.yzw, uMouthInk2.yzw, uW2), vec3(0.0), vec3(1.0));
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
 * with those of the piece that turns time round, or in its idle time (fluid-gl-compile.js, LAZY_WARM_LIST). A piece needs seven, TURN_ON on one that is
 * no ball and turnOnBall on the ball; and on the hyperbolic plane the hand's own table (HOLD_PROGRAMS.table).
 */
const program = (fs, into) => Object.freeze([QUAD_VS, fs, Object.freeze({ into })]);
export const TURN_PROGRAMS = Object.freeze({
  shot: program(TURN_SHOT_FS, 'dye vel'),
  grow: program(TURN_GROW_FS, 'dye'),
  keep: program(TURN_KEEP_FS, 'shown'),
  wind: program(TURN_WIND_FS, 'vel'),
  layer: program(TURN_LAYER_FS, 'dye'),
  strong: program(TURN_STRONG_FS, 'vel'),
  show: program(TURN_SHOW_FS, 'dye'),
  pageShot: program(TURN_PAGE_SHOT_FS, 'dye vel'),
  pageStrong: program(TURN_PAGE_STRONG_FS, 'vel'),
  // (for passes of one, three and six faces of the ball: the card and the flags say which)
  ...Object.fromEntries([1, 3, 6].flatMap((w) => [
    [`ballWind${w}`, program(buildFaceShader(TURN_WIND_S_SPEC, w), `faces${w}`)],
    [`ballShow${w}`, program(buildFaceShader(TURN_SHOW_S_SPEC, w), `faces${w}`)],
  ])),
});
/** What is drawn with, by its part in it: a picture for the ring, the film's own ink and a picture of that, the wind, the layer, how strong the inks are round about, the picture that is shown. */
export const TURN_ON = Object.freeze({ shot: 'shot', grow: 'grow', keep: 'keep', wind: 'wind', layer: 'layer', strong: 'strong', show: 'show' });
/** The same on the ball, where a pass writes `flowW` faces of the flow, or `inkW` of the ink. */
export const turnOnBall = (flowW, inkW) => ({ shot: 'pageShot', grow: 'grow', keep: 'keep', wind: `ballWind${flowW}`, layer: 'layer', strong: 'pageStrong', show: `ballShow${inkW}` });
