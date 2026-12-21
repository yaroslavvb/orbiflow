import './frame-clock.js'; // first: full-rate requestAnimationFrame inside spacesheep's frame on WebKit, before any tap
// page.js — Orbiflow: interactive 2D orbifold flow, tilings, 3D surfaces, unfolding, and pairs of pants.
//
// The model (model.js) is the surface and its cuts; the figure (figure.js, gl3.js) shows how the pieces hang
// together and comes apart at a cut; the pattern (pattern.js, disc.js) is the surface's own chainmail, which no cut
// and no slider breaks. A feature is chosen by a tap in either picture; the last two chosen are what Cut carves off.

import { loop, request, later, pictureDue } from './loop.js';
import { requestFrame, cancelFrame } from './ahead.js';
import { perf } from './perf.js';
import { getFlags, onFlagsChange, defineFlag, flag } from './flags.js';
import { getKnobs, onKnobsChange } from './knobs.js';
import { makeModel, parseSignature, cutsOf, piecesOf, preview, doCut, doJoin, pan, shift, fence, recentre, forgetCam, refresh, refreshView, encode, decode, viewToken, endTokens, featuresOf, sigOf, sigText, cuspDepth, CUSP_DEPTH_MAX, CUSP_DEPTH_MAX_UHP, funnelDepth, FUNNEL_DEPTH_MAX, placed, COLORS } from './model.js';
import { scene, playableNearH, pick, setSceneDefer } from './pattern.js';
import { CELL_PRINTS } from './prints.js';
import { hasPants } from './pants-cuts.js';
import { subtilingName } from './subtiling.js';
import { sizesFor, cornerSizes, placesFor, polysFor, figuresFor, cornerFigure, retie, kaleidoPolys, CORNER_SIZE } from './commas.js';
import { MOTIFS, isMotif, usesScrollLayout, takesTc } from './motifs.js';
import { build, planCut, planJoin, retarget, layoutToken, layoutFrom, pose } from './figure.js';
import { createStage3 } from './gl3.js';
import { parseHexRgb } from './gl-math.js';
import { createDisc } from './disc.js';
import { createFluidLoop } from './fluid-loop.js';
import { CHARTS_OFFERED, CHARTS_MORE, isHypChart, chartOf, uhpBorelMotion, toUhp, chartGeom, chartZoomMin, chartZoomMax, isRadialChart, uhpAnchorZoom, bandMotion, toBand, defaultUhpAngle } from './chart.js';
import {
  DEEP_ENTER_LOG_Z, DEEP_EXIT_LOG_Z, safeLinearZoom,
  enterDeepFromChart, exitDeepToChart, stepDeepZoom, maybePushCheckpoint,
} from './hyp-deep-zoom.js';
import { toBandView, standOnBand, bandDepthOf, bandLineOf, bandLines, heldLevel, levelLineIs, nearerWayUp, layPart } from './band-line.js';
import { SPHERE_CHARTS, sphereSubtype, normSphereChart, sphereChartOf } from './sphere-chart.js';
import { EUCLID_CHARTS, EUCLID_RING_COPIES, ringCopies, ringPeriodOf, euclidSubtype, defaultEuclidChart, normEuclidChart, nextEuclidChart, euclidChartOf, defaultRiemannView, stepRiemannView, spinRiemannView, euclidChartGeom } from './euclid-chart.js';
import { JETS_VISCOSITY } from './viscosity.js';
import { apply, mul, inv, frameToward, dist, fromDisc, footOn, pointOn, rot, tidy, turnOf, unitPt, straightStep, partStep, turnAbout, horoDist, horoFoot, slide as hypSlide, ORIGIN } from './hyp.js';
import { keyOf, cusped, funnelAt, funnelled, areaOfState } from './tree.js';
import { isIosThirdPartyWebKit, createIos120HzController } from './vendor/motion/ios-120hz.js';
import { createMotionPacer, parseMotionConfig, so21StepToPSU } from './vendor/motion/motion-60hz.js';
import { parseSoftSizes, setSoftSizes } from './exposure.js';
import { psuMul } from './vendor/psu.js';
import { modelOfEuclid, rosetteStreams, ROSETTE_CELL, ROSETTE_VIEW, ROSETTE_WHOLE, ROSETTE_ZOOM_MIN, rosetteLocked, rosetteWhole, rosetteTurn, rosetteShare } from './euclidean.js';
import { stepSphere, panPeirce } from './sphere.js';
import { describe, legendOf } from './describe.js';
import { createAbout } from './about.js';
import { CARDS, sigOfCard } from './cards.js';
import { patchOf } from './zipword.js';
import { createZipView, stepCountOf } from './zipview.js';
import { createUnfoldView } from './unfoldview.js';
import { gatherOf } from './unfold-gather.js';
import { canUnfold } from './unfold.js';
import { hypUnfoldKey } from './unfold-hyp.js';
import { sphUnfoldKey } from './unfold-sph.js';
import { openUnfoldKey } from './unfold-open.js';
import { tcSigOf, tcAddressText, baseFluidDomain, scrollLayoutDomain, domainShapeKey, picToDomMatrix, tcPlanOn, picToPieceRaw } from './fluid-domain.js';
import { tcGet, tcSet, tcClear, tcParse, tcListen, tcSetLiveTest, tcUid, tcInfo } from './tc-store.js';
import { scrollFrameAfter, scrollToPiece } from './scroll-frame.js';
import { tcGroup, tcGens } from './tc-kernel.js';
import { describeIso, invIso, mul3 } from './tc-group.js';
import { parseToplineParam } from './page-meter.js';
import { createTcDialog, tcKeyOff } from './tc-ui.js';
import { createTcOverlay } from './tc-over.js';
import { createClocksView } from './clocks-view.js';
import { createDrawView } from './draw-view.js';
import { createDrawUi } from './draw-ui.js';
import { marked } from './marks.js';
import { toyOf, withoutToy } from './toy.js';
import { catalogAxis } from './uhp-axis.js';
import { PLAY, createPlayController, isoTargetOf } from './play-controller.js';
import { createViewsUI, createFunnelAim, AIM, aimedStep, funnelDragStep, isAimedModel, nextChart, nextSphereChart } from './page-views.js';
import { createSceneHelper, WEAVE } from './page-scene.js';
import { createCardsUI, escHtml } from './page-cards.js';
import { fullAddress as buildFullAddress, lookOf as parseLookOf } from './page-address.js';
import { createPaneBridge } from './page-pane.js';
import { createPageFidelity } from './page-fidelity.js';
import { createPageLoop } from './page-loop.js';
import { createViewportChrome, installSigFieldAndPad, createCatalogAndBook, installPathPop, installCentrePop, installViewPop, createPrintMenuUI, installPenHover, installPageInputListeners, holdOpens } from './page-ui-input.js';
import { findSpecialTarget, specialPointsOf } from './centre-pop.js';
import { RADIAL_RANGE, RADIAL_SNAP, radialParam, radialStartNow, setRadialParam, startRadialParams } from './radial-chart.js';
import { radialViewDraws } from './plan-views.js';
import { printedShape } from './printed-shapes.js';
import { createSurfaceViews } from './page-surface-views.js';
import { createGuestKinds } from './page-guest-kinds.js';
import { installPageApi } from './page-api.js';
import { shaderCompile } from './shader-compile.js';
import { createShaderProgressUI, firstBusy } from './shader-progress-ui.js';
import { createPageState } from './page-state.js';

// The page's state: six records (page-state.js), made here and handed whole to the parts.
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
const same = (a, b) => keyOf(a) === keyOf(b);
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
let sub3Html = null, statusHtml = null, statusTone = '', statusAuto = '', cutBtnFlash = false;

function ensureGeoFresh() {
  if (!page.view.geoStale) return;
  page.view.geoStale = false;
  if (page.view.m && page.view.m.kind === 'H') {
    const oldPicToDom = fluid ? fluid.captureOldPicToDom() : null;
    refresh(page.view.m);
    holdBand();
    if ((fluidy() || (fluid && fluid.hasDomain())) && fluid) fluid.ensureDomain(true, oldPicToDom);
  }
}
function ensureLayoutFresh() {
  if (!page.figure.layoutStale || !page.view.m || !page.figure.L) return;
  page.figure.layoutStale = false;
  page.figure.L = retarget(page.figure.L, viewOf());
  page.figure.now3 = page.figure.L;
}

const sub3El = $('sub3'), statusEl = $('status'), cutBtnEl = $('cut'), cutBtn2El = $('cut2');
// (the hyperbolic picture's own motion since the Clocks last looked: clocks-view.js tells by it which copy of one
// frame is which copy of a later one, whatever tile the picture has been stood on in between. `serial` counts the
// times the picture was stood anew, with no motion to say where it went.)
const clocksCam = { M: [1, 0, 0, 0, 1, 0, 0, 0, 1], serial: 0 };
const clocksCamAnew = () => { clocksCam.M = [1, 0, 0, 0, 1, 0, 0, 0, 1]; clocksCam.serial++; };
let playRide = null;
const PAT_ZOOM_MIN = 0.35, PAT_ZOOM_MAX = 8.0, PAT_ZOOM_MAX_H = Infinity;
const patZoomMax = (kind = (page.view.m ? page.view.m.kind : 'H')) => (kind === 'H' ? Math.min(PAT_ZOOM_MAX_H, chartZoomMax(page.view.chartKind)) : (kind === 'E' && typeof activeEuclidChart === 'function' && activeEuclidChart() === 'ring' ? 3.2 : PAT_ZOOM_MAX));
const clampPatZoom = (z, kind) => (Number.isFinite(z) && z > 0 ? Math.max(PAT_ZOOM_MIN, Math.min(patZoomMax(kind), z)) : 1);
const paintingTorus = () => print.torusMode === 'paint';
const patternNeeded = () => shown2() || paintingTorus() || print.torusMode === 'tiled';
const renderChart = () => paintingTorus() ? (page.view.m.kind === 'H' ? 'disc' : 'plane') : activeChart();
const renderFlatChart = () => paintingTorus() ? 'plane' : activeEuclidChart();
const renderMarks = () => !paintingTorus() && marksOn();
const renderZoom = () => paintingTorus() ? disc.zoom : page.view.patZoom;
const isTypingTarget = (el) => !!(el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable));
const unslide = () => { if (page.hand.farCut !== null) { page.hand.farCut = null; sayAnew(); } };

const print = {
  torusMode: '', unpainted: false,
  get surfacePrint() { return this.torusMode === 'plane' ? 'plane' : this.torusMode && this.kind; },
  kind: 'chain', theta: [], size: [], shift: [], polys: [], under: null, corner: [], cornerUnder: null, cornerSize: [],
  // (the Pants layer's cut: 'own', the surface's, or one of its ready-made cuts by name. pants-cuts.js. Owned by the
  // slider "Cut" in the list of prints; set by an address's `cut`, and back to 'own' when another surface is opened.)
  cut: 'own',
};
const PRINTS = ['chain', 'commas', ...MOTIFS, 'weave', 'kagome', ...CELL_PRINTS, 'quotient', 'pants', 'fluid', 'jets', 'waves', 'clocks', 'draw'];
/**
 * The Pants layer (`pants-print.js`; his typed ask of Sat 19 Dec 2026: "Add the pairs of pants view from Klein's
 * surface, and also add extra control (similar to how jets have a control) to let me choose between different pairs
 * of pants"): every pair of pants in a colour of its own, its cuts as bold lines. It is listed where a surface has
 * pairs of pants: the hyperbolic ones that are no bare tube, and the flat ones a cut parts in two, 2222, ∗2222 and
 * 2∗22 (pants-cuts.js, hasPants; his note of the same evening: "why don't I have this view showing up for *2222?").
 */
// (The Geodesics print, travellers along straight lines from every feature on the Jets' engine, came on Wed 9 Dec
// 2026 and left the page on Fri 11 Dec: his note of 12:09, "I can get rid of the geodesics. Geodesics looks kind of
// weird", then his word that afternoon, "remove geodesics". An address that still names it opens the surface's own
// print, as any print the page does not know.)
/**
 * The Ripples print (`waves.js`; his note of Wed 9 Dec 2026, 09:14). Links still open it as `waves` after its removal from the menu.
 * `ripples` is an older print's (prints.js: rings about every feature, drawn still), which left the list on 2 Dec
 * and which an address still opens. It has the Jets' place on the page (the marks over it, the picture's own
 * motion) and a renderer of its own (`waves-gl.js`), with marks on by default.
 */
const isWavesPrint = (kind) => kind === 'waves';
/**
 * The Clocks print (`clocks.js`; his note of Fri 11 Dec 2026): a scroll in every copy of the surface's piece, filling
 * and emptying once a period, drawn on a canvas of its own (`clocks-view.js`). The pane lays nothing under it but
 * its marks. It takes an assignment of "Time + Color", as the Jets do, and has it exactly.
 */
const isClocksPrint = (kind) => kind === 'clocks';
/**
 * The Draw print (`draw-view.js`, `draw-ui.js`; his note of Sat 12 Dec 2026, 19:51, and his typed ask of 21:20): what
 * he draws on the picture, in every copy of the surface's piece, with things that move by themselves (a wheel, a
 * cannon, a pulse). On a canvas of its own under the marks, as the Clocks are (motifs.js, usesScrollLayout), and it
 * takes an assignment of "Time + Color" as they do: a copy shows a thing in the colour the assignment carries its
 * colour to, as the home copy had it that copy's part of the period earlier.
 */
const isDrawPrint = (kind) => kind === 'draw';
const jetsLike = (kind) => kind === 'jets' || isWavesPrint(kind);
const enginePrint = (kind) => (isWavesPrint(kind) ? 'jets' : kind);
// Figures fitted to individual features. Scrolls now uses the Clocks layout.
const figured = (kind) => kind === 'commas' || (isMotif(kind) && !usesScrollLayout(kind));
const styleOf = (kind = print.kind) => (isMotif(kind) && figured(kind) ? kind : 'commas');
const FIGURE_PRINT = MOTIFS[0];
const isWoven = (kind) => kind === 'weave' || kind === 'kagome';
const entryOf = (kind) => (kind === 'kagome' ? 'weave' : kind === 'commas' ? 'drops' : kind);
const isFrieze = (model) => !!model && model.kind === 'E' && !!model.st && !!model.st.frieze;
const isRosette = (model) => !!model && model.kind === 'E' && !!model.st && !!model.st.rosette;
const patZoomMin = () => (isRosette(page.view.m) ? Math.max(PAT_ZOOM_MIN, ROSETTE_ZOOM_MIN) : page.view.m && page.view.m.kind === 'H' ? Math.max(PAT_ZOOM_MIN, chartZoomMin(page.view.chartKind)) : PAT_ZOOM_MIN);
const lockedRosette = () => isRosette(page.view.m) && activeEuclidChart() === 'plane' && rosetteLocked(page.view.m.st.rosette);
const ROSETTE_GRIP_PX = 28;
const rosettePoint = () => { const c = 0.5 * ROSETTE_CELL, V = page.view.m.st.view; return [V[0] * c + V[1] * c + V[2], V[3] * c + V[4] * c + V[5], 1]; };
function handFlat() {
  const h = disc && disc.hand ? disc.hand() : null, at = h ? disc.toPoint(h.x, h.y) : null;
  return at && disc.scaleE > 0 ? { x: at.z[0], y: at.z[1], r: h.r / disc.scaleE } : null;
}
const rosetteFlows = (model) => isRosette(model) && rosetteStreams(model.st.rosette);
const defaultPrintOf = (model) => (isRosette(model) ? (rosetteFlows(model) ? 'jets' : FIGURE_PRINT) : isFrieze(model) ? FIGURE_PRINT : 'chain');
// (the Clocks stand on a rosette that has the fluid's piece, a scroll in each of its wedges: tc-kernel.js, tcGroup.
// One of more than twelve symmetries has no such piece, and the Clocks would be a choice that draws nothing.)
const noPrintOn = (model, kind) => (kind === 'pants' && !hasPants(model)) || (isRosette(model) && kind !== 'scrolls' && !isDrawPrint(kind) &&
  !figured(kind) && (!(kind === 'fluid' || jetsLike(kind) || isClocksPrint(kind)) || !rosetteFlows(model)));
const HOME_PRINT = 'jets';
const SURFACE_PRINT = 'quotient';
const HOME_HASH = 'k=*642&p=k0-k1-k2&c=&tc=c2.0.0.1_t2.0.0.1';
const FN_PRINT = 'pebbles';
page.choice.printWant = HOME_PRINT;
const canUseFnPrint = (model) => !!model && model.kind !== 'B' && !noPrintOn(model, FN_PRINT) && !(isFrieze(model) && poorOnFrieze(FN_PRINT));
const poorOnFrieze = (kind) => !figured(kind) && kind !== 'fluid' && !jetsLike(kind) && !usesScrollLayout(kind);
const strandy = () => !figured(print.kind) && print.kind !== 'weave' && print.kind !== 'kagome' && print.kind !== 'fluid' && !jetsLike(print.kind) && !usesScrollLayout(print.kind);
const fluidy = () => print.kind === 'fluid' || jetsLike(print.kind);
// (the Pants open without the group's marks, as the Jets do: a handle's waist is one of the layer's own cuts, and its
// mark is a second line of another colour along it, on some of the cuts and not on the others)
const marksDefault = () => !((print.kind === 'jets' && !!(fluid && fluid.hasDomain())) || print.kind === 'pants');
const marksOn = () => (page.choice.marksHis === null ? marksDefault() : page.choice.marksHis);
const woven = () => print.kind === 'weave' || print.kind === 'kagome';

const viewOf = () => ({ orders: page.view.m.st.orders, pieces: piecesOf(page.view.m), cuts: cutsOf(page.view.m) });
const cutNo = (id) => { const i = cutsOf(page.view.m).findIndex((c) => c.id === id); return i < 0 ? '' : String(i + 1); };
const isFeat = (e) => page.view.featAt.has(keyOf(e));
const label = (e) => (isFeat(e) ? page.view.featAt.get(keyOf(e)).name : 'cut ' + cutNo(e.c));
const across = (ps, i, e) => (e.s !== undefined ? -1 : ps.findIndex((q, k) => k !== i && (q.ends || []).some((x) => x.c === e.c && x.s === undefined)));
const isFixedCut = (c) => !!(c && (c.o !== undefined || c.mir !== undefined || c.crown !== undefined || c.cross !== undefined || c.arc !== undefined || c.halfFunnel !== undefined || c.elementary || c.twoCrown || c.fixed));

function carvedSide(id) {
  const c = cutsOf(page.view.m).find((q) => q.id === id);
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
  getProgramme: () => (isWavesPrint(print.kind) ? 'waves' : 'jets'),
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
    if (isDrawPrint(print.kind)) { if (sl) sl.recordAction('draw'); drawUi.onPaintStart(at, pointerId, localXY, t, ev); return; }
    if (sl) sl.recordAction('paint');
    fluid.onPaintStart(at, pointerId, localXY, t);
  },
  onPaintMove: (fromPt, toPt, pointerId, localXY, t, ev) => (isDrawPrint(print.kind) ? drawUi.onPaintMove(fromPt, toPt, pointerId, localXY, t, ev) : fluid.onPaintMove(fromPt, toPt, pointerId, localXY, t)),
  onPaintEnd: (pointerId, wasTap, pt, unit, screenXY, ev) => (isDrawPrint(print.kind) ? drawUi.onPaintEnd(pointerId, wasTap, pt, unit, screenXY, ev) : fluid.onPaintEnd(pointerId, wasTap, pt, unit, screenXY)),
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
  getPrint: () => print,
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
let pageLoop = null, clocksView = null;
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
  getPrint: () => print,
  getDisc: () => disc,
  getFluid: () => fluid,
  isDrawPainting: () => isDrawPrint(print.kind) && drawUi.isPainting(),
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
  getUnfView: () => unfView,
  getZipView: () => zipView,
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
function openAxis(saved = false) {
  page.view.zoomAxis = page.view.chartKind === 'uhp' && page.view.m?.kind === 'H' ? catalogAxis(page.view.m, page.view.uhpAngle, saved) : null;
}
page.view.chartKind = chartOf(initHref); page.view.sphereChart = sphereChartOf(initHref);
const activeSphereChart = () => {
  const sub = page.view.m && page.view.m.kind === 'S' ? sphereSubtype(page.view.m) : null;
  if (sub === 'centro' && page.view.sphereChart === 'lambert') return 'projdisc';
  if (sub === 'noncentro' && page.view.sphereChart === 'projdisc') return 'lambert';
  return page.view.sphereChart;
};
const opensIn = (sub) => defaultEuclidChart(sub);
const flatChartOf = (text, sub) => euclidChartOf(text, sub);
page.view.wallpaperChart = flatChartOf(initHref, 'wallpaper'); page.view.friezeChart = flatChartOf(initHref, 'frieze'); page.view.rosetteChart = flatChartOf(initHref, 'rosette');
const activeEuclidChart = () => { const sub = euclidSubtype(page.view.m); return sub === 'rosette' ? page.view.rosetteChart : sub === 'frieze' ? page.view.friezeChart : page.view.wallpaperChart; };
const setActiveEuclidChart = (c) => {
  const sub = euclidSubtype(page.view.m) || 'wallpaper', nc = normEuclidChart(c, sub);
  if (sub === 'rosette') page.view.rosetteChart = nc; else if (sub === 'frieze') page.view.friezeChart = nc; else page.view.wallpaperChart = nc;
  return nc;
};
page.view.riemannView = defaultRiemannView('wallpaper');
const activeChart = () => (page.view.m && page.view.m.kind === 'S' ? activeSphereChart() : page.view.m && page.view.m.kind === 'E' ? activeEuclidChart() : page.view.chartKind);
const activeRingCopies = () => {
  if (!page.view.m || page.view.m.kind !== 'E' || !isFrieze(page.view.m)) return EUCLID_RING_COPIES;
  if (!takesTc(print.kind)) return EUCLID_RING_COPIES;
  const d = tcFluidDomain();
  if (d) return ringCopies(ringPeriodOf(d));
  const base = tcBase();
  const plan = base ? clocksPlan(page.view.m, base) : null;
  return ringCopies(ringPeriodOf(plan));
};
const syncRingCopies = () => {
  const copies = activeRingCopies();
  if (disc.setRingCopies) disc.setRingCopies(copies);
  return copies;
};
const activeEuclidGeom = () => {
  const box = disc.rect();
  const copies = syncRingCopies();
  return euclidChartGeom(activeEuclidChart(), box && box.width > 0 ? box.width : 400, box && box.height > 0 ? box.height : 400, {
    subtype: euclidSubtype(page.view.m) || 'wallpaper', zoom: page.view.patZoom, scaleE: disc.scaleE, cellScale: disc.cellScale, riemannView: page.view.riemannView, ringCopies: copies,
  });
};
const syncLockY = () => { disc.lockY = isFrieze(page.view.m) && activeEuclidChart() === 'plane'; };

const barEl = $('ctrl-bar');
let viewUI = null, centreUI = null, surfaceViews = null, printMenuUI = null, tcDialog = null, pathUI = null;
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
  isUnfoldOpen: () => !!(unfView && unfView.isOpen()),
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

// THE BAND (chart.js; his note of Sat 12 Dec 2026, 22:03). The picture stands on it by a line of the surface
// (band-line.js): level, and bandDepth under the middle of the picture, 0 as it opens. bandLost: something else than a
// hand has moved the picture, and where the line lies is looked up when it is next wanted. bandIs: which line of the
// surface it is, asked as a slider is taken; undefined: not asked yet.
const onBand = () => !!page.view.m && page.view.m.kind === 'H' && page.view.chartKind === 'band';
const bandNow = () => { if (page.view.bandLost) { page.view.bandLost = false; page.view.bandIs = undefined; const go = playCtrl.getPlay(); page.view.bandDepth = go && go.kind === 'go' && !(go.len > 0) ? 0 : bandDepthOf(page.view.m); } return page.view.bandDepth; };
/** For the checks: which line it is, the repeat along it, how far the middle is above it, and how far the nearest line of its kind lies off the place that says (0: it is there). */
function bandState() {
  if (!onBand()) return null;
  const depth = bandNow(), want = [0, Math.cosh(depth), -Math.sinh(depth)], lines = bandLines(page.view.m), l = bandLineOf(page.view.m);
  const off = Math.min(...lines.concat(lines.loops || []).map((q) => Math.min(...[1, -1].map((s) => Math.max(...want.map((v, i) => Math.abs(s * q.n[i] - v)))))));
  return { kind: l.kind, len: lines.length ? lines[0].len : 0, depth, off: lines.length ? off : 0 };
}
/** Stand the picture on the band's line: the copy of it that is nearest, level across the middle. */
function openBand() {
  const S = onBand() ? toBandView(page.view.m) : null;
  if (S) moveStep({ S }, 0, true, true);
  page.view.bandDepth = 0; page.view.bandLost = false; page.view.bandIs = undefined;
}
/** A slider has changed the surface: its line stays where it lay. */
function holdBand() {
  if (!onBand()) return;
  const S = heldLevel(page.view.m, bandNow(), page.view.bandIs || null);
  if (S) moveStep({ S, depthAt: () => page.view.bandDepth }, 0, true, true);
}
/**
 * Leaving the band for another chart. On the band the picture is turned so that its line lies level; every other chart has
 * a rule of its own for how a picture stands that has been moved from its opening place, and the picture is turned about
 * its middle to stand so ("the picture is never left turned"): as one slide from home leaves it on the disc, with the same
 * point of the rim up where home has a point up (an aimed surface, the half-plane).
 */
function leaveBand(kind) {
  if (!onBand()) return;
  const up = kind === 'uhp' && cusped(page.view.m.st) ? defaultUhpAngle(page.view.m) : 0;
  let a = -turnOf(page.view.gone);
  if (kind === 'uhp' || isAimedModel(page.view.m)) { const X = apply(page.view.gone, [Math.sin(up), Math.cos(up), 1]); a = Math.PI / 2 - up - Math.atan2(X[1], X[0]); }
  if (Number.isFinite(a) && Math.abs(Math.sin(a / 2)) > 1e-9) moveStep({ S: rot(a) }, 0, true, true);
}

/**
 * A radial view's own number is set (the view's card): how far its rim is, or how far the soft disc is pulled back. The
 * picture is another from then on: the scene, the ink's place in it and the address follow.
 */
function setChartParam(v) {
  if (!page.view.m || page.view.m.kind !== 'H' || !isRadialChart(page.view.chartKind)) return;
  const was = radialParam(page.view.chartKind), now = setRadialParam(page.view.chartKind, v);
  if (now === was) return;
  fidelity.suppress(450);
  page.view.moves++;
  page.pane.scStale = true; page.pane.dirty2 = true;
  if (fluid) fluid.markDirty();
  page.view.movedAt = performance.now();
  request();
  address();
}

/**
 * Which prints a radial view draws is the plan's to say (plan-views.js, radialViewDraws). Under the others such a view
 * is gray in the view's card, with these words.
 */
const RADIAL_WHY = 'Not with this print';

function setChart(kind, quiet = false) {
  const isSphere = SPHERE_CHARTS.includes(kind), isHyp = isHypChart(kind), isEuclid = EUCLID_CHARTS.includes(kind);
  if (!isSphere && !isHyp && !isEuclid) return;
  if (isHyp && isRadialChart(kind) && page.view.m && page.view.m.kind === 'H' && !radialViewDraws(print.kind)) return;
  fidelity.suppress(450);
  pageFidelity.resetFidelityZoom(page.view.patZoom || 1);
  const sub = isEuclid ? (euclidSubtype(page.view.m) || 'wallpaper') : null;
  const sSub = isSphere && page.view.m && page.view.m.kind === 'S' ? sphereSubtype(page.view.m) : null;
  const nc = isSphere ? normSphereChart(kind, sSub) : isEuclid ? normEuclidChart(kind, sub) : kind;
  const changed = isSphere ? nc !== activeSphereChart() : isEuclid ? nc !== activeEuclidChart() : kind !== page.view.chartKind;
  const keepGo = quiet ? null : playCtrl.asked();
  const upWas = aimTilt(), sure = !!page.view.m && aims() && aim.top && !aim.loose;
  if (isSphere) {
    page.view.sphereChart = nc;
    disc.setChart(nc);
    if (page.view.m && page.view.m.kind === 'S') disc.setPeircePan(page.view.m.st.peircePan);
  } else if (isEuclid) {
    setActiveEuclidChart(nc);
    if (page.view.riemannSubtype !== sub) { page.view.riemannView = defaultRiemannView(sub); page.view.riemannSubtype = sub; }
    if (disc.setEuclidSubtype) disc.setEuclidSubtype(sub);
    syncRingCopies();
    disc.setChart(nc);
    if (disc.setRiemannView) disc.setRiemannView(page.view.riemannView);
    syncLockY();
  } else {
    const deepWas = disc.deep ? disc.deep() : null;
    if (changed && deepWas) {
      const boxS = disc.rect();
      const ex = exitDeepToChart({ ...deepWas, logZ: Math.min(deepWas.logZ, Math.log(16)) }, boxS.width, boxS.height, disc.RpxBase(), disc.SBase());
      disc.setDeep(null);
      if (page.view.m && page.view.m.kind === 'H') { applyDeepShift(ex.T_exit); forgetCam(page.view.m); }
      page.view.patLogZoom = ex.logZ; page.view.patZoom = safeLinearZoom(page.view.patLogZoom);
      if (disc.setZoom) disc.setZoom(page.view.patZoom);
    }
    if (changed && page.view.chartKind === 'band') leaveBand(kind);
    page.view.chartKind = kind;
    if (page.view.patZoom < patZoomMin()) { setZoom(patZoomMin(), true); pageFidelity.resetFidelityZoom(page.view.patZoom); }
    if (page.view.patZoom > patZoomMax('H')) { setZoom(patZoomMax('H'), true); pageFidelity.resetFidelityZoom(page.view.patZoom); }
    if (kind !== 'uhp' && page.view.m && page.view.m.kind === 'H') {
      for (let k = 0; k < 3; k++) {
        const C = fence(page.view.m);
        if (!C) break;
        if (Array.isArray(C)) { page.view.gone = tidy(mul(C, page.view.gone)); clocksCam.M = mul(C, clocksCam.M); }
        settleAll();
      }
      forgetCam(page.view.m);
    }
    page.view.uhpAngle = page.view.m && page.view.m.kind === 'H' ? (sure && kind === 'uhp' && upWas === 0 ? 0 : uhpAngleFor(page.view.m, page.view.chartKind)) : 0;
    if (changed) openAxis();
    disc.setChart(page.view.chartKind, page.view.uhpAngle);
    if (changed) openBand();
  }
  if (changed && disc.setViewOffset) disc.setViewOffset(0, 0);
  syncChartUI();
  syncGo();
  if (!isSphere && !isEuclid && page.view.m && page.view.m.kind === 'H' && unfView && unfView.isOpen()) unfView.setChart(page.view.chartKind);
  if (page.view.m) { if (aimTilt() !== upWas) { aim.top = aim.bot = false; } aimNow(true); }
  if (!changed && quiet) return;
  endStreak();
  governor.resetWindow();
  governor.suppressMotionAdaptation(1500);
  pageLoop.invalidateBareFluidRimKey();
  page.hand.glide = null;
  if (keepGo) playCtrl.clearPlay(); else stopPlay();
  unslide(); page.hand.probedSlideId = null; page.pane.tagsSeeded = false; disc.stop(); disc.resetNames();
  page.view.home = ORIGIN.slice();
  if (!isSphere && !isEuclid && page.view.m && page.view.m.kind === 'H') paneBuild(false, true);
  if (isSphere && page.view.m && page.view.m.kind === 'S') say();
  fluid.markDirty();
  page.pane.dirty2 = true;
  if (!(keepGo && playCtrl.takeUp(keepGo))) { request(); if (!quiet) address(); }
  const skipLog = pageFidelity.getSkipLog();
  if (skipLog) skipLog.onViewChange('chart');
  if (typeof fidelity.resetMetrics === 'function') fidelity.resetMetrics();
  markViewSwitch();
}
const stepView = () => setChart(page.view.m && page.view.m.kind === 'S' ? nextSphereChart(activeSphereChart(), sphereSubtype(page.view.m)) : page.view.m && page.view.m.kind === 'E' ? nextEuclidChart(activeEuclidChart(), euclidSubtype(page.view.m)) : page.view.m && page.view.m.kind === 'H' && unfView && unfView.isOpen() ? (page.view.chartKind === 'klein' ? 'disc' : 'klein') : nextChart(page.view.chartKind));

const workEl = $('work'), slotMain = $('slot-main'), slotSmall = $('slot-small'), stage3El = $('c3').parentElement;
const wideMq = workEl && typeof window.matchMedia === 'function' ? window.matchMedia('(min-width: 900px)') : null;
const shortSideMq = workEl && typeof window.matchMedia === 'function' ? window.matchMedia('(min-width: 640px) and (min-aspect-ratio: 5/4) and (pointer: coarse) and (max-height: 560px)') : null;
const shortSide = () => !!shortSideMq && shortSideMq.matches && !document.documentElement.classList.contains('toy');
page.layout.decomposing = !workEl;
const decBtn = $('dec'), infoBtn = $('info-btn');
/** What the scissors say on a surface that has nothing to cut and nothing to adjust (say() grays them there). */
const RIGID_SAYS = 'No adjustable parameters';
let decTitle = null;
/** The scissors are off, to a reader of the screen, where a press would open nothing: on such a surface, while they
 *  are not on. (Scissors that are on can always be put away.) */
const syncDecOff = () => {
  if (!decBtn) return;
  const off = String(decBtn.dataset.none === '1' && !page.layout.decomposing);
  if (decBtn.getAttribute('aria-disabled') !== off) decBtn.setAttribute('aria-disabled', off);
};
let about = null;
let sigFieldCtrl = null;
const infoUp = () => !!(about && about.isOpen());
const both = () => !workEl || !wideMq || (wideMq.matches && page.layout.decomposing && !shortSide());
const shown2 = () => both() || page.layout.mainTab === 'pattern';
const shown3 = () => both() || page.layout.mainTab === 'surface';
const defaultTabOf = (model) => (model && model.kind === 'B' ? 'surface' : 'pattern');
/** The famous orbifolds' sheet lies over the pattern, as it does on a phone: a strip at its edge is no sight of it.
 *  (The ⓘ's card lets the pattern through, by his word of Sat 5 Dec 2026, 23:40, and hides nothing.) */
function bookOver() {
  const d = $('famous');
  if (!d || !d.open) return false;
  const p = stage2.getBoundingClientRect(), s = d.firstElementChild.getBoundingClientRect();
  const w = Math.min(p.right, s.right) - Math.max(p.left, s.left), h = Math.min(p.bottom, s.bottom) - Math.max(p.top, s.top);
  return w > 0 && h > 0 && w * h > 0.9 * p.width * p.height;
}
function surfaceForBad() {
  if (!page.view.m || page.view.m.kind !== 'B' || page.layout.mainTab !== 'pattern') return;
  setMain('surface'); page.layout.tabForBad = true;
}

let zipView = null, unfView = null;
function hushed(fn) { page.figure.addrQuiet++; try { fn(); } finally { page.figure.addrQuiet--; } }
function closeGuests() {
  hushed(() => {
    if (zipView && zipView.isOpen()) zipView.close({ focus: false });
    if (unfView && unfView.isOpen()) unfView.close({ focus: false });
  });
}
function guestStage(quiet) {
  if (page.layout.decomposing) { setDecompose(false, quiet); if (quiet && page.choice.sel.length) { page.choice.sel = []; page.choice.pv = null; page.choice.active = null; } }
  if (page.layout.mainTab !== 'surface') setMain('surface', quiet);
}

const invalidateLayouts = () => { disc.invalidateSize(); disc.invalidateRect(); stage.invalidateRect(); fluid.invalidateSize(); };
const redrawAll = () => { fluid.markDirty(); page.pane.dirty2 = page.pane.dirty3 = true; request(); };
const onMq = (el, fn) => { if (el) (el.addEventListener ? el.addEventListener('change', fn) : el.addListener?.(fn)); };

/** The pattern's target (the key that centres it: a round arrow until Thu 17 Dec 2026, when his note of 11:48 asked for
 *  an icon that "represent[s] centering") stands in the row of keys; with both pictures up it stands on the pattern, as the figure's
 *  stands on the figure: the two, equal and one over the other, could not be told apart there. */
const resetEl = $('reset2'), patKeysEl = $('pat-keys');
function standReset() {
  const on = !!workEl && both(), home = on ? stage2 : patKeysEl;
  if (!resetEl || !home || resetEl.parentElement === home) return;
  const held = document.activeElement === resetEl;
  home.append(resetEl);
  resetEl.classList.toggle('on-stage', on); resetEl.classList.toggle('bar-key', !on);
  if (held) resetEl.focus({ preventScroll: true });
}

function setMain(tab, quiet = false) {
  ensureGeoFresh();
  if (!workEl || (tab !== 'pattern' && tab !== 'surface')) return;
  page.layout.tabForBad = false;
  if (tab !== 'surface') closeGuests();
  if (tab === 'surface') { closePrintMenu(false); if (!both()) { closeViewsNote(false); tcDialog.close(false); } }
  const prevTab = page.layout.mainTab;
  const big = tab === 'pattern' ? stage2 : stage3El, small = tab === 'pattern' ? stage3El : stage2;
  const changed = tab !== page.layout.mainTab || big.parentElement !== slotMain;
  page.layout.mainTab = tab;
  if (tab === 'pattern') print.unpainted = false;
  if (big.parentElement !== slotMain) { slotSmall.append(small); slotMain.append(big); }
  if (cutBtnEl.parentElement !== big) big.prepend(cutBtnEl);
  workEl.dataset.main = tab;
  if (barEl) barEl.dataset.main = tab;
  for (const b of document.querySelectorAll('.tab')) { const on = b.dataset.tab === tab; b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1; }
  slotMain.setAttribute('aria-labelledby', 'tab-' + tab);
  syncTorus();
  rowKeys();
  if (!changed) return;
  const skipLog = pageFidelity.getSkipLog();
  if (skipLog && !quiet) { skipLog.onViewChange('tab'); skipLog.recordEvent('tab', { from: prevTab, to: tab }); }
  endStreak();
  fidelity.suppress(450, { keepBlankWatch: true });
  governor.suppressMotionAdaptation(1200);
  governor.resetWindow();
  if (!shown3()) stage.stop();
  invalidateLayouts();
  if (shown2() && paneBridge.stale) { paneBridge.stale = false; paneBuild(false, true); }
  playCtrl.sightChanged();                                        // (Play waits while the pattern is away, and goes on when it is back)
  redrawAll();
  if (!quiet) address();
}

/** The Surface alone is in front: its figure, Unfold or Zip it up. */
const figureAlone = () => !both() && page.layout.mainTab === 'surface';
/** The figure, or the patch of Zip it up, as it stands when it is opened. (Unfold is seen through the figure's camera.) */
const resetFigure = () => { if (zipView && zipView.isOpen()) zipView.resetView(); else stage.resetView(); };
/**
 * The keys beside the field are those of the picture in front, each in its one place. His words of Fri 11 Dec 2026,
 * 16:40, of the Surface: "The pattern visualization has a play, reload, and full screen. I think I should still have
 * the same, three buttons. the reload one just puts it in the standard location." So over the figure the target (then a round arrow)
 * stands where the pattern's stands and puts the figure back; the one in the figure's corner, which it was until then,
 * is there only while both pictures are up and each has its own. What Play is to do over a figure is his to say: it
 * is not there, and its place is kept, so that no key moves.
 */
const rowSays = {};
function rowKeys() {
  const keys = $('pat-keys'), back = $('reset2'), own = $('reset3'), fig = figureAlone();
  if (!keys || !back || !own) return;
  if (!rowSays.pattern) { rowSays.pattern = [back.getAttribute('aria-label'), back.title, keys.getAttribute('aria-label')]; rowSays.surface = [own.getAttribute('aria-label'), own.title, 'The surface']; }
  keys.style.display = fig ? 'inline-flex' : ''; keys.style.visibility = fig ? 'hidden' : '';
  back.style.visibility = fig ? 'visible' : '';
  const [label, title, group] = rowSays[fig ? 'surface' : 'pattern'];
  back.setAttribute('aria-label', label); back.title = title;
  if (fig) { back.removeAttribute('aria-haspopup'); back.removeAttribute('aria-expanded'); if (centreUI) centreUI.centrePop.close(false); }
  else { back.setAttribute('aria-haspopup', 'menu'); back.setAttribute('aria-expanded', String(!!(centreUI && centreUI.centrePop.isOpen()))); }
  keys.setAttribute('aria-label', group);                                    // (the keys' group, as a reader of the screen is told it)
  own.hidden = !both();
}

// (Draw's bar is told when the scissors go on or off: the page is laid out anew, and the bar has another place. Set
// once the bar exists)
let drawSync = null;
function setDecompose(on, quiet = false) {
  ensureGeoFresh();
  on = !workEl || !!on;
  const changed = on !== page.layout.decomposing;
  page.layout.decomposing = on;
  if (workEl) workEl.dataset.dec = on ? '1' : '0';
  if (barEl) barEl.dataset.dec = on ? '1' : '0';
  if (decBtn) { decBtn.setAttribute('aria-pressed', String(on)); syncDecOff(); }
  if (!changed) return;
  if (on && workEl) closeGuests();
  syncTorus(false, false);
  setToy(toyDue(), { quiet: true });
  standReset();
  fidelity.suppress(450);
  const skipLog = pageFidelity.getSkipLog();
  if (skipLog && !quiet) skipLog.recordEvent('decompose', { to: on ? 'on' : 'off' });
  if (!shown3()) stage.stop();
  if (on) stopPlay();
  page.pane.tagsSeeded = false;
  disc.resetNames();
  rowKeys();
  if (about) about.refresh();
  if (!on && !quiet && page.view.m) { flushSlide(false); page.choice.sel = []; page.choice.pv = null; page.choice.active = null; say(); syncCards(); }
  invalidateLayouts();
  if (shown2() && paneBridge.stale) { paneBridge.stale = false; paneBuild(false, true); }
  stage.setCuff(on, still || !page.figure.cuffSet);
  redrawAll();
  if (drawSync) drawSync();
  if (on && !page.choice.printExplicit && print.kind !== FN_PRINT && canUseFnPrint(page.view.m)) {
    setPrint(FN_PRINT, false, { explicit: false, quiet: true });
  }
  if (!quiet) { address(); if (on) chromeUI.reveal($('bench')); }
}

const phoneMq = typeof window.matchMedia === 'function' ? window.matchMedia('(max-width: 600px)') : null;
const toyDue = () => page.layout.toyAsked || (!!phoneMq && phoneMq.matches && page.layout.decomposing);
/**
 * The cuts' cards as tabs: one card open, the others its tabs on one line. So on the phone's compact page (toy), and
 * on every other page that has more than one cut (html.cut-tabs, page.css): his note of Fri 11 Dec 2026, 18:15, from
 * the iPad on 333333 with three cuts, "I have to scroll to select the cuts. I want the tabbed interface like it's
 * done on the phone, where I can switch between different controls". One cut is one card, as it was.
 */
const cardsAreTabs = () => page.layout.toy || page.layout.cardTabs;
function syncOpen() {
  const cards = [...$('cards').querySelectorAll('.card')];
  const want = !page.layout.toy && cards.length >= 2;
  if (want !== page.layout.cardTabs) { page.layout.cardTabs = want; rootEl.classList.toggle('cut-tabs', want); }
  let at = cards.findIndex((c) => c.dataset.cut === String(page.choice.openCut));
  if (at < 0) at = cards.length - 1;
  cards.forEach((c, i) => {
    const on = i === at, pickEl = c.querySelector('.card-pick');
    c.dataset.open = on ? '1' : '0';
    if (!pickEl.dataset.title) pickEl.dataset.title = pickEl.title;
    if (cardsAreTabs()) { pickEl.setAttribute('aria-expanded', String(on)); pickEl.title = on ? pickEl.dataset.title : `${pickEl.getAttribute('aria-label') || 'Cut ' + (i + 1)}. Open it: its Length${c.querySelectorAll('.row').length > 1 ? ' and its Twist' : ''}`; }
    else { pickEl.removeAttribute('aria-expanded'); pickEl.title = pickEl.dataset.title; }
  });
}
function setToy(on, { quiet = false } = {}) {
  on = !!workEl && !!on;
  if (on !== page.layout.toy) {
    page.layout.toy = on;
    fidelity.suppress(450);
    rootEl.classList.toggle('toy', on);
    syncOpen();
    try { window.scrollTo(0, 0); } catch { /* nothing to scroll */ }
    invalidateLayouts();
    redrawAll();
    fitMain();
    viewsUI.placeViewsNote();                                // (a views' note that is up: a drawer no more, or one again)
  }
  if (!quiet) { try { if (toyOf(location.search) !== null) history.replaceState(null, '', location.pathname + withoutToy(location.search) + location.hash); } catch { /* ignore */ } }
  if (!quiet && page.view.m) address();
}

// (the Surface's one key for its two guests, Unfold and Zip it up, and the key on each strip that goes to the other:
// page-guest-kinds.js. Which guest he chose last is its state; what a surface has is asked here)
const unfOpenBtn = $('unf-open');
const guestKinds = createGuestKinds({
  key: unfOpenBtn, swaps: { unf: $('unf-kind'), zip: $('zip-kind') },
  can: (k) => !!page.view.m && !!workEl && (k === 'zip' ? page.figure.zipSteps > 0 : !!unfoldKey()),
  why: (k) => { if (k !== 'unf') return ''; const w = unfoldWhy(); return UNFOLD_NEVER.has(w) ? '' : w; },
  isOpen: () => (zipView && zipView.isOpen() ? 'zip' : unfView && unfView.isOpen() ? 'unf' : ''),
  open: (k) => (k === 'zip' ? zipUp(0) : unfoldUp(null)),
  close: () => { if (zipView && zipView.isOpen()) zipView.close(); if (unfView && unfView.isOpen()) unfView.close(); },
  record: (op, detail) => { const sl = pageFidelity.getSkipLog(); if (sl) sl.recordEvent(op, detail); },
  changed: () => { if (page.view.m && !page.figure.addrQuiet) address(); },
});
// (other drawings of the same surface: the key at the upper left of the Surface and its board, page-surface-views.js.
// The figure is what the scissors, Unfold and Zip it up work on: while any of them is up, it is in front)
const keepPrintOnDec = () => page.layout.decomposing && !!printedShape(page.view.m) && !print.unpainted;
surfaceViews = createSurfaceViews({
  key: $('sv-key'), board: $('sv-board'), stage, getModel: () => page.view.m, isDark,
  figureOnly: () => (page.layout.decomposing && !keepPrintOnDec()) || !!page.figure.guestFrame || !!page.figure.guestFigure || !!(zipView && zipView.isOpen()) || !!(unfView && unfView.isOpen() && !unfView.onTorus()),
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
function zipUp(at = 0, quiet = false) {
  const root = $('zipview');
  if (!root || !page.view.m || !workEl) return false;
  closePopups();
  if (unfView && unfView.isOpen()) hushed(() => unfView.close({ focus: false, now: true }));
  guestStage(quiet);
  if (!zipView) zipView = createZipView({ root, host: stage3El, bar: decBtn ? decBtn.parentElement : null, stageEl: $('zip-stage'), canvas: $('zipc'), labels: $('zip-labels'), cap: $('zip-cap'), nav: $('zip-nav'), next: $('zip-next'), nextDot: $('zip-next-dot'), scrub: $('zip-scrub'), range: $('zip-range'), ticks: $('zip-ticks'), count: $('zip-count'), key: unfOpenBtn, under: [$('c3'), $('labels3')] }, { isDark, onChange: () => { guestKinds.sync(); syncTorus(); if (page.view.m && !page.figure.addrQuiet) address(); }, onFrame: (at2, pace) => pageFidelity.recordFrame('surface', at2, pace), onStill: (at2) => syncMon.idle(at2), onIdle: () => endStreak('surface') });
  const patch = patchOf(page.view.feats);
  zipView.open(patch, { name: describe(sigOf(page.view.m)).name, at, from: unfOpenBtn });
  const skipLog = pageFidelity.getSkipLog();
  if (skipLog) skipLog.recordEvent('zip', { to: 'open' });
  return zipView.isOpen();
}
function unfoldKey() {
  if (!page.view.m) return null;
  if (page.view.m.kind === 'H') { const hk = hypUnfoldKey(sigOf(page.view.m)); return hk && canUnfold(hk) ? hk : null; }
  if (page.view.m.kind === 'S') { const sk = sphUnfoldKey(sigOf(page.view.m)); return sk && canUnfold(sk) ? sk : null; }
  if (page.view.m.kind !== 'E') return null;
  // (a rosette or a frieze runs on without end: unfold-open.js opens it from the page's own figure)
  const key = !page.view.m.euclid ? '2222' : page.view.m.st && (page.view.m.st.frieze || page.view.m.st.rosette) ? openUnfoldKey(sigOf(page.view.m)) : page.view.m.st ? page.view.m.st.key : null;
  return key && canUnfold(key) ? key : null;
}
/**
 * Why this surface has no unfolding, in a few words ('' where it has one). One predicate: the key's look, its press,
 * the page's state and the checks read it.
 *   nothing to unfold     the bare sphere and the bare plane: one tile is all of the surface, and no copy is made
 *   no tile               a surface that is all funnel (ff, 22f): what is left of it without its funnels has no area
 *   no tiling             a bad orbifold: no pattern has it for its surface
 *   not made yet          the rest
 * The first three can never have one, and no key is there for it (UNFOLD_NEVER): his note of Fri 11 Dec 2026, 20:38,
 * on •, where the key was gray and said "No symmetry to unfold" at a press: "In such cases, you can just hide the
 * folding button." Where an unfolding is only not made yet a key for it is gray, and a press says so (principle 6:
 * no dead press): the Surface's key where the surface has nothing to zip either, else the key to Unfold on Zip's
 * strip (page-guest-kinds.js, guestKeys).
 */
function unfoldWhy() {
  if (!page.view.m || unfoldKey()) return '';
  if (page.view.m.kind === 'B') return 'No pattern to unfold into';
  const s = sigOf(page.view.m);
  if (s.trivial || (s.rosette && !(s.orders || []).length && !(s.mirrors || []).length)) return 'No symmetry to unfold';
  // (all funnel: what is left of the surface inside its funnels' waists has no area. Its count, as Conway counts a
  // surface's cost: 2, less 2 a handle, 1 a cross-cap, a funnel or a mirror, 1 − 1/n a cone point, half of that a
  // corner, and a half for a half funnel, is not below nought)
  if ((s.funnels | 0) + (s.halfFunnels | 0) > 0) {
    const part = (n) => 1 - (Number.isFinite(n) && n > 0 ? 1 / n : 0);
    let chi = 2 - 2 * (s.handles | 0) - (s.cross | 0) - (s.funnels | 0) - (s.mirrors || []).length - (s.halfFunnels | 0) / 2;
    for (const n of s.orders || []) chi -= part(n);
    for (const c of s.mirrors || []) for (const n of c) chi -= part(n) / 2;
    if (chi > -1e-9) return 'All funnel: no tile to unfold';
  }
  return 'No unfolding yet';
}
/** The words of unfoldWhy for a surface that can never be unfolded: there the key is hidden. */
const UNFOLD_NEVER = new Set(['No symmetry to unfold', 'All funnel: no tile to unfold', 'No pattern to unfold into']);
function unfoldUp(at = null, quiet = false) {
  const root = $('unfview'), key = unfoldKey();
  if (!root || !key || !workEl) return false;
  if (printedShape(page.view.m) && surfaceViews.now() === printedShape(page.view.m) && !print.unpainted && !page.choice.printExplicit && !noPrintOn(page.view.m, SURFACE_PRINT) && print.kind !== SURFACE_PRINT) {
    setPrint(SURFACE_PRINT, false, { explicit: false, quiet: true });
  }
  closePopups();
  if (zipView && zipView.isOpen()) hushed(() => zipView.close({ focus: false, now: true }));
  guestStage(quiet);
  finishMoves();
  if (!unfView) {
    let wasUnfOpen = false;
    unfView = createUnfoldView({ root, host: stage3El, canvas: $('unfc'), labels: $('unf-labels'), cap: $('unf-cap'), nav: $('unf-nav'), fold: $('unf-fold'), next: $('unf-next'), scrub: $('unf-scrub'), range: $('unf-range'), help: $('unf-help'), pop: $('unf-pop'), key: unfOpenBtn, bar: decBtn ? decBtn.parentElement : null, under: [$('c3'), $('labels3')] }, {
      isDark,
      host: {
        chart: () => page.view.chartKind,
        inspectSeams: pageFidelity.inspectUnfoldSeams,
        torus: () => page.view.chartKind !== 'klein' && stage.setTorusUnfold && surfaceViews.now() && surfaceViews.now() === printedShape(page.view.m) && (print.unpainted ? 'plane' : print.kind),
        exposure: () => stage.blurInfo?.(),
        unroll: (journey) => {
          pageLoop.torusPrint.unfold(journey);
          syncTorus();
        },
        figure: () => ({ pose: page.figure.now3 ? pose(page.figure.now3, viewOf()) : null, feats: page.view.feats }),
        // (a figure that was cut comes together before its sheet opens: unfold-gather.js. The surface and its layout stay as they are)
        gather: () => (page.view.m && page.figure.L ? gatherOf(page.view.m, page.figure.L) : null),
        figureAt: (g) => { if (g === page.figure.guestFigure) return; page.figure.guestFigure = g; page.pane.dirty3 = true; request(); },
        camera: () => (stage.camera ? stage.camera() : null),
        stageBusy: () => {
          const s = stage.loopState(performance.now());
          return s.animating || s.wantTick || s.smeared;
        },
        // (the sheet is seen through the stage's camera, so the camera is given the frame at every place: drawn
        // at once where the page's figure shows, and only held where the sheet stands over it, opaque. There the
        // stage is veiled: its eye goes on under a hand, and the figure, which is not seen, is not drawn.)
        frame: (f, shown) => {
          const had = !!page.figure.guestFrame;
          page.figure.guestFrame = f; page.figure.guestOpaque3 = !!(f && !shown);
          if (stage.veil) stage.veil(page.figure.guestOpaque3);
          if (f) stage.frame(f.c, f.r, true, shown ? { cut: true } : { defer: true, cut: true });
          // (the figure is made anew as the guest comes and goes: it carries its cuts' dashes only while it stands alone)
          if (!f || !had) { page.pane.dirty3 = true; request(); }
        },
        theme: () => stage.theme,
        zoomBy: (k) => { if (stage.zoomBy) stage.zoomBy(k); },
        resetView: () => stage.resetView(),
      },
      onChange: () => {
        const nowOpen = !!(unfView && unfView.isOpen());
        guestKinds.sync();
        syncTorus();
        if (nowOpen !== wasUnfOpen) {
          wasUnfOpen = nowOpen;
          syncChartUI();
          if (!nowOpen) closeViewsNote(false);
        }
        if (page.view.m && !page.figure.addrQuiet) address();
      }, onFrame: (at2, pace) => pageFidelity.recordFrame('surface', at2, pace), onIdle: () => endStreak('surface'),
    });
    page.figure.guestEye = () => unfView.eye();
  }
  const opened = unfView.open(key, { at, from: unfOpenBtn });
  const skipLog = pageFidelity.getSkipLog();
  if (opened && skipLog) skipLog.recordEvent('unfold', { to: 'open', label: key });
  return opened;
}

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

const hitAt = (p, unit) => { ensureScene(); const scNow = activeSphereChart(); const h = page.pane.sc ? pick(page.view.m, { ...page.pane.sc, lines: page.pane.sc.lines.filter((l) => l.mirror) }, p, Math.min(1.3, Math.max(0.42, 15 * unit)), Math.max(0.1, 7 * unit), page.view.m.kind === 'S' && scNow !== 'globe' && scNow !== 'projdisc') : null; return h && h.f !== undefined ? (h.f < page.view.feats.length ? page.view.feats[h.f].end : (page.view.feats.find((x) => x.kind === 'crown' && x.corners.includes(h.f - page.view.feats.length)) || {}).end || null) : h; };
function fenceFlat() {
  if (isRosette(page.view.m)) { const h = disc.halfE(); return fence(page.view.m, h[0], h[1]); }
  return fence(page.view.m, disc.Rpx() / disc.scaleE, disc.Rpx() / disc.scaleE);
}

const markPatternDirty = () => {
  if (pageLoop.isFluidBare()) { fluid.setNeedsRender(true); page.pane.scStale = true; }
  else { fluid.markDirty(); page.pane.dirty2 = true; }
  request();
};

function shiftPvFlat(dx, dy) {
  if (page.choice.pv && page.choice.pv.a) for (const k of ['a', 'b', 'p']) if (page.choice.pv[k]) page.choice.pv[k] = [page.choice.pv[k][0] + dx, page.choice.pv[k][1] + dy, 1];
}
function mapPvFlat(at) {
  if (page.choice.pv && page.choice.pv.a) for (const k of ['a', 'b', 'p']) if (page.choice.pv[k]) page.choice.pv[k] = at(page.choice.pv[k]);
}
function stepRingX(dWx, recordTrip = false) {
  shiftPvFlat(dWx, 0);
  pan(page.view.m, [0, 0], [dWx, 0]);
  page.view.m.st.view[5] = 0; if (page.view.m.euclid) fenceFlat(); page.view.m.st.view[5] = 0;
  page.view.moves++; pageLoop.camAcc.addE([1, 0, dWx, 0], page.hand.inTick);
  if (recordTrip) page.view.trip += Math.abs(dWx);
  disc.carryFlat(dWx, 0); page.view.movedAt = performance.now();
  markPatternDirty();
}
function rotateFlatAbout(a, px = 0, py = 0, rotation = null) {
  const c = rotation ? rotation[0] : Math.cos(a), s = rotation ? rotation[1] : Math.sin(a);
  const tx = px - c * px + s * py, ty = py - s * px - c * py;
  const R = [c, -s, tx, s, c, ty, 0, 0, 1];
  const at = (q) => [R[0] * q[0] + R[1] * q[1] + tx, R[3] * q[0] + R[4] * q[1] + ty, 1];
  mapPvFlat(at);
  page.view.m.st.view = mul(R, page.view.m.st.view); page.view.moves++;
  pageLoop.camAcc.addE([c, s, tx, ty], page.hand.inTick);
  disc.carryFlatBy(at); page.view.movedAt = performance.now();
  return { at };
}

function movePattern(from, to, batch = false, anew = false, sample = null, anchor = false) {
  if (page.view.m.kind === 'B') return;
  page.hand.probedSlideId = null;
  if (page.view.m.kind === 'S') {
    if (activeSphereChart() === 'peirce') { panPeirce(page.view.m.st, to[0] - from[0], to[1] - from[1]); disc.setPeircePan(page.view.m.st.peircePan); }
    else pan(page.view.m, from, to);
    page.view.moves++; page.view.trip += Math.hypot(to[0] - from[0], to[1] - from[1]); page.view.movedAt = performance.now();
    markPatternDirty();
    return;
  }
  if (page.view.m.kind === 'E') {
    const ec = activeEuclidChart();
    if (ec === 'riemann') {
      page.view.riemannView = stepRiemannView(page.view.riemannView, from, to);
      if (disc.setRiemannView) disc.setRiemannView(page.view.riemannView);
      page.view.moves++; page.view.trip += Math.hypot(to[0] - from[0], to[1] - from[1]); page.view.movedAt = performance.now();
      markPatternDirty();
      return;
    }
    if (ec === 'ring') {
      const dTh = Math.atan2(Math.sin(to[0] - from[0]), Math.cos(to[0] - from[0]));
      stepRingX(activeEuclidGeom().ringKappa * dTh, true);
      return;
    }
    if (lockedRosette()) {
      const P = rosettePoint(), h = handFlat();
      if (h) turnPattern(P, rosetteTurn(h.x - P[0], h.y - P[1], to[0] - from[0], to[1] - from[1], h.r, ROSETTE_GRIP_PX / disc.scaleE), false, true);
      return;
    }
    const frieze = isFrieze(page.view.m);
    let dx = to[0] - from[0], dy = frieze ? 0 : to[1] - from[1];
    shiftPvFlat(dx, dy);
    const x0 = page.view.m.st.view[2], y0 = page.view.m.st.view[5];
    pan(page.view.m, from, frieze ? [to[0], from[1]] : to);
    if (frieze) page.view.m.st.view[5] = 0;
    const held = page.view.m.euclid && fenceFlat();
    if (frieze) page.view.m.st.view[5] = 0;
    if (held && isRosette(page.view.m)) { dx = page.view.m.st.view[2] - x0; dy = page.view.m.st.view[5] - y0; }
    pageLoop.camAcc.addE([1, 0, dx, frieze ? 0 : held ? page.view.m.st.view[5] - y0 : dy], page.hand.inTick);
    page.view.trip += Math.hypot(dx, dy);
    disc.carryFlat(dx, dy); page.view.movedAt = performance.now();
    markPatternDirty();
    return;
  }
  if (page.view.chartKind === 'uhp') {
    if (sample) sample.halfPlane = true;
    const target = anchor ? to : railUhp(from, to);
    const step = uhpBorelMotion(page.view.uhpAngle, from, target);
    if (step) {
      const applied = funnelDragStep(page.view.m, step, page.view.home, page.view.uhpAngle);
      if (sample && (target !== to || applied !== step)) sample.excluded = true;
      return moveStep(applied, 0, batch, anchor, sample);
    }
    return false;
  }
  if (page.view.chartKind === 'band') {
    const depth = bandNow();
    let step = bandMotion(depth, from, to);
    // (as funnelDragStep does: the middle goes no further into a funnel than it may, and along its waist as far as the hand)
    const f = step && funnelled(page.view.m.st) ? funnelAt(page.view.m.geo, apply(inv(step.S), ORIGIN)) : null;
    if (f && f.depth > FUNNEL_DEPTH_MAX) {
      const c = Math.cosh(FUNNEL_DEPTH_MAX), s = Math.sinh(FUNNEL_DEPTH_MAX);
      step = bandMotion(depth, toBand(f.foot.map((x, i) => c * x - s * f.n[i])), [0, 0]);
      if (sample && step) sample.excluded = true;
    }
    return step ? moveStep(step, 0, batch, false, sample) : false;
  }
  const a = fromDisc(from[0], from[1]), b = fromDisc(to[0], to[1]);
  if (!(a[2] >= 1) || !(b[2] >= 1) || !Number.isFinite(a[2] + b[2])) return false;
  const deepNow = disc.deep ? disc.deep() : null;
  if (deepNow && deepNow.mode !== 2) {
    // In local deep UHP modes (1: disc/uhp, 3: klein, 4: band), drag via exact drift-free uhpBorelMotion.
    const toLocalUhp = (p) => {
      const den = p[1] > 0 ? (1 + p[0] * p[0]) / Math.max(1e-12, p[2] + p[1]) : Math.max(1e-12, p[2] - p[1]);
      return [p[0] / den, 1 / den];
    };
    const step = uhpBorelMotion(0, toLocalUhp(a), toLocalUhp(b));
    if (step) {
      deepNow.checkpoints = null;
      return moveStep({ ...step, allowExcursion: true }, 0, batch, true, sample);
    }
    return false;
  }
  if (deepNow && deepNow.mode === 2) {
    deepNow.checkpoints = null;
    if (anew) page.view.home = a.slice();
    const step = straightStep(page.view.home, a, b);
    const moved = moveStep({ ...step, allowExcursion: true }, 0, batch, true, sample);
    if (anew) page.view.home = ORIGIN.slice();
    return moved;
  }
  const aboutSide = anchor ? null : aimedDisc(!(to[1] - from[1] > Math.abs(to[0] - from[0])));
  if (aboutSide !== null) {
    if (sample) sample.excluded = true; // A rail or aimed slide can deliberately change the endpoint.
    const along = railAlong(from, to, a, b);
    const step = along !== null ? uhpBorelMotion(0, [0, 1], [0, Math.exp(along)]) : aimedStep(a, b, aboutSide);
    let moved = true;
    if (step) moved = moveStep(funnelDragStep(page.view.m, step, page.view.home, along !== null ? 0 : aboutSide), 0, batch);
    page.view.home = ORIGIN.slice();
    return moved;
  }
  if (anew) page.view.home = a.slice();
  const step = straightStep(page.view.home, a, b), applied = funnelDragStep(page.view.m, step, page.view.home);
  if (sample && applied !== step) sample.excluded = true;
  const moved = moveStep(applied, 0, batch, anchor, sample);
  if (anew) page.view.home = ORIGIN.slice();
  return moved;
}

function turnPattern(p, a, free = false, own = false, rotation = null) {
  if (!p || !Number.isFinite(a) || Math.abs(a) < 1e-9 || !p.every(Number.isFinite) || page.view.m.kind === 'B') return;
  page.hand.probedSlideId = null;
  if (page.view.m.kind === 'S') {
    stepSphere(page.view.m.st, p[0] * a, p[1] * a, p[2] * a, rotation);
    page.view.moves++; page.view.movedAt = performance.now(); markPatternDirty(); return;
  }
  if (page.view.m.kind === 'E') {
    const ec = activeEuclidChart();
    if (ec === 'riemann' && !free) {
      page.view.riemannView = spinRiemannView(page.view.riemannView, a);
      if (disc.setRiemannView) disc.setRiemannView(page.view.riemannView);
      page.view.moves++; page.view.movedAt = performance.now(); markPatternDirty(); return;
    }
    if (ec === 'ring' && !free) { stepRingX(-activeEuclidGeom().ringKappa * a, false); return; }
    if (isFrieze(page.view.m) && !free) return;
    if (!free && !own && lockedRosette()) {
      const P = rosettePoint(), h = handFlat();
      a *= h ? rosetteShare(h.x - P[0], h.y - P[1], h.r) : 1;
      p = P;
      if (Math.abs(a) < 1e-12) return;
    }
    const x0 = page.view.m.st.view[2], y0 = page.view.m.st.view[5];
    rotateFlatAbout(a, p[0], p[1], rotation);
    if (page.view.m.euclid && !free && fenceFlat()) {
      const hx = page.view.m.st.view[2] - x0, hy = page.view.m.st.view[5] - y0;
      disc.carryFlat(hx, hy);
      pageLoop.camAcc.addE([1, 0, hx, hy], page.hand.inTick);
    }
    markPatternDirty();
    return;
  }
  if (!(p[2] >= 1)) return;
  if (page.view.chartKind === 'band' && !free) return;                        // (the strip lies level, as a frieze does: a hand slides it and turns nothing)
  moveStep({ S: turnAbout(p, a) }, 0, true);
  page.view.home = ORIGIN.slice();
}

function moveStep(step, halved = 0, batch = false, aiming = false, sample = null) {
  const S = step && step.S;
  if (!S || !S.every(Number.isFinite) || (step.mid && !step.mid.every(Number.isFinite))) return false;
  const ride = (X) => { if (page.choice.pv && page.choice.pv.a) { page.choice.pv.a = apply(X, page.choice.pv.a); page.choice.pv.b = apply(X, page.choice.pv.b); if (page.choice.pv.line) page.choice.pv.line = apply(X, page.choice.pv.line); } if (page.hand.glide) { page.hand.glide.p = apply(X, page.hand.glide.p); if (page.hand.glide.lay) page.hand.glide.lay = apply(X, page.hand.glide.lay); } };
  const was = { view: page.view.m.st.view.slice(), root: page.view.m.st.root, home: page.view.home, gone: page.view.gone, clocksCam: clocksCam.M, trip: page.view.trip, p: page.hand.glide ? page.hand.glide.p : null, lay: page.hand.glide ? page.hand.glide.lay : null, depth: cuspDepth(page.view.m), fdepth: funnelDepth(page.view.m), B: paneBridge.B, cam: page.view.m.geo && page.view.m.geo.cam ? page.view.m.geo.cam.slice() : null, camPrev: page.view.m.geo && page.view.m.geo.camPrev ? page.view.m.geo.camPrev.slice() : null, camEpoch: page.view.m.geo ? (page.view.m.geo.camEpoch || 0) : 0 };
  const back = () => { page.view.m.st.view = was.view; page.view.m.st.root = was.root; page.view.home = was.home; page.view.gone = was.gone; clocksCam.M = was.clocksCam; page.view.trip = was.trip; paneBridge.B = was.B; if (page.hand.glide) { page.hand.glide.p = was.p; page.hand.glide.lay = was.lay; } refreshView(page.view.m); if (page.view.m.geo) { page.view.m.geo.cam = was.cam; page.view.m.geo.camPrev = was.camPrev; page.view.m.geo.camEpoch = was.camEpoch; page.view.m.geo._expectedView = was.view.slice(); page.view.m.geo._expectedRoot = was.root; } refreshPreview(); disc.carry(inv(S)); };
  ride(S);
  disc.carry(S); page.view.movedAt = performance.now();
  shift(page.view.m, S); if (step.mid) page.view.home = step.mid; page.view.gone = tidy(mul(S, page.view.gone)); clocksCam.M = mul(S, clocksCam.M); if (!(Math.abs(page.view.gone[8]) < 1e12)) page.view.gone = [1, 0, 0, 0, 1, 0, 0, 0, 1]; page.view.trip += Math.acosh(Math.max(1, S[8])); page.view.moves++;
  // Capture the applied pose before standing() can replace the root frame.
  if (sample) sample.after = page.view.m.geo.M?.[sample.root];
  if (!standing()) { back(); return false; }
  const excursion = !!(step && step.allowExcursion);
  const cuspCap = excursion || page.view.chartKind === 'uhp' ? CUSP_DEPTH_MAX_UHP : CUSP_DEPTH_MAX;
  const funnelCap = excursion ? CUSP_DEPTH_MAX_UHP : FUNNEL_DEPTH_MAX;
  if (cuspDepth(page.view.m) > Math.max(cuspCap, was.depth) + 1e-9 || funnelDepth(page.view.m) > Math.max(funnelCap, was.fdepth) + 1e-9) {
    back();
    if (sample) sample.excluded = true; // Depth limit deliberately shortens this motion.
    if (halved < 3) {
      if (step.part) {
        const rootPart = step.rootPart || step.part, frac = (step.frac || 1) * 0.5;
        return moveStep({ S: rootPart(frac), part: rootPart, rootPart, frac, depthAt: step.depthAt }, halved + 1, batch);
      }
      if (step.F) return moveStep(partStep(step, step.d / 2), halved + 1, batch);
    }
    return false;
  }
  if (step.depthAt) page.view.bandDepth = step.depthAt(step.frac || 1);
  else if (!page.view.bandLost && page.view.chartKind === 'band') {                      // (Play's own slide along the band's line leaves it where it is)
    const c = Math.cosh(page.view.bandDepth), s = Math.sinh(page.view.bandDepth), n = apply(S, [0, c, -s]);
    page.view.bandLost = !(Math.abs(n[0]) + Math.abs(n[1] - c) + Math.abs(n[2] + s) < 1e-7 * c);
  }
  if (playRide) playRide(S);
  const gS = step.psu || so21StepToPSU(S);
  pageLoop.camAcc.addH(gS, page.hand.inTick);
  if (page.pane.sharpAnchor) { page.pane.sharpAnchor.accH = psuMul(gS, page.pane.sharpAnchor.accH); page.pane.sharpAnchor.moves = page.view.moves; }
  if (page.view.zoomAxis && !page.view.zoomAxis.advance(S, (before, after) => {
    if (paneBridge.on && paneBridge.B) paneBridge.B = mul(paneBridge.B, mul(inv(before), after));
  })) page.view.zoomAxis = null;
  if (!page.view.zoomAxis && !aiming && aims()) { if (aim.top || aim.bot) aimKept(S); aim.travel += Math.acosh(Math.max(1, S[8])); if (aim.travel > (aim.top || aim.bot ? AIM.EVERY : AIM.SEEK)) aimNow(); }
  if (!batch && !page.hand.inTick) panePush(true);
  markPatternDirty();
  return true;
}

function standing() {
  if (page.view.m.kind !== 'H') return true;
  if (!page.view.m.st.view.every(Number.isFinite)) return false;
  if (page.view.m.st.elementary) return true;
  const c = apply(page.view.m.geo.M[page.view.m.st.root], page.view.m.geo.hex[page.view.m.st.root].centre);
  if (!c.every(Number.isFinite)) return false;
  if (c[2] < Math.cosh(2.2)) return true;
  settleAll();
  return page.view.m.st.view.every(Number.isFinite) && placed(page.view.m);
}

function applyDeepShift(S_picToOld) {
  if (!page.view.m || page.view.m.kind !== 'H' || !S_picToOld || !S_picToOld.every(Number.isFinite)) return;
  const S = inv(S_picToOld);
  shift(page.view.m, S);
  page.view.gone = tidy(mul(S, page.view.gone));
  if (!(Math.abs(page.view.gone[8]) < 1e12)) page.view.gone = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  clocksCam.M = mul(S, clocksCam.M);
  if (playRide) playRide(S);
  if (page.choice.pv && page.choice.pv.a) { page.choice.pv.a = apply(S, page.choice.pv.a); page.choice.pv.b = apply(S, page.choice.pv.b); if (page.choice.pv.line) page.choice.pv.line = apply(S, page.choice.pv.line); }
  if (page.hand.glide) { page.hand.glide.p = apply(S, page.hand.glide.p); if (page.hand.glide.lay) page.hand.glide.lay = apply(S, page.hand.glide.lay); }
  disc.carry(S);
  settleAll();
  forgetCam(page.view.m);
  page.view.moves++;
}

function restoreDeepCheckpoint(cp) {
  if (!cp || !page.view.m || page.view.m.kind !== 'H') return;
  page.view.m.st.view = cp.view.slice();
  page.view.m.st.root = cp.root;
  if (cp.colorPerm && page.view.m.st.colorSym) page.view.m.st.colorPerm = cp.colorPerm.slice();
  refreshView(page.view.m);
  forgetCam(page.view.m);
  page.view.moves++;
}

function zoomPattern(factor, x = NaN, y = NaN, dLogZArg = NaN) {
  if (!Number.isFinite(factor) || !(factor > 0)) return false;
  // The catalog's closed UHP line can travel indefinitely in either direction
  // with the rim at the foot. A sideways pan leaves that line (moveStep).
  // Free views and explicit optical zooms keep the pointer as their pivot.
  if (page.view.zoomAxis && page.view.patZoom === 1 && !(disc.deep && disc.deep()) && !playCtrl.getPlay()) {
    if (Math.abs(factor - 1) < 1e-9) return false;
    if (!page.hand.inTick) pageLoop.beforePan();
    const moved = movePattern([0, 1], [0, factor], false, true, null, true);
    if (moved && !page.hand.inTick) touch();
    return moved;
  }
  const isPlaying = !!(playCtrl.getPlay() && playCtrl.getPlay().kind === 'go');
  const dLogZIn = Number.isFinite(dLogZArg) ? dLogZArg : Math.log(factor);
  if (page.view.m && page.view.m.kind === 'H' && (dLogZIn > 0 || dLogZIn < 0)) {
    const deepCur = disc.deep ? disc.deep() : null;
    const minLogZ = Math.log(patZoomMin());
    // (a view whose zoom has an end, a radial one, stops there: the deep camera past 16 is not for it)
    const targetLogZ = Math.min(Math.log(patZoomMax('H')), Math.max(minLogZ, page.view.patLogZoom + dLogZIn));
    if (deepCur || targetLogZ > DEEP_ENTER_LOG_Z) {
      if (Math.abs(targetLogZ - page.view.patLogZoom) < 1e-11) return false;
      if (!page.hand.inTick) pageLoop.beforePan();
      const boxD = disc.rect();
      const Wd = boxD.width, Hd = boxD.height;
      const RpxBaseD = disc.RpxBase(), SBaseD = disc.SBase();
      const ax = !isPlaying && Number.isFinite(x) ? x : 0.5 * Wd;
      const ay = !isPlaying && Number.isFinite(y) ? y : 0.5 * Hd;
      let d = deepCur;
      let stepUsed = targetLogZ - page.view.patLogZoom;
      if (!d) {
        // Enter deep mode at the current view first, saving exact reversible entry checkpoint.
        const G0 = disc.hypGeom();
        const ent = enterDeepFromChart(G0, Wd, Hd, page.view.patLogZoom);
        d = ent.deep;
        d.checkpoints = [{
          logZ: page.view.patLogZoom, nx: d.nx, ny: d.ny, h0Px: d.h0Px, kap: d.kap, mode: d.mode,
          vRefPx: d.vRefPx, logScalePx: d.logScalePx, scalePx: d.scalePx,
          view: page.view.m.st.view.slice(), root: page.view.m.st.root,
          colorPerm: page.view.m.st.colorPerm ? page.view.m.st.colorPerm.slice() : null,
          exitChart: { viewOffset: disc.viewOffset().slice(), patZoom: page.view.patZoom, patLogZoom: page.view.patLogZoom },
        }];
        applyDeepShift(ent.T_enter);
        disc.setDeep(d);
      }
      if (targetLogZ <= DEEP_EXIT_LOG_Z) {
        const entry = d.checkpoints && d.checkpoints[0] && d.checkpoints[0].exitChart ? d.checkpoints[0] : null;
        if (entry) {
          restoreDeepCheckpoint(entry);
          disc.setDeep(null);
          disc.setViewOffset(...entry.exitChart.viewOffset);
          page.view.patLogZoom = entry.exitChart.patLogZoom;
          page.view.patZoom = safeLinearZoom(page.view.patLogZoom);
          if (disc.setZoom) disc.setZoom(page.view.patZoom);
          if (targetLogZ < page.view.patLogZoom - 1e-6) {
            return zoomPattern(Math.exp(targetLogZ - page.view.patLogZoom), x, y, targetLogZ - page.view.patLogZoom);
          }
        } else {
          const ex = exitDeepToChart({ ...d, logZ: targetLogZ }, Wd, Hd, RpxBaseD, SBaseD);
          applyDeepShift(ex.T_exit);
          disc.setDeep(null);
          disc.setViewOffset(ex.viewOffX, ex.viewOffY);
          page.view.patLogZoom = ex.logZ;
          page.view.patZoom = safeLinearZoom(page.view.patLogZoom);
          if (disc.setZoom) disc.setZoom(page.view.patZoom);
        }
      } else {
        // Restore saved checkpoint if zooming straight back down past one (zero drift on reversible zooms).
        const cpLast = d.checkpoints && d.checkpoints.length > 1 ? d.checkpoints[d.checkpoints.length - 1] : null;
        if (stepUsed < 0 && cpLast && targetLogZ <= cpLast.logZ) {
          d.checkpoints.pop();
          const st = stepDeepZoom(cpLast, Wd, Hd, targetLogZ - cpLast.logZ, ax, ay, RpxBaseD, SBaseD);
          st.deep.checkpoints = d.checkpoints;
          restoreDeepCheckpoint(cpLast);
          applyDeepShift(st.S_picToOld);
          d = st.deep;
        } else {
          // Chunk large zoom jumps so every incremental S_picToOld stays O(1) and settles safely.
          let rem = stepUsed;
          const maxChunk = 1.0;
          while (Math.abs(rem) > 1e-12) {
            const chunk = Math.abs(rem) > maxChunk ? Math.sign(rem) * maxChunk : rem;
            const st = stepDeepZoom(d, Wd, Hd, chunk, ax, ay, RpxBaseD, SBaseD);
            st.deep.checkpoints = d.checkpoints;
            applyDeepShift(st.S_picToOld);
            d = st.deep;
            if (chunk > 0) maybePushCheckpoint(d, page.view.m.st.view, page.view.m.st.root, page.view.m.st.colorPerm);
            rem -= chunk;
          }
        }
        disc.setDeep(d);
        page.view.patLogZoom = d.logZ;
        page.view.patZoom = safeLinearZoom(page.view.patLogZoom);
      }
      governor.suppressMotionAdaptation(1500);
      page.pane.sharpAnchor = null;
      if (disc.invalidateSharpAnchor) disc.invalidateSharpAnchor();
      if (pane && pane.setZoom) pane.setZoom(page.view.patZoom, { sync: false });
      pageLoop.camAcc.addZoom(stepUsed, 0.5 * Wd - ax, 0.5 * Hd - ay);
      if (!page.hand.inTick) { if (paneBridge.on) panePush(false); touch(); }
      page.pane.scStale = true;
      page.pane.dirty2 = true;
      if (fluid) fluid.markDirty();
      page.view.movedAt = performance.now();
      request();
      return true;
    }
  }
  const ec = page.view.m && page.view.m.kind === 'E' ? activeEuclidChart() : null;
  const hasPointer = !isPlaying && Number.isFinite(x) && Number.isFinite(y) && page.view.m && page.view.m.kind !== 'B';
  // Pure Euclidean screen-space zoom (scales chart center (cx, cy) and radius Rpx around (x, y) with zero hyperbolic
  // translation or spherical rolling) on Poincaré/Klein discs, projected/Riemann/ring Euclidean charts, and locked rosettes.
  const screenZoom = hasPointer && (
    (page.view.m.kind === 'H' && page.view.chartKind !== 'uhp' && page.view.chartKind !== 'band')
    || (page.view.m.kind === 'E' && (ec !== 'plane' || lockedRosette()))
  );
  let beforePt = null, beforeUhp = null, beforeBand = null, box = null, uhpY = y;
  let rawNextZoom = page.view.patZoom * factor;
  if (hasPointer && !screenZoom) {
    if (page.view.m.kind === 'H' && page.view.chartKind === 'uhp') {
      const G1 = disc.hypGeom ? disc.hypGeom() : null;
      if (G1 && G1.S > 0) {
        uhpY = Math.min(y, G1.y0 - 0.5);
        const u1 = (x - G1.cx) / G1.S, v1 = (G1.y0 - uhpY) / G1.S;
        if (v1 > 1e-4) {
          beforeUhp = [u1, v1];
          rawNextZoom = uhpAnchorZoom(G1, page.view.patZoom, factor, uhpY);
        }
      }
    } else if (page.view.m.kind === 'H' && page.view.chartKind === 'band') {
      const p = disc.toPoint(x, y);
      beforeBand = p ? toBand(p.p) : null;
    } else if (page.view.m.kind === 'E' && isFrieze(page.view.m) && ec === 'plane') {
      box = disc.rect();
      beforePt = disc.toPoint(x, box && box.height > 0 ? box.height * 0.5 : y);
    } else if (!lockedRosette()) {
      beforePt = disc.toPoint(x, y);
    }
  }
  const prevZoomForLog = page.view.patZoom;
  const nextZoom = Math.max(patZoomMin(), clampPatZoom(rawNextZoom));
  if (Math.abs(nextZoom - page.view.patZoom) < 1e-9) return false;
  // A final two-finger sample can arrive on release, before the next
  // animation tick. Include its pivot correction even for a fixed midpoint.
  if (!page.hand.inTick) pageLoop.beforePan();
  page.view.patZoom = nextZoom;
  page.view.patLogZoom = Math.log(nextZoom);
  governor.suppressMotionAdaptation(1500);
  let zoomDx = 0, zoomDy = 0;
  if (screenZoom && disc.setZoomAbout) {
    const cx = disc.cx(), cy = disc.cy();
    disc.setZoomAbout(page.view.patZoom, x, y);
    // Only the displacement caused by this gesture can be exposed.
    // A layout change or a recentre between draws must stay sharp.
    if (page.view.m.kind === 'H' || (page.view.m.kind === 'E' && ec === 'riemann')) {
      zoomDx = disc.cx() - cx;
      zoomDy = disc.cy() - cy;
    }
    page.pane.sharpAnchor = null;
    if (disc.invalidateSharpAnchor) disc.invalidateSharpAnchor();
  } else if (disc.setZoom) {
    disc.setZoom(page.view.patZoom);
  }
  if (pane && pane.setZoom) pane.setZoom(page.view.patZoom, { sync: false });
  if (hasPointer && !screenZoom) {
    if (page.view.m.kind === 'E' && beforePt) {
      const afterPt = disc.toPoint(x, isFrieze(page.view.m) && ec === 'plane' && box ? box.height * 0.5 : y);
      if (afterPt) movePattern(beforePt.z, afterPt.z, true, true, null, true);
      if (isFrieze(page.view.m)) page.view.m.st.view[5] = 0;
    } else if (page.view.m.kind === 'H' && page.view.chartKind === 'uhp' && beforeUhp) {
      const G2 = disc.hypGeom ? disc.hypGeom() : null;
      if (G2 && G2.S > 0) {
        const u2 = (x - G2.cx) / G2.S, v2 = (G2.y0 - uhpY) / G2.S;
        if (v2 > 1e-4) movePattern(beforeUhp, [u2, v2], true, true, null, true);
      }
    } else if (beforeBand) {
      const p = disc.toPoint(x, y), after = p ? toBand(p.p) : null;
      if (after && Math.abs(beforeBand[1]) < 1.5 && Math.abs(after[1]) < 1.5) movePattern(beforeBand, after, true, true);
    } else if (page.view.m.kind === 'S' && beforePt) {
      const afterPt = disc.toPoint(x, y);
      if (activeSphereChart() === 'peirce' && afterPt && beforePt.pq && afterPt.pq) movePattern(beforePt.pq, afterPt.pq, true, true, null, true);
      else if (afterPt && beforePt.p && afterPt.p) movePattern(beforePt.p, afterPt.p, true, true, null, true);
    }
  }
  pageLoop.camAcc.addZoom(Math.log(nextZoom / Math.max(1e-6, prevZoomForLog)), zoomDx, zoomDy);
  if (!page.hand.inTick) { if (paneBridge.on) panePush(false); touch(); }
  if ((pageLoop.isFluidBare() && pageLoop.isBareFluidRimCurrent()) || (page.view.m && page.view.m.kind === 'E' && activeEuclidChart() === 'riemann')) {
    if (pageLoop.isFluidBare()) fluid.setNeedsRender(true);
    else fluid.markDirty();
    page.pane.scStale = true;
    page.pane.dirty2 = true;
  } else { fluid.markDirty(); page.pane.dirty2 = true; }
  page.view.movedAt = performance.now();
  request();
  return true;
}

function setZoom(z, quiet = false) {
  const nz = Math.max(patZoomMin(), clampPatZoom(z));
  const deepWas = disc.deep ? disc.deep() : null;
  if (page.view.m && page.view.m.kind === 'H' && (deepWas || nz > Math.exp(DEEP_ENTER_LOG_Z))) {
    const dLog = Math.log(nz) - page.view.patLogZoom;
    zoomPattern(nz / Math.max(1e-12, page.view.patZoom), NaN, NaN, dLog);
    if (!quiet) address();
    return page.view.patZoom;
  }
  page.view.patZoom = nz;
  page.view.patLogZoom = Math.log(nz);
  governor.suppressMotionAdaptation(1500);
  if (disc.setDeep) disc.setDeep(null);
  if (disc.setZoom) disc.setZoom(page.view.patZoom);
  if (pane && pane.setZoom) pane.setZoom(page.view.patZoom, { sync: false });
  if (paneBridge.on) panePush(false);
  if ((pageLoop.isFluidBare() && pageLoop.isBareFluidRimCurrent()) || (page.view.m && page.view.m.kind === 'E' && activeEuclidChart() === 'riemann')) {
    if (pageLoop.isFluidBare()) fluid.setNeedsRender(true);
    else fluid.markDirty();
    page.pane.scStale = true;
    page.pane.dirty2 = true;
  } else { fluid.markDirty(); page.pane.dirty2 = true; }
  page.view.movedAt = performance.now();
  request();
  if (!quiet) address();
  return page.view.patZoom;
}

/**
 * The picture is brought home. `keepGo`: Play as it was asked for (playCtrl.asked()), where the caller takes it up
 * again after the move (centreOn, centreOnWay, wayHome): it is then set aside and not stopped.
 */
function centre(keepGo = null) {
  const sl = pageFidelity.getSkipLog();
  if (sl) sl.recordEvent('centre', { from: page.view.patZoom, to: 1 });
  fidelity.suppress(450);
  if (typeof fidelity.resetMetrics === 'function') fidelity.resetMetrics();
  governor.suppressMotionAdaptation(1500);
  pageFidelity.resetFidelityZoom(1);
  pageLoop.resetRestOnCentre();
  page.pane.sharpAnchor = null;
  if (disc.invalidateSharpAnchor) disc.invalidateSharpAnchor();
  page.hand.glide = null; if (keepGo) playCtrl.clearPlay(); else stopPlay(); unslide(); page.hand.probedSlideId = null; page.pane.tagsSeeded = false;
  page.view.patZoom = 1;
  page.view.patLogZoom = 0;
  if (disc.setDeep) disc.setDeep(null);
  if (disc.setViewOffset) disc.setViewOffset(0, 0);
  if (disc.setZoom) disc.setZoom(1);
  if (pane && pane.setZoom) pane.setZoom(1, { sync: false });
  disc.stop(); disc.resetNames();
  page.view.home = ORIGIN.slice(); page.view.gone = [1, 0, 0, 0, 1, 0, 0, 0, 1]; page.view.trip = 0; clocksCamAnew();
  recentre(page.view.m);
  if (page.view.m.kind === 'S') disc.setPeircePan(page.view.m.st.peircePan);
  if (page.view.m.kind === 'H') { page.view.uhpAngle = uhpAngleFor(page.view.m, page.view.chartKind); openAxis(); disc.setChart(page.view.chartKind, page.view.uhpAngle); }
  if (page.view.m.kind === 'E') {
    const sub = euclidSubtype(page.view.m) || 'wallpaper';
    page.view.riemannView = defaultRiemannView(sub); page.view.riemannSubtype = sub;
    if (disc.setEuclidSubtype) disc.setEuclidSubtype(sub);
    if (disc.setRiemannView) disc.setRiemannView(page.view.riemannView);
    syncRingCopies();
    syncLockY();
  }
  aim.top = aim.bot = false;
  { const turned = aim.turns; aimNow(true); if (aim.turns !== turned) forgetCam(page.view.m); }
  if (onBand()) { const S = standOnBand(page.view.m); if (S) { page.view.gone = S.slice(); forgetCam(page.view.m); } page.view.bandDepth = 0; page.view.bandLost = false; page.view.bandIs = undefined; }
  paneBuild(false, true); refreshPreview(); fluid.markDirty(); page.pane.dirty2 = true; request(); address();
}

function cutName(id) {
  const c = cutsOf(page.view.m).find((q) => q.id === id), n = cutNo(id);
  return !c ? 'that cut' : c.o !== undefined ? `the handle's waist ${n}` : c.halfFunnel !== undefined ? `the half-funnel ${n}` : c.open ? `the funnel's cuff ${n}` : c.mir !== undefined ? `the mirror ${n}` : c.cross !== undefined ? `the crosscap ${n}` : c.arc !== undefined ? `the arc ${n}` : c.crown !== undefined || c.twoCrown ? `the crown's neck ${n}` : `cut ${n}`;
}
function showCut(id) {
  if (page.view.m.kind !== 'H') return;
  finishMoves(); page.hand.glide = null; stopPlay();
  page.hand.farCut = null;
  ensureScene();
  const of = (list) => list.filter((l) => String(l.c) === String(id));
  let lines = page.pane.sc ? of(page.pane.sc.lines) : [];
  if (!lines.length) lines = of(scene(page.view.m, 7, { cache: false }).lines);
  if (!lines.length) { say(`No line of ${cutName(id)} is within reach of the picture here: drag the pattern towards it.`, 'warn'); return; }
  let best = lines[0];
  for (const l of lines) if (Math.abs(l.n[2]) < Math.abs(best.n[2])) best = l;
  const foot = footOn(ORIGIN, best.n), d = dist(ORIGIN, foot) - 0.002;
  const name = cutName(id), Name = name[0].toUpperCase() + name.slice(1);
  // (on the band the cut's waist is laid level in the middle as well: the chart then shows what goes round that cut, and
  // Play slides the sheet along it)
  const lay = onBand() ? nearerWayUp(best.n) : undefined;
  if (!(d > 1e-3) && !(lay && Math.abs(lay[0]) > 1e-6)) { say(`<b>${Name}</b> runs through the middle of the pattern already.`); return; }
  page.hand.glide = { id, p: foot, b: pointOn(frameToward(foot, ORIGIN), d), lay, e: 0, t0: 0 };
  say(`<b>${Name}</b> runs through the middle of the pattern now: its sliders move the side across it.`);
  if (still) stepGlide(Infinity);
  request();
}
function stepGlide(t, dtMs = NaN) {
  const g = page.hand.glide;
  if (!g) return false;
  let u;
  if (!Number.isFinite(t)) u = 1;
  else if (Number.isFinite(dtMs) && dtMs > 0) { g.elapsed = (g.elapsed || 0) + dtMs; u = Math.min(1, g.elapsed / 420); }
  else { if (!g.t0) g.t0 = t; u = Math.min(1, (t - g.t0) / 420); }
  const e = u * u * (3 - 2 * u);
  if (e > g.e) {
    const share = u >= 1 ? 1 : (e - g.e) / (1 - g.e);
    g.e = e;
    if (page.view.chartKind === 'uhp') {
      const G = chartGeom('uhp', 2, 2, page.view.uhpAngle);
      const left = uhpBorelMotion(page.view.uhpAngle, toUhp(G, g.p), toUhp(G, g.b));
      if (left) moveStep(u >= 1 ? left : { S: left.part(share), part: left.part, rootPart: left.part, frac: share });
    } else if (g.lay) {
      const n = g.lay, part = (f) => layPart(n, f);
      if (moveStep({ S: part(share), part, rootPart: part, frac: share }) && u >= 1) { page.view.bandDepth = 0; page.view.bandLost = false; page.view.bandIs = { cut: String(g.id) }; }
    } else {
      if (g.about === undefined) g.about = aimedDisc(true);
      if (g.about !== null && aimedDisc(g.about === 0) === g.about) {
        const left = aimedStep(g.p, g.b, g.about);
        if (left) moveStep(u >= 1 ? left : { S: left.part(share), part: left.part, rootPart: left.part, frac: share });
        page.view.home = ORIGIN.slice();
      } else {
        const left = straightStep(page.view.home, g.p, g.b);
        if (left.d > 0) moveStep(u >= 1 ? left : partStep(left, left.d * share));
      }
    }
  }
  if (u >= 1) { page.hand.glide = null; page.hand.probedSlideId = null; settleAll(); if (!page.hand.inTick) panePush(false); refreshPreview(); fluid.markDirty(); page.pane.dirty2 = true; address(); return false; }
  return true;
}

const orderAt = (f) => {
  const nF = page.view.feats.length;
  if (f < nF) { const x = page.view.feats[f]; return x && (x.kind === 'cone' || x.kind === 'corner') && Number.isFinite(x.order) ? x.order : 0; }
  const q = page.view.m.kind === 'H' && !page.view.m.st.mirrorDouble ? (page.view.m.st.corners || [])[f - nF] : NaN;
  return Number.isFinite(q) ? q : 0;
};
function playable(p, unit) {
  if (still || !p || !page.view.m || page.layout.decomposing || page.view.m.kind === 'B' || !marksOn()) return null;
  const hyp = page.view.m.kind === 'H', sph = page.view.m.kind === 'S', reach = Math.min(PLAY.REACH_MAX, Math.max(PLAY.REACH_MIN, PLAY.REACH_PX * unit));
  let conesList = null, idealList = null;
  const sceneFresh = !page.pane.scStale && !page.pane.scOnlyLines && page.pane.sc && page.pane.scMoves === page.view.moves && page.pane.scKey === encode(page.view.m);
  if (hyp && !page.view.m.st.elementary && !sceneFresh) {
    const loc = playableNearH(page.view.m, p, reach);
    if (loc) {
      const isMD = !!page.view.m.st.mirrorDouble, nF = page.view.feats.length;
      conesList = loc.cones;
      if (loc.corners.length) {
        conesList = loc.cones.slice();
        for (let i = 0; i < loc.corners.length; i++) {
          const c = loc.corners[i], cf = isMD ? page.view.featAt.get('k' + c.k) : null;
          conesList.push({ f: cf ? cf.i : nF + c.k, p: c.p, port: true, corner: true });
        }
      }
      idealList = loc.ideal;
    }
  }
  if (!conesList) { ensureScene(); if (!page.pane.sc || page.pane.sc.kind === 'B') return null; conesList = page.pane.sc.cones; idealList = page.pane.sc.ideal || []; }
  let best = null;
  for (const c of conesList) {
    if (c.port && !c.corner) continue;
    const n = orderAt(c.f);
    if (!marked(n)) continue;
    if (sph && (activeSphereChart() === 'globe' || activeSphereChart() === 'projdisc') && !(c.p[2] > -0.05)) continue;
    const d = hyp ? dist(c.p, p) : sph ? Math.acos(Math.max(-1, Math.min(1, c.p[0] * p[0] + c.p[1] * p[1] + c.p[2] * p[2]))) : Math.hypot(c.p[0] - p[0], c.p[1] - p[1]);
    if (!(d < reach) || (best && d >= best.d)) continue;
    const far = hyp ? Math.sinh(dist(ORIGIN, c.p)) : sph ? 0 : Math.hypot(c.p[0], c.p[1]), total = (2 * Math.PI) / n;
    if (total * far > PLAY.SWING_MAX) continue;
    best = { d, kind: 'turn', p: hyp ? unitPt(c.p) : sph ? [c.p[0], c.p[1], c.p[2]] : [c.p[0], c.p[1]], total, swing: total * far };
  }
  if (!hyp) return best;
  const coneHold = Math.min(0.25, 0.45 * reach);
  if (best && best.d <= coneHold) return best;
  let bestRound = null;
  for (const c of idealList) {
    if (c.tip) continue;
    const d = Math.max(0, horoDist(p, c.X)), deep = horoDist(p, c.X);
    if (!(d < reach) || c.X[2] > PLAY.SWING_MAX) continue;
    if (best && !(d < best.d)) continue;
    if (bestRound && (d > bestRound.d || (d === bestRound.d && deep >= bestRound.deep))) continue;
    bestRound = { d, deep, kind: 'round', X: c.X.slice(), total: 1, swing: c.X[2] };
  }
  return bestRound || best;
}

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
  isAnimatedPrint: () => !!page.view.m && page.view.m.kind !== 'B' && (isClocksPrint(print.kind) || isDrawPrint(print.kind) || (fluidy() && fluid.hasDomain() && fluid.isActive())),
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

const sceneCtrl = createSceneHelper({
  ensureGeoFresh,
  getPrint: () => print,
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
  if (page.hand.farCut !== id) { page.hand.farCut = id; sayAnew(); }
}
function ensureScene() {
  if (!page.view.m) return null;
  if (!page.pane.scStale && !page.pane.scOnlyLines && page.pane.sc && page.pane.scMoves === page.view.moves && page.pane.scKey === encode(page.view.m)) return page.pane.sc;
  sceneCtrl.buildSceneForCurrent(null, false, false, false);
  return page.pane.sc;
}

pageLoop = createPageLoop({
  stage2, motionPacer, stage, disc, fluid, paneBridge, pane, playCtrl, sceneCtrl, pageFidelity,
  RGB, still, spans, finishChainGl,
  getPrint: () => print,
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

function finishMoves() { if (page.figure.phases.length) { page.figure.layoutStale = false; page.figure.L = retarget(page.figure.phases[page.figure.phases.length - 1].to, viewOf()); page.figure.phases = []; page.figure.phaseAt = 0; page.figure.now3 = page.figure.L; } }
function refreshPreview() { page.choice.pv = page.choice.sel.length === 2 ? preview(page.view.m, page.choice.sel[0], page.choice.sel[1]) : null; }
function choose(item) {
  flushSlide(false); ensureGeoFresh(); page.hand.farCut = null;
  if (item && !page.layout.decomposing) setDecompose(true, true);
  if (!item) page.choice.sel = [];
  else if (page.choice.sel.some((e) => same(e, item))) page.choice.sel = page.choice.sel.filter((e) => !same(e, item));
  else { page.choice.sel.push(item); if (page.choice.sel.length > 2) page.choice.sel.shift(); }
  refreshPreview(); say(); syncCards(); address();
  // End tokens follow the address alphabet. A tap on the same end
  // deselects it. Keep the resulting pair too, to check replay.
  const sl = pageFidelity.getSkipLog();
  if (sl) {
    const tok = endTokens(page.view.m);
    sl.recordEvent('cut-select', { cutId: item ? tok.of(item) : 'clear', to: 's=' + page.choice.sel.map(tok.of).join('') });
  }
  fluid.setOverlayDirty(true); page.pane.dirty2 = page.pane.dirty3 = true; request();
}

let cutLeftFor = null, cutLeftIs = false;
function cutLeft() {
  if (!page.view.m || !((page.view.m.kind === 'H' && !page.view.m.st.mirrorDouble && !page.view.m.st.elementary) || (page.view.m.kind === 'E' && !page.view.m.euclid))) return false;
  const key = sigText(page.view.m) + '|' + cutsOf(page.view.m).map((c) => c.id).join(',');
  if (key !== cutLeftFor) { cutLeftFor = key; cutLeftIs = piecesOf(page.view.m).some((p) => (p.ends || []).length >= 4); }
  return cutLeftIs;
}
function say(text = null, tone = '') {
  const sub = sub3El, cutBtn = cutBtnEl;
  const canCarve = (page.view.m.kind === 'H' && !page.view.m.st.mirrorDouble && !page.view.m.st.elementary) || (page.view.m.kind === 'E' && !page.view.m.euclid);
  const total = canCarve ? Math.max(0, page.view.feats.length - 3) : 0;
  const made = cutsOf(page.view.m).filter((c) => !isFixedCut(c)).length;
  const H = page.view.m.st.H || 0, B = page.view.m.st.B || 0, X = page.view.m.st.X || 0;
  const ready = !!(page.choice.sel.length === 2 && page.choice.pv && page.choice.pv.ok);
  if (ready && cutBtn.disabled) {
    if (!IS_IOS_WK_THIRD_PARTY) { cutBtn.classList.remove('flash'); void cutBtn.offsetWidth; cutBtn.classList.add('flash'); cutBtnFlash = true; }
  } else if (!ready && cutBtnFlash) { cutBtn.classList.remove('flash'); cutBtnFlash = false; }
  if (cutBtn.disabled !== !ready) cutBtn.disabled = !ready;
  const none = !ready && !cutLeft();
  if (cutBtn.dataset.none !== (none ? '1' : '0')) { cutBtn.dataset.none = none ? '1' : '0'; cutBtn.title = none ? 'Nothing is left to cut on this surface' : ''; }
  // (the second Cut key, beside the features of the cut row, says what the first says: page-ui-input.js, onCut)
  if (cutBtn2El) {
    if (cutBtn2El.disabled !== cutBtn.disabled) cutBtn2El.disabled = cutBtn.disabled;
    if (cutBtn2El.dataset.none !== cutBtn.dataset.none) { cutBtn2El.dataset.none = cutBtn.dataset.none; cutBtn2El.title = cutBtn.title; }
  }
  // (a surface with nothing to cut and no cut to adjust has no number of its own: the scissors are gray, and a press
  //  says so. His note of Thu 10 Dec 2026, 17:28: "if an orbifold has no adjustable parameter, the cut button should
  //  look grayed out. And when I click it, maybe it'll give a message, something like no adjustable parameters")
  if (decBtn) {
    const rigid = !cutLeft() && cutsOf(page.view.m).length === 0;
    if (decBtn.dataset.none !== (rigid ? '1' : '0')) {
      decBtn.dataset.none = rigid ? '1' : '0';
      if (!decTitle) decTitle = { title: decBtn.title, label: decBtn.getAttribute('aria-label') || '' };
      decBtn.title = rigid ? RIGID_SAYS + ': this surface has one shape only' : decTitle.title;
      decBtn.setAttribute('aria-label', rigid ? `${decTitle.label}: ${RIGID_SAYS.toLowerCase()}, this surface has one shape only` : decTitle.label);
    }
    syncDecOff();
  }
  let nextSub;
  if (page.view.m.kind === 'B') nextSub = 'Bad orbifold: no constant-curvature tiling';
  else if (page.view.m.kind === 'S') {
    const scNow = activeSphereChart();
    nextSub = scNow === 'peirce'
      ? 'Spherical orbifold: rigid (drag to pan infinitely)'
      : scNow === 'stereo'
        ? 'Spherical orbifold: rigid (drag to turn stereographically)'
        : scNow === 'projdisc'
          ? 'Spherical orbifold: rigid (drag the projective disc to rotate)'
          : scNow === 'lambert'
            ? 'Spherical orbifold: rigid (drag the equal-area disc to rotate)'
            : 'Spherical orbifold: rigid (drag the globe to rotate)';
  }
  else if (page.view.m.kind === 'E' && page.view.m.euclid) nextSub = page.view.m.st.rosette ? 'Rosette: rigid' : page.view.m.st.frieze ? 'Frieze strip: rigid' : cutsOf(page.view.m).length ? 'Flat orbifold: adjust its shape on the card' : 'Flat orbifold: rigid';
  else if (page.view.m.kind === 'H' && (page.view.m.st.mirrorDouble || page.view.m.st.elementary)) nextSub = cutsOf(page.view.m).length ? 'Adjust the shape on the cards' : 'Rigid mirror polygon: nothing to cut';
  // (what to tap is said here and nowhere else: beside the features' own buttons, in both panes, and it goes on to the
  //  next step. A line on the figure, the status line's tail, the empty place of the cards and the scissors' own name
  //  said it as well)
  else if (page.choice.sel.length === 0) nextSub = made >= total ? (total ? '' : 'One pair of pants: nothing to cut') : 'Tap two features';
  else if (page.choice.sel.length === 1) nextSub = `<b>${label(page.choice.sel[0])}</b> · ${made >= total ? 'nothing is left to cut' : 'tap another'}`;
  else if (page.choice.pv && page.choice.pv.ok) nextSub = `<b>${label(page.choice.sel[0])}</b> + <b>${label(page.choice.sel[1])}</b> · the cut round them is ${page.choice.pv.len.toFixed(2)} long`;
  else nextSub = `<b>${label(page.choice.sel[0])}</b> + <b>${label(page.choice.sel[1])}</b> · ${page.choice.pv ? page.choice.pv.why : ''}`;
  if (sub3Html !== nextSub) { sub3Html = nextSub; sub.innerHTML = nextSub; }
  const st = statusEl;
  if (text !== null) {
    if (statusHtml !== text) { statusHtml = text; st.innerHTML = text; }
    if (statusTone !== tone) { statusTone = tone; st.dataset.tone = tone; }
  } else if (!statusHtml || statusAuto === '1' || st.dataset.auto === '1') {
    if (statusTone !== '') { statusTone = ''; st.dataset.tone = ''; }
    const kagomeState = sceneCtrl.getKagomeState();
    const fluidNote = fluidy() && !fluid.hasDomain() && page.view.m.kind !== 'B' ? ` <i>(${isWavesPrint(print.kind) ? 'Ripples' : print.kind === 'jets' ? 'Jets' : 'Fluid'} print is not available on this surface — showing chainmail.)</i>` : '';
    const kagomeNote = print.kind === 'kagome' && kagomeState && !kagomeState.ok && page.view.m.kind !== 'B'
      ? (kagomeState.reason === 'overlaps' || kagomeState.reason === 'euclidean' ? ' <i>(The weave’s bands crowd one another here.)</i>' : kagomeState.reason === 'no-crossings' ? ' <i>(No two of this weave’s bands cross here.)</i>' : ' <i>(This weave has no band on this surface.)</i>')
      : '';
    const printNote = fluidNote + kagomeNote;
    let nextStatus;
    if (page.view.m.kind === 'B') {
      // (its name and no more. Until Sun 13 Dec 2026 a paragraph stood under the field here while the scissors were
      //  off, as for no other surface: the name, why it has no geometry, and keys for the sound surfaces near it. His
      //  note of 08:45 that day, at `2`: "there is an extra, menu that pops up below which says, 'Try a valid
      //  neighbor.' ... this is unnecessary information. I, I don't need that completion. Keep it minimal." The
      //  surfaces near it are in its (i) card, about.js.)
      nextStatus = `<b>${escHtml((page.view.m.st.spec || {}).title || 'Bad orbifold')}.</b>`;
    } else if (page.view.m.kind === 'S' || (page.view.m.kind === 'E' && page.view.m.euclid) || (page.view.m.kind === 'H' && (page.view.m.st.mirrorDouble || page.view.m.st.elementary))) {
      const d = describe(sigOf(page.view.m)), nameClean = String(d.name || '').trim().replace(/\.+$/, ''), partClean = String(d.parting || '').trim();
      const combined = partClean ? `${nameClean}. ${partClean}` : `${nameClean}.`, body = combined.length > 155 ? `${nameClean}.` : combined;
      nextStatus = `<b>${escHtml(sigText(page.view.m).replace(/\*/g, '∗'))}</b> — ${escHtml(body)}${printNote}`;
    } else {
      const n = page.view.m.st.orders.length, nCusp = page.view.m.st.orders.filter((p) => p === Infinity).length, nCone = n - nCusp, count = (k, one) => (k > 1 ? k + ' ' + one + 's' : k === 1 ? 'a ' + one : ''), points = [nCone > 1 ? nCone + ' cone points' : nCone ? 'a cone point' : '', count(nCusp, 'cusp')].filter(Boolean).join(' and ');
      const F = page.view.m.st.F || 0, Bm = B - F;
      const list = [H ? (H > 1 ? H + ' handles' : 'a handle') : '', points, F ? (F > 1 ? F + ' open funnels' : 'an open funnel') : '', Bm ? (Bm > 1 ? Bm + ' mirrors' : 'a mirror') : '', X ? (X > 1 ? X + ' crosscaps' : 'a crosscap') : ''].filter(Boolean).join(', ');
      const what = H || B || X ? `${list[0].toUpperCase() + list.slice(1)}: ${page.view.feats.length} features${H ? ', each handle open at its waist' : ''}` : `A sphere with ${points}`;
      nextStatus = (total === 0 ? (H || B || X ? 'Three features make a single pair of pants: there is nothing to cut. The numbers on the cards belong to the features themselves.' : nCusp ? `A sphere with ${points}: three features make a single pair of pants. It is rigid, and there is nothing to cut.` : 'Three cone points make a single pair of pants: it is rigid, and there is nothing to cut.')
        : made === total ? ''
          : what + (page.view.m.kind === 'E' ? ' — flat torus: Length scales one handle, Twist shears it' : made ? ` — ${made} of ${total} cuts made` : '')) + printNote;
    }
    if (statusHtml !== nextStatus) {
      statusHtml = nextStatus;
      st.innerHTML = nextStatus;
    }
  }
  const nextAuto = text === null ? '1' : '0';
  if (statusAuto !== nextAuto) { statusAuto = nextAuto; st.dataset.auto = nextAuto; }
  syncFar();
}
/** What the page says by itself, said anew: a line about one cut (showCut) goes with it. */
function sayAnew() { if (statusAuto === '0') say(''); say(); }
/**
 * The target on the card of the cut whose sliders show nothing here (`slid`) is lit while that is so, and flashes
 * when it begins: the eye is led to the key that brings the cut to the middle. It is the page's whole word on it: he
 * read the still picture as a fault (Mon 30 Nov 2026, "moving the 2 controls doesn't seem to do anything"), and
 * took the sentence away that then said where the cut is (Fri 11 Dec 2026, 22:00).
 */
function syncFar() {
  if (typeof document === 'undefined') return;
  const want = page.hand.farCut === null ? '' : String(page.hand.farCut), lit = document.querySelector('#cards .card .show[data-far="1"]');
  const has = lit && lit.closest('.card') ? lit.closest('.card').dataset.cut : '';
  if (want === has) return;
  if (lit) { delete lit.dataset.far; lit.classList.remove('flash'); }
  let key = null;
  if (want) for (const c of document.querySelectorAll('#cards .card')) if (c.dataset.cut === want) { key = c.querySelector('.show'); break; }
  if (key) { key.dataset.far = '1'; key.classList.remove('flash'); void key.offsetWidth; key.classList.add('flash'); }
}

const cardsUI = createCardsUI({
  getCardsEl: () => $('cards'), getFeatsEl: () => $('feats'),
  isFixedCut,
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

function slide(change, id = null) {
  const sl = pageFidelity.getSkipLog();
  if (sl) sl.recordAction('slide');
  finishMoves();
  page.hand.glide = null;
  if (!page.choice.printExplicit && print.kind !== FN_PRINT && canUseFnPrint(page.view.m)) {
    setPrint(FN_PRINT, false, { explicit: false, quiet: true });
  }
  if (page.hand.farCut !== null && page.hand.farCut !== id) page.hand.farCut = null;
  const had = page.hand.pendingSlide;
  const needProbe = id !== null && page.view.m.kind === 'H' && page.hand.probedSlideId !== id;
  const was = had ? had.was : (needProbe ? encode(page.view.m) : '');
  if (was && !had && page.pane.scStale) ensureScene();
  const before = had ? had.before : (was && page.pane.sc ? inSight(page.pane.sc.cones) : null);
  const cutBefore = id !== null ? cutsOf(page.view.m).find((q) => q.id === id) : null;
  const prevLen = cutBefore ? cutBefore.len : 0, prevTw = cutBefore ? cutBefore.tw : 0;
  if (onBand() && !had && !page.view.geoStale) { const depth = bandNow(); if (page.view.bandIs === undefined) page.view.bandIs = levelLineIs(page.view.m, depth); }
  change();
  if (cutBefore) {
    const cutAfter = cutsOf(page.view.m).find((q) => q.id === id);
    if (cutAfter) {
      pageLoop.camAcc.addSlide(Math.abs(cutAfter.len - prevLen) + Math.abs(cutAfter.tw - prevTw) * Math.max(1, cutAfter.len));
    }
  }
  page.view.zoomAxis = null; aim.loose = true;
  const now = performance.now();
  page.hand.lastInputAt = now; wv.moved = now; page.hand.slideUntil = now + 140;
  pageLoop.setSlideSettleFrames(6);
  clearTimeout(page.hand.slideRestTimer);
  page.hand.slideRestTimer = setTimeout(() => {
    page.hand.slideRestTimer = 0; page.hand.slideUntil = 0; page.hand.probedSlideId = null;
    if (!page.view.m) return;
    flushSlide(false);
    if (shown2() && paneBridge.want && print.kind === 'commas') paneBuild(false);
    page.pane.dirty2 = page.pane.dirty3 = true; request();
  }, 150);
  page.hand.pendingSlide = { id, was, before };
  touch(); page.pane.dirty2 = page.pane.dirty3 = true; request();
}
function flushSlide(moving = true) {
  if (!moving) page.hand.slideUntil = 0;
  if (!page.hand.pendingSlide) { if (!moving && page.figure.layoutStale) ensureLayoutFresh(); return null; }
  const ps = page.hand.pendingSlide; page.hand.pendingSlide = null;
  pageLoop.setSlideSettleFrames(6);
  if (!shown2() && !print.torusMode && page.view.m.kind === 'H') {
    page.view.geoStale = true; page.view.movedAt = performance.now();
    if (!shown3() && moving) page.figure.layoutStale = true;
    else { page.figure.layoutStale = false; page.figure.L = retarget(page.figure.L, viewOf()); page.figure.now3 = page.figure.L; }
    if (page.choice.sel.length === 2) refreshPreview();
    say(); fluid.markDirty(); page.pane.dirty2 = page.pane.dirty3 = true;
    if (paneBridge.want && print.kind === 'commas') paneBridge.stale = true;
    return null;
  }
  const oldPicToDom = fluid.captureOldPicToDom();
  refresh(page.view.m); page.view.geoStale = false;
  holdBand();
  if (print.torusMode) pageLoop.torusPrint.reset(print.torusMode, page.view.patZoom);
  if (fluidy() || fluid.hasDomain()) fluid.ensureDomain(true, oldPicToDom);
  disc.namesMoved(); page.view.movedAt = performance.now();
  if (ps.was && ps.before && encode(page.view.m) !== ps.was) { page.hand.probe = { id: ps.id, before: ps.before }; page.hand.probedSlideId = ps.id; }
  if (!shown3() && moving) page.figure.layoutStale = true;
  else { page.figure.layoutStale = false; page.figure.L = retarget(page.figure.L, viewOf()); page.figure.now3 = page.figure.L; }
  if (page.choice.sel.length === 2) refreshPreview();
  say(); fluid.markDirty(); page.pane.dirty2 = page.pane.dirty3 = true;
  if (!shown2()) { if (paneBridge.want && print.kind === 'commas') paneBridge.stale = true; return null; }
  return moving ? paneBuild(true) : null;
}

function finishTopologyEdit(afterFn) {
  page.view.bandIs = undefined;
  buildCards(); say(''); say(); paneBuild(false); address(); redrawAll();
  if (afterFn) afterFn();
}
function cutNow() {
  flushSlide(false); ensureGeoFresh(); ensureLayoutFresh();
  if (page.choice.sel.length !== 2) return;
  finishMoves(); page.hand.farCut = null; page.view.zoomAxis = null; aim.loose = true;
  const [x, y] = page.choice.sel, before = { kind: page.view.m.kind, st: page.view.m.st, geo: page.view.m.geo }, oldPicToDom = fluid.captureOldPicToDom();
  const selectedEnds = page.choice.sel.map(endTokens(page.view.m).of).join('');
  const oldBase = usesScrollLayout(print.kind) || print.scrollFrame ? scrollBase() : null;
  let r;
  try { r = doCut(page.view.m, x, y); } catch (e) { say(String(e.message || e).replace(/^carve: /, ''), 'warn'); return; }
  pageFidelity.getSkipLog()?.recordEvent('cut', { label: 'apply', cutId: selectedEnds });
  if (oldBase) print.scrollFrame = scrollFrameAfter(before, oldBase, page.view.m, tcBase());
  try { print.theta = retie(before, page.view.m, print.theta); } catch { /* keep the angles */ }
  if (fluidy() || fluid.hasDomain()) fluid.ensureDomain(true, oldPicToDom);
  const view = viewOf();
  page.figure.phases = planCut(page.figure.L, view, { x: keyOf(x), y: keyOf(y), id: r.id, toward: stage.eye ? stage.eye() : null }); page.figure.phaseAt = 0;
  page.choice.sel = []; page.choice.pv = null; page.choice.openCut = r.id;
  finishTopologyEdit();
}
function joinNow(id) {
  flushSlide(false); ensureGeoFresh(); ensureLayoutFresh();
  finishMoves(); page.hand.farCut = null; page.view.zoomAxis = null; aim.loose = true;
  const oldPicToDom = fluid.captureOldPicToDom();
  doJoin(page.view.m, id);
  if (fluidy() || fluid.hasDomain()) fluid.ensureDomain(true, oldPicToDom);
  const view = viewOf();
  page.figure.phases = planJoin(page.figure.L, view, id); page.figure.phaseAt = 0;
  page.choice.sel = page.choice.sel.filter((e) => !(e.c !== undefined && e.c === id));
  if (page.choice.active === id) page.choice.active = null;
  if (page.choice.openCut === id) page.choice.openCut = null;
  refreshPreview();
  finishTopologyEdit();
}

const EYE0 = { az: -0.32, el: 0.2, zoom: 1, roll: 0 };
let fresh = { key: '', v: '', g: '' };
page.layout.urlDebug = parseToplineParam('', typeof location !== 'undefined' ? location.hash : '');
function fullAddress() {
  ensureLayoutFresh();
  const toplineOnNow = typeof document !== 'undefined' ? !document.documentElement.classList.contains('no-topline') : true;
  return buildFullAddress({
    m: page.view.m, viewOf, fresh, L: page.figure.L, chartKind: page.view.chartKind, sphereChart: activeSphereChart(), activeEuclidChart: activeEuclidChart(), opensIn,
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
    zipPos: zipView && zipView.isOpen() ? zipView.pos() : null,
    unfPos: unfView && unfView.isOpen() ? unfView.pos() : null,
    playPath: playCtrl.getPath(), centreAt: keptPlace()?.id ?? null, isPlayingGo: playCtrl.isOn(),
    printPaused: playCtrl.isPrintPaused(),
    printTime: print.kind === 'clocks' ? clocksView.pausedAt() : isDrawPrint(print.kind) ? drawView.pausedAt() : fluid.getWaveTime(),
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
function lookOf(hash, model) { return parseLookOf(hash, model, { prints: PRINTS, eye0: EYE0, flatChartOf, clampPatZoom, defaultTabOf }); }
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
  sub3Html = null; statusHtml = null; statusTone = ''; statusAuto = ''; cutBtnFlash = false; page.choice.openCut = null;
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
  if (look && look.zip !== null) zipUp(look.zip, true); else if (zipView && zipView.isOpen()) hushed(() => zipView.close({ focus: false }));
  if (!(look && look.unf !== null && unfoldUp(look.unf, true)) && unfView && unfView.isOpen()) hushed(() => unfView.close({ focus: false }));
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
  getPrint: () => print,
  getFluid: () => fluid, getGovernor: () => governor,
  getFidelity: () => fidelity, getPageFidelity: () => pageFidelity, getSkipLog: () => pageFidelity.getSkipLog(),
  getPlayCtrl: () => playCtrl, closeViewsNote, hostFoot: () => chromeUI.hostFoot(), sizeFigures, evalKagomeStatus, wovenKind, paneBuild, say, address, touch,
  request,
  onSetPrint: (kind, exact) => setPrint(kind, exact),
  toggleTimeColor: () => tcDialog.toggle(),
  isTimeColorOpen: () => tcDialog.isOpen(),
  getTcKeyOff: (still) => tcKeyOff(page.view.m, tcCardBase(), { still }),
  currentLoopProblem,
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

// "Time + Color" (his ask of Thu 10 Dec 2026): the card that gives each generator of the surface's group an offset in
// time and an offset of the colours (tc-ui.js), and the generator under the pointer drawn over the picture (tc-over.js).
// The surface's own piece for the fluid, whatever assignment is on: the fluid's own where it is this surface's, else
// built here once.
let tcBaseMemo = { key: '', base: null };
const tcFluidDomain = () => {
  const d = fluid && fluid.getDomain ? fluid.getDomain() : null;
  if (!d || !page.view.m || page.view.m.kind === 'B' || d.kind !== page.view.m.kind) return null;
  if (fluid.getDomainKey() === domainShapeKey(page.view.m)) return d;
  // (a slider is moving and the fluid's piece is a frame or two behind: its generators are the ones the offsets are said in)
  return d.tc && d.tc.sig === tcSigOf(page.view.m) && d.tc.uid === tcUid() ? d : null;
};
function tcBase() {
  if (!page.view.m || page.view.m.kind === 'B') return null;
  const d = tcFluidDomain();
  if (d) return d.tc ? d.tc.base : d;
  const key = domainShapeKey(page.view.m);
  if (tcBaseMemo.key !== key) { let base = null; try { base = baseFluidDomain(page.view.m); } catch { base = null; } tcBaseMemo = { key, base }; }
  return tcBaseMemo.base;
}
// (the piece whose generators the card lists. A rosette of more symmetries than the fluid has room for has a piece of
// its own for the Scrolls alone.)
const tcCardBase = () => tcBase() || (usesScrollLayout(print.kind) ? scrollBase() : null);
const tcOverlay = createTcOverlay({
  // (under the Clocks and the Scrolls, which have no fluid, a generator is drawn on the surface's own piece)
  // (and under every other print with no fluid, the Weave, the Chain, Draw: Play's list and Reload's light a generator
  //  there too. Until Thu 17 Dec 2026 nothing was drawn under those: his note of that day, 11:51, "hovering with a
  //  mouse on my computer it does nothing", was the Weave, not the mouse)
  canvas: $('tc-over'), getModel: () => page.view.m, getDomain: () => tcFluidDomain() || (fluidy() ? null : tcCardBase()), getDisc: () => disc, picToDom: picToDomMatrix,
  getGroup: () => { const b = tcCardBase(); return b ? tcGroup(b) : null; },
  onChange: () => { page.pane.dirty2 = true; if (fluid && (fluidy() || fluid.hasOverlay?.())) fluid.setOverlayDirty(true); request('tc-over'); },
});
tcDialog = createTcDialog({
  pop: $('tc-pop'), key: $('print-tc'), back: $('print-tc'), getBase: tcCardBase, overlay: tcOverlay,
  noFluid: () => usesScrollLayout(print.kind),
  // (the Scrolls are the Clocks standing still: they take the colours and no times. His note of Sat 12 Dec 2026,
  // 22:00, "the scrolls view should have the color offset editor, just like I have in Clockwork")
  still: () => print.kind === 'scrolls',
  // (every other floating dialog goes before Time + Color opens)
  onBeforeOpen: () => closePopups('tc'),
  onCentreGen: (base, setIdx, genIdx) => centreOnGen(base, setIdx, genIdx),
  onOpen: () => printMenuUI.syncTimeColorKey(),
  onClose: () => printMenuUI.syncTimeColorKey(),
  onTabSwitch: detail => pageFidelity.getSkipLog()?.recordEvent('tc-tab', detail),
  page,
});
// (the Clocks print, clocks-view.js: the assignment's plan on the surface's own piece. Where the Jets' fluid holds a
// piece of this very assignment the plan is the fluid's own, so that both prints count the copies alike.)
let clocksPlanMemo = { base: null, uid: -1, plan: null, problem: '' };
function currentLoopProblem() {
  if (print.kind === 'jets') return fluid.loopProblem();
  if (print.kind !== 'draw' && print.kind !== 'clocks') return '';
  return page.view.m && clocksPlanMemo.problem && clocksPlanMemo.uid === tcUid() && clocksPlanMemo.base === scrollBase() ? clocksPlanMemo.problem : '';
}
function clocksPlan(model, base) {
  const uid = tcUid(), d = tcFluidDomain();
  if (d && d.tc && d.tc.base === base && d.tc.uid === uid) return { tc: d.tc };
  if (clocksPlanMemo.base !== base || clocksPlanMemo.uid !== uid) {
    let plan = null;
    try { plan = tcPlanOn(model, base); } catch { plan = null; }
    const problem = !plan && tcAddressText(model)
      ? 'No solution found. ' + (tcInfo().problem || 'These offsets could not be applied.') : '';
    const previous = clocksPlanMemo.problem;
    clocksPlanMemo = { base, uid, plan, problem };
    if (previous || problem) printMenuUI.syncTimeColorKey();
  }
  return clocksPlanMemo.plan;
}
let scrollMemo = null;
function scrollBase() {
  const frame = print.scrollFrame;
  if (!frame && (!isRosette(page.view.m) || rosetteFlows(page.view.m))) return tcBase();
  const key = domainShapeKey(page.view.m);
  if (scrollMemo?.key !== key || scrollMemo.frame !== frame) {
    const base = scrollLayoutDomain(page.view.m, frame, tcBase());
    scrollMemo = { key, frame, base: base && tcGroup(base) ? base : tcBase() };
  }
  return scrollMemo.base;
}
clocksView = createClocksView({
  isShown: patternNeeded, pictureDue, requestFrame, cancelFrame,
  paneAnimating: () => disc.moving() || !!page.hand.glide || !!playCtrl.getPlay(),
  onFrame: (t) => {
    if (paintingTorus()) { pageLoop.torusPrint.paint(); return; }
    pageFidelity.recordFrame('pattern', t);
    const gm = clocksView?.getGpuMetrics?.() || null;
    if (gm) pageFidelity.meter.noteGpuMetrics(gm, t);
    pageFidelity.getSkipLog()?.noteFrameRendered?.(gm, { pane: 'pattern', drawPerfT: performance.now() });
  },
  onIdle: () => pageFidelity.endStreak('pattern'),
  shutterFrames: () => motionPacer.getConfig().shutter, getTier: () => (governor ? governor.tier : 0),
  canvas: $('clocks'), getModel: () => page.view.m, getBase: scrollBase, getPlan: clocksPlan, getDisc: () => disc,
  rawToPiece: picToPieceRaw, foldedToPiece: scrollToPiece,
  dark: isDark,
  // (a copy that came or went at once is a pop, and the page's meter counts it; the larger the copy, the worse)
  copyCheck: (aligned, eligible) => fidelity?.noteCopyCheck(aligned, eligible),
  layoutCheck: checked => fidelity?.noteLayoutCheck(checked),
  pop: (d) => {
    if (d.kind === 'local-figure-pop') fidelity?.noteLocalFigurePop({ ...d, source: print.kind });
    else fidelity?.noteTransition(print.kind + '-copies', {
      abrupt: true, score: Math.min(1, 0.25 + (d.px || 0) / 40), source: print.kind,
      copies: d.copies, px: d.px, lost: d.lost, gained: d.gained,
    });
  },
  redraw: () => { page.pane.dirty2 = true; request(print.kind); },
  // (the hyperbolic picture's motion since this was last asked, and how often the picture has been stood anew)
  cameraTravel: () => clocksCam.M,
  cameraMark: () => { const out = { M: clocksCam.M, serial: clocksCam.serial }; clocksCam.M = [1, 0, 0, 0, 1, 0, 0, 0, 1]; return out; },
});
// (the Draw print, draw-view.js and draw-ui.js: the canvas, and the hand and the bar. The view asks the hand for the
// drawing at each frame, and the hand asks the view for the piece: each is handed the other through these closures.)
const drawStore = (() => { try { const s = window.localStorage; s.getItem('orbiflow.draw.tool'); return s; } catch { return null; } })();
const drawView = createDrawView({
  isShown: patternNeeded, pictureDue, requestFrame, cancelFrame,
  paneAnimating: () => disc.moving() || !!page.hand.glide || !!playCtrl.getPlay(),
  // (its wheels and balls move while the pattern stands: those frames are the pattern's to the meters, as the Clocks')
  onFrame: (t) => {
    if (paintingTorus()) { pageLoop.torusPrint.paint(); return; }
    pageFidelity.recordFrame('pattern', t);
    pageFidelity.getSkipLog()?.noteFrameRendered?.(null, { pane: 'pattern', drawPerfT: performance.now() });
  },
  onIdle: () => pageFidelity.endStreak('pattern'),
  canvas: $('drawing'), getModel: () => page.view.m, getBase: scrollBase, getPlan: clocksPlan, getDisc: () => disc,
  rawToPiece: picToPieceRaw, foldedToPiece: scrollToPiece,
  dark: isDark,
  redraw: () => { page.pane.dirty2 = true; request('draw'); },
  getItems: (fr) => drawUi.itemsFor(fr), getPicked: () => drawUi.picked(), getPickedCopy: () => drawUi.pickedCopy(), onSet: () => drawUi.onSet(),
});
// (a drag draws while Draw is the print and the pattern is what a drag is on. With the scissors on it draws still,
// as a drag paints the Jets there, and a tap on one of the cut view's marks is the cut view's: a surface with
// something to cut opens with the scissors on, and Draw chosen there showed no bar and drew nothing)
const drawHandOn = () => isDrawPrint(print.kind) && drawView.isOn() && shown2();
const drawUi = createDrawUi({
  bar: $('draw-bar'), stage: stage2, view: drawView, store: drawStore, dark: isDark,
  currentLoopProblem,
  isOn: drawHandOn,
  cutTap: (p, unit) => { if (!page.layout.decomposing) return false; const hit = hitAt(p, unit); if (!hit) return false; choose(promote(hit)); return true; },
  // (where a pointer's event is on the picture: a pencil reports several places between two frames)
  placeOf: (e) => { const r = disc.rect(), x = e.clientX - r.left, y = e.clientY - r.top; return { at: disc.toPoint(x, y), xy: [x, y] }; },
  redraw: () => { page.pane.dirty2 = true; request('draw'); },
  onAct: (what) => { const sl = pageFidelity.getSkipLog(); if (sl) sl.recordAction('draw-' + what); },
});
drawSync = () => drawUi.sync();
const painting = () => (isDrawPrint(print.kind) ? drawUi.isPainting() : fluid.isPainting());
let drawWasOn = null;
function clocksSync() {
  const laid = usesScrollLayout(print.kind) && !!page.view.m && page.view.m.kind !== 'B', draws = laid && isDrawPrint(print.kind);
  clocksView.setOn(laid && !draws, print.kind === 'scrolls');
  drawView.setOn(draws);
  if (draws !== drawWasOn) { drawWasOn = draws; drawUi.sync(); }
}
// (whenever the pane has drawn its marks the commas are drawn again in that very frame: marks and commas are one picture)
// (and while the picture moves the pane takes the scrolls onto its own canvas, through its shutter: disc.js, underPaint)
{
  const paneDraw = disc.draw, under = (g) => clocksView.paintInto(g);
  disc.draw = (o) => {
    if (o && clocksView.isOn()) {
      o.underPaint = under;
      o.underMesh = clocksView.paintMesh;
    }
    const r = paneDraw.call(disc, o);
    // The sphere's canvas above the scrolls contains only the transparent
    // marks, names and rim. Expose them along with the scrolls.
    if (o?.kind === 'S' && o.underPaint && (o.marks || o.names?.some(Boolean))) o.sphereOverlay = $('c2');
    clocksSync(); clocksView.sync(o);
    return r;
  };
  // (on the sphere the Clocks have a shutter of their own, clocks-shutter-gl.js: while it is on, the pane says so for
  // them, so that the loop draws the sharp picture when the motion ends, and the meters know a blur is on)
  const info = disc.blurInfo, way = disc.renderPath;
  disc.blurInfo = () => {
    const b = info.call(disc), taps = clocksView.shuttered();
    if (!taps) return b;
    const marked = clocksView.exposedMarks();
    // (the moments stand over the exposure's whole length, so over one step there are that many fewer)
    const steps = clocksView.shutterSteps() || 1;
    return { ...b, blurActive: true, blurTaps: taps, effectiveTaps: Math.max(1, Math.floor(taps / steps)), blurPasses: clocksView.shutterPasses(), blurSteps: steps, marksInTex: marked, drewCones: marked };
  };
  disc.renderPath = () => (clocksView.shuttered() ? '2d-blur' : way.call(disc));
}
// (Draw goes round the pane as the Clocks do, in a block of its own laid round theirs: what he drew goes through the
// pane's shutter as the scrolls do, laid by the chip where it can be, draw-prims-gl.js. The Clocks are off while Draw
// is on, so their block hands this one's `o` on as it is, and gives the sphere its overlay for either. Their block
// stays theirs alone: the pane's tape, tools/pane-tape.mjs, plays that text by itself.)
{
  const laidDraw = disc.draw, underDrawn = (g) => drawView.paintInto(g);
  disc.draw = (o) => {
    if (o && drawView.isOn()) {
      o.underPaint = underDrawn;
      o.underMesh = drawView.paintMesh;
    }
    const r = laidDraw.call(disc, o);
    drawView.sync(o);
    return r;
  };
  // (on the sphere Draw has a shutter of its own too, and says so through the pane as the Clocks do)
  const info = disc.blurInfo, way = disc.renderPath;
  disc.blurInfo = () => {
    const b = info.call(disc), taps = drawView.shuttered();
    if (!taps) return b;
    const marked = drawView.exposedMarks(), steps = drawView.shutterSteps() || 1;
    return { ...b, blurActive: true, blurTaps: taps, effectiveTaps: Math.max(1, Math.floor(taps / steps)), blurPasses: drawView.shutterPasses(), blurSteps: steps, marksInTex: marked, drewCones: marked };
  };
  disc.renderPath = () => (drawView.shuttered() ? '2d-blur' : way.call(disc));
}
// (a change of the assignment is a new piece of surface for the fluid, which the loop takes up at its next frame, and
// a new address; the key in the list of prints says what is on)
tcListen((a, how) => {
  printMenuUI.syncTimeColorKey();
  if (!page.view.m) return;
  syncRingCopies();
  // (the same assignment said in the generators of a reshaped surface is no change of the picture: the address alone)
  // The pane is drawn again whatever the print: a stopped one has no clock to draw it by, and the Clocks stood with
  // the old offsets until something else moved (his note of Sat 12 Dec 2026, 21:53: "If my animation is stopped ...
  // if I change the generator offsets under time and color, it doesn't actually update them").
  if (!(how && how.rewrite)) { page.pane.dirty2 = true; if (fluid && fluidy()) fluid.markDirty(); }
  if (!(how && how.rewrite) && fluid && fluid.isOverlayActive?.()) fluid.ensureDomain(true);
  touch(); request('tc');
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
/** The picture, at home, is moved so that `target` stands in its middle (centre-pop.js, findSpecialTarget; play-controller.js, wayTarget). */
function moveToTarget(target) {
  if (!target) return;
  if (target.kind === 'S') {
    const p = target.p;
    if (p[2] < -0.999999) stepSphere(page.view.m.st, Math.PI, 0, 0);
    else pan(page.view.m, p, [0, 0, 1]);
    page.view.moves++; page.view.movedAt = performance.now();
  } else if (target.kind === 'E') {
    const p = target.p, ec = activeEuclidChart();
    if (isFrieze(page.view.m) && (ec === 'plane' || ec === 'ring')) {
      pan(page.view.m, [p[0], 0], [0, 0]);
      page.view.m.st.view[5] = 0;
      disc.carryFlat(-p[0], 0);
    } else {
      pan(page.view.m, [p[0], p[1]], [0, 0]);
      disc.carryFlat(-p[0], -p[1]);
    }
    if (page.view.m.euclid) fenceFlat();
    page.view.moves++; page.view.movedAt = performance.now();
  } else if (target.kind === 'H' && target.S) {
    if (dist(ORIGIN, target.p) > 1e-9) {
      moveStep({ S: target.S }, 0, true, true);
      settleAll();
      forgetCam(page.view.m);
    }
  }
}
/** After a move of Reload's: the picture is drawn anew, and Play goes on if it was on (`keepGo`: playCtrl.asked() of before the move). */
function afterCentreOn(keepGo) {
  pageLoop.resetRestOnCentre();
  paneBuild(false, true);
  refreshPreview();
  fluid.markDirty();
  page.pane.dirty2 = true;
  if (!(keepGo && playCtrl.takeUp(keepGo))) { request(); address(); }
}
/**
 * A place of Reload's list is brought to the middle. Play goes on through it: his note of Thu 17 Dec 2026, 09:53,
 * "When the thing is animating and I change a different camera view by a long press on reload, it shouldn't stop the
 * animation; the animation should continue." Until then the way home stopped Play, and so did every place.
 */
function centreOn(pt) {
  if (!page.view.m || page.view.m.kind === 'B' || !pt) { centre(); return; }
  const keepGo = playCtrl.asked();
  centre(keepGo);
  // (the scene is the picture's as it stands, and the picture has just gone home: the scene of before the move would
  //  give the place where it was seen from there, so that a place chosen twice, or from a view dragged aside, came
  //  to another spot on a flat or a round surface. The address does not change with the view, so the scene is told.)
  page.pane.scStale = true;
  const scNow = page.view.m.kind === 'H' ? scene(page.view.m, 8, { cache: false }) : ensureScene();
  moveToTarget(findSpecialTarget(page.view.m, pt, scNow));
  afterCentreOn(keepGo);
}
/**
 * A press on Reload while Play's path is a generator of the list (an orbit about Q3, the mirror ∗6–∗4): the generator
 * is brought to the middle, and Play goes on if it was on. His note of Wed 16 Dec 2026, 13:03: "if I selected a
 * trajectory like orbit 4 or orbit 6, then just a single click on the reset should center on the generator, so I can
 * orbit it more clearly." A generator that is one place's own (the turn about Q3) is centred as that place of Reload's
 * list is: one move for both. Says whether it did: with no generator chosen, or one that has no place of its own (a
 * slide of the plane, a spin), the caller goes home (wayHome).
 */
function centreOnWay() {
  if (!page.view.m || page.view.m.kind === 'B') return false;
  const dir = playCtrl.getPath().dir;
  if (dir === null || dir === undefined || typeof dir === 'number') return false;
  const id = playCtrl.wayPlace(dir), pt = id === null ? null : specialPointsOf(page.view.m).find((x) => x.id === id) || null;
  if (pt) { centreOn(pt); return true; }
  if (!playCtrl.wayTarget(dir, tcCardBase())) return false;
  const keepGo = playCtrl.asked();
  centre(keepGo);
  // (where the generator is, told anew from home: the picture has just moved)
  moveToTarget(playCtrl.wayTarget(dir, tcCardBase()));
  afterCentreOn(keepGo);
  return true;
}
/** Map a generator matrix `M` in domain `base` to a centre target `{ kind, p, S? }` in the current picture frame. */
function genTargetOf(base, M) {
  if (!page.view.m || page.view.m.kind === 'B' || !base || !M) return null;
  let what = null;
  try {
    const P = picToDomMatrix(page.view.m, base);
    if (!P) return null;
    const Mpic = page.view.m.kind === 'H' ? tidy(mul(inv(P.M), mul(M, P.M)))
      : page.view.m.kind === 'E' ? mul3(invIso('E', P.Vi), mul3(M, P.Vi))
        : page.view.m.kind === 'S' ? mul3(P.view, mul3(M, invIso('S', P.view))) : null;
    what = Mpic ? describeIso(page.view.m.kind, Mpic) : null;
  } catch { what = null; }
  return isoTargetOf(page.view.m.kind, what, { withLimit: true });
}
/** Right-clicking a generator row in Time + Color centres the picture on that generator (n-1219-125855). */
function centreOnGen(base, setIdx, genIdx) {
  if (!page.view.m || page.view.m.kind === 'B') return false;
  const b = base || tcCardBase();
  const gens = b ? tcGens(b, setIdx) : null;
  const g = gens && gens[genIdx];
  if (!g || !g.M) return false;
  if (!genTargetOf(b, g.M)) return false;
  const keepGo = playCtrl.asked();
  centre(keepGo);
  moveToTarget(genTargetOf(b, g.M));
  afterCentreOn(keepGo);
  touch();
  return true;
}
/** Right-clicking a generator chip inside Play's trajectory menu centres it without toggling Play (n-1219-125855). */
function centreOnWayId(wayId) {
  if (!page.view.m || page.view.m.kind === 'B' || !wayId) return false;
  const id = playCtrl.wayPlace(wayId), pt = id === null ? null : specialPointsOf(page.view.m).find((x) => x.id === id) || null;
  if (pt) { centreOn(pt); touch(); return true; }
  if (!playCtrl.wayTarget(wayId, tcCardBase())) return false;
  const keepGo = playCtrl.asked();
  centre(keepGo);
  moveToTarget(playCtrl.wayTarget(wayId, tcCardBase()));
  afterCentreOn(keepGo);
  touch();
  return true;
}
/**
 * The way home, by every hand: a press on Reload (and its hold where the surface has no place to list), the keys 0
 * and Home, a double click on the picture. A generator of the list chosen in Play is brought to the middle
 * (centreOnWay); with none, or one that has no place of its own, the picture goes home. Play goes on through either:
 * his note of Thu 17 Dec 2026, 13:51, "reload button … change the position shouldn't stop the rotation motion". Until
 * then a press with no place to go to stopped Play (a slide of the plane, a glide, the shortest closed geodesic), and
 * the keys and the double click stopped it whatever its path and never went to the generator.
 */
function wayHome() {
  const kept = keptPlace();
  if (kept) { centreOn(kept); return; }
  if (centreOnWay()) return;
  const keepGo = playCtrl.asked();
  centre(keepGo);
  // (Play as it was asked for, from home: it goes on at once, or waits for the pattern to be in sight with its key pressed)
  if (keepGo && !playCtrl.takeUp(keepGo)) address();
}
/** The place Reload goes to (page.choice.centreAt keeps its id): one of the surface's named places, or null for none. */
function keptPlace() {
  if (page.choice.centreAt === null || !page.view.m || page.view.m.kind === 'B') return null;
  return specialPointsOf(page.view.m).find((x) => x.id === page.choice.centreAt) || null;
}
/** A place was chosen in Reload's list: it comes to the middle and is kept; the kept one, pressed again, is put down and the picture goes home. */
function placeChosen(pt) {
  if (pt && pt.id === page.choice.centreAt) { page.choice.centreAt = null; wayHome(); touch(); return; }
  page.choice.centreAt = pt ? pt.id : null;
  centreOn(pt);
  touch();
}
/**
 * A path was chosen in Play's list by its key: its generator comes to the middle, as a press on Reload brought it
 * until now, and Play goes on if it was on. His note of Fri 18 Dec 2026, 09:24: "choosing a motion after the long
 * press, like the ∗6 or the ∗4, should automatically center the page appropriately, so the motion selector also
 * activates an appropriate centering command." A path with no place of its own (a slide of the plane) moves nothing.
 */
function wayChosen() {
  page.choice.centreAt = null;
  centreOnWay();
  // (his note of Sat 19 Dec 2026, 12:16: choosing a trajectory centres it and starts it right away)
  if (!playCtrl.isOn()) playCtrl.toggleByHand();
  touch();
}
/** The generator of a place of Reload's list is lit over the picture while a mouse, a Pencil or the keyboard is on the place (null: none). */
let placeLit = false;
function lightPlace(pt) {
  let M = null;
  try { M = pt ? playCtrl.placeMatrix(pt.id, tcCardBase()) : null; } catch { M = null; }
  if (M) { placeLit = true; tcOverlay.show(M); }
  else if (placeLit) { placeLit = false; tcOverlay.hide(); }
}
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
  if (zipView) zipView.theme();
  if (unfView) unfView.theme();
  drawView.touch(); drawUi.sync();
  fluid.markDirty(); page.pane.dirty2 = page.pane.dirty3 = true; request();
}

function fitMain() {
  if (!slotMain || chromeUI.isFull()) return;
  const top = Math.round(slotMain.getBoundingClientRect().top + (window.scrollY || 0));
  if (fitMain.top === top) return;
  fitMain.top = top;
  rootEl.style.setProperty('--main-top', top + 'px');
  invalidateLayouts();
  redrawAll();
}

const inputUI = installPageInputListeners({
  $, stage2, p2El, slotMain, decBtn, infoBtn, unfOpenBtn, guestKinds, wideMq, shortSideMq,
  getDisc: () => disc, getStage: () => stage, getFluid: () => fluid,
  getPaneBridge: () => paneBridge, getPlayCtrl: () => playCtrl, getGovernor: () => governor,
  getZipView: () => zipView, getUnfView: () => unfView, getFamous: () => catalogUI.famous,
  isBoth: both, isShown2: shown2, isShown3: shown3,
  cardsAreTabs, syncOpen, hitAt, playable, choose, cutNow, setMarks, marksOn, load, wayHome, figureAlone, resetFigure,
  movePattern, settleAll, panePush, refreshPreview, address, handOnPlay, unslide, clearGlide: () => { page.hand.glide = null; },
  setMain, setDecompose, setInfo,
  bookWalks: () => bookWalks(), bookGo: catalogUI.bookGo, infoUp, fullAddress, flatChartOf, activeChart, setChart,
  decode, openLook, holdTier: pageFidelity.holdTier, setScreenWatch: pageFidelity.setScreenWatch, setTopline: pageFidelity.setTopline,
  onToplineParam: (tl) => { page.layout.urlDebug = tl; touch(); },
  centreOnWayId,
  toyDue, setToy, fitMain, sizeLatencyCanvas,
  isPrintMenuOpen: printMenuUI.isPrintMenuOpen, closePrintMenu, isFull: chromeUI.isFull, setFull,
  centreManaged: true, syncPenHoverTarget: getPenHover.syncTarget,
  isTimeColorOpen: () => tcDialog.isOpen(), closeTimeColor: () => tcDialog.close(true),
  activeTouchPtrs, activeAllPtrs,
  request, isTypingTarget, isPainting: () => painting(),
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
    infoOpen: infoUp(), zipOpen: !!(zipView && zipView.isOpen()), unfoldOpen: !!(unfView && unfView.isOpen()),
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
  getPenTaps: inputUI.penTaps, getPenHover, getAbout: () => about, getZipView: () => zipView, getUnfView: () => unfView,
  getPrint: () => print, getMainTab: () => page.layout.mainTab, surfaceViews,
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
