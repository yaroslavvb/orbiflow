// layout.mjs — where things stand and whether they show. No layout is worked out: of the page's style sheet are read only
// what hides an element (display, visibility, pointer-events), what a finger may do on it (touch-action, by which the page
// tells a picture from a card), its background and the variables; a box is given by a rule, the same for every build. The
// page's two panes get the places the page gives them at the window's size, everything else a place by where it stands in
// the tree. So a difference of layout alone (a margin, a colour, a wrap) is in no log.
import { world } from './world.mjs';
import { looked } from './log.mjs';
import { fits, readSelector } from './selectors.mjs';
import { declarations, kebab } from './elements.mjs';

// ---------------------------------------------------------------------------------------------- the style sheet

let sheet = null;                    // the rules, by what their last part names: '#id', '.class', 'tag' or ''
const READ = /^(?:display|visibility|pointer-events|touch-action|background(?:-color)?|--.*)$/;

/** The next question reads the page's style sheet anew (a new page). */
export function forgetSheet() { sheet = null; styles.clear(); shows.clear(); keptFor = -1; }

/**
 * The blocks of a style sheet without comments, one after another: what stands before each brace, what in it, and the statements
 * that end before it with a semicolon and have no block (the last one has those after them all, and no head).
 */
export function blocksOf(css) {
  const out = [];
  for (let at = 0; ;) {
    const open = css.indexOf('{', at);
    if (open < 0) { out.push({ statements: css.slice(at), head: '', body: '' }); return out; }
    let depth = 1, end = open + 1;
    for (; depth && end < css.length; end++) depth += css[end] === '{' ? 1 : css[end] === '}' ? -1 : 0;
    const from = Math.max(at, css.lastIndexOf(';', open) + 1);
    out.push({ statements: css.slice(at, from), head: css.slice(from, open).trim(), body: css.slice(open + 1, end - 1) });
    at = end;
  }
}
function readSheet() {
  const css = world.document.getElementsByTagName('style').map((el) => el.textContent).join('\n').replace(/\/\*[^]*?\*\//g, '');
  sheet = new Map();
  let order = 0;
  const read = (part, conditions) => {
    for (const { head, body } of blocksOf(part)) {
      if (head.startsWith('@media')) read(body, [...conditions, head.slice(6).trim()]);
      else if (/^@(?:layer|container|supports(?! not))/.test(head)) read(body, conditions);
      else if (head && head[0] !== '@') rule(head, declarations(body).filter(([name]) => READ.test(name)), conditions);
    }
  };
  const rule = (head, kept, conditions) => {
    if (!kept.length) return;
    for (const selector of commaApart(head)) {
      let chain;
      try { [chain] = readSelector(selector); } catch { continue; }          // (as a browser: a rule it cannot read is no rule)
      const { key } = chain.at(-1);
      if (!sheet.has(key)) sheet.set(key, []);
      sheet.get(key).push({ chain, kept, conditions, weight: weightOf(selector), order: order++ });
    }
  };
  read(css, []);
}
function commaApart(head) {
  const out = [''];
  let depth = 0;
  for (const c of head) {
    depth += c === '(' || c === '[' ? 1 : c === ')' || c === ']' ? -1 : 0;
    if (c === ',' && !depth) out.push(''); else out[out.length - 1] += c;
  }
  return out.map((s) => s.trim()).filter(Boolean);
}
/** A selector's weight: ids, then classes, attributes and states, then tags. */
function weightOf(selector) {
  const s = selector.replace(/:where\([^)]*\)/g, ''), count = (pattern, of = s) => (of.match(pattern) || []).length;
  return count(/#[\w-]+/g) * 10000 + count(/\.[\w-]+|\[[^\]]*\]|:(?!:|not|is)[\w-]+/g) * 100
    + count(/[a-z][\w-]*/gi, s.replace(/[#.][\w-]+|\[[^\]]*\]|::?[\w-]+/g, ' '));
}

const styles = new Map(), shows = new Map();
let keptFor = -1;                    // the version of the tree that `styles` and `shows` are for
function freshen() {
  if (keptFor === world.version) return;
  keptFor = world.version;
  styles.clear();
  shows.clear();
}
/** What the sheet and the element's own style say of it: a Map of the declarations that hold. */
function styleFor(el) {
  freshen();
  if (styles.has(el)) return styles.get(el);
  if (!sheet) readSheet();
  const held = new Map();
  for (const key of [`#${el.id}`, ...el.classes_().map((c) => `.${c}`), el.localName.toLowerCase(), '']) {
    for (const r of sheet.get(key) || []) {
      if (!fits(el, r.chain) || !r.conditions.every(mediaHolds)) continue;
      for (const [name, value] of r.kept) {
        const was = held.get(name), { weight, order } = r;
        if (!was || weight > was.weight || (weight === was.weight && order > was.order)) held.set(name, { value, weight, order });
      }
    }
  }
  const style = new Map([...held].map(([name, { value }]) => [name, value]));
  if (el.attrs_.has('hidden') && !style.has('display')) style.set('display', 'none');
  if (el.attrs_.has('style')) for (const [name, value] of el.style_()) style.set(name, value);
  styles.set(el, style);
  return style;
}
/** In the document, and nothing over it is display: none or a closed <details>. */
export function isShown(el) {
  freshen();
  if (shows.has(el)) return shows.get(el);
  const { parentElement: up } = el;
  const shown = el.isConnected && styleFor(el).get('display') !== 'none'
    && (!up || (isShown(up) && !(up.localName === 'details' && !up.attrs_.has('open') && el.localName !== 'summary')));
  shows.set(el, shown);
  return shown;
}
/** A declaration that passes down the tree. */
function inherited(el, name, other) {
  for (let at = el; at?.nodeType === 1; at = at.parentNode) {
    const value = styleFor(at).get(name);
    if (value !== undefined && value !== 'inherit') return value;
  }
  return other;
}
/** Shown, and in sight: what a hand can press and the keyboard can reach. (A key of the row under the picture that is not offered keeps its place out of sight: page.css.) */
export const isSeen = (el) => isShown(el) && inherited(el, 'visibility', 'visible') !== 'hidden';
const VAR = /var\((--[\w-]+)(?:\s*,\s*([^()]*(?:\([^()]*\))?[^()]*))?\)/g;
function variable(el, name, depth = 0) {
  const value = inherited(el, name, '');
  return depth > 8 ? value : value.replace(VAR, (_, inner, other) => variable(el, inner, depth + 1) || (other || '').trim());
}

/**
 * A background of one colour as a browser tells it, and any other as clear. (Where the page is told no ground it lays the Clocks and
 * Draw on a plain canvas: their other painters need its colour. Until Thu 24 Dec 2026 it was told none here.)
 */
function backgroundOf(el) {
  const style = styleFor(el), fill = (text) => text.replace(VAR, (_, inner, other) => variable(el, inner) || (other || '').trim()).trim();
  const said = fill(style.get('background-color') ?? style.get('background') ?? ''), hex = /^#(?:([\da-f]{6})|([\da-f]{3}))$/i.exec(said);
  if (!hex) return /^rgba?\([^()]*\)$/.test(said) ? said : 'rgba(0, 0, 0, 0)';
  const n = parseInt(hex[1] ?? hex[2].replace(/./g, '$&$&'), 16);
  return `rgb(${n >> 16}, ${(n >> 8) & 255}, ${n & 255})`;
}

const FIXED = {
  visibility: 'visible', opacity: '1', position: 'static', 'z-index': 'auto', transform: 'none', filter: 'none', 'animation-name': 'none',
  'font-size': '16px', 'font-family': 'system-ui', 'font-weight': '400', 'font-style': 'normal', 'line-height': '20px',
};
function computed(el, name) {
  if (name.startsWith('--')) return variable(el, name);
  if (name === 'background-color') return backgroundOf(el);
  if (name === 'visibility') return inherited(el, name, 'visible');            // (the pane that is not in front is put out of sight by this, with all that stands in it)
  const said = styleFor(el).get(name);
  if (said) return said;
  if (name === 'display') return 'block';
  if (name === 'width' || name === 'height') return `${boxOf(el)[name === 'width' ? 2 : 3]}px`;
  if (name === 'color') return world.screen.dark ? 'rgb(230, 235, 240)' : 'rgb(20, 24, 30)';
  if (/color$/.test(name)) return 'rgba(0, 0, 0, 0)';
  if (/^(padding|margin|gap|row-gap|column-gap|border|top|left|right|bottom|inset|scroll)/.test(name)) return '0px';
  return FIXED[name] ?? '';
}
export function getComputedStyle(el) {
  looked('getComputedStyle');
  const ask = (name) => (el?.nodeType === 1 ? computed(el, name) : '');
  return new Proxy({ getPropertyValue: ask }, {
    get: (own, name) => own[name] ?? (typeof name === 'string' ? ask(name.startsWith('--') ? name : kebab(name)) : undefined),
  });
}

// ---------------------------------------------------------------------------------------------- the boxes

export class Rect {
  constructor(x = 0, y = 0, width = 0, height = 0) { Object.assign(this, { x, y, width, height }); }
  get left() { return this.x; }
  get top() { return this.y; }
  get right() { return this.x + this.width; }
  get bottom() { return this.y + this.height; }
  toJSON() { const { x, y, width, height, left, top, right, bottom } = this; return { x, y, width, height, left, top, right, bottom }; }
}

const HEAD = 56;                     // the height of the page's bar
const PANES = new Set(['slot-main', 'slot-small']), IN_PANE = /(^|\s)(stage|guest|labels|clocks)(\s|$)/;
function paneBox(id) {
  const { width: w, height: h } = world.screen, narrow = w < 700;
  if (id === 'slot-main') return narrow ? [8, 96, w - 16, Math.round(h * 0.5)] : [0, HEAD, w, h - HEAD];
  return narrow ? [8, Math.round(h * 0.5) + 150, w - 16, Math.round(h * 0.22)] : [w - 336, h - 256, 320, 240];
}
/** Where an element stands in the window: [x, y, width, height]; nothing where it does not show. */
export function boxOf(el) {
  const { width: w, height: h, dpr } = world.screen, { document } = world;
  if (el === document.documentElement || el === document.body) return [0, 0, w, h];
  if (el.nodeType !== 1 || !isShown(el)) return [0, 0, 0, 0];
  if (el.id === 'work' || el.id === 'win' || el.localName === 'main') return [0, HEAD, w, h - HEAD];
  if (PANES.has(el.id)) return paneBox(el.id);
  let depth = 0, pane = null;
  for (let up = el.parentElement; up; up = up.parentElement) { depth++; if (!pane && PANES.has(up.id)) pane = up.id; }
  if (pane && (el.localName === 'canvas' || IN_PANE.test(el.attrs_.get('class') || ''))) return paneBox(pane);
  const place = el.parentElement ? el.parentElement.children.indexOf(el) : 0;
  if (el.localName === 'input' && el.attrs_.get('type') === 'range') {
    return [20 + (place * 60) % Math.max(60, w - 220), 80 + (depth * 23) % Math.max(60, h - 120), 160, 24];
  }
  if (el.localName === 'canvas') return [20, 20, Math.max(1, Math.round(el.width / dpr)), Math.max(1, Math.round(el.height / dpr))];
  if (/^(div|section|aside|header|nav|ul|ol|p|dl|footer|article)$/.test(el.localName)) {
    const tall = 44 + Math.min(300, el.childNodes.length * 9);
    return [12, 40 + (depth * 31 + place * 7) % Math.max(60, h - 200), Math.min(w - 24, 280), tall];
  }
  return [12 + (place * 46) % Math.max(60, w - 80), 12 + (depth * 17) % Math.max(60, h - 60), 40, 32];
}

const TOUCHED = /^(p2|c2|c3|unfc|zipc|drawing)$/;
/** What a hand touches at a place: the canvas of a pane that is in front there and takes the pointer, or the page. */
export function under(x, y) {
  for (const el of world.document.all_().reverse()) {
    if (el.localName !== 'canvas' || !TOUCHED.test(el.id) || !isShown(el)) continue;
    if (inherited(el, 'pointer-events', 'auto') === 'none' || inherited(el, 'visibility', 'visible') === 'hidden') continue;
    const [left, top, w, h] = boxOf(el);
    if (x >= left && x < left + w && y >= top && y < top + h) return el;
  }
  return world.document.body;
}

// ---------------------------------------------------------------------------------------------- media queries

const LENGTH = /^(?:(min|max)-)?(?:device-)?(width|height)\s*(?::|(<=|>=|<|>))\s*([\d.]+)(px|em|rem)?$/;
const HOLDS = { '>=': (a, b) => a >= b, '<=': (a, b) => a <= b, '>': (a, b) => a > b, '<': (a, b) => a < b, '=': (a, b) => a === b };
const FEATURES = {
  orientation: (s) => (s.width >= s.height ? 'landscape' : 'portrait'),
  'prefers-reduced-motion': (s) => (s.still ? 'reduce' : 'no-preference'),
  'prefers-color-scheme': (s) => (s.dark ? 'dark' : 'light'),
  hover: (s) => (s.touch ? 'none' : 'hover'),
  pointer: (s) => (s.touch ? 'coarse' : 'fine'),
  'display-mode': () => 'browser',
};
function featureHolds(feature) {
  const { screen } = world;
  let m = LENGTH.exec(feature);
  if (m) {
    const [, least, side, sign, n, unit] = m, asked = Number(n) * (/em$/.test(unit) ? 16 : 1);
    return HOLDS[sign ?? { min: '>=', max: '<=' }[least] ?? '='](screen[side], asked);
  }
  if ((m = /^(?:(min|max)-)?resolution\s*:\s*([\d.]+)(dppx|dpi)$/.exec(feature))) {
    const asked = Number(m[2]) / (m[3] === 'dpi' ? 96 : 1);
    return m[1] === 'min' ? screen.dpr >= asked : m[1] === 'max' ? screen.dpr <= asked : screen.dpr === asked;
  }
  if ((m = /^(min|max)-aspect-ratio\s*:\s*(\d+)\s*\/\s*(\d+)$/.exec(feature))) {
    const have = screen.width / screen.height, asked = m[2] / m[3];
    return m[1] === 'min' ? have >= asked : have <= asked;
  }
  m = /^(?:any-)?([\w-]+)(?:\s*:\s*([\w-]+))?$/.exec(feature);
  const have = m && FEATURES[m[1]]?.(screen);
  return !!have && (m[2] ? have === m[2] : have !== 'none');
}
/** Whether a media query holds on the screen of now; a feature the stand-in does not know does not. */
export function mediaHolds(query) {
  return String(query).split(',').some((one) => {
    const not = /^\s*not\b/.test(one), body = one.trim().replace(/^not\s+/, '').replace(/^(only\s+)?(screen|all)\s*(and\s*)?/, '');
    if (/^print\b/.test(body)) return not;
    const features = body ? body.split(/\)\s*and\s*\(/).map((f) => f.replace(/^\(|\)$/g, '').trim()) : [];
    return features.every(featureHolds) !== not;
  });
}
