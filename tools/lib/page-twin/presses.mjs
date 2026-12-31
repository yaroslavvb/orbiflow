// presses.mjs — what a browser does by itself when something is pressed: the focus moves, a checkbox turns, a <summary>
// opens its <details>, a <label> hands the press on.
import { world } from './world.mjs';
import { Event, FocusEvent, PointerEvent, tell } from './events.mjs';
import { boxOf, isSeen } from './layout.mjs';

export function canFocus(el) {
  const { attrs_: attributes, localName } = el;
  if (!isSeen(el) || attributes.has('disabled')) return false;
  if (localName === 'a') return attributes.has('href') || attributes.has('tabindex');
  return /^(button|input|select|textarea|summary)$/.test(localName) || attributes.has('tabindex');
}
/** The focus goes to an element, or to none, and both sides are told. */
export function moveFocus(el) {
  const { document } = world, was = document.active_;
  document.active_ = el;
  world.version++;
  const told = (target, type, relatedTarget, bubbles) => tell(target, new FocusEvent(type, { bubbles, relatedTarget }));
  if (was?.isConnected) { told(was, 'blur', el, false); told(was, 'focusout', el, true); }
  if (el) { told(el, 'focus', was, false); told(el, 'focusin', was, true); }
}
/** A press on something: the focus goes to what holds it and can take it. */
export function focusFrom(el) {
  const holder = el.closest('button, input, a[href], [tabindex], summary');
  moveFocus(holder && canFocus(holder) ? holder : null);
}

/** A click, with what follows from it when nobody prevents it. `at`: where in the window (its middle where not said); `detail`: which click of a hand's it is, none for a script's. */
export function press(el, { byScript = false, at = null, detail = byScript ? 0 : 1 } = {}) {
  if (!el || el.attrs_.has('disabled')) return;
  const [left, top, w, h] = boxOf(el), [clientX, clientY] = at || [left + w / 2, top + h / 2];
  const isBox = el.localName === 'input' && /^(checkbox|radio)$/.test(el.attrs_.get('type') || ''), was = isBox && el.checked;
  if (isBox) el.checked_ = el.attrs_.get('type') === 'radio' || !was;
  const ev = new PointerEvent('click', {
    bubbles: true, cancelable: true, composed: true, clientX, clientY, detail, pointerId: 1,
    pointerType: world.screen.touch ? 'touch' : 'mouse',
  });
  ev.isTrusted = !byScript;
  if (!el.dispatchEvent(ev)) { if (isBox) el.checked_ = was; return; }
  if (isBox) for (const type of ['input', 'change']) tell(el, new Event(type, { bubbles: true }));
  if (el.localName === 'summary' && el.parentElement?.localName === 'details') el.parentElement.open = !el.parentElement.open;
  if (el.localName === 'label') {
    const id = el.attrs_.get('for'), to = id ? world.document.getElementById(id) : el.all_().find((c) => c.localName === 'input');
    if (to) press(to, { byScript });
  }
}
