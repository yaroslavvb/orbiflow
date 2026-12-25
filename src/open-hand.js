// open-hand.js — what a hand has done with a surface that lies open. Pure: no DOM, no GL.
//
// From the flat tile on the picture is as flat as the Pattern is, and a hand on it is the Pattern's own (page-open-hand.js): a drag slides it. Asked on Thu 24 Dec 2026 whether a drag
// there should slide the picture, as it does at the end, he said: "Slide it". Until then it moved nothing.
//
// The opening has a way of its own for the eye, from the tile in the middle to where he has the Pattern (open-unfold.js, camera). What a hand does comes after that and stays while the way
// goes on: at every place of it the picture is the one that would have been there, moved by the hand's part. The Pattern's own view is moved with it, and as far (page-camera.js), so at the end the two
// are one. As the way goes back the picture comes to where it would have been, before the tile folds up.
//
//   A hand's part is { by, zoom, off, view, root, perm, goes }: the motion that the picture has made under it, in the frame of the picture; and how the Pattern stood before it: its zoom, its middle in the pane,
//   its view, told from the tile `root` (and in what colours, on *238c), and where the tile lay in it that is open here. (The tile is told, and not looked for again: on 3333 several copies of it are as near
//   the middle, and another one was the tile after the first pixel of a drag. And a hand that has gone a tile's width has the view told from another one, whose copy another picture may lie on. And of `o` the
//   two sides of the tile, `basis`, which torus-unfold.js reads off the Pattern as that stands)
//
//   moved(hand, M, now)       the part, with the motion M after it. hand: null where there was none;  now: { zoom, off, view, root, perm, goes }, how the Pattern stood as the hand came
//   carried(hand, M, kappa)   the Pattern itself has gone by M, and no hand has done it: it stood so before the hand, and what that did stays as it is
//   isNone(hand, now)         has it come to nothing?
//   lessOf(hand, kappa, now)  s → { by, zoom, off }: where the picture and the Pattern stand when a share s of it is taken back
//   farOf(hand, kappa)        how far the picture has gone under it, in the plane's own unit
//   between(was, now, kappa)  x → { hand, zoom, off }: how it lay x of a step ago, x 0 as now and 1 as in the picture before (was); null where no hand has moved it since. For the shutter (gl3.js)
//   handToken(part, kappa)    the part in an address (page-address.js, `hand=`): the motion, and the zoom and the middle that the Pattern has now, where the hand has made them others. '' where there is none
//   handOf(text, kappa)       → { by, zoom, off }, as such words have it: zoom and off are null where they say none. null: they are no hand's part

import { I3, PLANES, mul, partWay } from './three-planes.js';
import { fine, quatToMat3, turnToken } from './sphere.js';
import { rot, tx } from './hyp.js';
import { wrapPi } from './gl-math.js';

export const moved = (hand, M, now) => ({ ...(hand ?? now), by: mul(M, hand?.by ?? I3) });

export function carried(hand, M, kappa) {
  const plane = PLANES[kappa], C = mul(mul(plane.inv(hand.by), M), hand.by);
  return { ...hand, goes: mul(C, hand.goes), view: mul(C, hand.view) };
}

const NEAR = 1e-9;
export const isNone = (hand, now) => !hand || (hand.by.every((v, i) => Math.abs(v - I3[i]) < NEAR) && Math.abs(hand.zoom - now.zoom) < NEAR && hand.off.every((v, i) => Math.abs(v - now.off[i]) < NEAR));

export const farOf = (hand, kappa) => (hand ? (kappa ? PLANES[kappa].dist([0, 0, 1], [hand.by[2], hand.by[5], hand.by[8]]) : Math.hypot(hand.by[2], hand.by[5])) : 0);

export function lessOf(hand, kappa, now) {
  const way = partWay(PLANES[kappa], hand.by), k = hand.zoom / now.zoom;
  // (the place about which it was brought nearer stays where it is on the way back)
  return (s) => { const zoom = now.zoom * k ** s, u = Math.abs(k - 1) < 1e-9 ? s : (k ** s - 1) / (k - 1); return { by: way(1 - s), zoom, off: now.off.map((v, i) => v + u * (hand.off[i] - v)) }; };
}

export function between(was, now, kappa) {
  const plane = PLANES[kappa], M = mul(now.hand?.by ?? I3, plane.inv(was.hand?.by ?? I3)), k = was.zoom / now.zoom, stood = Math.abs(k - 1) < NEAR && was.off.every((v, i) => Math.abs(v - now.off[i]) < NEAR);
  // (the same part is no motion, whatever its numbers say: from eleven units away on they gave another than none, the picture at rest was smeared for ever, and its address was never written. And the Pattern
  // may be brought nearer with no hand here)
  const part = now.hand ?? was.hand;
  if (!part || (stood && (was.hand === now.hand || M.every((v, i) => Math.abs(v - I3[i]) < NEAR)))) return null;
  const { zoom, off, goes } = part, way = partWay(plane, plane.inv(M)), back = (x) => (x > 1 ? mul(way(x - 1), way(1)) : way(x));
  // (it was brought nearer about one place, which stood still)
  return (x) => { const by = k ** x, u = Math.abs(k - 1) < 1e-9 ? x : (by - 1) / (k - 1); return { hand: { zoom, off, goes, by: mul(back(x), now.hand?.by ?? I3) }, zoom: now.zoom * by, off: now.off.map((v, i) => v + u * (was.off[i] - v)) }; };
}

// ---- in an address
/** So many places of a number; and of an angle, which stays within half a turn either way: rounded to beyond that it came back as the one on the other side, and was written so the next time. */
const FAR = 1e10, FLAT = 1e7;
const rounded = (v, by) => Math.round(v * by) / by;
const angle = (a, by) => { const v = rounded(wrapPi(a), by); return Math.abs(v) > Math.PI ? (Math.sign(v) * Math.floor(Math.PI * by)) / by : v; };

/** The numbers of a motion, as the view of its plane is told: which way the middle has gone, how far, and the turn (model.js, viewToken); the slide and the turn (euclidean.js); the four of a turn (sphere.js). */
function numbersOf(M, kappa) {
  if (kappa < 0) return [turnToken(M)];
  if (!kappa) return [fine(M[2]), fine(M[5]), angle(Math.atan2(M[3], M[0]), FLAT)];
  // (the turn is what the whole motion turns, less that way: so it has all its places however far a hand has gone)
  const far = rounded(Math.asinh(Math.hypot(M[2], M[5])), FAR), way = far ? angle(Math.atan2(M[5], M[2]), FAR) : 0;
  return [way, far, angle(Math.atan2(M[3] - M[1], M[0] + M[4]) - way, FAR)];
}

export function handToken(part, kappa) {
  if (!part) return '';
  const { by, zoom, off, now } = part, stood = [zoom, ...off].map(fine), stands = [now.zoom, ...now.off].map(fine);
  const motion = numbersOf(by, kappa).join('_'), nearer = stands.some((v, i) => v !== stood[i]) ? stands : [];
  return nearer.length || motion !== numbersOf(I3, kappa).join('_') ? [motion, ...nearer].join('_') : '';
}

/** (as far as a view may stand, and as far off its pane's middle as `pan=` may: page-address.js) */
const FARTHEST = 40, PANNED = 1e4;
export function handOf(text, kappa) {
  const n = String(text || '').split('_').map((t) => Number(t.trim() || NaN)), of = kappa < 0 ? 4 : 3;
  if (!(kappa in PLANES) || !(n.length === of || n.length === of + 3) || !n.every(Number.isFinite)) return null;
  const [a, b, c] = n, [zoom = null, ...off] = n.slice(of), by = kappa < 0 ? quatToMat3(n) : kappa ? b >= 0 && b < FARTHEST && mul(mul(rot(a), tx(b)), rot(c)) : [Math.cos(c), -Math.sin(c), a, Math.sin(c), Math.cos(c), b, 0, 0, 1];
  if (!by || (zoom !== null && !(zoom > 0 && off.every((v) => Math.abs(v) < PANNED)))) return null;
  return { by, zoom, off: zoom === null ? null : off };
}
