// page-print.js — another print is taken, and the print that is laid on the surface's own shape.
//
//   setPrint(kind, exact, { explicit, quiet })   the print of the picture, with what goes by it (Time + Color's card, the
//                                                Clocks, a radial view that does not draw it). 'plane': the shape bare
//   syncTorus(force)                             the Shape of the Surface wears the print: painted on it ('paint'), the
//                                                pattern's own stage above it ('tiled'), or bare ('plane')
//   setMarks(on, quiet)                          the marks of the group are shown, or hidden

import { request } from './loop.js';
import { takesTc } from './motifs.js';
import { PRINTS, SURFACE_PRINT, noPrintOn } from './print-kinds.js';
import { printedShape } from './printed-shapes.js';

export function createPagePrint({ page, ask, parts, dom: { stage2, stage3El, workEl, slotMain, slotSmall } }) {
  const { disc, fluid } = parts;
  const print = page.print;
  const { isKind, paintingTorus, activeChart, radialRefused, fluidy, marksOn } = ask;

  // Shape borrows the existing Pattern renderer while the flat stage is away.
  // Plain ('plane' in URL/state) is a coating choice. It never replaces a print or its saved assignment.
  function syncTorus(force = false, allowDefault = true) {
    const available = page.layout.mainTab === 'surface' && parts.surfaceViews.front() === printedShape(page.view.m);
    if (allowDefault && available && !print.unpainted && !page.choice.printExplicit && !page.layout.decomposing && printedShape(page.view.m) && !noPrintOn(page.view.m, SURFACE_PRINT) && print.kind !== SURFACE_PRINT) {
      setPrint(SURFACE_PRINT, false, { explicit: false, quiet: true });
    }
    const mode = !available ? '' : print.unpainted ? 'plane' : parts.loop.torusPrint.tiled ? 'tiled' : 'paint';
    if (mode === print.torusMode && (!mode || !force)) return;
    const previous = print.torusMode;
    print.torusMode = mode;
    if (mode) workEl.dataset.torus = mode;
    else delete workEl.dataset.torus;
    // Above the fully tiled print, keep the Unfold scrubber and controls.
    // This is the real Pattern stage at its own zoom, chart and resolution.
    // Put it back before a tab switch, refold, print change or another guest.
    if (previous === 'tiled' && mode !== 'tiled') { slotSmall.append(stage2); stage2.inert = false; }
    if (mode === 'tiled' && previous !== 'tiled') { slotMain.insertBefore(stage2, stage3El); stage2.inert = true; }
    slotSmall.inert = paintingTorus();
    if (previous && !mode) parts.printMenu.closePrintMenu(false);
    if (previous === 'paint' && !paintingTorus()) {
      disc.setChart(activeChart(), page.view.uhpAngle);
      disc.setZoom(page.view.patZoom);
    }
    if (mode) parts.cuts.ensureGeoFresh();
    parts.loop.torusPrint.reset(mode, page.view.patZoom);
    parts.layout.invalidateLayouts();
    parts.printMenu.syncPrintUI();
    parts.layout.redrawAll();
  }
  function setPrint(kind, exact = false, { explicit = true, quiet = false } = {}) {
    if (kind === 'plane' || kind === 'plain') {
      if (!print.torusMode) return;
      print.unpainted = true;
      syncTorus();
      if (!quiet) parts.url.address();
      parts.meters.getSkipLog()?.onViewChange('print');
      return;
    }
    if (!PRINTS.includes(kind)) return;
    if (explicit) page.choice.printExplicit = true;
    if (print.unpainted) { print.unpainted = false; syncTorus(); }
    if (!parts.printMenu.applyPrint(kind, exact, { explicit, quiet })) return;
    if (print.torusMode) syncTorus(true);
    // (a print that a radial view does not draw: the picture goes back to Poincaré's disc, where every print is drawn)
    if (radialRefused(page.view.chartKind)) { parts.charts.setChart('disc', true); if (!quiet) parts.url.address(); }
    if (!takesTc(print.kind)) parts.timeColor.tcDialog.close(false);                          // (a print that takes no assignment)
    else parts.timeColor.tcDialog.sync(true);                                                 // (and says what it says in the print's own words)
    parts.copies.clocksSync();
    parts.charts.syncRingCopies();
    parts.play.syncAnimPause();
    parts.meters.getSkipLog()?.onViewChange('print');
    if (typeof parts.meters.fidelity.resetMetrics === 'function') parts.meters.fidelity.resetMetrics();
    parts.meters.markViewSwitch();
  }

  // The marks of the group, shown or hidden. They had a key in the bar from Fri 4 Dec 2026; since his note of Tue 8 Dec
  // 2026, 14:36, a letter does it: "get rid of the generator icon and instead ... I can press G to ... turn it on and G
  // to turn it off again, but I don't need a button for it" (page-ui-input.js has the key). An address still says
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

  return { syncTorus, setPrint, setMarks };
}
