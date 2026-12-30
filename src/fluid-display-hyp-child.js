// fluid-display-hyp-child.js — the fine window of the hyperbolic plane (fluid-hyp-zoom-gl.js) in a frame: where it should
// stand, whether the picture asks for one, and its step.

import { chartGeom, unproject as unprojectHyp, projectInto } from './chart.js';
import { isStripGeom } from './strip-chart.js';
import { goesByLine } from './radial-chart.js';
import { isBehind, ownScale, ringRepeat, windowRound } from './fluid-ring-round.js';
import { goesRound } from './fluid-hyp-zoom-sync.js';
import { flag } from './flags.js';
import { mul as hypMul, rot as hypRot, ty as hypTy, inv as hypInv } from './hyp.js';
import { CHILD_PPT_THRESHOLD } from './fluid-quality.js';
import { computeHypChildPlan, discDetailRadius, halfPlaneOf, reachInWindow, winResAtOne, WIN_PX } from './fluid-child-plan.js';
import { WIN_BAND, WIN_DISC, freshWindow } from './fluid-hyp-window.js';
import { computeViewportPptGrid, windowGain } from './fluid-ppt.js';
import * as plan from './plan-fluid-render.js';
import { hypZoomDyeRes } from './plan-fluid-parts.js';
import { stepChildLifecycle, applyChildStep, gridOfWhole } from './fluid-display-child.js';
import { UHP_ID, BAND_ID } from './chart-ids.js';

// (what the levers read, filled before each call)
const uhpCentreS = { zoom: 1, vBot: 0, vTop: 0 };
const uhpProbesS = { zoom: 1 };
const hypChildEnterPptS = { chart: 'disc', args: null, cuspCount: 0, zoom: 1, wallCountH: 0, DYE_RES: 0, tierR: 0 };
const hypChildEnterPptOut = { fineDesk: false, centerDetail: false, isUhpH: false, highCuspTabletUhp: false, enterPptH: 0, stayPptH: 0 };
const hypChildEnterS = {
  hypWasActive: false, shut: false, activePlayOrPaintH: false, zoom: 1, highCuspTabletUhp: false, CHILD_PPT_THRESHOLD,
  isUhpH: false, enterPptH: 0, stayPptH: 0, lowTierH: false, hypFlagOn: false, parentGridH: null, winGain: 1,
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

/** The two halves of the window's sides, where it has two (null: a square of the disc), no longer in the disc than the reach that it is given. */
const halvesOf = ({ winMode, winHalf, wantHalfR }, reach) => ((winMode || WIN_DISC) === WIN_DISC && winHalf && reach < wantHalfR
  ? [Math.min(winHalf[0], reach), Math.min(winHalf[1], reach)] : winHalf || null);

const gains = [{ of: '', times: 1 }, { of: '', times: 1 }];
/**
 * How many times as fine the window's ink would be as the piece's under it at the worst of this view (windowGain), with the texels that it has at rest, a tablet's more than in motion. Asked again where the zoom has gone a 24th of an octave
 * or the chart an eighth of the pane, and not as a hand drags the plane under it (`M`), so that a window neither comes nor goes by that. Past 16 times the piece's texels are many px each.
 * The geodesic strip's window lies on the band, and what one over all that the pane shows is worth is told in that picture: straight off the line a texel of the one is as much taller on the strip as a texel of the other.
 * One over a round of the picture (`once`) is asked on the strip itself, and may not be the coarser in the mean either (placeWindow, which has the answer for it: `gain`).
 */
function gainOf(ctx, frame, M, hypPlan, reach, wantRes, isUhp) {
  const { W, H, chart, uhpAngle, zoom, G, wholeDpr } = frame, { currentDomain: domain, dyeOnly } = ctx, dyeRes = ctx.DYE_RES / ctx.inkPart, gain = gains[hypPlan.once ? 1 : 0];
  if (G.deep || !domain) return Infinity;
  const of = [domain.key, chart, W, H, wholeDpr, Math.round(24 * Math.log2(zoom)), Math.round((8 * G.cx) / W), Math.round((8 * G.cy) / H), dyeRes, G.ra, !!dyeOnly].join();
  if (of === gain.of) return gain.times;
  const base = ctx.hypWindowSizes(), mode = hypPlan.winMode || WIN_DISC, even = mode === WIN_BAND, highWall = domain.walls?.length >= 12, halves = halvesOf(hypPlan, reach);
  const texels = hypZoomDyeRes(ctx.devGl, { ...base, atRest: true, maxDyeRes: 0, highWall, isUhp, dyeOnly, zoom, wantRes, even }), on = isStripGeom(G) && !hypPlan.once ? chartGeom('band', W, H) : G;
  const win = freshWindow(mode, halves || [reach, reach], !!halves, texels, highWall && !even ? texels : 4096);
  gain.of = of;
  return (gain.times = windowGain(domain, on.chart, { W, H, zoom: on.zoom, uhpAngle, G: on, M, dpr: wholeDpr, dyeRes, maxFoldSteps: ctx.MAX_FOLD_STEPS },
    { mode, invC: hypPlan.Cinv, center: hypPlan.winCenter || [0, 0], feather: hypPlan.feather || 0.085, round: hypPlan.round, ...win }, hypPlan.once));
}

/** So many pictures after a slider's last new piece the repeats of the strip are one another's likeness again, but for what a glance does not see. And so many times as fine as the piece's own ink a window over all of the pane is to be for a slider to have it: a little more than one opens at (1.05), for f× in a pane of 1376 by 760 has 1.04 to 1.06 by where a hand has left it. */
const ALIKE = 240, LEAVES = 1.1;
/**
 * Where the window is to lie (fluid-child-plan.js); `standing`: where it lies now (winInfo), or null. ctx.isPulled: a slider has the strip's over all of the pane, or has left it so.
 *
 * On the geodesic strip that is over one round of the picture where the ink is the finer for it than without: than in the window over what the pane shows, where that would stand (it has as many texels, on more), or else than the piece's own. An iPad's
 * window has 768 texels a side, and the piece's own ink there 1,024: over a round of ff it was as fine as that in the middle and 1.4 times as coarse out in the funnels, where none had stood. Elsewhere it is over what the pane shows, as it was before Tue 29 Dec 2026.
 *
 * And while a slider pulls the Length (isBehind), and for four seconds after, it is over what the pane shows where the pull begins on a tube that has such a window worth opening, as a long ff or f∗ has. The ink of all the pane stands still so, and the new is laid
 * where the shape has it by now. Read by its round, each repeat but the middle one leaps with every new piece, by as many times the pull as it stands repeats away; and let go, each has ink of its own at first.
 *
 * Where it is not worth opening (a short tube; f× and 22f in a smaller window of the browser; a pane that shows too much of the line for it) the window stays over the round of the piece, and the repeats leap, as they did when it was the piece's own ink that they
 * showed. Under a wide one there each of them but the middle one had its balls side by side, one for every new piece, and the picture was a fifth less sharp, for the pull and four seconds more.
 */
function placeWindow(ctx, frame, M, standing) {
  const { W, H, chart, uhpAngle, zoom, G, wholeDpr } = frame, ask = { W, H, uhpAngle, zoom, G, lies: standing ? standing.mode : null }, over = computeHypChildPlan(chart, { ...ask, round: windowRound(ctx.currentDomain, M, G), own: ownScale(ctx.currentDomain, G) });
  if (!isStripGeom(G)) { ctx.isPulled = ctx.wasBehind = false; return over; }
  const wide = computeHypChildPlan(chart, ask), isWide = wide.visible !== false, worth = (plan) => gainOf(ctx, frame, M, plan, plan.wantHalfR, winResAtOne(G, W, H, plan.wantHalfR, wholeDpr, plan.round), false);
  const behind = isBehind(ctx.currentDomain, G), begins = behind && !ctx.wasBehind, isApart = !!standing && !goesRound(standing);
  ctx.wasBehind = behind;
  ctx.isPulled = isWide && (ctx.isPulled ? behind || (isApart && ctx.rendersSinceDomain < ALIKE) : begins && worth(wide) > (isApart ? 1 : LEAVES));
  if (ctx.isPulled) return wide;
  if (over.once) over.gain = Math.max(worth(over), isWide ? worth(wide) : 0);
  return over;
}

// Whether the picture asks for the window, or keeps the one it has (hypChildEnterOut), by the plan's thresholds for this
// chart, device and surface (hypChildEnterPptOut). Gives the window's reach, the plan's or less where detail needs less.
function askHypWindow(ctx, frame, M, hypPlan, parentGridH, lowTierH, hypWasActive, hypFlagOn) {
  const { W, H, chart, zoom, G, wholeDpr, tierR, shut } = frame;
  let { wantHalfR } = hypPlan;
  const { currentDomain } = ctx, DYE_RES = ctx.DYE_RES / ctx.inkPart;
  // (the thresholds' lever is asked after the two counts that stood between its two runs: what it moved past them
  //  does nothing but compute)
  const cuspCount = ctx.cuspGL ? ctx.cuspGL.count() : 0;
  const wallCountH = currentDomain && Array.isArray(currentDomain.walls) ? currentDomain.walls.length : 0;
  const sPpt = hypChildEnterPptS;
  sPpt.chart = chart; sPpt.args = frame.args; sPpt.cuspCount = cuspCount; sPpt.zoom = zoom; sPpt.wallCountH = wallCountH; sPpt.DYE_RES = DYE_RES; sPpt.tierR = tierR;
  const { isUhpH, highCuspTabletUhp, enterPptH, stayPptH, centerDetail, fineDesk } = plan.hypChildEnterPpt(frame.devNow, sPpt, hypChildEnterPptOut);
  if (centerDetail) wantHalfR = Math.min(wantHalfR, discDetailRadius(G, wholeDpr, 1280));
  // At modest zoom on a dense screen the 1536² dye window can spend
  // more than a pixel per sample (narrow jets), or more than the page calls
  // sharp, in a chart that shows its middle large. Leave the compressed rim
  // to the parent. Keep the existing opening threshold and ordinary
  // deep-zoom framing.
  if (fineDesk && zoom < 1.6) {
    // Match the 1.45–1.60 changeover in hypZoomDyeRes without a jump.
    const reach = Math.min(wantHalfR, discDetailRadius(G, wholeDpr, 1536 * (ctx.jetRadius > 0 ? 1 : WIN_PX * zoom)));
    wantHalfR = reach + (wantHalfR - reach) * Math.max(0, (zoom - 1.45) / 0.15);
  }
  const sWant = hypChildEnterS;
  sWant.hypWasActive = hypWasActive; sWant.shut = shut; sWant.activePlayOrPaintH = !!(frame.playing || frame.painting); sWant.zoom = zoom; sWant.highCuspTabletUhp = highCuspTabletUhp;
  sWant.isUhpH = isUhpH; sWant.enterPptH = enterPptH; sWant.stayPptH = stayPptH; sWant.lowTierH = lowTierH; sWant.hypFlagOn = hypFlagOn; sWant.parentGridH = gridOfWhole(ctx, parentGridH);
  sWant.winGain = hypFlagOn && !lowTierH ? hypPlan.gain ?? gainOf(ctx, frame, M, hypPlan, wantHalfR, winResAtOne(G, W, H, wantHalfR, wholeDpr, hypPlan.round), isUhpH) : 1;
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
  const standing = hypWasActive ? existingHypZoom.winInfo?.() ?? null : null;
  let hypPlan = placeWindow(ctx, frame, M, standing);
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
  // (three inks in slots, ∗238c: a triangle of three walls, whose own ink is fine enough)
  const hypFlagOn = !!flag('fluid.hypZoom') && currentDomain?.colorSym?.mode !== 1;
  const wantHalfR = askHypWindow(ctx, frame, M, hypPlan, parentGridH, lowTierH, hypWasActive, hypFlagOn);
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
    // (the window as the picture asks for it, for the view it keeps and for its step alike)
    const want = {
      M, C: hypPlan.C, Cinv: hypPlan.Cinv, wantHalfR, zoom: isFade ? 1.0 : zoom,
      enterPpt: syncEnterPptH, exitPpt: syncExitPptH, isUhp: hypChildEnterPptOut.isUhpH, isBand: G.chartId === BAND_ID, aside: hypPlan.aside ?? hypPlan.C[8] > 1,
      winMode,
      winCenter: hypPlan.winCenter || null,
      winHalf: halvesOf(hypPlan, wantHalfR),
      feather: hypPlan.feather || 0.085,
      unitPx: projectInto(G, [hypPlan.C[2], hypPlan.C[5], hypPlan.C[8]], middle)[2],
      wantRes: winResAtOne(G, W, H, wantHalfR, frame.wholeDpr, hypPlan.round),
      perm: frame.picToDom?.colorPerm || null,
      round: hypPlan.round || 0, repeat: ringRepeat(currentDomain, G), keepsInk: goesByLine(G),
    };
    const parentPpt = isFade ? 0 : gridOfWhole(ctx, parentGridH).worstPpt;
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
