// fluid-display-hyp-child.js — the fine window of the hyperbolic plane (fluid-hyp-zoom-gl.js) in a frame: where it should
// stand, whether the picture asks for one, and its step.

import { chartGeom, unproject as unprojectHyp, projectInto, scaleMax } from './chart.js';
import { isStripGeom } from './strip-chart.js';
import { goesByLine } from './radial-chart.js';
import { ownScale, windowRound } from './fluid-ring-round.js';
import { flag } from './flags.js';
import { mul as hypMul, rot as hypRot, ty as hypTy, inv as hypInv, apply as hypApply, toDisc as hypToDisc } from './hyp.js';
import { CHILD_PPT_THRESHOLD } from './fluid-quality.js';
import { computeHypChildPlan, discDetailRadius, halfPlaneOf, HYP_WIN_OPAQUE, reachInWindow, visibleDisc, winResAtOne, WIN_PX } from './fluid-child-plan.js';
import { WIN_BAND, WIN_DISC, freshWindow } from './fluid-hyp-window.js';
import { computeViewportPptGrid, pieceInkAt, windowGain } from './fluid-ppt.js';
import { sideOfView } from './fluid-zoom-core.js';
import * as plan from './plan-fluid-render.js';
import { isMostInk } from './plan-surface.js';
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
  return { C, Cinv, wantHalfR, vCenter, leaves: true };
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

/**
 * Over the picture that a closed figure wears the window lies over all that is read of it, so far across and up from its middle, with the part of it that is whole: the Pattern's fades at the sides of the pane, where a picture that has its disc aside
 * (coat-place.js) has as much to show as in its middle. As far as a window may go: beyond that it has not all (askHypWindow).
 * And there is ROOM between what is read and its side once it is to stand: what flows in over that is the piece's own ink, and stays as coarse as it was. The next copies of the nozzles lie in it. (On f× half a period more to every side: with a third of that one of its
 * bands was sharp to a line across it, and soft from there on)
 */
const FARTHEST = 0.92, ROOM = 0.19;
function holdAll(plan, within, room = 0) {
  if ((plan.winMode || WIN_DISC) !== WIN_DISC || !plan.winHalf) return;
  plan.winHalf = plan.winHalf.map((half, k) => Math.min(FARTHEST, Math.max(half, within[k] / HYP_WIN_OPAQUE, within[k] + room)));
  plan.wantHalfR = Math.max(plan.wantHalfR, ...plan.winHalf); plan.leaves = false;
}

/**
 * Where the window is to lie (fluid-child-plan.js); `standing`: where it lies now (winInfo), or null.
 *
 * On the geodesic strip that is over one round of the picture where the ink is the finer for it than without: than in the window over what the pane shows, where that would stand (it has as many texels, on more), or else than the piece's own. An iPad's
 * window has 768 texels a side, and the piece's own ink there 1,024: over a round of ff it was as fine as that in the middle and 1.4 times as coarse out in the funnels, where none had stood. Elsewhere it is over what the pane shows, as it was before Tue 29 Dec 2026.
 */
function placeWindow(ctx, frame, M, standing) {
  const { W, H, chart, uhpAngle, zoom, G, wholeDpr } = frame, ask = { W, H, uhpAngle, zoom, G, lies: standing ? standing.mode : null, own: ownScale(ctx.currentDomain, G) }, over = computeHypChildPlan(chart, { ...ask, round: windowRound(ctx.currentDomain, M, G) });
  if (ctx.wornAsks) holdAll(over, ctx.wornWithin);
  if (!over.once) return over;
  const wide = computeHypChildPlan(chart, ask), worth = (plan) => gainOf(ctx, frame, M, plan, plan.wantHalfR, winResAtOne(G, W, H, plan.wantHalfR, wholeDpr, plan.round), false);
  over.gain = Math.max(worth(over), wide.visible !== false ? worth(wide) : 0);
  return over;
}

/** The pane's shape as the window has it, which the window comes to as one zooms in (fluid-hyp-zoom-sync.js, fitGrid): its width by its height, and of a band that stands upright, on a phone or in a high window, its height by its width. 0: it comes to no such shape, as on a tube's strip and ring, where it lies over a round of the picture. */
export const shapeOfPane = (G, W, H) => (goesByLine(G) ? 0 : G.upright ? H / W : W / H);

/** So many times as fine as the ink that a worn piece may have (plan-surface.js, coatInk) a window over what is read has to be to stand over it: that takes the M4's card some five ms more than none. (f× has 3.4 times and 23f 2.6; 222f, the next, has 2.2) */
const MUCH_FINER = 2.4;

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
  if (centerDetail) {
    const reach = discDetailRadius(G, wholeDpr, 1280);
    // (where a zoom rests such a window keeps the pane that it has: as ooo opens on his laptop it goes to .71 of the disc, and cut to its middle in one picture at one and a half times it left a ring of the pane to the piece's own ink, 2.9 px of the screen to a texel for 2.0, so that the middle had 1.5 for 1.7)
    if (reach < wantHalfR) hypPlan.leaves = true;
    wantHalfR = Math.min(wantHalfR, reach);
  }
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
  // (a figure that wears the picture is read off several copies of the piece, and the window lies over one of them: where it went from that one to the next a stream's side had teeth, and beside the window the ink was smeared, for the
  //  piece's own goes the cheap way under one, plan-fluid-step.js, parentStep. So there is none for it, and its own ink is finer: plan-surface.js, coatInk. Until Tue 29 Dec 2026 oo and 22f had one)
  // (but there is one where it has all that the figure reads, and ink much finer than the piece could have for it: f× and 23f, whose funnels take most of the piece's box, had 2 and 3 px of the screen to a texel with it, and 7 without. Not where the
  //  piece could have more: the picture of a small shape, ∗642, is of a small part of the plane, over which a window's ink is finer than anybody sees)
  if (ctx.worn) {
    const halves = halvesOf(hypPlan, wantHalfR), hasAll = ctx.wornWithin.every((far, k) => far <= HYP_WIN_OPAQUE * (halves?.[k] ?? wantHalfR) + 1e-6);
    ctx.windowHasAll = hypFlagOn && !lowTierH && hasAll && isMostInk(ctx.wornAsks) && (sWant.winGain * DYE_RES) / ctx.wornAsks >= MUCH_FINER;
    hypChildEnterOut.wantHypEnter = hypChildEnterOut.wantHypStay = ctx.windowHasAll;
    hypChildEnterOut.syncEnterPptH = hypChildEnterOut.syncExitPptH = 0;
    if (ctx.windowHasAll) { holdAll(hypPlan, ctx.wornWithin, ROOM); wantHalfR = Math.max(wantHalfR, hypPlan.wantHalfR); }
  }
  return wantHalfR;
}

/**
 * The side of a texel by which the window keeps what it has of the pane but for a twentieth of it, asked where a zoom rests (fluid-zoom-core.js, createSide): for one whose plan leaves the ends of the pane out (`leaves`: over a disc that stands aside, over the half-plane, or cut to the
 * pane's middle). `sideOf` tells that side of a window with such halves, and `held` is the one that it has. A place of the pane counts where the piece's own ink is soft on the screen, and a quarter coarser than the window's. For all of them the middle was a tenth coarser, and as fine as a
 * link's the window gave up to a third of the pane to ink twice as coarse, in the one picture of the rest (3333 on the iPad, and ff on the Pixel 10; Thu 31 Dec 2026).
 */
const SOFT = 1.65, COARSER = 1.25, FEW = 4;
function sideToKeep(ctx, frame, M, { Cinv, feather = 0.085 }, sideOf, held) {
  const { W, H, G, wholeDpr } = frame, crop = G.chartId === UHP_ID ? { left: 0, right: W, top: 0, bottom: H } : visibleDisc(G, W, H);
  if (!crop) return 0;
  // (it is to have a place whole, and what lies within the middle of its fading edge it has now)
  const whole = 1 - 2 * (0.004 + feather), most = (held * (whole + feather)) / whole, inkAt = pieceInkAt(ctx.currentDomain, { G, M, dpr: wholeDpr, dyeRes: ctx.DYE_RES, maxFoldSteps: ctx.MAX_FOLD_STEPS });
  return sideOfView((s, t) => {
    const x = crop.left + s * (crop.right - crop.left), y = crop.top + t * (crop.bottom - crop.top), ink = inkAt(x, y), at = ink > SOFT && unprojectHyp(G, x, y);
    if (!at) return 0;
    const [u, v] = hypToDisc(hypApply(Cinv, at.p)), side = sideOf([Math.abs(u) / whole, Math.abs(v) / whole]), own = (2 * side * scaleMax(G, at.p) * wholeDpr) / (1 - u * u - v * v);
    return side <= most && ink > COARSER * own ? side : 0;
  }, FEW);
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
      winHalf: halvesOf(hypPlan, wantHalfR), keeps: hypPlan.leaves ? (sideOf, held) => sideToKeep(ctx, frame, M, hypPlan, sideOf, held) : null,
      feather: hypPlan.feather || 0.085,
      unitPx: projectInto(G, [hypPlan.C[2], hypPlan.C[5], hypPlan.C[8]], middle)[2],
      wantRes: winResAtOne(G, W, H, wantHalfR, frame.wholeDpr, hypPlan.round),
      perm: frame.picToDom?.colorPerm || null, paneAr: shapeOfPane(G, W, H),
      round: hypPlan.round || 0, keepsInk: goesByLine(G),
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
