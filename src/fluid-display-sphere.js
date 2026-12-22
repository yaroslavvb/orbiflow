// fluid-display-sphere.js — a frame of the fluid on the sphere: its own engine's picture (fluid-sphere-gl.js), the zoom
// window laid over it, the shock filter, the glow and the measures.

import { sphereChartGeom } from './sphere-chart.js';
import { flag } from './flags.js';
import { SPHERE_CHILD_PPT_THRESHOLD, computeSphereChildPlan, computeViewportPptGrid, regionPpt } from './fluid-quality.js';
import * as plan from './plan-fluid-render.js';
import { stepChildLifecycle, applyChildStep, isChildActiveNow } from './fluid-display-child.js';
import { shockForceSyncNow, planShockForFrame, isFastBloom } from './fluid-display-scene.js';
import { frameShutStep } from './fluid-display-exposure.js';
import { IDENTITY_MAT3 } from './fluid-display-uniforms.js';
import { recordRenderTransitionsAndMetrics } from './fluid-display-metrics.js';

// (what the sphere's levers read, filled before each call. The knob and the flag of the low level are read at every
//  call: reading either does nothing else, see src/plan-fluid-render.js)
const sphereLowTierS = { stepRateKnob: undefined, perfGovernor: undefined, useBilinear: 0 };
const sphereChildEnterS = { chart: 'disc', zoom: 1, parentGridS: null, lowTierS: false, sphereFlagOn: false, SPHERE_CHILD_PPT_THRESHOLD };
const sphereChildEnterOut = { enterPptS: 0, wantSphereEnter: false };
const warmAfterFramesS = { zooming: false, shut: false, activePlayOrPaint: false, activeMovingTouch: false, renderCount: 0, hasParallelCompile: false };
const sphereParentUnderChildS = { sphereChildOn: false, sphereZoomGL: false, sphereZoomActive: false, sphereBlendEff: 0, tierR: 0, shutFilter: 0 };
const sphereParentUnderChildOut = { sphereParentTier: 0, sphereParentFilter: 0 };
export function renderSphericalBranch(ctx, frame) {
  const {
    W, H, wPx, hPx, curDpr, chart, zoom, dark, picToDom, before,
    useBilinear, tierR, zooming, shut, nTaps, shutOpen, turnVal, shutFilter,
    bloomLevels, mAlphaR,
  } = frame;
  const { prevRenderInfo } = ctx;
  const currentDomain = ctx.currentDomain;
  const renderCount = ctx.renderCount;
  const activeMovingTouch = ctx.activeMovingTouch;
  const simTime = ctx.simTime;

  ctx.lastSceneTex = null;
  ctx.shockActive = false;
  ctx.shockStrength = 0;
  const sg = ctx.ensureSphereGL();
  if (!sg || (typeof sg.isReady === 'function' && !sg.isReady())) return false;
  const fitW = frame.args && frame.args.fitW ? frame.args.fitW : W;
  const Gs = sphereChartGeom(chart, W, H, picToDom && picToDom.peircePan, zoom, fitW);
  const cx = frame.args && frame.args.cx !== undefined ? frame.args.cx : Gs.cx;
  const cy = frame.args && frame.args.cy !== undefined ? frame.args.cy : Gs.cy;
  const Rpx = frame.args && frame.args.Rpx !== undefined ? frame.args.Rpx : Gs.Rpx;
  const sLow = sphereLowTierS;
  sLow.stepRateKnob = ctx.readKnob('fluid.stepRate'); sLow.perfGovernor = flag('perf.governor'); sLow.useBilinear = useBilinear;
  const lowTierS = plan.sphereLowTier(ctx.dev, sLow);
  const spPlan = computeSphereChildPlan(chart, {
    W,
    H,
    zoom,
    peircePan: picToDom && picToDom.peircePan,
    view: picToDom && picToDom.view,
    Gs,
  });
  const activePlayOrPaint = !!(frame.playing || frame.painting);
  const pptGridOptsS = {
    W, H, fitW, zoom, dpr: curDpr, dyeRes: 2 * (sg.dyeFaceRes || ctx.SPHERE_DYE_FACE_RES),
    dyeFaceRes: sg.dyeFaceRes || ctx.SPHERE_DYE_FACE_RES,
    peircePan: picToDom && picToDom.peircePan, view: picToDom && picToDom.view,
  };
  const parentGridS = computeViewportPptGrid(currentDomain, chart, pptGridOptsS);
  let sphereChildOn = false;
  const sphereFlagOn = !!flag('fluid.sphereZoom') && !frame.overlay;
  const existingSphereZoom = ctx.sphereZoomGL;
  const sphereWasActive = !!(existingSphereZoom && existingSphereZoom.isActive());
  const sEnter = sphereChildEnterS;
  sEnter.chart = chart; sEnter.zoom = zoom; sEnter.parentGridS = parentGridS; sEnter.lowTierS = lowTierS; sEnter.sphereFlagOn = sphereFlagOn;
  const { enterPptS, wantSphereEnter } = plan.sphereChildEnter(ctx.dev, sEnter, sphereChildEnterOut);
  const sStep = stepChildLifecycle(
    ctx, frame, 'lastViewS', existingSphereZoom, ctx.ensureSphereZoomGL,
    wantSphereEnter || (sphereFlagOn && !lowTierS && sphereWasActive), sphereFlagOn,
    lowTierS, tierR, activePlayOrPaint, shut, zooming, activeMovingTouch || !!frame.movingTouch, true, !shut,
  );
  if (sStep === 'deferred') {
    const szCur = ctx.sphereZoomGL;
    sphereChildOn = !!(szCur && szCur.isActive());
  } else if (sStep) {
    const isFade = sStep === 'fade';
    const prevBlurTravel = (shut && ctx.lastFlowTaps && Number.isFinite(ctx.lastFlowTaps.tentTravel)) ? ctx.lastFlowTaps.tentTravel : 0;
    const playShutSuppress = !isFade && !!(frame.playing && !frame.painting && prevBlurTravel > 6.5 && typeof sStep.isShutFaded === 'function' && sStep.isShutFaded());
    const sSuppress = (!isFade && !activePlayOrPaint && (
      frame.nTaps >= 8 || frame.mAlphaR >= 0.85
      || !!(typeof sStep.isSuppressed === 'function' && sStep.isSuppressed() && (frame.nTaps >= 6 || frame.mAlphaR > 0.45))
    )) || playShutSuppress;
    sphereChildOn = applyChildStep(
      ctx, 'lastViewS', existingSphereZoom, sStep, currentDomain,
      { B: spPlan.B, wantHalfR: spPlan.wantHalfR, zoom, parentPpt: parentGridS.worstPpt, ...(isFade ? null : { forceFadeOut: false }), suppress: isFade ? false : sSuppress },
      {
        B: spPlan.B, wantHalfR: spPlan.wantHalfR, zoom, parentPpt: enterPptS,
        parentVelTex: typeof sg.velTex === 'function' ? sg.velTex() : null,
        parentDyeTex: typeof sg.dyeTex === 'function' ? sg.dyeTex() : null,
        simTime, dt: ctx.lastStepDt, ...(isFade ? null : { suppress: sSuppress }), dyeOnly: ctx.dyeOnly,
      },
      shut, activePlayOrPaint, activeMovingTouch,
    );
  }
  const sWarm = warmAfterFramesS;
  sWarm.zooming = zooming; sWarm.shut = shut; sWarm.activePlayOrPaint = activePlayOrPaint; sWarm.activeMovingTouch = activeMovingTouch; sWarm.renderCount = renderCount; sWarm.hasParallelCompile = ctx.hasParallelCompile;
  if (plan.warmAfterFrames(ctx.dev, sWarm) && typeof sg.warmStep === 'function') {
    sg.warmStep(ctx.hasParallelCompile && !ctx.dev.isPhone ? 2 : 1);
  }

  const sphereZoomGL = ctx.sphereZoomGL;
  const sphereBlendEff = (sphereZoomGL && sphereZoomGL.isActive())
    ? (typeof sphereZoomGL.effectiveBlendWeight === 'function' ? sphereZoomGL.effectiveBlendWeight() : sphereZoomGL.blendWeight())
    : 0;
  const preGridS = (sphereChildOn && sphereZoomGL && sphereZoomGL.isActive() && isChildActiveNow(prevRenderInfo.childActive, sphereBlendEff))
    ? computeViewportPptGrid(currentDomain, chart, {
        ...pptGridOptsS,
        sphereChild: {
          active: true,
          B: (typeof sphereZoomGL.basis === 'function' ? sphereZoomGL.basis() : null) || (ctx.lastViewS ? ctx.lastViewS.B : spPlan.B),
          halfR: sphereZoomGL.halfR(),
          dyeRes: sphereZoomGL.dyeRes,
          blendWeight: sphereBlendEff,
        },
      })
    : parentGridS;
  const shockPlanS = planShockForFrame(ctx, frame, preGridS.centerPpt);
  const sp = shockPlanS.active ? ctx.ensureShockPass() : null;
  const bp = (bloomLevels > 0 && flag('fluid.bloom')) ? ctx.ensureBloomPass() : null;
  let bloomActive = false;
  let shockActive = false;
  if (shockPlanS.active && sp) {
    if (bp) bloomActive = !!bp.ensureTargets(wPx, hPx);
    shockActive = !!sp.beginScene(wPx, hPx, { forceSync: shockForceSyncNow(ctx, frame) });
    if (!shockActive) {
      bloomActive = !!(bp && bp.beginScene(wPx, hPx));
    }
  } else {
    bloomActive = !!(bp && bp.beginScene(wPx, hPx));
  }
  const targetFbo = shockActive ? sp.sceneFbo() : (bloomActive ? bp.sceneFbo() : null);
  // (the window's isActive() is asked wherever there is a window: it reads the window's state and does nothing else)
  const sParent = sphereParentUnderChildS;
  sParent.sphereChildOn = sphereChildOn; sParent.sphereZoomGL = !!sphereZoomGL; sParent.sphereZoomActive = !!sphereZoomGL && sphereZoomGL.isActive();
  sParent.sphereBlendEff = sphereBlendEff; sParent.tierR = tierR; sParent.shutFilter = shutFilter;
  const { sphereParentTier, sphereParentFilter } = plan.sphereParentUnderChild(frame.devNow, sParent, sphereParentUnderChildOut);
  const ok = sg.render({
    wPx,
    hPx,
    W,
    H,
    fitW,
    cx,
    cy,
    Rpx,
    chart,
    zoom,
    dark,
    jets: frame.args?.jets,
    picToDom,
    before,
    nTaps,
    open: shutOpen,
    exposed: shut ? frameShutStep(frame) : 0,
    shutter: frame.shutFrames,
    stepBeforePx: frame.stepBeforePx,
    turn: turnVal,
    filter: sphereParentFilter,
    simTime,
    targetFbo,
    tier: sphereParentTier,
    overlay: !!frame.overlay,
  });
  ctx.lastFlowTaps = (ok && shut && typeof sg.lastBlurStats === 'function') ? sg.lastBlurStats() : null;
  ctx.stepNowPx = ctx.lastFlowTaps && ctx.lastFlowTaps.stepPx > 0 ? ctx.lastFlowTaps.stepPx : 0;
  let sphereComposited = false;
  if (ok && sphereChildOn && sphereZoomGL && sphereZoomGL.isActive() && sphereZoomGL.blendWeight() > 0.002) {
    const curTravelPx = (shut && ctx.lastFlowTaps && Number.isFinite(ctx.lastFlowTaps.tentTravel)) ? ctx.lastFlowTaps.tentTravel : 0;
    sphereComposited = !!sphereZoomGL.composite({
      targetFbo: targetFbo ? targetFbo.fbo : null,
      wPx,
      hPx,
      W,
      H,
      fitW,
      cx,
      cy,
      Rpx,
      curDpr,
      chart,
      zoom,
      dark,
      jets: frame.args?.jets,
      picToDom,
      simTime,
      filter: shutFilter,
      open: shutOpen,
      motionAlpha: mAlphaR,
      nTaps,
      travelPx: curTravelPx,
      activePlay: !!frame.playing,
      dyeOnly: ctx.dyeOnly,
    });
    ctx.setVp(0, 0);
    // The zoom child is laid over the parent after the parent's shutter and has none of its own (fluid-sphere-zoom-gl.js,
    // composite): where it covers, fast drags or Play shutter travel fade it out smoothly via sphereShutFade.
    if (shut && ctx.lastFlowTaps) {
      const wChild = typeof sphereZoomGL.effectiveBlendWeight === 'function' ? sphereZoomGL.effectiveBlendWeight() : sphereZoomGL.blendWeight();
      ctx.lastFlowTaps = { ...ctx.lastFlowTaps, sharpChild: sphereComposited ? Math.max(0, Math.min(1, Number(wChild) || 0)) : 0 };
    }
  }
  let shockTexS = null;
  if (ok && shockActive && sp) {
    const V = (picToDom && picToDom.view) || IDENTITY_MAT3;
    const Vt = [V[0], V[3], V[6], V[1], V[4], V[7], V[2], V[5], V[8]];
    sp.renderVelocityS({
      velCubeTex: typeof sg.velTex === 'function' ? sg.velTex() : null,
      peirceLutTex: typeof sg.peirceLutTex === 'function' ? sg.peirceLutTex() : null,
      usePeirceLut: typeof sg.usePeirceLut === 'function' ? sg.usePeirceLut() : 0,
      peircePan: [Gs.ox, Gs.oy],
      sphereChart: Gs.chartId,
      sphereScale: Gs.S,
      center: [cx, cy],
      rpx: Rpx,
      dpr: curDpr,
      size: [W, H],
      picToDom: Vt,
      forceSync: shockForceSyncNow(ctx, frame),
    });
    shockTexS = sp.apply({
      wPx,
      hPx,
      strength: shockPlanS.strength,
      iters: shockPlanS.iters,
      maxRadius: shockPlanS.maxRadius,
      tensorScale: shockPlanS.tensorScale,
      targetFbo: bloomActive ? undefined : null,
    });
    ctx.setVp(0, 0);
  }
  if (ok && bloomActive) {
    bp.endAndComposite({
      dark, wPx, hPx, levels: bloomLevels, motionAlpha: mAlphaR, paintShine: ctx.paintShine,
      fast: isFastBloom(frame, sphereChildOn),
      ...(shockTexS ? { sceneTex: shockTexS } : null),
    });
    ctx.lastSceneTex = shockTexS || bp.sceneTex();
  } else if (ok && shockTexS) {
    ctx.lastSceneTex = shockTexS;
  }
  ctx.shockActive = !!(ok && shockActive && shockTexS);
  ctx.shockStrength = ctx.shockActive ? shockPlanS.strength : 0;
  if (ok && !shut && !zooming && !activeMovingTouch && renderCount >= 2 && typeof sg.warmStep === 'function' && typeof sg.isTentReady === 'function' && !sg.isTentReady()) {
    sg.warmStep(ctx.hasParallelCompile && !ctx.dev.isPhone ? 2 : 1);
  }
  const sChildBlendRaw = (ok && sphereChildOn && sphereComposited && sphereZoomGL && sphereZoomGL.isActive())
    ? (typeof sphereZoomGL.effectiveBlendWeight === 'function' ? sphereZoomGL.effectiveBlendWeight() : sphereZoomGL.blendWeight())
    : 0;
  const sChildActive = !!(sphereChildOn && sphereComposited && sphereZoomGL && sphereZoomGL.isActive() && isChildActiveNow(prevRenderInfo.childActive, sChildBlendRaw));
  const lastViewS = ctx.lastViewS;
  // The cube can change size during this draw. Reuse the parent measurement
  // at its new scale without changing the plan that selected the zoom patch.
  const faceRes = sg.dyeFaceRes || ctx.SPHERE_DYE_FACE_RES;
  const fidelityGridS = sChildActive
    ? computeViewportPptGrid(currentDomain, chart, {
        ...pptGridOptsS, dyeFaceRes: faceRes,
        sphereChild: {
          active: true,
          B: (typeof sphereZoomGL.basis === 'function' ? sphereZoomGL.basis() : null) || (lastViewS ? lastViewS.B : spPlan.B),
          halfR: sphereZoomGL.halfR(),
          dyeRes: sphereZoomGL.dyeRes,
          blendWeight: sChildBlendRaw,
        },
      })
    : parentGridS;
  const sFilterName = useBilinear ? 'bilinear' : 'catmull';
  const sEffBloom = bloomActive ? bloomLevels : 0;
  const sChildBlend = sChildActive ? sChildBlendRaw : 0;
  const sDyeRes = 2 * faceRes;
  const sSimRes = 2 * (sg.simFaceRes || ctx.SPHERE_SIM_FACE_RES);
  recordRenderTransitionsAndMetrics(
    ctx,
    frame,
    sSimRes,
    sDyeRes,
    sFilterName,
    sEffBloom,
    sChildActive,
    sChildActive ? 2 * sphereZoomGL.halfR() : 0,
    sChildBlend,
    fidelityGridS.worstPpt,
    fidelityGridS.centerPpt,
    fidelityGridS.worstPpt,
    'fluid-s'
  );
  ctx.lastFidelityMetrics.regionPpt = regionPpt(fidelityGridS.samples, frame.W, frame.H);
  ctx.lastFidelityMetrics.dyeFootprintCssPx = sChildActive
    ? fidelityGridS.dyeFootprintCssPx
    : parentGridS.dyeFootprintCssPx * pptGridOptsS.dyeFaceRes / faceRes;
  ctx.setVp(wPx, hPx);
  ctx.setLastWritten(null, false);
  return ok;
}
