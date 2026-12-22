// surface-quality.js — The Surface's picture: its resolution, the facets of its handles and the bands of its cuts once it rests, and the look at
// its canvas.

import { createTorusMeter } from './fidelity-torus.js';

export function createSurfaceQuality({
  deps, page, meter, isShown3, getStage, c3El, isDark, getSkipLog, isPageHiddenNow, guests,
}) {
  const { fidelity, clearSurfaceProbe, maybeScheduleSurfaceProbe } = meter;

  // A sharp raster can still contain a visibly faceted handle. Test the
  // last settled mesh off the drawing path, including a still first view.
  // The renderer declines stale, moving, cut or veiled meshes.
  let handleTimer = null, handleSample = null;
  function checkHandles() {
    handleTimer = null;
    if (!isShown3() || isPageHiddenNow() || guests.active()) return;
    const stage = getStage();
    // Highlight joins are measurable in cut views where the outer handle
    // silhouette is deliberately unavailable.
    const bands = stage?.cutBandInfo?.();
    if (bands) {
      getSkipLog()?.noteVisiblePanes();
      fidelity.observeCutBands({ ...bands, selection: deps.getCutSelection?.(stage.deco?.selected) ?? null });
    }
    const sample = stage?.handleStats?.();
    if (!sample) return;
    handleSample = { stage, model: page.view.m, sample };
    if (sample.handleErrorPx >= 2) {
      fidelity.recordAnomaly('surface-faceting', { source: 'surface', ...sample, cooldownMs: 2000 });
    }
  }

  function restHandles() {
    if (handleTimer !== null) { clearTimeout(handleTimer); handleTimer = null; }
  }

  function getSurfaceStats() {
    if (!isShown3() || guests.active()) return null;
    const stage = getStage(), stats = stage?.meshStats?.();
    return handleSample && handleSample.stage === stage && handleSample.model === page.view.m
      ? { ...stats, ...handleSample.sample } : stats || null;
  }

  const torusMeter = createTorusMeter();
  function sampleSurfaceFidelity(stage, m, print, fluid) {
    const canvasW = c3El?.width || 0, canvasH = c3El?.height || 0;
    const printedFluid = (print?.kind === 'jets' || print?.kind === 'fluid') && print.torusMode === 'paint' && m?.kind === 'E' && m.st?.key === 'o';
    const tile = printedFluid && !guests.active() && stage?.torusSampling?.();
    const detail = tile && torusMeter(tile, canvasW, canvasH);
    const fm = detail && fluid?.hasDomain?.() && fluid.isActive?.() && fluid.getFidelityMetrics?.();
    // The hidden Pattern canvas supplies the solver's grid sizes. The
    // visible Surface supplies the display size and texel magnification.
    fidelity.sampleMetrics({
      source: 'surface', canvasW, canvasH, drsScale: 1,
      ...(detail || { ppt: 1, simPpt: 1 }),
      ...(fm?.source === 'fluid-e' && { simRes: fm.simRes, dyeRes: fm.dyeRes, displayFilter: fm.displayFilter, bloomLevels: fm.bloomLevels }),
    });
  }

  /** The Surface's own look, after its own draw: a decomposed view can show both panes. */
  function probeSurface(f) {
    const { t, m, stage, shown2Now, shown3Now, drewSurface3ThisFrame } = f;
    if (!shown3Now || !drewSurface3ThisFrame) return;
    handleSample = null;
    if (guests.active() || isPageHiddenNow()) {
      if (!shown2Now) clearSurfaceProbe();
    } else if (c3El && c3El.width >= 32 && c3El.height >= 32) {
      const st3Now = stage?.loopState?.(t);
      if (!st3Now?.animating && (stage?.handleStats || stage?.cutBandInfo) && handleTimer === null) {
        handleTimer = setTimeout(checkHandles, 100);
      }
      fidelity.observeSurfaceAlias(stage, t, isDark(), () =>
        stage === getStage() && m === page.view.m && isShown3() && !guests.active() && !isPageHiddenNow());
      if (!shown2Now) maybeScheduleSurfaceProbe({ moving: !!st3Now?.animating, drawn: true, t });
    }
  }

  return { restHandles, getSurfaceStats, sampleSurfaceFidelity, probeSurface };
}
