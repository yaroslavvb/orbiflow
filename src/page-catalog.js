// page-catalog.js — the catalogue on the page (famous.js), and its pages turned by a swipe or an arrow (slide.js).

import { makeModel, parseSignature, sigText } from './model.js';
import { createFamous, SWIPE } from './famous.js';
import { warmFamous } from './famous-warm.js';
import { sigTextOf } from './signature.js';
import { runBookSlide } from './slide.js';
import { slidBy } from './open-space.js';
import { holdOpens } from './page-pops.js';
import { installPenTapNormalizer } from './page-pen.js';

/** What the skip log keeps of the catalogue's word `ev`: what was measured of a turn of its pages only where it was. */
function eventOf(ev) {
  const told = { kind: ev.kind, bag: ev.cat || '', from: ev.from || '', to: ev.cat || '', label: ev.label || '', dir: ev.dir, v: ev.v, ms: ev.ms };
  for (const k of ['actualMs', 'frames', 'half1MaxDtMs', 'half2MaxDtMs', 'half2Frames', 'blurChanges']) if (ev[k] !== undefined) told[k] = ev[k];
  for (const k of ['dearTripped', 'timedOut']) if (ev[k] !== undefined) told[k] = !!ev[k];
  return told;
}

/** A finger that sweeps across the head of the page: go(1) or go(-1), which says whether there was a page to go to. */
function onHeadSwipe(go) {
  let t0 = null;
  const inHead = (el) => el instanceof Element && !!el.closest('.top, #ctrl-bar, .fps-row') && !el.closest('.sig-pad, .custom-pop');
  document.addEventListener('touchstart', (ev) => { t0 = ev.touches && ev.touches.length === 1 && inHead(ev.target) ? { x: ev.touches[0].clientX, y: ev.touches[0].clientY, t: performance.now() } : null; }, { passive: true });
  document.addEventListener('touchcancel', () => { t0 = null; }, { passive: true });
  document.addEventListener('touchend', (ev) => {
    const s = t0; t0 = null;
    if (!s || !ev.changedTouches || ev.changedTouches.length !== 1 || (ev.touches && ev.touches.length)) return;
    const dx = ev.changedTouches[0].clientX - s.x, dy = ev.changedTouches[0].clientY - s.y;
    if (Math.abs(dx) < SWIPE.far || Math.abs(dy) > SWIPE.slope * Math.abs(dx) || performance.now() - s.t > SWIPE.ms) return;
    if (go(dx < 0 ? 1 : -1) && ev.cancelable) ev.preventDefault();
  }, { passive: false });
}

/** A Pencil's tap on a key of the catalogue, or beside the sheet, is one press. */
function penTapsOnSheet(famous, sheet, body) {
  const CAT_SEL = '.famous-mini, .famous-sign:not(:disabled), .famous-tile, #famous-back, #famous-prev, #famous-next, #famous-key';
  installPenTapNormalizer({
    selector: CAT_SEL,
    maxTapMs: Infinity,
    isDisabled: (el) => !!el.disabled,
    isBackdrop: (t) => t === sheet,
    onBackdrop: () => { if (famous.isOpen()) { famous.close(); return true; } return false; },
    captureScroll: () => [body.scrollLeft, body.scrollTop],
    didScroll: (s) => Math.hypot(body.scrollLeft - s[0], body.scrollTop - s[1]) > 10,
    matchEchoTarget: (t, rec) => t === rec.key || !!(t && t.closest(CAT_SEL) === rec.key),
  });
}

/** Play asks what is in sight when the book has come up, when it is put away, and when the window changes under it. */
function tellPlay(book, look) {
  book.addEventListener('animationend', (ev) => { if (ev.target === book.firstElementChild) look(); });
  book.addEventListener('close', look);
  window.addEventListener('resize', () => { if (book.open) look(); }, { passive: true });
}

export function createPageCatalog({ page, parts, dom: { $, still, slotMain: slot, activeAllPtrs } }) {
  const { getSkipLog } = parts.meters, win = $('win');

  const famous = createFamous({
    dialog: $('famous'), tabs: $('famous-tabs'), back: $('famous-back'), down: $('famous-down'), close: $('famous-close'),
    steps: $('famous-steps'), prev: $('famous-prev'), next: $('famous-next'), body: $('famous-body'), list: $('famous-list'),
  }, {
    read: (ascii) => { const r = parseSignature(ascii); return r.orders ? { text: sigTextOf(r) } : { error: r.error || '' }; },
    current: () => { const m = page.view.m; return m ? sigText(m) : ''; },
    onOpen: () => { parts.printMenu.closePrintMenu(false); parts.popups.closeViewsNote(false); parts.popups.closePopups(); parts.chrome.hostFoot(); },
    onEvent: (ev) => { const skipLog = getSkipLog(); if (skipLog) skipLog.recordEvent('catalog', eventOf(ev)); },
    from: $('famous-key'),
    onChoose: (e) => {
      const r = parseSignature(e.ascii);
      if (!r.orders) return;
      parts.load.load(makeModel(r), { card: e.id });
      $('custom-in').value = e.sig;
      parts.sigField?.syncCost(r);
      parts.layout.surfaceForBad();
    },
  });

  // (the famous orbifolds, one after another: the arrow keys, and a swipe across the head. The two arrows that stood
  //  after the title went at his word of Fri 11 Dec 2026, 18:10: "The two left and right arrows and the question
  //  mark in the main interface should be removed".)
  const bookStep = (dir) => !!famous.walk(dir);
  let bookSlide = null, bookSlides = 0, bookSwept = 0;
  function bookGo(dir) {
    const skipLog = getSkipLog();
    if (skipLog) skipLog.recordEvent('book-step', { dir: dir < 0 ? -1 : 1 });
    if (bookSlide) { const s = bookSlide; bookSlide = null; s.cancel(); return bookStep(dir); }
    const w = famous.isWarm() ? famous.where() : null, width = slot.clientWidth;
    if (still || !width || document.hidden || !w || !(dir < 0 ? w.before : w.after)) return bookStep(dir);
    const put = (x, opacity) => {
      slot.style.transform = x ? `translate3d(${x.toFixed(2)}px, 0, 0)` : '';
      slot.style.opacity = opacity < 0.999 ? opacity.toFixed(3) : '';
    };
    win.dataset.sliding = '1';
    bookSlides++;
    const run = runBookSlide({
      dir,
      width,
      place: put,
      swap: () => { bookStep(dir); },
      done: () => { put(0, 1); delete win.dataset.sliding; if (bookSlide === run) bookSlide = null; },
    });
    bookSlide = run.running() ? run : null;
    return true;
  }
  const slidingStats = () => ({ on: !!bookSlide, n: bookSlides, swept: bookSwept, x: slidBy(slot) });

  // Single press opens the 3-tab catalog (Wallpaper, Spherical, Hyperbolic); hold or right-click opens the full 8-category sheet (n-1220-114343).
  // (it shuts the book as well, where the key is pressed again under it: float-place.js, ownPlaces)
  const key = $('famous-key'), says = () => key.setAttribute('aria-expanded', String(famous.isOpen()));
  key.addEventListener('click', () => { if (famous.isOpen()) famous.close(); else famous.openTabs(); says(); });
  holdOpens(key, { open: () => { famous.open(); says(); } });
  $('famous').addEventListener('close', says);
  onHeadSwipe((dir) => { const went = bookGo(dir); if (went) bookSwept++; return went; });
  warmFamous(famous, { page, parts, activeAllPtrs });
  penTapsOnSheet(famous, $('famous'), $('famous-body'));
  tellPlay($('famous'), () => parts.play.sightChanged());

  return { famous, bookStep, bookGo, slidingStats };
}
