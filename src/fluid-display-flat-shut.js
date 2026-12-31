// fluid-display-flat-shut.js — a frame of a flat surface that moves as one motion of the plane (or a ring that turns): one
// sharp picture averaged along that motion in one to three passes. And the display's own pass, which paints the sharp one.

import { fluidDarkMode } from './fluid-shaders-common.js';
import { onePassMoments, softFlowPlan } from './fluid-quality.js';
import { flag } from './flags.js';
import { eLog, eMaxTravelPx, buildPlaneLattice } from './vendor/motion/motion-60hz.js';
import { FLOW_MAX_TAPS } from './chain-gl-shaders.js';
import { resolveBlurPlan, TAP_PITCH_PX, fillPlaneTapMats } from './chain-gl-geom.js';
import * as plan from './plan-fluid-render.js';
import { setMeshUniforms, bindEuclidChartUniforms, bindFlatChild } from './fluid-display-uniforms.js';
import { bindLinMipUniforms } from './fluid-display-mip.js';
import { shutterStepOf, frameShutStep, softEndOf, bindTapLight } from './fluid-display-exposure.js';
import { countPasses } from './fluid-display-metrics.js';
import { displayOf } from './fluid-display-plain.js';
import { PLANE_ID, RING_ID } from './chart-ids.js';

// ---- the way of the picture over the exposure

// (written again at each frame. sweepStepsE: how many steps of a turn the caps below let a frame's exposure sweep, its
//  soft end too. grownE: the logarithm of what a zoom made the picture larger by over the step. isGoing: the picture goes
//  far enough over the two steps of the shutter for that to be seen, or nobody could tell)
const flow = { isGoing: true, canFlowBlurE: false, flowXE: null, grownE: 0, flowTravelE: 0, shutOpenE: 0, latticeE: null, sweepStepsE: Infinity };

/** How far the farthest corner of the picture goes in `open` steps of the plane's motion X with a zoom by e^grown a step, CSS px. */
const oneTap = new Float64Array(4), oneStep = new Float64Array(4);
function similarityTravelPx(X, grown, open, W, H, cx, cy, scaleE) {
  const slides = fillPlaneTapMats(oneTap, oneStep, X, 0, open, 1, 1, scaleE, 0, grown * open, 0, 1), [c, s, tx, ty] = oneTap;
  if (slides) return Math.hypot(tx, ty);                              // (a slide alone, and a zoom of a millionth, is handed over in pixels)
  let far = 0;
  for (const x of [0, W]) for (const y of [0, H]) {
    const u = (x - cx) / scaleE, v = (cy - y) / scaleE;
    far = Math.max(far, scaleE * Math.hypot((c - 1) * u - s * v + tx, s * u + (c - 1) * v + ty));
  }
  return far;
}

// The plane, by the motion of the picture from its last pose to this one: a slide and a turn, and what a zoom made it larger by.
function measurePlaneFlow(ctx, frame, Vi, f) {
  const { W, H, wPx, hPx, cx, cy, scaleE } = frame;
  const currentDomain = ctx.currentDomain;
  const Vp = frame.before.Vi;
  const detV = Vi[0] * Vi[4] - Vi[1] * Vi[3];
  if (!(Number.isFinite(detV) && Math.abs(detV) > 1e-12)) return;
  const invD = 1 / detV;
  const iv0 = Vi[4] * invD, iv1 = -Vi[1] * invD, iv2 = -(Vi[4] * Vi[2] - Vi[1] * Vi[5]) * invD;
  const iv3 = -Vi[3] * invD, iv4 = Vi[0] * invD, iv5 = -(-Vi[3] * Vi[2] + Vi[0] * Vi[5]) * invD;
  const c = iv0 * Vp[0] + iv1 * Vp[3];
  const s = iv3 * Vp[0] + iv4 * Vp[3];
  const tx = iv0 * Vp[2] + iv1 * Vp[5] + iv2;
  const ty = iv3 * Vp[2] + iv4 * Vp[5] + iv5;
  // (the pose before is told for the size of now: fluid-shutter.js, asItGrew)
  const size = Math.hypot(c, s), grown = Math.abs(size - 1) > 1e-7 ? size : 1;
  const candX = eLog([c / grown, s / grown, tx, ty], 1.0);
  if (!(candX && Number.isFinite(candX.k + candX.br + candX.bi))) return;
  f.flowXE = candX;
  f.grownE = Math.log(grown);
  const rotSweep = Math.abs(2 * (candX.k || 0) * f.shutOpenE);
  // Rosettes use the same angular sweep budget as the other Euclidean surfaces so fast spins keep
  // their soft-ended tent (otherwise 0.45*2pi/nRos cuts off blurSteps ~ 1 on 6• and leaves ghosts).
  const maxRotSweep = 1.85;
  if (rotSweep > maxRotSweep) {
    f.shutOpenE *= maxRotSweep / rotSweep;
  }
  f.sweepStepsE = maxRotSweep / Math.max(1e-6, Math.abs(2 * (candX.k || 0)));
  f.flowTravelE = f.grownE ? similarityTravelPx(candX, f.grownE, f.shutOpenE, W, H, cx, cy, scaleE) : eMaxTravelPx(candX, f.shutOpenE, W, H, cx, cy, scaleE);
  f.isGoing = f.flowTravelE >= 0.75;
  if (f.isGoing && ctx.ensureFlowPlaneFastP() && ctx.ensureShutFbos(wPx, hPx)) {
    if (!currentDomain.rosette && currentDomain.e1) {
      const e1 = currentDomain.e1, e2 = currentDomain.e2;
      const v1 = [scaleE * (iv0 * e1[0] + iv1 * e1[1]), scaleE * (iv3 * e1[0] + iv4 * e1[1])];
      // Friezes are 1D-periodic along e1 only; passing e2 (strip height) caused mode=2 vertical wrapping
      // of blank top/bottom margins back into the colored strip during horizontal scroll.
      const v2 = (!currentDomain.frieze && e2)
        ? [scaleE * (iv0 * e2[0] + iv1 * e2[1]), scaleE * (iv3 * e2[0] + iv4 * e2[1])]
        : null;
      f.latticeE = buildPlaneLattice(v1, v2);
    }
    f.canFlowBlurE = true;
  }
}

// The ring, whose strip slides as its picture turns.
function measureRingFlow(ctx, frame, Vi, f) {
  const { wPx, hPx, Ge, before } = frame;
  const Vp = before.Vi;
  if (!(Math.abs(Vi[0] - Vp[0]) < 1e-6 && Ge.ringKappa > 0)) return;
  const dTh = (Vp[2] - Vi[2]) / ((Vi[0] || 1) * Ge.ringKappa);
  if (!Number.isFinite(dTh)) return;
  const ringR1 = Ge.ringMid * Math.exp((ctx.currentDomain.stripHalf || 1.5) / Ge.ringKappa);
  // (and it may be zoomed, or taken along whole, which is told as a zoom's: exposure.js, SLIDE_AS_ZOOM. How far its middle went is told at the size of now)
  const far = before.zoomLogDelta ? Math.expm1(before.zoomLogDelta) : 0, slideX = far * (before.zoomOffsetX || 0), slideY = far * (before.zoomOffsetY || 0);
  f.flowXE = { k: -0.5 * dTh, br: slideX / frame.scaleE, bi: -slideY / frame.scaleE };
  f.grownE = before.zoomLogDelta || 0;
  const rotSweep = Math.abs(dTh * f.shutOpenE);
  if (rotSweep > 1.85) f.shutOpenE *= 1.85 / rotSweep;
  f.sweepStepsE = 1.85 / Math.max(1e-6, Math.abs(dTh));
  f.flowTravelE = (Math.abs(dTh) * ringR1 + (before.zoomPx || 0)) * f.shutOpenE;
  f.isGoing = f.flowTravelE >= 0.75;
  if (f.isGoing && ctx.ensureFlowPlaneFastP() && ctx.ensureShutFbos(wPx, hPx)) {
    f.canFlowBlurE = true;
  }
}

/** The one motion that carried the picture here, and whether the passes along it can run (canFlowBlurE). */
export function measureFlatFlow(ctx, frame, Vi) {
  const { Ge, euclidChartId, before, picToDom } = frame, f = flow;
  f.isGoing = true; f.canFlowBlurE = false; f.flowXE = null; f.grownE = 0; f.flowTravelE = 0; f.shutOpenE = frame.shutOpen; f.latticeE = null; f.sweepStepsE = Infinity;
  if (frame.shut && frame.useFastShutter && before && before.Vi && picToDom && picToDom.Vi) {
    if (euclidChartId === PLANE_ID) measurePlaneFlow(ctx, frame, Vi, f);
    else if (euclidChartId === RING_ID && Ge) measureRingFlow(ctx, frame, Vi, f);
  }
  return f;
}

// A plane step moves a point p by the velocity b + 2 k J p + grown p, where J is
// a quarter turn. Average the dot product across the viewport in CSS
// pixels. About its centre the cross terms vanish and the mean squared
// radius is (W² + H²)/12. This also covers a ring rotating in the plane.
function trackPlaneTravel(ctx, frame, X, grown) {
  const { W, H, cx, cy, scaleE, euclidChartId, stepBeforePx } = frame;
  const omega = 2 * X.k;
  const x = scaleE * X.br - omega * (cy - H / 2) + grown * (W / 2 - cx);
  const y = scaleE * X.bi + omega * (W / 2 - cx) + grown * (cy - H / 2);
  const spin = omega * Math.sqrt((W * W + H * H) / 12);
  const swell = grown * Math.sqrt((W * W + H * H) / 12);
  const p = ctx.lastPlaneFlow;
  let along = 0;
  if (stepBeforePx > 0 && p.at === ctx.renderCount - 1 && p.domain === ctx.domainSeq && p.chart === euclidChartId) {
    const dot = x * p.x + y * p.y + spin * p.spin + swell * p.swell;
    if (dot > 0) {
      const scale = Math.sqrt((x * x + y * y + spin * spin + swell * swell) * (p.x * p.x + p.y * p.y + p.spin * p.spin + p.swell * p.swell));
      const alignment = dot / scale;
      if (alignment > 1e-12) along = alignment >= 1 - 1e-12 ? stepBeforePx : alignment * stepBeforePx;
    }
  }
  p.at = ctx.renderCount;
  p.domain = ctx.domainSeq;
  p.chart = euclidChartId;
  p.x = x; p.y = y; p.spin = spin; p.swell = swell;
  return along;
}

// ---- the display's own pass

/** The display's pass over the picture, by the program `by`: `tapsVal` moments along `openVal` of the way back to `before` (0: sharp), as light where `dstLin`. */
export function drawFlatDisplay(ctx, frame, F, by, tapsVal, openVal, turnArg, dstLin) {
  const { W, H, wPx, hPx, cx, cy, scaleE, before } = frame;
  const { Vi, pose, poseWas, zoomChildOn, skipSymFold, shownDyeObjE, linMipObjE, didMipE } = F;
  const { gl, currentDomain, DYE_RES } = ctx;
  const u = by.u, invE = currentDomain.inv;
  const invPxX = W / wPx;
  const invPxY = H / hPx;
  const sx = invPxX / scaleE;
  const ox = -cx / scaleE;
  const sy = invPxY / scaleE;
  const oy = (cy - H) / scaleE;
  // (the screen's pixels to the piece's own uv, at the pose M: a row each)
  const bindUvRows = (M, locX, locY) => {
    if (locX != null) {
      const ax = invE[0] * M[0] + invE[1] * M[3], ay = invE[0] * M[1] + invE[1] * M[4], at = invE[0] * M[2] + invE[1] * M[5];
      gl.uniform3f(locX, ax * sx, ay * sy, ax * ox + ay * oy + at);
    }
    if (locY != null) {
      const bx = invE[2] * M[0] + invE[3] * M[3], by = invE[2] * M[1] + invE[3] * M[4], bt = invE[2] * M[2] + invE[3] * M[5];
      gl.uniform3f(locY, bx * sx, by * sy, bx * ox + by * oy + bt + (currentDomain.frieze ? 0.5 : 0.0));
    }
  };
  gl.useProgram(by.prog);
  setMeshUniforms(gl, u, cx, cy, W, H, 0, 0, H);
  bindEuclidChartUniforms(ctx, frame, u);
  gl.uniform1i(u.uDye, shownDyeObjE.attach(0));
  bindLinMipUniforms(gl, u, linMipObjE, DYE_RES, 4);
  ctx.setDomainModeUniforms(u, skipSymFold);
  gl.uniform1i(u.uDyeRes, DYE_RES);
  gl.uniform2f(u.uDyeSides, shownDyeObjE.w, shownDyeObjE.h);
  gl.uniform2f(u.uInvPxScale, invPxX, invPxY);
  gl.uniform1f(u.uDark, fluidDarkMode(frame.dark, frame.args?.jets));
  if (u.uOverlay != null) gl.uniform1f(u.uOverlay, frame.overlay ? 1.0 : 0.0);
  gl.uniform1i(u.uFilter, frame.shutFilter);
  if (u.uUseMip != null) gl.uniform1f(u.uUseMip, didMipE ? 1.0 : 0.0);
  if (u.uFinePx != null) gl.uniform1f(u.uFinePx, (wPx / frame.fullW) * (frame.lightDye / ctx.DYE_RES));
  if (u.uDstLinear != null) gl.uniform1f(u.uDstLinear, dstLin ? 1.0 : 0.0);
  if (u.uSimTime != null) gl.uniform1f(u.uSimTime, ctx.simTime);
  if (u.uDyeOnly != null) gl.uniform1i(u.uDyeOnly, ctx.dyeOnly ? 1 : 0);
  if (u.uReliefRead != null) gl.uniform1f(u.uReliefRead, tapsVal <= 1 && F.readsRelief ? 1.0 : 0.0);
  gl.uniform1f(u.uScaleE, scaleE);
  gl.uniform4f(u.uVi0, pose[0], pose[1], pose[2], 0);
  gl.uniform4f(u.uVi1, pose[3], pose[4], pose[5], 0);
  gl.uniform1i(u.uTaps, tapsVal);
  gl.uniform1f(u.uOpen, openVal);
  gl.uniform1f(u.uTurn, turnArg);
  bindUvRows(Vi, u.uScreenToUvX, u.uScreenToUvY);
  if (tapsVal > 1) {
    const Vp = before.Vi || Vi;
    gl.uniform4f(u.uVi0p, poseWas[0], poseWas[1], poseWas[2], 0);
    gl.uniform4f(u.uVi1p, poseWas[3], poseWas[4], poseWas[5], 0);
    bindUvRows(Vp, u.uScreenToUvXp, u.uScreenToUvYp);
  }
  if (u.uSkipSymFold != null) gl.uniform1i(u.uSkipSymFold, skipSymFold ? 1 : 0);
  bindFlatChild(ctx, u, zoomChildOn, pose);
  ctx.sparks.bindOver(u, zoomChildOn);
  gl.bindVertexArray(ctx.emptyVao);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
}

// ---- the passes along the motion

// (what the levers read, filled before each call)
const flatFlowBudgetS = { currentDomain: null, flowXE: null, tapCap: 0, tierR: 0, displayFilterKnob: undefined, lowTierE: false };
const flatFlowBudgetOut = { rosetteTouchSpin: false, kTaps: 0, isTouch: false };
const flatFlowTapsS = { tentTravelE: 0, fastTouchShut: false, rosetteTouchSpin: false, FLOW_MAX_TAPS, planE: null, currentDomain: null, flowTravelE: 0 };
const flatFlowTapsOut = { n1: 0, n2: 0, useJitE: false, few: false };
// (the frame's passes, first to last n0, n1 and n2 moments, over reachE steps of which `soft` are the soft end; a pass of one moment is none)
const passesOut = { n0: 1, n1: 0, n2: 0, passesE: 2, reachE: 0, soft: 0, useJitE: false };

/** How far a flat picture's exposure of `px` goes, as its glow takes it (fluid-bloom-gl.js): a unit of a flat pattern is a quarter of the curved plane's, beside its streams. */
export const flatSmear = (px, scaleE) => px / (4 * scaleE);

// How many moments the frame has, in how many passes, and over how much of the way: told to the meter (ctx.lastFlowTaps).
function planFlatPasses(ctx, frame, lowTierE, f) {
  const { flowXE, grownE, flowTravelE, shutOpenE, latticeE, sweepStepsE } = f;
  const { shutOpen } = frame;
  const currentDomain = ctx.currentDomain;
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
  const prevTravel = trackPlaneTravel(ctx, frame, flowXE, grownE);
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
  // (as on the hyperbolic plane; and moments that stand so near want no jitter)
  const one = fTaps.few || !flag('fluid.onePassShutter') ? 0 : onePassMoments({ n0, n1, n2 }, tentTravelE * (1 + soft) * frame.curDpr, soft, FLOW_MAX_TAPS);
  if (one) { n0 = n1 = 1; n2 = one; }
  const passesE = n0 > 1 ? 3 : n1 > 1 ? 2 : 1, momentsE = n0 * n1 * n2;
  // (the plan's jitter is of its n1 * n2 moments; where the soft end changed them, the same rule of the moments taken)
  const useJitE = one ? false : soft > 0 ? !!(currentDomain.rosette && flowTravelE > momentsE * 0.9) : fTaps.useJitE;
  // (tentTravel: the way the picture goes over the step it is exposed over, T, its soft end left out; flowTravelE is
  //  over the whole of `open`. `steps`: the whole exposure in those steps; `effective`: the moments in one of them)
  ctx.lastFlowTaps = {
    n0, n1, n2, total: (n0 > 1 ? n0 : 0) + (n1 > 1 ? n1 : 0) + n2, effective: Math.floor(momentsE / (1 + soft) + 1e-9), passes: passesE, jitter: useJitE,
    // A rotation cap can shorten the base step. Keep the actual
    // camera span separate from the normalized profile above.
    tentTravel: tentTravelE, prevTravel, steps: 1 + soft, coveredSteps: reachE,
  };
  ctx.smear = flatSmear(tentTravelE * (1 + soft), frame.scaleE);
  const p = passesOut;
  p.n0 = n0; p.n1 = n1; p.n2 = n2; p.passesE = passesE; p.reachE = reachE; p.soft = soft; p.useJitE = useJitE;
  return p;
}

const planeJitStep = new Float64Array(4);   // (the plane pass's uJitStep, as fillPlaneTapMats leaves it)

/** The frame, by the passes along the motion `f` (measureFlatFlow, where canFlowBlurE). */
export function exposeFlatFlow(ctx, frame, F, f) {
  const { W, H, wPx, hPx, cx, cy, scaleE, turnVal } = frame;
  const { gl, shutSharpFbo, shutTmpFbo, shutTmpSrgb } = ctx;
  const { flowXE, grownE, latticeE } = f;
  const { n0, n1, n2, passesE, reachE, soft, useJitE } = planFlatPasses(ctx, frame, F.lowTierE, f);

  // (this pass, and each after it, begins on an empty target: drawFullscreen, gl-utils.js, has why)
  gl.bindFramebuffer(gl.FRAMEBUFFER, shutSharpFbo.fbo);
  ctx.syncViewport(wPx, hPx);
  gl.clearColor(0, 0, 0, 0);
  gl.clear(gl.COLOR_BUFFER_BIT);
  drawFlatDisplay(ctx, frame, F, displayOf(ctx, 'displayEP', F), 0, 0, 0, shutTmpSrgb);
  countPasses(ctx, 1);

  const fp = ctx.flowPlaneFastP;
  const fu = fp.u;
  const flowTapsBuf = ctx.flowTapsBuf;
  const latMode = latticeE ? (latticeE.mode || 0) : 0;
  const runPlanePass = (srcTexObj, dstFboObj, tau0, tau1, taps, dstLin, jitterOn, softNow) => {
    gl.bindFramebuffer(gl.FRAMEBUFFER, dstFboObj);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(fp.prog);
    gl.bindVertexArray(ctx.emptyVao);
    gl.uniform1i(fu.uSrc, srcTexObj.attach(0));
    gl.uniform1f(fu.uSrcFlipY, 0.0);
    gl.uniform1f(fu.uSrcLinear, shutTmpSrgb ? 1.0 : 0.0);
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
    // (the moments' maps, by the plane shutter's one rule, chain-gl-geom.js; the middle of each moment's share unless
    //  the pixel's phase places it)
    const pureTrans = fillPlaneTapMats(flowTapsBuf, planeJitStep, flowXE, tau0, tau1, taps, jitterOn ? 0.0 : 0.5, scaleE, grownE * tau0, grownE * tau1, 0, 1);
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
    runPlanePass(srcE, dstE.fbo, -0.5 * span0, 0.5 * span0, n0, shutTmpSrgb, useJitE, 0);
    srcE = shutTmpFbo;
    dstE = shutSharpFbo;
  }
  if (n1 > 1) runPlanePass(srcE, dstE.fbo, -0.5 * span1, 0.5 * span1, n1, shutTmpSrgb, useJitE && n0 === 1, 0);
  else dstE = srcE;   // (the last pass has moments enough by itself: onePassMoments)
  runPlanePass(dstE, F.mainOutFbo, 0, reachE, n2, false, false, soft);
  countPasses(ctx, passesE);
}
