// fluid-gl-sphere-step.js — a frame of the sphere's fluid: its whole cube, and then the window of finer ink over it, which follows a
// zoom. Both take the frame, each of them whole: beside the window, and through its border, the ball's own ink is seen.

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

/** Whether the window lies over the ball's picture (childCoveredS): how the ball's ink is carried goes by that, and that no step is put off. Gives whether it is held down. */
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
  return suppressed;
}

/** The whole cube, with the splats of this frame. */
function stepCube(ctx, sg, devS, stepOpts, S) {
  const { splatQueue, perfHooks } = ctx;
  const isZooming = !!(stepOpts && stepOpts.zooming);
  const splats = splatQueue.length ? splatQueue : null;
  if (perfHooks) {
    perfHooks.startSpan(ctx.spanAdvect);
    if (splats) perfHooks.addCount('fluidSplats', splats.length);
  }
  try {
    const ok = sg.step({
      dt: S.dt,
      stepClock: stepOpts?.stepClock,
      splats,
      velFade: ctx.velFade,
      dyeFade: ctx.dyeFade,
      curlStrength: ctx.curlStrength,
      viscosity: ctx.viscosity,
      seepRate: ctx.seepRate,
      seepCap: ctx.seepCap,
      seepReach: ctx.seepReach,
      pressureIters: S.kItersS,
      dyeAdvect: S.parentAdvS,
      useFuse: !!flag('fluid.fusePasses'),
      motionAlpha: S.mAlpha,
      tier: S.tierNow,
      gpuClass: devS.gpuClass,
      swipeFast: !isZooming && !S.playOrPaint && !!(stepOpts && stepOpts.swipeFast),
      zooming: isZooming,
      playing: S.isPlaying,
      painting: S.isPainting,
      // (a card at a lower level puts off every second step of a ball; not under a window, which goes on in every frame and leaves the rest of the
      //  picture to the ball. And for a film no step of a long frame is put off: with the next it would be longer than a step carries)
      forceStep: S.forceStep || S.childCoveredS || (S.filmed && S.dt > plan.PAIRED_FRAME_MOST),
      // (several steps to one picture; or none that is seen, while the picture is the film's: that is found by the clock, whether the ball has stepped or not, and of the flow that a solve has found by twos)
      inPairs: !!stepOpts?.inPairs || !!ctx.filmShown?.(),
      holdClock: ctx.holdClock,
      holdRate: ctx.holdRate,
      far: ctx.farPart,
      film: S.filmed ? ctx.ballFilm : null,
      flowOnly: S.flowOnly,
      inkRests: S.inkRests,
    });
    ctx.setVp(0, 0);
    ctx.setLastWritten(typeof sg.lastWrittenFbo === 'function' ? sg.lastWrittenFbo() : null, !!sg.isFloat);
    return ok;
  } finally {
    if (perfHooks) perfHooks.endSpan(ctx.spanAdvect, ctx.finishFluidGl);
  }
}

/** The window over it, by the ball's own flow of this frame (at one scale: it has none of its own). */
function stepSphereWindow(ctx, sg, devS, dt, clock, cubeStepped, suppressed, S) {
  const { sphereZoomGL, lastViewS } = ctx, { dyeOnly } = S;
  const parentDyeTex = typeof sg.dyeTex === 'function' ? sg.dyeTex() : null;
  const parentVelTex = typeof sg.velTex === 'function' ? sg.velTex() : null;
  if (lastViewS && !lastViewS.synced) {
    syncPendingChild(sphereZoomGL, lastViewS, ctx.currentDomain, {
      B: lastViewS.B, wantHalfR: lastViewS.wantHalfR, zoom: lastViewS.zoom, parentPpt: lastViewS.parentPpt, gain: lastViewS.gain, view: ctx.lastRenderArgs,
      parentVelTex, parentDyeTex, simTime: ctx.simTime, dt,
      forceFadeOut: !!lastViewS.forceFadeOut, suppress: !!lastViewS.suppress, dyeOnly,
    }, ctx.pendingTransitions);
  }
  if (suppressed) {
    sphereZoomGL.step({ suppress: true });
  } else if (sphereZoomGL.isActive()) {
    S.lastShut = ctx.lastShut;
    S.dyeRes = sphereZoomGL.dyeRes;
    plan.sphereChild(devS, S, S);
    const advanced = sphereZoomGL.step({
      dt, simTime: ctx.simTime, velFade: ctx.velFade, dyeFade: ctx.dyeFade,
      curlStrength: ctx.curlStrength, viscosity: ctx.viscosity,
      parentDyeTex, parentVelTex, parentSimRes: sg.simFaceRes,
      parentStepped: cubeStepped,
      dyeAdvect: S.childAdvectS, pressureIters: S.childItersS, dyeOnly,
    });
    if (advanced && !dyeOnly) recordZoomStep(clock, dt);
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
  readSphereKnobs(ctx, sg, stepOpts, S);
  // ("Time + Color" with a time reversal: a film of the ball is kept, fluid-turn-gl.js, and it is of all that the fluid is given)
  S.filmed = !!ctx.ballFilmed?.();
  // (a step for a hand on a print that stands is not put off to the next, for there may be none: a tap would not be seen until the print goes on)
  if (S.filmed && ctx.turnStands?.()) S.forceStep = true;
  const suppressed = readCover(ctx, S);
  plan.sphereStep(devS, S, S);

  const ok = stepCube(ctx, sg, devS, stepOpts, S);
  if (splatQueue.length > 0) {
    if (sphereZoomGL && sphereZoomGL.isActive()) sphereZoomGL.applySplatBatch(S.flowOnly ? splatQueue.filter((pkt) => pkt.isBrush) : splatQueue, { dyeOnly: S.dyeOnly || S.flowOnly });
    splatQueue.length = 0;
    ctx.wake(18);
  }
  if (sphereZoomGL && sphereZoomGL.isActive() && !S.flowOnly) {
    stepSphereWindow(ctx, sg, devS, dt, stepOpts?.stepClock, !!ok, suppressed, S);
  }
  ctx.decayEnergy(dt);
  ctx.stepCount++;
  return ok;
}
