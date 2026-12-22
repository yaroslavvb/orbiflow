// page-bare-fluid.js — the Pattern while a fluid has it to itself: no marks, nothing chosen and nothing cut over it.
// The pane then draws the surface's rim alone, and only when what the rim is drawn by has changed.

import { isRadialChart } from './radial-chart.js';
import { perf } from './perf.js';
import { cutsOf } from './model.js';
import { isSphereDiscChart } from './sphere-chart.js';
import { makeEmptyScene, EMPTY_COMMAS } from './page-scene.js';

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
      if (m.st.elementary || (m.st.F || 0) > 0 || (m.st.halfFunnels || 0) > 0) return true;
      if (cutsOf(m).some((c) => c.arc !== undefined)) return true;
      return false;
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
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const chartNow = chartOnDisc();
    const patZoom = getPatZoom();
    const noRim = !m || m.kind === 'B'
      || (m.kind === 'E' && chartNow !== 'proj' && chartNow !== 'riemann')
      || (m.kind === 'S' && !isSphereDiscChart(chartNow));
    const cx = typeof disc.cx === 'function' ? disc.cx() : box.width * 0.5;
    const cy = typeof disc.cy === 'function' ? disc.cy() : box.height * 0.5;
    const deepNow = typeof disc.deep === 'function' ? disc.deep() : null;
    let zoomKey = deepNow ? `d${deepNow.mode}_${deepNow.logZ.toFixed(4)}_${deepNow.h0Px.toFixed(1)}_${deepNow.nx.toFixed(4)}_${deepNow.ny.toFixed(4)}` : patZoom.toFixed(4);
    let posKey = '';
    if (noRim) {
      zoomKey = 'norim';
    } else if (!deepNow && ((m.kind === 'H' && (chartNow === 'disc' || chartNow === 'klein' || isRadialChart(chartNow))) || (m.kind === 'S' && isSphereDiscChart(chartNow)))) {
      const rpx = typeof disc.Rpx === 'function' ? disc.Rpx() : 0;
      const cornerR = Math.hypot(Math.max(cx, box.width - cx), Math.max(cy, box.height - cy)) + 2;
      if (rpx > cornerR) zoomKey = 'offscreen';
      else posKey = `|${cx.toFixed(1)}|${cy.toFixed(1)}`;
    } else if (m.kind === 'E' && (chartNow === 'proj' || chartNow === 'riemann')) {
      posKey = `|${cx.toFixed(1)}|${cy.toFixed(1)}`;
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
    bareFluidRimKey = rimKey;
    times.paint = performance.now() - t2;
  }

  return { fluidHasStructuralOverlay, isFluidBare, isBareFluidRimCurrent, invalidateBareFluidRimKey, draw2BareFluid };
}
