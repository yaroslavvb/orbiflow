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
import { PLAY, createPlayController } from './play-controller.js';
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
import { createPageState } from './page-state.js';
import { shaderCompile } from './shader-compile.js';
import { createShaderProgressUI, firstBusy } from './shader-progress-ui.js';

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

let m = null;
let feats = [], featAt = new Map();
let L = null, now3 = null;
let phases = [], phaseAt = 0;
let sel = [], pv = null;

let collar = null, collarFor = '';
let sharpAnchor = null;
let dirty2 = true, dirty3 = true, sc = null, scStale = true, scOnlyLines = false, scMoves = -1, scKey = '', tagsSeeded = false, layoutStale = false;
let fluid = null, pendingSlide = null;
let geoStale = false, slideUntil = 0, slideRestTimer = 0, collarFast = false;
let cutInkCached = '#0f766e';
let sub3Html = null, statusHtml = null, statusTone = '', statusAuto = '', cutBtnFlash = false;

function ensureGeoFresh() {
  if (!geoStale) return;
  geoStale = false;
  if (m && m.kind === 'H') {
    const oldPicToDom = fluid ? fluid.captureOldPicToDom() : null;
    refresh(m);
    holdBand();
    if ((fluidy() || (fluid && fluid.hasDomain())) && fluid) fluid.ensureDomain(true, oldPicToDom);
  }
}
function ensureLayoutFresh() {
  if (!layoutStale || !m || !L) return;
  layoutStale = false;
  L = retarget(L, viewOf());
  now3 = L;
}

const sub3El = $('sub3'), statusEl = $('status'), cutBtnEl = $('cut'), cutBtn2El = $('cut2');
let twisting = null, twistOff = 0;
let active = null, glide = null, goCaught = false, probe = null, probedSlideId = null, slid = null;
let home = ORIGIN.slice(), gone = [1, 0, 0, 0, 1, 0, 0, 0, 1];
// (the hyperbolic picture's own motion since the Clocks last looked: clocks-view.js tells by it which copy of one
// frame is which copy of a later one, whatever tile the picture has been stood on in between. `serial` counts the
// times the picture was stood anew, with no motion to say where it went.)
const clocksCam = { M: [1, 0, 0, 0, 1, 0, 0, 0, 1], serial: 0 };
const clocksCamAnew = () => { clocksCam.M = [1, 0, 0, 0, 1, 0, 0, 0, 1]; clocksCam.serial++; };
let playRide = null, trip = 0, moves = 0;
let movedAt = 0;
const PAT_ZOOM_MIN = 0.35, PAT_ZOOM_MAX = 8.0, PAT_ZOOM_MAX_H = Infinity;
const patZoomMax = (kind = (m ? m.kind : 'H')) => (kind === 'H' ? Math.min(PAT_ZOOM_MAX_H, chartZoomMax(chartKind)) : (kind === 'E' && typeof activeEuclidChart === 'function' && activeEuclidChart() === 'ring' ? 3.2 : PAT_ZOOM_MAX));
const clampPatZoom = (z, kind) => (Number.isFinite(z) && z > 0 ? Math.max(PAT_ZOOM_MIN, Math.min(patZoomMax(kind), z)) : 1);
let patZoom = 1, patLogZoom = 0, zKeyHeld = false;
const paintingTorus = () => print.torusMode === 'paint';
const patternNeeded = () => shown2() || paintingTorus() || print.torusMode === 'tiled';
const renderChart = () => paintingTorus() ? (m.kind === 'H' ? 'disc' : 'plane') : activeChart();
const renderFlatChart = () => paintingTorus() ? 'plane' : activeEuclidChart();
const renderMarks = () => !paintingTorus() && marksOn();
const renderZoom = () => paintingTorus() ? disc.zoom : patZoom;
const isTypingTarget = (el) => !!(el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable));
const unslide = () => { if (slid !== null) { slid = null; sayAnew(); } };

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
const patZoomMin = () => (isRosette(m) ? Math.max(PAT_ZOOM_MIN, ROSETTE_ZOOM_MIN) : m && m.kind === 'H' ? Math.max(PAT_ZOOM_MIN, chartZoomMin(chartKind)) : PAT_ZOOM_MIN);
const lockedRosette = () => isRosette(m) && activeEuclidChart() === 'plane' && rosetteLocked(m.st.rosette);
const ROSETTE_GRIP_PX = 28;
const rosettePoint = () => { const c = 0.5 * ROSETTE_CELL, V = m.st.view; return [V[0] * c + V[1] * c + V[2], V[3] * c + V[4] * c + V[5], 1]; };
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
let printWant = HOME_PRINT;
let printExplicit = false;
const canUseFnPrint = (model) => !!model && model.kind !== 'B' && !noPrintOn(model, FN_PRINT) && !(isFrieze(model) && poorOnFrieze(FN_PRINT));
const poorOnFrieze = (kind) => !figured(kind) && kind !== 'fluid' && !jetsLike(kind) && !usesScrollLayout(kind);
const strandy = () => !figured(print.kind) && print.kind !== 'weave' && print.kind !== 'kagome' && print.kind !== 'fluid' && !jetsLike(print.kind) && !usesScrollLayout(print.kind);
const fluidy = () => print.kind === 'fluid' || jetsLike(print.kind);
let marksHis = null;
// (the Pants open without the group's marks, as the Jets do: a handle's waist is one of the layer's own cuts, and its
// mark is a second line of another colour along it, on some of the cuts and not on the others)
const marksDefault = () => !((print.kind === 'jets' && !!(fluid && fluid.hasDomain())) || print.kind === 'pants');
const marksOn = () => (marksHis === null ? marksDefault() : marksHis);
const woven = () => print.kind === 'weave' || print.kind === 'kagome';

const viewOf = () => ({ orders: m.st.orders, pieces: piecesOf(m), cuts: cutsOf(m) });
const cutNo = (id) => { const i = cutsOf(m).findIndex((c) => c.id === id); return i < 0 ? '' : String(i + 1); };
const isFeat = (e) => featAt.has(keyOf(e));
const label = (e) => (isFeat(e) ? featAt.get(keyOf(e)).name : 'cut ' + cutNo(e.c));
const across = (ps, i, e) => (e.s !== undefined ? -1 : ps.findIndex((q, k) => k !== i && (q.ends || []).some((x) => x.c === e.c && x.s === undefined)));
const isFixedCut = (c) => !!(c && (c.o !== undefined || c.mir !== undefined || c.crown !== undefined || c.cross !== undefined || c.arc !== undefined || c.halfFunnel !== undefined || c.elementary || c.twoCrown || c.fixed));

function carvedSide(id) {
  const c = cutsOf(m).find((q) => q.id === id);
  if (c && isFixedCut(c)) return (c.sides || []).flat().map((k) => featAt.get(k)).filter(Boolean).map((x) => x.i);
  const ps = piecesOf(m), ab = ps.map((p, i) => i).filter((i) => (ps[i].ends || []).some((e) => e.c === id && e.s === undefined));
  if (ab.length !== 2) return [];
  const side = (start) => {
    const seen = new Set([start]), todo = [start], fs = [];
    while (todo.length) {
      const i = todo.pop();
      for (const e of ps[i].ends || []) {
        if (isFeat(e)) { fs.push(featAt.get(keyOf(e)).i); continue; }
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
  const ps = piecesOf(m), cuttable = (p) => (p.ends || []).length >= 4;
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
let flagsSnap = getFlags(), knobsSnap = getKnobs();
onFlagsChange(() => {
  flagsSnap = getFlags();
  if (pageLoop) pageLoop.invalidateBareFluidRimKey();
  if (fluid && fluidy()) { fluid.setOverlayDirty(true); dirty2 = true; }
});
onKnobsChange(() => { knobsSnap = getKnobs(); });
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

let eyeAt = null, guestEye = null, guestFrame = null, guestFigure = null, guestOpaque3 = false, eyeSeen = null;
let inTick = false, lastPanAddrAt = -Infinity, lastWheelAt = -Infinity, lastInputAt = 0, lastGestureTouch = false;
const activeTouchPtrs = new Set(), activeAllPtrs = new Set();

// (one bar for what takes long: the shaders' making, and the solve of a time reversal in the Jets, added below)
const longWork = firstBusy(shaderCompile);
createShaderProgressUI($('shader-progress'), longWork);

const stage = createStage3($('c3'), $('labels3'), {
  asyncCompile: true,
  onShadersReady: () => { dirty3 = true; request(); },
  sideKeysShift: () => bookWalks(),
  onTap: (end) => { if (!decomposing) return; choose(end ? promote(endOf(end)) : null); },
  onChange: () => {
    const veiledNow = !!(guestOpaque3 || (stage.veiled && stage.veiled().on));
    if (pageLoop && !veiledNow) pageLoop.fstate.drewSurface3 = true;
    if (guestEye) guestEye();
    if (sel.length === 2 && eyeAt) { const e = stage.eye(); if (e[0] * eyeAt[0] + e[1] * eyeAt[1] + e[2] * eyeAt[2] < 0.9945) { dirty3 = true; request(); } }
    const v = stage.view, k = v ? v.az + '|' + v.el + '|' + v.zoom + '|' + v.roll : '';
    if (k !== eyeSeen) { const first = eyeSeen === null; eyeSeen = k; if (!first) { touch(); const sl = pageFidelity.getSkipLog(); if (sl) sl.recordAction('surface-turn'); } }
  },
  onFrame: (at, pace) => pageFidelity.recordFrame('surface', at, pace),
  onIdle: () => pageFidelity.endStreak('surface'),
  onStill: (at) => pageFidelity.syncMon.idle(at),
  pacer: motionPacer,
  loop,
  perf,
  isWheelZoomKey: () => zKeyHeld,
});

fluid = createFluidLoop({
  asyncCompile: true,
  getTorusCell: () => pageLoop?.torusPrint?.fluidCell,
  canvas: $('c2'),
  stage2,
  fluidBarEl: $('draw-btn'),
  fluidBtns: [$('draw-btn')].filter(Boolean),
  onJetsLook: () => { printMenuUI.syncJetStyle(); if (m) address(); pageFidelity.markViewSwitch(); const sl = pageFidelity.getSkipLog(); if (sl) { sl.onViewChange('jets-look'); sl.recordAction('jets-look'); } },
  getModel: () => m,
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
  getUhpAngle: () => uhpAngle,
  getRiemannView: () => riemannView,
  getCellScale: () => disc.cellScale,
  getMotionShutter: () => motionPacer.getConfig().shutter,
  isDark,
  getTier: () => (governor ? governor.tier : 0),
  isShown2: patternNeeded,
  isDecomposing: () => decomposing,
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
knobsSnap = getKnobs();
// ("Time + Color", tc-store.js: an assignment is looked at under the prints that take one alone: motifs.js, takesTc)
tcSetLiveTest(() => takesTc(print.kind));

let disc = null;
disc = createDisc($('c2'), {
  asyncCompile: true,
  onShadersReady: () => { dirty2 = true; request(); },
  onTap: (p, unit) => { if (!decomposing) { if (!goCaught) playAt(p, unit); return; } const hit = hitAt(p, unit); choose(hit ? promote(hit) : null); },
  onPan: (from, to, batch = false, anew = false, source = 'drag') => {
    const sl = pageFidelity.getSkipLog(); if (sl) sl.recordAction(source);
    glide = null; handOnPlay(); unslide();
    if (!inTick) pageLoop.beforePan();
    const meter = pageFidelity.getPanDrift(), sample = meter?.begin(m, disc, source);
    const moved = movePattern(from, to, batch, anew, sample);
    if (sample) meter.finish(sample, m, disc, from, to, moved !== false);
  },
  onTurn: (p, a) => {
    const sl = pageFidelity.getSkipLog(); if (sl) sl.recordAction('turn');
    glide = null; handOnPlay(); unslide();
    if (!inTick) pageLoop.beforePan();
    turnPattern(p, a);
  },
  onPanEnd: () => {
    settleAll();
    if (!inTick) panePush(false);
    probedSlideId = null;
    fluid.setOverlayDirty(true);
    dirty2 = true;
    request();
    later('pan.address', () => {
      const now = performance.now();
      if (disc.hasHand() || disc.moving() || now - lastPanAddrAt < 350) { touch(); return; }
      lastPanAddrAt = now;
      address();
    });
  },
  onMotion: () => request(),
  onReset: () => wayHome(),
  onZoom: (factor, x, y, fromTwin = false, source, dLogZ = NaN) => {
    glide = null; unslide();
    const res = zoomPattern(factor, x, y, dLogZ);
    const sl = pageFidelity.getSkipLog();
    if (sl) {
      if (typeof sl.recordZoom === 'function') {
        const box = disc.rect();
        sl.recordZoom(patZoom, box.width > 0 && Number.isFinite(x) ? x / box.width : null,
          box.height > 0 && Number.isFinite(y) ? y / box.height : null, fromTwin, source);
      }
      else sl.recordAction('zoom');
    }
    return res;
  },
  isWheelZoomKey: () => zKeyHeld,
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

// The page's state as records (page-state.js), a façade over the lets that hold it: each accessor reads or writes
// its let where it stands, and is never called before that let has run, like the getters it stands beside.
const page = createPageState({
  get m() { return m; }, set m(v) { m = v; },
  get feats() { return feats; }, set feats(v) { feats = v; },
  get featAt() { return featAt; }, set featAt(v) { featAt = v; },
  get chartKind() { return chartKind; }, set chartKind(v) { chartKind = v; },
  get uhpAngle() { return uhpAngle; }, set uhpAngle(v) { uhpAngle = v; },
  get riemannView() { return riemannView; }, set riemannView(v) { riemannView = v; },
  get patZoom() { return patZoom; }, set patZoom(v) { patZoom = v; },
  get home() { return home; }, set home(v) { home = v; },
  get gone() { return gone; }, set gone(v) { gone = v; },
  get trip() { return trip; }, set trip(v) { trip = v; },
  get moves() { return moves; }, set moves(v) { moves = v; },
  get movedAt() { return movedAt; }, set movedAt(v) { movedAt = v; },
  get sel() { return sel; }, set sel(v) { sel = v; },
  get pv() { return pv; }, set pv(v) { pv = v; },
  get active() { return active; }, set active(v) { active = v; },
  get printWant() { return printWant; }, set printWant(v) { printWant = v; },
  get marksHis() { return marksHis; }, set marksHis(v) { marksHis = v; },
  get openCut() { return openCut; }, set openCut(v) { openCut = v; },
  get glide() { return glide; }, set glide(v) { glide = v; },
  get pendingSlide() { return pendingSlide; }, set pendingSlide(v) { pendingSlide = v; },
  get slideUntil() { return slideUntil; }, set slideUntil(v) { slideUntil = v; },
  get slideRestTimer() { return slideRestTimer; }, set slideRestTimer(v) { slideRestTimer = v; },
  get probe() { return probe; }, set probe(v) { probe = v; },
  get probedSlideId() { return probedSlideId; }, set probedSlideId(v) { probedSlideId = v; },
  get goCaught() { return goCaught; }, set goCaught(v) { goCaught = v; },
  get twisting() { return twisting; }, set twisting(v) { twisting = v; },
  get twistOff() { return twistOff; }, set twistOff(v) { twistOff = v; },
  get zKeyHeld() { return zKeyHeld; }, set zKeyHeld(v) { zKeyHeld = v; },
  get inTick() { return inTick; }, set inTick(v) { inTick = v; },
  get lastPanAddrAt() { return lastPanAddrAt; }, set lastPanAddrAt(v) { lastPanAddrAt = v; },
  get lastWheelAt() { return lastWheelAt; }, set lastWheelAt(v) { lastWheelAt = v; },
  get lastInputAt() { return lastInputAt; }, set lastInputAt(v) { lastInputAt = v; },
  get lastGestureTouch() { return lastGestureTouch; }, set lastGestureTouch(v) { lastGestureTouch = v; },
  get L() { return L; }, set L(v) { L = v; },
  get now3() { return now3; }, set now3(v) { now3 = v; },
  get phases() { return phases; }, set phases(v) { phases = v; },
  get phaseAt() { return phaseAt; }, set phaseAt(v) { phaseAt = v; },
  get layoutStale() { return layoutStale; }, set layoutStale(v) { layoutStale = v; },
  get eyeAt() { return eyeAt; }, set eyeAt(v) { eyeAt = v; },
  get eyeSeen() { return eyeSeen; }, set eyeSeen(v) { eyeSeen = v; },
  get guestEye() { return guestEye; }, set guestEye(v) { guestEye = v; },
  get guestFrame() { return guestFrame; }, set guestFrame(v) { guestFrame = v; },
  get guestFigure() { return guestFigure; }, set guestFigure(v) { guestFigure = v; },
  get guestOpaque3() { return guestOpaque3; }, set guestOpaque3(v) { guestOpaque3 = v; },
  get cuffSet() { return cuffSet; }, set cuffSet(v) { cuffSet = v; },
  get zipSteps() { return zipSteps; }, set zipSteps(v) { zipSteps = v; },
  get addrQuiet() { return addrQuiet; }, set addrQuiet(v) { addrQuiet = v; },
  get mainTab() { return mainTab; }, set mainTab(v) { mainTab = v; },
  get decomposing() { return decomposing; }, set decomposing(v) { decomposing = v; },
  get toy() { return toy; }, set toy(v) { toy = v; },
  get toyAsked() { return toyAsked; }, set toyAsked(v) { toyAsked = v; },
  get addrLast() { return addrLast; }, set addrLast(v) { addrLast = v; },
  get dirty2() { return dirty2; }, set dirty2(v) { dirty2 = v; },
  get dirty3() { return dirty3; }, set dirty3(v) { dirty3 = v; },
  get sc() { return sc; }, set sc(v) { sc = v; },
  get scStale() { return scStale; }, set scStale(v) { scStale = v; },
  get scOnlyLines() { return scOnlyLines; }, set scOnlyLines(v) { scOnlyLines = v; },
  get scMoves() { return scMoves; }, set scMoves(v) { scMoves = v; },
  get scKey() { return scKey; }, set scKey(v) { scKey = v; },
  get tagsSeeded() { return tagsSeeded; }, set tagsSeeded(v) { tagsSeeded = v; },
  get collar() { return collar; }, set collar(v) { collar = v; },
  get collarFor() { return collarFor; }, set collarFor(v) { collarFor = v; },
  get collarFast() { return collarFast; }, set collarFast(v) { collarFast = v; },
  get sharpAnchor() { return sharpAnchor; }, set sharpAnchor(v) { sharpAnchor = v; },
  get cutInkCached() { return cutInkCached; }, set cutInkCached(v) { cutInkCached = v; },
  get flagsSnap() { return flagsSnap; }, set flagsSnap(v) { flagsSnap = v; },
  get knobsSnap() { return knobsSnap; }, set knobsSnap(v) { knobsSnap = v; },
});

const paneBridge = createPaneBridge({
  canvas: p2El,
  stage2,
  perf,
  spanPanePush: spans.spanPanePush,
  finishGlSync,
  getModel: () => m,
  getFeats: () => feats,
  getPrint: () => print,
  getDisc: () => disc,
  getClocksView: () => clocksView,
  getTimes: () => times,
  getPatZoom: () => patZoom,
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
  if (!pane || !paneBridge.want || !m || m.kind !== 'H' || m.st.elementary || chartKind !== 'disc' || print.kind !== 'commas' || cusped(m.st) || funnelled(m.st)) { paneOff(); return null; }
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
  getModel: () => m,
  // At the delayed mesh read, verify the highlighted ends still agree
  // with the renderer. The address at report time can name a later tap.
  getCutSelection: selected => {
    if (!sel.length || selected?.size !== sel.length || !sel.every(e => selected.has(keyOf(e)))) return null;
    const token = sel.map(endTokens(m).of).join('');
    return token.length === sel.length ? token : null;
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
  getGlide: () => glide,
  getPendingSlide: () => pendingSlide,
  getSlideUntil: () => slideUntil,
  getSlideSettleFrames: () => pageLoop.getSlideSettleFrames(),
  decSlideSettleFrames: () => pageLoop.decSlideSettleFrames(),
  getFrameDrawCount: () => pageLoop.getFrameDrawCount(),
  getLastFrameBlurred: () => pageLoop.getLastFrameBlurred(),
  getLastWheelAt: () => lastWheelAt,
  isInTick: () => inTick,
  // Only the visible stage belongs in the fidelity and blank-frame probes.
  isShown2: () => shown2() || print.torusMode === 'tiled',
  isShown3: () => shown3() && print.torusMode !== 'tiled',
  isGuestOpaque3: () => guestOpaque3,
  getUnfView: () => unfView,
  getZipView: () => zipView,
  fluidy,
  activeChart: () => activeChart(),
  isRosette,
  getPatZoom: () => patZoom,
  getUhpAngle: () => uhpAngle,
  getRiemannView: () => riemannView,
  getTimes: () => times,
  fitMain: () => { if (typeof fitMain === 'function') fitMain(); },
  request,
  markDirty3: () => { dirty3 = true; },
  onKnobsRefresh: (k) => { knobsSnap = k; },
  onTierInvalidate: () => {
    if (fluid && fluidy()) fluid.markDirty();
    dirty2 = true;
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
let zoomAxis = null;
function openAxis(saved = false) {
  zoomAxis = chartKind === 'uhp' && m?.kind === 'H' ? catalogAxis(m, uhpAngle, saved) : null;
}
let chartKind = chartOf(initHref), uhpAngle = 0, sphereChart = sphereChartOf(initHref);
const activeSphereChart = () => {
  const sub = m && m.kind === 'S' ? sphereSubtype(m) : null;
  if (sub === 'centro' && sphereChart === 'lambert') return 'projdisc';
  if (sub === 'noncentro' && sphereChart === 'projdisc') return 'lambert';
  return sphereChart;
};
const opensIn = (sub) => defaultEuclidChart(sub);
const flatChartOf = (text, sub) => euclidChartOf(text, sub);
let wpChart = flatChartOf(initHref, 'wallpaper'), fzChart = flatChartOf(initHref, 'frieze'), roChart = flatChartOf(initHref, 'rosette');
const activeEuclidChart = () => { const sub = euclidSubtype(m); return sub === 'rosette' ? roChart : sub === 'frieze' ? fzChart : wpChart; };
const setActiveEuclidChart = (c) => {
  const sub = euclidSubtype(m) || 'wallpaper', nc = normEuclidChart(c, sub);
  if (sub === 'rosette') roChart = nc; else if (sub === 'frieze') fzChart = nc; else wpChart = nc;
  return nc;
};
let riemannView = defaultRiemannView('wallpaper'), lastRiemannSubtype = 'wallpaper';
const activeChart = () => (m && m.kind === 'S' ? activeSphereChart() : m && m.kind === 'E' ? activeEuclidChart() : chartKind);
const activeRingCopies = () => {
  if (!m || m.kind !== 'E' || !isFrieze(m)) return EUCLID_RING_COPIES;
  if (!takesTc(print.kind)) return EUCLID_RING_COPIES;
  const d = tcFluidDomain();
  if (d) return ringCopies(ringPeriodOf(d));
  const base = tcBase();
  const plan = base ? clocksPlan(m, base) : null;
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
    subtype: euclidSubtype(m) || 'wallpaper', zoom: patZoom, scaleE: disc.scaleE, cellScale: disc.cellScale, riemannView, ringCopies: copies,
  });
};
const syncLockY = () => { disc.lockY = isFrieze(m) && activeEuclidChart() === 'plane'; };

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
  still, getModel: () => m, getChartKind: () => chartKind, getSphereChart: () => activeSphereChart(), activeEuclidChart,
  getWorkEl: () => $('work'), getC2El: () => $('c2'), getTabPatternEl: () => $('tab-pattern'),
  isUnfoldOpen: () => !!(unfView && unfView.isOpen()),
  setChart: (kind) => setChart(kind), closePrintMenu: (r) => closePrintMenu(r), hostFoot: () => chromeUI.hostFoot(),
  whyNot: (id) => (m && m.kind === 'H' && isRadialChart(id) && !radialViewDraws(print.kind) ? RADIAL_WHY : ''),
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
  if (m && m.kind === 'B') return;                                  // (a bad orbifold's picture is a diagram: it has no marks)
  if (on === marksOn()) { marksHis = on; return; }
  marksHis = on;
  endStreak();
  if (!fluidy()) paneBuild(false, false);
  fluid.markDirty();
  scStale = true; dirty2 = true; request();
  if (!quiet) { const sl = pageFidelity.getSkipLog(); if (sl) sl.recordEvent('marks', { to: on ? 'on' : 'off' }); address(); }
}

const funnelAim = createFunnelAim({
  getModel: () => m, getChartKind: () => chartKind, getUhpAngle: () => uhpAngle,
  moveStep: (step, halved, batch, aiming) => moveStep(step, halved, batch, aiming),
  weaveOpts: WEAVE,
  page,
});
const { aim, aims, aimTilt, aimLook, aimNow, aimKept, aimedDisc, railAlong, railUhp, uhpAngleFor } = funnelAim;

// THE BAND (chart.js; his note of Sat 12 Dec 2026, 22:03). The picture stands on it by a line of the surface
// (band-line.js): level, and bandDepth under the middle of the picture, 0 as it opens. bandLost: something else than a
// hand has moved the picture, and where the line lies is looked up when it is next wanted. bandIs: which line of the
// surface it is, asked as a slider is taken; undefined: not asked yet.
let bandDepth = 0, bandLost = false, bandIs;
const onBand = () => !!m && m.kind === 'H' && chartKind === 'band';
const bandNow = () => { if (bandLost) { bandLost = false; bandIs = undefined; const go = playCtrl.getPlay(); bandDepth = go && go.kind === 'go' && !(go.len > 0) ? 0 : bandDepthOf(m); } return bandDepth; };
/** For the checks: which line it is, the repeat along it, how far the middle is above it, and how far the nearest line of its kind lies off the place that says (0: it is there). */
function bandState() {
  if (!onBand()) return null;
  const depth = bandNow(), want = [0, Math.cosh(depth), -Math.sinh(depth)], lines = bandLines(m), l = bandLineOf(m);
  const off = Math.min(...lines.concat(lines.loops || []).map((q) => Math.min(...[1, -1].map((s) => Math.max(...want.map((v, i) => Math.abs(s * q.n[i] - v)))))));
  return { kind: l.kind, len: lines.length ? lines[0].len : 0, depth, off: lines.length ? off : 0 };
}
/** Stand the picture on the band's line: the copy of it that is nearest, level across the middle. */
function openBand() {
  const S = onBand() ? toBandView(m) : null;
  if (S) moveStep({ S }, 0, true, true);
  bandDepth = 0; bandLost = false; bandIs = undefined;
}
/** A slider has changed the surface: its line stays where it lay. */
function holdBand() {
  if (!onBand()) return;
  const S = heldLevel(m, bandNow(), bandIs || null);
  if (S) moveStep({ S, depthAt: () => bandDepth }, 0, true, true);
}
/**
 * Leaving the band for another chart. On the band the picture is turned so that its line lies level; every other chart has
 * a rule of its own for how a picture stands that has been moved from its opening place, and the picture is turned about
 * its middle to stand so ("the picture is never left turned"): as one slide from home leaves it on the disc, with the same
 * point of the rim up where home has a point up (an aimed surface, the half-plane).
 */
function leaveBand(kind) {
  if (!onBand()) return;
  const up = kind === 'uhp' && cusped(m.st) ? defaultUhpAngle(m) : 0;
  let a = -turnOf(gone);
  if (kind === 'uhp' || isAimedModel(m)) { const X = apply(gone, [Math.sin(up), Math.cos(up), 1]); a = Math.PI / 2 - up - Math.atan2(X[1], X[0]); }
  if (Number.isFinite(a) && Math.abs(Math.sin(a / 2)) > 1e-9) moveStep({ S: rot(a) }, 0, true, true);
}

/**
 * A radial view's own number is set (the view's card): how far its rim is, or how far the soft disc is pulled back. The
 * picture is another from then on: the scene, the ink's place in it and the address follow.
 */
function setChartParam(v) {
  if (!m || m.kind !== 'H' || !isRadialChart(chartKind)) return;
  const was = radialParam(chartKind), now = setRadialParam(chartKind, v);
  if (now === was) return;
  fidelity.suppress(450);
  moves++;
  scStale = true; dirty2 = true;
  if (fluid) fluid.markDirty();
  movedAt = performance.now();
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
  if (isHyp && isRadialChart(kind) && m && m.kind === 'H' && !radialViewDraws(print.kind)) return;
  fidelity.suppress(450);
  pageFidelity.resetFidelityZoom(patZoom || 1);
  const sub = isEuclid ? (euclidSubtype(m) || 'wallpaper') : null;
  const sSub = isSphere && m && m.kind === 'S' ? sphereSubtype(m) : null;
  const nc = isSphere ? normSphereChart(kind, sSub) : isEuclid ? normEuclidChart(kind, sub) : kind;
  const changed = isSphere ? nc !== activeSphereChart() : isEuclid ? nc !== activeEuclidChart() : kind !== chartKind;
  const keepGo = quiet ? null : playCtrl.asked();
  const upWas = aimTilt(), sure = !!m && aims() && aim.top && !aim.loose;
  if (isSphere) {
    sphereChart = nc;
    disc.setChart(nc);
    if (m && m.kind === 'S') disc.setPeircePan(m.st.peircePan);
  } else if (isEuclid) {
    setActiveEuclidChart(nc);
    if (lastRiemannSubtype !== sub) { riemannView = defaultRiemannView(sub); lastRiemannSubtype = sub; }
    if (disc.setEuclidSubtype) disc.setEuclidSubtype(sub);
    syncRingCopies();
    disc.setChart(nc);
    if (disc.setRiemannView) disc.setRiemannView(riemannView);
    syncLockY();
  } else {
    const deepWas = disc.deep ? disc.deep() : null;
    if (changed && deepWas) {
      const boxS = disc.rect();
      const ex = exitDeepToChart({ ...deepWas, logZ: Math.min(deepWas.logZ, Math.log(16)) }, boxS.width, boxS.height, disc.RpxBase(), disc.SBase());
      disc.setDeep(null);
      if (m && m.kind === 'H') { applyDeepShift(ex.T_exit); forgetCam(m); }
      patLogZoom = ex.logZ; patZoom = safeLinearZoom(patLogZoom);
      if (disc.setZoom) disc.setZoom(patZoom);
    }
    if (changed && chartKind === 'band') leaveBand(kind);
    chartKind = kind;
    if (patZoom < patZoomMin()) { setZoom(patZoomMin(), true); pageFidelity.resetFidelityZoom(patZoom); }
    if (patZoom > patZoomMax('H')) { setZoom(patZoomMax('H'), true); pageFidelity.resetFidelityZoom(patZoom); }
    if (kind !== 'uhp' && m && m.kind === 'H') {
      for (let k = 0; k < 3; k++) {
        const C = fence(m);
        if (!C) break;
        if (Array.isArray(C)) { gone = tidy(mul(C, gone)); clocksCam.M = mul(C, clocksCam.M); }
        settleAll();
      }
      forgetCam(m);
    }
    uhpAngle = m && m.kind === 'H' ? (sure && kind === 'uhp' && upWas === 0 ? 0 : uhpAngleFor(m, chartKind)) : 0;
    if (changed) openAxis();
    disc.setChart(chartKind, uhpAngle);
    if (changed) openBand();
  }
  if (changed && disc.setViewOffset) disc.setViewOffset(0, 0);
  syncChartUI();
  syncGo();
  if (!isSphere && !isEuclid && m && m.kind === 'H' && unfView && unfView.isOpen()) unfView.setChart(chartKind);
  if (m) { if (aimTilt() !== upWas) { aim.top = aim.bot = false; } aimNow(true); }
  if (!changed && quiet) return;
  endStreak();
  governor.resetWindow();
  governor.suppressMotionAdaptation(1500);
  pageLoop.invalidateBareFluidRimKey();
  glide = null;
  if (keepGo) playCtrl.clearPlay(); else stopPlay();
  unslide(); probedSlideId = null; tagsSeeded = false; disc.stop(); disc.resetNames();
  home = ORIGIN.slice();
  if (!isSphere && !isEuclid && m && m.kind === 'H') paneBuild(false, true);
  if (isSphere && m && m.kind === 'S') say();
  fluid.markDirty();
  dirty2 = true;
  if (!(keepGo && playCtrl.takeUp(keepGo))) { request(); if (!quiet) address(); }
  const skipLog = pageFidelity.getSkipLog();
  if (skipLog) skipLog.onViewChange('chart');
  if (typeof fidelity.resetMetrics === 'function') fidelity.resetMetrics();
  markViewSwitch();
}
const stepView = () => setChart(m && m.kind === 'S' ? nextSphereChart(activeSphereChart(), sphereSubtype(m)) : m && m.kind === 'E' ? nextEuclidChart(activeEuclidChart(), euclidSubtype(m)) : m && m.kind === 'H' && unfView && unfView.isOpen() ? (chartKind === 'klein' ? 'disc' : 'klein') : nextChart(chartKind));

const workEl = $('work'), slotMain = $('slot-main'), slotSmall = $('slot-small'), stage3El = $('c3').parentElement;
const wideMq = workEl && typeof window.matchMedia === 'function' ? window.matchMedia('(min-width: 900px)') : null;
const shortSideMq = workEl && typeof window.matchMedia === 'function' ? window.matchMedia('(min-width: 640px) and (min-aspect-ratio: 5/4) and (pointer: coarse) and (max-height: 560px)') : null;
const shortSide = () => !!shortSideMq && shortSideMq.matches && !document.documentElement.classList.contains('toy');
let mainTab = 'pattern';
let decomposing = !workEl;
const decBtn = $('dec'), infoBtn = $('info-btn');
/** What the scissors say on a surface that has nothing to cut and nothing to adjust (say() grays them there). */
const RIGID_SAYS = 'No adjustable parameters';
let decTitle = null;
/** The scissors are off, to a reader of the screen, where a press would open nothing: on such a surface, while they
 *  are not on. (Scissors that are on can always be put away.) */
const syncDecOff = () => {
  if (!decBtn) return;
  const off = String(decBtn.dataset.none === '1' && !decomposing);
  if (decBtn.getAttribute('aria-disabled') !== off) decBtn.setAttribute('aria-disabled', off);
};
let about = null;
let sigFieldCtrl = null;
const infoUp = () => !!(about && about.isOpen());
const both = () => !workEl || !wideMq || (wideMq.matches && decomposing && !shortSide());
const shown2 = () => both() || mainTab === 'pattern';
const shown3 = () => both() || mainTab === 'surface';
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
let tabForBad = false;
function surfaceForBad() {
  if (!m || m.kind !== 'B' || mainTab !== 'pattern') return;
  setMain('surface'); tabForBad = true;
}

let zipView = null, unfView = null, addrQuiet = 0;
function hushed(fn) { addrQuiet++; try { fn(); } finally { addrQuiet--; } }
function closeGuests() {
  hushed(() => {
    if (zipView && zipView.isOpen()) zipView.close({ focus: false });
    if (unfView && unfView.isOpen()) unfView.close({ focus: false });
  });
}
function guestStage(quiet) {
  if (decomposing) { setDecompose(false, quiet); if (quiet && sel.length) { sel = []; pv = null; active = null; } }
  if (mainTab !== 'surface') setMain('surface', quiet);
}

const invalidateLayouts = () => { disc.invalidateSize(); disc.invalidateRect(); stage.invalidateRect(); fluid.invalidateSize(); };
const redrawAll = () => { fluid.markDirty(); dirty2 = dirty3 = true; request(); };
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
  tabForBad = false;
  if (tab !== 'surface') closeGuests();
  if (tab === 'surface') { closePrintMenu(false); if (!both()) { closeViewsNote(false); tcDialog.close(false); } }
  const prevTab = mainTab;
  const big = tab === 'pattern' ? stage2 : stage3El, small = tab === 'pattern' ? stage3El : stage2;
  const changed = tab !== mainTab || big.parentElement !== slotMain;
  mainTab = tab;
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
const figureAlone = () => !both() && mainTab === 'surface';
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

let cuffSet = false;
// (Draw's bar is told when the scissors go on or off: the page is laid out anew, and the bar has another place. Set
// once the bar exists)
let drawSync = null;
function setDecompose(on, quiet = false) {
  ensureGeoFresh();
  on = !workEl || !!on;
  const changed = on !== decomposing;
  decomposing = on;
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
  tagsSeeded = false;
  disc.resetNames();
  rowKeys();
  if (about) about.refresh();
  if (!on && !quiet && m) { flushSlide(false); sel = []; pv = null; active = null; say(); syncCards(); }
  invalidateLayouts();
  if (shown2() && paneBridge.stale) { paneBridge.stale = false; paneBuild(false, true); }
  stage.setCuff(on, still || !cuffSet);
  redrawAll();
  if (drawSync) drawSync();
  if (on && !printExplicit && print.kind !== FN_PRINT && canUseFnPrint(m)) {
    setPrint(FN_PRINT, false, { explicit: false, quiet: true });
  }
  if (!quiet) { address(); if (on) chromeUI.reveal($('bench')); }
}

let toy = false, toyAsked = false, openCut = null, tabs = false;
const phoneMq = typeof window.matchMedia === 'function' ? window.matchMedia('(max-width: 600px)') : null;
const toyDue = () => toyAsked || (!!phoneMq && phoneMq.matches && decomposing);
/**
 * The cuts' cards as tabs: one card open, the others its tabs on one line. So on the phone's compact page (toy), and
 * on every other page that has more than one cut (html.cut-tabs, page.css): his note of Fri 11 Dec 2026, 18:15, from
 * the iPad on 333333 with three cuts, "I have to scroll to select the cuts. I want the tabbed interface like it's
 * done on the phone, where I can switch between different controls". One cut is one card, as it was.
 */
const cardsAreTabs = () => toy || tabs;
function syncOpen() {
  const cards = [...$('cards').querySelectorAll('.card')];
  const want = !toy && cards.length >= 2;
  if (want !== tabs) { tabs = want; rootEl.classList.toggle('cut-tabs', want); }
  let at = cards.findIndex((c) => c.dataset.cut === String(openCut));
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
  if (on !== toy) {
    toy = on;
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
  if (!quiet && m) address();
}

let zipSteps = 1;
// (the Surface's one key for its two guests, Unfold and Zip it up, and the key on each strip that goes to the other:
// page-guest-kinds.js. Which guest he chose last is its state; what a surface has is asked here)
const unfOpenBtn = $('unf-open');
const guestKinds = createGuestKinds({
  key: unfOpenBtn, swaps: { unf: $('unf-kind'), zip: $('zip-kind') },
  can: (k) => !!m && !!workEl && (k === 'zip' ? zipSteps > 0 : !!unfoldKey()),
  why: (k) => { if (k !== 'unf') return ''; const w = unfoldWhy(); return UNFOLD_NEVER.has(w) ? '' : w; },
  isOpen: () => (zipView && zipView.isOpen() ? 'zip' : unfView && unfView.isOpen() ? 'unf' : ''),
  open: (k) => (k === 'zip' ? zipUp(0) : unfoldUp(null)),
  close: () => { if (zipView && zipView.isOpen()) zipView.close(); if (unfView && unfView.isOpen()) unfView.close(); },
  record: (op, detail) => { const sl = pageFidelity.getSkipLog(); if (sl) sl.recordEvent(op, detail); },
  changed: () => { if (m && !addrQuiet) address(); },
});
// (other drawings of the same surface: the key at the upper left of the Surface and its board, page-surface-views.js.
// The figure is what the scissors, Unfold and Zip it up work on: while any of them is up, it is in front)
const keepPrintOnDec = () => decomposing && !!printedShape(m) && !print.unpainted;
surfaceViews = createSurfaceViews({
  key: $('sv-key'), board: $('sv-board'), stage, getModel: () => m, isDark,
  figureOnly: () => (decomposing && !keepPrintOnDec()) || !!guestFrame || !!guestFigure || !!(zipView && zipView.isOpen()) || !!(unfView && unfView.isOpen() && !unfView.onTorus()),
  redraw: () => { syncTorus(); markViewSwitch(); dirty3 = true; request(); },
  changed: () => { if (m && !addrQuiet) address(); },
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
  if (!root || !m || !workEl) return false;
  closePopups();
  if (unfView && unfView.isOpen()) hushed(() => unfView.close({ focus: false, now: true }));
  guestStage(quiet);
  if (!zipView) zipView = createZipView({ root, host: stage3El, bar: decBtn ? decBtn.parentElement : null, stageEl: $('zip-stage'), canvas: $('zipc'), labels: $('zip-labels'), cap: $('zip-cap'), nav: $('zip-nav'), next: $('zip-next'), nextDot: $('zip-next-dot'), scrub: $('zip-scrub'), range: $('zip-range'), ticks: $('zip-ticks'), count: $('zip-count'), key: unfOpenBtn, under: [$('c3'), $('labels3')] }, { isDark, onChange: () => { guestKinds.sync(); syncTorus(); if (m && !addrQuiet) address(); }, onFrame: (at2, pace) => pageFidelity.recordFrame('surface', at2, pace), onStill: (at2) => syncMon.idle(at2), onIdle: () => endStreak('surface') });
  const patch = patchOf(feats);
  zipView.open(patch, { name: describe(sigOf(m)).name, at, from: unfOpenBtn });
  const skipLog = pageFidelity.getSkipLog();
  if (skipLog) skipLog.recordEvent('zip', { to: 'open' });
  return zipView.isOpen();
}
function unfoldKey() {
  if (!m) return null;
  if (m.kind === 'H') { const hk = hypUnfoldKey(sigOf(m)); return hk && canUnfold(hk) ? hk : null; }
  if (m.kind === 'S') { const sk = sphUnfoldKey(sigOf(m)); return sk && canUnfold(sk) ? sk : null; }
  if (m.kind !== 'E') return null;
  // (a rosette or a frieze runs on without end: unfold-open.js opens it from the page's own figure)
  const key = !m.euclid ? '2222' : m.st && (m.st.frieze || m.st.rosette) ? openUnfoldKey(sigOf(m)) : m.st ? m.st.key : null;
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
  if (!m || unfoldKey()) return '';
  if (m.kind === 'B') return 'No pattern to unfold into';
  const s = sigOf(m);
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
  if (printedShape(m) && surfaceViews.now() === printedShape(m) && !print.unpainted && !printExplicit && !noPrintOn(m, SURFACE_PRINT) && print.kind !== SURFACE_PRINT) {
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
        chart: () => chartKind,
        inspectSeams: pageFidelity.inspectUnfoldSeams,
        torus: () => chartKind !== 'klein' && stage.setTorusUnfold && surfaceViews.now() && surfaceViews.now() === printedShape(m) && (print.unpainted ? 'plane' : print.kind),
        exposure: () => stage.blurInfo?.(),
        unroll: (journey) => {
          pageLoop.torusPrint.unfold(journey);
          syncTorus();
        },
        figure: () => ({ pose: now3 ? pose(now3, viewOf()) : null, feats }),
        // (a figure that was cut comes together before its sheet opens: unfold-gather.js. The surface and its layout stay as they are)
        gather: () => (m && L ? gatherOf(m, L) : null),
        figureAt: (g) => { if (g === guestFigure) return; guestFigure = g; dirty3 = true; request(); },
        camera: () => (stage.camera ? stage.camera() : null),
        stageBusy: () => {
          const s = stage.loopState(performance.now());
          return s.animating || s.wantTick || s.smeared;
        },
        // (the sheet is seen through the stage's camera, so the camera is given the frame at every place: drawn
        // at once where the page's figure shows, and only held where the sheet stands over it, opaque. There the
        // stage is veiled: its eye goes on under a hand, and the figure, which is not seen, is not drawn.)
        frame: (f, shown) => {
          const had = !!guestFrame;
          guestFrame = f; guestOpaque3 = !!(f && !shown);
          if (stage.veil) stage.veil(guestOpaque3);
          if (f) stage.frame(f.c, f.r, true, shown ? { cut: true } : { defer: true, cut: true });
          // (the figure is made anew as the guest comes and goes: it carries its cuts' dashes only while it stands alone)
          if (!f || !had) { dirty3 = true; request(); }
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
        if (m && !addrQuiet) address();
      }, onFrame: (at2, pace) => pageFidelity.recordFrame('surface', at2, pace), onStill: (at2) => syncMon.idle(at2), onIdle: () => endStreak('surface'),
    });
    guestEye = () => unfView.eye();
  }
  const opened = unfView.open(key, { at, from: unfOpenBtn });
  const skipLog = pageFidelity.getSkipLog();
  if (opened && skipLog) skipLog.recordEvent('unfold', { to: 'open', label: key });
  return opened;
}

let chosenCard = null, bookWalks = () => false;
function aboutNow() {
  if (!m) return null;
  const sig = sigOf(m);
  let parting = '';
  if (decomposing) { try { parting = describe(sig).parting; } catch { parting = ''; } }
  return {
    sig, text: sigText(m), want: chosenCard, cutting: decomposing, parting, legend: decomposing ? legendOf(feats) : [],
    tries: m.kind === 'B' && m.st.spec && m.st.spec.tries ? m.st.spec.tries : null,
  };
}
function setInfo(on, quiet = false, token = null) {
  if (!about) return;
  on = !!on;
  if (on !== about.isOpen()) { if (on) about.open(token, quiet); else about.close(quiet); }
  if (infoBtn) infoBtn.setAttribute('aria-expanded', String(about.isOpen()));
}

const hitAt = (p, unit) => { ensureScene(); const scNow = activeSphereChart(); const h = sc ? pick(m, { ...sc, lines: sc.lines.filter((l) => l.mirror) }, p, Math.min(1.3, Math.max(0.42, 15 * unit)), Math.max(0.1, 7 * unit), m.kind === 'S' && scNow !== 'globe' && scNow !== 'projdisc') : null; return h && h.f !== undefined ? (h.f < feats.length ? feats[h.f].end : (feats.find((x) => x.kind === 'crown' && x.corners.includes(h.f - feats.length)) || {}).end || null) : h; };
function fenceFlat() {
  if (isRosette(m)) { const h = disc.halfE(); return fence(m, h[0], h[1]); }
  return fence(m, disc.Rpx() / disc.scaleE, disc.Rpx() / disc.scaleE);
}

const markPatternDirty = () => {
  if (pageLoop.isFluidBare()) { fluid.setNeedsRender(true); scStale = true; }
  else { fluid.markDirty(); dirty2 = true; }
  request();
};

function shiftPvFlat(dx, dy) {
  if (pv && pv.a) for (const k of ['a', 'b', 'p']) if (pv[k]) pv[k] = [pv[k][0] + dx, pv[k][1] + dy, 1];
}
function mapPvFlat(at) {
  if (pv && pv.a) for (const k of ['a', 'b', 'p']) if (pv[k]) pv[k] = at(pv[k]);
}
function stepRingX(dWx, recordTrip = false) {
  shiftPvFlat(dWx, 0);
  pan(m, [0, 0], [dWx, 0]);
  m.st.view[5] = 0; if (m.euclid) fenceFlat(); m.st.view[5] = 0;
  moves++; pageLoop.camAcc.addE([1, 0, dWx, 0], inTick);
  if (recordTrip) trip += Math.abs(dWx);
  disc.carryFlat(dWx, 0); movedAt = performance.now();
  markPatternDirty();
}
function rotateFlatAbout(a, px = 0, py = 0, rotation = null) {
  const c = rotation ? rotation[0] : Math.cos(a), s = rotation ? rotation[1] : Math.sin(a);
  const tx = px - c * px + s * py, ty = py - s * px - c * py;
  const R = [c, -s, tx, s, c, ty, 0, 0, 1];
  const at = (q) => [R[0] * q[0] + R[1] * q[1] + tx, R[3] * q[0] + R[4] * q[1] + ty, 1];
  mapPvFlat(at);
  m.st.view = mul(R, m.st.view); moves++;
  pageLoop.camAcc.addE([c, s, tx, ty], inTick);
  disc.carryFlatBy(at); movedAt = performance.now();
  return { at };
}

function movePattern(from, to, batch = false, anew = false, sample = null, anchor = false) {
  if (m.kind === 'B') return;
  probedSlideId = null;
  if (m.kind === 'S') {
    if (activeSphereChart() === 'peirce') { panPeirce(m.st, to[0] - from[0], to[1] - from[1]); disc.setPeircePan(m.st.peircePan); }
    else pan(m, from, to);
    moves++; trip += Math.hypot(to[0] - from[0], to[1] - from[1]); movedAt = performance.now();
    markPatternDirty();
    return;
  }
  if (m.kind === 'E') {
    const ec = activeEuclidChart();
    if (ec === 'riemann') {
      riemannView = stepRiemannView(riemannView, from, to);
      if (disc.setRiemannView) disc.setRiemannView(riemannView);
      moves++; trip += Math.hypot(to[0] - from[0], to[1] - from[1]); movedAt = performance.now();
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
    const frieze = isFrieze(m);
    let dx = to[0] - from[0], dy = frieze ? 0 : to[1] - from[1];
    shiftPvFlat(dx, dy);
    const x0 = m.st.view[2], y0 = m.st.view[5];
    pan(m, from, frieze ? [to[0], from[1]] : to);
    if (frieze) m.st.view[5] = 0;
    const held = m.euclid && fenceFlat();
    if (frieze) m.st.view[5] = 0;
    if (held && isRosette(m)) { dx = m.st.view[2] - x0; dy = m.st.view[5] - y0; }
    pageLoop.camAcc.addE([1, 0, dx, frieze ? 0 : held ? m.st.view[5] - y0 : dy], inTick);
    trip += Math.hypot(dx, dy);
    disc.carryFlat(dx, dy); movedAt = performance.now();
    markPatternDirty();
    return;
  }
  if (chartKind === 'uhp') {
    if (sample) sample.halfPlane = true;
    const target = anchor ? to : railUhp(from, to);
    const step = uhpBorelMotion(uhpAngle, from, target);
    if (step) {
      const applied = funnelDragStep(m, step, home, uhpAngle);
      if (sample && (target !== to || applied !== step)) sample.excluded = true;
      return moveStep(applied, 0, batch, anchor, sample);
    }
    return false;
  }
  if (chartKind === 'band') {
    const depth = bandNow();
    let step = bandMotion(depth, from, to);
    // (as funnelDragStep does: the middle goes no further into a funnel than it may, and along its waist as far as the hand)
    const f = step && funnelled(m.st) ? funnelAt(m.geo, apply(inv(step.S), ORIGIN)) : null;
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
    if (anew) home = a.slice();
    const step = straightStep(home, a, b);
    const moved = moveStep({ ...step, allowExcursion: true }, 0, batch, true, sample);
    if (anew) home = ORIGIN.slice();
    return moved;
  }
  const aboutSide = anchor ? null : aimedDisc(!(to[1] - from[1] > Math.abs(to[0] - from[0])));
  if (aboutSide !== null) {
    if (sample) sample.excluded = true; // A rail or aimed slide can deliberately change the endpoint.
    const along = railAlong(from, to, a, b);
    const step = along !== null ? uhpBorelMotion(0, [0, 1], [0, Math.exp(along)]) : aimedStep(a, b, aboutSide);
    let moved = true;
    if (step) moved = moveStep(funnelDragStep(m, step, home, along !== null ? 0 : aboutSide), 0, batch);
    home = ORIGIN.slice();
    return moved;
  }
  if (anew) home = a.slice();
  const step = straightStep(home, a, b), applied = funnelDragStep(m, step, home);
  if (sample && applied !== step) sample.excluded = true;
  const moved = moveStep(applied, 0, batch, anchor, sample);
  if (anew) home = ORIGIN.slice();
  return moved;
}

function turnPattern(p, a, free = false, own = false, rotation = null) {
  if (!p || !Number.isFinite(a) || Math.abs(a) < 1e-9 || !p.every(Number.isFinite) || m.kind === 'B') return;
  probedSlideId = null;
  if (m.kind === 'S') {
    stepSphere(m.st, p[0] * a, p[1] * a, p[2] * a, rotation);
    moves++; movedAt = performance.now(); markPatternDirty(); return;
  }
  if (m.kind === 'E') {
    const ec = activeEuclidChart();
    if (ec === 'riemann' && !free) {
      riemannView = spinRiemannView(riemannView, a);
      if (disc.setRiemannView) disc.setRiemannView(riemannView);
      moves++; movedAt = performance.now(); markPatternDirty(); return;
    }
    if (ec === 'ring' && !free) { stepRingX(-activeEuclidGeom().ringKappa * a, false); return; }
    if (isFrieze(m) && !free) return;
    if (!free && !own && lockedRosette()) {
      const P = rosettePoint(), h = handFlat();
      a *= h ? rosetteShare(h.x - P[0], h.y - P[1], h.r) : 1;
      p = P;
      if (Math.abs(a) < 1e-12) return;
    }
    const x0 = m.st.view[2], y0 = m.st.view[5];
    rotateFlatAbout(a, p[0], p[1], rotation);
    if (m.euclid && !free && fenceFlat()) {
      const hx = m.st.view[2] - x0, hy = m.st.view[5] - y0;
      disc.carryFlat(hx, hy);
      pageLoop.camAcc.addE([1, 0, hx, hy], inTick);
    }
    markPatternDirty();
    return;
  }
  if (!(p[2] >= 1)) return;
  if (chartKind === 'band' && !free) return;                        // (the strip lies level, as a frieze does: a hand slides it and turns nothing)
  moveStep({ S: turnAbout(p, a) }, 0, true);
  home = ORIGIN.slice();
}

function moveStep(step, halved = 0, batch = false, aiming = false, sample = null) {
  const S = step && step.S;
  if (!S || !S.every(Number.isFinite) || (step.mid && !step.mid.every(Number.isFinite))) return false;
  const ride = (X) => { if (pv && pv.a) { pv.a = apply(X, pv.a); pv.b = apply(X, pv.b); if (pv.line) pv.line = apply(X, pv.line); } if (glide) { glide.p = apply(X, glide.p); if (glide.lay) glide.lay = apply(X, glide.lay); } };
  const was = { view: m.st.view.slice(), root: m.st.root, home, gone, clocksCam: clocksCam.M, trip, p: glide ? glide.p : null, lay: glide ? glide.lay : null, depth: cuspDepth(m), fdepth: funnelDepth(m), B: paneBridge.B, cam: m.geo && m.geo.cam ? m.geo.cam.slice() : null, camPrev: m.geo && m.geo.camPrev ? m.geo.camPrev.slice() : null, camEpoch: m.geo ? (m.geo.camEpoch || 0) : 0 };
  const back = () => { m.st.view = was.view; m.st.root = was.root; home = was.home; gone = was.gone; clocksCam.M = was.clocksCam; trip = was.trip; paneBridge.B = was.B; if (glide) { glide.p = was.p; glide.lay = was.lay; } refreshView(m); if (m.geo) { m.geo.cam = was.cam; m.geo.camPrev = was.camPrev; m.geo.camEpoch = was.camEpoch; m.geo._expectedView = was.view.slice(); m.geo._expectedRoot = was.root; } refreshPreview(); disc.carry(inv(S)); };
  ride(S);
  disc.carry(S); movedAt = performance.now();
  shift(m, S); if (step.mid) home = step.mid; gone = tidy(mul(S, gone)); clocksCam.M = mul(S, clocksCam.M); if (!(Math.abs(gone[8]) < 1e12)) gone = [1, 0, 0, 0, 1, 0, 0, 0, 1]; trip += Math.acosh(Math.max(1, S[8])); moves++;
  // Capture the applied pose before standing() can replace the root frame.
  if (sample) sample.after = m.geo.M?.[sample.root];
  if (!standing()) { back(); return false; }
  const excursion = !!(step && step.allowExcursion);
  const cuspCap = excursion || chartKind === 'uhp' ? CUSP_DEPTH_MAX_UHP : CUSP_DEPTH_MAX;
  const funnelCap = excursion ? CUSP_DEPTH_MAX_UHP : FUNNEL_DEPTH_MAX;
  if (cuspDepth(m) > Math.max(cuspCap, was.depth) + 1e-9 || funnelDepth(m) > Math.max(funnelCap, was.fdepth) + 1e-9) {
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
  if (step.depthAt) bandDepth = step.depthAt(step.frac || 1);
  else if (!bandLost && chartKind === 'band') {                      // (Play's own slide along the band's line leaves it where it is)
    const c = Math.cosh(bandDepth), s = Math.sinh(bandDepth), n = apply(S, [0, c, -s]);
    bandLost = !(Math.abs(n[0]) + Math.abs(n[1] - c) + Math.abs(n[2] + s) < 1e-7 * c);
  }
  if (playRide) playRide(S);
  const gS = step.psu || so21StepToPSU(S);
  pageLoop.camAcc.addH(gS, inTick);
  if (sharpAnchor) { sharpAnchor.accH = psuMul(gS, sharpAnchor.accH); sharpAnchor.moves = moves; }
  if (zoomAxis && !zoomAxis.advance(S, (before, after) => {
    if (paneBridge.on && paneBridge.B) paneBridge.B = mul(paneBridge.B, mul(inv(before), after));
  })) zoomAxis = null;
  if (!zoomAxis && !aiming && aims()) { if (aim.top || aim.bot) aimKept(S); aim.travel += Math.acosh(Math.max(1, S[8])); if (aim.travel > (aim.top || aim.bot ? AIM.EVERY : AIM.SEEK)) aimNow(); }
  if (!batch && !inTick) panePush(true);
  markPatternDirty();
  return true;
}

function standing() {
  if (m.kind !== 'H') return true;
  if (!m.st.view.every(Number.isFinite)) return false;
  if (m.st.elementary) return true;
  const c = apply(m.geo.M[m.st.root], m.geo.hex[m.st.root].centre);
  if (!c.every(Number.isFinite)) return false;
  if (c[2] < Math.cosh(2.2)) return true;
  settleAll();
  return m.st.view.every(Number.isFinite) && placed(m);
}

function applyDeepShift(S_picToOld) {
  if (!m || m.kind !== 'H' || !S_picToOld || !S_picToOld.every(Number.isFinite)) return;
  const S = inv(S_picToOld);
  shift(m, S);
  gone = tidy(mul(S, gone));
  if (!(Math.abs(gone[8]) < 1e12)) gone = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  clocksCam.M = mul(S, clocksCam.M);
  if (playRide) playRide(S);
  if (pv && pv.a) { pv.a = apply(S, pv.a); pv.b = apply(S, pv.b); if (pv.line) pv.line = apply(S, pv.line); }
  if (glide) { glide.p = apply(S, glide.p); if (glide.lay) glide.lay = apply(S, glide.lay); }
  disc.carry(S);
  settleAll();
  forgetCam(m);
  moves++;
}

function restoreDeepCheckpoint(cp) {
  if (!cp || !m || m.kind !== 'H') return;
  m.st.view = cp.view.slice();
  m.st.root = cp.root;
  if (cp.colorPerm && m.st.colorSym) m.st.colorPerm = cp.colorPerm.slice();
  refreshView(m);
  forgetCam(m);
  moves++;
}

function zoomPattern(factor, x = NaN, y = NaN, dLogZArg = NaN) {
  if (!Number.isFinite(factor) || !(factor > 0)) return false;
  // The catalog's closed UHP line can travel indefinitely in either direction
  // with the rim at the foot. A sideways pan leaves that line (moveStep).
  // Free views and explicit optical zooms keep the pointer as their pivot.
  if (zoomAxis && patZoom === 1 && !(disc.deep && disc.deep()) && !playCtrl.getPlay()) {
    if (Math.abs(factor - 1) < 1e-9) return false;
    if (!inTick) pageLoop.beforePan();
    const moved = movePattern([0, 1], [0, factor], false, true, null, true);
    if (moved && !inTick) touch();
    return moved;
  }
  const isPlaying = !!(playCtrl.getPlay() && playCtrl.getPlay().kind === 'go');
  const dLogZIn = Number.isFinite(dLogZArg) ? dLogZArg : Math.log(factor);
  if (m && m.kind === 'H' && (dLogZIn > 0 || dLogZIn < 0)) {
    const deepCur = disc.deep ? disc.deep() : null;
    const minLogZ = Math.log(patZoomMin());
    // (a view whose zoom has an end, a radial one, stops there: the deep camera past 16 is not for it)
    const targetLogZ = Math.min(Math.log(patZoomMax('H')), Math.max(minLogZ, patLogZoom + dLogZIn));
    if (deepCur || targetLogZ > DEEP_ENTER_LOG_Z) {
      if (Math.abs(targetLogZ - patLogZoom) < 1e-11) return false;
      if (!inTick) pageLoop.beforePan();
      const boxD = disc.rect();
      const Wd = boxD.width, Hd = boxD.height;
      const RpxBaseD = disc.RpxBase(), SBaseD = disc.SBase();
      const ax = !isPlaying && Number.isFinite(x) ? x : 0.5 * Wd;
      const ay = !isPlaying && Number.isFinite(y) ? y : 0.5 * Hd;
      let d = deepCur;
      let stepUsed = targetLogZ - patLogZoom;
      if (!d) {
        // Enter deep mode at the current view first, saving exact reversible entry checkpoint.
        const G0 = disc.hypGeom();
        const ent = enterDeepFromChart(G0, Wd, Hd, patLogZoom);
        d = ent.deep;
        d.checkpoints = [{
          logZ: patLogZoom, nx: d.nx, ny: d.ny, h0Px: d.h0Px, kap: d.kap, mode: d.mode,
          vRefPx: d.vRefPx, logScalePx: d.logScalePx, scalePx: d.scalePx,
          view: m.st.view.slice(), root: m.st.root,
          colorPerm: m.st.colorPerm ? m.st.colorPerm.slice() : null,
          exitChart: { viewOffset: disc.viewOffset().slice(), patZoom, patLogZoom },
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
          patLogZoom = entry.exitChart.patLogZoom;
          patZoom = safeLinearZoom(patLogZoom);
          if (disc.setZoom) disc.setZoom(patZoom);
          if (targetLogZ < patLogZoom - 1e-6) {
            return zoomPattern(Math.exp(targetLogZ - patLogZoom), x, y, targetLogZ - patLogZoom);
          }
        } else {
          const ex = exitDeepToChart({ ...d, logZ: targetLogZ }, Wd, Hd, RpxBaseD, SBaseD);
          applyDeepShift(ex.T_exit);
          disc.setDeep(null);
          disc.setViewOffset(ex.viewOffX, ex.viewOffY);
          patLogZoom = ex.logZ;
          patZoom = safeLinearZoom(patLogZoom);
          if (disc.setZoom) disc.setZoom(patZoom);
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
            if (chunk > 0) maybePushCheckpoint(d, m.st.view, m.st.root, m.st.colorPerm);
            rem -= chunk;
          }
        }
        disc.setDeep(d);
        patLogZoom = d.logZ;
        patZoom = safeLinearZoom(patLogZoom);
      }
      governor.suppressMotionAdaptation(1500);
      sharpAnchor = null;
      if (disc.invalidateSharpAnchor) disc.invalidateSharpAnchor();
      if (pane && pane.setZoom) pane.setZoom(patZoom, { sync: false });
      pageLoop.camAcc.addZoom(stepUsed, 0.5 * Wd - ax, 0.5 * Hd - ay);
      if (!inTick) { if (paneBridge.on) panePush(false); touch(); }
      scStale = true;
      dirty2 = true;
      if (fluid) fluid.markDirty();
      movedAt = performance.now();
      request();
      return true;
    }
  }
  const ec = m && m.kind === 'E' ? activeEuclidChart() : null;
  const hasPointer = !isPlaying && Number.isFinite(x) && Number.isFinite(y) && m && m.kind !== 'B';
  // Pure Euclidean screen-space zoom (scales chart center (cx, cy) and radius Rpx around (x, y) with zero hyperbolic
  // translation or spherical rolling) on Poincaré/Klein discs, projected/Riemann/ring Euclidean charts, and locked rosettes.
  const screenZoom = hasPointer && (
    (m.kind === 'H' && chartKind !== 'uhp' && chartKind !== 'band')
    || (m.kind === 'E' && (ec !== 'plane' || lockedRosette()))
  );
  let beforePt = null, beforeUhp = null, beforeBand = null, box = null, uhpY = y;
  let rawNextZoom = patZoom * factor;
  if (hasPointer && !screenZoom) {
    if (m.kind === 'H' && chartKind === 'uhp') {
      const G1 = disc.hypGeom ? disc.hypGeom() : null;
      if (G1 && G1.S > 0) {
        uhpY = Math.min(y, G1.y0 - 0.5);
        const u1 = (x - G1.cx) / G1.S, v1 = (G1.y0 - uhpY) / G1.S;
        if (v1 > 1e-4) {
          beforeUhp = [u1, v1];
          rawNextZoom = uhpAnchorZoom(G1, patZoom, factor, uhpY);
        }
      }
    } else if (m.kind === 'H' && chartKind === 'band') {
      const p = disc.toPoint(x, y);
      beforeBand = p ? toBand(p.p) : null;
    } else if (m.kind === 'E' && isFrieze(m) && ec === 'plane') {
      box = disc.rect();
      beforePt = disc.toPoint(x, box && box.height > 0 ? box.height * 0.5 : y);
    } else if (!lockedRosette()) {
      beforePt = disc.toPoint(x, y);
    }
  }
  const prevZoomForLog = patZoom;
  const nextZoom = Math.max(patZoomMin(), clampPatZoom(rawNextZoom));
  if (Math.abs(nextZoom - patZoom) < 1e-9) return false;
  // A final two-finger sample can arrive on release, before the next
  // animation tick. Include its pivot correction even for a fixed midpoint.
  if (!inTick) pageLoop.beforePan();
  patZoom = nextZoom;
  patLogZoom = Math.log(nextZoom);
  governor.suppressMotionAdaptation(1500);
  let zoomDx = 0, zoomDy = 0;
  if (screenZoom && disc.setZoomAbout) {
    const cx = disc.cx(), cy = disc.cy();
    disc.setZoomAbout(patZoom, x, y);
    // Only the displacement caused by this gesture can be exposed.
    // A layout change or a recentre between draws must stay sharp.
    if (m.kind === 'H' || (m.kind === 'E' && ec === 'riemann')) {
      zoomDx = disc.cx() - cx;
      zoomDy = disc.cy() - cy;
    }
    sharpAnchor = null;
    if (disc.invalidateSharpAnchor) disc.invalidateSharpAnchor();
  } else if (disc.setZoom) {
    disc.setZoom(patZoom);
  }
  if (pane && pane.setZoom) pane.setZoom(patZoom, { sync: false });
  if (hasPointer && !screenZoom) {
    if (m.kind === 'E' && beforePt) {
      const afterPt = disc.toPoint(x, isFrieze(m) && ec === 'plane' && box ? box.height * 0.5 : y);
      if (afterPt) movePattern(beforePt.z, afterPt.z, true, true, null, true);
      if (isFrieze(m)) m.st.view[5] = 0;
    } else if (m.kind === 'H' && chartKind === 'uhp' && beforeUhp) {
      const G2 = disc.hypGeom ? disc.hypGeom() : null;
      if (G2 && G2.S > 0) {
        const u2 = (x - G2.cx) / G2.S, v2 = (G2.y0 - uhpY) / G2.S;
        if (v2 > 1e-4) movePattern(beforeUhp, [u2, v2], true, true, null, true);
      }
    } else if (beforeBand) {
      const p = disc.toPoint(x, y), after = p ? toBand(p.p) : null;
      if (after && Math.abs(beforeBand[1]) < 1.5 && Math.abs(after[1]) < 1.5) movePattern(beforeBand, after, true, true);
    } else if (m.kind === 'S' && beforePt) {
      const afterPt = disc.toPoint(x, y);
      if (activeSphereChart() === 'peirce' && afterPt && beforePt.pq && afterPt.pq) movePattern(beforePt.pq, afterPt.pq, true, true, null, true);
      else if (afterPt && beforePt.p && afterPt.p) movePattern(beforePt.p, afterPt.p, true, true, null, true);
    }
  }
  pageLoop.camAcc.addZoom(Math.log(nextZoom / Math.max(1e-6, prevZoomForLog)), zoomDx, zoomDy);
  if (!inTick) { if (paneBridge.on) panePush(false); touch(); }
  if ((pageLoop.isFluidBare() && pageLoop.isBareFluidRimCurrent()) || (m && m.kind === 'E' && activeEuclidChart() === 'riemann')) {
    if (pageLoop.isFluidBare()) fluid.setNeedsRender(true);
    else fluid.markDirty();
    scStale = true;
    dirty2 = true;
  } else { fluid.markDirty(); dirty2 = true; }
  movedAt = performance.now();
  request();
  return true;
}

function setZoom(z, quiet = false) {
  const nz = Math.max(patZoomMin(), clampPatZoom(z));
  const deepWas = disc.deep ? disc.deep() : null;
  if (m && m.kind === 'H' && (deepWas || nz > Math.exp(DEEP_ENTER_LOG_Z))) {
    const dLog = Math.log(nz) - patLogZoom;
    zoomPattern(nz / Math.max(1e-12, patZoom), NaN, NaN, dLog);
    if (!quiet) address();
    return patZoom;
  }
  patZoom = nz;
  patLogZoom = Math.log(nz);
  governor.suppressMotionAdaptation(1500);
  if (disc.setDeep) disc.setDeep(null);
  if (disc.setZoom) disc.setZoom(patZoom);
  if (pane && pane.setZoom) pane.setZoom(patZoom, { sync: false });
  if (paneBridge.on) panePush(false);
  if ((pageLoop.isFluidBare() && pageLoop.isBareFluidRimCurrent()) || (m && m.kind === 'E' && activeEuclidChart() === 'riemann')) {
    if (pageLoop.isFluidBare()) fluid.setNeedsRender(true);
    else fluid.markDirty();
    scStale = true;
    dirty2 = true;
  } else { fluid.markDirty(); dirty2 = true; }
  movedAt = performance.now();
  request();
  if (!quiet) address();
  return patZoom;
}

/**
 * The picture is brought home. `keepGo`: Play as it was asked for (playCtrl.asked()), where the caller takes it up
 * again after the move (centreOn, centreOnWay, wayHome): it is then set aside and not stopped.
 */
function centre(keepGo = null) {
  const sl = pageFidelity.getSkipLog();
  if (sl) sl.recordEvent('centre', { from: patZoom, to: 1 });
  fidelity.suppress(450);
  if (typeof fidelity.resetMetrics === 'function') fidelity.resetMetrics();
  governor.suppressMotionAdaptation(1500);
  pageFidelity.resetFidelityZoom(1);
  pageLoop.resetRestOnCentre();
  sharpAnchor = null;
  if (disc.invalidateSharpAnchor) disc.invalidateSharpAnchor();
  glide = null; if (keepGo) playCtrl.clearPlay(); else stopPlay(); unslide(); probedSlideId = null; tagsSeeded = false;
  patZoom = 1;
  patLogZoom = 0;
  if (disc.setDeep) disc.setDeep(null);
  if (disc.setViewOffset) disc.setViewOffset(0, 0);
  if (disc.setZoom) disc.setZoom(1);
  if (pane && pane.setZoom) pane.setZoom(1, { sync: false });
  disc.stop(); disc.resetNames();
  home = ORIGIN.slice(); gone = [1, 0, 0, 0, 1, 0, 0, 0, 1]; trip = 0; clocksCamAnew();
  recentre(m);
  if (m.kind === 'S') disc.setPeircePan(m.st.peircePan);
  if (m.kind === 'H') { uhpAngle = uhpAngleFor(m, chartKind); openAxis(); disc.setChart(chartKind, uhpAngle); }
  if (m.kind === 'E') {
    const sub = euclidSubtype(m) || 'wallpaper';
    riemannView = defaultRiemannView(sub); lastRiemannSubtype = sub;
    if (disc.setEuclidSubtype) disc.setEuclidSubtype(sub);
    if (disc.setRiemannView) disc.setRiemannView(riemannView);
    syncRingCopies();
    syncLockY();
  }
  aim.top = aim.bot = false;
  { const turned = aim.turns; aimNow(true); if (aim.turns !== turned) forgetCam(m); }
  if (onBand()) { const S = standOnBand(m); if (S) { gone = S.slice(); forgetCam(m); } bandDepth = 0; bandLost = false; bandIs = undefined; }
  paneBuild(false, true); refreshPreview(); fluid.markDirty(); dirty2 = true; request(); address();
}

function cutName(id) {
  const c = cutsOf(m).find((q) => q.id === id), n = cutNo(id);
  return !c ? 'that cut' : c.o !== undefined ? `the handle's waist ${n}` : c.halfFunnel !== undefined ? `the half-funnel ${n}` : c.open ? `the funnel's cuff ${n}` : c.mir !== undefined ? `the mirror ${n}` : c.cross !== undefined ? `the crosscap ${n}` : c.arc !== undefined ? `the arc ${n}` : c.crown !== undefined || c.twoCrown ? `the crown's neck ${n}` : `cut ${n}`;
}
function showCut(id) {
  if (m.kind !== 'H') return;
  finishMoves(); glide = null; stopPlay();
  slid = null;
  ensureScene();
  const of = (list) => list.filter((l) => String(l.c) === String(id));
  let lines = sc ? of(sc.lines) : [];
  if (!lines.length) lines = of(scene(m, 7, { cache: false }).lines);
  if (!lines.length) { say(`No line of ${cutName(id)} is within reach of the picture here: drag the pattern towards it.`, 'warn'); return; }
  let best = lines[0];
  for (const l of lines) if (Math.abs(l.n[2]) < Math.abs(best.n[2])) best = l;
  const foot = footOn(ORIGIN, best.n), d = dist(ORIGIN, foot) - 0.002;
  const name = cutName(id), Name = name[0].toUpperCase() + name.slice(1);
  // (on the band the cut's waist is laid level in the middle as well: the chart then shows what goes round that cut, and
  // Play slides the sheet along it)
  const lay = onBand() ? nearerWayUp(best.n) : undefined;
  if (!(d > 1e-3) && !(lay && Math.abs(lay[0]) > 1e-6)) { say(`<b>${Name}</b> runs through the middle of the pattern already.`); return; }
  glide = { id, p: foot, b: pointOn(frameToward(foot, ORIGIN), d), lay, e: 0, t0: 0 };
  say(`<b>${Name}</b> runs through the middle of the pattern now: its sliders move the side across it.`);
  if (still) stepGlide(Infinity);
  request();
}
function stepGlide(t, dtMs = NaN) {
  const g = glide;
  if (!g) return false;
  let u;
  if (!Number.isFinite(t)) u = 1;
  else if (Number.isFinite(dtMs) && dtMs > 0) { g.elapsed = (g.elapsed || 0) + dtMs; u = Math.min(1, g.elapsed / 420); }
  else { if (!g.t0) g.t0 = t; u = Math.min(1, (t - g.t0) / 420); }
  const e = u * u * (3 - 2 * u);
  if (e > g.e) {
    const share = u >= 1 ? 1 : (e - g.e) / (1 - g.e);
    g.e = e;
    if (chartKind === 'uhp') {
      const G = chartGeom('uhp', 2, 2, uhpAngle);
      const left = uhpBorelMotion(uhpAngle, toUhp(G, g.p), toUhp(G, g.b));
      if (left) moveStep(u >= 1 ? left : { S: left.part(share), part: left.part, rootPart: left.part, frac: share });
    } else if (g.lay) {
      const n = g.lay, part = (f) => layPart(n, f);
      if (moveStep({ S: part(share), part, rootPart: part, frac: share }) && u >= 1) { bandDepth = 0; bandLost = false; bandIs = { cut: String(g.id) }; }
    } else {
      if (g.about === undefined) g.about = aimedDisc(true);
      if (g.about !== null && aimedDisc(g.about === 0) === g.about) {
        const left = aimedStep(g.p, g.b, g.about);
        if (left) moveStep(u >= 1 ? left : { S: left.part(share), part: left.part, rootPart: left.part, frac: share });
        home = ORIGIN.slice();
      } else {
        const left = straightStep(home, g.p, g.b);
        if (left.d > 0) moveStep(u >= 1 ? left : partStep(left, left.d * share));
      }
    }
  }
  if (u >= 1) { glide = null; probedSlideId = null; settleAll(); if (!inTick) panePush(false); refreshPreview(); fluid.markDirty(); dirty2 = true; address(); return false; }
  return true;
}

const orderAt = (f) => {
  const nF = feats.length;
  if (f < nF) { const x = feats[f]; return x && (x.kind === 'cone' || x.kind === 'corner') && Number.isFinite(x.order) ? x.order : 0; }
  const q = m.kind === 'H' && !m.st.mirrorDouble ? (m.st.corners || [])[f - nF] : NaN;
  return Number.isFinite(q) ? q : 0;
};
function playable(p, unit) {
  if (still || !p || !m || decomposing || m.kind === 'B' || !marksOn()) return null;
  const hyp = m.kind === 'H', sph = m.kind === 'S', reach = Math.min(PLAY.REACH_MAX, Math.max(PLAY.REACH_MIN, PLAY.REACH_PX * unit));
  let conesList = null, idealList = null;
  const sceneFresh = !scStale && !scOnlyLines && sc && scMoves === moves && scKey === encode(m);
  if (hyp && !m.st.elementary && !sceneFresh) {
    const loc = playableNearH(m, p, reach);
    if (loc) {
      const isMD = !!m.st.mirrorDouble, nF = feats.length;
      conesList = loc.cones;
      if (loc.corners.length) {
        conesList = loc.cones.slice();
        for (let i = 0; i < loc.corners.length; i++) {
          const c = loc.corners[i], cf = isMD ? featAt.get('k' + c.k) : null;
          conesList.push({ f: cf ? cf.i : nF + c.k, p: c.p, port: true, corner: true });
        }
      }
      idealList = loc.ideal;
    }
  }
  if (!conesList) { ensureScene(); if (!sc || sc.kind === 'B') return null; conesList = sc.cones; idealList = sc.ideal || []; }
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
  getCatalogLine: () => zoomAxis?.line,
  deferPlay: (fn) => later('play.steps', fn, 0.35),
  deferStop: true,
  deferAddress: () => later('play.stop.address', () => address()),
  getModel: () => m, getChartKind: () => chartKind, getSphereChart: () => activeSphereChart(), activeEuclidChart, getUhpAngle: () => uhpAngle,
  getWeave: () => wv, getWeaveOpts: () => WEAVE, isFluidy: fluidy, isRosette, isFrieze, isShown2: shown2, isCovered: bookOver,
  isDecomposing: () => decomposing, isStill: () => still, isInTick: () => inTick, getDisc: () => disc,
  getPaneState: () => ({ paneOn: paneBridge.on, paneB: paneBridge.B, setPaneB: (v) => { paneBridge.B = v; } }),
  getSlideUntil: () => slideUntil, getGone: () => gone, resetGone: () => { gone = [1, 0, 0, 0, 1, 0, 0, 0, 1]; clocksCamAnew(); }, resetHome: () => { home = ORIGIN.slice(); },
  getSkipLog: () => pageFidelity.getSkipLog(), getGoBtn: () => $('go2'), getAnimPauseBtn: () => $('anim-pause'),
  isAnimatedPrint: () => !!m && m.kind !== 'B' && (isClocksPrint(print.kind) || isDrawPrint(print.kind) || (fluidy() && fluid.hasDomain() && fluid.isActive())),
  onPrintPause: (on, time) => {
    clocksView.pause(on, time);
    drawView.pause(on, time);
    if (!on) {
      if (fluid && (fluidy() || fluid.isOverlayActive?.())) fluid.setNeedsRender(true);
      request('print-resume');
    }
  },
  orderAt, playable, moveStep, movePattern, turnPattern, fenceFlat, settleAll, panePush, refreshPreview,
  fluidMarkDirty: () => fluid.markDirty(), markDirty2: () => { dirty2 = true; }, request, address,
  clearGlide: () => { glide = null; }, unslide, finishMoves: () => finishMoves(), looseWeave: () => sceneCtrl.looseWeave(),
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
  if (!m || m.kind === 'B' || playCtrl.hasWarmLine()) return;
  playWarmTimer = setTimeout(() => {
    playWarmTimer = 0;
    if (!m || m.kind === 'B' || playCtrl.hasWarmLine()) return;
    if (disc.moving() || disc.holding() || glide || playCtrl.getPlay() || pendingSlide || activeAllPtrs.size > 0) { schedulePlayWarm(350); return; }
    later('play.prewarm', () => {
      if (!m || m.kind === 'B' || playCtrl.hasWarmLine()) return;
      if (disc.moving() || disc.holding() || glide || playCtrl.getPlay() || pendingSlide || activeAllPtrs.size > 0) { schedulePlayWarm(350); return; }
      playCtrl.prewarmPlay();
    }, 1.5);
  }, delayMs);
}

const sceneCtrl = createSceneHelper({
  ensureGeoFresh,
  getModel: () => m, getFeats: () => feats, getFeatAt: () => featAt, getPrint: () => print,
  getDisc: () => disc,
  getClocksView: () => clocksView, getFluid: () => fluid, getTimes: () => times, getCollar: () => collar,
  getMoves: () => moves, getMainTab: () => mainTab, getSel: () => sel, getActive: () => active, getPv: () => pv,
  getLodGov: () => pageLoop.lodGov, getGovernor: () => governor,
  getChartKind: () => chartKind, getUhpAngle: () => uhpAngle, getPatZoom: renderZoom,
  isPaneOn: () => paneBridge.on, isInLodStill: () => pageLoop.isInLodStill(),
  both, fluidy, strandy, woven, marksOn: renderMarks, figured, styleOf, figureTheta,
  activeEuclidChart: renderFlatChart, isFrieze, isRosette,
  fluidHasStructuralOverlay: () => pageLoop.fluidHasStructuralOverlay(),
  ensureCommas, layCorners, say,
  markDirty2AndRequest: () => { dirty2 = true; request(); },
  setSceneState: (nextSc, stale, onlyLines, nextMoves, nextKey) => { sc = nextSc; scStale = stale; scOnlyLines = onlyLines; scMoves = nextMoves; scKey = nextKey; },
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
// get rid of that message." The centering button, the target on that cut's card, is lit (`slid`: the cut; syncFar).
function hint(id, moved) {
  if (moved || glide || (sc && sc.lines.some((l) => String(l.c) === String(id) && Math.abs(l.n[2]) < 0.3))) return;
  if (slid !== id) { slid = id; sayAnew(); }
}
function ensureScene() {
  if (!m) return null;
  if (!scStale && !scOnlyLines && sc && scMoves === moves && scKey === encode(m)) return sc;
  sceneCtrl.buildSceneForCurrent(null, false, false, false);
  return sc;
}

pageLoop = createPageLoop({
  stage2, motionPacer, stage, disc, fluid, paneBridge, pane, playCtrl, sceneCtrl, pageFidelity,
  RGB, still, spans, finishChainGl,
  getModel: () => m, getFeats: () => feats, getFeatAt: () => featAt, getPrint: () => print,
  getSel: () => sel, getActive: () => active, getPv: () => pv,
  getProbe: () => probe, clearProbe: () => { probe = null; },
  getMoves: () => moves, getMovedAt: () => movedAt,
  getChartKind: () => chartKind, getSphereChart: () => activeSphereChart(), getUhpAngle: () => uhpAngle,
  getRiemannView: () => riemannView, getPatZoom: renderZoom,
  getSlideUntil: () => slideUntil, getPendingSlide: () => pendingSlide, getGlide: () => glide,
  getPhases: () => phases, getPhaseAt: () => phaseAt, setPhaseAt: (v) => { phaseAt = v; },
  getNow3: () => now3, setNow3: (v) => { now3 = v; }, setLayout: (v) => { L = v; }, setLayoutStale: (v) => { layoutStale = v; },
  getSharpAnchor: () => sharpAnchor, setSharpAnchor: (v) => { sharpAnchor = v; },
  getCollar: () => collar, setCollar: (v) => { collar = v; }, getCollarFor: () => collarFor, setCollarFor: (v) => { collarFor = v; },
  getCollarFast: () => collarFast, setCollarFast: (v) => { collarFast = v; },
  getSc: () => sc, setSc: (v) => { sc = v; }, setScStale: (v) => { scStale = v; },
  getTagsSeeded: () => tagsSeeded, setTagsSeeded: (v) => { tagsSeeded = v; },
  getDirty2: () => dirty2, setDirty2: (v) => { dirty2 = v; }, getDirty3: () => dirty3, setDirty3: (v) => { dirty3 = v; },
  getTwisting: () => twisting, setEyeAt: (v) => { eyeAt = v; },
  getGuestFrame: () => guestFrame, getGuestFigure: () => guestFigure, isGuestOpaque3: () => guestOpaque3, getCuffSet: () => cuffSet, setCuffSet: (v) => { cuffSet = v; },
  getDrawing: () => surfaceViews.drawing(),
  getCutInkCached: () => cutInkCached, getActiveTouchPtrs: () => activeTouchPtrs, getLastGestureTouch: () => lastGestureTouch,
  getFlagsSnap: () => flagsSnap, getKnobsSnap: () => knobsSnap,
  getOmitGen: () => (tcOverlay && tcOverlay.omitFilter ? tcOverlay.omitFilter() : null),
  ensureGeoFresh, ensureLayoutFresh, ensureCommas, figureTheta, viewOf,
  activeChart: renderChart, activeEuclidChart: renderFlatChart, isFrieze, isRosette, isDark, shown2: patternNeeded, shown3,
  isDecomposing: () => decomposing, fluidy, strandy, woven, figured, styleOf, marksOn: renderMarks, cutNo, carvedSide,
  hint, movedInSight, flushSlide, stepGlide, stepPlay, paneBuild, panePush,
  touch, setInTick: (v) => { inTick = v; }, getTimes: () => times, isFeat, schedulePlayWarm,
  page,
});

function finishMoves() { if (phases.length) { layoutStale = false; L = retarget(phases[phases.length - 1].to, viewOf()); phases = []; phaseAt = 0; now3 = L; } }
function refreshPreview() { pv = sel.length === 2 ? preview(m, sel[0], sel[1]) : null; }
function choose(item) {
  flushSlide(false); ensureGeoFresh(); slid = null;
  if (item && !decomposing) setDecompose(true, true);
  if (!item) sel = [];
  else if (sel.some((e) => same(e, item))) sel = sel.filter((e) => !same(e, item));
  else { sel.push(item); if (sel.length > 2) sel.shift(); }
  refreshPreview(); say(); syncCards(); address();
  // End tokens follow the address alphabet. A tap on the same end
  // deselects it. Keep the resulting pair too, to check replay.
  const sl = pageFidelity.getSkipLog();
  if (sl) {
    const tok = endTokens(m);
    sl.recordEvent('cut-select', { cutId: item ? tok.of(item) : 'clear', to: 's=' + sel.map(tok.of).join('') });
  }
  fluid.setOverlayDirty(true); dirty2 = dirty3 = true; request();
}

let cutLeftFor = null, cutLeftIs = false;
function cutLeft() {
  if (!m || !((m.kind === 'H' && !m.st.mirrorDouble && !m.st.elementary) || (m.kind === 'E' && !m.euclid))) return false;
  const key = sigText(m) + '|' + cutsOf(m).map((c) => c.id).join(',');
  if (key !== cutLeftFor) { cutLeftFor = key; cutLeftIs = piecesOf(m).some((p) => (p.ends || []).length >= 4); }
  return cutLeftIs;
}
function say(text = null, tone = '') {
  const sub = sub3El, cutBtn = cutBtnEl;
  const canCarve = (m.kind === 'H' && !m.st.mirrorDouble && !m.st.elementary) || (m.kind === 'E' && !m.euclid);
  const total = canCarve ? Math.max(0, feats.length - 3) : 0;
  const made = cutsOf(m).filter((c) => !isFixedCut(c)).length;
  const H = m.st.H || 0, B = m.st.B || 0, X = m.st.X || 0;
  const ready = !!(sel.length === 2 && pv && pv.ok);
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
    const rigid = !cutLeft() && cutsOf(m).length === 0;
    if (decBtn.dataset.none !== (rigid ? '1' : '0')) {
      decBtn.dataset.none = rigid ? '1' : '0';
      if (!decTitle) decTitle = { title: decBtn.title, label: decBtn.getAttribute('aria-label') || '' };
      decBtn.title = rigid ? RIGID_SAYS + ': this surface has one shape only' : decTitle.title;
      decBtn.setAttribute('aria-label', rigid ? `${decTitle.label}: ${RIGID_SAYS.toLowerCase()}, this surface has one shape only` : decTitle.label);
    }
    syncDecOff();
  }
  let nextSub;
  if (m.kind === 'B') nextSub = 'Bad orbifold: no constant-curvature tiling';
  else if (m.kind === 'S') {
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
  else if (m.kind === 'E' && m.euclid) nextSub = m.st.rosette ? 'Rosette: rigid' : m.st.frieze ? 'Frieze strip: rigid' : cutsOf(m).length ? 'Flat orbifold: adjust its shape on the card' : 'Flat orbifold: rigid';
  else if (m.kind === 'H' && (m.st.mirrorDouble || m.st.elementary)) nextSub = cutsOf(m).length ? 'Adjust the shape on the cards' : 'Rigid mirror polygon: nothing to cut';
  // (what to tap is said here and nowhere else: beside the features' own buttons, in both panes, and it goes on to the
  //  next step. A line on the figure, the status line's tail, the empty place of the cards and the scissors' own name
  //  said it as well)
  else if (sel.length === 0) nextSub = made >= total ? (total ? '' : 'One pair of pants: nothing to cut') : 'Tap two features';
  else if (sel.length === 1) nextSub = `<b>${label(sel[0])}</b> · ${made >= total ? 'nothing is left to cut' : 'tap another'}`;
  else if (pv && pv.ok) nextSub = `<b>${label(sel[0])}</b> + <b>${label(sel[1])}</b> · the cut round them is ${pv.len.toFixed(2)} long`;
  else nextSub = `<b>${label(sel[0])}</b> + <b>${label(sel[1])}</b> · ${pv ? pv.why : ''}`;
  if (sub3Html !== nextSub) { sub3Html = nextSub; sub.innerHTML = nextSub; }
  const st = statusEl;
  if (text !== null) {
    if (statusHtml !== text) { statusHtml = text; st.innerHTML = text; }
    if (statusTone !== tone) { statusTone = tone; st.dataset.tone = tone; }
  } else if (!statusHtml || statusAuto === '1' || st.dataset.auto === '1') {
    if (statusTone !== '') { statusTone = ''; st.dataset.tone = ''; }
    const kagomeState = sceneCtrl.getKagomeState();
    const fluidNote = fluidy() && !fluid.hasDomain() && m.kind !== 'B' ? ` <i>(${isWavesPrint(print.kind) ? 'Ripples' : print.kind === 'jets' ? 'Jets' : 'Fluid'} print is not available on this surface — showing chainmail.)</i>` : '';
    const kagomeNote = print.kind === 'kagome' && kagomeState && !kagomeState.ok && m.kind !== 'B'
      ? (kagomeState.reason === 'overlaps' || kagomeState.reason === 'euclidean' ? ' <i>(The weave’s bands crowd one another here.)</i>' : kagomeState.reason === 'no-crossings' ? ' <i>(No two of this weave’s bands cross here.)</i>' : ' <i>(This weave has no band on this surface.)</i>')
      : '';
    const printNote = fluidNote + kagomeNote;
    let nextStatus;
    if (m.kind === 'B') {
      // (its name and no more. Until Sun 13 Dec 2026 a paragraph stood under the field here while the scissors were
      //  off, as for no other surface: the name, why it has no geometry, and keys for the sound surfaces near it. His
      //  note of 08:45 that day, at `2`: "there is an extra, menu that pops up below which says, 'Try a valid
      //  neighbor.' ... this is unnecessary information. I, I don't need that completion. Keep it minimal." The
      //  surfaces near it are in its (i) card, about.js.)
      nextStatus = `<b>${escHtml((m.st.spec || {}).title || 'Bad orbifold')}.</b>`;
    } else if (m.kind === 'S' || (m.kind === 'E' && m.euclid) || (m.kind === 'H' && (m.st.mirrorDouble || m.st.elementary))) {
      const d = describe(sigOf(m)), nameClean = String(d.name || '').trim().replace(/\.+$/, ''), partClean = String(d.parting || '').trim();
      const combined = partClean ? `${nameClean}. ${partClean}` : `${nameClean}.`, body = combined.length > 155 ? `${nameClean}.` : combined;
      nextStatus = `<b>${escHtml(sigText(m).replace(/\*/g, '∗'))}</b> — ${escHtml(body)}${printNote}`;
    } else {
      const n = m.st.orders.length, nCusp = m.st.orders.filter((p) => p === Infinity).length, nCone = n - nCusp, count = (k, one) => (k > 1 ? k + ' ' + one + 's' : k === 1 ? 'a ' + one : ''), points = [nCone > 1 ? nCone + ' cone points' : nCone ? 'a cone point' : '', count(nCusp, 'cusp')].filter(Boolean).join(' and ');
      const F = m.st.F || 0, Bm = B - F;
      const list = [H ? (H > 1 ? H + ' handles' : 'a handle') : '', points, F ? (F > 1 ? F + ' open funnels' : 'an open funnel') : '', Bm ? (Bm > 1 ? Bm + ' mirrors' : 'a mirror') : '', X ? (X > 1 ? X + ' crosscaps' : 'a crosscap') : ''].filter(Boolean).join(', ');
      const what = H || B || X ? `${list[0].toUpperCase() + list.slice(1)}: ${feats.length} features${H ? ', each handle open at its waist' : ''}` : `A sphere with ${points}`;
      nextStatus = (total === 0 ? (H || B || X ? 'Three features make a single pair of pants: there is nothing to cut. The numbers on the cards belong to the features themselves.' : nCusp ? `A sphere with ${points}: three features make a single pair of pants. It is rigid, and there is nothing to cut.` : 'Three cone points make a single pair of pants: it is rigid, and there is nothing to cut.')
        : made === total ? ''
          : what + (m.kind === 'E' ? ' — flat torus: Length scales one handle, Twist shears it' : made ? ` — ${made} of ${total} cuts made` : '')) + printNote;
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
  const want = slid === null ? '' : String(slid), lit = document.querySelector('#cards .card .show[data-far="1"]');
  const has = lit && lit.closest('.card') ? lit.closest('.card').dataset.cut : '';
  if (want === has) return;
  if (lit) { delete lit.dataset.far; lit.classList.remove('flash'); }
  let key = null;
  if (want) for (const c of document.querySelectorAll('#cards .card')) if (c.dataset.cut === want) { key = c.querySelector('.show'); break; }
  if (key) { key.dataset.far = '1'; key.classList.remove('flash'); void key.offsetWidth; key.classList.add('flash'); }
}

const cardsUI = createCardsUI({
  getCardsEl: () => $('cards'), getFeatsEl: () => $('feats'),
  getModel: () => m, getFeats: () => feats, getFeatAt: () => featAt, getSel: () => sel,
  getActive: () => active, setActive: (v) => { active = v; }, isFixedCut,
  slide, choose, promote, joinNow, showCut, syncOpen,
  onTwistInput: (cutId) => { clearTimeout(twistOff); twisting = cutId; },
  onTwistChange: () => { clearTimeout(twistOff); twistOff = setTimeout(() => { twisting = null; dirty3 = true; request(); }, 900); },
  onSliderChange: () => {
    clearTimeout(slideRestTimer); slideRestTimer = 0; slideUntil = 0; probedSlideId = null;
    flushSlide(false); ensureGeoFresh(); settleAll();
    const preScene = shown2() ? paneBuild(false) : (paneBridge.want && print.kind === 'commas' && (paneBridge.stale = true), null);
    if (preScene && shown2()) { dirty2 = false; pageLoop.draw2(preScene); }
    address();
  },
  onPointChange: () => { fluid.setOverlayDirty(true); dirty2 = dirty3 = true; request(); },
  page,
});
const { buildCards, syncCards } = cardsUI;

function slide(change, id = null) {
  const sl = pageFidelity.getSkipLog();
  if (sl) sl.recordAction('slide');
  finishMoves();
  glide = null;
  if (!printExplicit && print.kind !== FN_PRINT && canUseFnPrint(m)) {
    setPrint(FN_PRINT, false, { explicit: false, quiet: true });
  }
  if (slid !== null && slid !== id) slid = null;
  const had = pendingSlide;
  const needProbe = id !== null && m.kind === 'H' && probedSlideId !== id;
  const was = had ? had.was : (needProbe ? encode(m) : '');
  if (was && !had && scStale) ensureScene();
  const before = had ? had.before : (was && sc ? inSight(sc.cones) : null);
  const cutBefore = id !== null ? cutsOf(m).find((q) => q.id === id) : null;
  const prevLen = cutBefore ? cutBefore.len : 0, prevTw = cutBefore ? cutBefore.tw : 0;
  if (onBand() && !had && !geoStale) { const depth = bandNow(); if (bandIs === undefined) bandIs = levelLineIs(m, depth); }
  change();
  if (cutBefore) {
    const cutAfter = cutsOf(m).find((q) => q.id === id);
    if (cutAfter) {
      pageLoop.camAcc.addSlide(Math.abs(cutAfter.len - prevLen) + Math.abs(cutAfter.tw - prevTw) * Math.max(1, cutAfter.len));
    }
  }
  zoomAxis = null; aim.loose = true;
  const now = performance.now();
  lastInputAt = now; wv.moved = now; slideUntil = now + 140;
  pageLoop.setSlideSettleFrames(6);
  clearTimeout(slideRestTimer);
  slideRestTimer = setTimeout(() => {
    slideRestTimer = 0; slideUntil = 0; probedSlideId = null;
    if (!m) return;
    flushSlide(false);
    if (shown2() && paneBridge.want && print.kind === 'commas') paneBuild(false);
    dirty2 = dirty3 = true; request();
  }, 150);
  pendingSlide = { id, was, before };
  touch(); dirty2 = dirty3 = true; request();
}
function flushSlide(moving = true) {
  if (!moving) slideUntil = 0;
  if (!pendingSlide) { if (!moving && layoutStale) ensureLayoutFresh(); return null; }
  const ps = pendingSlide; pendingSlide = null;
  pageLoop.setSlideSettleFrames(6);
  if (!shown2() && !print.torusMode && m.kind === 'H') {
    geoStale = true; movedAt = performance.now();
    if (!shown3() && moving) layoutStale = true;
    else { layoutStale = false; L = retarget(L, viewOf()); now3 = L; }
    if (sel.length === 2) refreshPreview();
    say(); fluid.markDirty(); dirty2 = dirty3 = true;
    if (paneBridge.want && print.kind === 'commas') paneBridge.stale = true;
    return null;
  }
  const oldPicToDom = fluid.captureOldPicToDom();
  refresh(m); geoStale = false;
  holdBand();
  if (print.torusMode) pageLoop.torusPrint.reset(print.torusMode, patZoom);
  if (fluidy() || fluid.hasDomain()) fluid.ensureDomain(true, oldPicToDom);
  disc.namesMoved(); movedAt = performance.now();
  if (ps.was && ps.before && encode(m) !== ps.was) { probe = { id: ps.id, before: ps.before }; probedSlideId = ps.id; }
  if (!shown3() && moving) layoutStale = true;
  else { layoutStale = false; L = retarget(L, viewOf()); now3 = L; }
  if (sel.length === 2) refreshPreview();
  say(); fluid.markDirty(); dirty2 = dirty3 = true;
  if (!shown2()) { if (paneBridge.want && print.kind === 'commas') paneBridge.stale = true; return null; }
  return moving ? paneBuild(true) : null;
}

function finishTopologyEdit(afterFn) {
  bandIs = undefined;
  buildCards(); say(''); say(); paneBuild(false); address(); redrawAll();
  if (afterFn) afterFn();
}
function cutNow() {
  flushSlide(false); ensureGeoFresh(); ensureLayoutFresh();
  if (sel.length !== 2) return;
  finishMoves(); slid = null; zoomAxis = null; aim.loose = true;
  const [x, y] = sel, before = { kind: m.kind, st: m.st, geo: m.geo }, oldPicToDom = fluid.captureOldPicToDom();
  const selectedEnds = sel.map(endTokens(m).of).join('');
  const oldBase = usesScrollLayout(print.kind) || print.scrollFrame ? scrollBase() : null;
  let r;
  try { r = doCut(m, x, y); } catch (e) { say(String(e.message || e).replace(/^carve: /, ''), 'warn'); return; }
  pageFidelity.getSkipLog()?.recordEvent('cut', { label: 'apply', cutId: selectedEnds });
  if (oldBase) print.scrollFrame = scrollFrameAfter(before, oldBase, m, tcBase());
  try { print.theta = retie(before, m, print.theta); } catch { /* keep the angles */ }
  if (fluidy() || fluid.hasDomain()) fluid.ensureDomain(true, oldPicToDom);
  const view = viewOf();
  phases = planCut(L, view, { x: keyOf(x), y: keyOf(y), id: r.id, toward: stage.eye ? stage.eye() : null }); phaseAt = 0;
  sel = []; pv = null; openCut = r.id;
  finishTopologyEdit();
}
function joinNow(id) {
  flushSlide(false); ensureGeoFresh(); ensureLayoutFresh();
  finishMoves(); slid = null; zoomAxis = null; aim.loose = true;
  const oldPicToDom = fluid.captureOldPicToDom();
  doJoin(m, id);
  if (fluidy() || fluid.hasDomain()) fluid.ensureDomain(true, oldPicToDom);
  const view = viewOf();
  phases = planJoin(L, view, id); phaseAt = 0;
  sel = sel.filter((e) => !(e.c !== undefined && e.c === id));
  if (active === id) active = null;
  if (openCut === id) openCut = null;
  refreshPreview();
  finishTopologyEdit();
}

const EYE0 = { az: -0.32, el: 0.2, zoom: 1, roll: 0 };
let fresh = { key: '', v: '', g: '' };
let urlDebug = parseToplineParam('', typeof location !== 'undefined' ? location.hash : '');
function fullAddress() {
  ensureLayoutFresh();
  const toplineOnNow = typeof document !== 'undefined' ? !document.documentElement.classList.contains('no-topline') : true;
  return buildFullAddress({
    m, viewOf, fresh, L, chartKind, sphereChart: activeSphereChart(), activeEuclidChart: activeEuclidChart(), opensIn,
    print, marksOn: marksOn(), marksDefault: marksDefault(),
    jetsLook: fluid.getJetsLook(), jetsViscosity: getViscosity(), jetWells: fluid.wellOverride(), jetStyle: fluid.getJetStyle(), tc: tcAddressText(m), waveInks: fluid.getWaveInks(),
    patZoom, viewOffset: disc.viewOffset(),
    deepZoom: disc.deep ? disc.deep() : null,
    deepView: m && m.kind === 'H' && m.st ? m.st.view : null,
    deepPerm: m && m.kind === 'H' && m.st ? m.st.colorPerm : null,
    deepBaseUnit: disc.RpxBase ? disc.RpxBase() : 400,
    riemannView, stageView: stage.view, eye0: EYE0, sv: surfaceViews.addressId(mainTab),
    unpainted: print.torusMode === 'plane', sel, mainTab, defaultTabOf,
    decomposing, aboutToken: about ? about.token() : '', toyAsked, toy,
    guestKind: guestKinds.kind(),
    zipPos: zipView && zipView.isOpen() ? zipView.pos() : null,
    unfPos: unfView && unfView.isOpen() ? unfView.pos() : null,
    playPath: playCtrl.getPath(), centreAt: keptPlace()?.id ?? null, isPlayingGo: playCtrl.isOn(),
    printPaused: playCtrl.isPrintPaused(),
    printTime: print.kind === 'clocks' ? clocksView.pausedAt() : isDrawPrint(print.kind) ? drawView.pausedAt() : fluid.getWaveTime(),
    debugParam: urlDebug !== null && urlDebug === toplineOnNow ? urlDebug : null,
  });
}
const framed = (() => { try { return window.parent !== window; } catch { return true; } })();
let addrTimer = 0, addrLast = null;
function address() {
  clearTimeout(addrTimer); addrTimer = 0;
  if (phases.length || glide) { addrTimer = setTimeout(address, 300); return; }
  const now = performance.now();
  if (pendingSlide || now < slideUntil) { addrTimer = setTimeout(address, Math.max(80, Math.ceil(slideUntil - now) + 20)); return; }
  if (disc && (disc.hasHand() || disc.moving())) { addrTimer = setTimeout(address, 250); return; }
  let a;
  try { a = fullAddress(); } catch { return; }
  if (a === addrLast) return;
  const previous = addrLast;
  addrLast = a;
  try { history.replaceState(null, '', '#' + a); } catch { /* ignore */ }
  // Zip can cover the Surface without another draw of the canvas.
  if (previous && !addrQuiet) pageFidelity.getSkipLog()?.onAddressChange('#' + previous);
  if (framed) { try { window.parent.postMessage({ type: 'ss-hash', hash: '#' + a.replace(/[^A-Za-z0-9_.=&/-]/g, (ch) => '%' + ch.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0')) }, '*'); } catch { /* ignore */ } }
}
function touch() { if (!addrTimer) addrTimer = setTimeout(address, 350); }
function lookOf(hash, model) { return parseLookOf(hash, model, { prints: PRINTS, eye0: EYE0, flatChartOf, clampPatZoom, defaultTabOf }); }
function openLook(model, hash) { const look = lookOf(hash, model); load(model, { look, saved: /(?:^|[#&])v=./.test(hash) }); if (look.go && !playCtrl.takeUp({})) address(); }

const commaSizeCache = new Map();
let commasBuiltFor = null, commasBuiltStyle = '';
function ensureCommas() {
  if (!m || m.kind === 'S' || m.kind === 'B') return;
  const style = styleOf();
  if (commasBuiltFor === m && commasBuiltStyle === style && print.polys && print.polys.length === feats.length) return;
  if (isMotif(style)) { const got = figuresFor(m, print.size, style); print.polys = got.polys; print.under = got.under; }
  else { print.polys = polysFor(m, print.size); print.under = null; }
  commasBuiltFor = m; commasBuiltStyle = style;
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
  if (m.kind === 'S' || m.kind === 'B') { print.size = []; print.shift = []; print.cornerSize = []; return; }
  const style = styleOf(), sk = sigText(m) + '|' + style;
  let cachedSz = commaSizeCache.get(sk);
  if (!cachedSz) {
    const freshM = !look ? m : makeModel(sigOf(m));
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
  const jetsWere = marksHis !== null && !marksDefault();
  const keepGo = look ? null : playCtrl.asked();
  endStreak();
  if (typeof governor.resetForSwitch === 'function') governor.resetForSwitch();
  governor.resetWindow();
  governor.suppressMotionAdaptation(1500);
  chosenCard = card; pendingSlide = null; geoStale = false; layoutStale = false; probedSlideId = null;
  clearTimeout(slideRestTimer); slideRestTimer = 0; slideUntil = 0;
  collarFast = false; paneBridge.buildAt = 0;
  pageLoop.invalidateBareFluidRimKey(); scStale = true; scOnlyLines = false; tagsSeeded = false;
  pageLoop.invalidateMarkUnits();
  fluid.resetOnLoad(look?.wells ?? null); sceneCtrl.resetKagome(); closePrintMenu(false);
  if (look) playCtrl.setPrintPaused(look.printPaused, look.print === 'clocks' || look.print === 'draw' ? look.printTime : null);
  if (look) playCtrl.setPath(look.path || null, true); else if (!m || sigText(m) !== sigText(model)) playCtrl.setPath(null, true);
  if (look) centreAt = look.centreAt || null; else if (!m || sigText(m) !== sigText(model)) centreAt = null;
  const surfaceWas = m ? sigText(m) : null;
  m = model;
  if (look && m.kind === 'H' && look.chart) chartKind = look.chart;
  // (a surface that is opened gives each radial view the number its own tile asks for, radial-chart.js, radialStart:
  //  large tiles open far out, small ones near. A hand's number stays, through the surface's sliders and cuts and
  //  through a change of surface, until the hand puts it back. A link says what it means: its own number, or the
  //  surface's.)
  if (m.kind === 'H' && (look || surfaceWas !== sigText(m))) startRadialParams(areaOfState(m.st), !!look);
  if (look && m.kind === 'H' && isRadialChart(chartKind) && look.chartParam !== null && look.chartParam !== undefined) setRadialParam(chartKind, look.chartParam);
  if (look && m.kind === 'S' && look.sphereChart) sphereChart = look.sphereChart;
  if (m.kind === 'E') {
    const sub = euclidSubtype(m) || 'wallpaper';
    if (look && look.euclidChart) setActiveEuclidChart(look.euclidChart);
    riemannView = (look && look.ball) || defaultRiemannView(sub); lastRiemannSubtype = sub;
    if (disc.setEuclidSubtype) disc.setEuclidSubtype(sub);
    if (disc.setRiemannView) disc.setRiemannView(riemannView);
  }
  uhpAngle = m.kind === 'H' ? uhpAngleFor(m, chartKind) : 0;
  openAxis(saved);
  disc.kind = m.kind; syncLockY();
  const opensWhole = isRosette(m) && rosetteWhole(m.st.rosette);
  disc.setWhole(opensWhole ? ROSETTE_WHOLE : 0);
  disc.setCover(isRosette(m) && !opensWhole ? ROSETTE_VIEW : 0);
  let cellScale = 1;
  if (m.kind === 'E' && m.euclid && !isRosette(m) && !isFrieze(m)) {
    const em = modelOfEuclid(m.st);
    if (em && em.det > 4.01) cellScale = 2 / Math.sqrt(em.det);
  }
  disc.setCellScale(cellScale);
  syncRingCopies();
  disc.setChart(activeChart(), uhpAngle);
  if (disc.setDeep) disc.setDeep(null);
  disc.setViewOffset(...(look?.viewOffset ?? []));
  if (m.kind === 'S') disc.setPeircePan(m.st.peircePan);
  if (m.kind === 'H' && look && look.deep && !isRadialChart(chartKind)) {
    const ld = look.deep;
    const baseUnit = disc.RpxBase();
    const chartId = chartKind === 'uhp' ? 1 : chartKind === 'klein' ? 2 : chartKind === 'band' ? 4 : 0;
    const mode = ld.ls !== null ? 2 : (chartId === 2 ? 3 : chartId === 4 ? 4 : 1);
    const nx = Math.sin(ld.da), ny = Math.cos(ld.da);
    const h0Px = ld.dr * baseUnit;
    const kap = chartId === 1 ? 0 : Math.exp(-ld.logZ) / Math.max(1, (chartId === 4 ? disc.SBase() : baseUnit));
    const logScalePx = ld.ls !== null ? (ld.ls + Math.log(baseUnit)) : Math.log(Math.max(1, h0Px));
    const dOpen = {
      mode, chartId, nx, ny, h0Px, kap, vRefPx: baseUnit,
      logZ: ld.logZ, logScalePx, scalePx: Math.exp(Math.min(690, logScalePx)),
    };
    if (ld.dm && m.st) { m.st.view = ld.dm.slice(); if (ld.dp && m.st.colorSym) m.st.colorPerm = ld.dp.slice(); refreshView(m); }
    disc.setDeep(dOpen);
    patLogZoom = ld.logZ;
    patZoom = safeLinearZoom(patLogZoom);
  } else {
    patZoom = Math.min(patZoomMax(m.kind), Math.max(patZoomMin(), look ? look.zoom : 1));
    patLogZoom = Math.log(patZoom);
    if (disc.setZoom) disc.setZoom(patZoom);
    if (m.kind === 'H' && patLogZoom > DEEP_ENTER_LOG_Z) {
      const boxE = disc.rect();
      const ent = enterDeepFromChart(disc.hypGeom(), boxE.width, boxE.height, patLogZoom);
      applyDeepShift(ent.T_enter);
      disc.setDeep(ent.deep);
    }
  }
  if (pane && pane.setZoom) pane.setZoom(patZoom, { sync: false });
  if (isRosette(m)) fenceFlat();
  syncChartUI();
  disc.stop(); stage.stop(); disc.resetNames(); home = ORIGIN.slice(); gone = [1, 0, 0, 0, 1, 0, 0, 0, 1]; trip = 0; clocksCamAnew();
  aim.top = aim.bot = aim.loose = false; aim.travel = 0; aim.turns = 0;
  if (aims()) { const off = aimLook(); aim.top = Math.abs(off.top) < AIM.TOL; aim.bot = Math.abs(off.bot) < AIM.TOL; }
  // (the band opens on its line, unless an address says where the picture stands: its line is then where it lies)
  const tokOpen = viewToken(m);
  bandDepth = 0; bandLost = false; bandIs = undefined;
  if (onBand()) {
    if (look && look.viewed) {
      // (how the picture has come from its opening place: another chart asks it, to stand the picture its own way, leaveBand)
      bandLost = true;
      try { const d = decode(encode(m)), r = m.st.root, A = m.geo.M && m.geo.M[r], B = d && d.geo.M && d.geo.M[r]; if (A && B) gone = tidy(mul(A, inv(B))); } catch { /* then from here */ }
    } else { const S = standOnBand(m); if (S) gone = S.slice(); }
  }
  sel = []; pv = null; phases = []; phaseAt = 0; collarFor = ''; collar = null; active = null; glide = null; playCtrl.clearPlay(); probe = null; slid = null;
  syncGo();
  sub3Html = null; statusHtml = null; statusTone = ''; statusAuto = ''; cutBtnFlash = false; openCut = null;
  feats = featuresOf(m); featAt = new Map(feats.map((x) => [x.key, x])); print.corner = [];
  try { zipSteps = stepCountOf(patchOf(feats)); } catch { zipSteps = 1; }
  // (which guest he chose last: an address says it; without one it stays as it is, from surface to surface)
  if (look) guestKinds.load(look.gk); else guestKinds.sync();
  surfaceViews.load(look ? look.sv : null);
  print.unpainted = !!look?.unpainted;
  {
    const pointy = feats.filter((x) => x.kind === 'cone' || x.kind === 'cusp'), cornery = feats.filter((x) => x.kind === 'corner' || x.kind === 'ideal-corner');
    wv.pointAt = new Map(pointy.map((x, j) => [x.i, j])); wv.cornerAt = new Map(cornery.map((x, j) => [x.corner, pointy.length + j]));
    wv.nF = pointy.length + cornery.length; wv.colors = pointy.concat(cornery).map((x) => x.color);
    wv.W = null; wv.at = null; wv.memo = new Map(); wv.born = new Map(); wv.loose = false; wv.last = null;
  }
  const n = feats.length;
  print.scrollFrame = look?.scrollFrame || null;
  print.theta = look ? look.theta : new Array(n).fill(0);
  print.cut = look && look.cut ? look.cut : 'own';                          // (the Pants layer's cut: an address's, or the surface's own)
  const targetTab = look ? look.tab : (tabForBad && m.kind !== 'B' ? 'pattern' : mainTab);
  if (look && look.named) {
    print.kind = noPrintOn(m, look.print) ? defaultPrintOf(m) : look.print;
    printWant = entryOf(look.print);
    printExplicit = true;
  } else if (targetTab === 'surface' && printedShape(m) && !print.unpainted && !noPrintOn(m, SURFACE_PRINT)) {
    // 3D view defaults newly opened surfaces to Quotient without mutating sticky 2D printWant (n-1220-112153).
    printExplicit = false;
    print.kind = SURFACE_PRINT;
  } else {
    const fnOpen = look ? look.dec : decomposing;
    const want = (!printExplicit && fnOpen && canUseFnPrint(m)) ? FN_PRINT : printWant;
    print.kind = noPrintOn(m, want) ? defaultPrintOf(m) : isFrieze(m) && poorOnFrieze(want) ? FIGURE_PRINT : want;
  }
  sizeFigures(look);
  if (look) { setMain(look.tab, true); setDecompose(look.dec, true); setInfo(look.info, true, look.infoAt); tabForBad = m.kind === 'B' && !look.tabNamed && look.tab === 'surface'; }
  else if (tabForBad && m.kind !== 'B') setMain('pattern', true);
  if (!(look && look.named) && isWoven(print.kind)) print.kind = wovenKind();
  // (a link that names a radial view under a print it does not draw opens as Poincaré's disc)
  if (m.kind === 'H' && isRadialChart(chartKind) && !radialViewDraws(print.kind)) { chartKind = 'disc'; uhpAngle = uhpAngleFor(m, chartKind); disc.setChart(activeChart(), uhpAngle); syncChartUI(); }
  listed(print.kind);
  if (look) setViscosity(look.visc !== null && look.visc !== undefined ? look.visc : JETS_VISCOSITY, { syncAddr: false });
  else if (fluid && typeof fluid.setViscosity === 'function') fluid.setViscosity(getViscosity());
  // ("Time + Color": an address's assignment is this surface's; without an address, one made on another surface is put down)
  if (look) { const a = look.tc ? tcParse(look.tc) : null; if (a) tcSet({ ...a, sig: tcSigOf(m) }); else if (tcGet().sig) tcClear(); }
  else if (tcGet().sig && tcGet().sig !== tcSigOf(m)) tcClear();
  if (look && (look.jets || (look.named && look.print === 'jets'))) fluid.setJetsLook(look.jets || 'glow', true);
  if (look) fluid.setJetStyle(look.jetStyle || 'reset', true);
  if (look) fluid.setWaveInks(look.inks || 'kind', true);
  fluid.applyOnLoad(look?.print === 'waves' ? look.printTime : null);
  syncTorus(true);
  syncPrintUI();
  // (the card "Time + Color" stays open from one surface to the next)
  printMenuUI.syncTimeColorKey();
  if (m.kind === 'B' || !takesTc(print.kind)) tcDialog.close(false); else tcDialog.sync();
  clocksSync();
  syncRingCopies();
  playCtrl.syncAnimPause();
  if (look) marksHis = typeof look.marks === 'boolean' ? look.marks : marksDefault();
  else if (marksHis === null) marksHis = marksDefault();
  else if (marksHis && !jetsWere && !marksDefault()) marksHis = false;
  L = (look && look.g && layoutFrom(viewOf(), look.g, endTokens(m).end)) || build(viewOf()); now3 = L;
  if (!look) { const base0 = encode(m), tok0 = endTokens(m); fresh = { key: base0, v: tokOpen, g: layoutToken(L, tok0.of) }; }
  if (look) stage.view = { ...look.eye };
  pageLoop.setDraw3First(true);
  const sig = sigText(m);
  const field = $('custom-in');
  if (!keepField) field.value = sig.replace(/\*/g, '∗');
  field.dataset.on = '1';
  if (sigFieldCtrl) sigFieldCtrl.syncCost(sigOf(m));
  { const pop = $('custom-pop'); pop.hidden = true; pop.textContent = ''; }
  buildCards(); $('status').innerHTML = '';
  if (about) about.refresh();
  if (look && look.s) { const tok = endTokens(m); sel = [...look.s].map((ch) => tok.end(ch)).filter(Boolean).slice(-2); refreshPreview(); }
  say(); syncCards(); paneBuild(false, true);
  if (look && look.zip !== null) zipUp(look.zip, true); else if (zipView && zipView.isOpen()) hushed(() => zipView.close({ focus: false }));
  if (!(look && look.unf !== null && unfoldUp(look.unf, true)) && unfView && unfView.isOpen()) hushed(() => unfView.close({ focus: false }));
  if (!(keepGo && playCtrl.takeUp(keepGo))) { address(); dirty2 = dirty3 = true; request(); }
  const skipLog = pageFidelity.getSkipLog();
  if (skipLog) skipLog.onViewChange('orbifold');
  if (typeof fidelity.resetMetrics === 'function') fidelity.resetMetrics();
  markViewSwitch();
  schedulePlayWarm(420);
}

// Shape borrows the existing Pattern renderer while the flat stage is away.
// Plain ('plane' in URL/state) is a coating choice. It never replaces a print or its saved assignment.
function syncTorus(force = false, allowDefault = true) {
  const available = mainTab === 'surface' && surfaceViews.front() === printedShape(m);
  if (allowDefault && available && !print.unpainted && !printExplicit && !decomposing && printedShape(m) && !noPrintOn(m, SURFACE_PRINT) && print.kind !== SURFACE_PRINT) {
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
    disc.setChart(activeChart(), uhpAngle);
    disc.setZoom(patZoom);
  }
  if (mode) ensureGeoFresh();
  pageLoop.torusPrint.reset(mode, patZoom);
  invalidateLayouts();
  syncPrintUI();
  redrawAll();
}
printMenuUI = createPrintMenuUI({
  $, PRINTS, entryOf, noPrintOn, defaultPrintOf, isWoven, figured, fluidy, enginePrint, marksDefault, marksOn,
  quotientName: (model) => subtilingName(model) || 'Quotient',
  setMarksHis: (v) => { marksHis = v; }, getModel: () => m, getPrint: () => print,
  setPrintWant: (v) => { printWant = v; }, getFluid: () => fluid, getGovernor: () => governor,
  getFidelity: () => fidelity, getPageFidelity: () => pageFidelity, getSkipLog: () => pageFidelity.getSkipLog(),
  getPlayCtrl: () => playCtrl, closeViewsNote, hostFoot: () => chromeUI.hostFoot(), sizeFigures, evalKagomeStatus, wovenKind, paneBuild, say, address, touch,
  setCollarFor: (v) => { collarFor = v; }, setScStale: (v) => { scStale = v; }, setDirty2: (v) => { dirty2 = v; }, request,
  onSetPrint: (kind, exact) => setPrint(kind, exact),
  toggleTimeColor: () => tcDialog.toggle(),
  isTimeColorOpen: () => tcDialog.isOpen(),
  getTcKeyOff: (still) => tcKeyOff(m, tcCardBase(), { still }),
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
  if (!d || !m || m.kind === 'B' || d.kind !== m.kind) return null;
  if (fluid.getDomainKey() === domainShapeKey(m)) return d;
  // (a slider is moving and the fluid's piece is a frame or two behind: its generators are the ones the offsets are said in)
  return d.tc && d.tc.sig === tcSigOf(m) && d.tc.uid === tcUid() ? d : null;
};
function tcBase() {
  if (!m || m.kind === 'B') return null;
  const d = tcFluidDomain();
  if (d) return d.tc ? d.tc.base : d;
  const key = domainShapeKey(m);
  if (tcBaseMemo.key !== key) { let base = null; try { base = baseFluidDomain(m); } catch { base = null; } tcBaseMemo = { key, base }; }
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
  canvas: $('tc-over'), getModel: () => m, getDomain: () => tcFluidDomain() || (fluidy() ? null : tcCardBase()), getDisc: () => disc, picToDom: picToDomMatrix,
  getGroup: () => { const b = tcCardBase(); return b ? tcGroup(b) : null; },
  onChange: () => { dirty2 = true; if (fluid && (fluidy() || fluid.hasOverlay?.())) fluid.setOverlayDirty(true); request('tc-over'); },
});
tcDialog = createTcDialog({
  pop: $('tc-pop'), key: $('print-tc'), back: $('print-tc'), getModel: () => m, getBase: tcCardBase, overlay: tcOverlay,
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
  return m && clocksPlanMemo.problem && clocksPlanMemo.uid === tcUid() && clocksPlanMemo.base === scrollBase() ? clocksPlanMemo.problem : '';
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
  if (!frame && (!isRosette(m) || rosetteFlows(m))) return tcBase();
  const key = domainShapeKey(m);
  if (scrollMemo?.key !== key || scrollMemo.frame !== frame) {
    const base = scrollLayoutDomain(m, frame, tcBase());
    scrollMemo = { key, frame, base: base && tcGroup(base) ? base : tcBase() };
  }
  return scrollMemo.base;
}
clocksView = createClocksView({
  isShown: patternNeeded, pictureDue, requestFrame, cancelFrame,
  paneAnimating: () => disc.moving() || !!glide || !!playCtrl.getPlay(),
  onFrame: (t) => {
    if (paintingTorus()) { pageLoop.torusPrint.paint(); return; }
    pageFidelity.recordFrame('pattern', t);
    const gm = clocksView?.getGpuMetrics?.() || null;
    if (gm) pageFidelity.meter.noteGpuMetrics(gm, t);
    pageFidelity.getSkipLog()?.noteFrameRendered?.(gm, { pane: 'pattern', drawPerfT: performance.now() });
  },
  onIdle: () => pageFidelity.endStreak('pattern'),
  shutterFrames: () => motionPacer.getConfig().shutter, getTier: () => (governor ? governor.tier : 0),
  canvas: $('clocks'), getModel: () => m, getBase: scrollBase, getPlan: clocksPlan, getDisc: () => disc,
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
  redraw: () => { dirty2 = true; request(print.kind); },
  // (the hyperbolic picture's motion since this was last asked, and how often the picture has been stood anew)
  cameraTravel: () => clocksCam.M,
  cameraMark: () => { const out = { M: clocksCam.M, serial: clocksCam.serial }; clocksCam.M = [1, 0, 0, 0, 1, 0, 0, 0, 1]; return out; },
});
// (the Draw print, draw-view.js and draw-ui.js: the canvas, and the hand and the bar. The view asks the hand for the
// drawing at each frame, and the hand asks the view for the piece: each is handed the other through these closures.)
const drawStore = (() => { try { const s = window.localStorage; s.getItem('orbiflow.draw.tool'); return s; } catch { return null; } })();
const drawView = createDrawView({
  isShown: patternNeeded, pictureDue, requestFrame, cancelFrame,
  paneAnimating: () => disc.moving() || !!glide || !!playCtrl.getPlay(),
  // (its wheels and balls move while the pattern stands: those frames are the pattern's to the meters, as the Clocks')
  onFrame: (t) => {
    if (paintingTorus()) { pageLoop.torusPrint.paint(); return; }
    pageFidelity.recordFrame('pattern', t);
    pageFidelity.getSkipLog()?.noteFrameRendered?.(null, { pane: 'pattern', drawPerfT: performance.now() });
  },
  onIdle: () => pageFidelity.endStreak('pattern'),
  canvas: $('drawing'), getModel: () => m, getBase: scrollBase, getPlan: clocksPlan, getDisc: () => disc,
  rawToPiece: picToPieceRaw, foldedToPiece: scrollToPiece,
  dark: isDark,
  redraw: () => { dirty2 = true; request('draw'); },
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
  cutTap: (p, unit) => { if (!decomposing) return false; const hit = hitAt(p, unit); if (!hit) return false; choose(promote(hit)); return true; },
  // (where a pointer's event is on the picture: a pencil reports several places between two frames)
  placeOf: (e) => { const r = disc.rect(), x = e.clientX - r.left, y = e.clientY - r.top; return { at: disc.toPoint(x, y), xy: [x, y] }; },
  redraw: () => { dirty2 = true; request('draw'); },
  onAct: (what) => { const sl = pageFidelity.getSkipLog(); if (sl) sl.recordAction('draw-' + what); },
});
drawSync = () => drawUi.sync();
const painting = () => (isDrawPrint(print.kind) ? drawUi.isPainting() : fluid.isPainting());
let drawWasOn = null;
function clocksSync() {
  const laid = usesScrollLayout(print.kind) && !!m && m.kind !== 'B', draws = laid && isDrawPrint(print.kind);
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
  if (!m) return;
  syncRingCopies();
  // (the same assignment said in the generators of a reshaped surface is no change of the picture: the address alone)
  // The pane is drawn again whatever the print: a stopped one has no clock to draw it by, and the Clocks stood with
  // the old offsets until something else moved (his note of Sat 12 Dec 2026, 21:53: "If my animation is stopped ...
  // if I change the generator offsets under time and color, it doesn't actually update them").
  if (!(how && how.rewrite)) { dirty2 = true; if (fluid && fluidy()) fluid.markDirty(); }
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
  if (explicit) printExplicit = true;
  if (print.unpainted) { print.unpainted = false; syncTorus(); }
  if (!printMenuUI.applyPrint(kind, exact, { explicit, quiet })) return;
  if (print.torusMode) syncTorus(true);
  // (a print that a radial view does not draw: the picture goes back to Poincaré's disc, where every print is drawn)
  if (m && m.kind === 'H' && isRadialChart(chartKind) && !radialViewDraws(print.kind)) { setChart('disc', true); if (!quiet) address(); }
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
  $, rootEl, slotMain, fullBtn: $('full-btn'), fullExit: $('full-exit'),
  getFluid: () => fluid, getDisc: () => disc, getStage: () => stage, getFidelity: () => fidelity, getGovernor: () => governor,
  getSkipLog: () => pageFidelity.getSkipLog(), getAbout: () => about, getFamous: () => (catalogUI ? catalogUI.famous : null),
  setInfo, closePrintMenu, closeViewsNote, fitMain: () => fitMain(),
  setDirty2: (v) => { dirty2 = v; }, setDirty3: (v) => { dirty3 = v; }, request,
  page,
});
const { hostFoot, setFull } = chromeUI;

catalogUI = createCatalogAndBook({
  $, still, getModel: () => m, getFluid: () => fluid, getDisc: () => disc, getPaneBridge: () => paneBridge, getPane: () => pane,
  getPlayCtrl: () => playCtrl, getFstate: () => pageLoop.fstate, getPhases: () => phases, getGlide: () => glide,
  getPendingSlide: () => pendingSlide, getMovedAt: () => movedAt, getLastInputAt: () => lastInputAt,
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
    if (m) address();
  },
  from: infoBtn,
}) : null;

sigFieldCtrl = installSigFieldAndPad({ $, getModel: () => m, load, surfaceForBad, playCtrl, hostFoot, page });
pathUI = installPathPop({ $, still, playCtrl, fullAddress, framed, FULL, overlay: tcOverlay, getBase: tcCardBase, onWayChosen: wayChosen, onOpen: () => closePopups('path') });
/** The picture, at home, is moved so that `target` stands in its middle (centre-pop.js, findSpecialTarget; play-controller.js, wayTarget). */
function moveToTarget(target) {
  if (!target) return;
  if (target.kind === 'S') {
    const p = target.p;
    if (p[2] < -0.999999) stepSphere(m.st, Math.PI, 0, 0);
    else pan(m, p, [0, 0, 1]);
    moves++; movedAt = performance.now();
  } else if (target.kind === 'E') {
    const p = target.p, ec = activeEuclidChart();
    if (isFrieze(m) && (ec === 'plane' || ec === 'ring')) {
      pan(m, [p[0], 0], [0, 0]);
      m.st.view[5] = 0;
      disc.carryFlat(-p[0], 0);
    } else {
      pan(m, [p[0], p[1]], [0, 0]);
      disc.carryFlat(-p[0], -p[1]);
    }
    if (m.euclid) fenceFlat();
    moves++; movedAt = performance.now();
  } else if (target.kind === 'H' && target.S) {
    if (dist(ORIGIN, target.p) > 1e-9) {
      moveStep({ S: target.S }, 0, true, true);
      settleAll();
      forgetCam(m);
    }
  }
}
/** After a move of Reload's: the picture is drawn anew, and Play goes on if it was on (`keepGo`: playCtrl.asked() of before the move). */
function afterCentreOn(keepGo) {
  pageLoop.resetRestOnCentre();
  paneBuild(false, true);
  refreshPreview();
  fluid.markDirty();
  dirty2 = true;
  if (!(keepGo && playCtrl.takeUp(keepGo))) { request(); address(); }
}
/**
 * A place of Reload's list is brought to the middle. Play goes on through it: his note of Thu 17 Dec 2026, 09:53,
 * "When the thing is animating and I change a different camera view by a long press on reload, it shouldn't stop the
 * animation; the animation should continue." Until then the way home stopped Play, and so did every place.
 */
function centreOn(pt) {
  if (!m || m.kind === 'B' || !pt) { centre(); return; }
  const keepGo = playCtrl.asked();
  centre(keepGo);
  // (the scene is the picture's as it stands, and the picture has just gone home: the scene of before the move would
  //  give the place where it was seen from there, so that a place chosen twice, or from a view dragged aside, came
  //  to another spot on a flat or a round surface. The address does not change with the view, so the scene is told.)
  scStale = true;
  const scNow = m.kind === 'H' ? scene(m, 8, { cache: false }) : ensureScene();
  moveToTarget(findSpecialTarget(m, pt, scNow));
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
  if (!m || m.kind === 'B') return false;
  const dir = playCtrl.getPath().dir;
  if (dir === null || dir === undefined || typeof dir === 'number') return false;
  const id = playCtrl.wayPlace(dir), pt = id === null ? null : specialPointsOf(m).find((x) => x.id === id) || null;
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
  if (!m || m.kind === 'B' || !base || !M) return null;
  let what = null;
  try {
    const P = picToDomMatrix(m, base);
    if (!P) return null;
    const Mpic = m.kind === 'H' ? tidy(mul(inv(P.M), mul(M, P.M)))
      : m.kind === 'E' ? mul3(invIso('E', P.Vi), mul3(M, P.Vi))
        : m.kind === 'S' ? mul3(P.view, mul3(M, invIso('S', P.view))) : null;
    what = Mpic ? describeIso(m.kind, Mpic) : null;
  } catch { what = null; }
  if (!what) return null;
  const fin = (q) => Array.isArray(q) && q.every(Number.isFinite);
  if (m.kind === 'H') {
    const raw = what.type === 'turn' ? what.centre
      : (what.type === 'mirror' || what.type === 'glide' || what.type === 'slide') && what.axis ? footOn(ORIGIN, what.axis)
        : what.type === 'limit' && fin(what.centre) ? horoFoot(ORIGIN, what.centre) : null;
    if (!fin(raw)) return null;
    const p = [raw[0], raw[1], Math.hypot(1, raw[0], raw[1])];
    return { kind: 'H', p, S: hypSlide(p, ORIGIN) };
  }
  if (m.kind === 'E') {
    if (what.type === 'turn' && fin(what.centre)) return { kind: 'E', p: [what.centre[0], what.centre[1], 1] };
    const ax = what.axis;
    if ((what.type === 'mirror' || what.type === 'glide') && ax && fin(ax.at) && fin(ax.dir)) {
      const t = -(ax.at[0] * ax.dir[0] + ax.at[1] * ax.dir[1]);
      return { kind: 'E', p: [ax.at[0] + t * ax.dir[0], ax.at[1] + t * ax.dir[1], 1] };
    }
    return null;
  }
  if (m.kind === 'S') {
    if ((what.type === 'turn' || what.type === 'roto') && fin(what.centre)) {
      const c = what.centre;
      return { kind: 'S', p: c[2] >= 0 ? c.slice() : [-c[0], -c[1], -c[2]] };
    }
    if (what.type === 'mirror' && fin(what.axis)) {
      const n = what.axis, q = [-n[2] * n[0], -n[2] * n[1], 1 - n[2] * n[2]], l = Math.hypot(q[0], q[1], q[2]);
      return { kind: 'S', p: l > 1e-6 ? [q[0] / l, q[1] / l, q[2] / l] : [1, 0, 0] };
    }
  }
  return null;
}
/** Right-clicking a generator row in Time + Color centres the picture on that generator (n-1219-125855). */
function centreOnGen(base, setIdx, genIdx) {
  if (!m || m.kind === 'B') return false;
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
  if (!m || m.kind === 'B' || !wayId) return false;
  const id = playCtrl.wayPlace(wayId), pt = id === null ? null : specialPointsOf(m).find((x) => x.id === id) || null;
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
/**
 * The place Reload goes to, by its id among the surface's named places (null: none, and Reload goes to Play's
 * generator or home). His note of Fri 18 Dec 2026, 09:37, of Reload's list: "it should remember it, so clicking the
 * center again should center at the same point."
 * One piece of state (DESIGN_PRINCIPLES.md, 5). Its owner is this file; it opens as none; the address keeps it as
 * `at=`. What changes it: a place chosen in Reload's list (kept); the kept place's own key pressed again (put down,
 * as Play's list puts a path down); a path chosen in Play's list (put down: Reload then goes to that path's
 * generator, the later choice of the two); another surface (put down); an address. A cut that takes the place away
 * leaves the id with no place, which is none.
 */
let centreAt = null;
function keptPlace() {
  if (centreAt === null || !m || m.kind === 'B') return null;
  return specialPointsOf(m).find((x) => x.id === centreAt) || null;
}
/** A place was chosen in Reload's list: it comes to the middle and is kept; the kept one, pressed again, is put down and the picture goes home. */
function placeChosen(pt) {
  if (pt && pt.id === centreAt) { centreAt = null; wayHome(); touch(); return; }
  centreAt = pt ? pt.id : null;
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
  centreAt = null;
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
  getModel: () => m,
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
  zoom: () => (m && m.kind !== 'B' ? { z: patZoom, min: patZoomMin(), max: Math.min(patZoomMax(), PAT_ZOOM_MAX) } : null),
  zoomBy: (d) => { if (disc.zoomBy) disc.zoomBy(d); },
  // (a radial view's own number, its reach or the soft disc's pull: radial-chart.js)
  param: () => (m && m.kind === 'H' && isRadialChart(chartKind) ? { name: RADIAL_RANGE[chartKind].name, v: radialParam(chartKind), min: RADIAL_RANGE[chartKind].min, max: RADIAL_RANGE[chartKind].max, own: radialStartNow(chartKind), snap: RADIAL_SNAP } : null),
  setParam: (v) => setChartParam(v),
  // (as turnPattern has it: a band and a frieze's strip lie level, and a frieze turns only as a ring or on the ball)
  canTurn: () => !!m && m.kind !== 'B' && !disc.lockY && !(m.kind === 'H' && chartKind === 'band')
    && !(m.kind === 'E' && isFrieze(m) && activeEuclidChart() !== 'ring' && activeEuclidChart() !== 'riemann'),
  // (the card's wheel counts clockwise on the screen, as the hand goes round it; the pane's own turn counts the other way)
  turnBy: (a) => { if (disc.turnBy) disc.turnBy(-a); },
  places: () => (!figureAlone() && m && m.kind !== 'B' ? specialPointsOf(m) : []),
  kept: () => keptPlace()?.id ?? null,
  goPlace: placeChosen,
  // (home itself: a place that Reload was keeping is put down first)
  goHome: () => { centreAt = null; wayHome(); touch(); },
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
  try { cutInkCached = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || (dark ? '#3cb8ab' : '#0f766e'); } catch { cutInkCached = dark ? '#3cb8ab' : '#0f766e'; }
  stage.setTheme(dark ? { front: [0.42, 0.74, 0.7], back: [0.88, 0.78, 0.52], ink: [0.93, 0.93, 0.95], hi: [1.0, 0.84, 0.25], cut: [0.235, 0.722, 0.671] } : { front: [0.5, 0.79, 0.75], back: [0.93, 0.85, 0.63], ink: [0.13, 0.13, 0.16], hi: [1.0, 0.77, 0.0], cut: [0.03, 0.36, 0.33] });
  if (zipView) zipView.theme();
  if (unfView) unfView.theme();
  drawView.touch(); drawUi.sync();
  fluid.markDirty(); dirty2 = dirty3 = true; request();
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
  getModel: () => m, getDisc: () => disc, getStage: () => stage, getFluid: () => fluid,
  getPaneBridge: () => paneBridge, getPlayCtrl: () => playCtrl, getGovernor: () => governor,
  getZipView: () => zipView, getUnfView: () => unfView, getAbout: () => about, getFamous: () => catalogUI.famous,
  isDecomposing: () => decomposing, isBoth: both, isShown2: shown2, isShown3: shown3, getMainTab: () => mainTab,
  cardsAreTabs, setOpenCut: (v) => { openCut = v; }, syncOpen, hitAt, playable, choose, cutNow, setMarks, marksOn, load, wayHome, figureAlone, resetFigure,
  movePattern, settleAll, panePush, refreshPreview, address, handOnPlay, unslide, clearGlide: () => { glide = null; },
  setGoCaught: (v) => { goCaught = v; }, setMain, setDecompose, setInfo, zipUp, unfoldUp,
  bookWalks: () => bookWalks(), bookGo: catalogUI.bookGo, infoUp, fullAddress, flatChartOf, activeChart, setChart,
  decode, openLook, holdTier: pageFidelity.holdTier, setScreenWatch: pageFidelity.setScreenWatch, setTopline: pageFidelity.setTopline,
  onToplineParam: (tl) => { urlDebug = tl; touch(); },
  centreOnWayId,
  setToyAsked: (v) => { toyAsked = v; }, toyDue, setToy, fitMain, sizeLatencyCanvas,
  isPrintMenuOpen: printMenuUI.isPrintMenuOpen, closePrintMenu, isFull: chromeUI.isFull, setFull,
  centreManaged: true, syncPenHoverTarget: getPenHover.syncTarget,
  isTimeColorOpen: () => tcDialog.isOpen(), closeTimeColor: () => tcDialog.close(true),
  activeTouchPtrs, activeAllPtrs, setLastInputAt: (v) => { lastInputAt = v; },
  setLastGestureTouch: (v) => { lastGestureTouch = v; }, setLastWheelAt: (v) => { lastWheelAt = v; },
  setZKeyHeld: (v) => { zKeyHeld = v; }, setDirty2: (v) => { dirty2 = v; }, setDirty3: (v) => { dirty3 = v; },
  request, isTypingTarget, isPainting: () => painting(),
  page,
});

// Right-clicking a feature directly on the pattern canvas centres on it (n-1219-125855); empty background keeps the default menu.
if (p2El) {
  p2El.addEventListener('contextmenu', (ev) => {
    if (!m || m.kind === 'B' || !disc || painting()) return;
    const r = disc.rect();
    const p = disc.toPoint(ev.clientX - r.left, ev.clientY - r.top);
    if (!p) return;
    const hit = hitAt(p, disc.unitAt(p));
    if (!hit) return;
    const pt = specialPointsOf(m).find((x) => (hit.k !== undefined && x.k === hit.k) || (hit.f !== undefined && x.f === hit.f) || (hit.cut !== undefined && x.cut === hit.cut)) || null;
    if (!pt) return;
    ev.preventDefault();
    placeChosen(pt);
  });
}

loop.bindVisibility(document, {
  onHide: () => { coiCtrl.onVisibilityChange(true); endStreak(); if (disc.resetGpuMonitor) disc.resetGpuMonitor(); if (fluid && fluid.resetGpuMonitor) fluid.resetGpuMonitor(); if (stage && stage.resetGpuMonitor) stage.resetGpuMonitor(); screenLink.pause(); },
  onShow: () => { coiCtrl.onVisibilityChange(false); screenLink.resume(); if (disc.resetGpuMonitor) disc.resetGpuMonitor(); if (fluid && fluid.resetGpuMonitor) fluid.resetGpuMonitor(); if (stage && stage.resetGpuMonitor) stage.resetGpuMonitor(); governor.resetWindow(); dirty2 = true; dirty3 = true; request(); paintAfterProbe(); },
});

pageFidelity.initScreenWatch();
{ const asked = [toyOf(location.hash), toyOf(location.search)].find((t) => t !== null); toyAsked = asked === true; setToy(toyDue(), { quiet: true }); }
onMq(phoneMq, () => setToy(toyDue(), { quiet: true }));
rowKeys();
for (const q of [wideMq, shortSideMq]) onMq(q, () => { standReset(); rowKeys(); });
if (jetsLike(printWant) && !(disc && disc.hasChainGL && disc.hasChainGL())) printWant = 'chain';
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
      if (!shown3() && m && !playCtrl.getPlay() && !disc.moving() && !disc.holding() && !glide && !activeAllPtrs.size) {
        // Stage setup queries GL synchronously. Don't make it wait behind
        // the initial pattern's driver work on a cold cache.
        shaderCompile.whenIdle().then(() => later('stage3.warm', () => {
          if (!shown3() && m && !playCtrl.getPlay() && !disc.moving() && !disc.holding() && !glide && !activeAllPtrs.size) stage.warm();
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
  handAt: () => (activeAllPtrs.size > 0 ? performance.now() : lastInputAt),
  getCatalogOpenSnap: () => (catalogUI.famous && catalogUI.famous.isOpen() && typeof catalogUI.famous.summary === 'function' ? catalogUI.famous.summary() : null),
  getUiFlags: () => ({
    surfaceView: shown3() ? surfaceViews.front() : '',
    mainTab, framedElsewhere: FRAMED_ELSEWHERE, marksOn: marksOn(), full: chromeUI.isFull(),
    visc: getViscosity(), multiscale: getMultiscale(), printMenuOpen: printMenuUI.isPrintMenuOpen(),
    printTuning: printMenuUI.isPrintTuning(), viewsNoteOpen: !!($('views-note') && !$('views-note').hidden),
    infoOpen: infoUp(), zipOpen: !!(zipView && zipView.isOpen()), unfoldOpen: !!(unfView && unfView.isOpen()),
    toy, decomposing,
  }),
  getAddrLast: () => addrLast,
  getPhasesLen: () => phases.length,
  onWake: () => { if (fluidy()) fluid.markDirty(); dirty2 = dirty3 = true; request('wake'); },
  page,
});

if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      if (shown3()) { dirty3 = true; if (stage && typeof stage.request === 'function') stage.request(); request('visibility'); }
      if (shown2()) { dirty2 = true; if (fluidy()) fluid.markDirty(); request('visibility'); }
    }
  });
}

installPageApi({
  currentLoopProblem,
  $, INITIAL_SEARCH, INITIAL_HASH, PRINTS, stage, disc, fluid, paneBridge, pane, paneGap, motionPacer, playCtrl,
  viewsUI, sceneCtrl, pageFidelity, pageLoop, printMenuUI, catalogUI, chromeUI, pathUI, centreUI, viewUI,
  getPenTaps: inputUI.penTaps, getPenHover, getAbout: () => about, getZipView: () => zipView, getUnfView: () => unfView,
  getModel: () => m, getFeats: () => feats, getPrint: () => print, getSel: () => sel, getCollar: () => collar,
  getHome: () => home, getGone: () => gone, getTrip: () => trip, getPhases: () => phases, getGlide: () => glide,
  getPatZoom: () => patZoom, getUhpAngle: () => uhpAngle, getMainTab: () => mainTab, getOpenCut: () => openCut, surfaceViews,
  getToy: () => toy, getDecomposing: () => decomposing, isDark, isShown2: shown2, isShown3: shown3,
  activeChart, figured, styleOf, figureTheta, marksOn, fullAddress, address, ensureGeoFresh, ensureLayoutFresh,
  getLayout: () => L, ensureScene, evalKagomeStatus, unfoldKey, unfoldWhy, aim, aims, aimLook, bandState, playable, goOn, goLine,
  choose, setChart, setZoom, setMain, setDecompose, setInfo, setTheme, setMarks, setPrint, stepView, cutNow, joinNow, showCut,
  zipUp, unfoldUp, setToyAsked: (v) => { toyAsked = v; }, toyDue, setToy, setDirty2: (v) => { dirty2 = v; },
  request, coiCtrl, getTimes: () => times, paneBuild, getZipSteps: () => zipSteps, getGuest: () => guestKinds.state(), tcDialog, tcOverlay, clocksView, drawView, drawUi,
  // (for the checks: the mark a tap at this place of the pattern would choose with the scissors on)
  hitKey: (p, unit) => { const h = hitAt(p, unit); return h ? keyOf(promote(h)) : null; },
  // (the Ripples' colours, and the address says so where every feature has its own)
  setJetStyle: (patch) => { const got = fluid.setJetStyle(patch); if (m) address(); return got; },
  setJetWells: (n) => { const got = fluid.setJetWells(n); if (m) address(); return got; },
  setWaveInks: (mode) => { const got = fluid.setWaveInks(mode); if (m) address(); return got; },
  page,
});
