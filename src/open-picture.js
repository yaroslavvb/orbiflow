// open-picture.js — the picture that a surface wears as it opens, where an assignment gives its copies colours or times of their own (tc-store.js). Pure: no DOM, no GL.
//
// Where all the copies are alike each is read off one sharp picture of the tile alone (torus-print.js, ownCell). Here each is read where it lies in the pattern. Until Thu 24 Dec 2026 that
// was in the picture of the whole disc or globe, from the moment that the tile lay flat: the tile of 532 is a sixtieth of the globe, and four of the screen's pixels had one of the picture.
// Now the picture is of what there is to see by then: so much of the pattern as the copies on their way will land on. It takes in more as the eye goes back.
//
//   roundPicture(shape, tile)   shape: as it opens (open-unfold.js), in the disc or on the globe; tile: how much of the copies' way is made
//        -> { chart, zoom, from, cell }, as the stage is laid for it (torus-print.js, layOut). from: the view that it is seen from; cell.seen: how the tile's own places are seen there

import { LANDS } from './printed-unfold.js';
import { I3, mul } from './three-planes.js';

/** What is asked for now is worn in the next picture or the one after it, so it has room for the copies that set off by then: a share of their way. */
const SOON = 0.04;
/** What is asked for fills so much of the picture's radius. */
const FILL = 0.96;
const lensOf = (reaches) => Math.max(1, Math.min(60, FILL / reaches));

export function roundPicture(shape, tile) {
  const { kappa, wide, from, copies } = shape, ball = kappa < 0, far = tile > 0 ? copies.far(Math.min(1, tile / LANDS[kappa] + SOON)) : 2 * (ball ? Math.atan(wide) : Math.atanh(wide));
  if (!ball) { const lens = lensOf(Math.tanh(far / 2)); return { chart: 'disc', zoom: lens, from, cell: { disc: true, seen: I3, lens } }; }
  // The globe is in the equal-area picture, which has its back too: a copy on its way there shows its ink in front. The picture's middle is what is in the middle now. Round the point
  // behind it the picture is torn, and its painters leave out what reaches over that: with the tile's own middle there, half a scroll was gone from the second copy of x.
  const seen = shape.camera(tile), aside = Math.acos(Math.max(-1, Math.min(1, seen[8]))), lens = lensOf(Math.sin(Math.min(Math.PI, far + aside) / 2));
  return { chart: 'lambert', zoom: lens, from: mul(seen, from), cell: { disc: true, ball: true, even: true, seen, lens } };
}
