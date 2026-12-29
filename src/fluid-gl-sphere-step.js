// fluid-gl-sphere-step.js — a frame of the sphere's fluid: its whole cube, at the cadence that the window over it allows, and then that
// window of finer ink, which follows a zoom.

import { flag } from './flags.js';
import { knobDefs } from './knobs.js';
import { withClass } from './device-profile.js';
import * as plan from './plan-fluid-step.js';
import { syncPendingChild, recordZoomStep } from './fluid-gl-child-step.js';

/** What the call and the knobs ask of the solver: its pressure turns and its dye's advection. */
function readSphereKnobs(ctx, sg, stepOpts, S) {
  S.kItersS = stepOpts && Number.isFinite(stepOpts.pressureIters) ? stepOpts.pressureIters : undefined;
  if (S.kItersS === undefined) {
    S.rawK = ctx.readKnob('fluid.pressureIters');
    if (Number.isFinite(S.rawK)) {
      S.kd = knobDefs()['fluid.pressureIters'];
      S.PRESSURE_ITERS = ctx.PRESSURE_ITERS;
      S.simFaceRes = sg.simFaceRes;
      S.kItersS = plan.sphereKnobIters(ctx.dev, S);
    }
  }
  S.kdAdvS = knobDefs()['fluid.dyeAdvect'];
  S.dyeFaceRes = sg.dyeFaceRes;
  S.dyeAdvectKnob = ctx.readKnob('fluid.dyeAdvect');
  S.kAdvS = plan.sphereAdvect(null, S);
}

/** Whether the window lies over the picture (childCoveredS), and nearly the whole of it (sphereChildDeep). Gives whether it is held down. */
function readCover(ctx, S) {
  const { sphereZoomGL, lastShut } = ctx, { playOrPaint, mAlpha } = S;
  const suppressed = !!(sphereZoomGL && (
    (typeof sphereZoomGL.isSuppressed === 'function' && sphereZoomGL.isSuppressed())
    || (typeof sphereZoomGL.isShutFaded === 'function' && sphereZoomGL.isShutFaded())
  ));
  const shutFadeChild = !playOrPaint && ((lastShut && lastShut.taps >= 6) || mAlpha > 0.45);
  const shutOrMotion = !!(lastShut || mAlpha > 0);
  const hasRender = !!(ctx.prevRenderInfo && ctx.prevRenderInfo.domainSeq >= 0);
  const effBlend = (shutOrMotion && hasRender && typeof sphereZoomGL?.effectiveBlendWeight === 'function')
    ? sphereZoomGL.effectiveBlendWeight()
    : (sphereZoomGL ? sphereZoomGL.blendWeight() : 0);
  S.childCoveredS = !!(sphereZoomGL && sphereZoomGL.isActive() && !suppressed && !shutFadeChild
    && sphereZoomGL.blendWeight() > 0.25 && (!shutOrMotion || effBlend >= 0.5) && !S.isPainting);
  S.sphereChildDeep = !!(S.childCoveredS && sphereZoomGL.blendWeight() > 0.70 && (!shutOrMotion || effBlend > 0.70));
  return suppressed;
}

/** What a step of the whole cube lays: this frame's splats, and before them those that a film has let wait. */
function takeSplats({ splatQueue, pendingParentSphereSplats: waiting }) {
  if (waiting.length) return [...waiting, ...splatQueue];
  return splatQueue.length ? splatQueue : null;
}

/**
 * The whole cube, with the splats of this frame. Under its window its ink may stand still in it (`inkDt` 0), or make up for the frames in which it did:
 * for a film the flow does the same.
 */
function stepCube(ctx, sg, devS, stepOpts, S) {
  const { pendingParentSphereSplats, perfHooks } = ctx;
  const isZooming = !!(stepOpts && stepOpts.zooming);
  const splats = takeSplats(ctx);
  if (perfHooks) {
    perfHooks.startSpan(ctx.spanAdvect);
    if (splats && splats.length) perfHooks.addCount('fluidSplats', splats.length);
  }
  try {
    const ok = sg.step({
      dt: S.filmed ? S.parentSphereDt : S.dt,
      inkDt: S.filmed || !(S.childCoveredS || S.waitedS > 0) ? undefined : S.runParentSphereStep ? S.parentSphereDt : 0,
      stepClock: stepOpts?.stepClock,
      splats,
      velFade: ctx.velFade,
      dyeFade: ctx.dyeFade,
      curlStrength: ctx.curlStrength,
      viscosity: ctx.viscosity,
      seepRate: ctx.seepRate,
      seepCap: ctx.seepCap,
      seepReach: ctx.seepReach,
      pressureIters: S.parentSphereIters,
      dyeAdvect: S.parentAdvS,
      useFuse: !!flag('fluid.fusePasses'),
      motionAlpha: S.mAlpha,
      tier: S.tierNow,
      gpuClass: devS.gpuClass,
      swipeFast: !isZooming && !S.playOrPaint && !!(stepOpts && stepOpts.swipeFast),
      zooming: isZooming,
      playing: S.isPlaying,
      painting: S.isPainting,
      // (a step that a film has waited for, or one of a long frame, is not put off again)
      forceStep: S.forceStep || (S.filmed && (S.childCoveredS || S.dt > plan.PAIRED_FRAME_MOST)),
      holdClock: ctx.holdClock,
      holdRate: ctx.holdRate,
      far: ctx.farPart,
      film: S.filmed ? ctx.ballFilm : null,
      flowOnly: S.flowOnly,
    });
    pendingParentSphereSplats.length = 0;
    ctx.setVp(0, 0);
    ctx.setLastWritten(typeof sg.lastWrittenFbo === 'function' ? sg.lastWrittenFbo() : null, !!sg.isFloat);
    return ok;
  } finally {
    if (perfHooks) perfHooks.endSpan(ctx.spanAdvect, ctx.finishFluidGl);
  }
}

/** A frame that the cube of a film sits out: its splats wait for the next step, all of them. */
function holdSplats({ splatQueue, pendingParentSphereSplats: waiting }) {
  waiting.length = 0;
  for (let i = 0; i < splatQueue.length; i++) waiting.push(splatQueue[i]);
}

function stepSphereWindow(ctx, sg, devS, dt, clock, cubeStepped, suppressed, S) {
  const { sphereZoomGL, lastViewS } = ctx, { dyeOnly } = S;
  const parentDyeTex = typeof sg.dyeTex === 'function' ? sg.dyeTex() : null;
  const parentVelTex = typeof sg.velTex === 'function' ? sg.velTex() : null;
  if (lastViewS && !lastViewS.synced) {
    syncPendingChild(sphereZoomGL, lastViewS, ctx.currentDomain, {
      B: lastViewS.B, wantHalfR: lastViewS.wantHalfR, zoom: lastViewS.zoom, parentPpt: lastViewS.parentPpt,
      parentVelTex, parentDyeTex, simTime: ctx.simTime, dt,
      forceFadeOut: !!lastViewS.forceFadeOut, suppress: !!lastViewS.suppress, dyeOnly,
    }, ctx.pendingTransitions);
  }
  // At one scale the window reuses the parent's velocity. It has no
  // pressure solve to stagger, and holding the dye on a parent update
  // would make the centre pause every fourth or sixth draw.
  S.sphereMustStep = (!ctx.multiscale && !!parentVelTex) ||
    (typeof sphereZoomGL.needsStep === 'function' && sphereZoomGL.needsStep());
  const sitsOut = plan.sphereChildStagger(null, S);
  if (suppressed) {
    sphereZoomGL.step({ suppress: true });
  } else if (sitsOut) {
    ctx.skippedSphereChildDt = Math.min(1 / 20, ctx.skippedSphereChildDt + dt);
  } else if (sphereZoomGL.isActive()) {
    S.lastShut = ctx.lastShut;
    S.dyeRes = sphereZoomGL.dyeRes;
    plan.sphereChild(devS, S, S);
    const childDt = ctx.skippedSphereChildDt > 0 ? Math.min(1 / 20, dt + ctx.skippedSphereChildDt) : dt;
    ctx.skippedSphereChildDt = 0;
    const advanced = sphereZoomGL.step({
      dt: childDt, simTime: ctx.simTime, velFade: ctx.velFade, dyeFade: ctx.dyeFade,
      curlStrength: ctx.curlStrength, viscosity: ctx.viscosity,
      parentDyeTex, parentVelTex, parentSimRes: sg.simFaceRes,
      parentStepped: cubeStepped,
      dyeAdvect: S.childAdvectS, pressureIters: S.childItersS, dyeOnly,
    });
    if (advanced && !dyeOnly) recordZoomStep(clock, childDt);
    ctx.setVp(0, 0);
  }
}

/** `S`: the step's record (fluid-gl-step.js). */
export function stepSphereFrame(ctx, dt, stepOpts, S) {
  const sg = ctx.ensureSphereGL();
  if (!sg || (typeof sg.isReady === 'function' && !sg.isReady())) return false;
  const { splatQueue, sphereZoomGL } = ctx;
  // (the step's view of the device: its GL context's, under the class the call names where it names one)
  const devS = withClass(ctx.devGl, stepOpts && stepOpts.gpuClass);
  S.dt = dt;
  S.stepOpts = stepOpts;
  S.gpuHot = (stepOpts && stepOpts.seeding) ? false : ctx.gpuHot;
  S.stepCount = ctx.stepCount;
  readSphereKnobs(ctx, sg, stepOpts, S);
  // ("Time + Color" with a time reversal: a film of the ball is kept, fluid-turn-gl.js, and it is of all that the fluid is given)
  S.filmed = !!ctx.ballFilmed?.();
  // (a step for a hand on a print that stands is not put off to the next, for there may be none: a tap would not be seen until the print goes on)
  if (S.filmed && ctx.turnStands?.()) S.forceStep = true;
  S.waitedS = ctx.skippedSphereDt;
  const suppressed = readCover(ctx, S);
  plan.sphereStep(devS, S, S);
  ctx.skippedSphereDt = S.runParentSphereStep ? 0 : S.waitedS + dt;

  const hadSplats = splatQueue.length > 0, steps = S.runParentSphereStep || !S.filmed;
  let ok = true;
  if (steps) ok = stepCube(ctx, sg, devS, stepOpts, S);
  else if (hadSplats) holdSplats(ctx);
  if (hadSplats) {
    if (sphereZoomGL && sphereZoomGL.isActive()) sphereZoomGL.applySplatBatch(S.flowOnly ? splatQueue.filter((pkt) => pkt.isBrush) : splatQueue, { dyeOnly: S.dyeOnly || S.flowOnly });
    splatQueue.length = 0;
    ctx.wake(18);
  }
  if (sphereZoomGL && sphereZoomGL.isActive() && !S.flowOnly) {
    stepSphereWindow(ctx, sg, devS, dt, stepOpts?.stepClock, !!(steps && ok), suppressed, S);
  }
  ctx.decayEnergy(dt);
  ctx.stepCount++;
  return ok;
}
