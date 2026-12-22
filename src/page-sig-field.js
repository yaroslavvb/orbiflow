// page-sig-field.js — the field a surface is typed in: its cost beside it, what is wrong with it below, and the pad of
// keys on a touch screen.

import { makeModel, parseSignature, sigOf, sigText } from './model.js';
import { barMoved, onKey } from './float-place.js';
import { PAD_ROWS, padKey, padPress, formatTypedSig } from './sig-pad.js';
import { formatConwayCost } from './signature.js';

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
