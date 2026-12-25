// open-wall.js — how far a hand may take what Unfold has laid open (page-open-hand.js). Pure: no DOM, no GL.
//
// What lies open stays in sight: some of the tile, or of its copies as far as they are out, lies near the middle of the pane. (Until the night of Thu 24 Dec 2026 one swipe at an ordinary pace, whose run goes 600 px on,
// left nothing in the pane.)
//
//   wallOf(shape, tile, now, own, given, pane)  { back, over, room, out }: how much farther a hand may take it, and what is wanting where it has gone too far

import { LANDS } from './printed-unfold.js';
import { I3, PLANES, apply } from './three-planes.js';

/**
 * In the hyperbolic plane a hand takes the picture no farther than so: the copies that are gathered round the middle of the pane fill it out to seven units from the tile, and half of it at ten (open-copies.js, about). A
 * little farther on the numbers give out. (Two strong swipes, and nothing was left of it)
 */
const MOST = 7;
/** And no farther than so while the copies come, though a cusp's needle goes deeper; nor farther round the globe than to its rim, as it is seen from its middle. */
const NEEDLE = 4, ROUND = 6;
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
 * The lines round the tile and those of its copies that are out: [a, b, c], and a place [x, y, z] of the tile's plane is beyond one by as much as a x + b y - c z says (AWAY). A copy comes out from under the one that it
 * grows from, so none of it comes at a stroke.
 */
function linesRound(shape, tile, kappa) {
  const { copies } = shape;
  if (round.copies === copies && round.tile === tile) return round;
  const { corners } = tileOf(shape, kappa), points = [], share = kappa ? tile / LANDS[kappa] : tile, most = EIGHT.map(() => [-Infinity, null]);
  const put = (p) => { const q = flatly(kappa, p); if (!(Math.abs(q[0]) + Math.abs(q[1]) < Infinity)) return; points.push(q); EIGHT.forEach(([a, b], i) => { const d = a * q[0] + b * q[1]; if (d > most[i][0]) most[i] = [d, q]; }); };
  corners.forEach(put);
  if (tile > 0) for (let i = 1; i < copies.count; i++) { const g = copies.at(i, share); if (g) for (const p of corners) put(apply(g, p)); }
  // (most of them lie between the eight that are farthest to the eight sides)
  const eight = linesOf(roundOf(most.map(([, q]) => q)));
  const ring = roundOf(points.filter(([x, y]) => eight.some(([a, b, c]) => a * x + b * y > c - 1e-9))), lines = linesOf(ring), long = ([a, b, c]) => Math.sqrt(a * a + b * b - kappa * c * c);
  // (ends: their corners, but for those at infinity)
  return (round = { copies, tile, ends: ring.filter(([x, y]) => kappa <= 0 || x * x + y * y < 1 - 1e-9).map(([x, y]) => PLANES[kappa].unit([x, y, 1])), lines: lines.filter((l) => long(l) > 1e-12).map((l) => l.map((v) => v / long(l))), covered: kappa < 0 ? coveredBy(copies, share) : 0 });
}
const EIGHT = Array.from({ length: 8 }, (_, i) => [Math.cos((i * Math.PI) / 4), Math.sin((i * Math.PI) / 4)]);
/** The lines through each two that follow one another: a x + b y is c on them, and more beyond. */
const linesOf = (round) => round.map((p, i) => { const q = round[(i + 1) % round.length], a = q[1] - p[1], b = p[0] - q[0]; return [a, b, a * p[0] + b * p[1]]; });
/** Of the globe, on which they come to the far side at last, how far round the tile's middle all of it is covered by then: as a turn of them comes it is the more, evenly. */
const coveredBy = ({ steps, cover }, share) => steps.reduce(([far, was], { t0, t1 }) => { const now = cover(t1); return [far + (now - was) * Math.max(0, Math.min(1, (share - t0) / (t1 - t0))), now]; }, [cover(0), cover(0)])[0];

/** How far a place is beyond a line, by what a x + b y - c z comes to there; and how far along and how far aside a place is that lies so far away. */
const AWAY = { 1: Math.asinh, 0: (s) => s, [-1]: (s) => Math.asin(Math.max(-1, Math.min(1, s))) }, ALONG = { 1: [Math.cosh, Math.sinh], 0: [() => 1, (d) => d], [-1]: [Math.cos, Math.sin] };
const past = ([a, b, c], [x, y, z]) => a * x + b * y - c * z;
/** A place of the plane, made one again to the last digit. (In the hyperbolic plane by its first two, which say all of it: a stroke by the rim of a disc that is drawn back goes twelve units, and there three great numbers made no place at all) */
const placed = (plane, v) => (plane.kappa > 0 ? [v[0], v[1], Math.hypot(1, v[0], v[1])] : plane.unit(v));
/** Square to the line from a place, to where it is d beyond that. */
function squareTo(plane, line, p, d) {
  const { kappa } = plane, [a, b, c] = line, s = past(line, p), n = [a, b, kappa * c], foot = placed(plane, p.map((v, i) => (v - s * n[i]) / Math.sqrt(1 + kappa * s * s))), [far, on] = ALONG[kappa];
  return foot.map((v, i) => v * far(d) + n[i] * on(d));
}
/** So far from the pane's middle the nearest of what is open may lie, of half the pane's shorter side: less in the disc, where a tile is the smaller the farther out it lies. And no farther out there, or on the globe, than so much of the radius. */
export const SIGHT = Object.freeze({ 1: 0.42, 0: 0.6, [-1]: 0.6 });
const BOUND = 0.6;
/** Where the disc or the globe stands aside of the pane's middle, for he has drawn it back or brought it near about some place, that middle is looked for no farther from its own than so much of its radius, unless the whole pane lies farther out. */
const ASIDE = 0.5;
/**
 * What lies open stays in sight: some of the tile, or of its copies as far as they are out, lies within SIGHT of the pane's middle. (One swipe at an ordinary pace, whose run goes 600 px on, had left nothing in the pane. Then that
 * middle had to lie on what is open, for four hours of Fri 25 Dec 2026: ∗442, ∗632 and three more, whose tile has it on a side as it opens, went next to nowhere one way; and with the disc drawn back about a place aside of it, that
 * middle lay beyond the rim, and the picture was thrown there from under the fingers.) Once they are all out there is more room with each step of the way that is left, and on the plane no end of it. What stands beyond is brought in the shortest way, so that a hand which pushes against the wall
 * goes on along it: brought in toward the tile's middle, which on ∗442 and ∗632 lies on a side, the picture leapt by eighteen times the hand's step.
 *   now, own   the frames of the picture (printed-unfold.js, printFrame): as it stands, and as it would with no hand in it, by which the middle of the pane is known
 *   back       the motion that is wanting, in the Pattern's own frame; null where nothing is
 *   over       how far it stands beyond that, in the plane's own unit;   given: so far it may (a hand that takes hold of it on its way home, from beyond)
 *   pane       half the shorter side of the pane, as far as it is clear, of the picture's radius, or of the unit that the plane is drawn in
 *   room, out  how far a hand may still take it, of half the picture's width as it is in the middle, and which way that is on the screen: the way that the tile goes from there
 */
export function wallOf(shape, tile, now, own, given = 0, pane = 1) {
  const kappa = shape.kappa ?? 0, plane = PLANES[kappa], half = kappa > 0 && now.pole ? 0.5 : kappa ? 1 : Math.hypot(now.camera[0], now.camera[3]), all = LANDS[kappa];
  const p = [(own.shift[0] - now.shift[0]) / now.x, (own.shift[1] - now.shift[1]) / now.y], r = Math.hypot(...p), much = SIGHT[kappa] * pane, off = kappa ? Math.min(r, RIM, Math.max(ASIDE, r - much)) : r, k = r > 0 ? off / r : 1, [x, y] = [p[0] * k, p[1] * k];
  // sight: that length in the plane's own unit, from there toward the middle of the disc or the globe, and over it
  const deep = (s) => (kappa > 0 ? (now.pole ? 2 : 1) * Math.atanh(s) : Math.asin(s)), sight = kappa ? deep(off) - deep(Math.max(-BOUND, off - much)) : much / half;
  const at = !kappa ? [x, y, 1] : kappa < 0 ? [x, y, Math.sqrt(1 - x * x - y * y)] : now.pole ? plane.lift(x, y) : plane.unit([x, y, 1]);
  // (the plane is covered)
  if (!kappa && tile >= all) return { back: null, over: 0, out: [1, 0], room: Infinity };
  // (a frieze goes along its strip alone, which is level in the picture: how high it stands is nobody's hand's)
  const [c0, c1] = now.camera, strip = !kappa && shape.fades ? [c0 / Math.hypot(c0, c1), c1 / Math.hypot(c0, c1)] : null, { mid } = tileOf(shape, kappa), from = [...mid, 1], round = linesRound(shape, Math.min(tile, all), kappa), lines = strip ? round.lines.filter(([a, b]) => Math.abs(a * strip[0] + b * strip[1]) > 0.2) : round.lines;
  const placeAt = (camera, at) => { const [x, y, z] = placed(plane, apply(plane.inv(camera), at)), t = strip && (x - mid[0]) * strip[0] + (y - mid[1]) * strip[1]; return strip ? [mid[0] + t * strip[0], mid[1] + t * strip[1], 1] : [x, y, z]; };
  /** So far on the way from one place to another. */
  const onWay = (p, q, d) => { const T = plane.toOrigin(p), [x, y] = apply(T, q), h = Math.hypot(x, y), [a, b] = h > 1e-12 ? [x / h, y / h] : [1, 0], [far, on] = ALONG[kappa]; return apply(plane.inv(T), [a * on(d), b * on(d), far(d)]); };
  // lets: so far beyond the lines, and farther once all are out;  most: and from the tile's middle;  free: so far from there at any rate. (The eye's own way may lead farther: to a copy that has the tile's colours)
  const here = placeAt(now.camera, at), d = plane.dist(from, here), left = all < 1 ? 1 - Math.max(0, Math.min(1, (tile - all) / (1 - all))) : 1, lets = Math.max(sight, (1 - left) * MOST), most = kappa > 0 ? NEEDLE * left + MOST * (1 - left) : Infinity, free = Math.max(round.covered, plane.dist(from, placeAt(own.camera, [0, 0, 1])));
  /** The line that it is the farthest beyond, or the nearest to. */
  const farthest = lines.reduce((most, line) => { const by = past(line, here); return by > most.by ? { line, by } : most; }, { line: null, by: -Infinity });
  /** The nearest place between the lines: on one of them, or at a corner of theirs. */
  function between() {
    if (strip) {
      let [low, high] = [-Infinity, Infinity];
      for (const [a, b, c] of lines) { const by = a * strip[0] + b * strip[1], t = (c - a * here[0] - b * here[1]) / by; if (by > 0) high = Math.min(high, t); else low = Math.max(low, t); }
      const t = Math.min(high, Math.max(low, 0));
      return t ? [here[0] + t * strip[0], here[1] + t * strip[1], 1] : here;
    }
    if (!(farthest.by > 0)) return here;
    const feet = lines.filter((l) => past(l, here) > 0).map((l) => [l, squareTo(plane, l, here, 0)]).filter(([l, q]) => lines.every((m) => m === l || past(m, q) < 1e-9)).map(([, q]) => q);
    return [...feet, ...round.ends].reduce(([best, least], q) => { const e = plane.dist(here, q); return e < least ? [q, e] : [best, least]; }, [from, d])[0];
  }
  /** The nearest place where it stays in sight. */
  function nearest() {
    if (d <= free + LEAST) return here;
    const near = between();
    let q = plane.dist(here, near) > lets + LEAST ? onWay(near, here, lets) : here;
    if (plane.dist(from, q) > most + LEAST) q = onWay(from, q, most);
    const other = free > 0 ? onWay(from, here, free) : q;
    return plane.dist(here, other) < plane.dist(here, q) ? other : q;
  }
  const to = nearest(), over = to === here ? 0 : plane.dist(here, to), { room, out } = roomLeft();
  function roomLeft() {
    const far = AWAY[kappa](farthest.by);
    let near = most - d, by = null;
    if (lets - far < near) { near = lets - far; by = farthest.line; }
    if (free - d > near) { near = free - d; by = null; }
    // (by which way the pane's middle leaves what is open: the tile goes the other way)
    const q = apply(now.camera, by ? squareTo(plane, by, here, far + 0.1) : onWay(from, here, d + 0.1)), [ox, oy] = kappa ? apply(plane.toOrigin(at), placed(plane, q)) : [q[0] - at[0], q[1] - at[1]], o = Math.hypot(ox, oy) || 1;
    return { room: Math.max(0, near) * now.x * half, out: [-ox / o, oy / o] };
  }
  if (!(over > given + LEAST)) return { back: null, over, out, room };
  const stays = placed(plane, apply(now.camera, given > 0 ? onWay(to, here, given) : to));
  // (in the hyperbolic plane the Pattern's places are past the rest of the eye's own way; and each is made a place again to the last digit: by what was wanting to that the hand's part and the Pattern parted, a px in
  // ten strokes)
  const [p0, p1] = now.left ? [stays, at].map((q) => placed(plane, apply(plane.inv(now.left), q))) : [stays, at];
  return { back: kappa ? straight(plane, p0, p1) : [1, 0, (at[0] - stays[0]) / now.step, 0, 1, strip ? 0 : (at[1] - stays[1]) / now.step, 0, 0, 1], over, out, room: 0 };
}
/** The last place by the rim, of its radius; and so little more than the most is what the numbers make of it, a two-hundredth of a px. */
const RIM = 0.98, LEAST = 1e-5;
/** The motion that takes p to q the straight way. (By what the two come to together: made of the half turns about p and about the place in their middle it had six digits left by the disc's rim) */
function straight({ kappa }, p, q) {
  const J = kappa > 0 ? [1, 1, -1] : [1, 1, 1], sum = p.map((v, i) => v + q[i]), k = 2 + (kappa * p.reduce((s, v, i) => s + J[i] * (v - q[i]) ** 2, 0)) / 2;
  return I3.map((e, i) => { const r = Math.floor(i / 3), c = i % 3; return e + kappa * J[c] * ((sum[r] * sum[c]) / k - 2 * q[r] * p[c]); });
}
