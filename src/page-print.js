// page-print.js — another print is taken, and the print that is laid on the surface's own shape.
//
//   setPrint(kind, exact, { explicit, quiet })   the print of the picture, with what goes by it (Time + Color's card, the
//                                                Clocks, a radial view that does not draw it). 'plane': the shape bare
//   syncTorus(force)                             the Shape of the Surface wears the print: painted on it ('paint'), the
//                                                pattern's own stage above it ('tiled'), or bare ('plane')
//   takeUp()                                     the same for a surface just opened, whose figure is still to be made, or for a print
//                                                whose first picture is ('coming')
//   lent()                                       does the Pattern's own stage stand in the Surface's pane now, at the end of Unfold? The hand is the Pattern's there
//   forUnfold(), fromUnfold(gone)                he goes to Unfold, which opens in the Quotient, and the print that stood there waits; Unfold is shut, and that one is back
//   makeOpening(now), makeFigure()               how the figure opens on the side that the eye sees, and the figure itself while the Pattern is in front: made in spare time, for
//                                                Unfold, for the tab and for the scissors to find them; now: all of it at once
//   setMarks(on, quiet)                          the marks of the group are shown, or hidden

import { afterPicture, loop, request, soon } from './loop.js';
import { nowMs } from './browser.js';
import { PRINTS, SURFACE_PRINT, takesTc } from './print-kinds.js';
import { noPrintOn } from './print-on.js';
import { homeShape, printedShape } from './printed-shapes.js';
import { makeUnfold } from './printed-unfold.js';
import { makeSome, opensOnStage } from './open-unfold.js';
import { poleOf } from './disc-pole.js';

/** So long is a turn of the page's spare time that goes to what may be asked for later, ms, and one that goes to the figure which he waits for. */
const TURN = 5, FIGURE = 8;

export function createPagePrint({ page, ask, parts, dom: { stage2, stage3El, workEl, slotMain, slotSmall } }) {
  const { disc, fluid } = parts;
  const print = page.print;
  const { isKind, paintingTorus, activeChart, radialRefused, fluidy, marksOn } = ask;

  /**
   * At the end of Unfold the Pattern's own stage, at its own zoom, chart and resolution, stands in the Surface's pane, under the edges and the strip. It has the hand there: a drag slides it and a wheel
   * brings it nearer, as under its own tab, and the edges go with it (torus-print.js, follow). Until Thu 24 Dec 2026 it answered none. Whatever comes next, the stage goes back first: a print whose first
   * picture is still to come, too (takeUp). An address of another surface left it there, dead under the Surface's canvas until the page was loaded again.
   */
  let onLoan = false;
  function lend(on) {
    if (on === onLoan) return;
    onLoan = on;
    // (a pointer that is down on it is not heard to lift once it has gone from here, and held the Pattern for ever)
    if (!on) disc.letGo();
    if (on) slotMain.insertBefore(stage2, stage3El); else slotSmall.append(stage2);
  }
  /** Has the stage the edges to show over the Pattern, or its last picture on its way out? And do the marks come up over a flow by themselves? (page.css) */
  function markEdges() {
    const { lined, goes, rises } = parts.loop.torusPrint;
    for (const [what, on] of [['lines', lined], ['goes', goes], ['rises', rises]]) if (on !== what in workEl.dataset) { if (on) workEl.dataset[what] = ''; else delete workEl.dataset[what]; }
  }
  // Unfold's end: the Pattern comes into the pane, or leaves it, in the same turn of the page that draws it there, or draws the sheet in its place. What is drawn ahead (ahead.js) is seen a picture after
  // a change of the document that was made without it: on the way back the pane stood empty for that one, and at the end the picture that the figure had worn stood in it, drawn out from a square to the
  // shape of the pane.
  let swaps = false;
  const onStage = (mode) => mode === 'paint' || mode === 'plane';
  loop.registerStage('surface.swap', () => { if (swaps && page.view.m) { swaps = false; syncTorus(true, true, true); } }, { order: 5, perfSpan: false });
  // (the Pattern may come under a hand into another camera than its edges are of, and out of it again)
  loop.registerStage('surface.edges', () => { if (onLoan) markEdges(); }, { order: 35, perfSpan: false });
  /** Is the drawing in front the one that wears the print? */
  const wears = () => page.layout.mainTab === 'surface' && parts.surfaceViews.front() === printedShape(page.view.m);
  // Shape borrows the existing Pattern renderer while the flat stage is away.
  // Plain ('plane' in URL/state) is a coating choice. It never replaces a print or its saved assignment.
  function syncTorus(force = false, allowDefault = true, inTurn = false) {
    // (a surface that is cut is shown on a shape of its own, or on the one it had with its pieces apart: page-body.js)
    if (parts.body.take()) force = true;
    // (another drawing was pressed and is still being made: the page's own shape keeps its print until that is there. Taken off at the press, it left the stage empty meanwhile)
    if (/^(paint|plane|coming)$/.test(print.torusMode) && page.layout.mainTab === 'surface' && parts.surfaceViews.coming()) { print.torusMode = 'coming'; return; }
    const available = wears();
    // (its own print where the figure has none on it yet. One that is on it stays, though the scissors brought it: that stays for a look, and Unfold has what it opens in put on it at the press, forUnfold)
    if (allowDefault && available && !/^(paint|tiled)$/.test(print.torusMode) && !print.unpainted && !page.choice.printExplicit && !page.layout.decomposing && printedShape(page.view.m) && !noPrintOn(page.view.m, SURFACE_PRINT) && print.kind !== SURFACE_PRINT) {
      setPrint(SURFACE_PRINT, false, { explicit: false, quiet: true });
    }
    // (beside the Pattern stands the shape that the scissors cut, in its two colours: the print is in front, on the Pattern)
    const beside = page.layout.mainTab === 'pattern' && page.layout.decomposing && parts.layout.both() && parts.body.has();
    const mode = beside ? 'beside' : !available ? '' : print.unpainted ? 'plane' : parts.loop.torusPrint.tiled ? 'tiled' : 'paint';
    // (the pattern that paints the surface is in sight beside it while the scissors are on: a hand may slide it there)
    slotSmall.inert = mode === 'paint' && !parts.layout.both();
    const previous = print.torusMode;
    // (by now it is known whether the surface has a figure that can open: where it has none the key to Unfold goes gray before it is pressed)
    if (force || mode !== previous) parts.guests.guestKinds.sync();
    if (mode === previous) swaps = false;
    if (mode === previous && (!mode || !force)) return;
    if (((previous === 'tiled' && onStage(mode)) || (mode === 'tiled' && onStage(previous))) && !inTurn && parts.guests.unfNow()) { swaps = page.pane.dirty2 = page.pane.dirty3 = true; request(); return; }
    swaps = false;
    print.torusMode = mode;
    if (mode && !beside) workEl.dataset.torus = mode;
    else delete workEl.dataset.torus;
    lend(mode === 'tiled');
    // (a list of prints that he has opened beside the Pattern stays open as the shape beside it comes: that is made in steps since Thu 24 Dec 2026, and the list went with its last one)
    if (previous && previous !== 'beside' && !(previous === 'coming' && beside) && !(mode && !beside)) parts.printMenu.closePrintMenu(false);
    // (a hand may have brought what lay open of a ball nearer than the map comes that he has the Pattern on)
    if (isKind('S') && (mode === 'tiled' || page.layout.mainTab === 'pattern')) parts.charts.keepZoomWithin();
    if (/^(paint|coming)$/.test(previous) && !paintingTorus()) {
      disc.setChart(activeChart(), page.view.uhpAngle);
      disc.takeBack(page.view.patZoom);
    }
    if (mode === 'tiled' && previous !== mode) parts.charts.afterSheet(parts.loop.torusPrint.hand);
    if (mode) parts.cuts.ensureGeoFresh();
    parts.loop.torusPrint.reset(mode, page.view.patZoom);
    markEdges();
    // (the commas are drawn by a pane of their own, page-pane.js. Back from the end it is as large as the picture that the figure wears, and nothing else asks for its drawing: the figure stood white there.
    // Any other print has no such pane, and nothing is made for it)
    if (previous === 'tiled' && mode === 'paint') parts.pane.paneBuild(false, true);
    if (mode === 'paint' || mode === 'plane') makeOpening();
    parts.layout.invalidateLayouts();
    parts.printMenu.syncPrintUI();
    parts.layout.redrawAll();
  }
  /**
   * How the figure opens (open-unfold.js) is made as soon as it stands, a little at a time in the page's spare time: a press of Unfold then finds it. It is cut on the side that the eye sees, and where a hand turns it round its other
   * side is made too (page-stage.js). And once Unfold stands open, how it opens into the other of the two discs, for the key that goes from the one to the other (page-charts.js, stepView).   now: all of it at once, for the way sets out
   */
  function makeOpening(now = false) {
    if (!opensOnStage(printedShape(page.view.m))) return;
    const some = () => {
      const m = page.view.m, unf = parts.guests.unfNow(), pole = poleOf(page.view.chartKind), { facing } = parts.loop.torusPrint;
      if (!wears() || print.torusMode === 'coming' || page.layout.decomposing || page.figure.phases.length) return false;
      if (makeSome(m, now ? Infinity : TURN, pole, facing)) return true;
      parts.openHand.takeSide();
      if (now || (isKind('H') && !!unf && !unf.busy() && makeSome(m, TURN, 1 - pole, facing))) return true;
      parts.loop.torusPrint.openingMade();
      // (it may be that it does not open as it stands: the key says so before a press)
      parts.guests.guestKinds.sync();
      parts.body.makeAhead();
      return false;
    };
    if (now) some(); else afterPicture('opening', some, TURN);
  }
  /**
   * With the Pattern in front the Surface's figure is made in the page's spare time as well, for the tab to find it: until Thu 24 Dec 2026 the tab did not answer before the whole figure was made, up to
   * two and a half seconds on a phone where a surface has handles. And where there is room for the two pictures, the one that the scissors cut, for they put it beside the Pattern.
   */
  function makeFigure() {
    // (`cut`: it comes cut another way than it opens, and is shown on the figure it is cut on from the first look at the Surface: up to a second of work on Klein's, all of it in the tab's press until
    // Thu 24 Dec 2026)
    const m = page.view.m, own = printedShape(m), cut = !own && isKind('H') && !!homeShape(m);
    if (!(own || cut) || page.layout.mainTab !== 'pattern') return;
    let steps = null;
    afterPicture('figure for the tab', (ms) => {
      if (page.view.m !== m || page.layout.mainTab !== 'pattern' || page.layout.decomposing) return false;
      steps ??= makeUnfold(m);
      for (const till = nowMs() + ms; !steps.next().done;) if (nowMs() >= till) return true;
      if (cut || parts.layout.roomy()) parts.body.makeAhead();
      return false;
    }, TURN);
  }
  /**
   * A figure is the longest work of a surface that is opened (that of oooo a third of a second on his phone, after those of o, oo and ooo on the way to it).
   * So it is made in steps, between which the page answers: a letter stands in the field at once, and the next one drops what was being made for it. Until it
   * is made ('coming') the Surface goes on with the surface before, in that one's own print (page-draw3.js, renderSurface). Whoever needs the figure sooner has
   * it made by syncTorus. With the scissors on it is the figure that they cut which is made so (page-body.js, toCome): five letters were five of them, up to half a second each, one after another before the
   * field answered. At once: with nothing to make, bare, and from Unfold, which is about to close.
   * A fluid that was put on may have its first picture later than that, up to two seconds on a card that never saw its programs (fluid-loop.js, arrive).
   * Where only the print changes, the figure goes on wearing the old one until then. A surface that was `loaded` is answered at once: its figure is up in the
   * print's ground (torus-print.js, wearGround), which is what the Jets begin with. Until 24 Dec 2026 it wore the picture of the surface before, torn at every seam.
   */
  function takeUp(loaded = false) {
    const cut = parts.body.toCome(), steps = cut || (wears() && !print.unpainted && !page.layout.decomposing && !parts.guests.unfNow() && makeUnfold(page.view.m));
    // (a card that has let the engine go draws none)
    const isMade = () => steps.next().done, hasPrint = () => loaded || !(fluid.isAwaited?.() && fluid.isActive());
    if (!steps || (isMade() && hasPrint())) { syncTorus(true); return; }
    // (two letters in one frame: the figure of the first was never drawn, and the stage has none to go on with)
    if (print.torusMode !== 'coming') page.pane.undrawn3 = page.pane.dirty3;
    if (onLoan) { lend(false); workEl.dataset.torus = 'paint'; for (const what of ['lines', 'goes']) delete workEl.dataset[what]; }
    print.torusMode = 'coming';
    // (a step comes when the pictures leave time over, and all the same when three of them have left none: under the Jets the figure would never have come. Most
    // steps are short, and as many of them are taken at once as there is time for: 8 ms, where a picture may be the price all the same)
    soon('figure', (ms) => {
      if (print.torusMode !== 'coming') return false;
      for (const till = nowMs() + ms; !isMade();) if (nowMs() >= till) return true;
      if (!hasPrint()) return true;
      parts.meters.fidelity.suppress(450);                                      // (as at the opening: another picture is no pop)
      syncTorus(true);
      return false;
    }, 50, FIGURE, FIGURE);
  }
  // plain: it comes under Plain, as it stood there before
  function setPrint(kind, exact = false, { explicit = true, quiet = false, plain = false } = {}) {
    if (kind === 'plane' || kind === 'plain') {
      if (!print.torusMode || print.torusMode === 'beside') return;
      print.unpainted = true;
      // (chosen while Unfold is open it stays, and the pattern under it has the print that waits)
      if (page.choice.printAside) page.choice.printAside.plain = true;
      syncTorus();
      if (!quiet) parts.url.address();
      parts.meters.getSkipLog()?.onViewChange('print');
      return;
    }
    if (!PRINTS.includes(kind)) return;
    if (explicit) { page.choice.printExplicit = true; page.choice.printAside = null; }
    // (from Plain: bare until this print is laid, and not for a while in the one that he had taken off)
    if (print.unpainted) { print.unpainted = false; if (print.torusMode) print.torusMode = 'coming'; }
    if (!parts.printMenu.applyPrint(kind, exact, { explicit, quiet })) return;
    print.unpainted = plain;
    // (nor does it stay bare where it stood so under the scissors, in Plain, on a surface that no hand can cut: 3∗3)
    if (print.torusMode || wears()) takeUp();
    // (a print that a radial view does not draw: the picture goes back to Poincaré's disc, where every print is drawn)
    if (radialRefused(page.view.chartKind)) { parts.charts.setChart('disc', true); if (!quiet) parts.url.address(); }
    if (!takesTc(print.kind)) parts.timeColor.tcDialog.close(false);                          // (a print that takes no assignment)
    else parts.timeColor.tcDialog.sync(true);                                                 // (and says what it says in the print's own words)
    parts.copies.clocksSync();
    parts.charts.syncRingCopies();
    parts.play.syncAnimPause();
    parts.meters.viewChanged('print');
  }

  /**
   * He goes to Unfold, and it opens in the Quotient, whatever print was up, one that he had chosen too: his note of Sun 27 Dec 2026, 11:49, "I think it should always just default to the quotient view. But I have an
   * option to change the layer later". (Until then what stood on the figure was what opened, and he unfolded the Jets.) It is Unfold's print and no choice of his for the page. So the one that stood there waits, and is
   * back as Unfold is shut (fromUnfold), unless he takes another from the list meanwhile, which stays (setPrint). A rosette has no Quotient and keeps what it wears. The tab remembers which one waits (page-url.js), for the
   * address says what is on the figure.
   */
  function forUnfold() {
    if (noPrintOn(page.view.m, SURFACE_PRINT) || (print.kind === SURFACE_PRINT && !print.unpainted)) return;
    page.choice.printAside = { kind: print.kind, plain: print.unpainted };
    setPrint(SURFACE_PRINT, true, { explicit: false, quiet: true });
  }
  /** (gone: its surface goes too, and nothing is laid on that any more: the next one takes what he has chosen, page-load.js, takePrint) */
  function fromUnfold(gone = false) {
    const was = page.choice.printAside;
    page.choice.printAside = null;
    if (!was) return;
    if (gone) print.unpainted = was.plain; else setPrint(was.kind, true, { explicit: false, quiet: true, plain: was.plain });
  }

  // The marks of the group, shown or hidden. They had a key in the bar from Fri 4 Dec 2026; since his note of Tue 8 Dec
  // 2026, 14:36, a letter does it: "get rid of the generator icon and instead ... I can press G to ... turn it on and G
  // to turn it off again, but I don't need a button for it" (page-keyboard.js has the key). An address still says
  // marks=0 or marks=1 where they are not as the print has them, and fn.setMarks is the checks' way.
  function setMarks(on, quiet = false) {
    on = !!on;
    if (isKind('B')) return;                                                    // (a bad orbifold's picture is a diagram: it has no marks)
    if (on === marksOn()) { page.choice.marksHis = on; return; }
    page.choice.marksHis = on;
    parts.meters.endStreak(); parts.meters.fidelity?.suppress(450);
    if (!fluidy()) parts.pane.paneBuild(false, false);
    fluid.markDirty();
    page.pane.scStale = true; page.pane.dirty2 = true; request();
    if (!quiet) { parts.meters.getSkipLog()?.recordEvent('marks', { to: on ? 'on' : 'off' }); parts.url.address(); }
  }

  return { syncTorus, takeUp, setPrint, forUnfold, fromUnfold, setMarks, makeOpening, makeFigure, lent: () => onLoan };
}
