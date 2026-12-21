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
import { makeModel, parseSignature, refreshView, encode, decode, viewToken, endTokens, featuresOf, sigOf, sigText, COLORS } from './model.js';
import { setSceneDefer } from './pattern.js';
import { subtilingName } from './subtiling.js';
import { sizesFor, cornerSizes, placesFor, polysFor, figuresFor, cornerFigure, kaleidoPolys, CORNER_SIZE } from './commas.js';
import { isMotif, takesTc } from './motifs.js';
import { PRINTS, FN_PRINT, SURFACE_PRINT, FIGURE_PRINT, figured, isWoven, jetsLike, enginePrint, entryOf, defaultPrintOf, noPrintOn, poorOnFrieze, canUseFnPrint } from './print-kinds.js';
import { build, layoutToken, layoutFrom } from './figure.js';
import { createStage3 } from './gl3.js';
import { parseHexRgb } from './gl-math.js';
import { createDisc } from './disc.js';
import { createFluidLoop } from './fluid-loop.js';
import { CHARTS_OFFERED, CHARTS_MORE, chartOf, isRadialChart } from './chart.js';
import { DEEP_ENTER_LOG_Z, safeLinearZoom, enterDeepFromChart } from './hyp-deep-zoom.js';
import { standOnBand } from './band-line.js';
import { sphereChartOf } from './sphere-chart.js';
import { euclidSubtype, defaultEuclidChart, euclidChartOf, isFrieze, isRosette, defaultRiemannView } from './euclid-chart.js';
import { JETS_VISCOSITY } from './viscosity.js';
import { mul, inv, tidy, ORIGIN } from './hyp.js';
import { keyOf, cusped, funnelled, areaOfState } from './tree.js';
import { isIosThirdPartyWebKit, createIos120HzController } from './vendor/motion/ios-120hz.js';
import { createMotionPacer, parseMotionConfig } from './vendor/motion/motion-60hz.js';
import { parseSoftSizes, setSoftSizes } from './exposure.js';
import { modelOfEuclid, ROSETTE_VIEW, ROSETTE_WHOLE, rosetteWhole } from './euclidean.js';
import { describe, legendOf } from './describe.js';
import { createAbout } from './about.js';
import { CARDS, sigOfCard } from './cards.js';
import { patchOf } from './zipword.js';
import { stepCountOf } from './zipview.js';
import { tcSigOf, tcAddressText } from './fluid-domain.js';
import { tcGet, tcSet, tcClear, tcParse, tcSetLiveTest } from './tc-store.js';
import { parseToplineParam } from './page-meter.js';
import { tcKeyOff } from './tc-ui.js';
import { toyOf } from './toy.js';
import { createPlayController } from './play-controller.js';
import { createViewsUI, createFunnelAim, AIM } from './page-views.js';
import { createSceneHelper, WEAVE } from './page-scene.js';
import { createCardsUI } from './page-cards.js';
import { fullAddress as buildFullAddress, lookOf as parseLookOf } from './page-address.js';
import { createPaneBridge } from './page-pane.js';
import { createPageFidelity } from './page-fidelity.js';
import { createPageLoop } from './page-loop.js';
import { createViewportChrome, installSigFieldAndPad, createCatalogAndBook, installPathPop, installCentrePop, installViewPop, createPrintMenuUI, installPenHover, installPageInputListeners, holdOpens } from './page-ui-input.js';
import { specialPointsOf } from './centre-pop.js';
import { RADIAL_RANGE, RADIAL_SNAP, radialParam, radialStartNow, setRadialParam, startRadialParams } from './radial-chart.js';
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
const THEME_KEY = 'fn_theme_v1', rootEl = document.documentElement;
const FRAMED_ELSEWHERE = (() => { try { if (window.parent === window) return false; void window.parent.location.href; return false; } catch { return true; } })();
const urlTheme = (() => {
  try {
    const sp = new URLSearchParams(location.search || '');
    const hp = new URLSearchParams(String(location.hash || '').replace(/^#/, ''));
    const v = hp.get('theme') || sp.get('theme');
    return v === 'light' || v === 'dark' ? v : '';
  } catch { return ''; }
})();
// Default dark everywhere (standalone GitHub Pages and framed Spacesheep; his notes of Fri 4 Dec 20:13,
// Mon 7 Dec 21:16, and Fri 11 Dec 14:26), honoring explicit ?theme=light/#theme=light or stored 'light'
// override (setTheme('light')). Shared THEME_KEY keeps yaroslavvb.github.io pages in lockstep.
if (urlTheme) rootEl.dataset.theme = urlTheme;
else if (FRAMED_ELSEWHERE) rootEl.dataset.theme = 'dark';
else {
  let kept = null;
  try { kept = localStorage.getItem(THEME_KEY); if (kept !== 'light' && kept !== null) localStorage.removeItem(THEME_KEY); } catch { /* nothing kept */ }
  rootEl.dataset.theme = kept === 'light' ? 'light' : 'dark';
}
const isDark = () => (rootEl.dataset.theme === 'light' ? false : true);
function setTheme(want) {
  if (want !== 'dark' && want !== 'light') return;
  if (pageFidelity) pageFidelity.fidelity.suppress(450);
  rootEl.dataset.theme = want;
  try { if (want === 'dark') localStorage.removeItem(THEME_KEY); else localStorage.setItem(THEME_KEY, 'light'); } catch { /* ignore */ }
  theme();
}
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
const HOME_HASH = 'k=*642&p=k0-k1-k2&c=&tc=c2.0.0.1_t2.0.0.1';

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

const inCrossOriginFrameEarly = (() => { try { return window.parent !== window; } catch { return true; } })();
const coiCtrl = createIos120HzController({
  inCrossOriginFrame: inCrossOriginFrameEarly, swUrl: './orbiflow-coi-sw.js',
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

const EYE0 = { az: -0.32, el: 0.2, zoom: 1, roll: 0 };
let fresh = { key: '', v: '', g: '' };
page.layout.urlDebug = parseToplineParam('', typeof location !== 'undefined' ? location.hash : '');
function fullAddress() {
  ensureLayoutFresh();
  const toplineOnNow = typeof document !== 'undefined' ? !document.documentElement.classList.contains('no-topline') : true;
  return buildFullAddress({
    m: page.view.m, viewOf, fresh, L: page.figure.L, chartKind: page.view.chartKind, sphereChart: activeSphereChart(), activeEuclidChart: activeEuclidChart(), opensIn: defaultEuclidChart,
    print, marksOn: marksOn(), marksDefault: marksDefault(),
    jetsLook: fluid.getJetsLook(), jetsViscosity: getViscosity(), jetWells: fluid.wellOverride(), jetStyle: fluid.getJetStyle(), tc: tcAddressText(page.view.m), waveInks: fluid.getWaveInks(),
    patZoom: page.view.patZoom, viewOffset: disc.viewOffset(),
    deepZoom: disc.deep ? disc.deep() : null,
    deepView: page.view.m && page.view.m.kind === 'H' && page.view.m.st ? page.view.m.st.view : null,
    deepPerm: page.view.m && page.view.m.kind === 'H' && page.view.m.st ? page.view.m.st.colorPerm : null,
    deepBaseUnit: disc.RpxBase ? disc.RpxBase() : 400,
    riemannView: page.view.riemannView, stageView: stage.view, eye0: EYE0, sv: surfaceViews.addressId(page.layout.mainTab),
    unpainted: print.torusMode === 'plane', sel: page.choice.sel, mainTab: page.layout.mainTab, defaultTabOf,
    decomposing: page.layout.decomposing, aboutToken: about ? about.token() : '', toyAsked: page.layout.toyAsked, toy: page.layout.toy,
    guestKind: guestKinds.kind(),
    zipPos: zipNow() ? zipNow().pos() : null,
    unfPos: unfNow() ? unfNow().pos() : null,
    playPath: playCtrl.getPath(), centreAt: keptPlace()?.id ?? null, isPlayingGo: playCtrl.isOn(),
    printPaused: playCtrl.isPrintPaused(),
    printTime: print.kind === 'clocks' ? clocksView.pausedAt() : print.kind === 'draw' ? drawView.pausedAt() : fluid.getWaveTime(),
    debugParam: page.layout.urlDebug !== null && page.layout.urlDebug === toplineOnNow ? page.layout.urlDebug : null,
  });
}
const framed = (() => { try { return window.parent !== window; } catch { return true; } })();
let addrTimer = 0;
function address() {
  clearTimeout(addrTimer); addrTimer = 0;
  if (page.figure.phases.length || page.hand.glide) { addrTimer = setTimeout(address, 300); return; }
  const now = performance.now();
  if (page.hand.pendingSlide || now < page.hand.slideUntil) { addrTimer = setTimeout(address, Math.max(80, Math.ceil(page.hand.slideUntil - now) + 20)); return; }
  if (disc && (disc.hasHand() || disc.moving())) { addrTimer = setTimeout(address, 250); return; }
  let a;
  try { a = fullAddress(); } catch { return; }
  if (a === page.layout.addrLast) return;
  const previous = page.layout.addrLast;
  page.layout.addrLast = a;
  try { history.replaceState(null, '', '#' + a); } catch { /* ignore */ }
  // Zip can cover the Surface without another draw of the canvas.
  if (previous && !page.figure.addrQuiet) pageFidelity.getSkipLog()?.onAddressChange('#' + previous);
  if (framed) { try { window.parent.postMessage({ type: 'ss-hash', hash: '#' + a.replace(/[^A-Za-z0-9_.=&/-]/g, (ch) => '%' + ch.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0')) }, '*'); } catch { /* ignore */ } }
}
function touch() { if (!addrTimer) addrTimer = setTimeout(address, 350); }
function lookOf(hash, model) { return parseLookOf(hash, model, { prints: PRINTS, eye0: EYE0, flatChartOf: euclidChartOf, clampPatZoom, defaultTabOf }); }
function openLook(model, hash) { const look = lookOf(hash, model); load(model, { look, saved: /(?:^|[#&])v=./.test(hash) }); if (look.go && !playCtrl.takeUp({})) address(); }

const commaSizeCache = new Map();
let commasBuiltFor = null, commasBuiltStyle = '';
function ensureCommas() {
  if (!page.view.m || page.view.m.kind === 'S' || page.view.m.kind === 'B') return;
  const style = styleOf();
  if (commasBuiltFor === page.view.m && commasBuiltStyle === style && print.polys && print.polys.length === page.view.feats.length) return;
  if (isMotif(style)) { const got = figuresFor(page.view.m, print.size, style); print.polys = got.polys; print.under = got.under; }
  else { print.polys = polysFor(page.view.m, print.size); print.under = null; }
  commasBuiltFor = page.view.m; commasBuiltStyle = style;
}
function layCorners(corners) {
  const style = styleOf();
  if (!isMotif(style)) { print.corner = corners.map((p, k) => kaleidoPolys(p, print.cornerSize[k] ?? CORNER_SIZE)); print.cornerUnder = null; return; }
  const got = corners.map((p, k) => cornerFigure(style, p, print.cornerSize[k] ?? CORNER_SIZE));
  print.corner = got.map((g) => g.polys); print.cornerUnder = got.map((g) => g.under);
}
function sizeFigures(look) {
  commasBuiltFor = null;
  print.polys = []; print.under = null; print.corner = []; print.cornerUnder = null;
  if (page.view.m.kind === 'S' || page.view.m.kind === 'B') { print.size = []; print.shift = []; print.cornerSize = []; return; }
  const style = styleOf(), sk = sigText(page.view.m) + '|' + style;
  let cachedSz = commaSizeCache.get(sk);
  if (!cachedSz) {
    const freshM = !look ? page.view.m : makeModel(sigOf(page.view.m));
    cachedSz = { size: sizesFor(freshM, style), cornerSize: cornerSizes(freshM, style), shift: [] };
    if (isMotif(style) && freshM.kind === 'H') { const at = placesFor(freshM, cachedSz.size, style, cachedSz.cornerSize); cachedSz.size = at.size; cachedSz.shift = at.shift; if (at.cornerSize) cachedSz.cornerSize = at.cornerSize; }
    if (commaSizeCache.size >= 64) commaSizeCache.clear();
    commaSizeCache.set(sk, cachedSz);
  }
  print.size = cachedSz.size; print.shift = cachedSz.shift || []; print.cornerSize = cachedSz.cornerSize;
}
function figureTheta() {
  if (!isMotif(print.kind) || !figured(print.kind) || !print.shift.some((s) => s)) return print.theta;
  return print.theta.map((t, i) => (t || 0) + (print.shift[i] || 0));
}

function load(model, { keepField = false, look = null, card = null, saved = false } = {}) {
  fidelity.suppress(450);
  pageFidelity.resetFidelityZoom(look && Number.isFinite(look.zoom) && look.zoom > 0 ? look.zoom : 1);
  const jetsWere = page.choice.marksHis !== null && !marksDefault();
  const keepGo = look ? null : playCtrl.asked();
  endStreak();
  if (typeof governor.resetForSwitch === 'function') governor.resetForSwitch();
  governor.resetWindow();
  governor.suppressMotionAdaptation(1500);
  page.choice.card = card; page.hand.pendingSlide = null; page.view.geoStale = false; page.figure.layoutStale = false; page.hand.probedSlideId = null;
  clearTimeout(page.hand.slideRestTimer); page.hand.slideRestTimer = 0; page.hand.slideUntil = 0;
  page.pane.collarFast = false; paneBridge.buildAt = 0;
  pageLoop.invalidateBareFluidRimKey(); page.pane.scStale = true; page.pane.scOnlyLines = false; page.pane.tagsSeeded = false;
  pageLoop.invalidateMarkUnits();
  fluid.resetOnLoad(look?.wells ?? null); sceneCtrl.resetKagome(); closePrintMenu(false);
  if (look) playCtrl.setPrintPaused(look.printPaused, look.print === 'clocks' || look.print === 'draw' ? look.printTime : null);
  if (look) playCtrl.setPath(look.path || null, true); else if (!page.view.m || sigText(page.view.m) !== sigText(model)) playCtrl.setPath(null, true);
  if (look) page.choice.centreAt = look.centreAt || null; else if (!page.view.m || sigText(page.view.m) !== sigText(model)) page.choice.centreAt = null;
  const surfaceWas = page.view.m ? sigText(page.view.m) : null;
  page.view.m = model;
  if (look && page.view.m.kind === 'H' && look.chart) page.view.chartKind = look.chart;
  // (a surface that is opened gives each radial view the number its own tile asks for, radial-chart.js, radialStart:
  //  large tiles open far out, small ones near. A hand's number stays, through the surface's sliders and cuts and
  //  through a change of surface, until the hand puts it back. A link says what it means: its own number, or the
  //  surface's.)
  if (page.view.m.kind === 'H' && (look || surfaceWas !== sigText(page.view.m))) startRadialParams(areaOfState(page.view.m.st), !!look);
  if (look && page.view.m.kind === 'H' && isRadialChart(page.view.chartKind) && look.chartParam !== null && look.chartParam !== undefined) setRadialParam(page.view.chartKind, look.chartParam);
  if (look && page.view.m.kind === 'S' && look.sphereChart) page.view.sphereChart = look.sphereChart;
  if (page.view.m.kind === 'E') {
    const sub = euclidSubtype(page.view.m) || 'wallpaper';
    if (look && look.euclidChart) setActiveEuclidChart(look.euclidChart);
    page.view.riemannView = (look && look.ball) || defaultRiemannView(sub); page.view.riemannSubtype = sub;
    if (disc.setEuclidSubtype) disc.setEuclidSubtype(sub);
    if (disc.setRiemannView) disc.setRiemannView(page.view.riemannView);
  }
  page.view.uhpAngle = page.view.m.kind === 'H' ? uhpAngleFor(page.view.m, page.view.chartKind) : 0;
  openAxis(saved);
  disc.kind = page.view.m.kind; syncLockY();
  const opensWhole = isRosette(page.view.m) && rosetteWhole(page.view.m.st.rosette);
  disc.setWhole(opensWhole ? ROSETTE_WHOLE : 0);
  disc.setCover(isRosette(page.view.m) && !opensWhole ? ROSETTE_VIEW : 0);
  let cellScale = 1;
  if (page.view.m.kind === 'E' && page.view.m.euclid && !isRosette(page.view.m) && !isFrieze(page.view.m)) {
    const em = modelOfEuclid(page.view.m.st);
    if (em && em.det > 4.01) cellScale = 2 / Math.sqrt(em.det);
  }
  disc.setCellScale(cellScale);
  syncRingCopies();
  disc.setChart(activeChart(), page.view.uhpAngle);
  if (disc.setDeep) disc.setDeep(null);
  disc.setViewOffset(...(look?.viewOffset ?? []));
  if (page.view.m.kind === 'S') disc.setPeircePan(page.view.m.st.peircePan);
  if (page.view.m.kind === 'H' && look && look.deep && !isRadialChart(page.view.chartKind)) {
    const ld = look.deep;
    const baseUnit = disc.RpxBase();
    const chartId = page.view.chartKind === 'uhp' ? 1 : page.view.chartKind === 'klein' ? 2 : page.view.chartKind === 'band' ? 4 : 0;
    const mode = ld.ls !== null ? 2 : (chartId === 2 ? 3 : chartId === 4 ? 4 : 1);
    const nx = Math.sin(ld.da), ny = Math.cos(ld.da);
    const h0Px = ld.dr * baseUnit;
    const kap = chartId === 1 ? 0 : Math.exp(-ld.logZ) / Math.max(1, (chartId === 4 ? disc.SBase() : baseUnit));
    const logScalePx = ld.ls !== null ? (ld.ls + Math.log(baseUnit)) : Math.log(Math.max(1, h0Px));
    const dOpen = {
      mode, chartId, nx, ny, h0Px, kap, vRefPx: baseUnit,
      logZ: ld.logZ, logScalePx, scalePx: Math.exp(Math.min(690, logScalePx)),
    };
    if (ld.dm && page.view.m.st) { page.view.m.st.view = ld.dm.slice(); if (ld.dp && page.view.m.st.colorSym) page.view.m.st.colorPerm = ld.dp.slice(); refreshView(page.view.m); }
    disc.setDeep(dOpen);
    page.view.patLogZoom = ld.logZ;
    page.view.patZoom = safeLinearZoom(page.view.patLogZoom);
  } else {
    page.view.patZoom = Math.min(patZoomMax(page.view.m.kind), Math.max(patZoomMin(), look ? look.zoom : 1));
    page.view.patLogZoom = Math.log(page.view.patZoom);
    if (disc.setZoom) disc.setZoom(page.view.patZoom);
    if (page.view.m.kind === 'H' && page.view.patLogZoom > DEEP_ENTER_LOG_Z) {
      const boxE = disc.rect();
      const ent = enterDeepFromChart(disc.hypGeom(), boxE.width, boxE.height, page.view.patLogZoom);
      applyDeepShift(ent.T_enter);
      disc.setDeep(ent.deep);
    }
  }
  if (pane && pane.setZoom) pane.setZoom(page.view.patZoom, { sync: false });
  if (isRosette(page.view.m)) fenceFlat();
  syncChartUI();
  disc.stop(); stage.stop(); disc.resetNames(); page.view.home = ORIGIN.slice(); page.view.gone = [1, 0, 0, 0, 1, 0, 0, 0, 1]; page.view.trip = 0; clocksCamAnew();
  aim.top = aim.bot = aim.loose = false; aim.travel = 0; aim.turns = 0;
  if (aims()) { const off = aimLook(); aim.top = Math.abs(off.top) < AIM.TOL; aim.bot = Math.abs(off.bot) < AIM.TOL; }
  // (the band opens on its line, unless an address says where the picture stands: its line is then where it lies)
  const tokOpen = viewToken(page.view.m);
  page.view.bandDepth = 0; page.view.bandLost = false; page.view.bandIs = undefined;
  if (onBand()) {
    if (look && look.viewed) {
      // (how the picture has come from its opening place: another chart asks it, to stand the picture its own way, leaveBand)
      page.view.bandLost = true;
      try { const d = decode(encode(page.view.m)), r = page.view.m.st.root, A = page.view.m.geo.M && page.view.m.geo.M[r], B = d && d.geo.M && d.geo.M[r]; if (A && B) page.view.gone = tidy(mul(A, inv(B))); } catch { /* then from here */ }
    } else { const S = standOnBand(page.view.m); if (S) page.view.gone = S.slice(); }
  }
  page.choice.sel = []; page.choice.pv = null; page.figure.phases = []; page.figure.phaseAt = 0; page.pane.collarFor = ''; page.pane.collar = null; page.choice.active = null; page.hand.glide = null; playCtrl.clearPlay(); page.hand.probe = null; page.hand.farCut = null;
  syncGo();
  forgetSaid(); page.choice.openCut = null;
  page.view.feats = featuresOf(page.view.m); page.view.featAt = new Map(page.view.feats.map((x) => [x.key, x])); print.corner = [];
  try { page.figure.zipSteps = stepCountOf(patchOf(page.view.feats)); } catch { page.figure.zipSteps = 1; }
  // (which guest he chose last: an address says it; without one it stays as it is, from surface to surface)
  if (look) guestKinds.load(look.gk); else guestKinds.sync();
  surfaceViews.load(look ? look.sv : null);
  print.unpainted = !!look?.unpainted;
  {
    const pointy = page.view.feats.filter((x) => x.kind === 'cone' || x.kind === 'cusp'), cornery = page.view.feats.filter((x) => x.kind === 'corner' || x.kind === 'ideal-corner');
    wv.pointAt = new Map(pointy.map((x, j) => [x.i, j])); wv.cornerAt = new Map(cornery.map((x, j) => [x.corner, pointy.length + j]));
    wv.nF = pointy.length + cornery.length; wv.colors = pointy.concat(cornery).map((x) => x.color);
    wv.W = null; wv.at = null; wv.memo = new Map(); wv.born = new Map(); wv.loose = false; wv.last = null;
  }
  const n = page.view.feats.length;
  print.scrollFrame = look?.scrollFrame || null;
  print.theta = look ? look.theta : new Array(n).fill(0);
  print.cut = look && look.cut ? look.cut : 'own';                          // (the Pants layer's cut: an address's, or the surface's own)
  const targetTab = look ? look.tab : (page.layout.tabForBad && page.view.m.kind !== 'B' ? 'pattern' : page.layout.mainTab);
  if (look && look.named) {
    print.kind = noPrintOn(page.view.m, look.print) ? defaultPrintOf(page.view.m) : look.print;
    page.choice.printWant = entryOf(look.print);
    page.choice.printExplicit = true;
  } else if (targetTab === 'surface' && printedShape(page.view.m) && !print.unpainted && !noPrintOn(page.view.m, SURFACE_PRINT)) {
    // 3D view defaults newly opened surfaces to Quotient without mutating sticky 2D printWant (n-1220-112153).
    page.choice.printExplicit = false;
    print.kind = SURFACE_PRINT;
  } else {
    const fnOpen = look ? look.dec : page.layout.decomposing;
    const want = (!page.choice.printExplicit && fnOpen && canUseFnPrint(page.view.m)) ? FN_PRINT : page.choice.printWant;
    print.kind = noPrintOn(page.view.m, want) ? defaultPrintOf(page.view.m) : isFrieze(page.view.m) && poorOnFrieze(want) ? FIGURE_PRINT : want;
  }
  sizeFigures(look);
  if (look) { setMain(look.tab, true); setDecompose(look.dec, true); setInfo(look.info, true, look.infoAt); page.layout.tabForBad = page.view.m.kind === 'B' && !look.tabNamed && look.tab === 'surface'; }
  else if (page.layout.tabForBad && page.view.m.kind !== 'B') setMain('pattern', true);
  if (!(look && look.named) && isWoven(print.kind)) print.kind = wovenKind();
  // (a link that names a radial view under a print it does not draw opens as Poincaré's disc)
  if (page.view.m.kind === 'H' && isRadialChart(page.view.chartKind) && !radialViewDraws(print.kind)) { page.view.chartKind = 'disc'; page.view.uhpAngle = uhpAngleFor(page.view.m, page.view.chartKind); disc.setChart(activeChart(), page.view.uhpAngle); syncChartUI(); }
  listed(print.kind);
  if (look) setViscosity(look.visc !== null && look.visc !== undefined ? look.visc : JETS_VISCOSITY, { syncAddr: false });
  else if (fluid && typeof fluid.setViscosity === 'function') fluid.setViscosity(getViscosity());
  // ("Time + Color": an address's assignment is this surface's; without an address, one made on another surface is put down)
  if (look) { const a = look.tc ? tcParse(look.tc) : null; if (a) tcSet({ ...a, sig: tcSigOf(page.view.m) }); else if (tcGet().sig) tcClear(); }
  else if (tcGet().sig && tcGet().sig !== tcSigOf(page.view.m)) tcClear();
  if (look && (look.jets || (look.named && look.print === 'jets'))) fluid.setJetsLook(look.jets || 'glow', true);
  if (look) fluid.setJetStyle(look.jetStyle || 'reset', true);
  if (look) fluid.setWaveInks(look.inks || 'kind', true);
  fluid.applyOnLoad(look?.print === 'waves' ? look.printTime : null);
  syncTorus(true);
  syncPrintUI();
  // (the card "Time + Color" stays open from one surface to the next)
  printMenuUI.syncTimeColorKey();
  if (page.view.m.kind === 'B' || !takesTc(print.kind)) tcDialog.close(false); else tcDialog.sync();
  clocksSync();
  syncRingCopies();
  playCtrl.syncAnimPause();
  if (look) page.choice.marksHis = typeof look.marks === 'boolean' ? look.marks : marksDefault();
  else if (page.choice.marksHis === null) page.choice.marksHis = marksDefault();
  else if (page.choice.marksHis && !jetsWere && !marksDefault()) page.choice.marksHis = false;
  page.figure.L = (look && look.g && layoutFrom(viewOf(), look.g, endTokens(page.view.m).end)) || build(viewOf()); page.figure.now3 = page.figure.L;
  if (!look) { const base0 = encode(page.view.m), tok0 = endTokens(page.view.m); fresh = { key: base0, v: tokOpen, g: layoutToken(page.figure.L, tok0.of) }; }
  if (look) stage.view = { ...look.eye };
  pageLoop.setDraw3First(true);
  const sig = sigText(page.view.m);
  const field = $('custom-in');
  if (!keepField) field.value = sig.replace(/\*/g, '∗');
  field.dataset.on = '1';
  if (sigFieldCtrl) sigFieldCtrl.syncCost(sigOf(page.view.m));
  { const pop = $('custom-pop'); pop.hidden = true; pop.textContent = ''; }
  buildCards(); $('status').innerHTML = '';
  if (about) about.refresh();
  if (look && look.s) { const tok = endTokens(page.view.m); page.choice.sel = [...look.s].map((ch) => tok.end(ch)).filter(Boolean).slice(-2); refreshPreview(); }
  say(); syncCards(); paneBuild(false, true);
  if (look && look.zip !== null) zipUp(look.zip, true); else if (zipNow()) hushed(() => zipNow().close({ focus: false }));
  if (!(look && look.unf !== null && unfoldUp(look.unf, true)) && unfNow()) hushed(() => unfNow().close({ focus: false }));
  if (!(keepGo && playCtrl.takeUp(keepGo))) { address(); page.pane.dirty2 = page.pane.dirty3 = true; request(); }
  const skipLog = pageFidelity.getSkipLog();
  if (skipLog) skipLog.onViewChange('orbifold');
  if (typeof fidelity.resetMetrics === 'function') fidelity.resetMetrics();
  markViewSwitch();
  schedulePlayWarm(420);
}

// Shape borrows the existing Pattern renderer while the flat stage is away.
// Plain ('plane' in URL/state) is a coating choice. It never replaces a print or its saved assignment.
function syncTorus(force = false, allowDefault = true) {
  const available = page.layout.mainTab === 'surface' && surfaceViews.front() === printedShape(page.view.m);
  if (allowDefault && available && !print.unpainted && !page.choice.printExplicit && !page.layout.decomposing && printedShape(page.view.m) && !noPrintOn(page.view.m, SURFACE_PRINT) && print.kind !== SURFACE_PRINT) {
    setPrint(SURFACE_PRINT, false, { explicit: false, quiet: true });
  }
  const mode = !available ? '' : print.unpainted ? 'plane' : pageLoop.torusPrint.tiled ? 'tiled' : 'paint';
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
  if (previous && !mode) closePrintMenu(false);
  if (previous === 'paint' && !paintingTorus()) {
    disc.setChart(activeChart(), page.view.uhpAngle);
    disc.setZoom(page.view.patZoom);
  }
  if (mode) ensureGeoFresh();
  pageLoop.torusPrint.reset(mode, page.view.patZoom);
  invalidateLayouts();
  syncPrintUI();
  redrawAll();
}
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
function setPrint(kind, exact = false, { explicit = true, quiet = false } = {}) {
  if (kind === 'plane' || kind === 'plain') {
    if (!print.torusMode) return;
    print.unpainted = true;
    syncTorus();
    if (!quiet) address();
    pageFidelity.getSkipLog()?.onViewChange('print');
    return;
  }
  if (!PRINTS.includes(kind)) return;
  if (explicit) page.choice.printExplicit = true;
  if (print.unpainted) { print.unpainted = false; syncTorus(); }
  if (!printMenuUI.applyPrint(kind, exact, { explicit, quiet })) return;
  if (print.torusMode) syncTorus(true);
  // (a print that a radial view does not draw: the picture goes back to Poincaré's disc, where every print is drawn)
  if (page.view.m && page.view.m.kind === 'H' && isRadialChart(page.view.chartKind) && !radialViewDraws(print.kind)) { setChart('disc', true); if (!quiet) address(); }
  if (!takesTc(print.kind)) tcDialog.close(false);                          // (a print that takes no assignment)
  else tcDialog.sync(true);                                                 // (and says what it says in the print's own words)
  clocksSync();
  syncRingCopies();
  playCtrl.syncAnimPause();
  const skipLog = pageFidelity.getSkipLog();
  if (skipLog) skipLog.onViewChange('print');
  if (typeof fidelity.resetMetrics === 'function') fidelity.resetMetrics();
  markViewSwitch();
}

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
  getSkipLog: () => pageFidelity.getSkipLog(), load, surfaceForBad, closePrintMenu, closeViewsNote: (r) => { closeViewsNote(r); closePopups(); }, hostFoot,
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

function theme() {
  const dark = isDark();
  pageFidelity.meter.applyTheme(dark);
  fluid.onThemeChange();
  try { page.pane.cutInkCached = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || (dark ? '#3cb8ab' : '#0f766e'); } catch { page.pane.cutInkCached = dark ? '#3cb8ab' : '#0f766e'; }
  stage.setTheme(dark ? { front: [0.42, 0.74, 0.7], back: [0.88, 0.78, 0.52], ink: [0.93, 0.93, 0.95], hi: [1.0, 0.84, 0.25], cut: [0.235, 0.722, 0.671] } : { front: [0.5, 0.79, 0.75], back: [0.93, 0.85, 0.63], ink: [0.13, 0.13, 0.16], hi: [1.0, 0.77, 0.0], cut: [0.03, 0.36, 0.33] });
  getZipView()?.theme();
  getUnfView()?.theme();
  drawView.touch(); drawUi.sync();
  fluid.markDirty(); page.pane.dirty2 = page.pane.dirty3 = true; request();
}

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
let pageBooted = false;
const bootPageView = () => {
  if (pageBooted) return;
  pageBooted = true;
  let d = null;
  try { d = decode(location.hash); } catch { d = null; }
  let loaded = false;
  if (d) { try { openLook(d, location.hash); loaded = true; } catch { loaded = false; } }
  if (!loaded) {
    const homeModel = decode(HOME_HASH);
    if (homeModel) openLook(homeModel, HOME_HASH);
    else load(makeModel(parseSignature('*642')));
  }
  // The comparison report embeds this same simulation and its real controls.
  // Only mount the compact layout for an explicit Jets link in a frame.
  if (framed && print.kind === 'jets' && new URLSearchParams(INITIAL_SEARCH).get('jetlab') === '1') {
    rootEl.classList.remove('bleed');
    rootEl.classList.add('jet-lab');
    const controls = $('jet-style');
    document.body.append(controls);
    $('jet-style-toggle').setAttribute('aria-expanded', 'true');
    $('jet-style-panel').hidden = false;
    const open = document.createElement('a');
    open.textContent = 'Open this mix in Orbiflow ↗';
    open.target = '_blank';
    open.rel = 'noopener';
    const refresh = () => { open.href = location.pathname + '?theme=dark#' + fullAddress(); };
    controls.append(open);
    controls.addEventListener('input', refresh);
    controls.addEventListener('change', refresh);
    controls.addEventListener('click', refresh);
    open.addEventListener('focus', refresh);
    fluid.setMode('draw');
    refresh();
  }
  sizeLatencyCanvas(); fitMain(); theme();
  if (!stage.ok) { $('hint3').hidden = false; $('hint3').textContent = 'This browser has no WebGL2: the surface cannot be drawn here.'; }
  if (typeof window !== 'undefined' && stage.warm) {
    setTimeout(() => {
      if (!shown3() && page.view.m && !playCtrl.getPlay() && !disc.moving() && !disc.holding() && !page.hand.glide && !activeAllPtrs.size) {
        // Stage setup queries GL synchronously. Don't make it wait behind
        // the initial pattern's driver work on a cold cache.
        shaderCompile.whenIdle().then(() => later('stage3.warm', () => {
          if (!shown3() && page.view.m && !playCtrl.getPlay() && !disc.moving() && !disc.holding() && !page.hand.glide && !activeAllPtrs.size) stage.warm();
        }, 2));
      }
    }, 650);
  }
};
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
