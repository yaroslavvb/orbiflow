// fluid-display-hyp-child.js — the fine window of the hyperbolic plane (fluid-hyp-zoom-gl.js) in a frame: where it should
// stand, whether the picture asks for one, and its step.

import { unproject as unprojectHyp, BAND_ID } from './chart.js';
import { flag } from './flags.js';
import { mul as hypMul, rot as hypRot, ty as hypTy, inv as hypInv, toDisc as hypToDisc } from './hyp.js';
import { CHILD_PPT_THRESHOLD, computeHypChildPlan, computeViewportPptGrid, discDetailRadius } from './fluid-quality.js';
import { apply3 } from './gl-math.js';
import * as plan from './plan-fluid-render.js';
import { stepChildLifecycle, applyChildStep } from './fluid-display-child.js';

const uhpProbesBase = [
  [0, 0], [0, 0], [0, 0], [0, 0],
  [0, 0], [0, 0], [0, 0], [0, 0],
  [0, 0], [0, 0], [0, 0],
];
const hypSyncScratch = { hypPlan: null, parentGridH: null, hypChildOn: false };

// (what the hyperbolic fine window's levers read, filled before each call)
const uhpCentreS = { zoom: 1, vBot: 0, vTop: 0 };
const uhpProbesS = { zoom: 1 };
const hypChildEnterPptS = { chart: 'disc', args: null, cuspCount: 0, zoom: 1, wallCountH: 0, DYE_RES: 0, tierR: 0 };
const hypChildEnterPptOut = { centerDetail: false, isUhpH: false, highCuspTabletUhp: false, enterPptH: 0, stayPptH: 0 };
const hypChildEnterS = {
  hypWasActive: false, shut: false, activePlayOrPaintH: false, zoom: 1, highCuspTabletUhp: false, CHILD_PPT_THRESHOLD,
  isUhpH: false, enterPptH: 0, stayPptH: 0, lowTierH: false, hypFlagOn: false, parentGridH: null,
};
const hypChildEnterOut = { syncEnterPptH: 0, syncExitPptH: 0, wantHypEnter: false, wantHypStay: false };
export function syncHyperbolicChild(ctx, frame, M, lowTierH) {
  const { W, H, chart, uhpAngle, zoom, G, curDpr, tierR, zooming, shut } = frame;
  const currentDomain = ctx.currentDomain;
  const activeMovingTouch = ctx.activeMovingTouch;
  const DYE_RES = ctx.DYE_RES;
  const simTime = ctx.simTime;

  const activePlayOrPaintH = !!(frame.playing || frame.painting);
  let hypPlan = computeHypChildPlan(chart, { W, H, uhpAngle, zoom, G });
  if (G.chartId === 1 && !hypPlan.fullViewport) {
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
    uhpProbesBase[0][0] = 0.5 * W; uhpProbesBase[0][1] = 4;
    uhpProbesBase[1][0] = xLeft;   uhpProbesBase[1][1] = 4;
    uhpProbesBase[2][0] = xRight;  uhpProbesBase[2][1] = 4;
    uhpProbesBase[3][0] = xLeft;   uhpProbesBase[3][1] = 0.35 * H;
    uhpProbesBase[4][0] = xRight;  uhpProbesBase[4][1] = 0.35 * H;
    let probeCount = 5;
    if (tallOrSquare) {
      const botY = (tallPhone ? 0.70 : 0.76) * H;
      uhpProbesBase[5][0] = xLeft;   uhpProbesBase[5][1] = 0.55 * H;
      uhpProbesBase[6][0] = xRight;  uhpProbesBase[6][1] = 0.55 * H;
      uhpProbesBase[7][0] = xLeft;   uhpProbesBase[7][1] = botY;
      uhpProbesBase[8][0] = 0.5 * W; uhpProbesBase[8][1] = botY;
      uhpProbesBase[9][0] = xRight;  uhpProbesBase[9][1] = botY;
      probeCount = 10;
    } else if (extraMid) {
      uhpProbesBase[5][0] = xLeft;  uhpProbesBase[5][1] = 0.50 * H;
      uhpProbesBase[6][0] = xRight; uhpProbesBase[6][1] = 0.50 * H;
      probeCount = 7;
    }
    uhpProbesBase[probeCount][0] = 0.5 * W;
    uhpProbesBase[probeCount][1] = Math.min(H - 6, G.y0 - 6);
    probeCount++;
    const minVPtRatio = tallOrSquare ? 0.16 : 0.25;
    let maxCoord = 0.22;
    for (let i = 0; i < probeCount; i++) {
      const px = uhpProbesBase[i][0];
      const py = uhpProbesBase[i][1];
      const unp = unprojectHyp(G, px, py);
      if (!unp) continue;
      const vPt = (G.y0 - py) / Math.max(10, G.S);
      if (vPt < minVPtRatio * vCenter) continue;
      const qL = apply3(Cinv, unp.p);
      qL[2] = Math.hypot(1, qL[0], qL[1]);
      const zL = hypToDisc(qL);
      const m = Math.max(Math.abs(zL[0]), Math.abs(zL[1]));
      if (m > maxCoord) maxCoord = m;
    }
    const wantHalfR = Math.max(0.015, Math.min(0.92, maxCoord * (tallOrSquare ? 1.12 : 1.08)));
    hypPlan = { C, Cinv, wantHalfR, vCenter };
  }
  let wantHalfR = hypPlan.wantHalfR;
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
  const parentPhysPptH = parentGridH.worstPpt;
  const hypFlagOn = !!flag('fluid.hypZoom') && !(currentDomain && currentDomain.colorSym);
  const existingHypZoom = ctx.hypZoomGL;
  const hypWasActive = !!(existingHypZoom && existingHypZoom.isActive());
  // (the thresholds' lever is asked after the two counts that stood between its two runs: what it moved past them
  //  does nothing but compute)
  const cuspCount = ctx.cuspGL ? ctx.cuspGL.count() : 0;
  const wallCountH = currentDomain && Array.isArray(currentDomain.walls) ? currentDomain.walls.length : 0;
  const sPpt = hypChildEnterPptS;
  sPpt.chart = chart; sPpt.args = frame.args; sPpt.cuspCount = cuspCount; sPpt.zoom = zoom; sPpt.wallCountH = wallCountH; sPpt.DYE_RES = DYE_RES; sPpt.tierR = tierR;
  const { isUhpH, highCuspTabletUhp, enterPptH, stayPptH, centerDetail } = plan.hypChildEnterPpt(frame.devNow, sPpt, hypChildEnterPptOut);
  if (centerDetail) wantHalfR = Math.min(wantHalfR, discDetailRadius(G, curDpr, 1280));
  // At modest zoom on a dense screen the 1536² dye window can spend
  // more than a pixel per sample. Leave the compressed rim to the parent.
  // Keep the existing opening threshold and ordinary deep-zoom framing.
  const fineJets = ctx.jetRadius > 0 && chart === 'disc' && tierR === 0 && !frame.args?.dyeOnly;
  if (fineJets && zoom < 1.6) {
    // Match the 1.45–1.60 changeover in hypZoomDyeRes without a jump.
    const reach = Math.min(wantHalfR, discDetailRadius(G, curDpr, 1536));
    wantHalfR = reach + (wantHalfR - reach) * Math.max(0, (zoom - 1.45) / 0.15);
  }
  const sWant = hypChildEnterS;
  sWant.hypWasActive = hypWasActive; sWant.shut = shut; sWant.activePlayOrPaintH = activePlayOrPaintH; sWant.zoom = zoom; sWant.highCuspTabletUhp = highCuspTabletUhp;
  sWant.isUhpH = isUhpH; sWant.enterPptH = enterPptH; sWant.stayPptH = stayPptH; sWant.lowTierH = lowTierH; sWant.hypFlagOn = hypFlagOn; sWant.parentGridH = parentGridH;
  // Retain a window opened by zoom until the parent can take over.
  // Opening one from rest here is costly on a fast wheel pan.
  if (fineJets && hypWasActive) sWant.stayPptH = Math.min(stayPptH, 1.35);
  const { syncEnterPptH, syncExitPptH, wantHypEnter, wantHypStay } = plan.hypChildEnter(ctx.dev, sWant, hypChildEnterOut);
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
    const isFade = hStep === 'fade';
    const zH = isFade ? 1.0 : zoom, pPptH = isFade ? 0 : parentPhysPptH;
    const planWinHalf = hypPlan.winMode === 0 && hypPlan.winHalf && wantHalfR < hypPlan.wantHalfR
      ? [Math.min(hypPlan.winHalf[0], wantHalfR), Math.min(hypPlan.winHalf[1], wantHalfR)]
      : hypPlan.winHalf || null;
    const winOpts = {
      winMode: hypPlan.winMode || 0,
      winCenter: hypPlan.winCenter || null,
      winHalf: planWinHalf,
      feather: hypPlan.feather || 0.085,
    };
    hypChildOn = applyChildStep(
      ctx, 'lastViewH', existingHypZoom, hStep, currentDomain,
      { M, C: hypPlan.C, Cinv: hypPlan.Cinv, wantHalfR, zoom: zH, parentPhysPpt: pPptH, enterPpt: syncEnterPptH, exitPpt: syncExitPptH, isUhp: isUhpH, isBand: G.chartId === BAND_ID, ...winOpts },
      { M, C: hypPlan.C, Cinv: hypPlan.Cinv, wantHalfR, zoom: zH, parentPpt: pPptH, enterPpt: syncEnterPptH, exitPpt: syncExitPptH, isUhp: isUhpH, isBand: G.chartId === BAND_ID, ...winOpts, parentVelTex: ctx.velFbo.read, parentDyeTex: ctx.dyeFbo.read, parentDyeRes: DYE_RES, simTime, dt: ctx.lastStepDt, ...(isFade ? null : { dyeOnly: ctx.dyeOnly }) },
      shut, activePlayOrPaintH, activeMovingTouch,
    );
  }

  hypSyncScratch.hypPlan = hypPlan;
  hypSyncScratch.parentGridH = parentGridH;
  hypSyncScratch.hypChildOn = hypChildOn;
  return hypSyncScratch;
}
