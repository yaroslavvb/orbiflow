// page-fluid.js — the fluids' engine (fluid-loop.js: the Fluid, the Jets, and the Waves and the Ripples in its seat) as the page has it: what it asks of
// the page, and what its keys and its solver do to it.

import { request } from './loop.js';
import { perf } from './perf.js';
import { createFluidLoop } from './fluid-loop.js';
import { placeAsItOpens } from './fluid-domain.js';
import { enginePrint, programmeOf } from './print-kinds.js';

export function createPageFluid({ page, ask: { renderChart }, parts, dom: { $, stage2 } }) {
  const print = page.print;
  let listedAt = 0;
  /** May another surface be about to be chosen: is the catalogue open, or the field being typed in, for a second at least? (First it comes up: a program that a phone links holds that too.) */
  function isChoosing() {
    const isOpen = !!parts.catalog?.famous?.isOpen() || document.activeElement === $('custom-in');
    listedAt = isOpen ? listedAt || performance.now() : 0;
    return isOpen && performance.now() - listedAt > 1000;
  }
  /** Is a hand at a key of the page, at a list that is open, in the field of the symbol or at the Surface's tab: is something else about to be asked of the card? */
  const isElsewhere = () => !!parts.catalog?.famous?.isOpen() || document.activeElement === $('custom-in') || ['prints', 'views', 'figure'].some((what) => parts.copies?.isNear(what));
  return createFluidLoop({
    asyncCompile: true,
    getTorusCell: () => parts.loop?.torusPrint?.fluidCell,
    canvas: $('c2'),
    stage2,
    fluidBarEl: $('draw-btn'),
    fluidBtns: [$('draw-btn')].filter(Boolean),
    onJetsLook: () => { parts.printMenu.syncJetStyle(); if (page.view.m) parts.url.address(); parts.meters.markViewSwitch(); const sl = parts.meters.getSkipLog(); if (sl) { sl.onViewChange('jets-look'); sl.recordAction('jets-look'); } },
    getModel: () => page.view.m,
    getPrintKind: () => enginePrint(print.kind),
    onJetStyle: () => parts.printMenu.syncJetStyle(),
    // (another set of jets is laid. What each has is told on their piece, and on a hyperbolic surface that follows a slider once it has stood, fluid-loop-slide.js: an address that was written before it came says what was told a step before. jet-copies.js, tcEachWord)
    onJetWells: () => { parts.printMenu.syncJetWellsUI(); parts.printMenu.syncTimeColorKey(); parts.url?.touch(); },
    onLoopStatus: () => parts.printMenu.syncTimeColorKey(),
    // (the solve of a time reversal runs the fluid at several steps a frame for a few seconds: a frame of it that comes
    // late is the solve's own, and no reason to draw the picture coarser from then on; and a picture that runs on that
    // fast, under a bar that says so, is no pop of the picture's for the meter to count)
    onTurnSolve: () => { parts.meters.governor.suppressMotionAdaptation(1500); parts.meters.fidelity.suppress(1500); },
    getProgramme: () => programmeOf(print.kind),
    // (the Waves go by the assignment's plan on the surface's own piece, as the Swirls do)
    getPlan: (m, base) => parts.timeColor?.clocksPlan(m, base) ?? null,
    getOwnPiece: () => parts.timeColor?.ownPiece() ?? null,
    isPrintPaused: () => parts.play.isPrintPaused(),
    // (while the Surface wears the print: the chart its texture is laid out in, which the shape reads it by. The fluid was drawn in
    // Poincaré's disc whatever that was, and the Jets of oo and ooo stood twice too large on the surface, cut off at every seam)
    getChartKind: () => parts.loop?.torusPrint?.chart() || renderChart(),
    getUhpAngle: () => page.view.uhpAngle,
    getRiemannView: () => page.view.riemannView,
    getCellScale: () => parts.disc.cellScale,
    isAsleep: () => !!parts.meters?.getIdleSleepCtrl?.()?.isSleeping(),
    // (what lies open under Unfold is exposed by the stage: torus-print.js, through)
    getMotionShutter: () => (parts.loop?.torusPrint?.flat ? 0 : parts.pacer.getConfig().shutter),
    isDark: parts.theme.isDark,
    getTier: () => (parts.meters ? parts.meters.governor.tier : 0),
    getDev: () => (parts.meters ? parts.meters.governor.dev : null),
    isShown2: () => parts.layout.patternNeeded(),
    isToBeWorn: () => print.torusMode === 'coming',
    /** How many cells a side the closed figure that wears the flow asks of the piece's ink; 0: none does. (`atBest`: whatever the level of the quality is) */
    getWornInk: (atBest) => parts.loop?.torusPrint?.inkAsked?.(atBest) || 0,
    /** And how far across and up from the picture's middle it reads that (torus-print.js, inkWithin). */
    getWornWithin: () => parts.loop?.torusPrint?.inkWithin?.(),
    /** Is the picture that is drawn one of the several that it wears of a flow that is stopped? */
    isOneOfSeveral: () => !!parts.loop?.torusPrint?.isOneOfSeveral?.(),
    /** Where the fluid's piece is to lie for it, and else for the Pattern, or null; and whether a piece there has the finer ink for that (torus-print.js; fluid-domain.js, placeAsItOpens). */
    getFlowPlace: () => parts.loop?.torusPrint?.flowPlace?.() ?? placeAsItOpens(page.view.m),
    isFinerThere: (piece) => (parts.loop?.torusPrint?.flowPlace?.() ? parts.loop.torusPrint.isFinerThere(piece) : !!piece),
    isDecomposing: () => page.layout.decomposing,
    // (is a hand where one press asks for programs that no picture has had need of: fluid-gl-compile.js, mayComeAhead. And 'worn': is the Surface in sight, whose figure may ask for a finer ink in the first picture of all)
    handNear: (what) => (what === 'sliders' ? page.layout.decomposing : what === 'worn' ? parts.layout.shown3() : what === 'views' || what === 'figure' || what === 'piece' ? !!parts.copies?.isNear(what) : what === 'else' ? isElsewhere() : isChoosing()),
    getDisc: () => parts.disc,
    getClocksView: () => parts.copies?.clocksView,
    hitAt: (p, unit) => parts.pick.hitAt(p, unit),
    choose: (item) => parts.cuts.choose(item),
    promote: (item) => parts.cuts.promote(item),
    onSetPrint: (kind) => parts.print.setPrint(kind),
    onPaneOff: () => parts.pane.paneOff(),
    onArrive: () => parts.copies.clocksSync(),
    onUiSync: () => parts.play?.syncAnimPause?.(),
    request,
    perf,
  });
}
