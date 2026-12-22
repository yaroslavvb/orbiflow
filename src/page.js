import './frame-clock.js'; // first: full-rate requestAnimationFrame inside spacesheep's frame on WebKit, before any tap
// page.js — Orbiflow: interactive 2D orbifold flow, tilings, 3D surfaces, unfolding, and pairs of pants.
//
// The model (model.js) is the surface and its cuts; the figure (figure.js, gl3.js) shows how the pieces hang
// together and comes apart at a cut; the pattern (pattern.js, disc.js) is the surface's own chainmail, which no cut
// and no slider breaks. A feature is chosen by a tap in either picture; the last two chosen are what Cut carves off.
//
// This file makes the page: its state, its parts in the order in which one stands on another, and its first surface.
// What a part does is in the part's own file.

import { loop, request, later } from './loop.js';
import { perf } from './perf.js';
import { getFlags, onFlagsChange } from './flags.js';
import { getKnobs, onKnobsChange } from './knobs.js';
import { decode, COLORS } from './model.js';
import { setSceneDefer } from './pattern.js';
import { subtilingName } from './subtiling.js';
import { takesTc } from './motifs.js';
import { PRINTS, figured, isWoven, enginePrint, entryOf, defaultPrintOf, noPrintOn } from './print-kinds.js';
import { parseHexRgb } from './gl-math.js';
import { euclidChartOf, isFrieze, isRosette } from './euclid-chart.js';
import { createIos120HzController } from './vendor/motion/ios-120hz.js';
import { createMotionPacer, parseMotionConfig } from './vendor/motion/motion-60hz.js';
import { parseSoftSizes, setSoftSizes } from './exposure.js';
import { tcSetLiveTest } from './tc-store.js';
import { parseToplineParam } from './page-meter.js';
import { tcKeyOff } from './tc-ui.js';
import { printedShape } from './printed-shapes.js';
import { shaderCompile } from './shader-compile.js';
import { createShaderProgressUI, firstBusy } from './shader-progress-ui.js';
import { createPageState } from './page-state.js';
import { createPageAsk } from './page-ask.js';
import { createPageDom } from './page-dom.js';
import { createPageStage } from './page-stage.js';
import { createPageFluid } from './page-fluid.js';
import { createPageDisc, chainGlOf, finishGl } from './page-disc.js';
import { createPageMeters, startTelemetry } from './page-meters.js';
import { createPagePlay, createPlayWarm } from './page-play.js';
import { createPagePopups } from './page-popups.js';
import { createViewsUI, createFunnelAim } from './page-views.js';
import { createSceneHelper, WEAVE } from './page-scene.js';
import { createCardsUI } from './page-cards.js';
import { createPaneBridge } from './page-pane.js';
import { createPageLoop } from './page-loop.js';
import { createViewportChrome } from './page-chrome.js';
import { installSigFieldAndPad } from './page-sig-field.js';
import { createCatalogAndBook } from './page-catalog.js';
import { installPathPop, installCentrePop, holdOpens } from './page-pops.js';
import { createPrintMenuUI } from './page-print-menu.js';
import { installPenHover } from './page-pen.js';
import { installPageInputListeners } from './page-ui-input.js';
import { createSurfaceViews } from './page-surface-views.js';
import { createPageCamera } from './page-camera.js';
import { createPageCharts, chartsFromAddress } from './page-charts.js';
import { createPagePick } from './page-pick.js';
import { createPageLayout, wholeWindow } from './page-layout.js';
import { createPageGuests } from './page-guests.js';
import { createPageWords } from './page-words.js';
import { createPageCuts } from './page-cuts.js';
import { createPagePlaces } from './page-places.js';
import { createPageTimeColor } from './page-time-color.js';
import { createPageCopies } from './page-copies.js';
import { createPageFigures } from './page-figures.js';
import { createPagePrint } from './page-print.js';
import { createPageUrl } from './page-url.js';
import { createPageLoad } from './page-load.js';
import { createPageTheme } from './page-theme.js';
import { createPageAbout } from './page-about.js';
import { installViewCard } from './page-view-card.js';
import { createPageBoot, restOutOfSight, drawWhenBackInSight } from './page-boot.js';
import { installPageApi } from './page-api.js';

const FULL = 'https://yaroslavvb.github.io/orbiflow/';

// ------------------------------------------------------------------- the state, and what is handed to every part

// The page's state (page-state.js), made here and handed whole to the parts.
const page = createPageState();
// The page's parts, each kept here under its name as it is made: `parts.charts` is what src/page-charts.js hands out,
// and `parts.charts.setChart('band')` calls it. A part reads another at the time it needs it, never as it is made
// itself (but for what stands by then, which the order below says: the engines first, stage, fluid, disc, pane).
const parts = {};
/** The page's elements, and what does not change while its window is open (page-dom.js). */
const dom = createPageDom();
wholeWindow(parts);
/** What the page can be asked about itself (page-ask.js). */
const ask = createPageAsk(page, { fluidHasPiece: () => !!(parts.fluid && parts.fluid.hasDomain()) });
const all = { page, ask, parts, dom };

const { $, still, rootEl, p2El, stage2, activeTouchPtrs, activeAllPtrs } = dom;
const print = page.print;
const { fluidy, strandy, woven, styleOf, marksDefault, marksOn, activeSphereChart, activeEuclidChart, activeChart, renderChart, renderFlatChart, renderMarks } = ask;

// ------------------------------------------------------------------- the clock, the address and the engines

parts.theme = createPageTheme(all);
parts.figures = createPageFigures(all);

const spans = {
  spanCollars: perf.registerStage('collars'),
  spanScene: perf.registerStage('scene'),
  spanWeave: perf.registerStage('weave'),
  spanDiscDraw: perf.registerStage('disc.draw'),
  spanPanePush: perf.registerStage('pane.push'),
  spanGl3Pose: perf.registerStage('gl3.pose'),
};
page.pane.flagsSnap = getFlags(); page.pane.knobsSnap = getKnobs();
onFlagsChange(() => {
  page.pane.flagsSnap = getFlags();
  if (parts.loop) parts.loop.invalidateBareFluidRimKey();
  if (parts.fluid && fluidy()) { parts.fluid.setOverlayDirty(true); page.pane.dirty2 = true; }
});
onKnobsChange(() => { page.pane.knobsSnap = getKnobs(); });
setSceneDefer((fn) => later('scene.ahead', fn, 1.4));

parts.pacer = createMotionPacer(parseMotionConfig(dom.search, dom.hash));
// (the two sizes of the exposure's soft end, when the address moves them for a look: exposure.js, `msoft`)
setSoftSizes(parseSoftSizes(dom.search, dom.hash));
loop.setPacer(parts.pacer);
parts.pacer.probeDisplayHz(14);

parts.url = createPageUrl(all);
parts.coi = createIos120HzController({
  inCrossOriginFrame: dom.framed, swUrl: './orbiflow-coi-sw.js',
  restoreKey: 'orbiflow_coi_restore_v1', metaKey: 'orbiflow_coi_meta_v1', autoRelockKey: 'orbiflow_ios_auto_relock_v1',
  scopeHint: 'orbiflow',
  beforeNavigate: () => { parts.cuts?.flushSlide(false); parts.url.address(); parts.meters?.getSkipLog()?.flush('pagehide'); },
  canAutoRelockNow: () => ({ tab: 'play', editingCustomInput: document.activeElement === $('custom-in') }),
  allowAutoRelock: () => parts.pacer.getConfig().rate === 'native',
});
const coiReady = parts.coi.init();

// (one bar for what takes long: the shaders' making, and the solve of a time reversal in the Jets, added below)
const longWork = firstBusy(shaderCompile);
createShaderProgressUI($('shader-progress'), longWork);

parts.stage = createPageStage(all);
parts.fluid = createPageFluid(all);
longWork.add(parts.fluid.turnSolveProgress);
page.pane.knobsSnap = getKnobs();                                    // (the fluid has knobs of its own)
// ("Time + Color", tc-store.js: an assignment is looked at under the prints that take one alone: motifs.js, takesTc)
tcSetLiveTest(() => takesTc(print.kind));
parts.disc = createPageDisc(all);

/** How long the last picture's steps took, in ms. */
const times = { collars: 0, scene: 0, paint: 0, cones: 0, build: 0, builds: 0, weave: 0, bands: 0, gl3: parts.stage.times };
parts.pane = createPaneBridge({
  canvas: p2El, stage2, perf, spanPanePush: spans.spanPanePush, finishGlSync: finishGl,
  getDisc: () => parts.disc, getTimes: () => times, getLastFrameBlurred: () => (parts.loop ? parts.loop.getLastFrameBlurred() : false),
  marksOn, ensureCommas: () => parts.figures.ensureCommas(), ensureGeoFresh: () => parts.cuts.ensureGeoFresh(),
  page,
});
parts.meters = createPageMeters({ ...all, times });

// ------------------------------------------------------------------- the two pictures, and what is done to the surface

chartsFromAddress(page, location.href);
parts.popups = createPagePopups(all);
const { closePopups, closeViewsNote } = parts.popups;
parts.views = createViewsUI({
  stage2, barEl: dom.barEl, chartBtn: $('chart-btn'),
  viewsKey: $('views-key'), viewsNote: $('views-note'), viewsHeadEl: $('views-head'), viewsRowsEl: $('views-rows'), viewsNowName: $('views-now-name'),
  still, getSphereChart: activeSphereChart, activeEuclidChart,
  getWorkEl: () => dom.workEl, getC2El: () => $('c2'), getTabPatternEl: () => $('tab-pattern'),
  isUnfoldOpen: () => !!parts.guests.unfNow(),
  setChart: (kind) => parts.charts.setChart(kind), closePrintMenu: (r) => parts.printMenu.closePrintMenu(r), hostFoot: () => parts.chrome.hostFoot(),
  whyNot: (id) => parts.charts.whyNotView(id),
  onWhy: (el, text) => { if (el) el.title = text; },
  // (only one floating dialog/list stays up at a time)
  onViewsNoteChange: (open) => { if (open) closePopups('views'); parts.meters.getSkipLog()?.recordEvent('views-note', { to: open ? 'open' : 'close' }); },
  page,
});
parts.aim = createFunnelAim({
  moveStep: (step, halved, batch, aiming) => parts.camera.moveStep(step, halved, batch, aiming),
  weaveOpts: WEAVE,
  page,
});
parts.words = createPageWords({
  page, ask, els: dom, $, IS_IOS_WK_THIRD_PARTY: dom.iosGuest, fluid: parts.fluid, syncDecOff: () => parts.layout.syncDecOff(), getSceneCtrl: () => parts.scene,
});
parts.print = createPagePrint(all);
{
  const { fluid, stage, disc, pane: paneBridge, aim: funnelAim, meters: pageFidelity } = parts;
  const { say, sayAnew } = parts.words, { address, touch } = parts.url, { setPrint } = parts.print, { paneBuild } = paneBridge;
  parts.cuts = createPageCuts({
    page, ask, funnelAim, fluid, stage, disc, paneBridge, paneBuild, getPageLoop: () => parts.loop, pageFidelity, say, sayAnew, address, touch, setPrint,
    setDecompose: (...a) => parts.layout.setDecompose(...a), shown2: () => parts.layout.shown2(), shown3: () => parts.layout.shown3(), redrawAll: () => parts.layout.redrawAll(),
    holdBand: () => parts.charts.holdBand(), bandNow: () => parts.charts.bandNow(), getWv: () => parts.scene.wv, ensureScene: () => parts.scene.ensureScene(),
    syncCards: () => parts.cards.syncCards(), buildCards: () => parts.cards.buildCards(),
    tcBase: () => parts.timeColor.tcBase(), scrollBase: () => parts.timeColor.scrollBase(),
  });
}
parts.layout = createPageLayout(all);
parts.guests = createPageGuests(all);
{
  // (other drawings of the same surface: the key at the upper left of the Surface and its board, page-surface-views.js.
  // The figure is what the scissors, Unfold and Zip it up work on: while any of them is up, it is in front)
  const keepPrintOnDec = () => page.layout.decomposing && !!printedShape(page.view.m) && !print.unpainted;
  parts.surfaceViews = createSurfaceViews({
    key: $('sv-key'), board: $('sv-board'), stage: parts.stage, getModel: () => page.view.m, isDark: parts.theme.isDark,
    figureOnly: () => (page.layout.decomposing && !keepPrintOnDec()) || !!page.figure.guestFrame || !!page.figure.guestFigure || !!parts.guests.zipNow() || !!(parts.guests.unfNow() && !parts.guests.unfNow().onTorus()),
    redraw: () => { parts.print.syncTorus(); parts.meters.markViewSwitch(); page.pane.dirty3 = true; request(); },
    changed: () => { if (page.view.m && !page.figure.addrQuiet) parts.url.address(); },
    swapped: () => {
      // The scissors and the guest views can also change the drawing.
      parts.meters.getSkipLog()?.onViewChange('surface-view');
      parts.meters.fidelity.resetMetrics();
      parts.meters.fidelity.suppress(450);
    },
    record: (op, detail) => { parts.meters.getSkipLog()?.recordEvent(op, detail); },
    closeOthers: () => closePopups('sv'),
  });
}
parts.pick = createPagePick(all);
parts.charts = createPageCharts(all);
parts.camera = createPageCamera(all);
parts.play = createPagePlay(all);
parts.playWarm = createPlayWarm(all);
parts.places = createPagePlaces(all);

// ------------------------------------------------------------------- the picture of each frame

{
  const { ensureGeoFresh } = parts.cuts, { ensureCommas, layCorners, figureTheta } = parts.figures, { say } = parts.words, { both } = parts.layout;
  parts.scene = createSceneHelper({
    ensureGeoFresh, both, fluidy, strandy, woven, marksOn: renderMarks, figured, styleOf, figureTheta, activeEuclidChart: renderFlatChart, isFrieze, ensureCommas, layCorners, say,
    getDisc: () => parts.disc, getFluid: () => parts.fluid, getTimes: () => times, getLodGov: () => parts.loop.lodGov, getGovernor: () => parts.meters.governor,
    isPaneOn: () => parts.pane.on, isInLodStill: () => parts.loop.isInLodStill(), fluidHasStructuralOverlay: () => parts.loop.fluidHasStructuralOverlay(), getProtoStats: () => parts.loop.protoStats,
    markDirty2AndRequest: () => { page.pane.dirty2 = true; request(); },
    setSceneState: (nextSc, stale, onlyLines, nextMoves, nextKey) => { page.pane.sc = nextSc; page.pane.scStale = stale; page.pane.scOnlyLines = onlyLines; page.pane.scMoves = nextMoves; page.pane.scKey = nextKey; },
    page,
  });
}
{
  // (the bag's text is read by tools/lib/page-tape.mjs, which plays the loop over a world of its own: it knows these names)
  const { pacer: motionPacer, stage, disc, fluid, pane: paneBridge, play: playCtrl, scene: sceneCtrl, meters: pageFidelity, surfaceViews } = parts;
  const { pane, paneBuild, panePush } = paneBridge;
  const { ensureGeoFresh, ensureLayoutFresh, carvedSide, hint, movedInSight, flushSlide } = parts.cuts;
  const { ensureCommas, figureTheta } = parts.figures, { patternNeeded, shown3 } = parts.layout, { stepGlide } = parts.places, { stepPlay } = parts.play;
  const { isDark } = parts.theme, { touch } = parts.url, { schedulePlayWarm } = parts.playWarm, { viewOf, cutNo, isFeat, paintingTorus } = ask;
  const RGB = COLORS.map(parseHexRgb), finishChainGl = () => finishGl(chainGlOf(disc)), renderZoom = () => (paintingTorus() ? disc.zoom : page.view.patZoom);
  parts.loop = createPageLoop({
    stage2, motionPacer, stage, disc, fluid, paneBridge, pane, playCtrl, sceneCtrl, pageFidelity,
    RGB, still, spans, finishChainGl,
    getSphereChart: () => activeSphereChart(), getPatZoom: renderZoom,
    getDrawing: () => surfaceViews.drawing(),
    getActiveTouchPtrs: () => activeTouchPtrs,
    getOmitGen: () => (parts.timeColor.tcOverlay && parts.timeColor.tcOverlay.omitFilter ? parts.timeColor.tcOverlay.omitFilter() : null),
    ensureGeoFresh, ensureLayoutFresh, ensureCommas, figureTheta, viewOf,
    activeChart: renderChart, activeEuclidChart: renderFlatChart, isFrieze, isRosette, isDark, shown2: patternNeeded, shown3,
    fluidy, strandy, woven, figured, styleOf, marksOn: renderMarks, cutNo, carvedSide,
    hint, movedInSight, flushSlide, stepGlide, stepPlay, paneBuild, panePush,
    touch, getTimes: () => times, isFeat, schedulePlayWarm,
    page,
  });
}

// ------------------------------------------------------------------- the cards, the menus and the keys

{
  const { slide, choose, promote, joinNow } = parts.cuts, { showCut } = parts.places, { syncOpen } = parts.layout;
  parts.cards = createCardsUI({
    getCardsEl: () => $('cards'), getFeatsEl: () => $('feats'),
    slide, choose, promote, joinNow, showCut, syncOpen,
    onTwistInput: (cutId) => { clearTimeout(page.hand.twistOff); page.hand.twisting = cutId; },
    onTwistChange: () => { clearTimeout(page.hand.twistOff); page.hand.twistOff = setTimeout(() => { page.hand.twisting = null; page.pane.dirty3 = true; request(); }, 900); },
    onSliderChange: () => {
      clearTimeout(page.hand.slideRestTimer); page.hand.slideRestTimer = 0; page.hand.slideUntil = 0; page.hand.probedSlideId = null;
      parts.cuts.flushSlide(false); parts.cuts.ensureGeoFresh(); parts.pane.settleAll();
      const preScene = parts.layout.shown2() ? parts.pane.paneBuild(false) : (parts.pane.want && print.kind === 'commas' && (parts.pane.stale = true), null);
      if (preScene && parts.layout.shown2()) { page.pane.dirty2 = false; parts.loop.draw2(preScene); }
      parts.url.address();
    },
    onPointChange: () => { parts.fluid.setOverlayDirty(true); page.pane.dirty2 = page.pane.dirty3 = true; request(); },
    page,
  });
}
page.layout.urlDebug = parseToplineParam('', location.hash);
{
  const { sizeFigures } = parts.figures, { evalKagomeStatus, wovenKind } = parts.scene, { paneBuild } = parts.pane, { say } = parts.words, { address, touch } = parts.url;
  parts.printMenu = createPrintMenuUI({
    $, PRINTS, entryOf, noPrintOn, defaultPrintOf, isWoven, figured, fluidy, enginePrint, marksDefault, marksOn,
    quotientName: (model) => subtilingName(model) || 'Quotient',
    getFluid: () => parts.fluid, getGovernor: () => parts.meters.governor, getFidelity: () => parts.meters.fidelity, getPageFidelity: () => parts.meters, getSkipLog: () => parts.meters.getSkipLog(),
    getPlayCtrl: () => parts.play, closeViewsNote, hostFoot: () => parts.chrome.hostFoot(),
    sizeFigures, evalKagomeStatus, wovenKind, paneBuild, say, address, touch, request,
    onSetPrint: (kind, exact) => parts.print.setPrint(kind, exact),
    toggleTimeColor: () => parts.timeColor.tcDialog.toggle(),
    isTimeColorOpen: () => parts.timeColor.tcDialog.isOpen(),
    getTcKeyOff: (still) => tcKeyOff(page.view.m, parts.timeColor.tcCardBase(), { still }),
    currentLoopProblem: () => parts.timeColor.currentLoopProblem(),
    page,
  });
}
// (the print picker closes every other floating dialog before its own menu opens; capture phase leaves #print-tc intact.
//  A single press shows the core prints; a long press or right-click shows all prints, his note of Sun 20 Dec 2026, 11:41.)
{
  const pk = $('print-pick'), pm = $('print-menu');
  if (pk) {
    let holdOpen = false;
    pk.addEventListener('click', () => {
      if (pm && !holdOpen) delete pm.dataset.all;
      closePopups('print');
    }, true);
    pk.addEventListener('keydown', (ev) => {
      if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
        if (pm && !holdOpen) delete pm.dataset.all;
        closePopups('print');
      }
    }, true);
    holdOpens(pk, {
      can: () => !pk.disabled,
      open: () => {
        if (!pm) return;
        holdOpen = true;
        pm.dataset.all = '1';
        closePopups('print');
        if (!parts.printMenu.isPrintMenuOpen()) pk.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
        holdOpen = false;
      },
    });
  }
}
parts.timeColor = createPageTimeColor(all);
parts.copies = createPageCopies(all);
parts.load = createPageLoad(all);
{
  const { load } = parts.load, { surfaceForBad, fitMain } = parts.layout, { closePrintMenu } = parts.printMenu;
  parts.chrome = createViewportChrome({
    rootEl, slotMain: dom.slotMain, fullBtn: $('full-btn'), fullExit: $('full-exit'),
    getFluid: () => parts.fluid, getDisc: () => parts.disc, getStage: () => parts.stage, getFidelity: () => parts.meters.fidelity, getGovernor: () => parts.meters.governor,
    getSkipLog: () => parts.meters.getSkipLog(), getAbout: () => parts.about?.about, getFamous: () => parts.catalog?.famous,
    closePrintMenu, closeViewsNote, fitMain, request,
    page,
  });
  const { hostFoot } = parts.chrome;
  parts.catalog = createCatalogAndBook({
    $, still, getFluid: () => parts.fluid, getDisc: () => parts.disc, getPaneBridge: () => parts.pane, getPane: () => parts.pane.pane,
    getPlayCtrl: () => parts.play, getFstate: () => parts.loop.fstate,
    getLastActiveAt: () => parts.meters.getLastActiveAt(), getActiveAllPtrs: () => activeAllPtrs,
    getSkipLog: () => parts.meters.getSkipLog(), getSigFieldCtrl: () => parts.sigField, load, surfaceForBad, closePrintMenu, closeViewsNote: (r) => { closeViewsNote(r); closePopups(); }, hostFoot,
    page,
  });
  // (Play asks what is in sight when the book has come up, when it is put away, and when the window changes under it)
  const book = $('famous'), look = () => parts.play.sightChanged();
  if (book) {
    book.addEventListener('animationend', (ev) => { if (ev.target === book.firstElementChild) look(); });
    book.addEventListener('close', look);
    window.addEventListener('resize', () => { if (book.open) look(); }, { passive: true });
  }
  parts.about = createPageAbout(all);
  parts.sigField = installSigFieldAndPad({ $, load, surfaceForBad, hostFoot, page });
}
{
  const { figureAlone, resetFigure } = parts.layout, { centre, placeChosen, wayHome, lightPlace, keptPlace, wayChosen } = parts.places;
  parts.paths = installPathPop({ $, still, playCtrl: parts.play, fullAddress: parts.url.fullAddress, framed: dom.framed, FULL, overlay: parts.timeColor.tcOverlay, getBase: parts.timeColor.tcCardBase, onWayChosen: wayChosen, onOpen: () => closePopups('path') });
  parts.centre = installCentrePop({ $, page, figureAlone, resetFigure, centre, centreOn: placeChosen, wayHome, lightPlace, kept: () => keptPlace()?.id ?? null, closeOthers: () => closePopups('centre') });
}
parts.viewCard = installViewCard(all);
parts.pen = installPenHover({ $, rootEl, stage2, p2El });
parts.boot = createPageBoot(all);
{
  const { unfOpenBtn, guestKinds, getZipView, getUnfView } = parts.guests;
  const { wideMq, shortSideMq, both, shown2, shown3, cardsAreTabs, syncOpen, figureAlone, resetFigure, setMain, setDecompose, toyDue, setToy, fitMain } = parts.layout;
  const { hitAt, playable } = parts.pick, { choose, cutNow, refreshPreview, unslide } = parts.cuts, { settleAll, panePush } = parts.pane;
  const { wayHome, centreOnWayId } = parts.places, { address, fullAddress, openLook } = parts.url, { setInfo, infoUp } = parts.about, { bookWalks, bookGo } = parts.catalog;
  const { holdTier, setScreenWatch, setTopline, sizeLatencyCanvas } = parts.meters, { isPrintMenuOpen, closePrintMenu } = parts.printMenu, { isFull, setFull } = parts.chrome;
  parts.input = installPageInputListeners({
    $, stage2, p2El, slotMain: dom.slotMain, decBtn: dom.decBtn, infoBtn: dom.infoBtn, unfOpenBtn, guestKinds, wideMq, shortSideMq,
    getDisc: () => parts.disc, getStage: () => parts.stage, getFluid: () => parts.fluid,
    getPaneBridge: () => parts.pane, getPlayCtrl: () => parts.play, getGovernor: () => parts.meters.governor,
    getZipView, getUnfView, getFamous: () => parts.catalog.famous,
    isBoth: both, isShown2: shown2, isShown3: shown3,
    cardsAreTabs, syncOpen, hitAt, playable, choose, cutNow, setMarks: parts.print.setMarks, marksOn, load: parts.load.load, wayHome, figureAlone, resetFigure,
    movePattern: parts.camera.movePattern, settleAll, panePush, refreshPreview, address, handOnPlay: parts.play.handOnPlay, unslide, clearGlide: () => { page.hand.glide = null; },
    setMain, setDecompose, setInfo,
    bookWalks, bookGo, infoUp, fullAddress, flatChartOf: euclidChartOf, activeChart, setChart: parts.charts.setChart,
    decode, openLook, holdTier, setScreenWatch, setTopline,
    onToplineParam: (tl) => { page.layout.urlDebug = tl; parts.url.touch(); },
    centreOnWayId,
    toyDue, setToy, fitMain, sizeLatencyCanvas,
    isPrintMenuOpen, closePrintMenu, isFull, setFull,
    centreManaged: true, syncPenHoverTarget: parts.pen.syncTarget,
    isTimeColorOpen: () => parts.timeColor.tcDialog.isOpen(), closeTimeColor: () => parts.timeColor.tcDialog.close(true),
    activeTouchPtrs, activeAllPtrs,
    request, isPainting: () => parts.copies.painting(),
    page,
  });
}
parts.places.installRightClick();

// ------------------------------------------------------------------- the page opens

restOutOfSight(all);
parts.meters.initScreenWatch();
parts.layout.startLayout();
parts.boot.start(coiReady);
startTelemetry(all);
drawWhenBackInSight(all);

installPageApi({ ...all, times });
