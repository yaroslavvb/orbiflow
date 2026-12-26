// page-sig-field.js — the field a surface is typed in: what is typed is loaded, and what is wrong with it is said below.
// Its cost is sig-cost.js, the pad of signs on a touch screen sig-pad-ui.js.

import { makeModel, parseSignature, sigOf, sigText } from './model.js';
import { createSigCost } from './sig-cost.js';
import { PAD_MAX, formatTypedSig } from './sig-pad.js';
import { caretTo, createSigPad, typeInto } from './sig-pad-ui.js';

export { conwayCostTitle, sigCostFits } from './sig-cost.js';

export function createPageSigField({ page, parts, dom: { $ } }) {
  const field = $('custom-in'), pop = $('custom-pop');
  const syncCost = createSigCost({ $, field }), pad = createSigPad({ $, field, hostFoot: parts.chrome.hostFoot });
  let fresh = false;
  let typed = false;
  // The page's offer on a desk: entering the field selects its whole text, so what is typed takes its place. That
  // selection is the page's, not his: Backspace on it edits the text from its end, and does not erase it (his note
  // of Sat 12 Dec 2026, 17:28: "when I click back and press backspace, it deletes the whole thing. Instead, it
  // should let me edit the thing I've entered"). A selection he makes himself is his, and goes as ever.
  let offered = false, deleting = '';
  const whole = () => { offered = true; caretTo(field, 0, field.value.length); };
  const isOffer = () => offered && field.value.length > 0 && field.selectionStart === 0 && field.selectionEnd === field.value.length;
  const say = (text) => { pop.hidden = !text; pop.textContent = text; };
  const refuse = (why) => { field.dataset.on = '0'; syncCost(null); say(why); };

  // (his own press in a field already entered is his caret or his selection: the offer is over)
  field.addEventListener('pointerdown', () => { if (document.activeElement === field) { pad.setArmed(false); offered = false; } });
  field.addEventListener('input', () => {
    fresh = false;
    pad.setArmed(false);
    const tidy = formatTypedSig(field.value, field.selectionStart);
    if (tidy.changed) { field.value = tidy.text; if (tidy.caret !== null) caretTo(field, tidy.caret); }
    try {
      const r = parseSignature(field.value);
      if (r.orders) { typed = true; parts.load.load(makeModel(r), { keepField: true }); syncCost(r); }
      else refuse(r.error || '');
    } catch (err) {
      refuse(err && err.message ? err.message : 'could not build this orbifold');
    }
  });
  field.addEventListener('focus', () => {
    if (pad.isPassing()) return;
    if (pad.touchy()) {
      fresh = false;
      const n = field.value.length;
      caretTo(field, n);
      pad.setArmed(n > 0);
      return;
    }
    fresh = true; whole(); setTimeout(() => { if (fresh && document.activeElement === field) whole(); }, 0);
  });
  field.addEventListener('mouseup', (ev) => { if (!fresh) return; fresh = false; ev.preventDefault(); whole(); });
  field.addEventListener('beforeinput', (ev) => {
    if (!ev.cancelable || ev.isComposing) return;
    const t = ev.inputType || '';
    // (only a key he pressed: an edit that comes with no key, as a helper's fill or a script's, is not his Backspace;
    // a phone's own keyboard names its keys 'Unidentified')
    const key = deleting; deleting = '';
    const offer = (pad.isArmed() || isOffer()) && key !== '' && key !== 'Delete';
    // Backspace, or the pad's Delete through the system's keyboard, on text the page offered: one sign from its end.
    if (offer && t === 'deleteContentBackward') {
      ev.preventDefault();
      offered = false; pad.setArmed(false);
      pad.press('back', true);
      return;
    }
    if (!pad.isArmed()) return;
    let text = null;
    if (/^insert(Text|ReplacementText|FromPaste|FromDrop|FromYank)$/.test(t)) text = ev.data !== null && ev.data !== undefined ? ev.data : (ev.dataTransfer ? ev.dataTransfer.getData('text/plain') : null);
    else if (/^delete/.test(t)) text = '';
    if (text === null) return;
    ev.preventDefault();
    const put = String(text).replace(/[\r\n]+/g, '').slice(0, field.maxLength > 0 ? field.maxLength : PAD_MAX);
    typeInto(field, put, put.length);
  });
  field.addEventListener('keydown', (ev) => {
    fresh = false;
    deleting = /^(Backspace|Delete|Unidentified|Process)$/.test(ev.key) ? ev.key : '';
    if (ev.key !== 'Backspace' && ev.key !== 'Delete') offered = false;
    if (ev.key === 'Enter') { ev.preventDefault(); field.blur(); return; }
    if (pad.isArmed() && /^(Arrow|Home|End)/.test(ev.key)) pad.setArmed(false);
  });
  field.addEventListener('keyup', () => { deleting = ''; });
  field.addEventListener('blur', (ev) => {
    if (pad.isPassing() || pad.takesBack(ev)) return;
    fresh = false;
    offered = false;
    pad.left();
    if (typed) { typed = false; parts.layout.surfaceForBad(); }
    const m = page.view.m;
    if (field.value.trim() || !m) return;
    field.value = sigText(m).replace(/\*/g, '∗'); field.dataset.on = '1';
    syncCost(sigOf(m));
    say('');
  });
  /**
   * The name of a surface that an address had (its words, without the '#') and that cannot be read stands here as though it had been typed, with what is wrong with it below. One with no k= before it too, where it looks like a
   * name: it begins as a name can, and has a digit or a star. (`#comment-12` is another page's anchor.)
   */
  function refused(words) {
    const q = new URLSearchParams(words), [first = ''] = q.keys(), name = q.get('k') ?? (/^([\d*∗(o×xfi∞.]|s\d)/i.test(first) && /[\d*∗]/.test(first) ? first : ''), { error } = name ? parseSignature(name) : {};
    if (error) { field.value = name.slice(0, PAD_MAX).replace(/\*/g, '∗'); refuse(error); }
  }
  return { syncCost, refused };
}
