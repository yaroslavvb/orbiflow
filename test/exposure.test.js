// The one rule for how long a moving frame is exposed (src/exposure.js): a box of one step, and above a step size a
// soft end behind it. His words, Fri 11 Dec 2026: "I want things to look smooth at 60 Hz no matter what the speed is";
// "maybe I just need the trailing motion [blur] and not the leading".
import test from 'node:test';
import assert from 'node:assert/strict';
import { SOFT_FROM_PX, SOFT_FULL_PX, SOFT_SPAN_PX, softSizes, softEnd, exposureSteps, parseSoftSizes, setSoftSizes } from '../src/exposure.js';
import { pageSrc } from './support/page-src.js';

test('up to the first step size the exposure is the plain box of one step', () => {
  for (const px of [0, 0.5, 3, 12, SOFT_FROM_PX]) {
    assert.equal(softEnd(px), 0, `${px} px a frame has no soft end`);
    assert.equal(exposureSteps(px), 1, `${px} px a frame is exposed over one step`);
  }
});

test('the soft end grows evenly with the step and is a whole step from the second size on', () => {
  const mid = (SOFT_FROM_PX + SOFT_FULL_PX) / 2;
  assert.ok(Math.abs(softEnd(mid) - 0.5) < 1e-12, 'half way between the two sizes it is half a step');
  assert.equal(softEnd(SOFT_FULL_PX), 1);
  assert.equal(softEnd(10 * SOFT_FULL_PX), 1, 'never longer than a step: the exposure is at most a tent of two');
  assert.equal(exposureSteps(10 * SOFT_FULL_PX), 2);
  let last = 0;
  for (let px = 0; px <= 200; px += 1) {
    const e = softEnd(px);
    assert.ok(e >= last - 1e-12 && e >= 0 && e <= 1, `${px} px: the soft end never falls as the step grows`);
    last = e;
  }
});

test('a shutter of one frame is the plain box at every speed, and a shorter one has no soft end', () => {
  for (const px of [10, 50, 100, 400]) {
    assert.equal(softEnd(px, 1), 0, `shutter 1 at ${px} px`);
    assert.equal(softEnd(px, 0.5), 0, `shutter 0.5 at ${px} px`);
    assert.equal(softEnd(px, 0), 0, `shutter 0 at ${px} px`);
  }
  assert.ok(Math.abs(softEnd(200, 1.25) - 0.25) < 1e-12, 'a shutter of a frame and a quarter allows a quarter of a step');
  assert.equal(softEnd(200, 2), 1);
  assert.equal(softEnd(200, 2.5), 1, 'a longer shutter than two frames asks for no more than the tent');
});

test('the soft end reaches no further back than the picture really came', () => {
  assert.equal(softEnd(100, 2, 0), 0, 'the first moving frame after rest has none');
  assert.ok(Math.abs(softEnd(100, 2, 25) - 0.25) < 1e-12, 'a step four times the one before: a quarter of it');
  assert.equal(softEnd(100, 2, 100), 1, 'a steady slide: all of it');
  assert.equal(softEnd(100, 2, 300), 1, 'a slide that is slowing down: all of it, and no more');
  assert.equal(softEnd(100, 2, NaN), 0, 'a step before that is not a number is taken for rest');
  assert.equal(softEnd(NaN), 0);
  assert.equal(softEnd(-5), 0);
});

test('the two sizes are the ones his note and the frames gave', () => {
  // His note of Sat 12 Dec 2026 on the globe's Voronoi at Play x16, exposed over an even step: "I'm seeing ghosting
  // there". By the frames (tools/perf/motion-naturalness.mjs --ghosts-only, an eye at rest, jnd, the iPad's size) an
  // even step leaves 4.0 at 12 px a frame, 7.6 at 24 and 12.3 at 43; a tent of two 0.7, 1.5 and 2.2. An eye follows
  // the picture three quarters of the time at Play x4 and half of it at x8 (ghost-model.js, followShare): the soft
  // end begins where the picture crosses in the time of x4 and is whole by x8. (They were 24 and 72 that morning,
  // by a measure that weighed the contrast an exposure takes like a pattern that should not be there.) A change of
  // these is his to decide (DESIGN_PRINCIPLES.md).
  assert.equal(SOFT_SPAN_PX, 864);
  assert.equal(SOFT_FROM_PX, 12);
  assert.equal(SOFT_FULL_PX, 24);
});

test('the two sizes go by the picture\'s size: Play at one rate is exposed alike on every screen', () => {
  // Play at xN crosses the picture's shorter side in the same time on every screen (0.295 s at x16)
  const playStep = (spanPx, rate) => spanPx / (0.295 * 60 * 16 / rate);
  for (const spanPx of [400, 524, 700, 864, 1000]) {
    assert.ok(softEnd(playStep(spanPx, 4), 2, Infinity, spanPx) < 0.05, `a picture of ${spanPx} px at Play x4: the even step, or next to it`);
    assert.equal(softEnd(playStep(spanPx, 8), 2, Infinity, spanPx), 1, `a picture of ${spanPx} px at Play x8: a tent of two`);
    assert.equal(softEnd(playStep(spanPx, 16), 2, Infinity, spanPx), 1, `a picture of ${spanPx} px at Play x16: a tent of two`);
    assert.equal(exposureSteps(playStep(spanPx, 16), 2, Infinity, spanPx), 2);
    const { from, full } = softSizes(spanPx);
    assert.ok(Math.abs(full - 2 * from) < 1e-12 && Math.abs(from - SOFT_FROM_PX * spanPx / SOFT_SPAN_PX) < 1e-12, `a picture of ${spanPx} px: ${from} and ${full} px a frame`);
  }
  // his two screens of that note, at the steps the page reported at x16
  assert.equal(softEnd(48.73, 2, 48.73, 864), 1, 'the iPad');
  assert.equal(softEnd(29.55, 2, 29.55, 524), 1, 'the laptop');
  // a picture's size that is not known is taken for the iPad's
  assert.deepEqual(softSizes(), { from: SOFT_FROM_PX, full: SOFT_FULL_PX });
  for (const bad of [0, -5, NaN, undefined, null]) assert.deepEqual(softSizes(bad), { from: SOFT_FROM_PX, full: SOFT_FULL_PX }, `a size of ${bad}`);
  // and the sizes stop following it at both ends: a step under 5 px a frame is never softened, and no picture is so
  // large that 30 px a frame (40 degrees a second) is exposed evenly
  assert.deepEqual(softSizes(100), softSizes(0.4 * SOFT_SPAN_PX));
  assert.deepEqual(softSizes(4000), softSizes(1.25 * SOFT_SPAN_PX));
  assert.equal(softEnd(4.7, 2, Infinity, 100), 0);
  assert.equal(softEnd(30, 2, Infinity, 4000), 1);
});

test('the page\'s meter never grades an exposed frame worse than the same frame left sharp', async () => {
  // His note of Fri 11 Dec 2026, 20:31, on the Unfold view of 532: "when I spin, I see significant ghosting, but
  // it's not showing up in the telemetry". Exposed over 16 moments the frames came three times nearer the motion
  // (0.36 against 1.01, rms dL*), and the meter's comb term put them at 1.67 against 1.03 for none.
  const { computePerceptualGhosting } = await import('../src/fidelity-math.js');
  const base = { dtMs: 1000 / 60, drawHz: 60, screenHz: 60, dpr: 2, edgeContrast: 0.8 };
  const his = computePerceptualGhosting({ ...base, stepPx: 41.2, blurActive: true, blurTaps: 41.2 / 2.84, blurPasses: 2, blurJitter: false });
  const sharp = computePerceptualGhosting({ ...base, stepPx: 41.2, blurActive: false });
  assert.ok(his.score <= sharp.score + 1e-12, `his case: exposed ${his.score.toFixed(3)} against sharp ${sharp.score.toFixed(3)}`);
  assert.ok(his.score >= 0.40, 'and a comb of moments 2.8 px apart is still counted');
  // the class: every step, every count of moments, one pass and two, jittered and not, both contrasts
  for (const edgeContrast of [0.5, 0.8, 0.9]) for (const stepPx of [2, 6, 9, 12, 19, 24, 41.2, 64, 120, 200]) {
    const none = computePerceptualGhosting({ ...base, edgeContrast, stepPx, blurActive: false }).score;
    for (const blurTaps of [2, 3, 4, 8, 12, 14.5, 16, 36, 48, 96, 240]) for (const blurPasses of [1, 2]) for (const blurJitter of [false, true]) {
      const got = computePerceptualGhosting({ ...base, edgeContrast, stepPx, blurActive: true, blurTaps, blurPasses, blurJitter }).score;
      assert.ok(got <= none + 1e-12, `step ${stepPx}, ${blurTaps} moments, ${blurPasses} pass${blurJitter ? ', jittered' : ''}, contrast ${edgeContrast}: ${got.toFixed(3)} against ${none.toFixed(3)} sharp`);
    }
  }
  // sharp marks over a blurred print are another fault, and keep their own count
  const marks = computePerceptualGhosting({ ...base, stepPx: 41.2, blurActive: true, unblurredMarks: true, blurTaps: 48, blurPasses: 2 });
  assert.ok(marks.score >= sharp.score - 1e-12, 'unblurred marks are graded as before');
});

test('the address moves the two sizes for a look at the other choices, and nothing else does', (t) => {
  t.after(() => setSoftSizes());
  // no word of it: the rule's own
  assert.equal(parseSoftSizes('?coi=1', '#k=*532&rate=16&play=1'), null);
  assert.equal(parseSoftSizes('', ''), null);
  assert.deepEqual(setSoftSizes(null), { from: SOFT_FROM_PX, full: SOFT_FULL_PX });
  // a whole soft end on every moving frame, in the query or in the hash
  assert.deepEqual(parseSoftSizes('?coi=1&msoft=0', '#k=532'), { from: 0, full: 0 });
  assert.deepEqual(parseSoftSizes('', '#k=532&msoft=0'), { from: 0, full: 0 });
  // two sizes; one alone is whole at twice itself, as the rule's own two stand
  assert.deepEqual(parseSoftSizes('?msoft=6,12', ''), { from: 6, full: 12 });
  assert.deepEqual(parseSoftSizes('?msoft=8', ''), { from: 8, full: 16 });
  assert.deepEqual(parseSoftSizes('?msoft=20,10', ''), { from: 20, full: 20 }, 'the second is never under the first');
  // what is no size is no word
  for (const bad of ['?msoft=', '?msoft=x', '?msoft=-1', '?msoft=1,2,3', '?msoft=NaN']) assert.equal(parseSoftSizes(bad, ''), null, bad);

  setSoftSizes(parseSoftSizes('?msoft=0', ''));
  for (const span of [360, 864, 1048]) {
    for (const step of [1.5, 3.1, 12.2, 24.4, 48.8]) {
      assert.equal(softEnd(step, 2, step, span), 1, `msoft=0: ${step} px a frame on ${span} px has its whole soft end`);
      assert.equal(softEnd(step, 2, step / 2, span), 0.5, 'and still no further back than the picture came');
      assert.equal(softEnd(step, 2, 0, span), 0, 'none after rest');
      assert.equal(softEnd(step, 1, step, span), 0, 'none under a shutter of one frame');
    }
  }
  assert.equal(softEnd(0, 2, 5, 864), 0, 'a picture that stands has none');

  setSoftSizes(parseSoftSizes('?msoft=6,12', ''));
  assert.deepEqual(softSizes(864), { from: 6, full: 12 });
  assert.equal(softEnd(6, 2, 6, 864), 0);
  assert.equal(softEnd(9, 2, 9, 864), 0.5);
  assert.equal(softEnd(12, 2, 12, 864), 1);

  // and back to the rule's own
  assert.deepEqual(setSoftSizes(), { from: SOFT_FROM_PX, full: SOFT_FULL_PX });
  assert.deepEqual(softSizes(SOFT_SPAN_PX), { from: SOFT_FROM_PX, full: SOFT_FULL_PX });
  assert.equal(softEnd(SOFT_FROM_PX, 2, SOFT_FROM_PX, SOFT_SPAN_PX), 0);
  // a size that is none is refused
  assert.deepEqual(setSoftSizes({ from: 30, full: 10 }), { from: SOFT_FROM_PX, full: SOFT_FULL_PX });
  assert.deepEqual(setSoftSizes({ from: NaN, full: 10 }), { from: SOFT_FROM_PX, full: SOFT_FULL_PX });
  // the page reads it once, at its start
  const page = pageSrc();
  assert.equal(page.split('setSoftSizes(').length - 1, 1);
  assert.ok(page.includes('setSoftSizes(parseSoftSizes(INITIAL_SEARCH, INITIAL_HASH));'));
});
