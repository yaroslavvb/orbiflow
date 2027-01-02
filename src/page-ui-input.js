// page-ui-input.js — what the page hears before its parts do: the hands on the pattern's pane and on the window, the
// address, and the size of things. The keys of the bar are page-bar-keys.js, the keyboard page-keyboard.js.

import { chartOf } from './chart.js';
import { request } from './loop.js';
import { decode } from './model.js';
import { named } from './page-address.js';
import { sphereChartOf } from './sphere-chart.js';
import { euclidChartOf, euclidSubtype } from './euclid-chart.js';
import { toyOf } from './toy.js';
import { parseToplineParam } from './page-meter.js';
import { parseSyncConfig } from './vsync.js';
import { parseTierConfig } from './governor.js';
import { installBarKeys } from './page-bar-keys.js';
import { installKeyboard } from './page-keyboard.js';
import { installPenTapNormalizer } from './page-pen.js';
import { holdsAlt } from './place-hand.js';
import { wheelIsPinch, wheelModHeld } from './wheel-route.js';
import { ownPlaces } from './float-place.js';

/** Two that hear one thing hear it in the order they stand in here. */
export function installPageInputListeners({ page, ask, parts, dom }) {
  const all = { page, ask, parts, dom };
  ownPlaces();
  handsOnPane(all);
  handsOnWindow(all);
  const fingers = fingersDown();
  pinchesOnMagnifiedPage(fingers);
  pinchesBesidePicture(all, fingers);
  arrowsOnPane(all);
  cursorsOverPictures(all);
  cursorUnderAlt();
  pressesThatCatchPlay(all);
  pressesOnCardTabs(all);
  const { guestPress } = installBarKeys(all);
  addressTyped(all);
  addressRead(all);
  installKeyboard(all, guestPress);
  changesOfSize(all);

  // Global Apple Pencil tap normalizer (outside #famous, whose own has the key that opens it as well: pressed by both, the book opened and shut at once)
  const scrolledBy = (el) => { let s = window.scrollX + window.scrollY; for (let e = el; e; e = e.parentElement) s += e.scrollLeft + e.scrollTop; return s; };
  const penTapCtrl = installPenTapNormalizer({
    selector: 'button, [role="button"], [role="tab"], [role="option"], [role="menuitem"], [role="menuitemradio"], a[href], summary, label, input[type="checkbox"], input[type="radio"]',
    excludeSelector: '#famous, #famous-key',
    isBackdrop: (t) => typeof HTMLDialogElement !== 'undefined' && t instanceof HTMLDialogElement,
    captureScroll: (key) => scrolledBy(key),
    didScroll: (s, key) => scrolledBy(key) !== s,
  });

  return { penTaps: () => penTapCtrl.getStats() };
}

/** Pattern pane gesture/wheel/pointer capture: while the pane of p2 is up, its hands go to the disc before anything else hears them. */
function handsOnPane({ page, parts, dom: { $, stage2, p2El } }) {
  const { disc, pane } = parts;
  stage2.addEventListener('wheel', (ev) => { page.hand.lastWheelAt = performance.now(); if (pane.on && disc.wheel(ev)) ev.stopPropagation(); }, { capture: true, passive: false });
  for (const type of ['gesturestart', 'gesturechange', 'gestureend']) stage2.addEventListener(type, (ev) => { if (pane.on && disc.gesture(ev)) ev.stopPropagation(); }, { capture: true, passive: false });
  for (const type of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel']) stage2.addEventListener(type, (ev) => { if ((pane.on || type !== 'pointerdown') && ev.target === p2El && disc.pointer(ev)) ev.stopPropagation(); }, { capture: true });
  const noMenu = (ev) => { if (ev.target === $('c2') || ev.target === p2El || ev.target === stage2) ev.preventDefault(); };
  stage2.addEventListener('contextmenu', noMenu);
  stage2.addEventListener('selectstart', noMenu);
  p2El.addEventListener('touchstart', (ev) => { if (ev.target === p2El) ev.preventDefault(); }, { passive: false });
}

/** Which pointers are down anywhere, whether the last hand was a finger's, and when it last did anything. */
function handsOnWindow({ page, parts: { meters: { governor } }, dom: { activeAllPtrs, activeTouchPtrs } }) {
  window.addEventListener('pointerdown', (ev) => {
    activeAllPtrs.add(ev.pointerId);
    page.hand.lastInputAt = performance.now();
    if (ev.pointerType === 'touch' || ev.pointerType === 'pen') {
      activeTouchPtrs.add(ev.pointerId);
      page.hand.lastGestureTouch = true;
      governor.noteTouchActive(true);
    } else if (ev.pointerType === 'mouse') {
      page.hand.lastGestureTouch = false;
      governor.noteTouchActive(false);
    }
  }, { capture: true, passive: true });
  const endTouchPtr = (ev) => {
    activeAllPtrs.delete(ev.pointerId);
    page.hand.lastInputAt = performance.now();
    if (activeTouchPtrs.delete(ev.pointerId) && !activeTouchPtrs.size) {
      governor.noteTouchActive(false);
    }
  };
  window.addEventListener('pointerup', endTouchPtr, { capture: true, passive: true });
  window.addEventListener('pointercancel', endTouchPtr, { capture: true, passive: true });
  window.addEventListener('wheel', () => {
    page.hand.lastInputAt = performance.now();
    page.hand.lastGestureTouch = false;
    if (!activeTouchPtrs.size) governor.noteTouchActive(false);
  }, { capture: true, passive: true });
}

/** The fingers that are down on the glass: count(), how many, all(is), are they all so, by what they came down on, and letGo(): what each came down on hears that it is gone, as a browser tells it when it takes two fingers for its own. (Else a key that opens its card when it is held long would open it under a pinch.) */
function fingersDown() {
  const held = new Map();
  let isLetting = false;
  for (const type of ['pointerdown', 'pointerup', 'pointercancel']) window.addEventListener(type, (ev) => {
    if (isLetting || ev.pointerType !== 'touch') return;
    if (type === 'pointerdown') held.set(ev.pointerId, ev); else held.delete(ev.pointerId);
  }, { capture: true, passive: true });
  return {
    count: () => held.size, all: (is) => [...held.values()].every(is), isLetting: () => isLetting,
    letGo() {
      isLetting = true;
      for (const { target, pointerId, isPrimary, clientX, clientY } of [...held.values()]) target.dispatchEvent(new PointerEvent('pointercancel', { bubbles: true, pointerType: 'touch', pointerId, isPrimary, clientX, clientY }));
      isLetting = false;
    },
  };
}

/**
 * A page that is magnified all the same, by a frame round it, by the browser's own menu or since an older visit, is the browser's under a pinch until it has its size again: over the pictures too, which else take every pinch for themselves, so that until
 * Thu 31 Dec 2026 nothing over them brought it back. Meanwhile one finger and the wheel are theirs as ever (src/page.css, data-magnified). In another page's frame nobody is told that the whole is magnified.
 */
function pinchesOnMagnifiedPage(fingers) {
  const view = window.visualViewport, isLarge = () => !!view && view.scale > 1.01, tell = () => document.documentElement.toggleAttribute('data-magnified', isLarge()), leave = (ev) => ev.stopImmediatePropagation(), AHEAD = { capture: true, passive: true };
  view?.addEventListener?.('resize', tell); window.addEventListener('pageshow', tell); tell();
  window.addEventListener('wheel', (ev) => { if (isLarge() && wheelIsPinch(ev)) leave(ev); }, AHEAD);
  // (a picture that keeps a finger to itself, as it does from the moment that it comes down, keeps the second one of a pinch from the browser with it)
  for (const type of ['gesturestart', 'gesturechange', 'gestureend', 'touchstart', 'touchmove']) window.addEventListener(type, (ev) => { if (isLarge()) leave(ev); }, AHEAD);
  let isIts = false;
  for (const type of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel']) window.addEventListener(type, (ev) => {
    if (ev.pointerType !== 'touch' || fingers.isLetting()) return;
    if (type === 'pointerdown' && fingers.count() === 2 && isLarge()) { isIts = true; fingers.letGo(); }
    if (isIts) leave(ev);
    if (!fingers.count()) isIts = false;
  }, AHEAD);
}

/** Two fingers on glass are a pinch once they stand by so large a part of their way farther apart or nearer than they came down; and none once the two have gone so many px together, as a hand goes that scrolls a list. */
const PARTED = 0.08, SLID_PX = 12;
/**
 * A pinch is the picture's in front, wherever the hand is: over the bar, the frame meter, a list, a card, the board of the drawings. Until Wed 30 Dec 2026 the browser had that of a trackpad there and magnified the whole page: the bar ran out of
 * the window, and nothing over the picture, which takes every pinch for itself, brought it back. The picture zooms about the pointer where that lies over it, else about its own middle. Over the book and the (i) card, which lie over all of the page,
 * a pinch does nothing. (Chrome tells of it as a wheel with Control, Safari on a Mac by gesture events. A wheel with the key Control is the browser's own zoom, as Command and + are.)
 * Two fingers on the glass of a phone or an iPad go by the same rule since Thu 31 Dec 2026. Till then they magnified the page over the bar and every card, up to five times. That the browser may not is for page.css to say (touch-action), and in Safari,
 * which asks each element by itself there, for the events of its pinch.
 */
function pinchesBesidePicture({ page, parts, dom: { $ } }, fingers) {
  // (at the end of Unfold the Pattern itself stands in the Surface's pane)
  const inFront = () => $(page.layout.mainTab === 'pattern' || parts.print.lent() ? 'c2' : parts.guests.zipNow() ? 'zipc' : 'c3');
  /** Where a pinch goes that came down on `target` at the place (x, y) of the window: { canvas, at }, the picture in front and the place of it that this is told; null: nowhere, or the picture has it already. */
  function goesTo(target, x, y) {
    const canvas = inFront();
    if (target === canvas || (target instanceof Element && target.closest('dialog'))) return null;
    const { left, right, top, bottom } = canvas.getBoundingClientRect(), isOver = x > left && x < right && y > top && y < bottom;
    // (isBeside: the middle of the canvas is no place that a hand points at. The closed shape and the patch hold the place under a pinch, and their own middle is that of what is clear beside the controls: figure-hold.js)
    return { canvas, at: { ...(isOver ? { clientX: x, clientY: y } : { clientX: (left + right) / 2, clientY: (top + bottom) / 2 }), isBeside: !isOver } };
  }
  /** The event is no longer the browser's. → where it goes */
  function take(ev) {
    if (ev.defaultPrevented) return null;
    ev.preventDefault();
    return goesTo(ev.target, ev.clientX, ev.clientY);
  }
  const SAME = { bubbles: true, cancelable: true };
  window.addEventListener('wheel', (ev) => {
    if (!wheelIsPinch(ev) || wheelModHeld(ev, 'ctrl')) return;
    const { deltaY, deltaMode, wheelDeltaY } = ev, to = take(ev);
    to?.canvas.dispatchEvent(Object.assign(new WheelEvent('wheel', { ...SAME, ctrlKey: true, deltaY, deltaMode, wheelDeltaY, ...to.at }), { isBeside: to.at.isBeside }));
  }, { passive: false });
  // (Safari's word for a pinch, which every picture of the page hears. scale: how far apart the fingers are now, of how far they were; rotation: by how much they have turned)
  const tell = ({ canvas, at }, type, scale, rotation) => canvas.dispatchEvent(Object.assign(new Event(type, SAME), { scale, rotation, ...at })), GESTURE = ['gesturestart', 'gesturechange', 'gestureend'], isGlass = navigator.maxTouchPoints > 0;
  if (!isGlass) { for (const type of GESTURE) window.addEventListener(type, (ev) => { const to = take(ev); if (to) tell(to, type, ev.scale, ev.rotation); }, { passive: false }); return; }
  // ---- on glass: nobody tells beforehand, as a Mac does of its trackpad, whether two fingers are a pinch; and those that part turn a little too, which turns nothing here
  let way = 'none', to = null, on = null, x0 = 0, y0 = 0, from = 1, last = 1;    // (way: 'none' where there are no two, '' while it is not told of two, then 'pinch', 'slide' or 'none'; on: what the fingers came down on, or null; from: the scale at which it was a pinch)
  const start = (target, x, y) => { way = ''; on = target; to = goesTo(target, x, y); x0 = x; y0 = y; };
  /** far: how many px the two stood apart when they came down. */
  const part = (scale, x, y, far) => {
    if (!way) {
      const slid = Math.hypot(x - x0, y - y0), parted = Math.abs(scale - 1);
      if (slid > SLID_PX && slid > parted * far) { way = 'slide'; on = on && scrollerOf(on, Math.abs(x - x0) > Math.abs(y - y0)); fingers.letGo(); }
      else if (parted < PARTED) return;
      else { way = to ? 'pinch' : 'none'; from = scale; if (to) { fingers.letGo(); tell(to, 'gesturestart', 1, 0); } }
    }
    if (way === 'pinch') tell(to, 'gesturechange', (last = scale / from), 0);
    if (way === 'slide') { slide(x0 - x, y0 - y); x0 = x; y0 = y; }
  };
  const end = () => { if (way === 'pinch') tell(to, 'gestureend', last, 0); way = 'none'; };
  let slide = (dx, dy) => on?.scrollBy({ left: dx, top: dy, behavior: 'instant' });
  // (none where one of them has a use of its own: on a picture, a dial, the patch, a slider. A finger that slides the picture goes on with it while another one rests on a card)
  const isBeside = ({ target }) => target instanceof Element && getComputedStyle(target).touchAction !== 'none' && !target.matches('input[type="range"]');
  if ('ongesturestart' in window) {
    slide = () => {};                                                       // (it scrolls by itself)
    const FAR = 120, onEach = { gesturestart: (ev) => { start(ev.target, ev.clientX, ev.clientY); if (!fingers.all(isBeside)) way = 'none'; }, gesturechange: (ev) => part(ev.scale, ev.clientX, ev.clientY, FAR), gestureend: end };
    for (const type of GESTURE) window.addEventListener(type, (ev) => {
      if ('isBeside' in ev) return;                                         // (the page's own word to the picture, above)
      // (a picture that has one of the two on it keeps both. They are none here from then on, also where the thing under the other one hears of them next, as that one trembles: a finger that slid the picture was taken from it so)
      if (ev.defaultPrevented) { if (type !== 'gesturechange') end(); return; }
      ev.preventDefault(); onEach[type](ev);
    }, { passive: false });
    return;
  }
  // (Chrome counts two fingers that slide as a pinch, and where there may be none it scrolls nothing under them: so a card or a list goes with them here)
  const middle = ([a, b]) => [(a.clientX + b.clientX) / 2, (a.clientY + b.clientY) / 2], apart = ([a, b]) => Math.max(1, Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)), HEARD = { capture: true, passive: true };
  let far = 0;
  window.addEventListener('touchstart', ({ touches }) => {
    end(); far = 0;
    if (touches.length !== 2 || ![...touches].every(isBeside)) return;
    far = apart(touches); start(touches[0].target, ...middle(touches));
    // (where one finger scrolls already the browser has taken it, and says so by a pointercancel. It goes on with the two, and nothing scrolls beside it: the (i) card went twice as fast as the hand)
    if (fingers.count() < 2) on = null;
  }, HEARD);
  window.addEventListener('touchmove', ({ touches }) => { if (far && touches.length === 2) part(apart(touches) / far, ...middle(touches), far); }, HEARD);
  for (const type of ['touchend', 'touchcancel']) window.addEventListener(type, () => { end(); far = 0; }, HEARD);
}
/** What scrolls under a finger on `el`, up and down or sideways: the nearest thing round it that holds more than it shows, or else the page; null where a card lies between that keeps it from the page. */
function scrollerOf(el, isSideways) {
  for (let e = el; e instanceof Element && e !== document.documentElement; e = e.parentElement) {
    const { overflowX, overflowY, overscrollBehaviorX, overscrollBehaviorY } = getComputedStyle(e), scrolls = /auto|scroll/.test(isSideways ? overflowX : overflowY);
    if (scrolls && (isSideways ? e.scrollWidth > e.clientWidth + 1 : e.scrollHeight > e.clientHeight + 1)) return e;
    if (e.localName === 'dialog' || (scrolls && (isSideways ? overscrollBehaviorX : overscrollBehaviorY) !== 'auto')) return null;
  }
  return document.scrollingElement;
}

/** The arrows slide the pattern while its pane has the keyboard (but for Left and Right alone, which walk through the catalogue: page-keyboard.js); 0 and Home take it home. */
function arrowsOnPane({ page, parts, dom: { stage2, p2El } }) {
  const { disc, pane } = parts;
  stage2.addEventListener('keydown', (ev) => {
    if (!pane.on || ev.target !== p2El || ev.metaKey || ev.ctrlKey || ev.altKey) return;
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[ev.key];
    if (!d && ev.key !== '0' && ev.key !== 'Home') return;
    if (d && d[0] && !ev.shiftKey) return;
    ev.preventDefault(); ev.stopPropagation();
    if (!d) { parts.places.wayHome(); return; }
    const r = Math.tanh(0.35 / 2);
    page.hand.glide = null; parts.play.handOnPlay(); parts.cuts.unslide(); disc.stop();
    // (the pane is the commas' alone, on the disc: under another chart or print these keys slide nothing,
    //  docs/reports/fixes-that-wait/found-while-simplifying.md, fs-5)
    parts.camera.movePattern([0, 0], [d[0] * r, d[1] * r]);
    pane.settleAll(); pane.panePush(false);
    parts.cuts.refreshPreview(); parts.url.address();
  }, { capture: true });
}

/** The cursor over a picture is a hand where a press would do something. It is asked once a frame, and not at each move. */
function cursorsOverPictures({ page, parts, dom: { $, p2El } }) {
  const { disc, stage, pane, pick: { hitAt, playable }, pen: { syncTarget } } = parts;
  const bindPatCursor = (el, needPane) => {
    let last = '', raf = 0, pendingX = 0, pendingY = 0;
    const runHit = () => {
      raf = 0;
      if (needPane && !pane.on) return;
      let next = '';
      if (page.layout.decomposing || !disc.moving()) {
        const r = disc.rect(), lx = pendingX - r.left, ly = pendingY - r.top;
        const q = disc.toPoint(lx, ly) || (!page.layout.decomposing && disc.toRimPoint ? disc.toRimPoint(lx, ly) : null);
        next = q && !parts.print.lent() && (page.layout.decomposing ? hitAt(q.p, disc.unitAt(q.p)) : playable(q.p, disc.unitAt(q.p))) ? 'pointer' : '';
      }
      if (next !== last) {
        last = next;
        el.style.cursor = next;
        syncTarget(el);
      }
    };
    el.addEventListener('pointermove', (ev) => {
      if (ev.buttons || ev.pointerType === 'touch' || (needPane && !pane.on)) return;
      pendingX = ev.clientX;
      pendingY = ev.clientY;
      if (!raf) raf = requestAnimationFrame(runHit);
    }, { passive: true });
  };
  bindPatCursor(p2El, true);
  bindPatCursor($('c2'), false);

  const c3El = $('c3');
  let last3 = '', raf3 = 0, p3X = 0, p3Y = 0;
  const run3 = () => {
    raf3 = 0;
    const next = page.layout.decomposing
      ? (() => { const r = stage.rect(); return stage.pick(p3X - r.left, p3Y - r.top) ? 'pointer' : ''; })()
      : '';
    if (next !== last3) {
      last3 = next;
      c3El.style.cursor = next;
      syncTarget(c3El);
    }
  };
  c3El.addEventListener('pointermove', (ev) => {
    if (ev.buttons || ev.pointerType === 'touch') return;
    p3X = ev.clientX;
    p3Y = ev.clientY;
    if (!raf3) raf3 = requestAnimationFrame(run3);
  }, { passive: true });
}

/** While Alt is held the cursor over a picture says that a drag takes the whole of it along (place-hand.js; page.css has the cursor). */
function cursorUnderAlt() {
  const root = document.documentElement, say = (on) => { if (root.hasAttribute('data-takes-whole') !== on) root.toggleAttribute('data-takes-whole', on); };
  window.addEventListener('keydown', (ev) => { if (ev.key === 'Alt') say(!ev.ctrlKey && !ev.metaKey); }, { capture: true, passive: true });
  window.addEventListener('keyup', (ev) => { if (!ev.altKey) say(false); }, { capture: true, passive: true });
  // (in another page's frame the key itself is not heard before the first press, and the pointer tells of it)
  window.addEventListener('pointermove', (ev) => { if (!ev.buttons) say(holdsAlt(ev)); }, { capture: true, passive: true });
  window.addEventListener('blur', () => say(false));
}

/** A press on the pattern that stops Play is remembered, so that its tap starts nothing. */
function pressesThatCatchPlay({ page, parts, dom: { $, stage2, p2El } }) {
  stage2.addEventListener('pointerdown', (ev) => {
    if (ev.target !== $('c2') && ev.target !== p2El) return;
    const draws = parts.copies.painting() && !(ev.pointerType === 'mouse' && ev.button !== 0);
    const pl = parts.play.getPlay();
    page.hand.goCaught = !draws && !!pl && pl.kind === 'go';
  }, { capture: true });
}

function pressesOnCardTabs({ page, parts: { layout: { cardsAreTabs, syncOpen } }, dom: { $ } }) {
  $('cards').addEventListener('click', (ev) => {
    // (a tab that is not the open one: a press opens it, and does nothing else)
    const card = cardsAreTabs() && ev.target instanceof Element ? ev.target.closest('.card') : null;
    if (!card || card.dataset.open === '1') return;
    ev.preventDefault(); ev.stopPropagation();
    page.choice.openCut = Number(card.dataset.cut); syncOpen();
  }, true);
}

/** Another address typed over the page's own, or gone back to: its options, then its surface, or else its view of this one. */
function addressTyped({ page, ask, parts }) {
  const { meters, url, layout } = parts;
  window.addEventListener('hashchange', () => {
    { const scr = parseSyncConfig(location.search, location.hash).screen; if (scr !== null) meters.setScreenWatch(scr); }
    { const tl = parseToplineParam('', location.hash); if (tl !== null) { page.layout.urlDebug = tl; url.touch(); meters.setTopline(tl, true); } }
    { const tCfg = parseTierConfig('', location.hash); if (tCfg.explicit) meters.holdTier(tCfg.mode === 'manual' ? tCfg.tier : 'auto'); }
    let h = location.hash.slice(1);
    try { h = decodeURIComponent(h); } catch { /* as it is */ }
    parts.theme.typed(h);
    parts.chrome.fullAsAsked(location.hash, location.search);
    if (h === url.fullAddress()) return;
    const t = toyOf(location.hash);
    if (t !== null) { page.layout.toyAsked = t; layout.setToy(layout.toyDue(), { quiet: true }); }
    let d = null;
    const typed = named(location.hash);
    try { d = decode(typed); } catch { d = null; }
    if (d) { try { url.openLook(d, typed); return; } catch { /* fall through */ } }
    const m = page.view.m;
    const ch = m && m.kind === 'S' ? sphereChartOf(location.hash) : m && m.kind === 'E' ? euclidChartOf(location.hash, euclidSubtype(m) || 'wallpaper') : chartOf(location.hash);
    if (ch === (new URLSearchParams(h).get('chart') || '').trim().toLowerCase() && ch !== ask.activeChart()) parts.charts.setChart(ch, true);
    // (no surface that can be read: this one stays as it is, and its own address goes back into the bar. Until Fri 25 Dec 2026 what was typed stayed there, the picture went back to the disc, and the page that was loaded again opened its first surface)
    page.layout.addrLast = '';
    url.address();
    parts.sigField.refused(typed.slice(1));
  });
}

/** The address is about to be read: the page goes out of sight, the keys go to the browser's bar, or a chord of the browser's begins (reload, copy the address). What waits for the pictures to rest is written first. */
function addressRead({ parts: { url } }) {
  // (whether a change waits or not: the Pattern says that it has changed only once its motion ends. Until Fri 25 Dec 2026 a reload in the middle of a flick, a drag or Play went back to where that had begun)
  const now = () => url.flush();
  document.addEventListener('visibilitychange', () => { if (document.hidden) now(); });
  window.addEventListener('blur', now);
  window.addEventListener('keydown', (ev) => { if (!ev.repeat && (ev.key === 'Meta' || ev.key === 'Control' || ev.key === 'F5')) now(); }, { capture: true, passive: true });
}

/** The pictures' places and sizes are read anew when the window, the bar over them or the pattern's own canvas changes. */
function changesOfSize({ page, parts, dom: { $ } }) {
  const { disc, stage, fluid, layout: { fitMain, wideMq, shortSideMq, shown3 } } = parts;
  if (typeof ResizeObserver === 'function') {
    new ResizeObserver(() => { disc.invalidateSize(); fluid.invalidateSize(); fluid.markDirty(); page.pane.dirty2 = true; request(); }).observe($('c2'));
    const tall = new WeakMap();
    const shifted = new ResizeObserver((entries) => {
      let moved = false;
      for (const e of entries) {
        const h = Math.round(e.contentRect.height * 2) / 2;
        if (tall.get(e.target) === h) continue;
        if (tall.has(e.target)) moved = true;
        tall.set(e.target, h);
      }
      if (moved) { disc.invalidateRect(); stage.invalidateRect(); }
    });
    for (const el of [document.querySelector('header.top'), document.querySelector('.ctrl-bar')]) if (el) shifted.observe(el);
  }
  window.addEventListener('resize', fitMain, { passive: true });
  window.addEventListener('resize', parts.meters.sizeLatencyCanvas, { passive: true });
  if (wideMq) {
    const on = () => { if (!shown3()) stage.stop(); disc.invalidateSize(); disc.invalidateRect(); stage.invalidateRect(); fluid.invalidateSize(); fluid.markDirty(); page.pane.dirty2 = true; page.pane.dirty3 = true; request(); };
    for (const mq of [wideMq, shortSideMq]) if (mq) (mq.addEventListener ? mq.addEventListener('change', on) : mq.addListener?.(on));
  }
}
