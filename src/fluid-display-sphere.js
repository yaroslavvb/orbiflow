// fluid-display-sphere.js — a frame of the fluid on the sphere: its own engine's picture (fluid-sphere-gl.js), the zoom
// window laid over it (fluid-sphere-zoom-gl.js), the shock filter, the glow and the measures.

import { isSheetChart, sphereChartGeom } from './sphere-chart.js';
import { flag } from './flags.js';
import { SPHERE_CHILD_PPT_THRESHOLD } from './fluid-quality.js';
import { computeSphereChildPlan } from './fluid-child-plan.js';
import { ballWindowGain, computeViewportPptGrid, regionPpt } from './fluid-ppt.js';
import * as plan from './plan-fluid-render.js';
import { stepChildLifecycle, applyChildStep, isChildActiveNow, showTurnFilm } from './fluid-display-child.js';
import { shockForceSyncNow, beginScene, sceneOf, endScene } from './fluid-display-scene.js';
import { frameShutStep } from './fluid-display-exposure.js';
import { I3, transpose3 } from './gl-math.js';
import { recordRenderTransitionsAndMetrics } from './fluid-display-metrics.js';

/**
 * What the steps of one frame hand to each other: one record, written again at every frame (none is made for it).
 *   sg              the sphere's engine                         Gs, fitW, cx, cy, Rpx     the chart and where it stands
 *   lowTierS        the plan's low level of quality             spPlan                    where the zoom window should stand
 *   sphereChildOn   the zoom window is shown                    targetFbo                 what is painted into (null: the canvas)
 *   level, filter   of the ball under its window                shown                     the ink with a film in it, or null
 *   across          how wide the picture counts, px
 */
const sphereFrame = { sg: null, Gs: null, fitW: 0, cx: 0, cy: 0, Rpx: 0, lowTierS: false, spPlan: null, sphereChildOn: false, targetFbo: null, level: 0, filter: 0, across: 0, shown: null, cover: null };
// (its two filters: fluid-display-scene.js, beginScene)
const sphereOut = { shockPlan: null, shockPassRef: null, shockActive: false, bloomPassRef: null, bloomActive: false };

// (what the levers read, filled before each call. The knob and the flag of the low level are read at every call: reading
//  either does nothing else, see src/plan-fluid-render.js)
const sphereLowTierS = { stepRateKnob: undefined, perfGovernor: undefined, useBilinear: 0 };
const sphereChildEnterS = { chart: 'disc', zoom: 1, parentGridS: null, lowTierS: false, sphereFlagOn: false, SPHERE_CHILD_PPT_THRESHOLD, winGain: 1 };
const sphereChildEnterOut = { enterPptS: 0, wantSphereEnter: false };
const warmAfterFramesS = { zooming: false, shut: false, activePlayOrPaint: false, activeMovingTouch: false, renderCount: 0, hasParallelCompile: false };
const sphereParentUnderChildS = { sphereChildOn: false, sphereZoomGL: false, sphereZoomActive: false, sphereBlendEff: 0, tierR: 0, shutFilter: 0 };
const sphereParentUnderChildOut = { sphereParentTier: 0, sphereParentFilter: 0 };

/** How much of the zoom window `z` is seen, its shutter's fade counted. */
const shownWeight = (z) => (typeof z.effectiveBlendWeight === 'function' ? z.effectiveBlendWeight() : z.blendWeight());
/** How far the picture went over this frame's exposure, in pixels, once the ball is painted; 0 for a frame that is not exposed. */
const shutTravelPx = (ctx, shut) => ((shut && ctx.lastFlowTaps && Number.isFinite(ctx.lastFlowTaps.tentTravel)) ? ctx.lastFlowTaps.tentTravel : 0);

/** For so many pictures the ball has stood where a hand has put it in its pane (as many as a zoom's rest takes: fluid-zoom-core.js, RESTED). */
const PUT = 12;
/**
 * The side by which the window comes and goes, for the place where the ball stands in its pane. As a hand takes the whole ball along (place-hand.js: Alt with a drag, or three fingers) that is another at every place, and now the window's ink is the finer and now the ball's own: a slow hand on an iPad, at the zoom at which the window comes,
 * brought it and took it away four times in five seconds. So the side of before holds while the ball goes, and that of its place from when it has stood for PUT pictures.
 */
function gateSide({ ballGate: g }, { chart, zoom, W, H }, { cx, cy, spPlan }) {
  const isAnother = g.chart !== chart || g.zoom !== zoom || g.W !== W || g.H !== H, goes = Math.abs(cx - g.cx) + Math.abs(cy - g.cy) > 1e-3;
  g.stood = isAnother ? PUT : goes ? 0 : g.stood + 1;
  if (g.stood >= PUT) g.halfR = spPlan.gateHalfR;
  g.chart = chart; g.zoom = zoom; g.W = W; g.H = H; g.cx = cx; g.cy = cy;
  return g.halfR;
}

/**
 * How many times as fine the window's ink is as that of the ball's cube of `face` texels a side (ballWindowGain), with the side that the window has here at rest. (By the one that it holds while a zoom goes on it went on the way out, and came again in the next picture. Over the picture that a closed figure reads it has a rule of its own: `holds`,
 * fluid-child-plan.js.) Where time runs backwards both show the film, the ball by its cube and the window on a picture that may have more texels than its ink: by those it is asked then.
 */
function gainOf(ctx, frame, F, face) {
  if (frame.args?.wornWithin) return Infinity;
  const film = ctx.ballFilmFine();
  return ballWindowGain(F.Gs.chartId, { face, cell: film?.cell || 0 }, { halfR: gateSide(ctx, frame, F), dyeRes: Math.max(ctx.sphereWindowRes(), film?.side || 0) }, frame.W / frame.H);
}

// The zoom window's step in this frame. Gives whether it is shown. `parentGridS`: how fine the ball's own ink would be with no window over it.
function syncSphereWindow(ctx, frame, F, parentGridS, winGain) {
  const { chart, zoom, shut, zooming, tierR } = frame;
  const { sg, lowTierS, spPlan } = F;
  const { activeMovingTouch, simTime } = ctx;
  const activePlayOrPaint = !!(frame.playing || frame.painting);
  // (nor is there one that would have a part alone of what a closed figure reads: fluid-child-plan.js)
  const sphereFlagOn = !!flag('fluid.sphereZoom') && !frame.overlay && spPlan.holds;
  const existingSphereZoom = ctx.sphereZoomGL;
  const sphereWasActive = !!(existingSphereZoom && existingSphereZoom.isActive());
  const sEnter = sphereChildEnterS;
  sEnter.chart = chart; sEnter.zoom = zoom; sEnter.parentGridS = parentGridS; sEnter.lowTierS = lowTierS; sEnter.sphereFlagOn = sphereFlagOn; sEnter.winGain = winGain;
  const { enterPptS, wantSphereEnter } = plan.sphereChildEnter(ctx.dev, sEnter, sphereChildEnterOut);
  const sStep = stepChildLifecycle(
    ctx, frame, 'lastViewS', existingSphereZoom, ctx.ensureSphereZoomGL,
    wantSphereEnter || (sphereFlagOn && !lowTierS && sphereWasActive), sphereFlagOn,
    lowTierS, tierR, activePlayOrPaint, shut, zooming, activeMovingTouch || !!frame.movingTouch, true, !shut,
  );
  if (sStep === 'deferred') {
    const szCur = ctx.sphereZoomGL;
    return !!(szCur && szCur.isActive());
  }
  if (!sStep) return false;
  const isFade = sStep === 'fade';
  // (a fast Play has faded the window out: what nothing shows is not filled anew at every frame, as the ball turns under it)
  const playShutSuppress = !isFade && !!(shut && frame.playing && !frame.painting && ctx.prevTravelPx > 6.5 && typeof sStep.isShutFaded === 'function' && sStep.isShutFaded());
  const sSuppress = (!isFade && !activePlayOrPaint && (
    frame.nTaps >= 8 || frame.mAlphaR >= 0.85
    || !!(typeof sStep.isSuppressed === 'function' && sStep.isSuppressed() && (frame.nTaps >= 6 || frame.mAlphaR > 0.45))
  )) || playShutSuppress;
  return applyChildStep(
    ctx, 'lastViewS', existingSphereZoom, sStep, ctx.currentDomain,
    { B: spPlan.B, wantHalfR: spPlan.wantHalfR, zoom, parentPpt: parentGridS.worstPpt, gain: winGain, ...(isFade ? null : { forceFadeOut: false }), suppress: isFade ? false : sSuppress },
    {
      B: spPlan.B, wantHalfR: spPlan.wantHalfR, zoom, parentPpt: enterPptS, gain: winGain,
      parentVelTex: typeof sg.velTex === 'function' ? sg.velTex() : null,
      parentDyeTex: typeof sg.dyeTex === 'function' ? sg.dyeTex() : null,
      simTime, dt: ctx.lastStepDt, ...(isFade ? null : { suppress: sSuppress }), dyeOnly: ctx.dyeOnly,
    },
  );
}

// How fine the ink stands on the screen with the zoom window over it, at the weight it is shown with. `byEdges`: of a film by the edges that the window draws, which is the page's word on it, and else by its cells, as the filter goes that sharpens a stopped picture.
function measureWithWindow(ctx, chart, opts, dyeFaceRes, spPlan, sphereZoomGL, blendWeight, byEdges = false) {
  const film = ctx.turnLayers?.();
  return computeViewportPptGrid(ctx.currentDomain, chart, {
    ...opts, dyeFaceRes,
    sphereChild: {
      active: true,
      B: (typeof sphereZoomGL.basis === 'function' ? sphereZoomGL.basis() : null) || (ctx.lastViewS ? ctx.lastViewS.B : spPlan.B),
      halfR: sphereZoomGL.halfR(),
      dyeRes: sphereZoomGL.shownRes(),
      cell: film ? 2 * Math.SQRT2 * Math.max(film.page.half[0] / film.cells[0], film.page.half[1] / film.cells[1]) : 0,
      byEdges,
      blendWeight,
    },
  });
}

// The level and the filter of the sphere's own picture, by the window over it.
function readLevel(ctx, frame, F, sphereBlendEff) {
  const { tierR, shutFilter } = frame, { sphereChildOn } = F, sphereZoomGL = ctx.sphereZoomGL;
  // (the window's isActive() is asked wherever there is a window: it reads the window's state and does nothing else)
  const sParent = sphereParentUnderChildS;
  sParent.sphereChildOn = sphereChildOn; sParent.sphereZoomGL = !!sphereZoomGL; sParent.sphereZoomActive = !!sphereZoomGL && sphereZoomGL.isActive();
  sParent.sphereBlendEff = sphereBlendEff; sParent.tierR = tierR; sParent.shutFilter = shutFilter;
  const { sphereParentTier, sphereParentFilter } = plan.sphereParentUnderChild(frame.devNow, sParent, sphereParentUnderChildOut);
  F.level = sphereParentTier; F.filter = sphereParentFilter;
}

// The sphere's own picture, sharp or exposed. Gives whether its engine painted it.
function paintSphere(ctx, frame, F) {
  const { W, H, wPx, hPx, chart, zoom, dark, picToDom, shut } = frame;
  const { sg, fitW, cx, cy, Rpx, targetFbo, across } = F;
  const ok = sg.render({
    wPx,
    hPx,
    across,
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
    before: frame.before,
    nTaps: frame.nTaps,
    open: frame.shutOpen,
    exposed: shut ? frameShutStep(frame) : 0,
    shutter: frame.shutFrames,
    stepBeforePx: frame.stepBeforePx,
    turn: frame.turnVal,
    filter: F.filter,
    simTime: ctx.simTime,
    targetFbo,
    tier: F.level,
    softer: ctx.softer,
    overlay: !!frame.overlay,
    shown: F.shown,
    cover: F.cover,
  });
  ctx.lastFlowTaps = (ok && shut && typeof sg.lastBlurStats === 'function') ? sg.lastBlurStats() : null;
  ctx.stepNowPx = ctx.lastFlowTaps && ctx.lastFlowTaps.stepPx > 0 ? ctx.lastFlowTaps.stepPx : 0;
  return ok;
}

// The zoom window over it. Gives whether it was laid.
function layWindow(ctx, frame, F) {
  const { W, H, wPx, hPx, curDpr, chart, zoom, dark, picToDom, shut } = frame;
  const { fitW, cx, cy, Rpx, sphereChildOn, targetFbo } = F;
  const sphereZoomGL = ctx.sphereZoomGL;
  if (!(sphereChildOn && sphereZoomGL && sphereZoomGL.isActive() && sphereZoomGL.blendWeight() > 0.002)) return false;
  const curTravelPx = shutTravelPx(ctx, shut);
  const sphereComposited = !!sphereZoomGL.composite({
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
    simTime: ctx.simTime,
    filter: frame.shutFilter,
    open: frame.shutOpen,
    motionAlpha: frame.mAlphaR,
    nTaps: frame.nTaps,
    travelPx: curTravelPx,
    activePlay: !!frame.playing,
    dyeOnly: ctx.dyeOnly,
  });
  ctx.setVp(0, 0);
  // The zoom child is laid over the parent after the parent's shutter and has none of its own (fluid-sphere-zoom-gl.js,
  // composite): where it covers, fast drags or Play shutter travel fade it out smoothly via sphereShutFade.
  if (shut && ctx.lastFlowTaps) {
    const wChild = shownWeight(sphereZoomGL);
    ctx.lastFlowTaps = { ...ctx.lastFlowTaps, sharpChild: sphereComposited ? Math.max(0, Math.min(1, Number(wChild) || 0)) : 0 };
  }
  return sphereComposited;
}

// The flow of the ink under this picture, for the shock filter.
function paintShockVelocity(ctx, frame, F, shockPass) {
  const { W, H, curDpr, picToDom } = frame, { sg, Gs, cx, cy, Rpx } = F;
  shockPass.renderVelocityS({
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
    picToDom: transpose3((picToDom && picToDom.view) || I3),
    forceSync: shockForceSyncNow(ctx, frame),
  });
}

// What the frame tells the meters (`laid`: the zoom window was laid over it).
function recordSphere(ctx, frame, F, laid, parentGridS, pptGridOptsS) {
  const { chart } = frame, { sg, spPlan, sphereChildOn } = F;
  const sphereZoomGL = ctx.sphereZoomGL;
  const sChildBlendRaw = (laid && sphereZoomGL && sphereZoomGL.isActive()) ? shownWeight(sphereZoomGL) : 0;
  const sChildActive = !!(sphereChildOn && laid && sphereZoomGL && sphereZoomGL.isActive() && isChildActiveNow(ctx.prevRenderInfo.childActive, sChildBlendRaw));
  // The cube can change size during this draw. Reuse the parent measurement
  // at its new scale without changing the plan that selected the zoom patch.
  const faceRes = sg.dyeFaceRes || ctx.SPHERE_DYE_FACE_RES;
  const fidelityGridS = sChildActive
    ? measureWithWindow(ctx, chart, pptGridOptsS, faceRes, spPlan, sphereZoomGL, sChildBlendRaw, true)
    : parentGridS;
  recordRenderTransitionsAndMetrics(
    ctx,
    frame,
    2 * (sg.simFaceRes || ctx.SPHERE_SIM_FACE_RES),
    2 * faceRes,
    frame.useBilinear ? 'bilinear' : 'catmull',
    sphereOut.bloomActive ? frame.bloomLevels : 0,
    sChildActive,
    sChildActive ? 2 * sphereZoomGL.halfR() : 0,
    sChildActive ? sChildBlendRaw : 0,
    fidelityGridS.worstPpt,
    fidelityGridS.centerPpt,
    fidelityGridS.worstPpt,
    'fluid-s'
  );
  ctx.lastFidelityMetrics.regionPpt = regionPpt(fidelityGridS.samples, frame.W, frame.H);
  ctx.lastFidelityMetrics.dyeFootprintCssPx = sChildActive
    ? fidelityGridS.dyeFootprintCssPx
    : parentGridS.dyeFootprintCssPx * pptGridOptsS.dyeFaceRes / faceRes;
}

export function renderSphericalBranch(ctx, frame) {
  const { args, W, H, wPx, hPx, curDpr, chart, zoom, picToDom, zooming, shut } = frame;
  const activeMovingTouch = ctx.activeMovingTouch, renderCount = ctx.renderCount, F = sphereFrame;

  ctx.shockActive = false;
  ctx.shockStrength = 0;
  const sg = F.sg = ctx.ensureSphereGL();
  if (!sg || (typeof sg.isReady === 'function' && !sg.isReady())) return false;
  const peircePan = picToDom && picToDom.peircePan, view = picToDom && picToDom.view;
  const fitW = F.fitW = args && args.fitW ? args.fitW : W;
  const Gs = F.Gs = sphereChartGeom(chart, W, H, peircePan, zoom, fitW);
  F.cx = args && args.cx !== undefined ? args.cx : Gs.cx;
  F.cy = args && args.cy !== undefined ? args.cy : Gs.cy;
  F.Rpx = args && args.Rpx !== undefined ? args.Rpx : Gs.Rpx;
  const sLow = sphereLowTierS;
  sLow.stepRateKnob = ctx.readKnob('fluid.stepRate'); sLow.perfGovernor = flag('perf.governor'); sLow.useBilinear = frame.useBilinear;
  F.lowTierS = plan.sphereLowTier(ctx.dev, sLow);

  // the zoom window
  const isWorn = !!args?.wornWithin, at = [F.cx, F.cy];
  const spPlan = F.spPlan = computeSphereChildPlan(chart, { W, H, zoom, peircePan, view, Gs, at, isWorn });
  const dyeFaceRes = sg.dyeFaceRes || ctx.SPHERE_DYE_FACE_RES;
  const pptGridOptsS = { W, H, fitW, at: isWorn ? null : at, zoom, dpr: curDpr, dyeRes: 2 * dyeFaceRes, dyeFaceRes, peircePan, view };
  const parentGridS = computeViewportPptGrid(ctx.currentDomain, chart, pptGridOptsS);
  // (and as large as a square picture of as many pixels: fluid-gl-domain.js, sidesFor)
  F.across = isWorn ? Math.sqrt(wPx * hPx) : wPx;
  // (the window comes and goes by the cube that the ball would have without one, in a picture that is not made softer for a late card (plan-late.js, SOFTER). By the one that is there a tablet's window kept itself between 1.35 and 1.48 times, for the ball goes down
  //  a level under it: one link gave now the one picture and now the other, by whose programs were ready first. The picture that a closed figure reads goes by that one still)
  const alone = isWorn ? dyeFaceRes / (sg.inkPart || 1) : sg.inkFor(Gs, F.across / ctx.softer.size, frame.tierR), as = (dyeFaceRes * frame.wholeDpr) / (alone * curDpr);
  const sphereChildOn = F.sphereChildOn = syncSphereWindow(ctx, frame, F, { worstPpt: as * parentGridS.worstPpt, centerPpt: as * parentGridS.centerPpt }, gainOf(ctx, frame, F, alone));
  const sWarm = warmAfterFramesS;
  sWarm.zooming = zooming; sWarm.shut = shut; sWarm.activePlayOrPaint = !!(frame.playing || frame.painting); sWarm.activeMovingTouch = activeMovingTouch; sWarm.renderCount = renderCount; sWarm.hasParallelCompile = ctx.hasParallelCompile;
  if (plan.warmAfterFrames(ctx.dev, sWarm) && typeof sg.warmStep === 'function') {
    sg.warmStep(ctx.hasParallelCompile && !ctx.dev.isPhone ? 2 : 1);
  }
  const sphereZoomGL = ctx.sphereZoomGL;
  const sphereBlendEff = (sphereZoomGL && sphereZoomGL.isActive()) ? shownWeight(sphereZoomGL) : 0;
  const preGridS = (sphereChildOn && sphereZoomGL && sphereZoomGL.isActive() && isChildActiveNow(ctx.prevRenderInfo.childActive, sphereBlendEff))
    ? measureWithWindow(ctx, chart, pptGridOptsS, dyeFaceRes, spPlan, sphereZoomGL, sphereBlendEff)
    : parentGridS;

  // (the film run backwards is laid over the ink before the scene is opened, on a cube as large as the ink that this picture wants)
  readLevel(ctx, frame, F, sphereBlendEff);
  if (ctx.turnWanted?.()) sg.fitInk(Gs, F.across, F.level, ctx.softer);
  // (parentGridS: how many pixels a texel of the cube fills, where it fills the most)
  // (the ball itself shows no more of a film than its cube holds. Its window shows the film's layers as they are, and asks for a texel to a pixel of the screen: so many to a radian, in the middle of what is seen, or of a sheet that goes on for ever)
  const px = sphereChildOn ? (isWorn || isSheetChart(chart) ? Gs : spPlan).originScale * frame.wholeDpr : 0;
  F.shown = showTurnFilm(ctx, sphereZoomGL, sphereChildOn, px > 0 ? [px, px] : null, { fine: parentGridS.worstPpt * (2 * dyeFaceRes) / (Math.PI * ctx.softer.size) });

  // the picture
  // (the shock filter of a stopped picture goes by the finer of the two inks, as ever)
  beginScene(ctx, frame, sphereOut, Math.min(parentGridS.centerPpt, preGridS.centerPpt));
  F.targetFbo = sceneOf(sphereOut);
  // (at rest the window hides a part of the ball's own picture wholly, a quarter of a flat map and nearly all of a globe that is near: that part is not painted)
  F.cover = !shut && sphereChildOn && sphereZoomGL?.isActive() ? sphereZoomGL.covers({ motionAlpha: frame.mAlphaR, nTaps: frame.nTaps, activePlay: !!frame.playing, open: frame.shutOpen }) : null;
  const ok = paintSphere(ctx, frame, F);
  const laid = ok && layWindow(ctx, frame, F);
  if (ok) {
    if (sphereOut.shockActive) paintShockVelocity(ctx, frame, F, sphereOut.shockPassRef);
    endScene(ctx, frame, sphereOut);
  }
  if (ok && !shut && !zooming && !activeMovingTouch && renderCount >= 2 && typeof sg.warmStep === 'function' && typeof sg.isTentReady === 'function' && !sg.isTentReady()) {
    sg.warmStep(ctx.hasParallelCompile && !ctx.dev.isPhone ? 2 : 1);
  }
  recordSphere(ctx, frame, F, laid, parentGridS, pptGridOptsS);
  ctx.setVp(wPx, hPx);
  ctx.setLastWritten(null, false);
  return ok;
}
