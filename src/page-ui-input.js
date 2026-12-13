// page-ui-input.js — UI overlays, Apple Pencil tap/hover normalizers, signature keypad, catalog/book, print menu, and input listeners.

import { loop, later } from './loop.js';
import { makeModel, parseSignature, sigOf, sigText } from './model.js';
import { PATH } from './play-path.js';
import { createPathPop } from './path-pop.js';
import { afterTap, createDrawer, keysInSight, noteSpot, onKey, roomOf } from './float-place.js';
import { PAD_ROWS, padKey, padPress } from './sig-pad.js';
import { chartOf } from './chart.js';
import { sphereChartOf } from './sphere-chart.js';
import { euclidSubtype } from './euclid-chart.js';
import { ORIGIN } from './hyp.js';
import { MULTISCALE_DEFAULT } from './fluid-quality.js';
import { tcSummary } from './tc-ui.js';
import { toyOf } from './toy.js';
import { createFamous, sigTextOf, SWIPE } from './famous.js';
import { runBookSlide } from './slide.js';
import { parseToplineParam } from './page-meter.js';
import { parseSyncConfig } from './vsync.js';
import { parseTierConfig } from './governor.js';
import { JETS_VISCOSITY } from './viscosity.js';

const PEN_SLOP = 16;
const PEN_LONG = 800;
const PEN_ECHO = 450;
const PEN_NEAR = 28;
const FULL_SEEN_MS = 2600;

export function dispatchUiNoop(control, sig = '', reason = 'noop') {
  if (typeof window === 'undefined' || typeof window.dispatchEvent !== 'function' || typeof CustomEvent !== 'function') return;
  window.dispatchEvent(new CustomEvent('orbiflow:ui-noop', { detail: { control: String(control || ''), sig: String(sig || ''), reason: String(reason || 'noop') } }));
}

/**
 * Parameterized Apple Pencil tap normalizer for UI buttons and dialog backdrops.
 * Synthesizes crisp clicks on pen-up within `maxTapPx` when not scrolled, and drops
 * any trailing native click within `echoMs` / `echoNearPx` to prevent double-fires.
 */
export function installPenTapNormalizer({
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
    if (!d.key.isConnected || (!d.backdrop && isDisabled(d.key))) return;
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
    setDirty2,
    setDirty3,
    request,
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
    setDirty2(true); setDirty3(true); request();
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

export function installSigFieldAndPad({ $, getModel, load, surfaceForBad, playCtrl, hostFoot }) {
  const field = $('custom-in');
  if (!field) return;
  let fresh = false;
  let typed = false;
  const whole = () => { try { field.setSelectionRange(0, field.value.length); } catch { /* a field that has no caret */ } };
  const typeInfinity = () => {
    const v = field.value, w = v.replace(/infinity|inf/gi, '∞').replace(/i/gi, '∞').replace(/s/gi, '∗');
    if (w === v) return;
    const at = field.selectionStart, cut = at === null ? null : at - (v.slice(0, at).length - v.slice(0, at).replace(/infinity|inf/gi, '∞').length);
    field.value = w;
    if (cut !== null) { try { field.setSelectionRange(cut, cut); } catch { /* a field that has no caret */ } }
  };

  const pad = $('sig-pad'), coarse = typeof window.matchMedia === 'function' ? window.matchMedia('(pointer: coarse)') : null;
  let armed = false, sysKeys = false, passing = false, padDown = -Infinity;
  const touchy = () => !!pad && !!coarse && coarse.matches;
  const setArmed = (on) => { armed = !!on; if (armed) field.dataset.armed = '1'; else delete field.dataset.armed; };
  const syncKeys = () => { if (pad) field.setAttribute('inputmode', touchy() && !sysKeys ? 'none' : 'text'); };
  const showPad = (on) => { if (!pad || pad.hidden === !on) return; if (on) hostFoot(); pad.hidden = !on; };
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
    field.addEventListener('pointerdown', () => { if (document.activeElement === field) setArmed(false); });
    field.addEventListener('click', () => { if (touchy() && !sysKeys && document.activeElement === field) showPad(true); });
    let padTap = null;
    document.addEventListener('pointerdown', (ev) => {
      padTap = null;
      if (pad.hidden || !(ev.target instanceof Element)) return;
      if (ev.target.closest('#sig-pad') || ev.target.closest('.custom-field')) return;
      padTap = { id: ev.pointerId, x: ev.clientX, y: ev.clientY };
      if (onKey(ev.target) && getComputedStyle(pad).position === 'static') { clearTimeout(padWaits); padWaits = setTimeout(padGoes, 4000); }
    }, true);
    document.addEventListener('pointerup', (ev) => {
      const t = padTap; padTap = null;
      const tap = !!t && !pad.hidden && ev.pointerId === t.id && Math.hypot(ev.clientX - t.x, ev.clientY - t.y) < 8;
      if (tap) padOwed = true;
      if (!padWaits) { if (tap) padGoes(); return; }
      clearTimeout(padWaits); padWaits = setTimeout(padGoes, 400);   // (its click comes after this, and may not come)
    }, true);
    document.addEventListener('click', () => { if (padWaits) { clearTimeout(padWaits); padWaits = setTimeout(padGoes, 0); } }, true);
    document.addEventListener('pointercancel', () => { padTap = null; if (padWaits) padGoes(); }, true);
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
      if (r.orders) { typed = true; load(makeModel(r), { keepField: true }); return; }
      field.dataset.on = '0';
      pop.hidden = !r.error; pop.textContent = r.error || '';
    } catch (err) {
      field.dataset.on = '0';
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
  field.addEventListener('beforeinput', (ev) => {
    if (!armed || !ev.cancelable || ev.isComposing) return;
    const t = ev.inputType || '';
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
    if (ev.key === 'Enter') { ev.preventDefault(); field.blur(); return; }
    if (!armed) return;
    if (/^(Arrow|Home|End)/.test(ev.key)) setArmed(false);
  });
  field.addEventListener('blur', (ev) => {
    if (passing) return;
    if (pad && !pad.hidden && performance.now() - padDown < 600 && (!ev.relatedTarget || pad.contains(ev.relatedTarget))) { setTimeout(() => { if (!pad.hidden && document.activeElement !== field) refocus(); }, 0); return; }
    fresh = false;
    if (pad) { if (padWaits) padOwed = true; else endPad(); }
    if (typed) { typed = false; surfaceForBad(); }
    const m = getModel();
    if (field.value.trim() || !m) return;
    field.value = sigText(m).replace(/\*/g, '∗'); field.dataset.on = '1';
    const pop = $('custom-pop'); pop.hidden = true; pop.textContent = '';
  });
}

export function createCatalogAndBook(deps) {
  const {
    $,
    still,
    getModel,
    getFluid,
    getDisc,
    getPaneBridge,
    getPane,
    getPlayCtrl,
    getFstate,
    getPhases,
    getGlide,
    getPendingSlide,
    getMovedAt,
    getLastInputAt,
    getLastActiveAt,
    getActiveAllPtrs,
    getSkipLog,
    load,
    surfaceForBad,
    closePrintMenu,
    closeViewsNote,
    hostFoot,
  } = deps;

  const famous = $('famous') && $('famous-key') ? createFamous({
    dialog: $('famous'), back: $('famous-back'), down: $('famous-down'), close: $('famous-close'),
    steps: $('famous-steps'), prev: $('famous-prev'), next: $('famous-next'), body: $('famous-body'), list: $('famous-list'),
  }, {
    read: (ascii) => { const r = parseSignature(ascii); return r.orders ? { text: sigTextOf(r) } : { error: r.error || '' }; },
    current: () => { const m = getModel(); return m ? sigText(m) : ''; },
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
    $('famous-key').addEventListener('click', () => famous.open());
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
        const activePointer = getActiveAllPtrs().size > 0 || disc.hasHand() || disc.holding() || !!getPendingSlide();
        if (fluidActiveNow || fstate.keepMoving || blurNow || activePointer || getPhases().length > 0 || !!getGlide() || !!playCtrl.getPlay() || disc.moving() || loop.isActive()) {
          return true;
        }
        return (now - Math.max(getMovedAt(), getLastInputAt(), getLastActiveAt())) < 600;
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

export function installPathPop({ $, still, playCtrl, fullAddress, framed, FULL }) {
  function shareLink() {
    const parts = fullAddress().split('&').filter((w) => w && w !== 'play=1' && w !== 'paused=1' && !w.startsWith('time='));
    parts.push('play=1');
    return (framed ? FULL : location.origin + location.pathname) + '#' + parts.join('&');
  }
  const pathPop = createPathPop({
    pop: $('path-pop'), key: $('go2'),
    getPath: () => playCtrl.getPath(),
    setPath: (p) => playCtrl.setPath(p),
    can: () => playCtrl.pathCan(),
    ticks: () => playCtrl.pathTicks(),
    ownDir: () => { const l = playCtrl.goLine(); return l && l.t ? Math.round(((Math.atan2(l.t[1], l.t[0]) * 180) / Math.PI + 360) % 360) : null; },
  });
  const key = $('go2');
  if (key) {
    key.hidden = still;
    let holdTimer = 0, heldOpen = false;
    const openPath = () => { clearTimeout(holdTimer); holdTimer = 0; if (pathPop.isOpen()) return; pathPop.open(); };
    key.addEventListener('pointerdown', (ev) => {
      heldOpen = false;
      if (ev.button !== 0 || pathPop.isOpen()) return;
      clearTimeout(holdTimer);
      holdTimer = setTimeout(() => { holdTimer = 0; heldOpen = true; openPath(); }, PATH.hold);
    });
    const letGo = () => { clearTimeout(holdTimer); holdTimer = 0; };
    key.addEventListener('pointerup', letGo); key.addEventListener('pointerleave', letGo); key.addEventListener('pointercancel', letGo);
    key.addEventListener('contextmenu', (ev) => { ev.preventDefault(); heldOpen = ev.button === 0 || heldOpen; openPath(); });
    key.addEventListener('click', (ev) => {
      if (heldOpen) { heldOpen = false; ev.preventDefault(); return; }
      const isPlaying = () => !!playCtrl.getPlay() || playCtrl.isOn();
      const wasPlaying = isPlaying();
      playCtrl.toggleByHand();
      const nowPlaying = isPlaying();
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
    marksDefault,
    marksOn,
    setMarksHis,
    getModel,
    getPrint,
    setPrintWant,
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
    setCollarFor,
    setScStale,
    setDirty2,
    request,
    onSetPrint,
  } = deps;

  const printPickBtn = $('print-pick'), printMenuEl = $('print-menu');
  const printViscEl = $('print-visc'), viscRangeEl = $('visc-range'), viscOutEl = $('visc-out');
  const printTcEl = $('print-tc'), printTcNowEl = $('print-tc-now');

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
    if (syncAddr && getModel()) touch();
    return next;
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
  /** What the key "Time + Color" says of the assignment that is on: "2 colors", "period ÷ 3", or nothing. */
  function syncTimeColorKey() {
    if (printTcNowEl) { const t = tcSummary(); if (printTcNowEl.textContent !== t) printTcNowEl.textContent = t; }
  }

  let printMenuOpen = false;
  let printTuning = false;
  // (on a phone the list is a drawer of the page, under the bar, as the views' list is)
  const printDrawer = printMenuEl ? createDrawer(printMenuEl) : null;
  const printOverPicture = () => {
    const slot = $('slot-main');
    if (!slot || !printMenuEl) return false;
    const a = printMenuEl.getBoundingClientRect(), b = slot.getBoundingClientRect();
    return a.width > 0 && b.width > 0 && a.right > b.left + 1 && a.left < b.right - 1 && a.bottom > b.top + 1 && a.top < b.bottom - 1;
  };
  function setPrintTuning(on) {
    if (!!on === printTuning) return;
    on = !!on && printMenuOpen && !!printViscEl && !printViscEl.hidden && printMenuEl.scrollHeight <= printMenuEl.clientHeight + 1 && printOverPicture();
    if (on === printTuning) return;
    printTuning = on;
    if (printMenuEl) printMenuEl.classList.toggle('tuning', on);
  }
  function printOpts() {
    return printMenuEl ? [...printMenuEl.querySelectorAll('.print-opt')] : [];
  }
  // (a print that an address opens and the list does not name is listed under its own word. The older print of
  // rings drawn still is `ripples` to an address; the list's Ripples is the print of pebbles and water, `waves`.)
  const nameOfPrint = (k) => (k === 'ripples' ? 'Still ripples' : k === 'waves' ? 'Ripples' : k[0].toUpperCase() + k.slice(1));
  function listed(kind) {
    if (!PRINTS.includes(kind)) return;
    const entry = entryOf(kind);
    if (printMenuEl && !printOpts().some((b) => b.dataset.print === entry)) {
      const b = document.createElement('button');
      b.className = 'print-opt'; b.type = 'button'; b.setAttribute('role', 'menuitemradio');
      b.dataset.print = entry; b.setAttribute('aria-checked', 'false');
      const chk = document.createElement('span'); chk.className = 'print-chk'; chk.setAttribute('aria-hidden', 'true');
      const nm = document.createElement('span'); nm.className = 'print-name'; nm.textContent = nameOfPrint(entry);
      b.append(chk, nm);
      const tune = [printTcEl, printViscEl].find((el) => el && el.parentElement === printMenuEl);
      if (tune) printMenuEl.insertBefore(b, tune);
      else printMenuEl.appendChild(b);
    }
  }
  function syncPrintUI() {
    const m = getModel();
    const print = getPrint();
    const isBad = !!m && m.kind === 'B';
    if (printPickBtn) {
      printPickBtn.disabled = isBad;
      printPickBtn.title = isBad ? 'Bad orbifold: no pattern print' : 'The pattern drawn: choose another';
    }
    if (isBad) closePrintMenu(false);
    for (const b of printOpts()) { b.setAttribute('aria-checked', String(b.dataset.print === entryOf(print.kind))); b.hidden = noPrintOn(m, b.dataset.print); }
    if (printViscEl) {
      printViscEl.hidden = isBad || print.kind !== 'jets';
      syncViscosityUI();
    }
    if (printTcEl) {
      printTcEl.hidden = isBad || !(print.kind === 'jets' || print.kind === 'clocks');
      syncTimeColorKey();
    }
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
    listed(getPrint().kind);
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
  function applyPrint(kind, exact = false) {
    if (!PRINTS.includes(kind)) return false;
    const m = getModel();
    const print = getPrint();
    const fluid = getFluid();
    const governor = getGovernor();
    const fidelity = getFidelity();
    const pageFidelity = getPageFidelity();
    fidelity.suppress(450);
    setPrintWant(entryOf(kind));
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
    setCollarFor('');
    const isNowFluid = fluid.applyOnPrintChange(enginePrint(kind), wasFluid);
    if (!jetsWere && !marksDefault() && marksOn()) { setMarksHis(false); setScStale(true); }
    getPlayCtrl().refreshSpeed();
    say();
    if (!isNowFluid) paneBuild(false, true);
    address(); setDirty2(true); request();
    return true;
  }

  const dispatchPrint = (k) => (onSetPrint ? onSetPrint(k) : applyPrint(k));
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
      // (the key "Time + Color": the list goes, and the card opens)
      if (ev.target instanceof Element && ev.target.closest('#print-tc')) { closePrintMenu(false); if (deps.openTimeColor) deps.openTimeColor(); return; }
      const b = ev.target instanceof Element ? ev.target.closest('.print-opt') : null;
      if (!b) return;
      const k = b.dataset.print;
      closePrintMenu(true);
      if (k) dispatchPrint(k);
    });
    const viscStop = () => !!viscRangeEl && !!printViscEl && !printViscEl.hidden;
    const toStop = (el) => { if (el !== viscRangeEl) setPrintTuning(false); el.focus(); };
    printMenuEl.addEventListener('keydown', (ev) => {
      const tcStop = !!printTcEl && !printTcEl.hidden;
      const opts = printOpts().filter((o) => !o.hidden), stops = [...opts, ...(tcStop ? [printTcEl] : []), ...(viscStop() ? [viscRangeEl] : [])], i = stops.indexOf(document.activeElement);
      if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); closePrintMenu(true); }
      else if (ev.key === 'Tab') { closePrintMenu(false); }
      else if (ev.key === 'ArrowDown' && stops.length) { ev.preventDefault(); toStop(stops[(i + 1 + stops.length) % stops.length]); }
      else if (ev.key === 'ArrowUp' && stops.length) { ev.preventDefault(); toStop(stops[(i - 1 + stops.length) % stops.length]); }
      else if (ev.target === viscRangeEl) return;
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
      viscRangeEl.addEventListener('input', () => onVisc(false));
      viscRangeEl.addEventListener('change', () => onVisc(true));
    }
  }
  // (a press anywhere else puts the list away. Where the list floats it goes as the press comes down. Where it is a
  //  drawer of the page it goes after a tap, as the views' does (page-views.js), and a drag leaves it: the page moves
  //  as the drawer shuts, by 100 px in Spacesheep's frame on the phone, and a key pressed there must still be under the
  //  finger: the Surface's tab, the views and the (i) lost their press.)
  let listTap = null;
  document.addEventListener('pointerdown', (ev) => {
    listTap = null;
    if (!printMenuOpen || !(ev.target instanceof Element) || ev.target.closest('#print-menu') || ev.target.closest('#print-pick')) return;
    if (printDrawer.inPage()) listTap = { id: ev.pointerId, x: ev.clientX, y: ev.clientY, key: onKey(ev.target) };
    else closePrintMenu(false);
  }, true);
  const listTapEnd = (ev) => {
    const t = listTap;
    if (!t || ev.pointerId !== t.id) return;
    listTap = null;
    if (ev.type !== 'pointerup' || Math.hypot(ev.clientX - t.x, ev.clientY - t.y) >= 8) return;
    if (t.key) afterTap(() => closePrintMenu(false)); else closePrintMenu(false);
  };
  document.addEventListener('pointerup', listTapEnd, true);
  document.addEventListener('pointercancel', listTapEnd, true);
  if (typeof window !== 'undefined') window.addEventListener('resize', placePrintMenu, { passive: true });

  return {
    getViscosity,
    setViscosity,
    getMultiscale,
    setMultiscale,
    syncTimeColorKey,
    listed,
    syncPrintUI,
    openPrintMenu,
    closePrintMenu,
    applyPrint,
    isPrintMenuOpen: () => printMenuOpen,
    isPrintTuning: () => printTuning,
    getListed: () => (printMenuEl ? printOpts().map((b) => b.dataset.print) : []),
  };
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
  const hideRing = () => { if (ring && ringShown) { ring.hidden = true; ringShown = false; } };
  const pictures = [$('c2'), p2El, $('c3')].filter(Boolean);
  document.addEventListener('pointermove', (ev) => {
    if (ev.pointerType !== 'pen') return;
    if (ev.buttons) { hideRing(); return; }
    setPen(true);
    const t = ev.target;
    if (!pictures.includes(t)) { hideRing(); return; }
    if (!ring) { ring = document.createElement('div'); ring.className = 'pen-ring'; ring.setAttribute('aria-hidden', 'true'); ring.hidden = true; document.body.appendChild(ring); }
    const draws = t !== $('c3') && stage2 && (stage2.dataset.print === 'fluid' || stage2.dataset.print === 'jets') && stage2.dataset.fluidMode === 'draw';
    const act = t.style.cursor === 'pointer' ? 'tap' : draws ? 'draw' : '';
    if (ring.dataset.act !== act) ring.dataset.act = act;
    ring.style.transform = `translate(${ev.clientX}px, ${ev.clientY}px)`;
    if (!ringShown) { ring.hidden = false; ringShown = true; }
  }, { passive: true });
  document.addEventListener('pointerdown', (ev) => { hideRing(); if (ev.pointerType === 'touch') setPen(false); }, { passive: true, capture: true });
  document.addEventListener('pointerout', (ev) => { if (ev.pointerType === 'pen' && !ev.relatedTarget) hideRing(); }, { passive: true });
  window.addEventListener('blur', hideRing);
  return () => ({ on: penOn, widened, ring: ringShown, act: ring ? ring.dataset.act || '' : '' });
}

export function installPageInputListeners(deps) {
  const {
    $,
    stage2,
    p2El,
    workEl,
    slotMain,
    decBtn,
    infoBtn,
    zipOpenBtn,
    unfOpenBtn,
    wideMq,
    shortSideMq,
    getModel,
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
    isDecomposing,
    isBoth,
    isShown2,
    isShown3,
    getMainTab,
    isToy,
    cardsAreTabs,
    setOpenCut,
    syncOpen,
    hitAt,
    playable,
    choose,
    cutNow,
    setMarks,
    marksOn,
    load,
    centre,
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
    setGoCaught,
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
    getToyAsked,
    setToyAsked,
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
    setLastInputAt,
    setLastGestureTouch,
    setLastWheelAt,
    setZKeyHeld,
    setDirty2,
    setDirty3,
    request,
    isTypingTarget,
  } = deps;

  const disc = getDisc(), stage = getStage(), fluid = getFluid(), paneBridge = getPaneBridge(), playCtrl = getPlayCtrl(), governor = getGovernor();

  // Pattern pane gesture/wheel/pointer/keyboard capture
  stage2.addEventListener('wheel', (ev) => { setLastWheelAt(performance.now()); if (paneBridge.on && disc.wheel(ev)) ev.stopPropagation(); }, { capture: true, passive: false });
  for (const type of ['gesturestart', 'gesturechange', 'gestureend']) stage2.addEventListener(type, (ev) => { if (paneBridge.on && disc.gesture(ev)) ev.stopPropagation(); }, { capture: true, passive: false });
  for (const type of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel']) stage2.addEventListener(type, (ev) => { if ((paneBridge.on || type !== 'pointerdown') && ev.target === p2El && disc.pointer(ev)) ev.stopPropagation(); }, { capture: true });
  p2El.addEventListener('dblclick', () => { if (paneBridge.on) centre(); });
  stage2.addEventListener('contextmenu', (ev) => { if (ev.target === $('c2') || ev.target === p2El || ev.target === stage2) ev.preventDefault(); });
  stage2.addEventListener('selectstart', (ev) => { if (ev.target === $('c2') || ev.target === p2El || ev.target === stage2) ev.preventDefault(); });
  p2El.addEventListener('touchstart', (ev) => { if (ev.target === p2El) ev.preventDefault(); }, { passive: false });

  if (typeof window !== 'undefined') {
    window.addEventListener('pointerdown', (ev) => {
      activeAllPtrs.add(ev.pointerId);
      setLastInputAt(performance.now());
      if (ev.pointerType === 'touch' || ev.pointerType === 'pen') {
        activeTouchPtrs.add(ev.pointerId);
        setLastGestureTouch(true);
        governor.noteTouchActive(true);
      } else if (ev.pointerType === 'mouse') {
        setLastGestureTouch(false);
        governor.noteTouchActive(false);
      }
    }, { capture: true, passive: true });
    const endTouchPtr = (ev) => {
      activeAllPtrs.delete(ev.pointerId);
      setLastInputAt(performance.now());
      if (activeTouchPtrs.delete(ev.pointerId) && !activeTouchPtrs.size) {
        governor.noteTouchActive(false);
      }
    };
    window.addEventListener('pointerup', endTouchPtr, { capture: true, passive: true });
    window.addEventListener('pointercancel', endTouchPtr, { capture: true, passive: true });
    window.addEventListener('wheel', () => {
      setLastInputAt(performance.now());
      setLastGestureTouch(false);
      if (!activeTouchPtrs.size) governor.noteTouchActive(false);
    }, { capture: true, passive: true });
  }

  stage2.addEventListener('keydown', (ev) => {
    if (!paneBridge.on || ev.target !== p2El || ev.metaKey || ev.ctrlKey || ev.altKey) return;
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[ev.key];
    if (!d && ev.key !== '0' && ev.key !== 'Home') return;
    if (d && d[0] && !ev.shiftKey && bookWalks()) return;
    ev.preventDefault(); ev.stopPropagation();
    if (!d) { centre(); return; }
    const r = Math.tanh(0.35 / 2);
    clearGlide(); handOnPlay(); unslide(); disc.stop();
    movePattern([0, 0], [d[0] * r, d[1] * r]);
    settleAll(); panePush(false);
    refreshPreview(); address();
  }, { capture: true });

  const bindPatCursor = (el, needPane) => {
    let last = '';
    el.addEventListener('pointermove', (ev) => {
      if (ev.buttons || ev.pointerType === 'touch' || (needPane && !paneBridge.on)) return;
      let next = '';
      if (isDecomposing() || !disc.moving()) {
        const r = disc.rect(), q = disc.toPoint(ev.clientX - r.left, ev.clientY - r.top);
        next = q && (isDecomposing() ? hitAt(q.p, disc.unitAt(q.p)) : (playable(q.p, disc.unitAt(q.p)) || {}).kind === 'turn') ? 'pointer' : '';
      }
      if (next !== last) { last = next; ev.currentTarget.style.cursor = next; }
    });
  };
  bindPatCursor(p2El, true);
  bindPatCursor($('c2'), false);

  $('c3').addEventListener('pointermove', (ev) => {
    if (ev.buttons || ev.pointerType === 'touch') return;
    if (!isDecomposing()) { ev.currentTarget.style.cursor = ''; return; }
    const r = stage.rect();
    ev.currentTarget.style.cursor = stage.pick(ev.clientX - r.left, ev.clientY - r.top) ? 'pointer' : '';
  });

  stage2.addEventListener('pointerdown', (ev) => {
    if (ev.target !== $('c2') && ev.target !== p2El) return;
    const draws = fluid.isPainting() && !(ev.pointerType === 'mouse' && ev.button !== 0);
    const pl = playCtrl.getPlay();
    setGoCaught(!draws && !!pl && pl.kind === 'go');
  }, { capture: true });

  $('cards').addEventListener('click', (ev) => {
    // (a tab that is not the open one: a press opens it, and does nothing else)
    const card = cardsAreTabs() && ev.target instanceof Element ? ev.target.closest('.card') : null;
    if (!card || card.dataset.open === '1') return;
    ev.preventDefault(); ev.stopPropagation();
    setOpenCut(Number(card.dataset.cut)); syncOpen();
  }, true);

  const curSigText = () => {
    try { const m = getModel(); return m ? sigText(m) : ''; } catch { return ''; }
  };
  const emitNoop = (control, reason) => dispatchUiNoop(control, curSigText(), reason);

  // A few words beside a key, for the two seconds they take to read: why a press did nothing. Over the key where there
  // is room, and never on another one (float-place.js: they stood on the catalogue's key on the iPad, on Unfold's on
  // the phone).
  let noteEl = null, noteTimer = 0;
  const keyNote = (btn, text, ms = 2200) => {
    if (!btn) return;
    if (!noteEl) { noteEl = document.createElement('div'); noteEl.className = 'key-note'; noteEl.id = 'key-note'; noteEl.setAttribute('role', 'status'); noteEl.setAttribute('aria-live', 'polite'); document.body.append(noteEl); }
    noteEl.textContent = text;
    const b = btn.getBoundingClientRect(), at = noteSpot({ key: { l: b.left, t: b.top, r: b.right, b: b.bottom }, w: noteEl.offsetWidth, h: noteEl.offsetHeight, win: roomOf(document), keys: keysInSight(document) });
    noteEl.style.left = `${Math.round(at.left)}px`;
    noteEl.style.top = `${Math.round(at.top)}px`;
    noteEl.dataset.on = '0';
    void noteEl.offsetWidth;
    noteEl.dataset.on = '1';
    clearTimeout(noteTimer);
    noteTimer = setTimeout(() => { if (noteEl) noteEl.dataset.on = '0'; }, ms);
  };

  // Detect clicks/taps on disabled action controls (browsers suppress native 'click' on <button disabled>)
  if (typeof document !== 'undefined') {
    const ACTION_BTN_SEL = '#cut, #unf-open, #zip-open, #go2, #dec, #views-key, #unf-fold, #unf-next, #zip-back, #zip-next';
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

  $('cut').addEventListener('click', () => {
    const u = getUnfView(), z = getZipView();
    if ((u && u.isOpen()) || (z && z.isOpen())) { emitNoop('cut', 'guest-open'); return; }
    const beforeAddr = fullAddress();
    const res = cutNow();
    if (res === false || fullAddress() === beforeAddr) emitNoop('cut', 'cannot-cut');
  });
  $('startover').addEventListener('click', () => load(makeModel(sigOf(getModel()))));
  // (the round arrow puts back what is in front: the pattern to the middle, the figure to the view it opens with)
  $('reset3').addEventListener('click', resetFigure);
  $('reset2').addEventListener('click', () => { if (figureAlone()) resetFigure(); else centre(); });
  if (zipOpenBtn) zipOpenBtn.addEventListener('click', () => {
    const z = getZipView();
    if (z && z.isOpen()) { z.close(); return; }
    zipUp(0);
    const zAfter = getZipView();
    if (!zAfter || !zAfter.isOpen()) emitNoop('zip-open', 'unavailable');
  });
  if (unfOpenBtn) unfOpenBtn.addEventListener('click', () => {
    const u = getUnfView();
    if (u && u.isOpen()) { u.close(); return; }
    // (a surface with no unfolding, page.js unfoldWhy(): the key is gray, and a press says why and opens nothing)
    if (unfOpenBtn.dataset.none === '1') { keyNote(unfOpenBtn, unfOpenBtn.dataset.why || 'No unfolding'); emitNoop('unf-open', 'unavailable'); return; }
    const ok = unfoldUp(null);
    const uAfter = getUnfView();
    if (ok === false || !uAfter || !uAfter.isOpen()) emitNoop('unf-open', 'unavailable');
  });
  if (decBtn) decBtn.addEventListener('click', () => {
    const u = getUnfView(), z = getZipView();
    if ((u && u.isOpen()) || (z && z.isOpen())) { emitNoop('dec', 'guest-open'); return; }
    const was = isDecomposing();
    // (nothing to cut and nothing to adjust, page.js say(): the key is gray, and a press says why and opens nothing.
    //  Scissors that are on can still be put away.)
    if (!was && decBtn.dataset.none === '1') { keyNote(decBtn, 'No adjustable parameters'); emitNoop('dec', 'rigid'); return; }
    setDecompose(!was);
    if (isDecomposing() === was) emitNoop('dec', 'unavailable');
  });
  if (infoBtn) infoBtn.addEventListener('click', () => { setInfo(true); });

  for (const b of document.querySelectorAll('.tab')) {
    b.addEventListener('click', () => setMain(b.dataset.tab));
    b.addEventListener('keydown', (ev) => {
      if (ev.key !== 'ArrowLeft' && ev.key !== 'ArrowRight') return;
      ev.preventDefault();
      const next = getMainTab() === 'pattern' ? 'surface' : 'pattern';
      setMain(next);
      const t = $('tab-' + next);
      if (t) t.focus();
    });
  }

  const arrowsOwn = (el) => !!(el && typeof el.closest === 'function' && el.closest('[role="tab"], [role="tablist"], [role="menu"], [role="listbox"], [role="radiogroup"], [role="slider"], [aria-haspopup="menu"], [aria-haspopup="listbox"]'));

  window.addEventListener('hashchange', () => {
    { const scr = parseSyncConfig(location.search, location.hash).screen; if (scr !== null) setScreenWatch(scr); }
    { const tl = parseToplineParam('', location.hash); if (tl !== null && typeof setTopline === 'function') setTopline(tl, false); }
    { const tCfg = parseTierConfig('', location.hash); if (tCfg.explicit) holdTier(tCfg.mode === 'manual' ? tCfg.tier : 'auto'); }
    let h = location.hash.slice(1);
    try { h = decodeURIComponent(h); } catch { /* as it is */ }
    if (h === fullAddress()) return;
    const t = toyOf(location.hash);
    if (t !== null) { setToyAsked(t); setToy(toyDue(), { quiet: true }); }
    let d = null;
    try { d = decode(location.hash); } catch { d = null; }
    if (d) { try { openLook(d, location.hash); return; } catch { /* fall through */ } }
    const m = getModel();
    const ch = m && m.kind === 'S' ? sphereChartOf(location.hash) : m && m.kind === 'E' ? flatChartOf(location.hash, euclidSubtype(m) || 'wallpaper') : chartOf(location.hash);
    if (ch !== activeChart()) setChart(ch, true);
    if (t !== null) address();
  });

  window.addEventListener('keydown', (ev) => {
    const famous = getFamous();
    if ((ev.key === 'z' || ev.key === 'Z') && !ev.metaKey && !ev.ctrlKey && !ev.altKey && !isTypingTarget(document.activeElement) && !(famous && famous.isOpen()) && !infoUp()) {
      setZKeyHeld(true);
    }
  });
  window.addEventListener('keyup', (ev) => { if (ev.key === 'z' || ev.key === 'Z') setZKeyHeld(false); });
  window.addEventListener('blur', () => setZKeyHeld(false));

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
      if (ev.defaultPrevented || ev.isComposing || ev.shiftKey || !isShown2() || isDecomposing() ||
          isPrintMenuOpen() || deps.isTimeColorOpen?.() || $('path-pop')?.hidden === false) return;
      // A click leaves focus on Play. Keep a second Space from clicking it
      // back on. Other controls keep their native Space activation.
      const owner = document.activeElement?.closest('button, a, summary, [role="button"], [role="dialog"], [role="menu"], [role="tab"], [role="switch"], [role="checkbox"], [role="radio"]');
      if (owner && owner !== $('go2')) return;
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
    const surfActive = isShown3() && (document.activeElement === $('c3') || (!isBoth() && getMainTab() === 'surface'));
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
      else if (isShown2()) centre();
      else return;
      ev.preventDefault();
    }
  });

  if (typeof ResizeObserver === 'function') {
    new ResizeObserver(() => { disc.invalidateSize(); fluid.invalidateSize(); fluid.markDirty(); setDirty2(true); request(); }).observe($('c2'));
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
    const on = () => { if (!isShown3()) stage.stop(); disc.invalidateSize(); disc.invalidateRect(); stage.invalidateRect(); fluid.invalidateSize(); fluid.markDirty(); setDirty2(true); setDirty3(true); request(); };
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

  void getToyAsked;
  return { penTaps: () => penTapCtrl.getStats() };
}
