// page-governor.js — The page's quality governor (governor.js): its tier, told to the meters and to the episodes, and the graphics card it goes by,
// which may be known only once something has drawn.

import { createGovernor, readGlRenderer } from './governor.js';
import { getKnobs } from './knobs.js';

/** `getSkipLog`: the episodes' logger (null until there is one). `onTierInvalidate`: what was drawn at the old tier is to be drawn again. */
export function createPageGovernor({
  page, meter, c3El, getFluid, getChainGl, getPaneBridge, getStage, getFluidInitStats, onTierInvalidate, getSkipLog,
}) {
  const { fidelity, syncMon, markMetaDirty, paintLatency, setQualityNow, getQualityNow } = meter;

  /** A WebGL context of the page: the one at hand, or the first that one of its painters has. */
  function currentGl(glHint = null) {
    if (glHint) return glHint;
    const fluid = getFluid(), chainGl = getChainGl(), paneBridge = getPaneBridge(), stage = getStage();
    const fCtx = fluid?.getGlContext?.();
    return fCtx?.gl || fluid?.gl?.gl || chainGl || paneBridge?.getGl() || (stage?.ok && c3El?.getContext ? c3El.getContext('webgl2') : null);
  }

  const initStats = getFluidInitStats();
  let tierNow = -1;
  const governor = createGovernor({
    getGl: () => currentGl(),
    isPhone: initStats?.isPhone ? true : undefined,
    isTouch: initStats?.isMobile ? true : undefined,
    baseIters: initStats && Number.isFinite(initStats.pressureIters) ? initStats.pressureIters : undefined,
    onTierChange: (snap) => {
      const prevTier = tierNow;
      setQualityNow(snap || getQualityNow());
      if (snap && Number.isFinite(snap.tier)) tierNow = snap.tier;
      if (prevTier >= 0 && snap && snap.tier !== prevTier) {
        fidelity.noteTransition('tier-change', { fromTier: prevTier, toTier: snap.tier, reason: snap.reason, mode: snap.mode, abrupt: false });
        getSkipLog()?.recordTierChange({
          kind: 'tier', fromTier: prevTier, toTier: snap.tier, reason: snap.reason,
          mode: snap.mode, gpuClass: snap.gpuClass, recentGpuSkipPct: snap.recentGpuSkipPct,
        });
      }
      markMetaDirty();
      paintLatency(true);
      page.pane.knobsSnap = getKnobs();
      if (page.view.m && onTierInvalidate) onTierInvalidate();
    },
    // The picture is a step softer, or has one of its steps back (plan-late.js, SOFTER). What runs draws its next picture so, and
    // nothing that stands is drawn again for it: what lies over a flow has the screen's own pixels.
    onSofterChange: (now, was, why) => {
      const snap = governor.snapshot(), sizes = { fromDrs: was.size, toDrs: now.size };
      setQualityNow(snap);
      fidelity.noteTransition('render-res', { fromScale: was.size, toScale: now.size, reason: why, abrupt: false });
      getSkipLog()?.recordTierChange({ kind: 'size', fromTier: snap.tier, toTier: snap.tier, ...sizes, reason: why, mode: snap.mode });
      markMetaDirty();
    },
  });
  page.pane.knobsSnap = getKnobs();
  setQualityNow(governor.snapshot());
  tierNow = Number.isFinite(getQualityNow()?.tier) ? getQualityNow().tier : 0;

  // (its levels go by the runs of late frames, the count its limits were set by; the line's skips are the pictures left out: vsync.js.
  // It asks at each look, every half second, and so is told what the card took for a picture in that time. `canTell`: this browser
  // has a timer for its card, though not every painter asks it. Not asked of an Apple card, which is given nothing by it: plan-late.js)
  let canTell = false;
  const skipRuns = { stats: () => Object.assign(syncMon.runStats(), { cardMs: meter.takeCardMs(), canTell }) };

  function holdTier(next) {
    const snap = governor.setTier(next);
    try { setQualityNow(governor.snapshot()); } catch { /* as it was */ }
    markMetaDirty();
    paintLatency(true);
    return snap;
  }

  let lastGlRendererSeen = '';
  /** The card's name, as soon as a context gives it: the governor and the episodes go by it from then on. */
  function syncLateGlDevice(glHint = null) {
    if (lastGlRendererSeen) return;
    const gl = currentGl(glHint);
    if (!gl) return;
    const renderer = readGlRenderer(gl);
    if (!renderer) return;
    lastGlRendererSeen = renderer;
    canTell = !/apple/i.test(renderer) && !!gl.getExtension('EXT_disjoint_timer_query_webgl2');
    governor.reclassify(gl); governor.reclassify(renderer);
    try { setQualityNow(governor.snapshot()); } catch { /* ignore */ }
    page.pane.knobsSnap = getKnobs();
    const skipLog = getSkipLog();
    if (skipLog) skipLog.refreshDevice();
  }

  return {
    governor, holdTier, syncLateGlDevice, getLastGlRendererSeen: () => lastGlRendererSeen,
    sampleGovernor: (t, print) => governor.sample(t, skipRuns, print),
  };
}
