// centre-pop.js — the list of places under Reload (#reset2): a long press or a right click opens it, and a place chosen
// there is brought to the middle of the picture.
//
// The places are the surface's named ones (gen-names.js, namedPlaces): cone points, mirrors' corners, cusps, handles'
// ports, funnels, mirrors, crosscaps, by the names the cut cards give them, each drawn as the one chip a generator has
// wherever it is chosen (gen-chip.js). Until Thu 17 Dec 2026 "Origin" stood first in the list; his note of that day,
// 11:53: "the long-press on location and long-press on trajectory has auto and origin options; it's unclear what they
// do, maybe they need to be removed". A press on Reload itself is still the way home.
//
// The place chosen is kept: it is lit in the list, a press on Reload goes to it again, and a press on the lit place
// puts it down (as Play's list puts a path down, path-pop.js). His note of Fri 18 Dec 2026, 09:37: "it should remember
// it, so clicking the center again should center at the same point."

import { capTo, dismissOutside, outsideOf, placeAtKey, placeUnderBar, putAt } from './float-place.js';
import { namedPlaces } from './gen-names.js';
import { createPopFrame, focusQuiet, placeChip, watchLines } from './pop-card.js';

export { findSpecialTarget } from './place-target.js';

/** The places Reload's list offers: the surface's named ones (gen-names.js). */
export const specialPointsOf = (m) => namedPlaces(m);

/**
 * Patterned after src/path-pop.js + src/float-place.js: compact popover listing all special points of the current surface.
 * deps: { pop, key, points(), kept?() -> id | null, onSelect(pt), onHover?(pt | null), canOpen?() -> bool, onOpen?(), onClose?() }
 * kept: the id of the place Reload goes to (null: none); its key is lit.
 * onHover: the place under a mouse or a Pencil held over the list, or the one the keyboard is on (null: none), so that
 * the page can light its generator over the picture, as Play's list does (path-pop.js, onWayHover).
 */
export function createCentrePop(deps) {
  const pop = deps.pop;
  if (!pop) return { open() {}, close() {}, isOpen: () => false, sync() {}, state: () => ({ open: false, items: [] }) };
  const doc = pop.ownerDocument;
  const frame = createPopFrame({ pop, key: deps.key, place, close, keys, onOpen: deps.onOpen, onClose: deps.onClose });
  let items = [], listSig = '';

  const listEl = (() => {
    let el = pop.querySelector('.centre-list');
    if (!el) {
      el = doc.createElement('div');
      el.className = 'centre-list';
      pop.appendChild(el);
    }
    return el;
  })();

  function sync() {
    items = typeof deps.points === 'function' ? deps.points() : [];
    const sig = items.map((x) => `${x.id}:${x.label}:${x.order || ''}:${x.color || ''}`).join('|');
    if (sig === listSig) return;
    listSig = sig;
    while (listEl.firstChild) listEl.removeChild(listEl.firstChild);
    for (let i = 0; i < items.length; i++) {
      const pt = items[i];
      const b = doc.createElement('button');
      b.type = 'button';
      b.className = 'centre-opt';
      b.setAttribute('role', 'menuitemradio');
      b.dataset.idx = String(i);
      b.dataset.centreId = pt.id;
      if (pt.title) { b.title = pt.title; b.setAttribute('aria-label', pt.title); }
      b.appendChild(placeChip(doc, pt));
      listEl.appendChild(b);
    }
    lit.off();
  }
  /** The kept place's key is lit, and no other. */
  function syncKept() {
    const kept = typeof deps.kept === 'function' ? deps.kept() : null;
    for (const b of listEl.children) b.setAttribute('aria-checked', String(kept !== null && b.dataset.centreId === kept));
  }

  // The list is a menu at its key (float-place.js, menuSpot): right under Reload, whatever card is up and however the
  // screen is turned, and it is measured at its own height, so a height set on it earlier is taken off first.
  function place() {
    if (!frame.isOpen()) return;
    pop.style.maxHeight = '';
    const p = deps.key ? placeAtKey(pop, deps.key) : placeUnderBar(pop, {});
    putAt(pop, p);
    capTo(pop, p.room, 88);
  }

  const opts = () => [...listEl.querySelectorAll('.centre-opt')];

  /** The arrows go from place to place, round the ends; Tab leaves the list, and it goes. */
  function keys(ev) {
    if (ev.key === 'Tab') { close(false); return; }
    const bs = opts(), n = bs.length;
    if (!n) return;
    const i = bs.indexOf(doc.activeElement);
    const to = ev.key === 'ArrowDown' ? i + 1 : ev.key === 'ArrowUp' ? i - 1 + n : ev.key === 'Home' ? 0 : ev.key === 'End' ? n - 1 : null;
    if (to === null) return;
    ev.preventDefault(); ev.stopPropagation();
    bs[to % n].focus();
  }

  // A mouse or a Pencil held over a place, or the keyboard on it, lights its generator (path-pop.js does the same for
  // Play's list, so that one hand finds both). A finger has no hover: its press chooses.
  const lit = watchLines(listEl, '.centre-opt', { on: pop, isOpen: frame.isOpen, valueOf: (b) => Number(b.dataset.idx), onLine: (i) => { if (typeof deps.onHover === 'function') deps.onHover(i === null ? null : items[i]); } });

  pop.addEventListener('contextmenu', (ev) => {
    const b = ev.target instanceof Element ? ev.target.closest('.centre-opt') : null;
    if (!b) return;
    ev.preventDefault();
    const pt = items[Number(b.dataset.idx)];
    if (pt && typeof deps.onSelect === 'function') deps.onSelect(pt);
  });
  pop.addEventListener('click', (ev) => {
    lit.pressed();
    const b = ev.target instanceof Element ? ev.target.closest('.centre-opt') : null;
    if (!b) return;
    const pt = items[Number(b.dataset.idx)];
    close(false);
    if (pt && typeof deps.onSelect === 'function') deps.onSelect(pt);
  });

  if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
    dismissOutside((ev) => {
      if (!frame.isOpen() || !(ev.target instanceof Element)) return null;
      if (outsideOf(ev.target, pop, deps.key)) close(false);
      return null;
    }, () => {});
  }

  function openPop() {
    if (frame.isOpen()) return;
    if (typeof deps.canOpen === 'function' && !deps.canOpen()) return;
    sync();
    if (!items.length) return;
    syncKept();
    frame.show();
    place();
    frame.listen();
    // (the keyboard starts at the first place, and nothing is lit for that: a generator is lit when a hand goes to one)
    lit.quietly(() => focusQuiet(opts()[0]));
  }

  function close(back = false) {
    if (!frame.isOpen()) return;
    frame.hide();
    pop.style.maxHeight = '';
    frame.unlisten();
    lit.off();
    frame.left(back);
  }

  return {
    open: openPop,
    close,
    sync,
    isOpen: frame.isOpen,
    state: () => ({ open: frame.isOpen(), kept: typeof deps.kept === 'function' ? deps.kept() : null, hovered: lit.at() !== null && items[lit.at()] ? items[lit.at()].id : null, items: items.map((x) => ({ id: x.id, label: x.label, kind: x.kind })) }),
  };
}
