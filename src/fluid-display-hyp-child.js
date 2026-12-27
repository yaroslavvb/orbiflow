// fluid-display-hyp-child.js — the fine window of the hyperbolic plane (fluid-hyp-zoom-gl.js) in a frame: where it should
// stand, whether the picture asks for one, and its step.

import { unproject as unprojectHyp, projectInto } from './chart.js';
import { flag } from './flags.js';
import { mul as hypMul, rot as hypRot, ty as hypTy, inv as hypInv } from './hyp.js';
import { CHILD_PPT_THRESHOLD } from './fluid-quality.js';
import { computeHypChildPlan, discDetailRadius, halfPlaneOf, reachInWindow, winResAtOne, WIN_PX } from './fluid-child-plan.js';
import { WIN_DISC } from './fluid-hyp-window.js';
import { computeViewportPptGrid } from './fluid-ppt.js';
import * as plan from './plan-fluid-render.js';
import { stepChildLifecycle, applyChildStep } from './fluid-display-child.js';
import { UHP_ID, BAND_ID } from './chart-ids.js';

// (what the levers read, filled before each call)
const uhpCentreS = { zoom: 1, vBot: 0, vTop: 0 };
const uhpProbesS = { zoom: 1 };
const hypChildEnterPptS = { chart: 'disc', args: null, cuspCount: 0, zoom: 1, wallCountH: 0, DYE_RES: 0, tierR: 0 };
const hypChildEnterPptOut = { fineDesk: false, centerDetail: false, isUhpH: false, highCuspTabletUhp: false, enterPptH: 0, stayPptH: 0 };
const hypChildEnterS = {
  hypWasActive: false, shut: false, activePlayOrPaintH: false, zoom: 1, highCuspTabletUhp: false, CHILD_PPT_THRESHOLD,
  isUhpH: false, enterPptH: 0, stayPptH: 0, lowTierH: false, hypFlagOn: false, parentGridH: null,
};
const hypChildEnterOut = { syncEnterPptH: 0, syncExitPptH: 0, wantHypEnter: false, wantHypStay: false };

// (the places of the half-plane's picture that its window is measured by, written again at each frame)
const uhpProbes = Array.from({ length: 11 }, () => [0, 0]);
const setProbe = (i, x, y) => { uhpProbes[i][0] = x; uhpProbes[i][1] = y; };

// The half-plane's window: about the upper part of the picture, and as far as the probes across it.
function placeUhpWindow(ctx, frame) {
  const { W, H, zoom } = frame, G = halfPlaneOf(frame.G, W, H);
  const vBot = Math.max(0.04, (G.y0 - H) / Math.max(10, G.S));
  const vTop = Math.max(vBot + 0.25, (G.y0 - 4) / Math.max(10, G.S));
  const tallOrSquare = H >= 0.9 * W;
  const tallPhone = !!(ctx.dev.isPhone && H >= 1.35 * W);
  const sCentre = uhpCentreS;
  sCentre.zoom = zoom; sCentre.vBot = vBot; sCentre.vTop = vTop;
  const baseVCenter = plan.uhpCentre(ctx.dev, sCentre);
  // On tall portrait phones (`412x915`, `443x771`), focus the child window on the upper ~70%
  // where the parent grid stretches (`ppt > 1`), snapping `curHalfR` cleanly to 0.50 while
  // keeping 1:1 / landscape UHP framing (`0.78 * vTop`, `0.76 * H`) unchanged.
  const vCenter = tallOrSquare ? Math.max(baseVCenter, (tallPhone ? 0.75 : 0.78) * vTop) : baseVCenter;
  const C = hypMul(hypRot(-G.uhpAngle), hypTy(Math.log(vCenter)));
  const Cinv = hypInv(C);
  uhpProbesS.zoom = zoom;
  const extraMid = plan.uhpProbes(ctx.dev, uhpProbesS);
  const xLeft = Math.min(8, 0.02 * W);
  const xRight = Math.max(W - 8, 0.98 * W);
  setProbe(0, 0.5 * W, 4);
  setProbe(1, xLeft, 4);
  setProbe(2, xRight, 4);
  setProbe(3, xLeft, 0.35 * H);
  setProbe(4, xRight, 0.35 * H);
  let probeCount = 5;
  if (tallOrSquare) {
    const botY = (tallPhone ? 0.70 : 0.76) * H;
    setProbe(5, xLeft, 0.55 * H);
    setProbe(6, xRight, 0.55 * H);
    setProbe(7, xLeft, botY);
    setProbe(8, 0.5 * W, botY);
    setProbe(9, xRight, botY);
    probeCount = 10;
  } else if (extraMid) {
    setProbe(5, xLeft, 0.50 * H);
    setProbe(6, xRight, 0.50 * H);
    probeCount = 7;
  }
  setProbe(probeCount, 0.5 * W, Math.min(H - 6, G.y0 - 6));
  probeCount++;
  const minVPtRatio = tallOrSquare ? 0.16 : 0.25;
  let maxCoord = 0.22;
  for (let i = 0; i < probeCount; i++) {
    const px = uhpProbes[i][0];
    const py = uhpProbes[i][1];
    const unp = unprojectHyp(G, px, py);
    if (!unp) continue;
    const vPt = (G.y0 - py) / Math.max(10, G.S);
    if (vPt < minVPtRatio * vCenter) continue;
    const m = reachInWindow(Cinv, unp.p);
    if (m > maxCoord) maxCoord = m;
  }
  const wantHalfR = Math.max(0.015, Math.min(0.92, maxCoord * (tallOrSquare ? 1.12 : 1.08)));
  return { C, Cinv, wantHalfR, vCenter };
}

// Whether the picture asks for the window, or keeps the one it has (hypChildEnterOut), by the plan's thresholds for this
// chart, device and surface (hypChildEnterPptOut). Gives the window's reach, `wantHalfR` or less where detail needs less.
function askHypWindow(ctx, frame, wantHalfR, parentGridH, lowTierH, hypWasActive, hypFlagOn) {
  const { chart, zoom, G, curDpr, tierR, shut } = frame;
  const { currentDomain, DYE_RES } = ctx;
  // (the thresholds' lever is asked after the two counts that stood between its two runs: what it moved past them
  //  does nothing but compute)
  const cuspCount = ctx.cuspGL ? ctx.cuspGL.count() : 0;
  const wallCountH = currentDomain && Array.isArray(currentDomain.walls) ? currentDomain.walls.length : 0;
  const sPpt = hypChildEnterPptS;
  sPpt.chart = chart; sPpt.args = frame.args; sPpt.cuspCount = cuspCount; sPpt.zoom = zoom; sPpt.wallCountH = wallCountH; sPpt.DYE_RES = DYE_RES; sPpt.tierR = tierR;
  const { isUhpH, highCuspTabletUhp, enterPptH, stayPptH, centerDetail, fineDesk } = plan.hypChildEnterPpt(frame.devNow, sPpt, hypChildEnterPptOut);
  if (centerDetail) wantHalfR = Math.min(wantHalfR, discDetailRadius(G, curDpr, 1280));
  // At modest zoom on a dense screen the 1536² dye window can spend
  // more than a pixel per sample (narrow jets), or more than the page calls
  // sharp, in a chart that shows its middle large. Leave the compressed rim
  // to the parent. Keep the existing opening threshold and ordinary
  // deep-zoom framing.
  if (fineDesk && zoom < 1.6) {
    // Match the 1.45–1.60 changeover in hypZoomDyeRes without a jump.
    const reach = Math.min(wantHalfR, discDetailRadius(G, curDpr, 1536 * (ctx.jetRadius > 0 ? 1 : WIN_PX * zoom)));
    wantHalfR = reach + (wantHalfR - reach) * Math.max(0, (zoom - 1.45) / 0.15);
  }
  const sWant = hypChildEnterS;
  sWant.hypWasActive = hypWasActive; sWant.shut = shut; sWant.activePlayOrPaintH = !!(frame.playing || frame.painting); sWant.zoom = zoom; sWant.highCuspTabletUhp = highCuspTabletUhp;
  sWant.isUhpH = isUhpH; sWant.enterPptH = enterPptH; sWant.stayPptH = stayPptH; sWant.lowTierH = lowTierH; sWant.hypFlagOn = hypFlagOn; sWant.parentGridH = parentGridH;
  plan.hypChildEnter(ctx.dev, sWant, hypChildEnterOut);
  return wantHalfR;
}

const hypSyncOut = { hypPlan: null, parentGridH: null, hypChildOn: false };
const middle = [0, 0, 0];

/** The fine window's step in this frame. Gives where it was to stand, how fine the parent's ink is, and whether it is shown. */
export function syncHyperbolicChild(ctx, frame, M, lowTierH) {
  const { W, H, chart, uhpAngle, zoom, G, curDpr, tierR, zooming, shut } = frame;
  const { currentDomain, activeMovingTouch, DYE_RES, simTime } = ctx;

  const activePlayOrPaintH = !!(frame.playing || frame.painting);
  const existingHypZoom = ctx.hypZoomGL;
  const hypWasActive = !!(existingHypZoom && existingHypZoom.isActive());
  let hypPlan = computeHypChildPlan(chart, { W, H, uhpAngle, zoom, G, lies: hypWasActive ? existingHypZoom.winInfo?.().mode : null });
  if (G.chartId === UHP_ID && !hypPlan.fullViewport) hypPlan = placeUhpWindow(ctx, frame);
  const parentGridH = computeViewportPptGrid(currentDomain, chart, {
    W,
    H,
    zoom,
    uhpAngle,
    G,
    dpr: curDpr,
    dyeRes: DYE_RES,
    M,
    maxFoldSteps: ctx.MAX_FOLD_STEPS,
  });
  const hypFlagOn = !!flag('fluid.hypZoom') && !(currentDomain && currentDomain.colorSym);
  const wantHalfR = askHypWindow(ctx, frame, hypPlan.wantHalfR, parentGridH, lowTierH, hypWasActive, hypFlagOn);
  const { syncEnterPptH, syncExitPptH, wantHypEnter, wantHypStay } = hypChildEnterOut;
  // Zoom alone can request refinement even when the whole disc is
  // outside the viewport. Let any previous texture fade in its own frame.
  const visible = hypPlan.visible !== false;
  let hypChildOn = false;
  const hStep = stepChildLifecycle(
    ctx, frame, 'lastViewH', existingHypZoom, ctx.ensureHypZoomGL,
    visible && (wantHypEnter || (hypFlagOn && !lowTierH && hypWasActive && wantHypStay)), hypFlagOn,
    lowTierH, tierR, activePlayOrPaintH, shut, zooming, activeMovingTouch || !!frame.movingTouch, visible,
  );
  if (hStep === 'deferred') {
    const hzgCur = ctx.hypZoomGL;
    hypChildOn = !!(hzgCur && hzgCur.isActive());
  } else if (hStep) {
    const isFade = hStep === 'fade', winMode = hypPlan.winMode || WIN_DISC;
    const planWinHalf = winMode === WIN_DISC && hypPlan.winHalf && wantHalfR < hypPlan.wantHalfR
      ? [Math.min(hypPlan.winHalf[0], wantHalfR), Math.min(hypPlan.winHalf[1], wantHalfR)]
      : hypPlan.winHalf || null;
    // (the window as the picture asks for it, for the view it keeps and for its step alike)
    const want = {
      M, C: hypPlan.C, Cinv: hypPlan.Cinv, wantHalfR, zoom: isFade ? 1.0 : zoom,
      enterPpt: syncEnterPptH, exitPpt: syncExitPptH, isUhp: hypChildEnterPptOut.isUhpH, isBand: G.chartId === BAND_ID, aside: hypPlan.aside ?? hypPlan.C[8] > 1,
      winMode,
      winCenter: hypPlan.winCenter || null,
      winHalf: planWinHalf,
      feather: hypPlan.feather || 0.085,
      unitPx: projectInto(G, [hypPlan.C[2], hypPlan.C[5], hypPlan.C[8]], middle)[2],
      wantRes: winResAtOne(G, W, H, wantHalfR, curDpr),
    };
    const parentPpt = isFade ? 0 : parentGridH.worstPpt;
    hypChildOn = applyChildStep(
      ctx, 'lastViewH', existingHypZoom, hStep, currentDomain,
      { ...want, parentPhysPpt: parentPpt },
      { ...want, parentPpt, parentVelTex: ctx.carrier(), parentDyeTex: ctx.dyeFbo.read, parentDyeRes: DYE_RES, simTime, dt: ctx.lastStepDt, ...(isFade ? null : { dyeOnly: ctx.dyeOnly }) },
    );
  }

  hypSyncOut.hypPlan = hypPlan;
  hypSyncOut.parentGridH = parentGridH;
  hypSyncOut.hypChildOn = hypChildOn;
  return hypSyncOut;
}
