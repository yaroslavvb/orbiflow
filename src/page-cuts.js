// page-cuts.js — the surface is chosen from, cut and joined, and a cut's sliders move it.
//
//   choose(item)            a tap on a feature or a cut: two of them chosen are what the Cut key cuts round
//   cutNow(), joinNow(id)   the cut round the two chosen ends, and one cut healed, with the figure's animation
//   slide(change, id)       a slider moves: the change is made at once, and what the picture needs is made up by the next
//   flushSlide(moving)      frame, or by whoever needs the picture before it
//   ensureGeoFresh(), ensureLayoutFresh()   what a slider in motion leaves for later, the geometry and the figure, made up
//   finishMoves()           the figure's animation stands at its end
//   hint(id, moved)         a slider that shows nothing here lights the target of its card
//   promote(item)           the end whose piece can be cut that stands for one whose own piece cannot
//   carvedSide(id)          the features on the smaller side of a cut

import { request } from './loop.js';
import { cutsOf, piecesOf, preview, doCut, doJoin, refresh, encode, endTokens } from './model.js';
import { retie } from './commas.js';
import { usesScrollLayout } from './motifs.js';
import { FN_PRINT, canUseFnPrint } from './print-kinds.js';
import { planCut, planJoin, retarget } from './figure.js';
import { levelLineIs } from './band-line.js';
import { keyOf } from './tree.js';
import { scrollFrameAfter } from './scroll-frame.js';
import { across, isFixedCut } from './page-ask.js';

export function createPageCuts({
  page, ask, funnelAim, fluid, stage, disc, paneBridge, paneBuild, getPageLoop, pageFidelity, sayAnew, say, setDecompose, shown2,
  shown3, redrawAll, holdBand, bandNow, getWv, ensureScene, syncCards, buildCards, address, touch, tcBase, scrollBase, setPrint,
}) {
  const print = page.print;
  const { fluidy, viewOf, isFeat, onBand } = ask;
  const { aim } = funnelAim;

  const same = (a, b) => keyOf(a) === keyOf(b);

  function ensureGeoFresh() {
    if (!page.view.geoStale) return;
    page.view.geoStale = false;
    if (page.view.m && page.view.m.kind === 'H') {
      const oldPicToDom = fluid ? fluid.captureOldPicToDom() : null;
      refresh(page.view.m);
      holdBand();
      if ((fluidy() || (fluid && fluid.hasDomain())) && fluid) fluid.ensureDomain(true, oldPicToDom);
    }
  }
  function ensureLayoutFresh() {
    if (!page.figure.layoutStale || !page.view.m || !page.figure.L) return;
    page.figure.layoutStale = false;
    page.figure.L = retarget(page.figure.L, viewOf());
    page.figure.now3 = page.figure.L;
  }
  const unslide = () => { if (page.hand.farCut !== null) { page.hand.farCut = null; sayAnew(); } };

  function carvedSide(id) {
    const c = cutsOf(page.view.m).find((q) => q.id === id);
    if (c && isFixedCut(c)) return (c.sides || []).flat().map((k) => page.view.featAt.get(k)).filter(Boolean).map((x) => x.i);
    const ps = piecesOf(page.view.m), ab = ps.map((p, i) => i).filter((i) => (ps[i].ends || []).some((e) => e.c === id && e.s === undefined));
    if (ab.length !== 2) return [];
    const side = (start) => {
      const seen = new Set([start]), todo = [start], fs = [];
      while (todo.length) {
        const i = todo.pop();
        for (const e of ps[i].ends || []) {
          if (isFeat(e)) { fs.push(page.view.featAt.get(keyOf(e)).i); continue; }
          if (e.c === id) continue;
          const j = across(ps, i, e);
          if (j >= 0 && !seen.has(j)) { seen.add(j); todo.push(j); }
        }
      }
      return fs;
    };
    const open = ab.filter((i) => (ps[i].ends || []).length >= 4), sa = side(ab[0]), sb = side(ab[1]);
    if (open.length === 1) return open[0] === ab[0] ? sb : sa;
    return sa.length <= sb.length ? sa : sb;
  }

  function promote(item) {
    const ps = piecesOf(page.view.m), cuttable = (p) => (p.ends || []).length >= 4;
    const has = (p, e) => (p.ends || []).some((q) => keyOf(q) === keyOf(e));
    if (ps.some((p) => cuttable(p) && has(p, item))) return item;
    const seen = new Set(), todo = ps.map((p, i) => i).filter((i) => has(ps[i], item));
    todo.forEach((i) => seen.add(i));
    while (todo.length) {
      const i = todo.shift();
      for (const e of ps[i].ends || []) {
        if (e.c === undefined) continue;
        const j = across(ps, i, e);
        if (j < 0 || seen.has(j)) continue;
        if (cuttable(ps[j])) return { c: e.c };
        seen.add(j); todo.push(j);
      }
    }
    return item;
  }

  const SIGHT = 2.4;
  const inSight = (cones) => cones.filter((c) => c.p[2] < Math.cosh(SIGHT)).map((c) => ({ f: c.f, p: c.p }));
  function movedInSight(before, cones) {
    for (const b of before) {
      let found = false;
      for (const c of cones) { if (c.f !== b.f) continue; const x = b.p[2] * c.p[2] - b.p[0] * c.p[0] - b.p[1] * c.p[1]; if (x < 1 + 5e-9) { found = true; break; } }
      if (!found) return true;
    }
    return false;
  }
  // A slider of a cut whose line is at the rim of the pattern shows nothing there. The page used to slide the pattern
  // to the cut by itself, with a line of words about it; since his notes of Fri 11 Dec 2026 it does neither. 21:59:
  // "when they start moving the twist of an angle, the pattern view automatically rotates the center around it.
  // Actually, don't do it automatically. I already have a centering button in there. So I want to be able to twist
  // different handles without moving the pattern location." 22:00: "removed the need to have this message ... so we can
  // get rid of that message." The centering button, the target on that cut's card, is lit (page.hand.farCut; syncFar).
  function hint(id, moved) {
    if (moved || page.hand.glide || (page.pane.sc && page.pane.sc.lines.some((l) => String(l.c) === String(id) && Math.abs(l.n[2]) < 0.3))) return;
    if (page.hand.farCut !== id) { page.hand.farCut = id; sayAnew(); }
  }

  function finishMoves() { if (page.figure.phases.length) { page.figure.layoutStale = false; page.figure.L = retarget(page.figure.phases[page.figure.phases.length - 1].to, viewOf()); page.figure.phases = []; page.figure.phaseAt = 0; page.figure.now3 = page.figure.L; } }
  function refreshPreview() { page.choice.pv = page.choice.sel.length === 2 ? preview(page.view.m, page.choice.sel[0], page.choice.sel[1]) : null; }
  function choose(item) {
    flushSlide(false); ensureGeoFresh(); page.hand.farCut = null;
    if (item && !page.layout.decomposing) setDecompose(true, true);
    if (!item) page.choice.sel = [];
    else if (page.choice.sel.some((e) => same(e, item))) page.choice.sel = page.choice.sel.filter((e) => !same(e, item));
    else { page.choice.sel.push(item); if (page.choice.sel.length > 2) page.choice.sel.shift(); }
    refreshPreview(); say(); syncCards(); address();
    // End tokens follow the address alphabet. A tap on the same end
    // deselects it. Keep the resulting pair too, to check replay.
    const sl = pageFidelity.getSkipLog();
    if (sl) {
      const tok = endTokens(page.view.m);
      sl.recordEvent('cut-select', { cutId: item ? tok.of(item) : 'clear', to: 's=' + page.choice.sel.map(tok.of).join('') });
    }
    fluid.setOverlayDirty(true); page.pane.dirty2 = page.pane.dirty3 = true; request();
  }

  function slide(change, id = null) {
    const sl = pageFidelity.getSkipLog();
    if (sl) sl.recordAction('slide');
    finishMoves();
    page.hand.glide = null;
    if (!page.choice.printExplicit && print.kind !== FN_PRINT && canUseFnPrint(page.view.m)) {
      setPrint(FN_PRINT, false, { explicit: false, quiet: true });
    }
    if (page.hand.farCut !== null && page.hand.farCut !== id) page.hand.farCut = null;
    const had = page.hand.pendingSlide;
    const needProbe = id !== null && page.view.m.kind === 'H' && page.hand.probedSlideId !== id;
    const was = had ? had.was : (needProbe ? encode(page.view.m) : '');
    if (was && !had && page.pane.scStale) ensureScene();
    const before = had ? had.before : (was && page.pane.sc ? inSight(page.pane.sc.cones) : null);
    const cutBefore = id !== null ? cutsOf(page.view.m).find((q) => q.id === id) : null;
    const prevLen = cutBefore ? cutBefore.len : 0, prevTw = cutBefore ? cutBefore.tw : 0;
    if (onBand() && !had && !page.view.geoStale) { const depth = bandNow(); if (page.view.bandIs === undefined) page.view.bandIs = levelLineIs(page.view.m, depth); }
    change();
    if (cutBefore) {
      const cutAfter = cutsOf(page.view.m).find((q) => q.id === id);
      if (cutAfter) {
        getPageLoop().camAcc.addSlide(Math.abs(cutAfter.len - prevLen) + Math.abs(cutAfter.tw - prevTw) * Math.max(1, cutAfter.len));
      }
    }
    page.view.zoomAxis = null; aim.loose = true;
    const now = performance.now();
    page.hand.lastInputAt = now; getWv().moved = now; page.hand.slideUntil = now + 140;
    getPageLoop().setSlideSettleFrames(6);
    clearTimeout(page.hand.slideRestTimer);
    page.hand.slideRestTimer = setTimeout(() => {
      page.hand.slideRestTimer = 0; page.hand.slideUntil = 0; page.hand.probedSlideId = null;
      if (!page.view.m) return;
      flushSlide(false);
      if (shown2() && paneBridge.want && print.kind === 'commas') paneBuild(false);
      page.pane.dirty2 = page.pane.dirty3 = true; request();
    }, 150);
    page.hand.pendingSlide = { id, was, before };
    touch(); page.pane.dirty2 = page.pane.dirty3 = true; request();
  }
  function flushSlide(moving = true) {
    if (!moving) page.hand.slideUntil = 0;
    if (!page.hand.pendingSlide) { if (!moving && page.figure.layoutStale) ensureLayoutFresh(); return null; }
    const ps = page.hand.pendingSlide; page.hand.pendingSlide = null;
    getPageLoop().setSlideSettleFrames(6);
    if (!shown2() && !print.torusMode && page.view.m.kind === 'H') {
      page.view.geoStale = true; page.view.movedAt = performance.now();
      if (!shown3() && moving) page.figure.layoutStale = true;
      else { page.figure.layoutStale = false; page.figure.L = retarget(page.figure.L, viewOf()); page.figure.now3 = page.figure.L; }
      if (page.choice.sel.length === 2) refreshPreview();
      say(); fluid.markDirty(); page.pane.dirty2 = page.pane.dirty3 = true;
      if (paneBridge.want && print.kind === 'commas') paneBridge.stale = true;
      return null;
    }
    const oldPicToDom = fluid.captureOldPicToDom();
    refresh(page.view.m); page.view.geoStale = false;
    holdBand();
    if (print.torusMode) getPageLoop().torusPrint.reset(print.torusMode, page.view.patZoom);
    if (fluidy() || fluid.hasDomain()) fluid.ensureDomain(true, oldPicToDom);
    disc.namesMoved(); page.view.movedAt = performance.now();
    if (ps.was && ps.before && encode(page.view.m) !== ps.was) { page.hand.probe = { id: ps.id, before: ps.before }; page.hand.probedSlideId = ps.id; }
    if (!shown3() && moving) page.figure.layoutStale = true;
    else { page.figure.layoutStale = false; page.figure.L = retarget(page.figure.L, viewOf()); page.figure.now3 = page.figure.L; }
    if (page.choice.sel.length === 2) refreshPreview();
    say(); fluid.markDirty(); page.pane.dirty2 = page.pane.dirty3 = true;
    if (!shown2()) { if (paneBridge.want && print.kind === 'commas') paneBridge.stale = true; return null; }
    return moving ? paneBuild(true) : null;
  }

  function finishTopologyEdit(afterFn) {
    page.view.bandIs = undefined;
    buildCards(); say(''); say(); paneBuild(false); address(); redrawAll();
    if (afterFn) afterFn();
  }
  function cutNow() {
    flushSlide(false); ensureGeoFresh(); ensureLayoutFresh();
    if (page.choice.sel.length !== 2) return;
    finishMoves(); page.hand.farCut = null; page.view.zoomAxis = null; aim.loose = true;
    const [x, y] = page.choice.sel, before = { kind: page.view.m.kind, st: page.view.m.st, geo: page.view.m.geo }, oldPicToDom = fluid.captureOldPicToDom();
    const selectedEnds = page.choice.sel.map(endTokens(page.view.m).of).join('');
    const oldBase = usesScrollLayout(print.kind) || print.scrollFrame ? scrollBase() : null;
    let r;
    try { r = doCut(page.view.m, x, y); } catch (e) { say(String(e.message || e).replace(/^carve: /, ''), 'warn'); return; }
    pageFidelity.getSkipLog()?.recordEvent('cut', { label: 'apply', cutId: selectedEnds });
    if (oldBase) print.scrollFrame = scrollFrameAfter(before, oldBase, page.view.m, tcBase());
    try { print.theta = retie(before, page.view.m, print.theta); } catch { /* keep the angles */ }
    if (fluidy() || fluid.hasDomain()) fluid.ensureDomain(true, oldPicToDom);
    const view = viewOf();
    page.figure.phases = planCut(page.figure.L, view, { x: keyOf(x), y: keyOf(y), id: r.id, toward: stage.eye ? stage.eye() : null }); page.figure.phaseAt = 0;
    page.choice.sel = []; page.choice.pv = null; page.choice.openCut = r.id;
    finishTopologyEdit();
  }
  function joinNow(id) {
    flushSlide(false); ensureGeoFresh(); ensureLayoutFresh();
    finishMoves(); page.hand.farCut = null; page.view.zoomAxis = null; aim.loose = true;
    const oldPicToDom = fluid.captureOldPicToDom();
    doJoin(page.view.m, id);
    if (fluidy() || fluid.hasDomain()) fluid.ensureDomain(true, oldPicToDom);
    const view = viewOf();
    page.figure.phases = planJoin(page.figure.L, view, id); page.figure.phaseAt = 0;
    page.choice.sel = page.choice.sel.filter((e) => !(e.c !== undefined && e.c === id));
    if (page.choice.active === id) page.choice.active = null;
    if (page.choice.openCut === id) page.choice.openCut = null;
    refreshPreview();
    finishTopologyEdit();
  }

  return {
    ensureGeoFresh, ensureLayoutFresh, unslide, carvedSide, promote, movedInSight, hint, finishMoves, refreshPreview, choose,
    slide, flushSlide, cutNow, joinNow,
  };
}
