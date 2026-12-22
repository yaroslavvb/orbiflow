import './frame-clock.js'; // first: full-rate requestAnimationFrame inside spacesheep's frame on WebKit, before any tap
// page.js — Orbiflow: interactive 2D orbifold flow, tilings, 3D surfaces, unfolding, and pairs of pants.
//
// The model (model.js) is the surface and its cuts; the figure (figure.js, gl3.js) shows how the pieces hang
// together and comes apart at a cut; the pattern (pattern.js, disc.js) is the surface's own chainmail, which no cut
// and no slider breaks. A feature is chosen by a tap in either picture; the last two chosen are what Cut carves off.

import { loop, request, later } from './loop.js';
import { perf } from './perf.js';
import { getFlags, onFlagsChange, defineFlag, flag } from './flags.js';
import { getKnobs, onKnobsChange } from './knobs.js';
import { makeModel, parseSignature, encode, decode, endTokens, sigOf, sigText, COLORS } from './model.js';
import { setSceneDefer } from './pattern.js';
import { subtilingName } from './subtiling.js';
import { takesTc } from './motifs.js';
import { PRINTS, figured, isWoven, jetsLike, enginePrint, entryOf, defaultPrintOf, noPrintOn } from './print-kinds.js';
import { createStage3 } from './gl3.js';
import { parseHexRgb } from './gl-math.js';
import { createDisc } from './disc.js';
import { createFluidLoop } from './fluid-loop.js';
import { CHARTS_OFFERED, CHARTS_MORE, chartOf, isRadialChart } from './chart.js';
import { sphereChartOf } from './sphere-chart.js';
import { euclidChartOf, isFrieze, isRosette } from './euclid-chart.js';
import { ORIGIN } from './hyp.js';
import { keyOf, cusped, funnelled } from './tree.js';
import { isIosThirdPartyWebKit, createIos120HzController } from './vendor/motion/ios-120hz.js';
import { createMotionPacer, parseMotionConfig } from './vendor/motion/motion-60hz.js';
import { parseSoftSizes, setSoftSizes } from './exposure.js';
import { describe, legendOf } from './describe.js';
import { createAbout } from './about.js';
import { CARDS, sigOfCard } from './cards.js';
import { tcSetLiveTest } from './tc-store.js';
import { parseToplineParam } from './page-meter.js';
import { tcKeyOff } from './tc-ui.js';
import { toyOf } from './toy.js';
import { createPlayController } from './play-controller.js';
import { createViewsUI, createFunnelAim } from './page-views.js';
import { createSceneHelper, WEAVE } from './page-scene.js';
import { createCardsUI } from './page-cards.js';
import { createPaneBridge } from './page-pane.js';
import { createPageFidelity } from './page-fidelity.js';
import { createPageLoop } from './page-loop.js';
import { createViewportChrome } from './page-chrome.js';
import { installSigFieldAndPad } from './page-sig-field.js';
import { createCatalogAndBook } from './page-catalog.js';
import { installPathPop, installCentrePop, installViewPop, holdOpens } from './page-pops.js';
import { createPrintMenuUI } from './page-print-menu.js';
import { installPenHover } from './page-pen.js';
import { installPageInputListeners } from './page-ui-input.js';
import { specialPointsOf } from './centre-pop.js';
import { RADIAL_RANGE, RADIAL_SNAP, radialParam, radialStartNow } from './radial-chart.js';
import { radialViewDraws } from './plan-views.js';
import { printedShape } from './printed-shapes.js';
import { createSurfaceViews } from './page-surface-views.js';
import { installPageApi } from './page-api.js';
import { shaderCompile } from './shader-compile.js';
import { createShaderProgressUI, firstBusy } from './shader-progress-ui.js';
import { createPageState } from './page-state.js';
import { createPageAsk, PAT_ZOOM_MAX } from './page-ask.js';
import { createPageCamera } from './page-camera.js';
import { createPageCharts } from './page-charts.js';
import { createPagePick } from './page-pick.js';
import { createPageLayout } from './page-layout.js';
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
import { createPageBoot } from './page-boot.js';

// The page's state (page-state.js), made here and handed whole to the parts.
const page = createPageState();

const $ = (id) => document.getElementById(id);
const INITIAL_SEARCH = typeof location !== 'undefined' ? (location.search || '') : '';
const INITIAL_HASH = typeof location !== 'undefined' ? (location.hash || '') : '';
const IS_IOS_WK_THIRD_PARTY = isIosThirdPartyWebKit();
if (IS_IOS_WK_THIRD_PARTY && typeof document !== 'undefined' && document.documentElement) {
  document.documentElement.classList.add('ios-wk-120');
}
// The picture on the whole window, the controls over its top right corner, on every window that is wider than it is
// tall (page.css, `html.bleed`, which the template has from the start, so that no other layout shows first). His
// notes of Fri 11 Dec 2026, 16:38: "I want to redesign the layout on, horizontal surfaces like iPad to use the whole
// space ... the OrbiFlow, control can be on the top right, maybe with the opacity similar to the opacity of the
// current catalog card", and 18:24: "this huge empty space underneath the Orbiflow controls on the right, they should
// really be used". opt=layout.bleed:0 in the address gives the layouts of before.
defineFlag('layout.bleed', true, { desc: 'On a wide window the picture takes all of it and the controls stand over its top right corner' });
if (typeof document !== 'undefined' && document.documentElement) {
  const syncBleed = () => {
    document.documentElement.classList.toggle('bleed', !!flag('layout.bleed'));
    if (typeof disc !== 'undefined' && disc && typeof stage !== 'undefined' && stage && typeof fluid !== 'undefined' && fluid) {
      invalidateLayouts();
      redrawAll();
    }
  };
  syncBleed();
  onFlagsChange(syncBleed);
}
try {
  const icon = document.createElement('link');
  icon.rel = 'icon';
  icon.href = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><circle cx="50" cy="27" r="24" fill="#80c9bf"/><circle cx="50" cy="75" r="22" fill="#80c9bf"/><rect x="34" y="47" width="32" height="7" rx="3" fill="#22222a"/></svg>');
  document.head.append(icon);
} catch { /* a page without a head to add to still works */ }

const FULL = 'https://yaroslavvb.github.io/orbiflow/';
/** An end as the engine names it, from anything that carries one (a tap's hit, a piece's end). */
const endOf = (e) => (e.f !== undefined ? { f: e.f } : e.k !== undefined ? { k: e.k } : e.s !== undefined ? { c: e.c, s: e.s } : { c: e.c });
const RGB = COLORS.map(parseHexRgb);
const rootEl = document.documentElement;
const { FRAMED_ELSEWHERE, isDark, setTheme, theme } = createPageTheme({
  page, rootEl, getFluid: () => fluid, getStage: () => stage, getPageFidelity: () => pageFidelity,
  getZipView: (...a) => getZipView(...a), getUnfView: (...a) => getUnfView(...a), getDrawView: () => drawView,
  getDrawUi: () => drawUi,
});
const still = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

let fluid = null;

// (the hyperbolic picture's own motion since the Clocks last looked: clocks-view.js tells by it which copy of one
// frame is which copy of a later one, whatever tile the picture has been stood on in between. `serial` counts the
// times the picture was stood anew, with no motion to say where it went.)
const clocksCam = { M: [1, 0, 0, 0, 1, 0, 0, 0, 1], serial: 0 };
const clocksCamAnew = () => { clocksCam.M = [1, 0, 0, 0, 1, 0, 0, 0, 1]; clocksCam.serial++; };
let playRide = null;
const patternNeeded = () => shown2() || paintingTorus() || print.torusMode === 'tiled';
const renderChart = () => paintingTorus() ? (page.view.m.kind === 'H' ? 'disc' : 'plane') : activeChart();
const renderFlatChart = () => paintingTorus() ? 'plane' : activeEuclidChart();
const renderMarks = () => !paintingTorus() && marksOn();
const renderZoom = () => paintingTorus() ? disc.zoom : page.view.patZoom;

const print = page.print;
/** What the page can be asked about itself (page-ask.js). */
const ask = createPageAsk(page, { fluidHasPiece: () => !!(fluid && fluid.hasDomain()) });
const {
  styleOf, strandy, fluidy, woven, paintingTorus, marksDefault, marksOn,
  activeSphereChart, activeEuclidChart, activeChart, onBand, patZoomMin, patZoomMax, clampPatZoom, lockedRosette,
  viewOf, cutNo, isFeat, label,
} = ask;
const { ensureCommas, layCorners, sizeFigures, figureTheta } = createPageFigures({ page, ask });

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
  if (pageLoop) pageLoop.invalidateBareFluidRimKey();
  if (fluid && fluidy()) { fluid.setOverlayDirty(true); page.pane.dirty2 = true; }
});
onKnobsChange(() => { page.pane.knobsSnap = getKnobs(); });
setSceneDefer((fn) => later('scene.ahead', fn, 1.4));

const stage2 = $('p2').parentElement, p2El = $('p2');
const motionPacer = createMotionPacer(parseMotionConfig(INITIAL_SEARCH, INITIAL_HASH));
// (the two sizes of the exposure's soft end, when the address moves them for a look: exposure.js, `msoft`)
setSoftSizes(parseSoftSizes(INITIAL_SEARCH, INITIAL_HASH));
loop.setPacer(motionPacer);
motionPacer.probeDisplayHz(14);

const framed = (() => { try { return window.parent !== window; } catch { return true; } })();
const { noteFresh, fullAddress, address, touch, openLook } = createPageUrl({
  page, ask, getFluid: () => fluid, framed, getStage: () => stage, getDisc: () => disc, getPageFidelity: () => pageFidelity,
  getSurfaceViews: () => surfaceViews, getAbout: () => about, ensureLayoutFresh: (...a) => ensureLayoutFresh(...a),
  defaultTabOf: (...a) => defaultTabOf(...a), getGuestKinds: () => guestKinds, zipNow: (...a) => zipNow(...a),
  unfNow: (...a) => unfNow(...a), getPlayCtrl: () => playCtrl, keptPlace: (...a) => keptPlace(...a), load: (...a) => load(...a),
  getViscosity: (...a) => getViscosity(...a), getClocksView: () => clocksView, getDrawView: () => drawView,
});
const coiCtrl = createIos120HzController({
  inCrossOriginFrame: framed, swUrl: './orbiflow-coi-sw.js',
  restoreKey: 'orbiflow_coi_restore_v1', metaKey: 'orbiflow_coi_meta_v1', autoRelockKey: 'orbiflow_ios_auto_relock_v1',
  scopeHint: 'orbiflow',
  beforeNavigate: () => { if (typeof flushSlide === 'function') flushSlide(false); if (typeof address === 'function') address(); if (typeof pageFidelity !== 'undefined') pageFidelity.getSkipLog()?.flush('pagehide'); },
  canAutoRelockNow: () => ({ tab: 'play', editingCustomInput: document.activeElement === $('custom-in') }),
  allowAutoRelock: () => !!(motionPacer && motionPacer.getConfig && motionPacer.getConfig().rate === 'native'),
});
const coiBootPromise = coiCtrl.init();

const activeTouchPtrs = new Set(), activeAllPtrs = new Set();

// (one bar for what takes long: the shaders' making, and the solve of a time reversal in the Jets, added below)
const longWork = firstBusy(shaderCompile);
createShaderProgressUI($('shader-progress'), longWork);

const stage = createStage3($('c3'), $('labels3'), {
  asyncCompile: true,
  onShadersReady: () => { page.pane.dirty3 = true; request(); },
  sideKeysShift: () => bookWalks(),
  onTap: (end) => { if (!page.layout.decomposing) return; choose(end ? promote(endOf(end)) : null); },
  onChange: () => {
    const veiledNow = !!(page.figure.guestOpaque3 || (stage.veiled && stage.veiled().on));
    if (pageLoop && !veiledNow) pageLoop.fstate.drewSurface3 = true;
    if (page.figure.guestEye) page.figure.guestEye();
    if (page.choice.sel.length === 2 && page.figure.eyeAt) { const e = stage.eye(); if (e[0] * page.figure.eyeAt[0] + e[1] * page.figure.eyeAt[1] + e[2] * page.figure.eyeAt[2] < 0.9945) { page.pane.dirty3 = true; request(); } }
    const v = stage.view, k = v ? v.az + '|' + v.el + '|' + v.zoom + '|' + v.roll : '';
    if (k !== page.figure.eyeSeen) { const first = page.figure.eyeSeen === null; page.figure.eyeSeen = k; if (!first) { touch(); const sl = pageFidelity.getSkipLog(); if (sl) sl.recordAction('surface-turn'); } }
  },
  onFrame: (at, pace) => pageFidelity.recordFrame('surface', at, pace),
  onIdle: () => pageFidelity.endStreak('surface'),
  onStill: (at) => pageFidelity.syncMon.idle(at),
  pacer: motionPacer,
  loop,
  perf,
  isWheelZoomKey: () => page.hand.zKeyHeld,
});

fluid = createFluidLoop({
  asyncCompile: true,
  getTorusCell: () => pageLoop?.torusPrint?.fluidCell,
  canvas: $('c2'),
  stage2,
  fluidBarEl: $('draw-btn'),
  fluidBtns: [$('draw-btn')].filter(Boolean),
  onJetsLook: () => { printMenuUI.syncJetStyle(); if (page.view.m) address(); pageFidelity.markViewSwitch(); const sl = pageFidelity.getSkipLog(); if (sl) { sl.onViewChange('jets-look'); sl.recordAction('jets-look'); } },
  getModel: () => page.view.m,
  getPrintKind: () => enginePrint(print.kind),
  onJetStyle: () => printMenuUI.syncJetStyle(),
  onJetWells: () => { printMenuUI.syncJetWellsUI(); printMenuUI.syncTimeColorKey(); },
  onLoopStatus: () => printMenuUI.syncTimeColorKey(),
  // (the solve of a time reversal runs the fluid at several steps a frame for a few seconds: a frame of it that comes
  // late is the solve's own, and no reason to draw the picture coarser from then on; and a picture that runs on that
  // fast, under a bar that says so, is no pop of the picture's for the meter to count)
  onTurnSolve: () => { governor.suppressMotionAdaptation(1500); pageFidelity.fidelity.suppress(1500); },
  getProgramme: () => (print.kind === 'waves' ? 'waves' : 'jets'),
  isPrintPaused: () => playCtrl.isPrintPaused(),
  getChartKind: renderChart,
  getUhpAngle: () => page.view.uhpAngle,
  getRiemannView: () => page.view.riemannView,
  getCellScale: () => disc.cellScale,
  getMotionShutter: () => motionPacer.getConfig().shutter,
  isDark,
  getTier: () => (governor ? governor.tier : 0),
  isShown2: patternNeeded,
  isDecomposing: () => page.layout.decomposing,
  getDisc: () => disc,
  getClocksView: () => clocksView,
  hitAt: (p, unit) => hitAt(p, unit),
  choose: (item) => choose(item),
  promote: (item) => promote(item),
  onSetPrint: (kind) => setPrint(kind),
  onPaneOff: () => paneOff(),
  onUiSync: () => playCtrl?.syncAnimPause?.(),
  request,
  perf,
});
longWork.add(fluid.turnSolveProgress);
page.pane.knobsSnap = getKnobs();
// ("Time + Color", tc-store.js: an assignment is looked at under the prints that take one alone: motifs.js, takesTc)
tcSetLiveTest(() => takesTc(print.kind));

let disc = null;
disc = createDisc($('c2'), {
  asyncCompile: true,
  onShadersReady: () => { page.pane.dirty2 = true; request(); },
  onTap: (p, unit) => { if (!page.layout.decomposing) { if (!page.hand.goCaught) playAt(p, unit); return; } const hit = hitAt(p, unit); choose(hit ? promote(hit) : null); },
  onPan: (from, to, batch = false, anew = false, source = 'drag') => {
    const sl = pageFidelity.getSkipLog(); if (sl) sl.recordAction(source);
    page.hand.glide = null; handOnPlay(); unslide();
    if (!page.hand.inTick) pageLoop.beforePan();
    const meter = pageFidelity.getPanDrift(), sample = meter?.begin(page.view.m, disc, source);
    const moved = movePattern(from, to, batch, anew, sample);
    if (sample) meter.finish(sample, page.view.m, disc, from, to, moved !== false);
  },
  onTurn: (p, a) => {
    const sl = pageFidelity.getSkipLog(); if (sl) sl.recordAction('turn');
    page.hand.glide = null; handOnPlay(); unslide();
    if (!page.hand.inTick) pageLoop.beforePan();
    turnPattern(p, a);
  },
  onPanEnd: () => {
    settleAll();
    if (!page.hand.inTick) panePush(false);
    page.hand.probedSlideId = null;
    fluid.setOverlayDirty(true);
    page.pane.dirty2 = true;
    request();
    later('pan.address', () => {
      const now = performance.now();
      if (disc.hasHand() || disc.moving() || now - page.hand.lastPanAddrAt < 350) { touch(); return; }
      page.hand.lastPanAddrAt = now;
      address();
    });
  },
  onMotion: () => request(),
  onReset: () => wayHome(),
  onZoom: (factor, x, y, fromTwin = false, source, dLogZ = NaN) => {
    page.hand.glide = null; unslide();
    const res = zoomPattern(factor, x, y, dLogZ);
    const sl = pageFidelity.getSkipLog();
    if (sl) {
      if (typeof sl.recordZoom === 'function') {
        const box = disc.rect();
        sl.recordZoom(page.view.patZoom, box.width > 0 && Number.isFinite(x) ? x / box.width : null,
          box.height > 0 && Number.isFinite(y) ? y / box.height : null, fromTwin, source);
      }
      else sl.recordAction('zoom');
    }
    return res;
  },
  isWheelZoomKey: () => page.hand.zKeyHeld,
  // (a drag paints the Fluid and the Jets, and draws where Draw is the print: draw-ui.js)
  isPainting: () => painting(),
  onPaintStart: (at, pointerId, localXY, t, ev) => {
    const sl = pageFidelity.getSkipLog();
    if (print.kind === 'draw') { if (sl) sl.recordAction('draw'); drawUi.onPaintStart(at, pointerId, localXY, t, ev); return; }
    if (sl) sl.recordAction('paint');
    fluid.onPaintStart(at, pointerId, localXY, t);
  },
  onPaintMove: (fromPt, toPt, pointerId, localXY, t, ev) => (print.kind === 'draw' ? drawUi.onPaintMove(fromPt, toPt, pointerId, localXY, t, ev) : fluid.onPaintMove(fromPt, toPt, pointerId, localXY, t)),
  onPaintEnd: (pointerId, wasTap, pt, unit, screenXY, ev) => (print.kind === 'draw' ? drawUi.onPaintEnd(pointerId, wasTap, pt, unit, screenXY, ev) : fluid.onPaintEnd(pointerId, wasTap, pt, unit, screenXY)),
});

const getChainGl = () => {
  const cgl = disc && disc.getChainGL ? disc.getChainGL() : null;
  return cgl && typeof cgl.peekGL === 'function' ? cgl.peekGL() : null;
};
const _syncPx = new Uint8Array(4);
const finishGlSync = (gl) => {
  if (!gl || (gl.isContextLost && gl.isContextLost())) return;
  try {
    if (typeof gl.finish === 'function') gl.finish();
    if (typeof gl.readPixels === 'function') {
      const prevFb = typeof gl.getParameter === 'function' ? gl.getParameter(gl.FRAMEBUFFER_BINDING) : null;
      if (prevFb) gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, _syncPx);
      if (prevFb) gl.bindFramebuffer(gl.FRAMEBUFFER, prevFb);
    }
  } catch { /* context lost */ }
};
const finishChainGl = () => finishGlSync(getChainGl());
const times = { collars: 0, scene: 0, paint: 0, cones: 0, build: 0, builds: 0, weave: 0, bands: 0, gl3: stage.times };

const paneBridge = createPaneBridge({
  canvas: p2El,
  stage2,
  perf,
  spanPanePush: spans.spanPanePush,
  finishGlSync,
  getDisc: () => disc,
  getTimes: () => times,
  getLastFrameBlurred: () => (pageLoop ? pageLoop.getLastFrameBlurred() : false),
  marksOn: () => marksOn(),
  ensureCommas: () => ensureCommas(),
  requestPaneBuild: (moving, freshFlag) => paneBuild(moving, freshFlag),
  page,
});
const pane = paneBridge.pane;
const { paneGap, panePush, settleAll } = paneBridge;
function paneOff() { paneBridge.paneOff(); }
function paneBuild(moving = false, freshFlag = false) {
  ensureGeoFresh();
  if (!pane || !paneBridge.want || !page.view.m || page.view.m.kind !== 'H' || page.view.m.st.elementary || page.view.chartKind !== 'disc' || print.kind !== 'commas' || cusped(page.view.m.st) || funnelled(page.view.m.st)) { paneOff(); return null; }
  return paneBridge.paneBuild(moving, freshFlag);
}

const fluidInitStats = fluid ? fluid.stats() : null;
let pageLoop = null;
const pageFidelity = createPageFidelity({
  rootEl,
  fpsBtn: $('fps-meter'),
  fpsHideBtn: $('fps-hide'),
  fpsCanvas: $('fps-c'),
  c2El: $('c2'),
  c3El: $('c3'),
  p2El,
  zipcEl: $('zipc'),
  unfcEl: $('unfc'),
  isDark,
  // At the delayed mesh read, verify the highlighted ends still agree
  // with the renderer. The address at report time can name a later tap.
  getCutSelection: selected => {
    if (!page.choice.sel.length || selected?.size !== page.choice.sel.length || !page.choice.sel.every(e => selected.has(keyOf(e)))) return null;
    const token = page.choice.sel.map(endTokens(page.view.m).of).join('');
    return token.length === page.choice.sel.length ? token : null;
  },
  getDisc: () => disc,
  getFluid: () => fluid,
  isDrawPainting: () => print.kind === 'draw' && drawUi.isPainting(),
  getChainGl: () => getChainGl(),
  getClocksView: () => clocksView,
  getMotionPacer: () => motionPacer,
  getStage: () => stage,
  getPaneBridge: () => paneBridge,
  getPane: () => pane,
  getPlayCtrl: () => playCtrl,
  getFluidInitStats: () => fluidInitStats,
  getFstate: () => pageLoop.fstate,
  getLodGov: () => pageLoop.lodGov,
  getSlideSettleFrames: () => pageLoop.getSlideSettleFrames(),
  decSlideSettleFrames: () => pageLoop.decSlideSettleFrames(),
  getFrameDrawCount: () => pageLoop.getFrameDrawCount(),
  getLastFrameBlurred: () => pageLoop.getLastFrameBlurred(),
  // Only the visible stage belongs in the fidelity and blank-frame probes.
  isShown2: () => shown2() || print.torusMode === 'tiled',
  isShown3: () => shown3() && print.torusMode !== 'tiled',
  getUnfView: () => getUnfView(),
  getZipView: () => getZipView(),
  fluidy,
  activeChart: () => activeChart(),
  isRosette,
  getTimes: () => times,
  fitMain: () => { if (typeof fitMain === 'function') fitMain(); },
  request,
  markDirty3: () => { page.pane.dirty3 = true; },
  onTierInvalidate: () => {
    if (fluid && fluidy()) fluid.markDirty();
    page.pane.dirty2 = true;
    request();
  },
  page,
});
const { governor, fidelity, syncMon, screenLink, markViewSwitch, endStreak, sizeLatencyCanvas, paintAfterProbe } = pageFidelity;
const syncTargetHzFromPacer = () => {
  const cfg = motionPacer && motionPacer.getConfig ? motionPacer.getConfig() : null;
  if (syncMon && typeof syncMon.setTargetHz === 'function') {
    syncMon.setTargetHz(cfg && cfg.rate === 'native' ? 0 : 60);
  }
};
syncTargetHzFromPacer();
if (motionPacer && typeof motionPacer.setConfig === 'function') {
  const origSetMotionConfig = motionPacer.setConfig.bind(motionPacer);
  motionPacer.setConfig = (next = {}) => {
    origSetMotionConfig(next);
    syncTargetHzFromPacer();
  };
}
paintAfterProbe();

const initHref = typeof location !== 'undefined' ? location.href : '';
page.view.chartKind = chartOf(initHref); page.view.sphereChart = sphereChartOf(initHref);
page.view.wallpaperChart = euclidChartOf(initHref, 'wallpaper'); page.view.friezeChart = euclidChartOf(initHref, 'frieze'); page.view.rosetteChart = euclidChartOf(initHref, 'rosette');

const barEl = $('ctrl-bar');
let viewUI = null, centreUI = null, surfaceViews = null, printMenuUI = null, pathUI = null;
/** Dismiss every floating popup/menu/card except `keep` ('' closes all). */
function closePopups(keep = '') {
  if (keep !== 'path' && pathUI) pathUI.pathPop.close(false);
  if (keep !== 'view' && viewUI) viewUI.viewPop.close(false);
  if (keep !== 'centre' && centreUI) centreUI.centrePop.close(false);
  if (keep !== 'tc' && tcDialog) tcDialog.close(false);
  if (keep !== 'print' && printMenuUI) printMenuUI.closePrintMenu(false);
  if (keep !== 'views' && viewsUI) viewsUI.closeViewsNote(false);
  if (keep !== 'sv' && surfaceViews) surfaceViews.close(false);
}
const viewsUI = createViewsUI({
  stage2, barEl, chartBtn: $('chart-btn'),
  viewsKey: $('views-key'), viewsNote: $('views-note'), viewsHeadEl: $('views-head'), viewsRowsEl: $('views-rows'), viewsNowName: $('views-now-name'),
  still, getSphereChart: () => activeSphereChart(), activeEuclidChart,
  getWorkEl: () => $('work'), getC2El: () => $('c2'), getTabPatternEl: () => $('tab-pattern'),
  isUnfoldOpen: () => !!unfNow(),
  setChart: (kind) => setChart(kind), closePrintMenu: (r) => closePrintMenu(r), hostFoot: () => chromeUI.hostFoot(),
  whyNot: (id) => (page.view.m && page.view.m.kind === 'H' && isRadialChart(id) && !radialViewDraws(print.kind) ? RADIAL_WHY : ''),
  onWhy: (el, text) => { if (el) el.title = text; },
  // (only one floating dialog/list stays up at a time)
  onViewsNoteChange: (open) => { if (open) closePopups('views'); const sl = pageFidelity.getSkipLog(); if (sl) sl.recordEvent('views-note', { to: open ? 'open' : 'close' }); },
  page,
});
const { syncChartUI } = viewsUI;
/** The view's card (view-pop.js, installViewPop below): what puts the views' list away puts the card away with it. */
const closeViewsNote = (restoreFocus = false) => { viewsUI.closeViewsNote(restoreFocus); if (viewUI) viewUI.viewPop.close(false); };

// The marks of the group, shown or hidden. They had a key in the bar from Fri 4 Dec 2026; since his note of Tue 8 Dec
// 2026, 14:36, a letter does it: "get rid of the generator icon and instead ... I can press G to ... turn it on and G
// to turn it off again, but I don't need a button for it" (page-ui-input.js has the key). An address still says
// marks=0 or marks=1 where they are not as the print has them, and fn.setMarks is the checks' way.
function setMarks(on, quiet = false) {
  on = !!on;
  if (page.view.m && page.view.m.kind === 'B') return;                                  // (a bad orbifold's picture is a diagram: it has no marks)
  if (on === marksOn()) { page.choice.marksHis = on; return; }
  page.choice.marksHis = on;
  endStreak();
  if (!fluidy()) paneBuild(false, false);
  fluid.markDirty();
  page.pane.scStale = true; page.pane.dirty2 = true; request();
  if (!quiet) { const sl = pageFidelity.getSkipLog(); if (sl) sl.recordEvent('marks', { to: on ? 'on' : 'off' }); address(); }
}

const funnelAim = createFunnelAim({
  moveStep: (step, halved, batch, aiming) => moveStep(step, halved, batch, aiming),
  weaveOpts: WEAVE,
  page,
});
const { aim, aims, aimTilt, aimLook, aimNow, aimKept, aimedDisc, railAlong, railUhp, uhpAngleFor } = funnelAim;

const workEl = $('work'), slotMain = $('slot-main'), slotSmall = $('slot-small'), stage3El = $('c3').parentElement;
page.layout.decomposing = !workEl;
const cutBtnEl = $('cut'), decBtn = $('dec'), infoBtn = $('info-btn');
const els = { workEl, slotMain, slotSmall, stage3El, barEl, decBtn, cutBtnEl };
let about = null;
let sigFieldCtrl = null;
const { cutName, say, forgetSaid, sayAnew } = createPageWords({
  page, ask, els, $, IS_IOS_WK_THIRD_PARTY, fluid, syncDecOff: (...a) => syncDecOff(...a), getSceneCtrl: () => sceneCtrl,
});
const { syncTorus, setPrint } = createPagePrint({
  page, ask, els, stage2, disc, getPageLoop: () => pageLoop, pageFidelity, fidelity, markViewSwitch,
  getSurfaceViews: () => surfaceViews, getPrintMenuUI: () => printMenuUI, ensureGeoFresh: (...a) => ensureGeoFresh(...a),
  invalidateLayouts: (...a) => invalidateLayouts(...a), redrawAll: (...a) => redrawAll(...a), setChart: (...a) => setChart(...a),
  syncRingCopies: (...a) => syncRingCopies(...a), getPlayCtrl: () => playCtrl, address,
  closePrintMenu: (...a) => closePrintMenu(...a), syncPrintUI: (...a) => syncPrintUI(...a), getTcDialog: () => tcDialog,
  clocksSync: (...a) => clocksSync(...a),
});
const {
  ensureGeoFresh, ensureLayoutFresh, unslide, carvedSide, promote, movedInSight, hint, finishMoves, refreshPreview, choose, slide,
  flushSlide, cutNow, joinNow,
} = createPageCuts({
  page, ask, funnelAim, fluid, stage, disc, paneBridge, paneBuild, getPageLoop: () => pageLoop, pageFidelity, sayAnew, say,
  setDecompose: (...a) => setDecompose(...a), shown2: (...a) => shown2(...a), shown3: (...a) => shown3(...a),
  redrawAll: (...a) => redrawAll(...a), holdBand: (...a) => holdBand(...a), bandNow: (...a) => bandNow(...a), getWv: () => wv,
  ensureScene, syncCards: (...a) => syncCards(...a), buildCards: (...a) => buildCards(...a), address, touch,
  tcBase: () => tcBase(), scrollBase: () => scrollBase(), setPrint,
});
const infoUp = () => !!(about && about.isOpen());
const {
  wideMq, shortSideMq, syncDecOff, both, shown2, shown3, defaultTabOf, bookOver, surfaceForBad, invalidateLayouts, redrawAll,
  onMq, standReset, setMain, figureAlone, resetFigure, rowKeys, setDecompose, phoneMq, toyDue, cardsAreTabs, syncOpen, setToy,
  fitMain,
} = createPageLayout({
  page, els, $, rootEl, still, fluid, ensureGeoFresh, stage2, stage, disc, paneBridge, paneBuild, pageFidelity,
  endStreak, fidelity, governor, getTcDialog: () => tcDialog, getCentreUI: () => centreUI, viewsUI, closeViewsNote,
  getAbout: () => about, zipNow: () => zipNow(), closeGuests: () => closeGuests(), drawSync: () => { if (drawUi) drawUi.sync(); },
  getPlayCtrl: () => playCtrl, stopPlay: (...a) => stopPlay(...a), say, syncCards: (...a) => syncCards(...a), flushSlide, address,
  syncTorus, closePrintMenu: (...a) => closePrintMenu(...a), setPrint, getChromeUI: () => chromeUI,
});

const {
  getUnfView, getZipView, unfNow, zipNow, hushed, closeGuests, unfOpenBtn, guestKinds, zipUp, unfoldKey, unfoldWhy, unfoldUp,
} = createPageGuests({
  page, ask, els, $, isDark, stage, getPageLoop: () => pageLoop, pageFidelity, syncMon, endStreak,
  getSurfaceViews: () => surfaceViews, closePopups, syncChartUI, closeViewsNote, setDecompose, setMain, finishMoves, address,
  syncTorus, setPrint,
});
// (other drawings of the same surface: the key at the upper left of the Surface and its board, page-surface-views.js.
// The figure is what the scissors, Unfold and Zip it up work on: while any of them is up, it is in front)
const keepPrintOnDec = () => page.layout.decomposing && !!printedShape(page.view.m) && !print.unpainted;
surfaceViews = createSurfaceViews({
  key: $('sv-key'), board: $('sv-board'), stage, getModel: () => page.view.m, isDark,
  figureOnly: () => (page.layout.decomposing && !keepPrintOnDec()) || !!page.figure.guestFrame || !!page.figure.guestFigure || !!zipNow() || !!(unfNow() && !unfNow().onTorus()),
  redraw: () => { syncTorus(); markViewSwitch(); page.pane.dirty3 = true; request(); },
  changed: () => { if (page.view.m && !page.figure.addrQuiet) address(); },
  swapped: () => {
    // The scissors and the guest views can also change the drawing.
    pageFidelity.getSkipLog()?.onViewChange('surface-view');
    fidelity.resetMetrics();
    fidelity.suppress(450);
  },
  record: (op, detail) => { const sl = pageFidelity.getSkipLog(); if (sl) sl.recordEvent(op, detail); },
  closeOthers: () => closePopups('sv'),
});

let bookWalks = () => false;
function aboutNow() {
  if (!page.view.m) return null;
  const sig = sigOf(page.view.m);
  let parting = '';
  if (page.layout.decomposing) { try { parting = describe(sig).parting; } catch { parting = ''; } }
  return {
    sig, text: sigText(page.view.m), want: page.choice.card, cutting: page.layout.decomposing, parting, legend: page.layout.decomposing ? legendOf(page.view.feats) : [],
    tries: page.view.m.kind === 'B' && page.view.m.st.spec && page.view.m.st.spec.tries ? page.view.m.st.spec.tries : null,
  };
}
function setInfo(on, quiet = false, token = null) {
  if (!about) return;
  on = !!on;
  if (on !== about.isOpen()) { if (on) about.open(token, quiet); else about.close(quiet); }
  if (infoBtn) infoBtn.setAttribute('aria-expanded', String(about.isOpen()));
}
const { hitAt, orderAt, playable } = createPagePick({ page, ask, still, ensureScene });
const {
  openAxis, setActiveEuclidChart, syncRingCopies, activeEuclidGeom, syncLockY, bandNow, bandState, holdBand, setChartParam,
  RADIAL_WHY, setChart, stepView,
} = createPageCharts({
  page, ask, funnelAim, fluid, clocksCam, unslide, disc, settleAll, paneBuild, getPageLoop: () => pageLoop, pageFidelity,
  fidelity, endStreak, governor, markViewSwitch, syncChartUI, getUnfView: () => getUnfView(), moveStep: (...a) => moveStep(...a),
  applyDeepShift: (...a) => applyDeepShift(...a), setZoom: (...a) => setZoom(...a), getPlayCtrl: () => playCtrl,
  syncGo: (...a) => syncGo(...a), stopPlay: (...a) => stopPlay(...a), say, address, tcFluidDomain: () => tcFluidDomain(), tcBase: () => tcBase(),
  clocksPlan: (model, base) => clocksPlan(model, base),
});
const { fenceFlat, movePattern, turnPattern, moveStep, applyDeepShift, zoomPattern, setZoom } = createPageCamera({
  page, ask, funnelAim, fluid, clocksCam, playRide: (S) => { if (playRide) playRide(S); }, disc, paneBridge, pane, panePush,
  settleAll, getPageLoop: () => pageLoop, governor, activeEuclidGeom, bandNow, getPlayCtrl: () => playCtrl, refreshPreview,
  address, touch,
});

const playCtrl = createPlayController({
  getCatalogLine: () => page.view.zoomAxis?.line,
  deferPlay: (fn) => later('play.steps', fn, 0.35),
  deferStop: true,
  deferAddress: () => later('play.stop.address', () => address()),
  getChartKind: () => page.view.chartKind, getSphereChart: () => activeSphereChart(), activeEuclidChart, getUhpAngle: () => page.view.uhpAngle,
  getWeave: () => wv, getWeaveOpts: () => WEAVE, isFluidy: fluidy, isRosette, isFrieze, isShown2: shown2, isCovered: bookOver,
  isStill: () => still, getDisc: () => disc,
  getPaneState: () => ({ paneOn: paneBridge.on, paneB: paneBridge.B, setPaneB: (v) => { paneBridge.B = v; } }),
  resetGone: () => { page.view.gone = [1, 0, 0, 0, 1, 0, 0, 0, 1]; clocksCamAnew(); }, resetHome: () => { page.view.home = ORIGIN.slice(); },
  getSkipLog: () => pageFidelity.getSkipLog(), getGoBtn: () => $('go2'), getAnimPauseBtn: () => $('anim-pause'),
  isAnimatedPrint: () => !!page.view.m && page.view.m.kind !== 'B' && (print.kind === 'clocks' || print.kind === 'draw' || (fluidy() && fluid.hasDomain() && fluid.isActive())),
  onPrintPause: (on, time) => {
    clocksView.pause(on, time);
    drawView.pause(on, time);
    if (!on) {
      if (fluid && (fluidy() || fluid.isOverlayActive?.())) fluid.setNeedsRender(true);
      request('print-resume');
    }
  },
  orderAt, playable, moveStep, movePattern, turnPattern, fenceFlat, settleAll, panePush, refreshPreview,
  fluidMarkDirty: () => fluid.markDirty(), markDirty2: () => { page.pane.dirty2 = true; }, request, address,
  clearGlide: () => { page.hand.glide = null; }, unslide, finishMoves: () => finishMoves(), looseWeave: () => sceneCtrl.looseWeave(),
  onPlayDirFlip: (d) => {
    if (!d) return;
    fidelity.recordAnomaly('play-dir-flip', { prevDirDeg: d.prevDirDeg, nextDirDeg: d.nextDirDeg, deltaDeg: d.deltaDeg, severity: 'medium', source: print ? print.kind : '' });
  },
  page,
});
const { playAt, goLine, goOn, handOnPlay, stopPlay, stepPlay, syncGo } = playCtrl;
playRide = (S) => playCtrl.ride(S);
let playWarmTimer = 0;
function schedulePlayWarm(delayMs = 420) {
  if (playWarmTimer) { clearTimeout(playWarmTimer); playWarmTimer = 0; }
  if (!page.view.m || page.view.m.kind === 'B' || playCtrl.hasWarmLine()) return;
  playWarmTimer = setTimeout(() => {
    playWarmTimer = 0;
    if (!page.view.m || page.view.m.kind === 'B' || playCtrl.hasWarmLine()) return;
    if (disc.moving() || disc.holding() || page.hand.glide || playCtrl.getPlay() || page.hand.pendingSlide || activeAllPtrs.size > 0) { schedulePlayWarm(350); return; }
    later('play.prewarm', () => {
      if (!page.view.m || page.view.m.kind === 'B' || playCtrl.hasWarmLine()) return;
      if (disc.moving() || disc.holding() || page.hand.glide || playCtrl.getPlay() || page.hand.pendingSlide || activeAllPtrs.size > 0) { schedulePlayWarm(350); return; }
      playCtrl.prewarmPlay();
    }, 1.5);
  }, delayMs);
}
const {
  centre, showCut, stepGlide, centreOnGen, centreOnWayId, wayHome, keptPlace, placeChosen, wayChosen, lightPlace,
} = createPagePlaces({
  page, ask, funnelAim, still, fluid, clocksCamAnew, disc, pane, settleAll, panePush, paneBuild, getPageLoop: () => pageLoop,
  pageFidelity, fidelity, governor, say, cutName, unslide, refreshPreview, finishMoves, openAxis, syncRingCopies, syncLockY,
  moveStep, fenceFlat, playCtrl, stopPlay, ensureScene, address, touch, tcCardBase: () => tcCardBase(),
  getTcOverlay: () => tcOverlay,
});

const sceneCtrl = createSceneHelper({
  ensureGeoFresh,
  getDisc: () => disc,
  getFluid: () => fluid, getTimes: () => times,
  getLodGov: () => pageLoop.lodGov, getGovernor: () => governor,
  isPaneOn: () => paneBridge.on, isInLodStill: () => pageLoop.isInLodStill(),
  both, fluidy, strandy, woven, marksOn: renderMarks, figured, styleOf, figureTheta,
  activeEuclidChart: renderFlatChart, isFrieze,
  fluidHasStructuralOverlay: () => pageLoop.fluidHasStructuralOverlay(),
  ensureCommas, layCorners, say,
  markDirty2AndRequest: () => { page.pane.dirty2 = true; request(); },
  setSceneState: (nextSc, stale, onlyLines, nextMoves, nextKey) => { page.pane.sc = nextSc; page.pane.scStale = stale; page.pane.scOnlyLines = onlyLines; page.pane.scMoves = nextMoves; page.pane.scKey = nextKey; },
  getProtoStats: () => pageLoop.protoStats,
  page,
});
const { wv, evalKagomeStatus } = sceneCtrl;
function wovenKind() { return evalKagomeStatus(true).ok ? 'kagome' : 'weave'; }
function ensureScene() {
  if (!page.view.m) return null;
  if (!page.pane.scStale && !page.pane.scOnlyLines && page.pane.sc && page.pane.scMoves === page.view.moves && page.pane.scKey === encode(page.view.m)) return page.pane.sc;
  sceneCtrl.buildSceneForCurrent(null, false, false, false);
  return page.pane.sc;
}

pageLoop = createPageLoop({
  stage2, motionPacer, stage, disc, fluid, paneBridge, pane, playCtrl, sceneCtrl, pageFidelity,
  RGB, still, spans, finishChainGl,
  getSphereChart: () => activeSphereChart(), getPatZoom: renderZoom,
  getDrawing: () => surfaceViews.drawing(),
  getActiveTouchPtrs: () => activeTouchPtrs,
  getOmitGen: () => (tcOverlay && tcOverlay.omitFilter ? tcOverlay.omitFilter() : null),
  ensureGeoFresh, ensureLayoutFresh, ensureCommas, figureTheta, viewOf,
  activeChart: renderChart, activeEuclidChart: renderFlatChart, isFrieze, isRosette, isDark, shown2: patternNeeded, shown3,
  fluidy, strandy, woven, figured, styleOf, marksOn: renderMarks, cutNo, carvedSide,
  hint, movedInSight, flushSlide, stepGlide, stepPlay, paneBuild, panePush,
  touch, getTimes: () => times, isFeat, schedulePlayWarm,
  page,
});

const cardsUI = createCardsUI({
  getCardsEl: () => $('cards'), getFeatsEl: () => $('feats'),
  slide, choose, promote, joinNow, showCut, syncOpen,
  onTwistInput: (cutId) => { clearTimeout(page.hand.twistOff); page.hand.twisting = cutId; },
  onTwistChange: () => { clearTimeout(page.hand.twistOff); page.hand.twistOff = setTimeout(() => { page.hand.twisting = null; page.pane.dirty3 = true; request(); }, 900); },
  onSliderChange: () => {
    clearTimeout(page.hand.slideRestTimer); page.hand.slideRestTimer = 0; page.hand.slideUntil = 0; page.hand.probedSlideId = null;
    flushSlide(false); ensureGeoFresh(); settleAll();
    const preScene = shown2() ? paneBuild(false) : (paneBridge.want && print.kind === 'commas' && (paneBridge.stale = true), null);
    if (preScene && shown2()) { page.pane.dirty2 = false; pageLoop.draw2(preScene); }
    address();
  },
  onPointChange: () => { fluid.setOverlayDirty(true); page.pane.dirty2 = page.pane.dirty3 = true; request(); },
  page,
});
const { buildCards, syncCards } = cardsUI;
page.layout.urlDebug = parseToplineParam('', typeof location !== 'undefined' ? location.hash : '');
printMenuUI = createPrintMenuUI({
  $, PRINTS, entryOf, noPrintOn, defaultPrintOf, isWoven, figured, fluidy, enginePrint, marksDefault, marksOn,
  quotientName: (model) => subtilingName(model) || 'Quotient',
  getFluid: () => fluid, getGovernor: () => governor,
  getFidelity: () => fidelity, getPageFidelity: () => pageFidelity, getSkipLog: () => pageFidelity.getSkipLog(),
  getPlayCtrl: () => playCtrl, closeViewsNote, hostFoot: () => chromeUI.hostFoot(), sizeFigures, evalKagomeStatus, wovenKind, paneBuild, say, address, touch,
  request,
  onSetPrint: (kind, exact) => setPrint(kind, exact),
  toggleTimeColor: () => tcDialog.toggle(),
  isTimeColorOpen: () => tcDialog.isOpen(),
  getTcKeyOff: (still) => tcKeyOff(page.view.m, tcCardBase(), { still }),
  currentLoopProblem: () => currentLoopProblem(),
  page,
});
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
        if (!printMenuUI.isPrintMenuOpen()) pk.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
        holdOpen = false;
      },
    });
  }
}
const { getViscosity, setViscosity, getMultiscale, listed, syncPrintUI, closePrintMenu } = printMenuUI;
const { tcFluidDomain, tcBase, tcCardBase, tcOverlay, tcDialog, currentLoopProblem, clocksPlan, scrollBase } = createPageTimeColor({
  page, ask, $, fluid, disc, pageFidelity, printMenuUI, closePopups, syncRingCopies, centreOnGen, touch,
});
const { clocksView, drawView, drawUi, painting, clocksSync } = createPageCopies({
  page, ask, $, isDark, fluid, clocksCam, patternNeeded, stage2, motionPacer, disc, pageLoop, pageFidelity, governor, fidelity,
  choose, promote, shown2, hitAt, playCtrl, scrollBase, clocksPlan, currentLoopProblem,
});
const { load } = createPageLoad({
  page, ask, funnelAim, $, fluid, clocksCamAnew, sizeFigures, noteFresh, address, stage, disc, paneBridge, pane, paneBuild,
  pageLoop, pageFidelity, fidelity, endStreak, governor, markViewSwitch, surfaceViews, printMenuUI, syncChartUI,
  getAbout: () => about, getSigFieldCtrl: () => sigFieldCtrl, forgetSaid, say, syncTorus, refreshPreview, setMain, setDecompose,
  guestKinds, zipUp, zipNow, hushed, unfoldUp, unfNow, setInfo, setActiveEuclidChart, openAxis, syncLockY, syncRingCopies,
  applyDeepShift, fenceFlat, playCtrl, syncGo, schedulePlayWarm, sceneCtrl, wv, wovenKind, buildCards, syncCards, closePrintMenu,
  listed, setViscosity, getViscosity, syncPrintUI, tcDialog, clocksSync,
});

let catalogUI = null;
const chromeUI = createViewportChrome({
  rootEl, slotMain, fullBtn: $('full-btn'), fullExit: $('full-exit'),
  getFluid: () => fluid, getDisc: () => disc, getStage: () => stage, getFidelity: () => fidelity, getGovernor: () => governor,
  getSkipLog: () => pageFidelity.getSkipLog(), getAbout: () => about, getFamous: () => (catalogUI ? catalogUI.famous : null),
  closePrintMenu, closeViewsNote, fitMain: () => fitMain(),
  request,
  page,
});
const { hostFoot, setFull } = chromeUI;

catalogUI = createCatalogAndBook({
  $, still, getFluid: () => fluid, getDisc: () => disc, getPaneBridge: () => paneBridge, getPane: () => pane,
  getPlayCtrl: () => playCtrl, getFstate: () => pageLoop.fstate,
  getLastActiveAt: () => pageFidelity.getLastActiveAt(), getActiveAllPtrs: () => activeAllPtrs,
  getSkipLog: () => pageFidelity.getSkipLog(), getSigFieldCtrl: () => sigFieldCtrl, load, surfaceForBad, closePrintMenu, closeViewsNote: (r) => { closeViewsNote(r); closePopups(); }, hostFoot,
  page,
});
bookWalks = catalogUI.bookWalks;
{
  // (Play asks what is in sight when the book has come up, when it is put away, and when the window changes under it)
  const book = $('famous'), look = () => playCtrl.sightChanged();
  if (book) {
    book.addEventListener('animationend', (ev) => { if (ev.target === book.firstElementChild) look(); });
    book.addEventListener('close', look);
    window.addEventListener('resize', () => { if (book.open) look(); }, { passive: true });
  }
}

about = $('about') && infoBtn ? createAbout({ dialog: $('about'), back: $('about-back'), close: $('about-close'), body: $('about-body') }, {
  current: aboutNow, canShow: (id) => !!sigOfCard(id),
  onShow: (id) => { const r = sigOfCard(id); if (!r) return; load(makeModel(r), { card: id }); $('custom-in').value = CARDS[id].sig; if (sigFieldCtrl) sigFieldCtrl.syncCost(r); surfaceForBad(); },
  onTry: (text) => { try { const r = parseSignature(text); if (r && r.orders) load(makeModel(r)); } catch { /* ignore */ } },
  onOpen: () => { closePopups(); hostFoot(); },
  onChange: () => {
    if (infoBtn) infoBtn.setAttribute('aria-expanded', String(about.isOpen()));
    const sl = pageFidelity.getSkipLog();
    if (sl) sl.recordEvent('info', { to: about.isOpen() ? 'open' : 'close', label: about.token() || '' });
    if (page.view.m) address();
  },
  from: infoBtn,
}) : null;

sigFieldCtrl = installSigFieldAndPad({ $, load, surfaceForBad, hostFoot, page });
pathUI = installPathPop({ $, still, playCtrl, fullAddress, framed, FULL, overlay: tcOverlay, getBase: tcCardBase, onWayChosen: wayChosen, onOpen: () => closePopups('path') });
centreUI = installCentrePop({
  $,
  page,
  figureAlone,
  resetFigure,
  centre,
  centreOn: placeChosen,
  wayHome,
  lightPlace,
  kept: () => keptPlace()?.id ?? null,
  closeOthers: () => closePopups('centre'),
});
/**
 * The card of the view: the views' key held (view-pop.js). Its zoom is the + and − keys' and its turn the wheel's, about
 * the picture's middle and through its shutter (pattern-gestures.js, D.zoomBy and D.turnBy); its places are Reload's.
 */
viewUI = installViewPop({
  $,
  // (on a hyperbolic surface the card has the radial views beside the list's: his ask of Sat 19 Dec 2026, "Give me an
  //  option to select some of those". Unfold's own two, the disc and Klein's disc, stay as they are.)
  views: () => {
    const v = viewsUI.viewsNow();
    // (each view keeps its place in the card whichever is in front: the list's own, then the four radial ones in
    //  their order. The list has the radial one in front as its last line; here it stands among the four.)
    const ids = v.family === 'H' ? [...CHARTS_OFFERED, ...CHARTS_MORE, ...(v.now === 'uhp' ? ['uhp'] : [])] : v.ids;
    return { ...v, ids, picOf: (id) => viewsUI.viewPic(v.family, id), whyNot: (id) => (v.family === 'H' && isRadialChart(id) && !radialViewDraws(print.kind) ? RADIAL_WHY : '') };
  },
  setView: (id) => setChart(id),
  // (the slider ends at 8, where a flat and a round picture's zoom ends; a hyperbolic one goes on under a wheel)
  zoom: () => (page.view.m && page.view.m.kind !== 'B' ? { z: page.view.patZoom, min: patZoomMin(), max: Math.min(patZoomMax(), PAT_ZOOM_MAX) } : null),
  zoomBy: (d) => { if (disc.zoomBy) disc.zoomBy(d); },
  // (a radial view's own number, its reach or the soft disc's pull: radial-chart.js)
  param: () => (page.view.m && page.view.m.kind === 'H' && isRadialChart(page.view.chartKind) ? { name: RADIAL_RANGE[page.view.chartKind].name, v: radialParam(page.view.chartKind), min: RADIAL_RANGE[page.view.chartKind].min, max: RADIAL_RANGE[page.view.chartKind].max, own: radialStartNow(page.view.chartKind), snap: RADIAL_SNAP } : null),
  setParam: (v) => setChartParam(v),
  // (as turnPattern has it: a band and a frieze's strip lie level, and a frieze turns only as a ring or on the ball)
  canTurn: () => !!page.view.m && page.view.m.kind !== 'B' && !disc.lockY && !(page.view.m.kind === 'H' && page.view.chartKind === 'band')
    && !(page.view.m.kind === 'E' && isFrieze(page.view.m) && activeEuclidChart() !== 'ring' && activeEuclidChart() !== 'riemann'),
  // (the card's wheel counts clockwise on the screen, as the hand goes round it; the pane's own turn counts the other way)
  turnBy: (a) => { if (disc.turnBy) disc.turnBy(-a); },
  places: () => (!figureAlone() && page.view.m && page.view.m.kind !== 'B' ? specialPointsOf(page.view.m) : []),
  kept: () => keptPlace()?.id ?? null,
  goPlace: placeChosen,
  // (home itself: a place that Reload was keeping is put down first)
  goHome: () => { page.choice.centreAt = null; wayHome(); touch(); },
  lightPlace,
  shown: () => shown2() && !figureAlone(),
  closeOthers: () => closePopups('view'),
  onChange: (open) => { const sl = pageFidelity.getSkipLog(); if (sl) sl.recordEvent('view-card', { to: open ? 'open' : 'close' }); },
});
const getPenHover = installPenHover({ $, rootEl, stage2, p2El });
const { bootPageView } = createPageBoot({
  page, $, INITIAL_SEARCH, rootEl, theme, fluid, framed, openLook, fullAddress, activeAllPtrs, stage, disc, sizeLatencyCanvas,
  fitMain, shown3, playCtrl, load,
});

const inputUI = installPageInputListeners({
  $, stage2, p2El, slotMain, decBtn, infoBtn, unfOpenBtn, guestKinds, wideMq, shortSideMq,
  getDisc: () => disc, getStage: () => stage, getFluid: () => fluid,
  getPaneBridge: () => paneBridge, getPlayCtrl: () => playCtrl, getGovernor: () => governor,
  getZipView, getUnfView, getFamous: () => catalogUI.famous,
  isBoth: both, isShown2: shown2, isShown3: shown3,
  cardsAreTabs, syncOpen, hitAt, playable, choose, cutNow, setMarks, marksOn, load, wayHome, figureAlone, resetFigure,
  movePattern, settleAll, panePush, refreshPreview, address, handOnPlay, unslide, clearGlide: () => { page.hand.glide = null; },
  setMain, setDecompose, setInfo,
  bookWalks: () => bookWalks(), bookGo: catalogUI.bookGo, infoUp, fullAddress, flatChartOf: euclidChartOf, activeChart, setChart,
  decode, openLook, holdTier: pageFidelity.holdTier, setScreenWatch: pageFidelity.setScreenWatch, setTopline: pageFidelity.setTopline,
  onToplineParam: (tl) => { page.layout.urlDebug = tl; touch(); },
  centreOnWayId,
  toyDue, setToy, fitMain, sizeLatencyCanvas,
  isPrintMenuOpen: printMenuUI.isPrintMenuOpen, closePrintMenu, isFull: chromeUI.isFull, setFull,
  centreManaged: true, syncPenHoverTarget: getPenHover.syncTarget,
  isTimeColorOpen: () => tcDialog.isOpen(), closeTimeColor: () => tcDialog.close(true),
  activeTouchPtrs, activeAllPtrs,
  request, isPainting: () => painting(),
  page,
});

// Right-clicking a feature directly on the pattern canvas centres on it (n-1219-125855); empty background keeps the default menu.
if (p2El) {
  p2El.addEventListener('contextmenu', (ev) => {
    if (!page.view.m || page.view.m.kind === 'B' || !disc || painting()) return;
    const r = disc.rect();
    const p = disc.toPoint(ev.clientX - r.left, ev.clientY - r.top);
    if (!p) return;
    const hit = hitAt(p, disc.unitAt(p));
    if (!hit) return;
    const pt = specialPointsOf(page.view.m).find((x) => (hit.k !== undefined && x.k === hit.k) || (hit.f !== undefined && x.f === hit.f) || (hit.cut !== undefined && x.cut === hit.cut)) || null;
    if (!pt) return;
    ev.preventDefault();
    placeChosen(pt);
  });
}

loop.bindVisibility(document, {
  onHide: () => { coiCtrl.onVisibilityChange(true); endStreak(); if (disc.resetGpuMonitor) disc.resetGpuMonitor(); if (fluid && fluid.resetGpuMonitor) fluid.resetGpuMonitor(); if (stage && stage.resetGpuMonitor) stage.resetGpuMonitor(); screenLink.pause(); },
  onShow: () => { coiCtrl.onVisibilityChange(false); screenLink.resume(); if (disc.resetGpuMonitor) disc.resetGpuMonitor(); if (fluid && fluid.resetGpuMonitor) fluid.resetGpuMonitor(); if (stage && stage.resetGpuMonitor) stage.resetGpuMonitor(); governor.resetWindow(); page.pane.dirty2 = true; page.pane.dirty3 = true; request(); paintAfterProbe(); },
});

pageFidelity.initScreenWatch();
{ const asked = [toyOf(location.hash), toyOf(location.search)].find((t) => t !== null); page.layout.toyAsked = asked === true; setToy(toyDue(), { quiet: true }); }
onMq(phoneMq, () => setToy(toyDue(), { quiet: true }));
rowKeys();
for (const q of [wideMq, shortSideMq]) onMq(q, () => { standReset(); rowKeys(); });
if (jetsLike(page.choice.printWant) && !(disc && disc.hasChainGL && disc.hasChainGL())) page.choice.printWant = 'chain';
if (coiCtrl.shouldDeferBoot && coiCtrl.shouldDeferBoot()) {
  coiBootPromise.then((st) => { if (!st || !st.flipping) bootPageView(); }, () => bootPageView());
} else {
  bootPageView();
}

// (This page reports as a page of its own. His words, Fri 11 Dec 2026: "Yes, the report Orbiflow has a page of its
//  own, so the collector can link to it." The Fenchel–Nielsen page of animated-groups-fable reports as 'cut'; a
//  sync from there must not bring that name back: test/telemetry-page.test.js.)
pageFidelity.initTelemetry({
  app: 'orbiflow',
  search: INITIAL_SEARCH,
  hash: INITIAL_HASH,
  perf,
  loop,
  cardsEl: $('cards'),
  newBuildBtn: $('new-build'),
  beforeLeave: () => { flushSlide(false); address(); pageFidelity.getSkipLog()?.flush('pagehide'); },
  handAt: () => (activeAllPtrs.size > 0 ? performance.now() : page.hand.lastInputAt),
  getCatalogOpenSnap: () => (catalogUI.famous && catalogUI.famous.isOpen() && typeof catalogUI.famous.summary === 'function' ? catalogUI.famous.summary() : null),
  getUiFlags: () => ({
    surfaceView: shown3() ? surfaceViews.front() : '',
    mainTab: page.layout.mainTab, framedElsewhere: FRAMED_ELSEWHERE, marksOn: marksOn(), full: chromeUI.isFull(),
    visc: getViscosity(), multiscale: getMultiscale(), printMenuOpen: printMenuUI.isPrintMenuOpen(),
    printTuning: printMenuUI.isPrintTuning(), viewsNoteOpen: !!($('views-note') && !$('views-note').hidden),
    infoOpen: infoUp(), zipOpen: !!zipNow(), unfoldOpen: !!unfNow(),
    toy: page.layout.toy, decomposing: page.layout.decomposing,
  }),
  onWake: () => { if (fluidy()) fluid.markDirty(); page.pane.dirty2 = page.pane.dirty3 = true; request('wake'); },
});

if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      if (shown3()) { page.pane.dirty3 = true; if (stage && typeof stage.request === 'function') stage.request(); request('visibility'); }
      if (shown2()) { page.pane.dirty2 = true; if (fluidy()) fluid.markDirty(); request('visibility'); }
    }
  });
}

installPageApi({
  currentLoopProblem,
  $, INITIAL_SEARCH, INITIAL_HASH, PRINTS, stage, disc, fluid, paneBridge, pane, paneGap, motionPacer, playCtrl,
  viewsUI, sceneCtrl, pageFidelity, pageLoop, printMenuUI, catalogUI, chromeUI, pathUI, centreUI, viewUI,
  getPenTaps: inputUI.penTaps, getPenHover, getAbout: () => about, getZipView, getUnfView,
  getMainTab: () => page.layout.mainTab, surfaceViews,
  isDark, isShown2: shown2, isShown3: shown3,
  activeChart, figured, styleOf, figureTheta, marksOn, fullAddress, address, ensureGeoFresh, ensureLayoutFresh,
  ensureScene, evalKagomeStatus, unfoldKey, unfoldWhy, aim, aims, aimLook, bandState, playable, goOn, goLine,
  choose, setChart, setZoom, setMain, setDecompose, setInfo, setTheme, setMarks, setPrint, stepView, cutNow, joinNow, showCut,
  zipUp, unfoldUp, toyDue, setToy,
  request, coiCtrl, getTimes: () => times, paneBuild, getGuest: () => guestKinds.state(), tcDialog, tcOverlay, clocksView, drawView, drawUi,
  // (for the checks: the mark a tap at this place of the pattern would choose with the scissors on)
  hitKey: (p, unit) => { const h = hitAt(p, unit); return h ? keyOf(promote(h)) : null; },
  // (the Ripples' colours, and the address says so where every feature has its own)
  setJetStyle: (patch) => { const got = fluid.setJetStyle(patch); if (page.view.m) address(); return got; },
  setJetWells: (n) => { const got = fluid.setJetWells(n); if (page.view.m) address(); return got; },
  setWaveInks: (mode) => { const got = fluid.setWaveInks(mode); if (page.view.m) address(); return got; },
  page,
});
