// page-ui-input.js — UI overlays, Apple Pencil tap/hover normalizers, signature keypad, catalog/book, print menu, and input listeners.

import { loop, later } from './loop.js';
import { makeModel, parseSignature, sigOf, sigText } from './model.js';
import { PATH } from './play-path.js';
import { createPathPop } from './path-pop.js';
import { createCentrePop, specialPointsOf } from './centre-pop.js';
import { createViewPop } from './view-pop.js';
import { afterTap, barMoved, createDrawer, dismissOutside, keysInSight, noteSpot, onKey, roomOf } from './float-place.js';
import { PAD_ROWS, padKey, padPress, formatTypedSig } from './sig-pad.js';
import { chartOf } from './chart.js';
import { sphereChartOf } from './sphere-chart.js';
import { euclidSubtype } from './euclid-chart.js';
import { MULTISCALE_DEFAULT } from './fluid-quality.js';
import { tcSummary } from './tc-ui.js';
import { takesTc } from './motifs.js';
import { toyOf } from './toy.js';
import { createFamous, SWIPE } from './famous.js';
import { sigTextOf, formatConwayCost } from './signature.js';
import { runBookSlide } from './slide.js';
import { parseToplineParam } from './page-meter.js';
import { parseSyncConfig } from './vsync.js';
import { parseTierConfig } from './governor.js';
import { JETS_VISCOSITY } from './viscosity.js';
import { JET_KICK, JET_TRAILS } from './jet-style.js';
import { wheelSlide } from './wheel-slide.js';
import { hasPants, pantsCutNames } from './pants-cuts.js';

const PEN_SLOP = 16;
const PEN_LONG = 800;
const PEN_ECHO = 450;
const PEN_NEAR = 28;
const FULL_SEEN_MS = 2600;
/** Do the keys go to a field that is being typed in? */
const isTypingTarget = (el) => !!(el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable));

export function dispatchUiNoop(control, sig = '', reason = 'noop') {
  if (typeof window === 'undefined' || typeof window.dispatchEvent !== 'function' || typeof CustomEvent !== 'function') return;
  window.dispatchEvent(new CustomEvent('orbiflow:ui-noop', { detail: { control: String(control || ''), sig: String(sig || ''), reason: String(reason || 'noop') } }));
}

let sharedKeyNoteEl = null, sharedKeyNoteTimer = 0;
/** A few words beside a key, for the two seconds they take to read: why a press did nothing (float-place.js, noteSpot). */
function showKeyNote(btn, text, ms = 2200) {
  if (!btn || typeof document === 'undefined') return;
  if (!sharedKeyNoteEl || !sharedKeyNoteEl.isConnected) {
    sharedKeyNoteEl = document.createElement('div');
    sharedKeyNoteEl.className = 'key-note';
    sharedKeyNoteEl.id = 'key-note';
    sharedKeyNoteEl.setAttribute('role', 'status');
    sharedKeyNoteEl.setAttribute('aria-live', 'polite');
    document.body.append(sharedKeyNoteEl);
  }
  sharedKeyNoteEl.textContent = text;
  const b = btn.getBoundingClientRect(), at = noteSpot({ key: { l: b.left, t: b.top, r: b.right, b: b.bottom }, w: sharedKeyNoteEl.offsetWidth, h: sharedKeyNoteEl.offsetHeight, win: roomOf(document), keys: keysInSight(document) });
  sharedKeyNoteEl.style.left = `${Math.round(at.left)}px`;
  sharedKeyNoteEl.style.top = `${Math.round(at.top)}px`;
  sharedKeyNoteEl.dataset.on = '0';
  void sharedKeyNoteEl.offsetWidth;
  sharedKeyNoteEl.dataset.on = '1';
  clearTimeout(sharedKeyNoteTimer);
  sharedKeyNoteTimer = setTimeout(() => { if (sharedKeyNoteEl) sharedKeyNoteEl.dataset.on = '0'; }, ms);
}

/**
 * Parameterized Apple Pencil tap normalizer for UI buttons and dialog backdrops.
 * Synthesizes crisp clicks on pen-up within `maxTapPx` when not scrolled, and drops
 * any trailing native click within `echoMs` / `echoNearPx` to prevent double-fires.
 */
function installPenTapNormalizer({
  selector,
  excludeSelector = null,
  passiveDown = true,
  preventDefaultOnDown = false,
  maxTapPx = PEN_SLOP,
  maxTapMs = PEN_LONG,
  echoMs = PEN_ECHO,
  echoNearPx = PEN_NEAR,
  isDisabled = (el) => !!el.disabled || el.getAttribute('aria-disabled') === 'true',
  isBackdrop = () => false,
  onBackdrop = null,
  captureScroll = () => 0,
  didScroll = () => false,
  matchEchoTarget = null,
} = {}) {
  if (typeof document === 'undefined' || typeof window === 'undefined') {
    return { getStats: () => ({ made: 0, dropped: 0 }) };
  }
  let down = null;
  let recent = null;
  let synth = false;
  let made = 0;
  let dropped = 0;

  document.addEventListener('pointerdown', (ev) => {
    down = null;
    recent = null;
    if (!ev.isPrimary || ev.pointerType !== 'pen' || ev.button > 0) return;
    const t = ev.target instanceof Element ? ev.target : null;
    if (!t || (excludeSelector && t.closest(excludeSelector))) return;
    const backdrop = isBackdrop(t);
    const key = backdrop ? t : t.closest(selector);
    if (!key || (!backdrop && isDisabled(key))) return;
    if (preventDefaultOnDown) ev.preventDefault();
    down = {
      id: ev.pointerId,
      key,
      backdrop,
      x: ev.clientX,
      y: ev.clientY,
      at: performance.now(),
      scroll: captureScroll(key),
    };
  }, { capture: true, passive: passiveDown });

  const clearDown = (ev) => {
    if (down && ev.pointerId === down.id) down = null;
  };
  window.addEventListener('pointercancel', clearDown, { capture: true, passive: passiveDown });

  window.addEventListener('pointerup', (ev) => {
    if (!down || ev.pointerId !== down.id) return;
    const d = down;
    down = null;
    if (Math.hypot(ev.clientX - d.x, ev.clientY - d.y) > maxTapPx) return;
    if (Number.isFinite(maxTapMs) && performance.now() - d.at > maxTapMs) return;
    if (didScroll(d.scroll, d.key)) return;
    if (d.backdrop && onBackdrop) {
      if (onBackdrop(d.key)) {
        recent = { key: d.key, x: ev.clientX, y: ev.clientY, at: performance.now() };
      }
      return;
    }
    if (!d.key.isConnected || (!d.backdrop && (isDisabled(d.key) || d.key.dataset?.pathHold === '1' || d.key.dataset?.centreHold === '1'))) return;
    recent = { key: d.key, x: ev.clientX, y: ev.clientY, at: performance.now() };
    synth = true;
    made++;
    try { d.key.click(); } finally { synth = false; }
  }, { capture: true });

  document.addEventListener('click', (ev) => {
    if (synth || !recent) return;
    if (performance.now() - recent.at > echoMs) { recent = null; return; }
    if (!(ev.isTrusted || ev.detail > 0)) return;
    const t = ev.target instanceof Element ? ev.target : null;
    if (excludeSelector && t && t.closest(excludeSelector)) return;
    const matched = matchEchoTarget
      ? matchEchoTarget(t, recent)
      : (t && (t === recent.key || recent.key.contains(t)));
    if (matched || Math.hypot(ev.clientX - recent.x, ev.clientY - recent.y) <= echoNearPx) {
      ev.preventDefault();
      ev.stopImmediatePropagation();
      recent = null;
      dropped++;
    }
  }, { capture: true });

  return { getStats: () => ({ made, dropped }) };
}

export function createViewportChrome(deps) {
  const {
    $,
    rootEl,
    slotMain,
    fullBtn,
    fullExit,
    getFluid,
    getDisc,
    getStage,
    getFidelity,
    getGovernor,
    getSkipLog,
    getAbout,
    getFamous,
    setInfo,
    closePrintMenu,
    closeViewsNote,
    fitMain,
    request,
    page,
  } = deps;

  let lastHostFoot = null;
  // (Spacesheep's line is clear until the page is scrolled to its end. Where the picture is fixed to the window nothing
  // scrolls the page, so a clear line covers nothing there, and the picture keeps its foot when a list is opened)
  const isClear = (el) => el.children.length > 0 && [...el.children].every((k) => { const c = getComputedStyle(k); return c.visibility === 'hidden' || Number(c.opacity) === 0; });
  function hostFoot() {
    let h = 0;
    try {
      const fixed = !!slotMain && getComputedStyle(slotMain).position === 'fixed';
      for (const el of document.querySelectorAll('body > [data-ss-colophon], body > [data-ss-chrome]')) {
        const cs = getComputedStyle(el);
        if (cs.display === 'none' || cs.visibility === 'hidden' || (cs.position !== 'sticky' && cs.position !== 'fixed')) continue;
        if (fixed && isClear(el)) continue;
        const r = el.getBoundingClientRect(), H = window.innerHeight;
        if (r.height > 0 && r.height <= 140 && r.top > H * 0.6 && r.top < H) h = Math.max(h, H - r.top);
      }
    } catch { /* no band, or a browser that cannot say: the view takes the whole screen */ }
    const next = Math.round(h);
    if (next !== lastHostFoot) {
      lastHostFoot = next;
      rootEl.style.setProperty('--host-foot', next + 'px');
    }
    return h;
  }

  let full = false, fullOwnsScreen = false, fullSeenAt = 0, fullSeenTimer = 0, fullDown = null;
  function fullSeen() {
    if (!full || !fullExit) return;
    fullSeenAt = performance.now();
    if (rootEl.dataset.fullSeen !== '1') rootEl.dataset.fullSeen = '1';
    if (fullSeenTimer) return;
    const laterTick = () => {
      fullSeenTimer = 0;
      if (!full || !fullExit) return;
      const left = FULL_SEEN_MS - (performance.now() - fullSeenAt);
      if (left > 15) fullSeenTimer = setTimeout(laterTick, left); else rootEl.dataset.fullSeen = '0';
    };
    fullSeenTimer = setTimeout(laterTick, FULL_SEEN_MS);
  }
  const screenEl = () => document.fullscreenElement || document.webkitFullscreenElement || null;

  /** Lay the main picture over the whole screen, or bring the page back. screen: ask the browser for the screen itself. */
  function setFull(on, { screen = true } = {}) {
    on = !!slotMain && !!fullBtn && !!on;
    if (on === full) return;
    getFidelity().suppress(450);
    getGovernor().suppressMotionAdaptation(1200);
    const skipLog = getSkipLog();
    if (skipLog) skipLog.recordEvent('fullscreen', { to: on ? 'on' : 'off' });
    full = on;
    if (on) { closePrintMenu(false); closeViewsNote(false); hostFoot(); }
    const holder = slotMain.parentElement;
    if (holder) holder.style.minHeight = on ? `${holder.getBoundingClientRect().height}px` : '';
    rootEl.classList.toggle('full', on);
    fullBtn.setAttribute('aria-pressed', String(on));
    if (fullSeenTimer) { clearTimeout(fullSeenTimer); fullSeenTimer = 0; }
    if (fullExit) fullExit.hidden = !on;
    if (on) rootEl.dataset.fullSeen = '0'; else delete rootEl.dataset.fullSeen;
    fullDown = null;
    if (on) {
      fullSeen();
      if (fullExit) { try { fullExit.focus({ preventScroll: true }); } catch { /* no matter */ } }
      const el = document.documentElement, ask = el.requestFullscreen || el.webkitRequestFullscreen;
      if (screen && ask && (document.fullscreenEnabled || document.webkitFullscreenEnabled) && !screenEl()) {
        fullOwnsScreen = true;
        try { const p = ask.call(el, { navigationUI: 'hide' }); if (p && p.catch) p.catch(() => { fullOwnsScreen = false; }); } catch { fullOwnsScreen = false; }
      }
    } else {
      if (fullOwnsScreen && screenEl()) {
        const leave = document.exitFullscreen || document.webkitExitFullscreen;
        try { const p = leave.call(document); if (p && p.catch) p.catch(() => { /* already left */ }); } catch { /* already left */ }
      }
      fullOwnsScreen = false;
      try { fullBtn.focus({ preventScroll: true }); } catch { /* no matter */ }
    }
    const disc = getDisc(), stage = getStage(), fluid = getFluid();
    disc.invalidateSize(); disc.invalidateRect(); stage.invalidateRect(); fluid.invalidateSize();
    fluid.markDirty();
    page.pane.dirty2 = true; page.pane.dirty3 = true; request();
    if (!on) fitMain();
  }

  if (fullBtn && slotMain) {
    fullBtn.addEventListener('click', () => setFull(!full));
    if (fullExit) fullExit.addEventListener('click', () => setFull(false));
    const left = () => { if (full && fullOwnsScreen && !screenEl()) setFull(false); };
    document.addEventListener('fullscreenchange', left);
    document.addEventListener('webkitfullscreenchange', left);
    slotMain.addEventListener('pointermove', (ev) => { if (full && ev.pointerType === 'mouse' && !ev.buttons) fullSeen(); }, { passive: true });
    slotMain.addEventListener('pointerdown', (ev) => { if (full) fullDown = { id: ev.pointerId, x: ev.clientX, y: ev.clientY, t: ev.timeStamp }; }, { passive: true });
    slotMain.addEventListener('pointerup', (ev) => {
      const d = fullDown;
      fullDown = null;
      if (full && d && d.id === ev.pointerId && ev.timeStamp - d.t < 400 && Math.hypot(ev.clientX - d.x, ev.clientY - d.y) < 10) fullSeen();
    }, { passive: true });
  }

  window.addEventListener('resize', () => {
    const famous = getFamous ? getFamous() : null;
    const about = getAbout ? getAbout() : null;
    if (full || (famous && famous.isOpen()) || (about && about.isOpen())) hostFoot();
  }, { passive: true });

  return {
    hostFoot,
    setFull,
    isFull: () => full,
    reveal: (el) => {
      if (!el || !slotMain || typeof window.scrollBy !== 'function') return;
      const over = el.getBoundingClientRect().bottom + 8 - window.innerHeight, room = slotMain.getBoundingClientRect().top - 8;
      if (over > 0 && room > 0) window.scrollBy(0, Math.min(over, room));
    },
  };
}

/** Whether the inline Conway cost readout fits inside .custom-field without crowding text or covering the centre tap zone. */
export function sigCostFits({ boxW, sigW, costW, padL = 11, keyW = 40 }) {
  if (!(boxW > 0) || !(costW > 0)) return false;
  const rightSpan = keyW + costW + 2;
  if (boxW / 2 <= rightSpan) return false;
  return boxW - padL - rightSpan - 8 >= sigW;
}

/** Hover tooltip text naming Conway's cost (rounded to the nearest cent, plus exact fraction when non-integer). */
export function conwayCostTitle(info) {
  if (!info || !info.text) return '';
  return info.den > 1 ? `Conway's cost: ${info.text} (${info.exact})` : `Conway's cost: ${info.text}`;
}

let syncFieldCostFn = null;

export function installSigFieldAndPad({ $, load, surfaceForBad, playCtrl, hostFoot, page }) {
  const field = $('custom-in');
  if (!field) return { syncCost: () => {} };
  const fieldWrap = field.parentElement;
  const costEl = $('sig-cost');
  let lastParsed = null;
  let measureCtx = null;
  const textWidthOf = (text, font, fallbackPx) => {
    const s = String(text || '');
    if (!s) return 0;
    try {
      if (!measureCtx && typeof document !== 'undefined') {
        const c = document.createElement('canvas');
        measureCtx = c.getContext && c.getContext('2d');
      }
      if (measureCtx) {
        measureCtx.font = font;
        return measureCtx.measureText(s).width;
      }
    } catch { /* headless fallback */ }
    return s.length * fallbackPx;
  };
  let cachedBoxW = 0;
  const readBoxW = () => {
    if (cachedBoxW > 0) return cachedBoxW;
    return fieldWrap ? fieldWrap.clientWidth || 0 : 0;
  };
  const syncCost = (parsed = lastParsed) => {
    lastParsed = parsed && parsed.orders ? parsed : null;
    const info = lastParsed ? formatConwayCost(lastParsed) : null;
    if (!info) {
      field.removeAttribute('title');
      if (costEl) { costEl.hidden = true; costEl.textContent = ''; costEl.removeAttribute('title'); }
      if (fieldWrap) { delete fieldWrap.dataset.cost; fieldWrap.style.removeProperty('--cost-pad'); }
      return;
    }
    const tip = conwayCostTitle(info);
    if (field.title !== tip) field.title = tip;
    if (!costEl || !fieldWrap) return;
    if (costEl.textContent !== info.text) costEl.textContent = info.text;
    if (costEl.title !== tip) { costEl.title = tip; costEl.setAttribute('aria-label', tip); }
    const boxW = readBoxW();
    const cs = typeof getComputedStyle === 'function' ? getComputedStyle(field) : null;
    const fontFamily = (cs && cs.fontFamily) || 'system-ui, sans-serif';
    const fontSize = (cs && parseFloat(cs.fontSize)) || 15;
    const padL = (cs && parseFloat(cs.paddingLeft)) || 11;
    const sigW = textWidthOf(field.value, `${fontSize}px ${fontFamily}`, fontSize * 0.62);
    const costW = Math.ceil(textWidthOf(info.text, `550 12px ${fontFamily}`, 7.2)) + 8;
    const fits = sigCostFits({ boxW, sigW, costW, padL, keyW: 40 });
    if (fits) {
      costEl.hidden = false;
      fieldWrap.dataset.cost = '1';
      fieldWrap.style.setProperty('--cost-pad', `${Math.ceil(40 + costW + 4)}px`);
    } else {
      costEl.hidden = true;
      delete fieldWrap.dataset.cost;
      fieldWrap.style.removeProperty('--cost-pad');
    }
  };
  syncFieldCostFn = syncCost;
  if (costEl) {
    costEl.addEventListener('click', () => {
      try { field.focus({ preventScroll: true }); } catch { field.focus(); }
    });
  }
  if (fieldWrap && typeof ResizeObserver === 'function') {
    const ro = new ResizeObserver((entries) => {
      const w = entries[0] && entries[0].contentRect ? entries[0].contentRect.width : fieldWrap.clientWidth;
      if (Math.abs(w - cachedBoxW) > 0.5) {
        cachedBoxW = w;
        syncCost();
      }
    });
    ro.observe(fieldWrap);
  }
  if (typeof window !== 'undefined') {
    window.addEventListener('resize', () => { cachedBoxW = fieldWrap ? fieldWrap.clientWidth || 0 : 0; syncCost(); }, { passive: true });
  }
  let fresh = false;
  let typed = false;
  // The page's offer on a desk: entering the field selects its whole text, so what is typed takes its place. That
  // selection is the page's, not his: Backspace on it edits the text from its end, and does not erase it (his note
  // of Sat 12 Dec 2026, 17:28: "when I click back and press backspace, it deletes the whole thing. Instead, it
  // should let me edit the thing I've entered"). A selection he makes himself is his, and goes as ever.
  let offered = false, deleting = '';
  const whole = () => { offered = true; try { field.setSelectionRange(0, field.value.length); } catch { /* a field that has no caret */ } };
  const isOffer = () => offered && field.value.length > 0 && field.selectionStart === 0 && field.selectionEnd === field.value.length;
  const typeInfinity = () => {
    const res = formatTypedSig(field.value, field.selectionStart);
    if (!res.changed) return;
    field.value = res.text;
    if (res.caret !== null) { try { field.setSelectionRange(res.caret, res.caret); } catch { /* a field that has no caret */ } }
  };

  const pad = $('sig-pad'), coarse = typeof window.matchMedia === 'function' ? window.matchMedia('(pointer: coarse)') : null;
  let armed = false, sysKeys = false, passing = false, padDown = -Infinity;
  const touchy = () => !!pad && !!coarse && coarse.matches;
  const setArmed = (on) => { armed = !!on; if (armed) field.dataset.armed = '1'; else delete field.dataset.armed; };
  const syncKeys = () => { if (pad) field.setAttribute('inputmode', touchy() && !sysKeys ? 'none' : 'text'); };
  const showPad = (on) => { if (!pad || (on && document.activeElement !== field) || pad.hidden === !on) return; if (on) hostFoot(); pad.hidden = !on; barMoved(); };
  const refocus = () => { passing = true; try { field.focus({ preventScroll: true }); } catch { field.focus(); } passing = false; };
  const endPad = () => { showPad(false); setArmed(false); if (sysKeys) { sysKeys = false; syncKeys(); } };
  const leaveField = () => { padDown = -Infinity; if (document.activeElement === field) field.blur(); else endPad(); };
  // Where the pad stands in the column the bar of tabs is under it, and goes up by the pad's height as the pad shuts. So
  // a press that shuts it is let reach its key first: shut as the finger lifted, the pad took the tabs, the prints and
  // the (i) from under it, and the press was lost. (`padWaits`: such a press is on its way; `padOwed`: the pad is to shut
  // at its end.)
  let padWaits = 0, padOwed = false;
  const padGoes = () => { clearTimeout(padWaits); padWaits = 0; if (padOwed) { padOwed = false; leaveField(); } };

  if (pad) {
    const svg = (d) => `<svg viewBox="0 0 20 20" width="22" height="22" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
    const ART = {
      back: svg('<path d="M7.2 5h8.3A1.5 1.5 0 0 1 17 6.5v7a1.5 1.5 0 0 1-1.5 1.5H7.2L3 10z"/><path d="M9.6 8l4 4M13.6 8l-4 4"/>'),
      kbd: svg('<rect x="2.5" y="5" width="15" height="10" rx="2"/><path d="M5.6 8h.01M8.5 8h.01M11.5 8h.01M14.4 8h.01M5.6 10.4h.01M14.4 10.4h.01M8 12.5h4"/>'),
      done: svg('<path d="M4.5 10.5l3.5 3.5 7.5-8"/>'),
    };
    PAD_ROWS.forEach((row, i) => {
      const r = document.createElement('div');
      r.className = 'sig-row'; r.dataset.row = String(i);
      for (const k of row) {
        const b = document.createElement('button');
        b.type = 'button'; b.className = 'sig-key'; b.dataset.pad = k.id; b.dataset.kind = k.kind; b.tabIndex = -1; b.setAttribute('aria-label', k.say);
        if (ART[k.id]) b.innerHTML = ART[k.id]; else b.textContent = k.show;
        r.append(b);
      }
      pad.append(r);
    });
    pad.addEventListener('pointerdown', (ev) => { padDown = performance.now(); ev.preventDefault(); });
    pad.addEventListener('mousedown', (ev) => ev.preventDefault());
    pad.addEventListener('click', (ev) => {
      const b = ev.target instanceof Element ? ev.target.closest('.sig-key') : null, k = b ? padKey(b.dataset.pad) : null;
      if (!k) return;
      if (k.kind === 'done') { leaveField(); return; }
      if (k.kind === 'kbd') {
        sysKeys = true; showPad(false); setArmed(false);
        passing = true; field.blur(); passing = false;
        syncKeys();
        refocus();
        return;
      }
      if (document.activeElement !== field) refocus();
      const r = padPress({ text: field.value, armed, start: field.selectionStart, end: field.selectionEnd }, k.id, field.maxLength > 0 ? field.maxLength : undefined);
      if (!r.did) return;
      field.value = r.text;
      try { field.setSelectionRange(r.caret, r.caret); } catch { /* a field that has no caret */ }
      field.dispatchEvent(new Event('input', { bubbles: true }));
    });
    field.addEventListener('pointerdown', () => { if (document.activeElement === field) { setArmed(false); offered = false; } });
    field.addEventListener('click', () => { if (touchy() && !sysKeys && document.activeElement === field) showPad(true); });
    // The pad shows only while the signature field has focus (his note of Mon 14 Dec 2026, 20:55): any press, drag,
    // pinch or scroll outside the field and pad blurs the field and dismisses the pad while letting the action proceed.
    // Only a press on a key directly below a static column pad waits for its click so the key does not jump away first.
    document.addEventListener('pointerdown', (ev) => {
      if (!(ev.target instanceof Element)) return;
      const inField = ev.target === field || (!!ev.target.closest('.custom-field') && !ev.target.closest('#famous-key'));
      if (ev.target.closest('#sig-pad') || inField) { clearTimeout(padWaits); padWaits = 0; padOwed = false; return; }
      if (pad.hidden) {
        if (document.activeElement === field) leaveField();
        return;
      }
      if (onKey(ev.target) && getComputedStyle(pad).position === 'static') {
        padOwed = true;
        clearTimeout(padWaits); padWaits = setTimeout(padGoes, 4000);
        return;
      }
      clearTimeout(padWaits); padWaits = 0; padOwed = false;
      leaveField();
    }, true);
    document.addEventListener('pointerup', () => {
      if (!padWaits) return;
      clearTimeout(padWaits); padWaits = setTimeout(padGoes, 400);   // (its click comes after this, and may not come)
    }, true);
    document.addEventListener('click', () => { if (padWaits) { clearTimeout(padWaits); padWaits = setTimeout(padGoes, 0); } }, true);
    document.addEventListener('pointercancel', () => { if (padWaits) padGoes(); }, true);
    document.addEventListener('wheel', (ev) => {
      if (pad.hidden && document.activeElement !== field) return;
      if (ev.target instanceof Element && (ev.target.closest('#sig-pad') || ev.target === field)) return;
      clearTimeout(padWaits); padWaits = 0; padOwed = false;
      leaveField();
    }, { capture: true, passive: true });
    if (coarse) { try { coarse.addEventListener('change', () => { if (!touchy()) { showPad(false); setArmed(false); } syncKeys(); }); } catch { /* an older browser */ } }
    syncKeys();
  }

  field.addEventListener('input', () => {
    fresh = false;
    setArmed(false);
    typeInfinity();
    const pop = $('custom-pop');
    try {
      const r = parseSignature(field.value);
      if (r.orders) { typed = true; load(makeModel(r), { keepField: true }); syncCost(r); return; }
      field.dataset.on = '0';
      syncCost(null);
      pop.hidden = !r.error; pop.textContent = r.error || '';
    } catch (err) {
      field.dataset.on = '0';
      syncCost(null);
      if (pop) { pop.hidden = false; pop.textContent = err && err.message ? err.message : 'could not build this orbifold'; }
    }
  });
  field.addEventListener('focus', () => {
    if (passing) return;
    if (touchy()) {
      fresh = false;
      const n = field.value.length;
      try { field.setSelectionRange(n, n); } catch { /* a field that has no caret */ }
      setArmed(n > 0);
      return;
    }
    fresh = true; whole(); setTimeout(() => { if (fresh && document.activeElement === field) whole(); }, 0);
  });
  field.addEventListener('mouseup', (ev) => { if (!fresh) return; fresh = false; ev.preventDefault(); whole(); });
  // (his own press in a field already entered is his caret or his selection: the offer is over)
  if (!pad) field.addEventListener('pointerdown', () => { if (document.activeElement === field) offered = false; });
  field.addEventListener('beforeinput', (ev) => {
    if (!ev.cancelable || ev.isComposing) return;
    const t = ev.inputType || '';
    // (only a key he pressed: an edit that comes with no key, as a helper's fill or a script's, is not his Backspace;
    // a phone's own keyboard names its keys 'Unidentified')
    const key = deleting; deleting = '';
    const offer = (armed || isOffer()) && key !== '' && key !== 'Delete';
    // Backspace, or the pad's Delete through the system's keyboard, on text the page offered: one sign from its end.
    if (offer && t === 'deleteContentBackward') {
      ev.preventDefault();
      const r = padPress({ text: field.value, armed: true }, 'back', field.maxLength > 0 ? field.maxLength : undefined);
      offered = false; setArmed(false);
      if (!r.did) return;
      field.value = r.text;
      try { field.setSelectionRange(r.caret, r.caret); } catch { /* a field that has no caret */ }
      field.dispatchEvent(new Event('input', { bubbles: true }));
      return;
    }
    if (!armed) return;
    let text = null;
    if (/^insert(Text|ReplacementText|FromPaste|FromDrop|FromYank)$/.test(t)) text = ev.data !== null && ev.data !== undefined ? ev.data : (ev.dataTransfer ? ev.dataTransfer.getData('text/plain') : null);
    else if (/^delete/.test(t)) text = '';
    if (text === null) return;
    ev.preventDefault();
    const max = field.maxLength > 0 ? field.maxLength : 32;
    field.value = String(text).replace(/[\r\n]+/g, '').slice(0, max);
    try { field.setSelectionRange(field.value.length, field.value.length); } catch { /* a field that has no caret */ }
    field.dispatchEvent(new Event('input', { bubbles: true }));
  });
  field.addEventListener('keydown', (ev) => {
    fresh = false;
    deleting = /^(Backspace|Delete|Unidentified|Process)$/.test(ev.key) ? ev.key : '';
    if (ev.key !== 'Backspace' && ev.key !== 'Delete') offered = false;
    if (ev.key === 'Enter') { ev.preventDefault(); field.blur(); return; }
    if (!armed) return;
    if (/^(Arrow|Home|End)/.test(ev.key)) setArmed(false);
  });
  field.addEventListener('keyup', () => { deleting = ''; });
  field.addEventListener('blur', (ev) => {
    if (passing) return;
    if (pad && !pad.hidden && performance.now() - padDown < 600 && (!ev.relatedTarget || pad.contains(ev.relatedTarget))) { setTimeout(() => { if (!pad.hidden && document.activeElement !== field) refocus(); }, 0); return; }
    fresh = false;
    offered = false;
    if (pad) { if (padWaits) padOwed = true; else endPad(); }
    if (typed) { typed = false; surfaceForBad(); }
    const m = page.view.m;
    if (field.value.trim() || !m) return;
    field.value = sigText(m).replace(/\*/g, '∗'); field.dataset.on = '1';
    syncCost(sigOf(m));
    const pop = $('custom-pop'); pop.hidden = true; pop.textContent = '';
  });
  return { syncCost };
}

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
      if (syncFieldCostFn) syncFieldCostFn(r);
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

export function installPathPop({ $, still, playCtrl, fullAddress, framed, FULL, overlay = null, getBase = null, onWayChosen = null, onOpen = null }) {
  function shareLink() {
    const parts = fullAddress().split('&').filter((w) => w && w !== 'play=1' && w !== 'paused=1' && !w.startsWith('time='));
    parts.push('play=1');
    return (framed ? FULL : location.origin + location.pathname) + '#' + parts.join('&');
  }
  let pathOverlayOn = false;
  const clearOverlay = () => {
    if (!pathOverlayOn) return;
    pathOverlayOn = false;
    if (overlay && typeof overlay.hide === 'function') overlay.hide();
  };
  const pathPop = createPathPop({
    pop: $('path-pop'), key: $('go2'),
    getPath: () => playCtrl.getPath(),
    setPath: (p) => playCtrl.setPath(p),
    can: () => playCtrl.pathCan(),
    ticks: () => playCtrl.pathTicks(),
    lineTicks: () => (typeof playCtrl.pathLineTicks === 'function' ? playCtrl.pathLineTicks() : []),
    ways: () => (typeof playCtrl.pathWays === 'function' ? playCtrl.pathWays() : []),
    dialState: () => (typeof playCtrl.pathDial === 'function' ? playCtrl.pathDial() : null),
    ownDir: () => {
      if (typeof playCtrl.ownDir === 'function') return playCtrl.ownDir();
      const l = playCtrl.goLine();
      return l && l.t ? Math.round(((Math.atan2(l.t[1], l.t[0]) * 180) / Math.PI + 360) % 360) : null;
    },
    activeDir: () => (typeof playCtrl.activeDir === 'function' ? playCtrl.activeDir() : null),
    onWayHover: (wayId) => {
      if (wayId === null || wayId === undefined || wayId === '') { clearOverlay(); return; }
      const M = typeof playCtrl.wayMatrix === 'function' ? playCtrl.wayMatrix(wayId, typeof getBase === 'function' ? getBase() : null) : null;
      if (M && overlay && typeof overlay.show === 'function') {
        pathOverlayOn = true;
        overlay.show(M);
      } else {
        clearOverlay();
      }
    },
    onWayChosen: (dir) => { if (typeof onWayChosen === 'function') onWayChosen(dir); },
    // (what may not stand beside Play's card is put away as it opens: the view's card, which stands where it does)
    onOpen: () => { if (typeof onOpen === 'function') onOpen(); },
    onClose: clearOverlay,
  });
  const key = $('go2');
  if (key) {
    key.hidden = still;
    let holdTimer = 0, heldOpen = false, holding = false, holdPtr = null, clearHeldTimer = 0;
    const clearHeld = () => {
      heldOpen = false;
      if (key.dataset) delete key.dataset.pathHold;
    };
    const clearHeldSoon = () => {
      clearTimeout(clearHeldTimer);
      clearHeldTimer = setTimeout(() => { if (!holding) clearHeld(); }, 50);
    };
    const openPath = () => { clearTimeout(holdTimer); holdTimer = 0; if (pathPop.isOpen()) return; pathPop.open(); };
    key.addEventListener('pointerdown', (ev) => {
      clearTimeout(clearHeldTimer);
      clearHeld();
      if (ev.isPrimary === false || pathPop.isOpen()) return;
      if (ev.pointerType === 'mouse' && ev.button !== 0) return;
      holding = true;
      holdPtr = ev.pointerId;
      clearTimeout(holdTimer);
      holdTimer = setTimeout(() => { holdTimer = 0; heldOpen = true; if (key.dataset) key.dataset.pathHold = '1'; openPath(); }, PATH.hold);
    });
    const letGo = (ev) => {
      if (holdPtr !== null && ev && ev.pointerId !== undefined && ev.pointerId !== holdPtr) return;
      holding = false;
      holdPtr = null;
      clearTimeout(holdTimer); holdTimer = 0;
      if (heldOpen) clearHeldSoon();
    };
    key.addEventListener('pointerup', letGo);
    key.addEventListener('pointerleave', letGo);
    key.addEventListener('pointercancel', letGo);
    key.addEventListener('contextmenu', (ev) => {
      ev.preventDefault();
      if (ev.button === 0 || ev.pointerType === 'touch' || ev.pointerType === 'pen') {
        heldOpen = true;
        if (key.dataset) key.dataset.pathHold = '1';
        if (!holding) clearHeldSoon();
      }
      openPath();
    });
    key.addEventListener('click', (ev) => {
      clearTimeout(clearHeldTimer);
      if (heldOpen) { clearHeld(); ev.preventDefault(); return; }
      const wasPopOpen = pathPop.isOpen();
      const isPlaying = () => !!playCtrl.getPlay() || playCtrl.isOn();
      const wasPlaying = isPlaying();
      playCtrl.toggleByHand();
      const nowPlaying = isPlaying();
      if (wasPopOpen) pathPop.close(false);
      if (!wasPlaying && !nowPlaying) {
        let sig = '';
        try {
          const kv = String(fullAddress() || '').split('&').find((p) => p.startsWith('k='));
          sig = kv ? decodeURIComponent(kv.slice(2)) : '';
        } catch { sig = ''; }
        dispatchUiNoop('go2', sig, 'no-play-path');
      }
    });
  }
  return { pathPop, shareLink };
}

/**
 * Compute responsive print-menu height clamp and 2-column compact fallback so bottom entries (the Ripples, the Clocks)
 * are never silently clipped off-screen or behind invisible iPadOS scrollbars.
 */
export function computePrintMenuLayout({
  top = 0,
  bottom = 0,
  height = 0,
  scrollHeight = 0,
  clientHeight = 0,
  viewHeight = 0,
  hostFoot = 0,
  opensDown = false,
  canCompact = false,
} = {}) {
  const viewBottom = Math.max(120, viewHeight - Math.max(0, hostFoot) - 6);
  if (height > 0 && top < 4) {
    return { compact: false, maxHeight: Math.max(120, Math.floor(height + top - 4)) };
  }
  if (opensDown && height > 0) {
    const availDown = Math.max(120, Math.floor(viewBottom - top));
    const overflowsVp = bottom > viewBottom;
    const clippedByScroll = scrollHeight > clientHeight + 2;
    if (canCompact && (overflowsVp || clippedByScroll || scrollHeight > availDown)) {
      return { compact: true, maxHeight: null };
    }
    if (overflowsVp) {
      return { compact: false, maxHeight: availDown };
    }
  }
  return { compact: false, maxHeight: null };
}

/** Display label for a print or surface-coat entry in the Layers menu. */
const LINK_PRINT_LABELS = new Map([['drops', 'Commas'], ['waves', 'Ripples']]);
export function nameOfPrint(k) {
  if (!k) return '';
  return LINK_PRINT_LABELS.get(k) ?? (k === 'plane' || k === 'plain' ? 'Plain' : k === 'ripples' ? 'Still ripples' : k[0].toUpperCase() + k.slice(1));
}

export function createPrintMenuUI(deps) {
  const {
    $,
    PRINTS,
    entryOf,
    noPrintOn,
    defaultPrintOf,
    isWoven,
    figured,
    fluidy,
    enginePrint = (k) => k,
    quotientName = () => 'Quotient',
    marksDefault,
    marksOn,
    getFluid,
    getGovernor,
    getFidelity,
    getPageFidelity,
    getSkipLog,
    getPlayCtrl,
    closeViewsNote,
    hostFoot,
    sizeFigures,
    evalKagomeStatus,
    wovenKind,
    paneBuild,
    say,
    address,
    touch,
    request,
    onSetPrint,
    page,
  } = deps;

  const printPickBtn = $('print-pick'), printMenuEl = $('print-menu');
  const printViscEl = $('print-visc'), viscRangeEl = $('visc-range'), viscOutEl = $('visc-out');
  const printWellsEl = $('print-wells'), wellsRangeEl = $('wells-range'), wellsOutEl = $('wells-out'), wellsStopsEl = $('wells-stops');
  const printCutEl = $('print-cut'), cutRangeEl = $('cut-range'), cutOutEl = $('cut-out'), cutStopsEl = $('cut-stops');
  const jetStyleEl = $('jet-style'), jetToggle = $('jet-style-toggle'), jetPanel = $('jet-style-panel');
  const jetKick = $('jet-style-kick'), jetReset = $('jet-style-reset'), jetFresh = $('jet-fresh');
  const jetRanges = ['curl', 'speed', 'kick', 'trail'].map(key => ({
    key, range: $('jet-' + key), out: $('jet-' + key + '-out'),
  }));
  const printTcEl = $('print-tc');

  let jetsViscosity = JETS_VISCOSITY;
  const clampViscosity = (v) => (Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : JETS_VISCOSITY);
  function getViscosity() {
    const fluid = getFluid();
    return fluid && typeof fluid.getViscosity === 'function' ? clampViscosity(fluid.getViscosity()) : jetsViscosity;
  }
  function syncViscosityUI() {
    const v = getViscosity();
    jetsViscosity = v;
    if (viscRangeEl) viscRangeEl.value = String(v);
    if (viscOutEl) viscOutEl.textContent = v.toFixed(2);
  }
  function setViscosity(v, { syncAddr = true } = {}) {
    const n = Number(v);
    if (!Number.isFinite(n)) return getViscosity();
    const next = clampViscosity(n);
    jetsViscosity = next;
    const fluid = getFluid();
    if (fluid && typeof fluid.setViscosity === 'function') fluid.setViscosity(next);
    syncViscosityUI();
    if (syncAddr && page.view.m) touch();
    return next;
  }

  // Space the available configurations evenly. Only the thumb uses an index.
  // The count belongs to the current Jets domain, which can change while the menu is open.
  const showsJets = () => page.print.kind === 'jets' && page.print.surfacePrint !== 'plane' && page.view.m?.kind !== 'B';
  let wellsKey = '';
  function syncJetWellsUI() {
    if (!printWellsEl || !wellsRangeEl) return;
    const info = showsJets() ? getFluid()?.getJetWells?.() : null;
    const hidden = !info || info.counts.length < 2;
    if (hidden && printTuning === printWellsEl) setPrintTuning(false);
    if (printWellsEl.hidden !== hidden) {
      printWellsEl.hidden = hidden;
      if (printMenuOpen) placePrintMenu();
    }
    wellsRangeEl.disabled = hidden;
    if (hidden) return;
    const { counts, count, natural } = info;
    const key = counts.join(',');
    if (key !== wellsKey) {
      wellsKey = key;
      wellsRangeEl.max = String(counts.length - 1);
      wellsStopsEl.replaceChildren(...counts.map((n, i) => {
        const option = document.createElement('option');
        option.value = String(i);
        option.label = String(n);
        return option;
      }));
    }
    wellsRangeEl.value = String(counts.indexOf(count));
    wellsOutEl.textContent = String(count);
    wellsRangeEl.setAttribute('aria-valuetext', count + (count === 1 ? ' dye well' : ' dye wells') + (count === natural ? ' (default)' : ''));
  }

  /**
   * The Pants layer's slider, "Cut": which of the surface's ready-made cuts into pairs of pants the layer shows
   * (pants-cuts.js; his ask of Sat 19 Dec 2026, "extra control (similar to how jets have a control) to let me choose
   * between different pairs of pants"). Its stops are the cuts this surface has just now, the surface's own first. It
   * is there under the Pants where the surface has more than one, and nowhere else: a surface that is one pair of
   * pants, or whose every piece is one, has nothing to choose. The cut belongs to the print (print.cut), is said in
   * the address (`cut`), and changes nothing of the surface: the scissors' cuts, the figure and the sliders stay.
   */
  const showsPants = () => page.print.kind === 'pants' && page.print.surfacePrint !== 'plane' && hasPants(page.view.m);
  const CUT_SAID = { own: 'the surface\'s own', linked: 'neighbours linked', paired: 'neighbours paired', chain: 'one after another', chain2: 'one after another, from the second', cross: 'the first with the third', across: 'across the surface\'s own' };
  let cutKey = '';
  function syncPantsCutUI() {
    if (!printCutEl || !cutRangeEl) return;
    const names = showsPants() ? pantsCutNames(page.view.m) : null;
    const hidden = !names || names.length < 2;
    if (hidden && printTuning === printCutEl) setPrintTuning(false);
    if (printCutEl.hidden !== hidden) {
      printCutEl.hidden = hidden;
      if (printMenuOpen) placePrintMenu();
    }
    cutRangeEl.disabled = hidden;
    if (hidden) return;
    const key = names.join(',');
    if (key !== cutKey) {
      cutKey = key;
      cutRangeEl.max = String(names.length - 1);
      cutStopsEl.replaceChildren(...names.map((name, i) => {
        const option = document.createElement('option');
        option.value = String(i);
        option.label = String(i + 1);
        return option;
      }));
    }
    const at = Math.max(0, names.indexOf(page.print.cut));
    cutRangeEl.value = String(at);
    cutOutEl.textContent = (at + 1) + '/' + names.length;
    cutRangeEl.setAttribute('aria-valuetext', 'cut ' + (at + 1) + ' of ' + names.length + ': ' + (CUT_SAID[names[at]] || names[at]));
  }

  /** Show another of the surface's cuts (by its name; one it has not got leaves the cut as it is). Gives the cut shown. */
  function setPantsCut(name, { commit = true } = {}) {
    const print = page.print, m = page.view.m;
    if (!hasPants(m) || !pantsCutNames(m).includes(name) || name === print.cut) return print.cut;
    getSkipLog()?.recordEvent?.('pantsCut', { from: print.cut, to: name });
    print.cut = name;
    // (the layer's strands are made again for the new cut; the picture does not move, and nothing else is asked)
    page.pane.collarFor = '';
    syncPantsCutUI();
    if (commit) address(); else touch();
    page.pane.dirty2 = true; request();
    return print.cut;
  }

  function showJetPanel(open) {
    setPrintTuning(false);
    jetToggle.setAttribute('aria-expanded', String(open));
    jetPanel.hidden = !open;
  }
  function syncJetStyle() {
    if (!jetStyleEl) return;
    const style = showsJets() ? getFluid()?.getJetStyle?.() : null;
    if (jetStyleEl.hidden !== !style) {
      jetStyleEl.hidden = !style;
      if (!style) showJetPanel(false);
      if (printMenuOpen) placePrintMenu();
    }
    if (!style) return;
    for (const { key, range, out } of jetRanges) {
      const value = style[key];
      if (key === 'trail') {
        range.max = String(JET_TRAILS.length - 1);
        range.value = String(JET_TRAILS.indexOf(value));
        range.setAttribute('aria-valuetext', value ? value + ' seconds' : 'No fading');
        out.textContent = value ? value + 's' : '∞';
      } else {
        range.value = String(value);
        out.textContent = value + (key === 'kick' ? '×' : '');
        if (key === 'kick') range.setAttribute('aria-valuetext', value + ' times');
      }
    }
    jetFresh.checked = style.fresh;
    jetKick.setAttribute('aria-pressed', String(Object.keys(JET_KICK).every(k => style[k] === JET_KICK[k])));
  }
  function changeJetStyle(patch, commit) {
    if (jetStyleEl.hidden) return;
    const fluid = getFluid(), from = fluid.getJetStyle();
    const to = fluid.setJetStyle(patch); // onJetStyle synchronizes every control, including presets.
    if (!to || Object.keys(from).every(k => from[k] === to[k])) return;
    getSkipLog()?.recordEvent?.('jetStyle', { from, to });
    if (commit) address(); else touch();
  }

  // (Multiscale: the page has no box for it since Thu 10 Dec 2026, when "Time + Color" took its place in the list
  // ("replace multiscale checkbox (shoudl be fixed to off by default)"), and no address sets it. The Jets are at one
  // scale. The fluid can still be told otherwise through the page's API, for a comparison: fn.fluid.multiscale(true).)
  let jetsMultiscale = MULTISCALE_DEFAULT;
  function getMultiscale() {
    const fluid = getFluid();
    return fluid && typeof fluid.getMultiscale === 'function' ? fluid.getMultiscale() === true : jetsMultiscale;
  }
  function setMultiscale(on) {
    const next = on === undefined || on === null ? MULTISCALE_DEFAULT : !(on === false || on === 0 || on === '0');
    const was = getMultiscale();
    jetsMultiscale = next;
    const fluid = getFluid();
    if (fluid && typeof fluid.setMultiscale === 'function') fluid.setMultiscale(next);
    const skipLog = getSkipLog();
    if (was !== next && skipLog) skipLog.recordEvent('multiscale', { to: next ? 'on' : 'off' });
    return next;
  }
  /**
   * The key "Time + Color", in the bar before the ⓘ. His notes of Sat 12 Dec 2026, 21:31 ("instead it should show up, as
   * another button ... and use a single icon"), Sun 13 Dec, 08:20 and 12:54, and Mon 14 Dec, 14:24 ("layers, views,
   * colors, and then information"; "the green dot is unnecessary. It attracts too much attention"). Hidden under a print
   * that takes no assignment (keeping its slot in the Pattern bar via page.css so adjacent keys do not shift), and what
   * is on is in its name: "Time + Color: 2 colors · period ÷ 3". (The Scrolls, which stand still, have the colours alone.)
   */
  function syncTimeColorKey() {
    if (!printTcEl) return;
    const kind = page.print.kind, m = page.view.m, still = kind === 'scrolls', on = tcSummary(undefined, !still);
    printTcEl.hidden = (!!m && m.kind === 'B') || !takesTc(kind);
    const why = !printTcEl.hidden && typeof deps.getTcKeyOff === 'function' ? (deps.getTcKeyOff(still) || '') : '';
    const isOpen = typeof deps.isTimeColorOpen === 'function' && !!deps.isTimeColorOpen();
    const off = !!why && !isOpen;
    printTcEl.dataset.none = why ? '1' : '0';
    if (why) printTcEl.dataset.why = why; else delete printTcEl.dataset.why;
    const dis = String(off);
    if (printTcEl.getAttribute('aria-disabled') !== dis) printTcEl.setAttribute('aria-disabled', dis);
    const problem = !printTcEl.hidden ? deps.currentLoopProblem?.() || '' : '';
    const warning = printTcEl.ownerDocument?.getElementById('tc-warning');
    if (warning && warning.textContent !== problem) {
      warning.textContent = problem;
      warning.hidden = !problem;
    }
    const name = (still ? 'Color' : 'Time + Color') + (on ? ': ' + on : why ? ': ' + why : '') + (problem ? '. ' + problem : '');
    if (printTcEl.getAttribute('aria-label') !== name) { printTcEl.setAttribute('aria-label', name); printTcEl.title = name; }
  }

  let printMenuOpen = false;
  let printTuning = null;
  // (on a phone the list is a drawer of the page, under the bar, as the views' list is)
  const printDrawer = printMenuEl ? createDrawer(printMenuEl) : null;
  const printOverPicture = () => {
    const slot = $('slot-main');
    if (!slot || !printMenuEl) return false;
    const a = printMenuEl.getBoundingClientRect(), b = slot.getBoundingClientRect();
    return a.width > 0 && b.width > 0 && a.right > b.left + 1 && a.left < b.right - 1 && a.bottom > b.top + 1 && a.top < b.bottom - 1;
  };
  function setPrintTuning(on, row = printViscEl) {
    const next = on && printMenuOpen && row && !row.hidden ? row : null;
    if (next === printTuning) return;
    if (next && (printMenuEl.scrollHeight > printMenuEl.clientHeight + 1 || !printOverPicture())) return;
    printTuning?.classList.remove('tuned');
    printTuning = next;
    printTuning?.classList.add('tuned');
    if (printMenuEl) printMenuEl.classList.toggle('tuning', !!next);
  }
  function printOpts() {
    return printMenuEl ? [...printMenuEl.querySelectorAll('.print-opt')] : [];
  }
  // A saved link still identifies its current print. Leave no extra choice
  // behind once the visitor switches away (13 Dec 10:08, 15 Dec 14:29).
  const linkLabels = LINK_PRINT_LABELS;
  function listed(kind) {
    if (!PRINTS.includes(kind)) return;
    addOption(entryOf(kind));
  }
  function addOption(entry) {
    if (printMenuEl && !printOpts().some((b) => b.dataset.print === entry)) {
      const b = document.createElement('button');
      b.className = 'print-opt'; b.type = 'button'; b.setAttribute('role', 'menuitemradio');
      b.dataset.print = entry; b.setAttribute('aria-checked', 'false');
      const chk = document.createElement('span'); chk.className = 'print-chk'; chk.setAttribute('aria-hidden', 'true');
      const nm = document.createElement('span'); nm.className = 'print-name'; nm.textContent = nameOfPrint(entry);
      b.append(chk, nm);
      if (printViscEl && printViscEl.parentElement === printMenuEl) printMenuEl.insertBefore(b, printViscEl);
      else printMenuEl.appendChild(b);
    }
  }
  function syncPrintUI() {
    const m = page.view.m;
    const print = page.print;
    const isBad = !!m && m.kind === 'B';
    if (printPickBtn) {
      printPickBtn.disabled = isBad;
      printPickBtn.title = isBad ? 'Bad orbifold: no pattern print' : 'The pattern drawn: choose another';
    }
    if (isBad) closePrintMenu(false);
    const layer = print.surfacePrint;
    if (layer) addOption('plane');
    const selected = layer === 'plane' ? 'plane' : entryOf(print.kind);
    for (const b of printOpts()) {
      const kind = b.dataset.print;
      if ((kind === 'plane' && !layer) || (kind !== selected && linkLabels.has(kind))) {
        b.remove();
        continue;
      }
      b.setAttribute('aria-checked', String(kind === selected));
      b.hidden = noPrintOn(m, kind);
      // (the Quotient's line is named for what the layer is on this surface: "Fan" where its pieces are copies of
      // one another under no group. His pick of Sun 20 Dec 2026: "The fan stays for the rest, under its own name".)
      if (kind === 'quotient') { const nm = b.querySelector('.print-name'), want = (m && quotientName(m)) || 'Quotient'; if (nm && nm.textContent !== want) nm.textContent = want; }
    }
    if (printMenuEl) {
      for (const pair of printMenuEl.querySelectorAll('.print-pair')) {
        pair.hidden = [...pair.querySelectorAll('.print-opt')].every((b) => b.hidden);
      }
    }
    if (printViscEl) {
      printViscEl.hidden = isBad || selected !== 'jets';
      syncViscosityUI();
    }
    syncJetWellsUI();
    syncPantsCutUI();
    syncJetStyle();
    syncTimeColorKey();
  }
  function placePrintMenu() {
    if (!printMenuOpen || !printMenuEl) return;
    if (typeof hostFoot === 'function') hostFoot();
    printMenuEl.style.maxHeight = '';
    delete printMenuEl.dataset.compact;
    if (printDrawer.inPage()) return;                        // (a drawer has the height of its rows)
    const cs = typeof getComputedStyle === 'function' ? getComputedStyle(printMenuEl) : null;
    const hostFootPx = typeof getComputedStyle === 'function' && typeof document !== 'undefined'
      ? (parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--host-foot')) || 0)
      : 0;
    const box = printMenuEl.getBoundingClientRect();
    const pickBox = printPickBtn ? printPickBtn.getBoundingClientRect() : null;
    const opensDown = (pickBox && pickBox.height > 0)
      ? (box.top >= pickBox.top - 4)
      : (!!cs && cs.bottom === 'auto' && cs.top !== 'auto');
    const layout = computePrintMenuLayout({
      top: box.top,
      bottom: box.bottom,
      height: box.height,
      scrollHeight: printMenuEl.scrollHeight,
      clientHeight: printMenuEl.clientHeight,
      viewHeight: typeof window !== 'undefined' ? window.innerHeight : 0,
      hostFoot: hostFootPx,
      opensDown,
      canCompact: opensDown && ((printMenuEl.parentElement && printMenuEl.parentElement.clientWidth) || 0) >= 260,
    });
    if (layout.compact) {
      printMenuEl.dataset.compact = '1';
      const box2 = printMenuEl.getBoundingClientRect();
      const layout2 = computePrintMenuLayout({
        top: box2.top,
        bottom: box2.bottom,
        height: box2.height,
        scrollHeight: printMenuEl.scrollHeight,
        clientHeight: printMenuEl.clientHeight,
        viewHeight: typeof window !== 'undefined' ? window.innerHeight : 0,
        hostFoot: hostFootPx,
        opensDown,
        canCompact: false,
      });
      if (layout2.maxHeight !== null) printMenuEl.style.maxHeight = `${layout2.maxHeight}px`;
    } else if (layout.maxHeight !== null) {
      printMenuEl.style.maxHeight = `${layout.maxHeight}px`;
    }
  }
  function openPrintMenu(focusItem = false) {
    if (!printMenuEl || !printPickBtn) return;
    closeViewsNote(false);
    listed(page.print.kind);
    syncPrintUI();
    printMenuOpen = true;
    const begun = printDrawer.onWay();
    printMenuEl.hidden = false;
    // Clamp an upward-opening list at the top edge and a downward-opening one at the bottom edge (2 columns when tight,
    // so the entries at the foot are never clipped).
    printDrawer.plain(); printMenuEl.style.marginBottom = '';
    placePrintMenu();
    if (printDrawer.inPage()) printDrawer.open(begun);
    printPickBtn.setAttribute('aria-expanded', 'true');
    const skipLog = getSkipLog();
    if (skipLog) skipLog.recordEvent('print-menu', { to: 'open' });
    if (focusItem) {
      const opts = printOpts();
      const cur = opts.find((b) => b.getAttribute('aria-checked') === 'true') || opts[0];
      if (cur) { try { cur.focus({ preventScroll: true }); } catch { /* older browser */ } }
    }
  }
  function closePrintMenu(restoreFocus = false) {
    if (!printMenuOpen) return;
    setPrintTuning(false);
    printMenuOpen = false;
    if (printMenuEl && printDrawer.inPage()) printDrawer.shut();
    else if (printMenuEl) { printMenuEl.hidden = true; printMenuEl.style.maxHeight = ''; delete printMenuEl.dataset.compact; }
    if (printPickBtn) printPickBtn.setAttribute('aria-expanded', 'false');
    const skipLog = getSkipLog();
    if (skipLog) skipLog.recordEvent('print-menu', { to: 'close' });
    if (restoreFocus && printPickBtn) { try { printPickBtn.focus({ preventScroll: true }); } catch { /* older browser */ } }
  }
  function applyPrint(kind, exact = false, { explicit = true, quiet = false } = {}) {
    if (!PRINTS.includes(kind)) return false;
    const m = page.view.m;
    const print = page.print;
    const fluid = getFluid();
    const governor = getGovernor();
    const fidelity = getFidelity();
    const pageFidelity = getPageFidelity();
    fidelity.suppress(450);
    if (explicit) page.choice.printWant = entryOf(kind);
    pageFidelity.endStreak();
    if (typeof governor.resetForSwitch === 'function') governor.resetForSwitch();
    governor.resetWindow();
    governor.suppressMotionAdaptation(1500);
    const wasFluid = fluidy(), jetsWere = !marksDefault();
    if (noPrintOn(m, kind)) kind = defaultPrintOf(m);
    else if (isWoven(kind) && !exact) kind = wovenKind();
    print.kind = kind;
    if (figured(kind)) sizeFigures(true);
    if (kind === 'kagome') evalKagomeStatus(true);
    listed(kind);
    syncPrintUI();
    page.pane.collarFor = '';
    const isNowFluid = fluid.applyOnPrintChange(enginePrint(kind), wasFluid);
    getPlayCtrl().syncAnimPause?.();
    if (!jetsWere && !marksDefault() && marksOn()) { page.choice.marksHis = false; page.pane.scStale = true; }
    getPlayCtrl().refreshSpeed();
    say();
    if (!isNowFluid) paneBuild(false, true);
    if (!quiet) address();
    page.pane.dirty2 = true; request();
    return true;
  }

  const dispatchPrint = (k) => (onSetPrint ? onSetPrint(k) : applyPrint(k));
  if (printTcEl) printTcEl.addEventListener('click', () => {
    closePrintMenu(false); closeViewsNote(false);
    const isOpen = typeof deps.isTimeColorOpen === 'function' && !!deps.isTimeColorOpen();
    if (!isOpen && printTcEl.dataset.none === '1') {
      showKeyNote(printTcEl, printTcEl.dataset.why || 'No offsets here');
      const m = page.view.m;
      dispatchUiNoop('print-tc', m ? sigText(m) : '', 'none');
      return;
    }
    if (deps.toggleTimeColor) deps.toggleTimeColor();
  });
  if (printPickBtn && printMenuEl) {
    printPickBtn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      if (printMenuOpen) closePrintMenu(false); else openPrintMenu(true);
    });
    printPickBtn.addEventListener('keydown', (ev) => {
      if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
        ev.preventDefault();
        if (!printMenuOpen) openPrintMenu(true);
      }
    });
    printMenuEl.addEventListener('click', (ev) => {
      const b = ev.target instanceof Element ? ev.target.closest('.print-opt') : null;
      if (!b) return;
      const k = b.dataset.print;
      closePrintMenu(true);
      if (k) dispatchPrint(k);
    });
    const viscStop = () => !!viscRangeEl && !!printViscEl && !printViscEl.hidden;
    const toStop = (el) => { setPrintTuning(false); el.focus(); };
    printMenuEl.addEventListener('keydown', (ev) => {
      const opts = printOpts().filter((o) => !o.hidden), stops = [...opts, ...(viscStop() ? [viscRangeEl] : [])];
      if (wellsRangeEl && !wellsRangeEl.disabled) stops.push(wellsRangeEl);
      if (cutRangeEl && !cutRangeEl.disabled) stops.push(cutRangeEl);
      if (jetStyleEl && !jetStyleEl.hidden) {
        stops.push(jetToggle);
        if (!jetPanel.hidden) stops.push(jetKick, jetReset, ...jetRanges.map(o => o.range), jetFresh);
      }
      const i = stops.indexOf(document.activeElement);
      if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); closePrintMenu(true); }
      else if (ev.key === 'Tab') {
        const next = ev.shiftKey ? i - 1 : Math.max(opts.length, i + 1);
        if (next >= opts.length && next < stops.length) { ev.preventDefault(); toStop(stops[next]); }
        else closePrintMenu(false);
      }
      else if (ev.key === 'ArrowDown' && stops.length) { ev.preventDefault(); toStop(stops[(i + 1 + stops.length) % stops.length]); }
      else if (ev.key === 'ArrowUp' && stops.length) { ev.preventDefault(); toStop(stops[(i - 1 + stops.length) % stops.length]); }
      else if (ev.target.type === 'range') return;
      else if ((ev.key === 'ArrowRight' || ev.key === 'ArrowLeft') && document.activeElement instanceof Element && document.activeElement.closest('.print-pair')) {
        const pair = [...document.activeElement.closest('.print-pair').querySelectorAll('.print-opt')].filter((o) => !o.hidden);
        const j = pair.indexOf(document.activeElement);
        if (j >= 0 && pair.length > 1) { ev.preventDefault(); toStop(pair[(j + (ev.key === 'ArrowRight' ? 1 : -1) + pair.length) % pair.length]); }
      }
      else if (ev.key === 'Home' && opts.length) { ev.preventDefault(); toStop(opts[0]); }
      else if (ev.key === 'End' && opts.length) { ev.preventDefault(); toStop(opts[opts.length - 1]); }
    });
    if (viscRangeEl) {
      const onVisc = (commit) => {
        const prevV = getViscosity();
        if (!commit) setPrintTuning(true);
        const nextV = setViscosity(Number(viscRangeEl.value), { syncAddr: !commit });
        const skipLog = getSkipLog();
        if (skipLog) skipLog.recordViscosity(prevV, nextV);
        if (commit) address();
      };
      viscRangeEl.addEventListener('pointerdown', () => setPrintTuning(true));
      wheelSlide(viscRangeEl, { over: printViscEl || viscRangeEl, onStart: () => setPrintTuning(true) });
      viscRangeEl.addEventListener('input', () => onVisc(false));
      viscRangeEl.addEventListener('change', () => onVisc(true));
    }
    if (wellsRangeEl) {
      const tuneWells = () => setPrintTuning(true, printWellsEl);
      wellsRangeEl.addEventListener('pointerdown', tuneWells);
      wheelSlide(wellsRangeEl, { over: printWellsEl, onStart: tuneWells });
      wellsRangeEl.addEventListener('input', () => {
        const fluid = getFluid(), info = fluid?.getJetWells?.();
        const count = info?.counts[Number(wellsRangeEl.value)];
        if (wellsRangeEl.disabled || count === undefined || count === info.count) return;
        tuneWells();
        const result = fluid.setJetWells(count);
        if (result && result.count !== info.count) getSkipLog()?.recordEvent?.('wells', { from: info.count, to: result.count });
        syncJetWellsUI();
        touch();
      });
      wellsRangeEl.addEventListener('change', () => address());
    }
    if (cutRangeEl) {
      const tuneCut = () => setPrintTuning(true, printCutEl);
      cutRangeEl.addEventListener('pointerdown', tuneCut);
      wheelSlide(cutRangeEl, { over: printCutEl, onStart: tuneCut });
      cutRangeEl.addEventListener('input', () => {
        const name = cutRangeEl.disabled ? undefined : pantsCutNames(page.view.m)[Number(cutRangeEl.value)];
        if (name === undefined || name === page.print.cut) return;
        tuneCut();
        setPantsCut(name, { commit: false });
      });
      cutRangeEl.addEventListener('change', () => address());
    }
    if (jetStyleEl) {
      jetToggle.addEventListener('click', () => {
        const open = jetPanel.hidden;
        const before = printDrawer.inPage() ? printMenuEl.getBoundingClientRect().height : 0;
        showJetPanel(open);
        placePrintMenu();
        if (open && before) printDrawer.open(before);
        else if (open) printMenuEl.scrollTop = jetStyleEl.offsetTop;
      });
      jetKick.addEventListener('click', () => changeJetStyle('kick', true));
      jetReset.addEventListener('click', () => changeJetStyle('reset', true));
      jetFresh.addEventListener('change', () => changeJetStyle({ fresh: jetFresh.checked }, true));
      // Keep the related controls together while tuning over the picture.
      const tuneStyle = () => setPrintTuning(true, jetStyleEl);
      for (const { key, range } of jetRanges) {
        wheelSlide(range, { over: range.parentElement, onStart: tuneStyle });
        range.addEventListener('pointerdown', tuneStyle);
        range.addEventListener('input', () => {
          tuneStyle();
          const value = Number(range.value);
          changeJetStyle({ [key]: key === 'trail' ? JET_TRAILS[value] : value }, false);
        });
        range.addEventListener('change', () => address());
      }
    }
  }
  // (a press anywhere else puts the list away. Where the list floats it goes as the press comes down. Where it is a
  //  drawer of the page it goes after a tap, as the views' does (page-views.js), and a drag leaves it: the page moves
  //  as the drawer shuts, by 100 px in Spacesheep's frame on the phone, and a key pressed there must still be under the
  //  finger: the Surface's tab, the views and the (i) lost their press.)
  dismissOutside((ev) => {
    if (!printMenuOpen || !(ev.target instanceof Element) || ev.target.closest('#print-menu') || ev.target.closest('#print-pick')) return null;
    if (printDrawer.inPage()) return { key: onKey(ev.target) };
    closePrintMenu(false);
    return null;
  }, (ev, t) => { if (t.key) afterTap(() => closePrintMenu(false)); else closePrintMenu(false); });
  if (typeof window !== 'undefined') window.addEventListener('resize', placePrintMenu, { passive: true });

  return {
    getViscosity,
    setViscosity,
    getMultiscale,
    setMultiscale,
    syncJetWellsUI,
    syncPantsCutUI,
    setPantsCut,
    syncJetStyle,
    syncTimeColorKey,
    listed,
    syncPrintUI,
    openPrintMenu,
    closePrintMenu,
    applyPrint,
    isPrintMenuOpen: () => printMenuOpen,
    isPrintTuning: () => !!printTuning,
    getListed: () => (printMenuEl ? printOpts().map((b) => b.dataset.print) : []),
  };
}

/**
 * A key, or a line of a list, that answers a hold (PATH.hold), the right button or the menu key with `open(el, ev)`,
 * and a plain press as it did before. One press, one answer: the click that ends a hold that was answered is taken
 * away before the key's own listeners hear it. `find(target)`: the element of `root` the press is on (root itself,
 * or one of its lines), or null; `can(el)`: whether a hold on it opens anything now.
 * (Play's key and Reload's have this each in their own words, above and below: a third hand of it is written once.)
 */
export function holdOpens(root, { find = () => root, can = () => true, open, hold = PATH.hold }) {
  if (!root) return () => {};
  let timer = 0, at = null, ptr = null, answered = null, x0 = 0, y0 = 0;
  const stop = () => { clearTimeout(timer); timer = 0; };
  const down = (ev) => {
    stop(); answered = null;
    if (ev.isPrimary === false) return;
    if (ev.pointerType === 'mouse' && ev.button !== 0) return;
    const el = find(ev.target);
    if (!el || !can(el)) return;
    at = el; ptr = ev.pointerId; x0 = ev.clientX; y0 = ev.clientY;
    timer = setTimeout(() => { timer = 0; if (!at || !can(at)) return; answered = at; open(at, ev); }, hold);
  };
  // (a press that slides off its key, or is taken by a scroll, is no hold)
  const move = (ev) => { if (timer && ev.pointerId === ptr && Math.hypot(ev.clientX - x0, ev.clientY - y0) > 10) stop(); };
  const up = (ev) => { if (ptr !== null && ev.pointerId !== ptr) return; stop(); at = null; ptr = null; if (answered) setTimeout(() => { answered = null; }, 400); };
  const menu = (ev) => {
    const el = find(ev.target);
    if (!el || !can(el)) return;
    ev.preventDefault();
    stop();
    // (a touch screen's own long press comes as this event too: the hold's timer may have answered already. The
    //  finger is still down then, and its leaving must not count as a press; the keyboard's menu key has no pointer
    //  down and no click to come, so nothing of it is kept to swallow a later press of Enter.)
    const was = answered;
    if (ptr !== null && (ev.button === 0 || ev.pointerType === 'touch' || ev.pointerType === 'pen')) answered = el;
    if (!was) open(el, ev);
  };
  const click = (ev) => {
    if (!answered) return;
    answered = null;
    ev.preventDefault(); ev.stopImmediatePropagation();
  };
  root.addEventListener('pointerdown', down);
  root.addEventListener('pointermove', move);
  root.addEventListener('pointerup', up);
  root.addEventListener('pointerleave', up);
  root.addEventListener('pointercancel', up);
  root.addEventListener('contextmenu', menu);
  root.addEventListener('click', click, true);
  return () => {
    stop();
    root.removeEventListener('pointerdown', down); root.removeEventListener('pointermove', move);
    root.removeEventListener('pointerup', up); root.removeEventListener('pointerleave', up); root.removeEventListener('pointercancel', up);
    root.removeEventListener('contextmenu', menu); root.removeEventListener('click', click, true);
  };
}

/**
 * The card of the view (view-pop.js): the views' key held, pressed with the right button or the menu key; or a line of
 * the views' list held, which first puts that view in front. A press on the key is the list, as it was.
 */
export function installViewPop({ $, views, setView, zoom, zoomBy, param = null, setParam = null, canTurn, turnBy, places, kept, goPlace, goHome, lightPlace = null, shown = null, closeOthers = null, onChange = null }) {
  const key = $('views-key'), rows = $('views-rows');
  const viewPop = createViewPop({
    pop: $('view-pop'), key,
    views, setView, zoom, zoomBy, param, setParam, canTurn, turnBy, places, kept, goPlace, goHome,
    onPlaceHover: (pt) => { if (typeof lightPlace === 'function') lightPlace(pt); },
    onWhy: (el, text) => showKeyNote(el, text),
    shown,
    onOpen: () => { if (typeof closeOthers === 'function') closeOthers(); if (typeof onChange === 'function') onChange(true); },
    onClose: () => { if (typeof onChange === 'function') onChange(false); },
  });
  const can = () => !!views().family && !(key && key.disabled) && (typeof shown !== 'function' || shown());
  // (held again with the card up, the key puts it away: no hold of it does nothing, and no browser's menu comes over it)
  holdOpens(key, { can, open: () => { if (viewPop.isOpen()) viewPop.close(true); else viewPop.open(); } });
  holdOpens(rows, {
    find: (t) => (t instanceof Element ? t.closest('.views-row') : null),
    can: (el) => can() && !!el.dataset.view,
    open: (el) => { if (el.dataset.view !== views().now) setView(el.dataset.view); viewPop.open(); },
  });
  return { viewPop };
}

/**
 * Reload (#reset2). A press is the way home (`wayHome`, page.js): the picture goes home, or, with a generator chosen
 * in Play's list, that generator comes to the middle (his note of Wed 16 Dec 2026, 13:03), and Play goes on through
 * either (his note of Thu 17 Dec 2026, 13:51). A long press or a right click opens the list of the surface's named
 * places (centre-pop.js), and the one under a mouse or a Pencil has its generator lit over the picture (`lightPlace`).
 */
export function installCentrePop({ $, page, figureAlone, resetFigure, centre, centreOn, wayHome = null, lightPlace = null, kept = null, closeOthers }) {
  const key = $('reset2');
  const canList = () => {
    const m = page.view.m;
    return !figureAlone() && !!m && m.kind !== 'B';
  };
  /** The surface has a place to list. One with none (the sphere 1, the strip ∞∞) has no list: a long press there is a press. */
  const hasPlaces = () => canList() && specialPointsOf(page.view.m).length > 0;
  const home = () => { if (typeof wayHome === 'function') wayHome(); else centre(); };
  const centrePop = createCentrePop({
    pop: $('centre-pop'),
    key,
    points: () => specialPointsOf(page.view.m),
    canOpen: canList,
    kept: () => (typeof kept === 'function' ? kept() : null),
    onSelect: (pt) => {
      if (typeof centreOn === 'function') centreOn(pt);
      else centre();
    },
    onHover: (pt) => { if (typeof lightPlace === 'function') lightPlace(pt); },
    onOpen: closeOthers,
  });
  if (key) {
    let holdTimer = 0, heldOpen = false, holding = false, holdPtr = null, clearHeldTimer = 0;
    const clearHeld = () => {
      heldOpen = false;
      if (key.dataset) delete key.dataset.centreHold;
    };
    const clearHeldSoon = () => {
      clearTimeout(clearHeldTimer);
      clearHeldTimer = setTimeout(() => { if (!holding) clearHeld(); }, 50);
    };
    const openMenu = () => {
      clearTimeout(holdTimer);
      holdTimer = 0;
      if (centrePop.isOpen() || figureAlone()) return;
      centrePop.open();
    };
    key.addEventListener('pointerdown', (ev) => {
      clearTimeout(clearHeldTimer);
      clearHeld();
      if (ev.isPrimary === false || centrePop.isOpen() || figureAlone()) return;
      if (ev.pointerType === 'mouse' && ev.button !== 0) return;
      holding = true;
      holdPtr = ev.pointerId;
      clearTimeout(holdTimer);
      holdTimer = setTimeout(() => {
        holdTimer = 0;
        if (figureAlone()) return;
        const m = page.view.m;
        if (!m || m.kind === 'B') return;
        heldOpen = true;
        if (key.dataset) key.dataset.centreHold = '1';
        // (no place to list: the long press does what the press does, there and then, and is not a dead one)
        if (hasPlaces()) openMenu(); else home();
      }, PATH.hold);
    });
    const letGo = (ev) => {
      if (holdPtr !== null && ev && ev.pointerId !== undefined && ev.pointerId !== holdPtr) return;
      holding = false;
      holdPtr = null;
      clearTimeout(holdTimer);
      holdTimer = 0;
      if (heldOpen) clearHeldSoon();
    };
    key.addEventListener('pointerup', letGo);
    key.addEventListener('pointerleave', letGo);
    key.addEventListener('pointercancel', letGo);
    key.addEventListener('contextmenu', (ev) => {
      if (figureAlone()) return;
      const m = page.view.m;
      if (!m || m.kind === 'B') return;
      ev.preventDefault();
      const byHold = ev.button === 0 || ev.pointerType === 'touch' || ev.pointerType === 'pen';
      // (the hold's own timer may have answered already: one press, one answer)
      const answered = heldOpen;
      if (byHold) {
        heldOpen = true;
        if (key.dataset) key.dataset.centreHold = '1';
        if (!holding) clearHeldSoon();
      }
      if (hasPlaces()) openMenu(); else if (!answered) home();
    });
    key.addEventListener('click', (ev) => {
      clearTimeout(clearHeldTimer);
      if (heldOpen || key.dataset?.centreHold === '1') { clearHeld(); ev.preventDefault(); return; }
      if (centrePop.isOpen()) centrePop.close(false);
      if (figureAlone()) resetFigure();
      else home();
    });
  }
  return { centrePop };
}

export function installPenHover({ $, rootEl, stage2, p2El }) {
  const splitTop = (sel) => {
    const out = [];
    let depth = 0, from = 0;
    for (let i = 0; i < sel.length; i++) {
      const ch = sel[i];
      if (ch === '(' || ch === '[') depth++;
      else if (ch === ')' || ch === ']') depth--;
      else if (ch === ',' && !depth) { out.push(sel.slice(from, i)); from = i + 1; }
    }
    out.push(sel.slice(from));
    return out.map((x) => x.trim()).filter(Boolean);
  };
  let widened = false, penOn = false, ring = null, ringShown = false;
  let lastX = NaN, lastY = NaN, lastAct = null, lastTarget = null;
  const scaleOf = (act) => (act === 'tap' ? 26 / 14 : act === 'draw' ? 10 / 14 : 1);
  const widen = () => {
    if (widened) return 0;
    widened = true;
    let n = 0;
    try {
      for (const sheet of document.styleSheets) {
        let rules = null;
        try { rules = sheet.cssRules; } catch { rules = null; }
        if (!rules) continue;
        for (let i = rules.length - 1; i >= 0; i--) {
          const r = rules[i];
          if (!r || !r.media || !r.cssRules || String(r.conditionText || r.media.mediaText || '').replace(/\s+/g, '') !== '(hover:hover)') continue;
          let at = i + 1;
          for (const inner of r.cssRules) {
            if (!inner.selectorText || !inner.style) continue;
            const sel = splitTop(inner.selectorText).map((x) => `html.pen-hover ${x}`).join(', ');
            try { sheet.insertRule(`${sel} { ${inner.style.cssText} }`, at); at++; n++; } catch { /* ignore */ }
          }
        }
      }
    } catch { /* ignore */ }
    return n;
  };
  const setPen = (on) => { if (on === penOn) return; penOn = on; if (on) widen(); rootEl.classList.toggle('pen-hover', on); };
  const hideRing = () => {
    if (ring && ringShown) {
      ring.hidden = true;
      ringShown = false;
      lastTarget = null;
    }
  };
  const c3El = $('c3');
  const pictures = new Set([$('c2'), p2El, c3El].filter(Boolean));
  const actOf = (t) => {
    if (!t) return '';
    if (t.style.cursor === 'pointer') return 'tap';
    // (the Fluid, the Jets and the Clocks with their pencil on; Draw with any tool but the hand, draw-ui.js)
    const draws = t !== c3El && stage2 && (((stage2.dataset.print === 'fluid' || stage2.dataset.print === 'jets' || stage2.dataset.print === 'clocks') && stage2.dataset.fluidMode === 'draw')
      || (stage2.dataset.print === 'draw' && !!stage2.dataset.drawTool && stage2.dataset.drawTool !== 'hand'));
    return draws ? 'draw' : '';
  };
  const applyTransform = (x, y, act) => {
    if (act !== lastAct) {
      lastAct = act;
      ring.dataset.act = act;
    } else if (x === lastX && y === lastY) {
      return;
    }
    lastX = x;
    lastY = y;
    const s = scaleOf(act);
    ring.style.transform = s === 1
      ? `translate3d(${x}px, ${y}px, 0)`
      : `translate3d(${x}px, ${y}px, 0) scale(${s})`;
  };
  const onMove = (ev) => {
    if (ev.pointerType !== 'pen') return;
    if (ev.buttons) { hideRing(); return; }
    setPen(true);
    const t = ev.target;
    if (!pictures.has(t)) { hideRing(); return; }
    if (!ring) { ring = document.createElement('div'); ring.className = 'pen-ring'; ring.setAttribute('aria-hidden', 'true'); ring.hidden = true; document.body.appendChild(ring); }
    const cs = typeof ev.getCoalescedEvents === 'function' ? ev.getCoalescedEvents() : null;
    const pt = cs && cs.length > 0 ? cs[cs.length - 1] : ev;
    lastTarget = t;
    applyTransform(pt.clientX, pt.clientY, actOf(t));
    if (!ringShown) { ring.hidden = false; ringShown = true; }
  };
  // Listen in capture phase on both pointerrawupdate and pointermove so .pen-ring moves
  // immediately before any bubble-phase hit-testing runs.
  document.addEventListener('pointerrawupdate', onMove, { passive: true, capture: true });
  document.addEventListener('pointermove', onMove, { passive: true, capture: true });
  document.addEventListener('pointerdown', (ev) => { hideRing(); if (ev.pointerType === 'touch') setPen(false); }, { passive: true, capture: true });
  document.addEventListener('pointerout', (ev) => { if (ev.pointerType === 'pen' && !ev.relatedTarget) hideRing(); }, { passive: true });
  window.addEventListener('blur', hideRing);
  const syncHoverTarget = (t) => {
    if (!ring || !ringShown || t !== lastTarget || !Number.isFinite(lastX)) return;
    applyTransform(lastX, lastY, actOf(t));
  };
  const api = () => ({ on: penOn, widened, ring: ringShown, act: ring ? ring.dataset.act || '' : '' });
  api.syncTarget = syncHoverTarget;
  return api;
}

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
