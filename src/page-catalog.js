// page-catalog.js — the catalogue on the page (famous.js), and its pages turned by a swipe or an arrow (slide.js).

import { loop, later } from './loop.js';
import { makeModel, parseSignature, sigText } from './model.js';
import { createFamous, SWIPE } from './famous.js';
import { sigTextOf } from './signature.js';
import { runBookSlide } from './slide.js';
import { holdOpens } from './page-pops.js';
import { PEN_SLOP, installPenTapNormalizer } from './page-pen.js';

export function createCatalogAndBook(deps) {
  const {
    $,
    still,
    getFluid,
    getDisc,
    getPaneBridge,
    getPane,
    getPlayCtrl,
    getFstate,
    getLastActiveAt,
    getActiveAllPtrs,
    getSkipLog,
    getSigFieldCtrl,
    load,
    surfaceForBad,
    closePrintMenu,
    closeViewsNote,
    hostFoot,
    page,
  } = deps;

  const famous = $('famous') && $('famous-key') ? createFamous({
    dialog: $('famous'), tabs: $('famous-tabs'), back: $('famous-back'), down: $('famous-down'), close: $('famous-close'),
    steps: $('famous-steps'), prev: $('famous-prev'), next: $('famous-next'), body: $('famous-body'), list: $('famous-list'),
  }, {
    read: (ascii) => { const r = parseSignature(ascii); return r.orders ? { text: sigTextOf(r) } : { error: r.error || '' }; },
    current: () => { const m = page.view.m; return m ? sigText(m) : ''; },
    onOpen: () => { closePrintMenu(false); closeViewsNote(false); hostFoot(); },
    onEvent: (ev) => {
      const skipLog = getSkipLog();
      if (!skipLog || !ev) return;
      skipLog.recordEvent('catalog', {
        kind: ev.kind,
        bag: ev.cat || '',
        from: ev.from || '',
        to: ev.cat || '',
        label: ev.label || '',
        dir: ev.dir,
        v: ev.v,
        ms: ev.ms,
        ...(ev.actualMs !== undefined ? { actualMs: ev.actualMs } : {}),
        ...(ev.frames !== undefined ? { frames: ev.frames } : {}),
        ...(ev.half1MaxDtMs !== undefined ? { half1MaxDtMs: ev.half1MaxDtMs } : {}),
        ...(ev.half2MaxDtMs !== undefined ? { half2MaxDtMs: ev.half2MaxDtMs } : {}),
        ...(ev.half2Frames !== undefined ? { half2Frames: ev.half2Frames } : {}),
        ...(ev.blurChanges !== undefined ? { blurChanges: ev.blurChanges } : {}),
        ...(ev.dearTripped !== undefined ? { dearTripped: !!ev.dearTripped } : {}),
        ...(ev.timedOut !== undefined ? { timedOut: !!ev.timedOut } : {}),
      });
    },
    from: $('famous-key'),
    onChoose: (e) => {
      const r = parseSignature(e.ascii);
      if (!r.orders) return;
      load(makeModel(r), { card: e.id });
      $('custom-in').value = e.sig;
      if (getSigFieldCtrl()) getSigFieldCtrl().syncCost(r);
      surfaceForBad();
    },
  }) : null;

  let bookWalks = () => false;
  function bookStep(dir) {
    if (!famous) return false;
    const e = famous.walk(dir);
    return !!e;
  }

  let bookSlide = null, bookSlides = 0, bookSwept = 0;
  function bookGo(dir) {
    if (!famous) return false;
    const skipLog = getSkipLog();
    if (skipLog) skipLog.recordEvent('book-step', { dir: dir < 0 ? -1 : 1 });
    const slot = $('slot-main'), win = $('win');
    if (bookSlide) { const s = bookSlide; bookSlide = null; s.cancel(); return bookStep(dir); }
    const w = famous.isWarm() ? famous.where() : null, width = slot ? slot.clientWidth : 0;
    if (still || !slot || !win || !width || document.hidden || !w || !(dir < 0 ? w.before : w.after)) return bookStep(dir);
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

  if (famous) {
    // Single press opens the 3-tab catalog (Wallpaper, Spherical, Hyperbolic); hold or right-click opens the full 8-category sheet (n-1220-114343).
    $('famous-key').addEventListener('click', () => famous.openTabs());
    holdOpens($('famous-key'), { open: () => famous.open() });
    // (the famous orbifolds, one after another: the arrow keys, and a swipe across the head. The two arrows that stood
    //  after the title went at his word of Fri 11 Dec 2026, 18:10: "The two left and right arrows and the question
    //  mark in the main interface should be removed".)
    bookWalks = () => true;
    {
      let t0 = null;
      const inHead = (el) => el instanceof Element && !!el.closest('.top, #ctrl-bar, .fps-row') && !el.closest('.sig-pad, .custom-pop');
      document.addEventListener('touchstart', (ev) => { t0 = ev.touches && ev.touches.length === 1 && inHead(ev.target) ? { x: ev.touches[0].clientX, y: ev.touches[0].clientY, t: performance.now() } : null; }, { passive: true });
      document.addEventListener('touchcancel', () => { t0 = null; }, { passive: true });
      document.addEventListener('touchend', (ev) => {
        const s = t0; t0 = null;
        if (!s || !ev.changedTouches || ev.changedTouches.length !== 1 || (ev.touches && ev.touches.length)) return;
        const dx = ev.changedTouches[0].clientX - s.x, dy = ev.changedTouches[0].clientY - s.y;
        if (Math.abs(dx) < SWIPE.far || Math.abs(dy) > SWIPE.slope * Math.abs(dx) || performance.now() - s.t > SWIPE.ms) return;
        if (bookGo(dx < 0 ? 1 : -1)) { bookSwept++; if (ev.cancelable) ev.preventDefault(); }
      }, { passive: false });
    }
    {
      let warmTimer = 0, warmIdleId = 0, warmDone = false;
      const isWarmBusy = () => {
        const now = performance.now();
        const fluid = getFluid(), disc = getDisc(), paneBridge = getPaneBridge(), pane = getPane(), fstate = getFstate(), playCtrl = getPlayCtrl();
        const fluidActiveNow = !!(fluid && fluid.isRunning());
        const blurNow = paneBridge.on && pane && pane.state().glInfo
          ? !!pane.state().glInfo.blurActive
          : !!(disc.blurInfo && disc.blurInfo().blurActive);
        const activePointer = getActiveAllPtrs().size > 0 || disc.hasHand() || disc.holding() || !!page.hand.pendingSlide;
        if (fluidActiveNow || fstate.keepMoving || blurNow || activePointer || page.figure.phases.length > 0 || !!page.hand.glide || !!playCtrl.getPlay() || disc.moving() || loop.isActive()) {
          return true;
        }
        return (now - Math.max(page.view.movedAt, page.hand.lastInputAt, getLastActiveAt())) < 600;
      };
      const clearWarmSched = () => {
        if (warmTimer) { clearTimeout(warmTimer); warmTimer = 0; }
        if (warmIdleId && typeof cancelIdleCallback === 'function') { cancelIdleCallback(warmIdleId); warmIdleId = 0; }
      };
      const scheduleWarm = (delayMs) => {
        if (warmDone || !famous || famous.isOpen()) return;
        clearWarmSched();
        if (delayMs > 0) {
          warmTimer = setTimeout(() => { warmTimer = 0; scheduleWarm(0); }, delayMs);
          return;
        }
        const enqueue = () => {
          if (warmDone || !famous || famous.isOpen()) return;
          if (isWarmBusy()) { scheduleWarm(350); return; }
          later('famous.warm', () => {
            if (warmDone || !famous || famous.isOpen()) return;
            if (isWarmBusy()) { scheduleWarm(350); return; }
            const doneNow = famous.warmStep();
            if (doneNow) { warmDone = true; return; }
            scheduleWarm(0);
          }, 1.2);
        };
        if (typeof requestIdleCallback === 'function') {
          warmIdleId = requestIdleCallback(() => { warmIdleId = 0; enqueue(); }, { timeout: 250 });
        } else {
          warmTimer = setTimeout(() => { warmTimer = 0; enqueue(); }, 16);
        }
      };
      scheduleWarm(650);
    }

    if (typeof document !== 'undefined') {
      const famousDlg = $('famous'), famousBody = $('famous-body');
      const CAT_SEL = '.famous-mini, .famous-sign:not(:disabled), .famous-tile, #famous-back, #famous-prev, #famous-next, #famous-key';
      installPenTapNormalizer({
        selector: CAT_SEL,
        passiveDown: true,
        preventDefaultOnDown: false,
        maxTapPx: PEN_SLOP,
        maxTapMs: Infinity,
        isDisabled: (el) => !!el.disabled,
        isBackdrop: (t) => t === famousDlg,
        onBackdrop: () => { if (famous.isOpen()) { famous.close(); return true; } return false; },
        captureScroll: () => (famousBody ? [famousBody.scrollLeft, famousBody.scrollTop] : null),
        didScroll: (s) => (s && famousBody ? Math.hypot(famousBody.scrollLeft - s[0], famousBody.scrollTop - s[1]) > 10 : false),
        matchEchoTarget: (t, rec) => t === rec.key || !!(t && t.closest(CAT_SEL) === rec.key),
      });
    }
  }

  return {
    famous,
    bookWalks: () => bookWalks(),
    bookStep,
    bookGo,
    slidingStats: () => {
      const slot = $('slot-main');
      const m = /translate3d\(([-\d.]+)px/.exec((slot || {}).style ? slot.style.transform : '');
      return { on: !!bookSlide, n: bookSlides, swept: bookSwept, x: m ? +m[1] : 0 };
    },
  };
}
