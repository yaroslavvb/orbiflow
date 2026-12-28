// open-wall.js — how far what Unfold has laid open may be thrown (page-open-hand.js). Pure: no DOM, no GL.
//
// What a hand holds is under the hand, and so in the pane: as long as it is held the picture goes where the hand takes it. But what is thrown, or slid by two fingers on a trackpad, or let go of somewhere, stays in
// sight: some of the tile, or of its copies that have come to rest, lies near the middle of the pane (SIGHT), and of the disc, if that stands aside.
// (Until the night of Thu 24 Dec 2026 one swipe at an ordinary pace, whose run goes 600 px on, left nothing in the pane. Until Fri 25 Dec what the pane has in its middle had to be the tile, under a hand that held it
// too. Then two fingers that drew the picture back at the side lost it by up to 360 px, for the disc was not in the pane's middle any more; a finger that came to the disc's rim had the picture whirl; and on ∗442,
// whose tile has the pane's middle on its side, a drag one way did nothing)
//
// So on the plane and on the hyperbolic plane, which go on without end, and what is lost there is lost. A ball has no wall. It goes round, from every place and over its poles, as the Pattern's globe does, and what lies open on its
// far side is seen from within. (His note of Sun 27 Dec 2026, 20:31, of ∗332 half open: "navigation seems stuck sometimes. Like, if I'm rotating up, I'm not able to do it from all orientations, so navigation seems to be
// different than navigation in the regular ball view of the pattern." Till then what is open was held within 37 degrees of the middle there, too: a swipe of 48 degrees went 3 to 48 of them, by where it began)
//
//   wallOf(shape, tile, now, own, pane, given)  { back, over, room(x, y) }: what is wanting where it has gone too far, and how much farther it may go some way; null: there is no wall, on a ball
//   isInSight(shape, tile, now)                 does the pane show as much of what is open as a look of the page's meter can tell from nothing?
//   ballInPane(shape, tile, now, pane)          of a ball: how much of what is open lies in the pane, in front or on the far side, 0 to 1

import { LANDS } from './printed-unfold.js';
import { I3, PLANES, apply, mul } from './three-planes.js';

/**
 * So far from the pane's middle the nearest of what is open may come to rest, of half the pane's shorter side: less in the disc, where a tile is the smaller the farther out it lies (with 0.6 what lay open of 3333 ended after
 * strong flicks as a cluster of 160 px far to one side). And in a disc that is smaller than the pane no farther out than BOUND of its radius.
 */
export const SIGHT = Object.freeze({ 1: 0.42, 0: 0.6 });
const BOUND = 0.6;
/**
 * In the hyperbolic plane the middle of the picture goes no farther from the tile's than MOST: the copies that are gathered round it fill the disc out to seven units from the tile, and half of it at ten (open-copies.js,
 * about). While they come it is NEEDLE, though a cusp's needle goes deeper
 */
const MOST = 7, NEEDLE = 4;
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

let known = { copies: null };
/** The tile in its own plane: the lines that it lies between, its corners but for those at infinity, and its middle. backs: the motions that take each of its copies onto it */
function tileOf({ copies, flat, opens }, plane) {
  if (known.copies === copies) return known;
  const { kappa } = plane, all = copies.ring ?? Array.from({ length: flat.uv.length / 2 }, (_, i) => [flat.uv[2 * i], flat.uv[2 * i + 1], 1]), ring = roundOf(all.map((p) => flatly(kappa, p)).filter((q) => q.every(Number.isFinite))), long = ([a, b, c]) => Math.sqrt(a * a + b * b - kappa * c * c);
  const lines = linesOf(ring).filter((l) => long(l) > 1e-12).map((l) => l.map((v) => v / long(l))), ends = ring.filter(([x, y]) => kappa <= 0 || x * x + y * y < 1 - 1e-9).map(([x, y]) => plane.unit([x, y, 1])), mean = (k) => (Math.min(...ring.map((q) => q[k])) + Math.max(...ring.map((q) => q[k]))) / 2;
  // (its places are told from its middle, those of the strip between two mirrors from a corner)
  return (known = { copies, plane, lines, ends, mid: opens || kappa ? [0, 0, 1] : [mean(0), mean(1), 1], backs: [] });
}

/** How far a place is beyond a line, by what a x + b y - c z comes to there; and how far along and how far aside a place is that lies so far away. */
const AWAY = [(s) => s, Math.asinh], ALONG = [[() => 1, (d) => d], [Math.cosh, Math.sinh]];
const past = ([a, b, c], [x, y, z]) => a * x + b * y - c * z;
/** So far on the way from one place to another. */
function onWay(plane, p, q, d) {
  const T = plane.toOrigin(p), [x, y] = apply(T, q), h = Math.hypot(x, y), [a, b] = h > 1e-12 ? [x / h, y / h] : [1, 0], [far, on] = ALONG[plane.kappa];
  return apply(plane.inv(T), [a * on(d), b * on(d), far(d)]);
}
/** The place of the tile that is nearest to one beyond it: on one of its sides, or at a corner. */
function nearestOn({ plane, lines, ends, mid }, p) {
  const { kappa } = plane, foot = ([a, b, c], s) => plane.unit([p[0] - s * a, p[1] - s * b, p[2] - s * kappa * c]);
  const feet = lines.filter((l) => past(l, p) > 0).map((l) => [l, foot(l, past(l, p))]).filter(([l, q]) => lines.every((m) => m === l || past(m, q) < 1e-9)).map(([, q]) => q);
  return [...feet, ...ends].reduce(([best, least], q) => { const e = plane.dist(p, q); return e < least ? [q, e] : [best, least]; }, [mid, plane.dist(mid, p)])[0];
}
/**
 * How far what lies open is from a place, the tile and so many of its copies: { away, near, from }. near: its nearest place; from: the place itself, or, of a pane that is longer than it is high, or the other way, the one so
 * far along that (wide) that has the copy's middle beside it
 */
function openFrom(tile, count, p, wide) {
  const { copies, plane, lines, mid, backs } = tile, long = wide ? wide[0] ** 2 + wide[1] ** 2 : 0;
  let found = { away: Infinity, near: mid, from: p };
  for (let i = 0; i < count; i++) {
    const g = copies.at(i, 1), back = (backs[i] ??= plane.inv(g));
    let from = p;
    if (long) { const c = apply(g, mid), k = Math.max(-1, Math.min(1, ((c[0] - p[0]) * wide[0] + (c[1] - p[1]) * wide[1]) / long)); from = [p[0] + k * wide[0], p[1] + k * wide[1], 1]; }
    const q = apply(back, from);
    let by = -Infinity;
    for (const l of lines) by = Math.max(by, past(l, q));
    if (!(by > 0)) return { away: 0, near: from, from };
    if (AWAY[plane.kappa](by) >= found.away) continue;
    const at = nearestOn(tile, q), away = plane.dist(q, at);
    if (away < found.away) found = { away, near: apply(g, at), from };
  }
  return found;
}
/** The same of a frieze, which goes along its strip alone (u, v): how high it stands is nobody's hand's. */
function stripFrom({ copies, lines, mid }, count, p, [u, v], wide) {
  const at = ([x, y]) => (x - mid[0]) * u + (y - mid[1]) * v, to = (t) => [mid[0] + t * u, mid[1] + t * v, 1], here = at(p), more = wide ? Math.abs(wide[0] * u + wide[1] * v) : 0;
  let low = -Infinity, high = Infinity, least = Infinity, near = 0;
  for (const [a, b, c] of lines) { const by = a * u + b * v, t = (c - a * mid[0] - b * mid[1]) / by; if (by > 0.2) high = Math.min(high, t); else if (by < -0.2) low = Math.max(low, t); }
  for (let i = 0; i < count; i++) { const [a, b] = [low, high].map((t) => at(apply(copies.at(i, 1), to(t)))), t = Math.max(Math.min(a, b), Math.min(Math.max(a, b), here)); if (Math.abs(t - here) < least) { least = Math.abs(t - here); near = t; } }
  return { away: Math.max(0, least - more), near: to(near), from: to(here + Math.sign(near - here) * Math.min(least, more)) };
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
  const open = tileOf(shape, plane), { mid } = open, count = shape.copies.landed(kappa ? Math.min(1, tile / all) : tile), here = sightOf(now, pane), was = sightOf(own, pane), placeAt = (camera, at) => plane.unit(apply(plane.inv(camera), at));
  const [c0, c1] = now.camera, scale = kappa ? 1 : Math.hypot(c0, c1), strip = !kappa && shape.fades ? [c0 / scale, c1 / scale] : null, from = (p) => (strip ? stripFrom(open, count, p, strip, here.wide) : openFrom(open, count, p, here.wide));
  const left = all < 1 ? 1 - Math.max(0, Math.min(1, (tile - all) / (1 - all))) : 1, before = placeAt(own.camera, was.at), place = placeAt(now.camera, here.at);
  const most = kappa > 0 ? Math.max(NEEDLE * left + MOST * (1 - left), plane.dist(mid, before) + here.round) : Infinity;
  /** So far beyond what lies open it may stand. (Once all copies are out there is more room with each step of the way that is left) */
  let lets = null;
  const letsBe = () => (lets ??= here.round + Math.max((1 - left) * MOST, from(before).away));
  /** The nearest place to that one where it stays in sight, and that place itself, both as `openFrom` has it. */
  function staysAt(p) {
    const { away, near, from: is } = from(p);
    let to = away > here.round && away > letsBe() + LEAST ? onWay(plane, near, is, lets) : is;
    if (plane.dist(mid, to) > most + LEAST) to = onWay(plane, mid, to, most);
    return { is, to, over: to === is ? 0 : plane.dist(is, to) };
  }
  const { is, to, over } = staysAt(place), px = now.x * scale * (kappa > 0 && now.pole ? 0.5 : 1) * (pane.px ?? 1);
  // (as far as it is in sight all round the place where it stands, and so on from there)
  function room(x, y) {
    const long = Math.hypot(x, y), end = apply(plane.inv(plane.toOrigin(here.at)), (([far, on]) => [(-x / long) * on(1), (y / long) * on(1), far(1)])(ALONG[kappa])), ahead = placeAt(now.camera, end);
    let gone = 0;
    for (let i = 0; i < 40 && gone * px < long; i++) {
      const p = gone ? onWay(plane, place, ahead, gone) : place, free = Math.min(letsBe() - from(p).away, most - plane.dist(mid, p));
      if (!(free * px > 0.5)) break;
      gone += free;
    }
    return gone * px < long ? gone * px : Infinity;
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
/** So little more than the most is what the numbers make of it, a two-hundredth of a px. */
const LEAST = 1e-5;
/** The motion of the hyperbolic plane that takes p to q the straight way. (By what the two come to together: made of the half turns about p and about the place in their middle it had six digits left by the disc's rim) */
function straight(p, q) {
  const J = [1, 1, -1], sum = p.map((v, i) => v + q[i]), k = 2 + p.reduce((s, v, i) => s + J[i] * (v - q[i]) ** 2, 0) / 2;
  return I3.map((e, i) => { const r = Math.floor(i / 3), c = i % 3; return e + J[c] * ((sum[r] * sum[c]) / k - 2 * q[r] * p[c]); });
}
