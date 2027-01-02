// page-sig-field.js — the field a surface is typed in: what is typed is loaded, and what is wrong with it is said below.
// Its cost is sig-cost.js, the pad of signs on a touch screen sig-pad-ui.js.

import { makeModel, parseSignature, sigOf, sigText } from './model.js';
import { createSigCost } from './sig-cost.js';
import { PAD_MAX, formatTypedSig } from './sig-pad.js';
import { caretTo, createSigPad } from './sig-pad-ui.js';

export { conwayCostTitle, sigCostFits } from './sig-cost.js';

/** For so long after a browser has told of the focus it may still put a caret of its own in the field, or select all of it, ms. */
const CARET_MS = 350;

/**
 * Back in the field he goes on with the name that is there. His note of Sun 13 Dec 2026, 09:00: "when I type an OrbiFault spec there, click away, and then click back at it to append, it actually replaces the whole
 * thing. Instead, I should be able to, append to it and press backspace." So the caret stands at the end of the name, and nothing of it is selected, when a finger, the Pencil or the Tab key has brought him. A mouse's
 * caret is where it was pressed, as in any field; and a selection is left to whoever made it, himself or a helper that writes the field anew. (From Sun 6 Dec 2026 to then the whole name was offered to be typed over.)
 */
function standsAtEnd(field, isPassing) {
  // (how: what is about to bring the focus, 'mouse', 'touch', 'pen' or the Tab 'key'; coming: he has just come, and by which of the last three. A window that comes back brings the focus with nothing before it: the caret is as he left it)
  let how = '', coming = '', timer = 0;
  const toEnd = () => { const n = field.value.length; if (field.selectionStart !== n) caretTo(field, n); };
  // (a range that a finger has made meanwhile is a long press, and his)
  const look = () => { if (coming === 'key' || (coming && field.selectionStart === field.selectionEnd)) toEnd(); };
  const came = () => { clearTimeout(timer); coming = ''; };
  document.addEventListener('keydown', (ev) => { if (ev.key === 'Tab') { how = 'key'; setTimeout(() => { how = ''; }, 0); } }, true);
  field.addEventListener('pointerdown', (ev) => { came(); how = document.activeElement === field ? '' : ev.pointerType; });
  field.addEventListener('pointercancel', () => { how = ''; });
  field.addEventListener('focus', () => {
    came();
    if (how && how !== 'mouse' && !isPassing()) { coming = how; timer = setTimeout(() => { look(); came(); }, CARET_MS); toEnd(); setTimeout(look, 0); }
    how = '';
  });
  // (WebKit does not always tell of it when the Tab key has selected the name: it is looked at in the next turn of the page, too)
  document.addEventListener('selectionchange', look);
  for (const type of ['keydown', 'input', 'blur']) field.addEventListener(type, came);
}

export function createPageSigField({ page, parts, dom: { $ } }) {
  const field = $('custom-in'), pop = $('custom-pop');
  const { syncCost, shut: shutCost } = createSigCost({ $, field, closeOthers: () => parts.popups.closePopups('cost') }), pad = createSigPad({ $, field, hostFoot: parts.chrome.hostFoot });
  let typed = false, wrong = { name: '', why: '' };                       // (wrong: the last name that was refused, and why)
  const say = (text) => { pop.hidden = !text; pop.textContent = text; };
  const refuse = (why) => { field.dataset.on = '0'; syncCost(null); wrong = { name: field.value, why }; say(why); };

  standsAtEnd(field, pad.isPassing);
  field.addEventListener('input', () => {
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
  // (Escape leaves the field as Enter does, and does nothing else: it let go of the features that he had chosen, until Sun 27 Dec 2026)
  field.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' || ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); field.blur(); } });
  // (what is wrong with the name is said to whoever is at the field: it goes as he leaves, and is back where he comes back to that name. Until Wed 30 Dec 2026 it stayed for good, and lay over the Surface's keys on a phone)
  field.addEventListener('focus', () => { if (!pad.isPassing() && field.value && field.value === wrong.name) say(wrong.why); });
  field.addEventListener('blur', (ev) => {
    if (pad.isPassing() || pad.takesBack(ev)) return;
    say('');
    pad.left();
    if (typed) { typed = false; parts.layout.surfaceForBad(); }
    const m = page.view.m;
    if (field.value.trim() || !m) return;
    field.value = sigText(m).replace(/\*/g, '∗'); field.dataset.on = '1';
    syncCost(sigOf(m));
  });
  // (and what is said of an address, with nobody at the field, goes at the first press anywhere else)
  document.addEventListener('pointerdown', (ev) => { if (!pop.hidden && document.activeElement !== field && !(ev.target instanceof Element && ev.target.closest('.custom-field'))) say(''); }, true);
  /**
   * The name of a surface that an address had (its words, without the '#') and that cannot be read stands here as though it had been typed, with what is wrong with it below. One with no k= before it too, where it looks like a
   * name: it begins as a name can, and has a digit or a star. (`#comment-12` is another page's anchor.)
   */
  function refused(words) {
    const q = new URLSearchParams(words), [first = ''] = q.keys(), name = q.get('k') ?? (/^([\d*∗(o×xfi∞.]|s\d)/i.test(first) && /[\d*∗]/.test(first) ? first : ''), { error } = name ? parseSignature(name) : {};
    if (error) { field.value = name.slice(0, PAD_MAX).replace(/\*/g, '∗'); refuse(error); }
  }
  return { syncCost, shutCost, refused };
}
