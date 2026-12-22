// page-ui-input.js — the page's keys: the listeners of the bar, the tabs, the keyboard, the window and the address.

import { makeModel, sigOf, sigText } from './model.js';
import { chartOf } from './chart.js';
import { sphereChartOf } from './sphere-chart.js';
import { euclidSubtype } from './euclid-chart.js';
import { toyOf } from './toy.js';
import { parseToplineParam } from './page-meter.js';
import { parseSyncConfig } from './vsync.js';
import { parseTierConfig } from './governor.js';
import { dispatchUiNoop, showKeyNote } from './key-note.js';
import { PEN_SLOP, PEN_LONG, installPenTapNormalizer } from './page-pen.js';

/** Do the keys go to a field that is being typed in? */
const isTypingTarget = (el) => !!(el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable));

export function installPageInputListeners(deps) {
  const {
    $,
    stage2,
    p2El,
    slotMain,
    decBtn,
    infoBtn,
    unfOpenBtn,
    guestKinds,
    wideMq,
    shortSideMq,
    getDisc,
    getStage,
    getFluid,
    getPaneBridge,
    getPlayCtrl,
    getGovernor,
    getZipView,
    getUnfView,
    getAbout,
    getFamous,
    isBoth,
    isShown2,
    isShown3,
    cardsAreTabs,
    syncOpen,
    hitAt,
    playable,
    choose,
    cutNow,
    setMarks,
    marksOn,
    load,
    wayHome,
    figureAlone,
    resetFigure,
    movePattern,
    settleAll,
    panePush,
    refreshPreview,
    address,
    handOnPlay,
    unslide,
    clearGlide,
    setMain,
    setDecompose,
    setInfo,
    zipUp,
    unfoldUp,
    bookWalks,
    bookGo,
    infoUp,
    fullAddress,
    flatChartOf,
    activeChart,
    setChart,
    decode,
    openLook,
    holdTier,
    setScreenWatch,
    setTopline,
    onToplineParam,
    centreOnWayId,
    toyDue,
    setToy,
    fitMain,
    sizeLatencyCanvas,
    isPrintMenuOpen,
    closePrintMenu,
    isFull,
    setFull,
    activeTouchPtrs,
    activeAllPtrs,
    request,
    page,
  } = deps;

  const disc = getDisc(), stage = getStage(), fluid = getFluid(), paneBridge = getPaneBridge(), playCtrl = getPlayCtrl(), governor = getGovernor();

  // Pattern pane gesture/wheel/pointer/keyboard capture
  stage2.addEventListener('wheel', (ev) => { page.hand.lastWheelAt = performance.now(); if (paneBridge.on && disc.wheel(ev)) ev.stopPropagation(); }, { capture: true, passive: false });
  for (const type of ['gesturestart', 'gesturechange', 'gestureend']) stage2.addEventListener(type, (ev) => { if (paneBridge.on && disc.gesture(ev)) ev.stopPropagation(); }, { capture: true, passive: false });
  for (const type of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel']) stage2.addEventListener(type, (ev) => { if ((paneBridge.on || type !== 'pointerdown') && ev.target === p2El && disc.pointer(ev)) ev.stopPropagation(); }, { capture: true });
  p2El.addEventListener('dblclick', () => { if (paneBridge.on) wayHome(); });
  stage2.addEventListener('contextmenu', (ev) => { if (ev.target === $('c2') || ev.target === p2El || ev.target === stage2) ev.preventDefault(); });
  stage2.addEventListener('selectstart', (ev) => { if (ev.target === $('c2') || ev.target === p2El || ev.target === stage2) ev.preventDefault(); });
  p2El.addEventListener('touchstart', (ev) => { if (ev.target === p2El) ev.preventDefault(); }, { passive: false });

  if (typeof window !== 'undefined') {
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

  stage2.addEventListener('keydown', (ev) => {
    if (!paneBridge.on || ev.target !== p2El || ev.metaKey || ev.ctrlKey || ev.altKey) return;
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[ev.key];
    if (!d && ev.key !== '0' && ev.key !== 'Home') return;
    if (d && d[0] && !ev.shiftKey && bookWalks()) return;
    ev.preventDefault(); ev.stopPropagation();
    if (!d) { wayHome(); return; }
    const r = Math.tanh(0.35 / 2);
    clearGlide(); handOnPlay(); unslide(); disc.stop();
    const onUprightBand = (page.view ? page.view.kind === 'H' && page.view.chartKind === 'band' : activeChart() === 'band') && disc.hypGeom && disc.hypGeom().upright;
    if (onUprightBand) movePattern([0, 0], [d[1] * r, -d[0] * r]);
    else movePattern([0, 0], [d[0] * r, d[1] * r]);   // (on the band's strip the same number is as far: 2 atan(tanh(d / 2)) up, d along)
    settleAll(); panePush(false);
    refreshPreview(); address();
  }, { capture: true });

  const syncHoverTarget = typeof deps.syncPenHoverTarget === 'function' ? deps.syncPenHoverTarget : null;
  const bindPatCursor = (el, needPane) => {
    let last = '', raf = 0, pendingX = 0, pendingY = 0;
    const runHit = () => {
      raf = 0;
      if (needPane && !paneBridge.on) return;
      let next = '';
      if (page.layout.decomposing || !disc.moving()) {
        const r = disc.rect(), lx = pendingX - r.left, ly = pendingY - r.top;
        const q = disc.toPoint(lx, ly) || (!page.layout.decomposing && disc.toRimPoint ? disc.toRimPoint(lx, ly) : null);
        next = q && (page.layout.decomposing ? hitAt(q.p, disc.unitAt(q.p)) : playable(q.p, disc.unitAt(q.p))) ? 'pointer' : '';
      }
      if (next !== last) {
        last = next;
        el.style.cursor = next;
        if (syncHoverTarget) syncHoverTarget(el);
      }
    };
    el.addEventListener('pointermove', (ev) => {
      if (ev.buttons || ev.pointerType === 'touch' || (needPane && !paneBridge.on)) return;
      pendingX = ev.clientX;
      pendingY = ev.clientY;
      if (!raf) raf = typeof requestAnimationFrame === 'function' ? requestAnimationFrame(runHit) : (runHit(), 0);
    }, { passive: true });
  };
  bindPatCursor(p2El, true);
  bindPatCursor($('c2'), false);

  {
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
        if (syncHoverTarget) syncHoverTarget(c3El);
      }
    };
    c3El.addEventListener('pointermove', (ev) => {
      if (ev.buttons || ev.pointerType === 'touch') return;
      p3X = ev.clientX;
      p3Y = ev.clientY;
      if (!raf3) raf3 = typeof requestAnimationFrame === 'function' ? requestAnimationFrame(run3) : (run3(), 0);
    }, { passive: true });
  }

  stage2.addEventListener('pointerdown', (ev) => {
    if (ev.target !== $('c2') && ev.target !== p2El) return;
    const draws = (typeof deps.isPainting === 'function' ? deps.isPainting() : fluid.isPainting()) && !(ev.pointerType === 'mouse' && ev.button !== 0);
    const pl = playCtrl.getPlay();
    page.hand.goCaught = !draws && !!pl && pl.kind === 'go';
  }, { capture: true });

  $('cards').addEventListener('click', (ev) => {
    // (a tab that is not the open one: a press opens it, and does nothing else)
    const card = cardsAreTabs() && ev.target instanceof Element ? ev.target.closest('.card') : null;
    if (!card || card.dataset.open === '1') return;
    ev.preventDefault(); ev.stopPropagation();
    page.choice.openCut = Number(card.dataset.cut); syncOpen();
  }, true);

  const curSigText = () => {
    try { const m = page.view.m; return m ? sigText(m) : ''; } catch { return ''; }
  };
  const emitNoop = (control, reason) => dispatchUiNoop(control, curSigText(), reason);

  // A few words beside a key, for the two seconds they take to read: why a press did nothing. Over the key where there
  // is room, and never on another one (float-place.js).
  const keyNote = showKeyNote;

  // Detect clicks/taps on disabled action controls (browsers suppress native 'click' on <button disabled>)
  if (typeof document !== 'undefined') {
    const ACTION_BTN_SEL = '#cut, #unf-open, #unf-kind, #zip-kind, #go2, #anim-pause, #dec, #print-tc, #views-key, #unf-fold, #unf-next, #zip-next';
    let disabledDown = null;
    document.addEventListener('pointerdown', (ev) => {
      disabledDown = null;
      if (ev.pointerType === 'mouse' && ev.button !== 0) return;
      const t = ev.target instanceof Element ? ev.target : (ev.target && ev.target.parentElement instanceof Element ? ev.target.parentElement : null);
      const btn = t ? t.closest(ACTION_BTN_SEL) : null;
      if (btn && (btn.disabled || btn.getAttribute('aria-disabled') === 'true')) {
        disabledDown = { id: ev.pointerId, btn, x: ev.clientX, y: ev.clientY };
      }
    }, true);
    document.addEventListener('pointerup', (ev) => {
      if (!disabledDown || ev.pointerId !== disabledDown.id) return;
      const d = disabledDown;
      disabledDown = null;
      // (a key that is gray with a reason of its own, data-none="1", is only `aria-disabled`: its click still comes,
      //  and says that reason and reports it. A 'disabled' from here as well counted one press twice.)
      if (Math.hypot(ev.clientX - d.x, ev.clientY - d.y) <= 14 && (d.btn.disabled || (d.btn.getAttribute('aria-disabled') === 'true' && d.btn.dataset.none !== '1'))) {
        emitNoop(d.btn.id || 'button', 'disabled');
      }
    }, true);
    document.addEventListener('pointercancel', () => { disabledDown = null; }, true);
  }

  // (Cut has two keys, one by the picture and one beside the features of the cut row, and they are one key: his note
  //  of Fri 18 Dec 2026, 10:11, "If I'm selecting the handles in the right menu, there should also be a cut button in
  //  the right, so I need a second copy of the cut button.")
  const onCut = () => {
    const u = getUnfView(), z = getZipView();
    if ((u && u.isOpen()) || (z && z.isOpen())) { emitNoop('cut', 'guest-open'); return; }
    const beforeAddr = fullAddress();
    const res = cutNow();
    if (res === false || fullAddress() === beforeAddr) emitNoop('cut', 'cannot-cut');
  };
  for (const id of ['cut', 'cut2']) { const b = $(id); if (b) b.addEventListener('click', onCut); }
  $('startover').addEventListener('click', () => load(makeModel(sigOf(page.view.m))));
  // (the round arrow puts back what is in front: the pattern to the middle, the figure to the view it opens with;
  //  when installCentrePop is wired, it owns #reset2's click + long-press + contextmenu.)
  $('reset3').addEventListener('click', resetFigure);
  const animPauseBtn = $('anim-pause');
  if (animPauseBtn) animPauseBtn.addEventListener('click', () => {
    if (!playCtrl.togglePrintPaused()) emitNoop('anim-pause', 'unavailable');
  });
  if (!deps.centreManaged) {
    $('reset2').addEventListener('click', () => { if (figureAlone()) resetFigure(); else wayHome(); });
  }
  // (the Surface's one key for Unfold and Zip it up, and the key on each one's strip that goes to the other:
  //  page-guest-kinds.js. A key that is gray says why at a press, in a few words beside it, and opens nothing)
  const guestPress = (el, res) => { if (res.why) keyNote(el, res.why); if (!res.ok) emitNoop(el.id, 'unavailable'); };
  if (unfOpenBtn && guestKinds) unfOpenBtn.addEventListener('click', () => guestPress(unfOpenBtn, guestKinds.press()));
  for (const from of ['unf', 'zip']) {
    const el = $(from + '-kind');
    if (el && guestKinds) el.addEventListener('click', (ev) => { ev.stopPropagation(); guestPress(el, guestKinds.swap(from)); });
  }
  if (decBtn) decBtn.addEventListener('click', () => {
    const u = getUnfView(), z = getZipView();
    if ((u && u.isOpen()) || (z && z.isOpen())) { emitNoop('dec', 'guest-open'); return; }
    const was = page.layout.decomposing;
    // (nothing to cut and nothing to adjust, page.js say(): the key is gray, and a press says why and opens nothing.
    //  Scissors that are on can still be put away.)
    if (!was && decBtn.dataset.none === '1') { keyNote(decBtn, 'No adjustable parameters'); emitNoop('dec', 'rigid'); return; }
    setDecompose(!was);
    if (page.layout.decomposing === was) emitNoop('dec', 'unavailable');
  });
  if (infoBtn) infoBtn.addEventListener('click', () => { setInfo(true); });

  for (const b of document.querySelectorAll('.tab')) {
    b.addEventListener('click', () => setMain(b.dataset.tab));
    b.addEventListener('keydown', (ev) => {
      if (ev.key !== 'ArrowLeft' && ev.key !== 'ArrowRight') return;
      ev.preventDefault();
      const next = page.layout.mainTab === 'pattern' ? 'surface' : 'pattern';
      setMain(next);
      const t = $('tab-' + next);
      if (t) t.focus();
    });
  }

  const arrowsOwn = (el) => !!(el && typeof el.closest === 'function' && el.closest('[role="tab"], [role="tablist"], [role="menu"], [role="listbox"], [role="radiogroup"], [role="slider"], [aria-haspopup="menu"], [aria-haspopup="listbox"]'));

  if (deps.centreOnWayId && $('path-pop')) {
    $('path-pop').addEventListener('contextmenu', (ev) => {
      const b = ev.target instanceof Element ? ev.target.closest('.path-way') : null;
      if (!b || !b.dataset.way) return;
      ev.preventDefault();
      centreOnWayId(b.dataset.way);
    });
  }
  window.addEventListener('hashchange', () => {
    { const scr = parseSyncConfig(location.search, location.hash).screen; if (scr !== null) setScreenWatch(scr); }
    { const tl = parseToplineParam('', location.hash); if (tl !== null) { if (typeof onToplineParam === 'function') onToplineParam(tl); if (typeof setTopline === 'function') setTopline(tl, true); } }
    { const tCfg = parseTierConfig('', location.hash); if (tCfg.explicit) holdTier(tCfg.mode === 'manual' ? tCfg.tier : 'auto'); }
    let h = location.hash.slice(1);
    try { h = decodeURIComponent(h); } catch { /* as it is */ }
    if (h === fullAddress()) return;
    const t = toyOf(location.hash);
    if (t !== null) { page.layout.toyAsked = t; setToy(toyDue(), { quiet: true }); }
    let d = null;
    try { d = decode(location.hash); } catch { d = null; }
    if (d) { try { openLook(d, location.hash); return; } catch { /* fall through */ } }
    const m = page.view.m;
    const ch = m && m.kind === 'S' ? sphereChartOf(location.hash) : m && m.kind === 'E' ? flatChartOf(location.hash, euclidSubtype(m) || 'wallpaper') : chartOf(location.hash);
    if (ch !== activeChart()) setChart(ch, true);
    if (t !== null) address();
  });

  window.addEventListener('keydown', (ev) => {
    const famous = getFamous();
    if ((ev.key === 'z' || ev.key === 'Z') && !ev.metaKey && !ev.ctrlKey && !ev.altKey && !isTypingTarget(document.activeElement) && !(famous && famous.isOpen()) && !infoUp()) {
      page.hand.zKeyHeld = true;
    }
  });
  window.addEventListener('keyup', (ev) => { if (ev.key === 'z' || ev.key === 'Z') page.hand.zKeyHeld = false; });
  window.addEventListener('blur', () => { page.hand.zKeyHeld = false; });

  window.addEventListener('keydown', (ev) => {
    const famous = getFamous();
    if ((famous && famous.isOpen()) || infoUp()) return;
    if (isFull() && ev.key === 'Escape') { setFull(false); ev.preventDefault(); return; }
    const zipView = getZipView(), unfView = getUnfView();
    if (zipView && zipView.isOpen() && !ev.metaKey && !ev.ctrlKey && !ev.altKey) {
      if (ev.key === 'Escape') { zipView.close(); ev.preventDefault(); return; }
      if ((ev.key === 'ArrowRight' || ev.key === 'ArrowLeft') && !ev.shiftKey && !isTypingTarget(document.activeElement) && !arrowsOwn(document.activeElement)) { zipView.go(ev.key === 'ArrowRight' ? 1 : -1); ev.preventDefault(); return; }
    }
    if (unfView && unfView.isOpen() && !ev.metaKey && !ev.ctrlKey && !ev.altKey) {
      if (ev.key === 'Escape') { unfView.close(); ev.preventDefault(); return; }
      if ((ev.key === 'ArrowRight' || ev.key === 'ArrowLeft') && !ev.shiftKey && !isTypingTarget(document.activeElement) && !arrowsOwn(document.activeElement)) { unfView.play(ev.key === 'ArrowRight' ? 'pattern' : 'surface'); ev.preventDefault(); return; }
    }
    if (ev.key === 'Escape') {
      if (isPrintMenuOpen()) { closePrintMenu(true); ev.preventDefault(); }
      else if (typeof deps.isTimeColorOpen === 'function' && deps.isTimeColorOpen()) { deps.closeTimeColor(); ev.preventDefault(); }   // (the card "Time + Color", with the keyboard outside it)
      else choose(null);
      return;
    }
    if (isTypingTarget(document.activeElement) || ev.metaKey || ev.ctrlKey || ev.altKey) return;
    if (ev.key === ' ' || ev.key === 'Spacebar' || ev.code === 'Space') {
      if (ev.defaultPrevented || ev.isComposing || ev.shiftKey ||
          isPrintMenuOpen() || deps.isTimeColorOpen?.() || $('path-pop')?.hidden === false || $('centre-pop')?.hidden === false) return;
      // A click leaves focus on Play or Pause animation. Keep Space from clicking
      // them again via native button activation. Other controls keep native Space.
      const owner = document.activeElement?.closest('button, a, summary, [role="button"], [role="dialog"], [role="menu"], [role="tab"], [role="switch"], [role="checkbox"], [role="radio"]');
      if (owner && owner !== $('go2') && owner !== $('anim-pause')) return;
      const zipNow = getZipView(), unfNow = getUnfView();
      if (unfNow && unfNow.isOpen()) {
        ev.preventDefault();
        if (!ev.repeat) unfNow.toggle();
        return;
      }
      if (zipNow && zipNow.isOpen()) {
        ev.preventDefault();
        if (!ev.repeat) zipNow.toggle();
        return;
      }
      const surfFocus = isShown3() && (document.activeElement === $('c3') || (!isBoth() && page.layout.mainTab === 'surface'));
      if (surfFocus && guestKinds && !page.layout.decomposing) {
        ev.preventDefault();
        if (!ev.repeat) {
          const res = guestKinds.press();
          if (res.ok && getZipView()?.isOpen()) getZipView()?.play?.();
          else if (!res.ok && (res.why || !unfOpenBtn?.hidden)) guestPress(unfOpenBtn, res);
        }
        return;
      }
      if (!isShown2()) return;
      ev.preventDefault();
      if (!ev.repeat) playCtrl.pausePattern();
      return;
    }
    if ((ev.key === 'ArrowRight' || ev.key === 'ArrowLeft') && !ev.shiftKey && bookWalks() && !arrowsOwn(document.activeElement)) { bookGo(ev.key === 'ArrowRight' ? 1 : -1); ev.preventDefault(); return; }
    if ((ev.key === 'c' || ev.key === 'C') && document.activeElement !== $('custom-in')) {
      if ((unfView && unfView.isOpen()) || (zipView && zipView.isOpen())) return;
      if (!$('cut').disabled) cutNow();
      return;
    }
    // (G: the marks of the group, shown or hidden. His note of Tue 8 Dec 2026, 14:36: "I can press G to ... turn it on
    // and G to turn it off again, but I don't need a button for it". Not while a field has the keyboard (above); a key
    // held down says it once; and only while the pattern is in sight: under the Surface's tab a press would change a
    // picture that is not there to be seen.)
    if (ev.key === 'g' || ev.key === 'G') { if (!ev.repeat && isShown2()) setMarks(!marksOn()); ev.preventDefault(); return; }
    const surfActive = isShown3() && (document.activeElement === $('c3') || (!isBoth() && page.layout.mainTab === 'surface'));
    if (ev.key === '+' || ev.key === '=') {
      if (surfActive) { if (stage.zoomBy) stage.zoomBy(1.2); }
      else if (isShown2() && disc.zoomBy) disc.zoomBy(Math.log(1.2));
      else return;
      ev.preventDefault();
    } else if (ev.key === '-' || ev.key === '_') {
      if (surfActive) { if (stage.zoomBy) stage.zoomBy(1 / 1.2); }
      else if (isShown2() && disc.zoomBy) disc.zoomBy(-Math.log(1.2));
      else return;
      ev.preventDefault();
    } else if (ev.key === '0' || ev.key === 'Home') {
      if (surfActive) resetFigure();
      else if (isShown2()) wayHome();
      else return;
      ev.preventDefault();
    }
  });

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
  if (slotMain) window.addEventListener('resize', fitMain, { passive: true });
  window.addEventListener('resize', sizeLatencyCanvas, { passive: true });
  if (wideMq) {
    const on = () => { if (!isShown3()) stage.stop(); disc.invalidateSize(); disc.invalidateRect(); stage.invalidateRect(); fluid.invalidateSize(); fluid.markDirty(); page.pane.dirty2 = true; page.pane.dirty3 = true; request(); };
    for (const mq of [wideMq, shortSideMq]) if (mq) (mq.addEventListener ? mq.addEventListener('change', on) : mq.addListener?.(on));
  }

  // Global Apple Pencil tap normalizer (outside #famous)
  const KEY_SEL = 'button, [role="button"], [role="tab"], [role="option"], [role="menuitem"], [role="menuitemradio"], a[href], summary, label, input[type="checkbox"], input[type="radio"]';
  const scrolledBy = (el) => { let s = window.scrollX + window.scrollY; for (let e = el; e; e = e.parentElement) s += e.scrollLeft + e.scrollTop; return s; };
  const penTapCtrl = installPenTapNormalizer({
    selector: KEY_SEL,
    excludeSelector: '#famous',
    passiveDown: true,
    preventDefaultOnDown: false,
    maxTapPx: PEN_SLOP,
    maxTapMs: PEN_LONG,
    isBackdrop: (t) => typeof HTMLDialogElement !== 'undefined' && t instanceof HTMLDialogElement,
    captureScroll: (key) => scrolledBy(key),
    didScroll: (s, key) => scrolledBy(key) !== s,
  });

  return { penTaps: () => penTapCtrl.getStats() };
}
