// open-space.js — open horizontal space beside the floating controls card on wide bleed windows; and a pane's place on the page.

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

/** How far a board stands from its place while it slides from one surface to the next (page-catalog.js, bookGo), px: its own transform says it. */
export const slidBy = (board) => Number(/translate3d\(([-\d.]+)px/.exec(board?.style?.transform ?? '')?.[1] ?? 0);

/**
 * The box of a pane's canvas on the page, as it stands when no board slides. The next surface comes while the board is a whole width out, the bar over it changes its height then, and the panes read their places anew. Until Tue 29 Dec
 * 2026 they kept what they read there: after an arrow through the book the Surface's figure stood 180 px beside its place next to the controls, 7 % too large in the laptop's window inside Spacesheep's frame and 3 to 17 % too small on the
 * Pixel 10, and leapt to its own as a hand came down.
 */
export function restingBox(canvas) {
  const { left, top, width, height } = canvas.getBoundingClientRect();
  return { left: left - slidBy(canvas.closest?.('.slot-main')), top, width, height };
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
  const cr = restingBox(canvas);
  const ar = app.getBoundingClientRect();
  if (!(ar.width > 0 && ar.left > cr.left + 1 && ar.left < cr.left + W - 1)) {
    return { openW: W, cx: W / 2, shiftX: 0 };
  }
  const openW = Math.max(2, ar.left - cr.left);
  return { openW, cx: openW / 2, shiftX: openW / W - 1 };
}
