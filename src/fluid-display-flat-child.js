// fluid-display-flat-child.js — the zoom window of a flat surface (fluid-zoom-gl.js) in a frame: where it should stand,
// whether the picture asks for one, and its step.

import { unprojectEuclid, euclidScaleAt } from './euclid-chart.js';
import { CHILD_PPT_THRESHOLD } from './fluid-quality.js';
import * as plan from './plan-fluid-render.js';
import { stepChildLifecycle, applyChildStep, gridOfWhole } from './fluid-display-child.js';
import { PLANE_ID, RIEMANN_ID, RING_ID } from './chart-ids.js';
import { sideOfView } from './fluid-zoom-core.js';

// (where the window should stand, in the piece's own measure: its middle and its side; and the way from the plane to the piece where that side leaves the ends of the pane out, as on a ball and a disc, or null. Written again at each frame)
const windowAt = { camX: 0, camY: 0, wantSpan: 0, leaves: null };

/** How wide such a window about its middle would have to be to have all of the pane in the part of it that is whole (0.85: fluid-shaders-display-e.js, applyChildDyeE), but for where the piece's own ink is as fine as the screen: fluid-zoom-core.js, createSide. */
function spanOfPane(ctx, { W, H, wholeDpr, Ge }, eMax, { camX, camY, leaves: Vi }) {
  const texel = eMax / Math.max(64, ctx.DYE_RES / ctx.inkPart);
  return sideOfView((s, t) => {
    const at = unprojectEuclid(Ge, s * W, t * H);
    if (!at?.p || texel * euclidScaleAt(Ge, at.p) * wholeDpr <= 1.15) return 0;
    const [x, y] = at.p;
    return (2 * Math.max(Math.abs(Vi[0] * x + Vi[1] * y + Vi[2] - camX), Math.abs(Vi[3] * x + Vi[4] * y + Vi[5] - camY))) / 0.85;
  });
}

// On Riemann's sphere: about the places of the picture where the parent's grid is stretched past a pixel, or, where it
// is stretched nowhere, about the picture's middle.
function placeRiemannWindow(ctx, frame, Vi, eMax, at) {
  const { W, H, cx, cy, Rpx, wholeDpr, Ge } = frame;
  // (no farther out than the ball's nearer side goes, unless the picture stands farther out itself: far in by the plane's infinity)
  const mid = unprojectEuclid(Ge, W / 2, H / 2), wMax = 1.5 * Math.max(Ge.homeR || 2.1, frame.zoom > 8 && mid ? Math.hypot(mid.p[0], mid.p[1]) : 0);
  const parentDx = eMax / Math.max(64, ctx.DYE_RES / ctx.inkPart);
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, maxSc = 0, cnt = 0;
  for (let iy = 0; iy < 5; iy++) {
    const sy = ((iy + 0.5) / 5) * H;
    for (let ix = 0; ix < 5; ix++) {
      const sx = ((ix + 0.5) / 5) * W;
      const unp = unprojectEuclid(Ge, sx, sy);
      if (!unp || !unp.p) continue;
      const sc = euclidScaleAt(Ge, unp.p);
      if (parentDx * sc * wholeDpr <= 1.15) continue;
      let px = unp.p[0], py = unp.p[1];
      const pl = Math.hypot(px, py);
      if (pl > wMax && pl > 1e-6) { px *= wMax / pl; py *= wMax / pl; }
      const xmX = Vi[0] * px + Vi[1] * py + Vi[2];
      const xmY = Vi[3] * px + Vi[4] * py + Vi[5];
      if (xmX < minX) minX = xmX; if (xmX > maxX) maxX = xmX;
      if (xmY < minY) minY = xmY; if (xmY > maxY) maxY = xmY;
      if (sc > maxSc) maxSc = sc;
      cnt++;
    }
  }
  if (cnt > 0) {
    at.camX = 0.5 * (minX + maxX);
    at.camY = 0.5 * (minY + maxY);
    const boxSpan = Math.max(maxX - minX, maxY - minY);
    const minBoxSpan = 0.35 * (Math.hypot(W, H) / Math.max(1e-4, maxSc));
    at.wantSpan = Math.max(0.25, Math.max(boxSpan, minBoxSpan) * 1.06);
    return;
  }
  const uc = unprojectEuclid(Ge, cx, cy);
  if (uc && uc.z) {
    let px = uc.z[0], py = uc.z[1];
    const pl = Math.hypot(px, py);
    if (pl > wMax && pl > 1e-6) { px *= wMax / pl; py *= wMax / pl; }
    at.camX = Vi[0] * px + Vi[1] * py + Vi[2];
    at.camY = Vi[3] * px + Vi[4] * py + Vi[5];
  }
  const cScale = (uc && uc.z && euclidScaleAt(Ge, uc.z)) || ((2 * Rpx) / Math.max(1e-4, Ge.stereoR || 2.1));
  at.wantSpan = Math.max(0.25, Math.min(eMax * 0.92, (0.75 * Math.hypot(W, H)) / Math.max(1e-4, cScale)));
}

/** Where the window should stand for this frame: { camX, camY, wantSpan, leaves } (`eMax`: the longer side of the piece). */
export function placeFlatWindow(ctx, frame, Vi, eMax) {
  const { W, H, scaleE, Ge, euclidChartId } = frame, currentDomain = ctx.currentDomain, at = windowAt;
  at.camX = Vi[2];
  at.camY = Vi[5];
  at.leaves = null;
  if (euclidChartId === RING_ID) {
    // A turn still spans the whole strip when magnified. Keep one full
    // dye period and the full strip height in the child, fixed to the ink.
    // Even at the 3% snap hysteresis limit, both fit inside its inner 85%.
    at.camX = at.camY = 0;
    at.wantSpan = 1.25 * eMax;
  } else if (euclidChartId === RIEMANN_ID && Ge) {
    placeRiemannWindow(ctx, frame, Vi, eMax, at);
    at.leaves = Vi;
  } else {
    const rotT = currentDomain.rosette ? 1 : Math.min(1, Math.max(0, (Math.abs(Vi[1]) - 0.02) / 0.12));
    const spanCoef = 1.12 * Math.max(W, H) * (1 - rotT) + 1.06 * Math.hypot(W, H) * rotT;
    // (a closed figure reads the picture to within a hundredth and a half of its ends, and has the window whole there, whose fade takes a thirteenth of it at every side. And it is as wide as it would be over a square picture about the figure's sheet, or wider:
    //  wornWithin, torus-print.js. What flows in over its side is the piece's own ink, coarse and with a history of its own, and the next copies of the nozzles are to lie in it: with 0.41 of the plane beside what is read 22∞ had a line across a stream)
    const square = (1.12 * (1 - rotT) + 1.06 * Math.SQRT2 * rotT) * Math.max(W, H);
    const rawWantSpan = (ctx.isLaid ? Math.max(1.06 * spanCoef, ctx.wornWithin[0] * square) : spanCoef) / Math.max(1e-4, scaleE);
    const isPlain = euclidChartId === PLANE_ID;
    at.wantSpan = isPlain
      ? (currentDomain.rosette ? Math.min(eMax * 0.91, rawWantSpan) : rawWantSpan)
      : Math.max(0.25, Math.min(eMax * 0.92, (0.75 * Math.hypot(W, H)) / Math.max(1e-4, Ge ? Ge.originScale : scaleE)));
    if (!isPlain && Ge) at.leaves = Vi;
  }
  return at;
}

// (what the lever reads, filled before each call)
const euclidChildEnterS = {
  euclidChartId: PLANE_ID, CHILD_PPT_THRESHOLD, ringOffscreen: false, zoom: 1, currentDomain: null, wantSpan: 0, eMax: 0, parentGridE: null, lowTierE: false,
  hasParallelCompile: false,
};
const euclidChildEnterOut = { canChildE: false, canStayChildE: false, wantChildE: false };

/** The window's step in this frame, put at `at` where the picture asks for it (`never`: it does not, whatever the zoom). Gives whether it is shown. */
export function syncFlatWindow(ctx, frame, lowTierE, at, eMax, parentGridE, never = false) {
  const { W, H, zoom, Ge, euclidChartId, zooming, shut } = frame;
  const { camX, camY, wantSpan } = at, needSpan = at.leaves && (() => spanOfPane(ctx, frame, eMax, at));
  const { currentDomain, activeMovingTouch, simTime } = ctx;
  const activePlayOrPaintE = !!(frame.playing || frame.painting);
  const ringR0 = (euclidChartId === RING_ID && Ge) ? (Ge.ringMid * Math.exp(-(currentDomain.stripHalf || 1.5) / Math.max(1e-4, Ge.ringKappa))) : 0;
  const ringOffscreen = euclidChartId === RING_ID && ringR0 > 0.5 * Math.hypot(W, H);
  // (the lever's two runs had these two lines between them: they ask the window and nothing the lever reads, so they
  //  follow it)
  const sEnterE = euclidChildEnterS;
  sEnterE.euclidChartId = euclidChartId; sEnterE.ringOffscreen = ringOffscreen; sEnterE.zoom = zoom; sEnterE.currentDomain = currentDomain;
  sEnterE.wantSpan = wantSpan; sEnterE.eMax = eMax; sEnterE.parentGridE = gridOfWhole(ctx, parentGridE); sEnterE.lowTierE = lowTierE;
  // (the plan asks it to know whether a window can be made while the picture moves: without asyncCompile none is)
  sEnterE.hasParallelCompile = ctx.hasParallelCompile || !ctx.asyncCompile;
  const { canChildE, canStayChildE, wantChildE: wants } = plan.euclidChildEnter(ctx.dev, sEnterE, euclidChildEnterOut), wantChildE = wants && !never;
  // (whether the view is so near that there would be one, `never` or not: how fine a film is shown goes by it, plan-film.js)
  ctx.flatNear = !lowTierE && (wants || (!!ctx.flatNear && canStayChildE));
  const existingZoomGL = ctx.zoomGL;
  const zoomWasActive = !!(existingZoomGL && existingZoomGL.isActive());
  // (a window that is still to be made is asked for where it would open. As a zoom comes to rest the piece's own ink is made finer,
  //  and but on a strong desk the window's is no finer than that until the zoom is five or so. Where the card does not say when a
  //  program is linked a window is made at rest alone, and is measured by that)
  const toMake = wantChildE && ctx.asyncCompile ? existingZoomGL || ctx.ensureZoomGL() : null;
  // (nor is it asked for because the ink under it is coarser on a softer picture: plan-late.js, SOFTER)
  const own = ctx.DYE_RES / ctx.inkPart, inkRes = toMake && !ctx.hasParallelCompile ? Math.max(own, ctx.wholeDyeRes(currentDomain, frame.chart, zoom, frame.tierR)) : own;
  const asked = wantChildE && (!toMake || toMake.isReady() || toMake.wouldOpen(currentDomain, wantSpan, inkRes));
  let zoomChildOn = false;
  const eStep = stepChildLifecycle(
    ctx, frame, 'lastViewE', existingZoomGL, ctx.ensureZoomGL,
    asked || (!lowTierE && !never && zoomWasActive && canStayChildE), true,
    lowTierE, frame.tierR, activePlayOrPaintE, shut, zooming, activeMovingTouch || !!frame.movingTouch,
    !!(existingZoomGL || canChildE) && !never,
  );
  if (eStep === 'deferred') {
    const zgCur = ctx.zoomGL;
    if (zgCur && zgCur.isActive()) {
      const rc = zgCur.rect(), halfS = 0.5 * rc.span;
      zoomChildOn = rc.span > 0
        && wantSpan <= rc.span * 0.98
        && Math.abs(camX - (rc.originX + halfS)) + 0.5 * wantSpan <= halfS
        && Math.abs(camY - (rc.originY + halfS)) + 0.5 * wantSpan <= halfS;
    }
  } else if (eStep) {
    const isFadeE = eStep === 'fade';
    const eSuppress = !isFadeE && euclidChartId === RIEMANN_ID && !activePlayOrPaintE && shut && frame.stepBeforePx >= 120;
    zoomChildOn = applyChildStep(
      ctx, 'lastViewE', existingZoomGL, eStep, currentDomain,
      { camX, camY, wantSpan, needSpan, zoom, forceFadeOut: false, ...(isFadeE ? null : { suppress: eSuppress }) },
      { camX, camY, wantSpan, needSpan, zoom, parentVelTex: ctx.carrier(), parentDyeTex: ctx.dyeFbo.read, parentDyeRes: ctx.DYE_RES, inkPart: ctx.inkPart, simTime, dt: ctx.lastStepDt, bends: euclidChartId !== PLANE_ID, ...(isFadeE ? null : { suppress: eSuppress }) },
    );
  }

  if (euclidChartId === RING_ID && zoomChildOn) {
    // A flat-strip window may still be fading out after a chart switch.
    const rc = ctx.zoomGL.rect();
    zoomChildOn = eMax < 0.85 * rc.span && Math.abs(rc.originY + 0.5 * rc.span) + currentDomain.stripHalf <= 0.425 * rc.span;
  }
  return zoomChildOn;
}
