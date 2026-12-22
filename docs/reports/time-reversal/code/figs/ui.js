// ui.js — what every figure of the tutorial shares: elements, controls with 44 px targets, a canvas that follows its
// box and the screen's density, the page's colours (CSS custom properties, light and dark), and a frame loop that
// main.js starts and stops with the figure's visibility. No figure keeps state anywhere but in itself: no storage, no
// network.

export const SVG_NS = 'http://www.w3.org/2000/svg';

/** An HTML element: el('button', { class: 'x', onclick: f, 'aria-pressed': 'true' }, 'text', child, …). */
export function el(tag, attrs = {}, ...kids) {
  const n = document.createElement(tag);
  setAttrs(n, attrs);
  for (const k of kids.flat()) if (k != null && k !== false) n.append(k instanceof Node ? k : String(k));
  return n;
}

/** An SVG element, the same way: svg('line', { x1: 0, y1: 0, x2: 10, y2: 10, stroke: 'currentColor' }). */
export function svg(tag, attrs = {}, ...kids) {
  const n = document.createElementNS(SVG_NS, tag);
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
export function colors(node = document.documentElement) {
  const cs = getComputedStyle(node);
  const v = (name, dflt) => cs.getPropertyValue(name).trim() || dflt;
  return {
    fwd: v('--fwd', '#257de0'),      // copies that keep time's direction
    back: v('--back', '#f47230'),    // copies that turn time round
    third: v('--third', '#00b894'),  // a third role: the moments the two sides agree, the film, a highlight
    ink: v('--ink', '#191919'),      // primary text and strokes
    ink2: v('--ink-2', '#666666'),   // secondary text, axis labels
    grid: v('--grid', '#e7e7e7'),    // hairlines
    axis: v('--axis', '#c2c2c2'),    // baselines and axes
    surface: v('--surface', '#ffffff'), // what a figure is drawn on
    plane: v('--plane', '#f9f9f9'),  // the page behind it
    font: v('--font', 'system-ui, -apple-system, "Segoe UI", sans-serif'),
  };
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

/**
 * A canvas that fills the width of `parent`'s content box at the screen's density. Its height is `aspect` times its
 * width, held between `min` and `max` CSS px. `draw` is called again after every change of size.
 * Returns { canvas, g (the 2-D context, in CSS px), w, h (CSS px), dpr, redraw }.
 */
export function canvas(parent, { aspect = 0.5, min = 160, max = 560, label = '', draw = null } = {}) {
  const c = el('canvas', { role: 'img', 'aria-label': label, class: 'fig-canvas' });
  parent.append(c);
  const out = { canvas: c, g: c.getContext('2d'), w: 0, h: 0, dpr: 1, redraw: () => draw && draw(out) };
  // clientWidth counts the parent's padding too: a canvas that took it ran past a padded box (the seam's, in a
  // .fig-mount) by the padding. A box not yet in the page has no computed padding: 0 then.
  const inner = (p) => {
    const cs = getComputedStyle(p), pad = (v) => parseFloat(v) || 0;
    return p.clientWidth - pad(cs.paddingLeft) - pad(cs.paddingRight);
  };
  const fit = () => {
    const w = Math.max(1, Math.round(c.parentElement ? inner(c.parentElement) : 300));
    const h = Math.round(Math.max(min, Math.min(max, w * aspect)));
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    if (w === out.w && h === out.h && dpr === out.dpr) return;
    out.w = w; out.h = h; out.dpr = dpr;
    c.style.width = w + 'px'; c.style.height = h + 'px';
    c.width = Math.round(w * dpr); c.height = Math.round(h * dpr);
    out.g.setTransform(dpr, 0, 0, dpr, 0, 0);
    out.redraw();
  };
  // (fit sets the canvas's height, which changes the parent's: done inside the observer's own call, that change could
  // not be delivered in the same frame, and the browser reported "ResizeObserver loop completed …" as an error)
  if (typeof ResizeObserver === 'function') new ResizeObserver(() => requestAnimationFrame(fit)).observe(parent);
  // (a zoom that leaves the column at its cap changes the density and not the size: refit then too)
  onDensity(() => requestAnimationFrame(fit));
  fit();
  return out;
}

/** A row that holds controls, wrapping on a phone. */
export function row(parent, cls = '') {
  const r = el('div', { class: ('fig-row ' + cls).trim() });
  parent.append(r);
  return r;
}

/**
 * A labelled group of toggle buttons, one pressed at a time (aria-pressed). items: [{ value, text, title?, disabled?,
 * why? }]. A disabled item stays visible, grey, with `why` as its title (no dead press: the reason is on it).
 * Returns { node, get(), set(value, quiet), setItems(items), setDisabled(value, why|null) }.
 */
export function chips(parent, { label = '', items = [], value = null, onChange = () => {} } = {}) {
  const box = el('div', { class: 'fig-chips', role: 'group', 'aria-label': label });
  if (label) box.append(el('span', { class: 'fig-label' }, label));
  parent.append(box);
  let cur = value, buttons = new Map();
  const paint = () => { for (const [v, b] of buttons) b.setAttribute('aria-pressed', String(v === cur)); };
  const setItems = (list) => {
    for (const b of buttons.values()) b.remove();
    buttons = new Map();
    for (const it of list) {
      const b = el('button', { type: 'button', class: 'fig-chip', title: it.disabled ? (it.why || it.title || '') : (it.title || '') }, it.text ?? String(it.value));
      if (it.disabled) b.setAttribute('aria-disabled', 'true');
      b.addEventListener('click', () => {
        if (b.getAttribute('aria-disabled') === 'true') return;
        cur = it.value; paint(); onChange(cur);
      });
      buttons.set(it.value, b); box.append(b);
    }
    paint();
  };
  setItems(items);
  return {
    node: box,
    get: () => cur,
    set: (v, quiet = true) => { cur = v; paint(); if (!quiet) onChange(cur); },
    setItems,
    setDisabled: (v, why) => {
      const b = buttons.get(v); if (!b) return;
      if (why) { b.setAttribute('aria-disabled', 'true'); b.title = why; } else { b.removeAttribute('aria-disabled'); b.title = ''; }
    },
  };
}

/** A switch (role=switch, aria-checked) with a visible label. Returns { node, get(), set(on, quiet), disable(why|null) }. */
export function toggle(parent, { label = '', on = false, title = '', onChange = () => {} } = {}) {
  const b = el('button', { type: 'button', role: 'switch', class: 'fig-switch', 'aria-checked': String(on), title });
  b.append(el('span', { class: 'fig-switch-knob', 'aria-hidden': 'true' }), el('span', { class: 'fig-switch-text' }, label));
  parent.append(b);
  let cur = on;
  b.addEventListener('click', () => {
    if (b.getAttribute('aria-disabled') === 'true') return;
    cur = !cur; b.setAttribute('aria-checked', String(cur)); onChange(cur);
  });
  return {
    node: b,
    get: () => cur,
    set: (v, quiet = true) => { cur = !!v; b.setAttribute('aria-checked', String(cur)); if (!quiet) onChange(cur); },
    disable: (why) => { if (why) { b.setAttribute('aria-disabled', 'true'); b.title = why; } else { b.removeAttribute('aria-disabled'); b.title = title; } },
  };
}

/** A labelled range input with its value shown beside it. Returns { node, input, get(), set(v, quiet) }. */
export function slider(parent, { label = '', min = 0, max = 1, step = 0.01, value = 0, format = (x) => String(x), onInput = () => {} } = {}) {
  const id = 'fig-s-' + Math.random().toString(36).slice(2, 9);
  const wrap = el('div', { class: 'fig-slider' });
  const lab = el('label', { for: id, class: 'fig-label' }, label);
  const input = el('input', { id, type: 'range', min, max, step, value });
  const out = el('output', { for: id, class: 'fig-value' }, format(Number(value)));
  wrap.append(lab, input, out);
  parent.append(wrap);
  input.addEventListener('input', () => { const v = Number(input.value); out.textContent = format(v); onInput(v); });
  return {
    node: wrap, input,
    get: () => Number(input.value),
    set: (v, quiet = true) => { input.value = v; out.textContent = format(Number(v)); if (!quiet) onInput(Number(v)); },
  };
}

/** A plain button. Returns the element. */
export function button(parent, { text = '', title = '', onClick = () => {} } = {}) {
  const b = el('button', { type: 'button', class: 'fig-button', title }, text);
  b.addEventListener('click', onClick);
  parent.append(b);
  return b;
}

/** A line of text that screen readers hear when it changes (aria-live). Returns { node, say(text) }. */
export function readout(parent, cls = '') {
  const n = el('p', { class: ('fig-readout ' + cls).trim(), 'aria-live': 'polite' });
  parent.append(n);
  return { node: n, say: (t) => { n.textContent = t; } };
}

/**
 * A frame loop. step(dt, t) is called once per frame while it runs, with dt and t in seconds (dt held at most 0.1 s,
 * so a tab that comes back does not leap). Returns { start(), stop(), get running() }. main.js calls the figure's
 * start() and stop() as it comes into view and leaves it; a figure passes them on to its loop.
 */
export function frames(step) {
  let id = 0, last = 0, t = 0, on = false;
  const tick = (now) => {
    if (!on) return;
    const dt = last ? Math.min(0.1, (now - last) / 1000) : 1 / 60;
    last = now; t += dt;
    step(dt, t);
    id = requestAnimationFrame(tick);
  };
  return {
    start() { if (on) return; on = true; last = 0; id = requestAnimationFrame(tick); },
    stop() { on = false; cancelAnimationFrame(id); },
    get running() { return on; },
  };
}

/** x mod n into [0, n). */
export const mod = (x, n) => ((x % n) + n) % n;
/** The fractional part, into [0, 1). */
export const frac = (x) => x - Math.floor(x);
/** A number with at most `d` decimals, trailing zeros dropped, and a real minus sign. */
export function fmt(x, d = 2) {
  if (!Number.isFinite(x)) return String(x);
  let s = (Math.round(x * 10 ** d) / 10 ** d).toFixed(d);
  // Trailing zeros go only after a decimal point: fmt(10, 0) is "10", fmt(2.50) is "2.5", fmt(3.00) is "3".
  if (s.includes('.')) s = s.replace(/0+$/, '').replace(/\.$/, '');
  return s.replace(/^-/, '−');
}
/** A fraction of the period written as the card writes it: 0, ¼, ½, ¾, ⅓, ⅔, ⅙, … or k/m. */
export function part(k, m) {
  const g = (a, b) => (b ? g(b, a % b) : a);
  if (!k) return '0';
  const d = g(k, m), a = k / d, b = m / d;
  const nice = { '1/2': '½', '1/3': '⅓', '2/3': '⅔', '1/4': '¼', '3/4': '¾', '1/5': '⅕', '2/5': '⅖', '3/5': '⅗', '4/5': '⅘', '1/6': '⅙', '5/6': '⅚', '1/8': '⅛', '3/8': '⅜', '5/8': '⅝', '7/8': '⅞' };
  return nice[`${a}/${b}`] || `${a}/${b}`;
}
