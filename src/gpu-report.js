// gpu-report.js — What the renderer of the visible pane counted of its last frame: passes, draws, compiles, and the time where it can be told.

import { readOwnGL } from './waves-probe.js';

const count = (v) => (Number.isFinite(v) ? v : 0);

export function createGpuReport({
  c2El, c3El, guests, getDisc, getFluid, getStage, getClocksView, getFrameDrawCount, isShown2, isShown3, fluidy,
}) {
  /** A painter that counts nothing: its name, whether anything was drawn, and the size of its canvas. */
  const uncounted = (source, el) => ({
    source, gpuMs: null, fboPasses: 0, drawCalls: getFrameDrawCount() > 0 ? 1 : 0,
    totalCompiles: 0, totalFboAllocs: 0, compiles: 0, fboAllocs: 0, timerSupported: false,
    renderW: el?.width || 0, renderH: el?.height || 0,
  });

  /** The Waves' or the Ripples': their renderer's own count, or what it says of its last frame (waves-probe.js). */
  function ofOwn({ path, stats, canvas }, own) {
    const renderW = own?.renderW || canvas?.width || c2El?.width || 0, renderH = own?.renderH || canvas?.height || c2El?.height || 0;
    if (own) return Object.assign(own, { renderW, renderH });      // (made anew at each question; a copy would lose the way to its fences, gpu-monitor.js)
    return {
      source: path, gpuMs: null, fboPasses: count(stats?.fboPasses),
      drawCalls: (stats?.frames > 0 || getFrameDrawCount() > 0) ? 1 : 0,
      totalCompiles: count(stats?.totalCompiles), totalFboAllocs: count(stats?.totalFboAllocs),
      compiles: count(stats?.compiles), fboAllocs: count(stats?.fboAllocs), timerSupported: false,
      renderW, renderH,
      ...(Number.isFinite(stats?.shutTaps) ? { shutTaps: stats.shutTaps } : {}),
    };
  }

  /** A flow's, while one draws the pattern: that of the print's own renderer, or the dye solver's. */
  function ofFlow() {
    const fluid = getFluid();
    if (!fluidy() || !fluid?.hasDomain?.() || !fluid.isActive?.()) return null;
    return fluid.standsIn?.() ? ofOwn(readOwnGL(fluid), fluid.getOwnMetrics?.()) : fluid.getGpuMetrics?.();
  }

  /** The Surface's: its stage's, or its guest's. Beside a pattern (`alone` false) only a stage that counts. */
  function ofSurface(alone) {
    const shown = guests.canvas(), guest = guests.view(shown.guest);
    // Printed Unfold lives on the ordinary stage, even with the guest controls up.
    // So does any other before its first step: the sheet is clear and not drawn.
    const ofStage = !shown.guest || guest?.onTorus?.() || guest?.clear?.() ? getStage()?.getGpuMetrics?.() : null;
    if (ofStage || !alone) return ofStage;
    return guest?.getGpuMetrics?.() || uncounted(shown.guest ? `gl3-${shown.guest}` : 'gl3', shown.canvas || c3El);
  }

  /** @returns {object|null} the count of the painter in sight; null where nothing was drawn */
  return function activeGpuMetrics() {
    // A hidden pattern may still own a live simulation. Its last GPU counts
    // tell us nothing about a turn in the surface-only tab.
    const pattern = isShown2();
    return (pattern && (ofFlow() || getClocksView?.()?.getGpuMetrics?.() || getDisc().getGpuMetrics?.()))
      || (isShown3() && ofSurface(!pattern))
      || (pattern && (c2El?.width > 0 || getFrameDrawCount() > 0) ? uncounted(getDisc().renderPath?.() || '2d', c2El) : null);
  };
}
