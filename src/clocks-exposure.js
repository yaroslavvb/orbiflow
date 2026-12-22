// clocks-exposure.js — how far the fronts of the scrolls go while the shutter stands open: the time from one frame of the
// Clocks to the next, what of it the exposure takes, and in how many slices it is drawn (clocks-paint.js, clocks-ball-gl.js).

import { clock } from './print-canvas.js';
import { SCROLLS } from './clocks.js';
import { softEnd } from './exposure.js';

/**
 *   of(W, H, maxPx, shutter, period)   the exposure of this frame: { open (seconds), dPhi (of the period), soft, nSlices, … }.
 *                 maxPx: the reach of the largest scroll, css pixels; shutter: how long it stands open, in frames
 *   moved(open, at)   the picture itself moves in the frame of the time `at`, its own shutter open so long, seconds: the
 *                 fronts go by that
 *   reset()       the time has stood, or begins anew
 */
export function createFrontExposure() {
  let animPrevMs = -Infinity, animCurrMs = -Infinity, cachedExpo = null, syncMotionOpen = 0, syncMotionMs = -Infinity;
  const reset = () => { animPrevMs = animCurrMs = -Infinity; cachedExpo = null; };
  function of(W, H, maxPx, shutter, period) {
    if (!(shutter > 0)) { reset(); return { open: 0, dPhi: 0, soft: 0, nSlices: 0 }; }
    const frameMs = clock();
    if (cachedExpo && cachedExpo.ms === frameMs && cachedExpo.maxPx === maxPx && cachedExpo.shutter === shutter) {
      return cachedExpo;
    }
    if (frameMs !== animCurrMs) {
      animPrevMs = (frameMs > animCurrMs && frameMs - animCurrMs <= 200) ? animCurrMs : -Infinity;
      animCurrMs = frameMs;
    }
    const stepSec = (animPrevMs > -Infinity && animCurrMs > animPrevMs) ? (animCurrMs - animPrevMs) / 1000 : 0;
    const open = (syncMotionMs === frameMs && syncMotionOpen > 0)
      ? syncMotionOpen
      : (stepSec > 0 ? (shutter >= 1 ? stepSec : Math.min(stepSec, shutter / 60)) : 0);
    const dPhi = period > 0 ? open / period : 0;
    const maxFrontPx = 2 * dPhi * SCROLLS[1].total * maxPx;
    const prevFrontPx = cachedExpo && frameMs - cachedExpo.ms <= 200 ? cachedExpo.maxFrontPx : 0;
    const soft = maxFrontPx > 0 ? softEnd(maxFrontPx, shutter, prevFrontPx, Math.min(W, H)) : 0;
    const sweepPx = maxFrontPx * (1 + soft);
    const nSlices = sweepPx >= 0.25 ? Math.max(4, Math.min(24, Math.ceil(sweepPx / 0.75))) : 0;
    return (cachedExpo = { ms: frameMs, open, dPhi, soft, nSlices, maxFrontPx, maxPx, shutter });
  }
  return { of, reset, moved: (open, at) => { syncMotionOpen = open; syncMotionMs = at; } };
}
