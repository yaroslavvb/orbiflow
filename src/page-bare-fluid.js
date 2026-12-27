// page-bare-fluid.js — the Pattern while a fluid has it to itself: no marks, nothing chosen and nothing cut over it.
// The pane then draws the surface's rim alone, and only when what the rim is drawn by has changed.

import { perf } from './perf.js';
import { cutsOf } from './model.js';
import { funnelled } from './tree.js';
import { cornerFrom } from './chart-common.js';
import { deepKey } from './print-canvas.js';
import { makeEmptyScene, EMPTY_COMMAS } from './page-scene.js';
import { density } from './browser.js';
import { roundRim } from './chart-kinds.js';

const EMPTY_SEL = { cones: new Set(), cuts: new Set() };

export function createPageBareFluid({
  page, marksOn, fluidy, fluid, disc, getPatZoom, isDark, ensureGeoFresh, getTimes, getSphereChart, finishChainGl, spanDiscDraw,
  chartOnDisc, turnOnDisc, tellDisc,
}) {
  let bareFluidRimKey = '';

  function fluidHasStructuralOverlay() {
    const m = page.view.m;
    if (!m || m.kind === 'B') return true;
    if (m.kind === 'H') {
      return !!m.st.elementary || funnelled(m.st) || cutsOf(m).some((c) => c.arc !== undefined);
    }
    // On flat surfaces the band tint, mirror lines and glides all belong to the
    // marks layer. With it hidden there is no camera-dependent overlay to rebuild.
    if (m.kind === 'E') return marksOn() && !!(m.euclid && m.st && (m.st.frieze || m.st.rosette));
    return false;
  }

  function modelHasDrawableMarks(m, feats) {
    if (!m || m.kind !== 'H') return true;
    if (m.st && (m.st.mirrorDouble || (m.st.corners && m.st.corners.length > 0))) return true;
    if (cutsOf(m).some((c) => c.o !== undefined || c.mir !== undefined || c.cross !== undefined || c.arc !== undefined || c.crown !== undefined || c.halfFunnel !== undefined)) return true;
    return feats.some((f) => f && f.kind !== 'port');
  }

  function isFluidBare() {
    const m = page.view.m;
    return !!(
      fluidy() &&
      fluid &&
      fluid.hasDomain() &&
      fluid.isActive() &&
      m &&
      m.kind !== 'B' &&
      (!marksOn() || !modelHasDrawableMarks(m, page.view.feats)) &&
      !page.layout.decomposing &&
      page.choice.sel.length === 0 &&
      page.choice.active === null &&
      !page.choice.pv &&
      !page.hand.probe &&
      !disc.fading() &&
      !fluidHasStructuralOverlay()
    );
  }

  function bareFluidRimKeyFor() {
    const m = page.view.m;
    const box = disc.rect();
    const dpr = density();
    const chartNow = chartOnDisc();
    const patZoom = getPatZoom();
    const noRim = !m || m.kind === 'B'
      || (m.kind !== 'H' && !roundRim(m.kind, chartNow));
    const cx = typeof disc.cx === 'function' ? disc.cx() : box.width * 0.5;
    const cy = typeof disc.cy === 'function' ? disc.cy() : box.height * 0.5;
    const deepNow = typeof disc.deep === 'function' ? disc.deep() : null;
    let zoomKey = deepKey(deepNow) || patZoom.toFixed(4);
    let posKey = '';
    if (noRim) {
      zoomKey = 'norim';
    } else if (m.kind === 'E') {
      posKey = `|${cx.toFixed(1)}|${cy.toFixed(1)}`;
    } else if (!deepNow && roundRim(m.kind, chartNow)) {
      const rpx = typeof disc.Rpx === 'function' ? disc.Rpx() : 0;
      const cornerR = cornerFrom(cx, cy, box.width, box.height) + 2;
      if (rpx > cornerR) zoomKey = 'offscreen';
      else posKey = `|${cx.toFixed(1)}|${cy.toFixed(1)}`;
    }
    return `${m.kind}|${chartNow}|${page.view.uhpAngle}|${zoomKey}${posKey}|${isDark() ? 1 : 0}|${marksOn() ? 1 : 0}|${Math.round(box.width)}|${Math.round(box.height)}|${dpr}`;
  }

  function isBareFluidRimCurrent() { return bareFluidRimKey === bareFluidRimKeyFor(); }
  function invalidateBareFluidRimKey() { bareFluidRimKey = ''; }

  function draw2BareFluid() {
    ensureGeoFresh();
    const m = page.view.m;
    const times = getTimes();
    const chartKind = page.view.chartKind;
    const sphereChart = getSphereChart();
    const uhpAngle = page.view.uhpAngle;
    const riemannView = page.view.riemannView;
    const patZoom = getPatZoom();
    const feats = page.view.feats;
    const subE = tellDisc(m, uhpAngle, riemannView);
    const rimKey = bareFluidRimKeyFor();
    times.collars = 0;
    times.scene = 0;
    times.weave = 0;
    page.pane.scStale = true;
    if (bareFluidRimKey === rimKey) {
      times.paint = 0;
      return;
    }
    const t2 = performance.now();
    const emptySc = makeEmptyScene(m.kind);
    perf.startSpan(spanDiscDraw);
    try {
      if (m.kind === 'S') {
        disc.draw({
          kind: 'S', sphereChart, peircePan: m.st.peircePan, scene: emptySc, sphereView: m.st.view, sphereCommas: null, sphereWeave: null,
          woven: false, collar: [], colors: feats.map((x) => x.color),
          orders: feats.map(() => 0), sel: EMPTY_SEL,
          names: feats.map(() => null), dark: isDark(), fluid: true, marks: marksOn(), zoom: patZoom,
        });
      } else {
        disc.draw({
          kind: m.kind, chart: chartOnDisc(), uhpAngle: turnOnDisc(uhpAngle),
          euclidSubtype: subE, riemannView, cellScale: disc.cellScale,
          scene: emptySc, weave: null, woven: false,
          collar: [], levelGap: 0, commas: EMPTY_COMMAS,
          colors: [], orders: [], markUnit: null, sel: EMPTY_SEL,
          mark: null, preview: null, names: [], rest: true, dark: isDark(), over: false,
          cutInk: page.pane.cutInkCached, motion: null, lod: 0, drsTier: 0, fluid: true,
          fluidOverlaySkip: false, marks: marksOn(), zoom: patZoom,
        });
      }
    } finally {
      perf.endSpan(spanDiscDraw, finishChainGl);
    }
    // (a rim that went through the shutter of a zoom, as the fluid in it did, is laid once more when that is over: pane-shutter.js)
    bareFluidRimKey = disc.laidOver?.().exposed ? '' : rimKey;
    times.paint = performance.now() - t2;
  }

  return { fluidHasStructuralOverlay, isFluidBare, isBareFluidRimCurrent, invalidateBareFluidRimKey, draw2BareFluid };
}
