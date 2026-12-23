// The catalog, a sheet over the dimmed page as in the full app. Pressed, its key opens the
// famous surfaces behind three tabs. Held, it opens a bag for every kind of surface, with
// a few of them on the outside, and the sign of a bag leads to all that it holds. A choice
// shuts the book, and so do Escape and a press beside it.
import './book.css';
import { bags, tabs } from '../catalog.js';
import { total } from '../math.js';
import { typeset } from '../names.js';
import { el } from './elements.js';
import { icon } from './icons.js';
import { sign } from './signs.js';

const symbols = ({ lines }) => lines.split(/[ /]/);
const columnsOf = ({ lines }) => lines.split('/')[0].split(' ').length;

// How wide a symbol is, in digits.
const widths = { '∞': 1.55, '○': 1.4, '∗': 0.9, f: 0.7, ',': 0.5, '|': 0.5 };
const widthOf = (text) => total([...text].map((letter) => widths[letter] ?? 1));

export function book({ state }, choose, dismiss) {
  // A tab, a bag or, for the outside of them all, the list of the bags.
  let page;
  let pressed;
  const head = el('div.head');
  const board = el('div.board.keys');
  const dialog = el('dialog.book', head, board, {
    ariaLabel: 'Orbifold catalog',
    // The hand that held the key lifts here, and a drag can end beside the sheet.
    onpointerdown: ({ target }) => (pressed = target),
    onclick: ({ target }) => target === dialog && pressed === dialog && dialog.close(),
  });

  const tint = (hue) => ({ style: '--hue:' + hue });
  function surfaceKey(sig, hue) {
    if (sig === '-') return el('i');
    const key = el('button', typeset(sig), hue ? tint(hue) : {}, {
      'data-sig': sig,
      ariaPressed: sig === state.scene.sig,
      onclick: () => choose({ sig }, () => dialog.close()),
    });
    key.style.setProperty('--width', widthOf(typeset(sig)));
    return key;
  }
  // One tray after another goes a little further round the wheel of hues.
  function tray(own) {
    const { trays } = page;
    const hue = own.hue ?? page.hue + (42 * trays.indexOf(own)) / (trays.length - 1);
    const mark = own.sign ? [el('span.sign', sign(own.sign, 27))] : [];
    const keys = symbols(own).map((sig) => surfaceKey(sig));
    const node = el('div.tray', { role: 'group', ariaLabel: own.name }, tint(hue), ...mark, ...keys);
    node.style.setProperty('--columns', columnsOf(own));
    return node;
  }
  function bag(kind) {
    const { name, hue, few, families, trays } = kind;
    const keys = few.split(' ').map((sig, i) => surfaceKey(sig, hue + 14 * families[i]));
    keys.splice(4, 0, el('button.sign', sign(kind.sign, 29), { label: name, onclick: () => turn(kind) }));
    const here = trays.some((tray) => symbols(tray).includes(state.scene.sig));
    return el(here ? 'div.bag.here' : 'div.bag', { role: 'group', ariaLabel: name }, tint(hue), ...keys);
  }

  const step = (selector, name, label, to) =>
    el(selector, icon(name), { label, disabled: !to, onclick: () => turn(to) });
  function tab(kind) {
    const front = { ariaSelected: kind === page, tabIndex: kind === page ? 0 : -1 };
    const lead = { role: 'tab', label: kind.name, onclick: () => turn(kind) };
    return el('button', sign(kind.sign, 26), lead, front, tint(kind.hue));
  }
  function headOf(at) {
    const shut = el('button', icon('down'), { label: 'Close', onclick: () => dialog.close() });
    if (page === bags) return [el('i'), shut];
    if (at < 0) return [el('i'), el('div.row', { role: 'tablist' }, ...tabs.map(tab)), shut];
    return [
      step('button', 'left', 'The kind before', bags[at - 1]),
      step('button.sign', 'up', 'All kinds', bags),
      step('button', 'right', 'The next kind', bags[at + 1]),
    ];
  }
  // The keyboard goes along to the new page.
  function turn(to, keyboard = !!dialog.querySelector(':focus')) {
    page = to;
    Object.assign(dialog, tint(page.hue ?? 0));
    head.replaceChildren(...headOf(bags.indexOf(page)));
    board.classList.toggle('bags', page === bags);
    board.replaceChildren(...(page === bags ? bags.map(bag) : page.trays.map(tray)));
    // The keys are as large as the room lets them be.
    let side = 69;
    do board.style.setProperty('--side', --side + 'px');
    while (side > 44 && board.scrollHeight > board.clientHeight);
    const front = dialog.querySelector('[aria-selected=true], [aria-pressed=true]');
    if (keyboard) (front ?? board.querySelector('button')).focus();
  }
  function open(to) {
    // A mouse never gives a key the focus.
    const keyboard = document.activeElement !== document.body;
    dismiss();
    pressed = null;
    dialog.showModal();
    turn(to, keyboard);
  }
  // Another size is another arrangement, at once.
  window.addEventListener('resize', () => {
    if (!dialog.open) return;
    turn(page);
    for (const entrance of board.getAnimations({ subtree: true })) entrance.finish();
  });
  return { dialog, open };
}
