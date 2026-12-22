// elements.mjs — the elements of the document, each with what the page uses of it: attributes, classes, styles and data-,
// what is written into it, where it stands, and the few kinds that do more (an input, a canvas, a dialog, a template).
import { world } from './world.mjs';
import { hex, looked, nameOf, say, text } from './log.mjs';
import { Event, EventTarget, HANDLED, PointerEvent, ToggleEvent, giveHandlers, tell } from './events.mjs';
import { RANK, putTask } from './clock.mjs';
import { fits, matches, readSelector } from './selectors.mjs';
import { DocumentFragment, Node, Text, changed, withChildren } from './nodes.mjs';
import { htmlOf, parseHtml } from './html.mjs';
import { Rect, boxOf, isShown } from './layout.mjs';
import { canFocus, moveFocus, press } from './presses.mjs';
import { contextOf } from './canvas.mjs';

export const kebab = (name) => name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
const camel = (name) => name.replace(/-([a-z])/g, (_, c) => c.toUpperCase());

/** The declarations of a style, "a: b; c: d", as pairs; a semicolon in quotes or brackets ends none. */
export function declarations(css) {
  const out = [];
  let from = 0, depth = 0, quote = '';
  for (let i = 0; i <= css.length; i++) {
    const c = css[i];
    if (quote && c !== undefined) { if (c === quote) quote = ''; continue; }
    if (c === '"' || c === "'") quote = c;
    else if (c === '(') depth++;
    else if (c === ')') depth--;
    else if (c === undefined || (c === ';' && !depth)) { out.push(css.slice(from, i)); from = i + 1; }
  }
  return out.map((d) => /^\s*([^:]+?)\s*:([^]*)$/.exec(d)).filter(Boolean)
    .map(([, name, value]) => [name, value.replace(/!important\s*$/, '').trim()]);
}

class DOMTokenList {
  constructor(el) { this.el_ = el; }
  now_() { return this.el_.classes_(); }
  put_(list) { this.el_.attribute_('class', list.join(' ')); }
  said_(how, words) { say(`class ${nameOf(this.el_)} ${how} ${words.join(' ')}`); }
  add(...names) { this.said_('add', names); this.put_([...new Set([...this.now_(), ...names])]); }
  remove(...names) {
    this.said_('remove', names);
    if (this.el_.attrs_.has('class')) this.put_(this.now_().filter((n) => !names.includes(n)));
  }
  toggle(name, on) {
    this.said_('toggle', on === undefined ? [name] : [name, on]);
    const has = this.now_().includes(name), want = on === undefined ? !has : !!on;
    if (want !== has) this.put_(want ? [...this.now_(), name] : this.now_().filter((n) => n !== name));
    return want;
  }
  replace(name, other) {
    this.said_('replace', [name, other]);
    if (!this.now_().includes(name)) return false;
    this.put_(this.now_().map((n) => (n === name ? other : n)));
    return true;
  }
  contains(name) { return this.now_().includes(name); }
  item(i) { return this.now_()[i] || null; }
  forEach(fn) { this.now_().forEach(fn); }
  get length() { return this.now_().length; }
  get value() { return this.el_.attrs_.get('class') || ''; }
  set value(v) { this.el_.className = v; }
  [Symbol.iterator]() { return this.now_()[Symbol.iterator](); }
  toString() { return this.value; }
}
export { DOMTokenList };

/** An element's own style, el.style: what is written into it is the attribute too. */
function styleOf(el) {
  const now = () => el.style_();
  const write = (name, value) => {
    if (value === '' || value === null || value === undefined) now().delete(name); else now().set(name, String(value));
    kept();
  };
  const kept = () => {
    if (now().size) el.attrs_.set('style', cssOf(now())); else el.attrs_.delete('style');
    changed({ type: 'attributes', target: el, attributeName: 'style' });
  };
  const methods = {
    setProperty(name, value, priority) {
      say(`style ${nameOf(el)} setProperty ${[name, value, ...(priority === undefined ? [] : [priority])].map(text).join(' ')}`);
      write(name, value);
    },
    removeProperty(name) {
      say(`style ${nameOf(el)} removeProperty ${text(name)}`);
      const was = now().get(name) || '';
      write(name, '');
      return was;
    },
    getPropertyValue: (name) => now().get(name) || '',
    getPropertyPriority: () => '',
    item: (i) => [...now().keys()][i] || '',
  };
  return new Proxy(methods, {
    has: (_, name) => typeof name === 'string',
    get: (_, name) => {
      if (typeof name !== 'string') return undefined;
      if (name in methods) return methods[name];
      if (name === 'cssText') return cssOf(now());
      return name === 'length' ? now().size : now().get(kebab(name)) || '';
    },
    set: (_, name, value) => {
      say(`style ${nameOf(el)} ${String(name)} = ${text(value)}`);
      if (name !== 'cssText') { write(kebab(String(name)), value); return true; }
      now().clear();
      for (const [k, v] of declarations(String(value))) now().set(k, v);
      kept();
      return true;
    },
  });
}
const cssOf = (map) => [...map].map(([name, value]) => `${name}: ${value};`).join(' ');

/** An element's data- attributes as el.dataset. */
function dataOf(el) {
  const attribute = (name) => `data-${kebab(String(name))}`;
  return new Proxy({}, {
    has: (_, name) => el.attrs_.has(attribute(name)),
    get: (_, name) => (typeof name === 'string' ? el.attrs_.get(attribute(name)) : undefined),
    set: (_, name, value) => {
      say(`data ${nameOf(el)} ${String(name)} = ${text(String(value))}`);
      el.attribute_(attribute(name), value);
      return true;
    },
    deleteProperty: (_, name) => {
      say(`data ${nameOf(el)} without ${String(name)}`);
      el.noAttribute_(attribute(name));
      return true;
    },
    ownKeys: () => [...el.attrs_.keys()].filter((k) => k.startsWith('data-')).map((k) => camel(k.slice(5))),
    getOwnPropertyDescriptor: (_, name) => (el.attrs_.has(attribute(name))
      ? { value: el.attrs_.get(attribute(name)), enumerable: true, configurable: true, writable: true } : undefined),
  });
}

/**
 * An animation that a script asks for: its time is the page's, and it ends when that has come. What it does to the element is not
 * worked out.
 */
export class Animation extends EventTarget {
  constructor(el, how) {
    super();
    const { duration = 0, delay = 0, iterations = 1 } = typeof how === 'object' && how ? how : { duration: how };
    Object.assign(this, { id: '', effect: null, playState: 'running', el_: el, from_: world.now, long_: (Number(duration) || 0) * iterations + delay });
    this.finished = new Promise((done) => { this.done_ = done; });
    this.wait_();
  }
  wait_() {
    if (!Number.isFinite(this.long_)) return;
    putTask(() => {
      if (this.playState !== 'running') return;
      if (this.currentTime < this.long_) this.wait_(); else this.end_();
    }, RANK.task, this.from_ + this.long_);
  }
  end_() { this.playState = 'finished'; this.done_(this); tell(this, new Event('finish')); }
  get currentTime() { return this.playState === 'idle' ? null : Math.min(this.long_, world.now - this.from_); }
  set currentTime(v) { say(`animation of ${nameOf(this.el_)} at ${v}`); this.from_ = world.now - v; this.wait_(); }
  finish() {
    say(`animation of ${nameOf(this.el_)} finishes`);
    if (this.playState !== 'running') return;
    this.from_ = world.now - this.long_;
    this.end_();
  }
  cancel() {
    say(`animation of ${nameOf(this.el_)} cancelled`);
    const was = this.playState;
    this.playState = 'idle';
    if (was === 'running') putTask(() => tell(this, new Event('cancel')));
  }
}
giveHandlers(Animation.prototype, ['finish', 'cancel']);

/** Which pointer is held by which element (setPointerCapture). */
export const captured = new Map();

export class Element extends withChildren(Node) {
  constructor(localName, isSvg = false) { super(); this.localName = localName; this.isSvg_ = isSvg; this.attrs_ = new Map(); }
  get nodeType() { return 1; }
  get tagName() { return this.isSvg_ ? this.localName : this.localName.toUpperCase(); }
  get nodeName() { return this.tagName; }
  get namespaceURI() { return this.isSvg_ ? 'http://www.w3.org/2000/svg' : 'http://www.w3.org/1999/xhtml'; }
  copy_() {
    const copy = createElement(this.localName, this.isSvg_);
    for (const [k, v] of this.attrs_) copy.attrs_.set(k, v);
    return copy;
  }

  // attributes; the ones with a trailing _ are silent
  attribute_(name, value) {
    this.attrs_.set(name, String(value));
    if (name === 'style') this.ownStyle_ = null;
    changed({ type: 'attributes', target: this, attributeName: name });
  }
  noAttribute_(name) {
    if (!this.attrs_.delete(name)) return;
    if (name === 'style') this.ownStyle_ = null;
    changed({ type: 'attributes', target: this, attributeName: name });
  }
  classes_() {
    const words = this.attrs_.get('class');
    if (this.classesOf_ !== words) { this.classesOf_ = words; this.classList_ = words ? words.split(/\s+/).filter(Boolean) : []; }
    return this.classList_ || [];
  }
  style_() { return (this.ownStyle_ ||= new Map(declarations(this.attrs_.get('style') || ''))); }
  box_() { return boxOf(this); }
  setAttribute(name, value) { say(`setAttribute ${nameOf(this)} ${text(name)} ${text(value)}`); this.attribute_(name, value); }
  setAttributeNS(ns, name, value) {
    say(`setAttributeNS ${nameOf(this)} ${text(ns)} ${text(name)} ${text(value)}`);
    this.attribute_(name, value);
  }
  removeAttribute(name) { say(`removeAttribute ${nameOf(this)} ${text(name)}`); this.noAttribute_(name); }
  toggleAttribute(name, on) {
    say(`toggleAttribute ${nameOf(this)} ${text(name)}${on === undefined ? '' : ` ${on}`}`);
    const want = on === undefined ? !this.attrs_.has(name) : !!on;
    if (want && !this.attrs_.has(name)) this.attribute_(name, '');
    if (!want) this.noAttribute_(name);
    return want;
  }
  getAttribute(name) { looked(`getAttribute ${name}`); return this.attrs_.get(name) ?? null; }
  hasAttribute(name) { looked(`hasAttribute ${name}`); return this.attrs_.has(name); }
  getAttributeNames() { return [...this.attrs_.keys()]; }
  get attributes() { return [...this.attrs_].map(([name, value]) => ({ name, value })); }
  get id() { return this.attrs_.get('id') || ''; }
  set id(v) { say(`set ${nameOf(this)}.id = ${text(v)}`); this.attribute_('id', v); }
  get className() { const v = this.attrs_.get('class') || ''; return this.isSvg_ ? { baseVal: v } : v; }
  set className(v) { say(`set ${nameOf(this)}.className = ${text(v)}`); this.attribute_('class', v); }
  get classList() { return (this.tokens_ ||= new DOMTokenList(this)); }
  get dataset() { return (this.data_ ||= dataOf(this)); }
  get style() { return (this.styleProxy_ ||= styleOf(this)); }
  set style(css) { this.style.cssText = css; }

  // its place among others
  get nextElementSibling() { return this.neighbour_(1); }
  get previousElementSibling() { return this.neighbour_(-1); }
  neighbour_(d) { const all = this.parentNode?.children; return (all && all[all.indexOf(this) + d]) || null; }
  matches(selector) { looked(`matches ${selector}`); return matches(this, selector); }
  closest(selector) {
    looked(`closest ${selector}`);
    const chains = readSelector(selector);
    for (let at = this; at?.nodeType === 1; at = at.parentNode) if (chains.some((c) => fits(at, c))) return at;
    return null;
  }
  before(...list) { say(`before ${nameOf(this)} ${list.map(text).join(' ')}`); this.insert_('beforebegin', this.nodes_(list)); }
  after(...list) { say(`after ${nameOf(this)} ${list.map(text).join(' ')}`); this.insert_('afterend', this.nodes_(list)); }
  replaceWith(...list) {
    say(`replaceWith ${nameOf(this)} ${list.map(text).join(' ')}`);
    if (!this.parentNode) return;
    this.insert_('beforebegin', this.nodes_(list));
    this.parentNode.take_(this);
  }
  remove() { say(`remove ${nameOf(this)}`); if (this.parentNode) this.parentNode.take_(this); }
  insert_(where, nodes) {
    const { parentNode, firstChild, nextSibling } = this;
    const [holder, before] = {
      beforebegin: [parentNode, this], afterbegin: [this, firstChild], beforeend: [this, null], afterend: [parentNode, nextSibling],
    }[where.toLowerCase()];
    for (const node of nodes) holder.put_(node, before);
  }

  // HTML written into it
  get inside_() { return this.localName === 'template' ? this.content : this; }
  get innerHTML() { return this.inside_.childNodes.map(htmlOf).join(''); }
  set innerHTML(v) {
    say(`set ${nameOf(this)}.innerHTML = ${text(String(v))}`);
    this.inside_.empty_();
    this.inside_.put_(parseHtml(String(v), this.isSvg_));
  }
  get outerHTML() { return htmlOf(this); }
  set outerHTML(v) {
    say(`set ${nameOf(this)}.outerHTML = ${text(String(v))}`);
    if (!this.parentNode) return;
    this.insert_('beforebegin', [...parseHtml(String(v), this.isSvg_).childNodes]);
    this.parentNode.take_(this);
  }
  insertAdjacentHTML(where, v) {
    say(`insertAdjacentHTML ${nameOf(this)} ${text(where)} ${text(v)}`);
    this.insert_(where, [...parseHtml(String(v), this.isSvg_).childNodes]);
  }
  insertAdjacentElement(where, el) {
    say(`insertAdjacentElement ${nameOf(this)} ${text(where)} ${text(el)}`);
    this.insert_(where, [el]);
    return el;
  }
  insertAdjacentText(where, v) {
    say(`insertAdjacentText ${nameOf(this)} ${text(where)} ${text(v)}`);
    this.insert_(where, [new Text(v)]);
  }

  // where it stands (layout.mjs); a scroll is kept and moves nothing
  getBoundingClientRect() { looked(`getBoundingClientRect ${nameOf(this)}`); return new Rect(...boxOf(this)); }
  getClientRects() { return isShown(this) ? [new Rect(...boxOf(this))] : []; }
  get clientWidth() { return Math.round(boxOf(this)[2]); }
  get clientHeight() { return Math.round(boxOf(this)[3]); }
  get scrollWidth() { return this.clientWidth; }
  get scrollHeight() { return this.clientHeight; }
  get clientLeft() { return 0; }
  get clientTop() { return 0; }
  get scrollTop() { return this.scrolled_?.[1] || 0; }
  set scrollTop(v) { say(`set ${nameOf(this)}.scrollTop = ${v}`); this.scrolled_ = [this.scrollLeft, +v || 0]; }
  get scrollLeft() { return this.scrolled_?.[0] || 0; }
  set scrollLeft(v) { say(`set ${nameOf(this)}.scrollLeft = ${v}`); this.scrolled_ = [+v || 0, this.scrollTop]; }

  setPointerCapture(id) {
    say(`setPointerCapture ${nameOf(this)} ${id}`);
    captured.set(id, this);
    tell(this, new PointerEvent('gotpointercapture', { bubbles: true, pointerId: id }));
  }
  hasPointerCapture(id) { return captured.get(id) === this; }
  releasePointerCapture(id) {
    say(`releasePointerCapture ${nameOf(this)} ${id}`);
    if (captured.get(id) !== this) return;
    captured.delete(id);
    tell(this, new PointerEvent('lostpointercapture', { bubbles: true, pointerId: id }));
  }
  requestFullscreen(o) {
    say(`requestFullscreen ${nameOf(this)} ${o ? text(o) : ''}`);
    return Promise.resolve().then(() => { world.document.full_ = this; tell(this, new Event('fullscreenchange', { bubbles: true })); });
  }
  animate(...a) { say(`animate ${nameOf(this)} ${a.map(text).join(' ')}`); return new Animation(this, a[1]); }
  getAnimations() { return []; }
}
// (asked for, and nothing happens but the line)
for (const method of ['scrollIntoView', 'scrollTo', 'scrollBy']) {
  Element.prototype[method] = function (...a) { say(`${method} ${nameOf(this)} ${a.map(text).join(' ')}`); };
}
giveHandlers(Element.prototype, HANDLED);

export class HTMLElement extends Element {
  get innerText() { return this.textContent; }
  set innerText(v) { say(`set ${nameOf(this)}.innerText = ${text(v)}`); this.words_(v); }
  get offsetWidth() { return Math.round(boxOf(this)[2]); }
  get offsetHeight() { return Math.round(boxOf(this)[3]); }
  get offsetLeft() { return Math.round(boxOf(this)[0]); }
  get offsetTop() { return Math.round(boxOf(this)[1]); }
  get offsetParent() { const { body } = world.document; return this !== body && isShown(this) ? body : null; }
  focus(o) {
    say(`focus ${nameOf(this)} ${o ? text(o) : ''}`);
    if (canFocus(this) && world.document.activeElement !== this) moveFocus(this);
  }
  blur() { say(`blur ${nameOf(this)}`); if (world.document.active_ === this) moveFocus(null); }
  click() { say(`click ${nameOf(this)}`); press(this, { byScript: true }); }
  showPopover() { say(`showPopover ${nameOf(this)}`); }
  hidePopover() { say(`hidePopover ${nameOf(this)}`); }
}
export class SVGElement extends Element {
  getBBox() { return { x: 0, y: 0, width: 24, height: 24 }; }
  getTotalLength() { return 100; }
  getPointAtLength(l) { return { x: l, y: 0 }; }
  get ownerSVGElement() { return this.parentElement?.closest('svg') ?? null; }
  get viewBox() { return { baseVal: this.getBBox() }; }
  focus() {}
  blur() {}
}

export class HTMLInputElement extends HTMLElement {
  /** A range's value is held between its ends and on its steps. */
  held_(v) {
    if (this.attrs_.get('type') !== 'range') return String(v);
    const number = (name, other) => { const x = parseFloat(this.attrs_.get(name)); return Number.isFinite(x) ? x : other; };
    const min = number('min', 0), max = Math.max(min, number('max', 100));
    const step = this.attrs_.get('step') === 'any' ? 0 : number('step', 1);
    let x = parseFloat(v);
    x = Math.min(max, Math.max(min, Number.isFinite(x) ? x : (min + max) / 2));
    if (step > 0) x = min + Math.round((x - min) / step) * step;
    if (step > 0 && x > max + 1e-9) x -= step;
    return String(Number(x.toFixed(10)));
  }
  get value() { return this.held_(this.value_ ?? this.defaultValue); }
  set value(v) { say(`set ${nameOf(this)}.value = ${text(v)}`); this.value_ = String(v); }
  get defaultValue() { return this.attrs_.get('value') || ''; }
  get valueAsNumber() { return parseFloat(this.value); }
  set valueAsNumber(v) { this.value = v; }
  get checked() { return this.checked_ ?? this.attrs_.has('checked'); }
  set checked(v) { say(`set ${nameOf(this)}.checked = ${v}`); this.checked_ = !!v; }
  get selectionStart() { return this.selection_?.[0] ?? this.value.length; }
  set selectionStart(v) { this.selection_ = [v, this.selectionEnd]; }
  get selectionEnd() { return this.selection_?.[1] ?? this.value.length; }
  set selectionEnd(v) { this.selection_ = [this.selectionStart, v]; }
  setSelectionRange(a, b) { say(`setSelectionRange ${nameOf(this)} ${a} ${b}`); this.selection_ = [a, b]; }
  select() { say(`select ${nameOf(this)}`); this.selection_ = [0, this.value.length]; }
  get list() { return world.document.getElementById(this.attrs_.get('list')); }
  get labels() { return world.document.all_().filter((el) => el.localName === 'label' && el.attrs_.get('for') === this.id); }
  setCustomValidity() {}
  checkValidity() { return true; }
}
export class HTMLCanvasElement extends HTMLElement {
  get width() { return this.width_ ?? (Number(this.attrs_.get('width')) || 300); }
  set width(v) { this.sized_('width', v); }
  get height() { return this.height_ ?? (Number(this.attrs_.get('height')) || 150); }
  set height(v) { this.sized_('height', v); }
  sized_(side, v) {
    say(`set ${nameOf(this)}.${side} = ${v}`);
    this[`${side}_`] = Math.max(0, Math.floor(+v || 0));
    this.context_?.sized_();
  }
  getContext(kind, o) { say(`context ${nameOf(this)} ${kind} ${o ? text(o) : ''}`); return contextOf(this, kind, o); }
  /** Its picture, as an address or a file: what it was told until now stands for it. */
  toDataURL(...how) { say(`toDataURL ${nameOf(this)} ${how.map(text).join(' ')}`); return `data:image/png;base64,${hex(this.hash_())}`; }
  toBlob(fn, ...how) {
    say(`toBlob ${nameOf(this)} ${how.map(text).join(' ')}`);
    const picture = `png ${hex(this.hash_())}`;
    putTask(() => fn(new world.window.Blob([picture])));
  }
  /** What a canvas is as another's picture: its size, and all it was ever told. */
  hash_() { return this.context_ ? this.context_.tally_.hash_() : 0; }
}
export class HTMLImageElement extends HTMLElement {
  get src() { return this.attrs_.get('src') || ''; }
  /** A picture that the address holds is there; one from elsewhere fails, as without a network. */
  set src(v) {
    say(`set ${nameOf(this)}.src = ${text(v)}`);
    this.attribute_('src', v);
    putTask(() => tell(this, new Event(/^(?:data|blob):/.test(v) ? 'load' : 'error')));
  }
  get complete() { return true; }
  get naturalWidth() { return 32; }
  get naturalHeight() { return 32; }
  decode() { return Promise.resolve(); }
}
export class HTMLOutputElement extends HTMLElement {
  get value() { return this.textContent; }
  set value(v) { say(`set ${nameOf(this)}.value = ${text(v)}`); this.words_(v); }
}
export class HTMLSelectElement extends HTMLElement { get options() { return this.all_().filter((el) => el.localName === 'option'); } }
export class HTMLTemplateElement extends HTMLElement { get content() { return (this.content_ ||= new DocumentFragment()); } }
export class HTMLDetailsElement extends HTMLElement {
  get open() { return this.attrs_.has('open'); }
  set open(v) {
    say(`set ${nameOf(this)}.open = ${v}`);
    if (!!v === this.open) return;
    if (v) this.attribute_('open', ''); else this.noAttribute_('open');
    const [oldState, newState] = v ? ['closed', 'open'] : ['open', 'closed'];
    putTask(() => tell(this, new ToggleEvent('toggle', { oldState, newState })));
  }
}
export class HTMLDialogElement extends HTMLElement {
  get open() { return this.attrs_.has('open'); }
  set open(v) { say(`set ${nameOf(this)}.open = ${v}`); if (v) this.attribute_('open', ''); else this.noAttribute_('open'); }
  show() { say(`show ${nameOf(this)}`); this.attribute_('open', ''); }
  showModal() { say(`showModal ${nameOf(this)}`); this.attribute_('open', ''); }
  close() {
    say(`close ${nameOf(this)}`);
    if (!this.open) return;
    this.noAttribute_('open');
    putTask(() => tell(this, new Event('close')));
  }
}
export class HTMLButtonElement extends HTMLElement {}
export class HTMLLabelElement extends HTMLElement {}
export class HTMLAnchorElement extends HTMLElement {}
export class HTMLScriptElement extends HTMLElement {}
export class HTMLStyleElement extends HTMLElement {}
export class HTMLLinkElement extends HTMLElement {}
export class HTMLTextAreaElement extends HTMLElement {}
export class HTMLOptionElement extends HTMLElement {}

const KINDS = {
  a: HTMLAnchorElement, button: HTMLButtonElement, canvas: HTMLCanvasElement, details: HTMLDetailsElement, dialog: HTMLDialogElement,
  img: HTMLImageElement, input: HTMLInputElement, label: HTMLLabelElement, link: HTMLLinkElement, option: HTMLOptionElement,
  output: HTMLOutputElement, script: HTMLScriptElement, select: HTMLSelectElement, style: HTMLStyleElement,
  template: HTMLTemplateElement, textarea: HTMLTextAreaElement,
};
export const createElement = (name, isSvg = false) => (isSvg ? new SVGElement(name, true) : new (KINDS[name] || HTMLElement)(name));

// ---------------------------------------------------------------------------------------------- members that are attributes

/** Members of an element that read and write an attribute of it: `read` makes the attribute's words the member's value. */
function reflect(proto, member, attribute, read, isTruth = false) {
  if (Object.getOwnPropertyDescriptor(proto, member)) return;
  Object.defineProperty(proto, member, {
    configurable: true,
    get() { return read(this.attrs_.get(attribute), this); },
    set(v) {
      say(`set ${nameOf(this)}.${member} = ${text(v)}`);
      if (isTruth ? !v : v === null) this.noAttribute_(attribute); else this.attribute_(attribute, isTruth ? '' : v);
    },
  });
}
const words = (v) => v ?? '';
for (const m of `title name type href alt placeholder lang dir rel as download target min max step autocomplete media src draggable accept
  pattern value popover slot nonce crossOrigin content label kind inputMode enterKeyHint accessKey contentEditable`.split(/\s+/)) {
  reflect(HTMLElement.prototype, m, m.toLowerCase(), words);
}
reflect(HTMLElement.prototype, 'htmlFor', 'for', words);
for (const m of ['hidden', 'disabled', 'readOnly', 'required', 'multiple', 'autofocus', 'inert', 'selected', 'noValidate']) {
  reflect(HTMLElement.prototype, m, m.toLowerCase(), (v) => v !== undefined, true);
}
for (const m of ['maxLength', 'size', 'colSpan']) reflect(HTMLElement.prototype, m, m.toLowerCase(), (v) => Number(v ?? 0));
reflect(HTMLElement.prototype, 'tabIndex', 'tabindex', (v, el) => (v === undefined ? (canFocus(el) ? 0 : -1) : Number(v)));
for (const m of `Label Pressed Checked Expanded Selected Hidden Disabled Live ValueText ValueNow ValueMin ValueMax Current Controls
  Haspopup`.split(/\s+/)) reflect(Element.prototype, `aria${m}`, `aria-${m.toLowerCase()}`, (v) => v ?? null);
reflect(Element.prototype, 'role', 'role', (v) => v ?? null);
