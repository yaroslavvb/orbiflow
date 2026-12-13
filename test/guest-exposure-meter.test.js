// The ghost meter and the exposure of the guest 3D panes (Unfold #unfc, Zip #zipc).
//
// His words, Fri 11 Dec 2026, 20:31: "I'm looking at the [folding] view of 532, and when I spin, I see significant
// ghosting, but it's not showing up in the telemetry." The spin has been counted since that night
// (sampleSurface3dGhosting, test/fidelity.test.js). What is held here is the other half: the count stops only when
// the renderer says the pixels of the frame were exposed (render3d.js, blurInfo), and it does not stop for a frame
// drawn sharp, for the page's shutter turned off, or for a cap that left the moments too far apart.
//
// The list the case belongs to, and what of it is swept below: the panes (Unfold by its own eye, Unfold led by the
// Surface's eye, Zip; the Surface itself keeps its own shutter's word, test/fidelity.test.js); the renderer's words
// (nothing said, drawn sharp, shutter off, one moment, moments 1 px apart, a cap binding at 2 to 6 px); the speeds
// (3 to 120 css px a frame); the size of the pane (his: 921 x 876 css px, drawn 1588 x 1511).
import test from 'node:test';
import assert from 'node:assert/strict';

import { computePerceptualGhosting } from '../src/fidelity-math.js';
import { createPageFidelity, compute3dGhostStep, guestExposure, ghostExposureFields } from '../src/page-fidelity.js';

// his pane on the iPad-sized page: 921 x 876 css px, a drawing buffer capped at 1588 x 1511
const PANE = { cw: 921, ch: 876, bw: 1588, bh: 1511 };
const RADIUS = 0.5 * PANE.ch / 1.02;      // css px: the figure's radius on the screen, as compute3dGhostStep has it

const blurOf = (moments, gap, extra = {}) => ({ ok: true, on: true, blurActive: moments > 0, moments, gap, travel: moments * gap, capped: false, why: '', ...extra });
const SHARP = { ok: true, on: true, blurActive: false, moments: 0, gap: 0, travel: 45.5, capped: false, why: 'cut' };
const OFF = { ok: true, on: false, blurActive: false, moments: 0, gap: 0, travel: 45.5, capped: false, why: 'off' };

/** A page with one guest pane open, whose view turns by `stepPx` css px a frame and says `info` of each frame. */
function spin({ pane = 'unf', stepPx = 41, info = undefined, frames = 12, led = false } = {}) {
  let q = [0, 0, 0, 1];
  const unfOpen = pane === 'unf', zipOpen = pane === 'zip';
  const canvas = { width: PANE.bw, height: PANE.bh, clientWidth: PANE.cw, clientHeight: PANE.ch };
  const viewOf = (open, state) => ({
    isOpen: () => open,
    canvas: () => canvas,
    state,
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
  const pf = createPageFidelity({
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
    getFluid: () => ({ hasDomain: () => false, isActive: () => false }),
    getChainGl: () => null,
    getMotionPacer: () => ({ snapshot: () => ({ hz: 60, div: 1 }), hz: () => 60, div: () => 1 }),
    getStage: () => ({
      loopState: () => ({ animating: true }),
      veiled: () => ({ on: false, frames: 0 }),
      camera: () => ({ q, zoom: 1, margin: 1.02 }),          // (the eye that leads the Unfold view when it is led)
      rect: () => ({ width: PANE.cw, height: PANE.ch }),
      blurInfo: () => ({ blurActive: false, taps: 0 }),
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
    isInTick: () => false, isShown2: () => false, isShown3: () => true, isGuestOpaque3: () => false,
    getUnfView: () => viewOf(unfOpen, () => ({ open: unfOpen, view: { q: led ? [0, 0, 0, 1] : q, zoom: 1 } })),
    getZipView: () => viewOf(zipOpen, () => ({ open: zipOpen, q, zoom: 1 })),
    fluidy: () => false, activeChart: () => 'peirce', isRosette: () => false,
    getPatZoom: () => 1, getUhpAngle: () => 0, getRiemannView: () => null, getLpPanY: () => 0,
    getTimes: () => ({ scene: 0, paint: 0, weave: 0, collars: 0 }),
    fitMain: () => {}, request: () => {},
  });
  let t = performance.now() + 5000;                                       // (ahead of the meter's own clock, however long the process has run)
  const half = 0.5 * stepPx / RADIUS;       // half the turn of one frame, rad
  for (let i = 0; i <= frames; i++) {
    t += 1000 / 60;
    q = [0, Math.sin(half * i), 0, Math.cos(half * i)];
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
  const none = { blurActive: false, blurTaps: 0, blurMoments: 0, blurGap: 0, blurCapped: false };
  assert.deepEqual(guestExposure(null), none);
  assert.deepEqual(guestExposure({}), none, 'a view with no blurInfo: the renderer of before the shutter');
  assert.deepEqual(guestExposure({ blurInfo: () => null }), none);
  assert.deepEqual(guestExposure({ blurInfo: () => { throw new Error('lost'); } }), none);
  assert.deepEqual(guestExposure({ blurInfo: () => SHARP }), none);
  assert.deepEqual(guestExposure({ blurInfo: () => OFF }), none);
  assert.deepEqual(guestExposure({ blurInfo: () => blurOf(1, 45) }), none, 'one moment is one sharp picture');
  assert.deepEqual(guestExposure({ blurInfo: () => ({ blurActive: true, moments: 16, gap: 0 }) }), none, 'no gap said: not taken on trust');
  assert.deepEqual(guestExposure({ blurInfo: () => blurOf(46, 0.99) }), { blurActive: true, blurTaps: 46, blurMoments: 46, blurGap: 0.99, blurCapped: false });
  assert.deepEqual(guestExposure({ blurInfo: () => blurOf(16, 2.84, { capped: true }) }), { blurActive: true, blurTaps: 16, blurMoments: 16, blurGap: 2.84, blurCapped: true });

  // the model's gap between taps is the renderer's own, whatever the meter's step
  const f = ghostExposureFields({ blurActive: true, blurGap: 2.84, blurMoments: 16, blurTaps: 16 }, 41);
  assert.equal(f.blurActive, true); assert.equal(f.blurPasses, 2); assert.equal(f.blurJitter, false);
  assert.ok(Math.abs(41 / f.blurTaps - 2.84) < 1e-9);
  assert.deepEqual(ghostExposureFields({ blurActive: false, blurGap: 0 }, 41), { blurActive: false, blurTaps: 0, blurPasses: 0, blurJitter: false });
  // the Surface's own shutter says its taps: one jittered pass, as before
  assert.deepEqual(ghostExposureFields({ blurActive: true, blurTaps: 8 }, 41), { blurActive: true, blurTaps: 8, blurPasses: 1, blurJitter: false });
});

test('his case, 532 with Unfold open and a spin of 41 css px a frame: ghosting unless the frame was exposed', () => {
  const grade = (stepPx, snap) => computePerceptualGhosting({ stepPx, dtMs: 1000 / 60, drawHz: 60, screenHz: 60, dpr: 2, edgeContrast: 0.85, unblurredMarks: false, ...ghostExposureFields(snap, stepPx) });
  const sharp = grade(41, guestExposure({ blurInfo: () => SHARP }));
  assert.equal(sharp.grade, 'severe', `one sharp picture a frame, 41 px apart: ${sharp.score}`);
  const off = grade(41, guestExposure({ blurInfo: () => OFF }));
  assert.equal(off.score, sharp.score, 'the shutter turned off covers nothing');
  const full = grade(41, guestExposure({ blurInfo: () => blurOf(46, 0.99) }));
  assert.equal(full.grade, 'none', `moments 1 px apart over the whole step: ${full.score}`);
  assert.ok(full.score < 0.15);
  const capped = grade(41, guestExposure({ blurInfo: () => blurOf(16, 2.84, { capped: true }) }));
  assert.ok(capped.score >= 0.40, `a cap that left the moments 2.84 px apart leaves a comb, and it is counted: ${capped.score}`);
  assert.ok(capped.combTerm > 0);

  // the speeds: a frame with moments 1 px apart is never counted; a frame drawn sharp is, from 6 px on
  for (const step of [3, 6, 9, 14, 24, 41, 60, 90, 120]) {
    const e = grade(step, guestExposure({ blurInfo: () => blurOf(Math.max(4, Math.ceil(step)), Math.min(1, step / 4)) }));
    assert.ok(e.score < 0.40, `exposed at ${step} px: ${e.score}`);
    const s = grade(step, guestExposure({ blurInfo: () => SHARP }));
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

    const full = spin({ pane, info: blurOf(46, 0.99) });
    assert.equal(full.ghostFrames, 0, `${pane}: moments 1 px apart, nothing to count (${full.maxScore})`);
    assert.equal(full.shutterCoveredPct, 100);
    assert.ok(full.movingFrames >= 8);
    assert.ok(full.maxScore < 0.15);

    const capped = spin({ pane, info: blurOf(16, 2.84, { capped: true }) });
    assert.ok(capped.ghostFrames >= 8, `${pane}: the comb of a cap that binds is counted (${capped.ghostFrames})`);
    assert.equal(capped.shutterCoveredPct, 100, 'and the frames are known to have been exposed');
  }
});

test('an exposure that stops is counted from the frame it stops at', () => {
  let n = 0;
  const g = spin({ info: () => (++n <= 8 ? blurOf(46, 0.99) : SHARP), frames: 16 });
  assert.ok(g.ghostFrames >= 6 && g.ghostFrames <= 10, `${g.ghostFrames} of ${g.movingFrames}`);
  assert.ok(g.shutterCoveredPct > 30 && g.shutterCoveredPct < 70, `${g.shutterCoveredPct} %`);
});

test('Unfold led by the Surface\'s eye: the picture in the pane is still the Unfold renderer\'s, and so is the exposure', () => {
  const before = spin({ led: true });
  assert.ok(before.ghostFrames >= 8, `led, nothing said: ${before.ghostFrames}`);
  const full = spin({ led: true, info: blurOf(46, 0.99) });
  assert.equal(full.ghostFrames, 0);
  assert.equal(full.shutterCoveredPct, 100);
});
