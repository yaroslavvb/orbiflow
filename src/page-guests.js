// page-guests.js — the two guests of the Surface: Zip it up (zipview.js) and Unfold (unfoldview.js). Each is made when it
// is first opened, one is open at a time, and the figure stands under it.
//
//   zipUp(at), unfoldUp(at)       open one, at a place on its way (null: as a press opens it); false where it cannot. The first turned as an address says (its third argument)
//   zipNow(), unfNow()            the guest while it is open, else null
//   closeGuests(now)              both away, and the address is not written for it; now: at a stroke, where the Surface itself goes from sight
//   unfoldKey(), unfoldWhy()      the surface's unfolding, and why it has none
//   guestKinds                    the keys that open them (page-guest-kinds.js)

import { request } from './loop.js';
import { cutsOf, sigOf } from './model.js';
import { pose } from './figure.js';
import { describe } from './describe.js';
import { patchOf } from './zipword.js';
import { createZipView } from './zipview.js';
import { createUnfoldView } from './unfoldview.js';
import { gatherOf } from './unfold-gather.js';
import { figureOf, printedShape } from './printed-shapes.js';
import { isPainted, opensKeyOf, sheetKeyOf, unfoldKeyOf, wornShape } from './skin-sheet.js';
import { longerBy, makeSome, openOf, opensOnStage } from './open-unfold.js';
import { poleOf } from './disc-pole.js';
import { createGuestKinds } from './page-guest-kinds.js';

export function createPageGuests({ page, ask, parts, dom: { $, workEl, stage3El, decBtn } }) {
  const { stage } = parts;
  const print = page.print;
  const { viewOf } = ask;

  let zipView = null, unfView = null;
  /** Zip it up and Unfold, made when each is first opened; and each while it is open, else null. */
  const getZipView = () => zipView, getUnfView = () => unfView;
  const zipNow = () => (zipView && zipView.isOpen() ? zipView : null), unfNow = () => (unfView && unfView.isOpen() ? unfView : null);
  function hushed(fn) { page.figure.addrQuiet++; try { fn(); } finally { page.figure.addrQuiet--; } }
  function closeGuests(now = false) {
    hushed(() => {
      zipNow()?.close({ focus: false, now });
      unfNow()?.close({ focus: false, now });
    });
  }
  /** What the Surface shows at this moment, on a canvas: its stage, over the Pattern's own picture where that stands under it. */
  function inSight() {
    const top = $('c3'), box = top.getBoundingClientRect(), o = document.createElement('canvas'), g = o.getContext('2d');
    if (!g || !(box.width > 1) || !(top.width > 1)) return null;
    o.width = top.width; o.height = top.height;
    if (print.torusMode === 'tiled') parts.loop.lay(g, box, top.width / box.width);
    // (drawn in this same turn of the page: a canvas of WebGL keeps nothing of a picture that has been on the screen)
    stage.render(performance.now());
    g.drawImage(top, 0, 0);
    return o;
  }
  function guestStage(quiet) {
    if (page.layout.decomposing) { parts.layout.setDecompose(false, quiet); if (quiet && page.choice.sel.length) { page.choice.sel = []; page.choice.pv = null; page.choice.active = null; } }
    if (page.layout.mainTab !== 'surface') parts.layout.setMain('surface', quiet);
  }

  // (the Surface's one key for its two guests, Unfold and Zip it up, and the key on each strip that goes to the other:
  // page-guest-kinds.js. Which guest he chose last is its state; what a surface has is asked here)
  const unfOpenBtn = $('unf-open');
  const guestKinds = createGuestKinds({
    key: unfOpenBtn, swaps: { unf: $('unf-kind'), zip: $('zip-kind') },
    can: (k) => !!page.view.m && !!workEl && (k === 'zip' ? page.figure.zipSteps > 0 : !!unfoldKey()),
    why: (k) => { if (k !== 'unf') return ''; const w = unfoldWhy(); return UNFOLD_NEVER.has(w) ? '' : w; },
    isOpen: () => (zipNow() ? 'zip' : unfNow() ? 'unf' : ''),
    open: (k) => (k === 'zip' ? zipUp(null) : unfoldUp(null)),
    close: () => { zipNow()?.close(); unfNow()?.close(); },
    record: (op, detail) => { parts.meters.getSkipLog()?.recordEvent(op, detail); },
    changed: () => { if (page.view.m && !page.figure.addrQuiet) parts.url.address(); },
    moved: () => { stage.invalidateRect(); page.pane.dirty3 = true; request(); },
  });
  /** Where the figure stands in its pane, that a hand has put it: the patch of Zip it up stands there too, and what a hand does with that is the figure's (place-hand.js). */
  const figurePlace = {
    now: () => stage.place(),
    put([x, y]) {
      const was = stage.place();
      if (x === was[0] && y === was[1]) return;
      stage.putAt(x, y);
      parts.url.touch();
      parts.meters.getSkipLog()?.recordAction('place');
    },
  };
  function zipUp(at = null, quiet = false, view = null) {
    const root = $('zipview');
    if (!root || !page.view.m || !workEl) return false;
    parts.popups.closePopups();
    // (by his own hand what lay open fades as the patch comes. Taken away at a stroke it left its edges alone in the pane for a picture, with no pattern between them: found on Mon 28 Dec 2026, when the way from
    // the one to the other came to the kaleidoscopes)
    if (unfNow()) hushed(() => unfView.close({ focus: false, now: at !== null || !unfView.onTorus() }));
    guestStage(quiet);
    if (!zipView) zipView = createZipView({ root, host: stage3El, bar: decBtn ? decBtn.parentElement : null, stageEl: $('zip-stage'), canvas: $('zipc'), labels: $('zip-labels'), cap: $('zip-cap'), nav: $('zip-nav'), next: $('zip-next'), nextDot: $('zip-next-dot'), scrub: $('zip-scrub'), range: $('zip-range'), ticks: $('zip-ticks'), count: $('zip-count'), key: unfOpenBtn, under: [$('c3'), $('labels3')] }, { isDark: parts.theme.isDark, figurePlace, onChange: () => { guestKinds.sync(); parts.print.syncTorus(); if (page.view.m && !page.figure.addrQuiet) parts.url.address(); }, onFrame: (at2, pace) => parts.meters.recordFrame('surface', at2, pace), onStill: (at2) => parts.meters.syncMon.idle(at2), onIdle: () => parts.meters.endStreak('surface'), onTurn: () => parts.url.touch() });
    const patch = patchOf(page.view.feats);
    zipView.open(patch, { name: describe(sigOf(page.view.m)).name, at, from: unfOpenBtn, view });
    parts.meters.getSkipLog()?.recordEvent('zip', { to: 'open' });
    return zipView.isOpen();
  }
  /**
   * (a stage that opens no figure has the sheets of paper alone. A surface that is cut opens from the shape it is cut on, though the page's own figure
   * may wear no print once it is cut another way: oo∗642 about two of its ends)
   */
  const unfoldKey = () => { const m = page.view.m; return !stage.setTorusUnfold ? unfoldKeyOf(m) : staysShut(m) ? null : figureOf(m) ? unfoldKeyOf(m) ?? sheetKeyOf(m) : opensKeyOf(m); };
  /**
   * Has it been tried, and cannot be opened as it stands (open-unfold.js, makeOpen), where there is no sheet of paper for it either? A Möbius band with five corners is such a one with all its Lengths near
   * their shortest: its tile runs so far out in the pattern that no digit is left. The key stood there as ever, and a press did nothing (Thu 24 Dec 2026).
   */
  const staysShut = (m) => !!m && !unfoldKeyOf(m) && openOf(m, poleOf(page.view.chartKind)) === null;
  /**
   * Why this surface has no unfolding, in a few words ('' where it has one). One predicate: the key's look, its press,
   * the page's state and the checks read it.
   *   nothing to unfold     the bare sphere and the bare plane: one tile is all of the surface, and no copy is made
   *   no tile               a surface that is all funnel (ff, 22f): what is left of it without its funnels has no area
   *   no tiling             a bad orbifold: no pattern has it for its surface
   *   not at these Lengths  one that does not open as it stands now, and does at others
   *   not made yet          the rest: since Thu 24 Dec 2026 those with nine cross-caps and more (xxxxxxxxx, and with other ends beside them), and some triangles of
   *                         mirrors with a corner past 50, which have no Length: of ∗23n those of 66 to 71, 80, 82 to 90 and 92 to 99; none else that is known
   * The first three can never have one, and no key is there for it (UNFOLD_NEVER): his note of Fri 11 Dec 2026, 20:38,
   * on •, where the key was gray and said "No symmetry to unfold" at a press: "In such cases, you can just hide the
   * folding button." Where an unfolding is only not made yet the key to it is gray, and a press says so (principle 6:
   * no dead press). That is the switch on Zip's strip, for the Surface's own key brings Zip it up there, which every
   * surface has since Mon 28 Dec 2026 (page-guest-kinds.js, guestKeys; zipword.js, patchOf).
   */
  function unfoldWhy() {
    if (!page.view.m || unfoldKey()) return '';
    if (page.view.m.kind === 'B') return 'No pattern to unfold into';
    const s = sigOf(page.view.m);
    if (s.trivial || (s.rosette && !(s.orders || []).length && !(s.mirrors || []).length)) return 'No symmetry to unfold';
    // (all funnel: what is left of the surface inside its funnels' waists has no area. Its count, as Conway counts a
    // surface's cost: 2, less 2 a handle, 1 a cross-cap, a funnel or a mirror, 1 − 1/n a cone point, half of that a
    // corner, and a half for a half funnel, is not below nought)
    if ((s.funnels | 0) + (s.halfFunnels | 0) > 0) {
      const part = (n) => 1 - (Number.isFinite(n) && n > 0 ? 1 / n : 0);
      let chi = 2 - 2 * (s.handles | 0) - (s.cross | 0) - (s.funnels | 0) - (s.mirrors || []).length - (s.halfFunnels | 0) / 2;
      for (const n of s.orders || []) chi -= part(n);
      for (const c of s.mirrors || []) for (const n of c) chi -= part(n) / 2;
      if (chi > -1e-9) return 'All funnel: no tile to unfold';
    }
    return staysShut(page.view.m) && cutsOf(page.view.m).length ? 'No unfolding at these Lengths' : 'No unfolding yet';
  }
  /** The words of unfoldWhy for a surface that can never be unfolded: there the key is hidden. */
  const UNFOLD_NEVER = new Set(['No symmetry to unfold', 'All funnel: no tile to unfold', 'No pattern to unfold into']);
  /** The page's own figure as it wears the print (skin-sheet.js): Unfold's sheet lies on it, and opens in its print. null where it wears none, and where its sheet is not Unfold's own (skin-cross.js). */
  const coat = () => { const worn = parts.surfaceViews.coated() ? wornShape(page.view.m) : null; return worn && worn.mesh.at(1).tile ? worn : null; };
  /**
   * The page's own figure where Unfold opens it as it stands, in the print it wears (open-unfold.js): { ready: all of it is made, whole: mirrors go all round it, and it
   * is its own tile }; null where the sheet of paper opens: where a surface has none. (Plain, it opens so too, in its two colours)
   */
  const rollsOut = (id) => !!id && !isPainted(id) && !opensOnStage(id);       // (o and ∗∗, by formulas of their own: torus-unfold.js, mirror-cylinder.js)
  function ownOpening() {
    const m = page.view.m, id = printedShape(m), shown = parts.surfaceViews.coat() || (opensOnStage(id) && !isPainted(id));
    const made = !stage.setTorusUnfold || !shown ? null : openOf(m, poleOf(page.view.chartKind), parts.loop.torusPrint.facing);
    if (made === null) return null;
    const s = sigOf(m), copies = made?.copies.seconds, more = made ? longerBy(parts.loop.torusPrint.toGo(), copies) : 0;
    const ends = [...(s.orders || []), ...(s.mirrors || []).flat()];
    return {
      ready: !!made, copies, more, whole: (s.mirrors || []).length === 1 && !((s.orders || []).length || s.handles || s.cross || s.funnels),
      // (for the words of the card behind (i): the geometry, whether it has a point at infinity, whether it runs on without end. The ∞ of a frieze is no such point: its strip is as wide out there)
      told: { geo: m.kind.toLowerCase(), far: m.kind === 'H' && ends.includes(Infinity), endless: !!(s.funnels || s.halfFunnels || s.rosette || s.frieze) },
    };
  }
  function unfoldUp(at = null, quiet = false) {
    const root = $('unfview'), key = unfoldKey();
    if (!root || !key || !workEl) return false;
    parts.popups.closePopups();
    // (by his own hand the patch goes as the figure that opens comes up, where that is the page's own: a sheet of paper has the pane to itself. Until Wed 30 Dec 2026 it went at a stroke)
    if (zipNow()) hushed(() => zipView.close({ focus: false, now: at !== null || quiet || !printedShape(page.view.m) }));
    // (what the stage shows now goes over what it is to show from the press on, and the figure goes from here to its place in the pane. By his own hand it opens in the Quotient. An address opens in the print that it
    // names, and a place on the way in the one that stands there)
    const plays = at === null && !quiet && !unfNow();
    if (plays) { parts.loop.torusPrint.changes(); parts.print.forUnfold(); }
    guestStage(quiet);
    if (print.torusMode === 'coming') parts.print.syncTorus();                  // (the sheet opens from the figure, which is made now)
    parts.cuts.finishMoves();
    if (!unfView) {
      let wasUnfOpen = false;
      unfView = createUnfoldView({ root, host: stage3El, canvas: $('unfc'), labels: $('unf-labels'), cap: $('unf-cap'), nav: $('unf-nav'), fold: $('unf-fold'), next: $('unf-next'), scrub: $('unf-scrub'), range: $('unf-range'), key: unfOpenBtn, bar: decBtn ? decBtn.parentElement : null, under: [$('c3'), $('labels3')] }, {
        isDark: parts.theme.isDark,
        host: {
          chart: () => page.view.chartKind,
          // (the patch of Zip it up may be on its way out over the figure still)
          uncovered: () => zipView?.uncovered(),
          inspectSeams: parts.meters.inspectUnfoldSeams,
          torus: () => (ownOpening() || (stage.setTorusUnfold && rollsOut(printedShape(page.view.m)))) && (print.unpainted ? 'plane' : print.kind),
          own: ownOpening,
          // (and once it is all there the figure and the Pattern stand for it: page-open-hand.js)
          makeOwn: (ms) => { if (makeSome(page.view.m, ms, poleOf(page.view.chartKind), parts.loop.torusPrint.facing)) return true; parts.openHand.takeSide(true); return false; },
          // (a surface that the scissors had apart comes together first, as when they are put away by themselves)
          canUnroll: () => { const { at, to } = stage.cuff?.() ?? {}; return (stage.canOpen?.() ?? true) && (at === to || !figureOf(page.view.m)?.cuts.length); },
          // (what the stage has of the open tile and its copies, and where a place of the picture that it opens into stands: for unfold.state())
          count: () => parts.loop.torusPrint.count(),
          spot: (p) => stage.spot?.(p) ?? null,
          // (none while a hand moves the Pattern at the end: its edges go with it, a drawing a step, and nothing else is asked of the card then)
          seams: () => (parts.openHand.has() && (parts.disc.hasHand() || parts.disc.moving()) ? null : stage.seams?.() ?? null),
          exposure: () => stage.blurInfo?.(),
          unroll: (journey) => {
            parts.openHand.unroll(journey);
            parts.print.syncTorus();
          },
          nearer: () => parts.loop.torusPrint.nearer(),
          warms: () => parts.loop.torusPrint.warms(),
          comeBack: () => parts.openHand.comeBack(),
          hand: () => parts.loop.torusPrint.hand,
          // (undefined: the page has gone on to another surface, and the sheet is still the last one's)
          picture: inSight,
          wear: (key) => (key !== unfoldKey() ? undefined : coat() ? parts.loop.torusPrint.worn() : null),
          figure: () => ({ pose: coat()?.sheet.pose ?? (page.figure.now3 ? pose(page.figure.now3, viewOf()) : null), feats: page.view.feats }),
          // (a figure that was cut comes together before its sheet opens: unfold-gather.js. The surface and its layout stay as they are)
          gather: () => (page.view.m && page.figure.L && !coat() ? gatherOf(page.view.m, page.figure.L) : null),
          figureAt: (g) => { if (g === page.figure.guestFigure) return; page.figure.guestFigure = g; page.pane.dirty3 = true; request(); },
          camera: () => (stage.camera ? stage.camera() : null),
          stageBusy: () => {
            const s = stage.loopState(performance.now());
            return s.animating || s.wantTick || s.smeared;
          },
          moving: () => stage.loopState(performance.now()).animating,
          // (the sheet is seen through the stage's camera, so the camera is given the frame at every place: drawn
          // at once where the page's figure shows, and only held where the sheet stands over it, opaque. There the
          // stage is veiled: its eye goes on under a hand, and the figure, which is not seen, is not drawn.)
          frame: (f, shown) => {
            const had = !!page.figure.guestFrame;
            page.figure.guestFrame = f; page.figure.guestOpaque3 = !!(f && !shown);
            if (stage.veil) stage.veil(page.figure.guestOpaque3);
            if (f) stage.frame(f.c, f.r, true, shown ? { cut: true } : { defer: true, cut: true });
            // (the figure is made anew as the guest comes and goes: it carries its cuts' dashes only while it stands alone)
            if (!f || !had) { page.pane.dirty3 = true; request(); }
          },
          theme: () => stage.theme,
          // (at the end the Pattern itself stands there, and is what a key brings nearer, or home)
          zoomBy: (k) => { if (parts.openHand.has()) parts.openHand.zoomBy(Math.log(k)); else if (stage.zoomBy) stage.zoomBy(k); },
          resetView: () => parts.layout.resetFigure(),
        },
        onChange: () => {
          const nowOpen = !!unfNow();
          guestKinds.sync();
          parts.print.syncTorus();
          if (nowOpen && !unfView.busy()) parts.print.makeOpening();
          if (nowOpen !== wasUnfOpen) {
            wasUnfOpen = nowOpen;
            parts.views.syncChartUI();
            if (!nowOpen) { parts.popups.closeViewsNote(false); parts.print.fromUnfold(); parts.loop.torusPrint.paperGone(); }
          }
          if (page.view.m && !page.figure.addrQuiet) parts.url.address();
        }, onFrame: (at2, pace) => parts.meters.recordFrame('surface', at2, pace), onIdle: () => parts.meters.endStreak('surface'),
      });
      page.figure.guestEye = () => unfView.eye();
      page.figure.guestOnce = unfView.once;
    }
    const opened = unfView.open(key, { at, from: unfOpenBtn });
    if (!opened) parts.print.fromUnfold();
    if (plays && !unfView.onTorus()) stage.dropLast?.();                       // (a sheet of paper lies on the figure as that stands)
    const skipLog = parts.meters.getSkipLog();
    if (opened && skipLog) skipLog.recordEvent('unfold', { to: 'open', label: key });
    return opened;
  }

  return {
    sawStage: () => unfNow()?.sawStage(),
    getUnfView, getZipView, unfNow, zipNow, hushed, closeGuests, unfOpenBtn, guestKinds, zipUp, unfoldKey, unfoldWhy, unfoldUp,
  };
}
