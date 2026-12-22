// key-note.js — a press that does nothing says why: a few words beside its key, and an event for the meters.

import { boxOf, keysInSight, noteSpot, putAt, roomOf } from './float-place.js';
import { sigText } from './model.js';

export function dispatchUiNoop(control, sig = '', reason = 'noop') {
  if (typeof window === 'undefined' || typeof window.dispatchEvent !== 'function' || typeof CustomEvent !== 'function') return;
  window.dispatchEvent(new CustomEvent('orbiflow:ui-noop', { detail: { control: String(control || ''), sig: String(sig || ''), reason: String(reason || 'noop') } }));
}

/** The same, for the page's own record of such presses, with the signature of the surface that is up as its address gives it. */
export function noopOn(page, control, reason) {
  let sig = '';
  try { const m = page.view.m; sig = m ? sigText(m) : ''; } catch { /* (none to give) */ }
  dispatchUiNoop(control, sig, reason);
}

let sharedKeyNoteEl = null, sharedKeyNoteTimer = 0;
/** A few words beside a key, for the two seconds they take to read: why a press did nothing (float-place.js, noteSpot). */
export function showKeyNote(btn, text, ms = 2200) {
  if (!btn || typeof document === 'undefined') return;
  if (!sharedKeyNoteEl || !sharedKeyNoteEl.isConnected) {
    sharedKeyNoteEl = document.createElement('div');
    sharedKeyNoteEl.className = 'key-note';
    sharedKeyNoteEl.id = 'key-note';
    sharedKeyNoteEl.setAttribute('role', 'status');
    sharedKeyNoteEl.setAttribute('aria-live', 'polite');
    document.body.append(sharedKeyNoteEl);
  }
  sharedKeyNoteEl.textContent = text;
  putAt(sharedKeyNoteEl, noteSpot({ key: boxOf(btn), w: sharedKeyNoteEl.offsetWidth, h: sharedKeyNoteEl.offsetHeight, win: roomOf(document), keys: keysInSight(document) }));
  sharedKeyNoteEl.dataset.on = '0';
  void sharedKeyNoteEl.offsetWidth;
  sharedKeyNoteEl.dataset.on = '1';
  clearTimeout(sharedKeyNoteTimer);
  sharedKeyNoteTimer = setTimeout(() => { if (sharedKeyNoteEl) sharedKeyNoteEl.dataset.on = '0'; }, ms);
}
