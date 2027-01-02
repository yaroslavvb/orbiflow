// print-menu-place.js — how tall the open list of prints may be (page-print-menu.js), when it stands in two columns, and how close
// its lines stand on a phone.

import { footOf } from './float-place.js';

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

/**
 * How close the lines of the list stand on a phone, `form` (page.css, data-tight): 0 as they have the most room; 1 with more names to a row and the settings each a row of its own; 2 with two settings to a row; 3 with both lower than a
 * finger has them elsewhere, in the lowest window alone. The first in which all of it is in the window with the bar no more than half its key higher: the page slides up under a list that is longer (float-place.js, scrollIntoSight), and
 * what stood under the finger then was another print. A second tap, to shut the list of the Jets, took Draw or Pants, or pulled the nozzle, until Wed 30 Dec 2026. (The list of the views goes by the same half: views-stand.js.)
 * tall(form): how tall it is so;  room: from where it begins to the window's foot;  slides: how far the page may go up for it
 */
export function tightForm({ forms = 0, tall, room, slides = 0 }) {
  for (let form = 0; form < forms; form++) if (tall(form) <= room + slides) return form;
  return forms;
}
/** The open list `menu` in the form that has room under the bar of its `key`. inPage: it is a drawer of the page, which slides up for it. */
export function tightenPrintMenu(menu, key, inPage) {
  const forms = Number(getComputedStyle(menu).getPropertyValue('--prints-forms')) || 0, set = (form) => { if (form) menu.dataset.tight = String(form); else delete menu.dataset.tight; };
  set(0);
  if (!forms) return;
  const room = window.innerHeight - footOf(document) - menu.getBoundingClientRect().top;
  set(tightForm({ forms, room, slides: inPage ? key.offsetHeight / 2 : 0, tall(form) { set(form); return menu.scrollHeight; } }));
}

/**
 * Does the open list go on below its foot, by more than the edge of its last row? It fades there then (page.css, data-goes-on): with the scissors on the phone's ended between two rows, evenly, and the settings below seemed to be gone,
 * until Wed 30 Dec 2026. (The card of Time + Color asks it as well: its foot stands, and the box of "Any permutation" can be just under that, tc-stand.js)
 */
export function marksRest(menu) {
  if (menu.scrollHeight - menu.scrollTop - menu.clientHeight > 10) menu.dataset.goesOn = '1'; else delete menu.dataset.goesOn;
}

/** An open list that floats, `menu`, is held within the window. key: the key in the bar that opened it. */
export function fitPrintMenu(menu, key) {
  const cs = getComputedStyle(menu);
  const hostFoot = footOf(document);
  const box = menu.getBoundingClientRect(), keyBox = key.getBoundingClientRect();
  const opensDown = keyBox.height > 0 ? box.top >= keyBox.top - 4 : cs.bottom === 'auto' && cs.top !== 'auto';
  const layoutIn = (at, canCompact) => computePrintMenuLayout({
    top: at.top, bottom: at.bottom, height: at.height, scrollHeight: menu.scrollHeight, clientHeight: menu.clientHeight,
    viewHeight: window.innerHeight, hostFoot, opensDown, canCompact,
  });
  let layout = layoutIn(box, opensDown && ((menu.parentElement && menu.parentElement.clientWidth) || 0) >= 260);
  if (layout.compact) {
    menu.dataset.compact = '1';
    layout = layoutIn(menu.getBoundingClientRect(), false);
  }
  if (layout.maxHeight !== null) menu.style.maxHeight = `${layout.maxHeight}px`;
}
