// fluid-gl-child-step.js — a step of the window of finer ink that follows a zoom, on the hyperbolic plane and on a flat surface:
// whether it steps in this frame, over what time, and how well.

import * as plan from './plan-fluid-step.js';
import { anyCuspZoomed } from './fluid-gl-cusps.js';

/** The most time a window takes in one step, seconds: what it has waited past that is let go. */
const MOST_DT = 1 / 20;
const waited = (was, dt) => Math.min(MOST_DT, was + dt);

/** The view the display asked for since the window's last step: move the window there first. */
export function syncPendingChild(childGL, lastView, domain, opts, pendingTransitions) {
  lastView.synced = true;
  childGL.syncWindow(domain, opts);
  const tr = typeof childGL.didTransition === 'function' ? childGL.didTransition() : null;
  if (tr) pendingTransitions.push(tr);
}

export function recordZoomStep(clock, dt) {
  if (!clock || !(dt > 0)) return;
  clock.childMs += dt * 1000;
  clock.childSteps++;
}

function stepWindow(ctx, child, dt, dyeAdvect, pressureIters, dyeOnly, trackLastWritten, clock) {
  const advanced = child.step({
    jetRadius: ctx.jetRadius,
    dt, simTime: ctx.simTime, velFade: ctx.velFade, dyeFade: ctx.dyeFade,
    curlStrength: ctx.curlStrength, viscosity: ctx.viscosity,
    parentVelTex: ctx.carrier(), parentDyeTex: ctx.dyeFbo.read, parentDyeRes: ctx.DYE_RES,
    dyeAdvect, pressureIters, dyeOnly,
  });
  if (advanced && !dyeOnly) recordZoomStep(clock, dt);
  ctx.setVp(0, 0);
  if (trackLastWritten) ctx.setLastWritten(child.lastWrittenFbo() || ctx.dyeFbo.read.fbo, ctx.simIsFloat);
}

/** Whether a cusp's own window covers nearly the whole picture (the first four have one): the hyperbolic window is not seen under it. */
function cuspCovers(cuspState, cuspCount) {
  if (!anyCuspZoomed(cuspState, cuspCount) || !cuspState.visCov60) return false;
  for (let ci = 0; ci < Math.min(4, cuspCount); ci++) if (cuspState.visCov60[ci] >= 0.95) return true;
  return false;
}
/** Whether the shutter, or fast motion, has faded the hyperbolic window out of the picture. */
const hypFaded = (ctx, S) => Number.isFinite(ctx.lastHypEffBlend) && ctx.lastHypEffBlend < 0.03 && !S.playOrPaint && (!!ctx.lastShut || S.mAlpha > 0.25);

/** In a step that the whole grid sits out (the half cadence of a fast swipe): the window's own, where it is seen. */
export function stepHeldChild(ctx, dt, clock, S) {
  const isH = S.mode === 0, child = isH ? ctx.hypZoomGL : ctx.zoomGL;
  if (!child || !child.isActive()) return;
  const cuspFull = isH && ctx.cuspState && ctx.cuspGL && ctx.cuspGL.count() > 0 && cuspCovers(ctx.cuspState, ctx.cuspGL.count());
  const faded = isH
    ? cuspFull || hypFaded(ctx, S)
    : !!((ctx.lastViewE && ctx.lastViewE.suppress) || (typeof child.isSuppressed === 'function' && child.isSuppressed()));
  if (!faded) {
    const skipped = isH ? 'skippedHypChildDt' : 'skippedFlatChildDt', was = ctx[skipped];
    ctx[skipped] = 0;
    stepWindow(ctx, child, was > 0 ? waited(dt, was) : dt, 'semilag', plan.heldChildIters(S.devNow, S), S.dyeOnly, false, clock);
    ctx.surrogateChildStepped = true;
  } else if (isH && !cuspFull) {
    ctx.skippedHypChildDt = waited(ctx.skippedHypChildDt, dt);
  }
}

/** The hyperbolic window, after its whole grid has stepped. */
export function stepHypWindow(ctx, clock, S) {
  const { hypZoomGL } = ctx, { devNow, childDt } = S;
  if (!hypZoomGL || !hypZoomGL.isActive()) return;
  const dropHighResMotion = !(devNow.gpuClass === 'desktop_high' && S.tierNow === 0 && !ctx.isPowerVrD)
    && hypZoomGL.dyeRes >= 2048 && (!!ctx.lastShut || S.mAlpha > 0.10);
  if (S.velOnly && !ctx.multiscale && (S.longFirstHalf || ctx.isPowerVrD || devNow.gpuClass === 'tablet_high' || dropHighResMotion)) {
    ctx.skippedHypChildDt = waited(ctx.skippedHypChildDt, childDt);
    return;
  }
  const lvH = ctx.lastViewH;
  if (lvH && !lvH.synced) {
    syncPendingChild(hypZoomGL, lvH, ctx.currentDomain, {
      M: lvH.M, C: lvH.C, Cinv: lvH.Cinv, wantHalfR: lvH.wantHalfR, zoom: lvH.zoom, parentPpt: lvH.parentPhysPpt,
      enterPpt: lvH.enterPpt, exitPpt: lvH.exitPpt, isUhp: !!lvH.isUhp, isBand: !!lvH.isBand, aside: !!lvH.aside,
      winMode: lvH.winMode || 0, winCenter: lvH.winCenter || null, winHalf: lvH.winHalf || null, feather: lvH.feather || 0.085, wantRes: lvH.wantRes || 0, perm: lvH.perm || null,
      parentVelTex: ctx.carrier(), parentDyeTex: ctx.dyeFbo.read, parentDyeRes: ctx.DYE_RES, simTime: ctx.simTime, dt: childDt,
      forceFadeOut: !!lvH.forceFadeOut, dyeOnly: S.dyeOnly,
    }, ctx.pendingTransitions);
  }
  const cuspFull = S.cuspsOn && cuspCovers(ctx.cuspState, S.cuspCount);
  S.hypMustStep = typeof hypZoomGL.needsStep === 'function' && hypZoomGL.needsStep();
  const sitsOut = hypFaded(ctx, S) || plan.hypChildHalfCadence(null, S);
  if (sitsOut && !S.forceStep) {
    ctx.skippedHypChildDt = waited(ctx.skippedHypChildDt, childDt);
  } else if (hypZoomGL.isActive() && !cuspFull) {
    const dt = ctx.skippedHypChildDt > 0 ? waited(childDt, ctx.skippedHypChildDt) : childDt;
    ctx.skippedHypChildDt = 0;
    plan.hypChildIters(ctx.dev, S, S);
    S.dyeRes = hypZoomGL.dyeRes;
    const dyeAdvect = (!ctx.multiscale && dropHighResMotion) ? 'semilag' : plan.hypChildAdvect(ctx.dev, S);
    stepWindow(ctx, hypZoomGL, dt, dyeAdvect, S.hypIters, S.dyeOnly, true, clock);
  }
}

/** The flat window, after its whole grid has stepped. */
export function stepFlatWindow(ctx, clock, S) {
  const { zoomGL } = ctx, { childDt } = S;
  if (!zoomGL || !zoomGL.isActive()) return;
  const lvE = ctx.lastViewE;
  if (lvE && !lvE.synced) {
    syncPendingChild(zoomGL, lvE, ctx.currentDomain, {
      camX: lvE.camX, camY: lvE.camY, wantSpan: lvE.wantSpan, zoom: lvE.zoom,
      parentVelTex: ctx.carrier(), parentDyeTex: ctx.dyeFbo.read, parentDyeRes: ctx.DYE_RES,
      simTime: ctx.simTime, dt: childDt, forceFadeOut: !!lvE.forceFadeOut,
    }, ctx.pendingTransitions);
  }
  if (!zoomGL.isActive()) return;
  if (S.longFirstHalf) {
    ctx.skippedFlatChildDt = waited(ctx.skippedFlatChildDt, childDt);
    return;
  }
  const dt = ctx.skippedFlatChildDt > 0 ? waited(childDt, ctx.skippedFlatChildDt) : childDt;
  ctx.skippedFlatChildDt = 0;
  stepWindow(ctx, zoomGL, dt, plan.flatChildAdvect(ctx.dev, S), S.childIters2D, false, true, clock);
}
