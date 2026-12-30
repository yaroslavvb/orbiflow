// weave-across.js — what the weave of a hyperbolic surface has in it so that it is one at every Length and Twist: bands that cross. (weave.js asks it where the page weaves, opts.woven; the flat surfaces' own rule is
// euclid-prints.js, waysAcross.)
//
// A band goes by how many times its line is as long as the shortest one. But as a Length is pulled to either end some line grows very short, and every other left the weave with it: until Tue 29 Dec 2026 each of the 79
// sliders of the catalogue came to Lengths with bands side by side and nothing across them, oo at 15 of 25, and most of the picture was black. And a short line is crossed by long ones alone: by none under 4.5 where it
// is 0.6 long. So:
//
//   1. THE MEASURE is the shortest line, but no shorter than lets the first two that cross be in the weave: the longer of those two has HELD of a full band at the least. So what a slider does not touch stays in the
//      picture. Where the weave is one by the shortest line alone, as nearly every surface opens, the measure is that line's length and nothing is changed.
//
//   2. A SHORT LINE, under 2 asinh 1 = 1.76 (no two lines as short as that cross), has the line that crosses it best as well, though that is long: else it would lie alone where the weave is one elsewhere.
//
//   3. OF A FAN ONE LINE. What crosses a short line comes in fans: the same line with a turn more round the short one each time, and each hardly longer than the one before (at 0.6: 4.51, 4.60, 4.60, 4.85, 4.85). By their
//      lengths alone nine of them were in at 0.6 and forty at 7, a scribble. So of the lines that cross a far shorter one the shortest is in, and another as far as it comes near to that, measured by what a turn adds
//      (turnOf). Under a Twist the one leaves as the next comes, by degrees. But where a cut of the page is long, what it crosses is so short that the best line across that is another one at each step of the cut's own
//      Twist (at Length 7 ten of them from 0 to 0.04). There the cut has the band, for it lies still (cutHas).
//
//   4. A LINE THAT CROSSES ITSELF comes in where the first two that cross do so on a tiny one: that lies so far down its own collar that the picture has it by the rim (o3 at Length 7: 0.1 and 7 long, and 2.6 for the line that
//      crosses itself, right in the middle). And where those two are very long, or there are none: fff and its kind, all ends, have no two simple lines that cross. It is the shortest such line (on fff a figure of eight round
//      two of the ends), and with it those hardly longer. And on a surface of one pair of pants where that line is short: beside the pair, and where it is very short in place of it, as 23∗ opens.
//
//   5. WHAT IS FAR OUT. There are thousands of lines up to a length of 8, and a walk through all of them ends before (walkedTo). What is longer is known if it is the best across a line that has a band, or nearly the best: that is looked
//      for (weave.js, surveyOn). Any other goes out by degrees as it comes to the end of the walk, and so does a pair that a walk would lose.
//
// All of it goes by lengths, and they move with the sliders without a jump. Which lines cross, and how often, no slider changes (`times`).

import { smooth } from './gl-math.js';
import { shareOf } from './euclid-prints.js';

/** How far on the way from a full band to none (weave.js, FADE0 to CUT) the longer of the first two that cross stands at the most, and how much of a band it has there. */
const AT = 0.36;
export const HELD = 1 - smooth(AT);
/** A line has all of what a short one has from the second length down, and none of it from the first up. */
const SHORT = 2 * Math.asinh(1), SHORT_FULL = SHORT - 0.35;
/** A walk through all the lines goes no farther than for a measure this long; what is longer is looked for only across the lines that it found (weave.js, surveyOn). */
const WALKED = 2.4;
/** By degrees, from the first number to the second: a line so long that crosses a short one goes out; and where the first two that cross are so long, one that crosses itself comes in, and those go out. */
const OVER_OUT = [7.3, 8.4], OWN_IN = [7, 8.3], PAIR_OUT = [7.9, 9.1];
/** But it comes in by no more than the weave is none by the shortest line alone: by how many times the first two that cross are as long as that, on the way from a full band to none and past it. */
const NONE = [0.2, 1.1];
/** On a surface of one pair of pants a line that crosses itself has a band from the second length down, all of it from the first; and from the second of the others down the pair goes, once it is far longer than the shortest line (and comes back where that is tiny: it runs through the middle of the picture then, and little else). */
const OWN_SHORT = [1.4, 2], OWN_TINY = [1.15, 1.4];
/** What crosses a line is looked for no farther than this, a pair's and a short one's: 0.3 more than it has a band, which the sliders may take from it before the next walk. */
export const LONGEST = PAIR_OUT[1] + 0.3, LONGEST_OVER = OVER_OUT[1] + 0.3;
/** A line as short as this has the page's cut across it, one as long as the second has the best line of all: with no Twist the two are one. */
const CUT_TO = 0.3, BEST_FROM = 0.5;
/** And a crossing on one as short as this is so far down its collar that it does not count, from the first number to the second by degrees. */
const DOWN = [0.3, 0.6];
/** ... if the cut is no longer than so many times the width of the short line's collar, its two sides together: nothing much shorter crosses it. From the first number to the second, by degrees. */
const CUT_LONG = [1.5, 1.9];
/** A small surface's bands are narrower (page-weave.js, WEAVE_NARROW), by its shortest line; where the measure is longer, by that one, but by no more than so many times the shortest: so a comb of bands across a tiny line still has gaps. */
const WIDER = 6;
/** Of the lines that cross themselves those no more than this many times as long as the shortest have a full band, and from the second number on none has any. (As f∞∞ opens: page-weave.js, LOOSE_NEXT) */
const OWN = [1.02, 1.12];

const gone = (x, [from, to]) => smooth((x - from) / (to - from));
/** How far a line `len` long counts as a short one: 0 to 1. */
export const shortness = (len) => 1 - gone(len, [SHORT_FULL, SHORT]);
/** By how much a turn more round a line a long lengthens what crosses it n times: the next of its fan is so much longer than the squarest. */
export const turnOf = (a, n = 1) => 2 * n * Math.log(Math.cosh(a / (2 * n)));
/** Of the lines across a long line that a walk does not have by their length those are sure that are no more than so many turns longer than the best one, from the first number to the second. */
const WITHIN = [0.3, 0.6];
/** By how much more than the best line those are longer across a line a long that anything is asked of. */
export const hardlyMore = (a, isShort) => (isShort ? 1 : WITHIN[1]) * turnOf(a);
/** How wide the collar of a line a long is, both sides: no simple line crosses that without going all through it, so what crosses a short line is about as long and longer. */
const collarOf = (a) => 2 * Math.asinh(1 / Math.sinh(a / 2));
/** How much the page's cut, `long` long, has of the band across a line that is `a` long; the best line across that has the rest. */
export const cutHas = (a, long) => (1 - gone(a, [CUT_TO, BEST_FROM])) * (1 - gone(long / collarOf(a), CUT_LONG));
/** Is a line so short, or so nearly, that the page's cut across it is wanted? (A walk that finds it a third longer keeps the cut, for the slider's next steps.) */
export const wantsCut = (a) => a < 1.33 * BEST_FROM;
/** How far a walk through all the lines goes at the most, by the options and the shortest line: one that crosses no shorter line is known up to this length and not beyond. */
export const walkedTo = ({ CUT, MARGIN, LMAX }, lmin) => (CUT + MARGIN) * Math.max(WALKED, Math.min(lmin, LMAX / (CUT + MARGIN)));
/** How surely such a walk has the class c by its length alone: 1, and by degrees, over the last `tail` of its way, 0 where it ends. */
const isKnown = (c, walked, tail = 0.06) => 1 - gone(c.len, [(1 - tail) * walked, walked]);
/** What crosses the lines that such a walk has is looked for, across those that have a band, from the shortest one to so many times the length of the first two that cross. */
export const SOUGHT = 1.1;
/** How many times as long as the shortest a line is that is so far on the way from a full band to none; and as the measure, the first that crosses itself. */
const onWay = ({ fade0, cut }, u) => fade0 + u * (cut - fade0), OWN_AT = 1.8;
/** How far the weave is none by the shortest line alone, where the first two that cross are x times as long; and how far they are longer still. */
const noneBy = (W, x) => gone(x, [onWay(W, NONE[0]), onWay(W, NONE[1])]), farBy = (W, x) => gone(x, [onWay(W, NONE[1]), onWay(W, NONE[1]) + 1.1]);

/**
 * The first two of the classes `cs` that cross, by the longer one's length: { short, long, len }, their places in `cs`, and that length. null: no two do, or none shorter than LONGEST. A walk that has one of the two
 * finds the other; where it is about to lose both of them the pair counts as longer, up to LONGEST, so that another weave has taken its place by then.
 *   by     the places of the simple ones, the shortest first
 *   times  (a, c) -> how often class c crosses class a in one round of a; 0: never
 */
export function firstAcross(cs, by, times, walked) {
  let first = { len: LONGEST };
  for (let i = 1; i < by.length && cs[by[i]].len < first.len; i++) for (let j = 0; j < i; j++) {
    const len = LONGEST + (cs[by[i]].len - LONGEST) * isKnown(cs[by[j]], walked, 0.14);
    if (len < first.len && times(by[j], by[i])) first = { short: by[j], long: by[i], len };
  }
  return first.len < LONGEST ? first : null;
}

/**
 * Of a fan one line (3), among the classes `cs`, whose simple ones stand at the places `by`, the shortest first. lenOf, times: as below.
 *   across(a)   the places of those that cross a, the shortest first
 *   part(a, c)  how much of a band the line c has as one that crosses the far shorter line a: all if it is the best across it
 *   most(c)     no more than that the line c has, by all the shorter ones that it crosses
 */
export function fansOf(W, cs, by, lenOf, times) {
  const kept = new Map(), across = (a) => { let got = kept.get(a); if (!got) kept.set(a, (got = by.filter((c) => c !== a && times(a, c)))); return got; };
  const part = (a, c) => {
    const over = across(a), cut = over.find((k) => cs[k].cut !== undefined), has = cut === undefined ? 0 : cutHas(lenOf(a), cs[cut].len);
    const best = (1 - smooth((cs[c].len - cs[over[0]].len) / turnOf(cs[a].len, times(a, c)))) * Math.min(1, 2 - 2 * has);
    return c === cut ? Math.max(best, Math.min(1, 2 * has)) : best;
  };
  const most = (c) => {
    let s = 1;
    for (const a of by) { const x = cs[c].len / lenOf(a); if (a === c || !(s > 0)) break; if (x > W.fade0 && times(a, c)) s = Math.min(s, Math.max(shareOf(W, x), part(a, c))); }
    return s;
  };
  return { across, part, most };
}

/**
 * By what lengths the weave W measures its lines: `long`, that the first two that cross ask for, whose longer one is `first` long (Infinity: there are none), and `less`, where those have gone out, for the shortest line that crosses itself,
 * `own` long. Each line has its share by the one as far as those two are in, `pair`, and by the other for the rest.
 */
export function measuresOf(W, first, own) {
  const least = own < Infinity ? own / OWN_AT : 0;
  if (first === Infinity) return { pair: 0, long: W.lmin, less: Math.max(W.lmin, least) };
  const by = first / onWay(W, AT), tiny = W.single ? farBy(W, first / W.lmin) * (1 - gone(own, OWN_TINY)) * gone(W.lmin, [CUT_TO, BEST_FROM]) : 0;
  return { pair: (1 - tiny) * (1 - gone(first, PAIR_OUT)), long: Math.max(W.lmin, by), less: Math.max(W.lmin, Math.min(by, least)) };
}
/** How far a line that crosses itself is in. aside: how far the first two that cross do so on a tiny line. (Wherever the pair goes this one has all of its band by then: one of the two makes the weave at any time) */
const ownIn = (W, first, own, aside) => (first === Infinity ? 1 : noneBy(W, first / W.lmin) * Math.max(W.single ? 1 - gone(own, OWN_SHORT) : 0, gone(first, OWN_IN), aside));

/**
 * What each band of the weave W has at the least so that the weave is one: `least` of each class, a share of a full band; W.measure, about how long a line is that has one; and W.unit, the length by which the page narrows all the bands on a
 * small surface.
 *   lenOf(k)  how long class k is as a curve with two sides (one with a single side counts twice: weave.js, effLen)
 */
export function bandsAcross(W, lenOf, times) {
  const cs = W.classes, walked = walkedTo(W.opt, W.lmin), all = cs.map((_, k) => k).filter((k) => !cs[k].lost).sort((a, b) => cs[a].len - cs[b].len), by = all.filter((k) => cs[k].simple), self = all.find((k) => !cs[k].simple);
  for (const c of cs) c.least = 0;
  const pair = firstAcross(cs, by, times, walked), first = pair ? pair.len : Infinity, own = self === undefined ? Infinity : cs[self].len;
  const { across, part, most } = fansOf(W, cs, by, lenOf, times), M = measuresOf(W, first, own), mixed = (of) => of(M.less) + (of(M.long) - of(M.less)) * M.pair;
  W.measure = mixed((x) => x);
  W.unit = mixed((x) => Math.min(x, WIDER * W.lmin));

  /** How surely a walk has the line c: by its length, or as the best, or nearly, across a line that it has and that has a band. */
  const isSure = (c) => {
    let s = isKnown(cs[c], walked);
    for (const a of by) { const x = cs[a].len / first; if (s === 1 || x >= SOUGHT) break; if (a !== c && times(a, c)) s = Math.max(s, isKnown(cs[a], walked) * (1 - gone(x, [1, SOUGHT])) * (1 - gone((cs[c].len - cs[across(a)[0]].len) / turnOf(cs[a].len), WITHIN)) * most(a)); }
    return s;
  };
  if (Math.max(M.long, M.less) > W.lmin) for (const c of by) {
    let s = mixed((x) => shareOf(W, cs[c].len / x));
    if (s > 0) s = Math.min(s, most(c));
    cs[c].least = s > 0 ? Math.min(s * isSure(c), 1 - gone(cs[c].len, PAIR_OUT)) : 0;
  }
  // (one that is the first pair's, or hardly longer, is in as far as that)
  const short = pair ? by.filter((a) => shortness(lenOf(a)) > 0 && across(a).length) : [], isIn = (len) => Math.min(M.pair, 1 - gone(len, PAIR_OUT)) * Math.max(1 - gone(len, OVER_OUT), 1 - gone(len / first, [1, 1.1]));
  for (const a of short) for (const c of across(a)) cs[c].least = Math.max(cs[c].least, HELD * shortness(lenOf(a)) * part(a, c) * isIn(cs[c].len));

  if (own === Infinity) return;
  /** Do the first two that cross do so on a tiny line? By how much sooner two others do, that both have a band (of the lines across one tiny line one alone has): 1 where they do not, and by degrees 0 where they are shorter by one. */
  const aside = () => {
    const tiny = by.filter((a) => lenOf(a) < DOWN[1] && across(a).length);
    if (!tiny.length) return 0;
    let on = Infinity, off = Infinity;
    by.forEach((c, i) => {
      if (cs[c].len > Math.min(on, off) + 1) return;
      for (const a of by.slice(0, i)) if (times(a, c)) {
        const t = 1 - gone(lenOf(a), DOWN);
        on = Math.min(on, cs[c].len + 1 - t);
        if (!tiny.some((b) => b !== a && times(b, a) && times(b, c))) off = Math.min(off, cs[c].len + t);
      }
    });
    return gone(off - on, [-1, 0]);
  };
  const comes = ownIn(W, first, own, aside());
  if (comes > 0) for (const c of all) if (!cs[c].simple) cs[c].least = comes * (1 - gone(cs[c].len / own, OWN));
}
/** How long a line that crosses itself is let into the weave, where the shortest one is `own` long, with `margin` more that is followed. */
export const ownReach = (own, margin) => own * (OWN[1] + margin);
/** Are lines that cross themselves in the weave, or nearly, where the first two that cross are so long, the shortest line that another crosses `short`, and the shortest that crosses itself `own`? */
export const wantsOwn = (W, first, short, own) => first > OWN_IN[0] - 0.4 || wantsCut(short) || (W.single && 0.95 * own < OWN_SHORT[1]);
/** And how long the first two may be there and have anything of the weave: they are looked for no farther. */
export const pairReach = (W, own) => (W.single && own < OWN_TINY[0] && W.lmin > 1.1 * BEST_FROM ? 1.05 * (onWay(W, NONE[1]) + 1.1) * W.lmin : LONGEST);
