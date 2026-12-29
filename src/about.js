// about.js — the ⓘ's sheet: about the surface on the page, and from there to other surfaces, people and fields, a step at
// a time and back. What it says is about-html.js.

import { CARDS, cardFor, hueOf, isGeneral, placeOf, tokenOf, HUE } from './cards.js';
import { cardHtml, everyoneHtml, fieldHtml, personHtml } from './about-html.js';
import { focusQuiet } from './pop-card.js';
import { attachPull } from './sheet-pull.js';
import { calmMotion } from './browser.js';

export { geometryWords, shapeWords } from './about-html.js';

const PLACES = { card: cardHtml, person: personHtml, field: fieldHtml, people: everyoneHtml };

/**
 * The sheet. els: { dialog, back, close, body } (page.template.html, #about); opts:
 *   current()   the surface on the page: { sig, text, want, cutting, parting, legend, unfolded, tries } (sig as sigOf gives
 *               it, text as the page writes it, want the card the book last put up, drawing: the model that the Surface has in front ('' none), cutting: the scissors are on,
 *               and then how it comes apart and whose names stand in the pictures; unfolded: what Unfold has open
 *               (unfoldview.js, told), or null; tries: a bad one's neighbours);
 *   canShow(id) the page opens that card's surface;   onShow(id) put it on the page;   onTry(text) a neighbour;
 *   onModel(drawing, id) put that model in front, of the surface of card `id`, or (null) of the one on the page;
 *   paint(el, drawing, cords) a model's small picture behind an element (cords: how its rims are drawn, surface-views.js);
 *   unpaint() those that are still to come are not wanted any more;
 *   onOpen() before the sheet comes up;   onChange() the address is to be
 *   written again (the sheet came or went, or stands somewhere else);   from: what a closing sheet hands the focus to.
 */
export function createAbout(els, { current, canShow, onShow, onTry, onModel = () => {}, paint = () => {}, unpaint = () => {}, onOpen, onChange, from }) {
  const dlg = els.dialog, body = els.body;
  let open = false;
  /** Where the sheet stands: the places gone through, the last one shown. The first is the surface on the page. */
  let stack = [];
  const top = () => stack[stack.length - 1] || null;

  /** The surface on the page, as a place. */
  function basePlace() {
    const now = current(), id = now && now.sig ? cardFor(now.sig, now.want || null).id : null;
    // (the model that he is looking at is the one that he asks about: its story is open)
    return { t: 'card', id, base: true, open: new Set(now && now.drawing ? [`${id}:models:${now.drawing}`] : []), scroll: 0 };
  }
  /** The models' small pictures, one after another once the card stands: a drawing's mesh takes a tenth of a second the first time, and a press is answered before that. */
  let painting = 0;
  function pictures() {
    const mine = ++painting, left = [...body.querySelectorAll('[data-drawing]')];
    // (those of the card that he has left would be made before these)
    unpaint();
    const step = () => { if (mine !== painting || !open) return; const el = left.shift(); if (!el) return; try { paint(el, el.dataset.drawing, 'cords' in el.dataset); } catch { /* a picture less */ } setTimeout(step, 0); };
    if (left.length) setTimeout(step, 0);
  }
  function render({ keepScroll = false } = {}) {
    const p = top();
    if (!p) return;
    const out = PLACES[p.t](p, current(), canShow);
    body.innerHTML = out.html;
    dlg.style.setProperty('--h', String(out.hue));
    dlg.setAttribute('aria-label', 'About ' + out.says);
    dlg.dataset.place = p.t; dlg.dataset.depth = String(stack.length - 1);
    dlg.dataset.wide = body.querySelector('.ab-card:not(.ab-solo)') ? '1' : '0';   // (a card with a history has two columns where there is room)
    els.back.hidden = stack.length < 2;
    body.scrollTop = keepScroll ? p.scroll || 0 : 0;
    pictures();
  }
  /** Bring one of the card's lines into sight (the one a person's page led to). */
  function bring(item) {
    const x = body.querySelector(`[data-item="${CSS.escape(item)}"]`);
    if (!x || typeof x.scrollIntoView !== 'function') return;
    try { x.scrollIntoView({ block: 'center' }); } catch { /* an older browser: it stays at the head */ }
  }
  /** Go to another place (a token of cards.js: a card's id, p-<person>, f-<field>, people); `openItem` is opened there. */
  function go(token, openItem = null) {
    const place = placeOf(token);
    if (!place || !open) return false;
    const cur = top();
    if (cur) cur.scroll = body.scrollTop;
    // (a step to where the sheet already stands opens the line and goes nowhere)
    if (cur && cur.t === place.t && cur.id === place.id) { if (openItem) { cur.open.add(openItem); render({ keepScroll: true }); bring(openItem); } return true; }
    const next = { ...place, base: false, open: new Set(openItem ? [openItem] : []), scroll: 0 };
    if (place.t === 'field') next.hue = cur && cur.t === 'card' && cur.id ? hueOf(cur.id) : HUE;
    stack.push(next);
    render();
    if (openItem) bring(openItem);
    focusQuiet(body); onChange();
    return true;
  }
  function back() {
    if (!open || stack.length < 2) return;
    stack.pop();
    render({ keepScroll: true });
    focusQuiet(body); onChange();
  }
  /** Put the sheet away. quiet: the address is being read, so it is not written. */
  function close(quiet = false) {
    if (!open) return;
    open = false; stack = [];
    unpaint();
    if (typeof dlg.close === 'function' && dlg.open) dlg.close(); else dlg.removeAttribute('open');
    body.textContent = '';
    focusQuiet(from);
    if (quiet !== true) onChange();
  }
  /** Bring the sheet up on the surface on the page; `token` names a place to go on to (an address said so). quiet: the address is being read. */
  function show(token = null, quiet = false) {
    if (open) return;
    onOpen();
    open = true; stack = [basePlace()];
    if (typeof dlg.showModal === 'function') { if (!dlg.open) dlg.showModal(); } else dlg.setAttribute('open', '');
    const place = token ? placeOf(token) : null;
    if (place && !(place.t === 'card' && place.id === stack[0].id)) stack.push({ ...place, base: false, open: new Set(), scroll: 0, ...(place.t === 'field' ? { hue: HUE } : {}) });
    render();
    focusQuiet(body);
    if (!quiet) onChange();
  }
  /** The page has another surface up, or the scissors came or went: the first place is that surface again. */
  function refresh() {
    if (!open) return;
    const base = basePlace(), old = stack[0];
    if (old && old.id === base.id) { base.open = old.open; base.scroll = old.scroll; stack[0] = base; if (stack.length === 1) render({ keepScroll: true }); return; }
    stack = [base];
    render();
  }

  /** The picture that was pressed stays where it was (`was`), though a story above it went; and its own, `told`, comes into sight, as far as the picture may still be seen over it. */
  function keepInSight(tog, was, told) {
    body.scrollTop += tog.getBoundingClientRect().top - was;
    if (!told) return;
    const view = body.getBoundingClientRect(), by = Math.min(told.getBoundingClientRect().bottom + 12 - view.bottom, tog.getBoundingClientRect().top - 8 - view.top);
    if (by > 0) body.scrollBy({ top: by, behavior: calmMotion() ? 'auto' : 'smooth' });
  }
  /** A line of the card opens, or shuts: `tog` is its key. */
  function toggle(tog) {
    const key = tog.dataset.toggle, p = top(), on = !p.open.has(key), one = tog.dataset.one, was = one ? tog.getBoundingClientRect().top : 0;
    // (of the models one story is open at a time)
    if (on && one) for (const other of [...p.open].filter((k) => k.startsWith(one))) { p.open.delete(other); for (const el of body.querySelectorAll('[data-toggle], [data-item]')) if (el.dataset.toggle === other) el.setAttribute('aria-expanded', 'false'); else if (el.dataset.item === other) el.hidden = true; }
    if (on) p.open.add(key); else p.open.delete(key);
    tog.setAttribute('aria-expanded', String(on));
    const box = body.querySelector(`[data-item="${CSS.escape(key)}"]`), more = box ? (box.classList.contains('ab-more') ? box : box.querySelector('.ab-more')) : null;
    if (more) more.hidden = !on;
    if (one) keepInSight(tog, was, on ? more : null);
    // (the key that brought more people goes, and the first of them is where the keys stand)
    if (on && tog.classList.contains('ab-chip-more') && more) focusQuiet(more.querySelector('.ab-chip'));
  }
  body.addEventListener('click', (ev) => {
    const at = (key) => (ev.target instanceof Element ? ev.target.closest(`[data-${key}]`) : null);
    const tog = at('toggle'), tr = at('try'), sh = at('show'), md = at('model'), g = at('go');
    if (tog) toggle(tog);
    else if (tr) onTry(tr.dataset.try || '');
    else if (sh) onShow(sh.dataset.show);
    else if (md) { const p = top(); onModel(md.dataset.model, p.base ? null : p.id); }
    else if (g) go(g.dataset.go, g.dataset.open || null);
  });
  els.back.addEventListener('click', back);
  els.close.addEventListener('click', () => close());
  // (a tap beside the sheet shuts it: the dialog itself is the dimmed ground round the sheet)
  dlg.addEventListener('click', (ev) => { if (ev.target === dlg) close(); });
  dlg.addEventListener('cancel', (ev) => { ev.preventDefault(); close(); });
  // (the dialog says it has closed a moment after it does: by then the sheet may be open again, and that word is stale)
  dlg.addEventListener('close', () => { if (dlg.open) return; if (open) { open = false; stack = []; onChange(); } });
  // The keys: Escape shuts; Backspace, or Alt with the left arrow, is a step back. Nothing reaches the page.
  dlg.addEventListener('keydown', (ev) => {
    ev.stopPropagation();
    if (ev.key === 'Escape') { close(); ev.preventDefault(); return; }
    if ((ev.key === 'Backspace' && !ev.metaKey && !ev.ctrlKey) || (ev.key === 'ArrowLeft' && ev.altKey)) { back(); ev.preventDefault(); }
  });
  // (the page under the sheet keeps still: a wheel or a finger moves the card alone, and only where it has more to show)
  const hold = (ev) => {
    const inBody = ev.target instanceof Element && ev.target.closest('.about-body');
    if (!inBody || body.scrollHeight <= body.clientHeight + 1) ev.preventDefault();
  };
  dlg.addEventListener('wheel', hold, { passive: false });
  dlg.addEventListener('touchmove', hold, { passive: false });
  // (a finger that pulls the sheet down takes it along, and let go far enough down, or with a flick, the sheet is
  //  put away: his note of Sun 6 Dec 2026, 16:10, "I should be able to swipe down to dismiss it on my phone". A pull
  //  begins on the sheet's head, or on the card when it is scrolled to its top)
  const pull = attachPull(dlg, dlg.querySelector('.about-sheet'), {
    free: (t) => !!t.closest('.about-head') || (!!t.closest('.about-sheet') && body.scrollTop <= 0),
    still: calmMotion,
    go: () => close(),
  });

  return {
    open: show, close, back, go, refresh,
    isOpen: () => open,
    /** What the address says of the sheet: '' shut, '1' on the surface on the page, else where it stands. */
    token: () => (!open ? '' : stack.length < 2 ? '1' : tokenOf(top())),
    /** For the checks: where the sheet stands and what it shows. */
    state: () => {
      const p = top(), q = (s) => [...body.querySelectorAll(s)], text = (s) => (body.querySelector(s) || {}).textContent || '';
      return {
        pull: pull.state(),
        open, depth: Math.max(0, stack.length - 1), place: p ? p.t : '', id: p ? p.id : null, base: !!(p && p.base),
        own: p && p.t === 'card' ? !!CARDS[p.id] && !isGeneral(p.id) : false,
        name: text('.ab-name'), sig: text('.ab-sig'), hook: text('.ab-hook'), pills: q('.ab-pill').map((x) => x.textContent),
        people: q('.ab-people .ab-chip[data-go]').map((x) => (x.dataset.go || '').slice(2)), peopleShown: q('.ab-people .ab-chip[data-go]').filter((x) => !x.closest('[hidden]')).length, events: q('.ab-history:not(.ab-kindstory) .ab-ev .ab-head').map((x) => x.textContent),
        kindEvents: q('.ab-kindstory .ab-ev').length, links: q('.ab-linkt b').map((x) => x.textContent), kin: q('.ab-kinkey').map((x) => x.dataset.go),
        models: q('.ab-modkey').map((x) => x.querySelector('.ab-modpic').dataset.drawing), pictured: q('.ab-modpic[data-pic]').length, told: q('.ab-modtold:not([hidden])').map((x) => x.dataset.item.split(':').pop()),
        opened: p ? [...p.open] : [], cut: !!body.querySelector('.ab-cut'), put: !!body.querySelector('.ab-show[data-show]'), sources: q('.ab-sources a').map((x) => x.getAttribute('href')),
      };
    },
  };
}
