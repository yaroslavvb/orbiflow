// slider-hold.js — what a slider leaves where it is: what stands in the middle of the picture.
//
// His rule of Mon 30 Nov 2026 (DESIGN_PRINCIPLES.md, "The middle of the view holds still under a slider"): "improve the centering so that maybe the thing in the center moves the least". A Twist moves the tiles and leaves each
// its shape: the tile in the middle stays as it lies (tree.js, setTwist). A Length gives a tile another shape, and not all of it can stay. Each of its sides would hold the picture in a way of its own: the place of that side
// which is nearest to the middle stays, at the same share of its length, and the side goes on through it as it did. The picture goes by the mean of these ways, each with a weight by how near to the middle its place stands. So
// a cone point, a mirror or a cut's line that runs through the middle stays there to the last digit, and what lies round the middle moves out from it or in to it on all sides alike.
//
// The weights and the shares are chosen once, for every slider, and stand until something else than a slider moves the picture (model.js, holdStill). So where the surface lies goes by its Lengths and its Twists alone, and not by
// the way that they were come to: a slider that is taken back, at one go or after others were moved, brings back the very picture.
//
// (A flat surface is stretched evenly by its sliders, and the place in the middle itself stays: flat.js, reshapeFlat.)

import { I3, ORIGIN, apply, dist, frameAt, inv, matDiff, mcross, mul, mulAll, neg, tidy, toOrigin, tx } from './hyp.js';
import { beyondSides } from './tile-locate.js';

/** So near a place of a side counts as in the middle, the square of the distance. */
const THERE = 1e-9;

/** The sides of a hexagon (pants.js), but for the chord that ends one with a cusp: the frame at its beginning, along it; its length; and whether it runs on to a cusp from there, and at its end. */
function sidesOf({ verts, sides }) {
  const n = sides.length, isChord = (k) => sides[(k + n) % n].chord !== undefined;
  return sides.flatMap((s, k) => (isChord(k) ? [] : [{ F: frameAt(verts[k], mcross(neg(s.n), verts[k])), len: dist(verts[k], verts[(k + 1) % n]), fromCusp: isChord(k - 1), toCusp: isChord(k + 1) }]));
}
/** The frame on a side at a share of its length from its beginning; a place beyond its two ends, on the way to a cusp, is told by how far beyond (-0.4: so far before it, 1.4: so far after it). */
const frameOn = ({ F, len }, share) => mul(F, tx(share < 0 ? share : share > 1 ? len + share - 1 : share * len));
/** The place of a side that is nearest to the point p, as such a share. */
function nearestOn({ F, len, fromCusp, toCusp }, p) {
  const q = apply(inv(F), p), x = Math.asinh(q[0] / Math.hypot(1, q[1]));
  if (x < 0) return fromCusp ? x : 0;
  return x > len ? (toCusp ? 1 + x - len : 1) : len > 0 ? x / len : 0;
}

/**
 * How the tile of the hexagon H that stands at `view` in the picture, or its image in one of its seams where the place `at` lies in that, holds the picture there: { image, the seam's number or null; beyond, how far `at` lies
 * outside of it all the same (the sinh); T, the motion that brings `at` to the origin; sides, of each its share, its weight, and A, its frame in the picture with `at` in the middle }.
 */
export function holdOf(H, view, at = ORIGIN) {
  let image = null, M = view, beyond = beyondSides(H, view, at);
  for (let k = 0; k < 3; k++) {
    const N = mul(view, H.refl[k]), far = beyondSides(H, N, at);
    if (far < beyond - THERE) { image = k; M = N; beyond = far; }
  }
  const T = toOrigin(at), p = apply(inv(M), at), TM = mul(T, M);
  const sides = sidesOf(H).map((side) => { const share = nearestOn(side, p), F = frameOn(side, share), off = dist(p, [F[2], F[5], F[8]]); return { share, weight: 1 / (THERE + off * off), A: mul(TM, F) }; });
  return { image, beyond, T, sides };
}
/** Where the tile that the picture is told from stands, now that its hexagon is H. */
export function heldView({ image, T, sides }, H) {
  const now = sidesOf(H), sum = new Array(9).fill(0);
  sides.forEach(({ share, weight, A }, k) => mul(A, inv(frameOn(now[k], share))).forEach((v, i) => { sum[i] += weight * v; }));
  // (made one motion again about the middle, for the origin of a long tile's own frame lies far off: tree.js, neatTile)
  const M = mul(inv(T), inv(tidy(inv(sum))));
  return image === null ? M : mul(M, H.refl[image]);
}
/** The page itself has turned the picture by S about the place that is held (page-charts.js, holdBand): the hold goes round with it. */
export function turnHold(hold, S) {
  const R = mul(mul(hold.T, S), inv(hold.T));
  for (const side of hold.sides) side.A = mul(R, side.A);
  hold.view = mul(S, hold.view);
}

// The hold goes on to say how a shape of a moment ago lies in the picture, for the ink that is still of that (fluid-domain-frame.js), when a hand has moved the picture since, or the page itself has on the band, and when it is told from
// another tile, as it is once the slider is let go of. For that it goes along with the view, whoever moves it: `now` is the view that it knows of, and one that somebody has put there by other means is none of its. One that has gone
// along is an object of its own: who tries a way on the surface itself and takes it back puts st._held back with st.view (play-cusp.js, restoreGeoPose). (Play rests while the scissors are on, and the sliders are there under them alone)

/** The picture goes on to `view`, told from the same tile, and what a slider holds goes along. */
export function goTo(st, view) {
  const held = st._held;
  if (held?.now === st.view) st._held = { ...held, now: view };
  st.view = view;
}
/** The hold as the same picture is told from another tile, and has the view `now`. step: by which motion of the tile's own frame, all in all; stood: what "Time + Color" had the picture stand on before the first of them. */
export function toldFrom(held, now, stood) {
  const step = mul(inv(held.now), now);
  return { ...held, now, ...(held.step ? { step: mul(held.step, step) } : { step, stood }) };
}
/** How the picture has gone since a slider last moved it; null: it has not. */
export const goneSince = ({ view, step, now }) => (now === view ? null : mulAll(now, ...(step ? [inv(step)] : []), inv(view)));
/** Has something else than a slider moved the picture since, or put the view there by other means than the hold knows of? (To what the numbers of a view high up in a cusp leave of it: a way of a fifth of a px is none) */
export const hasGone = (held, view) => held.now !== view || !(matDiff(goneSince(held) ?? I3, I3) < 1e-3);
