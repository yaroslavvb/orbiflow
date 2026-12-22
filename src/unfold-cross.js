// unfold-cross.js — the red line where an unfolding sheet passes through itself.
//
// His notes of Mon 14 Dec 2026. 10:14:42: "When I have unfoldings, like the X unfolding, the place where the surface
// self-intersects, mark it with an X." 10:14:59: "when I have unfolding where the surface self-intersects, don't mark
// it with an X; mark it with a red line so I can see a red line indicating where the self-intersection is happening."
//
// The class is every unfolding whose sheet passes through itself. unfold-look.js already tells those sheets from the
// rest (sheetIsSolid: they stay a little clear), and the catalogue has five: ×, 2×, 3× (the fold 'projective'), 22×
// ('crosscap') and ×× ('klein'). The other two surfaces with a cross-cap that unfold, ∗× and ∞×, are drawn as bands,
// which do not pass through themselves; and no sheet of a two-sided surface does (what self-cross.js reports on those
// is where a handle is set on the ball and where a seam closes: nothing is looked for there).
//
// Where the line comes from differs with how the sheet meets itself:
//   - a fold that knows its line gives it (scene.axis: the cross-cap's seam, the bottle's curve), and unfold-look.js
//     draws it, in this red since this note (unfoldLines, CROSS_LINE);
//   - a fold that does not, the projective plane's, whose sheet passes through itself in the open along a curve that
//     moves as the rim closes: there the line is found on the sheet as it is drawn, frame by frame (self-cross.js);
//   - on the page's figure, where the first leg begins, the sheet is pinched along each cross-cap's seam: sheets that
//     only touch, which nothing finds on the sheet. There the line is the figure's own seam, the one the page draws
//     as a red capsule (place.pinch: unfold-figure.js, figurePinch). The found line takes it over as the sheet moves, where
//     one is found; where the fold's own line is still to come, the seam pales as the sheet leaves it.
//
// Not here: the Klein bottle's first leg between its two ends. The ball with two cross-caps turns into the bottle
// through shapes that cross themselves along up to eight lines at once; finding them takes 13 to 20 ms a frame in
// Node on the Intel (45,000 to 83,000 pairs of triangles that stand close at the two pinched caps), and they come out
// in pieces. That leg has the seams at its start and the bottle's own curve at its end (QUEUE.md, item 32).

import { createSelfCross, warmSelfCross } from './self-cross.js';
import { sheetIsSolid, PAGE_MIRROR, CROSS_LINE } from './unfold-look.js';
import { smooth } from './vendor/zipper/geo/vec.js';

/**
 * How far the sheet has moved from the figure (leadLook's shape) when the found line takes over from the figure's seam:
 * on ×, 2× and 3× the found line is then the whole seam, its ends within 0.0006 of the shape's size of the seam's; at a
 * quarter of this it is still an eighth short (measured Mon 14 Dec 2026). And by when the seam is gone where nothing
 * takes it over: the sheet's crossing is then up to 0.04 of the size away from it.
 */
export const SEAM_UNTIL = 0.002, SEAM_GONE = 0.03;
/**
 * The first calls of the finder are the slow ones (the engine has not yet made it fast): this many are made while the
 * sheet still lies on the figure, one a frame, by turns on the sheet itself and on a small one that does cross
 * (self-cross.js, warmSelfCross).
 */
const WARM = 8;

/** Is this scene's line looked for on the sheet itself? A sheet that passes through itself whose fold gives no line of its own. */
export const crossIsFound = (scene) => !!scene && !!scene.M && !sheetIsSolid(scene) && !(scene.fold && typeof scene.fold.doubleLine === 'function');

/**
 * The red lines of the scene as it stands (after mapLead or mapUnfold), to lie on top of unfoldLines' own.
 *   place   the sheet's place on the page's figure, or null
 *   lead    the first leg is under way (the sheet is between the figure and the folded surface)
 *   shape   how far it has moved from the figure by then (leadLook's shape); 1 after
 *   at      a number that names the pose, so that one pose is looked through once (NaN: every time)
 *   k, look as unfoldLines takes them
 * -> [{ points, color, width, xray, cross: true, alpha? }]
 */
export function crossLines(scene, { place = null, lead = false, shape = 1, at = NaN, k = 1, look = null } = {}) {
  if (!scene || sheetIsSolid(scene)) return [];
  const found = crossIsFound(scene), pinch = lead && place && place.pinch && place.pinch.length ? place.pinch : null;
  const color = (look && look.mirror) || PAGE_MIRROR, width = CROSS_LINE.width * Math.max(k, 0.85), out = [];
  const push = (points, alpha) => { if (alpha > 0.004) out.push({ points, color, width, xray: CROSS_LINE.xray, cross: true, ...(alpha < 1 ? { alpha } : {}) }); };
  // The figure's seam: whole until the found line takes over; or paling as the sheet leaves it, less what shows of the fold's own line.
  const own = scene.axis && scene.axis.length ? (scene.axisSeen ?? 1) : 0;
  const seam = !pinch ? 0 : found ? (shape < SEAM_UNTIL ? 1 : 0) : (1 - smooth(shape / SEAM_GONE)) * (1 - own);
  if (seam > 0) for (const p of pinch) push(p, seam);
  if (!found) return out;
  const C = scene.cross || (scene.cross = { X: createSelfCross(scene.M.tri, scene.n), at: NaN, place: null, lines: [], warm: 0 });
  if (seam >= 1) {
    if (C.warm < WARM) { if (C.warm & 1) warmSelfCross(); else C.X.at(scene.pos); C.warm++; }
    return out;
  }
  if (!(C.at === at && C.place === place)) { C.lines = C.X.at(scene.pos); C.at = at; C.place = place; C.warm = WARM; }
  for (const p of C.lines) push(p, 1);
  return out;
}
