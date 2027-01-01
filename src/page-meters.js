// page-meters.js — the page's meters (page-fidelity.js: skips, pops, ghosts, sharpness, the governor, the telemetry) as the
// page has them: what they look at, and what they are told of the page.
//   createPageMeters(…) → what createPageFidelity hands out, with the sync mark's monitor held to the page's rate
//   startTelemetry(…)   the episodes begin: what each says of the page

import { loop, request } from './loop.js';
import { perf } from './perf.js';
import { endTokens } from './model.js';
import { keyOf } from './tree.js';
import { isRosette } from './euclid-chart.js';
import { createPageFidelity } from './page-fidelity.js';
import { chainGlOf } from './page-disc.js';

export function createPageMeters({ page, ask, parts, dom: { $, rootEl, p2El }, times }) {
  const print = page.print;
  const { fluidy, activeChart, zoomTold } = ask;
  const fluidInitStats = parts.fluid ? parts.fluid.stats() : null;
  const meters = createPageFidelity({
    rootEl,
    fpsBtn: $('fps-meter'),
    fpsHideBtn: $('fps-hide'),
    fpsCanvas: $('fps-c'),
    c2El: $('c2'),
    c3El: $('c3'),
    p2El,
    zipcEl: $('zipc'),
    unfcEl: $('unfc'),
    isDark: parts.theme.isDark,
    // At the delayed mesh read, verify the highlighted ends still agree
    // with the renderer. The address at report time can name a later tap.
    getCutSelection: selected => {
      if (!page.choice.sel.length || selected?.size !== page.choice.sel.length || !page.choice.sel.every(e => selected.has(keyOf(e)))) return null;
      const token = page.choice.sel.map(endTokens(page.view.m).of).join('');
      return token.length === page.choice.sel.length ? token : null;
    },
    getDisc: () => parts.disc,
    getFluid: () => parts.fluid,
    slidesOpen: (ev) => !!parts.openHand?.takes(ev),
    wallsMet: () => parts.openHand?.walls ?? 0,
    isDrawPainting: () => print.kind === 'draw' && parts.copies.drawUi.isPainting(),
    getChainGl: () => chainGlOf(parts.disc),
    getClocksView: () => parts.copies?.clocksView,
    getMotionPacer: () => parts.pacer,
    getStage: () => parts.stage,
    getPaneBridge: () => parts.pane,
    getPane: () => parts.pane.pane,
    getPlayCtrl: () => parts.play,
    getFluidInitStats: () => fluidInitStats,
    getFstate: () => parts.loop.fstate,
    getLodGov: () => parts.loop.lodGov,
    getLit: () => parts.timeColor?.tcOverlay.drew(),
    getSlideSettleFrames: () => parts.loop.getSlideSettleFrames(),
    decSlideSettleFrames: () => parts.loop.decSlideSettleFrames(),
    getFrameDrawCount: () => parts.loop.getFrameDrawCount(),
    /**
     * The pane in sight in which something goes on by itself, a flow that runs, the Swirls, or what he drew: its next picture is always due (vsync.js, owes). '' for none, and where the pattern has had its picture in this frame though nothing had moved:
     * the sharp one, as a finger catches it. (The meter is told of a picture that moved, and no such one is missing.)
     */
    goesIn: () => (!parts.fluid?.isRunning() && !parts.copies?.isRunning() ? '' : ask.paintingTorus() ? 'surface' : parts.loop?.fstate.drewPattern2 ? '' : 'pattern'),
    getLastFrameBlurred: () => parts.loop.getLastFrameBlurred(),
    // Only the visible stage belongs in the fidelity and blank-frame probes.
    isShown2: () => parts.layout.shown2() || print.torusMode === 'tiled',
    isShown3: () => parts.layout.shown3() && print.torusMode !== 'tiled',
    getUnfView: () => parts.guests.getUnfView(),
    getZipView: () => parts.guests.getZipView(),
    fluidy,
    activeChart: () => activeChart(), zoomTold: () => zoomTold(),
    isRosette,
    getTimes: () => times,
    fitMain: () => parts.layout?.fitMain(),
    request,
    markDirty3: () => { page.pane.dirty3 = true; },
    onTierInvalidate: () => {
      if (parts.fluid && fluidy()) parts.fluid.markDirty();
      page.pane.dirty2 = true;
      request();
    },
    page,
  });
  // (the sync mark's monitor holds the pictures to the page's own rate, 60 a second, or to the screen's where that is asked)
  const { pacer } = parts;
  const syncTargetHzFromPacer = () => meters.syncMon.setTargetHz(pacer.getConfig().rate === 'native' ? 0 : 60);
  syncTargetHzFromPacer();
  const setPacerConfig = pacer.setConfig.bind(pacer);
  pacer.setConfig = (next = {}) => { setPacerConfig(next); syncTargetHzFromPacer(); };
  meters.paintAfterProbe();
  /** Another view is up (`what`: 'chart', 'print' or 'orbifold'). The log's episode ends with the old one, and what the meters held to compare with it is forgotten. */
  meters.viewChanged = (what) => {
    meters.getSkipLog()?.onViewChange(what);
    meters.fidelity.resetMetrics();
    meters.markViewSwitch();
  };
  return meters;
}

export function startTelemetry({ page, ask: { fluidy, marksOn }, parts, dom: { $, search, hash, activeAllPtrs } }) {
  // (This page reports as a page of its own. His words, Fri 11 Dec 2026: "Yes, the report Orbiflow has a page of its
  //  own, so the collector can link to it." The Fenchel–Nielsen page of animated-groups-fable reports as 'cut'; a
  //  sync from there must not bring that name back: test/telemetry-page.test.js.)
  parts.meters.initTelemetry({
    app: 'orbiflow',
    search,
    hash,
    perf,
    loop,
    cardsEl: $('cards'),
    newBuildBtn: $('new-build'),
    beforeLeave: () => { parts.cuts.flushSlide(false); parts.url.flush(); parts.meters.getSkipLog()?.flush('pagehide'); },
    addressNow: () => parts.url.addressNow(),
    handAt: () => (activeAllPtrs.size > 0 ? performance.now() : page.hand.lastInputAt),
    getCatalogOpenSnap: () => (parts.catalog.famous && parts.catalog.famous.isOpen() && typeof parts.catalog.famous.summary === 'function' ? parts.catalog.famous.summary() : null),
    getUiFlags: () => ({
      surfaceView: parts.layout.shown3() ? parts.surfaceViews.front() : '',
      mainTab: page.layout.mainTab, framedElsewhere: parts.theme.FRAMED_ELSEWHERE, marksOn: marksOn(), full: parts.chrome.isFull(),
      visc: parts.printMenu.getViscosity(), multiscale: parts.printMenu.getMultiscale(), printMenuOpen: parts.printMenu.isPrintMenuOpen(),
      printTuning: parts.printMenu.isPrintTuning(), viewsNoteOpen: !!($('views-note') && !$('views-note').hidden),
      infoOpen: parts.about.infoUp(), zipOpen: !!parts.guests.zipNow(), unfoldOpen: !!parts.guests.unfNow(),
      toy: page.layout.toy, decomposing: page.layout.decomposing,
    }),
    onWake: () => { if (fluidy()) parts.fluid.markDirty(); page.pane.dirty2 = page.pane.dirty3 = true; request('wake'); },
  });
}
