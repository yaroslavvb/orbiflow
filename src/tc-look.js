// tc-look.js — the surface as Time + Color's card (tc-ui.js) needs it: its generators with their names, their relations,
// the assignment that is on, and which counts have anything to set.

import { tcGet, tcFresh, tcImages, tcStep } from './tc-store.js';
import { tcAhead, tcGroup, tcGenSets, tcRows, tcTurnings } from './tc-kernel.js';
import { offsetsOpen, offsetsFit, countOpen, gcd, permId } from './tc-group.js';
import { tcSigOf } from './fluid-domain.js';
import { createGenNamer, namesOf, wordName } from './gen-names.js';
import { COLOR_COUNTS, TIME_PARTS, openingOf } from './tc-open.js';

/** A generator's number for each of `k` generators: 0 where the list has none. */
export const pad = (arr, k) => Array.from({ length: k }, (_, i) => arr[i] || 0);

/** Generator `i`'s permutation of `n` colours in a list of them: none of them moves where the list has none for that count. */
export const permAt = (perms, i, n) => (perms && Array.isArray(perms[i]) && perms[i].length === n ? perms[i] : permId(n));

/** The name the card shows for generator `i` of the view `v`: gen-names.js's ({ label, icon, ends }). */
export const shown = (v, i) => (v.names && v.names[i]) || wordName(v.gens[i].what.type, 0, v.gens[i].what.order);

/** The one number by which a permutation moves every colour on, or -1 where it is no such shift. */
export const shiftOf = (p) => (p.every((x, c) => x === (c + p[0]) % p.length) ? p[0] : -1);
/** What generator `i` of the view has of both halves as one pair, `j` colours on and as many of the n parts of the period later (Coupled): that number, or -1 where the two are not the same part. */
export function pairOf(v, i) {
  const { p, t } = tcImages(v.a, v.k)[i], j = shiftOf(p);
  return j * v.a.m === t * v.n ? j : -1;
}

/** Does generator `i` of the view follow another one, under Color or under Time: is its least offset there none that it can have alone? */
export function follows(v, i) {
  const tied = (rows, parts) => {
    const least = offsetsOpen(rows, v.k, parts, i)[1];
    return !!least && !offsetsFit(rows, Array.from({ length: v.k }, (_, j) => (j === i ? least : 0)), parts);
  };
  return tied(v.rows, v.n) || tied(v.trows, v.n) || (v.a.time.some((x) => x % v.a.m) && tied(v.trows, v.a.m));
}

/** A view with no generator in it, and so with nothing to set but what time does by itself. */
const bareView = (a, step = 0) => ({
  off: '', sets: [], gens: [], rows: [], a, k: 0, n: Math.max(2, a.n), step, m: Math.max(2, a.m), parts: [], part: 0, turn: 0, empty: [],
  rev: [], pat: '', trows: [], turnings: [], canTurn: [], most: () => [],
});

/**
 * page: the page's state; getBase(): the surface's own domain for the fluid, or null while there is none; couples(): the print in
 * front goes by beats, and has the step of Coupled (in another one that waits).
 *   look()          the surface as the card needs it now, a view:
 *                   { sig, base, sets, set, gens, names, setNames, rows, trows, rev, pat, turnings, canTurn, most, a, k, n, step, m,
 *                   off (why nothing can be set, or ''), wait? (the fluid's piece is not there yet), and openingOf's }
 *   countsOf(v, dis) which counts have anything to set in it: hasSet(colors), hasTime(parts of the period)
 *   lookBy(base)    look() for a piece that has just come, in steps: what it finds is kept, and look() has it at once
 */
export function createTcLook({ page, getBase, couples = () => false }) {
  const openMemo = { key: '', at: new Map() };   // (which counts have anything to set, for the surface and set that are up)
  let opening = { sig: '', of: null };           // (openingOf, kept by the surface)
  // (the ways time can be turned round, and which generators any of them turns: by the piece's own relations. Not by
  //  the surface's name: a way is said by the generators' places, and a slider can change which mirror stands at
  //  which place while the name stays. On ∗3232 the ways are 0000 1010 0101 1111 where its first cut is short and
  //  0000 1100 0011 1111 past 0.075 of the slider's way, and the row went on offering the first.)
  let turnMemo = { rows: null, list: [], can: [], most: null };
  const timeMemo = new WeakMap();                // (which periods have an offset to set under a reversal: by the relations it twists)

  // The names of the generators that are up (gen-names.js): each the Fenchel–Nielsen name of the feature it belongs
  // to, as Play's list and Reload's say it (his word of Thu 17 Dec 2026: "I should use the same names everywhere").
  // Until then a row said a letter and a word, "b, 3-fold rotation". Found once for a piece and a set: the namer asks
  // the picture's scene which feature each generator keeps in place.
  // (every set of the piece is named in the one pass that makes the namer: it tells the generators by the picture as
  //  it stands then, and the picture moves)
  let nameMemo = { base: null, sets: [] };
  function namesFor(m, base, grp, sets) {
    if (nameMemo.base === base && nameMemo.sets.length === sets.length) return nameMemo.sets;
    let namer = null;
    try { namer = createGenNamer(m, base, grp ? grp.p0 : null); } catch { namer = null; }
    const named = sets.map((gens) => {
      let names = null;
      try { names = namer ? namesOf(namer, gens) : null; } catch { names = null; }
      return names || gens.map((g) => wordName(g.what.type, 0, g.what.order));
    });
    nameMemo = { base, sets: named };
    return named;
  }

  /**
   * `most(m)` of a view: the most offsets in time that each generator can have with the period in `m` parts, over every way that time can be turned round (turnMemo). One that a turning turns has all of them then, for its own moment in the period is free. One
   * that none turns has none but even ones where `m` is even: a translation all of those, and a rotation as many of them as its order leaves it, which 532 has none of, so the turnings are asked.
   */
  function mostOf(base, set, gens, m) {
    const { rows, list, can, most } = turnMemo, k = gens.length, even = m % 2 ? m : m / 2, open = (rev, i) => offsetsOpen(/1/.test(rev) ? tcRows(base, set, [...rev].map(Number)) : rows, k, m, i).length;
    if (!most.has(m)) most.set(m, gens.map(({ what }, i) => {
      if (can[i]) return m;
      if (list.length > 1 && what.type !== 'turn') return even;
      const all = list.length > 1 ? gcd(what.order, even) : 0;
      let n = open('', i);
      for (const rev of list) if (n < all) n = Math.max(n, open(rev, i)); else break;
      return n;
    }));
    return most.get(m);
  }

  const mine = () => { const a = tcGet(), m = page.view.m; return m && a.sig && a.sig === tcSigOf(m) ? a : tcFresh(); };

  function look() {
    const m = page.view.m;
    if (!m || m.kind === 'B') return { ...bareView(tcFresh()), sig: '', off: 'No pattern on this surface.' };
    const sig = tcSigOf(m), base = getBase(), a = mine(), step = couples() ? tcStep(a) : 0;
    if (!base) return { ...bareView(a, step), sig, wait: true };
    const grp = tcGroup(base), sets = tcGenSets(base), set = a.set < sets.length ? a.set : 0, gens = sets[set] || [];
    // (a surface with no symmetry at all, the sphere 1 or the rosette •, has a group of one element and nothing to set in it)
    if (!gens.length) return { ...bareView(a, step), sig, base };
    const off = m.st && m.st.colorSym ? 'This surface has a coloring of its own.' : '';
    const rows = tcRows(base, set), k = gens.length;
    if (opening.sig !== sig) opening = { sig, of: openingOf(rows, k, sets.some((s) => s.length < 2)) };
    const o = opening.of;
    // (which generators turn time round, and the relations of the offsets in time as those turns make them: a
    //  generator that turns time round changes the sign of what follows it in a relation. `rows` stay the colours'.)
    const rev = pad(a.rev || [], k).map((x) => (x ? 1 : 0)), pat = rev.join('');
    const trows = rev.some(Boolean) ? tcRows(base, set, rev) : rows;
    // (every way time can be turned round here, and whether any of them turns a given generator: a turning is an
    //  offset in halves by another name, so the same relations say it)
    if (turnMemo.rows !== rows) turnMemo = { rows, list: tcTurnings(base, set).list.map((r) => r.join('')), can: gens.map((_, i) => offsetsOpen(rows, k, 2, i).length > 1), most: new Map() };
    const setNames = namesFor(m, base, grp, sets);
    // (the count the card shows where none is chosen yet: the least that gives some generator an offset to take)
    return { sig, base, sets, set, gens, names: setNames[set] || [], setNames, rows, trows, rev, pat, turnings: turnMemo.list, canTurn: turnMemo.can, most: (m) => mostOf(base, set, gens, m), a, k, off, ...o, n: a.n > 1 ? a.n : o.turn || COLOR_COUNTS[0], step, m: a.m > 1 ? a.m : o.part || TIME_PARTS[0] };
  }

  function* lookBy(base) {
    while (tcAhead(base)) yield;
    namesFor(page.view.m, base, tcGroup(base), tcGenSets(base)); yield;
    const v = look(), { hasSet, hasTime } = countsOf(v, !!v.off);
    for (const n of COLOR_COUNTS) { yield; hasSet(n); }
    for (const n of TIME_PARTS) { yield; hasTime(n); }
    return v;
  }

  // (a count that gives no generator an offset to take has nothing to set, and its chip is gray: his note of Fri 11
  //  Dec 2026, 11:36, "if a period has no possible settings, gray it out". Found once for a surface and a set of
  //  generators, and kept: the relations do not change under the sliders.)
  function countsOf(v, dis) {
    const setKey = v.sig + '|' + (v.set || 0), none = dis || !v.k;
    if (openMemo.key !== setKey) { openMemo.key = setKey; openMemo.at = new Map(); }
    const hasSet = (cnt) => { if (none) return true; if (!openMemo.at.has(cnt)) openMemo.at.set(cnt, countOpen(v.rows, v.k, cnt)); return openMemo.at.get(cnt); };
    // (the same of the offsets in time, which go by the relations as the turnings that are on make them.
    //  With none on they are the colours' relations and are kept as those are; under a reversal they are kept by the
    //  twisted relations themselves, which a slider that moves a mirror to another place changes.)
    const hasTime = (cnt) => {
      if (none) return true;
      if (!v.rev.some(Boolean)) { const at = 't|' + cnt; if (!openMemo.at.has(at)) openMemo.at.set(at, countOpen(v.trows, v.k, cnt)); return openMemo.at.get(at); }
      let kept = timeMemo.get(v.trows);
      if (!kept) timeMemo.set(v.trows, kept = new Map());
      if (!kept.has(cnt)) kept.set(cnt, countOpen(v.trows, v.k, cnt));
      return kept.get(cnt);
    };
    return { hasSet, hasTime };
  }

  return { look, lookBy, countsOf };
}
