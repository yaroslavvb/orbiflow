// tc-ui.js — the dialog "Time + Color": for each generator of the surface's group, an offset in time and an offset
// (or a permutation) of the colours; and what time does to the colours by itself.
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
// On a wallpaper and a strip the surface's own translations stand under the generators, in every tab (his words, Thu 31 Dec 2026, 21:00, at 4∗2: "I'm
// realizing one of the generators is translation. Actually, this is the case for all wallpapers. So in my color and time symmetries, also add the
// translation generators"). A row of theirs says what the turns and the mirrors make of it, and offers what it can have, as any other does.
//
// A generator may also turn time round (his words, Sat 19 Dec 2026: "also support generic space-time crystal. It's
// not only that I have offsets, but I also can do negation of time ... design a proper UI that lets me all explore
// time reversal symmetries"; Xu and Wu, arXiv:1703.03388). Under Time each generator has both ways that its time can
// run, on and back, and one of them is on. The ways the generators can be turned at once are the maps of the group into
// a group of two, so a generator that the relations tie to others takes those with it. The offsets on offer are then
// the ones that fit the relations as the turned generators change them (tcRows with the turnings).
//
// The third tab, Coupled, says both halves with one number (his words, Mon 28 Dec 2026, 18:27: "I want to have the third tab, which allows me
// to do [coupled] specifications. For instance, an example could be: advancing by half a period, also rotates the colors. Restrict attention to
// cyclic color permutations only"). Its row Advance is that very example, time by itself: half a period later every colour is one on, whatever the
// surface. The rows under it give a generator the same part of both rounds. In a print that goes by no beats there is no such tab.

import { requestBeat } from './ahead.js';
import { loop } from './loop.js';
import { tcImages, tcListen, tcInfo, tcUid } from './tc-store.js';
import { permCycles, permId, permShift, wordText } from './tc-group.js';
import { tcRelations } from './tc-kernel.js';
import { outsideOf, watchBar } from './float-place.js';
import { noopOn } from './key-note.js';
import { arrowStep, focusQuiet } from './pop-card.js';
import { createTcLook, pairOf, shown } from './tc-look.js';
import { cardHtml, panelHtml } from './tc-panel.js';
import { createTcEdit } from './tc-edit.js';
import { createTcHover, rowOf } from './tc-hover.js';
import { createTcStand } from './tc-stand.js';
import { noColoring, noPairs, tcKeyOff } from './tc-open.js';
import { genLabel, setLabel } from './tc-marks.js';
import { nowMs } from './browser.js';

export { fracText, timeDirSvg, genLabel, setLabel, genDiagramSvg, setDiagramHtml, parseCycles, inkCss } from './tc-marks.js';
export { permCycleGroups } from './tc-group.js';
export { openingOf, plainHalf, tcSummary, tcKeyOff } from './tc-open.js';

/** The tabs, in their order. (Color first, Time second: his note of Mon 14 Dec 2026, 14:25, "maybe the color should be the first choice, and time the second") */
const TABS = ['color', 'time', 'coupled'];
const WHY_MS = 2600;   // (how long the card's line says why a gray count is gray, after a press on it)

/** The keys of a kind in the card, and of one generator's row where `el` is in one. */
const rowKeys = (el) => `[data-act="${el.dataset.act}"]${el.dataset.gen !== undefined ? `[data-gen="${el.dataset.gen}"]` : ''}`;
/** The strip that the permutation `chip` stands in goes along until all of that is in sight. The card itself stays: what was pressed is under the hand. */
function intoSight(chip) {
  const strip = chip.parentElement, s = strip.getBoundingClientRect(), c = chip.getBoundingClientRect();
  strip.scrollLeft += Math.min(0, c.left - s.left) + Math.max(0, c.right - s.right);
}

/** Where the keyboard is in the card, as the selectors that find it again in a card written anew; null where it is elsewhere. */
function keyboardIn(pop) {
  const el = document.activeElement;
  if (!el || !pop.contains(el)) return null;
  if (el.id) return ['#' + el.id];
  return el.dataset.act ? [rowKeys(el) + '[aria-checked="true"]', rowKeys(el)] : [];
}

/**
 * The card is written anew with `html`. Each strip of permutations stands as far along as it stood; but where its row has another one now, or had no strip, it shows the one that is on.
 * (Until Sat 2 Jan 2027 only a generator that had followed a press did. On a card that opened at a link, or came back to this tab, the one that was on could stand some thousand px along, and its row looked as if it had none)
 */
function rewrite(pop, html) {
  const strips = () => [...pop.querySelectorAll('.tc-perm-strip')], on = (s) => s.querySelector('[aria-checked="true"]'), had = new Map(strips().map((s) => [s.dataset.gen, { along: s.scrollLeft, val: on(s).dataset.val }]));
  pop.innerHTML = html;
  for (const s of strips()) {
    const was = had.get(s.dataset.gen), chip = on(s);
    if (was) s.scrollLeft = was.along;
    if (chip.dataset.val !== was?.val) intoSight(chip);
  }
}

/** A generator's letters: the standard ones a, b, c; a smaller set's, and a translation's, by their words in those. (What the card shows is its name: tc-look.js, `shown`.) */
const nameOf = (g, set) => (set || g.word.length > 1 ? wordText(g.word).replace(/ /g, '') : g.name);

/**
 * The card. deps:
 *   pop        the card's element (the page's template has it empty)
 *   key        the key that opens it and shuts it (in the bar), `back` where the focus goes on a close
 *   page       the page's state: page.view.m is the surface that is up
 *   getBase()  the surface's own domain for the fluid (not a kernel's), or null while there is none
 *   overlay    tc-over.js's overlay: show(M), hide()
 *   still()    it stands still (the Scrolls): the card has the colours alone, and no tab for time
 *   couples?() it goes by beats, each with a colour (the Jets, the Clocks and the Waves: print-kinds.js, takesStep): the card has the tab Coupled as well
 *   defer?(f, ms)  f is called between two pictures with the time it may take, `ms` at the most, and again after a later one
 *              as long as it returns true
 *   atRest?()  nothing on the page moves, and no hand has been on it for a while
 *   onBeforeOpen?(), onOpen(), onClose(), onChange(), onTabSwitch({ from, to, offsetPx }), onCentreGen(base, list, i): tcGens(base, list)[i]
 */
export function createTcDialog(deps) {
  const { pop, page, overlay } = deps;
  const none = { open() {}, close() {}, toggle() {}, isOpen: () => false, sync() {}, state: () => ({ open: false }) };
  if (!pop) return none;
  let open = false, tab = 'color', lastTab = 'color', lastKey = '', watch = 0;   // (lastTab: the last one that he chose)
  let pressing = false, owed = false;     // (a pointer is down in the card; a look that waits for it to be let go)
  let acting = false;                     // (what was pressed is being done, and the card is written after it)
  let view = null, lastPanelCtx = null;   // (what the card shows now, tc-look.js; and what was told with it when the card was last written, tc-panel.js)
  let whyNot = '', whyTimer = 0;          // (what the card's line says for a moment)
  const NONE_HAD = { key: '', of: new Map() };
  let had = NONE_HAD;                     // (what `hadOf` keeps)
  /** It stands still (the Scrolls): there is nothing for an offset in time to do, and the card offers none. */
  const still = () => typeof deps.still === 'function' && !!deps.still();
  const couples = () => !still() && !!deps.couples?.();
  /** The tabs that the print in front has. */
  const tabsNow = () => TABS.slice(0, still() ? 1 : couples() ? 3 : 2);
  const isOpen = () => open, viewNow = () => view;
  const { look, lookBy, countsOf } = createTcLook({ page, getBase: deps.getBase, couples });
  const { stand, lockSheetHeight, free } = createTcStand({
    pop, isOpen, view: viewNow, tabs: tabsNow, front: () => tab, html: (which) => (which === 'coupled' ? panelHtml(...fullestOf(view)) : panelHtml(view, which, lastPanelCtx)).html,
  });
  const tellNoop = (control, reason) => noopOn(page, control, reason);
  const edit = createTcEdit({ page, view: viewNow, say: sayFor, render, dropRow: () => lit.drop(), tellNoop, onChange: deps.onChange });

  /** What is told with the view `v` as the card is written (tc-panel.js). */
  function told(v) {
    const a = v.a, info = tcInfo(), dis = !!v.off || !!v.wait, draft = edit.draftFor(v);
    return {
      dis, ...countsOf(v, dis), draft, pinned: lit.pinned(), noTime: still(), tabs: tabsNow(), whyNot, problem: info.sig === v.sig ? info.problem : '',
      lacks: v.base?.kind === 'H' && !!v.gens?.length && !tcRelations(v.base).whole,
      shownPerms: draft ? draft.perms : a.generic ? a.perms : null,
      plainTime: !a.time.some((x) => x % a.m) && !v.rev.some(Boolean), plainColor: noColoring(a), plainPairs: noPairs(a),
    };
  }

  /**
   * What each generator of `v` has had that is no pair, { p, t, m }, since Coupled came to the front on this surface and in this count of colours: the chip for it goes with a press, and its place stays, with the row's
   * lines. (Without that the key that is pressed goes up to 94 px from under the hand, and the one beside it stands there then.)
   */
  function hadOf(v) {
    const key = tab === 'coupled' ? [v.sig, v.set, v.n, v.pat].join('|') : '';
    if (had.key !== key) had = key ? { key, of: new Map() } : NONE_HAD;
    if (key) tcImages(v.a, v.k).forEach((value, i) => { if (pairOf(v, i) < 0) had.of.set(i, { ...value, m: v.a.m }); });
    return had.of;
  }

  /** Coupled as tall as it can be with the counts of the view `v`: each generator has the place for a chip more, whatever is on (panelHtml's arguments). */
  function fullestOf(v) {
    // (the widest of them: a twelfth part, and of the permutations the one with the most cycles, each colour with its neighbour)
    const odd = { p: v.a.generic ? permId(v.n).map((c) => Math.min(c ^ 1, v.n - 1)) : permShift(v.n, 1), t: 5, m: 12 };
    return [{ ...v, a: { ...v.a, generic: false, col: [], perms: [], time: [] } }, 'coupled', { ...lastPanelCtx, had: { get: () => odd } }];
  }

  /** The card is looked at again, and written again if what it shows has changed, or in any case (`force`). */
  function render(force = false) {
    if (!open || acting) return;
    // (the card is written anew whole: not under a finger that is down in it, which would lose its press. What a press
    // or a key asks for is written at once; a look that only follows the fluid waits)
    if (!force && pressing) { owed = true; return; }
    owed = false;
    const tabs = tabsNow();
    if (!tabs.includes(tab)) tab = 'color';
    view = look();
    const v = view, ctx = { ...told(v), had: hadOf(v) };
    // (the generators by their names too: those are read off the picture as it stands, and a card written between a slide and the
    //  piece that goes with it said Mirror 1, Mirror 2, Mirror 3, and went on saying so)
    const gens = v.sets.map((s, j) => s.map((g, i) => [g.what.type, g.what.order, wordText(g.word), v.setNames[j][i].label]));
    const key = JSON.stringify([v.sig, tab, tabs, v.a, v.n, v.m, ctx.draft, v.off, !!v.wait, v.set, gens, ctx.problem, ctx.lacks, ctx.pinned, whyNot]);
    if (!force && key === lastKey) return;
    lastKey = key; lastPanelCtx = ctx;
    const keep = keyboardIn(pop);
    rewrite(pop, cardHtml(v, tab, ctx));
    lockSheetHeight();
    if (keep) {
      const again = keep.reduce((el, sel) => el || pop.querySelector(sel), null);
      // (a key that was just pressed may now be off: the keyboard stays in the card, at the tab)
      focusQuiet(again && !again.disabled ? again : pop.querySelector('#tc-tab-' + tab));
    }
    lit.show();
  }

  // What the first press on a surface has to work out: the generators and their relations, the smaller sets, the names of them
  // all, and the counts that each tab has anything to set in. It was half of that press still on 23 Dec 2026. It is worked out
  // ahead, some steps between two pictures, and the press finds it done.
  function* ahead(base) {
    const v = yield* lookBy(base);
    for (const which of tabsNow()) { yield; panelHtml(v, which, told(v)); }
  }
  let readied = { base: null, steps: null };
  /** Some more of it, for `ms`: whether there is more to come. */
  function ready(ms = 0) {
    const base = open || deps.key.hidden || deps.key.dataset.none === '1' ? null : deps.getBase(), until = nowMs() + ms;
    if (!base) return false;
    if (readied.base !== base) readied = { base, steps: ahead(base) };
    do if (readied.steps.next().done) return false; while (nowMs() < until);
    return true;
  }
  // (a mouse comes to the key before it presses it, and a finger is on it for some 80 ms)
  if (deps.key && deps.defer) for (const on of ['pointerenter', 'pointerdown']) deps.key.addEventListener(on, () => deps.defer(ready));
  // (80 ms are not enough on a phone: it is begun as well once the page has rested for a while with a new surface up, and it
  //  waits again where something moves or a hand comes)
  let resting = 0;
  function readyAtRest(wait) {
    clearTimeout(resting);
    resting = setTimeout(() => {
      if (deps.atRest()) deps.defer((ms) => { if (deps.atRest()) return ready(ms); readyAtRest(500); return false; }, 2);
      else if (loop.isPaused()) requestBeat(() => readyAtRest(500));            // (the page sleeps: this waits for its first frame, with no timer)
      else readyAtRest(500);
    }, wait);
  }

  /** What a press does, and the card written for it, once: the assignment that it puts on would have it written as well. */
  function press(does) {
    acting = true;
    try { does(); } finally { acting = false; }
    render(true);
  }

  /** The card's line says `text` for a moment, and `then` is done. */
  function lineSays(text, then) {
    whyNot = text;
    clearTimeout(whyTimer);
    whyTimer = setTimeout(() => { whyNot = ''; then(); }, WHY_MS);
  }
  /** What a press came to, in the card's line (where a gray count says why it is gray). */
  function sayFor(text) {
    lineSays(text, () => {
      render();
      // (a finger is down in the card, which is not written anew under it: the line alone is put out)
      if (owed) { const el = pop.querySelector('#tc-note'); if (el) { el.textContent = ''; el.className = 'tc-note'; } }
    });
  }

  // ---- what the hand does

  // Only measure an actual switch in a visible card. It replaces the
  // buttons, so compare each one with its own replacement. Ignore the
  // deliberate reset of the card's scroll position.
  function tabPositions() {
    if (!deps.onTabSwitch || !open || pop.hidden || document.hidden) return null;
    const tops = [];
    for (const which of tabsNow()) {
      const rect = pop.querySelector('#tc-tab-' + which)?.getBoundingClientRect?.();
      if (!rect || !rect.width || !rect.height || !Number.isFinite(rect.top)) return null;
      tops.push(rect.top + pop.scrollTop);
    }
    return tops;
  }

  pop.addEventListener('contextmenu', (ev) => {
    if (!open || typeof deps.onCentreGen !== 'function') return;
    const i = rowOf(ev.target);
    if (i < 0 || ev.target.closest('input')) return;
    ev.preventDefault();
    lit.preview(i, 'mouse');
    deps.onCentreGen(view.base, view.list, i);
  });
  pop.addEventListener('click', (ev) => {
    const t = ev.target instanceof Element ? ev.target.closest('[data-act]') : null;
    // (a gray count: there is nothing to set there. The press is not dead: the card's line says why for a moment,
    // as the gray scissors do, and the press goes into the record of those that changed nothing)
    if (t && !t.disabled && t.dataset.none === '1' && t.getAttribute('aria-disabled') === 'true') {
      lineSays(t.getAttribute('title') || '', render);
      tellNoop('tc-' + t.dataset.act, 'none');
      render(true);
      return;
    }
    whyNot = '';
    if (!t || t.disabled) { lit.pressName(ev.target); return; }
    const actName = t.dataset.act, val = Number(t.dataset.val), gen = Number(t.dataset.gen);
    if (actName === 'close') { close(true); return; }
    if (actName === 'tab') {
      const from = tab, to = tabsNow().includes(t.dataset.tab) ? t.dataset.tab : 'color';
      const before = from !== to && tabPositions();
      tab = lastTab = to;
      pop.scrollTop = 0;
      render(true);
      focusQuiet(pop.querySelector('#tc-tab-' + tab));
      const after = before && tab === to && tabPositions();
      if (after) deps.onTabSwitch({ from, to, offsetPx: after.map((y, i) => y - before[i]).reduce((a, b) => (Math.abs(a) >= Math.abs(b) ? a : b)) });
      return;
    }
    const uid = tcUid();
    if (actName === 'set') press(() => edit.setSet(val));
    else if (actName === 'dir') press(() => edit.setTurn(gen, val));
    else if (actName === 'n') press(() => edit.setColors(val));
    else if (actName === 'm') press(() => edit.setParts(val));
    else if (actName === 'col') press(() => edit.setColor(gen, val));
    else if (actName === 'time') press(() => edit.setDelay(gen, val));
    else if (actName === 'step') press(() => edit.setStep(val));
    else if (actName === 'pair') press(() => edit.setPair(gen, val));
    else if (actName === 'perm') press(() => edit.setPerm(gen, t.dataset.val.split('.').map(Number)));
    else if (actName === 'none') press(() => edit.clearHalf(tab));
    // (what was on already: nothing is put on, and the press goes into the record of those that changed nothing. One on the
    //  lit ▶ is a hand that took it for Play)
    if (t.getAttribute('aria-checked') === 'true' && tcUid() === uid) tellNoop('tc-' + actName, 'on');
    // (a press on the box of "Any permutation" is its own: the box is ticked after this, and the card must not be written anew under it)
  });
  pop.addEventListener('change', (ev) => {
    const t = ev.target;
    if (t instanceof Element && t.dataset.act === 'generic') press(() => edit.setGeneric(!!t.checked));
  });
  pop.addEventListener('keydown', (ev) => {
    const t = ev.target;
    if (!(t instanceof Element)) return;
    if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); close(true); return; }
    // (a row of chips is one stop of the Tab key: the arrows go along it and choose. So are the two ways that a
    //  generator's time can run)
    const isTab = t.classList.contains('tc-tab');
    if (!isTab && !t.matches('.tc-chip, .tc-dir')) return;
    const d = arrowStep(ev);
    if (!d) return;
    const items = [...t.parentElement.children].filter((b) => !b.disabled && b.getAttribute('aria-disabled') !== 'true'), i = items.indexOf(t);
    if (i < 0 || items.length < 2) return;
    ev.preventDefault();
    const to = items[(i + d + items.length) % items.length];
    to.click();
    const again = pop.querySelector(isTab ? '#' + to.id : `${rowKeys(to)}[data-val="${to.dataset.val}"]`);
    focusQuiet(again);
    if (again && again.classList.contains('tc-pchip')) intoSight(again);
  });
  // (a pointer down in the card: the card is not written anew until it is let go, and then at once if a look waited)
  pop.addEventListener('pointerdown', () => { pressing = true; }, true);
  const letGo = () => { if (!pressing) return; pressing = false; if (owed) setTimeout(() => render(), 0); };
  window.addEventListener('pointerup', letGo, true); window.addEventListener('pointercancel', letGo, true);
  // the pointer on a generator's row, or the keyboard in it: what the generator does is drawn over the picture
  const lit = createTcHover({ pop, isOpen, view: viewNow, overlay, render });
  watchBar(pop.ownerDocument, stand);

  // (the same assignment said in the generators of a reshaped surface: the card waits for the fluid's piece to be
  // that surface's, and the watch below shows it then)
  tcListen((a, how) => { if (!how.rewrite) render(); });

  /** The tab that the card opens at where none is asked for: the last one, and Coupled where the two others have nothing to set (237: what the key would be gray for in a print without that tab). */
  const tabToOpen = () => (couples() && tcKeyOff(page.view.m, deps.getBase()) ? 'coupled' : lastTab);
  function openPop(which) {
    const prevTab = tab;
    if (TABS.includes(which)) tab = lastTab = which; else if (!open) tab = tabToOpen();
    if (!tabsNow().includes(tab)) tab = 'color';
    if (open) { if (tab !== prevTab) pop.scrollTop = 0; render(true); return; }
    // (the other cards go first: what is up when the card is placed is what stays up beside it)
    if (deps.onBeforeOpen) deps.onBeforeOpen();
    open = true; pop.hidden = false; pop.scrollTop = 0;
    render(true);
    stand();
    if (deps.key) deps.key.setAttribute('aria-expanded', 'true');
    // (the fluid's piece of surface may be a frame or two behind the page: the card looks again a few times a second,
    // and so it also follows a surface that a slider reshapes, and what the fluid's builder says of an assignment)
    // (while a slider reshapes the surface the card waits: it looks again when the piece has stayed the same for one turn)
    let watched = deps.getBase();
    watch = setInterval(() => {
      const b = deps.getBase();
      if (b !== watched) { watched = b; return; }
      render();
    }, 300);
    document.addEventListener('pointerdown', outside, true);
    if (deps.onOpen) deps.onOpen();
    focusQuiet(pop.querySelector('#tc-tab-' + tab));
  }
  // (a press outside the card shuts it, as it shuts the list of prints and Play's card: his note of Fri 11 Dec 2026,
  //  21:57, "tapping or clicking outside of the dialog should dismiss it. I ... shouldn't have to click the X sign".
  //  Not a press on the key that opens it, which shuts it itself.)
  const outside = (ev) => { if (open && ev.target instanceof Node && outsideOf(ev.target, pop, deps.key)) close(false); };
  function close(back = false) {
    if (!open) return;
    open = false; pop.hidden = true;
    free(); lastPanelCtx = null; had = NONE_HAD;
    document.removeEventListener('pointerdown', outside, true);
    lit.stop();
    pressing = false; owed = false;
    whyNot = ''; clearTimeout(whyTimer);
    edit.stop();
    clearInterval(watch);
    if (overlay) overlay.hide();
    if (deps.key) deps.key.setAttribute('aria-expanded', 'false');
    if (back) focusQuiet(deps.back);
    if (deps.onClose) deps.onClose();
  }

  return {
    open: openPop, close, toggle: (which) => (open ? close(true) : openPop(which)), isOpen,
    /** Another surface is up, or another print: the card is looked at again, or made ready for its next opening. */
    sync: (force = false) => { render(!!force); if (!open && deps.atRest) readyAtRest(1500); },
    /** For the checks: what the card shows. */
    state: () => {
      if (!open || !view) return { open: false };
      const a = view.a, draft = edit.draftFor(view);
      return {
        open: true, tab, sig: view.sig, set: view.set || 0, sets: view.sets.map(setLabel), off: view.off || '', n: view.n, m: view.m, step: view.step, generic: !!a.generic,
        // (time's way: the turnings that are on, as one 0 or 1 a generator, and every one the card lists)
        rev: view.pat, turnings: view.turnings.slice(),
        gens: view.gens.map((g, i) => ({ name: nameOf(g, view.set), label: shown(view, i).label, what: genLabel(g.what), col: a.n === view.n ? (a.col[i] || 0) % a.n : 0, time: a.m === view.m ? (a.time[i] || 0) % a.m : 0, pair: pairOf(view, i), back: !!view.rev[i], canTurn: !!view.canTurn[i], perm: a.generic ? permCycles(edit.permOf(view, i)) : null })),
        draft: draft ? draft.bad : '', note: (pop.querySelector('#tc-note') || {}).textContent || '', hover: lit.hover(), pinned: lit.pinned(), armed: null,
      };
    },
  };
}
