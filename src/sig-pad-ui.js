// sig-pad-ui.js — the pad of signs under the field of a signature, on a touch screen: its keys, when it is up, and the
// press elsewhere that puts it away. What a key does to the text is sig-pad.js.

import { barMoved, onKey } from './float-place.js';
import { holdOpens } from './page-pops.js';
import { PAD_MAX, PAD_ROWS, padKey, padPress } from './sig-pad.js';

/** Held, Delete takes a sign so often, ms. */
const RUN_MS = 50;

/** The caret of the field, or the ends of what is selected in it. */
export function caretTo(field, from, to = from) {
  try { field.setSelectionRange(from, to); } catch { /* a field that has no caret */ }
}

/** Another text in the field, told as if it had been typed. */
export function typeInto(field, text, caret) {
  field.value = text;
  caretTo(field, caret);
  field.dispatchEvent(new Event('input', { bubbles: true }));
}

const svg = (d) => `<svg viewBox="0 0 20 20" width="22" height="22" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const ART = {
  back: svg('<path d="M7.2 5h8.3A1.5 1.5 0 0 1 17 6.5v7a1.5 1.5 0 0 1-1.5 1.5H7.2L3 10z"/><path d="M9.6 8l4 4M13.6 8l-4 4"/>'),
  kbd: svg('<rect x="2.5" y="5" width="15" height="10" rx="2"/><path d="M5.6 8h.01M8.5 8h.01M11.5 8h.01M14.4 8h.01M5.6 10.4h.01M14.4 10.4h.01M8 12.5h4"/>'),
  done: svg('<path d="M4.5 10.5l3.5 3.5 7.5-8"/>'),
};
function drawKeys(pad) {
  PAD_ROWS.forEach((row, i) => {
    const r = document.createElement('div');
    r.className = 'sig-row'; r.dataset.row = String(i);
    for (const k of row) {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'sig-key'; b.dataset.pad = k.id; b.dataset.kind = k.kind; b.tabIndex = -1; b.setAttribute('aria-label', k.say);
      if (ART[k.id]) b.innerHTML = ART[k.id]; else b.textContent = k.show;
      r.append(b);
    }
    pad.append(r);
  });
}

/**
 * The pad, for `field`: it stands in for the system's keyboard where the hand is a finger's. Gives
 *   isPassing()       the field loses the focus, or gets it, by the pad's own doing
 *   takesBack(ev)     a press on the pad took the focus from the field (its blur, `ev`), and gives it back
 *   left()            the field was left
 */
export function createSigPad({ $, field, hostFoot }) {
  const pad = $('sig-pad'), coarse = typeof window.matchMedia === 'function' ? window.matchMedia('(pointer: coarse)') : null;
  let sysKeys = false, passing = false, padDown = -Infinity;
  const touchy = () => !!pad && !!coarse && coarse.matches;
  const syncKeys = () => { if (pad) field.setAttribute('inputmode', touchy() && !sysKeys ? 'none' : 'text'); };
  const showPad = (on) => { if (!pad || (on && document.activeElement !== field) || pad.hidden === !on) return; if (on) hostFoot(); pad.hidden = !on; barMoved(); };
  const refocus = () => { passing = true; try { field.focus({ preventScroll: true }); } catch { field.focus(); } passing = false; };
  const endPad = () => { showPad(false); if (sysKeys) { sysKeys = false; syncKeys(); } };
  const leaveField = () => { padDown = -Infinity; if (document.activeElement === field) field.blur(); else endPad(); };
  // Where the pad stands in the column the bar of tabs is under it, and goes up by the pad's height as the pad shuts. So
  // a press that shuts it is let reach its key first: shut as the finger lifted, the pad took the tabs, the prints and
  // the (i) from under it, and the press was lost. (`padWaits`: such a press is on its way; `padOwed`: the pad is to shut
  // at its end.)
  let padWaits = 0, padOwed = false;
  const padGoes = () => { clearTimeout(padWaits); padWaits = 0; if (padOwed) { padOwed = false; leaveField(); } };

  /** What the key `id` makes of the name, at the caret. */
  const pressed = (id) => padPress({ text: field.value, start: field.selectionStart, end: field.selectionEnd }, id, field.maxLength > 0 ? field.maxLength : PAD_MAX);
  /**
   * Held down, Delete goes on, sign after sign, as on any keyboard: that is the way to quite another name, now that a sign is added to the one that is there. The page is told when it is let go, or when nothing is left: no surface
   * is opened for what the name is on the way.
   */
  function runsBack(key) {
    let run = 0;
    const end = () => { if (!run) return; clearInterval(run); run = 0; typeInto(field, field.value, field.selectionStart); };
    const take = () => { const r = pressed('back'); if (!r.did) { end(); return; } field.value = r.text; caretTo(field, r.caret); };
    holdOpens(key, { open: () => { if (document.activeElement !== field) refocus(); run = setInterval(take, RUN_MS); take(); } });
    for (const type of ['pointerup', 'pointercancel']) window.addEventListener(type, end, true);
  }
  function pressesOnKeys() {
    pad.addEventListener('pointerdown', (ev) => { padDown = performance.now(); ev.preventDefault(); });
    pad.addEventListener('mousedown', (ev) => ev.preventDefault());
    pad.addEventListener('click', (ev) => {
      const b = ev.target instanceof Element ? ev.target.closest('.sig-key') : null, k = b ? padKey(b.dataset.pad) : null;
      if (!k) return;
      if (k.kind === 'done') { leaveField(); return; }
      if (k.kind === 'kbd') {
        sysKeys = true; showPad(false);
        passing = true; field.blur(); passing = false;
        syncKeys();
        refocus();
        return;
      }
      if (document.activeElement !== field) refocus();
      const r = pressed(k.id);
      if (r.did) typeInto(field, r.text, r.caret);
    });
    runsBack(pad.querySelector('[data-pad="back"]'));
  }
  /**
   * The pad shows only while the signature field has focus (his note of Mon 14 Dec 2026, 20:55): any press, drag,
   * pinch or scroll outside the field and pad blurs the field and dismisses the pad while letting the action proceed.
   * Only a press on a key directly below a static column pad waits for its click so the key does not jump away first.
   */
  function pressesElsewhere() {
    document.addEventListener('pointerdown', (ev) => {
      if (!(ev.target instanceof Element)) return;
      const inField = ev.target === field || (!!ev.target.closest('.custom-field') && !ev.target.closest('#famous-key'));
      if (ev.target.closest('#sig-pad') || inField) { clearTimeout(padWaits); padWaits = 0; padOwed = false; return; }
      if (pad.hidden) {
        if (document.activeElement === field) leaveField();
        return;
      }
      if (onKey(ev.target) && getComputedStyle(pad).position === 'static') {
        padOwed = true;
        clearTimeout(padWaits); padWaits = setTimeout(padGoes, 4000);
        return;
      }
      clearTimeout(padWaits); padWaits = 0; padOwed = false;
      leaveField();
    }, true);
    document.addEventListener('pointerup', () => {
      if (!padWaits) return;
      clearTimeout(padWaits); padWaits = setTimeout(padGoes, 400);   // (its click comes after this, and may not come)
    }, true);
    document.addEventListener('click', () => { if (padWaits) { clearTimeout(padWaits); padWaits = setTimeout(padGoes, 0); } }, true);
    document.addEventListener('pointercancel', () => { if (padWaits) padGoes(); }, true);
    document.addEventListener('wheel', (ev) => {
      if (pad.hidden && document.activeElement !== field) return;
      if (ev.target instanceof Element && (ev.target.closest('#sig-pad') || ev.target === field)) return;
      clearTimeout(padWaits); padWaits = 0; padOwed = false;
      leaveField();
    }, { capture: true, passive: true });
  }

  if (pad) {
    drawKeys(pad);
    pressesOnKeys();
    field.addEventListener('click', () => { if (touchy() && !sysKeys && document.activeElement === field) showPad(true); });
    pressesElsewhere();
    if (coarse) { try { coarse.addEventListener('change', () => { if (!touchy()) showPad(false); syncKeys(); }); } catch { /* an older browser */ } }
    syncKeys();
  }

  return {
    isPassing: () => passing,
    takesBack(ev) {
      if (!pad || pad.hidden || !(performance.now() - padDown < 600) || (ev.relatedTarget && !pad.contains(ev.relatedTarget))) return false;
      setTimeout(() => { if (!pad.hidden && document.activeElement !== field) refocus(); }, 0);
      return true;
    },
    left() { if (padWaits) padOwed = true; else endPad(); },
  };
}
