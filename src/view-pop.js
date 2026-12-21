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
import { afterTap, capTo, dismissOutside, onKey, outsideOf, placeUnderBar, putAt } from './float-place.js';
import { createPopFrame, focusQuiet, placeChip, walkList, watchLines, wordsOf } from './pop-card.js';
import { fillViews, markViews, takeView, viewLineOf } from './view-list.js';
import { createParamRow, createTurnRow, createZoomRow } from './view-pop-rows.js';

export { VIEW_ZOOM_DETENTS, zoomOfSlider, sliderOfZoom, zoomText, detentAt, angleAt, turnBetween, restOn } from './view-pop-rows.js';

/** How much of the card a place must hold for the card to stand there (float-place.js, placeUnderBar). */
export const VIEW_CARD_LEAST = 120;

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
  const viewsBox = q('view-views'), nowName = q('view-now'), placesRow = q('view-places-row'), placesBox = q('view-places');
  const zoomRow = createZoomRow({ row: q('view-zoom-row'), zoomIn: q('view-zoom'), out: q('view-zoom-out'), ticks: q('view-zoom-ticks'), zoom: deps.zoom, zoomBy: deps.zoomBy });
  const paramRow = createParamRow({ pop, row: q('view-param-row'), name: q('view-param-name'), paramIn: q('view-param'), out: q('view-param-out'), param: deps.param, setParam: deps.setParam });
  const turnRow = createTurnRow({ pop, row: q('view-turn-row'), dial: q('view-dial'), canTurn: deps.canTurn, turnBy: deps.turnBy });
  const frame = createPopFrame({ pop, key: deps.key, place, close, onOpen: deps.onOpen, onClose: deps.onClose });
  let viewsSig = '', placesSig = null, places = [], timer = 0;

  // ---- the views
  function viewKey(v, id) {
    const b = doc.createElement('button');
    b.type = 'button'; b.className = 'view-opt'; b.dataset.view = id; b.setAttribute('role', 'radio');
    const name = v.nameOf(id) || id;
    b.title = name; b.setAttribute('aria-label', name);
    const pic = typeof v.picOf === 'function' ? v.picOf(id) : null;
    if (pic) b.append(pic); else b.textContent = name;
    return b;
  }
  function syncViews() {
    const v = deps.views();
    const sig = (v.family || '') + ':' + v.ids.join();
    if (sig !== viewsSig) { viewsSig = sig; fillViews(viewsBox, v, (id) => viewKey(v, id)); }
    markViews(viewsBox, v, v.whyNot);
    if (nowName) nowName.textContent = v.family ? (v.nameOf(v.now) || '') : '';
    viewsBox.hidden = v.ids.length === 0;
    // (more than six views: the styles draw them a little smaller where a mouse points, so that they stay one row)
    if ((viewsBox.dataset.many === '1') !== (v.ids.length > 6)) { if (v.ids.length > 6) viewsBox.dataset.many = '1'; else delete viewsBox.dataset.many; }
  }
  const take = (b) => takeView(b, { now: () => deps.views().now, onWhy: deps.onWhy, setView: (id) => { deps.setView(id); turnRow.begin(); sync(); } });
  viewsBox.addEventListener('click', (ev) => { const b = viewLineOf(ev, '.view-opt'); if (b) take(b); });
  viewsBox.addEventListener('keydown', (ev) => walkList(ev, [...viewsBox.children], (b) => { b.focus({ preventScroll: true }); take(b); }));

  // ---- the places
  function placeKey(pt, i) {
    const b = doc.createElement('button');
    b.type = 'button'; b.className = 'path-way view-place'; b.dataset.idx = String(i); b.dataset.placeId = pt.id;
    if (pt.title) { b.title = pt.title; b.setAttribute('aria-label', pt.title); }
    b.append(placeChip(doc, pt));
    return b;
  }
  function homeKey() {
    const b = doc.createElement('button');
    b.type = 'button'; b.className = 'path-way view-home'; b.dataset.home = '1';
    b.title = 'Home'; b.setAttribute('aria-label', 'Home');
    b.textContent = 'Home';
    return b;
  }
  function syncPlaces() {
    places = typeof deps.places === 'function' ? (deps.places() || []) : [];
    const sig = places.map((x) => `${x.id}:${x.label}:${x.color || ''}`).join('|');
    if (sig !== placesSig) {
      placesSig = sig;
      placesBox.textContent = '';
      placesBox.append(homeKey());
      places.forEach((pt, i) => { placesBox.append(placeKey(pt, i)); });
      lit.off();
    }
    const kept = typeof deps.kept === 'function' ? deps.kept() : null;
    for (const b of placesBox.children) if (b.dataset.placeId !== undefined) b.setAttribute('aria-pressed', String(kept !== null && b.dataset.placeId === kept));
  }
  const lit = watchLines(placesBox, '.view-place', { isOpen: frame.isOpen, valueOf: (b) => Number(b.dataset.idx), onLine: (i) => { if (typeof deps.onPlaceHover === 'function') deps.onPlaceHover(i === null ? null : places[i]); } });
  placesBox.addEventListener('click', (ev) => {
    lit.pressed();
    const el = ev.target instanceof Element ? ev.target : null;
    if (!el) return;
    if (el.closest('.view-home')) { lit.off(); turnRow.begin(); deps.goHome(); sync(); return; }
    const b = lit.lineOf(el), pt = b && places[Number(b.dataset.idx)];
    if (pt) { lit.off(); deps.goPlace(pt); sync(); }
  });

  // ---- the card
  const inSight = () => !!deps.views().family && (typeof deps.shown !== 'function' || !!deps.shown());
  function sync() {
    if (!frame.isOpen()) return;
    // (a surface with no views, or the Surface's tab in front: the key is away, and so is its card)
    if (!inSight()) { close(false); return; }
    const tall = pop.scrollHeight;
    syncViews(); zoomRow.sync(); paramRow.sync(); turnRow.sync(); syncPlaces();
    if (pop.scrollHeight !== tall) place();
  }

  const closeBtn = q('view-close');
  if (closeBtn) closeBtn.addEventListener('click', (ev) => close(ev.detail === 0));
  // (a tap anywhere else puts it away, as it puts the views' list away: a press that comes up where it went down, on
  //  any pointer. A drag does not: a hand may slide, turn or pinch the picture with the card up, and the card shows
  //  what that did. His note of Fri 11 Dec 2026, 21:57: "tapping or clicking outside of the dialog should dismiss it.")
  if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
    dismissOutside((ev) => {
      if (!frame.isOpen() || !(ev.target instanceof Element)) return null;
      return outsideOf(ev.target, pop, deps.key) ? {} : null;
    }, (ev) => {
      if (!frame.isOpen()) return;
      // (a key that was tapped still gets its press: the card goes once the tap has reached it)
      if (onKey(ev.target)) afterTap(() => close(false)); else close(false);
    });
  }

  // (under its key, or under the bar of keys, over none of them: as Play's card stands. Where the window is too short
  //  for all of it, it is as tall as the room and the rest of it scrolls.)
  function place() {
    if (!frame.isOpen()) return;
    pop.style.maxHeight = '';
    // (a place that holds 120 px of it is taken, the rest of it scrolling: on a phone that is under the bar, with the
    //  picture whole over it, and with a radial view's extra row in Spacesheep's frame too; a card's usual 300 px would
    //  send it up over the picture it is there to change)
    const p = placeUnderBar(pop, { key: deps.key, least: VIEW_CARD_LEAST });
    putAt(pop, p);
    capTo(pop, p.room, 120);
  }

  function openPop() {
    if (frame.isOpen()) return;
    // (a surface with no views has no card, and neither has the Surface's tab in front: the key is away)
    if (!inSight()) return;
    frame.show();
    viewsSig = ''; placesSig = null; zoomRow.reset(); turnRow.reset(); paramRow.reset();
    syncViews(); zoomRow.sync(true); paramRow.sync(); turnRow.sync(); syncPlaces(); place();
    frame.listen();
    // (what the hand does to the picture meanwhile is shown here too: the zoom's number, the view in front, the kept place)
    timer = setInterval(sync, 150);
    lit.quietly(() => focusQuiet(viewsBox.querySelector('[aria-checked="true"]') || viewsBox.firstElementChild || q('view-zoom')));
  }
  function close(back = false) {
    if (!frame.isOpen()) return;
    frame.hide();
    pop.style.maxHeight = '';
    lit.off();
    frame.unlisten();
    if (timer) { clearInterval(timer); timer = 0; }
    frame.left(back);
  }

  return {
    open: openPop, close, sync, isOpen: frame.isOpen,
    state: () => {
      const v = deps.views(), zs = deps.zoom();
      return {
        open: frame.isOpen(),
        views: [...viewsBox.children].map((b) => ({ id: b.dataset.view, on: b.getAttribute('aria-checked') === 'true', pic: !!b.querySelector('svg'), ...(b.dataset.why ? { why: b.dataset.why } : null) })),
        now: v.now, nowName: nowName ? nowName.textContent : '',
        zoom: zs ? zs.z : null, ...zoomRow.state(),
        param: paramRow.state(),
        ...turnRow.state(),
        places: places.map((x) => ({ id: x.id, label: x.label })), placesShown: !placesRow.hidden,
        kept: typeof deps.kept === 'function' ? deps.kept() : null,
        words: wordsOf(pop),
      };
    },
  };
}
