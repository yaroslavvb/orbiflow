// gen-chip.js — the one chip a generator is drawn as, wherever one is chosen or shown: Play's list of paths
// (path-pop.js), Reload's list of places (centre-pop.js), a generator's row of Time + Color (tc-ui.js).
//
// A mark and the name (gen-names.js): the crystallographer's mark of a point's order in the feature's colour, as the
// picture draws it; a bar for a mirror (his note of Wed 16 Dec 2026, 13:59, of the mirror's icon: no angles beside it,
// the upright bar alone); a broken line with a head for a glide; an arrow for a slide. The name is said as the cut
// cards say a feature's: bold, in the feature's colour (a side between two corners: each corner in its own).
// The arrows of a slide and of a turn go to the right and as a clock does; of a way that goes to the left or against the
// clock (icon.isBack: Play's Left, CCW and Spin, play-ways.js) they are seen in a mirror. Until Thu 31 Dec 2026 Left had
// the arrow of Right, and CCW that of CW.
//
// As a string, since Time + Color writes its rows as one; `genChipEl` makes the element for the lists.

import { markPath, tailsPath } from './marks.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const BACK = 'scale(-1 1)';
const okColor = (c) => (typeof c === 'string' && /^#[0-9a-f]{3,8}$|^rgba?\([\d.,\s%]+\)$|^hsla?\([\d.,\s%deg]+\)$|^var\(--[\w-]+\)$/i.test(c) ? c : null);

/**
 * The mark beside a name: a 16 px drawing of the icon gen-names.js gives ({ shape, order, colors }). `m`: of a turn that takes
 * the colors on, or the time, the screw order over m that it is then (tc-panel.js, iconOf): the mark has its tails, as the lit
 * one over the picture has. They reach a little out of the square.
 */
export function genIconHtml(icon, cls = 'gen-ico') {
  const colors = ((icon && icon.colors) || []).map(okColor).filter(Boolean);
  const c0 = colors[0] || null, c1 = colors[1] || c0;
  const head = `<svg class="${esc(cls)}" viewBox="-8 -8 16 16" width="16" height="16" aria-hidden="true" focusable="false"${c0 ? ` style="color:${c0}"` : ''}>`;
  const shape = icon ? icon.shape : 'spot';
  if (shape === 'mark' && Number.isFinite(icon.order) && icon.order >= 2) {
    return head + `<path d="${markPath(icon.order, 5.2)}" fill="currentColor"${icon.order >= 10 ? ' fill-rule="evenodd"' : ''}/>${icon.m ? `<path d="${tailsPath(icon.order, icon.m, 5.2)}" fill="currentColor"/>` : ''}</svg>`;
  }
  if (shape === 'ideal') {
    return head + '<circle cx="0" cy="0" r="4.2" fill="none" stroke="currentColor" stroke-width="1.6" stroke-dasharray="2 1.8"/><circle cx="0" cy="0" r="1.4" fill="currentColor"/></svg>';
  }
  if (shape === 'mirror') {
    // (a side between two corners: the bar's two halves in the two corners' colours)
    return head + (c1 && c1 !== c0
      ? `<path d="M0 -6.2V0" fill="none" stroke="${c0}" stroke-width="2.2" stroke-linecap="round"/><path d="M0 0V6.2" fill="none" stroke="${c1}" stroke-width="2.2" stroke-linecap="round"/>`
      : '<path d="M0 -6.2V6.2" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>') + '</svg>';
  }
  if (shape === 'glide') {
    return head + '<path d="M-6.4 0H3.6" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-dasharray="2.2 1.9"/>'
      + '<path d="M2.2 -3 5.6 0 2.2 3" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>'
      + '<circle cx="-3.6" cy="-3.6" r="1.2" fill="currentColor"/><circle cx="0.6" cy="3.6" r="1.2" fill="currentColor"/></svg>';
  }
  const back = icon && icon.isBack ? ` transform="${BACK}"` : '';
  if (shape === 'slide') {
    return head + `<path${back} d="M-6.2 0H5.6M2 -3.5 5.8 0 2 3.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  }
  if (shape === 'cut') {
    return head + '<path d="M-6.2 0H6.2" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-dasharray="2.6 2.2"/></svg>';
  }
  if (shape === 'turn') {
    return head + `<path${back} d="M5.2 2.8A5.9 5.9 0 1 1 4.6 -3.8" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/><path${back} d="M2.4 -3.8l2.3.1-.1-2.3" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  }
  return head + '<circle cx="0" cy="0" r="4.2" fill="currentColor"/></svg>';
}

/** The name's parts, each with its colour: [{ text, color }] (of a name with none, its label in the page's ink). */
const partsOf = (name) => (Array.isArray(name.parts) && name.parts.length ? name.parts : [{ text: name.label, color: null }]);

/** The chip: the mark and the name. `name`: { label, parts, icon } of gen-names.js, or { label } alone (no mark, the page's ink). */
export function genChipHtml(name, cls = '') {
  if (!name) return '';
  const text = partsOf(name).map((q) => { const c = okColor(q.color); return c ? `<span style="color:${c}">${esc(q.text)}</span>` : esc(q.text); }).join('');
  return `<span class="gen-chip${cls ? ' ' + esc(cls) : ''}">${name.icon ? genIconHtml(name.icon) : ''}<span class="gen-name">${text}</span></span>`;
}

/** The chip as an element of `doc`. */
export function genChipEl(doc, name, cls = '') {
  const el = doc.createElement('span');
  el.className = 'gen-chip' + (cls ? ' ' + cls : '');
  if (name && name.icon) {
    const NS = 'http://www.w3.org/2000/svg', icon = name.icon, shape = icon.shape;
    const colors = (icon.colors || []).map(okColor).filter(Boolean), c0 = colors[0] || null, c1 = colors[1] || c0;
    const svg = doc.createElementNS(NS, 'svg');
    for (const [k, v] of [['viewBox', '-8 -8 16 16'], ['width', '16'], ['height', '16'], ['class', 'gen-ico'], ['aria-hidden', 'true'], ['focusable', 'false']]) svg.setAttribute(k, v);
    if (c0 && svg.style) svg.style.color = c0;
    const add = (tag, attrs) => { const e = doc.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); svg.appendChild(e); };
    const line = { fill: 'none', stroke: 'currentColor', 'stroke-linecap': 'round' }, back = icon.isBack ? { transform: BACK } : null;
    if (shape === 'mark' && Number.isFinite(icon.order) && icon.order >= 2) add('path', { d: markPath(icon.order, 5.2), fill: 'currentColor', ...(icon.order >= 10 ? { 'fill-rule': 'evenodd' } : {}) });
    else if (shape === 'ideal') { add('circle', { cx: 0, cy: 0, r: 4.2, ...line, 'stroke-width': '1.6', 'stroke-dasharray': '2 1.8' }); add('circle', { cx: 0, cy: 0, r: 1.4, fill: 'currentColor' }); }
    else if (shape === 'mirror') {
      if (c1 && c1 !== c0) { add('path', { d: 'M0 -6.2V0', ...line, stroke: c0, 'stroke-width': '2.2' }); add('path', { d: 'M0 0V6.2', ...line, stroke: c1, 'stroke-width': '2.2' }); }
      else add('path', { d: 'M0 -6.2V6.2', ...line, 'stroke-width': '2.2' });
    } else if (shape === 'glide') {
      add('path', { d: 'M-6.4 0H3.6', ...line, 'stroke-width': '1.5', 'stroke-dasharray': '2.2 1.9' });
      add('path', { d: 'M2.2 -3 5.6 0 2.2 3', ...line, 'stroke-width': '1.5', 'stroke-linejoin': 'round' });
      add('circle', { cx: -3.6, cy: -3.6, r: 1.2, fill: 'currentColor' }); add('circle', { cx: 0.6, cy: 3.6, r: 1.2, fill: 'currentColor' });
    } else if (shape === 'slide') add('path', { d: 'M-6.2 0H5.6M2 -3.5 5.8 0 2 3.5', ...line, ...back, 'stroke-width': '1.6', 'stroke-linejoin': 'round' });
    else if (shape === 'cut') add('path', { d: 'M-6.2 0H6.2', ...line, 'stroke-width': '1.6', 'stroke-dasharray': '2.6 2.2' });
    else if (shape === 'turn') { add('path', { d: 'M5.2 2.8A5.9 5.9 0 1 1 4.6 -3.8', ...line, ...back, 'stroke-width': '1.5' }); add('path', { d: 'M2.4 -3.8l2.3.1-.1-2.3', ...line, ...back, 'stroke-width': '1.5', 'stroke-linejoin': 'round' }); }
    else add('circle', { cx: 0, cy: 0, r: 4.2, fill: 'currentColor' });
    el.appendChild(svg);
  }
  const nm = doc.createElement('span');
  nm.className = 'gen-name';
  for (const q of name ? partsOf(name) : []) {
    const c = okColor(q.color);
    if (!c) { nm.appendChild(doc.createTextNode(String(q.text))); continue; }
    const part = doc.createElement('span');
    part.textContent = String(q.text);
    if (part.style) part.style.color = c;
    nm.appendChild(part);
  }
  el.appendChild(nm);
  return el;
}
