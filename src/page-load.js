// page-load.js — a surface is opened: from an address, or in the place of another. load() is the whole of it, in steps.

import { request } from './loop.js';
import { refreshView, encode, decode, viewToken, endTokens, chosenOf, featuresOf, isCorner, sigOf, sigText, rootAt, ROOT_NEAR } from './model.js';
import { FN_PRINT, SURFACE_PRINT, FIGURE_PRINT, isWoven, entryOf, poorOnFrieze, programmeOf, takesTc } from './print-kinds.js';
import { defaultPrintOf, noPrintOn, canUseFnPrint } from './print-on.js';
import { build, layoutFrom } from './figure-layout.js';
import { chartZoomMax, isRadialChart } from './chart.js';
import { DEEP_ENTER_LOG_Z, safeLinearZoom, enterDeepFromChart, deepMotionTold, deepOfLink, deepRise, deepStood } from './hyp-deep-zoom.js';
import { standOnBand } from './band-line.js';
import { euclidSubtype, isFrieze, isRosette, defaultRiemannView } from './euclid-chart.js';
import { JETS_VISCOSITY } from './viscosity.js';
import { mul, inv, tidy } from './hyp.js';
import { standSphere } from './sphere.js';
import { opensByPane } from './sphere-chart.js';
import { areaOfState } from './tree.js';
import { cellScaleOf } from './euclid-model.js';
import { ROSETTE_VIEW, ROSETTE_WHOLE, rosetteLocked, rosetteWhole } from './euclid-rosette.js';
import { patchOf } from './zipword.js';
import { stepCountOf } from './zipview.js';
import { tcAsked, tcSigOf } from './fluid-domain.js';
import { tcGet, tcSet, tcClear, tcFresh, tcStep } from './tc-store.js';
import { tcEachAsked, tcStandOn } from './tc-kernel.js';
import { AIM } from './page-views.js';
import { setRadialParam, startRadialParams } from './radial-chart.js';
import { firstEye, printedShape } from './printed-shapes.js';
import { isPainted } from './skin-sheet.js';
import { DISC_ID, UHP_ID, KLEIN_ID, BAND_ID } from './chart-ids.js';

export function createPageLoad({ page, ask, parts, dom: { $ } }) {
  const { fluid, disc, pane: { pane }, stage } = parts;
  const print = page.print;
  const { marksDefault, activeChart, activeEuclidChart, clampPatZoom, onBand, radialRefused, viewOf, zoomTold } = ask;
  const { uhpAngleFor, aim, aims, aimLook } = parts.aim;

  // ---- the steps of an opening, in their order: what one of them leaves, the next ones read

  /** What the page was in the middle of, with the surface that was up, is over. */
  function letGo(look, card) {
    page.choice.card = card; page.hand.pendingSlide = null; page.view.geoStale = false; page.figure.layoutStale = false; page.hand.probedSlideId = null;
    clearTimeout(page.hand.slideRestTimer); page.hand.slideRestTimer = 0; page.hand.slideUntil = 0;
    clearTimeout(page.hand.twistOff); page.hand.twisting = null;           // (it holds the number of a cut, and the next surface has one of that number too)
    page.pane.collarFast = false; parts.pane.buildAt = 0;
    parts.loop.invalidateBareFluidRimKey(); page.pane.scStale = true; page.pane.scOnlyLines = false; page.pane.tagsSeeded = false;
    parts.loop.invalidateMarkUnits();
    fluid.resetOnLoad(look?.wells ?? null); parts.scene.resetKagome(); parts.printMenu.closePrintMenu(false);
    // (Unfold is shut while its surface is still there. Shut afterwards it asked the new one for the old one's tile, and the load broke off half way)
    if (parts.guests?.unfNow()) { parts.print.fromUnfold(true); parts.guests.hushed(() => parts.guests.unfNow().close({ focus: false, now: true })); }
  }

  /** Play's path, its pause and the place Reload goes to: an address's; else they stay while the surface is the same one. */
  function takePath(look, model) {
    // (the time that it stands at is that print's which goes by one: the one that waits under an open Unfold, too)
    if (look) parts.play.setPrintPaused(look.printPaused, /^(clocks|draw)$/.test(look.whose?.aside?.kind ?? look.print) ? look.printTime : null);
    if (look) parts.play.setPath(look.path || null, true); else if (!page.view.m || sigText(page.view.m) !== sigText(model)) parts.play.setPath(null, true);
    if (look) page.choice.centreAt = look.centreAt || null; else if (!page.view.m || sigText(page.view.m) !== sigText(model)) page.choice.centreAt = null;
  }

  /** The chart that the surface is shown in, and the pane told of both. */
  function standInChart(look, surfaceWas, saved) {
    const m = page.view.m;
    if (m.kind === 'H') parts.charts.openIn(look, surfaceWas !== sigText(m));
    // (a surface that is opened gives each radial view the number its own tile asks for, radial-chart.js, radialStart:
    //  large tiles open far out, small ones near. A link says what it means: its own number, or the surface's.)
    if (m.kind === 'H' && (look || surfaceWas !== sigText(m))) startRadialParams(areaOfState(m.st));
    if (look && m.kind === 'H' && isRadialChart(page.view.chartKind) && look.chartParam !== null && look.chartParam !== undefined) setRadialParam(page.view.chartKind, look.chartParam);
    if (look && m.kind === 'S' && look.sphereChart) page.view.sphereChart = look.sphereChart;
    if (m.kind === 'S') standSphere(m.st, activeChart());
    if (m.kind === 'E') {
      const sub = euclidSubtype(m) || 'wallpaper';
      if (look && look.euclidChart) parts.charts.setActiveEuclidChart(look.euclidChart);
      page.view.riemannView = (look && look.ball) || defaultRiemannView(sub, activeEuclidChart()); page.view.turnedBalls = {}; page.view.riemannSubtype = sub;
      disc.setEuclidSubtype(sub);
      disc.setRiemannView(page.view.riemannView);
    }
    page.view.uhpAngle = m.kind === 'H' ? uhpAngleFor(m, page.view.chartKind) : 0;
    parts.charts.openAxis(saved);
    disc.kind = m.kind; parts.charts.syncLockY();
    const opensWhole = isRosette(m) && rosetteWhole(m.st.rosette);
    disc.setWhole(opensWhole ? ROSETTE_WHOLE : 0);
    disc.setCover(isRosette(m) && !opensWhole ? ROSETTE_VIEW : 0);
    disc.setKept(isRosette(m) && rosetteLocked(m.st.rosette));
    disc.setCellScale(cellScaleOf(m));
    parts.charts.syncRingCopies();
    disc.setChart(activeChart(), page.view.uhpAngle);
    disc.takeBack(page.view.patZoom);
    disc.setDeep(null);
    // (with the address's own zoom, for the disc has the one before yet: openZoom. A link from Orbiflow Mini can be nearer than this chart goes, and what is in the middle there is to stay in it)
    const near = look ? clampPatZoom(look.zoom) : 0, part = look ? near / look.zoom : 1;
    disc.setViewOffset(...(look?.viewOffset ?? [0, 0]).map((v) => v * part), near);
    if (m.kind === 'S') disc.setPeircePan(m.st.peircePan);
  }

  /** (the copy that an address has the colours stand on is taken already, with the view: standOver) */
  let copyStands = false;
  /** The zoom of an address that stands past what a chart's own numbers can hold (hyp-deep-zoom.js, parseDeepUrlParams). */
  function openDeep(look) {
    const ld = look.deep, m = page.view.m, chartId = { uhp: UHP_ID, klein: KLEIN_ID, band: BAND_ID }[page.view.chartKind] ?? DISC_ID;
    const told = deepOfLink(ld, chartId, disc.RpxBase(), chartId === BAND_ID ? disc.SBase() : disc.RpxBase()), deep = deepStood(told);
    if (ld.dm && m.st) { m.st.view = ld.dm.slice(); if (ld.dp && m.st.colorSym) m.st.colorPerm = ld.dp.slice(); refreshView(m); }
    if (deep.vRefPx !== told.vRefPx) standOver(told, deep, look);
    disc.setDeep(deep);
    page.view.patLogZoom = ld.logZ;
    page.view.patZoom = safeLinearZoom(page.view.patLogZoom);
  }
  /**
   * An address tells the view by the rim from the pane's radius over it, and the camera's frame stands as high as the picture's middle does (hyp-deep-zoom.js, deepStood): the view is told from there. The tile that it is told from stays, where
   * that is near; an address of before Sun 27 Dec 2026 has one by the rim, and the picture is told from another then. With it goes the copy that the colours stand on, which the address tells of its own tile.
   */
  function standOver(told, deep, look) {
    const m = page.view.m, { view } = m.st, S = deepRise(deep, told);
    m.st.view = mul(S, view);
    refreshView(m);
    if (m.st.elementary || rootAt(m)[2] < ROOT_NEAR) { parts.play.reframe(S); return; }       // (which line Play goes along is told there too)
    m.st.view = view;
    refreshView(m);
    if (look.tc) { tcStandOn(m.st, look.copy); copyStands = true; }
    parts.camera.applyDeepShift(deepRise(told, deep));
  }
  /** Any other zoom, within the chart's own two ends. */
  function openZoom(look) {
    const m = page.view.m;
    page.view.patZoom = clampPatZoom(look ? look.zoom : 1);
    page.view.patLogZoom = Math.log(page.view.patZoom);
    disc.setZoom(page.view.patZoom);
    if (m.kind === 'H' && page.view.patLogZoom > DEEP_ENTER_LOG_Z) {
      const boxE = disc.rect();
      const ent = enterDeepFromChart(disc.hypGeom(), boxE.width, boxE.height, page.view.patLogZoom);
      parts.camera.applyDeepShift(ent.T_enter);
      disc.setDeep({ ...ent.deep, mid: disc.freeMid() });
    }
  }

  /** An address tells how near Mercator's strip is by the shape of its pane (page-address.js, zoomUnit), and that is as it will be once the cards stand: on a phone the scissors' cards take some of it. */
  function openAsTold(look) {
    if (!look?.zoomSaid || page.view.m.kind !== 'S' || !opensByPane(activeChart())) return;
    disc.invalidateSize();
    const near = clampPatZoom(look.zoomSaid / zoomTold(1));
    if (near !== page.view.patZoom) { parts.camera.setZoom(near, true); parts.meters.resetFidelityZoom(near); }
  }

  /** How near a hand has brought what lies open, by an address: of a ball so many times as near as the Pattern stands as that says of the two, for a map of it tells its zoom by another size than the page counts by (page-address.js, fullAddress). */
  const nearerBy = ({ hand, zoomSaid }) => (hand.zoom && zoomSaid && page.view.m.kind === 'S' ? (hand.zoom / zoomSaid) * page.view.patZoom : hand.zoom);

  /** The band opens on its line, and so does the geodesic strip, unless an address says where the picture stands: its line is then where it lies. */
  function openBand(look) {
    const m = page.view.m;
    page.view.bandDepth = 0; page.view.bandLost = false;
    if (onBand()) {
      if (look && look.viewed) {
        // (how the picture has come from its opening place: another chart asks it, to stand the picture its own way, leaveBand)
        page.view.bandLost = true;
        try { const d = decode(encode(m)), r = m.st.root, A = m.geo.M && m.geo.M[r], B = d && d.geo.M && d.geo.M[r]; if (A && B) page.view.gone = tidy(mul(A, inv(B))); } catch { /* then from here */ }
      } else { const S = standOnBand(m); if (S) page.view.gone = S.slice(); }
    }
  }

  /** Nothing is chosen, lit, cut or moving, and every line of words is written again. */
  function clearChoice() {
    page.choice.sel = []; page.choice.pv = null; page.figure.phases = []; page.figure.phaseAt = 0; page.pane.collarFor = ''; page.pane.collar = null; page.choice.active = null; page.hand.glide = null; parts.play.clearPlay(); page.hand.probe = null; page.hand.farCut = null;
    parts.play.syncGo();
    parts.words.forgetSaid(); page.choice.openCut = null;
  }

  /** The surface's features, and what is numbered by them: the figure's steps, and the points of the weave (`wv`). */
  function countFeatures() {
    const m = page.view.m;
    page.view.feats = featuresOf(m); page.view.featAt = new Map(page.view.feats.map((x) => [x.key, x])); print.corner = [];
    try { page.figure.zipSteps = stepCountOf(patchOf(page.view.feats)); } catch { page.figure.zipSteps = 1; }
  }
  function restWeave() {
    const { wv } = parts.scene;
    const pointy = page.view.feats.filter((x) => x.kind === 'cone' || x.kind === 'cusp'), cornery = page.view.feats.filter(isCorner);
    wv.pointAt = new Map(pointy.map((x, j) => [x.i, j])); wv.cornerAt = new Map(cornery.map((x, j) => [x.corner, pointy.length + j]));
    wv.nF = pointy.length + cornery.length; wv.colors = pointy.concat(cornery).map((x) => x.color);
    wv.W = null; wv.at = null; wv.memo = new Map(); wv.born = new Map(); wv.loose = false; wv.last = null;
  }

  /** The print: an address's, else the one he chose, where it can be had; and with none chosen the Quotient on a shape that is in front, the page's own in the Pattern. */
  function takePrint(look) {
    const m = page.view.m, n = page.view.feats.length;
    print.scrollFrame = look?.scrollFrame || null;
    print.theta = look ? look.theta : new Array(n).fill(0);
    print.cut = look && look.cut ? look.cut : 'own';                          // (the Pants layer's cut: an address's, or the surface's own)
    const cutting = look ? look.dec : page.layout.decomposing;               // (the scissors are on: a painted figure comes in the print of the cuts, the Pebbles, below)
    const targetTab = look ? look.tab : (page.layout.tabForBad && m.kind !== 'B' ? 'pattern' : page.layout.mainTab);
    if (look && look.named) {
      print.kind = noPrintOn(m, look.print) ? defaultPrintOf(m) : look.print;
      page.choice.printWant = look.whose?.want ?? entryOf(look.print);
      page.choice.printExplicit = true;                                      // (one that nobody chose, too, is laid as the address has it: load, below)
    } else if (targetTab === 'surface' && printedShape(m) && !(cutting && isPainted(printedShape(m))) && !print.unpainted && !page.choice.printExplicit && !noPrintOn(m, SURFACE_PRINT)) {
      // The 3D view's own print, the Quotient, where he has chosen none (n-1220-112153; the print he wants in the 2D view, printWant, stays).
      // One that he chose goes on to the next surface: "When I switch to a different surface, I want it to keep the same pattern as the
      // last one" (his note of Tue 22 Dec 2026, 12:55, n-1222-125530; until then every new surface was in the Quotient again).
      print.kind = SURFACE_PRINT;
    } else {
      const want = (!page.choice.printExplicit && cutting && canUseFnPrint(m)) ? FN_PRINT : page.choice.printWant;
      print.kind = noPrintOn(m, want) ? defaultPrintOf(m) : isFrieze(m) && poorOnFrieze(want) ? FIGURE_PRINT : want;
    }
    parts.figures.sizeFigures(look);
  }

  /** Which picture is in front, the scissors and the (i) card, as an address has them. */
  function takeLayout(look) {
    const m = page.view.m;
    // (scissors that go, go first: else the picture in front would be made with them, and at once without)
    if (look) { if (!look.dec) parts.layout.setDecompose(false, true); parts.layout.setMain(look.tab, true); parts.layout.setDecompose(look.dec, true); parts.about.setInfo(look.info, true, look.infoAt); page.layout.tabForBad = m.kind === 'B' && !look.tabNamed && look.tab === 'surface'; }
    else if (page.layout.tabForBad && m.kind !== 'B') parts.layout.setMain('pattern', true);
  }

  /**
   * "Time + Color" on another surface, opened with no address: the offsets were for the generators of the one before and are put down. What time does by itself asks nothing of a generator, so that stays, with its colours (principle 5: only he
   * changes it). On a surface that cannot show it, a bad orbifold between two letters of a name or one with colours of its own, it waits and is no surface's.
   */
  function takeStepOn(m) {
    const { sig, n } = tcGet(), step = tcStep();
    if (step) tcSet({ ...tcFresh(), sig: m.st?.colorSym ? '' : tcSigOf(m), n, step }); else if (sig) tcClear();
  }
  /** What the prints that move are set to: the Jets' nozzles, viscosity and look, the Waves' equation and its numbers, the Ripples' inks, "Time + Color". */
  function takeFluid(look) {
    if (look) fluid.setNozzle(look.nozzle);                                    // (null, where the address does not say it, is the size that the page opens with)
    if (look) parts.printMenu.setViscosity(look.visc !== null && look.visc !== undefined ? look.visc : JETS_VISCOSITY, { syncAddr: false });
    else if (fluid && typeof fluid.setViscosity === 'function') fluid.setViscosity(parts.printMenu.getViscosity());
    // ("Time + Color": an address's assignment is this surface's, and all there is; without an address, one made on another surface is put down)
    if (look) { const a = look.tc ? tcAsked(page.view.m, look.tc) : null; if (a) { tcSet({ ...a, sig: tcSigOf(page.view.m) }); if (!copyStands) tcStandOn(page.view.m.st, look.copy); tcEachAsked(look.each); parts.body.under(); } else if (tcGet().sig || tcStep()) tcClear(); }
    else if (tcGet().sig !== tcSigOf(page.view.m)) takeStepOn(page.view.m);
    // (after a Cut the Scrolls, the Clocks, Draw and the Waves stand on a piece of their own, and the offsets are said for its generators: it is laid
    //  before the fluid's is, below. Until Fri 25 Dec 2026 that one took them for its own and handed them on, and a link made in the Clocks
    //  after a Cut opened in other colours)
    if (print.scrollFrame) parts.timeColor.countOn();
    if (look && (look.jets || (look.named && look.print === 'jets'))) fluid.setJetsLook(look.jets || 'glow', true);
    if (look) fluid.setJetStyle(look.jetStyle || 'reset', true);
    if (look) fluid.setWaveInks(look.inks || 'kind', true);
    if (look) fluid.setFieldLook(look.field, true);
    // (the time that it stands at, of one that is worked out at every pixel in the Jets' seat, the Waves or the Ripples: the Swirls and Draw have had theirs, takePath)
    fluid.applyOnLoad(programmeOf(look?.whose?.aside?.kind ?? look?.print) === 'jets' ? null : look.printTime);
  }

  /** The print's keys and cards say what is on. */
  function syncPrintKeys(look) {
    if (look) parts.print.syncTorus(true); else parts.print.takeUp(true);
    parts.print.makeFigure();
    parts.printMenu.syncPrintUI();
    // (the card "Time + Color" stays open from one surface to the next)
    parts.printMenu.syncTimeColorKey();
    if (page.view.m.kind === 'B' || !takesTc(print.kind)) parts.timeColor.tcDialog.close(false); else parts.timeColor.tcDialog.sync();
    parts.copies.clocksSync();
    parts.charts.syncRingCopies();
    parts.play.syncAnimPause();
  }

  /** The field and the cards are the new surface's. */
  function writeCards(keepField) {
    const m = page.view.m, sig = sigText(m);
    const field = $('custom-in');
    if (!keepField) field.value = sig.replace(/\*/g, '∗');
    field.dataset.on = '1';
    parts.sigField?.syncCost(sigOf(m));
    { const pop = $('custom-pop'); pop.hidden = true; pop.textContent = ''; }
    parts.cards.buildCards(); $('status').innerHTML = '';
    parts.about?.about?.refresh();
  }

  /**
   * A surface is opened. `look`: what an address says beyond the surface (page-address.js, lookOf). Without one the
   * page goes on as it was, as far as the new surface can show it: its print, its layout, and Play if it was on.
   * `keepField`: the field is being typed in. `card`: the famous surface that was chosen. `saved`: the address has a view.
   */
  function load(model, { keepField = false, look = null, card = null, saved = false } = {}) {
    parts.meters.fidelity.suppress(450);
    const jetsWere = page.choice.marksHis !== null && !marksDefault();
    const keepGo = look ? null : parts.play.asked();
    parts.meters.endStreak();
    parts.meters.governor.resetForSwitch();
    parts.meters.governor.resetWindow();
    parts.meters.governor.suppressMotionAdaptation(1500);
    letGo(look, card);
    // (a rosette of more than twelve pieces has none of the prints that flow, and none laid piece by piece: in their place it has the Scrolls, on a ring as far out as they need. An address that was made for one of those and nearer, as "Full" of Orbiflow Mini
    //  writes it there, opens on all of that ring. Until Wed 30 Dec 2026 it opened on the empty middle)
    if (look?.named && isRosette(model) && noPrintOn(model, look.print) && defaultPrintOf(model) === FIGURE_PRINT) look = { ...look, zoom: Math.min(1, look.zoom), viewOffset: [0, 0] };
    takePath(look, model);
    const surfaceWas = page.view.m ? sigText(page.view.m) : null;
    if (look?.colorPerm) model.st.colorPerm = look.colorPerm;
    page.view.m = model;
    // (how a bare address has it: read before a chart stands it its own way, or a link made on the next chart does not say where the picture is. In the half-plane, which brings the picture to a line of its own, it was read after that until Sun 27 Dec 2026)
    const tokOpen = viewToken(model);

    // the picture
    standInChart(look, surfaceWas, saved);
    parts.camera.standAnew();
    copyStands = false;
    // (the band is on its line before a zoom takes the far camera, which goes in from where the picture stands. Until Sat 26 Dec 2026 a link with a zoom past 16 and no place opened beside it, on bare ground)
    // (a view whose zoom has an end has no such camera: the radial ones, and the geodesic strip)
    if (page.view.m.kind === 'H' && look && look.deep && chartZoomMax(page.view.chartKind) === Infinity) { openDeep(look); openBand(look); } else { openBand(look); openZoom(look); }
    parts.meters.resetFidelityZoom(page.view.patZoom);
    if (pane && pane.setZoom) pane.setZoom(page.view.patZoom, { sync: false });
    if (isRosette(page.view.m)) parts.camera.fenceFlat();
    parts.views.syncChartUI();
    disc.stop(); stage.stop(); disc.resetNames();
    aim.top = aim.bot = aim.loose = false; aim.travel = 0; aim.turns = 0;
    if (aims()) { const off = aimLook(); aim.top = Math.abs(off.top) < AIM.TOL; aim.bot = Math.abs(off.bot) < AIM.TOL; }
    clearChoice();
    countFeatures();
    // (which guest he chose last: an address says it; without one it stays as it is, from surface to surface)
    if (look) parts.guests.guestKinds.load(look.gk); else parts.guests.guestKinds.sync();
    // (how 2222 was told before its cuts: its drawing is made by that, and so is told of it before the assignment is, takeFluid)
    if (look?.copy && page.view.m.kind === 'E') tcStandOn(page.view.m.st, look.copy);
    // (one that is cut another way than it opens with has a drawing by this: page-body.js)
    // (typed or chosen, with the scissors on: that figure is made in steps, page-print.js, takeUp)
    parts.body.take(look, !look);
    parts.surfaceViews.load(look ? look.sv : null);
    parts.copies.drawUi.open(look ? look.drawn : null, surfaceWas === null && look?.whose?.lent === false);
    // (Plain goes on to the next surface as a print does: his yes of Wed 23 Dec 2026. It is let go where the Pattern comes to the front: page-layout.js, setMain)
    print.unpainted = look ? !!look.unpainted : print.unpainted;
    restWeave();

    // the print
    takePrint(look);
    takeLayout(look);
    if (!(look && look.named) && isWoven(print.kind)) print.kind = parts.scene.wovenKind();
    // (a link that names a radial view under a print it does not draw opens as Poincaré's disc)
    if (radialRefused(page.view.chartKind)) { page.view.chartKind = 'disc'; page.view.uhpAngle = uhpAngleFor(page.view.m, page.view.chartKind); disc.setChart(activeChart(), page.view.uhpAngle); parts.views.syncChartUI(); }
    parts.printMenu.listed(print.kind);
    takeFluid(look);
    syncPrintKeys(look);
    if (look) page.choice.marksHis = typeof look.marks === 'boolean' ? look.marks : marksDefault();
    else if (page.choice.marksHis === null) page.choice.marksHis = marksDefault();
    else if (page.choice.marksHis && !jetsWere && !marksDefault()) page.choice.marksHis = false;

    // the figure, and the words and cards beside it
    page.figure.L = (look && look.g && layoutFrom(viewOf(), look.g, endTokens(page.view.m).end)) || build(viewOf()); page.figure.now3 = page.figure.L;
    if (!look) parts.url.noteFresh(tokOpen);
    // (an address with no eye means the one that the figure opens to, in its own print: page-draw3.js, standToInk. So the last one's is not home any more)
    if (look) { stage.homeAt?.(firstEye(model)); stage.view = { ...look.eye }; } else stage.another();
    parts.loop.setDraw3First(true);
    writeCards(keepField);
    if (look && look.s) { page.choice.sel = chosenOf(page.view.m, look.s); page.choice.over = look.over; parts.cuts.refreshPreview(); }
    parts.words.say(); parts.cards.syncCards(); openAsTold(look); parts.pane.paneBuild(false, true);

    // what an address opened over it, and what was going goes on
    if (look && look.zip !== null) parts.guests.zipUp(look.zip, true, look.patch); else if (parts.guests.zipNow()) parts.guests.hushed(() => parts.guests.zipNow().close({ focus: false }));
    // (and the card that it has open over Unfold says what lies open: it was written before that did, about-html.js, unfoldedOn)
    // (a link that has the figure part of the way open and says no side means its front, from wherever it is looked at: until Sat 2 Jan 2027 none opened on another. Shut, it goes by the eye)
    if (look) parts.loop.torusPrint.sideIs(look.side || (look.unf > 0 ? 'front' : ''));
    if (look && look.unf !== null && parts.guests.unfoldUp(look.unf, true)) { parts.about?.about?.refresh(); if (look.hand) parts.openHand.put({ ...look.hand, zoom: nearerBy(look), by: deepMotionTold(disc.placed().deep, look.hand.by, true) }); } else if (parts.guests.unfNow()) parts.guests.hushed(() => parts.guests.unfNow().close({ focus: false, now: true }));
    // (page-url.js: where nobody had chosen that print the Surface and the scissors bring their own again from here on)
    if (look?.whose) page.choice.printExplicit = look.whose.chosen;
    // (and the print that waited there while Unfold was open waits again)
    { const it = parts.guests.unfNow() && look?.whose?.aside; page.choice.printAside = it ? { kind: it.kind, plain: it.plain } : null; }
    if (!(keepGo && parts.play.takeUp(keepGo))) { parts.url.address(); page.pane.dirty2 = page.pane.dirty3 = true; request(); }
    parts.meters.viewChanged('orbifold');
    parts.playWarm.schedulePlayWarm(420);
  }

  return { load };
}
