// What rides sharp over a moving picture, and what the page's ghost meter says of it: the generators' marks (cones,
// mirrors, axes) are ghosts, the names of the corners are not.
//
// His note of Wed 9 Dec 2026, 11:11: "The generators are exhibiting significant ghosting, but it's not reported in the
// telemetry." Since then a moving frame with a mark left sharp over it is graded as if it had no shutter at all. And his
// note of Sun 13 Dec, 10:11, on the Pebbles of *237 with Decompose on and no marks: "it looks super smooth. even though
// the ghosting thing is going up, it's actually looking very nice in my view". There the three names of the corners were
// what rode sharp, and one name in sight had the whole picture graded so: 0.90 on every moving frame.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createPageFidelity } from '../src/page-fidelity.js';
import { createCameraAccumulator } from '../src/camera-accumulator.js';
import { PRINTS, usesScrollLayout } from '../src/print-kinds.js';
import { withPage } from './support/page-of.js';

const NAMES = [{ kind: 'p', f: 0, x: 300, y: 200, a: 1, goal: 1, seen: 1 }, { kind: 'p', f: 1, x: 420, y: 310, a: 1, goal: 1, seen: 1 }, { kind: 'p', f: 2, x: 350, y: 90, a: 1, goal: 1, seen: 1 }];
const NO_MARKS = { off: true, cones: 0, lines: 0, segs: 0, glides: 0, ideal: 0 };
const MARKS = { off: false, cones: 12, lines: 4, segs: 0, glides: 0, ideal: 0 };

/** Twelve moving frames of a print on the globe, smeared, with `names` and `marks` over it: what the meter says. (`generatorDraw`: what the painter says of the marks, or a function of the frame.) */
function stroke({ fluid, print = fluid ? 'jets' : 'pebbles', frames = 12, paused = false, dyeWrites = () => null, names, marks, sharpMarks = false, generatorDraw = sharpMarks ? 'sharp' : null, shutter = true, overlay = {},
  stats = { flowTaps: { effective: 40, passes: 2, jitter: false, steps: 2 } }, blurNow = !fluid }) {
  let view = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  const camAcc = createCameraAccumulator(), model = { kind: 'S', st: { get view() { return view; } } };
  const fstate = { didMove: true, zoomChanged: false, hadSlide: false, hadPhase: false, restSnap: false, fluidRunning: fluid, fluidShutNow: fluid, drewNonFluid2: !fluid, drewSurface3: false, fastCollar: false, inLodStill: false };
  const drawnAs = typeof generatorDraw === 'function' ? generatorDraw : () => generatorDraw;
  fstate.fluidShutNow = fluid && shutter;
  const lod = { reduced: false, scale: 1, ppt: 1, source: 'full', renderPath: 'sphere-gl' };
  const pf = createPageFidelity(withPage({
    rootEl: { classList: { toggle() {}, add() {}, contains: () => false } }, fpsBtn: null, fpsCanvas: null,
    c2El: { width: 1728, height: 1728 }, c3El: { width: 800, height: 800 }, isDark: () => true,
    getModel: () => model, getPrint: () => ({ kind: print }),
    getDisc: () => ({
      rect: () => ({ width: 864, height: 864 }), Rpx: () => 400, scaleE: 100, cellScale: 1, moving: () => true, holding: () => true,
      renderPath: () => 'sphere-gl', lodState: () => lod, lodInfo: () => ({ drsScale: 1, patScale: 1 }),
      blurInfo: () => ({ blurActive: true, effectiveTaps: 40, blurTaps: 80, blurPasses: 2, blurSteps: 2, drewCones: !sharpMarks, ...(sharpMarks ? { unblurredMarks: true } : {}), ...overlay }),
      marksShown: () => (marks ? MARKS : NO_MARKS), names: () => (names ? NAMES : []), isGlActive: () => true,
    }),
    getFluid: () => ({ hasDomain: () => fluid, isActive: () => fluid, standsIn: () => false, isPainting: () => false, isRunning: () => fluid, getGlContext: () => null, getSceneTex: () => null, getFidelityMetrics: dyeWrites, getGpuMetrics: () => null, consumeTransitions: () => [], stats: () => stats }),
    getChainGl: () => null, getMotionPacer: () => ({ snapshot: () => ({ hz: 60, div: 1, drawHz: 60 }), hz: () => 60, div: () => 1, drawHz: () => 60 }),
    getStage: () => null, getPaneBridge: () => ({ on: false, getGl: () => null }), getPane: () => null, getPlayCtrl: () => ({ getPlay: () => null, isPrintPaused: () => paused }),
    getFluidInitStats: () => ({ isMobile: false, isPhone: false }), getFstate: () => fstate, getLodGov: () => ({ drsTier: 0, velEma: 0.4, lod: 0, justRestored: false }),
    getGlide: () => null, getPendingSlide: () => null, getSlideUntil: () => 0, getSlideSettleFrames: () => 0, decSlideSettleFrames: () => {},
    getFrameDrawCount: () => 10, getLastFrameBlurred: () => true, getLastWheelAt: () => -1e9, isInTick: () => false, isShown2: () => true, isShown3: () => false,
    fluidy: () => fluid, activeChart: () => 'globe', isRosette: () => false, getPatZoom: () => 1, getUhpAngle: () => 0, getRiemannView: () => null,
    getTimes: () => ({ scene: 0, paint: 0, weave: 0, collars: 0 }), fitMain: () => {}, request: () => {},
  }));
  let t = performance.now() + 5000;
  camAcc.resetFidelity({ sphereView: view });
  for (let i = 1; i <= frames; i++) {
    t += 1000 / 60;
    const a = i * 24 / 400;
    camAcc.fid.prevSphereView = view;
    fstate.generatorDraw = drawnAs(i);
    view = [Math.cos(a), 0, Math.sin(a), 0, 1, 0, -Math.sin(a), 0, Math.cos(a)];
    pf.afterFrameFidelity({ t, dtSec: 1 / 60, pace: { hz: 60, div: 1 } }, { blurNow, activeDraw: true, camAcc, cameraSnap: { sphereView: view } });
  }
  const g = pf.fidelity.get();
  return { ...g.ghost, anomalies: g.anomalies.map((a) => a.kind), alerts: g.anomalies, events: g.events };
}

test('paused Jets can lose the centre on a pan even with the solver stopped', () => {
  for (const paused of [false, true]) for (const writes of [false, true]) {
    let count = 8;
    const dyeWrites = () => ({ childActive: true, dyeReprojections: writes ? ++count : count });
    const result = stroke({ fluid: true, paused, dyeWrites });
    assert.equal(result.anomalies.includes('paused-dye-reprojection'), paused && writes);
  }
});

test('exposed generators can obscure the fluid when a tiny target is stretched across the view', () => {
  const overlay = { drewOverlay: true, pxPerCss: 2 / 1376 };
  const opts = { fluid: true, marks: true, generatorDraw: 'exposed', overlay };
  const alerts = changes => stroke({ ...opts, ...changes }).alerts.filter(a => a.kind === 'generator-undersampling');
  assert.deepEqual(alerts({}).map(a => a.pxPerCss), [2 / 1376]);
  for (const pxPerCss of [0, 0.5, 1, 2]) assert.deepEqual(alerts({ overlay: { ...overlay, pxPerCss } }), []);
  for (const generatorDraw of ['sharp', 'empty', null]) assert.deepEqual(alerts({ generatorDraw }), []);
  assert.deepEqual(alerts({ marks: false }), []);
  assert.deepEqual(alerts({ overlay: { ...overlay, drewOverlay: false } }), []);
});

test('Jets ghosting uses the rendered exposure even if a disc overlay reports blur', () => {
  for (const shutter of [false, true]) {
    const g = stroke({ fluid: true, stats: { shut: null, flowTaps: null }, blurNow: true, shutter });
    assert.equal(g.shutterCoveredFrames, 0);
    assert.equal(g.movingFrames, 12);
    assert.ok(g.ghostFrames >= 8);
    const alert = g.alerts.find(a => a.kind.endsWith('-ghosting'));
    assert.deepEqual([alert.blurSteps, alert.blurTaps, alert.blurPasses], [0, 0, 0]);
  }
  const failed = stroke({ fluid: true, stats: { flowTaps: { effective: 0, n2: 32 }, shut: { taps: 64 } } });
  assert.equal(failed.shutterCoveredFrames, 0);
  assert.ok(failed.ghostFrames >= 8);
  const slow = stroke({ fluid: true, stats: { flowTaps: { effective: 4, passes: 1, steps: 1, coveredSteps: 0.6, tentTravel: 14.4, prevTravel: 5.13 } } });
  assert.equal(slow.shutterCoveredFrames, 12);
  const alert = slow.alerts.find(a => a.kind.endsWith('-ghosting'));
  assert.deepEqual([alert.blurSteps, alert.blurTaps, alert.blurPasses, alert.tentTravel], [0.6, 4, 1, 14.4]);
  assert.equal(alert.prevTravel, 5.13);
  assert.ok(alert.leakScore > 0);
});

test('moving Jets distinguish sharp marks, empty draws, unverified overlays and the shutter being off', () => {
  const opts = { fluid: true, names: true, marks: true };
  const sharp = stroke({ ...opts, generatorDraw: 'sharp' });
  assert.deepEqual(sharp.generatorMarks, { samples: 12, drawn: 12, empty: 0, sharp: 12, exposed: 0, ghostFrames: sharp.ghostFrames });
  assert.ok(sharp.ghostFrames >= 8);
  for (const generatorDraw of ['empty', 'exposed', 'hidden', 'unknown', null]) {
    const g = stroke({ ...opts, generatorDraw });
    const exposed = generatorDraw === 'exposed' ? 12 : 0;
    assert.deepEqual(g.generatorMarks, { samples: 12, drawn: exposed, empty: generatorDraw === 'empty' ? 12 : 0, sharp: 0, exposed, ghostFrames: 0, ...(generatorDraw === 'hidden' ? { hidden: 12 } : null) });
    assert.ok(!g.anomalies.includes('generator-ghosting'));
    assert.equal(g.ghostFrames, 0, 'only a confirmed sharp draw is evidence of missing overlay blur');
  }
  const off = stroke({ ...opts, generatorDraw: 'sharp', shutter: false });
  assert.ok(off.ghostFrames > 0 && !off.anomalies.includes('generator-ghosting'));
  assert.deepEqual(off.generatorMarks, { samples: 12, drawn: 12, empty: 0, sharp: 0, exposed: 0, ghostFrames: 0 });
  assert.equal(stroke({ ...opts, marks: false, generatorDraw: 'sharp' }).generatorMarks, undefined);
});

// His note of Wed 23 Dec 2026, 12:51, on ∗332 in the Clocks on the globe: "the generators disappear while I'm turning and then
// reappear. This shouldn't happen. And, it's counted during pops". Episode 39637 of those minutes said of 109 frames that 109
// had the marks drawn and 104 exposed: on a canvas that lay under the Clocks' own, which is opaque.
test('marks that lie under the print\'s own canvas are counted as hidden, and going there and coming back is a pop each: rest, turn, rest', () => {
  for (const print of PRINTS.filter(usesScrollLayout)) {
    // (24 frames: at rest for two, a third of a second of a turn, at rest again)
    const turn = (as) => stroke({ fluid: false, print, frames: 24, marks: true, generatorDraw: (i) => (i < 3 || i > 22 ? 'sharp' : as) });
    const g = turn('hidden');
    assert.deepEqual(g.generatorMarks, { samples: 24, drawn: 4, empty: 0, sharp: 4, exposed: 0, ghostFrames: g.ghostFrames, hidden: 20 }, print);
    assert.deepEqual(g.events.map((e) => [e.kind, e.source, e.direction, e.renderPathFrom, e.renderPathTo]),
      [['generator-brightness-pop', 'generators', 'drop', 'sharp', 'hidden'], ['generator-brightness-pop', 'generators', 'restore', 'hidden', 'sharp']], print);
    assert.deepEqual(turn('exposed').events, [], `${print}: marks that go through the shutter with it are no pop`);
  }
});

test('the names of the corners ride sharp and are not counted as ghosts; the generators\' marks left sharp are', () => {
  for (const fluid of [false, true]) {
    const print = fluid ? 'the Jets' : 'the Pebbles', plain = stroke({ fluid, names: false, marks: false });
    assert.ok(plain.stepPx > 12, `${print}: the meter saw the stroke (${plain.stepPx} px a frame)`);
    assert.equal(plain.ghostFrames, 0, `${print}, nothing over them: no ghosts (${plain.maxScore})`);
    const named = stroke({ fluid, names: true, marks: false });
    assert.equal(named.ghostFrames, 0, `${print} with the three names over them: ${named.ghostFrames} ghosts, ${named.maxScore}`);
    assert.ok(!named.anomalies.includes('generator-ghosting'));
    assert.equal(named.maxScore, plain.maxScore, `${print}: the names change nothing of the grade`);
    const marked = stroke({ fluid, names: false, marks: true, sharpMarks: true }), both = stroke({ fluid, names: true, marks: true, sharpMarks: true });
    for (const [what, g] of [['marks', marked], ['marks and names', both]]) {
      assert.ok(g.ghostFrames >= 8, `${print} with ${what} left sharp: ${g.ghostFrames} ghosts`);
      assert.ok(g.anomalies.includes('generator-ghosting'), `${print}, ${what}: named as the generators'`);
    }
  }
});
