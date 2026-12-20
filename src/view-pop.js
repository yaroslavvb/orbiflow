// The card of the view: the views' key held (or pressed with the right button, or the menu key), or a line of the
// views' list held. His typed ask of Sat 19 Dec 2026: "design a menu that pops up on long-press on the perspective menu
// (halfsphere/band/etc), it's an in-depth dialogue with many options for perspective and ways to customize it".
//
// A press on the key is still the short list (page-views.js). The card has the same views and, under them, what can be
// asked of the one in front: how large it is, how it is turned, and what stands in its middle. Each of them is state the
// page already has and a hand already changes (a wheel, two fingers, Reload's list), so nothing here is new to the
// address, and each control drives the motion the hand's gesture drives: the zoom is the + and − keys' (D.zoomBy), the
// turn the wheel's (D.turnBy), both played out through the picture's shutter; a place is Reload's list's.
//
// A row that does not apply to the view in front is not there (a band and a frieze's strip have no turn), and a surface
// with no named place has Home alone to centre on. Names, no sentences (principle 9): Zoom, Turn, Centre.
//
// It is put away by its own key, by Escape, by a tap anywhere else, and by the views' list or another card opening.
import { afterTap, dismissOutside, onKey, placeUnderBar, watchBar } from './float-place.js';
import { wheelSlide } from './wheel-slide.js';
import { genChipEl } from './gen-chip.js';
import { placeIcon } from './gen-names.js';

const NS = 'http://www.w3.org/2000/svg';

/** How much of the card a place must hold for the card to stand there (float-place.js, placeUnderBar). */
export const VIEW_CARD_LEAST = 120;
/** The zooms the card marks under its slider. */
export const VIEW_ZOOM_DETENTS = Object.freeze([0.5, 1, 2, 4, 8]);
/** The slider goes by the zoom's logarithm to base 2, so that a doubling is the same way anywhere on it. */
export const zoomOfSlider = (v) => 2 ** Number(v);
export const sliderOfZoom = (z) => Math.log2(Math.max(1e-9, z));
/** A zoom as the card writes it: the number alone, a half as a fraction (as Play's card writes its pace). */
export function zoomText(z) {
  if (!Number.isFinite(z) || !(z > 0)) return '';
  if (Math.abs(z - 0.5) < 0.005) return '½';
  if (z >= 99.5) return String(Math.round(z));
  if (z >= 9.95) return z.toFixed(0);
  const t = z.toFixed(z < 0.995 ? 2 : 1);
  return t.replace(/\.0+$/, '').replace(/(\.\d*[1-9])0+$/, '$1');
}
/** Where a detent stands along the slider, 0 at its low end and 1 at its high end; null where the slider does not reach it. */
export function detentAt(z, min, max) {
  const lo = sliderOfZoom(min), hi = sliderOfZoom(max), v = sliderOfZoom(z);
  if (!(hi > lo) || v < lo - 1e-9 || v > hi + 1e-9) return null;
  return (v - lo) / (hi - lo);
}
/** The angle from a middle to a point, in the screen's own sense (clockwise as y grows downward), in radians. */
export const angleAt = (x, y) => Math.atan2(y, x);
/** The shorter way round from one angle to another, in (-pi, pi]. */
export const turnBetween = (a, b) => { let d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d <= -Math.PI) d += 2 * Math.PI; return d; };

/**
 * Where a slider's number comes to rest: on `own` when it is within `snap` of it, and where the hand left it
 * otherwise. A radial view's number rests on the one its surface gives it (page.js, param), so that a hand can put it
 * back; with no `own`, or no `snap`, nothing rests anywhere.
 */
export const restOn = (v, own, snap) => (Number.isFinite(own) && snap > 0 && Math.abs(v - own) <= snap + 1e-9 ? own : v);

/**
 * deps: { pop, key,
 *         views() → { family, ids, now, nameOf(id), picOf(id) → Element | null, whyNot?(id) → '' | the few words
 *           that say why a view cannot be had now (it is gray, and a press on it says them) },  setView(id),
 *         onWhy?(el, text) (says a gray view's words at it),
 *         zoom() → { z, min, max },  zoomBy(dLog),
 *         param?() → { name, v, min, max, own?, snap? } | null (the view's own number: a radial view's reach; `own` is
 *         what the surface gives it, where the slider comes to rest within `snap`),  setParam?(v),
 *         canTurn() → bool,  turnBy(radians, clockwise on the screen positive),
 *         places() → [{ id, label, color?, title?, ... }],  kept() → id | null,  goPlace(pt),  goHome(),
 *         onPlaceHover?(pt | null), shown?() → bool (the key is in sight), onOpen?(), onClose?() }
 */
export function createViewPop(deps) {
  const pop = deps.pop;
  if (!pop) return { open() {}, close() {}, isOpen: () => false, sync() {}, state: () => ({ open: false }) };
  const doc = pop.ownerDocument;
  const q = (id) => pop.querySelector('#' + id);
  const viewsBox = q('view-views'), nowName = q('view-now');
  const zoomRow = q('view-zoom-row'), zoomIn = q('view-zoom'), zoomOut = q('view-zoom-out'), tickRow = q('view-zoom-ticks');
  const paramRow = q('view-param-row'), paramIn = q('view-param'), paramOut = q('view-param-out'), paramName = q('view-param-name');
  const turnRow = q('view-turn-row'), dial = q('view-dial');
  const placesRow = q('view-places-row'), placesBox = q('view-places');
  const closeBtn = q('view-close');
  let open = false, stopBar = null, timer = 0;
  let viewsSig = '', placesSig = null, zoomKey = '', asked = null, zoomHeld = false, turned = 0, dialHeld = null;
  let places = [], hovered = -1, hoverKind = '', pressing = false, paramHeld = false, paramKey = '';

  const svgEl = (name, attrs = {}) => { const e = doc.createElementNS(NS, name); for (const k in attrs) e.setAttribute(k, attrs[k]); return e; };

  // ---- the views
  function syncViews() {
    const v = deps.views();
    const whyNot = (id) => (typeof v.whyNot === 'function' ? v.whyNot(id) || '' : '');
    const sig = (v.family || '') + ':' + v.ids.join();
    if (sig !== viewsSig) {
      viewsSig = sig;
      const had = viewsBox.contains(doc.activeElement);
      viewsBox.textContent = '';
      for (const id of v.ids) {
        const b = doc.createElement('button');
        b.type = 'button'; b.className = 'view-opt'; b.dataset.view = id; b.setAttribute('role', 'radio');
        const name = v.nameOf(id) || id;
        b.title = name; b.setAttribute('aria-label', name);
        const pic = typeof v.picOf === 'function' ? v.picOf(id) : null;
        if (pic) b.append(pic); else b.textContent = name;
        viewsBox.append(b);
      }
      if (had) { const at = viewsBox.querySelector('[data-view="' + v.now + '"]') || viewsBox.firstElementChild; if (at) at.focus({ preventScroll: true }); }
    }
    for (const b of viewsBox.children) {
      const on = b.dataset.view === v.now, why = on ? '' : whyNot(b.dataset.view), name = v.nameOf(b.dataset.view) || b.dataset.view;
      b.setAttribute('aria-checked', String(on)); b.tabIndex = on ? 0 : -1;
      // (a view that cannot be had now is gray and says why when pressed: principle 6, no dead press)
      if ((b.dataset.why || '') !== why) {
        if (why) { b.dataset.why = why; b.dataset.none = '1'; b.setAttribute('aria-disabled', 'true'); b.title = name + ': ' + why; }
        else { delete b.dataset.why; delete b.dataset.none; b.removeAttribute('aria-disabled'); b.title = name; }
      }
    }
    if (nowName) nowName.textContent = v.family ? (v.nameOf(v.now) || '') : '';
    viewsBox.hidden = v.ids.length === 0;
    // (more than six views: the styles draw them a little smaller where a mouse points, so that they stay one row)
    if ((viewsBox.dataset.many === '1') !== (v.ids.length > 6)) { if (v.ids.length > 6) viewsBox.dataset.many = '1'; else delete viewsBox.dataset.many; }
  }

  // ---- the zoom
  function syncZoom(force = false) {
    const zs = deps.zoom();
    if (!zs || !(zs.z > 0)) { zoomRow.hidden = true; tickRow.hidden = true; return; }
    zoomRow.hidden = false;
    const key = `${zs.min}|${zs.max}`;
    if (key !== zoomKey || force) {
      zoomKey = key;
      zoomIn.min = String(sliderOfZoom(zs.min)); zoomIn.max = String(sliderOfZoom(zs.max));
      let shown = 0;
      for (const b of tickRow.children) {
        const at = detentAt(Number(b.dataset.zoom), zs.min, zs.max);
        b.hidden = at === null;
        if (at !== null) { b.style.setProperty('--at', at.toFixed(6)); shown++; }
      }
      tickRow.hidden = shown === 0;
    }
    // (while a hand holds the slider it stands where the hand put it; the picture comes after it, eased)
    if (!zoomHeld) {
      const v = Math.max(Number(zoomIn.min), Math.min(Number(zoomIn.max), sliderOfZoom(zs.z)));
      if (Math.abs(Number(zoomIn.value) - v) > 0.004) zoomIn.value = String(v);
      asked = null;
    }
    zoomOut.textContent = zoomText(zs.z);
    for (const b of tickRow.children) b.setAttribute('aria-pressed', String(Math.abs(zs.z / Number(b.dataset.zoom) - 1) < 0.01));
  }
  /** The picture is asked to go the way from where it was last asked to (or stands) to the zoom `z`. */
  function zoomTo(z) {
    const zs = deps.zoom();
    if (!zs || !(zs.z > 0)) return;
    const want = Math.max(zs.min, Math.min(zs.max, z)), from = asked !== null ? asked : zs.z;
    const d = Math.log(want) - Math.log(from);
    asked = want;
    if (Math.abs(d) > 1e-6) deps.zoomBy(d);
  }

  // ---- the view's own number (a radial view's reach, the soft disc's pull): there where the view has one
  const paramText = (v) => String(Math.round(v * 100) / 100);
  function syncParam() {
    const pr = paramRow && typeof deps.param === 'function' ? deps.param() : null;
    if (!paramRow) return;
    // (the card is told whether the row is there: a phone's card lays its rows out by it, page.css)
    const has = pr ? '1' : '0';
    if (pop.dataset.param !== has) pop.dataset.param = has;
    if (!pr) { if (!paramRow.hidden) paramRow.hidden = true; paramKey = ''; return; }
    if (paramRow.hidden) paramRow.hidden = false;
    const key = `${pr.name}|${pr.min}|${pr.max}`;
    if (key !== paramKey) {
      paramKey = key;
      paramName.textContent = pr.name; paramIn.setAttribute('aria-label', pr.name);
      paramIn.min = String(pr.min); paramIn.max = String(pr.max);
    }
    if (!paramHeld && Math.abs(Number(paramIn.value) - pr.v) > 1e-6) paramIn.value = String(pr.v);
    paramOut.textContent = paramText(pr.v);
  }

  // ---- the turn: a wheel that is turned by the hand, and the picture turns as far
  let dialNodes = null;
  function ensureDial() {
    if (dialNodes || !dial) return dialNodes;
    dial.setAttribute('viewBox', '-56 -56 112 112');
    while (dial.firstChild) dial.removeChild(dial.firstChild);
    const ring = svgEl('circle', { cx: 0, cy: 0, r: 40, class: 'path-ring' });
    dial.append(ring);
    for (let k = 0; k < 12; k++) {
      const a = (k * Math.PI) / 6, r0 = k % 3 === 0 ? 32 : 35;
      dial.append(svgEl('path', { d: `M ${(r0 * Math.cos(a)).toFixed(2)} ${(r0 * Math.sin(a)).toFixed(2)} L ${(38 * Math.cos(a)).toFixed(2)} ${(38 * Math.sin(a)).toFixed(2)}`, class: 'view-dial-tick' + (k % 3 === 0 ? ' major' : '') }));
    }
    const hand = svgEl('g', { class: 'view-dial-hand' });
    hand.append(svgEl('path', { d: 'M 0 0 L 0 -40', class: 'view-dial-arm' }), svgEl('circle', { cx: 0, cy: -40, r: 6.5, class: 'view-dial-knob' }));
    dial.append(hand);
    dialNodes = { hand };
    return dialNodes;
  }
  function drawDial() {
    const n = ensureDial();
    if (!n) return;
    const deg = (turned * 180) / Math.PI;
    n.hand.setAttribute('transform', `rotate(${deg.toFixed(2)})`);
    const shown = ((Math.round(deg) % 360) + 360) % 360;
    dial.setAttribute('aria-valuenow', String(shown));
    dial.setAttribute('aria-valuetext', `${shown} degrees`);
  }
  function turnBy(a) {
    if (!Number.isFinite(a) || !a || !deps.canTurn()) return;
    turned += a;
    deps.turnBy(a);
    drawDial();
  }
  function syncTurn() {
    const can = !!deps.canTurn();
    if (turnRow.hidden !== !can) { turnRow.hidden = !can; if (!can) { turned = 0; dialHeld = null; } }
    // (the styles lay the other rows out by whether the wheel is there)
    pop.dataset.turn = can ? '1' : '0';
    if (can) drawDial();
  }

  // ---- the places
  function setHover(i, kind) {
    const next = i >= 0 && i < places.length ? i : -1;
    if (next === hovered) { if (next >= 0) hoverKind = kind; return; }
    hovered = next; hoverKind = next < 0 ? '' : kind;
    if (typeof deps.onPlaceHover === 'function') deps.onPlaceHover(next < 0 ? null : places[next]);
  }
  function syncPlaces() {
    places = typeof deps.places === 'function' ? (deps.places() || []) : [];
    const sig = places.map((x) => `${x.id}:${x.label}:${x.color || ''}`).join('|');
    if (sig !== placesSig) {
      placesSig = sig;
      placesBox.textContent = '';
      const home = doc.createElement('button');
      home.type = 'button'; home.className = 'path-way view-home'; home.dataset.home = '1';
      home.title = 'Home'; home.setAttribute('aria-label', 'Home');
      home.textContent = 'Home';
      placesBox.append(home);
      places.forEach((pt, i) => {
        const b = doc.createElement('button');
        b.type = 'button'; b.className = 'path-way view-place'; b.dataset.idx = String(i); b.dataset.placeId = pt.id;
        if (pt.title) { b.title = pt.title; b.setAttribute('aria-label', pt.title); }
        b.append(genChipEl(doc, { label: pt.label, parts: [{ text: pt.label, color: pt.color || null }], icon: placeIcon(pt) }));
        placesBox.append(b);
      });
      setHover(-1, '');
    }
    const kept = typeof deps.kept === 'function' ? deps.kept() : null;
    for (const b of placesBox.children) if (b.dataset.placeId !== undefined) b.setAttribute('aria-pressed', String(kept !== null && b.dataset.placeId === kept));
  }

  function sync() {
    if (!open) return;
    // (a surface with no views, or the Surface's tab in front: the key is away, and so is its card)
    if (!deps.views().family || (typeof deps.shown === 'function' && !deps.shown())) { close(false); return; }
    const tall = pop.scrollHeight;
    syncViews(); syncZoom(); syncParam(); syncTurn(); syncPlaces();
    if (pop.scrollHeight !== tall) place();
  }

  // ---- hands
  viewsBox.addEventListener('click', (ev) => {
    const b = ev.target instanceof Element ? ev.target.closest('.view-opt') : null;
    if (!b || !b.dataset.view) return;
    if (b.dataset.why) { if (typeof deps.onWhy === 'function') deps.onWhy(b, b.dataset.why); return; }
    // (the view in front does nothing: putting it in front anew would take the picture home, as in the list)
    if (b.dataset.view !== deps.views().now) { deps.setView(b.dataset.view); turned = 0; sync(); }
  });
  viewsBox.addEventListener('keydown', (ev) => {
    const rows = [...viewsBox.children], i = rows.indexOf(doc.activeElement), n = rows.length;
    const to = (j) => {
      ev.preventDefault(); ev.stopPropagation();
      if (!n) return;
      const b = rows[((j % n) + n) % n];
      b.focus({ preventScroll: true });
      if (b.dataset.why) { if (typeof deps.onWhy === 'function') deps.onWhy(b, b.dataset.why); return; }
      if (b.dataset.view && b.dataset.view !== deps.views().now) { deps.setView(b.dataset.view); turned = 0; sync(); }
    };
    if (ev.key === 'ArrowRight' || ev.key === 'ArrowDown') to(i + 1);
    else if (ev.key === 'ArrowLeft' || ev.key === 'ArrowUp') to(i < 0 ? n - 1 : i - 1);
    else if (ev.key === 'Home') to(0);
    else if (ev.key === 'End') to(n - 1);
  });

  zoomIn.addEventListener('pointerdown', () => { zoomHeld = true; });
  const zoomLetGo = () => { zoomHeld = false; };
  zoomIn.addEventListener('pointerup', zoomLetGo);
  zoomIn.addEventListener('pointercancel', zoomLetGo);
  zoomIn.addEventListener('blur', zoomLetGo);
  zoomIn.addEventListener('input', () => { zoomTo(zoomOfSlider(zoomIn.value)); zoomOut.textContent = zoomText(asked !== null ? asked : deps.zoom().z); });
  tickRow.addEventListener('click', (ev) => {
    const b = ev.target instanceof Element ? ev.target.closest('.path-detent') : null;
    if (!b || b.hidden) return;
    const z = Number(b.dataset.zoom);
    if (!(z > 0)) return;
    zoomIn.value = String(sliderOfZoom(z));
    zoomTo(z);
  });
  wheelSlide(zoomIn, { over: zoomIn.parentElement || zoomIn });

  if (paramIn) {
    paramIn.addEventListener('pointerdown', () => { paramHeld = true; });
    const paramLetGo = () => { paramHeld = false; };
    paramIn.addEventListener('pointerup', paramLetGo);
    paramIn.addEventListener('pointercancel', paramLetGo);
    paramIn.addEventListener('blur', paramLetGo);
    paramIn.addEventListener('input', () => {
      // (the slider comes to rest on the surface's own number, where the page says there is one: put back there, the
      //  number is the surface's again and follows the next surface)
      const pr = typeof deps.param === 'function' ? deps.param() : null;
      const at = Number(paramIn.value), v = pr ? restOn(at, pr.own, pr.snap) : at;
      if (v !== at) paramIn.value = String(v);
      if (typeof deps.setParam === 'function') deps.setParam(v);
      paramOut.textContent = paramText(v);
    });
    wheelSlide(paramIn, { over: paramIn.parentElement || paramIn });
  }

  if (dial) {
    const at = (ev) => { const b = dial.getBoundingClientRect(); return { x: ev.clientX - (b.left + b.width / 2), y: ev.clientY - (b.top + b.height / 2) }; };
    dial.addEventListener('pointerdown', (ev) => {
      const p = at(ev);
      dialHeld = { id: ev.pointerId, a: Math.hypot(p.x, p.y) >= 6 ? angleAt(p.x, p.y) : null };
      try { dial.setPointerCapture(ev.pointerId); } catch { /* (no capture: the move is read while over the dial) */ }
      ev.preventDefault();
    });
    dial.addEventListener('pointermove', (ev) => {
      if (!dialHeld || ev.pointerId !== dialHeld.id) return;
      const p = at(ev);
      if (Math.hypot(p.x, p.y) < 6) return;                 // (at the middle the hand has no angle)
      const a = angleAt(p.x, p.y);
      if (dialHeld.a !== null) turnBy(turnBetween(dialHeld.a, a));
      dialHeld.a = a;
    });
    const up = (ev) => { if (dialHeld && ev.pointerId === dialHeld.id) dialHeld = null; };
    dial.addEventListener('pointerup', up); dial.addEventListener('pointercancel', up);
    dial.addEventListener('keydown', (ev) => {
      const fine = (5 * Math.PI) / 180, coarse = Math.PI / 4;
      const d = ev.key === 'ArrowRight' || ev.key === 'ArrowDown' ? 1 : ev.key === 'ArrowLeft' || ev.key === 'ArrowUp' ? -1 : 0;
      if (d) { turnBy(d * (ev.shiftKey ? coarse : fine)); ev.preventDefault(); ev.stopPropagation(); return; }
      // (Home turns it back as far as the card has turned it)
      if (ev.key === 'Home' && Math.abs(turned) > 1e-9) { const back = -turned; turnBy(back); turned = 0; drawDial(); ev.preventDefault(); ev.stopPropagation(); }
    });
  }

  const idxOf = (el) => { const b = el instanceof Element ? el.closest('.view-place') : null; return b && placesBox.contains(b) ? Number(b.dataset.idx) : -1; };
  const hoverEvent = (ev) => {
    if (!open || ev.buttons || (ev.pointerType !== 'mouse' && ev.pointerType !== 'pen')) return;
    const i = idxOf(ev.target);
    if (i < 0) { if (hoverKind !== 'key') setHover(-1, ''); return; }
    setHover(i, ev.pointerType);
  };
  placesBox.addEventListener('pointerdown', (ev) => { pressing = true; if (ev.pointerType === 'touch') setHover(-1, ''); }, true);
  placesBox.addEventListener('pointerup', () => { setTimeout(() => { pressing = false; }, 0); }, true);
  placesBox.addEventListener('pointercancel', () => { pressing = false; if (hoverKind !== 'key') setHover(-1, ''); }, true);
  placesBox.addEventListener('pointerover', hoverEvent);
  placesBox.addEventListener('pointermove', hoverEvent);
  placesBox.addEventListener('pointerleave', () => { if (hoverKind !== 'key') setHover(-1, ''); });
  placesBox.addEventListener('focusin', (ev) => { if (!open || pressing) return; const i = idxOf(ev.target); if (i >= 0) setHover(i, 'key'); });
  placesBox.addEventListener('focusout', (ev) => { if (hoverKind === 'key' && idxOf(ev.relatedTarget) < 0) setHover(-1, ''); });
  placesBox.addEventListener('click', (ev) => {
    pressing = false;
    const el = ev.target instanceof Element ? ev.target : null;
    if (!el) return;
    if (el.closest('.view-home')) { setHover(-1, ''); turned = 0; deps.goHome(); sync(); return; }
    const i = idxOf(el);
    if (i >= 0 && places[i]) { setHover(-1, ''); deps.goPlace(places[i]); sync(); }
  });

  if (closeBtn) closeBtn.addEventListener('click', (ev) => close(ev.detail === 0));
  // (a tap anywhere else puts it away, as it puts the views' list away: a press that comes up where it went down, on
  //  any pointer. A drag does not: a hand may slide, turn or pinch the picture with the card up, and the card shows
  //  what that did. His note of Fri 11 Dec 2026, 21:57: "tapping or clicking outside of the dialog should dismiss it.")
  if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
    dismissOutside((ev) => {
      if (!open || !(ev.target instanceof Element)) return null;
      if (pop.contains(ev.target) || (deps.key && deps.key.contains(ev.target))) return null;
      return {};
    }, (ev) => {
      if (!open) return;
      // (a key that was tapped still gets its press: the card goes once the tap has reached it)
      if (onKey(ev.target)) afterTap(() => close(false)); else close(false);
    });
  }
  // (Escape shuts it wherever the keyboard is)
  const esc = (ev) => { if (open && ev.key === 'Escape') { close(true); ev.preventDefault(); ev.stopPropagation(); } };

  // (under its key, or under the bar of keys, over none of them: as Play's card stands. Where the window is too short
  //  for all of it, it is as tall as the room and the rest of it scrolls.)
  function place() {
    if (!open) return;
    pop.style.maxHeight = '';
    // (a place that holds 120 px of it is taken, the rest of it scrolling: on a phone that is under the bar, with the
    //  picture whole over it, and with a radial view's extra row in Spacesheep's frame too; a card's usual 300 px would
    //  send it up over the picture it is there to change)
    const p = placeUnderBar(pop, { key: deps.key, least: VIEW_CARD_LEAST });
    pop.style.left = Math.round(p.left) + 'px';
    pop.style.top = Math.round(p.top) + 'px';
    if (p.room > 0 && p.room < pop.scrollHeight + 2) pop.style.maxHeight = Math.max(120, Math.floor(p.room)) + 'px';
  }

  function openPop() {
    if (open) return;
    // (a surface with no views has no card, and neither has the Surface's tab in front: the key is away)
    if (!deps.views().family || (typeof deps.shown === 'function' && !deps.shown())) return;
    // (the other cards go first: what is up when the card is placed is what stays up beside it)
    if (deps.onOpen) deps.onOpen();
    open = true; pop.hidden = false;
    viewsSig = ''; placesSig = null; zoomKey = ''; asked = null; zoomHeld = false; turned = 0; dialHeld = null;
    if (deps.key) deps.key.setAttribute('aria-expanded', 'true');
    paramKey = ''; paramHeld = false;
    syncViews(); syncZoom(true); syncParam(); syncTurn(); syncPlaces(); place();
    doc.addEventListener('keydown', esc, true);
    stopBar = watchBar(doc, place);
    // (what the hand does to the picture meanwhile is shown here too: the zoom's number, the view in front, the kept place)
    timer = setInterval(sync, 150);
    const first = viewsBox.querySelector('[aria-checked="true"]') || viewsBox.firstElementChild || zoomIn;
    if (first) { pressing = true; try { first.focus({ preventScroll: true }); } catch { /* older browser */ } pressing = false; }
  }
  function close(back = false) {
    if (!open) return;
    open = false; pop.hidden = true;
    pop.style.maxHeight = '';
    setHover(-1, '');
    if (deps.key) deps.key.setAttribute('aria-expanded', 'false');
    doc.removeEventListener('keydown', esc, true);
    if (stopBar) { stopBar(); stopBar = null; }
    if (timer) { clearInterval(timer); timer = 0; }
    if (back && deps.key) { try { deps.key.focus({ preventScroll: true }); } catch { /* older browser */ } }
    if (deps.onClose) deps.onClose();
  }

  return {
    open: openPop, close, sync, isOpen: () => open,
    state: () => {
      const v = deps.views(), zs = deps.zoom();
      return {
        open,
        views: [...viewsBox.children].map((b) => ({ id: b.dataset.view, on: b.getAttribute('aria-checked') === 'true', pic: !!b.querySelector('svg'), ...(b.dataset.why ? { why: b.dataset.why } : null) })),
        now: v.now, nowName: nowName ? nowName.textContent : '',
        zoom: zs ? zs.z : null, slider: Number(zoomIn.value), min: Number(zoomIn.min), max: Number(zoomIn.max), zoomText: zoomOut.textContent,
        detents: [...tickRow.children].filter((b) => !b.hidden).map((b) => Number(b.dataset.zoom)),
        param: paramRow && !paramRow.hidden ? { name: paramName.textContent, v: Number(paramIn.value), min: Number(paramIn.min), max: Number(paramIn.max), text: paramOut.textContent } : null,
        turnShown: !turnRow.hidden, turned,
        places: places.map((x) => ({ id: x.id, label: x.label })), placesShown: !placesRow.hidden,
        kept: typeof deps.kept === 'function' ? deps.kept() : null,
        words: (pop.textContent || '').replace(/\s+/g, ' ').trim(),
      };
    },
  };
}
