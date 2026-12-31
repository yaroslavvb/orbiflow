// page-shot.js — the Pattern as a picture: what the pane shows, drawn anew where it is behind, and its canvases laid on
// white in the order the page lays them. For the page's API (page-api.js), and so for the checks.
//   shot()      its pixels
//   lay(g, box, k)   the same laid on a canvas that is there: `box`, of the page, at k of its pixels to a CSS px. For the picture that stands in sight as Unfold is shut (page-guests.js)
//   layOver(g, box, k)   and of it only what lies over a flow, which goes on: the group's marks and the edge of a round picture, as strong as they stand there

import { density } from './browser.js';

export function createPageShot(deps, { fstate, last, lodGov, resetLodGov, isFluidBare, draw2, draw2BareFluid }) {
  const { stage2, page, pane, paneBridge, disc, fluid, fluidy, isDark, flushSlide, ensureGeoFresh, paneBuild, pageFidelity } = deps;

  function shot() {
    const box = stage2.getBoundingClientRect(), k = density(), o = document.createElement('canvas');
    o.width = Math.max(2, Math.round(box.width * k)); o.height = Math.max(2, Math.round(box.height * k));
    const g = o.getContext('2d', { willReadFrequently: true });
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, o.width, o.height);
    lay(g, box, k, true);
    return { w: o.width, data: g.getImageData(0, 0, o.width, o.height).data };
  }
  /** `whole`: with all of a field of the Waves that is still forming, for a still that nobody waits for. What stands in sight for a moment is laid as it is: all its steps in one picture were up to half a second of an M4. */
  function lay(g, box, k, whole = false) {
    const preScene = flushSlide(false);
    ensureGeoFresh();
    if (paneBridge.stale) { paneBridge.stale = false; paneBuild(false, true); }
    drawAtRest(preScene, stage2.getBoundingClientRect(), density(), whole);
    layCanvases(g, box, k, canvasesInOrder());
  }
  function layCanvases(g, box, k, canvases) {
    for (const c of canvases) {
      const r = c.getBoundingClientRect();
      try { g.drawImage(c, (r.left - box.left) * k, (r.top - box.top) * k, r.width * k, r.height * k); } catch { /* a canvas that cannot be read */ }
    }
  }
  function layOver(g, box, k) {
    const over = canvasesInOrder().filter((c) => !c.matches('.fluid-gl, .waves-gl, .fields-gl'));
    if (disc.marksOver()) disc.redrawGL();
    // (they may be on their way up still: page.css, comes-up)
    for (const c of over) { g.globalAlpha = Number(getComputedStyle(c).opacity); layCanvases(g, box, k, [c]); }
    g.globalAlpha = 1;
  }

  /** The pane's canvases hold the picture of now, whole: its names where they belong, no motion in it, all its detail. */
  function drawAtRest(preScene, box, k, whole) {
    if (fluid.isAwaited?.()) return;                                            // (what stood before is the picture until the fluid that was put on has one: fluid-loop.js, arrive)
    if (paneBridge.on) { try { pane.draw(); } catch { /* as it stands */ } }
    if (!isFluidBare() && disc.namesPending()) { disc.settleNames(); page.pane.dirty2 = true; }
    if (resetLodGov()) page.pane.dirty2 = true;
    fluid.stepForShot(box, k, whole);
    if (page.pane.dirty2 || preScene || last.blurred || last.reproj || last.dark !== isDark() || (fluidy() && fluid.getOverlayDirty())) {
      // (a Surface that wears the print takes it from the loop's own picture, and has none yet where one was due: it stood bare for good)
      page.pane.dirty2 &&= page.print.torusMode === 'paint'; fluid.setOverlayDirty(false);
      if (isFluidBare()) draw2BareFluid(); else draw2(preScene, null);
      if (!isFluidBare() && !fluidy()) pageFidelity.sampleNonFluidFidelity();
      last.blurred = false;
      last.reproj = false;
    } else if (!paneBridge.on && (!fluidy() || disc.marksOver())) { disc.redrawGL(); }
    lodGov.justRestored = false;
    fstate.drewNonFluid2 = false;
  }

  function canvasesInOrder() {
    return [...stage2.querySelectorAll('canvas')]
      .filter((c) => !(getComputedStyle(c).visibility === 'hidden' || getComputedStyle(c).display === 'none' || !c.width || !c.height))
      .map((c, idx) => ({ c, idx, z: Number(getComputedStyle(c).zIndex) || 0 }))
      .sort((a, b) => (a.z - b.z) || (a.idx - b.idx))
      .map(({ c }) => c);
  }

  return { shot, lay, layOver };
}
