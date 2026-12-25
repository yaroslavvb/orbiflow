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
//
// And whatever picture it wears, a hand may bring it so near that one of the picture's px covers four and eight of the screen's. Then, once it rests, the parts of that picture that the pane shows are painted once
// more, each so many times finer (torus-print.js, paintParts), and read in its place where they reach (gl3-printed.js, finely). They are parts of the same picture, by the same painter: nothing in it lies elsewhere or is of
// another width. One part is enough mostly. Where copies meet that are read off the tile's own ink, each corner of the tile that comes there is another place of the picture; and in the disc a place far out in the tile
// has few px, and wants a part of its own.
//
//   finerParts(frame, pane, { size, had })   -> [{ at, k, turn, room, mid, by }], none where the picture is fine enough, and `had` itself where those do
//        frame      what the stage is told of it (torus-print.js, updateRoll);   pane: { width, height, openW }, CSS px, and density: the screen's px to one of them
//        size       the side of the picture it wears, px, and of each part;   had: those that are worn
//        at, k      the place that the part has in its middle, of the painted picture's side (0..1, from the upper left corner), and how many times finer it is painted
//        turn       and turned by how much, with the clock, for the picture lies turned on the screen and a part is square;   room: so much of what is painted then is kept, each way
//        mid, by    for the card: the same place in the picture as it is worn, and from there (by columns) to the part, of its own side
//   endsOf(cell, to)           where such a part gives way to the picture itself toward the disc's rim
//   finerAt(parts, cell, at)   how many times finer that picture is seen at a place of it, for those parts

import { meshOff } from './open-landed.js';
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

// ---- finer, at rest
/** So many of the screen's px to one of the picture's nobody calls soft; and a part of it has no more than this at any place of it that is seen. */
const SOFT = 1.3, MOST = 1.6;
/** The places of the pane that are asked stand so far apart, CSS px. */
const APART = 44;
/** And where one covers so many, at zoom 1, the pattern stands on edge: at the rim of a globe's picture. No part is fine enough there, and what is seen of it is a hair wide. */
const STEEP = 6;
/** No more parts than this: of the largest, 22 MB to each on the card. */
export const PARTS = 6;
/** By a part's border the picture itself comes in again, from here on and all of it there, of the part's side from its middle (gl3-printed.js, finely): so no place lies there that is seen as the part is chosen. */
export const WORN = Object.freeze([0.46, 0.49]);
/** A part goes on beyond what is seen of it by so much of that, for the hand's next stroke; and so many places are asked which part they want before one is taken. */
const FREE = 1.25, TRIED = 5;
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
  const plane = PLANES[kappa], { lies, reach } = tileOf(flat, kappa), out = [];
  for (let i = 0; i < copies.count; i++) { const M = i ? copies.at(i, made) : I3; if (M) out.push({ i, back: inv3(M), mid: plane.unit(apply(M, [0, 0, 1])) }); if (!made) break; }
  const placeOf = (back, y) => {
    const q = apply(back, y), d = kappa ? q[2] * q[2] + kappa * (-q[0] * q[0] - q[1] * q[1]) : 0;
    if (!kappa) return [q[0] / q[2], q[1] / q[2], 1];
    if (!(d > 0) || (kappa > 0 && !(q[2] > 0))) return null;
    const k = 1 / Math.sqrt(d); return q.map((v) => v * k);
  };
  return Object.assign((y) => {
    for (const { i, back, mid } of out) {
      if (plane.dist(mid, y) > 1.05 * reach) continue;
      const x = placeOf(back, y);
      if (!x) continue;
      const [u, v] = kappa > 0 ? [x[0] / x[2], x[1] / x[2]] : plane.flat(x);
      if (lies(u, v)) return { i, x, back };
    }
    return null;
  }, { placeOf });
}

/**
 * A picture of the pattern's repeat is worn as a square, and painted as it lies in the plane (torus-print.js, cellOf): from the one to the other, about the middle of each, by columns; none where the two are one. cell.fit: so much
 * of the painted picture's side a unit of the plane has.
 */
const unsheared = ({ basis, fit }) => (basis ? basis.map((v) => v * fit) : null);
const linear = ([a, b, c, d], [x, y]) => [a * x + c * y, b * x + d * y];
const unlaid = ([a, b, c, d], [u, v]) => { const det = a * d - b * c, x = u - 0.5, y = v - 0.5; return [0.5 + (d * x - c * y) / det, 0.5 + (a * y - b * x) / det]; };
/**
 * Where the places of the pane are read, in the picture as it is painted: (gx, gy), of the pane from its middle (-1..1, up) -> { s, worn, soft, wide, turn }: the place there, and the same in the picture as it is worn; how many of the
 * screen's px one of the picture's covers; how much of its side a px of the screen has; and which way a row of the screen goes there. null: nothing of the picture is seen there. lies: how the sheet lies, where that is known
 */
export function sightOf(frame, { width, height, openW, density, lies = null }, size) {
  const { shape, cell, tile } = frame, f = lies ?? printFrame({ ...frame, tile: tile || 1e-9 }, width, height, openW), { kappa, pole } = f, plane = PLANES[kappa], made = f.disc ? Math.min(1, tile / LANDS[kappa]) : tile;
  // (as the card has them: gl3-printed.js, tiles. In the disc the copies that have come to rest are read where they lie; of those on their way, where all are alike, each off one and the same)
  const { copies } = shape, ink = shape.alike?.() ? (frame.hand && kappa > 0 ? inkOf(shape.view, copies) : copies.at(0, 1)) : null, rest = cell.own || meshOff(f.camera, (f.x * width * density) / 2) ? 0 : shape.landed?.at(made).count ?? 0;
  const on = f.full ? null : copyAt(shape, kappa, made), sides = unsheared(cell), back = f.full ? f.read : plane.inv(f.camera);
  /** (of the whole sheet the place where it is read, and else the one of the tile's own plane) */
  const there = (gx, gy) => {
    const u = (gx - f.shift[0]) / f.x, v = (gy - f.shift[1]) / f.y, s = u * u + v * v;
    return kappa && s >= 0.9999 ? null : apply(back, kappa > 0 ? plane.lift(...(pole ? [u, v] : ((k) => [u * k, v * k])(1 / (1 + Math.sqrt(1 - s))))) : kappa ? [u, v, Math.sqrt(1 - s)] : [u, v, 1]);
  };
  /** (as the pass reads it: gl3-printed.js, sampleAt) */
  const read = (q) => {
    if (!kappa) return sides ? linear(sides, [q[0] / q[2] - 0.5, q[1] / q[2] - 0.5]).map((v) => v + 0.5) : [q[0] / q[2], q[1] / q[2]];
    let [a, b] = plane.flat(plane.unit(q)), r = a * a + b * b, k = 0.47 * (cell.lens || 1);
    if (cell.pole === 0) k *= 2 / (1 + r);
    if (cell.reach > 0 && r > 1e-12) { r = Math.sqrt(r); k *= Math.min(1, (2 * Math.atanh(Math.min(0.99999, r))) / cell.reach) / r; }
    if (cell.even) k /= Math.sqrt(1 + r);
    return [0.5 + k * a, 0.5 - k * b];
  };
  return (gx, gy) => {
    const y = there(gx, gy), at = y && !f.full ? on(y) : null;
    if (!y || !(f.full || at)) return null;
    const M = at && mul(shape.view, (at.i < rest ? null : ink) ?? copies.at(at.i, 1)), of = (p) => { const x = p && at ? on.placeOf(at.back, p) : p; return x && read(M ? apply(M, x) : x); };
    // (by a step of the screen's px each way: the shorter of the two ways that a px can be in the picture, and the longer)
    const px = 2 / (width * density), py = 2 / (height * density), s = of(y), a = of(there(gx + px, gy)), b = of(there(gx, gy + py)) ?? of(there(gx, gy - py));
    if (!s || !a || !b) return null;
    const ax = a[0] - s[0], ay = a[1] - s[1], bx = b[0] - s[0], by = b[1] - s[1], sum = ax * ax + ay * ay + bx * bx + by * by, det = ax * by - ay * bx, root = Math.sqrt(Math.max(0, sum * sum - 4 * det * det));
    return { s, worn: sides ? unlaid(sides, s) : s, soft: 1 / (size * Math.sqrt(Math.max(1e-30, (sum - root) / 2))), wide: Math.sqrt((sum + root) / 2), turn: Math.atan2(ay, ax) };
  };
}

/** That picture begins again beside itself, and a place of it is as good a repeat on: the one nearest to c. (Not across a strip, nor round a rosette) */
function nearestTo(c, cell) {
  const sides = unsheared(cell);
  if (!sides) return (s) => s;
  const [a, b, d, e] = sides, det = a * e - b * d, [endsU, endsV] = cell.ends || [0, 0];
  return ([x, y]) => { const dx = x - c[0], dy = y - c[1], u = endsU ? 0 : Math.round((e * dx - d * dy) / det), v = endsV ? 0 : Math.round((a * dy - b * dx) / det); return u || v ? [x - u * a - v * d, y - u * b - v * e] : [x, y]; };
}

/** The place s as it lies about `at` once the picture is turned back by that angle. (With the clock: down is the picture's second way) */
const turned = (at, by) => { const c = Math.cos(by), n = Math.sin(by); return ([x, y]) => [c * (x - at[0]) + n * (y - at[1]), c * (y - at[1]) - n * (x - at[0])]; };

export function finerParts(frame, pane, { size, had = [] }) {
  const { cell } = frame, look = sightOf(frame, pane, size), nx = Math.ceil(pane.width / APART), ny = Math.ceil(pane.height / APART), hop = 0.5 * pane.density * Math.max(pane.width / nx, pane.height / ny);
  let left = [];
  for (let i = 0; i <= nx; i++) for (let j = 0; j <= ny; j++) { const p = look(-1 + (2 * i) / nx, -1 + (2 * j) / ny); if (p?.soft > SOFT && p.soft < STEEP * Math.max(1, frame.zoom)) left.push(p); }
  /** Is the place p seen well in that part? */
  const holds = ({ at, k, room, turn }) => { const near = nearestTo(at, cell), as = turned(at, turn), least = (WORN[0] * room) / k; return ({ s, soft }) => soft < 1.001 * MOST * k && as(near(s)).every((v) => Math.abs(v) < 1.001 * least); };
  if (had.length && left.every((p) => had.some((part) => holds(part)(p)))) return left.length ? had : [];
  const parts = [];
  /** The part that a place asks for: fine enough for it, it is so wide, and stands where it takes in the most of the others that ask for no more. (Told from that place, and turned as the screen lies there. Each place stands for what lies round it, halfway to the next) */
  function partFor(first) {
    const { turn } = first, near = nearestTo(first.s, cell), as = turned(first.s, turn), reach = (2 * WORN[0] * MOST) / first.soft, beside = [];
    for (const { s, soft, wide } of left) { if (soft > first.soft) continue; const [x, y] = as(near(s)), pad = hop * wide; if (Math.abs(x) < reach && Math.abs(y) < reach) beside.push([x - pad, y - pad, x + pad, y + pad]); }
    const most = -hop * first.wide, edges = (c) => { const l = [...new Set(beside.map((q) => Math.min(q[c], most)))].sort((a, b) => a - b); return l.filter((_, i) => i % Math.ceil(l.length / 8) === 0 || i === l.length - 1); };
    let has = 0, box = null;
    for (const x of edges(0)) for (const y of edges(1)) {
      if (x + reach < -most || y + reach < -most) continue;
      const inside = beside.filter((q) => q[0] >= x && q[1] >= y && q[2] <= x + reach && q[3] <= y + reach);
      if (inside.length > has) { has = inside.length; box = [0, 1].map((c) => [Math.min(...inside.map((q) => q[c])), Math.max(...inside.map((q) => q[c + 2]))]); }
    }
    box ??= [[most, -most], [most, -most]];
    const at = turned([0, 0], -turn)(box.map(([a, b]) => (a + b) / 2)).map((v, c) => v + first.s[c]), half = Math.max(...box.map(([a, b]) => (b - a) / 2));
    // (as fine as the screen, with room round it for the hand's next stroke, and never coarser than it has to be)
    return { has, at, turn, half, room: 1, k: Math.max(first.soft / MOST, Math.min(first.soft, WORN[0] / half / FREE)) };
  }
  while (left.length && parts.length < PARTS) {
    // (of the parts that the softest place and a few others ask for, the one with the most in it)
    left.sort((a, b) => b.soft - a.soft);
    const part = left.filter((_, i) => i % Math.ceil(left.length / TRIED) === 0).map(partFor).reduce((a, b) => (b.has > a.has ? b : a)), has = holds(part);
    parts.push(part); left = left.filter((p) => !has(p));
  }
  // (one part has all of what is painted for it. Of several each keeps what is seen, and a border: they lie side by side in one texture)
  const room = parts.length > 1 ? Math.min(1, Math.max(...parts.map(({ k, half }) => (FREE * half * k) / WORN[0]))) : 1, sides = unsheared(cell) || [1, 0, 0, 1], [a, b, c, d] = sides;
  return parts.map(({ at, k, turn }) => { const as = turned([0, 0], turn); return { at, k, turn, room, mid: unlaid(sides, at), by: [...as([a, b]), ...as([c, d])].map((v) => (v * k) / room) }; });
}

/**
 * Toward the rim of the disc such a part gives way to the picture itself, between two places that lie so far from the picture's middle, of its side; null: nowhere. to: how far out the part has its print whole (disc.js, wholeTo). The folding
 * painter has the print of a picture to the very rim, and the strands' painter, whose a part of it may be, lets go of it before that: in a strip there the smallest Pebbles of 3333 were gone as its part came. (Found Fri 25 Dec 2026)
 */
export const endsOf = ({ lens = 1, pole = 1 }, to) => (to < Infinity ? [to - GIVES, to].map((d) => 0.47 * lens * Math.tanh(pole ? d / 2 : d)) : null);

/** How many times finer the picture is seen at the place `at` of it, as it is worn, for the parts that are worn over it (as the card reads them: gl3-printed.js, finely). 1: none reaches there. */
export function finerAt(parts, cell, at) {
  const [endsU, endsV] = cell?.ends || [0, 0], again = cell?.inverse ? [!endsU, !endsV] : [];
  let k = 1;
  for (const part of parts || []) {
    const [x, y] = at.map((v, i) => { const d = v - part.mid[i]; return again[i] ? d - Math.round(d) : d; }), [a, b, c, d] = part.by;
    if (Math.max(Math.abs(a * x + c * y), Math.abs(b * x + d * y)) < WORN[0]) k = Math.max(k, part.k);
  }
  return k;
}
