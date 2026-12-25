// hand.mjs — the hand: what a step of a walk (walks.mjs, tours.mjs) does to the page, as a browser would tell it of a mouse, a
// finger, a pencil or a key. A step is { act, … }; a place on the picture is x and y from 0 to 1 over the pane in front.
import vm from 'node:vm';
import { world } from './world.mjs';
import { json, nameOf, say } from './log.mjs';
import {
  Event, GestureEvent, InputEvent, KeyboardEvent, MouseEvent, PageTransitionEvent, PointerEvent, TouchEvent, WheelEvent, tell,
} from './events.mjs';
import { settle } from './clock.mjs';
import { captured } from './elements.mjs';
import { boxOf, isSeen, under } from './layout.mjs';
import { canFocus, focusFrom, moveFocus, press } from './presses.mjs';
import { resize } from './window.mjs';

let on = null;                    // what the hand holds: fresh for every visit (emptyHand)
export function emptyHand() {
  const { width, height } = world.screen;
  on = {
    pointers: new Map(), touches: new Map(), unclicked: new Set(), pair: null, hovered: null, pressed: null, mark: null,
    kept: on?.kept ?? '', size: { width, height },
  };
}

const page = () => world.window.orbiflow, byId = (id) => world.document.getElementById(id);
const middleOf = (el) => { const [left, top, w, h] = boxOf(el); return [left + w / 2, top + h / 2]; };
const COMMON = { bubbles: true, cancelable: true, composed: true };
const pointerIdOf = (type) => (type === 'mouse' ? 1 : 7);

/**
 * A place on the picture as a place in the window: on the pane that is in front, which is the surface's where the pattern stands in the small slot. (Until Fri 25 Dec 2026 it was the pattern's
 * there too: a hand on the Surface went down in the small slot's corner, and no walk drawn from a seed had touched a disc or a globe that Unfold had opened)
 */
function onPicture(x, y) {
  const stage2 = byId('stage2'), pattern = byId(stage2.dataset.pane === '1' ? 'p2' : 'c2');
  let box = boxOf(stage2.parentElement?.id === 'slot-small' ? byId('c3') : pattern);
  if (box[2] < 40) box = boxOf(byId('c3'));
  return [box[0] + x * box[2], box[1] + y * box[3]];
}
/** The nth place of the picture where a press would set something going (a cone, a corner, a dot): asked of the page on a grid. */
function markAt(n) {
  const o = page(), [left, top] = onPicture(0, 0), [right, bottom] = onPicture(1, 1), found = [];
  for (let y = 0.2; y < 0.9; y += 0.025) {
    for (let x = 0.1; x < 0.9; x += 1 / 60) {
      if (!o.playable(x * (right - left), y * (bottom - top)) || found.some((f) => Math.hypot(f.x - x, f.y - y) < 0.08)) continue;
      found.push({ x, y });
      if (found.length > n) return found[n];
    }
  }
  return null;
}
/** A step with its place: its own x and y, that of a `mark` of the pattern, or, with neither, where the last mark was. */
function placed(s) {
  if (s.mark !== undefined) {
    on.mark = markAt(s.mark) ?? { x: 0.5, y: 0.5 };
    say(`  a mark at ${on.mark.x}, ${on.mark.y}`);
  }
  return s.x === undefined ? { ...s, ...on.mark } : s;
}
const TOUCHES = { pointerdown: 'touchstart', pointermove: 'touchmove', pointerup: 'touchend', pointercancel: 'touchcancel' };
/**
 * What a finger or a pencil is besides a pointer: one of the touches on the screen, told to what it came down on. Where the page
 * holds one of its events back no click comes of it, and the focus stays where it was.
 */
function touch(pointerEvent, el, id, clientX, clientY) {
  const type = TOUCHES[pointerEvent];
  if (type === 'touchstart') on.unclicked.delete(id); else if (!type || !on.touches.has(id)) return;    // (a pencil in the air)
  const target = on.touches.get(id)?.target ?? el, at = { clientX, clientY, pageX: clientX, pageY: clientY, screenX: clientX, screenY: clientY };
  const one = { identifier: id, target, ...at, radiusX: 12, radiusY: 12, rotationAngle: 0, force: 0.5 };
  if (/end|cancel/.test(type)) on.touches.delete(id); else on.touches.set(id, one);
  const touches = [...on.touches.values()], targetTouches = touches.filter((t) => t.target === target);
  if (!tell(target, new TouchEvent(type, { ...COMMON, touches, targetTouches, changedTouches: [one] }))) on.unclicked.add(id);
  if (/^Apple/.test(world.window.navigator.vendor)) tellPair(touches, target);
}
/** Two fingers on the glass, as WebKit tells of them once more: how far they parted and turned since both were there. */
function tellPair(touches, target) {
  const [a, b] = touches, was = on.pair;
  if (touches.length !== 2) {
    on.pair = null;
    if (was) tell(target, new GestureEvent('gestureend', { ...COMMON, ...was.told }));
    return;
  }
  const dx = b.clientX - a.clientX, dy = b.clientY - a.clientY, apart = Math.hypot(dx, dy), angle = (Math.atan2(dy, dx) * 180) / Math.PI;
  const { from } = (on.pair = was ?? { from: { apart, angle } });
  on.pair.told = {
    scale: apart / from.apart, rotation: angle - from.angle, clientX: (a.clientX + b.clientX) / 2, clientY: (a.clientY + b.clientY) / 2,
  };
  tell(target, new GestureEvent(was ? 'gesturechange' : 'gesturestart', { ...COMMON, ...on.pair.told }));
}
const isClicked = (el, pointerType) => el.isConnected && !on.unclicked.has(pointerIdOf(pointerType));

/** A pointer over the picture: it goes to what captured it, to what it was put down on, or to what is under it. */
function pointer(type, step, isDown = type !== 'pointerup') {
  const { x, y, type: pointerType, id = pointerIdOf(pointerType) } = placed(step);
  const [clientX, clientY] = onPicture(x, y), lifted = type === 'pointerup', size = pointerType === 'touch' ? 24 : 1;
  const target = captured.get(id) || on.pointers.get(id) || under(clientX, clientY);
  if (type === 'pointerdown') { on.pointers.set(id, target); touched(); }
  const went = tell(target, new PointerEvent(type, {
    ...COMMON, clientX, clientY, screenX: clientX, screenY: clientY, pointerId: id, pointerType, isPrimary: id !== 8,
    button: type === 'pointermove' ? -1 : 0, buttons: isDown ? 1 : 0, pressure: isDown ? 0.5 : 0, width: size, height: size,
  }));
  if (pointerType !== 'mouse') touch(type, target, id, clientX, clientY);
  if (type === 'pointerdown' && went && !on.unclicked.has(id)) focusFrom(target);
  if (lifted) { on.pointers.delete(id); captured.get(id)?.releasePointerCapture(id); }
  return { target, at: [clientX, clientY], isClicked: isClicked(target, pointerType) };
}
/** A pointer over an element, at its middle and `dx`, `dy` from there. */
function pointerOn(el, type, { type: pointerType = world.screen.touch ? 'touch' : 'mouse', dx = 0, dy = 0 } = {}, down = false) {
  const [x, y] = middleOf(el), bubbles = !/enter|leave/.test(type);
  if (type === 'pointerdown') touched();
  const went = tell(el, new PointerEvent(type, {
    ...COMMON, bubbles, clientX: x + dx, clientY: y + dy, pointerId: pointerIdOf(pointerType), pointerType, isPrimary: true,
    button: type === 'pointermove' ? -1 : 0, buttons: down ? 1 : 0, pressure: down ? 0.5 : 0,
  }));
  if (pointerType !== 'mouse') touch(type, el, pointerIdOf(pointerType), x + dx, y + dy);
  return went;
}
/** The page has been touched: from here on it may do what a browser allows after a gesture alone. */
function touched() { Object.assign(world.window.navigator.userActivation, { hasBeenActive: true, isActive: true }); }

function key(type, name, more = {}) {
  const code = name === ' ' ? 'Space' : /^[a-z]$/.test(name) ? `Key${name.toUpperCase()}` : name;
  return tell(world.document.activeElement || world.document.body, new KeyboardEvent(type, { ...COMMON, key: name, code, ...more }));
}
function hover(el, how) {
  if (on.hovered) for (const type of ['pointerout', 'pointerleave']) pointerOn(on.hovered.el, type, on.hovered.how);
  on.hovered = el && { el, how };
  if (el) for (const type of ['pointerover', 'pointerenter', 'pointermove']) pointerOn(el, type, how);
}
/** Down and up on an element, and the click that follows. */
function tap(el, how) {
  pointerOn(el, 'pointerdown', how, true);
  if (!el.isConnected) return;
  moveFocus(canFocus(el) ? el : null);
  pointerOn(el, 'pointerup', how);
  if (isClicked(el, how?.type ?? (world.screen.touch ? 'touch' : 'mouse'))) press(el);
}
/** The same as a finger's on a screen, with the mouse events a browser makes up after it. */
function tapWithFinger(el) {
  const [clientX, clientY] = middleOf(el);
  const mouse = (type, buttons) => tell(el, new MouseEvent(type, { ...COMMON, clientX, clientY, buttons, detail: 1 }));
  const went = pointerOn(el, 'pointerdown', { type: 'touch' }, true);
  pointerOn(el, 'pointerup', { type: 'touch' });
  if (!isClicked(el, 'touch')) return;
  if (went) { if (mouse('mousedown', 1)) focusFrom(el); mouse('mouseup', 0); }
  if (el.isConnected) press(el);
}
/** A range put a share `f` of its way along, held to its steps. */
function slide(el, f, isLast) {
  const min = parseFloat(el.min) || 0, max = parseFloat(el.max) || 0, step = parseFloat(el.step) || 0.01;
  el.value_ = String(Number((min + Math.round(((max - min) * f) / step) * step).toFixed(6)));
  tell(el, new Event(isLast ? 'change' : 'input', { bubbles: true }));
}
/** The keys of a text into a field, each with what a browser tells of it. */
function write(el, { text: words, back = 0, end = '' }) {
  const change = (inputType, data, from, to) => {
    if (!tell(el, new InputEvent('beforeinput', { bubbles: true, cancelable: true, inputType, data }))) return;
    const { value } = el, caret = from + (data || '').length;
    el.value_ = value.slice(0, from) + (data || '') + value.slice(to);
    el.selection_ = [caret, caret];
    tell(el, new InputEvent('input', { bubbles: true, inputType, data }));
  };
  const typed = (name, act) => { key('keydown', name); act(); key('keyup', name); };
  if (words !== undefined) el.selection_ = [0, el.value.length];
  if (words === '') typed('Backspace', () => change('deleteContentBackward', null, 0, el.value.length));
  for (const c of words || '') typed(c, () => change('insertText', c, el.selectionStart, el.selectionEnd));
  const last = () => Math.max(0, el.value.length - 1);
  for (let i = 0; i < back; i++) typed('Backspace', () => change('deleteContentBackward', null, last(), el.value.length));
  if (end) typed(end, () => {});
}

const wordsOn = (el) => `${nameOf(el)} "${(el.title || el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 50)}"`;
/** The nth of those a selector finds that are in sight; a line says which it was. */
function find({ on: selector, n = 0 }) {
  const all = world.document.querySelectorAll(selector).filter(isSeen), el = all[n];
  say(el ? `  on ${wordsOn(el)}${el.disabled ? ' (disabled)' : ''}` : `  none: ${all.length} of ${selector}`);
  return el && !el.disabled ? el : null;
}
/** One of those in sight that a selector finds, by a number `u` from 0 to 1. */
function drawn(selector, u) {
  const { width, height } = world.screen;
  const all = world.document.querySelectorAll(selector).filter((el) => {
    const [left, top, w, h] = boxOf(el);
    return !el.disabled && isSeen(el) && !el.closest('a[href]') && w > 0 && h > 0 && left + w > 0 && top + h > 0 && left < width && top < height;
  });
  return all[Math.min(all.length - 1, Math.floor(u * all.length))];
}
function showing(visibilityState) {
  Object.assign(world.document, { visibilityState, hidden: visibilityState === 'hidden' });
  tell(world.document, new Event('visibilitychange', { bubbles: true }));
}
/** The page is left for another: what a browser tells it on its way out, and no frame after it. */
export async function leave() {
  tell(world.window, new Event('beforeunload', { cancelable: true }));
  tell(world.window, new PageTransitionEvent('pagehide'));
  showing('hidden');
  tell(world.window, new Event('unload'));
  await settle();
}
/** A line of the page's own language, `o` the page's object; what it gives is written down, at once or when it comes. */
function run(source) {
  const given = (v) => { if (v !== undefined) say(`  gives ${json(v)}`); };
  let answer;
  try { answer = vm.runInContext(`(o) => { ${source} }`, world.window)(page()); } catch (e) { say(`  threw ${e?.message}`); return; }
  if (typeof answer?.then === 'function') answer.then(given, (e) => say(`  turned down ${e?.message}`)); else given(answer);
}

const PRESSED = 'button, [role=tab], [role=menuitemradio], [role=radio], summary, input[type=checkbox]';
const HELD = '#centre, #go2, #print-key, #reset2, button[aria-haspopup]';
const HOVERED = 'button, [role=menuitemradio], .card, #cards *, canvas';

/** What each act does. (`rest` is a frame with nothing done in it; with `ms`, a long one: what the page has put off comes due.) */
export const ACTS = {
  rest() {},
  // on the picture, at a place or at a `mark` of the pattern: a pointer down, moved and up (`click`: a press; `double`: the
  // second of two); one that only looks; two fingers; a wheel; a right click
  down(s) { pointer('pointerdown', s); },
  move(s) { pointer('pointermove', s); },
  look(s) { const { target } = pointer('pointermove', s, false); say(`  the cursor: ${target.style.cursor}`); },
  up(s) {
    const { target, at, isClicked: isClick } = pointer('pointerup', s), [clientX, clientY] = at;
    if (!s.click || !isClick) return;
    press(target, { at, detail: s.double ? 2 : 1 });
    if (s.double) tell(target, new MouseEvent('dblclick', { bubbles: true, cancelable: true, clientX, clientY, detail: 2 }));
  },
  two(s) { pointer('pointermove', { ...s, x: s.x - s.apart, id: 7 }); pointer('pointermove', { ...s, x: s.x + s.apart, id: 8 }); },
  wheel(s) {
    const [clientX, clientY] = onPicture(s.x, s.y), turned = { deltaX: s.dx, deltaY: s.dy, ctrlKey: !!s.pinch, shiftKey: !!s.shift };
    // (the older count beside it, by which a page knows a mouse and a pinch: 120 for a notch, and for a pinch of any size;
    // three to a pixel of a trackpad's slide)
    const [wheelDeltaX, wheelDeltaY] = [s.dx, s.dy].map((d) => -(s.notch || s.pinch ? 120 * Math.sign(d) : 3 * d) || 0);
    const ev = Object.assign(new WheelEvent('wheel', { ...COMMON, ...turned, clientX, clientY }), { wheelDeltaX, wheelDeltaY });
    tell(under(clientX, clientY), ev);
  },
  // two fingers on a trackpad, in Safari: `type` gesturestart, gesturechange or gestureend
  gesture({ type, x, y, scale = 1, rotation = 0 }) {
    const [clientX, clientY] = onPicture(x, y);
    tell(under(clientX, clientY), new GestureEvent(type, { ...COMMON, clientX, clientY, scale, rotation }));
  },
  rightclick(s) {
    const { x, y } = placed(s), [clientX, clientY] = onPicture(x, y);
    tell(under(clientX, clientY), new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX, clientY, button: 2 }));
  },
  key({ key: words }) {
    touched();
    const parts = words === '+' ? ['+'] : words.split('+'), name = parts.pop();
    const more = { shiftKey: parts.includes('Shift'), altKey: parts.includes('Alt') }, el = world.document.activeElement;
    const went = key('keydown', name, more);
    if (went && name === 'Enter' && /^(button|summary)$/.test(el.localName)) press(el);
    key('keyup', name, more);
    if (went && name === ' ' && el.localName === 'button') press(el);
  },
  // a key that is held, and let go: the page asks to have seen it go down before it believes a wheel's shiftKey
  holdkey({ key: name }) { key('keydown', name, { [`${name.toLowerCase()}Key`]: true }); },
  letkey({ key: name }) { key('keyup', name); },
  // on what is in sight, drawn by a number: a press, a long press, a hover, a slider
  press({ u }) { const el = drawn(PRESSED, u); if (el) { say(`  on ${wordsOn(el)}`); tap(el); } },
  hold({ u, down }) {
    const el = drawn(HELD, u);
    if (!el) return;
    if (down) say(`  on ${nameOf(el)}`);
    pointerOn(el, down ? 'pointerdown' : 'pointerup', { type: 'touch' }, down);
    if (!down && isClicked(el, 'touch')) press(el);
  },
  hover({ u, type }) { hover(u < 0 ? null : drawn(HOVERED, u), { type }); },
  slide({ u, f, last }) { const el = drawn('input[type=range]', u); if (el) { say(`  on ${nameOf(el)}`); slide(el, f, last); } },
  // on what a selector finds (`on`, and `n`, the nth of them): a press, a finger's tap, a slider, a pointer that stays, a field
  click(s) { const el = find(s); if (el) tap(el); },
  tap(s) { const el = find(s); if (el) tapWithFinger(el); },
  range(s) { const el = find(s); if (el) slide(el, s.f, s.last); },
  pointerdown(s) { on.pressed = find(s); if (on.pressed && pointerOn(on.pressed, 'pointerdown', s, true)) focusFrom(on.pressed); },
  pointerslip(s) { if (on.pressed) pointerOn(on.pressed, 'pointermove', s, true); },
  pointerup(s) { const el = on.pressed; on.pressed = null; if (el) { pointerOn(el, 'pointerup', s); if (isClicked(el, s.type)) press(el); } },
  pointercancel(s) { if (on.pressed) pointerOn(on.pressed, 'pointercancel', s); on.pressed = null; },
  over(s) { hover(s.on ? find(s) : null, { type: s.type }); },
  write(s) {
    const el = world.document.querySelector(s.on);
    if (!el) return;
    if (world.document.activeElement !== el) moveFocus(el);
    write(el, s);
  },
  // the page's own object, and its address: `keep` remembers the one of now, `back` goes there again
  run({ js }) { run(js); },
  address({ hash }) { world.window.location.hash = hash; },
  keep() { on.kept = String(page().state().address).replace(/^[^#]*#/, ''); },
  back() { world.window.location.hash = on.kept; },
  // the window: the tab goes behind another and comes back; the window is made larger by dw, dh than it was
  hide() { tell(world.window, new Event('blur')); showing('hidden'); },
  show() { showing('visible'); tell(world.window, new Event('focus')); },
  size({ dw, dh }) { resize(Math.max(360, on.size.width + dw), Math.max(420, on.size.height + dh)); },
  // the screen goes over to so many beats in a 60th of a second, as a phone's does under a finger
  beats({ n }) { world.screen.beats = n; },
};
