// meter-probes.js: the small looks the page's meter takes at its two panes, 32 px a side: which pictures are looked at, which
// canvas a look is taken of, and what the fidelity tracker is told with it.

import { isFrameHandoverPending } from './ahead.js';
import { usesScrollLayout } from './print-kinds.js';
import { loop, later } from './loop.js';
import { createLooker, createShrinker } from './canvas-probe.js';
import { shaderCompile } from './shader-compile.js';
import { cardIsBusy } from './first-draw.js';
import { createDiscRimTracker, paintRim, rimRegion } from './disc-rim-gap.js';
import { chartDiscMask, asideIn } from './fidelity.js';
import { looksInARow } from './plan-pattern.js';
import { detectDevice } from './device-profile.js';

// Which pictures are looked at. A step of one picture shows between that picture and the next to it, and until Thu 24 Dec 2026 the
// pictures looked at stood seven or eleven apart: what moved in that time was a pop, and a step that the time went over was none
// (fidelity.js). So a computer looks at every picture that a hand moves, where a look costs little. A picture that moves by itself,
// and one where a look is dear (the Surface, the Waves and the Ripples, a 2D canvas in WebKit: canvas-probe.js has what each costs), it looks at
// in runs of RUN pictures, one every RUN_MS. An iPad and a phone have a run every half second, and a longer one where a look costs little
// (plan-pattern.js, looksInARow). Whatever stands is looked at about as often. Every switch that the page knows of is looked at, and the
// two pictures after it.
const RUN = 3, RUN_MS = 180, MOBILE_RUN_MS = 500, REST_MS = 480, IDLE_PROBE_MS = 1500;
// What may have changed with a draw. Where its look still waits when the next is asked for, that one is told of both.
const CHANGES = ['renderPathChanged', 'motionOnset', 'restSnap', 'blurChanged', 'drsChanged', 'lodChanged', 'zoomSettled'];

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

/** Has each pixel of a look that colour, [r, g, b]? Where it is the one that the picture was laid on nothing is drawn there. */
const isAllOf = (pixels, color) => { for (let i = 0; i < pixels.length; i += 4) for (let k = 0; k < 3; k++) if (Math.abs(pixels[i + k] - color[k]) > 2) return false; return true; };

/** The pixels of a WebGL canvas, whose colours are already times their alpha, on the opaque colour [r, g, b]. */
function layOn(pixels, ground) {
  for (let i = 0; i < pixels.length; i += 4) {
    const gone = 1 - pixels[i + 3] / 255;
    if (gone > 0) for (let k = 0; k < 4; k++) pixels[i + k] = Math.round(pixels[i + k] + gone * (k < 3 ? ground[k] : 255));
  }
}

/** Those of a picture that turns in a ring, its lowest row first, with the tint that lies beyond the ring's two circles on the canvas over it (disc.js, ringTint). */
function layRingTint(pixels, n, { inner, outer, cx, cy, W, H, ink }) {
  const [r, g, b, a] = ink.match(/[\d.]+/g).map(Number), rgb = [r, g, b], cell = Math.max(W, H) / n, share = (past) => Math.min(1, Math.max(0, past / cell + 0.5));
  for (let i = 0; i < n * n; i++) {
    const d = Math.hypot((((i % n) + 0.5) * W) / n - cx, H - ((Math.floor(i / n) + 0.5) * H) / n - cy), part = a * (share(inner - d) + share(d - outer));
    if (part > 0) for (let k = 0; k < 3; k++) pixels[4 * i + k] = Math.round(pixels[4 * i + k] + part * (rgb[k] - pixels[4 * i + k]));
  }
}

/**
 * The looks of one page. `sample(pixels, w, h, opts)` hands one on; `readBack()` asks for the fluid's own measurements,
 * which stand in for a look where the fluid is what the pane shows.
 */
export function createCanvasProbes(deps, { fidelity, sample, readBack, printKind, isMobile, isIdleMobile, device = detectDevice() }) {
  let wantNonFluidProbe = false;
  // (the picture is looked at without holding the page: canvas-probe.js. Such a look is there some frames after its picture, the
  // disc's own probe one frame after, and the meter compares each with the one before: a change of painter shows between two
  // pictures. So looks are handed on in the order of their pictures. One that is there too soon waits for those before it, for
  // none longer than LOOK_WAITS_MS; a change of view empties the line)
  const looker = deps.looker || createLooker({ onFailure: () => triggerImmediateProbe() }), LOOK_WAITS_MS = 300, line = [], shrink = createShrinker();
  /** A place in the line for the picture of now: here(f), once its pixels are there, and f() when its turn has come. -> is that over? */
  function inTurn() {
    const own = { at: performance.now(), give: null }, generation = fidelity.canvasGeneration();
    line.push(own);
    return (f) => {
      if (!line.includes(own)) return true;
      own.give = () => { if (generation === fidelity.canvasGeneration()) f(); };
      while (line.length && (line[0].give || performance.now() - line[0].at > LOOK_WAITS_MS)) line.shift().give?.();
      return !line.includes(own);
    };
  }

  /**
   * Which of a pane's pictures are looked at: due(now, { moving, held, known, dear }), once for each that it draws. `held`: a hand
   * moves it, or did (a coast). `picture` counts them; `last`: the picture after this one is not looked at, as far as anybody knows.
   */
  function createRuns() {
    const longRun = looksInARow(device);
    let left = 0, at = -Infinity;
    const runs = {
      picture: 0, last: true,
      due(now, { moving = false, held = false, known = false, dear = false }) {
        runs.picture++;
        const mobile = isMobile(), wait = !moving ? (isIdleMobile() ? IDLE_PROBE_MS : REST_MS) : mobile ? MOBILE_RUN_MS : RUN_MS;
        if (moving && held && !dear && !mobile) { left = 2; at = now; }
        else if (!left && now - at >= wait) { left = moving && mobile && !dear ? longRun : RUN; at = now; }
        if (known) left = Math.max(left, RUN);
        if (!left) return false;
        left--;
        runs.last = !moving || !left;
        return true;
      },
    };
    return runs;
  }
  const patternRuns = createRuns(), surfaceRuns = createRuns();
  let surfaceMoved = false;

  const discRim = createDiscRimTracker();
  let lastRimRef = -Infinity, lastRimRead = -Infinity;
  let probe2dCtx = null, probe3dCtx = null;
  // What the look that is still to be taken, after the frame, will be told: the pattern's; and who is to be told of the surface's.
  let pending2dProbeCtx = null, pendingSurfaceProbe = null;
  const timers = { tail: 0, post: 0, ahead: 0 };
  let looksAhead = 0;
  const readied = new Map();                               // (how many looks ahead at each canvas came back)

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

  // Looks go in strips, and the last of a motion may wait for one that does not come. Where no frame asks for them any more this does.
  let lookedAt = -Infinity;
  const isWaiting = () => Boolean(pending2dProbeCtx || pendingSurfaceProbe || deps.getDisc()?.hasGlProbePending?.());
  function lookSoon() {
    lookedAt = performance.now();
    probeAfterFrame();
    if (!timers.tail) armProbeTimer('tail', 60, tail);
  }
  function tail() {
    const since = performance.now() - lookedAt;
    // (one that is not there a second after the last was asked for does not come: its pane is hidden, or another painter draws there)
    if (since >= 50) { looker.close?.(); if (isWaiting() && since < 1000) runNonFluidProbe(); else return; }
    armProbeTimer('tail', 50, tail);
  }

  function dropHidden2dProbes() {
    if (deps.isShown2()) return false;
    pending2dProbeCtx = null;
    return true;
  }
  function clearSurfaceProbe() {
    line.length = 0;
    pendingSurfaceProbe = null;
  }
  /** Another view: the looks that wait are of the one before it. */
  function viewChanged() {
    line.length = 0;
    pending2dProbeCtx = null;
    wantNonFluidProbe = true;
    armProbeTimer('post', 465, () => {
      wantNonFluidProbe = true;
      if (!loop.isActive() && !deps.fluidy() && deps.isShown2() && !deps.getDisc()?.isGlActive?.()) maybeScheduleNonFluidProbe({ rest0: true });
    });
    readied.clear(); looksAhead = 0;
    armProbeTimer('ahead', 300, lookAhead);
  }
  /**
   * The canvases of the sphere's own shutters are hidden while nothing moves. What a look at one needs of the card is made as soon as it
   * stands ready, some tenths of a second after the view (clocks-view.js, warmAtRest), and not in the hand's first picture: the card
   * is asked once whether it took it, and the page waits for the answer. Each is looked at twice: once a buffer has been read, Chromium keeps
   * a copy of it for the page, and makes the room for that as the next look into it is sent. That was 5 to 9 ms of the picture with which a
   * hand takes hold of the Clocks on the ball, from Thu 24 to Sun 27 Dec 2026.
   */
  function lookAhead() {
    const c2El = deps.getC2El(), all = c2El?.parentElement?.querySelectorAll?.('canvas.clocks-gl[hidden]') || [], back = (el) => readied.get(el) || 0;
    for (const el of all) if (back(el) < 2 && el.width === c2El.width && el.height === c2El.height) looker.lookAt(el, null, () => readied.set(el, back(el) + 1));
    if (++looksAhead < 8) armProbeTimer('ahead', 100, lookAhead);
  }
  function reset() {
    for (const k of Object.keys(timers)) clearProbeTimer(k);
    pending2dProbeCtx = null;
    pendingSurfaceProbe = null;
  }

  const isSurfaceGuestNow = () => !!deps.isSurfaceGuestActive?.();
  const onlySurfaceShown = () => !deps.isShown2() && (!deps.isShown3 || !!deps.isShown3());
  /** Is the pattern hyperbolic, and on this chart? */
  const hypOn = (chart) => { const m = deps.getModel(); return Boolean(m && m.kind === 'H' && deps.activeChart() === chart); };

  function runNonFluidProbe() {
    if (inFrame(deps)) return false;
    if (pendingSurfaceProbe && probe3dCtx) {
      const tell = pendingSurfaceProbe;
      clearSurfaceProbe();
      if (isSurfaceGuestNow()) return false;
      try {
        tell(probe3dCtx.getImageData(0, 0, 32, 32).data);
        return true;
      } catch { /* ignore */ }
    }
    if (dropHidden2dProbes()) return false;
    // (a print with a renderer of its own, the Waves or the Ripples, has its picture on that one's canvas)
    const fluid = deps.getFluid(), own = deps.fluidy() && fluid?.standsIn?.() ? fluid.getOwnGL() : null;
    if (deps.fluidy() && !own && fluid.hasDomain() && fluid.isActive() && deps.isShown2()) return false;
    const disc = deps.getDisc(), source = printKind(), isHypDisc = hypOn('disc');
    const glActive = !!disc.isGlActive?.();
    let took = false;
    if (glActive || disc.hasGlProbePending?.()) {
      if (afterPrograms(runNonFluidProbe)) return false;
      for (const item of disc.pollGlProbe?.()?.results || []) {
        // (its bytes are lent: the next strip is written over them)
        if (!(item.meta?.here || inTurn())(() => takeGlLook(item, source, isHypDisc))) item.buf = item.buf.slice();
        took = true;
      }
    }
    if (glActive || !pending2dProbeCtx) return took;
    const ctx2d = pending2dProbeCtx;
    pending2dProbeCtx = null;
    if (ctx2d.generation !== fidelity.canvasGeneration() || (ctx2d.source && ctx2d.source !== source)) {
      wantNonFluidProbe = true;
      return false;
    }
    return look2d(ctx2d, disc, source, isHypDisc, own?.canvas ?? null);
  }

  /**
   * The stage's own colour, that the Clocks and the Scrolls stand on, as CSS says it and as [r, g, b]. Asked once a second, since the
   * page may have to lay itself out for it, and anew for every view: a switch of the theme changes it.
   */
  let ground = { at: -Infinity, css: '', rgb: null };
  function stageGround(host) {
    const now = performance.now(), generation = fidelity.canvasGeneration();
    if (host && typeof getComputedStyle === 'function' && (ground.host !== host || ground.generation !== generation || !(now - ground.at < 1000))) {
      const css = groundOf(host);
      ground = { host, generation, at: now, css, rgb: /^rgb/.test(css) ? css.match(/[\d.]+/g).slice(0, 3).map(Number) : null };
    }
    return ground;
  }

  /**
   * What the disc's own WebGL painter read of its pictures. A look is of the view it was taken of: one that came after a change
   * of view was the first of the new one to the meter, and the next, the first of another surface, was a pop beside it.
   */
  function takeGlLook(item, source, isHypDisc) {
    const now = fidelity.canvasGeneration();
    if (!item.buf || (item.meta && item.meta.generation !== now)) return;
    if (item.rim && isHypDisc && source === item.meta?.source && now === item.meta?.rimRegion?.generation) {
      const gap = discRim.measure(item.rim, item.meta.rimRegion, item.meta.t);
      if (gap) fidelity.recordAnomaly('disc-rim-gap', { ...gap, t: item.meta.t,
        source, drsScale: item.meta.drsScale, cooldownMs: 2000 });
    }
    // (the pane's shutter leaves their ground clear. Beside a look at the page as it stands it was black, look2d. And a frieze's ring with its marks was darker by its tint, a pop at every start of Play and at some of a drag, from 25 to 27 Dec 2026)
    const under = usesScrollLayout(item.meta?.source) && stageGround(deps.getC2El()?.parentElement).rgb;
    if (under) layOn(item.buf, under);
    if (under && item.meta.ringTint) layRingTint(item.buf, item.w, item.meta.ringTint);
    sample(item.buf, item.w, item.h, {
      source, isHyperbolicDisc: isHypDisc, flipY: true, ...(item.meta || {}),
    });
  }

  /** A look at the pattern's pane as it stands on the page: its canvas, over the one below it and the ground. `ownEl`: the canvas of a print that has a renderer of its own. */
  function look2d(ctx2d, disc, source, isHypDisc, ownEl) {
    const c2El = deps.getC2El(), host = c2El?.parentElement, now = performance.now();
    // (the Clocks have a canvas of their own under the marks, clocks-view.js: the probe looks at it as it looks at the Waves' and the Ripples')
    const clocksHost = !ownEl && usesScrollLayout(source) ? host : null;
    // (a hyperbolic surface's, at every pixel, stands on one of its own over that one, which is empty: clocks-fold-gl.js; and so do the mirrors over a drawing)
    const clocksEl = within(clocksHost, 'canvas.clocks-fold:not([hidden])') || within(clocksHost, 'canvas.clocks:not(.clocks-gl):not([hidden])');
    const linesEl = within(clocksHost, 'canvas.clocks-lines:not([hidden])');
    // The spherical shutter or WebGL ball owns the whole pane (alpha:false). Neither the
    // cleared Clocks canvas nor its CSS backdrop contributes pixels below it.
    const shutter = within(clocksHost, 'canvas.clocks-gl:not([hidden])');
    const underEl = ownEl || shutter || clocksEl;
    const baseEl = canBeProbed(underEl) ? underEl : c2El;
    if (!canBeProbed(baseEl) || typeof document === 'undefined') return false;
    const isOver = () => baseEl !== c2El && canBeProbed(c2El);
    let rimGround;
    const paint = (g) => {
      g.clearRect(0, 0, 32, 32);
      // (the Clocks stand on the stage's own ground, and go through the pane's shutter on it: the probe sees them on it too)
      if (clocksEl && !shutter) {
        const { css } = stageGround(clocksEl.parentElement);
        if (css) { rimGround = css; g.fillStyle = css; g.fillRect(0, 0, 32, 32); }
      }
      shrink(g, baseEl);
      if (linesEl && baseEl !== c2El) shrink(g, linesEl);
      if (isOver()) shrink(g, c2El);
    };
    const meta = { source, isHyperbolicDisc: isHypDisc, flipY: false, ...ctx2d }, here = inTurn();
    const got = (pixels) => here(() => {
      if (deps.isShown2() && source === deps.getPrint()?.kind) sample(pixels, 32, 32, meta);
    });
    const glUnder = Boolean((shutter && baseEl === shutter) || (ownEl && baseEl === ownEl));
    const over = isOver() ? (g) => { g.clearRect(0, 0, 32, 32); if (linesEl) shrink(g, linesEl); shrink(g, c2El); } : null;
    try {
      if ((glUnder && looker.lookAt(baseEl, null, got, over, ctx2d.last)) || looker.look(paint, got, ctx2d.last)) {
        if (rimGround && isHypDisc && !ctx2d.moving && !ctx2d.zooming && !ctx2d.sliding && clocksEl && !shutter) {
          const region = rimRegion(ctx2d.discMask, disc.Rpx?.(), ctx2d.generation, source);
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
        return true;
      }
      if (!probe2dCtx) ({ ctx: probe2dCtx } = makeProbeCanvas(32, true));
      if (probe2dCtx) {
        paint(probe2dCtx);
        got(probe2dCtx.getImageData(0, 0, 32, 32).data);
        return true;
      }
    } catch { /* ignore tainted/empty canvas */ }
    here(() => {});
    return false;
  }

  /** The pattern's pane drew a picture: is it looked at? */
  function maybeScheduleNonFluidProbe(ctx = {}) {
    if (!deps.isShown2()) return false;
    const disc = deps.getDisc(), glActive = !!(disc.isGlActive?.() && disc.kickGlProbe), nowMs = performance.now();
    const known = Boolean(
      wantNonFluidProbe || ctx.force || ctx.renderPathChanged || ctx.motionOnset || ctx.restSnap
      || ctx.blurChanged || ctx.drsChanged || ctx.lodChanged || ctx.zoomSettled || ctx.causeHint
    );
    if (!patternRuns.due(nowMs, { moving: !!ctx.moving, held: !!ctx.held, known, dear: !glActive && (isMobile() || !!looker.dear) })) {
      if (disc.hasGlProbePending?.()) probeAfterFrame();
      return;
    }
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
      isUhPlane: !!ctx.isUhPlane, isCircularOrRosette: !!ctx.isCircularOrRosette, isDeep: !!ctx.isDeep,
      stepPx: Number.isFinite(ctx.stepPx) ? ctx.stepPx : 0,
      zooming: !!ctx.zooming, sliding: !!ctx.sliding,
      flush: !loop.isActive(), t: Number.isFinite(ctx.t) ? ctx.t : nowMs,
      picture: patternRuns.picture, last: patternRuns.last, ringTint: disc.ringTint?.() ?? null,
      generation: fidelity.canvasGeneration(), marksOnly: !!disc.marksOnly?.(),
    };
    wantNonFluidProbe = false;
    if (pending2dProbeCtx?.generation === probeMeta.generation && pending2dProbeCtx.source === probeMeta.source) {
      for (const k of CHANGES) probeMeta[k] = probeMeta[k] || !!pending2dProbeCtx[k];
      if (!probeMeta.causeHint && pending2dProbeCtx.causeHint) probeMeta.causeHint = pending2dProbeCtx.causeHint;
    }
    pending2dProbeCtx = null;
    if (glActive) {
      if (usesScrollLayout(ctx.source) && ctx.isHyperbolicDisc && ctx.moving && !ctx.zooming &&
          !ctx.sliding && ctx.renderPath === '2d-blur' && nowMs - lastRimRead >= 240) {
        const region = rimRegion(ctx.discMask, disc.Rpx?.(), fidelity.canvasGeneration(), ctx.source);
        if (region && discRim.ready(region, nowMs)) {
          probeMeta.rimRegion = region;
          lastRimRead = nowMs;
        }
      }
      looker.close?.();      // (no look at another painter's picture follows)
      probeMeta.here = inTurn();
      if (disc.kickGlProbe(probeMeta) === false) probeMeta.here(() => {});
      disc.clearGlFrameDrawn?.();
    } else pending2dProbeCtx = probeMeta;
    lookSoon();
  }

  /** The Surface drew a picture: is it looked at? */
  function maybeScheduleSurfaceProbe(ctx = {}) {
    if (!onlySurfaceShown()) return false;
    if (isSurfaceGuestNow()) {
      clearSurfaceProbe();
      return false;
    }
    if (!ctx.drawn) return false;
    const c3El = deps.getC3El?.();
    if (!canBeProbed(c3El) || typeof document === 'undefined') return false;
    const nowMs = performance.now(), moving = !!ctx.moving, turned = moving !== surfaceMoved;
    surfaceMoved = moving;
    if (!surfaceRuns.due(nowMs, { moving, known: wantNonFluidProbe || !!ctx.force || turned, dear: true })) return false;
    const dark = !!deps.isDark?.(), ground = dark ? [23, 34, 32] : [243, 250, 248];
    const paint = (g) => { g.fillStyle = dark ? '#000000' : '#f3faf8'; g.fillRect(0, 0, 32, 32); shrink(g, c3El); };
    const meta = {
      source: 'surface', moving, motionOnset: turned && moving, restSnap: turned && !moving, picture: surfaceRuns.picture,
      stepPx: ctx.stepPx, zooming: !!ctx.zooming, sliding: !!ctx.sliding, alive: !!ctx.alive, t: Number.isFinite(ctx.t) ? ctx.t : nowMs,
      ...(ctx.discMask && { discMask: ctx.discMask }), ...(ctx.flat && { flat: true, gonePx: ctx.flat.gonePx, openPx: ctx.flat.openPx }),
    };
    // (one piece of what lies open may fill the pane, as the black between the Pebbles does, and the pane is of one colour then. It is blank all the same where it has the ground that the look laid it on, and nothing over that:
    // unless the hand that holds it has taken it out of sight)
    const mayBeBlank = (pixels) => !ctx.flat.inSight() || (ctx.flat.onePiece && !isAllOf(pixels, ground));
    const tell = (pixels) => sample(pixels, 32, 32, { isHyperbolicDisc: false, flipY: false, ...meta, ...(ctx.flat && { skipBlank: mayBeBlank(pixels) }) });
    const here = inTurn(), got = (pixels) => here(() => { if (onlySurfaceShown() && !isSurfaceGuestNow()) tell(pixels); });
    let asked;
    try {
      asked = looker.lookAt(c3El, ground, got, null, surfaceRuns.last) || looker.look(paint, got, surfaceRuns.last);
      if (!asked) {
        if (!probe3dCtx) ({ ctx: probe3dCtx } = makeProbeCanvas(32, true));
        if (!probe3dCtx) return false;
        paint(probe3dCtx);
      }
    } catch { return false; }
    wantNonFluidProbe = false;
    if (!asked) pendingSurfaceProbe = tell;
    lookSoon();
    return true;
  }

  /**
   * The disc that the picture ends at, for a look that no frame describes: the first of a view. Without it that look was measured over the
   * whole pane and the hand's first picture over its disc alone: a Scrolls print stepped by a third of its ink where nothing had.
   */
  function discMaskNow() {
    const disc = deps.getDisc(), m = deps.getModel(), radius = disc.Rpx?.(), box = disc.rect?.();
    // (a deep view of the hyperbolic plane has no rim)
    if (!(radius > 0 && box?.width > 0 && box.height > 0) || (m?.kind === 'H' && disc.deep?.())) return null;
    return chartDiscMask(m?.kind, deps.activeChart(), radius, box.width, box.height, disc.fitW?.(), asideIn(disc));
  }

  function triggerImmediateProbe() {
    wantNonFluidProbe = true;
    if (deps.isShown2()) {
      const fluid = deps.getFluid();
      if (deps.fluidy() && fluid?.hasDomain?.() && fluid.isActive?.()) {
        if (fidelity.hasPendingReadback()) readBack();
      } else if (!loop.isActive()) {
        maybeScheduleNonFluidProbe({ source: printKind(), moving: false, isHyperbolicDisc: hypOn('disc'), isUhPlane: hypOn('uhp'), discMask: discMaskNow() });
      }
    } else if (deps.isShown3?.() && !isSurfaceGuestNow()) deps.requestSurfaceRedraw?.();
  }

  return {
    looker, inTurn, createRuns, shrink, lookSoon, viewChanged, reset, runNonFluidProbe, maybeScheduleNonFluidProbe, maybeScheduleSurfaceProbe,
    clearSurfaceProbe, triggerImmediateProbe,
  };
}
