// open-picture.js — the picture that a surface wears as it opens, where an assignment gives its copies colours or times of their own (tc-store.js). Pure: no DOM, no GL.
//
// Where all the copies are alike each is read off one sharp picture of the tile alone (torus-print.js, ownCell). Here each is read where it lies in the pattern. Until Thu 24 Dec 2026 that
// was in the picture of the whole disc or globe, from the moment that the tile lay flat: the tile of 532 is a sixtieth of the globe, and four of the screen's pixels had one of the picture.
// Now the picture is of what there is to see by then: so much of the pattern as the copies on their way will land on. It takes in more as the eye goes back. On the globe the first few
// copies have it round the middle of them all, and later it has in its middle what the eye has. In the disc it is round the tile, until a hand slides that aside.
//
//   roundPicture(shape, tile, by)   shape: as it opens (open-unfold.js), in the disc or on the globe; tile: how much of the copies' way is made; by: how a hand has turned the globe (open-hand.js)
//        -> { chart, zoom, from, cell }, as the stage is laid for it (torus-print.js, layOut). from: the view that it is seen from; cell.seen: how the tile's own places are seen there
//   inkOf(view, copies)             of copies in the hyperbolic plane that are all alike, where the one lies that is nearest the middle of the picture: each may be read there. view: how the tile's own places are seen in it

import { LANDS } from './printed-unfold.js';
import { I3, PLANES, apply, mul } from './three-planes.js';

/** What is asked for now is worn in the next picture or the one after it, so it has room for the copies that set off by then: a share of their way. */
const SOON = 0.04;
/** What is asked for fills so much of the picture's radius. */
const FILL = 0.96;
const lensOf = (reaches) => Math.max(1, Math.min(60, FILL / reaches));

/** While so few of them are out, the tile with them, the picture on the globe has its middle in the middle of them all; and only where they lie in less than the half of the globe. */
const FEW = 8, HALF = 1.5;
const caps = new WeakMap();
/**
 * The smallest round piece of the globe that has the tile in it and all the copies that have set off by the share `made`: { mid, far }, or null. The first copy lies to one side of the tile, with its
 * far end up to three times as far from the tile's middle as the tile reaches, and the eye is as near yet as it was to the tile alone: round the tile's own middle the picture was half as wide again as
 * it has to be, and as coarse (3∗2, which goes over its shortest edge first, and has that at its far end).
 */
function capOf(copies, made) {
  const n = copies.begun(made), { dist, unit } = PLANES[-1];
  if (n < 2 || n > FEW) return null;
  const kept = caps.get(copies) ?? caps.set(copies, new Map()).get(copies);
  if (!kept.has(n)) {
    const places = Array.from({ length: n }, (_, i) => copies.ring.map((p) => unit(apply(copies.at(i, 1), p)))).flat();
    const farthest = (m) => places.reduce((a, p) => (p[0] * m[0] + p[1] * m[1] + p[2] * m[2] < a[0] * m[0] + a[1] * m[1] + a[2] * m[2] ? p : a));
    // (a step toward the farthest of them, and one more, each shorter than the one before)
    let mid = unit(places.reduce((s, p) => s.map((v, c) => v + p[c]), [0, 0, 0]));
    for (let k = 1; k <= 60; k++) { const p = farthest(mid); mid = unit(mid.map((v, c) => v + (p[c] - v) / (k + 1))); }
    const far = dist(mid, farthest(mid));
    kept.set(n, far < HALF ? { mid, far } : null);
  }
  return kept.get(n);
}

const HERE = Object.freeze({ seen: I3, off: 0 });
/** The picture's middle goes toward the pane's in steps so long, and no farther out than so much of the way to the farthest of the copies; where these fill the disc it is a picture of all of it, wherever its middle is. */
const STEP = 0.5, OUT = 0.5, ALL = 2 * Math.atanh(FILL);
/**
 * Where a hand has slid the open tile in the disc, what he has in the middle of the pane is some copy, and the tile lies by the rim. The picture has its middle on the way there: round the tile's own middle
 * a copy two units off had a picture 2.4 times as coarse, three units off five times, and a scroll there was a blurred dot (3333, 23∞ and o3 under Time + Color, Fri 25 Dec 2026). In steps, or it would be
 * drawn anew for every move.   -> { seen: the motion that takes it there, off: how far that is }
 */
function asideOf({ near, goes, camera }, tile, far) {
  if (near === goes || !(tile > 0)) return HERE;
  const plane = PLANES[1], eye = plane.inv(mul(camera(tile), mul(plane.inv(goes), near))), off = STEP * Math.round(Math.min(Math.acosh(Math.max(1, eye[8])), far < ALL ? OUT * far : Infinity) / STEP);
  if (!off) return HERE;
  const turns = Math.ceil((2 * Math.PI * Math.sinh(off)) / STEP), a = (2 * Math.PI * Math.round((Math.atan2(eye[5], eye[2]) * turns) / (2 * Math.PI))) / turns;
  return { seen: plane.toOrigin([Math.sinh(off) * Math.cos(a), Math.sinh(off) * Math.sin(a), Math.cosh(off)]), off };
}

/**
 * In the picture of the pattern the middle is finest, and by the rim a tile has a few pixels. With no hand the tile itself lies nearest the middle. A hand slides it to the rim, and copies that were read there were a blur, and
 * grey in the Jets (3333 and oo, four units out, while the last copies come: found Fri 25 Dec 2026).
 */
export function inkOf(view, copies) {
  let own = copies.at(0, 1), least = view[8];
  for (let i = 1; i < copies.count; i++) { const M = copies.at(i, 1), high = view[6] * M[2] + view[7] * M[5] + view[8] * M[8]; if (high < least - 1e-6) { least = high; own = M; } }
  return own;
}

export function roundPicture(shape, tile, by = null) {
  const { kappa, wide, from, copies } = shape, ball = kappa < 0, made = Math.min(1, tile / LANDS[kappa] + SOON), far = tile > 0 ? copies.far(made) : 2 * (ball ? Math.atan(wide) : Math.atanh(wide));
  if (!ball) {
    const { seen, off } = asideOf(shape, tile, far), lens = lensOf(Math.tanh((far + off) / 2));
    return { chart: 'disc', zoom: lens, from: off ? mul(seen, from) : from, cell: { disc: true, seen, lens } };
  }
  // The globe is in the equal-area picture, which has its back too: a copy on its way there shows its ink in front. The picture's middle is what is in the middle now. Round the point
  // behind it the picture is torn, and its painters leave out what reaches over that: with the tile's own middle there, half a scroll was gone from the second copy of x.
  const way = shape.camera(tile), eye = by ? mul(by, way) : way, reach = Math.min(Math.PI, far + Math.acos(Math.max(-1, Math.min(1, eye[8])))), cap = tile > 0 ? capOf(copies, made) : null, less = !!cap && cap.far < reach;
  const seen = less ? PLANES[-1].toOrigin(cap.mid) : eye, lens = lensOf(Math.sin((less ? cap.far : reach) / 2));
  return { chart: 'lambert', zoom: lens, from: mul(seen, from), cell: { disc: true, ball: true, even: true, seen, lens } };
}
