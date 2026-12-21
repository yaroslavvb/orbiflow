// page-print-menu.js — the list of prints, its key, and the settings that a print has of its own.

import { sigText } from './model.js';
import { afterTap, createDrawer, dismissOutside, onKey } from './float-place.js';
import { MULTISCALE_DEFAULT } from './fluid-quality.js';
import { tcSummary } from './tc-open.js';
import { takesTc } from './motifs.js';
import { JETS_VISCOSITY } from './viscosity.js';
import { JET_KICK, JET_TRAILS } from './jet-style.js';
import { wheelSlide } from './wheel-slide.js';
import { hasPants, pantsCutNames } from './pants-cuts.js';
import { dispatchUiNoop, showKeyNote } from './key-note.js';

/**
 * Compute responsive print-menu height clamp and 2-column compact fallback so bottom entries (the Ripples, the Clocks)
 * are never silently clipped off-screen or behind invisible iPadOS scrollbars.
 */
export function computePrintMenuLayout({
  top = 0,
  bottom = 0,
  height = 0,
  scrollHeight = 0,
  clientHeight = 0,
  viewHeight = 0,
  hostFoot = 0,
  opensDown = false,
  canCompact = false,
} = {}) {
  const viewBottom = Math.max(120, viewHeight - Math.max(0, hostFoot) - 6);
  if (height > 0 && top < 4) {
    return { compact: false, maxHeight: Math.max(120, Math.floor(height + top - 4)) };
  }
  if (opensDown && height > 0) {
    const availDown = Math.max(120, Math.floor(viewBottom - top));
    const overflowsVp = bottom > viewBottom;
    const clippedByScroll = scrollHeight > clientHeight + 2;
    if (canCompact && (overflowsVp || clippedByScroll || scrollHeight > availDown)) {
      return { compact: true, maxHeight: null };
    }
    if (overflowsVp) {
      return { compact: false, maxHeight: availDown };
    }
  }
  return { compact: false, maxHeight: null };
}

/** Display label for a print or surface-coat entry in the Layers menu. */
const LINK_PRINT_LABELS = new Map([['drops', 'Commas'], ['waves', 'Ripples']]);
export function nameOfPrint(k) {
  if (!k) return '';
  return LINK_PRINT_LABELS.get(k) ?? (k === 'plane' || k === 'plain' ? 'Plain' : k === 'ripples' ? 'Still ripples' : k[0].toUpperCase() + k.slice(1));
}

export function createPrintMenuUI(deps) {
  const {
    $,
    PRINTS,
    entryOf,
    noPrintOn,
    defaultPrintOf,
    isWoven,
    figured,
    fluidy,
    enginePrint = (k) => k,
    quotientName = () => 'Quotient',
    marksDefault,
    marksOn,
    getFluid,
    getGovernor,
    getFidelity,
    getPageFidelity,
    getSkipLog,
    getPlayCtrl,
    closeViewsNote,
    hostFoot,
    sizeFigures,
    evalKagomeStatus,
    wovenKind,
    paneBuild,
    say,
    address,
    touch,
    request,
    onSetPrint,
    page,
  } = deps;

  const printPickBtn = $('print-pick'), printMenuEl = $('print-menu');
  const printViscEl = $('print-visc'), viscRangeEl = $('visc-range'), viscOutEl = $('visc-out');
  const printWellsEl = $('print-wells'), wellsRangeEl = $('wells-range'), wellsOutEl = $('wells-out'), wellsStopsEl = $('wells-stops');
  const printCutEl = $('print-cut'), cutRangeEl = $('cut-range'), cutOutEl = $('cut-out'), cutStopsEl = $('cut-stops');
  const jetStyleEl = $('jet-style'), jetToggle = $('jet-style-toggle'), jetPanel = $('jet-style-panel');
  const jetKick = $('jet-style-kick'), jetReset = $('jet-style-reset'), jetFresh = $('jet-fresh');
  const jetRanges = ['curl', 'speed', 'kick', 'trail'].map(key => ({
    key, range: $('jet-' + key), out: $('jet-' + key + '-out'),
  }));
  const printTcEl = $('print-tc');

  let jetsViscosity = JETS_VISCOSITY;
  const clampViscosity = (v) => (Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : JETS_VISCOSITY);
  function getViscosity() {
    const fluid = getFluid();
    return fluid && typeof fluid.getViscosity === 'function' ? clampViscosity(fluid.getViscosity()) : jetsViscosity;
  }
  function syncViscosityUI() {
    const v = getViscosity();
    jetsViscosity = v;
    if (viscRangeEl) viscRangeEl.value = String(v);
    if (viscOutEl) viscOutEl.textContent = v.toFixed(2);
  }
  function setViscosity(v, { syncAddr = true } = {}) {
    const n = Number(v);
    if (!Number.isFinite(n)) return getViscosity();
    const next = clampViscosity(n);
    jetsViscosity = next;
    const fluid = getFluid();
    if (fluid && typeof fluid.setViscosity === 'function') fluid.setViscosity(next);
    syncViscosityUI();
    if (syncAddr && page.view.m) touch();
    return next;
  }

  // Space the available configurations evenly. Only the thumb uses an index.
  // The count belongs to the current Jets domain, which can change while the menu is open.
  const showsJets = () => page.print.kind === 'jets' && page.print.surfacePrint !== 'plane' && page.view.m?.kind !== 'B';
  let wellsKey = '';
  function syncJetWellsUI() {
    if (!printWellsEl || !wellsRangeEl) return;
    const info = showsJets() ? getFluid()?.getJetWells?.() : null;
    const hidden = !info || info.counts.length < 2;
    if (hidden && printTuning === printWellsEl) setPrintTuning(false);
    if (printWellsEl.hidden !== hidden) {
      printWellsEl.hidden = hidden;
      if (printMenuOpen) placePrintMenu();
    }
    wellsRangeEl.disabled = hidden;
    if (hidden) return;
    const { counts, count, natural } = info;
    const key = counts.join(',');
    if (key !== wellsKey) {
      wellsKey = key;
      wellsRangeEl.max = String(counts.length - 1);
      wellsStopsEl.replaceChildren(...counts.map((n, i) => {
        const option = document.createElement('option');
        option.value = String(i);
        option.label = String(n);
        return option;
      }));
    }
    wellsRangeEl.value = String(counts.indexOf(count));
    wellsOutEl.textContent = String(count);
    wellsRangeEl.setAttribute('aria-valuetext', count + (count === 1 ? ' dye well' : ' dye wells') + (count === natural ? ' (default)' : ''));
  }

  /**
   * The Pants layer's slider, "Cut": which of the surface's ready-made cuts into pairs of pants the layer shows
   * (pants-cuts.js; his ask of Sat 19 Dec 2026, "extra control (similar to how jets have a control) to let me choose
   * between different pairs of pants"). Its stops are the cuts this surface has just now, the surface's own first. It
   * is there under the Pants where the surface has more than one, and nowhere else: a surface that is one pair of
   * pants, or whose every piece is one, has nothing to choose. The cut belongs to the print (print.cut), is said in
   * the address (`cut`), and changes nothing of the surface: the scissors' cuts, the figure and the sliders stay.
   */
  const showsPants = () => page.print.kind === 'pants' && page.print.surfacePrint !== 'plane' && hasPants(page.view.m);
  const CUT_SAID = { own: 'the surface\'s own', linked: 'neighbours linked', paired: 'neighbours paired', chain: 'one after another', chain2: 'one after another, from the second', cross: 'the first with the third', across: 'across the surface\'s own' };
  let cutKey = '';
  function syncPantsCutUI() {
    if (!printCutEl || !cutRangeEl) return;
    const names = showsPants() ? pantsCutNames(page.view.m) : null;
    const hidden = !names || names.length < 2;
    if (hidden && printTuning === printCutEl) setPrintTuning(false);
    if (printCutEl.hidden !== hidden) {
      printCutEl.hidden = hidden;
      if (printMenuOpen) placePrintMenu();
    }
    cutRangeEl.disabled = hidden;
    if (hidden) return;
    const key = names.join(',');
    if (key !== cutKey) {
      cutKey = key;
      cutRangeEl.max = String(names.length - 1);
      cutStopsEl.replaceChildren(...names.map((name, i) => {
        const option = document.createElement('option');
        option.value = String(i);
        option.label = String(i + 1);
        return option;
      }));
    }
    const at = Math.max(0, names.indexOf(page.print.cut));
    cutRangeEl.value = String(at);
    cutOutEl.textContent = (at + 1) + '/' + names.length;
    cutRangeEl.setAttribute('aria-valuetext', 'cut ' + (at + 1) + ' of ' + names.length + ': ' + (CUT_SAID[names[at]] || names[at]));
  }

  /** Show another of the surface's cuts (by its name; one it has not got leaves the cut as it is). Gives the cut shown. */
  function setPantsCut(name, { commit = true } = {}) {
    const print = page.print, m = page.view.m;
    if (!hasPants(m) || !pantsCutNames(m).includes(name) || name === print.cut) return print.cut;
    getSkipLog()?.recordEvent?.('pantsCut', { from: print.cut, to: name });
    print.cut = name;
    // (the layer's strands are made again for the new cut; the picture does not move, and nothing else is asked)
    page.pane.collarFor = '';
    syncPantsCutUI();
    if (commit) address(); else touch();
    page.pane.dirty2 = true; request();
    return print.cut;
  }

  function showJetPanel(open) {
    setPrintTuning(false);
    jetToggle.setAttribute('aria-expanded', String(open));
    jetPanel.hidden = !open;
  }
  function syncJetStyle() {
    if (!jetStyleEl) return;
    const style = showsJets() ? getFluid()?.getJetStyle?.() : null;
    if (jetStyleEl.hidden !== !style) {
      jetStyleEl.hidden = !style;
      if (!style) showJetPanel(false);
      if (printMenuOpen) placePrintMenu();
    }
    if (!style) return;
    for (const { key, range, out } of jetRanges) {
      const value = style[key];
      if (key === 'trail') {
        range.max = String(JET_TRAILS.length - 1);
        range.value = String(JET_TRAILS.indexOf(value));
        range.setAttribute('aria-valuetext', value ? value + ' seconds' : 'No fading');
        out.textContent = value ? value + 's' : '∞';
      } else {
        range.value = String(value);
        out.textContent = value + (key === 'kick' ? '×' : '');
        if (key === 'kick') range.setAttribute('aria-valuetext', value + ' times');
      }
    }
    jetFresh.checked = style.fresh;
    jetKick.setAttribute('aria-pressed', String(Object.keys(JET_KICK).every(k => style[k] === JET_KICK[k])));
  }
  function changeJetStyle(patch, commit) {
    if (jetStyleEl.hidden) return;
    const fluid = getFluid(), from = fluid.getJetStyle();
    const to = fluid.setJetStyle(patch); // onJetStyle synchronizes every control, including presets.
    if (!to || Object.keys(from).every(k => from[k] === to[k])) return;
    getSkipLog()?.recordEvent?.('jetStyle', { from, to });
    if (commit) address(); else touch();
  }

  // (Multiscale: the page has no box for it since Thu 10 Dec 2026, when "Time + Color" took its place in the list
  // ("replace multiscale checkbox (shoudl be fixed to off by default)"), and no address sets it. The Jets are at one
  // scale. The fluid can still be told otherwise through the page's API, for a comparison: fn.fluid.multiscale(true).)
  let jetsMultiscale = MULTISCALE_DEFAULT;
  function getMultiscale() {
    const fluid = getFluid();
    return fluid && typeof fluid.getMultiscale === 'function' ? fluid.getMultiscale() === true : jetsMultiscale;
  }
  function setMultiscale(on) {
    const next = on === undefined || on === null ? MULTISCALE_DEFAULT : !(on === false || on === 0 || on === '0');
    const was = getMultiscale();
    jetsMultiscale = next;
    const fluid = getFluid();
    if (fluid && typeof fluid.setMultiscale === 'function') fluid.setMultiscale(next);
    const skipLog = getSkipLog();
    if (was !== next && skipLog) skipLog.recordEvent('multiscale', { to: next ? 'on' : 'off' });
    return next;
  }
  /**
   * The key "Time + Color", in the bar before the ⓘ. His notes of Sat 12 Dec 2026, 21:31 ("instead it should show up, as
   * another button ... and use a single icon"), Sun 13 Dec, 08:20 and 12:54, and Mon 14 Dec, 14:24 ("layers, views,
   * colors, and then information"; "the green dot is unnecessary. It attracts too much attention"). Hidden under a print
   * that takes no assignment (keeping its slot in the Pattern bar via page.css so adjacent keys do not shift), and what
   * is on is in its name: "Time + Color: 2 colors · period ÷ 3". (The Scrolls, which stand still, have the colours alone.)
   */
  function syncTimeColorKey() {
    if (!printTcEl) return;
    const kind = page.print.kind, m = page.view.m, still = kind === 'scrolls', on = tcSummary(undefined, !still);
    printTcEl.hidden = (!!m && m.kind === 'B') || !takesTc(kind);
    const why = !printTcEl.hidden && typeof deps.getTcKeyOff === 'function' ? (deps.getTcKeyOff(still) || '') : '';
    const isOpen = typeof deps.isTimeColorOpen === 'function' && !!deps.isTimeColorOpen();
    const off = !!why && !isOpen;
    printTcEl.dataset.none = why ? '1' : '0';
    if (why) printTcEl.dataset.why = why; else delete printTcEl.dataset.why;
    const dis = String(off);
    if (printTcEl.getAttribute('aria-disabled') !== dis) printTcEl.setAttribute('aria-disabled', dis);
    const problem = !printTcEl.hidden ? deps.currentLoopProblem?.() || '' : '';
    const warning = printTcEl.ownerDocument?.getElementById('tc-warning');
    if (warning && warning.textContent !== problem) {
      warning.textContent = problem;
      warning.hidden = !problem;
    }
    const name = (still ? 'Color' : 'Time + Color') + (on ? ': ' + on : why ? ': ' + why : '') + (problem ? '. ' + problem : '');
    if (printTcEl.getAttribute('aria-label') !== name) { printTcEl.setAttribute('aria-label', name); printTcEl.title = name; }
  }

  let printMenuOpen = false;
  let printTuning = null;
  // (on a phone the list is a drawer of the page, under the bar, as the views' list is)
  const printDrawer = printMenuEl ? createDrawer(printMenuEl) : null;
  const printOverPicture = () => {
    const slot = $('slot-main');
    if (!slot || !printMenuEl) return false;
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
    if (printMenuEl) printMenuEl.classList.toggle('tuning', !!next);
  }
  function printOpts() {
    return printMenuEl ? [...printMenuEl.querySelectorAll('.print-opt')] : [];
  }
  // A saved link still identifies its current print. Leave no extra choice
  // behind once the visitor switches away (13 Dec 10:08, 15 Dec 14:29).
  const linkLabels = LINK_PRINT_LABELS;
  function listed(kind) {
    if (!PRINTS.includes(kind)) return;
    addOption(entryOf(kind));
  }
  function addOption(entry) {
    if (printMenuEl && !printOpts().some((b) => b.dataset.print === entry)) {
      const b = document.createElement('button');
      b.className = 'print-opt'; b.type = 'button'; b.setAttribute('role', 'menuitemradio');
      b.dataset.print = entry; b.setAttribute('aria-checked', 'false');
      const chk = document.createElement('span'); chk.className = 'print-chk'; chk.setAttribute('aria-hidden', 'true');
      const nm = document.createElement('span'); nm.className = 'print-name'; nm.textContent = nameOfPrint(entry);
      b.append(chk, nm);
      if (printViscEl && printViscEl.parentElement === printMenuEl) printMenuEl.insertBefore(b, printViscEl);
      else printMenuEl.appendChild(b);
    }
  }
  function syncPrintUI() {
    const m = page.view.m;
    const print = page.print;
    const isBad = !!m && m.kind === 'B';
    if (printPickBtn) {
      printPickBtn.disabled = isBad;
      printPickBtn.title = isBad ? 'Bad orbifold: no pattern print' : 'The pattern drawn: choose another';
    }
    if (isBad) closePrintMenu(false);
    const layer = print.surfacePrint;
    if (layer) addOption('plane');
    const selected = layer === 'plane' ? 'plane' : entryOf(print.kind);
    for (const b of printOpts()) {
      const kind = b.dataset.print;
      if ((kind === 'plane' && !layer) || (kind !== selected && linkLabels.has(kind))) {
        b.remove();
        continue;
      }
      b.setAttribute('aria-checked', String(kind === selected));
      b.hidden = noPrintOn(m, kind);
      // (the Quotient's line is named for what the layer is on this surface: "Fan" where its pieces are copies of
      // one another under no group. His pick of Sun 20 Dec 2026: "The fan stays for the rest, under its own name".)
      if (kind === 'quotient') { const nm = b.querySelector('.print-name'), want = (m && quotientName(m)) || 'Quotient'; if (nm && nm.textContent !== want) nm.textContent = want; }
    }
    if (printMenuEl) {
      for (const pair of printMenuEl.querySelectorAll('.print-pair')) {
        pair.hidden = [...pair.querySelectorAll('.print-opt')].every((b) => b.hidden);
      }
    }
    if (printViscEl) {
      printViscEl.hidden = isBad || selected !== 'jets';
      syncViscosityUI();
    }
    syncJetWellsUI();
    syncPantsCutUI();
    syncJetStyle();
    syncTimeColorKey();
  }
  function placePrintMenu() {
    if (!printMenuOpen || !printMenuEl) return;
    if (typeof hostFoot === 'function') hostFoot();
    printMenuEl.style.maxHeight = '';
    delete printMenuEl.dataset.compact;
    if (printDrawer.inPage()) return;                        // (a drawer has the height of its rows)
    const cs = typeof getComputedStyle === 'function' ? getComputedStyle(printMenuEl) : null;
    const hostFootPx = typeof getComputedStyle === 'function' && typeof document !== 'undefined'
      ? (parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--host-foot')) || 0)
      : 0;
    const box = printMenuEl.getBoundingClientRect();
    const pickBox = printPickBtn ? printPickBtn.getBoundingClientRect() : null;
    const opensDown = (pickBox && pickBox.height > 0)
      ? (box.top >= pickBox.top - 4)
      : (!!cs && cs.bottom === 'auto' && cs.top !== 'auto');
    const layout = computePrintMenuLayout({
      top: box.top,
      bottom: box.bottom,
      height: box.height,
      scrollHeight: printMenuEl.scrollHeight,
      clientHeight: printMenuEl.clientHeight,
      viewHeight: typeof window !== 'undefined' ? window.innerHeight : 0,
      hostFoot: hostFootPx,
      opensDown,
      canCompact: opensDown && ((printMenuEl.parentElement && printMenuEl.parentElement.clientWidth) || 0) >= 260,
    });
    if (layout.compact) {
      printMenuEl.dataset.compact = '1';
      const box2 = printMenuEl.getBoundingClientRect();
      const layout2 = computePrintMenuLayout({
        top: box2.top,
        bottom: box2.bottom,
        height: box2.height,
        scrollHeight: printMenuEl.scrollHeight,
        clientHeight: printMenuEl.clientHeight,
        viewHeight: typeof window !== 'undefined' ? window.innerHeight : 0,
        hostFoot: hostFootPx,
        opensDown,
        canCompact: false,
      });
      if (layout2.maxHeight !== null) printMenuEl.style.maxHeight = `${layout2.maxHeight}px`;
    } else if (layout.maxHeight !== null) {
      printMenuEl.style.maxHeight = `${layout.maxHeight}px`;
    }
  }
  function openPrintMenu(focusItem = false) {
    if (!printMenuEl || !printPickBtn) return;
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
    const skipLog = getSkipLog();
    if (skipLog) skipLog.recordEvent('print-menu', { to: 'open' });
    if (focusItem) {
      const opts = printOpts();
      const cur = opts.find((b) => b.getAttribute('aria-checked') === 'true') || opts[0];
      if (cur) { try { cur.focus({ preventScroll: true }); } catch { /* older browser */ } }
    }
  }
  function closePrintMenu(restoreFocus = false) {
    if (!printMenuOpen) return;
    setPrintTuning(false);
    printMenuOpen = false;
    if (printMenuEl && printDrawer.inPage()) printDrawer.shut();
    else if (printMenuEl) { printMenuEl.hidden = true; printMenuEl.style.maxHeight = ''; delete printMenuEl.dataset.compact; }
    if (printPickBtn) printPickBtn.setAttribute('aria-expanded', 'false');
    const skipLog = getSkipLog();
    if (skipLog) skipLog.recordEvent('print-menu', { to: 'close' });
    if (restoreFocus && printPickBtn) { try { printPickBtn.focus({ preventScroll: true }); } catch { /* older browser */ } }
  }
  function applyPrint(kind, exact = false, { explicit = true, quiet = false } = {}) {
    if (!PRINTS.includes(kind)) return false;
    const m = page.view.m;
    const print = page.print;
    const fluid = getFluid();
    const governor = getGovernor();
    const fidelity = getFidelity();
    const pageFidelity = getPageFidelity();
    fidelity.suppress(450);
    if (explicit) page.choice.printWant = entryOf(kind);
    pageFidelity.endStreak();
    if (typeof governor.resetForSwitch === 'function') governor.resetForSwitch();
    governor.resetWindow();
    governor.suppressMotionAdaptation(1500);
    const wasFluid = fluidy(), jetsWere = !marksDefault();
    if (noPrintOn(m, kind)) kind = defaultPrintOf(m);
    else if (isWoven(kind) && !exact) kind = wovenKind();
    print.kind = kind;
    if (figured(kind)) sizeFigures(true);
    if (kind === 'kagome') evalKagomeStatus(true);
    listed(kind);
    syncPrintUI();
    page.pane.collarFor = '';
    const isNowFluid = fluid.applyOnPrintChange(enginePrint(kind), wasFluid);
    getPlayCtrl().syncAnimPause?.();
    if (!jetsWere && !marksDefault() && marksOn()) { page.choice.marksHis = false; page.pane.scStale = true; }
    getPlayCtrl().refreshSpeed();
    say();
    if (!isNowFluid) paneBuild(false, true);
    if (!quiet) address();
    page.pane.dirty2 = true; request();
    return true;
  }

  const dispatchPrint = (k) => (onSetPrint ? onSetPrint(k) : applyPrint(k));
  if (printTcEl) printTcEl.addEventListener('click', () => {
    closePrintMenu(false); closeViewsNote(false);
    const isOpen = typeof deps.isTimeColorOpen === 'function' && !!deps.isTimeColorOpen();
    if (!isOpen && printTcEl.dataset.none === '1') {
      showKeyNote(printTcEl, printTcEl.dataset.why || 'No offsets here');
      const m = page.view.m;
      dispatchUiNoop('print-tc', m ? sigText(m) : '', 'none');
      return;
    }
    if (deps.toggleTimeColor) deps.toggleTimeColor();
  });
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
      if (k) dispatchPrint(k);
    });
    const viscStop = () => !!viscRangeEl && !!printViscEl && !printViscEl.hidden;
    const toStop = (el) => { setPrintTuning(false); el.focus(); };
    printMenuEl.addEventListener('keydown', (ev) => {
      const opts = printOpts().filter((o) => !o.hidden), stops = [...opts, ...(viscStop() ? [viscRangeEl] : [])];
      if (wellsRangeEl && !wellsRangeEl.disabled) stops.push(wellsRangeEl);
      if (cutRangeEl && !cutRangeEl.disabled) stops.push(cutRangeEl);
      if (jetStyleEl && !jetStyleEl.hidden) {
        stops.push(jetToggle);
        if (!jetPanel.hidden) stops.push(jetKick, jetReset, ...jetRanges.map(o => o.range), jetFresh);
      }
      const i = stops.indexOf(document.activeElement);
      if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); closePrintMenu(true); }
      else if (ev.key === 'Tab') {
        const next = ev.shiftKey ? i - 1 : Math.max(opts.length, i + 1);
        if (next >= opts.length && next < stops.length) { ev.preventDefault(); toStop(stops[next]); }
        else closePrintMenu(false);
      }
      else if (ev.key === 'ArrowDown' && stops.length) { ev.preventDefault(); toStop(stops[(i + 1 + stops.length) % stops.length]); }
      else if (ev.key === 'ArrowUp' && stops.length) { ev.preventDefault(); toStop(stops[(i - 1 + stops.length) % stops.length]); }
      else if (ev.target.type === 'range') return;
      else if ((ev.key === 'ArrowRight' || ev.key === 'ArrowLeft') && document.activeElement instanceof Element && document.activeElement.closest('.print-pair')) {
        const pair = [...document.activeElement.closest('.print-pair').querySelectorAll('.print-opt')].filter((o) => !o.hidden);
        const j = pair.indexOf(document.activeElement);
        if (j >= 0 && pair.length > 1) { ev.preventDefault(); toStop(pair[(j + (ev.key === 'ArrowRight' ? 1 : -1) + pair.length) % pair.length]); }
      }
      else if (ev.key === 'Home' && opts.length) { ev.preventDefault(); toStop(opts[0]); }
      else if (ev.key === 'End' && opts.length) { ev.preventDefault(); toStop(opts[opts.length - 1]); }
    });
    if (viscRangeEl) {
      const onVisc = (commit) => {
        const prevV = getViscosity();
        if (!commit) setPrintTuning(true);
        const nextV = setViscosity(Number(viscRangeEl.value), { syncAddr: !commit });
        const skipLog = getSkipLog();
        if (skipLog) skipLog.recordViscosity(prevV, nextV);
        if (commit) address();
      };
      viscRangeEl.addEventListener('pointerdown', () => setPrintTuning(true));
      wheelSlide(viscRangeEl, { over: printViscEl || viscRangeEl, onStart: () => setPrintTuning(true) });
      viscRangeEl.addEventListener('input', () => onVisc(false));
      viscRangeEl.addEventListener('change', () => onVisc(true));
    }
    if (wellsRangeEl) {
      const tuneWells = () => setPrintTuning(true, printWellsEl);
      wellsRangeEl.addEventListener('pointerdown', tuneWells);
      wheelSlide(wellsRangeEl, { over: printWellsEl, onStart: tuneWells });
      wellsRangeEl.addEventListener('input', () => {
        const fluid = getFluid(), info = fluid?.getJetWells?.();
        const count = info?.counts[Number(wellsRangeEl.value)];
        if (wellsRangeEl.disabled || count === undefined || count === info.count) return;
        tuneWells();
        const result = fluid.setJetWells(count);
        if (result && result.count !== info.count) getSkipLog()?.recordEvent?.('wells', { from: info.count, to: result.count });
        syncJetWellsUI();
        touch();
      });
      wellsRangeEl.addEventListener('change', () => address());
    }
    if (cutRangeEl) {
      const tuneCut = () => setPrintTuning(true, printCutEl);
      cutRangeEl.addEventListener('pointerdown', tuneCut);
      wheelSlide(cutRangeEl, { over: printCutEl, onStart: tuneCut });
      cutRangeEl.addEventListener('input', () => {
        const name = cutRangeEl.disabled ? undefined : pantsCutNames(page.view.m)[Number(cutRangeEl.value)];
        if (name === undefined || name === page.print.cut) return;
        tuneCut();
        setPantsCut(name, { commit: false });
      });
      cutRangeEl.addEventListener('change', () => address());
    }
    if (jetStyleEl) {
      jetToggle.addEventListener('click', () => {
        const open = jetPanel.hidden;
        const before = printDrawer.inPage() ? printMenuEl.getBoundingClientRect().height : 0;
        showJetPanel(open);
        placePrintMenu();
        if (open && before) printDrawer.open(before);
        else if (open) printMenuEl.scrollTop = jetStyleEl.offsetTop;
      });
      jetKick.addEventListener('click', () => changeJetStyle('kick', true));
      jetReset.addEventListener('click', () => changeJetStyle('reset', true));
      jetFresh.addEventListener('change', () => changeJetStyle({ fresh: jetFresh.checked }, true));
      // Keep the related controls together while tuning over the picture.
      const tuneStyle = () => setPrintTuning(true, jetStyleEl);
      for (const { key, range } of jetRanges) {
        wheelSlide(range, { over: range.parentElement, onStart: tuneStyle });
        range.addEventListener('pointerdown', tuneStyle);
        range.addEventListener('input', () => {
          tuneStyle();
          const value = Number(range.value);
          changeJetStyle({ [key]: key === 'trail' ? JET_TRAILS[value] : value }, false);
        });
        range.addEventListener('change', () => address());
      }
    }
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
    getViscosity,
    setViscosity,
    getMultiscale,
    setMultiscale,
    syncJetWellsUI,
    syncPantsCutUI,
    setPantsCut,
    syncJetStyle,
    syncTimeColorKey,
    listed,
    syncPrintUI,
    openPrintMenu,
    closePrintMenu,
    applyPrint,
    isPrintMenuOpen: () => printMenuOpen,
    isPrintTuning: () => !!printTuning,
    getListed: () => (printMenuEl ? printOpts().map((b) => b.dataset.print) : []),
  };
}
