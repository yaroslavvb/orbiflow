// tc-edit.js — what a press in Time + Color's card (tc-ui.js) puts on: a count, an offset, the way a generator's time runs,
// another set of generators, permutations of the colours; and under Coupled the step that time takes by itself, and both halves of a
// generator at once. Where one generator changes, the others follow as little as the group's relations ask, and the card's line says who did.
// What is put on is always said for the set's own generators (`own` of a view, tc-look.js). The translations that the card lists behind them go along
// with every press, as they must, and a press on one of them is a press on the generators, which make way for it. So the line names generators alone as
// those who followed. Where it says how many offsets have changed the translations' are among them, for a hand sees their rows change as well.

import { tcSet, tcClear, tcImages, tcIsPlain, tcStep, stepHolds } from './tc-store.js';
import { tcRows, tcCheck, tcListValues, tcMend, valueOfWord } from './tc-kernel.js';
import { offsetsWith, offsetsFit, offsetsNear, countOpen, permShift, permCycles } from './tc-group.js';
import { retimeOffsets } from './tc-offset-solve.js';
import { pad, pairOf, permAt, shiftOf, shown } from './tc-look.js';
import { cutFor, stepKept } from './tc-open.js';

/** Some generators by name, for the card's line: "a", "a and b", "a, b and c". */
const namesOfGens = (v, ids) => { const who = ids.map((i) => shown(v, i).label); return who.length > 1 ? who.slice(0, -1).join(', ') + ' and ' + who[who.length - 1] : who[0]; };
/** The generators `ids` changed with the one that was pressed. */
const followed = (v, ids) => `${namesOfGens(v, ids)} ${ids.length > 1 ? 'follow' : 'follows'}, to fit the group`;

/** What went for something else that was pressed, in another tab maybe. */
const STEP_OFF = 'Advance is off', BOX_OFF = 'Any permutation is off';

/** The offsets that are on in the count the card shows: none where the assignment has another count. */
const colorsOn = (v) => (v.a.n === v.n ? pad(v.a.col, v.k) : new Array(v.k).fill(0));
const delaysOn = (v) => (v.a.m === v.m ? pad(v.a.time, v.k) : new Array(v.k).fill(0));

/**
 * page: the page's state; view(): what the card shows (tc-look.js); say(text): the card's line says it for a moment;
 * render(): the card is looked at again (after a press the card writes itself); dropRow(): no generator is drawn over the picture any more;
 * tellNoop(control, reason): the press changed nothing; onChange?(): told after each assignment.
 */
export function createTcEdit({ page, view, say, render, dropRow, tellNoop, onChange = null }) {
  let draft = null;       // (a set of permutations that does not fit the relations, kept in the card: { sig, set, n, perms, bad })
  let keptPerms = null;   // (the permutations that went as the box of "Any permutation" was put down, for a switch straight back)
  let soon = [];          // (looks to come)

  const ownView = () => view().own;
  /** What a press on the row `gen` is worked out in: the set's own generators where it is one of these, and all of the rows for a translation. */
  const viewFor = (gen) => (gen < ownView().k ? ownView() : view());

  /** The assignment that is on, as the card shows it, with the fields of `patch` in place of its own. */
  function withThese(patch) {
    const v = ownView(), next = { ...v.a, n: v.n, m: v.m, set: v.set || 0, ...patch, sig: v.sig };
    next.col = pad(next.col || [], patch.set !== undefined ? (v.sets[patch.set] || []).length : v.k);
    next.time = pad(next.time || [], next.col.length);
    next.rev = pad(next.rev || [], next.col.length).map((x) => (x ? 1 : 0));
    if (!next.rev.some(Boolean)) next.rev = [];
    next.perms = next.generic ? next.col.map((_, i) => permAt(next.perms, i, next.n)) : [];
    return next;
  }
  /** Put an assignment on (the fields given replace this surface's). */
  function put(patch) {
    if (!page.view.m || view().off) return;
    const next = withThese(patch);
    // (a press on what is on already puts nothing on: an assignment put on anew is another one to the fluid. Until Sat 26 Dec
    //  2026 a press on a lit offset under a time reversal had the Jets solved again, four to six seconds behind their bar)
    if (JSON.stringify(next) === JSON.stringify(withThese({}))) return;
    tcSet(next);
    if (onChange) onChange();
    // (the fluid takes the assignment up at its next frame or two, and says then how many copies it runs on, or why
    // it cannot: the card looks again a moment later)
    for (const t of soon) clearTimeout(t);
    soon = [setTimeout(() => render(), 140), setTimeout(() => render(), 420)];
  }

  // ---- the counts

  /** The offsets that are on, counted in parts of `mod` where they were in parts of `was` (as they are, if they do not go over or do not fit). */
  function carried(v, list, was, mod) {
    const d = pad(list, v.k).map((x) => x % Math.max(1, was));
    const moved = d.every((x) => (x * mod) % was === 0) ? d.map((x) => (x * mod) / was) : d.map((x) => x % mod);
    return offsetsFit(v.rows, moved, mod) ? moved : new Array(v.k).fill(0);
  }
  function setColors(n) {
    const v = ownView(), a = v.a, step = stepKept(tcStep(a), n, v.rev.some(Boolean));
    if (n === v.n) return;   // (the count that is on: its permutations stay, and a draft of them)
    draft = null; keptPerms = null;
    if (tcStep(a) && !step) say(STEP_OFF);
    put({ n, step, col: a.generic ? new Array(v.k).fill(0) : carried(v, a.col, a.n, n), generic: a.generic, perms: [] });
  }
  function setParts(m) {
    const v = ownView(), time = retimeOffsets(pad(v.a.time, v.k), v.a.m, m);
    if (!time || !offsetsFit(v.trows, time, m)) { say(`No solution with these offsets in ${m} parts. Clear Time first to start over`); return; }
    draft = null;
    put({ m, time });
  }

  // ---- a generator's offsets

  /** `cur` with the row `gen` at `val`, and as few of the generators moved for it as the relations `rows` ask; null where nothing fits. */
  const withRow = (rows, cur, mod, gen, val) => (gen < ownView().k ? offsetsWith(rows, cur, mod, gen, val) : offsetsNear(rows, cur.map((x, i) => (i === gen ? val : x)), mod, gen, 4, ownView().k));
  /** The same, and said where nothing fits. */
  function offsetsFor(rows, cur, mod, gen, val) {
    const next = withRow(rows, cur, mod, gen, val);
    if (!next) say('No solution found for this offset');
    return next;
  }
  function setColor(gen, val) {
    const v = viewFor(gen), cur = colorsOn(v), col = offsetsFor(v.rows, cur, v.n, gen, val);
    if (!col) return;
    if (val !== cur[gen]) keptPerms = null;
    put({ n: v.n, col });
  }
  /** The rows of the card whose offset in time is another one once the generators have `time` and turn time round as `rev` says. */
  function delaysChanged(time, rev) {
    const v = view(), { own } = v, was = delaysOn(v), is = tcListValues(v.base, own.set, tcImages({ ...own.a, m: v.m, time, rev }, own.k), v.m);
    return is.flatMap(({ t }, i) => (t !== was[i] ? [i] : []));
  }
  function setDelay(gen, val) {
    const v = viewFor(gen), cur = delaysOn(v), time = offsetsFor(v.trows, cur, v.m, gen, val);
    if (!time) return;
    // Filling in linked rows on an empty card is visible in the chips.
    // Call out edits that replace an existing offset of another generator.
    const own = ownView(), others = delaysChanged(time.slice(0, own.k), own.rev).filter((i) => i !== gen);
    if (others.some((i) => i < own.k && cur[i])) say(others.length === 1 ? 'One other offset changed to fit the symmetry' : `${others.length} other offsets changed to fit the symmetry`);
    put({ m: v.m, time });
  }

  // ---- Coupled: what time does by itself, and both halves of a generator at once

  /** A beat later all of the picture is `s` colours on. It is of cyclic colourings alone (his words, Mon 28 Dec 2026, 18:27: "Restrict attention to cyclic color permutations only"), and all else that is on stays. */
  function setStep(s) {
    const v = ownView();
    if (s === tcStep(v.a)) return;
    if (v.a.generic) say(BOX_OFF);
    put({ n: v.n, step: s, ...(v.a.generic && boxDown(v, v.n)) });
  }
  /** Generator `gen` is `j` colours on and as many of the n parts of the period later. The others follow in each half as they do in its own tab. */
  function setPair(gen, j) {
    const v = viewFor(gen), { n } = v, { m, generic } = v.a, said = generic ? [BOX_OFF] : [];
    if (j < 0 || j === pairOf(v, gen)) return;       // (what it has already, made here or, as it is, in the two other tabs)
    if (!cutFor(v, [j], gen)) { say('Not with the offsets under Time'); return; }
    const down = generic && boxDown(v, n), was = down ? down.col : colorsOn(v), late = pad(v.a.time, v.k).map((x) => x % m), col = offsetsFor(v.rows, was, n, gen, j);
    if (!col) return;
    if (!generic && j !== was[gen]) keptPerms = null;
    // (where every generator has such a pair already, or nothing, and none turns time round, the halves are one number and are solved once: so pairs stay pairs)
    const paired = !v.rev.some(Boolean) && was.every((c, i) => c * m === late[i] * n), whole = paired ? cutFor(v, col) : 0, cut = whole || cutFor(v, [j], gen);
    const time = whole ? col.map((c) => (c * cut) / n) : offsetsFor(v.trows, late.map((x) => (x * cut) / m), cut, gen, (j * cut) / n);
    if (!time) return;
    const with1 = col.slice(0, ownView().k).flatMap((c, i) => (i !== gen && (was[i] || late[i]) && (c !== was[i] || time[i] * m !== late[i] * cut) ? [i] : []));
    if (with1.length) said.push(followed(v, with1));
    if (said.length) say(said.join('. '));
    put({ ...down, n, m: cut, col, time });
  }

  /** What a tab shows is put down: the offsets in time, the colouring, or under Coupled both and the step. */
  function clearHalf(which) {
    const v = ownView();
    draft = null; keptPerms = null;
    if (v.off) { tcClear(); if (onChange) onChange(); return; }
    if (which === 'coupled') put({ step: 0, col: new Array(v.k).fill(0), generic: false, perms: [], time: new Array(v.k).fill(0), rev: [] });
    else if (which === 'time') put({ time: new Array(v.k).fill(0), rev: [] });
    // (the box of "Any permutation" is put down with the colouring: his note of Wed 16 Dec 2026, 14:23. It stays where
    //  the surface takes no offset at all, 532: permutations are then all there is, and the box cannot be unticked)
    else if (v.a.generic && v.turn) put({ n: countOpen(v.rows, v.k, v.n) ? v.n : v.turn, col: new Array(v.k).fill(0), generic: false, perms: [] });
    else put({ col: new Array(v.k).fill(0), generic: v.a.generic, perms: [] });
  }

  /** Change generators only when the current assignment can be expressed in them. */
  function setSet(s) {
    const v = ownView(), a = v.a;
    if (s === v.set || !v.sets[s]) return;
    draft = null;
    dropRow();
    if (tcIsPlain(a)) { put({ set: s, col: [], time: [], rev: [], perms: [] }); return; }
    const ck = tcCheck(v.base, v.set, tcImages(a, v.k), a.m);
    if (!ck.ok) { say('No solution found. Fix the offsets before changing generators'); return; }
    const vals = s === 0 ? ck.std : v.sets[s].map((g) => valueOfWord(g.word, ck.std, a.m));
    put({ set: s, time: vals.map((x) => x.t), rev: vals.map((x) => (x.r ? 1 : 0)), col: vals.map((x) => x.p[0]), perms: a.generic ? vals.map((x) => x.p.slice()) : [] });
  }

  // ---- the way time runs

  /**
   * The turnings `rev` are put on (one 0 or 1 for each generator; a map of the group into a group of two). The
   * offsets in time stay where they still fit the relations as the new turnings make them; where they do not, as
   * few of them move as can be, and the card's line says how many. `by`: the generator whose key was pressed;
   * another generator that had to turn with it is named. A step of Coupled that does not go with it is put down: only where that
   * waits, under Draw, for else the way back is gray (tc-panel.js, waysHtml).
   */
  function putTurns(rev, by) {
    const v = ownView(), m = v.m, cur = delaysOn(v).map((x) => ((x % m) + m) % m);
    const any = rev.some(Boolean), rows = any ? tcRows(v.base, v.set, rev) : v.rows;
    const time = offsetsNear(rows, cur, m) || new Array(v.k).fill(0);
    const said = [], with1 = rev.flatMap((x, j) => (j !== by && x !== v.rev[j] ? [j] : []));
    if (with1.length) said.push(followed(v, with1));
    const moved = time.some((x, j) => x !== cur[j]) ? delaysChanged(time, rev).length : 0, holds = stepHolds(v.a.n, tcStep(v.a), any);
    if (moved) said.push(moved === 1 ? 'One offset changed to fit the symmetry' : `${moved} offsets changed to fit the symmetry`);
    if (!holds) said.push(STEP_OFF);
    if (said.length) say(said.join('. '));
    put({ m, time, rev: any ? rev.slice() : [], ...(!holds && { step: 0 }) });
  }
  /** A generator's time runs on (`back` 0) or back (1). Those the relations tie to it follow, as few as can be. */
  function setTurn(gen, back) {
    const v = viewFor(gen), next = withRow(v.rows, v.rev, 2, gen, back);
    if (!next) { say(`No time reversal for ${shown(v, gen).label} on this surface`); return; }
    putTurns(next.slice(0, ownView().k), gen);
  }

  // ---- permutations of the colours

  /** The box of "Any permutation", ticked: the offsets that are on as permutations, or the ones it was put down with. The step of Coupled is of cyclic colourings alone, and is put down. */
  function permsOn() {
    const v = ownView(), n = v.n, saved = keptPerms;
    draft = null; keptPerms = null;
    if (tcStep(v.a)) say(STEP_OFF);
    if (saved && saved.sig === v.sig && saved.set === v.set && saved.offsetN === n) put({ n: saved.n, step: 0, generic: true, perms: saved.perms });
    else put({ n, step: 0, generic: true, perms: colorsOn(v).map((d) => permShift(n, d)) });
  }
  /** What puts the box down, with `offsetN` colours from then on: the permutations as offsets where they are offsets, and no colouring where they are not. They are kept, with their count, for a switch straight back. */
  function boxDown(v, offsetN) {
    const n = v.n, perms = (v.a.perms || []).filter((p) => Array.isArray(p) && p.length === n), shift = perms.length === v.k && perms.every((p) => shiftOf(p) >= 0);
    draft = null;
    if ((!shift || offsetN !== n) && perms.length === v.k) keptPerms = { sig: v.sig, set: v.set, n, offsetN, perms: perms.map((p) => p.slice()) };
    return { n: offsetN, generic: false, col: shift && offsetN === n ? perms.map((p) => p[0]) : new Array(v.k).fill(0), perms: [] };
  }
  /** The box put down by a press on it: where the count has no offset, at one that has. */
  function permsOff() {
    const v = ownView();
    draft = null;
    if (v.turn) put(boxDown(v, countOpen(v.rows, v.k, v.n) ? v.n : v.turn));
  }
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
    const v = view(), a = v.a, n = v.n, was = draft ? draft.perms : a.perms;
    const perms = Array.from({ length: v.k }, (_, i) => (i === gen ? p : permAt(was, i, n)).slice());
    const images = tcImages({ ...a, n, m: v.m, generic: true, perms, col: new Array(v.k).fill(0), time: delaysOn(v) }, v.k);
    const fix = tcMend(v.base, v.list, images, v.m, gen);
    if (fix.ok) {
      draft = null;
      if (fix.changed.length) say(followed(v, fix.changed));
      put({ n, generic: true, perms: fix.perms });
    } else if (fix.sure) {
      say(`No coloring of this surface has ${shown(v, gen).label} = ${permCycles(p)}`);
      tellNoop('tc-perm', 'impossible');
    } else draft = { sig: v.sig, set: v.set || 0, n, perms, bad: tcCheck(v.base, v.list, images, v.m).bad };
  }

  return {
    setColors, setParts, setColor, setDelay, setStep, setPair, clearHalf, setSet, setTurn, setPerm,
    setGeneric(on) { if (on) permsOn(); else permsOff(); },
    /** The draft that is kept for what `v` shows, or null: one of another surface, set or count is put down. */
    draftFor(v) {
      if (draft && !(draft.sig === v.sig && draft.set === (v.set || 0) && draft.n === v.n)) draft = null;
      return draft;
    },
    /** Generator `gen`'s permutation in what `v` shows. */
    permOf: (v, gen) => permAt(draft ? draft.perms : v.a.perms, gen, v.n),
    /** The card is shut. */
    stop() {
      for (const t of soon) clearTimeout(t);
      soon = [];
    },
  };
}
