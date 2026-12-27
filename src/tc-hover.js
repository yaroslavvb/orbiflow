// tc-hover.js — which generator Time + Color's card (tc-ui.js) draws over the picture: the one whose row a mouse or a
// Pencil is over or the keyboard is in, the one whose value was just tapped, or else the one whose name was pressed.

const LINE_MS = 2600;  // (how long a finger or Pencil tap shows a generator)

/** The generator whose row holds `el`, as its number, or -1. */
export const rowOf = (el) => { const r = el instanceof Element ? el.closest('.tc-gen') : null; return r ? Number(r.dataset.gen) : -1; };
/** `el` is in what a row sets, and not on the generator's name. */
const onValue = (el) => !!el.closest('.tc-chips, .tc-perm-strip, .tc-ways, input');
const finger = (t) => t === 'touch' || t === 'pen';

/**
 * pop: the card; isOpen(): it is up; view(): what it shows (tc-look.js); overlay: tc-over.js's, or null;
 * render(force): the card is written again. It hears the card's clicks after the card itself: made after the card's own
 * listener is on.
 */
export function createTcHover({ pop, isOpen, view, overlay, render }) {
  let hover = -1, pinned = -1, lineTimer = 0, pinTimer = 0;
  // His note of Sat 12 Dec, 18:15: a Pencil can hover like a mouse. In contact it still taps like a
  // finger (Fri 11 Dec, 20:49). A tap also sends pointerover, and replacing the rows can send a new
  // mouse pointerover at the Pencil's last position. Only movement with the tip up starts pen hover.
  let hoverBy = '', lastInput = 'mouse';

  /** The generator under the pointer (or the one a tap pinned) is drawn over the picture. */
  function show() {
    if (!overlay) return;
    const v = view(), g = v && v.gens[hover >= 0 ? hover : pinned];
    if (isOpen() && g && v.base) overlay.show(g.M); else overlay.hide();
  }
  function preview(i, by) {
    hoverBy = by;
    if (i !== hover) { hover = i; show(); }
  }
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
    if (!isOpen() || ev.buttons || (ev.pointerType !== 'mouse' && ev.pointerType !== 'pen')) return;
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
  window.addEventListener('pointerdown', sawDown, true); window.addEventListener('pointermove', sawMove, true);
  window.addEventListener('blur', leave); window.addEventListener('keydown', sawKey, true);
  // A tap on a value need not focus it. Expire only that preview, never a later hover or key focus.
  pop.addEventListener('click', (ev) => {
    if (!isOpen() || !finger(lastInput)) return;
    const i = rowOf(ev.target);
    if (i < 0 || !onValue(ev.target)) return;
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

  return {
    show, preview,
    hover: () => hover,
    pinned: () => pinned,
    /** A press on a generator's name toggles its pin, which a finger's or a Pencil's tap sets for a moment only. */
    pressName(el) {
      const i = rowOf(el);
      if (i < 0 || onValue(el)) return;
      pinned = pinned === i ? -1 : i;
      clearTimeout(pinTimer);
      if (pinned >= 0 && finger(lastInput)) pinTimer = setTimeout(() => { pinned = -1; render(true); }, LINE_MS);
      render(true);
    },
    /** No generator is pointed at or pinned: the card lists others now. */
    drop() { hover = -1; pinned = -1; },
    /** The card is shut. */
    stop() {
      clearTimeout(lineTimer); clearTimeout(pinTimer);
      hoverBy = ''; hover = -1; pinned = -1;
    },
  };
}
