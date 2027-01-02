// fluid-gl-frame.js — a frame of the engine, up to the drawing: the picture's size, where the piece stands in it, how it moves, its
// shutter and its light, worked out in that order into one record, which fluid-gl-render.js draws from.

import { chartGeom } from './chart.js';
import { isStripGeom } from './strip-chart.js';
import { euclidChartGeom, ringPeriodOf } from './euclid-chart.js';
import { radialTravelPx, zoomPivotHolds } from './exposure.js';
import { flag } from './flags.js';
import { knobDefs } from './knobs.js';
import { withClass, POWERVR_D_RE } from './device-profile.js';
import { turnAngle } from './gl-math.js';
import * as fluidPlan from './plan-fluid.js';
import { SOFTER } from './plan-late.js';
import { inkAfterWorn } from './plan-surface.js';
import { renderSphericalBranch, renderEuclideanBranch, renderHyperbolicBranch, finishTwoDRender, shutterStepOf } from './fluid-gl-render.js';
import { UHP_ID, PLANE_ID } from './chart-ids.js';
import { nowMs } from './browser.js';
import { isSphereDiscChart } from './chart-kinds.js';
import { copiesOnGrid } from './tc-inks.js';

/** All of the disc is read by a figure that says nothing of it (torus-print.js, inkWithin). */
const ALL_OF_IT = Object.freeze([1, 1]);

/** A caller that has placed the picture itself says where: its centre and its radius (the geodesic strip has none, and what it tells the shaders for one is its own). */
function placeAsAsked(G, args) {
  if (args.cx !== undefined) G.cx = args.cx;
  if (args.cy !== undefined) G.cy = args.cy;
  if (args.Rpx !== undefined && !isStripGeom(G)) G.Rpx = args.Rpx;
}

/** The card's pixels to a CSS pixel, for a picture of W x H that may have `most` of them. */
function dprWithin(most, W, H, dpr) {
  const rawArea = W * H * dpr * dpr;
  return dpr * (rawArea > most ? Math.sqrt(most / rawArea) : 1.0);
}

export function installFrame(ctx) {
  const { canvas } = ctx;
  let shutTurn = 0;                                      // (which of its 64 turns the shutter's jitter is at)

  // Persistent zero-allocation render context & scratch bags passed to fluid-gl-render.js helpers. (`devNow`, the frame's
  // own view of the device, is set with the first frame; `uhpPeriod`, `foldDomain`, `foldDue` and `directDue` are the
  // display's own, kept from one frame to the next.)
  const frame = {
    uhpPeriod: null, foldDomain: -1, foldDue: 0, directDue: 0,
    args: null, W: 0, H: 0, wPx: 0, hPx: 0, wholePx: 0, wholeDpr: 1, fullW: 0, lightDye: 1024, cx: 0, cy: 0, Rpx: 0, curDpr: 1, scaleE: 1,
    chart: 'disc', uhpAngle: 0, zoom: 1, G: null, Ge: null, euclidChartId: 0, subtypeE: null,
    picToDom: null, dark: false, before: null, useBilinear: 0, tierR: 0, activeDrs: 1,
    zooming: false, playing: false, painting: false, movingTouch: false, overlay: false,
    resized2D: false, kindNow: 'H', useFastShutter: true, tapCap: 8,
    shut: false, nTaps: 0, shutOpen: 0, shutStep: 0, shutFrames: 0, stepBeforePx: 0, turnVal: 0, mAlphaR: 0, fastTouchShut: false, shutFilter: 0,
    bloomLevels: 3, cuspCadenceR: 'auto', baseShutScale: 1.0, leastShutScale: 1.0, farShutScale: 1.0,
  };
  // (what the frame's levers of src/plan-fluid.js read, and those with two answers give: filled as the frame is worked
  // out, each value before the first lever that reads it; kept, so that a frame makes nothing)
  const S = {
    perfGovernor: undefined, filterForced: false, args: null, rawFilterKnob: undefined, tier: 0, renderer: '',
    playOrPaintR: false, activeMovingTouch: false, mAlphaR: 0,
    childActiveNow: false, chart: 'disc', tierR: 0, wantDyeRes: 0, DYE_RES: 0,
    rawTapCap: 8, fastTouchShut: false, shut: false, kindNow: 'H', tapCap: 8,
    wPx: 0, hPx: 0, zoom: 1, travelPx: 0, nTaps: 0,
    shutOpen: 0, useFastShutter: true, currentDomain: null, useBilinear: 0,
    cuspGL: false, cuspCount: 0, lastCuspCadence: 'auto', powerVrDR: false, tabletHeavyR: false, deskHeavyR: false,
    wideTabletUhpShut: false, shutFilter: 0, leastShutScale: 1.0, farShutScale: 1.0,
  };
  /** What the drawing of a flat or a hyperbolic piece finds out on its way (fluid-gl-render.js). */
  const drawn = {
    uhpFold: null,
    fidelityPpt: 1.0,
    fidelityRegionPpt: null,
    fidelityCenterPpt: 1.0,
    fidelityWorstPpt: 1.0,
    fidelityChildActive: false,
    fidelityChildSpan: 0,
    bloomActive: false,
    bloomPassRef: null,
    shockActive: false,
    shockPassRef: null,
    shockPlan: null,
    shockVelFn: null, box: null,
  };
  const knobNow = (name) => (ctx.knobsGetter ? ctx.knobsGetter(name) : undefined);

  /** The level and the class of a frame, the filter its ink is read with, and the picture's size in the card's pixels, into `size`: nothing else goes by it yet. */
  const size = { W: 0, H: 0, dpr: 1, wPx: 0, hPx: 0, fullW: 0, tierR: 0, activeDrs: 1, softer: SOFTER[0], devNow: null, isShot: false };
  function measurePicture(args) {
    const { W, H, dpr = 1 } = args;
    const tierR = Number.isFinite(args.tier) ? Math.max(0, Math.round(args.tier)) : 0;
    const filterDef = knobDefs()['fluid.displayFilter'];
    // (the frame's own view, under the frame's class: the render's own where it names one, else the engine's)
    const devNow = withClass(ctx.dev, args.gpuClass);
    // (the display filter at rest: src/plan-fluid.js, `keepSharp`; the flag read first, as before)
    S.perfGovernor = flag('perf.governor');
    S.filterForced = Boolean(args.displayFilter || (filterDef && filterDef.isForced));
    S.args = args;
    S.rawFilterKnob = knobNow('fluid.displayFilter');
    S.useBilinear = fluidPlan.keepSharp(devNow, S);
    const kDrs = Number.isFinite(args.drsScale) ? args.drsScale : knobNow('fluid.drsScaleOverride');
    const softer = SOFTER[Number.isFinite(args.softer) ? args.softer : knobNow('fluid.softer') || 0];
    const activeDrs = (Number.isFinite(kDrs) && kDrs > 0 ? kDrs : ctx.drsScale) * softer.size;
    // (the picture's budget: src/plan-fluid.js, `maxRenderArea`; and first how wide the picture would be at level 0, by whose pixels
    // the average of the ink's light is weighed at every level: fluid-display-uniforms.js, uCoarser)
    S.renderer = args.renderer || ctx.glRenderer;
    S.tier = 0;
    const fullW = Math.max(2, Math.round(W * dprWithin(fluidPlan.maxRenderArea(devNow, S), W, H, dpr)));
    S.tier = S.tierR = tierR;
    const effDpr = dprWithin(fluidPlan.maxRenderArea(devNow, S), W, H, dpr) * activeDrs;
    return Object.assign(size, { W, H, dpr, wPx: Math.max(2, Math.round(W * effDpr)), hPx: Math.max(2, Math.round(H * effDpr)), fullW, tierR, activeDrs, softer, devNow, isShot: !!args.isShot });
  }
  function sizePicture(args) {
    const { W, H, wPx, hPx, fullW, tierR, activeDrs, softer, devNow } = measurePicture(args);
    ctx.lastRenderTier = tierR; ctx.softer = softer;
    ctx.takePaper(size);
    ctx.lastCanvasW = wPx;
    ctx.lastCanvasH = hPx;
    // A picture that is softer because its card was late (plan-late.js, SOFTER) is the same picture with fewer pixels. So the rules
    // that go by how many it has (the grids, the shutter's exposures and its filter, how small it may be drawn while it moves) are told
    // how many the whole one has: in the half-plane an iPad's moving picture had up to 1.9 times the pixels at .8 of its size that it
    // had at .85, and on a laptop's screen a moving one had as many at .7 as whole.
    S.wPx = wPx / softer.size; S.hPx = hPx / softer.size; frame.wholePx = S.wPx * S.hPx; frame.wholeDpr = S.wPx / W;
    frame.args = args; frame.devNow = devNow; frame.tierR = tierR;
    frame.useBilinear = S.useBilinear; frame.activeDrs = activeDrs;
    frame.W = W; frame.H = H; frame.wPx = wPx; frame.hPx = hPx; frame.fullW = fullW; frame.curDpr = wPx / W;
    frame.dark = args.dark ?? false;
  }
  /**
   * The canvas has the size of the picture that comes, before the card is given the step that comes with it (fluid-gl-canvas.js). Behind that the page stood for the step's passes: 7 ms at each press of the Surface's tab on his laptop, whose figure wears a picture of another size, and as much at the way back
   * (until Thu 31 Dec 2026). What the step goes by, how large the picture before was, is as it was.
   */
  const fitAhead = (args) => { if (ctx.ready && !ctx.lost && ctx.active && args.W > 0 && args.H > 0) ctx.fitCanvas(measurePicture(args)); };

  /** Where the piece stands in the picture: the chart, its centre and its scale, and the zoom. */
  function placePicture(args) {
    const { W, H, chart = 'disc', uhpAngle = 0, picToDom = null } = args, { currentDomain } = ctx;
    const zoom = Number.isFinite(args.zoom) && args.zoom > 0 ? args.zoom : 1;
    ctx.lastRenderChart = chart;
    ctx.lastRenderZoom = zoom;
    const G = chartGeom(chart, W, H, uhpAngle, zoom, args.fitW || W, 0, 0, currentDomain.kind === 'H' ? args.deep || null : null);
    placeAsAsked(G, args);
    const scaleE = args.scaleE ?? (G.Rpx / 2.35);
    let subtypeE = null, Ge = null;
    if (currentDomain.kind === 'E') {
      subtypeE = args.subtype || (currentDomain.rosette ? 'rosette' : currentDomain.frieze ? 'frieze' : 'wallpaper');
      Ge = euclidChartGeom(chart, W, H, {
        subtype: subtypeE,
        zoom,
        scaleE,
        cellScale: args.cellScale || 1,
        riemannView: args.riemannView,
        ringPeriod: ringPeriodOf(currentDomain),
        fitW: args.fitW || W,
      });
      if (Ge) placeAsAsked(Ge, args);
    }
    S.chart = chart; S.zoom = zoom; S.currentDomain = currentDomain; S.kindNow = currentDomain.kind;
    // (a flat surface's radius is its own chart's: the inverted plane's ball is so many times larger, FLAT_BALL)
    frame.cx = G.cx; frame.cy = G.cy; frame.Rpx = Ge ? Ge.Rpx : G.Rpx;
    frame.scaleE = scaleE; frame.chart = chart; frame.uhpAngle = uhpAngle; frame.zoom = zoom;
    frame.G = G; frame.Ge = Ge; frame.euclidChartId = Ge ? Ge.chartId : 0; frame.subtypeE = subtypeE;
    frame.picToDom = picToDom; frame.kindNow = currentDomain.kind;
  }

  /** How the picture moves, and what moves it. */
  function readMotion(args) {
    if (typeof args.dyeOnly === 'boolean') ctx.dyeOnly = args.dyeOnly;
    // (a closed figure wears this picture, and asks so many cells a side of the ink: torus-print.js, inkAsked)
    // (and no more of them than the Pattern has where it has a window over all that it reads: fluid-display-hyp-child.js, windowHasAll. That goes by what the figure asks for on the highest level of the quality, wornAsks: a late card keeps it)
    const asks = frame.kindNow === 'H' && args.worn > 0 ? args.worn : 0;
    if (!asks) ctx.windowHasAll = false;
    ctx.isLaid = !!args.wornWithin;
    ctx.wornAsks = asks && (args.wornAtBest || asks); ctx.wornWithin = args.wornWithin ?? ALL_OF_IT; ctx.worn = asks && ctx.windowHasAll ? 1 : asks;
    ctx.updateMovingTouchState(args);
    const surrogateOn = flag('fluid.motionSurrogate') !== false;
    S.playOrPaintR = !!(args.playing || args.painting);
    S.mAlphaR = surrogateOn && !S.playOrPaintR && Number.isFinite(args.motionAlpha) ? Math.max(0, Math.min(1, args.motionAlpha)) : 0;
    S.activeMovingTouch = ctx.activeMovingTouch;
    // (a tablet in fast motion: src/plan-fluid.js, `fastTouchShut`, of the engine's first view and the motion)
    S.fastTouchShut = fluidPlan.fastTouchShut(ctx.dev, S);
    frame.zooming = !!args.zooming; frame.playing = !!args.playing; frame.painting = !!args.painting;
    frame.movingTouch = fluidPlan.frameMovingTouch(ctx.dev, S);
    frame.overlay = !!args.overlay;
    frame.mAlphaR = S.mAlphaR; frame.fastTouchShut = S.fastTouchShut;
  }

  // By how many texels a side of the ink the average of its light is weighed (uCoarser, uFinePx): by those that it is on, so that a picture at rest has no more of the average, which is soft, than its own ink asks for.
  // The average is the brighter of the two where the ink is thin. So where the ink goes to another grid, as a zoom ends, its share goes over in LIGHT_S of the print's own time, and not in the one picture: on 3333,
  // ∗237 and ∗642 that was 6 to 13 % darker than the one before it until Sun 27 Dec 2026. (For some hours of that day it went by the finest grid of the card, whatever grid the ink was on. In a window under 2,500 by 1,900
  // pixels a pattern of small tiles rests on the coarser one, sharp, and had a halo of the average round each shape: the strongest edges of ∗642 a third and more weaker than before)
  // A lower level of the quality, whose ink is on a coarser grid, keeps the share that level 0 has in this window, and so does a softer picture's.
  const LIGHT_S = 1;
  const light = { domain: -1, chart: '', lod: 0, at: 0 };
  function weighLight() {
    const dye = frame.tierR > 0 || ctx.inkPart < 1 ? Math.max(ctx.DYE_RES, ctx.wholeDyeRes(ctx.currentDomain, frame.chart, frame.zoom, 0, ctx.dyeOnly, frame.fullW, frame.fullW * frame.H / frame.W)) : ctx.DYE_RES;
    const lod = Math.log2(dye), isOther = light.domain !== ctx.inkSeq || light.chart !== frame.chart, may = Math.max(0, ctx.simTime - light.at) / LIGHT_S;
    light.lod = isOther ? lod : light.lod + Math.max(-may, Math.min(may, lod - light.lod));
    light.domain = ctx.inkSeq; light.chart = frame.chart; light.at = ctx.simTime;
    return light.lod === lod ? dye : 2 ** light.lod;
  }

  /** The grids that the picture wants, given to it while it rests. Gives whether there are any, with the programs to draw them. */
  function fitGrids(args) {
    const { currentDomain, hypZoomGL, zoomGL } = ctx, { kind } = currentDomain, { chart, zoom, tierR } = frame;
    frame.resized2D = false;
    if (kind !== 'S' && (!ctx.ensure2DResources(kind) || !ctx.ensureKindProgramsAsync(kind))) return false;
    ctx.setPassState();
    const inMotion = frame.zooming || (ctx.rendersSinceDomain > 0 && (ctx.activeMovingTouch || S.mAlphaR > 0.15));
    if (kind === 'S' || args.paused || inMotion) return true;

    const prevSim = ctx.SIM_RES, prevDye = ctx.DYE_RES;
    const wantSimRes = ctx.wantAdaptiveSimRes(currentDomain, chart);
    let wantDyeRes = ctx.wantAdaptiveDyeRes(currentDomain, chart, zoom, tierR, ctx.dyeOnly);
    const child = kind === 'H' ? hypZoomGL : zoomGL;
    S.childActiveNow = !!(child && child.isActive() && child.blendWeight() > 0.15);
    // (the ink grid while a zoom window is shown: src/plan-fluid.js, `dyeResUnderChild`)
    S.wantDyeRes = wantDyeRes; S.DYE_RES = prevDye;
    // (a softer picture gives up its part of the ink's grid, and has it back, under a zoom's window too)
    const turns = ctx.softer.ink !== ctx.inkPart;
    // (what the figure asks for it has at once, whether a window is still going or not. And where none wears the picture any more, or the window has all that it reads, the ink that was finer for it stays until the window is there: plan-surface.js, inkAfterWorn)
    const least = wantDyeRes, stays = !turns && ctx.wornRes === prevDye && ctx.worn < 2 && wantDyeRes < prevDye;
    if (stays) wantDyeRes = inkAfterWorn(wantDyeRes, prevDye, child?.isActive() ? child.blendWeight() : 0, tierR);
    else if (!turns && !ctx.worn && !(kind === 'H' && (chart === 'uhp' || copiesOnGrid(currentDomain) >= 2) && wantDyeRes > prevDye)) wantDyeRes = fluidPlan.dyeResUnderChild(ctx.dev, S);
    const simAnew = wantSimRes !== prevSim, dyeAnew = wantDyeRes !== prevDye;
    // (in the first moments of a visit the program that brings the ink over to another grid may be still to come. The picture stays on the grid it has until then: asked for here it held that of a phone for 0.14 s on the tests' card, two seconds in)
    if ((simAnew || dyeAnew) && ctx.renderCount > 0 && ctx.isOwed?.('remapP')) { ctx.askOwed('remapP'); return true; }
    ctx.inkPart = ctx.softer.ink;
    if (simAnew) ctx.setSimGrid(wantSimRes, true);
    if (dyeAnew) {
      ctx.setDyeGrid(wantDyeRes, true, ctx.worn > 0 || (stays && wantDyeRes > least));
      ctx.pendingTransitions.push({ kind: 'dye-res', fromRes: prevDye, toRes: ctx.DYE_RES, tier: tierR, abrupt: false });
    }
    if (simAnew || dyeAnew) { frame.resized2D = true; ctx.setPassState(); }
    if (simAnew && !dyeAnew) {
      ctx.pendingTransitions.push({ kind: 'dye-res', fromRes: prevSim, toRes: ctx.SIM_RES, simOnly: true, tier: tierR, abrupt: false });
    }
    return true;
  }

  // The shutter: `before` is what picToDom was a frame ago (in this frame's copy of the domain), `open` how long
  // the shutter stands open, in steps of that way (two under the default), `taps` how many exposures are taken,
  // and `exposed` the part of the way back to `before` the frame is exposed over: the step itself, or less (the
  // loop says it, fluid-shutter.js). A caller that names no `exposed` has it read from `open`.
  // `shutter` is the motion setting in frames, by which a fast frame's exposure gets its soft end (exposure.js,
  // softEndOf in fluid-display-exposure.js): a caller that names none gets the even step.
  function openShutter(args) {
    const { before = null, open = 0, taps = 0, exposed = 0, shutter = 0 } = args, { picToDom, kindNow, W, H, cx, cy, Rpx, chart } = frame;
    S.useFastShutter = !!flag('fluid.fastShutter');
    const kShutterTaps = knobNow('fluid.shutterTaps');
    S.rawTapCap = Number.isFinite(kShutterTaps) ? Math.max(0, Math.min(8, Math.round(kShutterTaps))) : 8;
    // (the most exposures: src/plan-fluid.js, `shutterTapCap`)
    S.tapCap = fluidPlan.shutterTapCap(ctx.dev, S);
    const shut = S.shut = !!(S.tapCap >= 2 && before && open > 0 && taps > 1 && picToDom
      && ((kindNow === 'E' && picToDom.Vi && (before.Vi || before.riemannView))
        || (kindNow === 'S' && before.view && picToDom.view)
        || (kindNow === 'H' && before.M && picToDom.M)));
    S.nTaps = shut ? Math.max(2, Math.min(S.tapCap, Math.round(taps))) : 0;
    const shutOpen = S.shutOpen = shut ? Math.min(3, open) : 0;
    // (whether a sphere's turn may add exposures: src/plan-fluid.js, `sphereTapsOn`; the turn is measured behind it)
    if (fluidPlan.sphereTapsOn(ctx.dev, S)) {
      S.travelPx = turnAngle(picToDom.view, before.view) * Rpx * shutOpen;
      if (before.zoomLogDelta) {
        S.travelPx += radialTravelPx(before.zoomLogDelta, isSphereDiscChart(chart) ? Rpx : Infinity, cx, cy, W, H, before.zoomOffsetX, before.zoomOffsetY) * shutOpen;
      }
      // (the exposures the turn adds: src/plan-fluid.js, `sphereTaps`)
      S.nTaps = fluidPlan.sphereTaps(ctx.dev, S);
    }
    frame.before = before; frame.shut = shut; frame.shutOpen = shutOpen;
    frame.useFastShutter = S.useFastShutter; frame.tapCap = S.tapCap; frame.nTaps = S.nTaps;
    frame.shutStep = shut ? (exposed > 0 ? Math.min(1, exposed) : shutterStepOf(shutOpen)) : 0;
    frame.shutFrames = shut && shutter > 0 ? shutter : 0;
    frame.stepBeforePx = lookBack();
    frame.turnVal = shut ? (shutTurn = (shutTurn + 1) % 64) : 0;
  }

  /** How far the picture went in the step before this one, CSS px: the soft end of a fast frame's exposure looks back along it. */
  function lookBack() {
    const { before, shut, cx, cy } = frame;
    // (the step of the frame drawn before: none after rest, which is a frame drawn sharp, or no frame for as long as
    //  the pane's own shutter takes for rest, chain-gl.js stepBefore)
    const drawnAt = nowMs();
    let px = drawnAt - ctx.stepNowAt <= 6.5 * 1000 / 60 ? ctx.stepNowPx : 0;
    // The soft end looks back along this step. A pinch reversal, pivot jump, or a
    // transition between zoom and pan cannot extend into the old path. A pivot that
    // two fingers carry along a little each frame can (exposure.js, zoomPivotHolds).
    // (And two fingers that only slide zoom a little too, in and out by turns, for the way between them trembles: a zoom counts where it makes a
    // quarter of the step. The plane's shutter and the hyperbolic one weigh the two steps themselves: trackPlaneTravel, previousFlowTravel)
    const stepZoom = shut ? before.zoomLogDelta || 0 : 0, zoomPx = stepZoom ? before.zoomPx ?? Infinity : 0;
    const weighed = frame.kindNow === 'H' || (frame.kindNow === 'E' && frame.euclidChartId === PLANE_ID);
    const turned = !weighed && stepZoom * ctx.stepZoomDelta <= 0 && Math.max(zoomPx, ctx.stepZoomPx) > 0.25 * (before?.wayPx || 0);
    // (past 16 times the place is told from the picture's middle)
    const { deep } = frame.G, stepPivotX = stepZoom ? (deep ? 0.5 * frame.W : cx) - (before.zoomOffsetX || 0) : 0;
    const stepPivotY = stepZoom ? (deep ? 0.5 * frame.H : cy) - (before.zoomOffsetY || 0) : 0;
    if ((stepZoom || ctx.stepZoomDelta)
        && (turned || (stepZoom && ctx.stepZoomDelta && !zoomPivotHolds(stepPivotX - ctx.stepZoomPivotX, stepPivotY - ctx.stepZoomPivotY, stepZoom)))) {
      px = 0;
    }
    ctx.stepZoomDelta = stepZoom;
    ctx.stepZoomPx = zoomPx;
    ctx.stepZoomPivotX = stepPivotX;
    ctx.stepZoomPivotY = stepPivotY;
    ctx.stepNowPx = 0;
    ctx.stepNowAt = drawnAt;
    return px;
  }

  function countFrame() {
    ctx.renderCount++;
    ctx.rendersSinceDomain++;
    if (frame.shut) ctx.shutCount++;
    ctx.lastShut = frame.shut ? { taps: frame.nTaps, open: frame.shutOpen } : null;
    ctx.prevTravelPx = ctx.lastFlowTaps && Number.isFinite(ctx.lastFlowTaps.tentTravel) ? ctx.lastFlowTaps.tentTravel : 0;
    ctx.lastFlowTaps = null;
    ctx.smear = 0;
  }

  /** The filter under the shutter, the bloom's levels, the cusps' cadence, and how small a moving picture may be drawn. */
  function chooseLevels(args) {
    const { devNow } = frame, { cuspGL } = ctx;
    // (the filter under the shutter: src/plan-fluid.js, `shutterFilter`, of the frame's view; two values)
    fluidPlan.shutterFilter(devNow, S, S);
    // (the heavy frames: src/plan-fluid.js, `bloomHeavy`, of the frame's view; two values. The cusps' count is read
    // at every call, as reading it does nothing)
    S.cuspGL = !!cuspGL; S.cuspCount = cuspGL ? cuspGL.count() : 0; S.lastCuspCadence = ctx.lastCuspCadence;
    fluidPlan.bloomHeavy(devNow, S, S);
    // (the bloom's levels, and why it keeps its light: src/plan-fluid.js, `bloomLevels`, of the frame's view)
    S.powerVrDR = POWERVR_D_RE.test(S.renderer || '');
    frame.shutFilter = S.shutFilter;
    frame.bloomLevels = args.overlay ? 0 : fluidPlan.bloomLevels(devNow, S);
    frame.cuspCadenceR = ctx.lastCuspCadence = ctx.readCuspCadence(args);
    // (the least size of a moving picture of the hyperbolic plane, and why: src/plan-fluid.js, `movingLeastNext`, a
    // rule with memory of the frame's view, whose answer the engine stores here; and the least under a long smear)
    S.leastShutScale = ctx.leastShutScale;
    fluidPlan.movingLeastNext(devNow, S, S);
    frame.leastShutScale = ctx.leastShutScale = S.leastShutScale; frame.farShutScale = S.farShutScale;
    ctx.curShutScale = frame.baseShutScale;
  }

  function drawTwoD(args) {
    drawn.fidelityPpt = drawn.fidelityCenterPpt = drawn.fidelityWorstPpt = 1.0;
    drawn.fidelityRegionPpt = null;
    drawn.uhpFold = null;
    drawn.fidelityChildActive = false; drawn.fidelityChildSpan = 0;
    drawn.bloomActive = false; drawn.bloomPassRef = null;
    drawn.shockActive = false; drawn.shockPassRef = null;
    drawn.shockPlan = null; drawn.shockVelFn = null; drawn.box = null;
    if (!args.paused && frame.kindNow === 'H' && ctx.hypZoomGL && ctx.devGl.isPhone && (ctx.hypZoomGL.madeWith > 768) !== (frame.chart === 'uhp')) {
      ctx.ensureHypZoomGL();
    }
    if (frame.kindNow === 'E') renderEuclideanBranch(ctx, frame, drawn);
    else try { renderHyperbolicBranch(ctx, frame, drawn); } finally { ctx.undress(); }
    const done = finishTwoDRender(ctx, frame, drawn);
    if (done) {
      ctx.lastFidelityMetrics.regionPpt = drawn.fidelityRegionPpt;
      if (drawn.uhpFold) ctx.lastFidelityMetrics.uhpFold = drawn.uhpFold;
    }
    return done;
  }

  /** Draw a frame. Gives whether it was drawn. */
  function render(args) {
    if (!ctx.ready || ctx.lost || !ctx.active || !ctx.currentDomain || !args) return false;
    // (a frame drawn again, after a resize or a context that came back, is drawn sharp: its shutter is not kept)
    ctx.lastRenderArgs = args.before ? { ...args, before: null, open: 0, taps: 0, exposed: 0, shutter: 0 } : args;
    if (!(args.W > 0) || !(args.H > 0)) return false;

    if (ctx.perfHooks) ctx.perfHooks.startSpan(ctx.spanRender);
    ctx.gpuMonitor.beginGpuFrameCounters();
    try {
      sizePicture(args);
      placePicture(args);
      readMotion(args);
      ctx.readUnseen(true);
      if (!fitGrids(args)) return false;
      if (frame.kindNow !== 'S') frame.lightDye = weighLight();
      openShutter(args);
      countFrame();
      chooseLevels(args);
      if (frame.kindNow !== 'H' || frame.G?.chartId !== UHP_ID) frame.foldDomain = -1;
      const done = frame.kindNow === 'S' ? renderSphericalBranch(ctx, frame) : drawTwoD(args);
      if (done && ctx.paper) ctx.layPaper();
      if (done && canvas.style.visibility) canvas.style.visibility = '';
      return done;
    } finally {
      ctx.gpuMonitor.snapshot(true);
      if (!args.seeding) ctx.updateGpuHot();
      if (ctx.perfHooks) ctx.perfHooks.endSpan(ctx.spanRender, ctx.finishFluidGl);
    }
  }

  /** The canvas has its size as the context is opened, before the card is given anything: that is a question to it, and the first picture stood for it behind the first draws of forty programs, 0.1 s on a phone at every visit. */
  function sizeAhead() { const args = ctx.pictureNow?.(); if (args) sizePicture(args); }

  Object.assign(ctx, { render, sizeAhead, fitAhead });
}
