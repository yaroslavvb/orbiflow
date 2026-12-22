// page-pen.js — the Apple Pencil on the page's keys and dialogs: a tap that slides a little is a press still, and comes
// once; and a pencil held over a key shows as a mouse's does.

export const PEN_SLOP = 16;
export const PEN_LONG = 800;
const PEN_ECHO = 450;
const PEN_NEAR = 28;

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
