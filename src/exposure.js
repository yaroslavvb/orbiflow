// exposure.js: how long a moving frame is exposed. One rule for every shutter of the page. Its second part, the
// soft end, is in the flat pane (chain-gl-geom.js, resolveBlurPlan), the globe's two passes and the one pass of
// the flat sphere charts (sphere-gl.js), the Clocks' own shutter on the sphere (clocks-shutter-gl.js), since
// Sun 13 Dec 2026 the fluid's in every chart (fluid-display-exposure.js, fluid-sphere-gl.js), since Sun 27 Dec 2026
// what is shown in space: the Surface's (gl3.js, longOpen), and that of Zip it up and of Unfold's sheet of paper
// (vendor/zipper/render3d-exposure.js); and since Thu 31 Dec 2026 the Waves' and the Ripples', the last (pixel-shutter.js).
//
// A frame shows the way the picture came since the frame before: behind the picture and never ahead of it, along
// the path it really took, at evenly spaced moments, averaged as light (DESIGN_PRINCIPLES.md, principle 3). That
// is a box one step long. One step is the shortest exposure that puts a zero on every copy a resting eye would
// hold of a picture that jumps a step a frame; a shorter one leaves the copies, a longer one only softens.
//
// What a box leaves beside those zeros is its two hard ends. A border that crosses a place becomes an even ramp
// one step long that starts and stops at once, and of a wave of the picture that turns phi times a frame the box
// keeps |sin(pi phi) / (pi phi)|: none of the waves that would stand exactly, a fifth of the one between the
// first two of them, an eighth of the next. The screen shows those waves standing, crawling or pulsing, and an
// eye that rests on the screen sees them: his note of Sat 12 Dec 2026, of the Voronoi on a globe at Play x16, on
// the iPad and the laptop, "I'm seeing ghosting there". So above a step the box gets a soft end. It is averaged
// once more over a fraction of the step, behind it, which makes a trapezoid (1 + softEnd) steps long, a tent of
// two steps at 1, and keeps the product of the two averages of every wave: a twentieth where the box kept a
// fifth. The soft end assumes the picture came the same way before the step, so it is never longer than the step
// before really was. (The Jets' and the Fluid's over the hyperbolic plane, and the Waves' and the Ripples' in every chart,
// follow that step as it came: fluid-display-hyp-shut.js, previousFlowTravel; pixel-shutter.js, softTail.)
//
// The numbers, in that view's own frames (tools/perf/motion-naturalness.mjs, its ghost reading: the weights of
// ghost-model.js on every wave too fast for the frame rate, for an eye at rest; Chromium at the iPad's size, the
// evening of that note), at Play x4, x8 and x16, 12, 24 and 43 CSS px a frame where they were read: no exposure
// 38, 79 and 133 jnd; the even step 4.0, 7.6 and 12.3, which is what the page's frames read (4.0, 7.6, 12.6); a
// step and a half 2.8, 4.8 and 7.7; a tent of two 0.7, 1.5 and 2.2. He saw ghosts at x16 on both screens. (The
// last two were read from an even frame smeared straight along a window's flow. That holds at x4 and x8. At x16
// the globe's flow bends within a step, and a tent along the path the picture really takes reads 4.2 to 4.6 in
// the centre window against an even step's 13.3: of that, 3 to 4.5 is lines sliding along themselves, which the
// count takes for ghosts under any shutter. The tool's head has both.)
//
// Where the soft end begins is set by the eye that follows, not the one that rests. A following eye sees each
// frame held still while it moves on, which smears the frame over one step whatever the exposure; a tent on top
// of that is a fifth wider a smear than a box (0.50 against 0.41 of a step, as rms widths), and such an eye has no
// ghosts to lose. An eye takes about a third of a second to get onto a moving point, and Play at xN crosses the
// picture's shorter side in the same time on every screen: 1.2 s at x4, 0.6 s at x8, 0.3 s at x16. So at x4 an
// eye can follow three quarters of the time, at x8 half, at x16 never. The soft end begins at the step of x4 and
// is whole from that of x8, and both sizes go by the picture's shorter side, so Play at one rate is exposed alike
// on every screen. (Until that note the sizes were 24 and 72 px on any screen, set that morning by a measure
// that took the rms difference in L* from the motion itself: it weighs contrast lost to the blur like a pattern
// that should not be there, and so could not tell the hard ends from the soft ones.)
//
// A tent of two still leaves between a fifth and a sixth of what the box leaves. The box averaged twice more, three
// steps long, would leave about a fifth of that, and has not been tried (QUEUE.md). Both sizes are his to change
// (DESIGN_PRINCIPLES.md, "His to decide"), and the address shows the other choices on his own screens: `msoft=0`
// is a whole soft end at every speed, `msoft=<from>,<full>` any two sizes (softSizes below).

/** The picture's shorter side the two sizes below are for, in CSS px (the iPad's pane). */
export const SOFT_SPAN_PX = 864;
/** The step, in CSS px a frame on a picture of that size, up to which the exposure is the plain box (Play x4: 12.2). */
export const SOFT_FROM_PX = 12;
/** The step from which the soft end is a whole step long, the exposure a tent of two (Play x8: 24.4). */
export const SOFT_FULL_PX = 24;
// The two sizes go by the picture's size, between these parts of them. Under the first (a picture of 346 px) a
// step is too short for an even exposure to leave much; over the second (1080 px) the picture goes faster across
// the eye at Play x4 than an eye follows well, whatever time it takes to cross.
const SOFT_SCALE_MIN = 0.4, SOFT_SCALE_MAX = 1.25;

// The two sizes in use. They are the two above unless the address moved them, which is how the other choices are
// looked at on a screen: `msoft=<from>,<full>` (in the query or the hash; CSS px a frame on a picture of
// SOFT_SPAN_PX), `msoft=0` for a whole soft end on every moving frame, whatever its speed. Owner: this module.
// Default: the two sizes above. What may change it: the address the page was opened with, read once at its start
// (page.js), and nothing after that. (`mblur=1` is the plain box at every speed, `mblur=0` no exposure at all.)
let softFrom = SOFT_FROM_PX, softFull = SOFT_FULL_PX;

/** The two sizes an address asks for, or null when it names none: `msoft=6,12`, `msoft=0` (the same as `0,0`). */
export function parseSoftSizes(search = '', hash = '') {
  let found = null;
  for (const raw of [search, hash]) {
    if (!raw) continue;
    let q;
    try { q = new URLSearchParams(String(raw).replace(/^[?#]/, '')); } catch { continue; }
    const v = q.get('msoft');
    if (v === null || v === '') continue;
    const parts = v.split(',').map(Number);
    if (!parts.every((x) => Number.isFinite(x) && x >= 0) || parts.length > 2) continue;
    const from = Math.min(200, parts[0]);
    found = { from, full: Math.max(from, Math.min(400, parts.length > 1 ? parts[1] : 2 * from)) };
  }
  return found;
}

/** Set the two sizes (the page, from its address), or put the rule's own back with no argument. */
export function setSoftSizes(sizes = null) {
  const ok = sizes && Number.isFinite(sizes.from) && Number.isFinite(sizes.full) && sizes.from >= 0 && sizes.full >= sizes.from;
  softFrom = ok ? sizes.from : SOFT_FROM_PX;
  softFull = ok ? sizes.full : SOFT_FULL_PX;
  return { from: softFrom, full: softFull };
}

/** The two sizes for a picture whose shorter side is `spanPx` CSS px: { from, full }. */
export function softSizes(spanPx = SOFT_SPAN_PX) {
  const k = Number.isFinite(spanPx) && spanPx > 0 ? Math.min(SOFT_SCALE_MAX, Math.max(SOFT_SCALE_MIN, spanPx / SOFT_SPAN_PX)) : 1;
  return { from: softFrom * k, full: softFull * k };
}

/**
 * The soft end of the exposure of a frame, as a fraction of its step, 0 to 1.
 *   stepPx       the step of this frame, CSS px, at the place the shutter measures its travel
 *   shutter      the motion setting, in frames (2: as long as the rule asks; 1: the plain box; under 1: none)
 *   prevStepPx   the step of the frame before, when the shutter knows it: the soft end reaches no further back
 *                than the picture really came (after rest there is none)
 *   spanPx       the picture's shorter side, CSS px: the two sizes go by it (softSizes)
 */
export function softEnd(stepPx, shutter = 2, prevStepPx = Infinity, spanPx = SOFT_SPAN_PX) {
  const { from, full } = softSizes(spanPx);
  if (!(stepPx > from) || !(shutter > 1) || !(prevStepPx > 0)) return 0;
  // (two sizes set alike: whole from that step on)
  const byStep = full > from ? (stepPx - from) / (full - from) : 1;
  return Math.max(0, Math.min(1, shutter - 1, byStep, prevStepPx / stepPx));
}

/** The whole length of the exposure, in steps: 1 for the box, up to 2. */
export const exposureSteps = (stepPx, shutter = 2, prevStepPx = Infinity, spanPx = SOFT_SPAN_PX) => 1 + softEnd(stepPx, shutter, prevStepPx, spanPx);

/**
 * The light of the whole exposure that falls between this frame's pose and `x` steps back, 0 to 1, for a soft end of
 * `soft` steps: it rises over the soft end from this pose, holds to the pose a step ago, and falls over as much again
 * beyond it (a tent of two steps at soft = 1).
 */
export function exposureShare(x, soft = 0) {
  const e = soft > 0 ? Math.min(1, soft) : 0;
  if (!(x > 0)) return 0;
  if (x >= 1 + e) return 1;
  if (x < e) return x * x / (2 * e);
  if (x <= 1) return x - 0.5 * e;
  const r = 1 + e - x;
  return 1 - r * r / (2 * e);
}

/**
 * What each of `n` moments weighs that stand at the middles of n equal parts of the whole exposure, 1 + soft steps
 * long: the shape's own share of its part, so the parts are a staircase under it. They add up to `sum`. `out` (an
 * array of at least n) is written over and given back.
 *
 * For a shutter that fills the parts with an earlier pass, so that only the last one, with few moments, needs weights.
 * An even `n` keeps the exposure's own zeros at a whole soft end: the parts of one step are then a whole number, and
 * every copy a step apart goes out, as under the even step. (By ghost-model.js, a step of 70 CSS px on a phone, in
 * jnd: an even step 14.6, the tent itself 2.5; of the tent in 4, 5, 6, 7 and 8 parts: 3.3, 6.6, 2.2, 3.9 and 2.2.)
 */
export function exposureWeights(n, soft = 0, sum = 1, out = new Float32Array(n)) {
  const part = (1 + (soft > 0 ? Math.min(1, soft) : 0)) / n;
  let done = 0;
  for (let j = 0; j < n; j++) {
    const upTo = j + 1 < n ? exposureShare((j + 1) * part, soft) : 1;
    out[j] = sum * (upTo - done);
    done = upTo;
  }
  return out;
}

// The fastest visible point cannot be farther from a zoom pivot than
// the far side of the disc or the farthest viewport corner. The offset
// is the current centre minus that pivot, in CSS pixels, Y down.
export function radialTravelPx(delta, radius, cx, cy, W, H, offsetX = 0, offsetY = 0) {
  const x = cx - offsetX, y = cy - offsetY;
  const corner = Math.hypot(Math.max(x, W - x), Math.max(y, H - y));
  return Math.abs(delta) * Math.min(radius + Math.hypot(offsetX, offsetY), corner);
}

/**
 * The whole picture goes along with a hand (place-hand.js), and its surface lies still in it. Every shutter has a zoom about a point already,
 * and to a shutter this is one: by a hair, about a place so far off that all of the picture goes the same way. By this hair, in logarithm, what
 * stands 400 px from the middle goes a fifth of a pixel beside that way.
 */
export const SLIDE_AS_ZOOM = 5e-4;
/**
 * What a step of the camera is to a shutter that knows a zoom: its own zoom, in logarithm; or that hair, where it zoomed by less and the chart's middle went (dx, dy) px, farther than that zoom takes it. (Or, of a chart that is told from a place of the pane, that place: wentAt.) `reach`: no place that a
 * zoom goes about is farther from there, px. (A zoom that dies away is itself to the last. The middle goes with it, and far in by a px a picture where nothing in the window goes by a tenth of one: told by the hair, all that
 * stood 5,900 px from the middle was smeared by three px, for a quarter of a second.)
 */
export const zoomOrSlide = (zoomLog, dx, dy, reach) => (Math.abs(zoomLog) < SLIDE_AS_ZOOM && Math.hypot(dx, dy) > Math.abs(zoomLog) * reach + 1e-6 ? SLIDE_AS_ZOOM : zoomLog);

/** How far the picture went, px, in the place that stands (mx, my) px from the chart's middle, where the chart grew by `grew`, in logarithm, and that middle went (dx, dy). */
export const wentAt = (grew, dx, dy, mx, my) => { const by = -Math.expm1(-grew); return [dx + mx * by, dy + my * by]; };
/**
 * And a place for that: from the chart's middle (cx, cy) to where the pane is nearest to it, px, which is no way at all while it is in the pane. A chart that is zoomed into has its middle far outside: on Riemann's sphere a million times in it is
 * 500 million px away, where the last hairs of any zoom are thousands of px and that of a hand's slide is 250,000, and the pictures of both were blurred so.
 */
export const intoPane = (cx, cy, W, H) => [Math.min(W, Math.max(0, cx)) - cx, Math.min(H, Math.max(0, cy)) - cy];

// A zoom is made about a point, and the soft end follows this step's zoom on behind the step, about this step's
// point. The picture came about the point of the step before. Where the two points stand (dx, dy) CSS px apart, the two
// ways part, at the far end of a whole soft end, by that distance times the part of itself a ray grew or shrank over
// the step, |1 - exp(-logZoom)|: a pinch of 5% a frame whose fingers also slide 2 px a frame parts them by a tenth of
// a pixel; a zoom begun again 100 px away, by 5 px. The soft end is given up where they part by more than moments can
// be told apart (ghost-model.js, GAP_SEEN_PX; test/fluid-soft-end.test.js holds the two numbers equal).
//
// Until Sat 19 Dec 2026 it was given up wherever the point itself had moved a quarter of a pixel, so that a zoom about
// another point would leave no trail from the old one. Two fingers on glass never hold the point between them that
// still, so a pinch had the plain box on every frame, where a wheel's zoom and a pan have the soft end: his note of
// Fri 18 Dec 2026, 08:54, pinching the Jets of *642 on the iPad, "Zoom should also have motion blur". At his rate, 5%
// a frame with the point sliding 1.8 px a frame, the page's own model counted 16 frames of 24 as ghosts (0.53) and
// none (0.19) about a point that stood. Nothing that kept its soft end before loses it: a quarter of a pixel parts
// the two ways by less than this at any zoom a frame can make.
export const PIVOT_PARTS_PX = 1.4;

/** How far the soft end of a zoom of `logZoom` would stand from where the picture came, CSS px, its point moved by (dx, dy). */
export function zoomPivotParts(dx, dy, logZoom) {
  return Math.hypot(dx, dy) * Math.abs(Math.expm1(-logZoom));
}

/** May the soft end of a zoom reach back along this step, its point having moved by (dx, dy) CSS px since the step before? */
export function zoomPivotHolds(dx, dy, logZoom) {
  return !(zoomPivotParts(dx, dy, logZoom) > PIVOT_PARTS_PX);
}

/** Half-width of the Euclidean frieze band |y| <= 1.5 mapped conformally by w = ringMid * exp(z / ringKappa). */
export const RING_BAND_HALF = 1.5;

/**
 * Outer pattern radius of the conformal ring (`chart=ring`) in CSS pixels (~1.802 * ringMid, ~0.973 * Rpx).
 * Measuring rotation travel here rather than at empty viewport corners prevents false soft-end triggering at
 * moderate Play speeds while sizing fast-spin taps for the outer scrolls.
 */
export function ringOuterRadius(ringMid, ringKappa, stripHalf = RING_BAND_HALF, maxRadius = Infinity) {
  const mid = Number.isFinite(ringMid) && ringMid > 0 ? ringMid : 0;
  if (!(mid > 0)) return 0;
  const half = Number.isFinite(stripHalf) && stripHalf >= 0 ? stripHalf : RING_BAND_HALF;
  const outer = Number.isFinite(ringKappa) && ringKappa > 0 ? mid * Math.exp(half / ringKappa) : mid;
  return Number.isFinite(maxRadius) && maxRadius > 0 ? Math.min(maxRadius, outer) : outer;
}

/** Arc travel (CSS px) of the conformal ring's outer frieze band over an angular turn of `angleRad` radians. */
export function ringSpinStepPx(angleRad, ringMid, ringKappa, stripHalf = RING_BAND_HALF, maxRadius = Infinity) {
  const ang = Number.isFinite(angleRad) ? Math.abs(angleRad) : 0;
  if (!(ang > 0)) return 0;
  return ang * ringOuterRadius(ringMid, ringKappa, stripHalf, maxRadius);
}

/** Soft-end fraction [0, 1] for a conformal-ring spin step of `angleRad` radians. */
export function ringSoftEnd(
  angleRad,
  ringMid,
  ringKappa,
  shutter = 2,
  prevStepPx = Infinity,
  stripHalf = RING_BAND_HALF,
  maxRadius = Infinity,
  spanPx = SOFT_SPAN_PX,
) {
  return softEnd(ringSpinStepPx(angleRad, ringMid, ringKappa, stripHalf, maxRadius), shutter, prevStepPx, spanPx);
}

/**
 * Of a slide or a turn that is laid before a zoom, the part that belongs to the moment `u` steps back, where the zoom made the picture larger
 * by e^grown over the step and the slide brought the place under the hand back there: with these parts that place stands still at every
 * moment, and not at the two ends of the step alone. (The slide is the step's at the size of now.)
 */
export const besideZoom = (u, grown) => (Math.abs(grown) > 1e-6 ? -Math.expm1(-grown * u) / Math.expm1(grown) : u);
/** … and of one that is laid after the zoom, as the shutters of the round views take the two, and the geodesic strip's, which goes with them. */
export const afterZoom = (u, grown) => (Math.abs(grown) > 1e-6 ? Math.expm1(grown * u) / Math.expm1(grown) : u);
