// open-hand.js — what a hand has done with a surface that lies open. Pure: no DOM, no GL.
//
// From the flat tile on the picture is as flat as the Pattern is, and a hand on it is the Pattern's own: a drag slides it (page-open-hand.js, with his word for it).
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
//   moved(hand, M, now, kappa)  the part, with the motion M after it. hand: null where there was none;  now: { zoom, off, view, root, perm, goes }, how the Pattern stood as the hand came
//   carried(hand, M)          the Pattern itself has gone by M, and no hand has done it (another chart of the hyperbolic plane was taken): what the hand did stays as it is seen on the tile
//   goneBefore(hand, M)       the Pattern as it stood before the hand goes by M, and what lies slid stays where it is
//   isNone(hand, now)         has it come to nothing?
//   lessOf(hand, kappa, now)  (s, from) → { by, zoom, off, step }: where the picture and the Pattern stand when a share s of it is taken back; step: the motion that takes them there from where they stood at `from`
//   farOf(hand, kappa)        how far the picture has gone under it, in the plane's own unit;  wayOf(hand, kappa): how long its way back is: so far, and so far round as it was turned, rad
//   between(was, now, kappa)  x → { hand, zoom, off }: how it lay x of a step ago, x 0 as now and 1 as in the picture before (was); null where no hand has moved it since. For the shutter (gl3.js)
//   handToken(part, kappa)    the part in an address (page-address.js, `hand=`): the motion, and the zoom and the middle that the Pattern has now, where the hand has made them others. '' where there is none
//   handOf(text, kappa)       → { by, zoom, off }, as such words have it: zoom and off are null where they say none. null: they are no hand's part

import { I3, PLANES, kindOf, mul, partWay } from './three-planes.js';
import { fine, quatToMat3, turnToken } from './sphere.js';
import { rot, tidy, tx } from './hyp.js';
import { wrapPi } from './gl-math.js';

// (by: the plain product of the motions. Made a true motion again at each step it lost digits far out, 3 in a thousand at eight units, where the product has twelve good ones. But what such a way out and back has left of
// error is taken off near by, by the cosh of four units: the next way out had it larger by the square of its own length, and a mouse that went from rim to rim of the disc a dozen times had none of its digits left)
const NEARBY = 27, trued = (M, kappa) => (kappa > 0 && M[8] < NEARBY ? tidy(M) : M);
export const moved = (hand, M, now, kappa = 0) => ({ ...(hand ?? now), by: trued(mul(M, hand?.by ?? I3), kappa) });

export const carried = (hand, M) => ({ ...hand, by: mul(mul(M, hand.by), PLANES[1].inv(M)), goes: mul(M, hand.goes), view: mul(M, hand.view) });

export const goneBefore = (hand, M) => ({ ...hand, by: mul(hand.by, PLANES[1].inv(M)), goes: mul(M, hand.goes), view: mul(M, hand.view) });

const NEAR = 1e-9, near = (a, b) => a.every((v, i) => Math.abs(v - b[i]) < NEAR);
export const isNone = (hand, now) => !hand || (near(hand.by, I3) && near([hand.zoom, ...hand.off], [now.zoom, ...now.off]));

export const farOf = (hand, kappa) => (hand ? PLANES[kappa].dist([0, 0, 1], [hand.by[2], hand.by[5], hand.by[8]]) : 0);

/** x → { zoom, off }: how the Pattern stands a share x of the way from a to b, and at b to the last digit. It is brought nearer about one place, which stays where it is. */
const placing = (a, b) => (x) => {
  const k = b.zoom / a.zoom, by = k ** x, u = Math.abs(k - 1) < NEAR ? x : (by - 1) / (k - 1);
  return x === 1 ? { zoom: b.zoom, off: b.off } : { zoom: a.zoom * by, off: a.off.map((v, i) => v + u * (b.off[i] - v)) };
};

/** (On the globe every motion is a turn) */
export const wayOf = (hand, kappa) => { const { kind, angle } = kindOf(PLANES[kappa], hand.by); return (kappa < 0 ? 0 : farOf(hand, kappa)) + (kind === 'turn' ? angle : 0); };

export function lessOf(hand, kappa, now) {
  const plane = PLANES[kappa], way = partWay(plane, hand.by), placed = placing(now, hand), k = hand.zoom / now.zoom, same = Math.abs(k - 1) < NEAR;
  // (the place about which it was brought nearer stays where it is on the way back. On the plane the pattern has been slid for that, and in the hyperbolic one its middle has moved in the pane)
  const left = (s) => (kappa || same ? 1 - s : s < 1 ? (k ** (1 - s) - 1) / (k - 1) : 0);
  // (and at its end all is what it was to the last digit: a zoom of 1 less a hair is no zoom along the half-plane's line any more, page-camera.js, zoomPattern)
  return (s, from = 0) => ({ by: way(left(s)), step: plane.inv(way(left(from) - left(s))), ...placed(s) });
}

export function between(was, now, kappa) {
  // (its part is dropped where the picture is home again, and where the way sets out from the end, which begins as the Pattern stands there: nothing goes anywhere by that, and it was smeared along 260 px in one
  // picture. Nor is there one at the end, where the Pattern itself is brought nearer: it threw there, with every zoom)
  const { hand } = now;
  if (!hand) return null;
  const plane = PLANES[kappa], M = mul(hand.by, plane.inv(was.hand?.by ?? I3)), placed = placing(now, was);
  // (the same part is no motion, whatever its numbers say: from eleven units away on they gave another than none, the picture at rest was smeared for ever, and its address was never written)
  if (isNone({ ...was, by: was.hand === hand ? I3 : M }, now)) return null;
  const { zoom, off, goes } = hand, way = partWay(plane, plane.inv(M)), back = (x) => (x > 1 ? mul(way(x - 1), way(1)) : way(x));
  return (x) => ({ hand: { zoom, off, goes, by: mul(back(x), hand.by) }, ...placed(x) });
}

/**
 * The same where no hand has slid what lies open, but the Pattern itself went under it, as at the end of Unfold (torus-print.js): x → how the frame `now` was to be told x steps ago. by: the motion that the Pattern made in the step;
 * zoom, off: how it stood before that. null: it went nowhere
 */
export function wentUnder(now, { by, zoom, off }, kappa) {
  const hand = now.hand ?? { by: I3, zoom: now.zoom, off: now.off, goes: now.shape.goes };
  return between({ hand: { by: mul(PLANES[kappa].inv(by), hand.by) }, zoom, off }, { ...now, hand }, kappa);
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
