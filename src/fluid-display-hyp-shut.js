// fluid-display-hyp-shut.js — a frame of the hyperbolic plane that moves: one sharp picture averaged along the isometry of
// the step in one to three passes, or, where those cannot run, every moment folded in one.

import { bindDeepUniforms, deepAsChart, deepStepPx } from './hyp-deep-zoom.js';
import { inv as hypInv, mul as hypMul } from './hyp.js';
import { bindRadialUniform, goesByLine } from './radial-chart.js';
import { fluidDarkMode } from './fluid-shaders-common.js';
import { movingScale, onePassMoments, softFlowPlan } from './fluid-quality.js';
import { so21StepToPSU, genLog } from './vendor/motion/motion-60hz.js';
import { FLOW_MAX_TAPS } from './chain-gl-shaders.js';
import { FLOW_H_MOST } from './fluid-shaders-flow-h.js';
import { TAP_PITCH_PX } from './chain-gl-geom.js';
import { afterZoom, besideZoom, radialTravelPx, zoomPivotHolds } from './exposure.js';
import { flag } from './flags.js';
import {
  toColMajor3,
  invO21Mul,
  bandCubics,
  bandInnerSpan,
  bandOuterPairs,
  fillFlowTapMatsH,
  motionInto,
  hypFlowTravelPx,
} from './fluid-gl-programs.js';
import * as plan from './plan-fluid-render.js';
import { COS_PI_12, setMeshUniforms, bindHypChildDisplay, bindHypScreenUniforms, bindInks, bindCuspDisplay } from './fluid-display-uniforms.js';
import { bindLinMipUniforms } from './fluid-display-mip.js';
import { bindPeriod, uhpPeriodPx } from './fluid-display-hyp-uv.js';
import { frameShutStep, softEndOf, bindTapLight } from './fluid-display-exposure.js';
import { countPasses } from './fluid-display-metrics.js';
import { sourceAt, strayLight, wayBack } from './fluid-hyp-source.js';
import { UHP_ID, BAND_ID } from './chart-ids.js';
import { isStripGeom } from './strip-chart.js';

const ZERO_FLOW_X = Object.freeze({ k: 0, br: 0, bi: 0 });

// Pre-allocated scratch containers reused across render() frames (zero hot-path allocations).
const invO21Scratch = new Float64Array(9);

// ---- the display's own pass

/** From this zoom on the ink's relief goes by the ink beside each pixel (inkSlope, fluid-shaders-parts-h.js). */
const RELIEF_FROM = 1.25;
/** What the display's programs are told of the picture, its ink and its cusps (F: fluid-display-hyp.js), at outW x outH. */
export function bindCommonDisplayHUniforms(ctx, frame, F, u, outW, outH, filterVal, cusps, box = null) {
  const { gl, currentDomain } = ctx, side = ctx.shownSide?.() ?? ctx.texSide(ctx.DYE_RES);
  bindHypScreenUniforms(ctx, frame, F, u, outW, outH, box);
  gl.uniform1i(u.uDye, F.shownDyeFbo.attach(0));
  bindLinMipUniforms(gl, u, F.linMipObjH, side, 8);
  gl.uniform1f(u.uDark, fluidDarkMode(frame.dark, frame.args?.jets));
  if (u.uOverlay != null) gl.uniform1f(u.uOverlay, frame.overlay ? 1.0 : 0.0);
  gl.uniform1i(u.uDyeRes, side);
  gl.uniform1i(u.uFilter, filterVal);
  if (u.uUseMip != null) gl.uniform1f(u.uUseMip, F.didMip ? 1.0 : 0.0);
  if (u.uHasFunnel != null) gl.uniform1i(u.uHasFunnel, currentDomain && currentDomain.hasFunnel ? 1 : 0);
  if (u.uMsCascade != null) gl.uniform1f(u.uMsCascade, ctx.multiscale ? 1.0 : 0.0);
  if (u.uSimTime != null) gl.uniform1f(u.uSimTime, ctx.simTime);
  if (u.uDyeOnly != null) gl.uniform1i(u.uDyeOnly, ctx.dyeOnly ? 1 : 0);
  // (five looks more at every pixel: in a picture that stands and is zoomed into, where one sees an edge of the ink so near, or that shows a film, whose edges are so short. A moving one is averaged)
  // (nor in one that a figure wears, which stands nearer only to have more pixels where that reads it)
  if (u.uReliefRead != null) gl.uniform1f(u.uReliefRead, filterVal === 0 && !ctx.dyeOnly && !frame.shut && ((frame.zoom > RELIEF_FROM && !ctx.worn) || ctx.filmShown?.()) ? 1.0 : 0.0);
  bindCuspDisplay(ctx, u, cusps);
}

// (what a pass has of its own, written before each: its target's size; its moments, how much of the way back to prevM they
//  cover and the turn of their noise; what the fine window fades by; whether it is the shutter's sharp picture, and then when
//  that one is taken and what it shows: sourceAt, fluid-hyp-source.js)
const displayPass = { outW: 0, outH: 0, nTaps: 0, open: 0, turn: 0, mAlphaR: 0, activePlay: false, opaqueRim: 0, dstLinear: 0, prevM: null, flowX: null, source: null };

// The picture folded pixel by pixel, sharp (nTaps 0) or at each of the pass's moments.
function drawDisplayHPass(ctx, frame, F, dispH, p) {
  const { G, before } = frame;
  const { gl, currentDomain } = ctx, u = dispH.u;
  const { nTaps, prevM, flowX, source } = p, M = source ? source.M : F.M;
  gl.useProgram(dispH.prog);
  bindCommonDisplayHUniforms(ctx, frame, F, u, p.outW, p.outH, frame.shutFilter, F.showCusps, source);
  // (past 16 times the fine window is the picture, and the whole grid under it has a texel of many px: there no smear fades it out)
  bindHypChildDisplay(ctx, frame, u, F.hypChildOn, G.deep ? 0 : nTaps, G.deep ? 0 : p.mAlphaR, p.activePlay, source?.back ? source.E : null);
  gl.uniformMatrix3fv(u.uPicToDom, false, toColMajor3(M, ctx.mat3Scratch));
  frame.uhpPeriod = bindPeriod(gl, u, currentDomain, M, G, nTaps > 1 ? prevM : null);
  // (what is asked of the fold once the picture is painted is asked at this frame's own pose)
  if (source?.back) frame.uhpPeriod = uhpPeriodPx(currentDomain, F.M, G);
  gl.uniform1i(u.uTaps, nTaps);
  gl.uniform1f(u.uOpen, p.open);
  gl.uniform1f(u.uTurn, p.turn);
  if (u.uZoomLogDelta != null) gl.uniform1f(u.uZoomLogDelta, nTaps > 1 && (G.deep || (G.chartId !== UHP_ID && G.chartId !== BAND_ID)) ? before?.zoomLogDelta || 0 : 0);
  if (u.uZoomOffset != null && nTaps > 1) {
    if (G.deep) {
      gl.uniform2f(u.uZoomOffset, frame.W * 0.5 - (before?.zoomOffsetX || 0), frame.H * 0.5 - (before?.zoomOffsetY || 0));
    } else {
      gl.uniform2f(u.uZoomOffset, before?.zoomOffsetX || 0, before?.zoomOffsetY || 0);
    }
  }
  if (prevM) gl.uniformMatrix3fv(u.uPicToDomPrev, false, toColMajor3(prevM, ctx.mat3Scratch));
  gl.uniform1i(u.uWallCount, F.wallCount);
  gl.uniform1i(u.uMaxFoldSteps, ctx.MAX_FOLD_STEPS);
  gl.uniform1f(u.uInradiusCosh, ctx.inradiusCosh);
  if (u.uOpaqueRim != null) gl.uniform1f(u.uOpaqueRim, p.opaqueRim);
  if (u.uDstLinear != null) gl.uniform1f(u.uDstLinear, p.dstLinear);
  if (u.uFlowGen != null) {
    if (flowX) {
      const fd = flowX.br * flowX.br + flowX.bi * flowX.bi - flowX.k * flowX.k;
      gl.uniform4f(u.uFlowGen, flowX.k || 0, flowX.br || 0, flowX.bi || 0, fd);
    } else gl.uniform4f(u.uFlowGen, 0, 0, 0, 0);
  }
  bindInks(gl, u, currentDomain?.colorSym || null, source ? source.perm : frame.picToDom?.colorPerm);
  gl.bindVertexArray(ctx.emptyVao);
  gl.drawArrays(gl.TRIANGLES, 0, F.drawVerts);
}

// ---- the way of the picture over the exposure

// (written again at each frame: the isometry of the step as a flow, flowX, and that of the step before where it went another
//  way or at another pace, before, with how much longer than this one it is, 1 or more, longer; the log of a zoom about a point
//  beside it, radial; and the picture's way over the part of the step that is exposed, stepOpen; the shutter's two targets are
//  baseW x baseH, of which this frame paints shutW x shutH)
const hypFlow = { stepOpen: 0, radial: 0, flowX: null, before: null, longer: 1, flowTravelPx: 0, tabletUhpFlow: false, shortPasses: false, lowBlur: false, baseW: 0, baseH: 0, shutW: 0, shutH: 0 };

// In the common disc coordinates the velocity is b + 2ikz - conj(b)z²,
// plus a radial term r*z. Averaging the dot product over the unit disc
// cancels the cross terms. The mean squared radius is 1/2 and the mean
// fourth power 1/3, giving weights 4/3, 2, 1/2 for b, k, r.
function flowDot(a, r, b, s) {
  return 8 * (a.br * b.br + a.bi * b.bi) + 12 * a.k * b.k + 3 * r * s;
}

// How far back the soft end may go: the part of the preceding travel in
// this step's direction. A reversal has none.
// A mirror crossing alone is harmless: the common reflection cancels
// in M⁻¹ * before.M, leaving both generators in picture coordinates.
// Where the step before went another way or at another pace, f.before is
// its flow: beyond this step the last pass follows that, up to half as
// fast again as this one, and the earlier passes fill as much more
// between two moments. (A zoom goes on as it does.)
function previousFlowTravel(ctx, frame, f) {
  const { flowX: X, radial } = f;
  const p = ctx.lastHypFlow;
  if (!(frame.stepBeforePx > 0) || p.at !== ctx.renderCount - 1 || p.domain !== ctx.domainSeq
      || p.chart !== frame.G.chartId || p.angle !== frame.uhpAngle) return 0;
  // Equal changes of radius about different points can move the
  // same pixel in opposite directions. End the trail at a pivot change,
  // unless the two ways part by less than can be told (exposure.js). A step
  // without a zoom has no pivot: two fingers that slide have many of those.
  const pivotBaseX = frame.G.deep ? frame.W * 0.5 : frame.cx;
  const pivotBaseY = frame.G.deep ? frame.H * 0.5 : frame.cy;
  if (radial && p.radial && !zoomPivotHolds(pivotBaseX - (frame.before.zoomOffsetX || 0) - p.pivotX,
    pivotBaseY - (frame.before.zoomOffsetY || 0) - p.pivotY, radial)) return 0;
  const dot = flowDot(X, radial, p.X, p.radial);
  if (!(dot > 0)) return 0;
  const now = flowDot(X, radial, X, radial), was = flowDot(p.X, p.radial, p.X, p.radial);
  const alignment = dot / Math.sqrt(now * was), alike = alignment >= 1 - 1e-12;
  if (!(alignment > 1e-12)) return 0;
  if (!radial && !p.radial && !(alike && Math.abs(was - now) <= 1e-9 * now)) {
    const longer = Math.sqrt(was / now), pace = Math.min(1, 1.5 / longer);
    f.before = { k: pace * p.X.k, br: pace * p.X.br, bi: pace * p.X.bi };
    f.longer = Math.max(1, pace * longer);
  }
  return alike ? frame.stepBeforePx : alignment * frame.stepBeforePx;
}

// (what the levers read, filled before each call)
const flowShortPassesS = { G: null, fastTouchShut: false };
const flowShortPassesOut = { tabletUhpFlow: false, shortPasses: false };
const hypFlowLowBlurS = { tapCap: 0, tierR: 0, gpuHot: false, G: null, wPx: 0, hPx: 0, displayFilterKnob: undefined, stepRateKnob: undefined };
const flowPassesS = { fastTouchShut: false, tabletUhpFlow: false, lowBlur: false, tentTravel: 0, FLOW_MAX_TAPS, shortPasses: false };
const flowPassesOut = { n0: 1, n1: 0, n2: 0, passes: 2 };

/**
 * The frame as its flow is told: itself, or, for a slide past 16 times, the same picture told by its chart (`toCamera`: the way from the chart's
 * frame to the deep camera's), so that a slide goes through the same passes there as before. (Until Sat 26 Dec 2026 such a slide was exposed in
 * one pass of eight moments, and the fine window over it in none: the streams stood in it as sharp as at rest, one picture beside the next.)
 */
function flowFrameOf(frame, M) {
  const { G, W, H, shut, before } = frame, c = G.deep && shut && before.M && (!before.zoomLogDelta || slidBeside(frame, M)) ? deepAsChart(G, W, H) : null;
  if (!c) return frame;
  // (a zoom beside it is told from the chart's middle there, and the camera tells it from the pane's)
  const { cx, cy, Rpx } = c.G, seen = before.zoomLogDelta ? { ...before, zoomOffsetX: before.zoomOffsetX + cx - 0.5 * W, zoomOffsetY: before.zoomOffsetY + cy - 0.5 * H } : before;
  return Object.assign(Object.create(frame), { G: c.G, cx, cy, Rpx, before: seen, toCamera: c.T, camera: G.deep });
}
/** Past 16 times: did the plane slide beside the zoom, by what can be seen? (Two fingers that slide zoom a little too. Until Mon 28 Dec 2026 such a picture was exposed along the zoom alone, and stood sharp.) */
const slidBeside = ({ G, W, H, before }, M) => deepStepPx(G.deep, W, H, invO21Mul(M, before.M, invO21Scratch)).far > 0.25;

function measureHypFlow(frame, M, f) {
  const { W, H, cx, cy, Rpx, G, before, shut, useFastShutter, camera, toCamera } = frame;
  const stepOpen = f.stepOpen = frameShutStep(frame);
  // Always measure the exposed step. Halving a double turn's chord can
  // make a half turn look stationary and disable the flow passes entirely.
  const sShort = flowShortPassesS;
  const radial = f.radial = shut ? before.zoomLogDelta || 0 : 0;
  sShort.G = G; sShort.fastTouchShut = frame.fastTouchShut;
  const { tabletUhpFlow, shortPasses } = plan.flowShortPasses(frame.devNow, sShort, flowShortPassesOut);
  f.tabletUhpFlow = tabletUhpFlow; f.shortPasses = shortPasses;
  f.flowX = f.before = null;
  f.longer = 1;
  f.flowTravelPx = 0;
  if (shut && useFastShutter && G.deep && radial) {
    // (with a slide beside it, and no chart that has the digits for both, each moment is folded by itself: exposeHypOnce)
    f.flowX = slidBeside(frame, M) ? null : ZERO_FLOW_X;
    const pvX = W * 0.5 - (before.zoomOffsetX || 0);
    const pvY = H * 0.5 - (before.zoomOffsetY || 0);
    const maxR = Math.max(
      Math.hypot(pvX, pvY), Math.hypot(W - pvX, pvY),
      Math.hypot(pvX, H - pvY), Math.hypot(W - pvX, H - pvY)
    );
    f.flowTravelPx = maxR * Math.abs(radial) * stepOpen;
  } else if (!G.deep && shut && useFastShutter && before && before.M && M) {
    const Sstep = invO21Mul(M, before.M, invO21Scratch);
    f.flowX = genLog(so21StepToPSU(camera ? hypMul(hypInv(toCamera), hypMul(Sstep, toCamera)) : Sstep), 1.0);
    f.flowTravelPx = camera ? deepStepPx(camera, W, H, Sstep).far * stepOpen : hypFlowTravelPx(G, W, H, f.flowX, stepOpen, Rpx);
    if (radial) f.flowTravelPx += radialTravelPx(radial, G.chartId === BAND_ID || G.chartId === UHP_ID || isStripGeom(G) ? Infinity : Rpx, cx, cy, W, H, before.zoomOffsetX, before.zoomOffsetY) * stepOpen;
  }
}

// How large the moving picture is painted before the passes go over it.
function sizeHypShutter(ctx, frame, f) {
  const { wPx, hPx, wholePx, wholeDpr, G, tierR, tapCap, shutOpen, baseShutScale } = frame;
  // (the hot card and the two knobs are read at every call, in their order: each read does nothing else)
  const sBlur = hypFlowLowBlurS;
  sBlur.tapCap = tapCap; sBlur.tierR = tierR; sBlur.gpuHot = ctx.gpuHot; sBlur.G = G; sBlur.wPx = wPx / ctx.softer.size; sBlur.hPx = hPx / ctx.softer.size;
  sBlur.displayFilterKnob = ctx.readKnob('fluid.displayFilter'); sBlur.stepRateKnob = ctx.readKnob('fluid.stepRate');
  f.lowBlur = plan.hypFlowLowBlur(ctx.dev, sBlur) || (wholePx > 6e6 && frame.mAlphaR > 0.20);
  // Allocate shutter FBOs at full device baseline (baseShutScale) once at rest and scale the active
  // viewport + uSrcScale during movingTouch (0.75x on tablet, 0.67x on phone) for zero FBO reallocation
  // and smooth restoration at rest without any pixel-intensity discontinuity.
  f.baseW = Math.max(64, Math.round(wPx * baseShutScale));
  f.baseH = Math.max(64, Math.round(hPx * baseShutScale));
  if ((frame.leastShutScale < 1 || frame.farShutScale < 1) && f.flowX) {
    const hiResLeast = wholePx > 4e6 ? Math.max(0.55, Math.sqrt(3.6e6 / wholePx)) : 1.0;
    // The smear is that of the place that goes the furthest. On a disc and along a strip the picture's middle goes half as far or
    // more. Across a strip it goes a sixth as far, and in a turn about it not at all: what is seen sharp there keeps its size, so
    // a long smear counts for no more than twice the middle's.
    const px = f.stepOpen / Math.max(1e-6, shutOpen) * wholeDpr, smear = f.flowTravelPx * px;
    const middle = 2 * Math.hypot(f.flowX.br, f.flowX.bi) * f.stepOpen * G.originScale * px;
    ctx.curShutScale = movingScale(smear, Math.min(frame.leastShutScale, hiResLeast), frame.farShutScale, Math.min(smear, 2 * middle));
  }
  const curShutScale = ctx.curShutScale;
  f.shutW = Math.max(64, Math.min(f.baseW, Math.round(wPx * curShutScale)));
  f.shutH = Math.max(64, Math.min(f.baseH, Math.round(hPx * curShutScale)));
}

// ---- the passes along the flow

// (the frame's passes, first to last n0, n1 and n2 moments, over reachT steps of which `soft` are the soft end; a pass of one moment is none)
const passesOut = { n0: 1, n1: 0, n2: 0, passes: 2, reachT: 0, soft: 0 };

// How many moments the frame has, in how many passes, and over how much of the way: told to the meter (ctx.lastFlowTaps).
function planHypPasses(ctx, frame, f) {
  const { flowX, radial, shortPasses } = f;
  const tentT = f.stepOpen;
  const tentTravel = f.flowTravelPx;
  const sPasses = flowPassesS;
  sPasses.fastTouchShut = frame.fastTouchShut; sPasses.tabletUhpFlow = f.tabletUhpFlow; sPasses.lowBlur = f.lowBlur; sPasses.tentTravel = tentTravel; sPasses.shortPasses = shortPasses;
  const fPasses = plan.flowPasses(ctx.dev, sPasses, flowPassesOut);
  let n0 = fPasses.n0, n1 = fPasses.n1, n2 = fPasses.n2;
  const couldExtend = frame.shutFrames > 1 && frame.stepBeforePx > 0;
  frame.stepBeforePx = previousFlowTravel(ctx, frame, f);
  const soft = softEndOf(ctx, frame, tentTravel), reachT = tentT * (1 + soft);
  if (!(soft > 0)) { f.before = null; f.longer = 1; }
  // Keep the sample spacing through a reversal, even on a long swipe.
  // The first swipe after rest keeps the touch budget of flowPasses.
  if (soft > 0 || ((!shortPasses || couldExtend) && tentTravel > n0 * n1 * n2 * TAP_PITCH_PX)) {
    ({ n0, n1, n2 } = softFlowPlan({ n1, n2 }, tentTravel * (1 + soft), shortPasses));
  }
  // (a phone, and a tablet under a finger, read so few moments in their two passes that one is no gain)
  const one = shortPasses || !flag('fluid.onePassShutter') ? 0 : onePassMoments({ n0, n1, n2 }, tentTravel * (1 + soft) * frame.curDpr * Math.max(f.shutW / frame.wPx, f.shutH / frame.hPx), soft, FLOW_H_MOST);
  if (one) { n0 = n1 = 1; n2 = one; }
  const passes = n0 > 1 ? 3 : n1 > 1 ? 2 : 1;
  ctx.lastFlowTaps = {
    // Density is per camera step. A partial exposure packs the same
    // moments into a shorter distance and leaves part of the step bare.
    n0, n1, n2, total: (n0 > 1 ? n0 : 0) + (n1 > 1 ? n1 : 0) + n2, effective: Math.floor(n0 * n1 * n2 / reachT + 1e-9), passes, jitter: false,
    tentTravel, prevTravel: frame.stepBeforePx, steps: reachT,
  };
  // (the middle's way, or its turn or its zoom where that is more: the fastest place of a half-plane goes ten times as far)
  ctx.smear = reachT * Math.max(2 * Math.hypot(flowX.br, flowX.bi), 2 * Math.abs(flowX.k), Math.abs(radial));
  const p = passesOut;
  p.n0 = n0; p.n1 = n1; p.n2 = n2; p.passes = passes; p.reachT = reachT; p.soft = soft;
  return p;
}

// What the flow's program is told once a frame (`source`: the sharp picture's place). Gives whether its passes can keep to the
// disc's own mesh.
function bindFlowProgram(ctx, frame, F, f, fu, source) {
  const { W, H, cx, cy, Rpx, curDpr, G, before, camera } = frame, { radial } = f;
  const gl = ctx.gl, isUhpF = G.chartId === UHP_ID || G.chartId === BAND_ID;
  // The disc and Klein flows stay inside the disc. Clamping a tap to the
  // viewport also stays inside when the centre is on screen. Leave room
  // for the final AA edge and two bilinear reads at the active resolution.
  // (A zoom's rim goes over what lies outside of it: fluid-shaders-flow-h.js.)
  const boundDisc = !radial && !G.deep && !isUhpF && !source.wide && cx >= 0 && cx <= W && cy >= 0 && cy <= H
    && Rpx < Math.hypot(Math.max(cx, W - cx), Math.max(cy, H - cy));
  const guard = 4 * Math.max(W / f.shutW, H / f.shutH, 1 / curDpr);
  setMeshUniforms(gl, fu, cx, cy, W, H, boundDisc ? F.meshMode : 0, (Rpx + guard) / COS_PI_12, H);
  gl.uniform1i(fu.uChart, G.chartId);
  bindDeepUniforms(gl, fu, G);
  bindRadialUniform(gl, fu, G);
  const foot = source.H - source.t;   // (the window's top, from the source's foot: the flow's program counts from the foot up)
  gl.uniform4f(fu.uRect, cx + source.l, foot - cy, G.deep ? 1 : Rpx, radial);
  if (radial) {
    if (G.deep) {
      gl.uniform2f(fu.uZoomOffset, W * 0.5 - (before.zoomOffsetX || 0), H * 0.5 + (before.zoomOffsetY || 0));
    } else {
      gl.uniform2f(fu.uZoomOffset, (before.zoomOffsetX || 0) / Rpx, -(before.zoomOffsetY || 0) / Rpx);
    }
  }
  gl.uniform3f(fu.uAbout, cx - (before.zoomOffsetX || 0) + source.l, foot - cy + (before.zoomOffsetY || 0), radial && camera ? 1 : 0);
  gl.uniform4f(fu.uUhp, foot - G.y0, G.S, G.cosA, G.sinA);
  gl.uniform2f(fu.uCssSize, source.W, source.H);
  if (fu.uSrcScale != null) gl.uniform2f(fu.uSrcScale, f.shutW / f.baseW, f.shutH / f.baseH);
  gl.uniform1f(fu.uDpr, curDpr);
  gl.uniform1f(fu.uSrcFlipY, 0.0);
  return boundDisc;
}

const bandReads = new Float32Array(8);

// The passes `p` over the sharp picture `source`, into the frame.
function runHypPasses(ctx, frame, F, f, p, source) {
  const { W, H, wPx, hPx, G, camera } = frame, { mainOutFbo } = F;
  const { gl, shutSharpFbo, shutTmpFbo, shutTmpSrgb } = ctx;
  const { radial, flowX, shutW, shutH } = f, { n0, n1, n2, reachT, soft } = p;
  const fp = ctx.flowFluidHP, fu = fp.u, isUhpF = G.chartId === UHP_ID || G.chartId === BAND_ID, byLine = goesByLine(G), flowTapsBuf = ctx.flowTapsBuf;
  gl.useProgram(fp.prog);
  const boundDisc = bindFlowProgram(ctx, frame, F, f, fu, source);
  let averaged = false;                    // (the sharp picture's own texture has the second of three passes later on)

  const runFlowPass = (outFbo, w, h, srcFbo, srcLin, dstLin, rim, tapsCount, tau0, tau1, softNow) => {
    if (G.chartId === BAND_ID && !radial && !rim && !softNow && tau0 === -tau1) {
      const span = bandInnerSpan(flowX, tau1 - tau0, tapsCount, G.S * (G.upright ? shutH / source.H : shutW / source.W));
      if (span) {
        // Report actual texture reads, keeping the equivalent exposure
        // density and the outer pass's interval spacing unchanged.
        ctx.lastFlowTaps.total -= tapsCount - 2;
        tapsCount = 2;
        tau0 = -span / 2;
        tau1 = span / 2;
      }
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, outFbo);
    if (outFbo === mainOutFbo) ctx.syncViewport(w, h);
    // No stale corners on reused targets, and nothing of what they held read back (drawFullscreen, gl-utils.js).
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform2f(fu.uDstInv, 1 / w, 1 / h);
    if (rim) gl.uniform4f(fu.uDstBox, W, H, source.l, source.H - source.t - H);
    else gl.uniform4f(fu.uDstBox, source.W, source.H, 0, 0);
    gl.uniform1i(fu.uSrc, srcFbo.attach(0));
    gl.uniform1f(fu.uSrcLinear, srcLin);
    gl.uniform1f(fu.uDstLinear, dstLin);
    gl.uniform1f(fu.uApplyRim, rim);
    gl.uniform1f(fu.uFromSharp, srcFbo === shutSharpFbo && !averaged ? 1 : 0);
    averaged = true;
    gl.uniform1i(fu.uTaps, tapsCount);
    const dt = (tau1 - tau0) / tapsCount;
    gl.uniform1f(fu.uFirstSpan, Math.min(2, dt / Math.abs(tau0 + dt / 2)));
    fillFlowTapMatsH(flowTapsBuf, flowX, tau0, tau1, tapsCount, isUhpF, G.cosA, G.sinA, (isUhpF || byLine) && !camera ? radial : 0, byLine ? afterZoom : besideZoom);
    if (rim && f.before) {
      // (beyond this step the picture is followed along the one before, as it really came)
      for (let j = Math.ceil(1 / dt - 0.5); j < tapsCount; j++) {
        const g = wayBack(flowX, f.before, (j + 0.5) * dt, source.back);
        motionInto(flowTapsBuf, 4 * j, g[0], g[1], g[2], g[3], isUhpF, G.cosA, G.sinA);
      }
    }
    if (G.chartId === BAND_ID) {
      // Combining samples requires bilinear filtering in linear light,
      // equal weights and matching source and destination texel centres.
      const pairs = !radial && rim && !source.back && !softNow && srcLin && w === shutW && h === shutH &&
        Math.abs(flowX.bi) + Math.abs(flowX.k) <= 1e-12
        ? bandOuterPairs(bandReads, 2 * flowX.br * G.sinA * tau1 * G.S * (G.upright ? h / H : w / W), tapsCount) : 0;
      gl.uniform1i(fu.uBandPairs, pairs);
      if (pairs) gl.uniform2fv(fu.uBandReads, bandReads);
      gl.uniform1i(fu.uBandCubics, rim || radial ? 0 : bandCubics(f.flowTravelPx * (tau1 - tau0) / f.stepOpen, G.S, tapsCount));
    }
    if (radial) {
      // Same midpoints as the camera matrices. Centre the inner passes
      // on zero so their scales multiply to the full exposure's scale.
      // (The sharp picture has this frame's radius whenever it was taken: the last pass counts the scale from now.)
      const stride = radial * (tau1 - tau0) / tapsCount, from = rim ? tau0 + source.back : tau0;
      gl.uniform2f(fu.uRadiusStep, Math.exp(radial * from + stride / 2), Math.exp(stride));
    }
    gl.uniform4fv(fu.uTapsMat, flowTapsBuf);
    bindTapLight(ctx, fu, tapsCount, softNow);
    gl.drawArrays(gl.TRIANGLES, 0, boundDisc ? F.drawVerts : 3);
  };
  const srgbF = shutTmpSrgb ? 1.0 : 0.0;
  // Only the last pass spans the exposure. Each earlier pass fills one interval of the next,
  // centred on its midpoint. The n0 * n1 * n2 moments then cover [0, reachT] evenly, none
  // ahead of this pose, and none beyond the previous one but the soft end's, whose shape the
  // last pass's weights are: each is told by its way from the source's own moment.
  // (An earlier pass fills its intervals along this step, those of the step before too: a
  // seventh of a step at the most, or as much more as that one is longer. Then the first of
  // them begins ahead of this pose, by a quarter of an interval at the most.)
  // Reuse the same two offscreen textures. (Where the last pass has moments enough by itself there is no
  // earlier one, and it reads the sharp picture: onePassMoments.)
  const span1 = reachT / n2 * f.longer;
  let src = shutSharpFbo, dst = shutTmpFbo;
  if (n0 > 1) {
    const span0 = span1 / n1;
    runFlowPass(dst.fbo, shutW, shutH, src, srgbF, srgbF, 0.0, n0, -0.5 * span0, 0.5 * span0, 0);
    src = shutTmpFbo;
    dst = shutSharpFbo;
  }
  if (n1 > 1) runFlowPass(dst.fbo, shutW, shutH, src, srgbF, srgbF, 0.0, n1, -0.5 * span1, 0.5 * span1, 0);
  else dst = src;
  runFlowPass(mainOutFbo, wPx, hPx, dst, srgbF, 0.0, 1.0, n2, -source.back, reachT - source.back, soft);
}

// The frame's one sharp picture (fluid-hyp-source.js): the middle moment's of its exposure `p`, and as far past the window as the
// rest of it is read. (The last 15 % of a whole soft end have a fiftieth of the light: it is not made coarser for them.)
// Where the plane is not carried, under a zoom alone, it is this frame's own, and in a deep view; and so is an even slide's along
// the band, which is read at the texels' own centres (bandOuterPairs).
function sourceOf(ctx, frame, F, f, p) {
  const { W, H, G, camera } = frame, { flowX } = f, half = p.reachT / 2;
  const own = !!camera || Math.abs(flowX.bi) + Math.abs(flowX.k) <= 1e-12 && (Math.abs(flowX.br) <= 1e-12 || (G.chartId === BAND_ID && !(p.soft > 0)));
  return sourceAt(G, W, H, ctx.currentDomain.walls || [], F.M, frame.picToDom?.colorPerm || null, flowX, own ? 0 : half, own ? 0 : half * (1 - 0.15 * p.soft), f.before, ctx.currentDomain.colorSym);
}

// The frame, by the passes along its flow (`seen`: the frame as that is told, flowFrameOf).
function exposeHypFlow(ctx, frame, seen, F, f) {
  const { W, H, cx, cy, G, before } = seen, gl = ctx.gl;
  const p = planHypPasses(ctx, seen, f), source = sourceOf(ctx, seen, F, f, p);
  // 1. Render ONE sharp frame (single fold/px) with opaque disc interior into shutSharpFbo.
  gl.bindFramebuffer(gl.FRAMEBUFFER, ctx.shutSharpFbo.fbo);
  ctx.syncViewport(f.shutW, f.shutH);
  gl.clearColor(0, 0, 0, 0);
  gl.clear(gl.COLOR_BUFFER_BIT);
  const sharp = displayPass;
  sharp.outW = f.shutW; sharp.outH = f.shutH; sharp.nTaps = 0; sharp.open = 0.0; sharp.turn = 0.0; sharp.mAlphaR = 0; sharp.activePlay = false;
  sharp.opaqueRim = 1.0; sharp.dstLinear = ctx.shutTmpSrgb ? 1.0 : 0.0; sharp.prevM = null; sharp.flowX = null; sharp.source = source;
  drawDisplayHPass(ctx, frame, F, ctx.displayHFastP, sharp);

  // 2. Follow the exact Lie-group flow (PSU(1,1) Disc/Klein, PSL(2,R) UHP): the even average of the
  //    sharp frame along the step, from where the picture stood a frame ago to where it stands now (stepOpen, in
  //    steps: 1 is the whole way back to `before`), and behind it, where the frame is fast, the soft end.
  runHypPasses(ctx, seen, F, f, p, source);
  const history = ctx.lastHypFlow;
  history.at = ctx.renderCount;
  history.domain = ctx.domainSeq;
  history.chart = G.chartId;
  history.angle = frame.uhpAngle;
  history.X = f.flowX;
  history.radial = f.radial;
  history.pivotX = (G.deep ? W * 0.5 : cx) - (before.zoomOffsetX || 0);
  history.pivotY = (G.deep ? H * 0.5 : cy) - (before.zoomOffsetY || 0);
  countPasses(ctx, p.passes);
  // (what a deep view takes from past the window is left out of a moment, not taken from elsewhere: visibleTap, fluid-shaders-flow-h.js)
  tellStray(ctx, F, frame.G.deep ? 0 : strayLight(G, W, H, f.flowX, p.reachT, p.soft, source.back, source, f.before));
}

// How much of the frame's light belongs elsewhere (ghost-model.js, STRAY_SEEN): the shutter's part of it, `share`, or the
// fine window's, whose ink may be coarse (fluid-hyp-grain.js), by the weight the window was shown with.
function tellStray(ctx, F, share) {
  const coarse = F.hypChildOn && ctx.hypZoomGL?.coarseInk ? ctx.hypZoomGL.coarseInk() * (ctx.lastHypEffBlend || 0) : 0;
  ctx.lastFlowTaps.stray = Math.max(share, coarse);
}

/** Whether the picture goes far enough over its exposure for that to be seen: a third of a pixel, of the two steps that the shutter stands open. */
const isSmeared = (frame, f) => f.flowTravelPx * frame.shutOpen >= 0.35 * f.stepOpen;

/** What a frame that is drawn sharp says of its exposure, to the meter: one moment, or none of it where it stands. (And nothing where it moves before the shutter's programs are there, in the first moments of a visit: the meter never heard of those here, and on a flat piece it does. QUEUE.md, item 55.) */
export function tellSharp(ctx, frame, F, nTaps = 0) {
  const { stepOpen } = hypFlow, isTold = frame.shut && !ctx.isOwed?.('displayHFastP');
  ctx.lastFlowTaps = isTold ? {
    n1: Math.max(1, nTaps), n2: 0, total: Math.max(1, nTaps), effective: Math.max(1, Math.floor(nTaps / stepOpen + 1e-9)),
    passes: 1, jitter: nTaps > 0, steps: stepOpen,
  } : null;
  if (isTold) tellStray(ctx, F, 0);
}

// The frame in one pass, at the moments of the program `moments` that takes several of them; or sharp, where that is null: on a piece whose places are not kept (fluid-display-hyp-uv.js), at rest too.
// (The same step and no longer, `stepOpen` of the way back to `before`. It was `shutOpen`, twice the step, the second half beyond where the picture had stood.)
function exposeHypOnce(ctx, frame, F, f, moments) {
  const { wPx, hPx } = frame, { stepOpen } = f, nTaps = moments ? frame.nTaps : 0;
  const once = displayPass;
  once.outW = wPx; once.outH = hPx; once.nTaps = nTaps; once.open = nTaps ? stepOpen : 0; once.turn = frame.turnVal; once.mAlphaR = nTaps ? frame.mAlphaR : 0; once.activePlay = !!frame.playing;   // (drawn sharp, it has nothing to hide its window by)
  once.opaqueRim = 0.0; once.dstLinear = 0.0; once.prevM = nTaps ? frame.before.M : null; once.flowX = frame.G.deep || !nTaps ? null : f.flowX; once.source = null;
  drawDisplayHPass(ctx, frame, F, moments || (frame.useFastShutter ? ctx.displayHFastP : ctx.ensureDisplayHP()), once);
  tellSharp(ctx, frame, F, nTaps);
}

/**
 * So deep that no chart can tell a slide to the passes (by the rim from some 4,500 times on: deepAsChart), every slide is exposed by the display itself. Its program is made as the picture comes to stand there. Asked for by
 * the hand that slides, it came 0.7 s into the drag: until then the streams stood sharp beside one another, and then everything stood for a third of a second (15,000 times, on the tests' card, Mon 28 Dec 2026).
 */
export function prepareDeepSlide(ctx, { shut, useFastShutter, G, W, H }) {
  if (G.deep && !shut && useFastShutter && !ctx.programs?.['moments.H'] && !deepAsChart(G, W, H)) ctx.momentsProgram('H', ctx.isOwed?.('flowFluidHP') ? null : 'flowFluidHP');
}

// (how the frame at hand is drawn: its way as the passes are told it, and the program that takes several moments of it in one pass, or null)
const how = { seen: null, moments: null };

/** The program of the shutter's passes, where it is there; it is begun if nobody has yet. */
const passesOf = (ctx) => ctx.peekFlowFluidHP || (ctx.hasParallelCompile ? (ctx.stageCorePending?.('H'), null) : ctx.ensureFlowFluidHP());

/**
 * How this picture is to be drawn, found out before its scene is begun, for a pass in between would end that: by the shutter's passes (F.isSmeared), at several moments in one pass, or sharp (F.isSharp). Sharp is what stands; what goes so short a
 * way that nothing of it would be seen; and what goes further, for as long as what smears it is still being made. That one keeps the filter of a picture that stands (F.filter), for it is seen as it is.
 */
export function planHypPicture(ctx, frame, F) {
  const { useFastShutter } = frame, f = hypFlow, seen = how.seen = flowFrameOf(frame, F.M);
  measureHypFlow(seen, F.M, f);
  sizeHypShutter(ctx, seen, f);
  // (in the first moments of a visit both of the shutter's programs may be still to come: fluid-gl-compile.js, ofMotion. A picture that moves asks for them, and is drawn sharp until they are there)
  if (frame.shut) for (const key of ['displayHFastP', 'flowFluidHP']) if (ctx.isOwed?.(key)) ctx.askOwed(key);
  const goes = frame.shut && (!f.flowX || isSmeared(frame, f)), isMade = goes && !ctx.isOwed?.('displayHFastP');
  F.isSmeared = !!(isMade && useFastShutter && f.flowX && passesOf(ctx) && ctx.ensureShutFbos(f.baseW, f.baseH));
  how.moments = !isMade || F.isSmeared ? null : useFastShutter ? ctx.momentsProgram('H', 'flowFluidHP') : ctx.ensureDisplayHP();
  F.isSharp = !F.isSmeared && !how.moments;
  F.filter = goes ? frame.useBilinear : frame.shutFilter;
}

/** The picture as that has it, into F.mainOutFbo (F: fluid-display-hyp.js). (A sharp one that has its places is drawn from those there.) */
export function drawHypPicture(ctx, frame, F) {
  if (F.isSmeared) exposeHypFlow(ctx, frame, how.seen, F, hypFlow);
  else exposeHypOnce(ctx, frame, F, hypFlow, how.moments);
}
