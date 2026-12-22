// page-ui-input.js — what the page hears before its parts do: the hands on the pattern's pane and on the window, the
// address, and the size of things. The keys of the bar are page-bar-keys.js, the keyboard page-keyboard.js.

import { chartOf } from './chart.js';
import { sphereChartOf } from './sphere-chart.js';
import { euclidSubtype } from './euclid-chart.js';
import { toyOf } from './toy.js';
import { parseToplineParam } from './page-meter.js';
import { parseSyncConfig } from './vsync.js';
import { parseTierConfig } from './governor.js';
import { installBarKeys } from './page-bar-keys.js';
import { installKeyboard } from './page-keyboard.js';
import { installPenTapNormalizer } from './page-pen.js';

/** Each part takes what it reads of the page by name; two that hear one thing hear it in the order they stand in here. */
export function installPageInputListeners(deps) {
  const at = {
    ...deps, disc: deps.getDisc(), stage: deps.getStage(), fluid: deps.getFluid(), paneBridge: deps.getPaneBridge(),
    playCtrl: deps.getPlayCtrl(), governor: deps.getGovernor(),
  };
  handsOnPane(at);
  handsOnWindow(at);
  arrowsOnPane(at);
  cursorsOverPictures(at);
  pressesThatCatchPlay(at);
  pressesOnCardTabs(at);
  const { guestPress } = installBarKeys(at);
  rightPressesOnWays(at);
  addressTyped(at);
  installKeyboard({ ...at, guestPress });
  changesOfSize(at);

  // Global Apple Pencil tap normalizer (outside #famous)
  const scrolledBy = (el) => { let s = window.scrollX + window.scrollY; for (let e = el; e; e = e.parentElement) s += e.scrollLeft + e.scrollTop; return s; };
  const penTapCtrl = installPenTapNormalizer({
    selector: 'button, [role="button"], [role="tab"], [role="option"], [role="menuitem"], [role="menuitemradio"], a[href], summary, label, input[type="checkbox"], input[type="radio"]',
    excludeSelector: '#famous',
    isBackdrop: (t) => typeof HTMLDialogElement !== 'undefined' && t instanceof HTMLDialogElement,
    captureScroll: (key) => scrolledBy(key),
    didScroll: (s, key) => scrolledBy(key) !== s,
  });

  return { penTaps: () => penTapCtrl.getStats() };
}

/** Pattern pane gesture/wheel/pointer capture: while the pane of p2 is up, its hands go to the disc before anything else hears them. */
function handsOnPane({ $, page, stage2, p2El, disc, paneBridge, wayHome }) {
  stage2.addEventListener('wheel', (ev) => { page.hand.lastWheelAt = performance.now(); if (paneBridge.on && disc.wheel(ev)) ev.stopPropagation(); }, { capture: true, passive: false });
  for (const type of ['gesturestart', 'gesturechange', 'gestureend']) stage2.addEventListener(type, (ev) => { if (paneBridge.on && disc.gesture(ev)) ev.stopPropagation(); }, { capture: true, passive: false });
  for (const type of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel']) stage2.addEventListener(type, (ev) => { if ((paneBridge.on || type !== 'pointerdown') && ev.target === p2El && disc.pointer(ev)) ev.stopPropagation(); }, { capture: true });
  p2El.addEventListener('dblclick', () => { if (paneBridge.on) wayHome(); });
  const noMenu = (ev) => { if (ev.target === $('c2') || ev.target === p2El || ev.target === stage2) ev.preventDefault(); };
  stage2.addEventListener('contextmenu', noMenu);
  stage2.addEventListener('selectstart', noMenu);
  p2El.addEventListener('touchstart', (ev) => { if (ev.target === p2El) ev.preventDefault(); }, { passive: false });
}

/** Which pointers are down anywhere, whether the last hand was a finger's, and when it last did anything. */
function handsOnWindow({ page, governor, activeAllPtrs, activeTouchPtrs }) {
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

/** The arrows slide the pattern while its pane has the keyboard; 0 and Home take it home. */
function arrowsOnPane({ page, stage2, p2El, disc, paneBridge, activeChart, bookWalks, clearGlide, handOnPlay, unslide, movePattern, settleAll, panePush, refreshPreview, address, wayHome }) {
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
}

/** The cursor over a picture is a hand where a press would do something. It is asked once a frame, and not at each move. */
function cursorsOverPictures({ $, page, p2El, disc, stage, paneBridge, hitAt, playable, syncPenHoverTarget }) {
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
        syncPenHoverTarget(el);
      }
    };
    el.addEventListener('pointermove', (ev) => {
      if (ev.buttons || ev.pointerType === 'touch' || (needPane && !paneBridge.on)) return;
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
      syncPenHoverTarget(c3El);
    }
  };
  c3El.addEventListener('pointermove', (ev) => {
    if (ev.buttons || ev.pointerType === 'touch') return;
    p3X = ev.clientX;
    p3Y = ev.clientY;
    if (!raf3) raf3 = requestAnimationFrame(run3);
  }, { passive: true });
}

/** A press on the pattern that stops Play is remembered, so that its tap starts nothing. */
function pressesThatCatchPlay({ $, page, stage2, p2El, playCtrl, isPainting }) {
  stage2.addEventListener('pointerdown', (ev) => {
    if (ev.target !== $('c2') && ev.target !== p2El) return;
    const draws = isPainting() && !(ev.pointerType === 'mouse' && ev.button !== 0);
    const pl = playCtrl.getPlay();
    page.hand.goCaught = !draws && !!pl && pl.kind === 'go';
  }, { capture: true });
}

function pressesOnCardTabs({ $, page, cardsAreTabs, syncOpen }) {
  $('cards').addEventListener('click', (ev) => {
    // (a tab that is not the open one: a press opens it, and does nothing else)
    const card = cardsAreTabs() && ev.target instanceof Element ? ev.target.closest('.card') : null;
    if (!card || card.dataset.open === '1') return;
    ev.preventDefault(); ev.stopPropagation();
    page.choice.openCut = Number(card.dataset.cut); syncOpen();
  }, true);
}

/** A right press on a line of Play's list takes the pattern to what that line goes round. */
function rightPressesOnWays({ $, centreOnWayId }) {
  if (!$('path-pop')) return;
  $('path-pop').addEventListener('contextmenu', (ev) => {
    const b = ev.target instanceof Element ? ev.target.closest('.path-way') : null;
    if (!b || !b.dataset.way) return;
    ev.preventDefault();
    centreOnWayId(b.dataset.way);
  });
}

/** Another address typed over the page's own, or gone back to: its options, then its surface, or else its view of this one. */
function addressTyped({
  page, setScreenWatch, onToplineParam, setTopline, holdTier, fullAddress, setToy, toyDue, decode, openLook, flatChartOf, activeChart, setChart, address,
}) {
  window.addEventListener('hashchange', () => {
    { const scr = parseSyncConfig(location.search, location.hash).screen; if (scr !== null) setScreenWatch(scr); }
    { const tl = parseToplineParam('', location.hash); if (tl !== null) { onToplineParam(tl); setTopline(tl, true); } }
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
}

/** The pictures' places and sizes are read anew when the window, the bar over them or the pattern's own canvas changes. */
function changesOfSize({ $, page, disc, stage, fluid, slotMain, fitMain, sizeLatencyCanvas, wideMq, shortSideMq, isShown3, request }) {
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
}
