// page-about.js — the (i) card and the page: what the card (about.js) is told of the surface that is up, and what a press
// in it does.
//
//   about                       the card; null on a page that has none
//   setInfo(on, quiet, token)   the card is opened, at the entry `token`, or closed
//   infoUp()                    whether it is open

import { makeModel, parseSignature, sigOf, sigText } from './model.js';
import { describe, legendOf } from './describe.js';
import { createAbout } from './about.js';
import { CARDS, cardFor, sigOfCard } from './cards.js';

export function createPageAbout({ page, parts, dom: { $, infoBtn } }) {
  /** What the card is told of the surface that is up. */
  function aboutNow() {
    if (!page.view.m) return null;
    const sig = sigOf(page.view.m);
    let parting = '';
    if (page.layout.decomposing) { try { parting = describe(sig).parting; } catch { parting = ''; } }
    return {
      sig, text: sigText(page.view.m), want: page.choice.card, drawing: page.layout.mainTab === 'surface' ? parts.surfaceViews.front() : '', cutting: page.layout.decomposing, parting, legend: page.layout.decomposing ? legendOf(page.view.feats) : [], unfolded: parts.guests.unfNow()?.told() ?? null,
      tries: page.view.m.kind === 'B' && page.view.m.st.spec && page.view.m.st.spec.tries ? page.view.m.st.spec.tries : null,
    };
  }
  /** The card is opened, at the entry `token`, or closed. */
  function setInfo(on, quiet = false, token = null) {
    if (!about) return;
    on = !!on;
    if (on !== about.isOpen()) { if (on) about.open(token, quiet); else about.close(quiet); }
    if (infoBtn) infoBtn.setAttribute('aria-expanded', String(about.isOpen()));
  }

  const about = $('about') && infoBtn ? createAbout({ dialog: $('about'), back: $('about-back'), close: $('about-close'), body: $('about-body') }, {
    current: aboutNow, canShow: (id) => !!sigOfCard(id),
    onShow: (id) => { const r = sigOfCard(id); if (!r) return; parts.load.load(makeModel(r), { card: id }); $('custom-in').value = CARDS[id].sig; parts.sigField?.syncCost(r); parts.layout.surfaceForBad(); },
    // (a press on a model's key: its surface, the 3D view, and the model in it. The scissors and Unfold work on the page's own figure, and are put away first. The surface that is on the page stays as it is, with the
    // Lengths and the Twists that it has, from whichever of its cards the press comes)
    onModel: (drawing, id) => {
      const r = id && cardFor(sigOf(page.view.m), page.choice.card).id !== id ? sigOfCard(id) : null;
      if (r) { parts.load.load(makeModel(r), { card: id }); $('custom-in').value = CARDS[id].sig; parts.sigField?.syncCost(r); }
      if (page.layout.decomposing) parts.layout.setDecompose(false);
      parts.guests.closeGuests(true);
      if (page.layout.mainTab !== 'surface') parts.layout.setMain('surface');
      setInfo(false, true);
      parts.meters.getSkipLog()?.recordEvent('info', { to: 'close', label: drawing });
      parts.surfaceViews.set(drawing);
      parts.url.address();
    },
    paint: (el, drawing, cords) => parts.surfaceViews.picture(el, drawing, 56, cords, 'card'), unpaint: () => parts.surfaceViews.rest('card'),
    onTry: (text) => { try { const r = parseSignature(text); if (r && r.orders) parts.load.load(makeModel(r)); } catch { /* ignore */ } },
    onOpen: () => { parts.popups.closePopups(); parts.chrome.hostFoot(); },
    onChange: () => {
      if (infoBtn) infoBtn.setAttribute('aria-expanded', String(about.isOpen()));
      parts.meters.getSkipLog()?.recordEvent('info', { to: about.isOpen() ? 'open' : 'close', label: about.token() || '' });
      if (page.view.m) parts.url.address();
    },
    from: infoBtn,
  }) : null;

  return { about, setInfo, infoUp: () => !!(about && about.isOpen()) };
}
