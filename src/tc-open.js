// tc-open.js — what a surface's group leaves open to Time + Color (tc-ui.js): the counts of its card, what the card says
// where nothing is on there, and what the key in the bar says, or why it is gray. And the steps of the tab Coupled.

import { tcGet, tcImages, tcIsPlain, tcStep } from './tc-store.js';
import { countOpen, gcd, offsetsOpen, permIsId } from './tc-group.js';
import { tcSigOf } from './fluid-domain.js';
import { sigOf } from './model.js';
import { beatText, partWord } from './tc-marks.js';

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
 * The counts in which the rows of a tab of the view `v` may be the tallest: of all that a press can bring those that give no generator fewer places than another one does. (The rows go by how many places they have; the strips of
 * "Any permutation" have one line in every count.)
 */
export function tallCounts(v, which) {
  const time = which === 'time', now = time ? v.m : v.n;
  if (!v.k || v.off || (which === 'color' && v.a.generic)) return [now];
  const all = (time ? v.parts : COLOR_COUNTS.filter((n) => !v.empty.includes(n))).map((n) => ({ n, rooms: time ? v.most(n) : v.gens.map((_, i) => offsetsOpen(v.rows, v.k, n, i).length) }));
  const least = all.filter((a, i) => !all.some((b, j) => j !== i && b.rooms.every((x, g) => x >= a.rooms[g]) && (j > i || b.rooms.some((x, g) => x > a.rooms[g])))).map(({ n }) => n);
  return least.length ? least : [now];
}

// ---- Coupled: time by itself moves every colour on by a step (tc-store.js, `step`), and a generator can have both halves as one pair

/** The steps that the card offers of `n` colours: none, and each that divides them. (Any other is one of these with the inks handed out in another order. An address may say it) */
export const stepsOpen = (n) => Array.from({ length: n }, (_, s) => s).filter((s) => !s || n % s === 0);

/** The step at another count of colours: as it is where it divides that, else one on; where a generator turns time round (`turned`) half of them, and none of an odd count (tc-store.js, stepHolds). */
export const stepKept = (step, n, turned) => (!step ? 0 : turned ? (n % 2 ? 0 : n / 2) : step < n && n % step === 0 ? step : 1);

/**
 * A generator's pair is `j` colours and as many of the n parts of the period, and a pair of the kind may say what `step` does by itself: with two colours one on with each beat, half a period and one on is what a beat does.
 * The least of the pairs `open` that is one law with `j` while that step is on: `j` itself where there is no less.
 */
export function doubleUnder(n, step, j, open) {
  if (!step) return j;
  const beat = gcd(n, step), same = (d) => d % beat === 0 && ((d / beat) * step - d) % n === 0;   // (a beat is so many of the n parts)
  return open.find((i) => i < j && same(j - i)) ?? j;
}

/**
 * Into how many parts the period has to be cut for some pairs, `js` of n each, beside the offsets in time that are on: n where none is, else as it is cut if that can say them, else the least that can say both.
 * 0: that is more than the twelve there are at the most.
 */
export function cutFor({ n, a: { m, time } }, js) {
  const cuts = time.some((x) => x % m) ? [m, (m * n) / gcd(m, n)] : [n];
  return cuts.find((p) => p <= 12 && js.every((j) => (j * p) % n === 0)) || 0;
}

/**
 * A half of the card while nothing is on there: what its line says, and whether that is all there is of it (`bare`:
 * nothing can be set on this surface in any count). Found on 532, Sat 12 Dec 2026, whose group allows no offset at all:
 * the card said that each generator can have one, over a row of counts that were all gray.
 * `at`: what is open (openingOf), the count on show (`m` parts, `n` colors), whether that count gives some generator an
 * offset (`here`), whether the box of "Any permutation" is ticked (`generic`), and the step of Coupled, which has a use for any count.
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
  if (at.step) return say('');
  if (at.empty.includes(at.n)) return say(`No coloring of this surface in ${at.n} colors.`);
  if (at.generic && at.n >= at.turn) return say('');
  return say(at.here ? '' : nothing);
}

/** What the assignment that is on is, in a few words, for the key that opens the card: "2 colors · ½ period +1 · period ÷ 3", or "".
 *  `timed` false: for a print that stands still, which has the colours alone; `ruled` false: for one that goes by no beats (print-kinds.js, takesStep). */
export function tcSummary(a = tcGet(), timed = true, ruled = timed) {
  if (!a.sig || tcIsPlain(a)) return '';
  const k = Math.max(a.col.length, a.time.length, a.perms.length, (a.rev || []).length), im = tcImages(a, k), step = ruled ? tcStep(a) : 0;
  const out = [];
  if (step || (a.n > 1 && im.some((v) => v.p.some((x, i) => x !== i)))) out.push(a.n + ' colors');
  if (step) out.push(`${beatText(a.n, step)} period +${step}`);
  if (timed && a.m > 1 && im.some((v) => v.t)) out.push('period ÷ ' + a.m);
  if (timed && im.some((v) => v.r)) out.push('time reversal');
  return out.join(' · ');
}

/** No generator moves a colour in the assignment `a`. */
export const noColoring = (a) => (a.generic ? !(a.perms || []).some((q) => Array.isArray(q) && q.some((x, c) => x !== c)) : !a.col.some((x) => x % a.n));
/** No generator has both halves there: none that moves a colour is later, or turns time round. */
export const noPairs = (a) => !tcImages(a).some((v) => (v.t || v.r) && !permIsId(v.p));

/**
 * Has a surface's group any offset to take, by its symbol alone? An offset in p parts is a map of the group onto Z/p. A handle, a cross-cap
 * and a mirror have one in halves, whatever stands beside them. Without those the offsets of the cone points and of the open ends add up to
 * nothing, so it takes two of them that p divides (an open end has no order: every p does).
 * (The card asks the group itself, once it is open. The key was told by the same work until Wed 23 Dec 2026, in the task of the letter that
 * was typed: half a second for oooo's generators, in Node on the Intel.)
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
 * `ruled`: in this print time by itself can move the colours on (print-kinds.js, takesStep), which it can on every surface.
 */
export function tcKeyOff(m, base, { still = false, ruled = false, a = tcGet() } = {}) {
  if (!m || m.kind === 'B') return '';
  if (m.st && m.st.colorSym) return 'This surface has a coloring of its own';
  if (ruled) return '';
  const sig = tcSigOf(m);
  if (a && a.sig === sig && !tcIsPlain(a)) {
    const plainTime = !a.time.some((x) => x % a.m) && !(a.rev || []).some(Boolean);
    if (!noColoring(a) || (!still && !plainTime)) return '';
  }
  return !base || takesOffsets(m, still) ? '' : 'No offsets here';
}
