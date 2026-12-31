// page-cuts.js — the surface is chosen from, cut and joined, and a cut's sliders move it.
//
//   choose(item)            a tap on a feature or a cut: two of them chosen are what the Cut key cuts round. → what takes that back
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
import { FN_PRINT, usesScrollLayout } from './print-kinds.js';
import { canUseFnPrint } from './print-on.js';
import { planCut, planJoin } from './figure-cut.js';
import { retarget } from './figure-layout.js';
import { keyOf } from './tree.js';
import { scrollFrameAfter } from './scroll-frame.js';
import { tcPillowAnew } from './tc-kernel.js';
import { across, isFixedCut } from './page-ask.js';

export function createPageCuts({ page, ask, parts }) {
  const { fluid, stage, disc, pane, aim: { aim } } = parts;
  const print = page.print;
  const { fluidy, viewOf, isFeat, onBand } = ask;

  const same = (a, b) => keyOf(a) === keyOf(b);
  const cutOf = (id) => cutsOf(page.view.m).find((q) => q.id === id);
  const redraw = () => { page.pane.dirty2 = page.pane.dirty3 = true; request(); };
  /** The figure stands at once where the surface now has it, on its way there from `from`. */
  function standFrom(from) {
    page.figure.layoutStale = false;
    page.figure.L = retarget(from, viewOf());
    page.figure.now3 = page.figure.L;
  }

  function ensureGeoFresh() {
    if (!page.view.geoStale) return;
    page.view.geoStale = false;
    if (page.view.m && page.view.m.kind === 'H') {
      const oldPicToDom = fluid ? fluid.captureOldPicToDom() : null;
      refresh(page.view.m);
      parts.charts.holdBand();
      if ((fluidy() || (fluid && fluid.hasDomain())) && fluid) fluid.ensureDomain(true, oldPicToDom);
    }
  }
  function ensureLayoutFresh() {
    if (page.figure.layoutStale && page.view.m && page.figure.L) standFrom(page.figure.L);
  }
  const unslide = () => { if (page.hand.farCut !== null) { page.hand.farCut = null; parts.words.sayAnew(); } };

  function carvedSide(id) {
    const c = cutOf(id);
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
    if (page.hand.farCut !== id) { page.hand.farCut = id; parts.words.sayAnew(); }
  }

  function finishMoves() {
    if (!page.figure.phases.length) return;
    standFrom(page.figure.phases[page.figure.phases.length - 1].to);
    page.figure.phases = []; page.figure.phaseAt = 0;
    wear();
  }
  /** The figure wears its print under the scissors, or has a cut to show: page-surface-views.js, figureKeeps. */
  const wear = () => parts.print.syncTorus(false, false);
  const previewNow = () => (page.choice.sel.length === 2 ? preview(page.view.m, page.choice.sel[0], page.choice.sel[1], page.choice.over) : null);
  function refreshPreview() {
    page.choice.pv = previewNow();
    // (a way that is there no more, for a slider has drawn it out too far: the first is)
    if (page.choice.over && page.choice.pv?.ok === false) { page.choice.over = 0; page.choice.pv = previewNow(); }
  }
  /** Which way round the two chosen ends the cut goes: the one that is in sight as they are chosen (page-body.js, wayInSight). There it stays while he turns the shape or draws a slider, for the loop is not to leap to the other side under his hand. */
  function takeWay() {
    page.choice.over = 0; refreshPreview();
    const over = page.choice.pv?.ok ? parts.body.wayInSight(page.choice.sel) : 0;
    if (over) { page.choice.over = over; refreshPreview(); }
  }
  /** What is chosen is another: the words, the cards and the address say so, and it is lit. by: what a hand chose, null for none, for the record of what was done; undefined: it is as it was again, and no hand has chosen. */
  function showChosen(by) {
    parts.words.say(); parts.cards.syncCards(); parts.url.address();
    // End tokens follow the address alphabet. A tap on the same end
    // deselects it. Keep the resulting pair too, to check replay.
    const sl = by === undefined ? null : parts.meters.getSkipLog();
    if (sl) {
      const tok = endTokens(page.view.m);
      sl.recordEvent('cut-select', { cutId: by ? tok.of(by) : 'clear', to: 's=' + page.choice.sel.map(tok.of).join('') });
    }
    wear();
    // (what is chosen is lit at once, and that is no pop: until Sun 27 Dec 2026 the page counted one for an end of 2222, whose rim is long, and so it would for the donut's)
    parts.meters.fidelity?.suppress(450, { keepBlankWatch: true });
    fluid.setOverlayDirty(true); redraw();
  }
  /** → what takes it back: the first of two taps on one place has chosen nothing, for the two of them are a zoom (two-taps.js). */
  function choose(item) {
    const m = page.view.m, was = page.choice.sel.slice(), side = page.choice.over;
    flushSlide(false); ensureGeoFresh(); page.hand.farCut = null;
    if (item && !page.layout.decomposing) parts.layout.setDecompose(true, true);
    if (!item) page.choice.sel = [];
    else if (page.choice.sel.some((e) => same(e, item))) page.choice.sel = page.choice.sel.filter((e) => !same(e, item));
    else { page.choice.sel.push(item); if (page.choice.sel.length > 2) page.choice.sel.shift(); }
    takeWay();
    // (with the Pattern alone in front, as on a phone, there may be no shape yet that says on which side one would see the cut: it is made between the two taps, in the page's spare time)
    if (page.choice.sel.length === 1) parts.body.makeAhead();
    showChosen(item || null);
    const its = page.choice.sel;
    if (!was.length && !its.length) return null;
    // (nothing where another surface, or a cut, has come meanwhile)
    return () => { if (page.view.m === m && page.choice.sel === its) { page.choice.sel = was; page.choice.over = side; refreshPreview(); showChosen(); } };
  }

  /** What the slide of the cut `id` began from, for the probe that asks afterwards whether anything in sight moved. */
  // (a frame of a print that is laid by tiles alone keeps no cone points, page-scene-reach.js, tilesAlone: they are asked for)
  function sightBefore(id) {
    const was = id !== null && page.view.m.kind === 'H' && page.hand.probedSlideId !== id ? encode(page.view.m) : '';
    if (was && (page.pane.scStale || page.pane.scOnlyLines)) parts.scene.ensureScene();
    return { was, before: was && page.pane.sc ? inSight(page.pane.sc.cones) : null };
  }
  /** The slider has been still for a while: the picture is made up whole. */
  function slideRested() {
    page.hand.slideRestTimer = 0; page.hand.slideUntil = 0; page.hand.probedSlideId = null;
    if (!page.view.m) return;
    flushSlide(false);
    if (parts.layout.shown2() && pane.want && print.kind === 'commas') pane.paneBuild(false);
    redraw();
  }
  function slide(change, id = null) {
    parts.meters.getSkipLog()?.recordAction('slide');
    finishMoves();
    page.hand.glide = null;
    if (!page.choice.printExplicit && !print.unpainted && print.kind !== FN_PRINT && canUseFnPrint(page.view.m)) {
      parts.print.setPrint(FN_PRINT, false, { explicit: false, quiet: true });
    }
    if (page.hand.farCut !== null && page.hand.farCut !== id) page.hand.farCut = null;
    const had = page.hand.pendingSlide, { was, before } = had || sightBefore(id);
    const cut = id !== null ? cutOf(id) : null, len = cut ? cut.len : 0, tw = cut ? cut.tw : 0;
    // (what stands in the middle of the picture is to stay there: slider-hold.js)
    const at = parts.charts.placeInMiddle();
    parts.pane.holdStill(at);
    parts.charts.noteLine();
    change(at);
    const cutNext = cut ? cutOf(id) : null;
    if (cutNext) parts.loop.camAcc.addSlide(Math.abs(cutNext.len - len) + Math.abs(cutNext.tw - tw) * Math.max(1, cutNext.len));
    page.view.zoomAxis = null; aim.loose = true;
    const now = performance.now();
    page.hand.lastInputAt = now; parts.scene.wv.moved = now; page.hand.slideUntil = now + 140;
    parts.loop.setSlideSettleFrames(6);
    clearTimeout(page.hand.slideRestTimer);
    page.hand.slideRestTimer = setTimeout(slideRested, 150);
    page.hand.pendingSlide = { id, was, before };
    parts.url.touch(); redraw();
  }
  /** The surface's geometry after a slide, and all that is measured on it. ps: the slide that is made up (sightBefore, and its cut). */
  function takeSlide(ps) {
    const oldPicToDom = fluid.captureOldPicToDom();
    refresh(page.view.m); page.view.geoStale = false;
    parts.charts.holdBand();
    if (print.torusMode && print.torusMode !== 'coming') parts.loop.torusPrint.reset(print.torusMode, page.view.patZoom);
    if (fluidy() || fluid.hasDomain()) fluid.ensureDomain(true, oldPicToDom);
    disc.namesMoved(); page.view.movedAt = performance.now();
    if (ps.was && ps.before && encode(page.view.m) !== ps.was) { page.hand.probe = { id: ps.id, before: ps.before }; page.hand.probedSlideId = ps.id; }
  }
  function flushSlide(moving = true) {
    if (!moving) page.hand.slideUntil = 0;
    if (!page.hand.pendingSlide) { if (!moving && page.figure.layoutStale) ensureLayoutFresh(); return null; }
    const ps = page.hand.pendingSlide; page.hand.pendingSlide = null;
    parts.loop.setSlideSettleFrames(6);
    // (with the pattern out of sight its geometry waits until it is asked for: ensureGeoFresh)
    if (!parts.layout.shown2() && !print.torusMode && page.view.m.kind === 'H') { page.view.geoStale = true; page.view.movedAt = performance.now(); } else takeSlide(ps);
    if (!parts.layout.shown3() && moving) page.figure.layoutStale = true; else standFrom(page.figure.L);
    if (page.choice.sel.length === 2) refreshPreview();
    parts.words.say(); fluid.markDirty(); page.pane.dirty2 = page.pane.dirty3 = true;
    if (parts.layout.shown2()) return moving ? pane.paneBuild(true) : null;
    if (pane.want && print.kind === 'commas') pane.stale = true;
    return null;
  }

  /** The surface stands as its sliders have it, with nothing left for later: nor for the fluid, which goes over to a slider's shape a third of a second after it (fluid-loop-slide.js). On the piece of the shape before, the ink leapt with a cut made at once. */
  function settleSlide() { flushSlide(false); ensureGeoFresh(); ensureLayoutFresh(); fluid.takeShape(); }
  /** A cut is about to be made or healed: the figure's animation ends, and the view is held to no cut. */
  function letGo() { finishMoves(); page.hand.farCut = null; page.view.zoomAxis = null; aim.loose = true; }
  function finishTopologyEdit() {
    wear();
    parts.cards.buildCards(); parts.words.say(''); parts.words.say(); pane.paneBuild(false); parts.url.address(); parts.layout.redrawAll();
  }
  function cutNow() {
    settleSlide();
    if (page.choice.sel.length !== 2) return;
    letGo();
    parts.timeColor.countOn();
    const [x, y] = page.choice.sel, before = { kind: page.view.m.kind, st: page.view.m.st, geo: page.view.m.geo }, oldPicToDom = fluid.captureOldPicToDom();
    const selectedEnds = page.choice.sel.map(endTokens(page.view.m).of).join('');
    const oldBase = usesScrollLayout(print.kind) || print.scrollFrame ? parts.timeColor.scrollBase() : null;
    let r;
    try { r = doCut(page.view.m, x, y, page.choice.over); } catch (e) { parts.words.say(String(e.message || e).replace(/^carve: /, ''), 'warn'); return; }
    parts.meters.getSkipLog()?.recordEvent('cut', { label: 'apply', cutId: selectedEnds });
    // (2222 is told from other points then: "Time + Color" goes by how it was told before)
    if (page.view.m.kind === 'E') page.view.m.st.view = tcPillowAnew(before.st, page.view.m.st, parts.timeColor.tcBase());
    parts.body.changed(before);
    if (oldBase) print.scrollFrame = scrollFrameAfter(before, oldBase, page.view.m, parts.timeColor.tcBase());
    // (the scrolls' next piece is made here, before the Jets' is, which has another middle: each scroll has the colour of its copy, and that is the one it had only where the two pieces have one middle)
    parts.timeColor.countOn();
    try { print.theta = retie(before, page.view.m, print.theta); } catch { /* keep the angles */ }
    if (fluidy() || fluid.hasDomain()) fluid.ensureDomain(true, oldPicToDom);
    page.figure.phases = planCut(page.figure.L, viewOf(), { x: keyOf(x), y: keyOf(y), id: r.id, toward: stage.eye ? stage.eye() : null }); page.figure.phaseAt = 0;
    page.choice.sel = []; page.choice.pv = null; page.choice.openCut = r.id;
    if (parts.body.has()) finishMoves();
    finishTopologyEdit();
  }
  function joinNow(id) {
    settleSlide();
    letGo();
    const before = { kind: page.view.m.kind, st: page.view.m.st, geo: page.view.m.geo }, oldPicToDom = fluid.captureOldPicToDom();
    doJoin(page.view.m, id);
    parts.body.changed(before, true);
    if (fluidy() || fluid.hasDomain()) fluid.ensureDomain(true, oldPicToDom);
    page.figure.phases = planJoin(page.figure.L, viewOf(), id); page.figure.phaseAt = 0;
    page.choice.sel = page.choice.sel.filter((e) => !(e.c !== undefined && e.c === id));
    if (page.choice.active === id) page.choice.active = null;
    if (page.choice.openCut === id) page.choice.openCut = null;
    takeWay();
    // (on a shape that is cut as it stands the pieces come together by themselves: page-body.js. The bare figure's own way there is not seen)
    if (parts.body.has()) finishMoves();
    finishTopologyEdit();
  }

  return {
    ensureGeoFresh, ensureLayoutFresh, unslide, carvedSide, promote, movedInSight, hint, finishMoves, refreshPreview, choose,
    slide, flushSlide, cutNow, joinNow,
  };
}
