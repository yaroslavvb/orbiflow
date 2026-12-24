// page-print.js — another print is taken, and the print that is laid on the surface's own shape.
//
//   setPrint(kind, exact, { explicit, quiet })   the print of the picture, with what goes by it (Time + Color's card, the
//                                                Clocks, a radial view that does not draw it). 'plane': the shape bare
//   syncTorus(force)                             the Shape of the Surface wears the print: painted on it ('paint'), the
//                                                pattern's own stage above it ('tiled'), or bare ('plane')
//   takeUp()                                     the same for a surface just opened, whose figure is still to be made, or for a print
//                                                whose first picture is ('coming')
//   makeOpening(), makeFigure()                  how the figure opens, and the figure itself while the Pattern is in front: made in spare time, for
//                                                Unfold, for the tab and for the scissors to find them
//   setMarks(on, quiet)                          the marks of the group are shown, or hidden

import { afterPicture, request, soon } from './loop.js';
import { nowMs } from './browser.js';
import { PRINTS, SURFACE_PRINT, takesTc } from './print-kinds.js';
import { noPrintOn } from './print-on.js';
import { printedShape } from './printed-shapes.js';
import { makeUnfold } from './printed-unfold.js';
import { makeSome, opensOnStage } from './open-unfold.js';
import { poleOf } from './disc-pole.js';

/** So long is a turn of the page's spare time that goes to what may be asked for later, ms, and one that goes to the figure which he waits for. */
const TURN = 5, FIGURE = 8;

export function createPagePrint({ page, ask, parts, dom: { stage2, stage3El, workEl, slotMain, slotSmall } }) {
  const { disc, fluid } = parts;
  const print = page.print;
  const { isKind, paintingTorus, activeChart, radialRefused, fluidy, marksOn } = ask;

  /** Is the drawing in front the one that wears the print? */
  const wears = () => page.layout.mainTab === 'surface' && parts.surfaceViews.front() === printedShape(page.view.m);
  // Shape borrows the existing Pattern renderer while the flat stage is away.
  // Plain ('plane' in URL/state) is a coating choice. It never replaces a print or its saved assignment.
  function syncTorus(force = false, allowDefault = true) {
    // (a surface that is cut is shown on a shape of its own, or on the one it had with its pieces apart: page-body.js)
    if (parts.body.take()) force = true;
    const available = wears();
    if (allowDefault && available && !print.unpainted && !page.choice.printExplicit && !page.layout.decomposing && printedShape(page.view.m) && !noPrintOn(page.view.m, SURFACE_PRINT) && print.kind !== SURFACE_PRINT) {
      setPrint(SURFACE_PRINT, false, { explicit: false, quiet: true });
    }
    // (beside the Pattern stands the shape that the scissors cut, in its two colours: the print is in front, on the Pattern)
    const beside = page.layout.mainTab === 'pattern' && page.layout.decomposing && parts.layout.both() && parts.body.has();
    const mode = beside ? 'beside' : !available ? '' : print.unpainted ? 'plane' : parts.loop.torusPrint.tiled ? 'tiled' : 'paint';
    // (the pattern that paints the surface is in sight beside it while the scissors are on: a hand may slide it there)
    slotSmall.inert = mode === 'paint' && !parts.layout.both();
    // (by now it is known whether the surface has a figure that can open: where it has none the key to Unfold goes gray before it is pressed)
    if (force || mode !== print.torusMode) parts.guests.guestKinds.sync();
    if (mode === print.torusMode && (!mode || !force)) return;
    const previous = print.torusMode;
    print.torusMode = mode;
    if (mode && !beside) workEl.dataset.torus = mode;
    else delete workEl.dataset.torus;
    // Above the fully tiled print, keep the Unfold scrubber and controls.
    // This is the real Pattern stage at its own zoom, chart and resolution.
    // Put it back before a tab switch, refold, print change or another guest.
    if (previous === 'tiled' && mode !== 'tiled') { slotSmall.append(stage2); stage2.inert = false; }
    if (mode === 'tiled' && previous !== 'tiled') { slotMain.insertBefore(stage2, stage3El); stage2.inert = true; }
    if (previous && previous !== 'beside' && !(mode && !beside)) parts.printMenu.closePrintMenu(false);
    if (previous === 'paint' && !paintingTorus()) {
      disc.setChart(activeChart(), page.view.uhpAngle);
      disc.setZoom(page.view.patZoom);
    }
    if (mode) parts.cuts.ensureGeoFresh();
    parts.loop.torusPrint.reset(mode, page.view.patZoom);
    for (const [what, on] of [['lines', parts.loop.torusPrint.lined], ['goes', parts.loop.torusPrint.goes]]) if (on) workEl.dataset[what] = ''; else delete workEl.dataset[what];
    if (mode === 'paint' || mode === 'plane') makeOpening();
    parts.layout.invalidateLayouts();
    parts.printMenu.syncPrintUI();
    parts.layout.redrawAll();
  }
  /**
   * How the figure opens (open-unfold.js) is made as soon as it stands, a little at a time in the page's spare time: a press of Unfold then finds it. And once Unfold
   * stands open, how it opens into the other of the two discs, for the key that goes from the one to the other (page-charts.js, stepView).
   */
  function makeOpening() {
    if (!opensOnStage(printedShape(page.view.m))) return;
    afterPicture('opening', () => {
      const m = page.view.m, unf = parts.guests.unfNow(), pole = poleOf(page.view.chartKind);
      if (!wears() || print.torusMode === 'coming' || page.layout.decomposing || page.figure.phases.length) return false;
      if (makeSome(m, TURN, pole) || (isKind('H') && !!unf && !unf.busy() && makeSome(m, TURN, 1 - pole))) return true;
      parts.loop.torusPrint.openingMade();
      parts.body.makeAhead();
      return false;
    }, TURN);
  }
  /**
   * With the Pattern in front the Surface's figure is made in the page's spare time as well, for the tab to find it: until Thu 24 Dec 2026 the tab did not answer before the whole figure was made, up to
   * two and a half seconds on a phone where a surface has handles. And where there is room for the two pictures, the one that the scissors cut, for they put it beside the Pattern.
   */
  function makeFigure() {
    const m = page.view.m;
    if (!printedShape(m) || page.layout.mainTab !== 'pattern') return;
    let steps = null;
    afterPicture('figure for the tab', (ms) => {
      if (page.view.m !== m || page.layout.mainTab !== 'pattern' || page.layout.decomposing) return false;
      steps ??= makeUnfold(m);
      for (const till = nowMs() + ms; !steps.next().done;) if (nowMs() >= till) return true;
      if (parts.layout.roomy()) parts.body.makeAhead();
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
  function setPrint(kind, exact = false, { explicit = true, quiet = false } = {}) {
    if (kind === 'plane' || kind === 'plain') {
      if (!print.torusMode || print.torusMode === 'beside') return;
      print.unpainted = true;
      syncTorus();
      if (!quiet) parts.url.address();
      parts.meters.getSkipLog()?.onViewChange('print');
      return;
    }
    if (!PRINTS.includes(kind)) return;
    if (explicit) page.choice.printExplicit = true;
    // (from Plain: bare until this print is laid, and not for a while in the one that he had taken off)
    if (print.unpainted) { print.unpainted = false; if (print.torusMode) print.torusMode = 'coming'; }
    if (!parts.printMenu.applyPrint(kind, exact, { explicit, quiet })) return;
    if (print.torusMode) takeUp();
    // (a print that a radial view does not draw: the picture goes back to Poincaré's disc, where every print is drawn)
    if (radialRefused(page.view.chartKind)) { parts.charts.setChart('disc', true); if (!quiet) parts.url.address(); }
    if (!takesTc(print.kind)) parts.timeColor.tcDialog.close(false);                          // (a print that takes no assignment)
    else parts.timeColor.tcDialog.sync(true);                                                 // (and says what it says in the print's own words)
    parts.copies.clocksSync();
    parts.charts.syncRingCopies();
    parts.play.syncAnimPause();
    parts.meters.viewChanged('print');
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
    parts.meters.endStreak();
    if (!fluidy()) parts.pane.paneBuild(false, false);
    fluid.markDirty();
    page.pane.scStale = true; page.pane.dirty2 = true; request();
    if (!quiet) { parts.meters.getSkipLog()?.recordEvent('marks', { to: on ? 'on' : 'off' }); parts.url.address(); }
  }

  return { syncTorus, takeUp, setPrint, setMarks, makeOpening, makeFigure };
}
