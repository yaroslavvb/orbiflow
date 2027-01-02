// fluid-gl-step.js — a step of the fluid. A frame's time is taken in one step or in several (stepFluidFrame); on a flat or a hyperbolic
// piece a step lays the splats, makes the flow swirl and keeps it from thinning, carries flow and ink along, and then steps the
// cusps and the window of finer ink. (The sphere's step is fluid-gl-sphere-step.js.)

import { flag } from './flags.js';
import { knobDefs } from './knobs.js';
import { resolveViscosityTuning } from './fluid-quality.js';
import { fluidSubstepsForQueue, buildSubstepSplatQueue } from './fluid-domain-splats.js';
import { anyCuspZoomed, anyCuspVisible, buildCuspPacing } from './fluid-gl-cusps.js';
import { withClass } from './device-profile.js';
import * as plan from './plan-fluid-step.js';
import { prep2D, blitSwap, runSyncVel, runSyncDye } from './fluid-gl-fold.js';
import { applySplatPacket, applySplatBatch, wornPrograms } from './fluid-gl-splats.js';
import { stepHeldChild, stepHypWindow, stepFlatWindow, laySplatsInWindow, windowParts } from './fluid-gl-child-step.js';
import { sixtiethsOf } from './stream-ink.js';
import { stepSphereFrame } from './fluid-gl-sphere-step.js';

/**
 * The step's record: what the frame says of the step, what its levers read (src/plan-fluid-step.js) and what they give.
 * It is made once and filled anew in each step, so that a step allocates nothing for it; its parts and the levers are
 * handed the whole of it.
 */
const S = {
  // ---- the frame (stepFluidFrame)
  stepOpts: null, isPlaying: false, isPainting: false, playOrPaint: false, surrogateOn: true, mAlpha: 0, tierNow: 0, forceStep: false,
  dyeOnly: false,
  flowOnly: false,                                       // (the solve of a time reversal, while it finds the flow: the ink stands still, fluid-turn-solve.js)
  inkRests: false,                                       // (a film is all that is seen of the ink, and nothing is fed from the piece's own: that is neither laid nor carried, fluid-gl-film.js, inkRests)
  surrogateSkipped: false,                               // (told back: the whole grid sat this step out)
  dt: 0, gpuHot: false, lastShut: null, dyeRes: 0,
  // ---- a flat or a hyperbolic piece: the step's view of the device, and the gates of motion
  devNow: null, isZooming: false, fluidSwipeSurrogate: true, fastTouchDragActive: false, disableTier0Surrogate: false, swipeSurrogateActive: false, putsOff: false,
  // ... the whole grid's pressure turns and advection, and the window's
  pressureItersKnob: undefined, PRESSURE_ITERS: 0, kdIters2D: undefined, kdAdv2D: undefined, currentDomain: null, lastRenderChart: undefined,
  lastCanvasW: 0, lastCanvasH: 0, cuspCount: 0, SIM_RES: 0, DYE_RES: 0, activeZoomChild: false, wallCount2D: 0, BASE_SIM_RES: 0,
  stepRateKnob: undefined, dyeAdvectKnob: undefined, multiscale: false,
  kIters: undefined, pressureIters: 0, highMotion: false, holdChildPde: false, tabletTouch: false, childIters2D: 0,
  dyeAdvect: undefined, childDyeAdvect: undefined,
  sparksOk: false, hypMustStep: false, highWallH: false, hypIters: 0,
  // ... its time and its passes: seconds of the whole grid, and of the window; 0 the hyperbolic plane, 1 a flat piece
  dt2D: 0, childDt: 0, mode: 0, velOnly: false, longFirstHalf: false, fuse: true, batchSplat: true,
  parts: 1, packets: null,                               // (in how many parts the window takes the frame, and the step's packets for each: stream-ink.js)
  // ... and the cusps that step (cuspsOn), each at its own pace
  cuspsOn: false, cuspPacing: null, anyCuspZoomed: false, cuspDeferUnderHyp: false, multiCuspIters: 0, cuspAdvect: undefined,
  // ---- the sphere (fluid-gl-sphere-step.js)
  kd: undefined, rawK: 0, simFaceRes: 0, kItersS: undefined, kdAdvS: undefined, kAdvS: undefined,
  childCoveredS: false, filmed: false,                     // (the window of finer ink lies over the ball; a film of the ball is kept)
  tabletTouchS: false, parentAdvS: undefined,
  childItersS: 0, childAdvectS: undefined,
};

function bindFuseFold(gl, u, foldKey, foldFbo, unit, fuse) {
  if (u[foldKey] != null) gl.uniform1i(u[foldKey], foldFbo.attach(unit));
  if (u.uFuseSync != null) gl.uniform1i(u.uFuseSync, fuse ? 1 : 0);
}

// ---- how this step is taken

/** How the picture moves, and whether the whole grid sits out every second step for it (putsOff). */
function readMotion(ctx, stepOpts) {
  const { currentDomain } = ctx;
  // (the step's view of the device: its GL context's, under the class the call names where it names one)
  S.devNow = withClass(ctx.devGl, stepOpts && stepOpts.gpuClass);
  S.isZooming = !!(stepOpts && stepOpts.zooming);
  S.gpuHot = (stepOpts && stepOpts.seeding) ? false : !!ctx.gpuHot;
  // A delayed generator compares this field to the one on the other
  // side of the turn. Combining two Jets ticks advances the right total
  // time but changes advection and the history sampled by the solver.
  // Keep the ordinary motion quality caps, and skip only the half-rate
  // shortcut on grids that actually have a nonzero time shift.
  const delayed = currentDomain.tc?.hold?.list?.some(g => g.parts > 0);
  S.fluidSwipeSurrogate = !delayed && flag('fluid.swipeSurrogate');
  S.fastTouchDragActive = ctx.fastTouchDragActive;
  plan.motionGatesNext(S.devNow, S, S);
  ctx.fastTouchDragActive = S.fastTouchDragActive;
  ctx.lastSwipeSurrogateActive = S.putsOff;
  if (S.putsOff) ctx.swipeSurrogateFrames++;
}

/** The step that the whole grid sits out: its time is kept for the next, and the window of finer ink steps alone. */
function sitOut(ctx, dt, stepOpts) {
  const { splatQueue, currentDomain } = ctx;
  const skipDt = (stepOpts && Number.isFinite(stepOpts.fullDt)) ? Math.max(dt, stepOpts.fullDt) : dt;
  ctx.surrogate2DAccumDt = Math.min(1 / 20, ctx.surrogate2DAccumDt + skipDt);
  S.surrogateSkipped = true;
  // queueSplat already reserves both ticks for Time + Color. Trimming here
  // would discard the first source family on every other swipe tick.
  if (splatQueue.length > 48 && !currentDomain?.jetPacketsPerStep && !currentDomain?.tc?.jetPacketsPerStep) splatQueue.splice(0, splatQueue.length - 48);
  stepHeldChild(ctx, dt, stepOpts?.stepClock, S);
}

/** The time this step takes, and what its levers read of the engine; then how well the whole grid and the window step. */
function readFrame(ctx, dt, stepOpts) {
  const { hypZoomGL, zoomGL, cuspGL, currentDomain } = ctx;
  S.dt2D = ctx.surrogate2DAccumDt > 0 ? Math.min(1 / 20, dt + ctx.surrogate2DAccumDt) : dt;
  ctx.surrogate2DAccumDt = 0;
  S.childDt = ctx.surrogateChildStepped ? dt : S.dt2D;                       // (a window that stepped alone has no time to make up)
  ctx.surrogateChildStepped = false;
  // (all of a frame that is taken in parts: its ink is laid once)
  ctx.inkFor = Number.isFinite(stepOpts?.holdDt) ? stepOpts.holdDt : S.dt2D;

  const defs = knobDefs();
  S.kdIters2D = defs['fluid.pressureIters'];
  S.kdAdv2D = defs['fluid.dyeAdvect'];
  S.cuspCount = cuspGL ? cuspGL.count() : 0;
  S.wallCount2D = currentDomain.walls ? currentDomain.walls.length : 0;
  S.activeZoomChild = (hypZoomGL && hypZoomGL.isActive()) || (zoomGL && zoomGL.isActive());
  S.pressureItersKnob = ctx.readKnob('fluid.pressureIters');
  S.PRESSURE_ITERS = ctx.PRESSURE_ITERS;
  S.currentDomain = currentDomain;
  S.lastRenderChart = ctx.lastRenderChart;
  S.lastShut = ctx.lastShut;
  S.lastCanvasW = ctx.lastCanvasW / ctx.softer.size;
  S.lastCanvasH = ctx.lastCanvasH / ctx.softer.size;
  S.SIM_RES = ctx.SIM_RES;
  S.DYE_RES = ctx.DYE_RES / ctx.inkPart;      // (as fine as the whole picture's too: in motion the way of the ink of 1024 cells and more is the cheap one)
  S.BASE_SIM_RES = ctx.BASE_SIM_RES;
  S.multiscale = ctx.multiscale;
  S.stepRateKnob = ctx.readKnob('fluid.stepRate');
  S.dyeAdvectKnob = ctx.readKnob('fluid.dyeAdvect');
  plan.parentStep(S.devNow, S, S);
  if (stepOpts && Number.isFinite(stepOpts.pressureSubstepScale)) S.pressureIters = Math.max(4, Math.ceil(S.pressureIters * stepOpts.pressureSubstepScale));

  S.velOnly = !!(stepOpts && stepOpts.velOnlySubstep);
  // A window takes a long frame in parts of its own (windowParts), and all of it after the last of the fluid's steps, by the flow as it is then: a lay follows the one
  // way that its flow says the dye went since the lay before (zStreamCopy), and two flows between two lays are a way of two legs. (At sixty pictures a second the
  // window goes with each step: the two ways differ there by less than the ribbon's side is wide.)
  S.longFirstHalf = S.velOnly && !ctx.multiscale && sixtiethsOf(stepOpts.fullDt) > 1;
  // (by the frame's own time: what the grid has to make up for after a step that it sat out is no long frame, and comes in fast motion, on the weaker cards)
  S.parts = windowParts(ctx, S, stepOpts?.frameDt ?? dt, stepOpts?.velOnlySubstep === false ? 2 : 1);
  S.packets = S.parts > 1 ? ctx.splatQueue.slice() : ctx.splatQueue;
  S.batchSplat = !!flag('fluid.batchSplat');
  S.fuse = !!flag('fluid.fusePasses');
}

/** Whether the cusps step, and at which pace each of them (cuspPacing; null: every one in every step). */
function readCusps(ctx, stepOpts) {
  const { cuspGL, cuspState, hypZoomGL } = ctx, { cuspCount } = S;
  const cadence = ctx.readCuspCadence(stepOpts);
  ctx.lastCuspCadence = cadence;
  const ready = S.mode === 0 && cuspCount > 0 && (!cuspGL.isReady || cuspGL.isReady(true));
  S.cuspsOn = ready && cadence !== 'off' && (cadence !== 'zoom' || anyCuspZoomed(cuspState, cuspCount));
  S.cuspPacing = null;
  S.anyCuspZoomed = S.cuspDeferUnderHyp = false;
  if (!S.cuspsOn) return;

  S.cuspPacing = buildCuspPacing(cuspState, S.dt2D, cuspCount, cadence, S.highMotion, S.holdChildPde && ctx.dev.isPhone, !!ctx.lastViewH, !!(stepOpts && stepOpts.sliderActive), ctx.dev.isTouch);
  S.anyCuspZoomed = anyCuspZoomed(cuspState, cuspCount);
  const visible = cuspState.warmupFrames <= 2 || anyCuspVisible(cuspState, cuspCount);
  S.cuspDeferUnderHyp = !!(hypZoomGL && hypZoomGL.isActive()) && !S.anyCuspZoomed && cuspState.warmupFrames > 2 && !(stepOpts && Number.isFinite(stepOpts.pressureIters));
  if (S.cuspPacing && S.cuspDeferUnderHyp && !S.forceStep) {
    // Keep each cusp's two dye updates and one velocity solve per four
    // steps, but put the expensive pressure solves on different frames.
    for (let ci = 0; ci < Math.min(4, cuspCount); ci++) {
      const pc = S.cuspPacing[ci];
      if (!pc) continue;
      const phase = (cuspState.tick - ci) & 3;
      pc.stepDye = visible && (phase & 1) === 0;
      pc.stepVel = visible && phase === 0;
      if (pc.stepDye) pc.dtDye = Math.min(1 / 20, S.dt2D * 2);
      if (pc.stepVel) { pc.dtVel = Math.min(1 / 20, S.dt2D * 4); pc.velScale = 4; }
    }
  }
  cuspState.tick++;
  cuspState.warmupFrames++;
}

// ---- its passes

/** What a hand draws while there is a film of the ink lies on a picture of its own as well, until the film has it (fluid-turn-gl.js, strokesOf): `work`, which goes by ctx.dyeFbo, done on that one too. `begins`: a hand draws in this step. */
function onStrokes(ctx, begins, work) {
  const apart = ctx.turnStrokes?.(begins), all = ctx.dyeFbo;
  if (!apart) return;
  ctx.dyeFbo = apart;
  try { work(); } finally { ctx.dyeFbo = all; }
}
const layStrokes = (ctx, drawn) => { if (drawn.length) onStrokes(ctx, true, () => applySplatBatch(ctx, drawn, S.fuse, true, false)); };

/** While the ink stands still a step lays the pushes, and the ink of a pencil that draws meanwhile (once, in a step of two parts). */
function layPushes(ctx) {
  const { splatQueue } = ctx, drawn = S.velOnly ? [] : splatQueue.filter((pkt) => pkt.isBrush);
  applySplatBatch(ctx, splatQueue, S.fuse, false, true);
  if (!S.fuse) runSyncVel(ctx);
  if (drawn.length) {
    applySplatBatch(ctx, drawn, S.fuse, true, false);
    const child = S.mode === 0 ? ctx.hypZoomGL : ctx.zoomGL;
    if (child?.isActive()) { child.applySplatBatch(drawn, { cusps: null, dyeOnly: true, velOnly: false, ink: ctx.inkLaid ? ctx.ink : null }); ctx.setVp(0, 0); }
    layStrokes(ctx, drawn);
  }
  splatQueue.length = 0;
  ctx.wake(18);
}

/** What waits in the queue, into the whole grid, the cusps and the window. */
function laySplats(ctx) {
  if (S.flowOnly) { layPushes(ctx); return; }
  const { splatQueue, sparks, perfHooks, cuspGL } = ctx, { dyeOnly, velOnly } = S;
  S.sparksOk = sparks.isOk();
  if (plan.sparksOn(null, S)) {
    for (let i = 0; i < splatQueue.length; i++) {
      if (splatQueue[i].sparks > 0) sparks.spawn(splatQueue[i]);
    }
  }
  if (perfHooks) {
    perfHooks.startSpan(ctx.spanSplat);
    perfHooks.addCount('fluidSplats', splatQueue.length);
  }
  try {
    if (S.batchSplat) {
      applySplatBatch(ctx, splatQueue, S.fuse, dyeOnly, velOnly, S.inkRests);
    } else {
      for (let i = 0; i < splatQueue.length; i++) applySplatPacket(ctx, splatQueue[i], dyeOnly, velOnly || S.inkRests);
    }
    if (!S.batchSplat || !S.fuse) {
      if (!dyeOnly) runSyncVel(ctx);
      if (!velOnly && !S.inkRests) runSyncDye(ctx);
    }
    if (S.cuspsOn) {
      if (S.batchSplat && typeof cuspGL.applySplatBatch === 'function') {
        cuspGL.applySplatBatch(splatQueue, { useFuse: S.fuse, pacing: S.cuspPacing, inkFor: S.dt2D });
      } else {
        for (let i = 0; i < splatQueue.length; i++) cuspGL.applySplatPacket(splatQueue[i], { useFuse: S.fuse, inkFor: S.dt2D });
      }
      ctx.setPassState();
      ctx.setVp(0, 0);
      if (typeof cuspGL.lastWrittenFbo === 'function') ctx.setLastWritten(cuspGL.lastWrittenFbo() || ctx.lastWrittenFbo, ctx.simIsFloat);
    }
    // The child borrows parent velocity in one-scale mode. A velocity-only
    // substep then needs no splat at all. Both steps still advect the dye.
    const child = S.mode === 0 ? ctx.hypZoomGL : ctx.zoomGL;
    if (child && child.isActive() && (!velOnly || ctx.multiscale)) laySplatsInWindow(ctx, child, S);
    if (!velOnly && ctx.turnWanted?.()) layStrokes(ctx, splatQueue.filter((pkt) => pkt.isBrush));
    splatQueue.length = 0;
    ctx.wake(18);
  } finally {
    if (perfHooks) perfHooks.endSpan(ctx.spanSplat, ctx.finishFluidGl);
  }
}

/** Does a pass of the pressure make two rounds on this piece (PRESSURE_FS)? Not on a slanted lattice, where a round asks nine cells and two of them eighty-one. */
const pairsRounds = (domain) => domain.kind === 'H' || !(Math.abs(domain.Ginv?.[1] ?? 0) > 1e-6);

/** The flow: its eddies, and the pressure that keeps it from thinning or thickening anywhere. */
function solveFlow(ctx, stepOpts, tuning) {
  const { gl, velFbo, pressureFbo, curlFbo, divFbo, foldSimFbo, SIM_RES } = ctx, { dt2D, fuse } = S;
  // ("Time + Color" on a flat or a hyperbolic surface: the flow is drawn towards the film that has the
  // assignment's law, and then given the piece's own symmetries again. fluid-hold-gl.js)
  const holdDt = (stepOpts && Number.isFinite(stepOpts.holdDt)) ? stepOpts.holdDt : dt2D;
  if (!S.velOnly && ctx.holdStep?.(holdDt)) { ctx.setPassState(); runSyncVel(ctx); }
  let u;
  // (a fluid with no swirl added need not know where it turns. And one that is put on after such a one, in the first moments of a visit, goes on without its swirl until the program for it is there: fluid-gl-first.js)
  const swirl = tuning.curl > 0 ? ctx.curlP : null;
  if (swirl) {
    u = prep2D(ctx, swirl, SIM_RES);
    gl.uniform1i(u.uVelocity, velFbo.read.attach(0));
    ctx.blitPiece(curlFbo.fbo, SIM_RES);
  }

  u = prep2D(ctx, ctx.vorticityP, SIM_RES);
  gl.uniform1i(u.uVelocity, velFbo.read.attach(0));
  gl.uniform1i(u.uCurl, curlFbo.attach(1));
  bindFuseFold(gl, u, 'uFoldSim', foldSimFbo, 2, fuse);
  gl.uniform1f(u.uCurlStrength, swirl ? tuning.curl : 0);
  const effVelSmooth = tuning.velSmooth > 1e-4
    ? Math.min(0.25, 1 - Math.pow(1 - Math.min(0.25, tuning.velSmooth), dt2D * 60.0))
    : 0;
  if (u.uVelSmooth != null) gl.uniform1f(u.uVelSmooth, effVelSmooth);
  gl.uniform1f(u.uDt, dt2D);
  blitSwap(ctx, velFbo, SIM_RES);
  if (!fuse) runSyncVel(ctx);

  u = prep2D(ctx, ctx.divP, SIM_RES);
  gl.uniform1i(u.uVelocity, velFbo.read.attach(0));
  ctx.blitPiece(divFbo.fbo, SIM_RES);

  if (!fuse) {
    u = prep2D(ctx, ctx.ensureClearP(), SIM_RES, false);
    gl.uniform1i(u.uPressure, pressureFbo.read.attach(0));
    gl.uniform1f(u.uValue, 0.8);
    blitSwap(ctx, pressureFbo, SIM_RES);
  }

  u = prep2D(ctx, ctx.pressureP, SIM_RES);
  gl.uniform1i(u.uDivergence, divFbo.attach(1));
  bindFuseFold(gl, u, 'uFoldSim', foldSimFbo, 2, fuse);
  const together = flag('fluid.roundsTogether') && pairsRounds(ctx.currentDomain) ? 2 : 1;
  for (let done = 0; done < S.pressureIters;) {
    const rounds = Math.min(together, S.pressureIters - done);
    if (u.uPrevScale != null) gl.uniform1f(u.uPrevScale, (fuse && done === 0) ? 0.8 : 1.0);
    if (u.uRounds != null) gl.uniform1i(u.uRounds, rounds);
    gl.uniform1i(u.uPressure, pressureFbo.read.attach(0));
    blitSwap(ctx, pressureFbo, SIM_RES);
    done += rounds;
  }

  const far = ctx.farPart?.() || null;
  if (far) ctx.setPassState();
  u = prep2D(ctx, ctx.gradSubP, SIM_RES);
  gl.uniform1f(u.uFarGain, far ? far.gain : 0);
  if (far) gl.uniform4f(u.uFarSteps, ...far.steps);
  gl.uniform1i(u.uFar, far ? far.fbo.attach(3) : 0);
  gl.uniform1i(u.uPressure, pressureFbo.read.attach(0));
  gl.uniform1i(u.uVelocity, velFbo.read.attach(1));
  bindFuseFold(gl, u, 'uFoldSim', foldSimFbo, 2, fuse);
  blitSwap(ctx, velFbo, SIM_RES);
  if (!fuse) runSyncVel(ctx);
  // ("Time + Color" with a time reversal: the jets of the copies that run backwards catch what those of the others blow, and the wind is what
  // the jets of both make together. fluid-turn-gl.js)
  ctx.windFbo = ctx.turnWind?.(!S.velOnly, !!far) || null;
  if (far) ctx.setPassState();
}

/** The flow carried along by itself, or by the wind. */
function advectFlow(ctx, tuning) {
  const { gl, velFbo, SIM_RES } = ctx;
  const u = prep2D(ctx, ctx.advectVelP, SIM_RES);
  gl.uniform1i(u.uVelocity, velFbo.read.attach(0));
  gl.uniform1i(u.uWind, ctx.windFbo ? ctx.windFbo.attach(2) : 0);
  bindFuseFold(gl, u, 'uFoldSim', ctx.foldSimFbo, 1, S.fuse);
  gl.uniform1f(u.uDt, S.dt2D);
  gl.uniform1f(u.uDissip, Math.pow(tuning.velFade, S.dt2D * 60.0));
  blitSwap(ctx, velFbo, SIM_RES);
  if (!S.fuse) runSyncVel(ctx);
}

function runDyeAdvectPass(ctx, prog, dyeReadTex, dyeHatTex, foldUnit, fuse, dt, dissip, seepRate, reachScaled, targetFbo, sharp = false) {
  const gl = ctx.gl;
  const u = prog.u;
  gl.useProgram(prog.prog);
  gl.uniform1i(u.uVelocity, ctx.carrier().attach(0));
  gl.uniform1i(u.uDye, dyeReadTex.attach(1));
  if (u.uSharp != null) gl.uniform1i(u.uSharp, sharp ? 1 : 0);
  if (dyeHatTex) gl.uniform1i(u.uDyeHat, dyeHatTex.attach(2));
  if (foldUnit >= 0) bindFuseFold(gl, u, 'uFoldDye', ctx.foldDyeFbo, foldUnit, fuse);
  else if (u.uFuseSync != null) gl.uniform1i(u.uFuseSync, fuse ? 1 : 0);
  gl.uniform1i(u.uRes, ctx.texSide(ctx.DYE_RES));
  ctx.setDomainModeUniforms(u);
  gl.uniform1f(u.uDt, dt);
  gl.uniform1f(u.uDissip, dissip);
  if (u.uSeepRate != null) {
    gl.uniform1f(u.uSeepRate, seepRate);
    gl.uniform1f(u.uSeepCap, ctx.seepCap);
    gl.uniform1i(u.uSeepReach, reachScaled);
  }
  if (u.uRows) ctx.blitRows(targetFbo, ctx.DYE_RES, u.uRows); else ctx.blitPiece(targetFbo, ctx.DYE_RES);
}

/** The ink, and what a hand has drawn that the film does not have yet; but not where the print stands (fluid-gl-film.js, turnStands). */
function advectDye(ctx) { if (!S.inkRests) carryDye(ctx); ctx.sinceInk += S.dt2D; if (!ctx.turnStands?.()) onStrokes(ctx, false, () => carryDye(ctx)); }
/** The ink carried along by the flow, or the wind, and seeping: in one pass that reads it sharp (semilag), or there and back with what the plain reading lost put back (maccormack). */
function carryDye(ctx) {
  const { gl, dyeFbo, dyeTmpFbo, DYE_RES } = ctx, { dt2D, dyeOnly, fuse } = S;
  const dissip = Math.pow(ctx.dyeFade, dt2D * 60.0);
  const semilag = dyeOnly || S.dyeAdvect === 'semilag';
  const seep = (!dyeOnly && ctx.seepRate > 0 && ctx.seepCap > 0) ? (1.0 - Math.pow(1.0 - ctx.seepRate, dt2D * 60.0)) : 0.0;
  const reachScaled = Math.max(1, Math.round((ctx.seepReach * DYE_RES) / 512));
  // (that of a piece that a closed figure wears by the flow at the middle of its way. The others are asked for where they are drawn with alone: one that the first picture did not wait for comes by that, fluid-gl-compile.js, askOwed)
  const worn = wornPrograms(ctx);

  runDyeAdvectPass(
    ctx, worn?.carry ?? ctx.advectDyeP, dyeFbo.read, null, 2, fuse, dyeOnly ? 0.0 : dt2D,
    semilag ? dissip : 1.0,
    (semilag && fuse) ? seep : 0.0,
    reachScaled, !semilag && fuse ? dyeTmpFbo.fbo : dyeFbo.write.fbo, semilag
  );
  if (!semilag) {
    const mend = (worn && ctx.lateProgram('ink.mend')) || ctx.macCormackDyeP;
    if (fuse) runDyeAdvectPass(ctx, mend, dyeFbo.read, dyeTmpFbo, 3, true, dt2D, dissip, seep, reachScaled, dyeFbo.write.fbo);
    else {
      runSyncDye(ctx, dyeFbo.write, dyeTmpFbo);
      runDyeAdvectPass(ctx, mend, dyeFbo.read, dyeTmpFbo, -1, false, dt2D, dissip, 0.0, reachScaled, dyeFbo.write.fbo);
    }
  }
  dyeFbo.swap();

  if (!fuse && seep > 0) {
    const u = prep2D(ctx, ctx.ensureSeepDyeP(), DYE_RES);
    gl.uniform1i(u.uDye, dyeFbo.read.attach(0));
    bindFuseFold(gl, u, 'uFoldDye', ctx.foldDyeFbo, 1, false);
    gl.uniform1i(u.uMode, S.mode);
    gl.uniform1f(u.uRate, seep);
    gl.uniform1f(u.uCap, ctx.seepCap);
    gl.uniform1i(u.uReach, reachScaled);
    blitSwap(ctx, dyeFbo, DYE_RES);
  }

  if (!fuse) runSyncDye(ctx);
}

function stepSparks(ctx, stepOpts) {
  const sparkDt = (stepOpts && Number.isFinite(stepOpts.sparkDt)) ? stepOpts.sparkDt : S.dt2D;
  if (S.tierNow < 2) ctx.sparks.step(sparkDt);
  else ctx.sparks.leave(sparkDt);
}

function stepCusps(ctx) {
  const { cuspGL, dyeFbo } = ctx;
  plan.cuspStep(ctx.dev, S, S);
  cuspGL.step(S.dt2D, ctx.carrier(), dyeFbo.read, ctx.DYE_RES, {
    useFuse: S.fuse,
    pressureIters: S.multiCuspIters,
    dyeAdvect: S.cuspAdvect,
    pacing: S.cuspPacing,
  });
  ctx.setVp(0, 0);
  ctx.setLastWritten((typeof cuspGL.lastWrittenFbo === 'function' && cuspGL.lastWrittenFbo()) || dyeFbo.read.fbo, ctx.simIsFloat);
}

/** One step of a flat or a hyperbolic piece. */
function stepTwoDFrame(ctx, dt, stepOpts) {
  if (!ctx.ensure2DResources()) return false;
  ctx.setPassState();
  const { perfHooks } = ctx, clock = stepOpts?.stepClock;
  S.stepOpts = stepOpts;
  S.mode = ctx.modeOfDomain(ctx.currentDomain);
  readMotion(ctx, stepOpts);
  if (S.putsOff && !S.forceStep && (ctx.surrogate2DTick++ & 1) === 1) {
    sitOut(ctx, dt, stepOpts);
  } else {
    readFrame(ctx, dt, stepOpts);
    readCusps(ctx, stepOpts);
    ctx.mark2DFbosDirty?.();
    if (ctx.splatQueue.length > 0) laySplats(ctx);
    const tuning = resolveViscosityTuning({ velFade: ctx.velFade, curl: ctx.curlStrength, viscosity: ctx.viscosity, simRes: ctx.SIM_RES });
    if (!S.dyeOnly) {
      if (perfHooks) perfHooks.startSpan(ctx.spanPressure);
      try {
        solveFlow(ctx, stepOpts, tuning);
      } finally {
        if (perfHooks) perfHooks.endSpan(ctx.spanPressure, ctx.finishFluidGl);
      }
    }

    if (perfHooks) perfHooks.startSpan(ctx.spanAdvect);
    try {
      if (!S.dyeOnly) advectFlow(ctx, tuning);
      if (!S.flowOnly) advectDye(ctx);
      // ("Time + Color" with a time reversal: the ink as it is now is kept for the film. fluid-turn-gl.js)
      if (!S.velOnly && ctx.turnInk) { ctx.turnInk(!S.flowOnly); ctx.setPassState(); }
      // The predictor and corrector together advance the dye once.
      if (clock && !S.dyeOnly && S.dt2D > 0) {
        clock.ms += S.dt2D * 1000;
        clock.steps++;
      }
      if (!S.flowOnly) {
        if (!S.velOnly) stepSparks(ctx, stepOpts);
        if (S.cuspsOn) stepCusps(ctx);
        if (S.mode === 0) stepHypWindow(ctx, clock, S);
        else stepFlatWindow(ctx, clock, S);
      }
    } finally {
      if (perfHooks) perfHooks.endSpan(ctx.spanAdvect, ctx.finishFluidGl);
    }
  }
  ctx.decayEnergy(dt);
  ctx.stepCount++;
  return true;
}

// ---- a frame

/** What the call says of the frame, for every step of it. */
function beginFrame(ctx, stepOpts) {
  S.isPlaying = !!(stepOpts && stepOpts.playing);
  S.isPainting = !!(stepOpts && stepOpts.painting);
  S.playOrPaint = S.isPlaying || S.isPainting;
  S.surrogateOn = flag('fluid.motionSurrogate') !== false;
  S.mAlpha = S.surrogateOn && !S.playOrPaint && stepOpts && Number.isFinite(stepOpts.motionAlpha)
    ? Math.max(0, Math.min(1, stepOpts.motionAlpha))
    : 0;
  S.tierNow = stepOpts && Number.isFinite(stepOpts.tier) ? Math.max(0, Math.round(stepOpts.tier)) : 0;
  S.forceStep = !!(stepOpts && stepOpts.forceStep);
  S.dyeOnly = !!(stepOpts && stepOpts.dyeOnly !== undefined ? stepOpts.dyeOnly : ctx.dyeOnly);
  S.flowOnly = !!(stepOpts && stepOpts.flowOnly) && !S.dyeOnly;
  S.surrogateSkipped = false;
  if (stepOpts && typeof stepOpts.dyeOnly === 'boolean') ctx.dyeOnly = stepOpts.dyeOnly;
}

/** A frame whose splats push too hard for one step: `nSub` steps of a part of its time, the ink carried with the last. */
function stepInParts(ctx, dt, stepOpts, nSub) {
  const { splatQueue } = ctx, origQueue = splatQueue.slice();
  const refill = (list) => { splatQueue.length = 0; for (let i = 0; i < list.length; i++) splatQueue.push(list[i]); };
  const subDt = dt / nSub, subScale = 1 / nSub;
  const totalStepDt = Math.min(1 / 20, dt + ctx.surrogate2DAccumDt);
  const iters = stepOpts && Number.isFinite(stepOpts.pressureIters)
    ? { pressureIters: Math.min(stepOpts.pressureIters, Math.max(4, Math.ceil(stepOpts.pressureIters * 0.6))) }
    : { pressureSubstepScale: 0.6 };
  const velocityOpts = { ...stepOpts, ...iters, velOnlySubstep: true, fullDt: dt };
  const finalOpts = { ...stepOpts, ...iters, velOnlySubstep: false, holdDt: totalStepDt, sparkDt: totalStepDt, frameDt: dt };
  let ok = false;
  for (let sub = 0; sub < nSub; sub++) {
    ctx.simTime += subDt;
    const final = sub === nSub - 1;
    refill(buildSubstepSplatQueue(origQueue, subScale, final));
    if (sub > 0) S.forceStep = true;
    S.surrogateSkipped = false;
    const stepped = stepTwoDFrame(ctx, subDt, final ? finalOpts : velocityOpts);
    if (stepped) ok = true;
    // (nothing was stepped, or the whole grid sat the frame out: what waited waits on)
    if (stepped ? S.surrogateSkipped : sub === 0) { refill(origQueue); break; }
  }
  return ok;
}

export function stepFluidFrame(ctx, dtSec = 1 / 60, stepOpts = null) {
  if (!ctx.ready || ctx.lost || !ctx.active || !ctx.currentDomain) return false;
  ctx.gpuMonitor.beginGpuFrameCounters();
  ctx.updateMovingTouchState(stepOpts);
  if (!(stepOpts && stepOpts.seeding)) ctx.updateGpuHot();
  ctx.updateDrs(stepOpts);
  const dt = Math.max(1 / 240, Math.min(1 / 20, Number.isFinite(dtSec) ? dtSec : 1 / 60));
  ctx.updateLongFrames(dt, stepOpts);
  beginFrame(ctx, stepOpts);
  ctx.readUnseen();
  S.inkRests = ctx.inkRests();
  ctx.lastStepDt = dt;

  const isSphere = ctx.currentDomain.kind === 'S';
  const nSub = (!isSphere && !S.dyeOnly) ? fluidSubstepsForQueue(ctx.splatQueue, ctx.currentDomain, dt) : 1;
  let ok;
  if (nSub > 1) ok = stepInParts(ctx, dt, stepOpts, nSub);
  else {
    ctx.simTime += dt;
    ok = isSphere ? stepSphereFrame(ctx, dt, stepOpts, S) : stepTwoDFrame(ctx, dt, stepOpts);
  }
  ctx.gpuMonitor.snapshot(false);
  return ok;
}
