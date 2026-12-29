// ring-copies.js — the copies of a surface's piece that stand round the conformal ring of a tube (ring-chart.js), for the prints that are laid copy by copy: the Swirls and the Scrolls (clocks-walk.js), and what he drew (draw-view.js).
//
// They are walked to from the top of the ring, over one wall of the piece after another (clocks.js, clockCopies). But the last of them stand twenty-eight units off at a Length of 7. A number as large as e^28 says so how far along the waist a copy
// stands, and of how far off the waist no more than two digits: f×'s, whose copies stand to both sides of it, lay a px beside their places by the seam, and past it one was found in every third px. So the copies of one repeat are walked to, at the top,
// and each is carried from there along the waist to the other seven repeats at once. A copy keeps all its digits so; and all of them stand on the ring once.

import { apply3, invIso, mul3, onH } from './tc-group.js';
import { tcLocate } from './tc-kernel.js';
import { clockCopies } from './clocks.js';
import { alongRing, isOnceRound } from './ring-chart.js';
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
