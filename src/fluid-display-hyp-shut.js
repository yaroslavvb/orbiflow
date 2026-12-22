// fluid-display-hyp-shut.js — a frame of the hyperbolic plane that moves: one sharp picture averaged along the isometry of
// the step in two or three passes, or, where those cannot run, every moment folded in one.

import { BAND_ID } from './chart.js';
import { bindDeepUniforms } from './hyp-deep-zoom.js';
import { bindRadialUniform } from './radial-chart.js';
import { fluidDarkMode } from './fluid-shaders-common.js';
import { movingScale, softFlowPlan } from './fluid-quality.js';
import { so21StepToPSU, genLog } from './vendor/motion/motion-60hz.js';
import { FLOW_MAX_TAPS } from './chain-gl-shaders.js';
import { TAP_PITCH_PX } from './chain-gl-geom.js';
import { radialTravelPx, zoomPivotHolds } from './exposure.js';
import {
  toColMajor3,
  invO21Mul,
  bandInnerSpan,
  bandOuterPairs,
  fillFlowTapMatsH,
  hypFlowTravelPx,
} from './fluid-gl-programs.js';
import * as plan from './plan-fluid-render.js';
import { COS_PI_12, setMeshUniforms, bindHypChildDisplay, bindHypScreenUniforms, bindInkBasis, bindCuspDisplay } from './fluid-display-uniforms.js';
import { bindLinMipUniforms } from './fluid-display-mip.js';
import { uhpPeriodPx } from './fluid-display-hyp-uv.js';
import { frameShutStep, softEndOf, bindTapLight } from './fluid-display-exposure.js';

const ZERO_FLOW_X = Object.freeze({ k: 0, br: 0, bi: 0 });

// Pre-allocated scratch containers reused across render() frames (zero hot-path allocations).
const invO21Scratch = new Float64Array(9);

export function bindCommonDisplayHUniforms(ctx, frame, u, shownDyeFbo, meshMode, meshR, meshYMax, outW, outH, dprScale, filterVal, useMip, hasCusps, showCusps, hypChildOn, nTaps, mAlphaR, activePlay, linMipObj = null) {
  const gl = ctx.gl;
  bindHypScreenUniforms(ctx, frame, u, meshMode, meshR, meshYMax, outW, outH, dprScale);
  gl.uniform1i(u.uDye, shownDyeFbo.attach(0));
  bindLinMipUniforms(gl, u, linMipObj, ctx.DYE_RES, 8);
  gl.uniform1f(u.uDark, fluidDarkMode(frame.dark, frame.args?.jets));
  if (u.uOverlay != null) gl.uniform1f(u.uOverlay, frame.overlay ? 1.0 : 0.0);
  gl.uniform1i(u.uDyeRes, ctx.DYE_RES);
  gl.uniform1i(u.uFilter, filterVal);
  if (u.uUseMip != null) gl.uniform1f(u.uUseMip, useMip ? 1.0 : 0.0);
  if (u.uHasFunnel != null) gl.uniform1i(u.uHasFunnel, ctx.currentDomain && ctx.currentDomain.hasFunnel ? 1 : 0);
  if (u.uMsCascade != null) gl.uniform1f(u.uMsCascade, ctx.multiscale ? 1.0 : 0.0);
  if (u.uSimTime != null) gl.uniform1f(u.uSimTime, ctx.simTime);
  if (u.uDyeOnly != null) gl.uniform1i(u.uDyeOnly, ctx.dyeOnly ? 1 : 0);
  bindCuspDisplay(ctx, u, hasCusps, showCusps);
  bindHypChildDisplay(ctx, u, hypChildOn, nTaps, mAlphaR, activePlay);
}

function drawDisplayHPass(
  ctx, frame, dispH, M, wallCount, meshMode, meshR, meshYMax, drawVerts,
  hasCusps, showCusps, hypChildOn, useMip, outW, outH, nTaps, shutOpen, turnVal,
  mAlphaR, activePlay, opaqueRim, dstLinear, prevM, flowX, linMipObj = null
) {
  const gl = ctx.gl, u = dispH.u;
  gl.useProgram(dispH.prog);
  bindCommonDisplayHUniforms(ctx, frame, u, ctx.displayDye(), meshMode, meshR, meshYMax, outW, outH, outW / Math.max(1, frame.wPx), frame.shutFilter, useMip, hasCusps, showCusps, hypChildOn, nTaps, mAlphaR, activePlay, linMipObj);
  gl.uniformMatrix3fv(u.uPicToDom, false, toColMajor3(M, ctx.mat3Scratch));
  frame.uhpPeriod = uhpPeriodPx(ctx.currentDomain, M, frame.G, nTaps > 1 ? prevM : null);
  gl.uniform1f(u.uUhpPeriod, frame.uhpPeriod);
  gl.uniform1i(u.uTaps, nTaps);
  gl.uniform1f(u.uOpen, shutOpen);
  gl.uniform1f(u.uTurn, turnVal);
  if (u.uZoomLogDelta != null) gl.uniform1f(u.uZoomLogDelta, nTaps > 1 && frame.G.chartId !== 1 && frame.G.chartId !== BAND_ID ? frame.before?.zoomLogDelta || 0 : 0);
  if (u.uZoomOffset != null && nTaps > 1) {
    if (frame.G.deep) {
      gl.uniform2f(u.uZoomOffset, frame.W * 0.5 - (frame.before?.zoomOffsetX || 0), frame.H * 0.5 - (frame.before?.zoomOffsetY || 0));
    } else {
      gl.uniform2f(u.uZoomOffset, frame.before?.zoomOffsetX || 0, frame.before?.zoomOffsetY || 0);
    }
  }
  if (prevM) gl.uniformMatrix3fv(u.uPicToDomPrev, false, toColMajor3(prevM, ctx.mat3Scratch));
  gl.uniform1i(u.uWallCount, wallCount);
  gl.uniform1i(u.uMaxFoldSteps, ctx.MAX_FOLD_STEPS);
  gl.uniform1f(u.uInradiusCosh, ctx.inradiusCosh);
  if (u.uOpaqueRim != null) gl.uniform1f(u.uOpaqueRim, opaqueRim);
  if (u.uDstLinear != null) gl.uniform1f(u.uDstLinear, dstLinear);
  if (u.uFlowGen != null) {
    if (flowX) {
      const fd = flowX.br * flowX.br + flowX.bi * flowX.bi - flowX.k * flowX.k;
      gl.uniform4f(u.uFlowGen, flowX.k || 0, flowX.br || 0, flowX.bi || 0, fd);
    } else gl.uniform4f(u.uFlowGen, 0, 0, 0, 0);
  }
  const hasColorSym = !!(ctx.currentDomain && ctx.currentDomain.colorSym);
  const perm = (frame.picToDom && frame.picToDom.colorPerm) || [0, 1, 2];
  if (u.uColorSym != null) gl.uniform1i(u.uColorSym, hasColorSym ? 1 : 0);
  if (u.uColorPerm0 != null) gl.uniform3f(u.uColorPerm0, perm[0], perm[1], perm[2]);
  bindInkBasis(gl, u, hasColorSym ? ctx.currentDomain.colorSym.basis : null);
  gl.bindVertexArray(ctx.emptyVao);
  gl.drawArrays(gl.TRIANGLES, 0, drawVerts);
}

// In the common disc coordinates the velocity is b + 2ikz - conj(b)z²,
// plus a radial term r*z. Averaging the dot product over the unit disc
// cancels the cross terms. The mean squared radius is 1/2 and the mean
// fourth power 1/3, giving weights 4/3, 2, 1/2 for b, k, r.
function flowDot(a, r, b, s) {
  return 8 * (a.br * b.br + a.bi * b.bi) + 12 * a.k * b.k + 3 * r * s;
}

// The passes can extrapolate only along the current step. Use the part
// of the preceding travel in that direction. A reversal has none.
// A mirror crossing alone is harmless: the common reflection cancels
// in M⁻¹ * before.M, leaving both generators in picture coordinates.
function previousFlowTravel(ctx, frame, X, radial) {
  const p = ctx.lastHypFlow;
  if (!(frame.stepBeforePx > 0) || p.at !== ctx.renderCount - 1 || p.domain !== ctx.domainSeq
      || p.chart !== frame.G.chartId || p.angle !== frame.uhpAngle) return 0;
  // Equal changes of radius about different points can move the
  // same pixel in opposite directions. End the trail at a pivot change,
  // unless the two ways part by less than can be told (exposure.js).
  const pivotBaseX = frame.G.deep ? frame.W * 0.5 : frame.cx;
  const pivotBaseY = frame.G.deep ? frame.H * 0.5 : frame.cy;
  if (radial && !zoomPivotHolds(pivotBaseX - (frame.before.zoomOffsetX || 0) - p.pivotX,
    pivotBaseY - (frame.before.zoomOffsetY || 0) - p.pivotY, radial)) return 0;
  const dot = flowDot(X, radial, p.X, p.radial);
  if (!(dot > 0)) return 0;
  const scale = Math.sqrt(flowDot(X, radial, X, radial) * flowDot(p.X, p.radial, p.X, p.radial));
  const alignment = dot / scale;
  if (!(alignment > 1e-12)) return 0;
  return alignment >= 1 - 1e-12 ? frame.stepBeforePx : alignment * frame.stepBeforePx;
}

// (what the hyperbolic flow shutter's levers read, filled before each call)
const flowShortPassesS = { G: null, fastTouchShut: false };
const flowShortPassesOut = { tabletUhpFlow: false, shortPasses: false };
const hypFlowLowBlurS = { tapCap: 0, tierR: 0, gpuHot: false, G: null, wPx: 0, hPx: 0, displayFilterKnob: undefined, stepRateKnob: undefined };
const flowPassesS = { fastTouchShut: false, tabletUhpFlow: false, lowBlur: false, tentTravel: 0, FLOW_MAX_TAPS, shortPasses: false };
const flowPassesOut = { n0: 1, n1: 0, n2: 0, passes: 2 };
const bandReads = new Float32Array(8);
export function renderHyperbolicShutterComposite(
  ctx, frame, M, wallCount, meshMode, meshR, meshYMax, drawVerts,
  mainOutFbo, hasCusps, showCusps, hypChildOn, useMip = false, linMipObj = null
) {
  const {
    W, H, wPx, hPx, cx, cy, Rpx, curDpr, G, before, tierR,
    useFastShutter, tapCap, shut, nTaps, shutOpen, turnVal, baseShutScale, mAlphaR,
  } = frame;
  const gl = ctx.gl;
  const stepOpen = frameShutStep(frame);

  // Always measure the exposed step. Halving a double turn's chord can
  // make a half turn look stationary and disable the flow passes entirely.
  const sShort = flowShortPassesS;
  const radial = shut && G.chartId !== 1 && G.chartId !== BAND_ID ? before.zoomLogDelta || 0 : 0;
  sShort.G = G; sShort.fastTouchShut = frame.fastTouchShut;
  const { tabletUhpFlow, shortPasses } = plan.flowShortPasses(frame.devNow, sShort, flowShortPassesOut);
  let flowX = null;
  let flowTravelPx = 0;
  if (shut && useFastShutter && G.deep && radial) {
    flowX = ZERO_FLOW_X;
    const pvX = W * 0.5 - (before.zoomOffsetX || 0);
    const pvY = H * 0.5 - (before.zoomOffsetY || 0);
    const maxR = Math.max(
      Math.hypot(pvX, pvY), Math.hypot(W - pvX, pvY),
      Math.hypot(pvX, H - pvY), Math.hypot(W - pvX, H - pvY)
    );
    flowTravelPx = maxR * Math.abs(radial) * stepOpen;
  } else if (!G.deep && shut && useFastShutter && before && before.M && M) {
    const Sstep = invO21Mul(M, before.M, invO21Scratch);
    flowX = genLog(so21StepToPSU(Sstep), 1.0);
    flowTravelPx = hypFlowTravelPx(G, W, H, flowX, stepOpen, Rpx);
    if (radial) flowTravelPx += radialTravelPx(radial, Rpx, cx, cy, W, H, before.zoomOffsetX, before.zoomOffsetY) * stepOpen;
  }
  // (the hot card and the two knobs are read at every call, in their order: each read does nothing else)
  const sBlur = hypFlowLowBlurS;
  sBlur.tapCap = tapCap; sBlur.tierR = tierR; sBlur.gpuHot = ctx.gpuHot; sBlur.G = G; sBlur.wPx = wPx; sBlur.hPx = hPx;
  sBlur.displayFilterKnob = ctx.readKnob('fluid.displayFilter'); sBlur.stepRateKnob = ctx.readKnob('fluid.stepRate');
  const lowBlur = plan.hypFlowLowBlur(ctx.dev, sBlur) || (wPx * hPx > 6e6 && mAlphaR > 0.20);
  // Allocate shutter FBOs at full device baseline (baseShutScale) once at rest and scale the active
  // viewport + uSrcScale during movingTouch (0.75x on tablet, 0.67x on phone) for zero FBO reallocation
  // and smooth restoration at rest without any pixel-intensity discontinuity.
  const baseW = Math.max(64, Math.round(wPx * baseShutScale));
  const baseH = Math.max(64, Math.round(hPx * baseShutScale));
  if (frame.leastShutScale < 1 && flowX) {
    const hiResLeast = wPx * hPx > 4e6 ? Math.max(0.55, Math.sqrt(3.6e6 / (wPx * hPx))) : 1.0;
    ctx.curShutScale = movingScale(flowTravelPx * (stepOpen / Math.max(1e-6, shutOpen)) * curDpr, Math.min(frame.leastShutScale, hiResLeast));
  }
  const curShutScale = ctx.curShutScale;
  const shutW = Math.max(64, Math.min(baseW, Math.round(wPx * curShutScale)));
  const shutH = Math.max(64, Math.min(baseH, Math.round(hPx * curShutScale)));
  const flowProgReady = ctx.peekFlowFluidHP
    ? ctx.peekFlowFluidHP
    : (ctx.hasParallelCompile ? (typeof ctx.stageCorePending === 'function' && ctx.stageCorePending('H'), null) : ctx.ensureFlowFluidHP());
  const canFlowBlur = !!(
    shut && useFastShutter && flowX && flowTravelPx * shutOpen >= 0.35 * stepOpen
    && flowProgReady && ctx.ensureShutFbos(baseW, baseH)
  );
  if (canFlowBlur) {
    const shutSharpFbo = ctx.shutSharpFbo;
    const shutTmpFbo = ctx.shutTmpFbo;
    const shutTmpSrgb = ctx.shutTmpSrgb;
    // 1. Render ONE sharp frame (single fold/px) with opaque disc interior into shutSharpFbo.
    gl.bindFramebuffer(gl.FRAMEBUFFER, shutSharpFbo.fbo);
    ctx.syncViewport(shutW, shutH);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    drawDisplayHPass(
      ctx, frame, ctx.displayHFastP, M, wallCount, meshMode, meshR, meshYMax, drawVerts,
      hasCusps, showCusps, hypChildOn, useMip, shutW, shutH, 0, 0.0, 0.0, 0, false,
      1.0, shutTmpSrgb ? 1.0 : 0.0, null, null, linMipObj
    );

    // 2. Follow the exact Lie-group flow (PSU(1,1) Disc/Klein, PSL(2,R) UHP): the even average of the
    //    sharp frame along the step, from where the picture stood a frame ago to where it stands now (tentT, in
    //    steps: 1 is the whole way back to `before`), and behind it, where the frame is fast, the soft end.
    const tentT = stepOpen;
    const tentTravel = flowTravelPx;
    const sPasses = flowPassesS;
    sPasses.fastTouchShut = frame.fastTouchShut; sPasses.tabletUhpFlow = tabletUhpFlow; sPasses.lowBlur = lowBlur; sPasses.tentTravel = tentTravel; sPasses.shortPasses = shortPasses;
    const fPasses = plan.flowPasses(ctx.dev, sPasses, flowPassesOut);
    let n0 = fPasses.n0, n1 = fPasses.n1, n2 = fPasses.n2;
    const couldExtend = frame.shutFrames > 1 && frame.stepBeforePx > 0;
    frame.stepBeforePx = previousFlowTravel(ctx, frame, flowX, radial);
    const soft = softEndOf(ctx, frame, tentTravel), reachT = tentT * (1 + soft);
    // Keep the sample spacing through a reversal, even on a long swipe.
    // The first swipe after rest keeps the touch budget of flowPasses.
    if (soft > 0 || ((!shortPasses || couldExtend) && tentTravel > n0 * n1 * n2 * TAP_PITCH_PX)) {
      ({ n0, n1, n2 } = softFlowPlan({ n1, n2 }, tentTravel * (1 + soft), shortPasses));
    }
    const passes = n0 > 1 ? 3 : 2;
    ctx.lastFlowTaps = {
      // Density is per camera step. A partial exposure packs the same
      // moments into a shorter distance and leaves part of the step bare.
      n0, n1, n2, total: (n0 > 1 ? n0 : 0) + n1 + n2, effective: Math.floor(n0 * n1 * n2 / reachT + 1e-9), passes, jitter: false,
      tentTravel, prevTravel: frame.stepBeforePx, steps: reachT,
    };
    const fp = ctx.flowFluidHP, fu = fp.u, isUhpF = G.chartId === 1 || G.chartId === BAND_ID, flowTapsBuf = ctx.flowTapsBuf;
    gl.useProgram(fp.prog);
    // The disc and Klein flows stay inside the disc. Clamping a tap to the
    // viewport also stays inside when the centre is on screen. Leave room
    // for the final AA edge and two bilinear reads at the active resolution.
    const boundDisc = !G.deep && !isUhpF && cx >= 0 && cx <= W && cy >= 0 && cy <= H
      && Rpx < Math.hypot(Math.max(cx, W - cx), Math.max(cy, H - cy));
    const guard = 4 * Math.max(W / shutW, H / shutH, 1 / curDpr);
    setMeshUniforms(gl, fu, cx, cy, W, H, boundDisc ? meshMode : 0, (Rpx + guard) / COS_PI_12, H);
    gl.uniform1i(fu.uChart, G.chartId);
    bindDeepUniforms(gl, fu, G);
    bindRadialUniform(gl, fu, G);
    gl.uniform4f(fu.uRect, cx, H - cy, G.deep ? 1 : Rpx, radial);
    if (radial) {
      if (G.deep) {
        gl.uniform2f(fu.uZoomOffset, W * 0.5 - (before.zoomOffsetX || 0), H * 0.5 + (before.zoomOffsetY || 0));
      } else {
        gl.uniform2f(fu.uZoomOffset, (before.zoomOffsetX || 0) / Rpx, -(before.zoomOffsetY || 0) / Rpx);
      }
    }
    gl.uniform4f(fu.uUhp, H - G.y0, G.S, G.cosA, G.sinA);
    gl.uniform2f(fu.uCssSize, W, H);
    if (fu.uSrcScale != null) gl.uniform2f(fu.uSrcScale, shutW / baseW, shutH / baseH);
    gl.uniform1f(fu.uDpr, curDpr);
    gl.uniform1f(fu.uSrcFlipY, 0.0);

    const runFlowPass = (outFbo, w, h, srcFbo, srcLin, dstLin, rim, tapsCount, tau0, tau1, softNow = 0) => {
      if (G.chartId === BAND_ID && !rim && !softNow && tau0 === -tau1) {
        const span = bandInnerSpan(flowX, tau1 - tau0, tapsCount, G.S * (G.upright ? shutH / H : shutW / W));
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
      else if (boundDisc) gl.clear(gl.COLOR_BUFFER_BIT); // No stale corners on reused targets.
      gl.uniform2f(fu.uDstInv, 1 / w, 1 / h);
      gl.uniform1i(fu.uSrc, srcFbo.attach(0));
      gl.uniform1f(fu.uSrcLinear, srcLin);
      gl.uniform1f(fu.uDstLinear, dstLin);
      gl.uniform1f(fu.uApplyRim, rim);
      gl.uniform1i(fu.uTaps, tapsCount);
      fillFlowTapMatsH(flowTapsBuf, flowX, tau0, tau1, tapsCount, isUhpF, G.cosA, G.sinA);
      if (G.chartId === BAND_ID) {
        // Combining samples requires bilinear filtering in linear light,
        // equal weights and matching source and destination texel centres.
        const pairs = rim && !softNow && srcLin && w === shutW && h === shutH &&
          Math.abs(flowX.bi) + Math.abs(flowX.k) <= 1e-12
          ? bandOuterPairs(bandReads, 2 * flowX.br * G.sinA * tau1 * G.S * (G.upright ? h / H : w / W), tapsCount) : 0;
        gl.uniform1i(fu.uBandPairs, pairs);
        if (pairs) gl.uniform2fv(fu.uBandReads, bandReads);
      }
      if (radial) {
        // Same midpoints as the camera matrices. Centre the inner passes
        // on zero so their scales multiply to the full exposure's scale.
        const stride = radial * (tau1 - tau0) / tapsCount;
        gl.uniform2f(fu.uRadiusStep, Math.exp(radial * tau0 + stride / 2), Math.exp(stride));
      }
      gl.uniform4fv(fu.uTapsMat, flowTapsBuf);
      bindTapLight(ctx, fu, tapsCount, softNow);
      gl.drawArrays(gl.TRIANGLES, 0, boundDisc ? drawVerts : 3);
    };
    const srgbF = shutTmpSrgb ? 1.0 : 0.0;
    // Only the last pass spans the exposure. Each earlier pass fills one interval of the next,
    // centred on its midpoint. The n0 * n1 * n2 moments then cover [0, reachT] evenly, none
    // ahead of this pose, and none beyond the previous one but the soft end's, whose shape the
    // last pass's weights are. Reuse the same two offscreen textures.
    const span1 = reachT / n2;
    let src = shutSharpFbo, dst = shutTmpFbo;
    if (n0 > 1) {
      const span0 = span1 / n1;
      runFlowPass(dst.fbo, shutW, shutH, src, srgbF, srgbF, 0.0, n0, -0.5 * span0, 0.5 * span0);
      src = shutTmpFbo;
      dst = shutSharpFbo;
    }
    runFlowPass(dst.fbo, shutW, shutH, src, srgbF, srgbF, 0.0, n1, -0.5 * span1, 0.5 * span1);
    runFlowPass(mainOutFbo, wPx, hPx, dst, srgbF, 0.0, 1.0, n2, 0, reachT, soft);
    const history = ctx.lastHypFlow;
    history.at = ctx.renderCount;
    history.domain = ctx.domainSeq;
    history.chart = G.chartId;
    history.angle = frame.uhpAngle;
    history.X = flowX;
    history.radial = radial;
    history.pivotX = (G.deep ? W * 0.5 : cx) - (before.zoomOffsetX || 0);
    history.pivotY = (G.deep ? H * 0.5 : cy) - (before.zoomOffsetY || 0);
    if (ctx.perfHooks && typeof ctx.perfHooks.addCount === 'function') ctx.perfHooks.addCount('fboPasses', passes);
  } else {
    ctx.lastFlowTaps = shut ? {
      n1: nTaps, n2: 0, total: nTaps, effective: Math.floor(nTaps / stepOpen + 1e-9),
      passes: 1, jitter: true, steps: stepOpen,
    } : null;
    // (the one-pass shutter, where the flow passes cannot run: the same step and no longer, `stepOpen` of the way
    //  back to `before`. It was `shutOpen`, twice the step, the second half beyond where the picture had stood.)
    drawDisplayHPass(
      ctx, frame, useFastShutter ? ctx.displayHFastP : ctx.ensureDisplayHP(),
      M, wallCount, meshMode, meshR, meshYMax, drawVerts,
      hasCusps, showCusps, hypChildOn, useMip, wPx, hPx, nTaps, stepOpen, turnVal, mAlphaR, !!frame.playing,
      0.0, 0.0, shut ? before.M : null, flowX, linMipObj
    );
  }
}
