// slider-pace.js: how often the fluid's piece of the surface is made anew while a slider changes the surface's shape,
// and how much of the making is done in one turn of the loop's slack.
//
// While a slider moves, the surface has a new shape every frame. The lines, the marks and the pane's prints are drawn
// from it in that frame. The fluid's piece (its lattice or its walls, the Jets' sources, the fold table on the card) is
// made anew in the slack after a frame (fluid-loop-domain.js, runSliderSlackSlice): the piece, the sources and the upload each
// in a turn of its own, and begun no sooner than six frames after the last (SLIDER_SLOW_WAIT). So the ink took a new shape
// about six times a second, where everything around it took one sixty times.
//
// His note of Fri 18 Dec 2026, 10:09, twisting the cut of `o` under the Jets on the laptop: "the jets are moving nice,
// but they're jerky. Find a way to move this motion with less jerkiness". Measured on that view (the page in real time,
// 180 frames of a twist to and fro): the piece followed on 19 of them, once in nine or ten.
//
// What a rebuild costs says how often it can be made. On a flat surface the piece is a lattice. Making it anew takes
// a third to a half of a millisecond on an M4 (the three slices together), and the ink is kept as it lies in the lattice's own
// coordinates: it shears with the twist and is not sampled again. Such a piece is made whole in one turn, and follows
// every frame while a whole rebuild stays under SLIDER_FAST_MS[0]; every second or third frame where a slower machine
// takes longer. A hyperbolic piece takes 1.7 to 2.1 ms on the same machine, and each time its ink is sampled again into
// the new piece, which softens it a little. So there the fluid stays on the piece that the stroke began on, and every picture
// shows it in the shape of now (fluid-loop-slide.js); it goes over to a new piece once the slider rests, or its ink is drawn
// out too far. What cannot be shown so keeps the six frames.

/**
 * Frames the loop lets pass after a rebuild before it begins the next, for a piece that is dear to make or whose ink is
 * sampled anew each time. With the three turns its slices take, such a piece follows once in nine or ten frames.
 */
export const SLIDER_SLOW_WAIT = 6;

/** A whole rebuild that took no longer, in ms, is begun again in the next frame, after one frame, after two. */
export const SLIDER_FAST_MS = Object.freeze([1.5, 3, 5]);

/** The slices of one rebuild share a turn of the slack while the turn has taken less than this, ms. */
export const SLIDER_TURN_MS = 1.5;

/**
 * Frames to let pass after a rebuild before the next is begun, while the slider keeps moving: 0 is a rebuild after
 * every frame. `kind` is the surface's ('E' flat, 'H', 'S'); `costMs` what the last whole rebuild of this surface took,
 * on this machine, or null where none has been timed yet.
 */
export function sliderWait(kind, costMs) {
  if (kind !== 'E' || typeof costMs !== 'number' || !(costMs >= 0)) return SLIDER_SLOW_WAIT;   // (null is not 0)
  for (let i = 0; i < SLIDER_FAST_MS.length; i++) if (costMs <= SLIDER_FAST_MS[i]) return i;
  return SLIDER_SLOW_WAIT;
}

/** May the next slice of a rebuild run in the turn that has already taken `turnMs`? Where it may not, it waits a frame. */
export function sliceSharesTurn(kind, turnMs) {
  return kind === 'E' && typeof turnMs === 'number' && turnMs >= 0 && turnMs < SLIDER_TURN_MS;
}

// ---- a hyperbolic surface, whose fluid stays where it is under the slider (fluid-loop-slide.js)

/** Frames that the slider has stood before the fluid goes over to the piece of its shape: nobody sees it, but it is a sampling more, and a slow hand rests between two steps of the slider for a tenth of a second. */
export const SLIDE_REST = 18;
/** How many times as long the slider may make a line of the ink before the fluid goes over: beyond that its jets would be seen to blow in another shape than the picture's, and a texel of it would be that much coarser. */
export const SLIDE_DRAWN = 1.25;
/** What the shape of now took to be made, ms, for every picture to have a new one, every second, every third. */
export const SLIDE_MS = Object.freeze([4, 8, 12]);
/** Pictures that go by with one shape before the next is made, by what one takes; null where the machine has no room for it, or its card is late (`level` 2, the lowest). */
export function slideWait(costMs, level = 0) {
  const i = level >= 2 ? -1 : SLIDE_MS.findIndex((most) => costMs <= most);
  return i < 0 ? null : i;
}
