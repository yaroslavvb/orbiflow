// gpu-report.js — What the renderer of the visible pane counted of its last frame: passes, draws, compiles, and the time where it can be told.

export function createGpuReport({
  getFluid, getDisc, isShown2, fluidy, c2El, getFrameDrawCount, getClocksView, isShown3, c3El, getStage, guests, readWavesGl,
}) {
  function activeGpuMetrics() {
    const fluid = getFluid(), disc = getDisc();
    // A hidden pattern may still own a live simulation. Its last GPU counts
    // tell us nothing about a turn in the surface-only tab.
    const pattern = isShown2();
    if (pattern && fluidy() && fluid?.hasDomain?.() && fluid?.isActive?.()) {
      if (fluid.isWaves?.()) {
        const { wGl, wStats } = readWavesGl(fluid);
        const wGm = wGl && typeof wGl.getGpuMetrics === 'function' ? wGl.getGpuMetrics() : null;
        if (wGm) {
          return {
            ...wGm,
            renderW: wGm.renderW || wGl?.w || c2El?.width || 0,
            renderH: wGm.renderH || wGl?.h || c2El?.height || 0,
          };
        }
        return {
          source: 'waves-gl', gpuMs: null,
          fboPasses: Number.isFinite(wStats?.fboPasses) ? wStats.fboPasses : 0,
          drawCalls: (wGl?.frames > 0 || getFrameDrawCount() > 0) ? 1 : 0,
          totalCompiles: Number.isFinite(wStats?.totalCompiles) ? wStats.totalCompiles : 0,
          totalFboAllocs: Number.isFinite(wStats?.totalFboAllocs) ? wStats.totalFboAllocs : 0,
          compiles: Number.isFinite(wStats?.compiles) ? wStats.compiles : 0,
          fboAllocs: Number.isFinite(wStats?.fboAllocs) ? wStats.fboAllocs : 0,
          timerSupported: false,
          renderW: wGl?.w || c2El?.width || 0, renderH: wGl?.h || c2El?.height || 0,
          ...(Number.isFinite(wStats?.shutTaps) ? { shutTaps: wStats.shutTaps } : {}),
        };
      }
      const fGm = fluid.getGpuMetrics?.() || null;
      if (fGm) return fGm;
    }
    if (pattern) {
      const clocksGm = typeof getClocksView === 'function' ? (getClocksView()?.getGpuMetrics?.() || null) : null;
      if (clocksGm) return clocksGm;
      const dGm = disc?.getGpuMetrics?.() || null;
      if (dGm) return dGm;
    }
    if (isShown3()) {
      const surf = guests.canvas();
      const surfEl = surf.canvas || c3El;
      const guest = guests.view(surf.guest);
      // Printed Unfold lives on the ordinary stage, even with the guest controls up.
      const stageGm = !surf.guest || guest?.onTorus?.() ? getStage()?.getGpuMetrics?.() : null;
      if (stageGm) return stageGm;
      if (!pattern) {
        const metrics = guest?.getGpuMetrics?.();
        if (metrics) return metrics;
        return {
          source: surf.guest ? `gl3-${surf.guest}` : 'gl3', gpuMs: null, fboPasses: 0, drawCalls: getFrameDrawCount() > 0 ? 1 : 0,
          totalCompiles: 0, totalFboAllocs: 0, compiles: 0, fboAllocs: 0,
          timerSupported: false,
          renderW: surfEl?.width || 0, renderH: surfEl?.height || 0,
        };
      }
    }
    if (pattern && (c2El?.width > 0 || getFrameDrawCount() > 0)) {
      return {
        source: disc?.renderPath?.() || '2d', gpuMs: null, fboPasses: 0, drawCalls: getFrameDrawCount() > 0 ? 1 : 0,
        totalCompiles: 0, totalFboAllocs: 0, compiles: 0, fboAllocs: 0,
        timerSupported: false,
        renderW: c2El?.width || 0, renderH: c2El?.height || 0,
      };
    }
    return null;
  }

  return { activeGpuMetrics };
}
