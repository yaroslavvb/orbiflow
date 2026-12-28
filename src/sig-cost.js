// sig-cost.js — Conway's cost of the surface that is typed: beside it in its field where there is room, and in the
// field's own title.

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

/** Gives (text, font, fallbackPx) → how wide it is drawn; fallbackPx: a sign's width, where no canvas can say. */
function createTextMeter() {
  let ctx = null;
  return (text, font, fallbackPx) => {
    if (!text) return 0;
    try {
      if (!ctx) ctx = document.createElement('canvas').getContext('2d');
      if (ctx) {
        ctx.font = font;
        return ctx.measureText(text).width;
      }
    } catch { /* no canvas */ }
    return text.length * fallbackPx;
  };
}

/** Gives syncCost(parsed): the cost of that signature is told, or of the last one again; null tells none. */
export function createSigCost({ $, field }) {
  const box = field.parentElement, costEl = $('sig-cost'), widthOf = createTextMeter();
  let lastParsed = null, cachedBoxW = 0;
  const noRoom = () => { delete box.dataset.cost; box.style.removeProperty('--cost-pad'); };
  const syncCost = (parsed = lastParsed) => {
    lastParsed = parsed && parsed.orders ? parsed : null;
    const info = lastParsed ? formatConwayCost(lastParsed) : null;
    if (!info) {
      field.removeAttribute('title');
      costEl.hidden = true; costEl.textContent = ''; costEl.removeAttribute('title');
      noRoom();
      return;
    }
    const tip = conwayCostTitle(info);
    if (field.title !== tip) field.title = tip;
    if (costEl.textContent !== info.text) costEl.textContent = info.text;
    if (costEl.title !== tip) { costEl.title = tip; costEl.setAttribute('aria-label', tip); }
    const boxW = cachedBoxW > 0 ? cachedBoxW : box.clientWidth;
    const cs = getComputedStyle(field), fontFamily = cs.fontFamily || 'system-ui, sans-serif', fontSize = parseFloat(cs.fontSize) || 15;
    const sigW = widthOf(field.value, `${fontSize}px ${fontFamily}`, fontSize * 0.62);
    const costW = Math.ceil(widthOf(info.text, `550 12px ${fontFamily}`, 7.2)) + 8;
    const fits = sigCostFits({ boxW, sigW, costW, padL: parseFloat(cs.paddingLeft) || 11 });
    costEl.hidden = !fits;
    if (fits) {
      box.dataset.cost = '1';
      box.style.setProperty('--cost-pad', `${Math.ceil(40 + costW + 4)}px`);
    } else noRoom();
  };

  costEl.addEventListener('click', () => {
    try { field.focus({ preventScroll: true }); } catch { field.focus(); }
    field.setSelectionRange(field.value.length, field.value.length);   // (a press on the cost is one beside the name: page-sig-field.js, standsAtEnd)
  });
  if (typeof ResizeObserver === 'function') {
    new ResizeObserver((entries) => {
      const w = entries[0].contentRect.width;
      if (Math.abs(w - cachedBoxW) > 0.5) {
        cachedBoxW = w;
        syncCost();
      }
    }).observe(box);
  }
  window.addEventListener('resize', () => { cachedBoxW = box.clientWidth; syncCost(); }, { passive: true });
  return syncCost;
}
