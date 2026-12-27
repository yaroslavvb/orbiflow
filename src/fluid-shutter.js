// fluid-shutter.js — how a frame of the Fluid, the Jets or the Ripples is exposed, as what draws it is told (fluid-gl.js,
// waves-gl.js): where the picture stood a frame ago, how much of the way from there the frame covers, and in how many
// moments. (His note of Fri 4 Dec 2026: motion blur on scroll in Fluid & Jets.)

import { picToDomBefore, picToDomBeforeExact } from './fluid-domain.js';
import { chartGeom } from './chart.js';
import { isRadialChart } from './radial-chart.js';
import { riemannTurnPx } from './euclid-chart.js';
import { coarsePointer } from './browser.js';
import { flag } from './flags.js';
import { knob } from './knobs.js';
import { intoPane, radialTravelPx, wentAt, zoomOrSlide } from './exposure.js';
import { deepStepPx } from './hyp-deep-zoom.js';
import { inv, mul } from './hyp.js';
import { shutterMostNext, belowBlur, shutterTaps } from './plan-fluid-loop.js';
import { isSphereDiscChart, roundRim } from './chart-kinds.js';

function isIdentityStep(s, absFirst = true) {
  if (!s) return true;
  if (s.length === 4) {
    return Math.abs((absFirst ? Math.abs(s[0]) : s[0]) - 1) <= 1e-12
      && Math.abs(s[1]) <= 1e-12 && Math.abs(s[2]) <= 1e-12 && Math.abs(s[3]) <= 1e-12;
  }
  return s.length === 9
    && Math.abs(s[0] - 1) <= 1e-12 && Math.abs(s[4] - 1) <= 1e-12 && Math.abs(s[8] - 1) <= 1e-12
    && Math.abs(s[1]) <= 1e-12 && Math.abs(s[2]) <= 1e-12 && Math.abs(s[3]) <= 1e-12
    && Math.abs(s[5]) <= 1e-12 && Math.abs(s[6]) <= 1e-12 && Math.abs(s[7]) <= 1e-12;
}

// The step the camera made in this frame, by its own account; null where it made none.
function exactStepForPic(pic, frameMotion) {
  if (!frameMotion || !pic) return null;
  if (pic.kind === 'H') return [frameMotion.deltaH, frameMotion.S, frameMotion.frameAccH].find((s) => !isIdentityStep(s, true)) || null;
  if (pic.kind === 'E') return [frameMotion.deltaE, frameMotion.frameAccE].find((s) => !isIdentityStep(s, false)) || null;
  if (pic.kind === 'S') {
    const deltaS = !isIdentityStep(frameMotion.deltaS, true) ? frameMotion.deltaS : (!isIdentityStep(frameMotion.R, true) ? frameMotion.R : null);
    if (frameMotion.prevView == null && deltaS == null && frameMotion.prevPeircePan == null) return null;
    return { prevView: frameMotion.prevView || null, deltaS, prevPeircePan: frameMotion.prevPeircePan || null };
  }
  return null;
}

// Whether `then`, a picture that was exposed or drawn, stood on the same piece, in the same chart, at the same place and
// size as the picture stands `now`; its size and place may differ by this frame's zoom where `allowZoom` says so: about a
// pointer (`pivotZoom`), or where one of the two is a deep zoom (`deep`), whose centre is not the picture's.
function stoodAlike(then, now, allowZoom, pivotZoom, deep, frameMotion) {
  return !!then
    && then.key === now.key && then.chart === now.chart && then.uhp === now.uhp
    && then.W === now.W && then.H === now.H
    && (deep && allowZoom
      ? Math.abs(then.baseRadius - now.baseRadius) < 1e-6
      : pivotZoom && allowZoom
        // (to a millionth of a px; and deep in on Riemann's sphere, whose middle is a million million px away then, to the last digits that it has)
        ? Math.abs(then.baseRadius - now.baseRadius) < 1e-6
          && Math.abs(now.cx - then.cx - (frameMotion.zoomDx ?? 0)) < 1e-6 + 2e-15 * Math.abs(now.cx)
          && Math.abs(now.cy - then.cy - (frameMotion.zoomDy ?? 0)) < 1e-6 + 2e-15 * Math.abs(now.cy)
        : Math.abs(then.cx - now.cx) < 0.25 && Math.abs(then.cy - now.cy) < 0.25)
    && (then.zoom === now.zoom || allowZoom);
}

/**
 * The shutter of one loop. `loop` is the loop's record (fluid-loop-state.js), `isWaves` says whether the Ripples are up,
 * and `devLoop` is the device as the plan's levers are handed it (plan-fluid-loop.js).
 */
export function createFluidShutter({ deps, loop, isWaves, devLoop }) {
  let fluidWas = null;                  // the picture as it stood in the frame before
  let lastShutHold = null;              // the exposure a hand that has stopped holds on to, for two beats
  let lastFramePx = 0;
  const fluidShutLog = { shut: 0, apart: 0, most: 8 };
  const SHUT_MOST = { top: 8, least: 3, late: 0, fine: 0, wait: 240 };
  // (what the levers read and give, filled before each call)
  const shutMostIn = { was: null, p: null, SHUT_MOST, fluidShutLog }, shutMostOut = { top: 0, least: 0, late: 0, fine: 0, wait: 0, most: 0 };
  // (the tablet is the loop's own reading of the browser: the engine's flags know a phone alone)
  const tapsIn = { knobCap: 0, fluidShutLog, isTabletGl: !devLoop.isPhone && (coarsePointer() || (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 1)), fastShut: false, px: 0 };
  const belowIn = { px: 0, fastShut: false };

  /** No exposure in this frame, and nothing for a hand that stops to hold on to. */
  const bare = () => { lastShutHold = null; return null; };

  function standing(pic, W, H, disc, at) {
    const chart = deps.getChartKind(), uhp = deps.getUhpAngle();
    const zoom = disc && Number.isFinite(disc.zoom) ? disc.zoom : 1;
    const cx = disc && typeof disc.cx === 'function' ? disc.cx() : W * 0.5;
    const cy = disc && typeof disc.cy === 'function' ? disc.cy() : H * 0.5;
    const riemannView = deps.getRiemannView ? deps.getRiemannView() : null;
    const rvCopy = Array.isArray(riemannView) && riemannView.length === 9 ? riemannView.slice() : null;
    const camera = (pic.kind === 'H' && disc && typeof disc.deep === 'function' ? disc.deep() : null) || null, deep = !!camera;
    const radius = (typeof disc?.Rpx === 'function' && disc.Rpx()) || 0.47 * Math.min(W, H) * zoom;
    // (from: the place that a step of the whole picture is told from, from the chart's middle. For a flat surface's two globes that is a place of the pane: exposure.js, wentAt)
    // (reach: and no zoom of a hand goes about a place that is farther from there)
    const globe = pic.kind === 'E' && roundRim(pic.kind, chart), from = globe ? intoPane(cx, cy, W, H) : [0, 0], reach = (globe ? 0 : 2 * radius) + W + H;
    return { pic, key: loop.fluidDomainKey, chart, uhp, zoom, deep, camera, cx, cy, from, radius, baseRadius: radius / zoom, W, H, at, shut: false, riemannView: rvCopy, reach };
  }

  // A pinch or wheel can change the projected radius without a pan or turn.
  // Only expose the step the gesture actually made. A reset, a new address or a missed frame
  // can put the previous picture at a different zoom. (The Ripples lay a zoom on every chart as one of the screen: waves-gl.js, setStep.)
  // (grew: how much larger the picture is. dZoom: that too, or, where a hand took the whole of it along, the hair that such a slide is told by)
  const madeByZoom = (pic, disc, grew, dZoom, frameMotion) => dZoom !== 0
    && (pic.kind !== 'E' || !grew || !disc?.exposesZoom || disc.exposesZoom(pic.kind))
    && Number.isFinite(frameMotion?.zoomLogDelta)
    && Math.abs(frameMotion.zoomLogDelta - grew) < 1e-8;
  // (The frame in which a zoom comes out of the deep camera. The hand's account has only what it went after that, page-camera.js, zoomDeep; on a round chart all
  // of it is a zoom of the screen, as in the frames before and after. On the band and in the half-plane the picture is laid anew there, and that frame is drawn sharp)
  const cameOut = (now, was, dZoom, frameMotion) => !!was && !!was.camera && !now.deep && roundRim('H', now.chart) && Math.abs(dZoom) < 0.3 && dZoom * (frameMotion?.zoomLogDelta || 0) > 0;

  // Riemann's sphere turned under a plane that may have stood: its way (camPx), and the pose before.
  function sphereTurnPx(now, was, disc, W, H) {
    if (!(now.chart === 'riemann' && now.riemannView && was.riemannView)) return 0;
    const rpx = (disc && typeof disc.Rpx === 'function' && disc.Rpx()) || 0.47 * Math.min(W, H);
    return riemannTurnPx({ ...now, Rpx: rpx }, was.riemannView, W, H);
  }

  // This frame's zoom, put into `before` for what draws the frame. Gives how far it carried the picture, CSS px.
  function zoomTravelPx(before, now, was, grew, dZoom, pivotZoom, deep, disc, frameMotion) {
    const { pic, chart, cx, cy, W, H, radius } = now;
    let px;
    if (pivotZoom) {
      if (deep && !now.deep && was.camera) {
        // (where the chart's own middle stood by the camera that it came out of)
        const { h0Px, nx, ny } = was.camera, far = was.radius - h0Px, fraction = -Math.expm1(-dZoom);
        before.zoomOffsetX = (cx - 0.5 * W + far * nx) / fraction;
        before.zoomOffsetY = (cy - 0.5 * H + far * ny) / fraction;
        px = radialTravelPx(dZoom, radius, cx, cy, W, H, before.zoomOffsetX, before.zoomOffsetY);
      } else if (deep) {
        // (the hand's account has the place that a zoom of this camera went about; and of a slide the way itself)
        const far = !now.deep ? 0 : now.zoom === was.zoom ? -1 / Math.expm1(-dZoom) : 1;
        before.zoomOffsetX = far * (frameMotion.zoomDx || 0);
        before.zoomOffsetY = far * (frameMotion.zoomDy || 0);
        px = radialTravelPx(dZoom, Math.hypot(W, H) * 0.5, cx, cy, W, H, before.zoomOffsetX, before.zoomOffsetY);
      } else {
        // C(t) = pivot + (C - pivot) exp(-t dZoom), with t=1
        // the previous draw. Keep this in CSS pixels until sampling.
        const fraction = -Math.expm1(-dZoom), went = wentAt(grew, cx - was.cx, cy - was.cy, ...now.from);
        before.zoomOffsetX = went[0] / fraction - now.from[0];
        before.zoomOffsetY = went[1] / fraction - now.from[1];
        const r = !roundRim(pic.kind, chart) ? Infinity : (pic.kind === 'E' && disc.euclidGeom?.()?.Rpx) || radius;
        px = radialTravelPx(dZoom, r, cx, cy, W, H, before.zoomOffsetX, before.zoomOffsetY);
      }
    } else {
      px = radialTravelPx(dZoom, isSphereDiscChart(chart) ? radius : Infinity, cx, cy, W, H);
    }
    before.zoomLogDelta = dZoom;
    before.zoomPx = px;
    return px;
  }

  /**
   * The flat plane's pose before a zoom, for a pixel's place as the picture is large now: a zoom is a similarity of the plane, and the pose
   * says it with the slide and the turn. (Until Thu 24 Dec 2026 the Jets were exposed along the slide alone that brings the place under a
   * pointer back there. So the one place that stood still was smeared, and a zoom about the middle had no exposure at all.)
   */
  function asItGrew(V, dZoom, now, was, disc) {
    const f = Math.exp(dZoom), scale = disc && disc.scaleE > 0 ? disc.scaleE : 1, x = (f * (now.cx - was.cx)) / scale, y = (-f * (now.cy - was.cy)) / scale;
    return [f * V[0], f * V[1], V[0] * x + V[1] * y + V[2], f * V[3], f * V[4], V[3] * x + V[4] * y + V[5], 0, 0, 1];
  }

  // How far the whole step from `before` carried the picture, CSS px, `camPx` of it the chart's own turn and zoom.
  function stepTravelPx(before, now, camPx, disc) {
    const { pic, chart, zoom, W, H, radius } = now;
    const deepNow = pic.kind === 'H' && disc && typeof disc.deep === 'function' ? disc.deep() : null;
    // (past 16 times: by what is in the window. The camera's own middle, by which `travel` goes, may lie outside of it by the rim, and many a step was taken for one too short to blur)
    if (deepNow) return deepStepPx(deepNow, W, H, mul(inv(before.M), pic.M)).far + camPx;
    // (the band's middle line is drawn as a disc's of twice its unit is)
    const chartScale = pic.kind === 'H' && (chart === 'klein' || isRadialChart(chart)) ? 2.0 : pic.kind === 'H' && chart === 'band' ? (2 * chartGeom('band', W, H, 0, zoom).S) / radius : 1.0;
    if (pic.kind === 'E' && chart === 'ring') {
      const Ge = disc && typeof disc.euclidGeom === 'function' ? disc.euclidGeom() : null;
      const rk = Ge && Ge.ringKappa > 0 ? Ge.ringKappa : (8 / Math.PI);
      const rMid = Ge && Ge.ringMid > 0 ? Ge.ringMid : (0.54 * ((disc && typeof disc.Rpx === 'function' && disc.Rpx()) || 0.47 * Math.min(W, H)));
      const r1 = rMid * Math.exp(((loop.fluidDomain && loop.fluidDomain.stripHalf) || 1.5) / rk);
      return ((before.travel || 0) / rk) * r1 + camPx;
    }
    return before.travel * chartScale * (pic.kind === 'E' ? (disc && Number.isFinite(disc.scaleE) ? disc.scaleE : 1) : radius) + camPx;
  }

  // The hand holds the picture still after a fast step: the last exposure, fading over two beats, and then none.
  // (the held blur fades by the same part each beat: 0.85 of its exposure, then 0.60. Read from `open` alone
  //  the second beat, 1.2, was longer than the first, 0.85, and longer than the step it fades from.)
  function heldExposure(now, holding, shutterCfg) {
    const held = lastShutHold;
    if (!(holding && stoodAlike(held, now, false, false, false, null) && held.picKind === now.pic.kind && held.px >= 4.0 && (now.at - held.at) <= 65 && held.beats < 2)) return bare();
    held.beats++;
    const decay = held.beats === 1 ? 0.85 : 0.60;
    const holdOpen = held.open * decay;
    const holdPx = held.px * decay;
    lastFramePx = holdOpen > 0 ? holdPx / holdOpen : 0;
    fluidShutLog.shut++;
    now.shut = true;
    return { before: held.before, open: holdOpen, taps: held.taps, exposed: held.exposed * decay, shutter: shutterCfg };
  }

  /**
   * The exposure of this frame, or null for a sharp one: { before, open, taps, exposed, shutter }. `p` is the pacer's
   * account of the frame, `frameMotion` the page's of what moved the picture.
   */
  function expose(pic, p, W, H, frameMotion = null) {
    lastFramePx = 0;
    const at = typeof performance !== 'undefined' ? performance.now() : 0;
    const was = fluidWas, disc = deps.getDisc ? deps.getDisc() : null;
    const now = fluidWas = standing(pic, W, H, disc, at);
    shutMostIn.was = was; shutMostIn.p = p;
    shutterMostNext(devLoop, shutMostIn, shutMostOut);
    SHUT_MOST.late = shutMostOut.late; SHUT_MOST.fine = shutMostOut.fine; SHUT_MOST.wait = shutMostOut.wait; fluidShutLog.most = shutMostOut.most;
    const shutterCfg = typeof deps.getMotionShutter === 'function' ? deps.getMotionShutter() : 0;
    const knobCap = knob('fluid.shutterTaps');
    if (Number.isFinite(knobCap) && knobCap < 2) return bare();
    if (!pic || !p || !(p.openSec > 0) || !(p.stepSec > 1e-6) || shutterCfg <= 0) return bare();
    const exactStep = exactStepForPic(pic, frameMotion);
    if (!was && exactStep === null) return bare();

    const deep = now.deep || !!(was && was.deep), grew = was ? Math.log(now.zoom / Math.max(1e-6, was.zoom)) : 0;
    // (of a zoom of the deep camera the hand's account has the place that it went about, and not how far the middle did)
    const dZoom = !was || (deep && grew) ? grew : zoomOrSlide(grew, ...wentAt(grew, frameMotion?.zoomDx || 0, frameMotion?.zoomDy || 0, ...now.from), now.reach);
    const zoomStep = madeByZoom(pic, disc, grew, dZoom, frameMotion) || cameOut(now, was, dZoom, frameMotion);
    // A zoom about a pointer moves both the radius and centre. Match
    // their measured changes to the input accumulated since the last draw.
    // Holding a stationary pinch cannot reuse that displacement. (A ball is zoomed about its own middle, which goes along with a hand alone.)
    const pivotZoom = zoomStep;
    if (was && !stoodAlike(was, now, zoomStep || (exactStep !== null && Math.abs(dZoom) < 0.12), pivotZoom, deep, frameMotion)) return bare();
    const gapMs = was ? (at - was.at) : 0;
    // Allow single late frames up to 200 ms with clamped exposure instead of flashing an unblurred mid-scroll frame.
    // When exactStep is provided, before comes from this frame's exact step delta so startup/shader-warmup gaps stay blurred.
    const exactMotion = exactStep !== null || zoomStep;
    if (was && !exactMotion && gapMs > 400) return null;

    let before = exactStep !== null
      ? picToDomBeforeExact(pic, was ? was.pic : null, exactStep, loop.fluidDomain)
      : picToDomBefore(pic, was.pic, loop.fluidDomain);
    let camPx = was && pic.kind === 'E' ? sphereTurnPx(now, was, disc, W, H) : 0;
    if (!before && camPx > 0 && (!was.pic || !was.pic.Vi || (pic.Vi && Math.hypot(pic.Vi[2] - was.pic.Vi[2], pic.Vi[5] - was.pic.Vi[5]) < 1e-6))) {
      before = { kind: 'E', Vi: pic.Vi, travel: 0 };
    }
    if (!before) { fluidShutLog.apart++; return bare(); }
    if (pic.kind === 'E') before = { ...before, riemannView: was ? was.riemannView : null };
    if (zoomStep) camPx += zoomTravelPx(before, now, was, grew, dZoom, pivotZoom, deep, disc, frameMotion);
    if (zoomStep && pic.kind === 'E' && !roundRim(pic.kind, now.chart) && now.chart !== 'ring' && !isWaves()) before.Vi = asItGrew(before.Vi, dZoom, now, was, disc);

    const gapLimitMs = Math.max(70, 3000 * p.stepSec);
    const gapScale = (!exactMotion && gapMs > gapLimitMs) ? gapLimitMs / Math.max(1, gapMs) : 1;
    const open = Math.min(2.5, (p.openSec / p.stepSec) * gapScale);
    // The part of the way back to `before` this frame is exposed over: the whole of the step the picture made, and
    // never beyond it; less under a shutter set shorter than a frame, or where a very late frame's exposure is cut
    // (gapScale). `open` alone does not say it: a frame one tick late on a 120 Hz screen has a step of a frame and a
    // half under a shutter of two frames, open 1.33, which read as "half of open" left the last third of the step out.
    const exposed = Math.min(1, p.openSec / p.stepSec) * gapScale;
    const px = stepTravelPx(before, now, camPx, disc) * open;
    before.wayPx = lastFramePx = open > 0 ? px / open : 0;
    const fastShut = !!flag('fluid.fastShutter');
    const holding = !!(frameMotion && frameMotion.holding);
    belowIn.px = px; belowIn.fastShut = fastShut;
    if (belowBlur(devLoop, belowIn)) return heldExposure(now, holding, shutterCfg);

    tapsIn.knobCap = knobCap; tapsIn.fastShut = fastShut; tapsIn.px = px;
    const taps = shutterTaps(devLoop, tapsIn);
    fluidShutLog.shut++;
    now.shut = true;
    // A stationary pinch must not replay the last change of radius during the hold. (Two fingers that slid and stop fade as one finger does:
    // the little that they zoomed is no change of radius to speak of)
    lastShutHold = holding && !(zoomStep && before.zoomPx > 0.5 * lastFramePx)
      ? { key: now.key, chart: now.chart, uhp: now.uhp, zoom: now.zoom, cx: now.cx, cy: now.cy, W, H, picKind: pic.kind, at, before, open, exposed, taps, px, beats: 0 }
      : null;
    // (`shutter`: the motion setting, in frames, by which a fast frame's exposure gets its soft end: exposure.js)
    return { before, open, taps, exposed, shutter: shutterCfg };
  }

  return {
    expose,
    /** How far the picture went over the last frame's step, CSS px (0 where it was not measured). */
    framePx: () => lastFramePx,
    /** The next frame is exposed from nowhere: another surface, another print. */
    forget() { fluidWas = null; lastShutHold = null; },
    log: fluidShutLog,
  };
}
