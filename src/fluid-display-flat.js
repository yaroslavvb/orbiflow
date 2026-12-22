// fluid-display-flat.js — a frame of the fluid on a flat surface, in the plane or in a chart of it: the zoom window
// (fluid-display-flat-child.js), then the picture, sharp, or exposed over the step it made: along the one motion that
// carried it (fluid-display-flat-shut.js), from a sheet of a turning sphere (fluid-riemann-sheet-gl.js), or folded
// moment by moment (fluid-display-chart-shut.js, and the display's own program).

import { defaultRiemannView } from './euclid-chart.js';
import { flag } from './flags.js';
import { fluidDarkMode } from './fluid-shaders-common.js';
import { computeViewportPptGrid } from './fluid-ppt.js';
import * as plan from './plan-fluid-render.js';
import { planeStood } from './riemann-sheet.js';
import { I3 } from './gl-math.js';
import { showTurnFilm, isChildActiveNow } from './fluid-display-child.js';
import { shockForceSyncNow, sceneFboOf, beginTwoDBloomScene } from './fluid-display-scene.js';
import { setMipFilter, prepareLinMip } from './fluid-display-mip.js';
import { frameShutStep, softEndOf } from './fluid-display-exposure.js';
import { placeFlatWindow, syncFlatWindow } from './fluid-display-flat-child.js';
import { measureFlatFlow, exposeFlatFlow, drawFlatDisplay } from './fluid-display-flat-shut.js';
import { chartShut, ensureEuclidChartShutP, warmRiemUpsampler, euclidChartTravelPx, bindChartShut, finishScaledOut, drawClipped } from './fluid-display-chart-shut.js';
import { ensureRiemannSheetP, releaseRiemannSheet, refitRiemannSheets, drawRiemannSheet } from './fluid-riemann-sheet-gl.js';
import { setFidelityOut } from './fluid-display-metrics.js';
import { PLANE_ID, PROJ_ID, RIEMANN_ID, RING_ID } from './chart-ids.js';

/**
 * What the steps of one frame hand to each other: one record, written again at every frame (none is made for it).
 *   Vi            the picture's plane to the piece's              lowTierE      the plan's low level of quality
 *   zoomChildOn   the zoom window is shown                        skipSymFold   the ink holds the piece's symmetries: no fold
 *   displayEP     the display's program                           mainOutFbo    where the frame is painted (null: the canvas)
 *   shownDyeObjE  the ink that is shown                           linMipObjE    the small picture of its light, or null
 *   didMipE       coarser copies are read                         mipTargetE    and of which of the two
 */
const flatFrame = {
  Vi: I3, lowTierE: false, zoomChildOn: false, skipSymFold: false, displayEP: null, mainOutFbo: null,
  shownDyeObjE: null, linMipObjE: null, mipTargetE: null, didMipE: false,
};

// The flow of the ink under this picture, for the shock filter: painted once the picture is (finishTwoDRender).
function paintShockVelocity(ctx, frame, out, Vi) {
  const { W, H, cx, cy, Rpx, scaleE, Ge, euclidChartId } = frame, { currentDomain } = ctx;
  return out.shockPassRef.renderVelocityE({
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
    euclidParam: euclidChartId === PROJ_ID ? [Ge.projR, 0, 0, 0] : euclidChartId === RIEMANN_ID ? [Ge.stereoR, 0, 0, 0] : euclidChartId === RING_ID ? [Ge.ringKappa, Ge.ringMid, 0, 0] : [0, 0, 0, 0],
    riemannT: (Ge && Ge.riemannView) || defaultRiemannView(frame.subtypeE || 'wallpaper'),
    forceSync: shockForceSyncNow(ctx, frame),
  });
}

// The ink of the frame, and coarser copies of it where Riemann's sphere shrinks the plane.
function mipFlatDye(ctx, frame, F) {
  const { Ge, euclidChartId, subtypeE, shut, before, wPx, hPx } = frame, gl = ctx.gl;
  const shownDyeObjE = ctx.displayDye();
  // The zoom patch only covers a finite part of the plane. At infinity
  // even the lean pass needs the parent tile's coarsest mip levels.
  const poleMip = euclidChartId === RIEMANN_ID && subtypeE === 'wallpaper' &&
    (Ge.riemannView[8] < 0.75 || (shut && before?.riemannView?.[8] < 0.75));
  const canMipE = euclidChartId === RIEMANN_ID && (poleMip || (!F.zoomChildOn && frame.tierR < 2)) &&
    shownDyeObjE?.tex && typeof gl.generateMipmap === 'function' && gl.LINEAR_MIPMAP_LINEAR;
  const linMipObjE = canMipE && !frame.overlay && subtypeE === 'wallpaper'
    ? prepareLinMip(ctx, shownDyeObjE, fluidDarkMode(frame.dark, frame.args?.jets), gl.REPEAT, F.mainOutFbo, wPx, hPx)
    : null;
  F.shownDyeObjE = shownDyeObjE;
  F.linMipObjE = linMipObjE;
  F.mipTargetE = linMipObjE || shownDyeObjE;
  F.didMipE = canMipE && (linMipObjE ? true : setMipFilter(gl, shownDyeObjE, true));
}

// (what the lever of the chart's moments reads, filled before each call)
const chartShutterTapsS = { tapCap: 0, tierR: 0, displayFilterKnob: undefined, lowTierE: false, warm: false, nTaps: 0, chartTravelPx: 0, stepPx: 0 };
const chartShutterTapsOut = { cTaps: 0, cNoJit: false };

// The exposure itself, or the programs' warming on a frame at rest: from the sheet where the sphere turned over a plane that
// stood, and else in the one pass.
function drawChartShut(ctx, frame, F, S, sheetP, expose, fbSweep) {
  const { wPx, hPx, Ge, euclidChartId, nTaps, before } = frame, { Vi } = F, gl = ctx.gl;
  const { shutChartP, warm, fbOpenE, chartTravelPx } = S;
  // (the soft end of a fast frame, as on the plane; its moments go on along the same map beyond the step before.
  //  The plan's taps are handed the way over the whole exposure, cReachPx, where they were handed chartTravelPx,
  //  and the frame's own way beside it: a phone and a tablet count their moments by that one)
  const cSoft = warm ? 0 : Math.max(0, Math.min(softEndOf(ctx, frame, chartTravelPx), fbSweep / Math.max(1e-6, fbOpenE) - 1));
  const cReachPx = chartTravelPx * (1 + cSoft);
  const sChart = chartShutterTapsS;
  sChart.tapCap = frame.tapCap; sChart.tierR = frame.tierR; sChart.displayFilterKnob = ctx.readKnob('fluid.displayFilter'); sChart.lowTierE = F.lowTierE;
  sChart.warm = warm; sChart.nTaps = nTaps; sChart.chartTravelPx = cReachPx; sChart.stepPx = chartTravelPx;
  const { cTaps, cNoJit } = plan.chartShutterTaps(ctx.dev, sChart, chartShutterTapsOut);
  const openAll = fbOpenE * (1 + cSoft);
  S.cSoft = cSoft; S.cReachPx = cReachPx; S.cTaps = cTaps; S.cNoJit = cNoJit; S.openAll = openAll;
  S.fastRiem = euclidChartId === RIEMANN_ID && !warm && expose && (chartTravelPx >= 100 || (cTaps >= 8 && chartTravelPx >= 18 && wPx * hPx > 4.5e6)) && !!shutChartP.up;
  S.outW = wPx; S.outH = hPx; S.shutOutFbo = F.mainOutFbo; S.fastTarget = null;
  const bindShut = (P, taps, open, soft, noJit) => bindChartShut(ctx, frame, F, S, P, taps, open, soft, noJit);
  const Rnow = Ge && Ge.riemannView, Rwas = before && before.riemannView;
  const turned = !warm && Array.isArray(Rwas) && Rwas.length === 9 && planeStood(Vi, before.Vi);
  const sheetDrew = !!(sheetP && Rnow && (warm ? !sheetP.drawn : turned)) && drawRiemannSheet(ctx, frame, F, S, sheetP, bindShut);
  // (the one pass: every frame the sheet did not draw, and its own first draw at rest, once)
  if (!sheetDrew && !(warm && shutChartP.drawn)) {
    bindShut(shutChartP, cTaps, openAll, cSoft, cNoJit);
    if (warm) drawClipped(gl);
    else {
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (S.fastRiem) finishScaledOut(ctx, frame, F, S);
      ctx.lastFlowTaps = { n1: cTaps, n2: 0, total: cTaps, effective: Math.floor(cTaps / (1 + cSoft) + 1e-9), passes: 1, jitter: !cNoJit, tentTravel: chartTravelPx, steps: 1 + cSoft, coveredSteps: openAll };
    }
    shutChartP.drawn = true;
  }
  // (a warm frame has warmed what it could: a picture no sheet can be made for leaves the one pass its frames)
  if (warm && sheetP) sheetP.drawn = true;
}

// The chart's own shutter: warmed at rest, and the frame's where the picture moves by it. Gives whether it drew the frame.
function exposeChart(ctx, frame, F, fbOpenE, fbSweep, chartTravelPx) {
  const { euclidChartId, zooming, shut, nTaps } = frame, { displayEP } = F;
  const gl = ctx.gl, activeMovingTouch = ctx.activeMovingTouch;
  // Sat 12 Dec, 18:08. LINK_STATUS on the first Riemann drag took more
  // than 100 ms. Link as the chart opens. A clipped draw warms the Metal
  // pipeline in the same target the real shutter uses, before the ordinary
  // sharp pass covers it. DISPLAY_E can expose a step while the link runs.
  const needsExposure = chartTravelPx >= 0.35 && nTaps > 1;
  const shutChartP = euclidChartId !== PLANE_ID && frame.useFastShutter && frame.tapCap > 1
    ? ensureEuclidChartShutP(gl, displayEP, needsExposure) : null;
  // (the sheet's four programs, compiled as the chart opens; null until all are linked, and with its flag off)
  if (shutChartP && euclidChartId === RIEMANN_ID) warmRiemUpsampler(gl, shutChartP);
  const sheetOn = euclidChartId === RIEMANN_ID && !frame.overlay && flag('fluid.riemannSheet');
  const sheetP = shutChartP && sheetOn ? ensureRiemannSheetP(gl, displayEP) : null;
  if (!sheetOn) releaseRiemannSheet(gl, displayEP);
  const warm = shutChartP && (!shutChartP.drawn || (sheetP && !sheetP.drawn)) && !shut && !zooming && !activeMovingTouch;
  const expose = shutChartP && needsExposure;
  if (warm || expose) {
    const S = chartShut;
    S.shutChartP = shutChartP; S.warm = warm; S.fbOpenE = fbOpenE; S.chartTravelPx = chartTravelPx;
    drawChartShut(ctx, frame, F, S, sheetP, expose, fbSweep);
  }
  // (a picture that changed its size at rest has its sheets made again at rest, and not under the next hand)
  if (sheetP && sheetP.drawn && !warm && !expose && !shut && !zooming && !activeMovingTouch) refitRiemannSheets(ctx, frame, F, sheetP);
  return expose;
}

// The frame in one pass: in the chart's own shutter where it has it, else in the display's program, at rest or folded at
// each moment.
function exposeFlatOnce(ctx, frame, F) {
  const { W, H, Ge, euclidChartId, picToDom, before, shut, nTaps } = frame, { Vi } = F;
  // (the one-pass shutter, where the two passes cannot run: the same step and no longer. It was `shutOpen`,
  //  twice the step, the second half beyond where the picture had stood.)
  let fbOpenE = frameShutStep(frame), fbSweep = Infinity;
  if (shut && ctx.currentDomain.rosette && before && before.Vi && picToDom && picToDom.Vi) {
    const dAng = Math.abs(Math.atan2(
      Vi[0] * before.Vi[3] - Vi[3] * before.Vi[0],
      Vi[0] * before.Vi[0] + Vi[3] * before.Vi[3],
    ));
    const maxFbRot = 1.85;
    if (dAng * fbOpenE > maxFbRot) fbOpenE = maxFbRot / Math.max(1e-4, dAng);
    fbSweep = maxFbRot / Math.max(1e-6, dAng);
  }
  const chartTravelPx = (shut && nTaps > 1 && frame.useFastShutter && before && euclidChartId !== PLANE_ID)
    ? euclidChartTravelPx(Ge, euclidChartId, Vi, before, fbOpenE, W, H)
    : 0;
  if (exposeChart(ctx, frame, F, fbOpenE, fbSweep, chartTravelPx)) return;
  ctx.lastFlowTaps = shut ? { n1: nTaps, n2: 0, total: nTaps, effective: nTaps, passes: 1, jitter: true, coveredSteps: fbOpenE, ...(chartTravelPx > 0 ? { tentTravel: chartTravelPx } : null) } : null;
  drawFlatDisplay(ctx, frame, F, nTaps, fbOpenE, frame.turnVal, false);
}

const flatLowTierS = { stepRateKnob: undefined, perfGovernor: undefined, useBilinear: 0 };

export function renderEuclideanBranch(ctx, frame, out) {
  const { args, W, H, cx, cy, Rpx, curDpr, scaleE, chart, zoom, euclidChartId, subtypeE, picToDom } = frame;
  const { currentDomain, DYE_RES } = ctx, F = flatFrame;

  const Vi = F.Vi = (picToDom && picToDom.Vi) || I3;
  const eLow = flatLowTierS;
  eLow.stepRateKnob = ctx.readKnob('fluid.stepRate'); eLow.perfGovernor = flag('perf.governor'); eLow.useBilinear = frame.useBilinear;
  F.lowTierE = plan.flatLowTier(ctx.dev, eLow);
  const eMax = Math.max(
    Math.hypot(currentDomain.e1[0], currentDomain.e1[1]),
    Math.hypot(currentDomain.e2[0], currentDomain.e2[1])
  );

  // the zoom window
  const windowAt = placeFlatWindow(ctx, frame, Vi, eMax);
  const pptGridOptsE = {
    W, H, zoom, dpr: curDpr, dyeRes: DYE_RES, cx, cy, Rpx, scaleE,
    subtype: subtypeE, cellScale: args.cellScale || 1, riemannView: args.riemannView, Vi,
  };
  const parentGridE = computeViewportPptGrid(currentDomain, chart, pptGridOptsE);
  const zoomChildOn = F.zoomChildOn = syncFlatWindow(ctx, frame, F.lowTierE, windowAt, eMax, parentGridE);
  const zoomGL = ctx.zoomGL;
  showTurnFilm(ctx, zoomGL, zoomChildOn);
  const eChildBlendRaw = (zoomChildOn && zoomGL && zoomGL.isActive()) ? zoomGL.blendWeight() : 0;
  const eChildActive = !!(zoomChildOn && zoomGL && zoomGL.isActive() && isChildActiveNow(ctx.prevRenderInfo.childActive, eChildBlendRaw));
  const fidelityGridE = eChildActive
    ? computeViewportPptGrid(currentDomain, chart, {
        ...pptGridOptsE,
        euclidChild: { active: true, ...zoomGL.rect(), dyeRes: zoomGL.dyeRes, blendWeight: zoomGL.blendWeight() },
      })
    : parentGridE;

  // the picture
  beginTwoDBloomScene(ctx, frame, out, !!(currentDomain.frieze || currentDomain.rosette || euclidChartId !== PLANE_ID || frame.overlay), fidelityGridE.centerPpt);
  F.skipSymFold = !!(flag('fluid.fusePasses') && !currentDomain.frieze);
  F.displayEP = ctx.displayEP;
  F.mainOutFbo = sceneFboOf(out);
  if (out.shockActive && out.shockPassRef) out.shockVelFn = () => paintShockVelocity(ctx, frame, out, Vi);
  const flow = measureFlatFlow(ctx, frame, Vi);
  mipFlatDye(ctx, frame, F);
  try {
    if (flow.canFlowBlurE) exposeFlatFlow(ctx, frame, F, flow);
    else exposeFlatOnce(ctx, frame, F);
  } finally {
    if (F.didMipE) setMipFilter(ctx.gl, F.mipTargetE, false);
  }
  setFidelityOut(out, fidelityGridE, parentGridE, eChildActive, eChildActive ? zoomGL.rect().span : 0, W, H);
}
