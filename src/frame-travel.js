// frame-travel.js — How far the picture went since the last frame that was measured: the camera's step and what it came to on the screen, the disc
// that the picture ends at, the zoom and the turn in it, and the rhythm of a drag.

import { computeCameraFidelityMotion, chartDiscMask, isVastBall, asideIn, seenBehind } from './fidelity.js';
import { evenSides } from './fidelity-math.js';
import { chartGeom } from './chart.js';
import { euclidSubtype } from './euclid-chart.js';
import { roundRim } from './chart-kinds.js';

/** Four steps of a frame, each finding what page-fidelity.js's record lists under its name. */
export function createFrameTravel({ page, meter, tell, activeChart, isRosette, getSkipLog }) {
  const { fidelity, noteDragCadenceFrame } = meter;

  let lastZoom = 1, lastAside = null;
  /** How far the picture went since the last frame that was measured. A jump of the labels on the way is the page's fault, and told. */
  function measureCamera(f) {
    const { t, m, disc, box, fidSnap, patZoom, activeDraw, isFluidNow, shown2Now, slidingNow } = f;
    if (!isFluidNow && !activeDraw) return;
    // (where the picture stands in its pane, and stood: a zoom moves it, and a hand that takes the whole of it along, place-hand.js. Where the page itself has set it that is no travel)
    const aside = asideIn(disc), prevAside = f.fstate?.zoomChanged ? lastAside : aside;
    lastAside = disc.deep?.() ? null : aside;               // (past 16 times a picture has no middle that goes along with it)
    const cameraStep = {
      kind: m ? m.kind : 'H', chart: activeChart(),
      W: box?.width > 0 ? box.width : 800, H: box?.height > 0 ? box.height : 600,
      Rpx: disc.Rpx?.() || 0, fitW: disc.fitW?.(), scaleE: disc.scaleE, zoom: patZoom || 1, prevZoom: lastZoom || 1,
      deep: m?.kind === 'H' ? (disc.deep?.() || null) : null,
      dtSec: f.dtSec, uhpAngle: page.view.uhpAngle, frameAccH: fidSnap.H, frameAccE: fidSnap.E,
      sphereView: m?.kind === 'S' ? m.st?.view : null, prevSphereView: fidSnap.prevSphereView,
      peircePan: m?.kind === 'S' ? m.st?.peircePan : null, prevPeircePan: fidSnap.prevPeircePan,
      riemannView: page.view.riemannView, prevRiemannView: fidSnap.prevRiemannView, ballAt: disc.cx ? [disc.cx(), disc.cy()] : null,
      ringY: m?.st?.view?.[5] || 0,
      euclidSubtype: m ? (euclidSubtype(m) || 'wallpaper') : 'wallpaper', cellScale: disc.cellScale,
      hadSlide: slidingNow, slideDelta: fidSnap.slideDelta, aside, prevAside,
    };
    const camMotion = computeCameraFidelityMotion(cameraStep);
    const jump = disc.takeLabelJump?.(camMotion.speedPx);
    if (jump && shown2Now && activeDraw && !slidingNow) fidelity.noteLabelJump({ ...jump, t });
    f.cameraStep = cameraStep; f.camMotion = camMotion; f.stepPx = Math.max(camMotion.flowPx, camMotion.zoomPx);
  }

  const sidesS = { of: '', even: null };
  /** The sides of the pane that the middle of its picture is held against (fidelity-math.js, evenSides), by the chart, the pane and the zoom. */
  function sidesOf(chart, W, H, zoom) {
    const of = [chart, W, H, zoom].join();
    if (of !== sidesS.of) { sidesS.of = of; sidesS.even = evenSides(chartGeom(chart, W, H, 0, zoom), W, H); }
    return sidesS.even;
  }

  /** The chart the picture is in, and the disc it ends at: the camera's own, or a resting picture's worked out here. */
  function readChart(f) {
    const { m, disc, box, camMotion, shown2Now } = f;
    const chartNow = activeChart();
    const isHyperbolicDisc = Boolean(m?.kind === 'H' && chartNow === 'disc');
    const isUhPlane = Boolean(m?.kind === 'H' && chartNow === 'uhp');
    const isRound = roundRim(m?.kind, chartNow);
    // (such a view ends at no circle; nor does Riemann's sphere, far in)
    const step = f.cameraStep, isDeep = Boolean(m?.kind === 'H' ? disc.deep?.() : camMotion && isVastBall(step.kind, step.chart, step.Rpx, step.W, step.H));
    let discMask = camMotion ? camMotion.discMask : null;
    if (f.exposedSteps && camMotion) discMask = seenBehind(discMask, camMotion.wentUv.map((v) => 0.5 * f.exposedSteps * v));
    if (!discMask && shown2Now) {
      const probeBox = box || disc.rect(), effRpx = disc.Rpx?.() || 0;
      discMask = !isDeep && effRpx > 0
        ? chartDiscMask(m?.kind, chartNow, effRpx, probeBox?.width > 0 ? probeBox.width : 800, probeBox?.height > 0 ? probeBox.height : 600, disc.fitW?.(), asideIn(disc))
        : null;
    }
    // (past 16 times a chart shows all of the pane alike, and a round one's middle is held against all that there is of its sides)
    f.evenSides = m?.kind === 'H' && !isDeep && !isRound && box?.width > 0 && box.height > 0 ? sidesOf(chartNow, box.width, box.height, f.patZoom || 1) : null;
    f.chartNow = chartNow; f.isHyperbolicDisc = isHyperbolicDisc; f.isUhPlane = isUhPlane; f.discMask = discMask; f.isDeep = isDeep;
    f.isCircularOrRosette = isRound || (shown2Now && isRosette(m));
  }

  let lastFidZoomAt = -1e9, prevNonFluidZooming = false;
  /** What of the frame's motion was a zoom, and all of it as one step in px: that of the picture in sight, the Pattern's own or what lies open on the stage (f.slid). */
  function measureTravel(f) {
    const { t, fstate, camMotion, stepPx, fidSnap, isFluidNow, shown2Now, slid } = f;
    const zoomActiveGlobal = !!(fstate.zoomChanged || (camMotion && Math.abs((camMotion.zoomRatio || 1) - 1) > 1e-3));
    const nonFluidZoomSettled = prevNonFluidZooming && !zoomActiveGlobal;
    prevNonFluidZooming = !isFluidNow && zoomActiveGlobal;
    if (zoomActiveGlobal) lastFidZoomAt = t;
    const fidZoomingNow = !!(zoomActiveGlobal || (t - lastFidZoomAt) < 160);
    const turnPx = slid ? 0 : camMotion?.turnPx || 0;
    const stepPxCombined = slid ? slid.stepPx : Math.max(stepPx, Math.abs(turnPx));
    if ((shown2Now || slid) && (fstate.didMove || fstate.zoomChanged)) {
      // Play can turn a rosette under a fixed Riemann sphere. The view's
      // rotation alone then has zero travel, but the Euclidean step turned.
      getSkipLog()?.noteCameraFrame(stepPxCombined, slid ? 0 : fidSnap.E?.[1]);
    }
    f.zoomActiveGlobal = zoomActiveGlobal; f.nonFluidZoomSettled = nonFluidZoomSettled; f.fidZoomingNow = fidZoomingNow;
    f.turnPx = turnPx; f.stepPxCombined = stepPxCombined; f.wheelActiveNow = (t - page.hand.lastWheelAt) < 220;
  }

  /** The rhythm of a drag, a wheel or a coast: a frame whose step jerks or stalls between its neighbours. */
  function sampleDrag(f) {
    const { t, dtMs, disc, playCtrl, fstate, box, camMotion, activeDraw, shown2Now, slid, holdingNow, slidingNow, zoomActiveGlobal, turnPx, stepPxCombined, wheelActiveNow } = f;
    const moving = !!(fstate.didMove || zoomActiveGlobal), wheelKind = disc.wheelKind?.() || '', popsBefore = fidelity.pops();
    const dragCadRes = fidelity.sampleDragCadence({
      drew: !!(activeDraw && (shown2Now || slid)),
      // (a swipe that comes to the wall of what lies open is stopped dead there, and goes on: that is where its rhythm ends, and no break of it)
      holding: holdingNow, moving, wheeling: wheelActiveNow && !f.walled, wheelKind,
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
