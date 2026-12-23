// What opens and shuts, one at a time, and the long press that opens some of it.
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
      if (e.key !== 'ArrowDown' && e.key !== 'ContextMenu' && !(e.shiftKey && e.key === 'F10')) return;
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

// One panel is open at a time: a sheet in the column of the toolbar, or a
// card over it for a key that was held. A panel is { root, id, key, title,
// fill }. It is filled when it opens and emptied when it shuts.
export function panels({ state, preview }, clearNotice) {
  const sheet = el('section#sheet', { hidden: true, live: expire });
  const card = el('section.card', { hidden: true, role: 'dialog' });
  let open, scene;

  function shut() {
    if (!open) return;
    const { root, key } = open;
    open = null;
    root.hidden = true;
    root.replaceChildren();
    key.ariaExpanded = false;
    preview(-1);
    if (root === sheet) clearNotice();
  }
  // Put away whatever is open, and the notice with it.
  function dismiss() {
    shut();
    clearNotice();
  }
  function show(panel, keyboard) {
    dismiss();
    const { root, id, key, title, fill } = panel;
    open = panel;
    scene = state.scene;
    const close = el('button#close', icon('close'), { label: 'Close', onclick: leave });
    root.replaceChildren(...fill(el('h2.row', title, close), close));
    Object.assign(root, { id, ariaLabel: title, hidden: false });
    key.ariaExpanded = true;
    refresh(root);
    root.scrollTop = 0;
    locate();
    if (!keyboard) return;
    const chosen = '[aria-pressed=true], .options [aria-checked=true]';
    const first = root === sheet ? 'button' : 'h2 ~ * :is(input, button)';
    (root.querySelector(chosen) ?? root.querySelector(first)).focus();
  }
  const toggle = (panel, keyboard) => (open === panel ? shut() : show(panel, keyboard));
  // Leaving from the inside hands the focus back to the key.
  function leave() {
    const { root, key } = open;
    const inside = root.contains(document.activeElement);
    shut();
    if (inside) key.focus({ preventScroll: true });
  }

  // A key that opens a sheet when it is pressed.
  function menu(id, content, title, fill, props = {}) {
    const own = {
      label: title,
      'aria-controls': 'sheet',
      ariaExpanded: false,
      onclick: (event) => toggle(panel, !event.detail),
    };
    const key = el('button#' + id, content, own, props);
    const panel = { root: sheet, id: 'sheet', key, title, fill };
    return key;
  }
  // The card behind a key. With nothing to choose from, holding the key is
  // pressing it.
  function behind(key, id, title, body, ready = () => true) {
    // A sideways swipe on the heading dismisses even a scrollable card.
    let start;
    const swipe = {
      onpointerdown(e) {
        start = e;
      },
      onpointerup(e) {
        const { pointerId, clientX: x, clientY: y } = start ?? {};
        if (pointerId === e.pointerId && Math.abs(e.clientX - x) > 45 && Math.abs(e.clientY - y) < 30) shut();
        start = null;
      },
    };
    const panel = { root: card, id, key, title, fill: (heading) => [Object.assign(heading, swipe), body] };
    Object.assign(key, { ariaHasPopup: 'dialog', ariaExpanded: false });
    hold(key, (keyboard) => (ready() ? toggle(panel, keyboard) : key.click()));
    return panel;
  }

  // A card stands just below the toolbar, with room for a few lines on a low
  // screen.
  function locate() {
    const { bottom } = sheet.parentElement.firstChild.getBoundingClientRect();
    card.style.setProperty('--top', Math.min(bottom + 6, Math.max(8, innerHeight - 180)) + 'px');
  }
  window.addEventListener('resize', locate);
  document.addEventListener('pointerdown', ({ target }) => {
    if (!open || open.key.contains(target)) return;
    if (!(open.root === sheet ? sheet.parentElement : card).contains(target)) shut();
  });
  document.addEventListener('keydown', (event) => {
    if (event.defaultPrevented) return;
    const next = neighbor(event);
    if (open && event.key === 'Escape') leave();
    else if (next) {
      next.focus();
      if (next.role === 'tab') next.click();
    } else return;
    event.preventDefault();
  });
  // A sheet is about one surface. It shuts when another comes or its key is hidden.
  function expire() {
    if (open?.root === sheet && (scene !== state.scene || open.key.hidden)) shut();
  }
  return { sheet, card, show, dismiss, menu, behind };
}
