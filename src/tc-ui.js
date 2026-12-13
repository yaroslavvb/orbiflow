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

import { tcGet, tcSet, tcClear, tcListen, tcImages, tcIsPlain, tcInfo, TC_PERIOD } from './tc-store.js';
import { tcGroup, tcGenSets, tcRows, tcCheck, tcMend, valueOfWord } from './tc-kernel.js';
import { offsetsWith, offsetsOpen, offsetsFit, countOpen, permId, permShift, permCycles, wordText, gcd } from './tc-group.js';
import { subgroupSearch, cosetOrder, paletteOrders, recolor, subgroupWords } from './tc-subgroups.js';
import { tcSigOf } from './fluid-domain.js';
import { sigText } from './model.js';
import { tcInk } from './jets.js';
import { placeUnderBar } from './float-place.js';

const COLOR_COUNTS = [2, 3, 4, 5, 6, 7, 8], TIME_PARTS = [2, 3, 4, 5, 6, 8, 12];
const PART_WORDS = { 2: 'halves', 3: 'thirds', 4: 'quarters', 5: 'fifths', 6: 'sixths', 8: 'eighths', 12: 'twelfths' };
const partWord = (x) => PART_WORDS[x] || x + 'ths';
const WHY_MS = 2600;   // (how long the card's line says why a gray count is gray, after a press on it)
const LINE_MS = 2600;  // (how long a finger or Pencil tap shows a generator)
const FRACS = { '1/2': '½', '1/3': '⅓', '2/3': '⅔', '1/4': '¼', '3/4': '¾', '1/5': '⅕', '2/5': '⅖', '3/5': '⅗', '4/5': '⅘', '1/6': '⅙', '5/6': '⅚', '1/8': '⅛', '3/8': '⅜', '5/8': '⅝', '7/8': '⅞' };
const esc = (s) => String(s).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
const fresh = () => ({ sig: '', set: 0, n: 1, generic: false, col: [], perms: [], m: 1, time: [] });
const pad = (arr, k) => Array.from({ length: k }, (_, i) => arr[i] || 0);

/** v parts of m, as a fraction of the whole: "0", "⅓", "5/12". */
export function fracText(v, m) {
  if (!v) return '0';
  const g = gcd(v, m), key = v / g + '/' + m / g;
  return FRACS[key] || key;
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
  return { parts, part: first(parts), turn, empty: COLOR_COUNTS.filter((x) => x < turn && (x < 5 || one)) };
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
  if (tab === 'time') return say(at.here ? 'A generator can play the picture later by a part of the period.' : `No offsets in ${partWord(at.m)} of the period on this surface.`);
  if (at.empty.includes(at.n)) return say(`No coloring of this surface in ${at.n} colors.`);
  if (at.generic && at.n >= at.turn) return say('A generator can permute the colors.');
  return say(at.here ? 'A generator can move every color on by an offset.' : nothing);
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

/** What the assignment that is on is, in a few words, for the key that opens the card: "2 colors · period ÷ 3", or "". */
export function tcSummary(a = tcGet()) {
  if (!a.sig || tcIsPlain(a)) return '';
  const k = Math.max(a.col.length, a.time.length, a.perms.length), im = tcImages(a, k);
  const out = [];
  if (a.n > 1 && im.some((v) => v.p.some((x, i) => x !== i))) out.push(a.n + ' colors');
  if (a.m > 1 && im.some((v) => v.t)) out.push('period ÷ ' + a.m);
  return out.join(' · ');
}

/**
 * The card. deps:
 *   pop        the card's element (the page's template has it empty)
 *   key        the key that opens it (the row of the list of prints), for the focus on a close
 *   getModel() the surface that is up
 *   getBase()  the surface's own domain for the fluid (not a kernel's), or null while there is none
 *   overlay    tc-over.js's overlay: show(M), hide()
 *   onOpen(), onClose(), onChange()
 */
export function createTcDialog(deps) {
  const pop = deps.pop;
  const none = { open() {}, close() {}, toggle() {}, isOpen: () => false, sync() {}, state: () => ({ open: false }) };
  if (!pop) return none;
  let open = false, tab = 'time', draft = null, armed = null, hover = -1, pinned = -1, lastKey = '', watch = 0, keptPerms = null, drag = null, moving = null;
  let pressing = false, owed = false, soon = [];   // (a pointer is down in the card; a look that waits for it to be let go; looks to come)
  let view = null;      // what the card shows now: { sig, base, grp, sets, gens, rows, a, k, off (why nothing can be set, or ''), and openingOf's }
  const openMemo = { key: '', at: new Map() };   // (which counts have anything to set, for the surface and set that are up)
  let opening = { sig: '', of: null };           // (openingOf, kept by the surface)
  let whyNot = '', whyTimer = 0;   // (what a press on a gray count was told, for the moment the card's line says it)

  const mine = () => { const a = tcGet(), m = deps.getModel(); return m && a.sig && a.sig === tcSigOf(m) ? a : fresh(); };
  /** The print that is up draws an assignment with no fluid (the Clocks): nothing of the fluid's limits applies. */
  const noFluid = () => typeof deps.noFluid === 'function' && !!deps.noFluid();

  /** The surface as the card needs it: its generators, their relations, the assignment that is on. */
  function look() {
    const m = deps.getModel();
    if (!m || m.kind === 'B') return { sig: '', off: 'No pattern on this surface.', sets: [], gens: [], rows: [], a: fresh(), k: 0, n: 2, m: 2 };
    const sig = tcSigOf(m), base = deps.getBase(), a = mine();
    if (!base) return { sig, off: '', wait: true, sets: [], gens: [], rows: [], a, k: 0, n: Math.max(2, a.n), m: Math.max(2, a.m) };
    const grp = tcGroup(base);
    // (a surface with no symmetry at all, the sphere 1 or the rosette •, has a group of one element and nothing to set)
    const bare = { sig, base, off: '', sets: [], gens: [], rows: [], a, k: 0, n: Math.max(2, a.n), m: Math.max(2, a.m), parts: [], part: 0, turn: 0, empty: [] };
    if (!grp) return bare;
    const sets = tcGenSets(base), set = a.set < sets.length ? a.set : 0, gens = sets[set] || [];
    if (!gens.length) return bare;
    let off = '';
    if (m.st && m.st.colorSym) off = 'This surface has a coloring of its own.';
    const rows = tcRows(base, set), k = gens.length;
    if (opening.sig !== sig) opening = { sig, of: openingOf(rows, k, sets.some((s) => s.length < 2)) };
    const o = opening.of;
    // (the count the card shows where none is chosen yet: the least that gives some generator an offset to take)
    return { sig, base, grp, sets, set, gens, rows, a, k, off, ...o, n: a.n > 1 ? a.n : o.turn || COLOR_COUNTS[0], m: a.m > 1 ? a.m : o.part || TIME_PARTS[0] };
  }

  /** Put an assignment on (the fields given replace this surface's). */
  function put(patch) {
    const m = deps.getModel();
    if (!m || !view || view.off) return;
    const cur = view.a, k = view.k;
    const next = { ...cur, n: view.n, m: view.m, set: view.set || 0, ...patch, sig: view.sig };
    next.col = pad(next.col || [], patch.set !== undefined ? (view.sets[patch.set] || []).length : k);
    next.time = pad(next.time || [], next.col.length);
    if (next.generic) next.perms = Array.from({ length: next.col.length }, (_, i) => (Array.isArray(next.perms[i]) && next.perms[i].length === next.n ? next.perms[i] : permId(next.n)));
    else next.perms = [];
    tcSet(next);
    if (deps.onChange) deps.onChange();
    // (the fluid takes the assignment up at its next frame or two, and says then how many copies it runs on, or why
    // it cannot: the card looks again a moment later)
    for (const t of soon) clearTimeout(t);
    soon = [setTimeout(() => render(), 140), setTimeout(() => render(), 420)];
  }

  /** The names of a set's generators: the standard ones a, b, c; a smaller set's by their words in those. */
  const nameOf = (g, set) => (set ? wordText(g.word).replace(/ /g, '') : g.name);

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

  function wiresHtml(gen, p, n, name) {
    const dx = n > 6 ? 30 : 34, x = (i) => 13 + dx * i, W = 26 + dx * (n - 1);
    let s = `<svg class="tc-wires" data-gen="${gen}" viewBox="0 0 ${W} 58" width="${W}" height="58" role="group" aria-label="The permutation of ${esc(name)}: each color of the upper row goes to the color under the end of its line">`;
    for (let i = 0; i < n; i++) s += `<line class="tc-wire" x1="${x(i)}" y1="19" x2="${x(p[i])}" y2="39" stroke="${inkCss(n, i)}"/>`;
    for (let i = 0; i < n; i++) {
      const on = armed && armed.gen === gen && armed.i === i;
      s += `<circle class="tc-dot tc-top${on ? ' armed' : ''}" cx="${x(i)}" cy="11" r="9" fill="${inkCss(n, i)}" data-top="${i}" tabindex="0" role="button" aria-label="Color ${i + 1} goes to color ${p[i] + 1}. Arrow keys move it; a digit sends it there."/>`;
    }
    // (a color of the lower row may be pressed first too, and then the one above that is to go to it: his note of
    //  Fri 11 Dec 2026, 21:55, "I should be able to click either the top permutation or the bottom")
    for (let j = 0; j < n; j++) s += `<circle class="tc-dot tc-bot${armed && armed.gen === gen && armed.j === j ? ' armed' : ''}" cx="${x(j)}" cy="47" r="9" fill="${inkCss(n, j)}" data-bot="${j}"/>`;
    return s + '</svg>';
  }

  // The selected surface supplies the group. Only search when asked. The
  // chosen colouring lives in the usual generator fields and in the URL.
  let catalog = null;
  const groupKey = v => JSON.stringify([v.sig, v.set, v.gens.map(g => [g.word, g.what.type, g.what.order]), noFluid(),
    v.a.time.some(t => t % v.a.m) ? [v.a.m, v.a.time] : null]);

  function findSubgroups() {
    const v = view;
    if (!v || v.off || v.wait) return;
    const query = subgroupSearch(v.base, v.set, { time: v.a.time, m: v.a.m, fluid: !noFluid() });
    const job = catalog = { key: groupKey(v), busy: true };
    render(true);
    function batch() {
      if (job !== catalog) return;
      if (!open || tab !== 'color') { catalog = null; return; }
      const start = performance.now();
      do {
        const step = query.next();
        if (!step.done) continue;
        const names = v.gens.map(g => nameOf(g, v.set));
        job.items = step.value.list.map(({ n, perms }) => ({ n, perms, words: subgroupWords(perms, names) }));
        job.limited = step.value.limited;
        job.busy = false;
        render(true);
        return;
      } while (performance.now() - start < 5);
      setTimeout(batch, 0);
    }
    setTimeout(batch, 0);
  }

  function subgroupHtml(v) {
    const group = esc(sigText(deps.getModel()));
    if (catalog && catalog.key !== groupKey(v)) catalog = null;
    if (!catalog || catalog.busy) {
      return `<div class="tc-row"><span class="tc-lab">Group</span><button type="button" class="tc-key tc-find" id="tc-find" data-act="find"${catalog ? ' aria-busy="true" disabled' : ''}>${catalog ? 'Finding subgroups…' : 'Subgroups of ' + group + '…'}</button></div>`;
    }
    if (!catalog.items.length) {
      const reason = noFluid() ? 'No subgroup found with 2–8 colors.' : 'No match with 2–8 colors and up to 24 copies. Try Clocks.';
      return `<p class="tc-note" role="status">${group} · ${reason}</p>`;
    }
    const active = tcImages(v.a, v.k).map(x => x.p);
    let chosen = null, order = null;
    const options = catalog.items.map((item, i) => {
      const found = !draft && cosetOrder(item.perms, active);
      if (found) { chosen = item; order = found; }
      const words = item.words.slice(0, 3).join(', ') + (item.words.length > 3 ? ', …' : '');
      return `<option value="${i}"${found ? ' selected' : ''}>${item.n} cosets · H${i + 1} · ⟨${esc(words)}⟩</option>`;
    }).join('');
    const title = chosen ? 'Words fixing color 1 · ⟨' + chosen.words.join(', ') + '⟩' : 'Each coset gets a color';
    let h = `<label class="tc-row"><span class="tc-lab">Subgroup</span><select class="tc-choice" id="tc-subgroup" data-act="subgroup" title="${esc(title)}"><option value="" disabled${chosen ? '' : ' selected'}>Choose in ${group}…</option>${options}</select></label>`;
    if (catalog.limited) h += '<div class="tc-limit">Partial list · 2–8 colors</div>';
    if (!chosen) return h;
    const orders = paletteOrders(chosen.n, order);
    const colors = order.map(c => `<i style="background:${inkCss(chosen.n, c)}"></i>`).join('');
    const entries = orders.map(a => `<option value="${a.join('')}"${a.join() === order.join() ? ' selected' : ''}>${a.map(c => c + 1).join(' · ')}</option>`).join('');
    return h + `<label class="tc-row"><span class="tc-lab">Coloring</span><select class="tc-choice" id="tc-coloring" data-act="coloring" title="Color of each coset"${orders.length === 1 ? ' disabled' : ''}>${entries}</select><span aria-hidden="true" class="tc-swatches">${colors}</span></label>`;
  }

  function chooseSubgroup() {
    if (!catalog || catalog.busy || !view || catalog.key !== groupKey(view)) return;
    const field = pop.querySelector('#tc-subgroup');
    if (!field || !field.value) return;
    const item = catalog.items[Number(field.value)];
    if (!item) return;
    const palette = pop.querySelector('#tc-coloring');
    const perms = palette && palette.value.length === item.n ? recolor(item.perms, Array.from(palette.value, Number)) : item.perms;
    const col = perms.map(p => p[0]);
    const generic = perms.some(p => p.some((c, i) => c !== (i + p[0]) % item.n));
    draft = armed = keptPerms = null;
    put({ n: item.n, col, generic, perms: generic ? perms : [] });
    render(true);
  }

  function render(force = false) {
    if (!open) return;
    // (the card is written anew whole: not under a finger that is down in it, which would lose its press, nor under a
    // permutation that is being typed. What a press or a key asks for is written at once; a look that only follows
    // the fluid waits)
    if (!force) {
      const ae = document.activeElement;
      if (pressing || (ae instanceof Element && pop.contains(ae) && ae.matches('.tc-cyc, .tc-choice'))) { owed = true; return; }
    }
    owed = false;
    view = look();
    const v = view, a = v.a, info = tcInfo(), n = v.n, m = v.m;
    const shownPerms = draft && draft.sig === v.sig && draft.set === (v.set || 0) && draft.n === n ? draft.perms : (a.generic ? a.perms : null);
    if (draft && shownPerms !== draft.perms) draft = null;
    const key = JSON.stringify([v.sig, tab, a, n, m, draft, v.off, !!v.wait, v.set, v.sets.map((s) => s.map((g) => g.what.type + (g.what.order || '') + wordText(g.word)).join(',')), info.sig === v.sig ? [info.problem, info.index] : 0, armed, pinned, whyNot]);
    if (!force && key === lastKey) return;
    lastKey = key;
    const act = document.activeElement, keep = act && pop.contains(act) ? { act: act.dataset.act, gen: act.dataset.gen, val: act.dataset.val, top: act.dataset.top, id: act.id, sel: act.selectionStart } : null;
    const dis = !!v.off || !!v.wait;
    // (a count that gives no generator an offset to take has nothing to set, and its chip is gray: his note of Fri 11
    //  Dec 2026, 11:36, "if a period has no possible settings, gray it out". Found once for a surface and a set of
    //  generators, and kept: the relations do not change under the sliders.)
    const setKey = v.sig + '|' + (v.set || 0);
    if (openMemo.key !== setKey) { openMemo.key = setKey; openMemo.at = new Map(); }
    const hasSet = (cnt) => { if (dis || !v.k) return true; if (!openMemo.at.has(cnt)) openMemo.at.set(cnt, countOpen(v.rows, v.k, cnt)); return openMemo.at.get(cnt); };
    const plainTime = !a.time.some((x) => x % a.m), plainColor = a.generic ? !(a.perms || []).some((q) => Array.isArray(q) && q.some((x, c) => x !== c)) : !a.col.some((x) => x % a.n);
    // (the half that is open, while nothing is on there: a surface on which nothing can be set says so, and shows
    //  nothing to set. What an address has put on all the same is shown as ever, and can be cleared.)
    const plainHere = tab === 'time' ? plainTime : plainColor, waits = !!draft && tab === 'color';
    const half = dis || !plainHere || waits ? null : plainHalf(tab, { ...v, here: hasSet(tab === 'time' ? m : n), generic: a.generic });
    const bare = !!half && half.bare;
    let h = '';
    h += `<div class="tc-head"><span class="tc-grip" aria-hidden="true" title="Drag to move the card"></span><div class="tc-tabs" role="tablist" aria-label="Time or color">`
      + `<button type="button" class="tc-tab" role="tab" id="tc-tab-time" data-act="tab" data-tab="time" aria-selected="${tab === 'time'}" aria-controls="tc-panel" tabindex="${tab === 'time' ? 0 : -1}">Time${plainTime ? '' : '<i class="tc-on" aria-hidden="true"></i>'}</button>`
      + `<button type="button" class="tc-tab" role="tab" id="tc-tab-color" data-act="tab" data-tab="color" aria-selected="${tab === 'color'}" aria-controls="tc-panel" tabindex="${tab === 'color' ? 0 : -1}">Color${plainColor ? '' : '<i class="tc-on" aria-hidden="true"></i>'}</button></div>`
      + `<button class="btn-icon tc-shut" type="button" id="tc-close" data-act="close" aria-label="Close"><svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M3.5 3.5l9 9M12.5 3.5l-9 9"/></svg></button></div>`;
    h += `<div class="tc-panel" id="tc-panel" role="tabpanel" aria-labelledby="tc-tab-${tab}">`;
    // (no count to choose, and no generator to set. In colors a subgroup may be there all the same: 532 has one for five
    //  colors, whose cosets its turns permute with no offset among them)
    if (bare) { if (tab === 'color' && !dis) h += subgroupHtml(v); } else if (tab === 'time') {
      const list = dis || !v.parts.length ? TIME_PARTS : v.parts, parts = list.includes(m) ? list : list.concat([m]).sort((x, y) => x - y);
      h += `<div class="tc-row"><span class="tc-lab" id="tc-m-lab">Period ÷</span><span class="tc-chips" role="radiogroup" aria-labelledby="tc-m-lab">${chipsHtml('m', -1, parts, m, String, (x) => `Offsets in ${partWord(x)} of the period`, dis, null, (x) => (hasSet(x) ? '' : `No offsets in ${partWord(x)} of the period on this surface`))}</span></div>`;
    } else {
      if (!dis) h += subgroupHtml(v);
      // (a count that no generator can turn on by an offset can still be set with "Any permutation"; one that has no
      //  coloring of either sort, as two colors have none on 333, is gray, as a part of the period is that no offset fits)
      h += `<div class="tc-row"><span class="tc-lab" id="tc-n-lab">Colors</span><span class="tc-chips" role="radiogroup" aria-labelledby="tc-n-lab">${chipsHtml('n', -1, COLOR_COUNTS, n, String, (x) => `${x} colors`, dis, null, (x) => (v.empty.includes(x) ? `No coloring of this surface in ${x} colors` : ''))}</span></div>`;
    }
    if (v.sets.length > 1 && !bare) {
      h += `<div class="tc-row tc-sets"><span class="tc-lab" id="tc-sets-lab">Generators</span><span class="tc-chips" role="radiogroup" aria-labelledby="tc-sets-lab">`
        + v.sets.map((s, i) => `<button type="button" class="tc-chip tc-setchip" role="radio" aria-checked="${i === v.set}" tabindex="${i === v.set ? 0 : -1}" data-act="set" data-val="${i}"${dis ? ' disabled' : ''} title="${i ? 'A smaller set that gives the same group' : 'The standard set'}">${esc(setLabel(s))}</button>`).join('')
        + `</span></div>`;
    }
    if (!bare) h += `<div class="tc-gens" role="group" aria-label="The generators">`;
    if (!bare) v.gens.forEach((g, i) => {
      const name = nameOf(g, v.set), lab = genLabel(g.what);
      const head = `<span class="tc-name">${esc(name)}</span><span class="tc-what">${esc(lab)}</span>`;
      const cls = `tc-gen${i === pinned ? ' pinned' : ''}`;
      if (tab === 'time') {
        const openVals = !dis ? offsetsOpen(v.rows, v.k, m, i) : [0], cur = a.m === m ? (a.time[i] || 0) % m : 0;
        h += `<div class="${cls}" data-gen="${i}">${head}<span class="tc-chips" role="radiogroup" aria-label="The offset in time of ${esc(name)}">${chipsHtml('time', i, openVals, cur, (x) => fracText(x, m), (x) => (x ? `${name}: ${fracText(x, m)} of a period later` : `${name}: at the same time`), dis || openVals.length < 2)}</span></div>`;
      } else if (!a.generic) {
        const openVals = !dis ? offsetsOpen(v.rows, v.k, n, i) : [0], cur = a.n === n ? (a.col[i] || 0) % n : 0;
        h += `<div class="${cls}" data-gen="${i}">${head}<span class="tc-chips" role="radiogroup" aria-label="The color offset of ${esc(name)}">${chipsHtml('col', i, openVals, cur, (x) => (x ? '+' + x : '0'), (x) => (x ? `${name}: every color ${x} on` : `${name}: every color stays`), dis || openVals.length < 2, (x) => inkCss(n, x))}</span></div>`;
      } else {
        const p = shownPerms && Array.isArray(shownPerms[i]) && shownPerms[i].length === n ? shownPerms[i] : permId(n);
        h += `<div class="${cls} tc-gen-perm" data-gen="${i}">${head}<input class="tc-cyc" type="text" data-act="cyc" data-gen="${i}" value="${esc(permCycles(p))}" spellcheck="false" autocomplete="off" autocapitalize="none" aria-label="The permutation of ${esc(name)}, in cycles"${dis ? ' disabled' : ''}>${wiresHtml(i, p, n, name)}</div>`;
      }
    });
    if (!bare) h += `</div>`;
    if (tab === 'color' && !bare) h += `<label class="tc-any"><input type="checkbox" id="tc-generic" data-act="generic"${a.generic ? ' checked' : ''}${dis ? ' disabled' : ''}><span>Any permutation</span></label>`;
    h += `</div>`;
    // what the card has to say: why nothing can be set; a set of permutations that does not fit yet; what the fluid's
    // builder said; and, where nothing is on, what the rows are for
    let note = '', tone = '';
    if (v.wait) note = 'One moment: the Jets are getting ready.';
    else if (v.off) { note = v.off; tone = 'warn'; }
    else if (bare) note = half.note;
    else if (whyNot) note = whyNot + '.';   // (a gray count was pressed: why it is gray, for a moment)
    else if (draft && tab === 'color') { note = 'Not on the picture yet: ' + draft.bad + '.'; tone = 'warn'; }
    else if (info.sig === v.sig && info.problem && !tcIsPlain(a)) { note = info.problem; tone = 'warn'; }
    else if (half) note = half.note;
    else if (info.sig === v.sig && info.index > 1) {
      note = noFluid()
        ? `Index ${info.index}: ${info.index} kinds of copy of the surface’s piece. One period is ${TC_PERIOD} s.`
        : `Index ${info.index}: the fluid runs on ${info.index} copies of the surface’s piece. One period is ${TC_PERIOD} s.`;
    }
    h += `<div class="tc-foot"><p class="tc-note${tone ? ' ' + tone : ''}" id="tc-note" role="status">${esc(note)}</p>`
      + (bare ? '' : `<button type="button" class="tc-key" data-act="none"${plainHere && !waits ? ' disabled' : ''} title="${tab === 'time' ? 'No offsets in time' : 'No coloring'}">Clear</button>`) + `</div>`;
    pop.innerHTML = h;
    if (keep) {
      let el = null;
      if (keep.id) el = pop.querySelector('#' + keep.id);
      else if (keep.top !== undefined) el = pop.querySelector(`.tc-wires[data-gen="${keep.gen}"] [data-top="${keep.top}"]`);
      else if (keep.act === 'cyc') el = pop.querySelector(`[data-act="cyc"][data-gen="${keep.gen}"]`);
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
    draft = null; armed = null;
    if (which === 'n') put({ n: val, col: a.generic ? new Array(v.k).fill(0) : carried(v, a.col, a.n, val), generic: a.generic, perms: [] });
    else put({ m: val, time: carried(v, a.time, a.m, val) });
  }
  function setOffset(which, gen, val) {
    const v = view, a = v.a, mod = which === 'col' ? v.n : v.m, was = which === 'col' ? a.n : a.m;
    const cur = was === mod ? pad(which === 'col' ? a.col : a.time, v.k) : new Array(v.k).fill(0);
    const next = offsetsWith(v.rows, cur, mod, gen, val);
    if (!next) return;
    put(which === 'col' ? { n: mod, col: next } : { m: mod, time: next });
  }
  /** One half of the assignment put down: the offsets in time, or the colouring. */
  function clearHalf(which) {
    const v = view;
    draft = null; armed = null; keptPerms = null;
    if (!v || v.off) { tcClear(); if (deps.onChange) deps.onChange(); return; }
    if (which === 'time') put({ time: new Array(v.k).fill(0) });
    else put({ col: new Array(v.k).fill(0), generic: v.a.generic, perms: [] });
  }
  /** Another set of generators: the same map of the group, said in the other set's generators (nothing, if what is on does not fit). */
  function setSet(s) {
    const v = view, a = v.a;
    if (s === v.set || !v.sets[s]) return;
    draft = null; armed = null; hover = -1; pinned = -1;
    const kNew = v.sets[s].length, zero = { set: s, col: new Array(kNew).fill(0), time: new Array(kNew).fill(0), perms: [] };
    if (tcIsPlain(a)) { put(zero); return; }
    const ck = tcCheck(v.base, v.set, tcImages(a, v.k), a.m);
    if (!ck.ok) { put(zero); return; }
    const vals = s === 0 ? ck.std : v.sets[s].map((g) => valueOfWord(g.word, ck.std, a.m));
    put({ set: s, time: vals.map((x) => x.t), col: vals.map((x) => x.p[0]), perms: a.generic ? vals.map((x) => x.p.slice()) : [] });
  }
  function setGeneric(on) {
    const v = view, a = v.a;
    draft = null; armed = null;
    const n = v.n, col = a.n === n ? pad(a.col, v.k) : new Array(v.k).fill(0);
    if (on) {
      const perms = keptPerms && keptPerms.sig === v.sig && keptPerms.set === v.set && keptPerms.n === n ? keptPerms.perms : col.map((d) => permShift(n, d));
      keptPerms = null;
      put({ n, generic: true, perms });
    } else {
      const perms = (a.perms || []).filter((p) => Array.isArray(p) && p.length === n), shift = perms.length === v.k && perms.every((p) => p.every((x, c) => x === (c + p[0]) % n));
      if (!shift && perms.length === v.k) keptPerms = { sig: v.sig, set: v.set, n, perms: perms.map((p) => p.slice()) };
      put({ n, generic: false, col: shift ? perms.map((p) => p[0]) : new Array(v.k).fill(0), perms: [] });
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
    const fix = tcMend(v.base, v.set, tcImages(next, v.k), next.m, gen), name = (i) => nameOf(v.gens[i], v.set);
    if (fix.ok) {
      draft = null;
      const who = fix.changed.map(name);
      sayFor(`${who.length > 1 ? who.slice(0, -1).join(', ') + ' and ' + who[who.length - 1] + ' follow' : who[0] + ' follows'}, to fit the group`);
      put({ n, generic: true, perms: fix.perms });
    } else if (fix.sure) {
      // (told once: Enter in a field of cycles is followed by the field's own change when the keyboard leaves it)
      const no = `No coloring of this surface has ${name(gen)} = ${permCycles(p)}`, again = whyNot === no;
      sayFor(no);
      if (!again) tellNoop('tc-perm', 'impossible');
    } else { draft = { sig: v.sig, set: v.set || 0, n, perms, bad: ck.bad }; render(true); }
  }
  const permOf = (gen) => {
    const a = view.a, n = view.n, src = draft ? draft.perms : (a.perms || []);
    return Array.isArray(src[gen]) && src[gen].length === n ? src[gen].slice() : permId(n);
  };
  /** The colour i goes to j; the colour that went to j takes what i had. */
  function route(gen, i, j) {
    const p = permOf(gen), n = p.length;
    j = ((j % n) + n) % n;
    if (p[i] === j) return;
    const i2 = p.indexOf(j), old = p[i];
    p[i] = j; p[i2] = old;
    setPerm(gen, p);
  }

  pop.addEventListener('click', (ev) => {
    const t = ev.target instanceof Element ? ev.target.closest('[data-act]') : null;
    if (ev.target instanceof Element && ev.target.closest('[data-bot]')) {
      const bot = ev.target.closest('[data-bot]'), gen = Number(bot.closest('.tc-wires').dataset.gen), j = Number(bot.dataset.bot);
      if (view && view.off) return;
      if (armed && armed.gen === gen && armed.i !== undefined) { const i = armed.i; armed = null; route(gen, i, j); }
      else armed = armed && armed.gen === gen && armed.j === j ? null : { gen, j };
      render(true);
      return;
    }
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
      if (row && !ev.target.closest('.tc-chips, .tc-wires, input')) {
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
    if (actName === 'tab') { tab = t.dataset.tab === 'color' ? 'color' : 'time'; armed = null; render(true); const el = pop.querySelector('#tc-tab-' + tab); if (el) el.focus({ preventScroll: true }); return; }
    if (actName === 'find') { findSubgroups(); return; }
    if (actName === 'set') setSet(val);
    else if (actName === 'n' || actName === 'm') setCount(actName, val);
    else if (actName === 'col' || actName === 'time') setOffset(actName, gen, val);
    else if (actName === 'none') clearHalf(tab);
    // (a press on the box of "Any permutation" or in a field of cycles is theirs: the box is ticked and the field
    // takes the keyboard after this, and the card must not be written anew under them)
    else return;
    render(true);
  });
  pop.addEventListener('change', (ev) => {
    const t = ev.target;
    if (!(t instanceof Element)) return;
    if (t.dataset.act === 'subgroup' || t.dataset.act === 'coloring') { chooseSubgroup(); return; }
    if (t.dataset.act === 'generic') { setGeneric(!!t.checked); render(true); }
    else if (t.dataset.act === 'cyc') {
      const gen = Number(t.dataset.gen), p = parseCycles(t.value, view.n);
      if (p) setPerm(gen, p); else { t.classList.add('bad'); t.setAttribute('aria-invalid', 'true'); }
      if (p) render(true);
    }
  });
  pop.addEventListener('keydown', (ev) => {
    const t = ev.target;
    if (!(t instanceof Element)) return;
    if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); if (armed) { armed = null; render(true); } else close(true); return; }
    // (a row of chips is one stop of the Tab key: the arrows go along it and choose)
    if (t.classList.contains('tc-chip') || t.classList.contains('tc-tab')) {
      const d = ev.key === 'ArrowRight' || ev.key === 'ArrowDown' ? 1 : ev.key === 'ArrowLeft' || ev.key === 'ArrowUp' ? -1 : 0;
      if (!d) return;
      const group = t.parentElement, items = [...group.children].filter((b) => !b.disabled && b.getAttribute('aria-disabled') !== 'true'), i = items.indexOf(t);
      if (i < 0 || items.length < 2) return;
      ev.preventDefault();
      const to = items[(i + d + items.length) % items.length];
      to.click();
      const again = t.classList.contains('tc-tab') ? pop.querySelector('#' + to.id) : pop.querySelector(`[data-act="${to.dataset.act}"]${to.dataset.gen !== undefined ? `[data-gen="${to.dataset.gen}"]` : ''}[data-val="${to.dataset.val}"]`);
      if (again) again.focus({ preventScroll: true });
      return;
    }
    if (t.dataset.top !== undefined) {
      const svg = t.closest('.tc-wires'), gen = Number(svg.dataset.gen), i = Number(t.dataset.top), p = permOf(gen);
      const d = ev.key === 'ArrowRight' ? 1 : ev.key === 'ArrowLeft' ? -1 : 0;
      if (d) { ev.preventDefault(); ev.stopPropagation(); route(gen, i, p[i] + d); render(true); }
      else if (/^[1-9]$/.test(ev.key) && Number(ev.key) <= p.length) { ev.preventDefault(); ev.stopPropagation(); route(gen, i, Number(ev.key) - 1); render(true); }
      else if (ev.key === 'Enter' || ev.key === ' ') {
        ev.preventDefault();
        if (armed && armed.gen === gen && armed.j !== undefined) { const j = armed.j; armed = null; route(gen, i, j); }
        else armed = armed && armed.gen === gen && armed.i === i ? null : { gen, i };
        render(true);
      }
    }
    if (t.dataset.act === 'cyc' && ev.key === 'Enter') { ev.preventDefault(); t.dispatchEvent(new Event('change', { bubbles: true })); }
  });
  // a line of the wiring is drawn out from a colour of the upper row and let go over one of the lower
  // (a pointer down in the card: the card is not written anew until it is let go, and then at once if a look waited)
  pop.addEventListener('pointerdown', () => { pressing = true; }, true);
  const letGo = () => { if (!pressing) return; pressing = false; if (owed) setTimeout(() => render(), 0); };
  if (typeof window !== 'undefined') { window.addEventListener('pointerup', letGo, true); window.addEventListener('pointercancel', letGo, true); }
  pop.addEventListener('focusout', (ev) => { if (owed && ev.target instanceof Element && ev.target.matches('.tc-cyc, .tc-choice')) setTimeout(() => render(), 0); });
  // (until a hand moves it the card stands under the bar of keys, and over none of them: it stood 84 px from the top
  //  whatever was there, which was that bar wherever the bar is at the top. A narrow screen has it as a sheet at its
  //  foot, by its styles.)
  let handed = false;
  const stand = () => {
    if (!open || handed) return;
    for (const k of ['left', 'top', 'right', 'maxHeight']) pop.style[k] = '';
    if (window.innerWidth <= 700) return;
    const p = placeUnderBar(pop);
    pop.style.left = Math.round(p.left) + 'px'; pop.style.top = Math.round(p.top) + 'px'; pop.style.right = 'auto';
    pop.style.maxHeight = Math.max(120, Math.floor(p.room)) + 'px';
  };
  if (typeof window !== 'undefined') window.addEventListener('resize', stand);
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
    if (grip) {
      const b = pop.getBoundingClientRect();
      moving = { dx: ev.clientX - b.left, dy: ev.clientY - b.top };
      try { pop.setPointerCapture(ev.pointerId); } catch { /* no capture: the move is read while over the card */ }
      pop.classList.add('moving');
      ev.preventDefault();
      return;
    }
    const top = ev.target instanceof Element ? ev.target.closest('[data-top]') : null;
    if (!top || (view && view.off)) return;
    const svg = top.closest('.tc-wires');
    drag = { gen: Number(svg.dataset.gen), i: Number(top.dataset.top), x0: ev.clientX, y0: ev.clientY, moved: false, svg, line: null };
    try { svg.setPointerCapture(ev.pointerId); } catch { /* no capture: the move is read while over the wiring */ }
    ev.preventDefault();
  });
  const svgPoint = (svg, ev) => { const b = svg.getBoundingClientRect(), vb = svg.viewBox.baseVal; return [((ev.clientX - b.left) / b.width) * vb.width, ((ev.clientY - b.top) / b.height) * vb.height]; };
  pop.addEventListener('pointermove', (ev) => {
    if (moving) { place(ev.clientX - moving.dx, ev.clientY - moving.dy); return; }
    if (!drag) return;
    if (!drag.moved && Math.hypot(ev.clientX - drag.x0, ev.clientY - drag.y0) < 4) return;
    drag.moved = true;
    const [x, y] = svgPoint(drag.svg, ev), top = drag.svg.querySelector(`[data-top="${drag.i}"]`);
    if (!drag.line) { drag.line = document.createElementNS('http://www.w3.org/2000/svg', 'line'); drag.line.setAttribute('class', 'tc-wire tc-rubber'); drag.line.setAttribute('stroke', top.getAttribute('fill')); drag.svg.insertBefore(drag.line, drag.svg.firstChild); drag.svg.classList.add('dragging'); }
    drag.line.setAttribute('x1', top.getAttribute('cx')); drag.line.setAttribute('y1', '16');
    drag.line.setAttribute('x2', x.toFixed(1)); drag.line.setAttribute('y2', Math.max(0, Math.min(48, y)).toFixed(1));
  });
  const dragEnd = (ev) => {
    if (moving) { moving = null; pop.classList.remove('moving'); return; }
    if (!drag) return;
    const d = drag;
    drag = null;
    if (!d.moved) {
      // (a color of the lower row is waiting: this one goes to it)
      if (armed && armed.gen === d.gen && armed.j !== undefined) { const j = armed.j; armed = null; route(d.gen, d.i, j); }
      else armed = armed && armed.gen === d.gen && armed.i === d.i ? null : { gen: d.gen, i: d.i };
      render(true);
      return;
    }
    const [x, y] = svgPoint(d.svg, ev);
    let best = -1, bd = Infinity;
    for (const b of d.svg.querySelectorAll('[data-bot]')) { const dx = Math.abs(Number(b.getAttribute('cx')) - x); if (dx < bd) { bd = dx; best = Number(b.dataset.bot); } }
    armed = null;
    if (ev.type === 'pointerup' && y > 20 && best >= 0) route(d.gen, d.i, best);
    render(true);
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
    if (i < 0 || !ev.target.closest('.tc-chips, .tc-wires, input')) return;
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
    if (which === 'time' || which === 'color') tab = which;
    if (open) { render(true); return; }
    open = true; pop.hidden = false;
    lastKey = '';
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
  const outside = (ev) => { if (open && ev.target instanceof Node && !pop.contains(ev.target) && !(deps.key && deps.key.contains(ev.target))) close(false); };
  function close(back = false) {
    if (!open) return;
    open = false; pop.hidden = true;
    if (typeof document !== 'undefined') document.removeEventListener('pointerdown', outside, true);
    clearTimeout(lineTimer); clearTimeout(pinTimer);
    hoverBy = ''; hover = -1; pinned = -1; armed = null; drag = null; moving = null; pressing = false; owed = false;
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
      if (typeof window !== 'undefined') { window.removeEventListener('pointerdown', sawDown, true); window.removeEventListener('pointermove', sawMove, true); window.removeEventListener('blur', leave); window.removeEventListener('keydown', sawKey, true); }
      stopListen(); close(false); if (typeof window !== 'undefined') { window.removeEventListener('pointerup', letGo, true); window.removeEventListener('pointercancel', letGo, true); } },
    /** For the checks: what the card shows. */
    state: () => {
      if (!open || !view) return { open: false };
      const a = view.a;
      return {
        open: true, tab, sig: view.sig, set: view.set || 0, sets: view.sets.map(setLabel), off: view.off || '', n: view.n, m: view.m, generic: !!a.generic,
        gens: view.gens.map((g, i) => ({ name: nameOf(g, view.set), what: genLabel(g.what), col: a.n === view.n ? (a.col[i] || 0) % a.n : 0, time: a.m === view.m ? (a.time[i] || 0) % a.m : 0, perm: a.generic ? permCycles(permOf(i)) : null })),
        draft: draft ? draft.bad : '', note: (pop.querySelector('#tc-note') || {}).textContent || '', hover, pinned, armed,
      };
    },
  };
}
