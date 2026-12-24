// meter-probes.js: the small looks the page's meter takes at its two panes, 32 px a side: when one is due, which
// canvas it is taken of, and what the fidelity tracker is told with it.

import { isFrameHandoverPending } from './ahead.js';
import { usesScrollLayout } from './print-kinds.js';
import { loop, later } from './loop.js';
import { createLooker } from './canvas-probe.js';
import { shaderCompile } from './shader-compile.js';
import { cardIsBusy } from './first-draw.js';
import { createDiscRimTracker, paintRim, rimRegion } from './disc-rim-gap.js';
import { discMaskFor } from './fidelity.js';

const IDLE_PROBE_MS = 1500;
// What may have changed with a draw. Where its look still waits when the next is asked for, that one is told of both.
const CHANGES = ['renderPathChanged', 'motionOnset', 'restSnap', 'blurChanged', 'drsChanged', 'lodChanged', 'zoomSettled', 'lateFrame'];

/** Is the page inside a frame, or is one still to be handed over? What reads pixels back waits until it is not. */
export const inFrame = (deps) => loop.isInTick() || deps.isInTick() || isFrameHandoverPending();

const waiting = new Set();
/**
 * Are programs being made, or is the card at the first draw with one? Then what it is asked now it answers when it is through, and the
 * page stands until then: a second, where it knows none of them. `again` is run once they are made.
 */
export function afterPrograms(again) {
  const making = shaderCompile.isActive();
  if (!making && !cardIsBusy()) return false;
  if (!waiting.size) {
    const go = () => { const all = [...waiting]; waiting.clear(); for (const run of all) run(); };
    if (making) shaderCompile.whenIdle().then(go); else setTimeout(go, 40);
  }
  waiting.add(again);
  return true;
}

function makeProbeCanvas(size, willReadFrequently = true) {
  const c = document.createElement('canvas');
  c.width = size; c.height = size;
  const ctx = c.getContext('2d', willReadFrequently ? { willReadFrequently: true } : undefined);
  if (ctx) { ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high'; }
  return { canvas: c, ctx };
}

const canBeProbed = (el) => !!el && el.width >= 32 && el.height >= 32;
const within = (host, selector) => (host?.querySelector ? host.querySelector(selector) : null);

/** The colour an element stands on: the first one that is not clear, of its own or behind it. */
function groundOf(el) {
  for (; el; el = el.parentElement) {
    const b = getComputedStyle(el).backgroundColor;
    if (b && b !== 'transparent' && !/rgba\([^)]*,\s*0\)$/.test(b)) return b;
  }
  return '';
}

/**
 * The looks of one page. `sample(pixels, w, h, opts)` hands one on; `readBack()` asks for the fluid's own measurements,
 * which stand in for a look where the fluid is what the pane shows.
 */
export function createCanvasProbes(deps, { fidelity, sample, readBack, printKind, isMobile, isIdleMobile }) {
  let lastNonFluidProbeAt = 0, lastSurfaceProbeAt = 0, wantNonFluidProbe = false;
  // (the picture is looked at without holding the page: canvas-probe.js. Such a look is there some frames after its picture, the
  // disc's own probe one frame after, and the meter compares each with the one before: a change of painter shows between two
  // pictures. So looks are handed on in the order of their pictures. One that is there too soon waits for those before it, for
  // none longer than LOOK_WAITS_MS; a change of view empties the line)
  const looker = deps.looker || createLooker({ onFailure: () => triggerImmediateProbe() }), LOOK_WAITS_MS = 250, line = [];
  /** A place in the line for the picture of now: here(f), once its pixels are there, and f() when its turn has come. */
  function inTurn() {
    const own = { at: performance.now(), give: null }, generation = fidelity.canvasGeneration();
    line.push(own);
    return (f) => {
      if (!line.includes(own)) return;
      own.give = () => { if (generation === fidelity.canvasGeneration()) f(); };
      while (line.length && (line[0].give || performance.now() - line[0].at > LOOK_WAITS_MS)) line.shift().give?.();
    };
  }
  const discRim = createDiscRimTracker();
  let lastRimRef = -Infinity, lastRimRead = -Infinity;
  let probe2dCtx = null, probe2dMidCanvas = null, probe2dMidCtx = null, probe3dCtx = null;
  // What the look that is still to be taken, after the frame, will be told: the pattern's and the surface's.
  let pending2dProbeCtx = null, pendingSurfaceProbeCtx = null;
  const timers = { p2d: 0, p3d: 0, gl: 0, post: 0 };

  function clearProbeTimer(key) {
    if (timers[key]) { clearTimeout(timers[key]); timers[key] = 0; }
  }
  function armProbeTimer(key, delayMs, fn) {
    if (typeof setTimeout !== 'function') return;
    clearProbeTimer(key);
    timers[key] = setTimeout(() => { timers[key] = 0; fn(); }, delayMs);
    timers[key]?.unref?.();
  }
  const probeAfterFrame = () => later('fidelity.canvasProbe', runNonFluidProbe, 1.5);

  function dropHidden2dProbes() {
    if (deps.isShown2()) return false;
    pending2dProbeCtx = null;
    clearProbeTimer('p2d');
    clearProbeTimer('gl');
    return true;
  }
  function clearSurfaceProbe() {
    line.length = 0;
    pendingSurfaceProbeCtx = null;
    clearProbeTimer('p3d');
  }
  /** Another view: the looks that wait are of the one before it. */
  function viewChanged() {
    line.length = 0;
    pending2dProbeCtx = null;
    clearProbeTimer('p2d');
    wantNonFluidProbe = true;
    armProbeTimer('post', 465, () => {
      wantNonFluidProbe = true;
      if (!loop.isActive() && !deps.fluidy() && deps.isShown2() && !deps.getDisc()?.isGlActive?.()) maybeScheduleNonFluidProbe({ rest0: true });
    });
  }
  function reset() {
    for (const k of ['p2d', 'p3d', 'gl', 'post']) clearProbeTimer(k);
    pending2dProbeCtx = null;
    pendingSurfaceProbeCtx = null;
  }

  const isSurfaceGuestNow = () => !!deps.isSurfaceGuestActive?.();
  const onlySurfaceShown = () => !deps.isShown2() && (!deps.isShown3 || !!deps.isShown3());
  /** Is the pattern hyperbolic, and on this chart? */
  const hypOn = (chart) => { const m = deps.getModel(); return Boolean(m && m.kind === 'H' && deps.activeChart() === chart); };

  function runNonFluidProbe() {
    if (inFrame(deps)) return false;
    const now = performance.now();
    if (pendingSurfaceProbeCtx && probe3dCtx) {
      const ctx3d = pendingSurfaceProbeCtx;
      clearSurfaceProbe();
      if (isSurfaceGuestNow()) return false;
      try {
        const img3 = probe3dCtx.getImageData(0, 0, 32, 32);
        lastSurfaceProbeAt = now;
        sample(img3.data, 32, 32, { source: 'surface', isHyperbolicDisc: false, flipY: false, ...ctx3d });
        return true;
      } catch { /* ignore */ }
    }
    if (dropHidden2dProbes()) return false;
    const fluid = deps.getFluid();
    const isWavesNow = !!(deps.fluidy() && fluid && fluid.isWaves && fluid.isWaves());
    if (deps.fluidy() && !isWavesNow && fluid.hasDomain() && fluid.isActive() && deps.isShown2()) return false;
    const disc = deps.getDisc(), source = printKind(), isHypDisc = hypOn('disc');
    const glActive = !!disc.isGlActive?.(), glPending = !!disc.hasGlProbePending?.();
    if (glPending || glActive) {
      if (afterPrograms(runNonFluidProbe)) return false;
      const glProbe = disc.pollGlProbe ? disc.pollGlProbe() : null;
      const items = glProbe && Array.isArray(glProbe.results) && glProbe.results.length > 0
        ? glProbe.results
        : (glProbe && glProbe.buf ? [glProbe] : null);
      if (items) {
        clearProbeTimer('gl');
        lastNonFluidProbeAt = now;
        inTurn()(() => takeGlLooks(items, source, isHypDisc));
        return true;
      }
      if (glActive || !pending2dProbeCtx) return false;
    }
    if (!pending2dProbeCtx) return false;
    const ctx2d = pending2dProbeCtx;
    pending2dProbeCtx = null;
    clearProbeTimer('p2d');
    if (ctx2d.generation !== fidelity.canvasGeneration() || (ctx2d.source && ctx2d.source !== source)) {
      wantNonFluidProbe = true;
      return false;
    }
    return look2d(ctx2d, now, disc, source, isHypDisc, isWavesNow);
  }

  /**
   * What the disc's own WebGL painter read of its pictures. A look is of the view it was taken of: one that came after a change
   * of view was the first of the new one to the meter, and the next, the first of another surface, was a pop beside it.
   */
  function takeGlLooks(items, source, isHypDisc) {
    const now = fidelity.canvasGeneration();
    for (const item of items) {
      if (!item || !item.buf || (item.meta && item.meta.generation !== now)) continue;
      if (item.rim && isHypDisc && source === item.meta?.source && now === item.meta?.rimRegion?.generation) {
        const gap = discRim.measure(item.rim, item.meta.rimRegion, item.meta.t);
        if (gap) fidelity.recordAnomaly('disc-rim-gap', { ...gap, t: item.meta.t,
          source, drsScale: item.meta.drsScale, cooldownMs: 2000 });
      }
      sample(item.buf, item.w, item.h, {
        source, isHyperbolicDisc: isHypDisc, flipY: true, ...(item.meta || {}),
      });
    }
  }

  /** A layer of the pane on `g`, 32 px a side: by way of 128 where it is over 256 px. */
  function drawLayer(g, layerEl) {
    if (!layerEl || !(layerEl.width >= 2) || !(layerEl.height >= 2)) return;
    if (layerEl.width > 256 || layerEl.height > 256) {
      if (!probe2dMidCanvas) ({ canvas: probe2dMidCanvas, ctx: probe2dMidCtx } = makeProbeCanvas(128, false));
      if (probe2dMidCtx) {
        probe2dMidCtx.clearRect(0, 0, 128, 128);
        probe2dMidCtx.drawImage(layerEl, 0, 0, 128, 128);
        layerEl = probe2dMidCanvas;
      }
    }
    g.drawImage(layerEl, 0, 0, 32, 32);
  }

  /** A look at the pattern's pane as it stands on the page: its canvas, over the one below it and the ground. */
  function look2d(ctx2d, now, disc, source, isHypDisc, isWavesNow) {
    const c2El = deps.getC2El(), host = c2El?.parentElement;
    const wavesEl = isWavesNow ? within(host, 'canvas.waves-gl') : null;
    // (the Clocks have a canvas of their own under the marks, clocks-view.js: the probe looks at it as it looks at the Ripples')
    const clocksHost = !wavesEl && usesScrollLayout(source) ? host : null;
    // (a hyperbolic surface's, at every pixel, stands on one of its own over that one, which is empty: clocks-fold-gl.js; and so do the mirrors over a drawing)
    const clocksEl = within(clocksHost, 'canvas.clocks-fold:not([hidden])') || within(clocksHost, 'canvas.clocks:not(.clocks-gl):not([hidden])');
    const linesEl = within(clocksHost, 'canvas.clocks-lines:not([hidden])');
    // The spherical shutter or WebGL ball owns the whole pane (alpha:false). Neither the
    // cleared Clocks canvas nor its CSS backdrop contributes pixels below it.
    const shutter = within(clocksHost, 'canvas.clocks-gl:not([hidden])');
    const underEl = wavesEl || shutter || clocksEl;
    const baseEl = canBeProbed(underEl) ? underEl : c2El;
    if (!canBeProbed(baseEl) || typeof document === 'undefined') return false;
    const isOver = () => baseEl !== c2El && canBeProbed(c2El);
    let rimGround;
    const paint = (g) => {
      g.clearRect(0, 0, 32, 32);
      // (the Clocks stand on the stage's own ground, and go through the pane's shutter on it: the probe sees them on it too)
      if (clocksEl && !shutter && clocksEl.parentElement && typeof getComputedStyle === 'function') {
        const ground = groundOf(clocksEl.parentElement);
        if (ground) { rimGround = ground; g.fillStyle = ground; g.fillRect(0, 0, 32, 32); }
      }
      drawLayer(g, baseEl);
      if (linesEl && baseEl === clocksEl) drawLayer(g, linesEl);
      if (isOver()) drawLayer(g, c2El);
    };
    const meta = { source, isHyperbolicDisc: isHypDisc, flipY: false, ...ctx2d }, here = inTurn();
    const got = (pixels) => here(() => {
      if (deps.isShown2() && source === deps.getPrint()?.kind) sample(pixels, 32, 32, meta);
    });
    const glUnder = Boolean((shutter && baseEl === shutter) || (wavesEl && baseEl === wavesEl));
    const over = isOver() ? (g) => { g.clearRect(0, 0, 32, 32); drawLayer(g, c2El); } : null;
    try {
      if ((glUnder && looker.lookAt(baseEl, null, got, over)) || looker.look(paint, got)) {
        if (rimGround && isHypDisc && !ctx2d.moving && !ctx2d.zooming && !ctx2d.sliding && clocksEl && !shutter) {
          // The initial, settled look has no camera movement metadata.
          // Recover its radius from the disc's cached geometry.
          const radius = disc.Rpx?.(), box = !ctx2d.discMask && disc.rect?.();
          const mask = ctx2d.discMask || (box && discMaskFor(radius, box.width, box.height, 1, disc.fitW?.()));
          const region = rimRegion(mask, radius, ctx2d.generation, source);
          if (region && (!discRim.ready(region, now) || now - lastRimRef >= 4000)) {
            // A second, infrequent asynchronous look. Never force a read
            // or change the timing of the ordinary fidelity measurement.
            try {
              looker.look(g => paintRim(g, region, rimGround, baseEl, c2El), bytes => {
                if (region.generation === fidelity.canvasGeneration()) discRim.reference(bytes, region, now);
              });
              lastRimRef = now;
            } catch { /* unavailable */ }
          }
        }
        lastNonFluidProbeAt = now;
        return true;
      }
      if (!probe2dCtx) ({ ctx: probe2dCtx } = makeProbeCanvas(32, true));
      if (probe2dCtx) {
        paint(probe2dCtx);
        const img = probe2dCtx.getImageData(0, 0, 32, 32);
        lastNonFluidProbeAt = now;
        got(img.data);
        return true;
      }
    } catch { /* ignore tainted/empty canvas */ }
    here(() => {});
    return false;
  }

  function maybeScheduleNonFluidProbe(ctx = {}) {
    if (!deps.isShown2()) return false;
    const disc = deps.getDisc();
    const nowMs = performance.now();
    const probeMinMs = ctx.moving ? (isMobile() ? 500 : 90) : (isIdleMobile() ? IDLE_PROBE_MS : 480);
    const triggerNow = Boolean(
      wantNonFluidProbe || ctx.force || ctx.renderPathChanged || ctx.motionOnset || ctx.restSnap
      || ctx.blurChanged || ctx.drsChanged || ctx.lodChanged || ctx.zoomSettled || ctx.causeHint
    );
    if (triggerNow || nowMs - lastNonFluidProbeAt >= probeMinMs) {
      const probeMeta = {
        source: ctx.source || '', renderPath: ctx.renderPath || '',
        renderPathChanged: !!ctx.renderPathChanged, motionOnset: !!ctx.motionOnset,
        restSnap: !!ctx.restSnap, blurChanged: !!ctx.blurChanged, drsChanged: !!ctx.drsChanged,
        lodChanged: !!ctx.lodChanged, zoomSettled: !!ctx.zoomSettled,
        causeHint: ctx.causeHint ? String(ctx.causeHint) : '',
        moving: !!ctx.moving, blurActive: !!ctx.blurActive,
        drsScale: Number.isFinite(ctx.drsScale) ? ctx.drsScale : 1.0,
        ...(Number.isFinite(ctx.ppt) ? { ppt: ctx.ppt } : {}),
        discMask: ctx.discMask || null, isHyperbolicDisc: !!ctx.isHyperbolicDisc,
        isUhPlane: !!ctx.isUhPlane, isCircularOrRosette: !!ctx.isCircularOrRosette,
        stepPx: Number.isFinite(ctx.stepPx) ? ctx.stepPx : 0,
        zooming: !!ctx.zooming, sliding: !!ctx.sliding, lateFrame: !!ctx.lateFrame,
        flush: !loop.isActive(), t: Number.isFinite(ctx.t) ? ctx.t : nowMs,
        generation: fidelity.canvasGeneration(), marksOnly: !!disc.marksOnly?.(),
      };
      wantNonFluidProbe = false;
      if (disc.isGlActive?.() && disc.kickGlProbe) {
        if (usesScrollLayout(ctx.source) && ctx.isHyperbolicDisc && ctx.moving && !ctx.zooming &&
            !ctx.sliding && ctx.renderPath === '2d-blur' && nowMs - lastRimRead >= 240) {
          const region = rimRegion(ctx.discMask, disc.Rpx?.(), fidelity.canvasGeneration(), ctx.source);
          if (region && discRim.ready(region, nowMs)) {
            probeMeta.rimRegion = region;
            lastRimRead = nowMs;
          }
        }
        disc.kickGlProbe(probeMeta);
        disc.clearGlFrameDrawn?.();
        probeAfterFrame();
        if ((triggerNow || !loop.isActive()) && disc.hasGlProbePending?.()) {
          armProbeTimer('gl', 32, () => { if (disc.hasGlProbePending?.()) runNonFluidProbe(); });
        }
      } else {
        if (pending2dProbeCtx?.generation === probeMeta.generation && pending2dProbeCtx.source === probeMeta.source) {
          for (const k of CHANGES) probeMeta[k] = probeMeta[k] || !!pending2dProbeCtx[k];
          if (!probeMeta.causeHint && pending2dProbeCtx.causeHint) probeMeta.causeHint = pending2dProbeCtx.causeHint;
        }
        pending2dProbeCtx = probeMeta;
        probeAfterFrame();
        if (triggerNow || !loop.isActive()) {
          armProbeTimer('p2d', 32, () => { if (pending2dProbeCtx) runNonFluidProbe(); });
        }
      }
    } else if (disc.hasGlProbePending?.()) probeAfterFrame();
  }

  function maybeScheduleSurfaceProbe(ctx = {}) {
    if (!onlySurfaceShown()) return false;
    if (isSurfaceGuestNow()) {
      clearSurfaceProbe();
      return false;
    }
    if (!ctx.drawn) return false;
    const nowMs = performance.now();
    const minGap = ctx.moving ? 180 : 480;
    if (!wantNonFluidProbe && !ctx.force && nowMs - lastSurfaceProbeAt < minGap) return false;
    const c3El = deps.getC3El?.();
    if (!canBeProbed(c3El) || typeof document === 'undefined') return false;
    const dark = !!deps.isDark?.();
    const paint = (g) => { g.fillStyle = dark ? '#000000' : '#f3faf8'; g.fillRect(0, 0, 32, 32); g.drawImage(c3El, 0, 0, 32, 32); };
    const meta = { source: 'surface', moving: !!ctx.moving, t: Number.isFinite(ctx.t) ? ctx.t : nowMs };
    const here = inTurn(), got = (pixels) => here(() => {
      if (!onlySurfaceShown() || isSurfaceGuestNow()) return;
      sample(pixels, 32, 32, { isHyperbolicDisc: false, flipY: false, ...meta });
    });
    let asked;
    try {
      asked = looker.lookAt(c3El, dark ? [23, 34, 32] : [243, 250, 248], got) || looker.look(paint, got);
      if (!asked) {
        if (!probe3dCtx) ({ ctx: probe3dCtx } = makeProbeCanvas(32, true));
        if (!probe3dCtx) return false;
        paint(probe3dCtx);
      }
    } catch { return false; }
    wantNonFluidProbe = false;
    lastSurfaceProbeAt = nowMs;
    if (asked) return true;
    pendingSurfaceProbeCtx = meta;
    probeAfterFrame();
    armProbeTimer('p3d', 32, () => { if (pendingSurfaceProbeCtx) runNonFluidProbe(); });
    return true;
  }

  function triggerImmediateProbe() {
    wantNonFluidProbe = true;
    if (deps.isShown2()) {
      const fluid = deps.getFluid();
      if (deps.fluidy() && fluid?.hasDomain?.() && fluid.isActive?.()) {
        if (fidelity.hasPendingReadback()) readBack();
      } else if (!loop.isActive()) {
        maybeScheduleNonFluidProbe({ source: printKind(), moving: false, isHyperbolicDisc: hypOn('disc'), isUhPlane: hypOn('uhp') });
      }
    } else if (deps.isShown3?.() && !isSurfaceGuestNow()) deps.requestSurfaceRedraw?.();
  }

  return {
    looker, inTurn, viewChanged, reset, runNonFluidProbe, maybeScheduleNonFluidProbe, maybeScheduleSurfaceProbe,
    clearSurfaceProbe, triggerImmediateProbe,
  };
}
