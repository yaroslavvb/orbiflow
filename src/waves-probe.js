// waves-probe.js — The Waves' picture: its resolution, as their renderer says it, and the look at their own canvas (they have no scene to read).

import { later } from './loop.js';

export function createWavesProbe({ page, meter, isShown2, c2El, getFluid, isRosette, getSkipLog, isPageHiddenNow }) {
  const { inTurn, fidelity, markMetaDirty, schedulePaintLatency, looker } = meter;

  function readWavesGl(fluid) {
    const wGl = fluid?.apiSlice?.()?.waves?.()?.gl || null;
    if (!wGl) return { wGl: null, wStats: null, wBlur: null };
    const wStats = typeof wGl.stats === 'function' ? wGl.stats() : wGl;
    const wBlur = typeof wGl.blurInfo === 'function' ? wGl.blurInfo() : wStats;
    return { wGl, wStats, wBlur };
  }

  let lastWavesProbeFrame = -1, lastWavesProbeAt = -1e9, wavesProbeCtx = null;
  function captureWavesProbe(fluid, opts) {
    if (isPageHiddenNow() || !isShown2() || typeof document === 'undefined') return;
    if (!c2El || c2El.width < 32 || c2El.height < 32) return;
    const { wGl } = readWavesGl(fluid);
    const framesNow = Number(wGl?.frames) || 0;
    if (!(framesNow > 0) || framesNow === lastWavesProbeFrame) return;
    const nowMs = Number.isFinite(opts.t) ? opts.t : (typeof performance !== 'undefined' ? performance.now() : Date.now());
    const minGap = opts.moving ? 180 : 480;
    if (nowMs - lastWavesProbeAt < minGap) return;
    const wavesEl = c2El.parentElement?.querySelector?.('canvas.waves-gl') || null;
    if (!wavesEl || wavesEl.width < 32 || wavesEl.height < 32) return;
    const kind = page.print.kind || '', here = inTurn();
    const take = (pixels) => here(() => {
      if (isPageHiddenNow() || !isShown2() || (page.print.kind || '') !== kind) return;
      const popsBefore = fidelity.pops(), gradeBefore = fidelity.grade();
      fidelity.sampleCanvasPixels(pixels, 32, 32, { ...opts, flipY: false });
      if (fidelity.pops() !== popsBefore || fidelity.grade() !== gradeBefore) {
        markMetaDirty();
        schedulePaintLatency(true);
      }
      if (fidelity.pops() > popsBefore) getSkipLog()?.onPopsChanged();
    });
    // Look at waves-gl in this very frame: the compositor's swap clears its preserveDrawingBuffer:false backbuffer.
    // (with no ground under it: where a piece of the picture is missing the meter finds black, and on the dark page's ground it would not)
    const marks = (g) => { if (c2El.width >= 32 && c2El.height >= 32) g.drawImage(c2El, 0, 0, 32, 32); };
    const paint = (g) => { g.clearRect(0, 0, 32, 32); g.drawImage(wavesEl, 0, 0, 32, 32); marks(g); };
    let asked = false;
    try {
      asked = looker.lookAt(wavesEl, null, take, (g) => { g.clearRect(0, 0, 32, 32); marks(g); }) || looker.look(paint, take);
      if (!asked) {
        if (!wavesProbeCtx) {
          const c = document.createElement('canvas');
          c.width = 32; c.height = 32;
          wavesProbeCtx = c.getContext('2d', { willReadFrequently: true });
          if (wavesProbeCtx) { wavesProbeCtx.imageSmoothingEnabled = true; wavesProbeCtx.imageSmoothingQuality = 'high'; }
        }
        if (!wavesProbeCtx) return here(() => {});
        paint(wavesProbeCtx);
      }
    } catch { return here(() => {}); }
    lastWavesProbeFrame = framesNow;
    lastWavesProbeAt = nowMs;
    if (!asked) later('fidelity.wavesProbe', () => { try { take(wavesProbeCtx.getImageData(0, 0, 32, 32).data); } catch { /* ignore */ } }, 1.5);
  }

  function sampleWavesFidelity(exposurePx = 0) {
    const fluid = getFluid(), print = page.print;
    const wGl = fluid?.apiSlice?.()?.waves?.()?.gl || null;
    const wScale = Number.isFinite(wGl?.scale) && wGl.scale > 0
      ? Math.max(0.25, Math.min(1, wGl.scale))
      : ((wGl?.w > 0 && c2El?.width > 0) ? Math.max(0.25, Math.min(1, wGl.w / c2El.width)) : 1);
    const wPpt = Number.isFinite(wGl?.ppt) && wGl.ppt > 0 ? wGl.ppt : (1 / wScale);
    const gradeBefore = fidelity.grade();
    fidelity.sampleMetrics({
      ppt: wPpt, simPpt: wPpt, drsScale: wScale, source: print ? print.kind : 'waves',
      canvasW: wGl?.w || c2El?.width || 0, canvasH: wGl?.h || c2El?.height || 0,
    }, exposurePx);
    if (fidelity.grade() !== gradeBefore) { markMetaDirty(); schedulePaintLatency(true); }
    return { ppt: wPpt, simPpt: wPpt, drsScale: wScale };
  }

  /** The Waves have no scene to read: their own canvas is looked at (captureWavesProbe). */
  function probeWaves(f) {
    const { t, m, print, fluid, fstate, blurNow, stepPx, discMask, isHyperbolicDisc, isUhPlane, isRound, slidingNow, fidZoomingNow, isWavesNow, sceneTex } = f;
    if (sceneTex || !isWavesNow) return;
    const { wStats: wStatsProbe, wBlur: wBlurProbe } = readWavesGl(fluid);
    captureWavesProbe(fluid, {
      source: print ? print.kind : 'waves', renderPath: 'waves-gl',
      moving: !!(fstate.didMove || fstate.zoomChanged || slidingNow || fstate.fluidRunning),
      blurActive: !!(fstate.fluidShutNow || blurNow || wBlurProbe?.blurActive || wStatsProbe?.blurActive), drsScale: fidelity.drsScale() || 1,
      ppt: fidelity.ppt() || 1, discMask, isHyperbolicDisc, isUhPlane,
      isCircularOrRosette: isRound || isRosette(m),
      stepPx,
      zooming: fidZoomingNow, sliding: slidingNow, t,
    });
  }

  return { readWavesGl, sampleWavesFidelity, probeWaves };
}
