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
  // sphereAdvect: the face of a sphere that says none.
  'sphereAdvect: 512 -> 511 #1': 'the 512 stands where the sphere says no dye face, and 511, 512 and 513 are all under 768',
  'sphereAdvect: 512 -> 513 #1': 'the 512 stands where the sphere says no dye face, and 511, 512 and 513 are all under 768',
  'sphereAdvect: || -> ?? #2': 'the two part only where the face is 0 or NaN (a falsy number that is not null): 0 and NaN are under 768, as 512 is, so both give the knob',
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

proveLevers(test, {
  plan,
  legacy: {
    ...legacy,
    sphereStep(cell) {
      // Under its window a ball's flow goes on in every frame since Fri 25 Dec 2026, and its ink in every second one: the old lines say only how that is carried.
      const { childCoveredS, forceStep, waitedS, dt, kItersS, ctx } = cell, old = legacy.sphereStep(cell);
      if (!childCoveredS) return { ...old, parentSphereDt: dt + waitedS };
      const waits = ctx.gpuHot ? waitedS + 2 * dt <= 1 / 12 + 1e-9 : waitedS === 0 && dt <= 1 / 24;
      return { ...old, runParentSphereStep: forceStep || !waits, parentSphereIters: kItersS, parentSphereDt: dt + waitedS };
    },
    sphereChildStagger(cell) {
      // Play and Paint keep the zoomed sphere child stepping at display cadence even when gpuHot is true.
      return legacy.sphereChildStagger({ ...cell, ctx: { ...cell, gpuHot: false } });
    },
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
    sphereChildStagger: (dev, s) => ({ ...freeOf(dev, s), ctx: s }),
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

// A ball under its zoom window. "Time + Color" with a time reversal keeps a film of the whole ball (his note of Tue 22 Dec 2026, 20:23, on 432: "it
// says only the sources follow the tab reversal, so it failed to solve it"), and until Fri 25 Dec 2026 a ball without one took one step in 2, 4 or 6
// there, and laid that one frame's jets alone: 150 packets of 600 a second on a laptop. The window's ink goes by that flow, and it was dim.
const CELLS = [undefined, 3, 6, 14].flatMap((kItersS) => [null, { dyeAdvect: 'maccormack' }].flatMap((stepOpts) => [false, true].flatMap((gpuHot) => [false, true].flatMap((forceStep) => [1 / 240, 1 / 60, 1 / 30, 1 / 24, 1 / 20].flatMap((dt) => [0, 1 / 60, 3 / 60, 4 / 60, 1 / 24].map((waitedS) => (
  { kItersS, stepOpts, gpuHot, forceStep, dt, waitedS, kAdvS: 'maccormack' })))))));
test('sphereStep under a window: the ink sits out one short frame at most, and has the time of both in the next; on a late card, unless it is on film, as many as a step can carry', () => {
  for (const { id, view } of DEVICE_ROWS) for (const cell of CELLS) for (const childCoveredS of [false, true]) for (const filmed of [false, true]) {
    const at = `${id}, ${JSON.stringify(cell)}, ${childCoveredS ? 'under' : 'without'} a window, ${filmed ? 'on film' : 'on no film'}`, out = plan.sphereStep(view, { ...cell, childCoveredS, filmed }, {});
    const { dt, waitedS, kItersS } = cell, late = cell.gpuHot && childCoveredS && !filmed, tablet = !view.isPhone && (view.isTouch || view.gpuClass === 'tablet_high');
    // (one more frame of waiting would be longer than a step carries: a twelfth of a second)
    const full = waitedS + 2 * dt > 1 / 12 + 1e-9;
    assert.equal(out.runParentSphereStep, !childCoveredS || cell.forceStep || full || (!late && waitedS > 0), at);
    assert.equal(out.parentSphereDt, dt + waitedS, at);
    assert.equal(out.parentSphereIters, kItersS, `${at}: home's pressure`);
    assert.equal(out.parentAdvS, childCoveredS && (tablet || cell.gpuHot) && !cell.stepOpts ? 'semilag' : 'maccormack', at);
    assert.deepEqual([out.tabletTouchS, out.tabletSphereCadence], [tablet, tablet && childCoveredS], at);
  }
});

test('zoom cadence levers keep visible zoomed children stepping during gpuHot Play/Paint and swipe surrogates', () => {
  assert.equal(plan.sphereChildStagger(null, {
    sphereChildDeep: true, runParentSphereStep: true, forceStep: false, playOrPaint: true, sphereMustStep: false, stepCount: 6, gpuHot: true,
  }), false, 'sphereChildStagger never skips during Play/Paint even when gpuHot');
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
  ensureSphereGL: () => sg,
  sphereZoomGL,
  lastViewS: { suppress: true, synced: true },
  prevRenderInfo: { domainSeq: 1, childActive: true, childBlend: 0.75 },
  lastShut: { taps: 3, open: 1.5 },
  devGl: { gpuClass: 'desktop_high', isPhone: false, isTouch: false },
  dev: { gpuClass: 'desktop_high', isPhone: false, isTouch: false },
  readKnob: () => undefined,
  readCuspCadence: () => 'full',
  splatQueue: [], pendingParentSphereSplats: [], pendingTransitions: [],
  setVp() {}, setLastWritten() {}, wake() {}, decayEnergy() {},
  stepCount: 1, skippedSphereDt: 0, skippedSphereChildDt: 0, simTime: 0, multiscale: false,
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

// What the jets give a ball under its window in two seconds, and what comes to its cube: `frames`, how long each picture stands, in
// sixtieths of a second, round and round; `comes`, for how many frames the window stands, is gone, and stands again.
function twoSecondsUnderWindow(frames, { filmed, dev, cover = 1, hot = false, comes = 0 }) {
  const steps = [];
  let old = 0, oldest = 0, given = 0, time = 0;               // (how old the cube is as a picture is drawn, and at the most)
  const sg = { isReady: () => true, simFaceRes: 160, dyeFaceRes: 768, step: (o) => { steps.push({ dt: o.dt, ink: o.inkDt, laid: (o.splats || []).map((x) => x.n), forced: o.forceStep, film: o.film, iters: o.pressureIters }); return true; } };
  const sphereZoomGL = { isActive: () => cover > 0, blendWeight: () => cover, effectiveBlendWeight: () => cover, dyeRes: 1280, step: () => true, applySplatBatch: () => true };
  const film = { flow() {}, keep() {} }, ctx = sphereCtx(sg, sphereZoomGL, { lastShut: null, lastViewS: null, dev, devGl: dev, gpuHot: hot, ballFilmed: () => filmed, ballFilm: film });
  for (let i = 0; time < 2 - 1e-9; i++) {
    const dt = frames[i % frames.length] / 60;
    if (comes) cover = Math.floor(i / comes) % 2 ? 0 : 1;
    for (let k = 0; k < 6; k++) ctx.splatQueue.push({ kind: 'S', n: given++ });
    const before = steps.length;
    stepFluidFrame(ctx, dt, { tier: 1 });
    time += dt; old = steps.length > before ? 0 : old + dt; oldest = Math.max(oldest, old);
  }
  return { steps, given, time, oldest, laid: steps.flatMap((x) => x.laid), carried: steps.reduce((a, x) => a + x.dt, 0), film };
}
test('while a film of the ball is kept its cube has all of the jets and all of the time under a window too, however long the pictures stand', () => {
  const DEVICES = [['a laptop', { gpuClass: 'desktop_high', isPhone: false, isTouch: false }], ['an iPad', { gpuClass: 'tablet_high', isPhone: false, isTouch: true }], ['a phone', { gpuClass: 'mobile_mid', isPhone: true, isTouch: true }]];
  // (a picture a refresh at 60 a second; 30 and 20 a second; a card that is late in every picture whose step it takes; a late one now and then)
  for (const frames of [[1], [2], [3], [2, 1], [1, 1, 2, 1, 1]]) for (const [who, dev] of DEVICES) {
    const at = `${who}, pictures of ${frames.join(', ')} sixtieths`, r = twoSecondsUnderWindow(frames, { filmed: true, dev });
    // (the last frame may be one that waits for the next)
    const missing = r.given - r.laid.length, late = r.time - r.carried;
    assert.deepEqual(r.laid, Array.from({ length: r.given - missing }, (_, i) => i), `${at}: each packet is laid, once and in its order`);
    assert.ok(missing <= 6 && late <= Math.max(...frames) / 60 + 1e-9, `${at}: ${missing} packets and ${late.toFixed(3)} s left`);
    assert.ok(r.oldest <= 1 / 24 + 1e-9, `${at}: the film's newest picture is ${r.oldest.toFixed(3)} s old at most, and the ring may be read 0.06 s past it`);
    assert.ok(r.steps.every((x) => x.dt <= 1 / 12 + 1e-9), `${at}: no step is longer than a step carries`);
    assert.ok(r.steps.every((x) => x.forced && x.film === r.film), `${at}: no step is put off again, and each is told of the film`);
    if (frames.length === 1 && frames[0] < 3) assert.equal(r.steps.length, 60 / frames[0], `${at}: every second frame`);
  }
  // (where no window covers the ball, every frame is a step of its own, film or none)
  for (const filmed of [false, true]) { const r = twoSecondsUnderWindow([1], { filmed, dev: DEVICES[0][1], cover: 0 }); assert.equal(r.steps.length, 120); assert.equal(r.laid.length, r.given); }
});

test('without a film the flow of a ball goes on under its window as it does without one, frame by frame, and its ink in every second frame', () => {
  const DEVICES = [['a laptop', { gpuClass: 'desktop_high', isPhone: false, isTouch: false }], ['an iPad', { gpuClass: 'tablet_high', isPhone: false, isTouch: true }], ['a phone', { gpuClass: 'mobile_mid', isPhone: true, isTouch: true }]];
  const flowOf = (r) => r.steps.map(({ dt, laid, iters, forced, film }) => ({ dt, laid, iters, forced, film }));
  for (const frames of [[1], [2], [3], [2, 1], [1, 1, 2, 1, 1]]) for (const [who, dev] of DEVICES) {
    const at = `${who}, pictures of ${frames.join(', ')} sixtieths`, under = twoSecondsUnderWindow(frames, { filmed: false, dev }), home = twoSecondsUnderWindow(frames, { filmed: false, dev, cover: 0 });
    assert.deepEqual(flowOf(under), flowOf(home), `${at}: every step of the flow has the time, the pushes and the pressure turns that it has without a window`);
    assert.ok(home.steps.every((x) => x.ink === undefined), `${at}: without a window the ink goes with the flow`);
    const ink = under.steps.map((x) => x.ink), left = under.time - ink.reduce((a, b) => a + b, 0);
    assert.ok(left <= Math.max(...frames) / 60 + 1e-9 && ink.every((x) => x <= 1 / 12 + 1e-9), `${at}: the ink has all of the time, in steps that it can take (${left.toFixed(3)} s left)`);
    assert.ok(ink.every((x, i) => x > 0 || i === 0 || ink[i - 1] > 0), `${at}: it never stands still for two frames`);
    if (frames.length === 1 && frames[0] < 3) assert.equal(ink.filter((x) => x > 0).length, 60 / frames[0], `${at}: every second frame`);
  }
  // (a card that is late: the flow goes on in every frame as it does, and the ink in a fifth of them)
  const late = twoSecondsUnderWindow([1], { filmed: false, dev: DEVICES[1][1], hot: true });
  assert.deepEqual(flowOf(late), flowOf(twoSecondsUnderWindow([1], { filmed: false, dev: DEVICES[1][1], hot: true, cover: 0 })));
  assert.equal(late.steps.filter((x) => x.ink > 0).length, 24);
});

// (a fast hand fades the window out and in. The frames that the ball has sat out as it goes were lost to it each time: with a film to both, else to its ink)
test('a ball whose window comes and goes loses nothing: what it has waited for is in the first step without the window, with a film and without', () => {
  for (const [filmed, hot] of [[true, false], [false, false], [false, true]]) for (const comes of [1, 2, 3, 5, 9]) for (const dev of [{ gpuClass: 'desktop_high', isPhone: false, isTouch: false }, { gpuClass: 'mobile_mid', isPhone: true, isTouch: true }]) {
    const r = twoSecondsUnderWindow([1], { filmed, dev, hot, comes }), ink = r.steps.reduce((a, x) => a + (x.ink ?? x.dt), 0), at = `${filmed ? 'on film' : 'on no film'}${hot ? ', a late card' : ''}, the window for ${comes} frames and none for ${comes}`;
    // (the run may end in a frame that waits for the next, and on a late card in four)
    const most = (hot ? 4 : 1) / 60 + 1e-9;
    assert.ok(r.time - r.carried <= (filmed ? most : 1e-9) && r.time - ink <= most, `${at}: the flow has ${r.carried.toFixed(3)} s and the ink ${ink.toFixed(3)} of ${r.time.toFixed(3)}`);
    assert.deepEqual(r.laid, Array.from({ length: r.laid.length }, (_, i) => i), `${at}: each packet once, in its order`);
    assert.ok(r.given - r.laid.length <= (filmed ? 6 : 0), `${at}: ${r.laid.length} packets of ${r.given}`);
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
  const opts = { tier: 1, motionAlpha: 0.7, movingTouch: true, swipeFast: true, px60: 10 };
  stepFluidFrame(ctx, dt, { ...opts, stepClock: oddClock });
  stepFluidFrame(ctx, dt, { ...opts, stepClock: evenClock });
  assert.equal(oddClock.steps, 0, 'odd surrogate tick skips full parent 2D grid');
  assert.equal(oddClock.childSteps, 1, 'odd surrogate tick steps active zoomed child');
  assert.equal(evenClock.steps, 1, 'even surrogate tick steps parent 2D grid');
  assert.equal(evenClock.childSteps, 1, 'even surrogate tick steps active zoomed child');
  assert.equal(childDts.length, 2);
  assert.ok(Math.abs(childDts[0] - dt) < 1e-6 && Math.abs(childDts[1] - dt) < 1e-6, 'child takes single-frame dt on both odd and even ticks');
});
