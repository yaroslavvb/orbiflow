// open-wall.js — how far what Unfold has laid open may be thrown (page-open-hand.js). Pure: no DOM, no GL.
//
// What a hand holds is under the hand, and so in the pane: as long as it is held the picture goes where the hand takes it. But what is thrown, or slid by two fingers on a trackpad, or let go of somewhere, stays in
// sight: some of the tile, or of its copies that have come to rest, lies near the middle of the pane (SIGHT), and of the disc, if that stands aside; or half of it is in the pane still (HALF).
// (Until the night of Thu 24 Dec 2026 one swipe at an ordinary pace, whose run goes 600 px on, left nothing in the pane. Until Fri 25 Dec what the pane has in its middle had to be the tile, under a hand that held it
// too. Then two fingers that drew the picture back at the side lost it by up to 360 px, for the disc was not in the pane's middle any more; a finger that came to the disc's rim had the picture whirl; and on ∗442,
// whose tile has the pane's middle on its side, a drag one way did nothing. And until Mon 28 Dec 2026 a small tile stopped with nearly all of it in the pane: ∗237 on his laptop after 462 px of a slide, with 98 % of it there, and
// ∗632 with 78 %. What came to rest near the pane's middle was its nearest place, and that is no more of a small tile than its rim. Half-way to the pattern a slide ended four units from the tile that had opened, with up to all of the
// disc full of its copies still. A bound of our own is felt as a hand that is stuck)
//
// So on the plane and on the hyperbolic plane, which go on without end, and what is lost there is lost. A ball has no wall. It goes round, from every place and over its poles, as the Pattern's globe does, and what lies open on its
// far side is seen from within. (His note of Sun 27 Dec 2026, 20:31, of ∗332 half open: "navigation seems stuck sometimes. Like, if I'm rotating up, I'm not able to do it from all orientations, so navigation seems to be
// different than navigation in the regular ball view of the pattern." Till then what is open was held within 37 degrees of the middle there, too: a swipe of 48 degrees went 3 to 48 of them, by where it began)
//
//   wallOf(shape, tile, now, own, pane, given)  { back, over, room(x, y) }: what is wanting where it has gone too far, and how much farther it may go some way; null: there is no wall, on a ball
//   isInSight(shape, tile, now)                 does the pane show as much of what is open as a look of the page's meter can tell from nothing?
//   ballInPane(shape, tile, now, pane)          of a ball: how much of what is open lies in the pane, in front or on the far side, 0 to 1
//   reachesFar(shape, tile, now)                of a ball: is anything open on its far side?

import { LANDS } from './printed-unfold.js';
import { I3, PLANES, apply, mul } from './three-planes.js';
import { cross3, dot3 } from './gl-math.js';

/**
 * So far from the pane's middle the nearest of what is open may come to rest, of half the pane's shorter side: less in the disc, where a tile is the smaller the farther out it lies (with 0.6 what lay open of 3333 ended after
 * strong flicks as a cluster of 160 px far to one side). And in a disc that is smaller than the pane no farther out than BOUND of its radius.
 */
export const SIGHT = Object.freeze({ 1: 0.42, 0: 0.6 });
const BOUND = 0.6;
/**
 * In the hyperbolic plane the middle of the picture goes no farther from the tile's than MOST by its nearest place: the copies that are gathered round it fill the disc out to seven units from the tile, and half of it at ten (open-copies.js,
 * about). While they come it is NEEDLE, though a cusp's needle goes deeper: by then that is a hair. Or it is as far as those that are out cover the plane all round the tile (nearRule, cover): with the end of that in the middle a quarter of the
 * disc is full at the least. (With MOST from the first copy on a slide among all the copies left a seventh of the disc full, in the middle of 288, where it had left seven tenths: tried and taken back, Mon 28 Dec 2026)
 */
const MOST = 7, NEEDLE = 4;
/**
 * Nothing is held while half of it is in the pane: of the px that would be there with the middle of all that lies open where one looks for it, as they are reckoned here (halfRule), so many are left where it is. By so many pieces that is
 * reckoned at the most: the more copies there are, the fewer has each, and at the least one. (A share under a half, for round pieces are a rough likeness: of 1,152 slides of the surfaces that they are the worst for, by a grid over the pane, 35
 * were held with over half of it there, and with 0.45 there were 88)
 */
const HALF = 0.36, PIECES = 800;
/** The globe is told as it is seen from its middle, on a flat glass: so far out that goes. */
const ROUND = 6;
/** The points that all the others lie between, going round to the left. */
function roundOf(points) {
  const all = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (list) => { const out = []; for (const p of list) { while (out.length > 1) { const [a, b] = out.slice(-2); if ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) > 0) break; out.pop(); } out.push(p); } return out.slice(0, -1); };
  return [...half(all), ...half(all.reverse())];
}
/** A place of the tile's plane in a picture in which each straight line is one: Klein's disc, the plane, the globe seen from its middle. */
const flatly = (kappa, [x, y, z]) => { const k = kappa > 0 ? 1 / z : kappa ? 1 / Math.max(z, Math.hypot(x, y) / ROUND) : 1; return [x * k, y * k]; };
/** The lines through each two that follow one another: a x + b y is c on them, and more beyond. */
const linesOf = (round) => round.map((p, i) => { const q = round[(i + 1) % round.length], a = q[1] - p[1], b = p[0] - q[0]; return [a, b, a * p[0] + b * p[1]]; });
/** Of a round of points what lies before the line a x + b y = c. */
function before(round, [a, b, c]) {
  const off = ([x, y]) => a * x + b * y - c, out = [];
  round.forEach((p, i) => { const q = round[(i + 1) % round.length], s = off(p), t = off(q); if (s <= 0) out.push(p); if (s * t < 0) out.push(p.map((v, k) => v + (s / (s - t)) * (q[k] - v))); });
  return out;
}

let known = { copies: null };
/**
 * The tile in its own plane: `round`, its corners as flatly has them; the lines that it lies between; `ends`, its corners but for those at infinity; its middle, and reach, how far from there it goes. backs: the motions that take each of its
 * copies onto it;  mids: where they have its middle;  sums: middleOf's;  short(deep): the same with what of it lies farther from its middle than that cut off, of the hyperbolic plane's
 */
function tileOf({ copies, flat, opens }, plane) {
  if (known.copies === copies) return known;
  const { kappa } = plane, all = copies.ring ?? Array.from({ length: flat.uv.length / 2 }, (_, i) => [flat.uv[2 * i], flat.uv[2 * i + 1], 1]), ring = roundOf(all.map((p) => flatly(kappa, p)).filter((q) => q.every(Number.isFinite))), long = ([a, b, c]) => Math.sqrt(a * a + b * b - kappa * c * c), mean = (k) => (Math.min(...ring.map((q) => q[k])) + Math.max(...ring.map((q) => q[k]))) / 2;
  const isBeyond = ([x, y], reach) => kappa > 0 && x * x + y * y >= Math.min(1 - 1e-9, reach * reach), told = (round) => ({ round, lines: linesOf(round).filter((l) => long(l) > 1e-12).map((l) => l.map((v) => v / long(l))), ends: round.filter((q) => !isBeyond(q, 1)).map(([x, y]) => plane.unit([x, y, 1])) });
  // (its places are told from its middle, those of the strip between two mirrors from a corner)
  const own = told(ring), mid = opens || kappa ? [0, 0, 1] : [mean(0), mean(1), 1], tile = known = { copies, plane, ...own, mid, reach: own.ends.length < ring.length ? Infinity : Math.max(...own.ends.map((p) => plane.dist(mid, p))), backs: [], mids: [], sums: [], short };
  let cut = { deep: NaN };
  function short(deep) {
    if (cut.deep !== deep) cut = { ...tile, deep, ...told(ring.filter((q) => isBeyond(q, Math.tanh(deep))).reduce((round, [x, y]) => { const l = Math.hypot(x, y); return before(round, [x / l, y / l, Math.tanh(deep)]); }, ring)) };
    return cut;
  }
  return tile;
}

/** Where copy i has the tile's middle. */
const midOf = ({ copies, mid, mids }, i) => (mids[i] ??= apply(copies.at(i, 1), mid));
/** How far a place is beyond a line, by what a x + b y - c z comes to there; and how far along and how far aside a place is that lies so far away. */
const AWAY = [(s) => s, Math.asinh], ALONG = [[() => 1, (d) => d], [Math.cosh, Math.sinh]];
const past = ([a, b, c], [x, y, z]) => a * x + b * y - c * z;
/**
 * So far on the way from one place to another. (Each is made a place again to its last digit first: one that was reckoned from ten units off is so to seven, and what was laid out from that ten units on had none left. A hand that let go there
 * was thrown to 1e153. Found Mon 28 Dec 2026)
 */
function onWay(plane, p, q, d) {
  const T = plane.toOrigin(plane.unit(p)), [x, y] = apply(T, q), h = Math.hypot(x, y), [a, b] = h > 1e-12 ? [x / h, y / h] : [1, 0], [far, on] = ALONG[plane.kappa];
  return apply(plane.inv(T), [a * on(d), b * on(d), far(d)]);
}
/**
 * A triangle of the plane, as the round piece of it that is as large: { at, much, wide }, its middle, how much of the plane it has, and the radius. On the hyperbolic plane the one is told by its sides, each as often as it is long, and the other by
 * how much its angles have less than two right ones
 */
function pieceOf({ kappa, unit, dist }, corners) {
  const [A, B, C] = corners, det = Math.abs(dot3(A, cross3(B, C)));
  if (!kappa) return { at: unit(A.map((v, i) => v + B[i] + C[i])), much: det / 2, wide: Math.sqrt(det / 2 / Math.PI) };
  let round = 1; const sum = [0, 0, 0];
  corners.forEach((P, i) => { const Q = corners[(i + 1) % 3], long = dist(P, Q), n = cross3(P, Q), k = long > 1e-9 ? long / Math.sinh(long) : 1; round += Math.cosh(long); sum[0] += k * n[0]; sum[1] += k * n[1]; sum[2] -= k * n[2]; });
  const much = 2 * Math.atan2(det, round);
  return { at: unit(sum.map((v) => (sum[2] < 0 ? -v : v))), much, wide: 2 * Math.asinh(Math.sqrt(much / Math.PI) / 2) };
}
/**
 * The tile in such pieces, the finest first: of each of the triangles from its middle to a side four, each of those as one, two that lie side by side as one, four of them, and so on, and at last all of it. (With its far corners cut off, as short
 * has it. All of it as one is a poor likeness of a large tile: ooo, in 45 triangles, was held with 71 % of it in the pane where it was reckoned so among 37 copies)
 */
function piecesOf(tile) {
  const { plane } = tile, { round, mid } = tile.short(NEEDLE), ends = round.map(([x, y]) => plane.unit([x, y, 1])), half = (P, Q) => plane.unit(P.map((v, i) => v + Q[i])), fan = ends.map((P, i) => [mid, P, ends[(i + 1) % ends.length]]).filter((t) => pieceOf(plane, t).much > 1e-9);
  const few = fan.flatMap(([M, P, Q]) => { const [a, b, c] = [half(M, P), half(P, Q), half(Q, M)]; return [[M, a, c], [P, b, a], [Q, c, b], [a, b, c]]; }), all = [few, fan].map((l) => l.map((t) => pieceOf(plane, t)));
  const asOne = (list) => { const much = list.reduce((s, p) => s + p.much, 0); return { at: plane.unit([0, 1, 2].map((k) => list.reduce((s, p) => s + p.much * p.at[k], 0))), much, wide: plane.kappa ? 2 * Math.asinh(Math.sqrt(much / Math.PI) / 2) : Math.sqrt(much / Math.PI) }; };
  for (let last = all[1]; last.length > 1; all.push(last)) last = Array.from({ length: Math.ceil(last.length / 2) }, (_, i) => asOne(last.slice(2 * i, 2 * i + 2)));
  return all;
}
/** The middle of all that lies open, the tile and so many of its copies, as if it had one weight all over: all its places are added up for that. (A copy's are the tile's, moved) */
function middleOf({ copies, plane, pieces, sums }, count) {
  const [{ at }] = pieces.at(-1);
  for (let i = sums.length; i < count; i++) { const more = i ? apply(copies.at(i, 1), at) : at; sums.push(i ? more.map((v, k) => v + sums[i - 1][k]) : more); }
  return plane.unit(sums[count - 1]);
}
/** The place of the tile that is nearest to one beyond it: on one of its sides, or at a corner. */
function nearestOn({ plane, lines, ends, mid }, p) {
  const { kappa } = plane, foot = ([a, b, c], s) => plane.unit([p[0] - s * a, p[1] - s * b, p[2] - s * kappa * c]);
  const feet = lines.filter((l) => past(l, p) > 0).map((l) => [l, foot(l, past(l, p))]).filter(([l, q]) => lines.every((m) => m === l || past(m, q) < 1e-9)).map(([, q]) => q);
  return [...feet, ...ends].reduce(([best, least], q) => { const e = plane.dist(p, q); return e < least ? [q, e] : [best, least]; }, [mid, plane.dist(mid, p)])[0];
}
/**
 * How far what lies open is from a place, the tile and so many of its copies: { beyond, away, near, from }. near: its nearest place, and away: how far that is (less than 0: the place lies in it, so far from its sides); from: the place itself, or,
 * of a pane that is longer than it is high, or the other way, the one so far along that (wide) that has the copy's middle beside it. beyond: how much farther off it is than `round`; less than 0: it is in sight
 */
function openFrom(tile, count, p, { wide, round }) {
  const { copies, plane, lines, mid, backs, reach } = tile, long = wide ? wide[0] ** 2 + wide[1] ** 2 : 0;
  let found = { beyond: Infinity, away: Infinity, near: mid, from: p };
  for (let i = 0; i < count && found.beyond >= -round; i++) {
    const c = midOf(tile, i); let from = p;
    if (long) { const k = Math.max(-1, Math.min(1, ((c[0] - p[0]) * wide[0] + (c[1] - p[1]) * wide[1]) / long)); from = [p[0] + k * wide[0], p[1] + k * wide[1], 1]; }
    // (most of some hundred copies are no nearer by where their middle lies, and are not asked by their sides)
    if (plane.dist(from, c) - reach - round >= found.beyond) continue;
    const g = copies.at(i, 1), q = apply((backs[i] ??= plane.inv(g)), from);
    let by = -Infinity;
    for (const l of lines) by = Math.max(by, past(l, q));
    if (AWAY[plane.kappa](by) - round >= found.beyond) continue;
    const at = by > 0 ? nearestOn(tile, q) : q, away = by > 0 ? plane.dist(q, at) : AWAY[plane.kappa](by);
    if (away - round < found.beyond) found = { beyond: away - round, away, near: apply(g, at), from };
  }
  return found;
}
/** The same of a frieze, which goes along its strip alone (u, v): how high it stands is nobody's hand's. */
function stripFrom({ copies, lines, mid }, count, p, [u, v], { wide, round }) {
  const at = ([x, y]) => (x - mid[0]) * u + (y - mid[1]) * v, to = (t) => [mid[0] + t * u, mid[1] + t * v, 1], here = at(p), more = wide ? Math.abs(wide[0] * u + wide[1] * v) : 0;
  let low = -Infinity, high = Infinity, least = Infinity, near = 0;
  for (const [a, b, c] of lines) { const by = a * u + b * v, t = (c - a * mid[0] - b * mid[1]) / by; if (by > 0.2) high = Math.min(high, t); else if (by < -0.2) low = Math.max(low, t); }
  for (let i = 0; i < count; i++) { const [a, b] = [low, high].map((t) => at(apply(copies.at(i, 1), to(t)))), t = Math.max(Math.min(a, b), Math.min(Math.max(a, b), here)); if (Math.abs(t - here) < least) { least = Math.abs(t - here); near = t; } }
  const away = Math.max(0, least - more); return { beyond: away - round, away, near: to(near), from: to(here + Math.sign(near - here) * Math.min(least, more)) };
}

/** How far from the middle a place is that the picture has so far out, of the way to its rim: in Klein's disc, in Poincaré's. */
const DEEP = [Math.atanh, (r) => 2 * Math.atanh(r)];
/**
 * Where in the picture one looks for it, `at`, and how far round that it may lie, in the plane's own unit.
 * On the plane that is the pane's middle.   wide: the pane is longer than it is high, or the other way: so far to both sides along that, as a vector of the tile's plane
 * Of a disc that is all in the pane it is its own middle, wherever that stands: he may have drawn it back at the side. Of one that is larger it is the place that the pane has in its middle: there as many px are
 * fewer units. And where it stands half out of the pane it is in the middle of what the pane shows of it, a quarter of the way in from the edge and on.
 */
function sightOf({ kappa, pole, x, y, shift, camera }, { middle, half }) {
  const p = [(middle[0] - shift[0]) / x, (middle[1] - shift[1]) / y], [a, b] = [half[0] / x, half[1] / y], least = Math.min(a, b);
  if (!kappa) { const s = Math.hypot(camera[0], camera[3]), more = (Math.max(a, b) - least) / (s * s); return { at: [...p, 1], round: (SIGHT[0] * least) / s, wide: (a > b ? [camera[0], camera[1]] : [camera[3], camera[4]]).map((v) => v * more) }; }
  // (shares of the picture's radius from here on, along the way from its middle to the pane's. By the rim all is small, and of a picture that is brought nearer one sees more of that)
  const rim = Math.sqrt(1 - (1 - BOUND * BOUND) * Math.min(1, least)), r = Math.hypot(...p), begins = r - 0.75 * Math.min(a / Math.abs(p[0] / r || 0), b / Math.abs(p[1] / r || 0));
  let within = Math.min(BOUND, SIGHT[1] * least), far = Math.min(r, rim - within);
  if (begins + within > far) { far = (Math.min(begins, rim - 0.1) + rim) / 2; within = rim - far; }
  const [u, v] = p.map((c) => (r > 0 ? (c * far) / r : 0)), deep = DEEP[+(pole > 0)];
  return { at: pole ? PLANES[1].lift(u, v) : PLANES[1].unit([u, v, 1]), round: deep(far) - deep(far - within), wide: null };
}

/** What is clear of a pane so wide, neither under the panel (openW: so much of the width is free) nor under the strip of keys (foot: so much of the height): { middle, half }, of its half width and its half height. */
export const clearOfPane = (width, openW, foot = 0) => { const clear = (openW > 2 ? openW : width) / width; return { middle: [clear - 1, foot], half: [clear, 1 - foot] }; };

/**
 *   now, own   the frames of the picture (printed-unfold.js, printFrame): as it stands, and as it would with no hand in it. The eye's own way may lead farther than a hand may go: to a copy that has the tile's colours
 *   pane       what is clear of it (clearOfPane);   px: its half width
 *   given      so far beyond it may stand: as it stood before the hand did anything, for that comes in by and by (page-open-hand.js, stepIn)
 *   back       the motion that is wanting, in the Pattern's own frame, the shortest; null where nothing is. So what is slid on against the wall goes along it
 *   over       how far it stands beyond that, in the plane's own unit;   px: so many px such a unit has in the picture's middle
 *   room       so many px of the way (x, y) on the screen it may still go, as they are in the picture's middle; Infinity: all of it. For what runs on
 */
export function wallOf(shape, tile, now, own, pane, given = 0) {
  const kappa = shape.kappa ?? 0, plane = PLANES[kappa], all = LANDS[kappa];
  if (kappa < 0) return null;
  // (the plane is covered once all copies are out)
  if (!kappa && tile >= all) return { back: null, over: 0, room: () => Infinity };
  const open = tileOf(shape, plane), made = kappa ? Math.min(1, tile / all) : tile, count = shape.copies.landed(made), here = sightOf(now, pane), was = sightOf(own, pane), placeAt = (camera, at) => plane.unit(apply(plane.inv(camera), at));
  const [c0, c1] = now.camera, scale = kappa ? 1 : Math.hypot(c0, c1), strip = !kappa && shape.fades ? [c0 / scale, c1 / scale] : null, place = placeAt(now.camera, here.at), px = now.x * scale * (kappa > 0 && now.pole ? 0.5 : 1) * (pane.px ?? 1);
  const near = nearRule(open, count, here, placeAt(own.camera, was.at), strip, all < 1 ? Math.max(0, Math.min(1, (tile - all) / (1 - all))) : 0, shape.copies.cover?.(made) ?? 0), half = halfRule(open, count, now, pane, here, strip);
  // (it is in sight by the one rule or by the other: what is wanting is the shorter of the two ways back)
  const one = near.stays(place), other = one.over ? half.stays(place) : one, { is, to, over } = other.over < one.over ? other : one;
  // (as far as it is in sight all round the place where it stands, and so on from there. And while half of it is in the pane that is one stretch of the way, whose end is found by halves. In the hyperbolic plane no way is longer than from
  // the one side of MOST to the other, and two places much farther apart have no digits left)
  function room(x, y) {
    const all = Math.hypot(x, y), long = all / px, most = kappa ? Math.min(long, 2 * MOST) : long, end = apply(plane.inv(plane.toOrigin(here.at)), (([far, on]) => [(-x / all) * on(1), (y / all) * on(1), far(1)])(ALONG[kappa])), ahead = placeAt(now.camera, end), at = (gone) => (gone ? onWay(plane, place, ahead, gone) : place);
    /** So far from there half of it is in the pane still. */
    function halfTill(gone) {
      if (!half.holds(at(gone))) return gone;
      if (half.holds(at(most))) return most;
      let [low, past] = [gone, most];
      while ((past - low) * px > 0.4) { const mid = (low + past) / 2; if (half.holds(at(mid))) low = mid; else past = mid; }
      return low;
    }
    let gone = 0;
    for (let i = 0; i < 60 && gone < most; i++) {
      let free = near.free(at(gone));
      if (!(free * px > 4)) free = Math.max(free, halfTill(gone) - gone);
      if (!(free * px > 0.5)) break;
      gone += free;
    }
    return gone < long ? gone * px : Infinity;
  }
  const wall = { back: null, over, px, room };
  if (!(over > given + LEAST)) return wall;
  const [stays, stands] = [given > 0 ? onWay(plane, to, is, given) : to, is].map((p) => apply(now.camera, p));
  // (in the hyperbolic plane the Pattern's places are past the rest of the eye's own way; and each is made a place again to the last digit: by what was wanting to that the hand's part and the Pattern parted, a px in
  // ten strokes)
  const [p0, p1] = [stays, stands].map((q) => plane.unit(now.left ? apply(plane.inv(now.left), q) : q));
  wall.back = kappa ? straight(p0, p1) : [1, 0, (p1[0] - p0[0]) / now.step, 0, 1, strip ? 0 : (p1[1] - p0[1]) / now.step, 0, 0, 1];
  return wall;
}
/**
 * The two rules by which it is in sight, each
 *   stays(p)   { is, to, over }: with the place p of the tile's plane where one looks for it, the place `is` that is meant and the one that should be there, `to`; how far the two are apart, 0 where it is in sight
 *   free(p)    so far the picture may go from there, whichever way, and it is in sight still;   holds(p)   is it?
 *
 * Its nearest place is near enough to where one looks for it. home: the place that is there with no hand in it;  done: so much of the way is made that is left once all copies are out. There is more room with each step of that;  cover: so far
 * from the tile's middle those that are out cover the plane. (strip: a frieze's, stripFrom)
 */
function nearRule(tile, count, { round, wide }, home, strip, done, cover) {
  const { plane, mid } = tile, sight = { wide, round }, from = (p) => (strip ? stripFrom(tile, count, p, strip, sight) : openFrom(tile, count, p, sight)), most = plane.kappa ? Math.max(NEEDLE * (1 - done) + MOST * done, cover, plane.dist(mid, home) + round) : Infinity;
  /** So far beyond that it may stand. */
  let lets = null;
  const letsBe = () => (lets ??= Math.max(0, done * MOST, from(home).away));
  return {
    stays(p) {
      const { beyond, near, from: is } = from(p); let to = beyond > 0 && beyond > letsBe() + LEAST ? onWay(plane, near, is, round + lets) : is;
      if (plane.dist(mid, to) > most + LEAST) to = onWay(plane, mid, to, most);
      return { is, to, over: to === is ? 0 : plane.dist(is, to) };
    },
    free: (p) => Math.min(letsBe() - from(p).beyond, most - plane.dist(mid, p)),
  };
}
/**
 * Of what the pane would show with the middle of all that lies open where one looks for it there is so much as HALF of it still, by the px that it has: in a disc all is the smaller the farther out it lies. (A frieze goes along its strip
 * alone: how high it stands is nobody's hand's)
 */
function halfRule(tile, count, { camera, kappa, pole, x, y, shift }, { middle, half }, { at }, strip) {
  const { plane, copies } = tile, scale = kappa ? 1 : Math.hypot(camera[0], camera[1]), klein = kappa && !pole, [low, high] = [-1, 1].map((side) => [(middle[0] - shift[0] + side * half[0]) / x, (middle[1] - shift[1] + side * half[1]) / y]);
  const inPane = (u, r, i) => Math.max(0, Math.min(high[i], u + r) - Math.max(low[i], u - r));
  let pieces = null, spots = null, rounds = null, heart = null, most = 0;
  /** (what is in sight by the other rule asks none of this) */
  function ready() {
    if (!tile.pieces) { tile.pieces = piecesOf(tile); tile.spots = tile.pieces.map(() => []); }
    const fine = tile.pieces.findIndex((l) => l.length === 1 || l.length * count <= PIECES);
    heart = middleOf(tile, count); pieces = tile.pieces[fine]; spots = tile.spots[fine]; rounds = pieces.map(({ wide }) => [Math.cosh((klein ? 2 : 1) * wide), Math.sinh((klein ? 2 : 1) * wide), klein ? Math.sinh(wide) : wide * scale]);
    for (let i = spots.length; i < count * pieces.length; i++) spots.push(apply(copies.at(Math.floor(i / pieces.length), 1), pieces[i % pieces.length].at));
    most = shown(heart);
  }
  /**
   * So much of it is in the pane with that place where one looks, each piece as the round one, d from the picture's middle: a round one in Poincaré's disc, sinh(d) / l from the middle of that and sinh(wide) / l large, where l is
   * cosh(d) + cosh(wide). In Klein's disc it is so by twice both on the way to the rim, and across that sinh(wide) times the root of 2 / l. (With tanh(wide) / cosh(d) there, which is that of a small piece, the large tiles of ooo filled a
   * quarter of the pane by this where they filled all of it, and were held)
   */
  function shown(p) {
    // (it is asked some thirty times for a picture of a run, of some hundred pieces: so there are no lists in this)
    const there = apply(camera, p), [a, b, c, d, e, f, g, h, j] = mul(kappa ? straight(there, at) : [1, 0, at[0] - there[0], 0, 1, at[1] - there[1], 0, 0, 1], camera), n = count * pieces.length; let sum = 0;
    for (let i = 0; i < n; i++) {
      const m = spots[i], [C, S, T] = rounds[i % rounds.length], X = a * m[0] + b * m[1] + c * m[2], Y = d * m[0] + e * m[1] + f * m[2], Z = g * m[0] + h * m[1] + j * m[2], l = kappa ? (pole ? Z : 2 * Z * Z - 1) + C : 1, k = klein ? (2 * Z) / l : 1 / l, r = kappa ? S / l : T;
      sum += inPane(X * k, r, 0) * (strip ? r : inPane(Y * k, r, 1)) * (klein ? (T * Math.sqrt(2 / l)) / r : 1);
    }
    return sum;
  }
  const holds = (p) => { if (!spots) ready(); return most > 0 && shown(p) >= HALF * most; };
  return {
    stays(p) {
      if (holds(p)) return { is: p, to: p, over: 0 };
      // (nowhere is any of it in the pane: the disc stands beside that)
      if (!(most > 0)) return { is: p, to: p, over: Infinity };
      let [far, near] = [0, plane.dist(p, heart)];
      while (near - far > LEAST) { const d = (far + near) / 2; if (holds(onWay(plane, p, heart, d))) near = d; else far = d; }
      return { is: p, to: onWay(plane, p, heart, near), over: near };
    },
    holds,
  };
}
/** So many places of the pane, of sixteen rows of sixteen. Of 3,039 looks at twelve views (Fri 25 Dec 2026) 942 were blank to the meter, 0.015 of spread or less, and none of those had as many; with two, 130 had. */
const ENOUGH = 12;
/**
 * What is open on the far side of a ball is seen from within, in the shade: so many of its places say as much as one in front. (With a hand that turns it right round that may be all that is there. Until Mon 28 Dec 2026 the near half
 * alone was asked, and of 80 looks at eight balls from within, by night and by day, the meter was told every time that there was nothing: 0.015 to 0.3 of spread. The least that has as many as this has 0.018)
 */
const SHADED = 1 / 4;
/**
 * Do as many lie on the tile, or on the copies that are out? now: the frame of the picture (printed-unfold.js, printFrame)
 * (A hand that holds it may take it out of the pane, or to the rim of the disc, where it is a speck. What sees nothing there sees nothing wrong: meter-probes.js)
 */
export function isInSight(shape, tile, { kappa, pole, camera, x, y, shift }) {
  const plane = PLANES[kappa], all = LANDS[kappa], { copies, lines, backs } = tileOf(shape, plane), count = copies.landed(kappa ? Math.min(1, tile / all) : tile), home = plane.inv(camera);
  if (!kappa && tile >= all) return true;
  const isOpen = (at) => { const place = apply(home, at); for (let k = 0; k < count; k++) { const q = apply((backs[k] ??= plane.inv(copies.at(k, 1))), place); if (lines.every((l) => past(l, q) <= 0)) return true; } return false; };
  let seen = 0;
  for (let i = 0; i < 256 && seen < ENOUGH; i++) {
    const u = (((i % 16) + 0.5) / 8 - 1 - shift[0]) / x, v = ((Math.floor(i / 16) + 0.5) / 8 - 1 - shift[1]) / y, s = u * u + v * v;
    if (kappa && s >= 1) continue;
    if (isOpen(kappa < 0 ? [u, v, Math.sqrt(1 - s)] : pole || !kappa ? plane.lift(u, v) : plane.unit([u, v, 1]))) seen++; else if (kappa < 0 && isOpen([u, v, -Math.sqrt(1 - s)])) seen += SHADED;
  }
  return seen >= ENOUGH;
}
/**
 * A small tile is drawn large, and the ball round it is larger than the pane then: turned straight up on his laptop, the lone tile of ∗332 is out of the pane for 104 of the 360 degrees, and that of ∗532 for 236. Where little of what is open is
 * left there the ball shows its outline, as far as that is in the pane (gl3-printed.js). Each copy is asked at so many places round it, and on the way in from each to its middle; and of many copies so many.
 */
const ASKED = 17, INWARD = [1, 0.8, 0.6, 0.4, 0.2], COPIES = 8;
/** Places all over a tile. */
function placesOf({ ends, mid }) {
  const { unit } = PLANES[-1], between = (p, q, s) => unit(p.map((v, i) => v + s * (q[i] - v)));
  return Array.from({ length: ASKED }, (_, k) => { const at = (k * ends.length) / ASKED, i = Math.floor(at); return between(ends[i], ends[(i + 1) % ends.length], at - i); }).flatMap((p) => INWARD.map((s) => between(mid, p, s)));
}
export function ballInPane(shape, tile, { camera, x, y, shift }, { middle, half }) {
  // (all of the ball is in the pane, and what is open on it)
  if ([x, y].every((r, i) => Math.abs(shift[i] - middle[i]) + r <= half[i])) return 1;
  const open = tileOf(shape, PLANES[-1]), { copies } = open, count = copies.landed(tile), few = (open.few ??= placesOf(open));
  let seen = 0, asked = 0;
  for (let i = 0; i < count; i += Math.ceil(count / COPIES)) { const M = mul(camera, copies.at(i, 1)); for (const p of few) { const q = apply(M, p); asked++; if (Math.abs(q[0] * x + shift[0] - middle[0]) < half[0] && Math.abs(q[1] * y + shift[1] - middle[1]) < half[1]) seen++; } }
  return seen / asked;
}
/** Does anything that is open on a ball, or is on its way, reach its far half? A copy goes no farther from its middle than the tile does, and has nothing there while that is so high above the rim. */
export function reachesFar(shape, tile, { camera }) {
  const { copies, mid, reach } = tileOf(shape, PLANES[-1]), low = Math.sin(Math.min(Math.PI / 2, reach));
  for (let i = 0; i < copies.begun(tile); i++) { const g = copies.at(i, tile); if (g && apply(camera, apply(g, mid))[2] < low) return true; }
  return false;
}
/** So little more than the most is what the numbers make of it, a two-hundredth of a px. */
const LEAST = 1e-5;
/** The motion of the hyperbolic plane that takes p to q the straight way. (By what the two come to together: made of the half turns about p and about the place in their middle it had six digits left by the disc's rim) */
function straight(p, q) {
  const J = [1, 1, -1], sum = p.map((v, i) => v + q[i]), k = 2 + p.reduce((s, v, i) => s + J[i] * (v - q[i]) ** 2, 0) / 2;
  return I3.map((e, i) => { const r = Math.floor(i / 3), c = i % 3; return e + J[c] * ((sum[r] * sum[c]) / k - 2 * q[r] * p[c]); });
}
