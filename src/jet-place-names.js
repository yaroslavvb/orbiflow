// jet-place-names.js — what a place between a surface's features is called (jet-between.js), and by that its number and its ink.
//
// A jet that stands where one stood before a cut, a slider or a link keeps its ink and its beat. The list of the places is written
// anew at every cut, and by their order in it 245 of 475 that stood where one had stood took another ink, over the first cuts of 41
// surfaces (Sun 27 Dec 2026). So a place is known by what it stands beside, told by the features alone: these no cut changes, and a
// link has them too, which numbers the cuts anew. Where the surface has a place of that name as it opens, it has what that one has.
// (13 of the 475 are left. There a new place falls on one of another kind or another pair, by the symmetry that the surface opens with.)

import { acrossCut } from './tree.js';
import { JET_INKS } from './ink-palette.js';

const beyondEnds = new WeakMap();
/** What lies beyond each end of each pair of pants, [[words] of three ends]: a feature by its kind and number, and beyond a cut all the features that it parts from the pair. Told once for each lot of pairs. */
export function beyondOf({ pants, cuts }, sides) {
  if (beyondEnds.has(pants)) return beyondEnds.get(pants);
  const word = (e, { o, mir, cross } = cuts[e.c] ?? {}) => (e.twin ? 't' : e.f !== undefined ? `f${e.f}` : e.k !== undefined ? `k${e.k}` : o !== undefined ? `o${o}${e.s ? '+' : '-'}` : mir !== undefined ? `m${mir}` : cross !== undefined ? `x${cross}` : '');
  const beyond = (y, i) => {
    const e = pants[y][i], own = word(e);
    if (own) return [own];
    const to = acrossCut(sides, e.c, y, i);
    return pants[to.y].flatMap((_, k) => (k === to.i ? [] : beyond(to.y, k))).sort();
  };
  const all = pants.map((pp, y) => pp.map((_, i) => beyond(y, i)));
  beyondEnds.set(pants, all);
  return all;
}

/** The name of the hexagon that has these three ends counter-clockwise, whichever of them it is told from. */
export const hexName = (...ends) => { const i = ends.indexOf([...ends].sort()[0]); return [...ends.slice(i), ...ends.slice(0, i)].join('|'); };

/** The k-th of the places on a flare (jet-between.js, onFlare) as it is counted from half a round on. */
const HALF_ON = [1, 0, 4, 5, 2, 3];
/**
 * The name of the k-th place on the flare of `cuff`. A cuff begins where a seam of its pair of pants arrives, and half a round on the other one leaves: `at`, what lies beyond the ends that the two come from. After a cut it may begin at the other half; `began`: what lay there
 * as the surface opened. It begins now where more of that is.
 */
export function flareName(cuff, k, at, began = at) {
  const both = (a, b) => a.filter((x) => b.includes(x)).length, [a, b] = at, [c, d] = began;
  return `${cuff}~${both(a, d) + both(b, c) > both(a, c) + both(b, d) ? HALF_ON[k] : k}`;
}

/** A number for a name that the surface had not as it opened. */
const numberOf = (name) => [...name].reduce((h, ch) => (31 * h + ch.charCodeAt(0)) % 9973, 7) % 16;
const nextInk = (c) => (c + 1) % JET_INKS.length;
/**
 * The number of each place of a list, by which it has its beat, and its ink, for a surface of n features: [{ number, ink }]. `first`: what the places have as the surface opens, by their names (byName); where that is not given they are counted off as they come. The ink is the
 * next after its number that its pair of pants has not (`inks`: those that this has already).
 */
export function dealt(list, n, first = null) {
  const kept = list.map(({ name }) => first?.get(name));
  list.forEach(({ inks }, i) => { if (kept[i]) inks?.add(kept[i].ink); });
  return list.map(({ name, inks = new Set() }, i) => {
    if (kept[i]) return kept[i];
    const number = first ? numberOf(name) : i;
    let ink = (n + number) % JET_INKS.length;
    for (let k = 0; k < JET_INKS.length && inks.has(ink); k++) ink = nextInk(ink);
    inks.add(ink);
    return { number, ink };
  });
}
/** And by their names, for a surface as it opens. */
export const byName = (list, n) => { const its = dealt(list, n); return new Map(list.map(({ name }, i) => [name, its[i]])); };
