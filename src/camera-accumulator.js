// camera-accumulator.js — how far the camera has gone: in the frame that is being drawn, and in the window that the
// meters look at. page-camera.js adds each move to it, once; the frame's exposure and the meters read it.

import { eI, eMul, so21StepToPSU } from './vendor/motion/motion-60hz.js';
import { psuI, psuInv, psuMul } from './vendor/psu.js';

/**
 * Unified per-frame and per-fidelity-window camera-delta accumulator.
 * Keeps `inTick` frame deltas and continuous fidelity deltas in sync from a single mutation point.
 */
export function createCameraAccumulator() {
  const mkSlot = () => ({
    H: psuI(),
    E: eI(),
    prevSphereView: null,
    prevPeircePan: null,
    prevRiemannView: null,
    slideDelta: 0,
    zoomLogDelta: 0, zoomDx: 0, zoomDy: 0,
  });
  const frame = mkSlot();
  const fid = mkSlot();
  let pendingSlideDelta = 0, pendingPan = false;

  /** Where the view stands, for the slot: what a sphere's travel is measured from (a plane's is summed from its pans). */
  const keepView = (slot, snap) => {
    slot.prevSphereView = snap && snap.sphereView ? snap.sphereView.slice() : null;
    slot.prevPeircePan = snap && snap.peircePan ? [snap.peircePan[0], snap.peircePan[1]] : null;
    slot.prevRiemannView = snap && snap.riemannView ? snap.riemannView.slice() : null;
  };
  const resetSlot = (slot, snap = null) => {
    slot.H = psuI();
    slot.E = eI();
    keepView(slot, snap);
    slot.slideDelta = 0;
    slot.zoomLogDelta = 0;
    slot.zoomDx = slot.zoomDy = 0;
  };

  return {
    frame,
    fid,
    // A pointer lift finishes a drag or pinch between draws. Save the
    // pose once, before any part of the final pan, zoom or turn.
    beforePan(snap) {
      if (!pendingPan) resetSlot(frame, snap);
      pendingPan = true;
    },
    addH(gS, inTick) {
      if (inTick || pendingPan) frame.H = psuMul(gS, frame.H);
      fid.H = psuMul(gS, fid.H);
    },
    addE(mat, inTick) {
      if (inTick || pendingPan) frame.E = eMul(mat, frame.E);
      fid.E = eMul(mat, fid.E);
    },
    /** A zoom, and how far it took the chart's middle; or, past 16 times (`deep`), how far what stands in the pane's middle has come with it: of an earlier zoom of this frame that has only a part in what is there now. */
    addZoom(logDelta, dx = 0, dy = 0, deep = false) {
      // The meter measures zoom independently from the displayed radii.
      const part = deep ? Math.exp(-frame.zoomLogDelta) : 1;
      frame.zoomLogDelta += logDelta;
      frame.zoomDx += part * dx;
      frame.zoomDy += part * dy;
    },
    /**
     * A hand's zoom goes through 16 times: from here on it is told by the pane's middle, or again by the chart's, which stands (x, y) px from the one that it was told by. What this frame's zooms have made so far is told by that too
     * (`kept`: 0 where nothing of it holds, for a straight chart is zoomed about a middle of its own).
     * → that zoom as it was told: { by, in logarithm, x, y: the place that it left where it was, px from the middle }
     */
    passZoom(x, y, kept = 1) {
      const by = frame.zoomLogDelta, grown = -Math.expm1(-by), was = { by, x: grown ? -frame.zoomDx / grown : 0, y: grown ? -frame.zoomDy / grown : 0 };
      frame.zoomDx = kept * frame.zoomDx + grown * x;
      frame.zoomDy = kept * frame.zoomDy + grown * y;
      return was;
    },
    /**
     * The hyperbolic picture is told from another frame from now on, to which the motion S takes the places of the one before: what it has moved so far is told in that. (Past 16 times each step of a zoom takes the frame along.)
     * null: it is another kind of place there, and what it has moved is no more told of.
     */
    reframe(S) {
      const g = S && so21StepToPSU(S);
      for (const slot of [frame, fid]) if (slot.H[1] || slot.H[2] || slot.H[3]) slot.H = g ? psuMul(psuMul(g, slot.H), psuInv(g)) : psuI();
    },
    /** The page has set the zoom by itself, and the picture came by no way. */
    leapt() { frame.zoomLogDelta = frame.zoomDx = frame.zoomDy = 0; frame.H = psuI(); },
    addSlide(sd) {
      pendingSlideDelta += sd;
      fid.slideDelta += sd;
    },
    beginFrame(snap) {
      const started = pendingPan;
      if (!started) resetSlot(frame, snap);
      pendingPan = false;
      frame.slideDelta = pendingSlideDelta;
      pendingSlideDelta = 0;
      return started;
    },
    /** Draw as if the camera had stood still in this frame: a picture that is seen from a place of its own, whatever the view does (torus-print.js, through). */
    stood(draw) {
      const was = { ...frame };
      resetSlot(frame);
      try { return draw(); } finally { Object.assign(frame, was); }
    },
    resetFidelity(snap = null) {
      resetSlot(fid, snap);
    },
    // A view that something set while nothing moved the picture (an address opened, another surface, a chart's own
    // first view) is not travel: the meter's last view follows it. Left where it was, the whole jump was charged to
    // the first frame of the next motion, as one ghost of hundreds of pixels (tools/draw-sweep.mjs found it on the
    // sphere, whose travel is measured between two views; a plane's is summed from its pans and never had it).
    atRest(snap) {
      if (pendingPan) return;
      keepView(fid, snap);
    },
    resetAll() {
      resetSlot(frame, null);
      resetSlot(fid, null);
      pendingPan = false;
      pendingSlideDelta = 0;
    },
  };
}
