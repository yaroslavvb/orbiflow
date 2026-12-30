import { NARROW_INK_GLSL } from './fluid-shaders-common.js';

/**
 * How a stream's ink has changed colour since the step before, as one number that a float of 32 bits holds whole:
 * seven bits a channel, each the step back from `now` to `was` over INK_WAS_SPAN, 64 where there is none. 0 says
 * nothing is known, and reads as no change. zInkWas (ZOOM_SPLAT_INK_GLSL) reads it back; unpackInkWas is the same
 * in JS, for the tests.
 */
export const INK_WAS_SPAN = 0.25;
export function packInkWas(now, was) {
  if (!now || !was) return 0;
  let packed = 0;
  for (let i = 2; i >= 0; i--) {
    const step = Number.isFinite(was[i] - now[i]) ? (was[i] - now[i]) / INK_WAS_SPAN : 0;
    packed = packed * 128 + Math.max(1, Math.min(127, Math.round(step * 63) + 64));
  }
  return packed;
}
export function unpackInkWas(packed) {
  if (!(packed >= 0.5)) return [0, 0, 0];
  const b = Math.floor(packed / 16384), g = Math.floor((packed - b * 16384) / 128), r = packed - b * 16384 - g * 128;
  return [r, g, b].map((v) => ((v - 64) * INK_WAS_SPAN) / 63);
}

/**
 * The rate at which a window lays a round soft spot, by the spot's level w = exp(-d²/r²) at the texel: slow in the
 * spot's skirt and fast in its middle (zBlendSplatInk lays 1 - exp(-w·rate) of the ink at every step).
 */
export const SOFT_RATE = Object.freeze({ skirt: 0.42, core: 1.55, from: 0.24, to: 0.80 });

/**
 * A stream's ink in a window: the ink of a nozzle that stands still in a stream (a jet's). A window laid a round soft
 * spot at every step (SOFT_RATE), and fluid that passed the nozzle left with a ribbon of them: the most ink in the
 * middle of the stream, less to its sides. Now a window paints the fluid that passes inside a line whole, in the
 * colour the ink had at the moment the fluid left. The line is where a ribbon of whole ink carries the light that the
 * soft spots' ribbon carried: it is no brighter than what it stands for, and as wide as that was at half its ink.
 *   rise, half: the level of that line (exp(-d²/r²) there, for a nozzle by itself) by the pace p of the stream's side,
 *     in spot radii a sixtieth of a second: rise·p / (p + half). Counted from SOFT_RATE
 *     to a hundredth of the ribbon's width; test/stream-ink.test.js counts it again. Slow fluid is inked further out
 *     than fast fluid, as the soft spots inked it: a slow stream is a broad lobe and a fast one a thin ribbon.
 *   beside: that pace, as a part of the pace at the nozzle's own middle. A nozzle has one line at a time, the same for
 *     all of its fluid and for every copy of it, so its outline is round and nothing in it goes by which way a texel's
 *     fluid is going. Set so that the picture keeps its light ("One line", below).
 *   rim: half the width of the ribbon's side, in texels.
 *   whole: fluid that the step before covered by this much or more is in the ribbon's middle and is laid again whole;
 *     under it the fluid is at the ribbon's side and takes only what its cover wants (zStreamInk, "once").
 *   reach: how far from a texel a copy of the nozzle is asked, in spot radii. A tile lists a copy as far as a soft
 *     spot's ink goes, 3.74 radii; the fluid's way back is followed as far as this leaves beyond the nozzle's width.
 *   late: a lay that comes later than a sixtieth of a second after the one before follows the fluid's way back that
 *     many times as far, and a window's tiles list a stream's copy that many times as far (streamInkLate): the time
 *     between the two lays in sixtieths of a second, between the first of these and the second. The fluid goes at
 *     its own pace whatever the screen's rate is, so where thirty pictures a second are drawn a lay has twice the
 *     way to bridge. Held to a sixtieth's reach, each lay's piece ended short of the piece before it, and the
 *     ribbon was a row of beads again. (A late lay is rare since Sun 27 Dec 2026, when a window began to take a long frame
 *     in parts, "Long frames" below: after a window sat a step out, and in a frame of a fiftieth of a second.)
 *   pace: the stream's pace is read between these for the line, in spot radii a sixtieth of a second: under the first
 *     the line would lie outside what a tile lists, and over the second it would close on the nozzle's middle.
 *   still: a nozzle whose stream is slower than the first of these stands in fluid at rest and lays the window's own soft
 *     spot, whole; from the second on it is a stream's. Ink that gathers in fluid at rest has no side to keep sharp, and
 *     a round spot with a sharp rim there is a coin. (The second was 0.16 while every texel asked for itself, by the whole
 *     pace: at the nozzle's middle that is about where it stands now. 0.16 of a part of the pace left a ring round the head
 *     of a stream as its jet began to blow.)
 *   fine: a nozzle whose radius is the first of these or less, in texels of the window's coarsest place, has no side
 *     to keep there and lays the window's own soft spot, whole, as every window did; from the second on it is a
 *     stream's. Under the first the fastest stream's line is nearer the nozzle's middle than the side is wide. By
 *     the coarsest place (zStreamCoarse: on the plane any texel, in the hyperbolic window the corner or the row
 *     furthest from where its chart is finest), so that one window lays all of a jet's copies by one law: the two
 *     laws differ by a tenth in the light of a young flow, and a window that drew the ribbon at one copy and the
 *     spot at another had the copies of one jet unlike. His view has the thinner nozzle 27 texels on the laptop,
 *     10.7 on the iPad and 6.8 on a phone.
 * The sphere's window lays no stream: it keeps the soft spot (jets.js marks no packet of the sphere's). Counted on
 * Sat 19 Dec 2026 with a ribbon in it: the soft spots had left no ribbed line in six deep views of the sphere, whose
 * zoom ends at 8x with 3.2 to 4.1 of the screen's pixels to a texel on the laptop and the iPad and 2 on a phone; the
 * ribbon made the sides steeper by 0 to 7 levels a pixel there; and at the scale of the whole sphere it made the
 * copies of one jet less alike (77.8 to 112.6 in a hundred on a phone, where the soft spot gives 89.9 to 104.1) and
 * a step of quality plainer (4.65 in a hundred of the picture's sharpness in one frame on the iPad's globe, where
 * the soft spot loses 3.63). Little to gain there and two checks lost: a zoomed sphere wants a finer window first.
 * One line. Until Sat 26 Dec 2026 each texel asked for its own line, by the pace where the straight line of its fluid's way
 * comes nearest to the nozzle's middle (no further from it than 1.1 radii). Beside a nozzle the fluid turns round. There
 * the line of its way points anywhere, and from one texel to the next the pace was asked at the middle of the jet or in
 * the dead water beside it: a ragged star in the nozzle's side, some 30 device px wide, for as long as the jet blew, and
 * a nick with teeth where it closed (his note of Sun 20 Dec 2026, 12:03, on 3333 at 2.2×: "while zoomed in, and there's
 * still... some things look pixelated"). With the plain fluid of 26 Dec the streams of ∗238 at 9.2× had their tooth to a
 * step again too. By the nozzle's own middle there is neither: the outline is the line of one level round it. The light
 * of the picture against that of before, in a hundred, through the first seven seconds: 101 on 3333 at 2.2×, 100 on 2223
 * and on 23∞ (with no window at all 104, 110 and 108); at two moments 101 and 100 on 632 and 442 at 3×, 100 on 732 at
 * 7.1×, 103 and 104 on ∗642 and ∗732, and 115 on ∗238 at 9.2×, whose fast streams the plain fluid had thinned (there 150
 * with no window).
 * Long frames. A screen that draws thirty pictures a second has twice the way in a frame, for the lay and for the carry of the
 * dye after it. With one of each a frame the streams of his view had a comb along their sides in the plain fluid of 26 Dec
 * 2026: 3 to 14 ribbed lines at four of nineteen moments of six seconds, and none at sixty. A lay to each sixtieth of the
 * frame was not enough (10, 32 and 9 at three moments), nor did it help that the lay read the flow as the carry does, or
 * that the dye was carried plainly (worse, 43): it is the length of a carry that leaves a tooth. At sixty the dye of narrow
 * jets like his goes in two carries, one with each of the fluid's steps. As many to each sixtieth of a long frame leave none
 * at any of the nineteen (Sun 27 Dec 2026: windowParts, fluid-gl-child-step.js). A card that is late has long frames too, and
 * is not asked for that: it takes them at once, comb and all (createLongFrames, fluid-gl-pace.js).
 * Narrow nozzles (nozzle.js: since Mon 28 Dec 2026 a jet's nozzle may be a tenth as wide as the full size). The line is told by the stream's pace in radii of the full size, so the ribbon is as much narrower as the nozzle is, and as
 * whole; by the pace in its own radii it would have closed. The way back is followed as far as at that size, and a tile lists a copy as far. And the window's own soft spot, for a nozzle with few texels to it, is laid as the piece's own is
 * there: so many times as fast, along the way that the fluid has gone since the lay before (NARROW_INK_GLSL); here round the bend of that way (zStreamBent), and at a rate that goes by how near it came (zNarrowInk).
 * Alike (Wed 30 Dec 2026; QUEUE.md, item 73). The line stands for the soft spots that a window laid (SOFT_RATE), and those leave a stream a quarter narrower than the piece's own spots do (rate 1.5, blendInkIntoCurGLSL): so
 * under a zoom every stream gets thinner as the window comes in. At the full size nobody saw what that took away. At 0.8 the whirls beside the mouths of 23∞ stayed hollow, blue rims round old brown ink, where the piece has them full, and its
 * picture had 83 of a hundred of the piece's light (91 at the full size); the second arms of ∗442 were threads. So the narrower the nozzles are set, the nearer the line goes to the one inside which a ribbon has the ink of the piece's own stream:
 *   alike: that is the line of a slower stream, of a + b p of the pace p of this one's side: to a hundredth of the ribbon's width for paces of 0.15 to 2.2. Two fifths of the way there at 0.8, all of it from a half on (zStreamAlike), and none at the
 *     full size, whose picture stays to the bit: the line's own words are as they were, for a compiler that finds others there rounds otherwise. By degrees, for under the slider a ribbon has to get narrower with the nozzle all the way: at 0.8 wholly
 *     alike it was wider than at 1. Each ink's own rate tells it, so black ink that is laid as one of the full size lays it (jet-packets.js, BLACK_WIDE) has the line of that too. By the size that is set it was an eighth wider than there: a mouth in the dark half of
 *     its beat stood in a window as so much larger a black hole, which shrank before one's eyes as the nozzle closed (∗4• at 3 times), and within 1.7 radii of it there was less light than at the full size, 2.3 of a hundred for 4.3 over 16 surfaces at 4 times; and 3.9 since.
 *   On the ball, whose window has the soft spot alone, that spot's rate goes over to the piece's own by the same degrees (zNarrowInk). The rate goes by the spot's level, and where a jet and its image meet, on the mirror, that is two thirds of what each
 *     has in its middle: a dark line went down the front of the plumes of ∗432 at 0.8 and 4 times, at 24 of a hundred places along them, where the ball's own picture has one at 10; and since then the window at 10. ∗332 had it at 17, and has it at 1.
 * What was tried on Sat 19 Dec 2026 before this, each measured at his view (∗238 in the band at 9.2×), and why it went:
 *   - a line by the piece's rate of 1.5 (blendInkIntoCurGLSL): twice as wide as the streak a window drew, with half
 *     as much light again;
 *   - less ink inside the line in a fast stream, as the soft spots had (0.89 of it at a radius a step), by the
 *     texel's pace and by the pace at the nozzle's own middle: every step's front stayed in the picture, a crest two
 *     levels in a hundred high and a step apart, because each step's fluid left at a level of its own;
 *   - the line by the texel's own pace: the ribbon's side had a tooth to a step, 1.3 device pixels high and carried
 *     down the stream (it strayed 0.5 to 0.7 px from an even line; the soft spots' row 1.0). A stream slows as it
 *     leaves the nozzle, and a step finds its fluid anywhere along that. (Tried again on 26 Dec for the fluid that does
 *     not go the stream's way alone: the comb was back on the nozzle's other flank);
 *   - one line for every pace (that of a radius a step): as even, but a slow stream's broad lobe became a thin tube
 *     inside its own older ink, with a sixth less light on the plane;
 *   - asked where the fluid passed, however far out: even at his view, but in the first seconds of a slow flow on the
 *     plane (∗632 at 7× and 8×, 2 to 4 seconds in) the band outside the ribbon had its tooth to a step, 15 to 35
 *     device pixels apart, where the soft spots drew none (3 to 5 ribbed lines in four of five views); asked no further
 *     out than 1.1 radii it had none, and that stood for a week (above);
 *   - the whole pace at the nozzle's own middle, for all of its fluid: no teeth, and a ribbon far too thin with a dark
 *     core, because a jet's middle is faster than the fluid at its ribbon's side. That wanted a part of it (`beside`)
 *     and not another place;
 *   - the soft spot of fluid at rest laid for the time the dye was carried since the last lay, in sixtieths: where
 *     a step carries the dye for longer (the sphere's flatter charts carry it 1.85 sixtieths, and its window laid
 *     a stream then) that was 1.85 spots a lay, and a fine window's picture came a twentieth lighter than every
 *     window drew it. It is one spot a lay, as it was.
 * Three more things together took out the teeth that were left once the line went by one place for one way of the fluid
 * (0.31 px to 0.15; they were not tried one by one there, and none of them did it while the line moved): fluid is
 * painted once (zStreamInk), the flow is read as a smooth surface (zInkFlow), and the way back goes by the flow at its
 * middle, as the dye's own trace does (hStreamBack, eStreamBack).
 */
export const STREAM_INK = Object.freeze({
  rise: 1.36, half: 1.53, beside: 0.55, rim: 1.5, whole: 0.85, reach: 3.5,
  pace: Object.freeze([0.04, 2.5]), still: Object.freeze([0.04, 0.08]), fine: Object.freeze([3, 6]),
  late: Object.freeze([1, 3]), slim: 1.25, alike: Object.freeze([0.266, 0.126]),
});

/** For how long a window's dye was carried since ink was last laid into it, as a stream's ink is told: at most a twentieth of a second. */
export function streamInkGap(sinceInk) {
  return Math.max(0, Math.min(0.05, Number.isFinite(sinceInk) ? sinceInk : 0));
}

/** How many times further a lay follows the fluid's way back, and a tile lists a stream's copy, `gap` seconds after the lay before (STREAM_INK.late). */
export function streamInkLate(gap) {
  return Math.max(STREAM_INK.late[0], Math.min(STREAM_INK.late[1], 60 * (Number.isFinite(gap) ? gap : 0)));
}

/** How many sixtieths of a second a frame so long is made of, as a window takes it (windowParts, fluid-gl-child-step.js): one down to 48 pictures a second, two down to 27, and three below. */
export const sixtiethsOf = (frame) => Math.max(1, Math.min(3, Math.ceil(60 * (Number.isFinite(frame) ? frame : 0) - 0.25)));

/**
 * A frame's packets as the k-th of its n parts lays them, k from 1: each stream's in the colour that its ink has at the end of that part, and with the one that it had at
 * its beginning. A soft spot (a well's, a pencil's) is laid once a frame, with the first.
 */
export function packetsAt(queue, k, n) {
  if (n <= 1) return queue;
  const then = ({ color, colorWas }, part) => color.map((c, i) => colorWas[i] + (c - colorWas[i]) * part);
  return queue.flatMap((pkt) => (!pkt?.stream ? (k === 1 ? [pkt] : []) : [pkt.colorWas ? { ...pkt, color: then(pkt, k / n), colorWas: then(pkt, (k - 1) / n) } : pkt]));
}

/** How many times as fast the fastest laid of a queue's streams is, as from a nozzle of the full size (jet-packets.js, inkRate). A window asks round which bend the fluid came where it is more than one; how fast each is laid, and by which line, the ink's own rate says. */
export const streamInkRate = (queue) => queue.reduce((most, pkt) => Math.max(most, (pkt?.stream && pkt.inkRate) || 1), 1);

/** Shared splat dye ink blend GLSL helper (used across E^2, H^2, and S^2 splat shaders). */
export const ZOOM_SPLAT_INK_GLSL = NARROW_INK_GLSL + `
// The rate of a soft spot by its level (SOFT_RATE).
float zSoftRate(float w) { return mix(${SOFT_RATE.skirt.toFixed(2)}, ${SOFT_RATE.core.toFixed(2)}, smoothstep(${SOFT_RATE.from.toFixed(2)}, ${SOFT_RATE.to.toFixed(2)}, w)); }
vec4 zBlendSplatInk(vec4 cur, float wSum, vec4 colH, float boostScale, float boostCap) {
  if (wSum <= 1e-5) return cur;
  float isHard = colH.w >= 0.5 ? 1.0 : 0.0;
  float alphaGain = colH.w >= 0.5 ? 1.0 : max(0.5, 1.0 + colH.w);
  float effRate = isHard > 0.5 ? 0.14 : zSoftRate(wSum);
  float alpha = clamp(1.0 - exp(-wSum * effRate), 0.0, 1.0);
  vec3 boostedCol = mix(colH.rgb, max(colH.rgb, vec3(0.99)), smoothstep(0.06, 0.36, wSum) * clamp(boostScale * max(0.0, alphaGain - 1.0), 0.0, boostCap));
  vec3 srcRgb = clamp(boostedCol, 0.0, 1.0) * alpha;
  return vec4(clamp(srcRgb + cur.rgb * (1.0 - alpha), 0.0, 1.0), clamp(alpha + cur.a * (1.0 - alpha), 0.0, 1.0));
}
// How much ink a lay of a narrow nozzle's soft spot leaves (NARROW_INK_GLSL): \`spot\` of it on the fluid's way, laid \`times\` as fast, at the rate of the window's own spots. That goes by the spot's level, which along such a way is none of the
// texel's: asked at four fifths of the level where the way comes nearest to the nozzle, \`near\`, a stream has what the round spots of a nozzle of the full size leave in it, to a hundredth in the mean (test/stream-ink.test.js).
// (\`alike\`: how far that goes over to the rate of the piece's own spots, as a ribbon's line does: zStreamAlike.)
float zNarrowInk(float spot, float near, float times, float alike) { return 1.0 - exp(-min(1.2, spot) * mix(zSoftRate(0.8 * min(1.2, near)), 1.5, alike) * times); }
// The ink of a nozzle that stands still in a stream (STREAM_INK), in a window whose texels are many to the nozzle's
// width (where they are few it lays the soft spot it always did: zStreamCoarse).
// A round soft spot laid whole at every step showed there as a row of spots, one to a step, each as soft as the spot
// is wide; and ink that changes colour, laid whole in each step's colour, showed as a stair of bands. Here the nozzle
// is a place with a side: the line inside which a stream painted whole carries the light that the soft spots,
// summed over the nozzle's copies, gave a stream of the fluid's pace. Fluid that was inside it at any moment since ink
// was last laid is painted whole, so the steps join whatever the fluid's speed; its colour is the ink's at the moment
// it left, between the step before and this one, so a colour that changes runs evenly down the stream; and the side
// is a few texels wide at any zoom. Two nozzles whose soft spots ran together, a jet and its image in a mirror, are
// one place as they were; where two of different inks run together each has the texels in which it lies deeper,
// whichever is laid first.
//   inv: one over the spot's radius squared.
//   acc, of one ink at one texel: x the level, each copy's where the fluid's way since ink was last laid came nearest
//       to it; y the soft spots' sum at the texel itself (what fluid at rest takes); z the level as x, by the way
//       the fluid came in the step before that, were the stream steady: what the last step laid on this fluid.
//   dom: the copy that gives most of the level: its share, the square of the texel's distance from it, the
//       product of the way back with the texel's offset from it, and one over how many times it is as long along
//       its jet as wide (asRound; the caller's): past so long a nozzle the jet's fluid is as many times slower.
//   rank, of one texel through the inks of a step: x how deep the deepest stream's ink lies there so far (its level
//       over its side's), y how much of the texel the streams have painted.
// One copy of the nozzle. e2: the square of the texel's distance from it. back: the way to where the texel's fluid
// was when ink was last laid; eb its product with the texel's offset from the nozzle, b2 the square of its length.
// times: how many times as fast the nozzle lays its ink as one of the full size (inkTimes).
// True where this copy now gives most of the level: the caller keeps where it stands (zStreamInk's \`mid\`).
bool zStreamCopy(inout vec3 acc, inout vec4 dom, float e2, float eb, float b2, float inv, float times) {
  float at = b2 > 1e-16 ? -eb / b2 : 0.0, t = clamp(at, 0.0, 1.0), u = clamp(at, 1.0, 2.0);
  float level = exp(-min(40.0, max(0.0, e2 + t * (2.0 * eb + t * b2)) * inv));
  acc.x += level;
  acc.y += times > 1.0 ? spotOnWay(e2 + eb + 0.25 * b2, eb + 0.5 * b2, b2, inv) : exp(-min(40.0, e2 * inv));   // (all of the way back: its middle is half of it from the texel)
  acc.z += exp(-min(40.0, max(0.0, e2 + u * (2.0 * eb + u * b2)) * inv));
  if (level <= dom.x) return false;
  dom.xyz = vec3(level, e2, eb);
  return true;
}
// The fluid's way back is no straight line. For a wide nozzle that is all one; past a narrow one the streams had a tooth to a step along their sides wherever the flow drew them out in width, each lay's piece being straight. So its way is taken for
// the straight one that touches it where it comes nearest to the nozzle: e2, eb and b2 (zStreamCopy's, of the whole way) as they are for that. The way's bend is all of it less twice its first half as the flow at the texel has that, and at the
// part t of the way the fluid was t (1 - t) of the bend short of the straight one: en and bn are its products with the texel's offset and with the way, n2 its square.
// (zStreamNearest: at which part of the way, from \`lo\` to one more, that is. Nearest on the straight way; and from there on the bent one, by two of Newton's steps with the bend itself in them. Until Tue 29 Dec 2026 there was one step, which knew the
// way's direction alone: where the bend was as long as the nozzle is wide it ended beside the nearest place, by as much as the fluid was on in its step, and the streams of ∗2223 at 8 times had a tooth to a step along both sides, 2 px deep on his laptop.
// So they are 0.3 at the most)
float zStreamNearest(float eb, float b2, float en, float bn, float n2, float lo) {
  float t = clamp(-eb / max(b2, 1e-16), lo, lo + 1.0);
  for (int i = 0; i < 2; i++) {
    float k = t * (1.0 - t), d = 1.0 - 2.0 * t, to = en + t * bn - k * n2, on = b2 - d * (2.0 * bn - d * n2);
    t = clamp(t - (eb + t * b2 - k * bn - d * to) / max(on + 2.0 * to, 0.25 * on + 1e-16), lo, lo + 1.0);
  }
  return t;
}
// Gives also how near it came in the step before that, squared: from the one end of the way to as far again, along the same bend.
float zStreamBent(inout float e2, inout float eb, inout float b2, float en, float bn, float n2) {
  float t = zStreamNearest(eb, b2, en, bn, n2, 1.0), k = t * (1.0 - t), before2 = e2 + t * (2.0 * eb + t * b2) - k * (2.0 * (en + t * bn) - k * n2), d;
  t = zStreamNearest(eb, b2, en, bn, n2, 0.0);
  k = t * t; d = 1.0 - 2.0 * t;
  e2 = max(0.0, e2 - k * (2.0 * en - k * n2));
  eb -= d * en + k * (bn - d * n2);
  b2 -= d * (2.0 * bn - d * n2);
  return max(0.0, before2);
}
// The level of the nozzle's line where the stream's side goes at \`pace\`, in spot radii a sixtieth of a second (of the spot that a nozzle of the full size lays there: \`times\` those of a narrower one).
float zStreamLevel(float pace) {
  float paced = clamp(pace, ${STREAM_INK.pace[0].toFixed(3)}, ${STREAM_INK.pace[1].toFixed(3)});
  return ${STREAM_INK.rise.toFixed(3)} * paced / (paced + ${STREAM_INK.half.toFixed(3)});
}
// The narrower the nozzles are set (\`rate\` times narrower than the full size), the nearer the line comes to the one inside which a ribbon has the ink of the piece's own stream: how far (0 to 1), and the pace whose line that is (STREAM_INK.alike).
float zStreamAlike(float rate) { return clamp(2.0 - 2.0 / max(1.0, rate), 0.0, 1.0); }
float zStreamAsked(float pace, float alike) { return pace * mix(1.0, ${STREAM_INK.alike[0].toFixed(3)} + ${STREAM_INK.alike[1].toFixed(3)} * min(pace, ${STREAM_INK.pace[1].toFixed(3)}), alike); }
// How far a nozzle of radius r is from having a side to keep, in a window whose coarsest texel is \`wide\` across: 0
// where the texels are many to its radius, 1 where they are few (STREAM_INK.fine), and there it lays the window's own
// soft spot, whole, as fluid at rest takes it. By the coarsest texel, so that one window lays a jet's copies by one law.
// (A nozzle that is down to a fifth narrower than the full size, \`times\` up to ${STREAM_INK.slim}, is asked as that would be: so the size that the page opens with has its sides from the same zoom on as the full one. By its own radius it had two soft
// spots there for a quarter of the zoom longer, with a valley between them on the mirror: a dark line down each petal of the page's own opening view, from 1.75 to 2.75 times on his laptop)
float zStreamCoarse(float r, float wide, float times) {
  return 1.0 - smoothstep(${STREAM_INK.fine[0].toFixed(3)}, ${STREAM_INK.fine[1].toFixed(3)}, r * min(times, ${STREAM_INK.slim.toFixed(3)}) / max(wide, 1e-24));
}
// How much of a texel's way back is followed, for a spot of radius r, where the fluid went \`b2\` (squared) in the \`gap\`
// seconds since ink was last laid: as far as leaves the nozzle's width within reach, and \`late\` times as far as after a
// sixtieth of a second (streamInkLate). (The width is told by the texel's own pace here, for the nozzle is not found yet. A
// nozzle by itself has its side sqrt(ln(1 / level)) spot radii out; two that meet have it ln 2 further, squared)
float zStreamCut(float r, float b2, float gap, float late, float times, float alike) {
  float pace = ${STREAM_INK.beside.toFixed(3)} * sqrt(b2) / max(r * 60.0 * gap, 1e-12) / times;
  return min(1.0, max(0.0, ${STREAM_INK.reach.toFixed(3)} * late * times - sqrt(log(1.0 / zStreamLevel(zStreamAsked(pace, alike))) + 0.6931472)) * r * inversesqrt(max(b2, 1e-24)));
}
// The flow that carried the dye, at a texel of the ink. The fluid's grid is several times coarser than the ink's, and
// a read between its values has a corner at each of its cells, where a ribbon's side stands by what the flow says of
// the fluid's way. Here the read is a cubic B-spline of the grid's values, smooth to its second derivative, by four
// reads of a texture that gives the mean of four values.
vec2 zInkFlow(sampler2D flow, vec2 uv) {
  vec2 size = vec2(textureSize(flow, 0)), at = uv * size - 0.5, i = floor(at), f = at - i, g = 1.0 - f;
  vec2 w0 = g * g * g / 6.0, w3 = f * f * f / 6.0, w1 = (4.0 - 6.0 * f * f + 3.0 * f * f * f) / 6.0;
  vec2 lo = w0 + w1, hi = 1.0 - lo;
  vec2 a = (i - 0.5 + w1 / lo) / size, b = (i + 1.5 + w3 / hi) / size;
  return lo.y * (lo.x * textureLod(flow, a, 0.0).xy + hi.x * textureLod(flow, vec2(b.x, a.y), 0.0).xy)
    + hi.y * (lo.x * textureLod(flow, vec2(a.x, b.y), 0.0).xy + hi.x * textureLod(flow, b, 0.0).xy);
}
// How the ink's colour has changed since the step before: what packInkWas wrote.
vec3 zInkWas(float packed) {
  if (packed < 0.5) return vec3(0.0);
  float b = floor(packed / 16384.0), g = floor((packed - b * 16384.0) / 128.0), r = packed - b * 16384.0 - g * 128.0;
  return (vec3(r, g, b) - 64.0) * ${(INK_WAS_SPAN / 63).toFixed(8)};
}
// What one ink lays at a texel, of its copies' sum. b2: the square of the way back that was followed, \`cut\` of the
// whole; cell: how wide the window's texel is; coarse: how far the nozzle is from having a side to keep in this window
// (zStreamCoarse); flow: the flow that carried the dye; mid: in that flow's square, where the copy that gives most of the
// level stands; mask: what a window's own edge leaves of it; was: the ink's change of colour since the step before (packInkWas);
// times: how many times as fast the nozzle lays its ink as one of the full size (inkTimes); alike: zStreamAlike's.
vec4 zStreamInk(vec4 cur, inout vec2 rank, vec3 acc, vec4 dom, float b2, float cut, float inv, float cell, float coarse, sampler2D flow, vec2 mid, float mask, vec3 rgb, float was, float times, float alike) {
  if (acc.x <= 1e-5) return cur;
  // One line for the nozzle, by the pace of the flow at its own middle, which is the same for all of its fluid and for every
  // copy of it. So its outline is one round line, however the fluid beside it turns, and fluid that goes one way past it is
  // held to one line in whichever step it passes and wherever a step finds it. What each other way of asking left in
  // the picture is listed at STREAM_INK.
  float pace = coarse < 1.0 ? ${STREAM_INK.beside.toFixed(3)} * length(zInkFlow(flow, clamp(mid, vec2(0.0), vec2(1.0)))) * sqrt(inv) / 60.0 / times * dom.w : 0.0;
  float rest = max(coarse, 1.0 - smoothstep(${STREAM_INK.still[0].toFixed(3)}, ${STREAM_INK.still[1].toFixed(3)}, pace));   // (how much of the ink is the soft spot's)
  float brink = zStreamLevel(zStreamAsked(pace, alike)), side = brink * clamp(${(2 * STREAM_INK.rim).toFixed(3)} * sqrt(log(1.0 / brink)) * cell * sqrt(inv), 0.05, 0.9), depth = acc.x / brink;
  float cover = smoothstep(brink - side, brink + side, acc.x);
  float soft = max(1e-4, min(0.9, 2.0 * side / brink) * max(depth, rank.x));
  float ribbon = cover * (1.0 - rank.y * (1.0 - smoothstep(rank.x - soft, rank.x + soft, depth)));
  // Once. The nozzle is wider than a step is long, so the same fluid is under it for several steps, and a side laid
  // again at each of them hardens until it shows the texels. What the last step laid on this fluid is there already
  // (unless an ink before this one has the texel now): a side takes only what is wanting of its cover, and the sum
  // over the steps is the cover itself, wherever in a step the fluid passed. The middle is laid again whole, in the
  // ink's colour of now.
  float had = (1.0 - rank.y) * smoothstep(brink - side, brink + side, acc.z);
  float fresh = max(ribbon * smoothstep(${STREAM_INK.whole.toFixed(2)}, 1.0, had), clamp((ribbon - had) / max(1.0 - had, 1e-3), 0.0, 1.0));
  rank = vec2(max(rank.x, depth), 1.0 - (1.0 - rank.y) * (1.0 - cover));
  // (fluid at rest, and a nozzle too small in this window to have a side, take the window's own soft spot at the
  // window's own rate: one spot a lay, however long the dye was carried between two)
  float spot = min(1.2, acc.y), laid = times > 1.0 ? zNarrowInk(acc.y, acc.x, times, alike) : 1.0 - exp(-spot * zSoftRate(spot));
  float alpha = clamp(mask * mix(fresh, laid, rest), 0.0, 1.0);
  // (when the fluid left: by the copy that gives most of the level, the nozzle's side is a circle round that copy)
  float out2 = log(max(acc.x, 1e-9) / (brink * max(dom.x, 1e-9))) / inv;
  float left = b2 > 1e-16 ? clamp((-dom.z - sqrt(max(0.0, dom.z * dom.z - b2 * (dom.y - out2)))) / b2, 0.0, 1.0) : 0.0;
  vec3 ink = clamp(rgb + (1.0 - rest) * cut * left * zInkWas(was), 0.0, 1.0);
  return vec4(clamp(ink * alpha + cur.rgb * (1.0 - alpha), 0.0, 1.0), clamp(alpha + cur.a * (1.0 - alpha), 0.0, 1.0));
}
`;

/** One copy of the nozzle on the hyperbolic plane, for a texel at q whose fluid was `back` from there when ink was last laid: for a window of it, and for the piece's own ink where that is laid as ribbons (fluid-gl-ink.js, INK_H_RIBBON_FS). */
export const H_STREAM_COPY_GLSL = `// domAt: the copy that gives most of the level, where the texel's own element has it. bend: zStreamBent's; l: by what the nozzle is longer than wide, by the disc's two directions at its place (asRound).
// (What lies along such a nozzle's jet is measured on the plane that touches the surface where it stands. The line to a far place is none of that plane's: shortened along the jet as it was, its square went below nothing from one or two units on. That was taken for no
// distance at all, and whole ink was laid there. In a window laid by passes, which asks for every copy at every texel, *** at 3 times was one flood of ink at 0.8, and in one laid by tiles o** at 0.2 had white patches far from any mouth after a late picture: Wed 30 Dec 2026)
void hStreamCopy(inout vec3 acc, inout vec4 dom, inout vec3 domAt, vec3 q, vec3 at, vec3 back, vec3 bend, float back2, float cut, float inv, float times, vec2 l) {
  vec3 e = q - at;
  float e2 = max(0.0, mdot(e, e)), eb = mdot(e, back), b2 = back2, before2 = -1.0, had = acc.z;
  if (times > 1.0) {
    vec3 w = back, n = bend;
    if (dot(l, l) > 0.0) {
      float up = dot(l, at.xy); vec3 on = vec3(l + at.xy * (up / (1.0 + at.z)), up);
      e += mdot(e, at) * at; w += mdot(w, at) * at; n += mdot(n, at) * at;
      e -= mdot(e, on) * on; w -= mdot(w, on) * on; n -= mdot(n, on) * on;
      e2 = max(0.0, mdot(e, e)); eb = mdot(e, w); b2 = max(0.0, mdot(w, w));
    }
    before2 = zStreamBent(e2, eb, b2, mdot(e, n), mdot(w, n), mdot(n, n));
  }
  if (zStreamCopy(acc, dom, e2, cut * eb, cut * cut * b2, inv, times)) { domAt = at; dom.w = 1.0 - dot(l, l); }
  if (before2 >= 0.0) acc.z = had + exp(-min(40.0, before2 * inv));
}
`;

/** What a window's ink asks of the step besides its spots: the flow that last carried its dye, and for how long; and how many times as fast the streams are laid (streamInkRate). */
export const STREAM_INK_UNIFORMS = 'uniform sampler2D uInkFlow;\nuniform float uInkGap;\nuniform float uInkLate;\nuniform float uInkRate;\n';
