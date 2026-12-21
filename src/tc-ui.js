// tc-ui.js — the dialog "Time + Color": for each generator of the surface's group, an offset in time and an offset
// (or a permutation) of the colours.
//
// His words (Thu 10 Dec 2026): "replace multiscale checkbox ... by new control which allows me to specify coloring of
// the group ... I want to see the list of generators, and then for each generator, I specify an offset ... When I
// click Time + Color, I have a dialog with two tabs: Type, Time, and another one called Color ... there is a checkbox
// which unlocks generic color permutations and the dialog there lets me select a permutation for each generator ...
// I should have a selector which lets me select the minimal generator set ... Hovering over the generator should help
// me visualize what the generator is doing geometrically." And: "Note that it's both time and color. The time should
// specify an offset".
//
// The assignment itself lives in tc-store.js; what it means for the fluid, in tc-kernel.js. This module is the card:
// it lists the generators (tcGenSets), offers each the offsets that some map of the group allows (offsetsOpen), and
// when one is chosen moves the others as little as the group's relations ask (offsetsWith). A set of permutations
// that does not fit the relations is kept in the card and not put on the picture until it does.
//
// A generator may also turn time round (his words, Sat 19 Dec 2026: "also support generic space-time crystal. It's
// not only that I have offsets, but I also can do negation of time ... design a proper UI that lets me all explore
// time reversal symmetries"; Xu and Wu, arXiv:1703.03388). Under Time each generator has a switch for the way its
// time runs, and a row, Reversal, lists every way the generators can be turned at once: they are the maps of the
// group into a group of two, so a switch that the relations tie to others takes those with it. The offsets on offer
// are then the ones that fit the relations as the turned generators change them (tcRows with the turnings).

import { tcGet, tcSet, tcClear, tcListen, tcImages, tcIsPlain, tcInfo, tcFresh } from './tc-store.js';
import { tcGroup, tcGenSets, tcGens, tcRows, tcCheck, tcMend, tcValidPerms, tcTurnings, valueOfWord } from './tc-kernel.js';
import { offsetsWith, offsetsOpen, offsetsFit, offsetsNear, countOpen, permId, permShift, permCycles, wordText, gcd } from './tc-group.js';
import { retimeOffsets } from './tc-offset-solve.js';
import { tcSigOf } from './fluid-domain.js';
import { sigText } from './model.js';
import { tcInk } from './jets.js';
import { outsideOf, placeUnderBar, watchBar } from './float-place.js';
import { createGenNamer, namesOf, wordName } from './gen-names.js';
import { genChipHtml, genIconHtml } from './gen-chip.js';

const COLOR_COUNTS = [2, 3, 4, 5, 6, 7, 8], TIME_PARTS = [2, 3, 4, 5, 6, 8, 12];
const PART_WORDS = { 2: 'halves', 3: 'thirds', 4: 'quarters', 5: 'fifths', 6: 'sixths', 8: 'eighths', 12: 'twelfths' };
const partWord = (x) => PART_WORDS[x] || x + 'ths';
const WHY_MS = 2600;   // (how long the card's line says why a gray count is gray, after a press on it)
const LINE_MS = 2600;  // (how long a finger or Pencil tap shows a generator)
const FRACS = { '1/2': '½', '1/3': '⅓', '2/3': '⅔', '1/4': '¼', '3/4': '¾', '1/5': '⅕', '2/5': '⅖', '3/5': '⅗', '4/5': '⅘', '1/6': '⅙', '5/6': '⅚', '1/8': '⅛', '3/8': '⅜', '5/8': '⅝', '7/8': '⅞' };
const esc = (s) => String(s).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
const pad = (arr, k) => Array.from({ length: k }, (_, i) => arr[i] || 0);

/** v parts of m, as a fraction of the whole: "0", "⅓", "5/12". */
export function fracText(v, m) {
  if (!v) return '0';
  const g = gcd(v, m), key = v / g + '/' + m / g;
  return FRACS[key] || key;
}

/** The way time runs, as a mark: a filled triangle, to the right where it runs on and to the left where it runs back. */
export function timeDirSvg(back) {
  return `<svg class="tc-dirmark" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" focusable="false"><path d="${back ? 'M11.8 3v10L3.8 8z' : 'M4.2 3v10l8-5z'}" fill="currentColor"/></svg>`;
}

/** What a generator is, in a word or three. */
export function genLabel(what) {
  if (what.type === 'mirror') return 'mirror';
  if (what.type === 'turn') return what.order ? `${what.order}-fold rotation` : 'rotation';
  if (what.type === 'roto') return what.antipodal ? 'point reflection' : what.order ? `${what.order}-fold rotoreflection` : 'rotoreflection';
  if (what.type === 'slide') return 'translation';
  if (what.type === 'glide') return 'glide reflection';
  if (what.type === 'limit') return 'rotation about a cusp';
  return what.type;
}

/** A set of generators in a few words: "3 mirrors", "mirror + 6-fold rotation", "3-fold rotation + two 2-fold rotations". */
export function setLabel(gens) {
  const count = new Map(), WORDS = ['', '', 'two', 'three', 'four', 'five', 'six'];
  for (const g of gens) { const l = genLabel(g.what); count.set(l, (count.get(l) || 0) + 1); }
  // (a count before a label that begins with a number is said in a word: "two 2-fold rotations")
  return [...count].map(([l, c]) => (c > 1 ? `${/^\d/.test(l) && WORDS[c] ? WORDS[c] : c} ${l}s` : l)).join(' + ');
}

/** Compact SVG diagram for one generator (`what` from describeIso) inside the generator-set selector. */
export function genDiagramSvg(what) {
  const head = '<svg class="tc-gdiag" viewBox="0 0 20 20" width="18" height="18" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">';
  if (what.type === 'mirror') {
    // (the upright bar alone: his note of Wed 16 Dec 2026, 13:59. Until then an angle stood at each side of it.)
    return head + '<path d="M10 2.5v15" stroke-width="2"/></svg>';
  }
  if (what.type === 'turn' || what.type === 'limit') {
    const label = what.type === 'limit' ? '∞' : (what.order ? String(what.order) : '');
    const fs = label.length >= 2 ? 7.6 : what.type === 'limit' ? 8.8 : 9;
    return head
      + '<path d="M16.5 13.5A7.4 7.4 0 1 1 15.7 5.2" stroke-width="1.55"/>'
      + '<path d="M13.1 5.3l2.7.1-.1-2.7" stroke-width="1.55"/>'
      + (label ? `<text x="9.9" y="10.4" text-anchor="middle" dominant-baseline="central" fill="currentColor" stroke="none" font-size="${fs}" font-weight="700">${esc(label)}</text>` : '')
      + '</svg>';
  }
  if (what.type === 'slide') {
    return head + '<path d="M3 10h13.8M12.2 5.8 16.8 10l-4.6 4.2" stroke-width="1.75"/></svg>';
  }
  if (what.type === 'glide') {
    return head
      + '<path d="M3 10h12.6" stroke-width="1.6" stroke-dasharray="2.4 2"/>'
      + '<path d="M12.6 6.3 16.6 10l-4 3.7" stroke-width="1.6"/>'
      + '<circle cx="5.8" cy="5.8" r="1.4" fill="currentColor" stroke="none"/>'
      + '<circle cx="10.8" cy="14.2" r="1.4" fill="currentColor" stroke="none"/>'
      + '</svg>';
  }
  if (what.type === 'roto') {
    if (what.antipodal) {
      return head + '<circle cx="10" cy="10" r="2.2" fill="currentColor" stroke="none"/><path d="M4 4l3.3 3.3M16 16l-3.3-3.3M16 4l-3.3 3.3M4 16l3.3-3.3" stroke-width="1.55"/></svg>';
    }
    const label = what.order ? String(what.order) : '';
    const fs = label.length >= 2 ? 7.2 : 8.6;
    return head
      + '<path d="M16.5 13.5A7.4 7.4 0 1 1 15.7 5.2" stroke-width="1.55"/>'
      + '<path d="M13.1 5.3l2.7.1-.1-2.7" stroke-width="1.55"/>'
      + '<path d="M7.2 5h5.6" stroke-width="1.35"/>'
      + (label ? `<text x="9.9" y="11.3" text-anchor="middle" dominant-baseline="central" fill="currentColor" stroke="none" font-size="${fs}" font-weight="700">${esc(label)}</text>` : '')
      + '</svg>';
  }
  return head + `<text x="10" y="10.4" text-anchor="middle" dominant-baseline="central" fill="currentColor" stroke="none" font-size="8.5" font-weight="700">${esc(what.type.slice(0, 2))}</text></svg>`;
}

/**
 * Compact symbolic diagram for a set of generators: one glyph per generator in the set. With the generators' names
 * (gen-names.js) each glyph is the mark of the generator's own chip, so that a set reads as the rows under it do.
 */
export function setDiagramHtml(gens, names = null) {
  return `<span class="tc-setdiag" aria-hidden="true">${gens.map((g, i) => (names && names[i] && names[i].icon ? genIconHtml(names[i].icon, 'tc-gdiag') : genDiagramSvg(g.what))).join('')}</span>`;
}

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

/** Disjoint non-trivial cycles of permutation `p`, as 0-based color index arrays (empty for identity). */
export function permCycleGroups(p) {
  const seen = new Array(p.length).fill(false), out = [];
  for (let i = 0; i < p.length; i++) {
    if (seen[i] || p[i] === i) continue;
    const cyc = [];
    for (let j = i; !seen[j]; j = p[j]) { seen[j] = true; cyc.push(j); }
    out.push(cyc);
  }
  return out;
}

/** A permutation typed in cycles, colours counted from 1: "(1 2)(3 4 5)", "(12)(345)", "e" or nothing. Null if it is not one of n colours. */
export function parseCycles(text, n) {
  const t = String(text || '').trim();
  const p = permId(n);
  if (!t || /^(e|id|1|\(\))$/i.test(t)) return p;
  if (!/^(\s*\([\d\s,]*\))+\s*$/.test(t)) return null;
  const seen = new Set();
  for (const part of t.match(/\(([^)]*)\)/g)) {
    const inner = part.slice(1, -1).trim();
    if (!inner) continue;
    let nums = inner.split(/[\s,]+/).filter(Boolean);
    if (nums.length === 1 && nums[0].length > 1 && n <= 9) nums = nums[0].split('');
    const cyc = nums.map((x) => parseInt(x, 10) - 1);
    if (cyc.some((x) => !(x >= 0 && x < n) || seen.has(x))) return null;
    cyc.forEach((x) => seen.add(x));
    if (new Set(cyc).size !== cyc.length) return null;
    for (let i = 0; i < cyc.length; i++) p[cyc[i]] = cyc[(i + 1) % cyc.length];
  }
  return p;
}

/** The colour number c of n, as the Jets draw it, for a swatch. */
export function inkCss(n, c) {
  const k = tcInk(n, c), mix = (i) => Math.round(255 * Math.min(1, 0.35 * k.a[i] + 0.65 * k.b[i]));
  return `rgb(${mix(0)},${mix(1)},${mix(2)})`;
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

const keyOffCache = new Map();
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
    const plainCol = a.generic ? !(a.perms || []).some((q) => Array.isArray(q) && q.some((x, c) => x !== c)) : !a.col.some((x) => x % a.n);
    const plainTime = !a.time.some((x) => x % a.m) && !(a.rev || []).some(Boolean);
    if (!plainCol || (!still && !plainTime)) return '';
  }
  if (!base) return '';
  const ckey = sig
    ? `${sig}|${still ? 1 : 0}|${base.kind || ''}|${base.tc ? 1 : 0}|${base.walls ? base.walls.length : 0}|${base.syms ? base.syms.length : 0}|${base.group ? base.group.length : 0}|${base.rosette ? 1 : 0}|${base.frieze ? 1 : 0}`
    : '';
  if (ckey && keyOffCache.has(ckey)) return keyOffCache.get(ckey);
  const grp = tcGroup(base), gens = grp ? (tcGens(base, 0) || []) : [];
  let off = '';
  if (!grp || !gens.length) off = 'No offsets here';
  else {
    const o = openingOf(tcRows(base, 0), gens.length, gens.length < 2);
    if (still ? !o.turn : (!o.part && !o.turn)) off = 'No offsets here';
  }
  if (ckey) {
    if (keyOffCache.size >= 64) keyOffCache.clear();
    keyOffCache.set(ckey, off);
  }
  return off;
}

/**
 * The card. deps:
 *   pop        the card's element (the page's template has it empty)
 *   key        the key that opens it and shuts it (in the bar), `back` where the focus goes on a close
 *   getModel() the surface that is up
 *   getBase()  the surface's own domain for the fluid (not a kernel's), or null while there is none
 *   overlay    tc-over.js's overlay: show(M), hide()
 *   noFluid()  the print that is up has no fluid (the Clocks, the Scrolls)
 *   still()    it stands still (the Scrolls): the card has the colours alone, and no tab for time
 *   onBeforeOpen?(), onOpen(), onClose(), onChange(), onTabSwitch({ from, to, offsetPx })
 */
export function createTcDialog(deps) {
  const pop = deps.pop;
  const none = { open() {}, close() {}, toggle() {}, isOpen: () => false, sync() {}, state: () => ({ open: false }) };
  if (!pop) return none;
  let open = false, tab = 'color', draft = null, hover = -1, pinned = -1, lastKey = '', watch = 0, keptPerms = null, moving = null, mendedGens = [];
  let pressing = false, owed = false, soon = [];   // (a pointer is down in the card; a look that waits for it to be let go; looks to come)
  let sheetKey = '', sheetSurfKey = '';            // (bottom-sheet height lock on narrow screens so Color/Time tabs never jump vertically)
  let view = null;      // what the card shows now: { sig, base, grp, sets, gens, rows, a, k, off (why nothing can be set, or ''), and openingOf's }
  const openMemo = { key: '', at: new Map() };   // (which counts have anything to set, for the surface and set that are up)
  let opening = { sig: '', of: null };           // (openingOf, kept by the surface)
  // (the ways time can be turned round, and which generators any of them turns: by the piece's own relations. Not by
  //  the surface's name: a way is said by the generators' places, and a slider can change which mirror stands at
  //  which place while the name stays. On ∗3232 the ways are 0000 1010 0101 1111 where its first cut is short and
  //  0000 1100 0011 1111 past 0.075 of the slider's way, and the row went on offering the first.)
  let turnMemo = { rows: null, list: [], can: [] };
  const timeMemo = new WeakMap();                // (which periods have an offset to set under a reversal: by the relations it twists)
  let turnShown = '';                            // (the turning that the row of them last brought into sight)
  let whyNot = '', whyTimer = 0;   // (what a press on a gray count was told, for the moment the card's line says it)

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

  const mine = () => { const a = tcGet(), m = deps.getModel(); return m && a.sig && a.sig === tcSigOf(m) ? a : tcFresh(); };
  /** The print that is up draws an assignment with no fluid (the Clocks): nothing of the fluid's limits applies. */
  const noFluid = () => typeof deps.noFluid === 'function' && !!deps.noFluid();
  /** It stands still (the Scrolls): there is nothing for an offset in time to do, and the card offers none. */
  const still = () => typeof deps.still === 'function' && !!deps.still();

  /** The surface as the card needs it: its generators, their relations, the assignment that is on. */
  function look() {
    const m = deps.getModel();
    const noTurns = { rev: [], pat: '', trows: [], turnings: [], canTurn: [] };
    if (!m || m.kind === 'B') return { sig: '', off: 'No pattern on this surface.', sets: [], gens: [], rows: [], a: tcFresh(), k: 0, n: 2, m: 2, ...noTurns };
    const sig = tcSigOf(m), base = deps.getBase(), a = mine();
    if (!base) return { sig, off: '', wait: true, sets: [], gens: [], rows: [], a, k: 0, n: Math.max(2, a.n), m: Math.max(2, a.m), ...noTurns };
    const grp = tcGroup(base);
    // (a surface with no symmetry at all, the sphere 1 or the rosette •, has a group of one element and nothing to set)
    const bare = { sig, base, off: '', sets: [], gens: [], rows: [], a, k: 0, n: Math.max(2, a.n), m: Math.max(2, a.m), parts: [], part: 0, turn: 0, empty: [], ...noTurns };
    if (!grp) return bare;
    const sets = tcGenSets(base), set = a.set < sets.length ? a.set : 0, gens = sets[set] || [];
    if (!gens.length) return bare;
    let off = '';
    if (m.st && m.st.colorSym) off = 'This surface has a coloring of its own.';
    const rows = tcRows(base, set), k = gens.length;
    if (opening.sig !== sig) opening = { sig, of: openingOf(rows, k, sets.some((s) => s.length < 2)) };
    const o = opening.of;
    // (which generators turn time round, and the relations of the offsets in time as those turns make them: a
    //  generator that turns time round changes the sign of what follows it in a relation. `rows` stay the colours'.)
    const rev = pad(a.rev || [], k).map((x) => (x ? 1 : 0)), pat = rev.join('');
    const trows = rev.some(Boolean) ? tcRows(base, set, rev) : rows;
    // (every way time can be turned round here, and whether any of them turns a given generator: a turning is an
    //  offset in halves by another name, so the same relations say it)
    if (turnMemo.rows !== rows) turnMemo = { rows, list: tcTurnings(base, set).list.map((r) => r.join('')), can: gens.map((_, i) => offsetsOpen(rows, k, 2, i).length > 1) };
    // (the count the card shows where none is chosen yet: the least that gives some generator an offset to take)
    const setNames = namesFor(m, base, grp, sets);
    return { sig, base, grp, sets, set, gens, names: setNames[set] || [], setNames, rows, trows, rev, pat, turnings: turnMemo.list, canTurn: turnMemo.can, a, k, off, ...o, n: a.n > 1 ? a.n : o.turn || COLOR_COUNTS[0], m: a.m > 1 ? a.m : o.part || TIME_PARTS[0] };
  }

  /** Put an assignment on (the fields given replace this surface's). */
  function put(patch) {
    const m = deps.getModel();
    if (!m || !view || view.off) return;
    const cur = view.a, k = view.k;
    const next = { ...cur, n: view.n, m: view.m, set: view.set || 0, ...patch, sig: view.sig };
    next.col = pad(next.col || [], patch.set !== undefined ? (view.sets[patch.set] || []).length : k);
    next.time = pad(next.time || [], next.col.length);
    next.rev = pad(next.rev || [], next.col.length).map((x) => (x ? 1 : 0));
    if (!next.rev.some(Boolean)) next.rev = [];
    if (next.generic) next.perms = Array.from({ length: next.col.length }, (_, i) => (Array.isArray(next.perms[i]) && next.perms[i].length === next.n ? next.perms[i] : permId(next.n)));
    else next.perms = [];
    tcSet(next);
    if (deps.onChange) deps.onChange();
    // (the fluid takes the assignment up at its next frame or two, and says then how many copies it runs on, or why
    // it cannot: the card looks again a moment later)
    for (const t of soon) clearTimeout(t);
    soon = [setTimeout(() => render(), 140), setTimeout(() => render(), 420)];
  }

  /** A generator's letters: the standard ones a, b, c; a smaller set's by their words in those. (What the card shows is its name: `shown`.) */
  const nameOf = (g, set) => (set ? wordText(g.word).replace(/ /g, '') : g.name);
  /** The name the card shows for generator `i` of the view `v`: gen-names.js's ({ label, icon, ends }). */
  const shown = (v, i) => (v.names && v.names[i]) || wordName(v.gens[i].what.type, 0, v.gens[i].what.order);

  /** `none(v)`: the value has nothing to set on this surface, and why, in a few words. Its chip is gray and chooses
   *  nothing, and a press on it is told why (so it is `aria-disabled`, which still hears a press, and not `disabled`,
   *  which a finger cannot reach). The one that is on stays a key. */
  function chipsHtml(act, gen, values, cur, text, title, disabled, swatch = null, none = null) {
    const has = values.includes(cur);   // (the Tab key stops at the chip that is on; where none is, at the first)
    return values.map((v, vi) => { const why = none && !disabled && v !== cur ? none(v) : ''; return `<button type="button" class="tc-chip" role="radio" aria-checked="${v === cur}" tabindex="${v === cur || (!has && !vi) ? 0 : -1}" data-act="${act}"${gen >= 0 ? ` data-gen="${gen}"` : ''} data-val="${v}"${disabled ? ' disabled' : ''}${why ? ' aria-disabled="true" data-none="1"' : ''}${why ? ` title="${esc(why)}"` : title ? ` title="${esc(title(v))}"` : ''}>${swatch ? `<i class="tc-sw" style="background:${swatch(v)}"></i>` : ''}${esc(text(v))}</button>`; }).join('');
  }

  /** A press that changed nothing, for the page's own record of them (skip-log-capture.js hears it), with the
   *  surface's signature as the page's other keys give it. */
  function tellNoop(control, reason) {
    if (typeof window === 'undefined' || typeof window.dispatchEvent !== 'function' || typeof CustomEvent !== 'function') return;
    let sig = '';
    try { const m = deps.getModel(); sig = m ? sigText(m) : ''; } catch { sig = ''; }
    window.dispatchEvent(new CustomEvent('orbiflow:ui-noop', { detail: { control, sig, reason } }));
  }

  /**
   * Compact horizontal strip of valid permutations for one generator: cycles written in colours instead of numbers
   * (his notes of Mon 14 Dec 2026, 15:11 & 20:56: "a compact selector which gives me a list of valid permutations ...
   * scroll through them horizontally ... use the cycle notation, but instead of numbers, use colors").
   */
  function permStripHtml(gen, curP, valid, n, name, dis) {
    const curKey = curP.join('.');
    const list = valid.length ? (valid.some((q) => q.join('.') === curKey) ? valid : [valid[0], curP, ...valid.slice(1)]) : [curP];
    const off = dis || list.length < 2;
    const has = list.some((q) => q.join('.') === curKey);
    const chips = list.map((q, qi) => {
      const valKey = q.join('.'), on = valKey === curKey, cycText = permCycles(q), cycs = permCycleGroups(q);
      const inner = cycs.length
        ? cycs.map((cyc) => `<span class="tc-pcyc"><span class="tc-ppar" aria-hidden="true">(</span>${cyc.map((c) => `<i class="tc-pdot" style="background:${inkCss(n, c)}"></i>`).join('')}<span class="tc-ppar" aria-hidden="true">)</span></span>`).join('')
        : '<span class="tc-pid" aria-hidden="true">e</span>';
      return `<button type="button" class="tc-chip tc-pchip" role="radio" aria-checked="${on}" tabindex="${on || (!has && !qi) ? 0 : -1}" data-act="perm" data-gen="${gen}" data-val="${valKey}"${off ? ' disabled' : ''} title="${esc(name + ': ' + cycText)}" aria-label="${esc(name + ': ' + cycText)}">${inner}</button>`;
    }).join('');
    return `<div class="tc-perm-strip" role="radiogroup" data-gen="${gen}" aria-label="The permutation of ${esc(name)}">${chips}</div>`;
  }

  /** Build the body HTML for one tab ('color' or 'time') so render() and sheet-height measurement stay identical. */
  function panelHtml(v, which, { dis, hasSet, hasTime, shownPerms, plainTime, plainColor }) {
    const a = v.a, n = v.n, m = v.m;
    const plainHere = which === 'time' ? plainTime : plainColor, waits = !!draft && which === 'color';
    const half = dis || !plainHere || waits ? null : plainHalf(which, { ...v, here: which === 'time' ? hasTime(m) : hasSet(n), generic: a.generic });
    const bare = !!half && half.bare;
    let h = '';
    if (!bare && which === 'time') {
      const list = dis || !v.parts.length ? TIME_PARTS : v.parts, parts = list.includes(m) ? list : list.concat([m]).sort((x, y) => x - y);
      const turned = v.rev.some(Boolean);
      h += `<div class="tc-row"><span class="tc-lab" id="tc-m-lab">Period ÷</span><span class="tc-chips" role="radiogroup" aria-labelledby="tc-m-lab">${chipsHtml('m', -1, parts, m, String, (x) => `Offsets in ${partWord(x)} of the period`, dis, null, (x) => (hasTime(x) ? '' : turned ? `No offsets in ${partWord(x)} of the period under this reversal` : `No offsets in ${partWord(x)} of the period on this surface`))}</span></div>`;
      // (every way time can be turned round, one chip each: the generators that run backwards, by their marks. A row
      //  that scrolls sideways, as a generator's permutations do; the arrow keys go along it and choose. Left out where
      //  the group has no such turn: there is then nothing to choose between.)
      if (v.turnings.length > 1) {
        const list2 = v.turnings.includes(v.pat) ? v.turnings : [v.turnings[0], v.pat, ...v.turnings.slice(1)];
        h += `<div class="tc-row tc-turns"><span class="tc-lab" id="tc-rev-lab">Reversal</span><span class="tc-turn-strip" role="radiogroup" aria-labelledby="tc-rev-lab" data-gen="rev">`
          + list2.map((p) => {
            const who = []; for (let i = 0; i < p.length; i++) if (p[i] === '1') who.push(i);
            const on = p === v.pat, text = who.length ? `Time runs backwards across ${who.map((i) => shown(v, i).label).join(', ')}` : 'No time reversal';
            const marks = who.map((i) => { const nm = shown(v, i); return nm.icon ? genIconHtml(nm.icon, 'tc-gdiag') : `<span class="tc-turnname">${esc(nm.label)}</span>`; }).join('');
            return `<button type="button" class="tc-chip tc-turnchip" role="radio" aria-checked="${on}" tabindex="${on ? 0 : -1}" data-act="turn" data-val="${p}"${dis ? ' disabled' : ''} title="${esc(text)}" aria-label="${esc(text)}">${timeDirSvg(who.length > 0)}${marks}</button>`;
          }).join('')
          + `</span></div>`;
      }
    } else if (!bare) {
      // (an odd count on mirrors can have a permutation, but never a nonzero offset)
      const reason = (x) => {
        if (v.empty.includes(x)) return `No coloring of this surface in ${x} colors`;
        return !a.generic && !hasSet(x) ? `No offsets in ${x} colors` : '';
      };
      h += `<div class="tc-row"><span class="tc-lab" id="tc-n-lab">Colors</span><span class="tc-chips" role="radiogroup" aria-labelledby="tc-n-lab">${chipsHtml('n', -1, COLOR_COUNTS, n, String, (x) => `${x} colors`, dis, null, reason)}</span></div>`;
    }
    if (v.sets.length > 1 && !bare) {
      h += `<div class="tc-row tc-sets"><span class="tc-lab" id="tc-sets-lab">Generators</span><span class="tc-chips" role="radiogroup" aria-labelledby="tc-sets-lab">`
        + v.sets.map((s, i) => {
          const text = setLabel(s);
          return `<button type="button" class="tc-chip tc-setchip" role="radio" aria-checked="${i === v.set}" tabindex="${i === v.set ? 0 : -1}" data-act="set" data-val="${i}"${dis ? ' disabled' : ''} aria-label="${esc(text)}" title="${esc(text + (i ? ' (minimal set)' : ' (standard set)'))}">${setDiagramHtml(s, v.setNames && v.setNames[i])}</button>`;
        }).join('')
        + `</span></div>`;
    }
    if (!bare) h += `<div class="tc-gens${which === 'time' ? ' tc-gens-time' : ''}" role="group" aria-label="The generators">`;
    if (!bare) v.gens.forEach((g, i) => {
      // (the generator's one chip, gen-chip.js: its mark and its name, as Play's list and Reload's show it; then what
      //  it is in a word or three, on every row, as before: a hand and the checks find a row by it)
      const nm = shown(v, i), name = nm.label, lab = genLabel(g.what);
      const head = `<span class="tc-name" title="${esc(name + ': ' + genLabel(g.what))}">${genChipHtml(nm)}</span><span class="tc-what">${esc(lab)}</span>`;
      const cls = `tc-gen${i === pinned ? ' pinned' : ''}`;
      if (which === 'time') {
        const openVals = !dis ? offsetsOpen(v.trows, v.k, m, i) : [0], cur = a.m === m ? (a.time[i] || 0) % m : 0;
        // (the way this generator's time runs: a switch. Gray, and it says why, where no map of the group turns it.
        //  It looks as a chip looks and is none, `tc-dir` alone: a chip of a generator's row is a value on offer,
        //  and the keys, the checks and the tools that count a row's chips go by that.)
        const back = !!v.rev[i], why = !dis && !back && !v.canTurn[i] ? `No time reversal for ${name} on this surface` : '';
        const dir = `<button type="button" class="tc-dir" role="switch" aria-checked="${back}" data-act="dir" data-gen="${i}"${dis ? ' disabled' : ''}${why ? ' aria-disabled="true" data-none="1"' : ''} title="${esc(why || `${name}: time runs ${back ? 'backwards' : 'forwards'}`)}" aria-label="${esc(`Time reversal of ${name}`)}">${timeDirSvg(back)}</button>`;
        const say = (x) => (back ? (x ? `${name}: backwards, ${fracText(x, m)} of a period later` : `${name}: backwards`) : (x ? `${name}: ${fracText(x, m)} of a period later` : `${name}: at the same time`));
        // (more than four offsets on offer stand on a line of their own, under the name and the switch: beside
        //  them they left what the generator is no room, and the word ran under the switch. Four do so where the
        //  card is narrow and its keys are a finger's, which is his iPad: page.css)
        h += `<div class="${cls} tc-gen-time${openVals.length > 4 ? ' tc-gen-many' : openVals.length === 4 ? ' tc-gen-four' : ''}" data-gen="${i}">${head}${dir}<span class="tc-chips" role="radiogroup" aria-label="The offset in time of ${esc(name)}">${chipsHtml('time', i, openVals, cur, (x) => fracText(x, m), say, dis || openVals.length < 2)}</span></div>`;
      } else if (!a.generic) {
        const openVals = !dis ? offsetsOpen(v.rows, v.k, n, i) : [0], cur = a.n === n ? (a.col[i] || 0) % n : 0;
        h += `<div class="${cls}" data-gen="${i}">${head}<span class="tc-chips" role="radiogroup" aria-label="The color offset of ${esc(name)}">${chipsHtml('col', i, openVals, cur, (x) => (x ? '+' + x : '0'), (x) => (x ? `${name}: every color ${x} on` : `${name}: every color stays`), dis || openVals.length < 2, (x) => inkCss(n, x))}</span></div>`;
      } else {
        const p = shownPerms && Array.isArray(shownPerms[i]) && shownPerms[i].length === n ? shownPerms[i] : permId(n);
        const valid = !dis ? tcValidPerms(v.base, v.set, n, i) : [permId(n)];
        h += `<div class="${cls} tc-gen-perm" data-gen="${i}">${head}${permStripHtml(i, p, valid, n, name, dis)}</div>`;
      }
    });
    if (!bare) h += `</div>`;
    if (which === 'color' && !bare) {
      const onlyPerms = !dis && a.generic && !v.turn;
      h += `<label class="tc-any"><input type="checkbox" id="tc-generic" data-act="generic"${a.generic ? ' checked' : ''}${dis || onlyPerms ? ' disabled' : ''}${onlyPerms ? ' title="No offsets here"' : ''}><span>Any permutation</span></label>`;
    }
    return { html: h, half, bare, plainHere, waits };
  }

  /**
   * On narrow screens (<= 700 px) where the card is a bottom sheet, match its height to the taller of Color and Time
   * so switching between the two tabs leaves the tabs completely still vertically (his note of Mon 14 Dec 2026, 20:36).
   */
  function lockSheetHeight(v, ctx) {
    if (!open || typeof window === 'undefined' || window.innerWidth > 700 || !v) {
      pop.style.minHeight = '';
      sheetKey = '';
      sheetSurfKey = '';
      return;
    }
    const noTime = still();
    const surfKey = `${v.sig}|${v.set || 0}|${noTime ? 1 : 0}|${window.innerWidth}x${window.innerHeight}`;
    const key = `${surfKey}|${v.a.generic ? 1 : 0}|${v.n}|${v.m}|${v.pat}|${!!v.off}|${!!v.wait}`;
    if (key === sheetKey && pop.style.minHeight) return;
    const prev = surfKey === sheetSurfKey ? parseFloat(pop.style.minHeight) || 0 : 0;
    pop.style.minHeight = '';
    let tall = pop.getBoundingClientRect().height;
    if (!noTime && ctx) {
      const other = tab === 'color' ? 'time' : 'color';
      const panel = pop.querySelector('#tc-panel');
      if (panel) {
        const probe = document.createElement('div');
        probe.style.cssText = 'position:absolute;left:0;right:0;visibility:hidden;pointer-events:none;';
        probe.innerHTML = panelHtml(v, other, ctx).html;
        panel.style.position = 'relative';
        panel.append(probe);
        const delta = probe.getBoundingClientRect().height - panel.getBoundingClientRect().height;
        probe.remove();
        panel.style.position = '';
        if (delta > 0) tall += delta;
      }
    }
    const maxH = parseFloat(getComputedStyle(pop).maxHeight);
    if (Number.isFinite(maxH) && maxH > 0) tall = Math.min(tall, maxH);
    if (prev > tall) tall = prev;
    sheetSurfKey = surfKey;
    sheetKey = key;
    pop.style.minHeight = tall > 0 ? `${Math.ceil(tall)}px` : '';
  }

  let lastPanelCtx = null;

  function render(force = false) {
    if (!open) return;
    // (the card is written anew whole: not under a finger that is down in it, which would lose its press, nor under a
    // permutation that is being typed. What a press or a key asks for is written at once; a look that only follows
    // the fluid waits)
    if (!force && pressing) { owed = true; return; }
    owed = false;
    const noTime = still();
    if (noTime) tab = 'color';
    view = look();
    const v = view, a = v.a, info = tcInfo(), n = v.n, m = v.m;
    const shownPerms = draft && draft.sig === v.sig && draft.set === (v.set || 0) && draft.n === n ? draft.perms : (a.generic ? a.perms : null);
    if (draft && shownPerms !== draft.perms) draft = null;
    const key = JSON.stringify([v.sig, tab, noTime, a, n, m, draft, v.off, !!v.wait, v.set, v.sets.map((s) => s.map((g) => g.what.type + (g.what.order || '') + wordText(g.word)).join(',')), info.sig === v.sig ? [info.problem, info.index] : 0, pinned, whyNot]);
    if (!force && key === lastKey) return;
    lastKey = key;
    const act = document.activeElement, keep = act && pop.contains(act) ? { act: act.dataset.act, gen: act.dataset.gen, val: act.dataset.val, id: act.id } : null;
    const stripScroll = new Map();
    for (const s of pop.querySelectorAll('.tc-perm-strip[data-gen], .tc-turn-strip[data-gen]')) stripScroll.set(s.dataset.gen, s.scrollLeft);
    const dis = !!v.off || !!v.wait;
    // (a count that gives no generator an offset to take has nothing to set, and its chip is gray: his note of Fri 11
    //  Dec 2026, 11:36, "if a period has no possible settings, gray it out". Found once for a surface and a set of
    //  generators, and kept: the relations do not change under the sliders.)
    const setKey = v.sig + '|' + (v.set || 0);
    if (openMemo.key !== setKey) { openMemo.key = setKey; openMemo.at = new Map(); }
    const hasSet = (cnt) => { if (dis || !v.k) return true; if (!openMemo.at.has(cnt)) openMemo.at.set(cnt, countOpen(v.rows, v.k, cnt)); return openMemo.at.get(cnt); };
    // (the same of the offsets in time, which go by the relations as the turnings that are on make them.
    //  With none on they are the colours' relations and are kept as those are; under a reversal they are kept by the
    //  twisted relations themselves, which a slider that moves a mirror to another place changes.)
    const hasTime = (cnt) => {
      if (dis || !v.k) return true;
      if (!v.rev.some(Boolean)) { const at = 't|' + cnt; if (!openMemo.at.has(at)) openMemo.at.set(at, countOpen(v.trows, v.k, cnt)); return openMemo.at.get(at); }
      let kept = timeMemo.get(v.trows);
      if (!kept) timeMemo.set(v.trows, kept = new Map());
      if (!kept.has(cnt)) kept.set(cnt, countOpen(v.trows, v.k, cnt));
      return kept.get(cnt);
    };
    const plainTime = !a.time.some((x) => x % a.m) && !v.rev.some(Boolean), plainColor = a.generic ? !(a.perms || []).some((q) => Array.isArray(q) && q.some((x, c) => x !== c)) : !a.col.some((x) => x % a.n);
    const pCtx = { dis, hasSet, hasTime, shownPerms, plainTime, plainColor };
    lastPanelCtx = pCtx;
    const curPanel = panelHtml(v, tab, pCtx);
    const { half, bare, plainHere, waits } = curPanel;
    let h = '';
    // (Color first, Time second: his note of Mon 14 Dec 2026, 14:25, "maybe the color should be the first choice, and time the second")
    h += `<div class="tc-head"><span class="tc-grip" aria-hidden="true" title="Drag to move the card"></span><div class="tc-tabs${noTime ? ' one' : ''}" role="tablist" aria-label="${noTime ? 'Color' : 'Color or time'}">`
      + `<button type="button" class="tc-tab" role="tab" id="tc-tab-color" data-act="tab" data-tab="color" aria-selected="${tab === 'color'}" aria-controls="tc-panel" tabindex="${tab === 'color' ? 0 : -1}">Color${plainColor ? '' : '<i class="tc-on" aria-hidden="true"></i>'}</button>`
      + (noTime ? '' : `<button type="button" class="tc-tab" role="tab" id="tc-tab-time" data-act="tab" data-tab="time" aria-selected="${tab === 'time'}" aria-controls="tc-panel" tabindex="${tab === 'time' ? 0 : -1}">Time${plainTime ? '' : '<i class="tc-on" aria-hidden="true"></i>'}</button>`) + `</div>`
      + `<button class="btn-icon tc-shut" type="button" id="tc-close" data-act="close" aria-label="Close"><svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M3.5 3.5l9 9M12.5 3.5l-9 9"/></svg></button></div>`;
    h += `<div class="tc-panel" id="tc-panel" role="tabpanel" aria-labelledby="tc-tab-${tab}">${curPanel.html}</div>`;
    // what the card has to say: why nothing can be set; a gray count's reason; a draft/limit problem.
    // (No "Index N: ..." footer line: his note of Mon 14 Dec 2026, 21:11, "get rid of the group row and the text below that says index something".)
    let note = '', tone = '';
    if (v.wait) note = 'One moment: the Jets are getting ready.';
    else if (v.off) { note = v.off; tone = 'warn'; }
    else if (bare) note = half.note;
    else if (whyNot) note = whyNot + '.';   // (a gray count was pressed: why it is gray, for a moment)
    else if (draft && tab === 'color') { note = 'Not on the picture yet: ' + draft.bad + '.'; tone = 'warn'; }
    else if (info.sig === v.sig && info.problem && !tcIsPlain(a)) { note = info.problem; tone = 'warn'; }
    else if (half) note = half.note;
    h += `<div class="tc-foot"><p class="tc-note${tone ? ' ' + tone : ''}" id="tc-note" role="status">${esc(note)}</p>`
      + (bare ? '' : `<button type="button" class="tc-key" data-act="none"${plainHere && !waits && !(tab === 'color' && a.generic && v.turn) ? ' disabled' : ''} title="${tab === 'time' ? 'No offsets in time, no reversal' : 'No coloring'}">Clear</button>`) + `</div>`;
    pop.innerHTML = h;
    for (const s of pop.querySelectorAll('.tc-perm-strip[data-gen], .tc-turn-strip[data-gen]')) {
      const saved = stripScroll.get(s.dataset.gen);
      if (saved) s.scrollLeft = saved;
    }
    // (the turning that is on is in sight in its row: when the row is first written, and when another is chosen.
    //  The row alone is moved, never the card; where he scrolled the row himself it stays.)
    {
      const strip = pop.querySelector('.tc-turn-strip'), tkey = v.sig + '|' + (v.set || 0) + '|' + v.pat;
      if (strip && (tkey !== turnShown || !stripScroll.has('rev'))) {
        const on = strip.querySelector('[aria-checked="true"]');
        if (on) {
          const x0 = on.offsetLeft - strip.offsetLeft, x1 = x0 + on.offsetWidth;
          if (x0 < strip.scrollLeft) strip.scrollLeft = Math.max(0, x0 - 6);
          else if (x1 > strip.scrollLeft + strip.clientWidth) strip.scrollLeft = x1 - strip.clientWidth + 6;
        }
      }
      turnShown = strip ? tkey : '';
    }
    if (mendedGens.length) {
      const moved = mendedGens.slice();
      mendedGens = [];
      for (const gi of moved) {
        const picked = pop.querySelector(`.tc-perm-strip[data-gen="${gi}"] .tc-pchip[aria-checked="true"]`);
        if (picked && typeof picked.scrollIntoView === 'function') { try { picked.scrollIntoView({ inline: 'nearest', block: 'nearest' }); } catch { /* ignore */ } }
      }
    }
    lockSheetHeight(v, pCtx);
    if (keep) {
      let el = null;
      if (keep.id) el = pop.querySelector('#' + keep.id);
      else if (keep.act) el = pop.querySelector(`[data-act="${keep.act}"]${keep.gen !== undefined ? `[data-gen="${keep.gen}"]` : ''}[aria-checked="true"]`) || pop.querySelector(`[data-act="${keep.act}"]${keep.gen !== undefined ? `[data-gen="${keep.gen}"]` : ''}`);
      // (a key that was just pressed may now be off: the keyboard stays in the card, at the tab)
      if (!el || el.disabled) el = pop.querySelector('#tc-tab-' + tab);
      if (el) { try { el.focus({ preventScroll: true }); } catch { /* an older browser */ } }
    }
    showGen();
  }

  /** The generator under the pointer (or the one a tap pinned) is drawn over the picture. */
  function showGen() {
    const i = hover >= 0 ? hover : pinned, g = view && view.gens[i];
    if (!deps.overlay) return;
    if (open && g && view.base) deps.overlay.show(g.M); else deps.overlay.hide();
  }

  // ---- what the hand does

  /** The offsets that are on, counted in parts of `mod` where they were in parts of `was` (as they are, if they do not go over or do not fit). */
  const carried = (v, list, was, mod) => {
    const d = pad(list, v.k).map((x) => x % Math.max(1, was));
    const moved = d.every((x) => (x * mod) % was === 0) ? d.map((x) => (x * mod) / was) : d.map((x) => x % mod);
    return offsetsFit(v.rows, moved, mod) ? moved : new Array(v.k).fill(0);
  };
  function setCount(which, val) {
    const v = view, a = v.a;
    const time = which === 'm' && retimeOffsets(pad(a.time, v.k), a.m, val);
    if (which === 'm' && (!time || !offsetsFit(v.trows, time, val))) {
      sayFor(`No solution with these delays in ${val} parts. Clear Time first to start over`);
      return;
    }
    draft = null; mendedGens = [];
    if (which === 'n' && val !== v.n) keptPerms = null;
    if (which === 'n') put({ n: val, col: a.generic ? new Array(v.k).fill(0) : carried(v, a.col, a.n, val), generic: a.generic, perms: [] });
    else put({ m: val, time });
  }
  function setOffset(which, gen, val) {
    const v = view, a = v.a, mod = which === 'col' ? v.n : v.m, was = which === 'col' ? a.n : a.m;
    const cur = was === mod ? pad(which === 'col' ? a.col : a.time, v.k) : new Array(v.k).fill(0);
    const next = offsetsWith(which === 'col' ? v.rows : v.trows, cur, mod, gen, val);
    if (!next) { sayFor('No solution found for this offset'); return; }
    // Filling in linked rows on an empty card is visible in the chips.
    // Call out edits that replace an existing delay elsewhere.
    if (which === 'time' && cur.some((x, j) => x && j !== gen && x !== next[j])) {
      const changed = next.flatMap((x, j) => j !== gen && x !== cur[j] ? [j] : []);
      sayFor(changed.length === 1 ? 'One other delay changed to fit the symmetry' : `${changed.length} other delays changed to fit the symmetry`);
    }
    if (which === 'col' && val !== cur[gen]) keptPerms = null;
    put(which === 'col' ? { n: mod, col: next } : { m: mod, time: next });
  }
  /** One half of the assignment put down: the offsets in time, or the colouring. */
  function clearHalf(which) {
    const v = view;
    draft = null; mendedGens = []; keptPerms = null;
    if (!v || v.off) { tcClear(); if (deps.onChange) deps.onChange(); return; }
    if (which === 'time') put({ time: new Array(v.k).fill(0), rev: [] });
    // (the box of "Any permutation" is put down with the colouring: his note of Wed 16 Dec 2026, 14:23. It stays where
    //  the surface takes no offset at all, 532: permutations are then all there is, and the box cannot be unticked)
    else if (v.a.generic && v.turn) put({ n: countOpen(v.rows, v.k, v.n) ? v.n : v.turn, col: new Array(v.k).fill(0), generic: false, perms: [] });
    else put({ col: new Array(v.k).fill(0), generic: v.a.generic, perms: [] });
  }
  /** Change generators only when the current assignment can be expressed in them. */
  function setSet(s) {
    const v = view, a = v.a;
    if (s === v.set || !v.sets[s]) return;
    draft = null; mendedGens = []; hover = -1; pinned = -1;
    const kNew = v.sets[s].length, zero = { set: s, col: new Array(kNew).fill(0), time: new Array(kNew).fill(0), rev: [], perms: [] };
    if (tcIsPlain(a)) { put(zero); return; }
    const ck = tcCheck(v.base, v.set, tcImages(a, v.k), a.m);
    if (!ck.ok) { sayFor('No solution found. Fix the offsets before changing generators'); return; }
    const vals = s === 0 ? ck.std : v.sets[s].map((g) => valueOfWord(g.word, ck.std, a.m));
    put({ set: s, time: vals.map((x) => x.t), rev: vals.map((x) => (x.r ? 1 : 0)), col: vals.map((x) => x.p[0]), perms: a.generic ? vals.map((x) => x.p.slice()) : [] });
  }
  /** Some generators by name, for the card's line: "a", "a and b", "a, b and c". */
  const namesOfGens = (v, ids) => { const who = ids.map((i) => shown(v, i).label); return who.length > 1 ? who.slice(0, -1).join(', ') + ' and ' + who[who.length - 1] : who[0]; };
  /**
   * The turnings `rev` are put on (one 0 or 1 for each generator; a map of the group into a group of two). The
   * offsets in time stay where they still fit the relations as the new turnings make them; where they do not, as
   * few of them move as can be, and the card's line says how many. `by`: the generator whose switch was pressed
   * (−1: the row of all the turnings); another generator that had to turn with it is named.
   */
  function putTurns(rev, by = -1) {
    const v = view, a = v.a, k = v.k, m = v.m;
    const cur = a.m === m ? pad(a.time, k).map((x) => ((x % m) + m) % m) : new Array(k).fill(0);
    const any = rev.some(Boolean), rows = any ? tcRows(v.base, v.set, rev) : v.rows;
    const time = offsetsNear(rows, cur, m) || new Array(k).fill(0);
    const said = [], with1 = by >= 0 ? rev.flatMap((x, j) => (j !== by && x !== v.rev[j] ? [j] : [])) : [];
    if (with1.length) said.push(`${namesOfGens(v, with1)} ${with1.length > 1 ? 'follow' : 'follows'}, to fit the group`);
    const moved = time.filter((x, j) => x !== cur[j]).length;
    if (moved) said.push(moved === 1 ? 'One delay changed to fit the symmetry' : `${moved} delays changed to fit the symmetry`);
    if (said.length) sayFor(said.join('. '));
    put({ m, time, rev: any ? rev.slice() : [] });
  }
  /** A generator's switch: its time runs the other way. Those the relations tie to it follow, as few as can be. */
  function setTurn(gen) {
    const v = view, next = offsetsWith(v.rows, v.rev, 2, gen, v.rev[gen] ? 0 : 1);
    if (!next) { sayFor(`No time reversal for ${shown(v, gen).label} on this surface`); return; }
    putTurns(next, gen);
  }
  /** One of the row of turnings is chosen: all the generators at once. */
  function setTurns(pat) {
    const v = view, rev = String(pat).split('').map((c) => (c === '1' ? 1 : 0));
    if (rev.length !== v.k || !offsetsFit(v.rows, rev, 2)) { sayFor('This reversal does not fit the group'); return; }
    putTurns(rev, -1);
  }
  function setGeneric(on) {
    const v = view, a = v.a;
    draft = null; mendedGens = [];
    const n = v.n, col = a.n === n ? pad(a.col, v.k) : new Array(v.k).fill(0);
    if (on) {
      const saved = keptPerms;
      keptPerms = null;
      if (saved && saved.sig === v.sig && saved.set === v.set && saved.offsetN === n) put({ n: saved.n, generic: true, perms: saved.perms });
      else put({ n, generic: true, perms: col.map((d) => permShift(n, d)) });
    } else {
      if (!v.turn) return;
      // (switch to a usable count, keeping the original count and permutations for a switch straight back)
      const offsetN = countOpen(v.rows, v.k, n) ? n : v.turn;
      const perms = (a.perms || []).filter((p) => Array.isArray(p) && p.length === n), shift = perms.length === v.k && perms.every((p) => p.every((x, c) => x === (c + p[0]) % n));
      if ((!shift || offsetN !== n) && perms.length === v.k) keptPerms = { sig: v.sig, set: v.set, n, offsetN, perms: perms.map((p) => p.slice()) };
      put({ n: offsetN, generic: false, col: shift && offsetN === n ? perms.map((p) => p[0]) : new Array(v.k).fill(0), perms: [] });
    }
  }
  /** The card's line says this for a moment (as it says why a gray count is gray). */
  const sayFor = (text) => {
    whyNot = text;
    clearTimeout(whyTimer);
    whyTimer = setTimeout(() => {
      whyNot = '';
      render();
      // (a field of cycles has the keyboard, and the card is not written anew under it: the line alone is put out)
      if (owed) { const el = pop.querySelector('#tc-note'); if (el) { el.textContent = ''; el.className = 'tc-note'; } }
    }, WHY_MS);
  };
  /**
   * A generator's permutation is changed: on the picture at once if the set fits the group. If it does not, the
   * other generators follow by the least change that makes it fit, as an offset of a cyclic coloring moves the
   * others with it; and where no permutations of the others would fit, the change is not made, and the card says
   * so. (His note of Fri 11 Dec 2026, 21:55: "I selected, an impossible coloring. the controls should
   * automatically disallow that ... or it should modify the other permutation to match ... do the simplest
   * modification of the other permutation".) Only where the others have more permutations than can be tried is
   * the set kept in the card as before, not yet on the picture.
   */
  function setPerm(gen, p) {
    const v = view, a = v.a, n = v.n;
    const basePerms = draft ? draft.perms : Array.from({ length: v.k }, (_, i) => (Array.isArray(a.perms[i]) && a.perms[i].length === n ? a.perms[i] : permId(n)));
    const perms = basePerms.map((q, i) => (i === gen ? p.slice() : q.slice()));
    const next = { ...a, n, m: v.m, generic: true, perms, col: new Array(v.k).fill(0), time: a.m === v.m ? pad(a.time, v.k) : new Array(v.k).fill(0) };
    const ck = tcCheck(v.base, v.set, tcImages(next, v.k), next.m);
    if (ck.ok) { draft = null; put({ n, generic: true, perms }); return; }
    const fix = tcMend(v.base, v.set, tcImages(next, v.k), next.m, gen), name = (i) => shown(v, i).label;
    if (fix.ok) {
      draft = null;
      mendedGens = fix.changed.slice();
      const who = fix.changed.map(name);
      sayFor(`${who.length > 1 ? who.slice(0, -1).join(', ') + ' and ' + who[who.length - 1] + ' follow' : who[0] + ' follows'}, to fit the group`);
      put({ n, generic: true, perms: fix.perms });
    } else if (fix.sure) {
      const no = `No coloring of this surface has ${name(gen)} = ${permCycles(p)}`, again = whyNot === no;
      sayFor(no);
      if (!again) tellNoop('tc-perm', 'impossible');
    } else { draft = { sig: v.sig, set: v.set || 0, n, perms, bad: ck.bad }; render(true); }
  }
  const permOf = (gen) => {
    const a = view.a, n = view.n, src = draft ? draft.perms : (a.perms || []);
    return Array.isArray(src[gen]) && src[gen].length === n ? src[gen].slice() : permId(n);
  };

  // Only measure an actual switch in a visible card. It replaces the
  // buttons, so compare each one with its own replacement. Ignore the
  // deliberate reset of the card's scroll position.
  function tabPositions() {
    if (!deps.onTabSwitch || !open || moving || pop.hidden || document.hidden) return null;
    const tops = [];
    for (const which of ['color', 'time']) {
      const rect = pop.querySelector('#tc-tab-' + which)?.getBoundingClientRect?.();
      if (!rect || !rect.width || !rect.height || !Number.isFinite(rect.top)) return null;
      tops.push(rect.top + pop.scrollTop);
    }
    return tops;
  }

  pop.addEventListener('click', (ev) => {
    const t = ev.target instanceof Element ? ev.target.closest('[data-act]') : null;
    // (a gray count: there is nothing to set there. The press is not dead: the card's line says why for a moment,
    // as the gray scissors do, and the press goes into the record of those that changed nothing)
    if (t && !t.disabled && t.dataset.none === '1' && t.getAttribute('aria-disabled') === 'true') {
      whyNot = t.getAttribute('title') || '';
      clearTimeout(whyTimer);
      whyTimer = setTimeout(() => { whyNot = ''; render(); }, WHY_MS);
      tellNoop('tc-' + t.dataset.act, 'none');
      render(true);
      return;
    }
    whyNot = '';
    if (!t || t.disabled) {
      // (a press on the name toggles the pin, temporary for a finger or Pencil)
      const row = ev.target instanceof Element ? ev.target.closest('.tc-gen') : null;
      if (row && !ev.target.closest('.tc-chips, .tc-perm-strip, .tc-dir, input')) {
        const i = Number(row.dataset.gen);
        pinned = pinned === i ? -1 : i;
        clearTimeout(pinTimer);
        if (pinned >= 0 && finger(lastInput)) pinTimer = setTimeout(() => { pinned = -1; render(true); }, LINE_MS);
        render(true);
      }
      return;
    }
    const actName = t.dataset.act, val = Number(t.dataset.val), gen = Number(t.dataset.gen);
    if (actName === 'close') { close(true); return; }
    if (actName === 'tab') {
      const from = tab, to = t.dataset.tab === 'color' ? 'color' : 'time';
      const before = from !== to && tabPositions();
      tab = to;
      pop.scrollTop = 0;
      render(true);
      const el = pop.querySelector('#tc-tab-' + tab);
      if (el) el.focus({ preventScroll: true });
      const after = before && tab === to && tabPositions();
      if (after) {
        const [a, b] = after.map((y, i) => y - before[i]);
        deps.onTabSwitch({ from, to, offsetPx: Math.abs(a) >= Math.abs(b) ? a : b });
      }
      return;
    }
    if (actName === 'set') setSet(val);
    else if (actName === 'dir') setTurn(gen);
    else if (actName === 'turn') setTurns(t.dataset.val);
    else if (actName === 'n' || actName === 'm') setCount(actName, val);
    else if (actName === 'col' || actName === 'time') setOffset(actName, gen, val);
    else if (actName === 'perm') {
      const p = String(t.dataset.val || '').split('.').map(Number);
      if (view && p.length === view.n && p.every((x) => Number.isInteger(x) && x >= 0 && x < view.n)) setPerm(gen, p);
    }
    else if (actName === 'none') clearHalf(tab);
    // (a press on the box of "Any permutation" is its own: the box is ticked after this, and the card must not be written anew under it)
    else return;
    render(true);
  });
  pop.addEventListener('change', (ev) => {
    const t = ev.target;
    if (!(t instanceof Element)) return;
    if (t.dataset.act === 'generic') { setGeneric(!!t.checked); render(true); }
  });
  pop.addEventListener('keydown', (ev) => {
    const t = ev.target;
    if (!(t instanceof Element)) return;
    if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); close(true); return; }
    // (a row of chips is one stop of the Tab key: the arrows go along it and choose. Not a generator's switch for
    //  time's way, which stands alone in its row and is pressed.)
    if (t.classList.contains('tc-chip') || t.classList.contains('tc-tab')) {
      const d = ev.key === 'ArrowRight' || ev.key === 'ArrowDown' ? 1 : ev.key === 'ArrowLeft' || ev.key === 'ArrowUp' ? -1 : 0;
      if (!d) return;
      const group = t.parentElement, items = [...group.children].filter((b) => !b.disabled && b.getAttribute('aria-disabled') !== 'true'), i = items.indexOf(t);
      if (i < 0 || items.length < 2) return;
      ev.preventDefault();
      const to = items[(i + d + items.length) % items.length];
      to.click();
      const again = t.classList.contains('tc-tab') ? pop.querySelector('#' + to.id) : pop.querySelector(`[data-act="${to.dataset.act}"]${to.dataset.gen !== undefined ? `[data-gen="${to.dataset.gen}"]` : ''}[data-val="${to.dataset.val}"]`);
      if (again) {
        again.focus({ preventScroll: true });
        if ((again.classList.contains('tc-pchip') || again.classList.contains('tc-turnchip')) && typeof again.scrollIntoView === 'function') { try { again.scrollIntoView({ inline: 'nearest', block: 'nearest' }); } catch { /* ignore */ } }
      }
      return;
    }
  });
  // (a pointer down in the card: the card is not written anew until it is let go, and then at once if a look waited)
  pop.addEventListener('pointerdown', () => { pressing = true; }, true);
  const letGo = () => { if (!pressing) return; pressing = false; if (owed) setTimeout(() => render(), 0); };
  if (typeof window !== 'undefined') { window.addEventListener('pointerup', letGo, true); window.addEventListener('pointercancel', letGo, true); }
  // (until a hand moves it the card stands under the bar of keys, and over none of them: it stood 84 px from the top
  //  whatever was there, which was that bar wherever the bar is at the top. A narrow screen has it as a sheet at its
  //  foot, by its styles.)
  let handed = false;
  const stand = () => {
    if (!open || handed) return;
    for (const k of ['left', 'top', 'right', 'maxHeight']) pop.style[k] = '';
    if (window.innerWidth <= 700) { lockSheetHeight(view, lastPanelCtx); return; }
    pop.style.minHeight = ''; sheetKey = ''; sheetSurfKey = '';
    const p = placeUnderBar(pop);
    pop.style.left = Math.round(p.left) + 'px'; pop.style.top = Math.round(p.top) + 'px'; pop.style.right = 'auto';
    pop.style.maxHeight = Math.max(120, Math.floor(p.room)) + 'px';
  };
  const stopBar = watchBar(pop.ownerDocument, stand);
  // (the card is moved by its grip, on a screen wide enough for it to stand beside the picture: it stays where it is put)
  const place = (x, y) => {
    handed = true;
    const b = pop.getBoundingClientRect(), W = window.innerWidth, H = window.innerHeight;
    pop.style.left = Math.round(Math.max(4, Math.min(W - b.width - 4, x))) + 'px';
    pop.style.top = Math.round(Math.max(4, Math.min(H - Math.min(b.height, 80) - 4, y))) + 'px';
    pop.style.right = 'auto';
  };
  pop.addEventListener('pointerdown', (ev) => {
    const grip = ev.target instanceof Element ? ev.target.closest('.tc-grip') : null;
    if (!grip) return;
    const b = pop.getBoundingClientRect();
    moving = { dx: ev.clientX - b.left, dy: ev.clientY - b.top };
    try { pop.setPointerCapture(ev.pointerId); } catch { /* no capture: the move is read while over the card */ }
    pop.classList.add('moving');
    ev.preventDefault();
  });
  pop.addEventListener('pointermove', (ev) => {
    if (moving) place(ev.clientX - moving.dx, ev.clientY - moving.dy);
  });
  const dragEnd = () => {
    if (!moving) return;
    moving = null;
    pop.classList.remove('moving');
  };
  pop.addEventListener('pointerup', dragEnd);
  pop.addEventListener('pointercancel', dragEnd);
  // the pointer on a generator's row, or the keyboard in it: what the generator does is drawn over the picture
  const rowOf = (el) => { const r = el instanceof Element ? el.closest('.tc-gen') : null; return r ? Number(r.dataset.gen) : -1; };
  // His note of Sat 12 Dec, 18:15: a Pencil can hover like a mouse. In contact it still taps like a
  // finger (Fri 11 Dec, 20:49). A tap also sends pointerover, and replacing the rows can send a new
  // mouse pointerover at the Pencil's last position. Only movement with the tip up starts pen hover.
  let lineTimer = 0, pinTimer = 0, hoverBy = '', lastInput = 'mouse';
  const finger = (t) => t === 'touch' || t === 'pen';
  const preview = (i, by) => {
    hoverBy = by;
    if (i !== hover) { hover = i; showGen(); }
  };
  const leave = (ev) => {
    if (hover >= 0 && (hoverBy === 'pen' || hoverBy === 'mouse') && (!ev.pointerType || ev.pointerType === hoverBy)) preview(-1, '');
  };
  const sawDown = (ev) => {
    lastInput = ev.pointerType;
    if (finger(lastInput)) preview(-1, '');
  };
  const sawKey = () => { lastInput = 'key'; };
  // Listen above the card: a click replaces the element under the pointer, which can lose its
  // pointerleave. Read the row on the move itself, including the first mouse move after a tap.
  const sawMove = (ev) => {
    if (!open || ev.buttons || (ev.pointerType !== 'mouse' && ev.pointerType !== 'pen')) return;
    if (pop.contains(ev.target)) preview(rowOf(ev.target), ev.pointerType);
    else leave(ev);
  };
  // Scrolling can put another row under a stationary mouse. Ignore the mouse events browsers
  // generate after a tap or pen movement until a mouse has actually moved here again.
  pop.addEventListener('pointerover', (ev) => {
    if (hoverBy === 'mouse' && ev.pointerType === 'mouse' && !ev.buttons) preview(rowOf(ev.target), 'mouse');
  });
  pop.addEventListener('pointerleave', leave);
  pop.addEventListener('pointercancel', leave);
  if (typeof window !== 'undefined') {
    window.addEventListener('pointerdown', sawDown, true); window.addEventListener('pointermove', sawMove, true);
    window.addEventListener('blur', leave); window.addEventListener('keydown', sawKey, true);
  }
  // A tap on a value need not focus it. Expire only that preview, never a later hover or key focus.
  pop.addEventListener('click', (ev) => {
    if (!open || !finger(lastInput)) return;
    const i = rowOf(ev.target);
    if (i < 0 || !ev.target.closest('.tc-chips, .tc-perm-strip, .tc-dir, input')) return;
    preview(i, 'tap');
    clearTimeout(lineTimer);
    lineTimer = setTimeout(() => { if (hoverBy === 'tap') preview(-1, ''); }, LINE_MS);
  });
  pop.addEventListener('focusin', (ev) => {
    const i = rowOf(ev.target);
    if (i >= 0 && lastInput === 'key') preview(i, 'key');
  });
  pop.addEventListener('focusout', (ev) => {
    if (hoverBy === 'key' && rowOf(ev.relatedTarget) < 0) preview(-1, '');
  });

  // (the same assignment said in the generators of a reshaped surface: the card waits for the fluid's piece to be
  // that surface's, and the watch below shows it then)
  const stopListen = tcListen((a, how) => { if (open && !(how && how.rewrite)) render(); });

  function openPop(which) {
    const prevTab = tab;
    if (which === 'time' || which === 'color') tab = which;
    if (still()) tab = 'color';
    if (open) { if (tab !== prevTab) pop.scrollTop = 0; render(true); return; }
    // (the other cards go first: what is up when the card is placed is what stays up beside it)
    if (deps.onBeforeOpen) deps.onBeforeOpen();
    open = true; pop.hidden = false; pop.scrollTop = 0;
    lastKey = ''; sheetKey = ''; sheetSurfKey = '';
    render(true);
    // (a card that was moved stays inside the window, whatever the window has become since)
    if (handed) { const b = pop.getBoundingClientRect(); place(b.left, b.top); } else stand();
    if (deps.key) deps.key.setAttribute('aria-expanded', 'true');
    // (the fluid's piece of surface may be a frame or two behind the page: the card looks again a few times a second,
    // and so it also follows a surface that a slider reshapes, and what the fluid's builder says of an assignment)
    // (while a slider reshapes the surface the card waits: it looks again when the piece has stayed the same for one turn)
    let watched = deps.getBase ? deps.getBase() : null;
    watch = setInterval(() => {
      const b = deps.getBase ? deps.getBase() : null;
      if (b !== watched) { watched = b; return; }
      render();
    }, 300);
    if (typeof document !== 'undefined') document.addEventListener('pointerdown', outside, true);
    if (deps.onOpen) deps.onOpen();
    const first = pop.querySelector('#tc-tab-' + tab);
    if (first) { try { first.focus({ preventScroll: true }); } catch { /* an older browser */ } }
  }
  // (a press outside the card shuts it, as it shuts the list of prints and Play's card: his note of Fri 11 Dec 2026,
  //  21:57, "tapping or clicking outside of the dialog should dismiss it. I ... shouldn't have to click the X sign".
  //  Not a press on the key that opens it, which shuts it itself.)
  const outside = (ev) => { if (open && ev.target instanceof Node && outsideOf(ev.target, pop, deps.key)) close(false); };
  function close(back = false) {
    if (!open) return;
    open = false; pop.hidden = true;
    pop.style.minHeight = ''; sheetKey = ''; sheetSurfKey = ''; lastPanelCtx = null;
    if (typeof document !== 'undefined') document.removeEventListener('pointerdown', outside, true);
    clearTimeout(lineTimer); clearTimeout(pinTimer);
    hoverBy = ''; hover = -1; pinned = -1; moving = null; mendedGens = []; pressing = false; owed = false;
    whyNot = ''; clearTimeout(whyTimer);
    for (const t of soon) clearTimeout(t);
    soon = [];
    clearInterval(watch); watch = 0;
    if (deps.overlay) deps.overlay.hide();
    if (deps.key) deps.key.setAttribute('aria-expanded', 'false');
    if (back && deps.back) { try { deps.back.focus({ preventScroll: true }); } catch { /* an older browser */ } }
    if (deps.onClose) deps.onClose();
  }

  return {
    open: openPop, close, toggle: (which) => (open ? close(true) : openPop(which)), isOpen: () => open, sync: (force = false) => render(!!force),
    dispose: () => {
      stopBar();
      if (typeof window !== 'undefined') { window.removeEventListener('pointerdown', sawDown, true); window.removeEventListener('pointermove', sawMove, true); window.removeEventListener('blur', leave); window.removeEventListener('keydown', sawKey, true); }
      stopListen(); close(false); if (typeof window !== 'undefined') { window.removeEventListener('pointerup', letGo, true); window.removeEventListener('pointercancel', letGo, true); } },
    /** For the checks: what the card shows. */
    state: () => {
      if (!open || !view) return { open: false };
      const a = view.a;
      return {
        open: true, tab, sig: view.sig, set: view.set || 0, sets: view.sets.map(setLabel), off: view.off || '', n: view.n, m: view.m, generic: !!a.generic,
        // (time's way: the turnings that are on, as one 0 or 1 a generator, and every one the card lists)
        rev: view.pat, turnings: view.turnings.slice(),
        gens: view.gens.map((g, i) => ({ name: nameOf(g, view.set), label: shown(view, i).label, what: genLabel(g.what), col: a.n === view.n ? (a.col[i] || 0) % a.n : 0, time: a.m === view.m ? (a.time[i] || 0) % a.m : 0, back: !!view.rev[i], canTurn: !!view.canTurn[i], perm: a.generic ? permCycles(permOf(i)) : null })),
        draft: draft ? draft.bad : '', note: (pop.querySelector('#tc-note') || {}).textContent || '', hover, pinned, armed: null,
      };
    },
  };
}
