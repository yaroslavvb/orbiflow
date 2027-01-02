// The proof of src/plan-fluid-step.js (lane B of the levers' wave): every lever against its old lines
// (./legacy/plan-fluid-step.mjs, git's src/fluid-gl-step.js at df5c945) on every cell of its grid, and the watch on what
// it reads. The steps: the head of tools/lib/plan-proof.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as plan from '../src/plan-fluid-step.js';
import { stepFluidFrame } from '../src/fluid-gl-step.js';
import * as legacy from './legacy/plan-fluid-step.mjs';
import { DEVICE_ROWS } from '../src/device-profile.js';
import { proveLevers, freeOf } from '../tools/lib/plan-proof.mjs';
import { ONE_SQUARE } from './_fluid-card.js';

// The spoilings of the plan that change nothing (node tools/plan-mutate.mjs src/plan-fluid-step.js), each by its id,
// with the reason. Each is an oddity of the old lines too, and the lever's `odd` says so.
export const CHANGES_NOTHING = {
  // sphereChild: the count that stands for a knob that gave none.
  'sphereChild: 10 -> 11 #1': 'the 10 of 700 is under Math.min(…, x) with x at most 8 (4, 5, 6 or 8): 9, 10 and 11 all give x',
  'sphereChild: 10 -> 9 #1': 'the 10 of 700 is under Math.min(…, x) with x at most 8 (4, 5, 6 or 8): 9, 10 and 11 all give x',
  // motionGatesNext: the px60 of a call that gave none.
  'motionGatesNext: 0 -> 1 #2': 'px60 is 0 only where hasPx60 is false, and there 758 is true by !hasPx60 before px60 is read (760 is not reached)',
  'motionGatesNext: 0 -> (-1) #2': 'px60 is 0 only where hasPx60 is false, and there 758 is true by !hasPx60 before px60 is read (760 is not reached)',
  // parentStep: two caps that a later or an earlier one makes again, and the count that stands for no knob.
  'parentStep: \'mobile_low\' -> \'mobile_low~\' #1': 'where 806 caps a phone at level 2 or more, capIters lets it through only with no count in the call, and then 809 caps a mobile_low phone at 3 itself: 806 giving it 4 changes nothing',
  'parentStep: 3 -> 4 #1': 'where 806 caps a phone at level 2 or more, capIters lets it through only with no count in the call, and then 809 caps a mobile_low phone at 3 itself: 806 giving it 4 changes nothing',
  'parentStep: 6 -> 7 #3': 'tabletWideUhpShut asks tablet_high and an open shutter, and there 819 has already capped the count at 6 through capIters, under the same test: a cap of 7 at 823 changes nothing',
  'parentStep: 10 -> 11 #3': 'the 10 of 831 is under Math.min(…, x) with x 4, 6 or 8: 9, 10 and 11 all give x',
  'parentStep: 10 -> 9 #3': 'the 10 of 831 is under Math.min(…, x) with x 4, 6 or 8: 9, 10 and 11 all give x',
  // cuspStep: a cap that the line before has already made.
  'cuspStep: 4 -> 5 #2': '1068 is reached only where no cusp is zoomed into, and there 1066 has cut a touch device to 4 at most: a cap of 5 changes nothing (a cap of 3 does)',
};

// The engine's knobs as the old lines ask them (`ctx.readKnob(name)`): the cell's answer, under the name the plan has
// for it in s.
const KNOB_NAMES = { 'fluid.pressureIters': 'pressureItersKnob', 'fluid.dyeAdvect': 'dyeAdvectKnob', 'fluid.stepRate': 'stepRateKnob' };
const readKnobOf = (s) => (name) => (name in KNOB_NAMES ? s[KNOB_NAMES[name]] : undefined);

const wayOf = (stepOpts, knob, ctx) => stepOpts?.dyeAdvect || (knob?.isForced ? ctx.readKnob('fluid.dyeAdvect') : 'semilag');

proveLevers(test, {
  plan,
  legacy: {
    ...legacy,
    // (and one thing more since Thu 31 Dec 2026: whether the grid sits out every second step of a fast swipe. At BASE it did in all of them;
    //  now a phone and a weak card do from level 2 on)
    motionGatesNext(cell) {
      const was = legacy.motionGatesNext(cell), weak = cell.isPhone || ['mobile_mid', 'mobile_low', 'desktop_igpu'].includes(cell.gpuClassNow);
      return { ...was, putsOff: was.swipeSurrogateActive && (!weak || cell.tierNow > 1) };
    },
    // (and how the ink is carried, since the same day: in the one pass that reads it sharp, in every state and on every device, but where the call or a forced knob names a way)
    parentStep(cell) {
      const way = wayOf(cell.stepOpts, cell.kdAdv2D, cell.ctx) === 'semilag' ? 'semilag' : 'maccormack';
      return { ...legacy.parentStep(cell), dyeAdvect: way, childDyeAdvect: way };
    },
    sphereAdvect: (cell) => wayOf(cell.stepOpts, cell.kdAdvS, cell.ctx),
    hypChildHalfCadence() {
      // Visible hyperbolic zoom child steps at display cadence without hot/swipe half-cadence skips.
      return false;
    },
  },
  planFile: new URL('../src/plan-fluid-step.js', import.meta.url),
  legacyFile: new URL('./legacy/plan-fluid-step.mjs', import.meta.url),
  free: {
    // The old lines read the engine's record (`ctx.gpuHot`): its fields are the cell's facts under their own names.
    sphereStep: (dev, s) => ({ ...freeOf(dev, s), ctx: s }),
    // ... and the sphere's (`sg.simFaceRes`) likewise.
    sphereKnobIters: (dev, s) => ({ ...freeOf(dev, s), ctx: s, sg: s }),
    sphereAdvect: (dev, s) => ({ ...freeOf(dev, s), ctx: { ...s, readKnob: readKnobOf(s) }, sg: s }),
    // (the zoom window's `sphereZoomGL.dyeRes` likewise)
    sphereChild: (dev, s) => ({ ...freeOf(dev, s), ctx: s, sphereZoomGL: s }),
    // The latch lives on the engine's record: a record of its own for each cell, holding the cell's last answer. The
    // flag answers as the engine's flags do.
    motionGatesNext: (dev, s) => ({
      ...freeOf(dev, s),
      ctx: { fastTouchDragActive: s.fastTouchDragActive },
      flag: (name) => (name === 'fluid.swipeSurrogate' ? s.fluidSwipeSurrogate : undefined),
    }),
    parentStep: (dev, s) => ({ ...freeOf(dev, s), ctx: { ...s, readKnob: readKnobOf(s) } }),
    sparksOn: (dev, s) => ({ ...freeOf(dev, s), sparks: { isOk: () => s.sparksOk } }),
    hypChildHalfCadence: (dev, s) => ({ ...freeOf(dev, s), ctx: s }),
    hypChildIters: (dev, s) => ({ ...freeOf(dev, s), ctx: s }),
    hypChildAdvect: (dev, s) => ({ ...freeOf(dev, s), ctx: s, hypZoomGL: s }),
  },
});

test('zoom cadence levers keep visible zoomed children stepping during gpuHot Play/Paint and swipe surrogates', () => {
  for (const s of [
    { gpuHot: true, playOrPaint: false, mAlpha: 0.8, hypMustStep: false, swipeSurrogateActive: false, lastShut: { taps: 4, open: 1 }, stepCount: 1 },
    { gpuHot: false, playOrPaint: false, mAlpha: 0.8, hypMustStep: false, swipeSurrogateActive: true, lastShut: null, stepCount: 2 },
  ]) {
    assert.equal(plan.hypChildHalfCadence(null, s), false, 'hypChildHalfCadence never skips visible child');
  }
});

/** A ball and its window as the engine's step sees them (fluid-gl-sphere-step.js); `over`: what of the record is another. */
const sphereCtx = (sg, sphereZoomGL, over = {}) => ({
  ready: true, lost: false, active: true,
  currentDomain: { kind: 'S', key: '532' },
  gpuMonitor: { beginGpuFrameCounters() {}, snapshot() {} },
  updateMovingTouchState() {}, updateGpuHot() {}, updateDrs() {}, updateLongFrames() {},
  readUnseen() {}, inkRests: () => false,
  ensureSphereGL: () => sg,
  sphereZoomGL,
  lastViewS: { suppress: true, synced: true },
  prevRenderInfo: { domainSeq: 1, childActive: true, childBlend: 0.75 },
  lastShut: { taps: 3, open: 1.5 },
  devGl: { gpuClass: 'desktop_high', isPhone: false, isTouch: false },
  dev: { gpuClass: 'desktop_high', isPhone: false, isTouch: false },
  readKnob: () => undefined,
  readCuspCadence: () => 'full',
  splatQueue: [], pendingTransitions: [],
  setVp() {}, setLastWritten() {}, wake() {}, decayEnergy() {},
  stepCount: 1, simTime: 0, multiscale: false,
  gpuHot: false, PRESSURE_ITERS: 12,
  velFade: 0.985, dyeFade: 0.9975, curlStrength: 28, viscosity: 0, seepRate: 0, seepCap: 0, seepReach: 0,
  ...over,
});

test('stepSphereFrame avoids stale lastViewS.suppress lock and tracks effectiveBlendWeight < 0.5', () => {
  const childCalls = [];
  let parentCalls = 0;
  let effBlend = 0.75;
  const sg = {
    isReady: () => true,
    simFaceRes: 128,
    dyeFaceRes: 512,
    dyeTex: () => ({}),
    velTex: () => ({}),
    lastWrittenFbo: () => null,
    isFloat: true,
    step: (opts) => { parentCalls++; if (opts?.stepClock) opts.stepClock.steps++; return true; },
  };
  const sphereZoomGL = {
    isActive: () => true,
    isSuppressed: () => false,
    isShutFaded: () => false,
    blendWeight: () => 1.0,
    effectiveBlendWeight: () => effBlend,
    needsStep: () => false,
    dyeRes: 512,
    step: (opts) => { childCalls.push(opts); return !opts.suppress; },
  };
  const ctx = sphereCtx(sg, sphereZoomGL);

  // 1. Stale lastViewS.suppress from previous frame must not re-arm step({ suppress: true }) once composite cleared it.
  const clock1 = { ms: 0, steps: 0, childMs: 0, childSteps: 0 };
  stepFluidFrame(ctx, 1 / 60, { stepClock: clock1, motionAlpha: 0.35 });
  assert.equal(childCalls.length, 1);
  assert.equal(childCalls[0].suppress, undefined);
  assert.equal(clock1.childSteps, 1, 'child steps when !isSuppressed() and !isShutFaded() despite stale lastViewS.suppress');

  // 2. When shutter fade keeps effectiveBlendWeight() < 0.50 (parent >50% visible), parent steps every frame.
  effBlend = 0.45;
  parentCalls = 0;
  for (let i = 0; i < 4; i++) {
    const clock = { ms: 0, steps: 0, childMs: 0, childSteps: 0 };
    stepFluidFrame(ctx, 1 / 60, { stepClock: clock, motionAlpha: 0.30 });
    assert.equal(clock.steps, 1, `parent steps on frame ${i} while effectiveBlendWeight < 0.5`);
    assert.equal(clock.childSteps, 1, `child steps on frame ${i}`);
  }
  assert.equal(parentCalls, 4);
});

/**
 * What the ball's cube and its window are asked for in two seconds: `frames`, how long each picture stands, in sixtieths of a second, round and round; `cover`, how much of the window is seen (0: there is none); `comes`, for how
 * many frames it stands, is gone, and stands again. `kept`: of which of its steps the cube is told that it may not be put off.
 */
const film = { flow() {}, keep() {} };
function twoSecondsOf(frames, { filmed, dev, cover = 1, hot = false, comes = 0, multiscale = false }) {
  const steps = [], windows = [], kept = [];
  let time = 0;
  const sg = { isReady: () => true, simFaceRes: 160, dyeFaceRes: 768, velTex: () => ({}), dyeTex: () => ({}), step: (o) => { steps.push({ ...o, dyeAdvect: undefined, stepClock: undefined, forceStep: undefined, splats: (o.splats || []).map((x) => x.n) }); kept.push(!!o.forceStep); return true; } };
  const sphereZoomGL = { isActive: () => cover > 0, blendWeight: () => cover, effectiveBlendWeight: () => cover, dyeRes: 1280, step: (o) => { windows.push(o); return true; }, applySplatBatch: () => true };
  const ctx = sphereCtx(sg, sphereZoomGL, { lastShut: null, lastViewS: null, dev, devGl: dev, gpuHot: hot, multiscale, ballFilmed: () => filmed, ballFilm: film });
  for (let i = 0; time < 2 - 1e-9; i++) {
    const dt = frames[i % frames.length] / 60;
    if (comes) cover = Math.floor(i / comes) % 2 ? 0 : 1;
    for (let k = 0; k < 6; k++) ctx.splatQueue.push({ kind: 'S', n: 6 * i + k });
    stepFluidFrame(ctx, dt, { tier: 1 });
    time += dt;
  }
  return { steps, windows, kept, frames: Math.round(time * 60), time };
}
// (Telemetry of Mon 28 Dec 2026, 15:25 to 15:41: 2∗2, stereographic at 1.52, on his laptop. The window of finer ink has a quarter of that picture whole, and beside it the ball's own ink stood still in every second picture, or in four of five while the card was late)
test('under its window of finer ink a ball takes in every frame the very step that it takes without one, on every device, with a film and without, on a late card too, and so does the window', () => {
  const DEVICES = [['a laptop', { gpuClass: 'desktop_high', isPhone: false, isTouch: false }], ['an iPad', { gpuClass: 'tablet_high', isPhone: false, isTouch: true }], ['a phone', { gpuClass: 'mobile_mid', isPhone: true, isTouch: true }], ['a small computer', { gpuClass: 'desktop_igpu', isPhone: false, isTouch: false }]];
  // (a picture a refresh at 60 a second; 30 and 20 a second; a card that is late in every second picture; a late one now and then)
  for (const frames of [[1], [2], [3], [2, 1], [1, 1, 2, 1, 1]]) for (const [who, dev] of DEVICES) for (const filmed of [false, true]) for (const hot of [false, true]) {
    const at = `${who}, pictures of ${frames.join(', ')} sixtieths${filmed ? ', on film' : ''}${hot ? ', a late card' : ''}`, bare = twoSecondsOf(frames, { filmed, dev, hot, cover: 0 });
    assert.ok(bare.steps.every((x, i) => Math.abs(x.dt - frames[i % frames.length] / 60) < 1e-9), `${at}: a step to each picture, as long as that stands`);
    for (const how of [{ cover: 0.3 }, { cover: 1 }, { cover: 1, multiscale: true }, { comes: 1 }, { comes: 5 }]) {
      const under = twoSecondsOf(frames, { filmed, dev, hot, ...how });
      assert.deepEqual(under.steps, bare.steps, `${at}, ${JSON.stringify(how)}: the ball`);
      if (!how.comes) assert.deepEqual(under.windows.map((x) => x.dt), bare.steps.map((x) => x.dt), `${at}, ${JSON.stringify(how)}: the window`);
      // (a card at a lower level puts off every second step of a ball, fluid-sphere-step.js)
      if (!how.comes) assert.ok(under.kept.every(Boolean) && (filmed || !bare.kept.some(Boolean)), `${at}, ${JSON.stringify(how)}: under the window no step of the ball is put off`);
    }
  }
});
// (how that ink is carried is not among the above: under a window an iPad does it in the one pass, and so does a card that is late)
test('sphereStep: under a window the ball\'s ink is carried in one pass on a tablet and on a late card, unless the call says how', () => {
  for (const { id, view } of DEVICE_ROWS) for (const childCoveredS of [false, true]) for (const gpuHot of [false, true]) for (const stepOpts of [null, { dyeAdvect: 'maccormack' }]) {
    const tablet = !view.isPhone && (view.isTouch || view.gpuClass === 'tablet_high'), out = plan.sphereStep(view, { childCoveredS, gpuHot, stepOpts, kAdvS: 'maccormack' }, {});
    assert.deepEqual(out, { tabletTouchS: tablet, parentAdvS: childCoveredS && (tablet || gpuHot) && !stepOpts ? 'semilag' : 'maccormack' }, `${id}, ${childCoveredS}, ${gpuHot}, ${JSON.stringify(stepOpts)}`);
  }
});

test('stepTwoDFrame steps visible zoomed child on every swipeSurrogate tick with per-frame dt', () => {
  const mkDbl = () => ({ read: { attach: () => 0, fbo: {} }, write: { fbo: {} }, swap() {} });
  const prog = { prog: {}, u: { uRes: 0, uMode: 0, uFoldSim: 0, uFoldDye: 0, uVelocity: 0, uDye: 0, uDiv: 0, uDivergence: 0, uPressure: 0, uCurl: 0, uCurlStrength: 0, uVelSmooth: 0, uPrevScale: 0, uValue: 0, uDt: 0, uDissip: 0, uRate: 0, uCap: 0, uReach: 0, uVel: 0, uDyeSrc: 0, uDyeTmp: 0, uSeepRate: 0, uSeepCap: 0, uSeepReach: 0, uHasFold: 0, uUseFold: 0 } };
  const childDts = [];
  const hypZoomGL = {
    isActive: () => true,
    needsStep: () => false,
    dyeRes: 512,
    lastWrittenFbo: () => ({}),
    step: (opts) => { childDts.push(opts.dt); return true; },
  };
  const ctx = {
    ready: true, lost: false, active: true,
    currentDomain: { kind: 'H', key: '*2223', walls: [] },
    gpuMonitor: { beginGpuFrameCounters() {}, snapshot() {} },
    updateMovingTouchState() {}, updateGpuHot() {}, updateDrs() {}, updateLongFrames() {},
    readUnseen() {}, inkRests: () => false,
    ensure2DResources: () => true,
    modeOfDomain: () => 0,
    setPassState() {},
    setDomainModeUniforms() {},
    blit() {}, ...ONE_SQUARE,
    gl: { useProgram() {}, uniform1i() {}, uniform1f() {}, activeTexture() {}, bindTexture() {} },
    velFbo: mkDbl(), dyeFbo: mkDbl(), pressureFbo: mkDbl(),
    divFbo: { attach: () => 0, fbo: {} }, curlFbo: { attach: () => 0, fbo: {} },
    foldSimFbo: { attach: () => 0 }, foldDyeFbo: { attach: () => 0 }, dyeTmpFbo: { attach: () => 0, fbo: {} },
    divP: prog, curlP: prog, vorticityP: prog, pressureP: prog, gradSubP: prog,
    advectVelP: prog, advectDyeP: prog, macCormackDyeP: prog,
    syncVelP: prog, syncDyeP: prog,
    ensureClearP: () => prog, ensureSyncDyeP: () => prog, ensureSeepDyeP: () => prog,
    sparks: { step() {}, leave() {} },
    hypZoomGL, zoomGL: null, cuspGL: null, cuspState: null,
    dev: { gpuClass: 'mobile_mid', isPhone: true, isTouch: true },
    devGl: { gpuClass: 'mobile_mid', isPhone: true, isTouch: true },
    readKnob: () => undefined,
    readCuspCadence: () => 'full',
    splatQueue: [], pendingTransitions: [],
    setVp() {}, setLastWritten() {}, wake() {}, decayEnergy() {},
    SIM_RES: 128, DYE_RES: 256, BASE_SIM_RES: 128, PRESSURE_ITERS: 10, simIsFloat: true, jetRadius: 0.04,
    stepCount: 0, surrogate2DTick: 1, surrogate2DAccumDt: 0, surrogateChildStepped: false, skippedHypChildDt: 0,
    simTime: 0, multiscale: false, gpuHot: false, swipeSurrogateFrames: 0, fastTouchDragActive: true,
    lastHypEffBlend: 0.9, lastShut: null, lastRenderChart: 'disc', lastCanvasW: 443, lastCanvasH: 771,
    velFade: 0.985, dyeFade: 0.9975, curlStrength: 28, viscosity: 0, seepRate: 0, seepCap: 0, seepReach: 0,
    carrier: () => ctx.velFbo.read,
  };

  const dt = 1 / 60;
  const oddClock = { ms: 0, steps: 0, childMs: 0, childSteps: 0 };
  const evenClock = { ms: 0, steps: 0, childMs: 0, childSteps: 0 };
  const opts = { tier: 2, motionAlpha: 0.7, movingTouch: true, swipeFast: true, px60: 10 };
  stepFluidFrame(ctx, dt, { ...opts, stepClock: oddClock });
  stepFluidFrame(ctx, dt, { ...opts, stepClock: evenClock });
  assert.equal(oddClock.steps, 0, 'odd surrogate tick skips full parent 2D grid');
  assert.equal(oddClock.childSteps, 1, 'odd surrogate tick steps active zoomed child');
  assert.equal(evenClock.steps, 1, 'even surrogate tick steps parent 2D grid');
  assert.equal(evenClock.childSteps, 1, 'even surrogate tick steps active zoomed child');
  assert.equal(childDts.length, 2);
  assert.ok(Math.abs(childDts[0] - dt) < 1e-6 && Math.abs(childDts[1] - dt) < 1e-6, 'child takes single-frame dt on both odd and even ticks');

  // (at the levels above, the grid goes on with its window: until Thu 31 Dec 2026 a phone's stood in every second picture of a fast swipe from the full level on)
  for (const tier of [0, 1]) for (let i = 0; i < 4; i++) {
    const clock = { ms: 0, steps: 0, childMs: 0, childSteps: 0 };
    stepFluidFrame(ctx, dt, { ...opts, tier, stepClock: clock });
    assert.deepEqual([clock.steps, clock.childSteps], [1, 1], `level ${tier}, picture ${i}`);
    assert.ok(Math.abs(clock.ms - 1000 * dt) < 1e-6, `level ${tier}, picture ${i}: a picture's own time`);
  }
});
