// ring-copies.js — the copies of a surface's piece that stand round the conformal ring of a tube (ring-chart.js), for the prints that are laid copy by copy: the Swirls and the Scrolls (clocks-walk.js), and what he drew (draw-view.js).
//
// They are walked to from the top of the ring, over one wall of the piece after another (clocks.js, clockCopies). But the last of them stand twenty-eight units off at a Length of 7. A number as large as e^28 says so how far along the waist a copy
// stands, and of how far off the waist no more than two digits: f×'s, whose copies stand to both sides of it, lay a px beside their places by the seam, and past it one was found in every third px. So the copies of one repeat are walked to, at the top,
// and each is carried from there along the waist to the other seven repeats at once. A copy keeps all its digits so; and all of them stand on the ring once.

import { apply3, flipsIso, invIso, mul3, onH } from './tc-group.js';
import { tcLocate } from './tc-kernel.js';
import { clockCopies } from './clocks.js';
import { alongRing, besideWaist, isOnceRound } from './ring-chart.js';
import { tx } from './hyp.js';

/**
 * After how many of the surface's own repeats along the waist, of the length `len`, its copies have their colors and their times again under the assignment `tc` (tc-kernel.js; null: there is none): the order of what one repeat does. A glide of f×
 * is half of a repeat, so its colors count twice. M: the picture to the frame that tc is told in, with the waist level in the picture.
 */
export function repeatsUnder(tc, M, len) {
  if (!tc || !(tc.N > 1)) return 1;
  const by = tcLocate(tc, onH(apply3(M, apply3(tx(len), apply3(invIso('H', M), tc.p0))))).vi;
  let many = 1;
  for (let at = by; at !== 0 && many < tc.N; many++) at = tc.mul[at * tc.N + by];
  return many;
}

/** Does the place p stand to the right of q in the piece's frame; or, where they stand one over the other there, above it? */
const isOnFrom = (q, p) => (Math.abs(p[0] - q[0]) > 1e-3 ? p[0] > q[0] : p[1] > q[1]);
/** What a slide of the plane has more of than a turn: 1 + 2 cosh of its way, 3.37 for the shortest that a tube has. */
const SLIDES = 3.2;
const slides = new WeakMap();
/**
 * What one of a tube's own repeats along its waist does to the colors and the times of its piece `set`, as values of its assignment: { ahead, on (isOnFrom: so that it is the same whichever way round the picture has the tube), and behind, back }. The repeat
 * is the shortest slide that the piece's walls make, one of them or two together: of f× one is a glide, by half of it, and 22f's are half-turns. null: the piece is no tube's.
 */
function repeatOf(set) {
  if (!slides.has(set)) {
    const walls = set.walls.map(({ g }) => g), long = (M) => M[0] + M[4] + M[8], kind = (M) => tcLocate(set.tc, onH(apply3(M, set.q))).vi;
    const [M] = [...walls, ...walls.flatMap((a) => walls.map((b) => mul3(a, b)))].filter((g) => !flipsIso('H', g) && long(g) > SLIDES).sort((a, b) => long(a) - long(b)), both = M && [kind(M), kind(invIso('H', M))];
    slides.set(set, !M ? null : isOnFrom(set.q, onH(apply3(M, set.q))) ? { ahead: both[0], behind: both[1] } : { ahead: both[1], behind: both[0] });
  }
  return slides.get(set);
}
/** What `on` of them do: a value of the piece's assignment, 0 where it has none, or all is as it was. */
export function valueOn(set, on) {
  const one = on && set.N > 1 ? repeatOf(set) : null;
  let v = 0;
  if (one) for (let i = 0; i < Math.abs(on); i++) v = set.mul[v * set.N + (on > 0 ? one.ahead : one.behind)];
  return v;
}
/** The fewest of them that do the same as `on`: what a thing keeps that was drawn so far on (draw-model.js); 0 where they do nothing. */
export function leastOn(set, on) {
  const v = valueOn(set, on);
  let n = 0;
  while (valueOn(set, n) !== v) n = n > 0 ? -n : 1 - n;
  return n;
}
/** The kind of the copy that stands `on` repeats on from one of the kind vi. (By where it stands, a copy of f∗ at a Length of 6.5 had another's colors from three repeats on: the walls of that have four digits, and the way home was lost) */
export const kindOn = (set, on, vi) => { const v = valueOn(set, on); return v ? set.mul[v * set.N + vi] : vi; };
/** Which way that is in the picture: 1 to the right at the top of the ring, as a clock goes, or -1. T: the piece's frame to the picture's; len: the repeat's length. */
export const wayOn = (set, T, len) => (isOnFrom(set.q, onH(apply3(invIso('H', T), apply3(tx(len), apply3(T, set.q))))) ? 1 : -1);

/**
 * How far to either side of the piece's own middle a press is told, in the plane's unit: what stands there has its heading to the last digit, and nine units off it was turned round by the first hand that carried it. A line may go on from there as far as its
 * steps have their digits, along the waist and off it: a long surface has fewer, for its walls are told by larger numbers. And so far past that there are none left. (Twelve units along, however far off, were too many for f× and f∗, of which one line in fifty
 * leapt across the ring.)
 */
const CLOSE = 4, roomFor = (len) => Math.min(10, 36 / len), BEYOND = 4;

/**
 * For a hand that draws on the ring (draw-hand.js). What it draws is told by its steps, and twenty units off the top no number of a step has a digit left; and over the seam a step was the whole way back round. So the hand's places are told from nearer, by as
 * many of the surface's repeats as that takes. The ring has the same lines there; but the copy may have other colors, or be at another time, so what is made keeps how many repeats farther on it was drawn (draw-model.js, locateOn).
 *   by(p)             so many repeats nearer a press at the place p of the picture is told, none where that is close enough
 *   isClose(p, by)    is it told close enough, or nearly, by so many
 *   goesOn(p)         a line has come to the place p, told so: how many more repeats nearer it goes on; none, as long as its steps have their digits
 *   anew(p, was)      and how many more it is told by a press at the place p itself, where it was told as `was`: a round of the ring is more of them, or fewer
 *   reaches(p, by, on)   how many more nearer a thing is told that a quick hand has carried to the place p, too far from the one before it, `on`, for p to be told so: both from the middle of that way; none, where p is told
 *   told(p, by, on)   it, so many repeats nearer; and on the side of the seam that is nearer to `on`, the place that was told before it. null: it is too far off for any numbers
 *   from(by, M)       the pattern's symmetry M (null: none) of what was told so many repeats nearer, as that stands in the picture
 *   on(by, M)         what a thing keeps of that, told by the way on that the piece's own frame has: 0 where the copy there has the same colors, at the same time. M: it is a copy that this symmetry shows, and a half-turn has the thing itself go the other way
 * (Told by whole rounds of the colors and the times, after which the copy is the same, eight colors take all of the ring: from a Length of 4 on a fifth to two thirds of it took no mark)
 * set: the pattern's piece; toPicM, toPieceM: that to the picture, and back; tube: what goes round (chart-carrier.js).
 */
export function handRound(set, { toPicM, toPieceM }, { len, repeats }) {
  const whole = repeats * len, mid = alongRing(onH(apply3(toPicM, set.q))), room = roomFor(len), most = room + BEYOND;
  const off = (p) => alongRing(p) - mid, nearest = (p, enough) => (Math.abs(off(p)) <= enough ? 0 : Math.round(off(p) / len));
  const from = (by, M) => mul3(toPieceM, mul3(tx(by * len), M ? mul3(toPicM, M) : toPicM)), way = wayOn(set, toPicM, len), next = onH(apply3(from(1), set.q));
  const alongFrom = (p, by, on) => { const x = alongRing(p) - by * len; return on ? x - whole * Math.round((x - alongRing(on)) / whole) : x; }, isTold = (x) => Math.abs(x - mid) <= most;
  const along = (M, q) => alongRing(onH(apply3(toPicM, onH(apply3(M, q))))), turnsBack = (M) => !!M && along(M, next) < along(M, set.q);
  return {
    by: (p) => nearest(p, CLOSE), isClose: (p, by) => Math.abs(off(p) - by * len) <= 1.5 * CLOSE, goesOn: (p) => nearest(p, room - Math.asinh(Math.abs(p[1]))), anew: (p, was) => Math.round((alongRing(was) - alongRing(p)) / len) + nearest(p, CLOSE),
    reaches: (p, by, on) => { const x = alongFrom(p, by, on); return isTold(x) ? 0 : Math.round(((x + alongRing(on)) / 2 - mid) / len); },
    told: (p, by, on = null) => { const x = alongFrom(p, by, on); return isTold(x) ? besideWaist(x, p[1]) : null; },
    from, on: (by, M = null) => leastOn(set, turnsBack(M) ? -way * by : way * by),
  };
}

/** More copies than a repeat of these surfaces has: two, and with a piece cut in the middle four. */
const OF_A_REPEAT = 32;

/**
 * clockCopies' list for a ring of `repeats` repeats of the length `len` (chart-carrier.js, tube): [{ M, vi, p, rank }].
 *   set, T         the piece, and its frame to the picture's
 *   wanted(M, p)   how large the picture has the copy, css px; 0: it has no use for it
 *   cache          what the walk over the copies at the top keeps
 */
export function copiesRound(set, T, { len, repeats }, wanted, cache = null) {
  const Ti = invIso('H', T), top = tcLocate(set.tc, onH(apply3(Ti, [0, 0, 1]))), out = [];
  const near = clockCopies(set, (_M, p) => isOnceRound(len / 2, alongRing(apply3(T, p))), { M: top.g, vi: top.vi }, OF_A_REPEAT, cache, true);
  const way = set.N > 1 ? wayOn(set, T, len) : 1, slid = new Map(), onBy = (k) => { if (!slid.has(k)) slid.set(k, mul3(Ti, mul3(tx(k * len), T))); return slid.get(k); };
  for (const c of near) {
    // (within half a round to either side of the top: farther along there are digits to lose again)
    const first = Math.ceil(-repeats / 2 - alongRing(apply3(T, c.p)) / len - 1e-6);
    for (let k = first; k < first + repeats; k++) {
      const p = k ? onH(apply3(onBy(k), c.p)) : c.p, M = k ? mul3(onBy(k), c.M) : c.M, rank = wanted(M, p);
      if (rank > 0) out.push({ M, vi: kindOn(set, way * k, c.vi), p, rank });
    }
  }
  return Object.assign(out, { cut: false, least: out.reduce((least, c) => Math.min(least, c.rank), Infinity) });
}
