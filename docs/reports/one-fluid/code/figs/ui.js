// ui.js — what every figure of the tutorial shares: elements, controls with 44 px targets, the screen's density, and the page's colours (CSS custom properties, light and dark).
// No figure keeps state anywhere but in itself: no storage, no network.

/** An HTML element: el('button', { class: 'x', onclick: f, 'aria-pressed': 'true' }, 'text', child, …). */
export function el(tag, attrs = {}, ...kids) {
  const n = document.createElement(tag);
  setAttrs(n, attrs);
  for (const k of kids.flat()) if (k != null && k !== false) n.append(k instanceof Node ? k : String(k));
  return n;
}

function setAttrs(n, attrs) {
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') n.addEventListener(k.slice(2), v);
    else if (k === 'text') n.textContent = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(n.style, v);
    else n.setAttribute(k, v === true ? '' : String(v));
  }
}

/** The page's colours, read from the CSS custom properties that hold at `node` (they follow light and dark). */
export function colors(node) {
  const look = getComputedStyle(node), of = (name) => look.getPropertyValue(name).trim();
  return { ink: of('--ink'), ink2: of('--ink-2'), grid: of('--grid'), blown: of('--blown'), font: of('--font') };
}

/** True when the reader asked for less motion: figures then start still and offer a Play button. */
export const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Calls `fn` whenever the screen's density changes (a browser zoom, or the window moved to another screen) while the
 * box may keep its size, which a ResizeObserver does not report: each query matches the density of its moment only,
 * so a new one is asked after every change.
 */
export function onDensity(fn) {
  if (typeof matchMedia !== 'function') return;
  const watch = () => matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`)
    .addEventListener?.('change', () => { fn(); watch(); }, { once: true });
  watch();
}

/** A row that holds controls, wrapping on a phone. */
export function row(parent, cls = '') {
  const r = el('div', { class: ('fig-row ' + cls).trim() });
  parent.append(r);
  return r;
}

/** A labelled group of buttons, one of them pressed at a time (aria-pressed). items: [{ value, text }]. */
export function chips(parent, { label = '', items = [], value = null, onChange = () => {} } = {}) {
  const box = parent.appendChild(el('div', { class: 'fig-chips', role: 'group', 'aria-label': label }, label && el('span', { class: 'fig-label' }, label))), buttons = new Map();
  const paint = (now) => { for (const [v, b] of buttons) b.setAttribute('aria-pressed', String(v === now)); };
  for (const it of items) { const b = box.appendChild(el('button', { type: 'button', class: 'fig-chip', onclick: () => { paint(it.value); onChange(it.value); } }, it.text)); buttons.set(it.value, b); }
  paint(value);
}

/** A switch (role=switch, aria-checked) with a visible label. */
export function toggle(parent, { label = '', onChange = () => {} } = {}) {
  let on = false;
  const b = parent.appendChild(el('button', { type: 'button', role: 'switch', class: 'fig-switch', 'aria-checked': 'false', onclick: () => { on = !on; b.setAttribute('aria-checked', String(on)); onChange(on); } },
    el('span', { class: 'fig-switch-knob', 'aria-hidden': 'true' }), el('span', { class: 'fig-switch-text' }, label)));
}

/** A labelled range input with its value shown beside it. `set(v)`: puts it there without a word. */
export function slider(parent, { label = '', min = 0, max = 1, step = 0.01, value = 0, format = String, onInput = () => {} } = {}) {
  const id = `fig-s-${Math.random().toString(36).slice(2, 9)}`, input = el('input', { id, type: 'range', min, max, step, value }), out = el('output', { for: id, class: 'fig-value' }, format(value));
  parent.append(el('div', { class: 'fig-slider' }, el('label', { for: id, class: 'fig-label' }, label), input, out));
  input.addEventListener('input', () => { out.textContent = format(+input.value); onInput(+input.value); });
  return { set(v) { input.value = v; out.textContent = format(+v); } };
}

/** A plain button. Returns the element. */
export function button(parent, { text = '', title = '', onClick = () => {} } = {}) {
  const b = el('button', { type: 'button', class: 'fig-button', title }, text);
  b.addEventListener('click', onClick);
  parent.append(b);
  return b;
}

/** A line of text, which screen readers hear when it changes, but where `heard` says no (one that changes all the time). */
export function readout(parent, cls = '', heard = true) {
  const node = parent.appendChild(el('p', { class: `fig-readout ${cls}`.trim(), 'aria-live': heard ? 'polite' : 'off' }));
  return { node, say: (t) => { if (node.textContent !== t) node.textContent = t; } };
}
