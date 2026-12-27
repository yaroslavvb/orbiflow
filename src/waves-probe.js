// waves-probe.js — The Waves' picture: its resolution, as their renderer says it, and the look at their own canvas (they have no scene to read).

import { later } from './loop.js';

const wavesGlOf = (fluid) => fluid?.apiSlice?.()?.waves?.()?.gl || null;

/** The Waves' renderer, what it counted of its last frame, and what its shutter did (each null where there is none). */
export function readWavesGl(fluid) {
  const wGl = wavesGlOf(fluid);
  const wStats = typeof wGl?.stats === 'function' ? wGl.stats() : wGl;
  return { wGl, wStats, wBlur: typeof wGl?.blurInfo === 'function' ? wGl.blurInfo() : wStats };
}

export function createWavesProbe({ page, meter, tell, c2El, isShown2, isPageHiddenNow, getSkipLog }) {
  const { inTurn, fidelity, looker, shrink, lookSoon } = meter;

  /** Their resolution: by the scale that their renderer draws at, or by the size of its picture on the canvas. */
  function sample(fluid, exposurePx = 0) {
    const wGl = wavesGlOf(fluid);
    const scale = Number.isFinite(wGl?.scale) && wGl.scale > 0 ? wGl.scale : wGl?.w > 0 && c2El?.width > 0 ? wGl.w / c2El.width : 1;
    const drsScale = Math.max(0.25, Math.min(1, scale));
    const ppt = Number.isFinite(wGl?.ppt) && wGl.ppt > 0 ? wGl.ppt : 1 / drsScale;
    tell.metrics({
      ppt, simPpt: ppt, drsScale, source: page.print.kind,
      canvasW: wGl?.w || c2El?.width || 0, canvasH: wGl?.h || c2El?.height || 0,
    }, exposurePx);
  }

  const runs = meter.createRuns();
  let lastFrame = -1, own = null;
  /** Their canvas is looked at in the frame that drew it, as the other prints' are after it (meter-probes.js says which pictures). */
  function look(f) {
    const { t, fstate, slidingNow } = f, drsScale = fidelity.drsScale() || 1, ppt = fidelity.ppt() || 1;
    if (isPageHiddenNow() || !isShown2() || typeof document === 'undefined' || !c2El || c2El.width < 32 || c2El.height < 32) return;
    const { wGl, wStats, wBlur } = readWavesGl(f.fluid);
    if (!(wGl?.frames > 0) || wGl.frames === lastFrame) return;
    lastFrame = wGl.frames;
    const moving = !!(fstate.didMove || fstate.zoomChanged || slidingNow || fstate.fluidRunning);
    if (!runs.due(t, { moving, dear: true })) return;
    const wavesEl = c2El.parentElement?.querySelector?.('canvas.waves-gl') || null;
    if (!wavesEl || wavesEl.width < 32 || wavesEl.height < 32) return;
    const kind = page.print.kind, here = inTurn();
    const view = {
      source: kind, renderPath: 'waves-gl', moving,
      blurActive: !!(fstate.fluidShutNow || f.blurNow || wBlur?.blurActive || wStats?.blurActive),
      drsScale, ppt, discMask: f.discMask, isHyperbolicDisc: f.isHyperbolicDisc, isUhPlane: f.isUhPlane, isCircularOrRosette: f.isCircularOrRosette, isDeep: f.isDeep,
      stepPx: f.stepPx, zooming: f.fidZoomingNow, sliding: slidingNow, picture: runs.picture, t, flipY: false,
    };
    const take = (pixels) => here(() => {
      if (isPageHiddenNow() || !isShown2() || page.print.kind !== kind) return;
      const pops = fidelity.pops(), grade = fidelity.grade();
      fidelity.sampleCanvasPixels(pixels, 32, 32, view);
      if (fidelity.pops() !== pops || fidelity.grade() !== grade) tell.grade();
      if (fidelity.pops() > pops) getSkipLog()?.onPopsChanged();
    });
    // Look at waves-gl in this very frame: the compositor's swap clears its preserveDrawingBuffer:false backbuffer.
    // (with no ground under it: where a piece of the picture is missing the meter finds black, and on the dark page's ground it would not)
    const marks = (g) => { g.clearRect(0, 0, 32, 32); shrink(g, c2El); };
    const paint = (g) => { g.clearRect(0, 0, 32, 32); shrink(g, wavesEl); shrink(g, c2El); };
    let asked = false;
    try {
      asked = looker.lookAt(wavesEl, null, take, marks, runs.last) || looker.look(paint, take, runs.last);
      if (!asked) {
        own ||= smallCanvas();
        if (!own) return here(() => {});
        paint(own);
      }
    } catch { return here(() => {}); }
    lookSoon();
    if (!asked) later('fidelity.wavesProbe', () => { try { take(own.getImageData(0, 0, 32, 32).data); } catch { /* ignore */ } }, 1.5);
  }

  /** The canvas that the look is painted on where nobody can wait for the card. */
  function smallCanvas() {
    const c = document.createElement('canvas');
    c.width = 32; c.height = 32;
    const g = c.getContext('2d', { willReadFrequently: true });
    if (g) { g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; }
    return g;
  }

  return { sample, look };
}
