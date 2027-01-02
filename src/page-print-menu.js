// page-print-menu.js — the list of prints and its key: what stands in the list, how it opens and goes, and its arrow
// keys. What a print has of its own to set, at the foot of the list, is print-settings.js.
//
// The list has two forms. A press on its key opens the short one: the Jets, the Waves, the Clocks, the Weave, the
// Quotient and the Triskele, and the print in front where that is another. A hold, the right button or an arrow key opens the long one,
// with every print and the settings under them. His notes: Sun 20 Dec 2026, 11:41, "hide the less-used patterns behind the
// long press"; Tue 22 Dec, 11:56, "the extra JETS controls should only appear on long press. … just jets, clocks, weave,
// and fan"; and of the Waves, Thu 31 Dec, 11:16, "Yes, add it to the short list of layers as well"; and of the
// Triskele, Sat 2 Jan 2027, "Add to short list". Which lines are the long
// list's alone is written on them (data-more, page.template.html).

import { afterTap, changeOver, createDrawer, dismissOutside, onKey } from './float-place.js';
import { focusQuiet } from './pop-card.js';
import { createApplyPrint } from './print-apply.js';
import { PRINTS, entryOf } from './print-kinds.js';
import { noPrintOn } from './print-on.js';
import { fitPrintMenu, marksRest, tightenPrintMenu } from './print-menu-place.js';
import { holdOpens } from './page-pops.js';
import { createCutRow, createFieldRows, createJetStyleRow, createMultiscale, createNozzleRow, createViscosityRow, createWellsRow } from './print-settings.js';
import { createTcKey } from './tc-key.js';

export { computePrintMenuLayout } from './print-menu-place.js';

/** The prints that are a line of the list only while a link has them in front. */
const FROM_LINKS = ['drops', 'waves'];
/** The names that are not a print's id with a capital. (The Waves are `fields`: the word `waves` is the Ripples', and every old link has it for them; and the Pinwheels are `wheels`, for `pinwheels` are the planks of old links) */
const NAMES = new Map([['clocks', 'Swirls'], ['drops', 'Commas'], ['fields', 'Waves'], ['waves', 'Ripples'], ['ripples', 'Still ripples'], ['pinwheels', 'Planks'], ['wheels', 'Pinwheels'], ['plane', 'Plain'], ['plain', 'Plain']]);
/** What the page calls a print, or the coat of the Surface that is none. */
export const nameOfPrint = (k) => (k ? NAMES.get(k) ?? k[0].toUpperCase() + k.slice(1) : '');

/** The lines of the list, one to a print. menu: the list; foot: the settings under them, over which a new line goes. */
function createPrintLines({ menu, foot }) {
  const all = () => (menu ? [...menu.querySelectorAll('.print-opt')] : []), shown = () => all().filter((b) => !b.hidden && b.dataset.away !== '1');
  function add(entry) {
    if (!menu || all().some((b) => b.dataset.print === entry)) return;
    const b = document.createElement('button');
    b.className = 'print-opt'; b.type = 'button'; b.setAttribute('role', 'menuitemradio');
    b.dataset.print = entry; b.dataset.more = '1'; b.setAttribute('aria-checked', 'false');
    const chk = document.createElement('span'); chk.className = 'print-chk'; chk.setAttribute('aria-hidden', 'true');
    const nm = document.createElement('span'); nm.className = 'print-name'; nm.textContent = nameOfPrint(entry);
    b.append(chk, nm);
    if (foot && foot.parentElement === menu) menu.insertBefore(b, foot);
    else menu.appendChild(b);
  }
  /**
   * What the surface `m` has to choose from, `selected` ticked. layer: the print that its Shape wears, or ''; whole: the
   * long list. A line is `hidden` where the surface has no picture for its print, and away where the short list leaves it out.
   */
  function show(m, selected, layer, whole) {
    for (const b of all()) {
      const kind = b.dataset.print;
      // A saved link still identifies its current print. Leave no extra choice
      // behind once the visitor switches away (13 Dec 10:08, 15 Dec 14:29).
      if ((kind === 'plane' && !layer) || (kind !== selected && FROM_LINKS.includes(kind))) {
        b.remove();
        continue;
      }
      b.setAttribute('aria-checked', String(kind === selected));
      b.hidden = noPrintOn(m, kind);
      b.dataset.away = !whole && b.dataset.more === '1' && kind !== selected ? '1' : '0';
    }
    // (where the short list stands two to a row, an odd one has its first line over both: page.css)
    const up = shown();
    for (const b of up) b.dataset.wide = !whole && up.length % 2 && b === up[0] ? '1' : '0';
    if (menu) {
      for (const pair of menu.querySelectorAll('.print-pair')) {
        pair.hidden = [...pair.querySelectorAll('.print-opt')].every((b) => b.hidden);
      }
    }
  }
  return { all, shown, add, show };
}

export function createPrintMenuUI(deps) {
  const { $, page, closeViewsNote, hostFoot, getSkipLog, onSetPrint, onList } = deps;
  const printPickBtn = $('print-pick'), printMenuEl = $('print-menu'), printRowsEl = $('print-rows'), printViscEl = $('print-visc');
  const lines = createPrintLines({ menu: printMenuEl, foot: printRowsEl });
  let printMenuOpen = false, whole = false, printTuning = null, formAt = '';
  // (on a phone the list is a drawer of the page, under the bar, as the views' list is)
  const printDrawer = printMenuEl ? createDrawer(printMenuEl, printPickBtn) : null;

  const printOverPicture = () => {
    const slot = $('slot-main');
    if (!slot) return false;
    const a = printMenuEl.getBoundingClientRect(), b = slot.getBoundingClientRect();
    return a.width > 0 && b.width > 0 && a.right > b.left + 1 && a.left < b.right - 1 && a.bottom > b.top + 1 && a.top < b.bottom - 1;
  };
  let back = 0;                                        // (the list is about to be whole again: restPrintTuning)
  /**
   * The list makes way for the picture while a hand is on the slider of `row`, and is whole again as it lets go, with the next of the print's settings at hand (a press that ends anywhere, below; two fingers that rest: restPrintTuning). Under the arrow
   * keys it makes way until they go on to another line. From 8 Dec, when the Jets had one setting, to Wed 30 Dec 2026 the row in hand stayed alone, and a press where the next one had stood shut the list.
   */
  function setPrintTuning(on, row = printViscEl) {
    clearTimeout(back);
    const next = on && printMenuOpen && row && !row.hidden ? row : null;
    if (next === printTuning) return;
    if (next && (printMenuEl.scrollHeight > printMenuEl.clientHeight + 1 || !printOverPicture())) return;
    printTuning?.classList.remove('tuned');
    printTuning = next;
    printTuning?.classList.add('tuned');
    printMenuEl.classList.toggle('tuning', !!next);
  }
  /** Two fingers of a trackpad have come to rest on a slider. Nothing tells whether they are gone, or lifted for the next stroke: the list waits for that a moment, or it flashed up over the picture between two strokes. */
  const restPrintTuning = () => { clearTimeout(back); back = setTimeout(() => setPrintTuning(false), 420); };
  function placePrintMenu() {
    if (!printMenuOpen) return;
    hostFoot();
    printMenuEl.style.maxHeight = '';
    delete printMenuEl.dataset.compact;
    const inPage = printDrawer.inPage(), at = `${whole} ${inPage} ${window.innerWidth}`;
    // (how close its lines stand is chosen as it opens, and kept while it stands there: nothing in it moves under a hand)
    if (at !== formAt) { formAt = at; tightenPrintMenu(printMenuEl, printPickBtn, inPage); }
    if (!inPage) fitPrintMenu(printMenuEl, printPickBtn);       // (a drawer has the height of its rows)
    marksRest(printMenuEl);
  }
  /** What a row of the list has more to set stands over the key that brings it, on a phone (page.css, --unrolls). */
  const isOverKey = () => getComputedStyle(printMenuEl).getPropertyValue('--unrolls').trim() === 'up';
  /** `change` makes a row of the list taller or shorter; row: the one that is now to be seen, or null; key: the one that was pressed for it. */
  function unroll(change, row, key) {
    if (isOverKey()) { changeOver(printMenuEl, key, () => { change(); placePrintMenu(); }); return; }
    const before = printDrawer.inPage() ? printMenuEl.getBoundingClientRect().height : 0;
    change();
    placePrintMenu();
    if (!row) return;
    if (before) printDrawer.open(before);
    else printMenuEl.scrollTop = row.offsetTop;
  }

  const { syncTimeColorKey } = createTcKey({ ...deps, closeLists() { closePrintMenu(false); closeViewsNote(false); } });
  const inList = { ...deps, syncTimeColorKey, list: { isOpen: () => printMenuOpen, place: placePrintMenu, setPrintTuning, restPrintTuning, isTuning: (row) => printTuning === row, unroll } };
  const nozzle = createNozzleRow(inList), visc = createViscosityRow(inList), wells = createWellsRow(inList);
  const cut = createCutRow(inList), jetStyle = createJetStyleRow(inList), fields = createFieldRows(inList);
  const rows = [nozzle, visc, wells, cut, jetStyle, fields];
  const { getMultiscale, setMultiscale } = createMultiscale(deps);

  function listed(kind) {
    if (!PRINTS.includes(kind)) return;
    lines.add(entryOf(kind));
  }
  function syncPrintUI() {
    const m = page.view.m, isBad = !!m && m.kind === 'B';
    if (printPickBtn) {
      printPickBtn.disabled = isBad;
      printPickBtn.title = isBad ? 'Bad orbifold: no pattern print' : 'The pattern drawn: choose another';
    }
    if (isBad) closePrintMenu(false);
    const layer = page.print.surfacePrint;
    if (layer) lines.add('plane');
    showForm();
    for (const r of rows) r.sync();
    syncTimeColorKey();
  }
  /** The lines and the settings that the list has in its form of now. */
  function showForm() {
    const layer = page.print.surfacePrint;
    lines.show(page.view.m, layer === 'plane' ? 'plane' : entryOf(page.print.kind), layer, whole);
    if (printMenuEl) { if (whole) printMenuEl.dataset.all = '1'; else delete printMenuEl.dataset.all; }
    if (printRowsEl) printRowsEl.hidden = !whole;
  }
  const applyPrint = createApplyPrint({ ...deps, listed, syncPrintUI });

  /** Opens the list, the long one where `all`; one that is open takes that form. */
  function openPrintMenu(focusItem = false, all = false) {
    if (!printMenuEl) return;
    const wasOpen = printMenuOpen, begun = wasOpen && printDrawer.inPage() ? printMenuEl.getBoundingClientRect().height : printDrawer.onWay();
    closeViewsNote(false);
    listed(page.print.kind);
    whole = all;
    syncPrintUI();
    // (a rosette with no piece for the fluid has the Scrolls and Draw: its short list would be the print in front alone)
    if (!whole && lines.shown().length < 2) { whole = true; showForm(); }
    printMenuOpen = true;
    printMenuEl.hidden = false;
    // Clamp an upward-opening list at the top edge and a downward-opening one at the bottom edge (2 columns when tight,
    // so the entries at the foot are never clipped).
    printDrawer.plain(); printMenuEl.style.marginBottom = ''; formAt = '';
    placePrintMenu();
    if (printDrawer.inPage()) printDrawer.open(begun);
    printPickBtn.setAttribute('aria-expanded', 'true');
    onList?.();
    if (!wasOpen) getSkipLog()?.recordEvent('print-menu', { to: 'open' });
    if (focusItem) {
      const opts = lines.shown();
      focusQuiet(opts.find((b) => b.getAttribute('aria-checked') === 'true') || opts[0]);
    }
  }
  function closePrintMenu(restoreFocus = false) {
    if (!printMenuOpen) return;
    setPrintTuning(false);
    printMenuOpen = false;
    if (printDrawer.inPage()) printDrawer.shut();
    else { printMenuEl.hidden = true; printMenuEl.style.maxHeight = ''; delete printMenuEl.dataset.compact; }
    printPickBtn.setAttribute('aria-expanded', 'false');
    getSkipLog()?.recordEvent('print-menu', { to: 'close' });
    if (restoreFocus) focusQuiet(printPickBtn);
  }

  /** The keys of the open list: up and down through its lines and the rows under them, Tab from the lines to the rows. */
  function onListKey(ev) {
    const opts = lines.shown(), stops = whole ? [...opts, ...rows.flatMap((r) => r.stops())] : opts;
    const i = stops.indexOf(document.activeElement);
    // (nothing of the key reaches the page, where Home takes the picture home)
    const toStop = (el) => { ev.preventDefault(); ev.stopPropagation(); setPrintTuning(false); el.focus(); };
    if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); closePrintMenu(true); }
    else if (ev.key === 'Tab') {
      const next = ev.shiftKey ? i - 1 : Math.max(opts.length, i + 1);
      if (next >= opts.length && next < stops.length) toStop(stops[next]);
      else closePrintMenu(false);
    }
    else if (ev.key === 'ArrowDown' && stops.length) toStop(stops[(i + 1 + stops.length) % stops.length]);
    else if (ev.key === 'ArrowUp' && stops.length) toStop(stops[(i - 1 + stops.length) % stops.length]);
    else if (ev.target.type === 'range') return;
    else if ((ev.key === 'ArrowRight' || ev.key === 'ArrowLeft') && document.activeElement instanceof Element && document.activeElement.closest('.print-pair')) {
      const pair = [...document.activeElement.closest('.print-pair').querySelectorAll('.print-opt')].filter((o) => opts.includes(o));
      const j = pair.indexOf(document.activeElement);
      if (j >= 0 && pair.length > 1) toStop(pair[(j + (ev.key === 'ArrowRight' ? 1 : -1) + pair.length) % pair.length]);
    }
    else if (ev.key === 'Home' && opts.length) toStop(opts[0]);
    else if (ev.key === 'End' && opts.length) toStop(opts[opts.length - 1]);
  }

  if (printPickBtn && printMenuEl) {
    printPickBtn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      if (printMenuOpen) closePrintMenu(false); else openPrintMenu(true);
    });
    printPickBtn.addEventListener('keydown', (ev) => {
      if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
        ev.preventDefault();
        if (!printMenuOpen) openPrintMenu(true, true);
      }
    });
    const lineAt = (ev) => (ev.target instanceof Element ? ev.target.closest('.print-opt') : null), takeLine = (ev) => {
      const b = lineAt(ev);
      if (!b) return;
      const k = b.dataset.print;
      closePrintMenu(true);
      if (k) onSetPrint(k);
    };
    printMenuEl.addEventListener('click', takeLine);
    holdOpens(printMenuEl, { byFinger: true, can: lineAt, open: takeLine });
    printMenuEl.addEventListener('keydown', onListKey);
    printMenuEl.addEventListener('scroll', () => marksRest(printMenuEl), { passive: true });
  }
  // (a press anywhere else puts the list away. Where the list floats it goes as the press comes down. Where it is a
  //  drawer of the page it goes after a tap, as the views' does (page-views.js), and a drag leaves it: the page moves
  //  as the drawer shuts, by 100 px in Spacesheep's frame on the phone, and a key pressed there must still be under the
  //  finger: the Surface's tab, the views and the (i) lost their press.)
  dismissOutside((ev) => {
    if (!printMenuOpen || !(ev.target instanceof Element) || ev.target.closest('#print-menu') || ev.target.closest('#print-pick')) return null;
    if (printDrawer.inPage()) return { key: onKey(ev.target) };
    closePrintMenu(false);
    return null;
  }, (ev, t) => { if (t.key) afterTap(() => closePrintMenu(false)); else closePrintMenu(false); });
  if (typeof window !== 'undefined') {
    window.addEventListener('resize', placePrintMenu, { passive: true });
    for (const type of ['pointerup', 'pointercancel']) window.addEventListener(type, () => setPrintTuning(false), true);
  }

  return {
    setNozzle: nozzle.setNozzle,
    getViscosity: visc.getViscosity,
    setViscosity: visc.setViscosity,
    getMultiscale,
    setMultiscale,
    syncJetWellsUI: wells.sync,
    setPantsCut: cut.setPantsCut,
    setFieldLook: fields.setFieldLook,
    syncJetStyle: jetStyle.sync,
    syncTimeColorKey,
    listed,
    syncPrintUI,
    openPrintMenu,
    closePrintMenu,
    placePrintMenu,
    applyPrint,
    isPrintMenuOpen: () => printMenuOpen,
    /** Is it, in its long form? */
    isWholeListOpen: () => printMenuOpen && whole,
    isPrintTuning: () => !!printTuning,
    getListed: () => lines.all().map((b) => b.dataset.print),
  };
}

/**
 * What the key of the prints does besides: a hold or a right click opens the long list, and every other card is put away
 * before the list comes. This hears the key in the capture phase, ahead of the list's own listeners above.
 */
export function installPrintKey({ parts: { popups, printMenu }, dom: { $ } }) {
  const key = $('print-pick'), makeWay = () => popups.closePopups('print');
  if (!key) return;
  key.addEventListener('click', makeWay, true);
  key.addEventListener('keydown', (ev) => { if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') makeWay(); }, true);
  holdOpens(key, { can: () => !key.disabled, open: () => { makeWay(); printMenu.openPrintMenu(true, true); } });
}
