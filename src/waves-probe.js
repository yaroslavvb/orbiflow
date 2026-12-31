// waves-probe.js — What the meters know of a print that is worked out at every pixel by a renderer of its own, while the fluid's engine rests in its seat (pixel-print.js): the Waves (fields-gl.js) and the Ripples (waves-gl.js).
// How fine its picture is and what its shutter did, as that renderer says it, and the look at its own canvas. Of the engine there is nothing in the picture: no dye to measure, and no scene to read.

import { later } from './loop.js';

/**
 * The renderer that is in front, where the print has one of its own; its canvas, and that one's name in the document (`path`, 'fields-gl' or 'waves-gl': who drew the picture, for the telemetry); what it counted of its last frame,
 * and what its shutter did. Each null, or no name, where the engine draws.
 */
export function readOwnGL(fluid) {
  const gl = fluid?.getOwnGL?.() ?? null, stats = gl?.stats?.() ?? null, canvas = gl?.canvas ?? null;
  return { gl, canvas, path: canvas?.className ?? '', stats, blur: gl?.blurInfo?.() ?? stats };
}

/**
 * Where a wave is so many times as long as the pane is wide, a part of one may fill it: then the picture is of one tone for a moment, as the floor of a pool is between two lines of its light, and it is not blank. (Films like the
 * Waves', larger and larger, Wed 30 Dec 2026: at three panes to a wave they were called a blank screen, at two never)
 */
const ONE_WAVE = 2;
/** Nothing is there at all: what the look was laid on shows through, which is black. No look of the Waves is, by day or by night (field-look.js). */
const isBare = (pixels) => { for (let i = 0; i < pixels.length; i += 4) if (Math.max(pixels[i], pixels[i + 1], pixels[i + 2]) > 2) return false; return true; };

export function createWavesProbe({ page, meter, tell, c2El, isShown2, isPageHiddenNow, getSkipLog }) {
  const { inTurn, fidelity, looker, shrink, lookSoon } = meter;

  /** Its resolution: by the scale that the renderer draws at, or by the size of its picture on the canvas. (The Waves' field stands on a coarser grid. That is as smooth as its waves are long, and each pixel makes the lines of the picture out of it for itself) */
  function sample(fluid, exposurePx = 0) {
    const { stats, canvas } = readOwnGL(fluid);
    const scale = Number.isFinite(stats?.scale) && stats.scale > 0 ? stats.scale : canvas?.width > 0 && c2El?.width > 0 ? canvas.width / c2El.width : 1;
    const drsScale = Math.max(0.25, Math.min(1, scale));
    const ppt = Number.isFinite(stats?.ppt) && stats.ppt > 0 ? stats.ppt : 1 / drsScale;
    tell.metrics({
      ppt, simPpt: ppt, drsScale, source: page.print.kind,
      canvasW: canvas?.width || c2El?.width || 0, canvasH: canvas?.height || c2El?.height || 0,
    }, exposurePx);
  }

  const runs = meter.createRuns();
  let lastSeen = '', lastSet = null, own = null;
  /** Its canvas is looked at in the frame that drew it, as the other prints' are after it (meter-probes.js says which pictures). */
  function look(f) {
    const { t, fstate, slidingNow } = f, drsScale = fidelity.drsScale() || 1, ppt = fidelity.ppt() || 1;
    if (isPageHiddenNow() || !isShown2() || typeof document === 'undefined' || !c2El || c2El.width < 32 || c2El.height < 32) return;
    const { gl, canvas, path, stats, blur } = readOwnGL(f.fluid), drawn = `${path} ${stats?.frames}`;
    if (!(stats?.frames > 0) || drawn === lastSeen) return;
    lastSeen = drawn;
    const moving = !!(fstate.didMove || fstate.zoomChanged || slidingNow || fstate.fluidRunning);
    if (!runs.due(t, { moving, dear: true })) return;
    if (!canvas || canvas.width < 32 || canvas.height < 32) return;
    // (a field of the Waves that begins, as another equation is chosen, is another picture, and takes a second or two to form, many of its steps to a picture. How it comes is no step of one that was there. One that
    // goes on from what stood there, under a slider, is looked at like any)
    const set = f.fluid.getJetSet?.() ?? null, coming = set?.goesOn === false && (set !== lastSet || !!gl.isForming?.());
    lastSet = set;
    const kind = page.print.kind, here = inTurn(), waveIsWide = (set?.wave || 0) * (f.disc?.paintView?.()?.originScale || 0) > ONE_WAVE * Math.min(f.box?.width || Infinity, f.box?.height || Infinity);
    const view = {
      source: kind, renderPath: path, moving, coming,
      blurActive: !!(fstate.fluidShutNow || f.blurNow || blur?.blurActive || stats.blurActive),
      drsScale, ppt, discMask: f.discMask, isHyperbolicDisc: f.isHyperbolicDisc, isUhPlane: f.isUhPlane, isCircularOrRosette: f.isCircularOrRosette, isDeep: f.isDeep,
      stepPx: f.stepPx, zooming: f.fidZoomingNow, sliding: slidingNow, picture: runs.picture, t, flipY: false,
    };
    const take = (pixels) => here(() => {
      if (isPageHiddenNow() || !isShown2() || page.print.kind !== kind) return;
      const pops = fidelity.pops(), grade = fidelity.grade();
      fidelity.sampleCanvasPixels(pixels, 32, 32, waveIsWide && !isBare(pixels) ? { ...view, skipBlank: true } : view);
      if (fidelity.pops() !== pops || fidelity.grade() !== grade) tell.grade();
      if (fidelity.pops() > pops) getSkipLog()?.onPopsChanged();
    });
    // Look at it in this very frame: the compositor's swap clears its preserveDrawingBuffer:false backbuffer.
    // (with no ground under it: where a piece of the picture is missing the meter finds black, and on the dark page's ground it would not)
    const marks = (g) => { g.clearRect(0, 0, 32, 32); shrink(g, c2El); };
    const paint = (g) => { g.clearRect(0, 0, 32, 32); shrink(g, canvas); shrink(g, c2El); };
    let asked = false;
    try {
      asked = looker.lookAt(canvas, null, take, marks, runs.last) || looker.look(paint, take, runs.last);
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
