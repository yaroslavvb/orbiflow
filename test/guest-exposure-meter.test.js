// The ghost meter and the exposure of the 3D panes (Surface #c3, Unfold #unfc, Zip #zipc).
//
// His words, Fri 11 Dec 2026, 20:31: "I'm looking at the [folding] view of 532, and when I spin, I see significant
// ghosting, but it's not showing up in the telemetry." The spin has been counted since that night
// (sampleSurface3dGhosting, test/fidelity.test.js). What is held here is the other half: the count stops only when
// the renderer says the pixels of the frame were exposed (render3d.js, blurInfo), and it does not stop for a frame
// drawn sharp, for the page's shutter turned off, or for a Surface that lost its motion gather.
//
// The list the case belongs to, and what of it is swept below: the panes (Unfold by its own eye, Unfold led by the
// Surface's eye, Zip, the Surface with and without its motion hull); the renderer's words
// (nothing said, drawn sharp, shutter off, one moment, moments 1 px apart, a cap binding at 2 to 6 px); the speeds
// (3 to 120 css px a frame); the size of the pane (his: 921 x 876 css px, drawn 1588 x 1511).
//
// Keep the model of possible double edges (his *532 report, Sat 12 Dec)
// separate from the live blur failure count (his follow-up, Sat 19 Dec).
// The same exposure may have a high estimated risk with no missing blur.
import test from 'node:test';
import assert from 'node:assert/strict';

import { computePerceptualGhosting } from '../src/fidelity-math.js';
import { createPageFidelity } from '../src/page-fidelity.js';
import { compute3dGhostStep, guestExposure, ghostExposureFields } from '../src/surface-ghost.js';
import { GHOST_COUNT_JND } from '../src/ghost-model.js';
import { placeUnit } from '../src/place-hand.js';
import { withPage } from './support/page-of.js';

// his pane on the iPad-sized page: 921 x 876 css px, a drawing buffer capped at 1588 x 1511
const PANE = { cw: 921, ch: 876, bw: 1588, bh: 1511 };
const RADIUS = 0.5 * PANE.ch / 1.02;      // css px: the figure's radius on the screen, as compute3dGhostStep has it

const blurOf = (moments, gap, extra = {}) => ({ ok: true, on: true, blurActive: moments > 0, moments, gap, travel: moments * gap, capped: false, why: '', ...extra });
// the same step exposed as a tent of two: as many moments again, as close, and the renderer says its length
const softOf = (moments, gap, extra = {}) => blurOf(2 * moments, gap, { steps: 2, ...extra });
const SHARP = { ok: true, on: true, blurActive: false, moments: 0, gap: 0, travel: 45.5, capped: false, why: 'cut' };
const OFF = { ok: true, on: false, blurActive: false, moments: 0, gap: 0, travel: 45.5, capped: false, why: 'off' };

/** A page with one pane open, whose view turns by `stepPx` css px a frame and says `info` of each frame. */
function spin({ pane = 'unf', stepPx = 41, info = undefined, frames = 12, led = false, gpu = null, clear = false, figure = { blurActive: false, taps: 0 }, along = false } = {}) {
  let q = [0, 0, 0, 1], place = [0, 0];                   // (along: the picture is taken along in its pane by as much, and does not turn)
  const unfOpen = pane === 'unf', zipOpen = pane === 'zip';
  const canvas = { width: PANE.bw, height: PANE.bh, clientWidth: PANE.cw, clientHeight: PANE.ch };
  const viewOf = (open, state) => ({
    isOpen: () => open,
    canvas: () => canvas,
    state,
    onTorus: () => pane === 'unf' && gpu?.printed,
    clear: () => clear,
    getGpuMetrics: () => gpu?.guest && { source: `gl3-${pane}`, ...gpu.guest },
    ...(info === undefined ? {} : { blurInfo: () => (typeof info === 'function' ? info() : info) }),
  });
  const guestHost = {
    dataset: { guest: pane },
    querySelector: (sel) => {
      if (sel === '#unfview') return led ? { hidden: false, dataset: { lead: 'page' } } : null;
      if (sel === '#unfc, #unf' || sel === '#unfc' || sel === '#unf') return unfOpen ? canvas : null;
      if (sel === '#zipc') return zipOpen ? canvas : null;
      return null;
    },
  };
  const rootEl = { classList: { toggle: () => {}, contains: () => false } };
  const c3El = { width: PANE.bw, height: PANE.bh, clientWidth: PANE.cw, clientHeight: PANE.ch, parentElement: guestHost };
  const fstate = { didMove: false, zoomChanged: false, hadSlide: false, hadPhase: false, restSnap: false, drewNonFluid2: false, drewSurface3: false };
  const pf = createPageFidelity(withPage({
    rootEl, fpsBtn: null, fpsCanvas: null, c2El: { width: 640, height: 640 }, c3El,
    isDark: () => true,
    getModel: () => ({ kind: 'S', st: { view: [1, 0, 0, 0, 1, 0, 0, 0, 1], peircePan: [0, 0] } }),
    getPrint: () => ({ kind: 'jets' }),
    getDisc: () => ({
      moving: () => false, holding: () => false, Rpx: () => 280, rect: () => ({ width: 640, height: 640 }),
      blurInfo: () => ({ blurActive: false }), lodInfo: () => ({ drsScale: 1, patScale: 1, ppt: 2 }),
      lodState: () => ({ scale: 1, ppt: 2, simPpt: 2, renderPath: 'sphere-gl', reduced: true, source: 'sphere-tex' }),
      renderPath: () => 'sphere-gl', marksShown: () => ({ off: true }),
    }),
    getFluid: () => ({ hasDomain: () => !!gpu, isActive: () => !!gpu,
      getGpuMetrics: () => ({ source: 'fluid-gl', fboPasses: 28 }) }),
    getChainGl: () => null,
    getMotionPacer: () => ({ snapshot: () => ({ hz: 60, div: 1 }), hz: () => 60, div: () => 1 }),
    getStage: () => ({
      getGpuMetrics: () => ({ source: 'gl3', fboPasses: 3 }),
      loopState: () => ({ animating: true }),
      veiled: () => ({ on: false, frames: 0 }),
      camera: () => ({ q, zoom: 1, margin: 1.02, place }),   // (the eye that leads the Unfold view when it is led)
      rect: () => ({ width: PANE.cw, height: PANE.ch }),
      blurInfo: () => pane === 'gl3' ? info : figure,
    }),
    getPaneBridge: () => ({ on: false, getGl: () => null }),
    getPane: () => null,
    getPlayCtrl: () => ({ getPlay: () => null }),
    getFluidInitStats: () => null,
    getFstate: () => fstate,
    getLodGov: () => ({ drsTier: 0, justRestored: false }),
    getGlide: () => null, getPendingSlide: () => null, getSlideUntil: () => 0,
    getSlideSettleFrames: () => 0, decSlideSettleFrames: () => {},
    getFrameDrawCount: () => 20, getLastFrameBlurred: () => false, getLastWheelAt: () => -1e9,
    isInTick: () => false, isShown2: () => !!gpu?.split, isShown3: () => true, isGuestOpaque3: () => false,
    getUnfView: () => viewOf(unfOpen, () => ({ open: unfOpen, view: { q: led ? [0, 0, 0, 1] : q, zoom: 1, put: place } })),
    getZipView: () => viewOf(zipOpen, () => ({ open: zipOpen, q, zoom: 1, put: place })),
    fluidy: () => !!gpu, activeChart: () => 'peirce', isRosette: () => false,
    getPatZoom: () => 1, getUhpAngle: () => 0, getRiemannView: () => null,
    getTimes: () => ({ scene: 0, paint: 0, weave: 0, collars: 0 }),
    fitMain: () => {}, request: () => {},
  }));
  if (gpu) return pf.activeGpuMetrics();
  let t = performance.now() + 5000;                                       // (ahead of the meter's own clock, however long the process has run)
  const half = 0.5 * stepPx / RADIUS;       // half the turn of one frame, rad
  for (let i = 0; i <= frames; i++) {
    t += 1000 / 60;
    if (along) place = [(0.8 * stepPx * i) / placeUnit(PANE.cw, PANE.ch), (0.6 * stepPx * i) / placeUnit(PANE.cw, PANE.ch)]; else q = [0, Math.sin(half * i), 0, Math.cos(half * i)];
    pf.recordFrame('surface', t, { hz: 60, div: 1 });
  }
  return pf.fidelity.get().ghost;
}

test('the step of a guest pane is in css px of its own box, not of a drawing buffer the renderer capped', () => {
  const a = { q: [0, 0, 0, 1], zoom: 1, w: PANE.cw, h: PANE.ch };
  const half = 0.5 * 41 / RADIUS;
  const b = { ...a, q: [0, Math.sin(half), 0, Math.cos(half)] };
  assert.ok(Math.abs(compute3dGhostStep(a, b).stepPx - 41) < 0.01);
  const g = spin({ stepPx: 41 });
  // (1588 px of buffer over a ratio of 2 read as 794 px, and the step as 35.5)
  assert.ok(Math.abs(g.stepPx - 41) < 0.2, `the meter's step is ${g.stepPx}, his pane turns 41 css px a frame`);
});

test('what the renderer says of a frame: exposed only with two moments or more and a gap between them', () => {
  const none = { blurActive: false, blurTaps: 0, blurMoments: 0, blurGap: 0, blurCapped: false, blurSteps: 0 };
  assert.deepEqual(guestExposure(null), none);
  assert.deepEqual(guestExposure({}), none, 'a view with no blurInfo: the renderer of before the shutter');
  assert.deepEqual(guestExposure({ blurInfo: () => null }), none);
  assert.deepEqual(guestExposure({ blurInfo: () => { throw new Error('lost'); } }), none);
  assert.deepEqual(guestExposure({ blurInfo: () => SHARP }), none);
  assert.deepEqual(guestExposure({ blurInfo: () => OFF }), none);
  assert.deepEqual(guestExposure({ blurInfo: () => blurOf(1, 45) }), none, 'one moment is one sharp picture');
  assert.deepEqual(guestExposure({ blurInfo: () => ({ blurActive: true, moments: 16, gap: 0 }) }), none, 'no gap said: not taken on trust');
  assert.deepEqual(guestExposure({ blurInfo: () => blurOf(46, 0.99) }), { blurActive: true, blurTaps: 46, blurMoments: 46, blurGap: 0.99, blurCapped: false, blurSteps: 1 }, 'a renderer that does not say how long it exposed: an even step');
  assert.deepEqual(guestExposure({ blurInfo: () => blurOf(16, 2.84, { capped: true }) }), { blurActive: true, blurTaps: 16, blurMoments: 16, blurGap: 2.84, blurCapped: true, blurSteps: 1 });
  assert.deepEqual(guestExposure({ blurInfo: () => softOf(46, 0.99) }), { blurActive: true, blurTaps: 92, blurMoments: 92, blurGap: 0.99, blurCapped: false, blurSteps: 2 });
  assert.equal(guestExposure({ blurInfo: () => blurOf(46, 0.99, { steps: 1.5 }) }).blurSteps, 1.5);
  for (const bad of [0, -1, NaN, 'long', null]) assert.equal(guestExposure({ blurInfo: () => blurOf(46, 0.99, { steps: bad }) }).blurSteps, 1, `a length of ${bad} is taken for an even step`);

  // the model's gap between taps is the renderer's own, whatever the meter's step
  const f = ghostExposureFields({ blurActive: true, blurGap: 2.84, blurMoments: 16, blurTaps: 16 }, 41);
  assert.equal(f.blurActive, true); assert.equal(f.blurPasses, 2); assert.equal(f.blurJitter, false);
  assert.ok(Math.abs(41 / f.blurTaps - 2.84) < 1e-9);
  assert.equal(f.blurSteps, 1);
  assert.equal(ghostExposureFields({ blurActive: true, blurGap: 0.99, blurMoments: 92, blurTaps: 92, blurSteps: 2 }, 41).blurSteps, 2, 'the exposure\'s length goes on to the model');
  assert.deepEqual(ghostExposureFields({ blurActive: false, blurGap: 0 }, 41), { blurActive: false, blurTaps: 0, blurPasses: 0, blurJitter: false, blurSteps: 0 });
  // A renderer that only reports gather taps keeps its original interpretation.
  assert.deepEqual(ghostExposureFields({ blurActive: true, blurTaps: 8 }, 41), { blurActive: true, blurTaps: 8, blurPasses: 1, blurJitter: false, blurSteps: 1 });
});

test('Surface reports the density of its actual exposure, even up to a step and with a soft end beyond it, including short turns', () => {
  const snap = { paneKey: 'gl3', blurActive: true, blurTaps: 12 };
  const fields = patch => ghostExposureFields({ ...snap, ...patch }, 24);
  for (const steps of [0.25, 0.75, 1, 1.25, 2]) {
    for (const samples of [2, 6, 72]) {
      const f = fields({ blurSamples: samples, blurSteps: steps });
      assert.equal(f.blurBox, steps <= 1);
      assert.equal(f.blurTaps, samples / steps);
      assert.equal(f.blurSteps, steps);
      assert.equal(f.blurPasses, 1);
    }
  }
  const legacy = fields({});
  assert.equal(legacy.blurTaps, 12);
  assert.equal(legacy.blurSteps, 1);
  assert.deepEqual(fields({ blurSteps: 2 }), legacy);
  assert.deepEqual(fields({ blurSamples: 72 }), legacy);
  const sharp = fields({ blurActive: false });
  for (const bad of [0, -1, Infinity, NaN, null, '2', Number.MIN_VALUE]) {
    assert.deepEqual(fields({ blurSteps: bad, blurSamples: 72 }), sharp);
    assert.deepEqual(fields({ blurSteps: 1, blurSamples: bad }), sharp);
  }
  assert.deepEqual(fields({ blurSteps: 0.5, blurSamples: 1 }), sharp);
  assert.deepEqual(fields({ blurSteps: 1, blurSamples: 1.5 }), sharp);
});

test('a turning Surface counts the camera samples that contributed, including the no-hull fallback', () => {
  const info = { blurActive: true, moments: 6, taps: 12, steps: 2 };
  const turn = samples => spin({ pane: 'gl3', stepPx: 24, info: { ...info, samples } });
  const dense = turn(72);
  assert.equal(dense.shutterCoveredPct, 100);
  assert.equal(dense.ghostFrames, 0, 'six pictures with a twelve-tap gather each cover this step');
  const sparse = turn(6);
  assert.equal(sparse.shutterCoveredPct, 100);
  assert.ok(sparse.ghostFrames >= 8, 'without hull motion only the six pictures contribute');
  const pair = spin({ pane: 'gl3', stepPx: 24, frames: 1, info: { ...info, moments: 2, samples: 2 } });
  assert.equal(pair.ghostFrames, 1, 'two separate pictures in the first exposure are already visible');
  const single = spin({ pane: 'gl3', stepPx: 24, info: { ...info, moments: 1, samples: 1 } });
  assert.equal(single.shutterCoveredPct, 0);
  assert.ok(single.ghostFrames >= 8);
  const fast = spin({ pane: 'gl3', stepPx: 359, info: { ...info, steps: 1.18, taps: 32, samples: 192 } });
  assert.equal(fast.ghostFrames, 0, 'a fast turn alone does not establish a failed gather');
});

test('his case, 532 with Unfold open and a spin of 41 css px a frame: ghosting unless the frame was exposed', () => {
  // (the pane's shorter side goes with the step: an eye follows a slow turn of it and not a fast one)
  const grade = (stepPx, snap) => computePerceptualGhosting({ stepPx, dtMs: 1000 / 60, drawHz: 60, screenHz: 60, dpr: 2, edgeContrast: 0.85, unblurredMarks: false, spanPx: Math.min(PANE.cw, PANE.ch), ...ghostExposureFields(snap, stepPx) });
  const sharp = grade(41, guestExposure({ blurInfo: () => SHARP }));
  assert.equal(sharp.grade, 'severe', `one sharp picture a frame, 41 px apart: ${sharp.score}`);
  const off = grade(41, guestExposure({ blurInfo: () => OFF }));
  assert.equal(off.score, sharp.score, 'the shutter turned off covers nothing');
  // moments 1 px apart over the whole step, evenly: no copies and no comb, and under half the sharp frame's score.
  // What is left is the two hard ends of the step, and at 41 px a frame no eye follows the figure: counted.
  const full = grade(41, guestExposure({ blurInfo: () => blurOf(46, 0.99) }));
  assert.ok(full.score < 0.5 * sharp.score, `moments 1 px apart over the whole step: ${full.score} against ${sharp.score} sharp`);
  assert.equal(full.combTerm, 0);
  assert.ok(full.score >= 0.40 && full.leakJnd >= GHOST_COUNT_JND, `an even step's hard ends, where no eye follows: ${full.score} (${full.leakJnd.toFixed(1)} jnd, the eye on it ${full.follow.toFixed(2)} of the time)`);
  assert.equal(full.grade, 'moderate');
  // the same step as a tent of two: nothing to count
  const soft = grade(41, guestExposure({ blurInfo: () => softOf(46, 0.99) }));
  assert.equal(soft.grade, 'none', `a tent of two, moments 1 px apart: ${soft.score}`);
  assert.ok(soft.score < 0.15);
  const capped = grade(41, guestExposure({ blurInfo: () => blurOf(16, 2.84, { capped: true }) }));
  assert.ok(capped.score >= 0.40, `a cap that left the moments 2.84 px apart leaves a comb, and it is counted: ${capped.score}`);
  assert.ok(capped.combTerm > 0);
  assert.ok(capped.score >= full.score, 'a comb never reads better than the even step it is a part of');

  // the speeds: an even step with moments 1 px apart is not counted while an eye can follow the figure (to 24 px a
  // frame in this pane) and is counted, far under the sharp frame, from 41; as a tent of two it is never counted;
  // a frame drawn sharp is, from 6 px on
  for (const step of [3, 6, 9, 14, 24, 41, 60, 90, 120]) {
    const moments = Math.max(4, Math.ceil(step)), gap = Math.min(1, step / 4);
    const e = grade(step, guestExposure({ blurInfo: () => blurOf(moments, gap) }));
    const t = grade(step, guestExposure({ blurInfo: () => softOf(moments, gap) }));
    const s = grade(step, guestExposure({ blurInfo: () => SHARP }));
    if (step <= 24) assert.ok(e.score < 0.40, `an even step at ${step} px: ${e.score}`);
    else assert.ok(e.score >= 0.40 && e.score < 0.6 * s.score, `an even step at ${step} px: ${e.score} against ${s.score} sharp`);
    assert.ok(t.score < 0.40 && t.score <= e.score + 1e-9, `a tent of two at ${step} px: ${t.score}`);
    if (step >= 6) assert.ok(s.score >= 0.40, `sharp at ${step} px: ${s.score}`);
    assert.ok(e.score <= s.score + 1e-9, `an exposure 1 px fine never scores above the sharp frame (${step} px)`);
  }
  // the gaps: finer never scores worse
  let last = -1;
  for (const gap of [0.5, 1, 1.25, 1.5, 2, 2.84, 4, 6]) {
    const e = grade(41, guestExposure({ blurInfo: () => blurOf(Math.round(45.5 / gap), gap, { capped: gap > 1 }) }));
    assert.ok(e.score >= last - 1e-9, `gap ${gap}: ${e.score} after ${last}`);
    last = e.score;
  }
});

test('the page counts the spin of each guest pane by what its renderer says of the frame', () => {
  for (const pane of ['unf', 'zip']) {
    const before = spin({ pane });                                   // the renderer of before the shutter: no word
    assert.ok(before.ghostFrames >= 8, `${pane}, nothing said: ${before.ghostFrames} ghost frames of ${before.movingFrames}`);
    assert.equal(before.shutterCoveredPct, 0);
    assert.ok(before.maxScore >= 0.70);

    const sharp = spin({ pane, info: SHARP });
    assert.equal(sharp.ghostFrames, before.ghostFrames, `${pane}: a frame drawn sharp is counted as before`);
    const off = spin({ pane, info: OFF });
    assert.equal(off.ghostFrames, before.ghostFrames, `${pane}: the page's shutter off, counted as before`);
    assert.equal(off.shutterCoveredPct, 0);

    // The model above predicts hard edges here, but the shutter ran.
    const full = spin({ pane, info: blurOf(46, 0.99) });
    assert.equal(full.ghostFrames, 0);
    assert.equal(full.maxScore, 0);
    assert.equal(full.shutterCoveredPct, 100);
    // the same step as a tent of two: nothing to count
    const soft = spin({ pane, info: softOf(46, 0.99) });
    assert.equal(soft.ghostFrames, 0, `${pane}: a tent of two, moments 1 px apart, nothing to count (${soft.maxScore})`);
    assert.equal(soft.shutterCoveredPct, 100);
    assert.ok(soft.movingFrames >= 8);
    assert.ok(soft.maxScore < 0.15);
    // and an even step slow enough for an eye to follow: nothing to count either
    const slow = spin({ pane, stepPx: 20, info: blurOf(22, 0.95) });
    assert.equal(slow.ghostFrames, 0, `${pane}: an even step at 20 px a frame (${slow.maxScore})`);
    assert.equal(slow.shutterCoveredPct, 100);

    const capped = spin({ pane, info: blurOf(16, 2.84, { capped: true }) });
    assert.equal(capped.ghostFrames, 0, `${pane}: the sampling cap alone is not a failed exposure`);
    assert.equal(capped.shutterCoveredPct, 100, 'and the frames are known to have been exposed');
  }
});

test('an exposure that stops is counted from the frame it stops at', () => {
  let n = 0;
  const g = spin({ info: () => (++n <= 8 ? softOf(46, 0.99) : SHARP), frames: 16 });
  assert.ok(g.ghostFrames >= 6 && g.ghostFrames <= 10, `${g.ghostFrames} of ${g.movingFrames}`);
  assert.ok(g.shutterCoveredPct > 30 && g.shutterCoveredPct < 70, `${g.shutterCoveredPct} %`);
});

test('Unfold led by the Surface\'s eye: the picture in the pane is still the Unfold renderer\'s, and so is the exposure', () => {
  const before = spin({ led: true });
  assert.ok(before.ghostFrames >= 8, `led, nothing said: ${before.ghostFrames}`);
  const full = spin({ led: true, info: softOf(46, 0.99) });
  assert.equal(full.ghostFrames, 0);
  assert.equal(full.shutterCoveredPct, 100);
  const even = spin({ led: true, info: blurOf(46, 0.99) });
  assert.equal(even.ghostFrames, 0);
  assert.equal(even.maxScore, 0);
});


test('before the journey\'s first step the sheet is clear and the figure alone is in sight: a turn there is the Surface\'s, whatever the sheet\'s renderer last said', () => {
  const exposed = { blurActive: true, moments: 6, taps: 12, steps: 2, samples: 72 }, turn = (info, figure, clear) => spin({ led: true, stepPx: 24, info, figure, clear });
  assert.equal(turn(SHARP, exposed, true).ghostFrames, 0);
  assert.ok(turn(softOf(46, 0.99), undefined, true).ghostFrames >= 8, 'and a figure drawn sharp is counted');
  assert.ok(turn(SHARP, exposed, false).ghostFrames >= 8, 'once the sheet is in sight its own renderer is asked');
  assert.equal(spin({ clear: true, gpu: { guest: { fboPasses: 17 } } }).source, 'gl3', 'and what the card was asked for is the Surface\'s too');
});

test('a live but hidden Jets simulation cannot supply the GPU counters for a surface turn', () => {
  // M5 *532 with Unfold at .9, both guest renderers, their stage fallback and a visible split.
  const guest = { renderW: PANE.bw, renderH: PANE.bh, fboPasses: 17, drawCalls: 66, shutTaps: 16, gpuFrameSeq: 42 };
  for (const pane of ['unf', 'zip']) {
    const m = spin({ pane, gpu: { guest } });
    assert.equal(m.source, `gl3-${pane}`);
    for (const [k, v] of Object.entries(guest)) assert.equal(m[k], v);
    assert.equal(spin({ pane, gpu: {} }).fboPasses, 0);
    assert.equal(spin({ pane, gpu: { guest, split: true } }).source, 'fluid-gl');
  }
  for (const pane of ['unf', 'gl3']) {
    assert.equal(spin({ pane, gpu: { guest, printed: true } }).source, 'gl3');
  }
});

// (Alt and a drag, or three fingers, take a figure along in its pane since the night of Sat 26 Dec 2026, and the meters knew of no such motion: of twelve drags of 260 px they had not one picture)
test('a figure that a hand takes along in its pane has moved: every sharp picture of it is a ghost, and none that was exposed, in each pane', () => {
  for (const pane of ['gl3', 'zip', 'unf']) {
    const sharp = spin({ pane, along: true, stepPx: 30, info: pane === 'gl3' ? { blurActive: false, taps: 0 } : SHARP }), exposed = spin({ pane, along: true, stepPx: 30, info: pane === 'gl3' ? { blurActive: true, moments: 1, taps: 64, samples: 64, steps: 2 } : softOf(30, 1) });
    assert.ok(Math.abs(sharp.stepPx - 30) < 0.01 && sharp.samples >= 11 && sharp.ghostFrames >= 11, `${pane}: ${sharp.ghostFrames} of ${sharp.samples}, ${sharp.stepPx} px`);
    assert.deepEqual([exposed.samples, exposed.ghostFrames, exposed.shutterCoveredPct], [sharp.samples, 0, 100], pane);
  }
});
