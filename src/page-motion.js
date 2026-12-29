// page-motion.js — what moved in a frame: where the view stood, and the motion that the shutter is opened to.
//
//   snapshotCamera()      where the sphere's view, the slide of its sheet and Riemann's sphere stand now
//   sphereMoved(m)        have the sphere's view or Peirce's pan gone anywhere since the frame began?
//   buildFrameMotion(p)   the picture's motion over the frame p, by the way the camera went in it (camera-accumulator.js):
//                         a turn of the sphere, a generator of the plane's motions; null where nothing moved
//   zoomFrameMotion(p)    that motion for what lies over a picture that was zoomed: how long the shutter is open, if nothing else moved
//   planeMotion()         how the plane of the pattern itself went in the frame, as a motion of it (three-planes.js): for the edges that lie over it at the end of Unfold (torus-print.js)

import { asBall } from './chart-kinds.js';
import { isSheetChart, sheetStep } from './sphere-chart.js';
import { genLog, genIsZero, buildPlaneLattice, eLog, eIsId } from './vendor/motion/motion-60hz.js';
import { modelOf } from './flat.js';
import { modelOfEuclid } from './euclid-model.js';
import { sphereDeltaOmega } from './sphere-shutter.js';
import { turnFrom } from './ball-near.js';
import { planeSublatticeVectors } from './plane-sublattice.js';
import { psuToSO21 } from './vendor/psu.js';
import { mul3, transpose3 } from './gl-math.js';
import { I3 } from './hyp.js';

/** Riemann's sphere turned from the view `was` to `now`, a second (as sphereDeltaOmega says it of a round surface); null where its edge, Rpx px from its middle, went no ten-thousandth of a px. (A drag of a px turns a ball that is zoomed in on by less than a thousand-millionth.) */
function ballOmega(was, now, stepSec, Rpx) {
  const w = was && now && was !== now && stepSec > 1e-6 ? turnFrom(was, now) : null, angle = w ? Math.hypot(...w) : 0;
  return angle * Rpx > 1e-4 ? { wx: w[0] / stepSec, wy: w[1] / stepSec, wz: w[2] / stepSec, radPerSec: angle / stepSec } : null;
}
/** A vector of the pattern's lattice as the pane shows it: turned by the view V, in the scale of the plane. */
const onPane = (V, scE, lv) => [scE * (V[0] * lv[0] + V[1] * lv[1]), scE * (V[3] * lv[0] + V[4] * lv[1])];

export function createPageMotion({ page, activeEuclidChart, getSphereChart, motionPacer, disc, camAcc }) {
  function snapshotCamera() {
    const m = page.view.m;
    const ec = m && m.kind === 'E' ? activeEuclidChart() : '';
    return {
      sphereView: m && m.kind === 'S' && m.st && m.st.view ? m.st.view : null,
      peircePan: m && m.kind === 'S' && isSheetChart(getSphereChart()) && m.st && m.st.peircePan ? m.st.peircePan : null,
      riemannView: m && m.kind === 'E' && asBall(ec) ? page.view.riemannView : null,
    };
  }

  function sphereMoved(m) {
    const fr = camAcc.frame;
    return !!(
      (fr.prevSphereView && m.kind === 'S' && m.st && m.st.view && (
        Math.abs(m.st.view[0] - fr.prevSphereView[0]) +
        Math.abs(m.st.view[1] - fr.prevSphereView[1]) +
        Math.abs(m.st.view[2] - fr.prevSphereView[2]) +
        Math.abs(m.st.view[4] - fr.prevSphereView[4]) +
        Math.abs(m.st.view[8] - fr.prevSphereView[8]) > 1e-8
      )) ||
      (fr.prevPeircePan && m.kind === 'S' && m.st && m.st.peircePan && (
        Math.abs(m.st.peircePan[0] - fr.prevPeircePan[0]) + Math.abs(m.st.peircePan[1] - fr.prevPeircePan[1]) > 1e-8
      ))
    );
  }

  function buildFrameMotion(p) {
    if (!p || !(p.openSec > 0) || !(p.stepSec > 1e-6)) return null;
    const cfg = motionPacer.getConfig();
    if (cfg.shutter <= 0) return null;
    const m = page.view.m;
    const fr = camAcc.frame;
    if (m.kind === 'S') {
      const omega = fr.prevSphereView && m.st && m.st.view ? sphereDeltaOmega(fr.prevSphereView, m.st.view, p.stepSec) : null;
      let peirceVel = null;
      if (isSheetChart(getSphereChart()) && fr.prevPeircePan && m.st && m.st.peircePan) {
        const [dx, dy] = sheetStep(getSphereChart(), fr.prevPeircePan, m.st.peircePan);
        if (Math.hypot(dx, dy) > 1e-7) peirceVel = [dx / p.stepSec, dy / p.stepSec];
      }
      if (!omega && !peirceVel) return null;
      return { kind: 'S', omega, peirceVel, open: p.openSec, step: p.stepSec, shutter: cfg.shutter, frameT: p.frameT, gate: cfg.gate, taps: p.taps, tent: true };
    }
    if (m.kind === 'H') {
      // (past 16 times a unit has so many px that a slide of all the window is a thousand-millionth of one: there it is none that takes nothing by a ten-thousandth of a px)
      const moved = Math.abs(fr.H[1]) + Math.abs(fr.H[2]) + Math.abs(fr.H[3]), deep = disc.deep?.();
      if (deep ? !(moved * deep.scalePx > 1e-4) : moved < 1e-12) return null;
      const X = genLog(fr.H, p.stepSec);
      if (!deep && genIsZero(X)) return null;
      return { kind: 'H', X, open: p.openSec, step: p.stepSec, shutter: cfg.shutter, frameT: p.frameT, gate: cfg.gate, taps: p.taps, tent: true };
    }
    if (m.kind === 'E') {
      // (on Riemann's sphere Play's slide and the hand turn the sphere's view and leave the plane where it was: that
      // turn is the frame's motion there, e-chart-motion.js; until Mon 14 Dec 2026 such a frame had none, n-1214-204840)
      const omega = asBall(activeEuclidChart()) ? ballOmega(fr.prevRiemannView, page.view.riemannView, p.stepSec, disc.euclidGeom().Rpx) : null;
      const still = eIsId(fr.E) || (Math.abs(fr.E[1]) < 1e-9 && Math.hypot(fr.E[2], fr.E[3]) < 1e-9);
      if (still && !omega) return null;
      const fm = m.euclid ? modelOfEuclid(m.st) : modelOf(m.st);
      if (!fm || (!fm.v1 && !fm.rosette)) return null;
      const X = still ? { k: 0, br: 0, bi: 0 } : eLog(fr.E, p.stepSec);
      if (activeEuclidChart() === 'ring') {
        const Ge = disc.euclidGeom ? disc.euclidGeom() : null;
        const rk = Ge && Ge.ringKappa > 0 ? Ge.ringKappa : 0;
        if (!(rk > 0) || !(Math.abs(X.br) > 1e-9)) return null;
        return { kind: 'E', X: { k: -0.5 * X.br / rk, br: 0, bi: 0 }, open: p.openSec, step: p.stepSec, shutter: cfg.shutter, frameT: p.frameT, gate: cfg.gate, taps: p.taps, lattice: null, tent: true };
      }
      const V = m.st.view, scE = disc.scaleE;
      const [lv1, lv2] = planeSublatticeVectors(m, fm, page.print.kind);
      const lattice = (fm.rosette || !lv1) ? null : buildPlaneLattice(onPane(V, scE, lv1), lv2 ? onPane(V, scE, lv2) : null);
      return { kind: 'E', X, omega, open: p.openSec, step: p.stepSec, shutter: cfg.shutter, frameT: p.frameT, gate: cfg.gate, taps: p.taps, lattice, tent: true };
    }
    return null;
  }

  function zoomFrameMotion(p) {
    const { shutter } = motionPacer.getConfig();
    return buildFrameMotion(p) || (shutter > 0 && p.openSec > 0 && p.stepSec > 1e-6 ? { kind: page.view.m.kind, open: p.openSec, step: p.stepSec, shutter, frameT: p.frameT } : null);
  }

  function planeMotion() {
    const m = page.view.m, { H, E: [c, s, x, y], prevSphereView } = camAcc.frame;
    return m.kind === 'H' ? psuToSO21(H) : m.kind === 'E' ? [c, -s, x, s, c, y, 0, 0, 1] : prevSphereView ? mul3(m.st.view, transpose3(prevSphereView)) : I3;
  }

  return { snapshotCamera, sphereMoved, buildFrameMotion, zoomFrameMotion, planeMotion };
}
