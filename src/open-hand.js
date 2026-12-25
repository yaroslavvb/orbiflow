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
//   moved(hand, M, now, kappa)  the part, with the motion M after it. hand: null where there was none;  now: { zoom, off, view, root, perm, goes }, how the Pattern stood as the hand came
//   carried(hand, M, kappa)   the Pattern itself has gone by M, and no hand has done it: it stood so before the hand, and what that did stays as it is
//   isNone(hand, now)         has it come to nothing?
//   lessOf(hand, kappa, now)  s → { by, zoom, off }: where the picture and the Pattern stand when a share s of it is taken back
//   farOf(hand, kappa)        how far the picture has gone under it, in the plane's own unit
//   between(was, now, kappa)  x → { hand, zoom, off }: how it lay x of a step ago, x 0 as now and 1 as in the picture before (was); null where no hand has moved it since. For the shutter (gl3.js)
//   wallOf(shape, tile, now, own, given)  { back, over, room, out }: does what lies open still have the middle of the pane on it, and how much farther may a hand take it

import { tidyHigh } from './hyp.js';
import { LANDS } from './printed-unfold.js';
import { I3, PLANES, apply, mul, partWay } from './three-planes.js';

// (A motion that is made of many is made true again. On the way back each step takes the one before it off, and what that one lacks of a motion is as many times larger in the next as it is long, twice over: three
// swipes over oo, which left its tile five units away, and it went to pieces on its way home. On the globe it was twice as large each time)
const TRUE = { 1: tidyHigh, 0: (M) => M, [-1]: ([a, , x, b, , y, c, , z]) => PLANES[-1].frame(PLANES[-1].unit([x, y, z]), [a, b, c]) };
export const moved = (hand, M, now, kappa = 0) => ({ ...(hand ?? now), by: TRUE[kappa](mul(M, hand?.by ?? I3)) });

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
  // (at the end no hand has a part of it: the Pattern has the picture itself, and the edges over it are drawn sharp)
  const named = now.hand ?? was.hand;
  if (!named || (stood && M.every((v, i) => Math.abs(v - I3[i]) < NEAR))) return null;
  const { zoom, off, goes } = named, way = partWay(plane, plane.inv(M)), back = (x) => (x > 1 ? mul(way(x - 1), way(1)) : way(x));
  // (it was brought nearer about one place, which stood still)
  return (x) => { const by = k ** x, u = Math.abs(k - 1) < 1e-9 ? x : (by - 1) / (k - 1); return { hand: { zoom, off, goes, by: mul(back(x), now.hand?.by ?? I3) }, zoom: now.zoom * by, off: now.off.map((v, i) => v + u * (was.off[i] - v)) }; };
}

/**
 * In the hyperbolic plane a hand takes the picture no farther than so. The copies that are gathered round the middle of the pane fill it out to seven units from the tile, and half of it at ten (open-copies.js, about);
 * and a way home from nine ended two px off, for the numbers give out. (Two strong swipes had left nothing at all)
 */
const MOST = 7;
/** And no deeper into a cusp's needle, nor farther round the globe than to its rim, however far the tile itself goes: of the disc's radius, and of the globe's as it is seen from its middle. */
const NEEDLE = Math.tanh(4), ROUND = 6;
/** The points that all the others lie between, going round to the left. */
function roundOf(points) {
  const all = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (list) => { const out = []; for (const p of list) { while (out.length > 1) { const [a, b] = out.slice(-2); if ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) > 0) break; out.pop(); } out.push(p); } return out.slice(0, -1); };
  return [...half(all), ...half(all.reverse())];
}
let known = { copies: null }, round = { copies: null };
/** A place of the tile's plane in a picture in which each straight line is one: Klein's disc, the plane, the globe seen from its middle. */
const flatly = (kappa, [x, y, z]) => { const k = kappa > 0 ? 1 / z : kappa ? 1 / Math.max(z, Math.hypot(x, y) / ROUND) : 1; return [x * k, y * k]; };
/** The tile: the corners that all of it lies between, as places of its own plane, and its middle. */
function tileOf({ copies, flat, opens }, kappa) {
  if (known.copies === copies) return known;
  const ring = copies.ring ?? Array.from({ length: flat.uv.length / 2 }, (_, i) => [flat.uv[2 * i], flat.uv[2 * i + 1], 1]), corners = roundOf(ring.map((p) => Object.assign(flatly(kappa, p), { of: p }))).map((q) => q.of);
  const mean = (k) => (Math.min(...corners.map((p) => p[k])) + Math.max(...corners.map((p) => p[k]))) / 2;
  // (its places are told from its middle, those of the strip between two mirrors from a corner)
  return (known = { copies, corners, mid: opens || kappa ? [0, 0] : [mean(0), mean(1)] });
}
/**
 * How far the tile and those of its copies that are out reach from its middle, each way: (u, v) → a length of the plane. By the lines round them all. A copy comes out from under the one that it grows from, so none of it
 * comes at a stroke.
 */
function reachOf(shape, tile, kappa) {
  const { copies } = shape;
  if (round.copies === copies && round.tile === tile) return round.reach;
  const { corners, mid } = tileOf(shape, kappa), points = [], share = kappa ? tile / LANDS[kappa] : tile, most = EIGHT.map(() => [-Infinity, null]);
  const put = (p) => { const [x, y] = flatly(kappa, p), q = [x - mid[0], y - mid[1]]; if (!(Math.abs(q[0]) + Math.abs(q[1]) < Infinity)) return; points.push(q); EIGHT.forEach(([a, b], i) => { const d = a * q[0] + b * q[1]; if (d > most[i][0]) most[i] = [d, q]; }); };
  corners.forEach(put);
  if (tile > 0) for (let i = 1; i < copies.count; i++) { const g = copies.at(i, share); if (g) for (const p of corners) put(apply(g, p)); }
  // (most of them lie between the eight that are farthest to the eight sides)
  const eight = linesOf(roundOf(most.map(([, q]) => q))), lines = linesOf(roundOf(points.filter(([x, y]) => eight.some(([a, b, c]) => a * x + b * y > c - 1e-9)))), covered = kappa < 0 ? coveredBy(copies, share) : 0;
  const reach = (u, v) => { const k = lines.reduce((m, [a, b, c]) => (a * u + b * v > 1e-12 ? Math.min(m, c / (a * u + b * v)) : m), Infinity); return kappa > 0 ? Math.atanh(Math.min(k, NEEDLE)) : kappa ? Math.max(covered, Math.atan(k)) : k; };
  round = { copies, tile, reach };
  return reach;
}
const EIGHT = Array.from({ length: 8 }, (_, i) => [Math.cos((i * Math.PI) / 4), Math.sin((i * Math.PI) / 4)]);
/** The lines through each two that follow one another: a x + b y is c on them, and more beyond. */
const linesOf = (round) => round.map((p, i) => { const q = round[(i + 1) % round.length], a = q[1] - p[1], b = p[0] - q[0]; return [a, b, a * p[0] + b * p[1]]; });
/** Of the globe, on which they come to the far side at last, how far round the tile's middle all of it is covered by then: as a turn of them comes it is the more, evenly. */
const coveredBy = ({ steps, cover }, share) => steps.reduce(([far, was], { t0, t1 }) => { const now = cover(t1); return [far + (now - was) * Math.max(0, Math.min(1, (share - t0) / (t1 - t0))), now]; }, [cover(0), cover(0)])[0];
/**
 * What lies open stays in sight: the place that the pane has in its middle lies on the tile, or among its copies as far as they are out. (One swipe at an ordinary pace, whose run goes 600 px on, had left nothing in the
 * pane.) Once they are all out there is more room with each step of the way that is left, and on the plane no end of it.
 *   now, own   the frames of the picture (printed-unfold.js, printFrame): as it stands, and as it would with no hand in it, by which the middle of the pane is known
 *   back       the motion that is wanting, in the Pattern's own frame; null where nothing is
 *   over       how far it stands beyond that, in the plane's own unit;   given: so far it may (a hand that takes hold of it on its way home, from beyond)
 *   room, out  how far a hand may still take it, of half the picture's width as it is in the middle, and which way that is on the screen: the way that the tile has gone from there
 */
export function wallOf(shape, tile, now, own, given = 0) {
  const kappa = shape.kappa ?? 0, plane = PLANES[kappa], { mid } = tileOf(shape, kappa), half = kappa > 0 && now.pole ? 0.5 : kappa ? 1 : Math.hypot(now.camera[0], now.camera[3]);
  // (beyond the rim of the disc, or the globe's, which a zoom about a place of it may bring to the middle of the pane, nothing lies: the place by it is meant)
  const p = [(own.shift[0] - now.shift[0]) / now.x, (own.shift[1] - now.shift[1]) / now.y], r = Math.hypot(...p), k = kappa && r > RIM ? RIM / r : 1, [x, y] = [p[0] * k, p[1] * k];
  const at = !kappa ? [x, y, 1] : kappa < 0 ? [x, y, Math.sqrt(1 - x * x - y * y)] : now.pole ? plane.lift(x, y) : plane.unit([x, y, 1]);
  const { a, b, d } = standsOff(shape, now.camera, at, kappa), level = !kappa && shape.fades;
  // (the eye's own way may lead farther: to a copy that has the tile's colours)
  const wall = Math.max(roomTo(shape, tile, a, b, kappa), standsOff(shape, own.camera, [0, 0, 1], kappa).d), most = wall + given, over = Math.max(0, d - wall);
  const tile0 = plane.unit(apply(now.camera, [...mid, 1])), [ox, oy] = kappa ? apply(plane.toOrigin(at), tile0) : [tile0[0] - at[0], tile0[1] - at[1]], o = Math.hypot(ox, oy) || 1, out = [ox / o, -oy / o];
  if (!(d > most + LEAST)) return { back: null, over, out, room: (most - d) * now.x * half };
  const edge = kappa > 0 ? [a * Math.sinh(most), b * Math.sinh(most), Math.cosh(most)] : kappa ? [a * Math.sin(most), b * Math.sin(most), Math.cos(most)] : [mid[0] + a * most, mid[1] + b * most, 1], from = plane.unit(apply(now.camera, edge));
  return { back: kappa ? straight(plane, from, at) : [1, 0, (at[0] - from[0]) / now.step, 0, 1, level ? 0 : (at[1] - from[1]) / now.step, 0, 0, 1], over, out, room: 0 };
}
/** The place of the tile's own plane that lies at a place of the picture: how far it is from the tile's middle, and which way. (Of a frieze along its strip alone, which is level in the picture: how high it stands is nobody's hand's) */
function standsOff(shape, camera, at, kappa) {
  const { mid } = tileOf(shape, kappa), [x, y, z] = apply(PLANES[kappa].inv(camera), at), [c0, c1] = camera;
  let v = [x - mid[0], y - mid[1]];
  if (!kappa && shape.fades) { const s = (v[0] * c0 + v[1] * c1) / (c0 * c0 + c1 * c1); v = [s * c0, s * c1]; }
  const h = Math.hypot(...v);
  return { a: h > 1e-12 ? v[0] / h : 1, b: h > 1e-12 ? v[1] / h : 0, d: kappa > 0 ? Math.asinh(h) : kappa ? Math.atan2(h, z) : h };
}
/** How far a hand may have it from the tile's middle that way. (Once all are out the globe is whole, and the plane is covered) */
function roomTo(shape, tile, a, b, kappa) {
  const all = LANDS[kappa], left = all < 1 ? 1 - Math.max(0, Math.min(1, (tile - all) / (1 - all))) : +(tile < all), much = reachOf(shape, Math.min(tile, all), kappa)(a, b);
  if (kappa > 0) return Math.min(MOST, much * left + MOST * (1 - left));
  return left > 0 ? much / (kappa ? 1 : left) : Infinity;
}
/** The last place by the rim, of its radius; and so little more than the most is what the numbers make of it, a two-hundredth of a px. */
const RIM = 0.98, LEAST = 1e-5;
/** The motion that takes p to q the straight way: the half turn about the place in the middle of the two, after the one about p. */
function straight(plane, p, q) {
  const about = (c) => { const J = plane.kappa > 0 ? [-c[0], -c[1], c[2]] : c; return I3.map((e, i) => 2 * c[Math.floor(i / 3)] * J[i % 3] - e); };
  return mul(about(plane.unit(p.map((v, i) => v + q[i]))), about(p));
}
