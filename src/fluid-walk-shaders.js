// fluid-walk-shaders.js — how the film finds an ink where time runs backwards ("Time + Color" with a time reversal, the Jets; fluid-turn-gl.js): by a walk along the
// wind, from the place that is asked for back to the one picture that is kept, with what the mouths have laid meanwhile laid on the way.
//
// It is Orbiflow Mini's way (mini/prints/jets/walk.js), taken over on Sun 27 Dec 2026: "in the mini it looks fine, so find way to port mini implementation back
// into full". Until then the two pictures round a moment were each carried to it along the flow of the jets that blow, and faded into one another. But the wind that
// moves the ink has what the catching jets do in it too. So between two pictures the ink went a way of its own, and was put right at the next one, six times a second.
//
// The walk goes by stretches of time whose ends stand still, whatever moment is shown (STRETCH of them to the time between two pictures): with steps that change from frame to frame
// the mouths would flicker. The wind of a stretch is that of its middle, for which the two of the film's winds that stand round it are asked (uWindAt). The kept pictures are made by the same walk (TURN_GROW_FS), so one follows from the other as every
// frame between them does, and nothing leaps where the film goes from one to the next.
//
// The tables (their places are told finely: a sampler that says nothing of itself may give a phone a tenth of a percent):
//   uPlaces   where the mouths stand of the jets that blow, every copy that reaches the piece: on a flat piece (u, v), on the hyperbolic plane a point of the hyperboloid, on the
//             ball a direction in the page's own frame; and which source it is, with how many copies stand there in sixteenths behind that number. Three such lists, one under the other (placeOf), and under them by what each is longer than wide in the
//             first two, along its jet (asRound): on a flat piece in the plane, on the hyperbolic plane as a direction of the hyperboloid's, on the ball one of the page's frame
//   uNear     for each texel the copies near it, by number from 1, the nearest first, four at the most
//   uLaid     what each source lays in the middle of each stretch: its colour, and how wide; below 0 a well's, which has a rim; a row to a source. (A red below 0 is that of a black ink whose nozzle stands so far open: jet-packets.js, inkAt)
//   uHome     where a place comes home once the walk has left the piece: on the hyperbolic plane the hand's own table (fluid-hold-shaders.js, HOLD_LUT_H_FS), on the ball the number of the
//             symmetry that brings it (uTurns has those); a flat piece begins again past its sides

import { GLSL_HDR, HYP_MINKOWSKI_GLSL, NARROW_INK_GLSL, ROSETTE_GLSL } from './fluid-shaders-common.js';

/**
 * Into how many stretches the time between two pictures is parted, and how many a walk may have: a frame may come late, or ask a little past the newest picture. (Of a 48th of a second each. A walk goes off by the third power of that: with eight of a 32nd,
 * where the wind turns fast, the caught ink changed its step from frame to frame by .071 of it, and with one to each step of the fluid by .053: no more than the way itself, asked for sixty times a second)
 */
export const STRETCH = 12, STRETCHES = 24;
/** The copies' table has so many to a row. */
export const PLACES_WIDE = 64;
/** A place's ink is the mean of so many readings to either side of the first at the most, and of so many rows of them to either side of the middle one (between). */
const LOOKS = 6, ROWS = 3;
/** A mouth narrower than the full size (nozzle.js) is asked at so many places of a stretch at the most, no more than its width apart: fluid goes six of the narrowest's widths in one. */
const PLACES = 8;
/** Half of a step of the fluid (seconds). The engine lays its spots at the beginning of a step, and the wind of the whole step carries them: what is laid is that much farther down the wind than its mouth. */
export const HALF_STEP = 1 / 120;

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

// The piece as it lies in its own coordinates, and where a place of it is brought.
const PIECE_GLSL = `
uniform int uMode;                       // (1: a flat piece, 0: the hyperbolic plane, 2: the ball's page)
uniform vec2 uDomCenter;
uniform vec2 uDomHalf;
uniform vec4 uInv;                       // (a flat piece: from the plane to its own coordinates)` + HYP_MINKOWSKI_GLSL + TURN_PAGE_GLSL + `
// (where the place x of the grid is brought in t seconds by the flow v that stands at the place m)
vec2 carried(vec2 x, float t, vec2 m, vec2 v) {
  if (uMode == 2) return pageUv(pagePlace(normalize(pageDir((2.0 * x - 1.0) * uHalf) + t * pageFlow((2.0 * m - 1.0) * uHalf, v))));
  return x + t * (uMode == 1
    ? vec2(uInv.x * v.x + uInv.y * v.y, uInv.z * v.x + uInv.w * v.y)
    : v / (2.0 * uDomHalf * lamH(clamp(m, 0.0, 1.0), uDomCenter, uDomHalf)));
}`;

// How far a copy of a mouth is from a place, squared, as the engine's splats measure it (fluid-shaders-splat.js): along the plane; on the hyperbolic plane 2 (cosh d - 1); on the ball the chord.
const APART_GLSL = `
uniform vec2 uE1, uE2;
uniform int uFrieze;
uniform highp sampler2D uPlaces;
// (the j-th place of the mouths, by the size of the nozzles where they lie beside a mirror: as the first film has them, 0, or the second, 1; and as they are at the full size, 2. By what they are longer than wide in the two films: 3 and 4.
// The lists are one under the other: fluid-mouths-gl.js, writePlaces)
vec4 placeOf(int j, int list) { return texelFetch(uPlaces, ivec2(j % ${PLACES_WIDE}, j / ${PLACES_WIDE} + (list > 0 ? list * (textureSize(uPlaces, 0).y / 5) : 0)), 0); }
vec3 lifted(vec2 x) { return uMode == 1 ? vec3(x, 0.0) : uMode == 2 ? pageDir((2.0 * x - 1.0) * uHalf) : fromDisc(uvToZ(x, uDomCenter, uDomHalf)); }
float apart2(vec3 q, vec3 at) {
  if (uMode == 0) return 2.0 * max(0.0, q.z * at.z - q.x * at.x - q.y * at.y - 1.0);
  vec3 d = q - at;
  if (uMode == 1) { d.x -= floor(d.x + 0.5); if (uFrieze == 0) d.y -= floor(d.y + 0.5); vec2 w = d.x * uE1 + d.y * uE2; return dot(w, w); }
  return dot(d, d);
}`;

/** The copies near each place of the piece: those that lay ink within half a texel of it (uReach: how far a mouth ever lays it), the nearest four. */
export const TURN_NEAR_FS = GLSL_HDR + PIECE_GLSL + APART_GLSL + `
uniform int uRes;
uniform int uCount;
uniform float uReach;
out vec4 o;
void main() {
  vec2 x = gl_FragCoord.xy / float(uRes); vec3 q = lifted(x);
  // (half of a texel's diagonal, as long as it is on the surface)
  float half_ = 0.71 / float(uRes) * (uMode == 1 ? length(uE1) + length(uE2) : uMode == 2 ? 2.4 * (uHalf.x + uHalf.y) : (uDomHalf.x + uDomHalf.y) * lamH(x, uDomCenter, uDomHalf));
  vec4 far = vec4(1e9); o = vec4(0.0);
  for (int j = 0; j < uCount; j++) {
    float d = sqrt(apart2(q, placeOf(j, 0).xyz)), n = float(j + 1);
    if (d > uReach + half_ || d >= far.w) continue;
    if (d < far.x) { far = vec4(d, far.xyz); o = vec4(n, o.xyz); }
    else if (d < far.y) { far = vec4(far.x, d, far.yz); o = vec4(o.x, n, o.yz); }
    else if (d < far.z) { far = vec4(far.xy, d, far.z); o = vec4(o.xy, n, o.z); }
    else { far.w = d; o.w = n; }
  }
}`;

/** A place d of the ball, taken along by the motion that stands in the row k of uTurns. */
export const TURNED_GLSL = `
uniform highp sampler2D uTurns;
vec3 turnedBy(int k, vec3 d) { return vec3(dot(texelFetch(uTurns, ivec2(0, k), 0).xyz, d), dot(texelFetch(uTurns, ivec2(1, k), 0).xyz, d), dot(texelFetch(uTurns, ivec2(2, k), 0).xyz, d)); }`;
/**
 * For the ball's page: which of uCount motions of uTurns, from the row uFrom on, brings a place to where the piece's own point uP0 is the nearest of its images. Among the piece's symmetries (the first of them moves nothing) that is
 * the way home; among those after the turn's own motion it is the way to the place of the ring that has the ink which is blown there (fluid-sphere-turn.js).
 */
export const TURN_HOME_FS = GLSL_HDR + PIECE_GLSL + TURNED_GLSL + `
uniform int uRes;
uniform int uFrom;
uniform int uCount;
uniform vec3 uP0;
out vec4 o;
void main() {
  vec3 d = pageDir((gl_FragCoord.xy / float(uRes) * 2.0 - 1.0) * uHalf);
  float best = dot(turnedBy(uFrom, d), uP0) + 1e-5; int k = uFrom;
  for (int i = 1; i < uCount; i++) { float c = dot(turnedBy(uFrom + i, d), uP0); if (c > best) { best = c; k = uFrom + i; } }
  o = vec4(float(k), 0.0, 0.0, 1.0);
}`;

/** The walk. What uses it has GLSL_HDR before it. */
export const WALK_GLSL = PIECE_GLSL + APART_GLSL + ROSETTE_GLSL + TURNED_GLSL + NARROW_INK_GLSL + `
uniform highp sampler2D uNear, uLaid, uHome;
uniform int uHomes;                      // (0: a place is never taken home)
uniform int uOpen;                       // (1: a rosette's square, past which there is nothing)
uniform float uStretch;                  // (seconds)
uniform vec2 uSpots;                     // (how many spots a second the engine laid after that picture, one in each step of the jets: 60, and 30 on a page that gets no more frames; and the same of the film a period before)
uniform vec2 uInkRate;                   // (how many times as fast a jet laid its ink after that picture as one of the full size does, jet-packets.js, inkRate; and the same of the film a period before)
uniform float uLeast;                    // (no spot is narrower than about a cell of the film's pictures: so wide it is where the surface is as large as its grid)
const int STRETCHES = ${STRETCHES};
uniform highp sampler2DArray uWinds;     // (the winds that the film has kept)
uniform vec3 uWindAt[2 * STRETCHES];     // (for each stretch after the picture, the two of them round its middle, and how far that is from the one to the other; then the same of the film a period before)
// A table of the hyperbolic plane (fluid-hold-shaders.js, HOLD_LUT_H_FS) knows where the middle of a cell is brought to, and which way the x axis turns on the way there: f. The place x of that cell comes to lie beside it as it lies
// beside the middle. So a picture may have more texels than the table, as many as the screen asks for.
vec2 broughtBy(vec4 f, vec2 x, vec2 middle) {
  vec2 at = vec2(abs(f.x), f.y), w = (x - middle) * lamH(middle, uDomCenter, uDomHalf) * uDomHalf; float s = f.x < 0.0 ? -1.0 : 1.0;
  return at + vec2(f.z * w.x - s * f.w * w.y, f.w * w.x + s * f.z * w.y) / (lamH(at, uDomCenter, uDomHalf) * uDomHalf);
}
vec2 home(vec2 x) {
  if (uHomes == 0) return x;
  ivec2 n = textureSize(uHome, 0), ij = clamp(ivec2(floor(x * vec2(n))), ivec2(0), n - 1); vec4 f = texelFetch(uHome, ij, 0);
  if (uMode == 2) { int k = int(f.x + 0.5); return k == 0 ? x : pageUv(pagePlace(turnedBy(k, pageDir((2.0 * x - 1.0) * uHalf)))); }
  vec2 middle = (vec2(ij) + 0.5) / vec2(n), off = vec2(abs(f.x), f.y) - middle;
  return f.x < -1.5 || dot(off, off) < 1e-8 ? x : broughtBy(f, x, middle);
}
// What \`part\` seconds leave of an ink at the place m: it thins out towards a strip's sides and a rosette's rim, at every step of the fluid's (fluid-shaders-sim.js, dyePostGLSL).
// (In a funnel the picture as a whole does, the film's ink with it: fluid-veil.js)
float thinned(vec2 m, float part) {
  float each = uMode != 1 ? 1.0 : uFrieze != 0 ? smoothstep(0.0, 0.05, m.y) * smoothstep(1.0, 0.95, m.y) : uRosette.x > 0.0 ? rosetteInk(m) : 1.0;
  return each < 1.0 ? pow(each, 60.0 * part) : 1.0;
}
// How much of a jet's mouth narrower than the full size, \`r\` wide and at the place \`at\`, there is on the way from qa to qb in a stretch: the mean over that. (The fluid goes several of its widths in one, and by the middle alone a stream was a row of
// dots.) \`bend\`: at the part t of the stretch the fluid was t (1 - t) of that off the straight way. \`long_\`, \`bends\`: how long the straight way is, and how much that is, worked out once for all the mouths of a stretch.
// (The square of a small distance is told by what the two places differ in: a product of two places on the hyperboloid has not the digits. No place of the way is farther from its middle than half of its length and what it bends: where the mouth is
// farther out than that and its own ink, nothing is asked)
// \`l\`: by what the mouth is longer than wide (asRound).
float apartNear2(vec3 q, vec3 at) { vec3 d = q - at; return uMode == 0 ? max(0.0, dot(d.xy, d.xy) - d.z * d.z) : apart2(q, at); }
float apartRound2(vec3 q, vec3 at, vec3 l) {
  vec3 d = q - at;
  if (uMode == 1) { d.x -= floor(d.x + 0.5); if (uFrieze == 0) d.y -= floor(d.y + 0.5); d = vec3(d.x * uE1 + d.y * uE2, 0.0); }
  d -= (uMode == 0 ? mdot(d, l) : dot(d, l)) * l;
  return uMode == 0 ? max(0.0, dot(d.xy, d.xy) - d.z * d.z) : dot(d, d);
}
float mouthOnWay(vec3 qa, vec3 qb, vec3 bend, float long_, float bends, vec3 at, vec3 l, float r) {
  float sum = 0.0, most = 0.5 * long_ + 0.5 * bends + 2.9 * r / (1.0 - (uMode == 0 ? mdot(l, l) : dot(l, l)));
  if (apartNear2(0.5 * (qa + qb), at) > most * most) return 0.0;
  int n = clamp(int(ceil(long_ / r)), 1, ${PLACES});
  for (int j = 0; j < n; j++) { float t = (float(j) + 0.5) / float(n), d = apartRound2(mix(qa, qb, t) + t * (1.0 - t) * bend, at, l) / (r * r); sum += d < 8.0 ? exp(-d * d / 2.89) : 0.0; }
  return sum / float(n);
}
// What the mouths lay on the fluid at the place m in \`part\` seconds of the stretch i: over what has come there before, and under what came later. \`left\`: what is left of it now; \`spots\`: how many a second; \`turns\`: how much the way bends, in parts of how
// far m is off the straight one from a to b.
// The place has come from \`a\` to \`b\` in that time, which are the moments when.x and when.y (counted in stretches from the picture on): it has the colour that a mouth had when it was the nearest to that. (With one colour to a stretch a fresh plume had a stair of
// rings, 9 pixels apart at four times)
void lay(vec2 m, vec2 a, vec2 b, vec2 when, int i, int row, float spots, float part, float left, float turns, inout vec4 ink, inout float bare) {
  ivec2 n = textureSize(uNear, 0); vec2 at = m;
  if (uMode == 1) at = vec2(fract(m.x), uFrieze == 0 ? fract(m.y) : m.y);
  vec4 near = texelFetch(uNear, clamp(ivec2(floor(at * vec2(n))), ivec2(0), n - 1), 0);
  if (near.x < 0.5) return;
  vec3 q = lifted(m), qa = lifted(a), qb = lifted(b); float way2 = 2.0 * max(1e-12, uMode == 1 ? apart2(vec3(b - a, 0.0), vec3(0.0)) : apart2(qa, qb)), least = uLeast * (uMode == 0 ? lamH(clamp(m, 0.0, 1.0), uDomCenter, uDomHalf) : 1.0);
  vec4 of = vec4(-1.0), w = vec4(0.0), times = vec4(1.0); mat4 lays = mat4(0.0); float rate = row == 0 ? uInkRate.x : uInkRate.y;
  // (the way of the stretch, for a jet whose nozzle is narrower than the full size. a and b have been moved by half a step of the jets up the wind of m, as m has. Here each is moved by the wind of its own place: else on a bend the way of one stretch
  // began beside the end of the last one's, and a stream had teeth)
  vec3 na = qa, nb = qb, bend = vec3(0.0); float long_ = 0.0, bends = 0.0;
  if (rate > 1.0) { vec2 e = turns * (a + b - 2.0 * m) / (4.0 * spots * part); na = lifted(a - e); nb = lifted(b + e); bend = turns * (q - 0.5 * (na + nb)); long_ = sqrt(apartNear2(na, nb)); bends = length(bend); }
  for (int k = 0; k < 4; k++) {
    int j = int(near[k] + 0.5) - 1; if (j < 0) break;
    vec4 place = placeOf(j, row > 0 ? 1 : 0); float source = floor(place.w);
    vec4 l = texelFetch(uLaid, ivec2(i, row + int(source)), 0);
    if (abs(l.a) <= 0.0) continue;
    // (a narrow nozzle that stands open, in the dark part of its round, is so far on its way to where one of the full size lays its ink)
    float open = rate > 1.0 ? max(0.0, -l.r) : 0.0;
    vec3 longer = rate > 1.0 ? (1.0 - open) * placeOf(j, row > 0 ? 4 : 3).xyz : vec3(0.0);
    if (open > 0.0) { vec3 way = placeOf(j, 2).xyz - place.xyz; if (uMode == 1) { way.x -= floor(way.x + 0.5); if (uFrieze == 0) way.y -= floor(way.y + 0.5); } place.xyz += open * way; }
    float r = max(abs(l.a), least), d = apart2(q, place.xyz) / (r * r);
    // (a jet's mouth is even over its middle and ends within a third of its width, as Mini's: both inks have it, so the engine's own spots need not be matched, whose ends are twice as wide)
    // (the nearest that the way from a to b comes to the mouth, and the colours in the middles of the two stretches about that moment)
    float moment = clamp(mix(when.x, when.y, clamp(0.5 + (apart2(qa, place.xyz) - apart2(qb, place.xyz)) / way2, 0.0, 1.0)) - 0.5, 0.0, float(STRETCHES - 1)); int before = int(moment);
    vec4 one = texelFetch(uLaid, ivec2(before, row + int(source)), 0), next = texelFetch(uLaid, ivec2(min(STRETCHES - 1, before + 1), row + int(source)), 0);
    one.rgb = max(one.rgb, vec3(0.0)); next.rgb = max(next.rgb, vec3(0.0));
    l.rgb = one.a == 0.0 ? next.rgb : next.a == 0.0 ? one.rgb : mix(one.rgb, next.rgb, moment - float(before));
    of[k] = source; lays[k] = l; w[k] = 16.0 * (place.w - source) * (l.a > 0.0 ? (d < 8.0 ? exp(-d * d / 2.89) : 0.0) : d < 1.0 ? 1.0 - smoothstep(0.42, 1.0, d) : 0.0);
    // (such a jet: NARROW_INK_GLSL)
    if (rate > 1.0 && l.a > 0.0) { float faster = inkTimes(-rate / (1.0 + (rate - 1.0) * open), l.a, r); if (faster > 1.0) { times[k] = faster; w[k] = 16.0 * (place.w - source) * mouthOnWay(na, nb, bend, long_, bends, place.xyz, longer, r); } }
  }
  // (the copies of one mouth count together, and for no more than a spot and a fifth: a jet and its image in a mirror are one plume)
  vec3 sum = vec3(0.0); float all = 0.0;
  for (int k = 0; k < 4; k++) {
    if (w[k] <= 0.0) continue;
    float same = 0.0; for (int l = 0; l < 4; l++) if (of[l] == of[k]) same += w[l];
    float x = spots * part * (lays[k].a > 0.0 ? 1.5 : 0.14) * w[k] * min(1.2, same) / same;
    if (rate > 1.0) x *= times[k];
    sum += x * lays[k].rgb; all += x;
  }
  if (uFrieze != 0) { float in_ = smoothstep(0.0, 0.05, m.y) * smoothstep(1.0, 0.95, m.y); sum *= in_; all *= in_; }
  if (all < 1e-5) return;
  float take = bare * (1.0 - exp(-all));
  ink += take * left * vec4(sum / all, 1.0); bare -= take;
}
vec2 windOf(vec2 x, vec3 at) { return mix(textureLod(uWinds, vec3(x, at.x), 0.0).xy, textureLod(uWinds, vec3(x, at.y), 0.0).xy, at.z); }
// A walk from x back to the picture before; \`since\`: the seconds from that picture to now; \`fade\`: what is left of an ink after a second of that time; \`row\`: where in uLaid that film's rows begin (0: the first film's).
// It ends at p. Gives what was laid on the way; \`bare\`: how much of the place that leaves to the picture.
// The wind of a stretch is asked for once, in its middle, and where that is the stretch before tells; the first has none before it, and one that begins where the walk has just come home. (Asked for at
// the beginning of every stretch as well it gave the same ink to 0.1 of 255 in the mean, and a frame that shows two films took 3.5 ms for these 2.0 on a tablet's grid)
// So that middle is off the straight way by more than the fluid was. By how much more goes by how long ago the wind was asked for by which it was found: half of the stretch \`was\` seconds long that was walked before this one, and half of this.
vec4 walk(vec2 x, float since, float fade, int row, out vec2 p, out float bare) {
  vec4 ink = vec4(0.0); float left = 1.0, was = 0.0, spots = max(20.0, row == 0 ? uSpots.x : uSpots.y); vec2 v = vec2(0.0); bool asks = true; int film = row == 0 ? 0 : STRETCHES; bare = 1.0; p = x;
  for (int i = STRETCHES - 1; i >= 0; i--) {
    float part = min(uStretch, since - float(i) * uStretch);
    if (part <= 1e-6) continue;
    vec3 at = uWindAt[film + i];
    if (asks) { v = windOf(p, at); was = 0.0; }
    vec2 m = carried(p, -0.5 * part, p, v), q;
    v = windOf(m, at);
    q = carried(p, -part, m, v);
    // (a spot is laid at the beginning of a step, and the wind of the whole step carries it: HALF_STEP)
    vec2 aside = carried(m, -0.5 / spots, m, v) - m; float from = float(i);
    lay(m + aside, p + aside, q + aside, vec2(from + part / uStretch, from), i, row, spots, part, left * pow(fade, 0.5 * part), 2.0 * part / (part + was), ink, bare);
    p = home(q); asks = p != q; was = part;
    left *= pow(fade, part) * thinned(m, part);
  }
  bare *= left;
  if (uOpen == 1 && max(abs(p.x - 0.5), abs(p.y - 0.5)) > 0.5) bare = 0.0;
  return ink;
}
// What a place of a new picture stands for in the picture that the walk has come to is no point of it: where the flow draws ink out into threads neighbours come from places farther apart than they stand, and where the new picture has fewer cells than that one, a
// small one on the screen, all of them do. One reading would skip what lies between: a thread's end had teeth like a comb's, and threads that were pressed together, or seen small, broke up into dots. So the mean of several is taken, about a cell from one to
// the next: \`looks\` of them to either side of the first along the way in which neighbours come from the farthest, and \`rows\` of these to either side, across it. (None where the next pixel has come home another way.) Gives the steps between two, along and
// across, in parts of the picture (of cells.x by cells.y).
const int LOOKS = ${LOOKS}, ROWS = ${ROWS};
int sides(float wide, int most) { return wide > 1.05 ? min(most, int(ceil(max(1.0, 0.5 * (sqrt(wide - 1.0) - 1.0))))) : 0; }
void between(vec2 p, vec2 cells, out vec2 along, out vec2 across, out int looks, out int rows) {
  vec2 x = cells * dFdx(p), y = cells * dFdy(p);
  float a = x.x * x.x + y.x * y.x, b = x.x * x.y + y.x * y.y, d = x.y * x.y + y.y * y.y, m = 0.5 * (a + d), r = sqrt(0.25 * (a - d) * (a - d) + b * b), far = m + r, wide = max(0.0, m - r);
  along = vec2(0.0); across = vec2(0.0); looks = 0; rows = 0;
  if (!(far < 900.0)) return;
  // (where it is the same every way, any will do)
  vec2 way = a > d ? vec2(m + r - d, b) : vec2(b, m + r - a); way = length(way) > 1e-5 * far ? normalize(way) : vec2(1.0, 0.0);
  looks = sides(far, LOOKS); rows = sides(wide, ROWS);
  along = way * sqrt(max(0.0, far - 1.0)) / float(2 * looks + 1) / cells;
  across = vec2(-way.y, way.x) * sqrt(max(0.0, wide - 1.0)) / float(2 * rows + 1) / cells;
}`;
