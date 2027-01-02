// float-place.js — where a thing that floats over the page stands: inside the window, and over no key; and the drawer
// that a list is on a phone, where it stands in the page under the bar.
//
// Five things float that no stylesheet can place, because what is free depends on what is up: the few words a gray key
// says (key-note.js), Play's card (path-pop.js), the card of Time + Color (tc-ui.js), the card at the price
// (sig-cost.js), and Reload's list of places (centre-pop.js), which is a menu at its key (menuSpot) and no card. On the iPad the
// words of the gray scissors stood on the catalogue's key, on the phone on Unfold's, and Time + Color's card covered the
// five keys of the bar while the room under them was empty. The rule for all of them is here, in rectangles alone
// ({ l, t, r, b }, pixels of the window), so that it can be tried without a browser (test/float-place.test.js).

import { calmMotion } from './browser.js';
import { clamp } from './gl-math.js';
import { stampOf } from './release.js';

/** Do two rectangles overlap, or stand nearer than `gap`? */
export const overlaps = (a, b, gap = 0) => a.l < b.r + gap && a.r > b.l - gap && a.t < b.b + gap && a.b > b.t - gap;

const at = (l, t, w, h) => ({ l, t, r: l + w, b: t + h });
/** An element's rectangle in the window, as the rules here speak of one. */
export const boxOf = (el) => { const b = el.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom }; };

/**
 * A few words beside a key: as near to it as they can stand with no other key under them, over it before under it, and
 * with their right edge on the key's, as they stood. key: the key pressed; w, h: the words' box; win: the window; keys:
 * every control in sight (the key itself may be among them). Returns { left, top }.
 */
export function noteSpot({ key, w, h, win, keys = [], gap = 6, reach = 240 }) {
  const lo = win.l + gap, hi = Math.max(lo, win.r - gap - w), lefts = [];
  for (const x of [key.r - w, (key.l + key.r - w) / 2, key.l]) { const v = clamp(x, lo, hi); if (!lefts.includes(v)) lefts.push(v); }
  const inside = (b) => b.t >= win.t + gap && b.b <= win.b - gap;
  const free = (b) => inside(b) && !overlaps(b, key) && !keys.some((k) => overlaps(b, k, 2));
  for (let d = 0; d <= reach; d += 4) {
    for (const t of [key.t - gap - h - d, key.b + gap + d]) {
      for (const l of lefts) { const b = at(l, t, w, h); if (free(b)) return { left: l, top: t }; }
    }
  }
  // (no such place: over the key, inside the window)
  return { left: lefts[0], top: clamp(key.t - gap - h, win.t + gap, Math.max(win.t + gap, win.b - gap - h)) };
}

/**
 * A card that floats: the first of the places asked for that has room for it (all of it, or `least` pixels of it, the
 * rest of it scrolling), no key under it; else the one with the most room. w, h: the card's width and the height it would
 * have; places: [{ left, top }], the best first. Returns { left, top, room }, room being how tall it may be there.
 */
export function cardSpot({ w, h, win, keys = [], places, gap = 8, least = 300 }) {
  const need = Math.min(h, least);
  let best = null;
  for (const p of places) {
    const left = clamp(p.left, win.l + gap, Math.max(win.l + gap, win.r - gap - w));
    const top = Math.max(win.t + gap, p.top);
    let end = win.b - gap;
    for (const k of keys) {
      if (k.r <= left - 2 || k.l >= left + w + 2 || k.b <= top - 2) continue;   // beside it, or above it
      end = Math.min(end, k.t - gap);
    }
    const room = Math.max(0, end - top);
    if (room >= need) return { left, top, room };
    if (!best || room > best.room) best = { left, top, room };
  }
  return best;
}

/** The controls in sight, as rectangles: what nothing that floats may cover. skip: an element whose own are left out. */
export function keysInSight(doc, { skip = null } = {}) {
  const out = [], W = doc.defaultView, vw = doc.documentElement.clientWidth, vh = W.innerHeight;
  for (const el of doc.querySelectorAll('button, input, select, a[href], [role="slider"], .jrail')) {
    if (skip && skip.contains(el)) continue;
    const b = el.getBoundingClientRect();
    if (b.width < 4 || b.height < 4 || b.right <= 0 || b.bottom <= 0 || b.left >= vw || b.top >= vh) continue;
    const seen = typeof el.checkVisibility === 'function' ? el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) : W.getComputedStyle(el).visibility === 'visible';
    if (seen) out.push({ l: b.left, t: b.top, r: b.right, b: b.bottom });
  }
  return out;
}

/** How tall a band a viewer lays over the window's foot, as the page last measured it (page-chrome.js, hostFoot). */
export const footOf = (doc) => parseFloat(doc.defaultView.getComputedStyle(doc.documentElement).getPropertyValue('--host-foot')) || 0;
/** The window a floating thing may stand in: all of it but the band a viewer lays over its foot. */
export function roomOf(doc) {
  const band = footOf(doc);
  return { l: 0, t: 0, r: doc.documentElement.clientWidth, b: doc.defaultView.innerHeight - band };
}

/**
 * Where a card opens (Time + Color's; Play's, with the key it belongs to): right under its key, else under the bar of
 * keys, else beside the column where that is full of keys (the scissors on), and over none of them. It is measured with
 * its styles' own height, so it is asked for before a height is set on it. Returns { left, top, room }.
 */
export function placeUnderBar(card, { key = null } = {}) {
  const doc = card.ownerDocument;
  const win = roomOf(doc), w = card.offsetWidth, h = card.scrollHeight + 2, right = win.r - 8 - w;
  const bar = doc.querySelector('.win-foot'), row = doc.getElementById('ctrl-bar'), B = bar ? boxOf(bar) : null, places = [];
  const own = key ? boxOf(key) : null, left = own ? (own.l + own.r - w) / 2 : right;
  if (own) places.push({ left, top: own.b + 8 });
  if (B) places.push({ left, top: B.b + 14 }, { left: B.l - 16 - w, top: B.t }, { left: B.l - 16 - w, top: win.t });
  if (row) places.push({ left: right, top: boxOf(row).b + 8 }, { left: win.l, top: boxOf(row).b + 8 });
  if (!places.length) places.push({ left: right, top: win.t });
  return cardSpot({ w, h, win, keys: keysInSight(doc, { skip: card }), places });
}

/** What is open, by what its key says of it (aria-expanded, and aria-controls for which that is). */
const openNow = (doc) => [...doc.querySelectorAll('[aria-expanded="true"][aria-controls]')].map((key) => doc.getElementById(key.getAttribute('aria-controls'))).filter((el) => el && !el.hidden);
/**
 * Where the card at the price stands (sig-cost.js): beside the bar, level with the name, where the window has room there, and else under it (over the Surface under the keys at the top of the picture), as the word on a wrong name does (page.css,
 * .custom-pop). But a mouse that rests on the price has pressed nothing, and a card or a list that is open stays: where that is in the way this one goes to the left of it, or to its right, or under it. Measured as placeUnderBar measures a
 * card. Returns { left, top, room }.
 */
export function placeBesideBar(card) {
  const doc = card.ownerDocument, win = roomOf(doc), w = card.offsetWidth, row = doc.getElementById('ctrl-bar'), bar = boxOf(row), open = openNow(doc).map(boxOf), isBeside = bar.l - 16 - w >= win.l + 8;
  const top = isBeside ? bar.t : bar.b + (row.dataset.main === 'surface' ? 64 : 3), leftOf = (b) => ({ left: b.l - 16 - w, top });
  const places = isBeside ? [bar, ...open].map(leftOf) : [{ left: bar.l, top }, ...open.flatMap((b) => [{ left: b.r + 16, top }, { left: bar.l, top: b.b + 8 }])];
  return cardSpot({ w, h: card.scrollHeight + 2, win, keys: [...open, ...keysInSight(doc, { skip: card })], places });
}

/**
 * A menu at its key: a short list that goes as soon as one of its lines is chosen (Reload's places, centre-pop.js). It
 * opens right under the key that was held, whatever else is up, and over what is there, as a menu does; over the key
 * where under it there is no room for `least` pixels of it and over it there is more. key: the key held; w, h: the
 * menu's width and the height it would have; win: the window. Returns { left, top, room }, room being how tall it may
 * be there.
 * (His note of Thu 17 Dec 2026, 11:05, from the Pixel 10: "the long-press on the reload button, the menu shows up at a
 * weird place". It was placed as a card is, over no key: with Play's card open it stood under the picture, the whole
 * screen away from its key; with the phone on its side, under the keys' second row, or left of the cut cards.)
 */
export function menuSpot({ key, w, h, win, gap = 8, least = 132 }) {
  const left = clamp((key.l + key.r - w) / 2, win.l + gap, Math.max(win.l + gap, win.r - gap - w));
  const under = Math.max(0, win.b - gap - (key.b + gap)), over = Math.max(0, key.t - gap - (win.t + gap));
  if (under >= Math.min(h, least) || under >= over) return { left, top: key.b + gap, room: under };
  const tall = Math.min(h, over);
  return { left, top: key.t - gap - tall, room: over };
}

/** Where the menu of a key opens (menuSpot), measured as placeUnderBar measures a card. Returns { left, top, room }. */
export function placeAtKey(menu, key) {
  return menuSpot({ key: boxOf(key), w: menu.offsetWidth, h: menu.scrollHeight + 2, win: roomOf(menu.ownerDocument) });
}

/** A floating thing is put where the rule says, on whole pixels. spot: { left, top }. */
export function putAt(el, spot) {
  el.style.left = Math.round(spot.left) + 'px';
  el.style.top = Math.round(spot.top) + 'px';
}
/** Where the window is too short for all of it, it is as tall as the room there, `least` pixels at least, and the rest of it scrolls. */
export function capTo(el, room, least) {
  if (room > 0 && room < el.scrollHeight + 2) el.style.maxHeight = Math.max(least, Math.floor(room)) + 'px';
}

const barListeners = new Set();

/** Tell every card stood under the bar (Time + Color's, Play's) that the bar above it moved (e.g. #sig-pad opened or shut). */
export function barMoved() {
  for (const fn of [...barListeners]) fn();
}

/**
 * Watch for the bar above a floating card moving (window resize, #sig-pad opening/closing, or a height change of
 * #ctrl-bar). His note of Mon 14 Dec 2026, 16:11: "when the OrbiFold entry keypad is dismissed, the dialogs below are
 * moved up appropriately." Returns an unsubscribe function.
 */
export function watchBar(doc, fn) {
  barListeners.add(fn);
  const win = doc && doc.defaultView;
  if (win && typeof win.addEventListener === 'function') win.addEventListener('resize', fn);
  let ro = null;
  const RO = (win && win.ResizeObserver) || (typeof ResizeObserver === 'function' ? ResizeObserver : null);
  const bar = doc && typeof doc.getElementById === 'function' ? doc.getElementById('ctrl-bar') : null;
  if (RO && bar) {
    let seen = false;
    ro = new RO(() => { if (seen) fn(); else seen = true; });
    ro.observe(bar);
  }
  return () => {
    barListeners.delete(fn);
    if (win && typeof win.removeEventListener === 'function') win.removeEventListener('resize', fn);
    if (ro) ro.disconnect();
  };
}

/** Is what was pressed a key? (What the press puts away may move the key from under the finger: afterTap.) */
export const onKey = (el) => !!(el && typeof el.closest === 'function' && el.closest('button, a[href], input, select, label, [role="button"], [role="tab"], [role="slider"]'));

/**
 * A hand is about to press `key`: comes(isDown) once a mouse has rested on it a moment, `rest` ms (one that only passes over it asks for nothing), and as a
 * pointer goes down on it, a finger's some 80 ms before its press; leaves() as it goes. can(): whether a press there brings anything now.
 */
export function nearKey(key, { can = () => true, comes, leaves = () => {}, rest = 80 }) {
  let dwells = 0;
  const come = (isDown) => { clearTimeout(dwells); if (can()) comes(isDown); };
  key?.addEventListener('pointerenter', (ev) => { if (ev.pointerType !== 'touch') dwells = setTimeout(come, rest, false); });
  key?.addEventListener('pointerleave', () => { clearTimeout(dwells); leaves(); });
  key?.addEventListener('pointerdown', () => come(true));
}

/**
 * Do `fn` once the tap that has just come up has reached its key: after its click, or a moment later where none comes.
 * The browser asks anew what is under the finger for the click, some time after the finger has gone, and on a busy
 * machine a page that had begun to move by then gave it to nothing.
 */
export function afterTap(fn) {
  let timer = 0;
  const go = () => { document.removeEventListener('click', heard, true); fn(); };
  const heard = () => { clearTimeout(timer); timer = setTimeout(go, 0); };
  document.addEventListener('click', heard, true);
  timer = setTimeout(go, 400);
}

/**
 * A tap outside a thing puts it away: a press that comes up on its pointer within 8 px of where it went down (not a drag,
 * not a cancelled press). `down(ev)`, asked as a press comes down (capture), answers what to keep of it, or nothing;
 * `tap(ev, kept)` hears the tap. The views' note and the list of prints (the pad of signs keeps its own, with timers).
 */
export function dismissOutside(down, tap) {
  if (typeof document === 'undefined' || typeof document.addEventListener !== 'function') return;     // (a card tried with no page round it)
  let held = null;
  document.addEventListener('pointerdown', (ev) => {
    held = null;
    const kept = down(ev);
    if (kept) held = { id: ev.pointerId, x: ev.clientX, y: ev.clientY, kept };
  }, true);
  const end = (ev) => {
    const t = held;
    if (!t || ev.pointerId !== t.id) return;
    held = null;
    if (ev.type !== 'pointerup' || Math.hypot(ev.clientX - t.x, ev.clientY - t.y) >= 8) return;
    tap(ev, t.kept);
  };
  document.addEventListener('pointerup', end, true);
  document.addEventListener('pointercancel', end, true);
}

/** A press outside the card and off its key (which shuts it itself): Play's card and Time + Color's go as it comes down. */
export const outsideOf = (target, card, key) => !card.contains(target) && !(key && key.contains(target));

/** A second tap that comes sooner than this after the first, ms, is no choice among what has come under the finger; nor is one a little later on the bare ground of a sheet that lies over the page. */
const TWICE_MS = 600, LATE_MS = 1500;
/**
 * Tapped twice at one place a key opens and shuts, and nothing else is pressed. What a key opens leaves it free, or under the finger, wherever there is room for that. A sheet that lies over the page has none (the book and
 * Time + Color on a phone, the (i) there and on an iPad held upright), nor has a list while it slides in, and the scissors on a phone take the bar up with them: the second tap landed on what had come, and chose it. So for TWICE_MS the
 * place of a key that has opened something presses that key still, whatever lies there by then. Every key that says whether it is open (aria-expanded) has it, by a press and by a hold. A tap that comes later is one on what is seen there.
 */
export function ownPlaces(win = window) {
  const isOpen = (key) => key.getAttribute('aria-expanded') === 'true', within = (b, ev) => ev.clientX >= b.l - 4 && ev.clientX <= b.r + 4 && ev.clientY >= b.t - 4 && ev.clientY <= b.b + 4;
  let last = null, taken = null, until = 0;                 // (last: the shut key that was pressed last, where it stood, and since when what it opened has been there; taken: the same, while a tap that is its own is down; until: that tap's click is nobody's)
  const drop = (ev) => { ev.preventDefault(); ev.stopImmediatePropagation(); };
  win.addEventListener('pointerdown', (ev) => {
    const was = last, key = ev.target?.closest?.('[aria-expanded]');
    last = taken = null; until = 0;
    if (ev.isPrimary === false) return;
    const lies = onKey(ev.target), most = !lies && ev.target?.closest?.('dialog, .tc-pop') ? LATE_MS : TWICE_MS;
    if (was?.isUp && stampOf(ev) - was.at <= most && within(was.box, ev) && !was.key.contains(ev.target) && isOpen(was.key)) {
      taken = { ...was, id: ev.pointerId };
      if (lies) drop(ev);                                    // (on bare ground it may be a pull that begins there, and whoever hears those does)
      return;
    }
    if (key && !isOpen(key)) last = { key, box: boxOf(key), at: 0, isUp: false, id: ev.pointerId };
  }, true);
  win.addEventListener('pointerup', (ev) => {
    if (last && ev.pointerId === last.id) { last.at = stampOf(ev); last.isUp = true; }
    if (!taken || ev.pointerId !== taken.id) return;
    const { key, box } = taken;
    taken = null; until = stampOf(ev) + 400;
    // (a hair beside the key, on the bare ground of the bar, it has shut a card that goes as a press comes down beside it: pressed as well, the key would bring that back)
    if (within(box, ev) && isOpen(key)) key.click();
  }, true);
  win.addEventListener('pointercancel', () => { last = taken = null; }, true);
  win.addEventListener('click', (ev) => {
    // (the browser's own click for such a tap comes a moment after, and asks anew what lies there: the key itself, now that all is shut. The key's comes from here, and is not the browser's)
    if (ev.isTrusted !== false && stampOf(ev) <= until) { until = 0; drop(ev); return; }
    // (what the press has opened is there once it has been worked through: the scissors take half a second on a surface with many cuts)
    const it = last;
    if (it?.key.contains(ev.target)) setTimeout(() => { it.at = Math.max(it.at, performance.now()); });
  }, true);
  win.addEventListener('contextmenu', (ev) => { if (taken) drop(ev); }, true);
}

/** The page goes up by `by` px, and has the room for it at its foot, under `el`. */
function pageUp(el, by, still) {
  const room = document.documentElement.scrollHeight - window.innerHeight - window.scrollY;
  if (by > room) el.style.marginBottom = Math.ceil(by - room) + 'px';
  window.scrollBy({ top: by, behavior: still ? 'auto' : 'smooth' });
}
/** The page is scrolled by what of a list under the bar, `el`, hangs below the window, the bar staying in sight. key: the one that opened it goes up by half of itself at the most, and stays under the finger. */
export function scrollIntoSight(el, still, key = null) {
  const over = el.getBoundingClientRect().bottom + (key ? 0 : 6) - (window.innerHeight - footOf(document));
  const by = Math.round(Math.min(over, el.parentElement.getBoundingClientRect().top - 4, key ? key.offsetHeight / 2 : Infinity));
  if (by > 0) pageUp(el, by, still);
}
/**
 * `change` unrolls something over `key`, or rolls it up, in the list `el`: the list goes along, or where it has all of its height the page, and the key stays where it is in the window, under the finger that has pressed it.
 */
export function changeOver(el, key, change) {
  const topOf = () => key.getBoundingClientRect().top, was = topOf();
  change();
  el.style.marginBottom = '';
  if (el.scrollHeight > el.clientHeight + 1) el.scrollTop += topOf() - was;
  const by = topOf() - was;
  if (Math.abs(by) > 0.5) pageUp(el, by, true);
}

/**
 * A list that stands in the page, under the bar that opens it (the prints' on a phone, as the views' has from the
 * first, views-stand.js): it slides open and shut, and the page is scrolled by what of it hangs below the window, the
 * bar staying in sight, and its key under the finger. `inPage()` says whether the list stands in the page now, or floats, as its styles have it.
 */
export function createDrawer(el, key = null) {
  const still = calmMotion();
  let timer = 0;
  const plain = () => { clearTimeout(timer); timer = 0; el.style.transition = ''; el.style.maxHeight = ''; };
  /** How tall it stands on its way open or shut; 0 where it is on no way. (Its key pressed twice quickly turns it back
   *  from there: shut again at a third of its height, it stood whole for a frame first.) */
  const onWay = () => (timer ? el.getBoundingClientRect().height : 0);
  const slide = (open, begun = 0) => {
    const was = open ? begun : onWay();
    plain();
    const tall = el.getBoundingClientRect().height, from = open ? Math.min(was, tall) : was || tall, to = open ? tall : 0, ms = open ? 180 : 150;
    const done = () => { plain(); if (open) scrollIntoSight(el, still, key); else { el.hidden = true; el.style.marginBottom = ''; } };
    if (still || !(tall > 1)) { done(); return; }
    el.style.transition = 'none'; el.style.maxHeight = from + 'px';
    void el.offsetHeight;                                  // (the start is laid out before the run is asked for)
    el.style.transition = `max-height ${ms}ms ${open ? 'cubic-bezier(0.2, 0.7, 0.2, 1)' : 'ease-in'}, margin-bottom ${ms}ms ease-in`;
    el.style.maxHeight = to + 'px';
    if (!open) el.style.marginBottom = '0px';
    timer = setTimeout(done, ms + 30);
  };
  return { inPage: () => getComputedStyle(el).position === 'static', open: (begun = 0) => slide(true, begun), shut: () => slide(false), onWay, plain };
}
