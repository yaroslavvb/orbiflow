// page-pen.js — the Apple Pencil on the page's keys and dialogs: a tap that slides a little is a press still, and comes
// once; and a pencil held over a key shows as a mouse's does.

import { engineDraws } from './print-kinds.js';

const PEN_SLOP = 16;
const PEN_LONG = 800;
const PEN_ECHO = 450;
const PEN_NEAR = 28;

/**
 * Parameterized Apple Pencil tap normalizer for UI buttons and dialog backdrops.
 * Synthesizes crisp clicks on pen-up within PEN_SLOP px when not scrolled, and drops
 * any trailing native click within PEN_ECHO ms or PEN_NEAR px to prevent double-fires.
 */
export function installPenTapNormalizer({
  selector,
  excludeSelector = null,
  maxTapMs = PEN_LONG,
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
    down = {
      id: ev.pointerId,
      key,
      backdrop,
      x: ev.clientX,
      y: ev.clientY,
      at: performance.now(),
      scroll: captureScroll(key),
    };
  }, { capture: true, passive: true });

  const clearDown = (ev) => {
    if (down && ev.pointerId === down.id) down = null;
  };
  window.addEventListener('pointercancel', clearDown, { capture: true, passive: true });

  window.addEventListener('pointerup', (ev) => {
    if (!down || ev.pointerId !== down.id) return;
    const d = down;
    down = null;
    if (Math.hypot(ev.clientX - d.x, ev.clientY - d.y) > PEN_SLOP) return;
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
    if (performance.now() - recent.at > PEN_ECHO) { recent = null; return; }
    if (!(ev.isTrusted || ev.detail > 0)) return;
    const t = ev.target instanceof Element ? ev.target : null;
    if (excludeSelector && t && t.closest(excludeSelector)) return;
    const matched = matchEchoTarget
      ? matchEchoTarget(t, recent)
      : (t && (t === recent.key || recent.key.contains(t)));
    if (matched || Math.hypot(ev.clientX - recent.x, ev.clientY - recent.y) <= PEN_NEAR) {
      ev.preventDefault();
      ev.stopImmediatePropagation();
      recent = null;
      dropped++;
    }
  }, { capture: true });

  return { getStats: () => ({ made, dropped }) };
}

/** The parts of a list of selectors: a comma within brackets parts nothing. */
function partsOf(sel) {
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
}

const isHoverMedia = (r) => !!r && !!r.media && !!r.cssRules && String(r.conditionText || r.media.mediaText || '').replace(/\s+/g, '') === '(hover:hover)';
/** The rules under `@media (hover: hover)` stand a second time, right after that block, for html.pen-hover: a tablet answers no to that question, and a pencil hovers over it all the same. */
function widenHover() {
  try {
    for (const sheet of document.styleSheets) {
      let rules = null;
      try { rules = sheet.cssRules; } catch { rules = null; }
      if (!rules) continue;
      for (let i = rules.length - 1; i >= 0; i--) {
        if (!isHoverMedia(rules[i])) continue;
        let at = i + 1;
        for (const inner of rules[i].cssRules) {
          if (!inner.selectorText || !inner.style) continue;
          const sel = partsOf(inner.selectorText).map((x) => `html.pen-hover ${x}`).join(', ');
          try { sheet.insertRule(`${sel} { ${inner.style.cssText} }`, at); at++; } catch { /* ignore */ }
        }
      }
    }
  } catch { /* ignore */ }
}

const RING_SIZES = { tap: 26 / 14, draw: 10 / 14 };
/** The ring under the tip of a pencil held over a picture (page.css, .pen-ring). actOf(picture): what the tip would do there, 'tap', 'draw' or ''. */
function createPenRing(actOf) {
  let ring = null, over = null, lastX = NaN, lastY = NaN, lastAct = null;            // over: the picture it stands on; null while it is hidden
  const make = () => { ring = document.createElement('div'); ring.className = 'pen-ring'; ring.setAttribute('aria-hidden', 'true'); ring.hidden = true; document.body.appendChild(ring); };
  const place = (x, y) => {
    const act = actOf(over);
    if (act !== lastAct) {
      lastAct = act;
      ring.dataset.act = act;
    } else if (x === lastX && y === lastY) {
      return;
    }
    lastX = x;
    lastY = y;
    ring.style.transform = act in RING_SIZES
      ? `translate3d(${x}px, ${y}px, 0) scale(${RING_SIZES[act]})`
      : `translate3d(${x}px, ${y}px, 0)`;
  };
  return {
    isShown: () => over !== null,
    act: () => lastAct || '',
    show(picture, x, y) {
      if (!ring) make();
      const hidden = !over;
      over = picture;
      place(x, y);
      if (hidden) ring.hidden = false;
    },
    hide() { if (over) { ring.hidden = true; over = null; } },
    /** What the tip would do over that picture may have changed under it. */
    sync(picture) { if (over && picture === over) place(lastX, lastY); },
  };
}

/** A pencil held over the page: the keys light under it as under a mouse, and a ring stands under its tip over the pictures. */
export function installPenHover({ $, rootEl, stage2, p2El }) {
  let widened = false, penOn = false;
  const c3El = $('c3'), pictures = new Set([$('c2'), p2El, c3El].filter(Boolean));
  const ring = createPenRing((t) => {
    if (t.style.cursor === 'pointer') return 'tap';
    // (the Fluid, the Jets and the Clocks with their pencil on; Draw with any tool but the hand, draw-ui.js)
    const draws = t !== c3El && stage2 && (((engineDraws(stage2.dataset.print) || stage2.dataset.print === 'clocks') && stage2.dataset.fluidMode === 'draw')
      || (stage2.dataset.print === 'draw' && !!stage2.dataset.drawTool && stage2.dataset.drawTool !== 'hand'));
    return draws ? 'draw' : '';
  });
  const setPen = (on) => {
    if (on === penOn) return;
    penOn = on;
    if (on && !widened) { widened = true; widenHover(); }
    rootEl.classList.toggle('pen-hover', on);
  };
  const onMove = (ev) => {
    if (ev.pointerType !== 'pen') return;
    if (ev.buttons) { ring.hide(); return; }
    setPen(true);
    if (!pictures.has(ev.target)) { ring.hide(); return; }
    const cs = typeof ev.getCoalescedEvents === 'function' ? ev.getCoalescedEvents() : null;
    const pt = cs && cs.length > 0 ? cs[cs.length - 1] : ev;
    ring.show(ev.target, pt.clientX, pt.clientY);
  };
  // Listen in capture phase on both pointerrawupdate and pointermove so .pen-ring moves
  // immediately before any bubble-phase hit-testing runs.
  document.addEventListener('pointerrawupdate', onMove, { passive: true, capture: true });
  document.addEventListener('pointermove', onMove, { passive: true, capture: true });
  document.addEventListener('pointerdown', (ev) => { ring.hide(); if (ev.pointerType === 'touch') setPen(false); }, { passive: true, capture: true });
  document.addEventListener('pointerout', (ev) => { if (ev.pointerType === 'pen' && !ev.relatedTarget) ring.hide(); }, { passive: true });
  window.addEventListener('blur', () => ring.hide());
  const api = () => ({ on: penOn, widened, ring: ring.isShown(), act: ring.act() });
  api.syncTarget = ring.sync;
  return api;
}
