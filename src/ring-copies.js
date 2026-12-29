// ring-copies.js — the copies of a surface's piece that stand round the conformal ring of a tube (ring-chart.js), for the prints that are laid copy by copy: the Swirls and the Scrolls (clocks-walk.js), and what he drew (draw-view.js).
//
// They are walked to from the top of the ring, over one wall of the piece after another (clocks.js, clockCopies). But the last of them stand twenty-eight units off at a Length of 7. A number as large as e^28 says so how far along the waist a copy
// stands, and of how far off the waist no more than two digits: f×'s, whose copies stand to both sides of it, lay a px beside their places by the seam, and past it one was found in every third px. So the copies of one repeat are walked to, at the top,
// and each is carried from there along the waist to the other seven repeats at once. A copy keeps all its digits so; and all of them stand on the ring once.

import { apply3, invIso, mul3, onH } from './tc-group.js';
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

/**
 * How far to either side of the piece's own middle a press is told, in the plane's unit: what stands there has its heading to the last digit, and nine units off it was turned round by the first hand that carried it. A line may go on from there as far as its
 * steps have their digits: a long surface has fewer, for its walls are told by larger numbers. And so far past that there are none left.
 */
const CLOSE = 4, roomFor = (len) => Math.min(12, 36 / len), BEYOND = 4;

/**
 * For a hand that draws on the ring (draw-hand.js). What it draws is told by its steps, and twenty units off the top no number of a step has a digit left; and over the seam a step was the whole way back round. So the hand's places are told from nearer, by as
 * many rounds of the pattern as that takes: a round is as many repeats as have the colors and the times again, and the ring shows the same there.
 *   by(p)             so many rounds nearer a press at the place p of the picture is told, none where that is close enough
 *   isClose(p, by)    is it told close enough, or nearly, by so many
 *   goesOn(p)         a line has come to the place p, told so: how many more rounds nearer it goes on; none, as long as its steps have their digits
 *   told(p, by, on)   it, so many rounds nearer; and on the side of the seam that is nearer to `on`, the place that was told before it. null: it is too far off for any numbers
 *   from(by, M)       the pattern's symmetry M (null: none) of what was told so many rounds nearer, as that stands in the picture
 * set: the pattern's piece; toPicM, toPieceM: that to the picture, and back; tube: what goes round (chart-carrier.js).
 */
export function handRound(set, { toPicM, toPieceM }, { len, repeats }) {
  const round = repeatsUnder(set.tc, toPieceM, len) * len, whole = repeats * len, mid = alongRing(onH(apply3(toPicM, set.q))), room = roomFor(len), most = room + BEYOND;
  const off = (p) => alongRing(p) - mid, nearest = (p, enough) => (Math.abs(off(p)) <= enough ? 0 : Math.round(off(p) / round));
  return {
    by: (p) => nearest(p, CLOSE), isClose: (p, by) => Math.abs(off(p) - by * round) <= 1.5 * CLOSE, goesOn: (p) => nearest(p, Math.min(most, Math.max(room, 0.5 * round + 1))),
    told: (p, by, on = null) => { let x = alongRing(p) - by * round; if (on) x -= whole * Math.round((x - alongRing(on)) / whole); return Math.abs(x - mid) <= most ? besideWaist(x, p[1]) : null; },
    from: (by, M) => mul3(toPieceM, mul3(tx(by * round), M ? mul3(toPicM, M) : toPicM)),
  };
}

/** More copies than a repeat of these surfaces has: two, and with a piece cut in the middle four. */
const OF_A_REPEAT = 32;

/** The kind of the copy that stands `by` along the waist, whole repeats of the surface, from the copy that g carries the piece onto. T: the piece's frame to the picture's. By that copy's own middle, for a place on a wall of the piece lies in two of them. */
export const kindOn = (set, T, g, by) => tcLocate(set.tc, onH(apply3(invIso('H', T), apply3(tx(by), apply3(T, apply3(g, set.q)))))).vi;

/**
 * clockCopies' list for a ring of `repeats` repeats of the length `len` (chart-carrier.js, tube): [{ M, vi, p, rank }].
 *   set, T         the piece, and its frame to the picture's
 *   wanted(M, p)   how large the picture has the copy, css px; 0: it has no use for it
 *   cache          what the walk over the copies at the top keeps
 */
export function copiesRound(set, T, { len, repeats }, wanted, cache = null) {
  const Ti = invIso('H', T), top = tcLocate(set.tc, onH(apply3(Ti, [0, 0, 1]))), out = [];
  const near = clockCopies(set, (_M, p) => isOnceRound(len / 2, alongRing(apply3(T, p))), { M: top.g, vi: top.vi }, OF_A_REPEAT, cache, true);
  const slid = new Map(), onBy = (k) => { if (!slid.has(k)) slid.set(k, mul3(Ti, mul3(tx(k * len), T))); return slid.get(k); };
  for (const c of near) {
    // (within half a round to either side of the top: farther along there are digits to lose again)
    const first = Math.ceil(-repeats / 2 - alongRing(apply3(T, c.p)) / len - 1e-6);
    for (let k = first; k < first + repeats; k++) {
      const p = k ? onH(apply3(onBy(k), c.p)) : c.p, M = k ? mul3(onBy(k), c.M) : c.M, rank = wanted(M, p);
      if (rank > 0) out.push({ M, vi: k && set.N > 1 ? kindOn(set, T, c.M, k * len) : c.vi, p, rank });
    }
  }
  return Object.assign(out, { cut: false, least: out.reduce((least, c) => Math.min(least, c.rank), Infinity) });
}
