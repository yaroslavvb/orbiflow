// page-load.js — a surface is opened: from an address (`look`), or in the place of another.

import { request } from './loop.js';
import { refreshView, encode, decode, viewToken, endTokens, featuresOf, sigOf, sigText } from './model.js';
import { takesTc } from './motifs.js';
import { FN_PRINT, SURFACE_PRINT, FIGURE_PRINT, isWoven, entryOf, defaultPrintOf, noPrintOn, poorOnFrieze, canUseFnPrint } from './print-kinds.js';
import { build, layoutFrom } from './figure.js';
import { isRadialChart } from './chart.js';
import { DEEP_ENTER_LOG_Z, safeLinearZoom, enterDeepFromChart } from './hyp-deep-zoom.js';
import { standOnBand } from './band-line.js';
import { euclidSubtype, isFrieze, isRosette, defaultRiemannView } from './euclid-chart.js';
import { JETS_VISCOSITY } from './viscosity.js';
import { mul, inv, tidy, ORIGIN } from './hyp.js';
import { areaOfState } from './tree.js';
import { modelOfEuclid, ROSETTE_VIEW, ROSETTE_WHOLE, rosetteWhole } from './euclidean.js';
import { patchOf } from './zipword.js';
import { stepCountOf } from './zipview.js';
import { tcSigOf } from './fluid-domain.js';
import { tcGet, tcSet, tcClear, tcParse } from './tc-store.js';
import { AIM } from './page-views.js';
import { setRadialParam, startRadialParams } from './radial-chart.js';
import { radialViewDraws } from './plan-views.js';
import { printedShape } from './printed-shapes.js';

export function createPageLoad({
  page, ask, funnelAim, $, fluid, clocksCamAnew, sizeFigures, noteFresh, address, stage, disc, paneBridge, pane, paneBuild,
  pageLoop, pageFidelity, fidelity, endStreak, governor, markViewSwitch, surfaceViews, printMenuUI, syncChartUI, getAbout,
  getSigFieldCtrl, forgetSaid, say, syncTorus, refreshPreview, setMain, setDecompose, guestKinds, zipUp, zipNow, hushed, unfoldUp,
  unfNow, setInfo, setActiveEuclidChart, openAxis, syncLockY, syncRingCopies, applyDeepShift, fenceFlat, playCtrl, syncGo,
  schedulePlayWarm, sceneCtrl, wv, wovenKind, buildCards, syncCards, closePrintMenu, listed, setViscosity, getViscosity,
  syncPrintUI, tcDialog, clocksSync,
}) {
  const print = page.print;
  const { marksDefault, activeChart, patZoomMax, patZoomMin, onBand, viewOf } = ask;
  const { uhpAngleFor, aim, aims, aimLook } = funnelAim;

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
    if (!look) noteFresh(tokOpen);
    if (look) stage.view = { ...look.eye };
    pageLoop.setDraw3First(true);
    const sig = sigText(page.view.m);
    const field = $('custom-in');
    if (!keepField) field.value = sig.replace(/\*/g, '∗');
    field.dataset.on = '1';
    if (getSigFieldCtrl()) getSigFieldCtrl().syncCost(sigOf(page.view.m));
    { const pop = $('custom-pop'); pop.hidden = true; pop.textContent = ''; }
    buildCards(); $('status').innerHTML = '';
    if (getAbout()) getAbout().refresh();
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

  return { load };
}
