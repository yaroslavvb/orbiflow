// surface-ghost.js — the ghosts of a turn in the 3D panes (the Surface, Unfold, Zip it up), and of a slide where the Surface
// lies open flat: how far the picture went since the frame before, and what of that way its renderer exposed.
//   createSurfaceGhosts({ … })    the page's own panes: frame(t, pace) after each picture of theirs, reset() when they rest,
//                                 takeStep() for the meter's look at that picture

import { nowMs, screenDensity } from './browser.js';
import { placeUnit } from './place-hand.js';

/**
 * Compute CSS-pixel step & zoom delta between two 3D camera orientations (`q`, `zoom`, viewport `w x h`; `place`: where a
 * hand has put the picture in its pane, place-hand.js).
 * Uniform across all 3D panes: Surface (`#c3`), Unfold (`#unfc`), and Zip (`#zipc`).
 */
export function compute3dGhostStep(prev, cur) {
  if (!prev || !cur || !Array.isArray(prev.q) || !Array.isArray(cur.q) || prev.q.length < 4 || cur.q.length < 4) {
    return { stepPx: 0, zoomPx: 0, dAngle: 0 };
  }
  const dot = Math.min(1, Math.abs(
    prev.q[0] * cur.q[0] + prev.q[1] * cur.q[1] + prev.q[2] * cur.q[2] + prev.q[3] * cur.q[3],
  ));
  const dAngle = 2 * Math.acos(dot);
  const w = Math.max(1, Number(cur.w) || 0), h = Math.max(1, Number(cur.h) || 0);
  const zoom = Math.max(0.25, Number(cur.zoom) || 1), prevZoom = Math.max(0.25, Number(prev.zoom) || 1);
  const margin = Math.max(0.5, Number(cur.margin) || 1.02);
  const visRadiusPx = 0.5 * Math.min(w, h) * (zoom / margin);
  const rotPx = dAngle * visRadiusPx;
  const zoomPx = Math.abs(Math.log(zoom / prevZoom)) * visRadiusPx;
  const placedPx = prev.place && cur.place ? Math.hypot(cur.place[0] - prev.place[0], cur.place[1] - prev.place[1]) * placeUnit(w, h) : 0;
  return { stepPx: Math.max(rotPx, zoomPx, placedPx), zoomPx, dAngle };
}

/**
 * What a guest 3D pane (Unfold `#unfc`, Zip `#zipc`) says of the exposure of the frame it drew.
 *
 * His words, Fri 11 Dec 2026, 20:31: "I'm looking at the [folding] view of 532, and when I spin, I see
 * significant ghosting, but it's not showing up in the telemetry." The spin has been counted since that
 * night; this is the other half: the count may stop only when the pixels really were exposed. The word is
 * the renderer's own (`blurInfo()` of `vendor/zipper/render3d.js`): the frame on the canvas is the mean of
 * `moments` whole pictures, evenly spaced along the real step from the view before, `gap` CSS px apart at
 * the fastest visible point. A view that says nothing (no `blurInfo`, a frame drawn sharp, the page's
 * shutter off, fewer than two moments) is not exposed, and its turn is counted as it was.
 */
export function guestExposure(view) {
  let info = null;
  try { info = view && typeof view.blurInfo === 'function' ? view.blurInfo() : null; } catch { info = null; }
  const moments = Number(info?.moments), gap = Number(info?.gap);
  if (!info || !info.blurActive || !(moments >= 2) || !(gap > 0)) {
    return { blurActive: false, blurTaps: 0, blurMoments: 0, blurGap: 0, blurCapped: false, blurSteps: 0 };
  }
  // (`steps`: the exposure's length in steps of the view, when the renderer says it; an even step is 1)
  return { blurActive: true, blurTaps: moments, blurMoments: moments, blurGap: gap, blurCapped: !!info.capped, blurSteps: Number(info.steps) > 0 ? Number(info.steps) : 1 };
}

/**
 * The Surface averages a row of camera pictures by the page's rule (exposure.js), evenly up to a step and with a soft end beyond it, and one that lies open flat ('flat') the pictures of a
 * slide. Its renderer reports how many samples contributed across the entire exposure, including any gather along the motion hull.
 * A guest pane's renderer gives the distance between its moments, so the taps
 * are the meter's step over that distance and the model's gap is the renderer's own: close moments
 * (1 CSS px) cover the step, and a cap that left them further apart is counted as the comb it leaves.
 * Its moments are whole pictures, evenly spaced and never jittered along the step: the model's
 * two-pass case.
 */
export function ghostExposureFields(snap, stepPx) {
  const surface = snap?.paneKey === 'gl3' || snap?.paneKey === 'flat';
  const box = surface && snap.blurSamples !== undefined && snap.blurSteps !== undefined;
  // A single picture without a motion hull is sharp. Reject invalid lengths and densities
  // outside the telemetry contract before dividing, even if the renderer flagged a smear.
  if (!snap?.blurActive || (box && (!Number.isSafeInteger(snap.blurSamples) || snap.blurSamples < 2 ||
      !Number.isFinite(snap.blurSteps) || snap.blurSteps < snap.blurSamples / 1e7 || snap.blurSteps > 3))) {
    return { blurActive: false, blurTaps: 0, blurPasses: 0, blurJitter: false, blurSteps: 0 };
  }
  if (box) {
    // One step can be longer or shorter than the shutter, especially after a missed frame or a capped turn.
    const blurTaps = snap.blurSamples / snap.blurSteps;
    return { blurActive: true, blurTaps, blurPasses: 1, blurJitter: false, blurSteps: snap.blurSteps, blurBox: snap.blurSteps <= 1 };
  }
  const blurSteps = !surface && snap.blurSteps > 0 ? snap.blurSteps : 1;
  if (snap.blurGap > 0) {
    const step = Number.isFinite(stepPx) && stepPx > 0 ? stepPx : 0;
    return { blurActive: true, blurTaps: Math.max(2, step / snap.blurGap), blurPasses: 2, blurJitter: false, blurSteps };
  }
  return { blurActive: true, blurTaps: Number(snap.blurTaps) || 0, blurPasses: 1, blurJitter: false, blurSteps };
}

/**
 * A pane's size in CSS px, the step's unit: a canvas's own box first. Its buffer over the device's ratio is short of
 * that wherever the renderer caps its pixels (a 921 px pane drawn 1588 wide read as 794).
 */
function cssSize(el, rect) {
  const dpr = screenDensity();
  const side = (client, buffer, box, plain) => (client > 0 ? client : buffer > 0 ? buffer / dpr : box > 0 ? box : plain);
  return { w: side(el?.clientWidth, el?.width, rect?.width, 340), h: side(el?.clientHeight, el?.height, rect?.height, 320) };
}

/** Meters the ghosts of whichever 3D pane shows. An eye is a pane's view as its last frame had it: a turn `q`, a zoom, a size, and the renderer's word on the exposure. */
export function createSurfaceGhosts({ c3El, meter, tell, guests, getStage, isShown3 }) {
  const { syncMon } = meter;

  /** A guest's eye. Whichever eye leads, the picture in the pane is the guest's renderer's, and so is the exposure. */
  const guestEye = (paneKey, { q, zoom, margin, place }, canvas, rect, view) => ({
    paneKey, q: q.slice(), zoom: Number(zoom) || 1, margin: margin || 1.02, place, ...cssSize(canvas, rect), ...guestExposure(view),
  });

  function zipEye(canvas, rect) {
    const view = guests.view('zip'), st = view?.state?.();
    return st?.open && Array.isArray(st.q) ? guestEye('zip', { q: st.q, zoom: st.zoom, place: st.put }, canvas, rect, view) : null;
  }

  /** (the Surface's own camera leads while its veil is on, or where the view names it; and where the sheet is clear, before the journey's first step, the picture is the figure's) */
  function unfoldEye(stage, canvas, rect) {
    const view = guests.view('unf'), veiled = !!stage?.veiled?.()?.on;
    if (view?.clear?.()) return figureEye(stage, rect);
    const lead = c3El?.parentElement?.querySelector?.('#unfview')?.dataset?.lead || '';
    const cam = veiled || (lead && lead !== 'none') ? stage?.camera?.() : null;
    if (Array.isArray(cam?.q)) return guestEye('unf', cam, canvas, rect, view);
    const st = view?.state?.();
    return st?.open && Array.isArray(st.view?.q) ? guestEye('unf', { q: st.view.q, zoom: st.view.zoom, place: st.view.put }, canvas, rect, view) : null;
  }

  function figureEye(stage, rect) {
    const cam = stage?.camera?.();
    if (!Array.isArray(cam?.q)) return null;
    const b3 = stage.blurInfo?.();
    // A saved eye can turn behind flat printed tiles. Drop both ends of
    // that camera interval, including the first frame on the way back.
    // (There a hand slides the picture, since Thu 24 Dec 2026: page-open-hand.js. How far it went is the stage's to say)
    const slid = b3?.screenFixed ? stage.slid?.() ?? null : null;
    if (b3?.screenFixed && !slid) return null;
    return {
      paneKey: slid ? 'flat' : 'gl3', slid, q: cam.q.slice(), zoom: Number(cam.zoom) || 1, margin: cam.margin || 1.02, place: cam.place, went: b3?.went ?? null,
      w: rect?.width > 0 ? rect.width : cssSize(c3El, rect).w, h: rect?.height > 0 ? rect.height : cssSize(c3El, rect).h,
      blurActive: !!b3?.blurActive, blurTaps: Number(b3?.taps) || 0, blurSteps: b3?.steps, blurSamples: b3?.samples,
      // gl3 reports a single sample per camera pose when it couldn't
      // gather the requested intermediate samples along the motion hull.
      missingGather: b3?.taps > 1 && b3.moments >= 2 && b3.samples === b3.moments,
    };
  }

  function eyeNow() {
    if (!isShown3()) return null;
    const stage = getStage(), { canvas, guest } = guests.canvas(), rect = stage?.rect?.();
    return guest === 'zip' ? zipEye(canvas, rect) : guest === 'unf' ? unfoldEye(stage, canvas, rect) : figureEye(stage, rect);
  }

  let last = null, seen = null, step = null;
  const reset = () => { last = null; };
  /** How far the picture just told went from the one before it, however long that stood (null: nobody can say); once. For the look at the Surface. */
  const takeStep = () => { const s = step; step = null; return s; };
  /**
   * A figure that opens comes to face the eye as it does, and ever less of a turn is seen of it. How far its picture went the stage says (gl3.js, travel), whose shutter goes by that: of ∗642, two fifths open, 280 of 431
   * pictures were told as ghosts that hardly moved, until Sun 27 Dec 2026.
   */
  const stepOf = (was, now) => {
    if (now.slid) return now.slid;
    const step = compute3dGhostStep(was, now), { went = null } = now;
    return went === null ? step : { ...step, stepPx: Math.min(step.stepPx, went), zoomPx: Math.min(step.zoomPx, went) };
  };

  function frame(t, pace = null) {
    const from = last, eye = eyeNow();
    step = eye && seen?.paneKey === eye.paneKey ? stepOf(seen, eye) : null;
    last = seen = eye;
    if (!eye) return;
    const now = Number.isFinite(t) ? t : nowMs();
    eye.t = now;
    if (!from || from.paneKey !== eye.paneKey || now <= from.t + 0.5 || now - from.t > 180) return;
    const dtMs = pace && Number.isFinite(pace.stepSec) && pace.stepSec > 0
      ? pace.stepSec * 1000
      : Math.max(4, Math.min(250, now - from.t));
    const { stepPx, zoomPx } = stepOf(from, eye);
    if (!(stepPx > 0.1)) return;
    tell.ghost({ stepPx, zoomPx, t: now, dtMs, drawHz: syncMon.drawHz() || 60 }, {
      unblurredMarks: false, ...ghostExposureFields(eye, stepPx), missingGather: eye.missingGather,
      spanPx: Math.min(eye.w > 0 ? eye.w : 800, eye.h > 0 ? eye.h : 600),
    });
  }

  return { frame, reset, takeStep };
}
