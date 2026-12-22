// frame-travel.js — How far the picture went since the last frame that was measured: the camera's step and what it came to on the screen, the disc
// that the picture ends at, the zoom and the turn in it, and the rhythm of a drag.

import { computeCameraFidelityMotion, discMaskFor } from './fidelity.js';
import { euclidSubtype } from './euclid-chart.js';
import { isRadialChart } from './radial-chart.js';
import { isSphereDiscChart } from './sphere-chart.js';

/** Four steps of a frame, each finding what page-fidelity.js's record lists under its name. */
export function createFrameTravel({ page, meter, tell, activeChart, isRosette, getSkipLog }) {
  const { fidelity, noteDragCadenceFrame } = meter;

  let lastZoom = 1;
  /** How far the picture went since the last frame that was measured. A jump of the labels on the way is the page's fault, and told. */
  function measureCamera(f) {
    const { t, m, disc, box, fidSnap, patZoom, activeDraw, isFluidNow, shown2Now, slidingNow } = f;
    if (!isFluidNow && !activeDraw) return;
    const cameraStep = {
      kind: m ? m.kind : 'H', chart: activeChart(),
      W: box?.width > 0 ? box.width : 800, H: box?.height > 0 ? box.height : 600,
      Rpx: disc.Rpx?.() || 0, fitW: disc.fitW?.(), scaleE: disc.scaleE, zoom: patZoom || 1, prevZoom: lastZoom || 1,
      deep: m?.kind === 'H' ? (disc.deep?.() || null) : null,
      dtSec: f.dtSec, uhpAngle: page.view.uhpAngle, frameAccH: fidSnap.H, frameAccE: fidSnap.E,
      sphereView: m?.kind === 'S' ? m.st?.view : null, prevSphereView: fidSnap.prevSphereView,
      peircePan: m?.kind === 'S' ? m.st?.peircePan : null, prevPeircePan: fidSnap.prevPeircePan,
      riemannView: page.view.riemannView, prevRiemannView: fidSnap.prevRiemannView,
      ringY: m?.st?.view?.[5] || 0,
      euclidSubtype: m ? (euclidSubtype(m) || 'wallpaper') : 'wallpaper', cellScale: disc.cellScale,
      hadSlide: slidingNow, slideDelta: fidSnap.slideDelta,
    };
    const camMotion = computeCameraFidelityMotion(cameraStep);
    const jump = disc.takeLabelJump?.(camMotion.speedPx);
    if (jump && shown2Now && activeDraw && !slidingNow) fidelity.noteLabelJump({ ...jump, t });
    f.cameraStep = cameraStep; f.camMotion = camMotion; f.stepPx = Math.max(camMotion.flowPx, camMotion.zoomPx);
  }

  /** The chart the picture is in, and the disc it ends at: the camera's own, or a resting picture's worked out here. */
  function readChart(f) {
    const { m, disc, box, camMotion, shown2Now } = f;
    const chartNow = activeChart();
    const isHyperbolicDisc = Boolean(m?.kind === 'H' && chartNow === 'disc');
    const isUhPlane = Boolean(m?.kind === 'H' && chartNow === 'uhp');
    const isRound = Boolean(m && ((m.kind === 'H' && (chartNow === 'disc' || chartNow === 'klein' || isRadialChart(chartNow)))
      || (m.kind === 'S' && isSphereDiscChart(chartNow)) || (m.kind === 'E' && (chartNow === 'riemann' || chartNow === 'proj'))));
    let discMask = camMotion ? camMotion.discMask : null;
    if (!discMask && shown2Now) {
      const probeBox = box || disc.rect(), effRpx = disc.Rpx?.() || 0;
      // (a deep view of the hyperbolic plane has no rim)
      discMask = (!(m?.kind === 'H' && disc.deep?.()) && isRound && effRpx > 0)
        ? discMaskFor(effRpx, probeBox?.width > 0 ? probeBox.width : 800, probeBox?.height > 0 ? probeBox.height : 600,
          (m.kind === 'S' || chartNow === 'riemann') ? 0.5 : 1.0, disc.fitW?.())
        : null;
    }
    f.chartNow = chartNow; f.isHyperbolicDisc = isHyperbolicDisc; f.isUhPlane = isUhPlane; f.discMask = discMask;
    f.isCircularOrRosette = isRound || (shown2Now && isRosette(m));
  }

  let lastFidZoomAt = -1e9, prevNonFluidZooming = false;
  /** What of the frame's motion was a zoom, and all of it as one step in px. */
  function measureTravel(f) {
    const { t, fstate, camMotion, stepPx, fidSnap, isFluidNow, shown2Now } = f;
    const zoomActiveGlobal = !!(fstate.zoomChanged || (camMotion && Math.abs((camMotion.zoomRatio || 1) - 1) > 1e-3));
    const nonFluidZoomSettled = prevNonFluidZooming && !zoomActiveGlobal;
    prevNonFluidZooming = !isFluidNow && zoomActiveGlobal;
    if (zoomActiveGlobal) lastFidZoomAt = t;
    const fidZoomingNow = !!(zoomActiveGlobal || (t - lastFidZoomAt) < 160);
    const turnPx = camMotion?.turnPx || 0;
    const stepPxCombined = Math.max(stepPx, Math.abs(turnPx));
    if (shown2Now && (fstate.didMove || fstate.zoomChanged)) {
      // Play can turn a rosette under a fixed Riemann sphere. The view's
      // rotation alone then has zero travel, but the Euclidean step turned.
      getSkipLog()?.noteCameraFrame(stepPxCombined, fidSnap.E?.[1]);
    }
    f.zoomActiveGlobal = zoomActiveGlobal; f.nonFluidZoomSettled = nonFluidZoomSettled; f.fidZoomingNow = fidZoomingNow;
    f.turnPx = turnPx; f.stepPxCombined = stepPxCombined; f.wheelActiveNow = (t - page.hand.lastWheelAt) < 220;
  }

  /** The rhythm of a drag, a wheel or a coast: a frame whose step jerks or stalls between its neighbours. */
  function sampleDrag(f) {
    const { t, dtMs, disc, playCtrl, fstate, box, camMotion, activeDraw, shown2Now, holdingNow, slidingNow, zoomActiveGlobal, turnPx, stepPxCombined, wheelActiveNow } = f;
    const moving = !!(fstate.didMove || zoomActiveGlobal), wheelKind = disc.wheelKind?.() || '', popsBefore = fidelity.pops();
    const dragCadRes = fidelity.sampleDragCadence({
      drew: !!(activeDraw && shown2Now),
      holding: holdingNow, moving, wheeling: wheelActiveNow, wheelKind,
      playing: playCtrl.getPlay()?.kind === 'go', coasting: !!(disc.moving() && !holdingNow),
      sliding: slidingNow, zooming: zoomActiveGlobal,
      stepPx: stepPxCombined, turnPx,
      dxPx: (camMotion?.shiftUv?.[0] || 0) * (box?.width || 0),
      dyPx: (camMotion?.shiftUv?.[1] || 0) * (box?.height || 0),
      dtMs, t,
    });
    if (fidelity.pops() > popsBefore) tell.pop();
    noteDragCadenceFrame(t, {
      holding: holdingNow, moving, drew: !!activeDraw, stepPx: camMotion ? stepPxCombined : null,
      jerk: !!dragCadRes?.jerk, stall: dragCadRes?.stall,
    });
  }

  return { measureCamera, readChart, measureTravel, sampleDrag, setZoom: (z = 1) => { lastZoom = z; } };
}
