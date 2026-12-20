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
 *   rise, half: the level of that line (exp(-d²/r²) there, for a nozzle by itself) by the pace p of the flow where
 *     the fluid passed the nozzle, in spot radii a sixtieth of a second: rise·p / (p + half). Counted from SOFT_RATE
 *     to a hundredth of the ribbon's width; test/stream-ink.test.js counts it again. Slow fluid is inked further out
 *     than fast fluid, as the soft spots inked it: a slow stream is a broad lobe and a fast one a thin ribbon.
 *   far: the pace is asked no further from the nozzle's middle than this, in spot radii. The level falls fastest
 *     where the pace is least (a pace of 0.04 has its line 1.83 radii out, one of 0.16 at 1.43), and the fluid that
 *     passes a jet's flank far out is the slowest there is: asked where it passed, it stood inside a line of its own
 *     and took ink as a second band outside the ribbon, with a tooth to a step at its inner edge. Held to the line
 *     of the fluid at `far`, the flank is outside one outline and takes none.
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
 *     ribbon was a row of beads again. In such a frame the window's dye is also carried once and not twice
 *     (LONG_FRAME_S, fluid-gl-step.js): two carries between two lays go a way of two legs where the lay asks one,
 *     and the new piece stood beside the one before it, a notch to a frame. Counted at his view on a clock of 30
 *     frames a second: 49 ribbed lines by the soft spots on the laptop and 17 on the iPad; 12 and 0 by this ink
 *     without the two rules (8 on the laptop and 13 on the iPad at 25); none with them at 45, 30 and 25, on the
 *     laptop, the iPad and a phone, on a clock whose frames are equally long. Not mended: at 20 the ribbon still
 *     breaks into shards downstream (5 ribbed lines; 6 before), and where frames come at uneven times (a thirtieth
 *     and a twentieth of a second by turns, as this Mac's WebKit draws his view off the screen) it swells at each
 *     long frame and breaks the same way.
 *   pace: the stream's pace is read between these for the line, in spot radii a sixtieth of a second: under the first
 *     the line would lie outside what a tile lists, and over the second it would close on the nozzle's middle.
 *   still: fluid slower than the first of these is at rest and takes the window's own soft spot, whole; from the
 *     second on it is a stream. Ink that gathers in fluid at rest has no side to keep sharp, and a round spot with a
 *     sharp rim there is a coin.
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
 * What was tried on Sat 19 Dec 2026 before this, each measured at his view (∗238 in the band at 9.2×), and why it went:
 *   - a line by the piece's rate of 1.5 (blendInkIntoCurGLSL): twice as wide as the streak a window drew, with half
 *     as much light again;
 *   - less ink inside the line in a fast stream, as the soft spots had (0.89 of it at a radius a step), by the
 *     texel's pace and by the pace at the nozzle's own middle: every step's front stayed in the picture, a crest two
 *     levels in a hundred high and a step apart, because each step's fluid left at a level of its own;
 *   - the line by the texel's own pace: the ribbon's side had a tooth to a step, 1.3 device pixels high and carried
 *     down the stream (it strayed 0.5 to 0.7 px from an even line; the soft spots' row 1.0). A stream slows as it
 *     leaves the nozzle, and a step finds its fluid anywhere along that. Asked where the fluid passed (zStreamInk),
 *     the side strays 0.14 px;
 *   - one line for every pace (that of a radius a step): as even, but a slow stream's broad lobe became a thin tube
 *     inside its own older ink, with a sixth less light on the plane;
 *   - asked where the fluid passed, however far out: even at his view, but in the first seconds of a slow flow on the
 *     plane (∗632 at 7× and 8×, 2 to 4 seconds in) the band outside the ribbon had its tooth to a step, 15 to 35
 *     device pixels apart, where the soft spots drew none (3 to 5 ribbed lines in four of five views). The pace
 *     between the flow of the last lay and the flow of now, by when the fluid passed, left them as they were (4, 3,
 *     4, 5), and so did nothing that touched fluid at rest alone;
 *   - the pace at the nozzle's own middle, for all of its fluid: no teeth, and a ribbon far too thin with a dark
 *     core, because a jet's middle is several times faster than the fluid at its ribbon's side. `far` keeps the
 *     passing place for the fluid within 1.1 radii, which is all of the ribbon's side, and holds only the flank to
 *     one line: no ribbed line in those five views nor in eighteen older ones, and the side at his view as even as
 *     before (0.14 px).
 *   - the soft spot of fluid at rest laid for the time the dye was carried since the last lay, in sixtieths: where
 *     a step carries the dye for longer (the sphere's flatter charts carry it 1.85 sixtieths, and its window laid
 *     a stream then) that was 1.85 spots a lay, and a fine window's picture came a twentieth lighter than every
 *     window drew it. It is one spot a lay, as it was.
 * Three more things together took out the teeth that were left once the line stood still (0.31 px to 0.15; they were
 * not tried one by one there, and none of them did it while the line moved): fluid is painted once (zStreamInk), the
 * flow is read as a smooth surface (zInkFlow), and the way back goes by the flow at its middle, as the dye's own
 * trace does (hStreamBack, eStreamBack).
 */
export const STREAM_INK = Object.freeze({
  rise: 1.36, half: 1.53, far: 1.1, rim: 1.5, whole: 0.85, reach: 3.5,
  pace: Object.freeze([0.04, 2.5]), still: Object.freeze([0.04, 0.16]), fine: Object.freeze([3, 6]),
  late: Object.freeze([1, 3]),
});

/** For how long a window's dye was carried since ink was last laid into it, as a stream's ink is told: at most a twentieth of a second. */
export function streamInkGap(sinceInk) {
  return Math.max(0, Math.min(0.05, Number.isFinite(sinceInk) ? sinceInk : 0));
}

/** How many times further a lay follows the fluid's way back, and a tile lists a stream's copy, `gap` seconds after the lay before (STREAM_INK.late). */
export function streamInkLate(gap) {
  return Math.max(STREAM_INK.late[0], Math.min(STREAM_INK.late[1], 60 * (Number.isFinite(gap) ? gap : 0)));
}

/** Shared splat dye ink blend GLSL helper (used across E^2, H^2, and S^2 splat shaders). */
export const ZOOM_SPLAT_INK_GLSL = `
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
//   nz: x one over the spot's radius squared; y the level of the nozzle's side (the soft spots' sum there); z how
//       much of the ink is the soft spot's (0 a stream; 1 fluid at rest, or a nozzle too small in this window to have
//       a side: the soft spot, whole); w half the side's width, as a level.
//   acc, of one ink at one texel: x the level, each copy's where the fluid's way since ink was last laid came nearest
//       to it; y the soft spots' sum at the texel itself (asked for fluid at rest only); z the level as x, by the way
//       the fluid came in the step before that, were the stream steady: what the last step laid on this fluid.
//   dom: the copy that gives most of the level: its share, the square of the texel's distance from it, and the
//       product of the way back with the texel's offset from it.
//   rank, of one texel through the inks of a step: x how deep the deepest stream's ink lies there so far (its level
//       over its side's), y how much of the texel the streams have painted.
// One copy of the nozzle. e2: the square of the texel's distance from it. back: the way to where the texel's fluid
// was when ink was last laid; eb its product with the texel's offset from the nozzle, b2 the square of its length.
// True where this copy now gives most of the level: the caller keeps where it stands (zStreamInk's \`mid\`).
bool zStreamCopy(inout vec3 acc, inout vec3 dom, float e2, float eb, float b2, vec4 nz) {
  float at = b2 > 1e-16 ? -eb / b2 : 0.0, t = clamp(at, 0.0, 1.0), u = clamp(at, 1.0, 2.0);
  float level = exp(-min(40.0, max(0.0, e2 + t * (2.0 * eb + t * b2)) * nz.x));
  acc.x += level;
  if (nz.z > 0.0) acc.y += exp(-min(40.0, e2 * nz.x));
  acc.z += exp(-min(40.0, max(0.0, e2 + u * (2.0 * eb + u * b2)) * nz.x));
  if (level <= dom.x) return false;
  dom = vec3(level, e2, eb);
  return true;
}
// A stream's nozzle in a window whose texel is \`cell\` wide, for a spot of radius r, where the fluid went \`b2\`
// (squared) in the \`gap\` seconds since ink was last laid. cut: how much of the way back is followed, \`late\` times
// as far as after a sixtieth of a second (streamInkLate).
// The nozzle's line for fluid that passed it at \`pace\`, in spot radii a sixtieth of a second: its level, and half
// the width of its side as a level, in a window whose texel is \`cell\` wide.
void zStreamLine(inout vec4 nz, float cell, float pace) {
  float paced = clamp(pace, ${STREAM_INK.pace[0].toFixed(3)}, ${STREAM_INK.pace[1].toFixed(3)});
  nz.y = ${STREAM_INK.rise.toFixed(3)} * paced / (paced + ${STREAM_INK.half.toFixed(3)});
  // (a nozzle by itself has its side sqrt(ln(1 / level)) spot radii out; two that meet have it ln 2 further, squared)
  nz.w = nz.y * clamp(${(2 * STREAM_INK.rim).toFixed(3)} * sqrt(log(1.0 / nz.y)) * cell * sqrt(nz.x), 0.05, 0.9);
}
// How far a nozzle of radius r is from having a side to keep, in a window whose coarsest texel is \`wide\` across: 0
// where the texels are many to its radius, 1 where they are few (STREAM_INK.fine), and there it lays the window's own
// soft spot, whole, as fluid at rest takes it. By the coarsest texel, so that one window lays a jet's copies by one law.
float zStreamCoarse(float r, float wide) {
  return 1.0 - smoothstep(${STREAM_INK.fine[0].toFixed(3)}, ${STREAM_INK.fine[1].toFixed(3)}, r / max(wide, 1e-24));
}
void zStreamNozzle(float r, float cell, float coarse, float b2, float gap, float late, out vec4 nz, out float cut) {
  float inv = 1.0 / max(r * r, 1e-24);
  float pace = sqrt(b2 * inv) / max(60.0 * gap, 1e-3);
  nz = vec4(inv, 0.0, max(coarse, 1.0 - smoothstep(${STREAM_INK.still[0].toFixed(3)}, ${STREAM_INK.still[1].toFixed(3)}, pace)), 0.0);
  // (the line by the texel's own pace, for how far its way back is followed; zStreamInk asks the pace again where
  // the fluid passes the nozzle)
  zStreamLine(nz, cell, pace);
  cut = min(1.0, max(0.0, ${STREAM_INK.reach.toFixed(3)} * late - sqrt(log(1.0 / nz.y) + 0.6931472)) * r * inversesqrt(max(b2, 1e-24)));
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
// whole; flow: the flow that carried the dye; mid, uv, backUv: in that flow's square, where the copy that gives most
// of the level stands, where the texel does, and the whole way back; coarse: how far the nozzle is from having a
// side to keep in this window (zStreamCoarse); mask: what a window's own edge leaves of it; was: the ink's change of
// colour since the step before (packInkWas).
vec4 zStreamInk(vec4 cur, inout vec2 rank, vec3 acc, vec3 dom, float b2, float cut, vec4 nz, float cell, float coarse, sampler2D flow, vec2 mid, vec2 uv, vec2 backUv, float mask, vec3 rgb, float was) {
  // The line, by the pace of the flow where this fluid passes the nozzle: where the line of its way comes nearest to
  // the middle of the copy that gives most of the level (behind it, or ahead where it has yet to pass), and no
  // further from that middle than \`far\` radii. Every piece of fluid that goes one way past the nozzle is then held
  // to one line, in whichever step it passes and wherever a step finds it; and the fluid that passes further out than
  // \`far\` is held to the line of the fluid at \`far\` on its side, so the nozzle has one outline there however slow
  // the fluid beyond is. What each other way of asking left in the picture is listed at STREAM_INK.
  if (acc.x > 0.003) {
    float at = b2 > 1e-16 ? -dom.z / b2 : 0.0;
    float off = sqrt(max(0.0, dom.y - at * at * b2));
    vec2 place = clamp(mix(mid, uv + at * cut * backUv, min(1.0, ${STREAM_INK.far.toFixed(3)} * inversesqrt(nz.x) / max(off, 1e-9))), vec2(0.0), vec2(1.0));
    float pace = length(zInkFlow(flow, place)) * sqrt(nz.x) / 60.0;
    // (fluid at rest takes the window's soft spot only where the fluid that passes the nozzle is at rest too: slow
    // fluid beside a stream takes no half ink)
    nz.z = max(coarse, nz.z * (1.0 - smoothstep(${STREAM_INK.still[0].toFixed(3)}, ${STREAM_INK.still[1].toFixed(3)}, pace)));
    zStreamLine(nz, cell, pace);
  }
  float brink = nz.y, depth = acc.x / brink;
  float cover = smoothstep(brink - nz.w, brink + nz.w, acc.x);
  float soft = max(1e-4, min(0.9, 2.0 * nz.w / brink) * max(depth, rank.x));
  float ribbon = cover * (1.0 - rank.y * (1.0 - smoothstep(rank.x - soft, rank.x + soft, depth)));
  // Once. The nozzle is wider than a step is long, so the same fluid is under it for several steps, and a side laid
  // again at each of them hardens until it shows the texels. What the last step laid on this fluid is there already
  // (unless an ink before this one has the texel now): a side takes only what is wanting of its cover, and the sum
  // over the steps is the cover itself, wherever in a step the fluid passed. The middle is laid again whole, in the
  // ink's colour of now.
  float had = (1.0 - rank.y) * smoothstep(brink - nz.w, brink + nz.w, acc.z);
  float fresh = max(ribbon * smoothstep(${STREAM_INK.whole.toFixed(2)}, 1.0, had), clamp((ribbon - had) / max(1.0 - had, 1e-3), 0.0, 1.0));
  rank = vec2(max(rank.x, depth), 1.0 - (1.0 - rank.y) * (1.0 - cover));
  // (fluid at rest, and a nozzle too small in this window to have a side, take the window's own soft spot at the
  // window's own rate: one spot a lay, however long the dye was carried between two)
  float spot = min(1.2, acc.y);
  float alpha = clamp(mask * mix(fresh, 1.0 - exp(-spot * zSoftRate(spot)), nz.z), 0.0, 1.0);
  // (when the fluid left: by the copy that gives most of the level, the nozzle's side is a circle round that copy)
  float out2 = log(max(acc.x, 1e-9) / (brink * max(dom.x, 1e-9))) / nz.x;
  float left = b2 > 1e-16 ? clamp((-dom.z - sqrt(max(0.0, dom.z * dom.z - b2 * (dom.y - out2)))) / b2, 0.0, 1.0) : 0.0;
  vec3 ink = clamp(rgb + (1.0 - nz.z) * cut * left * zInkWas(was), 0.0, 1.0);
  return vec4(clamp(ink * alpha + cur.rgb * (1.0 - alpha), 0.0, 1.0), clamp(alpha + cur.a * (1.0 - alpha), 0.0, 1.0));
}
`;

/** What a window's ink asks of the step besides its spots: the flow that last carried its dye, and for how long. */
export const STREAM_INK_UNIFORMS = 'uniform sampler2D uInkFlow;\nuniform float uInkGap;\nuniform float uInkLate;\n';
