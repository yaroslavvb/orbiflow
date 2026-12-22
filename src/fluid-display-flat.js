// fluid-display-flat.js — a frame of the fluid on a flat surface, in the plane or in a chart of it.

import { defaultRiemannView, unprojectEuclid, euclidScaleAt } from './euclid-chart.js';
import { flag } from './flags.js';
import { fluidDarkMode } from './fluid-shaders-common.js';
import { CHILD_PPT_THRESHOLD, computeViewportPptGrid, softFlowPlan } from './fluid-quality.js';
import { eLog, eMaxTravelPx, buildPlaneLattice } from './vendor/motion/motion-60hz.js';
import { FLOW_MAX_TAPS } from './chain-gl-shaders.js';
import { resolveBlurPlan, TAP_PITCH_PX, fillPlaneTapMats } from './chain-gl-geom.js';
import * as plan from './plan-fluid-render.js';
import { planeStood, sheetTurn, sheetZMin, sheetSpanRim, sheetReach, sheetLayout, sheetShutterTaps, SHEET_MAX_TURN, SHEET_MIN_RADIUS_PX } from './riemann-sheet.js';
import { IDENTITY_MAT3, setMeshUniforms, bindEuclidChartUniforms } from './fluid-display-uniforms.js';
import { stepChildLifecycle, showTurnFilm, applyChildStep, isChildActiveNow } from './fluid-display-child.js';
import { shockForceSyncNow, beginTwoDBloomScene } from './fluid-display-scene.js';
import { setMipFilter, prepareLinMip, bindLinMipUniforms } from './fluid-display-mip.js';
import { shutterStepOf, frameShutStep, softEndOf, bindTapLight } from './fluid-display-exposure.js';
import { ensureEuclidChartShutP, warmRiemUpsampler, ensureRiemFastFbo, euclidChartTravelPx } from './fluid-display-chart-shut.js';
import { ensureRiemannSheetP, ensureRiemannSheetFbo, releaseRiemannSheet, sheetTurnOut, sheetStepMat, sheetStrideMat, sheetShutterTapsOut, sheetReachOut, sheetGrowOut, sheetStep, zoomReach, sheetLayoutOut } from './fluid-riemann-sheet-gl.js';
import { setFidelityOut } from './fluid-display-metrics.js';

const planeJitStep = new Float64Array(4);   // (the plane pass's uJitStep, as fillPlaneTapMats leaves it)

// A plane step moves a point p by the velocity b + 2 k J p, where J is
// a quarter turn. Average the dot product across the viewport in CSS
// pixels. About its centre the cross terms vanish and the mean squared
// radius is (W² + H²)/12. This also covers a ring rotating in the plane.
function trackPlaneTravel(ctx, frame, X) {
  const { W, H, cx, cy, scaleE, euclidChartId, stepBeforePx } = frame;
  const omega = 2 * X.k;
  const x = scaleE * X.br - omega * (cy - H / 2);
  const y = scaleE * X.bi + omega * (W / 2 - cx);
  const spin = omega * Math.sqrt((W * W + H * H) / 12);
  const p = ctx.lastPlaneFlow;
  let along = 0;
  if (stepBeforePx > 0 && p.at === ctx.renderCount - 1 && p.domain === ctx.domainSeq && p.chart === euclidChartId) {
    const dot = x * p.x + y * p.y + spin * p.spin;
    if (dot > 0) {
      const scale = Math.sqrt((x * x + y * y + spin * spin) * (p.x * p.x + p.y * p.y + p.spin * p.spin));
      const alignment = dot / scale;
      if (alignment > 1e-12) along = alignment >= 1 - 1e-12 ? stepBeforePx : alignment * stepBeforePx;
    }
  }
  p.at = ctx.renderCount;
  p.domain = ctx.domainSeq;
  p.chart = euclidChartId;
  p.x = x; p.y = y; p.spin = spin;
  return along;
}

// (what the flat picture's levers read, filled before each call)
const flatLowTierS = { stepRateKnob: undefined, perfGovernor: undefined, useBilinear: 0 };
const euclidChildEnterS = {
  euclidChartId: 0, CHILD_PPT_THRESHOLD, ringOffscreen: false, zoom: 1, currentDomain: null, wantSpan: 0, eMax: 0, parentGridE: null, lowTierE: false,
};
const euclidChildEnterOut = { canChildE: false, canStayChildE: false, wantChildE: false };
const flatFlowBudgetS = { currentDomain: null, flowXE: null, tapCap: 0, tierR: 0, displayFilterKnob: undefined, lowTierE: false };
const flatFlowBudgetOut = { rosetteTouchSpin: false, kTaps: 0, isTouch: false };
const flatFlowTapsS = { tentTravelE: 0, fastTouchShut: false, rosetteTouchSpin: false, FLOW_MAX_TAPS, planE: null, currentDomain: null, flowTravelE: 0 };
const flatFlowTapsOut = { n1: 0, n2: 0, useJitE: false, few: false };
const chartShutterTapsS = { tapCap: 0, tierR: 0, displayFilterKnob: undefined, lowTierE: false, warm: false, nTaps: 0, chartTravelPx: 0, stepPx: 0 };
const chartShutterTapsOut = { cTaps: 0, cNoJit: false };
export function renderEuclideanBranch(ctx, frame, out) {
  const {
    args, W, H, wPx, hPx, cx, cy, Rpx, curDpr, scaleE, chart, zoom, Ge, euclidChartId, subtypeE,
    picToDom, dark, before, useBilinear, zooming, shut, nTaps, shutOpen, turnVal, shutFilter,
  } = frame;
  const gl = ctx.gl;
  const currentDomain = ctx.currentDomain;
  const { prevRenderInfo } = ctx;
  const activeMovingTouch = ctx.activeMovingTouch;
  const simTime = ctx.simTime;
  const DYE_RES = ctx.DYE_RES;

  const Vi = (picToDom && picToDom.Vi) || IDENTITY_MAT3;
  const eLow = flatLowTierS;
  eLow.stepRateKnob = ctx.readKnob('fluid.stepRate'); eLow.perfGovernor = flag('perf.governor'); eLow.useBilinear = useBilinear;
  const lowTierE = plan.flatLowTier(ctx.dev, eLow);
  const eMax = Math.max(
    Math.hypot(currentDomain.e1[0], currentDomain.e1[1]),
    Math.hypot(currentDomain.e2[0], currentDomain.e2[1])
  );
  let camX = Vi[2];
  let camY = Vi[5];
  let wantSpan;
  if (euclidChartId === 3) {
    // A turn still spans the whole strip when magnified. Keep one full
    // dye period and the full strip height in the child, fixed to the ink.
    // Even at the 3% snap hysteresis limit, both fit inside its inner 85%.
    camX = camY = 0;
    wantSpan = 1.25 * eMax;
  } else if (euclidChartId === 2 && Ge) {
    const wMax = 1.5 * (Ge.stereoR || 2.1);
    const parentDx = eMax / Math.max(64, DYE_RES);
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, maxSc = 0, cnt = 0;
    for (let iy = 0; iy < 5; iy++) {
      const sy = ((iy + 0.5) / 5) * H;
      for (let ix = 0; ix < 5; ix++) {
        const sx = ((ix + 0.5) / 5) * W;
        const unp = unprojectEuclid(Ge, sx, sy);
        if (!unp || !unp.p) continue;
        const sc = euclidScaleAt(Ge, unp.p);
        if (parentDx * sc * curDpr <= 1.15) continue;
        let px = unp.p[0], py = unp.p[1];
        const pl = Math.hypot(px, py);
        if (pl > wMax && pl > 1e-6) { px *= wMax / pl; py *= wMax / pl; }
        const xmX = Vi[0] * px + Vi[1] * py + Vi[2];
        const xmY = Vi[3] * px + Vi[4] * py + Vi[5];
        if (xmX < minX) minX = xmX; if (xmX > maxX) maxX = xmX;
        if (xmY < minY) minY = xmY; if (xmY > maxY) maxY = xmY;
        if (sc > maxSc) maxSc = sc;
        cnt++;
      }
    }
    if (cnt > 0) {
      camX = 0.5 * (minX + maxX);
      camY = 0.5 * (minY + maxY);
      const boxSpan = Math.max(maxX - minX, maxY - minY);
      const minBoxSpan = 0.35 * (Math.hypot(W, H) / Math.max(1e-4, maxSc));
      wantSpan = Math.max(0.25, Math.max(boxSpan, minBoxSpan) * 1.06);
    } else {
      const uc = unprojectEuclid(Ge, cx, cy);
      if (uc && uc.z) {
        let px = uc.z[0], py = uc.z[1];
        const pl = Math.hypot(px, py);
        if (pl > wMax && pl > 1e-6) { px *= wMax / pl; py *= wMax / pl; }
        camX = Vi[0] * px + Vi[1] * py + Vi[2];
        camY = Vi[3] * px + Vi[4] * py + Vi[5];
      }
      const cScale = (uc && uc.z && euclidScaleAt(Ge, uc.z)) || ((2 * Rpx) / Math.max(1e-4, Ge.stereoR || 2.1));
      wantSpan = Math.max(0.25, Math.min(eMax * 0.92, (0.75 * Math.hypot(W, H)) / Math.max(1e-4, cScale)));
    }
  } else {
    const rotT = currentDomain.rosette ? 1 : Math.min(1, Math.max(0, (Math.abs(Vi[1]) - 0.02) / 0.12));
    const spanCoef = 1.12 * Math.max(W, H) * (1 - rotT) + 1.06 * Math.hypot(W, H) * rotT;
    const rawWantSpan = spanCoef / Math.max(1e-4, scaleE);
    wantSpan = euclidChartId === 0
      ? (currentDomain.rosette ? Math.min(eMax * 0.91, rawWantSpan) : rawWantSpan)
      : Math.max(0.25, Math.min(eMax * 0.92, (0.75 * Math.hypot(W, H)) / Math.max(1e-4, Ge ? Ge.originScale : scaleE)));
  }
  const pptGridOptsE = {
    W, H, zoom, dpr: curDpr, dyeRes: DYE_RES, cx, cy, Rpx, scaleE,
    subtype: subtypeE, cellScale: args.cellScale || 1, riemannView: args.riemannView, Vi,
  };
  const parentGridE = computeViewportPptGrid(currentDomain, chart, pptGridOptsE);
  const activePlayOrPaintE = !!(frame.playing || frame.painting);
  const ringR0 = (euclidChartId === 3 && Ge) ? (Ge.ringMid * Math.exp(-(currentDomain.stripHalf || 1.5) / Math.max(1e-4, Ge.ringKappa))) : 0;
  const ringOffscreen = euclidChartId === 3 && ringR0 > 0.5 * Math.hypot(W, H);
  // (the lever's two runs had these two lines between them: they ask the window and nothing the lever reads, so they
  //  follow it)
  const sEnterE = euclidChildEnterS;
  sEnterE.euclidChartId = euclidChartId; sEnterE.ringOffscreen = ringOffscreen; sEnterE.zoom = zoom; sEnterE.currentDomain = currentDomain;
  sEnterE.wantSpan = wantSpan; sEnterE.eMax = eMax; sEnterE.parentGridE = parentGridE; sEnterE.lowTierE = lowTierE;
  const { canChildE, canStayChildE, wantChildE } = plan.euclidChildEnter(ctx.dev, sEnterE, euclidChildEnterOut);
  const existingZoomGL = ctx.zoomGL;
  const zoomWasActive = !!(existingZoomGL && existingZoomGL.isActive());
  let zoomChildOn = false;
  const eStep = stepChildLifecycle(
    ctx, frame, 'lastViewE', existingZoomGL, ctx.ensureZoomGL,
    wantChildE || (!lowTierE && zoomWasActive && canStayChildE), true,
    lowTierE, frame.tierR, activePlayOrPaintE, shut, zooming, activeMovingTouch || !!frame.movingTouch,
    !!(existingZoomGL || canChildE), !shut || activePlayOrPaintE, true,
  );
  if (eStep === 'deferred') {
    const zgCur = ctx.zoomGL;
    if (zgCur && zgCur.isActive()) {
      const rc = zgCur.rect(), halfS = 0.5 * rc.span;
      zoomChildOn = rc.span > 0
        && wantSpan <= rc.span * 0.98
        && Math.abs(camX - (rc.originX + halfS)) + 0.5 * wantSpan <= halfS
        && Math.abs(camY - (rc.originY + halfS)) + 0.5 * wantSpan <= halfS;
    }
  } else if (eStep) {
    const isFadeE = eStep === 'fade';
    const eSuppress = !isFadeE && euclidChartId === 2 && !activePlayOrPaintE && shut && frame.stepBeforePx >= 120;
    zoomChildOn = applyChildStep(
      ctx, 'lastViewE', existingZoomGL, eStep, currentDomain,
      { camX, camY, wantSpan, zoom, forceFadeOut: false, ...(isFadeE ? null : { suppress: eSuppress }) },
      { camX, camY, wantSpan, zoom, parentVelTex: ctx.velFbo.read, parentDyeTex: ctx.shownDye(), parentDyeRes: DYE_RES, simTime, dt: ctx.lastStepDt, ...(isFadeE ? null : { suppress: eSuppress }) },
      shut, activePlayOrPaintE, activeMovingTouch,
    );
  }

  if (euclidChartId === 3 && zoomChildOn) {
    // A flat-strip window may still be fading out after a chart switch.
    const rc = ctx.zoomGL.rect();
    zoomChildOn = eMax < 0.85 * rc.span && Math.abs(rc.originY + 0.5 * rc.span) + currentDomain.stripHalf <= 0.425 * rc.span;
  }
  const zoomGL = ctx.zoomGL;
  showTurnFilm(ctx, zoomGL, zoomChildOn);
  const eChildBlendRaw = (zoomChildOn && zoomGL && zoomGL.isActive()) ? zoomGL.blendWeight() : 0;
  const eChildActive = !!(zoomChildOn && zoomGL && zoomGL.isActive() && isChildActiveNow(prevRenderInfo.childActive, eChildBlendRaw));
  const fidelityGridE = eChildActive
    ? computeViewportPptGrid(currentDomain, chart, {
        ...pptGridOptsE,
        euclidChild: { active: true, ...zoomGL.rect(), dyeRes: zoomGL.dyeRes, blendWeight: zoomGL.blendWeight() },
      })
    : parentGridE;
  beginTwoDBloomScene(ctx, frame, out, !!(currentDomain.frieze || currentDomain.rosette || euclidChartId !== 0 || frame.overlay), fidelityGridE.centerPpt);

  const invE = currentDomain.inv;
  const invPxX = W / wPx;
  const invPxY = H / hPx;
  const sx = invPxX / scaleE;
  const ox = -cx / scaleE;
  const sy = invPxY / scaleE;
  const oy = (cy - H) / scaleE;
  const ax = invE[0] * Vi[0] + invE[1] * Vi[3];
  const ay = invE[0] * Vi[1] + invE[1] * Vi[4];
  const at = invE[0] * Vi[2] + invE[1] * Vi[5];
  const bx = invE[2] * Vi[0] + invE[3] * Vi[3];
  const by = invE[2] * Vi[1] + invE[3] * Vi[4];
  const bt = invE[2] * Vi[2] + invE[3] * Vi[5];
  const skipSymFold = !!(flag('fluid.fusePasses') && !currentDomain.frieze);
  const displayEP = ctx.displayEP;
  const mainOutFbo = out.shockActive ? out.shockPassRef.sceneFbo().fbo : (out.bloomActive ? out.bloomPassRef.sceneFbo().fbo : null);
  if (out.shockActive && out.shockPassRef) {
    out.shockVelFn = () => out.shockPassRef.renderVelocityE({
      velTex: ctx.velFbo?.read?.tex || null,
      center: [Ge ? Ge.cx : cx, Ge ? Ge.cy : cy],
      size: [W, H],
      scaleE,
      vi0: [Vi[0], Vi[1], Vi[2]],
      vi1: [Vi[3], Vi[4], Vi[5]],
      inv: currentDomain.inv,
      frieze: currentDomain.frieze,
      stripHalf: currentDomain.stripHalf || 0,
      rpx: Ge ? Ge.Rpx : Rpx,
      euclidChart: euclidChartId,
      euclidParam: euclidChartId === 1 ? [Ge.projR, 0, 0, 0] : euclidChartId === 2 ? [Ge.stereoR, 0, 0, 0] : euclidChartId === 3 ? [Ge.ringKappa, Ge.ringMid, 0, 0] : [0, 0, 0, 0],
      riemannT: (Ge && Ge.riemannView) || defaultRiemannView(subtypeE || 'wallpaper'),
      forceSync: shockForceSyncNow(ctx, frame),
    });
  }

  let canFlowBlurE = false;
  let flowXE = null;
  let flowTravelE = 0;
  let shutOpenE = shutOpen;
  let latticeE = null;
  let sweepStepsE = Infinity;     // (how many steps of a turn the caps below let a frame's exposure sweep, its soft end too)
  if (euclidChartId === 0 && shut && frame.useFastShutter && before && before.Vi && picToDom && picToDom.Vi) {
    const Vp = before.Vi;
    const detV = Vi[0] * Vi[4] - Vi[1] * Vi[3];
    if (Number.isFinite(detV) && Math.abs(detV) > 1e-12) {
      const invD = 1 / detV;
      const iv0 = Vi[4] * invD, iv1 = -Vi[1] * invD, iv2 = -(Vi[4] * Vi[2] - Vi[1] * Vi[5]) * invD;
      const iv3 = -Vi[3] * invD, iv4 = Vi[0] * invD, iv5 = -(-Vi[3] * Vi[2] + Vi[0] * Vi[5]) * invD;
      const c = iv0 * Vp[0] + iv1 * Vp[3];
      const s = iv3 * Vp[0] + iv4 * Vp[3];
      const tx = iv0 * Vp[2] + iv1 * Vp[5] + iv2;
      const ty = iv3 * Vp[2] + iv4 * Vp[5] + iv5;
      const candX = eLog([c, s, tx, ty], 1.0);
      if (candX && Number.isFinite(candX.k + candX.br + candX.bi)) {
        flowXE = candX;
        const rotSweep = Math.abs(2 * (flowXE.k || 0) * shutOpenE);
        // Rosettes use the same angular sweep budget as the other Euclidean surfaces so fast spins keep
        // their soft-ended tent (otherwise 0.45*2pi/nRos cuts off blurSteps ~ 1 on 6• and leaves ghosts).
        const maxRotSweep = 1.85;
        if (rotSweep > maxRotSweep) {
          shutOpenE *= maxRotSweep / rotSweep;
        }
        sweepStepsE = maxRotSweep / Math.max(1e-6, Math.abs(2 * (flowXE.k || 0)));
        flowTravelE = eMaxTravelPx(flowXE, shutOpenE, W, H, cx, cy, scaleE);
        if (flowTravelE >= 0.75 && ctx.ensureFlowPlaneFastP() && ctx.ensureShutFbos(wPx, hPx)) {
          if (!currentDomain.rosette && currentDomain.e1) {
            const e1 = currentDomain.e1, e2 = currentDomain.e2;
            const v1 = [scaleE * (iv0 * e1[0] + iv1 * e1[1]), scaleE * (iv3 * e1[0] + iv4 * e1[1])];
            // Friezes are 1D-periodic along e1 only; passing e2 (strip height) caused mode=2 vertical wrapping
            // of blank top/bottom margins back into the colored strip during horizontal scroll.
            const v2 = (!currentDomain.frieze && e2)
              ? [scaleE * (iv0 * e2[0] + iv1 * e2[1]), scaleE * (iv3 * e2[0] + iv4 * e2[1])]
              : null;
            latticeE = buildPlaneLattice(v1, v2);
          }
          canFlowBlurE = true;
        }
      }
    }
  } else if (euclidChartId === 3 && Ge && shut && frame.useFastShutter && before && before.Vi && picToDom && picToDom.Vi) {
    const Vp = before.Vi;
    if (Math.abs(Vi[0] - Vp[0]) < 1e-6 && Ge.ringKappa > 0) {
      const dTh = (Vp[2] - Vi[2]) / ((Vi[0] || 1) * Ge.ringKappa);
      if (Number.isFinite(dTh)) {
        const ringR1 = Ge.ringMid * Math.exp((currentDomain.stripHalf || 1.5) / Ge.ringKappa);
        flowXE = { k: -0.5 * dTh, br: 0, bi: 0 };
        const rotSweep = Math.abs(dTh * shutOpenE);
        if (rotSweep > 1.85) shutOpenE *= 1.85 / rotSweep;
        sweepStepsE = 1.85 / Math.max(1e-6, Math.abs(dTh));
        flowTravelE = Math.abs(dTh) * ringR1 * shutOpenE;
        if (flowTravelE >= 0.75 && ctx.ensureFlowPlaneFastP() && ctx.ensureShutFbos(wPx, hPx)) {
          canFlowBlurE = true;
        }
      }
    }
  }

  const shownDyeObjE = ctx.displayDye();
  // The zoom patch only covers a finite part of the plane. At infinity
  // even the lean pass needs the parent tile's coarsest mip levels.
  const poleMip = euclidChartId === 2 && subtypeE === 'wallpaper' &&
    (Ge.riemannView[8] < 0.75 || (shut && before?.riemannView?.[8] < 0.75));
  const canMipE = euclidChartId === 2 && (poleMip || (!zoomChildOn && frame.tierR < 2)) &&
    shownDyeObjE?.tex && typeof gl.generateMipmap === 'function' && gl.LINEAR_MIPMAP_LINEAR;
  const linMipObjE = canMipE && !frame.overlay && subtypeE === 'wallpaper'
    ? prepareLinMip(ctx, shownDyeObjE, fluidDarkMode(dark, frame.args?.jets), gl.REPEAT, mainOutFbo, wPx, hPx)
    : null;
  const mipTargetE = linMipObjE || shownDyeObjE;
  const didMipE = canMipE && (linMipObjE ? true : setMipFilter(gl, shownDyeObjE, true));

  const bindDisplayE = (tapsVal, openVal, turnArg, dstLin = false) => {
    gl.useProgram(displayEP.prog);
    setMeshUniforms(gl, displayEP.u, cx, cy, W, H, 0, 0, H);
    bindEuclidChartUniforms(ctx, frame, displayEP.u);
    gl.uniform1i(displayEP.u.uDye, shownDyeObjE.attach(0));
    bindLinMipUniforms(gl, displayEP.u, linMipObjE, DYE_RES, 4);
    ctx.setDomainModeUniforms(displayEP.u, skipSymFold);
    gl.uniform1i(displayEP.u.uDyeRes, DYE_RES);
    gl.uniform2f(displayEP.u.uInvPxScale, invPxX, invPxY);
    gl.uniform1f(displayEP.u.uDark, fluidDarkMode(dark, frame.args?.jets));
    if (displayEP.u.uOverlay != null) gl.uniform1f(displayEP.u.uOverlay, frame.overlay ? 1.0 : 0.0);
    gl.uniform1i(displayEP.u.uFilter, shutFilter);
    if (displayEP.u.uUseMip !== undefined && displayEP.u.uUseMip !== null) gl.uniform1f(displayEP.u.uUseMip, didMipE ? 1.0 : 0.0);
    if (displayEP.u.uDstLinear !== undefined && displayEP.u.uDstLinear !== null) gl.uniform1f(displayEP.u.uDstLinear, dstLin ? 1.0 : 0.0);
    if (displayEP.u.uSimTime !== undefined && displayEP.u.uSimTime !== null) gl.uniform1f(displayEP.u.uSimTime, simTime);
    if (displayEP.u.uDyeOnly != null) gl.uniform1i(displayEP.u.uDyeOnly, ctx.dyeOnly ? 1 : 0);
    gl.uniform1f(displayEP.u.uScaleE, scaleE);
    gl.uniform4f(displayEP.u.uVi0, Vi[0], Vi[1], Vi[2], 0);
    gl.uniform4f(displayEP.u.uVi1, Vi[3], Vi[4], Vi[5], 0);
    gl.uniform1i(displayEP.u.uTaps, tapsVal);
    gl.uniform1f(displayEP.u.uOpen, openVal);
    gl.uniform1f(displayEP.u.uTurn, turnArg);
    if (displayEP.u.uScreenToUvX !== undefined && displayEP.u.uScreenToUvX !== null) {
      gl.uniform3f(displayEP.u.uScreenToUvX, ax * sx, ay * sy, ax * ox + ay * oy + at);
    }
    if (displayEP.u.uScreenToUvY !== undefined && displayEP.u.uScreenToUvY !== null) {
      gl.uniform3f(displayEP.u.uScreenToUvY, bx * sx, by * sy, bx * ox + by * oy + bt + (currentDomain.frieze ? 0.5 : 0.0));
    }
    const bindUvMats = (M, loc0, loc1, locX, locY) => {
      gl.uniform4f(loc0, M[0], M[1], M[2], 0);
      gl.uniform4f(loc1, M[3], M[4], M[5], 0);
      if (locX != null) {
        const ax = invE[0] * M[0] + invE[1] * M[3], ay = invE[0] * M[1] + invE[1] * M[4], at = invE[0] * M[2] + invE[1] * M[5];
        gl.uniform3f(locX, ax * sx, ay * sy, ax * ox + ay * oy + at);
      }
      if (locY != null) {
        const bx = invE[2] * M[0] + invE[3] * M[3], by = invE[2] * M[1] + invE[3] * M[4], bt = invE[2] * M[2] + invE[3] * M[5];
        gl.uniform3f(locY, bx * sx, by * sy, bx * ox + by * oy + bt + (currentDomain.frieze ? 0.5 : 0.0));
      }
    };
    if (tapsVal > 1) {
      bindUvMats(before.Vi || Vi, displayEP.u.uVi0p, displayEP.u.uVi1p, displayEP.u.uScreenToUvXp, displayEP.u.uScreenToUvYp);
    }
    if (displayEP.u.uSkipSymFold != null) gl.uniform1i(displayEP.u.uSkipSymFold, skipSymFold ? 1 : 0);
    const zoomGL = ctx.zoomGL;
    if (displayEP.u.uChildRect != null) {
      const childOn = zoomChildOn && zoomGL && zoomGL.isActive(), rc = childOn ? zoomGL.rect() : null;
      gl.uniform1i(displayEP.u.uChildDye, childOn ? zoomGL.shownTex().attach(1) : 0);
      gl.uniform4f(displayEP.u.uChildRect, childOn ? rc.originX : 0, childOn ? rc.originY : 0, childOn ? rc.invSpan : 0, childOn ? zoomGL.blendWeight() : 0);
      gl.uniform1f(displayEP.u.uChildDyeRes, childOn ? zoomGL.dyeRes : 0);
    }
    gl.bindVertexArray(ctx.emptyVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };

  try {
    if (canFlowBlurE) {
      const shutSharpFbo = ctx.shutSharpFbo;
      const shutTmpFbo = ctx.shutTmpFbo;
      const shutTmpSrgb = ctx.shutTmpSrgb;
      // (the budget's knob is read at every frame here: a plain lookup. The two options of the blur plan below are
      //  the lever's)
      const sBudget = flatFlowBudgetS;
      sBudget.currentDomain = currentDomain; sBudget.flowXE = flowXE; sBudget.tapCap = frame.tapCap; sBudget.tierR = frame.tierR;
      sBudget.displayFilterKnob = ctx.readKnob('fluid.displayFilter'); sBudget.lowTierE = lowTierE;
      const { rosetteTouchSpin, kTaps: flowKTapsE, isTouch: flowTouchE } = plan.flatFlowBudget(ctx.dev, sBudget, flatFlowBudgetOut);
      // (the part of the way back this exposure covers: the frame's own, or what a turn's cap above left of it. A
      //  cap only ever shortens: `shutOpenE` cut from 2 to between 1 and 1.25 read as an exposure of its own was
      //  longer than the step it was cut from.)
      const stepFrame = frameShutStep(frame);
      const stepE = shutOpenE < shutOpen ? Math.min(shutterStepOf(shutOpenE), stepFrame) : stepFrame;
      const planE = resolveBlurPlan({
        kind: 'E',
        X: flowXE,
        open: shutOpenE,
        step: stepE,
        frameT: 1.0,
        lattice: latticeE,
        tent: true,
      }, flowTravelE, {
        kTaps: flowKTapsE,
        kPasses: 2,
        adaptive: true,
        allowTent: true,
        isTouch: flowTouchE,
      });
      // (the exposure, in steps: that step, or what the pane's plan leaves of it: one rule for the pane's shutter
      //  and this one, chain-gl-geom.js)
      const T = Math.min(planE.tentT || stepE, stepE);
      const tentTravelE = flowTravelE * (T / Math.max(1e-6, shutOpenE));
      const prevTravel = trackPlaneTravel(ctx, frame, flowXE);
      const sTaps = flatFlowTapsS;
      sTaps.tentTravelE = tentTravelE; sTaps.fastTouchShut = frame.fastTouchShut; sTaps.rosetteTouchSpin = rosetteTouchSpin; sTaps.planE = planE;
      sTaps.currentDomain = currentDomain; sTaps.flowTravelE = flowTravelE;
      const fTaps = plan.flatFlowTaps(ctx.dev, sTaps, flatFlowTapsOut);
      let n0 = 1, n1 = fTaps.n1, n2 = fTaps.n2;
      // Do not extend beyond a reversal. When the end disappears, keep
      // enough samples for the step itself, as on the hyperbolic shutter.
      const couldExtend = frame.shutFrames > 1 && frame.stepBeforePx > 0;
      frame.stepBeforePx = prevTravel;
      const soft = Math.max(0, Math.min(softEndOf(ctx, frame, tentTravelE), sweepStepsE / Math.max(1e-6, T) - 1));
      const reachE = T * (1 + soft);
      if (soft > 0 || (couldExtend && tentTravelE > n1 * n2 * TAP_PITCH_PX)) {
        ({ n0, n1, n2 } = softFlowPlan({ n1, n2 }, tentTravelE * (1 + soft), fTaps.few));
      }
      const passesE = n0 > 1 ? 3 : 2, momentsE = n0 * n1 * n2;
      // (the plan's jitter is of its n1 * n2 moments; where the soft end changed them, the same rule of the moments taken)
      const useJitE = soft > 0 ? !!(currentDomain.rosette && flowTravelE > momentsE * 0.9) : fTaps.useJitE;
      // (tentTravel: the way the picture goes over the step it is exposed over, T, its soft end left out; flowTravelE is
      //  over the whole of `open`. `steps`: the whole exposure in those steps; `effective`: the moments in one of them)
      ctx.lastFlowTaps = {
        n0, n1, n2, total: (n0 > 1 ? n0 : 0) + n1 + n2, effective: Math.floor(momentsE / (1 + soft) + 1e-9), passes: passesE, jitter: useJitE,
        // A rotation cap can shorten the base step. Keep the actual
        // camera span separate from the normalized profile above.
        tentTravel: tentTravelE, prevTravel, steps: 1 + soft, coveredSteps: reachE,
      };

      gl.bindFramebuffer(gl.FRAMEBUFFER, shutSharpFbo.fbo);
      ctx.syncViewport(wPx, hPx);
      if (currentDomain.frieze || currentDomain.rosette || euclidChartId !== 0 || frame.overlay) {
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
      }
      bindDisplayE(0, 0, 0, shutTmpSrgb);
      if (ctx.perfHooks && typeof ctx.perfHooks.addCount === 'function') ctx.perfHooks.addCount('fboPasses', 1);

      const fp = ctx.flowPlaneFastP;
      const fu = fp.u;
      const flowTapsBuf = ctx.flowTapsBuf;
      const latMode = latticeE ? (latticeE.mode || 0) : 0;
      const runPlanePass = (srcTexObj, dstFboObj, tau0, tau1, taps, srcLin, dstLin, jitterOn = false, softNow = 0) => {
        gl.bindFramebuffer(gl.FRAMEBUFFER, dstFboObj);
        gl.useProgram(fp.prog);
        gl.bindVertexArray(ctx.emptyVao);
        gl.uniform1i(fu.uSrc, srcTexObj.attach(0));
        gl.uniform1f(fu.uSrcFlipY, 0.0);
        gl.uniform1f(fu.uSrcLinear, srcLin ? 1.0 : 0.0);
        gl.uniform1f(fu.uDstLinear, dstLin ? 1.0 : 0.0);
        gl.uniform4f(fu.uRect, cx, H - cy, scaleE, latMode);
        gl.uniform2f(fu.uCssSize, W, H);
        gl.uniform2f(fu.uDstInv, 1 / wPx, 1 / hPx);
        if (latticeE && latMode > 0) {
          gl.uniform4f(fu.uLatE, latticeE.e1[0], latticeE.e1[1], latticeE.e2 ? latticeE.e2[0] : 0, latticeE.e2 ? latticeE.e2[1] : 0);
          gl.uniform4f(fu.uLatInv, latticeE.inv ? latticeE.inv[0] : 0, latticeE.inv ? latticeE.inv[1] : 0, latticeE.inv ? latticeE.inv[2] : 0, latticeE.inv ? latticeE.inv[3] : 0);
        } else {
          gl.uniform4f(fu.uLatE, 0, 0, 0, 0);
          gl.uniform4f(fu.uLatInv, 0, 0, 0, 0);
        }
        gl.uniform1i(fu.uTaps, taps);
        gl.uniform2f(fu.uJit, jitterOn ? 1 : 0, jitterOn ? turnVal : 0);
        // (the moments' maps, by the plane shutter's one rule, chain-gl-geom.js: no zoom here; the middle of each
        //  moment's share unless the pixel's phase places it)
        const pureTrans = fillPlaneTapMats(flowTapsBuf, planeJitStep, flowXE, tau0, tau1, taps, jitterOn ? 0.0 : 0.5, scaleE);
        gl.uniform1i(fu.uPureTrans, pureTrans ? 1 : 0);
        gl.uniform4f(fu.uJitStep, planeJitStep[0], planeJitStep[1], planeJitStep[2], planeJitStep[3]);
        gl.uniform4fv(fu.uTapsMat, flowTapsBuf);
        bindTapLight(ctx, fu, taps, softNow);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      };
      // One step's way, evenly, and its soft end. The last pass lays n2 moments over [0, reachE] looking back, at the
      // middles of n2 equal parts, and weighs them by the exposure's shape; the one before fills one such part (span1,
      // centred on its moment) with n1, and a first one, where the way is long, each of those gaps with n0: each placed
      // in its own share of the part by the pixel's phase where the turn of a rosette asks for it. The moments then
      // stand at equal distances over exactly [0, reachE]: nothing ahead of this frame's pose, and nothing before the
      // last one but the soft end. (Both passes over the whole of [0, T] made a tent two steps long, a whole step
      // behind the pose at its middle, and with its two ends in clusters.)
      const span1 = reachE / n2;
      let srcE = shutSharpFbo, dstE = shutTmpFbo;
      if (n0 > 1) {
        const span0 = span1 / n1;
        runPlanePass(srcE, dstE.fbo, -0.5 * span0, 0.5 * span0, n0, shutTmpSrgb, shutTmpSrgb, useJitE);
        srcE = shutTmpFbo;
        dstE = shutSharpFbo;
      }
      runPlanePass(srcE, dstE.fbo, -0.5 * span1, 0.5 * span1, n1, shutTmpSrgb, shutTmpSrgb, useJitE && n0 === 1);
      runPlanePass(dstE, mainOutFbo, 0, reachE, n2, shutTmpSrgb, false, false, soft);
      if (ctx.perfHooks && typeof ctx.perfHooks.addCount === 'function') ctx.perfHooks.addCount('fboPasses', passesE);
    } else {
      // (the one-pass shutter, where the two passes cannot run: the same step and no longer. It was `shutOpen`,
      //  twice the step, the second half beyond where the picture had stood.)
      let fbOpenE = frameShutStep(frame), fbSweep = Infinity;
      if (shut && currentDomain.rosette && before && before.Vi && picToDom && picToDom.Vi) {
        const dAng = Math.abs(Math.atan2(
          Vi[0] * before.Vi[3] - Vi[3] * before.Vi[0],
          Vi[0] * before.Vi[0] + Vi[3] * before.Vi[3],
        ));
        const maxFbRot = 1.85;
        if (dAng * fbOpenE > maxFbRot) fbOpenE = maxFbRot / Math.max(1e-4, dAng);
        fbSweep = maxFbRot / Math.max(1e-6, dAng);
      }
      const chartTravelPx = (shut && nTaps > 1 && frame.useFastShutter && before && euclidChartId !== 0)
        ? euclidChartTravelPx(Ge, euclidChartId, Vi, before, fbOpenE, W, H)
        : 0;
      // Sat 12 Dec, 18:08. LINK_STATUS on the first Riemann drag took more
      // than 100 ms. Link as the chart opens. A clipped draw warms the Metal
      // pipeline in the same target the real shutter uses, before the ordinary
      // sharp pass covers it. DISPLAY_E can expose a step while the link runs.
      const needsExposure = chartTravelPx >= 0.35 && nTaps > 1;
      const shutChartP = euclidChartId !== 0 && frame.useFastShutter && frame.tapCap > 1
        ? ensureEuclidChartShutP(gl, displayEP, needsExposure) : null;
      // (the sheet's four programs, compiled as the chart opens; null until all are linked, and with its flag off)
      if (shutChartP && euclidChartId === 2) warmRiemUpsampler(gl, shutChartP);
      const sheetOn = euclidChartId === 2 && !frame.overlay && flag('fluid.riemannSheet');
      const sheetP = shutChartP && sheetOn ? ensureRiemannSheetP(gl, displayEP) : null;
      if (!sheetOn) releaseRiemannSheet(gl, displayEP);
      const warm = shutChartP && (!shutChartP.drawn || (sheetP && !sheetP.drawn)) && !shut && !zooming && !activeMovingTouch;
      const expose = shutChartP && needsExposure;
      if (warm || expose) {
        // (the soft end of a fast frame, as on the plane; its moments go on along the same map beyond the step before.
        //  The plan's taps are handed the way over the whole exposure, cReachPx, where they were handed chartTravelPx,
        //  and the frame's own way beside it: a phone and a tablet count their moments by that one)
        const cSoft = warm ? 0 : Math.max(0, Math.min(softEndOf(ctx, frame, chartTravelPx), fbSweep / Math.max(1e-6, fbOpenE) - 1));
        const cReachPx = chartTravelPx * (1 + cSoft);
        const sChart = chartShutterTapsS;
        sChart.tapCap = frame.tapCap; sChart.tierR = frame.tierR; sChart.displayFilterKnob = ctx.readKnob('fluid.displayFilter'); sChart.lowTierE = lowTierE;
        sChart.warm = warm; sChart.nTaps = nTaps; sChart.chartTravelPx = cReachPx; sChart.stepPx = chartTravelPx;
        const { cTaps, cNoJit } = plan.chartShutterTaps(ctx.dev, sChart, chartShutterTapsOut);
        const fastRiem = euclidChartId === 2 && !warm && expose && (chartTravelPx >= 100 || (cTaps >= 8 && chartTravelPx >= 18 && wPx * hPx > 4.5e6)) && !!shutChartP.up;
        let outW = wPx, outH = hPx, shutOutFbo = mainOutFbo, fastTarget = null;
        const beginScaledOut = (s) => {
          outW = Math.max(2, Math.round(wPx * s));
          outH = Math.max(2, Math.round(hPx * s));
          fastTarget = ensureRiemFastFbo(ctx, shutChartP, outW, outH);
          shutOutFbo = fastTarget ? fastTarget.fbo : mainOutFbo;
          if (fastTarget) {
            gl.bindFramebuffer(gl.FRAMEBUFFER, fastTarget.fbo);
            ctx.syncViewport(outW, outH);
            gl.clearColor(0, 0, 0, 0);
            gl.clear(gl.COLOR_BUFFER_BIT);
          } else {
            outW = wPx; outH = hPx;
          }
        };
        const finishScaledOut = () => {
          if (!fastTarget || !shutChartP.up) return;
          gl.bindFramebuffer(gl.FRAMEBUFFER, mainOutFbo);
          ctx.setVp(0, 0);
          ctx.syncViewport(wPx, hPx);
          const up = shutChartP.up;
          gl.useProgram(up.prog);
          setMeshUniforms(gl, up.u, cx, cy, W, H, 0, 0, H);
          gl.uniform1i(up.u.uSrc, fastTarget.attach(0));
          gl.uniform2f(up.u.uDstInv, 1 / wPx, 1 / hPx);
          gl.bindVertexArray(ctx.emptyVao);
          gl.drawArrays(gl.TRIANGLES, 0, 3);
        };
        // (the one binding for the one pass and for the sheet's two: the chart, the dye, the piece and the exposure)
        const bindShut = (P, taps, open, soft, noJit) => {
          if (P === shutChartP && fastRiem && !fastTarget) beginScaledOut(chartTravelPx >= 220 ? 0.35 : 0.5);
          const su = P.u;
          gl.useProgram(P.prog);
          setMeshUniforms(gl, su, cx, cy, W, H, 0, 0, H);
          bindEuclidChartUniforms(ctx, frame, su);
          if (su.uDpr != null && outW !== wPx) gl.uniform1f(su.uDpr, curDpr * (outW / wPx));
          if (su.uDye != null) gl.uniform1i(su.uDye, shownDyeObjE.attach(0));
          bindLinMipUniforms(gl, su, linMipObjE, DYE_RES, 4);
          ctx.setDomainModeUniforms(su, skipSymFold);
          if (su.uDyeRes != null) gl.uniform1i(su.uDyeRes, DYE_RES);
          if (su.uInvPxScale != null) gl.uniform2f(su.uInvPxScale, W / outW, H / outH);
          if (su.uDark != null) gl.uniform1f(su.uDark, fluidDarkMode(dark, frame.args?.jets));
          if (su.uOverlay != null) gl.uniform1f(su.uOverlay, frame.overlay ? 1.0 : 0.0);
          if (su.uDyeOnly != null) gl.uniform1i(su.uDyeOnly, ctx.dyeOnly ? 1 : 0);
          if (su.uScaleE != null) gl.uniform1f(su.uScaleE, scaleE);
          if (su.uVi0 != null) gl.uniform4f(su.uVi0, Vi[0], Vi[1], Vi[2], 0);
          if (su.uVi1 != null) gl.uniform4f(su.uVi1, Vi[3], Vi[4], Vi[5], 0);
          const Vp = before?.Vi || Vi;
          if (su.uVi0p != null) gl.uniform4f(su.uVi0p, Vp[0], Vp[1], Vp[2], 0);
          if (su.uVi1p != null) gl.uniform4f(su.uVi1p, Vp[3], Vp[4], Vp[5], 0);
          if (su.uSkipSymFold != null) gl.uniform1i(su.uSkipSymFold, skipSymFold ? 1 : 0);
          if (su.uTaps != null) gl.uniform1i(su.uTaps, taps);
          if (su.uOpen != null) gl.uniform1f(su.uOpen, open);
          if (su.uSoft != null) gl.uniform1f(su.uSoft, soft);
          if (su.uTurn != null) gl.uniform1f(su.uTurn, turnVal);
          // (as light on either ground and on every device: the averaged dye came out up to a fifth too dark, and on the
          //  light ground 5 % of white away. The plan's lever by device and theme, shutterLinearLight, went with the
          //  choice, Sun 13 Dec 2026)
          if (su.uLinearLight != null) gl.uniform1f(su.uLinearLight, frame.overlay ? 0.0 : 1.0);
          if (su.uNoJit != null) gl.uniform1f(su.uNoJit, noJit ? 1.0 : 0.0);
          if (su.uUseMip != null) gl.uniform1f(su.uUseMip, didMipE ? 1.0 : 0.0);
          const zoomGL = ctx.zoomGL;
          if (su.uChildRect != null) {
            const childOn = zoomChildOn && zoomGL && zoomGL.isActive(), rc = childOn ? zoomGL.rect() : null;
            if (su.uChildDye != null) gl.uniform1i(su.uChildDye, childOn ? zoomGL.shownTex().attach(1) : 0);
            gl.uniform4f(su.uChildRect, childOn ? rc.originX : 0, childOn ? rc.originY : 0, childOn ? rc.invSpan : 0, childOn ? zoomGL.blendWeight() : 0);
            if (su.uChildDyeRes != null) gl.uniform1f(su.uChildDyeRes, childOn ? zoomGL.dyeRes : 0);
          }
          gl.bindVertexArray(ctx.emptyVao);
          return su;
        };
        const drawClipped = () => {
          gl.enable(gl.SCISSOR_TEST);
          try { gl.scissor(0, 0, 1, 1); gl.drawArrays(gl.TRIANGLES, 0, 3); }
          finally { gl.disable(gl.SCISSOR_TEST); }
        };
        const openAll = fbOpenE * (1 + cSoft);
        // (the sheet of a turning Riemann sphere, riemann-sheet.js: where the sphere turned and the plane under it stood,
        //  the frame's sharp picture is painted once, as the screen shows it and as far past the screen's sides as the
        //  frame reaches, and the moments are read from it along the turn, in one pass or in two. A frame at rest warms
        //  the four programs in the targets they will draw to, as the one pass's is warmed, and makes the sheets)
        let sheetDrew = false;
        const Rnow = Ge && Ge.riemannView, Rwas = before && before.riemannView;
        const turned = !warm && Array.isArray(Rwas) && Rwas.length === 9 && planeStood(Vi, before.Vi);
        const backToFrame = () => { gl.bindFramebuffer(gl.FRAMEBUFFER, shutOutFbo); ctx.setVp(0, 0); ctx.syncViewport(outW, outH); };
        if (sheetP && Rnow && (warm ? !sheetP.drawn : turned)) {
          const th = warm ? 0 : sheetTurn(Rnow, Rwas, sheetTurnOut);
          const radial = warm ? 0 : before.zoomLogDelta || 0;
          const ox = radial ? before.zoomOffsetX || 0 : 0;
          const oy = radial ? before.zoomOffsetY || 0 : 0;
          const kx = wPx / W, ky = hPx / H, rCss = Ge.Rpx || Rpx, had = sheetP.fbo;
          const uOx = ox / Math.max(1e-6, rCss), uOy = -oy / Math.max(1e-6, rCss);
          // (the sheet's own count, beside the one pass's for this frame, which is the plan's by device and level. In
          //  one pass the moments share the whole exposure. In two a step of the picture is sN strides of sN1 moments,
          //  and the exposure the strides that carry light and one more: riemann-sheet.js, sheetSpanWeights)
          const { cTaps: sTaps, cNoJit: sNoJit, n1: sN1, n: sN, nodes: sNodes, few: sFew, soft: sSoft } = sheetShutterTaps(cReachPx, chartTravelPx, nTaps, cTaps, sheetShutterTapsOut);
          const two = sNodes > 0, axis = sheetTurnOut.axis;
          const stepAngle = (radial || th) * (two ? fbOpenE / (sN * sN1) : openAll / sTaps);
          const whole = two ? stepAngle * sN1 * (sNodes + 1) : (radial || th) * openAll;
          // Rotation and radial scaling do not commute. Mixed steps take
          // the direct path below, which evaluates both at each sample.
          const canSheet = (!radial || th < 1e-8) && Math.abs(whole) <= SHEET_MAX_TURN && rCss * kx >= SHEET_MIN_RADIUS_PX;
          const sheet = canSheet ? ensureRiemannSheetFbo(ctx, sheetP, wPx, hPx, warm) : null;
          // (how far from its pixel a moment of this exposure can stand, towards each side: a drag reaches to one; and
          //  how far from its middle a moment of a short exposure stands, either way)
          const zoomSpanR = rCss + Math.hypot(ox, oy);
          const reach = radial ? zoomReach(whole, Ge.cx, Ge.cy, rCss, W, H, kx, ky, sheetReachOut, ox, oy)
            : sheetReach(axis, whole, rCss * kx, rCss * ky, sheetReachOut);
          const halfSpan = (sN1 - 1) * Math.abs(stepAngle);
          const grow = !two ? 0 : 1 + (radial ? zoomSpanR * Math.max(kx, ky) * Math.expm1(halfSpan)
            : Math.max(...sheetReach(axis, halfSpan, rCss * kx, rCss * ky, sheetGrowOut)));
          let L = sheet ? sheetLayout(wPx, hPx, Ge.cx * kx, (H - Ge.cy) * ky, rCss * kx, rCss * ky, reach, grow, sheet.w, sheet.h, sheetLayoutOut) : null;
          // (making a target leaves the frame's own unbound: it is bound again here, and below once the sheets are painted)
          if (!L && sheetP.fbo !== had) backToFrame();
          if (L) {
            let rMin = rCss * Math.min(kx, ky);
            if (fastRiem) {
              beginScaledOut(0.5);
              const fkx = outW / W, fky = outH / H;
              const fReach = radial ? zoomReach(whole, Ge.cx, Ge.cy, rCss, W, H, fkx, fky, sheetReachOut, ox, oy)
                : sheetReach(axis, whole, rCss * fkx, rCss * fky, sheetReachOut);
              const fGrow = !two ? 0 : 1 + (radial ? zoomSpanR * Math.max(fkx, fky) * Math.expm1(halfSpan)
                : Math.max(...sheetReach(axis, halfSpan, rCss * fkx, rCss * fky, sheetGrowOut)));
              L = sheetLayout(outW, outH, Ge.cx * fkx, (H - Ge.cy) * fky, rCss * fkx, rCss * fky, fReach, fGrow, sheet.w, sheet.h, sheetLayoutOut);
              rMin = rCss * Math.min(fkx, fky);
            }
            const zMin = sheetZMin(rMin);
            // (what every one of the four is told of the sheet and of the turn)
            const bindSheet = (P, taps, noJit) => {
              const u = bindShut(P, taps, openAll, cSoft, noJit);
              if (u.uSheet != null) gl.uniform1i(u.uSheet, sheet.attach(2));
              if (u.uSheetMap != null) gl.uniform4f(u.uSheetMap, L.cu, L.cv, L.ku, L.kv);
              if (u.uSheetBox != null) gl.uniform4f(u.uSheetBox, L.ulo, L.vlo, L.uhi, L.vhi);
              if (u.uSheetZMin != null) gl.uniform1f(u.uSheetZMin, zMin);
              if (u.uSheetLinear != null) gl.uniform1f(u.uSheetLinear, sheet.srgb ? 1.0 : 0.0);
              if (u.uSheetAxis != null) gl.uniform3f(u.uSheetAxis, axis[0], axis[1], axis[2]);
              if (u.uSheetStepAngle != null) gl.uniform1f(u.uSheetStepAngle, stepAngle);
              if (u.uSheetStep != null) gl.uniformMatrix3fv(u.uSheetStep, false, sheetStep(axis, stepAngle, radial, sheetStepMat, uOx, uOy));
              if (u.uSheetOff != null) gl.uniform2f(u.uSheetOff, L.ox, L.oy);
              if (u.uSpanN != null) gl.uniform1i(u.uSpanN, Math.max(1, sN1));
              return u;
            };
            const drawBox = (x, y, w, h) => {
              gl.enable(gl.SCISSOR_TEST);
              try { gl.scissor(x, y, w, h); gl.drawArrays(gl.TRIANGLES, 0, 3); }
              finally { gl.disable(gl.SCISSOR_TEST); }
            };
            // the sharp picture
            gl.bindFramebuffer(gl.FRAMEBUFFER, sheet.fbo);
            ctx.syncViewport(sheet.w, sheet.h);
            bindSheet(sheetP.bake, 1, true);
            if (warm) drawClipped(); else drawBox(L.x0, L.y0, L.w, L.h);
            // the short exposures of a frame laid in two passes
            if (warm || two) {
              gl.bindFramebuffer(gl.FRAMEBUFFER, sheetP.fbo2.fbo);
              const su = bindSheet(sheetP.span, 1, true);
              if (su.uSheetRim != null) gl.uniform1f(su.uSheetRim, sheetSpanRim(rMin));
              if (warm) drawClipped(); else drawBox(L.ax0, L.ay0, L.aw, L.ah);
            }
            if (ctx.perfHooks && typeof ctx.perfHooks.addCount === 'function') ctx.perfHooks.addCount('fboPasses', two ? 2 : 1);
            gl.bindFramebuffer(gl.FRAMEBUFFER, shutOutFbo);
            ctx.syncViewport(outW, outH);
            // the frame
            if (warm || two) {
              const mu = bindSheet(sheetP.sum, Math.max(1, sNodes), sNoJit);
              if (mu.uSpan != null) gl.uniform1i(mu.uSpan, sheetP.fbo2.attach(3));
              if (mu.uSpanBox != null) gl.uniform4f(mu.uSpanBox, L.aulo, L.avlo, L.auhi, L.avhi);
              if (mu.uSpanSteps != null) gl.uniform2f(mu.uSpanSteps, Math.max(1, sN), sSoft * Math.max(1, sN));
              if (mu.uSpanFew != null) gl.uniform1i(mu.uSpanFew, warm ? 2 : sFew);
              if (mu.uSpanStride != null) gl.uniformMatrix3fv(mu.uSpanStride, false, sheetStep(axis, Math.max(1, sN1) * stepAngle, radial, sheetStrideMat, uOx, uOy));
              if (warm) drawClipped(); else gl.drawArrays(gl.TRIANGLES, 0, 3);
            }
            if (warm || !two) {
              bindSheet(sheetP.read, sTaps, sNoJit);
              if (warm) drawClipped(); else gl.drawArrays(gl.TRIANGLES, 0, 3);
            }
            if (fastRiem) finishScaledOut();
            if (!warm) {
              // (what the meter is told: the moments of one step, and the exposure's length in steps, which is the
              //  rule's in two passes too: the soft end's last stride takes the part of a stride that is left of it.
              //  `reads` is what a pixel of the frame costs, `sheet` the texels painted)
              ctx.lastFlowTaps = two
                ? { n1: sN1, n2: sNodes, total: sTaps, effective: sN * sN1, passes: 2, jitter: !sNoJit, tentTravel: chartTravelPx, steps: 1 + sSoft, coveredSteps: fbOpenE * (1 + sSoft), sheet: L.w * L.h, reads: 2 * sN1 - 1 + sNodes }
                : { n1: sTaps, n2: 0, total: sTaps, effective: Math.floor(sTaps / (1 + cSoft) + 1e-9), passes: 1, jitter: !sNoJit, tentTravel: chartTravelPx, steps: 1 + cSoft, coveredSteps: openAll, sheet: L.w * L.h, reads: sTaps };
              sheetDrew = true;
            }
            sheetP.drawn = true;
          }
        }
        // (the one pass: every frame the sheet did not draw, and its own first draw at rest, once)
        if (!sheetDrew && !(warm && shutChartP.drawn)) {
          bindShut(shutChartP, cTaps, openAll, cSoft, cNoJit);
          if (warm) drawClipped();
          else {
            gl.drawArrays(gl.TRIANGLES, 0, 3);
            if (fastRiem) finishScaledOut();
            ctx.lastFlowTaps = { n1: cTaps, n2: 0, total: cTaps, effective: Math.floor(cTaps / (1 + cSoft) + 1e-9), passes: 1, jitter: !cNoJit, tentTravel: chartTravelPx, steps: 1 + cSoft, coveredSteps: openAll };
          }
          shutChartP.drawn = true;
        }
        // (a warm frame has warmed what it could: a picture no sheet can be made for leaves the one pass its frames)
        if (warm && sheetP) sheetP.drawn = true;
      }
      // (a picture that changed its size at rest has its sheets made again at rest, and not under the next hand)
      if (sheetP && sheetP.drawn && !warm && !expose && !shut && !zooming && !activeMovingTouch) {
        const had = sheetP.fbo;
        ensureRiemannSheetFbo(ctx, sheetP, wPx, hPx, true);
        if (sheetP.fbo !== had) {
          gl.bindFramebuffer(gl.FRAMEBUFFER, mainOutFbo); ctx.setVp(0, 0); ctx.syncViewport(wPx, hPx);
          // (the first sheets this picture could have: the next frame at rest warms the four in them)
          if (!had) sheetP.drawn = false;
        }
      }
      if (!expose) {
        ctx.lastFlowTaps = shut ? { n1: nTaps, n2: 0, total: nTaps, effective: nTaps, passes: 1, jitter: true, coveredSteps: fbOpenE, ...(chartTravelPx > 0 ? { tentTravel: chartTravelPx } : null) } : null;
        bindDisplayE(nTaps, fbOpenE, turnVal, false);
      }
    }
  } finally {
    if (didMipE) setMipFilter(gl, mipTargetE, false);
  }
  setFidelityOut(out, fidelityGridE, parentGridE, eChildActive, eChildActive ? zoomGL.rect().span : 0, W, H);
}
