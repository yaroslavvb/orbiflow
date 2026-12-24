// tc-open.js — what a surface's group leaves open to Time + Color (tc-ui.js): the counts of its card, what the card says
// where nothing is on there, and what the key in the bar says, or why it is gray.

import { tcGet, tcImages, tcIsPlain } from './tc-store.js';
import { countOpen } from './tc-group.js';
import { tcSigOf } from './fluid-domain.js';
import { sigOf } from './model.js';
import { partWord } from './tc-marks.js';

export const COLOR_COUNTS = [2, 3, 4, 5, 6, 7, 8], TIME_PARTS = [2, 3, 4, 5, 6, 8, 12];

/**
 * What a surface's group leaves open in the card's counts, from the relations of one set of its generators (`rows`, `k`
 * of them; `one`: some set is a single generator). It is the same for each set, and under the sliders.
 *   parts  the parts of the period to offer: the card's own; where none of those gives any generator an offset, with
 *          them the least other that does (7•, whose one generator is a seventh of a turn); none where no part does
 *   part   the least of them that does (0: none)
 *   turn   the least count of colors that an offset turns (0: none). Where there is none nothing can be put on the
 *          picture by an offset: what is left is a coloring by permutations alone, which has 60 kinds of copy at the
 *          least (the turns of 532, which permute five cubes). The Clocks take one, by its subgroup (tc-subgroups.js)
 *   empty  the counts of colors that have no coloring of any sort. What moves four colors at most, or is one generator's
 *          own, always leaves an offset behind it, so no such count under `turn` has any. From five colors on two
 *          generators may do without, and the card does not say that there is none
 */
export function openingOf(rows, k, one = k < 2) {
  const open = (x) => countOpen(rows, k, x), first = (list) => list.find(open) || 0;
  let parts = TIME_PARTS;
  if (!first(parts)) { const other = first([7, 9, 10, 11]); parts = other ? TIME_PARTS.concat([other]).sort((x, y) => x - y) : []; }
  const turn = first(COLOR_COUNTS);
  return { parts, part: first(parts), turn, empty: COLOR_COUNTS.filter((x) => (!turn || x < turn) && (x < 5 || one)) };
}

/**
 * A half of the card while nothing is on there: what its line says, and whether that is all there is of it (`bare`:
 * nothing can be set on this surface in any count). Found on 532, Sat 12 Dec 2026, whose group allows no offset at all:
 * the card said that each generator can have one, over a row of counts that were all gray.
 * `at`: what is open (openingOf), the count on show (`m` parts, `n` colors), whether that count gives some generator an
 * offset (`here`), and whether the box of "Any permutation" is ticked (`generic`).
 * (A generator, and not each of them: on 2223 the turn by a third has no offset in halves, and the other two have.)
 */
export function plainHalf(tab, at) {
  const nothing = 'No offsets here';
  if (!(tab === 'time' ? at.part : at.turn)) return { bare: true, note: nothing };
  const say = (note) => ({ bare: false, note });
  // (No instructional sentences when offsets are available: his notes of Sun 13 Dec 2026, 09:14 & 12:56,
  //  "A generator can move every color by an offset ... needs to be removed" and "A generator can play the
  //  picture later by a part of the period. That's excessive. I don't need this text"; principle 9.)
  if (tab === 'time') return say(at.here ? '' : `No offsets in ${partWord(at.m)} of the period on this surface.`);
  if (at.empty.includes(at.n)) return say(`No coloring of this surface in ${at.n} colors.`);
  if (at.generic && at.n >= at.turn) return say('');
  return say(at.here ? '' : nothing);
}

/** What the assignment that is on is, in a few words, for the key that opens the card: "2 colors · period ÷ 3", or "".
 *  `timed` false: for a print that stands still, which has the colours alone. */
export function tcSummary(a = tcGet(), timed = true) {
  if (!a.sig || tcIsPlain(a)) return '';
  const k = Math.max(a.col.length, a.time.length, a.perms.length, (a.rev || []).length), im = tcImages(a, k);
  const out = [];
  if (a.n > 1 && im.some((v) => v.p.some((x, i) => x !== i))) out.push(a.n + ' colors');
  if (timed && a.m > 1 && im.some((v) => v.t)) out.push('period ÷ ' + a.m);
  if (timed && im.some((v) => v.r)) out.push('time reversal');
  return out.join(' · ');
}

/** No generator moves a colour in the assignment `a`. */
export const noColoring = (a) => (a.generic ? !(a.perms || []).some((q) => Array.isArray(q) && q.some((x, c) => x !== c)) : !a.col.some((x) => x % a.n));

/**
 * Has a surface's group any offset to take, by its symbol alone? An offset in p parts is a map of the group onto Z/p. A handle, a cross-cap
 * and a mirror have one in halves, whatever stands beside them. Without those the offsets of the cone points and of the open ends add up to
 * nothing, so it takes two of them that p divides (an open end has no order: every p does).
 * (The card asks the group itself, once it is open. The key was told by the same work until Wed 23 Dec 2026, in the task of the letter that
 * was typed: half a second for oooo's generators, in Node on the lab's Intel.)
 */
function takesOffsets(m, still) {
  const { orders, handles, mirrors, cross = 0, funnels = 0, halfFunnels = 0, rosette } = sigOf(m);
  if (handles || cross || mirrors.length || halfFunnels) return true;
  const ends = [...orders, ...Array(funnels + (rosette ? 1 : 0)).fill(Infinity)];
  // (the primes of the counts there are: eight colors at the most, and twelve parts of the period)
  return (still ? [2, 3, 5, 7] : [2, 3, 5, 7, 11]).some((p) => ends.filter((n) => n === Infinity || n % p === 0).length > 1);
}

/**
 * Why the bar's Time + Color key has nothing to set on this surface and print, or '' when something can be set
 * (or an assignment is already active and can be viewed or cleared). His note of Mon 14 Dec 2026, 21:17:
 * "In two three seven, if you click on time and color, it says no offsets here. So maybe gray out this button
 * when there's no offsets available, similar to the scissors button."
 */
export function tcKeyOff(m, base, { still = false, a = tcGet() } = {}) {
  if (!m || m.kind === 'B') return '';
  if (m.st && m.st.colorSym) return 'This surface has a coloring of its own';
  const sig = tcSigOf(m);
  if (a && a.sig === sig && !tcIsPlain(a)) {
    const plainTime = !a.time.some((x) => x % a.m) && !(a.rev || []).some(Boolean);
    if (!noColoring(a) || (!still && !plainTime)) return '';
  }
  return !base || takesOffsets(m, still) ? '' : 'No offsets here';
}
