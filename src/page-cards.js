// page-cards.js — the cards of the cuts (#cards, each of them cut-card.js), and over them the row of chips: the features
// of the surface and the cuts a hand has made (#feats).

import { request } from './loop.js';
import { cutsOf, piecesOf, rangeOf, orderText } from './model.js';
import { keyOf } from './tree.js';
import { isFixedCut } from './page-ask.js';
import { cutCard } from './cut-card.js';
import { edgedByMirror } from './describe.js';

function syncCards(deps) {
  const sel = deps.page.choice.sel;
  for (const b of deps.getFeatsEl().querySelectorAll('.feat')) b.setAttribute('aria-pressed', String(sel.some((e) => keyOf(e) === b.dataset.key)));
  for (const card of deps.getCardsEl().querySelectorAll('.card')) {
    const on = sel.some((e) => e.c !== undefined && String(e.c) === card.dataset.cut) && (!card.dataset.kind || sel.filter((e) => String(e.c) === card.dataset.cut).length === 2);
    card.dataset.on = on ? '1' : '0';
    card.querySelector('.card-pick').setAttribute('aria-pressed', String(on));
  }
}

/** What a pointer held over a feature's chip is told. */
const FEATURE_SAYS = {
  cone: (x) => 'Cone point of order ' + x.order,
  cusp: () => 'A cusp: a cone point of order ∞ (its angle is 0, its tip infinitely far)',
  funnel: () => 'An open funnel: beyond its cuff, a closed geodesic, the surface flares out to infinity, and nothing is reflected',
  halfFunnel: () => 'An open half-funnel between two mirrors',
  mirror: () => 'A mirror: the surface ends there, and the pattern is reflected in it',
  cross: () => 'A crosscap: a one-sided glide-reflection core',
  corner: (x) => 'Mirror corner of order ' + x.order,
  'ideal-corner': () => 'Ideal mirror corner at infinity',
  crown: (x) => 'A crown: a mirror with corners of order ' + x.orders.map(orderText).join(', ') + ', hanging by its neck' + (x.orders.includes(Infinity) ? ' (a corner of order ∞ lies at infinity: two lines of the mirror that run to one point of the rim)' : ''),
  handle: (x, handles) => 'One end of the handle' + (handles > 1 ? ' ' + (x.o + 1) : ''),
};

/** The row of chips over the surface: every feature in its colour (the cone points, the two ends of each handle), every cut made by its number. A tap chooses, as a tap in a picture does. */
function buildFeats(deps) {
  const m = deps.page.view.m, box = deps.getFeatsEl(), open = piecesOf(m).filter((p) => (p.ends || []).length >= 4);
  // (the second Cut key ends the row, after the features and the cuts: page.css, #cut2)
  const cut2 = box.querySelector('#cut2'), cut2Held = document.activeElement === cut2;
  /** Is an end `is(end)` names on no piece that can still be cut? It is carved off already. */
  const isInside = (is) => !open.some((p) => (p.ends || []).some(is));
  /** A chip for the end `item`. dress(b): what it looks like; title: what a pointer held over it is told. */
  const chip = (item, dress, inside, title) => {
    const b = document.createElement('button');
    // (named by what a press on it chooses, for that lights it: syncCards. An open end of a rosette or a strip has another name in the list of features, and its chip never lit)
    b.type = 'button'; b.className = 'feat'; b.dataset.key = keyOf(item);
    dress(b);
    if (inside) b.dataset.inside = '1';
    b.title = title;
    b.addEventListener('click', () => deps.choose(deps.promote(item)));
    box.appendChild(b);
  };
  box.textContent = '';
  for (const x of deps.page.view.feats) {
    const inside = isInside((e) => keyOf(e) === keyOf(x.end));
    chip(x.end, (b) => { b.textContent = x.name; b.style.color = x.color; }, inside, inside
      ? (open.length ? 'Carved off already: a tap chooses its cut' : 'Nothing is left to cut round it')
      : (FEATURE_SAYS[x.kind] || FEATURE_SAYS.handle)(x, m.st.H || 0));
  }
  cutsOf(m).forEach((c, i) => {
    if (isFixedCut(c)) return;
    const inside = isInside((e) => e.c === c.id && e.s === undefined);
    chip({ c: c.id }, (b) => { b.dataset.cut = '1'; b.innerHTML = `<span class="no">${i + 1}</span>cut`; }, inside, inside
      ? 'The cut ' + (i + 1) + ' is used up (a pair of pants on either side)' + (open.length ? ': a tap chooses the cut round it' : '')
      : 'The cut ' + (i + 1) + ', as a feature');
  });
  box.appendChild(cut2);
  if (cut2Held) cut2.focus({ preventScroll: true });
  syncCards(deps);
}

/** What stands in the cards' place where there is no cut. features: how many the surface has. */
function noCutsText(m, features) {
  if (m.kind === 'B') return 'No cuts: a bad orbifold admits no constant-curvature geometry.';
  if (m.kind === 'S') return 'No cuts: spherical orbifolds are rigid.';
  if (m.kind === 'E' && m.euclid) return m.st.rosette ? 'No cuts: a rosette is rigid.' : m.st.frieze ? 'No cuts: friezes are rigid strips.' : 'No cuts: this flat wallpaper is rigid.';
  if (m.kind === 'H' && m.st.mirrorDouble) return `No cuts: this ${edgedByMirror(m.st.orders.length)} is rigid.`;
  return features <= 3 ? 'No cuts: a pair of pants has no shape to change.' : 'No cuts yet';
}

function buildCards(deps) {
  const m = deps.page.view.m, box = deps.getCardsEl(), cuts = cutsOf(m), reach = rangeOf(m);
  box.textContent = '';
  box.style.setProperty('--n', String(Math.max(1, cuts.length)));           // (how many tabs share the tabs' line: page.css)
  if (!cuts.length) {
    const p = document.createElement('p'); p.className = 'empty';
    p.textContent = noCutsText(m, deps.page.view.feats.length);
    box.appendChild(p);
  } else {
    const shownDots = new Set();
    cuts.forEach((c, i) => { box.appendChild(cutCard(deps, c, i, reach, shownDots)); });
    deps.syncOpen();
  }
  buildFeats(deps);
}

export function createPageCards({ page, parts, dom: { $ } }) {
  const { slide, choose, promote, joinNow } = parts.cuts, { showCut } = parts.places, { syncOpen } = parts.layout;
  /** Where the cards stand, and what a hand on one of them does to the page. */
  const deps = {
    page, slide, choose, promote, joinNow, showCut, syncOpen,
    getCardsEl: () => $('cards'), getFeatsEl: () => $('feats'),
    onTwistInput: (cutId) => { clearTimeout(page.hand.twistOff); page.hand.twisting = cutId; },
    onTwistChange: () => { clearTimeout(page.hand.twistOff); page.hand.twistOff = setTimeout(() => { page.hand.twisting = null; page.pane.dirty3 = true; request(); }, 900); },
    onSliderChange: () => {
      clearTimeout(page.hand.slideRestTimer); page.hand.slideRestTimer = 0; page.hand.slideUntil = 0; page.hand.probedSlideId = null;
      parts.cuts.flushSlide(false); parts.cuts.ensureGeoFresh(); parts.pane.settleAll();
      if (parts.layout.shown2()) {
        const preScene = parts.pane.paneBuild(false);
        if (preScene && parts.layout.shown2()) { page.pane.dirty2 = false; parts.loop.draw2(preScene); }
      } else if (parts.pane.want && page.print.kind === 'commas') parts.pane.stale = true;
      parts.url.address();
    },
    onPointChange: () => { parts.fluid.setOverlayDirty(true); page.pane.dirty2 = page.pane.dirty3 = true; request(); },
  };
  return {
    buildCards: () => buildCards(deps),
    syncCards: () => syncCards(deps),
  };
}
