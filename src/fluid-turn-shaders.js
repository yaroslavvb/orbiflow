// fluid-turn-shaders.js — the programs of time that runs backwards (fluid-turn-gl.js): a picture for the ring, the wind that the jets of both
// kinds make, the ink that was blown and the ink that is going to be caught, and the meeting of the two. The walk by which both are found is fluid-walk-shaders.js's.
// On the ball the ring and the two layers are pictures of a page (TURN_PAGE_GLSL), and what reads them writes the faces of its cubes.

import { GLSL_HEAD, QUAD_VS, withFacts } from './gl-utils.js';
import { GLSL_HDR, TURN_MEET_GLSL, CUBIC_GLSL, ownInkGLSL } from './fluid-shaders-common.js';
import { starsAtGLSL } from './fluid-shaders-sparks.js';
import { TURN_PAGE_GLSL, TURNED_GLSL, TURN_NEAR_FS, TURN_HOME_FS, PIECE_GLSL, WAY_HOME_GLSL, OWN_GLSL, WALK_GLSL, STRETCH, HALF_STEP } from './fluid-walk-shaders.js';
import { GROUP_GLSL, buildFaceShader } from './fluid-sphere-cube.js';

export { TURN_PAGE_GLSL };

/** A picture of the fluid at the film's own size: of its flow, of the wind, or of its ink. */
const TURN_SHOT_FS = `${GLSL_HEAD}
uniform sampler2D uSrc;
uniform vec2 uSides;
out vec4 o;
void main() { o = texture(uSrc, gl_FragCoord.xy / uSides); }`;

/**
 * The same for the ball, or its ink (uInk = 1): what its cube has where the partner of each place of the page stands (uFrom: from the page's
 * frame to there). The ink is the mean of four reads: a texel of a large page is as wide as three of the cube's, and a thread between
 * two reads would come and go from one picture to the next. The flow is kept times the pace that the chart had then
 * (fluid-sphere-shaders.js, sphereChartPace): what is carried between two pictures goes by that alone, whatever chart is looked at since.
 */
const TURN_PAGE_SHOT_FS = GLSL_HDR + `
uniform samplerCube uSrc;
uniform mat3 uFrom;
uniform vec2 uSides;
uniform int uInk;
uniform float uPace;
out vec4 o;` + TURN_PAGE_GLSL + `
void main() {
  vec2 s = (gl_FragCoord.xy / uSides * 2.0 - 1.0) * uHalf;
  if (uInk != 0) {
    vec2 h = 0.5 * uHalf / uSides;
    o = 0.25 * (textureLod(uSrc, uFrom * pageDir(s + h), 0.0) + textureLod(uSrc, uFrom * pageDir(s + vec2(-h.x, h.y)), 0.0)
      + textureLod(uSrc, uFrom * pageDir(s + vec2(h.x, -h.y)), 0.0) + textureLod(uSrc, uFrom * pageDir(s - h), 0.0));
  } else {
    o = vec4(uPace * pageRolled(s, textureLod(uSrc, uFrom * pageDir(s), 0.0).xyz * uFrom), 0.0, 1.0);
  }
}`;

// Where the partner of a place stands. On a flat piece ρ⁻¹ is a shuffle of its own coordinates; on the hyperbolic plane a table has it (uLut); on the ball the ring's pictures are of the partners' places already.
const TURN_PLACE_GLSL = `
uniform highp sampler2D uLut;
uniform vec4 uGM;                        // (a flat piece: ρ⁻¹ in its own coordinates, rows of the 2 x 2)
uniform vec2 uGT;
// (isOut: a rosette's square has nothing past its sides, and ρ takes its corners out of it)
vec2 flatPartner(vec2 uv, out bool isOut) {
  vec2 d = uv - 0.5;
  isOut = uOpen == 1 && max(abs(uGM.x * d.x + uGM.y * d.y), abs(uGM.z * d.x + uGM.w * d.y)) > 0.5;
  return fract(vec2(uGM.x * uv.x + uGM.y * uv.y + uGT.x, uGM.z * uv.x + uGM.w * uv.y + uGT.y));
}`;

// (the film's flow at a moment: the two of its flows that stand round that, and how far it is from the one to the other; the same of the film a period before, and how much of that)
const FILM_FLOW_GLSL = `
uniform highp sampler2DArray uFlows;
uniform vec3 uAt, uAt2;
uniform float uW2;
uniform float uGain;                     // (how much of it there is)
vec2 flowOf(vec2 uv, vec3 at) { return mix(textureLod(uFlows, vec3(uv, at.x), 0.0).xy, textureLod(uFlows, vec3(uv, at.y), 0.0).xy, at.z); }
vec2 filmFlow(vec2 uv) { vec2 u = flowOf(uv, uAt); return uW2 > 0.0 ? mix(u, flowOf(uv, uAt2), uW2) : u; }`;

/**
 * The wind: what the jets that blow make, uVelocity, and what the others do to it, which is the film's flow at the mirrored moment, carried
 * over by ρ and against itself.
 */
const TURN_WIND_FS = `${GLSL_HEAD}
uniform sampler2D uVelocity;
uniform vec4 uGA;                        // (a flat piece: ρ⁻¹'s linear part in the plane, by rows: the flow is turned by its transpose)
uniform int uMode;                       // (1: a flat piece, 0: the hyperbolic plane, whose table has the cells of this grid)
uniform int uRes;
uniform int uOpen;
out vec4 o;` + TURN_PLACE_GLSL + FILM_FLOW_GLSL + `
void main() {
  ivec2 ij = ivec2(gl_FragCoord.xy);
  vec4 cur = texelFetch(uVelocity, ij, 0), f = vec4(0.0, 0.0, 1.0, 0.0); vec2 src; bool isOut = false;
  if (uMode == 1) src = flatPartner(gl_FragCoord.xy / float(uRes), isOut); else { f = texelFetch(uLut, ij, 0); src = vec2(abs(f.x), f.y); isOut = f.x < -1.5; }
  if (isOut) { o = cur; return; }
  vec2 u = filmFlow(src), v = uMode == 1
    ? vec2(uGA.x * u.x + uGA.z * u.y, uGA.y * u.x + uGA.w * u.y)
    : vec2(f.z * u.x + f.w * u.y, (f.x < 0.0 ? -1.0 : 1.0) * (-f.w * u.x + f.z * u.y));
  o = vec4(cur.xy - uGain * v, cur.zw);
}`;

/**
 * A place of a layer is the mean of three readings of the kept picture where the flow has pressed that together, and of nine all over on a card that keeps a film finer than the screen shows it (between). One reading asks for ten texels, and those nine were a quarter of what the two inks cost such a card until Wed 30 Dec 2026. Where the
 * ink goes on evenly about the place one of them has nearly their mean, and four readings of the card's own, a texel each, say what is missing (evenly, below). So little may that be, and the difference between the cubic reading and the card's own; and so far apart at the most may the texels lie that the reading goes by, or one beside it
 * stands at the foot of an edge. Both are told of the cube roots that are kept: what is dark counts for as much as what is bright, for the two inks are mixed by how strong each is (TURN_MEET_GLSL). In his window two in three of the places of *442 and 2222 need no more than that. Either ink is off by what one step of a kept picture is worth at the most, 2 of 255, and on the screen one pixel in two million by 3 or more.
 * (Told of the ink itself the rule let one in 60,000 go by up to 10, all of them in the dark; with the four plain readings beside the place and not at the corners it let one in a million go by up to 5; and four readings in the place of nine, where these stand close together, two in a million by up to 9. A picture of the film, of which the next ones are made, has all of its readings.)
 */
const EVEN = '0.002', APART = '0.08';
/**
 * A picture by the walk is made in two goes. The first, by a program that has no word of how the mouths lay ink (uFree), works out the places that no mouth has come near on their way, nine in ten and more, and leaves the others, with less ink than none. The second, by the whole one, works out those, and
 * is asked for no more: the first writes for every place, as a depth, whether it was left, and the card itself passes over the others (fluid-turn-gl.js, inTwoGoes). How many places a card has in hand at once goes by how much a program has to keep in mind at the worst of them, entered or not: with the
 * mouths' part in it and never asked for a walk took a T4 twice as long as without (Wed 30 Dec 2026).
 */
const leaving = (fs) => fs.replace('void main()', 'void work()') + `
void main() { work(); gl_FragDepth = o.a < 0.0 ? 1.0 : 0.0; }`;
/** What a hand has drawn since the last picture the walk cannot know. It lies on a picture of its own (fluid-turn-gl.js, strokesOf), and is laid over the ink as it was over the fluid's. */
const DRAWN_GLSL = `
vec4 drawnOver(vec4 ink, vec4 strokes) { return ink * (1.0 - strokes.a) + strokes; }`;
/**
 * The film's own ink (fluid-turn-gl.js, growInk): each place of the next picture is walked back along the wind to the picture before, a quarter of a second, and read there
 * once; what the mouths have laid meanwhile is laid on the way. The fluid's ink goes from cell to cell at every step, and each time a little of its finest detail is lost:
 * after some seconds its edges are five or six cells wide, and its threads are gone. Here fifteen steps are one reading, and what the flow has drawn out fine stays fine.
 * Nothing of the fluid's ink is in it but where a film begins. (For a day, until Mon 28 Dec 2026, a tenth of each picture was the fluid's: the one side of a mirror showed the fluid's ink and the other the film's, and
 * a film that went its own way for as long as an ink lasts was twice as far from its partner. Now both sides show the film's.)
 *
 * Where the flow draws ink out into threads the mean of several places is taken along the way that neighbours come from (between). The cubic reading is held within the four
 * texels about the place: one that is free sharpens a little each time, and in a second every edge has teeth.
 */
const TURN_GROW_FS = GLSL_HDR + `
uniform sampler2D uInk;                  // (where there is no picture before, the fluid's own ink; where a hand has drawn since that one, its strokes. On the ball a picture of the page, of either)
uniform sampler2D uWas;                  // (the film's picture before)
uniform float uDt;                       // (the seconds between; 0: there is no picture before)
uniform float uFade;                     // (what is left of an ink after a second)
uniform int uDrawn;                      // (1: it has)
uniform vec2 uSides;                     // (how many cells the picture has along, and up)
out vec4 o;` + WALK_GLSL + DRAWN_GLSL + `
vec4 was(vec2 x) { return textureLod(uWas, x, 0.0); }
vec4 readOnce(vec2 x) {
  vec2 n = vec2(textureSize(uWas, 0)), p = x * n - 0.5, i = floor(p), f = p - i, f2 = f * f, f3 = f2 * f;
  vec2 w0 = -0.5 * f3 + f2 - 0.5 * f, w1 = 1.5 * f3 - 2.5 * f2 + 1.0, w2 = -1.5 * f3 + 2.0 * f2 + 0.5 * f, w3 = 0.5 * f3 - 0.5 * f2, w = w1 + w2;
  vec2 a = (i - 0.5) / n, m = (i + 0.5 + w2 / w) / n, b = (i + 2.5) / n, s = (i + 0.5) / n, t = (i + 1.5) / n;
  vec4 c = (was(a) * w0.x + was(vec2(m.x, a.y)) * w.x + was(vec2(b.x, a.y)) * w3.x) * w0.y
    + (was(vec2(a.x, m.y)) * w0.x + was(m) * w.x + was(vec2(b.x, m.y)) * w3.x) * w.y
    + (was(vec2(a.x, b.y)) * w0.x + was(vec2(m.x, b.y)) * w.x + was(b) * w3.x) * w3.y;
  vec4 q = was(s), r = was(vec2(t.x, s.y)), u = was(vec2(s.x, t.y)), v = was(t);
  return clamp(c, min(min(q, r), min(u, v)), max(max(q, r), max(u, v)));
}
// (what the fluid has, its ink or a hand's strokes, lies as it does at the step's end, and the picture is of half a step before that: fluid-turn-gl.js, EARLIER)
vec4 ofFluid(vec2 uv) { return textureLod(uInk, home(carried(uv, ${HALF_STEP}, uv, windOf(uv, uWindAt[min(STRETCHES - 1, int(max(0.0, uDt / uStretch - 0.01)))]))), 0.0); }
void main() {
  vec2 uv = gl_FragCoord.xy / uSides, p; float bare;
  if (uDt <= 0.0) { o = ofFluid(uv); return; }
  if (isBeside(uv)) { o = vec4(0.0); return; }
  vec4 laid = walk(uv, uDt, uFade, 0, p, bare);
  // (rows of readings there are none: the flow keeps the area of what it carries, and the two pictures have the same cells, but for the one at which a film goes over to coarser ones)
  int looks, rows; vec2 way, across; between(p, vec2(textureSize(uWas, 0)), way, across, looks, rows);
  if (bare < 0.0) { o = vec4(-1.0); return; }
  vec4 old = readOnce(p);
  for (int k = 1; k <= LOOKS; k++) { if (k > looks) break; old += readOnce(p + float(k) * way) + readOnce(p - float(k) * way); }
  o = clamp(laid + bare * old / float(2 * looks + 1), vec4(0.0), vec4(1.0));
  if (uDrawn == 1) o = drawnOver(o, ofFluid(uv));
}`;
/**
 * A picture of the film's own ink as the ring keeps it: in eight bits, by its cube root, and so with its faint ends. It is rounded with a grain in it, another at each cell: without one a whole even patch of ink goes up or down by a level at once
 * where the film goes on to its next picture, and that is seen as a leap. (Where there is no ink there is none after it: the grain is under half a level)
 */
const TURN_KEEP_FS = `${GLSL_HEAD}
uniform sampler2D uSrc;
out vec4 o;
void main() {
  float grain = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5;
  o = pow(max(texelFetch(uSrc, ivec2(gl_FragCoord.xy), 0), vec4(0.0)), vec4(1.0 / 3.0)) + 0.98 / 255.0 * grain;
}`;
const DEC_GLSL = `
vec4 dec(vec4 c) { c = max(c, vec4(0.0)); return c * c * c; }`;

/**
 * A layer: the film's ink at every place of the piece, as fine as the screen asks, found from the one picture before the film's time by the walk that made the next. There are two of them. The ink that was blown is the film's of now, at the
 * place itself; the ink that is going to be caught is the film's of the mirrored moment, carried over by ρ, and its inks turned (uTurned). The very same program draws both, and so the one is as sharp as the other, and what the law asks
 * holds in the picture by the way that it is made. They are pictures of their own; nothing of them goes into the fluid. (In the ink's own numbers. In eight bits every frame rounds a plume's gentle slopes anew, and they swim)
 */
const TURN_LAYER_FS = GLSL_HDR + `
uniform vec2 uSides;
uniform int uTurned;                     // (0: the ink that was blown)
uniform sampler2D uIA, uIA2;             // (the picture before; the same of the film a period before)
uniform vec3 uT1, uT2;                   // (of each: the seconds from it to the next picture, and to now; what is left of an ink after a second of that time)
uniform float uW2;
uniform int uRow2;                       // (where in uLaid the rows of the film a period before begin)
uniform sampler2D uIB;                   // (where a hand has drawn since the first: 1: the next picture, which has it; 2: its strokes alone, for there is no next one yet)
uniform int uDrawn;
uniform int uHueN, uHueN2;
uniform vec2 uHue[16];                   // (a colour's hue and how far the turn turns it, in turns of the wheel; and from the eighth on the same for the film a period before, where that is recoloured by itself)
uniform int uApart;                      // (1: it is: time by itself moves the colours, and the two films are in others)
out vec4 o;` + WALK_GLSL + TURN_PLACE_GLSL + CUBIC_GLSL + DEC_GLSL + DRAWN_GLSL + `
// A picture of the film has been read once more than the one before it, and is a little softer: a frame right behind a picture was less sharp than the one before it, whose walk is from the picture before that, four times a second. So the card's own reading,
// which is softer than the cubic, has a part in it that grows with the way. (And no frame is a plain copy of a picture, which would be sharper than either: fluid-turn-gl.js, EARLIER.) How large that is at the end of the way goes by how large a texel of the
// film is on the new picture, for the larger, the more of what a reading takes away is seen: read off 442, his strip and ∗• on the laptop, where they are .95, 1.25 and 1.5, it is right at .36, .6 and .8. (With .7 for all what is fine changed by 3 to 6 %)
float softest(sampler2D pic) { return clamp(0.8 * uSides.x / float(textureSize(pic, 0).x) - 0.4, 0.0, 1.0); }
// (the cubic is held within the four texels about the place, as TURN_GROW_FS holds its own: one that is free goes past the ink along an edge, and that bright rim had beads wherever the edge crosses the texels. \`root\`: what the card's own reading has there, a cube root; \`steep\`: how far the texels that were read lie apart at the most)
float greatest(vec4 v) { return max(max(v.x, v.y), max(v.z, v.w)); }
vec4 seen(sampler2D pic, vec2 p, float soft, out vec4 root, out float steep) {
  vec2 n = vec2(textureSize(pic, 0)), x = p * n - 0.5, i = floor(x), f = x - i, f2 = f * f, f3 = f2 * f;
  vec2 w0 = -0.5 * f3 + f2 - 0.5 * f, w1 = 1.5 * f3 - 2.5 * f2 + 1.0, w2 = -1.5 * f3 + 2.0 * f2 + 0.5 * f, w3 = 0.5 * f3 - 0.5 * f2, w = w1 + w2;
  vec2 lo = (i - 0.5) / n, m = (i + 0.5 + w2 / w) / n, hi = (i + 2.5) / n;
  vec4 a = textureLod(pic, (i + 0.5) / n, 0.0), b = textureLod(pic, (i + vec2(1.5, 0.5)) / n, 0.0), c = textureLod(pic, (i + vec2(0.5, 1.5)) / n, 0.0), d = textureLod(pic, (i + 1.5) / n, 0.0);
  vec4 l = textureLod(pic, vec2(lo.x, m.y), 0.0), r = textureLod(pic, vec2(hi.x, m.y), 0.0), e = textureLod(pic, vec2(m.x, lo.y), 0.0), u = textureLod(pic, vec2(m.x, hi.y), 0.0);
  float wl = w0.x * w.y, wr = w3.x * w.y, we = w.x * w0.y, wu = w.x * w3.y, wm = w.x * w.y;
  vec4 fine = (textureLod(pic, m, 0.0) * wm + l * wl + r * wr + e * we + u * wu) / (wm + wl + wr + we + wu);
  vec4 least_ = min(min(a, b), min(c, d)), most = max(max(a, b), max(c, d));
  fine = clamp(fine, least_, most);
  steep = greatest(max(most, max(max(l, r), max(e, u))) - min(least_, min(min(l, r), min(e, u))));
  root = textureLod(pic, p, 0.0);
  return mix(dec(fine), dec(root), soft);
}
// Whether the mean of the nine readings about the place p can be told by the one there, \`old\`, and by how the four at the corners bend away from that, as the card itself reads them; if so, that mean in its place. (The corners, for they see the farthest: what lies on the way to them the cubic at p has in it)
bool evenly(sampler2D pic, vec2 p, vec2 along, vec2 across, vec4 root, inout vec4 old) {
  vec2 e = along + across, f = along - across; vec4 plainly = dec(root);
  vec4 a = dec(textureLod(pic, p + e, 0.0)) + dec(textureLod(pic, p - e, 0.0)) - 2.0 * plainly, b = dec(textureLod(pic, p + f, 0.0)) + dec(textureLod(pic, p - f, 0.0)) - 2.0 * plainly;
  // (so much of the ink as so little of its root: three times the square of that, and in the very dark no less than of a root of .16)
  if (greatest(max(max(abs(a), abs(b)) / 3.0, abs(old - plainly)) - ${EVEN} * max(3.0 * root * root, vec4(0.08))) > 0.0) return false;
  // (a mean of inks is never less than none, which is said of the places that are left: leaving)
  old = max(old + (a + b) / 6.0, vec4(0.0)); return true;
}
vec4 film(sampler2D pic, vec2 x, vec3 t, int row) {
  vec2 p; float bare; vec4 laid = walk(x, t.y, t.z, row, p, bare);
  float soft = softest(pic) * clamp(t.y / (${STRETCH}.0 * uStretch), 0.0, 1.0);
  int looks, rows; vec2 way, across; between(p, vec2(textureSize(pic, 0)), way, across, looks, rows);
  if (bare < 0.0) return vec4(-1.0);
  vec4 root, other; float steep, any_; vec4 old = seen(pic, p, soft, root, steep);
  if (looks == 0) return laid + bare * old;
  // (the second go has so few places that it does without these two, and is built the sooner)
  if (uFree == 1 && looks == 1 && rows == 0) return laid + bare * (old + seen(pic, p + way, soft, other, any_) + seen(pic, p - way, soft, other, any_)) / 3.0;
  if (uFree == 1 && looks == 1 && rows == 1 && steep < ${APART} && evenly(pic, p, way, across, root, old)) return laid + bare * old;
  for (int j = 0; j <= 2 * ROWS; j++) {
    if (j > 2 * rows) break;
    vec2 q = p + float(j - rows) * across;
    if (j != rows) old += seen(pic, q, soft, other, any_);
    for (int k = 1; k <= LOOKS; k++) { if (k > looks) break; old += seen(pic, q + float(k) * way, soft, other, any_) + seen(pic, q - float(k) * way, soft, other, any_); }
  }
  return laid + bare * old / float((2 * looks + 1) * (2 * rows + 1));
}
// (a stroke is in the next picture and not in the one before: that one, carried back, comes in by degrees wherever the two differ. They are one walk's where nobody has drawn. With a bound as high as TURN_GROW_FS has
// it the faint side of a stroke leapt at every picture, on 0.48 % of the places for 0.14)
vec4 stroked(vec4 c, vec2 x) {
  float h = max(0.0, uT1.x - uT1.y) / 4.0; vec2 p = x;
  for (int i = 0; i < 4; i++) { vec3 at = uWindAt[min(STRETCHES - 1, int((uT1.y + (float(i) + 0.5) * h) / uStretch))]; vec2 m = carried(p, 0.5 * h, p, windOf(p, at)); p = home(carried(p, h, m, windOf(m, at))); }
  vec4 next = dec(cubicAt(uIB, p));
  return mix(c, next, clamp(uT1.y / uT1.x, 0.0, 1.0) * smoothstep(0.02, 0.06, length(next - c)));
}
// (jets.js, tcRecolour: the ink takes the turn of the colour it is nearest to in hue; how light and how strong it is stay)
vec3 recolour(vec3 c, int n, int from) {
  if (n <= 0) return c;
  float mx = max(c.r, max(c.g, c.b)), mn = min(c.r, min(c.g, c.b)), d = mx - mn;
  if (mx < 1e-5 || d < 0.04 * mx) return c;
  float h = mx == c.r ? (c.g - c.b) / d : (mx == c.g ? (c.b - c.r) / d + 2.0 : (c.r - c.g) / d + 4.0);
  h = fract(h / 6.0);
  float best = 9.0, shift = 0.0;
  for (int k = 0; k < 8; k++) {
    if (k >= n) break;
    float e = abs(h - uHue[from + k].x);
    e = min(e, 1.0 - e);
    if (e < best) { best = e; shift = uHue[from + k].y; }
  }
  if (shift == 0.0) return c;
  float x = fract(h + shift) * 6.0, i = floor(x), fr = x - i;
  float p = mn, q = mx - d * fr, t = mn + d * fr;
  return i < 1.0 ? vec3(mx, t, p) : i < 2.0 ? vec3(q, mx, p) : i < 3.0 ? vec3(p, mx, t) : i < 4.0 ? vec3(p, q, mx) : i < 5.0 ? vec3(t, p, mx) : vec3(mx, p, q);
}
void main() {
  vec2 uv = gl_FragCoord.xy / uSides, src = uv; bool isOut = isBeside(uv);
  if (isOut) { o = vec4(0.0); return; }
  if (uTurned == 1 && uMode == 1) src = flatPartner(uv, isOut);
  if (uTurned == 1 && uMode == 0) {
    ivec2 n = textureSize(uLut, 0), ij = clamp(ivec2(floor(uv * vec2(n))), ivec2(0), n - 1); vec4 f = texelFetch(uLut, ij, 0);
    isOut = f.x < -1.5; src = broughtBy(f, uv, (vec2(ij) + 0.5) / vec2(n));
  }
  if (isOut) { o = vec4(0.0); return; }
  vec4 c = film(uIA, src, uT1, 0); bool isLeft = c.a < 0.0;
  if (uDrawn == 1) c = stroked(c, src);
  if (uDrawn == 2) c = drawnOver(c, textureLod(uIB, uv, 0.0));
  if (uApart == 1) c.rgb = recolour(clamp(c.rgb, vec3(0.0), vec3(1.0)), uHueN, 0);
  if (uW2 > 0.0) {
    vec4 b = film(uIA2, src, uT2, uRow2); isLeft = isLeft || b.a < 0.0;
    if (uApart == 1) b.rgb = recolour(clamp(b.rgb, vec3(0.0), vec3(1.0)), uHueN2, 8);
    c = mix(c, b, uW2);
  }
  c = clamp(c, vec4(0.0), vec4(1.0));
  if (uApart != 1) c.rgb = recolour(c.rgb, uHueN, 0);
  o = isLeft ? vec4(-1.0) : c;
}`;

/**
 * The picture of a flat or a hyperbolic piece that is shown, as large as its two layers: at each place their mixture (meet), with the sparks and the specks on the ink that was blown. While the film comes in after a solve that takes the place of the fluid's own
 * picture by degrees (uGain). What lies beside the piece has no ink in the layers, and that of its own place here (OWN_GLSL).
 */
const TURN_SHOW_FS = GLSL_HDR + `
uniform sampler2D uBlown, uCaught;
uniform sampler2D uOwn;                  // (the fluid's own ink, as it is shown where there is no film)
uniform sampler2D uStars;                // (the sparks and the specks alone, as many texels as the fluid's ink has: fluid-sparks-gl.js)
uniform float uShine;                    // (how much of them is shown)
uniform vec2 uSides;
uniform vec2 uMuch;                      // (how much is shown of the ink that was blown, and of the other)
uniform float uGain;                     // (how much of the film there is yet)
out vec4 o;` + PIECE_GLSL + WAY_HOME_GLSL + OWN_GLSL + TURN_MEET_GLSL + CUBIC_GLSL + starsAtGLSL('starsAt', 'uStars', 'uShine') + `
// (the ink of a place that comes home between four cells is read by the cubic: the smaller copies of this picture, by which a disc is shown towards its rim, have the places beside the piece in them as well)
vec4 inkOf(sampler2D layer, vec2 uv, bool isAway) { return isAway ? clamp(cubicAt(layer, home(uv)), vec4(0.0), vec4(1.0)) : textureLod(layer, uv, 0.0); }
void main() {
  vec2 uv = gl_FragCoord.xy / uSides; bool isAway = isBeside(uv);
  vec4 ink = inkOf(uBlown, uv, isAway);
  if (uShine > 0.0) { vec4 s = starsAt(uv); ink = ink * (1.0 - s.a) + s; }
  o = meet(ink, inkOf(uCaught, uv, isAway), uMuch);
  if (uGain < 1.0) o = mix(clamp(cubicAt(uOwn, uv), vec4(0.0), vec4(1.0)), o, uGain);
}`;

// ---- the ball: the two passes that write the faces of its cubes (fluid-sphere-turn.js), as buildFaceShader takes them

// (the cube as it is, `own`, read as is said; the texel's home on the piece, h, with the element r0 to r2 that carries h to it; and h's place on the page.
// A texel that has no home, at the tip of a cone, keeps its own)
const homeGLSL = (own) => `  vec3 p = cubeUnitPre(face, st, invLen), h = p, r0 = vec3(1.0, 0.0, 0.0), r1 = vec3(0.0, 1.0, 0.0), r2 = vec3(0.0, 0.0, 1.0);
  vec4 own = ${own};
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
  evalBody: homeGLSL('textureLod(uOwn, p, 0.0)') + `
  vec3 v = own.xyz - applyG(r0, r1, r2, uPage * pageFlow(s, filmFlow(uv) * (uGain / uPace)));
  return vec4(v - dot(v, p) * p, 1.0);`,
};
/**
 * The two inks of a place of the ball, h in its piece, that stands at the place uv of the page. The ink that is going to be caught lies there. The ink that was blown is a layer of the ring's own places, which are the partners': the table
 * uPartner has the number of the motion that takes h to where the ring has it, and that is the place blownAt (fluid-walk-shaders.js, TURN_HOME_FS).
 */
export const TURN_BLOWN_S_GLSL = TURN_PAGE_GLSL + TURNED_GLSL + `
uniform highp sampler2D uPartner;
vec2 blownAt(vec3 h, vec2 uv) {
  ivec2 n = textureSize(uPartner, 0); int k = int(texelFetch(uPartner, clamp(ivec2(floor(uv * vec2(n))), ivec2(0), n - 1), 0).x + 0.5);
  return pageUv(pagePlace(turnedBy(k, h * uPage)));
}`;
/** The picture of the ball that is shown (TURN_SHOW_FS). */
export const TURN_SHOW_S_SPEC = {
  usesFold: true,
  uniforms: HOME_UNIFORMS + 'uniform float uGain;\nuniform float uFine;\nuniform sampler2D uBlown, uCaught;\nuniform vec2 uMuch;',
  helpers: GROUP_GLSL + TURN_BLOWN_S_GLSL + TURN_MEET_GLSL + `
// (a texel of the ball's cube is as wide as two of a layer's, or three, and a pixel of a small ball as wide as two of the cube's: the mean of four places is read, a quarter of that width from its middle, or the layer's edges come out dotted.
// uFine: how many of either there are to a radian, whichever is wider)
vec4 inkAbout(sampler2D t, vec2 u) { vec2 d = 0.1 / (uFine * uHalf), e = vec2(d.x, -d.y); return 0.25 * (textureLod(t, u + d, 0.0) + textureLod(t, u - d, 0.0) + textureLod(t, u + e, 0.0) + textureLod(t, u - e, 0.0)); }`,
  evalBody: homeGLSL(ownInkGLSL('textureLod(uOwn, p, 0.0)')) + `
  vec4 film = meet(inkAbout(uBlown, blownAt(h, uv)), inkAbout(uCaught, uv), uMuch);
  return uGain < 1.0 ? mix(own, film, uGain) : film;`,
};

/** (No piece on which time turns round has sheets: tc-inks.js, canHaveSheets) */
const NO_SHEETS = { uSheets: '0' };
/** The kinds of piece, as the programs know them (uMode): the hyperbolic plane, a flat one, the ball's page. */
export const KIND = Object.freeze({ H: 0, E: 1, S: 2 });
/** What the name of a program of one kind of piece ends with: a flat one's has the plain name. */
const OF = { H: 'H', E: '', S: 'S' };
/**
 * The programs of time that runs backwards, by name, each with what it draws into (fluid-gl-warm.js), for the engine, which has the card make them
 * with those of the piece that turns time round, or in its idle time (fluid-gl-compile.js, LAZY_WARM_LIST). A piece needs seven, TURN_ON on one that is
 * no ball, and the ball eight, turnOnBall; and on the hyperbolic plane the hand's own table (HOLD_PROGRAMS.table). Two more come after them (TURN_FREE).
 */
const program = (fs, into, facts = null) => Object.freeze([QUAD_VS, withFacts(fs, { ...NO_SHEETS, ...facts }), Object.freeze({ into })]);
/** The two programs by which a picture of the walk is made: the one for the places that no mouth comes near, and the whole one (leaving). */
const free = (fs, of) => program(leaving(fs), 'left', { ...of, uFree: '1' }), whole = (fs, of) => program(fs, 'left', { ...of, uFree: '0' });
/**
 * Those that have a word for each kind of piece, for one kind: that is written into their text (gl-utils.js, withFacts). A piece is of one, and what a program has in it the card has to build, whether it is ever asked for or not. The four of the walk took a T4 whose driver
 * had kept nothing 4.3 to 4.8 s with all three kinds in each, and take it 2.7 to 3.6 with one (Thu 31 Dec 2026; until a picture was made in two goes there were two, of 2.1 to 2.5 s, and the solve of a first visit waits for these).
 */
function ofKind(kind) {
  const of = { uMode: String(KIND[kind]) }, all = {
    grow: whole(TURN_GROW_FS, of), growFree: free(TURN_GROW_FS, of), layer: whole(TURN_LAYER_FS, of), layerFree: free(TURN_LAYER_FS, of), near: program(TURN_NEAR_FS, 'dye', of),
    ...(kind !== 'S' && { wind: program(TURN_WIND_FS, 'vel', of), show: program(TURN_SHOW_FS, 'dye', of) }),
  };
  return Object.fromEntries(Object.entries(all).map(([name, its]) => [name + OF[kind], its]));
}
export const TURN_PROGRAMS = Object.freeze({
  shot: program(TURN_SHOT_FS, 'dye vel'),
  keep: program(TURN_KEEP_FS, 'shown'),
  pageHome: program(TURN_HOME_FS, 'dye', { uMode: String(KIND.S) }),
  pageShot: program(TURN_PAGE_SHOT_FS, 'dye vel'),
  // (for passes of one, three and six faces of the ball: the card and the flags say which)
  ...Object.fromEntries([1, 3, 6].flatMap((w) => [
    [`ballWind${w}`, program(buildFaceShader(TURN_WIND_S_SPEC, w), `faces${w}`)],
    [`ballShow${w}`, program(buildFaceShader(TURN_SHOW_S_SPEC, w), `faces${w}`)],
  ])),
  ...ofKind('S'), ...ofKind('H'), ...ofKind('E'),
});
/** What is drawn with on a flat and on a hyperbolic piece, by its part in it: a picture for the ring, the film's own ink and a picture of that, the wind, which mouths are near, the two layers, the picture that is shown. */
export const TURN_ON = Object.freeze(Object.fromEntries(['E', 'H'].map((kind) => [kind, Object.freeze(Object.fromEntries(['shot', 'grow', 'keep', 'wind', 'near', 'layer', 'show'].map((part) => [part, part + OF[kind] in TURN_PROGRAMS ? part + OF[kind] : part])))])));
/** The same on the ball, where a pass writes `flowW` faces of the flow, or `inkW` of the ink; and `home`, by which its page's places come home. */
export const turnOnBall = (flowW, inkW) => ({ shot: 'pageShot', grow: 'growS', keep: 'keep', wind: `ballWind${flowW}`, near: 'nearS', home: 'pageHome', layer: 'layerS', show: `ballShow${inkW}` });
/**
 * Those that nobody waits for: the first goes of the two pictures that are made in two (leaving), on each kind of piece. They are asked for once the solve of a film is under way, and until they have come the whole program makes all of such a picture.
 * (With them among the others a ball that opens with a time reversal had its first picture, and any piece its solve, later by as long as a card takes to build them, 1.4 s on a T4 whose driver had kept nothing.)
 */
export const TURN_FREE = Object.freeze(Object.fromEntries(Object.entries(OF).map(([kind, end]) => [kind, Object.freeze({ grow: 'growFree' + end, layer: 'layerFree' + end })])));
