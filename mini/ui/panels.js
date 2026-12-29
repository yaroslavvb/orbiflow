// What opens and shuts, one at a time, and the long press that opens some of it.
import './panels.css';
import { el, neighbor, refresh } from './elements.js';
import { icon } from './icons.js';

// A long press, a right click and the down arrow all open what a key keeps
// behind it. The click that ends the press is swallowed.
export function hold(key, open) {
  let start, timer, answered; // of the last press
  const cancel = () => clearTimeout(timer);
  const lift = ({ isPrimary }) => isPrimary && cancel();
  function answer() {
    if (!answered) open();
    answered = true;
  }
  Object.assign(key, {
    ariaHasPopup: 'dialog',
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
      const asks = ['ArrowDown', 'ContextMenu'].includes(e.key) || (e.shiftKey && e.key === 'F10');
      if (!asks) return;
      e.preventDefault();
      if (!e.repeat) open(true);
    },
  });
  const swallow = (e) => answered && e.detail && e.stopImmediatePropagation();
  key.addEventListener('click', swallow, true);
}

// One panel is open at a time, in the sheet under the toolbar. It is filled when it opens and
// emptied when it shuts.
export function panels({ state, preview }, clearNotice) {
  const onfocusin = ({ target }) => (typed = target.matches(':focus-visible'));
  const sheet = el('section#sheet', { hidden: true, live: expire, onfocusin });
  let typed; // whether the keyboard has brought the focus there, and not the mouse
  let open; // the key of what is open, what fills it and its surface
  let press; // the last one beside it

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
  function toggle(key, title, fill, keyboard) {
    const isOpen = key === open?.key;
    dismiss();
    if (isOpen) return;
    press = null;
    open = { key, fill, scene: state.scene };
    sheet.replaceChildren(...fill(el('button#close', icon('close', 16), { label: 'Close', onclick: leave })));
    Object.assign(sheet, { ariaLabel: title, hidden: false, scrollTop: 0 });
    key.ariaExpanded = true;
    refresh(sheet);
    if (keyboard) (sheet.querySelector('[aria-pressed=true]') ?? sheet.querySelector('button')).focus();
  }
  // Leaving from the inside hands the focus back to the key.
  function leave() {
    const { key } = open;
    const inside = typed && sheet.contains(document.activeElement);
    dismiss();
    if (inside) key.focus({ preventScroll: true });
  }

  // A key that opens a panel when it is pressed, and when it is held one that can have more in it.
  function menu(id, content, title, fill, props = {}, more = fill) {
    const onclick = ({ detail }) => toggle(key, title, fill, !detail);
    const key = el('button#' + id, content, { label: title, onclick }, props);
    behind(key, title, more);
    return key;
  }
  // The panel that a key keeps for when it is held. It takes the place of another one of that key. If it
  // has nothing to offer, holding the key is pressing it.
  function behind(key, title, fill, ready = () => true) {
    key.ariaExpanded = false;
    hold(key, (keyboard) => {
      if (!ready()) return key.click();
      if (open?.key === key && open.fill !== fill) dismiss();
      toggle(key, title, fill, keyboard);
    });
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
    if (open && (open.scene !== state.scene || open.key.hidden)) dismiss();
  }
  return { sheet, dismiss, menu, behind };
}
