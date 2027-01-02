// page-layout.js — which picture is in front, and how the page is laid out round it.
//
//   setMain(tab)            the pattern or the surface in front; both are up on a wide page while the scissors are on
//   setDecompose(on)        the scissors: the surface can be cut, and its cuts' cards are up
//   setToy(on)              the phone's compact page
//   syncOpen()              the cuts' cards: which is open, and whether they are tabs
//   startLayout()           the page's first layout, and what a window that changes its shape asks for
//   rowKeys(), standReset() the keys beside the field are those of the picture in front, and the target stands with it
//   shown2(), shown3()      is the pattern in sight, and the surface; both(), figureAlone()
//   frontPane()             how large the picture in front is, px, whichever of the two that is
//   patternNeeded()         is the pattern painted: in sight, or worn by the Surface
// and wholeWindow(parts): on a wide window the picture takes all of it

import { request } from './loop.js';
import { defineFlag, flag, onFlagsChange } from './flags.js';
import { FN_PRINT } from './print-kinds.js';
import { canUseFnPrint } from './print-on.js';
import { toyOf, withoutToy } from './toy.js';
import { theLine } from './card-line.js';

/**
 * The picture on the whole window, the controls over its top right corner, on every window that is wider than it is
 * tall (page.css, `html.bleed`, which the template has from the start, so that no other layout shows first). His
 * notes of Fri 11 Dec 2026, 16:38: "I want to redesign the layout on, horizontal surfaces like iPad to use the whole
 * space ... the OrbiFlow, control can be on the top right, maybe with the opacity similar to the opacity of the
 * current catalog card", and 18:24: "this huge empty space underneath the Orbiflow controls on the right, they should
 * really be used". opt=layout.bleed:0 in the address gives the layouts of before.
 */
export function wholeWindow(parts) {
  defineFlag('layout.bleed', true, { desc: 'On a wide window the picture takes all of it and the controls stand over its top right corner' });
  const syncBleed = () => {
    document.documentElement.classList.toggle('bleed', !!flag('layout.bleed'));
    if (parts.layout) { parts.layout.invalidateLayouts(); parts.layout.redrawAll(); }                         // (as the page opens there is nothing to lay out yet)
  };
  syncBleed();
  onFlagsChange(syncBleed);
}

export function createPageLayout({ page, ask: { paintingTorus }, parts, dom }) {
  const { disc, stage, fluid } = parts;
  const print = page.print;
  const { $, rootEl, still, stage2, stage3El, workEl, slotMain, slotSmall, barEl, decBtn, cutBtnEl } = dom;
  page.layout.decomposing = !workEl;                                             // (a page with no place for one picture alone has both up, and the scissors on)

  const wideMq = workEl && typeof window.matchMedia === 'function' ? window.matchMedia('(min-width: 900px)') : null;
  const shortSideMq = workEl && typeof window.matchMedia === 'function' ? window.matchMedia('(min-width: 640px) and (min-aspect-ratio: 5/4) and (pointer: coarse) and (max-height: 560px)') : null;
  const shortSide = () => !!shortSideMq && shortSideMq.matches && !document.documentElement.classList.contains('toy');
  /** The scissors are off, to a reader of the screen, where a press would open nothing: on such a surface, while they
   *  are not on. (Scissors that are on can always be put away.) */
  const syncDecOff = () => {
    if (!decBtn) return;
    const off = String(decBtn.dataset.none === '1' && !page.layout.decomposing);
    if (decBtn.getAttribute('aria-disabled') !== off) decBtn.setAttribute('aria-disabled', off);
  };
  /** Is there room for the two pictures side by side? They are, once the scissors are on. */
  const roomy = () => !workEl || !wideMq || (wideMq.matches && !shortSide());
  const both = () => roomy() && (!workEl || !wideMq || page.layout.decomposing);
  const shown2 = () => both() || page.layout.mainTab === 'pattern';
  const shown3 = () => both() || page.layout.mainTab === 'surface';
  /** The pattern is painted: it is in sight, or the Surface wears it, or waits for its first picture to wear (page-print.js, takeUp). */
  const patternNeeded = () => shown2() || paintingTorus() || print.torusMode === 'tiled' || (print.torusMode === 'coming' && fluid.isAwaited());
  /** What a press of a tab brings waits for the programs that it is drawn with. */
  const isComing = () => (shown3() && stage.awaiting()) || fluid.isAwaited() || (!fluid.isActive() && !!disc.awaitsPainter?.());
  const defaultTabOf = (model) => (model && model.kind === 'B' ? 'surface' : 'pattern');
  /** The famous orbifolds' sheet lies over the pattern, as it does on a phone: a strip at its edge is no sight of it.
   *  (The ⓘ's card lets the pattern through, by his word of Sat 5 Dec 2026, 23:40, and hides nothing.) */
  function bookOver() {
    const d = $('famous');
    if (!d || !d.open) return false;
    const p = stage2.getBoundingClientRect(), s = d.firstElementChild.getBoundingClientRect();
    const w = Math.min(p.right, s.right) - Math.max(p.left, s.left), h = Math.min(p.bottom, s.bottom) - Math.max(p.top, s.top);
    return w > 0 && h > 0 && w * h > 0.9 * p.width * p.height;
  }
  function surfaceForBad() {
    if (!page.view.m || page.view.m.kind !== 'B' || page.layout.mainTab !== 'pattern') return;
    setMain('surface'); page.layout.tabForBad = true;
  }

  const invalidateLayouts = () => { disc.invalidateSize(); disc.invalidateRect(); stage.invalidateRect(); fluid.invalidateSize(); };
  const redrawAll = () => { fluid.markDirty(); page.pane.dirty2 = page.pane.dirty3 = true; request(); };
  const onMq = (el, fn) => { if (el) (el.addEventListener ? el.addEventListener('change', fn) : el.addListener?.(fn)); };

  /** The pattern's target (the key that centres it: a round arrow until Thu 17 Dec 2026, when his note of 11:48 asked for
   *  an icon that "represent[s] centering") stands in the row of keys; with both pictures up it stands on the pattern, as the figure's
   *  stands on the figure: the two, equal and one over the other, could not be told apart there. */
  const resetEl = $('reset2'), patKeysEl = $('pat-keys');
  function standReset() {
    const on = !!workEl && both(), home = on ? stage2 : patKeysEl;
    if (!resetEl || !home || resetEl.parentElement === home) return;
    const held = document.activeElement === resetEl;
    home.append(resetEl);
    resetEl.classList.toggle('on-stage', on); resetEl.classList.toggle('bar-key', !on);
    if (held) resetEl.focus({ preventScroll: true });
  }

  function setMain(tab, quiet = false) {
    parts.cuts.ensureGeoFresh();
    if (!workEl || (tab !== 'pattern' && tab !== 'surface')) return;
    page.layout.tabForBad = false;
    if (tab !== 'surface') { if (parts.print.lent()) parts.openHand.stays(); parts.guests.closeGuests(true); parts.surfaceViews?.close(false); }
    if (tab === 'surface') { parts.printMenu.closePrintMenu(false); if (!both()) { parts.popups.closeViewsNote(false); parts.timeColor.tcDialog.close(false); } }
    const prevTab = page.layout.mainTab;
    const big = tab === 'pattern' ? stage2 : stage3El, small = tab === 'pattern' ? stage3El : stage2;
    const changed = tab !== page.layout.mainTab || big.parentElement !== slotMain;
    // (what the page has to ask its card comes after the first pictures of the other one: they are the dearest there are. `quiet`: no press, the page is opened so)
    if (changed && !quiet) theLine.hush(isComing);
    page.layout.mainTab = tab;
    if (tab === 'pattern') print.unpainted = false;
    // (a throw ends here: the Pattern's stage is laid for the figure from now on, and there it went on out of sight, by hundreds of units in a second)
    if (big.parentElement !== slotMain) { disc.stop(); disc.letGo(); slotSmall.append(small); slotMain.append(big); }
    if (cutBtnEl.parentElement !== big) big.prepend(cutBtnEl);
    workEl.dataset.main = tab;
    if (barEl) barEl.dataset.main = tab;
    for (const b of document.querySelectorAll('.tab')) { const on = b.dataset.tab === tab; b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1; }
    slotMain.setAttribute('aria-labelledby', 'tab-' + tab);
    parts.print.syncTorus();
    rowKeys();
    if (!changed) return;
    const skipLog = parts.meters.getSkipLog();
    if (skipLog && !quiet) { skipLog.onViewChange('tab'); skipLog.recordEvent('tab', { from: prevTab, to: tab }); }
    parts.meters.endStreak();
    parts.meters.fidelity.suppress(450, { keepBlankWatch: true });
    parts.meters.governor.newView();      // (the Jets that the figure wears are another picture. And with the Surface alone in sight nobody would give it its steps back: governor-softer.js, look)
    parts.meters.governor.suppressMotionAdaptation(1200);
    parts.meters.governor.resetWindow();
    if (!shown3()) stage.stop();
    invalidateLayouts();
    if (shown2() && parts.pane.stale) { parts.pane.stale = false; parts.pane.paneBuild(false, true); }
    parts.play.sightChanged();                                        // (Play waits while the pattern is away, and goes on when it is back)
    redrawAll();
    if (!quiet) parts.url.address();
  }

  /** The Surface alone is in front: its figure, Unfold or Zip it up. */
  const figureAlone = () => !both() && page.layout.mainTab === 'surface';
  const frontPane = () => (slotMain ? { width: slotMain.clientWidth, height: slotMain.clientHeight } : null);
  /** The figure, or the patch of Zip it up, as it stands when it is opened. (Unfold is seen through the figure's camera; what a hand has done with its open tile and the copies is taken back; and at its end the Pattern stands there, and goes home.) */
  const resetFigure = () => { if (parts.print.lent()) parts.places.wayHome(); else if (parts.openHand.on()) parts.openHand.comeBack(); else (parts.guests.zipNow() || stage).resetView(); };
  /**
   * The keys beside the field are those of the picture in front, each in its one place. His words of Fri 11 Dec 2026,
   * 16:40, of the Surface: "The pattern visualization has a play, reload, and full screen. I think I should still have
   * the same, three buttons. the reload one just puts it in the standard location." So over the figure the target (then a round arrow)
   * stands where the pattern's stands and puts the figure back; the one in the figure's corner, which it was until then,
   * is there only while both pictures are up and each has its own. What Play is to do over a figure is his to say: it
   * is not there, and its place is kept, so that no key moves.
   */
  const rowSays = {};
  function rowKeys() {
    const keys = $('pat-keys'), back = $('reset2'), own = $('reset3'), fig = figureAlone();
    if (!keys || !back || !own) return;
    if (!rowSays.pattern) { rowSays.pattern = [back.getAttribute('aria-label'), back.title, keys.getAttribute('aria-label')]; rowSays.surface = [own.getAttribute('aria-label'), own.title, 'The surface']; }
    keys.style.display = fig ? 'inline-flex' : ''; keys.style.visibility = fig ? 'hidden' : '';
    back.style.visibility = fig ? 'visible' : '';
    const [label, title, group] = rowSays[fig ? 'surface' : 'pattern'];
    back.setAttribute('aria-label', label); back.title = title;
    if (fig) { back.removeAttribute('aria-haspopup'); back.removeAttribute('aria-expanded'); parts.centre?.centrePop.close(false); }
    else { back.setAttribute('aria-haspopup', 'menu'); back.setAttribute('aria-expanded', String(!!parts.centre?.centrePop.isOpen())); }
    // (Play has no key there, nor under the scissors, and its card goes with that. Until Wed 30 Dec 2026 it lay over the figure and Unfold's key, and a way pressed in it set the pattern going out of sight)
    if (fig || page.layout.decomposing) parts.paths?.pathPop.close(false);
    keys.setAttribute('aria-label', group);                                    // (the keys' group, as a reader of the screen is told it)
    own.hidden = !both();
  }
  function setDecompose(on, quiet = false) {
    parts.cuts.ensureGeoFresh();
    on = !workEl || !!on;
    const changed = on !== page.layout.decomposing;
    page.layout.decomposing = on;
    if (workEl) workEl.dataset.dec = on ? '1' : '0';
    if (barEl) barEl.dataset.dec = on ? '1' : '0';
    if (decBtn) { for (const says of ['aria-pressed', 'aria-expanded']) decBtn.setAttribute(says, String(on)); syncDecOff(); }
    if (!changed) return;
    if (on && workEl) parts.guests.closeGuests();
    parts.print.syncTorus(false, false);
    if (!on && page.layout.mainTab === 'surface') parts.print.makeOpening();   // (it was not made ahead under the scissors: a press of Unfold is to find it)
    setToy(toyDue(), { quiet: true });
    standReset();
    parts.meters.fidelity.suppress(450);
    const skipLog = parts.meters.getSkipLog();
    if (skipLog && !quiet) skipLog.recordEvent('decompose', { to: on ? 'on' : 'off' });
    if (!shown3()) stage.stop();
    if (on) parts.play.stopPlay();
    page.pane.tagsSeeded = false;
    disc.resetNames();
    rowKeys();
    parts.about?.about?.refresh();
    if (!on && !quiet && page.view.m) { parts.cuts.flushSlide(false); page.choice.sel = []; page.choice.pv = null; page.choice.active = null; parts.words.say(); parts.cards.syncCards(); }
    invalidateLayouts();
    if (shown2() && parts.pane.stale) { parts.pane.stale = false; parts.pane.paneBuild(false, true); }
    stage.setCuff(on, still || !page.figure.cuffSet);
    redrawAll();
    parts.copies?.drawUi.sync();   // (Draw's bar: the page is laid out anew, and the bar has another place)
    // (nor in the place of a choice of his, and Plain is one)
    if (on && !page.choice.printExplicit && !print.unpainted && print.kind !== FN_PRINT && canUseFnPrint(page.view.m)) {
      parts.print.setPrint(FN_PRINT, false, { explicit: false, quiet: true });
    }
    if (!quiet) { parts.url.address(); if (on) parts.chrome.reveal($('bench')); }
    // (with the Pattern alone in front no shape is asked for: it is made in the page's spare time, for the cut to go over the side of it that one will see, page-cuts.js, choose)
    if (on) parts.body.makeAhead();
  }

  const phoneMq = typeof window.matchMedia === 'function' ? window.matchMedia('(max-width: 600px)') : null;
  const toyDue = () => page.layout.toyAsked || (!!phoneMq && phoneMq.matches && page.layout.decomposing);
  /**
   * The cuts' cards as tabs: one card open, the others its tabs on one line. So on the phone's compact page (toy), and
   * on every other page that has more than one cut (html.cut-tabs, page.css): his note of Fri 11 Dec 2026, 18:15, from
   * the iPad on 333333 with three cuts, "I have to scroll to select the cuts. I want the tabbed interface like it's
   * done on the phone, where I can switch between different controls". One cut is one card, as it was.
   */
  const cardsAreTabs = () => page.layout.toy || page.layout.cardTabs;
  function syncOpen() {
    const cards = [...$('cards').querySelectorAll('.card')];
    const want = !page.layout.toy && cards.length >= 2;
    if (want !== page.layout.cardTabs) { page.layout.cardTabs = want; rootEl.classList.toggle('cut-tabs', want); }
    let at = cards.findIndex((c) => c.dataset.cut === String(page.choice.openCut));
    if (at < 0) at = cards.length - 1;
    cards.forEach((c, i) => {
      const on = i === at, pickEl = c.querySelector('.card-pick');
      c.dataset.open = on ? '1' : '0';
      if (!pickEl.dataset.title) pickEl.dataset.title = pickEl.title;
      if (cardsAreTabs()) { pickEl.setAttribute('aria-expanded', String(on)); pickEl.title = on ? pickEl.dataset.title : `${pickEl.getAttribute('aria-label') || 'Cut ' + (i + 1)}. Open it: its Length${c.querySelectorAll('.row').length > 1 ? ' and its Twist' : ''}`; }
      else { pickEl.removeAttribute('aria-expanded'); pickEl.title = pickEl.dataset.title; }
    });
  }
  function setToy(on, { quiet = false } = {}) {
    on = !!workEl && !!on;
    if (on !== page.layout.toy) {
      page.layout.toy = on;
      parts.meters.fidelity.suppress(450);
      rootEl.classList.toggle('toy', on);
      parts.meters.sizeLatencyCanvas?.();                          // (the top line has another width)
      syncOpen();
      try { window.scrollTo(0, 0); } catch { /* nothing to scroll */ }
      invalidateLayouts();
      redrawAll();
      fitMain();
      parts.views.placeViewsNote();                                // (a list that is up: a drawer no more, or one again)
      parts.printMenu.placePrintMenu?.();
    }
    if (!quiet) { try { if (toyOf(location.search) !== null) history.replaceState(null, '', location.pathname + withoutToy(location.search) + location.hash); } catch { /* ignore */ } }
    if (!quiet && page.view.m) parts.url.address();
  }

  let mainTop;                                                                   // (--main-top as it was last written)
  function fitMain() {
    if (!slotMain || parts.chrome.isFull()) return;
    const top = Math.round(slotMain.getBoundingClientRect().top + (window.scrollY || 0));
    if (mainTop === top) return;
    mainTop = top;
    rootEl.style.setProperty('--main-top', top + 'px');
    invalidateLayouts();
    redrawAll();
  }

  /** The page's first layout: the compact page or not, the keys beside the field; and the same as the window changes its shape. */
  function startLayout() {
    page.layout.toyAsked = [toyOf(location.hash), toyOf(location.search)].find((t) => t !== null) === true;
    const fitToy = () => setToy(toyDue(), { quiet: true });
    fitToy();
    rowKeys();
    // (whichever of the three tells of it first: the compact page goes, or comes, before anything else is asked, for whether the two pictures have room side by side goes by that. The two others were told first until Wed 30 Dec 2026, and
    //  a phone turned on its side with the scissors on had the pattern's target on the pattern, out of sight: no key brought the figure home)
    for (const q of [phoneMq, wideMq, shortSideMq]) onMq(q, () => { fitToy(); standReset(); rowKeys(); parts.print.syncTorus(false, false); });
  }

  return {
    wideMq, shortSideMq, syncDecOff, roomy, both, shown2, shown3, patternNeeded, defaultTabOf, bookOver, surfaceForBad, invalidateLayouts, redrawAll,
    setMain, figureAlone, frontPane, resetFigure, setDecompose, toyDue, cardsAreTabs, syncOpen, setToy, fitMain, startLayout,
  };
}
