// open-space.js — open horizontal space beside the floating controls card on wide bleed windows.

import { straightRim, isSheetChart } from './chart-kinds.js';
import { isStripChart } from './strip-chart.js';

/**
 * Whether a Pattern view draws a bounded/round picture that should center in the open space beside controls
 * rather than stretching across the full window underneath the top-right controls card.
 * On the plane a picture is round where it is `kept` by a point that stays in its middle: a rosette. The plain plane (•) is kept by none, and has the
 * window as a wallpaper has: his note of Sat 5 Dec 2026, 17:03, "the dot should just be an infinite Euclidean plane, not a circle". From 16 to 27 Dec
 * it was put beside the controls with the rosettes, and the last quarter of a wide window stood bare past the end of its fluid.
 */
export function isOpenCenteredView({ kind = 'H', chart = 'disc', sphereChart = 'globe', euclidChart = 'plane', kept = false } = {}) {
  if (kind === 'B') return true;
  if (kind === 'S') return sphereChart !== 'stereo' && !isSheetChart(sphereChart);
  if (kind === 'E') return euclidChart !== 'plane' || kept;
  return !straightRim(chart) && !isStripChart(chart);
}

/**
 * Measure the open horizontal space beside the floating controls card on wide bleed windows.
 * Returns { openW, cx, shiftX } where:
 *   openW   CSS px width of the open area to the left of the controls card (or `width` when full/cut/stacked)
 *   cx      CSS px horizontal center of that open area (`openW / 2`)
 *   shiftX  NDC horizontal shift (`openW / width - 1`, <= 0) for 3D camera projection matrices
 */
export function openCanvasBounds(canvas, width, height) {
  const W = width > 0 ? width : 0;
  if (!(W > 2) || !(height > 2) || typeof document === 'undefined' || !canvas || typeof canvas.getBoundingClientRect !== 'function') {
    return { openW: W, cx: W / 2, shiftX: 0 };
  }
  const root = document.documentElement;
  if (!root || !root.classList.contains('bleed') || root.classList.contains('toy') || root.classList.contains('full')) {
    return { openW: W, cx: W / 2, shiftX: 0 };
  }
  const work = document.getElementById('work');
  if (work && work.dataset.dec === '1') {
    return { openW: W, cx: W / 2, shiftX: 0 };
  }
  const app = document.querySelector('main.app');
  if (!app || typeof app.getBoundingClientRect !== 'function') {
    return { openW: W, cx: W / 2, shiftX: 0 };
  }
  const cr = canvas.getBoundingClientRect();
  const ar = app.getBoundingClientRect();
  if (!(ar.width > 0 && ar.left > cr.left + 1 && ar.left < cr.left + W - 1)) {
    return { openW: W, cx: W / 2, shiftX: 0 };
  }
  const openW = Math.max(2, ar.left - cr.left);
  return { openW, cx: openW / 2, shiftX: openW / W - 1 };
}
