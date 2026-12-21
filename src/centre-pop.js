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

import { dismissOutside, outsideOf, placeAtKey, placeUnderBar, watchBar } from './float-place.js';
import { namedPlaces, placeIcon } from './gen-names.js';
import { genChipEl } from './gen-chip.js';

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
  let open = false, items = [], listSig = '', stopBar = null, hovered = -1, hoverKind = '', pressing = false;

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
      // (the place's one chip, gen-chip.js: its mark and its name, as Play's list and Time + Color show its generator)
      b.appendChild(genChipEl(doc, { label: pt.label, parts: [{ text: pt.label, color: pt.color || null }], icon: placeIcon(pt) }));
      listEl.appendChild(b);
    }
    setHover(-1, '');
  }
  /** The kept place's key is lit, and no other. */
  function syncKept() {
    const kept = typeof deps.kept === 'function' ? deps.kept() : null;
    for (const b of listEl.children) b.setAttribute('aria-checked', String(kept !== null && b.dataset.centreId === kept));
  }

  /** The place under the pointer or the keyboard (-1: none) is told to the page, once for each change. */
  function setHover(i, kind) {
    const next = i >= 0 && i < items.length ? i : -1;
    if (next === hovered) { if (next >= 0) hoverKind = kind; return; }
    hovered = next;
    hoverKind = next < 0 ? '' : kind;
    if (typeof deps.onHover === 'function') deps.onHover(next < 0 ? null : items[next]);
  }

  // The list is a menu at its key (float-place.js, menuSpot): right under Reload, whatever card is up and however the
  // screen is turned, and it is measured at its own height, so a height set on it earlier is taken off first.
  function place() {
    if (!open) return;
    pop.style.maxHeight = '';
    const p = deps.key ? placeAtKey(pop, deps.key) : placeUnderBar(pop, {});
    pop.style.left = Math.round(p.left) + 'px';
    pop.style.top = Math.round(p.top) + 'px';
    if (p.room > 0 && p.room < pop.scrollHeight + 2) pop.style.maxHeight = Math.max(88, Math.floor(p.room)) + 'px';
  }

  const opts = () => [...listEl.querySelectorAll('.centre-opt')];

  const onKeyDown = (ev) => {
    if (!open) return;
    if (ev.key === 'Escape') { close(true); ev.preventDefault(); ev.stopPropagation(); return; }
    if (ev.key === 'Tab') { close(false); return; }
    const bs = opts();
    if (!bs.length) return;
    const i = bs.indexOf(doc.activeElement);
    if (ev.key === 'ArrowDown') { ev.preventDefault(); ev.stopPropagation(); bs[(i + 1 + bs.length) % bs.length].focus(); }
    else if (ev.key === 'ArrowUp') { ev.preventDefault(); ev.stopPropagation(); bs[(i - 1 + bs.length) % bs.length].focus(); }
    else if (ev.key === 'Home') { ev.preventDefault(); ev.stopPropagation(); bs[0].focus(); }
    else if (ev.key === 'End') { ev.preventDefault(); ev.stopPropagation(); bs[bs.length - 1].focus(); }
  };

  // A mouse or a Pencil held over a place, or the keyboard on it, lights its generator (path-pop.js does the same for
  // Play's list, so that one hand finds both). A finger has no hover: its press chooses.
  const idxOf = (el) => { const b = el instanceof Element ? el.closest('.centre-opt') : null; return b && listEl.contains(b) ? Number(b.dataset.idx) : -1; };
  const hoverEvent = (ev) => {
    if (!open || ev.buttons || (ev.pointerType !== 'mouse' && ev.pointerType !== 'pen')) return;
    const i = idxOf(ev.target);
    if (i < 0) { if (hoverKind !== 'key') setHover(-1, ''); return; }
    setHover(i, ev.pointerType);
  };
  pop.addEventListener('pointerdown', (ev) => { pressing = true; if (ev.pointerType === 'touch') setHover(-1, ''); }, true);
  pop.addEventListener('pointerup', () => { setTimeout(() => { pressing = false; }, 0); }, true);
  pop.addEventListener('pointercancel', () => { pressing = false; if (hoverKind !== 'key') setHover(-1, ''); }, true);
  pop.addEventListener('pointerover', hoverEvent);
  pop.addEventListener('pointermove', hoverEvent);
  pop.addEventListener('pointerleave', () => { if (hoverKind !== 'key') setHover(-1, ''); });
  pop.addEventListener('focusin', (ev) => {
    if (!open || pressing) return;
    const i = idxOf(ev.target);
    if (i >= 0) setHover(i, 'key');
  });
  pop.addEventListener('focusout', (ev) => {
    if (hoverKind === 'key' && idxOf(ev.relatedTarget) < 0) setHover(-1, '');
  });

  pop.addEventListener('contextmenu', (ev) => {
    const b = ev.target instanceof Element ? ev.target.closest('.centre-opt') : null;
    if (!b) return;
    ev.preventDefault();
    const pt = items[Number(b.dataset.idx)];
    if (pt && typeof deps.onSelect === 'function') deps.onSelect(pt);
  });
  pop.addEventListener('click', (ev) => {
    pressing = false;
    const b = ev.target instanceof Element ? ev.target.closest('.centre-opt') : null;
    if (!b) return;
    const pt = items[Number(b.dataset.idx)];
    close(false);
    if (pt && typeof deps.onSelect === 'function') deps.onSelect(pt);
  });

  if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
    dismissOutside((ev) => {
      if (!open || !(ev.target instanceof Element)) return null;
      if (outsideOf(ev.target, pop, deps.key)) close(false);
      return null;
    }, () => {});
  }

  function openPop() {
    if (open) return;
    if (typeof deps.canOpen === 'function' && !deps.canOpen()) return;
    sync();
    if (!items.length) return;
    syncKept();
    // (the other cards go first: what is up when the list is placed is what stays up beside it)
    if (deps.onOpen) deps.onOpen();
    open = true;
    pop.hidden = false;
    if (deps.key) deps.key.setAttribute('aria-expanded', 'true');
    place();
    doc.addEventListener('keydown', onKeyDown, true);
    stopBar = watchBar(doc, place);
    // (the keyboard starts at the first place, and nothing is lit for that: a generator is lit when a hand goes to one)
    pressing = true;
    const first = opts()[0];
    if (first) { try { first.focus({ preventScroll: true }); } catch { /* older browser */ } }
    pressing = false;
  }

  function close(back = false) {
    if (!open) return;
    open = false;
    pop.hidden = true;
    pop.style.maxHeight = '';
    if (deps.key) deps.key.setAttribute('aria-expanded', 'false');
    doc.removeEventListener('keydown', onKeyDown, true);
    if (stopBar) { stopBar(); stopBar = null; }
    setHover(-1, '');
    if (back && deps.key) { try { deps.key.focus({ preventScroll: true }); } catch { /* older browser */ } }
    if (deps.onClose) deps.onClose();
  }

  return {
    open: openPop,
    close,
    sync,
    isOpen: () => open,
    state: () => ({ open, kept: typeof deps.kept === 'function' ? deps.kept() : null, hovered: hovered >= 0 && items[hovered] ? items[hovered].id : null, items: items.map((x) => ({ id: x.id, label: x.label, kind: x.kind })) }),
  };
}
