// fluid-display-flat.js — a frame of the fluid on a flat surface, in the plane or in a chart of it: the zoom window
// (fluid-display-flat-child.js), then the picture, sharp, or exposed over the step it made: along the one motion that
// carried it (fluid-display-flat-shut.js), from a sheet of a turning sphere (fluid-riemann-sheet-gl.js), or folded
// moment by moment (fluid-display-chart-shut.js, and the display's own program).

import { ballOf, poseAt, poseBeside } from './ball-near.js';
import { flag } from './flags.js';
import { FILM_EDGE, edgeTexel, fluidDarkMode } from './fluid-shaders-common.js';
import { computeViewportPptGrid } from './fluid-ppt.js';
import * as plan from './plan-fluid-render.js';
import { planeStood } from './riemann-sheet.js';
import { I3 } from './gl-math.js';
import { showTurnFilm, isChildActiveNow, gridOfWhole } from './fluid-display-child.js';
import { shockForceSyncNow, sceneFboOf, beginTwoDBloomScene } from './fluid-display-scene.js';
import { setMipFilter, prepareLinMip } from './fluid-display-mip.js';
import { frameShutStep, softEndOf } from './fluid-display-exposure.js';
import { placeFlatWindow, syncFlatWindow } from './fluid-display-flat-child.js';
import { measureFlatFlow, exposeFlatFlow, drawFlatDisplay, flatSmear } from './fluid-display-flat-shut.js';
import { chartShut, euclidChartTravelPx, bindChartShut, finishScaledOut } from './fluid-display-chart-shut.js';
import { ensureRiemannSheetP, releaseRiemannSheet, refitRiemannSheets, drawRiemannSheet } from './fluid-riemann-sheet-gl.js';
import { setFidelityOut } from './fluid-display-metrics.js';
import { PLANE_ID, PROJ_ID, RIEMANN_ID, RING_ID } from './chart-ids.js';

/**
 * What the steps of one frame hand to each other: one record, written again at every frame (none is made for it).
 *   Vi            the picture's plane to the piece's              lowTierE      the plan's low level of quality
 *   pose, poseWas the same, now and a step ago, as the programs take it: on Riemann's sphere at the ball's anchor, less whole steps of the cell (ball-near.js)
 *   zoomChildOn   the zoom window is shown                        skipSymFold   the ink holds the piece's symmetries: no fold
 *   mainOutFbo    where the frame is painted (null: the canvas)
 *   shownDyeObjE  the ink that is shown                           linMipObjE    the small picture of its light, or null
 *   didMipE       coarser copies are read                         mipTargetE    and of which of the two
 */
const flatFrame = {
  Vi: I3, pose: I3, poseWas: I3, lowTierE: false, zoomChildOn: false, skipSymFold: false, mainOutFbo: null,
  shownDyeObjE: null, linMipObjE: null, mipTargetE: null, didMipE: false,
};

// The flow of the ink under this picture, for the shock filter: painted once the picture is (finishTwoDRender).
function paintShockVelocity(ctx, frame, out, pose) {
  const { W, H, cx, cy, Rpx, scaleE, Ge, euclidChartId } = frame, { currentDomain } = ctx;
  return out.shockPassRef.renderVelocityE({
    velTex: ctx.velFbo ? ctx.carrier().tex : null,
    center: [Ge ? Ge.cx : cx, Ge ? Ge.cy : cy],
    size: [W, H],
    scaleE,
    vi0: pose.slice(0, 3),
    vi1: pose.slice(3, 6),
    inv: currentDomain.inv,
    frieze: currentDomain.frieze,
    stripHalf: currentDomain.stripHalf || 0,
    rpx: Ge ? Ge.Rpx : Rpx,
    euclidChart: euclidChartId,
    euclidParam: euclidChartId === PROJ_ID ? [Ge.projR, 0, 0, 0] : euclidChartId === RING_ID ? [Ge.ringKappa, Ge.ringMid, 0, 0] : [0, 0, 0, 0],
    near: Ge && euclidChartId === RIEMANN_ID ? ballOf(Ge) : null,
    forceSync: shockForceSyncNow(ctx, frame),
  });
}

/**
 * Whether the picture shows a place where the ball, turned by V, shrinks the plane until more than one texel of the ink falls on a pixel of the window (riemannLight): a part of the ball's edge, or else
 * a corner of the picture, for while infinity is behind the ball no place inside shrinks it more than all four of them. (A unit of the plane is Rpx (1 + n · N) / stereoR px long at the place n of
 * the unit ball, N the plane's origin on it, and a pixel takes in 1 / √n.z as much of it: BALL_PIXEL_GLSL)
 */
function shrunkInSight(ctx, { W, H, cx, cy, Rpx, Ge, fullW, lightDye }, V) {
  const [a, b, c, d] = ctx.currentDomain.inv, texels = (lightDye * Math.sqrt(Math.abs(a * d - b * c)) * Ge.stereoR * W) / (fullW * Rpx);
  for (let i = 0; i < 4; i++) {
    const x = ((i & 1 ? W : 0) - cx) / Rpx, y = (cy - (i & 2 ? H : 0)) / Rpx, z = Math.sqrt(Math.max(0, 1 - x * x - y * y));
    if (texels > 1.4 * Math.sqrt(z) * (1 + V[2] * x + V[5] * y + V[8] * z)) return true;
  }
  return false;
}

// The ink of the frame, and coarser copies of it where Riemann's sphere shrinks the plane.
function mipFlatDye(ctx, frame, F) {
  const { Ge, euclidChartId, subtypeE, shut, before } = frame, gl = ctx.gl;
  const shownDyeObjE = ctx.displayDye();
  // The zoom patch only covers a finite part of the plane. At infinity
  // even the lean pass needs the parent tile's coarsest mip levels.
  // (and so does the ball's edge while infinity is behind it. Until Sun 27 Dec 2026 it had none under a window, which stays as a zoom
  // comes home, nor at the levels 2 and 3: a band of a tenth of the ball there was a tenth darker than it had been before the zoom)
  const wallpaper = euclidChartId === RIEMANN_ID && subtypeE === 'wallpaper', shrunk = (V) => V[8] < 0.75 || shrunkInSight(ctx, frame, V);
  const canMipE = (wallpaper ? shrunk(Ge.riemannView) || (shut && before?.riemannView && shrunk(before.riemannView)) : euclidChartId === RIEMANN_ID && !F.zoomChildOn && frame.tierR < 2) &&
    shownDyeObjE?.tex && typeof gl.generateMipmap === 'function' && gl.LINEAR_MIPMAP_LINEAR;
  const linMipObjE = canMipE && !frame.overlay && subtypeE === 'wallpaper'
    ? prepareLinMip(ctx, shownDyeObjE, fluidDarkMode(frame.dark, frame.args?.jets), gl.REPEAT)
    : null;
  F.shownDyeObjE = shownDyeObjE;
  F.linMipObjE = linMipObjE;
  F.mipTargetE = linMipObjE || shownDyeObjE;
  F.didMipE = canMipE && (linMipObjE ? true : setMipFilter(gl, shownDyeObjE, true));
}

// (what the lever of the chart's moments reads, filled before each call)
const chartShutterTapsS = { tapCap: 0, tierR: 0, displayFilterKnob: undefined, lowTierE: false, nTaps: 0, chartTravelPx: 0, stepPx: 0 };
const chartShutterTapsOut = { cTaps: 0, cNoJit: false };

// The exposure itself: from the sheet where the sphere turned over a plane that stood, and else in the one pass.
function drawChartShut(ctx, frame, F, S, sheetP, fbSweep) {
  const { wPx, hPx, wholePx, Ge, euclidChartId, nTaps, before } = frame, { Vi } = F, gl = ctx.gl;
  const { shutChartP, fbOpenE, chartTravelPx } = S;
  // (the soft end of a fast frame, as on the plane; its moments go on along the same map beyond the step before.
  //  The plan's taps are handed the way over the whole exposure, cReachPx, where they were handed chartTravelPx,
  //  and the frame's own way beside it: a phone and a tablet count their moments by that one)
  const cSoft = Math.max(0, Math.min(softEndOf(ctx, frame, chartTravelPx), fbSweep / Math.max(1e-6, fbOpenE) - 1));
  const cReachPx = chartTravelPx * (1 + cSoft);
  const sChart = chartShutterTapsS;
  sChart.tapCap = frame.tapCap; sChart.tierR = frame.tierR; sChart.displayFilterKnob = ctx.readKnob('fluid.displayFilter'); sChart.lowTierE = F.lowTierE;
  sChart.nTaps = nTaps; sChart.chartTravelPx = cReachPx; sChart.stepPx = chartTravelPx;
  const { cTaps, cNoJit } = plan.chartShutterTaps(ctx.dev, sChart, chartShutterTapsOut);
  const openAll = fbOpenE * (1 + cSoft);
  S.cSoft = cSoft; S.cReachPx = cReachPx; S.cTaps = cTaps; S.cNoJit = cNoJit; S.openAll = openAll;
  S.fastRiem = euclidChartId === RIEMANN_ID && (chartTravelPx >= 100 || (cTaps >= 8 && chartTravelPx >= 18 && wholePx > 4.5e6)) && !!S.up;
  S.outW = wPx; S.outH = hPx; S.shutOutFbo = F.mainOutFbo; S.fastTarget = null;
  const bindShut = (P, taps, open, soft, noJit) => bindChartShut(ctx, frame, F, S, P, taps, open, soft, noJit);
  const Rnow = Ge && Ge.riemannView, Rwas = before && before.riemannView;
  const turned = Array.isArray(Rwas) && Rwas.length === 9 && planeStood(Vi, before.Vi);
  const sheetDrew = !!(sheetP && Rnow && turned) && drawRiemannSheet(ctx, frame, F, S, sheetP, bindShut);
  // (the one pass has every other frame)
  if (!sheetDrew) {
    bindShut(shutChartP, cTaps, openAll, cSoft, cNoJit);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (S.fastRiem) finishScaledOut(ctx, frame, F, S);
    ctx.lastFlowTaps = { n1: cTaps, n2: 0, total: cTaps, effective: Math.floor(cTaps / (1 + cSoft) + 1e-9), passes: 1, jitter: !cNoJit, tentTravel: chartTravelPx, steps: 1 + cSoft, coveredSteps: openAll };
  }
}

/** How far the picture of a chart has to go over its exposure for that to be seen, CSS px. */
const CHART_PX = 0.35;

// The chart's own shutter, where the picture moves by it. Gives whether it drew the frame.
function exposeChart(ctx, frame, F, fbOpenE, fbSweep, chartTravelPx) {
  const { euclidChartId, zooming, shut, nTaps } = frame;
  // Its programs are asked for as the chart opens, moving or not, and each is there once it has been drawn with ahead
  // (fluid-gl-compile.js, lateProgram): until then a step is drawn sharp. (Sat 12 Dec, 18:08: LINK_STATUS on the first
  // Riemann drag took more than 100 ms. Wed 23 Dec: the first draws of all six in one frame at rest took as much)
  const has = euclidChartId !== PLANE_ID && frame.useFastShutter && frame.tapCap > 1;
  const sheetOn = euclidChartId === RIEMANN_ID && !frame.overlay && flag('fluid.riemannSheet');
  // (those that the first picture of the visit did not wait for as it moves for the first time: fluid-gl-compile.js, ofMotion)
  const now = (key) => has && (chartTravelPx >= CHART_PX || !ctx.isOwed?.(key));
  const shutChartP = now('chart.shut') ? ctx.lateProgram('chart.shut') : null;
  const up = euclidChartId === RIEMANN_ID && now('chart.up') ? ctx.lateProgram('chart.up') : null;
  const sheetP = sheetOn && now('chart.bake') ? ensureRiemannSheetP(ctx) : null;
  if (!sheetOn) releaseRiemannSheet(ctx);
  if (shutChartP && chartTravelPx >= CHART_PX && nTaps > 1) {
    const S = chartShut;
    S.shutChartP = shutChartP; S.up = up; S.fbOpenE = fbOpenE; S.chartTravelPx = chartTravelPx;
    drawChartShut(ctx, frame, F, S, sheetP, fbSweep);
    // (not for Riemann's sphere: a ball's shaded ground wears the glow as its ink does, and a smear makes no more of it)
    if (euclidChartId !== RIEMANN_ID) ctx.smear = flatSmear(S.cReachPx, frame.scaleE);
    return true;
  }
  if (sheetP && !shut && !zooming && !ctx.activeMovingTouch) refitRiemannSheets(ctx, frame, F, sheetP);
  return false;
}

// The frame in one pass: in the chart's own shutter where it has it, else in the display's program, sharp, or folded at
// each moment where nothing else will ever expose it. (`isGoing`: measureFlatFlow, of the plane)
function exposeFlatOnce(ctx, frame, F, isGoing) {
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
  const isPlane = euclidChartId === PLANE_ID, isFast = frame.useFastShutter;
  const moments = shut && nTaps > 1 && (isPlane ? isGoing : !isFast || chartTravelPx >= CHART_PX) ? ctx.momentsProgram('E', isFast && (isPlane ? 'flowPlaneFastP' : 'chart.shut')) : null, taps = moments ? nTaps : 1;
  ctx.lastFlowTaps = shut ? { n1: taps, n2: 0, total: taps, effective: taps, passes: 1, jitter: taps > 1, coveredSteps: fbOpenE, ...(chartTravelPx > 0 ? { tentTravel: chartTravelPx } : null) } : null;
  drawFlatDisplay(ctx, frame, F, moments || ctx.displayEP, moments ? taps : 0, moments ? fbOpenE : 0, frame.turnVal, false);
}

const flatLowTierS = { stepRateKnob: undefined, perfGovernor: undefined, useBilinear: 0 };
/**
 * Where time runs backwards both inks are a film's (fluid-turn-gl.js), and a zoom's window has the same two, with shorter edges. None opens until a texel of the film is so many pixels wide, and one that is open stays down to the second of these. They stand to one another as the two
 * zooms at which a window opens and shuts where there is no film (plan-fluid-render.js, euclidChildEnter): so a hand that rests there does not open and shut it.
 */
const FILM_SOFT_PX = 2.5, FILM_STAYS_PX = (FILM_SOFT_PX * 1.08) / 1.25;

export function renderEuclideanBranch(ctx, frame, out) {
  const { args, W, H, cx, cy, Rpx, curDpr, scaleE, chart, zoom, euclidChartId, subtypeE, picToDom } = frame;
  const { currentDomain, DYE_RES } = ctx, F = flatFrame;

  const Vi = F.Vi = (picToDom && picToDom.Vi) || I3;
  const eLow = flatLowTierS;
  eLow.stepRateKnob = ctx.readKnob('fluid.stepRate'); eLow.perfGovernor = flag('perf.governor'); eLow.useBilinear = frame.useBilinear;
  F.lowTierE = plan.flatLowTier(ctx.dev, eLow);
  const near = frame.Ge && euclidChartId === RIEMANN_ID ? ballOf(frame.Ge) : null, Vp = frame.before?.Vi || Vi;
  F.pose = near ? poseAt(Vi, near.w0, currentDomain.rosette || currentDomain.frieze ? null : currentDomain) : Vi;
  F.poseWas = near ? poseBeside(Vp, near.w0, F.pose) : Vp;
  const long = [Math.hypot(currentDomain.e1[0], currentDomain.e1[1]), Math.hypot(currentDomain.e2[0], currentDomain.e2[1])], eMax = Math.max(...long);

  // the zoom window
  const windowAt = placeFlatWindow(ctx, frame, Vi, eMax);
  const pptGridOptsE = {
    W, H, zoom, dpr: curDpr, dyeRes: DYE_RES, cx, cy, Rpx, scaleE,
    subtype: subtypeE, cellScale: args.cellScale || 1, riemannView: args.riemannView, Vi,
  };
  const parentGridE = computeViewportPptGrid(currentDomain, chart, pptGridOptsE);
  // (`px`: a unit of the plane in the pixels of the whole picture, also where the page has made it softer: gridOfWhole)
  const isPlane = euclidChartId === PLANE_ID, px = scaleE * frame.wholeDpr, grain = isPlane ? ctx.filmGrain(long) : 0;
  // (on the inverted plane a zoom goes to where the pieces are ever smaller, so it is no sign that the ink is too coarse: by the ink's own texels alone, as many of them to a pixel as open a window on the ball and as let one stay)
  const isFine = frame.Ge?.chart === 'inverted' && gridOfWhole(ctx, parentGridE).worstPpt < (ctx.zoomGL?.isActive() ? 1.08 : 1.25);
  const zoomChildOn = F.zoomChildOn = syncFlatWindow(ctx, frame, F.lowTierE, windowAt, eMax, parentGridE, isFine || (grain > 0 && px < (ctx.zoomGL?.isActive() ? FILM_STAYS_PX : FILM_SOFT_PX) * grain));
  const zoomGL = ctx.zoomGL;
  // (in the plane a film asks for a picture with a texel to a pixel of the screen; in the other charts, where one piece lies large here and small there, for one with as many as the ink has, laid as the piece lies. What the card has the time for is plan-film.js's)
  const filmed = showTurnFilm(ctx, zoomGL, zoomChildOn, isPlane ? [px * long[0], px * long[1]] : null, { near: ctx.flatNear, bends: !isPlane });
  const eChildBlendRaw = (zoomChildOn && zoomGL && zoomGL.isActive()) ? zoomGL.blendWeight() : 0;
  const eChildActive = !!(zoomChildOn && zoomGL && zoomGL.isActive() && isChildActiveNow(ctx.prevRenderInfo.childActive, eChildBlendRaw));
  const cells = filmed ? ctx.filmGrain(long) : 0, fine = cells / FILM_EDGE;           // (how many cells of the film there are to a unit of the surface, and as how many texels of the fluid's own ink they count)
  if (filmed) pptGridOptsE.dyeRes = fine * eMax;
  const inkGridE = filmed ? computeViewportPptGrid(currentDomain, chart, pptGridOptsE) : parentGridE;
  // (and with the window over that, where it counts for so many a side: of a film by the edges that it draws)
  const withWindow = (dyeRes) => computeViewportPptGrid(currentDomain, chart, { ...pptGridOptsE, euclidChild: { active: true, ...zoomGL.rect(), dyeRes, blendWeight: zoomGL.blendWeight() } }), span = eChildActive ? zoomGL.rect().span : 0;
  const fidelityGridE = !eChildActive ? inkGridE : withWindow(filmed ? span / edgeTexel(1 / cells, span / zoomGL.dyeRes, !isPlane) : zoomGL.dyeRes);
  // (the filter that sharpens a stopped picture, and is made ready while one is worked out, goes by the film's cells, as the page's word did until Thu 31 Dec 2026, and is as strong as it was: fluid-display-scene.js, planShockForFrame)
  const shockPpt = filmed && eChildActive && (args.paused || args.seeding) ? withWindow(Math.min(zoomGL.dyeRes, fine * span)).centerPpt : fidelityGridE.centerPpt;
  if (filmed) fidelityGridE.simPpt = parentGridE.worstPpt * (DYE_RES / ctx.SIM_RES);

  // the picture
  mipFlatDye(ctx, frame, F);
  beginTwoDBloomScene(ctx, frame, out, !!(currentDomain.frieze || currentDomain.rosette || euclidChartId !== PLANE_ID || frame.overlay), shockPpt);
  F.skipSymFold = !!(flag('fluid.fusePasses') && !currentDomain.frieze);
  F.mainOutFbo = sceneFboOf(out);
  if (out.shockActive && out.shockPassRef) out.shockVelFn = () => paintShockVelocity(ctx, frame, out, F.pose);
  const flow = measureFlatFlow(ctx, frame, Vi);
  try {
    if (flow.canFlowBlurE) exposeFlatFlow(ctx, frame, F, flow);
    else exposeFlatOnce(ctx, frame, F, flow.isGoing);
  } finally {
    if (F.didMipE) setMipFilter(ctx.gl, F.mipTargetE, false);
  }
  setFidelityOut(out, fidelityGridE, inkGridE, eChildActive, eChildActive ? zoomGL.rect().span : 0, W, H);
}
