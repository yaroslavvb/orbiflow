// open-flat.js — the copies that an open tile of the plane makes of itself, and the way of the eye over them. Pure: no DOM, no GL.
//
// One law for every flat surface: those that open by open-unfold.js, the donut (torus-unfold.js), and the strip between two mirrors (mirror-cylinder.js), which had a plan and a way of its own
// until Thu 24 Dec 2026: over its mirrors two copies came at a stroke, in a twentieth of a second each.
//
//   flatCopies({ size, copiesTo })       in steps (in-steps.js) -> what `openCopies` tells (open-copies.js), by `tile`, the share of the way from the tile to the Pattern. copiesTo(far): them, out to that distance
//   slidAway(copies, view, corners)      and those that the pane has where a hand has slid the plane: view, where the tile lies in it now; corners: the pane's own, as places of the tile's plane
//   flatCamera(size, near, turn, thin)   -> (tile, end) => the picture of the tile's own plane then
//   setOff(tile, seconds, more)          how much of the way to where the page has the picture is made then, in any of the geometries
//   secondsOf(takes, share, size)        so many seconds the pattern takes, whose copies want `takes` for themselves in that share of its way; size: how large the tile is drawn before them

import { ALL_OUT } from './vendor/folding/journey.js';
import { smooth as ease, smoother } from './vendor/zipper/geo/vec.js';
import { PLANES, apply } from './three-planes.js';

/** They come so many half heights of the picture out, when the tile has come to its smallest. */
const FAR_FLAT = 3.6;
/** On the plane the tile is drawn SPREAD as large at the least while its copies come, all of which have landed when so much of the way is made. */
const SPREAD = 0.38, LANDED = ALL_OUT;
/** So many seconds the pattern takes at the least, and one more for every time that the picture is drawn back by a factor of e while the copies come. */
export const COPIES_S = 3;
/** And so many that its copies are not hurried, which take those seconds of their own (open-copies.js), in that share of the way. */
export const secondsOf = (takes, share, size = 1) => Math.max(takes / share, COPIES_S + Math.min(1.6, Math.max(0, Math.log(size))));
/** The picture sets off for where the page has it while the last of the copies still come: when so much of the way is made. */
export const SETS_OFF = 0.6;

/** The copies of a tile of the plane that is drawn `size` large: out to where the picture ends when it is drawn smallest, and all at rest when so much of the way is made. */
export function* flatCopies({ size, copiesTo }) {
  const c = yield* copiesTo(FAR_FLAT / (SPREAD * size));
  return { count: c.count, capped: c.capped, steps: c.steps, depth: c.depth, at: (i, tile) => c.at(i, tile / LANDED), landed: (tile) => c.landed(tile / LANDED), roundTo: c.roundTo, seconds: secondsOf(c.takes, LANDED) };
}
export const slidAway = (copies, view, corners = []) => copies.roundTo([apply(PLANES[0].inv(view), [0, 0, 1]), ...corners]);
/**
 * The eye's way over them, to the Pattern's own view: `near`, where the tile lies in that, and `turn`, how it is turned there. (end: how large the picture is drawn at the end. It draws back for the copies, or
 * comes nearer after them, and never the one and then the other)
 * thin: a strip and a rosette have an axis or a point that all their copies lie about, and do not fill the picture. There the eye is where the Pattern has it, and as far off, as the last of them lands:
 * with it on the tile till then, half of them came to lie below the picture's edge.
 */
export const flatCamera = (size, near, turn, thin = false) => (tile, end = 1) => {
  if (tile >= 1) return near;
  // (nearer: by the same law as the picture's own size goes to the Pattern's, printFrame)
  const rest = thin ? end : end < size ? Math.max(end, size * SPREAD) : size, u = smoother(tile / LANDED), nearer = ease((tile - LANDED) / (1 - LANDED)), s = size * (rest / size) ** u * rest ** -nearer, co = s * Math.cos(turn), si = s * Math.sin(turn);
  // (and the place that it goes to is one of the Pattern's own size)
  const v = (thin ? u : setOff(tile)) * end ** (1 - nearer);
  return [co, -si, v * near[2], si, co, v * near[5], 0, 0, 1];
};
/** How much of that way is made: evenly by the clock, which gives what is left once the copies are all out those seconds more. */
export function setOff(tile, seconds = COPIES_S, more = 0) {
  const out = (ALL_OUT - SETS_OFF) * seconds, rest = (1 - ALL_OUT) * seconds + more, past = tile < ALL_OUT ? (tile - SETS_OFF) * seconds : out + (rest * (tile - ALL_OUT)) / (1 - ALL_OUT);
  return ease(past / (out + rest));
}
