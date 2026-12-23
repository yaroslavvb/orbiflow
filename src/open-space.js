// open-space.js — open horizontal space beside the floating controls card on wide bleed windows.

import { straightRim, isSheetChart } from './chart-kinds.js';

/**
 * Whether a Pattern view draws a bounded/round picture that should center in the open space beside controls
 * rather than stretching across the full window underneath the top-right controls card.
 */
export function isOpenCenteredView({ kind = 'H', chart = 'disc', sphereChart = 'globe', euclidChart = 'plane', euclidSubtype = 'wallpaper', whole = 0, cover = 0 } = {}) {
  if (kind === 'B') return true;
  if (kind === 'S') return sphereChart !== 'stereo' && !isSheetChart(sphereChart);
  if (kind === 'E') return euclidChart !== 'plane' || euclidSubtype === 'rosette' || whole > 0 || cover > 0;
  return !straightRim(chart);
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
