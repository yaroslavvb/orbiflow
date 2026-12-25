// What opens and shuts, one at a time, and the long press that opens some of it.
import './panels.css';
import { el, neighbor, refresh } from './elements.js';
import { icon } from './icons.js';

// A long press, a right click and the down arrow all open what a key keeps
// behind it. The click that ends the press is swallowed.
export function hold(key, open) {
  let start, timer, answered;
  const cancel = () => clearTimeout(timer);
  const lift = (e) => {
    if (e.pointerId === start?.pointerId) cancel();
  };
  function answer() {
    cancel();
    if (!answered) open();
    answered = true;
  }
  Object.assign(key, {
    onpointerdown(e) {
      if (!e.isPrimary) return;
      cancel();
      answered = false;
      start = e;
      if (e.button === 0) timer = setTimeout(answer, 500);
    },
    onpointermove(e) {
      if (Math.hypot(e.clientX - start?.clientX, e.clientY - start?.clientY) > 10) lift(e);
    },
    onpointerup: lift,
    onpointercancel: lift,
    onpointerleave: lift,
    oncontextmenu(e) {
      e.preventDefault();
      answer();
    },
    onkeydown(e) {
      const down = e.key === 'ArrowDown' && !key.closest('.keys'); // in a group it leads to the next key
      if (!down && e.key !== 'ContextMenu' && !(e.shiftKey && e.key === 'F10')) return;
      e.preventDefault();
      if (!e.repeat) open(true);
    },
  });
  function swallow(e) {
    if (!answered || !e.detail) return;
    e.stopImmediatePropagation();
    answered = false;
  }
  key.addEventListener('click', swallow, true);
  return key;
}

// One panel is open at a time, in the sheet under the toolbar. A panel is { key, title,
// fill }. It is filled when it opens and emptied when it shuts.
export function panels({ state, preview }, clearNotice) {
  const sheet = el('section#sheet', { hidden: true, live: expire });
  let open, scene, press;

  // Put away whatever is open, and the notice with it.
  function dismiss() {
    clearNotice();
    if (!open) return;
    sheet.hidden = true;
    sheet.replaceChildren();
    open.key.ariaExpanded = false;
    open = null;
    preview(-1);
  }
  function show(panel, keyboard) {
    dismiss();
    press = null;
    open = panel;
    scene = state.scene;
    const { key, title, fill } = panel;
    sheet.replaceChildren(...fill(el('button#close', icon('close', 16), { label: 'Close', onclick: leave })));
    Object.assign(sheet, { ariaLabel: title, hidden: false, scrollTop: 0 });
    key.ariaExpanded = true;
    refresh(sheet);
    if (keyboard) (sheet.querySelector('[aria-pressed=true]') ?? sheet.querySelector('button')).focus();
  }
  const toggle = (panel, keyboard) => (open === panel ? dismiss() : show(panel, keyboard));
  // Leaving from the inside hands the focus back to the key.
  function leave() {
    const { key } = open;
    const inside = sheet.contains(document.activeElement);
    dismiss();
    if (inside) key.focus({ preventScroll: true });
  }

  // A key that opens a panel when it is pressed.
  function menu(id, content, title, fill, props = {}) {
    const onclick = (event) => toggle(panel, !event.detail);
    const key = el('button#' + id, content, { label: title, ariaExpanded: false, onclick }, props);
    const panel = { key, title, fill };
    return key;
  }
  // The panel that a key keeps for when it is held. If that has nothing to offer, holding
  // the key is pressing it.
  function behind(key, title, fill, ready = () => true) {
    const panel = { key, title, fill };
    Object.assign(key, { ariaHasPopup: 'dialog', ariaExpanded: false });
    hold(key, (keyboard) => (ready() ? toggle(panel, keyboard) : key.click()));
    return panel;
  }

  // A tap elsewhere shuts it. A drag of the picture does not, and the panel shows what
  // that did.
  function down(event) {
    const { target } = event;
    press = open && !sheet.contains(target) && !open.key.contains(target) ? event : null;
  }
  function up({ pointerId, clientX: x, clientY: y }) {
    if (pointerId === press?.pointerId && Math.hypot(x - press.clientX, y - press.clientY) < 8) dismiss();
  }
  document.addEventListener('pointerdown', down, true);
  document.addEventListener('pointerup', up, true);
  document.addEventListener('keydown', (event) => {
    if (event.defaultPrevented) return;
    const next = neighbor(event);
    if (open && event.key === 'Escape') leave();
    else if (next) {
      next.focus();
      if (/tab|radio/.test(next.role)) next.click();
    } else return;
    event.preventDefault();
  });
  // A panel is about one surface. It shuts when another comes or its key is hidden.
  function expire() {
    if (open && (scene !== state.scene || open.key.hidden)) dismiss();
  }
  return { sheet, show, dismiss, menu, behind };
}
