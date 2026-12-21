// surface-ghost.js — the ghosts of a turn in the 3D panes (the Surface, Unfold, Zip it up): how far the picture went
// since the frame before, and what of that way its renderer exposed.

/**
 * Compute CSS-pixel step & zoom delta between two 3D camera orientations (`q`, `zoom`, viewport `w x h`).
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
  return { stepPx: Math.max(rotPx, zoomPx), zoomPx, dAngle };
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
 * The Surface averages a row of camera pictures with equal weights. Its renderer reports how many
 * samples contributed across the entire exposure, including any gather along the motion hull.
 * A guest pane's renderer gives the distance between its moments, so the taps
 * are the meter's step over that distance and the model's gap is the renderer's own: close moments
 * (1 CSS px) cover the step, and a cap that left them further apart is counted as the comb it leaves.
 * Its moments are whole pictures, evenly spaced and never jittered along the step: the model's
 * two-pass case.
 */
export function ghostExposureFields(snap, stepPx) {
  const surface = snap?.paneKey === 'gl3';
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
    return { blurActive: true, blurTaps, blurPasses: 1, blurJitter: false, blurSteps: snap.blurSteps, blurBox: true };
  }
  const blurSteps = !surface && snap.blurSteps > 0 ? snap.blurSteps : 1;
  if (snap.blurGap > 0) {
    const step = Number.isFinite(stepPx) && stepPx > 0 ? stepPx : 0;
    return { blurActive: true, blurTaps: Math.max(2, step / snap.blurGap), blurPasses: 2, blurJitter: false, blurSteps };
  }
  return { blurActive: true, blurTaps: Number(snap.blurTaps) || 0, blurPasses: 1, blurJitter: false, blurSteps };
}
