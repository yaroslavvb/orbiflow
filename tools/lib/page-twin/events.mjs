// events.mjs — events and what listens for them: the way down to the target and up again, as the DOM has it; and an error
// that a listener, a timer or a frame lets out, told to the window and written into the log.
import { world } from './world.mjs';
import { SCRIPT, json, log, nameOf, say, text } from './log.mjs';

const STOPPED = 1, STOPPED_NOW = 2;        // an event's stopped_: no other target hears it; no other listener does

export class Event {
  constructor(type, o = {}) {
    this.type = String(type);
    this.bubbles = !!o.bubbles;
    this.cancelable = !!o.cancelable;
    this.composed = !!o.composed;
    this.defaultPrevented = false;
    this.target = this.currentTarget = null;
    this.eventPhase = 0;
    this.timeStamp = world.now;
    this.isTrusted = false;
    this.stopped_ = 0;
    this.path_ = [];
    this.passive_ = false;
  }
  preventDefault() { if (this.cancelable && !this.passive_) this.defaultPrevented = true; }
  stopPropagation() { this.stopped_ |= STOPPED; }
  stopImmediatePropagation() { this.stopped_ |= STOPPED | STOPPED_NOW; }
  composedPath() { return [...this.path_]; }
  get returnValue() { return !this.defaultPrevented; }
  get srcElement() { return this.target; }
  get cancelBubble() { return !!(this.stopped_ & STOPPED); }
  set cancelBubble(v) { if (v) this.stopPropagation(); }
}

/** A kind of event: `Base` with members of its own and their values where none is given. */
const kind = (Base, members) => class extends Base {
  constructor(type, o = {}) {
    super(type, o);
    for (const k of Object.keys(members)) this[k] = o && o[k] !== undefined ? o[k] : members[k];
  }
};
const KEYS_DOWN = { ctrlKey: false, shiftKey: false, altKey: false, metaKey: false };
const isDown = (ev, key) => !!ev[`${String(key).toLowerCase().replace('control', 'ctrl')}Key`];

export const UIEvent = kind(Event, { detail: 0, view: null });
const WhereEvent = kind(UIEvent, {
  clientX: 0, clientY: 0, screenX: 0, screenY: 0, button: 0, buttons: 0, relatedTarget: null, movementX: 0, movementY: 0, ...KEYS_DOWN,
});
export class MouseEvent extends WhereEvent {
  get x() { return this.clientX; }
  get y() { return this.clientY; }
  get pageX() { return this.clientX; }
  get pageY() { return this.clientY; }
  get offsetX() { return this.clientX - (this.target?.box_?.()[0] ?? 0); }
  get offsetY() { return this.clientY - (this.target?.box_?.()[1] ?? 0); }
  getModifierState(key) { return isDown(this, key); }
}
const PointerFacts = kind(MouseEvent, {
  pointerId: 0, pointerType: '', isPrimary: false, pressure: 0, width: 1, height: 1, tiltX: 0, tiltY: 0, twist: 0,
  tangentialPressure: 0, altitudeAngle: Math.PI / 2, azimuthAngle: 0,
});
export class PointerEvent extends PointerFacts {
  getCoalescedEvents() { return []; }
  getPredictedEvents() { return []; }
}
export const WheelEvent = kind(MouseEvent, { deltaX: 0, deltaY: 0, deltaZ: 0, deltaMode: 0 });
export const TouchEvent = kind(UIEvent, { touches: [], targetTouches: [], changedTouches: [], ...KEYS_DOWN });
/** Safari's own, of two fingers on a trackpad or on the glass. */
export const GestureEvent = kind(UIEvent, { scale: 1, rotation: 0, clientX: 0, clientY: 0, screenX: 0, screenY: 0, ...KEYS_DOWN });
const KeyFacts = kind(UIEvent, { key: '', code: '', location: 0, repeat: false, isComposing: false, ...KEYS_DOWN });
export class KeyboardEvent extends KeyFacts { getModifierState(key) { return isDown(this, key); } }
export const CustomEvent = kind(Event, { detail: null });
export const FocusEvent = kind(UIEvent, { relatedTarget: null });
export const InputEvent = kind(UIEvent, { data: null, inputType: '' });
export const HashChangeEvent = kind(Event, { oldURL: '', newURL: '' });
export const PopStateEvent = kind(Event, { state: null });
export const ErrorEvent = kind(Event, { message: '', error: null, filename: '', lineno: 0, colno: 0 });
export const PromiseRejectionEvent = kind(Event, { reason: null, promise: null });
export const MessageEvent = kind(Event, { data: null, origin: '', source: null, ports: [] });
export const CloseEvent = kind(Event, { code: 0, reason: '', wasClean: false });
export const ToggleEvent = kind(Event, { oldState: '', newState: '' });
export const PageTransitionEvent = kind(Event, { persisted: false });

const optionsOf = (o) => {
  if (!o || typeof o !== 'object') return String(!!o);
  const given = ['capture', 'passive', 'once'].filter((k) => o[k] !== undefined).map((k) => `${k}:${o[k]}`);
  return `{${given.join(',')}${o.signal ? ',signal' : ''}}`;
};
const captures = (o) => (o && typeof o === 'object' ? !!o.capture : !!o);
const isObject = (v) => typeof v === 'object' && v !== null;

/** The listeners of a target, in the order they came: [{ type, fn, capture, once, passive, on }]. */
function listenersOf(target) {
  if (!target.listeners_) Object.defineProperty(target, 'listeners_', { value: [], configurable: true });
  return target.listeners_;
}

export class EventTarget {
  addEventListener(type, fn, o) {
    say(`listen ${nameOf(this)} ${type} ${optionsOf(o)}`);
    const list = listenersOf(this), capture = captures(o);
    if (!fn || list.some((x) => x.type === type && x.fn === fn && x.capture === capture) || o?.signal?.aborted) return;
    const one = { type, fn, capture, once: !!o?.once, passive: !!o?.passive };
    list.push(one);
    o?.signal?.addEventListener('abort', () => { if (list.includes(one)) list.splice(list.indexOf(one), 1); });
  }
  removeEventListener(type, fn, o) {
    say(`unlisten ${nameOf(this)} ${type} ${optionsOf(o)}`);
    const list = listenersOf(this), i = list.findIndex((x) => x.type === type && x.fn === fn && x.capture === captures(o));
    if (i >= 0) list.splice(i, 1);
  }
  dispatchEvent(ev) {
    if (!ev.isTrusted) say(`dispatch ${nameOf(this)} ${ev.type}${isObject(ev.detail) ? ` ${json(ev.detail)}` : ''}`);
    const path = wayUp(this);
    Object.assign(ev, { target: this, path_: path, stopped_: 0 });
    for (let i = path.length - 1; i >= 0; i--) hear(path[i], ev, true);                       // down to the target
    for (let i = 0; i < (ev.bubbles ? path.length : 1); i++) hear(path[i], ev, false);        // and up again
    ev.currentTarget = null;
    ev.eventPhase = 0;
    // (whether the browser may go on with what it does by itself, a scroll, a zoom, a menu: seen by nothing else here)
    if (ev.defaultPrevented) say(`held back ${nameOf(this)} ${ev.type}`);
    return !ev.defaultPrevented;
  }
}

/** The target, what holds it, and so on up to the window. */
function wayUp(target) {
  const path = [target];
  if (!target.nodeType) return path;
  while (path.at(-1).parentNode) path.push(path.at(-1).parentNode);
  if (path.at(-1) === world.document) path.push(world.window);
  return path;
}
function hear(at, ev, capture) {
  if (ev.stopped_ || !at.listeners_) return;
  const list = at.listeners_;
  ev.currentTarget = at;
  ev.eventPhase = at === ev.target ? 2 : capture ? 1 : 3;
  for (const x of [...list]) {
    if (x.type !== ev.type || x.capture !== capture || !list.includes(x)) continue;
    if (x.once) list.splice(list.indexOf(x), 1);
    ev.passive_ = x.passive;
    try {
      const answer = typeof x.fn === 'function' ? x.fn.call(at, ev) : x.fn.handleEvent?.(ev);
      if (x.on && answer === false) ev.preventDefault();
    } catch (e) { report(e, `in ${ev.type}`); }
    ev.passive_ = false;
    if (ev.stopped_ & STOPPED_NOW) return;
  }
}

/** An event of the browser's own making, not a script's. */
export function tell(target, ev) {
  ev.isTrusted = true;
  return target.dispatchEvent(ev);
}

/** The members onclick, onload, …: one listener each, which another takes the place of. */
export function giveHandlers(proto, types) {
  for (const type of types) {
    Object.defineProperty(proto, `on${type}`, {
      configurable: true,
      get() { return listenersOf(this).find((x) => x.on && x.type === type)?.fn ?? null; },
      set(fn) {
        say(`set ${nameOf(this)}.on${type} = ${typeof fn === 'function' ? 'function' : text(fn)}`);
        const list = listenersOf(this), i = list.findIndex((x) => x.on && x.type === type);
        if (i >= 0) list.splice(i, 1);
        if (typeof fn === 'function') list.push({ type, fn, capture: false, once: false, passive: false, on: true });
      },
    });
  }
}
/** What the window, the document and every element have a handler for. */
export const HANDLED = `click change input load error pointerdown pointerup pointermove pointercancel keydown keyup focus blur submit
  toggle close cancel scroll contextmenu wheel animationend transitionend message hashchange popstate resize beforeunload pagehide
  pageshow visibilitychange fullscreenchange lostpointercapture mouseenter mouseleave dblclick`.split(/\s+/);

let reporting = false;
/** An error the page let out: a line of the log, and the window's error event, as a browser tells it. */
export function report(e, where = '') {
  const stack = String(e?.stack ?? '').split('\n').filter((l) => l.includes(SCRIPT)).slice(0, 4);
  const stood = stack.map((l) => /at (?:async )?(\S+) \(/.exec(l)?.[1] ?? '(a function)');
  log.lines.push(`ERROR ${where ? `(${where}) ` : ''}${e?.message ?? e}${stood.length ? ` | ${stood.join(' < ')}` : ''}`);
  if (log.where) log.where.push([]);
  if (reporting || !world.window) return;
  reporting = true;
  try { tell(world.window, new ErrorEvent('error', { message: e?.message, error: e, cancelable: true })); } finally { reporting = false; }
}
/** Run a callback of the page's; what it throws is reported and goes no further. */
export function guarded(fn, ...args) {
  try { return fn(...args); } catch (e) { return report(e); }
}
