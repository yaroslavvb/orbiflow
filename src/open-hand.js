// open-hand.js — what a hand has done with a surface that lies open. Pure: no DOM, no GL.
//
// From the flat tile on the picture is as flat as the Pattern is, and a hand on it is the Pattern's own (page-open-hand.js): a drag slides it. Asked on Thu 24 Dec 2026 whether a drag
// there should slide the picture, as it does at the end, he said: "Slide it". Until then it moved nothing.
//
// The opening has a way of its own for the eye, from the tile in the middle to where he has the Pattern (open-unfold.js, camera). What a hand does comes after that and stays while the way
// goes on: at every place of it the picture is the one that would have been there, moved by the hand's part. The Pattern's own view is moved with it, and as far (page-camera.js), so at the end the two
// are one. As the way goes back the picture comes to where it would have been, before the tile folds up.
//
//   A hand's part is { by, zoom, off, view, root, perm, goes }: the motion that the Pattern has made under it; and how the Pattern stood before it: its zoom, its middle in the pane,
//   its view, told from the tile `root` (and in what colours, on *238c), and where the tile lay in it that is open here. (The tile is told, and not looked for again: on 3333 several copies of it are as near
//   the middle, and another one was the tile after the first pixel of a drag. And a hand that has gone a tile's width has the view told from another one, whose copy another picture may lie on. And of `o` the
//   two sides of the tile, `basis`, which torus-unfold.js reads off the Pattern as that stands)
//
//   moved(hand, M, now)       the part, with the motion M after it. hand: null where there was none;  now: { zoom, off, view, root, perm, goes }, how the Pattern stood as the hand came
//   carried(hand, M)          the Pattern itself has gone by M, and no hand has done it (another chart of the hyperbolic plane was taken): what the hand did stays as it is seen on the tile
//   isNone(hand, now)         has it come to nothing?
//   lessOf(hand, kappa, now)  (s, from) → { by, zoom, off, step }: where the picture and the Pattern stand when a share s of it is taken back; step: the motion that takes them there from where they stood at `from`
//   farOf(hand, kappa)        how far the picture has gone under it, in the plane's own unit;  wayOf(hand, kappa): how long its way back is: so far, and so far round as it was turned, rad
//   between(was, now, kappa)  x → { hand, zoom, off }: how it lay x of a step ago, x 0 as now and 1 as in the picture before (was); null where no hand has moved it since. For the shutter (gl3.js)

import { I3, PLANES, kindOf, mul, partWay } from './three-planes.js';

// (by: the plain product of the motions. Made a true motion again at each step it lost digits far out, 3 in a thousand at eight units, where the product has twelve good ones)
export const moved = (hand, M, now) => ({ ...(hand ?? now), by: mul(M, hand?.by ?? I3) });

export const carried = (hand, M) => ({ ...hand, by: mul(mul(M, hand.by), PLANES[1].inv(M)), goes: mul(M, hand.goes), view: mul(M, hand.view) });

const NEAR = 1e-9;
export const isNone = (hand, now) => !hand || (hand.by.every((v, i) => Math.abs(v - I3[i]) < NEAR) && Math.abs(hand.zoom - now.zoom) < NEAR && hand.off.every((v, i) => Math.abs(v - now.off[i]) < NEAR));

export const farOf = (hand, kappa) => (hand ? (kappa ? PLANES[kappa].dist([0, 0, 1], [hand.by[2], hand.by[5], hand.by[8]]) : Math.hypot(hand.by[2], hand.by[5])) : 0);

/** (On the globe every motion is a turn) */
export const wayOf = (hand, kappa) => { const { kind, angle } = kindOf(PLANES[kappa], hand.by); return (kappa < 0 ? 0 : farOf(hand, kappa)) + (kind === 'turn' ? angle : 0); };

export function lessOf(hand, kappa, now) {
  const plane = PLANES[kappa], way = partWay(plane, hand.by), k = hand.zoom / now.zoom, same = Math.abs(k - 1) < 1e-9;
  // (the place about which it was brought nearer stays where it is on the way back. On the plane the pattern has been slid for that, and in the hyperbolic one its middle has moved in the pane)
  const left = (s) => (kappa || same ? 1 - s : s < 1 ? (k ** (1 - s) - 1) / (k - 1) : 0);
  // (and at its end all is what it was to the last digit: a zoom of 1 less a hair is no zoom along the half-plane's line any more, page-camera.js, zoomPattern)
  return (s, from = 0) => {
    const u = same ? s : (k ** s - 1) / (k - 1);
    return { by: way(left(s)), step: plane.inv(way(left(from) - left(s))), zoom: s < 1 ? now.zoom * k ** s : hand.zoom, off: s < 1 ? now.off.map((v, i) => v + u * (hand.off[i] - v)) : hand.off };
  };
}

export function between(was, now, kappa) {
  // (at the end the Pattern is brought nearer under the edges of its tiles, and that is not this hand's)
  const hand = now.hand ?? was.hand;
  if (!hand) return null;
  const plane = PLANES[kappa], M = mul(now.hand?.by ?? I3, plane.inv(was.hand?.by ?? I3)), k = was.zoom / now.zoom, stood = Math.abs(k - 1) < NEAR && was.off.every((v, i) => Math.abs(v - now.off[i]) < NEAR);
  if (stood && M.every((v, i) => Math.abs(v - I3[i]) < NEAR)) return null;
  const { zoom, off, goes } = hand, way = partWay(plane, plane.inv(M)), back = (x) => (x > 1 ? mul(way(x - 1), way(1)) : way(x));
  // (it was brought nearer about one place, which stood still)
  return (x) => { const by = k ** x, u = Math.abs(k - 1) < 1e-9 ? x : (by - 1) / (k - 1); return { hand: { zoom, off, goes, by: mul(back(x), now.hand?.by ?? I3) }, zoom: now.zoom * by, off: now.off.map((v, i) => v + u * (was.off[i] - v)) }; };
}
