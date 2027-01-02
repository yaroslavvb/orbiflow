// fluid-gl-child-step.js — a step of the window of finer ink that follows a zoom, on the hyperbolic plane and on a flat surface:
// whether it steps in this frame, over what time, and how well.

import * as plan from './plan-fluid-step.js';
import { anyCuspZoomed } from './fluid-gl-cusps.js';
import { packInk } from './fluid-gl-splats.js';
import { packetsAt, sixtiethsOf } from './stream-ink.js';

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

/** At its finest grid the hyperbolic window is carried more cheaply while the picture moves fast, but on the best cards. */
const dropsMotion = (ctx, S) => !(S.devNow.gpuClass === 'desktop_high' && S.tierNow === 0 && !ctx.isPowerVrD)
  && ctx.hypZoomGL.dyeRes >= 2048 && (!!ctx.lastShut || S.mAlpha > 0.10);
/** Whether the hyperbolic window waits for the last of the fluid's steps in a frame, and takes the frame at once. */
const takesAtOnce = (ctx, S) => ctx.isPowerVrD || S.devNow.gpuClass === 'tablet_high' || dropsMotion(ctx, S);

/**
 * In how many parts the window takes a frame `dt` seconds long, whose fluid took `steps` steps: each a lay of the streams' ink and a carry of the dye. One at sixty
 * pictures a second. A longer frame is taken as the sixtieths that it is made of, and each of those in as many parts as the window has carries at sixty: one with each
 * step of the fluid, where it does not take a frame at once ("Long frames", stream-ink.js). And one where the card has not the time for more (createLongFrames, fluid-gl-pace.js).
 */
export function windowParts(ctx, S, dt, steps) {
  if (!ctx.longInParts || S.velOnly || S.dyeOnly || ctx.multiscale || !ctx.splatQueue.some((pkt) => pkt?.stream)) return 1;
  const n = sixtiethsOf(dt);
  return n > 1 && !(S.mode === 0 && ctx.hypZoomGL && takesAtOnce(ctx, S)) ? n * steps : n;
}

/** The step's packets laid into the window, `child`: in a long frame those of its k-th part (S.parts), whose ink is read anew. */
export function laySplatsInWindow(ctx, child, S, k = 1) {
  const { cuspGL, currentDomain } = ctx, queue = packetsAt(S.packets, k, S.parts), tiles = S.batchSplat && ctx.inkLaid;
  const cusps = S.mode === 0 && cuspGL && cuspGL.count() > 0 && Array.isArray(currentDomain.cusps) ? currentDomain.cusps : null;
  if (S.parts > 1 && tiles) packInk(ctx, queue, cusps);
  child.applySplatBatch(queue, { cusps, dyeOnly: S.dyeOnly, velOnly: S.velOnly, ink: tiles ? ctx.ink : null });
  // (it sets gl.viewport itself, outside the engine's account of it)
  ctx.setVp(0, 0);
}

/** The window's own time of this frame, `dt`: at once, or in a long frame in parts, with the streams' ink laid again before each. */
function stepInParts(ctx, child, dt, dyeAdvect, iters, dyeOnly, clock, S) {
  for (let k = 1; k <= S.parts; k++) {
    if (k > 1) laySplatsInWindow(ctx, child, S, k);
    stepWindow(ctx, child, dt / S.parts, dyeAdvect, iters, dyeOnly, true, clock);
  }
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
  const { hypZoomGL } = ctx, { childDt } = S;
  if (!hypZoomGL || !hypZoomGL.isActive()) return;
  if (S.velOnly && !ctx.multiscale && (S.longFirstHalf || takesAtOnce(ctx, S))) {
    ctx.skippedHypChildDt = waited(ctx.skippedHypChildDt, childDt);
    return;
  }
  const lvH = ctx.lastViewH;
  if (lvH && !lvH.synced) {
    syncPendingChild(hypZoomGL, lvH, ctx.currentDomain, {
      M: lvH.M, C: lvH.C, Cinv: lvH.Cinv, wantHalfR: lvH.wantHalfR, zoom: lvH.zoom, parentPpt: lvH.parentPhysPpt,
      enterPpt: lvH.enterPpt, exitPpt: lvH.exitPpt, isUhp: !!lvH.isUhp, isBand: !!lvH.isBand, aside: !!lvH.aside,
      winMode: lvH.winMode || 0, winCenter: lvH.winCenter || null, winHalf: lvH.winHalf || null, keeps: lvH.keeps || null, feather: lvH.feather || 0.085, wantRes: lvH.wantRes || 0, perm: lvH.perm || null, paneAr: lvH.paneAr || 0,
      parentVelTex: ctx.carrier(), parentDyeTex: ctx.dyeFbo.read, parentDyeRes: ctx.DYE_RES, simTime: ctx.simTime, dt: childDt,
      forceFadeOut: !!lvH.forceFadeOut, dyeOnly: S.dyeOnly, view: ctx.lastRenderArgs,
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
    const dyeAdvect = (!ctx.multiscale && dropsMotion(ctx, S)) ? 'semilag' : plan.hypChildAdvect(ctx.dev, S);
    stepInParts(ctx, hypZoomGL, dt, dyeAdvect, S.hypIters, S.dyeOnly, clock, S);
  }
}

/** The flat window, after its whole grid has stepped. */
export function stepFlatWindow(ctx, clock, S) {
  const { zoomGL } = ctx, { childDt } = S;
  if (!zoomGL || !zoomGL.isActive()) return;
  const lvE = ctx.lastViewE;
  if (lvE && !lvE.synced) {
    syncPendingChild(zoomGL, lvE, ctx.currentDomain, {
      camX: lvE.camX, camY: lvE.camY, wantSpan: lvE.wantSpan, needSpan: lvE.needSpan || null, zoom: lvE.zoom,
      parentVelTex: ctx.carrier(), parentDyeTex: ctx.dyeFbo.read, parentDyeRes: ctx.DYE_RES, inkPart: ctx.inkPart,
      simTime: ctx.simTime, dt: childDt, forceFadeOut: !!lvE.forceFadeOut, view: ctx.lastRenderArgs,
    }, ctx.pendingTransitions);
  }
  if (!zoomGL.isActive()) return;
  if (S.longFirstHalf) {
    ctx.skippedFlatChildDt = waited(ctx.skippedFlatChildDt, childDt);
    return;
  }
  const dt = ctx.skippedFlatChildDt > 0 ? waited(childDt, ctx.skippedFlatChildDt) : childDt;
  ctx.skippedFlatChildDt = 0;
  stepInParts(ctx, zoomGL, dt, plan.flatChildAdvect(ctx.dev, S), S.childIters2D, false, clock, S);
}
