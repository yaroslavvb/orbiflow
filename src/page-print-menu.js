// page-print-menu.js — the list of prints and its key: what stands in the list, how it opens and goes, and its arrow
// keys. What a print has of its own to set, at the foot of the list, is print-settings.js.

import { afterTap, createDrawer, dismissOutside, onKey } from './float-place.js';
import { focusQuiet } from './pop-card.js';
import { createApplyPrint } from './print-apply.js';
import { PRINTS, entryOf } from './print-kinds.js';
import { noPrintOn } from './print-on.js';
import { fitPrintMenu } from './print-menu-place.js';
import { holdOpens } from './page-pops.js';
import { createCutRow, createJetStyleRow, createMultiscale, createViscosityRow, createWellsRow } from './print-settings.js';
import { createTcKey } from './tc-key.js';

export { computePrintMenuLayout } from './print-menu-place.js';

/** Display label for a print or surface-coat entry in the Layers menu. */
const LINK_PRINT_LABELS = new Map([['drops', 'Commas'], ['waves', 'Ripples']]);
export function nameOfPrint(k) {
  if (!k) return '';
  return LINK_PRINT_LABELS.get(k) ?? (k === 'plane' || k === 'plain' ? 'Plain' : k === 'ripples' ? 'Still ripples' : k[0].toUpperCase() + k.slice(1));
}

/**
 * The lines of the list, one to a print. menu: the list; foot: its first row of settings, over which a new line goes;
 * quotientName(model): what the layer Quotient is on that surface.
 */
function createPrintLines({ menu, foot, quotientName = () => 'Quotient' }) {
  const all = () => (menu ? [...menu.querySelectorAll('.print-opt')] : []);
  function add(entry) {
    if (!menu || all().some((b) => b.dataset.print === entry)) return;
    const b = document.createElement('button');
    b.className = 'print-opt'; b.type = 'button'; b.setAttribute('role', 'menuitemradio');
    b.dataset.print = entry; b.setAttribute('aria-checked', 'false');
    const chk = document.createElement('span'); chk.className = 'print-chk'; chk.setAttribute('aria-hidden', 'true');
    const nm = document.createElement('span'); nm.className = 'print-name'; nm.textContent = nameOfPrint(entry);
    b.append(chk, nm);
    if (foot && foot.parentElement === menu) menu.insertBefore(b, foot);
    else menu.appendChild(b);
  }
  /** What the surface `m` has to choose from, `selected` ticked. layer: the print that its Shape wears, or ''. */
  function show(m, selected, layer) {
    for (const b of all()) {
      const kind = b.dataset.print;
      // A saved link still identifies its current print. Leave no extra choice
      // behind once the visitor switches away (13 Dec 10:08, 15 Dec 14:29).
      if ((kind === 'plane' && !layer) || (kind !== selected && LINK_PRINT_LABELS.has(kind))) {
        b.remove();
        continue;
      }
      b.setAttribute('aria-checked', String(kind === selected));
      b.hidden = noPrintOn(m, kind);
      // (the Quotient's line is named for what the layer is on this surface: "Fan" where its pieces are copies of
      // one another under no group. His pick of Sun 20 Dec 2026: "The fan stays for the rest, under its own name".)
      if (kind === 'quotient') { const nm = b.querySelector('.print-name'), want = (m && quotientName(m)) || 'Quotient'; if (nm && nm.textContent !== want) nm.textContent = want; }
    }
    if (menu) {
      for (const pair of menu.querySelectorAll('.print-pair')) {
        pair.hidden = [...pair.querySelectorAll('.print-opt')].every((b) => b.hidden);
      }
    }
  }
  return { all, add, show };
}

export function createPrintMenuUI(deps) {
  const { $, page, closeViewsNote, hostFoot, getSkipLog, onSetPrint } = deps;
  const printPickBtn = $('print-pick'), printMenuEl = $('print-menu'), printViscEl = $('print-visc');
  const lines = createPrintLines({ menu: printMenuEl, foot: printViscEl, quotientName: deps.quotientName });
  let printMenuOpen = false, printTuning = null;
  // (on a phone the list is a drawer of the page, under the bar, as the views' list is)
  const printDrawer = printMenuEl ? createDrawer(printMenuEl) : null;

  const printOverPicture = () => {
    const slot = $('slot-main');
    if (!slot) return false;
    const a = printMenuEl.getBoundingClientRect(), b = slot.getBoundingClientRect();
    return a.width > 0 && b.width > 0 && a.right > b.left + 1 && a.left < b.right - 1 && a.bottom > b.top + 1 && a.top < b.bottom - 1;
  };
  function setPrintTuning(on, row = printViscEl) {
    const next = on && printMenuOpen && row && !row.hidden ? row : null;
    if (next === printTuning) return;
    if (next && (printMenuEl.scrollHeight > printMenuEl.clientHeight + 1 || !printOverPicture())) return;
    printTuning?.classList.remove('tuned');
    printTuning = next;
    printTuning?.classList.add('tuned');
    printMenuEl.classList.toggle('tuning', !!next);
  }
  function placePrintMenu() {
    if (!printMenuOpen) return;
    hostFoot();
    printMenuEl.style.maxHeight = '';
    delete printMenuEl.dataset.compact;
    if (!printDrawer.inPage()) fitPrintMenu(printMenuEl, printPickBtn);       // (a drawer has the height of its rows)
  }
  /** `change` makes a row of the list taller or shorter; row: the one that is now to be seen, or null. */
  function unroll(change, row) {
    const before = printDrawer.inPage() ? printMenuEl.getBoundingClientRect().height : 0;
    change();
    placePrintMenu();
    if (!row) return;
    if (before) printDrawer.open(before);
    else printMenuEl.scrollTop = row.offsetTop;
  }

  const inList = { ...deps, list: { isOpen: () => printMenuOpen, place: placePrintMenu, setPrintTuning, isTuning: (row) => printTuning === row, unroll } };
  const visc = createViscosityRow(inList), wells = createWellsRow(inList), cut = createCutRow(inList), jetStyle = createJetStyleRow(inList);
  const rows = [visc, wells, cut, jetStyle];
  const { getMultiscale, setMultiscale } = createMultiscale(deps);
  const { syncTimeColorKey } = createTcKey({ ...deps, closeLists() { closePrintMenu(false); closeViewsNote(false); } });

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
    lines.show(m, layer === 'plane' ? 'plane' : entryOf(page.print.kind), layer);
    for (const r of rows) r.sync();
    syncTimeColorKey();
  }
  const applyPrint = createApplyPrint({ ...deps, listed, syncPrintUI });

  function openPrintMenu(focusItem = false) {
    closeViewsNote(false);
    listed(page.print.kind);
    syncPrintUI();
    printMenuOpen = true;
    const begun = printDrawer.onWay();
    printMenuEl.hidden = false;
    // Clamp an upward-opening list at the top edge and a downward-opening one at the bottom edge (2 columns when tight,
    // so the entries at the foot are never clipped).
    printDrawer.plain(); printMenuEl.style.marginBottom = '';
    placePrintMenu();
    if (printDrawer.inPage()) printDrawer.open(begun);
    printPickBtn.setAttribute('aria-expanded', 'true');
    getSkipLog()?.recordEvent('print-menu', { to: 'open' });
    if (focusItem) {
      const opts = lines.all();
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
    const opts = lines.all().filter((o) => !o.hidden), stops = [...opts, ...rows.flatMap((r) => r.stops())];
    const i = stops.indexOf(document.activeElement);
    const toStop = (el) => { ev.preventDefault(); setPrintTuning(false); el.focus(); };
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
      const pair = [...document.activeElement.closest('.print-pair').querySelectorAll('.print-opt')].filter((o) => !o.hidden);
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
        if (!printMenuOpen) openPrintMenu(true);
      }
    });
    printMenuEl.addEventListener('click', (ev) => {
      const b = ev.target instanceof Element ? ev.target.closest('.print-opt') : null;
      if (!b) return;
      const k = b.dataset.print;
      closePrintMenu(true);
      if (k) onSetPrint(k);
    });
    printMenuEl.addEventListener('keydown', onListKey);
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
  if (typeof window !== 'undefined') window.addEventListener('resize', placePrintMenu, { passive: true });

  return {
    getViscosity: visc.getViscosity,
    setViscosity: visc.setViscosity,
    getMultiscale,
    setMultiscale,
    syncJetWellsUI: wells.sync,
    setPantsCut: cut.setPantsCut,
    syncJetStyle: jetStyle.sync,
    syncTimeColorKey,
    listed,
    syncPrintUI,
    closePrintMenu,
    applyPrint,
    isPrintMenuOpen: () => printMenuOpen,
    isPrintTuning: () => !!printTuning,
    getListed: () => lines.all().map((b) => b.dataset.print),
  };
}

/**
 * A press on the print key opens the prints of the core, a hold or a right click all of them (his note of Sun 20 Dec
 * 2026, 11:41). Every other card is put away before the list comes: this hears the key in the capture phase, ahead of
 * the list's own listeners above.
 */
export function installPrintKey({ parts, dom: { $ } }) {
  const pk = $('print-pick'), pm = $('print-menu');
  if (!pk) return;
  let holdOpen = false;
  pk.addEventListener('click', () => {
    if (pm && !holdOpen) delete pm.dataset.all;
    parts.popups.closePopups('print');
  }, true);
  pk.addEventListener('keydown', (ev) => {
    if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
      if (pm && !holdOpen) delete pm.dataset.all;
      parts.popups.closePopups('print');
    }
  }, true);
  holdOpens(pk, {
    can: () => !pk.disabled,
    open: () => {
      if (!pm) return;
      holdOpen = true;
      pm.dataset.all = '1';
      parts.popups.closePopups('print');
      if (!parts.printMenu.isPrintMenuOpen()) pk.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
      holdOpen = false;
    },
  });
}
