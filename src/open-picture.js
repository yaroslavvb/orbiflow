// open-picture.js — the picture that a surface wears as it opens, where an assignment gives its copies colours or times of their own (tc-store.js). Pure: no DOM, no GL.
//
// Where all the copies are alike each is read off one sharp picture of the tile alone (torus-print.js, ownCell). Here each is read where it lies in the pattern. Until Thu 24 Dec 2026 that
// was in the picture of the whole disc or globe, from the moment that the tile lay flat: the tile of 532 is a sixtieth of the globe, and four of the screen's pixels had one of the picture.
// Now the picture is of what there is to see by then: so much of the pattern as the copies on their way will land on. It takes in more as the eye goes back. On the globe the first few
// copies have it round the middle of them all, and later it has in its middle what the eye has; or, where a hand has turned the globe so that the picture would be torn in sight then, what is opposite to
// a place that nobody sees. In the disc it is round the tile, until a hand slides that aside.
//
//   roundPicture(shape, tile, by)   shape: as it opens (open-unfold.js), in the disc or on the globe; tile: how much of the copies' way is made; by: how a hand has turned the globe (open-hand.js)
//        -> { chart, zoom, from, cell }, as the stage is laid for it (torus-print.js, layOut). from: the view that it is seen from; cell.seen: how the tile's own places are seen there
//   inkOf(view, copies)             of copies in the hyperbolic plane that are all alike, where the one lies that is nearest the middle of the picture: each may be read there. view: how the tile's own places are seen in it
//
// And whatever picture it wears, a hand may bring it so near that one of the picture's px covers four and eight of the screen's. Then, once it rests, the parts of that picture that the pane shows are painted once
// more, each so many times finer (torus-print.js, paintParts), and read in its place where they reach (gl3-printed.js, finely). They are parts of the same picture, by the same painter: nothing in it lies elsewhere or is of
// another width. They are the pane's own pieces, side by side: mostly one of them on a phone and two on his laptop and his iPad, or six there while no hand has brought it near, for that picture is smaller. Where copies meet that are read off the tile's own ink, each corner of the tile that comes there is another place of the picture; and in the disc a place far out in the tile
// has few px, and wants a part of its own.
//
// Under a hand that goes far the picture itself is drawn anew, about another place of the pattern. The parts stay then, and are parts of the picture that was before: which place of that lies at a place of this one is told.
// And each place is read off the finer of the two there (FINER): what a hand draws in from the rim of the picture before was coarser in its parts than the new one is, and lay over that as a blur for as long as the finger was down.
//
//   sightOf(frame, pane, size)       -> (gx, gy) -> what is read at a place of the pane, and how sharp it is
//        frame      what the stage is told of it (torus-print.js, updateRoll). parts: the finer parts that are worn;  partsIn: { cell, view, size }, where they are parts of another picture than the one that is worn: that one's
//                   cell, how the tile's own places are seen in it, and its side, px;  partsMuch: how much there is of them (1 where that is not said)
//        pane       { width, height, openW }, CSS px, and density: the screen's px to one of them;   size: the side of the picture it wears, px
//   finerParts(frame, pane, { size, now, ends })   -> [{ at, k, turn, room, mid, by, ends }], the finest first: none where the picture is fine enough, and frame.parts itself where those do
//        now        what is seen on the stage as they are looked for, where that is another picture as yet: a sightOf of it;   ends: where all of them end, if that is known by then: beyond that no place asks for one
//        at, k      the place that the part has in its middle, of the painted picture's side (0..1, from the upper left corner), and how many times finer it is painted
//        turn       and turned by how much, with the clock, for the picture lies turned on the screen;   room: so much of what is painted then is kept, across and up: all of it of a part that is alone, and of several what is asked of each, and a border
//        mid, by    for the card: the same place in the picture as it is worn, and from there (by columns) to the part, of its own side
//        ends       where it gives way to the picture itself toward the disc's rim (endsOf);   none: nowhere
//   finerPartsInSteps(…, rest)   the same in steps (in-steps.js): some thousand places are asked and a dozen plans made, up to 20 ms on the mini in one turn of the page, a third of a second after each rest, when a finger is apt to come down
//   packed(parts, size)   where they lie in the one texture that has them all: { wide, high, at: [[x, y, w, h], …] }, px. In rows, the highest first, as close as they go
//   partsAt(parts, cell, at, soft, than)   how much of what is read at a place of their picture is theirs, and how many times finer that is.  soft: how many of the screen's px one of their picture's covers there;  than: where another picture is
//                              worn, how many times finer than that one theirs is there; 0: it is theirs

import { meshOff } from './open-landed.js';
import { whole } from './in-steps.js';
import { LANDS, printFrame } from './printed-unfold.js';
import { I3, PLANES, apply, mul } from './three-planes.js';
import { inv3 } from './gl-math.js';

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

/** So many places of the ball are looked at, across and up, and so many all over the globe are asked, for where its picture may be torn; and one does that lies so nearly as far from all that is seen as the farthest of them. */
const LOOKS = 12, ALL_OVER = Array.from({ length: 300 }, (_, i) => { const z = 1 - (2 * i + 1) / 300, r = Math.sqrt(1 - z * z), a = 2.399963 * i; return [r * Math.cos(a), r * Math.sin(a), z]; }), DOES = 0.6;
/** The last answer: { copies, tile, by, seen }. It is asked for in every picture while a hand has the ball. */
let found = null;
/**
 * Round the place opposite to its middle the globe's picture is torn, and for a good way round that it is soft. With no hand that lies behind what the eye has in its middle, where nobody sees it. A ball that a hand has turned is seen from within too, through where no copy lies as yet. So it is torn behind
 * what the eye has in its middle for as long as that is well out of sight, or else where it was torn before, or else at the place that is the farthest from all that is seen, in front and within.   -> how the tile's places are seen in that picture
 */
function outOfSight(shape, tile, by) {
  const { copies } = shape, { inv, toOrigin } = PLANES[-1];
  if (found?.copies === copies && found.tile === tile && found.by === by) return found.seen;
  const way = shape.camera(tile), back = inv(mul(by, way)), on = copyAt(shape, -1, tile / LANDS[-1]), places = [];
  for (let i = 0; i < LOOKS * LOOKS; i++) {
    const x = (2 * (i % LOOKS) + 1) / LOOKS - 1, y = (2 * Math.floor(i / LOOKS) + 1) / LOOKS - 1, z = Math.sqrt(1 - x * x - y * y), it = z > 0 && (on(apply(back, [x, y, z])) ?? on(apply(back, [x, y, -z])));
    if (it) places.push(apply(copies.at(it.i, 1), it.x));
  }
  /** How near the nearest of them comes to a place, as a cosine; no more is told of one that is worse than `least`. */
  const nearest = (p, least = 2) => { let near = -1; for (const q of places) { near = Math.max(near, p[0] * q[0] + p[1] * q[1] + p[2] * q[2]); if (near >= least) break; } return near; };
  let least = 2, best = null;
  for (const p of ALL_OVER) { const near = nearest(p, least); if (near < least) { least = near; best = p; } }
  const does = Math.cos(DOES * Math.acos(least)), was = found?.copies === copies ? found.seen : null, seen = [mul(by, way), was].find((M) => M && nearest([-M[6], -M[7], -M[8]]) < does) ?? toOrigin(best.map((v) => -v));
  return (found = { copies, tile, by, seen }).seen;
}
export function roundPicture(shape, tile, by = null) {
  if (!by) found = null;
  const { kappa, wide, from, copies } = shape, ball = kappa < 0, made = Math.min(1, tile / LANDS[kappa] + SOON), far = tile > 0 ? copies.far(made) : 2 * (ball ? Math.atan(wide) : Math.atanh(wide));
  if (!ball) {
    const { seen, off } = asideOf(shape, tile, far), lens = lensOf(Math.tanh((far + off) / 2));
    return { chart: 'disc', zoom: lens, from: off ? mul(seen, from) : from, cell: { disc: true, seen, lens } };
  }
  // The globe is in the equal-area picture, which has its back too: a copy on its way there shows its ink in front. The picture's middle is what is in the middle now. Round the point
  // behind it the picture is torn, and its painters leave out what reaches over that: with the tile's own middle there, half a scroll was gone from the second copy of x.
  // (A hand does nothing to the picture of the tile alone, nor of the first few copies, which has its middle in the middle of them all)
  const cap = tile > 0 ? capOf(copies, made) : null, eye = by && tile > 0 && !cap ? outOfSight(shape, tile, by) : shape.camera(tile), reach = Math.min(Math.PI, far + Math.acos(Math.max(-1, Math.min(1, eye[8])))), less = !!cap && cap.far < reach;
  const seen = less ? PLANES[-1].toOrigin(cap.mid) : eye, lens = lensOf(Math.sin((less ? cap.far : reach) / 2));
  return { chart: 'lambert', zoom: lens, from: mul(seen, from), cell: { disc: true, ball: true, even: true, seen, lens } };
}

// ---- finer, at rest
/**
 * So many of the screen's px to one of the picture's nobody calls soft (SOFT). A part has no more than FINE of them to one at any place of it that is seen, which is as sharp as the Pattern itself to the eye, where SEVERAL parts of the
 * largest do for that, or as many small ones as have no more px; and else MOST. And no place is given less than it has, or than one to one; where there are not parts enough for that, than FINE, or than SOFT: what had been as sharp as
 * the screen under a hand that draws the picture back went soft as that hand came to rest (found Fri 25 Dec 2026).
 */
const SOFT = 1.3, FINE = 1.15, MOST = 1.6, SEVERAL = 4, LARGEST = 2048;
/** The places of the pane that are asked stand so far apart, CSS px. */
const APART = 44;
/**
 * And where one covers so many, at zoom 1, the pattern stands on edge: at the rim of a globe's picture (STEEP). No part is fine enough there, and what is seen of it is a hair wide. In the disc nothing stands so: such a place is only far from
 * the picture's middle, and until Fri 25 Dec 2026 the far corner of ooo, slid to the middle of the pane, was asked for no part and stayed a smear, 24 px of the screen to one. There it ends where the card's digits do (DEEP).
 */
const STEEP = 6, DEEP = 60;
/** No more parts than this: of the largest, 17 MB to each on the card. */
export const PARTS = 6;
/** By a part's border what lies under it comes in again, from here on and all of it there, of the part's side from its middle (gl3-printed.js, finely): so no place lies there that is seen as the part is chosen. */
export const WORN = Object.freeze([0.46, 0.49]);
/** Over another picture than its own a part is seen where it is finer than that one, from so many times finer on, and all of it from there (gl3-printed.js, finely). */
export const FINER = Object.freeze([1, 1.25]);
/**
 * And where so many of its px and more go to one of the screen's it gives way to the picture, as a hand draws that back, or the disc's rim comes near: that is fine enough by then, or nearly. So the card has a part in one size alone, and not
 * in all the smaller ones too, which were a quarter of what it held for them.
 */
export const SMALL = Object.freeze([2, 3]);
/** And no part is meant for a place that would read it so many times smaller: half of it has given way there. */
const UNEVEN = 2.5;
/** A part goes on beyond what is seen of it by so much of that, for the hand's next stroke; and so many places are asked which part they want before one is taken. */
const FREE = 1.25, TRIED = 5;
/** And it is no smaller than so much of the picture's side: by its border the card would take in some of the part that lies beside it. */
const LEAST = 1 / 8;
/** Half of a part's two sides, with that border: as wide on all four of them. */
const bordered = (sides) => sides.map((v) => v + (FREE - 1) * Math.max(...sides));
/** The pane in pieces side by side, a part for each: so many across, and so many up (abreast). */
const PIECES = Object.freeze([[1, 1], [2, 1], [1, 2], [3, 1], [1, 3], [2, 2], [4, 1], [1, 4], [3, 2], [2, 3]]);
/** Over so much of the plane's measure a part goes over to the picture itself where its print ends. */
const GIVES = 0.35;

let tiled = { flat: null };
/** The open tile, by its triangles: (x, y) -> does it lie there?  and how far it reaches from its middle. Each has straight sides, and is told where those are straight, which is in Klein's disc; on the globe they are small. */
function tileOf(flat, kappa) {
  if (tiled.flat === flat) return tiled;
  const { uv, tri } = flat, plane = PLANES[kappa], n = uv.length / 2, at = new Float64Array(2 * n), low = [Infinity, Infinity], high = [-Infinity, -Infinity], N = Math.max(1, Math.min(48, Math.round(Math.sqrt(tri.length / 6)))), cells = Array.from({ length: N * N }, () => []);
  let reach = 0;
  for (let i = 0; i < n; i++) {
    const x = uv[2 * i], y = uv[2 * i + 1], k = kappa > 0 ? 2 / (1 + x * x + y * y) : 1;
    [k * x, k * y].forEach((v, c) => { at[2 * i + c] = v; low[c] = Math.min(low[c], v); high[c] = Math.max(high[c], v); });
    reach = Math.max(reach, plane.dist([0, 0, 1], plane.lift(x, y)));
  }
  // (the tile of 22 has eighteen thousand of them: they are found by the square that they lie in)
  const cell = (v, c) => Math.max(0, Math.min(N - 1, Math.floor((N * (v - low[c])) / (high[c] - low[c] || 1))));
  for (let t = 0; t < tri.length; t += 3) {
    const of = [0, 1, 2].map((k) => 2 * tri[t + k]), [x0, x1, y0, y1] = [0, 1].flatMap((c) => { const l = of.map((i) => at[i + c]); return [cell(Math.min(...l), c), cell(Math.max(...l), c)]; });
    for (let i = x0; i <= x1; i++) for (let j = y0; j <= y1; j++) cells[i * N + j].push(of);
  }
  const lies = (x, y) => x >= low[0] && x <= high[0] && y >= low[1] && y <= high[1] && cells[cell(x, 0) * N + cell(y, 1)].some(([a, b, c]) => {
    const s = (i, j) => (at[j] - at[i]) * (y - at[i + 1]) - (at[j + 1] - at[i + 1]) * (x - at[i]), p = s(a, b), q = s(b, c), r = s(c, a);
    return (p >= 0 && q >= 0 && r >= 0) || (p <= 0 && q <= 0 && r <= 0);
  });
  return (tiled = { flat, lies, reach });
}
/** Which copy of the tile lies at a place of the picture, and which place of the tile: (y) -> { i, x } or null, y a place of the tile's own plane as that lies there. The copies that came first lie over the others. */
function copyAt({ copies, flat }, kappa, made) {
  const plane = PLANES[kappa], { lies, reach } = tileOf(flat, kappa), out = [], far = 1.05 * reach, chord = kappa > 0 ? 2 * Math.sinh(far / 2) : kappa < 0 ? 2 * Math.sin(Math.min(Math.PI, far) / 2) : far;
  for (let i = 0; i < copies.count; i++) { const M = i ? copies.at(i, made) : I3; if (M) out.push({ i, M, back: null, mid: plane.unit(apply(M, [0, 0, 1])) }); if (!made) break; }
  const placeOf = (back, y) => {
    const q = apply(back, y), d = kappa ? q[2] * q[2] + kappa * (-q[0] * q[0] - q[1] * q[1]) : 0;
    if (!kappa) return [q[0] / q[2], q[1] / q[2], 1];
    if (!(d > 0) || (kappa > 0 && !(q[2] > 0))) return null;
    const k = 1 / Math.sqrt(d); return q.map((v) => v * k);
  };
  // (some thousand places are asked in one turn of the page: so by the square of the chord to a copy's middle, with no root and no logarithm, and first the copy that lay at the place before this one, if it is at rest: no two of those lie over
  // each other)
  const landed = made < 1 ? copies.landed?.(made) ?? 1 : copies.count; let last = null;
  function liesOn(it, y) {
    const { i, mid } = it, dx = mid[0] - y[0], dy = mid[1] - y[1], dz = mid[2] - y[2];
    if (dx * dx + dy * dy - kappa * dz * dz > chord * chord) return null;
    const back = (it.back ??= inv3(it.M)), x = placeOf(back, y);
    return x && lies(...(kappa > 0 ? [x[0] / x[2], x[1] / x[2]] : plane.flat(x))) ? { i, x, back } : null;
  }
  return Object.assign((y) => {
    const again = last && liesOn(last, y);
    if (again) return again;
    for (const it of out) { const at = liesOn(it, y); if (at) { last = it.i < landed ? it : null; return at; } }
    return null;
  }, { placeOf });
}

/**
 * A picture of the pattern's repeat is worn as a square, and painted as it lies in the plane (torus-print.js, cellOf): from the one to the other, about the middle of each, by columns; none where the two are one. cell.fit: so much
 * of the painted picture's side a unit of the plane has; a flow has none, for it paints the square itself.
 */
const unsheared = ({ basis, fit }) => (basis && fit ? basis.map((v) => v * fit) : null);
const linear = ([a, b, c, d], [x, y]) => [a * x + c * y, b * x + d * y];
const unlaid = ([a, b, c, d], [u, v]) => { const det = a * d - b * c, x = u - 0.5, y = v - 0.5; return [0.5 + (d * x - c * y) / det, 0.5 + (a * y - b * x) / det]; };
/** A picture of the repeat begins again beside itself, along each of its sides. Not across a strip, nor round a rosette. */
const goesOn = (cell) => { const [endsU, endsV] = cell?.ends || [0, 0]; return cell?.inverse ? [!endsU, !endsV] : [false, false]; };
const ramp = ([a, b], x) => { const s = Math.max(0, Math.min(1, (x - a) / (b - a))); return s * s * (3 - 2 * s); };
/**
 * What the card reads of the finer parts at the place `at` of the picture that they are parts of, as that is worn (gl3-printed.js, finely): the finest lies over the others, and by the border of each what lies under it comes in
 * again. (Until Fri 25 Dec 2026 the page took the finest that reaches there and the card the first in the list, and where the one had been painted for a place that the other covered too it was never seen)
 * -> { much: how much of it is theirs, k: how many times finer, each by its share, one: a number for the part that has it all, and for which of the picture's repeats that is there;  0: none has }
 */
export function partsAt(parts, cell, at, soft = Infinity, than = 0) {
  const again = goesOn(cell), out = Math.hypot(at[0] - 0.5, at[1] - 0.5);
  let left = 1, k = 0, one = 0;
  for (let n = 0; n < parts.length; n++) {
    const part = parts[n], turns = at.map((v, i) => (again[i] ? Math.round(v - part.mid[i]) : 0)), [x, y] = at.map((v, i) => v - part.mid[i] - turns[i]), [a, b, c, d] = part.by;
    const has = left * (1 - ramp(WORN, Math.max(Math.abs(a * x + c * y), Math.abs(b * x + d * y)))) * (part.ends ? 1 - ramp(part.ends, out) : 1) * (1 - ramp(SMALL, part.k / soft)) * (than ? ramp(FINER, than * part.k) : 1);
    if (has === 1) one = 1 + n + PARTS * (turns[0] + 1e4 * turns[1]);
    k += has * part.k; left -= has;
    if (left <= 0) break;
  }
  return { much: 1 - left, k, one };
}
const NONE = Object.freeze({ much: 0, k: 0, one: 0 });

/**
 * What is read at a place of the pane (gx, gy), which is told from its middle (-1..1, up) -> { s, worn, soft, wide, turn, seen }: the place in the picture as it is painted, and the same in it as it is worn; how many of the screen's px
 * one of the picture's covers; how much of its side a px of the screen has; which way a row of the screen goes there; and how many of the screen's px one px of what is seen there covers, with the finer parts. (copy, one: which copy
 * lies there, if that is read off the tile's ink, and 0 for all those that are read where they lie; and which of the parts has all of it: partsAt. was: how many of the screen's px one covers there of the picture before, where the parts are of that.
 * within: of a ball, nothing lies there on the near half, and the far one is seen, from within) null: nothing of the picture is seen there. lies: how the sheet lies, where that is known;  size, high: the picture's sides, px, which differ in a flow on the plane alone
 */
export function sightOf(frame, { width, height, openW, density, lies = null }, size, high = size) {
  const { shape, cell, tile, parts, partsIn, partsMuch = 1 } = frame, f = lies ?? printFrame({ ...frame, tile: tile || 1e-9 }, width, height, openW), { kappa, pole } = f, plane = PLANES[kappa], made = f.disc ? Math.min(1, tile / LANDS[kappa]) : tile;
  // (as the card has them: gl3-printed.js, tiles. In the disc the copies that have come to rest are read where they lie; of those on their way, where all are alike, each off one and the same)
  const { copies } = shape, rest = cell.own || meshOff(f.camera, (f.x * width * density) / 2) ? 0 : shape.landed?.at(made).count ?? 0, on = f.full ? null : copyAt(shape, kappa, made), back = plane.inv(f.camera);
  const inked = !!shape.alike?.();
  /** The place of the tile's own plane that lies there; side -1: on the far half of a ball. */
  const placeAt = (gx, gy, side = 1) => {
    const u = (gx - f.shift[0]) / f.x, v = (gy - f.shift[1]) / f.y, s = u * u + v * v;
    return kappa && s >= 0.9999 ? null : apply(back, kappa > 0 ? plane.lift(...(pole ? [u, v] : ((k) => [u * k, v * k])(1 / (1 + Math.sqrt(1 - s))))) : kappa ? [u, v, side * Math.sqrt(1 - s)] : [u, v, 1]);
  };
  /** Where such a place is read in a picture, as its cell has it, and what the three beside it say of its px there. view: how the tile's own places are seen in it */
  function pictured(cell, view, size, high) {
    const ink = shape.alike?.() ? (frame.hand && kappa > 0 ? inkOf(view, copies) : copies.at(0, 1)) : null, sides = unsheared(cell);
    /** (as the pass reads it: gl3-printed.js, sampleAt) */
    const read = (q) => {
      if (!kappa) return sides ? linear(sides, [q[0] / q[2] - 0.5, q[1] / q[2] - 0.5]).map((v) => v + 0.5) : [q[0] / q[2], q[1] / q[2]];
      let [a, b] = plane.flat(plane.unit(q)), r = a * a + b * b, k = 0.47 * (cell.lens || 1);
      if (cell.pole === 0) k *= 2 / (1 + r);
      if (cell.reach > 0 && r > 1e-12) { r = Math.sqrt(r); k *= Math.min(1, (2 * Math.atanh(Math.min(0.99999, r))) / cell.reach) / r; }
      if (cell.even) k /= Math.sqrt(1 + r);
      return [0.5 + k * a, 0.5 - k * b];
    };
    return (at, y, right, up, down) => {
      const M = at ? mul(view, (at.i < rest ? null : ink) ?? copies.at(at.i, 1)) : view, of = (p) => { const x = p && at ? on.placeOf(at.back, p) : p; return x && read(apply(M, x)); };
      // (by a step of the screen's px each way: the shorter of the two ways that a px can be in the picture, and the longer)
      const s = of(y), a = of(right), b = of(up) ?? of(down);
      if (!s || !a || !b) return null;
      const [ax, ay, bx, by] = [a, b].flatMap((p) => [size * (p[0] - s[0]), high * (p[1] - s[1])]), sum = ax * ax + ay * ay + bx * bx + by * by, det = ax * by - ay * bx, root = Math.sqrt(Math.max(0, sum * sum - 4 * det * det));
      return { s, worn: sides ? unlaid(sides, s) : s, soft: 1 / Math.sqrt(Math.max(1e-24, (sum - root) / 2)), wide: Math.sqrt((sum + root) / 2) / size, turn: Math.atan2(ay, ax) };
    };
  }
  const own = pictured(cell, shape.view, size, high), other = parts && partsIn ? pictured(partsIn.cell, partsIn.view, partsIn.size, partsIn.size) : null, px = 2 / (width * density), py = 2 / (height * density);
  /** The copy that lies there, its place, and the three places beside that; null: none does. */
  const lyingAt = (gx, gy, side) => { const y = placeAt(gx, gy, side), at = y && on ? on(y) : null; return y && (!on || at) ? [at, y, placeAt(gx + px, gy, side), placeAt(gx, gy + py, side), placeAt(gx, gy - py, side)] : null; };
  return (gx, gy) => {
    // (what is open on the far half of a ball is seen from within, through where nothing lies on the near one. Until Mon 28 Dec 2026 nobody asked for it here, and it was never made finer: 1.7 to 3 px of his laptop's screen had one of the
    // picture there with Time + Color on, where the outside had one to one)
    const near = lyingAt(gx, gy, 1), beside = near ?? (kappa < 0 && on ? lyingAt(gx, gy, -1) : null), p = beside && own(...beside), q = parts && p && (other ? other(...beside) : p);
    if (!p) return null;
    const [at] = beside;
    // (on the plane every picture has the same px everywhere)
    const { much, k, one } = q ? partsAt(parts, (partsIn ?? frame).cell, q.worn, q.soft, other && kappa ? p.soft / q.soft : 0) : NONE;
    return { ...p, ...(other && q && { was: q.soft }), one, within: !near, copy: at && at.i >= rest && inked ? 1 + at.i : 0, seen: much > 0 ? 1 / ((partsMuch * k) / q.soft + (1 - partsMuch * much) / p.soft) : p.soft };
  };
}

/** A place of such a picture is as good a repeat on: the one nearest to c. */
function nearestTo(c, cell) {
  const sides = unsheared(cell);
  if (!sides) return (s) => s;
  const [a, b, d, e] = sides, det = a * e - b * d, [u1, v1] = goesOn(cell);
  return ([x, y]) => { const dx = x - c[0], dy = y - c[1], u = u1 ? Math.round((e * dx - d * dy) / det) : 0, v = v1 ? Math.round((a * dy - b * dx) / det) : 0; return u || v ? [x - u * a - v * d, y - u * b - v * e] : [x, y]; };
}

/** The place s as it lies about `at` once the picture is turned back by that angle. (With the clock: down is the picture's second way) */
const turned = (at, by) => { const c = Math.cos(by), n = Math.sin(by); return ([x, y]) => [c * (x - at[0]) + n * (y - at[1]), c * (y - at[1]) - n * (x - at[0])]; };

/** Does a place of the picture lie past where its finer parts begin to give way to it (ends[0]), or have (ends[1])? */
const isPast = ({ s }, end) => end !== undefined && Math.hypot(s[0] - 0.5, s[1] - 0.5) > end;

export const finerParts = (frame, pane, how) => whole(finerPartsInSteps(frame, pane, how, function* () {}));
export function* finerPartsInSteps(frame, pane, { size, now = null, ends = null }, rest) {
  const { cell } = frame, steep = (frame.shape.kappa > 0 ? DEEP : STEEP) * Math.max(1, frame.zoom), look = sightOf(frame, pane, size), nx = Math.ceil(pane.width / APART), ny = Math.ceil(pane.height / APART), hop = 0.5 * pane.density * Math.max(pane.width / nx, pane.height / ny), places = [], asked = [];
  for (let i = 0; i <= nx; i++) for (let j = 0; j <= ny; j++) {
    if (!j) yield* rest();
    const at = [-1 + (2 * i) / nx, -1 + (2 * j) / ny], p = look(...at);
    asked.push(p);
    if (!p) continue;
    const had = now ? now(...at)?.seen ?? Infinity : p.seen;
    if (!isPast(p, ends?.[1]) && p.soft > (had < 0.95 * p.soft ? FINE : SOFT) && p.soft < steep) places.push({ ...p, had, ij: [i, j] });
  }
  if (!places.length) return places;
  // (those that are worn may do. That is asked at places three times as close: a picture of the plane's repeat goes on beside itself and its parts with it, and where a hand has slid it a strip between two of them, no wider than those places
  // stand apart, was soft and stayed so. Found Fri 25 Dec 2026)
  // (but only in a square whose corners are not all on one copy and in one part, or fine enough without: no strip lies in the others. All six thousand places of his iPad's pane were 40 ms of a lab machine at every rest, in one turn of the page)
  const last = (ends ?? frame.parts?.[0]?.ends)?.[0], does = (p) => !p || p.seen < 1.001 * MOST || isPast(p, last) || p.soft <= SOFT || p.soft >= steep;
  function strips(i, j) {
    const a = asked[i * (ny + 1) + j], corners = [a, ...[[1, 0], [0, 1], [1, 1]].map(([x, y]) => asked[(i + x) * (ny + 1) + j + y])];
    if (a && corners.every((p) => p && p.copy === a.copy && p.within === a.within && (a.one ? p.one === a.one : p.soft <= SOFT && a.soft <= SOFT))) return false;
    for (let x = 0; x <= 3; x++) for (let y = 0; y <= 3; y++) if (!does(look(-1 + (2 * (i + x / 3)) / nx, -1 + (2 * (j + y / 3)) / ny))) return true;
    return false;
  }
  let good = !!frame.parts && asked.every(does);
  for (let i = 0; good && i < nx; i++) { yield* rest(); for (let j = 0; good && j < ny; j++) good = !strips(i, j); }
  if (good) return frame.parts;
  /** Is the place p seen well in that part? needs: so many times finer it is to be there. (And so much finer than the place has px for that it gives way there it is not to be: UNEVEN) */
  const holds = ({ at, k, turn, sides }) => { const near = nearestTo(at, cell), as = turned(at, turn); return ({ s, needs, soft }) => needs < 1.001 * k && k < 1.001 * UNEVEN * soft && as(near(s)).every((v, c) => Math.abs(v) < 1.001 * Math.min(WORN[0] / k, bordered(sides)[c])); };
  /** The part that a place asks for: fine enough for it, it is so wide, and stands where it takes in the most of the others that ask for no more. (Told from that place, and turned as the screen lies there. Each place stands for what lies round it, halfway to the next) */
  function partFor(first, left) {
    const { turn, needs } = first, near = nearestTo(first.s, cell), as = turned(first.s, turn), reach = (2 * WORN[0]) / needs, beside = [];
    for (const { s, needs: k, wide, soft } of left) { if (k > needs || first.soft > UNEVEN * soft) continue; const [x, y] = as(near(s)), pad = hop * wide; if (Math.abs(x) < reach && Math.abs(y) < reach) beside.push([x - pad, y - pad, x + pad, y + pad]); }
    const most = -hop * first.wide, edges = (c) => { const l = [...new Set(beside.map((q) => Math.min(q[c], most)))].sort((a, b) => a - b); return l.filter((_, i) => i % Math.ceil(l.length / 8) === 0 || i === l.length - 1); };
    let has = 0, box = null; const xs = edges(0), ys = edges(1);
    for (const x of xs) for (const y of ys) {
      if (x + reach < -most || y + reach < -most) continue;
      const inside = beside.filter((q) => q[0] >= x && q[1] >= y && q[2] <= x + reach && q[3] <= y + reach);
      if (inside.length > has) { has = inside.length; box = [0, 1].map((c) => [Math.min(...inside.map((q) => q[c])), Math.max(...inside.map((q) => q[c + 2]))]); }
    }
    box ??= [[most, -most], [most, -most]];
    const at = turned([0, 0], -turn)(box.map(([a, b]) => (a + b) / 2)).map((v, c) => v + first.s[c]), sides = box.map(([a, b]) => (b - a) / 2), half = Math.max(...sides);
    // (as fine as the screen, with room round it for the hand's next stroke, and never coarser than it has to be)
    return { has, at, turn, sides, k: Math.max(needs, Math.min(first.soft, WORN[0] / half / FREE)) };
  }
  /**
   * The pane itself in pieces side by side, and a part of the picture for each: null where one of them would be too large. They are not of one size, for the picture may be coarser at one place of the pane than at another: a column or a row
   * that asks for too much of a part has less of the pane the next time. (Chosen one after the other, each the one with the most in it, the first lies in the middle and leaves a strip on every side: his iPad's pane, whose
   * picture has 1160 px while no hand has brought it near, had 1.6 px of the screen to one of a part, where six of them have one to one)
   */
  function abreast(asked, grid) {
    const least = [0, 1].map((c) => Math.min(...asked.map(({ ij }) => ij[c]))), span = [0, 1].map((c) => Math.max(...asked.map(({ ij }) => ij[c])) - least[c] + 1), shares = grid.map((n) => Array(n).fill(1 / n));
    for (let again = 0; again < 5; again++) {
      const ends = shares.map((l) => { let sum = 0; return l.map((v) => (sum += v)); }), pieces = Array.from({ length: grid[0] * grid[1] }, () => []), asks = shares.map((l) => l.map(() => 0)), parts = []; let even = true;
      for (const p of asked) { const [u, v] = p.ij.map((n, c) => { const k = ends[c].findIndex((end) => (n - least[c] + 0.5) / span[c] < end); return k < 0 ? grid[c] - 1 : k; }); pieces[u + grid[0] * v].push(p); }
      pieces.forEach((l, m) => {
        if (!l.length) return;
        const first = l[l.length >> 1], near = nearestTo(first.s, cell), as = turned(first.s, first.turn), box = [Infinity, Infinity, -Infinity, -Infinity]; let needs = 0;
        // (each place stands for what lies round it, halfway to the next; at the pane's own edge there is no more)
        for (const p of l) { const q = as(near(p.s)); needs = Math.max(needs, p.needs); for (const c of [0, 1]) { const pad = p.ij[c] % [nx, ny][c] ? hop * p.wide : 0; box[c] = Math.min(box[c], q[c] - pad); box[c + 2] = Math.max(box[c + 2], q[c] + pad); } }
        const sides = [0, 1].map((c) => box[c + 2] - box[c]), half = Math.max(...sides) / 2;
        [m % grid[0], Math.floor(m / grid[0])].forEach((n, c) => { asks[c][n] = Math.max(asks[c][n], (sides[c] * needs) / (2 * WORN[0])); });
        const k = Math.max(needs, Math.min(first.soft, WORN[0] / half / FREE)); even &&= k < 1.001 * UNEVEN * Math.min(...l.map((p) => p.soft));
        parts.push({ at: turned([0, 0], -first.turn)([0, 1].map((c) => (box[c] + box[c + 2]) / 2)).map((v, c) => v + first.s[c]), turn: first.turn, sides: sides.map((v) => v / 2), k });
      });
      if (asks.flat().every((v) => v <= 1)) return even ? parts : null;
      if (asks.some((l) => l.reduce((a, b) => a + b) > 1.1 * l.length)) return null;
      shares.forEach((l, c) => { const now = l.map((v, n) => v / Math.sqrt(Math.max(0.3, asks[c][n]))), sum = now.reduce((a, b) => a + b); shares[c] = now.map((v) => v / sum); });
    }
    return null;
  }
  /**
   * Parts for all the places of `list`, `many` at the most: { parts, left: those that none is for }. most: so many of the screen's px to one of theirs at any place, and no more than it has now, if that is not fewer than `least`. Where the pane's own pieces do not do, as with a tile that every copy wears, whose places are seen at several of the pane: of the parts that the
   * place that needs most and a few others ask for, the one with the most in it, again and again.
   */
  function* planned(list, most, least, many) {
    const parts = [];
    let left = list.map((p) => ({ ...p, needs: p.soft / Math.max(least, Math.min(most, p.had)) }));
    for (const grid of PIECES) { yield* rest(); const all = grid[0] * grid[1] <= many && abreast(left, grid); if (all) return { parts: all, left: [] }; }
    while (left.length && parts.length < many) {
      left.sort((a, b) => b.needs - a.needs);
      const each = Math.ceil(left.length / TRIED); let part = null;
      for (let i = 0; i < left.length; i += each) { yield* rest(); const one = partFor(left[i], left); if (!(part?.has >= one.has)) part = one; }
      const has = holds(part);
      parts.push(part); left = left.filter((p) => !has(p));
    }
    return { parts, left };
  }
  /** As fine as may be, where so many parts do for that. */
  function* finest(list, room) {
    let plan = yield* planned(list, FINE, 1, Math.min(room, Math.floor(SEVERAL * (LARGEST / size) ** 2)));
    for (const least of [1, FINE, SOFT, MOST]) if (plan.left.length) plan = yield* planned(list, MOST, least, room);
    return plan;
  }
  /**
   * A ball that is turned shows two sheets, the near half of it and, through where nothing lies there, the far one from within. Each is a picture of its own in the pane, and they lie apart in the picture that both are read off. So the outside
   * has its parts as if it were alone, and the inside what is left of those, for what they have not. (Of copies that are all alike they have most of it: the two sheets are read off one tile then.) Where too few are left for that, as with a
   * ball that is brought near, the outside makes do with so many of them that the fewest places of the pane have none.
   */
  function* both(room) {
    const [front, back] = [false, true].map((within) => places.filter((p) => p.within === within)), out = yield* finest(front, room);
    if (!back.length) return out.parts;
    const beyond = ({ parts }) => { const has = parts.map(holds); return back.filter((p) => !has.some((h) => h({ ...p, needs: p.soft / Math.min(MOST, Math.max(1, p.had)) }))); };
    let within = yield* finest(beyond(out), room - out.parts.length), least = 0.8 * (out.left.length + within.left.length), few = 0;
    // (with fewer parts the outside leaves out more: once that alone is as much as the best way leaves out in all, no other one is thought out. It is done a few ms in each turn of the page, and until the plan stands all of the ball is soft)
    for (let n = out.parts.length - 1; within.left.length && n > 0; n--) {
      const less = yield* planned(front, MOST, MOST, n);
      if (less.left.length >= least) break;
      const left = less.left.length + (yield* planned(beyond(less), MOST, MOST, room - less.parts.length)).left.length;
      if (left < least) { least = left; few = n; }
    }
    if (!few) return [...out.parts, ...within.parts];
    const less = yield* finest(front, few);
    return [...less.parts, ...(yield* finest(beyond(less), room - less.parts.length)).parts];
  }
  const chosen = yield* both(PARTS);
  // (one part has all of what is painted for it. Of several each keeps what is asked of it, and a border: until Fri 25 Dec 2026 they were all as large as the largest, and square, a third of it for nothing)
  const parts = chosen.sort((a, b) => b.k - a.k), laid = unsheared(cell) || [1, 0, 0, 1], [a, b, c, d] = laid;
  return parts.map(({ at, k, turn, sides }) => { const as = turned([0, 0], turn), room = bordered(sides).map((v) => (parts.length > 1 ? Math.ceil(size * Math.min(1, Math.max(LEAST, (v * k) / WORN[0]))) / size : 1)); return { at, k, turn, room, mid: unlaid(laid, at), by: [...as([a, b]), ...as([c, d])].map((v, i) => (v * k) / room[i % 2]), ...(ends && { ends }) }; });
}

/** So wide and so high a texture may be on every card, px. */
const WIDEST = 8192;
export function packed(parts, size) {
  const all = parts.map(({ room }) => room.map((r) => Math.round(size * r))), rows = all.map((_, i) => i).sort((a, b) => all[b][1] - all[a][1]); let best = null, line = 0;
  // (in rows as long as the first one of them, the first two …: the way that comes to the fewest px)
  for (const first of rows) {
    line += all[first][0]; const at = []; let x = 0, y = 0, high = 0, wide = 0;
    for (const i of rows) { const [w, h] = all[i]; if (x && x + w > line) { x = 0; y += high; high = 0; } at[i] = [x, y, w, h]; x += w; wide = Math.max(wide, x); high = Math.max(high, h); }
    if (!best || Math.max(best.wide, best.high) > WIDEST || (Math.max(wide, y + high) <= WIDEST && wide * (y + high) < best.wide * best.high)) best = { wide, high: y + high, at };
  }
  return best;
}

/**
 * Toward the rim of the disc such a part gives way to the picture itself, between two places that lie so far from the picture's middle, of its side; null: nowhere. to: how far out the part has its print whole (disc.js, wholeTo). The folding
 * painter has the print of a picture to the very rim, and the strands' painter, whose a part of it may be, lets go of it before that: in a strip there the smallest Pebbles of 3333 were gone as its part came. (Found Fri 25 Dec 2026)
 */
export const endsOf = ({ lens = 1, pole = 1 }, to) => (to < Infinity ? [to - GIVES, to].map((d) => 0.47 * lens * Math.tanh(pole ? d / 2 : d)) : null);
