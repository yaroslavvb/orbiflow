import './frame-clock.js'; // first: full-rate requestAnimationFrame inside spacesheep's frame on WebKit, before any tap
// page.js — Orbiflow: interactive 2D orbifold flow, tilings, 3D surfaces, unfolding, and pairs of pants.
//
// The model (model.js) is the surface and its cuts; the figure (figure.js, gl3.js) shows how the pieces hang
// together and comes apart at a cut; the pattern (pattern.js, disc.js) is the surface's own chainmail, which no cut
// and no slider breaks. A feature is chosen by a tap in either picture; the last two chosen are what Cut carves off.
//
// This file makes the page: its state, its parts in the order in which one stands on another, and its first surface.
// What a part does is in the part's own file; README.md, beside this one, says which file has what.

import { loop, request, later } from './loop.js';
import { perf } from './perf.js';
import { getFlags, onFlagsChange } from './flags.js';
import { installThirdRefresh } from './third-refresh.js';
import { getKnobs, onKnobsChange } from './knobs.js';
import { COLORS } from './model.js';
import { setSceneDefer } from './pattern.js';
import { figured, takesTc } from './print-kinds.js';
import { parseHexRgb } from './gl-math.js';
import { isFrieze, isRosette } from './euclid-chart.js';
import { createIos120HzController } from './vendor/motion/ios-120hz.js';
import { createMotionPacer, parseMotionConfig } from './vendor/motion/motion-60hz.js';
import { parseSoftSizes, setSoftSizes } from './exposure.js';
import { tcSetLiveTest } from './tc-store.js';
import { parseToplineParam } from './page-meter.js';
import { tcKeyOff } from './tc-ui.js';
import { shaderCompile } from './shader-compile.js';
import { createShaderProgressUI, firstBusy } from './shader-progress-ui.js';
import { createPageState } from './page-state.js';
import { createPageAsk } from './page-ask.js';
import { createPageDom } from './page-dom.js';
import { createPageStage } from './page-stage.js';
import { createPageFluid } from './page-fluid.js';
import { createPageDisc, chainGlOf } from './page-disc.js';
import { finishGl } from './gpu-monitor.js';
import { createPageMeters, startTelemetry } from './page-meters.js';
import { createPagePlay, createPlayWarm } from './page-play.js';
import { createPagePopups } from './page-popups.js';
import { createViewsUI, createFunnelAim } from './page-views.js';
import { createSceneHelper, WEAVE } from './page-scene.js';
import { createPageCards } from './page-cards.js';
import { createPaneBridge } from './page-pane.js';
import { createPageLoop } from './page-loop.js';
import { createPageChrome } from './page-chrome.js';
import { createPageSigField } from './page-sig-field.js';
import { createPageCatalog } from './page-catalog.js';
import { installPathPop, installCentrePop } from './page-pops.js';
import { createPrintMenuUI, installPrintKey } from './page-print-menu.js';
import { installPenHover } from './page-pen.js';
import { installPageInputListeners } from './page-ui-input.js';
import { createPageSurfaceViews } from './page-surface-views.js';
import { createPageCamera } from './page-camera.js';
import { createPageOpenHand } from './page-open-hand.js';
import { createPageCharts, chartsFromAddress } from './page-charts.js';
import { createPagePick } from './page-pick.js';
import { createPageLayout, wholeWindow } from './page-layout.js';
import { createPageGuests } from './page-guests.js';
import { createPageWords } from './page-words.js';
import { createPageBody } from './page-body.js';
import { createPageCuts } from './page-cuts.js';
import { createPagePlaces } from './page-places.js';
import { createPageTimeColor } from './page-time-color.js';
import { createTurnSign } from './turn-sign.js';
import { createPageCopies } from './page-copies.js';
import { createPageFigures } from './page-figures.js';
import { createPagePrint } from './page-print.js';
import { createPageUrl } from './page-url.js';
import { createPageLoad } from './page-load.js';
import { createPageTheme } from './page-theme.js';
import { createPageAbout } from './page-about.js';
import { showKeyNote } from './key-note.js';
import { createPageBoot, restOutOfSight, drawWhenBackInSight } from './page-boot.js';
import { installPageApi } from './page-api.js';

const FULL = 'https://yaroslavvb.github.io/orbiflow/';

// ------------------------------------------------------------------- the state, and what is handed to every part

// The page's state (page-state.js), made here and handed whole to the parts.
const page = createPageState();
// The page's parts, each kept here under its name as it is made: `parts.charts` is what src/page-charts.js hands out,
// and `parts.charts.setChart('band')` calls it. A part reads another at the time it needs it. What it reads as it is
// made itself has to stand by then, so the order below is not free: test/page-parts.test.js holds it.
const parts = {};
/** The page's elements, and what does not change while its window is open (page-dom.js). */
const dom = createPageDom();
wholeWindow(parts);
/** What the page can be asked about itself (page-ask.js). */
const ask = createPageAsk(page, {
  fluidHasPiece: () => !!(parts.fluid && parts.fluid.hasDomain()),
  // (the disc has a small pane of its own while the Surface is in front)
  paneSize: () => (page.layout.mainTab !== 'pattern' && parts.layout.frontPane()) || parts.disc.rect(),
});
const all = { page, ask, parts, dom };

const { $, still, rootEl, p2El, stage2, activeTouchPtrs } = dom;
installThirdRefresh(rootEl);
const print = page.print;
const { fluidy, strandy, woven, styleOf, marksDefault, marksOn, activeSphereChart, activeEuclidChart, renderChart, renderFlatChart, renderSphereChart, renderMarks } = ask;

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
  beforeNavigate: () => { parts.cuts?.flushSlide(false); parts.url.flush(); parts.meters?.getSkipLog()?.flush('pagehide'); },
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
// ("Time + Color", tc-store.js: an assignment is looked at under the prints that take one alone: print-kinds.js, takesTc)
tcSetLiveTest(() => takesTc(print.kind));
parts.disc = createPageDisc(all);

/** How long the last picture's steps took, in ms. */
const times = { collars: 0, scene: 0, paint: 0, cones: 0, build: 0, builds: 0, weave: 0, bands: 0, gl3: parts.stage.times };
parts.pane = createPaneBridge({
  canvas: p2El, stage2, perf, spanPanePush: spans.spanPanePush, finishGlSync: finishGl,
  getDisc: () => parts.disc, getTimes: () => times, getLastFrameBlurred: () => (parts.loop ? parts.loop.getLastFrameBlurred() : false),
  marksOn, ensureCommas: () => parts.figures.ensureCommas(), ensureGeoFresh: () => parts.cuts.ensureGeoFresh(),
  isAwaited: () => parts.fluid.isAwaited(),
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
  onWhy: showKeyNote,
  // (only one floating dialog/list stays up at a time)
  onViewsNoteChange: (open, all) => { if (open) closePopups('views'); parts.meters.getSkipLog()?.recordEvent('views-note', { to: open ? 'open' : 'close', ...(all && { kind: 'all' }) }); },
  page,
});
parts.aim = createFunnelAim({
  moveStep: (step, halved, batch, aiming) => parts.camera.moveStep(step, halved, batch, aiming),
  weaveOpts: WEAVE,
  page,
});
parts.words = createPageWords(all);
parts.body = createPageBody(all);
parts.print = createPagePrint(all);
parts.cuts = createPageCuts(all);
parts.layout = createPageLayout(all);
parts.guests = createPageGuests(all);
parts.surfaceViews = createPageSurfaceViews(all);
parts.pick = createPagePick(all);
parts.charts = createPageCharts(all);
parts.camera = createPageCamera(all);
parts.openHand = createPageOpenHand(all);
parts.play = createPagePlay(all);
parts.playWarm = createPlayWarm(all);
parts.places = createPagePlaces(all);

// ------------------------------------------------------------------- the picture of each frame

{
  const { ensureGeoFresh } = parts.cuts, { ensureCommas, layCorners, figureTheta } = parts.figures, { say } = parts.words, { both } = parts.layout;
  parts.scene = createSceneHelper({
    ensureGeoFresh, both, fluidy, strandy, woven, marksOn: renderMarks, figured, styleOf, figureTheta, activeEuclidChart: renderFlatChart, isFrieze, ensureCommas, layCorners, say,
    getDisc: () => parts.disc, getFluid: () => parts.fluid, getTimes: () => times, getLodGov: () => parts.loop.lodGov, getGovernor: () => parts.meters.governor,
    isPaneOn: () => parts.pane.on, isInLodStill: () => parts.loop.isInLodStill(), fluidHasStructuralOverlay: () => parts.loop.fluidHasStructuralOverlay(), getProtoStats: () => parts.loop.protoStats, printHasMirrors: () => !!parts.copies?.mirrorsUnder(),
    leavesOut: () => !!(parts.timeColor.tcOverlay?.omitFilter?.() ?? parts.loop?.torusPrint.omits)?.omit,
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
  const { ensureCommas, figureTheta } = parts.figures, { patternNeeded, shown2, shown3 } = parts.layout, { stepGlide } = parts.places, { stepPlay } = parts.play, { step: stepHand } = parts.openHand, { standInPane } = parts.camera;
  const { isDark } = parts.theme, { touch } = parts.url, { schedulePlayWarm, busy } = parts.playWarm, { viewOf, cutNo, isFeat, paintingTorus } = ask;
  const RGB = COLORS.map(parseHexRgb), finishChainGl = () => finishGl(chainGlOf(disc)), renderZoom = () => (paintingTorus() ? disc.zoom : page.view.patZoom);
  parts.loop = createPageLoop({
    stage2, motionPacer, stage, disc, fluid, paneBridge, pane, playCtrl, sceneCtrl, pageFidelity,
    RGB, still, spans, finishChainGl,
    // (a figure that opens may ask for another picture of the globe than the closed one's: torus-print.js, layOut)
    getSphereChart: () => parts.loop?.torusPrint.chart() || renderSphereChart(), getPatZoom: renderZoom,
    getDrawing: () => surfaceViews.drawing(), isDrawingComing: () => surfaceViews.coming(), isModel: () => (surfaceViews.front?.() ?? 'figure') !== 'figure',
    getActiveTouchPtrs: () => activeTouchPtrs,
    // (and at the end of Unfold the mirrors are drawn over the Pattern: torus-print.js, omits)
    getOmitGen: () => parts.timeColor.tcOverlay?.omitFilter?.() ?? parts.loop?.torusPrint.omits ?? null,
    drawLit: (t, motion, sharp) => parts.timeColor.tcOverlay.frame(t, motion, sharp) || !!parts.turnSign?.frame(t, motion),
    ensureGeoFresh, ensureLayoutFresh, ensureCommas, figureTheta, viewOf,
    activeChart: renderChart, activeEuclidChart: renderFlatChart, isFrieze, isRosette, isDark, shown2: patternNeeded, isPaneSeen: shown2, shown3,
    fluidy, strandy, woven, figured, styleOf, marksOn: renderMarks, cutNo, carvedSide,
    hint, movedInSight, flushSlide, standInPane, stepHand, stepGlide, stepPlay, paneBuild, panePush,
    touch, getTimes: () => times, isFeat, schedulePlayWarm,
    busy, onPaint: () => parts.guests.unfNow()?.wearAnew(), scrollReach: () => parts.copies?.clocksView.reach?.() ?? 0, scrollsWorn: (px) => parts.copies?.scrollsWorn(px) ?? null, inkPlaces: () => (parts.guests?.unfNow() || parts.guests?.zipNow() ? undefined : parts.copies?.inkPlaces()), unfolds: () => !!parts.guests?.unfNow(),
    landed: () => parts.print.syncTorus(false, false),              // (a cut's figure has come to rest: it may wear its print again)
    page,
  });
}

// ------------------------------------------------------------------- the cards, the menus and the keys

parts.cards = createPageCards(all);
page.layout.urlDebug = parseToplineParam('', location.hash);
{
  const { sizeFigures } = parts.figures, { evalKagomeStatus, wovenKind } = parts.scene, { paneBuild } = parts.pane, { say } = parts.words, { address, touch } = parts.url;
  parts.printMenu = createPrintMenuUI({
    $, fluidy, marksDefault, marksOn,
    getFluid: () => parts.fluid, getGovernor: () => parts.meters.governor, getFidelity: () => parts.meters.fidelity, getPageFidelity: () => parts.meters, getSkipLog: () => parts.meters.getSkipLog(),
    getPlayCtrl: () => parts.play, closeViewsNote, hostFoot: () => parts.chrome.hostFoot(),
    sizeFigures, evalKagomeStatus, wovenKind, paneBuild, say, address, touch, request,
    onSetPrint: (kind, exact) => parts.print.setPrint(kind, exact), onList: () => parts.copies.onList(),
    toggleTimeColor: () => parts.timeColor.tcDialog.toggle(),
    isTimeColorOpen: () => parts.timeColor.tcDialog.isOpen(),
    getTcKeyOff: (still, ruled) => tcKeyOff(page.view.m, parts.timeColor.tcCardBase(), { still, ruled }),
    currentLoopProblem: () => parts.timeColor.currentLoopProblem(),
    page,
  });
}
installPrintKey(all);
parts.timeColor = createPageTimeColor(all);
parts.turnSign = createTurnSign(all);
parts.copies = createPageCopies(all);
parts.load = createPageLoad(all);
parts.chrome = createPageChrome(all);
parts.catalog = createPageCatalog(all);
parts.about = createPageAbout(all);
parts.sigField = createPageSigField(all);
{
  const { figureAlone, resetFigure } = parts.layout, { centre, placeChosen, wayHome, lightPlace, keptPlace, wayChosen, centreOnWayId } = parts.places;
  parts.paths = installPathPop({ $, still, playCtrl: parts.play, fullAddress: parts.url.fullAddress, framed: dom.framed, FULL, overlay: parts.timeColor.tcOverlay, getBase: parts.timeColor.tcCardBase, onWayChosen: wayChosen, onWayRight: centreOnWayId, onOpen: () => closePopups('path') });
  parts.centre = installCentrePop({ $, page, figureAlone, resetFigure, centre, centreOn: placeChosen, wayHome, lightPlace, kept: () => keptPlace()?.id ?? null, closeOthers: () => closePopups('centre') });
}
parts.pen = installPenHover({ $, rootEl, stage2, p2El });
parts.boot = createPageBoot(all);
parts.input = installPageInputListeners(all);
parts.places.installRightClick();

// ------------------------------------------------------------------- the page opens

restOutOfSight(all);
parts.meters.initScreenWatch();
parts.layout.startLayout();
parts.boot.start(coiReady);
startTelemetry(all);
drawWhenBackInSight(all);

installPageApi({ ...all, times });
