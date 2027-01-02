// pop-card.js — what the cards and lists that open at a key of the bar have in common: Play's paths (path-pop.js) and
// Reload's places (centre-pop.js) are one card with two contents. Here are its frame (up or away, its key, Escape, the bar
// it stands under), which the card at the cost has too (sig-cost.js), the line of a list that a hand is on, the arrow keys in a list, and the few things that they draw.

import { watchBar } from './float-place.js';
import { genChipEl } from './gen-chip.js';
import { placeIcon } from './gen-names.js';

/** The keyboard goes to `el`, and the page does not scroll for it. */
export const focusQuiet = (el) => { if (!el) return; try { el.focus({ preventScroll: true }); } catch { /* an older browser: no matter */ } };

/**
 * The frame of a card: whether it is up, what its key says of that, and what it hears while it is up. `place()` puts it
 * where it stands (none where its styles do), `close(back)` shuts it (back: the keyboard goes back to its key) and `keys(ev)` hears every key but
 * Escape. A card opens and shuts in an order of its own, with steps of its own between these.
 */
export function createPopFrame({ pop, key, place = () => {}, close, keys = null, onOpen = null, onClose = null }) {
  let open = false, stopBar = null;
  // (Escape shuts it wherever the keyboard is: a key of the card that went gray leaves it on the page)
  const heard = (ev) => {
    if (!open) return;
    if (ev.key === 'Escape') { close(true); ev.preventDefault(); ev.stopPropagation(); return; }
    if (keys) keys(ev);
  };
  return {
    isOpen: () => open,
    show() {
      // (the other cards go first: what is up when the card is placed is what stays up beside it)
      if (onOpen) onOpen();
      open = true; pop.hidden = false;
      if (key) key.setAttribute('aria-expanded', 'true');
    },
    listen() {
      pop.ownerDocument.addEventListener('keydown', heard, true);
      stopBar = watchBar(pop.ownerDocument, place);
    },
    hide() { open = false; pop.hidden = true; },
    unlisten() {
      if (key) key.setAttribute('aria-expanded', 'false');
      pop.ownerDocument.removeEventListener('keydown', heard, true);
      if (stopBar) { stopBar(); stopBar = null; }
    },
    left(back) {
      if (back) focusQuiet(key);
      if (onClose) onClose();
    },
  };
}

/**
 * The line of a list that a hand is on: a mouse or a Pencil held over it, or the keyboard on it, so that the page can
 * light it over the picture. `onLine(value)` is told once for each change, null where there is none. A finger has no
 * hover: its press chooses. The keyboard's line stays lit while a mouse goes elsewhere, and the focus that a press, or
 * the card itself, gives a line lights nothing.
 * list: what holds the lines; line: their selector; on: what the hands are heard on, the list or the card round it.
 */
export function watchLines(list, line, { on = list, isOpen, valueOf, onLine }) {
  let at = null, by = '', pressing = false;
  const set = (value, kind) => {
    if (value === at) { if (at !== null) by = kind; return; }
    at = value;
    by = value === null ? '' : kind;
    onLine(value);
  };
  const off = () => set(null, '');
  const offByHand = () => { if (by !== 'key') off(); };
  const lineOf = (el) => { const b = el instanceof Element ? el.closest(line) : null; return b && list.contains(b) ? b : null; };
  const hover = (ev) => {
    if (!isOpen() || ev.buttons || (ev.pointerType !== 'mouse' && ev.pointerType !== 'pen')) return;
    const b = lineOf(ev.target);
    if (b) set(valueOf(b), ev.pointerType); else offByHand();
  };
  on.addEventListener('pointerdown', (ev) => { pressing = true; if (ev.pointerType === 'touch') off(); }, true);
  on.addEventListener('pointerup', () => { setTimeout(() => { pressing = false; }, 0); }, true);
  on.addEventListener('pointercancel', () => { pressing = false; offByHand(); }, true);
  on.addEventListener('pointerover', hover);
  on.addEventListener('pointermove', hover);
  on.addEventListener('pointerleave', offByHand);
  on.addEventListener('focusin', (ev) => { if (!isOpen() || pressing) return; const b = lineOf(ev.target); if (b) set(valueOf(b), 'key'); });
  on.addEventListener('focusout', (ev) => { if (by === 'key' && !lineOf(ev.relatedTarget)) off(); });
  return {
    at: () => at,
    lineOf,
    off,
    /** The press has come up as a click. */
    pressed() { pressing = false; },
    /** What the card itself does with the keyboard, which is no hand on a line. */
    quietly(fn) { pressing = true; fn(); pressing = false; },
  };
}

/** Which way along a row or a list an arrow key goes: 1 on, -1 back, 0 for any other key. */
export const arrowStep = (ev) => (ev.key === 'ArrowRight' || ev.key === 'ArrowDown' ? 1 : ev.key === 'ArrowLeft' || ev.key === 'ArrowUp' ? -1 : 0);

/**
 * The keys of a list of choices: an arrow goes to the next line or the last one before it, round the ends; Home and End
 * to the first and the last. `go(line)` is given the one the key names. Nothing of the key reaches the page, whose own
 * arrows slide the picture.
 */
export function walkList(ev, lines, go) {
  const i = lines.indexOf(document.activeElement), n = lines.length, d = arrowStep(ev);
  let to = 0;
  if (d) to = d < 0 && i < 0 ? n - 1 : i + d;
  else if (ev.key === 'End') to = n - 1;
  else if (ev.key !== 'Home') return;
  ev.preventDefault(); ev.stopPropagation();
  if (n) go(lines[((to % n) + n) % n]);
}

/** A named place's one chip (gen-chip.js): its mark and its name, as Play's list and Time + Color show its generator. */
export const placeChip = (doc, pt) => genChipEl(doc, { label: pt.label, parts: [{ text: pt.label, color: pt.color || null }], icon: placeIcon(pt) });

const NS = 'http://www.w3.org/2000/svg';
/** A piece of a dial. */
export function svgEl(doc, name, attrs = {}) {
  const e = doc.createElementNS(NS, name);
  for (const k in attrs) e.setAttribute(k, attrs[k]);
  return e;
}
/** Where a hand is from the middle of a dial, in the screen's own sense (y down). */
export function fromMiddle(dial, ev) {
  const b = dial.getBoundingClientRect();
  return { x: ev.clientX - (b.left + b.width / 2), y: ev.clientY - (b.top + b.height / 2) };
}
/** The dial keeps the hand that turns it, wherever the hand goes. */
export function keepHand(dial, ev) {
  try { dial.setPointerCapture(ev.pointerId); } catch { /* (no capture: the move is read while over the dial) */ }
}

/** Every word a card shows, on one line. */
export const wordsOf = (pop) => (pop.textContent || '').replace(/\s+/g, ' ').trim();
