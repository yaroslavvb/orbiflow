// page-cards.js — Cards, sliders, feature chips UI & cut-card builders extracted from page.js.

import { makeModel, parseSignature, cutsOf, piecesOf, setLen, setTw, rangeOf, orderText } from './model.js';
import { keyOf } from './tree.js';
import { tabDots } from './tab-dots.js';

export const escHtml = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;');

const fmtTw = (v) => (Math.abs(v) < 5e-4 ? 0 : v).toFixed(3);

/** The target on a card: bring this cut to the middle of the pattern. */
const TARGET = '<svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><circle cx="10" cy="10" r="5.2"/><path d="M10 1.8v3.2M10 15v3.2M1.8 10h3.2M15 10h3.2"/><circle cx="10" cy="10" r="1.3" fill="currentColor" stroke="none"/></svg>';

export function triesHtml(tries) {
  if (!tries || !tries.length) return '';
  return ' Try a valid neighbour: ' + tries.map((t) => `<button class="try-btn" type="button" data-try="${escHtml(t)}">${escHtml(t.replace(/\*/g, '∗'))}</button>`).join(' ');
}

export function wireTryButtons(root, onLoad) {
  if (!root) return;
  for (const b of root.querySelectorAll('.try-btn')) {
    b.addEventListener('click', () => {
      const r = parseSignature(b.dataset.try || '');
      if (r && r.orders) onLoad(makeModel(r));
    });
  }
}

/**
 * The two sides of a cut as they are named, each a list of its features: the smaller side first, and of two equal
 * sides the one the surface's tree has first; a mirror, a crown, a funnel or a crosscap has itself alone.
 */
export function sidesOf(c, featAt) {
  const known = (ks) => (ks || []).map((k) => featAt.get(k)).filter(Boolean);
  const s = c.sides || [[], []];
  if (c.label) return [known(s[0]), known(s[1])];
  if (c.mir !== undefined || c.crown !== undefined || c.cross !== undefined || c.halfFunnel !== undefined || c.elementary === 'f*' || c.elementary === 'fx') return [known(s[0]), []];
  return c.o !== undefined || (s[0] || []).length <= (s[1] || []).length ? [known(s[0]), known(s[1])] : [known(s[1]), known(s[0])];
}

/** A cut in words: its features by their names, the two sides parted by a bar ("P3 Q3 | R3 S3"). What its tab is called, and what a pointer held over the tab is told. */
export function partsText(c, featAt) {
  const [a, b] = sidesOf(c, featAt), words = (xs) => xs.map((x) => x.name).join(' ');
  return a.length && b.length ? words(a) + ' | ' + words(b) : words(a) || words(b) || c.label || 'cut';
}

/** Compact colored dot badge for a cut's tab (tab-dots.js), or label text when feature-free. */
export function dotsHtml(c, featAt, used = null) {
  const [a, b] = sidesOf(c, featAt), byKey = new Map([...a, ...b].map((x) => [x.key, x]));
  const xs = tabDots(a.map((x) => x.key), b.map((x) => x.key), { waist: c.o !== undefined, used }).map((k) => byKey.get(k));     // (tab-dots.js)
  if (!xs.length) return `<span class="parts">${escHtml(c.label || 'cut')}</span>`;
  return `<span class="dots" data-n="${xs.length}" aria-hidden="true">${xs.map((x) => `<i data-f="${x.i}" style="background:${x.color}"></i>`).join('')}</span>`;
}

/** Two-finger horizontal trackpad drag across a slider's row adjusts its value directly while leaving vertical scroll untouched. */
export function wheelSlide(inp) {
  const row = inp.closest('.row') || inp;
  let lock = '', sx = 0, sy = 0, value = null, rest = 0, cachedW = 0;
  row.addEventListener('wheel', (ev) => {
    if (ev.ctrlKey || inp.disabled) return;                                 // (a pinch is no drag)
    const unit = ev.deltaMode === 1 ? 16 : ev.deltaMode === 2 ? 120 : 1, dx = ev.deltaX * unit, dy = ev.deltaY * unit;
    clearTimeout(rest);
    rest = setTimeout(() => { const moved = value !== null; lock = ''; sx = sy = 0; value = null; cachedW = 0; if (moved) inp.dispatchEvent(new Event('change', { bubbles: true })); }, 180);
    if (!lock) { sx += dx; sy += dy; if (Math.abs(sx) + Math.abs(sy) >= 3) lock = Math.abs(sx) > Math.abs(sy) ? 'x' : 'y'; }
    if (lock === 'y' || (!lock && Math.abs(dx) <= Math.abs(dy))) return;     // (the page scrolls)
    ev.preventDefault();
    if (!dx) return;
    // (the knob follows the fingers: with macOS's natural scrolling they give a negative deltaX going right; WebKit says when it is the other way)
    const dir = ev.webkitDirectionInvertedFromDevice === false ? 1 : -1, lo = Number(inp.min), hi = Number(inp.max);
    if (value === null) { value = Number(inp.value); cachedW = inp.getBoundingClientRect().width || 200; }
    const w = cachedW || 200;
    value = Math.max(lo, Math.min(hi, value + (dir * dx * (hi - lo)) / w));
    const before = inp.value;
    inp.value = String(value);
    if (inp.value !== before) {
      inp.dispatchEvent(new Event('input', { bubbles: true }));
      // (the slider now shows what the surface took: further than a step from what was asked, it was refused)
      const got = Number(inp.value), step = Number(inp.step) || 0.01;
      if (Math.abs(got - value) > step) value = got;
    }
  }, { passive: false });
}

export function syncCards(deps) {
  const sel = deps.getSel();
  const featsBox = deps.getFeatsEl();
  const cardsBox = deps.getCardsEl();
  for (const b of featsBox.querySelectorAll('.feat')) b.setAttribute('aria-pressed', String(sel.some((e) => keyOf(e) === b.dataset.key)));
  for (const card of cardsBox.querySelectorAll('.card')) {
    const on = sel.some((e) => e.c !== undefined && String(e.c) === card.dataset.cut) && (!card.dataset.kind || sel.filter((e) => String(e.c) === card.dataset.cut).length === 2);
    card.dataset.on = on ? '1' : '0';
    card.querySelector('.card-pick').setAttribute('aria-pressed', String(on));
  }
}

/** The row of chips over the surface: every feature in its colour (the cone points, the two ends of each handle), every cut made by its number. A tap chooses, as a tap in a picture does. */
export function buildFeats(deps) {
  const m = deps.getModel();
  const feats = deps.getFeats();
  const box = deps.getFeatsEl(), ps = piecesOf(m), open = ps.filter((p) => (p.ends || []).length >= 4);
  box.textContent = '';
  for (const x of feats) {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'feat'; b.dataset.key = x.key; b.textContent = x.name; b.style.color = x.color;
    if (!open.some((p) => (p.ends || []).some((e) => keyOf(e) === x.key))) b.dataset.inside = '1';
    b.title = b.dataset.inside
      ? (open.length ? 'Carved off already: a tap chooses its cut' : 'Nothing is left to cut round it')
      : x.kind === 'cone' ? 'Cone point of order ' + x.order
      : x.kind === 'cusp' ? 'A cusp: a cone point of order ∞ (its angle is 0, its tip infinitely far)'
      : x.kind === 'funnel' ? 'An open funnel: beyond its cuff, a closed geodesic, the surface flares out to infinity, and nothing is reflected'
      : x.kind === 'halfFunnel' ? 'An open half-funnel between two mirrors'
      : x.kind === 'mirror' ? 'A mirror: the surface ends there, and the pattern is reflected in it'
      : x.kind === 'cross' ? 'A crosscap: a one-sided glide-reflection core'
      : x.kind === 'corner' ? 'Mirror corner of order ' + x.order
      : x.kind === 'ideal-corner' ? 'Ideal mirror corner at infinity'
      : x.kind === 'crown' ? 'A crown: a mirror with corners of order ' + x.orders.map(orderText).join(', ') + ', hanging by its neck' + (x.orders.includes(Infinity) ? ' (a corner of order ∞ lies at infinity: two lines of the mirror that run to one point of the rim)' : '')
      : 'One end of the handle' + ((m.st.H || 0) > 1 ? ' ' + (x.o + 1) : '');
    b.addEventListener('click', () => deps.choose(deps.promote(x.end)));
    box.appendChild(b);
  }
  cutsOf(m).forEach((c, i) => {
    if (deps.isFixedCut(c)) return;
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'feat'; b.dataset.key = 'c' + c.id; b.dataset.cut = '1';
    b.innerHTML = `<span class="no">${i + 1}</span>cut`;
    if (!open.some((p) => (p.ends || []).some((e) => e.c === c.id && e.s === undefined))) b.dataset.inside = '1';
    b.title = b.dataset.inside ? 'The cut ' + (i + 1) + ' is used up (a pair of pants on either side)' + (open.length ? ': a tap chooses the cut round it' : '') : 'The cut ' + (i + 1) + ', as a feature';
    b.addEventListener('click', () => deps.choose(deps.promote({ c: c.id })));
    box.appendChild(b);
  });
  syncCards(deps);
}

export function buildCards(deps) {
  const m = deps.getModel();
  const feats = deps.getFeats();
  const featAt = deps.getFeatAt();
  const box = deps.getCardsEl(), cuts = cutsOf(m), R = rangeOf(m);
  box.textContent = '';
  box.style.setProperty('--n', String(Math.max(1, cuts.length)));           // (how many tabs share the tabs' line: page.css)
  if (!cuts.length) {
    const p = document.createElement('p'); p.className = 'empty';
    p.textContent = m.kind === 'B'
      ? 'No cuts: a bad orbifold admits no constant-curvature geometry.'
      : m.kind === 'S'
      ? 'No cuts: spherical orbifolds are rigid.'
      : m.kind === 'E' && m.euclid
      ? (m.st.rosette ? 'No cuts: a rosette is rigid.' : m.st.frieze ? 'No cuts: friezes are rigid strips.' : 'No cuts: this flat wallpaper is rigid.')
      : m.kind === 'H' && m.st.mirrorDouble
      ? 'No cuts: this mirror polygon is rigid.'
      : feats.length <= 3
      ? 'No cuts: a pair of pants has no shape to change.'
      : 'No cuts yet';
    box.appendChild(p); buildFeats(deps); return;
  }
  const shownDots = new Set();
  cuts.forEach((c, i) => {
    const card = document.createElement('article');
    card.className = 'card'; card.dataset.cut = String(c.id);
    const hi = Math.max(R.hi, Math.ceil(c.len * 10) / 10), lo = Math.min(R.lo, Math.max(0.05, Math.floor(c.len * 10) / 10));
    const waist = c.o !== undefined;
    const halfFunnel = c.halfFunnel !== undefined;
    const funnel = !!c.open && !halfFunnel;
    const mirror = c.mir !== undefined && !c.open && !halfFunnel;
    const cross = c.cross !== undefined;
    const arc = c.arc !== undefined;
    const crown = c.crown !== undefined;
    const twoCrown = !!c.twoCrown;
    const fixed = deps.isFixedCut(c);
    const noTwist = c.hasTwist === false || (c.hasTwist !== true && (mirror || funnel || halfFunnel || cross || arc || !!c.elementary));
    const kindLabel = waist ? 'handle' : halfFunnel ? 'half-funnel' : funnel ? 'funnel' : mirror ? 'mirror' : cross ? 'crosscap' : arc ? 'arc' : crown ? 'crown' : twoCrown ? 'neck' : '';
    const pickTitle = waist ? "The handle's waist: choose its two ends" : halfFunnel ? 'Choose this half-funnel' : funnel ? "The funnel's cuff: choose the funnel as a feature" : mirror ? 'Choose this mirror as a feature' : cross ? 'Choose this crosscap as a feature' : arc ? 'Orthogeodesic arc across the mirror polygon' : crown || twoCrown ? "The crown's neck: choose the crown as a feature" : 'Choose this cut as a feature';
    // (the tab says which cut it is by its number and its dots; its features' names, and what kind of cut it is,
    // are what it is called and what a pointer held over it is told)
    const called = `Cut ${i + 1}: ${partsText(c, featAt)}${kindLabel ? ' (' + kindLabel + ')' : ''}`;
    const mark = dotsHtml(c, featAt, shownDots);
    if (kindLabel) card.dataset.kind = kindLabel;
    // (the cut's two keys, its target and Join, are one group: on the tabs' line they stand at its end together)
    const tools = (m.kind === 'H' && !m.st.elementary ? `<button class="btn-icon show" type="button" title="Bring this cut to the middle of the pattern" aria-label="Bring cut ${i + 1} to the middle of the pattern">${TARGET}</button>` : '') + (fixed ? '' : '<button class="btn-quiet join" type="button" title="Join the two pieces again">Join</button>');
    if (!mark.startsWith('<span class="dots"')) card.dataset.word = '1';    // (a word, not dots: its tab is as wide as the word)
    card.innerHTML = `<div class="card-head"><button class="card-pick" type="button" aria-pressed="false" aria-label="${escHtml(called)}" title="${escHtml(called)}. ${pickTitle}"><span class="no">${i + 1}</span>${mark}</button>${tools ? `<span class="card-tools">${tools}</span>` : ''}</div>
<div class="row"><label for="len${c.id}">Length</label><input id="len${c.id}" type="range" min="${lo}" max="${hi}" step="0.01" value="${c.len}"><output>${c.len.toFixed(2)}</output></div>` + (noTwist ? '' : `
<div class="row"><label for="tw${c.id}">Twist</label><input id="tw${c.id}" type="range" min="-0.5" max="0.5" step="0.001" value="${c.tw}"><output>${fmtTw(c.tw)}</output></div>`);
    const [len, tw] = card.querySelectorAll('input'), [lenOut, twOut] = card.querySelectorAll('output');
    let lastLenText = lenOut.textContent, lastTwText = twOut ? twOut.textContent : '';
    len.addEventListener('input', () => {
      const nextLenVal = Number(len.value);
      const model = deps.getModel();
      deps.slide(() => setLen(model, c.id, nextLenVal, true), c.id);
      const now = (cutsOf(model).find((q) => q.id === c.id) || c).len;
      if (Math.abs(now - nextLenVal) > 0.006) {
        const nextStr = String(now);
        if (len.value !== nextStr) len.value = nextStr;
      }
      const nextText = now.toFixed(2);
      if (nextText !== lastLenText) { lastLenText = nextText; lenOut.textContent = nextText; }
    });
    if (tw) tw.addEventListener('input', () => {
      deps.onTwistInput(c.id);
      const nextTwVal = Number(tw.value);
      const model = deps.getModel();
      deps.slide(() => setTw(model, c.id, nextTwVal, true), c.id);
      const nextText = fmtTw(nextTwVal);
      if (nextText !== lastTwText) { lastTwText = nextText; twOut.textContent = nextText; }
    });
    if (tw) tw.addEventListener('change', () => deps.onTwistChange());
    for (const el of [len, tw]) if (el) el.addEventListener('change', () => deps.onSliderChange());
    for (const el of [len, tw]) if (el) wheelSlide(el);
    card.querySelector('.card-pick').addEventListener('click', () => {
      if (waist) { deps.choose(null); deps.choose(deps.promote({ c: c.id, s: 0 })); deps.choose(deps.promote({ c: c.id, s: 1 })); }
      else deps.choose(deps.promote({ c: c.id }));
    });
    const point = (on) => {
      const curActive = deps.getActive();
      const next = on ? c.id : (curActive === c.id ? null : curActive);
      if (next !== curActive) { deps.setActive(next); deps.onPointChange(); }
    };
    card.addEventListener('pointerenter', () => point(true)); card.addEventListener('pointerleave', () => point(false));
    card.addEventListener('focusin', () => point(true)); card.addEventListener('focusout', () => point(false));
    if (!fixed) card.querySelector('.join').addEventListener('click', () => deps.joinNow(c.id));
    const show = card.querySelector('.show');
    if (show) show.addEventListener('click', () => deps.showCut(c.id));
    box.appendChild(card);
  });
  deps.syncOpen();
  buildFeats(deps);
}

export function createCardsUI(deps) {
  return {
    sidesOf: (c) => sidesOf(c, deps.getFeatAt()),
    partsText: (c) => partsText(c, deps.getFeatAt()),
    dotsHtml: (c, used = null) => dotsHtml(c, deps.getFeatAt(), used),
    wheelSlide,
    buildCards: () => buildCards(deps),
    buildFeats: () => buildFeats(deps),
    syncCards: () => syncCards(deps),
    triesHtml,
    wireTryButtons: (root) => wireTryButtons(root, deps.onLoadModel),
  };
}
