// sig-cost.js — Conway's cost of the surface that is typed: beside it in its field where there is room, and else in the
// field's own title; and the card at the cost, which says where it comes from.

import { boxOf, capTo, dismissOutside, nearKey, placeBesideBar, putAt } from './float-place.js';
import { TITLES } from './gen-names.js';
import { holdOpens } from './page-pops.js';
import { createPopFrame } from './pop-card.js';
import { costParts, dollarsOf, formatConwayCost } from './signature.js';

/** Whether the inline Conway cost readout fits inside .custom-field without crowding text or covering the centre tap zone. */
export function sigCostFits({ boxW, sigW, costW, padL = 11, keyW = 40 }) {
  if (!(boxW > 0) || !(costW > 0)) return false;
  const rightSpan = keyW + costW + 2;
  if (boxW / 2 <= rightSpan) return false;
  return boxW - padL - rightSpan - 8 >= sigW;
}

const fraction = (num, den) => (den > 1 ? `${num}/${den}` : `${num}`);
/** Hover tooltip text naming Conway's cost (rounded to the nearest cent, plus exact fraction when non-integer). rows: and what that is the sum of: "Conway's cost: $2.02 (1/2 + 2/3 + 6/7 = 85/42)". */
export function conwayCostTitle(info, rows = []) {
  if (!info || !info.text) return '';
  const whole = fraction(info.num, info.den), sum = rows.map((r) => r.cost).filter((c) => c !== '0' && c !== whole).join(' + ');
  return `Conway's cost: ${info.text}` + (sum ? ` (${sum} = ${whole})` : info.den > 1 ? ` (${whole})` : '');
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

/** What the page calls each feature (gen-names.js), and the two that are in none of its lists. */
const NAMES = { ...TITLES, end: 'Open end', sphere: 'Sphere' };
/** The card's lines: of each feature its sign, its name, what it costs (of several that are alike how many, times what one costs), and that in dollars. under: it stands on the mirror over it. */
export const costRows = (sig) => costParts(sig).map(({ kind, sign, n, cost: [num, den], under }) => ({
  sign, name: NAMES[kind] + (n > 1 ? 's' : ''), cost: (n > 1 ? `${n} × ` : '') + fraction(num, den), money: dollarsOf([n * num, den]), under,
}));
function cardHtml(sig) {
  const { num, den, text } = formatConwayCost(sig), line = (r) => `<tr${r.under ? ' class="under"' : ''}><th scope="row">${r.sign}</th><td>${r.name}</td><td>${r.cost}</td><td>${r.money}</td></tr>`;
  return `<table><tbody>${costRows(sig).map(line).join('')}</tbody><tfoot><tr><th scope="row" colspan="2">Conway’s cost</th><td>${fraction(num, den)}</td><td>${text}</td></tr></tfoot></table>`;
}

/** For so long a mouse rests on the cost before the card comes, and for so long the card waits for it on its way from the one to the other, ms. */
const REST = 150, GRACE = 400;
/**
 * The card is up while a mouse, a Pencil held over the glass or the keyboard is on the cost, or the pointer on the card. A tap of a finger or of the Pencil keeps it up, and he can type on beside it: it goes at the next tap there, at
 * Escape, and at a press anywhere but on itself, the name and the pad of signs. What else is open goes before a tap, as before the press of any key that opens something (closeOthers); a hand that rests there has pressed nothing, and the card
 * stands beside what is open. Gives come(), a mouse is on the cost; tap(); shut(); and say(sig), the cost in sight is that signature's now (null: none is).
 */
function createCostCard({ $, costEl, closeOthers }) {
  const pop = $('cost-pop'), by = new Set();                 // (by: what keeps it up: the pointer, 'hand', the keyboard, 'keys', a 'tap')
  let sig = null, timer = 0;
  const shut = () => { by.clear(); sync(); }, frame = createPopFrame({ pop, key: costEl, place, close: shut });
  function place() {
    if (!frame.isOpen()) return;
    pop.style.maxHeight = '';
    const { left, top, room } = placeBesideBar(pop), bar = boxOf(pop.parentElement);
    putAt(pop, { left: left - bar.l, top: top - bar.t });    // (it stands in the bar: a list on a phone that goes at the tap on the cost lets the page down again, and the bar with it)
    capTo(pop, room, 88);
  }
  function sync() {
    const on = !!sig && by.size > 0;
    if (on === frame.isOpen()) return;
    if (on) { frame.show(); place(); frame.listen(); } else { frame.hide(); frame.unlisten(); }
  }
  const hold = (what) => { by.add(what); sync(); }, drop = (what) => { by.delete(what); sync(); };
  const come = () => { clearTimeout(timer); hold('hand'); }, left = () => { clearTimeout(timer); timer = setTimeout(drop, GRACE, 'hand'); };

  nearKey(costEl, { rest: REST, comes: (isDown) => { if (!isDown) come(); }, leaves: left });
  for (const el of [costEl, pop]) el.addEventListener('pointerenter', () => clearTimeout(timer));     // (back on the cost it has to rest no second time: until then the card went for a moment under the mouse)
  pop.addEventListener('pointerleave', left);
  costEl.addEventListener('focus', () => hold('keys'));
  costEl.addEventListener('blur', () => drop('keys'));
  dismissOutside((ev) => { if (by.size && !(ev.target instanceof Element && ev.target.closest('#cost-pop, #sig-cost, #custom-in, #sig-pad'))) shut(); }, () => {});

  return {
    come, shut,
    tap() { if (by.has('tap')) shut(); else { closeOthers(); hold('tap'); } },
    say(next) {
      sig = next;
      if (sig) { pop.innerHTML = cardHtml(sig); place(); }
      else { by.delete('hand'); by.delete('keys'); }         // (neither is on a cost that is gone. What a tap has opened is back with the next one, when the name that he types can be read again)
      sync();
    },
  };
}

/** Gives syncCost(parsed): the cost of that signature is told, or of the last one again; null tells none. And shut(): the card goes. closeOthers(): whatever else is open does. */
export function createSigCost({ $, field, closeOthers }) {
  const box = field.parentElement, costEl = $('sig-cost'), widthOf = createTextMeter(), card = createCostCard({ $, costEl, closeOthers });
  let lastParsed = null, cachedBoxW = 0, pressedBy = '';
  const noRoom = () => { delete box.dataset.cost; box.style.removeProperty('--cost-pad'); };
  const syncCost = (parsed = lastParsed) => {
    lastParsed = parsed && parsed.orders ? parsed : null;
    const info = lastParsed ? formatConwayCost(lastParsed) : null;
    if (!info) {
      field.removeAttribute('title');
      costEl.hidden = true; costEl.textContent = '';
      noRoom();
      card.say(null);
      return;
    }
    const label = conwayCostTitle(info);
    if (costEl.textContent !== info.text) costEl.textContent = info.text;
    if (costEl.getAttribute('aria-label') !== label) costEl.setAttribute('aria-label', label);
    const boxW = cachedBoxW > 0 ? cachedBoxW : box.clientWidth;
    const cs = getComputedStyle(field), fontFamily = cs.fontFamily || 'system-ui, sans-serif', fontSize = parseFloat(cs.fontSize) || 15;
    const sigW = widthOf(field.value, `${fontSize}px ${fontFamily}`, fontSize * 0.62);
    const costW = Math.ceil(widthOf(info.text, `550 12px ${fontFamily}`, 7.2)) + 8;
    const fits = sigCostFits({ boxW, sigW, costW, padL: parseFloat(cs.paddingLeft) || 11 });
    costEl.hidden = !fits;
    if (fits) {
      box.dataset.cost = '1';
      box.style.setProperty('--cost-pad', `${Math.ceil(40 + costW + 4)}px`);
      field.removeAttribute('title');
    } else {
      noRoom();
      field.title = conwayCostTitle(info, costRows(lastParsed));
    }
    card.say(fits ? lastParsed : null);
  };

  // (a tap of a finger or of the Pencil, which have no other way to the card, is the card's; the field keeps the keyboard and the pad if it has them, and is come to by a tap on the rest of it. A mouse has the card by being there, and its
  //  press on the cost is one beside the name: page-sig-field.js, standsAtEnd)
  costEl.addEventListener('pointerdown', (ev) => { pressedBy = ev.pointerType; });
  costEl.addEventListener('keydown', () => { pressedBy = ''; });     // (a press that slid off it came to no click: the next one is the keyboard's own)
  costEl.addEventListener('mousedown', (ev) => ev.preventDefault());
  holdOpens(costEl, { byFinger: true, open: () => card.tap() });     // (a finger that stays is a tap as well: on Android no click comes of one)
  costEl.addEventListener('click', (ev) => {
    const by = pressedBy;
    pressedBy = '';
    if (by === 'touch' || by === 'pen') { card.tap(); return; }
    if (by) card.come();                                     // (also where it was quick, and has not rested there yet)
    ev.preventDefault();                                     // (the caret is no change of the page that the record of dead presses would see: skip-log-capture.js)
    try { field.focus({ preventScroll: true }); } catch { field.focus(); }
    field.setSelectionRange(field.value.length, field.value.length);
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
  return { syncCost, shut: card.shut };
}
